// Local test only. Generates synthetic samples; leaves archived devices and audit history.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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
if (!ADMIN_EMAIL || !ADMIN_PASSWORD)
  throw Error('Missing ADMIN_EMAIL/ADMIN_PASSWORD');
const prefix = 'scope-' + randomUUID().slice(0, 8),
  pw = 'Test-' + randomUUID();
const sites = ['a', 'b', 'empty'].map((x) => prefix + '-' + x);
const collectors = sites.slice(0, 2).map((s) => s + '-c'),
  devices = sites.slice(0, 2).map((s) => s + '-d');
const keys = [],
  users = [];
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
const get = (path, token, status = 200) =>
  call('GET', path, undefined, token, status);
const login = async (email, password = pw) =>
  (await call('POST', '/auth/login', { email, password })).data;
const grant = (u, site_ids) =>
  call('PUT', `/users/${u.id}/sites`, { site_ids }, admin.access_token);
const managed = (i) => ({
  'x-collector-id': collectors[i],
  'x-collector-key': keys[i],
});
const verifyNoSecrets = (x) => {
  const forbidden = [
    'hash_password',
    'password',
    'access_token',
    'refresh_token',
    'key_hash',
    'key',
    'auth_version',
    'community',
  ];
  if (x && typeof x === 'object')
    for (const [k, v] of Object.entries(x)) {
      assert.ok(!forbidden.includes(k), `Audit leaked ${k}`);
      verifyNoSecrets(v);
    }
};
try {
  admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  const a = admin.access_token;
  for (const id of sites)
    await call(
      'POST',
      '/sites',
      { id, name: id, description: 'E2E site' },
      a,
      201,
    );
  await call('PATCH', '/sites/' + sites[2], { location: 'Local lab' }, a);
  await call('DELETE', '/sites/' + sites[2], undefined, a);
  await call(
    'POST',
    '/collectors',
    { id: prefix + '-bad', name: 'Archived site', site_id: sites[2] },
    a,
    400,
  );
  for (let i = 0; i < 2; i++) {
    keys[i] = (
      await call(
        'POST',
        '/collectors',
        { id: collectors[i], name: collectors[i], site_id: sites[i] },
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
    assert.equal(d.site_id, sites[i]);
    const cfg = await get('/collectors/config', managed(i));
    assert.deepEqual(
      cfg.devices.map((x) => x.id),
      [devices[i]],
    );
    const sample = {
      device_id: d.id,
      sample_id: randomUUID(),
      name: d.name,
      host: d.host,
      source: d.source,
      observed_at: new Date().toISOString(),
      config_version: d.config_version,
      snmp_ok: false,
      reachable: false,
    };
    await call('POST', '/metrics/ingest', sample, managed(i));
    if (i === 1)
      await call(
        'POST',
        '/metrics/ingest',
        { ...sample, sample_id: randomUUID() },
        managed(0),
        403,
      );
  }
  await call(
    'POST',
    '/devices',
    {
      id: prefix + '-bad-d',
      name: 'Wrong site',
      host: '192.0.2.2',
      source: 'simulator',
      profile: 'auto',
      collector_id: collectors[0],
      site_id: sites[1],
    },
    a,
    400,
  );
  await call(
    'PATCH',
    '/devices/' + devices[0],
    { collector_id: collectors[1] },
    a,
    400,
  );
  await call('PATCH', '/devices/' + devices[0], { site_id: sites[1] }, a, 400);
  await call('DELETE', '/sites/' + sites[0], undefined, a, 409);
  assert.equal((await get('/devices?site_id=' + sites[0], a)).length, 1);
  for (const role of ['operator', 'viewer']) {
    const email = `${prefix}-${role}@example.com`;
    users.push(
      await call(
        'POST',
        '/users',
        {
          email,
          username: `${prefix}-${role}`,
          full_name: role,
          role,
          password: pw,
        },
        a,
        201,
      ),
    );
  }
  let op = await login(users[0].email),
    viewer = await login(users[1].email);
  for (const t of [op.access_token, viewer.access_token]) {
    assert.deepEqual(await get('/sites', t), []);
    assert.deepEqual(await get('/devices?include_archived=true', t), []);
    assert.deepEqual(await get('/collectors', t), []);
    assert.equal((await get('/alerts', t)).total, 0);
  }
  await grant(users[0], [sites[0]]);
  await grant(users[1], [sites[1]]);
  await get('/auth/me', op.access_token, 401);
  await get('/auth/me', viewer.access_token, 401);
  op = await login(users[0].email);
  viewer = await login(users[1].email);
  const o = op.access_token,
    v = viewer.access_token;
  for (const [i, t] of [
    [0, o],
    [1, v],
  ]) {
    const j = 1 - i;
    assert.deepEqual(
      (await get('/sites', t)).map((x) => x.id),
      [sites[i]],
    );
    assert.deepEqual(
      (await get('/devices?include_archived=true', t)).map((x) => x.id),
      [devices[i]],
    );
    assert.deepEqual(
      (await get('/collectors', t)).map((x) => x.id),
      [collectors[i]],
    );
    assert.deepEqual(await get('/devices?site_id=' + sites[j], t), []);
    assert.deepEqual(await get('/collectors?site_id=' + sites[j], t), []);
    await get('/sites/' + sites[j], t, 404);
    await get('/collectors/' + collectors[j], t, 404);
    for (const tail of ['', '/metrics', '/analytics']) {
      await get('/devices/' + devices[i] + tail, t);
      await get('/devices/' + devices[j] + tail, t, 404);
    }
    const alerts = await get('/alerts', t);
    assert.ok(alerts.total > 0);
    assert.equal(alerts.total, alerts.items.length);
    assert.ok(alerts.items.every((x) => x.device_id === devices[i]));
    assert.equal((await get('/alerts?device_id=' + devices[j], t)).total, 0);
    assert.equal((await get('/alerts?site_id=' + sites[j], t)).total, 0);
    await get('/audit-logs', t, 403);
    await get('/users', t, 403);
  }
  const alertIds = [];
  for (const d of devices) {
    const r = await get('/alerts?device_id=' + d, a);
    alertIds.push(r.items.find((x) => x.code === 'DEVICE_UNREACHABLE').id);
  }
  await call('POST', `/alerts/${alertIds[1]}/acknowledge`, undefined, o, 404);
  await call('POST', `/alerts/${alertIds[1]}/acknowledge`, undefined, v, 403);
  await call('POST', `/alerts/${alertIds[0]}/acknowledge`, undefined, o);
  await call(
    'PATCH',
    `/devices/${devices[1]}/monitoring-status`,
    { enabled: false },
    o,
    404,
  );
  await call(
    'PATCH',
    `/collectors/${collectors[1]}/polling-interval`,
    { poll_seconds: 10 },
    o,
    404,
  );
  await call(
    'PATCH',
    `/devices/${devices[1]}/monitoring-status`,
    { enabled: false },
    v,
    403,
  );
  await call(
    'PATCH',
    `/devices/${devices[0]}/monitoring-status`,
    { enabled: false },
    o,
  );
  await call(
    'PATCH',
    `/collectors/${collectors[0]}/polling-interval`,
    { poll_seconds: 10 },
    o,
  );
  assert.equal((await get('/devices/' + devices[1], a)).enabled, true);
  console.log(
    'PASS: deny-by-default, RBAC, site isolation (lists/details/history/analytics/alerts/operator writes), collector isolation',
  );
  const events = await get(
    '/audit-logs?resource_type=device&resource_id=' + devices[0],
    a,
  );
  assert.ok(events.items.length >= 2);
  const changed = events.items.find((e) => e.action === 'DEVICE_UPDATED');
  assert.ok(changed);
  assert.equal(changed.actor_id, users[0].id);
  assert.equal(changed.actor_role, 'operator');
  assert.equal(changed.old_values.enabled, true);
  assert.equal(changed.new_values.enabled, false);
  assert.ok(changed.request_id);
  assert.ok(changed.ip_address);
  verifyNoSecrets(events);
  await get('/audit-logs/' + changed.id, a);
  const created = await get(
    '/audit-logs?resource_type=collector&resource_id=' + collectors[0],
    a,
  );
  verifyNoSecrets(created);
  assert.ok(created.items.some((x) => x.action === 'COLLECTOR_CREATED'));
  await grant(users[0], [sites[1]]);
  await get('/auth/me', o, 401);
  await call(
    'POST',
    '/auth/refresh',
    { refresh_token: op.refresh_token },
    undefined,
    401,
  );
  op = await login(users[0].email);
  assert.deepEqual(
    (await get('/devices', op.access_token)).map((x) => x.id),
    [devices[1]],
  );
  await get('/devices/' + devices[0], op.access_token, 404);
  await grant(users[0], []);
  await get('/auth/me', op.access_token, 401);
  op = await login(users[0].email);
  assert.deepEqual(await get('/devices', op.access_token), []);
  const scope = await get(
    '/audit-logs?action=USER_SCOPE_UPDATED&resource_id=' + users[0].id,
    a,
  );
  assert.ok(
    scope.items.some((x) => JSON.stringify(x.new_values.site_ids) === '[]'),
  );
  verifyNoSecrets(scope);
  console.log(
    'PASS: before/after audit, actor context, secret exclusion, scope revocation and session invalidation',
  );
} finally {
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
