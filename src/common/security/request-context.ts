import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import type { User } from '../../entities/user.entity';

const storage = new AsyncLocalStorage<{ request: Request; id: string }>();

export function requestContext(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const id = randomUUID();

  res.setHeader('X-Request-Id', id);

  storage.run({ request: req, id }, next);
}

export function auditContext() {
  const ctx = storage.getStore();

  const req = ctx?.request;

  const user = (req as (Request & { user?: User }) | undefined)?.user;

  return {
    actor_id: user?.id ?? null,
    actor_role: user?.role ?? null,
    request_id: ctx?.id ?? null,
    ip_address:
      (req?.ip || req?.socket.remoteAddress || '').slice(0, 80) || null,
    user_agent: (req?.get('user-agent') || '').slice(0, 512) || null,
  };
}
