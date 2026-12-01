import { Router } from 'express';
import { BudgetItem } from '../models/BudgetItem';
import { BankTransaction } from '../models/BankTransaction';
import { Debt } from '../models/Debt';
import { Milestone } from '../models/Milestone';
import { DreamHome } from '../models/DreamHome';
import { CareerRole, DevAction, ACTION_CATEGORIES, getOrCreateLifeGoal } from '../models/Career';
import { Opportunity, WORKPLACES } from '../models/Opportunity';
import { homeFigures, round2 } from '../services/homeMath';
import { JourneyEntry, LearningTrack, Project } from '../models/Journey';
import { AiError, aiConfigured, askStructured, askText, fastModel, smartModel, type ChatMessage } from '../services/ai';

/**
 * AI helpers built on the Claude API:
 *   POST /sort-transactions  files uncategorised bank lines under budget items
 *   POST /analyse-job        reads a pasted job ad and drafts fit, matches and gaps
 *   POST /ask                answers questions about the plan from the saved data
 */
const router = Router();

function fail(res: import('express').Response, err: unknown) {
  const status = err instanceof AiError ? err.status : 500;
  res.status(status).json({ error: (err as Error).message });
}

const day = (d?: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

router.get('/status', (_req, res) => {
  res.json({ configured: aiConfigured(), model: smartModel(), fastModel: fastModel() });
});

// ---------- Sort bank transactions ----------

interface SortAnswer {
  assignments: { line: number; item: number }[];
  keywords?: { item: number; keyword: string }[];
}

router.post('/sort-transactions', async (_req, res) => {
  try {
    const items = await BudgetItem.find().sort({ order: 1, createdAt: 1 });
    if (!items.length) return res.status(400).json({ error: 'Add budget items first, so the AI has categories to file under.' });
    const txs = await BankTransaction.find({ budgetItem: null, manualCategory: false }).sort({ date: -1 }).limit(120);
    if (!txs.length) return res.json({ checked: 0, filed: 0, keywordsAdded: 0 });

    const itemList = items.map((it, i) => `${i}. ${it.name} [${it.type === 'Income' ? 'money in' : 'money out'}]${it.notes ? ` — ${it.notes}` : ''}`).join('\n');
    const lineList = txs.map((t, i) => `${i}. ${t.amount > 0 ? 'IN ' : 'OUT'} R${Math.abs(t.amount).toFixed(2)} | ${t.description}`).join('\n');

    const answer = await askStructured<SortAnswer>({
      model: fastModel(),
      maxTokens: 4000,
      system:
        'You file South African bank statement lines under a person\'s own budget items. ' +
        'Only use an item when you are fairly sure; otherwise give -1. Money-in lines can only go under money-in items, money-out lines only under money-out items. ' +
        'Also suggest short lower-case keywords (a merchant or payee word that appears in the description, e.g. "checkers", "vodacom", "directaxis") so future statements file themselves. Never suggest generic words like "pos", "purchase", "payment", "debit", "fee".',
      prompt: `Budget items:\n${itemList}\n\nBank lines:\n${lineList}`,
      toolName: 'file_transactions',
      toolDescription: 'Record which budget item each bank line belongs to, and keyword suggestions.',
      schema: {
        type: 'object',
        properties: {
          assignments: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                line: { type: 'integer', description: 'Bank line number' },
                item: { type: 'integer', description: 'Budget item number, or -1 if unsure' },
              },
              required: ['line', 'item'],
            },
          },
          keywords: {
            type: 'array',
            items: {
              type: 'object',
              properties: { item: { type: 'integer' }, keyword: { type: 'string' } },
              required: ['item', 'keyword'],
            },
          },
        },
        required: ['assignments'],
      },
    });

    let filed = 0;
    for (const a of answer.assignments ?? []) {
      const t = txs[a.line];
      const it = a.item >= 0 ? items[a.item] : undefined;
      if (!t || !it) continue;
      if ((t.amount > 0) !== (it.type === 'Income')) continue; // wrong direction
      t.budgetItem = it._id;
      await t.save();
      filed++;
    }

    const banned = new Set(['pos', 'purchase', 'payment', 'debit', 'credit', 'fee', 'fees', 'transfer', 'card', 'order', 'internet', 'pmt', 'ib']);
    let keywordsAdded = 0;
    for (const k of answer.keywords ?? []) {
      const it = items[k.item];
      const word = String(k.keyword ?? '').trim().toLowerCase();
      if (!it || word.length < 3 || word.length > 40 || banned.has(word) || it.keywords.includes(word)) continue;
      if (!txs.some((t) => t.description.toLowerCase().includes(word))) continue;
      if (items.some((other) => other !== it && other.keywords.includes(word))) continue;
      it.keywords.push(word);
      keywordsAdded++;
    }
    await Promise.all(items.filter((it) => it.isModified('keywords')).map((it) => it.save()));

    res.json({ checked: txs.length, filed, keywordsAdded });
  } catch (err) {
    fail(res, err);
  }
});

