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
