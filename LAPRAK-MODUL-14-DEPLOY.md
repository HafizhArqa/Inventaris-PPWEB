# Laporan Praktikum Modul 14 — Deployment Aplikasi Web Full-Stack

- **Nama** : _(isi nama)_
- **NIM** : _(isi NIM)_
- **Kelas** : _(isi kelas)_
- **Project** : Inventaris Toko (Neon PostgreSQL + Vercel Backend NestJS + Vercel Frontend React/Vite)

---

## 1. Link Deployment Publik

| Layanan | URL |
|---|---|
| **Frontend (Vercel)** | `https://<nama-fe-kamu>.vercel.app` _(ganti setelah deploy)_ |
| **Backend API (Vercel)** | `https://<nama-be-kamu>.vercel.app` _(ganti setelah deploy)_ |
| **Repository GitHub** | https://github.com/HafizhArqa/Inventaris-PPWEB |

---

## 2. Bukti Screenshot Web Tampil & Verifikasi Produksi

> Simpan screenshot ke folder `screenshots/` lalu pastikan nama file sesuai di bawah ini (atau ubah path-nya):

### 2.1 Halaman Login / Register (Vercel)
![Tampilan Halaman Login Produksi](./screenshots/deploy-login.png)

### 2.2 Halaman Utama Inventaris Toko (CRUD & AI Composer Berjalan)
![Tampilan Halaman Utama Inventaris Produksi](./screenshots/deploy-dashboard.png)

### 2.3 Verifikasi Backend Produksi (`GET /health` -> `200` & `GET /products` tanpa token -> `401`)
```text
# Ganti dengan hasil aktual setelah deploy:
curl -i https://<nama-be-kamu>.vercel.app/health
curl -i https://<nama-be-kamu>.vercel.app/products
```

---

## 3. Penyesuaian Kode untuk Produksi (The Twelve-Factor App)

Seluruh nilai konfigurasi yang sebelumnya hard-coded telah dipindahkan ke environment variable:

| File | Perubahan | Tujuan |
|---|---|---|
| `inventaris-web/inventaris-be/prisma/schema.prisma` & `prisma.config.ts` | Menambahkan `directUrl = env("DIRECT_URL")` dan `binaryTargets = ["native", "rhel-openssl-3.0.x"]` | Koneksi pooled (`-pooler`) untuk Prisma Client saat runtime, koneksi langsung (`DIRECT_URL`) untuk `prisma migrate deploy` di Neon, serta binary Linux untuk runtime Vercel. |
| `inventaris-web/inventaris-be/package.json` | Menambahkan `"postinstall": "prisma generate"` | Memastikan Prisma Client selalu ter-generate otomatis setiap kali deploy di Vercel. |
| `inventaris-web/inventaris-be/src/main.ts` | Membaca `PORT` dan `CORS_ORIGIN` via `ConfigService` | Port mengikuti platform hosting dan origin CORS dapat diarahkan ke domain produksi frontend Vercel. |
| `inventaris-web/inventaris-be/src/app.controller.ts` | Endpoint `GET /` dan `GET /health` | Memudahkan health check dan verifikasi server hidup. |
| `inventaris-web/inventaris-be/.env.example` | Dokumentasi seluruh env var backend | Panduan konfigurasi tanpa membocorkan secret ke Git. |
| `inventaris-web/inventaris-fe/src/api.ts` | Membaca `import.meta.env.VITE_API_URL` (fallback `http://localhost:3001`) | Mengarahkan request frontend ke backend produksi HTTPS saat build di Vercel. |
| `inventaris-web/inventaris-fe/vercel.json` | Rewrite `/(.*)` -> `/index.html` | Mencegah 404 saat membuka/refresh deep link pada SPA. |
| `inventaris-web/inventaris-fe/.env.example` | Dokumentasi `VITE_API_URL` | Panduan environment frontend lokal/produksi. |

### Perbedaan `migrate dev` vs `migrate deploy`
- `npx prisma migrate dev`: dipakai **hanya di lokal** untuk membuat file migrasi baru dari perubahan schema (berisiko mereset DB bila tidak sinkron).
- `npx prisma migrate deploy`: dipakai **di produksi/CI**, hanya menerapkan migrasi yang sudah ada di `prisma/migrations/`, non-interaktif, dan tidak pernah menghapus data. Migrasi produksi sudah dijalankan ke Neon (`dawn-star-56997351` / `neondb`).

