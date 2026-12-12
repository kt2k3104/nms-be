import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Device } from './device.entity';

@Entity('alerts')
@Index('idx_alerts_device_opened', ['device_id', 'opened_at'])
@Index('uq_alerts_open', ['device_id', 'code'], {
  unique: true,
  where: '"resolved_at" IS NULL',
})
export class Alert {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'pk_alerts' })
  id: number;

  @Column({ length: 80 })
  device_id: string;

  @ManyToOne(() => Device, { onDelete: 'RESTRICT', nullable: false })
  @JoinColumn({
    name: 'device_id',
    foreignKeyConstraintName: 'fk_alerts_device',
  })
  device?: Device;

  @Column({ length: 110 })
  code: string;

  @Column({ length: 12 })
  severity: string;

  @Column({ type: 'timestamptz' })
  opened_at: Date;

  @Column({ type: 'timestamptz' })
  last_observed_at: Date;

  @Column({ type: 'int', default: 1 })
  occurrences: number;

  @Column({ type: 'timestamptz', nullable: true })
  acknowledged_at: Date | null;

  @Column({ type: 'int', nullable: true })
  acknowledged_by: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  resolved_at: Date | null;

  @Column({ type: 'varchar', length: 40, nullable: true })
  resolution_reason: string | null;
}
