import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Alert } from '../../entities/alert.entity';
import { AlertRule } from '../../entities/alert-rule.entity';
import { DEFAULT_RULES, getRule, RuleCode } from './alerts';
import { AlertsQuery } from './query.dto';
import { PatchRuleDto } from './management.dto';

function view(a: Alert) {
  return {
    ...a,
    status: a.resolved_at
      ? 'RESOLVED'
      : a.acknowledged_at
        ? 'ACKNOWLEDGED'
        : 'OPEN',
  };
}

@Injectable()
export class AlertManagementService {
  constructor(private readonly db: DataSource) {}

  async list(q: AlertsQuery) {
    const qb = this.db.getRepository(Alert).createQueryBuilder('a');

    if (q.device_id)
      qb.andWhere('a.device_id = :deviceId', { deviceId: q.device_id });

    if (q.status === 'open')
      qb.andWhere('a.resolved_at IS NULL AND a.acknowledged_at IS NULL');

    if (q.status === 'acknowledged')
      qb.andWhere('a.resolved_at IS NULL AND a.acknowledged_at IS NOT NULL');

    if (q.status === 'resolved') qb.andWhere('a.resolved_at IS NOT NULL');

    const limit = q.limit ?? 50,
      offset = q.offset ?? 0;

    const [items, total] = await qb
      .orderBy('a.opened_at', 'DESC')
      .addOrderBy('a.id', 'DESC')
      .skip(offset)
      .take(limit)
      .getManyAndCount();

    return { items: items.map(view), total, limit, offset };
  }

  async acknowledge(id: number, userId: number) {
    return this.db.transaction(async (tx) => {
      const repo = tx.getRepository(Alert);

      const a = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!a) throw new NotFoundException('Alert not found');

      if (a.resolved_at)
        throw new ConflictException('Alert is already resolved');

      if (!a.acknowledged_at) {
        a.acknowledged_at = new Date();
        a.acknowledged_by = userId;
        await repo.save(a);
      }

      return view(a);
    });
  }

  async rules() {
    const rows = await this.db.getRepository(AlertRule).find();

    return (Object.keys(DEFAULT_RULES) as RuleCode[]).map((code) => ({
      ...getRule(code, rows),
      ...{
        metric: DEFAULT_RULES[code].field,
        unit: DEFAULT_RULES[code].unit,
        max: DEFAULT_RULES[code].max,
        default_threshold: DEFAULT_RULES[code].threshold,
      },
    }));
  }

  async updateRule(code: string, dto: PatchRuleDto) {
    if (!Object.prototype.hasOwnProperty.call(DEFAULT_RULES, code))
      throw new NotFoundException('Rule not found');

    const def = DEFAULT_RULES[code as RuleCode];

    if (
      dto.threshold === null ||
      dto.enabled === null ||
      (dto.threshold !== undefined && dto.threshold > def.max)
    )
      throw new BadRequestException(
        `Threshold must be between 0 and ${def.max}`,
      );

    // Create the default row if missing, lock before merging partial updates.
    return this.db.transaction(async (tx) => {
      const repo = tx.getRepository(AlertRule);

      await repo
        .createQueryBuilder()
        .insert()
        .values({ code, threshold: def.threshold, enabled: true })
        .orIgnore()
        .execute();

      const r = await repo.findOne({
        where: { code },
        lock: { mode: 'pessimistic_write' },
      });

      Object.assign(r, dto);

      return repo.save(r);
    });
  }
}
