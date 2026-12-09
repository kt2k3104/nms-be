import { Body, Controller, Get, Headers, HttpCode, Param, Post, Query, UnauthorizedException, UseGuards, DefaultValuePipe, ParseIntPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { timingSafeEqual } from 'crypto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { IngestDto } from './ingest.dto';
import { MonitoringService } from './monitoring.service';
@ApiTags('Monitoring')
@Controller()
export class MonitoringController {
  constructor(private readonly service:MonitoringService){}
  @Post('metrics/ingest') @HttpCode(200) @ApiHeader({name:'x-collector-key',required:true})
  ingest(@Headers('x-collector-key') key:string,@Body() dto:IngestDto){
    const expected=Buffer.from(process.env.COLLECTOR_KEY||''); const provided=Buffer.from(key||'');
    if(expected.length<24 || expected.length!==provided.length || !timingSafeEqual(expected,provided)) throw new UnauthorizedException();
    return this.service.ingest(dto);
  }
  @Get('devices') @ApiBearerAuth() @UseGuards(JwtAuthGuard) list(){return this.service.list();}
  @Get('devices/:id/metrics') @ApiBearerAuth() @UseGuards(JwtAuthGuard)
  history(@Param('id') id:string,@Query('limit',new DefaultValuePipe(60),ParseIntPipe) limit:number){return this.service.history(id,Math.min(500,Math.max(1,limit)));}
}
