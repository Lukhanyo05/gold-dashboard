import { Router } from 'express';
import {
  CareerRole, DevAction, getOrCreateLifeGoal,
  ROLE_STATUSES, ACTION_CATEGORIES, ACTION_PRIORITIES, ACTION_STATUSES,
} from '../models/Career';
import { BudgetItem } from '../models/BudgetItem';
import { BankTransaction } from '../models/BankTransaction';
import { Milestone } from '../models/Milestone';
import { DreamHome } from '../models/DreamHome';
import { Book } from '../models/Book';
import { homeFigures, round2 } from '../services/homeMath';

/**
 * Career path to the salary target, development actions, and the Life Plan
 * dashboard overview that pulls budget, milestones, homes and books together.
 */
const router = Router();

function errMsg(err: unknown) {
  return (err as Error).message;
}

function toDate(v: unknown): Date | null {
  if (!v) return null;
  const d = new Date(String(v));
  return isNaN(d.getTime()) ? null : d;
}

function strList(v: unknown): string[] {
  const list = Array.isArray(v) ? v : String(v ?? '').split('\n');
  return list.map((s) => String(s).trim()).filter(Boolean).slice(0, 30);
}

// ---------- Goal + CV snapshot ----------

router.get('/goal', async (_req, res) => {
  try {
    res.json(await getOrCreateLifeGoal());
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

router.patch('/goal', async (req, res) => {
  try {
    const g = await getOrCreateLifeGoal();
    const { currentSalary, targetSalary, targetYear, cvHeadline, cvStrengths, cvUpdatedAt } = req.body;
    if (currentSalary !== undefined) g.currentSalary = Math.max(0, Number(currentSalary) || 0);
    if (targetSalary !== undefined) g.targetSalary = Math.max(0, Number(targetSalary) || 0);
    if (targetYear !== undefined) g.targetYear = Number(targetYear) || g.targetYear;
    if (cvHeadline !== undefined) g.cvHeadline = String(cvHeadline).trim();
    if (cvStrengths !== undefined) g.cvStrengths = strList(cvStrengths);
    if (cvUpdatedAt !== undefined) g.cvUpdatedAt = toDate(cvUpdatedAt);
    await g.save();
    res.json(g);
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

// ---------- Career ladder ----------

router.get('/roles', async (_req, res) => {
  try {
    res.json(await CareerRole.find().sort({ stage: 1, yearFrom: 1 }));
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

function applyRole(r: InstanceType<typeof CareerRole>, body: Record<string, unknown>) {
  for (const f of ['title', 'examples', 'sourceUrl', 'notes'] as const) {
    if (body[f] !== undefined) (r as any)[f] = String(body[f] ?? '').trim();
  }
  for (const f of ['stage', 'salaryMin', 'salaryMax', 'yearFrom', 'yearTo'] as const) {
    if (body[f] !== undefined && !isNaN(Number(body[f]))) (r as any)[f] = Number(body[f]);
  }
  if (body.requirements !== undefined) r.requirements = strList(body.requirements);
  if (body.status !== undefined) {
    if (!ROLE_STATUSES.includes(body.status as any)) throw Object.assign(new Error('Pick a valid status'), { status: 400 });
    r.status = body.status as any;
  }
}

router.post('/roles', async (req, res) => {
  try {
    if (!req.body.title) return res.status(400).json({ error: 'A role title is required' });
    const last = await CareerRole.findOne().sort({ stage: -1 });
    const r = new CareerRole({
      stage: (last?.stage ?? 0) + 1, title: 'x', salaryMin: 0, salaryMax: 0,
      yearFrom: new Date().getFullYear(), yearTo: new Date().getFullYear(),
    });
    applyRole(r, req.body);
    await r.save();
    res.status(201).json(r);
  } catch (err) {
    res.status((err as any).status ?? 500).json({ error: errMsg(err) });
  }
});

router.patch('/roles/:id', async (req, res) => {
  try {
    const r = await CareerRole.findById(req.params.id);
    if (!r) return res.status(404).json({ error: 'Role not found' });
    applyRole(r, req.body);
    await r.save();
    res.json(r);
  } catch (err) {
    res.status((err as any).status ?? 500).json({ error: errMsg(err) });
  }
});

router.delete('/roles/:id', async (req, res) => {
  try {
    const result = await CareerRole.findByIdAndDelete(req.params.id);
    if (!result) return res.status(404).json({ error: 'Role not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

// ---------- Development actions ----------

router.get('/actions', async (_req, res) => {
  try {
    res.json(await DevAction.find().sort({ status: 1, dueDate: 1, createdAt: 1 }));
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

function applyAction(a: InstanceType<typeof DevAction>, body: Record<string, unknown>) {
  if (body.title !== undefined) a.title = String(body.title).trim();
  if (body.detail !== undefined) a.detail = String(body.detail ?? '').trim();
  if (body.dueDate !== undefined) a.dueDate = toDate(body.dueDate);
  if (body.category !== undefined) {
    if (!ACTION_CATEGORIES.includes(body.category as any)) throw Object.assign(new Error('Pick a valid category'), { status: 400 });
    a.category = body.category as any;
  }
  if (body.priority !== undefined) {
    if (!ACTION_PRIORITIES.includes(body.priority as any)) throw Object.assign(new Error('Pick a valid priority'), { status: 400 });
    a.priority = body.priority as any;
  }
  if (body.status !== undefined) {
    if (!ACTION_STATUSES.includes(body.status as any)) throw Object.assign(new Error('Pick a valid status'), { status: 400 });
    if (body.status === 'Done' && a.status !== 'Done') a.doneAt = new Date();
    if (body.status !== 'Done') a.doneAt = null;
    a.status = body.status as any;
  }
}

router.post('/actions', async (req, res) => {
  try {
    if (!req.body.title) return res.status(400).json({ error: 'A title is required' });
    const a = new DevAction({ category: 'Skill', title: 'x' });
    applyAction(a, req.body);
    await a.save();
    res.status(201).json(a);
  } catch (err) {
    res.status((err as any).status ?? 500).json({ error: errMsg(err) });
  }
});

router.patch('/actions/:id', async (req, res) => {
  try {
    const a = await DevAction.findById(req.params.id);
    if (!a) return res.status(404).json({ error: 'Action not found' });
    applyAction(a, req.body);
    await a.save();
    res.json(a);
  } catch (err) {
    res.status((err as any).status ?? 500).json({ error: errMsg(err) });
  }
});

router.delete('/actions/:id', async (req, res) => {
  try {
    const result = await DevAction.findByIdAndDelete(req.params.id);
    if (!result) return res.status(404).json({ error: 'Action not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

// ---------- Starting plan ----------

/**
 * The executive path and development plan from the December 2026 chat,
 * loaded only when both lists are empty. Salary bands are rand per year,
 * from PayScale / TalentUp / Robert Walters / PwC figures seen then.
 */
router.post('/seed', async (_req, res) => {
  try {
    const [roleCount, actionCount] = await Promise.all([CareerRole.countDocuments(), DevAction.countDocuments()]);
    if (roleCount > 0 || actionCount > 0) {
      return res.status(409).json({ error: 'Your career plan already has items — the starting plan is only loaded into an empty plan.' });
    }
    await getOrCreateLifeGoal();

    await CareerRole.insertMany([
      {
        stage: 1, title: 'Product Owner or Senior CX / Service Delivery Manager',
        examples: 'Product Owner, Senior CX Manager, Service Delivery Manager, CX Operations Manager',
        salaryMin: 500000, salaryMax: 760000, yearFrom: 2027, yearTo: 2028, status: 'Next',
        requirements: ['Two tailored CVs', 'PL-300 + PSPO I', 'Referrals from MultiChoice network', 'Offer of R500k+'],
        sourceUrl: 'https://www.payscale.com/research/ZA/Job=Product_Owner/Salary/e8f31aed/Mid-Career',
        notes: 'Plan A product owner, Plan B senior CX or service delivery — take the first good offer and grow into product.',
      },
      {
        stage: 2, title: 'Senior Product Owner / Product Manager',
        examples: 'Senior Product Owner, Product Manager, Digital Product Manager',
        salaryMin: 750000, salaryMax: 1000000, yearFrom: 2028, yearTo: 2030, status: 'Future',
        requirements: ['Own a product area end to end', 'Measurable results on one page', 'AWS + ITIL done', 'UNISA degree under way'],
        sourceUrl: 'https://www.payscale.com/research/ZA/Job=Product_Manager%2C_Software/Salary/fdb6f0a4/Experienced',
      },
      {
        stage: 3, title: 'Head of Product / Head of Customer Experience',
        examples: 'Head of Product, Head of CX, Head of Digital Operations',
        salaryMin: 1200000, salaryMax: 1700000, yearFrom: 2030, yearTo: 2032, status: 'Future',
        requirements: ['Lead managers and a budget', 'Business cases and P&L understanding', 'Degree complete', 'Known name in SA product / CX circles'],
        sourceUrl: 'https://talentup.io/salary/Head%20of%20Product/South%20Africa',
      },
      {
        stage: 4, title: 'Director / General Manager (Product, Digital or CX)',
        examples: 'Product Director, GM Digital, Director of Customer Experience',
        salaryMin: 1500000, salaryMax: 2800000, yearFrom: 2032, yearTo: 2035, status: 'Future',
        requirements: ['Own a P&L', 'MBA or PDBA (GIBS, Wits, UCT, Henley)', 'Executive sponsor', 'Strategy and board-level communication'],
        sourceUrl: 'https://www.payscale.com/research/ZA/Job=Product_Management_Director/Salary/8c01f8e7/Experienced-Business-Strategy',
        notes: 'Total pay at this level includes bonuses; base alone is usually lower.',
      },
      {
        stage: 5, title: 'C-suite: Chief Product / Operations / Customer Officer',
        examples: 'CPO, COO, Chief Customer Officer, Managing Director',
        salaryMin: 2700000, salaryMax: 4500000, yearFrom: 2035, yearTo: 2038, status: 'Future',
        requirements: ['Large corporate or fast-growing company', 'Track record of growing revenue', 'Board exposure (IoDSA)', 'Short- and long-term incentives in the package'],
        sourceUrl: 'https://www.robertwaltersafrica.com/our-services/salary-survey/chief-executive-officer-salaries.html',
        notes: 'R4m a year in South Africa is usually a total package with incentives at a large company — or owner earnings from your own business (Gold Holdings).',
      },
    ]);

    type A = [string, string, string, string, string?];
    const actions: A[] = [
      // CV
      ['CV', 'Change the headline from admin team leader to "Customer Experience & Product Operations Leader"', 'The current headline targets a team-leader admin role. Lead with the level you are aiming for.', 'High', '2026-12-10'],
      ['CV', 'Rewrite the profile in 3 lines with your biggest numbers', '42-person product group, 25% delivery efficiency, 18% ARR growth, 95% retention — plus full stack and Power BI.', 'High', '2026-12-10'],
      ['CV', 'Move the Product Growth Lead role to the top and explain the overlap', 'Aug 2024–Jul 2026 and Aug 2025–Jul 2026 overlap; say they ran concurrently.', 'High', '2026-12-10'],
      ['CV', 'Put a rand value on results', 'What was 18% ARR growth worth in rand? How many customers, what budget, what CSAT/NPS?', 'High', '2026-12-15'],
      ['CV', 'Rename Augility to "Business Development Consultant (contract)" and quantify it', 'Drop "informal". Add meetings booked, demos, pipeline value, CRM you built.', 'Medium', '2026-12-15'],
      ['CV', 'Add a technical skills line', 'Power BI, Amazon Connect, Freshservice, Jira, React, Node/Express, TypeScript, MongoDB.', 'Medium', '2026-12-15'],
      ['CV', 'Add a Projects section with the live Gold Holdings dashboard', 'Link the Render app and GitHub — proof you can build, not just manage.', 'Medium', '2026-12-15'],
      ['CV', 'Add LinkedIn and GitHub links to the header', '', 'Medium', '2026-12-15'],
      ['CV', 'Add "Certifications in progress"', 'PL-300 (Feb 2027), PSPO I (Apr 2027).', 'Medium', '2026-12-15'],
      ['CV', 'Trim to two pages', 'Cut the 2015–2021 role to three bullets.', 'Low', '2026-12-20'],
      // Credentials
      ['Credential', 'NQF7 degree: UNISA BCom or Advanced Diploma, part-time', 'Many Head-of and Director roles filter on a degree.', 'High', '2031-12-31'],
      ['Credential', 'MBA or PDBA (GIBS, Wits, UCT or Henley)', 'The usual gate to Director and C-suite roles in South Africa. Aim to have an employer fund it.', 'Medium', '2034-12-31'],
      // Skills
      ['Skill', 'Financial acumen: P&L, budgets and business cases', 'Executives are judged on money. A finance-for-non-financial-managers course closes this gap.', 'High', '2028-06-30'],
      ['Skill', 'Product strategy, discovery and roadmaps', 'Inspired (Cagan) plus PSPO I, then practise in your next role.', 'High', '2027-12-31'],
      ['Skill', 'Data and AI literacy for leaders', 'Use Power BI and AI tools to make decisions faster; show it in results.', 'Medium', '2028-12-31'],
      ['Skill', 'Executive communication', 'One-page strategy notes and board-style presentations. Practise on every update you send.', 'Medium', '2029-06-30'],
      // Leadership
      ['Leadership', 'Find a mentor who is already an executive', 'One coffee a month. Ask former MultiChoice leaders first.', 'High', '2027-03-31'],
      ['Leadership', 'Own a budget or P&L', 'The biggest jump from manager to Head-of. Ask for it in your first year.', 'High', '2029-12-31'],
      ['Leadership', 'Build a sponsor in your next company', 'A senior leader who puts your name forward for promotions.', 'Medium', '2028-06-30'],
      // Network
      ['Network', 'Post on LinkedIn twice a month', 'Lessons from CX, product and building your own app.', 'Medium', '2027-01-31'],
      ['Network', 'Join a product or CX community', 'e.g. ProductTank Johannesburg or a CX professionals group.', 'Medium', '2027-03-31'],
      ['Network', 'Speak at one event a year', 'A meetup talk on CX or product counts.', 'Low', '2029-12-31'],
      // Business
      ['Business', 'Register Gold Holdings and keep clean books', 'Two years of financials make it bankable and a second income route to R4m.', 'High', '2027-03-31'],
      // Wellbeing
      ['Wellbeing', 'A simple daily routine: sleep, exercise, planning', 'With the gym paused, use home workouts or walks. Energy is an executive skill.', 'Medium', '2027-01-31'],
    ];
    await DevAction.insertMany(
      actions.map(([category, title, detail, priority, due]) => ({
        category, title, detail, priority, status: 'To do', dueDate: due ? new Date(`${due}T00:00:00Z`) : null,
      }))
    );
    res.status(201).json({ roles: 5, actions: actions.length });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

// ---------- Dashboard overview ----------

router.get('/overview', async (_req, res) => {
  try {
    const now = new Date();
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

    const [goal, roles, actions, items, txs, milestones, homes, books] = await Promise.all([
      getOrCreateLifeGoal(),
      CareerRole.find().sort({ stage: 1 }),
      DevAction.find(),
      BudgetItem.find(),
      BankTransaction.find({ date: { $gte: start, $lt: end } }),
      Milestone.find().sort({ targetDate: 1 }),
      DreamHome.find().sort({ order: 1 }),
      Book.find().sort({ order: 1 }),
    ]);

    const plannedIncome = items.filter((i) => i.type === 'Income').reduce((s, i) => s + i.amount, 0);
    const plannedCosts = items.filter((i) => i.type !== 'Income').reduce((s, i) => s + i.amount, 0);
    const actualIn = txs.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0);
    const actualOut = txs.filter((t) => t.amount < 0).reduce((s, t) => s - t.amount, 0);

    const done = milestones.filter((m) => m.status === 'Done').length;
    const upcoming = milestones.filter((m) => m.status !== 'Done').slice(0, 6);

    const nextRole = roles.find((r) => r.status === 'Next') ?? roles.find((r) => r.status === 'Future') ?? null;
    const openActions = actions.filter((a) => a.status !== 'Done');

    res.json({
      month: `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`,
      goal,
      salary: {
        current: goal.currentSalary,
        target: goal.targetSalary,
        multiple: goal.currentSalary > 0 ? Math.round((goal.targetSalary / goal.currentSalary) * 10) / 10 : null,
        nextRole,
      },
      budget: {
        hasItems: items.length > 0,
        plannedIncome: round2(plannedIncome),
        plannedCosts: round2(plannedCosts),
        plannedLeftOver: round2(plannedIncome - plannedCosts),
        actualIn: round2(actualIn),
        actualOut: round2(actualOut),
        transactionCount: txs.length,
      },
      milestones: {
        total: milestones.length,
        done,
        progressPct: milestones.length ? Math.round((done / milestones.length) * 100) : 0,
        overdue: milestones.filter((m) => m.status !== 'Done' && m.targetDate && m.targetDate < now).length,
        upcoming,
      },
      homes: homes.map((h) => ({ _id: h._id, name: h.name, price: h.price, savedSoFar: h.savedSoFar, figures: homeFigures(h) })),
      books: {
        total: books.length,
        finished: books.filter((b) => b.status === 'Finished').length,
        reading: books.filter((b) => b.status === 'Reading').map((b) => ({ _id: b._id, title: b.title, author: b.author })),
        next: books.find((b) => b.status === 'To read') ?? null,
      },
      actions: {
        total: actions.length,
        done: actions.length - openActions.length,
        highPriorityOpen: openActions.filter((a) => a.priority === 'High').length,
        cvOpen: openActions.filter((a) => a.category === 'CV').length,
      },
    });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

export default router;
