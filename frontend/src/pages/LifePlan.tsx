import { useCallback, useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Box, Paper, Typography, Button, Grid, TextField, MenuItem, Alert, Chip, LinearProgress,
  Dialog, DialogTitle, DialogContent, DialogActions, IconButton, Stack, Checkbox, Link, Divider,
} from '@mui/material';
import { Edit as EditIcon, Delete as DeleteIcon, Add as AddIcon, OpenInNew as OpenIcon } from '@mui/icons-material';
import {
  ComposedChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine,
} from 'recharts';
import { StatCard } from '../components/StatCard';
import { apiError, rand } from '../api/lifePlan';
import { loadDecemberUpdate } from '../api/journey';
import {
  ACTION_CATEGORIES, ACTION_PRIORITIES, ACTION_STATUSES, ROLE_STATUSES, randShort,
  getLifeOverview, getRoles, getActions, updateGoal, createRole, updateRole, deleteRole,
  createAction, updateAction, deleteAction, seedCareer,
} from '../api/career';
import type {
  LifeOverview, CareerRole, DevAction, RoleStatus, ActionCategory, ActionPriority, ActionStatus,
} from '../api/career';

const ROLE_COLOR: Record<RoleStatus, 'success' | 'primary' | 'warning' | 'default'> = {
  Achieved: 'success',
  Current: 'primary',
  Next: 'warning',
  Future: 'default',
};
const PRIORITY_COLOR: Record<ActionPriority, 'error' | 'warning' | 'default'> = {
  High: 'error',
  Medium: 'warning',
  Low: 'default',
};

interface RoleForm {
  _id?: string;
  stage: string;
  title: string;
  examples: string;
  salaryMin: string;
  salaryMax: string;
  yearFrom: string;
  yearTo: string;
  requirements: string;
  status: RoleStatus;
  sourceUrl: string;
  notes: string;
}

interface ActionForm {
  _id?: string;
  category: ActionCategory;
  title: string;
  detail: string;
  priority: ActionPriority;
  status: ActionStatus;
  dueDate: string;
}

interface GoalForm {
  currentSalary: string;
  targetSalary: string;
  targetYear: string;
  cvHeadline: string;
  cvStrengths: string;
}

const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

