import {
  tambahAturan,
  aturan,
  LOGIN,
  BANKDATA,
  REVIEW,
  ADMIN,
} from './kebijakan.js';
import { opdMilik, isOpdBapperida } from './bank-dataset.js';
import { DAFTAR_KECAMATAN_5312, normalisasiKodeWilayah } from './spasial-scoring.js';
import {
  STATUS_POKIR_VALID,
  validasiPokirPayload,
  validasiTransisiPokir,
  hitungKeselarasanPokir,
  formatKodePokir,
  deteksiPotensiSudahAda,
} from './pokir-logic.js';

// Daftarkan aturan kebijakan akses untuk seluruh endpoint POKIR
tambahAturan([
  aturan('GET', LOGIN, '/api/pokir/ringkasan'),
  aturan('GET', LOGIN, '/api/pokir'),
  aturan('GET', LOGIN, '/api/pokir/[^/]+/riwayat'),
  aturan('POST', BANKDATA, '/api/pokir/impor'),
  aturan('POST', BANKDATA, '/api/pokir'),
  aturan('PUT', BANKDATA, '/api/pokir/[^/]+'),
  aturan('PATCH', BANKDATA, '/api/pokir/[^/]+/sudah-ada'),
  aturan('PATCH', BANKDATA, '/api/pokir/[^/]+/verifikasi-opd'),
  aturan('PATCH', REVIEW, '/api/pokir/[^/]+/status'),
  aturan('DELETE', ADMIN, '/api/pokir/[^/]+'),
]);

const STATUS_POKIR_SET = new Set(STATUS_POKIR_VALID);
const NAMA_KECAMATAN_MAP = new Map(DAFTAR_KECAMATAN_5312.map((k) => [k.kode, k.nama]));

