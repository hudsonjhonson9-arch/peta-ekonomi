// Uji impor IKU/IKK Renstra. Jalankan: node server/impor-iku-ikk-renstra.uji.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  normNama, normOpd, bidangUntukOpd, tahunDariHeader, bacaRenstra, ikuInduk,
  imporIkuIkkenstra, IKU_WADAH, BIDANG_OPD,
} from './impor-iku-ikk-renstra.js';

const H = {
  iku: ['No', 'OPD', 'Indikator Kinerja Utama (IKU)', 'Satuan', '2025', '2026'],
  ikk: ['No', 'OPD', 'Indikator Kinerja Kunci (IKK)', 'Satuan', '2025', '2026'],
  mp: ['No IKK', 'OPD', 'Indikator Kinerja Kunci (IKK)', 'Sasaran Renstra',
    'IKU yang Didukung (Tabel 4.5)', 'IKU Tingkat Tujuan (induk)', 'Program Pendukung', 'Dasar Pemetaan'],
};

// File mini: 1 OPD, 2 IKU, 3 IKK (1 di antaranya pemetaannya "-").
function workbookContoh() {
  const wb = XLSX.utils.book_new();
  const iku = [
    H.iku,
    [1, 'Dinas Perhubungan', 'IKU Pertama', '%', 10, 12],
    [2, 'Dinas Perhubungan', 'IKU Kedua', 'Nilai', 5, 6],
  ];
  const ikk = [
    H.ikk,
    [1, 'Dinas Perhubungan', 'IKK A', '%', 1, 2],
    [2, 'Dinas Perhubungan', 'IKK B', '%', 3, 4],
    [3, 'Dinas Perhubungan', 'IKK Tanpa Induk', '%', 5, 6],
  ];
  const mp = [
    H.mp,
    [1, '', '', '', 'IKU Pertama', '', '', ''],
    // dua kandidat dipisah ";" — yang pertama yang cocok yang menang
    [2, '', '', '', 'IKU Kedua; IKU Pertama', '', '', ''],
    [3, '', '', '', '-', '-', '', ''],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(iku), 'IKU');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(ikk), 'IKK');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(mp), 'Pemetaan IKK-IKU');
  return wb;
}

// Pool palsu: stateful, SQL yang tidak dikenal dilempar supaya perubahan query
// tanpa disadari ketahuan di uji ini.
function dbPalsu() {
  const db = { tahun: [], opd: [], iku: [], ikk: [], nilai: { iku: [], ikk: [] } };
  const log = [];
  let seq = 1;
  const urut = (arr) => arr.reduce((mx, x) => Math.max(mx, Number(x.urutan) || 0), 0) + 1;
  const client = {
    async query(sql, params = []) {
      const s = sql.replace(/\s+/g, ' ').trim();
      log.push(s);
      if (/^(BEGIN|COMMIT|ROLLBACK)$/.test(s)) return { rows: [] };

      if (s.startsWith('INSERT INTO bank_data_tahun')) {
        const t = Number(params[0]);
        if (!db.tahun.includes(t)) db.tahun.push(t);
        return { rows: [] };
      }
      if (s.startsWith('SELECT id, nama, bidang_id FROM bank_data_opd')) {
        return { rows: db.opd.map(o => ({ id: o.id, nama: o.nama, bidang_id: o.bidang_id })) };
      }
      if (s.startsWith('SELECT id, opd_id, nama, satuan, sumber_data FROM bank_data_iku')) {
        return { rows: db.iku.map(o => ({ ...o })) };
      }
      if (s.startsWith('SELECT id, iku_id, nama, satuan, sumber_data FROM bank_data_ikk')) {
        return { rows: db.ikk.map(o => ({ ...o })) };
      }
      if (s.includes('COALESCE(MAX(urutan)')) {
        if (s.includes('FROM bank_data_opd')) {
          return { rows: [{ n: urut(db.opd.filter(o => String(o.bidang_id) === String(params[0]))) }] };
        }
        if (s.includes('FROM bank_data_iku')) {
          return { rows: [{ n: urut(db.iku.filter(o => String(o.opd_id) === String(params[0]))) }] };
        }
        if (s.includes('FROM bank_data_ikk')) {
          return { rows: [{ n: urut(db.ikk.filter(o => String(o.iku_id) === String(params[0]))) }] };
        }
        return { rows: [{ n: 1 }] };
      }
      if (s.startsWith('INSERT INTO bank_data_iku_nilai') || s.startsWith('INSERT INTO bank_data_ikk_nilai')) {
        const jenis = s.includes('_iku_nilai') ? 'iku' : 'ikk';
        const id = params[0], tahun = Number(params[1]), target = params[2];
        const arr = db.nilai[jenis];
        const ada = arr.find(x => String(x.id) === String(id) && x.tahun === tahun);
        if (ada) ada.target = target;          // ON CONFLICT: hanya target
        else arr.push({ id, tahun, target, capaian: null });
        return { rows: [] };
      }
      if (s.startsWith('INSERT INTO bank_data_opd')) {
        const row = { id: seq++, bidang_id: params[0], nama: params[1], urutan: params[2] };
        db.opd.push(row);
        return { rows: [{ id: row.id }] };
      }
      if (s.startsWith('INSERT INTO bank_data_iku')) {
        const row = { id: seq++, opd_id: params[0], nama: params[1], sumber_data: params[2], aspek: params[3], satuan: params[4], urutan: params[5] };
        db.iku.push(row);
        return { rows: [{ id: row.id }] };
      }
      if (s.startsWith('INSERT INTO bank_data_ikk')) {
        const row = { id: seq++, iku_id: params[0], nama: params[1], sumber_data: params[2], aspek: params[3], satuan: params[4], urutan: params[5] };
        db.ikk.push(row);
        return { rows: [{ id: row.id }] };
      }
      if (s.startsWith('UPDATE bank_data_iku SET')) {
        const row = db.iku.find(x => String(x.id) === String(params[2]));
        if (row) { row.satuan = params[0]; row.sumber_data = params[1]; }
        return { rows: [] };
      }
      if (s.startsWith('UPDATE bank_data_ikk SET iku_id')) {
        const row = db.ikk.find(x => String(x.id) === String(params[1]));
        if (row) row.iku_id = params[0];
        return { rows: [] };
      }
      if (s.startsWith('UPDATE bank_data_ikk SET')) {
        const row = db.ikk.find(x => String(x.id) === String(params[2]));
        if (row) { row.satuan = params[0]; row.sumber_data = params[1]; }
        return { rows: [] };
      }
      throw new Error(`SQL palsu tidak dikenal: ${s}`);
    },
    release() {},
  };
  return { db, log, connect: async () => client };
}

