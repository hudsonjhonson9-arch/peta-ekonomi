// Impor IKU & IKK Renstra OPD ke modul Bank Data (Bidang → OPD → IKU → IKK).
//
// Sumber: file xlsx ekstraksi Renstra per OPD, berisi sheet
//   IKU              — No, OPD, Indikator Kinerja Utama (IKU), Satuan, 2025..2030
//   IKK              — No, OPD, Indikator Kinerja Kunci (IKK), Satuan, 2025..2030, …
//   Pemetaan IKK-IKU — No IKK, IKU yang Didukung (Tabel 4.5), IKU Tingkat Tujuan (induk), …
//
// Pemetaan IKK → IKU memakai sheet Pemetaan (kunci "No IKK" = kolom No sheet IKK);
// kolom "IKU yang Didukung (Tabel 4.5)" bisa memuat beberapa nama dipisah ";" dan
// harus cocok dengan IKU pada OPD yang sama. Pemetaan "-" (renstra mencatat
// "belum terhubung ke IKU") ditempatkan di IKU wadah IKU_WADAH pada OPD tsb.
//
// Semantika merge = idempoten, sama seperti impor standar harga SIPD:
//   * OPD dicocokkan by nama (abaikan akhiran "Kabupaten Sumba Barat"), IKU/IKK
//     dicocokkan by nama di dalam OPD-nya → baris lama tidak diduplikasi.
//   * Nilai per tahun masuk ke kolom `target` (Renstra = rencana, bukan realisasi).
//     `capaian` yang sudah diisi lewat UI TIDAK disentuh — ON CONFLICT hanya
//     menimpa `target`, jadi realisasi yang diinput operator tidak hilang.
//   * Satuan & sumber_data ditimpa dari file (file = rujukan Renstra);
//     `aspek` tidak diisi (Renstra tidak memuat aspek).
//   * Satu transaksi: gagal di tengah = rollback, tidak ada setengah jadi.
//
// Pemetaan OPD → bidang ada di BIDANG_OPD. OPD baru yang tidak terdaftar di
// situ membatalkan impor — lebih baik gagal terlihat daripada menaruh OPD di
// bidang yang salah.
//
// Pemakaian CLI:  node server/impor-iku-ikk-renstra.js <file.xlsx>
//   (membaca DATABASE_URL dari .env / environment)

import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import * as XLSX from 'xlsx';

const SHEET = { iku: 'IKU', ikk: 'IKK', pemetaan: 'Pemetaan IKK-IKU' };

const K = {
  no: 'No',
  opd: 'OPD',
  ikuNama: 'Indikator Kinerja Utama (IKU)',
  ikkNama: 'Indikator Kinerja Kunci (IKK)',
  satuan: 'Satuan',
  mpNo: 'No IKK',
  mpIku: 'IKU yang Didukung (Tabel 4.5)',
};

// IKU wadah untuk IKK yang pemetaan Renstra-nya kosong/"-".
export const IKU_WADAH = 'Belum Terhubung ke IKU';

// Nama OPD (persis seperti di sheet) → id bidang_list bapperida.
// Ikut konsisten dengan penempatan OPD yang sudah ada di bank_data_opd:
// BAPPERIDA→2, Distan/Bapenda→3, Dinkes/Dinsos/Disdikpora→4, Diskominfo→5.
export const BIDANG_OPD = {
  'Sekretariat Daerah': 1,
  'Sekretariat DPRD': 1,
  'Inspektorat Daerah': 1,

  'Badan Perencanaan Pembangunan, Riset dan Inovasi Daerah (Bapperida)': 2,

  'Badan Pendapatan Daerah': 3,
  'Badan Keuangan dan Aset Daerah': 3,
  'Dinas Pertanian dan Ketahanan Pangan': 3,
  'Dinas Peternakan dan Kesehatan Hewan': 3,
  'Dinas Perikanan': 3,
  'Dinas Pariwisata, Ekonomi Kreatif dan Kebudayaan': 3,
  'Dinas Transmigrasi dan Tenaga Kerja': 3,
  'Dinas Lingkungan Hidup': 3,

  'Satuan Polisi Pamong Praja dan Pemadam Kebakaran': 4,
  'Badan Penanggulangan Bencana Daerah': 4,
  'Dinas Pemberdayaan Masyarakat dan Desa': 4,
  'Dinas Kependudukan dan Pencatatan Sipil': 4,
  'Dinas Pengendalian Penduduk, Pemberdayaan Perempuan dan Perlindungan Anak': 4,
  'Dinas Sosial': 4,
  'Dinas Pendidikan, Kepemudaan dan Olahraga': 4,
  'Dinas Kesehatan': 4,
  'RSUD Waikabubak': 4,
  'RSU Hoba Kalla': 4,
  'Badan Kepegawaian dan Pengembangan SDM': 4,
  'Badan Kesbangpol': 4,
  'Dinas Perpustakaan dan Kearsipan': 4,
  'Kecamatan Kota Waikabubak': 4,
  'Kecamatan Tanarighu': 4,
  'Kecamatan Loli': 4,
  'Kecamatan Wanukaka': 4,
  'Kecamatan Laboya Barat': 4,
  'Kecamatan Lamboya': 4,

  'Dinas Perhubungan': 5,
  'Dinas Perumahan Rakyat, Kawasan Permukiman dan Pertanahan': 5,
  'Dinas Pekerjaan Umum dan Penataan Ruang': 5,
  'Dinas Komunikasi, Informatika, Persandian dan Statistik': 5,
};

