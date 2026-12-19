# Fitur sementara: QR code untuk tester

Folder ini sengaja dipisah supaya mudah dihapus. Isinya:

| Berkas | Fungsi |
| --- | --- |
| `routes.ts` | alamat halaman (`/qr-tester`) |
| `qrConfig.ts` | daftar 16 QR (dibangun dari katalog), alamat situs, pembuat URL |
| `qrImage.ts` | pembuat gambar QR dan PNG siap cetak |
| `QrCard.tsx` | satu kartu QR (judul, QR, tombol unduh) |
| `TempQrPage.tsx` | halaman 16 kartu |
| `TempQrButton.tsx` | tombol sementara di katalog |

## Cara kerja QR
- QR menu = `<situs>/` -> pilih jumlah pemain -> `/games`.
- QR minigame = `<situs>/?game=<slug>` -> pilih jumlah pemain -> `/game/<slug>`.
- Alamat situs bawaan: `https://monopoli-star-collection.vercel.app` (ubah lewat env `VITE_QR_BASE_URL`
  atau langsung di halaman QR).

## Menghapus sebelum rilis final
1. Hapus folder `src/features/temp-qr/`.
2. `src/App.tsx`: hapus `lazy`/`Suspense` import, `TempQrPage`, dan `<Route path={TEMP_QR_PATH} ...>`.
3. `src/pages/MainPage.tsx`: hapus import dan `<TempQrButton />`.
4. `npm uninstall qrcode @types/qrcode`.

`?game=<slug>` di `PlayerSelectionPage` dan `GAME_QUERY_KEY` di `src/data/config.ts` boleh dipertahankan
(tautan langsung ke game), tidak bergantung pada folder ini.
