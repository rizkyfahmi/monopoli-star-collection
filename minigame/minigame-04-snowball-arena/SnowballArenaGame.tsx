import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Pause } from 'lucide-react'
import type { MiniGameProps } from '../../src/types'
import { slotColorsFor, seatFor, type Seat } from '../../src/utils/playerSetup'
import { PLAYER_SLOTS, useKeyboardControls } from '../keyboardControls'
import { WinPopup } from '../WinPopup'
import { VirtualJoystick } from '../minigame-09-coin-collector/VirtualJoystick'
import { PauseMenu } from '../minigame-09-coin-collector/PauseMenu'
import '../minigame-09-coin-collector/theme.css'
import { MAX_HP, STEP, createState, update } from './engine'
import { draw } from './render'

const SEAT_CLASS: Record<Seat, string> = {
  'top-left': 'left-3 top-3',
  'top-right': 'right-3 top-3 items-end',
  'bottom-left': 'left-3 bottom-3',
  'bottom-right': 'right-3 bottom-3 items-end',
}
const DEFAULT_SEATS: readonly Seat[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right']

export default function SnowballArenaGame({ players }: MiniGameProps) {
  const colors = slotColorsFor(players)
  const navigate = useNavigate()
  const canvas = useRef<HTMLCanvasElement>(null)
  const state = useRef(createState(players))
  const inputs = useRef(Array.from({ length: 4 }, () => ({ x: 0, y: 0 })))
  const [paused, setPaused] = useState(false)
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  const [volume, setVolume] = useState(0.6)
  const [muted, setMuted] = useState(false)
  const loud = useRef(0)
  loud.current = muted ? 0 : volume
  const [, setFrame] = useState(0)

  useKeyboardControls({
    enabled: !paused,
    playerCount: players,
    onMove: (slot, v) => { inputs.current[PLAYER_SLOTS.indexOf(slot)] = v },
  })

  useEffect(() => {
    const el = canvas.current!
    const c = el.getContext('2d')!
    let raf = 0, last = performance.now(), acc = 0, hits = 0
    let audio: AudioContext | null = null
    const clank = () => {
      if (!loud.current) return
      audio ??= new AudioContext()
      const osc = audio.createOscillator(), gain = audio.createGain(), t = audio.currentTime
      osc.type = 'square'
      osc.frequency.setValueAtTime(420, t); osc.frequency.exponentialRampToValueAtTime(70, t + 0.12)
      gain.gain.setValueAtTime(loud.current * 0.25, t); gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14)
      osc.connect(gain).connect(audio.destination); osc.start(t); osc.stop(t + 0.15)
    }
    const loop = (now: number) => {
      acc += Math.min(0.1, (now - last) / 1000); last = now
      while (acc >= STEP) { if (!pausedRef.current) update(state.current, inputs.current); acc -= STEP }
      if (state.current.hits > hits) clank()
      hits = state.current.hits
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = Math.round(el.clientWidth * dpr), h = Math.round(el.clientHeight * dpr)
      if (el.width !== w || el.height !== h) { el.width = w; el.height = h }
      draw(c, state.current, colors)
      setFrame((n) => n + 1)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    const hide = () => { if (document.hidden) setPaused(true) }
    document.addEventListener('visibilitychange', hide)
    return () => { cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', hide); void audio?.close() }
  }, [])

  const s = state.current
  const size = Math.round(Math.min(130, Math.max(80, Math.min(window.innerWidth, window.innerHeight) * 0.25)))
  const restart = () => { state.current = createState(players); setPaused(false) }
  const clock = Math.max(0, Math.ceil(s.time))

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#075bc0] text-white">
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" />
      <div className="absolute left-1/2 top-2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full bg-black/55 py-1 pl-4 pr-1">
        <span className="text-lg font-bold tabular-nums">{Math.floor(clock / 60)}:{String(clock % 60).padStart(2, '0')}</span>
        <button type="button" aria-label="Jeda" onClick={() => setPaused(true)} className="flex size-11 items-center justify-center rounded-full bg-white/15">
          <Pause className="size-5" aria-hidden />
        </button>
      </div>
      {s.fighters.map((f, i) => {
        const seat = seatFor(`player-${i + 1}`) ?? DEFAULT_SEATS[i]
        return (
        <div key={i} className={`pointer-events-none absolute z-10 flex flex-col gap-1 ${SEAT_CLASS[seat]} ${seat.startsWith('bottom') ? 'flex-col-reverse' : ''}`}>
          <div className="flex items-center gap-1 rounded-full bg-black/55 px-2 py-1" aria-label={`P${i + 1}: HP ${f.hp}, KO ${f.kos}`}>
            <b className="text-xs" style={{ color: colors[i].color }}>P{i + 1}</b>
            {Array.from({ length: MAX_HP }, (_, h) => (
              <span key={h} className="size-2.5 rounded-full" style={{ background: h < f.hp ? colors[i].color : '#475569' }} />
            ))}
            <b className="ml-1 text-xs">KO {f.kos}</b>
          </div>
          <div className="pointer-events-auto">
            <VirtualJoystick
              onChange={(v) => { inputs.current[i] = v }}
              color={colors[i].color} accent={colors[i].color} outline={colors[i].outline}
              size={size} slot={PLAYER_SLOTS[i]} disabled={paused} ariaLabel={`Analog pemain ${i + 1}`}
            />
          </div>
        </div>
        )
      })}
      {s.countdown > 0 && (
        <p className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center text-8xl font-black drop-shadow-lg">
          {Math.ceil(s.countdown)}
        </p>
      )}
      {paused && (
        <PauseMenu volume={volume} muted={muted} onResume={() => setPaused(false)} onMenu={() => navigate('/games')}
          onRestart={restart} onVolumeChange={setVolume} onToggleMute={() => setMuted((m) => !m)} />
      )}
      {s.winners && (
        <WinPopup
          winnerName={s.winners.length > 1 ? 'Seri' : `Pemain ${s.winners[0] + 1}`}
          description={s.winners.map((i) => `P${i + 1}: ${s.fighters[i].kos} KO`).join(', ')}
          onContinue={restart}
        />
      )}
    </div>
  )
}


