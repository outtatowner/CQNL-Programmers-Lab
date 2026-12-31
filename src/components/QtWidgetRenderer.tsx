import type { CSSProperties } from 'react';
import { getEffectiveBaseFont, type QtAccentColor, type QtCanvasWidget } from '../engine/qt_wysiwyg';

export const QT_ACCENT_STYLES: Record<QtAccentColor, { btn: string; bar: string; border: string; hex: string }> = {
  sky: { btn: 'bg-sky-600 text-white hover:bg-sky-500', bar: 'bg-sky-500', border: 'border-sky-400', hex: '#0284c7' },
  emerald: { btn: 'bg-emerald-600 text-white hover:bg-emerald-500', bar: 'bg-emerald-500', border: 'border-emerald-400', hex: '#059669' },
  violet: { btn: 'bg-violet-600 text-white hover:bg-violet-500', bar: 'bg-violet-500', border: 'border-violet-400', hex: '#7c3aed' },
  amber: { btn: 'bg-amber-500 text-slate-950 hover:bg-amber-400', bar: 'bg-amber-400', border: 'border-amber-400', hex: '#f59e0b' },
  rose: { btn: 'bg-rose-600 text-white hover:bg-rose-500', bar: 'bg-rose-500', border: 'border-rose-400', hex: '#e11d48' },
  slate: { btn: 'bg-slate-800 text-slate-100 hover:bg-slate-700', bar: 'bg-slate-400', border: 'border-slate-500', hex: '#1e293b' },
};

interface QtWidgetFaceProps {
  widget: QtCanvasWidget;
  displayValue: string;
  interactive?: boolean;
  compact?: boolean;
  lastTrace?: string;
  hasClickHandler?: boolean;
  clickHandlerLabel?: string;
  /** True when nested child widgets are rendered inside this container's bounds. */
  hasNestedChildren?: boolean;
  nestedChildCount?: number;
  /** Optional resolved tab labels derived from QTabWidget direct child pages. */
  tabTitles?: string[];
  onSelectTabChild?: (childIndex: number) => void;
  onButtonClick?: () => void;
  onWidgetClick?: () => void;
  onValueChange?: (nextVal: string) => void;
}

/**
 * Shared visual renderer for all 50 zero-moc Qt<T> elements (32 core UI + 18
 * hardware sensor/display/actuator/audio/IC bindings) across QtWysiwygEditor
 * (design canvas) and QtAppSurface (interactive /dev/fb1 view).
 */
