import { Router } from 'express';
import { InnerTalk } from '../models/InnerTalk';
import { VisionItem } from '../models/VisionItem';

const router = Router();

const MODES = ['block', 'after-loss', 'pre-trade', 'pep-talk', 'free'] as const;
const WHO = ['wiser', 'critic', 'me'] as const;

const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

const intOrNull = (v: unknown, min: number, max: number): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

const mean = (xs: number[]): number | null =>
  xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null;

router.get('/', async (_req, res) => {
  try {
    const sessions = await InnerTalk.find().sort({ createdAt: -1 }).limit(30);

    // Did these sessions actually help? Mood is 1-5 (higher = better);
    // belief is 0-100 (how strongly the old thought was believed, so a
    // negative change is the good direction).
    const all = await InnerTalk.find({}, 'moodBefore moodAfter beliefBefore beliefAfter createdAt');
    const moodLifts = all
      .filter((s) => s.moodBefore != null && s.moodAfter != null)
      .map((s) => (s.moodAfter as number) - (s.moodBefore as number));
    const beliefChanges = all
      .filter((s) => s.beliefBefore != null && s.beliefAfter != null)
      .map((s) => (s.beliefAfter as number) - (s.beliefBefore as number));
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;

    res.json({
      sessions,
      stats: {
        total: all.length,
        last7Days: all.filter((s) => (s.createdAt as Date).getTime() >= weekAgo).length,
        avgMoodChange: mean(moodLifts),
        avgBeliefChange: mean(beliefChanges),
      },
    });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/', async (req, res) => {
  try {
    const b = req.body ?? {};
    if (!MODES.includes(b.mode)) return res.status(400).json({ error: 'Unknown conversation type' });

    const transcript = (Array.isArray(b.transcript) ? b.transcript : [])
      .slice(0, 80)
      .map((l: any) => ({ who: l?.who, text: str(l?.text, 1500) }))
      .filter((l: { who: string; text: string }) => (WHO as readonly string[]).includes(l.who) && l.text);

    const session = await InnerTalk.create({
      mode: b.mode,
      transcript,
      thought: str(b.thought, 1000),
      reframe: str(b.reframe, 1000),
      nextAction: str(b.nextAction, 500),
      moodBefore: intOrNull(b.moodBefore, 1, 5),
      moodAfter: intOrNull(b.moodAfter, 1, 5),
      beliefBefore: intOrNull(b.beliefBefore, 0, 100),
      beliefAfter: intOrNull(b.beliefAfter, 0, 100),
    });

    // Optionally turn what the person landed on into a belief card on the
    // board, linked back to the old thought it replaces.
    let item = null;
    if (b.pinReframe && session.reframe) {
      item = await VisionItem.create({
        type: 'belief',
        text: session.reframe,
        reframeOf: session.thought,
        color: 'gold',
        pinned: true,
      });
    }

    res.status(201).json({ session, item });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const result = await InnerTalk.findByIdAndDelete(req.params.id);
    if (!result) return res.status(404).json({ error: 'Conversation not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;
