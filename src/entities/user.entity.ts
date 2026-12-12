import { Column, Entity, Unique, PrimaryGeneratedColumn } from 'typeorm';
import { TimestampEntity } from './common.entity';
import { UserRole, UserStatus } from '../common/enums/user.enum';

@Entity('users')
@Unique('uq_users_username', ['username'])
@Unique('uq_users_email', ['email'])
export class User extends TimestampEntity {
  @PrimaryGeneratedColumn({ type: 'int', primaryKeyConstraintName: 'pk_users' })
  id: number;

  @Column({ length: 100 })
  full_name: string;

  @Column({ length: 50 })
  username: string;

  @Column({ length: 100 })
  email: string;

  @Column({ length: 255, select: false })
  hash_password: string;

  @Column({ type: 'int', default: 0, select: false })
  auth_version: number;

  @Column({ type: 'enum', enum: UserRole, enumName: 'users_role_enum' })
  role: UserRole;

  @Column({ type: 'enum', enum: UserStatus, enumName: 'users_status_enum' })
  status: UserStatus;
}
