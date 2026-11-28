import * as XLSX from "xlsx";

const KECAMATAN_NAMA = {
  "53.12.04": "Tana Righu",
  "53.12.10": "Loli",
  "53.12.11": "Wanokaka",
  "53.12.12": "Lamboya",
  "53.12.15": "Kota Waikabubak",
  "53.12.18": "Laboya Barat",
};

const STATUS_LABEL = {
  usulan_masuk: "Usulan Masuk",
  telaah_bapperida: "Telaah Bapperida",
  verifikasi_opd: "Verifikasi OPD",
  diakomodir_rkpd: "Diakomodir RKPD",
  ditunda: "Ditunda",
  ditolak: "Ditolak",
};

const SELARAS_LABEL = {
  selaras_tinggi: "Selaras Tinggi",
  selaras_sedang: "Selaras Sedang",
  belum_selaras: "Belum Selaras",
};

function parseAngkaExcel(raw) {
  if (raw === undefined || raw === null) return "";
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : "";
  const s = String(raw).trim();
  if (!s) return "";
  // Tangani format angka Indonesia seperti "1.250.000" atau "3,5"
  let normalized = s.replace(/^rp\.?\s*/i, "").replace(/\s+/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(normalized)) {
    normalized = normalized.replace(/\./g, "").replace(",", ".");
  } else if (/^-?\d+,\d+$/.test(normalized)) {
    normalized = normalized.replace(",", ".");
  }
  const n = Number(normalized);
  return Number.isFinite(n) ? n : "";
}

/**
 * Unduh template Excel untuk impor massal usulan POKIR DPRD.
 */
export function unduhTemplateExcelPokir() {
  const wb = XLSX.utils.book_new();

  const contoh = [
    {
      judul_usulan: "Peningkatan Jalan Poros Desa Patiala Bawa - Rua",
      nama_pengusul: "Yohanes Bili, S.IP",
      fraksi: "Fraksi NasDem",
      dapil: "Dapil 3 (Lamboya & Laboya Barat)",
      opd_tujuan_id: "",
      wilayah_kode: "53.12.12",
      nama_desa_kelurahan: "Patiala Bawa",
      alamat_lokasi: "Ruas jalan penghubung dusun II ke pusat desa",
      lat: -9.7124,
      lng: 119.3542,
      volume: 2.5,
      satuan: "km",
      pagu_indikatif: 1250000000,
      uraian: "Perkerasan aspal penetrasi dan drainase sisi jalan untuk akses hasil pertanian.",
    },
    {
      judul_usulan: "Rehabilitasi Sarana Air Bersih Dusun Malata",
      nama_pengusul: "Maria Lende, S.Sos",
      fraksi: "Fraksi Golkar",
      dapil: "Dapil 2 (Tana Righu)",
      opd_tujuan_id: "",
      wilayah_kode: "53.12.04",
      nama_desa_kelurahan: "Malata",
      alamat_lokasi: "Mata air Watu Malata RT 02/RW 01",
      lat: -9.4581,
      lng: 119.4195,
      volume: 1,
      satuan: "paket",
      pagu_indikatif: 450000000,
      uraian: "Pembangunan bak penampung dan pipa distribusi 1.500 meter melayani 140 KK.",
    },
  ];

  const ws = XLSX.utils.json_to_sheet(contoh);
  ws["!cols"] = [
    { wch: 40 }, // judul_usulan
    { wch: 24 }, // nama_pengusul
    { wch: 18 }, // fraksi
    { wch: 28 }, // dapil
    { wch: 14 }, // opd_tujuan_id
    { wch: 14 }, // wilayah_kode
    { wch: 22 }, // nama_desa_kelurahan
    { wch: 32 }, // alamat_lokasi
    { wch: 12 }, // lat
    { wch: 12 }, // lng
    { wch: 10 }, // volume
    { wch: 12 }, // satuan
    { wch: 18 }, // pagu_indikatif
    { wch: 46 }, // uraian
  ];
  XLSX.utils.book_append_sheet(wb, ws, "Usulan POKIR");

  const panduan = [
    { Kolom: "judul_usulan", Keterangan: "Wajib. Judul singkat kegiatan/usulan POKIR DPRD." },
    { Kolom: "nama_pengusul", Keterangan: "Wajib. Nama lengkap anggota DPRD pengusul." },
    { Kolom: "fraksi / dapil", Keterangan: "Opsional. Nama fraksi dan daerah pemilihan pengusul." },
    {
      Kolom: "opd_tujuan_id",
      Keterangan: "Opsional (ID angka OPD di Bank Data). Kosongkan jika belum ditentukan atau jika mengimpor sebagai akun OPD.",
    },
    {
      Kolom: "wilayah_kode",
      Keterangan:
        "Wajib. Kode kecamatan Kab. Sumba Barat: 53.12.04 (Tana Righu), 53.12.10 (Loli), 53.12.11 (Wanokaka), 53.12.12 (Lamboya), 53.12.15 (Kota Waikabubak), 53.12.18 (Laboya Barat).",
    },
    {
      Kolom: "lat / lng",
      Keterangan: "Opsional (harus diisi berpasangan). Koordinat desimal WGS84, contoh lat -9.633 dan lng 119.452.",
    },
    { Kolom: "volume / satuan", Keterangan: "Opsional. Volume numerik (>= 0) dan satuan (km, unit, paket, titik, dll)." },
    { Kolom: "pagu_indikatif", Keterangan: "Angka Rupiah tanpa simbol mata uang (contoh: 500000000). Default 0 bila kosong." },
    { Kolom: "uraian", Keterangan: "Opsional. Keterangan teknis atau rincian manfaat usulan." },
  ];

  const wsPanduan = XLSX.utils.json_to_sheet(panduan);
  wsPanduan["!cols"] = [{ wch: 20 }, { wch: 100 }];
  XLSX.utils.book_append_sheet(wb, wsPanduan, "Panduan");

  XLSX.writeFile(wb, "template-impor-pokir-dprd.xlsx");
}

