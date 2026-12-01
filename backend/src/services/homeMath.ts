/**
 * Money maths for the personal planning pages (budget, debts, dream home).
 * All amounts are South African rand.
 */

/**
 * SARS transfer duty on a residential purchase, using the table in force
 * from 1 April 2025 (unchanged in the 2026 Budget). Check this against
 * sars.gov.za each year — National Treasury adjusts it from time to time.
 */
const TRANSFER_DUTY_BANDS: { from: number; base: number; rate: number }[] = [
  { from: 0, base: 0, rate: 0 },
  { from: 1_210_000, base: 0, rate: 0.03 },
  { from: 1_663_800, base: 13_614, rate: 0.06 },
  { from: 2_329_300, base: 53_544, rate: 0.08 },
  { from: 2_994_800, base: 106_784, rate: 0.11 },
  { from: 13_310_000, base: 1_241_456, rate: 0.13 },
];

export function transferDuty(price: number): number {
  if (!(price > 0)) return 0;
  let band = TRANSFER_DUTY_BANDS[0];
  for (const b of TRANSFER_DUTY_BANDS) {
    if (price > b.from) band = b;
  }
  return round2(band.base + (price - band.from) * band.rate);
}

/** Level monthly repayment on a loan (standard amortisation formula). */
export function monthlyRepayment(principal: number, annualRatePct: number, months: number): number {
  if (!(principal > 0) || !(months > 0)) return 0;
  const r = annualRatePct / 100 / 12;
  if (r === 0) return round2(principal / months);
  return round2((principal * r) / (1 - Math.pow(1 + r, -months)));
}

// Banks in South Africa generally want the bond repayment to be no more
// than about 30% of gross monthly income.
const AFFORDABILITY_RATIO = 0.3;

export interface HomeInputs {
  price: number;
  depositPct: number;
  interestRate: number;
  termYears: number;
  levies: number;
  feesPct: number;
  savedSoFar: number;
}

export interface HomeFigures {
  deposit: number;
  transferDuty: number;
  fees: number;
  cashNeeded: number;
  loanAmount: number;
  monthlyBond: number;
  monthlyHousingCost: number;
  grossIncomeNeeded: number;
  savedPct: number;
  stillToSave: number;
}

export function homeFigures(h: HomeInputs): HomeFigures {
  const deposit = round2(h.price * (h.depositPct / 100));
  const duty = transferDuty(h.price);
  const fees = round2(h.price * (h.feesPct / 100));
  const cashNeeded = round2(deposit + duty + fees);
  const loanAmount = round2(Math.max(0, h.price - deposit));
  const monthlyBond = monthlyRepayment(loanAmount, h.interestRate, h.termYears * 12);
  const monthlyHousingCost = round2(monthlyBond + (h.levies || 0));
  const grossIncomeNeeded = round2(monthlyBond / AFFORDABILITY_RATIO);
  const savedPct = cashNeeded > 0 ? Math.min(100, Math.round((h.savedSoFar / cashNeeded) * 1000) / 10) : 0;
  const stillToSave = round2(Math.max(0, cashNeeded - h.savedSoFar));
  return {
    deposit,
    transferDuty: duty,
    fees,
    cashNeeded,
    loanAmount,
    monthlyBond,
    monthlyHousingCost,
    grossIncomeNeeded,
    savedPct,
    stillToSave,
  };
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
