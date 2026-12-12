// Run ONLY on an isolated local test database. Creates and archives test devices.
// Does not touch alert rules or existing devices. No credentials printed.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const base = (
  process.env.SMOKE_API_URL || 'http://localhost:9000/api/v1'
).replace(/\/$/, '');

const u = new URL(base);

if (!['localhost', '127.0.0.1'].includes(u.hostname) || u.pathname != '/api/v1')
  throw Error('Smoke test only permits a local /api/v1 URL');

const { ADMIN_EMAIL, ADMIN_PASSWORD, COLLECTOR_KEY } = process.env;

if (!ADMIN_EMAIL || !ADMIN_PASSWORD)
  throw Error('Run node --env-file=.env scripts/smoke-test.mjs');

const prefix = 'smoke-' + randomUUID().slice(0, 8),
  cid = prefix + '-c',
  cid2 = prefix + '-other',
  did = prefix + '-d',
  legacy = prefix + '-legacy';

let token, refreshToken, key, otherKey;

async function request(method, path, body, auth = 'user', status = 200) {
  const headers = { 'content-type': 'application/json' };
  if (auth === 'user' && token) headers.authorization = 'Bearer ' + token;
  if (auth === 'managed') {
    headers['x-collector-id'] = cid;
    headers['x-collector-key'] = key;
  }
  if (auth === 'other') {
    headers['x-collector-id'] = cid2;
    headers['x-collector-key'] = otherKey;
  }
  if (auth === 'legacy')
    headers['x-collector-key'] =
      COLLECTOR_KEY || 'invalid-legacy-key-0123456789';
  if (auth === 'bad') {
    headers['x-collector-id'] = cid;
    headers['x-collector-key'] = 'invalid-key-012345678901234567890';
  }
  const r = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  // Never print response bodies (they may contain a one-time credential).
  assert.equal(
    r.status,
    status,
    `${method} ${path}: expected ${status}, got ${r.status}`,
  );
  return r.json();
}

