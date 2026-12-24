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
