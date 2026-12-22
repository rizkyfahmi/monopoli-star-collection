# Product Requirements Document (PRD) — Star Collection

| Metadata | Detail |
| :--- | :--- |
| **Nama Produk** | Star Collection (*Mini-Game Companion App*) |
| **Versi Produk** | 1.0.0 |
| **Status Dokumen** | As-Built & Roadmap (Berdasarkan Analisis Codebase Aktif) |
| **Tanggal Dokumen** | 14 Desember 2026 |
| **Platform Target** | Web Mobile & Tablet (Responsive SPA — iOS Safari, Android Chrome, Desktop Browser) |
| **Hosting / Deployment** | Vercel (Static SPA) |

---

## 1. Ringkasan Eksekutif (Executive Summary)

**Star Collection** adalah aplikasi web pendamping (*companion app*) berbasis katalog *party mini-game* multipemain lokal (*shared-screen / couch multiplayer*) yang dirancang khusus untuk mendampingi permainan papan fisik (*board game* bergaya Monopoli) **Star Collection**.

Ketika pemain di permainan papan fisik mendarat di petak atau kartu pemicu *mini-game*, seluruh pemain (2 hingga 4 orang) berkumpul mengelilingi **satu perangkat ponsel atau tablet** yang diletakkan di atas meja. Aplikasi ini menyajikan antarmuka katalog yang cepat, tanpa proses *login* atau instalasi berat, serta memutar arena permainan *real-time* layar penuh berorientasi *landscape* dengan kontrol analog *multi-touch* di masing-masing sudut layar.

---

## 2. Latar Belakang & Masalah yang Diselesaikan

1. **Friksi pada Permainan Papan Modern**: *Board game* fisik membutuhkan variasi interaksi ketangkasan dan ingatan (*real-time action & memory*) yang sulit disimulasikan hanya dengan dadu atau kartu fisik.
2. **Hambatan Multi-Perangkat**: Meminta setiap pemain mengunduh aplikasi, membuat akun, dan masuk ke *room* jaringan lokal memakan waktu dan mengganggu ritme permainan meja.
3. **Keterbatasan Orientasi Layar Ponsel**: Banyak pengguna mengunci rotasi layar (*portrait lock*) di ponsel mereka, sehingga game *landscape* berbasis web sering terpotong atau sulit dimainkan.
4. **Ukuran Aset & Kecepatan Muat**: Permainan pendamping harus dimuat instan di jaringan seluler tanpa menunggu unduhan gambar atau berkas audio berukuran besar.

**Solusi Star Collection:**
- **1 Perangkat untuk 2–4 Pemain**: Menggunakan *multi-touch pointer capture* independen di tiap sudut layar.
- **Auto-Landscape Stage**: Memutar kanvas dan vektor sentuhan secara otomatis sebesar `90°` ketika perangkat layar sentuh terkunci dalam posisi potret.
- **Zero-Asset Procedural Engine**: Seluruh grafik digambar secara prosedural menggunakan HTML5 Canvas 2D dan seluruh musik/efek suara disintesis secara *real-time* menggunakan Web Audio API (tanpa berkas gambar/audio eksternal).

---

## 3. Tujuan Produk & Metrik Keberhasilan

### 3.1 Tujuan Produk (Product Goals)
- **Waktu Mulai Instan (*Zero-Friction Start*)**: Pemain dapat memilih jumlah pemain dan masuk ke dalam *mini-game* dalam waktu `< 5 detik` sejak membuka URL.
- **Keadilan Ergonomis (*Tabletop Fairness*)**: Tata letak arena dan *virtual joystick* menyesuaikan jumlah pemain (termasuk penempatan diagonal berseberangan untuk mode 2 pemain).
- **Arsitektur Modular (*Plug-and-Play Catalog*)**: Pengembang dapat menambahkan *mini-game* baru (baik komponen React maupun halaman HTML5 mandiri via `iframe`) hanya dengan mendaftarkan satu entri pada katalog data.

