import { jsPDF } from "jspdf";
import * as XLSX from "xlsx";

const KATEGORI_PRIORITAS_LABEL = {
  sangat_prioritas: "Sangat Prioritas",
  prioritas: "Prioritas",
  sedang: "Sedang",
  rendah: "Rendah",
};

const AGREGASI_LABEL = {
  avg: "Rata-rata",
  sum: "Jumlah",
  latest: "Terbaru",
  count: "Jumlah Titik",
  sum_nilai: "Jumlah Nilai",
};

const ARAH_LABEL = {
  tinggi_prioritas: "Tinggi = Prioritas",
  rendah_prioritas: "Rendah = Prioritas",
};

function slugify(str) {
  return String(str || "skenario")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "skenario";
}

function fmtNum(val, digits = 2) {
  if (val === null || val === undefined || val === "") return "-";
  const n = Number(val);
  if (!Number.isFinite(n)) return "-";
  return n.toLocaleString("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

function fmtDateId(date = new Date()) {
  try {
    return date.toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/**
 * Ekspor ringkasan Berita Acara Lokus Prioritas RKPD ke PDF menggunakan jsPDF.
 */
export function eksporSkenarioPdf({ skenario = {}, wilayah = [], indikatorConfig = [] } = {}) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  let y = 14;

  const ensureSpace = (needed) => {
    if (y + needed > pageH - 16) {
      doc.addPage();
      y = 14;
    }
  };

  // Kop & Judul
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text("PEMERINTAH KABUPATEN SUMBA BARAT — BAPPERIDA", marginX, y);
  y += 6;

  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  const judul = skenario?.nama || "Ringkasan Analisis Lokus Prioritas RKPD";
  doc.text(judul, marginX, y);
  y += 6;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  const tahun = skenario?.tahun_rkpd || new Date().getFullYear();
  const level = skenario?.level_wilayah === "desa" ? "Desa/Kelurahan" : "Kecamatan";
  const status = skenario?.status === "final" ? "FINAL" : "DRAFT";
  doc.text(
    `Tahun RKPD: ${tahun}   |   Level Wilayah: ${level}   |   Status: ${status}   |   Dicetak: ${fmtDateId()}`,
    marginX,
    y
  );
  y += 3;

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.line(marginX, y, pageW - marginX, y);
  y += 6;

  if (skenario?.deskripsi) {
    const descLines = doc.splitTextToSize(`Keterangan: ${skenario.deskripsi}`, contentW);
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    doc.text(descLines, marginX, y);
    y += descLines.length * 4.2 + 3;
  }

  // Bagian 1: Tabel Bobot Indikator
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text("1. Konfigurasi Indikator & Bobot Skoring", marginX, y);
  y += 4.5;

  const indCols = [
    { label: "No", w: 10, align: "center" },
    { label: "Indikator / Dataset", w: 100, align: "left" },
    { label: "OPD / Sumber", w: 62, align: "left" },
    { label: "Agregasi", w: 28, align: "left" },
    { label: "Arah Prioritas", w: 42, align: "left" },
    { label: "Bobot", w: 27, align: "right" },
  ];

  const drawTableHeader = (cols) => {
    doc.setFillColor(241, 245, 249);
    doc.setDrawColor(203, 213, 225);
    doc.rect(marginX, y, contentW, 7, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(30, 41, 59);
    let cx = marginX;
    for (const c of cols) {
      const tx = c.align === "right" ? cx + c.w - 2 : c.align === "center" ? cx + c.w / 2 : cx + 2;
      doc.text(c.label, tx, y + 4.8, { align: c.align });
      cx += c.w;
    }
    y += 7;
  };

  drawTableHeader(indCols);
  const totalBobot = (indikatorConfig || []).reduce((acc, it) => acc + (Number(it.bobot) || 0), 0);

  if (!indikatorConfig || indikatorConfig.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.rect(marginX, y, contentW, 7);
    doc.text("Belum ada indikator koroplet yang dikonfigurasi.", marginX + 2, y + 4.8);
    y += 7;
  } else {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    indikatorConfig.forEach((ind, idx) => {
      const pct = totalBobot > 0 ? ((Number(ind.bobot) || 0) / totalBobot) * 100 : 0;
      const labelLines = doc.splitTextToSize(String(ind.label || ind.id || "-"), indCols[1].w - 4);
      const opdLines = doc.splitTextToSize(String(ind.opd_nama || ind.sumber || "-"), indCols[2].w - 4);
      const rowH = Math.max(6.5, Math.max(labelLines.length, opdLines.length) * 4 + 2.5);
      ensureSpace(rowH + 2);

      doc.setDrawColor(226, 232, 240);
      doc.rect(marginX, y, contentW, rowH);
      doc.setTextColor(15, 23, 42);

      let cx = marginX;
      doc.text(String(idx + 1), cx + indCols[0].w / 2, y + 4.5, { align: "center" });
      cx += indCols[0].w;

      doc.text(labelLines, cx + 2, y + 4.5);
      cx += indCols[1].w;

      doc.setTextColor(71, 85, 105);
      doc.text(opdLines, cx + 2, y + 4.5);
      cx += indCols[2].w;

      doc.text(AGREGASI_LABEL[ind.agregasi] || ind.agregasi || "Rata-rata", cx + 2, y + 4.5);
      cx += indCols[3].w;

      doc.text(ARAH_LABEL[ind.arah] || "Tinggi = Prioritas", cx + 2, y + 4.5);
      cx += indCols[4].w;

      doc.setTextColor(15, 23, 42);
      doc.text(`${fmtNum(ind.bobot, 0)} (${fmtNum(pct, 1)}%)`, cx + indCols[5].w - 2, y + 4.5, { align: "right" });
      y += rowH;
    });
  }

  y += 7;
  ensureSpace(24);

  // Bagian 2: Tabel Peringkat Lokus Prioritas
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text("2. Peringkat Lokus Prioritas & Catatan Desk Renja", marginX, y);
  y += 4.5;

  const rankCols = [
    { label: "Rank", w: 12, align: "center" },
    { label: "Kecamatan / Wilayah", w: 42, align: "left" },
    { label: "Kode", w: 22, align: "center" },
    { label: "Skor", w: 18, align: "right" },
    { label: "Kategori Prioritas", w: 33, align: "left" },
    { label: "Catatan Desk Renja", w: 78, align: "left" },
    { label: "Rekomendasi OPD", w: 64, align: "left" },
  ];

  drawTableHeader(rankCols);

  const sortedWilayah = [...(wilayah || [])].sort(
    (a, b) => (Number(a.peringkat) || 999) - (Number(b.peringkat) || 999)
  );

  if (sortedWilayah.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.rect(marginX, y, contentW, 7);
    doc.text("Belum ada hasil peringkat wilayah.", marginX + 2, y + 4.8);
    y += 7;
  } else {
    sortedWilayah.forEach((w, idx) => {
      const nama = String(w.nama_wilayah || w.nama || w.wilayah_kode || "-");
      const kode = String(w.wilayah_kode || w.kode || "-");
      const katLabel = KATEGORI_PRIORITAS_LABEL[w.kategori_prioritas] || w.kategori_prioritas || "-";
      const catatan = String(w.catatan_desk || "-");
      const rek = String(w.rekomendasi_opd || "-");

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      const catLines = doc.splitTextToSize(catatan, rankCols[5].w - 4);
      const rekLines = doc.splitTextToSize(rek, rankCols[6].w - 4);
      const namaLines = doc.splitTextToSize(nama, rankCols[1].w - 4);
      const maxLines = Math.max(catLines.length, rekLines.length, namaLines.length, 1);
      const rowH = Math.max(7, maxLines * 4 + 2.8);

      if (y + rowH > pageH - 16) {
        doc.addPage();
        y = 14;
        drawTableHeader(rankCols);
      }

      if (idx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(marginX, y, contentW, rowH, "F");
      }
      doc.setDrawColor(226, 232, 240);
      doc.rect(marginX, y, contentW, rowH);

      let cx = marginX;
      doc.setFont("helvetica", "bold");
      doc.setTextColor(15, 23, 42);
      doc.text(`#${w.peringkat || idx + 1}`, cx + rankCols[0].w / 2, y + 4.6, { align: "center" });
      cx += rankCols[0].w;

      doc.text(namaLines, cx + 2, y + 4.6);
      cx += rankCols[1].w;

      doc.setFont("helvetica", "normal");
      doc.setTextColor(71, 85, 105);
      doc.text(kode, cx + rankCols[2].w / 2, y + 4.6, { align: "center" });
      cx += rankCols[2].w;

      doc.setFont("helvetica", "bold");
      doc.setTextColor(15, 23, 42);
      doc.text(fmtNum(w.skor_komposit, 2), cx + rankCols[3].w - 2, y + 4.6, { align: "right" });
      cx += rankCols[3].w;

      doc.setFont("helvetica", "normal");
      doc.text(katLabel, cx + 2, y + 4.6);
      cx += rankCols[4].w;

      doc.setTextColor(51, 65, 85);
      doc.text(catLines, cx + 2, y + 4.6);
      cx += rankCols[5].w;

      doc.text(rekLines, cx + 2, y + 4.6);
      y += rowH;
    });
  }

  // Footer nomor halaman
  const totalPages = doc.internal.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Dasbor Satu Data Spasial — Kabupaten Sumba Barat`,
      marginX,
      pageH - 7
    );
    doc.text(`Halaman ${p} / ${totalPages}`, pageW - marginX, pageH - 7, { align: "right" });
  }

  const filename = `lokus-rkpd-${tahun}-${slugify(skenario?.nama || "analisis")}.pdf`;
  doc.save(filename);
}

/**
 * Ekspor workbook Excel 3 sheet: Peringkat Lokus, Bobot Indikator, Titik Spasial.
 */
export function eksporSkenarioExcel({ skenario = {}, wilayah = [], titik = [], indikatorConfig } = {}) {
  const wb = XLSX.utils.book_new();
  const tahun = skenario?.tahun_rkpd || new Date().getFullYear();
  const cfg = Array.isArray(indikatorConfig)
    ? indikatorConfig
    : Array.isArray(skenario?.indikator_config)
      ? skenario.indikator_config
      : [];

  // Sheet 1: Peringkat Lokus
  const sortedWilayah = [...(wilayah || [])].sort(
    (a, b) => (Number(a.peringkat) || 999) - (Number(b.peringkat) || 999)
  );
  const rowsLokus = sortedWilayah.map((w, idx) => {
    const base = {
      Peringkat: w.peringkat || idx + 1,
      "Kode Wilayah": w.wilayah_kode || w.kode || "",
      "Nama Wilayah": w.nama_wilayah || w.nama || "",
      "Skor Komposit": w.skor_komposit !== undefined && w.skor_komposit !== null ? Number(w.skor_komposit) : "",
      "Kategori Prioritas": KATEGORI_PRIORITAS_LABEL[w.kategori_prioritas] || w.kategori_prioritas || "",
    };
    if (Array.isArray(w.rincian)) {
      w.rincian.forEach((r) => {
        const lbl = r.label || r.id || "Indikator";
        base[`${lbl} (Nilai)`] = r.nilai_mentah !== null && r.nilai_mentah !== undefined ? Number(r.nilai_mentah) : "";
        base[`${lbl} (Skor)`] = r.skor !== null && r.skor !== undefined ? Number(r.skor) : "";
      });
    }
    base["Catatan Desk Renja"] = w.catatan_desk || "";
    base["Rekomendasi OPD"] = w.rekomendasi_opd || "";
    return base;
  });
  const wsLokus = XLSX.utils.json_to_sheet(
    rowsLokus.length > 0
      ? rowsLokus
      : [{ Peringkat: "", "Kode Wilayah": "", "Nama Wilayah": "", "Skor Komposit": "", "Kategori Prioritas": "", "Catatan Desk Renja": "", "Rekomendasi OPD": "" }]
  );
  wsLokus["!cols"] = [
    { wch: 10 },
    { wch: 14 },
    { wch: 22 },
    { wch: 15 },
    { wch: 18 },
    ...cfg.flatMap(() => [{ wch: 18 }, { wch: 14 }]),
    { wch: 36 },
    { wch: 30 },
  ];
  XLSX.utils.book_append_sheet(wb, wsLokus, "Peringkat Lokus");

  // Sheet 2: Bobot Indikator
  const totalBobot = cfg.reduce((acc, it) => acc + (Number(it.bobot) || 0), 0);
  const rowsBobot = cfg.map((ind, idx) => ({
    No: idx + 1,
    ID: ind.id || "",
    "Label Indikator": ind.label || "",
    Sumber: ind.sumber || "dataset",
    OPD: ind.opd_nama || "",
    "Dataset ID": ind.dataset_id || "",
    "Field Key": ind.field_key || "",
    Agregasi: AGREGASI_LABEL[ind.agregasi] || ind.agregasi || "avg",
    "Arah Prioritas": ARAH_LABEL[ind.arah] || ind.arah || "tinggi_prioritas",
    Bobot: Number(ind.bobot) || 0,
    "Bobot Efektif (%)": totalBobot > 0 ? Number((((Number(ind.bobot) || 0) / totalBobot) * 100).toFixed(2)) : 0,
    Tahun: ind.tahun || tahun,
  }));
  const wsBobot = XLSX.utils.json_to_sheet(
    rowsBobot.length > 0
      ? rowsBobot
      : [{ No: "", "Label Indikator": "Belum ada indikator", Bobot: 0 }]
  );
  wsBobot["!cols"] = [
    { wch: 6 },
    { wch: 16 },
    { wch: 34 },
    { wch: 12 },
    { wch: 26 },
    { wch: 12 },
    { wch: 18 },
    { wch: 14 },
    { wch: 20 },
    { wch: 10 },
    { wch: 16 },
    { wch: 10 },
  ];
  XLSX.utils.book_append_sheet(wb, wsBobot, "Bobot Indikator");

  // Sheet 3: Titik Spasial
  const rowsTitik = (titik || []).map((t) => ({
    ID: t.id || "",
    Nama: t.nama || "",
    Kategori: t.kategori || "",
    "Sub Kategori": t.sub_kategori || "",
    "Kode Wilayah": t.wilayah_kode || "",
    "Desa/Kelurahan": t.nama_desa_kelurahan || "",
    Alamat: t.alamat || "",
    Lat: t.lat !== undefined && t.lat !== null ? Number(t.lat) : "",
    Lng: t.lng !== undefined && t.lng !== null ? Number(t.lng) : "",
    Tahun: t.tahun || "",
    Kondisi: t.status_kondisi || "",
    "Nilai Kuantitatif": t.nilai_kuantitatif !== undefined && t.nilai_kuantitatif !== null ? Number(t.nilai_kuantitatif) : "",
    Satuan: t.satuan || "",
    Klasifikasi: t.klasifikasi || "",
    OPD: t.opd_nama || "",
    Deskripsi: t.deskripsi || "",
  }));
  const wsTitik = XLSX.utils.json_to_sheet(
    rowsTitik.length > 0
      ? rowsTitik
      : [{ Nama: "", Kategori: "", "Kode Wilayah": "", Lat: "", Lng: "", Tahun: "" }]
  );
  wsTitik["!cols"] = [
    { wch: 8 },
    { wch: 30 },
    { wch: 20 },
    { wch: 18 },
    { wch: 14 },
    { wch: 20 },
    { wch: 24 },
    { wch: 12 },
    { wch: 12 },
    { wch: 8 },
    { wch: 14 },
    { wch: 16 },
    { wch: 12 },
    { wch: 12 },
    { wch: 26 },
    { wch: 36 },
  ];
  XLSX.utils.book_append_sheet(wb, wsTitik, "Titik Spasial");

  const filename = `lokus-rkpd-${tahun}-${slugify(skenario?.nama || "analisis")}.xlsx`;
  XLSX.writeFile(wb, filename);
}

/**
 * Unduh template Excel untuk impor massal titik spasial.
 */
export function unduhTemplateExcelTitik() {
  const wb = XLSX.utils.book_new();
  const tahunIni = new Date().getFullYear();

  const contoh = [
    {
      nama: "Ruas Jalan Kabupaten Rua - Patiala",
      kategori: "infrastruktur_pupr",
      sub_kategori: "Jalan Kabupaten",
      wilayah_kode: "53.12.12",
      lat: -9.7124,
      lng: 119.3542,
      tahun: tahunIni,
      status_kondisi: "rusak_berat",
      nilai_kuantitatif: 3.5,
      satuan: "km",
      klasifikasi: "terbuka",
      deskripsi: "Perkerasan rusak berat sepanjang 3,5 km, prioritas penanganan RKPD.",
    },
    {
      nama: "Posyandu Lokus Stunting Malata",
      kategori: "stunting_dinkes",
      sub_kategori: "Posyandu Prioritas",
      wilayah_kode: "53.12.04",
      lat: -9.4581,
      lng: 119.4195,
      tahun: tahunIni,
      status_kondisi: "kritis",
      nilai_kuantitatif: 28,
      satuan: "balita",
      klasifikasi: "terbatas",
      deskripsi: "Lokus intervensi gizi terpadu tahun berjalan.",
    },
  ];

  const ws = XLSX.utils.json_to_sheet(contoh);
  ws["!cols"] = [
    { wch: 34 },
    { wch: 20 },
    { wch: 18 },
    { wch: 14 },
    { wch: 12 },
    { wch: 12 },
    { wch: 8 },
    { wch: 15 },
    { wch: 16 },
    { wch: 12 },
    { wch: 12 },
    { wch: 42 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, "Titik Spasial");

  const panduan = [
    { Kolom: "kategori", "Nilai Valid": "infrastruktur_pupr | stunting_dinkes | kemiskinan_p3ke | fasilitas_umum | ekonomi_sda | lainnya" },
    { Kolom: "wilayah_kode", "Nilai Valid": "53.12.04 (Tana Righu), 53.12.10 (Loli), 53.12.11 (Wanokaka), 53.12.12 (Lamboya), 53.12.15 (Kota Waikabubak), 53.12.18 (Laboya Barat)" },
    { Kolom: "status_kondisi", "Nilai Valid": "baik | rusak_ringan | rusak_berat | kritis | rencana" },
    { Kolom: "klasifikasi", "Nilai Valid": "terbuka | terbatas" },
    { Kolom: "lat / lng", "Nilai Valid": "Koordinat desimal WGS84 (lat antara -11 s.d. 6, lng antara 95 s.d. 141)" },
  ];
  const wsPanduan = XLSX.utils.json_to_sheet(panduan);
  wsPanduan["!cols"] = [{ wch: 18 }, { wch: 96 }];
  XLSX.utils.book_append_sheet(wb, wsPanduan, "Panduan");

  XLSX.writeFile(wb, "template-impor-titik-spasial.xlsx");
}

/**
 * Parse file Excel (.xlsx/.xls/.csv) menjadi array objek titik spasial siap kirim ke POST /api/spasial/titik/impor.
 */
export async function parseExcelTitik(file) {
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

    const nama = String(obj.nama ?? "").trim();
    const wilayahKode = String(obj.wilayah_kode ?? obj.kode_wilayah ?? "").trim();
    const lat = obj.lat ?? obj.latitude ?? "";
    const lng = obj.lng ?? obj.lon ?? obj.longitude ?? "";

    // Lewati baris kosong total
    if (!nama && !wilayahKode && lat === "" && lng === "") continue;

    hasil.push({
      nama,
      kategori: String(obj.kategori ?? "lainnya").trim() || "lainnya",
      sub_kategori: String(obj.sub_kategori ?? "").trim() || null,
      wilayah_kode: wilayahKode,
      lat: lat === "" ? "" : Number(String(lat).replace(",", ".")),
      lng: lng === "" ? "" : Number(String(lng).replace(",", ".")),
      tahun: obj.tahun === "" || obj.tahun === undefined ? new Date().getFullYear() : parseInt(obj.tahun, 10),
      status_kondisi: String(obj.status_kondisi ?? obj.kondisi ?? "baik").trim() || "baik",
      nilai_kuantitatif:
        obj.nilai_kuantitatif === "" || obj.nilai_kuantitatif === undefined
          ? null
          : Number(String(obj.nilai_kuantitatif).replace(",", ".")),
      satuan: String(obj.satuan ?? "").trim() || null,
      klasifikasi: String(obj.klasifikasi ?? "terbuka").trim() || "terbuka",
      deskripsi: String(obj.deskripsi ?? "").trim() || null,
    });
  }

  return hasil;
}
