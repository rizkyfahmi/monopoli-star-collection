# Gambar dan klip mini game

Taruh file di folder ini dengan nama sesuai **slug** game. Tidak perlu mengubah kode.

| Isi              | Nama file                          | Contoh                           |
| ---------------- | ---------------------------------- | -------------------------------- |
| Gambar di kartu  | `<slug>.jpg` / `.png` / `.webp`    | `trap-arena.jpg`                 |
| Klip di popup    | `<slug>.mp4` / `.webm`             | `trap-arena.mp4`                 |

Slug yang tersedia: `cannon-island`, `fish-frenzy`, `fruit-memory`, `ice-drift`,
`neon-territory`, `petak-retak`, `ruang-kuis`, `snowball-arena`, `tank-battle`, `trap-arena`.

Saran: gambar rasio 4:3 (mis. 800 x 600), klip rasio 16:9 dan pendek (5-15 detik, di bawah ~5 MB).

Bila klip terlalu besar, pakai tautan YouTube atau file di folder `public/`, lalu isi
field `video` di `src/data/miniGames.ts`.
