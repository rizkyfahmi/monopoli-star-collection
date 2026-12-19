# Catatan Integrasi Revisi (Input Bersama + Fish Frenzy)

Ringkasan singkat untuk menggabungkan revisi ke branch/loop game lain tanpa mengubah state loop yang sudah ada.

## 1. Lapisan input bersama (`minigame/input/`)

Struktur modular:

- `types.ts` — `PlayerSlot`, `InputVector`, `InputBinding`, `InputCallbacks`, `UsePlayerInputOptions`.
- `controller.ts` — `KEY_BINDINGS`, `KEY_LEGEND`, `PlayerInputController`.
- `usePlayerInput.ts` — hook React: mendaftarkan listener keyboard global + reset saat blur/visibility.
- `index.ts` — barrel export.
- `minigame/keyboardControls.ts` — kompatibilitas (`KEY_BINDINGS`, `KEY_LEGEND`, `useKeyboardControls`); game yang butuh analog + keyboard berdampingan memakai `usePlayerInput`.

Pemetaan keyboard:

| Slot | Gerak | Aksi |
| --- | --- | --- |
| `player-1` | `W A S D` | `Space` |
| `player-2` | `↑ ← ↓ →` | `Enter` / `NumpadEnter` |
| `player-3` | `T F G H` | — |
| `player-4` | `I J K L` | — |

Perilaku `PlayerInputController`:

- Menyimpan sumber `analog` dan `keyboard` terpisah per pemain, plus `lastSource`.
- **Last-input-wins**: sumber aktif terakhir yang menang. Saat sumber itu dilepas dan sumber lain masih ditahan, vektor efektif otomatis kembali ke sumber lain tersebut; bila tidak ada, menjadi `(0, 0)`.
- `onMove` hanya dipanggil saat vektor efektif berubah; `setAnalog(player, {x,y})` untuk `VirtualJoystick.onChange`; `reset()`/`setEnabled(false)` melepas semua input dan memancarkan nol.
- Aksi: `onAction(player, down)` mengikuti status tombol aksi gabungan (keyboard + tombol aksi analog). `onActionPress(player)` dipanggil pada setiap tekanan baru non-repeat keyboard atau tekanan baru tombol aksi analog (cocok untuk game tap/chomp). `setAnalogAction(player, down)` untuk tombol aksi fisik.
- `actionKeys` pada hook memungkinkan pemetaan tombol aksi khusus game (dipakai Hungry Hippos: A/W/Space, panah/Enter, T/F, I/L/Slash); kode tersebut mengalahkan binding gerak bawaan.
- Guard: mengabaikan input saat fokus di `input`/`textarea`/`contentEditable` atau dengan modifier Ctrl/Meta/Alt.

Pola integrasi ke game (semua 15 minigame sudah dimigrasi):

1. Ganti `sticksRef`/`keysRef`/`buildMoves` dengan satu `movesRef` efektif; isi hanya lewat `onMove` controller.
2. Panggil `const input = usePlayerInput({ enabled, playerCount, onMove, onAction?, onActionPress?, onActivity })`; simpan ke `inputRef`/`controllerRef` agar callback joystick & tombol memakai controller yang sama (jangan menyalin callback ke ref state React).
3. `VirtualJoystick.onChange` → `inputRef.current?.setAnalog(playerId, vector)`. Tombol aksi fisik → `setAnalogAction(playerId, true/false)`.
4. `resetMoves`/`clearInputs`/restart/pause/blur → `inputRef.current?.reset()`. Loop tetap membaca `movesRef.current` (atau `gateMoves(...)`); state loop, engine, bot, dan urutan fase tidak diubah.
5. Vektor analog fisik tetap dirender; legenda tombol keyboard ada di joystick (`KEY_LEGEND`), dan `.key-hints` disembunyikan agar tidak dobel.

Catatan perilaku khusus:

- **04 Snowball Arena**: engine melempar bola saat vektor gerak menjadi nol; pelepasan keyboard/analog melalui controller memancarkan nol tanpa menghapus sumber lain yang masih ditahan.
- **05 Tank Battle**: tahan = maju (`held`), setiap tekanan baru = tembak (`presses`), termasuk saat sumber lain ditahan.
- **07 Fish Frenzy** dan game gerak lain: keyboard dan analog berbagi controller yang sama.
- **14 Hungry Hippos**: chomp non-repeat hanya saat `PLAYING`; keyup dan tombol sentuh mengatur umpan balik `pressedPads`; perilaku pointer lama dipertahankan.
- **02 Fruit Memory / 09 Coin Collector**: dukungan gerak keyboard ditambahkan tanpa mengubah alur memori/tap dan listener buka-audio keyboard.

## 2. Fish Frenzy (`minigame/minigame-07-fish-frenzy/`)

- **Kecepatan**: `PLAYER_SPEED = Math.round(PLAYER_RADIUS * (1.9 / 0.33))` ≈ 104 px/s (setara standar Trap Arena/Petak Retak/Snowball).
- **Ikan**: `FISH_BASE_SPEED = PLAYER_SPEED`, `FISH_FLEE_SPEED ≈ 1.04×`, corner burst `3.0×` (terpicu) / `3.3×` (kabur) selama ~0.38 s, cooldown ~1.05 s, recovery ~0.42 s pada `0.58×`. Burst aktif saat panic baru atau belokan tajam > 0.55 rad; perilaku menyusuri dinding/anti-macet dipertahankan.
- **Efek air** (`waterEffects.ts`, sisi renderer): wake V, riak elips berkala yang mengembang, busa/gelembung saat manuver tajam, splash burst saat transisi masuk/keluar air. Engine juga memancarkan riak/partikel untuk transisi air, tangkap/setor/curi, dan ikan menggelepar di keramba. `reducedMotion` mematikan spawn FX renderer.
- **Ikan di keramba**: berubah dari renang halus menjadi menggelepar cepat (kepakan ~25–34 Hz, putaran/jitter tidak beraturan, lompatan kecil, pantulan di dalam pagar) dan memercikkan riak/partikel berkala (lihat `updateDepositedFish`). `drawFish` menggambar variasi menggelepar; riak engine digambar setelah keramba agar percikan terlihat.
- **Urutan gambar** (`render.ts`): rumput → tepi kolam → dasar kolam → update efek air → ikan bebas → permukaan air → lily → gambar efek air → keramba → riak engine → ikan di keramba → pemain → ikan dibawa → buluh → skor → partikel.
- **Input**: `FishFrenzyGame.tsx` memakai `usePlayerInput` + `VirtualJoystick` dengan label tombol per slot; `VirtualJoystick` menampilkan huruf tombol di keempat arah + legenda aksi opsional.

## 3. Verifikasi

- `node node_modules/typescript/bin/tsc -b` — lolos tanpa galat.
- `node node_modules/vite/bin/vite.js build` — build produksi berhasil.
- Belum diuji interaksi sentuh/keyboard di browser nyata; disarankan smoke test singkat: koeksistensi analog+keyboard (tahan analog, tekan/lepas keyboard, lepas analog), Snowball throw saat lepas, TankBattle tap+tahan, Hippos chomp non-repeat, dan Fish Frenzy kecepatan/keramba/efek air.
