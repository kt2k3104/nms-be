import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Device } from '../../entities/device.entity';
import { Metric } from '../../entities/metric.entity';
import { IngestDto } from './ingest.dto';
import { evaluateAlerts } from './alerts';
@Injectable()
export class MonitoringService {
  constructor(
    @InjectRepository(Device) private readonly devices: Repository<Device>,
    @InjectRepository(Metric) private readonly samples: Repository<Metric>,
    private readonly db: DataSource,
  ) {}
  async ingest(dto: IngestDto) {
    const { device_id, sample_id, name, host, source, observed_at, ...data } =
      dto;
    const observed = new Date(observed_at);
    if (
      !Number.isFinite(observed.getTime()) ||
      observed.getTime() > Date.now() + 60000
    )
      throw new BadRequestException(
        'Invalid observed_at (check collector clock)',
      );
    await this.db.transaction(async (tx) => {
      await tx
        .createQueryBuilder()
        .insert()
        .into(Device)
        .values({ id: device_id, name, host, source, last_seen_at: new Date() })
        .orUpdate(['name', 'host', 'source', 'last_seen_at'], ['id'])
        .execute();
      await tx
        .createQueryBuilder()
        .insert()
        .into(Metric)
        .values({
          device_id,
          sample_id,
          observed_at: observed,
          data: data as any,
          alerts: evaluateAlerts(dto) as any,
        })
        .orIgnore()
        .execute();
    });
    return { success: true };
  }
  async list() {
    const rows = await this.devices.find({ order: { id: 'ASC' } });
    const staleMs = Number(process.env.STALE_SECONDS || 75) * 1000;
    return Promise.all(
      rows.map(async (d) => {
        const latest = await this.samples.findOne({
          where: { device_id: d.id },
          order: { observed_at: 'DESC', id: 'DESC' },
        });
        const stale =
          !latest || Date.now() - latest.observed_at.getTime() > staleMs;
        const status = stale
          ? 'UNKNOWN'
          : latest.data.snmp_ok
            ? 'ONLINE'
            : latest.data.reachable === true
              ? 'DEGRADED'
              : latest.data.reachable === false
                ? 'UNREACHABLE'
                : 'UNKNOWN';
        return {
          ...d,
          status,
          latest,
          active_alerts: stale ? ['STALE_DATA'] : latest.alerts,
        };
      }),
    );
  }
  async history(id: string, limit: number) {
    return (
      await this.samples.find({
        where: { device_id: id },
        order: { observed_at: 'DESC', id: 'DESC' },
        take: limit,
      })
    ).reverse();
  }
}
