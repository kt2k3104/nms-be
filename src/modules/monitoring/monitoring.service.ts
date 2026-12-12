import { RealtimeService } from '../realtime/realtime.service';
import type { EventKind } from '../realtime/realtime-policy';
import { User } from '../../entities/user.entity';
import { restrict, scopeFor, scopedDevice } from '../../common/security/scope';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { Device } from '../../entities/device.entity';
import { Metric } from '../../entities/metric.entity';
import { Collector } from '../../entities/collector.entity';
import { Alert } from '../../entities/alert.entity';
import { AlertRule } from '../../entities/alert-rule.entity';
import { IngestDto } from './ingest.dto';
import {
  evaluateAlerts,
  resolutionReason,
  sampleStatus,
  severity,
} from './alerts';
import { CollectorAuthService } from './collector-auth.service';

export function staleSeconds(): number {
  const n = Number(process.env.STALE_SECONDS || 75);

  return Number.isFinite(n) && n >= 5 ? n : 75;
}

function isStale(
  d: Device,
  latest: Metric | undefined,
  pollSeconds?: number,
): boolean {
  const timeout = Math.max(staleSeconds(), (pollSeconds || 0) * 3) * 1000;

  return (
    !d.last_seen_at ||
    !latest ||
    Date.now() - latest.observed_at.getTime() > timeout
  );
}

@Injectable()
export class MonitoringService {
  constructor(
    @InjectRepository(Device) private readonly devices: Repository<Device>,
    @InjectRepository(Metric) private readonly samples: Repository<Metric>,
    private readonly db: DataSource,
    private readonly auth: CollectorAuthService,
    private readonly realtime: RealtimeService,
  ) {}

  async ingest(dto: IngestDto, key: string, collectorId?: string) {
    const {
      device_id,
      sample_id,
      name,
      host,
      source,
      observed_at,
      config_version,
      ...data
    } = dto;

    const observed = new Date(observed_at);

    if (
      !Number.isFinite(observed.getTime()) ||
      observed.getTime() > Date.now() + 60000
    )
      throw new BadRequestException(
        'Invalid observed_at (check collector clock)',
      );
    const change = await this.db.transaction(async (tx) => {
      const c = await this.auth.authorize(tx, key, collectorId, true);

      const devices = tx.getRepository(Device),
        samples = tx.getRepository(Metric);

      if (!c) {
        if (config_version != null && config_version !== 0)
          throw new ForbiddenException(
            'Managed configuration requires collector identity',
          );

        // Preserve the original auto-registration path for legacy collectors.
        await devices
          .createQueryBuilder()
          .insert()
          .values({ id: device_id, name, host, source, last_seen_at: null })
          .orIgnore()
          .execute();
      }

      const d = await devices.findOne({
        where: { id: device_id },
        lock: { mode: 'pessimistic_write' },
      });

      if (
        !d ||
        d.collector_id !== (c?.id ?? null) ||
        !d.enabled ||
        d.archived_at
      )
        throw new ForbiddenException('Device not assigned or disabled');

      if (c && config_version !== d.config_version)
        throw new ConflictException(
          'Configuration changed; fetch collector config again',
        );

      if (c && (host !== d.host || source !== d.source))
        throw new ConflictException('Device configuration mismatch');

      const latest = await this.latestQuery(
        samples,
        d.id,
        d.config_version,
      ).getOne();

      const rules = await tx.getRepository(AlertRule).find();

      const conditions = evaluateAlerts(dto, rules);

      const result = await samples
        .createQueryBuilder()
        .insert()
        .values({
          device_id,
          sample_id,
          observed_at: observed,
          data: { ...data, ...(c ? { config_version } : {}) } as any,
          alerts: conditions,
        })
        .orIgnore()
        .returning('id')
        .execute();

      // Idempotent retries must not increment alert occurrences or alter timestamps.
      if (!result.raw.length) return;
      const events: EventKind[] = ['metrics.updated', 'alerts.updated'];
      if (c)
        await tx
          .getRepository(Collector)
          .update(c.id, { last_seen_at: new Date() });

      if (!latest || observed >= latest.observed_at) {
        d.last_seen_at = new Date();
        if (!c) {
          d.name = name;
          d.host = host;
          d.source = source;
        }
        await devices.save(d);

        // Late data belongs in history; don't resurrect or close live incidents.
        if (
          Date.now() - observed.getTime() <=
          Math.max(staleSeconds(), (c?.poll_seconds || 0) * 3) * 1000
        ) {
          events.push(
            ...(await this.updateIncidents(
              tx,
              d.id,
              dto,
              observed,
              conditions,
              rules,
            )),
          );
        }
      }
      return { site: d.site_id, events };
    });
    if (change) this.realtime.notify(change.site, ...change.events);
    return { success: true };
  }

