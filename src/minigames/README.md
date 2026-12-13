# Menambah mini game

Ada dua cara. Keduanya didaftarkan di `src/data/miniGames.ts`.

## A. Mini game sebagai komponen React
1. Salin `src/minigames/_template` menjadi `src/minigames/nama-game/`.
2. Edit komponennya (menerima prop `players`).
3. Daftarkan:

```ts
import { lazy } from 'react'

export const miniGames: MiniGame[] = [
  {
    slug: 'nama-game',            // URL: /game/nama-game
    title: 'Nama Game',
    description: 'Deskripsi singkat.',
    keywords: ['kata', 'kunci'],  // opsional, untuk pencarian
    minPlayers: 2,                // opsional
    maxPlayers: 6,                // opsional
    emoji: '🎲',                  // opsional
    component: lazy(() => import('../minigames/nama-game/NamaGame')),
  },
]
```

## B. Mini game berupa halaman HTML sendiri
Taruh file-nya di `public/games/nama-game/index.html`, lalu daftarkan dengan `url`:

```ts
{ slug: 'nama-game', title: 'Nama Game', description: '...', url: '/games/nama-game/index.html' }
```