function parsePositiveInt(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function parseTahun(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : null;
}

function aktorDariReq(req) {
  return req.pengguna?.nama || req.pengguna?.name || req.pengguna?.nip || 'system';
}

function resolveOpdIdUntukTulis(user, requestedOpdId) {
  if (isOpdBapperida(user)) {
    return { ok: true, opd_id: requestedOpdId ?? null };
  }
  const userOpdId = user?.opd_id ? Number(user.opd_id) : null;
  if (requestedOpdId !== null && requestedOpdId !== undefined && !opdMilik(user, requestedOpdId)) {
    return { ok: false, status: 403, error: 'Tidak memiliki akses untuk mengisi data OPD lain' };
  }
  return { ok: true, opd_id: userOpdId };
}

async function ambilUrutanKodeBerikutnya(client, tahunRkpd) {
  const res = await client.query(
    `SELECT COALESCE(
              MAX(
                CASE
                  WHEN kode_pokir ~ ('^PKR-' || $1::text || '-[0-9]+$')
                  THEN SUBSTRING(kode_pokir FROM '([0-9]+)$')::int
                  ELSE 0
                END
              ),
              0
            ) AS max_seq
       FROM pokir_usulan
      WHERE tahun_rkpd = $1`,
    [tahunRkpd]
  );
  const maxSeq = Number(res?.rows?.[0]?.max_seq || 0);
  return maxSeq + 1;
}

async function perkayaDenganKeselarasan(queryDB, rows, user, explicitSkenarioId = null) {
  if (!Array.isArray(rows) || rows.length === 0) return [];

  const bapperida = isOpdBapperida(user);
  const skenarioPerTahun = new Map();
  let skenarioEksplisit = null;

  if (explicitSkenarioId) {
    const skRows = await queryDB(
      `SELECT id, nama, tahun_rkpd, status, is_aktif
         FROM rkpd_skenario_lokus
        WHERE id = $1`,
      [explicitSkenarioId]
    );
    const sk = skRows?.[0];
    if (sk && (bapperida || sk.status === 'final')) {
      skenarioEksplisit = sk;
    }
  } else {
    const tahunUnik = [...new Set(rows.map((r) => Number(r.tahun_rkpd)).filter(Number.isInteger))];
    if (tahunUnik.length > 0) {
      const skRows = await queryDB(
        `SELECT id, nama, tahun_rkpd, status, is_aktif
           FROM rkpd_skenario_lokus
          WHERE tahun_rkpd = ANY($1)
            AND (is_aktif = TRUE OR status = 'final')
          ORDER BY tahun_rkpd DESC, is_aktif DESC, updated_at DESC, id DESC`,
        [tahunUnik]
      );
      for (const sk of skRows || []) {
        const th = Number(sk.tahun_rkpd);
        if (!skenarioPerTahun.has(th)) {
          skenarioPerTahun.set(th, sk);
        }
      }
    }
  }

  const skenarioIds = skenarioEksplisit
    ? [skenarioEksplisit.id]
    : [...new Set([...skenarioPerTahun.values()].map((s) => s.id))];

  const catatanMap = new Map(); // `${skenarioId}:${wilayahKode}` -> row
  if (skenarioIds.length > 0) {
    const catRows = await queryDB(
      `SELECT skenario_id, wilayah_kode, kategori_prioritas, skor_komposit, peringkat
         FROM rkpd_skenario_catatan
        WHERE skenario_id = ANY($1)`,
      [skenarioIds]
    );
    for (const c of catRows || []) {
      const wk = normalisasiKodeWilayah(c.wilayah_kode) || String(c.wilayah_kode || '').trim();
      catatanMap.set(`${c.skenario_id}:${wk}`, c);
    }
  }

  return rows.map((row) => {
    const sk = skenarioEksplisit || skenarioPerTahun.get(Number(row.tahun_rkpd)) || null;
    const wk = normalisasiKodeWilayah(row.wilayah_kode) || String(row.wilayah_kode || '').trim();
    const cat = sk ? catatanMap.get(`${sk.id}:${wk}`) : null;
    const kategoriPrioritas = cat?.kategori_prioritas || null;
    return {
      ...row,
      pagu_indikatif: Number(row.pagu_indikatif || 0),
      keselarasan_lokus: hitungKeselarasanPokir(kategoriPrioritas),
      kategori_prioritas_lokus: kategoriPrioritas,
      skenario_rujukan_id: sk?.id || null,
      skenario_rujukan_nama: sk?.nama || null,
    };
  });
}

function bangunFilterPokir(req, { izinkanFilterLengkap = true } = {}) {
  const user = req.pengguna;
  const bapperida = isOpdBapperida(user);
  const q = req.query || {};
  const cond = [];
  const params = [];

  if (!bapperida) {
    const userOpdId = parsePositiveInt(user?.opd_id);
    if (!userOpdId) {
      return { kosong: true, cond: [], params: [] };
    }
    params.push(userOpdId);
    cond.push(`p.opd_tujuan_id = $${params.length}`);
  } else if (izinkanFilterLengkap) {
    const opdParam = parsePositiveInt(q.opd_tujuan_id);
    if (opdParam) {
      params.push(opdParam);
      cond.push(`p.opd_tujuan_id = $${params.length}`);
    }
  }

  const tahunRkpd = parseTahun(q.tahun_rkpd);
  if (tahunRkpd) {
    params.push(tahunRkpd);
    cond.push(`p.tahun_rkpd = $${params.length}`);
  }

  if (izinkanFilterLengkap) {
    if (q.status && STATUS_POKIR_SET.has(String(q.status).trim())) {
      params.push(String(q.status).trim());
      cond.push(`p.status = $${params.length}`);
    }
    if (q.wilayah_kode) {
      const wk = normalisasiKodeWilayah(q.wilayah_kode) || String(q.wilayah_kode).trim();
      params.push(wk);
      cond.push(`p.wilayah_kode = $${params.length}`);
    }
    if (q.fraksi && String(q.fraksi).trim()) {
      params.push(String(q.fraksi).trim());
      cond.push(`LOWER(COALESCE(p.fraksi, '')) = LOWER($${params.length})`);
    }
    if (q.q && String(q.q).trim()) {
      params.push(`%${String(q.q).trim()}%`);
      cond.push(
        `(p.judul_usulan ILIKE $${params.length} OR COALESCE(p.kode_pokir, '') ILIKE $${params.length} OR p.nama_pengusul ILIKE $${params.length} OR COALESCE(p.nama_desa_kelurahan, '') ILIKE $${params.length})`
      );
    }
    if (q.sudah_ada === 'true' || q.sudah_ada === true) {
      cond.push(`COALESCE(p.sudah_ada, FALSE) = TRUE`);
    } else if (q.sudah_ada === 'false' || q.sudah_ada === false) {
      cond.push(`COALESCE(p.sudah_ada, FALSE) = FALSE`);
    }
  }

  return { kosong: false, cond, params };
}

export function daftarkanRutePokir(app, pool, queryDB) {
  // ════════════════════════════════════════════════════════
  // 1. RINGKASAN KPI POKIR (didaftarkan sebelum /:id/*)
  // ════════════════════════════════════════════════════════
  app.get('/api/pokir/ringkasan', async (req, res) => {
    try {
      const { kosong, cond, params } = bangunFilterPokir(req, { izinkanFilterLengkap: false });
      const perStatusInit = {};
      for (const st of STATUS_POKIR_VALID) {
        perStatusInit[st] = { count: 0, pagu: 0 };
      }

      if (kosong) {
        return res.json({
          data: {
            total_usulan: 0,
            total_pagu: 0,
            sudah_ada_count: 0,
            sudah_ada_pagu: 0,
            pagu_efektif: 0,
            diakomodir_count: 0,
            diakomodir_pagu: 0,
            selaras_tinggi_count: 0,
            selaras_sedang_count: 0,
            belum_selaras_count: 0,
            per_status: perStatusInit,
            per_wilayah: [],
            per_opd: [],
          },
        });
      }

      const rows = await queryDB(
        `SELECT p.*, o.nama AS opd_nama
           FROM pokir_usulan p
           LEFT JOIN bank_data_opd o ON o.id = p.opd_tujuan_id
          ${cond.length ? `WHERE ${cond.join(' AND ')}` : ''}`,
        params
      );

      const skenarioId = parsePositiveInt(req.query?.skenario_id);
      const enriched = await perkayaDenganKeselarasan(queryDB, rows || [], req.pengguna, skenarioId);

      let totalUsulan = 0;
      let totalPagu = 0;
      let sudahAdaCount = 0;
      let sudahAdaPagu = 0;
      let paguEfektif = 0;
      let diakomodirCount = 0;
      let diakomodirPagu = 0;
      let selarasTinggiCount = 0;
      let selarasSedangCount = 0;
      let belumSelarasCount = 0;

      const wilayahMap = new Map();
      const opdMap = new Map();

      for (const r of enriched) {
        const pagu = Number(r.pagu_indikatif || 0);
        totalUsulan += 1;
        totalPagu += pagu;

        if (r.sudah_ada) {
          sudahAdaCount += 1;
          sudahAdaPagu += pagu;
        } else {
          paguEfektif += pagu;
        }

        if (r.status === 'diakomodir_rkpd') {
          diakomodirCount += 1;
          diakomodirPagu += pagu;
        }
        if (perStatusInit[r.status]) {
          perStatusInit[r.status].count += 1;
          perStatusInit[r.status].pagu += pagu;
        }

        if (r.keselarasan_lokus === 'selaras_tinggi') selarasTinggiCount += 1;
        else if (r.keselarasan_lokus === 'selaras_sedang') selarasSedangCount += 1;
        else belumSelarasCount += 1;

        const wk = r.wilayah_kode || 'lainnya';
        if (!wilayahMap.has(wk)) {
          wilayahMap.set(wk, {
            wilayah_kode: wk,
            nama_wilayah: NAMA_KECAMATAN_MAP.get(wk) || wk,
            count: 0,
            pagu: 0,
            diakomodir_count: 0,
            selaras_tinggi_count: 0,
          });
        }
        const wItem = wilayahMap.get(wk);
        wItem.count += 1;
        wItem.pagu += pagu;
        if (r.status === 'diakomodir_rkpd') wItem.diakomodir_count += 1;
        if (r.keselarasan_lokus === 'selaras_tinggi') wItem.selaras_tinggi_count += 1;

        const opdKey = r.opd_tujuan_id ? String(r.opd_tujuan_id) : 'belum_ditentukan';
        if (!opdMap.has(opdKey)) {
          opdMap.set(opdKey, {
            opd_tujuan_id: r.opd_tujuan_id ? Number(r.opd_tujuan_id) : null,
            opd_nama: r.opd_nama || 'Belum Ditentukan',
            count: 0,
            pagu: 0,
            diakomodir_count: 0,
          });
        }
        const oItem = opdMap.get(opdKey);
        oItem.count += 1;
        oItem.pagu += pagu;
        if (r.status === 'diakomodir_rkpd') oItem.diakomodir_count += 1;
      }

      return res.json({
        data: {
          total_usulan: totalUsulan,
          total_pagu: totalPagu,
          sudah_ada_count: sudahAdaCount,
          sudah_ada_pagu: sudahAdaPagu,
          pagu_efektif: paguEfektif,
          diakomodir_count: diakomodirCount,
          diakomodir_pagu: diakomodirPagu,
          selaras_tinggi_count: selarasTinggiCount,
          selaras_sedang_count: selarasSedangCount,
          belum_selaras_count: belumSelarasCount,
          per_status: perStatusInit,
          per_wilayah: [...wilayahMap.values()].sort((a, b) => b.count - a.count || b.pagu - a.pagu),
          per_opd: [...opdMap.values()].sort((a, b) => b.count - a.count || b.pagu - a.pagu),
        },
      });
    } catch (err) {
      console.error('[POKIR] GET ringkasan error:', err.message);
      return res.status(500).json({ error: 'Gagal memuat ringkasan POKIR' });
    }
  });

  // ════════════════════════════════════════════════════════
  // 2. DAFTAR USULAN POKIR
  // ════════════════════════════════════════════════════════
  app.get('/api/pokir', async (req, res) => {
    try {
      const { kosong, cond, params } = bangunFilterPokir(req, { izinkanFilterLengkap: true });
      if (kosong) return res.json({ data: [] });

      const rows = await queryDB(
        `SELECT p.*, o.nama AS opd_nama
           FROM pokir_usulan p
           LEFT JOIN bank_data_opd o ON o.id = p.opd_tujuan_id
          ${cond.length ? `WHERE ${cond.join(' AND ')}` : ''}
          ORDER BY p.tahun_rkpd DESC, p.created_at DESC, p.id DESC`,
        params
      );

      const skenarioId = parsePositiveInt(req.query?.skenario_id);
      let enriched = await perkayaDenganKeselarasan(queryDB, rows || [], req.pengguna, skenarioId);

      const filterSelaras = req.query?.keselarasan_lokus
        ? String(req.query.keselarasan_lokus).trim()
        : null;
      if (filterSelaras) {
        enriched = enriched.filter((r) => r.keselarasan_lokus === filterSelaras);
      }

      if (enriched.length > 0) {
        const [allPokir, allTitik] = await Promise.all([
          queryDB(
            `SELECT id, kode_pokir, judul_usulan, wilayah_kode, lat, lng, tahun_rkpd, status, sudah_ada
               FROM pokir_usulan
              WHERE status <> 'ditolak'`
          ),
          queryDB(
            `SELECT id, nama, kategori, status_kondisi, tahun, lat, lng
               FROM spasial_titik
              WHERE status_kondisi <> 'rencana'`
          ),
        ]);
        enriched = enriched.map((r) => ({
          ...r,
          ...deteksiPotensiSudahAda(r, allPokir || [], allTitik || []),
        }));
      }

      return res.json({ data: enriched });
    } catch (err) {
      console.error('[POKIR] GET daftar error:', err.message);
      return res.status(500).json({ error: 'Gagal memuat daftar usulan POKIR' });
    }
  });

  // ════════════════════════════════════════════════════════
  // 3. RIWAYAT PERUBAHAN STATUS POKIR
  // ════════════════════════════════════════════════════════
  app.get('/api/pokir/:id/riwayat', async (req, res) => {
    try {
      const id = parsePositiveInt(req.params?.id);
      if (!id) return res.status(400).json({ error: 'ID usulan POKIR tidak valid' });

      const existingRows = await queryDB(`SELECT id, opd_tujuan_id FROM pokir_usulan WHERE id = $1`, [id]);
      const existing = existingRows?.[0];
      if (!existing) return res.status(404).json({ error: 'Usulan POKIR tidak ditemukan' });

      if (!isOpdBapperida(req.pengguna) && !opdMilik(req.pengguna, existing.opd_tujuan_id)) {
        return res.status(403).json({ error: 'Tidak memiliki akses ke riwayat POKIR OPD lain' });
      }

      const riwayat = await queryDB(
        `SELECT * FROM pokir_riwayat
          WHERE pokir_id = $1
          ORDER BY created_at DESC, id DESC`,
        [id]
      );
      return res.json({ data: riwayat || [] });
    } catch (err) {
      console.error('[POKIR] GET riwayat error:', err.message);
      return res.status(500).json({ error: 'Gagal memuat riwayat POKIR' });
    }
  });

  // ════════════════════════════════════════════════════════
  // 4. TAMBAH USULAN POKIR BARU
  // ════════════════════════════════════════════════════════
  app.post('/api/pokir', async (req, res) => {
    const v = validasiPokirPayload(req.body || {});
    if (!v.ok) return res.status(400).json({ error: v.error });

    const opdCheck = resolveOpdIdUntukTulis(req.pengguna, v.data.opd_tujuan_id);
    if (!opdCheck.ok) return res.status(opdCheck.status).json({ error: opdCheck.error });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const d = { ...v.data, opd_tujuan_id: opdCheck.opd_id };
      const aktor = aktorDariReq(req);
      const seq = await ambilUrutanKodeBerikutnya(client, d.tahun_rkpd);
      const kodePokir = formatKodePokir(d.tahun_rkpd, seq);

      const ins = await client.query(
        `INSERT INTO pokir_usulan
           (kode_pokir, tahun_rkpd, judul_usulan, uraian, nama_pengusul, fraksi, dapil,
            opd_tujuan_id, urusan_id, wilayah_kode, nama_desa_kelurahan, alamat_lokasi,
            lat, lng, volume, satuan, pagu_indikatif, status, catatan_bapperida, catatan_opd,
            skenario_id, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'usulan_masuk',$18,$19,$20,$21)
         RETURNING *`,
        [
          kodePokir,
          d.tahun_rkpd,
          d.judul_usulan,
          d.uraian,
          d.nama_pengusul,
          d.fraksi,
          d.dapil,
          d.opd_tujuan_id,
          d.urusan_id,
          d.wilayah_kode,
          d.nama_desa_kelurahan,
          d.alamat_lokasi,
          d.lat,
          d.lng,
          d.volume,
          d.satuan,
          d.pagu_indikatif,
          d.catatan_bapperida,
          d.catatan_opd,
          d.skenario_id,
          aktor,
        ]
      );
      const created = ins?.rows?.[0];

      if (created?.id) {
        await client.query(
          `INSERT INTO pokir_riwayat (pokir_id, status_lama, status_baru, aktor, catatan)
           VALUES ($1, $2, $3, $4, $5)`,
          [created.id, null, 'usulan_masuk', aktor, 'Usulan POKIR dibuat']
        );
      }

      await client.query('COMMIT');
      return res.status(201).json({ data: created });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('[POKIR] POST error:', err.message);
      return res.status(500).json({ error: 'Gagal menambahkan usulan POKIR' });
    } finally {
      client.release();
    }
  });

  // ════════════════════════════════════════════════════════
  // 5. IMPOR MASSAL USULAN POKIR
  // ════════════════════════════════════════════════════════
  app.post('/api/pokir/impor', async (req, res) => {
    const rawItems = Array.isArray(req.body)
      ? req.body
      : Array.isArray(req.body?.items)
        ? req.body.items
        : Array.isArray(req.body?.rows)
          ? req.body.rows
          : null;

    if (!rawItems || rawItems.length === 0) {
      return res.status(400).json({ error: 'Daftar usulan POKIR untuk diimpor tidak boleh kosong' });
    }

    const defaultTahun = parseTahun(req.body?.tahun_rkpd);
    const opdNamaMap = new Map();
    const butuhLookupOpd = rawItems.some((r) => !r?.opd_tujuan_id && r?.opd_tujuan);
    if (butuhLookupOpd) {
      const opdRows = await queryDB(`SELECT id, nama FROM bank_data_opd`);
      for (const o of opdRows || []) {
        opdNamaMap.set(String(o.nama || '').trim().toLowerCase(), Number(o.id));
      }
    }

    const validItems = [];
    const errors = [];

    for (let i = 0; i < rawItems.length; i++) {
      const item = rawItems[i] || {};
      let opdTujuanId = item.opd_tujuan_id;
      if (!opdTujuanId && item.opd_tujuan) {
        const key = String(item.opd_tujuan).trim().toLowerCase();
        opdTujuanId = opdNamaMap.get(key) || null;
      }

      const v = validasiPokirPayload({
        ...item,
        tahun_rkpd: item.tahun_rkpd ?? defaultTahun,
        opd_tujuan_id: opdTujuanId,
      });
      if (!v.ok) {
        errors.push({ baris: i + 1, error: v.error });
        continue;
      }

      const opdCheck = resolveOpdIdUntukTulis(req.pengguna, v.data.opd_tujuan_id);
      if (!opdCheck.ok) {
        return res.status(opdCheck.status).json({ error: `Baris ${i + 1}: ${opdCheck.error}` });
      }
      validItems.push({ ...v.data, opd_tujuan_id: opdCheck.opd_id });
    }

    if (errors.length > 0) {
      return res.status(400).json({ error: 'Sebagian baris impor POKIR tidak valid', errors });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const aktor = aktorDariReq(req);
      const seqPerTahun = new Map();
      const inserted = [];

      for (const d of validItems) {
        let nextSeq = seqPerTahun.get(d.tahun_rkpd);
        if (!nextSeq) {
          nextSeq = await ambilUrutanKodeBerikutnya(client, d.tahun_rkpd);
        }
        seqPerTahun.set(d.tahun_rkpd, nextSeq + 1);
        const kodePokir = formatKodePokir(d.tahun_rkpd, nextSeq);

        const ins = await client.query(
          `INSERT INTO pokir_usulan
             (kode_pokir, tahun_rkpd, judul_usulan, uraian, nama_pengusul, fraksi, dapil,
              opd_tujuan_id, urusan_id, wilayah_kode, nama_desa_kelurahan, alamat_lokasi,
              lat, lng, volume, satuan, pagu_indikatif, status, catatan_bapperida, catatan_opd,
              skenario_id, created_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'usulan_masuk',$18,$19,$20,$21)
           RETURNING *`,
          [
            kodePokir,
            d.tahun_rkpd,
            d.judul_usulan,
            d.uraian,
            d.nama_pengusul,
            d.fraksi,
            d.dapil,
            d.opd_tujuan_id,
            d.urusan_id,
            d.wilayah_kode,
            d.nama_desa_kelurahan,
            d.alamat_lokasi,
            d.lat,
            d.lng,
            d.volume,
            d.satuan,
            d.pagu_indikatif,
            d.catatan_bapperida,
            d.catatan_opd,
            d.skenario_id,
            aktor,
          ]
        );
        const created = ins?.rows?.[0];
        if (created) {
          inserted.push(created);
          await client.query(
            `INSERT INTO pokir_riwayat (pokir_id, status_lama, status_baru, aktor, catatan)
             VALUES ($1, $2, $3, $4, $5)`,
            [created.id, null, 'usulan_masuk', aktor, 'Impor massal usulan POKIR']
          );
        }
      }

      await client.query('COMMIT');
      return res.status(201).json({ inserted: inserted.length, data: inserted });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('[POKIR] POST impor error:', err.message);
      return res.status(500).json({ error: 'Gagal mengimpor usulan POKIR' });
    } finally {
      client.release();
    }
  });

  // ════════════════════════════════════════════════════════
  // 6. EDIT USULAN POKIR (KUNCI EDIT FIELD INTI PASCA USULAN_MASUK)
  // ════════════════════════════════════════════════════════
  app.put('/api/pokir/:id', async (req, res) => {
    try {
      const id = parsePositiveInt(req.params?.id);
      if (!id) return res.status(400).json({ error: 'ID usulan POKIR tidak valid' });

      const existingRows = await queryDB(`SELECT * FROM pokir_usulan WHERE id = $1`, [id]);
      const existing = existingRows?.[0];
      if (!existing) return res.status(404).json({ error: 'Usulan POKIR tidak ditemukan' });

      const bapperida = isOpdBapperida(req.pengguna);
      if (!bapperida && !opdMilik(req.pengguna, existing.opd_tujuan_id)) {
        return res.status(403).json({ error: 'Tidak diizinkan mengubah usulan POKIR milik OPD lain' });
      }

      const body = req.body || {};
      const merged = { ...existing, ...body };
      const v = validasiPokirPayload(merged);
      if (!v.ok) return res.status(400).json({ error: v.error });

      // Kunci edit: non-Bapperida dilarang mengubah pagu_indikatif, wilayah_kode, atau opd_tujuan_id setelah status melewati usulan_masuk
      if (!bapperida && existing.status !== 'usulan_masuk') {
        const paguLama = Number(existing.pagu_indikatif || 0);
        const paguBaru = Number(v.data.pagu_indikatif || 0);
        const wilayahLama =
          normalisasiKodeWilayah(existing.wilayah_kode) || String(existing.wilayah_kode || '').trim();
        const opdLama = existing.opd_tujuan_id ? Number(existing.opd_tujuan_id) : null;
        const opdBaru = v.data.opd_tujuan_id ? Number(v.data.opd_tujuan_id) : null;

        if (paguBaru !== paguLama || v.data.wilayah_kode !== wilayahLama || opdBaru !== opdLama) {
          return res.status(403).json({
            error:
              'Pagu indikatif, wilayah, dan OPD tujuan terkunci bagi operator setelah status melewati usulan_masuk',
          });
        }
      }

      const opdCheck = resolveOpdIdUntukTulis(req.pengguna, v.data.opd_tujuan_id);
      if (!opdCheck.ok) return res.status(opdCheck.status).json({ error: opdCheck.error });

      const d = { ...v.data, opd_tujuan_id: opdCheck.opd_id };
      const updatedRows = await queryDB(
        `UPDATE pokir_usulan
            SET tahun_rkpd = $1,
                judul_usulan = $2,
                uraian = $3,
                nama_pengusul = $4,
                fraksi = $5,
                dapil = $6,
                opd_tujuan_id = $7,
                urusan_id = $8,
                wilayah_kode = $9,
                nama_desa_kelurahan = $10,
                alamat_lokasi = $11,
                lat = $12,
                lng = $13,
                volume = $14,
                satuan = $15,
                pagu_indikatif = $16,
                catatan_bapperida = $17,
                catatan_opd = $18,
                skenario_id = $19,
                updated_at = NOW()
          WHERE id = $20
          RETURNING *`,
        [
          d.tahun_rkpd,
          d.judul_usulan,
          d.uraian,
          d.nama_pengusul,
          d.fraksi,
          d.dapil,
          d.opd_tujuan_id,
          d.urusan_id,
          d.wilayah_kode,
          d.nama_desa_kelurahan,
          d.alamat_lokasi,
          d.lat,
          d.lng,
          d.volume,
          d.satuan,
          d.pagu_indikatif,
          d.catatan_bapperida,
          d.catatan_opd,
          d.skenario_id,
          id,
        ]
      );

      return res.json({ data: updatedRows?.[0] || null });
    } catch (err) {
      console.error('[POKIR] PUT error:', err.message);
      return res.status(500).json({ error: 'Gagal memperbarui usulan POKIR' });
    }
  });

  // ════════════════════════════════════════════════════════
  // 7. TANDAI / CABUT STATUS "SUDAH ADA" (EKSISTING / DUPLIKAT)
  // ════════════════════════════════════════════════════════
  app.patch('/api/pokir/:id/sudah-ada', async (req, res) => {
    const id = parsePositiveInt(req.params?.id);
    if (!id) return res.status(400).json({ error: 'ID usulan POKIR tidak valid' });

    const sudahAda = req.body?.sudah_ada;
    if (typeof sudahAda !== 'boolean') {
      return res.status(400).json({ error: 'Field sudah_ada wajib berupa boolean' });
    }

    const ket = String(req.body?.keterangan_sudah_ada ?? '').trim();
    if (sudahAda === true && !ket) {
      return res.status(400).json({ error: 'Keterangan alasan sudah ada wajib diisi' });
    }

    const existingRows = await queryDB(`SELECT * FROM pokir_usulan WHERE id = $1`, [id]);
    const existing = existingRows?.[0];
    if (!existing) return res.status(404).json({ error: 'Usulan POKIR tidak ditemukan' });

    if (!isOpdBapperida(req.pengguna) && !opdMilik(req.pengguna, existing.opd_tujuan_id)) {
      return res.status(403).json({
        error: 'Tidak memiliki akses untuk menandai usulan POKIR milik OPD lain',
      });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const aktor = aktorDariReq(req);

      const upd = await client.query(
        `UPDATE pokir_usulan
            SET sudah_ada = $1,
                keterangan_sudah_ada = $2,
                ditandai_sudah_ada_oleh = $3,
                ditandai_sudah_ada_at = CASE WHEN $1 THEN NOW() ELSE NULL END,
                updated_at = NOW()
          WHERE id = $4
          RETURNING *`,
        [sudahAda, sudahAda ? ket : null, sudahAda ? aktor : null, id]
      );
      const updated = upd?.rows?.[0];

      const catatanRiwayat = sudahAda
        ? `[SUDAH ADA] ${ket}`
        : '[BATAL SUDAH ADA] Tanda sudah ada dicabut';

      await client.query(
        `INSERT INTO pokir_riwayat (pokir_id, status_lama, status_baru, aktor, catatan)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, existing.status, existing.status, aktor, catatanRiwayat]
      );

      await client.query('COMMIT');
      return res.json({ data: updated });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('[POKIR] PATCH sudah-ada error:', err.message);
      return res.status(500).json({ error: 'Gagal memperbarui status sudah ada pada usulan POKIR' });
    } finally {
      client.release();
    }
  });

  // ════════════════════════════════════════════════════════
  // 8. VERIFIKASI TEKNIS OLEH OPD TUJUAN (KEPUTUSAN 1A)
  // ════════════════════════════════════════════════════════
  app.patch('/api/pokir/:id/verifikasi-opd', async (req, res) => {
    const id = parsePositiveInt(req.params?.id);
    if (!id) return res.status(400).json({ error: 'ID usulan POKIR tidak valid' });

    const catatanOpd = String(req.body?.catatan_opd ?? req.body?.catatan ?? '').trim();
    if (!catatanOpd) {
      return res.status(400).json({ error: 'catatan_opd wajib diisi saat verifikasi OPD' });
    }

    const existingRows = await queryDB(`SELECT * FROM pokir_usulan WHERE id = $1`, [id]);
    const existing = existingRows?.[0];
    if (!existing) return res.status(404).json({ error: 'Usulan POKIR tidak ditemukan' });

    if (!isOpdBapperida(req.pengguna) && !opdMilik(req.pengguna, existing.opd_tujuan_id)) {
      return res.status(403).json({
        error: 'Tidak memiliki akses untuk memverifikasi usulan POKIR milik OPD lain',
      });
    }

    if (existing.status !== 'verifikasi_opd') {
      return res.status(409).json({
        error: 'Verifikasi OPD hanya dapat dilakukan saat status usulan berada pada tahap verifikasi_opd',
      });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const aktor = aktorDariReq(req);

      const upd = await client.query(
        `UPDATE pokir_usulan
            SET catatan_opd = $1,
                updated_at = NOW()
          WHERE id = $2
          RETURNING *`,
        [catatanOpd, id]
      );
      const updated = upd?.rows?.[0];

      await client.query(
        `INSERT INTO pokir_riwayat (pokir_id, status_lama, status_baru, aktor, catatan)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, 'verifikasi_opd', 'verifikasi_opd', aktor, catatanOpd]
      );

      await client.query('COMMIT');
      return res.json({ data: updated });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('[POKIR] PATCH verifikasi-opd error:', err.message);
      return res.status(500).json({ error: 'Gagal menyimpan verifikasi teknis OPD' });
    } finally {
      client.release();
    }
  });

  // ════════════════════════════════════════════════════════
  // 8. TRANSISI STATUS TELAAH & KEPUTUSAN AKHIR BAPPERIDA
  // ════════════════════════════════════════════════════════
  app.patch('/api/pokir/:id/status', async (req, res) => {
    const id = parsePositiveInt(req.params?.id);
    if (!id) return res.status(400).json({ error: 'ID usulan POKIR tidak valid' });

    const existingRows = await queryDB(`SELECT * FROM pokir_usulan WHERE id = $1`, [id]);
    const existing = existingRows?.[0];
    if (!existing) return res.status(404).json({ error: 'Usulan POKIR tidak ditemukan' });

    const statusBaru = req.body?.status_baru ?? req.body?.status;
    const catatan = req.body?.catatan ?? req.body?.catatan_bapperida ?? '';
    const v = validasiTransisiPokir(existing.status, statusBaru, catatan);
    if (!v.ok) return res.status(v.status || 400).json({ error: v.error });

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const aktor = aktorDariReq(req);

      const upd = await client.query(
        `UPDATE pokir_usulan
            SET status = $1,
                catatan_bapperida = COALESCE($2, catatan_bapperida),
                updated_at = NOW()
          WHERE id = $3
          RETURNING *`,
        [v.status_baru, v.catatan, id]
      );
      const updated = upd?.rows?.[0];

      await client.query(
        `INSERT INTO pokir_riwayat (pokir_id, status_lama, status_baru, aktor, catatan)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, existing.status, v.status_baru, aktor, v.catatan]
      );

      await client.query('COMMIT');
      return res.json({ data: updated });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('[POKIR] PATCH status error:', err.message);
      return res.status(500).json({ error: 'Gagal mengubah status usulan POKIR' });
    } finally {
      client.release();
    }
  });

  // ════════════════════════════════════════════════════════
  // 9. HAPUS USULAN POKIR (ADMIN)
  // ════════════════════════════════════════════════════════
  app.delete('/api/pokir/:id', async (req, res) => {
    try {
      const id = parsePositiveInt(req.params?.id);
      if (!id) return res.status(400).json({ error: 'ID usulan POKIR tidak valid' });

      const deleted = await queryDB(`DELETE FROM pokir_usulan WHERE id = $1 RETURNING id`, [id]);
      if (!deleted || deleted.length === 0) {
        return res.status(404).json({ error: 'Usulan POKIR tidak ditemukan' });
      }
      return res.json({ ok: true, id });
    } catch (err) {
      console.error('[POKIR] DELETE error:', err.message);
      return res.status(500).json({ error: 'Gagal menghapus usulan POKIR' });
    }
  });
}
