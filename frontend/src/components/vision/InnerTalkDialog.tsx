import { useEffect, useRef, useState } from 'react';
import {
  Alert, Box, Button, Chip, Dialog, DialogContent, DialogTitle, FormControlLabel,
  IconButton, Slider, Switch, TextField, Typography, useMediaQuery, useTheme,
} from '@mui/material';
import { Close as CloseIcon, Send as SendIcon } from '@mui/icons-material';
import {
  getRiskMentor, saveInnerTalk,
  type InnerTalkLine, type InnerTalkMode, type VisionItem,
} from '../../api/client';
import { MOOD_EMOJI, MOOD_LABELS, SERIF, errMsg } from './visionStyle';
import {
  CRISIS_LINES, MODE_INFO, ctxFrom, freeReply, isCrisisText, stepsFor,
  type StepInput, type TalkCtx, type Vals,
} from './innerTalkScripts';

const VOICE: Record<InnerTalkLine['who'], { name: string; bg: string; fg: string; border: string }> = {
  wiser: { name: 'Wiser you', bg: '#F8EDCB', fg: '#2B2013', border: '#E2CD8F' },
  critic: { name: 'The critic', bg: '#F5E0D5', fg: '#2B2013', border: '#E3C1AD' },
  me: { name: 'Me', bg: '#FFFFFF', fg: '#2B2013', border: '#E6D9BC' },
};

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: (item: VisionItem | null) => void;
}

