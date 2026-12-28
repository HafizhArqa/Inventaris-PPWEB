# LAPORAN PRAKTIKUM MODUL 12 — TESTING + OPTIMISASI PERFORMA

- **Nama** : Hafizh Arqamilandri Wakhyudi
- **NIM** : 10312200044
- **Kelas** : SE-08-02

---

## SOAL

Lakukan pengujian otomatis (*automated testing*) dan optimisasi performa kueri pada proyek backend **Inventaris Toko** (`inventaris-be` — NestJS 12, Prisma 6.19.3, PostgreSQL, Vitest, Supertest) dengan ketentuan:

1. Menulis **Unit Test** dengan pola **Arrange–Act–Assert (AAA)**:
   - Mock `PrismaService` pada `ProductsService` dan `CategoriesService` (tidak menyentuh database).
   - Sebagian dependency nyata pada `AuthService` (`PrismaService` dan `JwtService` di-mock, tetapi `bcrypt` tetap asli untuk memverifikasi hashing kata sandi).
   - Menjalankan dan memeriksa cakupan kode (*code coverage*) dengan `npm run test:cov`.
2. Menulis **E2E Test** menggunakan **Supertest** (`test/app.e2e-spec.ts` dan `test/inventaris.e2e-spec.ts`) untuk menguji alur lengkap:
   - Proteksi `JwtAuthGuard` (`401` tanpa token) → `POST /auth/register` (`201`, duplikat `409`) → `POST /auth/login` (`401` salah, `200` benar) → CRUD kategori & produk (`400`, `201`, `200`, `204`, `404`), serta membersihkan data uji di `afterAll`.
3. Menerapkan **Optimisasi Performa Query**:
   - Menambahkan *pagination* (`skip` dan `take`, batas maksimal `100`, default `20`).
   - Mengurangi *over-fetching* menggunakan `select` pada relasi `category`.
   - Memindahkan filter `lowStock` dari JavaScript ke basis data (`WHERE stock <= minStock`).
   - Menambahkan index basis data (`@@index([categoryId])` dan `@@index([createdAt])`) melalui migrasi Prisma serta memverifikasinya dengan `EXPLAIN ANALYZE`.

---

## JAWABAN

### Langkah-Langkah Pengerjaan

1. **Menambahkan index basis data & migrasi Prisma**
   - Membuka `inventaris-web/inventaris-be/prisma/schema.prisma` lalu menambahkan `@@index([categoryId])` dan `@@index([createdAt])` pada `model Product`.
   - Menjalankan migrasi dari folder `inventaris-be`:
     ```powershell
     npx prisma migrate dev --name add_product_indexes
     ```
2. **Menerapkan optimisasi performa kueri pada `ProductsService`**
   - Menambahkan parameter `skip` (`@Min(0)`) dan `take` (`@Min(1)`, `@Max(100)`) beserta transformasi tipe angka pada `src/products/dto/query-product.dto.ts`.
   - Mengubah `findAll()` di `src/products/products.service.ts` agar menggunakan pagination default (`skip: 0`, `take: 20`), membatasi kolom relasi kategori dengan `category: { select: { id: true, name: true } }`, serta memindahkan filter `lowStock=true` dari `.filter()` JavaScript ke SQL `WHERE stock <= minStock` memakai `this.prisma.product.fields.minStock`.
3. **Menulis Unit Test (pola Arrange–Act–Assert)**
   - Menulis unit test dengan mock `PrismaService` pada `src/products/products.service.spec.ts` (11 test), `src/categories/categories.service.spec.ts` (10 test), `src/products/products.controller.spec.ts` (2 test), dan `src/categories/categories.controller.spec.ts` (2 test).
   - Menulis unit test dengan sebagian dependency nyata pada `src/auth/auth.service.spec.ts` (5 test): `PrismaService` dan `JwtService` di-mock, sementara `bcrypt` tetap asli untuk memverifikasi proses hashing dan `bcrypt.compare()`.
