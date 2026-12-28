import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';

export function configureApp(app: INestApplication) {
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
}
