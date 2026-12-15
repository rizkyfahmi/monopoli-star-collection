import { lazy } from 'react'
import type { MiniGame } from '../types'

/**
 * KATALOG MINI GAME
 * -----------------
 * Tambahkan mini game baru di sini. Lihat src/minigames/README.md untuk caranya.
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
    component: lazy(() => import('../minigames/trap-arena/TrapArenaGame')),
  },
  {
    slug: 'fruit-memory',
    title: 'Fruit Memory Arena',
    description: 'Hafalkan letak buah, lalu berdiri di buah yang tampil di TV terbang.',
    keywords: ['fruit', 'buah', 'memory', 'ingatan', 'tebak gambar', 'tv'],
    minPlayers: 2,
    maxPlayers: 4,
    emoji: '🍉',
    component: lazy(() => import('../minigames/fruit-memory/FruitMemoryGame')),
  },
  {
    slug: 'ice-drift',
    title: 'Ice Drift Race',
    description: 'Balapan adu cepat di sirkuit es super licin! Pembalap pertama yang menyelesaikan 4 putaran menang.',
    keywords: ['balapan', 'es', 'drift', 'sirkuit', 'race', 'ice', 'putaran', 'lap'],
    minPlayers: 2,
    maxPlayers: 4,
    emoji: '🐧',
    component: lazy(() => import('../minigames/ice-drift/IceDriftGame')),
  },
  {
    slug: 'neon-territory',
    title: 'Neon Territory',
    description: 'Kendalikan mobil neonmu, tarik garis untuk mengklaim wilayah, hindari tabrakan dan jejakmu sendiri, serta kuasai arena!',
    keywords: ['wilayah', 'territory', 'paper', 'neon', 'mobil', 'arcade', 'rebut', 'area'],
    minPlayers: 2,
    maxPlayers: 4,
    emoji: '🏎️',
    component: lazy(() => import('../minigames/neon-territory')),
  },
]
