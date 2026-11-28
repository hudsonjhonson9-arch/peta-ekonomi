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

const STOPWORDS_POKIR = new Set([
  'pembangunan',
  'pengadaan',
  'peningkatan',
  'rehabilitasi',
  'pemeliharaan',
  'perbaikan',
  'desa',
  'kelurahan',
  'kecamatan',
  'kabupaten',
  'sumba',
  'barat',
  'di',
  'dan',
  'untuk',
  'yang',
  'pada',
  'ke',
  'dari',
]);

function parseKoordinatValid(lat, lng) {
  if (
    lat === undefined ||
    lat === null ||
    String(lat).trim() === '' ||
    lng === undefined ||
    lng === null ||
    String(lng).trim() === ''
  ) {
    return null;
  }
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (
    !Number.isFinite(latNum) ||
    !Number.isFinite(lngNum) ||
    latNum < -90 ||
    latNum > 90 ||
    lngNum < -180 ||
    lngNum > 180
  ) {
    return null;
  }
  return { lat: latNum, lng: lngNum };
}

export function jarakMeterHaversine(lat1, lng1, lat2, lng2) {
  const p1 = parseKoordinatValid(lat1, lng1);
  const p2 = parseKoordinatValid(lat2, lng2);
  if (!p1 || !p2) return null;

  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(p2.lat - p1.lat);
  const dLng = toRad(p2.lng - p1.lng);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(p1.lat)) *
      Math.cos(toRad(p2.lat)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(6371000 * c);
}

function tokenisasiJudulPokir(teks) {
  const cleaned = String(teks || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim();
  if (!cleaned) return new Set();
  const tokens = cleaned
    .split(/\s+/)
    .filter((tok) => tok.length > 0 && !STOPWORDS_POKIR.has(tok));
  return new Set(tokens);
}

export function kemiripanTeksJaccard(a, b) {
  const setA = tokenisasiJudulPokir(a);
  const setB = tokenisasiJudulPokir(b);
  if (setA.size === 0 && setB.size === 0) return 0;
  if (setA.size === 0 || setB.size === 0) return 0;

  let irisan = 0;
  for (const tok of setA) {
    if (setB.has(tok)) irisan += 1;
  }
  const gabungan = setA.size + setB.size - irisan;
  return gabungan > 0 ? irisan / gabungan : 0;
}

function wilayahSama(wkA, wkB) {
  const a = String(wkA || '').trim();
  const b = String(wkB || '').trim();
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 8 && b.length >= 8) {
    return a.slice(0, 8) === b.slice(0, 8);
  }
  return false;
}

export function deteksiPotensiSudahAda(
  pokirItem,
  allPokir = [],
  allTitik = [],
  { radiusMeter = 300 } = {}
) {
  if (!pokirItem) {
    return { potensi_sudah_ada: false, indikasi_sudah_ada: [] };
  }

  const indikasi = [];

  for (const t of allTitik || []) {
    if (!t || t.status_kondisi === 'rencana') continue;
    const jarak_meter = jarakMeterHaversine(pokirItem.lat, pokirItem.lng, t.lat, t.lng);
    if (jarak_meter !== null && jarak_meter <= radiusMeter) {
      indikasi.push({
        tipe: 'titik_eksisting',
        id: t.id,
        nama: t.nama,
        kategori: t.kategori,
        status_kondisi: t.status_kondisi,
        tahun: t.tahun,
        jarak_meter,
      });
    }
  }

  for (const other of allPokir || []) {
    if (!other) continue;
    if (String(other.id) === String(pokirItem.id)) continue;
    if (other.status === 'ditolak') continue;

    const jarak_meter = jarakMeterHaversine(pokirItem.lat, pokirItem.lng, other.lat, other.lng);
    if (jarak_meter !== null && jarak_meter <= radiusMeter) {
      indikasi.push({
        tipe: 'duplikat_pokir',
        id: other.id,
        kode_pokir: other.kode_pokir,
        judul_usulan: other.judul_usulan,
        tahun_rkpd: other.tahun_rkpd,
        status: other.status,
        sudah_ada: !!other.sudah_ada,
        jarak_meter,
      });
    } else if (
      wilayahSama(pokirItem.wilayah_kode, other.wilayah_kode) &&
      kemiripanTeksJaccard(pokirItem.judul_usulan, other.judul_usulan) >= 0.55
    ) {
      indikasi.push({
        tipe: 'duplikat_pokir',
        id: other.id,
        kode_pokir: other.kode_pokir,
        judul_usulan: other.judul_usulan,
        tahun_rkpd: other.tahun_rkpd,
        status: other.status,
        sudah_ada: !!other.sudah_ada,
        jarak_meter: null,
      });
    }
  }

  return {
    potensi_sudah_ada: indikasi.length > 0,
    indikasi_sudah_ada: indikasi.slice(0, 5),
  };
}
