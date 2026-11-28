-- ============================================================
-- Tahap 29: Penandaan POKIR "Sudah Ada" & Deteksi Duplikasi/Tumpang Tindih
-- Sistem: UMA DATA — BAPPERIDA Kabupaten Sumba Barat (peta-ekonomi)
-- ============================================================

ALTER TABLE pokir_usulan ADD COLUMN IF NOT EXISTS sudah_ada BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE pokir_usulan ADD COLUMN IF NOT EXISTS keterangan_sudah_ada TEXT;
ALTER TABLE pokir_usulan ADD COLUMN IF NOT EXISTS ditandai_sudah_ada_oleh TEXT;
ALTER TABLE pokir_usulan ADD COLUMN IF NOT EXISTS ditandai_sudah_ada_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_pokir_usulan_sudah_ada ON pokir_usulan(tahun_rkpd, sudah_ada);
