// Mesin murni normalisasi wilayah, agregasi data multi-periode, skoring komposit
// lokus prioritas RKPD, dan validasi payload titik spasial Sumba Barat (53.12).

import fs from 'node:fs';

export const DAFTAR_KECAMATAN_5312 = Object.freeze([
  { kode: '53.12.04', nama: 'Tana Righu' },
  { kode: '53.12.10', nama: 'Loli' },
  { kode: '53.12.11', nama: 'Wanokaka' },
  { kode: '53.12.12', nama: 'Lamboya' },
  { kode: '53.12.15', nama: 'Kota Waikabubak' },
  { kode: '53.12.18', nama: 'Laboya Barat' },
]);

const KODE_KECAMATAN_SET = new Set(DAFTAR_KECAMATAN_5312.map((k) => k.kode));
const NAMA_KECAMATAN_BY_KODE = Object.fromEntries(
  DAFTAR_KECAMATAN_5312.map((k) => [k.kode, k.nama])
);

function muatWilayahSumbaBarat() {
  const kandidat = [
    new URL('../public/jsons/wilayah-sumba-barat.json', import.meta.url),
    new URL('../dist/jsons/wilayah-sumba-barat.json', import.meta.url),
  ];
  for (const lokasi of kandidat) {
    try {
      if (fs.existsSync(lokasi)) {
        return JSON.parse(fs.readFileSync(lokasi, 'utf8'));
      }
    } catch (_) {
      // lanjut ke kandidat berikutnya
    }
  }
  console.warn('[spasial-scoring] wilayah-sumba-barat.json tidak ditemukan di public/ maupun dist/');
  return {};
}

const RAW_WILAYAH_5312 = muatWilayahSumbaBarat();

export const DAFTAR_DESA_5312 = Object.freeze(
  Object.entries(RAW_WILAYAH_5312)
    .filter(([kode]) => /^53\.12\.\d{2}\.\d{4}$/.test(kode))
    .map(([kode, nama]) => {
      const kecamatanKode = kode.slice(0, 8);
      return Object.freeze({
        kode,
        nama: String(nama),
        kecamatan_kode: kecamatanKode,
        kecamatan_nama: NAMA_KECAMATAN_BY_KODE[kecamatanKode] || String(RAW_WILAYAH_5312[kecamatanKode] || ''),
      });
    })
    .sort((a, b) => a.kode.localeCompare(b.kode))
);

export function daftarWilayahUntukLevel(level = 'kecamatan') {
  return level === 'desa' ? DAFTAR_DESA_5312 : DAFTAR_KECAMATAN_5312;
}

