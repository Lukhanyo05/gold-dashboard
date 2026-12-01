import { Schema, model } from 'mongoose';

/**
 * One line of the personal monthly budget (Lukhanyo's own money, not the
 * trading account). `amount` is the PLANNED monthly figure in rand; actual
 * spending comes from imported bank statement lines matched by `keywords`.
 */
export type BudgetItemType = 'Income' | 'Fixed cost' | 'Debt' | 'Living' | 'Savings';
export const BUDGET_ITEM_TYPES: BudgetItemType[] = ['Income', 'Fixed cost', 'Debt', 'Living', 'Savings'];

export interface IBudgetItem {
  name: string;
  type: BudgetItemType;
  amount: number;
  // Lower-case words looked for in a bank statement description to file a
  // transaction under this item (e.g. "mweb", "virgin active").
  keywords: string[];
  notes?: string;
  order: number;
  createdAt?: Date;
  updatedAt?: Date;
}

const BudgetItemSchema = new Schema<IBudgetItem>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    type: { type: String, enum: BUDGET_ITEM_TYPES, required: true },
    amount: { type: Number, required: true, default: 0, min: 0 },
    keywords: { type: [String], default: [] },
    notes: { type: String, default: '', trim: true, maxlength: 500 },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const BudgetItem = model<IBudgetItem>('BudgetItem', BudgetItemSchema);
