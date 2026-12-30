import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Circle,
  Cpu,
  Download,
  Eraser,
  Gauge,
  ImagePlus,
  Minus,
  MousePointer2,
  PenTool,
  Radio,
  RectangleHorizontal,
  SlidersHorizontal,
  Square,
  ToggleLeft,
  Trash2,
  Type,
  Undo2,
  X,
  Zap,
} from 'lucide-react';
import { getEsp32Chip, getEsp32Profile, type Esp32BoardConfig, type Esp32DisplayProfile } from '../engine/esp32s3';
import {
  NAPKIN_PRESETS,
  cloneNapkinDoc,
  compileNapkinToReality,
  defaultPartForStampKind,
  defaultStampSize,
  listAllBindingOptions,
  type NapkinCompiledReality,
  type NapkinPoint,
  type NapkinSketchDoc,
  type NapkinStamp,
  type NapkinStampKind,
  type NapkinTool,
} from '../engine/napkin_sketch';

interface NapkinSketchPanelProps {
  doc: NapkinSketchDoc;
  config: Esp32BoardConfig;
  theme: 'light' | 'dark';
  onChangeDoc: (next: NapkinSketchDoc) => void;
  onChangeProfile: (profile: Esp32DisplayProfile) => void;
  onCommitToIde: (compiled: NapkinCompiledReality, targetTab: 'wysiwyg' | 'trace' | 'handlers' | 'package') => void;
  onDownloadFlashZip: () => void;
}

const SHEET_W = 640;
const SHEET_H = 400;

const TOOL_ITEMS: ReadonlyArray<{
  id: NapkinTool;
  label: string;
  icon: typeof PenTool;
  group: 'draw' | 'ui' | 'hw';
}> = [
  { id: 'select', label: 'Move', icon: MousePointer2, group: 'draw' },
  { id: 'pen', label: 'Pen', icon: PenTool, group: 'draw' },
  { id: 'wire', label: 'Wire', icon: ArrowRight, group: 'draw' },
  { id: 'erase', label: 'Erase', icon: Eraser, group: 'draw' },
  { id: 'lcd', label: 'LCD', icon: RectangleHorizontal, group: 'ui' },
  { id: 'button', label: 'Btn', icon: Square, group: 'ui' },
  { id: 'slider', label: 'Slider', icon: SlidersHorizontal, group: 'ui' },
  { id: 'dial', label: 'Dial', icon: Circle, group: 'ui' },
  { id: 'bar', label: 'Bar', icon: Minus, group: 'ui' },
  { id: 'toggle', label: 'Toggle', icon: ToggleLeft, group: 'ui' },
  { id: 'label', label: 'Text', icon: Type, group: 'ui' },
  { id: 'sensor', label: 'Sensor', icon: Activity, group: 'hw' },
  { id: 'actuator', label: 'Actuator', icon: Zap, group: 'hw' },
  { id: 'net', label: 'Radio', icon: Radio, group: 'hw' },
];

const STAMP_DEFAULT_LABELS: Record<NapkinStampKind, string> = {
  lcd: 'Readout',
  button: 'Run',
  slider: 'Level',
  dial: 'Setpoint',
  bar: 'Meter',
  toggle: 'Guard',
  label: 'Title',
  sensor: 'NTC Temp',
  actuator: 'Servo Vent',
  net: 'Wi-Fi',
};

function isStampKind(tool: NapkinTool): tool is NapkinStampKind {
  return tool !== 'pen' && tool !== 'wire' && tool !== 'select' && tool !== 'erase';
}

function makeShortId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