4. **Mengonfigurasi runner Vitest (Coverage & E2E)**
   - Mengatur konfigurasi coverage `v8` pada `vitest.config.ts`.
   - Menambahkan `setupFiles: ['dotenv/config']` pada `vitest.config.e2e.ts` agar `.env` (`DATABASE_URL`, `JWT_SECRET`) dimuat otomatis sebelum E2E test dijalankan.
5. **Menulis E2E Test dengan Supertest**
   - Memperbarui `test/app.e2e-spec.ts` (2 test health check) dan membuat `test/inventaris.e2e-spec.ts` (16 test) yang memasang ulang `ValidationPipe` & `HttpExceptionFilter`, menguji alur penuh proteksi JWT `401` → register (`201`/`409`) → login (`401`/`200`) → CRUD kategori & produk + pagination + filter `lowStock` → `404` setelah dihapus, serta membersihkan data uji di `afterAll` dan menutup koneksi dengan `app.close()`.
6. **Menjalankan pengujian & verifikasi `EXPLAIN ANALYZE`**
   - Menjalankan perintah berikut di folder `inventaris-web/inventaris-be`:
     ```powershell
     npm test
     npm run test:cov
     npm run test:e2e
     ```
   - Menjalankan `EXPLAIN ANALYZE` di PostgreSQL untuk membuktikan index `products_createdAt_idx` dan `products_categoryId_idx` digunakan oleh query planner.

---

### Source Code

#### `inventaris-web/inventaris-be/prisma/schema.prisma` (bagian `model Product`)

```prisma
model Product {
  id          String   @id @default(uuid())
  name        String
  sku         String   @unique
  description String?
  price       Int
  stock       Int      @default(0)
  minStock    Int      @default(5)
  categoryId  String
  category    Category @relation(fields: [categoryId], references: [id], onDelete: Restrict)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  @@index([categoryId])
  @@index([createdAt])
  @@map("products")
}
```

#### `inventaris-web/inventaris-be/prisma/migrations/20261224162824_add_product_indexes/migration.sql`

```sql
-- CreateIndex
CREATE INDEX "products_categoryId_idx" ON "products"("categoryId");

-- CreateIndex
CREATE INDEX "products_createdAt_idx" ON "products"("createdAt");
```

#### `inventaris-web/inventaris-be/src/products/dto/query-product.dto.ts`

```ts
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class QueryProductDto {
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Transform(({ value }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  lowStock?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  take?: number;
}
```

#### `inventaris-web/inventaris-be/src/products/products.service.ts`

```ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { handlePrismaError } from '../common/prisma-error.js';
import { CreateProductDto } from './dto/create-product.dto.js';
import { UpdateProductDto } from './dto/update-product.dto.js';
import { QueryProductDto } from './dto/query-product.dto.js';

export const DEFAULT_TAKE = 20;

@Injectable()
export class ProductsService {
  constructor(private readonly prisma: PrismaService) {}

  findAll(query: QueryProductDto = {}) {
    const where = {
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.search
        ? { name: { contains: query.search, mode: 'insensitive' as const } }
        : {}),
      ...(query.lowStock
        ? { stock: { lte: this.prisma.product.fields.minStock } }
        : {}),
    };

    return this.prisma.product.findMany({
      where: Object.keys(where).length > 0 ? where : undefined,
      include: {
        category: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      skip: query.skip ?? 0,
      take: query.take ?? DEFAULT_TAKE,
      // Opsi select (Modul 12.6.2) bila hanya daftar ringkas yang dibutuhkan:
      // select: { id: true, name: true, sku: true, price: true, stock: true, minStock: true, categoryId: true, category: { select: { id: true, name: true } } },
    });
  }

  async findOne(id: string) {
    const product = await this.prisma.product.findUnique({
      where: { id },
      include: { category: { select: { id: true, name: true } } },
    });
    if (!product) {
      throw new NotFoundException(`Produk dengan id ${id} tidak ditemukan`);
    }
    return product;
  }

  async create(dto: CreateProductDto) {
    try {
      return await this.prisma.product.create({
        data: dto,
        include: { category: { select: { id: true, name: true } } },
      });
    } catch (e) {
      handlePrismaError(e, 'Produk');
    }
  }

  async update(id: string, dto: UpdateProductDto) {
    try {
      return await this.prisma.product.update({
        where: { id },
        data: dto,
        include: { category: { select: { id: true, name: true } } },
      });
    } catch (e) {
      handlePrismaError(e, 'Produk');
    }
  }

  async remove(id: string) {
    try {
      await this.prisma.product.delete({ where: { id } });
    } catch (e) {
      handlePrismaError(e, 'Produk');
    }
  }
}
```

