import type { MiniGame } from '../types'

const normalize = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()

/** Cari berdasarkan nama, deskripsi, dan kata kunci. Judul yang cocok diurutkan lebih dulu. */
export function searchGames(games: MiniGame[], query: string): MiniGame[] {
  const terms = normalize(query).split(/\s+/).filter(Boolean)
  if (terms.length === 0) return games

  const scored = games
    .map((game) => {
      const title = normalize(game.title)
      const rest = normalize([game.description, ...(game.keywords ?? [])].join(' '))
      let score = 0
      for (const t of terms) {
        if (title.includes(t)) score += title.startsWith(t) ? 3 : 2
        else if (rest.includes(t)) score += 1
        else return { game, score: 0 }
      }
      return { game, score }
    })
    .filter((r) => r.score > 0)

  return scored.sort((a, b) => b.score - a.score).map((r) => r.game)
}

