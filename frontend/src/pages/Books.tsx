import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Box, Paper, Typography, Button, Grid, TextField, MenuItem, Alert, Chip, LinearProgress,
  Dialog, DialogTitle, DialogContent, DialogActions, IconButton, Stack, Rating, ToggleButton, ToggleButtonGroup,
} from '@mui/material';
import { Edit as EditIcon, Delete as DeleteIcon, Add as AddIcon } from '@mui/icons-material';
import { StatCard } from '../components/StatCard';
import { apiError } from '../api/lifePlan';
import {
  BOOK_CATEGORIES, BOOK_STATUSES, getBooks, createBook, updateBook, deleteBook, seedBooks,
} from '../api/career';
import type { Book, BookStats, BookStatus } from '../api/career';

const STATUS_COLOR: Record<BookStatus, 'default' | 'info' | 'success'> = {
  'To read': 'default',
  Reading: 'info',
  Finished: 'success',
};

interface Form {
  _id?: string;
  title: string;
  author: string;
  category: string;
  status: BookStatus;
  targetMonth: string;
  whyRead: string;
  keyLessons: string;
  actionToTake: string;
  rating: number | null;
}

const blank: Form = {
  title: '', author: '', category: 'Mindset', status: 'To read', targetMonth: '',
  whyRead: '', keyLessons: '', actionToTake: '', rating: null,
};

const monthLabel = (m?: string) =>
  m ? new Date(`${m}-01T00:00:00`).toLocaleDateString('en-ZA', { month: 'short', year: 'numeric' }) : '';

