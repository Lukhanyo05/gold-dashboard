import { Router } from 'express';
import { Milestone, MILESTONE_AREAS, MILESTONE_STATUSES } from '../models/Milestone';

/** Life-plan milestones and the education / certification tracker. */
const router = Router();

function errMsg(err: unknown) {
  return (err as Error).message;
}

function toDate(v: unknown): Date | null {
  if (!v) return null;
  const d = new Date(String(v));
  return isNaN(d.getTime()) ? null : d;
}

router.get('/', async (_req, res) => {
  try {
    const list = await Milestone.find().sort({ targetDate: 1, createdAt: 1 });
    const done = list.filter((m) => m.status === 'Done').length;
    const now = new Date();
    const overdue = list.filter((m) => m.status !== 'Done' && m.targetDate && m.targetDate < now).length;
    const education = list.filter((m) => m.area === 'Education');
    res.json({
      milestones: list,
      stats: {
        total: list.length,
        done,
        overdue,
        progressPct: list.length ? Math.round((done / list.length) * 100) : 0,
        educationCost: education.reduce((s, m) => s + (m.cost ?? 0), 0),
        educationPaid: education.filter((m) => m.status === 'Done').reduce((s, m) => s + (m.cost ?? 0), 0),
      },
    });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

router.post('/', async (req, res) => {
  try {
    const { area, title, targetDate, status, notes, provider, cost } = req.body;
    if (!title || !String(title).trim()) return res.status(400).json({ error: 'A title is required' });
    if (!MILESTONE_AREAS.includes(area)) return res.status(400).json({ error: 'Pick a valid area' });
    const s = MILESTONE_STATUSES.includes(status) ? status : 'To do';
    const m = await Milestone.create({
      area,
      title: String(title).trim(),
      targetDate: toDate(targetDate),
      status: s,
      doneAt: s === 'Done' ? new Date() : null,
      notes: notes ?? '',
      provider: provider ?? '',
      cost: cost === '' || cost == null || isNaN(Number(cost)) ? null : Number(cost),
    });
    res.status(201).json(m);
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const m = await Milestone.findById(req.params.id);
    if (!m) return res.status(404).json({ error: 'Milestone not found' });
    const { area, title, targetDate, status, notes, provider, cost } = req.body;
    if (area !== undefined) {
      if (!MILESTONE_AREAS.includes(area)) return res.status(400).json({ error: 'Pick a valid area' });
      m.area = area;
    }
    if (title !== undefined) m.title = String(title).trim();
    if (targetDate !== undefined) m.targetDate = toDate(targetDate);
    if (status !== undefined) {
      if (!MILESTONE_STATUSES.includes(status)) return res.status(400).json({ error: 'Pick a valid status' });
      if (status === 'Done' && m.status !== 'Done') m.doneAt = new Date();
      if (status !== 'Done') m.doneAt = null;
      m.status = status;
    }
    if (notes !== undefined) m.notes = notes;
    if (provider !== undefined) m.provider = provider;
    if (cost !== undefined) m.cost = cost === '' || cost == null || isNaN(Number(cost)) ? null : Number(cost);
    await m.save();
    res.json(m);
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const result = await Milestone.findByIdAndDelete(req.params.id);
    if (!result) return res.status(404).json({ error: 'Milestone not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

/** Loads the Nov 2026 plan into an EMPTY list; refuses otherwise. */
router.post('/seed', async (_req, res) => {
  try {
    if ((await Milestone.countDocuments()) > 0) {
      return res.status(409).json({ error: 'Milestones already exist — the starting plan is only loaded into an empty list.' });
    }
    type Row = [string, string, string, string, string, string?, number?];
    const rows: Row[] = [
      ['Debt', 'Get settlement letters from DirectAxis, Capfin and Standard Bank', '2026-12-05', 'To do', 'Ask for a discount for paying in full, once-off. Get it in writing.'],
      ['Debt', 'Retirement payout received', '2026-12-31', 'In progress', 'R268,912.68 after tax (fund\'s figure).'],
      ['Debt', 'DirectAxis R165,000 settled first (27.25%)', '2027-01-15', 'To do', 'Get a paid-up letter.'],
      ['Debt', 'Capfin R14,021 settled (25%)', '2027-01-15', 'To do', 'Frees up R2,391.51 a month. Get a paid-up letter.'],
      ['Debt', 'Standard Bank: pay R89,891.68, restructure the rest', '2027-01-15', 'To do', 'About R55,108 left at 19%. Ask for 24–36 months.'],
      ['Debt', 'Credit report checked, accounts closed', '2027-02-28', 'To do', 'Matters for the future bond application.'],
      ['Money', 'UIF claim paid (~R6,000 a month)', '2026-12-15', 'In progress', 'Claim processed, waiting for payment. Temporary income.'],
      ['Money', 'Living money in an instant-access account / money market fund', '2026-12-31', 'To do', 'No notice periods while job hunting.'],
      ['Money', 'Move remaining retirement money to a preservation fund', '2027-01-31', 'To do', 'Keeps growing tax-free.'],
      ['Augility', 'Discovery session with Umzimvubu Local Municipality (Risk Manager)', '2026-12-15', 'In progress', 'Goal: an obligation-free live demo.'],
      ['Augility', 'Ask about commission on closed deals', '2026-12-15', 'To do', 'To grow pay beyond R5,000 a month.'],
      ['Augility', 'First live demo booked', '2027-01-31', 'To do', ''],
      ['Career', 'Two CV versions, LinkedIn and GitHub (CRM write-up) updated', '2026-12-15', 'To do', 'Product owner version and CX / service delivery version.'],
      ['Career', 'Job offer accepted (R500k+)', '2027-02-28', 'To do', 'Plan A: product owner. Plan B: senior CX / service delivery.'],
      ['Career', 'Promotion or product move (R650k–R800k)', '2028-02-28', 'To do', 'Results on one page.'],
      ['Career', 'Senior product owner / product manager (R850k+)', '2029-10-01', 'To do', ''],
      ['Education', 'Microsoft PL-300 Power BI Data Analyst', '2027-02-28', 'To do', 'Free prep on Microsoft Learn.', 'Microsoft', 3500],
      ['Education', 'Professional Scrum Product Owner I (PSPO I)', '2027-04-30', 'To do', '$200. Free Scrum Guide + open assessment.', 'Scrum.org', 3600],
      ['Education', 'AWS Certified Cloud Practitioner', '2027-06-30', 'To do', '$100.', 'Amazon Web Services', 1800],
      ['Education', 'ITIL 4 Foundation', '2027-12-15', 'To do', 'R4k–R10k with a course; pick a cheaper provider.', 'PeopleCert (local trainer)', 5000],
      ['Education', 'UNISA BCom, part-time (first semester)', '2028-02-01', 'To do', 'About R2,290 a module. Ask about credits from the Higher Certificate.', 'UNISA', 9160],
      ['Trading', '50 trades journaled at 1–2% risk (demo or micro account)', '2027-02-28', 'To do', 'No loans for trading.'],
      ['Trading', 'Journal review: positive expectancy?', '2027-03-31', 'To do', 'Only add capital from income if yes.'],
      ['House', 'First home bought under R1.21m', '2029-11-30', 'To do', 'Step 1 toward Dainfern or Kyalami.'],
      ['House', 'Dainfern or Kyalami home (~R5m–R6m)', '2032-12-31', 'To do', 'Needs about R1.1m cash and ~R180k a month gross income.'],
    ];
    await Milestone.insertMany(
      rows.map(([area, title, date, status, notes, provider, cost]) => ({
        area,
        title,
        targetDate: new Date(`${date}T00:00:00Z`),
        status,
        notes,
        provider: provider ?? '',
        cost: cost ?? null,
      }))
    );
    res.status(201).json({ inserted: rows.length });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

export default router;
