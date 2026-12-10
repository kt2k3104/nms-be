import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { UserRepository } from '../../repositories/user.repository';
import { UserStatus } from '../enums/user.enum';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly users: UserRepository,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.getOrThrow<string>('app.token_jwt_secret_key'),
      algorithms: ['HS256'],
      ignoreExpiration: false,
    });
  }

  async validate(payload: { sub: number; type: string }) {
    if (payload.type !== 'access' || !Number.isInteger(payload.sub))
      throw new UnauthorizedException();

    const user = await this.users.findById(payload.sub);

    if (!user || user.status !== UserStatus.ACTIVE)
      throw new UnauthorizedException();

    return user;
  }
}
