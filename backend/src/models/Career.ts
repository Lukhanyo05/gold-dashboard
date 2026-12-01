import { Schema, model } from 'mongoose';

/**
 * The executive career path toward the salary target (R4m a year), the
 * development actions that get there (CV fixes, credentials, skills,
 * leadership, network), and one singleton "goal" document with the
 * current/target salary and a snapshot of the CV.
 */

// ---------- Career ladder ----------
export type RoleStatus = 'Achieved' | 'Current' | 'Next' | 'Future';
export const ROLE_STATUSES: RoleStatus[] = ['Achieved', 'Current', 'Next', 'Future'];

export interface ICareerRole {
  stage: number;
  title: string;
  examples?: string; // other titles that count as this step
  salaryMin: number; // rand per year
  salaryMax: number;
  yearFrom: number;
  yearTo: number;
  requirements: string[];
  status: RoleStatus;
  sourceUrl?: string;
  notes?: string;
}

const CareerRoleSchema = new Schema<ICareerRole>(
  {
    stage: { type: Number, required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    examples: { type: String, default: '', trim: true, maxlength: 300 },
    salaryMin: { type: Number, required: true, min: 0 },
    salaryMax: { type: Number, required: true, min: 0 },
    yearFrom: { type: Number, required: true },
    yearTo: { type: Number, required: true },
    requirements: { type: [String], default: [] },
    status: { type: String, enum: ROLE_STATUSES, default: 'Future' },
    sourceUrl: { type: String, default: '', trim: true, maxlength: 500 },
    notes: { type: String, default: '', trim: true, maxlength: 800 },
  },
  { timestamps: true }
);

export const CareerRole = model<ICareerRole>('CareerRole', CareerRoleSchema);

// ---------- Development actions ----------
export type ActionCategory = 'CV' | 'Credential' | 'Skill' | 'Leadership' | 'Network' | 'Business' | 'Wellbeing';
export type ActionPriority = 'High' | 'Medium' | 'Low';
export type ActionStatus = 'To do' | 'In progress' | 'Done';
export const ACTION_CATEGORIES: ActionCategory[] = ['CV', 'Credential', 'Skill', 'Leadership', 'Network', 'Business', 'Wellbeing'];
export const ACTION_PRIORITIES: ActionPriority[] = ['High', 'Medium', 'Low'];
export const ACTION_STATUSES: ActionStatus[] = ['To do', 'In progress', 'Done'];

export interface IDevAction {
  category: ActionCategory;
  title: string;
  detail?: string;
  priority: ActionPriority;
  status: ActionStatus;
  dueDate?: Date | null;
  doneAt?: Date | null;
}

const DevActionSchema = new Schema<IDevAction>(
  {
    category: { type: String, enum: ACTION_CATEGORIES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    detail: { type: String, default: '', trim: true, maxlength: 1000 },
    priority: { type: String, enum: ACTION_PRIORITIES, default: 'Medium' },
    status: { type: String, enum: ACTION_STATUSES, default: 'To do' },
    dueDate: { type: Date, default: null },
    doneAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const DevAction = model<IDevAction>('DevAction', DevActionSchema);

// ---------- Salary goal + CV snapshot (singleton) ----------
export interface ILifeGoal {
  currentSalary: number;
  targetSalary: number;
  targetYear: number;
  cvHeadline: string;
  cvStrengths: string[];
  cvUpdatedAt?: Date | null;
}

const LifeGoalSchema = new Schema<ILifeGoal>(
  {
    currentSalary: { type: Number, default: 431956, min: 0 },
    targetSalary: { type: Number, default: 4000000, min: 0 },
    targetYear: { type: Number, default: 2037 },
    cvHeadline: { type: String, default: '', trim: true, maxlength: 300 },
    cvStrengths: { type: [String], default: [] },
    cvUpdatedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const LifeGoal = model<ILifeGoal>('LifeGoal', LifeGoalSchema);

export async function getOrCreateLifeGoal() {
  const existing = await LifeGoal.findOne();
  if (existing) return existing;
  return LifeGoal.create({
    cvHeadline: 'Customer Service & Administration Team Leadership | Quality Assurance | SLA & KPI Management',
    cvStrengths: [
      '10+ years of leadership at MultiChoice, including managing six managers (2022–2024)',
      'Led a 42-person cross-functional product group; delivery efficiency up 25%',
      '95% client retention and 18% growth in annual recurring revenue',
      'Staff turnover down 30% and productivity up 25%',
      'Hands-on with Power BI, Amazon Connect, Freshservice and Jira; built a CRM',
      'Full-stack software engineering (HyperionDev, 2025) with a live app',
    ],
    cvUpdatedAt: new Date('2026-11-24T00:00:00Z'),
  });
}
