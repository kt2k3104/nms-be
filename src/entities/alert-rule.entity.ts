import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('alert_rules')
export class AlertRule {
  @PrimaryColumn({ length: 32 })
  code: string;

  @Column({ type: 'double precision' })
  threshold: number;

  @Column({ default: true })
  enabled: boolean;
}
