# Kejaran Raksasa (minigame-12-lari-maut) - revisi performa

Salin folder `minigame/minigame-12-lari-maut/` ke proyek (timpa file yang sama).

Penyebab patah-patah: tampilan HD sebelumnya menggambar ulang banyak gradien, bayangan, dan tekstur kulit
raksasa di setiap frame, dan canvas bisa sampai 3x kerapatan piksel (hingga 9x piksel).

Perubahan:
- render.ts: peti, batu, kayu, jebakan duri, kaki/tangan/badan/kepala raksasa, bayangan, bercak cahaya, berkas
  sinar, dan vinyet kini dilukis SEKALI ke sprite lalu hanya ditempel (drawImage) tiap frame. Partikel memakai
  lingkaran polos, bukan gradien. Tekstur tanah dibatasi 2,5x dan dibuat lebih sedikit butirannya.
  Waktu gambar per frame (uji di Node, 1280x720): sebelumnya rata-rata 27 ms (73 ms di dpr 2), kini ~1,2 ms.
- LariMautGame.tsx: kerapatan piksel dibatasi 2x dan total piksel canvas sekitar 2 juta; ada resolusi adaptif:
  bila frame rata-rata lebih lambat dari 24 ms, resolusi canvas diturunkan bertahap (minimal 55%).
- engine.ts, config.ts, bot.ts tidak berubah dari revisi sebelumnya (aturan permainan sama).
