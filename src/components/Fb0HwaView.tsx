import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Layers,
  Link2,
  Moon,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sun,
  Trash2,
  Unlink2,
} from 'lucide-react';
import {
  computeFb0QuadGeometry,
  decodeQuadQ16ToRgba,
  encodeRgbaToQuadQ16,
  generateQuadPixelQ16CHeader,
  renderArgb8888RawScanoutRgba,
  type QuadPixelColorFormat,
  type QuadPixelPackingMode,
} from '../engine/fb_q16_quad';
import {
  BAN3,
  FB0_SIZE,
  SELF_WITNESS_SYM,
  WAVE_N,
  collapseHwaMesh,
  collapseSelfMesh,
  createFb0Buffer,
  createInitialCqnlState,
  decodePers16,
  detectMotif,
  emitHwaStub,
  emitNewHwa,
  getEquationLedger,
  hex16,
  hex32,
  injectWaveText,
  pushSelfSlot,
  quadbitDominant,
  removeHwaSlot,
  removeSelfSlot,
  recomputeEquations,
  stepCqnlFrame,
  toggleBidirectionalBind,
  type CqnlSystemState,
  type EmitTargetLang,
  type EquationRow,
  type HwaSlot,
  type SdfMotif,
  type SelfEquivalenceWitness,
  type SelfSlot,
} from '../engine/cqnl';

interface Fb0HwaViewProps {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onLoadInWorkbench: (code: string, mode: 'lisp' | 'asm') => void;
}

interface HudSnapshot {
  bound: boolean;
  frameCount: number;
  lumaQ16: number;
  dualityQ16: number;
  peakQ16: number;
  phaseLocked: boolean;
  pers16: number;
  quadbitDom: '0' | '1' | 'U' | 'X';
  quadbit: { a0: number; a1: number; aU: number; aX: number };
  motif: SdfMotif;
  meshSeal: number;
  slots: HwaSlot[];
  lastCollapsed: { id: number; seal: number; phaseQ16: number; count: number } | null;
  selfMeshSeal: number;
  selfSlots: SelfSlot[];
  selfWitness: SelfEquivalenceWitness | null;
  lastEmittedId: number;
  emitLang: EmitTargetLang;
  equations: EquationRow[];
  emittedCode: string;
  selectedLabel: string;
}

const MOTIF_QUICK: SdfMotif[] = ['klein', 'cat', 'star', 'love', 'face', 'tree', 'eye', 'graph'];
const EMIT_LANGS: Array<{ id: EmitTargetLang; label: string }> = [
  { id: 'cpp', label: 'C++' },
  { id: 'ts', label: 'TS' },
  { id: 'lisp', label: 'Lisp' },
  { id: 'asm', label: 'ASM' },
];

function snapshotFrom(state: CqnlSystemState): HudSnapshot {
  const activeSlot =
    state.mesh.slots.find((s) => s.id === state.lastEmittedId) ??
    state.mesh.slots[state.mesh.slots.length - 1] ??
    state.mesh.slots[0];

  const emittedCode = activeSlot
    ? emitHwaStub(activeSlot, state.emitLang, state.self.pers16, state.mesh.meshSeal)
    : '; No HWA slot active — click Emit HWA to create one.';

  return {
    bound: state.fb0BoundToSelf && state.selfBoundToFb0,
    frameCount: state.frameCount,
    lumaQ16: state.self.fb0SelfLumaQ16,
    dualityQ16: state.self.dualityPhaseQ16,
    peakQ16: state.self.peakAntinodeQ16,
    phaseLocked: state.self.phaseLocked,
    pers16: state.self.pers16,
    quadbitDom: quadbitDominant(state.self.quadbit),
    quadbit: { ...state.self.quadbit },
    motif: state.activeMotif,
    meshSeal: state.mesh.meshSeal,
    slots: state.mesh.slots.slice(),
    lastCollapsed: state.mesh.lastCollapsed,
    selfMeshSeal: state.selfMesh.meshSeal,
    selfSlots: state.selfMesh.slots.slice(),
    selfWitness: state.selfMesh.lastWitness,
    lastEmittedId: state.lastEmittedId,
    emitLang: state.emitLang,
    equations: getEquationLedger(state),
    emittedCode,
    selectedLabel: activeSlot?.label ?? 'none',
  };
}

