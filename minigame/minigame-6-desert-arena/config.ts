/** Logical world dimensions (16 x 9 landscape units). */
export const WORLD_W = 16;
export const WORLD_H = 9;

/** Circular desert arena centered in the logical world. */
export const ARENA_CX = WORLD_W / 2;
export const ARENA_CY = WORLD_H / 2 + 0.05;
export const ARENA_RADIUS = 3.72;
export const FENCE_SIDES = 12;

/** Character & physics tuning. */
export const FIGHTER_RADIUS = 0.44;
export const PLAYER_MAX_SPEED = 4.65;
export const AI_MAX_SPEED = 4.25;

/** Bomb-related constants. */
export const BOMB_FUSE_MIN = 5;
export const BOMB_FUSE_MAX = 10;
export const BOMB_THROW_SPEED = 8;
export const BOMB_RADIUS = 0.18;
export const BOMB_COLOR = '#FFD814';
export const BOMB_DARK = '#EF3B2D';
export const BOMB_LIGHT = '#FF847A';

/** AI behavior. */
export const AI_MIN_HOLD = 1.0;
export const AI_MAX_HOLD = 3.0;

/** Countdown seconds before first bomb activation. */
export const ELIMINATION_MARGIN = 0.12;

export const COUNTDOWN_SECONDS = 3;

/** Seconds of flash when "GO!" appears on screen. */
export const GO_FLASH_SECONDS = 0.85;

export const VOLUME_STORAGE_KEY = 'desert-arena:volume';
export const MUSIC_STORAGE_KEY = 'desert-arena:music';
