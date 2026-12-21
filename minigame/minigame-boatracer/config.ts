/** Boat Racer — Configuration constants */

import type { RacerDef, ModeConfig } from './types';

/** Racer visual definitions */
export const RACER_DEFS: readonly RacerDef[] = [
  {
    id: 'yellow',
    name: 'Kuning',
    hull: '#ffd017',
    hullDark: '#ca8a04',
    hullHighlight: '#fef08a',
    paddle: '#fde047',
    btnId: 'tap-yellow',
  },
  {
    id: 'blue',
    name: 'Biru',
    hull: '#2ec4ff',
    hullDark: '#0369a1',
    hullHighlight: '#bae6fd',
    paddle: '#7dd3fc',
    btnId: 'tap-blue',
  },
  {
    id: 'red',
    name: 'Merah',
    hull: '#ff2a2a',
    hullDark: '#b91c1c',
    hullHighlight: '#fca5a5',
    paddle: '#f87171',
    btnId: 'tap-red',
  },
  {
    id: 'green',
    name: 'Hijau',
    hull: '#2fd135',
    hullDark: '#15803d',
    hullHighlight: '#bbf7d0',
    paddle: '#86efac',
    btnId: 'tap-green',
  },
] as const;

/** Physics constants */
export const TAP_IMPULSE = 0.088;
export const WATER_DRAG = 4.4;
export const MAX_VELOCITY = 0.34;

/** Mode configurations */
export const MODE_CONFIG: Record<string, ModeConfig> = {
  '1p': {
    badge: '1P',
    humans: new Set([2]),
    labels: { 2: 'PEMAIN 1' },
    keyLabels: { 2: 'TAP / SPASI' },
    keyMap: { Space: 2, Enter: 2, ArrowRight: 2, KeyA: 2 },
    keysHint: 'Tekan tombol merah atau <kbd>Spasi</kbd> berulang kali!',
  },
  '2p': {
    badge: '2P',
    humans: new Set([2, 1]),
    labels: { 2: 'P1 MERAH', 1: 'P2 BIRU' },
    keyLabels: { 2: 'A / SPASI', 1: 'L / ENTER' },
    keyMap: { KeyA: 2, Space: 2, KeyL: 1, Enter: 1 },
    keysHint: 'P1 Merah: <kbd>A</kbd>/<kbd>Spasi</kbd> • P2 Biru: <kbd>L</kbd>/<kbd>Enter</kbd>',
  },
  '3p': {
    badge: '3P',
    humans: new Set([2, 1, 0]),
    labels: { 2: 'P1 MERAH', 1: 'P2 BIRU', 0: 'P3 KUNING' },
    keyLabels: { 2: 'Z', 1: 'P', 0: 'Q' },
    keyMap: { KeyZ: 2, KeyP: 1, KeyQ: 0 },
    keysHint: 'P1 Merah: <kbd>Z</kbd> • P2 Biru: <kbd>P</kbd> • P3 Kuning: <kbd>Q</kbd>',
  },
  '4p': {
    badge: '4P',
    humans: new Set([2, 1, 0, 3]),
    labels: { 2: 'P1 MERAH', 1: 'P2 BIRU', 0: 'P3 KUNING', 3: 'P4 HIJAU' },
    keyLabels: { 2: 'Z', 1: 'P', 0: 'Q', 3: 'M' },
    keyMap: { KeyZ: 2, KeyP: 1, KeyQ: 0, KeyM: 3 },
    keysHint: 'P1 Merah: <kbd>Z</kbd> • P2 Biru: <kbd>P</kbd> • P3 Kuning: <kbd>Q</kbd> • P4 Hijau: <kbd>M</kbd>',
  },
};

/** Canvas base dimensions for scenery scaling */
export const BASE_WIDTH = 1280;
export const BASE_HEIGHT = 720;

/** UI element IDs */
export const UI_IDS = {
  canvas: 'race-canvas',
  hudStandings: 'hud-standings',
  countdownOverlay: 'countdown-overlay',
  countdownText: 'countdown-text',
  winnerToast: 'winner-toast',
  winnerToastName: 'winner-toast-name',
  tapHint: 'tap-hint',
  resultsModal: 'results-modal',
  standingsList: 'standings-list',
  winnerAvatar: 'winner-avatar',
  winnerRibbonText: 'winner-ribbon-text',
  btnPlayAgain: 'btn-play-again',
  btnMenu: 'btn-menu',
  menuModal: 'menu-modal',
  btnOpenMenu: 'btn-open-menu',
  modeBadge: 'mode-badge',
  btnStartFromMenu: 'btn-start-from-menu',
  btnSound: 'btn-sound',
  soundIcon: 'sound-icon',
} as const;