import test from 'node:test';
import assert from 'node:assert/strict';
import {
  kebutuhan,
  jalurOperatorDiizinkan,
  PUBLIK,
  LOGIN,
  BANKDATA,
  REVIEW,
  ADMIN,
} from './kebijakan.js';
import { daftarkanRuteSpasial } from './spasial-routes.js';

function buatFakeApp() {
  const routes = [];
  const tambah = (method) => (path, ...handlers) => {
    routes.push({ method, path, handler: handlers[handlers.length - 1] });
  };
  const app = {
    get: tambah('GET'),
    post: tambah('POST'),
    put: tambah('PUT'),
    patch: tambah('PATCH'),
    delete: tambah('DELETE'),
  };
  const cari = (method, path) => {
    const found = routes.find((r) => r.method === method && r.path === path);
    assert.ok(found, `Route ${method} ${path} tidak ditemukan`);
    return found.handler;
  };
  return { app, routes, cari };
}

function buatRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
  return res;
}

function buatMockPool(queryFn) {
  return {
    query: async (sql, params) => ({ rows: await queryFn(sql, params) }),
    connect: async () => ({
      query: async (sql, params) => ({ rows: await queryFn(sql, params) }),
      release: () => {},
    }),
  };
}

test('daftarkanRuteSpasial mendaftarkan seluruh 15 endpoint Fase 1 dan level kebijakan akses tepat', () => {
  const { app, routes } = buatFakeApp();
  const queryDB = async () => [];
  daftarkanRuteSpasial(app, buatMockPool(queryDB), queryDB);

  const daftarEkspektasi = [
    ['GET', '/api/spasial/katalog-indikator', '/api/spasial/katalog-indikator', LOGIN],
    ['POST', '/api/spasial/analisis-overlay', '/api/spasial/analisis-overlay', LOGIN],
    ['GET', '/api/spasial/titik', '/api/spasial/titik', LOGIN],
    ['POST', '/api/spasial/titik', '/api/spasial/titik', BANKDATA],
    ['PUT', '/api/spasial/titik/:id', '/api/spasial/titik/12', BANKDATA],
    ['DELETE', '/api/spasial/titik/:id', '/api/spasial/titik/12', BANKDATA],
    ['POST', '/api/spasial/titik/impor', '/api/spasial/titik/impor', BANKDATA],
    ['GET', '/api/spasial/skenario', '/api/spasial/skenario', LOGIN],
    ['GET', '/api/spasial/skenario/:id', '/api/spasial/skenario/5', LOGIN],
    ['POST', '/api/spasial/skenario', '/api/spasial/skenario', REVIEW],
    ['PUT', '/api/spasial/skenario/:id', '/api/spasial/skenario/5', REVIEW],
    ['DELETE', '/api/spasial/skenario/:id', '/api/spasial/skenario/5', ADMIN],
    ['PUT', '/api/spasial/skenario/:id/catatan', '/api/spasial/skenario/5/catatan', REVIEW],
    ['GET', '/api/publik/spasial/katalog', '/api/publik/spasial/katalog', PUBLIK],
    ['GET', '/api/publik/spasial/overlay', '/api/publik/spasial/overlay', PUBLIK],
  ];

  const registered = new Set(routes.map((r) => `${r.method} ${r.path}`));
  assert.equal(routes.length, 15, 'harus mendaftarkan tepat 15 endpoint Fase 1');

  for (const [method, pattern, samplePath, expectedLevel] of daftarEkspektasi) {
    assert.ok(registered.has(`${method} ${pattern}`), `Endpoint ${method} ${pattern} harus terdaftar`);
    assert.equal(
      kebutuhan(method, samplePath),
      expectedLevel,
      `kebutuhan(${method}, ${samplePath}) harus ${expectedLevel}`
    );
  }
});

