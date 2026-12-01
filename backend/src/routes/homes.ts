import { Router } from 'express';
import { DreamHome } from '../models/DreamHome';
import { homeFigures } from '../services/homeMath';

/** Dream homes (Dainfern, Kyalami, a first step-up home) and their costs. */
const router = Router();

function errMsg(err: unknown) {
  return (err as Error).message;
}

function num(v: unknown, fallback: number): number {
  const n = Number(v);
  return v === '' || v == null || isNaN(n) ? fallback : n;
}

function withFigures(h: InstanceType<typeof DreamHome>) {
  return { ...h.toObject(), figures: homeFigures(h) };
}

router.get('/', async (_req, res) => {
  try {
    const homes = await DreamHome.find().sort({ order: 1, createdAt: 1 });
    res.json(homes.map(withFigures));
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

const FIELDS = ['name', 'location', 'price', 'depositPct', 'interestRate', 'termYears', 'levies', 'feesPct', 'savedSoFar', 'targetDate', 'link', 'notes'] as const;

function applyBody(h: InstanceType<typeof DreamHome>, body: Record<string, unknown>) {
  for (const f of FIELDS) {
    if (body[f] === undefined) continue;
    if (f === 'name' || f === 'location' || f === 'link' || f === 'notes') {
      (h as any)[f] = String(body[f] ?? '').trim();
    } else if (f === 'targetDate') {
      const d = body[f] ? new Date(String(body[f])) : null;
      h.targetDate = d && !isNaN(d.getTime()) ? d : null;
    } else {
      (h as any)[f] = Math.max(0, num(body[f], (h as any)[f] ?? 0));
    }
  }
}

router.post('/', async (req, res) => {
  try {
    if (!req.body.name || !String(req.body.name).trim()) return res.status(400).json({ error: 'A name is required' });
    if (!(num(req.body.price, 0) > 0)) return res.status(400).json({ error: 'A price is required' });
    const last = await DreamHome.findOne().sort({ order: -1 });
    const h = new DreamHome({ name: 'x', price: 1, order: (last?.order ?? 0) + 1 });
    applyBody(h, req.body);
    await h.save();
    res.status(201).json(withFigures(h));
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const h = await DreamHome.findById(req.params.id);
    if (!h) return res.status(404).json({ error: 'Home not found' });
    applyBody(h, req.body);
    await h.save();
    res.json(withFigures(h));
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const result = await DreamHome.findByIdAndDelete(req.params.id);
    if (!result) return res.status(404).json({ error: 'Home not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

/**
 * Loads the homes discussed in Nov 2026 into an EMPTY list. Prices are from
 * listings seen then — update them as the market moves.
 */
router.post('/seed', async (_req, res) => {
  try {
    if ((await DreamHome.countDocuments()) > 0) {
      return res.status(409).json({ error: 'Homes already exist — the starting homes are only loaded into an empty list.' });
    }
    await DreamHome.insertMany([
      {
        name: 'First home (step 1)',
        location: 'Gauteng — at or under R1.21m, no transfer duty',
        price: 1_000_000,
        levies: 0,
        targetDate: new Date('2029-11-30T00:00:00Z'),
        notes: 'Builds equity and a property record. Can be rented out later to help fund the dream home.',
        order: 1,
      },
      {
        name: 'Dainfern Golf Estate',
        location: 'Fourways, Johannesburg',
        price: 6_000_000,
        levies: 4760,
        targetDate: new Date('2032-12-31T00:00:00Z'),
        link: 'https://www.pamgolding.co.za/property-details/double-storey-house-sold-dainfern-golf-estate/fw1703542',
        notes: '4-bed family homes of about 370 m² on 700–850 m² stands were listed at R5.8m–R7.5m in 2026. Gary Player golf course, greenbelts, gated security, near Lanseria and good schools.',
        order: 2,
      },
      {
        name: 'Kyalami Estates',
        location: 'Kyalami, Midrand',
        price: 5_000_000,
        levies: 0,
        targetDate: new Date('2032-12-31T00:00:00Z'),
        link: 'https://www.myproperty.co.za/en-za/for-sale/gauteng/midrand/kyalami-estates',
        notes: '4–5 bed homes on ~1,000 m² stands were listed around R5.0m–R6.5m in early 2026 — bigger stands for the price than Dainfern. Check the levies (left at R0 here).',
        order: 3,
      },
    ]);
    res.status(201).json({ inserted: 3 });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

export default router;
