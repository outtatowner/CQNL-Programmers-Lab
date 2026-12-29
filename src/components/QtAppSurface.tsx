import { useState } from 'react';
import { getEsp32Profile, type Esp32BoardConfig } from '../engine/esp32s3';
import { evaluateQtButtonAction } from '../engine/qt_fb1';
import type { QtAccentColor, QtCanvasWidget } from '../engine/qt_wysiwyg';
import type { CalcOp } from '../engine/ui_hwa';

interface QtAppSurfaceProps {
  config: Esp32BoardConfig;
  appName: string;
  widgets: QtCanvasWidget[];
  displayValue: string;
  lastTrace: string;
  onCalcDigit: (digit: string) => void;
  onCalcOp: (op: CalcOp) => void;
  onCalcClear: () => void;
  onCalcNeg: () => void;
  onCalcEquals: () => void;
  onCustomLispEval: (expr: string, output: string[], error: string | null) => void;
  onUpdateWidgetValue?: (id: string, value: string) => void;
}

const ACCENT_BTN: Record<QtAccentColor, string> = {
  sky: 'bg-sky-600 text-white hover:bg-sky-500',
  emerald: 'bg-emerald-600 text-white hover:bg-emerald-500',
  violet: 'bg-violet-600 text-white hover:bg-violet-500',
  amber: 'bg-amber-500 text-slate-950 hover:bg-amber-400',
  rose: 'bg-rose-600 text-white hover:bg-rose-500',
  slate: 'bg-slate-800 text-slate-100 hover:bg-slate-700',
};

const ACCENT_BAR: Record<QtAccentColor, string> = {
  sky: 'bg-sky-500',
  emerald: 'bg-emerald-500',
  violet: 'bg-violet-500',
  amber: 'bg-amber-400',
  rose: 'bg-rose-500',
  slate: 'bg-slate-400',
};

