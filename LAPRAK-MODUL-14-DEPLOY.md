# LAPORAN PRAKTIKUM MODUL 14 — DEPLOYMENT APLIKASI WEB FULL-STACK

- **Nama** : Hafizh Arqamilandri Wakhyudi
- **NIM** : 10312200044
- **Kelas** : SE-08-02

---

## SOAL

Lakukan *deployment* aplikasi full-stack **Inventaris Toko** (`inventaris-be` NestJS + Prisma dan `inventaris-fe` React + Vite) ke lingkungan produksi ber-HTTPS dengan ketentuan:

1. Memindahkan seluruh konfigurasi hard-coded (`PORT`, `CORS_ORIGIN`, `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `GEMINI_API_KEY`, `VITE_API_URL`) ke *environment variable* serta menyediakan `.env.example`.
2. Menyiapkan basis data PostgreSQL terkelola di **Neon** (koneksi *pooled* untuk `DATABASE_URL` dan *direct* untuk `DIRECT_URL`), menambahkan `directUrl` & `binaryTargets` pada Prisma, lalu menjalankan migrasi produksi `npx prisma migrate deploy`.
3. Men-deploy backend NestJS (`inventaris-be`) dan frontend React + Vite (`inventaris-fe`, lengkap dengan SPA rewrite `vercel.json`) ke **Vercel** serta mengonfigurasi `CORS_ORIGIN` dan `VITE_API_URL` HTTPS.
4. Menyertakan **link web publik** yang dapat diakses dan **bukti screenshot** tampilan web produksi.

---

## JAWABAN

### Langkah-Langkah Pengerjaan

1. **Memisahkan seluruh konfigurasi ke Environment Variable**
   - Memperbarui `inventaris-web/inventaris-be/src/main.ts` agar membaca `PORT` dan `CORS_ORIGIN` (mendukung multi-origin dipisah koma) melalui `ConfigService`.
   - Menambahkan `src/app.controller.ts` (`GET /` dan `GET /health`) untuk health check produksi.
   - Memperbarui `inventaris-web/inventaris-fe/src/api.ts` agar membaca `import.meta.env.VITE_API_URL` (fallback `http://localhost:3001`), serta membuat dokumentasi `.env.example` di backend dan frontend.
2. **Menyiapkan basis data PostgreSQL di Neon**
   - Masuk ke https://neon.tech dengan akun GitHub dan membuat proyek **`inventaris`** (`dawn-star-56997351`, region **AWS Asia Pacific Singapore / `aws-ap-southeast-1`**, branch `production`).
   - Menautkan proyek dan menarik environment variable Neon menggunakan Neon CLI di folder `inventaris-web/inventaris-be`:
     ```powershell
     neon init -y --org-id org-spring-butterfly-59939203 --project-id dawn-star-56997351 --branch production --services postgres
     neon deploy
     ```
   - Memisahkan koneksi *pooled* (`-pooler`) untuk `DATABASE_URL` dan koneksi *direct* (tanpa `-pooler`) untuk `DIRECT_URL`.
3. **Menyesuaikan Prisma & menjalankan migrasi produksi ke Neon**
   - Menambahkan `directUrl = env("DIRECT_URL")` dan `binaryTargets = ["native", "rhel-openssl-3.0.x"]` pada `prisma/schema.prisma`, memperbarui `prisma.config.ts`, serta menambahkan `"postinstall": "prisma generate"` pada `package.json`.
   - Menjalankan migrasi produksi non-interaktif ke database Neon lalu memastikan build dan koneksi end-to-end berjalan:
     ```powershell
     npx prisma migrate deploy
     npm run build
     ```
4. **Menyiapkan rewrite SPA & push kode ke GitHub**
   - Menambahkan `inventaris-web/inventaris-fe/vercel.json` berisi rewrite `/(.*)` → `/index.html` agar rute SPA tidak 404 saat di-refresh.
   - Melakukan commit dan push seluruh perubahan (termasuk `prisma/migrations/`, tanpa `.env` maupun `.neon`) ke GitHub (`git push origin main`).
5. **Deploy Backend NestJS ke Vercel (Project 1: `inventaris-be`)**
   - Membuka https://vercel.com/new → **Import** repo `HafizhArqa/Inventaris-PPWEB`.
   - Mengatur **Root Directory** ke `inventaris-web/inventaris-be` (Framework Preset otomatis terdeteksi **NestJS**).
   - Mengisi 7 Environment Variables (`DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `CORS_ORIGIN` sementara `http://localhost:5173`, `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-2.5-flash`), lalu klik **Deploy** dan verifikasi `GET /health` menghasilkan `{"status":"ok"}`.
6. **Deploy Frontend React + Vite ke Vercel (Project 2: `inventaris-fe`)**
   - Membuka https://vercel.com/new → **Import** repo yang sama (`HafizhArqa/Inventaris-PPWEB`).
   - Mengatur **Root Directory** ke `inventaris-web/inventaris-fe` (Framework Preset **Vite**, Build Command `npm run build`, Output Directory `dist`).
   - Menambahkan Environment Variable `VITE_API_URL` berisi URL HTTPS backend Vercel (tanpa `/` di akhir), lalu klik **Deploy**.
7. **Menyambungkan `CORS_ORIGIN` Produksi & Pengujian End-to-End**
   - Kembali ke project backend di Vercel → **Settings → Environment Variables** → mengubah `CORS_ORIGIN` menjadi URL HTTPS frontend Vercel (tanpa `/` di akhir) → klik **Save**, lalu melakukan **Redeploy** pada tab **Deployments**.
   - Membuka URL frontend Vercel di browser, menguji fitur Registrasi/Login, CRUD Kategori & Produk, serta AI Product Composer, lalu mendokumentasikan link publik dan screenshot hasilnya.

---

### Link Deployment Publik

| Layanan | URL |
|---|---|
| **Frontend (Vercel)** | https://inventaris-ppweb-gm8y.vercel.app |
| **Backend API (Vercel)** | https://inventaris-ppweb-sv1x.vercel.app |
| **Repository GitHub** | https://github.com/HafizhArqa/Inventaris-PPWEB |

---

### Source Code

#### `inventaris-web/inventaris-be/prisma/schema.prisma` (bagian `generator` & `datasource`)

```prisma
generator client {
  provider      = "prisma-client-js"
  binaryTargets = ["native", "rhel-openssl-3.0.x"]
}

datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")
  directUrl = env("DIRECT_URL")
}
```

#### `inventaris-web/inventaris-be/prisma.config.ts`

```ts
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  engine: "classic",
  datasource: {
    url: process.env.DATABASE_URL ?? "",
    directUrl:
      process.env.DIRECT_URL ??
      process.env.DATABASE_URL_UNPOOLED ??
      process.env.DATABASE_URL ??
      "",
  },
});
```

#### `inventaris-web/inventaris-be/src/main.ts`

```ts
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

  const port = config.get<string>('PORT') ?? 3001;
  await app.listen(port);
}
void bootstrap();
```

#### `inventaris-web/inventaris-be/src/app.controller.ts`

```ts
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
```

#### `inventaris-web/inventaris-be/.env.example`

```env
DATABASE_URL=
DIRECT_URL=
PORT=3001
JWT_SECRET=
JWT_EXPIRES_IN=1d
CORS_ORIGIN=http://localhost:5173
GEMINI_API_KEY=
GEMINI_MODEL=gemini-2.5-flash
```

#### `inventaris-web/inventaris-be/package.json` (bagian `scripts`)

```json
"scripts": {
  "postinstall": "prisma generate",
  "build": "prisma generate && nest build",
  "start:prod": "node dist/main"
}
```

#### `inventaris-web/inventaris-be/api/index.js` & `vercel.json` (Serverless Entry Point Backend)

```js
import handler from '../dist/vercel.js';

export default handler;
```

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "buildCommand": "npm run build",
  "outputDirectory": "public",
  "functions": {
    "api/index.js": {
      "includeFiles": "{dist/**,node_modules/.prisma/client/**}"
    }
  },
  "rewrites": [
    {
      "source": "/(.*)",
      "destination": "/api"
    }
  ]
}
```

#### `inventaris-web/inventaris-fe/src/api.ts` (konfigurasi `VITE_API_URL`)

```ts
const BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:3001"
).replace(/\/+$/, "");
```

#### `inventaris-web/inventaris-fe/vercel.json`

```json
{
  "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }]
}
```

#### `inventaris-web/inventaris-fe/.env.example`

```env
VITE_API_URL=http://localhost:3001
```

---

### Bukti Output Migrasi & Verifikasi Neon

```text
Datasource "db": PostgreSQL database "neondb", schema "public" at "ep-polished-butterfly-bsvt7u8u.c-7.ap-southeast-1.aws.neon.tech"

