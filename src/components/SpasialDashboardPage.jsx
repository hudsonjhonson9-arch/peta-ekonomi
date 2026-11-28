import { useState, useEffect, useMemo, useCallback, useContext, useRef } from "react";
import { ThemeContext } from "../App.jsx";
import { api } from "../hooks.js";
import { isOpdBapperidaFrontend } from "../data.js";
import useResponsive from "../useResponsive.js";
import { Icon, Modal, Button, Select } from "./ui.jsx";
import PetaInteraktifSumbaBarat, {
  KATEGORI_TITIK,
  POKIR_TITIK_META,
} from "./PetaInteraktifSumbaBarat.jsx";
import {
  eksporSkenarioPdf,
  eksporSkenarioExcel,
  unduhTemplateExcelTitik,
  parseExcelTitik,
} from "./SpasialExport.js";

const KECAMATAN_OPTIONS = [
  { value: "53.12.04", label: "Tana Righu (53.12.04)" },
  { value: "53.12.10", label: "Loli (53.12.10)" },
  { value: "53.12.11", label: "Wanokaka (53.12.11)" },
  { value: "53.12.12", label: "Lamboya (53.12.12)" },
  { value: "53.12.15", label: "Kota Waikabubak (53.12.15)" },
  { value: "53.12.18", label: "Laboya Barat (53.12.18)" },
];

const KONDISI_OPTIONS = [
  { value: "baik", label: "Baik" },
  { value: "rusak_ringan", label: "Rusak Ringan" },
  { value: "rusak_berat", label: "Rusak Berat" },
  { value: "kritis", label: "Kritis" },
  { value: "rencana", label: "Rencana" },
];

const PRIORITAS_META = {
  sangat_prioritas: { label: "Sangat Prioritas", color: "#9a3412", bg: "#ffedd5", darkBg: "#431407", darkColor: "#fdba74" },
  prioritas: { label: "Prioritas", color: "#c2410c", bg: "#fff7ed", darkBg: "#431407", darkColor: "#fb923c" },
  sedang: { label: "Sedang", color: "#b45309", bg: "#fef3c7", darkBg: "#451a03", darkColor: "#fcd34d" },
  rendah: { label: "Rendah", color: "#475569", bg: "#f1f5f9", darkBg: "#1e293b", darkColor: "#cbd5e1" },
};

const ALL_KATEGORI_KEYS = Object.keys(KATEGORI_TITIK);

const KESELARASAN_META = {
  selaras_tinggi: { label: "Selaras Tinggi", color: "#166534", bg: "#dcfce7", darkBg: "#14532d", darkColor: "#86efac" },
  selaras_sedang: { label: "Selaras Sedang", color: "#92400e", bg: "#fef3c7", darkBg: "#451a03", darkColor: "#fcd34d" },
  belum_selaras: { label: "Belum Selaras", color: "#475569", bg: "#f1f5f9", darkBg: "#1e293b", darkColor: "#cbd5e1" },
};

function fmtRupiah(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return "Rp 0";
  return `Rp ${Math.round(n).toLocaleString("id-ID")}`;
}