export function QtAppSurface({
  config,
  appName,
  widgets,
  displayValue,
  lastTrace,
  onCalcDigit,
  onCalcOp,
  onCalcClear,
  onCalcNeg,
  onCalcEquals,
  onCustomLispEval,
  onUpdateWidgetValue,
}: QtAppSurfaceProps) {
  const meta = getEsp32Profile(config.profile);
  const screenW = meta.hasScreen ? meta.width : 240;
  const screenH = meta.hasScreen ? meta.height : 240;
  const [localValues, setLocalValues] = useState<Record<string, string>>({});
  const [lastAction, setLastAction] = useState<string>('');

  // Fit inside the 310px left rail cleanly while keeping true aspect ratio
  const targetW = 248;
  const scale = targetW / screenW;
  const stageH = Math.round(screenH * scale);

  const getVal = (w: QtCanvasWidget) => localValues[w.id] ?? w.value;

  const handleSetVal = (id: string, nextVal: string) => {
    setLocalValues((prev) => ({ ...prev, [id]: nextVal }));
    onUpdateWidgetValue?.(id, nextVal);
  };

  const handleButtonClick = (w: QtCanvasWidget) => {
    const intent = evaluateQtButtonAction(w.action, w.label);
    if (intent.kind === 'digit') {
      setLastAction(`digit ${intent.digit}`);
      onCalcDigit(intent.digit);
    } else if (intent.kind === 'op') {
      setLastAction(`op ${intent.op}`);
      onCalcOp(intent.op);
    } else if (intent.kind === 'clear') {
      setLastAction('reset 0');
      onCalcClear();
    } else if (intent.kind === 'neg') {
      setLastAction('negate');
      onCalcNeg();
    } else if (intent.kind === 'equals') {
      setLastAction('eval =');
      onCalcEquals();
    } else if (intent.kind === 'lisp') {
      setLastAction(
        intent.error
          ? `ERR: ${intent.error}`
          : `${w.action} => ${intent.output.join(' · ') || 'ok'}`
      );
      onCustomLispEval(intent.expr, intent.output, intent.error);
    } else {
      setLastAction(`clicked ${w.label}`);
    }
  };

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#0F141F]">
      <div className="flex items-center justify-between gap-2 pb-2.5">
        <div className="min-w-0">
          <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            App View
          </h2>
          <p className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
            {appName} · {widgets.length} Qt&lt;T&gt;
          </p>
        </div>
        <span className="shrink-0 font-mono text-[11px] text-sky-600 dark:text-sky-400">
          /dev/fb1
        </span>
      </div>

      {/* Live interactive scaled Qt<T> surface */}
      <div className="flex justify-center rounded-lg border-2 border-slate-700 bg-slate-950 p-2">
        <div
          style={{ width: targetW, height: stageH }}
          className={`relative overflow-hidden rounded-xs ${
            config.profile === 'ssd1306_128' ? 'bg-[#031117]' : 'bg-[#060E1A]'
          }`}
        >
          {widgets.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-3 text-center font-mono text-[11px] text-slate-400">
              <span>Empty () canvas</span>
              <span className="mt-1 text-[10px] text-slate-500">
                Add Qt&lt;T&gt; widgets in WYSIWYG and Apply.
              </span>
            </div>
          ) : (
            widgets.map((w) => {
              const rawVal = getVal(w);
              const valPct = Math.max(0, Math.min(100, Number.parseInt(rawVal, 10) || 40));
              const isChecked = rawVal !== 'false' && rawVal !== '0';

              return (
                <div
                  key={w.id}
                  style={{
                    left: w.x * scale,
                    top: w.y * scale,
                    width: w.w * scale,
                    height: w.h * scale,
                  }}
                  className="absolute overflow-hidden"
                >
                  {w.qtClass === 'QLabel' && (
                    <div className="flex h-full w-full items-center truncate px-1 font-mono text-[10px] font-medium text-sky-200">
                      {rawVal || w.label}
                    </div>
                  )}

                  {w.qtClass === 'QLineEdit' && (
                    <div className="flex h-full w-full items-center justify-end rounded-xs border border-slate-700 bg-slate-900 px-1.5 font-mono text-[11px] font-semibold text-white tabular-nums">
                      {displayValue}
                    </div>
                  )}

                  {w.qtClass === 'QLCDNumber' && (
                    <div className="flex h-full w-full flex-col justify-center rounded-xs border border-slate-800 bg-[#040911] px-2 text-right">
                      <span className="truncate font-mono text-[9px] text-sky-400/80">
                        {lastTrace}
                      </span>
                      <span className="truncate font-mono text-lg leading-tight font-bold text-emerald-300 tabular-nums">
                        {displayValue}
                      </span>
                    </div>
                  )}

                  {w.qtClass === 'QPushButton' && (
                    <button
                      type="button"
                      onClick={() => handleButtonClick(w)}
                      title={w.action ? `${w.label} → ${w.action}` : w.label}
                      className={`flex h-full w-full items-center justify-center rounded-xs border border-white/10 font-mono text-[11px] font-semibold transition-colors ${ACCENT_BTN[w.color]}`}
                    >
                      <span className="truncate px-0.5">{w.label}</span>
                    </button>
                  )}

                  {w.qtClass === 'QSlider' && (
                    <label className="flex h-full w-full items-center gap-1 rounded-xs bg-slate-900/90 px-1.5">
                      <span className="shrink-0 truncate font-mono text-[9px] text-slate-300 max-w-[44%]">
                        {w.label}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={valPct}
                        onChange={(e) => handleSetVal(w.id, e.target.value)}
                        className="h-1 min-w-0 flex-1 accent-sky-400"
                      />
                    </label>
                  )}

                  {w.qtClass === 'QCheckBox' && (
                    <button
                      type="button"
                      onClick={() => handleSetVal(w.id, isChecked ? 'false' : 'true')}
                      className="flex h-full w-full items-center gap-1.5 rounded-xs bg-slate-900/80 px-1.5 text-left font-mono text-[9px] text-slate-200"
                    >
                      <span
                        className={`inline-flex h-3 w-3 shrink-0 items-center justify-center rounded-xs text-[8px] font-bold ${
                          isChecked ? 'bg-emerald-500 text-slate-950' : 'border border-slate-500'
                        }`}
                      >
                        {isChecked ? '✓' : ''}
                      </span>
                      <span className="truncate">{w.label}</span>
                    </button>
                  )}

                  {w.qtClass === 'QProgressBar' && (
                    <div className="relative flex h-full w-full items-center rounded-xs border border-slate-700 bg-slate-900 p-0.5">
                      <div
                        className={`h-full rounded-xs transition-all ${ACCENT_BAR[w.color]}`}
                        style={{ width: `${valPct}%` }}
                      />
                      <span className="absolute inset-0 flex items-center justify-center font-mono text-[8px] font-bold text-white drop-shadow">
                        {w.label} {valPct}%
                      </span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Live readout & last action status */}
      <div className="mt-2 flex items-center justify-between gap-2 font-mono text-[10px] text-slate-500 dark:text-slate-400">
        <span className="truncate">{lastAction || lastTrace}</span>
        <span className="shrink-0 text-slate-700 tabular-nums dark:text-slate-200">
          OUT {displayValue}
        </span>
      </div>
    </section>
  );
}
