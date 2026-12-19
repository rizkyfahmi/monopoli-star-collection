# Revisi label kontrol keyboard pada analog

Salin isi zip ke root project (timpa berkas, struktur folder sama).

- 17 berkas `VirtualJoystick.tsx` (minigame-01..04, 06..13, 15 dan src/minigame/minigame-1..4): panah/ikon diganti label teks
  tombol sesuai slot pemain (P1 WASD, P2 panah, P3 TFGH, P4 IJKL) + keterangan di bawah tengah. Prop baru opsional:
  `slot` dan `withAction`.
- 17 berkas `*Game.tsx` pemakainya: menambah `slot={player.id}` pada `<VirtualJoystick>`.
- `src/index.css`: `.vjoy` tidak lagi disembunyikan di desktop; `.key-hints` disembunyikan agar tidak dobel.
- Belum diuji `tsc -b` / `vite build` (sandbox tanpa jaringan). Pemeriksaan sintaks TypeScript lolos untuk 36 berkas.
- Revisi Game Ikan (drawFish/waterEffects) BELUM dikerjakan: berkas `revisi-game-ikan/` tidak ada di gabungan_1.txt.