#### `inventaris-web/inventaris-be/src/products/products.service.spec.ts`

```ts
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { DEFAULT_TAKE, ProductsService } from './products.service.js';

function makePrismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError('Prisma error', {
    code,
    clientVersion: '6.19.3',
  });
}

describe('ProductsService', () => {
  let service: ProductsService;
  let prisma: {
    product: {
      findMany: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
      fields: { minStock: string };
    };
  };

  beforeEach(async () => {
    prisma = {
      product: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
        fields: { minStock: 'MIN_STOCK_FIELD_REF' },
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ProductsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<ProductsService>(ProductsService);
  });

  describe('findAll', () => {
    it('memakai pagination default & tanpa filter saat query kosong', async () => {
      prisma.product.findMany.mockResolvedValue([]);

      await service.findAll({});

      expect(prisma.product.findMany).toHaveBeenCalledWith({
        where: undefined,
        include: { category: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'desc' },
        skip: 0,
        take: DEFAULT_TAKE,
      });
    });

    it('meneruskan filter categoryId, search, lowStock ke DB & memakai pagination kustom', async () => {
      prisma.product.findMany.mockResolvedValue([]);

      await service.findAll({
        categoryId: 'cat-1',
        search: 'teh',
        lowStock: true,
        skip: 10,
        take: 5,
      });

      expect(prisma.product.findMany).toHaveBeenCalledWith({
        where: {
          categoryId: 'cat-1',
          name: { contains: 'teh', mode: 'insensitive' },
          stock: { lte: 'MIN_STOCK_FIELD_REF' },
        },
        include: { category: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'desc' },
        skip: 10,
        take: 5,
      });
    });
  });

  describe('findOne', () => {
    it('mengembalikan produk saat ditemukan', async () => {
      const product = { id: 'p-1', name: 'Teh Botol', sku: 'TB-001' };
      prisma.product.findUnique.mockResolvedValue(product);

      await expect(service.findOne('p-1')).resolves.toEqual(product);
    });

    it('melempar NotFoundException saat produk tidak ada', async () => {
      prisma.product.findUnique.mockResolvedValue(null);

      await expect(service.findOne('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('create', () => {
    const dto = {
      name: 'Teh Botol',
      sku: 'TB-001',
      price: 5000,
      stock: 10,
      minStock: 5,
      categoryId: 'cat-1',
    };

    it('membuat produk baru dan mengembalikan hasil dengan kategori', async () => {
      const created = { id: 'p-1', ...dto, category: { id: 'cat-1', name: 'Minuman' } };
      prisma.product.create.mockResolvedValue(created);

      await expect(service.create(dto)).resolves.toEqual(created);
    });

    it('melempar ConflictException saat SKU duplikat (P2002)', async () => {
      prisma.product.create.mockRejectedValue(makePrismaError('P2002'));

      await expect(service.create(dto)).rejects.toThrow(ConflictException);
    });

    it('melempar BadRequestException saat categoryId tidak valid (P2003)', async () => {
      prisma.product.create.mockRejectedValue(makePrismaError('P2003'));

      await expect(service.create(dto)).rejects.toThrow(BadRequestException);
    });
  });

  describe('update', () => {
    it('memperbarui produk yang ada', async () => {
      const updated = { id: 'p-1', stock: 50 };
      prisma.product.update.mockResolvedValue(updated);

      const result = await service.update('p-1', { stock: 50 });

      expect(result).toEqual(updated);
      expect(prisma.product.update).toHaveBeenCalledWith({
        where: { id: 'p-1' },
        data: { stock: 50 },
        include: { category: { select: { id: true, name: true } } },
      });
    });

    it('melempar NotFoundException saat produk tidak ditemukan (P2025)', async () => {
      prisma.product.update.mockRejectedValue(makePrismaError('P2025'));

      await expect(service.update('missing', { stock: 50 })).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('remove', () => {
    it('menghapus produk yang ada', async () => {
      prisma.product.delete.mockResolvedValue({ id: 'p-1' });

      await service.remove('p-1');

      expect(prisma.product.delete).toHaveBeenCalledWith({
        where: { id: 'p-1' },
      });
    });

    it('melempar NotFoundException saat produk tidak ditemukan (P2025)', async () => {
      prisma.product.delete.mockRejectedValue(makePrismaError('P2025'));

      await expect(service.remove('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
```

