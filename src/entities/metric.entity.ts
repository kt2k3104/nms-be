import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('metric_samples')
@Index(['device_id', 'observed_at'])
@Index(['device_id', 'sample_id'], { unique: true })
export class Metric {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ length: 80 })
  device_id: string;

  @Column({ type: 'uuid' })
  sample_id: string;

  @Column({ type: 'timestamptz' })
  observed_at: Date;

  @Column({ type: 'timestamptz', default: () => 'CURRENT_TIMESTAMP' })
  received_at: Date;

  @Column({ type: 'jsonb' })
  data: Record<string, any>;

  @Column({ type: 'jsonb' })
  alerts: string[];
}
