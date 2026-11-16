REKOMENDASI FITUR ARSIP DIGITAL

Berdasarkan analisa kode (terbaru: linkage periode–dokumen diperbaiki, transaksi tunggal, migration tahap_5, validasi idDokumenValid):

## 1. Quick Wins (Low Effort, High Impact)

1.1 Export Kertas Kerja CSV (ringkasan + detail periode) → read-only, endpoint + tombol
1.2 Ringkasan lebih detail (Selesai/Menunggu/Ditolak/%)
1.3 Badge "Perlu ditautkan" (orphan)
1.4 Validasi nama Output unik per subkegiatan
1.5 Deep-link buka pohon dari notifikasi

## 2. Penting (Medium)

2.1 Repair tautan massal (one-click) – reuse tahap_5 logic
2.2 Audit trail deadline/link/unlink (kertas_kerja_periode_history)
2.3 Bulk generate sinkron lintas output
2.4 Quick View dokumen dari baris periode
2.5 Auto-reminder H-3/H-1 (cron ringan, hindari duplikasi multi-instance)

## 3. Nice-to-have (Advanced)

3.1 Ganti dokumen tanpa unlink (replace)
3.2 PIC View "Tugas Saya"
3.3 Revisi Diminta saat Ditolak
3.4 Lock periode setelah Diarsipkan
3.5 KPI Heatmap bulanan/triwulan

PRIORITAS #1: 1.1 Export CSV + 2.2 Audit Trail
CATATAN: pakai judulDokumenPeriode (server/tautan-periode.js) untuk konsistensi; export/read-only aman; aksi tulis wajib cek role; migration idempoten.

REQ BANK DATA (baru):
- Pada IKU tidak ada Aspek
- Masing-masing Data Sektoral, IKU, IKK tambahkan Satuannya
- Untuk Aspek pengisiannya menggunakan dropdown custom dengan search
- Opsi Aspek saat ini: Daya Saing Daerah, Pelayanan Umum, Geografi dan Demografi, Kesejahteraan Masyarakat

## IMPOR IKU/IKK RENSTRA → BANK DATA (2026-11-16)

- Sumber: `IKU_IKK_Program_Renstra_OPD_v5.xlsx` (sheet `IKU` 143 baris, `IKK` 290 baris, `Pemetaan IKK-IKU` join `No IKK` = kolom `No` sheet IKK). Kolom tahun 2025–2030 semuanya terisi.
- Jalankan ulang (idempoten — merge, bukan replace; aman diulang):
  `DATABASE_URL='postgresql://...' node server/impor-iku-ikk-renstra.js /config/workspace/IKU_IKK_Program_Renstra_OPD_v5.xlsx` (workdir `arsip-digital`; URL bisa diambil dari `.env`).
- Semantik: nilai per tahun → kolom `target` (Renstra = rencana) dengan `ON CONFLICT ... DO UPDATE SET target = EXCLUDED.target`; `capaian` tidak disentuh; `aspek` tidak diisi; `sumber_data` = `Renstra <OPD> (Tabel 4.5/4.6)`; `bank_data_tahun` diisi 2025–2030.
- Pemetaan OPD → bidang ada di `BIDANG_OPD` (35 OPD, 5 bidang); OPD di luar `BIDANG_OPD` bikin impor gagal (rollback satu transaksi). `bidang_list` id 1..6 (6 = Riset & Inovasi, masih kosong).
- 7 IKK tanpa induk (`Pemetaan IKK-IKU` = "-") → IKU wadah `"Belum Terhubung ke IKU"` per OPD (Dishub 1, Disdikpora 6).
- `server/index.js`: filter `BIDANG_BANKDATA = [3,4,5]` DIHAPUS — `GET /api/bankdata` kini menampilkan semua bidang (BankData + BankDataDashboard).
- Hasil impor 2026-11-16: 35 OPD (28 baru), 146 IKU (145 baru), 291 IKK (290 baru), 858 sel nilai IKU + 1.740 sel nilai IKK; verifikasi baris-per-baris vs Excel (satuan, induk, 2.598 sel nilai) lulus.

