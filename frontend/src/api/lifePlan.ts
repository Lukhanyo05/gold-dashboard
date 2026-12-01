import { api } from './client';

/**
 * API client for the personal life-plan pages: budget + bank statements,
 * debts, milestones / education, and the dream home planner.
 * Kept out of client.ts so the trading API stays easy to read.
 */

// ---------- Budget ----------
export type BudgetItemType = 'Income' | 'Fixed cost' | 'Debt' | 'Living' | 'Savings';
export const BUDGET_ITEM_TYPES: BudgetItemType[] = ['Income', 'Fixed cost', 'Debt', 'Living', 'Savings'];

export interface BudgetItem {
  _id: string;
  name: string;
  type: BudgetItemType;
  amount: number;
  keywords: string[];
  notes?: string;
  order: number;
}

export interface BudgetSummaryRow extends BudgetItem {
  actual: number;
  difference: number;
}

export interface BudgetSummary {
  month: string;
  items: BudgetSummaryRow[];
  plannedIncome: number;
  plannedCosts: number;
  plannedLeftOver: number;
  actualIn: number;
  actualOut: number;
  actualLeftOver: number;
  uncategorisedOut: number;
  uncategorisedCount: number;
  transactionCount: number;
}

export interface BankTransaction {
  _id: string;
  date: string;
  description: string;
  amount: number;
  balance?: number | null;
  budgetItem: string | null;
  manualCategory: boolean;
  source: string;
}

export interface StatementImportResult {
  format: string;
  inserted: number;
  duplicates: number;
  categorised: number;
  uncategorised: number;
  from: string;
  to: string;
  parseErrors: string[];
}

export type BudgetItemInput = {
  name: string;
  type: BudgetItemType;
  amount: number;
  keywords: string[] | string;
  notes?: string;
};

export const getBudgetSummary = (month: string) =>
  api.get<BudgetSummary>('/budget/summary', { params: { month } }).then((r) => r.data);

export const getBudgetItems = () => api.get<BudgetItem[]>('/budget/items').then((r) => r.data);

export const createBudgetItem = (data: BudgetItemInput) =>
  api.post<BudgetItem>('/budget/items', data).then((r) => r.data);

export const updateBudgetItem = (id: string, data: Partial<BudgetItemInput>) =>
  api.patch<BudgetItem>(`/budget/items/${id}`, data).then((r) => r.data);

export const deleteBudgetItem = (id: string) => api.delete(`/budget/items/${id}`).then((r) => r.data);

export const getBankTransactions = (month: string, uncategorised = false) =>
  api
    .get<BankTransaction[]>('/budget/transactions', {
      params: { month, ...(uncategorised ? { uncategorised: 'true' } : {}) },
    })
    .then((r) => r.data);

export const setTransactionCategory = (id: string, budgetItem: string | null) =>
  api.patch<BankTransaction>(`/budget/transactions/${id}`, { budgetItem }).then((r) => r.data);

export const deleteBankTransaction = (id: string) =>
  api.delete(`/budget/transactions/${id}`).then((r) => r.data);

export const recategoriseTransactions = () =>
  api.post<{ checked: number; changed: number }>('/budget/transactions/recategorise').then((r) => r.data);

