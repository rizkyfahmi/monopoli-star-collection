import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Globe, RotateCcw, TriangleAlert } from 'lucide-react'
import QrCard from './QrCard'
import { buildQrEntries, DEFAULT_QR_BASE_URL, normalizeBaseUrl } from './qrConfig'

/**
 * HALAMAN SEMENTARA untuk tester/tim: 17 QR code (1 menu + 16 minigame).
 * Hapus/pindahkan sebelum rilis final. Lihat README.md di folder ini.
 */
export default function TempQrPage() {
  const entries = useMemo(buildQrEntries, [])
  const [draft, setDraft] = useState(DEFAULT_QR_BASE_URL)
  const [baseUrl, setBaseUrl] = useState(DEFAULT_QR_BASE_URL)
  const invalid = draft.trim() !== '' && normalizeBaseUrl(draft) === null

  const update = (value: string) => {
    setDraft(value)
    const next = normalizeBaseUrl(value)
    if (next) setBaseUrl(next)
  }

  const apply = (value: string) => {
    setDraft(value)
    setBaseUrl(value)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <Link
          to="/games"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-ink-800 px-4 text-sm font-medium active:bg-ink-700"
        >
          <ArrowLeft className="size-4" aria-hidden />
          Katalog
        </Link>
        <h1 className="min-w-0 truncate text-xl font-bold tracking-tight">QR Code Tester</h1>
      </div>

      <div
        role="note"
        className="flex items-start gap-3 rounded-2xl border border-dashed border-star-400/60 bg-star-400/10 px-4 py-3 text-sm text-star-300"
      >
        <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
        <p className="leading-snug">
          <strong className="font-extrabold uppercase tracking-wide">Sementara.</strong> Halaman ini hanya untuk
          tester/tim dan akan dihapus atau dipindah sebelum rilis final.
        </p>
      </div>

      <section aria-label="Alamat situs di dalam QR" className="rounded-2xl border border-ink-700 bg-ink-900 p-4">
        <label htmlFor="qr-base-url" className="text-sm font-semibold">
          Alamat situs di dalam QR
        </label>
        <input
          id="qr-base-url"
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          value={draft}
          onChange={(event) => update(event.target.value)}
          aria-invalid={invalid}
          className="mt-2 h-12 w-full rounded-xl border border-ink-700 bg-ink-950 px-3 font-mono text-sm text-slate-100 focus:border-star-400 focus:outline-none focus:ring-2 focus:ring-star-400/30 aria-[invalid=true]:border-red-400"
        />
        {invalid && (
          <p role="alert" className="mt-1.5 text-xs text-red-400">
            Alamat tidak valid. QR tetap memakai alamat terakhir yang benar: {baseUrl}
          </p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => apply(window.location.origin)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-ink-800 px-3.5 text-xs font-medium active:bg-ink-700"
          >
            <Globe className="size-3.5" aria-hidden />
            Pakai alamat situs ini
          </button>
          <button
            type="button"
            onClick={() => apply(DEFAULT_QR_BASE_URL)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full bg-ink-800 px-3.5 text-xs font-medium active:bg-ink-700"
          >
            <RotateCcw className="size-3.5" aria-hidden />
            Kembalikan bawaan
          </button>
        </div>
        <p className="mt-3 text-xs leading-snug text-slate-500">
          Semua QR di-scan menuju halaman pilih jumlah pemain lebih dulu. Setelah itu QR minigame langsung masuk ke
          game-nya, dan QR menu masuk ke daftar minigame.
        </p>
      </section>

      <p className="text-sm text-slate-400">{entries.length} QR code</p>
      <section aria-label="Daftar QR code" className="grid grid-cols-1 gap-3 min-[460px]:grid-cols-2">
        {entries.map((entry) => (
          <QrCard key={entry.id} entry={entry} baseUrl={baseUrl} />
        ))}
      </section>
    </div>
  )
}

