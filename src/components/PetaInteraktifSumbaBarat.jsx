import { useState, useEffect, useMemo, useRef, useContext } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { ThemeContext } from "../App.jsx";
import { resolveKecamatanKode } from "./SumbaBaratMap.jsx";

// Posisi label optimal [lat, lng] untuk 6 Kecamatan di Kab. Sumba Barat (selaras dengan SumbaBaratMap.jsx)
export const LABEL_ANCHORS = {
  "53.12.04": [-9.455, 119.418], // Tana Righu
  "53.12.10": [-9.56, 119.435],  // Loli
  "53.12.15": [-9.633, 119.452], // Kota Waikabubak
  "53.12.18": [-9.705, 119.235], // Laboya Barat
  "53.12.12": [-9.708, 119.358], // Lamboya
  "53.12.11": [-9.705, 119.462], // Wanokaka
};

export const KATEGORI_TITIK = {
  infrastruktur_pupr: { label: "Infrastruktur PUPR", color: "#D97706" },
  stunting_dinkes: { label: "Stunting / Dinkes", color: "#DC2626" },
  kemiskinan_p3ke: { label: "Kemiskinan P3KE", color: "#7C3AED" },
  fasilitas_umum: { label: "Fasilitas Umum", color: "#2563EB" },
  ekonomi_sda: { label: "Ekonomi & SDA", color: "#059669" },
  lainnya: { label: "Lainnya", color: "#475569" },
};

// Kategori khusus internal (terpisah dari KATEGORI_TITIK agar tidak bocor ke Portal Publik)
export const POKIR_TITIK_META = {
  label: "Usulan POKIR DPRD",
  color: "#9333EA",
};

const STATUS_POKIR_LABEL = {
  usulan_masuk: "Usulan Masuk",
  telaah_bapperida: "Telaah Bapperida",
  verifikasi_opd: "Verifikasi OPD",
  diakomodir_rkpd: "Diakomodir RKPD",
  ditunda: "Ditunda",
  ditolak: "Ditolak",
};

const KESELARASAN_POKIR_META = {
  selaras_tinggi: { label: "Selaras Tinggi", bg: "#DCFCE7", color: "#166534" },
  selaras_sedang: { label: "Selaras Sedang", bg: "#FEF3C7", color: "#92400E" },
  belum_selaras: { label: "Belum Selaras", bg: "#F1F5F9", color: "#475569" },
};

function getKategoriMeta(kategori) {
  if (kategori === "pokir_dprd") return POKIR_TITIK_META;
  return KATEGORI_TITIK[kategori] || KATEGORI_TITIK.lainnya;
}

function formatRupiah(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return "Rp 0";
  return `Rp ${Math.round(n).toLocaleString("id-ID")}`;
}

const CHOROPLETH_RAMP = ["#fef3c7", "#fdba74", "#ea580c", "#9a3412"];
const NO_DATA_COLOR = "#f1f5f9";
const DEFAULT_CENTER = [-9.6, 119.37];
const DEFAULT_ZOOM = 11;
const TILE_ERROR_THRESHOLD = 3;

const BASEMAP_CONFIG = {
  osm: {
    label: "OSM",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap",
    maxZoom: 19,
  },
  satelit: {
    label: "Satelit",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution: "&copy; Esri",
    maxZoom: 18,
  },
  offline: {
    label: "Offline",
    url: null,
    attribution: "",
    maxZoom: 18,
  },
};

const geoCache = new Map();

function escapeHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatNum(val, digits = 1) {
  const n = Number(val);
  if (!Number.isFinite(n)) return "-";
  return n.toLocaleString("id-ID", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

function getChoroplethColor(value, mode, minVal, maxVal) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return NO_DATA_COLOR;
  }
  const n = Number(value);
  if (mode === "komposit") {
    if (n >= 75) return CHOROPLETH_RAMP[3];
    if (n >= 50) return CHOROPLETH_RAMP[2];
    if (n >= 25) return CHOROPLETH_RAMP[1];
    return CHOROPLETH_RAMP[0];
  }
  const span = maxVal - minVal;
  const ratio = span <= 0 ? 0.5 : (n - minVal) / span;
  if (ratio >= 0.75) return CHOROPLETH_RAMP[3];
  if (ratio >= 0.5) return CHOROPLETH_RAMP[2];
  if (ratio >= 0.25) return CHOROPLETH_RAMP[1];
  return CHOROPLETH_RAMP[0];
}

