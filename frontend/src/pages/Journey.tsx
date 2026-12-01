import { useCallback, useEffect, useState } from 'react';
import {
  Box, Paper, Typography, Button, Grid, TextField, Alert, Chip, LinearProgress, Tabs, Tab,
  Checkbox, FormControlLabel, Stack, Slider, ToggleButton, ToggleButtonGroup, IconButton, Divider,
} from '@mui/material';
import { Delete as DeleteIcon, LocalFireDepartment as FireIcon, Save as SaveIcon } from '@mui/icons-material';
import { apiError } from '../api/lifePlan';
import { LIFE_AREAS, getJournal, saveEntry, deleteEntry, saveHabits, localDay, mondayOf } from '../api/journey';
import type { EntryInput, EntryKind, JournalData, JourneyEntry, LifeArea } from '../api/journey';

const ENERGY = ['Drained', 'Low', 'Steady', 'Good', 'Fired up'];

const PROMPTS = {
  Daily: {
    focus: 'The one thing that matters most today',
    wins: 'Wins today (small ones count)',
    lessons: 'What went wrong, and what I will do differently',
    learned: 'What I learned (investing, business, a book, a course)',
    gratitude: 'Grateful for',
    tomorrow: 'Tomorrow\'s top three',
  },
  Weekly: {
    focus: 'The theme for next week',
    wins: 'This week\'s wins',
    lessons: 'What held me back, and the one fix',
    learned: 'Biggest lesson from my learning this week',
    gratitude: 'Who or what helped me this week',
    tomorrow: 'Next week\'s top three',
  },
} as const;

function emptyForm(habits: string[]): EntryInput {
  return {
    energy: null, focus: '', wins: '', lessons: '', learned: '', gratitude: '', tomorrow: '',
    habits: habits.map((name) => ({ name, done: false })),
    scores: [],
  };
}

function formFrom(entry: JourneyEntry | undefined, habits: string[]): EntryInput {
  if (!entry) return emptyForm(habits);
  // Keep today's habit list, carrying over ticks for habits that still exist
  // and keeping ticked ones that were removed from the list since.
  const ticks = new Map(entry.habits.map((h) => [h.name, h.done]));
  const list = habits.map((name) => ({ name, done: ticks.get(name) ?? false }));
  for (const h of entry.habits) if (h.done && !habits.includes(h.name)) list.push(h);
  return { ...emptyForm(habits), ...entry, habits: list };
}

