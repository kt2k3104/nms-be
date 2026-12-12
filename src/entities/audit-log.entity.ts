import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('audit_logs')
@Index('idx_audit_created', ['created_at', 'id'])
@Index('idx_audit_actor', ['actor_id', 'created_at'])
@Index('idx_audit_resource', ['resource_type', 'resource_id', 'created_at'])
export class AuditLog {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'pk_audit_logs' })
  id: number;

  @Column({ type: 'int', nullable: true })
  actor_id: number | null;

  @Column({ type: 'varchar', length: 20, nullable: true })
  actor_role: string | null;

  @Column({ length: 60 })
  action: string;

  @Column({ length: 40 })
  resource_type: string;

  @Column({ type: 'varchar', length: 110, nullable: true })
  resource_id: string | null;

  @Column({ type: 'jsonb', nullable: true })
  old_values: Record<string, unknown> | null;

  @Column({ type: 'jsonb', nullable: true })
  new_values: Record<string, unknown> | null;

  @Column({ type: 'varchar', length: 80, nullable: true })
  ip_address: string | null;

  @Column({ type: 'varchar', length: 512, nullable: true })
  user_agent: string | null;

  @Column({ type: 'uuid', nullable: true })
  request_id: string | null;

  @Column({ length: 12, default: 'SUCCESS' })
  outcome: string;

  @CreateDateColumn({ type: 'timestamptz' })
  created_at: Date;
}