export async function importBankStatement(file: File): Promise<StatementImportResult> {
  const fd = new FormData();
  fd.append('file', file);
  const { data } = await api.post<StatementImportResult>('/budget/import', fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
}

export const seedBudget = () => api.post('/budget/seed').then((r) => r.data);

// ---------- Debts ----------
export interface Debt {
  _id: string;
  name: string;
  balance: number;
  interestRate: number;
  monthlyPayment: number;
  payFromPayout: number;
  settled: boolean;
  notes?: string;
  leftOwing: number;
  repayment12: number;
  repayment24: number;
  repayment36: number;
  monthlyInterest: number;
}

export type DebtInput = Pick<Debt, 'name' | 'balance' | 'interestRate' | 'monthlyPayment' | 'payFromPayout'> & {
  notes?: string;
  settled?: boolean;
};

export const getDebts = () => api.get<Debt[]>('/budget/debts').then((r) => r.data);
export const createDebt = (data: DebtInput) => api.post<Debt>('/budget/debts', data).then((r) => r.data);
export const updateDebt = (id: string, data: Partial<DebtInput>) =>
  api.patch<Debt>(`/budget/debts/${id}`, data).then((r) => r.data);
export const deleteDebt = (id: string) => api.delete(`/budget/debts/${id}`).then((r) => r.data);

// ---------- Milestones & education ----------
export type MilestoneArea = 'Debt' | 'Money' | 'Career' | 'Education' | 'Augility' | 'Trading' | 'House';
export type MilestoneStatus = 'To do' | 'In progress' | 'Done' | 'Behind';
export const MILESTONE_AREAS: MilestoneArea[] = ['Debt', 'Money', 'Career', 'Education', 'Augility', 'Trading', 'House'];
export const MILESTONE_STATUSES: MilestoneStatus[] = ['To do', 'In progress', 'Done', 'Behind'];

export interface Milestone {
  _id: string;
  area: MilestoneArea;
  title: string;
  targetDate?: string | null;
  status: MilestoneStatus;
  doneAt?: string | null;
  notes?: string;
  provider?: string;
  cost?: number | null;
}

export interface MilestoneStats {
  total: number;
  done: number;
  overdue: number;
  progressPct: number;
  educationCost: number;
  educationPaid: number;
}

export type MilestoneInput = {
  area: MilestoneArea;
  title: string;
  targetDate?: string | null;
  status?: MilestoneStatus;
  notes?: string;
  provider?: string;
  cost?: number | null;
};

export const getMilestones = () =>
  api.get<{ milestones: Milestone[]; stats: MilestoneStats }>('/milestones').then((r) => r.data);
export const createMilestone = (data: MilestoneInput) =>
  api.post<Milestone>('/milestones', data).then((r) => r.data);
export const updateMilestone = (id: string, data: Partial<MilestoneInput>) =>
  api.patch<Milestone>(`/milestones/${id}`, data).then((r) => r.data);
export const deleteMilestone = (id: string) => api.delete(`/milestones/${id}`).then((r) => r.data);
export const seedMilestones = () => api.post('/milestones/seed').then((r) => r.data);

// ---------- Dream homes ----------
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

export interface DreamHome {
  _id: string;
  name: string;
  location?: string;
  price: number;
  depositPct: number;
  interestRate: number;
  termYears: number;
  levies: number;
  feesPct: number;
  savedSoFar: number;
  targetDate?: string | null;
  link?: string;
  notes?: string;
  figures: HomeFigures;
}

export type DreamHomeInput = Partial<Omit<DreamHome, '_id' | 'figures'>>;

export const getHomes = () => api.get<DreamHome[]>('/homes').then((r) => r.data);
export const createHome = (data: DreamHomeInput) => api.post<DreamHome>('/homes', data).then((r) => r.data);
export const updateHome = (id: string, data: DreamHomeInput) =>
  api.patch<DreamHome>(`/homes/${id}`, data).then((r) => r.data);
export const deleteHome = (id: string) => api.delete(`/homes/${id}`).then((r) => r.data);
export const seedHomes = () => api.post('/homes/seed').then((r) => r.data);

// ---------- Helpers ----------
export const rand = (n: number | null | undefined, cents = false) =>
  n == null
    ? '—'
    : `R${n.toLocaleString('en-ZA', {
        minimumFractionDigits: cents ? 2 : 0,
        maximumFractionDigits: cents ? 2 : 0,
      })}`;

export function apiError(e: unknown, fallback = 'Something went wrong'): string {
  const err = e as { response?: { data?: { error?: string } }; message?: string };
  return err?.response?.data?.error ?? err?.message ?? fallback;
}

export function currentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
