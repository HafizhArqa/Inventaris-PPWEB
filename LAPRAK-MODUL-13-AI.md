# Laporan Praktikum Modul 13 — Integrasi Layanan Kecerdasan Buatan (AI) Berbasis API

- **Nama** : _(isi nama)_
- **NIM** : _(isi NIM)_
- **Kelas** : _(isi kelas)_
- **Project** : Inventaris Toko (`inventaris-be` + `inventaris-fe`)

---

## 1. Arsitektur & Prinsip Keamanan

Aplikasi mengonsumsi LLM pihak ketiga (**Google AI Studio / Gemini API**) melalui pola **Backend for Frontend (BFF) / Authenticated Proxy**:

```text
Browser (React) --[Authorization: Bearer <JWT>]--> Backend NestJS (POST /ai/parse-product)
                                                          |
                                          [x-goog-api-key: GEMINI_API_KEY (.env)]
                                                          v
                                     Google Gemini generateContent API
```

Tiga prinsip utama yang diterapkan:
1. **API Key tetap di server**: `GEMINI_API_KEY` hanya disimpan di `.env` backend (tidak di-commit ke Git) dan dibaca melalui `ConfigService`. Frontend tidak pernah mengetahui kunci maupun URL API Gemini.
2. **Proteksi JWT**: `AiController` dilindungi `@UseGuards(JwtAuthGuard)` agar hanya pengguna yang sudah login yang dapat memanggil endpoint AI.
3. **Validasi 2 Lapis & Human-in-the-Loop**:
   - **Input pengguna** divalidasi dengan `ParseProductDto` (`@IsString()`, `@MinLength(3)`, `@MaxLength(500)`).
   - **Output LLM** tidak langsung dipercaya; method `AiService.normalize()` memvalidasi ulang setiap field (`name`, `sku`, `description`, `price`, `stock`, `minStock`, `categoryName`) dengan fallback aman bila terjadi halusinasi/format tidak valid.
   - **Human-in-the-Loop**: di frontend, hasil AI hanya mengisi draft pada form **Tambah Produk** (tidak langsung menyimpan ke database). Pengguna tetap memeriksa dan menekan tombol **Tambah Produk** secara sadar.

---

## 2. File yang Dibuat / Diubah

### Backend (`inventaris-web/inventaris-be`)
- `src/ai/interfaces/parsed-product.interface.ts` — tipe `ParsedProduct` hasil parsing AI.
- `src/ai/dto/parse-product.dto.ts` — validasi request `POST /ai/parse-product`.
- `src/ai/ai.service.ts` — pemanggilan Gemini API (`responseMimeType: 'application/json'`, `temperature: 0`, header `x-goog-api-key`) dan validasi ulang output pada `normalize()`.
- `src/ai/ai.controller.ts` — endpoint `POST /ai/parse-product` dengan `@UseGuards(JwtAuthGuard)`.
- `src/ai/ai.module.ts` & `src/app.module.ts` — registrasi `AiModule`.
- `src/ai/ai.service.spec.ts` — unit test `AiService` (5 skenario).

### Frontend (`inventaris-web/inventaris-fe`)
- `src/types.ts` — menambahkan interface `ParsedProduct`.
- `src/api.ts` — menambahkan method `api.parseProduct(text)`.
- `src/AiProductComposer.tsx` — komponen input bahasa natural dengan state loading dan error alert.
- `src/App.tsx` & `src/App.css` — menghubungkan hasil AI ke form `Tambah Produk` (termasuk pencocokan otomatis `categoryName` ke `categoryId`) beserta notifikasi review Human-in-the-Loop.

---

## 3. Konfigurasi Environment Variable

Pada `inventaris-web/inventaris-be/.env` (lokal, tidak di-commit) dan tab **Environment** Render (produksi):

```env
GEMINI_API_KEY="api-key-dari-google-ai-studio"
GEMINI_MODEL="gemini-2.5-flash"
```

---

## 4. Bukti Pengujian

### 4.1 Unit Test `AiService` & E2E Guard (Terminal)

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

### 4.2 Bukti Uji Langsung `AiService.parseProduct()` ke Gemini API (`gemini-2.5-flash`)

Input bahasa natural:
```json
{
  "text": "Tambahkan Teh Botol Sosro 450ml, SKU TBS-450, harga 6000, stok 24, batas minimum 5, kategori Minuman"
}
```

Output terstruktur aktual dari Gemini API setelah `normalize()`:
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

### 4.3 Screenshot UI Frontend (Human-in-the-Loop)

> _(Tempel tangkapan layar form terisi otomatis oleh AI di browser)_
>
> `![Bukti AI Product Composer](./screenshots/modul13-ai-composer.png)`