## REQ SCREENING RKA (V1)

- Menu "Screening RKA" di grup Perencanaan (icon filter), terlihat semua role: daftar tahun → pohon Program → Kegiatan → Sub Kegiatan (accordion).
- Sub kegiatan: input pagu + editor chips kode rekening — Admin saja (canManageOutput); non-admin lihat saja. Chips kosong = semua rekening.
- Tabel standar harga (SSH/SBU) per sub: filter otomatis pakai chips rekening tersimpan (rekening=chips.join(','), kosong = semua + notice "Belum ada rekening — menampilkan semua data"), search box debounce 300ms, maks 500 baris.
- Upload Excel (.xlsx/.xls) client-side (paket xlsx): header dipetakan lewat HEADER_MAP di src/uploadStandarHarga.js (WAJIB sinkron dengan server/standar-harga.js), preview 5 baris + jumlah baris, tombol "Ganti data (replace)" + confirm → POST /api/standar-harga/upload = replace-all per (tahun, jenis); Admin saja.
- Kolom tabel: Uraian, Spesifikasi, Satuan, Harga (rupiah), Kode Rekening.
  (Catatan 2026-10-07: tabel standar harga + upload di detail sub DIHAPUS — lihat section "INPUT RINCIAN ala SIPD".)

## REQ SCREENING RKA — FASE 2 (draft rincian)

- Tabel "Rencana Belanja" (draft_rincian) per sub kegiatan, antara chips rekening dan tabel standar harga: semua staf CRUD (kebijakan LOGIN), kolom Uraian, Spesifikasi, Volume×Satuan, Harga, Rekening, Total (Math.round(volume*harga)), aksi Cocokkan/Edit/Hapus; empty state "Belum ada rencana belanja" + "+ Tambah baris".
- Cocokkan: dari baris otomatis masuk mode edit dulu (panel ada di form); key form = init.id ?? "baru" — form baru juga bisa cocok. Panel top-5 SSH: rekening = kode baris bila diisi (filter server), kosong → tanpa filter server + filter lokal pakai chips; klik kandidat → isi standar_harga_id + harga_standar (+harga_satuan bila kosong/0), "Tanpa standar" → null. Tanpa fuzzy/hierarki/PPN.
  (Catatan 2026-10-07: tombol Cocokkan + PanelCocok diganti dropdown search uraian — lihat section "INPUT RINCIAN ala SIPD".)
- Ringkasan "Rencana vs Pagu" di atas DraftRincian (query react-query sama → dedup): pagu, total rencana (Σ jumlahItem dihitung server), sisa, %, badge Aman <90% / Mendekati 90–100% / Melebihi >100%; pagu kosong → total saja + "Pagu belum diisi".
- API /api/draft-rincian: GET (→ {items, total}) + POST + PUT + DELETE, semua LOGIN; param id/subkegiatan_id dipaksa integer >0 (idAman) → 404 bila tak valid/tidak ada; urutan = MAX+1 saat insert.

## REQ SCREENING RKA — PERUBAHAN ANGGARAN

- Tombol "Inisiasi Perubahan" (Admin saja, header Screening RKA): inisiasi perubahan anggaran pada tahun aktif, opsional catatan. Setiap inisiasi memsnapshot pagu + total rencana tiap sub kegiatan (tabel screening_perubahan + screening_perubahan_item, migration tahap_9).
- Setelah inisiasi, di detail sub kegiatan muncul kolom: Sebelum perubahan (snapshot inisiasi terakhir), Sesudah perubahan (nilai live total rencana), Selisih (+/−, merah/hijau). Riwayat inisiasi tampil ringkas di header (maks 3 + jumlah/terakhir).
- Kolom Realisasi selalu tampil per sub kegiatan (diisi Admin via PUT /api/pks/subkegiatan/:id → kolom pks_subkegiatan.realisasi); non-admin lihat saja.
- API: POST /api/screening/perubahan (ADMIN), GET /api/screening/perubahan?tahun= (LOGIN) → {riwayat, item}.

