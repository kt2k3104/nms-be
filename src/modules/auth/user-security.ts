import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { User } from '../../entities/user.entity';
import { UserStatus } from '../../common/enums/user.enum';

export function passwordBytes(password: string, min = 12) {
  if (
    typeof password !== 'string' ||
    password.length < min ||
    Buffer.byteLength(password, 'utf8') > 72
  )
    throw new BadRequestException(
      `Password must have at least ${min} characters and at most 72 UTF-8 bytes`,
    );
}

export function publicUser(u: User) {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    full_name: u.full_name,
    role: u.role,
    status: u.status,
    created_at: u.created_at,
    updated_at: u.updated_at,
  };
}

export async function activeUser(
  tx: EntityManager,
  id: number,
  withPassword = false,
) {
  const q = tx
    .getRepository(User)
    .createQueryBuilder('u')
    .addSelect('u.auth_version')
    .where('u.id = :id', { id });
  if (withPassword) q.addSelect('u.hash_password');
  const u = await q.getOne();
  if (!u || u.status !== UserStatus.ACTIVE) throw new UnauthorizedException();
  return u;
}
