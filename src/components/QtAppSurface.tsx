import { useState } from 'react';
import { getEsp32Profile, type Esp32BoardConfig } from '../engine/esp32s3';
import {
  getHandlersForWidget,
  type HandlerEventType,
  type QtLispHandler,
} from '../engine/lisp_handlers';
import { evaluateQtButtonAction } from '../engine/qt_fb1';
import { getDirectChildren, getTabTitlesForWidget, resolveStaticLayout } from '../engine/qt_nested_layout';
import {
  VIRTUAL_VERB_LABELS,
  getVirtualProfileForWidget,
  type VirtualInteractionVerb,
} from '../engine/sensor_handlers';
import type { QtCanvasWidget } from '../engine/qt_wysiwyg';
import type { CalcOp } from '../engine/ui_hwa';
import { QtWidgetFace } from './QtWidgetRenderer';

interface QtAppSurfaceProps {
  config: Esp32BoardConfig;
  appName: string;
  widgets: QtCanvasWidget[];
  handlers?: QtLispHandler[];
  fsmStateId?: string;
  displayValue: string;
  lastTrace: string;
  onCalcDigit: (digit: string) => void;
  onCalcOp: (op: CalcOp) => void;
  onCalcClear: () => void;
  onCalcNeg: () => void;
  onCalcEquals: () => void;
  onCustomLispEval: (expr: string, output: string[], error: string | null) => void;
  onUpdateWidgetValue?: (id: string, value: string) => void;
  onUpdateWidgetActiveChild?: (id: string, activeChildIdx: number) => void;
  onTriggerWidgetEvent?: (widgetId: string, event: HandlerEventType) => boolean;
  onSimulateVirtualStep?: (widgetId: string, verb?: VirtualInteractionVerb) => string | null;
}

