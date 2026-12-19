import { Link } from 'react-router-dom'
import { ChevronRight, QrCode } from 'lucide-react'
import { TEMP_QR_PATH } from './routes'

/** TOMBOL SEMENTARA menuju halaman QR. Hapus sebelum rilis final. */
export default function TempQrButton() {
  return (
    <Link
      to={TEMP_QR_PATH}
      className="flex items-center gap-3 rounded-2xl border border-dashed border-star-400/60 bg-star-400/10 px-4 py-3 active:bg-star-400/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-star-400"
    >
      <QrCode className="size-6 shrink-0 text-star-300" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2 text-sm font-semibold text-star-300">
          QR Code untuk Tester
          <span className="rounded bg-star-400 px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-ink-950">
            Sementara
          </span>
        </span>
        <span className="mt-0.5 block text-xs leading-snug text-slate-400">
          Khusus tester/tim. Akan dihapus atau dipindah sebelum rilis final.
        </span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-star-300" aria-hidden />
    </Link>
  )
}