test('jalurOperatorDiizinkan mengizinkan /api/spasial/* dan /api/pokir/*', () => {
  assert.equal(jalurOperatorDiizinkan('/api/spasial'), true);
  assert.equal(jalurOperatorDiizinkan('/api/spasial/titik'), true);
  assert.equal(jalurOperatorDiizinkan('/api/spasial/skenario/1'), true);
  assert.equal(jalurOperatorDiizinkan('/api/pokir'), true);
  assert.equal(jalurOperatorDiizinkan('/api/pokir/12/verifikasi-opd'), true);
});

test('OPD non-Bapperida mendapat 403 saat PUT/DELETE spasial_titik milik OPD lain', async () => {
  const { app, cari } = buatFakeApp();
  const queryDB = async (sql) => {
    if (sql.includes('FROM spasial_titik') && sql.includes('WHERE id = $1')) {
      return [{ id: 10, opd_id: 22, nama: 'Jembatan A' }];
    }
    return [];
  };
  daftarkanRuteSpasial(app, buatMockPool(queryDB), queryDB);

  const userOpdLain = {
    id: 7,
    username: 'opd_dinkes',
    role: 'Operator Bank Data',
    opd_id: 14,
    opd_nama: 'Dinas Kesehatan',
    opd_scoped: true,
  };

  const putHandler = cari('PUT', '/api/spasial/titik/:id');
  const resPut = buatRes();
  await putHandler(
    {
      params: { id: '10' },
      pengguna: userOpdLain,
      body: {
        nama: 'Ubah Jembatan',
        kategori: 'infrastruktur_pupr',
        wilayah_kode: '53.12.15',
        lat: -9.63,
        lng: 119.41,
        tahun: 2026,
      },
    },
    resPut
  );
  assert.equal(resPut.statusCode, 403);

  const delHandler = cari('DELETE', '/api/spasial/titik/:id');
  const resDel = buatRes();
  await delHandler({ params: { id: '10' }, pengguna: userOpdLain }, resDel);
  assert.equal(resDel.statusCode, 403);
});

test('OPD non-Bapperida mendapat 403 saat GET /api/spasial/skenario/:id untuk skenario draft', async () => {
  const { app, cari } = buatFakeApp();
  const queryDB = async (sql) => {
    if (sql.includes('FROM rkpd_skenario_lokus') && sql.includes('WHERE id = $1')) {
      return [{ id: 5, nama: 'Draft Desk Renja', tahun_rkpd: 2027, status: 'draft', indikator_config: [] }];
    }
    return [];
  };
  daftarkanRuteSpasial(app, buatMockPool(queryDB), queryDB);

  const handler = cari('GET', '/api/spasial/skenario/:id');
  const res = buatRes();
  await handler(
    {
      params: { id: '5' },
      pengguna: {
        id: 8,
        username: 'opd_pupr',
        role: 'Operator Bank Data',
        opd_id: 15,
        opd_nama: 'Dinas PUPR',
        opd_scoped: true,
      },
    },
    res
  );
  assert.equal(res.statusCode, 403);
});

