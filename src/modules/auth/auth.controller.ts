import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { LoginReq } from './dto/login.req';
import { ChangePasswordDto, ProfileDto, RefreshDto } from './dto/session.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Claims } from './session.logic';
import { User } from '../../entities/user.entity';
import { publicUser } from './user-security';

type Principal = User & {
  claims: Claims;
};

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('login')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  login(
    @Body()
    dto: LoginReq,
    @Req()
    req: Request,
  ) {
    return this.auth.login(
      dto,
      req.ip || req.socket.remoteAddress || 'unknown',
    );
  }

  @Post('refresh')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  refresh(
    @Body()
    dto: RefreshDto,
  ) {
    return this.auth.refresh(dto.refresh_token);
  }

  @Post('logout')
  @HttpCode(200)
  logout(
    @Body()
    dto: RefreshDto,
  ) {
    return this.auth.logout(dto.refresh_token);
  }

  @Post('logout-all')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  logoutAll(
    @CurrentUser()
    u: Principal,
  ) {
    return this.auth.logoutAll(u.claims);
  }

  @Get('me')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  me(
    @CurrentUser()
    u: Principal,
  ) {
    return publicUser(u);
  }

  @Post('change-password')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  change(
    @CurrentUser()
    u: Principal,
    @Body()
    dto: ChangePasswordDto,
  ) {
    return this.auth.changePassword(u.claims, dto);
  }

  @Patch('profile')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  profile(
    @CurrentUser()
    u: Principal,
    @Body()
    dto: ProfileDto,
  ) {
    return this.auth.profile(u.claims, dto);
  }
}
