import { User } from '../../entities/user.entity';
import {
  restrict,
  scopeFor,
  requireScope,
  requireActiveSite,
} from '../../common/security/scope';
import { recordAudit } from '../audit/audit-write';
import { auditSnapshot } from '../audit/audit-policy';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { Collector } from '../../entities/collector.entity';
import { Device } from '../../entities/device.entity';
import { Alert } from '../../entities/alert.entity';
import {
  CollectorAuthService,
  hashKey,
  newKey,
} from './collector-auth.service';
import {
  CreateCollectorDto,
  CreateDeviceDto,
  HeartbeatDto,
  PatchCollectorDto,
  PatchDeviceDto,
} from './management.dto';

function rejectNulls(dto: object) {
  if (Object.values(dto).some((v) => v === null))
    throw new BadRequestException('Null is not allowed');
}

export function collectorView(c: Collector) {
  const publicFields = Object.fromEntries(
    Object.entries(c).filter(([key]) => key !== 'key_hash'),
  ) as Omit<Collector, 'key_hash'>;

  const timeout = Math.max(75, c.poll_seconds * 3) * 1000;

  return {
    ...publicFields,
    status: !c.enabled
      ? 'DISABLED'
      : !c.last_seen_at || Date.now() - c.last_seen_at.getTime() > timeout
        ? 'OFFLINE'
        : 'ONLINE',
  };
}

export async function closeDeviceAlerts(
  tx: EntityManager,
  id: string,
  reason: string,
) {
  await tx
    .getRepository(Alert)
    .createQueryBuilder()
    .update()
    .set({ resolved_at: new Date(), resolution_reason: reason })
    .where('device_id = :id AND resolved_at IS NULL', { id })
    .execute();
}

@Injectable()
export class ManagementService {
  constructor(
    private readonly db: DataSource,
    private readonly auth: CollectorAuthService,
  ) {}

  async listCollectors(user: User, siteId?: string) {
    const scope = await scopeFor(this.db.manager, user);

    return (
      await restrict(
        this.db.getRepository(Collector).createQueryBuilder('c'),
        'c.site_id',
        scope,
        siteId,
      )
        .orderBy('c.id', 'ASC')
        .getMany()
    ).map(collectorView);
  }

  async getCollector(id: string, user: User) {
    const c = await this.db.getRepository(Collector).findOneBy({ id });

    if (!c) throw new NotFoundException('Collector not found');

    requireScope(await scopeFor(this.db.manager, user), c.site_id);

    return collectorView(c);
  }

  async createCollector(dto: CreateCollectorDto) {
    rejectNulls(dto);

    const key = newKey();

    return this.db.transaction(async (tx) => {
      const site_id = dto.site_id ?? 'default-site';

      await requireActiveSite(tx, site_id);

      const repo = tx.getRepository(Collector);

      const result = await repo
        .createQueryBuilder()
        .insert()
        .values({
          id: dto.id,
          name: dto.name,
          site_id,
          poll_seconds: dto.poll_seconds ?? 15,
          key_hash: hashKey(key),
        })
        .orIgnore()
        .returning('id')
        .execute();

      if (!result.raw.length)
        throw new ConflictException('Collector ID already exists');

      const c = await repo.findOneBy({ id: dto.id });

      await recordAudit(tx, 'COLLECTOR_CREATED', 'collector', c.id, null, c);

      return { ...collectorView(c), key };
    });
  }

