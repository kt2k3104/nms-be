const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const p = path.resolve(__dirname, '../src/modules/realtime/realtime-policy.ts');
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
const { visibleChanges, statusChanges } = m.exports;
test('realtime invalidations respect global, empty and restricted scopes', () => {
  const changes = [
    { kind: 'metrics.updated', site_id: 'a' },
    { kind: 'alerts.updated', site_id: 'b' },
  ];
  assert.deepEqual(visibleChanges(changes, null), changes);
  assert.deepEqual(visibleChanges(changes, []), []);
  assert.deepEqual(visibleChanges(changes, ['b']), [changes[1]]);
  assert.deepEqual(visibleChanges(changes, ['A']), []);
});
test('status scanner emits only transitions or configuration changes', () => {
  const prev = new Map([
    ['d', { site_id: 'a', status: 'ONLINE', config: 'v1' }],
  ]);
  const unchanged = new Map(prev);
  assert.deepEqual(statusChanges(prev, unchanged, 'device'), []);
  assert.deepEqual(
    statusChanges(
      prev,
      new Map([['d', { site_id: 'a', status: 'UNKNOWN', config: 'v1' }]]),
      'device',
    ),
    [{ kind: 'device.status.changed', site_id: 'a' }],
  );
  assert.deepEqual(
    statusChanges(
      prev,
      new Map([['d', { site_id: 'a', status: 'ONLINE', config: 'v2' }]]),
      'device',
    ),
    [{ kind: 'device.updated', site_id: 'a' }],
  );
});
test('scanner detects additions and removal with resource site', () => {
  const c = new Map([['c', { site_id: 'b', status: 'OFFLINE', config: 'v1' }]]);
  assert.deepEqual(statusChanges(new Map(), c, 'collector'), [
    { kind: 'collector.updated', site_id: 'b' },
    { kind: 'collector.status.changed', site_id: 'b' },
  ]);
  assert.deepEqual(statusChanges(c, new Map(), 'collector'), [
    { kind: 'collector.updated', site_id: 'b' },
  ]);
});
