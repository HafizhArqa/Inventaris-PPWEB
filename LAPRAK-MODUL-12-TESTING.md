# Laporan Praktikum Modul 12 — Testing + Optimisasi Performa

- **Nama** : _(isi nama)_
- **NIM** : _(isi NIM)_
- **Kelas** : _(isi kelas)_
- **Project** : Inventaris Toko (`inventaris-be` NestJS 12 + Prisma 6.19.3 + PostgreSQL + Vitest)

---

## 1. Ringkasan Implementasi

### 1.1 Automated Testing (Unit Test & E2E Test)
Backend `inventaris-be` menggunakan **Vitest** (`vitest run`, `vitest run --coverage`) dan **Supertest** dengan pola **Arrange–Act–Assert (AAA)**:

1. **Unit Test dengan Mock `PrismaService`** (tidak menyentuh database):
   - `inventaris-web/inventaris-be/src/products/products.service.spec.ts` (11 test): menguji `findAll` (pagination default & filter ke DB), `findOne` (ditemukan & `NotFoundException`), `create` (sukses, duplikat SKU `P2002` -> `ConflictException`, kategori tidak valid `P2003` -> `BadRequestException`), `update` & `remove` (sukses & `P2025` -> `NotFoundException`).
   - `inventaris-web/inventaris-be/src/categories/categories.service.spec.ts` (10 test): menguji CRUD kategori termasuk proteksi hapus kategori yang masih dipakai produk (`ConflictException` dan memastikan `prisma.category.delete` tidak dipanggil).
   - `inventaris-web/inventaris-be/src/products/products.controller.spec.ts` & `categories.controller.spec.ts` (4 test): memastikan delegasi controller ke service.
   - `inventaris-web/inventaris-be/src/ai/ai.service.spec.ts` (5 test): menguji `AiService` (validasi API key, parsing JSON Gemini, normalisasi/fallback output tidak valid, error HTTP/JSON).
2. **Unit Test dengan Sebagian Dependency Nyata (`AuthService`)**:
   - `inventaris-web/inventaris-be/src/auth/auth.service.spec.ts` (5 test): `PrismaService` dan `JwtService` di-mock, tetapi **`bcrypt` dibiarkan asli** untuk memverifikasi bahwa password benar-benar di-hash (bukan plaintext) dan cocok saat `bcrypt.compare()`.
3. **E2E Test dengan Supertest**:
   - `inventaris-web/inventaris-be/vitest.config.e2e.ts`: menambahkan `setupFiles: ['dotenv/config']` agar `.env` (`DATABASE_URL`, `JWT_SECRET`) dimuat sebelum test berjalan.
   - `inventaris-web/inventaris-be/test/app.e2e-spec.ts` (2 test): `GET /` dan `GET /health`.
   - `inventaris-web/inventaris-be/test/inventaris.e2e-spec.ts` (16 test): alur lengkap `JwtAuthGuard` (401 tanpa token pada `/products`, `/categories`, `/ai/parse-product`) -> `POST /auth/register` (201 & 409 duplikat) -> `POST /auth/login` (401 salah & 200 benar) -> CRUD `/categories` & `/products` (validasi 400, create 201, pagination `skip`/`take`, filter `lowStock=true`, patch 200, delete 204, 404 setelah dihapus) + pembersihan data di `afterAll` dan `app.close()`.

### 1.2 Optimisasi Performa Query
1. **Pagination (`skip` & `take`)**: ditambahkan pada `QueryProductDto` (`skip >= 0`, `1 <= take <= 100`, default `take = 20` di `ProductsService`) untuk mencegah penarikan seluruh tabel dalam satu request.
2. **Kurangi Over-fetching (`select`)**: relasi `category` pada `ProductsService` dibatasi menjadi `category: { select: { id: true, name: true } }`, serta disiapkan opsi `select` pada `findAll()` untuk daftar ringkas.
3. **Filter di Basis Data, Bukan di JavaScript**: filter `lowStock=true` dipindahkan dari `products.filter((p) => p.stock <= p.minStock)` di JavaScript menjadi kondisi SQL `WHERE stock <= minStock` melalui Prisma Field Reference (`stock: { lte: this.prisma.product.fields.minStock }`).
4. **Index Basis Data**: ditambahkan `@@index([categoryId])` dan `@@index([createdAt])` pada model `Product` melalui migrasi `20261224162824_add_product_indexes`:
   ```sql
   CREATE INDEX "products_categoryId_idx" ON "products"("categoryId");
   CREATE INDEX "products_createdAt_idx" ON "products"("createdAt");
   ```

---

## 2. Bukti Terminal Testing

> _(Opsional: jika ingin melampirkan gambar tangkapan layar terminal juga, simpan di `screenshots/modul12-testing.png` lalu uncomment baris berikut)_
> `<!-- ![Bukti Screenshot Terminal Testing](./screenshots/modul12-testing.png) -->`

### 2.1 Unit Test (`npm test`)

