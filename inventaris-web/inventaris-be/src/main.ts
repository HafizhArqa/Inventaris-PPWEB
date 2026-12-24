import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  app.use(helmet());

  // Asal yang diizinkan dibaca dari env. Boleh lebih dari satu, dipisah koma.
  // Lokal: "http://localhost:5173". Produksi: domain Vercel.
  const rawCors = config.get<string>('CORS_ORIGIN');
  const corsOrigin = rawCors
    ?.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.enableCors({
    origin:
      corsOrigin && corsOrigin.length > 0
        ? corsOrigin
        : 'http://localhost:5173',
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());

  // Render (dan platform lain) menyuntikkan PORT lewat environment variable.
  const port = config.get<string>('PORT') ?? 3001;
  await app.listen(port);
}
void bootstrap();