export function LifePlan() {
  const [overview, setOverview] = useState<LifeOverview | null>(null);
  const [roles, setRoles] = useState<CareerRole[]>([]);
  const [actions, setActions] = useState<DevAction[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [roleForm, setRoleForm] = useState<RoleForm | null>(null);
  const [actionForm, setActionForm] = useState<ActionForm | null>(null);
  const [goalForm, setGoalForm] = useState<GoalForm | null>(null);
  // Fixed when the page opens so overdue checks stay stable across renders.
  const [now] = useState(() => Date.now());
  const thisYear = new Date(now).getFullYear();

  const load = useCallback(async () => {
    try {
      const [o, r, a] = await Promise.all([getLifeOverview(), getRoles(), getActions()]);
      setOverview(o);
      setRoles(r);
      setActions(a);
      setError(null);
    } catch (e) {
      setError(apiError(e, 'Failed to load your life plan'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const [updateNote, setUpdateNote] = useState<string | null>(null);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      setError(null);
      await fn();
      await load();
    } catch (e) {
      setError(apiError(e));
    }
  };

  // Salary path: today's salary, then the middle of each step's band.
  const chartData = (() => {
    if (!overview) return [];
    const points = [{ label: 'Now', year: thisYear, salary: overview.salary.current, low: overview.salary.current, high: overview.salary.current }];
    for (const r of roles) {
      points.push({
        label: `${r.yearFrom}`,
        year: r.yearFrom,
        salary: Math.round((r.salaryMin + r.salaryMax) / 2),
        low: r.salaryMin,
        high: r.salaryMax,
      });
    }
    return points.sort((a, b) => a.year - b.year);
  })();

  const cvActions = actions.filter((a) => a.category === 'CV');
  const otherActions = actions.filter((a) => a.category !== 'CV');
  const dreamHome = overview?.homes.length
    ? overview.homes.reduce((best, h) => (h.price > best.price ? h : best), overview.homes[0])
    : null;

  const toggleAction = (a: DevAction) =>
    run(() => updateAction(a._id, { status: a.status === 'Done' ? 'To do' : 'Done' }));

  const saveRole = async () => {
    if (!roleForm) return;
    const { _id, ...f } = roleForm;
    const data = {
      ...f,
      stage: Number(f.stage) || 1,
      salaryMin: Number(f.salaryMin) || 0,
      salaryMax: Number(f.salaryMax) || 0,
      yearFrom: Number(f.yearFrom) || thisYear,
      yearTo: Number(f.yearTo) || thisYear,
    };
    await run(() => (_id ? updateRole(_id, data) : createRole(data)));
    setRoleForm(null);
  };

  const saveAction = async () => {
    if (!actionForm) return;
    const { _id, ...f } = actionForm;
    const data = { ...f, dueDate: f.dueDate || null };
    await run(() => (_id ? updateAction(_id, data) : createAction(data)));
    setActionForm(null);
  };

  const saveGoal = async () => {
    if (!goalForm) return;
    await run(() => updateGoal({
      currentSalary: Number(goalForm.currentSalary) || 0,
      targetSalary: Number(goalForm.targetSalary) || 0,
      targetYear: Number(goalForm.targetYear) || undefined,
      cvHeadline: goalForm.cvHeadline,
      cvStrengths: goalForm.cvStrengths,
      cvUpdatedAt: new Date().toISOString(),
    }));
    setGoalForm(null);
  };

  const actionRow = (a: DevAction) => {
    const overdue = a.status !== 'Done' && a.dueDate && new Date(a.dueDate).getTime() < now;
    return (
      <Box key={a._id} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', py: 0.75 }}>
        <Checkbox size="small" checked={a.status === 'Done'} onChange={() => toggleAction(a)} sx={{ p: 0.5 }} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography
            variant="body2"
            sx={{ fontWeight: 600, textDecoration: a.status === 'Done' ? 'line-through' : undefined, opacity: a.status === 'Done' ? 0.6 : 1 }}
          >
            {a.title}
          </Typography>
          {a.detail && a.status !== 'Done' && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{a.detail}</Typography>
          )}
          <Stack direction="row" spacing={0.5} sx={{ mt: 0.5, flexWrap: 'wrap', rowGap: 0.5 }}>
            {a.status !== 'Done' && <Chip size="small" label={a.priority} color={PRIORITY_COLOR[a.priority]} variant="outlined" />}
            {a.status === 'In progress' && <Chip size="small" label="In progress" color="info" variant="outlined" />}
            {a.dueDate && a.status !== 'Done' && (
              <Chip size="small" label={`By ${fmtDate(a.dueDate)}`} color={overdue ? 'warning' : 'default'} variant="outlined" />
            )}
          </Stack>
        </Box>
        <Box sx={{ whiteSpace: 'nowrap' }}>
          <IconButton size="small" aria-label="Edit" onClick={() => setActionForm({
            _id: a._id, category: a.category, title: a.title, detail: a.detail ?? '', priority: a.priority,
            status: a.status, dueDate: a.dueDate ? a.dueDate.slice(0, 10) : '',
          })}>
            <EditIcon fontSize="small" />
          </IconButton>
          <IconButton size="small" aria-label="Delete" onClick={() => {
            if (window.confirm(`Delete "${a.title}"?`)) run(() => deleteAction(a._id));
          }}>
            <DeleteIcon fontSize="small" />
          </IconButton>
        </Box>
      </Box>
    );
  };

  const o = overview;

  return (
    <Box>
      <Typography variant="h4" gutterBottom>Life Plan</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        One page for the whole journey: the path to {o ? randShort(o.salary.target) : 'R4m'} a year, your CV, what to work on, and where your money, milestones, home and reading stand.
      </Typography>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}
      {loading && <LinearProgress sx={{ mb: 2 }} />}

      <Alert
        severity={updateNote ? 'success' : 'info'}
        sx={{ mb: 2 }}
        onClose={updateNote ? () => setUpdateNote(null) : undefined}
        action={updateNote ? undefined : (
          <Button color="inherit" size="small" onClick={() => run(async () => {
            const r = await loadDecemberUpdate();
            setUpdateNote(
              `Loaded: CV headline and strengths updated, ${r.opportunities ?? 0} Capitec applications, ${r.actions ?? 0} things to work on, `
              + `${r.milestones ?? 0} milestones, ${r.books ?? 0} books, ${r.learningTracks ?? 0} learning tracks and ${r.projects ?? 0} projects. `
              + 'Anything already there was left as it was.',
            );
          })}>
            Load my December update
          </Button>
        )}
      >
        {updateNote ?? 'December 2026 update: your new CV headline and results, the three Capitec applications, this week\'s job-hunt actions, investing and business books, learning tracks, and the Hilux and Gold Holdings projects. Safe to press more than once.'}
      </Alert>

      {!loading && roles.length === 0 && actions.length === 0 && (
        <Alert
          severity="info"
          sx={{ mb: 2 }}
          action={<Button color="inherit" size="small" onClick={() => run(seedCareer)}>Load my career plan</Button>}
        >
          Load your executive path (5 steps to R4m), the CV improvements and the things to work on. Everything can be edited afterwards.
        </Alert>
      )}

      {o && (
        <Grid container spacing={2} sx={{ mb: 3 }}>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard
              label="Salary goal"
              value={`${randShort(o.salary.current)} → ${randShort(o.salary.target)}`}
              sub={o.salary.multiple ? `${o.salary.multiple}× today · by ${o.goal.targetYear}` : `by ${o.goal.targetYear}`}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard
              label="Left over this month"
              value={o.budget.hasItems ? rand(o.budget.plannedLeftOver) : '—'}
              sub={o.budget.hasItems ? `${rand(o.budget.plannedIncome)} in · ${rand(o.budget.plannedCosts)} out (plan)` : 'Set up your Budget page'}
              accent={o.budget.plannedLeftOver < 0 ? 'error.main' : 'success.main'}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard
              label="Milestones"
              value={`${o.milestones.progressPct}%`}
              sub={`${o.milestones.done} of ${o.milestones.total} done${o.milestones.overdue ? ` · ${o.milestones.overdue} overdue` : ''}`}
              accent={o.milestones.overdue ? 'warning.main' : 'primary.main'}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
            <StatCard
              label={dreamHome ? `Saved for ${dreamHome.name}` : 'Dream home'}
              value={dreamHome ? `${dreamHome.figures.savedPct}%` : '—'}
              sub={dreamHome ? `${rand(dreamHome.figures.stillToSave)} to go · needs ${rand(dreamHome.figures.grossIncomeNeeded)}/mo income` : 'Set up your Dream Home page'}
              accent="info.main"
            />
          </Grid>
        </Grid>
      )}

      {/* Salary path */}
      {roles.length > 0 && o && (
        <Paper sx={{ p: { xs: 2, sm: 3 }, mb: 3 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1, flexWrap: 'wrap' }}>
            <Box>
              <Typography variant="h6">Salary path to {randShort(o.salary.target)}</Typography>
              <Typography variant="body2" color="text.secondary">
                Middle of each step&apos;s pay band. Executive figures are total packages including bonuses and incentives.
              </Typography>
            </Box>
            <Button size="small" startIcon={<EditIcon />} onClick={() => setGoalForm({
              currentSalary: String(o.goal.currentSalary), targetSalary: String(o.goal.targetSalary),
              targetYear: String(o.goal.targetYear), cvHeadline: o.goal.cvHeadline, cvStrengths: o.goal.cvStrengths.join('\n'),
            })}>
              Edit goal &amp; CV
            </Button>
          </Box>
          <Box sx={{ height: 280, mt: 2 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#E6D9BC" strokeDasharray="3 3" />
                <XAxis dataKey="label" stroke="#6E5F45" fontSize={12} />
                <YAxis stroke="#6E5F45" fontSize={12} tickFormatter={(v) => randShort(Number(v))} width={56} />
                <Tooltip
                  contentStyle={{ background: '#FFFFFF', border: '1px solid #E6D9BC', borderRadius: 8, color: '#2B2013' }}
                  formatter={(value, name) => [randShort(Number(value)), name === 'salary' ? 'Middle of band' : name === 'low' ? 'Band low' : 'Band high']}
                />
                <ReferenceLine y={o.salary.target} stroke="#3B6E96" strokeDasharray="6 4" label={{ value: `Target ${randShort(o.salary.target)}`, position: 'insideTopLeft', fill: '#3B6E96', fontSize: 12 }} />
                <Line type="stepAfter" dataKey="high" stroke="#E4CE94" strokeDasharray="4 4" dot={false} />
                <Line type="stepAfter" dataKey="low" stroke="#E4CE94" strokeDasharray="4 4" dot={false} />
                <Line type="stepAfter" dataKey="salary" stroke="#9C7A2E" strokeWidth={2.5} dot={{ r: 4, fill: '#9C7A2E' }} />
              </ComposedChart>
            </ResponsiveContainer>
          </Box>
        </Paper>
      )}

      {/* Career ladder */}
      {roles.length > 0 && (
        <Paper sx={{ p: { xs: 2, sm: 3 }, mb: 3 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1, gap: 1, flexWrap: 'wrap' }}>
            <Typography variant="h6">Roles to go for</Typography>
            <Button size="small" variant="outlined" startIcon={<AddIcon />} onClick={() => setRoleForm({
              stage: String(roles.length + 1), title: '', examples: '', salaryMin: '', salaryMax: '',
              yearFrom: String(thisYear + 1), yearTo: String(thisYear + 2),
              requirements: '', status: 'Future', sourceUrl: '', notes: '',
            })}>
              Add step
            </Button>
          </Box>
          {roles.map((r, idx) => (
            <Box key={r._id}>
              {idx > 0 && <Divider sx={{ my: 2 }} />}
              <Box sx={{ display: 'flex', gap: 2, alignItems: 'flex-start' }}>
                <Box sx={{
                  width: 36, height: 36, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
                  bgcolor: r.status === 'Next' || r.status === 'Current' ? 'primary.main' : 'action.hover',
                  color: r.status === 'Next' || r.status === 'Current' ? '#fff' : 'text.secondary', fontWeight: 700,
                }}>
                  {r.stage}
                </Box>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1, flexWrap: 'wrap' }}>
                    <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>{r.title}</Typography>
                    <Typography variant="subtitle1" color="primary.main" sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
                      {randShort(r.salaryMin)}–{randShort(r.salaryMax)}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={1} sx={{ my: 0.75, flexWrap: 'wrap', rowGap: 0.5, alignItems: 'center' }}>
                    <TextField
                      select
                      size="small"
                      value={r.status}
                      onChange={(e) => run(() => updateRole(r._id, { status: e.target.value as RoleStatus }))}
                      slotProps={{ select: { renderValue: (v) => <Chip size="small" label={v as string} color={ROLE_COLOR[v as RoleStatus]} /> } }}
                    >
                      {ROLE_STATUSES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                    </TextField>
                    <Typography variant="body2" color="text.secondary">{r.yearFrom}–{r.yearTo}</Typography>
                    {r.sourceUrl && (
                      <Link href={r.sourceUrl} target="_blank" rel="noopener noreferrer" variant="caption" sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25 }}>
                        Salary source <OpenIcon sx={{ fontSize: 12 }} />
                      </Link>
                    )}
                  </Stack>
                  {r.examples && <Typography variant="body2" color="text.secondary">Titles: {r.examples}</Typography>}
                  {r.requirements.length > 0 && (
                    <Stack direction="row" spacing={0.5} sx={{ mt: 1, flexWrap: 'wrap', rowGap: 0.5 }}>
                      {r.requirements.map((q) => <Chip key={q} size="small" variant="outlined" label={q} />)}
                    </Stack>
                  )}
                  {r.notes && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>{r.notes}</Typography>}
                </Box>
                <Box sx={{ whiteSpace: 'nowrap' }}>
                  <IconButton size="small" aria-label="Edit" onClick={() => setRoleForm({
                    _id: r._id, stage: String(r.stage), title: r.title, examples: r.examples ?? '',
                    salaryMin: String(r.salaryMin), salaryMax: String(r.salaryMax), yearFrom: String(r.yearFrom),
                    yearTo: String(r.yearTo), requirements: r.requirements.join('\n'), status: r.status,
                    sourceUrl: r.sourceUrl ?? '', notes: r.notes ?? '',
                  })}>
                    <EditIcon fontSize="small" />
                  </IconButton>
                  <IconButton size="small" aria-label="Delete" onClick={() => {
                    if (window.confirm(`Delete "${r.title}"?`)) run(() => deleteRole(r._id));
                  }}>
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                </Box>
              </Box>
            </Box>
          ))}
        </Paper>
      )}

      {/* CV review + things to work on */}
      {o && actions.length > 0 && (
        <Grid container spacing={2} sx={{ mb: 3 }}>
          <Grid size={{ xs: 12, md: 6 }}>
            <Paper sx={{ p: { xs: 2, sm: 3 }, height: '100%' }}>
              <Typography variant="h6">Your CV today</Typography>
              <Typography variant="caption" color="text.secondary">
                {o.goal.cvUpdatedAt ? `Reviewed ${fmtDate(o.goal.cvUpdatedAt)}` : ''}
              </Typography>
              <Typography variant="body2" sx={{ mt: 1.5, p: 1.5, bgcolor: 'action.hover', borderRadius: 1, fontStyle: 'italic' }}>
                {o.goal.cvHeadline || 'No headline saved'}
              </Typography>
              <Typography variant="overline" color="text.secondary" sx={{ display: 'block', mt: 2 }}>Strengths to lead with</Typography>
              {o.goal.cvStrengths.map((s) => (
                <Typography key={s} variant="body2" sx={{ py: 0.25 }}>✓ {s}</Typography>
              ))}
              <Divider sx={{ my: 2 }} />
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Typography variant="overline" color="text.secondary">
                  Recommended improvements ({cvActions.filter((a) => a.status === 'Done').length}/{cvActions.length} done)
                </Typography>
              </Box>
              <LinearProgress
                variant="determinate"
                value={cvActions.length ? (cvActions.filter((a) => a.status === 'Done').length / cvActions.length) * 100 : 0}
                sx={{ height: 6, borderRadius: 3, mb: 1 }}
              />
              {cvActions.map(actionRow)}
            </Paper>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <Paper sx={{ p: { xs: 2, sm: 3 }, height: '100%' }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
                <Typography variant="h6">Things to work on</Typography>
                <Button size="small" variant="outlined" startIcon={<AddIcon />} onClick={() => setActionForm({
                  category: 'Skill', title: '', detail: '', priority: 'Medium', status: 'To do', dueDate: '',
                })}>
                  Add
                </Button>
              </Box>
              <Typography variant="caption" color="text.secondary">
                The gaps between a manager and an executive — tick them off as you close them.
              </Typography>
              {ACTION_CATEGORIES.filter((c) => c !== 'CV').map((cat) => {
                const list = otherActions.filter((a) => a.category === cat);
                if (list.length === 0) return null;
                return (
                  <Box key={cat} sx={{ mt: 2 }}>
                    <Typography variant="overline" color="text.secondary">
                      {cat} ({list.filter((a) => a.status === 'Done').length}/{list.length})
                    </Typography>
                    {list.map(actionRow)}
                  </Box>
                );
              })}
            </Paper>
          </Grid>
        </Grid>
      )}

      {/* Upcoming + reading */}
      {o && (
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, md: 7 }}>
            <Paper sx={{ p: { xs: 2, sm: 3 }, height: '100%' }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Typography variant="h6">Coming up</Typography>
                <Button size="small" component={RouterLink} to="/milestones">All milestones</Button>
              </Box>
              {o.milestones.upcoming.length === 0 && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>No open milestones. Load your plan on the Milestones page.</Typography>
              )}
              {o.milestones.upcoming.map((m) => {
                const overdue = m.targetDate && new Date(m.targetDate).getTime() < now;
                return (
                  <Box key={m._id} sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 0.75, borderBottom: '1px solid', borderColor: 'divider' }}>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>{m.title}</Typography>
                      <Typography variant="caption" color="text.secondary">{m.area} · {m.status}</Typography>
                    </Box>
                    <Typography variant="body2" sx={{ whiteSpace: 'nowrap', color: overdue ? 'warning.main' : 'text.secondary' }}>
                      {fmtDate(m.targetDate)}
                    </Typography>
                  </Box>
                );
              })}
            </Paper>
          </Grid>
          <Grid size={{ xs: 12, md: 5 }}>
            <Paper sx={{ p: { xs: 2, sm: 3 }, height: '100%' }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Typography variant="h6">Reading</Typography>
                <Button size="small" component={RouterLink} to="/books">All books</Button>
              </Box>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                {o.books.finished} of {o.books.total} finished
              </Typography>
              {o.books.reading.map((b) => (
                <Typography key={b._id} variant="body2" sx={{ py: 0.25 }}>📖 <strong>{b.title}</strong> — {b.author}</Typography>
              ))}
              {o.books.next && (
                <Typography variant="body2" sx={{ mt: 1 }}>
                  Next: <strong>{o.books.next.title}</strong>{o.books.next.whyRead ? ` — ${o.books.next.whyRead}` : ''}
                </Typography>
              )}
              {o.books.total === 0 && (
                <Typography variant="body2" color="text.secondary">Load your starter list on the Books page.</Typography>
              )}
            </Paper>
          </Grid>
        </Grid>
      )}

      {/* Role dialog */}
      <Dialog open={!!roleForm} onClose={() => setRoleForm(null)} fullWidth maxWidth="sm">
        <DialogTitle>{roleForm?._id ? 'Edit step' : 'Add step'}</DialogTitle>
        {roleForm && (
          <DialogContent>
            <Stack spacing={2} sx={{ mt: 1 }}>
              <Stack direction="row" spacing={2}>
                <TextField label="Step #" type="number" value={roleForm.stage} onChange={(e) => setRoleForm({ ...roleForm, stage: e.target.value })} sx={{ width: 100 }} />
                <TextField fullWidth label="Role" value={roleForm.title} onChange={(e) => setRoleForm({ ...roleForm, title: e.target.value })} />
              </Stack>
              <TextField label="Other titles that count" value={roleForm.examples} onChange={(e) => setRoleForm({ ...roleForm, examples: e.target.value })} />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField fullWidth label="Salary from (R/yr)" type="number" value={roleForm.salaryMin} onChange={(e) => setRoleForm({ ...roleForm, salaryMin: e.target.value })} />
                <TextField fullWidth label="Salary to (R/yr)" type="number" value={roleForm.salaryMax} onChange={(e) => setRoleForm({ ...roleForm, salaryMax: e.target.value })} />
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField fullWidth label="From year" type="number" value={roleForm.yearFrom} onChange={(e) => setRoleForm({ ...roleForm, yearFrom: e.target.value })} />
                <TextField fullWidth label="To year" type="number" value={roleForm.yearTo} onChange={(e) => setRoleForm({ ...roleForm, yearTo: e.target.value })} />
                <TextField fullWidth select label="Status" value={roleForm.status} onChange={(e) => setRoleForm({ ...roleForm, status: e.target.value as RoleStatus })}>
                  {ROLE_STATUSES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                </TextField>
              </Stack>
              <TextField label="What it takes (one per line)" multiline minRows={3} value={roleForm.requirements} onChange={(e) => setRoleForm({ ...roleForm, requirements: e.target.value })} />
              <TextField label="Salary source link" value={roleForm.sourceUrl} onChange={(e) => setRoleForm({ ...roleForm, sourceUrl: e.target.value })} />
              <TextField label="Notes" multiline minRows={2} value={roleForm.notes} onChange={(e) => setRoleForm({ ...roleForm, notes: e.target.value })} />
            </Stack>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setRoleForm(null)}>Cancel</Button>
          <Button variant="contained" onClick={saveRole} disabled={!roleForm?.title.trim()}>Save</Button>
        </DialogActions>
      </Dialog>

      {/* Action dialog */}
      <Dialog open={!!actionForm} onClose={() => setActionForm(null)} fullWidth maxWidth="sm">
        <DialogTitle>{actionForm?._id ? 'Edit item' : 'Add item'}</DialogTitle>
        {actionForm && (
          <DialogContent>
            <Stack spacing={2} sx={{ mt: 1 }}>
              <TextField label="What to do" value={actionForm.title} onChange={(e) => setActionForm({ ...actionForm, title: e.target.value })} />
              <TextField label="Details" multiline minRows={2} value={actionForm.detail} onChange={(e) => setActionForm({ ...actionForm, detail: e.target.value })} />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField fullWidth select label="Area" value={actionForm.category} onChange={(e) => setActionForm({ ...actionForm, category: e.target.value as ActionCategory })}>
                  {ACTION_CATEGORIES.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
                </TextField>
                <TextField fullWidth select label="Priority" value={actionForm.priority} onChange={(e) => setActionForm({ ...actionForm, priority: e.target.value as ActionPriority })}>
                  {ACTION_PRIORITIES.map((p) => <MenuItem key={p} value={p}>{p}</MenuItem>)}
                </TextField>
                <TextField fullWidth select label="Status" value={actionForm.status} onChange={(e) => setActionForm({ ...actionForm, status: e.target.value as ActionStatus })}>
                  {ACTION_STATUSES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                </TextField>
              </Stack>
              <TextField
                label="By when"
                type="date"
                value={actionForm.dueDate}
                onChange={(e) => setActionForm({ ...actionForm, dueDate: e.target.value })}
                slotProps={{ inputLabel: { shrink: true } }}
              />
            </Stack>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setActionForm(null)}>Cancel</Button>
          <Button variant="contained" onClick={saveAction} disabled={!actionForm?.title.trim()}>Save</Button>
        </DialogActions>
      </Dialog>

      {/* Goal + CV dialog */}
      <Dialog open={!!goalForm} onClose={() => setGoalForm(null)} fullWidth maxWidth="sm">
        <DialogTitle>Salary goal &amp; CV snapshot</DialogTitle>
        {goalForm && (
          <DialogContent>
            <Stack spacing={2} sx={{ mt: 1 }}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField fullWidth label="Current / last salary (R/yr)" type="number" value={goalForm.currentSalary} onChange={(e) => setGoalForm({ ...goalForm, currentSalary: e.target.value })} />
                <TextField fullWidth label="Target (R/yr)" type="number" value={goalForm.targetSalary} onChange={(e) => setGoalForm({ ...goalForm, targetSalary: e.target.value })} />
                <TextField fullWidth label="By year" type="number" value={goalForm.targetYear} onChange={(e) => setGoalForm({ ...goalForm, targetYear: e.target.value })} />
              </Stack>
              <TextField label="CV headline (as it reads now)" multiline minRows={2} value={goalForm.cvHeadline} onChange={(e) => setGoalForm({ ...goalForm, cvHeadline: e.target.value })} />
              <TextField label="Strengths to lead with (one per line)" multiline minRows={4} value={goalForm.cvStrengths} onChange={(e) => setGoalForm({ ...goalForm, cvStrengths: e.target.value })} />
            </Stack>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setGoalForm(null)}>Cancel</Button>
          <Button variant="contained" onClick={saveGoal}>Save</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
