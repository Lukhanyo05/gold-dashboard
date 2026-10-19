import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton,
  Menu, MenuItem, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
  useMediaQuery, useTheme,
} from '@mui/material';
import {
  Edit as PenIcon,
  Remove as LineIcon,
  ArrowRightAlt as ArrowIcon,
  CropSquare as RectIcon,
  RadioButtonUnchecked as EllipseIcon,
  TextFields as TextIcon,
  DeleteOutlined as EraseIcon,
  Undo as UndoIcon,
  Redo as RedoIcon,
  AccountTree as TemplateIcon,
  Close as CloseIcon,
} from '@mui/icons-material';
import type { DiagramShape } from '../../api/client';
import { errMsg } from './visionStyle';

// Canvas space. Shapes are stored in these units, so a sketch looks the same
// at any screen size.
const W = 800;
const H = 520;
// Keep in step with the limits in backend/src/routes/vision.ts.
const MAX_SHAPES = 300;
const MAX_POINTS = 4000;

const INKS = ['#2B2013', '#9C7A2E', '#2E7D32', '#C62828', '#3B6E96', '#6B4FD6', '#8A7F6A'];
const INK_NAMES = ['Ink', 'Gold', 'Green', 'Red', 'Blue', 'Violet', 'Grey'];
const WIDTHS = [3, 5, 8];

type Tool = 'pen' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'text' | 'eraser';

const textSize = (sw: number) => (sw <= 3 ? 18 : sw <= 5 ? 24 : 32);
const textWidth = (text: string, size: number) => text.length * size * 0.56;

const pointCount = (shapes: DiagramShape[]) =>
  shapes.reduce((n, s) => n + (s.t === 'pen' ? s.p.length : 0), 0);

function penPath(p: [number, number][]): string {
  if (p.length === 1) return `M${p[0][0]} ${p[0][1]}l0.01 0`;
  let d = `M${p[0][0]} ${p[0][1]}`;
  // Quadratic curves through midpoints give a smooth line from jittery pointer samples.
  for (let i = 1; i < p.length - 1; i++) {
    const mx = (p[i][0] + p[i + 1][0]) / 2;
    const my = (p[i][1] + p[i + 1][1]) / 2;
    d += `Q${p[i][0]} ${p[i][1]} ${mx} ${my}`;
  }
  const last = p[p.length - 1];
  return `${d}L${last[0]} ${last[1]}`;
}

function ShapeView({ s }: { s: DiagramShape }) {
  switch (s.t) {
    case 'pen':
      return (
        <path
          d={penPath(s.p)}
          fill="none"
          stroke={s.c}
          strokeWidth={s.sw}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    case 'line':
      return <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={s.c} strokeWidth={s.sw} strokeLinecap="round" />;
    case 'arrow': {
      const a = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
      const len = 12 + s.sw * 2;
      const p1 = [s.x2 - len * Math.cos(a - 0.45), s.y2 - len * Math.sin(a - 0.45)];
      const p2 = [s.x2 - len * Math.cos(a + 0.45), s.y2 - len * Math.sin(a + 0.45)];
      return (
        <g>
          <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={s.c} strokeWidth={s.sw} strokeLinecap="round" />
          <polygon points={`${s.x2},${s.y2} ${p1[0]},${p1[1]} ${p2[0]},${p2[1]}`} fill={s.c} />
        </g>
      );
    }
    case 'rect':
      return <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={8} fill="none" stroke={s.c} strokeWidth={s.sw} />;
    case 'ellipse':
      return (
        <ellipse
          cx={s.x + s.w / 2} cy={s.y + s.h / 2} rx={s.w / 2} ry={s.h / 2}
          fill="none" stroke={s.c} strokeWidth={s.sw}
        />
      );
    case 'text':
      return (
        <text
          x={s.x} y={s.y} fill={s.c} fontSize={s.size}
          fontFamily="Inter, system-ui, sans-serif" fontWeight={500}
        >
          {s.text}
        </text>
      );
    default:
      return null;
  }
}

// Invisible, fat targets so thin strokes are easy to hit with a finger when erasing.
function HitArea({ s }: { s: DiagramShape }) {
  const common = { fill: 'none', stroke: 'transparent', strokeWidth: 24, pointerEvents: 'stroke' as const };
  switch (s.t) {
    case 'pen':
      return <path d={penPath(s.p)} {...common} strokeLinecap="round" strokeLinejoin="round" />;
    case 'line':
    case 'arrow':
      return <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} {...common} />;
    case 'rect':
      return <rect x={s.x} y={s.y} width={s.w} height={s.h} rx={8} {...common} />;
    case 'ellipse':
      return <ellipse cx={s.x + s.w / 2} cy={s.y + s.h / 2} rx={s.w / 2} ry={s.h / 2} {...common} />;
    case 'text':
      return (
        <rect
          x={s.x - 4} y={s.y - s.size} width={textWidth(s.text, s.size) + 8} height={s.size * 1.4}
          fill="transparent" pointerEvents="all"
        />
      );
    default:
      return null;
  }
}

