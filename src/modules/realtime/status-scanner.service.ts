import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Collector } from '../../entities/collector.entity';
import { Device } from '../../entities/device.entity';
import { sampleStatus } from '../monitoring/alerts';
import { RealtimeService } from './realtime.service';
import { statusChanges } from './realtime-policy';
type Row = { site_id: string; status: string; config: string };

@Injectable()
export class StatusScanner implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private busy = false;
  private stopped = false;
  private initialized = false;
  private devices = new Map<string, Row>();
  private collectors = new Map<string, Row>();
  private readonly logger = new Logger(StatusScanner.name);

  constructor(
    private readonly db: DataSource,
    private readonly realtime: RealtimeService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.scan(), 5000);
    this.timer.unref();
  }

  onModuleDestroy() {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
  }

  private async scan() {
    if (this.busy || this.stopped) return;

    this.busy = true;

    try {
      const [collectors, devices, latest] = await Promise.all([
        this.db.getRepository(Collector).find(),
        this.db.getRepository(Device).find(),
        this.db.query(
          `SELECT d.id AS device_id,m.observed_at,m.data->'snmp_ok' AS snmp_ok,m.data->'reachable' AS reachable FROM devices d JOIN LATERAL (SELECT observed_at,data FROM metric_samples WHERE device_id=d.id AND COALESCE(data->>'config_version','0')=CAST(d.config_version AS text) ORDER BY observed_at DESC,id DESC LIMIT 1) m ON true WHERE d.enabled AND d.archived_at IS NULL`,
        ),
      ]);

      if (this.stopped) return;

      const now = Date.now(),
        cById = new Map(collectors.map((c) => [c.id, c]));

      const mById = new Map<
        string,
        { observed_at: Date; snmp_ok: boolean; reachable: boolean }
      >(latest.map((m) => [m.device_id, m]));

      const configured = Number(process.env.STALE_SECONDS || 75);

      const stale =
        Number.isFinite(configured) && configured >= 5 ? configured : 75;
      const cMap = new Map<string, Row>(
        collectors.map((c) => [
          c.id,
          {
            site_id: c.site_id,
            status: !c.enabled
              ? 'DISABLED'
              : !c.last_seen_at ||
                  now - c.last_seen_at.getTime() >
                    Math.max(75, c.poll_seconds * 3) * 1000
                ? 'OFFLINE'
                : 'ONLINE',
            config: JSON.stringify([
              c.name,
              c.enabled,
              c.poll_seconds,
              c.version,
            ]),
          },
        ]),
      );

      const dMap = new Map<string, Row>(
        devices.map((d) => {
          const c = cById.get(d.collector_id),
            m = mById.get(d.id);

          const status =
            !d.enabled || d.archived_at
              ? 'DISABLED'
              : !d.last_seen_at ||
                  !m ||
                  (c && !c.enabled) ||
                  now - new Date(m.observed_at).getTime() >
                    Math.max(stale, (c?.poll_seconds || 0) * 3) * 1000
                ? 'UNKNOWN'
                : sampleStatus(m);

          return [
            d.id,
            {
              site_id: d.site_id,
              status,
              config: JSON.stringify([
                d.name,
                d.host,
                d.collector_id,
                d.config_version,
                d.enabled,
                d.archived_at,
              ]),
            },
          ];
        }),
      );

      if (this.initialized) {
        for (const e of [
          ...statusChanges(this.devices, dMap, 'device'),
          ...statusChanges(this.collectors, cMap, 'collector'),
        ]) {
          this.realtime.notify(e.site_id, e.kind);

          if (e.kind === 'device.updated')
            this.realtime.notify(e.site_id, 'alerts.updated');
        }
      } else {
        for (const e of [
          ...statusChanges(new Map(), dMap, 'device'),
          ...statusChanges(new Map(), cMap, 'collector'),
        ])
          this.realtime.notify(e.site_id, e.kind);
      }

      this.initialized = true;

      this.devices = dMap;

      this.collectors = cMap;
    } catch {
      this.logger.warn('Status scan failed; will retry');
    } finally {
      this.busy = false;
    }
  }
}
