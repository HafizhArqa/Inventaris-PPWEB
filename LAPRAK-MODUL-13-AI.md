# Laporan Praktikum Modul 13 — Integrasi Layanan Kecerdasan Buatan (AI) Berbasis API

- **Nama** : _(isi nama)_
- **NIM** : _(isi NIM)_
- **Kelas** : _(isi kelas)_
- **Project** : Inventaris Toko (`inventaris-be` + `inventaris-fe`)

---

## 1. Arsitektur & Prinsip Keamanan

Aplikasi mengonsumsi LLM pihak ketiga (**Groq API**) melalui pola **Backend for Frontend (BFF) / Authenticated Proxy**:

```text
Browser (React) --[Authorization: Bearer <JWT>]--> Backend NestJS (POST /ai/parse-product)
                                                          |
                                             [Bearer GROQ_API_KEY (.env)]
                                                          v
                                            Groq Chat Completions API
```

Tiga prinsip utama yang diterapkan:
1. **API Key tetap di server**: `GROQ_API_KEY` hanya disimpan di `.env` backend (tidak di-commit ke Git) dan dibaca melalui `ConfigService`. Frontend tidak pernah mengetahui kunci maupun URL Groq.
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
- `src/ai/ai.service.ts` — pemanggilan Groq API (`response_format: { type: 'json_object' }`, `temperature: 0`) dan validasi ulang output pada `normalize()`.
- `src/ai/ai.controller.ts` — endpoint `POST /ai/parse-product` dengan `@UseGuards(JwtAuthGuard)`.
- `src/ai/ai.module.ts` & `src/app.module.ts` — registrasi `AiModule`.
- `src/ai/ai.service.spec.ts` — unit test `AiService` (5 skenario).

### Frontend (`inventaris-web/inventaris-fe`)
- `src/types.ts` — menambahkan interface `ParsedProduct`.
- `src/api.ts` — menambahkan method `api.parseProduct(text)`.
- `src/AiProductComposer.tsx` — komponen input bahasa natural dengan state loading dan error alert.
- `src/App.tsx` & `src/App.css` — menghubungkan hasil AI ke form `Tambah Produk` (termasuk pencocokan otomatis `categoryName` ke `categoryId`) beserta notifikasi review Human-in-the-Loop.

---

## 3. Cara Mengaktifkan & Menguji dengan API Key Groq

1. Buat API key gratis di https://console.groq.com -> **API Keys** -> **Create API Key**.
2. Isi variabel berikut pada `inventaris-web/inventaris-be/.env` (lokal) dan di tab **Environment** Render (produksi):
   ```env
   GROQ_API_KEY="gsk_xxxxxxxxxxxxxxxxxxxxxxxxx"
   GROQ_MODEL="openai/gpt-oss-120b"
   ```
3. Jalankan pengujian endpoint (contoh lewat `test.http` request `#21` atau `curl`):
   ```powershell
   curl -X POST http://localhost:3001/ai/parse-product `
     -H "Content-Type: application/json" `
     -H "Authorization: Bearer <JWT_TOKEN_LOGIN>" `
     -d '{"text": "Tambahkan Teh Botol Sosro 450ml, SKU TBS-450, harga 6000, stok 24, batas minimum 5, kategori Minuman"}'
   ```

---

## 4. Bukti Pengujian

### 4.1 Unit Test `AiService` & E2E Guard (Terminal)

```text
 ✓ src/ai/ai.service.spec.ts (5 tests) 880ms
   ✓ melempar BadGatewayException saat GROQ_API_KEY belum diset
   ✓ mem-parsing respons JSON valid dari Groq API
   ✓ menerapkan fallback aman bila field dari LLM tidak valid secara semantik
   ✓ melempar BadGatewayException saat Groq API membalas error HTTP
   ✓ melempar BadGatewayException saat konten dari Groq bukan JSON valid

 ✓ test/inventaris.e2e-spec.ts
   ✓ POST /ai/parse-product tanpa token -> 401
```

### 4.2 Bukti Uji End-to-End dengan Groq API (Isi Setelah Menambahkan `GROQ_API_KEY`)

> _(Tempel tangkapan layar form terisi otomatis oleh AI di browser)_
>
> `![Bukti AI Product Composer](./screenshots/modul13-ai-composer.png)`
