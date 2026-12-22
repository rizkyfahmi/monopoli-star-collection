import { LOBBY_TRACK, TRACKS } from './tracks';

/**
 * PETA MUSIK (satu-satunya tempat yang menentukan musik mana diputar di mana)
 * ---------------------------------------------------------------------------
 * 17 musik, masing-masing punya satu tempat khusus:
 *  - musik "lobby"  : hanya di halaman lobby (pilih pemain "/" dan katalog "/games").
 *  - 16 musik game  : hanya di halaman minigame-nya sendiri ("/game/<slug>").
 * Halaman lain (mis. 404, game tidak ditemukan) senyap. Tidak ada musik yang dipakai ulang,
 * dan tidak ada halaman yang jatuh kembali (fallback) ke musik halaman lain.
 */

/** Rute yang termasuk lobby. Hanya di sinilah musik lobby boleh terdengar. */
export const LOBBY_PATHS: readonly string[] = ['/', '/games'];

/** slug minigame -> id musik. Satu musik untuk satu minigame. */
export const GAME_TRACKS: Readonly<Record<string, string>> = {
  'trap-arena': 'trap-arena',
  'fruit-memory': 'fruit-memory',
  'petak-retak': 'petak-retak',
  'snowball-arena': 'snowball-arena',
  'armada-bajak-laut': 'armada-bajak-laut',
  'ruang-kuis': 'ruang-kuis',
  'pirate-sumo': 'pirate-sumo',
  'cannon-island': 'cannon-island',
  'coin-collector': 'coin-collector',
  'ice-drift': 'ice-drift',
  'neon-territory': 'neon-territory',
  'lari-maut': 'lari-maut',
  'pulau-labirin': 'pulau-labirin',
  'hungry-hippos': 'hungry-hippos',
  'gangsing-arena': 'gangsing-arena',
  'lane-switch': 'lane-switch',
};

const normalize = (pathname: string): string => {
  const trimmed = pathname.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
};

/**
 * Musik untuk sebuah halaman, atau null bila halaman itu harus senyap.
 * @param gameReady apakah halaman game benar-benar menampilkan game (game ada dan pemain sudah dipilih).
 */
export function trackForPath(pathname: string, gameReady: (slug: string) => boolean): string | null {
  const path = normalize(pathname);
  if (LOBBY_PATHS.includes(path)) return LOBBY_TRACK;

  const match = /^\/game\/([^/]+)$/.exec(path);
  if (!match) return null;
  const slug = decodeURIComponent(match[1]);
  if (!gameReady(slug)) return null;
  return GAME_TRACKS[slug] ?? null;
}

/** Memeriksa peta: 17 musik, masing-masing tepat satu tempat. Mengembalikan daftar masalah. */
export function validateMusicMap(gameSlugs: readonly string[]): string[] {
  const problems: string[] = [];
  const used = new Map<string, string>();
  used.set(LOBBY_TRACK, 'lobby');

  for (const slug of gameSlugs) {
    const id = GAME_TRACKS[slug];
    if (!id) {
      problems.push(`Minigame "${slug}" belum punya musik.`);
      continue;
    }
    if (!TRACKS[id]) problems.push(`Musik "${id}" untuk "${slug}" tidak ada di tracks.ts.`);
    if (id === LOBBY_TRACK) problems.push(`Minigame "${slug}" memakai musik lobby.`);
    const owner = used.get(id);
    if (owner) problems.push(`Musik "${id}" dipakai ganda: "${owner}" dan "${slug}".`);
    used.set(id, slug);
  }
  for (const id of Object.keys(TRACKS)) {
    if (!used.has(id)) problems.push(`Musik "${id}" tidak ditempatkan di mana pun.`);
  }
  for (const slug of Object.keys(GAME_TRACKS)) {
    if (!gameSlugs.includes(slug)) problems.push(`Peta musik memuat "${slug}" yang bukan minigame.`);
  }
  return problems;
}