test('Skenario berstatus final menolak edit catatan dan indikator_config dengan 409 kecuali revert ke draft', async () => {
  const { app, cari } = buatFakeApp();
  const skenarioFinal = {
    id: 9,
    nama: 'Lokus RKPD 2027 Final',
    tahun_rkpd: 2027,
    level_wilayah: 'kecamatan',
    deskripsi: 'Final',
    indikator_config: [{ id: 'i1', label: 'Kemiskinan', bobot: 100 }],
    status: 'final',
    is_aktif: true,
  };

  const queryDB = async (sql, params) => {
    if (sql.includes('FROM rkpd_skenario_lokus') && sql.includes('WHERE id = $1')) {
      return [skenarioFinal];
    }
    if (sql.startsWith('UPDATE rkpd_skenario_lokus')) {
      return [{ ...skenarioFinal, status: 'draft' }];
    }
    return [];
  };
  daftarkanRuteSpasial(app, buatMockPool(queryDB), queryDB);

  const reviewer = { id: 2, username: 'reviewer_bapperida', role: 'Reviewer' };

  // 1. PUT /api/spasial/skenario/:id/catatan pada skenario final → 409
  const catatanHandler = cari('PUT', '/api/spasial/skenario/:id/catatan');
  const resCatatan = buatRes();
  await catatanHandler(
    {
      params: { id: '9' },
      pengguna: reviewer,
      body: { wilayah_kode: '53.12.12', catatan_desk: 'Coba ubah saat final' },
    },
    resCatatan
  );
  assert.equal(resCatatan.statusCode, 409);

  // 2. PUT /api/spasial/skenario/:id mengubah indikator_config saat final → 409
  const putHandler = cari('PUT', '/api/spasial/skenario/:id');
  const resPutBlocked = buatRes();
  await putHandler(
    {
      params: { id: '9' },
      pengguna: reviewer,
      body: {
        indikator_config: [{ id: 'i2', label: 'Stunting', bobot: 100 }],
      },
    },
    resPutBlocked
  );
  assert.equal(resPutBlocked.statusCode, 409);

  // 3. PUT /api/spasial/skenario/:id mengembalikan status ke 'draft' → 200
  const resPutRevert = buatRes();
  await putHandler(
    {
      params: { id: '9' },
      pengguna: reviewer,
      body: { status: 'draft' },
    },
    resPutRevert
  );
  assert.equal(resPutRevert.statusCode, 200);
});

test('GET /api/publik/spasial/overlay menolak dataset non-terbuka atau belum disetujui dengan 404', async () => {
  const { app, cari } = buatFakeApp();
  const datasets = {
    1: { id: 1, nama: 'Rahasia', klasifikasi: 'terbatas', status: 'disetujui', satuan: '%' },
    2: { id: 2, nama: 'Belum Verif', klasifikasi: 'terbuka', status: 'draft', satuan: '%' },
  };
  const queryDB = async (sql, params) => {
    if (sql.includes('FROM bank_dataset')) {
      const ds = datasets[Number(params[0])];
      if (!ds) return [];
      if (sql.includes("klasifikasi = 'terbuka'") && sql.includes("status = 'disetujui'")) {
        return ds.klasifikasi === 'terbuka' && ds.status === 'disetujui' ? [ds] : [];
      }
      return [ds];
    }
    return [];
  };
  daftarkanRuteSpasial(app, buatMockPool(queryDB), queryDB);

  const handler = cari('GET', '/api/publik/spasial/overlay');

  const resTerbatas = buatRes();
  await handler({ query: { dataset_id: '1', field_key: 'nilai', tahun: '2025' } }, resTerbatas);
  assert.equal(resTerbatas.statusCode, 404);

  const resDraft = buatRes();
  await handler({ query: { dataset_id: '2', field_key: 'nilai', tahun: '2025' } }, resDraft);
  assert.equal(resDraft.statusCode, 404);
});

test('POST /api/spasial/titik dan POST /api/spasial/titik/impor menolak OPD non-Bapperida menarget opd_id OPD lain dengan 403', async () => {
  const { app, cari } = buatFakeApp();
  const queryDB = async () => [];
  daftarkanRuteSpasial(app, buatMockPool(queryDB), queryDB);

  const opdDinkes = {
    id: 7,
    nama: 'Operator Dinkes',
    role: 'Operator Bank Data',
    opd_id: 14,
    opd_nama: 'Dinas Kesehatan',
    opd_scoped: true,
  };

  const payloadOpdLain = {
    opd_id: 22,
    nama: 'Titik Milik PUPR',
    kategori: 'infrastruktur_pupr',
    wilayah_kode: '53.12.15',
    lat: -9.63,
    lng: 119.41,
    tahun: 2026,
  };

  const postHandler = cari('POST', '/api/spasial/titik');
  const resPost = buatRes();
  await postHandler({ pengguna: opdDinkes, body: payloadOpdLain }, resPost);
  assert.equal(resPost.statusCode, 403);

  const imporHandler = cari('POST', '/api/spasial/titik/impor');
  const resImpor = buatRes();
  await imporHandler({ pengguna: opdDinkes, body: { items: [payloadOpdLain] } }, resImpor);
  assert.equal(resImpor.statusCode, 403);
});

