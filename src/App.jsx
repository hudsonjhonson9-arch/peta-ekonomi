import { useState, useEffect, useMemo, useRef, createContext, useContext } from "react";
import { LIGHT, DARK, getTheme, isDarkTheme } from "./theme.js";
import { useDocs, useUsers, useLogs, useCategories, useSectors, useBidang, api } from './hooks.js';
import { queryClient } from './main.jsx';
import useResponsive from './useResponsive.js';
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import LoginPage from "./components/LoginPage.jsx";
import Sidebar, { LEBAR_ICON } from "./components/Sidebar.jsx";
import BottomNav from "./components/BottomNav.jsx";
import Dashboard from "./components/Dashboard.jsx";
import { DocList, DocDetail } from "./components/DocPages.jsx";
import { pesanError } from "./components/PksAdmin.jsx";
import { idDokumenValid } from "../server/tautan-periode.js";
import UploadForm from "./components/UploadForm.jsx";
import PerencanaanProgresPage from "./components/PerencanaanProgresPage.jsx";
import NotificationDropdown from "./components/NotificationDropdown.jsx";
import PublicShare from "./components/PublicShare.jsx";
import * as pdfjsLib from "pdfjs-dist";
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;

// ponytail: count PDF pages from File object
async function countPdfPages(file) {
  try {
    var data = await file.arrayBuffer();
    var doc = await pdfjsLib.getDocument({ data }).promise;
    var count = doc.numPages;
    doc.destroy();
    return count;
  } catch (_) { return 0; }
}

async function extractPdfText(file, onProgress) {
  try {
    var data = await file.arrayBuffer();
    var doc = await pdfjsLib.getDocument({ data }).promise;
    var maxPages = Math.min(doc.numPages, 500);
    var pages = [];
    var BATCH = 40;
    for (var start = 1; start <= maxPages; start += BATCH) {
      var end = Math.min(start + BATCH, maxPages + 1);
      for (var i = start; i < end; i++) {
        var page = await doc.getPage(i);
        var tc = await page.getTextContent();
        var text = tc.items.map(function (it) { return it.str; }).join(" ").trim();
        if (text.length >= 20) pages.push({ page: i, text: text });
      }
      if (onProgress) onProgress(Math.min(start + BATCH - 1, maxPages), maxPages);
    }
    doc.destroy();
    var isScanned = pages.length === 0 || pages.reduce(function (s, p) { return s + p.text.length; }, 0) / Math.max(pages.length, 1) < 20;
    return { pages: pages, status: isScanned ? "needs_ocr" : "ok" };
  } catch (_) {
    return { pages: [], status: "unsupported" };
  }
}
import { Pencarian, PortalPublik, ManajemenPengguna, AuditTrail, ManajemenKategoriDokumen, ManajemenSektor } from "./components/Pages.jsx";
import PanduanPengguna from "./components/PanduanPengguna.jsx";
import BankDataPage from "./components/BankDataPage.jsx";
import KertasKerja from "./components/KertasKerja.jsx";
import ScreeningRKA from "./components/ScreeningRKA.jsx";
import SbuSshAdmin from "./components/SbuSshAdmin.jsx";
import MasterSatuData from "./components/MasterSatuData.jsx";
import SpmPage from "./components/SpmPage.jsx";
import KelolaKonten from "./components/KelolaKonten.jsx";
import MonitoringPage from "./components/MonitoringPage.jsx";
import KelolaRolePage from "./components/KelolaRolePage.jsx";
import AkunPage from "./components/AkunPage.jsx";
import PengaturanWebsitePage from "./components/PengaturanWebsitePage.jsx";
import PortalPublikLengkap from "./components/PortalPublikLengkap.jsx";
import DokumentasiApiPage from "./components/DokumentasiApiPage.jsx";
import SpasialDashboardPage from "./components/SpasialDashboardPage.jsx";
import PokirPage from "./components/PokirPage.jsx";
import AgendaSuratPage from "./components/agenda/AgendaSuratPage.jsx";
import AgendaSppdPage from "./components/agenda/AgendaSppdPage.jsx";
import { isOpdBapperidaFrontend } from "./data.js";
import { Icon, Toast } from "./components/ui.jsx";
import { ROLE_COLOR } from "./data.js";
import { Badge } from "./components/ui.jsx";

const ThemeContext = createContext({ T: LIGHT, isDark: false, theme: "system", setTheme: () => { } });
export { ThemeContext };

function ProfileMenu({ user, onLogout, onBukaAkun }) {
  const { T } = useContext(ThemeContext);
  const [open, setOpen] = useState(false);
  if (!user) return null;
  return (
    <div style={{ position: "relative" }}>
      {open && <div onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 149 }} />}
      <button
        onClick={() => setOpen(v => !v)}
        style={{ display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", cursor: "pointer", padding: 4, borderRadius: 8 }}
      >
        <div style={{ width: 30, height: 30, background: T.primary, borderRadius: 50, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, color: "#fff", flexShrink: 0 }}>
          {user.name[0]}
        </div>
        <span style={{ fontSize: 12, fontWeight: 600, color: T.textSecondary, maxWidth: 80, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{user.name.split(" ")[0]}</span>
      </button>
      {open && (
        <div style={{
          position: "absolute", top: 40, right: 0, width: 180,
          background: T.card, borderRadius: 10, boxShadow: T.shadowLg,
          border: `1px solid ${T.border}`, padding: "6px 0", zIndex: 150,
        }}>
          <div style={{ padding: "10px 14px", borderBottom: `1px solid ${T.border}` }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: T.text }}>{user.name}</div>
            <div style={{ fontSize: 11, color: T.textMuted, marginTop: 2 }}>{user.role}</div>
          </div>
          <button onClick={() => { setOpen(false); onBukaAkun?.(); }} style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", background: "none", border: "none", cursor: "pointer", fontSize: 13, color: T.text }}><Icon name="users" size={15} /> Akun Saya</button><button onClick={onLogout} style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", background: "none", border: "none", cursor: "pointer", fontSize: 13, color: T.danger }}
          >
            <Icon name="logout" size={15} /> Keluar
          </button>
        </div>
      )}
    </div>
  );
}

