import {
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { EntityManager, ObjectLiteral, SelectQueryBuilder } from 'typeorm';
import { UserRole } from '../enums/user.enum';
import { User } from '../../entities/user.entity';
import { UserSite } from '../../entities/user-site.entity';
import { Site } from '../../entities/site.entity';
import { Device } from '../../entities/device.entity';
import { SiteScope, canAccessSite } from './site-policy';

export async function scopeFor(
  tx: EntityManager,
  user: Pick<User, 'id' | 'role'>,
): Promise<SiteScope> {
  if (!user || !Object.values(UserRole).includes(user.role))
    throw new UnauthorizedException();

  if (user.role === UserRole.ADMIN) return null;

  return (await tx.getRepository(UserSite).findBy({ user_id: user.id })).map(
    (x) => x.site_id,
  );
}

export function restrict<T extends ObjectLiteral>(
  q: SelectQueryBuilder<T>,
  column: string,
  scope: SiteScope,
  siteId?: string,
) {
  if (siteId !== undefined) {
    if (typeof siteId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(siteId))
      throw new BadRequestException('Invalid site_id');

    q.andWhere(`${column} = :requestedSite`, { requestedSite: siteId });
  }

  if (scope !== null) {
    if (!scope.length) q.andWhere('1=0');
    else q.andWhere(`${column} IN (:...allowedSites)`, { allowedSites: scope });
  }

  return q;
}

export function requireScope(scope: SiteScope, siteId: string) {
  if (!canAccessSite(scope, siteId))
    throw new NotFoundException('Resource not found');
}

export async function scopedDevice(
  tx: EntityManager,
  id: string,
  user: Pick<User, 'id' | 'role'>,
) {
  const d = await tx.getRepository(Device).findOneBy({ id });

  if (!d) throw new NotFoundException('Device not found');

  requireScope(await scopeFor(tx, user), d.site_id);

  return d;
}

export async function requireActiveSite(tx: EntityManager, id: string) {
  const site = await tx
    .getRepository(Site)
    .findOne({ where: { id }, lock: { mode: 'pessimistic_read' } });

  if (!site || site.archived_at)
    throw new BadRequestException('Site does not exist or is archived');

  return site;
}
