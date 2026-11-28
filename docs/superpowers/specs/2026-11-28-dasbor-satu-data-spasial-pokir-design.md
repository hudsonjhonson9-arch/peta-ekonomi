# Desain: Dasbor Satu Data Spasial, Lokus Prioritas RKPD & Manajemen POKIR

> **Tanggal:** 2026-11-28  
> **Repositori:** `D:\Code\peta-ekonomi` (UMA DATA — BAPPERIDA Kabupaten Sumba Barat)  
> **Pendekatan Terpilih:** Opsi 3 — Desain Utuh Berbasis Leaflet + Fallback Offline, Eksekusi Bertahap (2 Fase + Jalur Upgrade Desa/Kelurahan)

---

## 1. Latar Belakang & Tujuan (Intent & Why)

Sistem pusat seperti **e-Walidata SIPD** dan portal **CKAN** umumnya hanya menyajikan tabel angka statistik mentah per kecamatan/kabupaten. Saat rapat **Musrenbang** atau **desk Renja** di BAPPERIDA Kabupaten Sumba Barat, pimpinan dan perencana kesulitan menumpuk (overlay) data lintas OPD secara visual untuk menjawab pertanyaan praktis: *"Kecamatan atau titik mana yang paling mendesak menjadi lokus prioritas RKPD, dan apakah usulan proyek/POKIR sudah selaras dengan kantong kemiskinan, stunting, dan defisit infrastruktur?"*

**Solusi:** Menambahkan **Dasbor Satu Data Spasial** sebagai lapisan visualisasi dan analisis di atas basis data Satu Data yang sudah ada (`bank_dataset`, `bank_dataset_row`, `sd_wilayah`), dilengkapi dengan:
1. **Overlay peta tematik lintas OPD** (angka e-Walidata, kemiskinan P3KE/Dinsos, stunting Dinkes, capaian SPM) dan **titik koordinat** (infrastruktur PUPR, faskes/posyandu, lokus kritis).
2. **Analisis & Simpan Skenario Lokus Prioritas RKPD** (pembobotan komposit multi-indikator, peringkat wilayah, catatan desk Renja, dan ekspor PDF/Excel).
3. **Sistem Manajemen POKIR DPRD** (pencatatan, alur telaah Bapperida & verifikasi OPD, serta overlay titik usulan POKIR langsung di peta untuk mengecek keselarasan dengan lokus prioritas).

---

## 2. Goals, Non-Goals, dan Anti-Goals

### Goals
- Menggabungkan data tabular `bank_dataset` yang sudah ada ke dalam peta koroplet tanpa menduplikasi data sumber.
- Menyediakan peta interaktif (zoom, pan, basemap jalan/satelit, popup detail, multi-layer toggle) yang tetap berfungsi saat ruang rapat offline (fallback poligon otomatis).
- Mendukung analisis level **Kecamatan + titik koordinat (`lat/lng`)** terlebih dahulu, dengan arsitektur `wilayah_kode` dan pemuat GeoJSON modular agar siap naik ke level **Desa/Kelurahan** tanpa perubahan skema database.
- Menyimpan skenario pembobotan lokus prioritas RKPD dan catatan hasil desk Renja ke PostgreSQL serta mengekspornya ke PDF/Excel.
- Mengelola siklus hidup usulan **POKIR DPRD** beserta koordinatnya dan menampilkannya sebagai layer overlay di peta.
- Menyediakan tampilan peta tematik baca-saja di **Portal Publik** untuk data berklasifikasi `terbuka`.

### Non-Goals
- Bukan pengganti perangkat lunak GIS desktop (QGIS/ArcGIS) untuk digitasi poligon atau analisis geoprocessing berat.
- Tidak memerlukan ekstensi **PostGIS** pada PostgreSQL di tahap ini (cukup `DOUBLE PRECISION` untuk `lat/lng` dan `wilayah_kode` standar Kemendagri).
- Tidak membangun portal login khusus eksternal bagi anggota DPRD di tahap awal (input/impor POKIR dilakukan oleh operator Bapperida/Sekretariat/Admin, diverifikasi oleh Bapperida & OPD).
- Tidak menggantikan alur penganggaran resmi di SIPD Kemendagri.

