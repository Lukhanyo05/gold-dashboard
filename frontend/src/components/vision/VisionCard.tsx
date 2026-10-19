import { useState } from 'react';
import { Box, Checkbox, IconButton, Menu, MenuItem, Tooltip, Typography, LinearProgress } from '@mui/material';
import {
  MoreVert as MoreIcon,
  PushPin as PinIcon,
  PushPinOutlined as PinOutIcon,
  FormatQuote as QuoteIcon,
  Lightbulb as IdeaIcon,
  Favorite as BeliefIcon,
  Draw as SketchIcon,
} from '@mui/icons-material';
import type { VisionItem } from '../../api/client';
import { CARD_COLORS, SERIF } from './visionStyle';
import { DiagramSvg } from './DiagramEditor';

const TYPE_ICON = {
  quote: <QuoteIcon fontSize="small" />,
  idea: <IdeaIcon fontSize="small" />,
  belief: <BeliefIcon fontSize="small" />,
  diagram: <SketchIcon fontSize="small" />,
};

interface Props {
  item: VisionItem;
  onEdit: (item: VisionItem) => void;
  onDelete: (item: VisionItem) => void;
  onTogglePin: (item: VisionItem) => void;
  onToggleStep: (item: VisionItem, index: number) => void;
}

export function VisionCard({ item, onEdit, onDelete, onTogglePin, onToggleStep }: Props) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const col = CARD_COLORS[item.color] ?? CARD_COLORS.paper;
  const done = item.steps.filter((s) => s.done).length;

  return (
    <Box
      sx={{
        bgcolor: col.bg, border: '1px solid', borderColor: col.border, borderRadius: 3, p: 2,
        breakInside: 'avoid', mb: 2, position: 'relative',
        boxShadow: '0 1px 2px rgba(43,32,19,0.06)',
        transition: 'box-shadow 160ms ease, transform 160ms ease',
        '&:hover': { boxShadow: '0 6px 18px rgba(43,32,19,0.12)', transform: 'translateY(-1px)' },
      }}
    >
      <Box sx={{ display: 'flex', alignItems: 'center', color: 'text.secondary', mb: 0.5 }}>
        {TYPE_ICON[item.type]}
        <Typography variant="caption" sx={{ ml: 0.75, textTransform: 'capitalize', flex: 1 }}>{item.type}</Typography>
        <Tooltip title={item.pinned ? 'Unpin' : 'Pin to top'}>
          <IconButton size="small" aria-label={item.pinned ? 'Unpin' : 'Pin to top'} onClick={() => onTogglePin(item)}>
            {item.pinned ? <PinIcon fontSize="small" color="primary" /> : <PinOutIcon fontSize="small" />}
          </IconButton>
        </Tooltip>
        <IconButton size="small" aria-label="Card options" onClick={(e) => setAnchor(e.currentTarget)}>
          <MoreIcon fontSize="small" />
        </IconButton>
        <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
          <MenuItem onClick={() => { setAnchor(null); onEdit(item); }}>Edit</MenuItem>
          <MenuItem onClick={() => { setAnchor(null); onDelete(item); }} sx={{ color: 'error.main' }}>Delete</MenuItem>
        </Menu>
      </Box>

      {item.type === 'quote' && (
        <>
          <Typography sx={{ fontFamily: SERIF, fontSize: '1.2rem', lineHeight: 1.4, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            “{item.text}”
          </Typography>
          {item.source && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>— {item.source}</Typography>}
        </>
      )}

      {item.type === 'belief' && (
        <>
          <Typography sx={{ fontFamily: SERIF, fontSize: '1.15rem', lineHeight: 1.4, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {item.text}
          </Typography>
          {item.reframeOf && (
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
              Replacing: “{item.reframeOf}”
            </Typography>
          )}
        </>
      )}

      {item.type === 'diagram' && (
        <Box onClick={() => onEdit(item)} sx={{ cursor: 'pointer' }}>
          <Typography sx={{ fontFamily: SERIF, fontWeight: 600, mb: 0.5 }}>{item.title}</Typography>
          <Box sx={{ bgcolor: 'rgba(255,255,255,0.6)', borderRadius: 2 }}>
            <DiagramSvg shapes={item.shapes} />
          </Box>
        </Box>
      )}

      {item.type === 'idea' && (
        <>
          <Typography sx={{ fontFamily: SERIF, fontWeight: 600, fontSize: '1.1rem', overflowWrap: 'anywhere' }}>{item.title}</Typography>
          {item.text && (
            <Typography variant="body2" sx={{ mt: 0.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{item.text}</Typography>
          )}
          {item.obstacle && (
            <Typography variant="body2" sx={{ mt: 1, overflowWrap: 'anywhere' }}>
              <strong>Obstacle:</strong> {item.obstacle}
            </Typography>
          )}
          {item.plan && (
            <Typography variant="body2" sx={{ mt: 0.5, overflowWrap: 'anywhere' }}>
              <strong>If–then:</strong> {item.plan}
            </Typography>
          )}
          {item.steps.length > 0 && (
            <Box sx={{ mt: 1 }}>
              <LinearProgress variant="determinate" value={(done / item.steps.length) * 100} sx={{ height: 6, borderRadius: 3, mb: 0.5 }} />
              <Typography variant="caption" color="text.secondary">{done}/{item.steps.length} steps</Typography>
              {item.steps.map((s, i) => (
                <Box key={i} sx={{ display: 'flex', alignItems: 'center' }}>
                  <Checkbox size="small" checked={s.done} onChange={() => onToggleStep(item, i)} slotProps={{ input: { 'aria-label': s.text } }} />
                  <Typography variant="body2" sx={{ textDecoration: s.done ? 'line-through' : 'none', color: s.done ? 'text.secondary' : 'text.primary', overflowWrap: 'anywhere' }}>
                    {s.text}
                  </Typography>
                </Box>
              ))}
            </Box>
          )}
        </>
      )}
    </Box>
  );
}
