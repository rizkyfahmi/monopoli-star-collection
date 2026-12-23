import type { MatchResult } from './types';
import { WinPopup, resolvePlayerColorLabel } from '../WinPopup';

interface WinBoardProps {
  result: MatchResult;
  onRestart: () => void;
  onMenu: () => void;
}

export function WinBoard({ result, onRestart, onMenu }: WinBoardProps) {
  const [best] = result.standings;
  const winnerLabel = resolvePlayerColorLabel(best?.color, best?.name);

  return <WinPopup winnerName={winnerLabel} onMenu={onMenu} onRestart={onRestart} />;
}
