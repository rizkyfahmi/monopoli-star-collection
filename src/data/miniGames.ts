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
    slug: 'prison-escape',
    title: 'Prison Escape',
    description: 'Menyelinap dari sorotan senter penjaga dan laser, kumpulkan 2 kunci emas, lalu buka pintu keluar warnamu!',
    keywords: ['penjara', 'prison', 'escape', 'kabur', 'kunci', 'stealth', 'polisi', 'labirin'],
    minPlayers: 2,
    maxPlayers: 4,
    emoji: '🔑',
    component: lazy(() => import('../../minigame/prison-escape/PrisonEscapeGame')),
  },
  {
    slug: 'hungry-hippos',
    title: 'Hungry Hippos',
    description: 'Adu cepat melahap kelereng di kolam! Tangkap bola emas (+5), hindari bola bom (-3 & beku), dan jaga staminamu!',
    keywords: ['hippo', 'kuda nil', 'hungry', 'kelereng', 'bola', 'makan', 'kolam', 'frenzy'],
    minPlayers: 2,
    maxPlayers: 4,
    emoji: '🦛',
    component: lazy(() => import('../../minigame/hungry-hippos/HungryHipposGame')),
  },
]