// ---------- Read a job ad ----------

interface JobDraft {
  title: string;
  company: string;
  location: string;
  workplace: string;
  salaryNote: string;
  fitScore: number;
  matches: string[];
  gaps: { category: string; title: string; detail: string }[];
  notes: string;
}

async function profileText() {
  const [goal, roles, actions, milestones] = await Promise.all([
    getOrCreateLifeGoal(),
    CareerRole.find().sort({ stage: 1 }),
    DevAction.find(),
    Milestone.find(),
  ]);
  return [
    `CV headline: ${goal.cvHeadline || '(not set)'}`,
    `CV strengths: ${goal.cvStrengths.join('; ') || '(not set)'}`,
    `Salary: R${goal.currentSalary.toLocaleString('en-ZA')} a year now; goal R${goal.targetSalary.toLocaleString('en-ZA')} by ${goal.targetYear}.`,
    `Career ladder: ${roles.map((r) => `${r.title} (${r.status})`).join(' → ') || '(not set)'}`,
    `Already done: ${[...milestones.filter((m) => m.status === 'Done').map((m) => m.title), ...actions.filter((a) => a.status === 'Done').map((a) => a.title)].join('; ') || '(nothing recorded)'}`,
    `Working on: ${actions.filter((a) => a.status !== 'Done').map((a) => a.title).join('; ') || '(nothing recorded)'}`,
  ].join('\n');
}

router.post('/analyse-job', async (req, res) => {
  try {
    const text = String(req.body?.text ?? '').trim();
    if (text.length < 80) return res.status(400).json({ error: 'Paste the whole job ad (title, duties and requirements).' });
    const draft = await askStructured<JobDraft>({
      maxTokens: 2500,
      system:
        'You are a frank South African career coach. Compare a job ad with the candidate\'s profile and judge their fit honestly — do not flatter. ' +
        'fitScore is 0-100: how likely an interview is today. Matches are specific requirements they already meet. ' +
        'Gaps are concrete things to do or get, each one action (a course, a certification, a project, a CV change), preferring free or low-cost South African-available options. ' +
        'Write in plain English, in short phrases.',
      prompt: `Candidate profile:\n${await profileText()}\n\nJob ad:\n${text.slice(0, 20000)}`,
      toolName: 'job_fit',
      toolDescription: 'Record the job details and the candidate\'s fit.',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          company: { type: 'string' },
          location: { type: 'string' },
          workplace: { type: 'string', enum: WORKPLACES },
          salaryNote: { type: 'string', description: 'Salary if the ad gives one, else an empty string' },
          fitScore: { type: 'integer', minimum: 0, maximum: 100 },
          matches: { type: 'array', items: { type: 'string' } },
          gaps: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                category: { type: 'string', enum: ACTION_CATEGORIES },
                title: { type: 'string', description: 'The action, under 80 characters' },
                detail: { type: 'string', description: 'Where or how, one sentence' },
              },
              required: ['category', 'title', 'detail'],
            },
          },
          notes: { type: 'string', description: 'Two or three sentences: overall verdict and the biggest risk' },
        },
        required: ['title', 'company', 'location', 'workplace', 'salaryNote', 'fitScore', 'matches', 'gaps', 'notes'],
      },
    });
    res.json({
      ...draft,
      workplace: (WORKPLACES as string[]).includes(draft.workplace) ? draft.workplace : 'On-site',
      fitScore: Math.max(0, Math.min(100, Math.round(Number(draft.fitScore) || 0))),
      gaps: (draft.gaps ?? []).map((g) => ({
        ...g,
        category: (ACTION_CATEGORIES as string[]).includes(g.category) ? g.category : 'Skill',
      })),
    });
  } catch (err) {
    fail(res, err);
  }
});

// ---------- Ask about the plan ----------

