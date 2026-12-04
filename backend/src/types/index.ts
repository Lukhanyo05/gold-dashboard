import { Types } from 'mongoose';

export type TradeDirection = 'Buy' | 'Sell';
export type TradeResult = 'Win' | 'Loss' | 'Breakeven' | 'Manual' | 'Open';
export type TradeSymbol = 'GOLD' | 'ETHUSD';

/**
 * Plain data shapes — used for creating/updating documents.
 * These do NOT extend Document, so they can be passed around freely.
 */

export interface ITrade {
  tradeNumber: number;
  date: Date;
  symbol: TradeSymbol;
  direction: TradeDirection;
  entry: number;
  stopLoss?: number | null;
  takeProfit?: number | null;
  closePrice?: number | null;
  lotSize: number;
  swapFee: number;
  balanceBefore: number;
  balanceAfter?: number;
  result?: TradeResult;
  rMultiple?: number;
  notes?: string;
  // Journal / discipline fields
  tags?: string[];
  setup?: string | null;
  followedPlan?: boolean | null;
  mistakes?: string[];
  // Optional chart snapshot for this trade, stored as a data: URI
  // (base64) — small enough to keep in Mongo directly, no external
  // storage needed. Size-capped at upload time.
  screenshot?: string | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface IPlaybook {
  name: string;
  description?: string;
  rules: string[];
  color?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface IAccount {
  startingBalance: number;
  currentBalance: number;
  targetBalance: number;
  riskPerTrade: number;
  withdrawalRate: number;
  taxRate: number;
  taxReserve: number;
  totalWithdrawn: number;
  totalDeposited: number;
  // Risk guardrails — 0 or null/undefined means "no limit set". Expressed
  // as a fraction of currentBalance (0.05 = 5%), same convention as
  // riskPerTrade, so they read consistently everywhere.
  maxDailyLossPct?: number | null;
  maxWeeklyLossPct?: number | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export type WithdrawalAllocation = 'Reinvested' | 'Saved' | 'Other';

export interface IWithdrawal {
  date: Date;
  amount: number;
  // 'Adjustment' is a reconciliation to the broker's balance (see
  // POST /withdrawals/sync): it moves the balance by `delta` but is not a
  // deposit or withdrawal, so it never touches totalDeposited/totalWithdrawn.
  type: 'Withdrawal' | 'Deposit' | 'Adjustment';
  // Signed change to the balance, set for every new row (amount is always >= 0).
  delta?: number;
  // 'manual' (typed in), 'broker-sync' or 'mt5-import'.
  source?: string;
  // Stable id of a row imported from a broker report, so re-importing the
  // same report never records the same deposit or withdrawal twice.
  externalKey?: string;
  taxReserve: number;
  notes?: string;
  // Only meaningful for type: 'Withdrawal' — where the money actually went,
  // for a simple treasury/allocation view. Optional so existing rows and
  // deposits don't need one.
  allocation?: WithdrawalAllocation | null;
  createdAt?: Date;
}

export type GoalType = 'Balance' | 'WinRate' | 'ProfitFactor' | 'Custom';

export interface IDailyJournal {
  date: string; // YYYY-MM-DD, one entry per calendar day
  mood: number | null; // 1-5, 1 = worst, 5 = best; null = not rated
  note: string;
  createdAt?: Date;
  updatedAt?: Date;
}

export type VisionItemType = 'quote' | 'idea' | 'belief' | 'diagram';
export type VisionColor = 'paper' | 'gold' | 'sage' | 'clay' | 'slate' | 'plum';

export interface IVisionStep {
  text: string;
  done: boolean;
}

// One collection for everything pinned to the vision board. Which fields
// matter depends on `type`:
//  - quote:   text (+ source, "Me" by default)
//  - idea:    title (the wish), text (best outcome), obstacle, plan, steps
//  - belief:  text (the statement), reframeOf (the old thought it replaces)
//  - diagram: title, shapes
export interface IVisionItem {
  type: VisionItemType;
  title: string;
  text: string;
  source: string;
  obstacle: string;
  plan: string;
  steps: IVisionStep[];
  shapes: unknown[];
  reframeOf: string;
  color: VisionColor;
  pinned: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export type InnerTalkMode = 'block' | 'after-loss' | 'pre-trade' | 'pep-talk' | 'free';

export interface IInnerTalkLine {
  who: 'wiser' | 'critic' | 'me';
  text: string;
}

export interface IInnerTalk {
  mode: InnerTalkMode;
  transcript: IInnerTalkLine[];
  thought: string;
  reframe: string;
  nextAction: string;
  moodBefore: number | null; // 1-5
  moodAfter: number | null;  // 1-5
  beliefBefore: number | null; // 0-100, how strongly the old thought was believed
  beliefAfter: number | null;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface IGoal {
  label: string;
  type: GoalType;
  targetValue: number;
  startValue: number;
  targetDate?: Date | null;
  achieved?: boolean;
  achievedAt?: Date | null;
  createdAt?: Date;
  updatedAt?: Date;
}