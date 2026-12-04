import { useState } from 'react';
import { Box, Button, TextField, Typography } from '@mui/material';
import { useGoldPrice } from '../hooks/useGoldPrice';
import { calibrateGoldPrice } from '../api/client';
import { PriceTile } from './PriceTile';

export function GoldPriceTile() {
  const { price, error, setPrice } = useGoldPrice();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const n = parseFloat(value);
    if (!Number.isFinite(n) || n <= 0) {
      setMsg('Type the price your broker shows');
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      setPrice(await calibrateGoldPrice(n));
      setOpen(false);
      setValue('');
    } catch (e) {
      setMsg((e as { message?: string })?.message ?? 'Could not update');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box>
      <PriceTile
        label="Live Gold · XAU/USD"
        accent="#9C7A2E"
        price={price?.price}
        updatedAt={price?.updatedAt}
        sentiment={price?.sentiment}
        error={error}
      />
      <Box sx={{ mt: 0.5 }}>
        <Button size="small" onClick={() => setOpen((o) => !o)}>
          Price off? Match my broker
        </Button>
        {open && (
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap', mt: 0.5 }}>
            <TextField
              size="small"
              type="number"
              label="Broker price ($)"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              sx={{ width: 170 }}
            />
            <Button size="small" variant="contained" onClick={save} disabled={busy || !value}>
              Match
            </Button>
            {msg && <Typography variant="caption" color="error">{msg}</Typography>}
          </Box>
        )}
        {!open && !!price?.offset && (
          <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>
            Matched to your broker ({price.offset > 0 ? '+' : ''}${price.offset.toFixed(2)})
          </Typography>
        )}
      </Box>
    </Box>
  );
}
