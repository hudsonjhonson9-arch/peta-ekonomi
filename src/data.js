export const SECTORS = [
  "Semua Sektor",
  "Perencanaan",
  "Pertanian & Pangan",
  "Perdagangan & UMKM",
  "Pariwisata",
  "Investasi & Industri",
  "Ketenagakerjaan",
  "Keuangan Daerah",
  "Infrastruktur",
  "Kesehatan",
  "Pendidikan",
  "Lingkungan Hidup",
  "Sosial & Kemasyarakatan",
];

export const DOC_TYPES = [
  "Semua Jenis",
  "RPJMD",
  "Renstra",
  "Renja",
  "RKA",
  "Kajian Ekonomi",
  "Laporan Evaluasi",
  "Data Statistik",
  "Notulen Rapat",
];

export const YEARS = ["Semua Tahun", "2027", "2026", "2025", "2024", "2023", "2022", "2021", "2020"];

export const STATUS_LIST = [
  "Semua Status",
  "Diarsipkan",
  "Menunggu Review",
  "Menunggu Persetujuan",
  "Ditolak",
];

export const STATUS_COLOR = {
  Diarsipkan: { bg: "#EFF6FF", text: "#2563EB", darkBg: "#1E3A5F", darkText: "#60A5FA" },
  "Menunggu Review": { bg: "#FFF7ED", text: "#EA580C", darkBg: "#431407", darkText: "#FB923C" },
  "Menunggu Persetujuan": { bg: "#FFFBEB", text: "#D97706", darkBg: "#451A03", darkText: "#FBBF24" },
  Ditolak: { bg: "#FEF2F2", text: "#DC2626", darkBg: "#450A0A", darkText: "#F87171" },
};

export const ROLE_COLOR = {
  Admin: { bg: "#EDE9FE", text: "#7C3AED", darkBg: "#2E1065", darkText: "#A78BFA" },
  Walidata: { bg: "#FEF3C7", text: "#D97706", darkBg: "#451A03", darkText: "#FBBF24" },
  Reviewer: { bg: "#EFF6FF", text: "#2563EB", darkBg: "#1E3A5F", darkText: "#60A5FA" },
  Staf: { bg: "#F0FDF4", text: "#16A34A", darkBg: "#052E16", darkText: "#4ADE80" },
  "Operator Bank Data": { bg: "#ECFEFF", text: "#0E7490", darkBg: "#083344", darkText: "#22D3EE" },
  "Produsen Data": { bg: "#ECFEFF", text: "#0E7490", darkBg: "#083344", darkText: "#22D3EE" },
};

// ═══ Navigasi ══════════════════════════════════════════════════════════════

// Menu dikelompokkan, bukan diratakan jadi satu daftar panjang. Satu sumber
// data dipakai Sidebar (desktop) dan sheet "Lainnya" (mobile) supaya
// pengelompokan yang tampil di keduanya tidak pernah berbeda.
//
// open: kelompok yang terbuka sejak awal. Semua kelompok terbuka supaya tidak
// ada halaman yang ikut hilang dari menu; user bisa menutupnya sendiri dan
// pilihannya diingat. Group dengan semua item disembunyikan (adminOnly,
// misalnya) ikut hilang, bukan tampil sebagai judul kosong.
// Memeriksa apakah pengguna adalah bagian dari internal BAPPERIDA Sumba Barat
export function isOpdBapperidaFrontend(user) {
  if (!user) return false;
  if (user.is_bapperida === true) return true;
  const r = (user.role || "").toLowerCase();
  if (r === "admin" || r === "walidata") return true;
  const instansi = String(user.instansi_id || user.instansi || "").toLowerCase();
  if (instansi.includes("bapperida") || instansi.includes("bappeda")) return true;
  const opdNama = String(user.opd_nama || user.instansi || user.unit || "").toLowerCase();
  const opdId = String(user.opd_id || "");
  return (
    opdNama.includes("bapperida") ||
    opdNama.includes("bappeda") ||
    opdId === "9" ||
    opdNama.includes("sekretariat") ||
    opdNama.includes("ppepd") ||
    opdNama.includes("perencanaan") ||
    opdNama.includes("infrastruktur") ||
    opdNama.includes("kewilayahan") ||
    opdNama.includes("perekonomian") ||
    opdNama.includes("sumber daya alam") ||
    opdNama.includes("pemerintahan") ||
    opdNama.includes("pembangunan manusia") ||
    opdNama.includes("riset") ||
    opdNama.includes("inovasi")
  );
}