/**
 * Parse file Excel (.xlsx/.xls/.csv) menjadi array objek usulan POKIR siap kirim ke POST /api/pokir/impor.
 */
export async function parseExcelPokir(file) {
  if (!file) return [];
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const firstSheetName = wb.SheetNames[0];
  if (!firstSheetName) return [];
  const sheet = wb.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: "" });

  const normKey = (k) =>
    String(k || "")
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, "_");

  const hasil = [];
  for (const raw of rawRows) {
    const obj = {};
    for (const [k, v] of Object.entries(raw)) {
      obj[normKey(k)] = v;
    }

    const judulUsulan = String(obj.judul_usulan ?? obj.judul ?? "").trim();
    const namaPengusul = String(obj.nama_pengusul ?? obj.pengusul ?? "").trim();
    const wilayahKode = String(obj.wilayah_kode ?? obj.kode_wilayah ?? obj.kecamatan ?? "").trim();

    // Lewati baris kosong total
    if (!judulUsulan && !namaPengusul && !wilayahKode) continue;

    const latParsed = parseAngkaExcel(obj.lat ?? obj.latitude);
    const lngParsed = parseAngkaExcel(obj.lng ?? obj.lon ?? obj.longitude);
    const volumeParsed = parseAngkaExcel(obj.volume);
    const paguParsed = parseAngkaExcel(obj.pagu_indikatif ?? obj.pagu);
    const opdIdRaw = obj.opd_tujuan_id;
    const opdIdParsed =
      opdIdRaw === "" || opdIdRaw === undefined || opdIdRaw === null
        ? null
        : parseInt(String(opdIdRaw).trim(), 10);

    const item = {
      judul_usulan: judulUsulan,
      nama_pengusul: namaPengusul,
      fraksi: String(obj.fraksi ?? "").trim() || null,
      dapil: String(obj.dapil ?? "").trim() || null,
      opd_tujuan_id: Number.isInteger(opdIdParsed) && opdIdParsed > 0 ? opdIdParsed : null,
      wilayah_kode: wilayahKode,
      nama_desa_kelurahan: String(obj.nama_desa_kelurahan ?? obj.desa_kelurahan ?? obj.desa ?? "").trim() || null,
      alamat_lokasi: String(obj.alamat_lokasi ?? obj.alamat ?? "").trim() || null,
      lat: latParsed === "" ? null : latParsed,
      lng: lngParsed === "" ? null : lngParsed,
      volume: volumeParsed === "" ? null : volumeParsed,
      satuan: String(obj.satuan ?? "").trim() || null,
      pagu_indikatif: paguParsed === "" ? 0 : paguParsed,
      uraian: String(obj.uraian ?? obj.keterangan ?? "").trim() || null,
    };

    if (obj.opd_tujuan && !item.opd_tujuan_id) {
      item.opd_tujuan = String(obj.opd_tujuan).trim();
    }
    if (obj.tahun_rkpd !== undefined && obj.tahun_rkpd !== "") {
      const th = parseInt(String(obj.tahun_rkpd).trim(), 10);
      if (Number.isInteger(th)) item.tahun_rkpd = th;
    }

    hasil.push(item);
  }

  return hasil;
}

/**
 * Ekspor daftar usulan POKIR DPRD beserta ringkasan ke file Excel (.xlsx).
 */
