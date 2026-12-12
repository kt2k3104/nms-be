import { Site } from './site.entity';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  Unique,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('collectors')
@Index('idx_collectors_site', ['site_id'])
@Unique('uq_collectors_id_site', ['id', 'site_id'])
export class Collector {
  @PrimaryColumn({ length: 80, primaryKeyConstraintName: 'pk_collectors' })
  id: string;

  @Column({ length: 80, default: 'default-site' })
  site_id: string;

  @ManyToOne(() => Site, { onDelete: 'RESTRICT', nullable: false })
  @JoinColumn({
    name: 'site_id',
    foreignKeyConstraintName: 'fk_collectors_site',
  })
  site?: Site;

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
