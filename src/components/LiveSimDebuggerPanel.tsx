import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Cpu,
  Download,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  StepForward,
  Zap,
} from 'lucide-react';
import { getEsp32Chip, getEsp32Profile, type Esp32BoardConfig } from '../engine/esp32s3';
import type { Fb0FrameData } from '../engine/esp32_ide';
import type { Fb1FrameData } from '../engine/qt_fb1';
import {
  CQNL_NATIVE_BINDINGS,
  validateWidgetPins,
  type CqnlNativeBinding,
} from '../engine/cqnl_native';
import type { HandlerEventType, QtLispHandler } from '../engine/lisp_handlers';
import type { QtCanvasWidget } from '../engine/qt_wysiwyg';
import type { VirtualInteractionVerb } from '../engine/sensor_handlers';
import type { CalcOp } from '../engine/ui_hwa';
import { QtAppSurface } from './QtAppSurface';
import { QtWidgetFace } from './QtWidgetRenderer';

export type SignalBusKind = 'ALL' | 'GPIO' | 'I2C' | 'SPI' | 'ADC' | 'UART' | 'FB' | 'VM';

export interface SignalPacket {
  id: number;
  tick: number;
  bus: Exclude<SignalBusKind, 'ALL'>;
  partId: string;
  pins: number[];
  value: string;
  lispExpr: string;
  cycles: number;
  fbCrc: string;
  level: 'ok' | 'warn';
}

interface LiveSimDebuggerPanelProps {
  config: Esp32BoardConfig;
  appName: string;
  widgets: QtCanvasWidget[];
  handlers: QtLispHandler[];
  fsmStateId: string;
  displayValue: string;
  lastTrace: string;
  vmCycles: number;
  vmHeapLen: number;
  vmHalted: boolean;
  vmError: string | null;
  vmOutput: string[];
  compiledError: string | null;
  liveResultText: string;
  fireLog: string[];
  flashFileCount: number;
  checksumHex: string;
  fb0Frame?: Fb0FrameData;
  fb1Frame?: Fb1FrameData;
  onRunVm: () => void;
  onStepVm: () => void;
  onResetVm: () => void;
  onResetFsm: () => void;
  onDownloadZip: () => void;
  onUpdateWidgetValue: (widgetId: string, value: string) => void;
  onTriggerWidgetEvent: (widgetId: string, event: HandlerEventType) => boolean;
  onSimulateVirtualStep: (widgetId: string, verb?: VirtualInteractionVerb) => string | null;
  onCalcDigit: (digit: string) => void;
  onCalcOp: (op: CalcOp) => void;
  onCalcClear: () => void;
  onCalcNeg: () => void;
  onCalcEquals: () => void;
  onCustomLispEval: (expr: string, output: string[], error: string | null) => void;
  onStepEpoch?: () => void;
}

function classifyBus(hwInterface?: string, partId?: string): Exclude<SignalBusKind, 'ALL'> {
  const s = `${hwInterface ?? ''} ${partId ?? ''}`.toLowerCase();
  if (s.includes('i2c')) return 'I2C';
  if (s.includes('spi') || s.includes('qspi')) return 'SPI';
  if (s.includes('adc')) return 'ADC';
  if (s.includes('uart') || s.includes('gps')) return 'UART';
  return 'GPIO';
}

function makeSyntheticSensorWidget(b: CqnlNativeBinding, value: string): QtCanvasWidget {
  return {
    id: `hot_${b.partId}`,
    qtClass: b.qtClass,
    label: b.defaultLabel,
    x: 4,
    y: 4,
    w: 112,
    h: 52,
    action: `(${b.lispSymbol} ${b.defaultPins.slice(0, 2).join(' ') || '0'})`,
    value,
    color: b.defaultColor,
    partId: b.partId,
    hwInterface: b.hwInterface,
    pins: [...b.defaultPins],
    unit: b.unit,
  };
}

const SPEED_OPTIONS = [
  { label: '1Hz', ms: 1000 },
  { label: '2Hz', ms: 500 },
  { label: '5Hz', ms: 200 },
] as const;

