import { Site } from './site.entity';
import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { Collector } from './collector.entity';

@Entity('devices')
@Index('idx_devices_collector', ['collector_id'])
@Index('idx_devices_site', ['site_id'])
export class Device {
  @PrimaryColumn({ length: 80, primaryKeyConstraintName: 'pk_devices' })
  id: string;

  @Column({ length: 100 })
  name: string;

  @Column({ length: 253 })
  host: string;

  @Column({ default: 'simulator', length: 30 })
  source: string;

  @Column({ type: 'timestamptz', nullable: true })
  last_seen_at: Date | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  collector_id: string | null;

  @ManyToOne(() => Collector, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn([
    {
      name: 'collector_id',
      referencedColumnName: 'id',
      foreignKeyConstraintName: 'fk_devices_collector_site',
    },
    { name: 'site_id', referencedColumnName: 'site_id' },
  ])
  collector?: Collector;

  @Column({ length: 80, default: 'default-site' })
  site_id: string;

  @ManyToOne(() => Site, { onDelete: 'RESTRICT', nullable: false })
  @JoinColumn({ name: 'site_id', foreignKeyConstraintName: 'fk_devices_site' })
  site?: Site;

  @Column({ length: 32, default: 'auto' })
  profile: string;

  @Column({ type: 'int', default: 161 })
  snmp_port: number;

  // Reference to a secret on the collector, not an SNMP community string.
  @Column({ length: 80, default: 'lab-public' })
  credential_ref: string;

  @Column({ default: true })
  enabled: boolean;

  @Column({ type: 'int', default: 0 })
  config_version: number;

  @Column({ type: 'timestamptz', nullable: true })
  archived_at: Date | null;
}
