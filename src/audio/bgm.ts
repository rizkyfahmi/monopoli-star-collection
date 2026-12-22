import { TRACKS } from './tracks';
import { TrackPlayer } from './player';

/**
 * Pengatur musik latar. Hanya satu lagu yang aktif pada satu waktu:
 * lagu lama dipudarkan sampai senyap, baru lagu baru dimulai dan dipudarkan masuk.
 */
export const CENTRAL_BGM: boolean = true;

const VOLUME_KEY = 'star-collection:bgm-volume';
const FADE_OUT = 0.4;
const FADE_IN = 0.9;
const LOOKAHEAD = 0.35;
const TICK_MS = 100;
const MASTER_LEVEL = 0.55;

interface ActiveTrack {
  id: string;
  player: TrackPlayer;
  gain: GainNode;
  timer: number;
}

const clamp01 = (value: number): number => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

const readVolume = (): number => {
  try {
    const raw = window.localStorage.getItem(VOLUME_KEY);
    if (raw !== null) return clamp01(Number.parseFloat(raw));
  } catch {
    /* penyimpanan bisa tidak tersedia */
  }
  return 0.7;
};

/** Membuat rantai keluaran (master -> kompresor) agar mixing aman dari distorsi. */
export const createBgmChain = (ctx: BaseAudioContext): { input: GainNode; master: GainNode } => {
  const input = ctx.createGain();
  const master = ctx.createGain();
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -16;
  compressor.knee.value = 14;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.2;
  input.connect(master).connect(compressor).connect(ctx.destination);
  return { input, master };
};

class BgmManager {
  private ctx: AudioContext | null = null;
  private input: GainNode | null = null;
  private master: GainNode | null = null;
  private active: ActiveTrack | null = null;
  private wanted: string | null = null;
  private token = 0;
  private starting: number | null = null;
  private volume = 0.7;
  private musicEnabled = true;
  private unlockInstalled = false;
  private volumeLoaded = false;

  /** Meminta lagu tertentu (atau null untuk hening). Aman dipanggil berulang. */
  play(id: string | null): void {
    // Id tidak dikenal berarti senyap. Tidak ada fallback ke musik lobby.
    const target = id && TRACKS[id] ? id : null;
    if (target !== this.wanted) this.musicEnabled = true;
    this.wanted = target;
    this.ensureContext();
    this.apply();
  }

  setVolume(value: number): void {
    this.loadVolume();
    this.volume = clamp01(value);
    try {
      window.localStorage.setItem(VOLUME_KEY, this.volume.toFixed(3));
    } catch {
      /* abaikan */
    }
    this.updateMaster();
  }

  setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    this.updateMaster();
  }

  /** Lagu yang sedang berjalan (untuk pengujian). */
  get current(): string | null {
    return this.active?.id ?? null;
  }

  get state(): { current: string | null; wanted: string | null; running: boolean; volume: number; enabled: boolean } {
    return {
      current: this.active?.id ?? null,
      wanted: this.wanted,
      running: this.ctx?.state === 'running',
      volume: this.volume,
      enabled: this.musicEnabled,
    };
  }

  private loadVolume(): void {
    if (this.volumeLoaded) return;
    this.volumeLoaded = true;
    this.volume = readVolume();
  }

  private ensureContext(): void {
    if (this.ctx || typeof window === 'undefined') return;
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    this.loadVolume();
    try {
      this.ctx = new Ctor();
    } catch {
      this.ctx = null;
      return;
    }
    const chain = createBgmChain(this.ctx);
    this.input = chain.input;
    this.master = chain.master;
    this.master.gain.value = 0;
    this.updateMaster(true);
    this.installUnlock();
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  private installUnlock(): void {
    if (this.unlockInstalled) return;
    this.unlockInstalled = true;
    const events = ['pointerdown', 'touchend', 'keydown', 'click'] as const;
    const handler = (): void => {
      const ctx = this.ctx;
      if (!ctx) return;
      void ctx.resume().then(() => {
        if (ctx.state === 'running') {
          for (const name of events) window.removeEventListener(name, handler, true);
          this.unlockInstalled = false;
          this.apply();
        }
      });
    };
    for (const name of events) window.addEventListener(name, handler, true);
  }

  private onVisibility = (): void => {
    const ctx = this.ctx;
    if (!ctx) return;
    if (document.hidden) void ctx.suspend();
    else void ctx.resume().then(() => this.apply());
  };

  private updateMaster(immediate = false): void {
    if (!this.ctx || !this.master) return;
    const level = this.musicEnabled ? Math.pow(this.volume, 1.6) * MASTER_LEVEL : 0;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    if (immediate) this.master.gain.setValueAtTime(level, now);
    else this.master.gain.setTargetAtTime(level, now, 0.06);
  }

  private apply(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const activeId = this.active?.id ?? null;
    if (this.starting === null && activeId === this.wanted) return;
    this.switchTo(this.wanted);
  }

  private switchTo(id: string | null): void {
    const ctx = this.ctx;
    if (!ctx || !this.input) return;
    const token = ++this.token;
    if (this.starting !== null) {
      window.clearTimeout(this.starting);
      this.starting = null;
    }
    const old = this.active;
    this.active = null;
    if (old) this.fadeOut(old);
    if (id === null) return;
    const begin = (): void => {
      this.starting = null;
      if (token !== this.token || !this.ctx || !this.input) return;
      this.startTrack(id);
    };
    if (old) this.starting = window.setTimeout(begin, FADE_OUT * 1000 + 60);
    else begin();
  }

  private startTrack(id: string): void {
    const ctx = this.ctx;
    const def = TRACKS[id];
    if (!ctx || !this.input || !def) return;
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(1, now + FADE_IN);
    gain.connect(this.input);
    const player = new TrackPlayer(ctx, gain, def, now + 0.06);
    const tick = (): void => player.scheduleUntil(ctx.currentTime + LOOKAHEAD);
    tick();
    const timer = window.setInterval(tick, TICK_MS);
    this.active = { id, player, gain, timer };
  }

  private fadeOut(track: ActiveTrack): void {
    const ctx = this.ctx;
    window.clearInterval(track.timer);
    if (!ctx) return;
    const now = ctx.currentTime;
    track.gain.gain.cancelScheduledValues(now);
    track.gain.gain.setValueAtTime(Math.max(track.gain.gain.value, 0.0001), now);
    track.gain.gain.linearRampToValueAtTime(0.0001, now + FADE_OUT);
    window.setTimeout(() => {
      try {
        track.gain.disconnect();
      } catch {
        /* sudah terlepas */
      }
    }, FADE_OUT * 1000 + 500);
  }
}

export const bgm = new BgmManager();