test('normOpd mengabaikan akhiran Kabupaten Sumba Barat dan huruf besar/kecil', () => {
  assert.equal(normOpd('Dinas Kesehatan'), normOpd('Dinas Kesehatan Kabupaten Sumba Barat'));
  assert.equal(normOpd('  Dinas SOSIAL  '), 'dinas sosial');
  assert.notEqual(normOpd('Dinas Perhubungan'), normOpd('Dinas Pekerjaan Umum'));
  assert.equal(normNama('IKU  Pertama '), 'iku pertama');
});

test('bidangUntukOpd memakai peta dan menolak OPD yang belum terpetakan', () => {
  assert.equal(bidangUntukOpd('Dinas Kesehatan'), 4);
  assert.equal(bidangUntukOpd('Dinas Kesehatan Kabupaten Sumba Barat'), 4);
  assert.equal(bidangUntukOpd('Badan Perencanaan Pembangunan, Riset dan Inovasi Daerah (Bapperida)'), 2);
  assert.equal(bidangUntukOpd('Dinas Komunikasi, Informatika, Persandian dan Statistik'), 5);
  assert.throws(() => bidangUntukOpd('Dinas Fiktif'), /belum ada di pemetaan BIDANG_OPD/);
  // Konsistensi dengan penempatan OPD yang sudah ada di bank_data_opd.
  assert.equal(BIDANG_OPD['Dinas Pertanian dan Ketahanan Pangan'], 3);
  assert.equal(BIDANG_OPD['Badan Pendapatan Daerah'], 3);
  assert.equal(BIDANG_OPD['Dinas Pendidikan, Kepemudaan dan Olahraga'], 4);
});

test('tahunDariHeader mengambil kolom tahun dari header', () => {
  assert.deepEqual(tahunDariHeader(['No', 'OPD', '2025', '2030', 'Satuan']), [2025, 2030]);
  assert.deepEqual(tahunDariHeader(['No', 'Satuan']), []);
});

test('bacaRenstra membaca tiga sheet + pemetaan per No IKK', () => {
  const s = bacaRenstra(workbookContoh());
  assert.equal(s.iku.length, 2);
  assert.equal(s.ikk.length, 3);
  assert.deepEqual(s.tahun, [2025, 2026]);
  assert.equal(s.pemetaanByNo.get(1)['IKU yang Didukung (Tabel 4.5)'], 'IKU Pertama');
  assert.equal(s.pemetaanByNo.size, 3);
});

test('bacaRenstra menolak file tanpa sheet/kolom yang dibutuhkan', () => {
  const kosong = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(kosong, XLSX.utils.aoa_to_sheet([H.iku, [1, 'Dinas Perhubungan', 'IKU Pertama', '%', 1, 2]]), 'IKU');
  assert.throws(() => bacaRenstra(kosong), /tidak punya sheet "IKK"/);

  const tanpaKolom = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(tanpaKolom, XLSX.utils.aoa_to_sheet([['OPD'], ['Dinas Perhubungan']]), 'IKU');
  XLSX.utils.book_append_sheet(tanpaKolom, XLSX.utils.aoa_to_sheet(H.ikk.map(h => [h])), 'IKK');
  XLSX.utils.book_append_sheet(tanpaKolom, XLSX.utils.aoa_to_sheet(H.mp.map(h => [h])), 'Pemetaan IKK-IKU');
  assert.throws(() => bacaRenstra(tanpaKolom), /tidak punya kolom "Indikator Kinerja Utama \(IKU\)"/);
});