  async patchCollector(id: string, dto: PatchCollectorDto, user: User) {
    rejectNulls(dto);

    return this.db.transaction(async (tx) => {
      const repo = tx.getRepository(Collector);

      const c = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!c) throw new NotFoundException('Collector not found');

      requireScope(await scopeFor(tx, user), c.site_id);

      const before = auditSnapshot('collector', c);

      if (dto.enabled !== undefined && dto.enabled !== c.enabled)
        c.last_seen_at = null;

      Object.assign(c, dto);

      await repo.save(c);

      await recordAudit(tx, 'COLLECTOR_UPDATED', 'collector', id, before, c);

      return collectorView(c);
    });
  }

  async rotateKey(id: string) {
    return this.db.transaction(async (tx) => {
      const repo = tx.getRepository(Collector);

      const c = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!c) throw new NotFoundException('Collector not found');

      const key = newKey();

      await repo.update(id, { key_hash: hashKey(key), last_seen_at: null });

      await recordAudit(tx, 'COLLECTOR_KEY_ROTATED', 'collector', id);

      return { id, key };
    });
  }

  async config(id: string, key: string) {
    return this.db.transaction(async (tx) => {
      const c = await this.auth.authorize(tx, key, id);

      const devices = await tx
        .getRepository(Device)
        .createQueryBuilder('d')
        .where(
          'd.collector_id = :id AND d.enabled = true AND d.archived_at IS NULL',
          { id: c.id },
        )
        .orderBy('d.id', 'ASC')
        .getMany();

      await tx
        .getRepository(Collector)
        .update(c.id, { last_seen_at: new Date() });

      return {
        collector_id: c.id,
        poll_seconds: c.poll_seconds,
        devices: devices.map((d) => ({
          id: d.id,
          name: d.name,
          host: d.host,
          source: d.source,
          profile: d.profile,
          port: d.snmp_port,
          credential_ref: d.credential_ref,
          config_version: d.config_version,
        })),
      };
    });
  }

  async heartbeat(id: string, key: string, dto: HeartbeatDto) {
    rejectNulls(dto);

    return this.db.transaction(async (tx) => {
      const c = await this.auth.authorize(tx, key, id);

      await tx.getRepository(Collector).update(c.id, {
        last_seen_at: new Date(),
        ...(dto.version !== undefined ? { version: dto.version } : {}),
      });

      return { success: true };
    });
  }

  private async requireCollector(tx: EntityManager, id: string) {
    // Acquire collector lock before a device lock (same order as ingestion).
    const c = await tx
      .getRepository(Collector)
      .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });

    if (!c) throw new BadRequestException('Collector does not exist');

    return c;
  }

  private async checkCapacity(tx: EntityManager, id: string, exclude?: string) {
    const q = tx
      .getRepository(Device)
      .createQueryBuilder('d')
      .where(
        'd.collector_id = :id AND d.enabled = true AND d.archived_at IS NULL',
        { id },
      );

    if (exclude) q.andWhere('d.id <> :exclude', { exclude });

    if ((await q.getCount()) >= 100)
      throw new ConflictException('Maximum 100 enabled devices per collector');
  }

  async createDevice(dto: CreateDeviceDto) {
    rejectNulls(dto);

    return this.db.transaction(async (tx) => {
      const c = await this.requireCollector(tx, dto.collector_id);
      if (dto.site_id !== undefined && dto.site_id !== c.site_id)
        throw new BadRequestException(
          'Device and collector must belong to the same site',
        );
      if (dto.enabled !== false) await this.checkCapacity(tx, dto.collector_id);

      const repo = tx.getRepository(Device);

      const result = await repo
        .createQueryBuilder()
        .insert()
        .values({
          ...dto,
          site_id: c.site_id,
          config_version: 1,
          last_seen_at: null,
          archived_at: null,
        })
        .orIgnore()
        .returning('id')
        .execute();

      if (!result.raw.length)
        throw new ConflictException(
          'Device ID already exists; PATCH it to adopt an existing device',
        );

      const d = await repo.findOneBy({ id: dto.id });

      await recordAudit(tx, 'DEVICE_CREATED', 'device', d.id, null, d);

      return d;
    });
  }

  async patchDevice(id: string, dto: PatchDeviceDto, user: User) {
    rejectNulls(dto);

    return this.db.transaction(async (tx) => {
      const repo = tx.getRepository(Device);

      // Read the old assignment, then lock destination before device. If another
      // admin changed assignment concurrently, ask the caller to retry.
      const before = await repo.findOneBy({ id });

      if (!before || before.archived_at)
        throw new NotFoundException('Device not found');

      const target = dto.collector_id ?? before.collector_id;

      requireScope(await scopeFor(tx, user), before.site_id);

      const targetCollector = target
        ? await this.requireCollector(tx, target)
        : null;

      if (targetCollector && targetCollector.site_id !== before.site_id)
        throw new BadRequestException(
          'Device and collector must belong to the same site',
        );

      const d = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!d || d.archived_at) throw new NotFoundException('Device not found');

      requireScope(await scopeFor(tx, user), d.site_id);

      const old = auditSnapshot('device', d);

      if (d.collector_id !== before.collector_id)
        throw new ConflictException('Assignment changed concurrently; retry');

      if (target && (dto.enabled ?? d.enabled))
        await this.checkCapacity(tx, target, id);

      const changed = [
        'collector_id',
        'host',
        'source',
        'profile',
        'snmp_port',
        'credential_ref',
        'enabled',
      ].some((k) => dto[k] !== undefined && dto[k] !== d[k]);

      // Unassigned legacy records may be renamed or disabled, but cannot use
      // managed polling configuration until assigned.
      if (
        !target &&
        ['host', 'source', 'profile', 'snmp_port', 'credential_ref'].some(
          (k) => dto[k] !== undefined && dto[k] !== d[k],
        )
      )
        throw new BadRequestException(
          'Assign a collector before changing monitoring configuration',
        );

      Object.assign(d, dto);

      if (changed) {
        if (target) d.config_version = Math.max(1, d.config_version + 1);
        d.last_seen_at = null;
        await closeDeviceAlerts(
          tx,
          id,
          d.enabled ? 'configuration_changed' : 'device_disabled',
        );
      }

      await repo.save(d);

      await recordAudit(tx, 'DEVICE_UPDATED', 'device', id, old, d);

      return d;
    });
  }

  async archiveDevice(id: string) {
    return this.db.transaction(async (tx) => {
      const repo = tx.getRepository(Device);

      const d = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!d) throw new NotFoundException('Device not found');

      if (!d.archived_at) {
        const old = auditSnapshot('device', d);

        d.enabled = false;

        d.archived_at = new Date();

        await repo.save(d);

        await closeDeviceAlerts(tx, id, 'device_archived');

        await recordAudit(tx, 'DEVICE_ARCHIVED', 'device', id, old, d);
      }

      return { success: true, id };
    });
  }

  async restoreDevice(id: string) {
    return this.db.transaction(async (tx) => {
      const repo = tx.getRepository(Device);

      const d = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!d) throw new NotFoundException('Device not found');

      // Restore paused; enable via PATCH after reviewing config.
      if (d.archived_at) {
        const old = auditSnapshot('device', d);

        d.archived_at = null;

        d.enabled = false;

        d.last_seen_at = null;

        if (d.collector_id) d.config_version++;

        await repo.save(d);

        await recordAudit(tx, 'DEVICE_RESTORED', 'device', id, old, d);
      }

      return d;
    });
  }
}
