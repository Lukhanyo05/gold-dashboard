import { Schema, model, Types } from 'mongoose';

/**
 * One line from an imported bank statement. `amount` is signed: money in is
 * positive, money out is negative. `importKey` is a fingerprint of
 * date + amount + description so re-importing the same statement (or an
 * overlapping one) never creates duplicates.
 */
export interface IBankTransaction {
  date: Date;
  description: string;
  amount: number;
  balance?: number | null;
  budgetItem?: Types.ObjectId | null;
  // true once the person picked the category by hand, so automatic
  // re-categorising never overwrites their choice.
  manualCategory: boolean;
  source: string;
  importKey: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const BankTransactionSchema = new Schema<IBankTransaction>(
  {
    date: { type: Date, required: true, index: true },
    description: { type: String, required: true, trim: true, maxlength: 300 },
    amount: { type: Number, required: true },
    balance: { type: Number, default: null },
    budgetItem: { type: Schema.Types.ObjectId, ref: 'BudgetItem', default: null },
    manualCategory: { type: Boolean, default: false },
    source: { type: String, default: '', maxlength: 120 },
    importKey: { type: String, required: true, unique: true },
  },
  { timestamps: true }
);

export const BankTransaction = model<IBankTransaction>('BankTransaction', BankTransactionSchema);
