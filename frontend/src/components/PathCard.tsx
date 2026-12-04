import { useState } from 'react';
import {
  Alert, Box, Button, Collapse, Grid, LinearProgress, Paper, TextField, Typography,
} from '@mui/material';
import type { Account, Trade } from '../api/client';
import { syncBalance } from '../api/client';
import { outcomeOf } from '../lib/tradeOutcome';

interface Props {
  account: Account;
  trades: Trade[];
  onAccountChange: (a: Account) => void;
}

// Rules from the growth plan. Change them here if the plan changes.
const MAX_TRADES_PER_DAY = 2;
const CLEAN_TRADES_TO_ADVANCE = 20;
const STAGE_1_RISK_PCT = 3;
const TRACK_FLOOR = 10; // left end of the track, in dollars

const money = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;

const short = (n: number) =>
  n >= 1_000_000 ? `$${n / 1_000_000}M` : n >= 1000 ? `$${n / 1000}k` : `$${n}`;

/** Log scale, so $60 and $1,000,000 can share one readable track. */
function trackPosition(value: number, target: number): number {
  const v = Math.max(value, TRACK_FLOOR);
  const t = Math.max(target, TRACK_FLOOR * 10);
  return Math.min(1, Math.max(0, Math.log(v / TRACK_FLOOR) / Math.log(t / TRACK_FLOOR)));
}

