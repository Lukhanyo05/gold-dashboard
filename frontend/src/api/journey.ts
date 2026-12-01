import { api } from './client';

/** Growth journey: journal + habits, learning tracks, projects. */

export type EntryKind = 'Daily' | 'Weekly';
export const LIFE_AREAS = ['Career', 'Money', 'Mindset', 'Health', 'Learning', 'Family', 'Business'] as const;
export type LifeArea = (typeof LIFE_AREAS)[number];

export interface HabitCheck {
  name: string;
  done: boolean;
}

export interface JourneyEntry {
  _id: string;
  date: string;
  kind: EntryKind;
  energy: number | null;
  focus: string;
  wins: string;
  lessons: string;
  learned: string;
  gratitude: string;
  tomorrow: string;
  habits: HabitCheck[];
  scores: { area: LifeArea; score: number }[];
}

export type EntryInput = Omit<JourneyEntry, '_id' | 'date' | 'kind'>;

export interface HabitStat {
  name: string;
  streak: number;
  doneLast7: number;
}

export interface JournalData {
  entries: JourneyEntry[];
  journalStreak: number;
  habitStats: HabitStat[];
  habits: string[];
  today: string;
}

export const getJournal = (today: string) =>
  api.get<JournalData>('/journey/entries', { params: { today, limit: 120 } }).then((r) => r.data);
export const saveEntry = (kind: EntryKind, date: string, data: EntryInput) =>
  api.put<JourneyEntry>(`/journey/entries/${kind}/${date}`, data).then((r) => r.data);
export const deleteEntry = (id: string) => api.delete(`/journey/entries/${id}`).then((r) => r.data);
export const saveHabits = (habits: string[]) =>
  api.put<{ habits: string[] }>('/journey/settings', { habits }).then((r) => r.data);

// ---------- Learning ----------
export type LessonStatus = 'To do' | 'Learning' | 'Done';
export const LESSON_STATUSES: LessonStatus[] = ['To do', 'Learning', 'Done'];

export interface Lesson {
  _id: string;
  title: string;
  resource: string;
  link: string;
  status: LessonStatus;
  notes: string;
  doneAt: string | null;
}

export interface LearningTrack {
  _id: string;
  name: string;
  why: string;
  lessons: Lesson[];
  done: number;
  total: number;
}

export type LessonInput = Partial<Omit<Lesson, '_id' | 'doneAt'>>;

export const getLearning = () => api.get<LearningTrack[]>('/journey/learning').then((r) => r.data);
export const createTrack = (name: string, why: string) =>
  api.post<LearningTrack>('/journey/learning', { name, why }).then((r) => r.data);
export const updateTrack = (id: string, data: { name?: string; why?: string }) =>
  api.patch<LearningTrack>(`/journey/learning/${id}`, data).then((r) => r.data);
export const deleteTrack = (id: string) => api.delete(`/journey/learning/${id}`).then((r) => r.data);
export const addLesson = (trackId: string, data: LessonInput) =>
  api.post<LearningTrack>(`/journey/learning/${trackId}/lessons`, data).then((r) => r.data);
export const updateLesson = (trackId: string, lessonId: string, data: LessonInput) =>
  api.patch<LearningTrack>(`/journey/learning/${trackId}/lessons/${lessonId}`, data).then((r) => r.data);
export const deleteLesson = (trackId: string, lessonId: string) =>
  api.delete<LearningTrack>(`/journey/learning/${trackId}/lessons/${lessonId}`).then((r) => r.data);
export const seedLearning = () => api.post<{ added: number }>('/journey/learning/seed').then((r) => r.data);

// ---------- Projects ----------
export type ProjectStatus = 'Planning' | 'In progress' | 'Paused' | 'Done';
export const PROJECT_STATUSES: ProjectStatus[] = ['Planning', 'In progress', 'Paused', 'Done'];

export interface ProjectTask {
  _id: string;
  title: string;
  estCost: number | null;
  done: boolean;
}

export interface LogEntry {
  _id: string;
  date: string;
  title: string;
  detail: string;
  cost: number | null;
  hours: number | null;
}

export interface Project {
  _id: string;
  name: string;
  kind: string;
  goal: string;
  budget: number | null;
  status: ProjectStatus;
  tasks: ProjectTask[];
  log: LogEntry[];
  spent: number;
  hours: number;
  tasksDone: number;
  estStillNeeded: number;
}

export interface ProjectInput {
  name?: string;
  kind?: string;
  goal?: string;
  budget?: number | null;
  status?: ProjectStatus;
}

export const getProjects = () => api.get<Project[]>('/journey/projects').then((r) => r.data);
export const createProject = (data: ProjectInput) => api.post<Project>('/journey/projects', data).then((r) => r.data);
export const updateProject = (id: string, data: ProjectInput) =>
  api.patch<Project>(`/journey/projects/${id}`, data).then((r) => r.data);
export const deleteProject = (id: string) => api.delete(`/journey/projects/${id}`).then((r) => r.data);
export const addTask = (id: string, title: string, estCost: number | null) =>
  api.post<Project>(`/journey/projects/${id}/tasks`, { title, estCost }).then((r) => r.data);
export const updateTask = (id: string, taskId: string, data: Partial<Omit<ProjectTask, '_id'>>) =>
  api.patch<Project>(`/journey/projects/${id}/tasks/${taskId}`, data).then((r) => r.data);
export const deleteTask = (id: string, taskId: string) =>
  api.delete<Project>(`/journey/projects/${id}/tasks/${taskId}`).then((r) => r.data);
export const addLog = (id: string, data: { date: string; title: string; detail: string; cost: number | null; hours: number | null }) =>
  api.post<Project>(`/journey/projects/${id}/log`, data).then((r) => r.data);
export const deleteLog = (id: string, logId: string) =>
  api.delete<Project>(`/journey/projects/${id}/log/${logId}`).then((r) => r.data);

// ---------- December 2026 update ----------
export const loadDecemberUpdate = () =>
  api.post<Record<string, number>>('/journey/update-2026-12').then((r) => r.data);

/** Today's date in the browser's own time zone, as YYYY-MM-DD. */
export function localDay(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The Monday of the week a day falls in, as YYYY-MM-DD. */
export function mondayOf(day: string): string {
  const d = new Date(`${day}T12:00:00`);
  const back = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - back);
  return localDay(d);
}
