import { User } from '../../entities/user.entity';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiHeader, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { UserRole } from '../../common/enums/user.enum';
import {
  CreateCollectorDto,
  CreateDeviceDto,
  HeartbeatDto,
  PatchCollectorDto,
  PatchDeviceDto,
  MonitoringStatusDto,
  PollingIntervalDto,
} from './management.dto';
import { ManagementService } from './management.service';

@ApiTags('Collectors')
@Controller('collectors')
export class CollectorsController {
  constructor(private readonly service: ManagementService) {}

  // Static routes must be registered before the :id route.
  @Get('config')
  @Header('Cache-Control', 'no-store')
  @ApiHeader({ name: 'x-collector-id', required: true })
  @ApiHeader({ name: 'x-collector-key', required: true })
  config(
    @Headers('x-collector-id') id: string,
    @Headers('x-collector-key') key: string,
  ) {
    return this.service.config(id, key);
  }

  @Post('heartbeat')
  @HttpCode(200)
  @ApiHeader({ name: 'x-collector-id', required: true })
  @ApiHeader({ name: 'x-collector-key', required: true })
  heartbeat(
    @Headers('x-collector-id') id: string,
    @Headers('x-collector-key') key: string,
    @Body() dto: HeartbeatDto,
  ) {
    return this.service.heartbeat(id, key, dto);
  }

  @Get()
  @Auth()
  @ApiQuery({ name: 'site_id', required: false, type: String })
  list(@CurrentUser() user: User, @Query('site_id') siteId?: string) {
    return this.service.listCollectors(user, siteId);
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  @Auth(UserRole.ADMIN)
  create(@Body() dto: CreateCollectorDto) {
    return this.service.createCollector(dto);
  }

  @Get(':id')
  @Auth()
  detail(@Param('id') id: string, @CurrentUser() user: User) {
    return this.service.getCollector(id, user);
  }

  @Patch(':id')
  @Auth(UserRole.ADMIN)
  update(
    @Param('id') id: string,
    @Body() dto: PatchCollectorDto,
    @CurrentUser() user: User,
  ) {
    return this.service.patchCollector(id, dto, user);
  }

  @Patch(':id/polling-interval')
  @Auth(UserRole.ADMIN, UserRole.OPERATOR)
  polling(
    @Param('id') id: string,
    @Body() dto: PollingIntervalDto,
    @CurrentUser() user: User,
  ) {
    return this.service.patchCollector(id, dto, user);
  }

  @Post(':id/rotate-key')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  @Auth(UserRole.ADMIN)
  rotate(@Param('id') id: string) {
    return this.service.rotateKey(id);
  }
}

@ApiTags('Device Management')
@Controller('devices')
export class DeviceManagementController {
  constructor(private readonly service: ManagementService) {}

  @Post()
  @Auth(UserRole.ADMIN)
  create(@Body() dto: CreateDeviceDto) {
    return this.service.createDevice(dto);
  }

  @Patch(':id')
  @Auth(UserRole.ADMIN)
  update(
    @Param('id') id: string,
    @Body() dto: PatchDeviceDto,
    @CurrentUser() user: User,
  ) {
    return this.service.patchDevice(id, dto, user);
  }

  @Patch(':id/monitoring-status')
  @Auth(UserRole.ADMIN, UserRole.OPERATOR)
  monitoring(
    @Param('id') id: string,
    @Body() dto: MonitoringStatusDto,
    @CurrentUser() user: User,
  ) {
    return this.service.patchDevice(id, dto, user);
  }

  @Delete(':id')
  @Auth(UserRole.ADMIN)
  archive(@Param('id') id: string) {
    return this.service.archiveDevice(id);
  }

  @Post(':id/restore')
  @HttpCode(200)
  @Auth(UserRole.ADMIN)
  restore(@Param('id') id: string) {
    return this.service.restoreDevice(id);
  }
}
