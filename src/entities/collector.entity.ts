import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('collectors')
export class Collector {
  @PrimaryColumn({ length: 80 })
  id: string;

  @Column({ length: 100 })
  name: string;

  @Column({ length: 64, select: false })
  key_hash: string;

  @Column({ default: true })
  enabled: boolean;

  @Column({ type: 'int', default: 15 })
  poll_seconds: number;

  @Column({ type: 'varchar', length: 40, nullable: true })
  version: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  last_seen_at: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updated_at: Date;
}
