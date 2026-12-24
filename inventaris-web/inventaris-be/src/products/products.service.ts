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