## REQ SCREENING RKA — ALUR VALIDASI (pola SIPD-RI, scope "inti saja" 2026-10-06)

- Status sub kegiatan: Draft → Menunggu → Disetujui/Ditolak (migration tahap_10: pks_subkegiatan.status_validasi DEFAULT 'draft' + catatan_validasi + status_oleh + status_at). Badge status tampil di baris sub kegiatan + blok "Validasi" di detail sub.
- API: POST /api/screening/ajukan (LOGIN) = Draft/Ditolak → Menunggu (catatan lama dibersihkan, pelaku+waktu dicatat); POST /api/screening/validasi (ADMIN) = status ∈ disetujui|ditolak|draft. Ditolak wajib catatan; Disetujui dipaksa server: pagu terisi >0 DAN total rencana (Σ ROUND(volume*harga_satuan) dihitung ulang di server) ≤ pagu, selain itu 400. Transisi tak sah → 409. Helper murni di server/screening.js (ajukanDari/validasiStatus/cekSetujui) + uji server/screening.uji.mjs.
- Aksi di blok Validasi: staf/Admin saat Draft/Ditolak → "Ajukan ke Admin"; non-admin saat Menunggu → teks "Menunggu validasi Admin…"; Admin saat Menunggu → "Setujui" (dinonaktifkan + alasan bila pagu belum diisi / total melebihi pagu) + "Tolak" (input catatan inline, Enter = konfirmasi); Admin saat Disetujui/Ditolak → "Kembalikan ke Draft" (buka kunci).
- Kunci: selama status menunggu/disetujui, server menolak 409 perubahan pagu & kode_rekening (PUT /api/pks/subkegiatan/:id) dan seluruh CRUD /api/draft-rincian; FE menonaktifkan input/tombol + notice "Terkunci". Realisasi TIDAK ikut dikunci (angka aktual sepanjang tahun). Admin membuka lewat "Kembalikan ke Draft".
- Warning selisih harga vs standar (AMBANG_SELISIH = 10%): badge merah "+12,5%" di kolom Harga baris rincian, warning live di form baris, dan chip "n baris selisih >10% dari standar" di ringkasan Rencana vs Pagu. Peringatan saja — TIDAK memblokir persetujuan (blokir hanya pagu vs total).
- Bugfix ikut-terpasang: SELECT /api/pks/tree sebelumnya tidak ikut memilih kolom realisasi (nilai Realisasi tidak pernah tampil ulang setelah refetch) — sekarang ikut dipilih bersama 4 kolom status baru.

## REQ SCREENING RKA — INPUT RINCIAN ala SIPD (2026-10-07)

- Tabel Standar Harga (baca + upload Excel) DIHAPUS dari detail sub kegiatan — mengikuti pola SIPD-RI (Juknis Bappeda Pekalongan): di SIPD tombol "Standar Harga" hanya pintu memilih komponen untuk baris rincian, bukan konten permanen. Upload/ganti data Excel hanya di menu admin "Standar Harga" (SbuSshAdmin.jsx), server tetap memagari POST /api/standar-harga/upload dengan ADMIN. Import xlsx/parseRows di ScreeningRKA ikut dihapus.
- Uraian baris kini lewat dropdown search (komponen PilihUraian di FormBaris): dua query paralel GET /api/standar-harga (SSH + SBU, react-query), debounce 300ms dari input uraian, filter lokal pakai chips rekening sub kegiatan bila kode_rekening baris kosong (bila terisi → kirim rekening ke server, exact), tampil maks 8 + "n lainnya — persempit pencarian". Pilih item → isi uraian, spesifikasi, satuan, kode_rekening, standar_harga_id, harga_standar (+ harga_satuan bila masih kosong/0); opsi "Tanpa standar harga" → null; mengetik tanpa memilih tetap jadi uraian manual. Badge SSH/SBU per opsi. Tombol "Cocokkan" di form & baris dihapus.
- Kelompok belanja (keputusan user 2026-10-07: input manual per baris, bukan turunan kode rekening): kolom baru `draft_rincian.kelompok_belanja` (migration tahap_11, ALTER-only tanpa fallback). Form baris punya field "Kelompok belanja"; tabel Rencana Belanja dirender bergrup — header per kelompok (urut kemunculan pertama) + subtotal grup, kelompok kosong tampil tanpa header. Server: validasiItem menerima kelompok_belanja (trim, opsional → null) dan POST/PUT /api/draft-rincian ikut menyimpan (INSERT 13 param / UPDATE $10).
  (Catatan 2026-10-07: field "Kelompok belanja" kini punya saran otomatis & field "Kode rekening" jadi pilihan dari daftar — lihat section "KODE REKENING & KELOMPOK DARI DAFTAR".)
