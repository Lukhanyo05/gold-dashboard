import { useCallback, useEffect, useState } from 'react';
import {
  Box, Paper, Typography, Button, Grid, TextField, Alert, LinearProgress, Stack, Divider,
  Dialog, DialogTitle, DialogContent, DialogActions, IconButton, Link, Tooltip,
} from '@mui/material';
import { Edit as EditIcon, Delete as DeleteIcon, Add as AddIcon, OpenInNew as OpenIcon } from '@mui/icons-material';
import {
  apiError, rand, getHomes, createHome, updateHome, deleteHome, seedHomes,
} from '../api/lifePlan';
import type { DreamHome as Home, DreamHomeInput } from '../api/lifePlan';

interface Form {
  _id?: string;
  name: string;
  location: string;
  price: string;
  depositPct: string;
  interestRate: string;
  termYears: string;
  levies: string;
  feesPct: string;
  savedSoFar: string;
  targetDate: string;
  link: string;
  notes: string;
}

const blank: Form = {
  name: '', location: '', price: '', depositPct: '10', interestRate: '10.75', termYears: '20',
  levies: '0', feesPct: '1.5', savedSoFar: '0', targetDate: '', link: '', notes: '',
};

function toForm(h: Home): Form {
  return {
    _id: h._id,
    name: h.name,
    location: h.location ?? '',
    price: String(h.price),
    depositPct: String(h.depositPct),
    interestRate: String(h.interestRate),
    termYears: String(h.termYears),
    levies: String(h.levies),
    feesPct: String(h.feesPct),
    savedSoFar: String(h.savedSoFar),
    targetDate: h.targetDate ? h.targetDate.slice(0, 10) : '',
    link: h.link ?? '',
    notes: h.notes ?? '',
  };
}

function Row({ label, value, strong, hint }: { label: string; value: string; strong?: boolean; hint?: string }) {
  return (
    <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, py: 0.5 }}>
      <Typography variant="body2" color="text.secondary">
        {hint ? <Tooltip title={hint}><span style={{ borderBottom: '1px dotted' }}>{label}</span></Tooltip> : label}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: strong ? 700 : 500, whiteSpace: 'nowrap' }}>{value}</Typography>
    </Box>
  );
}