### Anti-Goals
- **Jangan duplikasi angka indikator** dari `bank_dataset_row` ke tabel spasial terpisah; koroplet wajib query langsung dari `bank_dataset_row`.
- **Jangan lumpuh saat offline**; kegagalan memuat tile OSM/Satelit tidak boleh membuat kanvas peta kosong atau error.
- **Jangan bocorkan data internal** (skenario desk Renja, catatan internal, titik `terbatas`, atau POKIR draft/internal) ke endpoint `/api/publik/*`.
- **Jangan penuh hiasan UI (Anti-AI-Slop)**; peta dan daftar peringkat prioritas harus mendominasi layar (siap proyektor rapat), menggunakan `tabular-nums`, kontras tinggi, tanpa badge hiasan berlebihan.

---

## 3. Konteks & Batasan Teknis (`peta-ekonomi`)

- **Stack eksisting:** React 18 + Vite 5, Express 5 REST API, PostgreSQL (`pg`), TanStack React Query 5, `xlsx`, `jspdf` / `html2pdf.js`.
- **Aset spasial eksisting:** `public/geojson/5312.min.geojson` (poligon 6 kecamatan Kabupaten Sumba Barat: Tana Righu `53.12.04`, Loli `53.12.10`, Wanokaka `53.12.11`, Lamboya `53.12.12`, Kota Waikabubak `53.12.15`, Laboya Barat `53.12.18`).
- **Master wilayah eksisting:** Tabel `sd_wilayah` (mendukung tingkat Provinsi, Kabupaten/Kota, Kecamatan, hingga Desa/Kelurahan).
- **Keamanan & Otorisasi:** Semua endpoint baru wajib didaftarkan eksplisit pada `server/kebijakan.js` dengan pola regex full-anchor (`^...$`) sesuai level (`PUBLIK`, `LOGIN`, `BANKDATA`, `REVIEW`, `ADMIN`).
- **Konvensi Migrasi:** Migrasi SQL baru diletakkan di `server/migrations/tahap_28.sql` dan didaftarkan di rantai `jalankanMigration` pada `server/index.js`.

---

## 4. Pendekatan yang Dipertimbangkan (Approaches)

| Opsi | Ringkasan | Trade-off |
|---|---|---|
| **Opsi 1: Modul Terpadu Leaflet + Fallback Offline** | Tambah `leaflet` (tanpa API key) dengan basemap OSM/Satelit + fallback kanvas poligon offline. Bangun Dasbor Spasial, Skenario Lokus RKPD, Portal Publik, dan Manajemen POKIR sekaligus. | Satu rilis besar; butuh waktu lebih lama sebelum Bapperida bisa mencoba fitur peta di rapat terdekat. |
| **Opsi 2: Perluas `SumbaBaratMap.jsx` (SVG Murni)** | Tetap tanpa library peta, menambah titik `<circle>` dan panel bobot di atas SVG. | Nol dependency baru & 100% offline, tetapi tidak ada konteks jalan/satelit, tidak nyaman untuk zoom/pan puluhan titik PUPR/POKIR, dan sesak saat naik ke 74 desa/kelurahan. |
| **Opsi 3: Desain Utuh Opsi 1, Implementasi 2 Fase *(Terpilih)*** | Skema database dan arsitektur dirancang utuh seperti Opsi 1 sejak awal, tetapi dieksekusi dalam 2 fase rilis: **Fase 1** (Dasbor Spasial + Integrasi Bank Data + Skenario Lokus RKPD + Portal Publik) dan **Fase 2** (Manajemen POKIR + Overlay POKIR di Peta), diikuti **Fase 3** (Upgrade GeoJSON Desa/Kelurahan). | Membutuhkan dua siklus rilis, tetapi risiko lebih terkendali dan Dasbor Spasial bisa langsung diuji di rapat Bapperida lebih cepat tanpa rombak skema saat POKIR masuk. |

---