3 migrations found in prisma/migrations

Applying migration `20261126051236_init`
Applying migration `20261203165813_add_user`
Applying migration `20261224162824_add_product_indexes`
All migrations have been successfully applied.

1. Server started & connected to Neon Postgres
2. GET /health -> 200 {"status":"ok"}
3. GET /products (no token) -> 401
4. POST /auth/register -> 201 (saved to Neon users table)
5. POST /categories -> 201 (saved to Neon categories table)
6. POST /products -> 201 (saved to Neon products table)
7. GET /products?lowStock=true&skip=0&take=10 -> 200 (found created product)
8. DELETE /products & /categories -> 204
ALL NEON END-TO-END CHECKS PASSED!
```

---

### Screenshot Output

#### 1. Tampilan Halaman Login Web Produksi (Vercel)
![Screenshot Halaman Login Produksi](./screenshots/deploy-login.png)

#### 2. Tampilan Halaman Utama Inventaris Toko Produksi (Vercel + Neon + Gemini AI)
![Screenshot Halaman Utama Inventaris Produksi](./screenshots/deploy-dashboard.png)

#### 3. Verifikasi Endpoint Backend Produksi
```text
curl -i https://inventaris-ppweb-sv1x.vercel.app/health
curl -i https://inventaris-ppweb-sv1x.vercel.app/products
```
