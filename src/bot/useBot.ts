import { useEffect, useRef, type MutableRefObject } from 'react';
import { BOT, type BotDriver } from './bridge';

/**
 * Memuat bot sebuah game hanya bila alamat halaman memuat ?bot=<seed>.
 * Pada pemakaian biasa, modul bot tidak pernah dimuat.
 */
export function useBotDriver(
  load: () => Promise<{ createBot: (seed: number, skill: number) => BotDriver }>,
): MutableRefObject<BotDriver | null> {
  const ref = useRef<BotDriver | null>(null);
  useEffect(() => {
    if (!BOT.on) return undefined;
    let live = true;
    void load().then((m) => {
      if (live) ref.current = m.createBot(BOT.seed, BOT.skill);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return ref;
}