- Label "Catatan" pada form baris diganti "Keterangan" (istilah SIPD: subheader per baris) — tanpa migrasi, kolom `catatan` tetap.
- Verifikasi: node --check bersih; 33 uji lulus (6 draft-rincian + asersi kelompok_belanja, 10 screening, 6 standar-harga, 11 tautan-periode; server/index.uji.mjs sengaja dilewati karena memulai server); npm run build sukses.

## REQ SCREENING RKA — KODE REKENING & KELOMPOK DARI DAFTAR (2026-10-07)

- Riset SIPD-RI (Juknis Bappeda Pekalongan langkah 6): urutan input rincian = 1 jenis belanja → 2 **Pilih Rekening/Akun (dari daftar)** → 3 Masukan pengelompokan belanja (Sebagai Header, teks bebas mis. "Belanja ATK") → 4 jenis standar harga → 5 Pilih Komponen (**daftar tersaring oleh rekening** — tiap komponen punya "rekening penyusun") → 6 Keterangan (Subheader) → 7 Koefisien → Simpan. Cetak RKA mengelompokkan per kode rekening/header.
- Field "Kode rekening" di FormBaris kini pemilihan dari daftar (CariPilih), bukan ketik manual: opsi = chips `pks_subkegiatan.kode_rekening` ∪ distinct `standar_harga.kode_rekening` tahun berjalan (gabungan SSH+SBU, dedupe + urut abjad). Tiap kode dari standar_harga menampilkan & bisa dicari lewat **uraian kelompok barang** (`standar_harga.uraian_kelompok`, maks 2 uraian + "+n lainnya" — kebutuhan user: cari rekening lewat uraian, bukan hanya angka). Memilih kode langsung menyaring kandidat uraian (filter hierarki lihat butir berikut); ketik manual tetap diterima utk kode di luar daftar. Empty-state PilihUraian kini menyebut rekening saat daftar kosong karena filter rekening ("Tidak ada SSH/SBU untuk rekening …").
- Header grup "kelompok belanja" di tabel Rencana Belanja kini ikut menampilkan **keterangan** (`draft_rincian.catatan`) di bawah nama grup + total — hanya bila SEMUA baris dalam grup punya catatan sama & tidak kosong (bila berbeda/ada yang kosong, disembunyikan; tanpa nama grup = tanpa header, tidak tampil). Karena kolom tabel tidak punya kolom Keterangan, ini cara keterangan grup tetap terbaca.
- Filter rekening pada dropdown uraian SSH/SBU kini **hierarkis induk–anak** (permintaan user): kode induk (5.1.02.01) menampilkan baris kode anak (5.1.02.01.01) & seterusnya; saudara & kode tanpa baris gugur; kode di-trim dulu; multi-kode koma tetap OR. Berlaku di `filterDaftar` server (GET /api/standar-harga) dan fallback chips klien di `PilihUraian` (padanan `rekCocok` di ScreeningRKA — klien tidak mengimpor modul server). Uji hierarki ditambah di standar-harga.uji.mjs.
- Field "Kelompok belanja" tetap teks bebas ala SIPD (keputusan user: header ketik manual), kini dengan saran otomatis lewat CariPilih: opsi = kelompok yang sudah pernah dipakai di sub kegiatan ini (distinct `draft_rincian.kelompok_belanja`, dihitung DraftRincian → prop `saranKelompok`); ketik baru tetap diterima.
- Endpoint baru: `GET /api/standar-harga/rekening?tahun=` (LOGIN, aturan eksplisit di kebijakan.js) → `[{kode, uraian:[uraian_kelompok …]}]` (kode distinct btrim + agregasi uraian kelompok barang per kode lewat DISTINCT kode|uraian di SQL → digrup di server; tanpa filter jenis, hanya baris berkode). Hook `useKodeRekening(tahun)` (react-query, tanpa polling — data jarang berubah).
- CariPilih (ui.jsx) menerima pesan empty-state opsional `kosongDaftar`/`kosongCari` — default tetap bahasa lama ("Belum ada pengguna." dsb), pemakaian PIC tidak berubah. Prop baru `pisahKoma`: teks ber-koma yang di-Enter dikomit apa adanya (bukan memilih sorotan) supaya beberapa kode sekaligus utuh dan dipecah handler pemanggil.
- Editor chips "Kode Rekening" di DetailSub (blok "Simpan rekening") juga jadi dropdown: input teks biasa diganti CariPilih dengan opsi = distinct `standar_harga` tahun berjalan (kode + uraian kelompok barang sebagai teks cari; kode yang sudah jadi chip dikeluarkan dari daftar). Commit dari mana pun (pilihan daftar, Enter, Tab, klik di luar, tombol "Tambah") → dipecah koma → chips; "Simpan rekening" tetap menyimpan ke `pks_subkegiatan.kode_rekening` seperti biasa. "Kosong = semua rekening." tidak berubah.
- Layout header Screening RKA ikut dirapikan: select tahun sebelumnya mengambang di tengah baris (space-between dengan 3 anak); kini judul + subtitle "Program → Kegiatan → Sub Kegiatan · pagu & kode rekening" di kiri, label "Tahun" + select (mis. 2027) + tombol "Inisiasi Perubahan" digabung satu grup di kanan.
- Verifikasi: node --check bersih; 33 uji lulus (draft-rincian/screening/standar-harga/tautan-periode; index.uji.mjs dilewati); npm run build sukses.