function bounds(shapes: DiagramShape[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (x: number, y: number) => {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  };
  for (const s of shapes) {
    switch (s.t) {
      case 'pen': s.p.forEach(([x, y]) => grow(x, y)); break;
      case 'line':
      case 'arrow': grow(s.x1, s.y1); grow(s.x2, s.y2); break;
      case 'rect':
      case 'ellipse': grow(s.x, s.y); grow(s.x + s.w, s.y + s.h); break;
      case 'text': grow(s.x, s.y - s.size); grow(s.x + textWidth(s.text, s.size), s.y + s.size * 0.3); break;
    }
  }
  if (!isFinite(minX)) return { minX: 0, minY: 0, maxX: W, maxY: H };
  return { minX, minY, maxX, maxY };
}

// Read-only rendering used for the cards on the board. The viewBox hugs the
// drawing so a small sketch isn't lost in a big empty canvas.
export function DiagramSvg({ shapes, height = 180 }: { shapes: DiagramShape[]; height?: number }) {
  const b = bounds(shapes);
  const pad = 24;
  const w = Math.max(b.maxX - b.minX + pad * 2, 240);
  const h = Math.max(b.maxY - b.minY + pad * 2, 140);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  return (
    <svg
      viewBox={`${cx - w / 2} ${cy - h / 2} ${w} ${h}`}
      width="100%"
      height={height}
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="Sketch"
    >
      {shapes.map((s, i) => <ShapeView key={i} s={s} />)}
    </svg>
  );
}

// ---- Starter diagrams: psychology-flavoured skeletons to edit, not finished art ----
function box(x: number, y: number, w: number, h: number, label: string, c: string, size = 22): DiagramShape[] {
  return [
    { t: 'rect', c, sw: 3, x, y, w, h },
    {
      t: 'text', c: '#2B2013', sw: 1, size, text: label,
      x: Math.round(x + (w - textWidth(label, size)) / 2),
      y: Math.round(y + h / 2 + size * 0.35),
    },
  ];
}
const arrow = (x1: number, y1: number, x2: number, y2: number, c = '#2B2013'): DiagramShape =>
  ({ t: 'arrow', c, sw: 3, x1, y1, x2, y2 });
const label = (x: number, y: number, text: string, size = 18, c = '#2B2013'): DiagramShape =>
  ({ t: 'text', c, sw: 1, x, y, text, size });

const TEMPLATES: { name: string; build: () => DiagramShape[] }[] = [
  {
    name: 'Habit loop (where I break it)',
    build: () => [
      label(40, 70, 'My loop — and where I break it', 26),
      ...box(40, 190, 150, 80, 'Trigger', '#8A7F6A'),
      ...box(230, 190, 150, 80, 'Feeling', '#8A7F6A'),
      ...box(420, 190, 150, 80, 'Old action', '#C62828'),
      ...box(610, 190, 150, 80, 'Result', '#8A7F6A'),
      arrow(190, 230, 230, 230), arrow(380, 230, 420, 230), arrow(570, 230, 610, 230),
      ...box(420, 340, 150, 80, 'New action', '#2E7D32'),
      arrow(320, 272, 430, 345, '#2E7D32'),
      arrow(570, 380, 660, 276, '#2E7D32'),
      label(40, 470, 'The feeling is the signal. The new action is the choice.', 18, '#6E5F45'),
    ],
  },
  {
    name: 'If … then … plan',
    build: () => [
      label(40, 70, 'If … then …', 26),
      { t: 'rect', c: '#3B6E96', sw: 3, x: 60, y: 160, w: 280, h: 170 },
      label(84, 205, 'IF', 20, '#3B6E96'),
      label(84, 250, 'I feel the urge', 20),
      label(84, 282, 'to win it back', 20),
      arrow(340, 245, 460, 245),
      { t: 'rect', c: '#2E7D32', sw: 3, x: 460, y: 160, w: 280, h: 170 },
      label(484, 205, 'THEN', 20, '#2E7D32'),
      label(484, 250, 'I close the chart and', 20),
      label(484, 282, 'walk away for ten minutes', 20),
    ],
  },
  {
    name: 'Where I am → where I’m going',
    build: () => [
      label(40, 70, 'The gap, and the next step', 26),
      ...box(40, 200, 200, 100, 'Where I am', '#8A7F6A'),
      ...box(560, 200, 200, 100, 'Where I’m going', '#9C7A2E'),
      arrow(240, 250, 560, 250, '#9C7A2E'),
      ...box(310, 340, 180, 80, 'Next step', '#2E7D32'),
      arrow(400, 340, 400, 262, '#2E7D32'),
    ],
  },
];

interface Props {
  open: boolean;
  initialTitle?: string;
  initialShapes?: DiagramShape[];
  onClose: () => void;
  onSave: (title: string, shapes: DiagramShape[]) => Promise<void>;
}

export function DiagramEditor({ open, initialTitle = '', initialShapes = [], onClose, onSave }: Props) {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('md'));

  const [title, setTitle] = useState('');
  const [shapes, setShapes] = useState<DiagramShape[]>([]);
  const [past, setPast] = useState<DiagramShape[][]>([]);
  const [future, setFuture] = useState<DiagramShape[][]>([]);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState(INKS[0]);
  const [sw, setSw] = useState(WIDTHS[1]);
  const [draft, setDraft] = useState<DiagramShape | null>(null);
  const [textDraft, setTextDraft] = useState<{ x: number; y: number; value: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tplAnchor, setTplAnchor] = useState<HTMLElement | null>(null);

  const svgRef = useRef<SVGSVGElement>(null);
  const anchor = useRef<[number, number]>([0, 0]);

  useEffect(() => {
    if (!open) return;
    setTitle(initialTitle);
    setShapes(initialShapes);
    setPast([]);
    setFuture([]);
    setTool('pen');
    setDraft(null);
    setTextDraft(null);
    setError(null);
    setSaving(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const commit = (next: DiagramShape[]) => {
    setPast((p) => [...p.slice(-49), shapes]);
    setFuture([]);
    setShapes(next);
  };

  const undo = () => {
    if (!past.length) return;
    setFuture((f) => [shapes, ...f]);
    setShapes(past[past.length - 1]);
    setPast((p) => p.slice(0, -1));
  };

  const redo = () => {
    if (!future.length) return;
    setPast((p) => [...p, shapes]);
    setShapes(future[0]);
    setFuture((f) => f.slice(1));
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return; // let text fields undo their own text
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const toPoint = (e: ReactPointerEvent): [number, number] => {
    const svg = svgRef.current;
    if (!svg) return [0, 0];
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return [0, 0];
    const p = pt.matrixTransform(ctm.inverse());
    return [Math.round(Math.max(0, Math.min(W, p.x))), Math.round(Math.max(0, Math.min(H, p.y)))];
  };

  const buildTextShape = (d: { x: number; y: number; value: string }): DiagramShape | null => {
    const value = d.value.trim().slice(0, 80);
    if (!value) return null;
    return { t: 'text', c: color, sw: 1, x: d.x, y: d.y, text: value, size: textSize(sw) };
  };

  const commitText = () => {
    if (!textDraft) return;
    const s = buildTextShape(textDraft);
    setTextDraft(null);
    if (s && shapes.length < MAX_SHAPES) commit([...shapes, s]);
  };

  const onDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (tool === 'eraser') return;
    if (textDraft) commitText();
    const [x, y] = toPoint(e);
    if (tool === 'text') {
      setTextDraft({ x, y, value: '' });
      return;
    }
    if (shapes.length >= MAX_SHAPES) {
      setError('This sketch has a lot in it already — save it and start another.');
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    anchor.current = [x, y];
    if (tool === 'pen') setDraft({ t: 'pen', c: color, sw, p: [[x, y]] });
    else if (tool === 'line' || tool === 'arrow') setDraft({ t: tool, c: color, sw, x1: x, y1: y, x2: x, y2: y });
    else setDraft({ t: tool, c: color, sw, x, y, w: 0, h: 0 });
  };

  const onMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!draft) return;
    const [x, y] = toPoint(e);
    if (draft.t === 'pen') {
      const last = draft.p[draft.p.length - 1];
      if (Math.hypot(x - last[0], y - last[1]) < 3) return;
      if (pointCount(shapes) + draft.p.length >= MAX_POINTS) return;
      setDraft({ ...draft, p: [...draft.p, [x, y]] });
    } else if (draft.t === 'line' || draft.t === 'arrow') {
      setDraft({ ...draft, x2: x, y2: y });
    } else if (draft.t === 'rect' || draft.t === 'ellipse') {
      const [ax, ay] = anchor.current;
      setDraft({ ...draft, x: Math.min(ax, x), y: Math.min(ay, y), w: Math.abs(x - ax), h: Math.abs(y - ay) });
    }
  };

  const onUp = () => {
    if (!draft) return;
    let s: DiagramShape | null = draft;
    if (s.t === 'pen' && s.p.length === 1) s = { ...s, p: [s.p[0], s.p[0]] }; // a tap draws a dot
    else if ((s.t === 'line' || s.t === 'arrow') && Math.hypot(s.x2 - s.x1, s.y2 - s.y1) < 6) s = null;
    else if ((s.t === 'rect' || s.t === 'ellipse') && (s.w < 6 || s.h < 6)) s = null;
    setDraft(null);
    if (s) commit([...shapes, s]);
  };

  const erase = (i: number) => commit(shapes.filter((_, idx) => idx !== i));

  const addTemplate = (build: () => DiagramShape[]) => {
    setTplAnchor(null);
    const add = build();
    if (shapes.length + add.length > MAX_SHAPES) {
      setError('Clear some of the sketch first — there isn’t room for the template.');
      return;
    }
    commit([...shapes, ...add]);
  };

  const save = async () => {
    const pending = textDraft ? buildTextShape(textDraft) : null;
    const finalShapes = pending ? [...shapes, pending] : shapes;
    if (finalShapes.length === 0) {
      setError('Draw something first.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(title.trim(), finalShapes);
    } catch (e) {
      setError(errMsg(e, 'Could not save the sketch'));
    } finally {
      setSaving(false);
    }
  };

  const nearlyFull = pointCount(shapes) >= MAX_POINTS - 80 || shapes.length >= MAX_SHAPES - 5;

  return (
    <Dialog open={open} onClose={saving ? undefined : onClose} fullWidth maxWidth="md" fullScreen={fullScreen}>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <TextField
          variant="standard"
          fullWidth
          placeholder="Name this sketch"
          value={title}
          onChange={(e) => setTitle(e.target.value.slice(0, 140))}
          slotProps={{ htmlInput: { 'aria-label': 'Sketch name', style: { fontFamily: '"Fraunces", serif', fontSize: '1.25rem' } } }}
        />
        <IconButton aria-label="Close" onClick={onClose} disabled={saving}><CloseIcon /></IconButton>
      </DialogTitle>

      <DialogContent>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center', mb: 1.5 }}>
          <ToggleButtonGroup
            exclusive
            size="small"
            value={tool}
            onChange={(_e, v: Tool | null) => { if (v) { commitText(); setTool(v); } }}
            aria-label="Drawing tool"
          >
            <ToggleButton value="pen" aria-label="Pen"><Tooltip title="Pen"><PenIcon fontSize="small" /></Tooltip></ToggleButton>
            <ToggleButton value="line" aria-label="Line"><Tooltip title="Line"><LineIcon fontSize="small" /></Tooltip></ToggleButton>
            <ToggleButton value="arrow" aria-label="Arrow"><Tooltip title="Arrow"><ArrowIcon fontSize="small" /></Tooltip></ToggleButton>
            <ToggleButton value="rect" aria-label="Box"><Tooltip title="Box"><RectIcon fontSize="small" /></Tooltip></ToggleButton>
            <ToggleButton value="ellipse" aria-label="Circle"><Tooltip title="Circle"><EllipseIcon fontSize="small" /></Tooltip></ToggleButton>
            <ToggleButton value="text" aria-label="Text"><Tooltip title="Text — tap where it goes"><TextIcon fontSize="small" /></Tooltip></ToggleButton>
            <ToggleButton value="eraser" aria-label="Eraser"><Tooltip title="Eraser — tap a shape to remove it"><EraseIcon fontSize="small" /></Tooltip></ToggleButton>
          </ToggleButtonGroup>

          <Box sx={{ display: 'flex', gap: 0.75 }} role="radiogroup" aria-label="Colour">
            {INKS.map((ink, i) => (
              <Box
                key={ink}
                component="button"
                type="button"
                role="radio"
                aria-checked={color === ink}
                aria-label={INK_NAMES[i]}
                onClick={() => setColor(ink)}
                sx={{
                  width: 24, height: 24, p: 0, borderRadius: '50%', bgcolor: ink, cursor: 'pointer',
                  border: '2px solid #fff',
                  boxShadow: color === ink ? `0 0 0 2px ${ink}` : '0 0 0 1px rgba(43,32,19,0.25)',
                  '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 3 },
                }}
              />
            ))}
          </Box>

          <Box sx={{ display: 'flex', gap: 0.5, alignItems: 'center' }} role="radiogroup" aria-label="Thickness">
            {WIDTHS.map((w) => (
              <Box
                key={w}
                component="button"
                type="button"
                role="radio"
                aria-checked={sw === w}
                aria-label={`Thickness ${w}`}
                onClick={() => setSw(w)}
                sx={{
                  width: 30, height: 30, p: 0, borderRadius: 1, cursor: 'pointer', display: 'grid', placeItems: 'center',
                  bgcolor: sw === w ? 'rgba(156,122,46,0.14)' : 'transparent',
                  border: '1px solid', borderColor: sw === w ? 'primary.main' : 'divider',
                  '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
                }}
              >
                <Box sx={{ width: w + 3, height: w + 3, borderRadius: '50%', bgcolor: color }} />
              </Box>
            ))}
          </Box>

          <Box sx={{ display: 'flex', gap: 0.5, ml: 'auto' }}>
            <Tooltip title="Undo"><span><IconButton aria-label="Undo" onClick={undo} disabled={!past.length}><UndoIcon /></IconButton></span></Tooltip>
            <Tooltip title="Redo"><span><IconButton aria-label="Redo" onClick={redo} disabled={!future.length}><RedoIcon /></IconButton></span></Tooltip>
            <Button size="small" startIcon={<TemplateIcon />} onClick={(e) => setTplAnchor(e.currentTarget)}>Starters</Button>
            <Menu anchorEl={tplAnchor} open={!!tplAnchor} onClose={() => setTplAnchor(null)}>
              {TEMPLATES.map((t) => (
                <MenuItem key={t.name} onClick={() => addTemplate(t.build)}>{t.name}</MenuItem>
              ))}
            </Menu>
          </Box>
        </Box>

        {error && <Alert severity="error" sx={{ mb: 1.5 }} onClose={() => setError(null)}>{error}</Alert>}
        {nearlyFull && !error && (
          <Alert severity="info" sx={{ mb: 1.5 }}>This sketch is nearly full — save it, then start another for the next idea.</Alert>
        )}

        <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 2, overflow: 'hidden', bgcolor: '#FFFDF7' }}>
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            width="100%"
            style={{ display: 'block', touchAction: 'none', cursor: tool === 'eraser' ? 'pointer' : tool === 'text' ? 'text' : 'crosshair', aspectRatio: `${W} / ${H}` }}
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            role="application"
            aria-label="Drawing canvas"
          >
            <defs>
              <pattern id="vision-dots" width="24" height="24" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1.2" fill="#E6D9BC" />
              </pattern>
            </defs>
            <rect width={W} height={H} fill="url(#vision-dots)" />
            {shapes.map((s, i) => (
              <g
                key={i}
                onPointerDown={tool === 'eraser' ? (e) => { e.stopPropagation(); erase(i); } : undefined}
                style={tool === 'eraser' ? { cursor: 'pointer' } : undefined}
              >
                <ShapeView s={s} />
                {tool === 'eraser' && <HitArea s={s} />}
              </g>
            ))}
            {draft && <ShapeView s={draft} />}
            {textDraft && (
              <foreignObject x={textDraft.x} y={textDraft.y - textSize(sw)} width={360} height={textSize(sw) * 2}>
                <input
                  autoFocus
                  value={textDraft.value}
                  maxLength={80}
                  aria-label="Text for the sketch"
                  onChange={(e) => setTextDraft({ ...textDraft, value: e.target.value })}
                  onBlur={commitText}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { e.preventDefault(); commitText(); }
                    else if (e.key === 'Escape') setTextDraft(null);
                  }}
                  style={{
                    width: '100%', font: `500 ${textSize(sw)}px Inter, system-ui, sans-serif`, color,
                    background: 'rgba(255,255,255,0.85)', border: '1px dashed #9C7A2E', borderRadius: 4,
                    padding: '0 4px', outline: 'none',
                  }}
                />
              </foreignObject>
            )}
          </svg>
        </Box>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
          Starters give you a skeleton to change — use the eraser on any text you want to replace.
        </Typography>
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button
          color="inherit"
          onClick={() => { if (shapes.length === 0 || confirm('Clear the whole sketch?')) { commit([]); } }}
          disabled={saving || shapes.length === 0}
          sx={{ mr: 'auto' }}
        >
          Clear
        </Button>
        <Button onClick={onClose} disabled={saving}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={saving}>
          {saving ? 'Saving…' : 'Save sketch'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
