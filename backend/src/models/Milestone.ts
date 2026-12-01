import { Schema, model } from 'mongoose';

/**
 * Life-plan milestones: debt, money, career, education, Augility, trading
 * and the house. Education rows also carry a provider and an approximate
 * cost so the study budget can be tracked on the same list.
 */
export type MilestoneArea = 'Debt' | 'Money' | 'Career' | 'Education' | 'Augility' | 'Trading' | 'House';
export type MilestoneStatus = 'To do' | 'In progress' | 'Done' | 'Behind';

export const MILESTONE_AREAS: MilestoneArea[] = ['Debt', 'Money', 'Career', 'Education', 'Augility', 'Trading', 'House'];
export const MILESTONE_STATUSES: MilestoneStatus[] = ['To do', 'In progress', 'Done', 'Behind'];

export interface IMilestone {
  area: MilestoneArea;
  title: string;
  targetDate?: Date | null;
  status: MilestoneStatus;
  doneAt?: Date | null;
  notes?: string;
  provider?: string;
  cost?: number | null; // rand, approximate
  createdAt?: Date;
  updatedAt?: Date;
}

const MilestoneSchema = new Schema<IMilestone>(
  {
    area: { type: String, enum: MILESTONE_AREAS, required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    targetDate: { type: Date, default: null },
    status: { type: String, enum: MILESTONE_STATUSES, default: 'To do' },
    doneAt: { type: Date, default: null },
    notes: { type: String, default: '', trim: true, maxlength: 500 },
    provider: { type: String, default: '', trim: true, maxlength: 120 },
    cost: { type: Number, default: null },
  },
  { timestamps: true }
);

export const Milestone = model<IMilestone>('Milestone', MilestoneSchema);