```text
> inventaris-be@0.0.1 test
> vitest run

 RUN  v4.1.12 C:/Users/hafiz/Downloads/Inventaris-PPWEB/inventaris-web/inventaris-be

 ✓ src/categories/categories.service.spec.ts (10 tests) 993ms
     ✓ findAll mengambil semua kategori beserta jumlah produk  891ms
 ✓ src/products/products.service.spec.ts (11 tests) 996ms
       ✓ memakai pagination default & tanpa filter saat query kosong  876ms
 ✓ src/ai/ai.service.spec.ts (5 tests) 4170ms
     ✓ melempar BadGatewayException saat GEMINI_API_KEY belum diset  3976ms
 ✓ src/auth/auth.service.spec.ts (5 tests) 1897ms
       ✓ melempar ConflictException saat email sudah terpakai  855ms
       ✓ meng-hash password dengan bcrypt asli & mengembalikan token untuk user baru  347ms
       ✓ melempar UnauthorizedException saat password salah  349ms
       ✓ mengembalikan token saat kredensial benar  310ms
 ✓ src/categories/categories.controller.spec.ts (2 tests) 884ms
     ✓ should be defined  859ms
 ✓ src/products/products.controller.spec.ts (2 tests) 990ms
     ✓ should be defined  962ms

 Test Files  6 passed (6)
      Tests  35 passed (35)
   Start at  23:33:33
   Duration  7.84s (transform 1.04s, setup 0ms, import 28.50s, tests 6.64s, environment 3ms)
```

### 2.2 Code Coverage (`npm run test:cov`)

```text
> inventaris-be@0.0.1 test:cov
> vitest run --coverage

 Test Files  6 passed (6)
      Tests  35 passed (35)

 % Coverage report from v8
-------------------|---------|----------|---------|---------|-------------------
File               | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
-------------------|---------|----------|---------|---------|-------------------
All files          |   64.57 |    70.65 |   50.94 |   64.57 |
 src/ai            |   86.36 |    86.84 |      75 |   86.36 |
  ai.service.ts    |   92.68 |    86.84 |     100 |   92.68 | 56-60,73
 src/auth          |      80 |       70 |   57.14 |      80 |
  auth.service.ts  |     100 |     87.5 |     100 |     100 | 14
 src/auth/guards   |     100 |      100 |     100 |     100 |
  ...auth.guard.ts |     100 |      100 |     100 |     100 |
 src/categories    |   85.18 |    83.33 |   66.66 |   85.18 |
  ...es.service.ts |     100 |    83.33 |     100 |     100 | 11
 src/common        |   83.33 |       80 |     100 |   83.33 |
  prisma-error.ts  |   83.33 |       80 |     100 |   83.33 | 23
 src/products      |   84.61 |    94.11 |   66.66 |   84.61 |
  ...ts.service.ts |     100 |    94.11 |     100 |     100 | 10
-------------------|---------|----------|---------|---------|-------------------
```

Seluruh service inti (`auth.service.ts`, `categories.service.ts`, `products.service.ts`) mencapai **100% statement & line coverage**, dan `ai.service.ts` mencapai **92.68%**.

### 2.3 E2E Test (`npm run test:e2e`)

```text
> inventaris-be@0.0.1 test:e2e
> vitest run --config ./vitest.config.e2e.ts

 RUN  v4.1.12 C:/Users/hafiz/Downloads/Inventaris-PPWEB/inventaris-web/inventaris-be

 ✓ test/app.e2e-spec.ts (2 tests) 1929ms
     ✓ / (GET)  372ms
 ✓ test/inventaris.e2e-spec.ts (16 tests) 4624ms
     ✓ GET /products tanpa token -> 401  368ms
     ✓ POST /ai/parse-product tanpa token -> 401  1040ms
     ✓ POST /auth/register -> 201 berisi accessToken  489ms
     ✓ POST /products body valid + token -> 201  351ms

 Test Files  2 passed (2)
      Tests  18 passed (18)
   Start at  23:32:17
   Duration  19.41s
```

### 2.4 Bukti `EXPLAIN ANALYZE` Index PostgreSQL

```text
=== INDEXES ON products ===
products_categoryId_idx: CREATE INDEX "products_categoryId_idx" ON public.products USING btree ("categoryId")
products_createdAt_idx:  CREATE INDEX "products_createdAt_idx" ON public.products USING btree ("createdAt")
products_pkey:           CREATE UNIQUE INDEX products_pkey ON public.products USING btree (id)
products_sku_key:        CREATE UNIQUE INDEX products_sku_key ON public.products USING btree (sku)

=== EXPLAIN ANALYZE ORDER BY createdAt DESC LIMIT 20 ===
Limit  (cost=0.15..2.83 rows=20 width=148) (actual time=0.053..0.054 rows=0.00 loops=1)
  ->  Index Scan Backward using "products_createdAt_idx" on products
Execution Time: 0.093 ms

=== EXPLAIN ANALYZE WHERE categoryId + lowStock (stock <= minStock) ===
Limit  (cost=9.52..9.52 rows=1 width=148) (actual time=0.173..0.174 rows=0.00 loops=1)
  ->  Sort (Sort Key: "createdAt" DESC)
        ->  Bitmap Heap Scan on products
              Recheck Cond: ("categoryId" = '00000000-0000-0000-0000-000000000000'::text)
              Filter: (stock <= "minStock")
              ->  Bitmap Index Scan on "products_categoryId_idx"
Execution Time: 0.264 ms
```

PostgreSQL memilih **Index Scan Backward** pada `products_createdAt_idx` untuk pengurutan daftar produk dan **Bitmap Index Scan** pada `products_categoryId_idx` untuk filter kategori + stok menipis.