export function eksporPokirExcel({ rows = [], tahun = "", ringkasan = null } = {}) {
  const wb = XLSX.utils.book_new();

  const dataRows = (rows || []).map((r, idx) => ({
    No: idx + 1,
    "Kode POKIR": r.kode_pokir || "",
    "Tahun RKPD": r.tahun_rkpd || "",
    "Judul Usulan": r.judul_usulan || "",
    Pengusul: r.nama_pengusul || "",
    Fraksi: r.fraksi || "",
    Dapil: r.dapil || "",
    "Kode Wilayah": r.wilayah_kode || "",
    Kecamatan: KECAMATAN_NAMA[r.wilayah_kode] || r.wilayah_kode || "",
    "Desa/Kelurahan": r.nama_desa_kelurahan || "",
    "Alamat Lokasi": r.alamat_lokasi || "",
    "OPD Tujuan": r.opd_nama || "",
    Volume: r.volume !== null && r.volume !== undefined ? Number(r.volume) : "",
    Satuan: r.satuan || "",
    "Pagu Indikatif (Rp)": Number(r.pagu_indikatif || 0),
    Lat: r.lat !== null && r.lat !== undefined ? Number(r.lat) : "",
    Lng: r.lng !== null && r.lng !== undefined ? Number(r.lng) : "",
    "Keselarasan Lokus": SELARAS_LABEL[r.keselarasan_lokus] || r.keselarasan_lokus || "",
    Status: STATUS_LABEL[r.status] || r.status || "",
    "Sudah Ada": r.sudah_ada ? "Ya" : "Tidak",
    "Keterangan Sudah Ada": r.keterangan_sudah_ada || "",
    "Catatan Verifikasi OPD": r.catatan_opd || "",
    "Catatan Bapperida": r.catatan_bapperida || "",
    Uraian: r.uraian || "",
  }));

  const wsDaftar = XLSX.utils.json_to_sheet(
    dataRows.length > 0
      ? dataRows
      : [{ No: "", "Kode POKIR": "", "Judul Usulan": "Tidak ada data", "Pagu Indikatif (Rp)": 0 }]
  );
  wsDaftar["!cols"] = [
    { wch: 6 },
    { wch: 16 },
    { wch: 11 },
    { wch: 38 },
    { wch: 22 },
    { wch: 18 },
    { wch: 20 },
    { wch: 13 },
    { wch: 18 },
    { wch: 20 },
    { wch: 28 },
    { wch: 28 },
    { wch: 10 },
    { wch: 10 },
    { wch: 18 },
    { wch: 12 },
    { wch: 12 },
    { wch: 16 },
    { wch: 18 },
    { wch: 11 },
    { wch: 32 },
    { wch: 32 },
    { wch: 32 },
    { wch: 40 },
  ];
  XLSX.utils.book_append_sheet(wb, wsDaftar, "Daftar POKIR");

  if (ringkasan) {
    const ringkasanRows = [
      { Indikator: "Tahun RKPD", Jumlah: tahun || "Semua Tahun", "Pagu (Rp)": "" },
      { Indikator: "Total Usulan", Jumlah: ringkasan.total_usulan ?? 0, "Pagu (Rp)": ringkasan.total_pagu ?? 0 },
      { Indikator: "Diakomodir RKPD", Jumlah: ringkasan.diakomodir_count ?? 0, "Pagu (Rp)": ringkasan.diakomodir_pagu ?? 0 },
      { Indikator: "Selaras Lokus Tinggi", Jumlah: ringkasan.selaras_tinggi_count ?? 0, "Pagu (Rp)": "" },
      { Indikator: "Selaras Lokus Sedang", Jumlah: ringkasan.selaras_sedang_count ?? 0, "Pagu (Rp)": "" },
      { Indikator: "Belum Selaras Lokus", Jumlah: ringkasan.belum_selaras_count ?? 0, "Pagu (Rp)": "" },
    ];
    if (ringkasan.per_status) {
      ringkasanRows.push({ Indikator: "", Jumlah: "", "Pagu (Rp)": "" });
      ringkasanRows.push({ Indikator: "Rincian per Status", Jumlah: "Jumlah", "Pagu (Rp)": "Total Pagu (Rp)" });
      for (const [st, val] of Object.entries(ringkasan.per_status)) {
        ringkasanRows.push({
          Indikator: STATUS_LABEL[st] || st,
          Jumlah: val?.count ?? 0,
          "Pagu (Rp)": val?.pagu ?? 0,
        });
      }
    }
    const wsRingkasan = XLSX.utils.json_to_sheet(ringkasanRows);
    wsRingkasan["!cols"] = [{ wch: 28 }, { wch: 16 }, { wch: 22 }];
    XLSX.utils.book_append_sheet(wb, wsRingkasan, "Ringkasan");
  }

  const suffix = tahun ? String(tahun) : "semua";
  XLSX.writeFile(wb, `pokir-dprd-${suffix}.xlsx`);
}