export const BANKDATA_CHILDREN = [
  { key: "bankdata", tab: "dataset", label: "Dataset Satu Data", icon: "chart" },
  { key: "bankdata", tab: "kinerja", label: "Indikator Kinerja", icon: "layers" },
  { key: "bankdata", tab: "verifikasi", label: "Verifikasi Dataset", icon: "checkCircle", walidataOnly: true },
];

export const SPM_CHILDREN = [
  { key: "spm", tab: "dashboard", label: "Dashboard SPM", icon: "chart" },
  { key: "spm", tab: "capaian", label: "Capaian per Bidang", icon: "layers" },
  { key: "spm", tab: "referensi", label: "Matriks & Referensi", icon: "file" },
  { key: "spm", tab: "dokumen", label: "Dokumen Pendukung", icon: "folder" },
];

export const KERTAS_KERJA_CHILDREN = [
  { key: "kertas-kerja", tab: "kerja", label: "Matriks Kertas Kerja", icon: "checkCircle" },
  { key: "kertas-kerja", tab: "pohon", label: "Pohon Cascading", icon: "layers" },
];

export const MASTER_SATUDATA_CHILDREN = [
  { key: "master-satudata", tab: "opd", label: "Pengaturan OPD", icon: "building" },
  { key: "master-satudata", tab: "urusan", label: "Urusan", icon: "layers" },
  { key: "master-satudata", tab: "bidang_urusan", label: "Bidang Urusan", icon: "folder" },
  { key: "master-satudata", tab: "hak_akses", label: "Hak Akses Urusan", icon: "shield" },
  { key: "master-satudata", tab: "topik", label: "Topik", icon: "tag" },
  { key: "master-satudata", tab: "sub_topik", label: "Sub Topik", icon: "file" },
  { key: "master-satudata", tab: "satuan", label: "Satuan", icon: "tag" },
  { key: "master-satudata", tab: "daftar_data", label: "Daftar Data (SK)", icon: "checkCircle" },
  { key: "master-satudata", tab: "template_field", label: "Template Field", icon: "layers" },
  { key: "master-satudata", tab: "wilayah", label: "Wilayah", icon: "world" },
  { key: "master-satudata", tab: "reopen", label: "Permintaan Reopen", icon: "clock" },
];

export const KELOLA_KONTEN_CHILDREN = [
  { key: "kelola-konten", tab: "berita", label: "Berita & Artikel", icon: "file" },
  { key: "kelola-konten", tab: "publikasi", label: "Publikasi, SK & Hukum", icon: "archive" },
  { key: "kelola-konten", tab: "tautan", label: "Video & Portal Eksternal", icon: "world" },
  { key: "kelola-konten", tab: "changelog", label: "Changelog Aplikasi", icon: "history" },
];

export const MONITORING_CHILDREN = [
  { key: "monitoring", tab: "api_token", label: "Token API SDPDN", icon: "shield" },
  { key: "monitoring", tab: "health", label: "Kesehatan & Scheduler", icon: "server" },
  { key: "monitoring", tab: "visitor", label: "Data Pengunjung", icon: "users" },
  { key: "monitoring", tab: "page_visits", label: "Kunjungan Halaman", icon: "world" },
  { key: "monitoring", tab: "activity", label: "Log Aktivitas & Metrik", icon: "history" },
  { key: "monitoring", tab: "qna", label: "Pertanyaan Q&A & FAQ", icon: "file" },
  { key: "monitoring", tab: "query_builder", label: "Query Builder & Ekspor", icon: "filter" },
];

