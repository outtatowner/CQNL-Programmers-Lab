import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Cpu,
  Plus,
  Radio,
  RotateCcw,
  Sliders,
  Zap,
} from 'lucide-react';
import {
  CQNL_NATIVE_BINDINGS,
  checkNetworkRadioCompat,
  parsePinList,
  validateWidgetPins,
  type CqnlHardwareKind,
  type CqnlNativeBinding,
} from '../engine/cqnl_native';
import {
  getEsp32Chip,
  getEsp32Profile,
  type Esp32BoardConfig,
} from '../engine/esp32s3';
import {
  VIRTUAL_VERB_LABELS,
  getVirtualProfileForPart,
  simulateVirtualSensorStep,
  type VirtualInteractionVerb,
} from '../engine/sensor_handlers';
import type { QtCanvasWidget } from '../engine/qt_wysiwyg';

export interface SensorSimPanelProps {
  config: Esp32BoardConfig;
  widgets: ReadonlyArray<QtCanvasWidget>;
  onPlaceHardwarePart?: (partId: string, pins: number[], value: string) => void;
  onSyncPartValue?: (partId: string, value: string, trace: string) => void;
}

type FilterId = 'all' | 'sensor' | 'display' | 'actuator' | 'audio_ic' | 'network';

const FILTERS: ReadonlyArray<{ id: FilterId; label: string }> = [
  { id: 'all', label: 'All (33)' },
  { id: 'sensor', label: 'Sensors' },
  { id: 'display', label: 'Display' },
  { id: 'actuator', label: 'Actuators' },
  { id: 'audio_ic', label: 'Audio/IC' },
  { id: 'network', label: 'Network' },
];

function matchesFilter(kind: CqnlHardwareKind, filter: FilterId): boolean {
  if (filter === 'all') return true;
  if (filter === 'audio_ic') return kind === 'audio' || kind === 'ic' || kind === 'board';
  return kind === filter;
}

function makeSyntheticWidget(
  binding: CqnlNativeBinding,
  pins: number[],
  value: string
): QtCanvasWidget {
  return {
    id: `sim_${binding.partId}`,
    qtClass: binding.qtClass,
    label: binding.defaultLabel,
    x: 8,
    y: 8,
    w: 96,
    h: 40,
    action: `(${binding.lispSymbol} ${pins.slice(0, 2).join(' ') || '0'})`,
    value,
    color: binding.defaultColor,
    partId: binding.partId,
    hwInterface: binding.hwInterface,
    pins,
    unit: binding.unit,
  };
}

function isContinuousBinding(b: CqnlNativeBinding): boolean {
  return (
    b.hwKind !== 'network' &&
    b.maxValue > b.minValue &&
    b.maxValue - b.minValue > 1 &&
    !b.defaultValue.includes(',') &&
    !Number.isNaN(Number(b.defaultValue))
  );
}

