import { useState, useEffect, useMemo, useCallback, useContext } from "react";
import { ThemeContext } from "../App.jsx";
import { api } from "../hooks.js";
import { isOpdBapperidaFrontend } from "../data.js";
import useResponsive from "../useResponsive.js";
import { Icon, Modal } from "./ui.jsx";
import PetaInteraktifSumbaBarat from "./PetaInteraktifSumbaBarat.jsx";
import {
  unduhTemplateExcelPokir,
  parseExcelPokir,
  eksporPokirExcel,
} from "./PokirExport.js";

const KECAMATAN_LIST = [
  { kode: "53.12.04", nama: "Tana Righu" },
  { kode: "53.12.10", nama: "Loli" },
  { kode: "53.12.11", nama: "Wanokaka" },
  { kode: "53.12.12", nama: "Lamboya" },
  { kode: "53.12.15", nama: "Kota Waikabubak" },
  { kode: "53.12.18", nama: "Laboya Barat" },
];

const KECAMATAN_MAP = Object.fromEntries(KECAMATAN_LIST.map((k) => [k.kode, k.nama]));

const STATUS_META = {
  usulan_masuk: {
    label: "Usulan Masuk",
    color: "#334155",
    bg: "#F1F5F9",
    darkColor: "#CBD5E1",
    darkBg: "#1E293B",
  },
  telaah_bapperida: {
    label: "Telaah Bapperida",
    color: "#1D4ED8",
    bg: "#EFF6FF",
    darkColor: "#93C5FD",
    darkBg: "#1E3A8A",
  },
  verifikasi_opd: {
    label: "Verifikasi OPD",
    color: "#B45309",
    bg: "#FFFBEB",
    darkColor: "#FCD34D",
    darkBg: "#451A03",
  },
  diakomodir_rkpd: {
    label: "Diakomodir RKPD",
    color: "#15803D",
    bg: "#F0FDF4",
    darkColor: "#86EFAC",
    darkBg: "#14532D",
  },
  ditunda: {
    label: "Ditunda",
    color: "#C2410C",
    bg: "#FFF7ED",
    darkColor: "#FDBA74",
    darkBg: "#431407",
  },
  ditolak: {
    label: "Ditolak",
    color: "#B91C1C",
    bg: "#FEF2F2",
    darkColor: "#FCA5A5",
    darkBg: "#450A0A",
  },
};

const SELARAS_META = {
  selaras_tinggi: {
    label: "Selaras Tinggi",
    color: "#15803D",
    bg: "#DCFCE7",
    darkColor: "#86EFAC",
    darkBg: "#14532D",
  },
  selaras_sedang: {
    label: "Selaras Sedang",
    color: "#B45309",
    bg: "#FEF3C7",
    darkColor: "#FCD34D",
    darkBg: "#451A03",
  },
  belum_selaras: {
    label: "Belum Selaras",
    color: "#475569",
    bg: "#F1F5F9",
    darkColor: "#94A3B8",
    darkBg: "#1E293B",
  },
};

const STATUS_AKHIR = new Set(["diakomodir_rkpd", "ditunda", "ditolak"]);

function formatIndikasiSingkat(ind) {
  if (!ind) return "";
  const jarak =
    ind.jarak_meter !== null && ind.jarak_meter !== undefined && Number.isFinite(Number(ind.jarak_meter))
      ? ` — jarak ${Math.round(Number(ind.jarak_meter))} m`
      : "";
  if (ind.tipe === "titik_eksisting") {
    const meta = [ind.kategori, ind.tahun].filter(Boolean).join(", ");
    const kondisi = ind.status_kondisi ? ` [${ind.status_kondisi}]` : "";
    return `Titik Eksisting: ${ind.nama || "Lokasi Spasial"}${meta ? ` (${meta})` : ""}${kondisi}${jarak}`;
  }
  const th = ind.tahun_rkpd || ind.tahun;
  const labelPokir = [ind.kode_pokir || (ind.id ? `#${ind.id}` : ""), ind.judul_usulan || ind.nama]
    .filter(Boolean)
    .join(" — ");
  return `Mirip POKIR: ${labelPokir}${th ? ` (${th})` : ""}${jarak}`;
}

function fmtRupiah(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "Rp 0";
  return `Rp ${Math.round(n).toLocaleString("id-ID")}`;
}

function fmtRupiahSingkat(val) {
  const n = Number(val || 0);
  if (!Number.isFinite(n)) return "Rp 0";
  if (n >= 1_000_000_000) {
    return `Rp ${(n / 1_000_000_000).toLocaleString("id-ID", { maximumFractionDigits: 2 })} M`;
  }
  if (n >= 1_000_000) {
    return `Rp ${(n / 1_000_000).toLocaleString("id-ID", { maximumFractionDigits: 1 })} Jt`;
  }
  return `Rp ${Math.round(n).toLocaleString("id-ID")}`;
}

function fmtWaktu(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(iso);
  }
}

function defaultFormPokir(tahunDefault, user, isBapperida) {
  return {
    tahun_rkpd: tahunDefault || new Date().getFullYear() + 1,
    judul_usulan: "",
    nama_pengusul: "",
    fraksi: "",
    dapil: "",
    opd_tujuan_id: !isBapperida && user?.opd_id ? String(user.opd_id) : "",
    wilayah_kode: "53.12.15",
    nama_desa_kelurahan: "",
    alamat_lokasi: "",
    lat: "",
    lng: "",
    volume: "",
    satuan: "",
    pagu_indikatif: "",
    uraian: "",
  };
}

function StatusPill({ status, isDark }) {
  const m = STATUS_META[status] || STATUS_META.usulan_masuk;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        padding: "3px 9px",
        borderRadius: 6,
        fontSize: 11,
        fontWeight: 600,
        whiteSpace: "nowrap",
        color: isDark ? m.darkColor : m.color,
        background: isDark ? m.darkBg : m.bg,
      }}
    >
      {m.label}
    </span>
  );
}

function SelarasIndicator({ value, isDark }) {
  const m = SELARAS_META[value] || SELARAS_META.belum_selaras;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontSize: 12,
        fontWeight: 600,
        whiteSpace: "nowrap",
        color: isDark ? m.darkColor : m.color,
      }}
    >
      <span
        style={{
          width: 7,
          height: 7,
          borderRadius: 99,
          background: isDark ? m.darkColor : m.color,
          flexShrink: 0,
        }}
      />
      {m.label}
    </span>
  );
}

