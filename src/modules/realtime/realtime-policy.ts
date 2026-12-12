export type EventKind =
  | 'metrics.updated'
  | 'alerts.updated'
  | 'alert.created'
  | 'alert.resolved'
  | 'alert.acknowledged'
  | 'device.updated'
  | 'collector.updated'
  | 'device.status.changed'
  | 'collector.status.changed';

export type Change = { kind: EventKind; site_id: string };

export function visibleChanges(
  changes: Change[],
  scope: readonly string[] | null,
): Change[] {
  const allowed = scope === null ? null : new Set(scope);

  return changes.filter((c) => allowed === null || allowed.has(c.site_id));
}

export function statusChanges(
  previous: Map<string, { site_id: string; status: string; config: string }>,
  current: Map<string, { site_id: string; status: string; config: string }>,
  resource: 'device' | 'collector',
): Change[] {
  const changes: Change[] = [];

  for (const [id, row] of current) {
    const old = previous.get(id);

    if (!old || old.config !== row.config)
      changes.push({ kind: `${resource}.updated`, site_id: row.site_id });

    if (!old || old.status !== row.status)
      changes.push({
        kind: `${resource}.status.changed`,
        site_id: row.site_id,
      });
  }

  for (const [id, row] of previous)
    if (!current.has(id))
      changes.push({ kind: `${resource}.updated`, site_id: row.site_id });

  return changes;
}
