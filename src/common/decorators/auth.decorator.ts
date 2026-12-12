import { applyDecorators, SetMetadata, UseGuards } from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { UserRole } from '../enums/user.enum';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { ROLES_KEY, RolesGuard } from '../guards/roles.guard';

export function Auth(...roles: UserRole[]) {
  return applyDecorators(
    ApiBearerAuth(),
    SetMetadata(ROLES_KEY, roles.length ? roles : Object.values(UserRole)),
    UseGuards(JwtAuthGuard, RolesGuard),
  );
}