try {
  const login = await request(
    'POST',
    '/auth/login',
    { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
    'none',
  );
  token = login.data.access_token;
  refreshToken = login.data.refresh_token;
  assert.ok(token);
  const created = await request(
    'POST',
    '/collectors',
    { id: cid, name: 'Smoke collector', poll_seconds: 15 },
    'user',
    201,
  );
  key = created.key;
  assert.ok(key.length >= 24);
  otherKey = (
    await request(
      'POST',
      '/collectors',
      { id: cid2, name: 'Other smoke collector' },
      'user',
      201,
    )
  ).key;
  const collector = await request('GET', '/collectors/' + cid);
  assert.ok(!('key_hash' in collector) && !('key' in collector));
  await request('GET', '/collectors/config', undefined, 'bad', 401);
  const config0 = await request(
    'GET',
    '/collectors/config',
    undefined,
    'managed',
  );
  assert.deepEqual(config0.devices, []);
  await request(
    'POST',
    '/collectors/heartbeat',
    { version: 'smoke' },
    'managed',
  );
  const d = await request(
    'POST',
    '/devices',
    {
      id: did,
      collector_id: cid,
      name: 'Smoke device',
      host: '172.30.250.11',
      source: 'simulator',
      profile: 'cisco-ios',
      credential_ref: 'lab-public',
    },
    'user',
    201,
  );
  assert.equal(d.config_version, 1);
  const cfg = await request('GET', '/collectors/config', undefined, 'managed');
  assert.equal(cfg.devices[0].id, did);
  assert.equal(cfg.devices[0].config_version, 1);
  assert.ok(!('community' in cfg.devices[0]));
  assert.deepEqual(
    (await request('GET', '/collectors/config', undefined, 'other')).devices,
    [],
  );
  // Use a temporary unreachable incident independent of custom thresholds.
  const sample = {
    device_id: did,
    sample_id: randomUUID(),
    name: d.name,
    host: d.host,
    source: d.source,
    observed_at: new Date().toISOString(),
    config_version: 1,
    snmp_ok: false,
    reachable: false,
  };
  await request('POST', '/metrics/ingest', sample, 'other', 403);
  await request(
    'POST',
    '/metrics/ingest',
    { ...sample, config_version: undefined },
    'legacy',
    process.env.COLLECTOR_LEGACY_ENABLED === 'true' ? 403 : 401,
  );
  await request('POST', '/metrics/ingest', sample, 'managed');
  await request('POST', '/metrics/ingest', sample, 'managed');
  const incidents = await request('GET', '/alerts?device_id=' + did);
  const incident = incidents.items.find((a) => a.code === 'DEVICE_UNREACHABLE');
  assert.equal(incident.occurrences, 1);
  const ack = await request('POST', `/alerts/${incident.id}/acknowledge`);
  assert.equal(ack.status, 'ACKNOWLEDGED');
  await delay(20);
  const recovered = {
    ...sample,
    sample_id: randomUUID(),
    observed_at: new Date().toISOString(),
    snmp_ok: true,
    reachable: true,
    cpu_pct: 10,
  };
  await request('POST', '/metrics/ingest', recovered, 'managed');
  // A late failure sample belongs to history only.
  await request(
    'POST',
    '/metrics/ingest',
    { ...sample, sample_id: randomUUID() },
    'managed',
  );
  const detail = await request('GET', '/devices/' + did);
  assert.equal(detail.status, 'ONLINE');
  const alerts = await request('GET', '/alerts?device_id=' + did);
  assert.equal(
    alerts.items.find((a) => a.id === incident.id).status,
    'RESOLVED',
  );
  assert.equal(
    alerts.items.filter((a) => a.code === 'DEVICE_UNREACHABLE').length,
    1,
  );
  const hist = await request('GET', `/devices/${did}/metrics?limit=60`);
  assert.equal(hist.length, 3);
  await delay(30);
  const analytics = await request('GET', `/devices/${did}/analytics?bucket=5m`);
  assert.equal(analytics.summary.sample_count, 3);
  assert.equal(analytics.summary.metrics.cpu_pct.count, 1);
  const patched = await request('PATCH', '/devices/' + did, {
    profile: 'generic-snmp',
  });
  assert.equal(patched.config_version, 2);
  await request(
    'POST',
    '/metrics/ingest',
    { ...recovered, sample_id: randomUUID() },
    'managed',
    409,
  );
  assert.equal((await request('GET', '/devices/' + did)).status, 'UNKNOWN');
  // Legacy compatibility: only unassigned devices may be auto-registered.
  if (process.env.COLLECTOR_LEGACY_ENABLED === 'true') {
    await request(
      'POST',
      '/metrics/ingest',
      {
        ...recovered,
        device_id: legacy,
        sample_id: randomUUID(),
        config_version: undefined,
      },
      'legacy',
    );
    assert.equal(
      (await request('GET', '/devices/' + legacy)).collector_id,
      null,
    );
  } else
    await request(
      'POST',
      '/metrics/ingest',
      {
        ...recovered,
        device_id: legacy,
        sample_id: randomUUID(),
        config_version: undefined,
      },
      'legacy',
      401,
    );
  await request('DELETE', '/devices/' + did);
  await request(
    'POST',
    '/metrics/ingest',
    { ...recovered, sample_id: randomUUID(), config_version: 2 },
    'managed',
    403,
  );
  console.log(
    'PASS: auth isolation, config, heartbeat, dedup, incident lifecycle, late samples, analytics, revision and legacy compatibility',
  );
} finally {
  if (token) {
    // Preserve test history but hide test devices and revoke collector keys by disabling.
    for (const id of [did, legacy])
      try {
        await request('DELETE', '/devices/' + id);
      } catch {}
    for (const id of [cid, cid2])
      try {
        await request('PATCH', '/collectors/' + id, { enabled: false });
      } catch {}
    if (refreshToken)
      try {
        await request(
          'POST',
          '/auth/logout',
          { refresh_token: refreshToken },
          'none',
        );
      } catch {}
  }
}
