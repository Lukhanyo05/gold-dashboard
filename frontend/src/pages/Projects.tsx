import { useCallback, useEffect, useState } from 'react';
import {
  Box, Paper, Typography, Button, Grid, TextField, MenuItem, Alert, Chip, LinearProgress, Stack,
  Dialog, DialogTitle, DialogContent, DialogActions, IconButton, Checkbox, Divider,
} from '@mui/material';
import { Add as AddIcon, Delete as DeleteIcon, Edit as EditIcon, PostAdd as LogIcon } from '@mui/icons-material';
import { apiError, rand } from '../api/lifePlan';
import {
  PROJECT_STATUSES, getProjects, createProject, updateProject, deleteProject, addTask, updateTask, deleteTask,
  addLog, deleteLog, localDay,
} from '../api/journey';
import type { Project, ProjectStatus } from '../api/journey';

interface ProjectForm {
  _id?: string;
  name: string;
  kind: string;
  goal: string;
  budget: string;
  status: ProjectStatus;
}

interface LogForm {
  projectId: string;
  date: string;
  title: string;
  detail: string;
  cost: string;
  hours: string;
}

const num = (s: string) => (s.trim() === '' || !isFinite(Number(s)) ? null : Number(s));

export function Projects() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<ProjectForm | null>(null);
  const [logForm, setLogForm] = useState<LogForm | null>(null);
  const [newTask, setNewTask] = useState<Record<string, { title: string; cost: string }>>({});

  const load = useCallback(async () => {
    try {
      setProjects(await getProjects());
      setError(null);
    } catch (e) {
      setError(apiError(e, 'Failed to load projects'));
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

  const saveProject = async () => {
    if (!form) return;
    const data = { name: form.name, kind: form.kind, goal: form.goal, budget: num(form.budget), status: form.status };
    await run(() => (form._id ? updateProject(form._id, data) : createProject(data)));
    setForm(null);
  };

  const saveLog = async () => {
    if (!logForm) return;
    const { projectId, date, title, detail, cost, hours } = logForm;
    await run(() => addLog(projectId, { date, title, detail, cost: num(cost), hours: num(hours) }));
    setLogForm(null);
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2, flexWrap: 'wrap' }}>
        <Box>
          <Typography variant="h4" gutterBottom>Projects</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            Things you are building with your own hands: the Hilux, this app, a business. Log every step, rand and hour. The record is proof of what you can do.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setForm({ name: '', kind: 'Personal', goal: '', budget: '', status: 'In progress' })}>
          New project
        </Button>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}
      {loading && <LinearProgress sx={{ mb: 2 }} />}
      {!loading && projects.length === 0 && (
        <Alert severity="info" sx={{ mb: 2 }}>
          No projects yet. &quot;Load my December update&quot; on the Life Plan page adds the Hilux rebuild and Gold Holdings, or press New project.
        </Alert>
      )}

      <Grid container spacing={2}>
        {projects.map((p) => {
          const draft = newTask[p._id] ?? { title: '', cost: '' };
          const pct = p.budget ? Math.min(100, (p.spent / p.budget) * 100) : null;
          return (
            <Grid key={p._id} size={{ xs: 12, lg: 6 }}>
              <Paper sx={{ p: { xs: 2, sm: 3 }, height: '100%' }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="h6">{p.name}</Typography>
                    <Stack direction="row" spacing={1} sx={{ mt: 0.5 }}>
                      <Chip size="small" variant="outlined" label={p.kind} />
                      <Chip size="small" label={p.status} color={p.status === 'Done' ? 'success' : p.status === 'In progress' ? 'primary' : 'default'} />
                    </Stack>
                  </Box>
                  <Box sx={{ whiteSpace: 'nowrap' }}>
                    <IconButton size="small" aria-label="Edit project" onClick={() => setForm({
                      _id: p._id, name: p.name, kind: p.kind, goal: p.goal, budget: p.budget == null ? '' : String(p.budget), status: p.status,
                    })}>
                      <EditIcon fontSize="small" />
                    </IconButton>
                    <IconButton size="small" aria-label="Delete project" onClick={() => {
                      if (window.confirm(`Delete "${p.name}" with its tasks and log?`)) void run(() => deleteProject(p._id));
                    }}>
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Box>
                </Box>
                {p.goal && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{p.goal}</Typography>}

                <Grid container spacing={1} sx={{ my: 1.5 }}>
                  <Grid size={4}>
                    <Typography variant="overline" color="text.secondary">Spent</Typography>
                    <Typography variant="body1" sx={{ fontWeight: 700 }}>{rand(p.spent)}</Typography>
                  </Grid>
                  <Grid size={4}>
                    <Typography variant="overline" color="text.secondary">Budget</Typography>
                    <Typography variant="body1" sx={{ fontWeight: 700 }}>{p.budget != null ? rand(p.budget) : '—'}</Typography>
                  </Grid>
                  <Grid size={4}>
                    <Typography variant="overline" color="text.secondary">Hours</Typography>
                    <Typography variant="body1" sx={{ fontWeight: 700 }}>{p.hours}</Typography>
                  </Grid>
                </Grid>
                {pct != null && (
                  <LinearProgress variant="determinate" value={pct} color={pct > 90 ? 'warning' : 'primary'} sx={{ height: 8, borderRadius: 4, mb: 1 }} />
                )}
                {p.estStillNeeded > 0 && (
                  <Typography variant="caption" color="text.secondary">Open tasks are estimated at {rand(p.estStillNeeded)}.</Typography>
                )}

                <Divider sx={{ my: 1.5 }} />
                <Typography variant="overline" color="text.secondary">Tasks ({p.tasksDone}/{p.tasks.length})</Typography>
                {p.tasks.map((t) => (
                  <Box key={t._id} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <Checkbox size="small" checked={t.done} onChange={(e) => run(() => updateTask(p._id, t._id, { done: e.target.checked }))} />
                    <Typography variant="body2" sx={{ flex: 1, textDecoration: t.done ? 'line-through' : undefined, color: t.done ? 'text.secondary' : undefined }}>
                      {t.title}
                      {t.estCost != null && <Typography component="span" variant="caption" color="text.secondary"> · ~{rand(t.estCost)}</Typography>}
                    </Typography>
                    <IconButton size="small" aria-label="Delete task" onClick={() => run(() => deleteTask(p._id, t._id))}>
                      <DeleteIcon sx={{ fontSize: 16 }} />
                    </IconButton>
                  </Box>
                ))}
                <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                  <TextField
                    size="small"
                    placeholder="New task"
                    value={draft.title}
                    onChange={(e) => setNewTask({ ...newTask, [p._id]: { ...draft, title: e.target.value } })}
                    sx={{ flex: 1 }}
                  />
                  <TextField
                    size="small"
                    placeholder="Est. R"
                    type="number"
                    value={draft.cost}
                    onChange={(e) => setNewTask({ ...newTask, [p._id]: { ...draft, cost: e.target.value } })}
                    sx={{ width: 100 }}
                  />
                  <Button size="small" disabled={!draft.title.trim()} onClick={async () => {
                    await run(() => addTask(p._id, draft.title, num(draft.cost)));
                    setNewTask({ ...newTask, [p._id]: { title: '', cost: '' } });
                  }}>
                    Add
                  </Button>
                </Stack>

                <Divider sx={{ my: 1.5 }} />
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Typography variant="overline" color="text.secondary">Build log</Typography>
                  <Button size="small" startIcon={<LogIcon />} onClick={() => setLogForm({ projectId: p._id, date: localDay(), title: '', detail: '', cost: '', hours: '' })}>
                    Log work
                  </Button>
                </Box>
                {p.log.slice(0, 8).map((e) => (
                  <Box key={e._id} sx={{ display: 'flex', gap: 1, py: 0.5 }}>
                    <Typography variant="caption" color="text.secondary" sx={{ minWidth: 76, pt: 0.25 }}>{e.date.slice(0, 10)}</Typography>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {e.title}
                        {(e.cost != null || e.hours != null) && (
                          <Typography component="span" variant="caption" color="text.secondary">
                            {e.cost != null ? ` · ${rand(e.cost)}` : ''}{e.hours != null ? ` · ${e.hours} h` : ''}
                          </Typography>
                        )}
                      </Typography>
                      {e.detail && <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'pre-line' }}>{e.detail}</Typography>}
                    </Box>
                    <IconButton size="small" aria-label="Delete log entry" onClick={() => {
                      if (window.confirm('Delete this log entry?')) void run(() => deleteLog(p._id, e._id));
                    }}>
                      <DeleteIcon sx={{ fontSize: 16 }} />
                    </IconButton>
                  </Box>
                ))}
                {p.log.length > 8 && <Typography variant="caption" color="text.secondary">…and {p.log.length - 8} earlier entries.</Typography>}
              </Paper>
            </Grid>
          );
        })}
      </Grid>

      <Dialog open={!!form} onClose={() => setForm(null)} fullWidth maxWidth="sm">
        <DialogTitle>{form?._id ? 'Edit project' : 'New project'}</DialogTitle>
        {form && (
          <DialogContent>
            <Stack spacing={2} sx={{ mt: 1 }}>
              <TextField label="Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <Stack direction="row" spacing={2}>
                <TextField fullWidth label="Kind (Car, Software, Business…)" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} />
                <TextField fullWidth select label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as ProjectStatus })}>
                  {PROJECT_STATUSES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                </TextField>
              </Stack>
              <TextField label="Budget (R)" type="number" value={form.budget} onChange={(e) => setForm({ ...form, budget: e.target.value })} />
              <TextField label="Goal: what does done look like?" multiline minRows={2} value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })} />
            </Stack>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setForm(null)}>Cancel</Button>
          <Button variant="contained" onClick={saveProject} disabled={!form?.name.trim()}>Save</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!logForm} onClose={() => setLogForm(null)} fullWidth maxWidth="sm">
        <DialogTitle>Log work</DialogTitle>
        {logForm && (
          <DialogContent>
            <Stack spacing={2} sx={{ mt: 1 }}>
              <TextField type="date" label="Date" value={logForm.date} onChange={(e) => setLogForm({ ...logForm, date: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
              <TextField label="What I did (or bought)" value={logForm.title} onChange={(e) => setLogForm({ ...logForm, title: e.target.value })} />
              <TextField label="Details: part numbers, supplier, what I learned" multiline minRows={3} value={logForm.detail} onChange={(e) => setLogForm({ ...logForm, detail: e.target.value })} />
              <Stack direction="row" spacing={2}>
                <TextField fullWidth label="Cost (R)" type="number" value={logForm.cost} onChange={(e) => setLogForm({ ...logForm, cost: e.target.value })} />
                <TextField fullWidth label="Hours" type="number" value={logForm.hours} onChange={(e) => setLogForm({ ...logForm, hours: e.target.value })} />
              </Stack>
            </Stack>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setLogForm(null)}>Cancel</Button>
          <Button variant="contained" onClick={saveLog} disabled={!logForm?.title.trim()}>Save</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