export function filterItemChildren(children, role) {
  if (!Array.isArray(children)) return undefined;
  const canVerify = role === "Admin" || role === "Walidata" || role === "Reviewer";
  return children.filter(c => !c.walidataOnly || canVerify);
}

export const NAV_GROUPS = [
  {
    key: "arsip",
    label: "Arsip Digital",
    icon: "archive",
    items: [
      { key: "dashboard-arsip", label: "Dashboard Arsip", icon: "home" },
      { key: "dokumen", label: "Dokumen", icon: "fileText" },
      { key: "agenda-surat", label: "Agenda Surat", icon: "mail" },
      { key: "register-sppd", label: "Register SPPD", icon: "mapPin" },
      { key: "kertas-kerja", label: "Matriks Kertas Kerja", icon: "checkCircle" },
      { key: "progres-perencanaan", label: "Progres Perencanaan", icon: "layers" },
      { key: "screening", label: "Screening RKA", icon: "filter" },
      { key: "standar-harga", label: "Standar Harga", icon: "dollar", adminOnly: true },
      { key: "kategori-dokumen", label: "Jenis Dokumen", icon: "tag", adminOnly: true },
      { key: "sektor", label: "Sektor", icon: "layers", adminOnly: true },
      { key: "audit", label: "Audit Trail", icon: "history", adminOnly: true },
    ],
  },
  {
    key: "satudata",
    label: "Satu Data",
    icon: "chart",
    items: [
      { key: "dashboard-satudata", label: "Dashboard Satu Data", icon: "chart" },
      { key: "bankdata", label: "Bank Data", icon: "database", children: BANKDATA_CHILDREN },
      { key: "spm", label: "Capaian SPM", icon: "shield", children: SPM_CHILDREN },
      { key: "spasial", label: "Peta Spasial & Lokus", icon: "world" },
      { key: "pokir", label: "Manajemen POKIR", icon: "fileText" },
      { key: "master-satudata", label: "Master Satu Data", icon: "building", adminOnly: true, children: MASTER_SATUDATA_CHILDREN },
      { key: "kelola-konten", label: "Kelola Konten", icon: "world", adminOnly: true, children: KELOLA_KONTEN_CHILDREN },
      { key: "monitoring", label: "Monitoring Sistem", icon: "activity", adminOnly: true, children: MONITORING_CHILDREN },
      { key: "pengaturan-website", label: "Pengaturan Website", icon: "settings", adminOnly: true },
      { key: "dokumentasi-api", label: "Dokumentasi API", icon: "code" },
      { key: "publik", label: "Portal Publik", icon: "world" },
    ],
  },
  {
    key: "administrasi",
    label: "Administrasi",
    icon: "building",
    items: [
      { key: "pengguna", label: "Pengguna", icon: "users", adminOnly: true },
      { key: "kelola-role", label: "Kelola Role", icon: "shield", adminOnly: true },
    ],
  },
  {
    key: "referensi",
    label: "Referensi",
    icon: "file",
    items: [
      { key: "panduan", label: "Panduan", icon: "file" },
      { key: "akun", label: "Akun Saya", icon: "users", selalu: true },
    ],
  },
];