export function Books() {
  const [books, setBooks] = useState<Book[]>([]);
  const [stats, setStats] = useState<BookStats | null>(null);
  const [filter, setFilter] = useState<BookStatus | 'All'>('All');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Form | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await getBooks();
      setBooks(r.books);
      setStats(r.stats);
      setError(null);
    } catch (e) {
      setError(apiError(e, 'Failed to load your reading list'));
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

  const shown = useMemo(() => (filter === 'All' ? books : books.filter((b) => b.status === filter)), [books, filter]);

  const save = async () => {
    if (!form) return;
    const { _id, ...data } = form;
    await run(() => (_id ? updateBook(_id, data) : createBook(data)));
    setForm(null);
  };

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2, flexWrap: 'wrap' }}>
        <Box>
          <Typography variant="h4" gutterBottom>Self-Development Books</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            Read with a purpose: why each book matters for your plan, what you learnt, and one thing to do about it.
          </Typography>
        </Box>
        <Button variant="outlined" startIcon={<AddIcon />} onClick={() => setForm({ ...blank })}>Add book</Button>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}
      {loading && <LinearProgress sx={{ mb: 2 }} />}

      {!loading && books.length === 0 && (
        <Alert
          severity="info"
          sx={{ mb: 2 }}
          action={<Button color="inherit" size="small" onClick={() => run(seedBooks)}>Load starter list</Button>}
        >
          Your reading list is empty. Load a starter list of 14 books picked for your job search, money, leadership and the executive path — one a month.
        </Alert>
      )}

      {stats && books.length > 0 && (
        <Grid container spacing={2} sx={{ mb: 2 }}>
          <Grid size={{ xs: 12, sm: 4 }}>
            <StatCard label="Finished" value={`${stats.finished} / ${stats.total}`} sub={`${stats.finishedThisYear} this year`} accent="success.main" />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <StatCard label="Reading now" value={stats.reading} sub={books.find((b) => b.status === 'Reading')?.title ?? 'Pick your next book'} accent="info.main" />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <StatCard label="Pace" value="1 a month" sub="About 20 minutes a day" />
          </Grid>
        </Grid>
      )}

      {books.length > 0 && (
        <ToggleButtonGroup
          size="small"
          exclusive
          value={filter}
          onChange={(_, v) => v && setFilter(v)}
          sx={{ mb: 2, flexWrap: 'wrap' }}
        >
          <ToggleButton value="All">All</ToggleButton>
          {BOOK_STATUSES.map((s) => <ToggleButton key={s} value={s}>{s}</ToggleButton>)}
        </ToggleButtonGroup>
      )}

      <Grid container spacing={2}>
        {shown.map((b) => (
          <Grid key={b._id} size={{ xs: 12, md: 6 }}>
            <Paper sx={{ p: 2.5, height: '100%', display: 'flex', flexDirection: 'column', gap: 1 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography variant="h6" sx={{ lineHeight: 1.25 }}>{b.title}</Typography>
                  <Typography variant="body2" color="text.secondary">{b.author}</Typography>
                </Box>
                <Box sx={{ whiteSpace: 'nowrap' }}>
                  <IconButton size="small" aria-label="Edit" onClick={() => setForm({
                    _id: b._id, title: b.title, author: b.author, category: b.category, status: b.status,
                    targetMonth: b.targetMonth ?? '', whyRead: b.whyRead ?? '', keyLessons: b.keyLessons ?? '',
                    actionToTake: b.actionToTake ?? '', rating: b.rating ?? null,
                  })}>
                    <EditIcon fontSize="small" />
                  </IconButton>
                  <IconButton size="small" aria-label="Delete" onClick={() => {
                    if (window.confirm(`Remove "${b.title}" from your list?`)) run(() => deleteBook(b._id));
                  }}>
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                </Box>
              </Box>

              <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', rowGap: 1, alignItems: 'center' }}>
                <TextField
                  select
                  size="small"
                  value={b.status}
                  onChange={(e) => run(() => updateBook(b._id, { status: e.target.value as BookStatus }))}
                  slotProps={{ select: { renderValue: (v) => <Chip size="small" label={v as string} color={STATUS_COLOR[v as BookStatus]} /> } }}
                >
                  {BOOK_STATUSES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                </TextField>
                <Chip size="small" variant="outlined" label={b.category} />
                {b.targetMonth && <Chip size="small" variant="outlined" label={`Plan: ${monthLabel(b.targetMonth)}`} />}
                {b.status === 'Finished' && (
                  <Rating
                    size="small"
                    value={b.rating ?? null}
                    onChange={(_, v) => run(() => updateBook(b._id, { rating: v }))}
                  />
                )}
              </Stack>

              {b.whyRead && (
                <Typography variant="body2"><strong>Why for you:</strong> {b.whyRead}</Typography>
              )}
              {b.actionToTake && (
                <Typography variant="body2"><strong>Do this:</strong> {b.actionToTake}</Typography>
              )}
              {b.keyLessons && (
                <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-line' }}>
                  <strong>My lessons:</strong> {b.keyLessons}
                </Typography>
              )}
              {!b.keyLessons && b.status !== 'To read' && (
                <Typography variant="caption" color="text.secondary">
                  Tip: press edit and write 3 lessons in your own words as you go.
                </Typography>
              )}
            </Paper>
          </Grid>
        ))}
      </Grid>

      <Dialog open={!!form} onClose={() => setForm(null)} fullWidth maxWidth="sm">
        <DialogTitle>{form?._id ? 'Edit book' : 'Add book'}</DialogTitle>
        {form && (
          <DialogContent>
            <Stack spacing={2} sx={{ mt: 1 }}>
              <TextField label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              <TextField label="Author" value={form.author} onChange={(e) => setForm({ ...form, author: e.target.value })} />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField select fullWidth label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                  {BOOK_CATEGORIES.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
                </TextField>
                <TextField select fullWidth label="Status" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as BookStatus })}>
                  {BOOK_STATUSES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                </TextField>
                <TextField
                  fullWidth
                  label="Plan to read"
                  type="month"
                  value={form.targetMonth}
                  onChange={(e) => setForm({ ...form, targetMonth: e.target.value })}
                  slotProps={{ inputLabel: { shrink: true } }}
                />
              </Stack>
              <TextField label="Why it matters for me" multiline minRows={2} value={form.whyRead} onChange={(e) => setForm({ ...form, whyRead: e.target.value })} />
              <TextField label="My key lessons (in my own words)" multiline minRows={3} value={form.keyLessons} onChange={(e) => setForm({ ...form, keyLessons: e.target.value })} />
              <TextField label="One action I'll take" multiline minRows={2} value={form.actionToTake} onChange={(e) => setForm({ ...form, actionToTake: e.target.value })} />
              {form.status === 'Finished' && (
                <Box>
                  <Typography variant="caption" color="text.secondary">My rating</Typography>
                  <Rating value={form.rating} onChange={(_, v) => setForm({ ...form, rating: v })} />
                </Box>
              )}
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