function normalisasiNamaDesa(raw) {
  return String(raw ?? '')
    .toLowerCase()
    .replace(/^(?:desa|kelurahan|kel\.?|ds\.?)\s+/i, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const DESA_BY_NAMA = new Map();
const DESA_BY_NAMA_COMPACT = new Map();
for (const d of DAFTAR_DESA_5312) {
  const norm = normalisasiNamaDesa(d.nama);
  if (norm && !DESA_BY_NAMA.has(norm)) DESA_BY_NAMA.set(norm, d.kode);
  const compact = norm.replace(/\s+/g, '');
  if (compact && !DESA_BY_NAMA_COMPACT.has(compact)) DESA_BY_NAMA_COMPACT.set(compact, d.kode);
}

const KODE_KECAMATAN_LAMA = Object.freeze({
  '53.12.01': '53.12.15',
  '53.12.02': '53.12.10',
  '53.12.03': '53.12.11',
  '53.12.05': '53.12.12',
  '53.12.06': '53.12.18',
});

export const KATEGORI_TITIK_VALID = Object.freeze([
  'infrastruktur_pupr',
  'stunting_dinkes',
  'kemiskinan_p3ke',
  'fasilitas_umum',
  'ekonomi_sda',
  'lainnya',
]);

export const STATUS_KONDISI_VALID = Object.freeze([
  'baik',
  'rusak_ringan',
  'rusak_berat',
  'kritis',
  'rencana',
]);

export const KLASIFIKASI_TITIK_VALID = Object.freeze(['terbuka', 'terbatas']);

const BULAN_INDEX = Object.freeze({
  januari: 1, jan: 1,
  februari: 2, feb: 2,
  maret: 3, mar: 3,
  april: 4, apr: 4,
  mei: 5,
  juni: 6, jun: 6,
  juli: 7, jul: 7,
  agustus: 8, agu: 8, ags: 8,
  september: 9, sep: 9,
  oktober: 10, okt: 10,
  november: 11, nov: 11,
  desember: 12, des: 12,
});

function round2(n) {
  return Math.round(n * 100) / 100;
}

/**
 * Mengurai angka dari number atau string (termasuk koma desimal Indonesia, mis. "24,5").
 * Mengembalikan null untuk nilai kosong atau non-numerik.
 */
function parseAngka(raw) {
  if (raw === null || raw === undefined || typeof raw === 'boolean') return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;

  let s = String(raw).trim();
  if (!s || s === '-' || s === '—') return null;

  const hasComma = s.includes(',');
  const hasDot = s.includes('.');

  if (hasComma && hasDot) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (hasComma) {
    const commaCount = (s.match(/,/g) || []).length;
    s = commaCount === 1 ? s.replace(',', '.') : s.replace(/,/g, '');
  }

  if (!/^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * Menormalisasi kode atau nama wilayah ke kode Kemendagri Sumba Barat
 * (`53.12.xx` untuk kecamatan atau `53.12.xx.xxxx` untuk desa).
 */
export function normalisasiKodeWilayah(kodeRaw, namaRaw = '', level = 'kecamatan') {
  const k = String(kodeRaw ?? '').trim();
  const digits = k.replace(/\D/g, '');

  if (level === 'desa') {
    if (digits.length === 10 && digits.startsWith('5312')) {
      return `${digits.slice(0, 2)}.${digits.slice(2, 4)}.${digits.slice(4, 6)}.${digits.slice(6, 10)}`;
    }
    const kandidat = [namaRaw, !digits ? k : ''];
    for (const raw of kandidat) {
      const norm = normalisasiNamaDesa(raw);
      if (!norm) continue;
      if (DESA_BY_NAMA.has(norm)) return DESA_BY_NAMA.get(norm);
      const compact = norm.replace(/\s+/g, '');
      if (DESA_BY_NAMA_COMPACT.has(compact)) return DESA_BY_NAMA_COMPACT.get(compact);
    }
    return null;
  }

  if (KODE_KECAMATAN_SET.has(k)) return k;
  if (KODE_KECAMATAN_LAMA[k]) return KODE_KECAMATAN_LAMA[k];

  if (digits.startsWith('5312') && digits.length >= 6) {
    const kec = `53.12.${digits.slice(4, 6)}`;
    if (KODE_KECAMATAN_SET.has(kec)) return kec;
    if (KODE_KECAMATAN_LAMA[kec]) return KODE_KECAMATAN_LAMA[kec];
  }

  const teks = `${String(namaRaw ?? '').trim()} ${k}`.toLowerCase();
  if (teks.includes('waikabubak')) return '53.12.15';
  if (teks.includes('tana righu') || teks.includes('tanarighu')) return '53.12.04';
  if (teks.includes('wanokaka') || teks.includes('wanukaka')) return '53.12.11';
  if (teks.includes('laboya barat') || teks.includes('lamboya barat')) return '53.12.18';
  if (teks.includes('lamboya') || teks.includes('laboya')) return '53.12.12';
  if (teks.includes('loli')) return '53.12.10';

  return null;
}

const SATUAN_DIKENAL = new Set([
  'jiwa', '%', 'persen', 'km', 'unit', 'ha', 'hektar', 'ton', 'rp', 'rupiah',
  'orang', 'kk', 'kasus', 'titik', 'buah', 'meter', 'm', 'm2', 'm²', 'km2', 'km²',
  'kg', 'liter', 'paket', 'ruas', 'ekor', 'indeks', 'rasio', 'prevalensi', 'rate',
  'poin', 'skor', 'rumah', 'keluarga', 'balita', 'anak', 'siswa', 'guru',
]);

/**
 * Mengekstrak satuan dari label field bertanda kurung, mis. "Jumlah Penduduk Miskin (Jiwa)" -> "Jiwa".
 * Jika label field tidak mengandung satuan yang dikenal, fallback ke `datasetSatuan || ''`.
 */
export function ekstrakSatuanField(fieldLabel, datasetSatuan = '') {
  const label = String(fieldLabel ?? '').trim();
  if (label) {
    const matches = [...label.matchAll(/\(([^()]+)\)/g)];
    for (let i = matches.length - 1; i >= 0; i--) {
      const isi = matches[i][1].trim();
      if (isi && SATUAN_DIKENAL.has(isi.toLowerCase())) {
        return isi;
      }
    }
  }
  return String(datasetSatuan ?? '').trim();
}

/**
 * Menentukan metode agregasi default berdasarkan satuan indikator.
 * Persentase, rasio, indeks, dan prevalensi memakai 'avg'; jumlah absolut memakai 'sum'.
 */
export function defaultAgregasiUntukSatuan(satuan) {
  const s = String(satuan ?? '').trim().toLowerCase();
  if (!s) return 'sum';
  if (
    s.includes('%') ||
    s.includes('persen') ||
    s.includes('rasio') ||
    s.includes('ratio') ||
    s.includes('indeks') ||
    s.includes('index') ||
    s.includes('prevalensi') ||
    s.includes('rate') ||
    s.includes('proporsi')
  ) {
    return 'avg';
  }
  return 'sum';
}

function kunciUrutPeriode(periode) {
  const p = String(periode ?? '').trim().toLowerCase();
  if (!p) return [0, 0, ''];
  const tw = p.match(/^(?:tw|triwulan|q)\s*[-_.]?\s*(\d+)$/);
  if (tw) return [2, Number(tw[1]), p];
  const sm = p.match(/^(?:s|smt|semester)\s*[-_.]?\s*(\d+)$/);
  if (sm) return [3, Number(sm[1]), p];
  if (BULAN_INDEX[p]) return [1, BULAN_INDEX[p], p];
  return [4, 0, p];
}

function bandingEntriTerbaru(a, b) {
  const tahunDiff = (Number(a.tahun) || 0) - (Number(b.tahun) || 0);
  if (tahunDiff !== 0) return tahunDiff;

  const [ka0, ka1, ka2] = kunciUrutPeriode(a.periode);
  const [kb0, kb1, kb2] = kunciUrutPeriode(b.periode);
  if (ka0 === kb0 && ka1 !== kb1) return ka1 - kb1;
  if (ka2 !== kb2) return ka2.localeCompare(kb2, undefined, { numeric: true });
  return a.idx - b.idx;
}

/**
 * Mengagregasi baris data bank_dataset_row per kode wilayah sesuai level dan mode agregasi.
 */
export function agregasiNilaiWilayah(rows, { fieldKey, agregasi = 'avg', periode, level = 'kecamatan' } = {}) {
  if (!Array.isArray(rows) || !fieldKey) return {};

  const filterPeriode = periode !== undefined && periode !== null && String(periode).trim() !== ''
    ? String(periode).trim().toLowerCase()
    : null;

  const perWilayah = new Map();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row || typeof row !== 'object') continue;

    if (filterPeriode !== null) {
      const rowPeriode = String(row.periode ?? '').trim().toLowerCase();
      if (rowPeriode !== filterPeriode) continue;
    }

    const dataObj = row.data && typeof row.data === 'object' ? row.data : row;
    const namaRaw =
      row.nama_wilayah ??
      dataObj.nama_wilayah ??
      dataObj.desa ??
      dataObj.nama_desa ??
      dataObj.kelurahan ??
      dataObj.nama_desa_kelurahan ??
      dataObj.kecamatan ??
      dataObj.nama_kecamatan ??
      '';
    const kode = normalisasiKodeWilayah(row.wilayah_kode, namaRaw, level);
    if (!kode) continue;

    const nilai = parseAngka(dataObj[fieldKey]);
    if (nilai === null) continue;

    if (!perWilayah.has(kode)) perWilayah.set(kode, []);
    perWilayah.get(kode).push({
      nilai,
      tahun: row.tahun ?? 0,
      periode: row.periode ?? '',
      idx: i,
    });
  }

  const hasil = {};
  for (const [kode, list] of perWilayah.entries()) {
    if (agregasi === 'sum') {
      hasil[kode] = list.reduce((acc, it) => acc + it.nilai, 0);
    } else if (agregasi === 'latest') {
      const terbaru = list.reduce((best, cur) => (bandingEntriTerbaru(cur, best) >= 0 ? cur : best));
      hasil[kode] = terbaru.nilai;
    } else {
      const total = list.reduce((acc, it) => acc + it.nilai, 0);
      hasil[kode] = total / list.length;
    }
  }
  return hasil;
}

/**
 * Mengklasifikasikan skor komposit (0–100) ke kategori prioritas RKPD.
 */
export function kategoriPrioritasDariSkor(skor) {
  const n = Number(skor);
  if (!Number.isFinite(n)) return 'rendah';
  if (n >= 75) return 'sangat_prioritas';
  if (n >= 50) return 'prioritas';
  if (n >= 25) return 'sedang';
  return 'rendah';
}

/**
 * Menghitung skor komposit min-max tertimbang per wilayah dengan renormalisasi bobot
 * ketika ada indikator yang kosong pada sebagian wilayah.
 */
export function hitungSkorKomposit(wilayahList, indikatorValues = {}, indikatorConfig = []) {
  const wilayah = Array.isArray(wilayahList) ? wilayahList : [];
  const configs = Array.isArray(indikatorConfig) ? indikatorConfig : [];

  const statistikPerIndikator = configs.map((ind) => {
    const valsMap = indikatorValues?.[ind.id] || {};
    const angkaValid = [];
    for (const w of wilayah) {
      const v = parseAngka(valsMap[w.kode]);
      if (v !== null) angkaValid.push(v);
    }
    const min = angkaValid.length > 0 ? Math.min(...angkaValid) : null;
    const max = angkaValid.length > 0 ? Math.max(...angkaValid) : null;
    return { ind, valsMap, min, max };
  });

  const hasil = wilayah.map((w) => {
    let totalSkorBerbobot = 0;
    let totalBobotAktif = 0;

    const rincian = statistikPerIndikator.map(({ ind, valsMap, min, max }) => {
      const rawVal = parseAngka(valsMap[w.kode]);
      const bobot = Number(ind.bobot) || 0;
      const arah = ind.arah === 'rendah_prioritas' ? 'rendah_prioritas' : 'tinggi_prioritas';

      let skorMentah = null;
      if (rawVal !== null && min !== null && max !== null) {
        if (max === min) {
          skorMentah = 50;
        } else if (arah === 'rendah_prioritas') {
          skorMentah = ((max - rawVal) / (max - min)) * 100;
        } else {
          skorMentah = ((rawVal - min) / (max - min)) * 100;
        }

        if (bobot > 0) {
          totalSkorBerbobot += bobot * skorMentah;
          totalBobotAktif += bobot;
        }
      }

      return {
        id: ind.id,
        label: ind.label ?? ind.id,
        arah,
        bobot,
        nilai_mentah: rawVal,
        skor: skorMentah !== null ? round2(skorMentah) : null,
      };
    });

    const skorKomposit = totalBobotAktif > 0 ? round2(totalSkorBerbobot / totalBobotAktif) : 0;
    return {
      wilayah_kode: w.kode,
      nama_wilayah: w.nama,
      ...(w.kecamatan_kode ? { kecamatan_kode: w.kecamatan_kode } : {}),
      ...(w.kecamatan_nama ? { kecamatan_nama: w.kecamatan_nama } : {}),
      skor_komposit: skorKomposit,
      peringkat: 0,
      kategori_prioritas: kategoriPrioritasDariSkor(skorKomposit),
      rincian,
    };
  });

  hasil.sort((a, b) => b.skor_komposit - a.skor_komposit);
  hasil.forEach((item, idx) => {
    item.peringkat = idx + 1;
  });

  return hasil;
}

/**
 * Memvalidasi payload pembuatan/pembaruan titik spasial (`spasial_titik`).
 */
export function validasiTitikPayload(body) {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Payload harus berupa objek' };
  }

  const optTeks = (v) => {
    const s = String(v ?? '').trim();
    return s || null;
  };

  const nama = String(body.nama ?? '').trim();
  if (!nama) return { ok: false, error: 'nama wajib diisi' };
  if (nama.length > 500) return { ok: false, error: 'nama maksimal 500 karakter' };

  const kategori = String(body.kategori ?? '').trim();
  if (!KATEGORI_TITIK_VALID.includes(kategori)) {
    return { ok: false, error: `kategori tidak valid (${KATEGORI_TITIK_VALID.join(', ')})` };
  }

  const desaKode = normalisasiKodeWilayah(body.wilayah_kode, '', 'desa');
  const kecKode = normalisasiKodeWilayah(body.wilayah_kode, body.nama_wilayah ?? '', 'kecamatan');
  const wilayahKode = desaKode || kecKode;
  if (!wilayahKode) {
    return { ok: false, error: 'wilayah_kode harus kode kecamatan/desa Sumba Barat yang valid' };
  }

  const lat = parseAngka(body.lat);
  if (lat === null || lat < -11 || lat > 6) {
    return { ok: false, error: 'lat harus berada di rentang -11 sampai 6' };
  }

  const lng = parseAngka(body.lng);
  if (lng === null || lng < 95 || lng > 141) {
    return { ok: false, error: 'lng harus berada di rentang 95 sampai 141' };
  }

  const tahun = Number(body.tahun);
  if (!Number.isInteger(tahun) || tahun < 2000 || tahun > 2100) {
    return { ok: false, error: 'tahun harus bilangan bulat antara 2000 dan 2100' };
  }

  const statusKondisi = body.status_kondisi === undefined || body.status_kondisi === null || String(body.status_kondisi).trim() === ''
    ? 'baik'
    : String(body.status_kondisi).trim();
  if (!STATUS_KONDISI_VALID.includes(statusKondisi)) {
    return { ok: false, error: `status_kondisi tidak valid (${STATUS_KONDISI_VALID.join(', ')})` };
  }

  const klasifikasi = body.klasifikasi === undefined || body.klasifikasi === null || String(body.klasifikasi).trim() === ''
    ? 'terbuka'
    : String(body.klasifikasi).trim();
  if (!KLASIFIKASI_TITIK_VALID.includes(klasifikasi)) {
    return { ok: false, error: `klasifikasi tidak valid (${KLASIFIKASI_TITIK_VALID.join(', ')})` };
  }

  let nilaiKuantitatif = null;
  if (body.nilai_kuantitatif !== undefined && body.nilai_kuantitatif !== null && String(body.nilai_kuantitatif).trim() !== '') {
    nilaiKuantitatif = parseAngka(body.nilai_kuantitatif);
    if (nilaiKuantitatif === null) {
      return { ok: false, error: 'nilai_kuantitatif harus berupa angka yang valid' };
    }
  }

  let opdId = null;
  if (body.opd_id !== undefined && body.opd_id !== null && String(body.opd_id).trim() !== '') {
    const parsedOpd = Number(body.opd_id);
    if (!Number.isInteger(parsedOpd) || parsedOpd <= 0) {
      return { ok: false, error: 'opd_id harus bilangan bulat positif' };
    }
    opdId = parsedOpd;
  }

  const metadata = body.metadata && typeof body.metadata === 'object' && !Array.isArray(body.metadata)
    ? body.metadata
    : {};

  return {
    ok: true,
    data: {
      opd_id: opdId,
      kategori,
      sub_kategori: optTeks(body.sub_kategori),
      nama,
      deskripsi: optTeks(body.deskripsi),
      wilayah_kode: wilayahKode,
      nama_desa_kelurahan: optTeks(body.nama_desa_kelurahan),
      alamat: optTeks(body.alamat),
      lat,
      lng,
      tahun,
      status_kondisi: statusKondisi,
      nilai_kuantitatif: nilaiKuantitatif,
      satuan: optTeks(body.satuan),
      klasifikasi,
      sumber_data: optTeks(body.sumber_data),
      metadata,
    },
  };
}