## 5. Arsitektur & Desain Detail

### 5.1 Mesin Peta & Jalur Upgrade Kecamatan → Desa/Kelurahan
- Menggunakan **`leaflet`** (CSS + JS lokal dari `node_modules`) dibungkus dalam komponen reusable `src/components/PetaInteraktifSumbaBarat.jsx`.
- **Mode Basemap:**
  1. *Peta Jalan (OpenStreetMap)* — default saat online.
  2. *Citra Satelit (Esri World Imagery)* — berguna untuk verifikasi titik infrastruktur PUPR.
  3. *Kanvas Poligon Offline* — otomatis aktif jika tile gagal dimuat (atau dapat dipilih manual oleh operator saat ruang rapat tanpa internet).
- **Normalisasi & Modularitas Wilayah:**
  - Menggunakan fungsi normalisasi `wilayah_kode` berbasis kode Kemendagri (`53.12.xx` untuk kecamatan, `53.12.xx.xxxx` untuk desa/kelurahan).
  - Manifest peta (`/geojson/5312.min.geojson` untuk `kecamatan`; kelak `/geojson/5312-desa.min.geojson` untuk `desa`) dimuat dinamis berdasarkan prop `levelWilayah`.
  - Komponen `SumbaBaratMap.jsx` yang sudah dipakai di `MasterSatuData.jsx` dan `SpmPage.jsx` tetap dipertahankan agar tidak merusak halaman eksisting.

### 5.2 Skema Database (`server/migrations/tahap_28.sql`)

Seluruh 5 tabel disiapkan sekaligus di `tahap_28.sql` agar integrasi Fase 1 dan Fase 2 mulus tanpa migrasi ulang yang destruktif:

1. **`spasial_titik`** — Layer titik koordinat lintas OPD (PUPR, Dinkes, Dinsos/P3KE, dll.)
   - `id BIGSERIAL PRIMARY KEY`
   - `opd_id BIGINT REFERENCES bank_data_opd(id) ON DELETE SET NULL`
   - `kategori TEXT NOT NULL` — `CHECK (kategori IN ('infrastruktur_pupr', 'stunting_dinkes', 'kemiskinan_p3ke', 'fasilitas_umum', 'ekonomi_sda', 'lainnya'))`
   - `sub_kategori TEXT` (mis. *Jalan Kabupaten*, *Jembatan*, *Irigasi*, *Air Bersih*, *Posyandu/Lokus Stunting*, *Kantong P3KE*)
   - `nama TEXT NOT NULL`, `deskripsi TEXT`
   - `wilayah_kode TEXT NOT NULL` (kode kecamatan `53.12.xx` atau desa `53.12.xx.xxxx`)
   - `nama_desa_kelurahan TEXT`, `alamat TEXT`
   - `lat DOUBLE PRECISION NOT NULL`, `lng DOUBLE PRECISION NOT NULL`
   - `tahun INTEGER NOT NULL`
   - `status_kondisi TEXT NOT NULL DEFAULT 'baik'` — `CHECK (status_kondisi IN ('baik', 'rusak_ringan', 'rusak_berat', 'kritis', 'rencana'))`
   - `nilai_kuantitatif NUMERIC(18,2)`, `satuan TEXT` (mis. panjang jalan km, jumlah kasus, pagu kebutuhan)
   - `klasifikasi TEXT NOT NULL DEFAULT 'terbuka'` — `CHECK (klasifikasi IN ('terbuka', 'terbatas'))`
   - `sumber_data TEXT`, `metadata JSONB NOT NULL DEFAULT '{}'::jsonb`
   - `created_by TEXT`, `created_at TIMESTAMPTZ DEFAULT NOW()`, `updated_at TIMESTAMPTZ DEFAULT NOW()`
   - Index: `(tahun, kategori)`, `(wilayah_kode)`, `(opd_id)`.

