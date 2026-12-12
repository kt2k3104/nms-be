import { Controller, Get, Header } from '@nestjs/common';
import { readFileSync } from 'fs';
import { join } from 'path';
import { DataSource } from 'typeorm';
import { RedisService } from './services/redis/redis.service';

@Controller()
export class AppController {
  constructor(
    private readonly db: DataSource,
    private readonly redis: RedisService,
  ) {}

  @Get('ready') async ready() {
    await this.db.query('SELECT 1');
    await this.redis.run((c) => c.ping());
    return { status: 'ok' };
  }

  @Get('health') health() {
    return { status: 'ok', version: '0.3.0' };
  }

  @Get('dashboard')
  @Header('Content-Type', 'text/html; charset=utf-8')
  dashboard() {
    return readFileSync(join(process.cwd(), 'public', 'index.html'), 'utf8');
  }
}
