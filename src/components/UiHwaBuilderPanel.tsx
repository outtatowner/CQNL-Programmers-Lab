import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  UI_HWA_PRESETS,
  clonePreset,
  evalCalcOnVm,
  generateUiHwaBundle,
  type CalcOp,
  type CalcVmResult,
  type UiHwaSpec,
  type UiHwaTarget,
} from '../engine/ui_hwa';

interface UiHwaBuilderPanelProps {
  initialPresetId?: string;
  onLoadInWorkbench: (code: string, mode: 'lisp' | 'asm') => void;
}

const TARGET_TABS: ReadonlyArray<{ id: UiHwaTarget; label: string }> = [
  { id: 'lisp', label: 'Lisp' },
  { id: 'asm', label: 'ASM' },
  { id: 'cpp', label: 'C++ Qt<T>' },
  { id: 'c', label: 'C ABI' },
  { id: 'asp', label: 'ASP' },
];

export function UiHwaBuilderPanel({
  initialPresetId = 'calculator',
  onLoadInWorkbench,
}: UiHwaBuilderPanelProps) {
  const [spec, setSpec] = useState<UiHwaSpec>(() => clonePreset(initialPresetId));
  const [target, setTarget] = useState<UiHwaTarget>('lisp');
  const [copied, setCopied] = useState(false);

  // Add custom button form state
  const [newLabel, setNewLabel] = useState('');
  const [newAction, setNewAction] = useState('(+ cur 10)');

  // Atomic Calculator VM state (prevents stale reads on rapid sequential clicks)
  const [calc, setCalc] = useState<{
    display: string;
    acc: number | null;
    op: CalcOp | null;
    resetNext: boolean;
    trace: CalcVmResult | null;
  }>({ display: '0', acc: null, op: null, resetNext: false, trace: null });
  const calcDisplay = calc.display;
  const calcAcc = calc.acc;
  const calcOp = calc.op;
  const lastTrace = calc.trace;

  // Counter & fb0-tuner interactive preview state
  const [counterVal, setCounterVal] = useState(0);
  const [tunerGain, setTunerGain] = useState(64);
  const [tunerGuard, setTunerGuard] = useState(true);
  const [tunerFrame, setTunerFrame] = useState(0);

  const bundle = useMemo(() => generateUiHwaBundle(spec), [spec]);

  const activeCode = bundle[target];

  const selectPreset = (id: string) => {
    setSpec(clonePreset(id));
    setCalc({ display: '0', acc: null, op: null, resetNext: false, trace: null });
    setCounterVal(0);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard may be blocked in restricted iframes
    }
  };

  const handleCalcDigit = (digit: string) => {
    setCalc((prev) => {
      if (prev.display.startsWith('ERR') || prev.resetNext || prev.display === '0') {
        return { ...prev, display: digit, resetNext: false };
      }
      if (prev.display.length < 12) {
        return { ...prev, display: prev.display + digit };
      }
      return prev;
    });
  };

  const handleCalcOp = (op: CalcOp) => {
    setCalc((prev) => {
      const cur = Number.parseInt(prev.display, 10);
      if (Number.isNaN(cur)) return prev;

      if (prev.acc !== null && prev.op && !prev.resetNext) {
        const res = evalCalcOnVm(prev.op, prev.acc, cur);
        return {
          display: res.display,
          acc: res.ok ? Number.parseInt(res.display, 10) : null,
          op,
          resetNext: true,
          trace: res,
        };
      }
      return { ...prev, acc: cur, op, resetNext: true };
    });
  };

  const handleCalcEquals = () => {
    setCalc((prev) => {
      const cur = Number.parseInt(prev.display, 10);
      if (prev.acc === null || prev.op === null || Number.isNaN(cur)) return prev;
      const res = evalCalcOnVm(prev.op, prev.acc, cur);
      return {
        display: res.display,
        acc: null,
        op: null,
        resetNext: true,
        trace: res,
      };
    });
  };

  const handleCalcClear = () => {
    setCalc({ display: '0', acc: null, op: null, resetNext: false, trace: null });
  };

  const handleCalcNegate = () => {
    setCalc((prev) => {
      const cur = Number.parseInt(prev.display, 10);
      if (Number.isNaN(cur) || cur === 0) return prev;
      const res = evalCalcOnVm('-', 0, cur);
      return { ...prev, display: res.display, trace: res };
    });
  };

  const handleCounterStep = (op: '+' | '-' | 'reset') => {
    if (op === 'reset') {
      setCounterVal(0);
      setCalc((prev) => ({ ...prev, trace: null }));
      return;
    }
    const res = evalCalcOnVm(op, counterVal, 1);
    setCalc((prev) => ({ ...prev, trace: res }));
    if (res.ok) setCounterVal(Number.parseInt(res.display, 10));
  };

  const handleAddCustomWidget = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newLabel.trim();
    if (!label) return;
    const id = `custom_${spec.widgets.length + 1}_${label.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'btn'}`;
    setSpec((prev) => ({
      ...prev,
      widgets: [
        ...prev.widgets,
        {
          id,
          kind: 'button',
          label,
          role: 'QPushButton',
          group: 'controls',
          action: newAction.trim() || `(emit '${id})`,
        },
      ],
    }));
    setNewLabel('');
  };

  const handleRemoveWidget = (id: string) => {
    setSpec((prev) => ({
      ...prev,
      widgets: prev.widgets.filter((w) => w.id !== id),
    }));
  };

  const customWidgets = spec.widgets.filter((w) => w.id.startsWith('custom_'));

  return (
    <div className="space-y-5">
      {/* Preset Bar */}
      <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              UI-Based HWA Generator
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
              Compose interactive widgets inside{' '}
              <code className="font-mono text-xs text-slate-800 dark:text-slate-200">
                HWA := (. asm (. Qt&lt;T&gt; (. lisp ())))
              </code>
              . Every calculator press runs on the real Lisp → ASM VM.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {UI_HWA_PRESETS.map((preset) => {
              const active = spec.id === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => selectPreset(preset.id)}
                  className={`whitespace-nowrap shrink-0 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {preset.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Spec Configuration */}
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-slate-200 pt-3.5 dark:border-slate-800">
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            <span className="font-medium">Name</span>
            <input
              type="text"
              value={spec.name}
              onChange={(e) => setSpec((prev) => ({ ...prev, name: e.target.value }))}
              className="w-44 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            />
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={spec.wrapWithQt}
              onChange={(e) => setSpec((prev) => ({ ...prev, wrapWithQt: e.target.checked }))}
              className="h-3.5 w-3.5 rounded accent-violet-600"
            />
            <span>Wrap with Qt&lt;T&gt;</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={spec.includeFb0}
              disabled={!spec.wrapWithQt}
              onChange={(e) => setSpec((prev) => ({ ...prev, includeFb0: e.target.checked }))}
              className="h-3.5 w-3.5 rounded accent-sky-600 disabled:opacity-40"
            />
            <span className={!spec.wrapWithQt ? 'opacity-50' : ''}>Bind /dev/fb0</span>
          </label>

          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400 sm:ml-auto">
            {spec.widgets.length} widgets · {bundle.heapCells} heap cells · {bundle.cycles} cycles
          </span>
        </div>
      </section>

      {/* Main 2-column Builder: Live Interactive Preview | Generated Multi-Target Code */}
      <div className="grid gap-5 lg:grid-cols-[minmax(310px,0.9fr)_minmax(0,1.15fr)]">
        {/* Live Interactive Preview */}
        <section className="flex min-w-0 flex-col gap-4 rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Live Qt&lt;T&gt; Preview
            </h3>
            <span className="font-mono text-[11px] text-violet-600 dark:text-violet-300">
              {spec.wrapWithQt ? (spec.includeFb0 ? 'Qt<T> · /dev/fb0' : 'Qt<T> · HQ6T') : 'Headless'}
            </span>
          </div>

          {/* Preset-specific live interactive widget */}
          {spec.id === 'calculator' ? (
            <div className="mx-auto w-full max-w-[300px] rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-700 dark:bg-[#0B0F17]">
              {/* Calculator Display */}
              <div className="mb-3 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-right dark:border-slate-800 dark:bg-[#05070E]">
                <div className="min-h-[16px] font-mono text-[11px] text-slate-400 tabular-nums">
                  {calcAcc !== null && calcOp ? `${calcAcc} ${calcOp}` : 'HWA ready'}
                </div>
                <div
                  data-testid="calc-display"
                  className="mt-0.5 truncate font-mono text-3xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-white"
                >
                  {calcDisplay}
                </div>
              </div>

              {/* 4x4 Keypad */}
              <div className="grid grid-cols-4 gap-2">
                {(['7', '8', '9'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleCalcDigit(d)}
                    className="h-11 rounded-md border border-slate-200 bg-white font-mono text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100 active:scale-[0.98] dark:border-slate-800 dark:bg-[#121826] dark:text-slate-100 dark:hover:bg-slate-800"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleCalcOp('/')}
                  aria-label="Divide"
                  className="h-11 rounded-md border border-violet-200 bg-violet-50 font-mono text-base font-semibold text-violet-700 transition-colors hover:bg-violet-100 dark:border-violet-500/35 dark:bg-violet-500/15 dark:text-violet-200 dark:hover:bg-violet-500/25"
                >
                  ÷
                </button>

                {(['4', '5', '6'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleCalcDigit(d)}
                    className="h-11 rounded-md border border-slate-200 bg-white font-mono text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100 active:scale-[0.98] dark:border-slate-800 dark:bg-[#121826] dark:text-slate-100 dark:hover:bg-slate-800"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleCalcOp('*')}
                  aria-label="Multiply"
                  className="h-11 rounded-md border border-violet-200 bg-violet-50 font-mono text-base font-semibold text-violet-700 transition-colors hover:bg-violet-100 dark:border-violet-500/35 dark:bg-violet-500/15 dark:text-violet-200 dark:hover:bg-violet-500/25"
                >
                  ×
                </button>

                {(['1', '2', '3'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => handleCalcDigit(d)}
                    className="h-11 rounded-md border border-slate-200 bg-white font-mono text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100 active:scale-[0.98] dark:border-slate-800 dark:bg-[#121826] dark:text-slate-100 dark:hover:bg-slate-800"
                  >
                    {d}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => handleCalcOp('-')}
                  aria-label="Subtract"
                  className="h-11 rounded-md border border-violet-200 bg-violet-50 font-mono text-base font-semibold text-violet-700 transition-colors hover:bg-violet-100 dark:border-violet-500/35 dark:bg-violet-500/15 dark:text-violet-200 dark:hover:bg-violet-500/25"
                >
                  −
                </button>

                <button
                  type="button"
                  onClick={handleCalcClear}
                  className="h-11 rounded-md border border-rose-200 bg-rose-50 font-mono text-sm font-semibold text-rose-700 transition-colors hover:bg-rose-100 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25"
                >
                  C
                </button>
                <button
                  type="button"
                  onClick={() => handleCalcDigit('0')}
                  className="h-11 rounded-md border border-slate-200 bg-white font-mono text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100 active:scale-[0.98] dark:border-slate-800 dark:bg-[#121826] dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  0
                </button>
                <button
                  type="button"
                  onClick={handleCalcNegate}
                  aria-label="Toggle sign"
                  className="h-11 rounded-md border border-slate-200 bg-white font-mono text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-[#121826] dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  ±
                </button>
                <button
                  type="button"
                  onClick={() => handleCalcOp('+')}
                  aria-label="Add"
                  className="h-11 rounded-md border border-violet-200 bg-violet-50 font-mono text-base font-semibold text-violet-700 transition-colors hover:bg-violet-100 dark:border-violet-500/35 dark:bg-violet-500/15 dark:text-violet-200 dark:hover:bg-violet-500/25"
                >
                  +
                </button>
              </div>

              <button
                type="button"
                onClick={handleCalcEquals}
                className="mt-2 h-11 w-full rounded-md bg-blue-600 font-mono text-base font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400"
              >
                =
              </button>
            </div>
          ) : spec.id === 'counter' ? (
            <div className="mx-auto w-full max-w-[300px] rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-[#0B0F17]">
              <div className="mb-3 rounded-lg border border-slate-200 bg-white px-4 py-4 text-center font-mono text-4xl font-semibold text-slate-900 tabular-nums dark:border-slate-800 dark:bg-[#05070E] dark:text-white">
                {counterVal}
              </div>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleCounterStep('-')}
                  className="h-10 rounded-md border border-slate-200 bg-white font-mono text-sm font-semibold text-slate-900 hover:bg-slate-100 dark:border-slate-800 dark:bg-[#121826] dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  −1
                </button>
                <button
                  type="button"
                  onClick={() => handleCounterStep('reset')}
                  className="h-10 rounded-md border border-rose-200 bg-rose-50 font-mono text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => handleCounterStep('+')}
                  className="h-10 rounded-md bg-blue-600 font-mono text-sm font-semibold text-white hover:bg-blue-700 dark:bg-blue-500"
                >
                  +1
                </button>
              </div>
            </div>
          ) : (
            <div className="mx-auto w-full max-w-[300px] space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-[#0B0F17]">
              <div className="flex items-center justify-between font-mono text-xs text-slate-700 dark:text-slate-200">
                <span>8×8 /dev/fb0 Carrier</span>
                <span className="tabular-nums text-sky-600 dark:text-sky-300">f={tunerFrame}</span>
              </div>
              <div>
                <div className="mb-1 flex justify-between font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  <span>Gain (BAN3)</span>
                  <span>{tunerGain}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={tunerGain}
                  onChange={(e) => setTunerGain(Number(e.target.value))}
                  className="w-full accent-violet-600"
                />
              </div>
              <label className="inline-flex cursor-pointer items-center gap-2 font-mono text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={tunerGuard}
                  onChange={(e) => setTunerGuard(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-sky-600"
                />
                <span>BAN3 Guard (±0x7000)</span>
              </label>
              <button
                type="button"
                onClick={() => setTunerFrame((f) => f + 1)}
                className="h-9 w-full rounded-md bg-blue-600 font-mono text-xs font-semibold text-white hover:bg-blue-700 dark:bg-blue-500"
              >
                Step Frame
              </button>
            </div>
          )}

          {/* Last VM execution trace */}
          {lastTrace && (
            <div className="rounded-md border border-slate-200 bg-slate-50/70 px-3 py-2 font-mono text-[11px] dark:border-slate-800 dark:bg-[#0B0F17]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                <span>
                  Lisp: <strong className="text-slate-900 dark:text-sky-200">{lastTrace.lispExpr}</strong> →{' '}
                  <strong className={lastTrace.ok ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                    {lastTrace.display}
                  </strong>
                </span>
                <span className="tabular-nums text-slate-400">
                  {lastTrace.cycles} cyc · {lastTrace.heapCells} cells
                </span>
              </div>
            </div>
          )}

          {/* Custom Widget Adder */}
          <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
            <form onSubmit={handleAddCustomWidget} className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Button label"
                aria-label="Custom button label"
                className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
              />
              <input
                type="text"
                value={newAction}
                onChange={(e) => setNewAction(e.target.value)}
                placeholder="(+ cur 10)"
                aria-label="Custom button Lisp action"
                className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </form>

            {customWidgets.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {customWidgets.map((w) => (
                  <span
                    key={w.id}
                    className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-700 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                  >
                    <span>{w.label}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveWidget(w.id)}
                      aria-label={`Remove ${w.label}`}
                      className="text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Generated Multi-Target HWA Output */}
        <section className="flex min-w-0 flex-col rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-1">
              {TARGET_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTarget(t.id)}
                  className={`whitespace-nowrap shrink-0 rounded px-2.5 py-1 font-mono text-xs font-medium transition-colors ${
                    target === t.id
                      ? 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-sky-200'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {bundle.errors.length === 0 ? `VM OK · out: ${bundle.output[0] ?? '()'}` : bundle.errors[0].message}
            </span>
          </div>

          <pre className="min-h-[340px] max-h-[460px] flex-1 overflow-auto bg-slate-50/70 p-4 font-mono text-xs leading-relaxed text-slate-800 select-text dark:bg-[#05070E] dark:text-slate-200">
            {activeCode}
          </pre>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-3 dark:border-slate-800">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>

            <button
              type="button"
              onClick={() => onLoadInWorkbench(bundle.lisp, 'lisp')}
              className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-400"
            >
              <span>Run Lisp in Workbench</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}


