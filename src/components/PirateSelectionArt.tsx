interface ShipWheelOrnamentProps {
  className?: string
  uid?: string
}

/** Crisp 8-spoke golden cel-shaded captain's ship wheel ornament. */
export function ShipWheelOrnament({ className = 'size-8', uid = 'sw' }: ShipWheelOrnamentProps) {
  const gradId = `wheel-gold-${uid}`
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={className}>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFBEB" />
          <stop offset="32%" stopColor="#FDE047" />
          <stop offset="72%" stopColor="#F59E0B" />
          <stop offset="100%" stopColor="#92400E" />
        </linearGradient>
      </defs>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
        <g key={deg} transform={`rotate(${deg} 32 32)`}>
          <rect
            x="29.4"
            y="3"
            width="5.2"
            height="14"
            rx="2.6"
            fill={`url(#${gradId})`}
            stroke="#3B1503"
            strokeWidth="2.1"
          />
          <circle cx="32" cy="4.8" r="3.2" fill="#FEF08A" stroke="#3B1503" strokeWidth="1.8" />
        </g>
      ))}
      <circle cx="32" cy="32" r="18" fill="none" stroke="#3B1503" strokeWidth="9.5" />
      <circle cx="32" cy="32" r="18" fill="none" stroke={`url(#${gradId})`} strokeWidth="5.5" />
      <circle cx="32" cy="32" r="6.8" fill={`url(#${gradId})`} stroke="#3B1503" strokeWidth="2.4" />
      <circle cx="32" cy="32" r="2.7" fill="#FFFBEB" />
    </svg>
  )
}

interface PlayerChoiceCardFrameProps {
  cardId: number
  selected: boolean
}

/**
 * Ornate double-beveled gold metallic frame + sunburst radial background + wood texture
 * for the 2 / 3 / 4 player selection cards.
 */
export function PlayerChoiceCardFrame({ cardId, selected }: PlayerChoiceCardFrameProps) {
  const goldId = `card-gold-${cardId}`
  const bgId = `card-bg-${cardId}`
  const clipId = `card-clip-${cardId}`

  return (
    <svg
      viewBox="0 0 220 220"
      aria-hidden
      className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
    >
      <defs>
        <linearGradient id={goldId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFBEB" />
          <stop offset="22%" stopColor="#FEF08A" />
          <stop offset="56%" stopColor="#FACC15" />
          <stop offset="86%" stopColor="#EA580C" />
          <stop offset="100%" stopColor="#92400E" />
        </linearGradient>

        {selected ? (
          <radialGradient id={bgId} cx="50%" cy="38%" r="65%">
            <stop offset="0%" stopColor="#FFFDE7" />
            <stop offset="38%" stopColor="#FDE047" />
            <stop offset="78%" stopColor="#FACC15" />
            <stop offset="100%" stopColor="#EAB308" />
          </radialGradient>
        ) : (
          <radialGradient id={bgId} cx="50%" cy="42%" r="68%">
            <stop offset="0%" stopColor="#1761C4" />
            <stop offset="55%" stopColor="#093B87" />
            <stop offset="100%" stopColor="#041F52" />
          </radialGradient>
        )}

        <clipPath id={clipId}>
          <rect x="14" y="14" width="192" height="192" rx="18" />
        </clipPath>
      </defs>

      <rect
        x="3"
        y="3"
        width="214"
        height="214"
        rx="26"
        fill={`url(#${goldId})`}
        stroke="#3B1503"
        strokeWidth="4.5"
      />
      <rect
        x="10"
        y="10"
        width="200"
        height="200"
        rx="21"
        fill="#5C2406"
        stroke="#78350F"
        strokeWidth="2"
      />
      <rect
        x="12"
        y="12"
        width="196"
        height="196"
        rx="19"
        fill={`url(#${goldId})`}
      />
      <rect
        x="15"
        y="15"
        width="190"
        height="190"
        rx="17"
        fill={`url(#${bgId})`}
        stroke="#451A03"
        strokeWidth="2.2"
      />

      <g clipPath={`url(#${clipId})`}>
        {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
          <polygon
            key={deg}
            points="110,110 92,-30 128,-30"
            transform={`rotate(${deg} 110 110)`}
            fill={selected ? 'rgba(255,255,255,0.16)' : 'rgba(56,189,248,0.08)'}
          />
        ))}
        {[58, 108, 158].map((y) => (
          <line
            key={y}
            x1="14"
            y1={y}
            x2="206"
            y2={y}
            stroke={selected ? 'rgba(180,83,9,0.1)' : 'rgba(2,12,32,0.28)'}
            strokeWidth="2"
          />
        ))}
        <path
          d="M 22 24 Q 110 16 198 24 L 198 52 Q 110 38 22 52 Z"
          fill={selected ? 'rgba(255,255,255,0.45)' : 'rgba(147,197,253,0.14)'}
        />
      </g>
    </svg>
  )
}

interface CompassRoseWatermarkProps {
  selected: boolean
}

