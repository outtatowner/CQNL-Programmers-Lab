import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ExternalLink,
  Layers,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  StepForward,
  Zap,
} from 'lucide-react';
import { getEsp32Profile, type Esp32BoardConfig } from '../engine/esp32s3';
import type { Fb0FrameData } from '../engine/esp32_ide';
import type { Fb1FrameData } from '../engine/qt_fb1';
import {
  getHandlersForWidget,
  type HandlerEventType,
  type QtLispHandler,
} from '../engine/lisp_handlers';
import {
  QT_ELEMENT_CATALOG,
  type QtCanvasWidget,
  type QtElementCatalogItem,
} from '../engine/qt_wysiwyg';
import type { VirtualInteractionVerb } from '../engine/sensor_handlers';
import type { CalcOp } from '../engine/ui_hwa';
import { QtAppSurface } from './QtAppSurface';
import { QtWidgetFace } from './QtWidgetRenderer';

export type HandlerLogKind = 'ALL' | 'CLICK' | 'CHANGE' | 'TOGGLE' | 'TICK' | 'FB1' | 'LISP';

interface HandlerDispatchPacket {
  id: number;
  seq: number;
  kind: Exclude<HandlerLogKind, 'ALL'>;
  widgetId: string;
  qtClass: string;
  expr: string;
  value: string;
  fbCrc: string;
  ok: boolean;
}

interface LiveQtDebuggerPanelProps {
  config: Esp32BoardConfig;
  appName: string;
  widgets: QtCanvasWidget[];
  handlers: QtLispHandler[];
  fsmStateId: string;
  displayValue: string;
  lastTrace: string;
  checksumHex: string;
  fb0Frame?: Fb0FrameData;
  fb1Frame?: Fb1FrameData;
  onCalcDigit: (digit: string) => void;
  onCalcOp: (op: CalcOp) => void;
  onCalcClear: () => void;
  onCalcNeg: () => void;
  onCalcEquals: () => void;
  onCustomLispEval: (expr: string, output: string[], error: string | null) => void;
  onUpdateWidgetValue: (widgetId: string, value: string) => void;
  onTriggerWidgetEvent: (widgetId: string, event: HandlerEventType) => boolean;
  onSimulateVirtualStep: (widgetId: string, verb?: VirtualInteractionVerb) => string | null;
  onResetFsm: () => void;
  onOpenFullQt: () => void;
  onOpenAddModal: () => void;
  onOpenHttp: () => void;
  onStepEpoch?: () => void;
}

const SPEED_OPTIONS = [
  { label: '1Hz', ms: 1000 },
  { label: '2Hz', ms: 500 },
  { label: '4Hz', ms: 250 },
] as const;

const LOG_FILTERS: HandlerLogKind[] = ['ALL', 'CLICK', 'CHANGE', 'TOGGLE', 'TICK', 'FB1', 'LISP'];

function summarizeHandler(h?: QtLispHandler): string | null {
  if (!h) return null;
  const firstRaw = h.blocks?.[0]?.rawExpr;
  if (firstRaw) return firstRaw;
  if (h.guardExpr) return h.guardExpr;
  return `${h.label || h.event} → ${h.targetState}`;
}

function makeCatalogPreviewWidget(item: QtElementCatalogItem, value: string): QtCanvasWidget {
  return {
    id: `cat_${item.qtClass}`,
    qtClass: item.qtClass,
    label: item.defaultLabel,
    x: 0,
    y: 0,
    w: item.defaultW,
    h: item.defaultH,
    action: item.defaultAction,
    value,
    color: item.defaultColor,
  };
}

