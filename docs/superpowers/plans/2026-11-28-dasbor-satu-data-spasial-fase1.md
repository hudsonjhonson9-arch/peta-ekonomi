# Dasbor Satu Data Spasial & Skenario Lokus RKPD (Fase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Membangun Dasbor Satu Data Spasial interaktif (overlay koroplet `bank_dataset` + titik koordinat lintas OPD + mesin skoring & penyimpanan skenario lokus prioritas RKPD + ekspor PDF/Excel + peta tematik baca-saja di Portal Publik) di `D:\Code\peta-ekonomi` sebagai Fase 1 dari Opsi 3.

**Architecture:** Menyiapkan seluruh 5 tabel (`tahap_28.sql`) di PostgreSQL tanpa PostGIS agar skema Fase 1 & Fase 2 (POKIR) langsung final; memisahkan mesin perhitungan skoring murni (`server/spasial-scoring.js`) dari handler Express (`server/spasial-routes.js`); dan membangun komponen peta reusable berbasis `leaflet` dengan auto-fallback poligon offline (`PetaInteraktifSumbaBarat.jsx`) yang dipakai baik oleh Dasbor Spasial internal maupun Portal Publik.

**Tech Stack:** React 18, Vite 5, Express 5, PostgreSQL (`pg`), TanStack React Query 5, `leaflet`, `xlsx`, `jspdf`, `node:test`.

