import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Device } from '../../entities/device.entity';
import { Metric } from '../../entities/metric.entity';
import { AuthModule } from '../auth/auth.module';
import { MonitoringController } from './monitoring.controller';
import { MonitoringService } from './monitoring.service';
@Module({imports:[TypeOrmModule.forFeature([Device,Metric]),AuthModule],controllers:[MonitoringController],providers:[MonitoringService]})
export class MonitoringModule {}