export function normNama(s) {
  return String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Nama OPD distripped akhiran "Kabupaten Sumba Barat" supaya
// "Dinas Kesehatan" (sheet) = "Dinas Kesehatan Kabupaten Sumba Barat" (DB).
export function normOpd(s) {
  return normNama(s).replace(/\s+kabupaten sumba barat\b/g, '').trim();
}

const BIDANG_OPD_NORM = new Map(
  Object.entries(BIDANG_OPD).map(([nama, id]) => [normOpd(nama), id])
);

export function bidangUntukOpd(nama) {
  const id = BIDANG_OPD_NORM.get(normOpd(nama));
  if (!id) {
    throw new Error(
      `OPD "${nama}" belum ada di pemetaan BIDANG_OPD (server/impor-iku-ikk-renstra.js) — tambahkan dulu sebelum impor`
    );
  }
  return id;
}

function bacaSheet(wb, nama, kolomWajib) {
  if (!wb.SheetNames.includes(nama)) {
    throw new Error(`File tidak punya sheet "${nama}" (sheet tersedia: ${wb.SheetNames.join(', ')})`);
  }
  const aoa = XLSX.utils.sheet_to_json(wb.Sheets[nama], { header: 1, blankrows: false, defval: '' });
  if (aoa.length < 2) throw new Error(`Sheet "${nama}" tidak punya baris data`);
  const kepala = aoa[0].map(h => String(h).trim());
  for (const k of kolomWajib) {
    if (!kepala.includes(k)) throw new Error(`Sheet "${nama}" tidak punya kolom "${k}"`);
  }
  const baris = aoa.slice(1).map(r => {
    const o = {};
    kepala.forEach((h, i) => { o[h] = r[i] ?? ''; });
    return o;
  });
  return { kepala, baris };
}

// Kolom tahun ("2025", "2026", …) diambil dari header, bukan dari daftar tetap,
// supaya file bertahun 2031 ke atas ikut terbaca.
export function tahunDariHeader(kepala) {
  return [...new Set(kepala.filter(h => /^\d{4}$/.test(h)).map(Number))].sort((a, b) => a - b);
}

export function bacaRenstra(wb) {
  const iku = bacaSheet(wb, SHEET.iku, [K.opd, K.ikuNama, K.satuan]);
  const ikk = bacaSheet(wb, SHEET.ikk, [K.opd, K.ikkNama, K.satuan]);
  const mp = bacaSheet(wb, SHEET.pemetaan, [K.mpNo, K.mpIku]);

  const pemetaanByNo = new Map();
  for (const r of mp.baris) {
    const no = Number(r[K.mpNo]);
    if (Number.isFinite(no) && r[K.mpNo] !== '') pemetaanByNo.set(no, r);
  }

  const tahun = [...new Set([...tahunDariHeader(iku.kepala), ...tahunDariHeader(ikk.kepala)])]
    .sort((a, b) => a - b);
  if (!tahun.length) throw new Error('Tidak ada kolom tahun (mis. 2025) di sheet IKU/IKK');

  return { iku: iku.baris, ikk: ikk.baris, pemetaanByNo, tahun };
}

// Nama IKU induk untuk satu baris IKK: kandidat dipisah ";" lalu dicocokkan
// dengan IKU pada OPD yang sama (persis → tanpa huruf besar/kecil → mengandung).
// Mengembalikan null bila tidak ada yang cocok → pemanggil memakai IKU_WADAH.
export function ikuInduk(rowIkk, pemetaanByNo, daftarNamaIkuOpd) {
  const raw = String(pemetaanByNo.get(Number(rowIkk[K.no]))?.[K.mpIku] ?? '').trim();
  const kandidat = raw.split(';').map(s => s.trim()).filter(s => s && s !== '-');
  for (const c of kandidat) {
    const hit = daftarNamaIkuOpd.find(n => n === c)
      || daftarNamaIkuOpd.find(n => normNama(n) === normNama(c))
      || daftarNamaIkuOpd.find(n => normNama(n).includes(normNama(c)) || normNama(c).includes(normNama(n)));
    if (hit) return hit;
  }
  return null;
}

function nilaiText(v) {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
}

async function urutanBerikut(client, sql, params) {
  const r = await client.query(sql, params);
  return Number(r.rows[0]?.n ?? 1);
}

// Merge satu file ke Bank Data. Mengembalikan ringkasan hitungan untuk log.
export async function imporIkuIkkenstra(pool, file) {
  let wb;
  try {
    wb = XLSX.read(await fs.readFile(file), { type: 'buffer' });
  } catch (e) {
    throw new Error(`File tidak bisa dibaca: ${e.message}`);
  }
  const { iku: barisIku, ikk: barisIkk, pemetaanByNo, tahun } = bacaRenstra(wb);

  const st = {
    file, tahun,
    opdBaru: 0, opdPakai: 0, ikuBaru: 0, ikuPakai: 0,
    ikkBaru: 0, ikkPakai: 0, ikkPindah: 0,
    nilaiIku: 0, nilaiIkk: 0, ikuWadah: 0,
    bidangBeda: [], tanpaIkuInduk: 0,
  };

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (const t of tahun) {
      await client.query('INSERT INTO bank_data_tahun (tahun) VALUES ($1) ON CONFLICT (tahun) DO NOTHING', [t]);
    }

    // ── OPD ────────────────────────────────────────────────────────────────
    const opdLama = await client.query('SELECT id, nama, bidang_id FROM bank_data_opd');
    const opdByNorm = new Map(opdLama.rows.map(o => [normOpd(o.nama), o]));
    const opdId = new Map(); // normOpd → id

    const daftarOpd = [];
    const lihatOpd = (nama) => {
      const k = normOpd(nama);
      if (!k || opdId.has(k)) return;
      opdId.set(k, null); // penanda sedang diproses/urut
      daftarOpd.push(String(nama).trim());
    };
    barisIku.forEach(r => lihatOpd(r[K.opd]));
    barisIkk.forEach(r => lihatOpd(r[K.opd]));

    for (const nama of daftarOpd) {
      const k = normOpd(nama);
      const bidang = bidangUntukOpd(nama);
      const ada = opdByNorm.get(k);
      if (ada) {
        st.opdPakai++;
        if (Number(ada.bidang_id) !== bidang) {
          st.bidangBeda.push(`${ada.nama}: di DB bidang ${ada.bidang_id}, di peta ${bidang}`);
        }
        opdId.set(k, ada.id);
        continue;
      }
      const urutan = await urutanBerikut(
        client, 'SELECT COALESCE(MAX(urutan), 0) + 1 AS n FROM bank_data_opd WHERE bidang_id = $1', [bidang]
      );
      const ins = await client.query(
        'INSERT INTO bank_data_opd (bidang_id, nama, urutan) VALUES ($1, $2, $3) RETURNING id',
        [bidang, nama, urutan]
      );
      opdId.set(k, ins.rows[0].id);
      st.opdBaru++;
    }

    // id OPD → kunci normOpd (dipakai memetakan baris lama IKU/IKK ke OPD-nya)
    const opdKeyById = new Map([...opdId].map(([k, id]) => [String(id), k]));

    // ── IKU ────────────────────────────────────────────────────────────────
    const ikuLama = await client.query('SELECT id, opd_id, nama, satuan, sumber_data FROM bank_data_iku');
    const ikuByOpd = new Map(); // normOpd → Map(normNama → baris)
    for (const r of ikuLama.rows) {
      const k = opdKeyById.get(String(r.opd_id)) ?? '';
      if (!ikuByOpd.has(k)) ikuByOpd.set(k, new Map());
      ikuByOpd.get(k).set(normNama(r.nama), r);
    }

    // Daftar nama IKU per OPD dari sheet — dipakai mencari IKU induk IKK.
    const namaIkuPerOpd = new Map();
    for (const r of barisIku) {
      const k = normOpd(r[K.opd]);
      const nama = String(r[K.ikuNama]).trim();
      if (!k || !nama) continue;
      if (!namaIkuPerOpd.has(k)) namaIkuPerOpd.set(k, []);
      const arr = namaIkuPerOpd.get(k);
      if (!arr.includes(nama)) arr.push(nama);
    }

    const opdNama = new Map([...opdId].map(
      ([k]) => [k, opdByNorm.get(k)?.nama || daftarOpd.find(n => normOpd(n) === k) || k]
    ));

    for (const r of barisIku) {
      const k = normOpd(r[K.opd]);
      const nama = String(r[K.ikuNama]).trim();
      if (!nama) continue;
      const id = opdId.get(k);
      if (!id) throw new Error(`OPD "${r[K.opd]}" tidak terpetakan untuk IKU "${nama}"`);
      const sumber = `Renstra ${opdNama.get(k)} (Tabel 4.5)`;
      const satuan = nilaiText(r[K.satuan]);
      const peta = ikuByOpd.get(k) || new Map();
      const ada = peta.get(normNama(nama));

      if (ada) {
        st.ikuPakai++;
        if ((ada.satuan ?? null) !== satuan || (ada.sumber_data ?? null) !== sumber) {
          await client.query('UPDATE bank_data_iku SET satuan = $1, sumber_data = $2 WHERE id = $3', [satuan, sumber, ada.id]);
        }
        continue;
      }

      const urutan = await urutanBerikut(
        client, 'SELECT COALESCE(MAX(urutan), 0) + 1 AS n FROM bank_data_iku WHERE opd_id = $1', [id]
      );
      const ins = await client.query(
        'INSERT INTO bank_data_iku (opd_id, nama, sumber_data, aspek, satuan, urutan) VALUES ($1, $2, $3, NULL, $4, $5) RETURNING id',
        [id, nama, sumber, satuan, urutan]
      );
      const baris = { id: ins.rows[0].id, opd_id: id, nama, satuan, sumber_data: sumber };
      peta.set(normNama(nama), baris);
      ikuByOpd.set(k, peta);
      st.ikuBaru++;
    }

    // ── IKK ────────────────────────────────────────────────────────────────
    const ikkLama = await client.query('SELECT id, iku_id, nama, satuan, sumber_data FROM bank_data_ikk');
    const ikuOpdById = new Map(ikuLama.rows.map(r => [String(r.id), String(r.opd_id)]));
    const ikkByOpd = new Map(); // normOpd → Map(normNama → baris)
    for (const r of ikkLama.rows) {
      const k = opdKeyById.get(ikuOpdById.get(String(r.iku_id)) ?? '') ?? '';
      if (!k) continue;
      if (!ikkByOpd.has(k)) ikkByOpd.set(k, new Map());
      ikkByOpd.get(k).set(normNama(r.nama), r);
    }
    const ikkByOpdMap = ikkByOpd;

    for (const r of barisIkk) {
      const k = normOpd(r[K.opd]);
      const nama = String(r[K.ikkNama]).trim();
      if (!nama) continue;
      const idOpd = opdId.get(k);
      if (!idOpd) throw new Error(`OPD "${r[K.opd]}" tidak terpetakan untuk IKK "${nama}"`);

      const daftar = namaIkuPerOpd.get(k) || [];
      const induk = ikuInduk(r, pemetaanByNo, daftar);
      const namaInduk = induk || IKU_WADAH;
      if (!induk) st.tanpaIkuInduk++;

      const petaIku = ikuByOpd.get(k) || new Map();
      let barisInduk = petaIku.get(normNama(namaInduk));
      if (!barisInduk) {
        // IKU wadah (atau IKU induk hasil pemetaan yang belum ada) dibuat dulu.
        const urutan = await urutanBerikut(
          client, 'SELECT COALESCE(MAX(urutan), 0) + 1 AS n FROM bank_data_iku WHERE opd_id = $1', [idOpd]
        );
        const sumber = induk ? `Renstra ${opdNama.get(k)} (Tabel 4.5)` : null;
        const ins = await client.query(
          'INSERT INTO bank_data_iku (opd_id, nama, sumber_data, aspek, satuan, urutan) VALUES ($1, $2, $3, NULL, NULL, $4) RETURNING id',
          [idOpd, namaInduk, sumber, urutan]
        );
        barisInduk = { id: ins.rows[0].id, opd_id: idOpd, nama: namaInduk, satuan: null, sumber_data: sumber };
        petaIku.set(normNama(namaInduk), barisInduk);
        ikuByOpd.set(k, petaIku);
        st.ikuBaru++;
        if (!induk) st.ikuWadah++;
      }

      const sumber = `Renstra ${opdNama.get(k)} (Tabel 4.6)`;
      const satuan = nilaiText(r[K.satuan]);
      const petaIkk = ikkByOpdMap.get(k) || new Map();
      const ada = petaIkk.get(normNama(nama));

      if (ada) {
        st.ikkPakai++;
        if (String(ada.iku_id) !== String(barisInduk.id)) {
          await client.query('UPDATE bank_data_ikk SET iku_id = $1 WHERE id = $2', [barisInduk.id, ada.id]);
          st.ikkPindah++;
        }
        if ((ada.satuan ?? null) !== satuan || (ada.sumber_data ?? null) !== sumber) {
          await client.query('UPDATE bank_data_ikk SET satuan = $1, sumber_data = $2 WHERE id = $3', [satuan, sumber, ada.id]);
        }
        continue;
      }

      const urutan = await urutanBerikut(
        client, 'SELECT COALESCE(MAX(urutan), 0) + 1 AS n FROM bank_data_ikk WHERE iku_id = $1', [barisInduk.id]
      );
      const ins = await client.query(
        'INSERT INTO bank_data_ikk (iku_id, nama, sumber_data, aspek, satuan, urutan) VALUES ($1, $2, $3, NULL, $4, $5) RETURNING id',
        [barisInduk.id, nama, sumber, satuan, urutan]
      );
      petaIkk.set(normNama(nama), { id: ins.rows[0].id, iku_id: barisInduk.id, nama, satuan, sumber_data: sumber });
      ikkByOpdMap.set(k, petaIkk);
      st.ikkBaru++;
    }

    // ── Nilai per tahun (target saja; capaian tidak disentuh) ──────────────
    const simpanNilai = async (tabel, kolomId, id, t, v, stat) => {
      const nilai = nilaiText(v);
      if (nilai === null) return;
      await client.query(
        `INSERT INTO ${tabel} (${kolomId}, tahun, target, capaian) VALUES ($1, $2, $3, NULL)
         ON CONFLICT (${kolomId}, tahun) DO UPDATE SET target = EXCLUDED.target`,
        [id, t, nilai]
      );
      stat.n++;
    };

    const hitIku = { n: 0 }, hitIkk = { n: 0 };
    for (const r of barisIku) {
      const k = normOpd(r[K.opd]);
      const baris = ikuByOpd.get(k)?.get(normNama(String(r[K.ikuNama]).trim()));
      if (!baris) continue;
      for (const t of tahun) await simpanNilai('bank_data_iku_nilai', 'iku_id', baris.id, t, r[String(t)], hitIku);
    }
    for (const r of barisIkk) {
      const k = normOpd(r[K.opd]);
      const baris = ikkByOpdMap.get(k)?.get(normNama(String(r[K.ikkNama]).trim()));
      if (!baris) continue;
      for (const t of tahun) await simpanNilai('bank_data_ikk_nilai', 'ikk_id', baris.id, t, r[String(t)], hitIkk);
    }
    st.nilaiIku = hitIku.n;
    st.nilaiIkk = hitIkk.n;

    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  return st;
}

// ── CLI ────────────────────────────────────────────────────────────────────
const jalanLangsung = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (jalanLangsung) {
  const { default: dotenv } = await import('dotenv');
  dotenv.config();
  const { default: pg } = await import('pg');
  const file = process.argv[2];
  if (!file) {
    console.error('Pemakaian: node server/impor-iku-ikk-renstra.js <file.xlsx>');
    process.exit(1);
  }
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL belum di-set (taruh di .env atau environment)');
    process.exit(1);
  }
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const st = await imporIkuIkkenstra(pool, file);
    console.log('Impor IKU/IKK Renstra selesai:');
    console.log(`  tahun      : ${st.tahun.join(', ')}`);
    console.log(`  OPD        : ${st.opdBaru} baru, ${st.opdPakai} sudah ada${st.bidangBeda.length ? ` (${st.bidangBeda.length} beda bidang)` : ''}`);
    st.bidangBeda.forEach(m => console.log(`     ! ${m}`));
    console.log(`  IKU        : ${st.ikuBaru} baru, ${st.ikuPakai} sudah ada (termasuk ${st.ikuWadah} IKU wadah)`);
    console.log(`  IKK        : ${st.ikkBaru} baru, ${st.ikkPakai} sudah ada${st.ikkPindah ? `, ${st.ikkPindah} pindah induk` : ''}`);
    console.log(`  IKK tanpa IKU induk (wadah): ${st.tanpaIkuInduk}`);
    console.log(`  Nilai      : ${st.nilaiIku} sel IKU, ${st.nilaiIkk} sel IKK (target per tahun)`);
  } catch (e) {
    console.error('Impor IKU/IKK Renstra GAGAL:', e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