### 3.2 Metrik Teknis & UX (Success Metrics)
- **Frame Rate Gameplay**: Stabil pada `60 FPS` di peramban seluler kelas menengah dengan pembatasan `devicePixelRatio <= 2`.
- **Ukuran Bundle Awal**: Minimal berkat *code-splitting* (`React.lazy`) per *mini-game* dan desain audio/visual tanpa aset media statis.
- **Aksesibilitas & Ketahanan Sesi**: Mendukung `prefers-reduced-motion`, *auto-pause* saat tab berpindah/tersembunyi, serta ketahanan *storage* pada mode penjelajahan privat (*incognito*).

---

## 4. Target Pengguna & Konteks Penggunaan

- **Target Utama**: Kelompok pemain *board game* **Star Collection** (remaja, mahasiswa, keluarga, komunitas *tabletop*) berjumlah **2 sampai 4 orang**.
- **Konteks Fisik**: Satu ponsel pintar atau tablet diletakkan mendatar di tengah meja permainan papan. Setiap pemain mengendalikan satu sudut layar sesuai warna karakternya.
- **Perangkat Pendukung**:
  - **Utama**: Smartphone & Tablet layar sentuh (`pointer: coarse`).
  - **Sekunder**: Laptop / PC untuk pratinjau dan pengujian.

---

## 5. Alur Pengguna (User Flow)

```mermaid
flowchart TD
    A["Buka Aplikasi (/)"] --> B["PlayerSelectionPage: Pilih 2, 3, atau 4 Pemain"]
    B -->|Simpan ke localStorage & klik Lanjutkan| C["MainPage (/games): Katalog Mini Game"]
    C -->|Ubah jumlah pemain via Header Pill| B
    C -->|Cari nama / kata kunci| C
    C -->|Pilih Mini Game| D["MiniGamePage (/game/:slug)"]
    D --> E["LandscapeStage Fullscreen + Countdown 3..2..1"]
    E --> F["Gameplay Multi-Touch Berlangsung"]
    F -->|Tombol Jeda / Tab Hidden| G["Modal Jeda: Lanjut, Main Lagi, Menu, Volume"]
    G -->|Lanjut| F
    G -->|Main Lagi| E
    G -->|Menu| C
    F -->|Selesai / Pemenang Ditentukan| H["Banner Hasil Akhir / Winner"]
    H -->|Main Lagi| E
    H -->|Menu| C
```

---

## 6. Spesifikasi Fitur Fungsional (Saat Ini / As-Built)

### 6.1 Manajemen Sesi & Jumlah Pemain
- **Pemilihan Jumlah Pemain (`/`)**:
  - Menyediakan pilihan `2`, `3`, atau `4` pemain (`MIN_PLAYERS = 2`, `MAX_PLAYERS = 4`) menggunakan komponen beraksesibilitas `radiogroup`.
  - Tombol **Lanjutkan** nonaktif hingga jumlah pemain dipilih.
- **Persistensi Sesi**:
  - Tersimpan di `localStorage` dengan kunci `star-collection:players`.
  - Dilengkapi *try-catch fallback* agar tetap berfungsi di memori apabila `localStorage` diblokir (mis. mode privat Safari).
- **Proteksi Rute (`RequirePlayers`)**:
  - Akses langsung ke `/games` atau `/game/:slug` tanpa jumlah pemain valid akan dialihkan (`redirect`) otomatis ke `/`.
- **Indikator Header (`AppLayout`)**:
  - Menampilkan *pill* interaktif `{N} pemain · Ubah` di kanan atas pada seluruh halaman selain `/` untuk mengganti jumlah pemain kapan saja.

### 6.2 Katalog & Pencarian Mini-Game (`/games`)
- **Daftar Katalog**:
  - Menampilkan kartu *mini-game* (`MiniGameCard`) berisi emoji/ikon, judul, deskripsi singkat (maksimal 2 baris), label rentang pemain (mis. `2–4 pemain`), dan indikator kecocokan dengan jumlah pemain aktif.
  - Selalu diurutkan sesuai abjad `A–Z` (`localeCompare` lokal Bahasa Indonesia `'id'`).
- **Pencarian Cerdas (`SearchBar` & `searchGames`)**:
  - Normalisasi teks *case-insensitive* dan penghapusan diakritik Unicode (`NFD`).
  - Mendukung pencarian multi-kata (*AND matching*) dengan pembobotan relevansi pada `title` (awalan kata skor 3, kemunculan kata skor 2), serta `description` dan `keywords` (skor 1).
  - Tombol hapus cepat (`X`) untuk mengosongkan kata kunci.
