import { api } from './client';
import type { HomeFigures, Milestone } from './lifePlan';

/** API client for the Books page and the Life Plan dashboard. */

// ---------- Books ----------
export type BookStatus = 'To read' | 'Reading' | 'Finished';
export const BOOK_STATUSES: BookStatus[] = ['To read', 'Reading', 'Finished'];
export const BOOK_CATEGORIES = [
  'Career', 'Habits', 'Mindset', 'Money', 'Leadership', 'Executive', 'Product', 'Negotiation', 'Business', 'Investing', 'Trading', 'Inspiration',
];

export interface Book {
  _id: string;
  title: string;
  author: string;
  category: string;
  status: BookStatus;
  whyRead?: string;
  keyLessons?: string;
  actionToTake?: string;
  rating?: number | null;
  targetMonth?: string;
  startedAt?: string | null;
  finishedAt?: string | null;
}

export interface BookStats {
  total: number;
  reading: number;
  finished: number;
  finishedThisYear: number;
}

export type BookInput = Partial<Omit<Book, '_id' | 'startedAt' | 'finishedAt'>>;

export const getBooks = () => api.get<{ books: Book[]; stats: BookStats }>('/books').then((r) => r.data);
export const createBook = (data: BookInput) => api.post<Book>('/books', data).then((r) => r.data);
export const updateBook = (id: string, data: BookInput) => api.patch<Book>(`/books/${id}`, data).then((r) => r.data);
export const deleteBook = (id: string) => api.delete(`/books/${id}`).then((r) => r.data);
export const seedBooks = () => api.post('/books/seed').then((r) => r.data);

// ---------- Career ----------
export type RoleStatus = 'Achieved' | 'Current' | 'Next' | 'Future';
export const ROLE_STATUSES: RoleStatus[] = ['Achieved', 'Current', 'Next', 'Future'];

export interface CareerRole {
  _id: string;
  stage: number;
  title: string;
  examples?: string;
  salaryMin: number;
  salaryMax: number;
  yearFrom: number;
  yearTo: number;
  requirements: string[];
  status: RoleStatus;
  sourceUrl?: string;
  notes?: string;
}

export type ActionCategory = 'CV' | 'Credential' | 'Skill' | 'Leadership' | 'Network' | 'Business' | 'Wellbeing';
export type ActionPriority = 'High' | 'Medium' | 'Low';
export type ActionStatus = 'To do' | 'In progress' | 'Done';
export const ACTION_CATEGORIES: ActionCategory[] = ['CV', 'Credential', 'Skill', 'Leadership', 'Network', 'Business', 'Wellbeing'];
export const ACTION_PRIORITIES: ActionPriority[] = ['High', 'Medium', 'Low'];
export const ACTION_STATUSES: ActionStatus[] = ['To do', 'In progress', 'Done'];

export interface DevAction {
  _id: string;
  category: ActionCategory;
  title: string;
  detail?: string;
  priority: ActionPriority;
  status: ActionStatus;
  dueDate?: string | null;
  doneAt?: string | null;
}

export interface LifeGoal {
  _id: string;
  currentSalary: number;
  targetSalary: number;
  targetYear: number;
  cvHeadline: string;
  cvStrengths: string[];
  cvUpdatedAt?: string | null;
}

export interface LifeOverview {
  month: string;
  goal: LifeGoal;
  salary: { current: number; target: number; multiple: number | null; nextRole: CareerRole | null };
  budget: {
    hasItems: boolean;
    plannedIncome: number;
    plannedCosts: number;
    plannedLeftOver: number;
    actualIn: number;
    actualOut: number;
    transactionCount: number;
  };
  milestones: { total: number; done: number; progressPct: number; overdue: number; upcoming: Milestone[] };
  homes: { _id: string; name: string; price: number; savedSoFar: number; figures: HomeFigures }[];
  books: { total: number; finished: number; reading: { _id: string; title: string; author: string }[]; next: Book | null };
  actions: { total: number; done: number; highPriorityOpen: number; cvOpen: number };
}

export type RoleInput = Partial<Omit<CareerRole, '_id' | 'requirements'>> & { requirements?: string[] | string };
export type ActionInput = Partial<Omit<DevAction, '_id' | 'doneAt'>>;
export type GoalInput = Partial<Omit<LifeGoal, '_id' | 'cvStrengths'>> & { cvStrengths?: string[] | string };

export const getLifeOverview = () => api.get<LifeOverview>('/career/overview').then((r) => r.data);
export const getGoal = () => api.get<LifeGoal>('/career/goal').then((r) => r.data);
export const updateGoal = (data: GoalInput) => api.patch<LifeGoal>('/career/goal', data).then((r) => r.data);
export const getRoles = () => api.get<CareerRole[]>('/career/roles').then((r) => r.data);
export const createRole = (data: RoleInput) => api.post<CareerRole>('/career/roles', data).then((r) => r.data);
export const updateRole = (id: string, data: RoleInput) => api.patch<CareerRole>(`/career/roles/${id}`, data).then((r) => r.data);
export const deleteRole = (id: string) => api.delete(`/career/roles/${id}`).then((r) => r.data);
export const getActions = () => api.get<DevAction[]>('/career/actions').then((r) => r.data);
export const createAction = (data: ActionInput) => api.post<DevAction>('/career/actions', data).then((r) => r.data);
export const updateAction = (id: string, data: ActionInput) =>
  api.patch<DevAction>(`/career/actions/${id}`, data).then((r) => r.data);
export const deleteAction = (id: string) => api.delete(`/career/actions/${id}`).then((r) => r.data);
export const seedCareer = () => api.post('/career/seed').then((r) => r.data);

/** "R1.4m" / "R750k" style for salary bands. */
export function randShort(n: number): string {
  if (n >= 1_000_000) return `R${(Math.round(n / 100_000) / 10).toString()}m`;
  if (n >= 1_000) return `R${Math.round(n / 1000)}k`;
  return `R${n}`;
}
