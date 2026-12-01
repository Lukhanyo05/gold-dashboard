import { Router } from 'express';
import { Opportunity, OPPORTUNITY_STATUSES, WORKPLACES, type IGap, type IOpportunity } from '../models/Opportunity';
import { DevAction, ACTION_CATEGORIES } from '../models/Career';

/** Saved job ads, fit notes, and turning their gaps into development actions. */
const router = Router();

function errMsg(err: unknown) {
  return (err as Error).message;
}

const norm = (s: string) => s.trim().toLowerCase();

function cleanList(v: unknown): string[] {
  const list = Array.isArray(v) ? v : String(v ?? '').split('\n');
  return list.map((s) => String(s).trim()).filter(Boolean).slice(0, 30);
}

function cleanGaps(v: unknown): IGap[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((g: any) => ({
      category: ACTION_CATEGORIES.includes(g?.category) ? g.category : 'Skill',
      title: String(g?.title ?? '').trim(),
      detail: String(g?.detail ?? '').trim(),
    }))
    .filter((g) => g.title)
    .slice(0, 30);
}

function apply(o: InstanceType<typeof Opportunity>, body: Record<string, unknown>) {
  for (const f of ['title', 'company', 'location', 'link', 'salaryNote', 'notes'] as const) {
    if (body[f] !== undefined) (o as any)[f] = String(body[f] ?? '').trim();
  }
  if (body.workplace !== undefined) {
    if (!WORKPLACES.includes(body.workplace as any)) throw Object.assign(new Error('Pick a valid workplace type'), { status: 400 });
    o.workplace = body.workplace as any;
  }
  if (body.status !== undefined) {
    if (!OPPORTUNITY_STATUSES.includes(body.status as any)) throw Object.assign(new Error('Pick a valid status'), { status: 400 });
    o.status = body.status as any;
  }
  if (body.fitScore !== undefined) {
    const n = Number(body.fitScore);
    o.fitScore = body.fitScore === null || body.fitScore === '' || isNaN(n) ? null : Math.min(100, Math.max(0, Math.round(n)));
  }
  if (body.matches !== undefined) o.matches = cleanList(body.matches);
  if (body.gaps !== undefined) o.gaps = cleanGaps(body.gaps);
}

