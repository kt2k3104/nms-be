const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { randomUUID } = require('node:crypto');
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
const { validClaims, digest, sessionKey, ROTATE_SCRIPT } = load(
  'modules/auth/session.logic.ts',
);
const make = () => ({
  sub: 1,
  sid: randomUUID(),
  jti: randomUUID(),
  ver: 0,
  type: 'access',
  exp: Math.floor(Date.now() / 1000) + 100,
});
test('token kind separation, required expiration and valid IDs', () => {
  const p = make();
  assert.ok(validClaims(p, 'access'));
  assert.ok(!validClaims(p, 'refresh'));
  for (const bad of [
    { sub: 0 },
    { sub: '1' },
    { sid: 'bad' },
    { jti: undefined },
    { exp: undefined },
    { exp: 1 },
    { ver: -1 },
    { ver: undefined },
  ])
    assert.equal(validClaims({ ...p, ...bad }, 'access'), false);
});
test('session identity is stable across token rotation and isolated per user/session', () => {
  const p = make();
  assert.equal(sessionKey(p), sessionKey({ ...p, jti: randomUUID() }));
  assert.notEqual(sessionKey(p), sessionKey({ ...p, sid: randomUUID() }));
  assert.notEqual(sessionKey(p), sessionKey({ ...p, sub: 2 }));
  assert.equal(digest(p.jti).length, 64);
  assert.notEqual(digest(p.jti), p.jti);
});
test('rotation script explicitly checks old identifier, preserves TTL and revokes replay', () => {
  assert.match(ROTATE_SCRIPT, /s\.refresh~=ARGV\[1\]/);
  assert.match(ROTATE_SCRIPT, /redis\.call\('DEL',KEYS\[1\]\)/);
  assert.match(ROTATE_SCRIPT, /PTTL/);
  assert.match(ROTATE_SCRIPT, /'PX',ttl/);
});
test('initial migration creates all six tables and reverses dependency order (mock runner)', async () => {
  const { InitialSchema1796954400000 } = load(
    'database/migrations/1796954400000-InitialSchema.ts',
  );
  const m = new InitialSchema1796954400000();
  const calls = [];
  await m.up({ query: async (s) => calls.push(s) });
  const creates = calls
    .filter((s) => s.startsWith('CREATE TABLE'))
    .map((s) => s.split(' ')[2]);
  assert.deepEqual(creates, [
    'users',
    'collectors',
    'devices',
    'metric_samples',
    'alerts',
    'alert_rules',
  ]);
  assert.ok(calls.some((s) => s.includes('uq_alerts_open')));
  calls.length = 0;
  await m.down({ query: async (s) => calls.push(s) });
  assert.deepEqual(
    calls.filter((s) => s.startsWith('DROP TABLE')).map((s) => s.split(' ')[2]),
    creates.reverse(),
  );
});
