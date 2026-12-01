import { Router } from 'express';
import { Book, BOOK_STATUSES } from '../models/Book';

/** Self-development reading list. */
const router = Router();

function errMsg(err: unknown) {
  return (err as Error).message;
}

const TEXT_FIELDS = ['title', 'author', 'category', 'whyRead', 'keyLessons', 'actionToTake', 'targetMonth'] as const;

function apply(b: InstanceType<typeof Book>, body: Record<string, unknown>) {
  for (const f of TEXT_FIELDS) {
    if (body[f] !== undefined) (b as any)[f] = String(body[f] ?? '').trim();
  }
  if (body.rating !== undefined) {
    const r = Number(body.rating);
    b.rating = body.rating === null || body.rating === '' || isNaN(r) ? null : Math.min(5, Math.max(1, Math.round(r)));
  }
  if (body.status !== undefined) {
    if (!BOOK_STATUSES.includes(body.status as any)) throw Object.assign(new Error('Pick a valid status'), { status: 400 });
    const next = body.status as (typeof BOOK_STATUSES)[number];
    if (next === 'Reading' && !b.startedAt) b.startedAt = new Date();
    if (next === 'Finished') {
      if (!b.startedAt) b.startedAt = new Date();
      if (b.status !== 'Finished') b.finishedAt = new Date();
    } else {
      b.finishedAt = null;
    }
    if (next === 'To read') b.startedAt = null;
    b.status = next;
  }
}

router.get('/', async (_req, res) => {
  try {
    const books = await Book.find().sort({ order: 1, createdAt: 1 });
    const thisYear = new Date().getFullYear();
    res.json({
      books,
      stats: {
        total: books.length,
        reading: books.filter((b) => b.status === 'Reading').length,
        finished: books.filter((b) => b.status === 'Finished').length,
        finishedThisYear: books.filter((b) => b.status === 'Finished' && b.finishedAt?.getFullYear() === thisYear).length,
      },
    });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

router.post('/', async (req, res) => {
  try {
    if (!req.body.title || !String(req.body.title).trim()) return res.status(400).json({ error: 'A title is required' });
    const last = await Book.findOne().sort({ order: -1 });
    const b = new Book({ title: 'x', order: (last?.order ?? 0) + 1 });
    apply(b, req.body);
    await b.save();
    res.status(201).json(b);
  } catch (err) {
    res.status((err as any).status ?? 500).json({ error: errMsg(err) });
  }
});

router.patch('/:id', async (req, res) => {
  try {
    const b = await Book.findById(req.params.id);
    if (!b) return res.status(404).json({ error: 'Book not found' });
    apply(b, req.body);
    await b.save();
    res.json(b);
  } catch (err) {
    res.status((err as any).status ?? 500).json({ error: errMsg(err) });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    const result = await Book.findByIdAndDelete(req.params.id);
    if (!result) return res.status(404).json({ error: 'Book not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

/**
 * A starting reading list, in a suggested order: the job search and first
 * 90 days come first, then money and habits, then the executive shelf.
 * Loaded only into an empty list.
 */
router.post('/seed', async (_req, res) => {
  try {
    if ((await Book.countDocuments()) > 0) {
      return res.status(409).json({ error: 'Your reading list already has books — the starter list is only loaded into an empty list.' });
    }
    const list: [string, string, string, string, string, string][] = [
      ['Never Split the Difference', 'Chris Voss', 'Negotiation', '2026-12', 'Salary negotiation for your next offer, and negotiating with creditors and clients.', 'Use calibrated "how/what" questions and labelling in your next salary conversation.'],
      ['The First 90 Days', 'Michael D. Watkins', 'Career', '2027-01', 'How to land well in a new role so you are seen as ready for the next one quickly.', 'Write a 30/60/90-day plan before your first day in the new job.'],
      ['Atomic Habits', 'James Clear', 'Habits', '2027-02', 'Small daily systems for study, job search and trading discipline.', 'Pick one habit per area (study, health, trading journal) and track it daily.'],
      ['The Psychology of Money', 'Morgan Housel', 'Money', '2027-03', 'Behaviour around money matters more than knowledge — fits rebuilding after debt.', 'Write your own "enough" number and savings rules.'],
      ['Inspired', 'Marty Cagan', 'Product', '2027-04', 'How strong product teams work — the core of the product owner / product manager path.', 'Run one discovery interview a week with a customer or user.'],
      ['Trading in the Zone', 'Mark Douglas', 'Trading', '2027-05', 'Thinking in probabilities and following rules — the mindset behind 1–2% risk.', 'Re-read your trading rules before every session for a month.'],
      ['Extreme Ownership', 'Jocko Willink & Leif Babin', 'Leadership', '2027-06', 'Owning outcomes as a leader of leaders.', 'Run one team retro where you own the misses first.'],
      ['Deep Work', 'Cal Newport', 'Habits', '2027-07', 'Protecting focused time for study (PL-300, PSPO, UNISA) and building.', 'Block two 90-minute focus sessions a week, phone in another room.'],
      ['Mindset', 'Carol S. Dweck', 'Mindset', '2027-08', 'A growth mindset for setbacks like job rejections and losing trades.', 'Reframe one setback a week in your inner-talk journal.'],
      ['What Got You Here Won\'t Get You There', 'Marshall Goldsmith', 'Executive', '2027-09', 'The habits that hold successful managers back from the executive level.', 'Ask three colleagues for one thing to stop doing.'],
      ['Good to Great', 'Jim Collins', 'Business', '2027-10', 'What separates great companies — useful for Gold Holdings and for exec thinking.', 'Write the "hedgehog concept" for Gold Holdings.'],
      ['The Hard Thing About Hard Things', 'Ben Horowitz', 'Executive', '2027-11', 'Honest lessons on running a company when things go wrong.', 'Note the three hardest calls you would face as a Head of Product.'],
      ['The Richest Man in Babylon', 'George S. Clason', 'Money', '2027-12', 'Simple, timeless rules: pay yourself first, avoid bad debt, make money work.', 'Set an automatic "pay yourself first" transfer on payday.'],
      ['Long Walk to Freedom', 'Nelson Mandela', 'Inspiration', '2028-01', 'Patience, discipline and long-term vision — a South African leadership classic.', 'Write your own 10-year vision statement.'],
    ];
    await Book.insertMany(
      list.map(([title, author, category, targetMonth, whyRead, actionToTake], i) => ({
        title, author, category, targetMonth, whyRead, actionToTake, status: 'To read', order: i + 1,
      }))
    );
    res.status(201).json({ inserted: list.length });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

export default router;