test('GET /api/spasial/skenario membatasi OPD non-Bapperida hanya ke status final dan mengizinkan draft untuk Bapperida', async () => {
  const { app, cari } = buatFakeApp();
  const capturedQueries = [];
  const queryDB = async (sql, params) => {
    capturedQueries.push({ sql, params });
    return [];
  };
  daftarkanRuteSpasial(app, buatMockPool(queryDB), queryDB);

  const handler = cari('GET', '/api/spasial/skenario');

  // Non-Bapperida meskipun meminta ?status=draft tetap dipaksa status = 'final'
  const resOpd = buatRes();
  await handler(
    {
      query: { status: 'draft' },
      pengguna: {
        id: 8,
        nama: 'Operator PUPR',
        role: 'Operator Bank Data',
        opd_id: 15,
        opd_nama: 'Dinas PUPR',
        opd_scoped: true,
      },
    },
    resOpd
  );
  assert.equal(resOpd.statusCode, 200);
  assert.ok(
    capturedQueries[0].sql.includes("status = 'final'"),
    'OPD non-Bapperida harus selalu difilter ke status = final'
  );

  // Bapperida (Reviewer) boleh meminta ?status=draft
  const resBapperida = buatRes();
  await handler(
    {
      query: { status: 'draft' },
      pengguna: { id: 2, nama: 'Reviewer Bapperida', role: 'Reviewer' },
    },
    resBapperida
  );
  assert.equal(resBapperida.statusCode, 200);
  assert.ok(
    !capturedQueries[1].sql.includes("status = 'final'"),
    'Bapperida tidak boleh dipaksa ke status = final saat meminta draft'
  );
  assert.ok(
    capturedQueries[1].params.includes('draft'),
    'Query Bapperida harus meneruskan filter status draft'
  );
});

test('POST dan PUT /api/spasial/skenario dengan is_aktif=true menonaktifkan is_aktif lain pada tahun_rkpd yang sama dalam transaksi', async () => {
  const { app, cari } = buatFakeApp();
  const txLog = [];

  const queryDB = async (sql) => {
    if (sql.includes('FROM rkpd_skenario_lokus') && sql.includes('WHERE id = $1')) {
      return [
        {
          id: 11,
          nama: 'Skenario B',
          tahun_rkpd: 2027,
          level_wilayah: 'kecamatan',
          deskripsi: null,
          indikator_config: [],
          status: 'draft',
          is_aktif: false,
        },
      ];
    }
    return [];
  };

  const mockPool = {
    query: async (sql, params) => ({ rows: await queryDB(sql, params) }),
    connect: async () => ({
      query: async (sql, params = []) => {
        txLog.push({ sql: sql.trim().replace(/\s+/g, ' '), params });
        if (sql.includes('INSERT INTO rkpd_skenario_lokus')) {
          return { rows: [{ id: 10, nama: 'Skenario A', tahun_rkpd: 2027, is_aktif: true, status: 'draft' }] };
        }
        if (sql.includes('UPDATE rkpd_skenario_lokus') && sql.includes('RETURNING *')) {
          return { rows: [{ id: 11, nama: 'Skenario B', tahun_rkpd: 2027, is_aktif: true, status: 'draft' }] };
        }
        return { rows: [] };
      },
      release: () => {},
    }),
  };

  daftarkanRuteSpasial(app, mockPool, queryDB);
  const reviewer = { id: 2, nama: 'Reviewer Bapperida', role: 'Reviewer' };

  // 1. POST dengan is_aktif: true
  const postHandler = cari('POST', '/api/spasial/skenario');
  const resPost = buatRes();
  await postHandler(
    {
      pengguna: reviewer,
      body: { nama: 'Skenario A', tahun_rkpd: 2027, is_aktif: true },
    },
    resPost
  );
  assert.equal(resPost.statusCode, 201);
  assert.equal(txLog[0].sql, 'BEGIN');
  assert.ok(
    txLog[1].sql.includes('UPDATE rkpd_skenario_lokus SET is_aktif = FALSE') &&
      txLog[1].sql.includes('WHERE tahun_rkpd = $1'),
    'POST harus menonaktifkan is_aktif lain untuk tahun_rkpd yang sama'
  );
  assert.deepEqual(txLog[1].params, [2027]);
  assert.equal(txLog[txLog.length - 1].sql, 'COMMIT');

  // 2. PUT dengan is_aktif: true
  txLog.length = 0;
  const putHandler = cari('PUT', '/api/spasial/skenario/:id');
  const resPut = buatRes();
  await putHandler(
    {
      params: { id: '11' },
      pengguna: reviewer,
      body: { is_aktif: true },
    },
    resPut
  );
  assert.equal(resPut.statusCode, 200);
  assert.equal(txLog[0].sql, 'BEGIN');
  assert.ok(
    txLog[1].sql.includes('UPDATE rkpd_skenario_lokus SET is_aktif = FALSE') &&
      txLog[1].sql.includes('WHERE tahun_rkpd = $1 AND id <> $2'),
    'PUT harus menonaktifkan is_aktif lain untuk tahun_rkpd yang sama selain id sendiri'
  );
  assert.deepEqual(txLog[1].params, [2027, 11]);
  assert.equal(txLog[txLog.length - 1].sql, 'COMMIT');
});

