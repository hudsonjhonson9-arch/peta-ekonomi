import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAFTAR_KECAMATAN_5312,
  DAFTAR_DESA_5312,
  daftarWilayahUntukLevel,
  normalisasiKodeWilayah,
  ekstrakSatuanField,
  defaultAgregasiUntukSatuan,
  agregasiNilaiWilayah,
  kategoriPrioritasDariSkor,
  hitungSkorKomposit,
  validasiTitikPayload,
} from './spasial-scoring.js';

test('DAFTAR_KECAMATAN_5312 memuat tepat 6 kecamatan Kabupaten Sumba Barat', () => {
  assert.equal(DAFTAR_KECAMATAN_5312.length, 6);
  const byKode = Object.fromEntries(DAFTAR_KECAMATAN_5312.map((k) => [k.kode, k.nama]));
  assert.deepEqual(byKode, {
    '53.12.04': 'Tana Righu',
    '53.12.10': 'Loli',
    '53.12.11': 'Wanokaka',
    '53.12.12': 'Lamboya',
    '53.12.15': 'Kota Waikabubak',
    '53.12.18': 'Laboya Barat',
  });
});

test('normalisasiKodeWilayah memetakan kode lama, 10-digit desa, nama kecamatan, dan passthrough desa', () => {
  // 10-digit desa -> kecamatan
  assert.equal(normalisasiKodeWilayah('53.12.15.1001', '', 'kecamatan'), '53.12.15');
  assert.equal(normalisasiKodeWilayah('5312122003', '', 'kecamatan'), '53.12.12');

  // Kode lama -> kode Kemendagri sekarang
  assert.equal(normalisasiKodeWilayah('53.12.01', '', 'kecamatan'), '53.12.15');
  assert.equal(normalisasiKodeWilayah('53.12.02', '', 'kecamatan'), '53.12.10');
  assert.equal(normalisasiKodeWilayah('53.12.03', '', 'kecamatan'), '53.12.11');
  assert.equal(normalisasiKodeWilayah('53.12.05', '', 'kecamatan'), '53.12.12');
  assert.equal(normalisasiKodeWilayah('53.12.06', '', 'kecamatan'), '53.12.18');

  // Nama kecamatan (termasuk varian ejaan)
  assert.equal(normalisasiKodeWilayah('', 'Tana Righu', 'kecamatan'), '53.12.04');
  assert.equal(normalisasiKodeWilayah('', 'Kecamatan Wanukaka', 'kecamatan'), '53.12.11');
  assert.equal(normalisasiKodeWilayah('', 'Laboya Barat', 'kecamatan'), '53.12.18');
  assert.equal(normalisasiKodeWilayah('', 'Lamboya', 'kecamatan'), '53.12.12');
  assert.equal(normalisasiKodeWilayah('', 'Kota Waikabubak', 'kecamatan'), '53.12.15');
  assert.equal(normalisasiKodeWilayah('', 'Loli', 'kecamatan'), '53.12.10');

  // Tidak valid / level kabupaten -> null
  assert.equal(normalisasiKodeWilayah('53.12', 'Kab. Sumba Barat', 'kecamatan'), null);
  assert.equal(normalisasiKodeWilayah('', '', 'kecamatan'), null);

  // Passthrough level desa
  assert.equal(normalisasiKodeWilayah('53.12.15.1001', '', 'desa'), '53.12.15.1001');
  assert.equal(normalisasiKodeWilayah('5312151001', '', 'desa'), '53.12.15.1001');
  assert.equal(normalisasiKodeWilayah('53.12.15', '', 'desa'), null);
});

test('defaultAgregasiUntukSatuan memilih avg untuk rasio/persen/indeks/prevalensi dan sum untuk jumlah', () => {
  assert.equal(defaultAgregasiUntukSatuan('%'), 'avg');
  assert.equal(defaultAgregasiUntukSatuan('Persen'), 'avg');
  assert.equal(defaultAgregasiUntukSatuan('Rasio'), 'avg');
  assert.equal(defaultAgregasiUntukSatuan('Indeks'), 'avg');
  assert.equal(defaultAgregasiUntukSatuan('Prevalensi (%)'), 'avg');
  assert.equal(defaultAgregasiUntukSatuan('Jiwa'), 'sum');
  assert.equal(defaultAgregasiUntukSatuan('Unit'), 'sum');
  assert.equal(defaultAgregasiUntukSatuan(''), 'sum');
});