#### `inventaris-web/inventaris-be/src/categories/categories.service.spec.ts`

```ts
import { ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Prisma } from '@prisma/client';
import { vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { CategoriesService } from './categories.service.js';

function makePrismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError('Prisma error', {
    code,
    clientVersion: '6.19.3',
  });
}

describe('CategoriesService', () => {
  let service: CategoriesService;
  let prisma: {
    category: {
      findMany: ReturnType<typeof vi.fn>;
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
      delete: ReturnType<typeof vi.fn>;
    };
    product: {
      count: ReturnType<typeof vi.fn>;
    };
  };

  beforeEach(async () => {
    prisma = {
      category: {
        findMany: vi.fn(),
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
        delete: vi.fn(),
      },
      product: {
        count: vi.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CategoriesService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<CategoriesService>(CategoriesService);
  });

  it('findAll mengambil semua kategori beserta jumlah produk', async () => {
    const categories = [{ id: 'c-1', name: 'Minuman', _count: { products: 2 } }];
    prisma.category.findMany.mockResolvedValue(categories);

    await expect(service.findAll()).resolves.toEqual(categories);
    expect(prisma.category.findMany).toHaveBeenCalledWith({
      orderBy: { name: 'asc' },
      include: { _count: { select: { products: true } } },
    });
  });

  describe('findOne', () => {
    it('mengembalikan kategori saat ditemukan', async () => {
      const category = { id: 'c-1', name: 'Minuman' };
      prisma.category.findUnique.mockResolvedValue(category);

      await expect(service.findOne('c-1')).resolves.toEqual(category);
    });

    it('melempar NotFoundException saat kategori tidak ada', async () => {
      prisma.category.findUnique.mockResolvedValue(null);

      await expect(service.findOne('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('create', () => {
    it('membuat kategori baru', async () => {
      const created = { id: 'c-1', name: 'Makanan' };
      prisma.category.create.mockResolvedValue(created);

      await expect(service.create({ name: 'Makanan' })).resolves.toEqual(
        created,
      );
    });

    it('melempar ConflictException saat nama kategori duplikat (P2002)', async () => {
      prisma.category.create.mockRejectedValue(makePrismaError('P2002'));

      await expect(service.create({ name: 'Minuman' })).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('update', () => {
    it('memperbarui kategori yang ada', async () => {
      const updated = { id: 'c-1', name: 'Minuman Dingin' };
      prisma.category.update.mockResolvedValue(updated);

      await expect(
        service.update('c-1', { name: 'Minuman Dingin' }),
      ).resolves.toEqual(updated);
    });

    it('melempar NotFoundException saat kategori tidak ditemukan (P2025)', async () => {
      prisma.category.update.mockRejectedValue(makePrismaError('P2025'));

      await expect(
        service.update('missing', { name: 'Baru' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('remove', () => {
    it('melempar ConflictException & tidak memanggil delete jika masih dipakai produk', async () => {
      prisma.product.count.mockResolvedValue(3);

      await expect(service.remove('c-1')).rejects.toThrow(ConflictException);
      expect(prisma.category.delete).not.toHaveBeenCalled();
    });

    it('menghapus kategori jika tidak dipakai produk mana pun', async () => {
      prisma.product.count.mockResolvedValue(0);
      prisma.category.delete.mockResolvedValue({ id: 'c-1' });

      await service.remove('c-1');

      expect(prisma.category.delete).toHaveBeenCalledWith({
        where: { id: 'c-1' },
      });
    });

    it('melempar NotFoundException jika kategori tidak ada saat dihapus (P2025)', async () => {
      prisma.product.count.mockResolvedValue(0);
      prisma.category.delete.mockRejectedValue(makePrismaError('P2025'));

      await expect(service.remove('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
```