// Kelompok yang punya setidaknya satu item boleh ditampilkan untuk user ini.
export function navGroupsUntuk(role, allowedMenus, user) {
  const isBapperida = isOpdBapperidaFrontend(user);

  // Jika pengguna berasal dari OPD lain di Kabupaten Sumba Barat (selain BAPPERIDA / Admin / Walidata):
  // Akses dokumen perencanaan, screening RKA, dan kertas kerja DIBATASI (hanya untuk internal BAPPERIDA).
  // Pengguna OPD lain hanya mengakses modul Satu Data dan Referensi Akun.
  if (user && !isBapperida) {
    return [
      {
        key: "satudata",
        label: "Satu Data",
        icon: "chart",
        items: [
          { key: "dashboard-satudata", label: "Dashboard", icon: "home" },
          { key: "bankdata", label: "Bank Data", icon: "database", children: filterItemChildren(BANKDATA_CHILDREN, role) },
          { key: "spm", label: "Capaian SPM", icon: "shield", children: filterItemChildren(SPM_CHILDREN, role) },
          { key: "spasial", label: "Peta Spasial & Lokus", icon: "world" },
          { key: "pokir", label: "Manajemen POKIR", icon: "fileText" },
          { key: "dokumentasi-api", label: "Dokumentasi API", icon: "code" },
          { key: "publik", label: "Portal Publik", icon: "world" },
        ],
      },
      {
        key: "referensi",
        label: "Referensi",
        icon: "file",
        items: [
          { key: "panduan", label: "Panduan", icon: "file" },
          { key: "akun", label: "Akun Saya", icon: "users", selalu: true },
        ],
      },
    ];
  }

  // Jika role memiliki konfigurasi allowed_menus dinamis dari sd_roles
  if (Array.isArray(allowedMenus) && allowedMenus.length > 0 && role !== "Admin") {
    const set = new Set(allowedMenus);
    return NAV_GROUPS
      .map(g => ({
        ...g,
        items: g.items
          .filter(i => set.has(i.key) || (i.key.startsWith("dashboard") && set.has("dashboard")) || i.selalu)
          .map(i => ({ ...i, children: filterItemChildren(i.children, role) }))
      }))
      .filter(g => g.items.length > 0);
  }
  if (role === "Operator Bank Data" || role === "Produsen Data") {
    return [
      {
        key: "satudata",
        label: "Satu Data",
        icon: "chart",
        items: [
          { key: "dashboard-satudata", label: "Dashboard", icon: "home" },
          { key: "bankdata", label: "Bank Data", icon: "database", children: filterItemChildren(BANKDATA_CHILDREN, role) },
          { key: "spm", label: "Capaian SPM", icon: "shield", children: filterItemChildren(SPM_CHILDREN, role) },
          { key: "spasial", label: "Peta Spasial & Lokus", icon: "world" },
          { key: "pokir", label: "Manajemen POKIR", icon: "fileText" },
          { key: "dokumentasi-api", label: "Dokumentasi API", icon: "code" },
          { key: "publik", label: "Portal Publik", icon: "world" },
        ],
      },
      {
        key: "referensi",
        label: "Referensi",
        icon: "file",
        items: [
          { key: "panduan", label: "Panduan", icon: "file" },
          { key: "akun", label: "Akun Saya", icon: "users", selalu: true },
        ],
      },
    ];
  }
  return NAV_GROUPS
    .map(g => ({
      ...g,
      items: g.items
        .filter(i => !i.adminOnly || role === "Admin" || role === "Walidata")
        .map(i => ({ ...i, children: filterItemChildren(i.children, role) }))
    }))
    .filter(g => g.items.length > 0);
}

// Status lipatan awal: semua kelompok terbuka, lalu ditimpa pilihan user yang
// tersimpan. Nilai di luar daftar kelompok (misalnya versi lama) diabaikan.
export function grupTerbukaAwal(tersimpan = {}) {
  const out = {};
  for (const g of NAV_GROUPS) out[g.key] = g.open !== false;
  for (const g of NAV_GROUPS) if (typeof tersimpan[g.key] === "boolean") out[g.key] = tersimpan[g.key];
  return out;
}

// Item utama di BottomNav. Sheet "Lainnya" mengambil sisanya dari NAV_GROUPS,
// jadi menambah halaman baru cukup di satu tempat.
export const NAV_UTAMA_BOTTOM = ["dashboard", "dokumen", "upload", "pencarian"];

