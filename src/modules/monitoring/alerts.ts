import type { IngestDto } from './ingest.dto';

export const DEFAULT_RULES = {
  HIGH_LATENCY: {
    field: 'latency_ms',
    threshold: 100,
    max: 600000,
    unit: 'ms',
  },
  PACKET_LOSS: { field: 'packet_loss', threshold: 10, max: 100, unit: '%' },
  HIGH_CPU: { field: 'cpu_pct', threshold: 80, max: 100, unit: '%' },
  HIGH_MEMORY: { field: 'memory_pct', threshold: 85, max: 100, unit: '%' },
} as const;

export type RuleCode = keyof typeof DEFAULT_RULES;

export type ThresholdRule = {
  code: string;
  threshold: number;
  enabled: boolean;
};

export function getRule(
  code: RuleCode,
  rules: ThresholdRule[] = [],
): ThresholdRule {
  return (
    rules.find((r) => r.code === code) || {
      code,
      threshold: DEFAULT_RULES[code].threshold,
      enabled: true,
    }
  );
}

export function evaluateAlerts(
  d: IngestDto,
  rules: ThresholdRule[] = [],
): string[] {
  const a: string[] = [];

  if (d.reachable === false && !d.snmp_ok) a.push('DEVICE_UNREACHABLE');
  else if (!d.snmp_ok) a.push('SNMP_UNAVAILABLE');

  if (d.reachable === false && d.snmp_ok) a.push('ICMP_UNAVAILABLE');

  for (const code of Object.keys(DEFAULT_RULES) as RuleCode[]) {
    const r = getRule(code, rules),
      value = d[DEFAULT_RULES[code].field];

    if (r.enabled && typeof value === 'number' && value > r.threshold)
      a.push(code);
  }

  for (const i of d.interfaces || [])
    if (i.admin_status === 1 && i.oper_status === 2)
      a.push(`INTERFACE_DOWN:${i.index}`);

  return [...new Set(a)];
}

// Missing metrics are not proof of recovery. For example, a failed SNMP
// request cannot close an existing CPU alarm or port-down incident.
export function resolutionReason(
  code: string,
  d: IngestDto,
  rules: ThresholdRule[],
): string | null {
  if (Object.prototype.hasOwnProperty.call(DEFAULT_RULES, code)) {
    const k = code as RuleCode,
      r = getRule(k, rules);

    if (!r.enabled) return 'rule_disabled';

    const value = d[DEFAULT_RULES[k].field];

    return typeof value === 'number' && value <= r.threshold
      ? 'recovered'
      : null;
  }

  if (code === 'DEVICE_UNREACHABLE')
    return d.snmp_ok || d.reachable === true ? 'recovered' : null;

  if (code === 'SNMP_UNAVAILABLE') return d.snmp_ok ? 'recovered' : null;

  if (code === 'ICMP_UNAVAILABLE')
    return d.reachable === true ? 'recovered' : null;

  if (code.startsWith('INTERFACE_DOWN:')) {
    const i = d.interfaces?.find(
      (x) => x.index === code.slice('INTERFACE_DOWN:'.length),
    );

    if (i?.admin_status === 2) return 'interface_disabled';

    if (i?.admin_status === 1 && i.oper_status === 1) return 'recovered';
  }

  return null;
}

export function severity(code: string): string {
  return code === 'DEVICE_UNREACHABLE' ? 'critical' : 'warning';
}

export function sampleStatus(data: {
  snmp_ok?: boolean;
  reachable?: boolean;
}): string {
  if (data.snmp_ok === true)
    return data.reachable === false ? 'DEGRADED' : 'ONLINE';

  if (data.reachable === true) return 'DEGRADED';

  if (data.snmp_ok === false && data.reachable === false) return 'UNREACHABLE';

  return 'UNKNOWN';
}
