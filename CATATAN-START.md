# Revisi sistem Start Game (3 - 2 - 1 - GO)

Salin isi zip ini ke root project (timpa berkas). `npx tsc -b` dan `vite build` lolos.

## Modul terpusat (baru)
- `minigame/startSequence.ts` : logika murni. `startLabel()` (3/2/1/GO), `gateMoves()` (kunci gerak saat hitung mundur),
  `controlsActive()` (analog aktif sejak hitung mundur), `clampStartX()` (batas garis start), `START_GO_SECONDS`.
- `minigame/StartCountdown.tsx` : SATU tampilan untuk semua game (warna, ukuran, font, animasi sama untuk 3, 2, 1, GO).
  Prop `hint` opsional untuk petunjuk kecil di bawah angka (dipakai game 05, 09, 12).

## Aturan per game
- Game 01-11, 13-15: `gateMoves(phase, 'locked', moves)` sebelum `engine.update()`; karakter diam sampai GO.
- Game 12 (Lari dari Raksasa): `START_POLICY = 'free-until-line'` di `config.ts`. Saat 3-2-1 bebas bergerak,
  tetapi `clampStartX()` di engine membatasi sampai garis 10 m (`COUNTDOWN_MAX_X`). Setelah GO batas dilepas.

## Perubahan lain yang perlu diketahui
- Game 14 sebelumnya langsung PLAYING tanpa hitung mundur; sekarang `startMatch()`/`restart()` lewat COUNTDOWN.
- Game 02 mendapat field `goFlash` (sebelumnya tidak ada teks GO). Game 03, 06, 07, 08, 12 kini menampilkan GO.
- Teks lama "GO!" dan "Lari!" diganti "GO". Durasi GO sama di semua engine (0.85 dtk).
- Analog di game 01, 04, 10, 11, 13, 15 kini aktif sejak hitung mundur (sebelumnya mati sampai PLAYING),
  jadi jari yang sudah menempel langsung terbaca saat GO. Gerak tetap dikunci oleh `gateMoves()` + engine.
