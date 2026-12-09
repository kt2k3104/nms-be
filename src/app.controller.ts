import { Controller, Get, Header } from '@nestjs/common';
import { readFileSync } from 'fs';
import { join } from 'path';
@Controller()
export class AppController {
  @Get('health') health() {
    return { status: 'ok', version: '0.1.1' };
  }
  @Get('dashboard')
  @Header('Content-Type', 'text/html; charset=utf-8')
  dashboard() {
    return readFileSync(join(process.cwd(), 'public', 'index.html'), 'utf8');
  }
}