export function navUtamaBottomUntuk(role, user) {
  if (user && !isOpdBapperidaFrontend(user)) {
    return ["dashboard", "bankdata", "spm"];
  }
  return (role === "Operator Bank Data" || role === "Produsen Data") ? ["dashboard", "bankdata", "spm"] : NAV_UTAMA_BOTTOM;
}

export const NAV_BOTTOM_LABEL = {
  dashboard: "Dashboard",
  "dashboard-arsip": "Arsip",
  "dashboard-satudata": "Satu Data",
  dokumen: "Dokumen",
  upload: "Upload",
  pencarian: "Cari",
  bankdata:  "Bank Data",
  spm:       "SPM",
};

export const NAV_BOTTOM_ICON = {
  dashboard: "home",
  dokumen: "fileText",
  upload: "upload",
  pencarian: "search",
  bankdata: "chart",
  spm: "shield",
};

// ═══ Kertas Kerja (Output per Sub Kegiatan) ═══════════════════════════════

export const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

// Jumlah periode dalam setahun = target_per_tahun. Jadi target 12 berarti 12
// dokumen, satu per bulan; target 1 berarti satu dokumen untuk setahun.
// Frekuensi hanya menentukan penamaan periode dan aturan deadline.
export const FREKUENSI = [
  { value: "Bulanan", label: "Bulanan", jumlah: 12 },
  { value: "Triwulan", label: "Triwulan", jumlah: 4 },
  { value: "Semesteran", label: "Semesteran", jumlah: 2 },
  { value: "Tahunan", label: "Tahunan", jumlah: 1 },
  { value: "Lainnya", label: "Lainnya", jumlah: null },
];

export const FREKUENSI_MAP = Object.fromEntries(FREKUENSI.map(f => [f.value, f]));

// Target menentukan frekuensi yang paling pas. Target di luar 1/2/4/12
// tetap sah (jadi N periode bernama "Periode N"), hanya labelnya generik.
export function frekuensiDariTarget(target) {
  const t = parseInt(target, 10);
  if (t === 12) return "Bulanan";
  if (t === 4) return "Triwulan";
  if (t === 2) return "Semesteran";
  if (t === 1) return "Tahunan";
  return "Lainnya";
}

// Jumlah periode yang akan dibuat = target, sama seperti perhitungan server.
export function jumlahPeriode(target) {
  const t = parseInt(target, 10);
  if (!Number.isInteger(t) || t < 1) return 1;
  return Math.min(24, t);
}

// Pilihan deadline per frekuensi. Nilai ini dikirim apa adanya ke kolom
// deadline_rule; perhitungannya di server (lihat hitungDeadline).
export const DEADLINE_PRESET = {
  Bulanan: [
    { value: "next_month:5", label: "Tanggal 5 bulan berikutnya" },
    { value: "next_month:10", label: "Tanggal 10 bulan berikutnya" },
    { value: "next_month:15", label: "Tanggal 15 bulan berikutnya" },
    { value: "next_month:20", label: "Tanggal 20 bulan berikutnya" },
    { value: "next_month:25", label: "Tanggal 25 bulan berikutnya" },
    { value: "next_month:last", label: "Hari terakhir bulan berikutnya" },
  ],
  Triwulan: [
    { value: "quarter_end:5", label: "5 hari setelah akhir kuartal" },
    { value: "quarter_end:10", label: "10 hari setelah akhir kuartal" },
  ],
  Semesteran: [
    { value: "semiannual_end:5", label: "5 hari setelah akhir semester" },
    { value: "semiannual_end:10", label: "10 hari setelah akhir semester" },
  ],
  Tahunan: [
    { value: "year_end", label: "31 Desember tahun tersebut" },
    { value: "next_january", label: "31 Januari tahun berikutnya" },
  ],
  Lainnya: [
    { value: "year_end", label: "31 Desember tahun tersebut" },
    { value: "next_january", label: "31 Januari tahun berikutnya" },
    { value: "next_month:10", label: "Tanggal 10 bulan berikutnya" },
  ],
};