const BUS_FILTERS: SignalBusKind[] = ['ALL', 'GPIO', 'I2C', 'SPI', 'ADC', 'UART', 'FB', 'VM'];

export function LiveSimDebuggerPanel({
  config,
  appName,
  widgets,
  handlers,
  fsmStateId,
  displayValue,
  lastTrace,
  vmCycles,
  vmHeapLen,
  vmHalted,
  vmError,
  vmOutput,
  compiledError,
  liveResultText,
  fireLog,
  flashFileCount,
  checksumHex,
  fb0Frame,
  fb1Frame,
  onRunVm,
  onStepVm,
  onResetVm,
  onResetFsm,
  onDownloadZip,
  onUpdateWidgetValue,
  onTriggerWidgetEvent,
  onSimulateVirtualStep,
  onCalcDigit,
  onCalcOp,
  onCalcClear,
  onCalcNeg,
  onCalcEquals,
  onCustomLispEval,
  onStepEpoch,
}: LiveSimDebuggerPanelProps) {
  const chip = useMemo(() => getEsp32Chip(config.chip), [config.chip]);
  const displayMeta = useMemo(() => getEsp32Profile(config.profile), [config.profile]);

  const [autoRunning, setAutoRunning] = useState(false);
  const [tickMs, setTickMs] = useState<number>(500);
  const [tick, setTick] = useState(0);
  const [dmaRow, setDmaRow] = useState(0);
  const [fbMode, setFbMode] = useState<'fb0' | 'fb1' | 'mix'>('mix');
  const [showAllCatalog, setShowAllCatalog] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [busFilter, setBusFilter] = useState<SignalBusKind>('ALL');
  const [activePins, setActivePins] = useState<number[]>([]);
  const [hotValues, setHotValues] = useState<Record<string, string>>({});
  const [packets, setPackets] = useState<SignalPacket[]>([]);
  const packetSeq = useRef(1);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeTimerRef = useRef<number | null>(null);

  const sensorWidgets = useMemo(
    () =>
      widgets.filter(
        (w) =>
          Boolean(w.partId) ||
          w.qtClass.includes('Sensor') ||
          w.qtClass === 'QPotentiometerDial' ||
          w.qtClass === 'QJoystickInput' ||
          w.qtClass === 'QHardwareButton' ||
          w.qtClass === 'QRotaryEncoder' ||
          w.qtClass === 'QPowerMonitor' ||
          w.qtClass === 'QLoadCellSensor' ||
          w.qtClass === 'QAdc16Sensor'
      ),
    [widgets]
  );

  // Pin ownership map for the live GPIO board strip
  const pinMap = useMemo(() => {
    const owners = new Map<number, string[]>();
    const pushOwner = (pin: number, label: string) => {
      if (pin < 0 || pin > chip.maxGpio) return;
      const list = owners.get(pin) ?? [];
      list.push(label);
      owners.set(pin, list);
    };
    const displayPins = new Set<number>(Object.values(config.pins).filter((v): v is number => typeof v === 'number' && v >= 0));
    displayPins.forEach((p) => pushOwner(p, 'DISP'));
    for (const w of widgets) {
      if (w.pins?.length) {
        w.pins.forEach((p) => pushOwner(p, w.partId || w.label));
      }
    }
    return { owners, displayPins };
  }, [chip.maxGpio, config.pins, widgets]);

  const pinConflictCount = useMemo(() => {
    let conflicts = 0;
    pinMap.owners.forEach((list) => {
      if (list.length > 1) conflicts += 1;
    });
    return conflicts;
  }, [pinMap]);

  const pulsePins = (pins: number[]) => {
    setActivePins(pins);
    if (activeTimerRef.current) window.clearTimeout(activeTimerRef.current);
    activeTimerRef.current = window.setTimeout(() => setActivePins([]), 380);
  };

  useEffect(() => {
    return () => {
      if (activeTimerRef.current) window.clearTimeout(activeTimerRef.current);
    };
  }, []);

  const appendPacket = (pkt: Omit<SignalPacket, 'id'>) => {
    const next: SignalPacket = { ...pkt, id: packetSeq.current++ };
    setPackets((prev) => [next, ...prev].slice(0, 60));
  };

  const handleStepSignal = (source: 'auto' | 'manual' = 'manual') => {
    const nextTick = tick + 1;
    setTick(nextTick);
    const maxRow = Math.max(16, (fb0Frame?.height ?? displayMeta.height) - 16);
    const nextDma = (dmaRow + 16) % maxRow;
    setDmaRow(nextDma);

    // Step VM & optionally epoch
    onStepVm();
    onStepEpoch?.();

    const fbCrc = (fb1Frame?.checksumHex || fb0Frame?.checksumHex || checksumHex || '0000').slice(0, 8);

    // Sample one placed sensor round-robin on each signal tick
    if (sensorWidgets.length > 0) {
      const target = sensorWidgets[(nextTick - 1) % sensorWidgets.length];
      const pins = target.pins ?? [];
      pulsePins(pins);
      const bus = classifyBus(target.hwInterface, target.partId);
      const audit = pins.length ? validateWidgetPins(pins) : { isSafe: true };
      const traced = onSimulateVirtualStep(target.id);
      appendPacket({
        tick: nextTick,
        bus,
        partId: target.partId || target.label,
        pins,
        value: traced ?? target.value,
        lispExpr: target.action || '(read)',
        cycles: vmCycles + 1,
        fbCrc,
        level: audit.isSafe ? 'ok' : 'warn',
      });
    } else if (source === 'manual') {
      appendPacket({
        tick: nextTick,
        bus: 'VM',
        partId: 'esp32_vm',
        pins: [],
        value: fsmStateId,
        lispExpr: '(step-vm)',
        cycles: vmCycles + 1,
        fbCrc,
        level: vmError || compiledError ? 'warn' : 'ok',
      });
    }

    // Every 4th tick log a framebuffer DMA flush packet
    if (nextTick % 4 === 0 || source === 'manual') {
      appendPacket({
        tick: nextTick,
        bus: 'FB',
        partId: fbMode === 'fb0' ? '/dev/fb0' : '/dev/fb1',
        pins: Array.from(pinMap.displayPins).slice(0, 3),
        value: `row:${nextDma}..${nextDma + 16}`,
        lispExpr: '(dma-flush-16)',
        cycles: vmCycles + 1,
        fbCrc,
        level: 'ok',
      });
    }
  };

  useEffect(() => {
    if (!autoRunning) return;
    const id = window.setInterval(() => handleStepSignal('auto'), tickMs);
    return () => window.clearInterval(id);
  });

  // Render live /dev/fb0 canvas with DMA 16-row scanline overlay
  useEffect(() => {
    if (fbMode === 'fb1') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    ctx.fillStyle = '#020617';
    ctx.fillRect(0, 0, W, H);

    // 8x8 Q16 patch grid from fb0Frame or deterministic tick wave
    const patches = fb0Frame?.patches64 ?? [];
    const wave = fb0Frame?.wave64 ?? [];
    const cw = W / 8;
    const ch = H / 8;
    for (let r = 0; r < 8; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        const idx = r * 8 + c;
        const p = patches.length === 64 ? patches[idx] : 0.25 + 0.35 * Math.sin(idx * 0.4 + tick * 0.35);
        const v = Math.max(0.05, Math.min(1, p));
        ctx.fillStyle = `rgba(14, 165, 233, ${(v * 0.48).toFixed(2)})`;
        ctx.fillRect(c * cw + 1, r * ch + 1, cw - 2, ch - 2);
      }
    }

    // Center waveform
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const len = 64;
    for (let i = 0; i < len; i += 1) {
      const x = (i / (len - 1)) * W;
      const sample = wave.length === 64 ? wave[i] : Math.sin(i * 0.32 + tick * 0.45) * 0.6;
      const y = H * 0.5 - sample * (H * 0.34);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Active 16-row DMA strip scanline bar
    const fbH = fb0Frame?.height ?? displayMeta.height;
    const stripY = Math.round((dmaRow / Math.max(1, fbH)) * H);
    const stripH = Math.max(4, Math.round((16 / Math.max(1, fbH)) * H));
    ctx.fillStyle = 'rgba(251, 191, 36, 0.22)';
    ctx.fillRect(0, stripY, W, stripH);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, stripY + 0.5, W - 1, stripH);
  }, [dmaRow, displayMeta.height, fb0Frame, fbMode, tick]);

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return CQNL_NATIVE_BINDINGS.filter((b) => {
      if (b.hwKind === 'network') return false;
      if (!q) return true;
      return (
        b.partId.toLowerCase().includes(q) ||
        b.defaultLabel.toLowerCase().includes(q) ||
        b.qtClass.toLowerCase().includes(q)
      );
    }).slice(0, showAllCatalog ? 24 : 0);
  }, [catalogSearch, showAllCatalog]);

  const filteredPackets = useMemo(
    () => (busFilter === 'ALL' ? packets : packets.filter((p) => p.bus === busFilter)),
    [busFilter, packets]
  );

  const gpioIndices = useMemo(
    () => Array.from({ length: Math.min(48, chip.maxGpio + 1) }, (_, i) => i),
    [chip.maxGpio]
  );

  return (
    <div className="flex flex-col gap-2">
      {/* 1. Signal Clock & Step Controls */}
      <div className="flex flex-col gap-1.5 rounded border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              if (!autoRunning) onRunVm();
              setAutoRunning((r) => !r);
            }}
            className={`inline-flex flex-1 items-center justify-center gap-1 rounded px-2 py-1 text-[10.5px] font-semibold text-white ${
              autoRunning ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700'
            }`}
          >
            {autoRunning ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            <span>{autoRunning ? 'Pause' : 'Run'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleStepSignal('manual')}
            className="inline-flex items-center justify-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[10.5px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <StepForward className="h-3 w-3" />
            <span>Step</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setAutoRunning(false);
              setTick(0);
              setDmaRow(0);
              setPackets([]);
              setActivePins([]);
              onResetVm();
            }}
            aria-label="Reset Live Simulator"
            className="inline-flex items-center justify-center rounded border border-slate-200 bg-white px-1.5 py-1 text-[10.5px] text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-1 font-mono text-[9.5px]">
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
            t={tick} · {vmHalted ? 'HALT' : autoRunning ? 'RUN' : 'RDY'}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1 font-mono text-[9.5px]">
          <div className="rounded bg-slate-50 px-1.5 py-1 dark:bg-slate-900/70">
            <div className="text-[8px] text-slate-400">CYC</div>
            <div className="font-bold tabular-nums">{vmCycles}</div>
          </div>
          <div className="rounded bg-slate-50 px-1.5 py-1 dark:bg-slate-900/70">
            <div className="text-[8px] text-slate-400">HEAP</div>
            <div className="font-bold tabular-nums">{vmHeapLen}</div>
          </div>
          <div className="rounded bg-slate-50 px-1.5 py-1 dark:bg-slate-900/70">
            <div className="text-[8px] text-slate-400">DMA</div>
            <div className="font-bold text-amber-600 tabular-nums dark:text-amber-300">R{dmaRow}</div>
          </div>
          <div className="rounded bg-slate-50 px-1.5 py-1 dark:bg-slate-900/70">
            <div className="text-[8px] text-slate-400">FSM</div>
            <div className="truncate font-bold text-sky-700 dark:text-sky-300">{fsmStateId}</div>
          </div>
        </div>
      </div>

      {/* 2. Live Board & GPIO Pinout Map */}
      <div className="rounded border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="mb-1 flex items-center justify-between text-[9.5px] font-semibold">
          <span className="inline-flex items-center gap-1 text-slate-700 dark:text-slate-200">
            <Cpu className="h-3 w-3 text-sky-500" />
            <span>{chip.short} GPIO Map</span>
          </span>
          <span
            className={`font-mono text-[9px] tabular-nums ${
              pinConflictCount > 0 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {pinConflictCount > 0 ? `${pinConflictCount} conflict` : `${chip.arch.split(' ')[0]} · OK`}
          </span>
        </div>
        <div className="grid grid-cols-10 gap-0.5 font-mono text-[8px] tabular-nums">
          {gpioIndices.map((gp) => {
            const owners = pinMap.owners.get(gp) ?? [];
            const isActive = activePins.includes(gp);
            const isConflict = owners.length > 1;
            const isDisp = pinMap.displayPins.has(gp);
            const isFlash = chip.flashPins.includes(gp);
            const isStrap = chip.strappingPins.includes(gp);
            const isUsb = chip.usbPins.includes(gp);
            const cls = isActive
              ? 'bg-emerald-400 text-slate-950 font-bold ring-1 ring-emerald-200'
              : isConflict
                ? 'bg-rose-500/85 text-white font-bold'
                : isDisp
                  ? 'bg-sky-600/85 text-white'
                  : owners.length > 0
                    ? 'bg-violet-600/80 text-white'
                    : isFlash
                      ? 'bg-slate-300 text-slate-600 dark:bg-slate-700 dark:text-slate-400'
                      : isUsb
                        ? 'bg-cyan-500/30 text-cyan-800 dark:text-cyan-200'
                        : isStrap
                          ? 'bg-amber-500/30 text-amber-800 dark:text-amber-200'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800/80 dark:text-slate-400';
            const title = `GPIO ${gp}${owners.length ? ` · ${owners.join(', ')}` : isFlash ? ' · Flash' : isUsb ? ' · USB' : isStrap ? ' · Strapping' : ' · Free'}`;
            return (
              <div
                key={gp}
                title={title}
                className={`flex h-4 items-center justify-center rounded-[2px] transition-colors ${cls}`}
              >
                {gp}
              </div>
            );
          })}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[8px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-xs bg-sky-600" />DISP</span>
          <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-xs bg-violet-600" />SENS</span>
          <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-xs bg-emerald-400" />SIG</span>
          <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-xs bg-amber-500/60" />STRAP</span>
          <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-xs bg-rose-500" />CONF</span>
        </div>
      </div>

      {/* 3. Live Screen & /dev/fb Framebuffer Preview */}
      <div className="rounded border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="mb-1 flex items-center justify-between gap-1">
          <span className="inline-flex items-center gap-1 text-[9.5px] font-semibold text-slate-700 dark:text-slate-200">
            <Monitor className="h-3 w-3 text-emerald-500" />
            <span>Screen /dev/fb</span>
          </span>
          <div className="flex items-center gap-0.5 rounded bg-slate-100 p-0.5 font-mono text-[8.5px] dark:bg-slate-900">
            {(['fb0', 'fb1', 'mix'] as const).map((m) => (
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
            <div className="relative overflow-hidden rounded border border-slate-700 bg-slate-950">
              <canvas ref={canvasRef} width={224} height={68} className="block h-[68px] w-full" />
              <div className="flex items-center justify-between bg-slate-900/95 px-1.5 py-0.5 font-mono text-[8px] text-slate-300 tabular-nums">
                <span>/dev/fb0 · {displayMeta.width}×{displayMeta.height}</span>
                <span>{((fb0Frame?.bufferBytes ?? 0) / 1024).toFixed(1)}KB · {(fb0Frame?.checksumHex ?? checksumHex).slice(0, 6)}</span>
              </div>
            </div>
          )}

          {(fbMode === 'fb1' || fbMode === 'mix') && (
            <div className="max-h-44 overflow-auto rounded border border-slate-700 bg-slate-950 p-1">
              <div className="origin-top-left scale-[0.78] w-[128%]">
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
                  onCustomLispEval={onCustomLispEval}
                  onUpdateWidgetValue={(id, val) => {
                    onUpdateWidgetValue(id, val);
                    const w = widgets.find((it) => it.id === id);
                    if (w) {
                      pulsePins(w.pins ?? []);
                      appendPacket({
                        tick: tick + 1,
                        bus: classifyBus(w.hwInterface, w.partId),
                        partId: w.partId || w.label,
                        pins: w.pins ?? [],
                        value: val,
                        lispExpr: w.action || '(set!)',
                        cycles: vmCycles,
                        fbCrc: (fb1Frame?.checksumHex ?? checksumHex).slice(0, 8),
                        level: 'ok',
                      });
                    }
                  }}
                  onTriggerWidgetEvent={onTriggerWidgetEvent}
                  onSimulateVirtualStep={onSimulateVirtualStep}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 4. Live Sensors Rack (Unique Qt<T> faces) */}
      <div className="rounded border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="mb-1 flex items-center justify-between gap-1">
          <span className="inline-flex items-center gap-1 text-[9.5px] font-semibold text-slate-700 dark:text-slate-200">
            <Zap className="h-3 w-3 text-amber-500" />
            <span>Sensors ({sensorWidgets.length})</span>
          </span>
          <button
            type="button"
            onClick={() => setShowAllCatalog((v) => !v)}
            className="rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[8.5px] font-semibold text-sky-700 hover:bg-sky-50 dark:border-slate-700 dark:text-sky-300 dark:hover:bg-sky-500/10"
          >
            {showAllCatalog ? 'Placed Only' : 'Test All'}
          </button>
        </div>

        {sensorWidgets.length === 0 && !showAllCatalog ? (
          <div className="rounded bg-slate-50 p-2 text-center font-mono text-[9.5px] text-slate-500 dark:bg-slate-900/60 dark:text-slate-400">
            No sensors placed yet — click <span className="font-semibold text-sky-600 dark:text-sky-400">Test All</span> to hot-simulate any module.
          </div>
        ) : (
          <div className="flex max-h-44 flex-col gap-1 overflow-y-auto pr-0.5">
            {sensorWidgets.map((w) => (
              <div
                key={w.id}
                className="flex flex-col gap-1 rounded border border-slate-200/80 bg-slate-50/70 p-1 dark:border-slate-800 dark:bg-slate-900/60"
              >
                <div className="h-12 w-full">
                  <QtWidgetFace
                    widget={w}
                    displayValue={w.value}
                    interactive
                    compact
                    onValueChange={(nextVal) => {
                      onUpdateWidgetValue(w.id, nextVal);
                      pulsePins(w.pins ?? []);
                      appendPacket({
                        tick: tick + 1,
                        bus: classifyBus(w.hwInterface, w.partId),
                        partId: w.partId || w.label,
                        pins: w.pins ?? [],
                        value: nextVal,
                        lispExpr: w.action || '(read)',
                        cycles: vmCycles,
                        fbCrc: (fb1Frame?.checksumHex ?? checksumHex).slice(0, 8),
                        level: 'ok',
                      });
                    }}
                    onButtonClick={() => {
                      onTriggerWidgetEvent(w.id, 'onClick');
                      pulsePins(w.pins ?? []);
                    }}
                  />
                </div>
                <div className="flex items-center justify-between font-mono text-[8px] text-slate-500 dark:text-slate-400">
                  <span className="truncate">{w.partId || w.qtClass} · GP{w.pins?.join(',') || '-'}</span>
                  <button
                    type="button"
                    onClick={() => {
                      pulsePins(w.pins ?? []);
                      const val = onSimulateVirtualStep(w.id) ?? w.value;
                      onStepVm();
                      appendPacket({
                        tick: tick + 1,
                        bus: classifyBus(w.hwInterface, w.partId),
                        partId: w.partId || w.label,
                        pins: w.pins ?? [],
                        value: val,
                        lispExpr: w.action || '(pulse-vm)',
                        cycles: vmCycles + 1,
                        fbCrc: (fb1Frame?.checksumHex ?? checksumHex).slice(0, 8),
                        level: 'ok',
                      });
                    }}
                    className="shrink-0 rounded bg-sky-600 px-1.5 py-0.5 font-semibold text-white hover:bg-sky-700"
                  >
                    Pulse→VM
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {showAllCatalog && (
          <div className="mt-1.5 flex flex-col gap-1 border-t border-slate-200 pt-1.5 dark:border-slate-800">
            <input
              type="text"
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder="Filter sensor catalog (dht, imu, vl53, ina...)"
              className="w-full rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[9.5px] text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <div className="flex max-h-40 flex-col gap-1 overflow-y-auto pr-0.5">
              {filteredCatalog.map((b) => {
                const curVal = hotValues[b.partId] ?? b.defaultValue;
                const synth = makeSyntheticSensorWidget(b, curVal);
                return (
                  <div
                    key={b.partId}
                    className="flex flex-col gap-0.5 rounded border border-slate-200 bg-slate-50/70 p-1 dark:border-slate-800 dark:bg-slate-900/60"
                  >
                    <div className="h-12 w-full">
                      <QtWidgetFace
                        widget={synth}
                        displayValue={curVal}
                        interactive
                        compact
                        onValueChange={(nextVal) => {
                          setHotValues((prev) => ({ ...prev, [b.partId]: nextVal }));
                          pulsePins([...b.defaultPins]);
                          appendPacket({
                            tick: tick + 1,
                            bus: classifyBus(b.hwInterface, b.partId),
                            partId: b.partId,
                            pins: [...b.defaultPins],
                            value: nextVal,
                            lispExpr: `(${b.lispSymbol})`,
                            cycles: vmCycles,
                            fbCrc: (fb1Frame?.checksumHex ?? checksumHex).slice(0, 8),
                            level: 'ok',
                          });
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 5. Step-by-Step Signal-Bus Debugger Log */}
      <div className="rounded border border-slate-200 bg-white p-1.5 dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="mb-1 flex items-center justify-between gap-1">
          <span className="inline-flex items-center gap-1 text-[9.5px] font-semibold text-slate-700 dark:text-slate-200">
            <Activity className="h-3 w-3 text-violet-500" />
            <span>Signal Bus ({filteredPackets.length})</span>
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
          {BUS_FILTERS.map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setBusFilter(b)}
              className={`rounded px-1 py-0.5 font-semibold ${
                busFilter === b
                  ? 'bg-slate-800 text-white dark:bg-sky-500 dark:text-slate-950'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-900 dark:text-slate-400'
              }`}
            >
              {b}
            </button>
          ))}
        </div>

        <div className="flex max-h-28 flex-col gap-0.5 overflow-y-auto font-mono text-[8.5px] tabular-nums">
          {filteredPackets.length === 0 ? (
            <div className="text-slate-400">
              {compiledError || vmError || vmOutput.join(' ') || liveResultText || fireLog[0] || 'Click Step or Run to trace signals.'}
            </div>
          ) : (
            filteredPackets.map((p) => (
              <div
                key={p.id}
                className={`truncate rounded-xs px-1 py-0.5 ${
                  p.level === 'warn'
                    ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                    : 'bg-slate-50 text-slate-700 dark:bg-slate-900/70 dark:text-slate-300'
                }`}
                title={`[#${p.tick}] ${p.bus} ${p.partId} GP[${p.pins.join(',')}] = ${p.value} -> ${p.lispExpr} (cyc=${p.cycles}, crc=${p.fbCrc})`}
              >
                <span className="text-slate-400">#{p.tick}</span>{' '}
                <span className="font-bold text-sky-600 dark:text-sky-400">{p.bus}</span>{' '}
                <span className="font-semibold">{p.partId}</span>={p.value}{' '}
                <span className="text-emerald-600 dark:text-emerald-400">→ {p.fbCrc.slice(0, 4)}</span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* 6. Flash Package Footer */}
      <div className="mt-auto flex flex-col gap-1.5 rounded border border-sky-500/30 bg-sky-50/70 p-2 dark:bg-sky-500/10">
        <div className="flex items-center justify-between font-mono text-[10px]">
          <span className="font-semibold text-sky-900 dark:text-sky-200">{flashFileCount} files</span>
          <span className="text-sky-700/80 dark:text-sky-300/80 tabular-nums">{checksumHex.slice(0, 10)}</span>
        </div>
        <button
          type="button"
          onClick={onDownloadZip}
          className="inline-flex items-center justify-center gap-1.5 rounded bg-sky-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Publish Flash ZIP</span>
        </button>
      </div>
    </div>
  );
}
