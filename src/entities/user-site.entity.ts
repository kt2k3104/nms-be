import { Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { User } from './user.entity';
import { Site } from './site.entity';

@Entity('user_sites')
@Index('idx_user_sites_site', ['site_id'])
export class UserSite {
  @PrimaryColumn({ type: 'int', primaryKeyConstraintName: 'pk_user_sites' })
  user_id: number;

  @PrimaryColumn({ length: 80, primaryKeyConstraintName: 'pk_user_sites' })
  site_id: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT', nullable: false })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'fk_user_sites_user',
  })
  user?: User;

  @ManyToOne(() => Site, { onDelete: 'RESTRICT', nullable: false })
  @JoinColumn({
    name: 'site_id',
    foreignKeyConstraintName: 'fk_user_sites_site',
  })
  site?: Site;
}