function fmtNum(val, digits = 2) {
  if (val === null || val === undefined || val === "") return "—";
  const n = Number(val);
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

function defaultFormTitik(tahun, selectedKode) {
  return {
    nama: "",
    kategori: "infrastruktur_pupr",
    sub_kategori: "",
    wilayah_kode: selectedKode || "53.12.12",
    nama_desa_kelurahan: "",
    alamat: "",
    lat: "",
    lng: "",
    tahun: tahun || new Date().getFullYear(),
    status_kondisi: "rusak_berat",
    nilai_kuantitatif: "",
    satuan: "",
    klasifikasi: "terbuka",
    deskripsi: "",
  };
}

export default function SpasialDashboardPage({ user, showToast }) {
  const { T, isDark } = useContext(ThemeContext);
  const { isMobile } = useResponsive();

  // Hak akses berbasis role & instansi (selaras server/kebijakan.js)
  const isBapperida = useMemo(() => isOpdBapperidaFrontend(user), [user]);
  const isAdmin = user?.role === "Admin" || user?.base_level === "Admin";
  const isReview =
    isAdmin ||
    user?.role === "Reviewer" ||
    user?.role === "Walidata" ||
    user?.base_level === "Reviewer";
  const canWriteTitik =
    isAdmin ||
    user?.role === "Operator Bank Data" ||
    user?.role === "Produsen Data" ||
    user?.base_level === "Operator Bank Data" ||
    user?.opd_scoped === true;

  // State toolbar & layout
  const currentYear = new Date().getFullYear();
  const [tahun, setTahun] = useState(currentYear);
  const [levelWilayah, setLevelWilayah] = useState("kecamatan");
  const [searchWilayah, setSearchWilayah] = useState("");
  const [basemap, setBasemap] = useState("osm");
  const [modeRapat, setModeRapat] = useState(false);
  const [leftOpen, setLeftOpen] = useState(true);
  const [sertakanDraft, setSertakanDraft] = useState(false);

  // Katalog & Skenario
  const [katalog, setKatalog] = useState({ indikator: [], tahun_tersedia: [], ringkasan_titik: [] });
  const [katalogLoading, setKatalogLoading] = useState(true);
  const [skenarioList, setSkenarioList] = useState([]);
  const [activeSkenarioId, setActiveSkenarioId] = useState("");
  const [activeSkenario, setActiveSkenario] = useState(null);

  // Konfigurasi analisis overlay
  const [indikatorConfig, setIndikatorConfig] = useState([]);
  const [selectedKatalogKey, setSelectedKatalogKey] = useState("");
  const [activeKategoriTitik, setActiveKategoriTitik] = useState(() => new Set(ALL_KATEGORI_KEYS));
  const [showPokirLayer, setShowPokirLayer] = useState(false);

  // Hasil overlay
  const [overlayWilayah, setOverlayWilayah] = useState([]);
  const [overlayTitik, setOverlayTitik] = useState([]);
  const [pokirTitik, setPokirTitik] = useState([]);
  const [pokirRingkasan, setPokirRingkasan] = useState({});
  const [overlayLoading, setOverlayLoading] = useState(false);
  const [selectedKode, setSelectedKode] = useState(null);

  // Catatan Desk Renja per wilayah_kode: { [kode]: { catatan_desk, rekomendasi_opd } }
  const [catatanMap, setCatatanMap] = useState({});
  const [savingCatatan, setSavingCatatan] = useState(false);

  // Modal Tambah Titik + Pick Mode di peta
  const [showTitikModal, setShowTitikModal] = useState(false);
  const [pickingOnMap, setPickingOnMap] = useState(false);
  const [titikForm, setTitikForm] = useState(() => defaultFormTitik(currentYear, null));
  const [savingTitik, setSavingTitik] = useState(false);

  // Modal Impor Excel Titik
  const [showImporModal, setShowImporModal] = useState(false);
  const [imporRows, setImporRows] = useState([]);
  const [imporFileName, setImporFileName] = useState("");
  const [imporError, setImporError] = useState("");
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef(null);

  // Modal Simpan Skenario
  const [showSkenarioModal, setShowSkenarioModal] = useState(false);
  const [skenarioForm, setSkenarioForm] = useState({
    nama: "",
    deskripsi: "",
    status: "draft",
    is_aktif: false,
    mode: "create", // "create" | "update"
  });
  const [savingSkenario, setSavingSkenario] = useState(false);

  // Keluar Mode Rapat dengan Escape
  useEffect(() => {
    if (!modeRapat) return;
    const onKey = (e) => {
      if (e.key === "Escape" && !showTitikModal && !showImporModal && !showSkenarioModal) {
        setModeRapat(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modeRapat, showTitikModal, showImporModal, showSkenarioModal]);

  // 1. Muat katalog indikator & daftar skenario
  const loadKatalog = useCallback(async () => {
    setKatalogLoading(true);
    try {
      const qs = new URLSearchParams();
      if (tahun) qs.set("tahun", String(tahun));
      if (sertakanDraft && isBapperida) qs.set("sertakan_draft", "1");
      const res = await api(`/api/spasial/katalog-indikator?${qs.toString()}`);
      setKatalog({
        indikator: Array.isArray(res?.indikator) ? res.indikator : [],
        tahun_tersedia: Array.isArray(res?.tahun_tersedia) ? res.tahun_tersedia : [],
        ringkasan_titik: Array.isArray(res?.ringkasan_titik) ? res.ringkasan_titik : [],
      });
    } catch (err) {
      showToast?.(err.message || "Gagal memuat katalog indikator spasial", "error");
    } finally {
      setKatalogLoading(false);
    }
  }, [tahun, sertakanDraft, isBapperida, showToast]);

  const loadSkenarioList = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (tahun) qs.set("tahun_rkpd", String(tahun));
      const res = await api(`/api/spasial/skenario?${qs.toString()}`);
      setSkenarioList(Array.isArray(res?.data) ? res.data : []);
    } catch (err) {
      showToast?.(err.message || "Gagal memuat daftar skenario", "error");
    }
  }, [tahun, showToast]);

  useEffect(() => {
    loadKatalog();
  }, [loadKatalog]);

  useEffect(() => {
    loadSkenarioList();
  }, [loadSkenarioList]);

  // 2. Muat detail skenario saat dipilih dari dropdown
  const handleSelectSkenario = useCallback(
    async (idStr) => {
      setActiveSkenarioId(idStr);
      if (!idStr) {
        setActiveSkenario(null);
        setCatatanMap({});
        return;
      }
      try {
        const res = await api(`/api/spasial/skenario/${idStr}`);
        const sk = res?.data;
        if (!sk) return;
        setActiveSkenario(sk);
        if (sk.tahun_rkpd) setTahun(Number(sk.tahun_rkpd));
        const cfg = Array.isArray(sk.indikator_config) ? sk.indikator_config : [];
        setIndikatorConfig(cfg);
        const map = {};
        (sk.catatan || []).forEach((c) => {
          map[c.wilayah_kode] = {
            catatan_desk: c.catatan_desk || "",
            rekomendasi_opd: c.rekomendasi_opd || "",
          };
        });
        setCatatanMap(map);
      } catch (err) {
        showToast?.(err.message || "Gagal memuat detail skenario", "error");
      }
    },
    [showToast]
  );

  // 3. Jalankan analisis overlay tiap kali tahun / indikatorConfig / kategori titik / sertakanDraft berubah
  const activeKategoriArray = useMemo(
    () => Array.from(activeKategoriTitik),
    [activeKategoriTitik]
  );

  const runOverlay = useCallback(async () => {
    setOverlayLoading(true);
    try {
      const payload = {
        tahun,
        level_wilayah: levelWilayah,
        sertakan_draft: isBapperida && sertakanDraft,
        sertakan_pokir: showPokirLayer,
        indikator_config: indikatorConfig.map((it) => ({
          ...it,
          id: it.id,
          label: it.label,
          sumber: it.sumber || "dataset",
          dataset_id: it.dataset_id,
          field_key: it.field_key,
          metrik_pokir: it.metrik_pokir,
          agregasi: it.agregasi || "avg",
          arah: it.arah || "tinggi_prioritas",
          bobot: Number(it.bobot) || 0,
          tahun: it.tahun || tahun,
          opd_nama: it.opd_nama,
        })),
        filter_titik: {
          tahun,
          kategori_list: activeKategoriArray.length > 0 ? activeKategoriArray : ["__none__"],
        },
      };
      const res = await api("/api/spasial/analisis-overlay", "POST", payload);
      const wilayahRows = Array.isArray(res?.wilayah) ? res.wilayah : [];
      setOverlayWilayah(wilayahRows);
      setOverlayTitik(Array.isArray(res?.titik) ? res.titik : []);
      setPokirTitik(showPokirLayer && Array.isArray(res?.pokir_titik) ? res.pokir_titik : []);
      setPokirRingkasan(
        showPokirLayer && res?.pokir_ringkasan && typeof res.pokir_ringkasan === "object"
          ? res.pokir_ringkasan
          : {}
      );
      setSelectedKode((prev) => {
        if (prev && wilayahRows.some((w) => w.wilayah_kode === prev)) return prev;
        return wilayahRows[0]?.wilayah_kode || null;
      });
    } catch (err) {
      showToast?.(err.message || "Gagal menjalankan analisis overlay", "error");
    } finally {
      setOverlayLoading(false);
    }
  }, [tahun, levelWilayah, isBapperida, sertakanDraft, showPokirLayer, indikatorConfig, activeKategoriArray, showToast]);

  useEffect(() => {
    const timer = setTimeout(() => {
      runOverlay();
    }, 180);
    return () => clearTimeout(timer);
  }, [runOverlay]);

  // Opsi Tahun (gabungan tahun dari DB + tahun berjalan & +1)
  const tahunOptions = useMemo(() => {
    const set = new Set([currentYear + 1, currentYear, currentYear - 1, currentYear - 2]);
    (katalog.tahun_tersedia || []).forEach((y) => set.add(Number(y)));
    return Array.from(set)
      .filter((y) => Number.isFinite(y))
      .sort((a, b) => b - a)
      .map((y) => ({ value: String(y), label: `Tahun ${y}` }));
  }, [katalog.tahun_tersedia, currentYear]);

  // Opsi Katalog Indikator untuk ditambah
  const katalogOptions = useMemo(() => {
    const used = new Set(indikatorConfig.map((c) => `${c.dataset_id}:${c.field_key}`));
    return (katalog.indikator || [])
      .filter((item) => !used.has(`${item.dataset_id}:${item.field_key}`))
      .map((item) => ({
        value: `${item.dataset_id}:${item.field_key}`,
        label: `${item.nama_dataset} — ${item.field_label || item.field_key}`,
        sub: `${item.opd_nama}${item.satuan ? ` · ${item.satuan}` : ""}${item.status !== "disetujui" ? ` · ${item.status}` : ""}`,
      }));
  }, [katalog.indikator, indikatorConfig]);

  // Hitung jumlah titik per kategori dari ringkasan_titik
  const jumlahTitikByKat = useMemo(() => {
    const map = {};
    (katalog.ringkasan_titik || []).forEach((r) => {
      map[r.kategori] = Number(r.jumlah) || 0;
    });
    return map;
  }, [katalog.ringkasan_titik]);

  // Total bobot untuk normalisasi tampilan %
  const totalBobot = useMemo(
    () => indikatorConfig.reduce((acc, it) => acc + (Number(it.bobot) || 0), 0),
    [indikatorConfig]
  );

  // Gabungkan overlayWilayah dengan catatanMap untuk ekspor & tampilan
  const wilayahEnriched = useMemo(() => {
    return overlayWilayah.map((w) => {
      const cat = catatanMap[w.wilayah_kode] || {};
      return {
        ...w,
        catatan_desk: cat.catatan_desk || "",
        rekomendasi_opd: cat.rekomendasi_opd || "",
      };
    });
  }, [overlayWilayah, catatanMap]);

  const filteredWilayah = useMemo(() => {
    if (levelWilayah !== "desa") return wilayahEnriched;
    const q = searchWilayah.trim().toLowerCase();
    if (!q) return wilayahEnriched;
    return wilayahEnriched.filter(
      (w) =>
        String(w.nama_wilayah || "").toLowerCase().includes(q) ||
        String(w.kecamatan_nama || "").toLowerCase().includes(q) ||
        String(w.wilayah_kode || "").toLowerCase().includes(q)
    );
  }, [wilayahEnriched, levelWilayah, searchWilayah]);

  const handleLevelChange = (nextLevel) => {
    if (nextLevel === levelWilayah) return;
    setLevelWilayah(nextLevel);
    setSelectedKode(null);
    setSearchWilayah("");
  };

  const selectedWilayah = useMemo(
    () => wilayahEnriched.find((w) => w.wilayah_kode === selectedKode) || null,
    [wilayahEnriched, selectedKode]
  );

  const titikDiWilayah = useMemo(() => {
    if (!selectedKode) return [];
    return overlayTitik.filter(
      (t) => String(t.wilayah_kode || "").startsWith(selectedKode)
    );
  }, [overlayTitik, selectedKode]);

  const mergedTitikList = useMemo(
    () => (showPokirLayer ? [...overlayTitik, ...pokirTitik] : overlayTitik),
    [overlayTitik, pokirTitik, showPokirLayer]
  );

  const pokirDiWilayah = useMemo(() => {
    if (!selectedKode || !showPokirLayer) return null;
    return pokirRingkasan[selectedKode] || null;
  }, [pokirRingkasan, selectedKode, showPokirLayer]);

  const hasPokirJumlahInd = useMemo(
    () => indikatorConfig.some((it) => it.sumber === "pokir" && (it.metrik_pokir || "jumlah") === "jumlah"),
    [indikatorConfig]
  );
  const hasPokirPaguInd = useMemo(
    () => indikatorConfig.some((it) => it.sumber === "pokir" && it.metrik_pokir === "pagu"),
    [indikatorConfig]
  );

  const handleAddPokirIndikator = (metrik) => {
    const id = metrik === "pagu" ? "pokir_pagu" : "pokir_jumlah";
    if (indikatorConfig.some((it) => it.id === id)) return;
    const newItem = {
      id,
      label: metrik === "pagu" ? "Usulan POKIR (Total Pagu)" : "Usulan POKIR (Jumlah)",
      sumber: "pokir",
      metrik_pokir: metrik,
      opd_nama: "POKIR DPRD",
      satuan: metrik === "pagu" ? "Rp" : "usulan",
      agregasi: metrik === "pagu" ? "sum_pagu" : "count",
      arah: "tinggi_prioritas",
      bobot: indikatorConfig.length === 0 ? 100 : 25,
    };
    setIndikatorConfig((prev) => [...prev, newItem]);
  };

  // Status kunci skenario & hak edit catatan Desk Renja
  const isFinalLocked = activeSkenario?.status === "final";
  const canEditCatatan = isReview && isBapperida && !isFinalLocked;

  // Handler tambah / ubah / hapus indikator koroplet
  const handleAddIndikator = () => {
    if (!selectedKatalogKey) return;
    const [dsIdStr, fieldKey] = selectedKatalogKey.split(":");
    const item = (katalog.indikator || []).find(
      (i) => String(i.dataset_id) === dsIdStr && i.field_key === fieldKey
    );
    if (!item) return;
    const newItem = {
      id: `ds_${item.dataset_id}_${item.field_key}`,
      label: item.field_label && item.field_label !== item.nama_dataset
        ? `${item.nama_dataset} (${item.field_label})`
        : item.nama_dataset,
      sumber: "dataset",
      dataset_id: Number(item.dataset_id),
      field_key: item.field_key,
      opd_nama: item.opd_nama,
      satuan: item.satuan || "",
      agregasi: item.default_agregasi || "avg",
      arah: "tinggi_prioritas",
      bobot: indikatorConfig.length === 0 ? 100 : 30,
    };
    setIndikatorConfig((prev) => [...prev, newItem]);
    setSelectedKatalogKey("");
  };

  const updateIndikator = (id, patch) => {
    setIndikatorConfig((prev) =>
      prev.map((it) => (it.id === id ? { ...it, ...patch } : it))
    );
  };

  const removeIndikator = (id) => {
    setIndikatorConfig((prev) => prev.filter((it) => it.id !== id));
  };

  const toggleKategoriTitik = (kat) => {
    setActiveKategoriTitik((prev) => {
      const next = new Set(prev);
      if (next.has(kat)) next.delete(kat);
      else next.add(kat);
      return next;
    });
  };

  // Handler Catatan Desk Renja
  const currentCatatan = selectedKode
    ? catatanMap[selectedKode] || { catatan_desk: "", rekomendasi_opd: "" }
    : { catatan_desk: "", rekomendasi_opd: "" };

  const updateCatatanLocal = (field, val) => {
    if (!selectedKode) return;
    setCatatanMap((prev) => ({
      ...prev,
      [selectedKode]: {
        catatan_desk: prev[selectedKode]?.catatan_desk || "",
        rekomendasi_opd: prev[selectedKode]?.rekomendasi_opd || "",
        [field]: val,
      },
    }));
  };

  const handleSaveCatatan = async () => {
    if (!activeSkenario?.id || !selectedWilayah) return;
    setSavingCatatan(true);
    try {
      await api(`/api/spasial/skenario/${activeSkenario.id}/catatan`, "PUT", {
        wilayah_kode: selectedWilayah.wilayah_kode,
        skor_komposit: selectedWilayah.skor_komposit,
        peringkat: selectedWilayah.peringkat,
        kategori_prioritas: selectedWilayah.kategori_prioritas,
        catatan_desk: currentCatatan.catatan_desk,
        rekomendasi_opd: currentCatatan.rekomendasi_opd,
      });
      showToast?.(`Catatan desk ${selectedWilayah.nama_wilayah} tersimpan`, "success");
    } catch (err) {
      showToast?.(err.message || "Gagal menyimpan catatan desk", "error");
    } finally {
      setSavingCatatan(false);
    }
  };

  // Handler Simpan Skenario (baru atau update)
  const openSkenarioModal = (mode = "create") => {
    if (mode === "update" && activeSkenario) {
      setSkenarioForm({
        nama: activeSkenario.nama || "",
        deskripsi: activeSkenario.deskripsi || "",
        status: activeSkenario.status || "draft",
        is_aktif: Boolean(activeSkenario.is_aktif),
        mode: "update",
      });
    } else {
      setSkenarioForm({
        nama: activeSkenario ? `${activeSkenario.nama} (Salinan)` : `Skenario Lokus RKPD ${tahun}`,
        deskripsi: activeSkenario?.deskripsi || "",
        status: "draft",
        is_aktif: false,
        mode: "create",
      });
    }
    setShowSkenarioModal(true);
  };

  const handleSubmitSkenario = async (e) => {
    e.preventDefault();
    if (!skenarioForm.nama.trim()) {
      showToast?.("Nama skenario wajib diisi", "error");
      return;
    }
    setSavingSkenario(true);
    try {
      const catatanPayload = wilayahEnriched.map((w) => ({
        wilayah_kode: w.wilayah_kode,
        skor_komposit: w.skor_komposit,
        peringkat: w.peringkat,
        kategori_prioritas: w.kategori_prioritas,
        catatan_desk: w.catatan_desk || null,
        rekomendasi_opd: w.rekomendasi_opd || null,
      }));

      const payload = {
        nama: skenarioForm.nama.trim(),
        tahun_rkpd: tahun,
        level_wilayah: levelWilayah,
        deskripsi: skenarioForm.deskripsi.trim() || null,
        indikator_config: indikatorConfig,
        status: skenarioForm.status,
        is_aktif: skenarioForm.is_aktif,
        catatan: catatanPayload,
      };

      let saved;
      if (skenarioForm.mode === "update" && activeSkenario?.id) {
        const res = await api(`/api/spasial/skenario/${activeSkenario.id}`, "PUT", payload);
        saved = res?.data;
        showToast?.("Skenario berhasil diperbarui", "success");
      } else {
        const res = await api("/api/spasial/skenario", "POST", payload);
        saved = res?.data;
        showToast?.("Skenario baru berhasil disimpan", "success");
      }

      setShowSkenarioModal(false);
      await loadSkenarioList();
      if (saved?.id) {
        setActiveSkenarioId(String(saved.id));
        setActiveSkenario(saved);
      }
    } catch (err) {
      showToast?.(err.message || "Gagal menyimpan skenario", "error");
    } finally {
      setSavingSkenario(false);
    }
  };

  const handleRevertToDraft = async () => {
    if (!activeSkenario?.id) return;
    try {
      const res = await api(`/api/spasial/skenario/${activeSkenario.id}`, "PUT", {
        status: "draft",
      });
      if (res?.data) setActiveSkenario(res.data);
      await loadSkenarioList();
      showToast?.("Status skenario dikembalikan ke Draft", "success");
    } catch (err) {
      showToast?.(err.message || "Gagal mengubah status skenario", "error");
    }
  };

  // Handler Tambah Titik & Pick Koordinat di Peta
  const openTambahTitik = () => {
    setTitikForm(defaultFormTitik(tahun, selectedKode));
    setPickingOnMap(false);
    setShowTitikModal(true);
  };

  const handlePickCoordinate = useCallback(({ lat, lng }) => {
    setTitikForm((prev) => ({ ...prev, lat: String(lat), lng: String(lng) }));
    setPickingOnMap(false);
    setShowTitikModal(true);
    showToast?.(`Koordinat dipilih: ${lat.toFixed(5)}, ${lng.toFixed(5)}`, "info");
  }, [showToast]);

  const handleSubmitTitik = async (e) => {
    e.preventDefault();
    const namaTrim = String(titikForm.nama || "").trim();
    const latStr = String(titikForm.lat ?? "").trim();
    const lngStr = String(titikForm.lng ?? "").trim();
    const latNum = Number(latStr);
    const lngNum = Number(lngStr);

    if (!namaTrim) {
      showToast?.("Nama lokasi / objek wajib diisi", "error");
      return;
    }
    if (latStr === "" || lngStr === "" || !Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
      showToast?.("Koordinat lintang (lat) dan bujur (lng) wajib diisi dengan angka valid", "error");
      return;
    }

    setSavingTitik(true);
    try {
      const payload = {
        ...titikForm,
        nama: namaTrim,
        lat: latNum,
        lng: lngNum,
        tahun: Number(titikForm.tahun),
        nilai_kuantitatif:
          titikForm.nilai_kuantitatif === "" ? null : Number(titikForm.nilai_kuantitatif),
      };
      await api("/api/spasial/titik", "POST", payload);
      showToast?.("Titik spasial berhasil ditambahkan", "success");
      setShowTitikModal(false);
      setPickingOnMap(false);
      await Promise.all([loadKatalog(), runOverlay()]);
    } catch (err) {
      showToast?.(err.message || "Gagal menyimpan titik spasial", "error");
    } finally {
      setSavingTitik(false);
    }
  };

  const handleDeleteTitik = async (titik) => {
    if (!titik?.id) return;
    if (!window.confirm(`Hapus titik "${titik.nama}"?`)) return;
    try {
      await api(`/api/spasial/titik/${titik.id}`, "DELETE");
      showToast?.("Titik spasial dihapus", "success");
      await Promise.all([loadKatalog(), runOverlay()]);
    } catch (err) {
      showToast?.(err.message || "Gagal menghapus titik", "error");
    }
  };

  // Handler Impor Excel Titik
  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    setImporError("");
    if (!file) return;
    setImporFileName(file.name);
    try {
      const parsed = await parseExcelTitik(file);
      if (parsed.length === 0) {
        setImporError("Tidak ditemukan baris data pada file tersebut.");
        setImporRows([]);
        return;
      }
      setImporRows(parsed);
    } catch (err) {
      setImporError(err.message || "Gagal membaca file Excel.");
      setImporRows([]);
    }
  };

  const handleSubmitImpor = async () => {
    if (imporRows.length === 0) return;
    setImporting(true);
    setImporError("");
    try {
      const res = await api("/api/spasial/titik/impor", "POST", { items: imporRows });
      showToast?.(`${res?.inserted || imporRows.length} titik spasial berhasil diimpor`, "success");
      setShowImporModal(false);
      setImporRows([]);
      setImporFileName("");
      if (fileInputRef.current) fileInputRef.current.value = "";
      await Promise.all([loadKatalog(), runOverlay()]);
    } catch (err) {
      setImporError(err.message || "Gagal mengimpor titik spasial");
    } finally {
      setImporting(false);
    }
  };

  // Opsi dropdown skenario
  const skenarioOptions = useMemo(() => {
    const opts = [{ value: "", label: "Analisis Baru (Tanpa Skenario)" }];
    skenarioList.forEach((sk) => {
      const tag = `${sk.status === "final" ? "Final" : "Draft"}${sk.is_aktif ? " · Aktif" : ""}`;
      opts.push({
        value: String(sk.id),
        label: sk.nama,
        sub: `RKPD ${sk.tahun_rkpd} · ${tag}`,
      });
    });
    return opts;
  }, [skenarioList]);

  // Gaya input konsisten
  const inputStyle = {
    width: "100%",
    boxSizing: "border-box",
    padding: "7px 10px",
    fontSize: 12.5,
    fontFamily: "inherit",
    color: T.text,
    background: T.inputBg || T.bg,
    border: `1px solid ${T.inputBorder || T.border}`,
    borderRadius: 8,
    outline: "none",
  };

  const panelHeight = modeRapat ? "calc(100vh - 78px)" : isMobile ? "auto" : "calc(100vh - 156px)";
  const mapHeight = modeRapat ? Math.max(520, window.innerHeight - 92) : isMobile ? 420 : Math.max(540, window.innerHeight - 170);

  return (
    <div
      style={
        modeRapat
          ? {
              position: "fixed",
              inset: 0,
              zIndex: 1050,
              background: T.bg,
              padding: "12px 16px",
              display: "flex",
              flexDirection: "column",
              gap: 10,
              overflow: "hidden",
            }
          : {
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }
      }
    >
      {/* ══ TOP BAR RINGKAS ══════════════════════════════════════════════════════ */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          padding: "10px 14px",
          background: T.card,
          border: `1px solid ${T.border}`,
          borderRadius: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: T.text, lineHeight: 1.2 }}>
              {activeSkenario ? activeSkenario.nama : `Analisis Lokus Prioritas RKPD ${tahun}`}
            </div>
            <div
              style={{
                fontSize: 12,
                color: T.textSecondary,
                marginTop: 2,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {indikatorConfig.length} indikator koroplet · {overlayTitik.length} titik spasial
              {activeSkenario
                ? ` · Status ${activeSkenario.status === "final" ? "Final (Terkunci)" : "Draft"}`
                : ""}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <Select
            size="sm"
            value={String(tahun)}
            onChange={(v) => {
              const nextTahun = Number(v);
              setTahun(nextTahun);
              setIndikatorConfig((prev) => prev.map(({ tahun: _t, ...rest }) => rest));
              if (activeSkenario && Number(activeSkenario.tahun_rkpd) !== nextTahun) {
                setActiveSkenarioId("");
                setActiveSkenario(null);
              }
            }}
            options={tahunOptions}
            style={{ minWidth: 112 }}
          />

          {/* Level Wilayah: Kecamatan (6) / Desa & Kelurahan (74) */}
          <div
            role="group"
            aria-label="Level Wilayah"
            style={{
              display: "inline-flex",
              alignItems: "center",
              border: `1px solid ${T.border}`,
              borderRadius: 8,
              overflow: "hidden",
              background: T.bg,
              fontSize: 12,
            }}
          >
            <button
              type="button"
              onClick={() => handleLevelChange("kecamatan")}
              style={{
                padding: "5px 10px",
                border: "none",
                fontWeight: 600,
                fontSize: 12,
                cursor: "pointer",
                background: levelWilayah === "kecamatan" ? T.primary : "transparent",
                color: levelWilayah === "kecamatan" ? "#fff" : T.textSecondary,
              }}
            >
              Kecamatan
            </button>
            <button
              type="button"
              onClick={() => handleLevelChange("desa")}
              style={{
                padding: "5px 10px",
                border: "none",
                borderLeft: `1px solid ${T.border}`,
                fontWeight: 600,
                fontSize: 12,
                cursor: "pointer",
                background: levelWilayah === "desa" ? T.primary : "transparent",
                color: levelWilayah === "desa" ? "#fff" : T.textSecondary,
              }}
            >
              Desa / Kelurahan (74)
            </button>
          </div>

          <Select
            size="sm"
            value={activeSkenarioId}
            onChange={handleSelectSkenario}
            options={skenarioOptions}
            placeholder="Pilih Skenario RKPD"
            style={{ minWidth: 210, maxWidth: 260 }}
          />

          <Button
            size="sm"
            variant={modeRapat ? "primary" : "secondary"}
            icon={modeRapat ? "x" : "monitor"}
            onClick={() => setModeRapat((v) => !v)}
            title="Tampilkan penuh di proyektor (Esc untuk keluar)"
          >
            {modeRapat ? "Keluar Rapat" : "Mode Rapat"}
          </Button>
        </div>
      </div>

      {/* Banner aktif saat pickMode koordinat */}
      {pickingOnMap && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            padding: "9px 14px",
            background: T.primaryLight,
            border: `1px solid ${T.primary}`,
            borderRadius: 10,
            color: T.primary,
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <Icon name="mapPin" size={16} />
            Klik lokasi titik pada peta untuk mengambil koordinat lintang &amp; bujur.
          </span>
          <Button
            size="xs"
            variant="secondary"
            onClick={() => {
              setPickingOnMap(false);
              setShowTitikModal(true);
            }}
          >
            Kembali ke Form
          </Button>
        </div>
      )}

      {/* ══ TATA LETAK 3-KOLOM ═══════════════════════════════════════════════════ */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: isMobile
            ? "1fr"
            : leftOpen
              ? "286px minmax(0, 1fr) 332px"
              : "42px minmax(0, 1fr) 332px",
          gap: 12,
          alignItems: "start",
          minHeight: isMobile ? undefined : panelHeight,
        }}
      >
        {/* ── PANEL KIRI: LAYER & BOBOT ──────────────────────────────────────── */}
        <aside
          style={{
            background: T.card,
            border: `1px solid ${T.border}`,
            borderRadius: 12,
            height: isMobile ? "auto" : panelHeight,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          {!leftOpen && !isMobile ? (
            <button
              type="button"
              onClick={() => setLeftOpen(true)}
              title="Buka panel Layer & Bobot"
              style={{
                width: "100%",
                height: "100%",
                border: "none",
                background: "transparent",
                color: T.textSecondary,
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                paddingTop: 14,
                gap: 12,
              }}
            >
              <Icon name="chevronRight" size={16} />
              <span
                style={{
                  writingMode: "vertical-rl",
                  fontSize: 11.5,
                  fontWeight: 700,
                  letterSpacing: 0.6,
                }}
              >
                LAYER &amp; BOBOT
              </span>
            </button>
          ) : (
            <>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "11px 12px",
                  borderBottom: `1px solid ${T.border}`,
                  flexShrink: 0,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, fontWeight: 700, color: T.text }}>
                  <Icon name="layers" size={15} style={{ color: T.primary }} />
                  Layer &amp; Bobot
                </div>
                {!isMobile && (
                  <button
                    type="button"
                    onClick={() => setLeftOpen(false)}
                    title="Ciutkan panel kiri"
                    style={{
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      color: T.textMuted,
                      padding: 3,
                      display: "flex",
                    }}
                  >
                    <Icon name="chevronLeft" size={15} />
                  </button>
                )}
              </div>

              <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 16 }}>
                {/* 1. Layer Koroplet */}
                <div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: T.textSecondary, textTransform: "uppercase", letterSpacing: 0.4 }}>
                      1. Indikator Koroplet
                    </span>
                    {isBapperida && (
                      <label style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, color: T.textSecondary, cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={sertakanDraft}
                          onChange={(e) => setSertakanDraft(e.target.checked)}
                        />
                        Draft
                      </label>
                    )}
                  </div>

                  {katalogLoading ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      <div style={{ height: 34, borderRadius: 8, background: T.border, opacity: 0.5 }} />
                      <div style={{ height: 68, borderRadius: 8, background: T.border, opacity: 0.35 }} />
                    </div>
                  ) : (
                    <>
                      <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <Select
                            size="sm"
                            fullWidth
                            searchable
                            value={selectedKatalogKey}
                            onChange={setSelectedKatalogKey}
                            options={katalogOptions}
                            placeholder={
                              katalogOptions.length > 0
                                ? "Pilih indikator OPD..."
                                : "Semua indikator sudah aktif"
                            }
                            disabled={katalogOptions.length === 0 || isFinalLocked}
                          />
                        </div>
                        <Button
                          size="sm"
                          icon="plus"
                          onClick={handleAddIndikator}
                          disabled={!selectedKatalogKey || isFinalLocked}
                          title="Tambah indikator koroplet"
                        />
                      </div>

                      <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
                        <button
                          type="button"
                          disabled={hasPokirJumlahInd || isFinalLocked}
                          onClick={() => handleAddPokirIndikator("jumlah")}
                          style={{
                            flex: 1,
                            padding: "5px 8px",
                            borderRadius: 7,
                            border: `1px dashed ${POKIR_TITIK_META.color}`,
                            background: "transparent",
                            color: POKIR_TITIK_META.color,
                            fontSize: 11.5,
                            fontWeight: 600,
                            cursor: hasPokirJumlahInd || isFinalLocked ? "not-allowed" : "pointer",
                            opacity: hasPokirJumlahInd || isFinalLocked ? 0.45 : 1,
                          }}
                        >
                          + POKIR (Jumlah)
                        </button>
                        <button
                          type="button"
                          disabled={hasPokirPaguInd || isFinalLocked}
                          onClick={() => handleAddPokirIndikator("pagu")}
                          style={{
                            flex: 1,
                            padding: "5px 8px",
                            borderRadius: 7,
                            border: `1px dashed ${POKIR_TITIK_META.color}`,
                            background: "transparent",
                            color: POKIR_TITIK_META.color,
                            fontSize: 11.5,
                            fontWeight: 600,
                            cursor: hasPokirPaguInd || isFinalLocked ? "not-allowed" : "pointer",
                            opacity: hasPokirPaguInd || isFinalLocked ? 0.45 : 1,
                          }}
                        >
                          + POKIR (Pagu)
                        </button>
                      </div>

                      {indikatorConfig.length === 0 ? (
                        <div
                          style={{
                            padding: "12px 10px",
                            borderRadius: 8,
                            background: T.bg,
                            border: `1px dashed ${T.border}`,
                            fontSize: 12,
                            color: T.textSecondary,
                            lineHeight: 1.45,
                          }}
                        >
                          Tambahkan minimal 1 indikator Bank Data untuk menghitung skor komposit lokus prioritas.
                        </div>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                          {indikatorConfig.map((ind) => {
                            const pct = totalBobot > 0 ? ((Number(ind.bobot) || 0) / totalBobot) * 100 : 0;
                            return (
                              <div
                                key={ind.id}
                                style={{
                                  padding: 10,
                                  borderRadius: 9,
                                  background: T.bg,
                                  border: `1px solid ${T.border}`,
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 7,
                                }}
                              >
                                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 6 }}>
                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ fontSize: 12.5, fontWeight: 600, color: T.text, lineHeight: 1.3 }}>
                                      {ind.label}
                                    </div>
                                    {ind.opd_nama && (
                                      <div style={{ fontSize: 11, color: T.textMuted, marginTop: 1 }}>
                                        {ind.opd_nama}
                                      </div>
                                    )}
                                  </div>
                                  {!isFinalLocked && (
                                    <button
                                      type="button"
                                      onClick={() => removeIndikator(ind.id)}
                                      aria-label={`Hapus ${ind.label}`}
                                      style={{
                                        background: "none",
                                        border: "none",
                                        cursor: "pointer",
                                        color: T.textMuted,
                                        padding: 2,
                                        flexShrink: 0,
                                      }}
                                    >
                                      <Icon name="x" size={13} />
                                    </button>
                                  )}
                                </div>

                                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                                  {ind.sumber === "pokir" ? (
                                    <select
                                      value={ind.metrik_pokir || "jumlah"}
                                      disabled={isFinalLocked}
                                      onChange={(e) => {
                                        const m = e.target.value;
                                        updateIndikator(ind.id, {
                                          metrik_pokir: m,
                                          agregasi: m === "pagu" ? "sum_pagu" : "count",
                                          label: m === "pagu" ? "Usulan POKIR (Total Pagu)" : "Usulan POKIR (Jumlah)",
                                          satuan: m === "pagu" ? "Rp" : "usulan",
                                        });
                                      }}
                                      style={{ ...inputStyle, padding: "4px 6px", fontSize: 11.5 }}
                                      aria-label="Metrik POKIR"
                                    >
                                      <option value="jumlah">Jumlah Usulan</option>
                                      <option value="pagu">Total Pagu</option>
                                    </select>
                                  ) : (
                                    <select
                                      value={ind.agregasi || "avg"}
                                      disabled={isFinalLocked}
                                      onChange={(e) => updateIndikator(ind.id, { agregasi: e.target.value })}
                                      style={{ ...inputStyle, padding: "4px 6px", fontSize: 11.5 }}
                                      aria-label="Metode agregasi"
                                    >
                                      <option value="avg">Rata-rata</option>
                                      <option value="sum">Jumlah</option>
                                      <option value="latest">Terbaru</option>
                                    </select>
                                  )}
                                  <select
                                    value={ind.arah || "tinggi_prioritas"}
                                    disabled={isFinalLocked}
                                    onChange={(e) => updateIndikator(ind.id, { arah: e.target.value })}
                                    style={{ ...inputStyle, padding: "4px 6px", fontSize: 11.5 }}
                                    aria-label="Arah prioritas"
                                  >
                                    <option value="tinggi_prioritas">Tinggi = Prioritas</option>
                                    <option value="rendah_prioritas">Rendah = Prioritas</option>
                                  </select>
                                </div>

                                <div>
                                  <div
                                    style={{
                                      display: "flex",
                                      justifyContent: "space-between",
                                      fontSize: 11.5,
                                      color: T.textSecondary,
                                      marginBottom: 3,
                                      fontVariantNumeric: "tabular-nums",
                                    }}
                                  >
                                    <span>Bobot</span>
                                    <span style={{ fontWeight: 700, color: T.text }}>
                                      {ind.bobot} ({fmtNum(pct, 0)}%)
                                    </span>
                                  </div>
                                  <input
                                    type="range"
                                    min={0}
                                    max={100}
                                    step={5}
                                    disabled={isFinalLocked}
                                    value={Number(ind.bobot) || 0}
                                    onChange={(e) => updateIndikator(ind.id, { bobot: Number(e.target.value) })}
                                    style={{ width: "100%", accentColor: T.primary, cursor: isFinalLocked ? "not-allowed" : "pointer" }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* 2. Layer Titik Spasial */}
                <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 12 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: T.textSecondary, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 8 }}>
                    2. Layer Titik Spasial
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {ALL_KATEGORI_KEYS.map((key) => {
                      const meta = KATEGORI_TITIK[key];
                      const checked = activeKategoriTitik.has(key);
                      const count = jumlahTitikByKat[key] || 0;
                      return (
                        <label
                          key={key}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            padding: "5px 7px",
                            borderRadius: 7,
                            cursor: "pointer",
                            background: checked ? T.bg : "transparent",
                          }}
                        >
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, color: T.text }}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleKategoriTitik(key)}
                            />
                            <span
                              style={{
                                width: 9,
                                height: 9,
                                borderRadius: "50%",
                                background: meta.color,
                                flexShrink: 0,
                              }}
                            />
                            {meta.label}
                          </span>
                          <span
                            style={{
                              fontSize: 11.5,
                              color: T.textMuted,
                              fontVariantNumeric: "tabular-nums",
                              fontWeight: 600,
                            }}
                          >
                            {count}
                          </span>
                        </label>
                      );
                    })}

                    <label
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        padding: "6px 7px",
                        marginTop: 2,
                        borderRadius: 7,
                        cursor: "pointer",
                        background: showPokirLayer ? T.bg : "transparent",
                        border: `1px solid ${showPokirLayer ? POKIR_TITIK_META.color : T.border}`,
                      }}
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, fontWeight: 600, color: T.text }}>
                        <input
                          type="checkbox"
                          checked={showPokirLayer}
                          onChange={(e) => setShowPokirLayer(e.target.checked)}
                        />
                        <span
                          style={{
                            width: 9,
                            height: 9,
                            borderRadius: "50%",
                            background: POKIR_TITIK_META.color,
                            flexShrink: 0,
                          }}
                        />
                        {POKIR_TITIK_META.label}
                      </span>
                      <span
                        style={{
                          fontSize: 11.5,
                          color: showPokirLayer ? POKIR_TITIK_META.color : T.textMuted,
                          fontVariantNumeric: "tabular-nums",
                          fontWeight: 700,
                        }}
                      >
                        {showPokirLayer ? pokirTitik.length : "—"}
                      </span>
                    </label>
                  </div>

                  {canWriteTitik && (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginTop: 10 }}>
                      <Button size="sm" variant="primary" icon="plus" onClick={openTambahTitik}>
                        Tambah Titik
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        icon="upload"
                        onClick={() => {
                          setImporError("");
                          setImporRows([]);
                          setImporFileName("");
                          setShowImporModal(true);
                        }}
                      >
                        Impor Excel
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </aside>

        {/* ── KANVAS TENGAH: PETA INTERAKTIF LEAFLET ─────────────────────────── */}
        <section style={{ position: "relative", minWidth: 0 }}>
          {overlayLoading && overlayWilayah.length === 0 ? (
            <div
              style={{
                height: mapHeight,
                borderRadius: 12,
                background: T.card,
                border: `1px solid ${T.border}`,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 10,
                color: T.textSecondary,
                fontSize: 13,
              }}
            >
              <Icon name="world" size={28} style={{ color: T.primary, opacity: 0.6 }} />
              <span>Memuat peta &amp; menghitung skor komposit...</span>
            </div>
          ) : (
            <div style={{ position: "relative" }}>
              <PetaInteraktifSumbaBarat
                levelWilayah={levelWilayah}
                basemap={basemap}
                onBasemapChange={setBasemap}
                wilayahData={wilayahEnriched}
                titikList={mergedTitikList}
                selectedKode={selectedKode}
                onSelectWilayah={(w) => setSelectedKode(typeof w === "string" ? w : w?.kode || null)}
                onSelectTitik={(t) => {
                  if (t?.wilayah_kode) {
                    const kode =
                      levelWilayah === "desa"
                        ? String(t.wilayah_kode).trim()
                        : String(t.wilayah_kode).slice(0, 8);
                    setSelectedKode(kode);
                  }
                }}
                pickMode={pickingOnMap}
                onPickCoordinate={handlePickCoordinate}
                mode="komposit"
                height={mapHeight}
                readOnly={false}
              />
              {overlayLoading && (
                <div
                  style={{
                    position: "absolute",
                    top: 12,
                    left: "50%",
                    transform: "translateX(-50%)",
                    zIndex: 450,
                    padding: "5px 12px",
                    borderRadius: 99,
                    background: T.card,
                    border: `1px solid ${T.border}`,
                    boxShadow: T.shadowSm,
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: T.text,
                  }}
                >
                  Menghitung overlay...
                </div>
              )}
            </div>
          )}
        </section>

        {/* ── PANEL KANAN: LOKUS PRIORITAS RKPD & DESK RENJA ─────────────────── */}
        <aside
          style={{
            background: T.card,
            border: `1px solid ${T.border}`,
            borderRadius: 12,
            height: isMobile ? "auto" : panelHeight,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          {/* Header Panel Kanan + Aksi Ekspor & Simpan */}
          <div
            style={{
              padding: "11px 12px",
              borderBottom: `1px solid ${T.border}`,
              display: "flex",
              flexDirection: "column",
              gap: 8,
              flexShrink: 0,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>
                Lokus Prioritas RKPD
              </div>
              <div style={{ display: "flex", gap: 5 }}>
                <Button
                  size="xs"
                  variant="secondary"
                  icon="fileText"
                  onClick={() =>
                    eksporSkenarioPdf({
                      skenario: activeSkenario || {
                        nama: `Analisis Lokus Prioritas RKPD ${tahun}`,
                        tahun_rkpd: tahun,
                        level_wilayah: levelWilayah,
                        status: "draft",
                      },
                      wilayah: wilayahEnriched,
                      indikatorConfig,
                    })
                  }
                  title="Ekspor Ringkasan PDF"
                >
                  PDF
                </Button>
                <Button
                  size="xs"
                  variant="secondary"
                  icon="download"
                  onClick={() =>
                    eksporSkenarioExcel({
                      skenario: activeSkenario || {
                        nama: `Analisis Lokus Prioritas RKPD ${tahun}`,
                        tahun_rkpd: tahun,
                        level_wilayah: levelWilayah,
                      },
                      wilayah: wilayahEnriched,
                      titik: overlayTitik,
                      indikatorConfig,
                    })
                  }
                  title="Ekspor Workbook Excel (3 Sheet)"
                >
                  Excel
                </Button>
              </div>
            </div>

            {isReview && isBapperida && (
              <div style={{ display: "flex", gap: 6 }}>
                {activeSkenario && !isFinalLocked ? (
                  <>
                    <Button
                      size="xs"
                      variant="primary"
                      icon="check"
                      onClick={() => openSkenarioModal("update")}
                      style={{ flex: 1 }}
                    >
                      Perbarui Skenario
                    </Button>
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() => openSkenarioModal("create")}
                      title="Simpan sebagai skenario baru"
                    >
                      Salin Baru
                    </Button>
                  </>
                ) : activeSkenario && isFinalLocked ? (
                  <>
                    <Button
                      size="xs"
                      variant="warning"
                      icon="lock"
                      onClick={handleRevertToDraft}
                      style={{ flex: 1 }}
                    >
                      Buka ke Draft
                    </Button>
                    <Button
                      size="xs"
                      variant="secondary"
                      onClick={() => openSkenarioModal("create")}
                    >
                      Salin Baru
                    </Button>
                  </>
                ) : (
                  <Button
                    size="xs"
                    variant="primary"
                    icon="check"
                    onClick={() => openSkenarioModal("create")}
                    fullWidth
                  >
                    Simpan Skenario RKPD
                  </Button>
                )}
              </div>
            )}
          </div>

          <div style={{ flex: 1, overflowY: "auto", padding: 12, display: "flex", flexDirection: "column", gap: 14 }}>
            {/* Daftar Peringkat Wilayah */}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {levelWilayah === "desa" && (
                <div style={{ position: "relative" }}>
                  <input
                    type="text"
                    value={searchWilayah}
                    onChange={(e) => setSearchWilayah(e.target.value)}
                    placeholder="Cari desa/kelurahan..."
                    aria-label="Cari desa atau kelurahan"
                    style={{
                      width: "100%",
                      boxSizing: "border-box",
                      padding: searchWilayah ? "6px 26px 6px 10px" : "6px 10px",
                      borderRadius: 8,
                      border: `1px solid ${T.border}`,
                      background: T.bg,
                      color: T.text,
                      fontSize: 12,
                      outline: "none",
                    }}
                  />
                  {searchWilayah && (
                    <button
                      type="button"
                      onClick={() => setSearchWilayah("")}
                      aria-label="Hapus pencarian"
                      style={{
                        position: "absolute",
                        right: 6,
                        top: "50%",
                        transform: "translateY(-50%)",
                        border: "none",
                        background: "transparent",
                        color: T.textMuted,
                        cursor: "pointer",
                        fontSize: 13,
                        lineHeight: 1,
                        padding: 2,
                      }}
                    >
                      ×
                    </button>
                  )}
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 5,
                  ...(levelWilayah === "desa"
                    ? { maxHeight: 320, overflowY: "auto", paddingRight: 2 }
                    : {}),
                }}
              >
                {filteredWilayah.length === 0 ? (
                  <div style={{ fontSize: 12, color: T.textMuted, padding: "8px 0" }}>
                    {searchWilayah
                      ? "Desa/kelurahan tidak ditemukan."
                      : "Belum ada data peringkat wilayah."}
                  </div>
                ) : (
                  filteredWilayah.map((w) => {
                    const selected = w.wilayah_kode === selectedKode;
                    const meta = PRIORITAS_META[w.kategori_prioritas] || PRIORITAS_META.rendah;
                    const barPct = Math.max(0, Math.min(100, Number(w.skor_komposit) || 0));
                    return (
                      <button
                        key={w.wilayah_kode}
                        type="button"
                        onClick={() => setSelectedKode(w.wilayah_kode)}
                        style={{
                          width: "100%",
                          textAlign: "left",
                          padding: "8px 10px",
                          borderRadius: 9,
                          border: `1.5px solid ${selected ? T.primary : T.border}`,
                          background: selected ? T.primaryLight : T.bg,
                          cursor: "pointer",
                          display: "flex",
                          flexDirection: "column",
                          gap: 4,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 6 }}>
                          <div style={{ display: "flex", alignItems: "flex-start", gap: 7, minWidth: 0 }}>
                            <span
                              style={{
                                fontSize: 11.5,
                                fontWeight: 800,
                                color: selected ? T.primary : T.textSecondary,
                                fontVariantNumeric: "tabular-nums",
                                width: 26,
                                flexShrink: 0,
                                paddingTop: 1,
                              }}
                            >
                              #{w.peringkat}
                            </span>
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  fontSize: 13,
                                  fontWeight: 700,
                                  color: T.text,
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {w.nama_wilayah}
                              </div>
                              {levelWilayah === "desa" && w.kecamatan_nama && (
                                <div
                                  style={{
                                    fontSize: 11,
                                    color: T.textMuted,
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  Kec. {w.kecamatan_nama}
                                </div>
                              )}
                            </div>
                          </div>
                          <span
                            style={{
                              fontSize: 13.5,
                              fontWeight: 800,
                              color: isDark ? meta.darkColor : meta.color,
                              fontVariantNumeric: "tabular-nums",
                              flexShrink: 0,
                            }}
                          >
                            {fmtNum(w.skor_komposit, 1)}
                          </span>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                          <div
                            style={{
                              flex: 1,
                              height: 4,
                              borderRadius: 99,
                              background: T.border,
                              overflow: "hidden",
                            }}
                          >
                            <div
                              style={{
                                width: `${barPct}%`,
                                height: "100%",
                                background: isDark ? meta.darkColor : meta.color,
                                borderRadius: 99,
                              }}
                            />
                          </div>
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 600,
                              color: isDark ? meta.darkColor : meta.color,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {meta.label}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Detail Wilayah Terpilih */}
            {selectedWilayah && (
              <div
                style={{
                  borderTop: `1px solid ${T.border}`,
                  paddingTop: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: T.text }}>
                    {selectedWilayah.nama_wilayah}
                  </div>
                  <div style={{ fontSize: 11.5, color: T.textMuted, fontVariantNumeric: "tabular-nums" }}>
                    {levelWilayah === "desa" && selectedWilayah.kecamatan_nama
                      ? `Kec. ${selectedWilayah.kecamatan_nama} · `
                      : ""}
                    Kode {selectedWilayah.wilayah_kode} · Peringkat #{selectedWilayah.peringkat} · Skor{" "}
                    {fmtNum(selectedWilayah.skor_komposit, 2)}
                  </div>
                </div>

                {/* Rincian Indikator Lintas OPD */}
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: T.textSecondary, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6 }}>
                    Rincian Nilai Indikator
                  </div>
                  {!selectedWilayah.rincian || selectedWilayah.rincian.length === 0 ? (
                    <div style={{ fontSize: 12, color: T.textMuted }}>
                      Belum ada indikator koroplet aktif.
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      {selectedWilayah.rincian.map((r) => (
                        <div
                          key={r.id}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "baseline",
                            gap: 8,
                            padding: "5px 8px",
                            borderRadius: 7,
                            background: T.bg,
                            fontSize: 12,
                          }}
                        >
                          <span style={{ color: T.textSecondary, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>
                            {r.label}
                          </span>
                          <span style={{ fontWeight: 700, color: T.text, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
                            {fmtNum(r.nilai_mentah, 2)}{" "}
                            <span style={{ fontSize: 11, fontWeight: 500, color: T.textMuted }}>
                              (skor {fmtNum(r.skor, 1)})
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Daftar Titik di Kecamatan Terpilih */}
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, color: T.textSecondary, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6 }}>
                    Titik Spasial di Wilayah Ini ({titikDiWilayah.length})
                  </div>
                  {titikDiWilayah.length === 0 ? (
                    <div style={{ fontSize: 12, color: T.textMuted }}>
                      Tidak ada titik aktif pada kategori terpilih.
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 5, maxHeight: 150, overflowY: "auto" }}>
                      {titikDiWilayah.map((t) => {
                        const kMeta = KATEGORI_TITIK[t.kategori] || KATEGORI_TITIK.lainnya;
                        const canDel =
                          canWriteTitik &&
                          (isBapperida || (user?.opd_id && Number(user.opd_id) === Number(t.opd_id)));
                        return (
                          <div
                            key={t.id}
                            style={{
                              display: "flex",
                              alignItems: "flex-start",
                              justifyContent: "space-between",
                              gap: 6,
                              padding: "6px 8px",
                              borderRadius: 7,
                              background: T.bg,
                              border: `1px solid ${T.border}`,
                              fontSize: 12,
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, color: T.text }}>
                                <span
                                  style={{
                                    width: 7,
                                    height: 7,
                                    borderRadius: "50%",
                                    background: kMeta.color,
                                    flexShrink: 0,
                                  }}
                                />
                                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                  {t.nama}
                                </span>
                              </div>
                              <div style={{ fontSize: 11, color: T.textMuted, marginTop: 1, fontVariantNumeric: "tabular-nums" }}>
                                {kMeta.label} · {t.status_kondisi || "baik"}
                                {t.nilai_kuantitatif !== null && t.nilai_kuantitatif !== undefined
                                  ? ` · ${fmtNum(t.nilai_kuantitatif, 2)} ${t.satuan || ""}`
                                  : ""}
                              </div>
                            </div>
                            {canDel && (
                              <button
                                type="button"
                                onClick={() => handleDeleteTitik(t)}
                                title="Hapus titik"
                                style={{
                                  background: "none",
                                  border: "none",
                                  cursor: "pointer",
                                  color: T.textMuted,
                                  padding: 2,
                                  flexShrink: 0,
                                }}
                              >
                                <Icon name="trash" size={12} />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Usulan POKIR di Kecamatan Ini */}
                <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginBottom: 6 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: T.textSecondary, textTransform: "uppercase", letterSpacing: 0.4 }}>
                      Usulan POKIR di Kecamatan Ini
                    </span>
                    {showPokirLayer && pokirDiWilayah && (() => {
                      const kMeta = KESELARASAN_META[pokirDiWilayah.keselarasan_lokus] || KESELARASAN_META.belum_selaras;
                      return (
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 700,
                            padding: "2px 7px",
                            borderRadius: 99,
                            background: isDark ? kMeta.darkBg : kMeta.bg,
                            color: isDark ? kMeta.darkColor : kMeta.color,
                            whiteSpace: "nowrap",
                          }}
                        >
                          {kMeta.label}
                        </span>
                      );
                    })()}
                  </div>

                  {!showPokirLayer ? (
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "7px 9px", borderRadius: 7, background: T.bg, border: `1px dashed ${T.border}` }}>
                      <span style={{ fontSize: 11.5, color: T.textMuted }}>
                        Layer POKIR belum aktif.
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowPokirLayer(true)}
                        style={{
                          padding: "3px 8px",
                          borderRadius: 6,
                          border: `1px solid ${POKIR_TITIK_META.color}`,
                          background: "transparent",
                          color: POKIR_TITIK_META.color,
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: "pointer",
                          whiteSpace: "nowrap",
                        }}
                      >
                        Tampilkan
                      </button>
                    </div>
                  ) : !pokirDiWilayah || pokirDiWilayah.jumlah === 0 ? (
                    <div style={{ fontSize: 12, color: T.textMuted }}>
                      Belum ada usulan POKIR pada kecamatan ini untuk Tahun {tahun}.
                    </div>
                  ) : (() => {
                    const sudahAdaCount = Array.isArray(pokirDiWilayah.usulan)
                      ? pokirDiWilayah.usulan.filter((u) => u.sudah_ada === true).length
                      : 0;
                    return (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "auto 1fr",
                          gap: 8,
                          padding: "6px 9px",
                          borderRadius: 7,
                          background: T.bg,
                          border: `1px solid ${T.border}`,
                          fontVariantNumeric: "tabular-nums",
                        }}
                      >
                        <div>
                          <div style={{ fontSize: 10.5, color: T.textMuted }}>Jumlah</div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>
                            {pokirDiWilayah.jumlah} usulan
                          </div>
                          {sudahAdaCount > 0 && (
                            <div style={{ fontSize: 10.5, color: T.textMuted, marginTop: 1 }}>
                              {sudahAdaCount} sudah ada
                            </div>
                          )}
                        </div>
                        <div style={{ textAlign: "right" }}>
                          <div style={{ fontSize: 10.5, color: T.textMuted }}>Total Pagu Indikatif</div>
                          <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>
                            {fmtRupiah(pokirDiWilayah.total_pagu)}
                          </div>
                        </div>
                      </div>

                      {Array.isArray(pokirDiWilayah.usulan) && pokirDiWilayah.usulan.length > 0 && (
                        <div style={{ display: "flex", flexDirection: "column", gap: 5, maxHeight: 140, overflowY: "auto" }}>
                          {pokirDiWilayah.usulan.map((p) => (
                            <div
                              key={p.id}
                              style={{
                                padding: "6px 8px",
                                borderRadius: 7,
                                background: T.bg,
                                border: `1px solid ${T.border}`,
                                fontSize: 12,
                              }}
                            >
                              <div style={{ display: "flex", justifyContent: "space-between", gap: 6, alignItems: "center" }}>
                                <span style={{ fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                  {p.judul_usulan}
                                </span>
                                <div style={{ display: "inline-flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
                                  {p.sudah_ada === true && (
                                    <span
                                      title={p.keterangan_sudah_ada || "Sudah ada / eksisting"}
                                      style={{
                                        fontSize: 9.5,
                                        fontWeight: 700,
                                        padding: "1px 5px",
                                        borderRadius: 99,
                                        background: isDark ? "#334155" : "#E2E8F0",
                                        color: isDark ? "#E2E8F0" : "#334155",
                                        whiteSpace: "nowrap",
                                      }}
                                    >
                                      Sudah Ada
                                    </span>
                                  )}
                                  <span style={{ fontSize: 10.5, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", color: p.sudah_ada === true ? "#64748b" : POKIR_TITIK_META.color, fontVariantNumeric: "tabular-nums" }}>
                                    {p.kode_pokir}
                                  </span>
                                </div>
                              </div>
                              <div style={{ display: "flex", justifyContent: "space-between", gap: 6, fontSize: 11, color: T.textMuted, marginTop: 2, fontVariantNumeric: "tabular-nums" }}>
                                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                  {p.opd_nama || p.nama_pengusul || "—"}
                                </span>
                                <span
                                  style={{
                                    fontWeight: 600,
                                    color: p.sudah_ada === true ? T.textMuted : T.textSecondary,
                                    textDecoration: p.sudah_ada === true ? "line-through" : "none",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {fmtRupiah(p.pagu_indikatif)}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    );
                  })()}
                </div>

                {/* Catatan Desk Renja & Rekomendasi OPD */}
                <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: T.textSecondary, textTransform: "uppercase", letterSpacing: 0.4 }}>
                      Catatan Desk Renja &amp; Rekomendasi
                    </span>
                    {!canEditCatatan && (
                      <span style={{ fontSize: 10.5, color: T.textMuted }}>
                        {isFinalLocked ? "Terkunci (Final)" : "Baca-saja"}
                      </span>
                    )}
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                    <textarea
                      rows={3}
                      disabled={!canEditCatatan}
                      value={currentCatatan.catatan_desk}
                      onChange={(e) => updateCatatanLocal("catatan_desk", e.target.value)}
                      placeholder="Catatan hasil desk Renja / kesepakatan lokus prioritas..."
                      style={{
                        ...inputStyle,
                        resize: "vertical",
                        opacity: canEditCatatan ? 1 : 0.72,
                      }}
                    />
                    <input
                      type="text"
                      disabled={!canEditCatatan}
                      value={currentCatatan.rekomendasi_opd}
                      onChange={(e) => updateCatatanLocal("rekomendasi_opd", e.target.value)}
                      placeholder="Rekomendasi OPD pengampu (mis. Dinas PUPR, Dinkes)"
                      style={{
                        ...inputStyle,
                        opacity: canEditCatatan ? 1 : 0.72,
                      }}
                    />
                    {canEditCatatan && activeSkenario?.id && (
                      <Button
                        size="xs"
                        variant="primary"
                        loading={savingCatatan}
                        onClick={handleSaveCatatan}
                      >
                        Simpan Catatan Wilayah
                      </Button>
                    )}
                    {canEditCatatan && !activeSkenario?.id && (
                      <div style={{ fontSize: 11, color: T.textMuted }}>
                        Catatan akan ikut tersimpan saat Anda menekan &ldquo;Simpan Skenario RKPD&rdquo;.
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* ══ MODAL TAMBAH TITIK SPASIAL ═══════════════════════════════════════════ */}
      {showTitikModal && !pickingOnMap && (
        <Modal
          title="Tambah Titik Spasial"
          subtitle="Tambahkan koordinat aset, infrastruktur, atau lokus intervensi."
          icon="mapPin"
          maxWidth={560}
          onClose={() => setShowTitikModal(false)}
          footer={
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Button variant="secondary" onClick={() => setShowTitikModal(false)}>
                Batal
              </Button>
              <Button variant="primary" loading={savingTitik} onClick={handleSubmitTitik}>
                Simpan Titik
              </Button>
            </div>
          }
        >
          <form onSubmit={handleSubmitTitik} style={{ display: "flex", flexDirection: "column", gap: 11 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary, display: "block", marginBottom: 4 }}>
                Nama Lokasi / Objek *
              </label>
              <input
                required
                data-modal-autofocus
                value={titikForm.nama}
                onChange={(e) => setTitikForm((p) => ({ ...p, nama: e.target.value }))}
                placeholder="Contoh: Ruas Jalan Kabupaten Rua - Patiala"
                style={inputStyle}
              />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary, display: "block", marginBottom: 4 }}>
                  Kategori *
                </label>
                <select
                  value={titikForm.kategori}
                  onChange={(e) => setTitikForm((p) => ({ ...p, kategori: e.target.value }))}
                  style={inputStyle}
                >
                  {ALL_KATEGORI_KEYS.map((k) => (
                    <option key={k} value={k}>
                      {KATEGORI_TITIK[k].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary, display: "block", marginBottom: 4 }}>
                  Sub Kategori
                </label>
                <input
                  value={titikForm.sub_kategori}
                  onChange={(e) => setTitikForm((p) => ({ ...p, sub_kategori: e.target.value }))}
                  placeholder="Jalan / Jembatan / Posyandu"
                  style={inputStyle}
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary, display: "block", marginBottom: 4 }}>
                  Kecamatan *
                </label>
                <select
                  value={titikForm.wilayah_kode}
                  onChange={(e) => setTitikForm((p) => ({ ...p, wilayah_kode: e.target.value }))}
                  style={inputStyle}
                >
                  {KECAMATAN_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary, display: "block", marginBottom: 4 }}>
                  Tahun *
                </label>
                <input
                  type="number"
                  min={2000}
                  max={2100}
                  value={titikForm.tahun}
                  onChange={(e) => setTitikForm((p) => ({ ...p, tahun: e.target.value }))}
                  style={{ ...inputStyle, fontVariantNumeric: "tabular-nums" }}
                />
              </div>
            </div>

            <div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
                <label style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary }}>
                  Koordinat (Lat / Lng) *
                </label>
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  icon="mapPin"
                  onClick={() => {
                    setShowTitikModal(false);
                    setPickingOnMap(true);
                  }}
                >
                  Pilih di Peta
                </Button>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <input
                  required
                  type="number"
                  step="any"
                  value={titikForm.lat}
                  onChange={(e) => setTitikForm((p) => ({ ...p, lat: e.target.value }))}
                  placeholder="-9.654321"
                  style={{ ...inputStyle, fontVariantNumeric: "tabular-nums" }}
                />
                <input
                  required
                  type="number"
                  step="any"
                  value={titikForm.lng}
                  onChange={(e) => setTitikForm((p) => ({ ...p, lng: e.target.value }))}
                  placeholder="119.412345"
                  style={{ ...inputStyle, fontVariantNumeric: "tabular-nums" }}
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary, display: "block", marginBottom: 4 }}>
                  Kondisi
                </label>
                <select
                  value={titikForm.status_kondisi}
                  onChange={(e) => setTitikForm((p) => ({ ...p, status_kondisi: e.target.value }))}
                  style={inputStyle}
                >
                  {KONDISI_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary, display: "block", marginBottom: 4 }}>
                  Nilai Kuantitatif
                </label>
                <input
                  type="number"
                  step="any"
                  value={titikForm.nilai_kuantitatif}
                  onChange={(e) => setTitikForm((p) => ({ ...p, nilai_kuantitatif: e.target.value }))}
                  placeholder="0"
                  style={{ ...inputStyle, fontVariantNumeric: "tabular-nums" }}
                />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary, display: "block", marginBottom: 4 }}>
                  Satuan
                </label>
                <input
                  value={titikForm.satuan}
                  onChange={(e) => setTitikForm((p) => ({ ...p, satuan: e.target.value }))}
                  placeholder="km / unit / kk"
                  style={inputStyle}
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary, display: "block", marginBottom: 4 }}>
                  Klasifikasi Akses
                </label>
                <select
                  value={titikForm.klasifikasi}
                  onChange={(e) => setTitikForm((p) => ({ ...p, klasifikasi: e.target.value }))}
                  style={inputStyle}
                >
                  <option value="terbuka">Terbuka (Tampil di Portal Publik)</option>
                  <option value="terbatas">Terbatas (Internal Pemda)</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary, display: "block", marginBottom: 4 }}>
                  Desa / Kelurahan
                </label>
                <input
                  value={titikForm.nama_desa_kelurahan}
                  onChange={(e) => setTitikForm((p) => ({ ...p, nama_desa_kelurahan: e.target.value }))}
                  placeholder="Opsional"
                  style={inputStyle}
                />
              </div>
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary, display: "block", marginBottom: 4 }}>
                Deskripsi / Keterangan
              </label>
              <textarea
                rows={2}
                value={titikForm.deskripsi}
                onChange={(e) => setTitikForm((p) => ({ ...p, deskripsi: e.target.value }))}
                placeholder="Kondisi lapangan atau kebutuhan penanganan..."
                style={{ ...inputStyle, resize: "vertical" }}
              />
            </div>
          </form>
        </Modal>
      )}

      {/* ══ MODAL IMPOR EXCEL TITIK ══════════════════════════════════════════════ */}
      {showImporModal && (
        <Modal
          title="Impor Massal Titik Spasial"
          subtitle="Unggah file Excel (.xlsx/.xls) sesuai template standar."
          icon="upload"
          maxWidth={600}
          onClose={() => setShowImporModal(false)}
          footer={
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <Button size="sm" variant="secondary" icon="download" onClick={unduhTemplateExcelTitik}>
                Unduh Template
              </Button>
              <div style={{ display: "flex", gap: 8 }}>
                <Button variant="secondary" onClick={() => setShowImporModal(false)}>
                  Batal
                </Button>
                <Button
                  variant="primary"
                  loading={importing}
                  disabled={imporRows.length === 0}
                  onClick={handleSubmitImpor}
                >
                  Impor {imporRows.length > 0 ? `(${imporRows.length} Baris)` : ""}
                </Button>
              </div>
            </div>
          }
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div
              style={{
                padding: 14,
                borderRadius: 10,
                border: `1.5px dashed ${T.border}`,
                background: T.bg,
                textAlign: "center",
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileChange}
                style={{ fontSize: 12.5, color: T.text }}
              />
              {imporFileName && (
                <div style={{ fontSize: 12, color: T.textSecondary, marginTop: 6 }}>
                  File terpilih: <strong>{imporFileName}</strong>
                </div>
              )}
            </div>

            {imporError && (
              <div
                style={{
                  padding: "8px 12px",
                  borderRadius: 8,
                  background: T.dangerBg,
                  border: `1px solid ${T.dangerBorder}`,
                  color: T.danger,
                  fontSize: 12.5,
                }}
              >
                {imporError}
              </div>
            )}

            {imporRows.length > 0 && (
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: T.text, marginBottom: 6 }}>
                  Pratinjau {Math.min(imporRows.length, 8)} dari {imporRows.length} baris:
                </div>
                <div style={{ overflowX: "auto", border: `1px solid ${T.border}`, borderRadius: 8 }}>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
                    <thead>
                      <tr style={{ background: T.bg, color: T.textSecondary, textAlign: "left" }}>
                        <th style={{ padding: "6px 8px" }}>Nama</th>
                        <th style={{ padding: "6px 8px" }}>Kategori</th>
                        <th style={{ padding: "6px 8px" }}>Kode</th>
                        <th style={{ padding: "6px 8px", textAlign: "right" }}>Lat, Lng</th>
                      </tr>
                    </thead>
                    <tbody>
                      {imporRows.slice(0, 8).map((r, i) => (
                        <tr key={i} style={{ borderTop: `1px solid ${T.border}` }}>
                          <td style={{ padding: "5px 8px", color: T.text }}>{r.nama || "—"}</td>
                          <td style={{ padding: "5px 8px", color: T.textSecondary }}>{r.kategori}</td>
                          <td style={{ padding: "5px 8px", fontVariantNumeric: "tabular-nums" }}>{r.wilayah_kode}</td>
                          <td style={{ padding: "5px 8px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                            {r.lat}, {r.lng}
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

      {/* ══ MODAL SIMPAN / PERBARUI SKENARIO RKPD ════════════════════════════════ */}
      {showSkenarioModal && (
        <Modal
          title={skenarioForm.mode === "update" ? "Perbarui Skenario RKPD" : "Simpan Skenario Lokus RKPD"}
          subtitle={`Tahun RKPD ${tahun} · ${indikatorConfig.length} indikator aktif`}
          icon="layers"
          maxWidth={480}
          onClose={() => setShowSkenarioModal(false)}
          footer={
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Button variant="secondary" onClick={() => setShowSkenarioModal(false)}>
                Batal
              </Button>
              <Button variant="primary" loading={savingSkenario} onClick={handleSubmitSkenario}>
                {skenarioForm.mode === "update" ? "Simpan Perubahan" : "Simpan Skenario"}
              </Button>
            </div>
          }
        >
          <form onSubmit={handleSubmitSkenario} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary, display: "block", marginBottom: 4 }}>
                Nama Skenario *
              </label>
              <input
                required
                data-modal-autofocus
                value={skenarioForm.nama}
                onChange={(e) => setSkenarioForm((p) => ({ ...p, nama: e.target.value }))}
                placeholder={`Contoh: Skenario Lokus Prioritas RKPD ${tahun}`}
                style={inputStyle}
              />
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary, display: "block", marginBottom: 4 }}>
                Keterangan / Dasar Pembobotan
              </label>
              <textarea
                rows={3}
                value={skenarioForm.deskripsi}
                onChange={(e) => setSkenarioForm((p) => ({ ...p, deskripsi: e.target.value }))}
                placeholder="Ringkasan dasar kebijakan pembobotan indikator..."
                style={{ ...inputStyle, resize: "vertical" }}
              />
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary, display: "block", marginBottom: 4 }}>
                Status Skenario
              </label>
              <select
                value={skenarioForm.status}
                onChange={(e) => setSkenarioForm((p) => ({ ...p, status: e.target.value }))}
                style={inputStyle}
              >
                <option value="draft">Draft (Internal BAPPERIDA, masih bisa diubah)</option>
                <option value="final">Final (Terkunci &amp; dapat dilihat semua OPD)</option>
              </select>
            </div>

            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: T.text, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={skenarioForm.is_aktif}
                onChange={(e) => setSkenarioForm((p) => ({ ...p, is_aktif: e.target.checked }))}
              />
              Jadikan Skenario Aktif untuk RKPD Tahun {tahun}
            </label>
          </form>
        </Modal>
      )}
    </div>
  );
}
