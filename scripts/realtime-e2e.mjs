// Local only; synthetic samples, cleanup disables test accounts and collectors.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { io } from 'socket.io-client';
const base = (
  process.env.SMOKE_API_URL || 'http://localhost:9000/api/v1'
).replace(/\/$/, '');
const url = new URL(base);
if (
  !['localhost', '127.0.0.1'].includes(url.hostname) ||
  url.pathname != '/api/v1'
)
  throw Error('Local /api/v1 only');
const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!ADMIN_EMAIL || !ADMIN_PASSWORD) throw Error('Missing admin environment');
const prefix = 'rt-' + randomUUID().slice(0, 8),
  pw = 'Test-' + randomUUID();
const sites = ['a', 'b'].map((x) => prefix + '-' + x),
  collectors = sites.map((x) => x + '-c'),
  devices = sites.map((x) => x + '-d');
const keys = [],
  users = [],
  records = [],
  samples = [];
let admin;
async function call(method, path, body, auth, status = 200) {
  const headers = { 'content-type': 'application/json' };
  if (typeof auth === 'string') headers.authorization = 'Bearer ' + auth;
  else if (auth) Object.assign(headers, auth);
  const r = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(
    r.status,
    status,
    `${method} ${path}: expected ${status}, got ${r.status}`,
  );
  return r.json();
}
const login = async (email, password = pw) =>
  (await call('POST', '/auth/login', { email, password })).data;
const grant = (u, site_ids) =>
  call('PUT', `/users/${u.id}/sites`, { site_ids }, admin.access_token);