/** Crisp 8-point nautical compass rose etched inside player choice cards. */
export function CompassRoseWatermark({ selected }: CompassRoseWatermarkProps) {
  const stroke = selected ? 'rgba(255, 255, 255, 0.42)' : 'rgba(56, 189, 248, 0.24)'
  const fillPrimary = selected ? 'rgba(255, 255, 255, 0.34)' : 'rgba(56, 189, 248, 0.22)'

  return (
    <svg
      viewBox="0 0 120 120"
      aria-hidden
      className={`pointer-events-none absolute inset-0 m-auto size-[70%] transition-transform duration-300 ${
        selected ? 'animate-pirate-compass' : 'group-hover:rotate-12'
      }`}
    >
      <circle cx="60" cy="60" r="44" fill="none" stroke={stroke} strokeWidth="2.2" />
      <circle cx="60" cy="60" r="32" fill="none" stroke={stroke} strokeWidth="1.5" />
      <polygon points="60,60 28,28 53,60" fill={fillPrimary} />
      <polygon points="60,60 92,28 60,53" fill={fillPrimary} />
      <polygon points="60,60 92,92 67,60" fill={fillPrimary} />
      <polygon points="60,60 28,92 60,67" fill={fillPrimary} />
      <polygon points="60,6 69,51 60,60 51,51" fill={fillPrimary} stroke={stroke} strokeWidth="1.2" />
      <polygon points="114,60 69,69 60,60 69,51" fill={fillPrimary} stroke={stroke} strokeWidth="1.2" />
      <polygon points="60,114 51,69 60,60 69,69" fill={fillPrimary} stroke={stroke} strokeWidth="1.2" />
      <polygon points="6,60 51,51 60,60 51,69" fill={fillPrimary} stroke={stroke} strokeWidth="1.2" />
    </svg>
  )
}

interface CardWheelDividerProps {
  cardId: number
  selected: boolean
}

/** Bottom decorative diamond-tipped compass spear divider + golden ship wheel inside each card. */
export function CardWheelDivider({ cardId, selected }: CardWheelDividerProps) {
  const spearFill = selected ? '#5C2406' : '#E2E8F0'
  const spearStroke = selected ? '#3B1503' : '#041638'
  const gemFill = selected ? '#FDE047' : '#FFFFFF'

  return (
    <div className="relative z-10 mt-1 flex w-full items-center justify-center gap-0.5 px-3 sm:mt-1.5 sm:gap-1 sm:px-5">
      <svg viewBox="0 0 56 14" aria-hidden className="h-2.5 w-7 shrink-0 sm:h-3 sm:w-11">
        <polygon points="2,7 44,4 44,10" fill={spearFill} stroke={spearStroke} strokeWidth="1.4" />
        <polygon points="48,2 54,7 48,12 42,7" fill={gemFill} stroke={spearStroke} strokeWidth="1.6" />
      </svg>
      <ShipWheelOrnament
        uid={`card-${cardId}`}
        className={`size-5 shrink-0 drop-shadow-[0_2px_3px_rgba(0,0,0,0.45)] transition-transform duration-300 sm:size-7 ${
          selected ? 'rotate-45 group-hover:rotate-90' : 'group-hover:rotate-45'
        }`}
      />
      <svg viewBox="0 0 56 14" aria-hidden className="h-2.5 w-7 shrink-0 sm:h-3 sm:w-11">
        <polygon points="54,7 12,4 12,10" fill={spearFill} stroke={spearStroke} strokeWidth="1.4" />
        <polygon points="8,2 14,7 8,12 2,7" fill={gemFill} stroke={spearStroke} strokeWidth="1.6" />
      </svg>
    </div>
  )
}

interface ContinuePillFrameProps {
  disabled: boolean
}

/** Ornate double-beveled golden capsule CTA button frame. */
export function ContinuePillFrame({ disabled }: ContinuePillFrameProps) {
  return (
    <svg
      viewBox="0 0 780 96"
      preserveAspectRatio="none"
      aria-hidden
      className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
    >
      <defs>
        <linearGradient id="cta-gold-rim" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFFBEB" />
          <stop offset="28%" stopColor="#FEF08A" />
          <stop offset="65%" stopColor="#FACC15" />
          <stop offset="100%" stopColor="#B45309" />
        </linearGradient>
        <linearGradient id="cta-gold-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FEF9C3" />
          <stop offset="30%" stopColor="#FDE047" />
          <stop offset="70%" stopColor="#FACC15" />
          <stop offset="100%" stopColor="#EAB308" />
        </linearGradient>
        <linearGradient id="cta-disabled-body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#475569" />
          <stop offset="100%" stopColor="#1E293B" />
        </linearGradient>
      </defs>

      <rect
        x="3"
        y="3"
        width="774"
        height="90"
        rx="45"
        fill={disabled ? '#334155' : 'url(#cta-gold-rim)'}
        stroke={disabled ? '#0F172A' : '#3B1503'}
        strokeWidth="5"
      />
      <rect
        x="11"
        y="11"
        width="758"
        height="74"
        rx="37"
        fill={disabled ? '#1E293B' : '#78350F'}
      />
      <rect
        x="14"
        y="14"
        width="752"
        height="68"
        rx="34"
        fill={disabled ? 'url(#cta-disabled-body)' : 'url(#cta-gold-body)'}
        stroke={disabled ? '#475569' : '#FFFBEB'}
        strokeOpacity={disabled ? 0.5 : 0.75}
        strokeWidth="2"
      />
      {!disabled && (
        <path
          d="M 46 21 H 734 C 742 21, 746 34, 730 38 C 580 30, 260 30, 52 44 C 34 45, 34 21, 46 21 Z"
          fill="rgba(255, 255, 255, 0.52)"
        />
      )}
    </svg>
  )
}

