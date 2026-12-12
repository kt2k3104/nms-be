import { User } from '../../entities/user.entity';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiHeader, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { IngestDto } from './ingest.dto';
import { MonitoringService } from './monitoring.service';
import { dateRange, HistoryQuery } from './query.dto';
@ApiTags('Monitoring')
@Controller()
export class MonitoringController {
  constructor(private readonly service: MonitoringService) {}

  @Post('metrics/ingest')
  @HttpCode(200)
  @ApiHeader({ name: 'x-collector-key', required: true })
  @ApiHeader({ name: 'x-collector-id', required: false })
  ingest(
    @Headers('x-collector-key') key: string,
    @Headers('x-collector-id') id: string,
    @Body() dto: IngestDto,
  ) {
    return this.service.ingest(dto, key, id);
  }

  @Get('devices')
  @Auth()
  @ApiQuery({ name: 'site_id', required: false, type: String })
  @ApiQuery({ name: 'include_archived', required: false, type: Boolean })
  list(
    @CurrentUser() user: User,
    @Query('include_archived') archived?: string,
    @Query('site_id') siteId?: string,
  ) {
    return this.service.list(user, archived === 'true', siteId);
  }

  @Get('devices/:id')
  @Auth()
  detail(@Param('id') id: string, @CurrentUser() user: User) {
    return this.service.detail(id, user);
  }

  @Get('devices/:id/metrics')
  @Auth()
  history(
    @Param('id') id: string,
    @Query() query: HistoryQuery,
    @CurrentUser() user: User,
  ) {
    const r = dateRange(query.from, query.to);

    return this.service.history(id, user, query.limit ?? 60, r.from, r.to);
  }
}