## REQ SCREENING RKA — BERSIHKAN KUNCI KODE REKENING (2026-10-22)

- Blok chips "Kode Rekening / Simpan rekening" di DetailSub sudah DIHAPUS dari kode (sebelumnya commit 870797e) — alasan user: chips itu "kunci" yang memfilter dropdown uraian SSH/SBU per sub kegiatan.
- Data chips `pks_subkegiatan.kode_rekening` lalu DIKOSONGKAN untuk SEMUA sub kegiatan (37 sub tahun 2027, termasuk membuang entri sampah header Excel "Kode Rekening" yang ikut tersimpan). Akibatnya dropdown PilihUraian = semua rekening ("Kosong = semua rekening"), dan opsi "Kode rekening" di FormBaris hanya memakai daftar `useKodeRekening(tahun)`.
- Volume rincian kini BOLEH 0 (permintaan user): `validasiItem` server `volume >= 0` (negatif tetap ditolak), migration `tahap_12.sql` longgarkan CHECK DB `draft_rincian_volume_check` (> 0 → >= 0, sudah dijalankan ke DB live), validasi inline klien "Volume harus angka nol atau lebih."; uji draft-rincian disesuaikan (0 lolos).
- Tambah/ubah Program–Kegiatan–Sub Kegiatan kini bisa langsung dari pohon **Screening RKA** dan **Kertas Kerja** (tab "Kertas Kerja") tanpa buka tab Struktur: `FormPois` + `LEVELS` diekspor dari PksAdmin, tiap baris program/kegiatan dapat pil tambah anak (Kegiatan/Sub Kegiatan) + ikon ubah, baris sub dapat ikon ubah, header dapat tombol "Program" — semua hanya untuk Admin (endpoint `POST/PUT /api/pks/:level` tetap ADMIN di kebijakan.js), klik tombol tidak ikut membuka/menutup panel (stopPropagation).

## MENU ADMIN STANDAR HARGA

