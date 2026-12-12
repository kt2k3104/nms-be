import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Server as HttpServer } from 'node:http';
import { Server, Socket } from 'socket.io';
import { DataSource } from 'typeorm';
import { TokenService } from '../auth/token.service';
import { Claims, validClaims } from '../auth/session.logic';
import { User } from '../../entities/user.entity';
import { UserStatus } from '../../common/enums/user.enum';
import type { SiteScope } from '../../common/security/site-policy';
import { scopeFor } from '../../common/security/scope';
import { Change, EventKind, visibleChanges } from './realtime-policy';

@Injectable()
export class RealtimeService implements OnModuleDestroy {
  private readonly logger = new Logger(RealtimeService.name);
  private io?: Server;
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;
  private stopped = false;
  private pending = new Map<string, Change>();

  constructor(
    private readonly db: DataSource,
    private readonly tokens: TokenService,
    private readonly jwt: JwtService,
  ) {}

  // Queue only invalidations, never JWTs, telemetry or secrets. Call after commit.
  notify(site_id: string, ...kinds: EventKind[]) {
    if (this.stopped) return;
    for (const kind of kinds)
      this.pending.set(`${site_id}:${kind}`, { kind, site_id });
  }

  private async withAuthorization<T>(
    p: Claims,
    fn: (scope: SiteScope) => T | Promise<T>,
  ): Promise<T> {
    if (!validClaims(p, 'access')) throw new Error('Unauthorized');

    // Scope/role/status writes increment auth_version. A shared row lock serializes
    // the authorization and queued emission against their PostgreSQL commit.
    return this.db.transaction(async (tx) => {
      const user = await tx
        .getRepository(User)
        .createQueryBuilder('u')
        .addSelect('u.auth_version')
        .where('u.id = :id', { id: p.sub })
        .setLock('pessimistic_read')
        .getOne();

      if (
        !user ||
        user.status !== UserStatus.ACTIVE ||
        user.auth_version !== p.ver
      )
        throw new Error('Unauthorized');

      const scope = await scopeFor(tx, user);

      await this.tokens.assertAccess(p);

      if (!validClaims(p, 'access')) throw new Error('Unauthorized');

      return fn(scope);
    });
  }

  attach(http: HttpServer, origins: string[]) {
    if (this.io) throw new Error('Realtime already attached');

    this.io = new Server(http, {
      path: '/socket.io',
      transports: ['websocket'],
      maxHttpBufferSize: 8192,
      cors: { origin: origins },
      allowRequest: (req, done) =>
        done(null, !req.headers.origin || origins.includes(req.headers.origin)),
    });

    const io = this.io;

    io.use(async (socket, next) => {
      try {
        const token = socket.handshake.auth?.token;

        if (typeof token !== 'string' || token.length > 4096)
          throw new Error('Unauthorized');

        const p: unknown = await this.jwt.verifyAsync(token, {
          secret: process.env.TOKEN_JWT_SECRET_KEY,
          algorithms: ['HS256'],
        });

        if (!validClaims(p, 'access')) throw new Error('Unauthorized');

        await this.withAuthorization(p, () => undefined);

        socket.data.claims = p;

        // No raw token needed after handshake.
        delete socket.handshake.auth.token;

        next();
      } catch {
        next(new Error('Unauthorized'));
      }
    });

    io.on('connection', (socket) => {
      // Server owns room membership. There is no client join/subscribe handler.
      void this.sync(socket, []);
    });

    this.timer = setInterval(() => {
      void this.flush();
    }, 2000);

    this.timer.unref();
  }

  private async sync(socket: Socket, changes: Change[]) {
    try {
      await this.withAuthorization(
        socket.data.claims as Claims,

        async (scope) => {
          if (!socket.connected || this.stopped) return;

          const desired = new Set(
            scope === null ? ['scope:admin'] : scope.map((s) => `site:${s}`),
          );

          for (const room of socket.rooms)
            if (room !== socket.id && !desired.has(room))
              await socket.leave(room);

          for (const room of desired)
            if (!socket.rooms.has(room)) await socket.join(room);

          const visible = visibleChanges(changes, scope);

          // Re-check even for idle sockets; never broadcast based solely on stale rooms.
          if (
            visible.length &&
            socket.connected &&
            validClaims(socket.data.claims, 'access')
          )
            socket.volatile.emit('nms.changed', {
              changes: visible,
              at: new Date().toISOString(),
            });
        },
      );
    } catch {
      if (socket.connected) {
        socket.emit('auth.session.revoked');
        socket.disconnect(true);
      }
    }
  }

  private async flush() {
    if (this.busy || this.stopped || !this.io) return;

    this.busy = true;

    const changes = [...this.pending.values()];

    this.pending.clear();

    try {
      await Promise.all(
        [...this.io.sockets.sockets.values()].map((s) => this.sync(s, changes)),
      );
    } catch {
      this.logger.warn(
        'Realtime dispatch failed; clients will resync through REST',
      );
    } finally {
      this.busy = false;
    }
  }

  onModuleDestroy() {
    this.stopped = true;

    if (this.timer) clearInterval(this.timer);

    this.pending.clear();

    this.io?.disconnectSockets(true);

    this.io?.engine.close();
  }
}
