import test from 'node:test';
import assert from 'node:assert/strict';
import {
  kebutuhan,
  LOGIN,
  BANKDATA,
  REVIEW,
  ADMIN,
} from './kebijakan.js';
import {
  STATUS_POKIR_VALID,
  validasiPokirPayload,
  validasiTransisiPokir,
  hitungKeselarasanPokir,
  formatKodePokir,
} from './pokir-logic.js';
import { daftarkanRutePokir } from './pokir-routes.js';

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
  return {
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

const USER_OPD_PUPR = {
  id: 11,
  nama: 'Operator PUPR',
  role: 'Operator Bank Data',
  opd_id: 22,
  opd_nama: 'Dinas PUPR',
  opd_scoped: true,
};

const USER_OPD_DINKES = {
  id: 12,
  nama: 'Operator Dinkes',
  role: 'Operator Bank Data',
  opd_id: 14,
  opd_nama: 'Dinas Kesehatan',
  opd_scoped: true,
};

const USER_BAPPERIDA = {
  id: 1,
  nama: 'Reviewer Bapperida',
  role: 'Reviewer',
  opd_id: 9,
  opd_nama: 'BAPPERIDA',
};

test('daftarkanRutePokir mendaftarkan seluruh 9 endpoint Fase 2 dan level kebijakan akses tepat', () => {
  const { app, routes } = buatFakeApp();
  const queryDB = async () => [];
  daftarkanRutePokir(app, buatMockPool(queryDB), queryDB);

  const daftarEkspektasi = [
    ['GET', '/api/pokir', '/api/pokir', LOGIN],
    ['GET', '/api/pokir/ringkasan', '/api/pokir/ringkasan', LOGIN],
    ['GET', '/api/pokir/:id/riwayat', '/api/pokir/7/riwayat', LOGIN],
    ['POST', '/api/pokir', '/api/pokir', BANKDATA],
    ['PUT', '/api/pokir/:id', '/api/pokir/7', BANKDATA],
    ['POST', '/api/pokir/impor', '/api/pokir/impor', BANKDATA],
    ['PATCH', '/api/pokir/:id/verifikasi-opd', '/api/pokir/7/verifikasi-opd', BANKDATA],
    ['PATCH', '/api/pokir/:id/status', '/api/pokir/7/status', REVIEW],
    ['DELETE', '/api/pokir/:id', '/api/pokir/7', ADMIN],
  ];

  const registered = new Set(routes.map((r) => `${r.method} ${r.path}`));
  assert.equal(routes.length, 9, 'harus mendaftarkan tepat 9 endpoint Fase 2');

  for (const [method, pattern, samplePath, expectedLevel] of daftarEkspektasi) {
    assert.ok(registered.has(`${method} ${pattern}`), `Endpoint ${method} ${pattern} harus terdaftar`);
    assert.equal(
      kebutuhan(method, samplePath),
      expectedLevel,
      `kebutuhan(${method}, ${samplePath}) harus ${expectedLevel}`
    );
  }
});

test('validasiTransisiPokir mengizinkan alur resmi + reopen dan menolak lompatan/tanpa catatan', () => {
  assert.deepEqual(STATUS_POKIR_VALID, [
    'usulan_masuk',
    'telaah_bapperida',
    'verifikasi_opd',
    'diakomodir_rkpd',
    'ditunda',
    'ditolak',
  ]);

  // Alur maju sah
  assert.equal(validasiTransisiPokir('usulan_masuk', 'telaah_bapperida', '').ok, true);
  assert.equal(validasiTransisiPokir('telaah_bapperida', 'verifikasi_opd', '').ok, true);
  assert.equal(validasiTransisiPokir('verifikasi_opd', 'diakomodir_rkpd', '').ok, true);
  assert.equal(validasiTransisiPokir('verifikasi_opd', 'ditunda', 'Menunggu kesiapan lahan').ok, true);
  assert.equal(validasiTransisiPokir('verifikasi_opd', 'ditolak', 'Duplikasi kegiatan eksisting').ok, true);

  // Reopen sah dari status akhir -> telaah_bapperida dengan catatan wajib
  const r1 = validasiTransisiPokir('ditunda', 'telaah_bapperida', 'Lahan sudah dibebaskan');
  assert.equal(r1.ok, true);
  assert.equal(r1.status_baru, 'telaah_bapperida');
  assert.equal(r1.is_reopen, true);

  const r2 = validasiTransisiPokir('ditolak', 'reopen', 'Ada usulan revisi lokus');
  assert.equal(r2.ok, true);
  assert.equal(r2.status_baru, 'telaah_bapperida');
  assert.equal(r2.is_reopen, true);

  const r3 = validasiTransisiPokir('diakomodir_rkpd', 'reopen', 'Penyesuaian pagu RKPD');
  assert.equal(r3.ok, true);
  assert.equal(r3.status_baru, 'telaah_bapperida');

  // Tolak ditunda/ditolak/reopen tanpa catatan
  const noCatDitunda = validasiTransisiPokir('verifikasi_opd', 'ditunda', '   ');
  assert.equal(noCatDitunda.ok, false);
  assert.equal(noCatDitunda.status, 400);

  const noCatDitolak = validasiTransisiPokir('verifikasi_opd', 'ditolak', '');
  assert.equal(noCatDitolak.ok, false);
  assert.equal(noCatDitolak.status, 400);

  const noCatReopen = validasiTransisiPokir('ditolak', 'telaah_bapperida', '');
  assert.equal(noCatReopen.ok, false);
  assert.equal(noCatReopen.status, 400);

  const noCatReopenAlias = validasiTransisiPokir('ditunda', 'reopen', null);
  assert.equal(noCatReopenAlias.ok, false);
  assert.equal(noCatReopenAlias.status, 400);

  // Tolak lompatan status tidak sah
  assert.equal(validasiTransisiPokir('usulan_masuk', 'verifikasi_opd', 'lompat').ok, false);
  assert.equal(validasiTransisiPokir('usulan_masuk', 'diakomodir_rkpd', 'lompat').ok, false);
  assert.equal(validasiTransisiPokir('telaah_bapperida', 'diakomodir_rkpd', 'lompat').ok, false);
  assert.equal(validasiTransisiPokir('verifikasi_opd', 'usulan_masuk', 'mundur').ok, false);
  assert.equal(validasiTransisiPokir('usulan_masuk', 'usulan_masuk', 'sama').ok, false);
});

test('hitungKeselarasanPokir dan formatKodePokir menghasilkan nilai sesuai spesifikasi', () => {
  assert.equal(hitungKeselarasanPokir('sangat_prioritas'), 'selaras_tinggi');
  assert.equal(hitungKeselarasanPokir('prioritas'), 'selaras_sedang');
  assert.equal(hitungKeselarasanPokir('sedang'), 'belum_selaras');
  assert.equal(hitungKeselarasanPokir('rendah'), 'belum_selaras');
  assert.equal(hitungKeselarasanPokir(null), 'belum_selaras');
  assert.equal(hitungKeselarasanPokir(undefined), 'belum_selaras');

  assert.equal(formatKodePokir(2027, 1), 'PKR-2027-001');
  assert.equal(formatKodePokir(2027, 42), 'PKR-2027-042');
  assert.equal(formatKodePokir(2027, 1005), 'PKR-2027-1005');

  const v = validasiPokirPayload({
    tahun_rkpd: 2027,
    judul_usulan: 'Peningkatan Jalan Desa',
    nama_pengusul: 'Anggota DPRD A',
    wilayah_kode: 'Lamboya',
    pagu_indikatif: 500000000,
  });
  assert.equal(v.ok, true);
  assert.equal(v.data.wilayah_kode, '53.12.12');
});

test('PATCH /api/pokir/:id/verifikasi-opd menolak 403 OPD lain, 409 jika status bukan verifikasi_opd, dan sukses menulis riwayat', async () => {
  const queries = [];
  let currentPokir = {
    id: 5,
    kode_pokir: 'PKR-2027-005',
    opd_tujuan_id: 22,
    status: 'verifikasi_opd',
    catatan_opd: null,
  };

  const queryDB = async (sql, params) => {
    queries.push({ sql, params });
    if (sql.includes('FROM pokir_usulan') && sql.includes('WHERE id = $1')) {
      return [currentPokir];
    }
    if (sql.includes('UPDATE pokir_usulan')) {
      return [{ ...currentPokir, catatan_opd: params[0] }];
    }
    if (sql.includes('INSERT INTO pokir_riwayat')) {
      return [{ id: 99, pokir_id: params[0], status_lama: params[1], status_baru: params[2] }];
    }
    return [];
  };

  const { app, cari } = buatFakeApp();
  daftarkanRutePokir(app, buatMockPool(queryDB), queryDB);
  const handler = cari('PATCH', '/api/pokir/:id/verifikasi-opd');

  // 1. OPD lain -> 403
  const res403 = buatRes();
  await handler(
    {
      params: { id: '5' },
      pengguna: USER_OPD_DINKES,
      body: { catatan_opd: 'Coba verifikasi OPD lain' },
    },
    res403
  );
  assert.equal(res403.statusCode, 403);

  // 2. Status bukan verifikasi_opd -> 409
  currentPokir = { ...currentPokir, status: 'telaah_bapperida' };
  const res409 = buatRes();
  await handler(
    {
      params: { id: '5' },
      pengguna: USER_OPD_PUPR,
      body: { catatan_opd: 'Belum waktunya' },
    },
    res409
  );
  assert.equal(res409.statusCode, 409);

  // 3. OPD pemilik saat status verifikasi_opd -> 200 + insert pokir_riwayat
  currentPokir = { ...currentPokir, status: 'verifikasi_opd' };
  queries.length = 0;
  const res200 = buatRes();
  await handler(
    {
      params: { id: '5' },
      pengguna: USER_OPD_PUPR,
      body: { catatan_opd: 'Layak teknis, masuk prioritas jalan kabupaten' },
    },
    res200
  );
  assert.equal(res200.statusCode, 200);
  assert.equal(res200.body.data.catatan_opd, 'Layak teknis, masuk prioritas jalan kabupaten');
  assert.ok(
    queries.some((q) => q.sql.includes('INSERT INTO pokir_riwayat')),
    'harus mencatat riwayat verifikasi OPD ke pokir_riwayat'
  );
});

test('PUT /api/pokir/:id menolak 403 saat BANKDATA non-Bapperida mengubah pagu_indikatif, wilayah_kode, atau opd_tujuan_id pasca usulan_masuk', async () => {
  const existing = {
    id: 8,
    tahun_rkpd: 2027,
    judul_usulan: 'Rehab Jembatan',
    nama_pengusul: 'Anggota DPRD B',
    wilayah_kode: '53.12.12',
    opd_tujuan_id: 22,
    pagu_indikatif: 300000000,
    status: 'telaah_bapperida',
  };

  const queryDB = async (sql) => {
    if (sql.includes('FROM pokir_usulan') && sql.includes('WHERE id = $1')) {
      return [existing];
    }
    if (sql.includes('UPDATE pokir_usulan')) {
      return [{ ...existing, uraian: 'Uraian diperbarui' }];
    }
    return [];
  };

  const { app, cari } = buatFakeApp();
  daftarkanRutePokir(app, buatMockPool(queryDB), queryDB);
  const putHandler = cari('PUT', '/api/pokir/:id');

  // Ubah pagu_indikatif -> 403
  const resPagu = buatRes();
  await putHandler(
    {
      params: { id: '8' },
      pengguna: USER_OPD_PUPR,
      body: { ...existing, pagu_indikatif: 999000000 },
    },
    resPagu
  );
  assert.equal(resPagu.statusCode, 403);

  // Ubah wilayah_kode -> 403
  const resWilayah = buatRes();
  await putHandler(
    {
      params: { id: '8' },
      pengguna: USER_OPD_PUPR,
      body: { ...existing, wilayah_kode: '53.12.15' },
    },
    resWilayah
  );
  assert.equal(resWilayah.statusCode, 403);

  // Ubah opd_tujuan_id -> 403
  const resOpd = buatRes();
  await putHandler(
    {
      params: { id: '8' },
      pengguna: USER_OPD_PUPR,
      body: { ...existing, opd_tujuan_id: 14 },
    },
    resOpd
  );
  assert.equal(resOpd.statusCode, 403);

  // Edit non-inti (uraian) oleh OPD pemilik tetap diizinkan
  const resOk = buatRes();
  await putHandler(
    {
      params: { id: '8' },
      pengguna: USER_OPD_PUPR,
      body: { ...existing, uraian: 'Uraian diperbarui' },
    },
    resOk
  );
  assert.equal(resOk.statusCode, 200);

  // Bapperida tetap boleh mengubah pagu_indikatif pasca usulan_masuk
  const resBapperida = buatRes();
  await putHandler(
    {
      params: { id: '8' },
      pengguna: USER_BAPPERIDA,
      body: { ...existing, pagu_indikatif: 450000000 },
    },
    resBapperida
  );
  assert.equal(resBapperida.statusCode, 200);
});

test('GET /api/pokir otomatis memfilter opd_tujuan_id untuk OPD non-Bapperida dan menghitung keselarasan_lokus', async () => {
  const captured = [];
  const queryDB = async (sql, params) => {
    captured.push({ sql, params });
    if (sql.includes('FROM pokir_usulan')) {
      return [
        {
          id: 1,
          kode_pokir: 'PKR-2027-001',
          tahun_rkpd: 2027,
          judul_usulan: 'Jalan Lamboya',
          wilayah_kode: '53.12.12',
          opd_tujuan_id: 22,
          opd_nama: 'Dinas PUPR',
          pagu_indikatif: 400000000,
          status: 'usulan_masuk',
        },
      ];
    }
    if (sql.includes('FROM rkpd_skenario_lokus')) {
      return [{ id: 10, nama: 'RKPD 2027 Final', tahun_rkpd: 2027, status: 'final', is_aktif: true }];
    }
    if (sql.includes('FROM rkpd_skenario_catatan')) {
      return [{ skenario_id: 10, wilayah_kode: '53.12.12', kategori_prioritas: 'sangat_prioritas', skor_komposit: 85.5, peringkat: 1 }];
    }
    return [];
  };

  const { app, cari } = buatFakeApp();
  daftarkanRutePokir(app, buatMockPool(queryDB), queryDB);
  const getHandler = cari('GET', '/api/pokir');

  const res = buatRes();
  await getHandler(
    {
      pengguna: USER_OPD_PUPR,
      query: { opd_tujuan_id: '14' }, // mencoba meminta OPD lain, harus tetap dipaksa ke 22
    },
    res
  );

  assert.equal(res.statusCode, 200);
  const pokirQuery = captured.find((q) => q.sql.includes('FROM pokir_usulan'));
  assert.ok(pokirQuery.sql.includes('p.opd_tujuan_id = $'), 'harus menambahkan filter opd_tujuan_id');
  assert.ok(pokirQuery.params.includes(22), 'filter opd_tujuan_id harus memakai opd_id pengguna (22)');
  assert.ok(!pokirQuery.params.includes(14), 'tidak boleh memakai opd_tujuan_id dari query param untuk non-Bapperida');
  assert.equal(res.body.data[0].keselarasan_lokus, 'selaras_tinggi');
});
