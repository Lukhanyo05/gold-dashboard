import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box, Paper, Typography, Button, Grid, TextField, MenuItem, Tabs, Tab, Alert,
  Table, TableBody, TableCell, TableHead, TableRow, TableContainer, Chip, LinearProgress,
  Dialog, DialogTitle, DialogContent, DialogActions, IconButton, Stack,
} from '@mui/material';
import { Edit as EditIcon, Delete as DeleteIcon, Add as AddIcon } from '@mui/icons-material';
import { StatCard } from '../components/StatCard';
import {
  MILESTONE_AREAS, MILESTONE_STATUSES, apiError, rand,
  getMilestones, createMilestone, updateMilestone, deleteMilestone, seedMilestones,
} from '../api/lifePlan';
import type { Milestone, MilestoneArea, MilestoneStatus, MilestoneStats } from '../api/lifePlan';

const STATUS_COLOR: Record<MilestoneStatus, 'default' | 'info' | 'success' | 'warning'> = {
  'To do': 'default',
  'In progress': 'info',
  Done: 'success',
  Behind: 'warning',
};

interface Form {
  _id?: string;
  area: MilestoneArea;
  title: string;
  targetDate: string;
  status: MilestoneStatus;
  notes: string;
  provider: string;
  cost: string;
}

const blank = (area: MilestoneArea): Form => ({
  area, title: '', targetDate: '', status: 'To do', notes: '', provider: '', cost: '',
});

const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

