import pirateMonopoliLogo from '../assets/pirate-monopoli-logo.png'

/**
 * Logo HD Monopoli Star Collection dengan efek apung laut, cahaya keemasan, kilau diagonal tersinkron mask, dan bintang berkilau.
 */
function SparkleStar({ className, delay }: { className: string; delay: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      style={{ animationDelay: delay }}
      className={`pirate-sparkle pointer-events-none absolute ${className}`}
    >
      <path
        d="M 12 0 L 14.6 9.4 L 24 12 L 14.6 14.6 L 12 24 L 9.4 14.6 L 0 12 L 9.4 9.4 Z"
        fill="#FFFBEB"
        stroke="#FACC15"
        strokeWidth="1.1"
      />
    </svg>
  )
}

export function PirateCatalogLogo() {
  return (
    <div className="relative inline-flex shrink-0 select-none items-center">
      {/* Aura cahaya hangat keemasan di belakang logo */}
      <div
        aria-hidden
        className="pirate-logo-aura pointer-events-none absolute inset-x-2 bottom-1 top-3 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(254,240,138,0.5)_0%,rgba(56,189,248,0.18)_48%,transparent_75%)] blur-md"
      />

      {/* Wrapper apung + interaksi hover/press */}
      <div className="pirate-logo-float relative h-[42px] w-[108px] transition-transform duration-200 group-hover:scale-[1.045] group-active:scale-95 min-[375px]:h-[52px] min-[375px]:w-[138px] sm:h-[76px] sm:w-[201px] lg:h-[88px] lg:w-[232px] xl:h-[98px] xl:w-[259px]">
        <img
          src={pirateMonopoliLogo}
          alt="Monopoli Star Collection"
          draggable={false}
          className="h-full w-full select-none object-contain"
        />

        {/* Kilau cahaya metalik diagonal yang di-mask tepat mengikuti siluet logo */}
        <div
          aria-hidden
          style={{
            WebkitMaskImage: `url(${pirateMonopoliLogo})`,
            maskImage: `url(${pirateMonopoliLogo})`,
            WebkitMaskSize: 'contain',
            maskSize: 'contain',
            WebkitMaskRepeat: 'no-repeat',
            maskRepeat: 'no-repeat',
            WebkitMaskPosition: 'center',
            maskPosition: 'center',
          }}
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div className="pirate-logo-sheen-beam h-full w-[42%] bg-gradient-to-r from-transparent via-white/75 to-transparent" />
        </div>

        {/* Kilauan bintang di titik koin emas, puncak huruf, dan pita */}
        <SparkleStar className="left-[23.5%] top-[30%] size-3.5 sm:size-4 lg:size-[18px]" delay="0s" />
        <SparkleStar className="right-[10%] top-[34%] size-3 sm:size-3.5 lg:size-4" delay="0.9s" />
        <SparkleStar className="left-[53%] top-[24%] size-2.5 sm:size-3 lg:size-3.5" delay="1.65s" />
        <SparkleStar className="left-[18.5%] bottom-[13%] size-2.5 sm:size-3 lg:size-3.5" delay="2.1s" />
      </div>
    </div>
  )
}

/** Ikon rumah cel-shaded dengan outline cokelat gelap & gradasi emas-jingga serasi dengan pil perkamen. */
export function PirateHomeIcon({ className = 'size-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 36 34" aria-hidden className={className}>
      <defs>
        <linearGradient id="pirate-home-roof" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#EF4444" />
          <stop offset="100%" stopColor="#991B1B" />
        </linearGradient>
        <linearGradient id="pirate-home-wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FEF08A" />
          <stop offset="55%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#D97706" />
        </linearGradient>
      </defs>
      {/* Badan rumah */}
      <path
        d="M 7.5 16.5 L 18 8 L 28.5 16.5 V 29.5 Q 28.5 31 27 31 H 9 Q 7.5 31 7.5 29.5 Z"
        fill="url(#pirate-home-wall)"
        stroke="#2C1002"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      {/* Pintu lengkung cokelat */}
      <path
        d="M 14.2 31 V 22.5 A 3.8 3.8 0 0 1 21.8 22.5 V 31 Z"
        fill="#7C2D12"
        stroke="#2C1002"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {/* Atap lancip */}
      <path
        d="M 3 17 L 18 4.2 L 33 17 L 30.2 20 L 18 9.6 L 5.8 20 Z"
        fill="url(#pirate-home-roof)"
        stroke="#2C1002"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
    </svg>
  )
}