test('agregasiNilaiWilayah mendukung avg, latest, sum, desimal koma Indonesia, filter periode, dan mengabaikan non-numerik', () => {
  const rows = [
    { wilayah_kode: '53.12.12', periode: 'TW1', tahun: 2026, data: { stunting: '20,5' } },
    { wilayah_kode: '53.12.12', periode: 'TW2', tahun: 2026, data: { stunting: '29,5' } },
    { wilayah_kode: '53.12.12', periode: 'TW3', tahun: 2026, data: { stunting: 'N/A' } },
    { wilayah_kode: '53.12.01', periode: 'TW1', tahun: 2026, data: { stunting: '12,4' } },
    { wilayah_kode: '53.12.04.2001', periode: 'TW1', tahun: 2026, data: { stunting: 18 } },
    { wilayah_kode: '53.12.04.2002', periode: 'TW1', tahun: 2026, data: { stunting: 22 } },
  ];

  const avg = agregasiNilaiWilayah(rows, { fieldKey: 'stunting', agregasi: 'avg', level: 'kecamatan' });
  assert.equal(avg['53.12.12'], 25);
  assert.equal(avg['53.12.15'], 12.4);
  assert.equal(avg['53.12.04'], 20);

  const latest = agregasiNilaiWilayah(rows, { fieldKey: 'stunting', agregasi: 'latest', level: 'kecamatan' });
  assert.equal(latest['53.12.12'], 29.5);

  const sum = agregasiNilaiWilayah(rows, { fieldKey: 'stunting', agregasi: 'sum', level: 'kecamatan' });
  assert.equal(sum['53.12.12'], 50);
  assert.equal(sum['53.12.04'], 40);

  const tw1Only = agregasiNilaiWilayah(rows, { fieldKey: 'stunting', agregasi: 'avg', periode: 'TW1', level: 'kecamatan' });
  assert.equal(tw1Only['53.12.12'], 20.5);
});

test('kategoriPrioritasDariSkor memetakan rentang skor sesuai ambang Spec 5.3', () => {
  assert.equal(kategoriPrioritasDariSkor(100), 'sangat_prioritas');
  assert.equal(kategoriPrioritasDariSkor(75), 'sangat_prioritas');
  assert.equal(kategoriPrioritasDariSkor(74.99), 'prioritas');
  assert.equal(kategoriPrioritasDariSkor(50), 'prioritas');
  assert.equal(kategoriPrioritasDariSkor(49.99), 'sedang');
  assert.equal(kategoriPrioritasDariSkor(25), 'sedang');
  assert.equal(kategoriPrioritasDariSkor(24.99), 'rendah');
  assert.equal(kategoriPrioritasDariSkor(0), 'rendah');
});

test('hitungSkorKomposit menangani arah terbalik, nilai sama=50, renormalisasi data kosong, dan peringkat', () => {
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

  assert.equal(hasil.length, 3);
  assert.equal(hasil[0].wilayah_kode, '53.12.12');
  assert.equal(hasil[0].skor_komposit, 100);
  assert.equal(hasil[0].kategori_prioritas, 'sangat_prioritas');
  assert.equal(hasil[0].peringkat, 1);

  assert.equal(hasil[1].wilayah_kode, '53.12.04');
  assert.equal(hasil[1].skor_komposit, 50);
  assert.equal(hasil[1].kategori_prioritas, 'prioritas');
  assert.equal(hasil[1].peringkat, 2);
  assert.equal(hasil[1].rincian.find((r) => r.id === 'air_bersih').skor, null);
  assert.equal(hasil[1].rincian.find((r) => r.id === 'seragam').skor, 50);

  assert.equal(hasil[2].wilayah_kode, '53.12.15');
  assert.equal(hasil[2].skor_komposit, 0);
  assert.equal(hasil[2].kategori_prioritas, 'rendah');
  assert.equal(hasil[2].peringkat, 3);
});