router.get('/', async (_req, res) => {
  try {
    const [list, actions] = await Promise.all([
      Opportunity.find().sort({ updatedAt: -1 }),
      DevAction.find({}, { title: 1, status: 1 }),
    ]);
    // Tell the page which gaps are already in the plan, and whether they're done.
    const inPlan = new Map(actions.map((a) => [norm(a.title), a.status]));
    res.json(
      list.map((o) => {
        const plain = o.toObject();
        return {
          ...plain,
          gaps: plain.gaps.map((g) => ({ ...g, planStatus: inPlan.get(norm(g.title)) ?? null })),
        };
      })
    );
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

router.post('/', async (req, res) => {
  try {
    if (!req.body.title || !String(req.body.title).trim()) return res.status(400).json({ error: 'A job title is required' });
    const o = new Opportunity({ title: 'x' });
    apply(o, req.body);
    await o.save();
    res.status(201).json(o);
  } catch (err) {
    res.status((err as any).status ?? 500).json({ error: errMsg(err) });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const o = await Opportunity.findById(req.params.id);
    if (!o) return res.status(404).json({ error: 'Opportunity not found' });
    apply(o, req.body);
    await o.save();
    res.json(o);
  } catch (err) {
    res.status((err as any).status ?? 500).json({ error: errMsg(err) });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const result = await Opportunity.findByIdAndDelete(req.params.id);
    if (!result) return res.status(404).json({ error: 'Opportunity not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

/** Adds this opportunity's gaps to "Things to work on", skipping any already there. */
router.post('/:id/gaps-to-plan', async (req, res) => {
  try {
    const o = await Opportunity.findById(req.params.id);
    if (!o) return res.status(404).json({ error: 'Opportunity not found' });
    const existing = new Set((await DevAction.find({}, { title: 1 })).map((a) => norm(a.title)));
    const fresh = o.gaps.filter((g) => !existing.has(norm(g.title)));
    if (fresh.length) {
      await DevAction.insertMany(
        fresh.map((g) => ({
          category: g.category,
          title: g.title,
          detail: [g.detail, `From: ${o.title}${o.company ? ` (${o.company})` : ''}`].filter(Boolean).join(' — '),
          priority: 'High',
          status: 'To do',
        }))
      );
    }
    res.json({ added: fresh.length, alreadyInPlan: o.gaps.length - fresh.length });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

/**
 * Saves the two NTT DATA roles reviewed on 1 Dec 2026, with the fit
 * analysis from that chat. Safe to run any time: a role already saved
 * (same title and company) is left alone.
 */
router.post('/seed', async (_req, res) => {
  try {
    const roles: IOpportunity[] = [
      {
        title: 'AI Product & Experience Lead: P&C Technology',
        company: 'NTT DATA',
        location: 'Remote',
        workplace: 'Remote',
        status: 'Skipped',
        fitScore: 55,
        salaryNote: 'Senior, strategic role — likely above R432k',
        notes: 'Skipped for now (Dec 2026) to build the AI and HR-tech gaps first. Pitch next time: CX and product operations leader who has run triage and service delivery at scale, and can build.',
        matches: [
          'Led a 42-person cross-functional group across business, technology and operations',
          'Freshservice workflow automation and query allocation (case triage)',
          'End-to-end customer journeys; feedback turned into system updates',
          'KPIs, Power BI reporting and value tracking',
          'Full stack + a live app (Gold Holdings) — can talk to AI technical leads',
          'Multi-country company experience (MultiChoice)',
        ],
        gaps: [
          { category: 'Credential', title: 'Azure AI Fundamentals (exam AI-901)', detail: 'AI-900 retired on 30 June 2026; AI-901 now earns the same certification and covers responsible AI. Free prep on Microsoft Learn.' },
          { category: 'Skill', title: 'Build one AI feature into the Gold Holdings app', detail: 'e.g. an assistant that sorts bank transactions or answers questions about your plan — something to demo.' },
          { category: 'Skill', title: "ServiceNow basics (free 'Welcome to ServiceNow' module)", detail: 'ServiceNow University. Also read up on HR service delivery and SAP SuccessFactors.' },
          { category: 'Skill', title: 'Product strategy, discovery and roadmaps', detail: 'Backlogs, MVPs and value-based prioritisation — Inspired + PSPO I.' },
          { category: 'Credential', title: 'NQF7 degree: UNISA BCom or Advanced Diploma, part-time', detail: 'They ask for a bachelor’s "or equivalent".' },
        ],
      },
      {
        title: 'Team Lead, Managed Services (NOC)',
        company: 'NTT DATA',
        location: 'Cape Town',
        workplace: 'On-site',
        status: 'Skipped',
        fitScore: 80,
        salaryNote: 'Entry-level management — operations team leads median about R295k (PayScale 2026)',
        notes: 'Skipped (Dec 2026): on-site in Cape Town and likely below the R480k floor. Next time ask whether the role exists in Johannesburg and about relocation support.',
        matches: [
          'Team leadership, coaching, rosters and leave planning',
          'Queue ownership, escalations and SLA/KPI management',
          'Freshservice (ITSM) ticket allocation and automation',
          'Daily, weekly and monthly reporting in Power BI',
          'Escalations with Fibre Network Operators at MultiChoice',
        ],
        gaps: [
          { category: 'Credential', title: 'ITIL 4 Foundation — bring forward to early 2027', detail: 'Required knowledge for service-desk and managed-services leadership.' },
          { category: 'Skill', title: 'Networking basics (Cisco Networking Academy, free)', detail: 'Self-paced Networking Basics course, about 22–25 hours.' },
          { category: 'Skill', title: "ServiceNow basics (free 'Welcome to ServiceNow' module)", detail: 'ServiceNow University.' },
          { category: 'CV', title: 'Make a service-delivery / NOC version of the CV', detail: 'Lead with SLAs, queues, escalations, incident management and reporting.' },
        ],
      },
    ];
    let inserted = 0;
    for (const r of roles) {
      const exists = await Opportunity.exists({ title: String(r.title), company: String(r.company) });
      if (!exists) {
        await Opportunity.create(r);
        inserted++;
      }
    }
    res.status(201).json({ inserted, skipped: roles.length - inserted });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

export default router;