export function NapkinSketchPanel({
  doc,
  config,
  theme,
  onChangeDoc,
  onChangeProfile,
  onCommitToIde,
  onDownloadFlashZip,
}: NapkinSketchPanelProps) {
  const [tool, setTool] = useState<NapkinTool>('pen');
  const [snapGrid, setSnapGrid] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedKind, setSelectedKind] = useState<'stamp' | 'stroke' | null>(null);
  const [undoStack, setUndoStack] = useState<NapkinSketchDoc[]>([]);
  const [draftPoints, setDraftPoints] = useState<NapkinPoint[] | null>(null);
  const [draftWire, setDraftWire] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const dragRef = useRef<{ id: string; ox: number; oy: number; baseDoc: NapkinSketchDoc } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const chip = getEsp32Chip(config.chip);
  const meta = getEsp32Profile(config.profile);
  const bindingOptions = useMemo(() => listAllBindingOptions(), []);

  const compiled = useMemo(() => compileNapkinToReality(doc, config), [doc, config]);

  const pushUndo = useCallback(
    (snapshot: NapkinSketchDoc) => {
      setUndoStack((prev) => [...prev.slice(-19), cloneNapkinDoc(snapshot)]);
    },
    []
  );

  const handleUndo = () => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      onChangeDoc(last);
      return prev.slice(0, -1);
    });
  };

  const toNorm = useCallback(
    (clientX: number, clientY: number): NapkinPoint => {
      const svg = svgRef.current;
      if (!svg) return { x: 0.5, y: 0.5 };
      const rect = svg.getBoundingClientRect();
      let nx = (clientX - rect.left) / Math.max(1, rect.width);
      let ny = (clientY - rect.top) / Math.max(1, rect.height);
      nx = Math.max(0.01, Math.min(0.99, nx));
      ny = Math.max(0.01, Math.min(0.99, ny));
      if (snapGrid && tool !== 'pen') {
        nx = Math.round(nx * 50) / 50;
        ny = Math.round(ny * 50) / 50;
      }
      return { x: nx, y: ny };
    },
    [snapGrid, tool]
  );

  const handlePointerDownCanvas = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const pt = toNorm(e.clientX, e.clientY);

    if (tool === 'pen') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDraftPoints([pt]);
      return;
    }

    if (tool === 'wire') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDraftWire({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
      return;
    }

    if (isStampKind(tool)) {
      pushUndo(doc);
      const sz = defaultStampSize(tool);
      const x = Math.max(0.02, Math.min(0.98 - sz.w, pt.x - sz.w / 2));
      const y = Math.max(0.02, Math.min(0.98 - sz.h, pt.y - sz.h / 2));
      const nextStamp: NapkinStamp = {
        id: makeShortId(tool),
        kind: tool,
        x,
        y,
        w: sz.w,
        h: sz.h,
        label: STAMP_DEFAULT_LABELS[tool],
        partId: defaultPartForStampKind(tool),
      };
      onChangeDoc({ ...doc, stamps: [...doc.stamps, nextStamp] });
      setSelectedId(nextStamp.id);
      setSelectedKind('stamp');
      return;
    }

    if (tool === 'select') {
      setSelectedId(null);
      setSelectedKind(null);
    }
  };

  const handlePointerMoveCanvas = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = toNorm(e.clientX, e.clientY);
    if (draftPoints) {
      const last = draftPoints[draftPoints.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 0.008) {
        setDraftPoints((prev) => (prev ? [...prev, pt] : [pt]));
      }
      return;
    }
    if (draftWire) {
      setDraftWire((prev) => (prev ? { ...prev, x2: pt.x, y2: pt.y } : null));
      return;
    }
    if (dragRef.current) {
      const { id, ox, oy, baseDoc } = dragRef.current;
      const target = baseDoc.stamps.find((s) => s.id === id);
      if (!target) return;
      const nx = Math.max(0.01, Math.min(0.99 - target.w, pt.x - ox));
      const ny = Math.max(0.01, Math.min(0.99 - target.h, pt.y - oy));
      onChangeDoc({
        ...baseDoc,
        stamps: baseDoc.stamps.map((s) => (s.id === id ? { ...s, x: nx, y: ny } : s)),
      });
    }
  };

  const handlePointerUpCanvas = () => {
    if (draftPoints && draftPoints.length >= 2) {
      pushUndo(doc);
      const id = makeShortId('stk');
      onChangeDoc({ ...doc, strokes: [...doc.strokes, { id, points: draftPoints }] });
      setSelectedId(id);
      setSelectedKind('stroke');
    }
    setDraftPoints(null);

    if (draftWire && Math.hypot(draftWire.x2 - draftWire.x1, draftWire.y2 - draftWire.y1) >= 0.04) {
      pushUndo(doc);
      onChangeDoc({
        ...doc,
        wires: [...doc.wires, { id: makeShortId('wr'), ...draftWire }],
      });
    }
    setDraftWire(null);

    dragRef.current = null;
  };

  const handleStampPointerDown = (e: React.PointerEvent, stamp: NapkinStamp) => {
    e.stopPropagation();
    if (tool === 'erase') {
      pushUndo(doc);
      onChangeDoc({ ...doc, stamps: doc.stamps.filter((s) => s.id !== stamp.id) });
      if (selectedId === stamp.id) {
        setSelectedId(null);
        setSelectedKind(null);
      }
      return;
    }
    if (tool === 'wire') {
      const pt = toNorm(e.clientX, e.clientY);
      svgRef.current?.setPointerCapture(e.pointerId);
      setDraftWire({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
      return;
    }
    setSelectedId(stamp.id);
    setSelectedKind('stamp');
    if (tool === 'select') {
      const pt = toNorm(e.clientX, e.clientY);
      pushUndo(doc);
      dragRef.current = {
        id: stamp.id,
        ox: pt.x - stamp.x,
        oy: pt.y - stamp.y,
        baseDoc: cloneNapkinDoc(doc),
      };
      svgRef.current?.setPointerCapture(e.pointerId);
    }
  };

  const handleStrokeClick = (e: React.MouseEvent, strokeId: string) => {
    e.stopPropagation();
    if (tool === 'erase') {
      pushUndo(doc);
      onChangeDoc({ ...doc, strokes: doc.strokes.filter((s) => s.id !== strokeId) });
      if (selectedId === strokeId) {
        setSelectedId(null);
        setSelectedKind(null);
      }
      return;
    }
    setSelectedId(strokeId);
    setSelectedKind('stroke');
  };

  const handleWireClick = (e: React.MouseEvent, wireId: string) => {
    e.stopPropagation();
    if (tool === 'erase') {
      pushUndo(doc);
      onChangeDoc({ ...doc, wires: doc.wires.filter((w) => w.id !== wireId) });
    }
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChangeDoc({ ...doc, backdropDataUrl: reader.result, backdropOpacity: 0.45 });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const selectedStamp = selectedKind === 'stamp' ? doc.stamps.find((s) => s.id === selectedId) ?? null : null;
  const selectedStroke = selectedKind === 'stroke' ? doc.strokes.find((s) => s.id === selectedId) ?? null : null;
  const selectedRec = selectedStroke
    ? compiled.recognizedStrokes.find((r) => r.strokeId === selectedStroke.id) ?? null
    : null;

  const isDark = theme === 'dark';
  const paperBg = isDark ? '#0D1524' : '#FFFDF7';
  const gridColor = isDark ? '#1E293B' : '#E8E2D2';
  const inkColor = isDark ? '#E2E8F0' : '#1E293B';
  const bezelColor = isDark ? '#38BDF8' : '#0284C7';
  const screenW = meta.hasScreen ? meta.width : 240;
  const screenH = meta.hasScreen ? meta.height : 240;
  const isRound = meta.shape === 'round';

  return (
    <div className="grid min-w-0 gap-2 xl:grid-cols-[minmax(0,1fr)_348px]">
      {/* Left / Center: Napkin Sketch Drafting Studio */}
      <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
        {/* Top Preset & Title Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <label htmlFor="napkin-title" className="sr-only">
              Napkin project title
            </label>
            <input
              id="napkin-title"
              type="text"
              value={doc.title}
              onChange={(e) => onChangeDoc({ ...doc, title: e.target.value })}
              className="w-44 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-display text-xs font-semibold text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
              placeholder="Sketch title…"
            />
            <span className="hidden h-4 w-px bg-slate-200 sm:inline-block dark:bg-slate-700" />
            <div className="flex flex-wrap items-center gap-1">
              {NAPKIN_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    pushUndo(doc);
                    onChangeDoc(cloneNapkinDoc(p.doc));
                    if (p.recommendedProfile !== config.profile) {
                      onChangeProfile(p.recommendedProfile);
                    }
                    setSelectedId(null);
                    setSelectedKind(null);
                  }}
                  title={p.tagline}
                  className={`whitespace-nowrap rounded border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    doc.title === p.doc.title
                      ? 'border-sky-500 bg-sky-50 text-sky-800 dark:border-sky-400/60 dark:bg-sky-500/15 dark:text-sky-200'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handlePhotoUpload}
            />
            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              title="Upload a photo of a hand-drawn napkin sketch to trace over offline"
              className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ImagePlus className="h-3 w-3" />
              <span className="hidden sm:inline">Trace Photo</span>
            </button>
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              aria-label="Undo last napkin action"
              className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300"
            >
              <Undo2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                pushUndo(doc);
                onChangeDoc({ title: doc.title, strokes: [], stamps: [], wires: [] });
                setSelectedId(null);
                setSelectedKind(null);
              }}
              aria-label="Clear napkin"
              className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-rose-500/15"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Drafting Tool Palette */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/70 px-3 py-1.5 dark:border-slate-800 dark:bg-[#0B0F17]">
          <div className="flex flex-wrap items-center gap-1">
            {TOOL_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = tool === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTool(item.id)}
                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? item.group === 'hw'
                        ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                        : 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1 whitespace-nowrap font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
              <input
                type="checkbox"
                checked={snapGrid}
                onChange={(e) => setSnapGrid(e.target.checked)}
                className="rounded border-slate-300 accent-sky-600"
              />
              <span>Snap</span>
            </label>
            {doc.backdropDataUrl && (
              <div className="flex items-center gap-1.5">
                <input
                  type="range"
                  min={0.1}
                  max={0.9}
                  step={0.05}
                  value={doc.backdropOpacity ?? 0.45}
                  onChange={(e) =>
                    onChangeDoc({ ...doc, backdropOpacity: Number.parseFloat(e.target.value) })
                  }
                  className="w-16 accent-sky-600"
                  aria-label="Trace photo opacity"
                />
                <button
                  type="button"
                  onClick={() => onChangeDoc({ ...doc, backdropDataUrl: undefined })}
                  aria-label="Remove trace photo"
                  className="rounded p-0.5 text-slate-400 hover:text-rose-500"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Interactive SVG Napkin Sheet */}
        <div className="relative flex flex-1 flex-col items-center justify-center bg-slate-100/70 p-3 dark:bg-[#080C14]">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${SHEET_W} ${SHEET_H}`}
            className="w-full max-w-[780px] touch-none select-none rounded-md border border-slate-300 shadow-xs dark:border-slate-700"
            style={{
              backgroundColor: paperBg,
              cursor:
                tool === 'pen' || tool === 'wire'
                  ? 'crosshair'
                  : tool === 'erase'
                    ? 'not-allowed'
                    : tool === 'select'
                      ? 'default'
                      : 'copy',
            }}
            onPointerDown={handlePointerDownCanvas}
            onPointerMove={handlePointerMoveCanvas}
            onPointerUp={handlePointerUpCanvas}
            onPointerCancel={handlePointerUpCanvas}
            role="img"
            aria-label="Napkin sketch drafting canvas"
          >
            <defs>
              <pattern id="draftGrid" width="24" height="24" patternUnits="userSpaceOnUse">
                <path d="M 24 0 L 0 0 0 24" fill="none" stroke={gridColor} strokeWidth="1" />
              </pattern>
              <marker id="napkinWireArrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
                <path d="M 0 0 L 8 4 L 0 8 z" fill={bezelColor} />
              </marker>
            </defs>

            <rect width={SHEET_W} height={SHEET_H} fill="url(#draftGrid)" />

            {/* Optional uploaded napkin photo for tracing */}
            {doc.backdropDataUrl && (
              <image
                href={doc.backdropDataUrl}
                width={SHEET_W}
                height={SHEET_H}
                preserveAspectRatio="xMidYMid slice"
                opacity={doc.backdropOpacity ?? 0.45}
              />
            )}

            {/* Round display safe-bezel guide */}
            {isRound && (
              <circle
                cx={SHEET_W / 2}
                cy={SHEET_H / 2}
                r={Math.min(SHEET_W, SHEET_H) * 0.46}
                fill="none"
                stroke={bezelColor}
                strokeWidth="1.5"
                strokeDasharray="6 4"
                opacity={0.55}
              />
            )}

            {/* Corner napkin watermark */}
            <text
              x={14}
              y={20}
              fontFamily="JetBrains Mono, monospace"
              fontSize="10"
              fill={isDark ? '#64748B' : '#94A3B8'}
            >
              NAPKIN → {chip.short} · {meta.short} ({meta.hasScreen ? `${meta.width}×${meta.height}${isRound ? 'Ø' : ''}` : 'headless'})
            </text>

            {/* Empty hint */}
            {doc.stamps.length === 0 && doc.strokes.length === 0 && !draftPoints && (
              <text
                x={SHEET_W / 2}
                y={SHEET_H / 2}
                textAnchor="middle"
                fontFamily="DM Sans, sans-serif"
                fontSize="14"
                fill={isDark ? '#475569' : '#94A3B8'}
              >
                Draw boxes, circles, sliders, or zigzags — or pick a stamp tool above
              </text>
            )}

            {/* Freehand strokes */}
            {doc.strokes.map((st) => {
              if (st.points.length < 2) return null;
              const d = st.points
                .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${(p.x * SHEET_W).toFixed(1)},${(p.y * SHEET_H).toFixed(1)}`)
                .join(' ');
              const rec = compiled.recognizedStrokes.find((r) => r.strokeId === st.id);
              const isSelected = selectedId === st.id && selectedKind === 'stroke';
              return (
                <g key={st.id} onClick={(e) => handleStrokeClick(e, st.id)} className="cursor-pointer">
                  <path
                    d={d}
                    fill="none"
                    stroke="transparent"
                    strokeWidth="12"
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke={isSelected ? '#0284C7' : inkColor}
                    strokeWidth={isSelected ? 3.2 : 2.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {rec && rec.kind !== 'wire_arrow' && (
                    <g opacity={0.85}>
                      <rect
                        x={rec.x * SHEET_W}
                        y={rec.y * SHEET_H}
                        width={rec.w * SHEET_W}
                        height={rec.h * SHEET_H}
                        rx="4"
                        fill="none"
                        stroke="#0284C7"
                        strokeWidth="1"
                        strokeDasharray="4 3"
                      />
                      <text
                        x={rec.x * SHEET_W + 4}
                        y={Math.max(12, rec.y * SHEET_H - 4)}
                        fontFamily="JetBrains Mono, monospace"
                        fontSize="9.5"
                        fill="#0284C7"
                      >
                        {rec.qtClass}{st.label ? ` · ${st.label}` : ''}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* Active pen stroke */}
            {draftPoints && draftPoints.length >= 2 && (
              <path
                d={draftPoints
                  .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${(p.x * SHEET_W).toFixed(1)},${(p.y * SHEET_H).toFixed(1)}`)
                  .join(' ')}
                fill="none"
                stroke="#0284C7"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}

            {/* Stamped napkin blocks */}
            {doc.stamps.map((st) => {
              const x = st.x * SHEET_W;
              const y = st.y * SHEET_H;
              const w = st.w * SHEET_W;
              const h = st.h * SHEET_H;
              const cx = x + w / 2;
              const cy = y + h / 2;
              const isSelected = selectedId === st.id && selectedKind === 'stamp';
              const strokeCol = isSelected
                ? '#0284C7'
                : st.kind === 'sensor'
                  ? '#E11D48'
                  : st.kind === 'actuator'
                    ? '#7C3AED'
                    : st.kind === 'net'
                      ? '#059669'
                      : inkColor;
              const fillCol =
                st.kind === 'lcd'
                  ? isDark ? 'rgba(14,165,233,0.18)' : '#E0F2FE'
                  : st.kind === 'sensor'
                    ? isDark ? 'rgba(244,63,94,0.16)' : '#FFE4E6'
                    : st.kind === 'actuator'
                      ? isDark ? 'rgba(139,92,246,0.18)' : '#EDE9FE'
                      : st.kind === 'net'
                        ? isDark ? 'rgba(16,185,129,0.18)' : '#DCFCE7'
                        : st.kind === 'button'
                          ? isDark ? 'rgba(148,163,184,0.16)' : '#F1F5F9'
                          : isDark ? 'rgba(30,41,59,0.7)' : '#FFFFFF';

              return (
                <g
                  key={st.id}
                  onPointerDown={(e) => handleStampPointerDown(e, st)}
                  className={tool === 'select' ? 'cursor-move' : 'cursor-pointer'}
                >
                  {st.kind === 'dial' ? (
                    <>
                      <ellipse cx={cx} cy={cy} rx={w / 2} ry={h / 2} fill={fillCol} stroke={strokeCol} strokeWidth={isSelected ? 2.6 : 1.8} />
                      <line x1={cx} y1={cy} x2={cx + w * 0.25} y2={cy - h * 0.25} stroke={strokeCol} strokeWidth="2.2" strokeLinecap="round" />
                    </>
                  ) : st.kind === 'slider' ? (
                    <>
                      <rect x={x} y={y} width={w} height={h} rx="4" fill="transparent" stroke={isSelected ? '#0284C7' : 'transparent'} strokeWidth="1.5" strokeDasharray="3 2" />
                      <line x1={x + 8} y1={cy} x2={x + w - 8} y2={cy} stroke={strokeCol} strokeWidth="3" strokeLinecap="round" />
                      <circle cx={x + w * 0.6} cy={cy} r="7" fill="#0284C7" stroke={paperBg} strokeWidth="2" />
                    </>
                  ) : st.kind === 'bar' ? (
                    <>
                      <rect x={x} y={y} width={w} height={h} rx="4" fill={fillCol} stroke={strokeCol} strokeWidth={isSelected ? 2.4 : 1.6} />
                      <rect x={x + 3} y={y + 3} width={Math.max(8, (w - 6) * 0.62)} height={Math.max(4, h - 6)} rx="2" fill="#0EA5E9" opacity={0.8} />
                    </>
                  ) : (
                    <rect
                      x={x}
                      y={y}
                      width={w}
                      height={h}
                      rx={st.kind === 'label' ? 3 : 7}
                      fill={st.kind === 'label' ? 'transparent' : fillCol}
                      stroke={strokeCol}
                      strokeWidth={isSelected ? 2.6 : st.kind === 'label' ? 1 : 1.8}
                      strokeDasharray={st.kind === 'label' ? '4 3' : undefined}
                    />
                  )}
                  <text
                    x={cx}
                    y={st.kind === 'slider' || st.kind === 'dial' ? y + h + 12 : cy + 4}
                    textAnchor="middle"
                    fontFamily="JetBrains Mono, monospace"
                    fontSize={st.kind === 'lcd' ? '12' : '10.5'}
                    fontWeight="600"
                    fill={inkColor}
                    className="pointer-events-none"
                  >
                    {st.label}
                  </text>
                  {st.partId && (
                    <text
                      x={x + w - 5}
                      y={y + 11}
                      textAnchor="end"
                      fontFamily="JetBrains Mono, monospace"
                      fontSize="8"
                      fill={strokeCol}
                      className="pointer-events-none"
                    >
                      HW
                    </text>
                  )}
                </g>
              );
            })}

            {/* Event wire arrows */}
            {doc.wires.map((wr) => (
              <g key={wr.id} onClick={(e) => handleWireClick(e, wr.id)} className="cursor-pointer">
                <line
                  x1={wr.x1 * SHEET_W}
                  y1={wr.y1 * SHEET_H}
                  x2={wr.x2 * SHEET_W}
                  y2={wr.y2 * SHEET_H}
                  stroke="transparent"
                  strokeWidth="12"
                />
                <line
                  x1={wr.x1 * SHEET_W}
                  y1={wr.y1 * SHEET_H}
                  x2={wr.x2 * SHEET_W}
                  y2={wr.y2 * SHEET_H}
                  stroke={bezelColor}
                  strokeWidth="2"
                  strokeDasharray="5 3"
                  markerEnd="url(#napkinWireArrow)"
                />
                {wr.label && (
                  <text
                    x={((wr.x1 + wr.x2) / 2) * SHEET_W}
                    y={((wr.y1 + wr.y2) / 2) * SHEET_H - 7}
                    textAnchor="middle"
                    fontFamily="JetBrains Mono, monospace"
                    fontSize="9"
                    fontWeight="600"
                    fill={bezelColor}
                    stroke={paperBg}
                    strokeWidth="4"
                    strokeLinejoin="round"
                    paintOrder="stroke"
                    className="pointer-events-none"
                  >
                    {wr.label}
                  </text>
                )}
              </g>
            ))}

            {/* Active wire drag */}
            {draftWire && (
              <line
                x1={draftWire.x1 * SHEET_W}
                y1={draftWire.y1 * SHEET_H}
                x2={draftWire.x2 * SHEET_W}
                y2={draftWire.y2 * SHEET_H}
                stroke={bezelColor}
                strokeWidth="2.2"
                strokeDasharray="5 3"
                markerEnd="url(#napkinWireArrow)"
              />
            )}
          </svg>

          <div className="mt-2 flex w-full max-w-[780px] flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-mono tabular-nums">
              {doc.stamps.length} stamps · {doc.strokes.length} strokes ({compiled.recognizedStrokes.length} recognized) · {doc.wires.length} wires
            </span>
            <span>
              Tip: Label a box <span className="font-mono text-slate-700 dark:text-slate-200">"NTC Temp"</span>,{' '}
              <span className="font-mono text-slate-700 dark:text-slate-200">"HC-SR04"</span>, or{' '}
              <span className="font-mono text-slate-700 dark:text-slate-200">"Wi-Fi"</span> to auto-bind real ESP32 hardware.
            </span>
          </div>
        </div>
      </section>

      {/* Right Rail: Live Compiled Reality Preview & Inspector */}
      <aside className="flex min-w-0 flex-col gap-2">
        {/* Selected Element Inspector */}
        {(selectedStamp || selectedStroke) && (
          <section className="rounded-lg border border-sky-300 bg-sky-50/40 p-3 dark:border-sky-500/40 dark:bg-sky-500/10">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {selectedStamp ? `Stamp · ${selectedStamp.kind}` : `Stroke · ${selectedRec?.qtClass ?? 'Freehand'}`}
              </span>
              <button
                type="button"
                onClick={() => {
                  pushUndo(doc);
                  if (selectedStamp) {
                    onChangeDoc({ ...doc, stamps: doc.stamps.filter((s) => s.id !== selectedStamp.id) });
                  } else if (selectedStroke) {
                    onChangeDoc({ ...doc, strokes: doc.strokes.filter((s) => s.id !== selectedStroke.id) });
                  }
                  setSelectedId(null);
                  setSelectedKind(null);
                }}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-medium text-rose-600 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-500/20"
              >
                <Trash2 className="h-3 w-3" />
                <span>Delete</span>
              </button>
            </div>

            <div className="flex flex-col gap-2">
              <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <span>Label (auto-infers CQNL part)</span>
                <input
                  type="text"
                  value={selectedStamp ? selectedStamp.label : selectedStroke?.label ?? ''}
                  onChange={(e) => {
                    const nextLabel = e.target.value;
                    if (selectedStamp) {
                      onChangeDoc({
                        ...doc,
                        stamps: doc.stamps.map((s) => (s.id === selectedStamp.id ? { ...s, label: nextLabel } : s)),
                      });
                    } else if (selectedStroke) {
                      onChangeDoc({
                        ...doc,
                        strokes: doc.strokes.map((s) => (s.id === selectedStroke.id ? { ...s, label: nextLabel } : s)),
                      });
                    }
                  }}
                  placeholder="e.g. NTC Temp, Servo Vent, Wi-Fi"
                  className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-600 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </label>

              {selectedStamp && (
                <label className="flex flex-col gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  <span>Hardware Binding (optional)</span>
                  <select
                    value={selectedStamp.partId ?? ''}
                    onChange={(e) => {
                      const val = e.target.value || undefined;
                      onChangeDoc({
                        ...doc,
                        stamps: doc.stamps.map((s) => (s.id === selectedStamp.id ? { ...s, partId: val } : s)),
                      });
                    }}
                    className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-600 dark:bg-[#0B0F17] dark:text-slate-100"
                  >
                    <option value="">UI only (Qt&lt;T&gt;)</option>
                    {bindingOptions.map((b) => (
                      <option key={b.partId} value={b.partId}>
                        {b.name} ({b.hwKind})
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </section>
        )}

        {/* Live ESP32 Target Preview */}
        <section className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
              Compiled ESP32 Preview
            </h2>
            <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
              {compiled.widgets.length} Qt&lt;T&gt; · {compiled.bom.length} HW
            </span>
          </div>

          <div className="flex justify-center rounded-md bg-slate-950 p-3">
            <div
              className={`relative overflow-hidden border-2 border-slate-700 bg-[#07111F] ${
                isRound ? 'rounded-full' : 'rounded-md'
              }`}
              style={{
                width: isRound ? 184 : Math.round((screenW / Math.max(screenW, screenH)) * 224),
                height: isRound ? 184 : Math.round((screenH / Math.max(screenW, screenH)) * 224),
              }}
            >
              {compiled.widgets.length === 0 ? (
                <div className="flex h-full items-center justify-center px-4 text-center font-mono text-[10px] text-slate-500">
                  Empty () surface
                </div>
              ) : (
                compiled.widgets.map((w) => {
                  const boxW = isRound ? 184 : Math.round((screenW / Math.max(screenW, screenH)) * 224);
                  const boxH = isRound ? 184 : Math.round((screenH / Math.max(screenW, screenH)) * 224);
                  const leftPct = (w.x / screenW) * 100;
                  const topPct = (w.y / screenH) * 100;
                  const widthPct = Math.max(10, (w.w / screenW) * 100);
                  const heightPct = Math.max(9, (w.h / screenH) * 100);
                  const tone = w.partId
                    ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100'
                    : w.qtClass === 'QLCDNumber'
                      ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                      : 'border-slate-500/70 bg-slate-800/80 text-slate-200';
                  void boxW;
                  void boxH;
                  return (
                    <div
                      key={w.id}
                      style={{
                        left: `${leftPct}%`,
                        top: `${topPct}%`,
                        width: `${widthPct}%`,
                        height: `${heightPct}%`,
                      }}
                      className={`absolute flex items-center justify-center overflow-hidden rounded-[3px] border px-0.5 font-mono text-[8px] font-semibold leading-none ${tone}`}
                      title={`${w.qtClass}: ${w.label}`}
                    >
                      <span className="truncate">{w.label}</span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {compiled.radioWarnings.length > 0 && (
            <div className="mt-2 flex items-start gap-1.5 rounded border border-amber-300 bg-amber-50 p-2 text-[10.5px] text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{compiled.radioWarnings[0]}</span>
            </div>
          )}

          {/* Primary Pipeline Actions */}
          <div className="mt-3 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => onCommitToIde(compiled, 'wysiwyg')}
              disabled={compiled.widgets.length === 0}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-sky-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-700 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              <Gauge className="h-3.5 w-3.5" />
              <span>Build Sketch to IDE</span>
            </button>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onCommitToIde(compiled, 'trace')}
                disabled={compiled.widgets.length === 0}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Cpu className="h-3 w-3" />
                <span>Simulate</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (compiled.widgets.length > 0) {
                    onCommitToIde(compiled, 'package');
                  } else {
                    onDownloadFlashZip();
                  }
                }}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3 w-3" />
                <span>Flash Bundle</span>
              </button>
            </div>
          </div>
        </section>

        {/* Bill of Materials & Event Wires */}
        <section className="flex flex-1 flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between border-b border-slate-100 pb-1.5 dark:border-slate-800">
            <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
              Hardware BOM &amp; Safe Pins
            </h3>
            <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
              {compiled.bom.length} parts
            </span>
          </div>

          {compiled.bom.length === 0 ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Add a sensor, actuator, or radio block (or label a box e.g. &ldquo;HC-SR04&rdquo;) to auto-generate wiring &amp; C++17 drivers.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {compiled.bom.map((row) => (
                <li key={row.partId} className="flex items-center justify-between gap-2 py-1.5 text-[11px]">
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-800 dark:text-slate-100">
                      {row.name}
                    </div>
                    <div className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {row.hwInterface}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                    {row.pins.length > 0 ? `GPIO ${row.pins.join(',')}` : 'Radio'}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-1 flex items-center justify-between border-t border-slate-100 pt-2 dark:border-slate-800">
            <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
              Wire Links → FSM
            </h3>
            <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
              {compiled.wireLinks.length} links
            </span>
          </div>

          {compiled.wireLinks.length === 0 ? (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Use the <span className="font-medium text-slate-700 dark:text-slate-300">Wire</span> tool to drag arrows between widgets and auto-wire Lisp handlers.
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {compiled.wireLinks.map((lnk) => (
                <li
                  key={lnk.wireId}
                  className="flex items-center justify-between gap-2 rounded bg-slate-50 px-2 py-1 font-mono text-[10px] text-slate-700 dark:bg-[#0B0F17] dark:text-slate-300"
                >
                  <span className="truncate">
                    {lnk.fromLabel} → {lnk.toLabel}
                  </span>
                  <span className="shrink-0 text-sky-600 dark:text-sky-400">.{lnk.event}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </aside>
    </div>
  );
}
