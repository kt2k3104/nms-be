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
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { AdminGuard } from '../../common/guards/admin.guard';
import {
  CreateCollectorDto,
  CreateDeviceDto,
  HeartbeatDto,
  PatchCollectorDto,
  PatchDeviceDto,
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

  @Get() @ApiBearerAuth() @UseGuards(JwtAuthGuard) list() {
    return this.service.listCollectors();
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  create(@Body() dto: CreateCollectorDto) {
    return this.service.createCollector(dto);
  }

  @Get(':id') @ApiBearerAuth() @UseGuards(JwtAuthGuard) detail(
    @Param('id') id: string,
  ) {
    return this.service.getCollector(id);
  }

  @Patch(':id') @ApiBearerAuth() @UseGuards(JwtAuthGuard, AdminGuard) update(
    @Param('id') id: string,
    @Body() dto: PatchCollectorDto,
  ) {
    return this.service.patchCollector(id, dto);
  }

  @Post(':id/rotate-key')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, AdminGuard)
  rotate(@Param('id') id: string) {
    return this.service.rotateKey(id);
  }
}

@ApiTags('Device Management')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, AdminGuard)
@Controller('devices')
export class DeviceManagementController {
  constructor(private readonly service: ManagementService) {}

  @Post() create(@Body() dto: CreateDeviceDto) {
    return this.service.createDevice(dto);
  }

  @Patch(':id') update(@Param('id') id: string, @Body() dto: PatchDeviceDto) {
    return this.service.patchDevice(id, dto);
  }

  @Delete(':id') archive(@Param('id') id: string) {
    return this.service.archiveDevice(id);
  }

  @Post(':id/restore') @HttpCode(200) restore(@Param('id') id: string) {
    return this.service.restoreDevice(id);
  }
}
