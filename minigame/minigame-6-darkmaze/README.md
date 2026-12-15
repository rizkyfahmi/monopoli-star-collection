# Dark Maze Treasure Hunt

Game web 2D top-down di labirin bawah tanah yang gelap (tema Ancient Underground Ruins).
Pemain membawa lingkaran cahaya, menjelajahi lorong, menemukan peti harta karun
tersembunyi, lalu keluar lewat pintu yang baru terbuka.

## Menjalankan

Dari folder ini:

```bash
npm install
npm run dev
```

Lalu buka URL yang ditampilkan Vite (biasanya http://localhost:5173/).
Perintah lain: `npm run build`, `npm run typecheck`, `npm run preview`.

## Kontrol

- WASD / tombol panah — bergerak
- Virtual joystick — bergerak (mobile & desktop)
- Esc — jeda / lanjut

## Struktur

- `src/game/map.ts` — tilemap original 30x37, posisi start/peti/pintu, pilar, kristal, obor
- `src/game/engine.ts` — logika: gerak + tabrakan, cahaya, fog-of-war (area terjelajah redup), peti, pintu
- `src/game/render.ts` — gambar canvas: lantai batu, dinding, pilar, kristal, kegelapan radial
- `src/game/DarkMazeGame.tsx` — UI: menu utama, How to Play, Settings, HUD, pause, victory
- `src/game/VirtualJoystick.tsx` — joystick pointer untuk mobile
- `src/App.tsx` — shell standalone (layar penuh)