const managed = (i) => ({
  'x-collector-id': collectors[i],
  'x-collector-key': keys[i],
});
async function until(predicate, label, ms = 12000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (predicate()) return;
    await delay(100);
  }
  assert.fail(`Timeout: ${label}`);
}
async function connect(token, allowed = true, origin) {
  const socket = io(url.origin, {
    path: '/socket.io',
    transports: ['websocket'],
    auth: { token },
    forceNew: true,
    reconnection: false,
    autoConnect: false,
    timeout: 5000,
    ...(origin ? { extraHeaders: { Origin: origin } } : {}),
  });
  const rec = { socket, changes: [], revoked: false };
  records.push(rec);
  socket.on('nms.changed', (p) => {
    for (const c of p.changes) rec.changes.push(c);
  });
  socket.on('auth.session.revoked', () => {
    rec.revoked = true;
  });
  let outcome;
  socket.once('connect', () => {
    outcome = 'connected';
  });
  socket.once('connect_error', () => {
    outcome = 'rejected';
  });
  socket.connect();
  await until(() => outcome !== undefined, 'socket handshake');
  assert.equal(outcome, allowed ? 'connected' : 'rejected');
  return rec;
}
function has(rec, site, kind) {
  return rec.changes.some((c) => c.site_id === site && c.kind === kind);
}
function noOutside(rec, allowed) {
  assert.ok(
    rec.changes.every((c) => allowed.includes(c.site_id)),
    'Cross-site event leaked',
  );
  for (const c of rec.changes)
    assert.deepEqual(Object.keys(c).sort(), ['kind', 'site_id']);
}
async function ingest(i, patch = {}) {
  return call(
    'POST',
    '/metrics/ingest',
    {
      ...samples[i],
      sample_id: randomUUID(),
      observed_at: new Date().toISOString(),
      ...patch,
    },
    managed(i),
  );
}
try {
  admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  const a = admin.access_token;
  for (let i = 0; i < 2; i++) {
    await call('POST', '/sites', { id: sites[i], name: sites[i] }, a, 201);
    keys[i] = (
      await call(
        'POST',
        '/collectors',
        {
          id: collectors[i],
          name: collectors[i],
          site_id: sites[i],
          poll_seconds: 5,
        },
        a,
        201,
      )
    ).key;
    const d = await call(
      'POST',
      '/devices',
      {
        id: devices[i],
        name: devices[i],
        host: '192.0.2.1',
        source: 'simulator',
        profile: 'auto',
        collector_id: collectors[i],
      },
      a,
      201,
    );
    samples[i] = {
      device_id: d.id,
      name: d.name,
      host: d.host,
      source: d.source,
      config_version: d.config_version,
      snmp_ok: false,
      reachable: false,
    };
  }
  for (let i = 0; i < 3; i++) {
    const email = `${prefix}-${i}@example.com`;
    const u = await call(
      'POST',
      '/users',
      {
        email,
        username: `${prefix}-${i}`,
        full_name: 'Realtime test',
        role: 'viewer',
        password: pw,
      },
      a,
      201,
    );
    users.push(u);
    if (i < 2) await grant(u, [sites[i]]);
  }
  const [one, two, empty] = await Promise.all(users.map((u) => login(u.email)));
  const [sa, sb, se, root] = await Promise.all([
    connect(one.access_token),
    connect(two.access_token),
    connect(empty.access_token),
    connect(a),
  ]);
  await connect('invalid', false);
  await connect(one.refresh_token, false);
  await connect(a, false, 'https://nms-untrusted.invalid');
  await ingest(0);
  await ingest(1);
  await until(
    () =>
      has(sa, sites[0], 'metrics.updated') &&
      has(sb, sites[1], 'metrics.updated') &&
      sites.every((s) => has(root, s, 'metrics.updated')),
    'site-specific metrics',
  );
  await until(
    () =>
      has(sa, sites[0], 'alert.created') && has(sb, sites[1], 'alert.created'),
    'alert creation',
  );
  const incidents = await call(
    'GET',
    '/alerts?device_id=' + devices[0],
    undefined,
    a,
  );
  const incident = incidents.items.find((x) => x.code === 'DEVICE_UNREACHABLE');
  assert.ok(incident);
  await call('POST', `/alerts/${incident.id}/acknowledge`, undefined, a);
  await until(
    () => has(sa, sites[0], 'alert.acknowledged'),
    'alert acknowledgement',
  );
  await ingest(0, { snmp_ok: true, reachable: true });
  await until(() => has(sa, sites[0], 'alert.resolved'), 'alert resolution');
  await ingest(0); // open a new incident for optional stale check
  // No client-side subscription can change permissions.
  sa.socket.emit('join', `site:${sites[1]}`);
  sa.socket.emit('subscribe', { site_id: sites[1] });
  await ingest(1);
  await delay(2500);
  noOutside(sa, [sites[0]]);
  noOutside(sb, [sites[1]]);
  noOutside(se, []);
  console.log(
    'PASS: handshake, refresh-token rejection, admin/empty/site room isolation, metrics and alert invalidation',
  );
  // Rotate access token: old socket must be disconnected; new token can reconnect.
  const rotated = (
    await call('POST', '/auth/refresh', { refresh_token: two.refresh_token })
  ).data;
  await until(() => !sb.socket.connected, 'rotated access disconnect');
  const sb2 = await connect(rotated.access_token);
  await call('POST', '/auth/logout', { refresh_token: rotated.refresh_token });
  await until(() => !sb2.socket.connected, 'logout disconnect');
  await grant(users[0], [sites[1]]);
  await until(() => !sa.socket.connected, 'scope revocation disconnect');
  await connect(one.access_token, false);
  const changed = await login(users[0].email);
  const next = await connect(changed.access_token);
  await ingest(0);
  const lastA = Date.now();
  await ingest(1);
  await until(
    () => has(next, sites[1], 'metrics.updated'),
    'new scope delivery',
  );
  await delay(2500);
  noOutside(next, [sites[1]]);
  await call('PATCH', `/users/${users[0].id}/status`, { status: 'blocked' }, a);
  await until(() => !next.socket.connected, 'blocked account disconnect');
  console.log(
    'PASS: refresh rotation, logout, scope change, new-scope delivery and blocked-user disconnect',
  );
  if (process.env.TEST_REALTIME_STALE === 'true') {
    // Normal collector timeout is max(75s, 3*poll_seconds); no fake time.
    await until(
      () =>
        has(root, sites[0], 'device.status.changed') &&
        has(root, sites[0], 'collector.status.changed'),
      'initial status',
      15000,
    );
    root.changes.length = 0;
    const staleMs =
      Math.max(75, Number(process.env.STALE_SECONDS || 75)) * 1000;
    await until(
      () =>
        Date.now() - lastA >= staleMs &&
        has(root, sites[0], 'device.status.changed') &&
        has(root, sites[0], 'collector.status.changed'),
      'stale status transition',
      staleMs + 20000,
    );
    const d = await call('GET', `/devices/${devices[0]}`, undefined, a);
    const c = await call('GET', `/collectors/${collectors[0]}`, undefined, a);
    assert.equal(d.status, 'UNKNOWN');
    assert.equal(c.status, 'OFFLINE');
    const alerts = await call(
      'GET',
      `/alerts?device_id=${devices[0]}`,
      undefined,
      a,
    );
    assert.ok(
      alerts.items.some(
        (x) => x.code === 'DEVICE_UNREACHABLE' && !x.resolved_at,
      ),
    );
    console.log(
      'PASS: stale device/collector transition without fabricated incident recovery',
    );
  }
} finally {
  for (const r of records) r.socket.disconnect();
  if (admin) {
    const a = admin.access_token;
    for (const u of users) {
      try {
        await grant(u, []);
      } catch {}
      try {
        await call('PATCH', `/users/${u.id}/status`, { status: 'blocked' }, a);
      } catch {}
    }
    for (const id of devices)
      try {
        await call('DELETE', '/devices/' + id, undefined, a);
      } catch {}
    for (const id of collectors)
      try {
        await call('PATCH', '/collectors/' + id, { enabled: false }, a);
      } catch {}
    try {
      await call('POST', '/auth/logout', {
        refresh_token: admin.refresh_token,
      });
    } catch {}
  }
}