2. **`rkpd_skenario_lokus`** — Skenario analisis & penetapan lokus prioritas RKPD
   - `id BIGSERIAL PRIMARY KEY`
   - `nama TEXT NOT NULL` (mis. *"Desk Renja RKPD 2027 — Prioritas Infrastruktur & Stunting"*)
   - `tahun_rkpd INTEGER NOT NULL`
   - `level_wilayah TEXT NOT NULL DEFAULT 'kecamatan'` — `CHECK (level_wilayah IN ('kecamatan', 'desa'))`
   - `deskripsi TEXT`
   - `indikator_config JSONB NOT NULL DEFAULT '[]'::jsonb`
     - Format item: `{ id, label, sumber: 'dataset'|'titik'|'pokir', dataset_id?, field_key?, periode?, agregasi?: 'avg'|'sum'|'latest', kategori_titik?, kondisi_titik?, tahun, arah: 'tinggi_prioritas'|'rendah_prioritas', bobot: 0..100 }`
   - `status TEXT NOT NULL DEFAULT 'draft'` — `CHECK (status IN ('draft', 'final'))`
   - `is_aktif BOOLEAN NOT NULL DEFAULT FALSE` *(Keputusan desain: partial unique index `WHERE is_aktif = TRUE` per `tahun_rkpd` agar acuan keselarasan POKIR tunggal dan pasti; saat `status = 'final'`, snapshot skor & catatan di `rkpd_skenario_catatan` dibekukan hingga dikembalikan ke `draft`)*
   - `created_by TEXT`, `created_at TIMESTAMPTZ DEFAULT NOW()`, `updated_at TIMESTAMPTZ DEFAULT NOW()`

3. **`rkpd_skenario_catatan`** — Hasil peringkat & catatan desk Renja per wilayah dalam skenario
   - `id BIGSERIAL PRIMARY KEY`
   - `skenario_id BIGINT NOT NULL REFERENCES rkpd_skenario_lokus(id) ON DELETE CASCADE`
   - `wilayah_kode TEXT NOT NULL`
   - `skor_komposit NUMERIC(6,2)`
   - `peringkat INTEGER`
   - `kategori_prioritas TEXT` — `CHECK (kategori_prioritas IN ('sangat_prioritas', 'prioritas', 'sedang', 'rendah'))`
   - `catatan_desk TEXT`
   - `rekomendasi_opd TEXT`
   - `updated_by TEXT`, `updated_at TIMESTAMPTZ DEFAULT NOW()`
   - `UNIQUE (skenario_id, wilayah_kode)`

4. **`pokir_usulan`** — Manajemen Pokok-Pokok Pikiran DPRD (Fase 2)
   - `id BIGSERIAL PRIMARY KEY`
   - `kode_pokir TEXT UNIQUE` (otomatis mis. `PKR-2027-001`)
   - `tahun_rkpd INTEGER NOT NULL`
   - `judul_usulan TEXT NOT NULL`, `uraian TEXT`
   - `nama_pengusul TEXT NOT NULL` (Anggota DPRD)
   - `fraksi TEXT`, `dapil TEXT`
   - `opd_tujuan_id BIGINT REFERENCES bank_data_opd(id) ON DELETE SET NULL`
   - `urusan_id BIGINT REFERENCES sd_urusan(id) ON DELETE SET NULL`
   - `wilayah_kode TEXT NOT NULL`
   - `nama_desa_kelurahan TEXT`, `alamat_lokasi TEXT`
   - `lat DOUBLE PRECISION`, `lng DOUBLE PRECISION`
   - `volume NUMERIC(18,2)`, `satuan TEXT`
   - `pagu_indikatif NUMERIC(18,2) NOT NULL DEFAULT 0`
   - `status TEXT NOT NULL DEFAULT 'usulan_masuk'` — `CHECK (status IN ('usulan_masuk', 'telaah_bapperida', 'verifikasi_opd', 'diakomodir_rkpd', 'ditunda', 'ditolak'))`
   - `catatan_bapperida TEXT`, `catatan_opd TEXT`
   - `skenario_id BIGINT REFERENCES rkpd_skenario_lokus(id) ON DELETE SET NULL`
   - `created_by TEXT`, `created_at TIMESTAMPTZ DEFAULT NOW()`, `updated_at TIMESTAMPTZ DEFAULT NOW()`
   - Index: `(tahun_rkpd, status)`, `(wilayah_kode)`, `(opd_tujuan_id)`.

