import { api } from './client';
import type { Gap, Workplace } from './opportunities';

/** Claude-powered helpers: sort transactions, read a job ad, ask about the plan. */

export interface AiStatus {
  configured: boolean;
  model: string;
  fastModel: string;
}

export interface JobDraft {
  title: string;
  company: string;
  location: string;
  workplace: Workplace;
  salaryNote: string;
  fitScore: number;
  matches: string[];
  gaps: Omit<Gap, 'planStatus'>[];
  notes: string;
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export const getAiStatus = () => api.get<AiStatus>('/ai/status').then((r) => r.data);

export const aiSortTransactions = () =>
  api.post<{ checked: number; filed: number; keywordsAdded: number }>('/ai/sort-transactions').then((r) => r.data);

export const aiAnalyseJob = (text: string) => api.post<JobDraft>('/ai/analyse-job', { text }).then((r) => r.data);

export const aiAsk = (question: string, history: ChatTurn[]) =>
  api.post<{ answer: string }>('/ai/ask', { question, history }).then((r) => r.data);