test('ikuInduk mencocokkan pemetaan ke IKU pada OPD yang sama', () => {
  const s = bacaRenstra(workbookContoh());
  const daftar = ['IKU Pertama', 'IKU Kedua'];
  const row = (no) => s.ikk.find(r => Number(r.No) === no);
  assert.equal(ikuInduk(row(1), s.pemetaanByNo, daftar), 'IKU Pertama');
  // Kandidat pertama yang cocok menang, bukan kandidat pertama secara buta.
  assert.equal(ikuInduk(row(2), s.pemetaanByNo, daftar), 'IKU Kedua');
  // Pemetaan "-" (belum terhubung) → null, pemanggil memakai IKU wadah.
  assert.equal(ikuInduk(row(3), s.pemetaanByNo, daftar), null);
  // IKU lain di luar daftar OPD tidak dipakai.
  assert.equal(ikuInduk(row(1), s.pemetaanByNo, ['IKU Kedua']), null);
});

test('impor mengisi OPD/IKU/IKK/nilai dan menaruh IKK tanpa induk di IKU wadah', async () => {
  const wb = workbookContoh();
  const file = `/tmp/opencode/iku-ikk-${process.pid}.xlsx`;
  XLSX.writeFile(wb, file);

  const { db, connect } = dbPalsu();
  const st = await imporIkuIkkenstra({ connect }, file);

  assert.deepEqual(st.tahun, [2025, 2026]);
  assert.equal(st.opdBaru, 1);
  assert.equal(st.ikuBaru, 3);          // 2 dari sheet + 1 IKU wadah
  assert.equal(st.ikuWadah, 1);
  assert.equal(st.ikkBaru, 3);
  assert.equal(st.tanpaIkuInduk, 1);
  assert.equal(st.nilaiIku, 4);         // 2 IKU sheet × 2 tahun (IKU wadah tanpa nilai)
  assert.equal(st.nilaiIkk, 6);         // 3 IKK × 2 tahun
  assert.equal(db.tahun.join(','), '2025,2026');

  const ikuWadah = db.iku.find(i => i.nama === IKU_WADAH);
  assert.ok(ikuWadah, 'IKU wadah harus dibuat');
  const ikkTanpaInduk = db.ikk.find(i => i.nama === 'IKK Tanpa Induk');
  assert.equal(String(ikkTanpaInduk.iku_id), String(ikuWadah.id));
  const ikkA = db.ikk.find(i => i.nama === 'IKK A');
  const ikuPertama = db.iku.find(i => i.nama === 'IKU Pertama');
  assert.equal(String(ikkA.iku_id), String(ikuPertama.id));

  // Nilai masuk sebagai target; angka 10 dari sheet jadi teks "10".
  const nilai = db.nilai.iku.find(n => String(n.id) === String(ikuPertama.id) && n.tahun === 2025);
  assert.equal(nilai.target, '10');
  assert.equal(nilai.capaian, null);
});

test('impor ulang idempoten dan capaian hasil input operator tidak hilang', async () => {
  const file = `/tmp/opencode/iku-ikk-ulang-${process.pid}.xlsx`;
  XLSX.writeFile(workbookContoh(), file);

  const { db, connect, log } = dbPalsu();
  const pool = { connect };
  const pertama = await imporIkuIkkenstra(pool, file);

  // Operator mengisi capaian lewat UI.
  const nilai = db.nilai.iku[0];
  nilai.capaian = '9.5';

  const kedua = await imporIkuIkkenstra(pool, file);

  assert.equal(pertama.opdBaru, 1);
  assert.equal(kedua.opdBaru, 0, 'OPD tidak boleh diduplikasi');
  assert.equal(kedua.ikuBaru, 0, 'IKU tidak boleh diduplikasi');
  assert.equal(kedua.ikkBaru, 0, 'IKK tidak boleh diduplikasi');
  assert.equal(db.opd.length, 1);
  assert.equal(db.iku.length, 3);
  assert.equal(db.ikk.length, 3);
  assert.equal(db.nilai.iku.length, 4); // 2 IKU sheet × 2 tahun
  assert.equal(db.nilai.iku[0].target, '10');
  assert.equal(db.nilai.iku[0].capaian, '9.5', 'capaian operator harus bertahan');

  // Query nilai hanya menimpa target, bukan capaian.
  const qNilai = log.find(s => s.startsWith('INSERT INTO bank_data_iku_nilai'));
  assert.match(qNilai, /DO UPDATE SET target = EXCLUDED\.target/);
  assert.doesNotMatch(qNilai, /capaian\s*=/);
});
