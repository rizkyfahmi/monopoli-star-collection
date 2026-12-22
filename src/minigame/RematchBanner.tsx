/** Pengumuman seri, dipakai bersama oleh semua minigame. */
export function RematchBanner({ names }: { names: string[] }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[17%] z-30 flex justify-center px-4">
      <div className="border-y-2 border-ember-400 bg-lava-950/85 px-6 py-2 text-center text-ash-100">
        <p className="font-display text-3xl font-extrabold uppercase leading-none text-ember-300">Seri!</p>
        <p className="mt-1 text-[11px] font-bold uppercase tracking-[0.18em]">
          Rematch {names.join(' vs ')}
        </p>
      </div>
    </div>
  )
}

