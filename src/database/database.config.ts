import { Site } from '../entities/site.entity';
import { UserSite } from '../entities/user-site.entity';
import { AuditLog } from '../entities/audit-log.entity';
import { DataSourceOptions } from 'typeorm';
import { User } from '../entities/user.entity';
import { Collector } from '../entities/collector.entity';
import { Device } from '../entities/device.entity';
import { Metric } from '../entities/metric.entity';
import { Alert } from '../entities/alert.entity';
import { AlertRule } from '../entities/alert-rule.entity';

export function databaseOptions(): DataSourceOptions {
  for (const key of ['POSTGRES_USER', 'POSTGRES_PASSWORD', 'POSTGRES_DB']) {
    if (!process.env[key]) throw new Error(`Missing ${key}`);
  }

  const port = Number(process.env.POSTGRES_PORT || 5432);

  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('Invalid POSTGRES_PORT');

  return {
    type: 'postgres',
    host: process.env.POSTGRES_HOST || 'localhost',
    port,
    username: process.env.POSTGRES_USER,
    password: process.env.POSTGRES_PASSWORD,
    database: process.env.POSTGRES_DB,
    entities: [
      User,
      Collector,
      Device,
      Metric,
      Alert,
      AlertRule,
      Site,
      UserSite,
      AuditLog,
    ],
    migrations: [__dirname + '/migrations/*.{ts,js}'],
    migrationsTableName: 'migrations',
    synchronize: false,
    migrationsRun: false,
    migrationsTransactionMode: 'all',
  };
}
