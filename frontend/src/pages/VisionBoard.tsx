import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle,
  IconButton, Paper, Snackbar, TextField, Typography,
} from '@mui/material';
import {
  Add as AddIcon, Close as CloseIcon, Forum as TalkIcon, Delete as DeleteIcon,
  FormatQuote as QuoteIcon, Lightbulb as IdeaIcon, Favorite as BeliefIcon, Draw as SketchIcon,
} from '@mui/icons-material';
import {
  createVisionItem, deleteVisionItem, getInnerTalk, getVisionItems, updateVisionItem,
  type DiagramShape, type InnerTalkStats, type VisionColor, type VisionItem, type VisionItemType, type VisionStep,
} from '../api/client';
import { VisionCard } from '../components/vision/VisionCard';
import { DiagramEditor } from '../components/vision/DiagramEditor';
import { InnerTalkDialog } from '../components/vision/InnerTalkDialog';
import { ColorDots, SERIF, errMsg } from '../components/vision/visionStyle';

type Filter = 'all' | VisionItemType;

interface Draft {
  id: string | null;
  type: Exclude<VisionItemType, 'diagram'>;
  title: string;
  text: string;
  source: string;
  obstacle: string;
  plan: string;
  steps: VisionStep[];
  color: VisionColor;
}

const blank = (type: Draft['type']): Draft => ({
  id: null, type, title: '', text: '', source: '', obstacle: '', plan: '', steps: [],
  color: type === 'quote' ? 'gold' : type === 'belief' ? 'sage' : 'paper',
});

const PROMPTS = [
  'A belief I want to own: I follow my plan even when it’s uncomfortable.',
  'The trader I’m becoming…',
  'What I’d tell myself after a loss',
  'My reason for doing this',
];

const FILTERS: { v: Filter; label: string }[] = [
  { v: 'all', label: 'All' }, { v: 'quote', label: 'Quotes' }, { v: 'idea', label: 'Ideas' },
  { v: 'belief', label: 'Beliefs' }, { v: 'diagram', label: 'Sketches' },
];

