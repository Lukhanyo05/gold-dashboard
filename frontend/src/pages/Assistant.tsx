import { useEffect, useRef, useState } from 'react';
import { Box, Paper, Typography, TextField, Button, Alert, Chip, Stack, LinearProgress } from '@mui/material';
import { Send as SendIcon, AutoAwesome as AiIcon } from '@mui/icons-material';
import { apiError } from '../api/lifePlan';
import { aiAsk, getAiStatus } from '../api/ai';
import type { AiStatus, ChatTurn } from '../api/ai';

const SUGGESTIONS = [
  'How much did I overspend last month, and on what?',
  'Which debt should I pay off first, and how much interest does it save?',
  'How far am I from the Dainfern deposit?',
  'What should I work on this month to get closer to my next role?',
  'Which saved job is my best chance, and what is missing?',
];

export function Assistant() {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getAiStatus().then(setStatus).catch((e) => setError(apiError(e, 'Could not check the AI set-up')));
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [turns, busy]);

  const ask = async (q: string) => {
    const text = q.trim();
    if (!text || busy) return;
    setError(null);
    setQuestion('');
    const history = turns;
    setTurns([...history, { role: 'user', content: text }]);
    setBusy(true);
    try {
      const { answer } = await aiAsk(text, history);
      setTurns((t) => [...t, { role: 'assistant', content: answer }]);
    } catch (e) {
      setError(apiError(e, 'The assistant could not answer'));
      setTurns(history);
      setQuestion(text);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ maxWidth: 900 }}>
      <Typography variant="h4" gutterBottom>Ask my plan</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        An AI assistant (Claude) that answers from your own budget, bank lines, debts, dream homes, milestones, career plan and saved jobs.
      </Typography>

      {status && !status.configured && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          The AI is not switched on yet. Add an <strong>ANTHROPIC_API_KEY</strong> to the backend service&apos;s environment on Render, then redeploy.
        </Alert>
      )}
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}

      <Paper sx={{ p: { xs: 2, sm: 3 }, mb: 2, minHeight: 240 }}>
        {turns.length === 0 && (
          <>
            <Typography variant="overline" color="text.secondary">Try asking</Typography>
            <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mt: 1 }}>
              {SUGGESTIONS.map((s) => (
                <Chip key={s} label={s} icon={<AiIcon />} onClick={() => ask(s)} disabled={busy || status?.configured === false} sx={{ maxWidth: '100%' }} />
              ))}
            </Stack>
          </>
        )}
        <Stack spacing={2}>
          {turns.map((t, i) => (
            <Box
              key={i}
              sx={{
                alignSelf: t.role === 'user' ? 'flex-end' : 'flex-start',
                maxWidth: '85%',
                bgcolor: t.role === 'user' ? 'primary.main' : 'action.hover',
                color: t.role === 'user' ? 'primary.contrastText' : 'text.primary',
                px: 2,
                py: 1.25,
                borderRadius: 2,
              }}
            >
              <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{t.content}</Typography>
            </Box>
          ))}
        </Stack>
        {busy && <LinearProgress sx={{ mt: 2 }} />}
        <div ref={endRef} />
      </Paper>

      <Stack direction="row" spacing={1}>
        <TextField
          fullWidth
          multiline
          maxRows={4}
          placeholder="Ask about your money, home, career or jobs…"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void ask(question);
            }
          }}
          disabled={status?.configured === false}
        />
        <Button variant="contained" onClick={() => ask(question)} disabled={busy || !question.trim()} sx={{ minWidth: 56 }} aria-label="Send">
          <SendIcon />
        </Button>
      </Stack>
      {turns.length > 0 && (
        <Button size="small" sx={{ mt: 1 }} onClick={() => setTurns([])} disabled={busy}>New conversation</Button>
      )}
      <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 2 }}>
        Your plan figures are sent to Anthropic&apos;s Claude API to answer each question. Answers can be wrong — check the numbers before acting, and treat money answers as information, not financial advice.
      </Typography>
    </Box>
  );
}