export default function PetaInteraktifSumbaBarat({
  levelWilayah = "kecamatan",
  basemap = "osm",
  onBasemapChange,
  wilayahData = [],
  titikList = [],
  selectedKode = null,
  onSelectWilayah,
  onSelectTitik,
  pickMode = false,
  onPickCoordinate,
  mode = "komposit",
  satuan = "",
  height = 520,
  readOnly = false,
}) {
  const { T, isDark } = useContext(ThemeContext);

  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const tileLayerRef = useRef(null);
  const geoLayerRef = useRef(null);
  const labelLayerRef = useRef(null);
  const markerLayerRef = useRef(null);
  const pickMarkerRef = useRef(null);
  const tileErrorCountRef = useRef(0);
  const fittedLevelRef = useRef(null);

  // Refs untuk callback terbaru agar event Leaflet tidak perlu re-init peta
  const pickModeRef = useRef(pickMode && !readOnly);
  const onPickCoordinateRef = useRef(onPickCoordinate);
  const onSelectWilayahRef = useRef(onSelectWilayah);
  const onSelectTitikRef = useRef(onSelectTitik);
  const onBasemapChangeRef = useRef(onBasemapChange);

  useEffect(() => {
    pickModeRef.current = Boolean(pickMode && !readOnly);
  }, [pickMode, readOnly]);
  useEffect(() => {
    onPickCoordinateRef.current = onPickCoordinate;
  }, [onPickCoordinate]);
  useEffect(() => {
    onSelectWilayahRef.current = onSelectWilayah;
  }, [onSelectWilayah]);
  useEffect(() => {
    onSelectTitikRef.current = onSelectTitik;
  }, [onSelectTitik]);
  useEffect(() => {
    onBasemapChangeRef.current = onBasemapChange;
  }, [onBasemapChange]);

  const initialBasemap =
    basemap !== "offline" && typeof navigator !== "undefined" && navigator.onLine === false
      ? "offline"
      : basemap;

  const [activeBasemap, setActiveBasemap] = useState(initialBasemap);
  const [autoOffline, setAutoOffline] = useState(
    basemap !== "offline" && initialBasemap === "offline"
  );
  const [geoData, setGeoData] = useState(null);
  const [geoNotice, setGeoNotice] = useState(null);
  const [geoError, setGeoError] = useState(null);

  // Sinkronkan prop basemap
  useEffect(() => {
    if (basemap !== "offline" && typeof navigator !== "undefined" && navigator.onLine === false) {
      setActiveBasemap("offline");
      setAutoOffline(true);
      return;
    }
    setActiveBasemap(basemap);
    if (basemap !== "offline") setAutoOffline(false);
  }, [basemap]);

  // Dengarkan event browser offline saat memakai basemap daring
  useEffect(() => {
    const handleOffline = () => {
      setActiveBasemap((prev) => {
        if (prev !== "offline") {
          setAutoOffline(true);
          onBasemapChangeRef.current?.("offline");
        }
        return "offline";
      });
    };
    window.addEventListener("offline", handleOffline);
    return () => window.removeEventListener("offline", handleOffline);
  }, []);

  // Muat GeoJSON sesuai levelWilayah (kecamatan / desa) dengan fallback aman
  useEffect(() => {
    let cancelled = false;
    const targetUrl =
      levelWilayah === "desa" ? "/geojson/5312-desa.min.geojson" : "/geojson/5312.min.geojson";

    async function loadGeo() {
      setGeoError(null);
      setGeoNotice(null);

      if (geoCache.has(targetUrl)) {
        if (!cancelled) setGeoData(geoCache.get(targetUrl));
        return;
      }

      try {
        const res = await fetch(targetUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        geoCache.set(targetUrl, data);
        if (!cancelled) setGeoData(data);
      } catch (err) {
        if (levelWilayah === "desa") {
          // Graceful fallback ke batas kecamatan jika file desa belum tersedia
          try {
            const fallbackUrl = "/geojson/5312.min.geojson";
            let fallbackData = geoCache.get(fallbackUrl);
            if (!fallbackData) {
              const resFb = await fetch(fallbackUrl);
              if (!resFb.ok) throw new Error(`HTTP ${resFb.status}`);
              fallbackData = await resFb.json();
              geoCache.set(fallbackUrl, fallbackData);
            }
            if (!cancelled) {
              setGeoData(fallbackData);
              setGeoNotice("Layer batas Desa/Kelurahan belum tersedia — menampilkan batas Kecamatan.");
            }
            return;
          } catch (fbErr) {
            if (!cancelled) setGeoError(fbErr.message || "Gagal memuat data GeoJSON wilayah.");
            return;
          }
        }
        if (!cancelled) setGeoError(err.message || "Gagal memuat data GeoJSON wilayah.");
      }
    }

    loadGeo();
    return () => {
      cancelled = true;
    };
  }, [levelWilayah]);

  // Normalisasi data wilayah per kode Kemendagri
  const wilayahByKode = useMemo(() => {
    const map = {};
    (wilayahData || []).forEach((item) => {
      const rawKode = item.wilayah_kode ?? item.kode;
      const rawNama = item.nama_wilayah ?? item.nama;
      const kode =
        levelWilayah === "desa"
          ? String(rawKode || "").trim()
          : resolveKecamatanKode(rawKode, rawNama);
      if (!kode) return;
      map[kode] = { ...item, wilayah_kode: kode };
    });
    return map;
  }, [wilayahData, levelWilayah]);

  // Hitung min-max untuk mode indikator
  const { minVal, maxVal } = useMemo(() => {
    const vals = Object.values(wilayahByKode)
      .map((d) => (mode === "komposit" ? d.skor_komposit ?? d.nilai : d.nilai ?? d.skor_komposit))
      .filter((v) => v !== null && v !== undefined && !Number.isNaN(Number(v)))
      .map(Number);
    if (!vals.length) return { minVal: 0, maxVal: 100 };
    return { minVal: Math.min(...vals), maxVal: Math.max(...vals) };
  }, [wilayahByKode, mode]);

  // Daftar kategori yang aktif pada titikList (untuk legenda)
  const activeKategoriKeys = useMemo(() => {
    const set = new Set();
    (titikList || []).forEach((t) => {
      if (t.kategori === "pokir_dprd") {
        set.add("pokir_dprd");
        return;
      }
      const k = t.kategori && KATEGORI_TITIK[t.kategori] ? t.kategori : "lainnya";
      set.add(k);
    });
    return Array.from(set);
  }, [titikList]);

  // Inisialisasi instance Leaflet Map + ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      zoomControl: true,
      attributionControl: true,
    });

    labelLayerRef.current = L.layerGroup().addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);

    map.on("click", (e) => {
      if (!pickModeRef.current) return;
      const lat = Number(e.latlng.lat.toFixed(6));
      const lng = Number(e.latlng.lng.toFixed(6));
      if (pickMarkerRef.current) {
        pickMarkerRef.current.setLatLng([lat, lng]);
      } else {
        pickMarkerRef.current = L.circleMarker([lat, lng], {
          radius: 8,
          fillColor: "#2563EB",
          color: "#FFFFFF",
          weight: 2.5,
          fillOpacity: 0.95,
        }).addTo(map);
      }
      onPickCoordinateRef.current?.({ lat, lng });
    });

    mapRef.current = map;

    let ro = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => {
        if (mapRef.current) {
          mapRef.current.invalidateSize({ animate: false });
        }
      });
      ro.observe(el);
    }

    return () => {
      if (ro) ro.disconnect();
      if (pickMarkerRef.current) {
        pickMarkerRef.current.remove();
        pickMarkerRef.current = null;
      }
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      geoLayerRef.current = null;
      labelLayerRef.current = null;
      markerLayerRef.current = null;
      fittedLevelRef.current = null;
    };
  }, []);

  // Bersihkan marker sementara saat keluar dari pickMode
  useEffect(() => {
    if (!pickMode && pickMarkerRef.current) {
      pickMarkerRef.current.remove();
      pickMarkerRef.current = null;
    }
  }, [pickMode]);

  // Kelola tile layer basemap + auto-fallback offline pada tileerror
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    tileErrorCountRef.current = 0;

    const cfg = BASEMAP_CONFIG[activeBasemap] || BASEMAP_CONFIG.offline;
    if (!cfg.url) return;

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setActiveBasemap("offline");
      setAutoOffline(true);
      onBasemapChangeRef.current?.("offline");
      return;
    }

    const layer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    });

    layer.on("tileerror", () => {
      tileErrorCountRef.current += 1;
      if (tileErrorCountRef.current >= TILE_ERROR_THRESHOLD) {
        try {
          if (tileLayerRef.current === layer && mapRef.current) {
            mapRef.current.removeLayer(layer);
            tileLayerRef.current = null;
          }
        } catch (_) {
          // Abaikan error pelepasan layer saat unmount
        }
        setActiveBasemap("offline");
        setAutoOffline(true);
        onBasemapChangeRef.current?.("offline");
      }
    });

    layer.addTo(map);
    tileLayerRef.current = layer;
  }, [activeBasemap]);

  // Render layer GeoJSON koroplet + label kecamatan
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !geoData) return;

    if (geoLayerRef.current) {
      map.removeLayer(geoLayerRef.current);
      geoLayerRef.current = null;
    }
    if (labelLayerRef.current) {
      labelLayerRef.current.clearLayers();
    }

    const normalizedSelected = selectedKode
      ? levelWilayah === "desa"
        ? String(selectedKode).trim()
        : resolveKecamatanKode(selectedKode, selectedKode)
      : null;

    const baseFillOpacity = activeBasemap === "offline" ? 0.88 : 0.65;

    const filteredGeo = {
      ...geoData,
      features: (geoData.features || []).filter((f) => Boolean(f?.properties?.kode)),
    };

    const getStyle = (feature) => {
      const kode = String(feature?.properties?.kode || "").trim();
      const rec = wilayahByKode[kode];
      const rawVal = rec
        ? mode === "komposit"
          ? rec.skor_komposit ?? rec.nilai
          : rec.nilai ?? rec.skor_komposit
        : null;
      const isSelected = Boolean(normalizedSelected && kode === normalizedSelected);
      const baseWeight = levelWilayah === "desa" ? 1 : 1.5;
      return {
        fillColor: getChoroplethColor(rawVal, mode, minVal, maxVal),
        fillOpacity: isSelected ? Math.min(baseFillOpacity + 0.14, 0.96) : baseFillOpacity,
        color: isSelected ? "#0F172A" : activeBasemap === "satelit" ? "#F8FAFC" : "#475569",
        weight: isSelected ? 2.8 : baseWeight,
      };
    };

    const geoLayer = L.geoJSON(filteredGeo, {
      style: getStyle,
      onEachFeature: (feature, layer) => {
        const kode = String(feature?.properties?.kode || "").trim();
        const nama = feature?.properties?.nama || kode;
        const rec = wilayahByKode[kode];
        const kecamatanNama = feature?.properties?.kecamatan_nama || rec?.kecamatan_nama || "";
        const rawVal = rec
          ? mode === "komposit"
            ? rec.skor_komposit ?? rec.nilai
            : rec.nilai ?? rec.skor_komposit
          : null;

        const valLabel =
          rawVal !== null && rawVal !== undefined && !Number.isNaN(Number(rawVal))
            ? mode === "komposit"
              ? `${formatNum(rawVal, 1)} / 100`
              : `${formatNum(rawVal, 2)}${satuan ? ` ${escapeHtml(satuan)}` : ""}`
            : "Belum ada data";

        const subLines = [];
        if (rec?.peringkat !== undefined && rec?.peringkat !== null) {
          subLines.push(`Peringkat #${escapeHtml(rec.peringkat)}`);
        }
        if (rec?.jumlah_titik !== undefined && rec?.jumlah_titik !== null) {
          subLines.push(`${escapeHtml(rec.jumlah_titik)} titik`);
        }

        const desaMetaHtml =
          levelWilayah === "desa"
            ? `<div style="font-size: 11px; color: #64748B; margin-bottom: 3px; font-variant-numeric: tabular-nums;">${
                kecamatanNama ? `Kec. ${escapeHtml(kecamatanNama)} · ` : ""
              }<span style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace;">${escapeHtml(kode)}</span></div>`
            : "";

        const tooltipHtml = `
          <div style="font-family: 'Plus Jakarta Sans', system-ui, sans-serif; min-width: 150px;">
            <div style="font-weight: 700; font-size: 12px; color: #0F172A; margin-bottom: ${levelWilayah === "desa" ? "1px" : "2px"};">
              ${escapeHtml(nama)}
            </div>
            ${desaMetaHtml}
            <div style="font-size: 12px; color: #334155; font-variant-numeric: tabular-nums;">
              ${mode === "komposit" ? "Skor Prioritas" : "Nilai"}: <strong>${valLabel}</strong>
            </div>
            ${
              subLines.length
                ? `<div style="font-size: 11px; color: #64748B; margin-top: 2px; font-variant-numeric: tabular-nums;">${subLines.join(" · ")}</div>`
                : ""
            }
          </div>
        `;

        layer.bindTooltip(tooltipHtml, {
          sticky: true,
          direction: "top",
          opacity: 0.96,
        });

        layer.on({
          mouseover: (e) => {
            if (pickModeRef.current) return;
            const target = e.target;
            target.setStyle({
              weight: 2.8,
              color: "#0F172A",
              fillOpacity: Math.min(baseFillOpacity + 0.14, 0.95),
            });
            if (!L.Browser.ie && !L.Browser.opera && !L.Browser.edge) {
              target.bringToFront();
            }
          },
          mouseout: (e) => {
            geoLayer.resetStyle(e.target);
          },
          click: (e) => {
            if (pickModeRef.current) return;
            L.DomEvent.stopPropagation(e);
            onSelectWilayahRef.current?.({ kode, nama, data: rec || null });
          },
        });
      },
    });

    geoLayer.addTo(map);
    geoLayerRef.current = geoLayer;

    // Fit bounds pertama kali untuk level wilayah ini
    if (fittedLevelRef.current !== levelWilayah) {
      const bounds = geoLayer.getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [22, 22], maxZoom: 12 });
        fittedLevelRef.current = levelWilayah;
      }
    }

    // Render label nama kecamatan di posisi optimal LABEL_ANCHORS (hanya level kecamatan agar 74 desa tetap bersih)
    if (labelLayerRef.current && levelWilayah !== "desa") {
      filteredGeo.features.forEach((f) => {
        const kode = String(f?.properties?.kode || "").trim();
        const nama = f?.properties?.nama || kode;
        const anchor = LABEL_ANCHORS[kode];
        if (!anchor) return;
        const labelIcon = L.divIcon({
          className: "sb-kec-label",
          html: `<div style="
            font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
            font-size: 11px;
            font-weight: 700;
            color: ${activeBasemap === "satelit" ? "#FFFFFF" : "#0F172A"};
            text-shadow: ${
              activeBasemap === "satelit"
                ? "0 1px 3px rgba(0,0,0,0.85)"
                : "0 1px 2px rgba(255,255,255,0.95), 0 0 4px rgba(255,255,255,0.9)"
            };
            white-space: nowrap;
            transform: translate(-50%, -50%);
            pointer-events: none;
            user-select: none;
          ">${escapeHtml(nama)}</div>`,
          iconSize: [0, 0],
          iconAnchor: [0, 0],
        });
        L.marker(anchor, { icon: labelIcon, interactive: false, keyboard: false }).addTo(
          labelLayerRef.current
        );
      });
    }
  }, [geoData, wilayahByKode, selectedKode, mode, minVal, maxVal, satuan, activeBasemap, levelWilayah]);

  // Render marker titik koordinat lintas OPD
  useEffect(() => {
    const group = markerLayerRef.current;
    if (!group) return;
    group.clearLayers();

    (titikList || []).forEach((titik) => {
      const lat = Number(titik.latitude ?? titik.lat);
      const lng = Number(titik.longitude ?? titik.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;

      const isPokir = titik.kategori === "pokir_dprd";
      const isPokirSudahAda = isPokir && titik.sudah_ada === true;
      const katMeta = getKategoriMeta(titik.kategori);
      const markerColor = isPokirSudahAda ? "#64748b" : katMeta.color;

      const marker = L.circleMarker([lat, lng], {
        radius: isPokir ? 8 : 7,
        fillColor: markerColor,
        color: "#FFFFFF",
        weight: isPokir ? 2.5 : 2,
        opacity: 1,
        fillOpacity: isPokirSudahAda ? 0.8 : isPokir ? 0.95 : 0.92,
        ...(isPokirSudahAda ? { dashArray: "3 2" } : {}),
      });

      const opdLabel = titik.opd_nama || titik.nama_opd || titik.opd || "-";
      let popupHtml = "";

      if (isPokir) {
        const pengusulText = [titik.nama_pengusul, titik.fraksi].filter(Boolean).join(" · ") || "-";
        const statusLabel = STATUS_POKIR_LABEL[titik.status] || titik.status || "-";
        const selarasMeta =
          KESELARASAN_POKIR_META[titik.keselarasan_lokus] || KESELARASAN_POKIR_META.belum_selaras;
        popupHtml = `
          <div style="font-family: 'Plus Jakarta Sans', system-ui, sans-serif; min-width: 230px; max-width: 290px; color: #0F172A;">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 4px;">
              <span style="font-size: 11px; font-weight: 700; color: ${markerColor}; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums;">
                ${escapeHtml(titik.kode_pokir || "POKIR")}
              </span>
              <span style="font-size: 10.5px; font-weight: 700; padding: 1px 6px; border-radius: 99px; background: ${selarasMeta.bg}; color: ${selarasMeta.color};">
                ${escapeHtml(selarasMeta.label)}
              </span>
            </div>
            <div style="font-weight: 700; font-size: 13px; margin-bottom: 5px; line-height: 1.3;">
              ${escapeHtml(titik.judul_usulan || titik.nama || "Usulan POKIR DPRD")}
            </div>
            ${
              isPokirSudahAda
                ? `<div style="margin-bottom: 6px; padding: 5px 7px; border-radius: 6px; background: #F1F5F9; border: 1px solid #CBD5E1; color: #334155; font-size: 11px; line-height: 1.4;">
                    <div style="font-weight: 700; color: #475569;">Sudah Ada / Eksisting</div>
                    ${
                      titik.keterangan_sudah_ada
                        ? `<div style="margin-top: 2px;">${escapeHtml(titik.keterangan_sudah_ada)}</div>`
                        : ""
                    }
                  </div>`
                : ""
            }
            <div style="font-size: 11.5px; line-height: 1.55; color: #334155;">
              <div><strong>Pengusul:</strong> ${escapeHtml(pengusulText)}</div>
              <div><strong>OPD Tujuan:</strong> ${escapeHtml(opdLabel)}</div>
              <div style="font-variant-numeric: tabular-nums;${isPokirSudahAda ? " text-decoration: line-through; color: #64748B;" : ""}"><strong>Pagu:</strong> ${escapeHtml(formatRupiah(titik.pagu_indikatif))}</div>
              <div><strong>Status:</strong> ${escapeHtml(statusLabel)}</div>
              ${
                titik.alamat || titik.nama_desa_kelurahan
                  ? `<div><strong>Lokasi:</strong> ${escapeHtml(titik.alamat || titik.nama_desa_kelurahan)}</div>`
                  : ""
              }
              <div style="margin-top: 4px; font-size: 11px; color: #64748B; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums;">
                ${lat.toFixed(6)}, ${lng.toFixed(6)}
              </div>
            </div>
          </div>
        `;
      } else {
        const nilaiStr =
          titik.nilai_kuantitatif !== null &&
          titik.nilai_kuantitatif !== undefined &&
          titik.nilai_kuantitatif !== ""
            ? `${formatNum(titik.nilai_kuantitatif, 2)}${titik.satuan ? ` ${escapeHtml(titik.satuan)}` : ""}`
            : null;

        popupHtml = `
          <div style="font-family: 'Plus Jakarta Sans', system-ui, sans-serif; min-width: 210px; max-width: 270px; color: #0F172A;">
            <div style="font-weight: 700; font-size: 13px; margin-bottom: 4px; line-height: 1.3;">
              ${escapeHtml(titik.nama || "Titik Spasial")}
            </div>
            <div style="display: flex; align-items: center; gap: 6px; font-size: 11px; color: #475569; margin-bottom: 6px;">
              <span style="display: inline-block; width: 8px; height: 8px; border-radius: 999px; background: ${katMeta.color}; flex-shrink: 0;"></span>
              <span>${escapeHtml(katMeta.label)}${titik.sub_kategori ? ` · ${escapeHtml(titik.sub_kategori)}` : ""}</span>
            </div>
            <div style="font-size: 11.5px; line-height: 1.5; color: #334155;">
              ${titik.kondisi ? `<div><strong>Kondisi:</strong> ${escapeHtml(titik.kondisi)}</div>` : ""}
              <div><strong>OPD:</strong> ${escapeHtml(opdLabel)}</div>
              ${
                nilaiStr
                  ? `<div style="font-variant-numeric: tabular-nums;"><strong>Nilai:</strong> ${nilaiStr}</div>`
                  : ""
              }
              ${
                titik.alamat || titik.nama_wilayah
                  ? `<div><strong>Lokasi:</strong> ${escapeHtml(titik.alamat || titik.nama_wilayah)}</div>`
                  : ""
              }
              <div style="margin-top: 4px; font-size: 11px; color: #64748B; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-variant-numeric: tabular-nums;">
                ${lat.toFixed(6)}, ${lng.toFixed(6)}
              </div>
            </div>
          </div>
        `;
      }

      marker.bindPopup(popupHtml, { maxWidth: 290 });
      marker.on("click", (e) => {
        if (pickModeRef.current) return;
        L.DomEvent.stopPropagation(e);
        onSelectTitikRef.current?.(titik);
      });

      marker.addTo(group);
    });
  }, [titikList]);

  const handleSelectBasemap = (next) => {
    setAutoOffline(false);
    setActiveBasemap(next);
    onBasemapChange?.(next);
  };

  const canvasBg = activeBasemap === "offline" ? (isDark ? "#0F172A" : "#F8FAFC") : T.bg;

  const legendBuckets = useMemo(() => {
    if (mode === "komposit") {
      return [
        { color: CHOROPLETH_RAMP[3], label: "≥ 75 (Sangat Prioritas)" },
        { color: CHOROPLETH_RAMP[2], label: "50 – 74" },
        { color: CHOROPLETH_RAMP[1], label: "25 – 49" },
        { color: CHOROPLETH_RAMP[0], label: "< 25" },
        { color: NO_DATA_COLOR, label: "Tanpa data" },
      ];
    }
    const span = maxVal - minVal;
    const q1 = minVal + span * 0.25;
    const q2 = minVal + span * 0.5;
    const q3 = minVal + span * 0.75;
    const unit = satuan ? ` ${satuan}` : "";
    return [
      { color: CHOROPLETH_RAMP[3], label: `≥ ${formatNum(q3, 1)}${unit}` },
      { color: CHOROPLETH_RAMP[2], label: `${formatNum(q2, 1)} – ${formatNum(q3, 1)}${unit}` },
      { color: CHOROPLETH_RAMP[1], label: `${formatNum(q1, 1)} – ${formatNum(q2, 1)}${unit}` },
      { color: CHOROPLETH_RAMP[0], label: `< ${formatNum(q1, 1)}${unit}` },
      { color: NO_DATA_COLOR, label: "Tanpa data" },
    ];
  }, [mode, minVal, maxVal, satuan]);

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: typeof height === "number" ? `${height}px` : height,
        borderRadius: T.radiusLg || "14px",
        overflow: "hidden",
        border: `1px solid ${T.border}`,
        background: canvasBg,
        fontFamily: T.font,
      }}
    >
      {/* Container Leaflet */}
      <div
        ref={containerRef}
        style={{
          width: "100%",
          height: "100%",
          background: canvasBg,
          cursor: pickMode && !readOnly ? "crosshair" : "grab",
        }}
      />

      {/* Basemap Switcher Toolbar (Top-Right) */}
      <div
        role="group"
        aria-label="Pilih basemap peta"
        style={{
          position: "absolute",
          top: 12,
          right: 12,
          zIndex: 500,
          display: "inline-flex",
          background: T.card,
          border: `1px solid ${T.border}`,
          borderRadius: 10,
          padding: 3,
          gap: 2,
          boxShadow: T.shadowMd,
        }}
      >
        {["osm", "satelit", "offline"].map((key) => {
          const active = activeBasemap === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => handleSelectBasemap(key)}
              style={{
                padding: "5px 10px",
                fontSize: 12,
                fontWeight: active ? 700 : 500,
                borderRadius: 7,
                border: "none",
                cursor: "pointer",
                background: active ? T.primary : "transparent",
                color: active ? "#FFFFFF" : T.textSecondary,
                transition: "background 0.15s ease, color 0.15s ease",
              }}
            >
              {BASEMAP_CONFIG[key].label}
            </button>
          );
        })}
      </div>

      {/* Badge Non-Blocking Mode Peta Offline Aktif */}
      {activeBasemap === "offline" && (
        <div
          style={{
            position: "absolute",
            top: 12,
            left: 54,
            zIndex: 500,
            background: T.card,
            color: T.text,
            border: `1px solid ${T.border}`,
            borderRadius: 8,
            padding: "5px 10px",
            fontSize: 12,
            fontWeight: 600,
            boxShadow: T.shadowSm,
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            pointerEvents: "none",
          }}
        >
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: "50%",
              background: autoOffline ? T.warning : T.textSecondary,
              flexShrink: 0,
            }}
          />
          Mode Peta Offline Aktif
        </div>
      )}

      {/* Panduan Pick Mode */}
      {pickMode && !readOnly && (
        <div
          style={{
            position: "absolute",
            top: 12,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 500,
            background: T.primary,
            color: "#FFFFFF",
            borderRadius: 8,
            padding: "6px 12px",
            fontSize: 12,
            fontWeight: 600,
            boxShadow: T.shadowMd,
            pointerEvents: "none",
          }}
        >
          Klik pada peta untuk memilih titik koordinat
        </div>
      )}

      {/* Fallback Notice / Error */}
      {(geoNotice || geoError) && (
        <div
          style={{
            position: "absolute",
            bottom: 12,
            right: 12,
            zIndex: 500,
            maxWidth: 320,
            background: geoError ? T.dangerBg : T.warningBg,
            color: geoError ? T.danger : T.text,
            border: `1px solid ${geoError ? T.dangerBorder : T.warningBorder}`,
            borderRadius: 8,
            padding: "6px 10px",
            fontSize: 11.5,
            fontWeight: 500,
            boxShadow: T.shadowSm,
          }}
        >
          {geoError || geoNotice}
        </div>
      )}

      {/* Legend Overlay (Bottom-Left) */}
      <div
        style={{
          position: "absolute",
          bottom: 12,
          left: 12,
          zIndex: 500,
          background: T.card,
          border: `1px solid ${T.border}`,
          borderRadius: 10,
          padding: "8px 10px",
          boxShadow: T.shadowMd,
          maxWidth: 220,
          fontSize: 11,
          color: T.text,
        }}
      >
        <div style={{ fontWeight: 700, marginBottom: 5, fontSize: 11.5 }}>
          {mode === "komposit" ? "Skor Prioritas (0–100)" : `Skala Indikator${satuan ? ` (${satuan})` : ""}`}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          {legendBuckets.map((b) => (
            <div
              key={b.label}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              <span
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: 3,
                  background: b.color,
                  border: `1px solid ${T.border}`,
                  flexShrink: 0,
                }}
              />
              <span style={{ color: T.textSecondary }}>{b.label}</span>
            </div>
          ))}
        </div>

        {activeKategoriKeys.length > 0 && (
          <div style={{ marginTop: 7, paddingTop: 6, borderTop: `1px solid ${T.border}` }}>
            <div style={{ fontWeight: 700, marginBottom: 4, fontSize: 11 }}>Titik OPD</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              {activeKategoriKeys.map((k) => {
                const meta = getKategoriMeta(k);
                return (
                  <div key={k} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span
                      style={{
                        width: 9,
                        height: 9,
                        borderRadius: "50%",
                        background: meta.color,
                        border: "1.5px solid #FFFFFF",
                        boxShadow: "0 0 0 1px rgba(15,23,42,0.2)",
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ color: T.textSecondary }}>{meta.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
