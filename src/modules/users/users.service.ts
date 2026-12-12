import { recordAudit } from '../audit/audit-write';
import { UserSite } from '../../entities/user-site.entity';
import {
  ConflictException,
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { User } from '../../entities/user.entity';
import { UserRole, UserStatus } from '../../common/enums/user.enum';
import { hashPassword } from '../../utils/bcrypt';
import { passwordBytes, publicUser } from '../auth/user-security';
import { CreateUserDto, UpdateUserDto, UserQuery } from './users.dto';

@Injectable()
export class UsersService {
  constructor(private readonly db: DataSource) {}

  async list(q: UserQuery) {
    const qb = this.db.getRepository(User).createQueryBuilder('u');

    if (q.search)
      qb.where(
        '(u.email ILIKE :q OR u.username ILIKE :q OR u.full_name ILIKE :q)',
        { q: `%${q.search}%` },
      );

    const limit = q.limit ?? 50,
      offset = q.offset ?? 0;

    const [rows, total] = await qb
      .orderBy('u.id', 'ASC')
      .skip(offset)
      .take(limit)
      .getManyAndCount();

    return { items: rows.map(publicUser), total, limit, offset };
  }

  async detail(id: number) {
    const u = await this.db.getRepository(User).findOneBy({ id });

    if (!u) throw new NotFoundException('User not found');

    return publicUser(u);
  }

  private async adminTransaction<T>(
    actor: number,
    fn: (tx: EntityManager) => Promise<T>,
  ) {
    return this.db.transaction(async (tx) => {
      await tx.query('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE');

      const a = await tx.getRepository(User).findOneBy({ id: actor });

      if (a?.role !== UserRole.ADMIN || a.status !== UserStatus.ACTIVE)
        throw new ForbiddenException();

      return fn(tx);
    });
  }

  private async unique<T>(fn: () => Promise<T>) {
    try {
      return await fn();
    } catch (e) {
      if (e?.code === '23505')
        throw new ConflictException('Username or email already exists');

      throw e;
    }
  }

  async create(actor: number, dto: CreateUserDto) {
    passwordBytes(dto.password);

    const hash = await hashPassword(dto.password);

    return this.unique(() =>
      this.adminTransaction(actor, async (tx) => {
        const repo = tx.getRepository(User);

        const u = await repo.save(
          repo.create({
            username: dto.username.toLowerCase(),
            email: dto.email.trim().toLowerCase(),
            full_name: dto.full_name.trim(),
            role: dto.role,
            status: UserStatus.ACTIVE,
            hash_password: hash,
          }),
        );

        await recordAudit(
          tx,
          'USER_CREATED',
          'user',
          u.id,
          null,
          publicUser(u),
        );

        return publicUser(u);
      }),
    );
  }

  private async change(
    actor: number,
    id: number,
    patch: Partial<User>,
    revoke: boolean,
    action: string,
  ) {
    return this.unique(() =>
      this.adminTransaction(actor, async (tx) => {
        const repo = tx.getRepository(User);

        const u = await repo
          .createQueryBuilder('u')
          .addSelect('u.auth_version')
          .where('u.id = :id', { id })
          .getOne();

        if (!u) throw new NotFoundException('User not found');

        const role = patch.role ?? u.role,
          status = patch.status ?? u.status;

        if (
          u.role === UserRole.ADMIN &&
          u.status === UserStatus.ACTIVE &&
          (role !== UserRole.ADMIN || status !== UserStatus.ACTIVE) &&
          (await repo.countBy({
            role: UserRole.ADMIN,
            status: UserStatus.ACTIVE,
          })) <= 1
        )
          throw new ConflictException(
            'Cannot remove last active administrator',
          );

        const before = publicUser(u);

        if (
          patch.role !== undefined &&
          patch.role !== u.role &&
          (patch.role === UserRole.ADMIN || u.role === UserRole.ADMIN)
        ) {
          const memberships = tx.getRepository(UserSite);

          const old = (await memberships.findBy({ user_id: id }))
            .map((x) => x.site_id)
            .sort();

          if (old.length) {
            await memberships.delete({ user_id: id });

            await recordAudit(
              tx,
              'USER_SCOPE_UPDATED',
              'user_scope',
              id,
              { site_ids: old },
              { site_ids: [] },
            );
          }
        }

        Object.assign(u, patch);

        if (revoke) u.auth_version++;

        await repo.save(u);

        const after = publicUser(u);

        await recordAudit(tx, action, 'user', id, before, after);

        return after;
      }),
    );
  }

  update(actor: number, id: number, d: UpdateUserDto) {
    const patch: Partial<User> = {};

    if (d.full_name !== undefined) patch.full_name = d.full_name.trim();

    if (d.username !== undefined) patch.username = d.username.toLowerCase();

    if (d.email !== undefined) patch.email = d.email.trim().toLowerCase();

    return this.change(actor, id, patch, d.email !== undefined, 'USER_UPDATED');
  }

  role(actor: number, id: number, role: UserRole) {
    return this.change(actor, id, { role }, true, 'USER_ROLE_UPDATED');
  }

  status(actor: number, id: number, status: UserStatus) {
    return this.change(actor, id, { status }, true, 'USER_STATUS_UPDATED');
  }

  async reset(actor: number, id: number, password: string) {
    passwordBytes(password);

    return this.change(
      actor,
      id,
      { hash_password: await hashPassword(password) },
      true,
      'USER_PASSWORD_RESET',
    );
  }
}