export function DreamHome() {
  const [homes, setHomes] = useState<Home[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Form | null>(null);

  const load = useCallback(async () => {
    try {
      setHomes(await getHomes());
    } catch (e) {
      setError(apiError(e, 'Failed to load homes'));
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
    const data: DreamHomeInput = {
      name: form.name,
      location: form.location,
      price: Number(form.price) || 0,
      depositPct: Number(form.depositPct) || 0,
      interestRate: Number(form.interestRate) || 0,
      termYears: Number(form.termYears) || 20,
      levies: Number(form.levies) || 0,
      feesPct: Number(form.feesPct) || 0,
      savedSoFar: Number(form.savedSoFar) || 0,
      targetDate: form.targetDate || null,
      link: form.link,
      notes: form.notes,
    };
    await run(() => (form._id ? updateHome(form._id, data) : createHome(data)));
    setForm(null);
  };

  const field = (key: keyof Form, label: string, type = 'text', helper?: string) =>
    form && (
      <TextField
        label={label}
        type={type}
        value={form[key] ?? ''}
        helperText={helper}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        slotProps={type === 'date' ? { inputLabel: { shrink: true } } : undefined}
        fullWidth
      />
    );

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2, flexWrap: 'wrap' }}>
        <Box>
          <Typography variant="h4" gutterBottom>Dream Home</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            What each home really costs: cash up front, the monthly bond, and the income a bank will want to see.
          </Typography>
        </Box>
        <Button variant="outlined" startIcon={<AddIcon />} onClick={() => setForm({ ...blank })}>Add home</Button>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}
      {loading && <LinearProgress sx={{ mb: 2 }} />}

      {!loading && homes.length === 0 && (
        <Alert
          severity="info"
          sx={{ mb: 2 }}
          action={<Button color="inherit" size="small" onClick={() => run(seedHomes)}>Load my homes</Button>}
        >
          No homes yet. Load your first-home step, Dainfern Golf Estate (R6m) and Kyalami Estates (R5m) to compare them.
        </Alert>
      )}

      <Grid container spacing={2}>
        {homes.map((h) => {
          const f = h.figures;
          return (
            <Grid key={h._id} size={{ xs: 12, md: 6, lg: 4 }}>
              <Paper sx={{ p: 3, height: '100%', display: 'flex', flexDirection: 'column' }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 1 }}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="h6">{h.name}</Typography>
                    {h.location && <Typography variant="body2" color="text.secondary">{h.location}</Typography>}
                  </Box>
                  <Box sx={{ whiteSpace: 'nowrap' }}>
                    {h.link && (
                      <IconButton size="small" aria-label="Open listing" component={Link} href={h.link} target="_blank" rel="noopener noreferrer">
                        <OpenIcon fontSize="small" />
                      </IconButton>
                    )}
                    <IconButton size="small" aria-label="Edit" onClick={() => setForm(toForm(h))}><EditIcon fontSize="small" /></IconButton>
                    <IconButton size="small" aria-label="Delete" onClick={() => {
                      if (window.confirm(`Delete "${h.name}"?`)) run(() => deleteHome(h._id));
                    }}>
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Box>
                </Box>

                <Typography variant="h4" color="primary.main" sx={{ my: 1.5 }}>{rand(h.price)}</Typography>

                <Typography variant="overline" color="text.secondary">Cash up front</Typography>
                <Row label={`Deposit (${h.depositPct}%)`} value={rand(f.deposit)} />
                <Row label="Transfer duty" value={rand(f.transferDuty)} hint="SARS table from 1 April 2025. R0 at or under R1,210,000." />
                <Row label={`Legal & bond fees (~${h.feesPct}%)`} value={rand(f.fees)} hint="Rough estimate — ask a conveyancer for a quote." />
                <Row label="Total cash needed" value={rand(f.cashNeeded)} strong />

                <Divider sx={{ my: 1.5 }} />
                <Typography variant="overline" color="text.secondary">Every month</Typography>
                <Row label={`Bond (${h.interestRate}%, ${h.termYears} yrs)`} value={rand(f.monthlyBond)} />
                <Row label="Levies" value={h.levies ? rand(h.levies) : 'Not set'} />
                <Row label="Housing cost" value={rand(f.monthlyHousingCost)} strong />
                <Row
                  label="Gross income needed"
                  value={`${rand(f.grossIncomeNeeded)} / month`}
                  strong
                  hint="Banks generally cap the bond repayment at about 30% of gross income."
                />

                <Divider sx={{ my: 1.5 }} />
                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                  <Typography variant="overline" color="text.secondary">Saved toward the cash</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>{f.savedPct}%</Typography>
                </Box>
                <LinearProgress variant="determinate" value={f.savedPct} sx={{ height: 8, borderRadius: 4, my: 1 }} />
                <Typography variant="body2" color="text.secondary">
                  {rand(h.savedSoFar)} saved · {rand(f.stillToSave)} to go
                  {h.targetDate ? ` · target ${new Date(h.targetDate).toLocaleDateString('en-ZA', { month: 'short', year: 'numeric' })}` : ''}
                </Typography>

                {h.notes && (
                  <Typography variant="body2" sx={{ mt: 2 }} color="text.secondary">{h.notes}</Typography>
                )}
              </Paper>
            </Grid>
          );
        })}
      </Grid>

      {homes.length > 0 && (
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 2 }}>
          Estimates only, at the rate shown (prime was 10.75% in November 2026). A bond originator gives exact figures once you have payslips or two years of company financials.
        </Typography>
      )}

      <Dialog open={!!form} onClose={() => setForm(null)} fullWidth maxWidth="sm">
        <DialogTitle>{form?._id ? 'Edit home' : 'Add home'}</DialogTitle>
        {form && (
          <DialogContent>
            <Stack spacing={2} sx={{ mt: 1 }}>
              {field('name', 'Name (e.g. Kyalami Estates)')}
              {field('location', 'Location')}
              {field('price', 'Price (R)', 'number')}
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                {field('depositPct', 'Deposit %', 'number')}
                {field('interestRate', 'Interest rate %', 'number')}
                {field('termYears', 'Term (years)', 'number')}
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                {field('levies', 'Levies per month (R)', 'number')}
                {field('feesPct', 'Legal & bond fees %', 'number')}
              </Stack>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                {field('savedSoFar', 'Saved so far (R)', 'number')}
                {field('targetDate', 'Target date', 'date')}
              </Stack>
              {field('link', 'Listing link')}
              {form && (
                <TextField label="Notes" multiline minRows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} fullWidth />
              )}
            </Stack>
          </DialogContent>
        )}
        <DialogActions>
          <Button onClick={() => setForm(null)}>Cancel</Button>
          <Button variant="contained" onClick={save} disabled={!form?.name.trim() || !(Number(form?.price) > 0)}>Save</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
