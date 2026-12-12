import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AuditLog } from '../../entities/audit-log.entity';
import { dateRange } from '../monitoring/query.dto';
import { AuditQuery } from './audit.dto';
@Injectable()
export class AuditService {
  constructor(private readonly db: DataSource) {}

  async list(q: AuditQuery) {
    const qb = this.db.getRepository(AuditLog).createQueryBuilder('a');

    for (const key of [
      'actor_id',
      'action',
      'resource_type',
      'resource_id',
      'outcome',
    ] as const)
      if (q[key] !== undefined)
        qb.andWhere(`a.${key} = :${key}`, { [key]: q[key] });

    const range = dateRange(q.from, q.to);

    if (range.from) qb.andWhere('a.created_at >= :from', { from: range.from });

    if (range.to) qb.andWhere('a.created_at < :to', { to: range.to });

    const limit = q.limit ?? 50,
      offset = q.offset ?? 0;

    const [items, total] = await qb
      .orderBy('a.created_at', 'DESC')
      .addOrderBy('a.id', 'DESC')
      .skip(offset)
      .take(limit)
      .getManyAndCount();

    return { items, total, limit, offset };
  }

  async detail(id: number) {
    const a = await this.db.getRepository(AuditLog).findOneBy({ id });

    if (!a) throw new NotFoundException('Audit log not found');

    return a;
  }
}