export function SensorSimPanel({
  config,
  widgets,
  onPlaceHardwarePart,
  onSyncPartValue,
}: SensorSimPanelProps) {
  const chip = useMemo(() => getEsp32Chip(config.chip), [config.chip]);
  const displayMeta = useMemo(() => getEsp32Profile(config.profile), [config.profile]);

  const [filter, setFilter] = useState<FilterId>('all');
  const [query, setQuery] = useState('');
  const [pinDrafts, setPinDrafts] = useState<Record<string, string>>({});
  const [simValues, setSimValues] = useState<Record<string, string>>({});
  const [simSteps, setSimSteps] = useState<Record<string, number>>({});
  const [lastTrace, setLastTrace] = useState<string>(
    'Ready — click any verb button or drag a slider to simulate sensors live.'
  );
  const [tickCount, setTickCount] = useState(0);

  // Resolve effective pin list for each binding: draft -> placed widget -> defaultPins
  const effectivePinsByPart = useMemo(() => {
    const map: Record<string, number[]> = {};
    for (const b of CQNL_NATIVE_BINDINGS) {
      if (b.hwKind === 'network') {
        map[b.partId] = [];
        continue;
      }
      const draft = pinDrafts[b.partId];
      if (draft !== undefined) {
        map[b.partId] = parsePinList(draft);
        continue;
      }
      const placed = widgets.find((w) => w.partId === b.partId);
      if (placed?.pins && placed.pins.length > 0) {
        map[b.partId] = placed.pins;
        continue;
      }
      map[b.partId] = [...b.defaultPins];
    }
    return map;
  }, [pinDrafts, widgets]);

  const effectiveValueByPart = useMemo(() => {
    const map: Record<string, string> = {};
    for (const b of CQNL_NATIVE_BINDINGS) {
      if (simValues[b.partId] !== undefined) {
        map[b.partId] = simValues[b.partId];
        continue;
      }
      const placed = widgets.find((w) => w.partId === b.partId);
      map[b.partId] = placed?.value ?? b.defaultValue;
    }
    return map;
  }, [simValues, widgets]);

  // Build GPIO pin ownership map for the chip strip & conflict checks
  const pinMap = useMemo(() => {
    const owners: Record<number, string[]> = {};
    const displayPins = new Set<number>();
    const addOwner = (gpio: number, label: string, isDisplay = false) => {
      if (gpio < 0 || gpio > chip.maxGpio) return;
      if (!owners[gpio]) owners[gpio] = [];
      owners[gpio].push(label);
      if (isDisplay) displayPins.add(gpio);
    };

    if (displayMeta.hasScreen) {
      addOwner(config.pins.mosi, 'Display MOSI', true);
      addOwner(config.pins.sclk, 'Display SCLK', true);
      addOwner(config.pins.cs, 'Display CS', true);
      addOwner(config.pins.dc, 'Display DC', true);
      addOwner(config.pins.rst, 'Display RST', true);
      if (displayMeta.id !== 'ssd1306_128') {
        addOwner(config.pins.bl, 'Display BL', true);
      }
    }
    addOwner(config.pins.led, 'Heartbeat LED', true);

    const flashSet = new Set(chip.flashPins);
    const usbSet = new Set(chip.usbPins);
    const psramSet = new Set(config.psramOctal ? chip.octalPsramPins : []);
    const strapSet = new Set(chip.strappingPins);

    // Track placed widgets + user-edited pin drafts so pin conflicts surface live
    const partOwners: Record<number, string[]> = {};
    for (const b of CQNL_NATIVE_BINDINGS) {
      if (b.hwKind === 'network') continue;
      const isPlacedOrEdited =
        pinDrafts[b.partId] !== undefined || widgets.some((w) => w.partId === b.partId);
      if (!isPlacedOrEdited) continue;
      for (const p of effectivePinsByPart[b.partId] ?? []) {
        if (!partOwners[p]) partOwners[p] = [];
        partOwners[p].push(b.defaultLabel);
        addOwner(p, b.defaultLabel, false);
      }
    }

    return { owners, partOwners, displayPins, flashSet, usbSet, psramSet, strapSet };
  }, [chip, config.pins, config.psramOctal, displayMeta, effectivePinsByPart, pinDrafts, widgets]);

  const filteredBindings = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CQNL_NATIVE_BINDINGS.filter((b) => {
      if (!matchesFilter(b.hwKind, filter)) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.defaultLabel.toLowerCase().includes(q) ||
        b.qtClass.toLowerCase().includes(q) ||
        b.hwInterface.toLowerCase().includes(q) ||
        b.partId.toLowerCase().includes(q)
      );
    });
  }, [filter, query]);

  const placedPartIds = useMemo(
    () => new Set(widgets.map((w) => w.partId).filter(Boolean) as string[]),
    [widgets]
  );

  const handleStepVerb = (binding: CqnlNativeBinding, verb: VirtualInteractionVerb) => {
    const pins = effectivePinsByPart[binding.partId] ?? binding.defaultPins;
    const curVal = effectiveValueByPart[binding.partId] ?? binding.defaultValue;
    const nextStep = (simSteps[binding.partId] ?? 0) + 1;
    const synth = makeSyntheticWidget(binding, pins, curVal);
    const res = simulateVirtualSensorStep(synth, verb, nextStep, [...widgets, synth]);
    if (!res) return;
    setSimSteps((prev) => ({ ...prev, [binding.partId]: nextStep }));
    setSimValues((prev) => ({ ...prev, [binding.partId]: res.nextValue }));
    setLastTrace(res.trace);
    onSyncPartValue?.(binding.partId, res.nextValue, res.trace);
  };

  const handleSliderChange = (binding: CqnlNativeBinding, nextVal: string) => {
    setSimValues((prev) => ({ ...prev, [binding.partId]: nextVal }));
    const trace = `[sim:analog] ${binding.defaultLabel} = ${nextVal}${binding.unit ? ` ${binding.unit}` : ''}`;
    setLastTrace(trace);
    onSyncPartValue?.(binding.partId, nextVal, trace);
  };

  const handleSimAllTick = () => {
    const nextVals: Record<string, string> = {};
    const nextSteps: Record<string, number> = {};
    let stepped = 0;
    for (const b of CQNL_NATIVE_BINDINGS) {
      const profile = getVirtualProfileForPart(b.partId);
      if (!profile) continue;
      const step = (simSteps[b.partId] ?? 0) + 1;
      const pins = effectivePinsByPart[b.partId] ?? b.defaultPins;
      const synth = makeSyntheticWidget(b, pins, effectiveValueByPart[b.partId] ?? b.defaultValue);
      const res = simulateVirtualSensorStep(synth, profile.defaultVerb, step, [...widgets, synth]);
      if (!res) continue;
      nextVals[b.partId] = res.nextValue;
      nextSteps[b.partId] = step;
      stepped += 1;
    }
    setSimValues((prev) => ({ ...prev, ...nextVals }));
    setSimSteps((prev) => ({ ...prev, ...nextSteps }));
    setTickCount((c) => c + 1);
    setLastTrace(`[sim:all] Tick #${tickCount + 1}: stepped ${stepped} parts deterministically across ${chip.short}.`);
  };

  const handleResetPins = () => {
    setPinDrafts({});
    setLastTrace(`Reset sensor pin drafts back to ${chip.short} defaults.`);
  };

  const totalCollisions = useMemo(() => {
    let n = 0;
    for (const gpioStr of Object.keys(pinMap.owners)) {
      const g = Number(gpioStr);
      const list = pinMap.owners[g] ?? [];
      if (
        list.length > 1 ||
        pinMap.flashSet.has(g) ||
        pinMap.usbSet.has(g) ||
        pinMap.psramSet.has(g)
      ) {
        if (pinMap.partOwners[g]?.length) n += 1;
      }
    }
    return n;
  }, [pinMap]);

  return (
    <section
      aria-label="All-sensor and pinout simulator"
      className="flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]"
    >
      {/* Header + Sim All Tick */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-2">
          <Activity className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <h2 className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
            All-Sensor & Pin-Out Simulator ({CQNL_NATIVE_BINDINGS.length} parts)
          </h2>
          <span className="font-mono text-[10.5px] text-slate-500 tabular-nums dark:text-slate-400">
            {chip.short} · {placedPartIds.size} placed · {totalCollisions === 0 ? '0 pin conflicts' : `${totalCollisions} conflict${totalCollisions === 1 ? '' : 's'}`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {Object.keys(pinDrafts).length > 0 && (
            <button
              type="button"
              onClick={handleResetPins}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[10.5px] text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset Pins</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSimAllTick}
            className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 font-mono text-[10.5px] font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
          >
            <Zap className="h-3 w-3" />
            <span>Sim All Tick ({tickCount})</span>
          </button>
        </div>
      </div>

      {/* Live Trace Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-200/80 bg-slate-50 px-2.5 py-1.5 font-mono text-[10.5px] text-slate-700 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-300">
        <span className="truncate">{lastTrace}</span>
        <span className="shrink-0 text-[10px] text-slate-400">
          Live virtual Qt&lt;T&gt; + Lisp/ASM VM
        </span>
      </div>

      {/* Full Chip GPIO Pin-Out Strip (0..chip.maxGpio) */}
      <div className="rounded border border-slate-200/80 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-[#0B0F17]">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
          <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
            <Cpu className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            <span>{chip.label} GPIO Pin-Out Map (0–{chip.maxGpio})</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[9.5px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-[2px] bg-sky-500" /> Display
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-[2px] bg-emerald-500" /> Sensor/Part
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-[2px] bg-amber-500" /> Strapping
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-[2px] bg-slate-400 dark:bg-slate-600" /> Reserved
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-[2px] bg-rose-500" /> Conflict
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-0.5">
          {Array.from({ length: chip.maxGpio + 1 }, (_, gpio) => {
            const ownerList = pinMap.owners[gpio] ?? [];
            const isReserved =
              pinMap.flashSet.has(gpio) || pinMap.usbSet.has(gpio) || pinMap.psramSet.has(gpio);
            const isStrap = pinMap.strapSet.has(gpio);
            const isDisplay = pinMap.displayPins.has(gpio);
            const hasPart = Boolean(pinMap.partOwners[gpio]?.length);
            const isConflict =
              (ownerList.length > 1) || (isReserved && ownerList.length > 0);

            let tone =
              'border-slate-200 bg-white text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400';
            if (isConflict) {
              tone = 'border-rose-500 bg-rose-500 text-white font-bold';
            } else if (isDisplay) {
              tone = 'border-sky-600 bg-sky-500 text-white font-semibold';
            } else if (hasPart) {
              tone = 'border-emerald-600 bg-emerald-500 text-white font-semibold';
            } else if (isReserved) {
              tone =
                'border-slate-300 bg-slate-300/80 text-slate-600 dark:border-slate-700 dark:bg-slate-700 dark:text-slate-300';
            } else if (isStrap) {
              tone =
                'border-amber-500/60 bg-amber-100 text-amber-900 dark:border-amber-500/60 dark:bg-amber-500/20 dark:text-amber-200';
            }

            const roleNotes: string[] = [...ownerList];
            if (pinMap.flashSet.has(gpio)) roleNotes.push('Flash (reserved)');
            if (pinMap.usbSet.has(gpio)) roleNotes.push('USB (reserved)');
            if (pinMap.psramSet.has(gpio)) roleNotes.push('PSRAM (reserved)');
            if (isStrap) roleNotes.push('Boot strapping');

            return (
              <span
                key={gpio}
                title={`GPIO${gpio}: ${roleNotes.length ? roleNotes.join(' · ') : 'Free safe GPIO'}`}
                className={`inline-flex h-5 w-6 items-center justify-center rounded-[3px] border font-mono text-[9.5px] tabular-nums ${tone}`}
              >
                {gpio}
              </span>
            );
          })}
        </div>
      </div>

      {/* Filters + Search */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 rounded bg-slate-100 p-0.5 dark:bg-slate-800">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded px-2 py-0.5 font-mono text-[10.5px] font-medium transition-colors ${
                filter === f.id
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <input
          type="search"
          aria-label="Filter simulated sensors"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search sensor, bus, Qt class..."
          className="w-full max-w-[230px] rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[10.5px] text-slate-800 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
        />
      </div>

      {/* Parts Grid */}
      <div className="grid max-h-[420px] gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-2 xl:grid-cols-3">
        {filteredBindings.map((b) => {
          const profile = getVirtualProfileForPart(b.partId);
          const pins = effectivePinsByPart[b.partId] ?? b.defaultPins;
          const pinDraftStr = pinDrafts[b.partId] ?? pins.join(', ');
          const value = effectiveValueByPart[b.partId] ?? b.defaultValue;
          const isPlaced = placedPartIds.has(b.partId);
          const isNet = b.hwKind === 'network';
          const netCompat = isNet ? checkNetworkRadioCompat(b.qtClass, config) : { ok: true, warning: null };
          const audit = isNet ? null : validateWidgetPins(pins);
          const displayCollisionPins = isNet
            ? []
            : pins.filter((p) => pinMap.displayPins.has(p));
          const partOverlapPins = isNet
            ? []
            : pins.filter((p) => (pinMap.partOwners[p]?.length ?? 0) > 1);
          const outChipPins = isNet
            ? []
            : pins.filter((p) => p < 0 || p > chip.maxGpio);
          const hasPinWarn =
            Boolean(audit && !audit.isSafe) ||
            displayCollisionPins.length > 0 ||
            partOverlapPins.length > 0 ||
            outChipPins.length > 0;
          const showSlider = isContinuousBinding(b);

          return (
            <div
              key={b.partId}
              className={`flex flex-col gap-1.5 rounded-md border p-2 text-xs transition-colors ${
                hasPinWarn || !netCompat.ok
                  ? 'border-amber-400/70 bg-amber-50/40 dark:border-amber-500/40 dark:bg-amber-950/15'
                  : isPlaced
                    ? 'border-emerald-500/50 bg-emerald-50/30 dark:border-emerald-500/40 dark:bg-emerald-950/10'
                    : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-[#0B0F17]'
              }`}
            >
              {/* Title Row */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    {isNet && <Radio className="h-3 w-3 shrink-0 text-sky-500" />}
                    <span className="truncate font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                      {b.defaultLabel}
                    </span>
                    <span className="truncate font-mono text-[9.5px] text-slate-400">
                      {b.qtClass}
                    </span>
                  </div>
                  <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                    {b.hwInterface}
                  </div>
                </div>
                <span className="shrink-0 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-300">
                  {value}
                  {b.unit && !['txt', 'xy', 'rgb', 'mode', 'hex', 'bool', 'dig'].includes(b.unit)
                    ? ` ${b.unit}`
                    : ''}
                </span>
              </div>

              {/* Pinout Editor or Internal Radio Note */}
              {isNet ? (
                <div className="font-mono text-[9.5px] text-slate-500 dark:text-slate-400">
                  {netCompat.ok ? (
                    <span className="text-emerald-700 dark:text-emerald-400">
                      Onboard {chip.short} radio ready (0 external wires)
                    </span>
                  ) : (
                    <span className="inline-flex items-start gap-1 text-amber-700 dark:text-amber-300">
                      <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                      <span>{netCompat.warning}</span>
                    </span>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <span className="font-mono text-[9.5px] font-semibold text-slate-500 dark:text-slate-400">
                    GPIO
                  </span>
                  <input
                    type="text"
                    aria-label={`${b.defaultLabel} GPIO pins`}
                    value={pinDraftStr}
                    onChange={(e) =>
                      setPinDrafts((prev) => ({ ...prev, [b.partId]: e.target.value }))
                    }
                    className={`min-w-0 flex-1 rounded border px-1.5 py-0.5 font-mono text-[10px] tabular-nums focus:outline-none ${
                      hasPinWarn
                        ? 'border-rose-400 bg-white text-rose-700 dark:border-rose-500 dark:bg-slate-900 dark:text-rose-300'
                        : 'border-slate-200 bg-white text-slate-800 focus:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100'
                    }`}
                  />
                  {hasPinWarn && (
                    <span
                      title={[
                        audit && audit.reservedConflicts.length > 0
                          ? `Reserved: ${audit.reservedConflicts.join(',')}`
                          : '',
                        displayCollisionPins.length > 0
                          ? `Display conflict: ${displayCollisionPins.join(',')}`
                          : '',
                        partOverlapPins.length > 0
                          ? `Shared with part: ${partOverlapPins.join(',')}`
                          : '',
                        outChipPins.length > 0
                          ? `Out of range for ${chip.short}: ${outChipPins.join(',')}`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      className="inline-flex shrink-0 items-center text-rose-600 dark:text-rose-400"
                    >
                      <AlertTriangle className="h-3.5 w-3.5" />
                    </span>
                  )}
                </div>
              )}

              {/* Analog Sweep Slider (continuous sensors / actuators) */}
              {showSlider && (
                <label className="flex items-center gap-1.5">
                  <Sliders className="h-3 w-3 shrink-0 text-slate-400" />
                  <input
                    type="range"
                    min={b.minValue}
                    max={b.maxValue}
                    value={Math.max(b.minValue, Math.min(b.maxValue, Number(value) || b.minValue))}
                    onChange={(e) => handleSliderChange(b, e.target.value)}
                    className="h-1 flex-1 cursor-pointer accent-emerald-600 dark:accent-emerald-400"
                  />
                </label>
              )}

              {/* Action Verbs + Place on Canvas */}
              <div className="mt-auto flex flex-wrap items-center justify-between gap-1 pt-0.5">
                <div className="flex flex-wrap items-center gap-1">
                  {(profile?.verbs ?? []).map((verb) => (
                    <button
                      key={verb}
                      type="button"
                      onClick={() => handleStepVerb(b, verb)}
                      className="rounded border border-sky-500/40 bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-900 hover:bg-sky-100 dark:border-sky-400/40 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25"
                    >
                      {VIRTUAL_VERB_LABELS[verb]}
                    </button>
                  ))}
                </div>

                {onPlaceHardwarePart && (
                  <button
                    type="button"
                    onClick={() => onPlaceHardwarePart(b.partId, pins, value)}
                    className="inline-flex items-center gap-0.5 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-700 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-emerald-400 dark:hover:text-emerald-300"
                  >
                    <Plus className="h-2.5 w-2.5" />
                    <span>{isPlaced ? 'Add' : 'Canvas'}</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
