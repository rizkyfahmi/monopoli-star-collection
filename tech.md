# Tech Stack & Arsitektur — Star Collection

Dokumen ini merangkum seluruh *tech stack*, arsitektur aplikasi, konvensi modul mini-game, serta konfigurasi *build* dan *deployment* yang digunakan pada proyek **Star Collection**.

---

## 1. Ringkasan Stack Utama

| Lapisan | Teknologi | Versi (`package.json`) | Peran |
| :--- | :--- | :--- | :--- |
| **UI Framework** | React & React DOM | `^19.3.1` | Antarmuka aplikasi, *routing* halaman, HUD, modal jeda, dan siklus hidup mini-game. |
| **Bahasa Pemrograman** | TypeScript | `^7.0.2` | *Static typing* ketat (`strict: true`, `noUnusedLocals`, `noUnusedParameters`). |
| **Build Tool & Dev Server** | Vite + `@vitejs/plugin-react` | `^8.4.2` / `^6.3.1` | *Bundling* produksi, *code-splitting* (`React.lazy`), dan HMR lokal (`vite --host`). |
| **Styling** | Tailwind CSS + `@tailwindcss/vite` | `^4.3.5` | *Utility-first styling* v4 (`@import "tailwindcss"`, `@theme`, `@source "../minigame"`). |
| **Routing** | `react-router-dom` | `^7.18.7` | Navigasi SPA (`/`, `/games`, `/game/:slug`, fallback `*`). |
| **Ikon UI** | `lucide-react` | `^1.90.0` | Ikon vektor untuk tombol HUD, jeda, kontrol audio, dan navigasi. |
| **Grafik Mini-Game** | HTML5 Canvas 2D API | Native Browser API | *Rendering* prosedural *zero-asset* (`60 FPS`, `devicePixelRatio <= 2`, `dt <= 0.05`). |
| **Audio Mini-Game** | Web Audio API | Native Browser API | Sintesis SFX & musik latar prosedural tanpa berkas audio eksternal. |
| **Tipografi** | Google Fonts (`Bricolage Grotesque`, `Space Grotesk`) | CDN (`index.html`) | Font *display* dan teks UI yang dimuat dari Google Fonts. |
| **Hosting / Deployment** | Vercel (`vercel.json`) | Static SPA | *Build* `npm run build` ke `dist/` dengan *rewrite* semua rute ke `/index.html`. |

---

## 2. Konfigurasi TypeScript & Vite

- **`package.json` Scripts**:
  - `npm run dev` (`vite --host`): Menjalankan server pengembangan Vite yang dapat diakses dari perangkat lain di jaringan lokal (mis. HP/tablet untuk uji *multi-touch*).
  - `npm run build` (`tsc -b && vite build`): Menjalankan pengecekan tipe TypeScript terlebih dahulu lalu mem-*build* bundle produksi ke `dist/`.
  - `npm run preview` (`vite preview --host`): Menjalankan pratinjau hasil *build* `dist/` di jaringan lokal.
  - `npm run typecheck` (`tsc -b`): Memeriksa tipe TypeScript tanpa menghasilkan berkas output.
  - `npm run satu-file` (`node satu-file.mjs`): Utilitas skrip lokal untuk menggabungkan kode sumber proyek.