export function QtAppSurface({
  config,
  appName,
  widgets,
  handlers = [],
  fsmStateId,
  displayValue,
  lastTrace,
  onCalcDigit,
  onCalcOp,
  onCalcClear,
  onCalcNeg,
  onCalcEquals,
  onCustomLispEval,
  onUpdateWidgetValue,
  onUpdateWidgetActiveChild,
  onTriggerWidgetEvent,
  onSimulateVirtualStep,
}: QtAppSurfaceProps) {
  const meta = getEsp32Profile(config.profile);
  const screenW = meta.hasScreen ? meta.width : 240;
  const screenH = meta.hasScreen ? meta.height : 240;
  const [lastAction, setLastAction] = useState<string>('');

  // Fit inside the 310px left rail cleanly while keeping true aspect ratio
  const targetW = 248;
  const scale = targetW / screenW;
  const stageH = Math.round(screenH * scale);
  const staticLayout = resolveStaticLayout(widgets, screenW, screenH);

  const handleSetVal = (w: QtCanvasWidget, nextVal: string) => {
    onUpdateWidgetValue?.(w.id, nextVal);
    const ev: HandlerEventType =
      w.qtClass === 'QCheckBox' || w.qtClass === 'QRadioButton' || w.qtClass === 'QToggleSwitch'
        ? 'onToggle'
        : 'onChange';
    const fired = onTriggerWidgetEvent?.(w.id, ev) ?? false;
    setLastAction(fired ? `#${w.id}.${ev} (${nextVal})` : `${w.id} = ${nextVal}`);
  };

  const handleWidgetClick = (w: QtCanvasWidget) => {
    const vProfile = getVirtualProfileForWidget(w);
    if (vProfile && onSimulateVirtualStep) {
      const trace = onSimulateVirtualStep(w.id, vProfile.defaultVerb);
      if (trace) {
        setLastAction(trace);
        return;
      }
    }
    const fired = onTriggerWidgetEvent?.(w.id, 'onClick') ?? false;
    if (fired) {
      setLastAction(`#${w.id}.onClick fired`);
    }
  };

  const handleButtonClick = (w: QtCanvasWidget) => {
    const fired = onTriggerWidgetEvent?.(w.id, 'onClick') ?? false;
    const intent = evaluateQtButtonAction(w.action, w.label);
    if (intent.kind === 'digit') {
      setLastAction(fired ? `#${w.id}.onClick · digit ${intent.digit}` : `digit ${intent.digit}`);
      onCalcDigit(intent.digit);
    } else if (intent.kind === 'op') {
      setLastAction(fired ? `#${w.id}.onClick · op ${intent.op}` : `op ${intent.op}`);
      onCalcOp(intent.op);
    } else if (intent.kind === 'clear') {
      setLastAction(fired ? `#${w.id}.onClick · reset 0` : 'reset 0');
      onCalcClear();
    } else if (intent.kind === 'neg') {
      setLastAction('negate');
      onCalcNeg();
    } else if (intent.kind === 'equals') {
      setLastAction(fired ? `#${w.id}.onClick · eval =` : 'eval =');
      onCalcEquals();
    } else if (intent.kind === 'lisp') {
      if (!fired) {
        setLastAction(
          intent.error
            ? `ERR: ${intent.error}`
            : `${w.action} => ${intent.output.join(' · ') || 'ok'}`
        );
        onCustomLispEval(intent.expr, intent.output, intent.error);
      } else {
        setLastAction(`#${w.id}.onClick fired`);
      }
    } else {
      setLastAction(fired ? `#${w.id}.onClick fired` : `clicked ${w.label}`);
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
            {staticLayout.maxDepth > 0 ? ` · depth ${staticLayout.maxDepth}` : ''}
            {fsmStateId ? ` · ${fsmStateId}` : ''}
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
          className={`relative overflow-hidden ${
            meta.shape === 'round'
              ? 'rounded-full ring-2 ring-slate-600/80 shadow-inner'
              : 'rounded-xs'
          } ${config.profile === 'ssd1306_128' ? 'bg-[#031117]' : 'bg-[#060E1A]'}`}
        >
          {meta.shape === 'round' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-[6%] rounded-full border border-dashed border-sky-400/25"
            />
          )}
          {widgets.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center px-3 text-center font-mono text-[11px] text-slate-400">
              <span>Empty () canvas</span>
              <span className="mt-1 text-[10px] text-slate-500">
                Add Qt&lt;T&gt; widgets in Stage 2 and Apply.
              </span>
            </div>
          ) : (
            staticLayout.resolved
              .filter((entry) => entry.visible)
              .map((entry) => {
                const w = entry.widget;
                const attached = getHandlersForWidget(handlers, w.id);
                const clickHandler = attached.find((h) => h.event === 'onClick');
                const isPopulatedContainer = entry.isContainer && entry.directChildCount > 0;
                const isTabWidget = w.qtClass === 'QTabWidget';
                const tabTitles = isTabWidget
                  ? getTabTitlesForWidget(w, getDirectChildren(widgets, w.id))
                  : undefined;
                return (
                  <div
                    key={w.id}
                    style={{
                      left: entry.absX * scale,
                      top: entry.absY * scale,
                      width: entry.absW * scale,
                      height: entry.absH * scale,
                    }}
                    className={`absolute overflow-hidden ${isPopulatedContainer && !isTabWidget ? 'pointer-events-none' : ''}`}
                  >
                    <QtWidgetFace
                      widget={w}
                      displayValue={displayValue}
                      interactive={!isPopulatedContainer}
                      compact={config.profile === 'ssd1306_128'}
                      lastTrace={lastTrace}
                      hasNestedChildren={isPopulatedContainer}
                      nestedChildCount={entry.directChildCount}
                      tabTitles={tabTitles}
                      onSelectTabChild={
                        isTabWidget
                          ? (idx) => {
                              onUpdateWidgetActiveChild?.(w.id, idx);
                              const label = tabTitles?.[idx] ?? `Page ${idx + 1}`;
                              setLastAction(`#${w.id} tab → ${label}`);
                            }
                          : undefined
                      }
                      hasClickHandler={Boolean(clickHandler)}
                      clickHandlerLabel={
                        clickHandler
                          ? `#${w.id}.onClick → ${clickHandler.targetState} (${clickHandler.label})`
                          : undefined
                      }
                      onButtonClick={() => handleButtonClick(w)}
                      onWidgetClick={() => handleWidgetClick(w)}
                      onValueChange={(val) => handleSetVal(w, val)}
                    />
                    {attached.length > 0 && !isPopulatedContainer && (
                      <span
                        title={`${attached.map((h) => h.event).join(', ')} handler attached`}
                        className="pointer-events-none absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-xs"
                      />
                    )}
                    {!isPopulatedContainer &&
                      (() => {
                        const vp = getVirtualProfileForWidget(w);
                        if (!vp || !onSimulateVirtualStep) return null;
                        return (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const trace = onSimulateVirtualStep(w.id, vp.defaultVerb);
                              if (trace) setLastAction(trace);
                            }}
                            title={`Virtual ${vp.defaultVerb} on #${w.id}`}
                            className="absolute right-0.5 bottom-0.5 rounded bg-slate-950/85 px-1 py-0 font-mono text-[7px] font-semibold uppercase tracking-tight text-emerald-300 ring-1 ring-emerald-400/50 hover:bg-emerald-500/30"
                          >
                            {VIRTUAL_VERB_LABELS[vp.defaultVerb]}
                          </button>
                        );
                      })()}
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