#### `inventaris-web/inventaris-be/src/auth/auth.service.spec.ts`

```ts
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as bcrypt from 'bcrypt';
import { vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: {
    user: {
      findUnique: ReturnType<typeof vi.fn>;
      create: ReturnType<typeof vi.fn>;
    };
  };
  let jwtService: { sign: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    prisma = {
      user: {
        findUnique: vi.fn(),
        create: vi.fn(),
      },
    };
    jwtService = {
      sign: vi.fn().mockReturnValue('signed-token'),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: JwtService, useValue: jwtService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
  });

  describe('register', () => {
    it('melempar ConflictException saat email sudah terpakai', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: '1' });

      await expect(
        service.register({ email: 'taken@example.com', password: 'password123' }),
      ).rejects.toThrow(ConflictException);
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('meng-hash password dengan bcrypt asli & mengembalikan token untuk user baru', async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      prisma.user.create.mockImplementation(
        ({ data }: { data: { email: string; passwordHash: string } }) =>
          Promise.resolve({
            id: '1',
            email: data.email,
            passwordHash: data.passwordHash,
          }),
      );

      const result = await service.register({
        email: 'new@example.com',
        password: 'password123',
      });

      const createCall = prisma.user.create.mock.calls[0][0] as {
        data: { email: string; passwordHash: string };
      };
      expect(createCall.data.passwordHash).not.toBe('password123');
      await expect(
        bcrypt.compare('password123', createCall.data.passwordHash),
      ).resolves.toBe(true);
      expect(result).toEqual({
        accessToken: 'signed-token',
        user: { id: '1', email: 'new@example.com' },
      });
    });
  });

  describe('login', () => {
    it('melempar UnauthorizedException saat user tidak ada', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        service.login({ email: 'ghost@example.com', password: 'password123' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('melempar UnauthorizedException saat password salah', async () => {
      const passwordHash = await bcrypt.hash('correct-password', 10);
      prisma.user.findUnique.mockResolvedValue({
        id: '1',
        email: 'a@example.com',
        passwordHash,
      });

      await expect(
        service.login({ email: 'a@example.com', password: 'wrong-password' }),
      ).rejects.toThrow(UnauthorizedException);
    });

    it('mengembalikan token saat kredensial benar', async () => {
      const passwordHash = await bcrypt.hash('correct-password', 10);
      prisma.user.findUnique.mockResolvedValue({
        id: '1',
        email: 'a@example.com',
        passwordHash,
      });

      const result = await service.login({
        email: 'a@example.com',
        password: 'correct-password',
      });

      expect(result).toEqual({
        accessToken: 'signed-token',
        user: { id: '1', email: 'a@example.com' },
      });
    });
  });
});
```

