# Checkpoint revisi Star Collection

Salin isi folder ini ke root project (struktur path sama), timpa berkas lama. `npx tsc -b` lolos.

## SELESAI
1. Musik: `src/audio/musicMap.ts` (peta ketat, 16 musik, 1 tempat masing-masing), `BgmController.tsx` memakai peta itu
   (lobby hanya di "/" dan "/games"; game hanya di /game/<slug> yang valid; lainnya senyap), `bgm.ts` tanpa fallback ke lobby.
   Diuji: trackForPath + validateMusicMap tanpa masalah.
2. Hitung mundur: karakter dikunci diam saat COUNTDOWN di game 02, 06, 07, 08 (meriam tidak bisa dibidik), 09.
   Game 01, 03, 04, 05, 10, 11, 13, 14, 15 sudah diam sejak awal. Game 12 (raksasa) dikecualikan sesuai permintaan.
3. Infrastruktur bot: `src/bot/bridge.ts` (aktif hanya lewat ?bot=<seed>&skill=<0-1>), `src/bot/useBot.ts`,
   bot game 01 selesai dan terpasang. Perekam: `tools/rekam/rec.py` (Playwright Python + page.clock, frame-stepped,
   640x360, 20 fps, ffmpeg) dan `serve.py` (server SPA statis). Uji 01: 30 dtk video ≈ 45 dtk proses.

## BELUM
- Bot game 02-15: pola sama dengan 01 (`bot.ts` ekspor `createBot(seed, skill)`; di Game.tsx tambah
  `const botRef = useBotDriver(() => import('./bot'))` dan panggil `botRef.current?.(engine.state, movesRef.current, dt)` sebelum `engine.update`;
  panggil `publishStatus(phase)` agar perekam tahu ronde selesai). Game 05 (tombol aksi), 14 (tap), 09 (StartOverlay), 14 (INTRO)
  butuh penanganan input/awal khusus. Game 02: pada fase CHOOSE menuju petak dengan isTarget; pusat petak = (col+0.5,row+0.5).
- Rekam 45 klip: 15 game x 3 klip x 30 dtk, tiap klip beda seed/jumlah pemain/skill. Output `src/assets/games/<slug>-1.mp4`, `-2`, `-3`.
  Jalankan server dan perekam dalam satu perintah (proses latar dimatikan antar-perintah), maks ±5 klip per 300 dtk.
- Ubah `src/utils/media.ts` (clipOf -> clipsOf, 3 klip) dan `GameDialog.tsx` (putar 3 klip berurutan/tab Klip 1-3, auto-lanjut, total 90 dtk, muted).
  Perbarui `src/assets/games/README.md`.
- Opsional: folder duplikat usang `src/minigame/` dan `src/src/` (4 game lama, tidak dipakai katalog).

