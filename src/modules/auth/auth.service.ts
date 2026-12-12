import { recordAudit, sessionAudit } from '../audit/audit-write';
import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { User } from '../../entities/user.entity';
import { UserRole, UserStatus } from '../../common/enums/user.enum';
import { compare, hashPassword } from '../../utils/bcrypt';
import { LoginReq } from './dto/login.req';
import { ChangePasswordDto, ProfileDto } from './dto/session.dto';
import { TokenService } from './token.service';
import { activeUser, passwordBytes, publicUser } from './user-security';
import { Claims } from './session.logic';

// Fixed valid bcrypt hash for nonexistent users, avoiding a fast path on unknown email.
const DUMMY_HASH =
  '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

@Injectable()
export class AuthService implements OnApplicationBootstrap {
  constructor(
    private readonly db: DataSource,
    private readonly tokens: TokenService,
  ) {}

  async onApplicationBootstrap() {
    if (await this.db.showMigrations())
      throw new Error('Pending database migrations: run db:setup:prod first');

    if (
      !(await this.db
        .getRepository(User)
        .countBy({ role: UserRole.ADMIN, status: UserStatus.ACTIVE }))
    )
      throw new Error('No active administrator: run seed:prod first');
  }

  async login({ email, password }: LoginReq, ip: string) {
    email = email.trim().toLowerCase();

    // Reject rate-limited requests before database work; do not amplify a flood into audit writes.
    await this.tokens.limitLogin(email, ip);

    passwordBytes(password, 1);

    const u = await this.db
      .getRepository(User)
      .createQueryBuilder('u')
      .addSelect(['u.hash_password', 'u.auth_version'])
      .where('u.email = :email', { email })
      .getOne();

    const matches = await compare(password, u?.hash_password || DUMMY_HASH);

    if (!u || u.status !== UserStatus.ACTIVE || !matches) {
      await sessionAudit(this.db.manager, 'LOGIN_FAILED', undefined, 'FAILURE');

      throw new UnauthorizedException('Invalid credentials');
    }

    const pair = await this.tokens.create(u);

    await sessionAudit(this.db.manager, 'LOGIN_SUCCEEDED', u);

    return {
      success: true,
      message: 'Login successfully',
      data: { ...pair, user: publicUser(u) },
    };
  }

  async refresh(token: string) {
    const p = await this.tokens.verifyRefresh(token);

    const u = await activeUser(this.db.manager, p.sub);

    if (u.auth_version !== p.ver) throw new UnauthorizedException();

    return {
      success: true,
      message: 'Refresh successfully',
      data: { ...(await this.tokens.refresh(u, p)), user: publicUser(u) },
    };
  }

  async logout(token: string) {
    const p = await this.tokens.verifyRefresh(token);

    await this.tokens.revoke(p);

    const user = await this.db
      .getRepository(User)
      .findOneBy({ id: p.sub })
      .catch(() => null);

    await sessionAudit(this.db.manager, 'LOGOUT', user ?? { id: p.sub });

    return { success: true };
  }

  async logoutAll(p: Claims) {
    return this.db.transaction(async (tx) => {
      const r = await tx
        .getRepository(User)
        .update(
          { id: p.sub, auth_version: p.ver },
          { auth_version: () => 'auth_version + 1' },
        );

      if (!r.affected) throw new UnauthorizedException();

      await recordAudit(tx, 'LOGOUT_ALL', 'session', p.sub);

      return { success: true };
    });
  }

  async changePassword(p: Claims, dto: ChangePasswordDto) {
    passwordBytes(dto.current_password, 1);

    passwordBytes(dto.new_password);

    const u = await activeUser(this.db.manager, p.sub, true);

    if (
      u.auth_version !== p.ver ||
      !(await compare(dto.current_password, u.hash_password))
    )
      throw new UnauthorizedException('Invalid current password');

    const hash = await hashPassword(dto.new_password);

    return this.db.transaction(async (tx) => {
      const r = await tx
        .getRepository(User)
        .update(
          { id: u.id, auth_version: p.ver },
          { hash_password: hash, auth_version: () => 'auth_version + 1' },
        );

      if (!r.affected)
        throw new ConflictException('Account changed; sign in again');

      await recordAudit(tx, 'PASSWORD_CHANGED', 'user', u.id);

      return { success: true };
    });
  }

  async profile(p: Claims, dto: ProfileDto) {
    return this.db.transaction(async (tx) => {
      await tx.query('LOCK TABLE users IN ROW EXCLUSIVE MODE');

      const repo = tx.getRepository(User);

      const u = await repo
        .createQueryBuilder('u')
        .addSelect('u.auth_version')
        .where('u.id = :id', { id: p.sub })
        .setLock('pessimistic_write')
        .getOne();

      if (!u || u.status !== UserStatus.ACTIVE || u.auth_version !== p.ver)
        throw new UnauthorizedException();

      const before = publicUser(u);

      u.full_name = dto.full_name.trim();

      await repo.save(u);

      const after = publicUser(u);

      await recordAudit(tx, 'PROFILE_UPDATED', 'user', u.id, before, after);

      return after;
    });
  }
}
