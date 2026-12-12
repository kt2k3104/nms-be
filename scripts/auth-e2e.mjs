// Run ONLY on disposable local DB. Creates test users, collector and device; leaves blocked/archived records.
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
const suffix = randomUUID().slice(0, 8),
  password = 'Test-' + randomUUID(),
  cid = 'auth-' + suffix,
  did = cid + '-device';
const users = [];
let admin;
async function call(method, path, body, token, status = 200) {
  const r = await fetch(base + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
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
async function login(email, pw = password) {
  return (await call('POST', '/auth/login', { email, password: pw })).data;
}
const getMe = (t, status = 200) =>
  call('GET', '/auth/me', undefined, t, status);
const refresh = (t, status = 200) =>
  call('POST', '/auth/refresh', { refresh_token: t }, undefined, status);
const logout = (t) => call('POST', '/auth/logout', { refresh_token: t });
try {
  admin = await login(ADMIN_EMAIL, ADMIN_PASSWORD);
  const at = admin.access_token;
  assert.equal((await getMe(at)).role, 'admin');
  await getMe(admin.refresh_token, 401);
  await refresh(at, 401);
  for (const role of ['viewer', 'operator']) {
    const email = `${role}-${suffix}@example.com`;
    const row = await call(
      'POST',
      '/users',
      {
        username: `${role}-${suffix}`,
        email,
        full_name: `Test ${role}`,
        role,
        password,
      },
      at,
      201,
    );
    assert.ok(!('hash_password' in row) && !('auth_version' in row));
    users.push({ id: row.id, email, role });
  }
  const [v, o] = users;
  for (const u of users)
    await call(
      'PUT',
      `/users/${u.id}/sites`,
      { site_ids: ['default-site'] },
      at,
    );
  let viewer = await login(v.email),
    operator = await login(o.email);
  await call('GET', '/devices', undefined, viewer.access_token);
  await call('GET', '/users', undefined, viewer.access_token, 403);
  await call('GET', '/users', undefined, operator.access_token, 403);
  await call(
    'POST',
    '/collectors',
    { id: cid, name: 'Auth smoke collector' },
    at,
    201,
  );
  await call(
    'POST',
    '/devices',
    {
      id: did,
      collector_id: cid,
      name: 'Auth smoke device',
      host: '192.0.2.1',
      source: 'simulator',
      profile: 'auto',
      enabled: false,
    },
    at,
    201,
  );
  await call(
    'PATCH',
    `/devices/${did}/monitoring-status`,
    { enabled: true },
    viewer.access_token,
    403,
  );
  await call(
    'PATCH',
    `/devices/${did}`,
    { host: '192.0.2.2' },
    operator.access_token,
    403,
  );
  await call(
    'PATCH',
    `/devices/${did}/monitoring-status`,
    { enabled: true, host: '192.0.2.2' },
    operator.access_token,
    400,
  );
  assert.equal(
    (
      await call(
        'PATCH',
        `/devices/${did}/monitoring-status`,
        { enabled: true },
        operator.access_token,
      )
    ).enabled,
    true,
  );
  await call(
    'PATCH',
    `/devices/${did}/monitoring-status`,
    { enabled: false },
    operator.access_token,
  );
  await call(
    'PATCH',
    `/collectors/${cid}/polling-interval`,
    { poll_seconds: 10 },
    operator.access_token,
  );
  await call(
    'PATCH',
    `/collectors/${cid}`,
    { enabled: false },
    operator.access_token,
    403,
  );
  console.log('PASS: RBAC and field-level separation');
  const rotated = (await refresh(viewer.refresh_token)).data;
  await getMe(viewer.access_token, 401);
  await getMe(rotated.access_token);
  await refresh(viewer.refresh_token, 401);
  await getMe(rotated.access_token, 401);
  await refresh(rotated.refresh_token, 401);
  console.log('PASS: rotation and replay revocation');
  viewer = await login(v.email);
  const other = await login(v.email);
  await logout(viewer.refresh_token);
  await getMe(viewer.access_token, 401);
  await getMe(other.access_token);
  viewer = await login(v.email);
  await call('POST', '/auth/logout-all', undefined, other.access_token);
  await getMe(viewer.access_token, 401);
  await getMe(other.access_token, 401);
  await refresh(viewer.refresh_token, 401);
  console.log('PASS: logout and logout-all');
  await call('PATCH', `/users/${o.id}/role`, { role: 'viewer' }, at);
  await getMe(operator.access_token, 401);
  await refresh(operator.refresh_token, 401);
  operator = await login(o.email);
  assert.equal((await getMe(operator.access_token)).role, 'viewer');
  await call('PATCH', `/users/${o.id}/status`, { status: 'blocked' }, at);
  await getMe(operator.access_token, 401);
  await call(
    'POST',
    '/auth/login',
    { email: o.email, password },
    undefined,
    401,
  );
  console.log('PASS: role/status change invalidates old sessions');
  viewer = await login(v.email);
  const newPassword = 'Changed-' + randomUUID();
  await call(
    'POST',
    '/auth/change-password',
    { current_password: password, new_password: newPassword },
    viewer.access_token,
  );
  await getMe(viewer.access_token, 401);
  await call(
    'POST',
    '/auth/login',
    { email: v.email, password },
    undefined,
    401,
  );
  viewer = await login(v.email, newPassword);
  await logout(viewer.refresh_token);
  const admins = await call('GET', '/users?limit=100', undefined, at);
  if (
    admins.total <= 100 &&
    admins.items.filter((u) => u.role === 'admin' && u.status === 'active')
      .length === 1
  )
    await call(
      'PATCH',
      `/users/${admin.user.id}/role`,
      { role: 'viewer' },
      at,
      409,
    );
  console.log('PASS: password change, last-admin protection (if applicable)');
} finally {
  if (admin) {
    const t = admin.access_token;
    for (const u of users)
      try {
        await call('PATCH', `/users/${u.id}/status`, { status: 'blocked' }, t);
      } catch {}
    try {
      await call('DELETE', `/devices/${did}`, undefined, t);
    } catch {}
    try {
      await call('PATCH', `/collectors/${cid}`, { enabled: false }, t);
    } catch {}
    try {
      await logout(admin.refresh_token);
    } catch {}
  }
}