**Spec:** [2026-11-28-dasbor-satu-data-spasial-pokir-design.md](file:///D:/Code/peta-ekonomi/docs/superpowers/specs/2026-11-28-dasbor-satu-data-spasial-pokir-design.md)

## Global Constraints

- Tanpa PostGIS: koordinat disimpan sebagai `DOUBLE PRECISION` (`lat`, `lng`) dan batas wilayah mengacu `wilayah_kode` standar Kemendagri (`53.12.xx` untuk kecamatan, siap `53.12.xx.xxxx` untuk desa/kelurahan).
- Tidak menduplikasi angka `bank_dataset_row` ke tabel spasial baru; koroplet menarik data langsung dari `bank_dataset_row`.
- Semua endpoint baru wajib terdaftar eksplisit dengan full-anchor regex di `server/kebijakan.js`; `/api/spasial` dan `/api/pokir` masuk `jalurOperatorDiizinkan`.
- Mutasi `spasial_titik` oleh `BANKDATA` wajib dicek dengan `opdMilik(req.user, opdId)`.
- OPD non-Bapperida hanya melihat skenario `rkpd_skenario_lokus` berstatus `final` (baca-saja); `draft` & seluruh mutasi skenario hanya `REVIEW`/`ADMIN`.
- Endpoint `/api/publik/spasial/*` hanya menampilkan dataset `klasifikasi = 'terbuka' AND status = 'disetujui'` serta titik `klasifikasi = 'terbuka'`, tanpa skoring komposit dan tanpa data POKIR.
- `SumbaBaratMap.jsx` eksisting tetap dipertahankan untuk `MasterSatuData.jsx` dan `SpmPage.jsx`.
- UI mematuhi 20 Aturan Anti-AI-Slop (`tabular-nums`, tanpa filler badges, peta mendominasi layar, skeleton loading, kontras WCAG AA).

## Review Focus

1. **Multi-periode & persentase di `bank_dataset_row`:** Menjumlahkan (`sum`) data persentase stunting lintas triwulan akan merusak ranking prioritas — `agregasiNilaiWilayah` wajib menerapkan default `avg` untuk satuan `%`/rasio/indeks, `latest` jika dipilih, dan `sum` hanya untuk jumlah absolut. (Dipin di Task 2)
2. **Wilayah tanpa data pada salah satu indikator:** Jika 1 dari 6 kecamatan tidak punya nilai untuk indikator B (bobot 35%), bobot indikator lain harus direnormalisasi agar kecamatan tersebut tidak otomatis mendapat skor 0 palsu; jika semua wilayah bernilai sama ($x_{\max} = x_{\min}$), skor indikator = `50`. (Dipin di Task 2)
3. **Pembekuan skenario `final` & tunggalnya `is_aktif`:** Mengubah `indikator_config` atau `catatan_desk` pada skenario `final` wajib ditolak `409 Conflict` sebelum dikembalikan ke `draft`; menandai skenario baru sebagai `is_aktif = TRUE` wajib mematikan `is_aktif` skenario lain pada `tahun_rkpd` yang sama. (Dipin di Task 3)
4. **Kebocoran data internal ke OPD non-Bapperida & Portal Publik:** OPD non-Bapperida yang memanggil `GET /api/spasial/skenario/:id` untuk skenario `draft` wajib mendapat `403`/`404`; `/api/publik/spasial/overlay` wajib menolak dataset `terbatas`/`tertutup` atau `draft`. (Dipin di Task 3)
5. **Ruang rapat tanpa internet (tile OSM/Satelit gagal muat):** Kegagalan jaringan pada tile layer `leaflet` tidak boleh menghasilkan layar putih atau exception; komponen peta wajib fallback mulus ke mode kanvas poligon `5312.min.geojson` offline. (Dipin di Task 4)

---

## File Structure

- **Create:** `server/migrations/tahap_28.sql` — DDL idempoten untuk 5 tabel (`spasial_titik`, `rkpd_skenario_lokus`, `rkpd_skenario_catatan`, `pokir_usulan`, `pokir_riwayat`) + index & partial unique index `is_aktif`.
- **Create:** `server/spasial-scoring.js` — Fungsi murni normalisasi kode wilayah, agregasi multi-periode/sub-wilayah, normalisasi min-max, perhitungan skor komposit, kategori prioritas, dan validasi payload titik/skenario.
- **Create:** `server/spasial-scoring.uji.mjs` — Unit test untuk seluruh aturan skoring & edge cases.
- **Create:** `server/spasial-routes.js` — Handler Express untuk `/api/spasial/*` dan `/api/publik/spasial/*` + registrasi aturan `kebijakan.js`.
- **Create:** `server/spasial-routes.uji.mjs` — Unit/route test untuk kontrak endpoint, hak akses, freeze `final`, dan isolasi publik/OPD.
- **Modify:** `server/kebijakan.js` — Tambah `/api/spasial` dan `/api/pokir` pada `jalurOperatorDiizinkan`.
- **Modify:** `server/index.js` — Daftarkan migrasi `tahap_28` dan mount `daftarkanRuteSpasial(app, pool, queryDB)`.
- **Modify:** `package.json` — Tambah dependency `leaflet`.
- **Create:** `src/components/PetaInteraktifSumbaBarat.jsx` — Komponen peta Leaflet reusable (OSM, Satelit, Offline fallback, koroplet GeoJSON modular, marker titik kategori, map-click coordinate picker).
- **Create:** `src/components/SpasialExport.js` — Helper ekspor ringkasan lokus prioritas RKPD ke PDF (`jspdf`) dan Excel (`xlsx`) serta parser impor Excel titik spasial.
- **Create:** `src/components/SpasialDashboardPage.jsx` — Halaman utama Dasbor Satu Data Spasial (3-kolom + Mode Rapat Fullscreen, overlay Bank Data, slider bobot, CRUD/impor titik, simpan skenario & catatan desk).
- **Modify:** `src/data.js` & `src/App.jsx` — Tambah menu `spasial` di grup **Satu Data** (untuk Bapperida dan OPD non-Bapperida) dan render `SpasialDashboardPage`.
- **Modify:** `src/components/PortalPublikLengkap.jsx` — Pasang peta tematik interaktif baca-saja pada bagian `"peta"`.

---

### Task 1: Migrasi Database `tahap_28.sql` & Pendaftaran di `server/index.js`

**Files:**
- Create: `server/migrations/tahap_28.sql`
- Modify: `server/index.js:590-596`

**Interfaces:**
- Produces: 5 tabel PostgreSQL (`spasial_titik`, `rkpd_skenario_lokus`, `rkpd_skenario_catatan`, `pokir_usulan`, `pokir_riwayat`) dengan constraint & index sesuai Spec Bagian 5.2.

- [ ] **Step 1: Buat `server/migrations/tahap_28.sql`**

Buat DDL idempoten (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `CREATE UNIQUE INDEX IF NOT EXISTS`) untuk kelima tabel sesuai Spec Bagian 5.2, termasuk:
- `uq_rkpd_skenario_aktif_per_tahun ON rkpd_skenario_lokus (tahun_rkpd) WHERE is_aktif = TRUE`
- `UNIQUE (skenario_id, wilayah_kode)` pada `rkpd_skenario_catatan`
- `CHECK` constraint persis seperti di Spec untuk `kategori`, `status_kondisi`, `klasifikasi`, `level_wilayah`, `status`, dan `kategori_prioritas`.

- [ ] **Step 2: Daftarkan migrasi `tahap_28` di `server/index.js`**

Tambahkan `.then(() => jalankanMigration('tahap_28', ['spasial_titik', 'rkpd_skenario_lokus', 'rkpd_skenario_catatan', 'pokir_usulan', 'pokir_riwayat'], true))` tepat setelah `tahap_27` di `server/index.js`.

- [ ] **Step 3: Verifikasi sintaks migrasi & boot server**

Run: `node -e "import('fs').then(fs => { const s = fs.readFileSync('server/migrations/tahap_28.sql','utf8'); console.log('Tables:', (s.match(/CREATE TABLE IF NOT EXISTS/g)||[]).length); })"`
Expected: `Tables: 5`

- [ ] **Step 4: Commit**

```bash
git add server/migrations/tahap_28.sql server/index.js
git commit -m "feat(db): tambah migrasi tahap_28 untuk spasial, skenario RKPD, dan POKIR"
```

---

### Task 2: Mesin Skoring Komposit & Normalisasi Wilayah (`server/spasial-scoring.js`)

**Files:**
- Create: `server/spasial-scoring.js`
- Test: `server/spasial-scoring.uji.mjs`

**Interfaces:**
- Produces:
  - `DAFTAR_KECAMATAN_5312`: array 6 kecamatan `{ kode, nama }` Sumba Barat (`53.12.04`, `53.12.10`, `53.12.11`, `53.12.12`, `53.12.15`, `53.12.18`)
  - `normalisasiKodeWilayah(kodeRaw, namaRaw, level = 'kecamatan') -> string | null`
  - `defaultAgregasiUntukSatuan(satuan) -> 'avg' | 'sum'`
  - `agregasiNilaiWilayah(rows, { fieldKey, agregasi, periode, level }) -> Record<string, number>`
  - `kategoriPrioritasDariSkor(skor) -> 'sangat_prioritas' | 'prioritas' | 'sedang' | 'rendah'`
  - `hitungSkorKomposit(wilayahList, indikatorValues, indikatorConfig) -> Array<{ wilayah_kode, nama_wilayah, skor_komposit, peringkat, kategori_prioritas, rincian }>`
  - `validasiTitikPayload(body) -> { ok: boolean, data?, error? }`

- [ ] **Step 1: Tulis failing test di `server/spasial-scoring.uji.mjs`**

```javascript
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAFTAR_KECAMATAN_5312,
  normalisasiKodeWilayah,
  defaultAgregasiUntukSatuan,
  agregasiNilaiWilayah,
  hitungSkorKomposit,
  validasiTitikPayload,
} from './spasial-scoring.js';

test('normalisasiKodeWilayah memetakan kode lama, 10-digit desa, dan nama ke kode kecamatan 53.12.xx', () => {
  assert.equal(normalisasiKodeWilayah('53.12.15.1001', '', 'kecamatan'), '53.12.15');
  assert.equal(normalisasiKodeWilayah('53.12.01', '', 'kecamatan'), '53.12.15');
  assert.equal(normalisasiKodeWilayah('', 'Tana Righu', 'kecamatan'), '53.12.04');
  assert.equal(normalisasiKodeWilayah('53.12.15.1001', '', 'desa'), '53.12.15.1001');
});

test('agregasiNilaiWilayah mencegah penjumlahan persen lintas triwulan (Review Focus #1)', () => {
  assert.equal(defaultAgregasiUntukSatuan('%'), 'avg');
  assert.equal(defaultAgregasiUntukSatuan('Persen'), 'avg');
  assert.equal(defaultAgregasiUntukSatuan('Jiwa'), 'sum');

  const rows = [
    { wilayah_kode: '53.12.12', periode: 'TW1', data: { stunting: '20' } },
    { wilayah_kode: '53.12.12', periode: 'TW2', data: { stunting: '30' } },
  ];
  assert.equal(agregasiNilaiWilayah(rows, { fieldKey: 'stunting', agregasi: 'avg', level: 'kecamatan' })['53.12.12'], 25);
  assert.equal(agregasiNilaiWilayah(rows, { fieldKey: 'stunting', agregasi: 'latest', level: 'kecamatan' })['53.12.12'], 30);
  assert.equal(agregasiNilaiWilayah(rows, { fieldKey: 'stunting', agregasi: 'sum', level: 'kecamatan' })['53.12.12'], 50);
});

test('hitungSkorKomposit menangani arah terbalik, nilai sama=50, dan renormalisasi data kosong (Review Focus #2)', () => {
  const wilayah = [
    { kode: '53.12.12', nama: 'Lamboya' },
    { kode: '53.12.15', nama: 'Kota Waikabubak' },
    { kode: '53.12.04', nama: 'Tana Righu' },
  ];
  const cfg = [
    { id: 'kemiskinan', label: 'Kemiskinan', arah: 'tinggi_prioritas', bobot: 60 },
    { id: 'air_bersih', label: 'Air Bersih', arah: 'rendah_prioritas', bobot: 40 },
    { id: 'seragam', label: 'Seragam', arah: 'tinggi_prioritas', bobot: 0 },
  ];
  const vals = {
    kemiskinan: { '53.12.12': 30, '53.12.15': 10, '53.12.04': 20 },
    air_bersih: { '53.12.12': 40, '53.12.15': 90 }, // 53.12.04 null -> renormalisasi
    seragam: { '53.12.12': 10, '53.12.15': 10, '53.12.04': 10 },
  };
  const hasil = hitungSkorKomposit(wilayah, vals, cfg);
  assert.equal(hasil[0].wilayah_kode, '53.12.12');
  assert.equal(hasil[0].skor_komposit, 100);
  assert.equal(hasil[0].kategori_prioritas, 'sangat_prioritas');
  assert.equal(hasil[0].peringkat, 1);
  // Tana Righu hanya punya kemiskinan=20 (skor 50), bobot direnormalisasi -> skor 50 (prioritas)
  const tr = hasil.find(h => h.wilayah_kode === '53.12.04');
  assert.equal(tr.skor_komposit, 50);
  assert.equal(tr.kategori_prioritas, 'prioritas');
  assert.equal(tr.rincian.find(r => r.id === 'seragam').skor, 50);
});

test('validasiTitikPayload menolak koordinat di luar batas Sumba/Indonesia dan kategori tidak sah', () => {
  assert.equal(validasiTitikPayload({ nama: 'Jalan A', kategori: 'invalid', wilayah_kode: '53.12.12', lat: -9.6, lng: 119.4, tahun: 2026 }).ok, false);
  assert.equal(validasiTitikPayload({ nama: 'Jalan A', kategori: 'infrastruktur_pupr', wilayah_kode: '53.12.12', lat: 999, lng: 119.4, tahun: 2026 }).ok, false);
  assert.equal(validasiTitikPayload({ nama: 'Jalan A', kategori: 'infrastruktur_pupr', wilayah_kode: '53.12.12', lat: -9.63, lng: 119.41, tahun: 2026 }).ok, true);
});
```

- [ ] **Step 2: Jalankan test untuk verifikasi gagal**

Run: `node --test server/spasial-scoring.uji.mjs`
Expected: FAIL (`ERR_MODULE_NOT_FOUND` untuk `./spasial-scoring.js`)

- [ ] **Step 3: Implementasi `server/spasial-scoring.js`**

Implementasikan seluruh fungsi yang diekspor sesuai kontrak di atas dan rumus pada Spec Bagian 5.3. Parsing angka menerima format koma desimal Indonesia (mis. `"24,5"` → `24.5`) dan mengabaikan nilai non-numerik/`NaN`.

- [ ] **Step 4: Jalankan test untuk verifikasi lulus**

Run: `node --test server/spasial-scoring.uji.mjs`
Expected: PASS (semua 4 test lulus)

- [ ] **Step 5: Commit**

```bash
git add server/spasial-scoring.js server/spasial-scoring.uji.mjs
git commit -m "feat(spasial): tambah mesin skoring komposit dan normalisasi wilayah"
```

---

### Task 3: Backend REST API Spasial (`server/spasial-routes.js`) & Kebijakan Akses

**Files:**
- Create: `server/spasial-routes.js`
- Modify: `server/kebijakan.js:185-198`
- Modify: `server/index.js` (import & mount `daftarkanRuteSpasial`)
- Test: `server/spasial-routes.uji.mjs`

**Interfaces:**
- Consumes: `server/spasial-scoring.js`, `opdMilik` & `isOpdBapperida` dari `server/bank-dataset.js`, `tambahAturan`, `aturan`, `PUBLIK`, `LOGIN`, `BANKDATA`, `REVIEW`, `ADMIN` dari `server/kebijakan.js`.
- Produces: `daftarkanRuteSpasial(app, pool, queryDB)` dengan seluruh 15 endpoint Fase 1 pada Spec Bagian 5.5.

- [ ] **Step 1: Tulis failing test di `server/spasial-routes.uji.mjs`**

Test mencakup:
1. Seluruh 15 endpoint Fase 1 terdaftar di Express app dan `kebutuhan(method, path)` mengembalikan level akses yang tepat (`PUBLIK`, `LOGIN`, `BANKDATA`, `REVIEW`, `ADMIN`).
2. `jalurOperatorDiizinkan('/api/spasial/titik')` dan `jalurOperatorDiizinkan('/api/pokir')` bernilai `true`.
3. OPD non-Bapperida mendapat `403` saat mencoba edit/hapus `spasial_titik` milik OPD lain (`opdMilik` guard).
4. OPD non-Bapperida yang memanggil `GET /api/spasial/skenario/:id` pada skenario `draft` ditolak `403` (Review Focus #4).
5. `PUT /api/spasial/skenario/:id/catatan` pada skenario berstatus `final` ditolak `409` (Review Focus #3).
6. `GET /api/publik/spasial/overlay` menolak dataset `klasifikasi !== 'terbuka'` atau `status !== 'disetujui'` dengan `404` (Review Focus #4).

- [ ] **Step 2: Jalankan test untuk verifikasi gagal**

Run: `node --test server/spasial-routes.uji.mjs`
Expected: FAIL (`ERR_MODULE_NOT_FOUND` untuk `./spasial-routes.js`)

- [ ] **Step 3: Perbarui `server/kebijakan.js`, buat `server/spasial-routes.js`, dan mount di `server/index.js`**

- Di `server/kebijakan.js`: tambahkan `if (p === '/api/spasial' || p.startsWith('/api/spasial/')) return true;` dan `if (p === '/api/pokir' || p.startsWith('/api/pokir/')) return true;` pada `jalurOperatorDiizinkan`.
- Di `server/spasial-routes.js`: daftarkan aturan rute via `tambahAturan([...])` saat module di-import; implementasikan seluruh 15 handler:
  - `GET /api/spasial/katalog-indikator`: query `bank_dataset` + `bank_dataset_field` numerik (`angka`/`desimal`) yang memiliki `bank_dataset_row` ber-`wilayah_kode`, default `status = 'disetujui'` (parameter `?sertakan_draft=1` khusus `isOpdBapperida`), tidak menyertakan `tertutup` milik OPD lain.
  - `POST /api/spasial/analisis-overlay`: ambil nilai dataset/titik sesuai `indikator_config`, panggil `hitungSkorKomposit`, kembalikan `{ wilayah, titik, ringkasan }`.
  - CRUD + `POST /api/spasial/titik/impor` (bulk insert dalam transaksi dengan validasi `validasiTitikPayload` dan `opdMilik`).
  - CRUD skenario + `PUT /api/spasial/skenario/:id/catatan`: saat `is_aktif: true`, jalankan `UPDATE rkpd_skenario_lokus SET is_aktif = FALSE WHERE tahun_rkpd = $1 AND id <> $2` dalam transaksi; blokir edit `indikator_config`/`catatan` bila `status === 'final'` (`409`) kecuali request mengubah `status` ke `'draft'`.
  - `GET /api/publik/spasial/katalog` & `GET /api/publik/spasial/overlay`: filter ketat `klasifikasi = 'terbuka' AND status = 'disetujui'` + titik `klasifikasi = 'terbuka'`.
- Di `server/index.js`: import dan panggil `daftarkanRuteSpasial(app, pool, queryDB)`.

- [ ] **Step 4: Jalankan test untuk verifikasi lulus**

Run: `node --test server/spasial-routes.uji.mjs server/spasial-scoring.uji.mjs`
Expected: PASS (seluruh test lulus)

- [ ] **Step 5: Commit**

```bash
git add server/kebijakan.js server/spasial-routes.js server/spasial-routes.uji.mjs server/index.js
git commit -m "feat(api): tambah endpoint spasial, skenario RKPD, dan peta publik"
```

---

### Task 4: Instalasi `leaflet` & Komponen Peta Interaktif Reusable (`PetaInteraktifSumbaBarat.jsx`)

**Files:**
- Modify: `package.json`
- Create: `src/components/PetaInteraktifSumbaBarat.jsx`

**Interfaces:**
- Produces: `<PetaInteraktifSumbaBarat levelWilayah, basemap, onBasemapChange, wilayahData, titikList, selectedKode, onSelectWilayah, onSelectTitik, pickMode, onPickCoordinate, mode, height, readOnly />`
  - `mode`: `'komposit' | 'indikator'` (skala warna tunggal terukur untuk koroplet)
  - `basemap`: `'osm' | 'satelit' | 'offline'` (otomatis jatuh ke `'offline'` saat event `tileerror` berulang atau `navigator.onLine === false`, Review Focus #5)
  - Memuat `/geojson/5312.min.geojson` (dan siap `/geojson/5312-desa.min.geojson` saat `levelWilayah === 'desa'`).

- [ ] **Step 1: Pasang dependency `leaflet`**

Run: `npm install leaflet`
Expected: `leaflet` tercatat di `package.json` tanpa error.

- [ ] **Step 2: Buat `src/components/PetaInteraktifSumbaBarat.jsx`**

Implementasikan komponen React yang membungkus instance `L.map` (import `leaflet/dist/leaflet.css` dan `L` dari `leaflet`):
- Layer kontrol basemap (`osm`, `satelit`, `offline`) dengan deteksi `tileerror` yang otomatis mengaktifkan latar kanvas bersih + pesan ringan *"Mode Peta Offline Aktif"* tanpa menghapus poligon GeoJSON & marker titik.
- Layer GeoJSON poligon Sumba Barat dengan pewarnaan koroplet sesuai skor/nilai, highlight hover & `selectedKode`, label nama kecamatan di centroid/anchor, serta tooltip angka `tabular-nums`.
- Layer `L.circleMarker` berwarna konsisten per kategori (`infrastruktur_pupr`, `stunting_dinkes`, `kemiskinan_p3ke`, `fasilitas_umum`, `ekonomi_sda`, `lainnya`) dengan popup detail kondisi, OPD, nilai kuantitatif, dan koordinat.
- Mode `pickMode`: klik pada peta mengembalikan `{ lat, lng }` ke form tambah/edit titik.

- [ ] **Step 3: Verifikasi build Vite terhadap komponen peta**

Run: `npm run build`
Expected: Build sukses tanpa error resolusi CSS/JS Leaflet.

- [ ] **Step 4: Commit**

```bash
git add package.json package-lock.json src/components/PetaInteraktifSumbaBarat.jsx
git commit -m "feat(ui): tambah komponen PetaInteraktifSumbaBarat berbasis Leaflet + fallback offline"
```

---

### Task 5: Halaman Dasbor Satu Data Spasial (`SpasialDashboardPage.jsx`), Ekspor PDF/Excel & Navigasi

**Files:**
- Create: `src/components/SpasialExport.js`
- Create: `src/components/SpasialDashboardPage.jsx`
- Modify: `src/data.js` (tambah item menu `spasial` di `NAV_GROUPS` grup `satudata` & blok non-Bapperida)
- Modify: `src/App.jsx` (import, `allowed` pages, judul header, render `<SpasialDashboardPage />`)

**Interfaces:**
- Consumes: `PetaInteraktifSumbaBarat.jsx`, seluruh endpoint `/api/spasial/*` dari Task 3.
- Produces:
  - `eksporSkenarioPdf({ skenario, wilayah, indikatorConfig })` & `eksporSkenarioExcel({ skenario, wilayah, titik })` & `parseExcelTitik(file) -> Promise<Array>` di `SpasialExport.js`
  - Menu navigasi `spasial` (`Peta Spasial & Lokus RKPD`) yang bisa diakses Bapperida & OPD non-Bapperida.

- [ ] **Step 1: Buat `src/components/SpasialExport.js`**

Implementasikan:
- `eksporSkenarioPdf`: menggunakan `jspdf` menghasilkan ringkasan Berita Acara Lokus Prioritas RKPD (judul skenario, tahun, tabel bobot indikator, tabel peringkat 6 kecamatan dengan skor, kategori, catatan desk & rekomendasi OPD).
- `eksporSkenarioExcel`: menggunakan `xlsx` menghasilkan workbook 3 sheet (`Peringkat Lokus`, `Bobot Indikator`, `Titik Spasial`).
- `unduhTemplateExcelTitik` & `parseExcelTitik`: template & parser impor massal titik koordinat (`nama, kategori, sub_kategori, wilayah_kode, lat, lng, tahun, status_kondisi, nilai_kuantitatif, satuan, klasifikasi, deskripsi`).

- [ ] **Step 2: Buat `src/components/SpasialDashboardPage.jsx`**

Implementasikan tata letak 3-kolom sesuai Spec Bagian 5.6 + kepatuhan 20 Aturan Anti-AI-Slop:
- **Header Ringkas:** Judul spesifik, pemilih Tahun, pemilih Level Wilayah (`Kecamatan`, opsi `Desa/Kelurahan` ditandai *Menunggu GeoJSON Desa*), dropdown Skenario Tersimpan, dan tombol **Mode Rapat (Fullscreen)**.
- **Panel Kiri (Layer & Bobot):**
  - Pilih & tambah layer koroplet dari `/api/spasial/katalog-indikator` (dataset `bank_dataset` + agregasi `avg`/`sum`/`latest` + arah prioritas + slider bobot `0–100`).
  - Toggle layer titik per kategori (`infrastruktur_pupr`, `stunting_dinkes`, `kemiskinan_p3ke`, `fasilitas_umum`, `ekonomi_sda`, `lainnya`) + tombol **Tambah Titik** (modal dengan klik-peta `pickMode`) dan **Impor Excel**.
- **Kanvas Tengah (~65–70% lebar):** `<PetaInteraktifSumbaBarat />` dengan legenda skor komposit & pengalih basemap (`OSM | Satelit | Offline`).
- **Panel Kanan (Peringkat Lokus & Desk Renja):**
  - Daftar peringkat kecamatan dengan `tabular-nums` dan indikator kategori prioritas.
  - Saat kecamatan diklik: tampilkan rincian nilai mentah lintas OPD, daftar titik di kecamatan tsb, serta form **Catatan Desk Renja & Rekomendasi OPD** (aktif bagi `REVIEW`/`ADMIN` saat skenario `draft`; baca-saja bagi OPD atau saat `final`).
  - Aksi: **Simpan Skenario** (termasuk status `draft`/`final` & centang `Jadikan Skenario Aktif Tahun Ini`), **Ekspor PDF**, **Ekspor Excel**.

- [ ] **Step 3: Daftarkan menu `spasial` di `src/data.js` dan `src/App.jsx`**

- Di `src/data.js`: tambahkan `{ key: "spasial", label: "Peta Spasial & Lokus", icon: "world" }` pada grup `satudata` (baik di `NAV_GROUPS` maupun pada menu OPD non-Bapperida di `navGroupsUntuk`).
- Di `src/App.jsx`: tambahkan `"spasial"` ke daftar halaman yang diizinkan (`allowed`), judul header `"Dasbor Satu Data Spasial"`, dan render `<SpasialDashboardPage user={user} showToast={showToast} />`.

- [ ] **Step 4: Verifikasi build Vite**

Run: `npm run build`
Expected: Build produksi sukses tanpa error.

- [ ] **Step 5: Commit**

```bash
git add src/components/SpasialExport.js src/components/SpasialDashboardPage.jsx src/data.js src/App.jsx
git commit -m "feat(ui): tambah Dasbor Satu Data Spasial, skenario RKPD, dan ekspor PDF/Excel"
```

---

### Task 6: Peta Tematik Interaktif Baca-Saja di Portal Publik & Verifikasi Akhir Fase 1

**Files:**
- Modify: `src/components/PortalPublikLengkap.jsx` (bagian `bagian === "peta"`)

**Interfaces:**
- Consumes: `PetaInteraktifSumbaBarat.jsx`, `GET /api/publik/spasial/katalog`, `GET /api/publik/spasial/overlay`.

- [ ] **Step 1: Perbarui bagian `"peta"` di `src/components/PortalPublikLengkap.jsx`**

Ganti/tingkatkan tampilan bagian `"peta"` pada Portal Publik agar menggunakan `<PetaInteraktifSumbaBarat readOnly mode="indikator" />`:
- Pemilih Tahun dan 1 Indikator Koroplet dari `/api/publik/spasial/katalog` (hanya dataset `terbuka` & `disetujui`).
- Checkbox toggle kategori titik `terbuka` (infrastruktur, faskes, dll.).
- Panel ringkas di samping peta menampilkan daftar nilai per kecamatan (`tabular-nums`) saat kecamatan diklik — tanpa bobot skoring RKPD, tanpa catatan internal, dan tanpa data POKIR.

- [ ] **Step 2: Jalankan seluruh test backend & build produksi**

Run: `node --test server/spasial-scoring.uji.mjs server/spasial-routes.uji.mjs && npm run build`
Expected: Semua test PASS dan `vite build` selesai dengan exit code 0.

- [ ] **Step 3: Commit**

```bash
git add src/components/PortalPublikLengkap.jsx
git commit -m "feat(publik): tambah peta tematik interaktif baca-saja di Portal Publik"
```

---

## Self-Review Checklist
- **Spec Coverage:** Seluruh lingkup Fase 1 pada Spec Bagian 5 & 6 tercakup (5 tabel di `tahap_28.sql`, mesin skoring dengan multi-periode & renormalisasi, 15 endpoint + `kebijakan.js` + `opdMilik` + `final` freeze + `is_aktif`, Leaflet + offline fallback, Dasbor 3-kolom + Mode Rapat + ekspor PDF/Excel, Portal Publik baca-saja). Fase 2 (Manajemen POKIR) akan dibuatkan rencana terpisah setelah Fase 1 selesai & terverifikasi.
- **Consistency:** Nama fungsi (`normalisasiKodeWilayah`, `agregasiNilaiWilayah`, `hitungSkorKomposit`, `daftarkanRuteSpasial`, `PetaInteraktifSumbaBarat`) dan endpoint konsisten di seluruh Task 1–6.
- **Review Focus:** Seluruh 5 failure mode di bagian Review Focus sudah dipin ke test pada Task 2, Task 3, dan Task 4.