export function LiveQtDebuggerPanel({
  config,
  appName,
  widgets,
  handlers,
  fsmStateId,
  displayValue,
  lastTrace,
  checksumHex,
  fb0Frame,
  fb1Frame,
  onCalcDigit,
  onCalcOp,
  onCalcClear,
  onCalcNeg,
  onCalcEquals,
  onCustomLispEval,
  onUpdateWidgetValue,
  onTriggerWidgetEvent,
  onSimulateVirtualStep,
  onResetFsm,
  onOpenFullQt,
  onOpenAddModal,
  onOpenHttp,
  onStepEpoch,
}: LiveQtDebuggerPanelProps) {
  const displayMeta = useMemo(() => getEsp32Profile(config.profile), [config.profile]);

  const [fbMode, setFbMode] = useState<'fb1' | 'fb0' | 'mix'>('fb1');
  const [autoRun, setAutoRun] = useState(false);
  const [tickMs, setTickMs] = useState<number>(500);
  const [seq, setSeq] = useState(0);
  const [dmaRow, setDmaRow] = useState(0);
  const [activeWidgetId, setActiveWidgetId] = useState<string | null>(null);
  const [showAllCatalog, setShowAllCatalog] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [hotValues, setHotValues] = useState<Record<string, string>>({});
  const [logFilter, setLogFilter] = useState<HandlerLogKind>('ALL');
  const [packets, setPackets] = useState<HandlerDispatchPacket[]>([]);
  const packetIdRef = useRef(1);
  const fb0CanvasRef = useRef<HTMLCanvasElement | null>(null);

  const fbCrc = (fb1Frame?.checksumHex || fb0Frame?.checksumHex || checksumHex || '0000').slice(0, 8);

  const appendPacket = (pkt: Omit<HandlerDispatchPacket, 'id'>) => {
    const next: HandlerDispatchPacket = { ...pkt, id: packetIdRef.current++ };
    setPackets((prev) => [next, ...prev].slice(0, 60));
  };

  const fireWidgetHandler = (
    w: QtCanvasWidget,
    kind: Exclude<HandlerLogKind, 'ALL'>,
    eventType: HandlerEventType,
    valOverride?: string
  ) => {
    const bound = getHandlersForWidget(handlers, w.id);
    const expr = summarizeHandler(bound[0]) || w.action || `(${w.qtClass.toLowerCase()})`;
    const ok = onTriggerWidgetEvent(w.id, eventType);
    const nextSeq = seq + 1;
    setSeq(nextSeq);
    setActiveWidgetId(w.id);
    const maxRow = Math.max(16, (fb1Frame?.height ?? displayMeta.height) - 16);
    setDmaRow((r) => (r + 16) % maxRow);
    appendPacket({
      seq: nextSeq,
      kind,
      widgetId: w.label || w.id,
      qtClass: w.qtClass,
      expr,
      value: valOverride ?? w.value ?? displayValue,
      fbCrc,
      ok: ok || bound.length === 0,
    });
  };

  const handleStepHandler = () => {
    const nextSeq = seq + 1;
    setSeq(nextSeq);
    const maxRow = Math.max(16, (fb1Frame?.height ?? displayMeta.height) - 16);
    const nextDma = (dmaRow + 16) % maxRow;
    setDmaRow(nextDma);
    onStepEpoch?.();

    if (widgets.length > 0) {
      const target = widgets[(nextSeq - 1) % widgets.length];
      setActiveWidgetId(target.id);
      const bound = getHandlersForWidget(handlers, target.id);
      const eventType: HandlerEventType = bound[0]?.event ?? 'onClick';
      const expr = summarizeHandler(bound[0]) || target.action || '(noop)';
      const ok = onTriggerWidgetEvent(target.id, eventType);
      appendPacket({
        seq: nextSeq,
        kind: eventType === 'onChange' ? 'CHANGE' : eventType === 'onToggle' ? 'TOGGLE' : 'TICK',
        widgetId: target.label || target.id,
        qtClass: target.qtClass,
        expr,
        value: target.value || displayValue,
        fbCrc,
        ok: ok || bound.length === 0,
      });
    } else {
      appendPacket({
        seq: nextSeq,
        kind: 'FB1',
        widgetId: '/dev/fb1',
        qtClass: 'QFramebufferView',
        expr: '(fb1-flush)',
        value: `row:${nextDma}`,
        fbCrc,
        ok: true,
      });
    }

    if (nextSeq % 3 === 0) {
      appendPacket({
        seq: nextSeq,
        kind: 'FB1',
        widgetId: '/dev/fb1',
        qtClass: 'QSpiTftDisplay',
        expr: `(dma-strip ${nextDma})`,
        value: `${widgets.length} el`,
        fbCrc,
        ok: true,
      });
    }
  };

  useEffect(() => {
    if (!autoRun) return;
    const id = window.setInterval(handleStepHandler, tickMs);
    return () => window.clearInterval(id);
  });

  // Render live /dev/fb0 strip preview when visible
  useEffect(() => {
    if (fbMode === 'fb1') return;
    const canvas = fb0CanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, W, H);
    const patches = fb0Frame?.patches64 ?? [];
    const wave = fb0Frame?.wave64 ?? [];
    const cw = W / 8;
    const ch = H / 8;
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        const idx = r * 8 + c;
        const p = patches.length === 64 ? patches[idx] : 0.2 + 0.35 * Math.sin(idx * 0.4 + seq * 0.35);
        ctx.fillStyle = `rgba(56, 189, 248, ${(Math.max(0.06, Math.min(1, p)) * 0.42).toFixed(2)})`;
        ctx.fillRect(c * cw + 1, r * ch + 1, cw - 2, ch - 2);
      }
    }
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i < 64; i += 1) {
      const x = (i / 63) * W;
      const s = wave.length === 64 ? wave[i] : Math.sin(i * 0.3 + seq * 0.45) * 0.58;
      const y = H * 0.5 - s * (H * 0.32);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    const fbH = fb0Frame?.height ?? displayMeta.height;
    const stripY = Math.round((dmaRow / Math.max(1, fbH)) * H);
    const stripH = Math.max(4, Math.round((16 / Math.max(1, fbH)) * H));
    ctx.fillStyle = 'rgba(251, 191, 36, 0.24)';
    ctx.fillRect(0, stripY, W, stripH);
    ctx.strokeStyle = '#fbbf24';
    ctx.strokeRect(0.5, stripY + 0.5, W - 1, stripH);
  }, [dmaRow, displayMeta.height, fb0Frame, fbMode, seq]);

  const filteredPackets = useMemo(
    () => (logFilter === 'ALL' ? packets : packets.filter((p) => p.kind === logFilter)),
    [logFilter, packets]
  );

  const filteredCatalog = useMemo(() => {
    if (!showAllCatalog) return [];
    const q = catalogQuery.trim().toLowerCase();
    return QT_ELEMENT_CATALOG.filter((item) => {
      if (!q) return true;
      return (
        item.qtClass.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    }).slice(0, 24);
  }, [catalogQuery, showAllCatalog]);

  return (
    <div className="flex flex-col gap-2">
      {/* 1. Header & Handler Step Clock Controls */}
      <div className="flex flex-col gap-1.5 rounded border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="flex items-center justify-between font-mono text-[9.5px]">
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            Qt&lt;T&gt; · {widgets.length} el · {handlers.length} hdl
          </span>
          <button
            type="button"
            onClick={onOpenFullQt}
            className="inline-flex items-center gap-0.5 rounded border border-slate-200 px-1.5 py-0.5 text-[8.5px] font-semibold text-sky-700 hover:bg-sky-50 dark:border-slate-700 dark:text-sky-300 dark:hover:bg-sky-500/10"
          >
            <span>Editor</span>
            <ExternalLink className="h-2.5 w-2.5" />
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setAutoRun((r) => !r)}
            className={`inline-flex flex-1 items-center justify-center gap-1 rounded px-2 py-1 text-[10.5px] font-semibold text-white ${
              autoRun ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {autoRun ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            <span>{autoRun ? 'Pause' : 'Run'}</span>
          </button>
          <button
            type="button"
            onClick={handleStepHandler}
            className="inline-flex items-center justify-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <StepForward className="h-3 w-3" />
            <span>Step</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAutoRun(false);
              setSeq(0);
              setDmaRow(0);
              setActiveWidgetId(null);
              setPackets([]);
              onResetFsm();
            }}
            aria-label="Reset Qt Handler Debugger"
            className="inline-flex items-center justify-center rounded border border-slate-200 bg-white px-1.5 py-1 text-[10.5px] text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-1 font-mono text-[9px]">
          <div className="flex items-center gap-0.5">
            {SPEED_OPTIONS.map((opt) => (
              <button
                key={opt.ms}
                type="button"
                onClick={() => setTickMs(opt.ms)}
                className={`rounded px-1.5 py-0.5 font-semibold ${
                  tickMs === opt.ms
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <span className="text-slate-500 tabular-nums dark:text-slate-400">
            #{seq} · {fsmStateId} · R{dmaRow}
          </span>
        </div>
      </div>

      {/* 2. Live Screen + /dev/fb Preview */}
      <div className="rounded border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="mb-1 flex items-center justify-between gap-1">
          <span className="inline-flex items-center gap-1 text-[9.5px] font-semibold text-slate-700 dark:text-slate-200">
            <Monitor className="h-3 w-3 text-emerald-500" />
            <span>Screen /dev/fb</span>
          </span>
          <div className="flex items-center gap-0.5 rounded bg-slate-100 p-0.5 font-mono text-[8.5px] dark:bg-slate-900">
            {(['fb1', 'fb0', 'mix'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setFbMode(m)}
                className={`rounded px-1.5 py-0.5 font-semibold uppercase ${
                  fbMode === m
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 hover:bg-slate-200 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1">
          {(fbMode === 'fb0' || fbMode === 'mix') && (
            <div className="overflow-hidden rounded border border-slate-700 bg-slate-950">
              <canvas ref={fb0CanvasRef} width={224} height={60} className="block h-[60px] w-full" />
              <div className="flex items-center justify-between bg-slate-900/95 px-1.5 py-0.5 font-mono text-[8px] text-slate-300 tabular-nums">
                <span>/dev/fb0 · {displayMeta.width}×{displayMeta.height}</span>
                <span>{((fb0Frame?.bufferBytes ?? 0) / 1024).toFixed(1)}KB · {(fb0Frame?.checksumHex ?? checksumHex).slice(0, 6)}</span>
              </div>
            </div>
          )}

          {(fbMode === 'fb1' || fbMode === 'mix') && (
            <div className="flex justify-center overflow-auto rounded border border-slate-700 bg-slate-950 p-1">
              <div className="origin-top scale-[0.86]">
                <QtAppSurface
                  config={config}
                  appName={appName}
                  widgets={widgets}
                  handlers={handlers}
                  fsmStateId={fsmStateId}
                  displayValue={displayValue}
                  lastTrace={lastTrace}
                  onCalcDigit={onCalcDigit}
                  onCalcOp={onCalcOp}
                  onCalcClear={onCalcClear}
                  onCalcNeg={onCalcNeg}
                  onCalcEquals={onCalcEquals}
                  onCustomLispEval={(expr, out, err) => {
                    onCustomLispEval(expr, out, err);
                    const nextSeq = seq + 1;
                    setSeq(nextSeq);
                    appendPacket({
                      seq: nextSeq,
                      kind: 'LISP',
                      widgetId: 'repl',
                      qtClass: 'Qt<T>',
                      expr,
                      value: err ? err : out.join(' ') || '()',
                      fbCrc,
                      ok: !err,
                    });
                  }}
                  onUpdateWidgetValue={(id, val) => {
                    onUpdateWidgetValue(id, val);
                    const w = widgets.find((it) => it.id === id);
                    if (w) {
                      setActiveWidgetId(w.id);
                      const nextSeq = seq + 1;
                      setSeq(nextSeq);
                      appendPacket({
                        seq: nextSeq,
                        kind: 'CHANGE',
                        widgetId: w.label || w.id,
                        qtClass: w.qtClass,
                        expr: w.action || '(set!)',
                        value: val,
                        fbCrc,
                        ok: true,
                      });
                    }
                  }}
                  onTriggerWidgetEvent={(id, ev) => {
                    const ok = onTriggerWidgetEvent(id, ev);
                    const w = widgets.find((it) => it.id === id);
                    if (w) {
                      setActiveWidgetId(w.id);
                      const nextSeq = seq + 1;
                      setSeq(nextSeq);
                      appendPacket({
                        seq: nextSeq,
                        kind: ev === 'onToggle' ? 'TOGGLE' : ev === 'onChange' ? 'CHANGE' : 'CLICK',
                        widgetId: w.label || w.id,
                        qtClass: w.qtClass,
                        expr: w.action || `(${ev})`,
                        value: w.value || displayValue,
                        fbCrc,
                        ok,
                      });
                    }
                    return ok;
                  }}
                  onSimulateVirtualStep={onSimulateVirtualStep}
                />
              </div>
            </div>
          )}
          <div className="flex items-center justify-between font-mono text-[8px] text-slate-500 tabular-nums dark:text-slate-400">
            <span>/dev/fb1 · {fb1Frame?.bpp ?? 16}bpp · {((fb1Frame?.bufferBytes ?? 0) / 1024).toFixed(1)}KB</span>
            <span>CRC {fbCrc.slice(0, 6)}</span>
          </div>
        </div>
      </div>

      {/* 3. Live Elements & Handler Binding Rack */}
      <div className="rounded border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="mb-1 flex items-center justify-between gap-1">
          <span className="inline-flex items-center gap-1 text-[9.5px] font-semibold text-slate-700 dark:text-slate-200">
            <Layers className="h-3 w-3 text-sky-500" />
            <span>Elements ({widgets.length})</span>
          </span>
          <button
            type="button"
            onClick={() => setShowAllCatalog((v) => !v)}
            className="rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[8.5px] font-semibold text-sky-700 hover:bg-sky-50 dark:border-slate-700 dark:text-sky-300 dark:hover:bg-sky-500/10"
          >
            {showAllCatalog ? 'Placed Only' : 'Test All'}
          </button>
        </div>

        <div className="flex max-h-48 flex-col gap-1 overflow-y-auto pr-0.5">
          {widgets.map((w) => {
            const bound = getHandlersForWidget(handlers, w.id);
            const isActive = activeWidgetId === w.id;
            return (
              <div
                key={w.id}
                className={`flex flex-col gap-1 rounded border p-1 transition-colors ${
                  isActive
                    ? 'border-sky-400 bg-sky-500/10'
                    : 'border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/60'
                }`}
              >
                <div className="h-11 w-full">
                  <QtWidgetFace
                    widget={w}
                    displayValue={w.value || displayValue}
                    interactive
                    compact
                    hasClickHandler={bound.length > 0 || Boolean(w.action)}
                    onValueChange={(nextVal) => {
                      onUpdateWidgetValue(w.id, nextVal);
                      fireWidgetHandler(w, 'CHANGE', 'onChange', nextVal);
                    }}
                    onButtonClick={() => fireWidgetHandler(w, 'CLICK', 'onClick')}
                  />
                </div>
                <div className="flex items-center justify-between gap-1 font-mono text-[8px]">
                  <span className="min-w-0 flex-1 truncate text-slate-500 dark:text-slate-400">
                    {w.qtClass} · {summarizeHandler(bound[0]) || w.action || '(unbound)'}
                  </span>
                  <button
                    type="button"
                    onClick={() => fireWidgetHandler(w, 'CLICK', 'onClick')}
                    className="inline-flex shrink-0 items-center gap-0.5 rounded bg-sky-600 px-1.5 py-0.5 font-semibold text-white hover:bg-sky-700"
                  >
                    <Zap className="h-2.5 w-2.5" />
                    <span>Fire</span>
                  </button>
                </div>
              </div>
            );
          })}
          {widgets.length === 0 && !showAllCatalog && (
            <div className="rounded bg-slate-50 p-2 text-center font-mono text-[9px] text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
              No Qt&lt;T&gt; elements yet — click <span className="font-semibold text-sky-600 dark:text-sky-400">Test All</span> to preview any element.
            </div>
          )}
        </div>

        {showAllCatalog && (
          <div className="mt-1.5 flex flex-col gap-1 border-t border-slate-200 pt-1.5 dark:border-slate-800">
            <input
              type="text"
              value={catalogQuery}
              onChange={(e) => setCatalogQuery(e.target.value)}
              placeholder="Search 107 Qt<T> elements (dial, table, chart...)"
              className="w-full rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[9.5px] text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <div className="flex max-h-44 flex-col gap-1 overflow-y-auto pr-0.5">
              {filteredCatalog.map((item) => {
                const curVal = hotValues[item.qtClass] ?? item.defaultValue;
                const synth = makeCatalogPreviewWidget(item, curVal);
                return (
                  <div
                    key={item.qtClass}
                    className="flex flex-col gap-0.5 rounded border border-slate-200 bg-slate-50/70 p-1 dark:border-slate-800 dark:bg-slate-900/60"
                  >
                    <div className="h-12 w-full">
                      <QtWidgetFace
                        widget={synth}
                        displayValue={curVal}
                        interactive
                        compact
                        onValueChange={(nextVal) => {
                          setHotValues((prev) => ({ ...prev, [item.qtClass]: nextVal }));
                          const nextSeq = seq + 1;
                          setSeq(nextSeq);
                          appendPacket({
                            seq: nextSeq,
                            kind: 'CHANGE',
                            widgetId: item.defaultLabel,
                            qtClass: item.qtClass,
                            expr: item.defaultAction || `(${item.qtClass.toLowerCase()})`,
                            value: nextVal,
                            fbCrc,
                            ok: true,
                          });
                        }}
                        onButtonClick={() => {
                          const nextSeq = seq + 1;
                          setSeq(nextSeq);
                          appendPacket({
                            seq: nextSeq,
                            kind: 'CLICK',
                            widgetId: item.defaultLabel,
                            qtClass: item.qtClass,
                            expr: item.defaultAction || '(click)',
                            value: curVal,
                            fbCrc,
                            ok: true,
                          });
                        }}
                      />
                    </div>
                    <div className="font-mono text-[7.5px] text-slate-400">
                      {item.qtClass} · {item.category}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 4. Step-by-Step Handler Dispatch Log */}
      <div className="rounded border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="mb-1 flex items-center justify-between gap-1">
          <span className="inline-flex items-center gap-1 text-[9.5px] font-semibold text-slate-700 dark:text-slate-200">
            <Activity className="h-3 w-3 text-violet-500" />
            <span>Handlers ({filteredPackets.length})</span>
          </span>
          <button
            type="button"
            onClick={onResetFsm}
            className="font-mono text-[8.5px] text-sky-600 hover:underline dark:text-sky-400"
          >
            Reset FSM
          </button>
        </div>

        <div className="mb-1 flex flex-wrap gap-0.5 font-mono text-[8px]">
          {LOG_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setLogFilter(f)}
              className={`rounded px-1 py-0.5 font-semibold ${
                logFilter === f
                  ? 'bg-slate-800 text-white dark:bg-sky-500 dark:text-slate-950'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-900 dark:text-slate-400'
              }`}
            >
              {f}
            </button>
          ))}
        </div>

        <div className="flex max-h-24 flex-col gap-0.5 overflow-y-auto font-mono text-[8.5px] tabular-nums">
          {filteredPackets.length === 0 ? (
            <div className="text-slate-400">
              {lastTrace || 'Click Step, Run, or Fire to trace Qt<T> handlers.'}
            </div>
          ) : (
            filteredPackets.map((p) => (
              <div
                key={p.id}
                className={`truncate rounded-xs px-1 py-0.5 ${
                  p.ok
                    ? 'bg-slate-50 text-slate-700 dark:bg-slate-900/70 dark:text-slate-300'
                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                }`}
                title={`[#${p.seq}] ${p.kind} ${p.widgetId}(${p.qtClass}) -> ${p.expr} = ${p.value} (crc=${p.fbCrc})`}
              >
                <span className="text-slate-400">#{p.seq}</span>{' '}
                <span className="font-bold text-violet-600 dark:text-violet-400">{p.kind}</span>{' '}
                <span className="font-semibold">{p.widgetId}</span>→{p.expr}
              </div>
            ))
          )}
        </div>
      </div>

      {/* 5. Footer Quick Actions */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={onOpenAddModal}
          className="rounded border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
        >
          Add Qt / Sensor
        </button>
        <button
          type="button"
          onClick={onOpenHttp}
          className="rounded border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
        >
          HTTP Server
        </button>
      </div>
    </div>
  );
}
