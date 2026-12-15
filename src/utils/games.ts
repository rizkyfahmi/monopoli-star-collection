import { miniGames } from '../data/miniGames'
import type { MiniGame } from '../types'

export const findGame = (slug: string | undefined): MiniGame | undefined =>
  miniGames.find((g) => g.slug === slug)

export function playerRangeLabel(game: MiniGame): string | null {
  const { minPlayers: min, maxPlayers: max } = game
  if (min && max) return min === max ? `${min} pemain` : `${min}–${max} pemain`
  if (min) return `Min. ${min} pemain`
  if (max) return `Maks. ${max} pemain`
  return null
}

export function supportsPlayers(game: MiniGame, players: number): boolean {
  return (!game.minPlayers || players >= game.minPlayers) && (!game.maxPlayers || players <= game.maxPlayers)
}

