import { BadGatewayException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { afterEach, vi } from 'vitest';
import { AiService } from './ai.service.js';

describe('AiService', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function buildService(env: Record<string, string | undefined>) {
    const config = {
      get: vi.fn((key: string) => env[key]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [AiService, { provide: ConfigService, useValue: config }],
    }).compile();

    return module.get<AiService>(AiService);
  }

  it('melempar BadGatewayException saat GEMINI_API_KEY belum diset', async () => {
    const service = await buildService({});

    await expect(
      service.parseProduct('Teh botol harga 5000 stok 20'),
    ).rejects.toThrow(BadGatewayException);
  });

  it('mem-parsing respons JSON valid dari Gemini API', async () => {
    const service = await buildService({
      GEMINI_API_KEY: 'test_gemini_key',
      GEMINI_MODEL: 'gemini-2.5-flash',
    });

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      name: 'Teh Botol Sosro 450ml',
                      sku: 'tbs-450',
                      description: 'Minuman teh melati dalam botol',
                      price: 6000,
                      stock: 24,
                      minStock: 5,
                      categoryName: 'Minuman',
                    }),
                  },
                ],
              },
            },
          ],
        }),
    } as Response);

    const result = await service.parseProduct(
      'Teh Botol Sosro 450ml SKU tbs-450 harga 6000 stok 24 kategori Minuman',
    );

    expect(result).toEqual({
      name: 'Teh Botol Sosro 450ml',
      sku: 'TBS-450',
      description: 'Minuman teh melati dalam botol',
      price: 6000,
      stock: 24,
      minStock: 5,
      categoryName: 'Minuman',
    });
  });

  it('menerapkan fallback aman bila field dari LLM tidak valid secara semantik', async () => {
    const service = await buildService({ GEMINI_API_KEY: 'test_gemini_key' });

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      name: '   ',
                      sku: '',
                      description: null,
                      price: -500,
                      stock: 'bukan-angka',
                      minStock: -2,
                      categoryName: '',
                    }),
                  },
                ],
              },
            },
          ],
        }),
    } as Response);

    const result = await service.parseProduct('Kopi Susu Kaleng');

    expect(result).toEqual({
      name: 'Kopi Susu Kaleng',
      sku: 'KSK-001',
      description: undefined,
      price: 0,
      stock: 0,
      minStock: 5,
      categoryName: undefined,
    });
  });

  it('melempar BadGatewayException saat Gemini API membalas error HTTP', async () => {
    const service = await buildService({ GEMINI_API_KEY: 'test_gemini_key' });

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 500,
    } as Response);

    await expect(service.parseProduct('Air Mineral 600ml')).rejects.toThrow(
      BadGatewayException,
    );
  });

  it('melempar BadGatewayException saat konten dari Gemini bukan JSON valid', async () => {
    const service = await buildService({ GEMINI_API_KEY: 'test_gemini_key' });

    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          candidates: [
            {
              content: {
                parts: [{ text: 'bukan json sama sekali' }],
              },
            },
          ],
        }),
    } as Response);

    await expect(service.parseProduct('Air Mineral 600ml')).rejects.toThrow(
      BadGatewayException,
    );
  });
});
