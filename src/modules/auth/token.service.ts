import {
  Injectable,
  UnauthorizedException,
  HttpException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { RedisService } from '../../services/redis/redis.service';
import { ACCESS_SECONDS, REFRESH_SECONDS } from './auth.config';
import {
  Claims,
  digest,
  LIMIT_SCRIPT,
  ROTATE_SCRIPT,
  sessionKey,
  validClaims,
} from './session.logic';
import { User } from '../../entities/user.entity';

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly redis: RedisService,
  ) {}
  private async pair(user: User, sid: string, refreshExp: number) {
    const now = Math.floor(Date.now() / 1000);

    if (refreshExp <= now) throw new UnauthorizedException();

    const common = { sub: user.id, ver: user.auth_version, sid };

    const access = {
      ...common,
      type: 'access',
      jti: randomUUID(),
      exp: Math.min(now + ACCESS_SECONDS, refreshExp),
    };

    const refresh = {
      ...common,
      type: 'refresh',
      jti: randomUUID(),
      exp: refreshExp,
    };

    const [access_token, refresh_token] = await Promise.all([
      this.jwt.signAsync(access, {
        secret: process.env.TOKEN_JWT_SECRET_KEY,
        algorithm: 'HS256',
      }),
      this.jwt.signAsync(refresh, {
        secret: process.env.REFRESH_JWT_SECRET_KEY,
        algorithm: 'HS256',
      }),
    ]);

    return {
      access_token,
      refresh_token,
      expires_in: access.exp - now,
      record: JSON.stringify({
        access: digest(access.jti),
        refresh: digest(refresh.jti),
      }),
    };
  }

  async create(user: User) {
    const sid = randomUUID();
    const { record, ...pair } = await this.pair(
      user,
      sid,
      Math.floor(Date.now() / 1000) + REFRESH_SECONDS,
    );
    await this.redis.run((c) =>
      c.set(sessionKey({ sub: user.id, sid }), record, 'EX', REFRESH_SECONDS),
    );
    return pair;
  }

  async verifyRefresh(token: string): Promise<Claims> {
    let claims: unknown;
    try {
      claims = await this.jwt.verifyAsync(token, {
        secret: process.env.REFRESH_JWT_SECRET_KEY,
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }
    if (!validClaims(claims, 'refresh')) throw new UnauthorizedException();
    return claims;
  }

  async refresh(user: User, p: Claims) {
    const { record, ...pair } = await this.pair(user, p.sid, p.exp);
    const result = await this.redis.run((c) =>
      c.eval(ROTATE_SCRIPT, 1, sessionKey(p), digest(p.jti), record),
    );
    if (result !== 1)
      throw new UnauthorizedException('Expired or reused refresh token');
    return pair;
  }

  async assertAccess(p: Claims) {
    const raw = await this.redis.run((c) => c.get(sessionKey(p)));
    if (!raw || JSON.parse(raw).access !== digest(p.jti))
      throw new UnauthorizedException('Session expired or revoked');
  }

  async revoke(p: Claims) {
    await this.redis.run((c) => c.del(sessionKey(p)));
  }

  async limitLogin(email: string, ip: string) {
    for (const [key, max] of [
      [`ip:${digest(ip)}`, 60],
      [`pair:${digest(ip + '|' + email)}`, 10],
    ] as const) {
      const n = await this.redis.run((c) =>
        c.eval(LIMIT_SCRIPT, 1, `nms:auth:limit:${key}`, 300),
      );
      if (Number(n) > max)
        throw new HttpException('Too many login attempts', 429);
    }
  }
}