5. **`pokir_riwayat`** — Jejak perubahan status POKIR (Fase 2)
   - `id BIGSERIAL PRIMARY KEY`
   - `pokir_id BIGINT NOT NULL REFERENCES pokir_usulan(id) ON DELETE CASCADE`
   - `status_lama TEXT`, `status_baru TEXT NOT NULL`
   - `aktor TEXT`, `catatan TEXT`
   - `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`

### 5.3 Mesin Skoring Komposit Lokus Prioritas RKPD
- Perhitungan dilakukan di backend (`POST /api/spasial/analisis-overlay`) dan dapat dipratinjau secara real-time di frontend:
  1. Untuk setiap indikator dalam `indikator_config`, sistem mengambil nilai mentah per `wilayah_kode`:
     - **`dataset`**: mengambil dari `bank_dataset_row` (`data->>field_key` dikonversi ke numerik, di-normalisasi ke `wilayah_kode` sesuai `level_wilayah`). *(Keputusan desain)*: default hanya memilih dataset berstatus `disetujui` (dengan opsi toggle *"Sertakan Draft/Diajukan"* khusus `REVIEW`/`ADMIN`, dan tidak pernah menyertakan `tertutup` lintas OPD). Bila terdapat beberapa baris `periode` (Triwulan/Bulanan) atau baris sub-kecamatan, nilai digabungkan sesuai `agregasi` pada item (`latest` untuk periode terbaru, `avg` sebagai default untuk satuan `%`/rasio/indeks, dan `sum` untuk jumlah absolut).
     - **`titik`**: menghitung jumlah titik (atau agregasi `nilai_kuantitatif`) dari `spasial_titik` sesuai filter `kategori` / `status_kondisi` / `tahun`.
     - **`pokir`** *(Fase 2)*: menghitung jumlah usulan atau total `pagu_indikatif` dari `pokir_usulan` per `wilayah_kode`.
  2. Normalisasi Min-Max ke rentang `0–100`:
     - Jika `arah === 'tinggi_prioritas'` (mis. angka kemiskinan, prevalensi stunting, jumlah infrastruktur rusak berat): $s = \frac{x - x_{\min}}{x_{\max} - x_{\min}} \times 100$.
     - Jika `arah === 'rendah_prioritas'` (mis. persentase akses air minum layak, capaian SPM): $s = \frac{x_{\max} - x}{x_{\max} - x_{\min}} \times 100$.
     - Jika semua wilayah bernilai sama ($x_{\max} = x_{\min}$), skor indikator = `50`. Wilayah tanpa data ditandai `null` dan bobot indikator sisanya direnormalisasi agar tidak bias.
  3. **Skor Komposit:** $\text{Skor} = \frac{\sum (w_i \times s_i)}{\sum w_i}$.
  4. **Kategori Prioritas Otomatis:** `≥ 75` Sangat Prioritas, `50–74.99` Prioritas, `25–49.99` Sedang, `< 25` Rendah.
  5. **Pembekuan Skenario Final & Keselarasan POKIR:** *(Keputusan desain)* Saat skenario diubah ke `final`, skor & peringkat pada `rkpd_skenario_catatan` dibekukan sebagai *snapshot* (tidak berubah meski `bank_dataset_row` diperbarui di masa depan, dan terkunci dari edit hingga dikembalikan ke `draft`). Di Fase 2, setiap usulan POKIR dinilai keselarasan lokusnya terhadap skenario `is_aktif = TRUE` pada `tahun_rkpd` tersebut (fallback: skenario `final` terbaru; dapat diganti sementara lewat dropdown UI).

