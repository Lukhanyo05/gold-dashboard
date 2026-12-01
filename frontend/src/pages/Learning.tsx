import { useCallback, useEffect, useState } from 'react';
import {
  Box, Paper, Typography, Button, TextField, MenuItem, Alert, Chip, LinearProgress, Stack,
  Dialog, DialogTitle, DialogContent, DialogActions, IconButton, Link, Accordion, AccordionSummary, AccordionDetails,
} from '@mui/material';
import {
  ExpandMore as ExpandIcon, Add as AddIcon, Delete as DeleteIcon, EditNote as NoteIcon, OpenInNew as OpenIcon,
} from '@mui/icons-material';
import { apiError } from '../api/lifePlan';
import {
  LESSON_STATUSES, getLearning, createTrack, deleteTrack, addLesson, updateLesson, deleteLesson, seedLearning,
} from '../api/journey';
import type { LearningTrack, Lesson, LessonStatus } from '../api/journey';

const STATUS_COLOR: Record<LessonStatus, 'default' | 'info' | 'success'> = { 'To do': 'default', Learning: 'info', Done: 'success' };

interface LessonForm {
  trackId: string;
  lessonId?: string;
  title: string;
  resource: string;
  link: string;
  status: LessonStatus;
  notes: string;
}

export function Learning() {
  const [tracks, setTracks] = useState<LearningTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<LessonForm | null>(null);
  const [trackForm, setTrackForm] = useState<{ name: string; why: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setTracks(await getLearning());
      setError(null);
    } catch (e) {
      setError(apiError(e, 'Failed to load learning'));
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

  const total = tracks.reduce((s, t) => s + t.total, 0);
  const done = tracks.reduce((s, t) => s + t.done, 0);

  const saveLesson = async () => {
    if (!form) return;
    const { trackId, lessonId, ...data } = form;
    await run(() => (lessonId ? updateLesson(trackId, lessonId, data) : addLesson(trackId, data)));
    setForm(null);
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2, flexWrap: 'wrap' }}>
        <Box>
          <Typography variant="h4" gutterBottom>Learning</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            Investing, business acumen, mindset and career skills. After each lesson, write what you learned in your own words. That&apos;s how it sticks.
          </Typography>
        </Box>
        <Button variant="outlined" startIcon={<AddIcon />} onClick={() => setTrackForm({ name: '', why: '' })}>Add a track</Button>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}
      {loading && <LinearProgress sx={{ mb: 2 }} />}

      {!loading && tracks.length === 0 && (
        <Alert
          severity="info"
          sx={{ mb: 2 }}
          action={<Button color="inherit" size="small" onClick={() => run(seedLearning)}>Load my tracks</Button>}
        >
          No learning tracks yet. Load the four starting tracks: Investing (South Africa), Business acumen, Mindset and Career.
        </Alert>
      )}

      {total > 0 && (
        <Paper sx={{ p: 2, mb: 2 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
            <Typography variant="overline" color="text.secondary">Overall</Typography>
            <Typography variant="body2" sx={{ fontWeight: 700 }}>{done} of {total} lessons done</Typography>
          </Box>
          <LinearProgress variant="determinate" value={(done / total) * 100} sx={{ height: 8, borderRadius: 4 }} />
        </Paper>
      )}

      {tracks.map((t, i) => (
        <Accordion key={t._id} defaultExpanded={i === 0} disableGutters sx={{ mb: 1 }}>
          <AccordionSummary expandIcon={<ExpandIcon />}>
            <Box sx={{ flex: 1, minWidth: 0, pr: 1 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                <Typography variant="h6" sx={{ fontSize: '1.05rem' }}>{t.name}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>{t.done}/{t.total}</Typography>
              </Box>
              <LinearProgress variant="determinate" value={t.total ? (t.done / t.total) * 100 : 0} sx={{ mt: 1, height: 6, borderRadius: 3 }} />
            </Box>
          </AccordionSummary>
          <AccordionDetails>
            {t.why && <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{t.why}</Typography>}
            <Stack spacing={1.5}>
              {t.lessons.map((l: Lesson) => (
                <Box key={l._id} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
                  <TextField
                    select
                    size="small"
                    value={l.status}
                    onChange={(e) => run(() => updateLesson(t._id, l._id, { status: e.target.value as LessonStatus }))}
                    sx={{ minWidth: 112 }}
                    slotProps={{ select: { renderValue: (v) => <Chip size="small" label={v as string} color={STATUS_COLOR[v as LessonStatus]} /> } }}
                  >
                    {LESSON_STATUSES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                  </TextField>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600, textDecoration: l.status === 'Done' ? 'line-through' : undefined }}>
                      {l.title}
                    </Typography>
                    {l.resource && (
                      <Typography variant="caption" color="text.secondary" component="div">
                        {l.resource}
                        {l.link && (
                          <Link href={l.link} target="_blank" rel="noopener noreferrer" sx={{ ml: 0.5 }}>
                            open <OpenIcon sx={{ fontSize: 12, verticalAlign: 'middle' }} />
                          </Link>
                        )}
                      </Typography>
                    )}
                    {l.notes && (
                      <Typography variant="body2" sx={{ mt: 0.5, pl: 1, borderLeft: 3, borderColor: 'primary.main', whiteSpace: 'pre-line' }}>
                        {l.notes}
                      </Typography>
                    )}
                  </Box>
                  <IconButton size="small" aria-label="What I learned" onClick={() => setForm({
                    trackId: t._id, lessonId: l._id, title: l.title, resource: l.resource, link: l.link, status: l.status, notes: l.notes,
                  })}>
                    <NoteIcon fontSize="small" />
                  </IconButton>
                  <IconButton size="small" aria-label="Delete lesson" onClick={() => {
                    if (window.confirm(`Delete "${l.title}"?`)) void run(() => deleteLesson(t._id, l._id));
                  }}>
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                </Box>
              ))}
            </Stack>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 2 }}>
              <Button size="small" startIcon={<AddIcon />} onClick={() => setForm({ trackId: t._id, title: '', resource: '', link: '', status: 'To do', notes: '' })}>
                Add lesson
              </Button>
              <Button size="small" color="inherit" onClick={() => {
                if (window.confirm(`Delete the whole "${t.name}" track and its notes?`)) void run(() => deleteTrack(t._id));
              }}>
                Delete track
              </Button>
            </Box>
          </AccordionDetails>
        </Accordion>
      ))}

      <Dialog open={!!form} onClose={() => setForm(null)} fullWidth maxWidth="sm">
        <DialogTitle>{form?.lessonId ? 'Lesson' : 'Add lesson'}</DialogTitle>
        {form && (
          <DialogContent>
            <Stack spacing={2} sx={{ mt: 1 }}>
              <TextField label="Lesson" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              <TextField label="Where to learn it" value={form.resource} onChange={(e) => setForm({ ...form, resource: e.target.value })} />
              <TextField label="Link" value={form.link} onChange={(e) => setForm({ ...form, link: e.target.value })} />
              <TextField select label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as LessonStatus })}>
                {LESSON_STATUSES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
              </TextField>
              <TextField
                label="What I learned, in my own words"
                helperText="Explain it as if teaching someone else. Note one thing you will do with it."
                multiline
                minRows={5}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </Stack>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setForm(null)}>Cancel</Button>
          <Button variant="contained" onClick={saveLesson} disabled={!form?.title.trim()}>Save</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!trackForm} onClose={() => setTrackForm(null)} fullWidth maxWidth="sm">
        <DialogTitle>Add a learning track</DialogTitle>
        {trackForm && (
          <DialogContent>
            <Stack spacing={2} sx={{ mt: 1 }}>
              <TextField label="Name" value={trackForm.name} onChange={(e) => setTrackForm({ ...trackForm, name: e.target.value })} />
              <TextField label="Why this matters to me" multiline minRows={2} value={trackForm.why} onChange={(e) => setTrackForm({ ...trackForm, why: e.target.value })} />
            </Stack>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setTrackForm(null)}>Cancel</Button>
          <Button variant="contained" disabled={!trackForm?.name.trim()} onClick={async () => {
            if (!trackForm) return;
            await run(() => createTrack(trackForm.name, trackForm.why));
            setTrackForm(null);
          }}>
            Add
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