- Satu menu "Standar Harga" di grup Administrasi (adminOnly) → SbuSshAdmin.jsx, dengan pemilih jenis SSH/SBU di dalam halaman (ganti jenis = reset preview + pencarian).
- Lazy load: tahun default null → tanpa request sampai user pilih tahun.
- Penginputan = upload Excel client-side (parseRows) → POST /api/standar-harga/upload (replace-all per tahun+jenis) — sumber data satu: tabel standar_harga (dipakai pencocokan draft rincian Screening RKA).
- Daftar data + search debounce 300ms (maks 500 baris).

## REQ SCREENING RKA — KETERANGAN REUSE + PENANDA PERUBAHAN 24 JAM (2026-10-25)

- Field "Keterangan" di FormBaris (tambah/edit baris rencana) kini **CariPilih** seperti "Kelompok belanja": opsi **hanya keterangan dari sub kegiatan itu sendiri** (urut kemunculan, dedupe — tanpa lintas sub), dan field-nya **urutan terakhir di form** seperti form awal (sempat dipindah ke tengah, dikembalikan). Ketik manual tetap diterima (Enter = teks baru). Server tidak berubah: `draft_rincian.catatan` memang sudah tersimpan di POST/PUT.
- **Penanda perubahan 24 jam (Opsi A)**: baris rincian (tabel desktop & kartu mobile) dan baris sub kegiatan yang `updated_at`-nya < 24 jam lalu diberi latar kuning (`T.warningBg`) + badge "Diubah HH.MM" (tooltip = tanggal-jam lengkap locale id). Sumber: `updated_at` selalu disentuh tiap UPDATE (`PUT /api/draft-rincian`, `PUT /api/pks/:level/:id`); query `/api/pks/tree` kini ikut `SELECT updated_at` untuk sub. Terbatas: hanya menandai *baris mana* yang berubah — nilai lama→baru menyusul dengan Opsi B (tabel riwayat + panel "Perubahan hari ini").
- **Sticky detail sub tidak lagi ketutup topbar / meninggalkan celah**: kartu grid (Pagu | Rencana vs Pagu | Validasi) + baris "Rencana Belanja"/tombol "+ Tambah baris" kini **satu elemen sticky** (`DraftRincian` prop `atas`), menempel serempak tepat di bawah topbar (`TOPBAR_TINGGI = 54` — topbar App sticky z-100; `top:0` membuat label Pagu tertutup topbar; celah transparan antar dua sticky yang dulu ditembus teks group setengah terlihat ikut hilang). Mobile tetap tidak sticky.
- **Judul sub kegiatan + header kolom tabel ikut sticky**: nama sub (`kode · nama`) kini bagian dari blok sticky (di atas kartu — posisi tampil tetap sama, tapi tidak ikut hilang saat scroll), dan `<thead>` tabel rincian (Rekening…Total) sticky menempel tepat di bawah blok (`top = TOPBAR_TINGGI + tinggi blok`, diukur `ResizeObserver` pada `refSticky`, z-4 di bawah blok z-5, latar solid). Adaptif: `LAYAR_LEBAR_MIN = 1300px` — layar lebar tabel tanpa `overflow-x` (syarat thead bisa sticky), layar sempit tetap `overflow-x:auto` + thead statis agar kolom tetap bisa digeser.
- Verifikasi: `npm run build` sukses (2026-10-25).

## LOGIN — "INGAT SAYA" KINI BERFUNGSI (2026-10-25)

- Sebelumnya checkbox "Ingat saya" **tidak pernah dikirim** ke server dan cookie selalu kedaluwarsa 8 jam — fitur murni hiasan (selalu logout dalam 8 jam).
- Kini: `LoginPage` mengirim `remember` → `POST /api/auth/login`. **Dicentang (default)**: token + cookie persistent **30 hari** (`MASA_JAM_INGAT`, tetap ada setelah browser ditutup). **Tidak dicentang**: cookie session (ikut hilang saat browser ditutup) dengan token maksimal 8 jam (`MASA_JAM`).
- Perubahan di `server/session.js`: `buatToken(nip, secret, masaJam)` (parameter baru, default 8 jam — pemanggil lama tak berubah) dan `pasangCookie(res, token, req, ingat)` — `maxAge` hanya ditulis bila `ingat` (sebelumnya selalu 8 jam). Role tetap dibaca dari DB tiap request, jadi pencabutan hak tetap seketika walau token 30 hari masih hidup.
- Uji baru `server/session.uji.mjs` (5 uji: masa berlaku default/ingat, sub NIP, secret salah ditolak, maxAge ada/tidak) — lulus; `draft-rincian.uji.mjs` (10) & `screening.uji.mjs` (10) tetap lulus; `npm run build` sukses.

