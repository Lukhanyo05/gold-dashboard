import { Router } from 'express';
import { Withdrawal } from '../models/Withdrawal';
import { getOrCreateAccount, updateAccount } from '../services/accountService';

const router = Router();

router.get('/', async (_req, res) => {
  try {
    const list = await Withdrawal.find().sort({ date: -1 });
    res.json(list);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

router.post('/', async (req, res) => {
  try {
    const { amount, type, notes, allocation } = req.body;
    if (type !== 'Withdrawal' && type !== 'Deposit') {
      return res.status(400).json({ error: 'type must be Withdrawal or Deposit' });
    }
    if (!(amount > 0)) {
      return res.status(400).json({ error: 'amount must be greater than 0' });
    }
    const account = await getOrCreateAccount();

    const entry = await Withdrawal.create({
      amount,
      type,
      delta: type === 'Withdrawal' ? -amount : amount,
      source: 'manual',
      notes,
      taxReserve: 0,
      // Allocation only makes sense for an actual withdrawal, not a deposit.
      allocation: type === 'Withdrawal' && allocation ? allocation : null,
    });

    if (type === 'Withdrawal') {
      await updateAccount({
        currentBalance: account.currentBalance - amount,
        totalWithdrawn: account.totalWithdrawn + amount,
      });
    } else {
      await updateAccount({
        currentBalance: account.currentBalance + amount,
        totalDeposited: account.totalDeposited + amount,
      });
    }

    res.status(201).json(entry);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

/**
 * POST /api/withdrawals/sync { balance } — make the journal's balance equal the
 * broker's real balance, and keep a record of the change. The difference is
 * saved as an "Adjustment" row: it moves the balance but is not counted as a
 * deposit or withdrawal, because it can just as well be trades the journal
 * has not seen yet.
 */
router.post('/sync', async (req, res) => {
  try {
    const target = Number(req.body?.balance);
    if (!Number.isFinite(target)) {
      return res.status(400).json({ error: 'balance must be a number' });
    }
    const account = await getOrCreateAccount();
    const delta = Math.round((target - account.currentBalance) * 100) / 100;
    if (delta !== 0) {
      await Withdrawal.create({
        amount: Math.abs(delta),
        type: 'Adjustment',
        delta,
        source: 'broker-sync',
        notes: `Balance synced with broker: $${account.currentBalance.toFixed(2)} to $${target.toFixed(2)}`,
        taxReserve: 0,
      });
    }
    const updated = await updateAccount({ currentBalance: target });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

export default router;