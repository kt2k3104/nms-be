import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SitesService } from './sites.service';
import { SitesController, UserSitesController } from './sites.controller';

@Module({
  imports: [AuthModule],
  providers: [SitesService],
  controllers: [SitesController, UserSitesController],
})
export class SitesModule {}
