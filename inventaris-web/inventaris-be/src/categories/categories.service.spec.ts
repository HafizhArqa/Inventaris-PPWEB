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