test('POST /api/spasial/analisis-overlay mendukung sumber pokir (jumlah & pagu), sertakan_pokir, keselarasan lokus, dan isolasi OPD', async () => {
  const { app, cari } = buatFakeApp();
  const capturedQueries = [];

  const pokirMockRows = [
    {
      id: 101,
      kode_pokir: 'PKR-2027-001',
      tahun_rkpd: 2027,
      judul_usulan: 'Peningkatan Jalan Lamboya',
      uraian: 'Pengaspalan 2 km',
      nama_pengusul: 'Budi Santoso',
      fraksi: 'Fraksi A',
      dapil: 'Dapil 1',
      opd_tujuan_id: 15,
      opd_nama: 'Dinas PUPR',
      wilayah_kode: '53.12.12',
      nama_desa_kelurahan: 'Watu Karere',
      alamat_lokasi: 'Ruas Watu Karere',
      lat: -9.71,
      lng: 119.36,
      volume: 2,
      satuan: 'km',
      pagu_indikatif: 500000000,
      status: 'verifikasi_opd',
    },
    {
      id: 102,
      kode_pokir: 'PKR-2027-002',
      tahun_rkpd: 2027,
      judul_usulan: 'Irigasi Lamboya',
      uraian: 'Saluran sekunder',
      nama_pengusul: 'Siti Aminah',
      fraksi: 'Fraksi B',
      dapil: 'Dapil 1',
      opd_tujuan_id: 15,
      opd_nama: 'Dinas PUPR',
      wilayah_kode: '53.12.12',
      nama_desa_kelurahan: 'Ringu Rara',
      alamat_lokasi: null,
      lat: null,
      lng: null,
      volume: 1,
      satuan: 'paket',
      pagu_indikatif: 300000000,
      status: 'usulan_masuk',
    },
    {
      id: 103,
      kode_pokir: 'PKR-2027-003',
      tahun_rkpd: 2027,
      judul_usulan: 'Posyandu Tana Righu',
      uraian: 'Rehabilitasi gedung',
      nama_pengusul: 'Yohanes',
      fraksi: 'Fraksi C',
      dapil: 'Dapil 2',
      opd_tujuan_id: 14,
      opd_nama: 'Dinas Kesehatan',
      wilayah_kode: '53.12.04',
      nama_desa_kelurahan: 'Malata',
      alamat_lokasi: 'Desa Malata',
      lat: -9.45,
      lng: 119.42,
      volume: 1,
      satuan: 'unit',
      pagu_indikatif: 100000000,
      status: 'telaah_bapperida',
    },
  ];

  const queryDB = async (sql, params = []) => {
    capturedQueries.push({ sql, params });
    if (sql.includes('FROM pokir_usulan')) {
      const hasOpdFilter = sql.includes('opd_tujuan_id =');
      if (hasOpdFilter) {
        const opdId = params[params.length - 1];
        return pokirMockRows.filter((r) => r.opd_tujuan_id === Number(opdId));
      }
      return pokirMockRows;
    }
    return [];
  };

  daftarkanRuteSpasial(app, buatMockPool(queryDB), queryDB);
  const handler = cari('POST', '/api/spasial/analisis-overlay');

  // 1. Bapperida: sumber pokir (jumlah & pagu) + sertakan_pokir: true
  const resBapperida = buatRes();
  await handler(
    {
      pengguna: { id: 2, nama: 'Reviewer Bapperida', role: 'Reviewer' },
      body: {
        tahun: 2027,
        level_wilayah: 'kecamatan',
        sertakan_pokir: true,
        indikator_config: [
          {
            id: 'pokir_jumlah',
            label: 'Jumlah Usulan POKIR',
            sumber: 'pokir',
            metrik_pokir: 'jumlah',
            arah: 'tinggi_prioritas',
            bobot: 50,
          },
          {
            id: 'pokir_pagu',
            label: 'Pagu Indikatif POKIR',
            sumber: 'pokir',
            metrik_pokir: 'pagu',
            arah: 'tinggi_prioritas',
            bobot: 50,
          },
        ],
      },
    },
    resBapperida
  );

  assert.equal(resBapperida.statusCode, 200);
  const lamboya = resBapperida.body.wilayah.find((w) => w.wilayah_kode === '53.12.12');
  const tanaRighu = resBapperida.body.wilayah.find((w) => w.wilayah_kode === '53.12.04');
  assert.equal(lamboya.skor_komposit, 100);
  assert.equal(lamboya.kategori_prioritas, 'sangat_prioritas');
  assert.equal(tanaRighu.skor_komposit, 0);
  assert.equal(tanaRighu.kategori_prioritas, 'rendah');

  // pokir_titik hanya menyertakan baris yang memiliki koordinat lat/lng valid
  assert.equal(resBapperida.body.pokir_titik.length, 2);
  const titikLamboya = resBapperida.body.pokir_titik.find((p) => p.kode_pokir === 'PKR-2027-001');
  const titikTanaRighu = resBapperida.body.pokir_titik.find((p) => p.kode_pokir === 'PKR-2027-003');
  assert.equal(titikLamboya.kategori, 'pokir_dprd');
  assert.equal(titikLamboya.keselarasan_lokus, 'selaras_tinggi');
  assert.equal(titikTanaRighu.keselarasan_lokus, 'belum_selaras');

  // pokir_ringkasan tetap menghitung seluruh POKIR (termasuk yang tanpa koordinat)
  assert.equal(resBapperida.body.pokir_ringkasan['53.12.12'].jumlah, 2);
  assert.equal(resBapperida.body.pokir_ringkasan['53.12.12'].total_pagu, 800000000);
  assert.equal(resBapperida.body.pokir_ringkasan['53.12.12'].keselarasan_lokus, 'selaras_tinggi');
  assert.equal(resBapperida.body.pokir_ringkasan['53.12.04'].jumlah, 1);
  assert.equal(resBapperida.body.pokir_ringkasan['53.12.04'].total_pagu, 100000000);

  // 2. Non-Bapperida (Dinas Kesehatan, opd_id=14): hanya menerima POKIR milik OPD-nya
  capturedQueries.length = 0;
  const resOpd = buatRes();
  await handler(
    {
      pengguna: {
        id: 7,
        nama: 'Operator Dinkes',
        role: 'Operator Bank Data',
        opd_id: 14,
        opd_nama: 'Dinas Kesehatan',
        opd_scoped: true,
      },
      body: {
        tahun: 2027,
        sertakan_pokir: true,
        indikator_config: [
          {
            id: 'pokir_jumlah',
            label: 'Jumlah Usulan POKIR',
            sumber: 'pokir',
            metrik_pokir: 'jumlah',
            arah: 'tinggi_prioritas',
            bobot: 100,
          },
        ],
      },
    },
    resOpd
  );

  assert.equal(resOpd.statusCode, 200);
  assert.equal(resOpd.body.pokir_titik.length, 1);
  assert.equal(resOpd.body.pokir_titik[0].kode_pokir, 'PKR-2027-003');
  assert.ok(
    capturedQueries.some((q) => q.sql.includes('FROM pokir_usulan') && q.sql.includes('opd_tujuan_id =')),
    'Non-Bapperida wajib difilter berdasarkan opd_tujuan_id'
  );
});