export function PathCard({ account, trades, onAccountChange }: Props) {
  const [showSync, setShowSync] = useState(false);
  const [syncValue, setSyncValue] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const balance = account.currentBalance;
  const target = account.targetBalance;

  const milestones = [
    { value: 100, label: 'Back to $100' },
    { value: 1000, label: 'First $1,000' },
    { value: 5000, label: '$5,000' },
    { value: 20000, label: 'Futures review' },
    { value: 100000, label: 'Growth plan target' },
    { value: target, label: 'Company goal' },
  ]
    .filter((m, i, all) => m.value <= target && all.findIndex((x) => x.value === m.value) === i)
    .sort((a, b) => a.value - b.value);
  const next = milestones.find((m) => m.value > balance) ?? null;

  // ----- discipline, from the journal -----
  const chrono = [...trades].sort((a, b) => +new Date(a.date) - +new Date(b.date));
  const dayKey = (t: Trade) => new Date(t.date).toDateString();
  const perDay = new Map<string, number>();
  for (const t of chrono) perDay.set(dayKey(t), (perDay.get(dayKey(t)) ?? 0) + 1);

  const tradesToday = perDay.get(new Date().toDateString()) ?? 0;

  let lossesInRow = 0;
  for (let i = chrono.length - 1; i >= 0; i--) {
    const o = outcomeOf(chrono[i]);
    if (o === 'Open') continue;
    if (o === 'Loss') lossesInRow++;
    else break;
  }

  // A clean trade has a stop loss and was not one of more than 2 trades that day.
  let cleanInRow = 0;
  for (let i = chrono.length - 1; i >= 0; i--) {
    const t = chrono[i];
    const clean = t.stopLoss != null && (perDay.get(dayKey(t)) ?? 0) <= MAX_TRADES_PER_DAY;
    if (!clean) break;
    cleanInRow++;
  }

  const handleSync = async () => {
    const value = parseFloat(syncValue);
    if (!Number.isFinite(value) || value < 0) {
      setSyncError('Type your broker balance as a number');
      return;
    }
    setSyncing(true);
    setSyncError(null);
    try {
      const updated = await syncBalance(value);
      onAccountChange(updated);
      setShowSync(false);
      setSyncValue('');
    } catch (e) {
      setSyncError((e as { message?: string })?.message ?? 'Could not update the balance');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <Paper sx={{ p: 3, mb: 3 }}>
      <Typography variant="overline" color="text.secondary">Your path</Typography>
      <Typography variant="h5" sx={{ mb: 0.5 }}>
        You are at {money(balance)}
        {next ? ` · next stop: ${next.label} at ${money(next.value)}` : ' · every milestone reached'}
      </Typography>
      {next && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
          {money(next.value - balance)} to go. The track is a log scale, so each step is the same
          effort-ratio apart.
        </Typography>
      )}

      {/* the track */}
      <Box sx={{ position: 'relative', height: 64, mx: 1.5, mb: 2 }}>
        <Box sx={{ position: 'absolute', top: 14, left: 0, right: 0, height: 8, borderRadius: 4, bgcolor: 'divider' }} />
        <Box
          sx={{
            position: 'absolute', top: 14, left: 0, height: 8, borderRadius: 4, bgcolor: 'primary.main',
            width: `${trackPosition(balance, target) * 100}%`,
          }}
        />
        {milestones.map((m) => {
          const reached = balance >= m.value;
          return (
            <Box
              key={m.value}
              title={`${m.label}: ${money(m.value)}`}
              sx={{ position: 'absolute', top: 0, left: `${trackPosition(m.value, target) * 100}%`, transform: 'translateX(-50%)', textAlign: 'center' }}
            >
              <Box
                sx={{
                  width: 18, height: 18, mx: 'auto', mt: '9px', borderRadius: '50%', border: '3px solid',
                  borderColor: reached ? 'primary.main' : 'text.disabled', bgcolor: reached ? 'primary.main' : 'background.paper',
                }}
              />
              <Typography variant="caption" sx={{ display: 'block', mt: 0.5, fontWeight: reached ? 700 : 400 }}>
                {short(m.value)}
              </Typography>
            </Box>
          );
        })}
        <Box
          title={`You: ${money(balance)}`}
          sx={{
            position: 'absolute', top: 0, left: `${trackPosition(balance, target) * 100}%`, transform: 'translateX(-50%)',
            width: 0, height: 0, borderLeft: '7px solid transparent', borderRight: '7px solid transparent', borderTop: '10px solid',
            borderTopColor: 'error.main',
          }}
        />
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Typography variant="subtitle2" color="text.secondary">Stage 1: Repair</Typography>
          <Typography variant="body2">
            Risk at most {STAGE_1_RISK_PCT}% of balance per trade, a stop loss on every trade, no more than{' '}
            {MAX_TRADES_PER_DAY} trades a day.
          </Typography>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Typography variant="subtitle2" color="text.secondary">Today</Typography>
          <Typography variant="h6">
            {tradesToday} of {MAX_TRADES_PER_DAY} trades
          </Typography>
          <Typography variant="body2" color={lossesInRow >= 2 ? 'error.main' : 'text.secondary'}>
            {lossesInRow} loss{lossesInRow === 1 ? '' : 'es'} in a row (2 means stop)
          </Typography>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Typography variant="subtitle2" color="text.secondary">
            Clean trades in a row: {Math.min(cleanInRow, CLEAN_TRADES_TO_ADVANCE)} of {CLEAN_TRADES_TO_ADVANCE}
          </Typography>
          <LinearProgress
            variant="determinate"
            value={Math.min(100, (cleanInRow / CLEAN_TRADES_TO_ADVANCE) * 100)}
            sx={{ height: 8, borderRadius: 4, my: 1 }}
          />
          <Typography variant="caption" color="text.secondary">
            Clean means a stop loss was set and it was not more than {MAX_TRADES_PER_DAY} trades that day.
            {cleanInRow >= CLEAN_TRADES_TO_ADVANCE ? ' Ready to move up a stage.' : ''}
          </Typography>
        </Grid>
      </Grid>

      {lossesInRow >= 2 && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          Two losses in a row. Your own rule: stop trading for a week and review the journal.
        </Alert>
      )}
      {tradesToday >= MAX_TRADES_PER_DAY && lossesInRow < 2 && (
        <Alert severity="info" sx={{ mt: 2 }}>
          Daily trade limit reached. Close the platform for today.
        </Alert>
      )}

      <Box sx={{ mt: 2 }}>
        <Button size="small" onClick={() => setShowSync((s) => !s)}>
          Balance does not match your broker?
        </Button>
        <Collapse in={showSync}>
          <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap', mt: 1 }}>
            <TextField
              size="small"
              type="number"
              label="Broker balance ($)"
              value={syncValue}
              onChange={(e) => setSyncValue(e.target.value)}
              sx={{ width: 200 }}
              error={!!syncError}
              helperText={syncError ?? ' '}
            />
            <Button size="small" variant="contained" onClick={handleSync} disabled={syncing || !syncValue}>
              Set balance
            </Button>
            <Typography variant="caption" color="text.secondary" sx={{ maxWidth: 420 }}>
              Use the Balance line in MT5, not Equity, which includes bonus credit. Imports cannot see
              deposits you make outside it, so this keeps your balance true. The change is saved on the Withdrawals page.
            </Typography>
          </Box>
        </Collapse>
      </Box>
    </Paper>
  );
}
