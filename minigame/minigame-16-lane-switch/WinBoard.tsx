import type { PlayerHudInfo } from './types';
import { WinPopup, resolvePlayerColorLabel } from '../WinPopup';

interface WinBoardProps {
  players: PlayerHudInfo[];
  winnerId: string | null;
  onRestart: () => void;
  onMenu: () => void;
}

export function WinBoard({ players, winnerId, onRestart, onMenu }: WinBoardProps) {
  const winner = players.find((p) => p.id === winnerId) ?? null;
  const winnerLabel = winner
    ? resolvePlayerColorLabel(winner.color, winner.name)
    : 'SERI!';

  return <WinPopup winnerName={winnerLabel} onMenu={onMenu} onRestart={onRestart} />;
}