### CORS & HTTPS (Mixed Content)
- Vercel otomatis menerbitkan sertifikat TLS (HTTPS) untuk frontend dan backend. `VITE_API_URL` **wajib** memakai `https://` agar tidak diblokir browser sebagai *mixed content*.
- Nilai `CORS_ORIGIN` di project backend Vercel harus sama persis dengan domain frontend Vercel (contoh: `https://inventaris-fe.vercel.app`, **tanpa** `/` di akhir) agar preflight `OPTIONS` lolos.

---

## 4. Ringkasan Langkah Deploy (Neon -> Vercel Backend -> Vercel Frontend)

### Langkah A — Database PostgreSQL di Neon (Selesai)
- Project Neon: `inventaris` (`dawn-star-56997351`), region `aws-ap-southeast-1`, branch `production`.
- Migrasi `20261126051236_init`, `20261203165813_add_user`, dan `20261224162824_add_product_indexes` sudah diterapkan dengan `npx prisma migrate deploy`.

### Langkah B — Deploy Backend NestJS ke Vercel (Project 1)
1. Buka https://vercel.com/new -> **Import** repo `HafizhArqa/Inventaris-PPWEB`.
2. Konfigurasi project:
   - **Project Name**: `inventaris-be` (atau nama bebas)
   - **Root Directory**: klik **Edit** -> pilih `inventaris-web/inventaris-be`
   - **Framework Preset**: `NestJS` (terdeteksi otomatis; biarkan Build/Output default)
3. Tambahkan **Environment Variables** (salin nilai dari `inventaris-web/inventaris-be/.env` tanpa tanda kutip):
   - `DATABASE_URL` = _(pooled connection string Neon, mengandung `-pooler`)_
   - `DIRECT_URL` = _(direct connection string Neon, tanpa `-pooler`)_
   - `JWT_SECRET` = _(string acak 48 byte dari `.env`)_
   - `JWT_EXPIRES_IN` = `1d`
   - `CORS_ORIGIN` = `http://localhost:5173` _(sementara, ubah di Langkah D)_
   - `GEMINI_API_KEY` = _(API key Google AI Studio dari `.env`)_
   - `GEMINI_MODEL` = `gemini-2.5-flash`
4. Klik **Deploy**, lalu catat URL backend (mis. `https://inventaris-be-xxxx.vercel.app`).

### Langkah C — Deploy Frontend React + Vite ke Vercel (Project 2)
1. Buka https://vercel.com/new lagi -> **Import** repo `HafizhArqa/Inventaris-PPWEB`.
2. Konfigurasi project:
   - **Project Name**: `inventaris-fe` (atau nama bebas)
   - **Root Directory**: klik **Edit** -> pilih `inventaris-web/inventaris-fe`
   - **Framework Preset**: `Vite` (otomatis), **Build Command**: `npm run build`, **Output Directory**: `dist`
3. Tambahkan **Environment Variables**:
   - `VITE_API_URL` = `https://<url-backend-vercel-kamu>.vercel.app` _(tanpa `/` di akhir)_
4. Klik **Deploy**, lalu catat URL frontend (mis. `https://inventaris-fe-xxxx.vercel.app`).

### Langkah D — Perbarui `CORS_ORIGIN` di Backend Vercel & Uji End-to-End
1. Buka project **backend** di Vercel -> **Settings** -> **Environment Variables** -> edit `CORS_ORIGIN` menjadi URL frontend Vercel (mis. `https://inventaris-fe-xxxx.vercel.app`, **tanpa** `/` di akhir).
2. Buka tab **Deployments** pada project backend -> klik titik tiga (`...`) pada deployment terbaru -> **Redeploy** agar nilai `CORS_ORIGIN` baru aktif.
3. Buka URL frontend Vercel di browser -> uji **Daftar Akun**, **Tambah Kategori**, **Isi Form dengan AI**, **Tambah/Edit/Hapus Produk**.
4. Simpan screenshot ke folder `screenshots/` (`deploy-login.png`, `deploy-dashboard.png`, `modul13-ai-composer.png`), lengkapi URL di Bagian 1 file ini, lalu push ke GitHub!
