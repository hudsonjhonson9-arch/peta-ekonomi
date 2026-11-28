import {
  tambahAturan,
  aturan,
  PUBLIK,
  LOGIN,
  BANKDATA,
  REVIEW,
  ADMIN,
} from './kebijakan.js';
import { opdMilik, isOpdBapperida } from './bank-dataset.js';
import {
  daftarWilayahUntukLevel,
  normalisasiKodeWilayah,
  ekstrakSatuanField,
  defaultAgregasiUntukSatuan,
  agregasiNilaiWilayah,
  hitungSkorKomposit,
  validasiTitikPayload,
} from './spasial-scoring.js';
import { hitungKeselarasanPokir } from './pokir-logic.js';

// Daftarkan aturan kebijakan akses untuk seluruh 15 endpoint Fase 1
tambahAturan([
  aturan('GET', LOGIN, '/api/spasial/katalog-indikator'),
  aturan('POST', LOGIN, '/api/spasial/analisis-overlay'),
  aturan('GET', LOGIN, '/api/spasial/titik'),
  aturan('POST', BANKDATA, '/api/spasial/titik/impor'),
  aturan('POST', BANKDATA, '/api/spasial/titik'),
  aturan('PUT', BANKDATA, '/api/spasial/titik/[^/]+'),
  aturan('DELETE', BANKDATA, '/api/spasial/titik/[^/]+'),
  aturan('GET', LOGIN, '/api/spasial/skenario'),
  aturan('GET', LOGIN, '/api/spasial/skenario/[^/]+'),
  aturan('POST', REVIEW, '/api/spasial/skenario'),
  aturan('PUT', REVIEW, '/api/spasial/skenario/[^/]+/catatan'),
  aturan('PUT', REVIEW, '/api/spasial/skenario/[^/]+'),
  aturan('DELETE', ADMIN, '/api/spasial/skenario/[^/]+'),
  aturan('GET', PUBLIK, '/api/publik/spasial/katalog'),
  aturan('GET', PUBLIK, '/api/publik/spasial/overlay'),
]);

const LEVEL_WILAYAH_VALID = new Set(['kecamatan', 'desa']);
const STATUS_SKENARIO_VALID = new Set(['draft', 'final']);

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
    return { ok: true, opd_id: requestedOpdId ?? (user?.opd_id ? Number(user.opd_id) : null) };
  }
  const userOpdId = user?.opd_id ? Number(user.opd_id) : null;
  if (requestedOpdId !== null && requestedOpdId !== undefined && !opdMilik(user, requestedOpdId)) {
    return { ok: false, status: 403, error: 'Tidak memiliki akses untuk mengisi data OPD lain' };
  }
  return { ok: true, opd_id: userOpdId };
}

async function upsertCatatanRows(client, skenarioId, rows, aktor) {
  const saved = [];
  if (!Array.isArray(rows) || rows.length === 0) return saved;
  for (const item of rows) {
    if (!item || !item.wilayah_kode) continue;
    const res = await client.query(
      `INSERT INTO rkpd_skenario_catatan
         (skenario_id, wilayah_kode, skor_komposit, peringkat, kategori_prioritas, catatan_desk, rekomendasi_opd, updated_by, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT (skenario_id, wilayah_kode)
       DO UPDATE SET
         skor_komposit = COALESCE(EXCLUDED.skor_komposit, rkpd_skenario_catatan.skor_komposit),
         peringkat = COALESCE(EXCLUDED.peringkat, rkpd_skenario_catatan.peringkat),
         kategori_prioritas = COALESCE(EXCLUDED.kategori_prioritas, rkpd_skenario_catatan.kategori_prioritas),
         catatan_desk = COALESCE(EXCLUDED.catatan_desk, rkpd_skenario_catatan.catatan_desk),
         rekomendasi_opd = COALESCE(EXCLUDED.rekomendasi_opd, rkpd_skenario_catatan.rekomendasi_opd),
         updated_by = EXCLUDED.updated_by,
         updated_at = NOW()
       RETURNING *`,
      [
        skenarioId,
        String(item.wilayah_kode).trim(),
        item.skor_komposit !== undefined && item.skor_komposit !== null ? Number(item.skor_komposit) : null,
        item.peringkat !== undefined && item.peringkat !== null ? parseInt(item.peringkat, 10) : null,
        item.kategori_prioritas || null,
        item.catatan_desk ?? null,
        item.rekomendasi_opd ?? null,
        aktor,
      ]
    );
    if (res.rows && res.rows[0]) saved.push(res.rows[0]);
  }
  return saved;
}

