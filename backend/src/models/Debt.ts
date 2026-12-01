import { Schema, model } from 'mongoose';

/**
 * A personal debt and the plan to pay it. `payFromPayout` is the part being
 * settled from a lump sum (e.g. the retirement fund payout); whatever is
 * left over is what still has to be repaid monthly.
 */
export interface IDebt {
  name: string;
  balance: number;
  interestRate: number; // annual %, e.g. 27.25
  monthlyPayment: number;
  payFromPayout: number;
  settled: boolean;
  notes?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const DebtSchema = new Schema<IDebt>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    balance: { type: Number, required: true, min: 0 },
    interestRate: { type: Number, required: true, min: 0, max: 100 },
    monthlyPayment: { type: Number, default: 0, min: 0 },
    payFromPayout: { type: Number, default: 0, min: 0 },
    settled: { type: Boolean, default: false },
    notes: { type: String, default: '', trim: true, maxlength: 500 },
  },
  { timestamps: true }
);

export const Debt = model<IDebt>('Debt', DebtSchema);