### 5.4 Alur Status & Kunci Edit POKIR (Fase 2)
- *(Keputusan desain)* Alur status terstruktur: `usulan_masuk` → `telaah_bapperida` → `verifikasi_opd` → (`diakomodir_rkpd` | `ditunda` | `ditolak`).
- Status `ditunda` dan `ditolak` mewajibkan pengisian `catatan`. `REVIEW`/`ADMIN` dapat membuka kembali (*reopen*) usulan ke `telaah_bapperida` dengan catatan wajib yang tercatat di `pokir_riwayat`.
- **Kunci Edit:** Setelah status melewati `usulan_masuk`, operator (`BANKDATA`) tidak dapat mengubah `pagu_indikatif`, `wilayah_kode`, atau `opd_tujuan_id` (revisi nilai inti hanya melalui `REVIEW`/`ADMIN`).

### 5.5 Kontrak API & Kebijakan Akses (`server/kebijakan.js`)

> **Portal Publik *(Keputusan desain)*:** Menyediakan `GET /api/publik/spasial/katalog` dan `GET /api/publik/spasial/overlay` dalam mode **1 indikator koroplet terpilih** (khusus dataset `terbuka` & `disetujui`) + toggle titik `terbuka`, tanpa mesin bobot skoring RKPD dan tanpa data POKIR.
> **Kepemilikan OPD (`opdMilik`) & Allowlist Operator:** Rute `/api/spasial/*` dan `/api/pokir/*` didaftarkan pada `jalurOperatorDiizinkan` di `server/kebijakan.js`. Mutasi `spasial_titik` oleh `BANKDATA` dibatasi pada `opd_id` milik akun tersebut.
> **Visibilitas Skenario RKPD (Keputusan User 2A):** OPD non-Bapperida dapat melihat daftar & detail skenario `rkpd_skenario_lokus` yang berstatus `final` secara baca-saja (skenario `draft` hanya terlihat oleh internal Bapperida/`REVIEW`/`ADMIN`); pembuatan dan perubahan skenario tetap khusus `REVIEW`/`ADMIN`.
> **Verifikasi OPD pada POKIR (Keputusan User 1A):** Operator OPD (`BANKDATA`) dapat melihat usulan POKIR dengan `opd_tujuan_id` miliknya dan mengisi hasil verifikasi teknis (`catatan_opd`) lewat `PATCH /api/pokir/:id/verifikasi-opd`; keputusan akhir (`diakomodir_rkpd` / `ditunda` / `ditolak`) tetap oleh Bapperida (`REVIEW`/`ADMIN`).

**Fase 1 — `server/spasial-routes.js`:**
| Method | Endpoint | Level Akses | Fungsi |
|---|---|---|---|
| `GET` | `/api/spasial/katalog-indikator` | `LOGIN` | Daftar `bank_dataset` numerik ber-`wilayah_kode`, daftar tahun tersedia, dan ringkasan kategori titik. |
| `POST` | `/api/spasial/analisis-overlay` | `LOGIN` | Menghitung skor komposit, peringkat wilayah, rincian indikator, dan daftar titik sesuai filter. |
| `GET` | `/api/spasial/titik` | `LOGIN` | Daftar titik spasial (filter: `tahun`, `kategori`, `opd_id`, `wilayah_kode`, `status_kondisi`). |
| `POST` | `/api/spasial/titik` | `BANKDATA` | Tambah titik spasial baru (OPD terikat `opd_id` sendiri). |
| `PUT` | `/api/spasial/titik/:id` | `BANKDATA` | Ubah titik spasial (wajib lolos cek `opdMilik`). |
| `DELETE` | `/api/spasial/titik/:id` | `BANKDATA` | Hapus titik spasial (wajib lolos cek `opdMilik`). |
| `POST` | `/api/spasial/titik/impor` | `BANKDATA` | Impor massal titik koordinat dari Excel/CSV (`xlsx`). |
| `GET` | `/api/spasial/skenario` | `LOGIN` | Daftar skenario lokus prioritas RKPD (OPD non-Bapperida hanya menerima `status = 'final'`). |
| `GET` | `/api/spasial/skenario/:id` | `LOGIN` | Detail skenario beserta `rkpd_skenario_catatan` (OPD non-Bapperida hanya `status = 'final'`). |
| `POST` | `/api/spasial/skenario` | `REVIEW` | Simpan skenario baru (termasuk snapshot skor & peringkat). |
| `PUT` | `/api/spasial/skenario/:id` | `REVIEW` | Perbarui skenario / ubah status `draft` ↔ `final` / set `is_aktif`. |
| `DELETE` | `/api/spasial/skenario/:id` | `ADMIN` | Hapus skenario. |
| `PUT` | `/api/spasial/skenario/:id/catatan` | `REVIEW` | Simpan/ubah catatan desk Renja & rekomendasi OPD per `wilayah_kode` (hanya saat `draft`). |
| `GET` | `/api/publik/spasial/katalog` | `PUBLIK` | Katalog indikator `terbuka` & `disetujui` beserta tahun tersedia untuk Portal Publik. |
| `GET` | `/api/publik/spasial/overlay` | `PUBLIK` | Data peta baca-saja 1 indikator koroplet untuk Portal Publik + titik `terbuka`. |