## SIDEBAR RESIZE + MODAL BISA DIGESER (2026-10-26)

- **Sidebar bisa diubah lebarnya**: pegangan di tepi kanan sidebar (desktop, saat tidak dilipat) — seret untuk lebar 180–460px, klik ganda mengembalikan ke 220px, disimpan di `localStorage.sidebarWidth` (transisi dimatikan saat diseret, kursor `col-resize`, garis highlight saat disentuh). Lipat (60px) tetap lewat tombol yang sudah ada.
- **Semua modal bisa digeser** lewat komponen baru `Geser` (`src/components/ui.jsx`): kotak modal jadi elemen yang ditransform `translate(x,y)`, tarik dari elemen ber-attribute `data-pegang` (judul dialog; tombol/form/label di dalamnya diabaikan, jadi tombol tetap berfungsi). Offset dikunci agar modal tidak keluar layar (sisi tetap ≥4px di dalam viewport, judul ±72px selalu terlihat) dan otomatis kembali ke tengah tiap modal dibuka ulang.
- Terpasang di: `Modal` bersama (Screening RKA, Upload, PksAdmin, KertasKerja, dst — desktop saja; di layar sentuh bottom-sheet menempel di tepi bawah jadi tidak digeser), 3 modal Pages (Pengguna/Jenis Dokumen/Sektor), 2 modal DocPages (Edit Dokumen/Unggah Versi), ShareModal. Handle memakai CSS global `[data-pegang]` di index.html (cursor grab, touch-action none).
- Tidak digeser: GoogleDriveEmbed (penampil fullscreen) dan scrim navigasi.
- Verifikasi: `npm run build` sukses; 57 uji lulus (session 5, draft-rincian 10, screening 10, standar-harga 8, tautan-periode 11, impor-sipd 7, excel 6).

## SIDEBAR — RESIZE SAMPAI MODE IKON + PEMISAH PER GRUP (2026-10-26)

- Rentang resize diperluas: **60–460px** (sebelumnya min 180) — bisa diseret sampai sisa ikon saja. Klik ganda pada pegangan tetap mengembalikan 220px; lebar tersimpan di localStorage (rentang baca disesuaikan).
- **Mode ikon adaptif**: konstanta `LEBAR_ICON = 120` di Sidebar — saat `collapsed` ATAU lebar ≤ 120px, tampilan berubah penuh ke mode ikon (judul logo/grup disembunyikan, label item hilang, RecentActivity & info user disembunyikan, tombol footer jadi ikon-centered). Tooltip `title` pada tiap item nav kini selalu aktif (label terkecil tetap bisa diketahui hover).
- **Batas per grup di mode ikon**: karena judul kelompok disembunyikan, tiap grup (kecuali pertama) diberi garis pemisah `borderTop` + jarak — batas antar grup tetap terlihat walau hanya ikon.
- Label item dibungkus span ellipsis (`flex:1, minWidth:0`) agar di lebar 121–220px teks terpotong rapi, bukan meluber.
- Handle resize tetap tampil selama sidebar tidak dilipat (termasuk saat mode ikon) supaya selalu bisa ditarik kembali.
- Verifikasi: `npm run build` sukses; uji lulus (session 5, draft-rincian 10, screening 10, excel 6).

## SIDEBAR — TOMBOL CIUT/LEBAR PINDAH KE DALAM SIDEBAR + HANDLE LEBIH KELIHATAN (2026-10-26)

