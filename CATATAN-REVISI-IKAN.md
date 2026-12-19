# Revisi Game Ikan (minigame-07-fish-frenzy)

Salin isi zip ke root project (timpa berkas, struktur folder sama).

- `drawFish.ts` (baru): `drawFish(ctx, player, r, flap, motion, alpha)` menggantikan `drawStickman`; corak ikan diambil dari
  ikan buruan di `render.ts`, berwarna sesuai pemain.
- `waterEffects.ts` (baru): `drawWake`, `WaterRipple`, `spawnRipple`, `updateRipples`, `drawRipples`, dan kelas `WaterEffects`.
  Riak hidup di sisi penggambar, terpisah dari animasi badan ikan dan dari GameState.
- `render.ts`: `drawPlayer` memakai `drawFish`; `drawWake` privat dipindah ke `waterEffects.ts`; `WaterEffects` di-update dan digambar tiap frame.
- `engine.ts`, `config.ts`: tidak diubah (kecepatan dan gerak sama).
- `drawStickman.ts` tidak lagi dipakai (boleh dihapus).
- Belum diuji `tsc -b` / `vite build` dan belum dilihat di browser.
