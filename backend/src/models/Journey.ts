import { Schema, model } from 'mongoose';

/**
 * The personal growth journey: a daily journal with habits, learning
 * tracks, and projects with a build log (e.g. the Hilux rebuild).
 */

// ---------- Journal ----------

export type EntryKind = 'Daily' | 'Weekly';
export const ENTRY_KINDS: EntryKind[] = ['Daily', 'Weekly'];

export const LIFE_AREAS = ['Career', 'Money', 'Mindset', 'Health', 'Learning', 'Family', 'Business'] as const;
export type LifeArea = (typeof LIFE_AREAS)[number];

export interface IHabitCheck {
  name: string;
  done: boolean;
}

export interface IAreaScore {
  area: LifeArea;
  score: number; // 1-10
}

export interface IJourneyEntry {
  date: string; // YYYY-MM-DD (the Monday, for a weekly review)
  kind: EntryKind;
  energy?: number | null; // 1-5
  focus?: string; // the one thing that matters today / this week
  wins?: string;
  lessons?: string;
  learned?: string;
  gratitude?: string;
  tomorrow?: string; // top three for tomorrow / next week
  habits: IHabitCheck[];
  scores: IAreaScore[]; // weekly review only
  createdAt?: Date;
  updatedAt?: Date;
}

const JourneyEntrySchema = new Schema<IJourneyEntry>(
  {
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    kind: { type: String, enum: ENTRY_KINDS, default: 'Daily' },
    energy: { type: Number, min: 1, max: 5, default: null },
    focus: { type: String, default: '', trim: true, maxlength: 500 },
    wins: { type: String, default: '', trim: true, maxlength: 3000 },
    lessons: { type: String, default: '', trim: true, maxlength: 3000 },
    learned: { type: String, default: '', trim: true, maxlength: 3000 },
    gratitude: { type: String, default: '', trim: true, maxlength: 2000 },
    tomorrow: { type: String, default: '', trim: true, maxlength: 2000 },
    habits: {
      type: [{ name: { type: String, required: true, maxlength: 80 }, done: { type: Boolean, default: false } }],
      default: [],
      _id: false,
    },
    scores: {
      type: [{ area: { type: String, enum: LIFE_AREAS, required: true }, score: { type: Number, min: 1, max: 10, required: true } }],
      default: [],
      _id: false,
    },
  },
  { timestamps: true }
);
JourneyEntrySchema.index({ date: 1, kind: 1 }, { unique: true });

export const JourneyEntry = model<IJourneyEntry>('JourneyEntry', JourneyEntrySchema);

/** The daily habits the journal asks about (one settings document). */
export interface IJourneySettings {
  habits: string[];
}

const JourneySettingsSchema = new Schema<IJourneySettings>({ habits: { type: [String], default: [] } }, { timestamps: true });
export const JourneySettings = model<IJourneySettings>('JourneySettings', JourneySettingsSchema);

export const DEFAULT_HABITS = [
  'Two targeted job applications or follow-ups',
  '15 Augility calls (morning block)',
  'Read 20 minutes',
  'Learn 30 minutes (investing, business or a course)',
  'Exercise or a 30-minute walk',
  'No impulse spending',
  'Journal tonight',
];

export async function getOrCreateJourneySettings() {
  const existing = await JourneySettings.findOne();
  if (existing) return existing;
  return JourneySettings.create({ habits: DEFAULT_HABITS });
}

// ---------- Learning ----------

export type LessonStatus = 'To do' | 'Learning' | 'Done';
export const LESSON_STATUSES: LessonStatus[] = ['To do', 'Learning', 'Done'];

export interface ILesson {
  _id?: unknown;
  title: string;
  resource?: string; // where to learn it
  link?: string;
  status: LessonStatus;
  notes?: string; // what I learned, in my own words
  doneAt?: Date | null;
}

export interface ILearningTrack {
  name: string;
  why?: string;
  order: number;
  lessons: ILesson[];
  createdAt?: Date;
  updatedAt?: Date;
}

const LessonSchema = new Schema<ILesson>({
  title: { type: String, required: true, trim: true, maxlength: 200 },
  resource: { type: String, default: '', trim: true, maxlength: 300 },
  link: { type: String, default: '', trim: true, maxlength: 500 },
  status: { type: String, enum: LESSON_STATUSES, default: 'To do' },
  notes: { type: String, default: '', trim: true, maxlength: 5000 },
  doneAt: { type: Date, default: null },
});

const LearningTrackSchema = new Schema<ILearningTrack>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    why: { type: String, default: '', trim: true, maxlength: 1000 },
    order: { type: Number, default: 0 },
    lessons: { type: [LessonSchema], default: [] },
  },
  { timestamps: true }
);

export const LearningTrack = model<ILearningTrack>('LearningTrack', LearningTrackSchema);

// ---------- Projects ----------

export type ProjectStatus = 'Planning' | 'In progress' | 'Paused' | 'Done';
export const PROJECT_STATUSES: ProjectStatus[] = ['Planning', 'In progress', 'Paused', 'Done'];

export interface IProjectTask {
  _id?: unknown;
  title: string;
  estCost?: number | null;
  done: boolean;
}

export interface ILogEntry {
  _id?: unknown;
  date: Date;
  title: string;
  detail?: string;
  cost?: number | null; // rand spent
  hours?: number | null;
}

export interface IProject {
  name: string;
  kind: string; // e.g. Car, Software, Business
  goal?: string;
  budget?: number | null;
  status: ProjectStatus;
  order: number;
  tasks: IProjectTask[];
  log: ILogEntry[];
  createdAt?: Date;
  updatedAt?: Date;
}

const ProjectSchema = new Schema<IProject>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    kind: { type: String, default: 'Personal', trim: true, maxlength: 40 },
    goal: { type: String, default: '', trim: true, maxlength: 1000 },
    budget: { type: Number, default: null, min: 0 },
    status: { type: String, enum: PROJECT_STATUSES, default: 'In progress' },
    order: { type: Number, default: 0 },
    tasks: {
      type: [
        new Schema<IProjectTask>({
          title: { type: String, required: true, trim: true, maxlength: 200 },
          estCost: { type: Number, default: null, min: 0 },
          done: { type: Boolean, default: false },
        }),
      ],
      default: [],
    },
    log: {
      type: [
        new Schema<ILogEntry>({
          date: { type: Date, required: true },
          title: { type: String, required: true, trim: true, maxlength: 200 },
          detail: { type: String, default: '', trim: true, maxlength: 3000 },
          cost: { type: Number, default: null, min: 0 },
          hours: { type: Number, default: null, min: 0 },
        }),
      ],
      default: [],
    },
  },
  { timestamps: true }
);

export const Project = model<IProject>('Project', ProjectSchema);