**Fase 2 — `server/pokir-routes.js`:**
| Method | Endpoint | Level Akses | Fungsi |
|---|---|---|---|
| `GET` | `/api/pokir` | `LOGIN` | Daftar usulan POKIR (OPD non-Bapperida otomatis difilter ke `opd_tujuan_id` miliknya; Bapperida melihat semua). |
| `GET` | `/api/pokir/ringkasan` | `LOGIN` | Agregasi KPI POKIR per status, per kecamatan, dan per OPD tujuan (mengikuti cakupan OPD pengguna). |
| `POST` | `/api/pokir` | `BANKDATA` | Tambah usulan POKIR baru (beserta koordinat opsional). |
| `PUT` | `/api/pokir/:id` | `BANKDATA` | Edit detail usulan POKIR (terkunci untuk field inti setelah melewati `usulan_masuk`). |
| `POST` | `/api/pokir/impor` | `BANKDATA` | Impor massal usulan POKIR dari template Excel. |
| `PATCH` | `/api/pokir/:id/verifikasi-opd` | `BANKDATA` | Verifikasi teknis oleh OPD tujuan (wajib cocok `opd_tujuan_id` & status sedang `verifikasi_opd`, mengisi `catatan_opd` + catat `pokir_riwayat`). |
| `PATCH` | `/api/pokir/:id/status` | `REVIEW` | Transisi status telaah Bapperida & keputusan akhir (`diakomodir_rkpd` / `ditunda` / `ditolak` / `reopen`) + catat ke `pokir_riwayat`. |
| `DELETE` | `/api/pokir/:id` | `ADMIN` | Hapus usulan POKIR. |

### 5.6 Navigasi & Antarmuka Pengguna

**Penempatan Menu (`src/data.js`):**
- Di bawah grup **Satu Data**:
  - `spasial` — **Peta Spasial & Lokus RKPD** *(Fase 1, dapat diakses internal Bapperida & OPD)*
  - `pokir` — **Manajemen POKIR** *(Fase 2, internal Bapperida & OPD untuk verifikasi)*
- Di **Portal Publik** (`PortalPublikLengkap.jsx`):
  - Tambah bagian/tab **Peta Tematik Daerah** (baca-saja, tanpa login).