export const DEADLINE_DEFAULT = {
  Bulanan: "next_month:10",
  Triwulan: "quarter_end:10",
  Semesteran: "semiannual_end:10",
  Tahunan: "year_end",
  Lainnya: "year_end",
};

export function labelDeadline(frekuensi, rule) {
  const list = DEADLINE_PRESET[frekuensi] || DEADLINE_PRESET.Tahunan;
  return list.find(d => d.value === rule)?.label || "—";
}

// Hanya Admin yang boleh membuat/mengubah definisi output, mengatur periode
// satu tahun, dan mengoreksi deadline. Semua role boleh melihat & mengunggah.
//
// CATATAN: ini gate di sisi klien saja. Server arsip-digital belum punya
// autentikasi/sesi sama sekali, jadi gate ini bukan pengaman sungguhan.
export function canManageOutput(role) {
  return role === "Admin";
}

// Status periode tidak disimpan di database — diturunkan dari deadline dan
// status dokumen, supaya tidak pernah out-of-sync dengan review dokumen.
export const STATUS_PERIODE = {
  Terlambat: { label: "Terlambat", icon: "alert", color: "#DC2626", darkBg: "#450A0A", darkText: "#F87171" },
  JatuhTempo: { label: "Jatuh tempo", icon: "clock", color: "#EA580C", darkBg: "#431407", darkText: "#FB923C" },
  Menunggu: { label: "Menunggu review", icon: "clock", color: "#D97706", darkBg: "#451A03", darkText: "#FBBF24" },
  Ditolak: { label: "Ditolak", icon: "alert", color: "#DC2626", darkBg: "#450A0A", darkText: "#F87171" },
  Selesai: { label: "Diarsipkan", icon: "checkCircle", color: "#16A34A", darkBg: "#052E16", darkText: "#4ADE80" },
  Belum: { label: "Belum ada", icon: "file", color: "#64748B", darkBg: "#1E293B", darkText: "#94A3B8" },
  TidakBerlaku: { label: "Tidak berlaku", icon: "x", color: "#94A3B8", darkBg: "#1E293B", darkText: "#64748B" },
};

const HARI_MENDATANG = 3;

// p = satu baris kertas_kerja_periode
export function statusPeriode(p, hariIni = new Date()) {
  if (!p) return "Belum";
  if (!p.is_wajib) return "TidakBerlaku";
  if (p.doc_id == null) {
    const d = new Date(p.deadline + "T00:00:00");
    const today = new Date(hariIni.getFullYear(), hariIni.getMonth(), hariIni.getDate());
    if (d < today) return "Terlambat";
    const soon = new Date(today);
    soon.setDate(soon.getDate() + HARI_MENDATANG);
    if (d <= soon) return "JatuhTempo";
    return "Belum";
  }
  if (p.doc_status === "Diarsipkan") return "Selesai";
  if (p.doc_status === "Ditolak") return "Ditolak";
  return "Menunggu";
}

// Progres satu output: hanya periode wajib yang dihitung.
export function progresOutput(output) {
  const wajib = (output.periods || []).filter(p => p.is_wajib);
  // Tanpa periode wajib, total harus 0 — bukan target_per_tahun. Angka target
  // dipakai chip di baris, tapi menghitungnya sebagai "belum terisi" membuat
  // header Kertas Kerja memberontak terhadap ringkasan server (yang hanya
  // menghitung baris yang benar-benar ada), dan keduanya tampak tidak sinkron.
  if (wajib.length === 0) {
    return { terisi: 0, total: 0, persen: 0 };
  }
  const terisi = wajib.filter(p => p.doc_id != null).length;
  const total = wajib.length;
  return { terisi, total, persen: total ? Math.round((terisi / total) * 100) : 0 };
}

export function sisaHari(deadline) {
  const d = new Date(deadline + "T00:00:00");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((d - today) / 86400000);
}

export function formatTanggal(iso) {
  if (!iso) return "—";
  const d = new Date(iso + "T00:00:00");
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`;
}