- **Penanganan Kondisi Kosong (`EmptyState`)**:
  - Tampilan informatif saat katalog kosong, hasil pencarian nihil, halaman 404 (`NotFoundPage`), atau slug *mini-game* tidak valid.

### 6.3 Sistem Orientasi Pintar & Panggung Permainan
- **Mode Potret untuk Navigasi (`PortraitNotice`)**:
  - Pada halaman di luar permainan (`/` dan `/games`), jika perangkat layar sentuh diputar miring (*landscape*), muncul pelapis layar penuh *"Tegakkan perangkatmu"* agar navigasi katalog tetap ergonomis.
- **Mode Landscape Otomatis untuk Permainan (`LandscapeStage` & `orientation.ts`)**:
  - Saat masuk ke `/game/:slug` di ponsel/tablet yang masih tegak (*portrait*), kontainer game otomatis diputar `90°` (`transform: rotate(90deg)`) memenuhi viewport.
  - Fungsi `toStageVector` memetakan ulang geseran jari `(x, y) -> (y, -x)` dan `toStageInsets` memutar *safe-area insets* (poni layar / *notch* / *home bar*) sehingga kontrol tetap akurat.

### 6.4 Sistem Kontrol & HUD Bersama di Dalam Mini-Game
- **Virtual Analog Joystick (`VirtualJoystick`)**:
  - Menggunakan Pointer Events API dengan `setPointerCapture` sehingga 4 jari pemain dapat menggerakkan analog masing-masing secara bersamaan tanpa konflik fokus sentuhan.
  - Memiliki *deadzone* `14%`, indikator arah panah (*chevrons*) dinamis sesuai intensitas dorongan, serta warna aksen sesuai identitas pemain.
  - Joystick otomatis disembunyikan bagi pemain yang sudah tereliminasi.
  - **Penyesuaian Ergonomis 2 Pemain**: Pada sesi 2 pemain, posisi awal dan joystick Pemain 1 berada di **kiri atas** sedangkan Pemain 2 dipindahkan ke **kanan bawah** (diagonal berseberangan) agar tangan pemain tidak berdesakan.
- **Menu Jeda (`Pause`) & Kontrol Audio**:
  - Tombol Jeda di bagian tengah atas layar serta pemicu jeda otomatis saat halaman kehilangan visibilitas (`document.hidden`).
  - Modal Jeda memuat tombol **Lanjut**, **Menu** (kembali ke `/games`), **Main lagi**, dan penggeser **Volume (`0%–100%`)** yang tersimpan di `localStorage` masing-masing game.

---

## 7. Spesifikasi Detail Mini-Game Terintegrasi

### 7.1 Trap Arena (`/game/trap-arena` — 🔥)
- **Konsep**: Arena bertahan hidup (*last-player-standing*) di atas lantai batu `6×6` yang menggantung di atas kawah lava.
- **Identitas Pemain**:
  - `P1` Kuning (`#FACC15`), `P2` Biru (`#3B82F6`), `P3` Merah (`#EF4444`), `P4` Hijau (`#22C55E`).
- **Mekanika Gameplay**:
  - **Dua Jenis Bahaya Ubin (`TileHazard`)**:
    1. *Collapse* (Runtuh — peluang `65%` pada ubin biasa): Ubin retak lalu jatuh meninggalkan lubang lava. Pemain jatuh apabila kurang dari `30%` luas badannya (`MIN_SUPPORT = 0.3`) menapak lantai utuh.
    2. *Blast* (Meledak — peluang `35%` pada ubin biasa): Ubin memancarkan peringatan lalu meledak. Pemain tereliminasi jika minimal `30%` badannya (`BLAST_COVERAGE = 0.3`) terkena ubin yang meledak.
  - **Ubin Terkutuk / Tengkorak (`Cursed Tiles`)**: Terdapat 4 ubin tengkorak yang ditempatkan acak berjarak aman dari sudut *spawn*. Ubin ini selalu meledak dan memicu **ledakan berantai (*chain explosion*)** ke ubin-ubin tetangganya.
  - **Pemicu Langkah & Gelombang Eskalasi**: Selain gelombang bahaya berkala, injakan kaki pemain berpeluang memicu jebakan (`stepTrapChance`). Seiring waktu berjalan (ambang 20 detik dan 50 detik), interval gelombang makin cepat, durasi peringatan makin singkat, jumlah ubin rusak bertambah, dan muncul peluang kerusakan lantai permanen (`dangerLevel` 1–5).
  - **Regenerasi Lantai & Tabrakan Fisika**: Ubin yang berlubang beregenerasi kembali setelah `4.5–6.2 detik` (kecuali runtuh permanen di fase akhir). Pemain saling bertabrakan secara fisik (dapat saling mendorong).
