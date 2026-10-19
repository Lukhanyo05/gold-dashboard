import { Box } from '@mui/material';
import type { VisionColor } from '../../api/client';

// Card tints for the vision board — soft washes of the app's warm palette so
// a board of mixed cards still reads as one family on the parchment ground.
export const CARD_COLORS: Record<VisionColor, { bg: string; border: string; label: string }> = {
  paper: { bg: '#FFFFFF', border: '#E6D9BC', label: 'Paper' },
  gold: { bg: '#F8EDCB', border: '#E2CD8F', label: 'Gold' },
  sage: { bg: '#E4ECDD', border: '#C4D3B8', label: 'Sage' },
  clay: { bg: '#F5E0D5', border: '#E3C1AD', label: 'Clay' },
  slate: { bg: '#E1E8F0', border: '#C0CEDD', label: 'Slate' },
  plum: { bg: '#EBE0EC', border: '#D2BFD4', label: 'Plum' },
};

export const COLOR_ORDER: VisionColor[] = ['paper', 'gold', 'sage', 'clay', 'slate', 'plum'];

// Same 1-5 scale the daily journal / calendar uses.
export const MOOD_EMOJI: Record<number, string> = { 1: '😞', 2: '😕', 3: '😐', 4: '🙂', 5: '😄' };
export const MOOD_LABELS: Record<number, string> = {
  1: 'Terrible', 2: 'Rough', 3: 'Neutral', 4: 'Good', 5: 'Great',
};

export const SERIF = '"Fraunces", serif';

export function errMsg(e: unknown, fallback: string): string {
  const err = e as { response?: { data?: { error?: string } }; message?: string };
  return err?.response?.data?.error ?? err?.message ?? fallback;
}

export function ColorDots({
  value,
  onChange,
}: {
  value: VisionColor;
  onChange: (c: VisionColor) => void;
}) {
  return (
    <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }} role="radiogroup" aria-label="Card colour">
      {COLOR_ORDER.map((c) => (
        <Box
          key={c}
          component="button"
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={CARD_COLORS[c].label}
          onClick={() => onChange(c)}
          sx={{
            width: 30,
            height: 30,
            p: 0,
            borderRadius: '50%',
            bgcolor: CARD_COLORS[c].bg,
            border: '2px solid',
            borderColor: value === c ? 'primary.main' : CARD_COLORS[c].border,
            boxShadow: value === c ? '0 0 0 2px rgba(156,122,46,0.25)' : 'none',
            cursor: 'pointer',
            transition: 'transform 120ms ease',
            '&:hover': { transform: 'scale(1.12)' },
            '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
          }}
        />
      ))}
    </Box>
  );
}
