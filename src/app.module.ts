import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import configuration from './common/config/configuration';
import { AuthModule } from './modules/auth/auth.module';
import { MonitoringModule } from './modules/monitoring/monitoring.module';
import { AppController } from './app.controller';
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, load: [configuration] }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (c: ConfigService) => ({
        type: 'postgres',
        host: c.get('database.host'),
        port: c.get('database.port'),
        username: c.get('database.user'),
        password: c.get('database.password'),
        database: c.get('database.db'),
        autoLoadEntities: true,
        synchronize: process.env.DB_SYNC === 'true',
      }),
    }),
    AuthModule,
    MonitoringModule,
  ],
  controllers: [AppController],
})
export class AppModule {}
