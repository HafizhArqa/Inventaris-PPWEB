# LAPORAN PRAKTIKUM MODUL 13 — INTEGRASI LAYANAN KECERDASAN BUATAN (AI) BERBASIS API

- **Nama** : Hafizh Arqamilandri Wakhyudi
- **NIM** : 10312200044
- **Kelas** : SE-08-02

---

## SOAL

Integrasikan layanan Kecerdasan Buatan (LLM) berbasis REST API (**Google AI Studio / Gemini API**) pada proyek **Inventaris Toko** (`inventaris-be` dan `inventaris-fe`) dengan ketentuan:

1. Menerapkan pola arsitektur **Backend for Frontend (BFF)** sebagai *authenticated proxy* sehingga `GEMINI_API_KEY` hanya disimpan di `.env` backend dan tidak pernah terekspos ke frontend.
2. Membangun modul AI di backend NestJS (`src/ai/`) yang terdiri dari:
   - Interface hasil parsing (`ParsedProduct`).
   - DTO validasi input (`ParseProductDto`).
   - `AiService` untuk memanggil Gemini API (`gemini-2.5-flash`) serta memvalidasi ulang seluruh output LLM melalui method `normalize()`.
   - `AiController` (`POST /ai/parse-product`) yang diproteksi `@UseGuards(JwtAuthGuard)`.
   - `AiModule` yang didaftarkan di `AppModule`.
3. Membangun komponen frontend `AiProductComposer` dan menghubungkannya ke form **Tambah Produk** dengan prinsip **Human-in-the-Loop** (hasil AI mengisi draft form untuk direview pengguna sebelum disimpan).
4. Menguji endpoint AI secara unit test, proteksi guard E2E, dan uji coba parsing kalimat bahasa natural.

---

## JAWABAN

### Langkah-Langkah Pengerjaan

1. **Mengambil API Key & mengatur Environment Variable**
   - Membuat API key gratis di Google AI Studio (`https://aistudio.google.com/apikey`).
   - Menambahkan `GEMINI_API_KEY` dan `GEMINI_MODEL="gemini-2.5-flash"` pada `inventaris-web/inventaris-be/.env` (tidak di-commit karena tercantum di `.gitignore`), serta mendokumentasikan nama variabelnya pada `.env.example`.
2. **Membuat Interface & DTO Validasi Input**
   - Membuat `src/ai/interfaces/parsed-product.interface.ts` untuk mendefinisikan kontrak objek `ParsedProduct` (`name`, `sku`, `description`, `price`, `stock`, `minStock`, `categoryName`).
   - Membuat `src/ai/dto/parse-product.dto.ts` dengan validasi `@IsString()`, `@MinLength(3)`, dan `@MaxLength(500)` sebagai validasi lapis pertama (input pengguna).
3. **Membangun `AiService` (Proxy ke Gemini API + Validasi Ulang Output)**
   - Membuat `src/ai/ai.service.ts` yang membaca `GEMINI_API_KEY` dan `GEMINI_MODEL` melalui `ConfigService`, memanggil endpoint `generateContent` Gemini API dengan header `x-goog-api-key` dan `responseMimeType: 'application/json'`.
   - Menambahkan method `normalize()` sebagai validasi lapis kedua (output LLM non-deterministik): memastikan JSON valid, memangkas panjang string, mengonversi harga/stok menjadi bilangan bulat non-negatif, serta menyediakan fallback SKU dan `minStock = 5` bila field kosong/tidak valid.
4. **Membangun `AiController` (Proteksi JWT) & `AiModule`**
   - Membuat `src/ai/ai.controller.ts` dengan dekorator `@UseGuards(JwtAuthGuard)` dan endpoint `@Post('parse-product')` agar hanya pengguna yang sudah login yang dapat memakai kuota AI.
   - Membuat `src/ai/ai.module.ts` dan mendaftarkannya pada `imports` di `src/app.module.ts`.
5. **Integrasi Frontend React (Prinsip Human-in-the-Loop)**
   - Menambahkan interface `ParsedProduct` di `inventaris-fe/src/types.ts` dan method `api.parseProduct(text)` di `inventaris-fe/src/api.ts`.
   - Membuat komponen `inventaris-fe/src/AiProductComposer.tsx` berisi form textarea bahasa natural, status loading (`Memproses...`), dan error alert.
   - Menghubungkan `<AiProductComposer onParsed={handleAiParsed} />` di `inventaris-fe/src/App.tsx`: hasil AI hanya mengisi state form **Tambah Produk** (sekaligus mencocokkan `categoryName` ke daftar `categories`) disertai notifikasi review agar pengguna mengecek terlebih dahulu sebelum menekan tombol **Tambah Produk**.
