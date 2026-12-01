import { Schema, model } from 'mongoose';

/**
 * A home being saved toward (Dainfern, Kyalami, a first step-up home...).
 * Only the inputs are stored; deposit, transfer duty, bond repayment and
 * the income a bank would want are worked out in services/homeMath.ts.
 */
export interface IDreamHome {
  name: string;
  location?: string;
  price: number;
  depositPct: number; // e.g. 10
  interestRate: number; // annual %, e.g. 10.75 (prime)
  termYears: number;
  levies: number; // monthly
  feesPct: number; // legal + bond registration estimate, % of price
  savedSoFar: number;
  targetDate?: Date | null;
  link?: string;
  notes?: string;
  order: number;
  createdAt?: Date;
  updatedAt?: Date;
}

const DreamHomeSchema = new Schema<IDreamHome>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    location: { type: String, default: '', trim: true, maxlength: 120 },
    price: { type: Number, required: true, min: 0 },
    depositPct: { type: Number, default: 10, min: 0, max: 100 },
    interestRate: { type: Number, default: 10.75, min: 0, max: 40 },
    termYears: { type: Number, default: 20, min: 1, max: 30 },
    levies: { type: Number, default: 0, min: 0 },
    feesPct: { type: Number, default: 1.5, min: 0, max: 10 },
    savedSoFar: { type: Number, default: 0, min: 0 },
    targetDate: { type: Date, default: null },
    link: { type: String, default: '', trim: true, maxlength: 500 },
    notes: { type: String, default: '', trim: true, maxlength: 1000 },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const DreamHome = model<IDreamHome>('DreamHome', DreamHomeSchema);
