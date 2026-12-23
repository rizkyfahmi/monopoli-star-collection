import type { MatchResult } from './types';
import { WinPopup, resolvePlayerColorLabel } from '../WinPopup';

interface WinBoardProps {
  result: MatchResult;
  onRestart: () => void;
  onMenu: () => void;
}

export function WinBoard({ result, onRestart, onMenu }: WinBoardProps) {
  const winners = result.winners;
  const lead = winners[0];
  const winnerLabel = result.draw
    ? `${winners.map((w) => w.shortName).join(' & ')} SERI!`
    : resolvePlayerColorLabel(lead?.color, lead?.name);

  return <WinPopup winnerName={winnerLabel} onMenu={onMenu} onRestart={onRestart} />;
}