export function QtWidgetFace({
  widget: w,
  displayValue,
  interactive = false,
  compact = false,
  lastTrace,
  hasClickHandler = false,
  clickHandlerLabel,
  hasNestedChildren = false,
  nestedChildCount = 0,
  tabTitles,
  onSelectTabChild,
  onButtonClick,
  onWidgetClick,
  onValueChange,
}: QtWidgetFaceProps) {
  const accent = QT_ACCENT_STYLES[w.color];
  const rawVal = w.value;
  const numVal = Number.parseFloat(rawVal);
  const valPct = Math.max(0, Math.min(100, Number.isFinite(numVal) ? numVal : 50));
  const isChecked = rawVal !== 'false' && rawVal !== '0';
  const effFont = getEffectiveBaseFont(w, compact);
  const fontStyleObj: CSSProperties = {
    fontSize: `${effFont.fontSize}px`,
    fontWeight: effFont.fontBold ? 700 : 400,
    fontStyle: effFont.fontItalic ? 'italic' : 'normal',
  };

  const content = (() => {
    switch (w.qtClass) {
      case 'QLabel':
        return (
          <div
            style={fontStyleObj}
            className="flex h-full w-full items-center truncate px-1 font-mono text-sky-200"
          >
            {rawVal || w.label}
          </div>
        );

    case 'QLineEdit':
      return (
        <div
          style={fontStyleObj}
          className="flex h-full w-full items-center justify-end rounded-xs border border-slate-700 bg-slate-900 px-1.5 font-mono text-white tabular-nums"
        >
          {interactive ? displayValue : rawVal || displayValue}
        </div>
      );

    case 'QLCDNumber':
      return (
        <div className="flex h-full w-full flex-col justify-center rounded-xs border border-slate-800 bg-[#040911] px-2 text-right">
          {interactive && lastTrace && !compact && (
            <span className="truncate font-mono text-[8.5px] text-sky-400/80">{lastTrace}</span>
          )}
          <span
            style={fontStyleObj}
            className="truncate font-mono leading-tight text-emerald-300 tabular-nums"
          >
            {interactive ? displayValue : rawVal || displayValue}
          </span>
        </div>
      );

    case 'QProgressBar':
      return (
        <div className="relative flex h-full w-full items-center rounded-xs border border-slate-700 bg-slate-900 p-0.5">
          <div
            className={`h-full rounded-xs transition-all ${accent.bar}`}
            style={{ width: `${valPct}%` }}
          />
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span
              style={fontStyleObj}
              className="truncate rounded-xs bg-slate-950/60 px-1.5 py-px font-mono text-white"
            >
              {w.label} {Math.round(valPct)}%
            </span>
          </div>
        </div>
      );

    case 'QFrame':
      return (
        <div
          style={fontStyleObj}
          className="flex h-full w-full items-center rounded-xs border border-dashed border-slate-600 bg-slate-900/40 px-2 font-mono text-slate-400"
        >
          <span className="h-px flex-1 bg-slate-700" />
          <span className="px-1.5">{rawVal || w.label}</span>
          <span className="h-px flex-1 bg-slate-700" />
        </div>
      );

    case 'QPixmap':
      return (
        <div
          className="flex h-full w-full flex-col items-center justify-center rounded-xs border border-sky-500/40 bg-[#041322] font-mono text-[9px] text-sky-300"
          style={{
            backgroundImage:
              'linear-gradient(135deg, rgba(56,189,248,0.18) 25%, transparent 25%), linear-gradient(225deg, rgba(16,185,129,0.18) 25%, transparent 25%)',
            backgroundSize: '16px 16px',
          }}
        >
          <span className="font-semibold">{rawVal || 'FB0'}</span>
        </div>
      );

    case 'QPushButton':
    case 'QToolButton': {
      const cls = `flex h-full w-full items-center justify-center rounded-xs border border-white/10 font-mono transition-colors ${accent.btn}`;
      return interactive ? (
        <button
          type="button"
          style={fontStyleObj}
          onClick={onButtonClick}
          title={w.action ? `${w.label} → ${w.action}` : w.label}
          className={cls}
        >
          <span className="truncate px-1">{w.label}</span>
        </button>
      ) : (
        <div style={fontStyleObj} className={cls}>
          <span className="truncate px-1">{w.label}</span>
        </div>
      );
    }

    case 'QCheckBox': {
      const inner = (
        <>
          <span
            className={`inline-flex h-3 w-3 shrink-0 items-center justify-center rounded-xs text-[8px] font-bold ${
              isChecked ? 'bg-emerald-500 text-slate-950' : 'border border-slate-500'
            }`}
          >
            {isChecked ? '✓' : ''}
          </span>
          <span className="truncate">{w.label}</span>
        </>
      );
      return interactive ? (
        <button
          type="button"
          style={fontStyleObj}
          onClick={() => onValueChange?.(isChecked ? 'false' : 'true')}
          className="flex h-full w-full items-center gap-1.5 rounded-xs bg-slate-900/80 px-1.5 text-left font-mono text-slate-200"
        >
          {inner}
        </button>
      ) : (
        <div
          style={fontStyleObj}
          className="flex h-full w-full items-center gap-1.5 rounded-xs bg-slate-900/80 px-1.5 font-mono text-slate-200"
        >
          {inner}
        </div>
      );
    }

    case 'QRadioButton': {
      const inner = (
        <>
          <span
            className={`inline-flex h-3 w-3 shrink-0 items-center justify-center rounded-full border ${
              isChecked ? 'border-sky-400' : 'border-slate-500'
            }`}
          >
            {isChecked && <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />}
          </span>
          <span className="truncate">{w.label}</span>
        </>
      );
      return interactive ? (
        <button
          type="button"
          style={fontStyleObj}
          onClick={() => onValueChange?.(isChecked ? 'false' : 'true')}
          className="flex h-full w-full items-center gap-1.5 rounded-xs bg-slate-900/80 px-1.5 text-left font-mono text-slate-200"
        >
          {inner}
        </button>
      ) : (
        <div
          style={fontStyleObj}
          className="flex h-full w-full items-center gap-1.5 rounded-xs bg-slate-900/80 px-1.5 font-mono text-slate-200"
        >
          {inner}
        </div>
      );
    }

    case 'QSlider':
      return (
        <div className="flex h-full w-full items-center gap-1.5 rounded-xs bg-slate-900/90 px-1.5">
          <span
            style={fontStyleObj}
            className="max-w-[42%] shrink-0 truncate font-mono text-slate-300"
          >
            {w.label}
          </span>
          {interactive ? (
            <input
              type="range"
              min={0}
              max={100}
              value={valPct}
              onChange={(e) => onValueChange?.(e.target.value)}
              className="h-1 min-w-0 flex-1 accent-sky-400"
            />
          ) : (
            <div className="relative h-1.5 flex-1 rounded-full bg-slate-700">
              <div
                className={`absolute inset-y-0 left-0 rounded-full ${accent.bar}`}
                style={{ width: `${valPct}%` }}
              />
            </div>
          )}
        </div>
      );

    case 'QDial': {
      const deg = -135 + (valPct / 100) * 270;
      return (
        <div className="flex h-full w-full flex-col items-center justify-center rounded-xs border border-slate-700/80 bg-slate-900/90 p-1">
          <div className="relative flex h-8 w-8 items-center justify-center rounded-full border-2 border-slate-600 bg-[#040911]">
            <div
              className="absolute inset-0 flex items-start justify-center p-0.5"
              style={{ transform: `rotate(${deg}deg)` }}
            >
              <span className={`h-2.5 w-1 rounded-full ${accent.bar}`} />
            </div>
            <span className="font-mono text-[8px] font-bold text-slate-100 tabular-nums">
              {Math.round(valPct)}
            </span>
          </div>
          <span className="mt-0.5 truncate font-mono text-[8px] text-slate-400">{w.label}</span>
        </div>
      );
    }

    case 'QSpinBox':
    case 'QDoubleSpinBox': {
      const step = w.qtClass === 'QDoubleSpinBox' ? 0.25 : 1;
      const shown = Number.isFinite(numVal)
        ? w.qtClass === 'QDoubleSpinBox'
          ? numVal.toFixed(2)
          : String(Math.round(numVal))
        : rawVal || '0';
      return (
        <div className="flex h-full w-full items-center justify-between gap-1 rounded-xs border border-slate-700 bg-slate-900 px-1 font-mono text-[9px] text-slate-100">
          <span className="shrink-0 text-[8.5px] text-slate-400">{w.label}</span>
          <div className="flex shrink-0 items-center gap-0.5">
            {interactive && (
              <button
                type="button"
                onClick={() => onValueChange?.(String((Number.isFinite(numVal) ? numVal : 0) - step))}
                className="rounded bg-slate-800 px-1 text-slate-300 hover:bg-slate-700"
              >
                −
              </button>
            )}
            <span className="min-w-[18px] text-center font-semibold tabular-nums">{shown}</span>
            {interactive && (
              <button
                type="button"
                onClick={() => onValueChange?.(String((Number.isFinite(numVal) ? numVal : 0) + step))}
                className="rounded bg-slate-800 px-1 text-slate-300 hover:bg-slate-700"
              >
                +
              </button>
            )}
          </div>
        </div>
      );
    }

    case 'QComboBox':
      return (
        <div
          style={fontStyleObj}
          className="flex h-full w-full items-center justify-between gap-1 rounded-xs border border-slate-700 bg-slate-900 px-2 font-mono text-sky-200"
        >
          <span className="truncate">{rawVal || w.label}</span>
          <span className="shrink-0 text-[8px] text-slate-400">▾</span>
        </div>
      );

    case 'QTextEdit':
      return (
        <div
          style={fontStyleObj}
          className="flex h-full w-full flex-col overflow-hidden rounded-xs border border-slate-700 bg-[#040911] p-1.5 font-mono leading-snug text-slate-300"
        >
          <span className="whitespace-pre-line break-words">{rawVal || w.label}</span>
        </div>
      );

    case 'QDateTimeEdit':
      return (
        <div
          style={fontStyleObj}
          className="flex h-full w-full items-center justify-between rounded-xs border border-slate-700 bg-slate-900 px-2 font-mono text-sky-300 tabular-nums"
        >
          <span className="text-[8px] font-normal text-slate-400">{w.label}</span>
          <span>{rawVal || '00:00:00'}</span>
        </div>
      );

    case 'QGroupBox':
      return (
        <div className="relative flex h-full w-full flex-col rounded-xs border border-slate-600/80 bg-slate-900/25 p-1">
          <span
            style={fontStyleObj}
            className="inline-block w-fit bg-[#060E1A] px-1 font-mono leading-none text-slate-300"
          >
            {w.label}
          </span>
        </div>
      );

    case 'QTabWidget': {
      const tabs =
        tabTitles && tabTitles.length > 0
          ? tabTitles
          : (rawVal || 'Main | IO').split('|').map((s) => s.trim()).filter(Boolean);
      const activeIdx = Math.max(0, Math.min(Math.max(0, tabs.length - 1), w.activeChildIdx ?? 0));
      return (
        <div className="flex h-full w-full flex-col rounded-xs border border-slate-700 bg-slate-950/90 font-mono">
          <div className="flex h-[18px] shrink-0 items-stretch gap-0.5 border-b border-slate-800 bg-slate-900/90 p-0.5">
            {tabs.slice(0, 5).map((t, idx) => {
              const isActive = idx === activeIdx;
              const cls = `flex min-w-0 flex-1 items-center justify-center truncate rounded-xs px-1 leading-none transition-colors ${
                isActive ? `${accent.bar} text-slate-950` : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
              }`;
              return onSelectTabChild ? (
                <button
                  key={`${t}-${idx}`}
                  type="button"
                  style={fontStyleObj}
                  aria-label={`Switch to tab ${t}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectTabChild(idx);
                  }}
                  className={`pointer-events-auto cursor-pointer ${cls}`}
                >
                  <span className="truncate">{t}</span>
                </button>
              ) : (
                <div key={`${t}-${idx}`} style={fontStyleObj} className={cls}>
                  <span className="truncate">{t}</span>
                </div>
              );
            })}
          </div>
          {!hasNestedChildren && (
            <div className="flex flex-1 items-center justify-center text-[7.5px] text-slate-500">
              Empty tabs — click + Add Tab Page
            </div>
          )}
        </div>
      );
    }

    case 'QScrollArea':
      return (
        <div className="flex h-full w-full items-stretch rounded-xs border border-slate-700 bg-slate-900/45">
          <div className="flex-1 truncate p-1 font-mono text-[8.5px] text-slate-300">
            {hasNestedChildren ? '' : rawVal || w.label}
          </div>
          <div className="w-1.5 bg-slate-800 p-px">
            <div className="h-1/2 w-full rounded-full bg-slate-500" />
          </div>
        </div>
      );

    case 'QSplitter':
      return (
        <div className="flex h-full w-full items-stretch rounded-xs border border-slate-700/80 bg-slate-900/35 font-mono text-[8.5px] text-slate-300">
          {hasNestedChildren ? (
            <div className="h-full w-full" />
          ) : (
            <>
              <div className="flex flex-1 items-center justify-center border-r border-slate-600">A</div>
              <div className="flex flex-1 items-center justify-center">B</div>
            </>
          )}
        </div>
      );

    case 'QStackedWidget':
      return (
        <div className="flex h-full w-full items-center justify-center rounded-xs border border-sky-500/40 bg-slate-900/35 font-mono text-[8.5px] text-sky-200">
          {hasNestedChildren ? null : rawVal || w.label}
        </div>
      );

    case 'QListWidget': {
      const items = (rawVal || w.label).split('·').map((s) => s.trim()).filter(Boolean);
      return (
        <div
          style={fontStyleObj}
          className="flex h-full w-full flex-col divide-y divide-slate-800 overflow-hidden rounded-xs border border-slate-700 bg-[#040911] font-mono text-slate-200"
        >
          {items.slice(0, 4).map((item, idx) => (
            <div key={item + idx} className={`truncate px-1.5 py-1 ${idx === 0 ? 'bg-sky-500/20 text-sky-200' : ''}`}>
              {item}
            </div>
          ))}
        </div>
      );
    }

    case 'QTableWidget': {
      const cells = (rawVal || 'K:V | K:V').split('|').map((s) => s.trim()).filter(Boolean);
      return (
        <div
          style={fontStyleObj}
          className="grid h-full w-full grid-cols-2 gap-px overflow-hidden rounded-xs border border-slate-700 bg-slate-700 font-mono"
        >
          {cells.slice(0, 4).map((c, idx) => {
            const [k, v] = c.split(':');
            return (
              <div key={c + idx} className="flex flex-col justify-center bg-[#040911] px-1.5">
                <span className="truncate text-slate-400">{k?.trim()}</span>
                <span className="truncate font-semibold text-emerald-300 tabular-nums">{v?.trim() || '—'}</span>
              </div>
            );
          })}
        </div>
      );
    }

    case 'QVBoxLayout':
    case 'QHBoxLayout':
    case 'QGridLayout':
      return (
        <div
          className={`flex h-full w-full items-center justify-center rounded-xs border border-dashed ${
            hasNestedChildren
              ? 'border-sky-500/35 bg-sky-950/15'
              : 'border-sky-500/55 bg-sky-500/10'
          } font-mono text-[8.5px] text-sky-300 ${
            w.qtClass === 'QVBoxLayout' ? 'flex-col' : 'flex-row'
          }`}
        >
          {!hasNestedChildren && (
            <span className="truncate px-1">
              {w.qtClass}
              {nestedChildCount > 0 ? ` (${nestedChildCount})` : ' · empty'}
            </span>
          )}
        </div>
      );

    case 'QStatusBar':
      return (
        <div
          style={fontStyleObj}
          className="flex h-full w-full items-center truncate border-t border-slate-700 bg-slate-900 px-1.5 font-mono text-slate-300"
        >
          {rawVal || w.label}
        </div>
      );

    case 'QMenuBar':
      return (
        <div
          style={fontStyleObj}
          className="flex h-full w-full items-center gap-2 border-b border-slate-700 bg-slate-900 px-1.5 font-mono text-slate-200"
        >
          <span className="truncate">{rawVal || 'File  Edit  View'}</span>
        </div>
      );

    case 'QToolBar':
      return (
        <div
          style={fontStyleObj}
          className="flex h-full w-full items-center justify-around rounded-xs border border-slate-700 bg-slate-900/95 px-1 font-mono text-sky-300"
        >
          {(rawVal || 'Run | Step | Flash')
            .split('|')
            .slice(0, 4)
            .map((t, idx) => (
              <span key={t + idx} className="truncate px-1">
                {t.trim()}
              </span>
            ))}
        </div>
      );

    case 'QDialog':
      return (
        <div
          style={fontStyleObj}
          className="flex h-full w-full flex-col overflow-hidden rounded-xs border border-violet-400/60 bg-slate-900/80 font-mono"
        >
          <div className="bg-violet-600/80 px-1.5 py-0.5 leading-tight text-white">
            {w.label}
          </div>
          {!hasNestedChildren && (
            <div className="flex-1 truncate p-1.5 text-slate-200">{rawVal || 'Confirm action'}</div>
          )}
        </div>
      );

    case 'QMessageBox':
      return (
        <div
          style={fontStyleObj}
          className="flex h-full w-full flex-col items-center justify-center gap-0.5 rounded-xs border border-amber-400/70 bg-amber-950/60 px-1.5 font-mono text-amber-200"
        >
          <span>{w.label}</span>
          <span className="truncate opacity-85">{rawVal || 'OK'}</span>
        </div>
      );

    // -----------------------------------------------------------------------
    // Hardware Sensors, Displays, Actuators, Audio & ICs (18 Qt<T> bindings)
    // -----------------------------------------------------------------------
    case 'QUltrasonicSensor': {
      const cm = Math.max(2, Math.min(400, Number.isFinite(numVal) ? Math.round(numVal) : 42));
      const pct = Math.max(4, Math.min(100, Math.round((1 - cm / 400) * 100)));
      return (
        <div className="flex h-full w-full flex-col justify-between rounded-xs border border-sky-500/50 bg-[#071525] p-1 font-mono text-[8.5px] text-sky-100">
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1">
              <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border border-sky-300 bg-slate-800 text-[6px] text-sky-300">T</span>
              <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border border-emerald-300 bg-slate-800 text-[6px] text-emerald-300">R</span>
            </div>
            <span className="truncate font-bold text-sky-300 tabular-nums">{cm} cm</span>
          </div>
          {interactive ? (
            <input
              type="range"
              min={2}
              max={400}
              value={cm}
              onChange={(e) => onValueChange?.(e.target.value)}
              className="h-1 w-full accent-sky-400"
            />
          ) : (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div className="h-full bg-sky-400" style={{ width: `${pct}%` }} />
            </div>
          )}
          <div className="flex items-center justify-between text-[7.5px] text-slate-400">
            <span className="truncate">{w.label}</span>
            <span className="tabular-nums">{w.pins?.length ? `G${w.pins.slice(0, 2).join(',')}` : 'TRIG/ECHO'}</span>
          </div>
        </div>
      );
    }

    case 'QThermistorSensor': {
      const tempC = Math.max(-20, Math.min(100, Number.isFinite(numVal) ? Math.round(numVal) : 22));
      const pct = Math.max(5, Math.min(100, Math.round(((tempC + 20) / 120) * 100)));
      const hot = tempC >= 35;
      return (
        <div className={`flex h-full w-full flex-col justify-between rounded-xs border p-1 font-mono text-[8.5px] ${hot ? 'border-rose-400/70 bg-rose-950/60' : 'border-emerald-500/40 bg-[#081722]'}`}>
          <div className="flex items-center justify-between gap-1">
            <span className="truncate text-[8px] text-slate-300">{w.label}</span>
            <span className={`font-bold tabular-nums ${hot ? 'text-rose-300' : 'text-emerald-300'}`}>{tempC}°C</span>
          </div>
          {interactive ? (
            <input
              type="range"
              min={-20}
              max={100}
              value={tempC}
              onChange={(e) => onValueChange?.(e.target.value)}
              className="h-1 w-full accent-rose-400"
            />
          ) : (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div className={hot ? 'h-full bg-rose-400' : 'h-full bg-emerald-400'} style={{ width: `${pct}%` }} />
            </div>
          )}
          <div className="flex justify-between text-[7px] text-slate-400">
            <span>NTC 10K</span>
            <span className="tabular-nums">{w.pins?.length ? `ADC G${w.pins[0]}` : 'ADC1'}</span>
          </div>
        </div>
      );
    }

    case 'QPhotoresistorSensor': {
      const lux = Math.max(0, Math.min(4095, Number.isFinite(numVal) ? Math.round(numVal) : 640));
      const pct = Math.max(5, Math.min(100, Math.round((lux / 4095) * 100)));
      return (
        <div className="flex h-full w-full flex-col justify-between rounded-xs border border-amber-400/50 bg-[#1c1607] p-1 font-mono text-[8.5px]">
          <div className="flex items-center justify-between gap-1">
            <span className="truncate text-[8px] text-amber-100">{w.label}</span>
            <span className="font-bold text-amber-300 tabular-nums">{lux} lx</span>
          </div>
          {interactive ? (
            <input
              type="range"
              min={0}
              max={4095}
              value={lux}
              onChange={(e) => onValueChange?.(e.target.value)}
              className="h-1 w-full accent-amber-400"
            />
          ) : (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div className="h-full bg-amber-400" style={{ width: `${pct}%` }} />
            </div>
          )}
          <div className="flex justify-between text-[7px] text-amber-200/70">
            <span>LDR</span>
            <span className="tabular-nums">{w.pins?.length ? `ADC G${w.pins[0]}` : 'ADC1'}</span>
          </div>
        </div>
      );
    }

    case 'QJoystickInput': {
      const parts = (rawVal || '50,50,0').split(',').map((s) => Number.parseInt(s.trim(), 10));
      const jx = Math.max(0, Math.min(100, Number.isFinite(parts[0]) ? parts[0] : 50));
      const jy = Math.max(0, Math.min(100, Number.isFinite(parts[1]) ? parts[1] : 50));
      const sw = parts[2] === 1;
      return (
        <div className="flex h-full w-full flex-col items-center justify-between rounded-xs border border-violet-400/50 bg-[#0d1120] p-1 font-mono text-[7.5px] text-slate-300">
          <div className="relative flex aspect-square w-full max-w-[46px] flex-1 items-center justify-center rounded-full border border-slate-600 bg-slate-950">
            <span className="absolute h-px w-full bg-slate-700" />
            <span className="absolute h-full w-px bg-slate-700" />
            <span
              className={`absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border ${sw ? 'border-emerald-300 bg-emerald-400' : 'border-violet-200 bg-violet-500'}`}
              style={{ left: `${jx}%`, top: `${jy}%` }}
            />
          </div>
          <span className="truncate text-[7px] text-violet-200 tabular-nums">{jx},{jy}{sw ? ' SW' : ''}</span>
        </div>
      );
    }

    case 'QPotentiometerDial': {
      const adc = Math.max(0, Math.min(4095, Number.isFinite(numVal) ? Math.round(numVal) : 2048));
      const deg = -135 + (adc / 4095) * 270;
      return (
        <div className="flex h-full w-full flex-col items-center justify-center rounded-xs border border-amber-400/50 bg-[#12110c] p-1 font-mono">
          <div className="relative flex h-8 w-8 items-center justify-center rounded-full border-2 border-amber-500/70 bg-slate-950">
            <div className="absolute inset-0 flex items-start justify-center p-0.5" style={{ transform: `rotate(${deg}deg)` }}>
              <span className="h-2.5 w-1 rounded-full bg-amber-300" />
            </div>
            <span className="text-[7px] font-bold text-amber-200 tabular-nums">{Math.round((adc / 4095) * 100)}%</span>
          </div>
          <span className="mt-0.5 truncate text-[7px] text-slate-300 tabular-nums">{w.label} · {adc}</span>
        </div>
      );
    }

    case 'QHardwareButton': {
      const pressed = rawVal === '1' || rawVal === 'true';
      const inner = (
        <div className="flex h-full w-full items-center justify-between gap-1.5 rounded-xs border border-emerald-500/50 bg-slate-900 px-1.5 font-mono text-[8.5px] text-slate-200">
          <span className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${pressed ? 'border-emerald-300 bg-emerald-500 text-slate-950' : 'border-slate-500 bg-slate-800 text-slate-300'}`}>
            ●
          </span>
          <div className="min-w-0 flex-1 text-right">
            <div className="truncate font-semibold">{w.label}</div>
            <div className="text-[7px] text-emerald-300">{pressed ? 'LOW (0)' : 'PULL_UP'}</div>
          </div>
        </div>
      );
      return interactive ? (
        <button type="button" onClick={() => onValueChange?.(pressed ? '0' : '1')} className="h-full w-full text-left">
          {inner}
        </button>
      ) : (
        inner
      );
    }

    case 'QLcd1602Display': {
      const lines = (rawVal || 'CQNL Ready|22C OK').split('|');
      const r0 = (lines[0] ?? '').padEnd(16, ' ').slice(0, 16);
      const r1 = (lines[1] ?? '').padEnd(16, ' ').slice(0, 16);
      return (
        <div className="flex h-full w-full flex-col justify-center rounded-xs border-2 border-slate-700 bg-[#1a3c22] px-1.5 py-0.5 font-mono text-[8.5px] leading-tight tracking-wider text-lime-200 shadow-inner">
          <div className="truncate">{r0}</div>
          <div className="truncate opacity-90">{r1}</div>
        </div>
      );
    }

    case 'QSevenSegDisplay': {
      const digitChar = (rawVal || '7').trim().slice(-1);
      const segMap: Record<string, string> = {
        '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc',
        '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg',
        A: 'abcefg', b: 'cdefg', C: 'adef', d: 'bcdeg', E: 'adefg', F: 'aefg',
      };
      const on = segMap[digitChar] ?? segMap[digitChar.toUpperCase()] ?? 'abc';
      const fill = (s: string) => (on.includes(s) ? '#fb7185' : '#261419');
      return (
        <div className="flex h-full w-full flex-col items-center justify-center rounded-xs border border-rose-500/40 bg-[#0d0608] p-1">
          <svg viewBox="0 0 36 56" className="h-full max-h-[48px] w-auto" aria-label={`7-segment digit ${digitChar}`}>
            <rect x="7" y="3" width="22" height="5" rx="2" fill={fill('a')} />
            <rect x="28" y="8" width="5" height="18" rx="2" fill={fill('b')} />
            <rect x="28" y="30" width="5" height="18" rx="2" fill={fill('c')} />
            <rect x="7" y="48" width="22" height="5" rx="2" fill={fill('d')} />
            <rect x="3" y="30" width="5" height="18" rx="2" fill={fill('e')} />
            <rect x="3" y="8" width="5" height="18" rx="2" fill={fill('f')} />
            <rect x="7" y="25.5" width="22" height="5" rx="2" fill={fill('g')} />
          </svg>
        </div>
      );
    }

    case 'QLedBarGraph': {
      const lit = Math.max(0, Math.min(10, Number.isFinite(numVal) ? Math.round(numVal) : 6));
      return (
        <div className="flex h-full w-full flex-col justify-between rounded-xs border border-slate-700 bg-[#090d14] p-1 font-mono">
          <div className="flex flex-1 items-stretch gap-0.5">
            {Array.from({ length: 10 }, (_, idx) => {
              const active = idx < lit;
              const tone = idx < 6 ? 'bg-emerald-400' : idx < 8 ? 'bg-amber-400' : 'bg-rose-500';
              return <div key={idx} className={`flex-1 rounded-[1px] ${active ? tone : 'bg-slate-800'}`} />;
            })}
          </div>
          <div className="flex justify-between pt-0.5 text-[7px] text-slate-400">
            <span>{w.label}</span>
            <span className="tabular-nums">{lit}/10</span>
          </div>
        </div>
      );
    }

    case 'QRgbLedIndicator': {
      const rgb = (rawVal || '56,189,248').split(',').map((s) => Math.max(0, Math.min(255, Number.parseInt(s.trim(), 10) || 0)));
      const css = `rgb(${rgb[0] ?? 56}, ${rgb[1] ?? 189}, ${rgb[2] ?? 248})`;
      return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 rounded-xs border border-slate-700 bg-[#090f1a] p-1 font-mono">
          <span
            className="h-5 w-5 rounded-full border border-white/40"
            style={{ backgroundColor: css, boxShadow: `0 0 10px ${css}` }}
          />
          <span className="truncate text-[7px] text-slate-300 tabular-nums">
            {rgb[0] ?? 0},{rgb[1] ?? 0},{rgb[2] ?? 0}
          </span>
        </div>
      );
    }

    case 'QStatusLed': {
      const on = rawVal !== '0' && rawVal !== 'false';
      const inner = (
        <div className="flex h-full w-full items-center justify-between gap-1.5 rounded-xs border border-slate-700 bg-[#090f1a] px-1.5 font-mono text-[8px]">
          <span
            className={`h-4 w-4 shrink-0 rounded-full border border-white/30 ${on ? accent.bar : 'bg-slate-800'}`}
            style={on ? { boxShadow: `0 0 8px ${accent.hex}` } : undefined}
          />
          <div className="min-w-0 flex-1 text-right">
            <div className="truncate text-slate-200">{w.label}</div>
            <div className="text-[7px] text-slate-400">{on ? 'HIGH' : 'LOW'}</div>
          </div>
        </div>
      );
      return interactive ? (
        <button type="button" onClick={() => onValueChange?.(on ? '0' : '1')} className="h-full w-full text-left">
          {inner}
        </button>
      ) : (
        inner
      );
    }

    case 'QSpiTftDisplay':
      return (
        <div className="flex h-full w-full flex-col overflow-hidden rounded-xs border-2 border-slate-600 bg-[#030b16] p-1 font-mono text-[8px]">
          <div className="flex items-center justify-between border-b border-sky-500/30 pb-0.5 text-sky-300">
            <span className="truncate font-semibold">{w.label}</span>
            <span className="text-[7px] opacity-80">SPI2</span>
          </div>
          <div className="flex flex-1 flex-col items-center justify-center gap-1 py-0.5">
            <span className="text-[9px] font-bold text-white tabular-nums">{rawVal || '240x240'}</span>
            <div className="flex h-1.5 w-4/5 gap-0.5">
              <span className="flex-1 rounded-xs bg-sky-500" />
              <span className="flex-1 rounded-xs bg-emerald-400" />
              <span className="flex-1 rounded-xs bg-violet-400" />
            </div>
          </div>
          <div className="truncate text-center text-[6.5px] text-slate-400">RGB565 /dev/fb1</div>
        </div>
      );

    case 'QOled128x64Display':
      return (
        <div className="flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border-2 border-slate-600 bg-[#020f14] p-1 font-mono text-[8px] text-cyan-200">
          <div className="flex items-center justify-between text-[7px] text-cyan-300/80">
            <span>{w.label}</span>
            <span>1bpp</span>
          </div>
          <div className="truncate text-center text-[9px] font-bold tracking-wider text-cyan-200">
            {rawVal || '128x64'}
          </div>
          <div className="h-1 w-full bg-cyan-950">
            <div className="h-full w-2/3 bg-cyan-300" />
          </div>
        </div>
      );

    case 'QServoGauge': {
      const deg = Math.max(0, Math.min(180, Number.isFinite(numVal) ? Math.round(numVal) : 90));
      const rot = -90 + deg;
      return (
        <div className="flex h-full w-full flex-col items-center justify-between rounded-xs border border-violet-400/50 bg-[#0e0c1a] p-1 font-mono text-[8px]">
          <div className="relative flex h-6 w-12 items-end justify-center overflow-hidden border-b border-slate-600">
            <div className="absolute bottom-0 h-5 w-1 origin-bottom rounded-full bg-violet-400" style={{ transform: `rotate(${rot}deg)` }} />
            <span className="z-10 h-2 w-2 rounded-full bg-white" />
          </div>
          {interactive ? (
            <input
              type="range"
              min={0}
              max={180}
              value={deg}
              onChange={(e) => onValueChange?.(e.target.value)}
              className="h-1 w-full accent-violet-400"
            />
          ) : null}
          <span className="truncate text-violet-200 tabular-nums">{w.label} {deg}°</span>
        </div>
      );
    }

    case 'QDcMotorDrive': {
      const pwm = Math.max(-255, Math.min(255, Number.isFinite(numVal) ? Math.round(numVal) : 120));
      const pct = Math.round((Math.abs(pwm) / 255) * 100);
      return (
        <div className="flex h-full w-full flex-col justify-between rounded-xs border border-amber-500/50 bg-[#171209] p-1 font-mono text-[8px]">
          <div className="flex items-center justify-between gap-1">
            <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-amber-400 text-[8px] font-bold text-amber-300">
              {pwm >= 0 ? '↻' : '↺'}
            </span>
            <span className="font-bold text-amber-200 tabular-nums">PWM {pwm}</span>
          </div>
          {interactive ? (
            <input
              type="range"
              min={-255}
              max={255}
              value={pwm}
              onChange={(e) => onValueChange?.(e.target.value)}
              className="h-1 w-full accent-amber-400"
            />
          ) : (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div className="h-full bg-amber-400" style={{ width: `${pct}%` }} />
            </div>
          )}
          <span className="truncate text-[7px] text-slate-400">{w.label} · L293D</span>
        </div>
      );
    }

    case 'QBuzzerOutput': {
      const hz = Math.max(0, Math.min(8000, Number.isFinite(numVal) ? Math.round(numVal) : 440));
      const inner = (
        <div className="flex h-full w-full items-center justify-between gap-1 rounded-xs border border-amber-400/50 bg-[#151109] px-1.5 font-mono text-[8px]">
          <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-amber-400/80 bg-slate-950 text-[8px] text-amber-300">
            ♪
          </span>
          <div className="min-w-0 flex-1 text-right">
            <div className="truncate font-semibold text-amber-200">{w.label}</div>
            <div className="text-[7px] text-slate-300 tabular-nums">{hz} Hz</div>
          </div>
        </div>
      );
      return interactive ? (
        <button type="button" onClick={onButtonClick} className="h-full w-full text-left">
          {inner}
        </button>
      ) : (
        inner
      );
    }

    case 'QShiftReg74hc595': {
      const byteVal = Number.parseInt(rawVal || '0x3F', rawVal.startsWith('0x') ? 16 : 10);
      const mask = Number.isFinite(byteVal) ? byteVal & 0xff : 0x3f;
      return (
        <div className="flex h-full w-full flex-col justify-between rounded-xs border border-violet-400/50 bg-[#0d0d1a] p-1 font-mono text-[7.5px]">
          <div className="flex justify-between text-violet-200">
            <span>{w.label}</span>
            <span className="tabular-nums">0x{mask.toString(16).toUpperCase().padStart(2, '0')}</span>
          </div>
          <div className="flex flex-1 items-center gap-0.5 pt-0.5">
            {Array.from({ length: 8 }, (_, bit) => {
              const on = Boolean((mask >> (7 - bit)) & 1);
              return (
                <div
                  key={bit}
                  className={`flex h-full flex-1 items-center justify-center rounded-[1px] text-[6.5px] font-bold ${
                    on ? 'bg-violet-400 text-slate-950' : 'bg-slate-800 text-slate-500'
                  }`}
                >
                  {on ? '1' : '0'}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    case 'QCameraModule':
      return (
        <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 rounded-xs border border-slate-500 bg-[#090d14] p-1 font-mono text-[7.5px]">
          <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-slate-400 bg-slate-950">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-500/70" />
          </span>
          <span className="truncate font-semibold text-slate-200">{w.label}</span>
          <span className="text-[7px] text-sky-300">{rawVal || 'QVGA'}</span>
        </div>
      );

    case 'QWiFiClient':
    case 'QBleGatt': {
      const isWifi = w.qtClass === 'QWiFiClient';
      const offline = /offline|sleep|closed/i.test(rawVal);
      const inner = (
        <div className={`flex h-full w-full items-center gap-1.5 rounded-xs border px-1.5 py-1 font-mono text-[8px] ${
          offline
            ? 'border-slate-600 bg-slate-950 text-slate-400'
            : isWifi
              ? 'border-sky-400/60 bg-[#071626] text-sky-100'
              : 'border-indigo-400/60 bg-[#0d1026] text-indigo-100'
        }`}>
          <span className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold ${
            offline ? 'bg-slate-800 text-slate-500' : isWifi ? 'bg-sky-500/25 text-sky-300' : 'bg-indigo-500/25 text-indigo-300'
          }`}>
            {isWifi ? '≋' : 'ᛒ'}
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate font-semibold">{w.label}</div>
            <div className={`truncate text-[7px] tabular-nums ${offline ? 'text-slate-500' : isWifi ? 'text-sky-300' : 'text-indigo-300'}`}>
              {rawVal || (isWifi ? 'STA · -52dBm' : 'ADV · 1 peer')}
            </div>
          </div>
        </div>
      );
      return interactive ? (
        <button type="button" onClick={onWidgetClick ?? onButtonClick} className="h-full w-full text-left">
          {inner}
        </button>
      ) : inner;
    }

    case 'QHttpRequest':
    case 'QWebSocket':
    case 'QMqttClient':
    case 'QMeshPeer': {
      const tag =
        w.qtClass === 'QHttpRequest'
          ? 'HTTP'
          : w.qtClass === 'QWebSocket'
            ? 'WS'
            : w.qtClass === 'QMqttClient'
              ? 'MQTT'
              : 'MESH';
      const tone =
        w.qtClass === 'QHttpRequest'
          ? 'border-emerald-400/60 bg-[#071a14] text-emerald-100'
          : w.qtClass === 'QWebSocket'
            ? 'border-violet-400/60 bg-[#130d24] text-violet-100'
            : w.qtClass === 'QMqttClient'
              ? 'border-amber-400/60 bg-[#1b1507] text-amber-100'
              : 'border-emerald-400/60 bg-[#091815] text-emerald-100';
      const badgeTone =
        w.qtClass === 'QHttpRequest'
          ? 'bg-emerald-500/25 text-emerald-300'
          : w.qtClass === 'QWebSocket'
            ? 'bg-violet-500/25 text-violet-300'
            : w.qtClass === 'QMqttClient'
              ? 'bg-amber-500/25 text-amber-300'
              : 'bg-teal-500/25 text-teal-300';
      const inner = (
        <div className={`flex h-full w-full items-center gap-1.5 rounded-xs border px-1.5 py-1 font-mono text-[8px] ${tone}`}>
          <span className={`shrink-0 rounded px-1 py-0.5 text-[7px] font-bold tracking-tight ${badgeTone}`}>
            {tag}
          </span>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate font-semibold">{w.label}</div>
            <div className="truncate text-[7px] opacity-85 tabular-nums">{rawVal || w.action}</div>
          </div>
        </div>
      );
      return interactive ? (
        <button type="button" onClick={onWidgetClick ?? onButtonClick} className="h-full w-full text-left">
          {inner}
        </button>
      ) : inner;
    }

      default:
        return (
          <div className="flex h-full w-full items-center justify-center bg-slate-900 font-mono text-[9px] text-slate-300">
            {w.label}
          </div>
        );
    }
  })();

  const nativelyInteractive =
    w.qtClass === 'QPushButton' ||
    w.qtClass === 'QToolButton' ||
    w.qtClass === 'QCheckBox' ||
    w.qtClass === 'QRadioButton' ||
    w.qtClass === 'QSlider' ||
    w.qtClass === 'QSpinBox' ||
    w.qtClass === 'QDoubleSpinBox' ||
    w.qtClass === 'QUltrasonicSensor' ||
    w.qtClass === 'QThermistorSensor' ||
    w.qtClass === 'QPhotoresistorSensor' ||
    w.qtClass === 'QHardwareButton' ||
    w.qtClass === 'QStatusLed' ||
    w.qtClass === 'QServoGauge' ||
    w.qtClass === 'QDcMotorDrive' ||
    w.qtClass === 'QBuzzerOutput' ||
    w.qtClass === 'QWiFiClient' ||
    w.qtClass === 'QHttpRequest' ||
    w.qtClass === 'QWebSocket' ||
    w.qtClass === 'QMqttClient' ||
    w.qtClass === 'QBleGatt' ||
    w.qtClass === 'QMeshPeer';

  if (interactive && hasClickHandler && onWidgetClick && !nativelyInteractive) {
    return (
      <button
        type="button"
        onClick={onWidgetClick}
        title={clickHandlerLabel ?? `#${w.id}.onClick`}
        className="relative flex h-full w-full cursor-pointer items-center overflow-hidden rounded-xs text-left ring-1 ring-sky-400/50 transition-shadow hover:bg-sky-500/15 hover:ring-sky-300 focus:outline-none focus:ring-2 focus:ring-sky-400"
      >
        {content}
      </button>
    );
  }

  return content;
}
