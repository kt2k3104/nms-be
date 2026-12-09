import { Column, Entity } from 'typeorm';
import { CommonEntity } from './common.entity';
import { UserRole, UserStatus } from '../common/enums/user.enum';

@Entity('users')
export class User extends CommonEntity {
  @Column({ length: 100 }) full_name: string;
  @Column({ length: 50, unique: true }) username: string;
  @Column({ length: 100, unique: true }) email: string;
  @Column({ length: 255, select: false }) hash_password: string;
  @Column({ type: 'enum', enum: UserRole }) role: UserRole;
  @Column({ type: 'enum', enum: UserStatus }) status: UserStatus;
}