export function Journey() {
  const [today] = useState(() => localDay());
  const [data, setData] = useState<JournalData | null>(null);
  const [tab, setTab] = useState(0);
  const [day, setDay] = useState(today);
  const [week, setWeek] = useState(() => mondayOf(localDay()));
  const [form, setForm] = useState<EntryInput | null>(null);
  const [habitText, setHabitText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const kind: EntryKind = tab === 1 ? 'Weekly' : 'Daily';
  const date = kind === 'Weekly' ? week : day;

  const find = (d: JournalData, k: EntryKind, on: string) => d.entries.find((e) => e.kind === k && e.date === on);

  const load = useCallback(async (k: EntryKind, on: string) => {
    try {
      const d = await getJournal(today);
      setData(d);
      setForm(formFrom(find(d, k, on), d.habits));
      setHabitText(d.habits.join('\n'));
      setError(null);
    } catch (e) {
      setError(apiError(e, 'Failed to load the journal'));
    }
  }, [today]);

  useEffect(() => { void load('Daily', today); }, [load, today]);

  const open = (k: EntryKind, on: string) => {
    if (k === 'Weekly') { setWeek(on); setTab(1); } else { setDay(on); setTab(0); }
    if (data) setForm(formFrom(find(data, k, on), data.habits));
  };

  const save = async () => {
    if (!form) return;
    setSaving(true);
    try {
      await saveEntry(kind, date, form);
      setNotice(kind === 'Weekly' ? 'Weekly review saved.' : `Journal saved for ${date}.`);
      await load(kind, date);
    } catch (e) {
      setError(apiError(e, 'Could not save'));
    } finally {
      setSaving(false);
    }
  };

  const set = (patch: Partial<EntryInput>) => form && setForm({ ...form, ...patch });
  const scoreOf = (area: LifeArea) => form?.scores.find((s) => s.area === area)?.score ?? 5;
  const setScore = (area: LifeArea, score: number) =>
    form && setForm({ ...form, scores: [...form.scores.filter((s) => s.area !== area), { area, score }] });

  const prompts = PROMPTS[kind];
  const doneToday = form ? form.habits.filter((h) => h.done).length : 0;

  return (
    <Box>
      <Typography variant="h4" gutterBottom>Journey</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Your daily journal and habits. Who you are becoming is built one day at a time, so write it down and keep the streak alive.
      </Typography>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice(null)}>{notice}</Alert>}
      {!data && !error && <LinearProgress sx={{ mb: 2 }} />}

      {data && (
        <Grid container spacing={2} sx={{ mb: 2 }}>
          <Grid size={{ xs: 12, md: 3 }}>
            <Paper sx={{ p: 2, height: '100%', display: 'flex', alignItems: 'center', gap: 1.5 }}>
              <FireIcon color={data.journalStreak ? 'warning' : 'disabled'} sx={{ fontSize: 40 }} />
              <Box>
                <Typography variant="h4" sx={{ lineHeight: 1 }}>{data.journalStreak}</Typography>
                <Typography variant="body2" color="text.secondary">day journal streak</Typography>
              </Box>
            </Paper>
          </Grid>
          <Grid size={{ xs: 12, md: 9 }}>
            <Paper sx={{ p: 2, height: '100%' }}>
              <Typography variant="overline" color="text.secondary">Habits: streak · last 7 days</Typography>
              <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mt: 0.5 }}>
                {data.habitStats.map((h) => (
                  <Chip
                    key={h.name}
                    size="small"
                    variant={h.streak ? 'filled' : 'outlined'}
                    color={h.doneLast7 >= 5 ? 'success' : h.doneLast7 >= 3 ? 'warning' : 'default'}
                    label={`${h.name} · ${h.streak}🔥 · ${h.doneLast7}/7`}
                    sx={{ maxWidth: '100%' }}
                  />
                ))}
              </Stack>
            </Paper>
          </Grid>
        </Grid>
      )}

      <Tabs
        value={tab}
        onChange={(_, v: number) => {
          setTab(v);
          if (data && v < 2) setForm(formFrom(find(data, v === 1 ? 'Weekly' : 'Daily', v === 1 ? week : day), data.habits));
        }}
        sx={{ mb: 2 }}
        variant="scrollable"
        allowScrollButtonsMobile
      >
        <Tab label="Daily journal" />
        <Tab label="Weekly review" />
        <Tab label={`History${data ? ` (${data.entries.length})` : ''}`} />
        <Tab label="My habits" />
      </Tabs>

      {tab < 2 && form && data && (
        <Paper sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2, alignItems: { sm: 'center' } }}>
            <TextField
              type="date"
              size="small"
              label={kind === 'Weekly' ? 'Week starting (Monday)' : 'Day'}
              value={date}
              onChange={(e) => e.target.value && open(kind, kind === 'Weekly' ? mondayOf(e.target.value) : e.target.value)}
              slotProps={{ inputLabel: { shrink: true } }}
            />
            {find(data, kind, date) ? <Chip size="small" label="Saved entry" color="success" variant="outlined" /> : <Chip size="small" label="New entry" variant="outlined" />}
          </Stack>

          {kind === 'Daily' && (
            <>
              <Typography variant="overline" color="text.secondary">Energy</Typography>
              <ToggleButtonGroup
                exclusive
                size="small"
                value={form.energy}
                onChange={(_, v: number | null) => set({ energy: v })}
                sx={{ mb: 2, display: 'flex', flexWrap: 'wrap' }}
              >
                {ENERGY.map((label, i) => <ToggleButton key={label} value={i + 1}>{label}</ToggleButton>)}
              </ToggleButtonGroup>
            </>
          )}

          <TextField fullWidth label={prompts.focus} value={form.focus} onChange={(e) => set({ focus: e.target.value })} sx={{ mb: 2 }} />

          {kind === 'Daily' && (
            <Box sx={{ mb: 2 }}>
              <Typography variant="overline" color="text.secondary">Habits ({doneToday}/{form.habits.length})</Typography>
              <Grid container>
                {form.habits.map((h, i) => (
                  <Grid key={h.name} size={{ xs: 12, sm: 6 }}>
                    <FormControlLabel
                      control={<Checkbox checked={h.done} onChange={(e) => set({ habits: form.habits.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x)) })} />}
                      label={h.name}
                    />
                  </Grid>
                ))}
              </Grid>
            </Box>
          )}

          {kind === 'Weekly' && (
            <Box sx={{ mb: 2 }}>
              <Typography variant="overline" color="text.secondary">Score each area honestly (1–10)</Typography>
              <Grid container spacing={2}>
                {LIFE_AREAS.map((area) => (
                  <Grid key={area} size={{ xs: 12, sm: 6, md: 4 }}>
                    <Typography variant="body2">{area}: <strong>{scoreOf(area)}</strong></Typography>
                    <Slider min={1} max={10} step={1} marks value={scoreOf(area)} onChange={(_, v) => setScore(area, v as number)} />
                  </Grid>
                ))}
              </Grid>
            </Box>
          )}

          <Grid container spacing={2}>
            {(['wins', 'lessons', 'learned', 'gratitude', 'tomorrow'] as const).map((k) => (
              <Grid key={k} size={{ xs: 12, md: k === 'tomorrow' ? 12 : 6 }}>
                <TextField fullWidth multiline minRows={3} label={prompts[k]} value={form[k]} onChange={(e) => set({ [k]: e.target.value })} />
              </Grid>
            ))}
          </Grid>

          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
            <Button variant="contained" startIcon={<SaveIcon />} onClick={save} disabled={saving}>
              {saving ? 'Saving…' : 'Save'}
            </Button>
          </Box>
        </Paper>
      )}

      {tab === 2 && data && (
        <Paper sx={{ p: { xs: 2, sm: 3 } }}>
          {data.entries.length === 0 && <Typography color="text.secondary">No entries yet. Start with today.</Typography>}
          {data.entries.map((e, i) => (
            <Box key={e._id}>
              {i > 0 && <Divider sx={{ my: 1.5 }} />}
              <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                <Box sx={{ minWidth: 0, cursor: 'pointer' }} onClick={() => open(e.kind, e.date)}>
                  <Typography variant="subtitle2">
                    {e.date} {e.kind === 'Weekly' && <Chip size="small" label="Weekly review" sx={{ ml: 1 }} />}
                    {e.energy ? <Typography component="span" variant="caption" color="text.secondary"> · energy {ENERGY[e.energy - 1]}</Typography> : null}
                    {e.kind === 'Daily' && e.habits.length > 0 && (
                      <Typography component="span" variant="caption" color="text.secondary"> · habits {e.habits.filter((h) => h.done).length}/{e.habits.length}</Typography>
                    )}
                  </Typography>
                  {e.focus && <Typography variant="body2">Focus: {e.focus}</Typography>}
                  {e.wins && <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-line' }}>Wins: {e.wins}</Typography>}
                  {e.learned && <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-line' }}>Learned: {e.learned}</Typography>}
                  {e.scores.length > 0 && (
                    <Typography variant="caption" color="text.secondary">{e.scores.map((s) => `${s.area} ${s.score}`).join(' · ')}</Typography>
                  )}
                </Box>
                <IconButton size="small" aria-label="Delete entry" onClick={async () => {
                  if (!window.confirm(`Delete the ${e.kind.toLowerCase()} entry for ${e.date}?`)) return;
                  try { await deleteEntry(e._id); await load(kind, date); } catch (err) { setError(apiError(err)); }
                }}>
                  <DeleteIcon fontSize="small" />
                </IconButton>
              </Box>
            </Box>
          ))}
        </Paper>
      )}

      {tab === 3 && data && (
        <Paper sx={{ p: { xs: 2, sm: 3 } }}>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            One habit per line. Keep it to the few that move your goals. Each one should be small enough to do on a bad day.
          </Typography>
          <TextField fullWidth multiline minRows={6} value={habitText} onChange={(e) => setHabitText(e.target.value)} />
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
            <Button variant="contained" onClick={async () => {
              try {
                await saveHabits(habitText.split('\n').map((s) => s.trim()).filter(Boolean));
                setNotice('Habits saved.');
                await load(kind, date);
              } catch (e) { setError(apiError(e)); }
            }}>
              Save habits
            </Button>
          </Box>
        </Paper>
      )}
    </Box>
  );
}