export function InnerTalkDialog({ open, onClose, onSaved }: Props) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('md'));
  const reduceMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

  const [mode, setMode] = useState<InnerTalkMode | null>(null);
  const [ctx, setCtx] = useState<TalkCtx>(ctxFrom(null));
  const [lines, setLines] = useState<InnerTalkLine[]>([]);
  const [vals, setVals] = useState<Vals>({});
  const [stepIdx, setStepIdx] = useState(0);
  const [typing, setTyping] = useState<InnerTalkLine['who'] | null>(null);
  const [input, setInput] = useState<StepInput | null>(null);
  const [text, setText] = useState('');
  const [belief, setBelief] = useState(50);
  const [freeTurn, setFreeTurn] = useState(0);
  const [crisis, setCrisis] = useState(false);
  const [pin, setPin] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement>(null);
  const runId = useRef(0);

  // Reset whenever the dialog is opened.
  useEffect(() => {
    if (!open) return;
    runId.current++;
    setMode(null); setLines([]); setVals({}); setStepIdx(0); setTyping(null); setInput(null);
    setText(''); setBelief(50); setFreeTurn(0); setCrisis(false); setPin(true); setSaving(false); setError(null);
    getRiskMentor().then((r) => setCtx(ctxFrom(r))).catch(() => setCtx(ctxFrom(null)));
  }, [open]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'end' });
  }, [lines, typing, input, reduceMotion]);

  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, reduceMotion ? 0 : ms));

  const play = async (batch: { who: InnerTalkLine['who']; text: string }[], id: number) => {
    for (const l of batch) {
      setTyping(l.who);
      await wait(Math.min(1400, 450 + l.text.length * 10));
      if (id !== runId.current) return false;
      setLines((prev) => [...prev, l]);
      setTyping(null);
      await wait(250);
      if (id !== runId.current) return false;
    }
    return true;
  };

  const runStep = async (idx: number, v: Vals, c: TalkCtx, m: InnerTalkMode) => {
    const id = ++runId.current;
    setInput(null);
    const steps = stepsFor(m);
    const step = steps[idx];
    if (!step) return;
    const ok = await play(step.lines(c, v), id);
    if (!ok) return;
    if (step.input.kind === 'belief') setBelief(50);
    setInput(step.input);
  };

  const start = (m: InnerTalkMode) => {
    setMode(m);
    if (m === 'free') {
      const id = ++runId.current;
      play(openersFree(), id).then((ok) => { if (ok) setInput({ kind: 'text', key: 'free', placeholder: 'Say it…' }); });
    } else {
      runStep(0, {}, ctx, m);
    }
  };

  const openersFree = () => stepsFree();

  const addMe = (shown: string) => setLines((prev) => [...prev, { who: 'me', text: shown }]);

  const advance = (newVals: Vals) => {
    if (!mode) return;
    const next = stepIdx + 1;
    setVals(newVals);
    setStepIdx(next);
    runStep(next, newVals, ctx, mode);
  };

  const guardCrisis = (t: string): boolean => {
    if (!isCrisisText(t)) return false;
    runId.current++;
    setInput(null);
    setCrisis(true);
    const id = runId.current;
    play(CRISIS_LINES, id);
    return true;
  };

  const submitText = (key: string, optional?: boolean) => {
    const t = text.trim();
    if (!t && !optional) return;
    if (t && guardCrisis(t)) { setText(''); return; }
    setText('');
    if (mode === 'free') {
      addMe(t);
      setVals((p) => ({ ...p, thought: (p.thought as string) || t }));
      setInput(null);
      const id = ++runId.current;
      const turn = freeTurn;
      setFreeTurn(turn + 1);
      play(freeReply(turn), id).then((ok) => {
        if (ok) setInput({ kind: 'text', key: 'free', placeholder: 'Keep going…' });
      });
      return;
    }
    addMe(t || '(skipped)');
    advance({ ...vals, [key]: t });
  };

  const submitChip = (key: string, option: string) => {
    addMe(option);
    advance({ ...vals, [key]: option });
  };

  const submitMood = (key: 'moodBefore' | 'moodAfter', n: number) => {
    addMe(`${MOOD_EMOJI[n]} ${MOOD_LABELS[n]}`);
    advance({ ...vals, [key]: n });
  };

  const submitBelief = (key: 'beliefBefore' | 'beliefAfter') => {
    addMe(`${belief}%`);
    advance({ ...vals, [key]: belief });
  };

  const save = async () => {
    if (!mode) return;
    setSaving(true);
    setError(null);
    try {
      const str = (k: string) => (typeof vals[k] === 'string' ? (vals[k] as string) : '');
      const num = (k: string) => (typeof vals[k] === 'number' ? (vals[k] as number) : null);
      const res = await saveInnerTalk({
        mode,
        transcript: lines.slice(-80),
        thought: str('thought'),
        reframe: str('reframe'),
        nextAction: str('nextAction'),
        moodBefore: num('moodBefore'),
        moodAfter: num('moodAfter'),
        beliefBefore: num('beliefBefore'),
        beliefAfter: num('beliefAfter'),
        pinReframe: pin && !!str('reframe'),
      });
      onSaved(res.item);
    } catch (e) {
      setError(errMsg(e, 'Could not save this conversation'));
    } finally {
      setSaving(false);
    }
  };

  const finishFree = () => {
    runId.current++;
    setInput(null);
    void save();
  };

  const close = () => { runId.current++; onClose(); };

  const renderInput = () => {
    if (!input || crisis) return null;
    switch (input.kind) {
      case 'mood':
        return (
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Button key={n} variant="outlined" onClick={() => submitMood(input.key, n)} sx={{ flexDirection: 'column', minWidth: 64, py: 1 }}>
                <span style={{ fontSize: 24, lineHeight: 1.1 }} aria-hidden>{MOOD_EMOJI[n]}</span>
                <Typography variant="caption">{MOOD_LABELS[n]}</Typography>
              </Button>
            ))}
          </Box>
        );
      case 'chips':
        return (
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            {input.options.map((o) => (
              <Chip key={o} label={o} onClick={() => submitChip(input.key, o)} clickable color="primary" variant="outlined" />
            ))}
          </Box>
        );
      case 'belief':
        return (
          <Box sx={{ px: 1 }}>
            <Typography variant="body2" sx={{ mb: 0.5 }}>I believe it <strong>{belief}%</strong></Typography>
            <Slider
              value={belief}
              onChange={(_e, v) => setBelief(v as number)}
              min={0} max={100} step={5}
              marks={[{ value: 0, label: '0' }, { value: 50, label: '50' }, { value: 100, label: '100' }]}
              aria-label="How much I believe the thought"
            />
            <Button variant="contained" onClick={() => submitBelief(input.key)}>That’s my number</Button>
          </Box>
        );
      case 'continue':
        return null;
      case 'finish':
        return (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            {!!vals.reframe && (
              <FormControlLabel
                control={<Switch checked={pin} onChange={(e) => setPin(e.target.checked)} />}
                label="Pin my reframe to the board as a belief card"
              />
            )}
            {error && <Alert severity="error">{error}</Alert>}
            <Box sx={{ display: 'flex', gap: 1 }}>
              <Button variant="contained" onClick={save} disabled={saving}>{saving ? 'Saving…' : 'Save this conversation'}</Button>
              <Button color="inherit" onClick={close} disabled={saving}>Don’t save</Button>
            </Box>
          </Box>
        );
      case 'text':
        return (
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-end' }}>
            <TextField
              fullWidth multiline maxRows={4} size="small" autoFocus
              placeholder={input.placeholder}
              value={text}
              onChange={(e) => setText(e.target.value.slice(0, 500))}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitText(input.key, input.optional); }
              }}
              slotProps={{ htmlInput: { 'aria-label': 'Your reply' } }}
            />
            <IconButton color="primary" aria-label="Send" onClick={() => submitText(input.key, input.optional)} disabled={!text.trim() && !input.optional}>
              <SendIcon />
            </IconButton>
          </Box>
        );
    }
  };

  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="sm" fullScreen={fullScreen}>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', fontFamily: SERIF }}>
        <Box sx={{ flex: 1 }}>Talk to yourself</Box>
        <IconButton aria-label="Close" onClick={close}><CloseIcon /></IconButton>
      </DialogTitle>

      <DialogContent sx={{ display: 'flex', flexDirection: 'column', minHeight: { md: 520 } }}>
        {!mode ? (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
            <Typography color="text.secondary" variant="body2">
              Pick where you are. You’ll hear two voices — the wiser you, and the critic — and answer in your own words.
            </Typography>
            {MODE_INFO.map((m) => (
              <Button
                key={m.mode} variant="outlined" onClick={() => start(m.mode)}
                sx={{ justifyContent: 'flex-start', textAlign: 'left', flexDirection: 'column', alignItems: 'flex-start', py: 1.25 }}
              >
                <Typography sx={{ fontWeight: 600, fontFamily: SERIF }}>{m.title}</Typography>
                <Typography variant="caption" color="text.secondary">{m.blurb}</Typography>
              </Button>
            ))}
            <Typography variant="caption" color="text.secondary" sx={{ mt: 1 }}>
              These are guided self-reflection prompts based on common CBT-style techniques, written in advance —
              not an AI therapist, and not a substitute for professional support.
            </Typography>
          </Box>
        ) : (
          <>
            <Box sx={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 1.25, py: 1 }} aria-live="polite">
              {lines.map((l, i) => {
                const v = VOICE[l.who];
                const mine = l.who === 'me';
                return (
                  <Box key={i} sx={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: '86%' }}>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', textAlign: mine ? 'right' : 'left', mb: 0.25 }}>
                      {v.name}
                    </Typography>
                    <Box sx={{ bgcolor: v.bg, color: v.fg, border: `1px solid ${v.border}`, borderRadius: 2.5, px: 1.75, py: 1, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                      <Typography variant="body2">{l.text}</Typography>
                    </Box>
                  </Box>
                );
              })}
              {typing && (
                <Box sx={{ alignSelf: 'flex-start' }}>
                  <Typography variant="caption" color="text.secondary">{VOICE[typing].name} is thinking…</Typography>
                </Box>
              )}
              <div ref={endRef} />
            </Box>

            <Box sx={{ pt: 1.5, borderTop: '1px solid', borderColor: 'divider' }}>
              {renderInput()}
              {mode === 'free' && input && !crisis && (
                <Button size="small" color="inherit" onClick={finishFree} sx={{ mt: 1 }}>
                  Wrap up
                </Button>
              )}
              {crisis && <Button onClick={close} sx={{ mt: 1 }}>Close</Button>}
            </Box>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function stepsFree() {
  return [{ who: 'wiser' as const, text: 'I’m listening. Say whatever is on your mind — no filter, nobody’s grading it.' }];
}