- **Kondisi Akhir**:
  - Pemain terakhir yang bertahan dinyatakan sebagai **Winner!**.
  - Jika pemain-pemain terakhir tereliminasi pada waktu yang bersamaan, ronde berakhir seri (**Tidak ada pemenang**).
- **Audio Prosedural**: Sintesis efek suara *countdown*, *GO!*, peringatan berantai (nada naik berdasarkan `chainDepth`), ledakan, runtuhan batu, jatuh ke kawah, eliminasi, dan fanfare kemenangan.

### 7.2 Fruit Memory Arena (`/game/fruit-memory` — 🍉)
- **Konsep**: Arena adu daya ingat spasial multi-ronde di atas lantai panggung `4×4` (`16` ubin) yang dikelilingi layar "TV Terbang".
- **Identitas Pemain**:
  - `P1` Merah (`#EF4444`), `P2` Kuning (`#EAB308`), `P3` Biru (`#3B82F6`), `P4` Hijau (`#22C55E`).
- **Siklus Fase Per Ronde**:
  1. `COUNTDOWN` (`3.0 detik`): Hitung mundur pembuka pertandingan.
  2. `ROUND_INTRO` (`1.6 detik`): Penampilan nomor ronde dan persiapan ubin.
  3. `MEMORIZE` (`15.0 detik`): Hingga maksimal `6` ubin terbuka bergantian selama `2.1 detik` untuk memperlihatkan ikon buah di baliknya. Ronde 1 dimulai dengan `3` jenis buah dari total `10` koleksi buah (`watermelon`, `orange`, `banana`, `kiwi`, `grape`, `mango`, `strawberry`, `pineapple`, `apple`, `cherry`), dan bertambah `+1` jenis buah setiap naik ronde hingga maksimal 10.
  4. `ANNOUNCE` (`1.0 detik`): Seluruh ubin tertutup kembali dan layar TV Terbang mengumumkan **buah target yang aman**. Pemain tetap dapat bergerak tanpa terputus input analognya.
  5. `CHOOSE` (`3.0 detik`): Pemain berlari dan saling berbenturan (`bump`) untuk mengamankan posisi di atas ubin buah target sebelum waktu habis.
  6. `REVEAL`: Posisi pemain dikunci; seluruh ubin yang **bukan** buah target runtuh bersamaan setelah jeda `0.55 detik` dan menjatuhkan pemain di atasnya.
- **Kondisi Menang & Aturan Tie-Break Deterministik**:
  - Jika tersisa `> 1` pemain hidup, permainan lanjut ke ronde berikutnya dengan variasi buah lebih banyak.
  - Jika tersisa tepat `1` pemain hidup, pemain tersebut menang (`last-survivor`).
  - Jika **semua pemain yang tersisa jatuh pada ronde yang sama**, pemenang tetap ditentukan secara adil melalui 3 lapis *tie-breaker*:
    1. **Waktu Bertahan (`all-fall-time`)**: Pemain yang tercatat jatuh paling akhir (`fallenAtMs`).
    2. **Jarak Terdekat (`all-fall-distance`)**: Pemain yang posisi bekunya paling dekat secara Euclidean dengan pusat ubin buah target terdekat (`distanceToTarget`).
    3. **Urutan Kursi (`all-fall-seat`)**: Urutan ID pemain apabila waktu dan jarak identik persis.
