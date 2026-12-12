import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Site } from '../../entities/site.entity';
import { User } from '../../entities/user.entity';
import { UserSite } from '../../entities/user-site.entity';
import { Collector } from '../../entities/collector.entity';
import { Device } from '../../entities/device.entity';
import { UserRole, UserStatus } from '../../common/enums/user.enum';
import {
  requireActiveSite,
  requireScope,
  restrict,
  scopeFor,
} from '../../common/security/scope';
import { recordAudit } from '../audit/audit-write';
import { auditSnapshot } from '../audit/audit-policy';
import { AssignSitesDto, CreateSiteDto, PatchSiteDto } from './sites.dto';

@Injectable()
export class SitesService {
  constructor(private readonly db: DataSource) {}

  async list(user: User) {
    const scope = await scopeFor(this.db.manager, user);

    return restrict(
      this.db.getRepository(Site).createQueryBuilder('s'),
      's.id',
      scope,
    )
      .orderBy('s.id', 'ASC')
      .getMany();
  }

  async detail(id: string, user: User) {
    requireScope(await scopeFor(this.db.manager, user), id);

    const s = await this.db.getRepository(Site).findOneBy({ id });

    if (!s) throw new NotFoundException('Site not found');

    return s;
  }

  async create(dto: CreateSiteDto) {
    return this.db.transaction(async (tx) => {
      const repo = tx.getRepository(Site);

      const r = await repo
        .createQueryBuilder()
        .insert()
        .values({ ...dto, name: dto.name.trim() })
        .orIgnore()
        .returning('id')
        .execute();

      if (!r.raw.length) throw new ConflictException('Site ID already exists');

      const s = await repo.findOneBy({ id: dto.id });

      await recordAudit(tx, 'SITE_CREATED', 'site', s.id, null, s);

      return s;
    });
  }

  async patch(id: string, dto: PatchSiteDto) {
    return this.db.transaction(async (tx) => {
      const repo = tx.getRepository(Site);

      const s = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!s || s.archived_at)
        throw new NotFoundException('Active site not found');

      const before = auditSnapshot('site', s);

      Object.assign(s, dto);

      if (dto.name !== undefined) s.name = dto.name.trim();

      await repo.save(s);

      await recordAudit(tx, 'SITE_UPDATED', 'site', id, before, s);

      return s;
    });
  }

  async archive(id: string) {
    return this.db.transaction(async (tx) => {
      if (id === 'default-site')
        throw new ConflictException('Default site cannot be archived');

      const repo = tx.getRepository(Site);

      const s = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!s) throw new NotFoundException('Site not found');

      if (s.archived_at) return s;

      if (
        (await tx.getRepository(Collector).countBy({ site_id: id })) ||
        (await tx.getRepository(Device).countBy({ site_id: id })) ||
        (await tx.getRepository(UserSite).countBy({ site_id: id }))
      )
        throw new ConflictException(
          'Site must have no resources or user grants',
        );

      const before = auditSnapshot('site', s);

      s.archived_at = new Date();

      await repo.save(s);

      await recordAudit(tx, 'SITE_ARCHIVED', 'site', id, before, s);

      return s;
    });
  }

  async assignments(id: number) {
    const u = await this.db.getRepository(User).findOneBy({ id });

    if (!u) throw new NotFoundException('User not found');

    const rows = await this.db
      .getRepository(UserSite)
      .find({ where: { user_id: id }, order: { site_id: 'ASC' } });

    return {
      user_id: id,
      global_access: u.role === UserRole.ADMIN,
      site_ids: rows.map((x) => x.site_id),
    };
  }

  async assign(actor: User, id: number, dto: AssignSitesDto) {
    return this.db.transaction(async (tx) => {
      await tx.query('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE');

      const users = tx.getRepository(User);

      const a = await users.findOneBy({ id: actor.id });

      if (a?.role !== UserRole.ADMIN || a.status !== UserStatus.ACTIVE)
        throw new ForbiddenException();

      const u = await users.findOneBy({ id });

      if (!u) throw new NotFoundException('User not found');

      if (u.role === UserRole.ADMIN)
        throw new ConflictException('Administrators have global access');

      const ids = [...dto.site_ids].sort();

      for (const site of ids) await requireActiveSite(tx, site);

      const repo = tx.getRepository(UserSite);

      const old = (
        await repo.find({ where: { user_id: id }, order: { site_id: 'ASC' } })
      ).map((x) => x.site_id);

      if (JSON.stringify(old) !== JSON.stringify(ids)) {
        await repo.delete({ user_id: id });

        if (ids.length)
          await repo.insert(ids.map((site_id) => ({ user_id: id, site_id })));

        await users.increment({ id }, 'auth_version', 1);

        await recordAudit(
          tx,
          'USER_SCOPE_UPDATED',
          'user_scope',
          id,
          { site_ids: old },
          { site_ids: ids },
        );
      }

      return { user_id: id, global_access: false, site_ids: ids };
    });
  }
}
