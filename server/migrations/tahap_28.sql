-- ============================================================
-- Tahap 28: Dasbor Satu Data Spasial, Skenario Lokus RKPD & POKIR DPRD
-- Sistem: UMA DATA — BAPPERIDA Kabupaten Sumba Barat (peta-ekonomi)
-- ============================================================

-- 1. TABEL TITIK SPASIAL LINTAS OPD (PUPR, Dinkes, Dinsos/P3KE, dll.)
CREATE TABLE IF NOT EXISTS spasial_titik (
    id                    BIGSERIAL PRIMARY KEY,
    opd_id                BIGINT REFERENCES bank_data_opd(id) ON DELETE SET NULL,
    kategori              TEXT NOT NULL
                          CHECK (kategori IN ('infrastruktur_pupr', 'stunting_dinkes', 'kemiskinan_p3ke', 'fasilitas_umum', 'ekonomi_sda', 'lainnya')),
    sub_kategori          TEXT,
    nama                  TEXT NOT NULL,
    deskripsi             TEXT,
    wilayah_kode          TEXT NOT NULL,
    nama_desa_kelurahan   TEXT,
    alamat                TEXT,
    lat                   DOUBLE PRECISION NOT NULL,
    lng                   DOUBLE PRECISION NOT NULL,
    tahun                 INTEGER NOT NULL,
    status_kondisi        TEXT NOT NULL DEFAULT 'baik'
                          CHECK (status_kondisi IN ('baik', 'rusak_ringan', 'rusak_berat', 'kritis', 'rencana')),
    nilai_kuantitatif     NUMERIC(18,2),
    satuan                TEXT,
    klasifikasi           TEXT NOT NULL DEFAULT 'terbuka'
                          CHECK (klasifikasi IN ('terbuka', 'terbatas')),
    sumber_data           TEXT,
    metadata              JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by            TEXT,
    created_at            TIMESTAMPTZ DEFAULT NOW(),
    updated_at            TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_spasial_titik_tahun_kategori ON spasial_titik(tahun, kategori);
CREATE INDEX IF NOT EXISTS idx_spasial_titik_wilayah ON spasial_titik(wilayah_kode);
CREATE INDEX IF NOT EXISTS idx_spasial_titik_opd ON spasial_titik(opd_id);

-- 2. TABEL SKENARIO ANALISIS & PENETAPAN LOKUS PRIORITAS RKPD
CREATE TABLE IF NOT EXISTS rkpd_skenario_lokus (
    id                BIGSERIAL PRIMARY KEY,
    nama              TEXT NOT NULL,
    tahun_rkpd        INTEGER NOT NULL,
    level_wilayah     TEXT NOT NULL DEFAULT 'kecamatan'
                      CHECK (level_wilayah IN ('kecamatan', 'desa')),
    deskripsi         TEXT,
    indikator_config  JSONB NOT NULL DEFAULT '[]'::jsonb,
    status            TEXT NOT NULL DEFAULT 'draft'
                      CHECK (status IN ('draft', 'final')),
    is_aktif          BOOLEAN NOT NULL DEFAULT FALSE,
    created_by        TEXT,
    created_at        TIMESTAMPTZ DEFAULT NOW(),
    updated_at        TIMESTAMPTZ DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_rkpd_skenario_aktif_per_tahun
    ON rkpd_skenario_lokus (tahun_rkpd)
    WHERE is_aktif = TRUE;
CREATE INDEX IF NOT EXISTS idx_rkpd_skenario_tahun_status ON rkpd_skenario_lokus(tahun_rkpd, status);

-- 3. TABEL HASIL PERINGKAT & CATATAN DESK RENJA PER WILAYAH
CREATE TABLE IF NOT EXISTS rkpd_skenario_catatan (
    id                  BIGSERIAL PRIMARY KEY,
    skenario_id         BIGINT NOT NULL REFERENCES rkpd_skenario_lokus(id) ON DELETE CASCADE,
    wilayah_kode        TEXT NOT NULL,
    skor_komposit       NUMERIC(6,2),
    peringkat           INTEGER,
    kategori_prioritas  TEXT
                        CHECK (kategori_prioritas IN ('sangat_prioritas', 'prioritas', 'sedang', 'rendah')),
    catatan_desk        TEXT,
    rekomendasi_opd     TEXT,
    updated_by          TEXT,
    updated_at          TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (skenario_id, wilayah_kode)
);

CREATE INDEX IF NOT EXISTS idx_rkpd_skenario_catatan_skenario ON rkpd_skenario_catatan(skenario_id, peringkat);

-- 4. TABEL USULAN POKOK-POKOK PIKIRAN (POKIR) DPRD
CREATE TABLE IF NOT EXISTS pokir_usulan (
    id                   BIGSERIAL PRIMARY KEY,
    kode_pokir           TEXT UNIQUE,
    tahun_rkpd           INTEGER NOT NULL,
    judul_usulan         TEXT NOT NULL,
    uraian               TEXT,
    nama_pengusul        TEXT NOT NULL,
    fraksi               TEXT,
    dapil                TEXT,
    opd_tujuan_id        BIGINT REFERENCES bank_data_opd(id) ON DELETE SET NULL,
    urusan_id            BIGINT REFERENCES sd_urusan(id) ON DELETE SET NULL,
    wilayah_kode         TEXT NOT NULL,
    nama_desa_kelurahan  TEXT,
    alamat_lokasi        TEXT,
    lat                  DOUBLE PRECISION,
    lng                  DOUBLE PRECISION,
    volume               NUMERIC(18,2),
    satuan               TEXT,
    pagu_indikatif       NUMERIC(18,2) NOT NULL DEFAULT 0,
    status               TEXT NOT NULL DEFAULT 'usulan_masuk'
                         CHECK (status IN ('usulan_masuk', 'telaah_bapperida', 'verifikasi_opd', 'diakomodir_rkpd', 'ditunda', 'ditolak')),
    catatan_bapperida    TEXT,
    catatan_opd          TEXT,
    skenario_id          BIGINT REFERENCES rkpd_skenario_lokus(id) ON DELETE SET NULL,
    created_by           TEXT,
    created_at           TIMESTAMPTZ DEFAULT NOW(),
    updated_at           TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pokir_usulan_tahun_status ON pokir_usulan(tahun_rkpd, status);
CREATE INDEX IF NOT EXISTS idx_pokir_usulan_wilayah ON pokir_usulan(wilayah_kode);
CREATE INDEX IF NOT EXISTS idx_pokir_usulan_opd ON pokir_usulan(opd_tujuan_id);

-- 5. TABEL JEJAK PERUBAHAN STATUS USULAN POKIR
CREATE TABLE IF NOT EXISTS pokir_riwayat (
    id           BIGSERIAL PRIMARY KEY,
    pokir_id     BIGINT NOT NULL REFERENCES pokir_usulan(id) ON DELETE CASCADE,
    status_lama  TEXT,
    status_baru  TEXT NOT NULL,
    aktor        TEXT,
    catatan      TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pokir_riwayat_pokir ON pokir_riwayat(pokir_id, created_at DESC);