export default function App() {
  // localStorage hanya petunjuk tampilan supaya tidak berkedip saat refresh.
  // Nilainya tidak dipercaya untuk hak akses: server yang memutuskan, dan
  // role di sini dicocokkan ulang dengan /api/auth/me di bawah.
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem("user");
    return saved ? JSON.parse(saved) : null;
  });
  const [cekSesi, setCekSesi] = useState(true);
  const bacaHalamanAwal = () => {
    try {
      const hash = (window.location.hash || "").replace(/^#\/?/, "").split("?")[0].trim();
      if (/^dokumen\/\d+/.test(hash)) return "dokumen";
      // Hash "login" hanya berlaku ketika belum login. Jika sudah terotentikasi, buka dashboard
      if (hash === "login") {
        const saved = localStorage.getItem("user");
        return saved ? "dashboard" : "login";
      }
      if (hash && hash !== "konten-utama") return hash;
      const tersimpan = localStorage.getItem("active_page") || sessionStorage.getItem("page");
      if (tersimpan && tersimpan !== "login") return tersimpan;
      return "dashboard";
    } catch {
      return "dashboard";
    }
  };
  const [page, setPage] = useState(bacaHalamanAwal);
  const [currentTab, setCurrentTab] = useState(() => {
    try {
      const hp = new URLSearchParams((window.location.hash || "").split("?")[1] || "");
      return hp.get("tab") || "";
    } catch {
      return "";
    }
  });

  useEffect(() => {
    const syncTab = () => {
      try {
        const hp = new URLSearchParams((window.location.hash || "").split("?")[1] || "");
        setCurrentTab(hp.get("tab") || "");
      } catch (_) { }
    };
    window.addEventListener("hashchange", syncTab);
    return () => window.removeEventListener("hashchange", syncTab);
  }, []);
  const [docs, setDocs] = useState([]);
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [categories, setCategories] = useState([]);
  const [sectors, setSectors] = useState([]);
  const [bidangs, setBidangs] = useState([]);
  const [viewDoc, setViewDoc] = useState(null);
  // Dokumen yang dibuka dibaca dari hash (#dokumen/ID) supaya tetap terbuka setelah refresh
  const [pendingDocId, setPendingDocId] = useState(() => { const m = window.location.hash.match(/^#dokumen\/(\d+)/); return m ? m[1] : null; });
  // Halaman publik tautan berbagi dibaca sekali saat mount (hash ditimpa oleh routing internal)
  const [publicParams] = useState(() => {
    const m = window.location.hash.match(/^#\/publik\?(.*)$/);
    if (!m) return null;
    const sp = new URLSearchParams(m[1]);
    const token = sp.get("token"), verify = sp.get("verify");
    return token || verify ? { token, verify } : null;
  });
  // Lebar sidebar adalah SATU sumber kebenaran untuk tombol ciut/lebar dan
  // pegangan seret: keduanya membaca/menulis `lebarSidebar` yang sama, jadi
  // label tombol selalu mengikuti kondisi sidebar terkini.
  // "Ciutkan" = 60px (mode ikon), "Lebarkan" = kembali ke lebar terakhir.
  const muatLebarSidebar = () => {
    try {
      // Migrasi dari toggle lama: sidebarCollapsed="1" pernah berarti dilipat.
      if (localStorage.getItem("sidebarCollapsed") === "1") {
        localStorage.removeItem("sidebarCollapsed");
        localStorage.setItem("sidebarWidth", "60");
        return 60;
      }
      const v = Number(localStorage.getItem("sidebarWidth"));
      return Number.isFinite(v) && v >= 60 && v <= 460 ? Math.round(v) : 220;
    } catch {
      return 220;
    }
  };
  const [lebarSidebar, setLebarSidebar] = useState(muatLebarSidebar);
  useEffect(() => {
    try { localStorage.setItem("sidebarWidth", String(lebarSidebar)); } catch { /* kuota penuh */ }
  }, [lebarSidebar]);
  const lebarSebelumCiut = useRef(null);
  const toggleCiut = () => setLebarSidebar(w => {
    if (w > LEBAR_ICON) { lebarSebelumCiut.current = w; return 60; }
    const kembali = lebarSebelumCiut.current;
    return kembali && kembali > LEBAR_ICON ? kembali : 220;
  });
  const [toast, setToast] = useState("");
  const [theme, setThemeState] = useState(() => localStorage.getItem("theme") || "system");
  const T = useMemo(() => getTheme(theme), [theme]);
  const isDark = useMemo(() => isDarkTheme(theme), [theme]);

  const setTheme = (v) => {
    setThemeState(v);
    localStorage.setItem("theme", v);
    document.documentElement.setAttribute("data-theme", isDarkTheme(v) ? "dark" : "light");
  };

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", isDark ? "dark" : "light");
  }, [isDark]);

  const { isMobile, isDesktop } = useResponsive();

  // Query privat baru boleh jalan setelah sesi benar-benar terkonfirmasi.
  // cekSesi masih true selama /api/auth/me berjalan, jadi user dari
  // localStorage saja belum cukup: cookie-nya bisa sudah hilang.
  const siap = !!user && !cekSesi;
  const siapAdmin = siap && user?.role === "Admin";
  // Operator Bank Data / Produsen Data hanya boleh mengakses modul Bank Data, jadi jangan
  // mem-polling endpoint arsip dokumen.
  const isBapperida = isOpdBapperidaFrontend(user);
  const isProdusen = user?.role === "Operator Bank Data" || user?.role === "Produsen Data";
  const siapArsip = siap && !isProdusen && isBapperida;

  const { data: serverDocs = [], isLoading: docsLoading, isSuccess: docsReady } = useDocs(siapArsip);
  const { data: logsData } = useLogs(siapAdmin);
  const { data: usersData } = useUsers(siapAdmin);
  const { data: categoriesData } = useCategories(siapArsip);
  const { data: sectorsData } = useSectors(siapArsip);
  const { data: bidangData } = useBidang(siapArsip);

  // Sync server data into local state, preserving local overrides
  useEffect(() => {
    // Hanya merge kalau query benar-benar sukses. Saat initial load, query
    // error, atau query disabled, serverDocs = [] — kalau dipaksa merge,
    // list local dikosongkan padahal dokumennya belum tentu hilang.
    if (!docsReady || !Array.isArray(serverDocs)) return;
    setDocs(prev => {
      const map = new Map(serverDocs.map(d => [d.id, d]));
      // Entri optimistik hasil upload perlu DICOCOKKAN, bukan sekadar
      // dipertahankan. Id-nya dibuat lokal dengan Date.now(), sedangkan server
      // memakai id baris bapperida_dokumen. Url dipakai sebagai kunci
      // pencocokan karena keduanya berasal dari GAS dan nilainya sama.
      //
      // Selain entri optimistik, isi local adalah salinan server. Kalau sebuah
      // id sudah tidak ada di serverDocs, dokumennya sudah dihapus klien lain —
      // salinan lokalnya harus ikut hilang supaya semua klien melihat
      // penghapusan yang sama. Entri optimistik yang belum punya pasangan di
      // server (request upload masih jalan) tetap disimpan supaya UI
      // responsif.
      const urlServer = new Set(serverDocs.map(d => d.url).filter(Boolean));
      const pending = prev.filter(d =>
        d.__optimis && !map.has(d.id) && !(d.url && urlServer.has(d.url))
      );
      return [...pending, ...map.values()];
    });
  }, [serverDocs, docsReady]);

  // Query-nya bisa mati untuk user biasa dan bisa membalas objek { error } kalau
  // sesinya ditolak, jadi hanya array yang dianggap sah (Array.isArray menolak
  // { error } dan menolak undefined saat query mati). JANGAN difilter
  // `length > 0`: list yang di server jadi kosong (semua dihapus klien lain)
  // harus ikut terlihat kosong — bukan membeku dengan salinan lama.
  useEffect(() => { if (Array.isArray(logsData)) setLogs(logsData); }, [logsData]);
  useEffect(() => { if (Array.isArray(usersData)) setUsers(usersData); }, [usersData]);
  useEffect(() => { if (Array.isArray(categoriesData)) setCategories(categoriesData); }, [categoriesData]);
  useEffect(() => { if (Array.isArray(sectorsData)) setSectors(sectorsData); }, [sectorsData]);
  useEffect(() => { if (Array.isArray(bidangData)) setBidangs(bidangData); }, [bidangData]);

  // Cocokkan user di localStorage dengan cookie session yang sebenarnya.
  // Kalau cookie sudah hilang atau kedaluwarsa, localStorage akan
  // menampilkan UI admin sampai request pertama ditolak.
  useEffect(() => {
    let batal = false;
    fetch("/api/auth/me", { credentials: "same-origin" })
      .then(r => r.ok ? r.json() : Promise.reject(new Error(String(r.status))))
      .then(d => {
        if (batal) return;
        // Role ikut diperbarui dari server, jadi perubahan role di database
        // langsung terlihat tanpa perlu logout lalu login.
        setUser(d.user);
        localStorage.setItem("user", JSON.stringify(d.user));
      })
      .catch(() => {
        if (batal) return;
        localStorage.removeItem("user");
        setUser(null);
      })
      .finally(() => { if (!batal) setCekSesi(false); });
    return () => { batal = true; };
  }, []);

  // API mengembalikan 401 saat session habis di tengah pemakaian.
  useEffect(() => {
    const keluar = () => {
      localStorage.removeItem("user");
      queryClient.clear();
      setUser(null);
      setPage("login");
      setViewDoc(null);
      window.location.hash = "#login";
    };
    window.addEventListener("arsip:sesi-berakhir", keluar);
    return () => window.removeEventListener("arsip:sesi-berakhir", keluar);
  }, []);

  const handleLogin = loggedUser => {
    localStorage.setItem("user", JSON.stringify(loggedUser));
    // Cache dibuang sebelum user baru aktif. staleTime 30 detik membuat data
    // sesi sebelumnya masih dianggap segar, jadi tanpa ini reviewer yang login
    // menyusul admin dalam 30 detik akan melihat cache milik admin.
    queryClient.clear();
    setUser(loggedUser);

    // Setiap role yang login langsung diarahkan ke Dashboard adaptif
    const target = "dashboard";
    setPage(target);
    try {
      sessionStorage.setItem("page", target);
      localStorage.setItem("active_page", target);
    } catch (_) { }
    window.location.hash = `#${target}`;
  };

  useEffect(() => {
    const isProdusen = user?.role === "Operator Bank Data" || user?.role === "Produsen Data";
    const allowed = ["dashboard", "dashboard-arsip", "dashboard-satudata", "bankdata", "spm", "spasial", "pokir", "akun", "publik", "dokumentasi-api"];
    if (isProdusen && page && !allowed.includes(page)) {
      setPage("dashboard");
      try {
        sessionStorage.setItem("page", "dashboard");
        localStorage.setItem("active_page", "dashboard");
      } catch (_) { }
      window.location.hash = "#dashboard";
    }
  }, [user, page]);

  const handleLogout = async () => {
    // Server harus ikut melepas cookie; menghapus localStorage saja
    // meninggalkan cookie hidup sampai kedaluwarsa.
    try { await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }); }
    catch (_) { }
    localStorage.removeItem("user");
    sessionStorage.removeItem("page");
    queryClient.clear();
    setUser(null);
    setPage("login");
    setViewDoc(null);
    window.location.hash = "#login";
  };

  const showToast = msg => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  };

  const addLog = (action, doc) => {
    setLogs(l => [{
      id: Date.now(),
      user: user.name,
      action,
      doc: doc.title,
      time: new Date().toLocaleString("id-ID"),
    }, ...l]);
  };

  const goPage = (p, pushState = true, tab = null) => {
    setPage(p);
    setViewDoc(null);
    setPendingDocId(null);
    try {
      sessionStorage.setItem("page", p);
      localStorage.setItem("active_page", p);
    } catch (_) { }
    const chosenTab = tab || localStorage.getItem(`${p}_tab`);
    if (tab) {
      try {
        localStorage.setItem(`${p}_tab`, tab);
      } catch (_) { }
      setCurrentTab(tab);
    } else {
      setCurrentTab(chosenTab || "");
    }
    if (pushState) {
      const savedTab = localStorage.getItem(`${p}_tab`);
      const targetHash = savedTab ? `${p}?tab=${savedTab}` : p;
      history.pushState({ page: p }, "", `#${targetHash}`);
      window.dispatchEvent(new Event("hashchange"));
    }
  };

  const openDoc = (d) => {
    setPage("dokumen");
    setViewDoc(d);
    try {
      sessionStorage.setItem("page", "dokumen");
      localStorage.setItem("active_page", "dokumen");
    } catch (_) { }
    history.pushState({ page: "dokumen", docId: d.id }, "", `#dokumen/${d.id}`);
  };

  // Buka dokumen cukup dengan id — dipakai dari Kertas Kerja (tautan periode).
  // Kalau id belum ada di daftar yang termuat, lewat jalur pendingDocId/hash:
  // effect di bawah akan membukanya begitu docs siap.
  const bukaDokumenId = (id) => {
    const d = docs.find(x => String(x.id) === String(id));
    if (d) { openDoc(d); return; }
    setPage("dokumen");
    setViewDoc(null);
    setPendingDocId(String(id));
    try {
      sessionStorage.setItem("page", "dokumen");
      localStorage.setItem("active_page", "dokumen");
    } catch (_) { }
    history.pushState({ page: "dokumen", docId: id }, "", `#dokumen/${id}`);
  };

  const closeDoc = () => {
    setViewDoc(null);
    history.replaceState({ page: "dokumen" }, "", "#dokumen");
  };

  // browser back/forward
  useEffect(() => {
    const onPop = (e) => {
      const p = e.state?.page || bacaHalamanAwal();
      setPage(p);
      try {
        sessionStorage.setItem("page", p);
        localStorage.setItem("active_page", p);
      } catch (_) { }
      if (e.state?.docId) setPendingDocId(String(e.state.docId));
      else { setViewDoc(null); setPendingDocId(null); }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // sinkronisasi hash manual / perubahan alamat URL
  useEffect(() => {
    const onHash = () => {
      const hash = (window.location.hash || "").replace(/^#\/?/, "").split("?")[0].trim();
      if (hash === "konten-utama") return;
      if (/^dokumen\/\d+/.test(hash)) return;
      if (hash === "login") {
        if (user) {
          goPage("dashboard", false);
          window.location.hash = "#dashboard";
        } else {
          setPage("login");
          setViewDoc(null);
          setPendingDocId(null);
        }
        return;
      }
      if (!hash) {
        setPage(user ? "dashboard" : "publik");
        return;
      }
      setPage(hash);
      setViewDoc(null);
      setPendingDocId(null);
      try {
        localStorage.setItem("active_page", hash);
        sessionStorage.setItem("page", hash);
      } catch (_) { }
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [user]);

  // push initial state on mount (mempertahankan sub-menu dan query params saat refresh)
  useEffect(() => {
    if (publicParams) return;
    const m = window.location.hash.match(/^#dokumen\/(\d+)/);
    if (m) { history.replaceState({ page: "dokumen", docId: m[1] }, "", window.location.hash); return; }
    const p = bacaHalamanAwal();
    setPage(p);
    try {
      localStorage.setItem("active_page", p);
      sessionStorage.setItem("page", p);
    } catch (_) { }

    const curHash = window.location.hash || "";
    const curBase = curHash.replace(/^#\/?/, "").split("?")[0].trim();
    if (curBase === "login" && user) {
      window.location.hash = "#dashboard";
      history.replaceState({ page: "dashboard" }, "", "#dashboard");
    } else if (curBase === p && curHash) {
      // Pertahankan seluruh parameter query dan sub-menu saat refresh
      history.replaceState({ page: p }, "", curHash);
    } else {
      // Pulihkan sub-menu yang tersimpan di localStorage bila ada
      const savedTab = localStorage.getItem(`${p}_tab`);
      const targetHash = savedTab ? `#${p}?tab=${savedTab}` : `#${p}`;
      history.replaceState({ page: p }, "", targetHash);
    }
  }, []);

  useEffect(() => {
    if (page && !publicParams) {
      try {
        localStorage.setItem("active_page", page);
        sessionStorage.setItem("page", page);
      } catch (_) { }
    }
  }, [page, publicParams]);

  // buka dokumen dari hash begitu daftar dokumen sudah dimuat
  useEffect(() => {
    if (!pendingDocId || docs.length === 0) return;
    const d = docs.find(x => String(x.id) === String(pendingDocId));
    if (d) setViewDoc(d);
    setPendingDocId(null);
  }, [pendingDocId, docs]);

  // bersihkan hash #dokumen/ID bila tidak ada dokumen yang terbuka
  useEffect(() => {
    if (!viewDoc && !pendingDocId && /^#dokumen\/\d+/.test(window.location.hash)) {
      history.replaceState({ page }, "", `#${page}`);
    }
  }, [viewDoc, pendingDocId, page]);

  // ── Handlers ──────────────────────────────────────────────────────────────
  // ── Upload dari Kertas Kerja ──────────────────────────────────────────────
  // Unggah dokumen untuk satu periode lewat dialog. Jalurnya sengaja memakai
  // handleUpload yang sama dengan halaman Upload, jadi GAS + Google Drive hanya
  // ada satu implementasi.
  //
  // returnPage sengaja "kertas-kerja": user sudah berada di halaman itu, jadi
  // selesaiUpload hanya memanggil setPage dengan nilai yang sama dan tidak ada
  // perpindahan halaman. Dokumen yang baru diunggah ditautkan ke periodenya di
  // selesaiUpload.
  const handleUnggahPeriode = (form, onProgress, uploadOpts = {}) =>
    handleUpload(form, onProgress, { returnPage: "kertas-kerja", docId: uploadOpts.docId, ...uploadOpts });

  // Dipanggil setelah GAS selesai menyimpan dokumen. Kalau upload dipicu dari
  // Kertas Kerja, tautkan doc_id ke periodenya dan kembali ke halaman asal —
  // jangan lempar user ke daftar dokumen.
  const selesaiUpload = async (docsBaru, pesan, opts = {}) => {
    // __optimis menandai entri yang belum berasal dari /api/docs. Effect sync
    // memakainya untuk membuang entri lokal begitu baris aslinya sudah ada di
    // server; tanpa penanda ini entri itu tidak pernah terbuang dan dokumen
    // tampil dua kali.
    const baru = docsBaru.map(d => ({ ...d, __optimis: true }));
    setDocs(d => baru.concat(d));
    baru.forEach(d => addLog("Upload dokumen", d));
    queryClient.invalidateQueries({ queryKey: ['docs'] });

    if (opts.periodeId != null && !opts.noLink) {
      // Server sudah menautkan dokumen ke periodenya di transaksi INSERT
      // (POST /api/docs menerima kertas_kerja_periode_id). Kalau itu terjadi,
      // tidak ada permintaan kedua yang perlu dilakukan — dan tidak ada
      // requests yang bisa gagal setelah dokumen terlanjur ada di arsip.
      if (opts.tertaut) {
        queryClient.invalidateQueries({ queryKey: ['pks-tree'] });
        queryClient.invalidateQueries({ queryKey: ['pks-ringkasan'] });
        queryClient.invalidateQueries({ queryKey: ['pks-deadline'] });
        showToast("Dokumen terunggah dan terhubung ke periode Kertas Kerja.");
        setPage(opts.returnPage || "dokumen");
        return;
      }

      // Jalur ini hanya dipakai kalau GAS yang mendaftarkan dokumen, sehingga
      // tautannya belum ada sama sekali. id-nya harus digit penuh: parseInt
      // dulu menerima Drive file id "1AbCd..." lalu menghasilkan 1 dan
      // menautkan periode ke dokumen yang tidak ada hubungannya.
      const realId = idDokumenValid(opts.docId);
      if (realId == null) {
        showToast("Dokumen terunggah, tetapi belum terhubung ke periode. Buka Kertas Kerja, lalu pakai tombol Hubungkan pada baris periode tersebut.");
        setPage(opts.returnPage || "dokumen");
        return;
      }
      try {
        // uploaded_by tidak dikirim: server memakai identitas dari session,
        // jadi nama di audit tidak bisa dipalsukan dari sisi klien.
        await api(`/api/kertas-kerja/periode/${opts.periodeId}/tautan`, "POST", {
          doc_id: realId
        });
        queryClient.invalidateQueries({ queryKey: ['pks-tree'] });
        queryClient.invalidateQueries({ queryKey: ['pks-ringkasan'] });
        queryClient.invalidateQueries({ queryKey: ['pks-deadline'] });
        showToast("Dokumen diunggah dan ditautkan ke periode Kertas Kerja.");
      } catch (e) {
        // 409 = periode sudah terhubung ke dokumen lain (server menolak
        // menimpa). Dokumen barunya tetap ada di arsip, hanya tidak jadi
        // bukti periode itu.
        if (e?.status === 409) {
          showToast("Dokumen terunggah, tetapi periode ini sudah terhubung ke dokumen lain.");
        } else {
          showToast("Dokumen terunggah, tetapi belum terhubung ke periode. Buka Kertas Kerja, lalu pakai tombol Hubungkan pada baris periode tersebut.");
        }
      }
    } else {
      if (typeof opts.onUploaded === "function") {
        try { opts.onUploaded(docsBaru); } catch (_) {}
      }
      showToast(pesan);
    }

    setPage(opts.returnPage || "dokumen");
  };

  // Approve, tolak, dan publikasi diperbaiki di sini.
  //
  // Tiga hal yang dulu salah di ketiganya. Toast sukses dikirim sebelum
  // request selesai, sehingga PATCH yang ditolak server tetap dilaporkan
  // berhasil. Error ditelan dengan .catch(() => {}), jadi tidak ada jalan
  // lain untuk user tahu. Dan invalidateQueries dipanggil bersamaan dengan
  // PATCH: refetch bisa mendahului perubahan di server dan mengembalikan
  // status lama, lalu tidak ada yang memanggil ulang.
  const handleApprove = async (doc, note) => {
    // Nilai asal disimpan supaya bisa dikembalikan apa adanya kalau server
    // menolak. Update optimistis tanpa rollback pernah membuat dokumen appear
    // sudah diarsipkan padahal PATCH-nya ditolak.
    const statusAsli = doc.status;
    setDocs(d => d.map(x => x.id === doc.id ? { ...x, status: "Diarsipkan", reviewedBy: user.name } : x));
    setViewDoc(null);
    setPage("dokumen");
    try {
      await api(`/api/docs/${doc.id}/status`, "PATCH", {
        status: "Diarsipkan", note: note || "",
        actor_id: user.nip || "", actor_name: user.name
      });
      addLog("Approve dokumen", doc);
      showToast("Dokumen berhasil disetujui dan diarsipkan.");
    } catch (err) {
      setDocs(d => d.map(x => x.id === doc.id ? { ...x, status: statusAsli } : x));
      showToast(await pesanError(err, "Gagal menyetujui dokumen"));
    } finally {
      queryClient.invalidateQueries({ queryKey: ['docs'] });
      // Status dokumen dipakai statusPeriode() di Kertas Kerja, jadi cache
      // pks harus ikut di-refresh supaya chip status di baris periode tidak
      // basi sampai poll 30 detik berikutnya.
      queryClient.invalidateQueries({ queryKey: ['pks-tree'] });
    }
  };

  const handleReject = async (doc, note) => {
    const statusAsli = doc.status;
    setDocs(d => d.map(x => x.id === doc.id ? { ...x, status: "Ditolak" } : x));
    setViewDoc(null);
    setPage("dokumen");
    try {
      await api(`/api/docs/${doc.id}/status`, "PATCH", {
        status: "Ditolak", note: note || "",
        actor_id: user.nip || "", actor_name: user.name
      });
      addLog("Tolak dokumen", doc);
      showToast("Dokumen ditolak dan dikembalikan ke pengupload.");
    } catch (err) {
      setDocs(d => d.map(x => x.id === doc.id ? { ...x, status: statusAsli } : x));
      showToast(await pesanError(err, "Gagal menolak dokumen"));
    } finally {
      queryClient.invalidateQueries({ queryKey: ['docs'] });
      queryClient.invalidateQueries({ queryKey: ['pks-tree'] });
    }
  };

  const handleDownload = doc => {
    addLog("Unduh dokumen", doc);
    window.open(doc.url, "_blank");
  };

  const handlePreview = doc => {
    addLog("Preview dokumen", doc);
    window.open(doc.url, "_blank");
  };

  const handleTogglePublik = async doc => {
    setDocs(d => d.map(x => x.id === doc.id ? { ...x, publik: !x.publik } : x));
    try {
      // Server yang menentukan nilai akhir. Endpoint ini memakai
      // NOT COALESCE(publik, false), jadi toggle bisa terbalik kalau tampilan
      // lokal sudah basi. Jawaban server yang dipakai, bukan tebakan lokal.
      const res = await api(`/api/docs/${doc.id}/publik`, "PATCH");
      const baru = !!res.publik;
      setDocs(d => d.map(x => x.id === doc.id ? { ...x, publik: baru } : x));
      addLog(baru ? "Publikasikan dokumen" : "Batalkan publikasi dokumen", doc);
      showToast(baru
        ? "Dokumen berhasil dipublikasikan ke portal publik."
        : "Dokumen dihapus dari portal publik.");
    } catch (err) {
      // Kembalikan ke nilai semula: yang dioptimis tadi sudah menebak.
      setDocs(d => d.map(x => x.id === doc.id ? { ...x, publik: !x.publik } : x));
      showToast(await pesanError(err, "Gagal mengubah publikasi"));
    } finally {
      queryClient.invalidateQueries({ queryKey: ['docs'] });
    }
  };

  const handleDelete = async doc => {
    if (!window.confirm(`Hapus dokumen "${doc.title}"?`)) return;
    try {
      const res = await api(`/api/docs/${doc.id}`, "DELETE", { user: user.name });
      // Clean up Drive files (all versions)
      try {
        var GAS_URL = "https://script.google.com/macros/s/AKfycbyjrDE_5NnsTsKSyRvEwLLMJH3lWeGsg7jpM44btardExAFX1Vxvp246pazjQdH4UL5/exec";
        var urls = res.allUrls || [doc.url];
        for (var u of urls) {
          if (!u) continue;
          var xhr = new XMLHttpRequest();
          xhr.open('POST', GAS_URL, true);
          xhr.timeout = 30000;
          xhr.send(JSON.stringify({ action: "deleteFile", fileId: u }));
        }
      } catch (_) { /* Drive cleanup best-effort */ }
      setDocs(d => d.filter(x => x.id !== doc.id));
      queryClient.invalidateQueries({ queryKey: ['docs'] });
      // FK kertas_kerja_periode.doc_id ON DELETE SET NULL: menghapus dokumen
      // melepas tautan periode secara diam-diam di database. Tanpa invalidasi
      // ini, Dashboard dan Kertas Kerja masih menghitung dokumen terhapus
      // sebagai "terisi" sampai poll 30 detik berikutnya.
      queryClient.invalidateQueries({ queryKey: ['pks-tree'] });
      queryClient.invalidateQueries({ queryKey: ['pks-ringkasan'] });
      queryClient.invalidateQueries({ queryKey: ['pks-deadline'] });
      setViewDoc(null);
      setPage("dokumen");
      showToast("Dokumen berhasil dihapus.");
    } catch (err) {
      showToast(await pesanError(err, "Gagal menghapus dokumen"));
    }
  };

  const handleBulkAction = async (action, ids) => {
    const label = { archive: "mengarsipkan", publish: "memublikasikan", delete: "menghapus" }[action];
    if (!window.confirm(`${label.charAt(0).toUpperCase() + label.slice(1)} ${ids.length} dokumen?`)) return;
    try {
      const res = await api("/api/docs/bulk", "POST", { action, ids, user: user.name });
      if (action === "delete") {
        setDocs(d => d.filter(x => !ids.includes(x.id)));
      } else if (action === "archive") {
        setDocs(d => d.map(x => ids.includes(x.id) ? { ...x, status: "Diarsipkan" } : x));
      } else {
        setDocs(d => d.map(x => ids.includes(x.id) ? { ...x, publik: true } : x));
      }
      queryClient.invalidateQueries({ queryKey: ['docs'] });
      if (action === "delete") {
        queryClient.invalidateQueries({ queryKey: ['pks-tree'] });
        queryClient.invalidateQueries({ queryKey: ['pks-ringkasan'] });
        queryClient.invalidateQueries({ queryKey: ['pks-deadline'] });
      }
      showToast(`${res.affected} dokumen berhasil ${label}.`);
    } catch (err) {
      showToast(await pesanError(err, `Gagal ${label} dokumen`));
    }
  };

  const handleEdit = async (doc, updates) => {
    try {
      const res = await api(`/api/docs/${doc.id}`, "PUT", { ...updates, user: user.name });
      if (res.doc) {
        const formatted = {
          ...res.doc,
          title: res.doc.title || res.doc.judul || doc.title,
          type: res.doc.type || res.doc.kategori || doc.type,
          sector: res.doc.sector || res.doc.tipe || doc.sector,
          fileType: res.doc.fileType || res.doc.file_type || doc.fileType,
          nomorDokumen: res.doc.nomorDokumen || res.doc.nomor_dokumen || doc.nomorDokumen || "",
          tanggalDokumen: res.doc.tanggalDokumen || res.doc.tanggal_dokumen || doc.tanggalDokumen || "",
          tags: Array.isArray(res.doc.tags)
            ? res.doc.tags
            : (typeof res.doc.tags === "string" && res.doc.tags
                ? res.doc.tags.split(",").map(t => t.trim()).filter(Boolean)
                : (Array.isArray(doc.tags) ? doc.tags : [])),
          files: Array.isArray(res.doc.files)
            ? res.doc.files
            : (typeof res.doc.files === "string" && res.doc.files.startsWith("[")
                ? (() => { try { return JSON.parse(res.doc.files); } catch (_) { return []; } })()
                : (Array.isArray(doc.files) ? doc.files : [])),
        };
        setDocs(d => d.map(x => x.id === doc.id ? { ...x, ...formatted } : x));
        setViewDoc(prev => (prev && prev.id === doc.id ? { ...prev, ...formatted } : prev));
      }
      queryClient.invalidateQueries({ queryKey: ['docs'] });
      showToast("Dokumen berhasil diperbarui.");
      return true;
    } catch (err) {
      showToast(await pesanError(err, "Gagal memperbarui dokumen"));
      return false;
    }
  };

  const handleUpload = async (form, onProgress, uploadOpts = {}) => {
    var GAS_URL = "https://script.google.com/macros/s/AKfycbyjrDE_5NnsTsKSyRvEwLLMJH3lWeGsg7jpM44btardExAFX1Vxvp246pazjQdH4UL5/exec";
    var DIRECT_THRESHOLD = 30 * 1024 * 1024;
    var CHUNK_SIZE = 5 * 1024 * 1024;

    // ponytail: XHR avoids fetch redirect issue with GAS webapp
    function gasPost(payload) {
      return new Promise(function (resolve, reject) {
        var xhr = new XMLHttpRequest();
        xhr.open('POST', GAS_URL);
        xhr.timeout = 300000;
        xhr.onload = function () {
          try { resolve(JSON.parse(xhr.responseText)); }
          catch (_) { reject(new Error('GAS response bukan JSON: ' + xhr.responseText.substring(0, 100))); }
        };
        xhr.onerror = function () { reject(new Error('Network error ke GAS')); };
        xhr.ontimeout = function () { reject(new Error('Timeout ke GAS')); };
        xhr.send(JSON.stringify(payload));
      });
    }

    // Google Drive URL mode — skip GAS upload, save directly to server
    if (form.fileUrl) {
      onProgress(100);
      try {
        var payload = {
          title: form.title, type: form.type, sector: form.sector, year: form.year,
          uploader: user.name, url: form.fileUrl, ukuran: "—", bidang: form.bidang || "",
          pages: 0, desc: form.desc || "", tags: form.tags || "",
          uploader_id: user.nip || "", nomor_dokumen: form.nomor_dokumen || "",
          tanggal_dokumen: form.tanggal_dokumen || "", fileType: form.fileType || "",
          kertas_kerja_periode_id: uploadOpts.periodeId ?? "",
        };
        var srvRes = await api('/api/docs', 'POST', payload);
        var newDoc = { ...srvRes.doc, tags: payload.tags ? payload.tags.split(",").map(function (t) { return t.trim(); }).filter(Boolean) : [] };
        await selesaiUpload(
          [newDoc],
          "Dokumen berhasil ditambahkan via Google Drive link.",
          {
            ...uploadOpts,
            docId: srvRes?.doc?.id ?? null,
            tertaut: srvRes?.tertaut || null,
            returnPage: uploadOpts.returnPage || "dokumen",
          }
        );
        return true;
      } catch (err) {
        showToast("Gagal menyimpan dokumen: " + (err.message || err));
        return false;
      }
    }

    if (!form.fileObjs || !form.fileObjs.length) {
      showToast("Pilih file terlebih dahulu.");
      return false;
    }

    var groupMode = form.fileObjs.length > 1;
    var folderId = null;
    var folderUrl = null;

    try {
      var totalFiles = form.fileObjs.length;
      var allDocs = [];
      // Id asli dari GAS. allDocs memakai id lokal biar UI responsif, jadi
      // untuk tautan Kertas Kerja harus ambil docId ini, bukan allDocs[].id.
      var idAsli = null;
      var groupFiles = [];

      if (groupMode) {
        var folderRes = await gasPost({ action: "createFolder", folderName: form.title });
        if (folderRes.error || !folderRes.folderId) throw new Error(folderRes.error || "Gagal membuat folder Drive");
        folderId = folderRes.folderId;
        folderUrl = folderRes.folderUrl;
      }

      for (var fi = 0; fi < totalFiles; fi++) {
        var fobj = form.fileObjs[fi];
        var fileTitle = totalFiles > 1 ? form.title + " — " + fobj.name : form.title;
        onProgress(Math.round((fi / totalFiles) * 100));

        var pageCount = 0;
        if (/\.pdf$/i.test(fobj.name)) pageCount = await countPdfPages(fobj);

        var result;
        if (fobj.size <= DIRECT_THRESHOLD) {
          // ── Direct mode (base64, file < 30MB) ─────────────────────────────
          var base64 = await new Promise(function (resolve, reject) {
            var reader = new FileReader();
            reader.onprogress = function (e) { if (e.lengthComputable) onProgress(Math.round(((fi + e.loaded / e.total) / totalFiles) * 100)); };
            reader.onload = function () { resolve(reader.result.split(",")[1]); };
            reader.onerror = function () { reject(new Error('Gagal membaca file')); };
            reader.readAsDataURL(fobj);
          });

          result = await gasPost({
            action: "direct",
            file: base64,
            filename: fobj.name,
            mimeType: fobj.type,
            title: fileTitle,
            type: form.type,
            sector: form.sector,
            year: form.year,
            uploader: user.name,
            bidang: form.bidang || "",
            pages: pageCount,
            desc: form.desc || "",
            tags: form.tags || "",
            uploader_id: user.nip || "",
            nomor_dokumen: form.nomor_dokumen || "",
            tanggal_dokumen: form.tanggal_dokumen || "",
            fileType: form.fileType || "",
            folderId: groupMode ? folderId : undefined,
            group: groupMode,
            // Dibawa sampai ke POST /api/docs di server, supaya dokumen dan
            // tautan ke periodeya tersimpan dalam satu transaksi.
            kertas_kerja_periode_id: uploadOpts.periodeId ?? "",
          });
        } else {
          // ── Resumable mode (chunked, file > 30MB) ─────────────────────────
          var initResult = await gasPost({
            action: "initiate",
            filename: fobj.name,
            mimeType: fobj.type || "application/octet-stream",
            fileSize: fobj.size,
            folderId: groupMode ? folderId : undefined,
          });

          if (!initResult.uploadUrl) throw new Error(initResult.error || "Gagal init resumable session");

          var uploadUrl = initResult.uploadUrl;
          var total = fobj.size;
          var start = 0;
          var driveFileId = null;

          function sliceToBase64(blob) {
            return new Promise(function (resolve, reject) {
              var r = new FileReader();
              r.onload = function () { resolve(r.result.split(",")[1]); };
              r.onerror = function () { reject(new Error('Gagal membaca chunk')); };
              r.readAsDataURL(blob);
            });
          }

          // ponytail: chunks uploaded THROUGH GAS (UrlFetchApp) — direct browser
          // PUT to googleapis.com fails CORS on the final chunk (no ACAO header)
          while (start < total) {
            var end = Math.min(start + CHUNK_SIZE, total);
            var chunkB64 = await sliceToBase64(fobj.slice(start, end));

            // ponytail: GAS echo-token occasionally expires mid-upload and the
            // 302 redirect falls through to doGet() (plain text, not JSON). A
            // resumable session is idempotent for overlapping ranges, so a
            // bound retry is safe.
            var chunkResult = null;
            for (var attempt = 0; attempt < 3 && !chunkResult; attempt++) {
              try {
                chunkResult = await gasPost({
                  action: "chunk",
                  uploadUrl: uploadUrl,
                  chunkBase64: chunkB64,
                  start: start,
                  end: end,
                  totalSize: total,
                  filename: fobj.name,
                  mimeType: fobj.type || "application/octet-stream",
                });
              } catch (_) {
                if (attempt === 2) throw _;
              }
            }

            if (chunkResult.status === 200 || chunkResult.status === 201) {
              driveFileId = chunkResult.fileId;
              break;
            } else if (chunkResult.status !== 308) {
              throw new Error(chunkResult.error || ("Chunk gagal: HTTP " + chunkResult.status));
            }

            onProgress(Math.round((end / total) * 80));
            start = end;
          }

          if (!driveFileId) throw new Error("Gagal mendapatkan file ID dari Drive");

          result = await gasPost({
            action: "finalize",
            fileId: driveFileId,
            title: fileTitle,
            type: form.type,
            sector: form.sector,
            year: form.year,
            uploader: user.name,
            bidang: form.bidang || "",
            pages: pageCount,
            desc: form.desc || "",
            tags: form.tags || "",
            uploader_id: user.nip || "",
            nomor_dokumen: form.nomor_dokumen || "",
            tanggal_dokumen: form.tanggal_dokumen || "",
            fileType: form.fileType || "",
            group: groupMode,
            // Dibawa sampai ke POST /api/docs di server, supaya dokumen dan
            // tautan ke periodeya tersimpan dalam satu transaksi.
            kertas_kerja_periode_id: uploadOpts.periodeId ?? "",
          });
        }

        if (result.error) throw new Error(result.error);

        if (groupMode) {
          groupFiles.push({ name: fobj.name, url: result.fileUrl, size: fobj.size });
          continue;
        }

        // Jika GAS tidak mengembalikan docId (karena GAS hanya menyimpan ke Drive),
        // daftarkan dokumen ke backend database PostgreSQL (/api/docs) agar tersimpan
        // secara permanen dan id-nya bisa ditautkan ke Kertas Kerja.
        //
        // Id periodenya ikut dikirim supaya server menautkannya dalam transaksi
        // yang sama dengan INSERT. Kalau tidak, dokumennya tetap ada di arsip
        // sementara periodenya kosong, dan tidak ada yang bisa mencarinya lagi.
        var idPeriode = uploadOpts.periodeId ?? null;
        // Balasan server: null berarti tautan belum ada dan harus dibuat di
        // bawah. Hanya mungkin terjadi kalau GAS yang mendaftarkan dokumen.
        var tertautServer = null;
        if (!result.docId) {
          try {
            var srvRes = await api('/api/docs', 'POST', {
              title: fileTitle,
              type: form.type,
              sector: form.sector,
              year: form.year,
              uploader: user.name,
              url: result.fileUrl || '',
              ukuran: result.size || formatBytes(fobj.size),
              bidang: form.bidang || '',
              pages: pageCount,
              desc: form.desc || '',
              tags: form.tags || '',
              uploader_id: user.nip || '',
              nomor_dokumen: form.nomor_dokumen || '',
              tanggal_dokumen: form.tanggal_dokumen || '',
              fileType: form.fileType || '',
              kertas_kerja_periode_id: idPeriode,
            });
            if (srvRes && srvRes.doc && srvRes.doc.id) {
              result.docId = srvRes.doc.id;
              tertautServer = srvRes.tertaut || null;
            }
          } catch (e) {
            console.error('Gagal mendaftarkan dokumen ke database server:', e);
          }
        }

        // Sengaja bukan Number(result.docId): GAS juga pernah mengembalikan
        // Drive file id, dan Number("1AbCd...") menghasilkan NaN yang
        // diteruskan sebagai tautan. idDokumenValid menolak apa pun yang
        // bukan digit penuh.
        var idAsli = idDokumenValid(result.docId);
        if (result.docId && idAsli == null) {
          console.warn('docId dari GAS tidak dipakai untuk tautan Kertas Kerja:', result.docId);
        }

        allDocs.push({
          id: result.docId ? Number(result.docId) : Date.now() + fi,
          title: fileTitle,
          type: form.type,
          sector: form.sector,
          year: form.year,
          status: "Menunggu Review",
          uploader: user.name,
          reviewedBy: "—",
          size: result.size || "—",
          pages: pageCount,
          uploadDate: new Date().toLocaleDateString("id-ID"),
          desc: form.desc || "—",
          tags: form.tags ? form.tags.split(",").map(function (t) { return t.trim(); }).filter(Boolean) : [],
          url: result.fileUrl || "",
          publik: false,
          bidang: form.bidang || "",
        });

        // Auto-index PDF content in background (non-blocking)
        if (/\.pdf$/i.test(fobj.name) && result.docId) {
          (async function () {
            try {
              var extracted = await extractPdfText(fobj);
              if (extracted.pages.length > 0) {
                await fetch("/api/docs/" + result.docId + "/content", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ version_no: 1, pages: extracted.pages, status: extracted.status }),
                });
              }
            } catch (_) { /* index silently */ }
          })();
        }
      }

      if (groupMode) {
        var reg = await gasPost({
          action: "registerFolder",
          title: form.title,
          type: form.type,
          sector: form.sector,
          year: form.year,
          uploader: user.name,
          bidang: form.bidang || "",
          folderUrl: folderUrl,
          files: groupFiles,
          desc: form.desc || "",
          tags: form.tags || "",
          uploader_id: user.nip || "",
          nomor_dokumen: form.nomor_dokumen || "",
          tanggal_dokumen: form.tanggal_dokumen || "",
          fileType: form.fileType || "",
        });
        if (reg.error) throw new Error(reg.error);

        if (!reg.docId) {
          try {
            var srvResFolder = await api('/api/docs', 'POST', {
              title: form.title,
              type: form.type,
              sector: form.sector,
              year: form.year,
              uploader: user.name,
              url: reg.url || folderUrl || '',
              ukuran: reg.ukuran || '—',
              bidang: form.bidang || '',
              files: groupFiles,
              pages: 0,
              desc: form.desc || '',
              tags: form.tags || '',
              uploader_id: user.nip || '',
              nomor_dokumen: form.nomor_dokumen || '',
              tanggal_dokumen: form.tanggal_dokumen || '',
              fileType: form.fileType || '',
            });
            if (srvResFolder && srvResFolder.doc && srvResFolder.doc.id) {
              reg.docId = srvResFolder.doc.id;
            }
          } catch (e) {
            console.error('Gagal mendaftarkan folder ke database server:', e);
          }
        }

        var folderDoc = {
          // Sama seperti file tunggal: pakai id baris server kalau GAS
          // melaporkannya, supaya tidak terhitung sebagai dokumen kedua.
          id: reg.docId ? Number(reg.docId) : Date.now(),
          title: form.title,
          type: form.type,
          sector: form.sector,
          year: form.year,
          status: "Menunggu Review",
          uploader: user.name,
          reviewedBy: "—",
          size: reg.ukuran || "—",
          pages: 0,
          uploadDate: new Date().toLocaleDateString("id-ID"),
          desc: form.desc || "—",
          tags: form.tags ? form.tags.split(",").map(function (t) { return t.trim(); }).filter(Boolean) : [],
          url: reg.url || folderUrl,
          publik: false,
          bidang: form.bidang || "",
          files: groupFiles,
        };
        // Folder multi-file memakai id lokal, bukan id baris bapperida_dokumen,
        // jadi tidak bisa ditautkan otomatis ke satu periode.
        await selesaiUpload(
          [folderDoc],
          "Folder " + form.title + " (" + groupFiles.length + " file) berhasil diunggah dan dikirim untuk review.",
          { ...uploadOpts, noLink: true, returnPage: uploadOpts.returnPage || "dokumen" }
        );
        return true;
      }

      if (allDocs.length > 0) {
        await selesaiUpload(
          allDocs,
          allDocs.length + " dokumen berhasil diunggah dan dikirim untuk review.",
          { ...uploadOpts, docId: idAsli, tertaut: tertautServer, returnPage: uploadOpts.returnPage || "dokumen" }
        );
      }
      return true;
    } catch (err) {
      showToast("Gagal mengunggah: " + err.message);
      return false;
    }
  };

  // ── Halaman publik tautan berbagi (tanpa login): #/publik?token=… atau ?verify=… ──
  if (publicParams) {
    return (
      <ThemeContext.Provider value={{ T, isDark, theme, setTheme }}>
        <PublicShare token={publicParams.token} verify={publicParams.verify} />
      </ThemeContext.Provider>
    );
  }

  // ── Not logged in (Pengunjung Publik vs Login Petugas) ──────────────────────
  if (!user) {
    if (cekSesi) {
      return (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", fontFamily: "sans-serif", background: "#f8fafc" }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
            <div style={{ width: 36, height: 36, border: "3px solid #E2E8F0", borderTopColor: "#2563EB", borderRadius: "50%", animation: "adSpin .8s linear infinite" }} />
            <style>{`@keyframes adSpin { to { transform: rotate(360deg); } }`}</style>
          </div>
        </div>
      );
    }
    const h = (window.location.hash || "").replace(/^#\/?/, "").toLowerCase().split("?")[0].trim();
    const isLogin = page === "login" || h === "login" || h.startsWith("login");

    // Jika pengunjung secara eksplisit meminta halaman login petugas:
    if (isLogin) {
      return (
        <ThemeContext.Provider value={{ T, isDark, theme, setTheme }}>
          <LoginPage
            onLogin={handleLogin}
            onBackToPublic={() => {
              setPage("publik");
              window.location.hash = "#publik";
            }}
          />
        </ThemeContext.Provider>
      );
    }

    // DEFAULT UTAMA: Siapapun yang mengakses domain (arsipdigital.mindcloud.my.id, root /, #, #publik, #portal)
    // langsung disajikan PORTAL PUBLIK LENGKAP Satu Data Sumba Barat!
    return (
      <ThemeContext.Provider value={{ T, isDark, theme, setTheme }}>
        <PortalPublikLengkap
          onLoginClick={() => {
            setPage("login");
            window.location.hash = "#login";
          }}
        />
      </ThemeContext.Provider>
    );
  }

  // ── Khusus Halaman Portal Publik saat Login (Mode Penuh / Standalone) ──────
  if (page === "publik") {
    return (
      <ThemeContext.Provider value={{ T, isDark, theme, setTheme }}>
        <div style={{ display: "flex", flexDirection: "column", width: "100%", minHeight: "100dvh", background: T.bg }}>
          <div style={{ flex: 1, width: "100%", display: "flex", flexDirection: "column" }}>
            <PortalPublikLengkap
              user={user}
              onLoginClick={() => goPage("dashboard")}
            />
          </div>
        </div>
      </ThemeContext.Provider>
    );
  }

  // ── Pending notifications count ────────────────────────────────────────────
  const pendingCount = docs.filter(d => d.status !== "Diarsipkan" && d.status !== "Ditolak").length;

  // ── Active doc from live docs array ───────────────────────────────────────
  const liveDoc = viewDoc ? docs.find(d => d.id === viewDoc.id) || viewDoc : null;

  return (
    <ThemeContext.Provider value={{ T, isDark, theme, setTheme }}>
      <a href="#konten-utama" className="skip-link">Lewati ke konten utama</a>
      <div style={{ display: "flex", width: "100%", minHeight: "100dvh", fontFamily: T.font, background: T.bg }}>
        {!isMobile && (
          <Sidebar
            active={viewDoc ? "dokumen" : page}
            activeTab={currentTab}
            onNav={(p, tab) => { goPage(p, true, tab); }}
            user={user}
            onLogout={handleLogout}
            onCiutkan={toggleCiut}
            lebar={lebarSidebar}
            onLebar={setLebarSidebar}
            logs={logs}
          />
        )}

        <div id="konten-utama" tabIndex={-1} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", paddingBottom: isMobile ? 64 : 0, outline: "none" }}>
          {/* Topbar */}
          <div style={{
            background: T.card, borderBottom: `1px solid ${T.border}`,
            padding: isMobile ? "10px 14px" : "11px 24px",
            display: "flex", alignItems: "center", justifyContent: "space-between",
            position: "sticky", top: 0, zIndex: 100, minHeight: 48,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {isMobile && (
                <div style={{ fontSize: 15, fontWeight: 700, color: T.text }}>
                  {page === "dashboard" && (isBapperida ? "Dashboard Arsip Digital" : "Dashboard Satu Data")}
                  {page === "dashboard-arsip" && "Dashboard Arsip Digital"}
                  {page === "dashboard-satudata" && "Dashboard Satu Data"}
                  {page === "dokumen" && !viewDoc && "Dokumen"}
                  {page === "dokumen" && viewDoc && "Detail Dokumen"}
                  {page === "upload" && "Upload Dokumen"}
                  {page === "pencarian" && "Pencarian"}
                  {page === "publik" && "Portal Publik"}
                  {page === "pengguna" && "Pengguna"}
                  {page === "kategori-dokumen" && "Jenis Dokumen"}
                  {page === "sektor" && "Sektor"}
                  {page === "audit" && "Audit Trail"}
                  {page === "panduan" && "Panduan Pengguna"}
                  {page === "bankdata" && "Bank Data"}
                  {page === "kertas-kerja" && "Kertas Kerja"}
                  {page === "progres-perencanaan" && "Progres Perencanaan"}
                  {page === "agenda-surat" && "Agenda Surat"}
                  {page === "register-sppd" && "Register SPPD"}
                  {page === "screening" && "Screening RKA"}
                  {page === "standar-harga" && "Standar Harga"}
                  {page === "spm" && "Standar Pelayanan Minimal (SPM)"}
                  {page === "master-satudata" && "Master Satu Data"}
                  {page === "kelola-konten" && "Kelola Konten"}
                  {page === "monitoring" && "Monitoring Sistem"}
                  {page === "kelola-role" && "Kelola Role & Hak Akses"}
                  {page === "akun" && "Akun Saya"}
                  {page === "pengaturan-website" && "Pengaturan Website"}
                  {page === "dokumentasi-api" && "Dokumentasi API (SDPDN)"}
                  {page === "spasial" && "Dasbor Satu Data Spasial"}
                  {page === "pokir" && "Manajemen POKIR DPRD"}
                </div>
              )}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: isMobile ? 8 : 14 }}>
              {pendingCount > 0 && user.role !== "Operator Bank Data" && user.role !== "Produsen Data" && (
                <div style={{ position: "relative", cursor: "pointer" }} onClick={() => goPage("dokumen")} title="Dokumen perlu review">
                  <Icon name="layers" size={isMobile ? 17 : 18} style={{ color: "#f59e0b" }} />
                  <span style={{ position: "absolute", top: -5, right: -5, width: 16, height: 16, background: "#f59e0b", borderRadius: 50, fontSize: 9, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700 }}>
                    {pendingCount}
                  </span>
                </div>
              )}
              <NotificationDropdown userId={user?.nip} onBukaKertasKerja={() => setPage("kertas-kerja")} />
              {!isMobile && (
                <>
                  <div style={{ fontSize: 13, color: T.textSecondary }}>
                    Halo, <b>{(user?.nama || user?.name || "User").split(" ")[0]}</b>
                  </div>
                  <Badge label={user?.role || "Staf"} colors={ROLE_COLOR[user?.role] || ROLE_COLOR.Staf} />
                </>
              )}
              {isMobile && <ProfileMenu user={user} onLogout={handleLogout} onBukaAkun={() => setPage("akun")} />}
            </div>
          </div>

          {/* Main — JANGAN overflowY:auto di sini: kolom ini tidak pernah
              dibatasi tinggi (root hanya minHeight:100dvh), jadi area konten
              tumbuh setinggi isinya dan yang menggulir adalah window.
              overflowY:auto hanya membuat scrollport MATI yang menangkap
              position:sticky anak (mis. kartu DetailSub di ScreeningRKA)
              sehingga sticky tidak pernah aktif — biarkan window yang scroll. */}
          <div style={{ flex: 1, padding: isMobile ? "10px 14px 14px" : "14px 24px 24px" }}>
            <ErrorBoundary key={page + (viewDoc ? String(viewDoc.id) : '')}>
            {(![
              "dokumen", "upload", "pencarian", "publik", "panduan",
              "bankdata", "kertas-kerja", "screening", "standar-harga", "pengguna",
              "kategori-dokumen", "sektor", "audit", "spm", "master-satudata",
              "kelola-konten", "monitoring", "kelola-role", "akun", "pengaturan-website",
              "dokumentasi-api", "spasial", "pokir", "agenda-surat", "register-sppd", "progres-perencanaan"
            ].includes(page) || page === "dashboard" || page === "dashboard-arsip" || page === "dashboard-satudata") && !viewDoc && (
                <Dashboard user={user} docs={docs} onNav={goPage} onView={openDoc} sectors={sectors} categories={categories} activePage={page} />
              )}
            {/* Proteksi Akses: Modul Perencanaan & Dokumen Khusus Internal BAPPERIDA */}
            {!isBapperida && ["dokumen", "upload", "kertas-kerja", "screening", "standar-harga", "progres-perencanaan", "agenda-surat", "register-sppd"].includes(page) && (
              <div style={{ padding: "40px 24px", maxWidth: 640, margin: "40px auto", textAlign: "center", background: T.card, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: T.shadowMd }}>
                <div style={{ width: 48, height: 48, borderRadius: 24, background: "rgba(239, 68, 68, 0.15)", color: "#ef4444", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px auto" }}>
                  <Icon name="shield" size={24} />
                </div>
                <h3 style={{ fontSize: 18, fontWeight: 700, margin: "0 0 8px 0", color: T.text }}>Akses Terbatas: Internal BAPPERIDA</h3>
                <p style={{ fontSize: 13, color: T.textMuted, lineHeight: 1.6, margin: "0 0 20px 0" }}>
                  Modul Dokumen Perencanaan, Telaah RKA, dan Kertas Kerja hanya diperuntukkan bagi internal BAPPERIDA Kabupaten Sumba Barat.
                  Sebagai perwakilan <strong>{user?.opd_nama || "OPD"}</strong>, Anda dapat mengakses data sektoral dan indikator kinerja pada modul Bank Data.
                </p>
                <button
                  onClick={() => goPage("bankdata")}
                  style={{ padding: "10px 20px", borderRadius: 8, fontSize: 13, fontWeight: 700, background: T.primary, color: "#fff", border: "none", cursor: "pointer" }}
                >
                  Buka Modul Bank Data
                </button>
              </div>
            )}
            {page === "dokumentasi-api" && (
              <DokumentasiApiPage user={user} />
            )}
            {page === "spasial" && (
              <SpasialDashboardPage user={user} showToast={showToast} />
            )}
            {page === "pokir" && (
              <PokirPage user={user} showToast={showToast} />
            )}
            {isBapperida && page === "dokumen" && !viewDoc && (
              <DocList docs={docs} onView={openDoc} onNav={goPage} user={user} categories={categories} sectors={sectors} bidangs={bidangs} loading={docsLoading} onBulkAction={handleBulkAction} />
            )}
            {page === "dokumen" && viewDoc && (
              <DocDetail
                doc={liveDoc}
                onBack={closeDoc}
                onApprove={handleApprove}
                onReject={handleReject}
                onDownload={handleDownload}
                onPreview={handlePreview}
                onTogglePublik={handleTogglePublik}
                onDelete={handleDelete}
                onEdit={handleEdit}
                user={user}
                categories={categories}
                sectors={sectors}
                bidangs={bidangs}
                docs={docs}
                showToast={showToast}
              />
            )}
            {page === "upload" && (
              <UploadForm
                onSubmit={(form, onProgress) => handleUpload(form, onProgress, { returnPage: "dokumen" })}
                user={user} categories={categories} sectors={sectors} bidangs={bidangs}
              />
            )}
            {page === "pencarian" && (
              <Pencarian docs={docs} onView={openDoc} />
            )}
            {page === "publik" && (
              <PortalPublikLengkap user={user} onLoginClick={() => goPage("dashboard")} />
            )}
            {page === "panduan" && (
              <PanduanPengguna user={user} />
            )}
            {page === "bankdata" && (
              <BankDataPage user={user} showToast={showToast} initialTab={currentTab || undefined} />
            )}
            {page === "kertas-kerja" && (
              <KertasKerja
                user={user}
                showToast={showToast}
                categories={categories}
                sectors={sectors}
                bidangs={bidangs}
                onUnggahPeriode={handleUnggahPeriode}
                onBukaDokumen={bukaDokumenId}
                initialTab={currentTab || undefined}
              />
            )}
            {page === "agenda-surat" && (
              <AgendaSuratPage user={user} showToast={showToast} />
            )}
            {page === "register-sppd" && (
              <AgendaSppdPage user={user} showToast={showToast} />
            )}
            {page === "progres-perencanaan" && (
              <PerencanaanProgresPage
                user={user}
                users={users}
                bidangs={bidangs}
                categories={categories}
                sectors={sectors}
                showToast={showToast}
                onUnggahDokumen={(payload, onProgress, uploadOpts = {}) =>
                  handleUpload(payload, onProgress, { returnPage: "progres-perencanaan", noLink: true, ...uploadOpts })
                }
              />
            )}
            {page === "screening" && (
              <ScreeningRKA user={user} showToast={showToast} />
            )}
            {page === "standar-harga" && user.role === "Admin" && (
              <SbuSshAdmin showToast={showToast} />
            )}
            {page === "pengguna" && user.role === "Admin" && (
              <ManajemenPengguna users={users} onReload={() => queryClient.invalidateQueries({ queryKey: ['users'] })} showToast={showToast} />
            )}
            {page === "kategori-dokumen" && user.role === "Admin" && (
              <ManajemenKategoriDokumen categories={categories} onReload={() => queryClient.invalidateQueries({ queryKey: ['categories'] })} showToast={showToast} />
            )}
            {page === "sektor" && user.role === "Admin" && (
              <ManajemenSektor sectors={sectors} onReload={() => queryClient.invalidateQueries({ queryKey: ['sectors'] })} showToast={showToast} />
            )}
            {page === "audit" && user.role === "Admin" && (
              <AuditTrail logs={logs} />
            )}
            {page === "spm" && (
              <SpmPage user={user} showToast={showToast} initialTab={currentTab || undefined} />
            )}
            {page === "master-satudata" && user.role === "Admin" && (
              <MasterSatuData user={user} showToast={showToast} initialTab={currentTab || undefined} />
            )}
            {page === "kelola-konten" && user.role === "Admin" && (
              <KelolaKonten showToast={showToast} initialTab={currentTab || undefined} />
            )}
            {page === "monitoring" && user.role === "Admin" && (
              <MonitoringPage showToast={showToast} initialTab={currentTab || undefined} />
            )}
            {page === "kelola-role" && user.role === "Admin" && (
              <KelolaRolePage showToast={showToast} />
            )}
            {page === "akun" && (
              <AkunPage user={user} onUpdateUser={u => setUser(u)} />
            )}
            {page === "pengaturan-website" && user.role === "Admin" && (
              <PengaturanWebsitePage />
            )}
            </ErrorBoundary>
          </div>

          {/* FAB: + hanya di halaman Dokumen & Pencarian */}
          {!viewDoc && isBapperida && (page === "dokumen" || page === "pencarian") && (
            <button
              onClick={() => goPage("upload")}
              style={{
                position: "fixed",
                bottom: isMobile ? 80 : 24,
                right: 24,
                width: 56,
                height: 56,
                borderRadius: 28,
                background: T.primary,
                color: "#fff",
                border: "none",
                boxShadow: "0 4px 14px rgba(37,99,235,0.4)",
                fontSize: 28,
                cursor: "pointer",
                zIndex: 1100,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                transition: "transform 0.15s",
              }}
              onMouseEnter={e => e.currentTarget.style.transform = "scale(1.1)"}
              onMouseLeave={e => e.currentTarget.style.transform = "scale(1)"}
            >+</button>
          )}

          {/* Bottom Nav */}
          {isMobile && (
            <BottomNav active={viewDoc ? "dokumen" : page} onNav={goPage} user={user} />
          )}
        </div>

        <Toast msg={toast} onClose={() => setToast("")} />
      </div>
    </ThemeContext.Provider>
  );
}
