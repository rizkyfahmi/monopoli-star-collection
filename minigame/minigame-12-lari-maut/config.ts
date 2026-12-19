import type { StartPolicy } from '../startSequence';
import type { PlayerId } from './types';

/** Angka keseimbangan Lari Maut. Satuan: piksel dunia (tinggi jalur = WORLD_H). */

export const WORLD_H = 360;
export const TRACK_TOP = 34;
export const TRACK_BOTTOM = WORLD_H - 34;
export const PLAYER_RADIUS = 13;
/**
 * Kecepatan pemain (px/detik). 185 terlalu cepat; 96 px/detik = 2,4 "unit" (1 unit = 40 px,
 * tinggi dunia 360 px = 9 unit), sama dengan versi Lari Maut yang sudah disetel.
 */
export const PLAYER_SPEED = 96;

/** Satuan bantu: 1 unit = 40 px = 1 meter pada penghitung jarak. */
export const UNIT = 40;

/** Kamera menggulung ke kanan dan SELALU bergerak; raksasa terkunci pada kamera (lihat engine). */
export const CAMERA_START_SPEED = 80;
export const CAMERA_ACCEL = 3;
/** Kamera hanya boleh ditarik pemain terdepan secepat pemain itu sendiri. */
export const CAMERA_MAX_SPEED = PLAYER_SPEED;
/** Kecepatan paksa kamera = kecepatan raksasa x faktor ini (sedikit di bawah kecepatan pemain). */
export const CAMERA_MIN_FACTOR = 0.86;
/** Pemain terdepan menarik kamera bila melewati titik ini (pecahan lebar layar dari kiri). */
export const CAMERA_LEAD = 0.58;
/** Selama jeda awal kamera mulai pelan (30% -> 100%) supaya langkah raksasa tidak berhenti total. */
export const GRACE_MS = 1500;
/** Setelah detik ini raksasa makin cepat (kamera ikut), sampai bonus maksimal. */
export const MONSTER_LATE_START_SECONDS = 35;
export const MONSTER_LATE_ACCEL = 1.2;
export const MONSTER_LATE_MAX_BONUS = 56;
/** Seberapa cepat raksasa mengikuti pemain terdekat secara vertikal (px/detik). */
export const MONSTER_FOLLOW_Y = 90;

/**
 * Raksasa terkunci pada kamera: yang bergerak hanya kamera dan tanah, raksasa sendiri hanya
 * memainkan animasi berjalan. 80% lebar badannya (elips berjari-jari MONSTER_BODY_RX) terlihat
 * dari tepi kiri layar, sisanya di luar layar; ia tidak pernah bisa maju lebih jauh.
 */
export const MONSTER_BODY_RX = 62;
export const MONSTER_VISIBLE_FRACTION = 0.8;
export const MONSTER_VISIBLE = MONSTER_BODY_RX * 2 * MONSTER_VISIBLE_FRACTION;
/** Pusat raksasa berada sejauh ini di KANAN tepi kiri layar. */
export const MONSTER_OFFSET = MONSTER_VISIBLE - MONSTER_BODY_RX;
/** Tangan raksasa menjangkau sejauh ini dari pusatnya; masuk jangkauan + sejajar = diterkam. */
export const MONSTER_REACH = 90;
export const MONSTER_HALF_H = 66;
export const LEFT_EDGE_MARGIN = 14;
/** Jarak tempuh dihitung per 40 piksel = 1 meter. */
export const PIXELS_PER_METER = UNIT;

export const COUNTDOWN_SECONDS = 3;
/** Garis "10 m": ujung area start. Gerbang pertama berdiri tepat di garis ini. */
export const START_LINE_X = 10 * PIXELS_PER_METER;
/** Selama hitung mundur pemain bebas berjalan, mentok di garis 10 m. */
export const COUNTDOWN_MAX_X = START_LINE_X - PLAYER_RADIUS;
/**
 * Pengecualian start untuk "Lari dari Raksasa": pada "3", "2", "1" karakter sudah boleh digerakkan
 * ke mana saja, tetapi tidak boleh melewati garis 10 m (COUNTDOWN_MAX_X). Setelah "GO" batas
 * ini dilepas. Semua minigame lain memakai 'locked'.
 */
export const START_POLICY: StartPolicy = 'free-until-line';
/** Posisi awal pemain (dari tepi kiri kamera) di area start. */
export const SPAWN_AHEAD = 256;
export const FIRST_OBSTACLE_AHEAD = START_LINE_X;
export const SPAWN_STAGGER = 36;

/**
 * Bantuan mengejar untuk pemain yang tertinggal dari yang terdepan: kecepatan bertambah
 * hingga CATCHUP_MAX_BONUS, dan batas jarak ke raksasa boleh melebar lagi pelan-pelan,
 * tetapi tidak pernah melebihi batas pemain di depannya.
 */
export const CATCHUP_MIN_BEHIND = 24;
export const CATCHUP_FULL_BEHIND = 140;
export const CATCHUP_MAX_BONUS = 0.18;
export const CATCHUP_RECOVER = 28;

export const VOLUME_STORAGE_KEY = 'lari-maut:volume';
export const MUSIC_STORAGE_KEY = 'lari-maut:music';

export interface PlayerBlueprint {
  id: PlayerId;
  name: string;
  shortName: string;
  color: string;
  deepColor: string;
  outline: string;
}

export const PLAYER_BLUEPRINTS: readonly PlayerBlueprint[] = [
  { id: 'player-1', name: 'Player 1', shortName: 'P1', color: '#FACC15', deepColor: '#A16207', outline: '#FEF9C3' },
  { id: 'player-2', name: 'Player 2', shortName: 'P2', color: '#3B82F6', deepColor: '#1D4ED8', outline: '#DBEAFE' },
  { id: 'player-3', name: 'Player 3', shortName: 'P3', color: '#EF4444', deepColor: '#B91C1C', outline: '#FEE2E2' },
  { id: 'player-4', name: 'Player 4', shortName: 'P4', color: '#22C55E', deepColor: '#15803D', outline: '#DCFCE7' },
];

export const PLAYER_IDS: readonly PlayerId[] = PLAYER_BLUEPRINTS.map((p) => p.id);




/** Kecepatan dasar raksasa pada detik ke-`seconds` (sama dengan pemain, lalu menanjak). */
export const monsterSpeedAt = (seconds: number): number =>
  PLAYER_SPEED + Math.min(MONSTER_LATE_MAX_BONUS, Math.max(0, seconds - MONSTER_LATE_START_SECONDS) * MONSTER_LATE_ACCEL);