export default function PokirPage({ user, showToast }) {
  const { T, isDark } = useContext(ThemeContext);
  const { isMobile } = useResponsive();

  // Hak akses (selaras server/kebijakan.js)
  const isBapperida = useMemo(() => isOpdBapperidaFrontend(user), [user]);
  const isAdmin = user?.role === "Admin" || user?.base_level === "Admin";
  const isReview =
    isAdmin ||
    user?.role === "Reviewer" ||
    user?.role === "Walidata" ||
    user?.base_level === "Reviewer";
  const canWrite =
    isAdmin ||
    user?.role === "Operator Bank Data" ||
    user?.role === "Produsen Data" ||
    user?.base_level === "Operator Bank Data" ||
    user?.opd_scoped === true;

  const currentYear = new Date().getFullYear();
  const tahunOptions = useMemo(() => {
    return [currentYear + 2, currentYear + 1, currentYear, currentYear - 1, currentYear - 2];
  }, [currentYear]);

  // Filter state
  const [tahunFilter, setTahunFilter] = useState(String(currentYear + 1));
  const [wilayahFilter, setWilayahFilter] = useState("");
  const [opdFilter, setOpdFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [filterSudahAda, setFilterSudahAda] = useState("SEMUA");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  // Debounce search
  useEffect(() => {
    const t = setTimeout(() => setSearchQuery(searchInput.trim()), 260);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Data state
  const [opdList, setOpdList] = useState([]);
  const [ringkasan, setRingkasan] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [ringkasanLoading, setRingkasanLoading] = useState(true);

  // Modal Tambah / Edit
  const [formOpen, setFormOpen] = useState(false);
  const [editingRow, setEditingRow] = useState(null);
  const [form, setForm] = useState(() => defaultFormPokir(currentYear + 1, user, isBapperida));
  const [savingForm, setSavingForm] = useState(false);
  const [showMapPicker, setShowMapPicker] = useState(false);

  // Modal Impor Excel
  const [imporOpen, setImporOpen] = useState(false);
  const [imporTahun, setImporTahun] = useState(String(currentYear + 1));
  const [imporRows, setImporRows] = useState([]);
  const [imporFileName, setImporFileName] = useState("");
  const [imporErrors, setImporErrors] = useState([]);
  const [importing, setImporting] = useState(false);

  // Modal Detail & Workflow
  const [detailRow, setDetailRow] = useState(null);
  const [riwayat, setRiwayat] = useState([]);
  const [riwayatLoading, setRiwayatLoading] = useState(false);
  const [catatanOpdInput, setCatatanOpdInput] = useState("");
  const [savingVerifOpd, setSavingVerifOpd] = useState(false);
  const [catatanStatusInput, setCatatanStatusInput] = useState("");
  const [savingStatus, setSavingStatus] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Status Sudah Ada / Eksisting (quick-action modal & inline detail form)
  const [sudahAdaModalRow, setSudahAdaModalRow] = useState(null);
  const [sudahAdaKeterangan, setSudahAdaKeterangan] = useState("");
  const [detailSudahAdaKeterangan, setDetailSudahAdaKeterangan] = useState("");
  const [savingSudahAda, setSavingSudahAda] = useState(false);

  const notify = useCallback(
    (msg, type = "success") => {
      if (typeof showToast === "function") showToast(msg, type);
    },
    [showToast]
  );

  // Load daftar OPD
  useEffect(() => {
    let active = true;
    api("/api/bankdata/opd")
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
        setOpdList(list);
      })
      .catch(() => {
        if (active) setOpdList([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadRingkasan = useCallback(async () => {
    setRingkasanLoading(true);
    try {
      const params = new URLSearchParams();
      if (tahunFilter) params.set("tahun_rkpd", tahunFilter);
      const qs = params.toString();
      const res = await api(`/api/pokir/ringkasan${qs ? `?${qs}` : ""}`);
      setRingkasan(res?.data || null);
    } catch (err) {
      notify(err.message || "Gagal memuat ringkasan POKIR", "error");
    } finally {
      setRingkasanLoading(false);
    }
  }, [tahunFilter, notify]);

  const loadDaftar = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (tahunFilter) params.set("tahun_rkpd", tahunFilter);
      if (wilayahFilter) params.set("wilayah_kode", wilayahFilter);
      if (isBapperida && opdFilter) params.set("opd_tujuan_id", opdFilter);
      if (statusFilter) params.set("status", statusFilter);
      if (searchQuery) params.set("q", searchQuery);
      const qs = params.toString();
      const res = await api(`/api/pokir${qs ? `?${qs}` : ""}`);
      setRows(Array.isArray(res?.data) ? res.data : []);
    } catch (err) {
      notify(err.message || "Gagal memuat daftar usulan POKIR", "error");
    } finally {
      setLoading(false);
    }
  }, [tahunFilter, wilayahFilter, isBapperida, opdFilter, statusFilter, searchQuery, notify]);

  useEffect(() => {
    loadRingkasan();
  }, [loadRingkasan]);

  useEffect(() => {
    loadDaftar();
  }, [loadDaftar]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadRingkasan(), loadDaftar()]);
  }, [loadRingkasan, loadDaftar]);

  // Load riwayat saat detailRow dibuka
  const loadRiwayat = useCallback(async (id) => {
    if (!id) return;
    setRiwayatLoading(true);
    try {
      const res = await api(`/api/pokir/${id}/riwayat`);
      setRiwayat(Array.isArray(res?.data) ? res.data : []);
    } catch {
      setRiwayat([]);
    } finally {
      setRiwayatLoading(false);
    }
  }, []);

  const openDetail = (row) => {
    setDetailRow(row);
    setCatatanOpdInput(row.catatan_opd || "");
    setCatatanStatusInput("");
    setDetailSudahAdaKeterangan(row.keterangan_sudah_ada || "");
    setConfirmDelete(false);
    loadRiwayat(row.id);
  };

  const openTambah = () => {
    setEditingRow(null);
    setForm(defaultFormPokir(Number(tahunFilter) || currentYear + 1, user, isBapperida));
    setShowMapPicker(false);
    setFormOpen(true);
  };

  const openEdit = (row) => {
    setEditingRow(row);
    setForm({
      tahun_rkpd: row.tahun_rkpd || currentYear + 1,
      judul_usulan: row.judul_usulan || "",
      nama_pengusul: row.nama_pengusul || "",
      fraksi: row.fraksi || "",
      dapil: row.dapil || "",
      opd_tujuan_id: row.opd_tujuan_id ? String(row.opd_tujuan_id) : "",
      wilayah_kode: row.wilayah_kode || "53.12.15",
      nama_desa_kelurahan: row.nama_desa_kelurahan || "",
      alamat_lokasi: row.alamat_lokasi || "",
      lat: row.lat !== null && row.lat !== undefined ? String(row.lat) : "",
      lng: row.lng !== null && row.lng !== undefined ? String(row.lng) : "",
      volume: row.volume !== null && row.volume !== undefined ? String(row.volume) : "",
      satuan: row.satuan || "",
      pagu_indikatif: row.pagu_indikatif !== null && row.pagu_indikatif !== undefined ? String(row.pagu_indikatif) : "",
      uraian: row.uraian || "",
    });
    setShowMapPicker(false);
    setFormOpen(true);
  };

  const isCoreLocked = Boolean(editingRow && !isBapperida && editingRow.status !== "usulan_masuk");

  const handleSubmitForm = async (e) => {
    e.preventDefault();
    if (!form.judul_usulan.trim() || !form.nama_pengusul.trim()) {
      notify("Judul usulan dan nama pengusul wajib diisi", "error");
      return;
    }
    const hasLat = String(form.lat).trim() !== "";
    const hasLng = String(form.lng).trim() !== "";
    if (hasLat !== hasLng) {
      notify("Koordinat lat dan lng harus diisi berpasangan atau kosongkan keduanya", "error");
      return;
    }

    const payload = {
      tahun_rkpd: Number(form.tahun_rkpd),
      judul_usulan: form.judul_usulan.trim(),
      nama_pengusul: form.nama_pengusul.trim(),
      fraksi: form.fraksi.trim() || null,
      dapil: form.dapil.trim() || null,
      opd_tujuan_id: form.opd_tujuan_id ? Number(form.opd_tujuan_id) : null,
      wilayah_kode: form.wilayah_kode,
      nama_desa_kelurahan: form.nama_desa_kelurahan.trim() || null,
      alamat_lokasi: form.alamat_lokasi.trim() || null,
      lat: hasLat ? Number(form.lat) : null,
      lng: hasLng ? Number(form.lng) : null,
      volume: String(form.volume).trim() !== "" ? Number(form.volume) : null,
      satuan: form.satuan.trim() || null,
      pagu_indikatif: String(form.pagu_indikatif).trim() !== "" ? Number(form.pagu_indikatif) : 0,
      uraian: form.uraian.trim() || null,
    };

    setSavingForm(true);
    try {
      if (editingRow) {
        await api(`/api/pokir/${editingRow.id}`, "PUT", payload);
        notify("Usulan POKIR berhasil diperbarui");
      } else {
        await api("/api/pokir", "POST", payload);
        notify("Usulan POKIR baru berhasil ditambahkan");
      }
      setFormOpen(false);
      await refreshAll();
    } catch (err) {
      notify(err.message || "Gagal menyimpan usulan POKIR", "error");
    } finally {
      setSavingForm(false);
    }
  };

  // Impor Excel handlers
  const handleFileImpor = async (e) => {
    const file = e.target.files?.[0];
    setImporErrors([]);
    if (!file) {
      setImporRows([]);
      setImporFileName("");
      return;
    }
    try {
      const parsed = await parseExcelPokir(file);
      setImporRows(parsed);
      setImporFileName(file.name);
      if (parsed.length === 0) {
        notify("Tidak ada baris usulan yang ditemukan pada file tersebut", "error");
      }
    } catch (err) {
      notify(err.message || "Gagal membaca file Excel", "error");
      setImporRows([]);
    }
  };

  const handleSubmitImpor = async () => {
    if (imporRows.length === 0) {
      notify("Pilih file Excel terlebih dahulu", "error");
      return;
    }
    setImporting(true);
    setImporErrors([]);
    try {
      const res = await fetch("/api/pokir/impor", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tahun_rkpd: Number(imporTahun) || currentYear + 1,
          items: imporRows,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (Array.isArray(json.errors) && json.errors.length > 0) {
          setImporErrors(json.errors);
        }
        throw new Error(json.error || `Gagal impor (${res.status})`);
      }
      notify(`${json.inserted || imporRows.length} usulan POKIR berhasil diimpor`);
      setImporOpen(false);
      setImporRows([]);
      setImporFileName("");
      await refreshAll();
    } catch (err) {
      notify(err.message || "Gagal mengimpor usulan POKIR", "error");
    } finally {
      setImporting(false);
    }
  };

  // Verifikasi Teknis OPD
  const canVerifyOpd = Boolean(
    detailRow &&
      detailRow.status === "verifikasi_opd" &&
      canWrite &&
      (isBapperida || (user?.opd_id && Number(user.opd_id) === Number(detailRow.opd_tujuan_id)))
  );

  const handleVerifikasiOpd = async (e) => {
    e.preventDefault();
    const cat = catatanOpdInput.trim();
    if (!cat) {
      notify("Catatan hasil verifikasi teknis OPD wajib diisi", "error");
      return;
    }
    setSavingVerifOpd(true);
    try {
      const res = await api(`/api/pokir/${detailRow.id}/verifikasi-opd`, "PATCH", {
        catatan_opd: cat,
      });
      const updated = res?.data;
      if (updated) {
        setDetailRow((prev) => ({ ...prev, ...updated }));
      }
      notify("Verifikasi teknis OPD berhasil disimpan");
      await Promise.all([refreshAll(), loadRiwayat(detailRow.id)]);
    } catch (err) {
      notify(err.message || "Gagal menyimpan verifikasi OPD", "error");
    } finally {
      setSavingVerifOpd(false);
    }
  };

  // Transisi Status Bapperida
  const canManageStatus = Boolean(detailRow && isReview && isBapperida);

  const handleTransisiStatus = async (statusTujuan) => {
    const cat = catatanStatusInput.trim();
    const butuhCatatan =
      statusTujuan === "ditunda" || statusTujuan === "ditolak" || statusTujuan === "reopen";
    if (butuhCatatan && !cat) {
      notify("Catatan alasan wajib diisi untuk keputusan Ditunda, Ditolak, atau Reopen", "error");
      return;
    }
    setSavingStatus(true);
    try {
      const res = await api(`/api/pokir/${detailRow.id}/status`, "PATCH", {
        status_baru: statusTujuan,
        catatan: cat,
      });
      const updated = res?.data;
      if (updated) {
        setDetailRow((prev) => ({ ...prev, ...updated }));
      }
      setCatatanStatusInput("");
      notify("Status usulan POKIR berhasil diperbarui");
      await Promise.all([refreshAll(), loadRiwayat(detailRow.id)]);
    } catch (err) {
      notify(err.message || "Gagal mengubah status usulan POKIR", "error");
    } finally {
      setSavingStatus(false);
    }
  };

  // Hapus POKIR (Admin)
  const handleDelete = async () => {
    if (!detailRow) return;
    setDeleting(true);
    try {
      await api(`/api/pokir/${detailRow.id}`, "DELETE");
      notify("Usulan POKIR berhasil dihapus");
      setDetailRow(null);
      setConfirmDelete(false);
      await refreshAll();
    } catch (err) {
      notify(err.message || "Gagal menghapus usulan POKIR", "error");
    } finally {
      setDeleting(false);
    }
  };

  const displayedRows = useMemo(() => {
    if (filterSudahAda === "BELUM") return rows.filter((r) => !r.sudah_ada);
    if (filterSudahAda === "SUDAH") return rows.filter((r) => r.sudah_ada === true);
    if (filterSudahAda === "POTENSI") return rows.filter((r) => !r.sudah_ada && r.potensi_sudah_ada === true);
    return rows;
  }, [rows, filterSudahAda]);

  const canToggleSudahAdaDetail = Boolean(
    detailRow &&
      canWrite &&
      (isBapperida || (user?.opd_id && Number(user.opd_id) === Number(detailRow.opd_tujuan_id)))
  );

  const openSudahAdaModal = (row) => {
    setSudahAdaModalRow(row);
    setSudahAdaKeterangan(row.keterangan_sudah_ada || "");
  };

  const handleToggleSudahAda = async (targetRow, nextSudahAda, keteranganText = "") => {
    if (!targetRow) return;
    setSavingSudahAda(true);
    try {
      const payload = {
        sudah_ada: Boolean(nextSudahAda),
        keterangan_sudah_ada: nextSudahAda ? String(keteranganText || "").trim() : "",
      };
      const res = await api(`/api/pokir/${targetRow.id}/sudah-ada`, "PATCH", payload);
      const updated = res?.data || {
        sudah_ada: payload.sudah_ada,
        keterangan_sudah_ada: payload.keterangan_sudah_ada || null,
      };
      notify(
        nextSudahAda
          ? "Usulan berhasil ditandai sebagai Sudah Ada / Eksisting"
          : "Tanda Sudah Ada berhasil dibatalkan"
      );
      if (detailRow && detailRow.id === targetRow.id) {
        setDetailRow((prev) => (prev ? { ...prev, ...updated } : prev));
        setDetailSudahAdaKeterangan(updated.keterangan_sudah_ada || "");
      }
      if (sudahAdaModalRow && sudahAdaModalRow.id === targetRow.id) {
        setSudahAdaModalRow(null);
        setSudahAdaKeterangan("");
      }
      await refreshAll();
      if (detailRow && detailRow.id === targetRow.id) {
        loadRiwayat(targetRow.id);
      }
    } catch (err) {
      notify(err.message || "Gagal memperbarui status sudah ada", "error");
    } finally {
      setSavingSudahAda(false);
    }
  };

  const handleExport = () => {
    eksporPokirExcel({ rows: displayedRows, tahun: tahunFilter, ringkasan });
    notify("File Excel POKIR berhasil diunduh");
  };

  // Styling helpers
  const inputStyle = {
    width: "100%",
    boxSizing: "border-box",
    padding: "8px 11px",
    borderRadius: 8,
    border: `1px solid ${T.border}`,
    background: T.bg,
    color: T.text,
    fontSize: 13,
    fontFamily: T.font,
    outline: "none",
  };

  const labelStyle = {
    display: "block",
    fontSize: 12,
    fontWeight: 600,
    color: T.textSecondary,
    marginBottom: 5,
  };

  const btnPrimary = {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "8px 14px",
    borderRadius: 8,
    border: "none",
    background: T.primary,
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
    whiteSpace: "nowrap",
  };

  const btnOutline = {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "8px 12px",
    borderRadius: 8,
    border: `1px solid ${T.border}`,
    background: T.card,
    color: T.text,
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
    whiteSpace: "nowrap",
  };

  const totalSelaras =
    (ringkasan?.selaras_tinggi_count || 0) + (ringkasan?.selaras_sedang_count || 0);
  const pctDiakomodir =
    ringkasan?.total_usulan > 0
      ? Math.round((ringkasan.diakomodir_count / ringkasan.total_usulan) * 100)
      : 0;
  const pctSelaras =
    ringkasan?.total_usulan > 0
      ? Math.round((totalSelaras / ringkasan.total_usulan) * 100)
      : 0;
  const sudahAdaCount = Number(ringkasan?.sudah_ada_count || 0);
  const paguEfektif =
    ringkasan?.pagu_efektif !== undefined && ringkasan?.pagu_efektif !== null
      ? Number(ringkasan.pagu_efektif)
      : Math.max(0, Number(ringkasan?.total_pagu || 0) - Number(ringkasan?.sudah_ada_pagu || 0));

  const pickPreviewTitik = useMemo(() => {
    const latNum = Number(form.lat);
    const lngNum = Number(form.lng);
    if (
      String(form.lat).trim() !== "" &&
      String(form.lng).trim() !== "" &&
      Number.isFinite(latNum) &&
      Number.isFinite(lngNum)
    ) {
      return [
        {
          id: "preview-pokir",
          nama: form.judul_usulan || "Titik Usulan POKIR",
          kategori: "lainnya",
          lat: latNum,
          lng: lngNum,
        },
      ];
    }
    return [];
  }, [form.lat, form.lng, form.judul_usulan]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Header & Aksi Utama */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <div>
          <h2
            style={{
              margin: 0,
              fontSize: isMobile ? 19 : 22,
              fontWeight: 700,
              color: T.text,
              letterSpacing: "-0.01em",
            }}
          >
            Usulan Pokok-Pokok Pikiran DPRD
          </h2>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: T.textSecondary }}>
            {isBapperida
              ? "Telaah usulan POKIR lintas OPD, verifikasi teknis, dan keselarasan lokus prioritas RKPD."
              : `Daftar usulan POKIR yang ditujukan ke ${user?.opd_nama || "OPD Anda"} untuk verifikasi teknis.`}
          </p>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button type="button" onClick={handleExport} style={btnOutline} disabled={loading}>
            <Icon name="download" size={14} /> Ekspor Excel
          </button>
          {canWrite && (
            <button
              type="button"
              onClick={() => {
                setImporTahun(tahunFilter || String(currentYear + 1));
                setImporRows([]);
                setImporFileName("");
                setImporErrors([]);
                setImporOpen(true);
              }}
              style={btnOutline}
            >
              <Icon name="upload" size={14} /> Impor Excel
            </button>
          )}
          {canWrite && (
            <button type="button" onClick={openTambah} style={btnPrimary}>
              <Icon name="plus" size={14} /> Tambah POKIR
            </button>
          )}
        </div>
      </div>

      {/* 4 Kartu Ringkasan KPI */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, minmax(0, 1fr))",
          gap: 12,
        }}
      >
        {ringkasanLoading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              style={{
                background: T.card,
                border: `1px solid ${T.border}`,
                borderRadius: 12,
                padding: 16,
              }}
            >
              <div style={{ height: 12, width: "55%", borderRadius: 4, background: T.border, opacity: 0.6 }} />
              <div style={{ height: 26, width: "70%", borderRadius: 6, background: T.border, opacity: 0.45, marginTop: 10 }} />
              <div style={{ height: 11, width: "80%", borderRadius: 4, background: T.border, opacity: 0.35, marginTop: 10 }} />
            </div>
          ))
        ) : (
          <>
            <div
              style={{
                background: T.card,
                border: `1px solid ${T.border}`,
                borderRadius: 12,
                padding: 16,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary }}>
                Total Usulan POKIR
              </div>
              <div
                style={{
                  fontSize: 26,
                  fontWeight: 700,
                  color: T.text,
                  marginTop: 6,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {(ringkasan?.total_usulan || 0).toLocaleString("id-ID")}
              </div>
              <div style={{ fontSize: 12, color: T.textMuted, marginTop: 6, fontVariantNumeric: "tabular-nums" }}>
                {(ringkasan?.per_status?.verifikasi_opd?.count || 0)} verifikasi OPD · Sudah Ada:{" "}
                {sudahAdaCount.toLocaleString("id-ID")} usulan
              </div>
            </div>

            <div
              style={{
                background: T.card,
                border: `1px solid ${T.border}`,
                borderRadius: 12,
                padding: 16,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary }}>
                Total Pagu Indikatif
              </div>
              <div
                title={fmtRupiah(ringkasan?.total_pagu || 0)}
                style={{
                  fontSize: 24,
                  fontWeight: 700,
                  color: T.text,
                  marginTop: 6,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {fmtRupiahSingkat(ringkasan?.total_pagu || 0)}
              </div>
              <div
                title={`Pagu Efektif (di luar Sudah Ada): ${fmtRupiah(paguEfektif)}`}
                style={{ fontSize: 12, color: T.textMuted, marginTop: 6, fontVariantNumeric: "tabular-nums" }}
              >
                Pagu Efektif: <strong style={{ color: T.textSecondary }}>{fmtRupiahSingkat(paguEfektif)}</strong>
              </div>
              <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 2, fontVariantNumeric: "tabular-nums" }}>
                Diakomodir: {fmtRupiahSingkat(ringkasan?.diakomodir_pagu || 0)}
              </div>
            </div>

            <div
              style={{
                background: T.card,
                border: `1px solid ${T.border}`,
                borderRadius: 12,
                padding: 16,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary }}>
                Diakomodir RKPD
              </div>
              <div
                style={{
                  fontSize: 26,
                  fontWeight: 700,
                  color: isDark ? "#86EFAC" : "#15803D",
                  marginTop: 6,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {(ringkasan?.diakomodir_count || 0).toLocaleString("id-ID")}
              </div>
              <div style={{ fontSize: 12, color: T.textMuted, marginTop: 6, fontVariantNumeric: "tabular-nums" }}>
                {pctDiakomodir}% dari total usulan
              </div>
            </div>

            <div
              style={{
                background: T.card,
                border: `1px solid ${T.border}`,
                borderRadius: 12,
                padding: 16,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary }}>
                Selaras Lokus Prioritas
              </div>
              <div
                style={{
                  fontSize: 26,
                  fontWeight: 700,
                  color: T.primary,
                  marginTop: 6,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {totalSelaras.toLocaleString("id-ID")}
              </div>
              <div style={{ fontSize: 12, color: T.textMuted, marginTop: 6, fontVariantNumeric: "tabular-nums" }}>
                {ringkasan?.selaras_tinggi_count || 0} Tinggi · {ringkasan?.selaras_sedang_count || 0} Sedang ({pctSelaras}%)
              </div>
            </div>
          </>
        )}
      </div>

      {/* Filter Bar */}
      <div
        style={{
          background: T.card,
          border: `1px solid ${T.border}`,
          borderRadius: 12,
          padding: 14,
          display: "grid",
          gridTemplateColumns: isMobile
            ? "1fr"
            : isBapperida
              ? "120px 155px 185px 150px 195px minmax(170px, 1fr)"
              : "125px 165px 155px 200px minmax(190px, 1fr)",
          gap: 10,
          alignItems: "center",
        }}
      >
        <select
          aria-label="Filter Tahun RKPD"
          value={tahunFilter}
          onChange={(e) => setTahunFilter(e.target.value)}
          style={inputStyle}
        >
          <option value="">Semua Tahun</option>
          {tahunOptions.map((th) => (
            <option key={th} value={String(th)}>
              RKPD {th}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter Kecamatan"
          value={wilayahFilter}
          onChange={(e) => setWilayahFilter(e.target.value)}
          style={inputStyle}
        >
          <option value="">Semua Kecamatan</option>
          {KECAMATAN_LIST.map((k) => (
            <option key={k.kode} value={k.kode}>
              {k.nama}
            </option>
          ))}
        </select>

        {isBapperida && (
          <select
            aria-label="Filter OPD Tujuan"
            value={opdFilter}
            onChange={(e) => setOpdFilter(e.target.value)}
            style={inputStyle}
          >
            <option value="">Semua OPD Tujuan</option>
            {opdList.map((o) => (
              <option key={o.id} value={String(o.id)}>
                {o.nama}
              </option>
            ))}
          </select>
        )}

        <select
          aria-label="Filter Status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={inputStyle}
        >
          <option value="">Semua Status</option>
          {Object.entries(STATUS_META).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter Kondisi Eksisting"
          value={filterSudahAda}
          onChange={(e) => setFilterSudahAda(e.target.value)}
          style={inputStyle}
        >
          <option value="SEMUA">Semua Kondisi Eksisting</option>
          <option value="BELUM">Belum Ada (Aktif)</option>
          <option value="SUDAH">Sudah Ada / Eksisting</option>
          <option value="POTENSI">Potensi Duplikat / Tumpang Tindih</option>
        </select>

        <div style={{ position: "relative" }}>
          <Icon
            name="search"
            size={14}
            style={{
              position: "absolute",
              left: 11,
              top: "50%",
              transform: "translateY(-50%)",
              color: T.textMuted,
              pointerEvents: "none",
            }}
          />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Cari judul, kode, pengusul, desa..."
            style={{ ...inputStyle, paddingLeft: 32 }}
          />
        </div>
      </div>

      {/* Tabel Daftar Usulan POKIR */}
      <div
        style={{
          background: T.card,
          border: `1px solid ${T.border}`,
          borderRadius: 12,
          overflow: "hidden",
        }}
      >
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 880 }}>
            <thead>
              <tr
                style={{
                  background: T.bg,
                  borderBottom: `1px solid ${T.border}`,
                  textAlign: "left",
                }}
              >
                <th style={{ padding: "11px 14px", fontSize: 11, fontWeight: 700, color: T.textSecondary, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  Kode
                </th>
                <th style={{ padding: "11px 14px", fontSize: 11, fontWeight: 700, color: T.textSecondary, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  Usulan & Pengusul
                </th>
                <th style={{ padding: "11px 14px", fontSize: 11, fontWeight: 700, color: T.textSecondary, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  Kecamatan & OPD Tujuan
                </th>
                <th style={{ padding: "11px 14px", fontSize: 11, fontWeight: 700, color: T.textSecondary, textTransform: "uppercase", letterSpacing: "0.04em", textAlign: "right" }}>
                  Pagu Indikatif
                </th>
                <th style={{ padding: "11px 14px", fontSize: 11, fontWeight: 700, color: T.textSecondary, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  Keselarasan Lokus
                </th>
                <th style={{ padding: "11px 14px", fontSize: 11, fontWeight: 700, color: T.textSecondary, textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  Status
                </th>
                <th style={{ padding: "11px 14px", fontSize: 11, fontWeight: 700, color: T.textSecondary, textTransform: "uppercase", letterSpacing: "0.04em", textAlign: "right" }}>
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx} style={{ borderBottom: `1px solid ${T.border}` }}>
                    {Array.from({ length: 7 }).map((__, cIdx) => (
                      <td key={cIdx} style={{ padding: "14px" }}>
                        <div
                          style={{
                            height: 13,
                            width: cIdx === 1 ? "85%" : "65%",
                            borderRadius: 4,
                            background: T.border,
                            opacity: 0.45,
                          }}
                        />
                      </td>
                    ))}
                  </tr>
                ))
              ) : displayedRows.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: "42px 20px", textAlign: "center", color: T.textSecondary }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: T.text }}>
                      Belum ada usulan POKIR pada filter ini
                    </div>
                    <div style={{ fontSize: 12, color: T.textMuted, marginTop: 4 }}>
                      Ubah filter tahun/status/kondisi atau tambahkan usulan POKIR baru melalui tombol di atas.
                    </div>
                  </td>
                </tr>
              ) : (
                displayedRows.map((r) => {
                  const canEditRow =
                    canWrite &&
                    (isBapperida || (user?.opd_id && Number(user.opd_id) === Number(r.opd_tujuan_id)));
                  const isSudahAda = r.sudah_ada === true;
                  const indikasiList = Array.isArray(r.indikasi_sudah_ada) ? r.indikasi_sudah_ada : [];
                  const hasPotensi = !isSudahAda && r.potensi_sudah_ada === true;
                  return (
                    <tr
                      key={r.id}
                      style={{
                        borderBottom: `1px solid ${T.border}`,
                        transition: "background 0.12s",
                      }}
                    >
                      <td
                        style={{
                          padding: "12px 14px",
                          verticalAlign: "top",
                          fontFamily: "monospace",
                          fontSize: 12,
                          fontWeight: 600,
                          color: T.text,
                          whiteSpace: "nowrap",
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        {r.kode_pokir || `#${r.id}`}
                        <div style={{ fontSize: 11, fontWeight: 400, color: T.textMuted, fontFamily: T.font, marginTop: 2 }}>
                          RKPD {r.tahun_rkpd}
                        </div>
                      </td>

                      <td style={{ padding: "12px 14px", verticalAlign: "top", maxWidth: 320 }}>
                        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                          <span style={{ fontSize: 13, fontWeight: 600, color: T.text, lineHeight: 1.4 }}>
                            {r.judul_usulan}
                          </span>
                          {isSudahAda ? (
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                fontSize: 10.5,
                                fontWeight: 700,
                                padding: "1px 7px",
                                borderRadius: 99,
                                background: isDark ? "#334155" : "#E2E8F0",
                                color: isDark ? "#E2E8F0" : "#334155",
                                whiteSpace: "nowrap",
                              }}
                            >
                              Sudah Ada
                            </span>
                          ) : hasPotensi ? (
                            <span
                              title={formatIndikasiSingkat(indikasiList[0]) || "Terdeteksi potensi tumpang tindih"}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                fontSize: 10.5,
                                fontWeight: 700,
                                padding: "1px 7px",
                                borderRadius: 99,
                                background: isDark ? "#451A03" : "#FEF3C7",
                                color: isDark ? "#FCD34D" : "#B45309",
                                whiteSpace: "nowrap",
                              }}
                            >
                              Potensi Sudah Ada ({indikasiList.length})
                            </span>
                          ) : null}
                        </div>
                        {isSudahAda && r.keterangan_sudah_ada && (
                          <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 3, lineHeight: 1.35 }}>
                            {r.keterangan_sudah_ada}
                          </div>
                        )}
                        <div style={{ fontSize: 12, color: T.textSecondary, marginTop: 3 }}>
                          {r.nama_pengusul}
                          {r.fraksi ? ` · ${r.fraksi}` : ""}
                          {r.dapil ? ` · ${r.dapil}` : ""}
                        </div>
                      </td>

                      <td style={{ padding: "12px 14px", verticalAlign: "top", maxWidth: 230 }}>
                        <div style={{ fontSize: 13, fontWeight: 500, color: T.text }}>
                          {KECAMATAN_MAP[r.wilayah_kode] || r.wilayah_kode}
                          {r.nama_desa_kelurahan ? `, ${r.nama_desa_kelurahan}` : ""}
                        </div>
                        <div style={{ fontSize: 12, color: T.textSecondary, marginTop: 3 }}>
                          {r.opd_nama || "OPD belum ditentukan"}
                        </div>
                      </td>

                      <td
                        style={{
                          padding: "12px 14px",
                          verticalAlign: "top",
                          textAlign: "right",
                          whiteSpace: "nowrap",
                          fontSize: 13,
                          fontWeight: 600,
                          color: isSudahAda ? T.textMuted : T.text,
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        <span style={{ textDecoration: isSudahAda ? "line-through" : "none" }}>
                          {fmtRupiah(r.pagu_indikatif)}
                        </span>
                        {r.volume !== null && r.volume !== undefined && (
                          <div style={{ fontSize: 11, fontWeight: 400, color: T.textMuted, marginTop: 2 }}>
                            {Number(r.volume).toLocaleString("id-ID")} {r.satuan || ""}
                          </div>
                        )}
                      </td>

                      <td style={{ padding: "12px 14px", verticalAlign: "top" }}>
                        <SelarasIndicator value={r.keselarasan_lokus} isDark={isDark} />
                        {r.skenario_rujukan_nama && (
                          <div style={{ fontSize: 11, color: T.textMuted, marginTop: 3, maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {r.skenario_rujukan_nama}
                          </div>
                        )}
                      </td>

                      <td style={{ padding: "12px 14px", verticalAlign: "top" }}>
                        <StatusPill status={r.status} isDark={isDark} />
                      </td>

                      <td style={{ padding: "12px 14px", verticalAlign: "top", textAlign: "right", whiteSpace: "nowrap" }}>
                        <div style={{ display: "inline-flex", gap: 6 }}>
                          {canEditRow && (
                            <button
                              type="button"
                              onClick={() => openSudahAdaModal(r)}
                              title={isSudahAda ? "Batalkan Tanda Sudah Ada" : "Tandai Sudah Ada / Eksisting"}
                              style={{
                                ...btnOutline,
                                padding: "6px 8px",
                                fontSize: 12,
                                color: isSudahAda
                                  ? isDark
                                    ? "#CBD5E1"
                                    : "#475569"
                                  : T.text,
                              }}
                            >
                              {isSudahAda ? "Batal" : "Sudah Ada"}
                            </button>
                          )}
                          {canEditRow && (
                            <button
                              type="button"
                              onClick={() => openEdit(r)}
                              title="Edit Usulan"
                              style={{
                                ...btnOutline,
                                padding: "6px 8px",
                                fontSize: 12,
                              }}
                            >
                              <Icon name="edit" size={13} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openDetail(r)}
                            style={{
                              ...btnOutline,
                              padding: "6px 10px",
                              fontSize: 12,
                            }}
                          >
                            Detail
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Tambah / Edit POKIR */}
      {formOpen && (
        <Modal
          title={editingRow ? `Edit Usulan POKIR (${editingRow.kode_pokir || ""})` : "Tambah Usulan POKIR DPRD"}
          subtitle="Lengkapi informasi usulan, lokasi kecamatan, OPD tujuan, dan koordinat opsional."
          icon="fileText"
          maxWidth={740}
          onClose={() => !savingForm && setFormOpen(false)}
          lockClose={savingForm}
          footer={
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                disabled={savingForm}
                style={btnOutline}
              >
                Batal
              </button>
              <button
                type="submit"
                form="pokir-form"
                disabled={savingForm}
                style={btnPrimary}
              >
                {savingForm ? "Menyimpan..." : editingRow ? "Simpan Perubahan" : "Simpan Usulan"}
              </button>
            </div>
          }
        >
          <form id="pokir-form" onSubmit={handleSubmitForm} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {isCoreLocked && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 8,
                  background: isDark ? "#451A03" : "#FFFBEB",
                  border: `1px solid ${isDark ? "#92400E" : "#FDE68A"}`,
                  color: isDark ? "#FCD34D" : "#92400E",
                  fontSize: 12,
                  lineHeight: 1.5,
                }}
              >
                Status usulan sudah melewati <strong>Usulan Masuk</strong>. Pagu indikatif, kecamatan, dan OPD tujuan terkunci bagi operator OPD. Hubungi Bapperida bila perlu revisi nilai inti.
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "120px 1fr", gap: 12 }}>
              <div>
                <label style={labelStyle}>Tahun RKPD *</label>
                <input
                  type="number"
                  min={2000}
                  max={2100}
                  required
                  value={form.tahun_rkpd}
                  onChange={(e) => setForm((f) => ({ ...f, tahun_rkpd: e.target.value }))}
                  style={{ ...inputStyle, fontVariantNumeric: "tabular-nums" }}
                />
              </div>
              <div>
                <label style={labelStyle}>Judul Usulan POKIR *</label>
                <input
                  type="text"
                  required
                  data-modal-autofocus
                  value={form.judul_usulan}
                  onChange={(e) => setForm((f) => ({ ...f, judul_usulan: e.target.value }))}
                  placeholder="Contoh: Peningkatan Jalan Poros Desa..."
                  style={inputStyle}
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr 1fr", gap: 12 }}>
              <div>
                <label style={labelStyle}>Nama Pengusul (DPRD) *</label>
                <input
                  type="text"
                  required
                  value={form.nama_pengusul}
                  onChange={(e) => setForm((f) => ({ ...f, nama_pengusul: e.target.value }))}
                  placeholder="Nama anggota DPRD"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Fraksi</label>
                <input
                  type="text"
                  value={form.fraksi}
                  onChange={(e) => setForm((f) => ({ ...f, fraksi: e.target.value }))}
                  placeholder="Contoh: Fraksi NasDem"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Dapil</label>
                <input
                  type="text"
                  value={form.dapil}
                  onChange={(e) => setForm((f) => ({ ...f, dapil: e.target.value }))}
                  placeholder="Contoh: Dapil 1"
                  style={inputStyle}
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 12 }}>
              <div>
                <label style={labelStyle}>Kecamatan (Wilayah) *</label>
                <select
                  required
                  disabled={isCoreLocked}
                  value={form.wilayah_kode}
                  onChange={(e) => setForm((f) => ({ ...f, wilayah_kode: e.target.value }))}
                  style={{ ...inputStyle, opacity: isCoreLocked ? 0.65 : 1 }}
                >
                  {KECAMATAN_LIST.map((k) => (
                    <option key={k.kode} value={k.kode}>
                      {k.nama} ({k.kode})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={labelStyle}>OPD Tujuan</label>
                <select
                  disabled={isCoreLocked || !isBapperida}
                  value={form.opd_tujuan_id}
                  onChange={(e) => setForm((f) => ({ ...f, opd_tujuan_id: e.target.value }))}
                  style={{ ...inputStyle, opacity: isCoreLocked || !isBapperida ? 0.65 : 1 }}
                >
                  <option value="">— Belum ditentukan —</option>
                  {opdList.map((o) => (
                    <option key={o.id} value={String(o.id)}>
                      {o.nama}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1.5fr", gap: 12 }}>
              <div>
                <label style={labelStyle}>Desa / Kelurahan</label>
                <input
                  type="text"
                  value={form.nama_desa_kelurahan}
                  onChange={(e) => setForm((f) => ({ ...f, nama_desa_kelurahan: e.target.value }))}
                  placeholder="Nama desa/kelurahan"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Alamat / Detail Lokasi</label>
                <input
                  type="text"
                  value={form.alamat_lokasi}
                  onChange={(e) => setForm((f) => ({ ...f, alamat_lokasi: e.target.value }))}
                  placeholder="Dusun, RT/RW, atau ruas lokasi"
                  style={inputStyle}
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr 1.4fr", gap: 12 }}>
              <div>
                <label style={labelStyle}>Volume</label>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={form.volume}
                  onChange={(e) => setForm((f) => ({ ...f, volume: e.target.value }))}
                  placeholder="0"
                  style={{ ...inputStyle, fontVariantNumeric: "tabular-nums" }}
                />
              </div>
              <div>
                <label style={labelStyle}>Satuan</label>
                <input
                  type="text"
                  value={form.satuan}
                  onChange={(e) => setForm((f) => ({ ...f, satuan: e.target.value }))}
                  placeholder="km / unit / paket"
                  style={inputStyle}
                />
              </div>
              <div>
                <label style={labelStyle}>Pagu Indikatif (Rp)</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  disabled={isCoreLocked}
                  value={form.pagu_indikatif}
                  onChange={(e) => setForm((f) => ({ ...f, pagu_indikatif: e.target.value }))}
                  placeholder="0"
                  style={{ ...inputStyle, fontVariantNumeric: "tabular-nums", opacity: isCoreLocked ? 0.65 : 1 }}
                />
              </div>
            </div>

            {/* Koordinat Opsional + Mini Map Picker */}
            <div
              style={{
                border: `1px solid ${T.border}`,
                borderRadius: 10,
                padding: 12,
                background: T.bg,
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  marginBottom: 10,
                }}
              >
                <span style={{ fontSize: 12, fontWeight: 600, color: T.text }}>
                  Koordinat Lokasi (Opsional)
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  {(form.lat || form.lng) && (
                    <button
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, lat: "", lng: "" }))}
                      style={{ ...btnOutline, padding: "4px 9px", fontSize: 11 }}
                    >
                      Hapus Koordinat
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowMapPicker((v) => !v)}
                    style={{ ...btnOutline, padding: "4px 10px", fontSize: 11 }}
                  >
                    <Icon name="mapPin" size={12} /> {showMapPicker ? "Tutup Peta" : "Pilih di Peta"}
                  </button>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ ...labelStyle, fontSize: 11 }}>Latitude</label>
                  <input
                    type="number"
                    step="any"
                    value={form.lat}
                    onChange={(e) => setForm((f) => ({ ...f, lat: e.target.value }))}
                    placeholder="-9.6330"
                    style={{ ...inputStyle, background: T.card, fontFamily: "monospace", fontVariantNumeric: "tabular-nums" }}
                  />
                </div>
                <div>
                  <label style={{ ...labelStyle, fontSize: 11 }}>Longitude</label>
                  <input
                    type="number"
                    step="any"
                    value={form.lng}
                    onChange={(e) => setForm((f) => ({ ...f, lng: e.target.value }))}
                    placeholder="119.4520"
                    style={{ ...inputStyle, background: T.card, fontFamily: "monospace", fontVariantNumeric: "tabular-nums" }}
                  />
                </div>
              </div>

              {showMapPicker && (
                <div style={{ marginTop: 10 }}>
                  <div style={{ fontSize: 11, color: T.textSecondary, marginBottom: 6 }}>
                    Klik titik pada peta Kabupaten Sumba Barat untuk mengisi koordinat otomatis.
                  </div>
                  <PetaInteraktifSumbaBarat
                    pickMode
                    height={240}
                    titikList={pickPreviewTitik}
                    selectedKode={form.wilayah_kode}
                    onPickCoordinate={({ lat, lng }) => {
                      setForm((f) => ({
                        ...f,
                        lat: Number(lat).toFixed(6),
                        lng: Number(lng).toFixed(6),
                      }));
                    }}
                  />
                </div>
              )}
            </div>

            <div>
              <label style={labelStyle}>Uraian / Keterangan Teknis</label>
              <textarea
                rows={3}
                value={form.uraian}
                onChange={(e) => setForm((f) => ({ ...f, uraian: e.target.value }))}
                placeholder="Rincian kebutuhan, penerima manfaat, atau catatan teknis awal..."
                style={{ ...inputStyle, resize: "vertical" }}
              />
            </div>
          </form>
        </Modal>
      )}

      {/* Modal Impor Excel */}
      {imporOpen && (
        <Modal
          title="Impor Massal Usulan POKIR (Excel)"
          subtitle="Unggah file .xlsx/.xls/.csv sesuai template untuk memasukkan banyak usulan sekaligus."
          icon="upload"
          maxWidth={720}
          onClose={() => !importing && setImporOpen(false)}
          lockClose={importing}
          footer={
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <span style={{ fontSize: 12, color: T.textSecondary, fontVariantNumeric: "tabular-nums" }}>
                {imporRows.length > 0 ? `${imporRows.length} baris siap diimpor` : "Belum ada file dipilih"}
              </span>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setImporOpen(false)}
                  disabled={importing}
                  style={btnOutline}
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleSubmitImpor}
                  disabled={importing || imporRows.length === 0}
                  style={{ ...btnPrimary, opacity: importing || imporRows.length === 0 ? 0.55 : 1 }}
                >
                  {importing ? "Mengimpor..." : `Impor ${imporRows.length || ""} Usulan`}
                </button>
              </div>
            </div>
          }
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                padding: 12,
                borderRadius: 10,
                background: T.bg,
                border: `1px solid ${T.border}`,
              }}
            >
              <div style={{ fontSize: 12, color: T.textSecondary }}>
                Gunakan template resmi agar kode kecamatan dan format kolom sesuai.
              </div>
              <button type="button" onClick={unduhTemplateExcelPokir} style={btnOutline}>
                <Icon name="download" size={14} /> Unduh Template Excel
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "150px 1fr", gap: 12 }}>
              <div>
                <label style={labelStyle}>Tahun RKPD Default</label>
                <select
                  value={imporTahun}
                  onChange={(e) => setImporTahun(e.target.value)}
                  style={inputStyle}
                >
                  {tahunOptions.map((th) => (
                    <option key={th} value={String(th)}>
                      {th}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={labelStyle}>Pilih File Excel / CSV</label>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileImpor}
                  style={{ ...inputStyle, padding: "6px 10px" }}
                />
                {imporFileName && (
                  <div style={{ fontSize: 11, color: T.textMuted, marginTop: 4 }}>
                    File aktif: {imporFileName}
                  </div>
                )}
              </div>
            </div>

            {imporErrors.length > 0 && (
              <div
                style={{
                  padding: 12,
                  borderRadius: 8,
                  background: isDark ? "#450A0A" : "#FEF2F2",
                  border: `1px solid ${isDark ? "#991B1B" : "#FECACA"}`,
                  color: isDark ? "#FCA5A5" : "#B91C1C",
                  fontSize: 12,
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: 6 }}>
                  Ditemukan {imporErrors.length} baris tidak valid:
                </div>
                <ul style={{ margin: 0, paddingLeft: 18 }}>
                  {imporErrors.slice(0, 8).map((er, i) => (
                    <li key={i}>
                      Baris {er.baris}: {er.error}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {imporRows.length > 0 && (
              <div style={{ border: `1px solid ${T.border}`, borderRadius: 8, overflow: "hidden" }}>
                <div style={{ padding: "8px 12px", background: T.bg, fontSize: 12, fontWeight: 600, color: T.textSecondary }}>
                  Pratinjau ({Math.min(10, imporRows.length)} dari {imporRows.length} baris)
                </div>
                <div style={{ overflowX: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                    <thead>
                      <tr style={{ borderBottom: `1px solid ${T.border}`, textAlign: "left" }}>
                        <th style={{ padding: "7px 10px" }}>Judul Usulan</th>
                        <th style={{ padding: "7px 10px" }}>Pengusul</th>
                        <th style={{ padding: "7px 10px" }}>Wilayah</th>
                        <th style={{ padding: "7px 10px", textAlign: "right" }}>Pagu (Rp)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {imporRows.slice(0, 10).map((r, idx) => (
                        <tr key={idx} style={{ borderBottom: `1px solid ${T.border}` }}>
                          <td style={{ padding: "7px 10px", color: T.text }}>{r.judul_usulan}</td>
                          <td style={{ padding: "7px 10px", color: T.textSecondary }}>{r.nama_pengusul}</td>
                          <td style={{ padding: "7px 10px", fontFamily: "monospace" }}>{r.wilayah_kode}</td>
                          <td style={{ padding: "7px 10px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                            {fmtRupiah(r.pagu_indikatif)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* Modal Detail & Workflow POKIR */}
      {detailRow && (
        <Modal
          title={detailRow.judul_usulan}
          subtitle={`${detailRow.kode_pokir || `#${detailRow.id}`} · RKPD ${detailRow.tahun_rkpd}`}
          icon="fileText"
          maxWidth={780}
          onClose={() => setDetailRow(null)}
          footer={
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <div>
                {isAdmin && !confirmDelete && (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    style={{
                      ...btnOutline,
                      color: isDark ? "#FCA5A5" : "#B91C1C",
                      borderColor: isDark ? "#7F1D1D" : "#FECACA",
                    }}
                  >
                    <Icon name="trash" size={14} /> Hapus Usulan
                  </button>
                )}
                {isAdmin && confirmDelete && (
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 12, color: isDark ? "#FCA5A5" : "#B91C1C", fontWeight: 600 }}>
                      Yakin hapus permanen?
                    </span>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={handleDelete}
                      style={{
                        ...btnPrimary,
                        background: "#DC2626",
                        padding: "6px 12px",
                        fontSize: 12,
                      }}
                    >
                      {deleting ? "Menghapus..." : "Ya, Hapus"}
                    </button>
                    <button
                      type="button"
                      disabled={deleting}
                      onClick={() => setConfirmDelete(false)}
                      style={{ ...btnOutline, padding: "6px 10px", fontSize: 12 }}
                    >
                      Batal
                    </button>
                  </div>
                )}
              </div>
              <button type="button" onClick={() => setDetailRow(null)} style={btnOutline}>
                Tutup
              </button>
            </div>
          }
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {/* Status & Keselarasan Header */}
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                padding: 12,
                borderRadius: 10,
                background: T.bg,
                border: `1px solid ${T.border}`,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <StatusPill status={detailRow.status} isDark={isDark} />
                <SelarasIndicator value={detailRow.keselarasan_lokus} isDark={isDark} />
                {detailRow.skenario_rujukan_nama && (
                  <span style={{ fontSize: 12, color: T.textMuted }}>
                    Rujukan: {detailRow.skenario_rujukan_nama}
                  </span>
                )}
              </div>
              <div
                style={{
                  fontSize: 16,
                  fontWeight: 700,
                  color: detailRow.sudah_ada ? T.textMuted : T.text,
                  textDecoration: detailRow.sudah_ada ? "line-through" : "none",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {fmtRupiah(detailRow.pagu_indikatif)}
              </div>
            </div>

            {/* Status Eksisting & Deteksi Tumpang Tindih */}
            <div
              style={{
                padding: 13,
                borderRadius: 10,
                background: detailRow.sudah_ada
                  ? isDark
                    ? "rgba(51, 65, 85, 0.35)"
                    : "#F8FAFC"
                  : T.bg,
                border: `1px solid ${
                  detailRow.sudah_ada
                    ? isDark
                      ? "#475569"
                      : "#CBD5E1"
                    : T.border
                }`,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: T.text }}>
                  Status Eksisting &amp; Deteksi Tumpang Tindih
                </div>
                {detailRow.sudah_ada === true && (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: 99,
                      background: isDark ? "#334155" : "#E2E8F0",
                      color: isDark ? "#E2E8F0" : "#334155",
                    }}
                  >
                    Sudah Ada / Eksisting
                  </span>
                )}
              </div>

              {detailRow.sudah_ada === true ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ fontSize: 13, color: T.text, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
                    {detailRow.keterangan_sudah_ada || "Ditandai sudah ada tanpa keterangan tambahan."}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 8,
                    }}
                  >
                    <div style={{ fontSize: 11.5, color: T.textMuted, fontVariantNumeric: "tabular-nums" }}>
                      Ditandai oleh: <strong>{detailRow.ditandai_sudah_ada_oleh || "—"}</strong>
                      {detailRow.ditandai_sudah_ada_at ? ` · ${fmtWaktu(detailRow.ditandai_sudah_ada_at)}` : ""}
                    </div>
                    {canToggleSudahAdaDetail && (
                      <button
                        type="button"
                        disabled={savingSudahAda}
                        onClick={() => handleToggleSudahAda(detailRow, false, "")}
                        style={{ ...btnOutline, padding: "6px 11px", fontSize: 12 }}
                      >
                        {savingSudahAda ? "Memproses..." : "Batalkan Tanda Sudah Ada"}
                      </button>
                    )}
                  </div>
                </div>
              ) : canToggleSudahAdaDetail ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleToggleSudahAda(detailRow, true, detailSudahAdaKeterangan);
                  }}
                  style={{ display: "flex", flexDirection: isMobile ? "column" : "row", gap: 8, alignItems: "stretch" }}
                >
                  <input
                    type="text"
                    value={detailSudahAdaKeterangan}
                    onChange={(e) => setDetailSudahAdaKeterangan(e.target.value)}
                    placeholder="Mis. Sudah dibangun APBD 2025 / Sudah masuk Renja PUPR"
                    style={{ ...inputStyle, background: T.card, flex: 1 }}
                  />
                  <button
                    type="submit"
                    disabled={savingSudahAda}
                    style={{ ...btnOutline, padding: "8px 12px", fontSize: 12, fontWeight: 600 }}
                  >
                    {savingSudahAda ? "Menyimpan..." : "Tandai Sudah Ada"}
                  </button>
                </form>
              ) : (
                <div style={{ fontSize: 12, color: T.textMuted }}>
                  Status aktif (belum ditandai sudah ada).
                </div>
              )}

              {Array.isArray(detailRow.indikasi_sudah_ada) && detailRow.indikasi_sudah_ada.length > 0 && (
                <div
                  style={{
                    padding: "9px 11px",
                    borderRadius: 8,
                    background: isDark ? "rgba(69, 26, 3, 0.35)" : "#FFFBEB",
                    border: `1px solid ${isDark ? "#92400E" : "#FCD34D"}`,
                    display: "flex",
                    flexDirection: "column",
                    gap: 5,
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 700, color: isDark ? "#FCD34D" : "#92400E" }}>
                    Terdeteksi {detailRow.indikasi_sudah_ada.length} Potensi Tumpang Tindih / Duplikat
                  </div>
                  <ul
                    style={{
                      margin: 0,
                      paddingLeft: 18,
                      display: "flex",
                      flexDirection: "column",
                      gap: 3,
                      fontSize: 12,
                      color: isDark ? "#FDE68A" : "#78350F",
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {detailRow.indikasi_sudah_ada.map((ind, idx) => (
                      <li key={`${ind.tipe || "ind"}-${ind.id || idx}`}>
                        {formatIndikasiSingkat(ind)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Metadata Grid */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: isMobile ? "1fr" : "repeat(2, minmax(0, 1fr))",
                gap: 12,
                fontSize: 13,
              }}
            >
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, color: T.textMuted }}>Pengusul / Fraksi / Dapil</div>
                <div style={{ color: T.text, marginTop: 2, fontWeight: 500 }}>
                  {detailRow.nama_pengusul}
                  {detailRow.fraksi ? ` · ${detailRow.fraksi}` : ""}
                  {detailRow.dapil ? ` · ${detailRow.dapil}` : ""}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, color: T.textMuted }}>OPD Tujuan</div>
                <div style={{ color: T.text, marginTop: 2, fontWeight: 500 }}>
                  {detailRow.opd_nama || "Belum ditentukan"}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, color: T.textMuted }}>Lokasi</div>
                <div style={{ color: T.text, marginTop: 2 }}>
                  Kec. {KECAMATAN_MAP[detailRow.wilayah_kode] || detailRow.wilayah_kode}
                  {detailRow.nama_desa_kelurahan ? `, Desa/Kel. ${detailRow.nama_desa_kelurahan}` : ""}
                  {detailRow.alamat_lokasi ? ` — ${detailRow.alamat_lokasi}` : ""}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, color: T.textMuted }}>Volume & Koordinat</div>
                <div style={{ color: T.text, marginTop: 2, fontVariantNumeric: "tabular-nums" }}>
                  {detailRow.volume !== null && detailRow.volume !== undefined
                    ? `${Number(detailRow.volume).toLocaleString("id-ID")} ${detailRow.satuan || ""}`
                    : "—"}
                  {" · "}
                  {detailRow.lat !== null && detailRow.lat !== undefined && detailRow.lng !== null && detailRow.lng !== undefined ? (
                    <span style={{ fontFamily: "monospace", fontSize: 12 }}>
                      {Number(detailRow.lat).toFixed(5)}, {Number(detailRow.lng).toFixed(5)}
                    </span>
                  ) : (
                    <span style={{ color: T.textMuted }}>Belum ada koordinat</span>
                  )}
                </div>
              </div>
            </div>

            {detailRow.uraian && (
              <div>
                <div style={{ fontSize: 11, fontWeight: 600, color: T.textMuted, marginBottom: 4 }}>Uraian Usulan</div>
                <div style={{ fontSize: 13, color: T.text, lineHeight: 1.55, whiteSpace: "pre-wrap" }}>
                  {detailRow.uraian}
                </div>
              </div>
            )}

            {/* Catatan OPD & Catatan Bapperida */}
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 12 }}>
              <div style={{ padding: 12, borderRadius: 8, background: T.bg, border: `1px solid ${T.border}` }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: T.textSecondary, marginBottom: 4 }}>
                  Catatan Verifikasi Teknis OPD
                </div>
                <div style={{ fontSize: 13, color: detailRow.catatan_opd ? T.text : T.textMuted, whiteSpace: "pre-wrap" }}>
                  {detailRow.catatan_opd || "Belum ada catatan verifikasi dari OPD tujuan."}
                </div>
              </div>
              <div style={{ padding: 12, borderRadius: 8, background: T.bg, border: `1px solid ${T.border}` }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: T.textSecondary, marginBottom: 4 }}>
                  Catatan Telaah Bapperida
                </div>
                <div style={{ fontSize: 13, color: detailRow.catatan_bapperida ? T.text : T.textMuted, whiteSpace: "pre-wrap" }}>
                  {detailRow.catatan_bapperida || "Belum ada catatan telaah Bapperida."}
                </div>
              </div>
            </div>

            {/* Form Verifikasi Teknis OPD (Keputusan 1A) */}
            {canVerifyOpd && (
              <form
                onSubmit={handleVerifikasiOpd}
                style={{
                  padding: 14,
                  borderRadius: 10,
                  border: `1px solid ${isDark ? "#92400E" : "#FCD34D"}`,
                  background: isDark ? "rgba(69, 26, 3, 0.35)" : "#FFFBEB",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 700, color: isDark ? "#FCD34D" : "#92400E" }}>
                  Form Verifikasi Teknis OPD
                </div>
                <textarea
                  rows={3}
                  required
                  value={catatanOpdInput}
                  onChange={(e) => setCatatanOpdInput(e.target.value)}
                  placeholder="Tuliskan hasil verifikasi teknis, kelayakan lokasi, estimasi biaya, atau rekomendasi OPD..."
                  style={{ ...inputStyle, background: T.card }}
                />
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button type="submit" disabled={savingVerifOpd} style={btnPrimary}>
                    <Icon name="check" size={14} /> {savingVerifOpd ? "Menyimpan..." : "Simpan Verifikasi OPD"}
                  </button>
                </div>
              </form>
            )}

            {/* Panel Transisi Status Bapperida */}
            {canManageStatus && (
              <div
                style={{
                  padding: 14,
                  borderRadius: 10,
                  border: `1px solid ${T.border}`,
                  background: T.bg,
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>
                  Tindak Lanjut & Keputusan Bapperida
                </div>
                <textarea
                  rows={2}
                  value={catatanStatusInput}
                  onChange={(e) => setCatatanStatusInput(e.target.value)}
                  placeholder="Catatan telaah / alasan keputusan (wajib diisi untuk Ditunda, Ditolak, atau Reopen)..."
                  style={{ ...inputStyle, background: T.card }}
                />
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {detailRow.status === "usulan_masuk" && (
                    <button
                      type="button"
                      disabled={savingStatus}
                      onClick={() => handleTransisiStatus("telaah_bapperida")}
                      style={btnPrimary}
                    >
                      Mulai Telaah Bapperida
                    </button>
                  )}

                  {detailRow.status === "telaah_bapperida" && (
                    <button
                      type="button"
                      disabled={savingStatus}
                      onClick={() => handleTransisiStatus("verifikasi_opd")}
                      style={btnPrimary}
                    >
                      Kirim ke Verifikasi OPD
                    </button>
                  )}

                  {detailRow.status === "verifikasi_opd" && (
                    <>
                      <button
                        type="button"
                        disabled={savingStatus}
                        onClick={() => handleTransisiStatus("diakomodir_rkpd")}
                        style={{ ...btnPrimary, background: "#15803D" }}
                      >
                        <Icon name="check" size={14} /> Akomodir ke RKPD
                      </button>
                      <button
                        type="button"
                        disabled={savingStatus}
                        onClick={() => handleTransisiStatus("ditunda")}
                        style={{ ...btnPrimary, background: "#C2410C" }}
                      >
                        Tunda Usulan
                      </button>
                      <button
                        type="button"
                        disabled={savingStatus}
                        onClick={() => handleTransisiStatus("ditolak")}
                        style={{ ...btnPrimary, background: "#B91C1C" }}
                      >
                        Tolak Usulan
                      </button>
                    </>
                  )}

                  {STATUS_AKHIR.has(detailRow.status) && (
                    <button
                      type="button"
                      disabled={savingStatus}
                      onClick={() => handleTransisiStatus("reopen")}
                      style={btnOutline}
                    >
                      <Icon name="refresh" size={14} /> Buka Kembali (Reopen ke Telaah)
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Riwayat Status */}
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: T.text, marginBottom: 10 }}>
                Riwayat Status & Verifikasi
              </div>
              {riwayatLoading ? (
                <div style={{ fontSize: 12, color: T.textMuted }}>Memuat riwayat...</div>
              ) : riwayat.length === 0 ? (
                <div style={{ fontSize: 12, color: T.textMuted }}>Belum ada catatan riwayat.</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {riwayat.map((rw) => (
                    <div
                      key={rw.id}
                      style={{
                        padding: "9px 12px",
                        borderRadius: 8,
                        border: `1px solid ${T.border}`,
                        background: T.card,
                        fontSize: 12,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                        <div style={{ fontWeight: 600, color: T.text }}>
                          {rw.status_lama
                            ? `${STATUS_META[rw.status_lama]?.label || rw.status_lama} → ${STATUS_META[rw.status_baru]?.label || rw.status_baru}`
                            : STATUS_META[rw.status_baru]?.label || rw.status_baru}
                        </div>
                        <div style={{ color: T.textMuted, fontVariantNumeric: "tabular-nums" }}>
                          {fmtWaktu(rw.created_at)}
                        </div>
                      </div>
                      <div style={{ color: T.textSecondary, marginTop: 3 }}>
                        Oleh: <strong>{rw.aktor || "system"}</strong>
                      </div>
                      {rw.catatan && (
                        <div style={{ color: T.text, marginTop: 4, whiteSpace: "pre-wrap" }}>
                          {rw.catatan}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Modal Cepat: Tandai / Batalkan Sudah Ada */}
      {sudahAdaModalRow && (
        <Modal
          title={sudahAdaModalRow.sudah_ada ? "Batalkan Tanda Sudah Ada" : "Tandai Usulan Sudah Ada"}
          subtitle={`${sudahAdaModalRow.kode_pokir || `#${sudahAdaModalRow.id}`} · ${sudahAdaModalRow.judul_usulan}`}
          icon="check"
          maxWidth={500}
          onClose={() => !savingSudahAda && setSudahAdaModalRow(null)}
          lockClose={savingSudahAda}
          footer={
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                disabled={savingSudahAda}
                onClick={() => setSudahAdaModalRow(null)}
                style={btnOutline}
              >
                Batal
              </button>
              <button
                type="button"
                disabled={savingSudahAda}
                onClick={() =>
                  handleToggleSudahAda(
                    sudahAdaModalRow,
                    !sudahAdaModalRow.sudah_ada,
                    sudahAdaKeterangan
                  )
                }
                style={btnPrimary}
              >
                {savingSudahAda
                  ? "Menyimpan..."
                  : sudahAdaModalRow.sudah_ada
                    ? "Ya, Batalkan Tanda"
                    : "Simpan Tanda Sudah Ada"}
              </button>
            </div>
          }
        >
          {sudahAdaModalRow.sudah_ada ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 13, color: T.text }}>
              <div>
                Usulan ini saat ini ditandai sebagai <strong>Sudah Ada / Eksisting</strong> dan dikecualikan dari Pagu Efektif.
              </div>
              {sudahAdaModalRow.keterangan_sudah_ada && (
                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: T.bg,
                    border: `1px solid ${T.border}`,
                    fontSize: 12.5,
                    color: T.textSecondary,
                  }}
                >
                  Keterangan saat ini: {sudahAdaModalRow.keterangan_sudah_ada}
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <label style={labelStyle}>Keterangan Sudah Ada (opsional)</label>
              <input
                type="text"
                autoFocus
                value={sudahAdaKeterangan}
                onChange={(e) => setSudahAdaKeterangan(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !savingSudahAda) {
                    e.preventDefault();
                    handleToggleSudahAda(sudahAdaModalRow, true, sudahAdaKeterangan);
                  }
                }}
                placeholder="Mis. Sudah dibangun APBD 2025 / Sudah masuk Renja PUPR"
                style={inputStyle}
              />
              <div style={{ fontSize: 11.5, color: T.textMuted }}>
                Pagu usulan yang ditandai Sudah Ada akan dicoret pada tabel dan dikecualikan dari perhitungan Pagu Efektif.
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