- **Audio Prosedural**: Musik latar pesta ceria *looping* `112 BPM` (progresi akor `C – Am – F – G` bergaya ukulele sintetis + bass + melodi) disertai efek suara pembukaan ubin, detak waktu kritis, tabrakan antar-pemain, aman/jatuh, dan kemenangan.

### 7.3 Ice Drift Race (`/game/ice-drift` — 🐧)
- **Konsep**: Balapan arkade *top-down* di atas sirkuit pita pulau es *Grand Prix* yang licin dan berkelok, dikelilingi lautan terbuka.
- **Identitas Pemain**:
  - `P1` Merah (`#EF4444`), `P2` Biru (`#3B82F6`), `P3` Kuning (`#EAB308`), `P4` Hijau (`#22C55E`).
- **Geometri Lintasan & Rute**:
  - Ruang koordinat resolusi-independen `17.6 × 10.8` *world units* dengan lebar jalan sempit `1.24` unit (`TRACK_HALF_WIDTH = 0.62`).
  - Rute tertutup berbasis *Catmull-Rom spline* (`220` sampel seragam) berarah *counter-clockwise* yang mencakup lintasan lurus utama di bagian bawah (garis *Start/Finish* di `x = 8.9`), tikungan putar balik kanan, *S-chicane* kanan atas, 4 tikungan tajam *hairpin* di tengah arena, dan lintasan lurus vertikal kiri menuju tikungan siku `90°`.
  - Dilengkapi **8 *checkpoint* tak terlihat berurutan** (`0` hingga `7`) mengelilingi sirkuit yang wajib dilewati secara urut sebelum melintasi garis *Start/Finish* dari kiri ke kanan agar putaran (`Lap`) sah bertambah.
- **Mekanika Fisika & Bahaya**:
  - **Fisika Seluncur Es (*Low-Friction Drift*)**: Karakter meluncur dengan hambatan rendah (`ICE_DRAG = 1.42`) dan inersia tinggi; dorongan *joystick* membelokkan momentum secara bertahap (`CARVE_GRIP = 6.2`) disertai gesekan bilah (*blade scrub*) saat *drift* tajam, menghasilkan jejak seluncur ganda (*skid trails*) dan percikan salju.
  - **Tabrakan Antar-Pemain**: Pembalap beradius `0.24` unit dapat saling bertabrakan dan memantul secara elastis (`restitution = 0.85`) disertai percikan bunga api.
  - **Bahaya Laut & Respawn per Lajur**: Keluar dari pita es memicu penalti cipratan air selama `1.2 detik` (`RESPAWN_DURATION`), lalu karakter dikembalikan ke titik garis tengah aman pada lajur terakhirnya (`lastSafeIndex`) dengan jeda kebal sesaat (`0.75 detik`) dan penyesuaian posisi agar tidak menumpuk.
- **Kondisi Menang (First-to-4-Laps, Tanpa Seri)**:
  - Diawali hitung mundur `3.0 detik` (`COUNTDOWN`), tanpa batas waktu pertandingan.
  - Pemain pertama yang menyelesaikan **4 putaran** (`TARGET_LAPS = 4`) langsung dinyatakan sebagai **Winner!** dan permainan berakhir.
  - Jika dua pembalap menyentuh garis *finish* pada *frame* yang sama, pemenang ditentukan secara deterministik melalui interpolasi waktu lintas garis *sub-frame* (`exactCrossTime`).
- **Kontrol & HUD Khusus**:
  - Posisi joystick 2 pemain diletakkan diagonal berseberangan (`P1` kiri atas, `P2` kanan bawah), dan 4 sudut untuk 3–4 pemain; mendukung *fallback* papan ketik desktop (`WASD` untuk `P1`, tombol panah untuk `P2`).
  - Lencana skor `0/4 Lap` hingga `4/4 Lap` ditampilkan di dekat sudut kontrol masing-masing pemain (sudut atas dirotasi `180°` agar terbaca dari seberang meja).
