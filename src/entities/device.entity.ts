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
export class Device {
  @PrimaryColumn({ length: 80 })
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
  @JoinColumn({
    name: 'collector_id',
    foreignKeyConstraintName: 'fk_devices_collector',
  })
  collector?: Collector;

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
