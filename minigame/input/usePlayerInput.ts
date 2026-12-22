import { useEffect, useRef } from 'react';
import { PlayerInputController } from './controller';
import type { PlayerSlot, UsePlayerInputOptions } from './types';

const isTyping = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable;
};

/**
 * Hook input bersama: keyboard global per slot + analog sentuh lewat controller yang sama.
 * Mengembalikan `PlayerInputController`; sambungkan `VirtualJoystick.onChange` ke
 * `input.setAnalog(playerId, vector)` dan (bila ada) tombol aksi ke `setAnalogAction`.
 */
export function usePlayerInput(options: UsePlayerInputOptions): PlayerInputController {
  const controllerRef = useRef<PlayerInputController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = new PlayerInputController(options.playerCount, options.enabled);
  }
  const controller = controllerRef.current;
  controller.setPlayerCount(options.playerCount);
  controller.setActionKeys(options.actionKeys);
  controller.setCallbacks({
    onMove: options.onMove,
    onAction: options.onAction,
    onActionPress: options.onActionPress,
    onActivity: options.onActivity,
  });

  useEffect(() => {
    controller.setEnabled(options.enabled);
  }, [controller, options.enabled]);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping(event.target)) return;
      if (!controller.isBoundFor(event.code)) return;
      event.preventDefault();
      controller.handleKeyDown(event.code);
    };
    const up = (event: KeyboardEvent) => {
      controller.handleKeyUp(event.code);
    };
    const blur = () => controller.reset();
    const visibility = () => {
      if (document.hidden) controller.reset();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
      document.removeEventListener('visibilitychange', visibility);
      controller.reset();
    };
  }, [controller]);

  return controller;
}

export type { PlayerSlot };

