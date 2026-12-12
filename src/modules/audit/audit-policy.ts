// Only explicitly approved scalar fields, never request bodies or arbitrary JSON.
const fields: Record<string, readonly string[]> = {
  user: ['id', 'username', 'email', 'full_name', 'role', 'status'],
  device: [
    'id',
    'name',
    'host',
    'source',
    'collector_id',
    'site_id',
    'profile',
    'snmp_port',
    'credential_ref',
    'enabled',
    'config_version',
    'archived_at',
  ],
  collector: ['id', 'name', 'site_id', 'enabled', 'poll_seconds'],
  site: ['id', 'name', 'location', 'description', 'archived_at'],
  alert: [
    'id',
    'device_id',
    'code',
    'acknowledged_at',
    'acknowledged_by',
    'resolved_at',
    'resolution_reason',
  ],
  alert_rule: ['code', 'threshold', 'enabled'],
  user_scope: ['site_ids'],
  session: [],
};

export function auditSnapshot(
  kind: string,
  value: object | null | undefined,
): Record<string, unknown> | null {
  if (!value) return null;

  const allowed = fields[kind];

  if (!allowed) throw new Error('Unknown audit resource type');

  const out: Record<string, unknown> = {};

  for (const key of allowed) {
    const v = value[key];

    if (
      v === null ||
      typeof v === 'string' ||
      typeof v === 'number' ||
      typeof v === 'boolean'
    )
      out[key] = v;
    else if (v instanceof Date) out[key] = v.toISOString();
    else if (
      key === 'site_ids' &&
      Array.isArray(v) &&
      v.every((x) => typeof x === 'string')
    )
      out[key] = [...v];
  }

  return out;
}