test('POST /api/spasial/analisis-overlay level_wilayah desa mengembalikan 74 desa beserta kecamatan dan memakai ekstrakSatuanField untuk agregasi default', async () => {
  const { app, cari } = buatFakeApp();
  const queryDB = async (sql) => {
    if (sql.includes('FROM bank_dataset WHERE id = $1')) {
      return [{ id: 20, opd_id: 14, satuan: '%', klasifikasi: 'terbuka', status: 'disetujui' }];
    }
    if (sql.includes('FROM bank_dataset_field')) {
      return [{ label: 'Jumlah Penduduk Miskin (Jiwa)' }];
    }
    if (sql.includes('FROM bank_dataset_row')) {
      return [
        { wilayah_kode: '53.12.15.1001', tahun: 2026, periode: 'TW1', data: { jml_miskin: 100 } },
        { wilayah_kode: '53.12.15.1001', tahun: 2026, periode: 'TW2', data: { jml_miskin: 150 } },
        { wilayah_kode: '53.12.04.2001', tahun: 2026, periode: 'TW1', data: { jml_miskin: 50 } },
      ];
    }
    return [];
  };

  daftarkanRuteSpasial(app, buatMockPool(queryDB), queryDB);
  const handler = cari('POST', '/api/spasial/analisis-overlay');
  const res = buatRes();

  await handler(
    {
      pengguna: { id: 2, nama: 'Reviewer Bapperida', role: 'Reviewer' },
      body: {
        tahun: 2026,
        level_wilayah: 'desa',
        indikator_config: [
          {
            id: 'kemiskinan_jiwa',
            label: 'Jumlah Penduduk Miskin (Jiwa)',
            sumber: 'dataset',
            dataset_id: 20,
            field_key: 'jml_miskin',
            arah: 'tinggi_prioritas',
            bobot: 100,
          },
        ],
      },
    },
    res
  );

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.wilayah.length, 74);
  assert.equal(res.body.ringkasan.total_wilayah, 74);

  const wailiang = res.body.wilayah.find((w) => w.wilayah_kode === '53.12.15.1001');
  assert.ok(wailiang);
  assert.equal(wailiang.nama_wilayah, 'Wailiang');
  assert.equal(wailiang.kecamatan_kode, '53.12.15');
  assert.equal(wailiang.kecamatan_nama, 'Kota Waikabubak');
  // Karena field label "(Jiwa)" -> satuanEfektif "Jiwa" -> agregasi default "sum" (100 + 150 = 250, bukan avg 125)
  assert.equal(wailiang.rincian[0].nilai_mentah, 250);
  assert.equal(wailiang.skor_komposit, 100);
});

