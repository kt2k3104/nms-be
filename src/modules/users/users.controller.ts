import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  HttpCode,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserRole } from '../../common/enums/user.enum';
import { User } from '../../entities/user.entity';
import {
  CreateUserDto,
  UpdateUserDto,
  RoleDto,
  StatusDto,
  ResetPasswordDto,
  UserQuery,
} from './users.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@Auth(UserRole.ADMIN)
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}
  @Get()
  list(
    @Query()
    q: UserQuery,
  ) {
    return this.users.list(q);
  }

  @Get(':id')
  detail(
    @Param('id', ParseIntPipe)
    id: number,
  ) {
    return this.users.detail(id);
  }

  @Post()
  create(
    @CurrentUser()
    u: User,
    @Body()
    dto: CreateUserDto,
  ) {
    return this.users.create(u.id, dto);
  }

  @Patch(':id')
  update(
    @CurrentUser()
    u: User,
    @Param('id', ParseIntPipe)
    id: number,
    @Body()
    dto: UpdateUserDto,
  ) {
    return this.users.update(u.id, id, dto);
  }

  @Patch(':id/role')
  role(
    @CurrentUser()
    u: User,
    @Param('id', ParseIntPipe)
    id: number,
    @Body()
    dto: RoleDto,
  ) {
    return this.users.role(u.id, id, dto.role);
  }

  @Patch(':id/status')
  status(
    @CurrentUser()
    u: User,
    @Param('id', ParseIntPipe)
    id: number,
    @Body()
    dto: StatusDto,
  ) {
    return this.users.status(u.id, id, dto.status);
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  reset(
    @CurrentUser()
    u: User,
    @Param('id', ParseIntPipe)
    id: number,
    @Body()
    dto: ResetPasswordDto,
  ) {
    return this.users.reset(u.id, id, dto.password);
  }
}
