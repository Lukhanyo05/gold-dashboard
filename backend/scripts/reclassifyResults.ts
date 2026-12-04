// One-time cleanup: earlier versions of the import/close logic labelled any
// trade you closed by hand as "Manual" instead of Win or Loss. Analytics only
// counts Win and Loss, so those trades were left out of the win rate, the
// streaks and the after-a-loss stats (the Analytics page showed 2.3% win rate).
//
// The code now sets Win or Loss from the trade's profit. This script fixes the
// trades already saved: every "Manual" trade becomes
//   Win        if its profit (after swap) is above +$0.50
//   Loss       if its profit (after swap) is below -$0.50
//   Breakeven  otherwise
// It changes only the `result` field. Entry, close price, balance and tax
// reserve are not touched. Safe to run twice: it only looks at "Manual" trades.
//
// Run once from the backend/ folder:
//   npx ts-node scripts/reclassifyResults.ts

import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { Trade } from '../src/models/Trade';

dotenv.config();

async function main() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.error('MONGO_URI not set (check backend/.env)');
    process.exit(1);
  }

  await mongoose.connect(uri);
  console.log('Connected to MongoDB');

  const manual = await Trade.find({ result: 'Manual' });
  console.log(`Found ${manual.length} trade(s) labelled "Manual"`);

  let wins = 0;
  let losses = 0;
  let breakevens = 0;
  const ops: Parameters<typeof Trade.bulkWrite>[0] = [];

  for (const t of manual) {
    if (t.balanceAfter == null) continue; // still open, leave it alone
    const pnl = t.balanceAfter - t.balanceBefore;
    const result: 'Win' | 'Loss' | 'Breakeven' = Math.abs(pnl) < 0.5 ? 'Breakeven' : pnl > 0 ? 'Win' : 'Loss';
    if (result === 'Win') wins++;
    else if (result === 'Loss') losses++;
    else breakevens++;
    ops.push({ updateOne: { filter: { _id: t._id }, update: { $set: { result } } } });
  }

  console.log(`Will set: ${wins} Win, ${losses} Loss, ${breakevens} Breakeven`);

  if (ops.length > 0) {
    const res = await Trade.bulkWrite(ops);
    console.log(`Updated ${res.modifiedCount} trade(s)`);
  }

  await mongoose.disconnect();
  console.log('Done.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
