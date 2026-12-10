import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AdminGuard } from '../../common/guards/admin.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AnalyticsQuery, AlertsQuery } from './query.dto';
import { PatchRuleDto } from './management.dto';
import { AnalyticsService } from './analytics.service';
import { AlertManagementService } from './alert-management.service';

@ApiTags('Analytics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('devices')
export class AnalyticsController {
  constructor(private readonly service: AnalyticsService) {}

  @Get(':id/analytics') device(
    @Param('id') id: string,
    @Query() query: AnalyticsQuery,
  ) {
    return this.service.device(id, query);
  }
}

@ApiTags('Alerts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('alerts')
export class AlertsController {
  constructor(private readonly service: AlertManagementService) {}

  @Get() list(@Query() query: AlertsQuery) {
    return this.service.list(query);
  }

  @Post(':id/acknowledge')
  @HttpCode(200)
  @UseGuards(AdminGuard)
  ack(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: { id: number },
  ) {
    return this.service.acknowledge(id, user.id);
  }
}

@ApiTags('Alert Rules')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('alert-rules')
export class AlertRulesController {
  constructor(private readonly service: AlertManagementService) {}

  @Get() list() {
    return this.service.rules();
  }

  @Patch(':code') @UseGuards(AdminGuard) update(
    @Param('code') code: string,
    @Body() dto: PatchRuleDto,
  ) {
    return this.service.updateRule(code, dto);
  }
}
