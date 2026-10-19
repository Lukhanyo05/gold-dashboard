import { Router } from 'express';
import { VisionItem } from '../models/VisionItem';
import { IVisionStep } from '../types';

const router = Router();

const TYPES = ['quote', 'idea', 'belief', 'diagram'] as const;
const COLORS = ['paper', 'gold', 'sage', 'clay', 'slate', 'plum'] as const;
const SHAPE_TYPES = ['pen', 'line', 'arrow', 'rect', 'ellipse', 'text'];

// Diagram limits keep a sketch comfortably inside the 100kb default JSON
// body limit (a point is ~10 bytes) and stop a runaway client from storing
// megabytes in one document.
const MAX_SHAPES = 300;
const MAX_TOTAL_POINTS = 4000;

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

const num = (v: unknown, min: number, max: number): number => {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.round(Math.max(min, Math.min(max, n)));
};

const hexColor = (v: unknown): string => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : '#2B2013');

function cleanSteps(v: unknown): IVisionStep[] {
  if (!Array.isArray(v)) return [];
  return v
    .slice(0, 20)
    .map((s) => ({ text: str((s as any)?.text, 200), done: !!(s as any)?.done }))
    .filter((s) => s.text.length > 0);
}

/**
 * Whitelists every field of every shape. The editor is the only legitimate
 * producer of this data, so anything unexpected is dropped rather than stored.
 * Returns null if the payload is structurally invalid or over the limits.
 */
function cleanShapes(v: unknown): unknown[] | null {
  if (!Array.isArray(v) || v.length > MAX_SHAPES) return null;
  const out: unknown[] = [];
  let totalPoints = 0;
  for (const raw of v) {
    const s = raw as any;
    if (!s || typeof s !== 'object' || !SHAPE_TYPES.includes(s.t)) return null;
    const base = { t: s.t, c: hexColor(s.c), sw: num(s.sw, 1, 16) };
    if (s.t === 'pen') {
      if (!Array.isArray(s.p)) return null;
      totalPoints += s.p.length;
      if (totalPoints > MAX_TOTAL_POINTS) return null;
      out.push({
        ...base,
        p: s.p.map((pt: unknown) => [num((pt as any)?.[0], -50, 850), num((pt as any)?.[1], -50, 570)]),
      });
    } else if (s.t === 'line' || s.t === 'arrow') {
      out.push({
        ...base,
        x1: num(s.x1, -50, 850), y1: num(s.y1, -50, 570),
        x2: num(s.x2, -50, 850), y2: num(s.y2, -50, 570),
      });
    } else if (s.t === 'rect' || s.t === 'ellipse') {
      out.push({
        ...base,
        x: num(s.x, -50, 850), y: num(s.y, -50, 570),
        w: num(s.w, 0, 900), h: num(s.h, 0, 620),
      });
    } else {
      const text = str(s.text, 80);
      if (!text) continue;
      out.push({
        t: 'text', c: hexColor(s.c), sw: 1,
        x: num(s.x, -50, 850), y: num(s.y, -50, 570),
        text, size: num(s.size, 10, 48),
      });
    }
  }
  return out;
}

router.get('/', async (_req, res) => {
  try {
    const items = await VisionItem.find().sort({ pinned: -1, createdAt: -1 }).limit(500);
    res.json(items);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/', async (req, res) => {
  try {
    const b = req.body ?? {};
    if (!TYPES.includes(b.type)) return res.status(400).json({ error: 'Unknown item type' });

    const doc: Record<string, unknown> = {
      type: b.type,
      title: str(b.title, 140),
      text: str(b.text, 2000),
      source: str(b.source, 120),
      obstacle: str(b.obstacle, 500),
      plan: str(b.plan, 500),
      steps: cleanSteps(b.steps),
      reframeOf: str(b.reframeOf, 500),
      color: COLORS.includes(b.color) ? b.color : 'paper',
      pinned: !!b.pinned,
      shapes: [],
    };

    if (b.type === 'quote' && !doc.text) return res.status(400).json({ error: 'Write the quote first' });
    if (b.type === 'belief' && !doc.text) return res.status(400).json({ error: 'Write the belief first' });
    if (b.type === 'idea' && !doc.title) return res.status(400).json({ error: 'Give the idea a name' });
    if (b.type === 'diagram') {
      const shapes = cleanShapes(b.shapes);
      if (!shapes) return res.status(400).json({ error: 'That sketch is too large to save — erase some strokes or split it in two' });
      if (shapes.length === 0) return res.status(400).json({ error: 'Draw something first' });
      doc.shapes = shapes;
      if (!doc.title) doc.title = 'Untitled sketch';
    }

    const item = await VisionItem.create(doc);
    res.status(201).json(item);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const item = await VisionItem.findById(req.params.id);
    if (!item) return res.status(404).json({ error: 'Item not found' });
    const b = req.body ?? {};

    if (b.title !== undefined) item.title = str(b.title, 140);
    if (b.text !== undefined) item.text = str(b.text, 2000);
    if (b.source !== undefined) item.source = str(b.source, 120);
    if (b.obstacle !== undefined) item.obstacle = str(b.obstacle, 500);
    if (b.plan !== undefined) item.plan = str(b.plan, 500);
    if (b.reframeOf !== undefined) item.reframeOf = str(b.reframeOf, 500);
    if (b.steps !== undefined) item.steps = cleanSteps(b.steps);
    if (b.color !== undefined && COLORS.includes(b.color)) item.color = b.color;
    if (b.pinned !== undefined) item.pinned = !!b.pinned;
    if (b.shapes !== undefined) {
      const shapes = cleanShapes(b.shapes);
      if (!shapes || shapes.length === 0) return res.status(400).json({ error: 'That sketch is empty or too large to save' });
      item.shapes = shapes;
    }

    if (item.type === 'quote' && !item.text) return res.status(400).json({ error: 'A quote needs some text' });
    if (item.type === 'belief' && !item.text) return res.status(400).json({ error: 'A belief needs some text' });
    if (item.type === 'idea' && !item.title) return res.status(400).json({ error: 'An idea needs a name' });

    await item.save();
    res.json(item);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const result = await VisionItem.findByIdAndDelete(req.params.id);
    if (!result) return res.status(404).json({ error: 'Item not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
