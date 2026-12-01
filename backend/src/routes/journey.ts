import { Router } from 'express';
import {
  JourneyEntry, ENTRY_KINDS, LIFE_AREAS, getOrCreateJourneySettings,
  LearningTrack, LESSON_STATUSES, Project, PROJECT_STATUSES,
  type IAreaScore, type IHabitCheck, type IJourneyEntry, type EntryKind,
} from '../models/Journey';
import { DevAction, ACTION_CATEGORIES, getOrCreateLifeGoal } from '../models/Career';
import { Opportunity } from '../models/Opportunity';
import { Milestone, type MilestoneArea, type MilestoneStatus } from '../models/Milestone';
import { Book } from '../models/Book';
import { BudgetItem } from '../models/BudgetItem';

/**
 * The growth journey: daily journal + habits, learning tracks, projects
 * with a build log, and the loader for the December 2026 plan update.
 */
const router = Router();

function errMsg(err: unknown) {
  return (err as Error).message;
}
function bad(err: unknown) {
  return (err as { name?: string }).name === 'ValidationError' || (err as { name?: string }).name === 'CastError' ? 400 : 500;
}
const str = (v: unknown, max = 3000) => String(v ?? '').trim().slice(0, max);
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const numOrNull = (v: unknown) => (v === '' || v == null || !isFinite(Number(v)) ? null : Number(v));

function shiftDay(day: string, by: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + by);
  return d.toISOString().slice(0, 10);
}

// ======================= Journal =======================

