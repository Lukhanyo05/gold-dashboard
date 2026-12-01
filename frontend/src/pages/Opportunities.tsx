import { useCallback, useEffect, useState } from 'react';
import {
  Box, Paper, Typography, Button, Grid, TextField, MenuItem, Alert, Chip, LinearProgress,
  Dialog, DialogTitle, DialogContent, DialogActions, IconButton, Stack, Link, Divider,
} from '@mui/material';
import {
  Edit as EditIcon, Delete as DeleteIcon, Add as AddIcon, OpenInNew as OpenIcon,
  PlaylistAdd as PlaylistAddIcon, CheckCircle as CheckIcon, AutoAwesome as AiIcon,
} from '@mui/icons-material';
import { apiError } from '../api/lifePlan';
import { ACTION_CATEGORIES } from '../api/career';
import type { ActionCategory } from '../api/career';
import {
  OPPORTUNITY_STATUSES, WORKPLACES, getOpportunities, createOpportunity, updateOpportunity,
  deleteOpportunity, gapsToPlan, seedOpportunities,
} from '../api/opportunities';
import { aiAnalyseJob } from '../api/ai';
import type { Opportunity, OpportunityStatus, Workplace, Gap } from '../api/opportunities';

const STATUS_COLOR: Record<OpportunityStatus, 'default' | 'info' | 'primary' | 'success' | 'error' | 'warning'> = {
  Saved: 'default',
  Applied: 'info',
  Interview: 'primary',
  Offer: 'success',
  Rejected: 'error',
  Skipped: 'warning',
};

interface Form {
  _id?: string;
  title: string;
  company: string;
  location: string;
  workplace: Workplace;
  link: string;
  salaryNote: string;
  status: OpportunityStatus;
  fitScore: string;
  matches: string;
  gaps: string; // one per line: "Category: Title — detail"
  notes: string;
}

const blank: Form = {
  title: '', company: '', location: '', workplace: 'Remote', link: '', salaryNote: '',
  status: 'Saved', fitScore: '', matches: '', gaps: '', notes: '',
};

function gapsToText(gaps: Gap[]): string {
  return gaps.map((g) => `${g.category}: ${g.title}${g.detail ? ` — ${g.detail}` : ''}`).join('\n');
}

function textToGaps(text: string): Omit<Gap, 'planStatus'>[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      let category: ActionCategory = 'Skill';
      let rest = line;
      const m = line.match(/^([A-Za-z]+):\s*(.*)$/);
      if (m && (ACTION_CATEGORIES as string[]).includes(m[1])) {
        category = m[1] as ActionCategory;
        rest = m[2];
      }
      const [title, ...detail] = rest.split(' — ');
      return { category, title: title.trim(), detail: detail.join(' — ').trim() };
    });
}

