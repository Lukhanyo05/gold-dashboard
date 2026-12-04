import type { Trade } from '../api/client';

export type Outcome = 'Win' | 'Loss' | 'Breakeven' | 'Open';

/** Profit of a closed trade after swap, the same figure the backend uses. */
export function pnlOf(t: Trade): number | null {
  return t.balanceAfter == null ? null : t.balanceAfter - t.balanceBefore;
}

/**
 * Win, Loss, Breakeven or Open for a trade. Trades closed by hand used to be
 * saved as "Manual", which hid them from every win-rate figure. They are
 * classified here by their profit, so old data is counted correctly even
 * before the one-time backend script (scripts/reclassifyResults.ts) has run.
 */
export function outcomeOf(t: Trade): Outcome {
  if (t.result === 'Open') return 'Open';
  if (t.result === 'Win' || t.result === 'Loss' || t.result === 'Breakeven') return t.result;
  const pnl = pnlOf(t);
  if (pnl == null) return 'Open';
  return Math.abs(pnl) < 0.5 ? 'Breakeven' : pnl > 0 ? 'Win' : 'Loss';
}

export interface WinLoss {
  wins: number;
  losses: number;
  breakevens: number;
  /** wins / (wins + losses) as a percentage, or null if no decided trades yet */
  rate: number | null;
}

/** Win rate counts decided trades only: breakevens are neither a win nor a loss. */
export function winLoss(trades: Trade[]): WinLoss {
  let wins = 0;
  let losses = 0;
  let breakevens = 0;
  for (const t of trades) {
    const o = outcomeOf(t);
    if (o === 'Win') wins++;
    else if (o === 'Loss') losses++;
    else if (o === 'Breakeven') breakevens++;
  }
  return { wins, losses, breakevens, rate: wins + losses > 0 ? (wins / (wins + losses)) * 100 : null };
}
