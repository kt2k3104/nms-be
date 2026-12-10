import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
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
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiQuery({ name: 'include_archived', required: false, type: Boolean })
  list(@Query('include_archived') archived?: string) {
    return this.service.list(archived === 'true');
  }

  @Get('devices/:id')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  detail(@Param('id') id: string) {
    return this.service.detail(id);
  }

  @Get('devices/:id/metrics')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  history(@Param('id') id: string, @Query() query: HistoryQuery) {
    const r = dateRange(query.from, query.to);

    return this.service.history(id, query.limit ?? 60, r.from, r.to);
  }
}
