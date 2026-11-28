# Sistem Manajemen POKIR DPRD & Overlay Peta Spasial (Fase 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membangun modul Manajemen POKIR DPRD lengkap (CRUD, impor Excel, verifikasi teknis langsung oleh OPD tujuan, alur telaah & keputusan akhir Bapperida, riwayat status) serta mengintegrasikannya sebagai layer overlay & indikator keselarasan lokus prioritas RKPD di Dasbor Satu Data Spasial.

**Architecture:** Menggunakan tabel `pokir_usulan` dan `pokir_riwayat` yang sudah dibuat pada `tahap_28.sql`; memisahkan state machine & perhitungan keselarasan lokus (`server/pokir-logic.js`) dari handler Express (`server/pokir-routes.js`); membangun UI `PokirPage.jsx` yang memakai ulang `PetaInteraktifSumbaBarat.jsx` untuk coordinate picker; serta menghubungkan data POKIR ke `server/spasial-routes.js` dan `SpasialDashboardPage.jsx`.

**Tech Stack:** React 18, Vite 5, Express 5, PostgreSQL (`pg`), TanStack React Query 5, `leaflet`, `xlsx`, `node:test`.

**Spec:** [2026-11-28-dasbor-satu-data-spasial-pokir-design.md](file:///D:/Code/peta-ekonomi/docs/superpowers/specs/2026-11-28-dasbor-satu-data-spasial-pokir-design.md)

## Global Constraints

- Middleware autentikasi mengisi `req.pengguna` (BUKAN `req.user`).
- Seluruh endpoint `/api/pokir/*` wajib terdaftar eksplisit di `tambahAturan` (`server/kebijakan.js`); `/api/pokir` sudah masuk `jalurOperatorDiizinkan`.
- **Keputusan 1A (Verifikasi OPD):** Operator OPD (`BANKDATA`) hanya dapat melihat POKIR dengan `opd_tujuan_id` miliknya dan mengeksekusi `PATCH /api/pokir/:id/verifikasi-opd` saat status sedang `verifikasi_opd` untuk mengisi `catatan_opd`.
- **Kunci Edit:** Setelah status melewati `usulan_masuk`, operator (`BANKDATA` non-Bapperida) dilarang mengubah `pagu_indikatif`, `wilayah_kode`, atau `opd_tujuan_id` (`403`/`409`).
- **Transisi Status:** `usulan_masuk` → `telaah_bapperida` → `verifikasi_opd` → (`diakomodir_rkpd` | `ditunda` | `ditolak`); status `ditunda`, `ditolak`, dan `reopen` (ke `telaah_bapperida`) wajib disertai `catatan`.
- **Portal Publik:** Data POKIR bersifat internal, TIDAK pernah dikirim ke `/api/publik/*`.
- UI mematuhi 20 Aturan Anti-AI-Slop (`tabular-nums` pada pagu/angka/koordinat, tanpa filler badges).

## Review Focus

1. **Otorisasi `verifikasi-opd`:** Operator OPD A tidak boleh memverifikasi POKIR milik OPD B (`403`), dan verifikasi OPD ditolak (`409`) jika status bukan `verifikasi_opd`. (Dipin di Task 1)
2. **Kunci edit pasca-`usulan_masuk`:** `PUT /api/pokir/:id` oleh `BANKDATA` non-Bapperida wajib menolak perubahan `pagu_indikatif`, `wilayah_kode`, atau `opd_tujuan_id` saat status bukan `usulan_masuk`. (Dipin di Task 1)
3. **Catatan wajib & audit trail:** Transisi ke `ditunda`, `ditolak`, atau `reopen` tanpa `catatan` wajib ditolak `400`; setiap perubahan status & verifikasi OPD wajib menulis 1 baris ke `pokir_riwayat`. (Dipin di Task 1)
4. **Keselarasan lokus otomatis:** POKIR pada kecamatan `sangat_prioritas` (di skenario `is_aktif` / `final` terbaru `tahun_rkpd` terkait) bernilai `selaras_tinggi`, `prioritas` → `selaras_sedang`, lainnya/tanpa skenario → `belum_selaras`. (Dipin di Task 1)
5. **Isolasi Portal Publik:** Layer `pokir_dprd` di `PetaInteraktifSumbaBarat.jsx` hanya tampil di `SpasialDashboardPage.jsx` dan tidak pernah bocor ke `PortalPublikLengkap.jsx`. (Dipin di Task 3)

---

### Task 1: Backend POKIR (`server/pokir-logic.js`, `server/pokir-routes.js`, `server/pokir-routes.uji.mjs`, `server/index.js`)

**Files:**
- Create: `server/pokir-logic.js`
- Create: `server/pokir-routes.js`
- Create: `server/pokir-routes.uji.mjs`
- Modify: `server/index.js` (import & mount `daftarkanRutePokir`)

**Interfaces:**
- Produces:
  - `server/pokir-logic.js`: `STATUS_POKIR_VALID`, `validasiPokirPayload(body)`, `validasiTransisiPokir(statusLama, statusBaru, catatan)`, `hitungKeselarasanPokir(kategoriPrioritas)`, `formatKodePokir(tahun, urutan)`
  - `server/pokir-routes.js`: `daftarkanRutePokir(app, pool, queryDB)` mendaftarkan seluruh 8 endpoint Fase 2 sesuai Spec Bagian 5.5 (`GET /api/pokir`, `GET /api/pokir/ringkasan`, `POST /api/pokir`, `PUT /api/pokir/:id`, `POST /api/pokir/impor`, `PATCH /api/pokir/:id/verifikasi-opd`, `PATCH /api/pokir/:id/status`, `DELETE /api/pokir/:id`) beserta `GET /api/pokir/:id/riwayat` (`LOGIN`).

- [ ] **Step 1:** Tulis failing test `server/pokir-routes.uji.mjs` mencakup registrasi rute & level kebijakan akses, validasi state machine, catatan wajib, `verifikasi-opd` 403/409, kunci edit pasca-`usulan_masuk`, filter OPD non-Bapperida pada `GET /api/pokir`, dan perhitungan keselarasan lokus.
- [ ] **Step 2:** Jalankan `node --test server/pokir-routes.uji.mjs` untuk verifikasi gagal.
- [ ] **Step 3:** Implementasikan `server/pokir-logic.js`, `server/pokir-routes.js`, dan mount di `server/index.js`.
- [ ] **Step 4:** Jalankan `node --test server/pokir-routes.uji.mjs` & `node --check server/index.js` hingga seluruh test lulus.

---

### Task 2: Halaman Manajemen POKIR (`PokirExport.js`, `PokirPage.jsx`) & Navigasi (`data.js`, `App.jsx`)

**Files:**
- Create: `src/components/PokirExport.js`
- Create: `src/components/PokirPage.jsx`
- Modify: `src/data.js` (tambah `{ key: "pokir", label: "Manajemen POKIR", icon: "fileText" }` di grup `satudata`)
- Modify: `src/App.jsx` (import `PokirPage`, tambah `"pokir"` di `allowed`, header title, render `<PokirPage />`)

**Interfaces:**
- Consumes: seluruh endpoint `/api/pokir/*`, `PetaInteraktifSumbaBarat.jsx` (untuk mini map picker koordinat).
- Produces: Halaman Manajemen POKIR penuh (KPI ringkasan, filter multi-dimensi, tabel + badge keselarasan lokus, modal tambah/edit + coordinate picker, impor/ekspor Excel, drawer detail + riwayat + aksi verifikasi OPD & keputusan Bapperida).

- [ ] **Step 1:** Buat `src/components/PokirExport.js` (`unduhTemplateExcelPokir`, `parseExcelPokir`, `eksporPokirExcel`).
- [ ] **Step 2:** Buat `src/components/PokirPage.jsx` dengan alur lengkap untuk Bapperida (`REVIEW`/`ADMIN`) dan OPD Tujuan (`BANKDATA`).
- [ ] **Step 3:** Pasang menu `"pokir"` di `src/data.js` dan `src/App.jsx`.
- [ ] **Step 4:** Verifikasi `npm run build` lulus tanpa error.

---

### Task 3: Integrasi Overlay POKIR & Keselarasan Lokus di Dasbor Spasial

**Files:**
- Modify: `server/spasial-routes.js` (tambah dukungan `sumber: 'pokir'` pada `POST /api/spasial/analisis-overlay` + kembalikan daftar titik POKIR berkoordinat bila `sertakan_pokir: true`)
- Modify: `src/components/PetaInteraktifSumbaBarat.jsx` (tambah kategori visual `pokir_dprd` di `KATEGORI_TITIK` & popup detail POKIR)
- Modify: `src/components/SpasialDashboardPage.jsx` (tambah toggle layer **Usulan POKIR DPRD**, opsi indikator `sumber: 'pokir'` di panel bobot, dan daftar usulan POKIR di kecamatan terpilih pada panel kanan)

- [ ] **Step 1:** Perbarui `server/spasial-routes.js` untuk mendukung `sumber: 'pokir'` (`jumlah` atau `pagu`) dan mengembalikan array `pokir_titik` (terfilter OPD untuk non-Bapperida) pada `POST /api/spasial/analisis-overlay`, plus tambah test di `server/spasial-routes.uji.mjs`.
- [ ] **Step 2:** Perbarui `PetaInteraktifSumbaBarat.jsx` dan `SpasialDashboardPage.jsx` untuk menampilkan layer titik POKIR + ringkasan keselarasan POKIR per kecamatan terpilih.
- [ ] **Step 3:** Jalankan seluruh test suite (`node --test server/spasial-scoring.uji.mjs server/spasial-routes.uji.mjs server/pokir-routes.uji.mjs`) dan `npm run build`.