test('GET /api/publik/spasial/katalog dan /api/publik/spasial/overlay mengekstrak satuan field dan mendukung level_wilayah desa (74 baris)', async () => {
  const { app, cari } = buatFakeApp();
  const queryDB = async (sql) => {
    if (sql.includes('d.id AS dataset_id') && sql.includes('FROM bank_dataset d')) {
      return [
        {
          dataset_id: 30,
          nama_dataset: 'Data Kemiskinan',
          opd_id: 14,
          opd_nama: 'Dinas Sosial',
          satuan: '%',
          frekuensi: 'Tahunan',
          field_key: 'jml_miskin',
          field_label: 'Jumlah Penduduk Miskin (Jiwa)',
          tipe_data: 'angka',
          urutan: 1,
        },
        {
          dataset_id: 30,
          nama_dataset: 'Data Kemiskinan',
          opd_id: 14,
          opd_nama: 'Dinas Sosial',
          satuan: '%',
          frekuensi: 'Tahunan',
          field_key: 'persen_miskin',
          field_label: 'Persentase Penduduk Miskin (%)',
          tipe_data: 'desimal',
          urutan: 2,
        },
      ];
    }
    if (sql.includes('FROM bank_dataset d') && sql.includes('WHERE d.id = $1')) {
      return [
        {
          id: 30,
          nama: 'Data Kemiskinan',
          satuan: '%',
          klasifikasi: 'terbuka',
          status: 'disetujui',
          opd_nama: 'Dinas Sosial',
        },
      ];
    }
    if (sql.includes('FROM bank_dataset_field')) {
      return [{ nama_field: 'jml_miskin', label: 'Jumlah Penduduk Miskin (Jiwa)' }];
    }
    if (sql.includes('FROM bank_dataset_row')) {
      return [
        { wilayah_kode: '53.12.15.1001', tahun: 2026, periode: 'TW1', data: { jml_miskin: 40 } },
        { wilayah_kode: '53.12.15.1001', tahun: 2026, periode: 'TW2', data: { jml_miskin: 60 } },
      ];
    }
    return [];
  };

  daftarkanRuteSpasial(app, buatMockPool(queryDB), queryDB);

  // 1. Katalog publik
  const katalogHandler = cari('GET', '/api/publik/spasial/katalog');
  const resKatalog = buatRes();
  await katalogHandler({ query: {} }, resKatalog);
  assert.equal(resKatalog.statusCode, 200);
  const indJiwa = resKatalog.body.indikator.find((i) => i.field_key === 'jml_miskin');
  const indPersen = resKatalog.body.indikator.find((i) => i.field_key === 'persen_miskin');
  assert.equal(indJiwa.satuan, 'Jiwa');
  assert.equal(indJiwa.default_agregasi, 'sum');
  assert.equal(indPersen.satuan, '%');
  assert.equal(indPersen.default_agregasi, 'avg');

  // 2. Overlay publik mode desa
  const overlayHandler = cari('GET', '/api/publik/spasial/overlay');
  const resOverlay = buatRes();
  await overlayHandler(
    {
      query: {
        dataset_id: '30',
        field_key: 'jml_miskin',
        tahun: '2026',
        level_wilayah: 'desa',
      },
    },
    resOverlay
  );
  assert.equal(resOverlay.statusCode, 200);
  assert.equal(resOverlay.body.dataset.satuan, 'Jiwa');
  assert.equal(resOverlay.body.dataset.field_label, 'Jumlah Penduduk Miskin (Jiwa)');
  assert.equal(resOverlay.body.wilayah.length, 74);
  const wailiang = resOverlay.body.wilayah.find((w) => w.wilayah_kode === '53.12.15.1001');
  assert.deepEqual(wailiang, {
    wilayah_kode: '53.12.15.1001',
    nama_wilayah: 'Wailiang',
    kecamatan_kode: '53.12.15',
    kecamatan_nama: 'Kota Waikabubak',
    nilai: 100,
  });
});
