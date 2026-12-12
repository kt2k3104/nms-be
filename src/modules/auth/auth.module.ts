import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { JwtStrategy } from '../../common/strategies/jwt.strategy';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { RedisModule } from '../../services/redis/redis.module';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { TokenService } from './token.service';

@Module({
  imports: [PassportModule, JwtModule.register({}), RedisModule],
  providers: [AuthService, TokenService, JwtStrategy, JwtAuthGuard, RolesGuard],
  controllers: [AuthController],
  exports: [
    JwtAuthGuard,
    RolesGuard,
    PassportModule,
    TokenService,
    RedisModule,
  ],
})
export class AuthModule {}