6. **Pengujian Backend & Live API**
   - Menulis 5 skenario unit test di `src/ai/ai.service.spec.ts` dan E2E guard test di `test/inventaris.e2e-spec.ts`, lalu menjalankan `npm test`, `npm run lint`, `npm run build`, serta menguji parsing langsung ke Gemini API (`gemini-2.5-flash`).

---

### Source Code

#### `inventaris-web/inventaris-be/src/ai/interfaces/parsed-product.interface.ts`

```ts
export interface ParsedProduct {
  name: string;
  sku: string;
  description?: string;
  price: number;
  stock: number;
  minStock: number;
  categoryName?: string;
}
```

#### `inventaris-web/inventaris-be/src/ai/dto/parse-product.dto.ts`

```ts
import { IsString, MaxLength, MinLength } from 'class-validator';

export class ParseProductDto {
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  text: string;
}
```

#### `inventaris-web/inventaris-be/src/ai/ai.service.ts`

```ts
import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ParsedProduct } from './interfaces/parsed-product.interface.js';

const GEMINI_API_BASE =
  'https://generativelanguage.googleapis.com/v1beta/models';

interface GeminiPart {
  text?: string;
  thought?: boolean;
}

interface GeminiResponse {
  candidates?: { content?: { parts?: GeminiPart[] } }[];
}

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly apiKey: string | undefined;
  private readonly model: string;

  constructor(private readonly config: ConfigService) {
    this.apiKey = this.config.get<string>('GEMINI_API_KEY')?.trim() || undefined;
    this.model =
      this.config.get<string>('GEMINI_MODEL')?.trim() || 'gemini-2.5-flash';
  }

  async parseProduct(text: string): Promise<ParsedProduct> {
    if (!this.apiKey) {
      throw new BadGatewayException('GEMINI_API_KEY belum diset di server');
    }

    const systemPrompt = `Kamu adalah asisten inventaris toko yang mengubah kalimat bebas berbahasa Indonesia menjadi data produk terstruktur.
Balas HANYA dengan JSON valid, tanpa teks lain, dengan bentuk persis:
{"name": string, "sku": string, "description": string atau null, "price": integer >= 0 (Rupiah), "stock": integer >= 0, "minStock": integer >= 0, "categoryName": string atau null}
Aturan:
- Jika SKU tidak disebutkan, buat kode SKU singkat huruf kapital (mis. "TB-450").
- Jika batas stok menipis (minStock) tidak disebutkan, gunakan 5.
- Jika stok tidak disebutkan, gunakan 0.
- Harga harus bilangan bulat Rupiah (contoh: "15rb" -> 15000).`;

    const url = `${GEMINI_API_BASE}/${encodeURIComponent(this.model)}:generateContent`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: [
            {
              role: 'user',
              parts: [{ text }],
            },
          ],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0,
          },
        }),
      });
    } catch (err) {
      this.logger.error(
        'Gagal menghubungi Gemini API',
        err instanceof Error ? err.stack : String(err),
      );
      throw new BadGatewayException('Gagal menghubungi layanan AI');
    }

    if (!response.ok) {
      this.logger.error(`Gemini API merespons status ${response.status}`);
      throw new BadGatewayException(
        'Layanan AI sedang bermasalah, coba lagi nanti',
      );
    }

    const body = (await response.json()) as GeminiResponse;
    const parts = body.candidates?.[0]?.content?.parts ?? [];
    const rawContent = parts.find(
      (part) => typeof part.text === 'string' && !part.thought,
    )?.text;
    if (!rawContent) {
      throw new BadGatewayException('Layanan AI tidak mengembalikan hasil');
    }

    return this.normalize(rawContent, text);
  }

  private normalize(rawContent: string, fallbackText: string): ParsedProduct {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawContent) as Record<string, unknown>;
    } catch {
      this.logger.warn(`Gemini membalas JSON tidak valid: ${rawContent}`);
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
```

#### `inventaris-web/inventaris-be/src/ai/ai.controller.ts`

