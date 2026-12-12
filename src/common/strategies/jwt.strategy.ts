import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { DataSource } from 'typeorm';
import { TokenService } from '../../modules/auth/token.service';
import { validClaims } from '../../modules/auth/session.logic';
import { activeUser } from '../../modules/auth/user-security';
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly db: DataSource,
    private readonly tokens: TokenService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.getOrThrow<string>('app.token_jwt_secret_key'),
      algorithms: ['HS256'],
      ignoreExpiration: false,
    });
  }

  async validate(payload: unknown) {
    if (!validClaims(payload, 'access')) throw new UnauthorizedException();

    const u = await activeUser(this.db.manager, payload.sub);

    if (u.auth_version !== payload.ver) throw new UnauthorizedException();

    await this.tokens.assertAccess(payload);

    return Object.assign(u, { claims: payload });
  }
}
