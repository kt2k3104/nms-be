import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Device } from '../../entities/device.entity';
import { AnalyticsQuery, dateRange } from './query.dto';

const BUCKETS: Record<string, number> = {
  '1m': 60,
  '5m': 300,
  '15m': 900,
  '1h': 3600,
  '1d': 86400,
};

const FIELDS = [
  'cpu_pct',
  'memory_pct',
  'latency_ms',
  'packet_loss',
  'sum_interface_in_bps',
  'sum_interface_out_bps',
] as const;

function statsSql() {
  // All identifiers come from the internal constant above, never from query strings.
  return FIELDS.flatMap((f) => [
    `count(${f})::int AS ${f}_count`,
    `avg(${f})::float8 AS ${f}_avg`,
    `min(${f})::float8 AS ${f}_min`,
    `max(${f})::float8 AS ${f}_max`,
  ]).join(',\n');
}

function numeric(field: string, alias = 'm.data') {
  return `CASE WHEN jsonb_typeof(${alias}->'${field}')='number' THEN (${alias}->>'${field}')::float8 END`;
}

function mapRow(row: any) {
  const known = row.online + row.degraded + row.unreachable;

  return {
    sample_count: row.sample_count,
    online: row.online,
    degraded: row.degraded,
    unreachable: row.unreachable,
    unknown: row.unknown,
    sample_availability_pct: known
      ? (100 * (row.online + row.degraded)) / known
      : null,
    metrics: Object.fromEntries(
      FIELDS.map((f) => [
        f,
        {
          count: row[`${f}_count`],
          avg: row[`${f}_avg`],
          min: row[`${f}_min`],
          max: row[`${f}_max`],
        },
      ]),
    ),
  };
}

@Injectable()
export class AnalyticsService {
  constructor(private readonly db: DataSource) {}

  async device(id: string, query: AnalyticsQuery) {
    if (!(await this.db.getRepository(Device).findOneBy({ id })))
      throw new NotFoundException('Device not found');

    const to = query.to ?? new Date().toISOString();

    const end = new Date(to);

    if (!Number.isFinite(+end))
      throw new BadRequestException('Invalid date range');

    const from = query.from ?? new Date(+end - 3600000).toISOString();

    const range = dateRange(from, to),
      bucket = query.bucket ?? '5m',
      seconds = BUCKETS[bucket];

    const span = (+range.to - +range.from) / 1000;

    if (!seconds || span > 31 * 86400 || Math.ceil(span / seconds) + 1 > 1500)
      throw new BadRequestException(
        'Maximum range 31 days and 1500 buckets; choose a larger bucket',
      );

    // date_bin requires PostgreSQL >=14 (this project uses 16).
    const rows = await this.db.query(
      `
      WITH observations AS (
        SELECT date_bin(make_interval(secs => $4::double precision),m.observed_at,'1970-01-01T00:00:00Z'::timestamptz) AS bucket,
          CASE WHEN m.data->>'snmp_ok'='true' AND m.data->>'reachable'='false' THEN 'DEGRADED'
               WHEN m.data->>'snmp_ok'='true' THEN 'ONLINE'
               WHEN m.data->>'reachable'='true' THEN 'DEGRADED'
               WHEN m.data->>'snmp_ok'='false' AND m.data->>'reachable'='false' THEN 'UNREACHABLE'
               ELSE 'UNKNOWN' END AS status,
          ${['cpu_pct', 'memory_pct', 'latency_ms', 'packet_loss'].map((f) => `${numeric(f)} AS ${f}`).join(',')},
          traffic.sum_interface_in_bps,traffic.sum_interface_out_bps
        FROM metric_samples m
        LEFT JOIN LATERAL (
          SELECT sum(${numeric('in_bps', 'i.value')})::float8 AS sum_interface_in_bps,
                 sum(${numeric('out_bps', 'i.value')})::float8 AS sum_interface_out_bps
          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(m.data->'interfaces')='array' THEN m.data->'interfaces' ELSE '[]'::jsonb END) AS i(value)
        ) traffic ON true
        WHERE m.device_id=$1 AND m.observed_at >= $2 AND m.observed_at < $3
      )
      SELECT bucket,grouping(bucket)::int AS summary,count(*)::int AS sample_count,
        count(*) FILTER(WHERE status='ONLINE')::int AS online,
        count(*) FILTER(WHERE status='DEGRADED')::int AS degraded,
        count(*) FILTER(WHERE status='UNREACHABLE')::int AS unreachable,
        count(*) FILTER(WHERE status='UNKNOWN')::int AS unknown,
        ${statsSql()}
      FROM observations GROUP BY GROUPING SETS ((bucket),()) ORDER BY bucket NULLS LAST`,
      [id, range.from, range.to, seconds],
    );

    return {
      device_id: id,
      from: range.from,
      to: range.to,
      bucket,
      availability_method:
        '(online + degraded) / known observed samples; missing samples excluded; not time-based SLA',
      throughput_method:
        'sum of reported interface rates per sample; may include multiple layers; missing rates excluded',
      summary: mapRow(rows.find((r) => r.summary === 1)),
      series: rows
        .filter((r) => r.summary === 0)
        .map((r) => ({ bucket_start: r.bucket, ...mapRow(r) })),
    };
  }
}
