import { Schema, model } from 'mongoose';

/** Self-development reading list: why read it, what was learnt, what to do. */
export type BookStatus = 'To read' | 'Reading' | 'Finished';
export const BOOK_STATUSES: BookStatus[] = ['To read', 'Reading', 'Finished'];
export const BOOK_CATEGORIES = [
  'Career', 'Habits', 'Mindset', 'Money', 'Leadership', 'Executive', 'Product', 'Negotiation', 'Business', 'Investing', 'Trading', 'Inspiration',
] as const;

export interface IBook {
  title: string;
  author: string;
  category: string;
  status: BookStatus;
  whyRead?: string;
  keyLessons?: string;
  actionToTake?: string;
  rating?: number | null;
  targetMonth?: string; // YYYY-MM
  startedAt?: Date | null;
  finishedAt?: Date | null;
  order: number;
  createdAt?: Date;
  updatedAt?: Date;
}

const BookSchema = new Schema<IBook>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    author: { type: String, default: '', trim: true, maxlength: 160 },
    category: { type: String, default: 'Mindset', trim: true, maxlength: 40 },
    status: { type: String, enum: BOOK_STATUSES, default: 'To read' },
    whyRead: { type: String, default: '', trim: true, maxlength: 600 },
    keyLessons: { type: String, default: '', trim: true, maxlength: 3000 },
    actionToTake: { type: String, default: '', trim: true, maxlength: 600 },
    rating: { type: Number, default: null, min: 1, max: 5 },
    targetMonth: { type: String, default: '', match: /^(\d{4}-\d{2})?$/ },
    startedAt: { type: Date, default: null },
    finishedAt: { type: Date, default: null },
    order: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const Book = model<IBook>('Book', BookSchema);
