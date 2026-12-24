# Laporan Praktikum Modul 14 — Deployment Aplikasi Web Full-Stack

- **Nama** : Hafizh Arqamilandri Wakhyudi
- **NIM** : 103122400044
- **Kelas** : SE-08-02
- **Project** : Inventaris Toko (Neon PostgreSQL + Render NestJS + Vercel React/Vite)

---

## 1. Link Deployment Publik

| Layanan | URL |
|---|---|
| **Frontend (Vercel)** | `https://<nama-project-kamu>.vercel.app` _(ganti setelah deploy)_ |
| **Backend API (Render)** | `https://<nama-backend-kamu>.onrender.com` _(ganti setelah deploy)_ |
| **Repository GitHub** | https://github.com/HafizhArqa/Inventaris-PPWEB |

---

## 2. Bukti Screenshot Web Tampil & Verifikasi Produksi

> Simpan screenshot ke folder `screenshots/` lalu pastikan nama file sesuai di bawah ini (atau ubah path-nya):

### 2.1 Halaman Login / Register (Vercel)
![Tampilan Halaman Login Produksi](./screenshots/deploy-login.png)

### 2.2 Halaman Utama Inventaris Toko (CRUD & AI Composer Berjalan)
![Tampilan Halaman Utama Inventaris Produksi](./screenshots/deploy-dashboard.png)

### 2.3 Verifikasi Backend Render (`GET /health` -> `200` & `GET /products` tanpa token -> `401`)
```text
# Ganti dengan hasil aktual setelah deploy:
curl -i https://<nama-backend-kamu>.onrender.com/health
curl -i https://<nama-backend-kamu>.onrender.com/products
```

---

## 3. Penyesuaian Kode untuk Produksi (The Twelve-Factor App)

Seluruh nilai konfigurasi yang sebelumnya hard-coded telah dipindahkan ke environment variable:

| File | Perubahan | Tujuan |
|---|---|---|
| `inventaris-web/inventaris-be/prisma/schema.prisma` & `prisma.config.ts` | Menambahkan `directUrl = env("DIRECT_URL")` | Koneksi pooled (`-pooler`) untuk Prisma Client saat runtime, koneksi langsung (`DIRECT_URL`) untuk `prisma migrate deploy` di Neon. |
| `inventaris-web/inventaris-be/src/main.ts` | Membaca `PORT` dan `CORS_ORIGIN` via `ConfigService` | Port otomatis mengikuti Render (`process.env.PORT`), dan origin CORS dapat diisi domain produksi Vercel. |
| `inventaris-web/inventaris-be/src/app.controller.ts` | Endpoint `GET /` dan `GET /health` | Memudahkan health check Render dan verifikasi server hidup. |
| `inventaris-web/inventaris-be/.env.example` | Dokumentasi seluruh env var backend | Panduan konfigurasi tanpa membocorkan secret ke Git. |
| `inventaris-web/inventaris-fe/src/api.ts` | Membaca `import.meta.env.VITE_API_URL` (fallback `http://localhost:3001`) | Mengarahkan request frontend ke backend Render HTTPS saat build di Vercel. |
| `inventaris-web/inventaris-fe/vercel.json` | Rewrite `/(.*)` -> `/index.html` | Mencegah 404 saat membuka/refresh deep link pada SPA. |
| `inventaris-web/inventaris-fe/.env.example` | Dokumentasi `VITE_API_URL` | Panduan environment frontend lokal/produksi. |

### Perbedaan `migrate dev` vs `migrate deploy`
- `npx prisma migrate dev`: dipakai **hanya di lokal** untuk membuat file migrasi baru dari perubahan schema (berisiko mereset DB bila tidak sinkron).
- `npx prisma migrate deploy`: dipakai **di produksi/CI** (Render), hanya menerapkan migrasi yang sudah ada di `prisma/migrations/`, non-interaktif, dan tidak pernah menghapus data.

