# Revisi tampilan kontrol + start game

Salin isi zip ke root project (timpa berkas, struktur folder sama). `npx tsc -b` dan `npm run build` lolos.

## 0. Galat build Vercel
- `minigame/minigame-07-fish-frenzy/render.ts`: impor `drawFish` dari `./drawFish` tidak terpakai (renderer sudah punya
  method `drawFish` sendiri). Impor dihapus -> TS6133 hilang.

## 1. Game ketukan (tanpa analog): desain sama dengan tank
- BARU `minigame/ActionPad.tsx`: tombol bulat satu-satunya untuk semua game ketukan (warna solid, cincin, bayangan,
  efek tertekan, multi-touch per jari). Mengekspor `ActionPad`, `PadPips`, `mixColor`.
- `minigame-05-tank-battle/ActionButton.tsx`: sekarang tipis, memakai `ActionPad` (tampilan tank tidak berubah).
- `minigame-14-hungry-hippos/HungryHipposGame.tsx`: kartu HUD persegi diganti `ActionPad` bulat di pojok tiap hippo.
  Isi: skor (atas), ikon garpu-sendok, nama P1-P4, 5 titik stamina (bawah). Beku = biru + ikon salju,
  lelah = abu-abu + ikon baterai. Ukuran tombol dan batas papan sama dengan tank.

## 2. Analog: dasar transparan, knob penuh
- `src/utils/joystickLayout.ts`: `STICK_OPACITY_*` diganti `STICK_BASE_OPACITY = 0.14` dan `STICK_KNOB_OPACITY = 1`.
- 13 `VirtualJoystick.tsx` (game 01-04, 06-13, 15) memakai pola yang sama: dasar (lingkaran, cincin, label arah,
  keterangan) ada di lapisan sendiri ber-opacity `STICK_BASE_OPACITY`; knob berwarna di tengah ada di luar lapisan
  dan selalu opacity 1. Label arah kini statis (tidak berkedip saat digeser). Game 07: typo `' A· '` pada keterangan
  diperbaiki menjadi `' · '`.

## 3. Tanpa tombol start, hitung mundur 3-2-1-GO seragam
- Hungry Hippos: layar INTRO dan tombol MULAI dihapus; `new HungryHipposEngine(players)` langsung COUNTDOWN
  (`INTRO` dan `startMatch()` dihapus dari engine, tipe, bot).
- Fish Frenzy (07) dan Lari dari Raksasa (12) sebelumnya masih memakai angka 3-2-1 buatan sendiri dan teks "Lari!".
  Sekarang memakai `StartCountdown` yang sama dengan 13 game lain (font, warna, animasi, teks "GO"), dan
  `goFlash` memakai `START_GO_SECONDS`. Game 12 tetap boleh bergerak sampai garis 10 m saat hitung mundur.
- Folder lama `src/minigame/` dan `src/src/` (usang, tidak dipakai katalog) tidak diubah.
