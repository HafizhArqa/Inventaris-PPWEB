import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ParsedProduct } from './interfaces/parsed-product.interface.js';

const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';

interface GroqChatResponse {
  choices?: { message?: { content?: string } }[];
}

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly apiKey: string | undefined;
  private readonly model: string;

  constructor(private readonly config: ConfigService) {
    this.apiKey = this.config.get<string>('GROQ_API_KEY')?.trim() || undefined;
    this.model =
      this.config.get<string>('GROQ_MODEL')?.trim() || 'openai/gpt-oss-120b';
  }

  async parseProduct(text: string): Promise<ParsedProduct> {
    if (!this.apiKey) {
      throw new BadGatewayException('GROQ_API_KEY belum diset di server');
    }

    const systemPrompt = `Kamu adalah asisten inventaris toko yang mengubah kalimat bebas berbahasa Indonesia menjadi data produk terstruktur.
Balas HANYA dengan JSON valid, tanpa teks lain, dengan bentuk persis:
{"name": string, "sku": string, "description": string atau null, "price": integer >= 0 (Rupiah), "stock": integer >= 0, "minStock": integer >= 0, "categoryName": string atau null}
Aturan:
- Jika SKU tidak disebutkan, buat kode SKU singkat huruf kapital (mis. "TB-450").
- Jika batas stok menipis (minStock) tidak disebutkan, gunakan 5.
- Jika stok tidak disebutkan, gunakan 0.
- Harga harus bilangan bulat Rupiah (contoh: "15rb" -> 15000).`;

    let response: Response;
    try {
      response = await fetch(GROQ_API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: text },
          ],
          response_format: { type: 'json_object' },
          temperature: 0,
        }),
      });
    } catch (err) {
      this.logger.error(
        'Gagal menghubungi Groq API',
        err instanceof Error ? err.stack : String(err),
      );
      throw new BadGatewayException('Gagal menghubungi layanan AI');
    }

    if (!response.ok) {
      this.logger.error(`Groq API merespons status ${response.status}`);
      throw new BadGatewayException(
        'Layanan AI sedang bermasalah, coba lagi nanti',
      );
    }

    const body = (await response.json()) as GroqChatResponse;
    const rawContent = body.choices?.[0]?.message?.content;
    if (!rawContent) {
      throw new BadGatewayException('Layanan AI tidak mengembalikan hasil');
    }

    return this.normalize(rawContent, text);
  }

  /**
   * JSON mode menjamin SINTAKS valid, tetapi bukan SEMANTIK.
   * Setiap field divalidasi ulang secara eksplisit dan memiliki fallback aman.
   */
  private normalize(rawContent: string, fallbackText: string): ParsedProduct {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawContent) as Record<string, unknown>;
    } catch {
      this.logger.warn(`Groq membalas JSON tidak valid: ${rawContent}`);
      throw new BadGatewayException(
        'Layanan AI membalas format yang tidak terduga',
      );
    }

    const name =
      typeof parsed.name === 'string' && parsed.name.trim().length > 0
        ? parsed.name.trim().slice(0, 200)
        : fallbackText.trim().slice(0, 200);

    const sku =
      typeof parsed.sku === 'string' && parsed.sku.trim().length > 0
        ? parsed.sku.trim().toUpperCase().slice(0, 50)
        : this.generateFallbackSku(name);

    const description =
      typeof parsed.description === 'string' &&
      parsed.description.trim().length > 0
        ? parsed.description.trim().slice(0, 2000)
        : undefined;

    const price = this.toNonNegativeInt(parsed.price, 0);
    const stock = this.toNonNegativeInt(parsed.stock, 0);
    const minStock = this.toNonNegativeInt(parsed.minStock, 5);

    const categoryName =
      typeof parsed.categoryName === 'string' &&
      parsed.categoryName.trim().length > 0
        ? parsed.categoryName.trim().slice(0, 100)
        : undefined;

    return {
      name,
      sku,
      description,
      price,
      stock,
      minStock,
      categoryName,
    };
  }

  private toNonNegativeInt(value: unknown, fallback: number): number {
    const num = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(num) || num < 0) {
      return fallback;
    }
    return Math.round(num);
  }

  private generateFallbackSku(name: string): string {
    const letters = name
      .replace(/[^a-zA-Z0-9\s]/g, '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 3)
      .map((w) => w[0])
      .join('')
      .toUpperCase();
    return `${letters || 'PRD'}-001`;
  }
}
