import { Schema, model } from 'mongoose';
import { ACTION_CATEGORIES, type ActionCategory } from './Career';

/**
 * A job ad worth keeping: how well it fits, where the gaps are, and what
 * happened with it. Gaps can be pushed into the development plan
 * (DevAction) so the next similar role is an easier yes.
 */
export type OpportunityStatus = 'Saved' | 'Applied' | 'Interview' | 'Offer' | 'Rejected' | 'Skipped';
export const OPPORTUNITY_STATUSES: OpportunityStatus[] = ['Saved', 'Applied', 'Interview', 'Offer', 'Rejected', 'Skipped'];
export type Workplace = 'Remote' | 'Hybrid' | 'On-site';
export const WORKPLACES: Workplace[] = ['Remote', 'Hybrid', 'On-site'];

export interface IGap {
  category: ActionCategory;
  title: string;
  detail?: string;
}

export interface IOpportunity {
  title: string;
  company: string;
  location?: string;
  workplace: Workplace;
  link?: string;
  salaryNote?: string;
  status: OpportunityStatus;
  fitScore?: number | null; // 0-100, your own estimate
  matches: string[];
  gaps: IGap[];
  notes?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

const GapSchema = new Schema<IGap>(
  {
    category: { type: String, enum: ACTION_CATEGORIES, default: 'Skill' },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    detail: { type: String, default: '', trim: true, maxlength: 600 },
  },
  { _id: false }
);

const OpportunitySchema = new Schema<IOpportunity>(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    company: { type: String, default: '', trim: true, maxlength: 120 },
    location: { type: String, default: '', trim: true, maxlength: 120 },
    workplace: { type: String, enum: WORKPLACES, default: 'On-site' },
    link: { type: String, default: '', trim: true, maxlength: 500 },
    salaryNote: { type: String, default: '', trim: true, maxlength: 200 },
    status: { type: String, enum: OPPORTUNITY_STATUSES, default: 'Saved' },
    fitScore: { type: Number, default: null, min: 0, max: 100 },
    matches: { type: [String], default: [] },
    gaps: { type: [GapSchema], default: [] },
    notes: { type: String, default: '', trim: true, maxlength: 2000 },
  },
  { timestamps: true }
);

export const Opportunity = model<IOpportunity>('Opportunity', OpportunitySchema);