test('validasiTitikPayload memvalidasi field wajib, enum, koordinat, dan tahun', () => {
  const dasar = {
    nama: 'Jalan A',
    kategori: 'infrastruktur_pupr',
    wilayah_kode: '53.12.12',
    lat: -9.63,
    lng: 119.41,
    tahun: 2026,
  };

  const valid = validasiTitikPayload(dasar);
  assert.equal(valid.ok, true);
  assert.equal(valid.data.status_kondisi, 'baik');
  assert.equal(valid.data.klasifikasi, 'terbuka');

  assert.equal(validasiTitikPayload({ ...dasar, nama: '   ' }).ok, false);
  assert.equal(validasiTitikPayload({ ...dasar, kategori: 'invalid' }).ok, false);
  assert.equal(validasiTitikPayload({ ...dasar, status_kondisi: 'hancur' }).ok, false);
  assert.equal(validasiTitikPayload({ ...dasar, klasifikasi: 'rahasia' }).ok, false);
  assert.equal(validasiTitikPayload({ ...dasar, wilayah_kode: '99.99.99' }).ok, false);
  assert.equal(validasiTitikPayload({ ...dasar, lat: -11.1 }).ok, false);
  assert.equal(validasiTitikPayload({ ...dasar, lat: 6.1 }).ok, false);
  assert.equal(validasiTitikPayload({ ...dasar, lng: 94.9 }).ok, false);
  assert.equal(validasiTitikPayload({ ...dasar, lng: 141.1 }).ok, false);
  assert.equal(validasiTitikPayload({ ...dasar, tahun: 1999 }).ok, false);
  assert.equal(validasiTitikPayload({ ...dasar, tahun: 2101 }).ok, false);

  const denganOpsi = validasiTitikPayload({
    ...dasar,
    wilayah_kode: '53.12.01',
    status_kondisi: 'rusak_berat',
    klasifikasi: 'terbatas',
    nilai_kuantitatif: '12,5',
  });
  assert.equal(denganOpsi.ok, true);
  assert.equal(denganOpsi.data.wilayah_kode, '53.12.15');
  assert.equal(denganOpsi.data.nilai_kuantitatif, 12.5);
});

test('DAFTAR_DESA_5312 memuat tepat 74 desa/kelurahan terurut berdasarkan kode dengan metadata kecamatan', () => {
  assert.equal(DAFTAR_DESA_5312.length, 74);
  for (let i = 1; i < DAFTAR_DESA_5312.length; i++) {
    assert.ok(
      DAFTAR_DESA_5312[i - 1].kode.localeCompare(DAFTAR_DESA_5312[i].kode) < 0,
      'DAFTAR_DESA_5312 harus terurut naik berdasarkan kode'
    );
  }
  const wailiang = DAFTAR_DESA_5312.find((d) => d.kode === '53.12.15.1001');
  assert.deepEqual(wailiang, {
    kode: '53.12.15.1001',
    nama: 'Wailiang',
    kecamatan_kode: '53.12.15',
    kecamatan_nama: 'Kota Waikabubak',
  });
  assert.equal(daftarWilayahUntukLevel('desa').length, 74);
  assert.equal(daftarWilayahUntukLevel('kecamatan').length, 6);
  assert.equal(daftarWilayahUntukLevel().length, 6);
});

test('normalisasiKodeWilayah mode desa memetakan kode 10-digit dan mencocokkan nama desa/kelurahan', () => {
  assert.equal(normalisasiKodeWilayah('53.12.04.2001', '', 'desa'), '53.12.04.2001');
  assert.equal(normalisasiKodeWilayah('5312042001', '', 'desa'), '53.12.04.2001');
  assert.equal(normalisasiKodeWilayah('', 'Wailiang', 'desa'), '53.12.15.1001');
  assert.equal(normalisasiKodeWilayah('', 'Kel. Kampung Baru', 'desa'), '53.12.15.1003');
  assert.equal(normalisasiKodeWilayah('', 'Desa Loko Ry', 'desa'), '53.12.04.2001');
  assert.equal(normalisasiKodeWilayah('Harona Kalla', '', 'desa'), '53.12.18.2004');
  assert.equal(normalisasiKodeWilayah('53.12.15', '', 'desa'), null);
  assert.equal(normalisasiKodeWilayah('', 'Desa Tidak Ada', 'desa'), null);
});

test('ekstrakSatuanField mengekstrak satuan bertanda kurung dari label field dan fallback ke satuan dataset', () => {
  assert.equal(ekstrakSatuanField('Jumlah Penduduk Miskin (Jiwa)', '%'), 'Jiwa');
  assert.equal(ekstrakSatuanField('Persentase Stunting (%)', 'Jiwa'), '%');
  assert.equal(ekstrakSatuanField('Akses Air Layak (Persen)', 'Unit'), 'Persen');
  assert.equal(ekstrakSatuanField('Panjang Jalan Mantap (Km)', 'Unit'), 'Km');
  assert.equal(ekstrakSatuanField('Luas Lahan Sawah (Ha)', 'Ton'), 'Ha');
  assert.equal(ekstrakSatuanField('Jumlah KK Miskin (P3KE) (KK)', '%'), 'KK');
  assert.equal(ekstrakSatuanField('Jumlah Penduduk Miskin (P3KE)', '%'), '%');
  assert.equal(ekstrakSatuanField('Indeks Pembangunan Manusia', 'Indeks'), 'Indeks');
  assert.equal(ekstrakSatuanField('Tanpa Satuan', ''), '');
});
