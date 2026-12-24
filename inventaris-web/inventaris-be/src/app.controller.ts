import { Controller, Get } from '@nestjs/common';

@Controller()
export class AppController {
  @Get()
  getStatus() {
    return { status: 'ok', service: 'inventaris-be' };
  }

  @Get('health')
  getHealth() {
    return { status: 'ok' };
  }
}
