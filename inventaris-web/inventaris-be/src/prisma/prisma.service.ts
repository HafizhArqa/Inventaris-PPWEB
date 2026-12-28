import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  async onModuleInit() {
    // Pada Vercel serverless, biarkan Prisma connect secara lazy saat query pertama
    // agar cold-start & endpoint /health tidak terblokir saat Neon bangun dari idle.
    if (!process.env.VERCEL) {
      await this.$connect();
    }
  }
  async onModuleDestroy() {
    await this.$disconnect();
  }
}
