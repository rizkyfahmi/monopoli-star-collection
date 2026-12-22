import type { MatchResult } from './types';
import { WinPopup, resolvePlayerColorLabel } from '../WinPopup';

interface WinBoardProps {
  result: MatchResult;
  onRestart: () => void;
  onMenu: () => void;
}

/** Papan pengumuman kemenangan untuk Pengumpul Koin. */
export function WinBoard({ result, onMenu }: WinBoardProps) {
  const winners = result.standings.filter((row) => row.isWinner);
  const lead = winners[0];
  const shared = winners.length > 1;
  const winnerLabel = shared
    ? `${winners.map((row) => row.shortName).join(' & ')} SERI!`
    : resolvePlayerColorLabel(lead?.color, lead?.name);

  return <WinPopup winnerName={winnerLabel} onContinue={onMenu} />;
}

