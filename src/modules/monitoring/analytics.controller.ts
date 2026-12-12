import { User } from '../../entities/user.entity';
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
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { UserRole } from '../../common/enums/user.enum';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AnalyticsQuery, AlertsQuery } from './query.dto';
import { PatchRuleDto } from './management.dto';
import { AnalyticsService } from './analytics.service';
import { AlertManagementService } from './alert-management.service';

@ApiTags('Analytics')
@Controller('devices')
export class AnalyticsController {
  constructor(private readonly service: AnalyticsService) {}

  @Get(':id/analytics') @Auth() device(
    @Param('id') id: string,
    @Query() query: AnalyticsQuery,
    @CurrentUser() user: User,
  ) {
    return this.service.device(id, query, user);
  }
}

@ApiTags('Alerts')
@Controller('alerts')
export class AlertsController {
  constructor(private readonly service: AlertManagementService) {}

  @Get()
  @Auth()
  list(@Query() query: AlertsQuery, @CurrentUser() user: User) {
    return this.service.list(query, user);
  }

  @Post(':id/acknowledge')
  @HttpCode(200)
  @Auth(UserRole.ADMIN, UserRole.OPERATOR)
  ack(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: User) {
    return this.service.acknowledge(id, user);
  }
}

@ApiTags('Alert Rules')
@Controller('alert-rules')
export class AlertRulesController {
  constructor(private readonly service: AlertManagementService) {}

  @Get()
  @Auth()
  list() {
    return this.service.rules();
  }

  @Patch(':code') @Auth(UserRole.ADMIN) update(
    @Param('code') code: string,
    @Body() dto: PatchRuleDto,
  ) {
    return this.service.updateRule(code, dto);
  }
}