- **Konfigurasi TypeScript (`tsconfig.json`, `tsconfig.app.json`, `tsconfig.node.json`)**:
  - `tsconfig.app.json` menargetkan `ES2022` dengan `jsx: "react-jsx"`, `moduleResolution: "bundler"`, `verbatimModuleSyntax: true`, `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, dan `include: ["src", "minigame"]`.
  - `tsconfig.node.json` menargetkan `ES2023` dengan `@types/node` untuk `vite.config.ts`.
- **Konfigurasi Vite (`vite.config.ts`)**:
  - Menggunakan plugin `react()` (`@vitejs/plugin-react`) dan `tailwindcss()` (`@tailwindcss/vite`).

---

## 3. Arsitektur Aplikasi & Struktur Direktori

```text
monopoli-star-collection/
├── index.html                  # Entry HTML, viewport lock mobile, Google Fonts
├── package.json                # Dependensi & npm scripts
├── tsconfig*.json              # Konfigurasi TypeScript (app & node)
├── vite.config.ts              # Konfigurasi bundler Vite + Tailwind v4
├── vercel.json                 # Konfigurasi SPA rewrite untuk Vercel
├── prd.md                      # Product Requirements Document
├── tech.md                     # Dokumentasi tech stack (dokumen ini)
├── minigame/                   # Modul seluruh mini-game (independen per folder)
│   ├── _template/              # Template dasar mini-game baru
│   ├── RematchBanner.tsx       # Komponen banner rematch bersama
│   ├── minigame-1-trap-arena/  # Trap Arena
│   ├── minigame-2-fruit-memory/# Fruit Memory Arena
│   ├── minigame-3-petak-retak/ # Arena Petak Retak
│   ├── minigame-4-snowball-arena/ # Arena Bola Salju
│   ├── minigame-5-ruang-kuis/  # Ruang Kuis Maut
│   ├── ice-drift/              # Ice Drift Race
│   └── neon-territory/         # Neon Territory
└── src/
    ├── App.tsx                 # Definisi rute React Router
    ├── main.tsx                # Bootstrap React root
    ├── index.css               # Tailwind v4 entry, import theme.css tiap game & game-lock
    ├── components/             # Komponen shell (LandscapeStage, MiniGameCard, SearchBar, dll.)
    ├── data/
    │   ├── config.ts           # Konfigurasi global aplikasi
    │   └── miniGames.ts        # Katalog mini-game dengan React.lazy code-splitting
    ├── hooks/
    │   └── usePlayers.tsx      # State jumlah pemain (2–4 pemain)
    ├── layouts/
    │   └── AppLayout.tsx       # Layout utama aplikasi
    ├── pages/                  # Halaman (PlayerSelectionPage, MainPage, MiniGamePage, NotFoundPage)
    ├── types/                  # Tipe global (MiniGame, MiniGameProps, dll.)
    └── utils/                  # Utilitas orientasi, viewport lock, joystickLayout, storage, search
```

---

## 4. Arsitektur Mini-Game (Modular Shared-Screen Multiplayer)

Seluruh mini-game mengikuti arsitektur seragam agar ringan di perangkat *mobile* maupun *desktop* dan mudah dikembangkan:

1. **Lazy Loading & Katalog (`src/data/miniGames.ts`)**
   - Setiap mini-game didaftarkan dengan `React.lazy(() => import(...))` sehingga hanya diunduh saat pemain membuka `/game/:slug`.
   - Saat ini terdaftar 7 mini-game (`2–4 pemain`): `trap-arena`, `fruit-memory`, `petak-retak`, `snowball-arena`, `ruang-kuis`, `ice-drift`, dan `neon-territory`.
2. **Pemisahan Simulasi, Render, Audio, dan UI**
   - `engine.ts`: Simulasi logika & fisika murni (bebas DOM/Canvas) dengan sistem koordinat resolusi-independen serta batas *delta time* (`dt <= 0.05` detik).
   - `render.ts`: *Renderer* prosedural di atas **HTML5 Canvas 2D** tanpa aset gambar eksternal (*zero-asset*), mendukung `devicePixelRatio <= 2` dan `prefers-reduced-motion`.
   - `audio.ts`: Sintetisator efek suara dan musik latar menggunakan **Web Audio API** murni, diaktifkan pada gestur pertama pengguna, volume tersimpan di `localStorage`, dan otomatis dibersihkan (`dispose`) saat *unmount*.
   - `*Game.tsx` + `VirtualJoystick.tsx`: Komponen React yang mengatur *requestAnimationFrame loop*, *multi-touch virtual joystick*, *fallback* keyboard desktop, HUD, modal Jeda (*auto-pause* saat `document.hidden`), dan banner pemenang.
3. **Adaptasi Orientasi & Kontrol Tabletop (`src/components/LandscapeStage.tsx`, `src/utils/`)**
   - `LandscapeStage` + `orientation.ts`: Memutar tampilan `90°` secara otomatis pada perangkat sentuh yang masih berada dalam orientasi potret, serta mengonversi input jari dan *safe-area insets* melalui `toStageVector` dan `toStageInsets`.
   - `lockViewport.ts` & `html.game-lock` (`src/index.css`): Mengunci *scroll* dan *overscroll* halaman saat mini-game aktif.
   - `joystickLayout.ts`: Menyeragamkan ukuran dan jarak pojok *virtual joystick* (`scaleStick`, `stickCornerOffset`) di berbagai ukuran layar HP, tablet, dan laptop.