export function Opportunities() {
  const [list, setList] = useState<Opportunity[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Form | null>(null);
  const [adText, setAdText] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  const readAd = async () => {
    if (!adText) return;
    setReading(true);
    setError(null);
    try {
      const d = await aiAnalyseJob(adText);
      setAdText(null);
      setForm({
        ...blank,
        title: d.title, company: d.company, location: d.location, workplace: d.workplace,
        salaryNote: d.salaryNote, fitScore: String(d.fitScore), matches: d.matches.join('\n'),
        gaps: gapsToText(d.gaps), notes: d.notes,
      });
    } catch (e) {
      setError(apiError(e, 'The AI could not read this ad'));
    } finally {
      setReading(false);
    }
  };

  const load = useCallback(async () => {
    try {
      setList(await getOpportunities());
      setError(null);
    } catch (e) {
      setError(apiError(e, 'Failed to load opportunities'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      setError(null);
      await fn();
      await load();
    } catch (e) {
      setError(apiError(e));
    }
  };

  const save = async () => {
    if (!form) return;
    const { _id, gaps, fitScore, ...rest } = form;
    const data = { ...rest, fitScore: fitScore === '' ? null : Number(fitScore), gaps: textToGaps(gaps) };
    await run(() => (_id ? updateOpportunity(_id, data) : createOpportunity(data)));
    setForm(null);
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2, flexWrap: 'wrap' }}>
        <Box>
          <Typography variant="h4" gutterBottom>Opportunities</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            Save job ads, note how you fit, and turn the gaps into your development plan — so the next one is an easier yes.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" onClick={() => run(async () => {
            const r = await seedOpportunities();
            setNotice(r.inserted ? `Saved ${r.inserted} role${r.inserted === 1 ? '' : 's'} from NTT DATA.` : 'The NTT DATA roles are already saved.');
          })}>
            Load NTT DATA roles
          </Button>
          <Button variant="outlined" startIcon={<AiIcon />} onClick={() => setAdText('')}>Read a job ad with AI</Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setForm({ ...blank })}>Add</Button>
        </Stack>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice(null)}>{notice}</Alert>}
      {loading && <LinearProgress sx={{ mb: 2 }} />}

      {!loading && list.length === 0 && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Nothing saved yet. Press &quot;Load NTT DATA roles&quot; to keep the two roles you reviewed, or Add a new job ad.
        </Alert>
      )}

      <Grid container spacing={2}>
        {list.map((o) => {
          const open = o.gaps.filter((g) => g.planStatus !== 'Done');
          const notInPlan = o.gaps.filter((g) => !g.planStatus).length;
          return (
            <Grid key={o._id} size={{ xs: 12, lg: 6 }}>
              <Paper sx={{ p: { xs: 2, sm: 3 }, height: '100%' }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="h6" sx={{ lineHeight: 1.25 }}>{o.title}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {[o.company, o.location].filter(Boolean).join(' · ')}
                    </Typography>
                  </Box>
                  <Box sx={{ whiteSpace: 'nowrap' }}>
                    {o.link && (
                      <IconButton size="small" aria-label="Open ad" component={Link} href={o.link} target="_blank" rel="noopener noreferrer">
                        <OpenIcon fontSize="small" />
                      </IconButton>
                    )}
                    <IconButton size="small" aria-label="Edit" onClick={() => setForm({
                      _id: o._id, title: o.title, company: o.company, location: o.location ?? '', workplace: o.workplace,
                      link: o.link ?? '', salaryNote: o.salaryNote ?? '', status: o.status,
                      fitScore: o.fitScore == null ? '' : String(o.fitScore), matches: o.matches.join('\n'),
                      gaps: gapsToText(o.gaps), notes: o.notes ?? '',
                    })}>
                      <EditIcon fontSize="small" />
                    </IconButton>
                    <IconButton size="small" aria-label="Delete" onClick={() => {
                      if (window.confirm(`Delete "${o.title}"?`)) run(() => deleteOpportunity(o._id));
                    }}>
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Box>
                </Box>

                <Stack direction="row" spacing={1} sx={{ my: 1.5, flexWrap: 'wrap', rowGap: 1, alignItems: 'center' }}>
                  <TextField
                    select
                    size="small"
                    value={o.status}
                    onChange={(e) => run(() => updateOpportunity(o._id, { status: e.target.value as OpportunityStatus }))}
                    slotProps={{ select: { renderValue: (v) => <Chip size="small" label={v as string} color={STATUS_COLOR[v as OpportunityStatus]} /> } }}
                  >
                    {OPPORTUNITY_STATUSES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                  </TextField>
                  <Chip size="small" variant="outlined" label={o.workplace} />
                  {o.salaryNote && <Chip size="small" variant="outlined" label={o.salaryNote} sx={{ maxWidth: '100%' }} />}
                </Stack>

                {o.fitScore != null && (
                  <Box sx={{ mb: 1.5 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                      <Typography variant="overline" color="text.secondary">Your fit today</Typography>
                      <Typography variant="body2" sx={{ fontWeight: 700 }}>{o.fitScore}%</Typography>
                    </Box>
                    <LinearProgress variant="determinate" value={o.fitScore} sx={{ height: 8, borderRadius: 4 }} />
                  </Box>
                )}

                {o.matches.length > 0 && (
                  <>
                    <Typography variant="overline" color="text.secondary">Where you match</Typography>
                    {o.matches.map((m) => <Typography key={m} variant="body2" sx={{ py: 0.25 }}>✓ {m}</Typography>)}
                  </>
                )}

                {o.gaps.length > 0 && (
                  <>
                    <Divider sx={{ my: 1.5 }} />
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                      <Typography variant="overline" color="text.secondary">
                        Gaps to close ({o.gaps.length - open.length}/{o.gaps.length} done)
                      </Typography>
                      <Button
                        size="small"
                        startIcon={<PlaylistAddIcon />}
                        disabled={notInPlan === 0}
                        onClick={() => run(async () => {
                          const r = await gapsToPlan(o._id);
                          setNotice(`Added ${r.added} gap${r.added === 1 ? '' : 's'} to Things to work on (Life Plan)${r.alreadyInPlan ? `; ${r.alreadyInPlan} were already there` : ''}.`);
                        })}
                      >
                        {notInPlan === 0 ? 'All in your plan' : `Add ${notInPlan} to my plan`}
                      </Button>
                    </Box>
                    {o.gaps.map((g) => (
                      <Box key={g.title} sx={{ display: 'flex', gap: 1, py: 0.5, alignItems: 'flex-start' }}>
                        {g.planStatus === 'Done'
                          ? <CheckIcon fontSize="small" color="success" sx={{ mt: 0.25 }} />
                          : <Chip size="small" label={g.category} variant="outlined" sx={{ minWidth: 72 }} />}
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="body2" sx={{ fontWeight: 600, textDecoration: g.planStatus === 'Done' ? 'line-through' : undefined }}>
                            {g.title}
                            {g.planStatus && g.planStatus !== 'Done' && (
                              <Typography component="span" variant="caption" color="info.main"> · in plan ({g.planStatus})</Typography>
                            )}
                          </Typography>
                          {g.detail && g.planStatus !== 'Done' && (
                            <Typography variant="caption" color="text.secondary">{g.detail}</Typography>
                          )}
                        </Box>
                      </Box>
                    ))}
                  </>
                )}

                {o.notes && (
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5, whiteSpace: 'pre-line' }}>{o.notes}</Typography>
                )}
              </Paper>
            </Grid>
          );
        })}
      </Grid>

      <Dialog open={adText !== null} onClose={() => !reading && setAdText(null)} fullWidth maxWidth="md">
        <DialogTitle>Read a job ad with AI</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Paste the whole ad. The AI compares it with your CV strengths, career plan and what you have already done, then fills in the fit, matches and gaps for you to check before saving.
          </Typography>
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={10}
            maxRows={20}
            placeholder="Paste the job ad here…"
            value={adText ?? ''}
            onChange={(e) => setAdText(e.target.value)}
            disabled={reading}
          />
          {reading && <LinearProgress sx={{ mt: 2 }} />}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAdText(null)} disabled={reading}>Cancel</Button>
          <Button variant="contained" startIcon={<AiIcon />} onClick={readAd} disabled={reading || (adText ?? '').trim().length < 80}>
            {reading ? 'Reading…' : 'Read the ad'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!form} onClose={() => setForm(null)} fullWidth maxWidth="md">
        <DialogTitle>{form?._id ? 'Edit opportunity' : 'Add opportunity'}</DialogTitle>
        {form && (
          <DialogContent>
            <Stack spacing={2} sx={{ mt: 1 }}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField fullWidth label="Job title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
                <TextField fullWidth label="Company" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} />
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField fullWidth label="Location" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
                <TextField fullWidth select label="Workplace" value={form.workplace} onChange={(e) => setForm({ ...form, workplace: e.target.value as Workplace })}>
                  {WORKPLACES.map((w) => <MenuItem key={w} value={w}>{w}</MenuItem>)}
                </TextField>
                <TextField fullWidth select label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as OpportunityStatus })}>
                  {OPPORTUNITY_STATUSES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                </TextField>
                <TextField fullWidth label="Fit %" type="number" value={form.fitScore} onChange={(e) => setForm({ ...form, fitScore: e.target.value })} />
              </Stack>
              <TextField label="Link to the ad" value={form.link} onChange={(e) => setForm({ ...form, link: e.target.value })} />
              <TextField label="Salary note" value={form.salaryNote} onChange={(e) => setForm({ ...form, salaryNote: e.target.value })} />
              <TextField label="Where I match (one per line)" multiline minRows={3} value={form.matches} onChange={(e) => setForm({ ...form, matches: e.target.value })} />
              <TextField
                label="Gaps (one per line)"
                helperText={`Format: Category: Title — detail. Categories: ${ACTION_CATEGORIES.join(', ')}`}
                multiline
                minRows={3}
                value={form.gaps}
                onChange={(e) => setForm({ ...form, gaps: e.target.value })}
              />
              <TextField label="Notes" multiline minRows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </Stack>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setForm(null)}>Cancel</Button>
          <Button variant="contained" onClick={save} disabled={!form?.title.trim()}>Save</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
