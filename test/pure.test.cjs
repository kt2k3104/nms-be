// Independent tests for pure TypeScript business rules (no Nest or DB runtime).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const p = path.resolve(__dirname, '../src/modules/monitoring/alerts.ts');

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

const { evaluateAlerts, resolutionReason, sampleStatus, getRule } = m.exports;

const base = { snmp_ok: true, reachable: true };

test('normal, no data and disabled thresholds', () => {
  assert.deepEqual(evaluateAlerts({ ...base, cpu_pct: 80 }), []);
  assert.deepEqual(evaluateAlerts({ ...base, cpu_pct: null }), []);
  assert.deepEqual(
    evaluateAlerts({ ...base, cpu_pct: 99 }, [
      { code: 'HIGH_CPU', threshold: 80, enabled: false },
    ]),
    [],
  );
});

test('threshold overrides and boundary', () => {
  const rules = [{ code: 'HIGH_CPU', threshold: 90, enabled: true }];

  assert.deepEqual(evaluateAlerts({ ...base, cpu_pct: 90 }, rules), []);

  assert.deepEqual(evaluateAlerts({ ...base, cpu_pct: 90.01 }, rules), [
    'HIGH_CPU',
  ]);

  assert.equal(getRule('HIGH_MEMORY', rules).threshold, 85);
});

test('differentiate unreachable, SNMP and ICMP', () => {
  assert.deepEqual(
    evaluateAlerts({ snmp_ok: false, reachable: false, packet_loss: 100 }),
    ['DEVICE_UNREACHABLE', 'PACKET_LOSS'],
  );

  assert.deepEqual(evaluateAlerts({ snmp_ok: false, reachable: true }), [
    'SNMP_UNAVAILABLE',
  ]);

  assert.deepEqual(evaluateAlerts({ snmp_ok: true, reachable: false }), [
    'ICMP_UNAVAILABLE',
  ]);
});

test('interfaces: deliberately disabled, down, duplicate IDs', () => {
  assert.deepEqual(
    evaluateAlerts({
      ...base,
      interfaces: [
        { index: '1', admin_status: 2, oper_status: 2 },
        { index: '2', admin_status: 1, oper_status: 2 },
        { index: '2', admin_status: 1, oper_status: 2 },
      ],
    }),
    ['INTERFACE_DOWN:2'],
  );
});

test('missing telemetry does not resolve incident', () => {
  assert.equal(resolutionReason('HIGH_CPU', { snmp_ok: false }, []), null);
  assert.equal(
    resolutionReason('HIGH_CPU', { ...base, cpu_pct: 79 }, []),
    'recovered',
  );
  assert.equal(
    resolutionReason('HIGH_CPU', { snmp_ok: false }, [
      { code: 'HIGH_CPU', threshold: 80, enabled: false },
    ]),
    'rule_disabled',
  );
});

test('interface resolution requires evidence', () => {
  assert.equal(resolutionReason('INTERFACE_DOWN:1', base, []), null);

  assert.equal(
    resolutionReason(
      'INTERFACE_DOWN:1',
      {
        ...base,
        interfaces: [{ index: '1', admin_status: 1, oper_status: 1 }],
      },
      [],
    ),
    'recovered',
  );

  assert.equal(
    resolutionReason(
      'INTERFACE_DOWN:1',
      { ...base, interfaces: [{ index: '1', admin_status: 2 }] },
      [],
    ),
    'interface_disabled',
  );
});

test('reachability recovery is evidence based', () => {
  assert.equal(
    resolutionReason('DEVICE_UNREACHABLE', { snmp_ok: false }, []),
    null,
  );

  assert.equal(
    resolutionReason(
      'DEVICE_UNREACHABLE',
      { snmp_ok: false, reachable: true },
      [],
    ),
    'recovered',
  );

  assert.equal(
    resolutionReason('ICMP_UNAVAILABLE', { snmp_ok: true }, []),
    null,
  );

  assert.equal(resolutionReason('SNMP_UNAVAILABLE', base, []), 'recovered');
});

test('sample status and unknown are distinct', () => {
  assert.equal(sampleStatus(base), 'ONLINE');

  assert.equal(sampleStatus({ snmp_ok: true, reachable: false }), 'DEGRADED');

  assert.equal(sampleStatus({ snmp_ok: false, reachable: true }), 'DEGRADED');

  assert.equal(
    sampleStatus({ snmp_ok: false, reachable: false }),
    'UNREACHABLE',
  );

  assert.equal(sampleStatus({ snmp_ok: false }), 'UNKNOWN');
});