```ts
import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { AiService } from './ai.service.js';
import { ParseProductDto } from './dto/parse-product.dto.js';

@UseGuards(JwtAuthGuard)
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post('parse-product')
  parseProduct(@Body() dto: ParseProductDto) {
    return this.aiService.parseProduct(dto.text);
  }
}
```

#### `inventaris-web/inventaris-be/src/ai/ai.module.ts`

```ts
import { Module } from '@nestjs/common';
import { AiController } from './ai.controller.js';
import { AiService } from './ai.service.js';

@Module({
  controllers: [AiController],
  providers: [AiService],
})
export class AiModule {}
```

#### `inventaris-web/inventaris-fe/src/AiProductComposer.tsx`

```tsx
import { useState } from "react";
import type { FormEvent } from "react";
import { api } from "./api";
import type { ParsedProduct } from "./types";

interface AiProductComposerProps {
  onParsed: (draft: ParsedProduct) => void;
}

function AiProductComposer({ onParsed }: AiProductComposerProps) {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (text.trim().length < 3) return;

    setLoading(true);
    setError(null);
    try {
      const draft = await api.parseProduct(text.trim());
      onParsed(draft);
      setText("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memproses dengan AI",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="card">
      <h2>Isi Form Produk dengan AI</h2>
      <form className="ai-form" onSubmit={handleSubmit}>
        <label>
          Deskripsi Produk (Bahasa Natural)
          <textarea
            rows={2}
            placeholder="Contoh: Teh Botol Sosro 450ml, SKU TBS-450, harga 6000, stok 24, batas minimum 5, kategori Minuman"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {error && (
          <div className="error" role="alert">
            <span>{error}</span>
          </div>
        )}
        <div className="row">
          <button type="submit" disabled={loading || text.trim().length < 3}>
            {loading ? "Memproses..." : "Buat Draft dengan AI"}
          </button>
        </div>
      </form>
    </section>
  );
}

export default AiProductComposer;
```

#### `inventaris-web/inventaris-fe/src/App.tsx` (integrasi Human-in-the-Loop)

```tsx
  function handleAiParsed(draft: ParsedProduct) {
    const matchedCategory = draft.categoryName
      ? categories.find(
          (c) =>
            c.name.toLowerCase() === draft.categoryName?.trim().toLowerCase(),
        )
      : undefined;

    setEditingId(null);
    setForm({
      name: draft.name,
      sku: draft.sku,
      description: draft.description ?? "",
      price: draft.price,
      stock: draft.stock,
      minStock: draft.minStock,
      categoryId: matchedCategory?.id ?? "",
    });
    setAiNotice(
      matchedCategory
        ? "Draft produk dari AI siap diperiksa. Silakan cek lalu klik Tambah Produk."
        : `Draft produk dari AI siap diperiksa. Pilih kategori${draft.categoryName ? ` (saran AI: "${draft.categoryName}")` : ""} lalu klik Tambah Produk.`,
    );
  }
```

---

### Bukti Output Terminal & Pengujian API

#### 1. Unit Test `AiService` & Proteksi JWT Guard (E2E)

```text
 ✓ src/ai/ai.service.spec.ts (5 tests)
   ✓ melempar BadGatewayException saat GEMINI_API_KEY belum diset
   ✓ mem-parsing respons JSON valid dari Gemini API
   ✓ menerapkan fallback aman bila field dari LLM tidak valid secara semantik
   ✓ melempar BadGatewayException saat Gemini API membalas error HTTP
   ✓ melempar BadGatewayException saat konten dari Gemini bukan JSON valid

 ✓ test/inventaris.e2e-spec.ts
   ✓ POST /ai/parse-product tanpa token -> 401
```

#### 2. Uji Live `AiService.parseProduct()` ke Gemini API (`gemini-2.5-flash`)

Input:
```json
{
  "text": "Tambahkan Teh Botol Sosro 450ml, SKU TBS-450, harga 6000, stok 24, batas minimum 5, kategori Minuman"
}
```

Output JSON aktual:
```json
{
  "name": "Teh Botol Sosro 450ml",
  "sku": "TBS-450",
  "price": 6000,
  "stock": 24,
  "minStock": 5,
  "categoryName": "Minuman"
}
```

---

### Screenshot Output

![Screenshot AI Product Composer](./screenshots/modul13-ai-composer.png)