- Tombol toggle sidebar (dulu ikon hamburger di topbar) **pindah ke dalam sidebar, tepat di bawah logo**: tombol berbingkai "‹ Ciutkan" (saat terbuka, pojok kanan) / "›" (saat dilipat, center) — memanggil `toggleCollapsed` yang sama lewat prop baru `onCiutkan`. Topbar desktop tidak lagi punya tombol toggle (judul halaman mobile tidak terpengaruh).
- Pegangan resize dibuat lebih jelas: lebar 8→10px + **grip kecil 3×34px** di tengah tinggi sidebar (abu `T.border`, menyala `T.primary` saat hover/diseret) sehingga tepinya terlihat bisa digeser.
- Verifikasi: `npm run build` sukses; kode `col-resize` terkonfirmasi ada di bundle hasil build.

## REDESAIN UI/UX — TIPOGRAFI, PERMUKAAN, SKALA Z-INDEX, AKSESIBILITAS (2026-10-26)

- **Tipografi**: font `Lexend`/`Source Sans 3` ternyata tidak pernah dimuat (semua jatuh ke system-ui). Diganti **Plus Jakarta Sans** (400–800) via Google Fonts + preconnect; stack diseragamkan di `theme.js`, `index.html` (body), root App, `DocPages` (3 hardcode), `LoginPage`, `UploadForm`. Angka memakai `tabular-nums` (sejajar di tabel pagu/rupiah); `h1–h3` dapat `text-wrap: balance`.
- **Permukaan**: semua bayangan hitam murni `rgba(0,0,0,…)` (17 baris + 6 token) di-tint ke hue theme — slate `15,23,42` (terang) / navy `2,6,23` (gelap), sesuai latar masing-masing.
- **Skala z-index** disatukan: topbar 100 · dropdown 150 · nav bawah/scrim 199–210 · FAB 1100 · **semua modal 1200** (Pages dulu z-50 = di bawah topbar z-100, scrim-nya bisa diklik lewat topbar — bug) · toast 1300 · tooltip 1400 · skip-link 2000. CariPilih dropdown naik 60→150 (dulu tertutup topbar).
- **Aksesibilitas**: focus ring global `*:focus-visible` (dgn `!important` — banyak tombol inline `outline:none`), umpan balik tekan `button:active scale(.97)` + transisi global, tautan **"Lewati ke konten utama"** (skip-link muncul saat focus keyboard) ke `#konten-utama`.
- **Meta**: description, og:title/description/type, theme-color ditambahkan ke `index.html`.
- **Viewport**: `100vh` → `100dvh` (dgn fallback `100vh`) di root, sidebar, DocPages, PublicShare, UploadForm, LoginPage — anti-loncat di Safari mobile.
- Verifikasi: `npm run build` sukses; uji lulus (session 5, screening 10).

## SINKRONISASI TOMBOL CIUT/LEBAR DENGAN RESIZE (2026-10-26)

- Masalah: ada **dua state terpisah** — `collapsed` (tombol) dan `lebarSidebar` (drag) — yang tidak saling mengenal, jadi label tombol bohong (mis. sidebar sudah 60px tapi tombol masih bilang "Ciutkan") dan lebar tersimpan terbuang saat toggle.
- Kini **`lebarSidebar` satu-satunya sumber kebenaran**: tombol dan pegangan seret membaca/menulis nilai yang sama. `collapsed`/`toggleCollapsed` dihapus dari App; `modeIcon` di Sidebar murni `lebar <= LEBAR_ICON` (120) — menutup logika "drag kecil ≠ dilipat".
- Perilaku tombol: **Ciutkan** = ke 60px (mengingat lebar sebelumnya), **Lebarkan** = kembali ke lebar terakhir (default 220) — label/ikonya (‹/›) selalu mengikuti kondisi terkini, termasuk saat sidebar diseret melewati batas 120px. Pegangan resize kini selalu tampil di desktop (termasuk saat 60px) supaya selalu bisa ditarik balik.
- Migrasi: `localStorage.sidebarCollapsed = "1"` lama dibaca sekali → `sidebarWidth = 60`, key lama dihapus.
- Verifikasi: `npm run build` sukses; session 5 + screening 10 uji lulus.