- **Visual & Audio Prosedural**:
  - **Canvas 2D**: Lautan biru beriak dengan 2 siluet makhluk laut yang berenang memutar, bongkahan es mengapung, pelampung bendera di kantong air, dinding tebing es 3D (*extruded cliffs*), *kerb* merah-putih membeku di tikungan tajam, marka lajur putus-putus, panah arah, garis *Start/Finish* papan catur, serta pembalap penguin *top-down* berhelm.
  - **Web Audio API**: Musik latar *arctic synth* `128 BPM` beserta efek *countdown*, peluit `GO!`, gesekan es (*drift*), benturan (*bump*), cipratan air (*splash*), *respawn*, *jingle* `+1 Lap`, dan *fanfare* kemenangan (volume tersimpan di `star-collection:volume:ice-drift`).

---

## 8. Arsitektur Teknis & Tech Stack

### 8.1 Teknologi Inti
- **Framework UI**: React `19.3` + TypeScript `7.0` (Strict typing).
- **Routing**: React Router DOM `7.18` (SPA Routing).
- **Build Tool & Styling**: Vite `8.4` + Tailwind CSS `4.3` (`@tailwindcss/vite`).
- **Tipografi & Ikon**: Google Fonts (`Bricolage Grotesque` untuk *display/angka*, `Space Grotesk` untuk HUD permainan, *system-ui* untuk aplikasi utama) & `lucide-react`.
- **Deployment**: Vercel (`vercel.json` dengan *SPA catch-all rewrite* ke `/index.html`).

### 8.2 Struktur Modul & Kontrak Ekstensibilitas
```text
src/
├── components/       # Komponen UI shell (LandscapeStage, PortraitNotice, MiniGameCard, SearchBar, dll.)
├── data/             # Konfigurasi jumlah pemain (config.ts) & registri katalog (miniGames.ts)
├── hooks/            # Context & state jumlah pemain (usePlayers.tsx)
├── layouts/          # Kerangka header & safe-area aplikasi (AppLayout.tsx)
├── minigames/        # Modul masing-masing mini-game (terisolasi & lazy-loaded)
│   ├── _template/    # Boilerplate komponen React mini-game baru
│   ├── trap-arena/   # Engine, Canvas 2D renderer, Web Audio synth, UI & types Trap Arena
│   ├── fruit-memory/ # Engine, Canvas 2D renderer, Web Audio synth, UI & types Fruit Memory
│   └── ice-drift/    # Engine, Canvas 2D renderer, Web Audio synth, UI & types Ice Drift Race
├── pages/            # Halaman rute utama (PlayerSelection, Main, MiniGame, NotFound)
├── types/            # Kontrak tipe MiniGame & MiniGameProps
└── utils/            # Utilitas orientasi layar, pencarian berbobot, filter pemain, localStorage
```

Setiap *mini-game* memiliki pemisahan tegas (*separation of concerns*):
1. `engine.ts`: Simulasi murni bebas DOM/Canvas dalam satuan koordinat ubin (*resolution-independent*), menghasilkan antrean `GameEvent`.
2. `render.ts`: Penggambaran visual berbasis `CanvasRenderingContext2D` yang responsif terhadap ukuran layar, *safe insets*, dan `prefers-reduced-motion`.
3. `audio.ts`: Sintetisator Web Audio API mandiri yang aktif pada gestur pertama pengguna dan dibersihkan (`dispose`) saat komponen dilepas (*unmount*).
4. `*Game.tsx`: Pengikat *game loop* `requestAnimationFrame`, HUD React (Jeda, Volume, Hasil Akhir), dan *Virtual Joysticks*.

---

## 9. Persyaratan Non-Fungsional (Non-Functional Requirements)

1. **Performa**: Simulasi membatasi `dt` (*delta time*) maksimal `0.05 detik` per *frame* untuk mencegah *tunneling* fisika saat perangkat mengalami jeda sesaat, serta membatasi jumlah partikel aktif (`520–620` partikel).
2. **Kompatibilitas Layar & Safe Area**: Menghormati `env(safe-area-inset-*)` pada perangkat berponi (*notch* / *Dynamic Island*) baik dalam orientasi asli maupun saat panggung diputar `90°`.
3. **Privasi & Keamanan**: Tidak mengumpulkan data pribadi, tidak memerlukan koneksi *backend*, dan seluruh penyimpanan lokal hanya mencatat jumlah pemain serta preferensi volume suara.
4. **Lokalisasi**: Antarmuka utama dirancang dalam Bahasa Indonesia yang ringkas dan mudah dipahami seluruh kalangan usia.

