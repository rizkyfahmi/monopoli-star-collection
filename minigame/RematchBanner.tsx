/** Pengumuman seri, dipakai bersama oleh semua minigame. */
export function RematchBanner({ names }: { names: string[] }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[15%] z-30 flex justify-center px-3">
      <div className="border-y-2 border-ember-400 bg-lava-950/85 px-[clamp(14px,4cqmin,24px)] py-[clamp(4px,1.2cqmin,8px)] text-center text-ash-100">
        <p className="font-display text-[clamp(1.1rem,4.5cqmin,1.875rem)] font-extrabold uppercase leading-none text-ember-300">Seri!</p>
        <p className="mt-1 text-[clamp(9px,2.2cqmin,11px)] font-bold uppercase tracking-[0.16em]">
          Rematch {names.join(' vs ')}
        </p>
      </div>
    </div>
  )
}
