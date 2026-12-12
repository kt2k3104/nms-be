import { Logger } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { AuditLog } from '../../entities/audit-log.entity';
import { auditContext } from '../../common/security/request-context';
import { auditSnapshot } from './audit-policy';

type Actor = { id: number; role?: string };

export async function recordAudit(
  tx: EntityManager,
  action: string,
  kind: string,
  id: string | number | null,
  before?: object | null,
  after?: object | null,
  actor?: Actor,
  outcome = 'SUCCESS',
) {
  await tx.getRepository(AuditLog).insert({
    ...auditContext(),
    ...(actor ? { actor_id: actor.id, actor_role: actor.role ?? null } : {}),
    action,
    resource_type: kind,
    resource_id: id === null ? null : String(id),
    old_values: auditSnapshot(kind, before),
    new_values: auditSnapshot(kind, after),
    outcome,
  });
}

// Redis session operations cannot participate in a PostgreSQL transaction.
// A logging failure must not turn a successful logout into an apparent failure.

export async function sessionAudit(
  tx: EntityManager,
  action: string,
  actor?: Actor,
  outcome = 'SUCCESS',
) {
  try {
    await recordAudit(
      tx,
      action,
      'session',
      actor?.id ?? null,
      null,
      null,
      actor,
      outcome,
    );
  } catch {
    Logger.error('Session audit write failed', 'Audit');
  }
}
