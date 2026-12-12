const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
function load(file) {
  const p = path.resolve(__dirname, '../src', file);
  const out = ts.transpileModule(fs.readFileSync(p, 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2021,
    },
    reportDiagnostics: true,
  });
  assert.equal(out.diagnostics.length, 0);
  const m = new Module(p, module);
  m.filename = p;
  m._compile(out.outputText, p);
  return m.exports;
}
const { canAccessSite } = load('common/security/site-policy.ts');
const { auditSnapshot } = load('modules/audit/audit-policy.ts');
test('site scope distinguishes global admin, empty grants and multiple sites', () => {
  assert.equal(canAccessSite(null, 'a'), true);
  assert.equal(canAccessSite([], 'a'), false);
  assert.equal(canAccessSite(['a', 'b'], 'b'), true);
  assert.equal(canAccessSite(['a'], 'b'), false);
  assert.equal(canAccessSite(['a'], 'A'), false);
});
test('audit snapshots allow only explicitly named fields and exclude secrets', () => {
  const u = auditSnapshot('user', {
    id: 2,
    email: 'a@example.com',
    role: 'viewer',
    hash_password: 'secret',
    password: 'secret',
    auth_version: 1,
    claims: { token: 'secret' },
  });
  assert.deepEqual(u, { id: 2, email: 'a@example.com', role: 'viewer' });
  const c = auditSnapshot('collector', {
    id: 'c',
    key: 'secret',
    key_hash: 'secret',
    site_id: 'a',
    enabled: true,
  });
  assert.deepEqual(c, { id: 'c', site_id: 'a', enabled: true });
  const d = auditSnapshot('device', {
    id: 'd',
    credential_ref: 'lab-public',
    community: 'secret',
    credentials: { password: 'secret' },
    archived_at: new Date('2026-12-11T00:00:00Z'),
  });
  assert.deepEqual(d, {
    id: 'd',
    credential_ref: 'lab-public',
    archived_at: '2026-12-11T00:00:00.000Z',
  });
  assert.deepEqual(
    auditSnapshot('session', {
      access_token: 'secret',
      refresh_token: 'secret',
    }),
    {},
  );
  assert.throws(() => auditSnapshot('unknown', { id: 'd' }));
});
test('audit before/after scope snapshots are independent and preserve empty grants', () => {
  const list = ['a'];
  const before = auditSnapshot('user_scope', { site_ids: list });
  list.push('b');
  assert.deepEqual(before, { site_ids: ['a'] });
  assert.deepEqual(auditSnapshot('user_scope', { site_ids: [] }), {
    site_ids: [],
  });
  assert.deepEqual(
    auditSnapshot('user_scope', { site_ids: [{ secret: 'bad' }] }),
    {},
  );
});
test('site migration backfills default site, enforces same-site collector and preserves initial tables (mock runner)', async () => {
  const { SitesAndAudit1796954500000 } = load(
    'database/migrations/1796954500000-SitesAndAudit.ts',
  );
  const m = new SitesAndAudit1796954500000();
  const sql = [];
  await m.up({ query: async (s) => sql.push(s) });
  assert.deepEqual(
    sql.filter((s) => s.startsWith('CREATE TABLE')).map((s) => s.split(' ')[2]),
    ['sites', 'user_sites', 'audit_logs'],
  );
  assert.ok(
    sql.some((s) =>
      s.includes("INSERT INTO sites(id,name) VALUES ('default-site'"),
    ),
  );
  assert.ok(
    sql.some((s) =>
      s.includes(
        'FOREIGN KEY(collector_id,site_id) REFERENCES collectors(id,site_id)',
      ),
    ),
  );
  assert.equal(
    sql.filter((s) =>
      s.includes(
        "ADD COLUMN site_id varchar(80) NOT NULL DEFAULT 'default-site'",
      ),
    ).length,
    2,
  );
  assert.ok(!sql.some((s) => /^DROP TABLE|^TRUNCATE|^DELETE FROM/.test(s)));
  sql.length = 0;
  await m.down({ query: async (s) => sql.push(s) });
  assert.deepEqual(
    sql.filter((s) => s.startsWith('DROP TABLE')),
    ['DROP TABLE audit_logs', 'DROP TABLE user_sites', 'DROP TABLE sites'],
  );
  assert.ok(
    sql.some((s) =>
      s.includes(
        'ADD CONSTRAINT fk_devices_collector FOREIGN KEY(collector_id)',
      ),
    ),
  );
});
