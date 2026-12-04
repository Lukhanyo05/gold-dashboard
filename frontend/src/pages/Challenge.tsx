import { useEffect, useState } from 'react';
import {
  Alert, Box, Button, Checkbox, Chip, FormControlLabel, Grid, LinearProgress, MenuItem, Paper,
  Table, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography,
} from '@mui/material';
import { getAccount, getTrades } from '../api/client';
import type { Account, Trade } from '../api/client';
import { outcomeOf, pnlOf } from '../lib/tradeOutcome';
import { StatCard } from '../components/StatCard';

// The 30-trade process challenge. The trades come from the Journal (so they are
// the same on the phone); the rule settings are kept on this device.
interface Settings {
  startDate: string;   // YYYY-MM-DD, trades from this day count
  stopPct: number;     // stop loss, % of balance
  tpPct: number;       // take profit, % of balance
  perWeek: number;     // trades allowed per week
  perDay: number;      // trades allowed per day
  lot: number;
  goalTrades: number;
  skipDates: string;   // news days to sit out, comma separated YYYY-MM-DD
}

const KEY = 'challenge.v1';
const isoDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const DEFAULTS: Settings = {
  startDate: isoDay(new Date()),
  stopPct: 7, tpPct: 15, perWeek: 4, perDay: 2, lot: 0.01, goalTrades: 30, skipDates: '',
};

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch { /* storage unavailable: use defaults */ }
  return DEFAULTS;
}

const MOODS_BEFORE = ['Calm', 'Confident', 'Rushed', 'Fearful', 'Revenge', 'Bored'];
const MOODS_AFTER = ['Calm', 'Proud', 'Relieved', 'Frustrated', 'Angry', 'Doubting'];
const PRE_TRADE = [
  'I wrote the entry, stop and target before clicking',
  'The stop is set on the order',
  'It is not a news day and I am inside my trade limits',
  'I am not trying to win back a loss',
  'I am calm and can accept losing this stop',
];
const MOOD_KEY = 'challenge.mood.v1';
const CHECK_KEY = 'challenge.check.v1';

interface Mood { before?: string; after?: string }
interface DayCheck { date: string; done: boolean[] }

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch { /* storage unavailable */ }
  return fallback;
}
function saveJson(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
}

const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function startOfWeek(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const back = (x.getDay() + 6) % 7; // Monday first
  x.setDate(x.getDate() - back);
  return x;
}

