import { lazy } from 'react'
import type { MiniGame } from '../types'

/**
 * KATALOG MINI GAME
 * -----------------
 * Tambahkan mini game baru di sini. Kode tiap game ada di folder minigame/<nama-game>/.
 * Halaman utama, pencarian, dan routing akan otomatis menyesuaikan.
 */
export const miniGames: MiniGame[] = [
  {
    slug: 'trap-arena',
    title: 'Trap Arena',
    description: 'Hindari lantai yang runtuh dan meledak. Pemain terakhir yang bertahan menang.',
    keywords: ['trap', 'arena', 'lantai', 'lava', 'jebakan'],
    minPlayers: 2,
    maxPlayers: 4,
    emoji: '🔥',
    component: lazy(() => import('../../minigame/minigame-1-trap-arena/TrapArenaGame')),
  },
  {
    slug: 'fruit-memory',
    title: 'Fruit Memory Arena',
    description: 'Hafalkan letak buah, lalu berdiri di buah yang tampil di TV terbang.',
    keywords: ['fruit', 'buah', 'memory', 'ingatan', 'tebak gambar', 'tv'],
    minPlayers: 2,
    maxPlayers: 4,
    emoji: '🍉',
    component: lazy(() => import('../../minigame/minigame-2-fruit-memory/FruitMemoryGame')),
  },
  {
    slug: 'petak-retak',
    title: 'Arena Petak Retak',
    description: 'Lantai coklat makin retak tiap diinjak. Jangan jatuh ke lubang!',
    keywords: ['petak', 'retak', 'lantai', 'coklat', 'crack', 'arena'],
    minPlayers: 2,
    maxPlayers: 4,
    emoji: '🟫',
    component: lazy(() => import('../../minigame/minigame-3-petak-retak/PetakRetakGame')),
  },
  {
    slug: 'snowball-arena',
    title: 'Arena Bola Salju',
    description: 'Gulung bola salju, lempar lawan, dan dorong mereka keluar arena es!',
    keywords: ['salju', 'snow', 'snowball', 'bola', 'arena', 'dorong', 'lempar'],
    minPlayers: 2,
    maxPlayers: 4,
    emoji: '❄️',
    component: lazy(() => import('../../minigame/minigame-4-snowball-arena/SnowballArenaGame')),
  },
  {
    slug: 'ruang-kuis',
    title: 'Ruang Kuis Maut',
    description: 'Hitung cepat! Berdiri di petak jawaban yang benar sebelum lantai terbuka.',
    keywords: ['kuis', 'quiz', 'matematika', 'hitung', 'soal', 'jurang', 'ledakan'],
    minPlayers: 2,
    maxPlayers: 4,
    emoji: '🧮',
    component: lazy(() => import('../../minigame/minigame-5-ruang-kuis/RuangKuisGame')),
  },
  {
    slug: 'desert-arena',
    title: 'Desert Bomb Arena',
    description: 'Oper-operan bom di arena gurun. Pelempar bom yang tersisa sebagai pemenang terakhir!',
    keywords: ['desert', 'gurun', 'arena', 'bom', 'oper', 'ledakan', 'timer', 'bot', 'ai'],
    minPlayers: 1,
    maxPlayers: 4,
    emoji: '💣',
    component: lazy(() => import('../../minigame/minigame-6-desert-arena/DesertArenaGame')),
  },
  {
    slug: 'ice-drift',
    title: 'Ice Drift Race',
    description: 'Balapan adu cepat di sirkuit es super licin! Pembalap pertama yang menyelesaikan 4 putaran menang.',
    keywords: ['balapan', 'es', 'drift', 'sirkuit', 'race', 'ice', 'putaran', 'lap'],
    minPlayers: 2,
    maxPlayers: 4,
    emoji: '🐧',
    component: lazy(() => import('../../minigame/ice-drift/IceDriftGame')),
  },
  {
    slug: 'neon-territory',
    title: 'Neon Territory',
    description: 'Kendalikan mobil neonmu, tarik garis untuk mengklaim wilayah, hindari tabrakan dan jejakmu sendiri, serta kuasai arena!',
    keywords: ['wilayah', 'territory', 'paper', 'neon', 'mobil', 'arcade', 'rebut', 'area'],
    minPlayers: 2,
    maxPlayers: 4,
    emoji: '🏎️',
    component: lazy(() => import('../../minigame/neon-territory')),
  },
  {
    slug: 'boat-racer',
    title: 'Boat Racer',
    description: 'Balapan kayak di sungai berkelok. Tap berulang untuk mendayung lebih cepat sampai garis finish.',
    keywords: ['perahu', 'boat', 'kayak', 'balapan', 'race', 'dayung', 'tap'],
    minPlayers: 1,
    maxPlayers: 4,
    emoji: '🛶',
    component: lazy(() => import('../../minigame/minigame-boatracer/BoatRacerGame')),
  },
]