### CORS & HTTPS (Mixed Content)
- Render dan Vercel otomatis menyediakan HTTPS. `VITE_API_URL` **wajib** memakai `https://` agar tidak diblokir browser sebagai *mixed content*.
- Nilai `CORS_ORIGIN` di Render harus sama persis dengan domain Vercel (contoh: `https://inventaris-fe.vercel.app`, **tanpa** `/` di akhir) agar preflight `OPTIONS` lolos.

---

## 4. Panduan Langkah Deploy (Neon -> Render -> Vercel)

### Langkah A — Buat Database PostgreSQL di Neon
1. Masuk ke https://neon.tech (**Sign in with GitHub**) -> **Create Project** (nama mis. `inventaris`, region **Singapore**, PostgreSQL 16).
2. Klik **Connect**, salin dua connection string:
   - **Pooled connection** (ada `-pooler`) -> untuk `DATABASE_URL`
   - **Direct connection** (tanpa `-pooler`) -> untuk `DIRECT_URL`

### Langkah B — Deploy Backend ke Render
1. Buka https://dashboard.render.com -> **New** -> **Web Service** -> pilih repo `HafizhArqa/Inventaris-PPWEB`.
2. Isi konfigurasi berikut (perhatikan **Root Directory** monorepo!):
   - **Name**: `inventaris-be` (atau nama unik lain)
   - **Region**: `Singapore (Southeast Asia)`
   - **Branch**: `main`
   - **Root Directory**: `inventaris-web/inventaris-be`
   - **Runtime**: `Node`
   - **Build Command**: `npm install && npx prisma generate && npm run build && npx prisma migrate deploy`
   - **Start Command**: `npm run start:prod`
   - **Instance Type**: `Free`
3. Pada tab **Environment**, tambahkan Environment Variables berikut (jangan isi `PORT` karena Render menyuntikkannya otomatis):
   - `DATABASE_URL` = _(pooled connection string Neon)_
   - `DIRECT_URL` = _(direct connection string Neon)_
   - `JWT_SECRET` = _(string acak 48 byte, buat dengan `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`)_
   - `JWT_EXPIRES_IN` = `1d`
   - `CORS_ORIGIN` = `http://localhost:5173` _(sementara, ubah di Langkah D)_
   - `GROQ_API_KEY` = _(API key dari https://console.groq.com)_
   - `GROQ_MODEL` = `openai/gpt-oss-120b`
4. Klik **Create Web Service**. Tunggu sampai status **Live**, lalu catat URL backend (mis. `https://inventaris-be-xxxx.onrender.com`).

### Langkah C — Deploy Frontend ke Vercel
1. Buka https://vercel.com/new -> **Import** repo `HafizhArqa/Inventaris-PPWEB`.
2. Isi konfigurasi:
   - **Framework Preset**: `Vite`
   - **Root Directory**: klik **Edit** -> pilih `inventaris-web/inventaris-fe`
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Buka bagian **Environment Variables**, tambahkan:
   - `VITE_API_URL` = `https://<url-backend-render-kamu>.onrender.com` _(tanpa `/` di akhir)_
4. Klik **Deploy**. Catat URL frontend (mis. `https://inventaris-fe-xxxx.vercel.app`).

### Langkah D — Perbarui `CORS_ORIGIN` di Render & Uji End-to-End
1. Kembali ke Render -> service backend -> **Environment** -> ubah `CORS_ORIGIN` menjadi URL Vercel kamu persis tanpa `/` di akhir (mis. `https://inventaris-fe-xxxx.vercel.app`).
2. Klik **Save Changes** (Render akan otomatis redeploy).
3. Buka URL Vercel di browser -> lakukan **Daftar Akun**, **Tambah Kategori**, **Tambah Produk** (manual maupun pakai AI), **Edit**, dan **Hapus**.
4. Ambil screenshot halaman Login & halaman Dashboard Inventaris, simpan ke folder `screenshots/` (`deploy-login.png` dan `deploy-dashboard.png`), lalu perbarui URL di Bagian 1 file ini sebelum push akhir!
