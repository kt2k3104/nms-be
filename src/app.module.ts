import { RealtimeModule } from './modules/realtime/realtime.module';
import { SitesModule } from './modules/sites/sites.module';
import { AuditModule } from './modules/audit/audit.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration from './common/config/configuration';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { MonitoringModule } from './modules/monitoring/monitoring.module';
import { AppController } from './app.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    DatabaseModule,
    AuthModule,
    UsersModule,
    MonitoringModule,
    SitesModule,
    AuditModule,
    RealtimeModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
