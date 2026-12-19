import { useEffect, useState } from 'react'
import { Download, Loader2, TriangleAlert } from 'lucide-react'
import { buildQrUrl, type QrEntry } from './qrConfig'
import { downloadBlob, makePreviewDataUrl, makePrintablePng } from './qrImage'

interface Props {
  entry: QrEntry
  baseUrl: string
}

/** Satu kartu QR: judul di atas, QR di bawahnya, lalu tombol unduh PNG. */
export default function QrCard({ entry, baseUrl }: Props) {
  const url = buildQrUrl(baseUrl, entry)
  const [preview, setPreview] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [downloadError, setDownloadError] = useState(false)
  const titleId = `qr-title-${entry.id}`

  useEffect(() => {
    let cancelled = false
    setPreview(null)
    setFailed(false)
    makePreviewDataUrl(url)
      .then((dataUrl) => {
        if (!cancelled) setPreview(dataUrl)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [url])

  const download = async () => {
    setBusy(true)
    setDownloadError(false)
    try {
      const blob = await makePrintablePng(entry.title, url)
      downloadBlob(blob, `qr-${entry.id}.png`)
    } catch {
      setDownloadError(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <article
      aria-labelledby={titleId}
      data-qr-id={entry.id}
      className="flex flex-col overflow-hidden rounded-2xl border border-ink-700 bg-ink-900"
    >
      <header className="flex min-h-16 flex-col justify-center gap-1 px-4 py-3">
        <h2 id={titleId} className="line-clamp-2 text-base font-semibold leading-tight">
          {entry.title}
        </h2>
        <p className="text-[11px] font-medium uppercase tracking-wider text-star-400">
          {entry.kind === 'menu' ? 'Menu semua minigame' : 'Minigame'}
        </p>
      </header>

      <div className="px-4">
        <div className="flex aspect-square w-full items-center justify-center rounded-xl bg-white p-2">
          {preview ? (
            <img
              src={preview}
              alt={`QR code ${entry.title}`}
              draggable={false}
              className="size-full select-none object-contain"
            />
          ) : failed ? (
            <span className="flex flex-col items-center gap-1 px-4 text-center text-xs text-slate-600">
              <TriangleAlert className="size-6" aria-hidden />
              QR gagal dibuat
            </span>
          ) : (
            <Loader2 className="size-7 animate-spin text-slate-400" aria-label="Membuat QR code" />
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-3 px-4 pb-4 pt-3">
        <p className="text-xs leading-snug text-slate-400">{entry.note}</p>
        <p className="break-all font-mono text-[11px] leading-snug text-slate-500">{url}</p>
        <button
          type="button"
          onClick={download}
          disabled={!preview || busy}
          className="mt-auto flex min-h-11 items-center justify-center gap-2 rounded-xl bg-star-400 px-4 text-sm font-bold text-ink-950 transition active:scale-[0.97] disabled:bg-ink-800 disabled:text-slate-500"
        >
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Download className="size-4" aria-hidden />}
          Unduh PNG
        </button>
        {downloadError && (
          <p role="alert" className="text-xs text-red-400">
            Gagal membuat berkas PNG. Coba lagi.
          </p>
        )}
      </div>
    </article>
  )
}