  private latestQuery(repo: Repository<Metric>, id: string, revision: number) {
    return repo
      .createQueryBuilder('m')
      .where('m.device_id = :id', { id })
      .andWhere("COALESCE(m.data ->> 'config_version','0') = :revision", {
        revision: String(revision),
      })
      .orderBy('m.observed_at', 'DESC')
      .addOrderBy('m.id', 'DESC')
      .limit(1);
  }

  private async updateIncidents(
    tx: EntityManager,
    id: string,
    dto: IngestDto,
    observed: Date,
    conditions: string[],
    rules: AlertRule[],
  ) {
    const events = new Set<EventKind>();
    const repo = tx.getRepository(Alert);

    const open = await repo
      .createQueryBuilder('a')
      .where('a.device_id = :id AND a.resolved_at IS NULL', { id })
      .setLock('pessimistic_write')
      .getMany();

    const active = new Set(conditions);

    for (const a of open) {
      if (active.delete(a.code)) {
        a.occurrences++;
        a.last_observed_at = observed;
        await repo.save(a);
      } else {
        const reason = resolutionReason(a.code, dto, rules);
        if (reason) {
          a.resolved_at = observed;
          a.resolution_reason = reason;
          await repo.save(a);
          events.add('alert.resolved');
        }
      }
    }

    for (const code of active) {
      await repo.insert({
        device_id: id,
        code,
        severity: severity(code),
        opened_at: observed,
        last_observed_at: observed,
        occurrences: 1,
      });
      events.add('alert.created');
    }

    return [...events];
  }

  async list(
    user: User,
    includeArchived = false,
    siteId?: string,
    deviceId?: string,
  ) {
    const scope = await scopeFor(this.db.manager, user);

    const q = this.devices.createQueryBuilder('d').orderBy('d.id', 'ASC');

    if (!includeArchived) q.where('d.archived_at IS NULL');

    restrict(q, 'd.site_id', scope, siteId);

    if (deviceId !== undefined)
      q.andWhere('d.id = :detailId', { detailId: deviceId });

    const rows = await q.getMany();

    if (!rows.length) return [];

    // One query for latest samples rather than a query per device.
    const latestQuery = this.samples
      .createQueryBuilder('m')
      .innerJoin(
        Device,
        'd',
        "d.id = m.device_id AND COALESCE(m.data ->> 'config_version','0') = CAST(d.config_version AS text)",
      )
      .distinctOn(['m.device_id'])
      .orderBy('m.device_id', 'ASC')
      .addOrderBy('m.observed_at', 'DESC')
      .addOrderBy('m.id', 'DESC');

    if (!includeArchived) latestQuery.andWhere('d.archived_at IS NULL');

    if (deviceId !== undefined)
      latestQuery.andWhere('d.id = :detailId', { detailId: deviceId });

    const latest = await restrict(
      latestQuery,
      'd.site_id',
      scope,
      siteId,
    ).getMany();

    const collectors = await restrict(
      this.db.getRepository(Collector).createQueryBuilder('c'),
      'c.site_id',
      scope,
      siteId,
    ).getMany();

    const byId = new Map(latest.map((m) => [m.device_id, m]));

    const byCollector = new Map(collectors.map((c) => [c.id, c]));

    return rows.map((d) => {
      const m = byId.get(d.id),
        c = byCollector.get(d.collector_id);

      const disabled = !d.enabled || !!d.archived_at;

      const stale = isStale(d, m, c?.poll_seconds) || (c && !c.enabled);

      return {
        ...d,
        status: disabled
          ? 'DISABLED'
          : stale
            ? 'UNKNOWN'
            : sampleStatus(m.data),
        latest: !d.last_seen_at || disabled ? null : (m ?? null),
        active_alerts: disabled ? [] : stale ? ['STALE_DATA'] : m.alerts,
      };
    });
  }

  async detail(id: string, user: User) {
    await scopedDevice(this.db.manager, id, user);

    const d = (await this.list(user, true, undefined, id))[0];

    if (!d) throw new NotFoundException('Device not found');

    return d;
  }

  async history(id: string, user: User, limit: number, from?: Date, to?: Date) {
    await scopedDevice(this.db.manager, id, user);

    const q = this.samples
      .createQueryBuilder('m')
      .where('m.device_id = :id', { id });

    if (from) q.andWhere('m.observed_at >= :from', { from });

    if (to) q.andWhere('m.observed_at < :to', { to });

    return (
      await q
        .orderBy('m.observed_at', 'DESC')
        .addOrderBy('m.id', 'DESC')
        .take(limit)
        .getMany()
    ).reverse();
  }
}
