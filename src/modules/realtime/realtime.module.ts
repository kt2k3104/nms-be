import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthModule } from '../auth/auth.module';
import { RealtimeService } from './realtime.service';
import { StatusScanner } from './status-scanner.service';

@Global()
@Module({
  imports: [AuthModule, JwtModule.register({})],
  providers: [RealtimeService, StatusScanner],
  exports: [RealtimeService],
})
export class RealtimeModule {}
