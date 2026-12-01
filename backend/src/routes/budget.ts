import { Router } from 'express';
import multer from 'multer';
import { Types } from 'mongoose';
import { BudgetItem, BUDGET_ITEM_TYPES } from '../models/BudgetItem';
import { BankTransaction } from '../models/BankTransaction';
import { Debt } from '../models/Debt';
import { parseBankStatement, matchBudgetItem } from '../services/bankImport';
import { monthlyRepayment, round2 } from '../services/homeMath';

/**
 * Personal budget (rand), bank statement import and the debt plan.
 * Separate from the trading account on purpose: this is Lukhanyo's own
 * household money, not the company's trading capital.
 */
const router = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

function errMsg(err: unknown) {
  return (err as Error).message;
}

function cleanKeywords(v: unknown): string[] {
  const list = Array.isArray(v) ? v : String(v ?? '').split(',');
  return list.map((k) => String(k).trim().toLowerCase()).filter(Boolean).slice(0, 30);
}

/** "2026-12" → [start, end) of that month in UTC. Defaults to this month. */
function monthRange(month?: unknown): { start: Date; end: Date; month: string } {
  const now = new Date();
  const m = typeof month === 'string' && /^\d{4}-\d{2}$/.test(month)
    ? month
    : `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const [y, mo] = m.split('-').map(Number);
  return { start: new Date(Date.UTC(y, mo - 1, 1)), end: new Date(Date.UTC(y, mo, 1)), month: m };
}

// ---------- Budget items ----------

router.get('/items', async (_req, res) => {
  try {
    res.json(await BudgetItem.find().sort({ order: 1, createdAt: 1 }));
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

router.post('/items', async (req, res) => {
  try {
    const { name, type, amount, keywords, notes } = req.body;
    if (!name || !String(name).trim()) return res.status(400).json({ error: 'A name is required' });
    if (!BUDGET_ITEM_TYPES.includes(type)) return res.status(400).json({ error: 'Pick a valid type' });
    const last = await BudgetItem.findOne().sort({ order: -1 });
    const item = await BudgetItem.create({
      name: String(name).trim(),
      type,
      amount: Math.max(0, Number(amount) || 0),
      keywords: cleanKeywords(keywords),
      notes: notes ?? '',
      order: (last?.order ?? 0) + 1,
    });
    res.status(201).json(item);
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

router.patch('/items/:id', async (req, res) => {
  try {
    const item = await BudgetItem.findById(req.params.id);
    if (!item) return res.status(404).json({ error: 'Budget item not found' });
    const { name, type, amount, keywords, notes } = req.body;
    if (name !== undefined) item.name = String(name).trim();
    if (type !== undefined) {
      if (!BUDGET_ITEM_TYPES.includes(type)) return res.status(400).json({ error: 'Pick a valid type' });
      item.type = type;
    }
    if (amount !== undefined) item.amount = Math.max(0, Number(amount) || 0);
    if (keywords !== undefined) item.keywords = cleanKeywords(keywords);
    if (notes !== undefined) item.notes = notes;
    await item.save();
    res.json(item);
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

router.delete('/items/:id', async (req, res) => {
  try {
    const result = await BudgetItem.findByIdAndDelete(req.params.id);
    if (!result) return res.status(404).json({ error: 'Budget item not found' });
    // Its transactions go back to "uncategorised" rather than being deleted.
    await BankTransaction.updateMany(
      { budgetItem: result._id },
      { $set: { budgetItem: null, manualCategory: false } }
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

// ---------- Monthly summary: plan vs what the bank statement shows ----------

router.get('/summary', async (req, res) => {
  try {
    const { start, end, month } = monthRange(req.query.month);
    const [items, txs] = await Promise.all([
      BudgetItem.find().sort({ order: 1, createdAt: 1 }),
      BankTransaction.find({ date: { $gte: start, $lt: end } }),
    ]);

    const actualByItem = new Map<string, number>();
    let actualIn = 0;
    let actualOut = 0;
    let uncategorisedOut = 0;
    let uncategorisedCount = 0;
    for (const t of txs) {
      if (t.amount > 0) actualIn += t.amount;
      else actualOut += -t.amount;
      if (t.budgetItem) {
        const key = String(t.budgetItem);
        actualByItem.set(key, (actualByItem.get(key) ?? 0) + Math.abs(t.amount));
      } else {
        uncategorisedCount++;
        if (t.amount < 0) uncategorisedOut += -t.amount;
      }
    }

    const rows = items.map((i) => {
      const actual = round2(actualByItem.get(String(i._id)) ?? 0);
      return { ...i.toObject(), actual, difference: round2(i.amount - actual) };
    });
    const plannedIncome = round2(items.filter((i) => i.type === 'Income').reduce((s, i) => s + i.amount, 0));
    const plannedCosts = round2(items.filter((i) => i.type !== 'Income').reduce((s, i) => s + i.amount, 0));

    res.json({
      month,
      items: rows,
      plannedIncome,
      plannedCosts,
      plannedLeftOver: round2(plannedIncome - plannedCosts),
      actualIn: round2(actualIn),
      actualOut: round2(actualOut),
      actualLeftOver: round2(actualIn - actualOut),
      uncategorisedOut: round2(uncategorisedOut),
      uncategorisedCount,
      transactionCount: txs.length,
    });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

// ---------- Bank statement import ----------

router.post('/import', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Choose a bank statement file (CSV or Excel)' });
    const { transactions, errors, format } = parseBankStatement(req.file.buffer, req.file.originalname);
    if (transactions.length === 0) {
      return res.status(400).json({ error: errors[0] ?? 'No transactions found in this file', parseErrors: errors });
    }

    const items = await BudgetItem.find().sort({ order: 1, createdAt: 1 });
    const existing = new Set(
      (await BankTransaction.find({ importKey: { $in: transactions.map((t) => t.importKey) } }, { importKey: 1 }))
        .map((t) => t.importKey)
    );

    const fresh = transactions.filter((t) => !existing.has(t.importKey));
    let categorised = 0;
    const docs = fresh.map((t) => {
      const match = matchBudgetItem(t.description, t.amount, items);
      if (match) categorised++;
      return {
        date: t.date,
        description: t.description.slice(0, 300),
        amount: t.amount,
        balance: t.balance,
        budgetItem: match?._id ?? null,
        manualCategory: false,
        source: req.file!.originalname.slice(0, 120),
        importKey: t.importKey,
      };
    });
    if (docs.length) await BankTransaction.insertMany(docs, { ordered: false });

    const dates = transactions.map((t) => t.date.getTime());
    res.json({
      format,
      inserted: docs.length,
      duplicates: transactions.length - fresh.length,
      categorised,
      uncategorised: docs.length - categorised,
      from: new Date(Math.min(...dates)).toISOString().slice(0, 10),
      to: new Date(Math.max(...dates)).toISOString().slice(0, 10),
      parseErrors: errors,
    });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

// ---------- Transactions ----------

router.get('/transactions', async (req, res) => {
  try {
    const { start, end } = monthRange(req.query.month);
    const filter: Record<string, unknown> = { date: { $gte: start, $lt: end } };
    if (req.query.uncategorised === 'true') filter.budgetItem = null;
    res.json(await BankTransaction.find(filter).sort({ date: -1, createdAt: -1 }));
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

router.patch('/transactions/:id', async (req, res) => {
  try {
    const tx = await BankTransaction.findById(req.params.id);
    if (!tx) return res.status(404).json({ error: 'Transaction not found' });
    const { budgetItem } = req.body;
    if (budgetItem === null || budgetItem === '') {
      tx.budgetItem = null;
      tx.manualCategory = true;
    } else if (budgetItem !== undefined) {
      if (!Types.ObjectId.isValid(budgetItem) || !(await BudgetItem.exists({ _id: budgetItem }))) {
        return res.status(400).json({ error: 'That budget item does not exist' });
      }
      tx.budgetItem = new Types.ObjectId(String(budgetItem));
      tx.manualCategory = true;
    }
    await tx.save();
    res.json(tx);
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

router.delete('/transactions/:id', async (req, res) => {
  try {
    const result = await BankTransaction.findByIdAndDelete(req.params.id);
    if (!result) return res.status(404).json({ error: 'Transaction not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

/** Re-runs keyword matching on every transaction not categorised by hand. */
router.post('/transactions/recategorise', async (_req, res) => {
  try {
    const items = await BudgetItem.find().sort({ order: 1, createdAt: 1 });
    const txs = await BankTransaction.find({ manualCategory: false });
    let changed = 0;
    for (const t of txs) {
      const match = matchBudgetItem(t.description, t.amount, items);
      const next = match ? String(match._id) : null;
      if ((t.budgetItem ? String(t.budgetItem) : null) !== next) {
        t.budgetItem = match ? (match._id as Types.ObjectId) : null;
        await t.save();
        changed++;
      }
    }
    res.json({ checked: txs.length, changed });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

// ---------- Debts ----------

function withPlan(d: InstanceType<typeof Debt>) {
  const leftOwing = round2(Math.max(0, d.balance - d.payFromPayout));
  return {
    ...d.toObject(),
    leftOwing,
    repayment12: monthlyRepayment(leftOwing, d.interestRate, 12),
    repayment24: monthlyRepayment(leftOwing, d.interestRate, 24),
    repayment36: monthlyRepayment(leftOwing, d.interestRate, 36),
    monthlyInterest: round2((leftOwing * d.interestRate) / 100 / 12),
  };
}

router.get('/debts', async (_req, res) => {
  try {
    const debts = await Debt.find().sort({ settled: 1, interestRate: -1 });
    res.json(debts.map(withPlan));
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

router.post('/debts', async (req, res) => {
  try {
    const { name, balance, interestRate, monthlyPayment, payFromPayout, notes } = req.body;
    if (!name || !String(name).trim()) return res.status(400).json({ error: 'A name is required' });
    if (balance == null || isNaN(Number(balance))) return res.status(400).json({ error: 'A balance is required' });
    if (interestRate == null || isNaN(Number(interestRate))) {
      return res.status(400).json({ error: 'An interest rate is required' });
    }
    const debt = await Debt.create({
      name: String(name).trim(),
      balance: Number(balance),
      interestRate: Number(interestRate),
      monthlyPayment: Number(monthlyPayment) || 0,
      payFromPayout: Number(payFromPayout) || 0,
      notes: notes ?? '',
    });
    res.status(201).json(withPlan(debt));
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

router.patch('/debts/:id', async (req, res) => {
  try {
    const debt = await Debt.findById(req.params.id);
    if (!debt) return res.status(404).json({ error: 'Debt not found' });
    const { name, balance, interestRate, monthlyPayment, payFromPayout, settled, notes } = req.body;
    if (name !== undefined) debt.name = String(name).trim();
    if (balance !== undefined) debt.balance = Math.max(0, Number(balance) || 0);
    if (interestRate !== undefined) debt.interestRate = Math.max(0, Number(interestRate) || 0);
    if (monthlyPayment !== undefined) debt.monthlyPayment = Math.max(0, Number(monthlyPayment) || 0);
    if (payFromPayout !== undefined) debt.payFromPayout = Math.max(0, Number(payFromPayout) || 0);
    if (settled !== undefined) debt.settled = !!settled;
    if (notes !== undefined) debt.notes = notes;
    await debt.save();
    res.json(withPlan(debt));
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

router.delete('/debts/:id', async (req, res) => {
  try {
    const result = await Debt.findByIdAndDelete(req.params.id);
    if (!result) return res.status(404).json({ error: 'Debt not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

// ---------- Starting figures ----------

/**
 * Loads Lukhanyo's figures from Nov 2026 (as planned in chat) into an
 * EMPTY budget and debt list. Refuses if anything is already there, so it
 * can never overwrite real edits.
 */
router.post('/seed', async (_req, res) => {
  try {
    const [itemCount, debtCount] = await Promise.all([BudgetItem.countDocuments(), Debt.countDocuments()]);
    if (itemCount > 0 || debtCount > 0) {
      return res.status(409).json({ error: 'The budget already has items — starting figures are only loaded into an empty budget.' });
    }
    const items = [
      ['Augility pay', 'Income', 5000, ['augility'], 'Ask about commission on closed deals.'],
      ['UIF', 'Income', 6000, ['uif', 'unemployment insurance', 'dept of employment', 'department of employment'], 'Temporary. The amount usually drops after some months.'],
      ['Medical aid', 'Fixed cost', 3804, ['medical aid', 'discovery health', 'bonitas', 'momentum health', 'medshield', 'fedhealth'], 'Ask about a cheaper hospital plan while unemployed. Keep cover.'],
      ['Mweb', 'Fixed cost', 889, ['mweb'], 'Ask for a smaller package.'],
      ['Discovery life cover', 'Fixed cost', 621.78, ['discovery life'], 'Keep. Ask whether the premium can be lowered.'],
      ['Gym', 'Fixed cost', 362, ['virgin active', 'planet fitness', 'gym'], 'Pause or cancel for now.'],
      ['Bank fee', 'Fixed cost', 250, ['monthly account fee', 'monthly fee', 'service fee', 'admin fee'], 'Look for a cheaper account.'],
      ['Standard Bank funeral cover', 'Fixed cost', 183.36, ['funeral'], 'Keep.'],
      ['Standard Bank loan (restructured)', 'Debt', 2020, ['personal loan', 'loan repayment'], 'About R55,108 left at 19% after settlement. ~R2,020 over 36 months.'],
      ['Capfin loan', 'Debt', 0, ['capfin'], 'Settled from the payout (was R2,391.51 a month).'],
      ['Study fund', 'Savings', 1600, [], 'Pause if essentials are not covered.'],
      ['Food and groceries', 'Living', 0, ['checkers', 'pick n pay', 'woolworths', 'spar', 'shoprite', 'food lover', 'boxer'], 'Fill in your planned amount.'],
      ['Transport / petrol', 'Living', 0, ['engen', 'shell', 'sasol', 'astron', 'totalenergies', 'uber', 'bolt', 'gautrain'], 'Fill in your planned amount.'],
      ['Rent / housing', 'Living', 0, ['rent'], 'Fill in your planned amount.'],
      ['Emergency buffer', 'Savings', 0, [], 'Aim for one month of costs.'],
    ] as const;
    await BudgetItem.insertMany(
      items.map(([name, type, amount, keywords, notes], i) => ({
        name, type, amount, keywords: [...keywords], notes, order: i + 1,
      }))
    );
    await Debt.insertMany([
      { name: 'DirectAxis', balance: 165000, interestRate: 27.25, monthlyPayment: 0, payFromPayout: 165000, notes: 'Settle first: highest rate. Get a paid-up letter.' },
      { name: 'Capfin', balance: 14021, interestRate: 25, monthlyPayment: 2391.51, payFromPayout: 14021, notes: 'Settle second. Frees up R2,391.51 a month.' },
      { name: 'Standard Bank', balance: 145000, interestRate: 19, monthlyPayment: 0, payFromPayout: 89891.68, notes: 'Rest of the R268,912.68 payout. Ask to restructure what is left over 24–36 months.' },
    ]);
    res.status(201).json({ items: items.length, debts: 3 });
  } catch (err) {
    res.status(500).json({ error: errMsg(err) });
  }
});

export default router;
