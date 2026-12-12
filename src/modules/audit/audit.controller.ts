import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Auth } from '../../common/decorators/auth.decorator';
import { UserRole } from '../../common/enums/user.enum';
import { AuditService } from './audit.service';
import { AuditQuery } from './audit.dto';

@ApiTags('Audit Logs')
@Controller('audit-logs')
@Auth(UserRole.ADMIN)
export class AuditController {
  constructor(private readonly service: AuditService) {}

  @Get() list(@Query() q: AuditQuery) {
    return this.service.list(q);
  }

  @Get(':id') detail(@Param('id', ParseIntPipe) id: number) {
    return this.service.detail(id);
  }
}
