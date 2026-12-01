import { api } from './client';
import type { ActionCategory, ActionStatus } from './career';

export type OpportunityStatus = 'Saved' | 'Applied' | 'Interview' | 'Offer' | 'Rejected' | 'Skipped';
export const OPPORTUNITY_STATUSES: OpportunityStatus[] = ['Saved', 'Applied', 'Interview', 'Offer', 'Rejected', 'Skipped'];
export type Workplace = 'Remote' | 'Hybrid' | 'On-site';
export const WORKPLACES: Workplace[] = ['Remote', 'Hybrid', 'On-site'];

export interface Gap {
  category: ActionCategory;
  title: string;
  detail?: string;
  planStatus?: ActionStatus | null; // set when this gap is already in "Things to work on"
}

export interface Opportunity {
  _id: string;
  title: string;
  company: string;
  location?: string;
  workplace: Workplace;
  link?: string;
  salaryNote?: string;
  status: OpportunityStatus;
  fitScore?: number | null;
  matches: string[];
  gaps: Gap[];
  notes?: string;
  updatedAt?: string;
}

export type OpportunityInput = Partial<Omit<Opportunity, '_id' | 'updatedAt' | 'matches' | 'gaps'>> & {
  matches?: string[] | string;
  gaps?: Omit<Gap, 'planStatus'>[];
};

export const getOpportunities = () => api.get<Opportunity[]>('/opportunities').then((r) => r.data);
export const createOpportunity = (data: OpportunityInput) =>
  api.post<Opportunity>('/opportunities', data).then((r) => r.data);
export const updateOpportunity = (id: string, data: OpportunityInput) =>
  api.patch<Opportunity>(`/opportunities/${id}`, data).then((r) => r.data);
export const deleteOpportunity = (id: string) => api.delete(`/opportunities/${id}`).then((r) => r.data);
export const gapsToPlan = (id: string) =>
  api.post<{ added: number; alreadyInPlan: number }>(`/opportunities/${id}/gaps-to-plan`).then((r) => r.data);
export const seedOpportunities = () =>
  api.post<{ inserted: number; skipped: number }>('/opportunities/seed').then((r) => r.data);
