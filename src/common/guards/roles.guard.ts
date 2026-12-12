import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../enums/user.enum';

export const ROLES_KEY = 'nms:roles';

export function permits(role: UserRole | undefined, allowed: UserRole[]) {
  return !!role && allowed.includes(role);
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext) {
    const allowed = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);

    if (
      !allowed ||
      !permits(ctx.switchToHttp().getRequest().user?.role, allowed)
    )
      throw new ForbiddenException('Insufficient privileges');

    return true;
  }
}