async function planSnapshot(): Promise<string> {
  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 1));
  const [goal, roles, actions, items, txs, debts, milestones, homes, opps] = await Promise.all([
    getOrCreateLifeGoal(),
    CareerRole.find().sort({ stage: 1 }),
    DevAction.find(),
    BudgetItem.find().sort({ order: 1 }),
    BankTransaction.find({ date: { $gte: start } }).populate('budgetItem', 'name'),
    Debt.find(),
    Milestone.find().sort({ targetDate: 1 }),
    DreamHome.find().sort({ order: 1 }),
    Opportunity.find().sort({ updatedAt: -1 }).limit(15),
  ]);
  const [journal, learning, projects] = await Promise.all([
    JourneyEntry.find().sort({ date: -1 }).limit(21),
    LearningTrack.find().sort({ order: 1 }),
    Project.find().sort({ order: 1 }),
  ]);

  // Spending by month and budget item, for the last three months.
  const byMonth: Record<string, Record<string, number>> = {};
  for (const t of txs) {
    const m = t.date.toISOString().slice(0, 7);
    const name = (t.budgetItem as unknown as { name?: string } | null)?.name ?? (t.amount > 0 ? 'Unsorted money in' : 'Unsorted money out');
    byMonth[m] ??= {};
    byMonth[m][name] = round2((byMonth[m][name] ?? 0) + t.amount);
  }

  const snapshot = {
    today: day(now),
    careerGoal: {
      currentSalary: goal.currentSalary, targetSalary: goal.targetSalary, targetYear: goal.targetYear,
      cvHeadline: goal.cvHeadline, cvStrengths: goal.cvStrengths,
    },
    careerLadder: roles.map((r) => ({ title: r.title, status: r.status, salary: `R${r.salaryMin}-R${r.salaryMax}`, years: `${r.yearFrom}-${r.yearTo}` })),
    thingsToWorkOn: actions.map((a) => ({ title: a.title, category: a.category, priority: a.priority, status: a.status, due: day(a.dueDate) })),
    monthlyBudgetPlan: items.map((i) => ({ name: i.name, type: i.type, amount: i.amount })),
    bankActualsByMonth: byMonth,
    debts: debts.map((d) => ({ name: d.name, balance: d.balance, interestRatePct: d.interestRate, monthlyPayment: d.monthlyPayment, payFromPayout: d.payFromPayout, settled: d.settled })),
    milestones: milestones.map((m) => ({ title: m.title, area: m.area, status: m.status, target: day(m.targetDate), cost: m.cost })),
    dreamHomes: homes.map((h) => ({ name: h.name, location: h.location, price: h.price, savedSoFar: h.savedSoFar, target: day(h.targetDate), ...homeFigures(h) })),
    jobOpportunities: opps.map((o) => ({ title: o.title, company: o.company, status: o.status, fitScore: o.fitScore, gaps: o.gaps.map((g) => g.title) })),
    recentJournal: journal.map((e) => ({
      date: e.date, kind: e.kind, energy: e.energy, focus: e.focus, wins: e.wins, lessons: e.lessons, learned: e.learned, tomorrow: e.tomorrow,
      habitsDone: e.habits.filter((h) => h.done).map((h) => h.name), habitsMissed: e.habits.filter((h) => !h.done).map((h) => h.name),
      scores: e.scores,
    })),
    learning: learning.map((t) => ({
      track: t.name, done: t.lessons.filter((l) => l.status === 'Done').length, total: t.lessons.length,
      lessons: t.lessons.map((l) => ({ title: l.title, status: l.status, myNotes: l.notes || undefined })),
    })),
    projects: projects.map((p) => ({
      name: p.name, status: p.status, budget: p.budget, spent: round2(p.log.reduce((s, e) => s + (e.cost ?? 0), 0)),
      openTasks: p.tasks.filter((t) => !t.done).map((t) => t.title), recentLog: p.log.slice(-5).map((e) => `${day(e.date)}: ${e.title}`),
    })),
  };
  return JSON.stringify(snapshot);
}

router.post('/ask', async (req, res) => {
  try {
    const question = String(req.body?.question ?? '').trim();
    if (!question) return res.status(400).json({ error: 'Ask a question.' });
    const history: ChatMessage[] = (Array.isArray(req.body?.history) ? req.body.history : [])
      .filter((m: ChatMessage) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string')
      .slice(-10)
      .map((m: ChatMessage) => ({ role: m.role, content: m.content.slice(0, 4000) }));

    const answer = await askText({
      maxTokens: 1200,
      system:
        'You are the assistant inside Gold Holdings, a personal planning app for its owner in South Africa. ' +
        'Answer questions about their budget, debts, dream home, milestones, career plan, job opportunities, journal, habits, learning and projects using the data below; amounts are in rand. ' +
        'When they ask about mindset or motivation, ground the answer in what their journal and habits actually show. ' +
        'Work figures out exactly from the data and show the sum briefly. If the data does not hold the answer, say what is missing. ' +
        'Be direct and practical, and honest when something in the plan does not add up. Keep answers short, using a short list only when it helps. ' +
        'You are not a licensed financial adviser: for investment, tax or debt decisions give the facts and options, not a firm recommendation.\n\n' +
        `<plan_data>\n${await planSnapshot()}\n</plan_data>`,
      messages: [...history, { role: 'user', content: question.slice(0, 4000) }],
    });
    res.json({ answer });
  } catch (err) {
    fail(res, err);
  }
});

export default router;