---

## 10. Temuan Analisis & Peta Jalan Pengembangan (Future Roadmap)

Berdasarkan audit terhadap kode sumber saat ini, berikut adalah peluang pengembangan bernilai tinggi untuk rilis berikutnya:

### Fase 1 — Konsolidasi Teknis & Polish UX (Jangka Pendek)
1. **Ekstraksi Shared Mini-Game SDK (`src/minigames/_shared/`)**:
   - Saat ini `VirtualJoystick.tsx`, fungsi pembacaan `safe-area`, serta komponen modal *Jeda* dan *Banner Pemenang* masih terduplikasi di `trap-arena`, `fruit-memory`, dan `ice-drift`. Mengekstraknya menjadi modul bersama akan memangkas duplikasi kode dan mempercepat pembuatan *mini-game* baru.
2. **Harmonisasi Deteksi Orientasi pada `FruitMemoryGame`**:
   - `LandscapeStage` sudah memutar kontainer secara otomatis pada perangkat sentuh yang tegak, namun `FruitMemoryGame` masih memiliki pengecekan pelapis `layout.portrait` internal yang dapat terpicu pada jendela *desktop* sempit dan memakai teks Bahasa Inggris (*"Turn it sideways"*). Penyelarasan penuh dengan `LandscapeStage` dan lokalisasi teks ke Bahasa Indonesia akan membuat pengalaman lebih konsisten.
3. **Dukungan Kontrol Keyboard Merata untuk Desktop/Laptop**:
   - `Ice Drift Race` sudah menyediakan *fallback* papan ketik dasar (`WASD` untuk `P1` dan tombol panah untuk `P2`), namun `Trap Arena` dan `Fruit Memory Arena` belum memilikinya. Menyeragamkan pemetaan tombol papan ketik (`WASD`, `Tombol Panah`, `IJKL`, `Numpad`) di semua *mini-game* akan mempermudah pengujian dan permainan di layar laptop.

### Fase 2 — Fitur Gameplay & Meta-Pendamping Board Game (Jangka Menengah)
4. **Aktivasi Bot AI & Pilihan Tingkat Kesulitan di Trap Arena**:
   - `TrapArenaEngine` sebenarnya **sudah memiliki implementasi AI Bot lengkap** beserta 3 preset tingkat kesulitan (`Mudah`, `Normal`, `Brutal`), namun saat ini dikunci pada mode manusia saja (`normal`). Menambahkan opsi *"Isi slot kosong dengan Bot"* atau pilihan tingkat kesulitan sebelum mulai akan memperkaya variasi permainan (termasuk mode latihan 1 pemain).
5. **Pencatat Bintang / Skor Sesi (*Session Star Tracker*)**:
   - Menambahkan fitur opsional pencatat jumlah kemenangan / bintang per pemain (`P1`–`P4`) di aplikasi utama agar hasil *mini-game* tercatat otomatis sepanjang satu sesi permainan papan **Star Collection**.
6. **Tombol "Pilih Acak" (*Random Mini-Game Roulette*)**:
   - Fitur undian beranimasi di halaman `/games` untuk memilih *mini-game* secara acak yang kompatibel dengan jumlah pemain aktif ketika pemain mendarat di petak *Mini-Game* pada papan fisik.

### Fase 3 — Offline & Ekspansi Konten (Jangka Panjang)
7. **Progressive Web App (PWA) & Mode Offline Penuh**:
   - Mengingat aplikasi tidak bergantung pada aset gambar/audio eksternal, penambahan *Service Worker* (`vite-plugin-pwa`), *Web App Manifest*, dan *font caching* akan membuat aplikasi dapat diinstal ke layar utama (*Add to Home Screen*) dan dimainkan **100% tanpa internet** di tempat nongkrong atau area susah sinyal.
8. **Ekspansi Katalog Mini-Game (Target 6–10 Game)**:
   - Menambahkan variasi genre baru menggunakan `_template` yang sudah siap, seperti: *Quick Tap Reaction*, *Coin/Star Collector*, *Tug of War*, atau *Bomb Pass*.