**Tata Letak Dasbor Satu Data Spasial (`SpasialDashboardPage.jsx`):**
```text
┌────────────────────────────────────────────────────────────────────────────┐
│ Dasbor Satu Data Spasial  [Tahun: 2027] [Kecamatan ▾] [Skenario ▾] [Rapat] │
├────────────────────┬───────────────────────────────────────┬───────────────┤
│ LAYER & BOBOT      │                                       │ LOKUS RKPD    │
│                    │       PETA INTERAKTIF LEAFLET         │               │
│ 1. Koroplet (OPD)  │   (Poligon 6 Kecamatan Sumba Barat    │ #1 Lamboya    │
│ [x] Kemiskinan 40% │    + Titik Infrastruktur PUPR         │    Skor 84.2  │
│ [x] Stunting   35% │    + Titik Stunting / P3KE            │ #2 Tana Righu │
│ [x] Jalan Rsk  25% │    + Titik Usulan POKIR [Fase 2])     │    Skor 78.6  │
│ [+ Tambah Layer]   │                                       │ #3 Laboya Brt │
│                    │   [Basemap: OSM | Satelit | Offline]  │    Skor 69.1  │
│ 2. Layer Titik     │   [Legenda Skor Komposit]             │ ───────────── │
│ [x] PUPR (18)      │                                       │ DETAIL KLIK   │
│ [x] Stunting (12)  │                                       │ Profil OPD +  │
│ [x] P3KE (9)       │                                       │ Catatan Desk  │
│ [ ] POKIR (24)     │                                       │ [Simpan]      │
│ [+ Input/Impor]    │                                       │ [PDF] [Excel] │
└────────────────────┴───────────────────────────────────────┴───────────────┘
```
- **Mode Rapat (Fullscreen):** Menyembunyikan sidebar aplikasi dan header sekunder agar peta + panel peringkat tampil maksimal di proyektor saat Musrenbang/desk Renja.
- **Kepatuhan Anti-AI-Slop:** Semua angka skor, pagu, dan koordinat memakai `tabular-nums`; warna koroplet memakai 1 skala gradasi terukur (bukan warna pelangi acak); marker titik dibedakan dengan ikon & warna kategori konsisten; skeleton loading saat data dimuat.

---

## 6. Rencana Pelaksanaan Bertahap (Opsi 3)

1. **Fase 1 — Fondasi Spasial, Integrasi Bank Data & Skenario Lokus RKPD**
   - Migrasi `server/migrations/tahap_28.sql` (seluruh 5 tabel) + pendaftaran di `server/index.js`.
   - Backend `server/spasial-routes.js` + aturan akses `server/kebijakan.js` + unit test `server/spasial-routes.uji.mjs`.
   - Instalasi `leaflet` + komponen `PetaInteraktifSumbaBarat.jsx` (dengan auto-fallback offline).
   - Halaman `SpasialDashboardPage.jsx` (overlay `bank_dataset`, CRUD + impor Excel titik spasial, skoring komposit, simpan skenario & catatan desk Renja, ekspor PDF/Excel).
   - Tab Peta Tematik baca-saja di `PortalPublikLengkap.jsx`.
2. **Fase 2 — Sistem Manajemen POKIR DPRD & Integrasi Peta**
   - Backend `server/pokir-routes.js` + aturan akses `server/kebijakan.js` + unit test `server/pokir-routes.uji.mjs`.
   - Halaman `PokirPage.jsx` (KPI ringkasan, tabel filter, form tambah/edit + map picker koordinat, impor Excel, drawer alur telaah & riwayat status).
   - Aktivasi layer overlay POKIR & indikator keselarasan lokus prioritas di `SpasialDashboardPage.jsx`.
3. **Fase 3 — Ekspansi Level Desa/Kelurahan**
   - Penambahan berkas `public/geojson/5312-desa.min.geojson` (74 desa/kelurahan Sumba Barat) dan aktivasi pemilih level `Desa/Kelurahan` pada peta & skenario.

---

## 7. Keputusan Teknis yang Diserahkan ke Implementer (Builder)

- Format visual laporan PDF (layout tabel peringkat + ringkasan bobot + catatan desk) menggunakan `jspdf` yang sudah terpasang di `package.json`.
- Template kolom Excel impor titik spasial (`nama, kategori, sub_kategori, wilayah_kode, lat, lng, tahun, status_kondisi, nilai_kuantitatif, satuan, klasifikasi, deskripsi`) dan impor POKIR (`judul_usulan, nama_pengusul, fraksi, dapil, opd_tujuan, wilayah_kode, nama_desa_kelurahan, lat, lng, volume, satuan, pagu_indikatif, uraian`).
- Skema warna marker kategori titik dan batas klastering marker (menggunakan marker circle/divIcon ringan Leaflet tanpa plugin berat jika jumlah titik < 500).
- Seed data contoh awal (opsional untuk development/demo) di luar data produksi.
