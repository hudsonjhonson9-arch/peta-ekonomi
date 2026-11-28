import { normalisasiKodeWilayah } from './spasial-scoring.js';

export const STATUS_POKIR_VALID = Object.freeze([
  'usulan_masuk',
  'telaah_bapperida',
  'verifikasi_opd',
  'diakomodir_rkpd',
  'ditunda',
  'ditolak',
]);

const STATUS_POKIR_SET = new Set(STATUS_POKIR_VALID);

const TRANSISI_MAJU = Object.freeze({
  usulan_masuk: new Set(['telaah_bapperida']),
  telaah_bapperida: new Set(['verifikasi_opd']),
  verifikasi_opd: new Set(['diakomodir_rkpd', 'ditunda', 'ditolak']),
});

const STATUS_AKHIR = new Set(['diakomodir_rkpd', 'ditunda', 'ditolak']);

function parseAngkaOpsional(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  const cleaned = String(raw).trim().replace(/\s+/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

function parsePositiveIntOpsional(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : NaN;
}

function teksOpsional(raw) {
  if (raw === undefined || raw === null) return null;
  const s = String(raw).trim();
  return s.length > 0 ? s : null;
}

export function formatKodePokir(tahun, urutan) {
  const th = Number(tahun);
  const seq = Math.max(1, parseInt(urutan, 10) || 1);
  return `PKR-${th}-${String(seq).padStart(3, '0')}`;
}

export function hitungKeselarasanPokir(kategoriPrioritas) {
  const k = String(kategoriPrioritas || '').trim().toLowerCase();
  if (k === 'sangat_prioritas') return 'selaras_tinggi';
  if (k === 'prioritas') return 'selaras_sedang';
  return 'belum_selaras';
}

export function validasiTransisiPokir(statusLama, statusBaru, catatan = '') {
  const lama = String(statusLama || '').trim();
  const baruRaw = String(statusBaru || '').trim();
  const cat = String(catatan ?? '').trim();

  if (!STATUS_POKIR_SET.has(lama)) {
    return { ok: false, status: 400, error: `Status awal tidak valid: ${lama}` };
  }

  // Reopen: dari status akhir -> telaah_bapperida (boleh dikirim 'reopen' atau 'telaah_bapperida')
  const isReopen =
    STATUS_AKHIR.has(lama) && (baruRaw === 'reopen' || baruRaw === 'telaah_bapperida');

  if (isReopen) {
    if (!cat) {
      return {
        ok: false,
        status: 400,
        error: 'Catatan wajib diisi saat membuka kembali (reopen) usulan POKIR',
      };
    }
    return {
      ok: true,
      status_baru: 'telaah_bapperida',
      is_reopen: true,
      catatan: cat,
    };
  }

  if (!STATUS_POKIR_SET.has(baruRaw)) {
    return { ok: false, status: 400, error: `Status tujuan tidak valid: ${baruRaw}` };
  }

  if (lama === baruRaw) {
    return { ok: false, status: 400, error: `Status usulan sudah berada pada tahap ${lama}` };
  }

  const diizinkan = TRANSISI_MAJU[lama];
  if (!diizinkan || !diizinkan.has(baruRaw)) {
    return {
      ok: false,
      status: 400,
      error: `Transisi status dari '${lama}' ke '${baruRaw}' tidak diizinkan`,
    };
  }

  if ((baruRaw === 'ditunda' || baruRaw === 'ditolak') && !cat) {
    return {
      ok: false,
      status: 400,
      error: `Catatan wajib diisi untuk keputusan status '${baruRaw}'`,
    };
  }

  return {
    ok: true,
    status_baru: baruRaw,
    is_reopen: false,
    catatan: cat || null,
  };
}

export function validasiPokirPayload(body = {}) {
  const tahunRkpd = Number(body.tahun_rkpd);
  if (!Number.isInteger(tahunRkpd) || tahunRkpd < 2000 || tahunRkpd > 2100) {
    return { ok: false, error: 'tahun_rkpd tidak valid (harus 2000–2100)' };
  }

  const judulUsulan = String(body.judul_usulan || '').trim();
  if (!judulUsulan) {
    return { ok: false, error: 'judul_usulan wajib diisi' };
  }

  const namaPengusul = String(body.nama_pengusul || '').trim();
  if (!namaPengusul) {
    return { ok: false, error: 'nama_pengusul wajib diisi' };
  }

  const wilayahKode = normalisasiKodeWilayah(
    body.wilayah_kode,
    body.nama_wilayah || body.kecamatan || ''
  );
  if (!wilayahKode) {
    return { ok: false, error: 'wilayah_kode tidak valid untuk Kabupaten Sumba Barat (53.12)' };
  }

  const opdTujuanId = parsePositiveIntOpsional(body.opd_tujuan_id);
  if (Number.isNaN(opdTujuanId)) {
    return { ok: false, error: 'opd_tujuan_id tidak valid' };
  }

  const urusanId = parsePositiveIntOpsional(body.urusan_id);
  if (Number.isNaN(urusanId)) {
    return { ok: false, error: 'urusan_id tidak valid' };
  }

  const skenarioId = parsePositiveIntOpsional(body.skenario_id);
  if (Number.isNaN(skenarioId)) {
    return { ok: false, error: 'skenario_id tidak valid' };
  }

  const lat = parseAngkaOpsional(body.lat);
  const lng = parseAngkaOpsional(body.lng);
  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    return { ok: false, error: 'Koordinat lat/lng harus berupa angka yang valid' };
  }
  if ((lat !== null && lng === null) || (lat === null && lng !== null)) {
    return { ok: false, error: 'Koordinat lat dan lng harus diisi berpasangan' };
  }
  if (lat !== null && (lat < -90 || lat > 90 || lng < -180 || lng > 180)) {
    return { ok: false, error: 'Koordinat lat/lng di luar rentang geografis yang sah' };
  }

  const volume = parseAngkaOpsional(body.volume);
  if (Number.isNaN(volume) || (volume !== null && volume < 0)) {
    return { ok: false, error: 'volume harus berupa angka tidak negatif' };
  }

  const paguParsed = parseAngkaOpsional(body.pagu_indikatif);
  if (Number.isNaN(paguParsed) || (paguParsed !== null && paguParsed < 0)) {
    return { ok: false, error: 'pagu_indikatif harus berupa angka tidak negatif' };
  }
  const paguIndikatif = paguParsed ?? 0;

  return {
    ok: true,
    data: {
      tahun_rkpd: tahunRkpd,
      judul_usulan: judulUsulan,
      uraian: teksOpsional(body.uraian),
      nama_pengusul: namaPengusul,
      fraksi: teksOpsional(body.fraksi),
      dapil: teksOpsional(body.dapil),
      opd_tujuan_id: opdTujuanId,
      urusan_id: urusanId,
      wilayah_kode: wilayahKode,
      nama_desa_kelurahan: teksOpsional(body.nama_desa_kelurahan),
      alamat_lokasi: teksOpsional(body.alamat_lokasi),
      lat,
      lng,
      volume,
      satuan: teksOpsional(body.satuan),
      pagu_indikatif: paguIndikatif,
      catatan_bapperida: teksOpsional(body.catatan_bapperida),
      catatan_opd: teksOpsional(body.catatan_opd),
      skenario_id: skenarioId,
    },
  };
}