export function Milestones() {
  const [tab, setTab] = useState(0); // 0 = milestones, 1 = education
  const [area, setArea] = useState<MilestoneArea | 'All'>('All');
  const [list, setList] = useState<Milestone[]>([]);
  const [stats, setStats] = useState<MilestoneStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Form | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await getMilestones();
      setList(r.milestones);
      setStats(r.stats);
    } catch (e) {
      setError(apiError(e, 'Failed to load milestones'));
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

  // Fixed when the page opens, so the overdue check stays stable across renders.
  const [now] = useState(() => Date.now());
  const shown = useMemo(() => {
    if (tab === 1) return list.filter((m) => m.area === 'Education');
    return area === 'All' ? list : list.filter((m) => m.area === area);
  }, [list, tab, area]);

  const save = async () => {
    if (!form) return;
    const data = {
      area: form.area,
      title: form.title,
      targetDate: form.targetDate || null,
      status: form.status,
      notes: form.notes,
      provider: form.provider,
      cost: form.cost === '' ? null : Number(form.cost),
    };
    await run(() => (form._id ? updateMilestone(form._id, data) : createMilestone(data)));
    setForm(null);
  };

  const edit = (m: Milestone) =>
    setForm({
      _id: m._id,
      area: m.area,
      title: m.title,
      targetDate: m.targetDate ? m.targetDate.slice(0, 10) : '',
      status: m.status,
      notes: m.notes ?? '',
      provider: m.provider ?? '',
      cost: m.cost == null ? '' : String(m.cost),
    });

  const isEducation = tab === 1;

  return (
    <Box>
      <Typography variant="h4" gutterBottom>Milestones</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        The plan, step by step: debt, money, career, education, Augility, trading and the house.
      </Typography>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}
      {loading && <LinearProgress sx={{ mb: 2 }} />}

      {!loading && list.length === 0 && (
        <Alert
          severity="info"
          sx={{ mb: 2 }}
          action={<Button color="inherit" size="small" onClick={() => run(seedMilestones)}>Load my plan</Button>}
        >
          No milestones yet. Load the plan we put together (debt, UIF, job search, certifications, house), then tick things off.
        </Alert>
      )}

      {stats && (
        <Grid container spacing={2} sx={{ mb: 2 }}>
          <Grid size={{ xs: 12, sm: 4 }}>
            <StatCard label="Progress" value={`${stats.progressPct}%`} sub={`${stats.done} of ${stats.total} done`} />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <StatCard
              label="Overdue"
              value={stats.overdue}
              sub="Past their target date and not done"
              accent={stats.overdue ? 'warning.main' : 'success.main'}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <StatCard
              label="Study budget"
              value={rand(stats.educationCost)}
              sub={`${rand(stats.educationPaid)} done so far · R1,600 a month`}
              accent="info.main"
            />
          </Grid>
        </Grid>
      )}

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab label="All milestones" />
        <Tab label="Education" />
      </Tabs>

      <Paper>
        <Box sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
          {isEducation ? (
            <Typography variant="h6">Certifications &amp; study</Typography>
          ) : (
            <TextField select size="small" label="Area" value={area} onChange={(e) => setArea(e.target.value as MilestoneArea | 'All')} sx={{ minWidth: 160 }}>
              <MenuItem value="All">All areas</MenuItem>
              {MILESTONE_AREAS.map((a) => <MenuItem key={a} value={a}>{a}</MenuItem>)}
            </TextField>
          )}
          <Button
            size="small"
            variant="outlined"
            startIcon={<AddIcon />}
            onClick={() => setForm(blank(isEducation ? 'Education' : area === 'All' ? 'Career' : area))}
          >
            Add {isEducation ? 'course' : 'milestone'}
          </Button>
        </Box>
        <TableContainer sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                {!isEducation && <TableCell>Area</TableCell>}
                <TableCell>{isEducation ? 'Course / certification' : 'Milestone'}</TableCell>
                {isEducation && <TableCell>Provider</TableCell>}
                {isEducation && <TableCell align="right">Cost</TableCell>}
                <TableCell>Target</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Notes</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {shown.map((m) => {
                const overdue = m.status !== 'Done' && m.targetDate && new Date(m.targetDate).getTime() < now;
                return (
                  <TableRow key={m._id} hover sx={{ opacity: m.status === 'Done' ? 0.6 : 1 }}>
                    {!isEducation && <TableCell><Chip size="small" label={m.area} variant="outlined" /></TableCell>}
                    <TableCell sx={{ fontWeight: 600, minWidth: 220, textDecoration: m.status === 'Done' ? 'line-through' : undefined }}>
                      {m.title}
                    </TableCell>
                    {isEducation && <TableCell>{m.provider || '—'}</TableCell>}
                    {isEducation && <TableCell align="right">{rand(m.cost)}</TableCell>}
                    <TableCell sx={{ whiteSpace: 'nowrap', color: overdue ? 'warning.main' : undefined }}>
                      {fmtDate(m.targetDate)}
                    </TableCell>
                    <TableCell sx={{ minWidth: 140 }}>
                      <TextField
                        select
                        size="small"
                        value={m.status}
                        onChange={(e) => run(() => updateMilestone(m._id, { status: e.target.value as MilestoneStatus }))}
                        slotProps={{ select: { renderValue: (v) => <Chip size="small" label={v as string} color={STATUS_COLOR[v as MilestoneStatus]} /> } }}
                      >
                        {MILESTONE_STATUSES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                      </TextField>
                    </TableCell>
                    <TableCell sx={{ minWidth: 220, color: 'text.secondary' }}>{m.notes || '—'}</TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      <IconButton size="small" aria-label="Edit" onClick={() => edit(m)}><EditIcon fontSize="small" /></IconButton>
                      <IconButton size="small" aria-label="Delete" onClick={() => {
                        if (window.confirm(`Delete "${m.title}"?`)) run(() => deleteMilestone(m._id));
                      }}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                );
              })}
              {shown.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 4, color: 'text.secondary' }}>Nothing here yet.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <Dialog open={!!form} onClose={() => setForm(null)} fullWidth maxWidth="sm">
        <DialogTitle>{form?._id ? 'Edit' : 'Add'} {form?.area === 'Education' ? 'course' : 'milestone'}</DialogTitle>
        {form && (
          <DialogContent>
            <Stack spacing={2} sx={{ mt: 1 }}>
              <TextField select label="Area" value={form.area} onChange={(e) => setForm({ ...form, area: e.target.value as MilestoneArea })}>
                {MILESTONE_AREAS.map((a) => <MenuItem key={a} value={a}>{a}</MenuItem>)}
              </TextField>
              <TextField label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              <TextField
                label="Target date"
                type="date"
                value={form.targetDate}
                onChange={(e) => setForm({ ...form, targetDate: e.target.value })}
                slotProps={{ inputLabel: { shrink: true } }}
              />
              <TextField select label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as MilestoneStatus })}>
                {MILESTONE_STATUSES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
              </TextField>
              {form.area === 'Education' && (
                <>
                  <TextField label="Provider" value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} />
                  <TextField label="Approx. cost (R)" type="number" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} />
                </>
              )}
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