export function Challenge() {
  const [account, setAccount] = useState<Account | null>(null);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [s, setS] = useState<Settings>(loadSettings);
  const [moods, setMoods] = useState<Record<string, Mood>>(() => loadJson(MOOD_KEY, {}));
  const [check, setCheck] = useState<DayCheck>(() => {
    const saved = loadJson<DayCheck | null>(CHECK_KEY, null);
    const todayKey = isoDay(new Date());
    return saved && saved.date === todayKey ? saved : { date: todayKey, done: PRE_TRADE.map(() => false) };
  });

  const setMood = (id: string, patch: Mood) => {
    const next = { ...moods, [id]: { ...moods[id], ...patch } };
    setMoods(next);
    saveJson(MOOD_KEY, next);
  };
  const toggleCheck = (i: number) => {
    const done = check.done.map((v, k) => (k === i ? !v : v));
    const next = { ...check, done };
    setCheck(next);
    saveJson(CHECK_KEY, next);
  };

  useEffect(() => {
    Promise.all([getAccount(), getTrades('GOLD')])
      .then(([a, t]) => { setAccount(a); setTrades(t); })
      .catch(() => setError('Could not load your account and trades. Try again in a moment.'));
  }, []);

  const update = (patch: Partial<Settings>) => {
    const next = { ...s, ...patch };
    setS(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
  };
  const num = (v: string, fallback: number) => (Number.isFinite(parseFloat(v)) ? parseFloat(v) : fallback);

  const balance = account?.currentBalance ?? 0;
  const startMs = new Date(`${s.startDate}T00:00:00`).getTime();
  const mine = trades
    .filter((t) => new Date(t.date).getTime() >= startMs)
    .sort((a, b) => +new Date(a.date) - +new Date(b.date));
  const closed = mine.filter((t) => outcomeOf(t) !== 'Open');

  let wins = 0, losses = 0, grossWin = 0, grossLoss = 0, net = 0;
  for (const t of closed) {
    const p = pnlOf(t) ?? 0;
    net += p;
    const o = outcomeOf(t);
    if (o === 'Win') { wins++; grossWin += Math.max(p, 0); }
    else if (o === 'Loss') { losses++; grossLoss += Math.abs(Math.min(p, 0)); }
  }
  const winRate = wins + losses > 0 ? (wins / (wins + losses)) * 100 : null;
  const pf = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : null;

  const scored = closed.filter((t) => t.followedPlan != null);
  const process = scored.length > 0
    ? (scored.filter((t) => t.followedPlan === true).length / scored.length) * 100
    : null;

  const now = new Date();
  const weekStart = startOfWeek(now).getTime();
  const tradesThisWeek = mine.filter((t) => new Date(t.date).getTime() >= weekStart).length;
  const tradesToday = mine.filter((t) => new Date(t.date).toDateString() === now.toDateString()).length;
  const weekLeft = Math.max(0, s.perWeek - tradesThisWeek);

  const today = isoDay(now);
  const skipList = s.skipDates.split(',').map((x) => x.trim()).filter(Boolean);
  const firstFriday = now.getDay() === 5 && now.getDate() <= 7;
  const newsDay = skipList.includes(today) || firstFriday;

  // Rule levels from the current balance. 0.01 lot = 1 oz, so $1 of gold = $1 of profit.
  const units = s.lot * 100;
  const riskUsd = (balance * s.stopPct) / 100;
  const rewardUsd = (balance * s.tpPct) / 100;
  const stopPts = units > 0 ? riskUsd / units : 0;
  const targetPts = units > 0 ? rewardUsd / units : 0;
  const breakEven = (s.stopPct / (s.stopPct + s.tpPct)) * 100;

  const checks = [
    { ok: !newsDay, text: newsDay ? 'News day: sit this one out' : 'Not a news day' },
    { ok: tradesToday < s.perDay, text: `Trades today ${tradesToday} of ${s.perDay}` },
    { ok: tradesThisWeek < s.perWeek, text: `Trades this week ${tradesThisWeek} of ${s.perWeek}` },
  ];
  const allClear = checks.every((c) => c.ok);

  const slots = Math.max(s.goalTrades, mine.length);
  const checkedCount = check.done.filter(Boolean).length;

  const ladder = Array.from({ length: 8 }, (_, i) => {
    const b = balance * Math.pow(1 + s.tpPct / 100, i);
    return { win: i, bal: b, risk: (b * s.stopPct) / 100, reward: (b * s.tpPct) / 100 };
  });

  return (
    <Box>
      <Typography variant="h4" gutterBottom>30-Trade Challenge</Typography>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        Build confidence from following the plan, not from the balance. Count only trades you took by the rules.
      </Typography>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Alert severity={allClear ? 'success' : 'warning'} sx={{ mb: 2 }}>
        {allClear ? 'Clear to look for a setup today.' : 'Not today: ' + checks.filter((c) => !c.ok).map((c) => c.text).join(', ') + '.'}
      </Alert>

      <Paper sx={{ p: 2, mb: 2 }}>
        <Typography variant="subtitle1" sx={{ mb: 1 }}>
          Challenge progress: {closed.length} of {s.goalTrades} trades
        </Typography>
        <LinearProgress variant="determinate" value={Math.min(100, (closed.length / s.goalTrades) * 100)} sx={{ height: 10, borderRadius: 5 }} />
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mt: 1.5 }}>
          {checks.map((c) => (
            <Chip key={c.text} size="small" color={c.ok ? 'success' : 'warning'} label={c.text} />
          ))}
          <Chip size="small" variant="outlined" label={`${weekLeft} trade${weekLeft === 1 ? '' : 's'} left this week`} />
        </Box>
      </Paper>

      <Paper sx={{ p: 2, mb: 2 }}>
        <Typography variant="h6" gutterBottom>Trade tracker</Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          {Array.from({ length: slots }, (_, i) => {
            const t = mine[i];
            const o = t ? outcomeOf(t) : null;
            const bg = o === 'Win' ? 'success.main' : o === 'Loss' ? 'error.main'
              : o === 'Breakeven' ? 'warning.main' : o === 'Open' ? 'info.main' : 'action.hover';
            const label = o === 'Win' ? 'W' : o === 'Loss' ? 'L' : o === 'Breakeven' ? 'BE' : o === 'Open' ? '...' : '';
            const p = t ? pnlOf(t) : null;
            return (
              <Tooltip key={i} title={t ? `#${i + 1}: ${o}${p != null ? ' ' + usd(p) : ''}` : `#${i + 1}: not taken yet`}>
                <Box sx={{
                  width: 44, height: 52, borderRadius: 1, bgcolor: bg, display: 'flex', flexDirection: 'column',
                  alignItems: 'center', justifyContent: 'center', color: t ? 'common.white' : 'text.secondary',
                }}>
                  <Typography variant="caption" sx={{ lineHeight: 1 }}>{i + 1}</Typography>
                  <Typography variant="subtitle2" sx={{ lineHeight: 1.3 }}>{label}</Typography>
                </Box>
              </Tooltip>
            );
          })}
        </Box>
      </Paper>

      <Paper sx={{ p: 2, mb: 2 }}>
        <Typography variant="h6">Before you take a trade ({checkedCount} of {PRE_TRADE.length})</Typography>
        <Typography variant="caption" color="text.secondary">Resets every day. If you cannot tick all five, do not trade.</Typography>
        <Box sx={{ display: 'flex', flexDirection: 'column', mt: 1 }}>
          {PRE_TRADE.map((text, i) => (
            <FormControlLabel key={text} label={text}
              control={<Checkbox checked={check.done[i] ?? false} onChange={() => toggleCheck(i)} />} />
          ))}
        </Box>
        {checkedCount === PRE_TRADE.length && <Alert severity="success" sx={{ mt: 1 }}>All clear. Take the setup only if it matches your plan.</Alert>}
      </Paper>

      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid size={{ xs: 6, md: 3 }}>
          <StatCard label="Balance" value={usd(balance)} sub={`Started ${s.startDate}`} />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <StatCard label="Win rate" value={winRate == null ? '-' : `${winRate.toFixed(0)}%`}
            sub={`${wins} W / ${losses} L (break-even ${breakEven.toFixed(0)}%)`} />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <StatCard label="Profit factor" value={pf == null ? '-' : pf === Infinity ? 'no losses' : pf.toFixed(2)}
            sub={`Net ${usd(net)} (aim 1.3 or higher)`} />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <StatCard label="Plan followed" value={process == null ? '-' : `${process.toFixed(0)}%`}
            sub={process == null ? 'Tick "followed plan" in the Journal' : `${scored.length} scored (aim 90%+)`} />
        </Grid>
      </Grid>

      <Paper sx={{ p: 2, mb: 2 }}>
        <Typography variant="h6" gutterBottom>Task sheet: each trade and how you felt</Typography>
        {mine.length === 0 ? (
          <Typography color="text.secondary">No trades since {s.startDate} yet. Log them in the Journal and they appear here.</Typography>
        ) : (
          <Box sx={{ overflowX: 'auto' }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>#</TableCell><TableCell>Result</TableCell><TableCell align="right">P/L</TableCell>
                  <TableCell align="right">Balance</TableCell><TableCell>Plan</TableCell>
                  <TableCell>Felt before</TableCell><TableCell>Felt after</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {mine.map((t, i) => {
                  const o = outcomeOf(t);
                  const p = pnlOf(t);
                  const m = moods[t._id] ?? {};
                  return (
                    <TableRow key={t._id}>
                      <TableCell>{i + 1}</TableCell>
                      <TableCell>
                        <Chip size="small" label={o === 'Open' ? 'Open' : o}
                          color={o === 'Win' ? 'success' : o === 'Loss' ? 'error' : o === 'Open' ? 'info' : 'warning'} />
                      </TableCell>
                      <TableCell align="right">{p == null ? '-' : usd(p)}</TableCell>
                      <TableCell align="right">{t.balanceAfter == null ? '-' : usd(t.balanceAfter)}</TableCell>
                      <TableCell>
                        {t.followedPlan == null ? '-' : (
                          <Chip size="small" variant="outlined" color={t.followedPlan ? 'success' : 'warning'}
                            label={t.followedPlan ? 'Followed' : 'Broke it'} />
                        )}
                      </TableCell>
                      <TableCell>
                        <TextField select size="small" value={m.before ?? ''} sx={{ minWidth: 110 }}
                          onChange={(e) => setMood(t._id, { before: e.target.value })}>
                          <MenuItem value="">-</MenuItem>
                          {MOODS_BEFORE.map((x) => <MenuItem key={x} value={x}>{x}</MenuItem>)}
                        </TextField>
                      </TableCell>
                      <TableCell>
                        <TextField select size="small" value={m.after ?? ''} sx={{ minWidth: 110 }}
                          onChange={(e) => setMood(t._id, { after: e.target.value })}>
                          <MenuItem value="">-</MenuItem>
                          {MOODS_AFTER.map((x) => <MenuItem key={x} value={x}>{x}</MenuItem>)}
                        </TextField>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Box>
        )}
        <Typography variant="caption" color="text.secondary">
          Look for the pattern: Rushed, Revenge or Fearful before a trade usually shows up as a broken plan. The feelings are saved on this device.
        </Typography>
      </Paper>

      <Paper sx={{ p: 2, mb: 2 }}>
        <Typography variant="h6" gutterBottom>Your levels right now</Typography>
        <Typography>
          Balance {usd(balance)}: stop <b>{s.stopPct}%</b> = risk {usd(riskUsd)}, which is a stop of <b>{stopPts.toFixed(2)}</b> gold points
          at {s.lot} lot. Target <b>{s.tpPct}%</b> = {usd(rewardUsd)}, or <b>{targetPts.toFixed(2)}</b> points.
        </Typography>
        {stopPts < 6 && (
          <Alert severity="info" sx={{ mt: 1.5 }}>
            A stop this small is often hit by normal gold noise on the 15m and 1H. Expect some stop-outs that are
            nobody's fault, and judge the first trades on whether you followed the plan.
          </Alert>
        )}
      </Paper>

      <Paper sx={{ p: 2, mb: 2 }}>
        <Typography variant="h6" gutterBottom>Win ladder (if every trade hit its target)</Typography>
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>After win</TableCell><TableCell align="right">Balance</TableCell>
                <TableCell align="right">Risk</TableCell><TableCell align="right">Reward</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {ladder.map((r) => (
                <TableRow key={r.win}>
                  <TableCell>{r.win === 0 ? 'Now' : `#${r.win}`}</TableCell>
                  <TableCell align="right">{usd(r.bal)}</TableCell>
                  <TableCell align="right">{usd(r.risk)}</TableCell>
                  <TableCell align="right">{usd(r.reward)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
        <Typography variant="caption" color="text.secondary">
          A best case, not a forecast. Losses and costs mean it takes many more trades than this.
        </Typography>
      </Paper>

      <Paper sx={{ p: 2 }}>
        <Typography variant="h6" gutterBottom>Challenge rules</Typography>
        <Grid container spacing={2}>
          <Grid size={{ xs: 6, md: 3 }}>
            <TextField label="Stop loss %" type="number" size="small" fullWidth value={s.stopPct}
              onChange={(e) => update({ stopPct: num(e.target.value, s.stopPct) })} />
          </Grid>
          <Grid size={{ xs: 6, md: 3 }}>
            <TextField label="Take profit %" type="number" size="small" fullWidth value={s.tpPct}
              onChange={(e) => update({ tpPct: num(e.target.value, s.tpPct) })} />
          </Grid>
          <Grid size={{ xs: 6, md: 3 }}>
            <TextField label="Trades per week" type="number" size="small" fullWidth value={s.perWeek}
              onChange={(e) => update({ perWeek: num(e.target.value, s.perWeek) })} />
          </Grid>
          <Grid size={{ xs: 6, md: 3 }}>
            <TextField label="Trades per day" type="number" size="small" fullWidth value={s.perDay}
              onChange={(e) => update({ perDay: num(e.target.value, s.perDay) })} />
          </Grid>
          <Grid size={{ xs: 6, md: 3 }}>
            <TextField label="Lot size" type="number" size="small" fullWidth value={s.lot}
              onChange={(e) => update({ lot: num(e.target.value, s.lot) })} />
          </Grid>
          <Grid size={{ xs: 6, md: 3 }}>
            <TextField label="Goal (trades)" type="number" size="small" fullWidth value={s.goalTrades}
              onChange={(e) => update({ goalTrades: num(e.target.value, s.goalTrades) })} />
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField label="Start date (trades from this day count)" type="date" size="small" fullWidth
              slotProps={{ inputLabel: { shrink: true } }} value={s.startDate}
              onChange={(e) => { if (e.target.value) update({ startDate: e.target.value }); }} />
          </Grid>
          <Grid size={{ xs: 12 }}>
            <TextField label="News days to sit out (yyyy-mm-dd, comma separated)" size="small" fullWidth
              helperText="The first Friday of each month (US jobs report) is flagged for you automatically."
              value={s.skipDates} onChange={(e) => update({ skipDates: e.target.value })} />
          </Grid>
        </Grid>
        <Button sx={{ mt: 2 }} variant="outlined" onClick={() => update({ startDate: isoDay(new Date()) })}>
          Restart challenge from today
        </Button>
      </Paper>
    </Box>
  );
}