#### `inventaris-web/inventaris-be/vitest.config.e2e.ts`

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    setupFiles: ['dotenv/config'],
    testTimeout: 30_000,
  },
});
```

#### `inventaris-web/inventaris-be/test/inventaris.e2e-spec.ts`

```ts
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

interface AuthBody {
  accessToken: string;
  user: { id: string; email: string };
}

interface EntityBody {
  id: string;
  name: string;
  stock?: number;
}

describe('Auth + Inventaris (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const runId = randomUUID().slice(0, 8);
  const email = `e2e-${runId}@example.com`;
  const password = 'password123';
  const categoryName = `Kategori E2E ${runId}`;
  const productSku = `E2E-${runId.toUpperCase()}`;

  let accessToken = '';
  let createdCategoryId = '';
  let createdProductId = '';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    prisma = moduleFixture.get(PrismaService);
  });

  afterAll(async () => {
    if (createdProductId) {
      await prisma.product.deleteMany({ where: { id: createdProductId } });
    }
    if (createdCategoryId) {
      await prisma.category.deleteMany({ where: { id: createdCategoryId } });
    }
    await prisma.user.deleteMany({ where: { email } });
    await app.close();
  });

  it('GET /products tanpa token -> 401', async () => {
    await request(app.getHttpServer()).get('/products').expect(401);
  });

  it('GET /categories tanpa token -> 401', async () => {
    await request(app.getHttpServer()).get('/categories').expect(401);
  });

  it('POST /ai/parse-product tanpa token -> 401', async () => {
    await request(app.getHttpServer())
      .post('/ai/parse-product')
      .send({ text: 'Teh botol harga 5000' })
      .expect(401);
  });

  it('POST /auth/register -> 201 berisi accessToken', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password })
      .expect(201);

    const body = res.body as AuthBody;
    expect(body.accessToken).toEqual(expect.any(String));
    expect(body.user.email).toBe(email);
  });

  it('POST /auth/register email duplikat -> 409', async () => {
    await request(app.getHttpServer())
      .post('/auth/register')
      .send({ email, password })
      .expect(409);
  });

  it('POST /auth/login password salah -> 401', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password: 'wrong-password' })
      .expect(401);
  });

  it('POST /auth/login kredensial benar -> 200 berisi accessToken', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password })
      .expect(200);

    const body = res.body as AuthBody;
    expect(body.accessToken).toEqual(expect.any(String));
    accessToken = body.accessToken;
  });

  it('POST /categories dengan token -> 201', async () => {
    const res = await request(app.getHttpServer())
      .post('/categories')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: categoryName })
      .expect(201);

    const body = res.body as EntityBody;
    expect(body.id).toEqual(expect.any(String));
    expect(body.name).toBe(categoryName);
    createdCategoryId = body.id;
  });

  it('POST /products body tidak valid -> 400', async () => {
    await request(app.getHttpServer())
      .post('/products')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: '', sku: productSku, price: -100, categoryId: createdCategoryId })
      .expect(400);
  });

  it('POST /products body valid + token -> 201', async () => {
    const res = await request(app.getHttpServer())
      .post('/products')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        name: 'Produk E2E',
        sku: productSku,
        price: 12000,
        stock: 3,
        minStock: 5,
        categoryId: createdCategoryId,
      })
      .expect(201);

    const body = res.body as EntityBody;
    expect(body.id).toEqual(expect.any(String));
    expect(body.name).toBe('Produk E2E');
    createdProductId = body.id;
  });

  it('GET /products dengan token & pagination -> 200 memuat produk yang dibuat', async () => {
    const res = await request(app.getHttpServer())
      .get('/products?skip=0&take=10')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const items = res.body as EntityBody[];
    expect(Array.isArray(items)).toBe(true);
    expect(items.some((p) => p.id === createdProductId)).toBe(true);
  });

  it('GET /products?lowStock=true -> 200 menyaring stok menipis di DB', async () => {
    const res = await request(app.getHttpServer())
      .get(`/products?lowStock=true&categoryId=${createdCategoryId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);

    const items = res.body as EntityBody[];
    expect(items.some((p) => p.id === createdProductId)).toBe(true);
  });

  it('PATCH /products/:id memperbarui stok produk -> 200', async () => {
    const res = await request(app.getHttpServer())
      .patch(`/products/${createdProductId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ stock: 25 })
      .expect(200);

    const body = res.body as EntityBody;
    expect(body.stock).toBe(25);
  });

  it('DELETE /products/:id -> 204', async () => {
    await request(app.getHttpServer())
      .delete(`/products/${createdProductId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(204);
  });

  it('GET /products/:id setelah dihapus -> 404', async () => {
    await request(app.getHttpServer())
      .get(`/products/${createdProductId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(404);

    createdProductId = '';
  });

  it('DELETE /categories/:id -> 204', async () => {
    await request(app.getHttpServer())
      .delete(`/categories/${createdCategoryId}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(204);

    createdCategoryId = '';
  });
});
```

---

### Bukti Output Terminal

#### 1. Unit Test (`npm test`)

```text
> inventaris-be@0.0.1 test
> vitest run

 RUN  v4.1.12 C:/Users/hafiz/Downloads/Inventaris-PPWEB/inventaris-web/inventaris-be

 ✓ src/ai/ai.service.spec.ts (5 tests) 4170ms
     ✓ melempar BadGatewayException saat GEMINI_API_KEY belum diset  3976ms
 ✓ src/products/products.service.spec.ts (11 tests) 4348ms
       ✓ memakai pagination default & tanpa filter saat query kosong  3986ms
 ✓ src/categories/categories.service.spec.ts (10 tests) 4314ms
     ✓ findAll mengambil semua kategori beserta jumlah produk  3884ms
 ✓ src/auth/auth.service.spec.ts (5 tests) 4872ms
       ✓ melempar ConflictException saat email sudah terpakai  3064ms
       ✓ meng-hash password dengan bcrypt asli & mengembalikan token untuk user baru  684ms
       ✓ melempar UnauthorizedException saat password salah  469ms
       ✓ mengembalikan token saat kredensial benar  586ms
 ✓ src/products/products.controller.spec.ts (2 tests) 1633ms
     ✓ should be defined  1584ms
 ✓ src/categories/categories.controller.spec.ts (2 tests) 1859ms
     ✓ should be defined  1817ms

 Test Files  6 passed (6)
      Tests  35 passed (35)
```

#### 2. Code Coverage (`npm run test:cov`)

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

#### 3. E2E Test (`npm run test:e2e`)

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
```

#### 4. Bukti `EXPLAIN ANALYZE` Index PostgreSQL

```text
=== INDEXES ON products ===
products_categoryId_idx: CREATE INDEX "products_categoryId_idx" ON public.products USING btree ("categoryId")
products_createdAt_idx:  CREATE INDEX "products_createdAt_idx" ON public.products USING btree ("createdAt")

=== EXPLAIN ANALYZE ORDER BY createdAt DESC LIMIT 20 ===
Limit  (cost=0.15..2.83 rows=20 width=148)
  ->  Index Scan Backward using "products_createdAt_idx" on products
Execution Time: 0.093 ms

=== EXPLAIN ANALYZE WHERE categoryId + lowStock (stock <= minStock) ===
Limit  (cost=9.52..9.52 rows=1 width=148)
  ->  Sort (Sort Key: "createdAt" DESC)
        ->  Bitmap Heap Scan on products
              Recheck Cond: ("categoryId" = '00000000-0000-0000-0000-000000000000'::text)
              Filter: (stock <= "minStock")
              ->  Bitmap Index Scan on "products_categoryId_idx"
Execution Time: 0.264 ms
```

---

### Screenshot Output

![Screenshot Terminal Testing](./screenshots/modul12-testing.png)