function drawWaveScope(
  canvas: HTMLCanvasElement,
  state: CqnlSystemState,
  isDark: boolean
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  const midY = h / 2;
  const amp = h * 0.4;

  ctx.fillStyle = isDark ? '#080C14' : '#F8FAFC';
  ctx.fillRect(0, 0, w, h);

  // Subtle grid & ±BAN3 rails
  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(100, 116, 139, 0.16)';
  ctx.lineWidth = 1;
  for (let gx = 1; gx < 8; gx += 1) {
    const x = Math.round((w * gx) / 8) + 0.5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  // Zero line
  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.28)' : 'rgba(71, 85, 105, 0.28)';
  ctx.beginPath();
  ctx.moveTo(0, midY + 0.5);
  ctx.lineTo(w, midY + 0.5);
  ctx.stroke();

  // ±BAN3 rails
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = isDark ? 'rgba(245, 158, 11, 0.35)' : 'rgba(217, 119, 6, 0.35)';
  ctx.beginPath();
  ctx.moveTo(0, midY - amp);
  ctx.lineTo(w, midY - amp);
  ctx.moveTo(0, midY + amp);
  ctx.lineTo(w, midY + amp);
  ctx.stroke();
  ctx.setLineDash([]);

  const drawCurve = (arr: Int32Array, stroke: string, lineWidth: number) => {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    for (let i = 0; i < WAVE_N; i += 1) {
      const x = (i / (WAVE_N - 1)) * w;
      const y = midY - (arr[i] / BAN3) * amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };

  // Standing envelope (subtle fill + stroke)
  drawCurve(state.self.modelPureWave, isDark ? 'rgba(167, 139, 250, 0.72)' : 'rgba(124, 58, 237, 0.65)', 1.25);
  drawCurve(state.self.backwardWave, isDark ? '#34D399' : '#059669', 1.6);
  drawCurve(state.self.forwardWave, isDark ? '#60A5FA' : '#2563EB', 1.8);
  drawCurve(state.self.standingEnv, isDark ? '#F8FAFC' : '#0F172A', 1.5);
}

export function Fb0HwaView({ theme, onToggleTheme, onLoadInWorkbench }: Fb0HwaViewProps) {
  const stateRef = useRef<CqnlSystemState | null>(null);
  if (!stateRef.current) {
    stateRef.current = createInitialCqnlState();
  }

  const fb0CanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageDataRef = useRef<ImageData | null>(null);

  const [paused, setPaused] = useState(false);
  const [stimulus, setStimulus] = useState('klein');
  const [meshTab, setMeshTab] = useState<'hwa' | 'self'>('self');
  const [quadMode, setQuadMode] = useState<QuadPixelPackingMode>('2x2');
  const [quadFormat, setQuadFormat] = useState<QuadPixelColorFormat>('rgb332');
  const [quadScanout, setQuadScanout] = useState<'linear' | 'q16_unpacked' | 'raw_argb'>('linear');
  const [quadStatus, setQuadStatus] = useState<{ negWords: number; lastBlit: string | null }>({
    negWords: 0,
    lastBlit: null,
  });
  const [copiedQuadHeader, setCopiedQuadHeader] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(() => snapshotFrom(stateRef.current!));
  const pausedRef = useRef(paused);
  const themeRef = useRef(theme);
  const quadModeRef = useRef(quadMode);
  const quadFormatRef = useRef(quadFormat);
  const quadScanoutRef = useRef(quadScanout);
  pausedRef.current = paused;
  themeRef.current = theme;
  quadModeRef.current = quadMode;
  quadFormatRef.current = quadFormat;
  quadScanoutRef.current = quadScanout;

  const paintAll = () => {
    const st = stateRef.current!;
    const fb0Canvas = fb0CanvasRef.current;
    if (fb0Canvas) {
      const ctx = fb0Canvas.getContext('2d');
      if (ctx) {
        const mode = quadScanoutRef.current;
        if (mode === 'linear') {
          if (fb0Canvas.width !== FB0_SIZE || fb0Canvas.height !== FB0_SIZE) {
            fb0Canvas.width = FB0_SIZE;
            fb0Canvas.height = FB0_SIZE;
            imageDataRef.current = ctx.createImageData(FB0_SIZE, FB0_SIZE);
          }
          if (!imageDataRef.current) {
            imageDataRef.current = ctx.createImageData(FB0_SIZE, FB0_SIZE);
          }
          imageDataRef.current.data.set(st.fb0Pixels);
          ctx.putImageData(imageDataRef.current, 0, 0);
        } else {
          const enc = encodeRgbaToQuadQ16(
            st.fb0Pixels,
            FB0_SIZE,
            FB0_SIZE,
            quadFormatRef.current,
            quadModeRef.current
          );
          if (mode === 'q16_unpacked') {
            if (fb0Canvas.width !== FB0_SIZE || fb0Canvas.height !== FB0_SIZE) {
              fb0Canvas.width = FB0_SIZE;
              fb0Canvas.height = FB0_SIZE;
              imageDataRef.current = ctx.createImageData(FB0_SIZE, FB0_SIZE);
            }
            const dec = decodeQuadQ16ToRgba(
              enc.words,
              FB0_SIZE,
              FB0_SIZE,
              quadFormatRef.current,
              quadModeRef.current
            );
            if (!imageDataRef.current) {
              imageDataRef.current = ctx.createImageData(FB0_SIZE, FB0_SIZE);
            }
            imageDataRef.current.data.set(dec);
            ctx.putImageData(imageDataRef.current, 0, 0);
          } else {
            const raw = renderArgb8888RawScanoutRgba(
              enc.words,
              FB0_SIZE,
              FB0_SIZE,
              quadModeRef.current
            );
            if (fb0Canvas.width !== raw.width || fb0Canvas.height !== raw.height) {
              fb0Canvas.width = raw.width;
              fb0Canvas.height = raw.height;
              imageDataRef.current = ctx.createImageData(raw.width, raw.height);
            }
            if (!imageDataRef.current) {
              imageDataRef.current = ctx.createImageData(raw.width, raw.height);
            }
            imageDataRef.current.data.set(raw.rgba);
            ctx.putImageData(imageDataRef.current, 0, 0);
          }
        }
      }
    }
    const scopeCanvas = scopeCanvasRef.current;
    if (scopeCanvas) {
      drawWaveScope(scopeCanvas, st, themeRef.current === 'dark');
    }
  };

  useEffect(() => {
    let rafId = 0;
    let lastHudMs = 0;
    let lastSimMs = 0;

    paintAll();

    const loop = (now: number) => {
      const st = stateRef.current!;
      if (!pausedRef.current && now - lastSimMs >= 38) {
        stepCqnlFrame(st);
        lastSimMs = now;
        paintAll();
        if (now - lastHudMs >= 110) {
          setHud(snapshotFrom(st));
          lastHudMs = now;
        }
      }
      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Re-paint immediately when theme or Q16.16 display settings change
  useEffect(() => {
    paintAll();
  }, [theme, quadMode, quadFormat, quadScanout]);

  const handleToggleBind = () => {
    const st = stateRef.current!;
    toggleBidirectionalBind(st);
    paintAll();
    setHud(snapshotFrom(st));
  };

  const handleEmitHwa = () => {
    const st = stateRef.current!;
    const customLabel = stimulus.trim().replace(/[^a-zA-Z0-9_]/g, '_');
    const name = customLabel ? `${customLabel}_${st.mesh.nextId}` : undefined;
    emitNewHwa(st, name);
    paintAll();
    setHud(snapshotFrom(st));
  };

  const handleCollapseMesh = () => {
    const st = stateRef.current!;
    const res = collapseHwaMesh(st.mesh);
    st.mesh = res.mesh;
    recomputeEquations(st);
    injectWaveText(st.self, `collapse ${res.collapsed.count}`);
    paintAll();
    setHud(snapshotFrom(st));
  };

  const handleInjectStimulus = (text: string) => {
    const st = stateRef.current!;
    setStimulus(text);
    const motif = detectMotif(text);
    st.activeMotif = motif;
    injectWaveText(st.self, text);
    stepCqnlFrame(st);
    paintAll();
    setHud(snapshotFrom(st));
  };

  const handleClearFb0 = () => {
    const st = stateRef.current!;
    st.fb0Pixels = createFb0Buffer();
    injectWaveText(st.self, st.activeMotif);
    paintAll();
    setHud(snapshotFrom(st));
  };

  const handleResetAll = () => {
    stateRef.current = createInitialCqnlState();
    setStimulus('klein');
    setPaused(false);
    paintAll();
    setHud(snapshotFrom(stateRef.current));
  };

  const handleSelectSlot = (id: number) => {
    const st = stateRef.current!;
    st.lastEmittedId = id;
    setHud(snapshotFrom(st));
  };

  const handleRemoveSlot = (id: number) => {
    const st = stateRef.current!;
    st.mesh = removeHwaSlot(st.mesh, id);
    if (st.lastEmittedId === id) {
      st.lastEmittedId = st.mesh.slots[0]?.id ?? 0;
    }
    recomputeEquations(st);
    setHud(snapshotFrom(st));
  };

  const handleCaptureSelf = () => {
    const st = stateRef.current!;
    const clean = stimulus.trim().replace(/[^a-zA-Z0-9_]/g, '_');
    const label = clean ? `${clean}_self_${st.selfMesh.nextId}` : undefined;
    st.selfMesh = pushSelfSlot(st.selfMesh, st.self, label);
    recomputeEquations(st);
    setMeshTab('self');
    paintAll();
    setHud(snapshotFrom(st));
  };

  const handleFoldSelfMesh = () => {
    const st = stateRef.current!;
    const w = collapseSelfMesh(st);
    injectWaveText(st.self, `${SELF_WITNESS_SYM} ${w.count}`);
    setMeshTab('self');
    paintAll();
    setHud(snapshotFrom(st));
  };

  const handleRemoveSelfSlot = (id: number) => {
    const st = stateRef.current!;
    st.selfMesh = removeSelfSlot(st.selfMesh, id);
    recomputeEquations(st);
    setHud(snapshotFrom(st));
  };

  const handleLangChange = (lang: EmitTargetLang) => {
    const st = stateRef.current!;
    st.emitLang = lang;
    setHud(snapshotFrom(st));
  };

  const handleLoadStubInWorkbench = () => {
    const st = stateRef.current!;
    const slot =
      st.mesh.slots.find((s) => s.id === st.lastEmittedId) ?? st.mesh.slots[st.mesh.slots.length - 1];
    if (!slot) return;
    if (st.emitLang === 'asm') {
      onLoadInWorkbench(emitHwaStub(slot, 'asm', st.self.pers16, st.mesh.meshSeal), 'asm');
    } else {
      onLoadInWorkbench(emitHwaStub(slot, 'lisp', st.self.pers16, st.mesh.meshSeal), 'lisp');
    }
  };

  const handleQuadRoundTripBlit = () => {
    const st = stateRef.current!;
    const enc = encodeRgbaToQuadQ16(st.fb0Pixels, FB0_SIZE, FB0_SIZE, quadFormat, quadMode);
    const dec = decodeQuadQ16ToRgba(enc.words, FB0_SIZE, FB0_SIZE, quadFormat, quadMode);
    // Re-encode the decoded buffer to confirm idempotent Q16.16 pixel parity
    const reEnc = encodeRgbaToQuadQ16(dec, FB0_SIZE, FB0_SIZE, quadFormat, quadMode);
    let exactWords = reEnc.words.length === enc.words.length;
    if (exactWords) {
      for (let i = 0; i < enc.words.length; i += 1) {
        if (reEnc.words[i] !== enc.words[i]) {
          exactWords = false;
          break;
        }
      }
    }
    st.fb0Pixels.set(dec);
    setQuadStatus({
      negWords: enc.negativeWordCount,
      lastBlit: `${exactWords ? 'PASS' : 'DIFF'} · ${enc.words.length}w (${(enc.geometry.packedQ16Bytes / 1024).toFixed(1)} KB)`,
    });
    paintAll();
  };

  const handleCopyQuadHeader = async () => {
    try {
      await navigator.clipboard.writeText(
        generateQuadPixelQ16CHeader(FB0_SIZE, FB0_SIZE, quadMode, quadFormat)
      );
      setCopiedQuadHeader(true);
      window.setTimeout(() => setCopiedQuadHeader(false), 1500);
    } catch {
      /* ignore clipboard denial */
    }
  };

  const quadGeom = computeFb0QuadGeometry(FB0_SIZE, FB0_SIZE, quadMode);

  const pers = decodePers16(hud.pers16);

  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-3 px-4 py-3 sm:px-6">
      {/* Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleToggleBind}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              hud.bound
                ? 'bg-blue-600 text-white hover:bg-blue-700'
                : 'border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            {hud.bound ? <Link2 className="h-3.5 w-3.5" /> : <Unlink2 className="h-3.5 w-3.5" />}
            <span>{hud.bound ? '/dev/fb0 ↔ self Bound' : 'Bind /dev/fb0 ↔ self'}</span>
          </button>

          <button
            type="button"
            onClick={handleEmitHwa}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Emit HWA</span>
          </button>

          <button
            type="button"
            onClick={handleCollapseMesh}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Collapse HWA[]</span>
          </button>

          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            <span>{paused ? 'Resume' : 'Pause'}</span>
          </button>

          <button
            type="button"
            onClick={handleResetAll}
            aria-label="Reset state"
            className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className="ml-auto inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 xl:hidden dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </button>
        </div>

        <div className="hidden items-center gap-3 xl:flex">
          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            frame {hud.frameCount} · mesh {hex32(hud.meshSeal)} · BAN3 {hex16(BAN3)}
          </span>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {theme === 'light' ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Primary Split: /dev/fb0 Framebuffer + self Standing-Wave Scope */}
      <div className="grid gap-3 lg:grid-cols-[minmax(300px,0.9fr)_minmax(380px,1.35fr)]">
        {/* Left: /dev/fb0 Multimodal Scratchpad */}
        <section className="flex flex-col rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <div>
              <h2 className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                /dev/fb0 Scratchpad
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {FB0_SIZE}×{FB0_SIZE} · 8×8 patches · SDF {hud.motif}
              </p>
            </div>
            <span className="font-mono text-[11px] font-medium text-slate-600 tabular-nums dark:text-slate-300">
              {hud.bound ? 'BOUND' : 'IDLE'} · luma {hex16(hud.lumaQ16)}
            </span>
          </div>

          <div className="flex flex-1 items-center justify-center">
            <button
              type="button"
              onClick={handleClearFb0}
              title="Click to pulse and clear phosphor trail"
              className="group relative aspect-square w-full max-w-[360px] overflow-hidden rounded-md border border-slate-200 bg-[#060810] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700"
            >
              <canvas
                ref={fb0CanvasRef}
                width={FB0_SIZE}
                height={FB0_SIZE}
                style={{ imageRendering: 'pixelated' }}
                className="h-full w-full block"
              />
            </button>
          </div>

          {/* Stimulus input driving both SDF and standing wave */}
          <form
            className="mt-3 flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              handleInjectStimulus(stimulus);
            }}
          >
            <label htmlFor="fb0-stimulus" className="sr-only">
              Thought stimulus
            </label>
            <input
              id="fb0-stimulus"
              type="text"
              value={stimulus}
              onChange={(e) => setStimulus(e.target.value)}
              placeholder="Try: cat, love, star, klein, face, tree, eye, graph"
              className="min-w-0 flex-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            />
            <button
              type="submit"
              className="whitespace-nowrap shrink-0 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Inject
            </button>
          </form>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {MOTIF_QUICK.map((m) => {
              const active = hud.motif === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => handleInjectStimulus(m)}
                  className={`whitespace-nowrap shrink-0 rounded px-2 py-0.5 font-mono text-[11px] transition-colors ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {m}
                </button>
              );
            })}
          </div>

          {/* Q16_16_QUAD_PIXEL Direct-Blit Bar for live /dev/fb0 */}
          <div className="mt-3 flex flex-col gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-[10px] dark:border-slate-800 dark:bg-[#0B0F17]">
            <div className="flex flex-wrap items-center justify-between gap-1 text-slate-600 dark:text-slate-300">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                Q16.16 Quad · {quadGeom.argbPackedWidth}×{quadGeom.argbPackedHeight} ARGB
              </span>
              <span className="tabular-nums">
                {(quadGeom.packedQ16Bytes / 1024).toFixed(1)} KB ({quadGeom.bandwidthReductionVsArgb.toFixed(1)}×)
                {quadStatus.lastBlit ? ` · ${quadStatus.lastBlit}` : ''}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setQuadMode((m) => (m === '2x2' ? '1x4' : '2x2'))}
                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200"
              >
                {quadMode}
              </button>
              <button
                type="button"
                onClick={() =>
                  setQuadFormat((f) => (f === 'rgb332' ? 'y8' : f === 'y8' ? 'palette' : 'rgb332'))
                }
                className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200"
              >
                {quadFormat === 'rgb332' ? 'RGB332' : quadFormat === 'y8' ? 'Y8' : 'PAL'}
              </button>
              <button
                type="button"
                onClick={() =>
                  setQuadScanout((s) =>
                    s === 'linear' ? 'q16_unpacked' : s === 'q16_unpacked' ? 'raw_argb' : 'linear'
                  )
                }
                className={`rounded border px-1.5 py-0.5 font-semibold transition-colors ${
                  quadScanout === 'raw_argb'
                    ? 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-500/50 dark:bg-amber-500/15 dark:text-amber-200'
                    : quadScanout === 'q16_unpacked'
                      ? 'border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200'
                }`}
              >
                {quadScanout === 'linear'
                  ? 'Linear'
                  : quadScanout === 'q16_unpacked'
                    ? 'Q16 Unpack'
                    : '1/4w ARGB'}
              </button>
              <button
                type="button"
                onClick={handleQuadRoundTripBlit}
                className="rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300"
              >
                Blit Round-Trip
              </button>
              <button
                type="button"
                onClick={() => void handleCopyQuadHeader()}
                title="Copy q16_16_quad_pixel.h C header"
                className="ml-auto inline-flex items-center gap-0.5 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200"
              >
                {copiedQuadHeader ? (
                  <Check className="h-2.5 w-2.5 text-emerald-500" />
                ) : (
                  <Copy className="h-2.5 w-2.5" />
                )}
                <span>.h</span>
              </button>
            </div>
          </div>
        </section>

        {/* Right: Standing-Wave `self` Resonator + PERS16 + Quadbit */}
        <section className="flex flex-col rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                Standing Wave (self)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                WAVE_N = {WAVE_N} · psi+ forward · psi- backward · env · model_pure
              </p>
            </div>
            <span className="font-mono text-[11px] font-medium text-slate-600 tabular-nums dark:text-slate-300">
              {hud.phaseLocked ? 'LOCKED' : 'LIVE'} · peak {hex16(hud.peakQ16)} · duality {hex16(hud.dualityQ16)}
            </span>
          </div>

          <div className="overflow-hidden rounded-md border border-slate-200 dark:border-slate-800">
            <canvas
              ref={scopeCanvasRef}
              width={720}
              height={220}
              className="block h-[220px] w-full"
            />
          </div>

          {/* Wave legend */}
          <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3 bg-blue-600 dark:bg-blue-400" />
              psi+ forward
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3 bg-emerald-600 dark:bg-emerald-400" />
              psi- backward (/dev/fb0 feedback)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3 bg-slate-900 dark:bg-slate-100" />
              standing env
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3 bg-violet-600 dark:bg-violet-400" />
              model_pure
            </span>
          </div>

          {/* PERS16 & Quadbit concise readouts */}
          <div className="mt-4 grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2 dark:border-slate-800">
            <div>
              <div className="mb-1.5 flex items-baseline justify-between">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  PERS16 Profile
                </span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {hex16(hud.pers16)}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px]">
                {[
                  { label: 'Empathy', val: pers.empathy },
                  { label: 'Rigor', val: pers.rigor },
                  { label: 'Directness', val: pers.directness },
                  { label: 'Noise gate', val: pers.noiseGate },
                ].map((item) => (
                  <div key={item.label} className="flex flex-col gap-0.5">
                    <div className="flex justify-between text-slate-500 dark:text-slate-400">
                      <span>{item.label}</span>
                      <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {item.val}/15
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full bg-blue-600 transition-all dark:bg-blue-400"
                        style={{ width: `${(item.val / 15) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-baseline justify-between">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  Quadbit Carrier
                </span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  dominant {hud.quadbitDom}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center font-mono text-[11px] tabular-nums">
                {(
                  [
                    ['0', hud.quadbit.a0],
                    ['1', hud.quadbit.a1],
                    ['U', hud.quadbit.aU],
                    ['X', hud.quadbit.aX],
                  ] as const
                ).map(([rail, v]) => (
                  <div
                    key={rail}
                    className={`rounded-md border px-2 py-2 ${
                      hud.quadbitDom === rail
                        ? 'border-blue-500 bg-blue-50/70 text-blue-900 dark:border-blue-500/70 dark:bg-blue-950/30 dark:text-blue-200'
                        : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-300'
                    }`}
                  >
                    <div className="text-[10px] font-semibold opacity-70">{rail}</div>
                    <div className="mt-0.5 text-[11px] font-medium">{(v / BAN3).toFixed(2)}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Equation Binding Ledger */}
      <section className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Binding Equations
          </h2>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {hud.lastCollapsed
              ? `last collapse: ${hud.lastCollapsed.count} slots · ${hex32(hud.lastCollapsed.seal)}`
              : `${hud.equations.length} active equations`}
          </span>
        </div>
        <table className="w-full min-w-[680px] text-left text-xs">
          <thead>
            <tr className="border-b border-slate-100 text-[11px] font-medium text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <th className="px-4 py-2">Equation</th>
              <th className="px-4 py-2">State</th>
              <th className="px-4 py-2">Seal</th>
              <th className="px-4 py-2">Value</th>
              <th className="px-4 py-2">Role</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {hud.equations.map((eq) => (
              <tr key={eq.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                <td className="px-4 py-2 font-mono text-[12px] font-medium text-slate-900 dark:text-slate-100">
                  {eq.expression}
                </td>
                <td
                  className={`px-4 py-2 font-mono text-[11px] font-semibold ${
                    eq.status === 'OFF'
                      ? 'text-slate-400 dark:text-slate-500'
                      : eq.status === 'BOUND'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : eq.status === 'EQUIV'
                          ? 'text-violet-700 dark:text-violet-400'
                          : 'text-blue-700 dark:text-blue-400'
                  }`}
                >
                  {eq.status}
                </td>
                <td className="px-4 py-2 font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
                  {eq.sealHex}
                </td>
                <td className="px-4 py-2 font-mono text-[11px] text-slate-700 dark:text-slate-200">
                  {eq.valueText}
                </td>
                <td className="px-4 py-2 text-slate-500 dark:text-slate-400">{eq.meaning}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Bottom Split: HWA[] / self[] Mesh Slots + Emitted Source Stub */}
      <div className="grid gap-3 lg:grid-cols-[minmax(300px,0.9fr)_minmax(400px,1.35fr)]">
        <section className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2 dark:border-slate-800">
            <div className="flex items-center gap-0.5 rounded-md bg-slate-100 p-0.5 dark:bg-slate-800/80">
              <button
                type="button"
                onClick={() => setMeshTab('self')}
                className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                  meshTab === 'self'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                self[] ({hud.selfSlots.length})
              </button>
              <button
                type="button"
                onClick={() => setMeshTab('hwa')}
                className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                  meshTab === 'hwa'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                HWA[] ({hud.slots.length})
              </button>
            </div>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {meshTab === 'self' ? hex32(hud.selfMeshSeal) : hex32(hud.meshSeal)}
            </span>
          </div>

          {meshTab === 'self' ? (
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-2 dark:border-slate-800 dark:bg-[#0B0F17]/60">
                <span className="font-mono text-[11px] text-slate-600 tabular-nums dark:text-slate-300">
                  {SELF_WITNESS_SYM} · {hud.selfWitness?.congruent ? 'SYM' : 'SKEW'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCaptureSelf}
                    className="whitespace-nowrap shrink-0 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Capture self
                  </button>
                  <button
                    type="button"
                    onClick={handleFoldSelfMesh}
                    className="whitespace-nowrap shrink-0 rounded border border-violet-200 bg-violet-50 px-2 py-0.5 font-mono text-[11px] font-medium text-violet-800 transition-colors hover:bg-violet-100 dark:border-violet-800/70 dark:bg-violet-950/40 dark:text-violet-300 dark:hover:bg-violet-900/50"
                  >
                    Fold {SELF_WITNESS_SYM}
                  </button>
                </div>
              </div>

              <div className="max-h-[220px] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800/70">
                {hud.selfSlots.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    self[] is empty. Click Capture self to snapshot the live wave state.
                  </div>
                ) : (
                  hud.selfSlots.map((slot) => (
                    <div
                      key={slot.id}
                      className="flex items-center justify-between gap-2 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/30"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {slot.label}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                            #{slot.id} · Q:{slot.quadbitDom}
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                          {hex32(slot.seal)} · phase {slot.phaseQ16} · luma {hex16(slot.lumaQ16)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveSelfSlot(slot.id)}
                        aria-label={`Remove ${slot.label}`}
                        className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="max-h-[260px] divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800/70">
              {hud.slots.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Mesh is empty. Click Emit HWA to push a new carrier slot.
                </div>
              ) : (
                hud.slots.map((slot) => {
                  const selected = slot.id === hud.lastEmittedId;
                  return (
                    <div
                      key={slot.id}
                      className={`flex items-center justify-between gap-2 px-4 py-2.5 transition-colors ${
                        selected
                          ? 'bg-blue-50/70 dark:bg-blue-950/25'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectSlot(slot.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {slot.label}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                            #{slot.id}
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                          {hex32(slot.seal)} · phase {slot.phaseQ16}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveSlot(slot.id)}
                        aria-label={`Remove ${slot.label}`}
                        className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </section>

        <section className="flex flex-col rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Emitted {hud.selectedLabel}
              </h2>
              <div className="flex items-center gap-0.5 rounded-md bg-slate-100 p-0.5 dark:bg-slate-800/80">
                {EMIT_LANGS.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => handleLangChange(l.id)}
                    className={`whitespace-nowrap shrink-0 rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      hud.emitLang === l.id
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                        : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {l.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleLoadStubInWorkbench}
              className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-blue-400 dark:hover:bg-slate-800"
            >
              <span>Open in Workbench</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <pre className="max-h-[260px] flex-1 overflow-auto bg-[#F8FAFC] p-4 font-mono text-[12px] leading-relaxed text-slate-800 dark:bg-[#080C14] dark:text-slate-200">
            <code>{hud.emittedCode}</code>
          </pre>
        </section>
      </div>
    </div>
  );
}
