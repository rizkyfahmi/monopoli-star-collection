# Gambar dan klip mini game

Taruh file di folder ini dengan nama sesuai **slug** game. Tidak perlu mengubah kode.

| Isi              | Nama file                                   | Contoh                                      |
| ---------------- | ------------------------------------------- | ------------------------------------------- |
| Gambar di kartu  | `<slug>.jpg` / `.png` / `.webp`             | `trap-arena.jpg`                            |
| Klip di popup    | `<slug>-1.mp4`, `<slug>-2.mp4`, `<slug>-3.mp4` | `trap-arena-1.mp4` ... `trap-arena-3.mp4` |

Popup memutar sampai **3 klip** berurutan (tab Klip 1-3), otomatis lanjut ke klip berikutnya,
tanpa suara (muted). Tiap klip 30 detik, jadi total 90 detik. Klip yang hilang dilewati;
bila hanya ada satu klip, klip itu diulang. Nama lama `<slug>.mp4` masih dipakai bila klip bernomor belum ada.

Slug (16 game): `trap-arena`, `fruit-memory`, `petak-retak`, `snowball-arena`, `tank-battle`,
`ruang-kuis`, `fish-frenzy`, `cannon-island`, `coin-collector`, `ice-drift`, `neon-territory`,
`lari-maut`, `prison-escape`, `hungry-hippos`, `gangsing-arena`, `lane-switch`.

## Membuat klip otomatis (bot)

Klip direkam dari game sungguhan yang dimainkan bot, bukan rekaman manual:

1. `npx vite build`
2. Uji singkat + contact sheet: `tools-bantu/t.sh <slug> <pemain> <seed> <skill> 8`
3. Rekam: jalankan `tools/rekam/serve.py` (server) dan `tools/rekam/rec.py` (perekam) dalam **satu** perintah bash,
   karena proses latar dimatikan di antara perintah. Maksimal 4-5 klip per 300 detik.
4. Tiap game: 3 klip dengan jumlah pemain 2/3/4, seed dan skill berbeda -> `<slug>-1..3.mp4`.

Bot hanya aktif lewat `?bot=<seed>&skill=<0-1>` (lihat `src/bot/bridge.ts`).

Saran: klip rasio 16:9 (640x360, 20 fps) dan di bawah ~5 MB per klip. Bila terlalu besar, pakai tautan YouTube
atau file di folder `public/`, lalu isi field `video` di `src/data/miniGames.ts` (dianggap satu klip).