export function daftarkanRuteSpasial(app, pool, queryDB) {
  // ════════════════════════════════════════════════════════
  // 1. KATALOG INDIKATOR SPASIAL (INTERNAL)
  // ════════════════════════════════════════════════════════
  app.get('/api/spasial/katalog-indikator', async (req, res) => {
    try {
      const user = req.pengguna;
      const bapperida = isOpdBapperida(user);
      const sertakanDraft =
        bapperida && (req.query?.sertakan_draft === '1' || req.query?.sertakan_draft === 'true');
      const tahun = parseTahun(req.query?.tahun);

      const kondisi = [
        `f.tipe_data IN ('angka', 'desimal')`,
        `EXISTS (SELECT 1 FROM bank_dataset_row r WHERE r.dataset_id = d.id AND r.wilayah_kode IS NOT NULL AND TRIM(r.wilayah_kode) <> '')`,
      ];
      const params = [];

      if (sertakanDraft) {
        kondisi.push(`d.status IN ('disetujui', 'diajukan', 'draft')`);
      } else {
        kondisi.push(`d.status = 'disetujui'`);
      }

      if (!bapperida) {
        if (user?.opd_id) {
          params.push(Number(user.opd_id));
          kondisi.push(`(d.klasifikasi <> 'tertutup' OR d.opd_id = $${params.length})`);
        } else {
          kondisi.push(`d.klasifikasi <> 'tertutup'`);
        }
      }

      const indikatorRows = await queryDB(
        `SELECT d.id AS dataset_id, d.nama AS nama_dataset, d.opd_id, o.nama AS opd_nama,
                d.satuan, d.klasifikasi, d.status, d.frekuensi,
                f.nama_field AS field_key, f.label AS field_label, f.tipe_data, f.urutan
           FROM bank_dataset d
           JOIN bank_data_opd o ON o.id = d.opd_id
           JOIN bank_dataset_field f ON f.dataset_id = d.id
          WHERE ${kondisi.join(' AND ')}
          ORDER BY o.nama ASC, d.nama ASC, f.urutan ASC, f.id ASC`,
        params
      );

      const tahunRows = await queryDB(
        `SELECT DISTINCT r.tahun
           FROM bank_dataset_row r
           JOIN bank_dataset d ON d.id = r.dataset_id
          WHERE r.wilayah_kode IS NOT NULL AND TRIM(r.wilayah_kode) <> ''
            AND ${sertakanDraft ? `d.status IN ('disetujui', 'diajukan', 'draft')` : `d.status = 'disetujui'`}
          ORDER BY r.tahun DESC`
      );

      const titikParams = [];
      let titikWhere = '';
      if (tahun) {
        titikParams.push(tahun);
        titikWhere = `WHERE tahun = $1`;
      }
      const ringkasanTitik = await queryDB(
        `SELECT kategori, COUNT(*)::int AS jumlah
           FROM spasial_titik
           ${titikWhere}
          GROUP BY kategori
          ORDER BY kategori ASC`,
        titikParams
      );

      const indikator = (indikatorRows || []).map((r) => {
        const satuanEfektif = ekstrakSatuanField(r.field_label, r.satuan);
        return {
          ...r,
          satuan: satuanEfektif,
          default_agregasi: defaultAgregasiUntukSatuan(satuanEfektif),
        };
      });

      return res.json({
        indikator,
        tahun_tersedia: (tahunRows || []).map((t) => Number(t.tahun)).filter(Number.isFinite),
        ringkasan_titik: ringkasanTitik || [],
      });
    } catch (err) {
      console.error('[Spasial] katalog-indikator error:', err.message);
      return res.status(500).json({ error: 'Gagal memuat katalog indikator spasial' });
    }
  });

  // ════════════════════════════════════════════════════════
  // 2. ANALISIS OVERLAY & SKORING KOMPOSIT RKPD
  // ════════════════════════════════════════════════════════
  app.post('/api/spasial/analisis-overlay', async (req, res) => {
    try {
      const body = req.body || {};
      const user = req.pengguna;
      const bapperida = isOpdBapperida(user);
      const levelWilayah = LEVEL_WILAYAH_VALID.has(body.level_wilayah) ? body.level_wilayah : 'kecamatan';
      const tahunDefault = parseTahun(body.tahun);
      const sertakanDraft = bapperida && body.sertakan_draft === true;
      const indikatorConfig = Array.isArray(body.indikator_config) ? body.indikator_config : [];
      const filterTitik = body.filter_titik && typeof body.filter_titik === 'object' ? body.filter_titik : {};

      const indikatorValues = {};

      for (const ind of indikatorConfig) {
        if (!ind || !ind.id) continue;
        const sumber = ind.sumber || 'dataset';
        const tahunInd = parseTahun(ind.tahun) ?? tahunDefault;

        if (sumber === 'dataset') {
          const datasetId = parsePositiveInt(ind.dataset_id);
          const fieldKey = String(ind.field_key || '').trim();
          if (!datasetId || !fieldKey) {
            indikatorValues[ind.id] = {};
            continue;
          }

          const dsRows = await queryDB(
            `SELECT id, opd_id, satuan, klasifikasi, status FROM bank_dataset WHERE id = $1`,
            [datasetId]
          );
          const ds = dsRows[0];
          if (!ds) {
            indikatorValues[ind.id] = {};
            continue;
          }
          if (!sertakanDraft && ds.status !== 'disetujui') {
            indikatorValues[ind.id] = {};
            continue;
          }
          if (ds.klasifikasi === 'tertutup' && !opdMilik(user, ds.opd_id)) {
            indikatorValues[ind.id] = {};
            continue;
          }

          const rowParams = [datasetId];
          let rowWhere = `dataset_id = $1 AND wilayah_kode IS NOT NULL AND TRIM(wilayah_kode) <> ''`;
          if (tahunInd) {
            rowParams.push(tahunInd);
            rowWhere += ` AND tahun = $${rowParams.length}`;
          }
          const rows = await queryDB(
            `SELECT wilayah_kode, tahun, periode, data
               FROM bank_dataset_row
              WHERE ${rowWhere}`,
            rowParams
          );
          let agregasi = ind.agregasi;
          if (!agregasi) {
            let fieldLabel = String(ind.field_label || '').trim();
            if (!fieldLabel) {
              const fRows = await queryDB(
                `SELECT label FROM bank_dataset_field WHERE dataset_id = $1 AND nama_field = $2 LIMIT 1`,
                [datasetId, fieldKey]
              );
              fieldLabel = fRows?.[0]?.label || '';
            }
            const satuanEfektif = ekstrakSatuanField(fieldLabel, ds.satuan);
            agregasi = defaultAgregasiUntukSatuan(satuanEfektif);
          }
          indikatorValues[ind.id] = agregasiNilaiWilayah(rows, {
            fieldKey,
            agregasi,
            periode: ind.periode,
            level: levelWilayah,
          });
        } else if (sumber === 'titik') {
          const tCond = [];
          const tParams = [];
          if (ind.kategori_titik) {
            tParams.push(String(ind.kategori_titik));
            tCond.push(`kategori = $${tParams.length}`);
          }
          if (ind.kondisi_titik) {
            tParams.push(String(ind.kondisi_titik));
            tCond.push(`status_kondisi = $${tParams.length}`);
          }
          if (tahunInd) {
            tParams.push(tahunInd);
            tCond.push(`tahun = $${tParams.length}`);
          }
          const whereClause = tCond.length ? `WHERE ${tCond.join(' AND ')}` : '';
          const tRows = await queryDB(
            `SELECT wilayah_kode, nilai_kuantitatif FROM spasial_titik ${whereClause}`,
            tParams
          );
          const map = {};
          for (const tr of tRows || []) {
            const kode = normalisasiKodeWilayah(tr.wilayah_kode, '', levelWilayah);
            if (!kode) continue;
            if (ind.agregasi === 'sum_nilai') {
              const val = Number(tr.nilai_kuantitatif);
              if (Number.isFinite(val)) map[kode] = (map[kode] || 0) + val;
            } else {
              map[kode] = (map[kode] || 0) + 1;
            }
          }
          indikatorValues[ind.id] = map;
        } else if (sumber === 'pokir') {
          const pCond = [];
          const pParams = [];
          const tahunPokir = parseTahun(ind.tahun_rkpd) ?? tahunInd;
          if (tahunPokir) {
            pParams.push(tahunPokir);
            pCond.push(`tahun_rkpd = $${pParams.length}`);
          }
          if (ind.status_pokir) {
            pParams.push(String(ind.status_pokir));
            pCond.push(`status = $${pParams.length}`);
          }
          if (!bapperida) {
            if (user?.opd_id) {
              pParams.push(Number(user.opd_id));
              pCond.push(`opd_tujuan_id = $${pParams.length}`);
            } else {
              pCond.push('1 = 0');
            }
          }
          const pWhere = pCond.length ? `WHERE ${pCond.join(' AND ')}` : '';
          const pRows = await queryDB(
            `SELECT wilayah_kode, pagu_indikatif FROM pokir_usulan ${pWhere}`,
            pParams
          );
          const metrikPokir = String(
            ind.metrik_pokir || (ind.agregasi === 'sum_pagu' ? 'pagu' : 'jumlah')
          ).toLowerCase();
          const map = {};
          for (const pr of pRows || []) {
            const kode = normalisasiKodeWilayah(pr.wilayah_kode, '', levelWilayah);
            if (!kode) continue;
            if (metrikPokir === 'pagu') {
              const val = Number(pr.pagu_indikatif);
              if (Number.isFinite(val)) map[kode] = (map[kode] || 0) + val;
            } else {
              map[kode] = (map[kode] || 0) + 1;
            }
          }
          indikatorValues[ind.id] = map;
        }
      }

      const wilayahList = daftarWilayahUntukLevel(levelWilayah);

      const wilayah = hitungSkorKomposit(wilayahList, indikatorValues, indikatorConfig);

      // Ambil titik overlay sesuai filter_titik
      const ftCond = [];
      const ftParams = [];
      const ftTahun = parseTahun(filterTitik.tahun) ?? tahunDefault;
      if (ftTahun) {
        ftParams.push(ftTahun);
        ftCond.push(`t.tahun = $${ftParams.length}`);
      }
      if (Array.isArray(filterTitik.kategori_list) && filterTitik.kategori_list.length > 0) {
        ftParams.push(filterTitik.kategori_list);
        ftCond.push(`t.kategori = ANY($${ftParams.length})`);
      } else if (filterTitik.kategori) {
        ftParams.push(String(filterTitik.kategori));
        ftCond.push(`t.kategori = $${ftParams.length}`);
      }
      if (filterTitik.status_kondisi) {
        ftParams.push(String(filterTitik.status_kondisi));
        ftCond.push(`t.status_kondisi = $${ftParams.length}`);
      }
      if (filterTitik.wilayah_kode) {
        ftParams.push(String(filterTitik.wilayah_kode));
        ftCond.push(`t.wilayah_kode = $${ftParams.length}`);
      }
      const ftOpd = parsePositiveInt(filterTitik.opd_id);
      if (ftOpd) {
        ftParams.push(ftOpd);
        ftCond.push(`t.opd_id = $${ftParams.length}`);
      }

      const titik = await queryDB(
        `SELECT t.*, o.nama AS opd_nama
           FROM spasial_titik t
           LEFT JOIN bank_data_opd o ON o.id = t.opd_id
          ${ftCond.length ? `WHERE ${ftCond.join(' AND ')}` : ''}
          ORDER BY t.tahun DESC, t.id DESC`,
        ftParams
      );

      let pokirTitik = [];
      let pokirRingkasan = {};
      if (body.sertakan_pokir === true) {
        const pkCond = [];
        const pkParams = [];
        const tahunPokir = parseTahun(body.tahun_rkpd) ?? tahunDefault;
        if (tahunPokir) {
          pkParams.push(tahunPokir);
          pkCond.push(`p.tahun_rkpd = $${pkParams.length}`);
        }
        if (!bapperida) {
          if (user?.opd_id) {
            pkParams.push(Number(user.opd_id));
            pkCond.push(`p.opd_tujuan_id = $${pkParams.length}`);
          } else {
            pkCond.push('1 = 0');
          }
        }
        const pokirRows = await queryDB(
          `SELECT p.id, p.kode_pokir, p.tahun_rkpd, p.judul_usulan, p.uraian,
                  p.nama_pengusul, p.fraksi, p.dapil, p.opd_tujuan_id,
                  o.nama AS opd_nama, p.wilayah_kode, p.nama_desa_kelurahan,
                  p.alamat_lokasi, p.lat, p.lng, p.volume, p.satuan,
                  p.pagu_indikatif, p.status, p.sudah_ada, p.keterangan_sudah_ada
             FROM pokir_usulan p
             LEFT JOIN bank_data_opd o ON o.id = p.opd_tujuan_id
            ${pkCond.length ? `WHERE ${pkCond.join(' AND ')}` : ''}
            ORDER BY p.tahun_rkpd DESC, p.id DESC`,
          pkParams
        );

        const wilayahKategoriMap = new Map(
          wilayah.map((w) => [w.wilayah_kode, w.kategori_prioritas])
        );

        for (const row of pokirRows || []) {
          const kecKode =
            normalisasiKodeWilayah(row.wilayah_kode, '', levelWilayah) ||
            String(row.wilayah_kode || '').trim();
          const kategoriPrioritas = wilayahKategoriMap.get(kecKode) || null;
          const keselarasan = hitungKeselarasanPokir(kategoriPrioritas);
          const pagu = Number(row.pagu_indikatif);
          const paguNum = Number.isFinite(pagu) ? pagu : 0;

          if (kecKode) {
            if (!pokirRingkasan[kecKode]) {
              pokirRingkasan[kecKode] = {
                wilayah_kode: kecKode,
                jumlah: 0,
                total_pagu: 0,
                keselarasan_lokus: keselarasan,
                usulan: [],
              };
            }
            pokirRingkasan[kecKode].jumlah += 1;
            pokirRingkasan[kecKode].total_pagu += paguNum;
            pokirRingkasan[kecKode].usulan.push({
              id: row.id,
              kode_pokir: row.kode_pokir,
              judul_usulan: row.judul_usulan,
              nama_pengusul: row.nama_pengusul,
              fraksi: row.fraksi,
              opd_nama: row.opd_nama || null,
              pagu_indikatif: paguNum,
              status: row.status,
              keselarasan_lokus: keselarasan,
              sudah_ada: !!row.sudah_ada,
              keterangan_sudah_ada: row.keterangan_sudah_ada || null,
            });
          }

          const hasCoords =
            row.lat !== null &&
            row.lat !== undefined &&
            row.lat !== '' &&
            row.lng !== null &&
            row.lng !== undefined &&
            row.lng !== '';
          const lat = hasCoords ? Number(row.lat) : NaN;
          const lng = hasCoords ? Number(row.lng) : NaN;
          if (Number.isFinite(lat) && Number.isFinite(lng)) {
            pokirTitik.push({
              id: `pokir-${row.id}`,
              pokir_id: row.id,
              kategori: 'pokir_dprd',
              kode_pokir: row.kode_pokir,
              nama: row.judul_usulan,
              judul_usulan: row.judul_usulan,
              nama_pengusul: row.nama_pengusul,
              fraksi: row.fraksi,
              dapil: row.dapil,
              opd_tujuan_id: row.opd_tujuan_id,
              opd_nama: row.opd_nama || null,
              wilayah_kode: kecKode || row.wilayah_kode,
              nama_desa_kelurahan: row.nama_desa_kelurahan,
              alamat: row.alamat_lokasi || row.nama_desa_kelurahan || '',
              lat,
              lng,
              pagu_indikatif: paguNum,
              volume: row.volume,
              satuan: row.satuan,
              status: row.status,
              tahun_rkpd: row.tahun_rkpd,
              keselarasan_lokus: keselarasan,
              sudah_ada: !!row.sudah_ada,
              keterangan_sudah_ada: row.keterangan_sudah_ada || null,
            });
          }
        }
      }

      const ringkasan = {
        total_wilayah: wilayah.length,
        sangat_prioritas: wilayah.filter((w) => w.kategori_prioritas === 'sangat_prioritas').length,
        prioritas: wilayah.filter((w) => w.kategori_prioritas === 'prioritas').length,
        sedang: wilayah.filter((w) => w.kategori_prioritas === 'sedang').length,
        rendah: wilayah.filter((w) => w.kategori_prioritas === 'rendah').length,
        total_titik: (titik || []).length,
        ...(body.sertakan_pokir === true ? { total_pokir_titik: pokirTitik.length } : {}),
      };

      const responseBody = { wilayah, titik: titik || [], ringkasan };
      if (body.sertakan_pokir === true) {
        responseBody.pokir_titik = pokirTitik;
        responseBody.pokir_ringkasan = pokirRingkasan;
      }
      return res.json(responseBody);
    } catch (err) {
      console.error('[Spasial] analisis-overlay error:', err.message);
      return res.status(500).json({ error: 'Gagal menghitung analisis overlay spasial' });
    }
  });

  // ════════════════════════════════════════════════════════
  // 3. DAFTAR TITIK SPASIAL
  // ════════════════════════════════════════════════════════
  app.get('/api/spasial/titik', async (req, res) => {
    try {
      const q = req.query || {};
      const cond = [];
      const params = [];

      const tahun = parseTahun(q.tahun);
      if (tahun) {
        params.push(tahun);
        cond.push(`t.tahun = $${params.length}`);
      }
      if (q.kategori) {
        params.push(String(q.kategori));
        cond.push(`t.kategori = $${params.length}`);
      }
      const opdId = parsePositiveInt(q.opd_id);
      if (opdId) {
        params.push(opdId);
        cond.push(`t.opd_id = $${params.length}`);
      }
      if (q.wilayah_kode) {
        params.push(String(q.wilayah_kode));
        cond.push(`t.wilayah_kode = $${params.length}`);
      }
      if (q.status_kondisi) {
        params.push(String(q.status_kondisi));
        cond.push(`t.status_kondisi = $${params.length}`);
      }
      if (q.klasifikasi) {
        params.push(String(q.klasifikasi));
        cond.push(`t.klasifikasi = $${params.length}`);
      }

      const rows = await queryDB(
        `SELECT t.*, o.nama AS opd_nama
           FROM spasial_titik t
           LEFT JOIN bank_data_opd o ON o.id = t.opd_id
          ${cond.length ? `WHERE ${cond.join(' AND ')}` : ''}
          ORDER BY t.tahun DESC, t.id DESC`,
        params
      );

      return res.json({ data: rows || [], total: (rows || []).length });
    } catch (err) {
      console.error('[Spasial] GET titik error:', err.message);
      return res.status(500).json({ error: 'Gagal memuat daftar titik spasial' });
    }
  });

  // ════════════════════════════════════════════════════════
  // 4. TAMBAH TITIK SPASIAL
  // ════════════════════════════════════════════════════════
  app.post('/api/spasial/titik', async (req, res) => {
    try {
      const valid = validasiTitikPayload(req.body);
      if (!valid.ok) {
        return res.status(400).json({ error: valid.error });
      }
      const opdCheck = resolveOpdIdUntukTulis(req.pengguna, valid.data.opd_id);
      if (!opdCheck.ok) {
        return res.status(opdCheck.status).json({ error: opdCheck.error });
      }

      const d = valid.data;
      const rows = await queryDB(
        `INSERT INTO spasial_titik
           (opd_id, kategori, sub_kategori, nama, deskripsi, wilayah_kode, nama_desa_kelurahan,
            alamat, lat, lng, tahun, status_kondisi, nilai_kuantitatif, satuan, klasifikasi,
            sumber_data, metadata, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
         RETURNING *`,
        [
          opdCheck.opd_id,
          d.kategori,
          d.sub_kategori,
          d.nama,
          d.deskripsi,
          d.wilayah_kode,
          d.nama_desa_kelurahan,
          d.alamat,
          d.lat,
          d.lng,
          d.tahun,
          d.status_kondisi,
          d.nilai_kuantitatif,
          d.satuan,
          d.klasifikasi,
          d.sumber_data,
          JSON.stringify(d.metadata || {}),
          aktorDariReq(req),
        ]
      );

      return res.status(201).json({ data: rows[0] });
    } catch (err) {
      console.error('[Spasial] POST titik error:', err.message);
      return res.status(500).json({ error: 'Gagal menyimpan titik spasial' });
    }
  });

  // ════════════════════════════════════════════════════════
  // 5. UBAH TITIK SPASIAL
  // ════════════════════════════════════════════════════════
  app.put('/api/spasial/titik/:id', async (req, res) => {
    try {
      const id = parsePositiveInt(req.params?.id);
      if (!id) return res.status(400).json({ error: 'ID titik tidak valid' });

      const existingRows = await queryDB(`SELECT * FROM spasial_titik WHERE id = $1`, [id]);
      const existing = existingRows[0];
      if (!existing) return res.status(404).json({ error: 'Titik spasial tidak ditemukan' });

      if (!opdMilik(req.pengguna, existing.opd_id)) {
        return res.status(403).json({ error: 'Tidak diizinkan mengubah titik milik OPD lain' });
      }

      const valid = validasiTitikPayload({ ...existing, ...(req.body || {}) });
      if (!valid.ok) return res.status(400).json({ error: valid.error });

      const opdCheck = resolveOpdIdUntukTulis(req.pengguna, valid.data.opd_id ?? existing.opd_id);
      if (!opdCheck.ok) {
        return res.status(opdCheck.status).json({ error: opdCheck.error });
      }

      const d = valid.data;
      const rows = await queryDB(
        `UPDATE spasial_titik
            SET opd_id = $1, kategori = $2, sub_kategori = $3, nama = $4, deskripsi = $5,
                wilayah_kode = $6, nama_desa_kelurahan = $7, alamat = $8, lat = $9, lng = $10,
                tahun = $11, status_kondisi = $12, nilai_kuantitatif = $13, satuan = $14,
                klasifikasi = $15, sumber_data = $16, metadata = $17, updated_at = NOW()
          WHERE id = $18
          RETURNING *`,
        [
          opdCheck.opd_id,
          d.kategori,
          d.sub_kategori,
          d.nama,
          d.deskripsi,
          d.wilayah_kode,
          d.nama_desa_kelurahan,
          d.alamat,
          d.lat,
          d.lng,
          d.tahun,
          d.status_kondisi,
          d.nilai_kuantitatif,
          d.satuan,
          d.klasifikasi,
          d.sumber_data,
          JSON.stringify(d.metadata || {}),
          id,
        ]
      );

      return res.json({ data: rows[0] });
    } catch (err) {
      console.error('[Spasial] PUT titik error:', err.message);
      return res.status(500).json({ error: 'Gagal memperbarui titik spasial' });
    }
  });

  // ════════════════════════════════════════════════════════
  // 6. HAPUS TITIK SPASIAL
  // ════════════════════════════════════════════════════════
  app.delete('/api/spasial/titik/:id', async (req, res) => {
    try {
      const id = parsePositiveInt(req.params?.id);
      if (!id) return res.status(400).json({ error: 'ID titik tidak valid' });

      const existingRows = await queryDB(`SELECT id, opd_id FROM spasial_titik WHERE id = $1`, [id]);
      const existing = existingRows[0];
      if (!existing) return res.status(404).json({ error: 'Titik spasial tidak ditemukan' });

      if (!opdMilik(req.pengguna, existing.opd_id)) {
        return res.status(403).json({ error: 'Tidak diizinkan menghapus titik milik OPD lain' });
      }

      await queryDB(`DELETE FROM spasial_titik WHERE id = $1`, [id]);
      return res.json({ ok: true, id });
    } catch (err) {
      console.error('[Spasial] DELETE titik error:', err.message);
      return res.status(500).json({ error: 'Gagal menghapus titik spasial' });
    }
  });

  // ════════════════════════════════════════════════════════
  // 7. IMPOR MASSAL TITIK SPASIAL
  // ════════════════════════════════════════════════════════
  app.post('/api/spasial/titik/impor', async (req, res) => {
    const rawItems = Array.isArray(req.body)
      ? req.body
      : Array.isArray(req.body?.items)
        ? req.body.items
        : Array.isArray(req.body?.rows)
          ? req.body.rows
          : null;

    if (!rawItems || rawItems.length === 0) {
      return res.status(400).json({ error: 'Daftar titik untuk diimpor tidak boleh kosong' });
    }

    const validItems = [];
    const errors = [];

    for (let i = 0; i < rawItems.length; i++) {
      const v = validasiTitikPayload(rawItems[i]);
      if (!v.ok) {
        errors.push({ baris: i + 1, error: v.error });
        continue;
      }
      const opdCheck = resolveOpdIdUntukTulis(req.pengguna, v.data.opd_id);
      if (!opdCheck.ok) {
        return res.status(opdCheck.status).json({ error: `Baris ${i + 1}: ${opdCheck.error}` });
      }
      validItems.push({ ...v.data, opd_id: opdCheck.opd_id });
    }

    if (errors.length > 0) {
      return res.status(400).json({ error: 'Sebagian baris tidak valid', errors });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const aktor = aktorDariReq(req);
      const inserted = [];
      for (const d of validItems) {
        const r = await client.query(
          `INSERT INTO spasial_titik
             (opd_id, kategori, sub_kategori, nama, deskripsi, wilayah_kode, nama_desa_kelurahan,
              alamat, lat, lng, tahun, status_kondisi, nilai_kuantitatif, satuan, klasifikasi,
              sumber_data, metadata, created_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
           RETURNING *`,
          [
            d.opd_id,
            d.kategori,
            d.sub_kategori,
            d.nama,
            d.deskripsi,
            d.wilayah_kode,
            d.nama_desa_kelurahan,
            d.alamat,
            d.lat,
            d.lng,
            d.tahun,
            d.status_kondisi,
            d.nilai_kuantitatif,
            d.satuan,
            d.klasifikasi,
            d.sumber_data,
            JSON.stringify(d.metadata || {}),
            aktor,
          ]
        );
        if (r.rows && r.rows[0]) inserted.push(r.rows[0]);
      }
      await client.query('COMMIT');
      return res.status(201).json({ inserted: inserted.length, data: inserted });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('[Spasial] POST titik/impor error:', err.message);
      return res.status(500).json({ error: 'Gagal mengimpor titik spasial' });
    } finally {
      client.release();
    }
  });

  // ════════════════════════════════════════════════════════
  // 8. DAFTAR SKENARIO LOKUS PRIORITAS RKPD
  // ════════════════════════════════════════════════════════
  app.get('/api/spasial/skenario', async (req, res) => {
    try {
      const bapperida = isOpdBapperida(req.pengguna);
      const q = req.query || {};
      const cond = [];
      const params = [];

      const tahunRkpd = parseTahun(q.tahun_rkpd);
      if (tahunRkpd) {
        params.push(tahunRkpd);
        cond.push(`tahun_rkpd = $${params.length}`);
      }

      if (!bapperida) {
        cond.push(`status = 'final'`);
      } else if (q.status && STATUS_SKENARIO_VALID.has(String(q.status))) {
        params.push(String(q.status));
        cond.push(`status = $${params.length}`);
      }

      const rows = await queryDB(
        `SELECT * FROM rkpd_skenario_lokus
          ${cond.length ? `WHERE ${cond.join(' AND ')}` : ''}
          ORDER BY tahun_rkpd DESC, is_aktif DESC, updated_at DESC, id DESC`,
        params
      );

      return res.json({ data: rows || [] });
    } catch (err) {
      console.error('[Spasial] GET skenario error:', err.message);
      return res.status(500).json({ error: 'Gagal memuat daftar skenario RKPD' });
    }
  });

  // ════════════════════════════════════════════════════════
  // 9. DETAIL SKENARIO + CATATAN DESK RENJA
  // ════════════════════════════════════════════════════════
  app.get('/api/spasial/skenario/:id', async (req, res) => {
    try {
      const id = parsePositiveInt(req.params?.id);
      if (!id) return res.status(400).json({ error: 'ID skenario tidak valid' });

      const rows = await queryDB(`SELECT * FROM rkpd_skenario_lokus WHERE id = $1`, [id]);
      const skenario = rows[0];
      if (!skenario) return res.status(404).json({ error: 'Skenario tidak ditemukan' });

      if (!isOpdBapperida(req.pengguna) && skenario.status !== 'final') {
        return res.status(403).json({
          error: 'Skenario berstatus draft hanya dapat dilihat oleh internal BAPPERIDA',
        });
      }

      const catatan = await queryDB(
        `SELECT * FROM rkpd_skenario_catatan
          WHERE skenario_id = $1
          ORDER BY peringkat ASC NULLS LAST, wilayah_kode ASC`,
        [id]
      );

      return res.json({ data: { ...skenario, catatan: catatan || [] } });
    } catch (err) {
      console.error('[Spasial] GET skenario/:id error:', err.message);
      return res.status(500).json({ error: 'Gagal memuat detail skenario RKPD' });
    }
  });

  // ════════════════════════════════════════════════════════
  // 10. BUAT SKENARIO BARU (+ SNAPSHOT CATATAN)
  // ════════════════════════════════════════════════════════
  app.post('/api/spasial/skenario', async (req, res) => {
    const body = req.body || {};
    const nama = String(body.nama || '').trim();
    if (!nama) return res.status(400).json({ error: 'Nama skenario wajib diisi' });

    const tahunRkpd = parseTahun(body.tahun_rkpd);
    if (!tahunRkpd) return res.status(400).json({ error: 'tahun_rkpd tidak valid (2000-2100)' });

    const levelWilayah = body.level_wilayah ? String(body.level_wilayah).trim() : 'kecamatan';
    if (!LEVEL_WILAYAH_VALID.has(levelWilayah)) {
      return res.status(400).json({ error: 'level_wilayah harus kecamatan atau desa' });
    }

    const status = body.status ? String(body.status).trim() : 'draft';
    if (!STATUS_SKENARIO_VALID.has(status)) {
      return res.status(400).json({ error: 'status harus draft atau final' });
    }

    const indikatorConfig = Array.isArray(body.indikator_config) ? body.indikator_config : [];
    const isAktif = body.is_aktif === true;
    const catatanInput = Array.isArray(body.catatan) ? body.catatan : [];

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (isAktif) {
        await client.query(
          `UPDATE rkpd_skenario_lokus SET is_aktif = FALSE, updated_at = NOW()
            WHERE tahun_rkpd = $1 AND is_aktif = TRUE`,
          [tahunRkpd]
        );
      }

      const aktor = aktorDariReq(req);
      const inserted = await client.query(
        `INSERT INTO rkpd_skenario_lokus
           (nama, tahun_rkpd, level_wilayah, deskripsi, indikator_config, status, is_aktif, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          nama,
          tahunRkpd,
          levelWilayah,
          body.deskripsi ? String(body.deskripsi).trim() : null,
          JSON.stringify(indikatorConfig),
          status,
          isAktif,
          aktor,
        ]
      );
      const skenario = inserted.rows[0];
      const savedCatatan = await upsertCatatanRows(client, skenario.id, catatanInput, aktor);
      await client.query('COMMIT');

      return res.status(201).json({ data: { ...skenario, catatan: savedCatatan } });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('[Spasial] POST skenario error:', err.message);
      return res.status(500).json({ error: 'Gagal menyimpan skenario RKPD' });
    } finally {
      client.release();
    }
  });

  // ════════════════════════════════════════════════════════
  // 11. PERBARUI SKENARIO (DRAFT ↔ FINAL, IS_AKTIF)
  // ════════════════════════════════════════════════════════
  app.put('/api/spasial/skenario/:id', async (req, res) => {
    const id = parsePositiveInt(req.params?.id);
    if (!id) return res.status(400).json({ error: 'ID skenario tidak valid' });

    const existingRows = await queryDB(`SELECT * FROM rkpd_skenario_lokus WHERE id = $1`, [id]);
    const existing = existingRows[0];
    if (!existing) return res.status(404).json({ error: 'Skenario tidak ditemukan' });

    const body = req.body || {};
    const nextStatus =
      body.status !== undefined ? String(body.status).trim() : existing.status;
    if (!STATUS_SKENARIO_VALID.has(nextStatus)) {
      return res.status(400).json({ error: 'status harus draft atau final' });
    }

    const revertingToDraft = existing.status === 'final' && nextStatus === 'draft';
    const mencobaUbahIsi =
      body.indikator_config !== undefined ||
      body.nama !== undefined ||
      body.tahun_rkpd !== undefined ||
      body.level_wilayah !== undefined ||
      body.deskripsi !== undefined ||
      body.catatan !== undefined;

    if (existing.status === 'final' && !revertingToDraft && mencobaUbahIsi) {
      return res.status(409).json({
        error:
          'Skenario berstatus final terkunci. Kembalikan status ke draft terlebih dahulu sebelum mengubah konfigurasi atau catatan.',
      });
    }

    const nextNama = body.nama !== undefined ? String(body.nama).trim() : existing.nama;
    if (!nextNama) return res.status(400).json({ error: 'Nama skenario wajib diisi' });

    const nextTahun =
      body.tahun_rkpd !== undefined ? parseTahun(body.tahun_rkpd) : Number(existing.tahun_rkpd);
    if (!nextTahun) return res.status(400).json({ error: 'tahun_rkpd tidak valid (2000-2100)' });

    const nextLevel =
      body.level_wilayah !== undefined ? String(body.level_wilayah).trim() : existing.level_wilayah;
    if (!LEVEL_WILAYAH_VALID.has(nextLevel)) {
      return res.status(400).json({ error: 'level_wilayah harus kecamatan atau desa' });
    }

    const nextDeskripsi =
      body.deskripsi !== undefined
        ? body.deskripsi
          ? String(body.deskripsi).trim()
          : null
        : existing.deskripsi;
    const nextConfig =
      body.indikator_config !== undefined
        ? Array.isArray(body.indikator_config)
          ? body.indikator_config
          : []
        : existing.indikator_config;
    const nextIsAktif =
      body.is_aktif !== undefined ? body.is_aktif === true : Boolean(existing.is_aktif);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (nextIsAktif) {
        await client.query(
          `UPDATE rkpd_skenario_lokus SET is_aktif = FALSE, updated_at = NOW()
            WHERE tahun_rkpd = $1 AND id <> $2 AND is_aktif = TRUE`,
          [nextTahun, id]
        );
      }

      const updatedRes = await client.query(
        `UPDATE rkpd_skenario_lokus
            SET nama = $1, tahun_rkpd = $2, level_wilayah = $3, deskripsi = $4,
                indikator_config = $5, status = $6, is_aktif = $7, updated_at = NOW()
          WHERE id = $8
          RETURNING *`,
        [
          nextNama,
          nextTahun,
          nextLevel,
          nextDeskripsi,
          JSON.stringify(nextConfig),
          nextStatus,
          nextIsAktif,
          id,
        ]
      );

      let savedCatatan;
      if (Array.isArray(body.catatan)) {
        savedCatatan = await upsertCatatanRows(client, id, body.catatan, aktorDariReq(req));
      }
      await client.query('COMMIT');

      const out = updatedRes.rows[0];
      return res.json({
        data: savedCatatan ? { ...out, catatan: savedCatatan } : out,
      });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('[Spasial] PUT skenario/:id error:', err.message);
      return res.status(500).json({ error: 'Gagal memperbarui skenario RKPD' });
    } finally {
      client.release();
    }
  });

  // ════════════════════════════════════════════════════════
  // 12. HAPUS SKENARIO (ADMIN)
  // ════════════════════════════════════════════════════════
  app.delete('/api/spasial/skenario/:id', async (req, res) => {
    try {
      const id = parsePositiveInt(req.params?.id);
      if (!id) return res.status(400).json({ error: 'ID skenario tidak valid' });

      const rows = await queryDB(
        `DELETE FROM rkpd_skenario_lokus WHERE id = $1 RETURNING id`,
        [id]
      );
      if (!rows || rows.length === 0) {
        return res.status(404).json({ error: 'Skenario tidak ditemukan' });
      }
      return res.json({ ok: true, id });
    } catch (err) {
      console.error('[Spasial] DELETE skenario/:id error:', err.message);
      return res.status(500).json({ error: 'Gagal menghapus skenario RKPD' });
    }
  });

  // ════════════════════════════════════════════════════════
  // 13. SIMPAN / UBAH CATATAN DESK RENJA PER WILAYAH
  // ════════════════════════════════════════════════════════
  app.put('/api/spasial/skenario/:id/catatan', async (req, res) => {
    try {
      const id = parsePositiveInt(req.params?.id);
      if (!id) return res.status(400).json({ error: 'ID skenario tidak valid' });

      const existingRows = await queryDB(
        `SELECT id, status FROM rkpd_skenario_lokus WHERE id = $1`,
        [id]
      );
      const existing = existingRows[0];
      if (!existing) return res.status(404).json({ error: 'Skenario tidak ditemukan' });

      if (existing.status === 'final') {
        return res.status(409).json({
          error:
            'Skenario berstatus final terkunci. Kembalikan status ke draft terlebih dahulu untuk mengubah catatan desk.',
        });
      }

      const body = req.body || {};
      const wilayahKode = String(body.wilayah_kode || '').trim();
      if (!wilayahKode) {
        return res.status(400).json({ error: 'wilayah_kode wajib diisi' });
      }

      const rows = await queryDB(
        `INSERT INTO rkpd_skenario_catatan
           (skenario_id, wilayah_kode, skor_komposit, peringkat, kategori_prioritas, catatan_desk, rekomendasi_opd, updated_by, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
         ON CONFLICT (skenario_id, wilayah_kode)
         DO UPDATE SET
           skor_komposit = COALESCE(EXCLUDED.skor_komposit, rkpd_skenario_catatan.skor_komposit),
           peringkat = COALESCE(EXCLUDED.peringkat, rkpd_skenario_catatan.peringkat),
           kategori_prioritas = COALESCE(EXCLUDED.kategori_prioritas, rkpd_skenario_catatan.kategori_prioritas),
           catatan_desk = EXCLUDED.catatan_desk,
           rekomendasi_opd = EXCLUDED.rekomendasi_opd,
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()
         RETURNING *`,
        [
          id,
          wilayahKode,
          body.skor_komposit !== undefined && body.skor_komposit !== null ? Number(body.skor_komposit) : null,
          body.peringkat !== undefined && body.peringkat !== null ? parseInt(body.peringkat, 10) : null,
          body.kategori_prioritas || null,
          body.catatan_desk !== undefined ? body.catatan_desk : null,
          body.rekomendasi_opd !== undefined ? body.rekomendasi_opd : null,
          aktorDariReq(req),
        ]
      );

      return res.json({ data: rows[0] });
    } catch (err) {
      console.error('[Spasial] PUT skenario/:id/catatan error:', err.message);
      return res.status(500).json({ error: 'Gagal menyimpan catatan desk Renja' });
    }
  });

  // ════════════════════════════════════════════════════════
  // 14. PORTAL PUBLIK — KATALOG INDIKATOR TERBUKA
  // ════════════════════════════════════════════════════════
  app.get('/api/publik/spasial/katalog', async (req, res) => {
    try {
      const tahun = parseTahun(req.query?.tahun);

      const indikatorRows = await queryDB(
        `SELECT d.id AS dataset_id, d.nama AS nama_dataset, d.opd_id, o.nama AS opd_nama,
                d.satuan, d.frekuensi,
                f.nama_field AS field_key, f.label AS field_label, f.tipe_data, f.urutan
           FROM bank_dataset d
           JOIN bank_data_opd o ON o.id = d.opd_id
           JOIN bank_dataset_field f ON f.dataset_id = d.id
          WHERE d.klasifikasi = 'terbuka'
            AND d.status = 'disetujui'
            AND f.tipe_data IN ('angka', 'desimal')
            AND EXISTS (
              SELECT 1 FROM bank_dataset_row r
               WHERE r.dataset_id = d.id
                 AND r.wilayah_kode IS NOT NULL
                 AND TRIM(r.wilayah_kode) <> ''
            )
          ORDER BY o.nama ASC, d.nama ASC, f.urutan ASC, f.id ASC`
      );

      const tahunRows = await queryDB(
        `SELECT DISTINCT r.tahun
           FROM bank_dataset_row r
           JOIN bank_dataset d ON d.id = r.dataset_id
          WHERE d.klasifikasi = 'terbuka'
            AND d.status = 'disetujui'
            AND r.wilayah_kode IS NOT NULL
            AND TRIM(r.wilayah_kode) <> ''
          ORDER BY r.tahun DESC`
      );

      const titikParams = [];
      let titikWhere = `WHERE klasifikasi = 'terbuka'`;
      if (tahun) {
        titikParams.push(tahun);
        titikWhere += ` AND tahun = $1`;
      }
      const ringkasanTitik = await queryDB(
        `SELECT kategori, COUNT(*)::int AS jumlah
           FROM spasial_titik
           ${titikWhere}
          GROUP BY kategori
          ORDER BY kategori ASC`,
        titikParams
      );

      return res.json({
        indikator: (indikatorRows || []).map((r) => {
          const satuanEfektif = ekstrakSatuanField(r.field_label, r.satuan);
          return {
            ...r,
            satuan: satuanEfektif,
            default_agregasi: defaultAgregasiUntukSatuan(satuanEfektif),
          };
        }),
        tahun_tersedia: (tahunRows || []).map((t) => Number(t.tahun)).filter(Number.isFinite),
        ringkasan_titik: ringkasanTitik || [],
      });
    } catch (err) {
      console.error('[Spasial] publik katalog error:', err.message);
      return res.status(500).json({ error: 'Gagal memuat katalog peta publik' });
    }
  });

  // ════════════════════════════════════════════════════════
  // 15. PORTAL PUBLIK — OVERLAY 1 INDIKATOR + TITIK TERBUKA
  // ════════════════════════════════════════════════════════
  app.get('/api/publik/spasial/overlay', async (req, res) => {
    try {
      const q = req.query || {};
      const datasetId = parsePositiveInt(q.dataset_id);
      const tahun = parseTahun(q.tahun);
      const levelWilayah = LEVEL_WILAYAH_VALID.has(q.level_wilayah) ? q.level_wilayah : 'kecamatan';

      const wilayahDaftar = daftarWilayahUntukLevel(levelWilayah);
      const mapWilayahPublik = (nilaiMap = {}) =>
        wilayahDaftar.map((w) => ({
          wilayah_kode: w.kode,
          nama_wilayah: w.nama,
          ...(levelWilayah === 'desa'
            ? { kecamatan_kode: w.kecamatan_kode, kecamatan_nama: w.kecamatan_nama }
            : {}),
          nilai: nilaiMap[w.kode] ?? null,
        }));

      let dataset = null;
      let wilayah = mapWilayahPublik();

      if (datasetId) {
        const dsRows = await queryDB(
          `SELECT d.id, d.nama, d.satuan, d.klasifikasi, d.status, o.nama AS opd_nama
             FROM bank_dataset d
             LEFT JOIN bank_data_opd o ON o.id = d.opd_id
            WHERE d.id = $1
              AND d.klasifikasi = 'terbuka'
              AND d.status = 'disetujui'`,
          [datasetId]
        );
        const ds = dsRows[0];
        if (!ds || ds.klasifikasi !== 'terbuka' || ds.status !== 'disetujui') {
          return res.status(404).json({
            error: 'Dataset tidak ditemukan atau tidak tersedia untuk publik',
          });
        }

        let fieldKey = String(q.field_key || '').trim();
        let fieldLabel = '';
        if (!fieldKey) {
          const fRows = await queryDB(
            `SELECT nama_field, label FROM bank_dataset_field
              WHERE dataset_id = $1 AND tipe_data IN ('angka', 'desimal')
              ORDER BY urutan ASC, id ASC LIMIT 1`,
            [datasetId]
          );
          fieldKey = fRows?.[0]?.nama_field || '';
          fieldLabel = fRows?.[0]?.label || '';
        } else {
          const fRows = await queryDB(
            `SELECT nama_field, label FROM bank_dataset_field
              WHERE dataset_id = $1 AND nama_field = $2
              LIMIT 1`,
            [datasetId, fieldKey]
          );
          fieldLabel = fRows?.[0]?.label || '';
        }

        const satuanEfektif = ekstrakSatuanField(fieldLabel, ds.satuan);
        dataset = { ...ds, satuan: satuanEfektif, field_label: fieldLabel };

        if (fieldKey) {
          const rParams = [datasetId];
          let rWhere = `dataset_id = $1 AND wilayah_kode IS NOT NULL AND TRIM(wilayah_kode) <> ''`;
          if (tahun) {
            rParams.push(tahun);
            rWhere += ` AND tahun = $${rParams.length}`;
          }
          const rows = await queryDB(
            `SELECT wilayah_kode, tahun, periode, data
               FROM bank_dataset_row
              WHERE ${rWhere}`,
            rParams
          );
          const agregasi = q.agregasi || defaultAgregasiUntukSatuan(satuanEfektif);
          const nilaiMap = agregasiNilaiWilayah(rows, {
            fieldKey,
            agregasi,
            periode: q.periode,
            level: levelWilayah,
          });
          wilayah = mapWilayahPublik(nilaiMap);
        }
      }

      const tCond = [`t.klasifikasi = 'terbuka'`];
      const tParams = [];
      if (tahun) {
        tParams.push(tahun);
        tCond.push(`t.tahun = $${tParams.length}`);
      }
      if (q.kategori_titik) {
        const list = String(q.kategori_titik)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        if (list.length > 0) {
          tParams.push(list);
          tCond.push(`t.kategori = ANY($${tParams.length})`);
        }
      }

      const titik = await queryDB(
        `SELECT t.id, t.kategori, t.sub_kategori, t.nama, t.deskripsi, t.wilayah_kode,
                t.nama_desa_kelurahan, t.alamat, t.lat, t.lng, t.tahun, t.status_kondisi,
                t.nilai_kuantitatif, t.satuan, o.nama AS opd_nama
           FROM spasial_titik t
           LEFT JOIN bank_data_opd o ON o.id = t.opd_id
          WHERE ${tCond.join(' AND ')}
          ORDER BY t.tahun DESC, t.id DESC`,
        tParams
      );

      return res.json({ dataset, wilayah, titik: titik || [] });
    } catch (err) {
      console.error('[Spasial] publik overlay error:', err.message);
      return res.status(500).json({ error: 'Gagal memuat data peta publik' });
    }
  });
}
