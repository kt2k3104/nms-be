import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserRole } from '../../common/enums/user.enum';
import { User } from '../../entities/user.entity';
import { AssignSitesDto, CreateSiteDto, PatchSiteDto } from './sites.dto';
import { SitesService } from './sites.service';

@ApiTags('Sites')
@Controller('sites')
export class SitesController {
  constructor(private readonly service: SitesService) {}
  @Get()
  @Auth()
  list(@CurrentUser() user: User) {
    return this.service.list(user);
  }

  @Get(':id')
  @Auth()
  detail(@Param('id') id: string, @CurrentUser() user: User) {
    return this.service.detail(id, user);
  }

  @Post()
  @Auth(UserRole.ADMIN)
  create(@Body() dto: CreateSiteDto) {
    return this.service.create(dto);
  }

  @Patch(':id')
  @Auth(UserRole.ADMIN)
  patch(@Param('id') id: string, @Body() dto: PatchSiteDto) {
    return this.service.patch(id, dto);
  }

  @Delete(':id')
  @Auth(UserRole.ADMIN)
  archive(@Param('id') id: string) {
    return this.service.archive(id);
  }
}

@ApiTags('User Site Access')
@Controller('users/:id/sites')
@Auth(UserRole.ADMIN)
export class UserSitesController {
  constructor(private readonly service: SitesService) {}
  @Get()
  get(@Param('id', ParseIntPipe) id: number) {
    return this.service.assignments(id);
  }

  @Put()
  put(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: User,
    @Body() dto: AssignSitesDto,
  ) {
    return this.service.assign(user, id, dto);
  }
}