router.get('/settings', async (_req, res) => {
  try {
    res.json(await getOrCreateJourneySettings());
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

router.put('/settings', async (req, res) => {
  try {
    const s = await getOrCreateJourneySettings();
    const habits = (Array.isArray(req.body?.habits) ? req.body.habits : [])
      .map((h: unknown) => str(h, 80))
      .filter(Boolean)
      .slice(0, 15);
    s.habits = [...new Set<string>(habits)];
    await s.save();
    res.json(s);
  } catch (err) {
    res.status(bad(err)).json({ error: errMsg(err) });
  }
});

/** Entries (newest first) plus streaks, counted back from ?today=YYYY-MM-DD. */
router.get('/entries', async (req, res) => {
  try {
    const today = isDay(String(req.query.today ?? '')) ? String(req.query.today) : new Date().toISOString().slice(0, 10);
    const limit = Math.min(Number(req.query.limit) || 90, 400);
    const [entries, settings] = await Promise.all([
      JourneyEntry.find().sort({ date: -1, kind: 1 }).limit(limit),
      getOrCreateJourneySettings(),
    ]);
    const daily = new Map(entries.filter((e) => e.kind === 'Daily').map((e) => [e.date, e]));

    // A streak may still be alive if today is not filled in yet.
    const streak = (ok: (day: string) => boolean) => {
      let day = ok(today) ? today : shiftDay(today, -1);
      let n = 0;
      while (ok(day)) {
        n++;
        day = shiftDay(day, -1);
      }
      return n;
    };
    const journalStreak = streak((d) => daily.has(d));
    const habitStats = settings.habits.map((name) => {
      let doneLast7 = 0;
      for (let i = 0; i < 7; i++) {
        if (daily.get(shiftDay(today, -i))?.habits.some((h) => h.name === name && h.done)) doneLast7++;
      }
      return {
        name,
        streak: streak((d) => !!daily.get(d)?.habits.some((h) => h.name === name && h.done)),
        doneLast7,
      };
    });
    res.json({ entries, journalStreak, habitStats, habits: settings.habits, today });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

/** Creates or replaces the entry for one day (or one week's review). */
router.put('/entries/:kind/:date', async (req, res) => {
  try {
    const { kind, date } = req.params;
    if (!(ENTRY_KINDS as string[]).includes(kind)) return res.status(400).json({ error: 'Unknown entry kind' });
    if (!isDay(date)) return res.status(400).json({ error: 'Date must be YYYY-MM-DD' });
    const b = req.body ?? {};
    const habits: IHabitCheck[] = (Array.isArray(b.habits) ? b.habits : [])
      .filter((h: { name?: unknown }) => h && str(h.name, 80))
      .slice(0, 20)
      .map((h: { name: unknown; done: unknown }) => ({ name: str(h.name, 80), done: !!h.done }));
    const scores: IAreaScore[] = (Array.isArray(b.scores) ? b.scores : [])
      .filter((s: { area?: string; score?: unknown }) => (LIFE_AREAS as readonly string[]).includes(String(s?.area)) && Number(s.score) >= 1 && Number(s.score) <= 10)
      .map((s: { area: IAreaScore['area']; score: unknown }) => ({ area: s.area, score: Math.round(Number(s.score)) }));
    const energy = numOrNull(b.energy);
    const update: Partial<IJourneyEntry> = {
        date,
        kind: kind as EntryKind,
        energy: energy != null && energy >= 1 && energy <= 5 ? Math.round(energy) : null,
        focus: str(b.focus, 500),
        wins: str(b.wins),
        lessons: str(b.lessons),
        learned: str(b.learned),
        gratitude: str(b.gratitude, 2000),
        tomorrow: str(b.tomorrow, 2000),
        habits,
        scores,
    };
    const entry = await JourneyEntry.findOneAndUpdate({ date, kind: kind as EntryKind }, update, {
      upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true,
    });
    res.json(entry);
  } catch (err) {
    res.status(bad(err)).json({ error: errMsg(err) });
  }
});

router.delete('/entries/:id', async (req, res) => {
  try {
    const r = await JourneyEntry.findByIdAndDelete(req.params.id);
    if (!r) return res.status(404).json({ error: 'Entry not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(bad(err)).json({ error: errMsg(err) });
  }
});

// ======================= Learning =======================

function trackView(t: InstanceType<typeof LearningTrack>) {
  const done = t.lessons.filter((l) => l.status === 'Done').length;
  return { ...t.toObject(), done, total: t.lessons.length };
}

router.get('/learning', async (_req, res) => {
  try {
    const tracks = await LearningTrack.find().sort({ order: 1, createdAt: 1 });
    res.json(tracks.map(trackView));
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

router.post('/learning', async (req, res) => {
  try {
    const name = str(req.body?.name, 120);
    if (!name) return res.status(400).json({ error: 'Give the track a name' });
    const last = await LearningTrack.findOne().sort({ order: -1 });
    const t = await LearningTrack.create({ name, why: str(req.body?.why, 1000), order: (last?.order ?? 0) + 1 });
    res.status(201).json(trackView(t));
  } catch (err) {
    res.status(bad(err)).json({ error: errMsg(err) });
  }
});

router.patch('/learning/:id', async (req, res) => {
  try {
    const t = await LearningTrack.findById(req.params.id);
    if (!t) return res.status(404).json({ error: 'Track not found' });
    if (req.body?.name !== undefined) t.name = str(req.body.name, 120);
    if (req.body?.why !== undefined) t.why = str(req.body.why, 1000);
    await t.save();
    res.json(trackView(t));
  } catch (err) {
    res.status(bad(err)).json({ error: errMsg(err) });
  }
});

router.delete('/learning/:id', async (req, res) => {
  try {
    const r = await LearningTrack.findByIdAndDelete(req.params.id);
    if (!r) return res.status(404).json({ error: 'Track not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(bad(err)).json({ error: errMsg(err) });
  }
});

function applyLesson(l: { title: string; resource?: string; link?: string; status: string; notes?: string; doneAt?: Date | null }, b: Record<string, unknown>) {
  if (b.title !== undefined) l.title = str(b.title, 200);
  if (b.resource !== undefined) l.resource = str(b.resource, 300);
  if (b.link !== undefined) l.link = str(b.link, 500);
  if (b.notes !== undefined) l.notes = str(b.notes, 5000);
  if (b.status !== undefined && (LESSON_STATUSES as string[]).includes(String(b.status))) {
    const was = l.status;
    l.status = String(b.status);
    if (l.status === 'Done' && was !== 'Done') l.doneAt = new Date();
    if (l.status !== 'Done') l.doneAt = null;
  }
}

router.post('/learning/:id/lessons', async (req, res) => {
  try {
    const t = await LearningTrack.findById(req.params.id);
    if (!t) return res.status(404).json({ error: 'Track not found' });
    if (!str(req.body?.title)) return res.status(400).json({ error: 'Give the lesson a title' });
    const l = { title: '', status: 'To do' as string, resource: '', link: '', notes: '', doneAt: null as Date | null };
    applyLesson(l, req.body ?? {});
    t.lessons.push(l as never);
    await t.save();
    res.status(201).json(trackView(t));
  } catch (err) {
    res.status(bad(err)).json({ error: errMsg(err) });
  }
});

router.patch('/learning/:id/lessons/:lessonId', async (req, res) => {
  try {
    const t = await LearningTrack.findById(req.params.id);
    const l = t?.lessons.find((x) => String(x._id) === req.params.lessonId);
    if (!t || !l) return res.status(404).json({ error: 'Lesson not found' });
    applyLesson(l, req.body ?? {});
    await t.save();
    res.json(trackView(t));
  } catch (err) {
    res.status(bad(err)).json({ error: errMsg(err) });
  }
});

router.delete('/learning/:id/lessons/:lessonId', async (req, res) => {
  try {
    const t = await LearningTrack.findById(req.params.id);
    if (!t) return res.status(404).json({ error: 'Track not found' });
    t.lessons = t.lessons.filter((x) => String(x._id) !== req.params.lessonId);
    await t.save();
    res.json(trackView(t));
  } catch (err) {
    res.status(bad(err)).json({ error: errMsg(err) });
  }
});

// ======================= Projects =======================

function projectView(p: InstanceType<typeof Project>) {
  const spent = p.log.reduce((s, e) => s + (e.cost ?? 0), 0);
  const hours = p.log.reduce((s, e) => s + (e.hours ?? 0), 0);
  const obj = p.toObject();
  obj.log.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  return {
    ...obj,
    spent: Math.round(spent * 100) / 100,
    hours: Math.round(hours * 10) / 10,
    tasksDone: p.tasks.filter((t) => t.done).length,
    estStillNeeded: p.tasks.filter((t) => !t.done).reduce((s, t) => s + (t.estCost ?? 0), 0),
  };
}

router.get('/projects', async (_req, res) => {
  try {
    const projects = await Project.find().sort({ order: 1, createdAt: 1 });
    res.json(projects.map(projectView));
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

function applyProject(p: InstanceType<typeof Project>, b: Record<string, unknown>) {
  if (b.name !== undefined) p.name = str(b.name, 120);
  if (b.kind !== undefined) p.kind = str(b.kind, 40) || 'Personal';
  if (b.goal !== undefined) p.goal = str(b.goal, 1000);
  if (b.budget !== undefined) p.budget = numOrNull(b.budget);
  if (b.status !== undefined && (PROJECT_STATUSES as string[]).includes(String(b.status))) p.status = String(b.status) as typeof p.status;
}

router.post('/projects', async (req, res) => {
  try {
    if (!str(req.body?.name)) return res.status(400).json({ error: 'Give the project a name' });
    const last = await Project.findOne().sort({ order: -1 });
    const p = new Project({ name: 'x', order: (last?.order ?? 0) + 1 });
    applyProject(p, req.body ?? {});
    await p.save();
    res.status(201).json(projectView(p));
  } catch (err) {
    res.status(bad(err)).json({ error: errMsg(err) });
  }
});

router.patch('/projects/:id', async (req, res) => {
  try {
    const p = await Project.findById(req.params.id);
    if (!p) return res.status(404).json({ error: 'Project not found' });
    applyProject(p, req.body ?? {});
    await p.save();
    res.json(projectView(p));
  } catch (err) {
    res.status(bad(err)).json({ error: errMsg(err) });
  }
});

router.delete('/projects/:id', async (req, res) => {
  try {
    const r = await Project.findByIdAndDelete(req.params.id);
    if (!r) return res.status(404).json({ error: 'Project not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(bad(err)).json({ error: errMsg(err) });
  }
});

router.post('/projects/:id/tasks', async (req, res) => {
  try {
    const p = await Project.findById(req.params.id);
    if (!p) return res.status(404).json({ error: 'Project not found' });
    const title = str(req.body?.title, 200);
    if (!title) return res.status(400).json({ error: 'Give the task a title' });
    p.tasks.push({ title, estCost: numOrNull(req.body?.estCost), done: false });
    await p.save();
    res.status(201).json(projectView(p));
  } catch (err) {
    res.status(bad(err)).json({ error: errMsg(err) });
  }
});

router.patch('/projects/:id/tasks/:taskId', async (req, res) => {
  try {
    const p = await Project.findById(req.params.id);
    const t = p?.tasks.find((x) => String(x._id) === req.params.taskId);
    if (!p || !t) return res.status(404).json({ error: 'Task not found' });
    if (req.body?.title !== undefined) t.title = str(req.body.title, 200);
    if (req.body?.estCost !== undefined) t.estCost = numOrNull(req.body.estCost);
    if (req.body?.done !== undefined) t.done = !!req.body.done;
    await p.save();
    res.json(projectView(p));
  } catch (err) {
    res.status(bad(err)).json({ error: errMsg(err) });
  }
});

router.delete('/projects/:id/tasks/:taskId', async (req, res) => {
  try {
    const p = await Project.findById(req.params.id);
    if (!p) return res.status(404).json({ error: 'Project not found' });
    p.tasks = p.tasks.filter((x) => String(x._id) !== req.params.taskId);
    await p.save();
    res.json(projectView(p));
  } catch (err) {
    res.status(bad(err)).json({ error: errMsg(err) });
  }
});

router.post('/projects/:id/log', async (req, res) => {
  try {
    const p = await Project.findById(req.params.id);
    if (!p) return res.status(404).json({ error: 'Project not found' });
    const title = str(req.body?.title, 200);
    if (!title) return res.status(400).json({ error: 'Say what you did' });
    const day = isDay(String(req.body?.date ?? '')) ? String(req.body.date) : new Date().toISOString().slice(0, 10);
    p.log.push({
      date: new Date(`${day}T00:00:00Z`),
      title,
      detail: str(req.body?.detail),
      cost: numOrNull(req.body?.cost),
      hours: numOrNull(req.body?.hours),
    });
    await p.save();
    res.status(201).json(projectView(p));
  } catch (err) {
    res.status(bad(err)).json({ error: errMsg(err) });
  }
});

router.delete('/projects/:id/log/:logId', async (req, res) => {
  try {
    const p = await Project.findById(req.params.id);
    if (!p) return res.status(404).json({ error: 'Project not found' });
    p.log = p.log.filter((x) => String(x._id) !== req.params.logId);
    await p.save();
    res.json(projectView(p));
  } catch (err) {
    res.status(bad(err)).json({ error: errMsg(err) });
  }
});

// ======================= Starting content =======================

type LessonSeed = [title: string, resource: string, link?: string];

const CURRICULUM: { name: string; why: string; lessons: LessonSeed[] }[] = [
  {
    name: 'Investing foundations (South Africa)',
    why: 'Learn how money grows safely before putting money in. Knowledge first; invest once income is steady, expensive debt is gone and the emergency fund is built.',
    lessons: [
      ['Compound growth: why time matters more than timing', 'The Psychology of Money (Housel); try a compound interest calculator with R1,000 a month', 'https://www.justonelap.com'],
      ['The order: expensive debt first, then an emergency fund, then investing', 'Paying off a 27% loan is a guaranteed 27% "return". JustOneLap articles (free)', 'https://www.justonelap.com'],
      ['Tax-free savings accounts (TFSA): annual and lifetime limits, what to hold', 'SARS: tax-free investments', 'https://www.sars.gov.za'],
      ['Retirement money: preservation funds, retirement annuities and the two-pot system', 'Your fund administrator; SARS and National Treasury explainers', 'https://www.sars.gov.za'],
      ['Index funds and ETFs: JSE Top 40 and global funds', 'The Little Book of Common Sense Investing (Bogle); Satrix and 10X education pages'],
      ['Costs: TER and total investment charge, and why 1% a year matters', 'Read the minimum disclosure document (fact sheet) of two funds and compare'],
      ['Risk, diversification, time horizon, and rand vs offshore', 'The Intelligent Investor (Graham), chapter 8 "Mr Market"'],
      ['Reading a company: revenue, profit, debt and dividends', 'Pairs with "Reading an annual report" in Business acumen'],
      ['Investing vs trading vs speculating: know which one you are doing', 'Trading in the Zone (Douglas); your own trading rules'],
      ['Property: a home vs an investment property, and what a bond really costs', 'Your Dream Home page figures'],
      ['Write your own investment policy: goals, monthly amount, what you will and won\'t buy', 'One page, in your own words'],
    ],
  },
  {
    name: 'Business acumen',
    why: 'Think like an owner: for Gold Holdings, for selling to municipalities with Augility, and for the executive roles on your ladder.',
    lessons: [
      ['The three financial statements: income statement, balance sheet, cash flow', 'Financial Intelligence (Berman & Knight); Wharton "Introduction to Financial Accounting" on Coursera (free to audit)', 'https://www.coursera.org'],
      ['Cash flow vs profit: why profitable businesses still go under', 'Financial Intelligence, cash-flow chapters'],
      ['Unit economics: margin, cost to win a customer, customer lifetime value', 'The Personal MBA (Kaufman)'],
      ['Pricing and value: how customers really decide', 'The Personal MBA, value-creation and sales chapters'],
      ['A sales pipeline: calls → demos → proposals → deals (track your Augility numbers)', 'Your Augility call log: count calls, conversations and demos each week'],
      ['Negotiation: calibrated questions and labelling', 'Never Split the Difference (Voss)'],
      ['Strategy and moats: why some businesses keep winning', 'Good to Great (Collins); Berkshire Hathaway shareholder letters (free)', 'https://www.berkshirehathaway.com/letters/letters.html'],
      ['Read a JSE annual report: start with Capitec (doubles as interview prep)', 'Capitec investor relations: latest integrated annual report and results', 'https://www.capitecbank.co.za'],
      ['Running a company in South Africa: CIPC, SARS income tax, provisional tax and VAT', 'CIPC and SARS websites; ask a bookkeeper before Gold Holdings trades', 'https://www.cipc.co.za'],
    ],
  },
  {
    name: 'Mindset and psychology',
    why: 'Drive that lasts comes from identity and systems, not willpower. This keeps you steady through job rejections, money pressure and a long rebuild.',
    lessons: [
      ['Identity-based habits: decide who you are becoming, then prove it daily', 'Atomic Habits (Clear), chapters 1–3'],
      ['Plan tomorrow tonight: the top three in your journal', 'Your Journey Journal, "Tomorrow" box'],
      ['Rejection is information, not a verdict on you', 'Mindset (Dweck); the inner-talk reframe on your Vision Board'],
      ['Control what you can: the Stoic practice', 'Meditations (Marcus Aurelius); The Obstacle Is the Way (Holiday)'],
      ['Money psychology: fear, envy and knowing "enough"', 'The Psychology of Money (Housel)'],
      ['Focus: two deep-work blocks a day, phone in another room', 'Deep Work (Newport)'],
      ['Energy is a tool: sleep, movement and food', 'Track energy 1–5 in the journal and look for patterns'],
      ['Ownership: own the outcome, even when it isn\'t your fault', 'Extreme Ownership (Willink & Babin)'],
      ['Weekly review: score each life area honestly and pick one fix', 'Weekly review in your Journey Journal, every Sunday'],
    ],
  },
  {
    name: 'Career and tech: closing the gaps',
    why: 'The fastest route to a strong income now, and the base for the R4m path.',
    lessons: [
      ['Six STAR interview stories with your numbers', 'Service level 75%→95%, repeat calls 24%→16%, 12 leaders developed, 95% retention, 42-person group, Freshservice rules'],
      ['ServiceNow basics (top up your Freshservice experience)', 'ServiceNow University: Welcome to ServiceNow (free)', 'https://learning.servicenow.com'],
      ['ITIL 4 Foundation', 'PeopleCert or a local accredited trainer; free ITIL 4 overview videos first'],
      ['Microsoft PL-300 Power BI Data Analyst', 'Microsoft Learn (free preparation)', 'https://learn.microsoft.com/en-us/credentials/certifications/data-analyst-associate/'],
      ['Azure AI Fundamentals', 'Microsoft Learn (free preparation)', 'https://learn.microsoft.com/en-us/credentials/'],
      ['LinkedIn rebuilt around results, not duties', 'Use your new CV headline and Key Results'],
      ['Salary negotiation for your next offer', 'Never Split the Difference; know your number before the call'],
    ],
  },
];

const HILUX_TASKS = [
  'List every part still needed, with prices',
  'Mechanical: engine, gearbox, brakes and suspension safe',
  'Electrical and lights',
  'Interior and seats',
  'Glass, mirrors and locks',
  'Roadworthy certificate and licence',
  'Full respray (after the first salary)',
];

const APP_TASKS: [string, boolean][] = [
  ['Trading journal, analytics and Vision Board', true],
  ['Budget with bank statement import (CSV, Excel and PDF)', true],
  ['Life Plan, Milestones, Dream Home and Books', true],
  ['Opportunities: job ads with fit, matches and gaps', true],
  ['AI features with the Claude API', true],
  ['Journey journal, Learning and Projects', true],
  ['Use the AI features daily for a month', false],
  ['One-page case study for LinkedIn and GitHub', false],
  ['Two-minute demo video for interviews', false],
];

async function seedLearning() {
  let added = 0;
  for (const [i, t] of CURRICULUM.entries()) {
    if (await LearningTrack.exists({ name: t.name })) continue;
    await LearningTrack.create({
      name: t.name,
      why: t.why,
      order: i + 1,
      lessons: t.lessons.map(([title, resource, link]) => ({ title, resource, link: link ?? '', status: 'To do' })),
    });
    added++;
  }
  return added;
}

async function seedProjects() {
  let added = 0;
  const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
  if (!(await Project.exists({ name: 'Hilux 2.8 rebuild' }))) {
    await Project.create({
      name: 'Hilux 2.8 rebuild',
      kind: 'Car',
      goal: 'Safe, roadworthy and back on the road; the full respray comes last. Log every part and every hour.',
      budget: 40000,
      status: 'In progress',
      order: 1,
      tasks: HILUX_TASKS.map((title) => ({ title, done: false })),
      log: [{ date: today, title: 'Started the build log', detail: 'Most of the rebuild done myself so far, buying parts slowly as money allows.' }],
    });
    added++;
  }
  if (!(await Project.exists({ name: 'Gold Holdings app' }))) {
    await Project.create({
      name: 'Gold Holdings app',
      kind: 'Software',
      goal: 'My own planning platform, and proof of full-stack and AI product skills for interviews.',
      status: 'In progress',
      order: 2,
      tasks: APP_TASKS.map(([title, done]) => ({ title, done })),
      log: [
        { date: today, title: 'Added PDF statement import, AI features and the growth journey', detail: 'React, TypeScript, Express, MongoDB, Claude API.' },
      ],
    });
    added++;
  }
  return added;
}

router.post('/learning/seed', async (_req, res) => {
  try {
    res.json({ added: await seedLearning() });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

/**
 * Loads what was learned in the 1 December 2026 planning conversation.
 * Safe to run more than once: anything already there (by title) is left alone,
 * except the CV headline and strengths, which are replaced.
 */
router.post('/update-2026-12', async (_req, res) => {
  try {
    const summary: Record<string, number> = {};

    // CV
    const goal = await getOrCreateLifeGoal();
    goal.cvHeadline = 'Operations & Service Delivery Leader | 12 years leading contact-centre and service teams | ITSM (Freshservice), Power BI, Salesforce | Full-stack developer';
    goal.cvStrengths = [
      'Service level raised from 75% to 95% and sustained',
      'Repeat calls cut from 24% to 16% with Power BI reporting and coaching',
      'Led two teams (16 and 8 staff), managed six managers (2022–2024) and a 42-person cross-functional group',
      'Developed 12 team members into team leaders',
      '95% client retention, 11% growth in annual recurring revenue, turnover down 30%, productivity up 25%, absenteeism under 5%',
      'Freshservice rules and email filtering, Power BI, Salesforce, Amazon Connect, Jira; RE1 qualified',
      'Full-stack developer (HyperionDev 2025): built Gold Holdings, including AI features',
    ];
    goal.cvUpdatedAt = new Date();
    await goal.save();
    summary.cvUpdated = 1;

    // Capitec applications
    const capitec = [
      {
        title: 'Manager: Client Care Operations', company: 'Capitec Bank', location: 'South Africa', workplace: 'On-site' as const,
        status: 'Applied' as const, fitScore: 85,
        matches: [
          'Managed six managers and two client-care teams (16 and 8 staff)',
          'Service level 75%→95%; repeat calls 24%→16%; absenteeism under 5%',
          'Workforce management, QA, complaints and escalations, Power BI reporting',
          'RE1 regulatory exam passed: rare for client-care managers in banking',
        ],
        gaps: [
          { category: 'CV' as const, title: 'Send the updated CV to the Capitec recruiter for Client Care Operations', detail: 'Applied 3 Nov with the older CV; the application keeps that copy.' },
          { category: 'Skill' as const, title: 'Prepare six STAR interview stories with your numbers', detail: 'Use the Career and tech learning track.' },
          { category: 'Business' as const, title: 'Read Capitec\'s latest results: clients, strategy, client-care challenges', detail: 'Investor relations on capitecbank.co.za.' },
        ],
        notes: 'Applied 3 November 2026. Updated CV uploaded to the Capitec profile on 1 December 2026.',
      },
      {
        title: 'Team Leader: Operational Analytics (Operations Delivery)', company: 'Capitec Bank', location: 'South Africa', workplace: 'On-site' as const,
        status: 'Rejected' as const, fitScore: 50,
        matches: ['Power BI reporting on repeat calls and performance'],
        gaps: [{ category: 'Credential' as const, title: 'Microsoft PL-300 Power BI Data Analyst', detail: 'Makes analytics roles a real option.' }],
        notes: 'Unsuccessful, 7 June 2026. Mainly a data and analytics role.',
      },
      {
        title: 'Portfolio Manager', company: 'Capitec Bank', location: 'South Africa', workplace: 'On-site' as const,
        status: 'Rejected' as const, fitScore: 30,
        matches: ['Account management: 95% client retention, 11% ARR growth'],
        gaps: [],
        notes: 'Unsuccessful, 1 June 2026. Likely a credit or investment role, not a client-care match.',
      },
    ];
    summary.opportunities = 0;
    for (const o of capitec) {
      if (await Opportunity.exists({ title: o.title, company: o.company })) continue;
      await Opportunity.create(o);
      summary.opportunities++;
    }

    // Things to work on
    const actions: [string, string, string, 'High' | 'Medium'][] = [
      ['CV', 'Send the updated CV to the Capitec recruiter for Client Care Operations', 'Short note: applied 3 Nov, here are my latest results.', 'High'],
      ['Skill', 'Prepare six STAR interview stories with your numbers', 'Service level, repeat calls, 12 leaders, retention, 42-person group, Freshservice.', 'High'],
      ['Network', 'Apply to 8–10 targeted roles a week (Johannesburg, hybrid or on-site)', 'Client care / contact-centre operations manager, service delivery, service desk lead, CX operations.', 'High'],
      ['Business', 'Augility: 15 calls in a fixed morning block; track calls → demos', 'The R5,000 is paid when the calls are made. Protect it until March 2027.', 'High'],
      ['CV', 'Update LinkedIn with the new headline and Key Results', '', 'High'],
      ['CV', 'Put a rand figure on the KPI redesign cost saving', 'Even an estimate you can explain in an interview.', 'Medium'],
      ['Wellbeing', 'Journal and tick habits in Gold Holdings for 30 days straight', 'Journey page. Build the identity first.', 'Medium'],
      ['Skill', 'Investing foundations: finish the first four lessons', 'Learning page. Knowledge now, investing once income is steady.', 'Medium'],
    ];
    const existingTitles = new Set((await DevAction.find({}, { title: 1 })).map((a) => a.title.toLowerCase()));
    const freshActions = actions.filter(([category, title]) => !existingTitles.has(title.toLowerCase()) && (ACTION_CATEGORIES as string[]).includes(category));
    if (freshActions.length) {
      await DevAction.insertMany(freshActions.map(([category, title, detail, priority]) => ({ category, title, detail, priority, status: 'To do' })));
    }
    summary.actions = freshActions.length;

    // Milestones
    const milestones: [MilestoneArea, string, string, MilestoneStatus, string][] = [
      ['Money', 'Income of at least R25,000 a month secured', '2027-02-28', 'To do', 'About three months of runway from December 2026.'],
      ['Career', 'Capitec Client Care Operations: interview', '2026-12-31', 'In progress', 'Applied 3 Nov 2026. Updated CV sent to the recruiter.'],
      ['Augility', 'Augility contract ends: renew, move to commission, or stop', '2027-03-31', 'To do', 'Decide in February, based on calls → demos.'],
    ];
    summary.milestones = 0;
    for (const [area, title, date, status, notes] of milestones) {
      if (await Milestone.exists({ title })) continue;
      await Milestone.create({ area, title, targetDate: new Date(`${date}T00:00:00Z`), status, notes });
      summary.milestones++;
    }

    // Books
    const books: [string, string, string, string, string, string][] = [
      ['Meditations', 'Marcus Aurelius', 'Mindset', '2026-12', 'Stoic calm under pressure: control what you can, let go of the rest.', 'Read one passage each morning and write one line about it in the journal.'],
      ['The Little Book of Common Sense Investing', 'John C. Bogle', 'Investing', '2027-01', 'Why low-cost index funds beat most active investors over time.', 'Compare the costs (TER) of three JSE Top 40 and global ETFs.'],
      ['Financial Intelligence', 'Karen Berman & Joe Knight', 'Business', '2027-02', 'Read the three financial statements with confidence.', 'Read Capitec\'s income statement and balance sheet, and explain them in your own words.'],
      ['The Personal MBA', 'Josh Kaufman', 'Business', '2027-03', 'The core of business school in one book: value, sales, finance, systems.', 'Map Augility\'s value, sales and delivery on one page.'],
      ['The Obstacle Is the Way', 'Ryan Holiday', 'Mindset', '2027-04', 'Turning setbacks (job rejections, the hijacking, the rebuild) into fuel.', 'Write down one obstacle a week and the opportunity inside it.'],
      ['The Intelligent Investor', 'Benjamin Graham', 'Investing', '2027-06', 'The classic on investing with a margin of safety. Start with chapters 8 and 20.', 'Write your own investment policy.'],
    ];
    const lastBook = await Book.findOne().sort({ order: -1 });
    let order = lastBook?.order ?? 0;
    summary.books = 0;
    for (const [title, author, category, targetMonth, whyRead, actionToTake] of books) {
      if (await Book.exists({ title })) continue;
      await Book.create({ title, author, category, targetMonth, whyRead, actionToTake, status: 'To read', order: ++order });
      summary.books++;
    }

    // Budget: a line for the Hilux so parts spending is visible
    summary.budgetItems = 0;
    if (!(await BudgetItem.exists({ name: 'Hilux parts' }))) {
      const lastItem = await BudgetItem.findOne().sort({ order: -1 });
      await BudgetItem.create({
        name: 'Hilux parts', type: 'Living', amount: 0, keywords: ['goldwagen', 'midas', 'autozone', 'auto parts', 'spares'],
        notes: 'Set a monthly cap so the rebuild does not eat the runway.', order: (lastItem?.order ?? 0) + 1,
      });
      summary.budgetItems++;
    }

    summary.learningTracks = await seedLearning();
    summary.projects = await seedProjects();
    await getOrCreateJourneySettings();

    res.json(summary);
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

export default router;