export function VisionBoard() {
  const [items, setItems] = useState<VisionItem[]>([]);
  const [stats, setStats] = useState<InnerTalkStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [sketch, setSketch] = useState<{ open: boolean; item: VisionItem | null }>({ open: false, item: null });
  const [talkOpen, setTalkOpen] = useState(false);
  const [toDelete, setToDelete] = useState<VisionItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, talk] = await Promise.all([getVisionItems(), getInnerTalk().catch(() => null)]);
      setItems(list);
      setStats(talk?.stats ?? null);
      setError(null);
    } catch (e) {
      setError(errMsg(e, 'Could not load your board'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const shown = useMemo(() => items.filter((i) => filter === 'all' || i.type === filter), [items, filter]);

  const openEdit = (item: VisionItem) => {
    if (item.type === 'diagram') { setSketch({ open: true, item }); return; }
    setDraftError(null);
    setDraft({
      id: item._id, type: item.type, title: item.title, text: item.text, source: item.source,
      obstacle: item.obstacle, plan: item.plan, steps: item.steps.map((s) => ({ ...s })), color: item.color,
    });
  };

  const patch = (updated: VisionItem) => setItems((prev) => prev.map((i) => (i._id === updated._id ? updated : i)));

  const saveDraft = async () => {
    if (!draft) return;
    if (draft.type === 'idea' && !draft.title.trim()) { setDraftError('Give the idea a title.'); return; }
    if (draft.type !== 'idea' && !draft.text.trim()) { setDraftError('Write something first.'); return; }
    setSaving(true);
    setDraftError(null);
    try {
      const body = {
        title: draft.title.trim(), text: draft.text.trim(), source: draft.source.trim(),
        obstacle: draft.obstacle.trim(), plan: draft.plan.trim(),
        steps: draft.steps.filter((s) => s.text.trim()).map((s) => ({ text: s.text.trim(), done: s.done })),
        color: draft.color,
      };
      if (draft.id) {
        patch(await updateVisionItem(draft.id, body));
      } else {
        const created = await createVisionItem({ type: draft.type, ...body });
        setItems((prev) => [created, ...prev]);
      }
      setDraft(null);
    } catch (e) {
      setDraftError(errMsg(e, 'Could not save'));
    } finally {
      setSaving(false);
    }
  };

  const saveSketch = async (title: string, shapes: DiagramShape[]) => {
    const existing = sketch.item;
    if (existing) {
      patch(await updateVisionItem(existing._id, { title: title || existing.title, shapes }));
    } else {
      const created = await createVisionItem({ type: 'diagram', title, shapes, color: 'paper' });
      setItems((prev) => [created, ...prev]);
    }
    setSketch({ open: false, item: null });
  };

  const togglePin = async (item: VisionItem) => {
    try { patch(await updateVisionItem(item._id, { pinned: !item.pinned })); } catch (e) { setToast(errMsg(e, 'Could not pin')); }
  };

  const toggleStep = async (item: VisionItem, index: number) => {
    const steps = item.steps.map((s, i) => (i === index ? { ...s, done: !s.done } : s));
    patch({ ...item, steps });
    try { patch(await updateVisionItem(item._id, { steps })); } catch (e) { patch(item); setToast(errMsg(e, 'Could not update')); }
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      await deleteVisionItem(toDelete._id);
      setItems((prev) => prev.filter((i) => i._id !== toDelete._id));
    } catch (e) {
      setToast(errMsg(e, 'Could not delete'));
    }
    setToDelete(null);
  };

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  const addButtons = (
    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
      <Button startIcon={<QuoteIcon />} variant="outlined" onClick={() => { setDraftError(null); setDraft(blank('quote')); }}>Quote</Button>
      <Button startIcon={<IdeaIcon />} variant="outlined" onClick={() => { setDraftError(null); setDraft(blank('idea')); }}>Idea</Button>
      <Button startIcon={<BeliefIcon />} variant="outlined" onClick={() => { setDraftError(null); setDraft(blank('belief')); }}>Belief</Button>
      <Button startIcon={<SketchIcon />} variant="outlined" onClick={() => setSketch({ open: true, item: null })}>Sketch</Button>
    </Box>
  );

  return (
    <Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
        <Box>
          <Typography variant="h4" sx={{ fontFamily: SERIF }}>Vision Board</Typography>
          <Typography color="text.secondary">Your words, your pictures, your plans — and a place to talk it through.</Typography>
        </Box>
        <Button variant="contained" size="large" startIcon={<TalkIcon />} onClick={() => setTalkOpen(true)}>
          Talk to yourself
        </Button>
      </Box>

      {stats && stats.total > 0 && (
        <Paper sx={{ p: 2, mb: 2, display: 'flex', gap: 3, flexWrap: 'wrap' }}>
          <Box><Typography variant="h5" sx={{ fontFamily: SERIF }}>{stats.total}</Typography><Typography variant="caption" color="text.secondary">conversations</Typography></Box>
          <Box><Typography variant="h5" sx={{ fontFamily: SERIF }}>{stats.last7Days}</Typography><Typography variant="caption" color="text.secondary">this week</Typography></Box>
          {stats.avgMoodChange !== null && (
            <Box><Typography variant="h5" sx={{ fontFamily: SERIF }}>{stats.avgMoodChange > 0 ? '+' : ''}{stats.avgMoodChange.toFixed(1)}</Typography><Typography variant="caption" color="text.secondary">avg mood change</Typography></Box>
          )}
          {stats.avgBeliefChange !== null && (
            <Box><Typography variant="h5" sx={{ fontFamily: SERIF }}>{stats.avgBeliefChange > 0 ? '+' : ''}{stats.avgBeliefChange.toFixed(0)}%</Typography><Typography variant="caption" color="text.secondary">avg belief in the negative thought</Typography></Box>
          )}
        </Paper>
      )}

      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
        {addButtons}
        <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
          {FILTERS.map((f) => (
            <Chip key={f.v} label={f.label} clickable onClick={() => setFilter(f.v)}
              color={filter === f.v ? 'primary' : 'default'} variant={filter === f.v ? 'filled' : 'outlined'} />
          ))}
        </Box>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {loading ? (
        <Box sx={{ display: 'grid', placeItems: 'center', py: 8 }}><CircularProgress /></Box>
      ) : items.length === 0 ? (
        <Paper sx={{ p: 4, textAlign: 'center' }}>
          <Typography variant="h6" sx={{ fontFamily: SERIF, mb: 1 }}>Your board is empty</Typography>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            Start with something in your own voice. A few prompts to spark it:
          </Typography>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, alignItems: 'center', mb: 2 }}>
            {PROMPTS.map((p) => (
              <Chip key={p} label={p} clickable variant="outlined" sx={{ maxWidth: '100%', height: 'auto', '& .MuiChip-label': { whiteSpace: 'normal', py: 0.75 } }}
                onClick={() => { setDraftError(null); setDraft({ ...blank('belief'), text: p }); }} />
            ))}
          </Box>
          <Button variant="contained" startIcon={<TalkIcon />} onClick={() => setTalkOpen(true)}>Or start by talking it out</Button>
        </Paper>
      ) : shown.length === 0 ? (
        <Typography color="text.secondary" sx={{ py: 4, textAlign: 'center' }}>Nothing of that type yet.</Typography>
      ) : (
        <Box sx={{ columnCount: { xs: 1, sm: 2, lg: 3 }, columnGap: 2 }}>
          {shown.map((item) => (
            <VisionCard key={item._id} item={item} onEdit={openEdit} onDelete={setToDelete} onTogglePin={togglePin} onToggleStep={toggleStep} />
          ))}
        </Box>
      )}

      {/* Quote / idea / belief editor */}
      <Dialog open={!!draft} onClose={() => !saving && setDraft(null)} fullWidth maxWidth="sm">
        {draft && (
          <>
            <DialogTitle sx={{ fontFamily: SERIF, display: 'flex', alignItems: 'center' }}>
              <Box sx={{ flex: 1 }}>{draft.id ? 'Edit' : 'New'} {draft.type}</Box>
              <IconButton aria-label="Close" onClick={() => setDraft(null)} disabled={saving}><CloseIcon /></IconButton>
            </DialogTitle>
            <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: '8px !important' }}>
              {draft.type === 'idea' && (
                <TextField label="Idea" value={draft.title} onChange={(e) => set('title', e.target.value.slice(0, 140))} autoFocus fullWidth />
              )}
              <TextField
                label={draft.type === 'quote' ? 'The quote (your own words, or one that moves you)' : draft.type === 'belief' ? 'The belief, in your voice' : 'What does it look like when it works?'}
                value={draft.text} onChange={(e) => set('text', e.target.value.slice(0, 2000))}
                multiline minRows={3} fullWidth autoFocus={draft.type !== 'idea'}
              />
              {draft.type === 'quote' && (
                <TextField label="Who said it (optional)" value={draft.source} onChange={(e) => set('source', e.target.value.slice(0, 120))} fullWidth />
              )}
              {draft.type === 'idea' && (
                <>
                  <TextField label="What might get in the way?" value={draft.obstacle} onChange={(e) => set('obstacle', e.target.value.slice(0, 500))} fullWidth multiline />
                  <TextField label="If … then … plan" placeholder="If I feel the urge to chase, then I will step away for 10 minutes"
                    value={draft.plan} onChange={(e) => set('plan', e.target.value.slice(0, 500))} fullWidth multiline />
                  <Box>
                    <Typography variant="subtitle2" sx={{ mb: 1 }}>Steps</Typography>
                    {draft.steps.map((s, i) => (
                      <Box key={i} sx={{ display: 'flex', gap: 1, mb: 1 }}>
                        <TextField size="small" fullWidth value={s.text} placeholder={`Step ${i + 1}`}
                          onChange={(e) => set('steps', draft.steps.map((x, j) => (j === i ? { ...x, text: e.target.value.slice(0, 200) } : x)))} />
                        <IconButton aria-label="Remove step" onClick={() => set('steps', draft.steps.filter((_, j) => j !== i))}><DeleteIcon fontSize="small" /></IconButton>
                      </Box>
                    ))}
                    <Button size="small" startIcon={<AddIcon />} disabled={draft.steps.length >= 20}
                      onClick={() => set('steps', [...draft.steps, { text: '', done: false }])}>Add step</Button>
                  </Box>
                </>
              )}
              <ColorDots value={draft.color} onChange={(c) => set('color', c)} />
              {draftError && <Alert severity="error">{draftError}</Alert>}
            </DialogContent>
            <DialogActions sx={{ px: 3, pb: 2 }}>
              <Button onClick={() => setDraft(null)} disabled={saving}>Cancel</Button>
              <Button variant="contained" onClick={saveDraft} disabled={saving}>{saving ? 'Saving…' : 'Save'}</Button>
            </DialogActions>
          </>
        )}
      </Dialog>

      <DiagramEditor
        open={sketch.open}
        initialTitle={sketch.item?.title ?? ''}
        initialShapes={sketch.item?.shapes ?? []}
        onClose={() => setSketch({ open: false, item: null })}
        onSave={saveSketch}
      />

      <InnerTalkDialog
        open={talkOpen}
        onClose={() => setTalkOpen(false)}
        onSaved={(item) => {
          setTalkOpen(false);
          setToast(item ? 'Saved — your reframe is pinned to the board.' : 'Conversation saved.');
          void load();
        }}
      />

      <Dialog open={!!toDelete} onClose={() => setToDelete(null)}>
        <DialogTitle>Delete this card?</DialogTitle>
        <DialogContent><Typography>This can’t be undone.</Typography></DialogContent>
        <DialogActions>
          <Button onClick={() => setToDelete(null)}>Cancel</Button>
          <Button color="error" onClick={confirmDelete}>Delete</Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={!!toast} autoHideDuration={4000} onClose={() => setToast(null)} message={toast ?? ''} />
    </Box>
  );
}
