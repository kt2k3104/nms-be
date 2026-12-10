import { evaluateAlerts } from './alerts';
import { IngestDto } from './ingest.dto';

describe('evaluateAlerts', () => {
  const base = { snmp_ok: true, reachable: true } as IngestDto;

  it('does not alarm on normal data', () =>
    expect(evaluateAlerts({ ...base, cpu_pct: 30 })).toEqual([]));

  it('distinguishes SNMP failure from device reachability', () =>
    expect(evaluateAlerts({ ...base, snmp_ok: false })).toEqual([
      'SNMP_UNAVAILABLE',
    ]));

  it('detects unreachable device and high loss', () =>
    expect(
      evaluateAlerts({
        ...base,
        snmp_ok: false,
        reachable: false,
        packet_loss: 100,
      }),
    ).toEqual(['DEVICE_UNREACHABLE', 'PACKET_LOSS']));

  it('does not mark deliberately disabled ports as failures', () =>
    expect(
      evaluateAlerts({
        ...base,
        interfaces: [{ index: '1', admin_status: 2, oper_status: 2 }],
      }),
    ).toEqual([]));

  it('detects enabled interface down and high CPU', () =>
    expect(
      evaluateAlerts({
        ...base,
        cpu_pct: 90,
        interfaces: [{ index: '1', admin_status: 1, oper_status: 2 }],
      }),
    ).toEqual(['HIGH_CPU', 'INTERFACE_DOWN:1']));
});
