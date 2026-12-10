import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Device } from '../../entities/device.entity';
import { Metric } from '../../entities/metric.entity';
import { Collector } from '../../entities/collector.entity';
import { Alert } from '../../entities/alert.entity';
import { AlertRule } from '../../entities/alert-rule.entity';
import { AdminGuard } from '../../common/guards/admin.guard';
import { AuthModule } from '../auth/auth.module';
import { MonitoringController } from './monitoring.controller';
import { MonitoringService } from './monitoring.service';
import { CollectorAuthService } from './collector-auth.service';
import { ManagementService } from './management.service';
import {
  CollectorsController,
  DeviceManagementController,
} from './management.controller';
import {
  AnalyticsController,
  AlertsController,
  AlertRulesController,
} from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { AlertManagementService } from './alert-management.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Device, Metric, Collector, Alert, AlertRule]),
    AuthModule,
  ],
  controllers: [
    MonitoringController,
    CollectorsController,
    DeviceManagementController,
    AnalyticsController,
    AlertsController,
    AlertRulesController,
  ],
  providers: [
    MonitoringService,
    CollectorAuthService,
    ManagementService,
    AnalyticsService,
    AlertManagementService,
    AdminGuard,
  ],
})
export class MonitoringModule {}
