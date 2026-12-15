import { Smartphone } from 'lucide-react'
import { isDeviceSideways, useViewportValue } from '../utils/orientation'

/** Halaman di luar minigame dipakai dalam posisi potret di HP/tablet. */
export default function PortraitNotice() {
  const sideways = useViewportValue(isDeviceSideways)
  if (!sideways) return null
  return (
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-ink-950 p-6 text-center">
      <Smartphone className="size-14 text-star-400" aria-hidden />
      <h2 className="text-2xl font-bold">Tegakkan perangkatmu</h2>
      <p className="max-w-xs text-sm text-slate-400">Halaman ini dipakai dalam posisi potret.</p>
    </div>
  )
}

