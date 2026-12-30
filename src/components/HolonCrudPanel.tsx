import { useMemo, useState } from 'react';
import {
  Activity,
  Cpu,
  LayoutTemplate,
  Pencil,
  Plus,
  Trash2,
  X,
  Check,
  CornerDownRight,
} from 'lucide-react';
import { CQNL_NATIVE_BINDINGS } from '../engine/cqnl_native';
import {
  compileAndTestHandler,
  type HandlerEventType,
  type QtLispHandler,
} from '../engine/lisp_handlers';
import {
  getCatalogItem,
  QT_ELEMENT_CATALOG,
  type QtCanvasWidget,
  type QtElementClass,
} from '../engine/qt_wysiwyg';
import { nextUniqueWidgetId } from '../engine/qt_fb1';

export interface HolonCrudPanelProps {
  widgets: ReadonlyArray<QtCanvasWidget>;
  handlers: ReadonlyArray<QtLispHandler>;
  onAddWidget: (widget: QtCanvasWidget) => void;
  onUpdateWidget: (widget: QtCanvasWidget) => void;
  onDeleteWidget: (widgetId: string) => void;
  onAddHandler: (handler: QtLispHandler) => void;
  onUpdateHandler: (handler: QtLispHandler) => void;
  onDeleteHandler: (handlerId: string) => void;
  onInspectInFloor?: (targetId: string) => void;
}

const HANDLER_EVENTS: HandlerEventType[] = [
  'onClick',
  'onChange',
  'onToggle',
  'onTick',
  'onBoot',
  'onDbCommit',
];

export function HolonCrudPanel({
  widgets,
  handlers,
  onAddWidget,
  onUpdateWidget,
  onDeleteWidget,
  onAddHandler,
  onUpdateHandler,
  onDeleteHandler,
  onInspectInFloor,
}: HolonCrudPanelProps) {
  const [tab, setTab] = useState<'qt' | 'sensor' | 'handler'>('qt');

  // --- Qt<T> Widget form ---
  const [qtEditingId, setQtEditingId] = useState<string | null>(null);
  const [qtClass, setQtClass] = useState<QtElementClass>('QPushButton');
  const [qtLabel, setQtLabel] = useState('Run');
  const [qtValue, setQtValue] = useState('OK');
  const [qtAction, setQtAction] = useState('(emit 1)');
  const [qtRect, setQtRect] = useState({ x: 16, y: 24, w: 96, h: 38 });

  // --- Sensor form ---
  const sensorBindings = useMemo(
    () => CQNL_NATIVE_BINDINGS.filter((b) => b.hwKind === 'sensor'),
    []
  );
  const [snsEditingId, setSnsEditingId] = useState<string | null>(null);
  const [snsPartId, setSnsPartId] = useState(sensorBindings[0]?.partId ?? 'thermistor_ntc');
  const [snsLabel, setSnsLabel] = useState(sensorBindings[0]?.defaultLabel ?? 'NTC Temp');
  const [snsValue, setSnsValue] = useState(sensorBindings[0]?.defaultValue ?? '22');
  const [snsPinsText, setSnsPinsText] = useState(
    (sensorBindings[0]?.defaultPins ?? [1]).join(', ')
  );

  // --- Handler form ---
  const [hdlEditingId, setHdlEditingId] = useState<string | null>(null);
  const [hdlLabel, setHdlLabel] = useState('On Pulse');
  const [hdlWidgetId, setHdlWidgetId] = useState('system');
  const [hdlEvent, setHdlEvent] = useState<HandlerEventType>('onClick');
  const [hdlFrom, setHdlFrom] = useState('BOOT');
  const [hdlTo, setHdlTo] = useState('RUN');
  const [hdlExpr, setHdlExpr] = useState('(emit (+ 20 22))');

  const qtWidgets = useMemo(() => widgets.filter((w) => !w.partId), [widgets]);
  const sensorWidgets = useMemo(() => widgets.filter((w) => Boolean(w.partId)), [widgets]);
  const nonSensorCatalog = useMemo(
    () => QT_ELEMENT_CATALOG.filter((c) => c.category !== 'hardware'),
    []
  );

  const previewHandler: QtLispHandler = useMemo(
    () => ({
      id: hdlEditingId ?? 'preview',
      widgetId: hdlWidgetId || 'system',
      event: hdlEvent,
      label: hdlLabel.trim() || 'Handler',
      fromState: hdlFrom.trim() || 'BOOT',
      targetState: hdlTo.trim() || 'RUN',
      guardExpr: '1',
      blocks: [{ id: 'blk_0', kind: 'raw_lisp', rawExpr: hdlExpr }],
    }),
    [hdlEditingId, hdlWidgetId, hdlEvent, hdlLabel, hdlFrom, hdlTo, hdlExpr]
  );

  const previewCompile = useMemo(
    () => compileAndTestHandler(previewHandler),
    [previewHandler]
  );

  // ---- Qt<T> actions ----
  const resetQtForm = () => {
    setQtEditingId(null);
    setQtClass('QPushButton');
    setQtLabel('Run');
    setQtValue('OK');
    setQtAction('(emit 1)');
    setQtRect({ x: 16, y: 24 + ((qtWidgets.length * 42) % 140), w: 96, h: 38 });
  };

  const submitQt = () => {
    const meta = getCatalogItem(qtClass);
    const id = qtEditingId ?? nextUniqueWidgetId(widgets, qtClass);
    const next: QtCanvasWidget = {
      id,
      qtClass,
      label: qtLabel.trim() || meta.defaultLabel,
      value: qtValue.trim() || meta.defaultValue,
      action: qtAction.trim() || meta.defaultAction,
      x: Math.max(0, Number(qtRect.x) || 0),
      y: Math.max(0, Number(qtRect.y) || 0),
      w: Math.max(24, Number(qtRect.w) || meta.defaultW),
      h: Math.max(16, Number(qtRect.h) || meta.defaultH),
      color: meta.defaultColor,
    };
    if (qtEditingId) onUpdateWidget(next);
    else onAddWidget(next);
    resetQtForm();
  };

  const startEditQt = (w: QtCanvasWidget) => {
    setTab('qt');
    setQtEditingId(w.id);
    setQtClass(w.qtClass);
    setQtLabel(w.label);
    setQtValue(w.value);
    setQtAction(w.action);
    setQtRect({ x: w.x, y: w.y, w: w.w, h: w.h });
  };

  // ---- Sensor actions ----
  const pickSensorPart = (partId: string) => {
    setSnsPartId(partId);
    const b = sensorBindings.find((item) => item.partId === partId);
    if (b && !snsEditingId) {
      setSnsLabel(b.defaultLabel);
      setSnsValue(b.defaultValue);
      setSnsPinsText(b.defaultPins.join(', '));
    }
  };

  const resetSensorForm = () => {
    setSnsEditingId(null);
    const b = sensorBindings[0];
    if (b) {
      setSnsPartId(b.partId);
      setSnsLabel(b.defaultLabel);
      setSnsValue(b.defaultValue);
      setSnsPinsText(b.defaultPins.join(', '));
    }
  };

  const submitSensor = () => {
    const binding = sensorBindings.find((b) => b.partId === snsPartId) ?? sensorBindings[0];
    if (!binding) return;
    const pins = snsPinsText
      .split(',')
      .map((s) => Number.parseInt(s.trim(), 10))
      .filter((n) => Number.isFinite(n) && n >= 0 && n <= 48);
    const id = snsEditingId ?? nextUniqueWidgetId(widgets, binding.qtClass);
    const next: QtCanvasWidget = {
      id,
      qtClass: binding.qtClass,
      label: snsLabel.trim() || binding.defaultLabel,
      value: snsValue.trim() || binding.defaultValue,
      action: binding.lispStubBody,
      x: 12,
      y: 12 + ((sensorWidgets.length * 46) % 140),
      w: 112,
      h: 42,
      color: binding.defaultColor,
      partId: binding.partId,
      hwInterface: binding.hwInterface,
      pins: pins.length > 0 ? pins : binding.defaultPins,
      unit: binding.unit,
    };
    if (snsEditingId) onUpdateWidget(next);
    else onAddWidget(next);
    resetSensorForm();
  };

  const startEditSensor = (w: QtCanvasWidget) => {
    setTab('sensor');
    setSnsEditingId(w.id);
    setSnsPartId(w.partId ?? sensorBindings[0]?.partId ?? 'thermistor_ntc');
    setSnsLabel(w.label);
    setSnsValue(w.value);
    setSnsPinsText((w.pins ?? []).join(', '));
  };

  // ---- Handler actions ----
  const resetHandlerForm = () => {
    setHdlEditingId(null);
    setHdlLabel('On Pulse');
    setHdlWidgetId(widgets[0]?.id ?? 'system');
    setHdlEvent('onClick');
    setHdlFrom('BOOT');
    setHdlTo('RUN');
    setHdlExpr('(emit (+ 20 22))');
  };

  const submitHandler = () => {
    const id = hdlEditingId ?? `hdl_${Date.now().toString(36)}_${handlers.length + 1}`;
    const next: QtLispHandler = {
      id,
      widgetId: hdlWidgetId || 'system',
      event: hdlEvent,
      label: hdlLabel.trim() || 'Handler',
      fromState: hdlFrom.trim() || 'BOOT',
      targetState: hdlTo.trim() || 'RUN',
      guardExpr: '1',
      blocks: [
        {
          id: `${id}_b0`,
          kind: 'raw_lisp',
          rawExpr: hdlExpr.trim() || '(emit 0)',
        },
      ],
    };
    if (hdlEditingId) onUpdateHandler(next);
    else onAddHandler(next);
    resetHandlerForm();
  };

  const startEditHandler = (h: QtLispHandler) => {
    setTab('handler');
    setHdlEditingId(h.id);
    setHdlLabel(h.label);
    setHdlWidgetId(h.widgetId);
    setHdlEvent(h.event);
    setHdlFrom(h.fromState);
    setHdlTo(h.targetState);
    const first = h.blocks[0];
    setHdlExpr(
      first?.kind === 'raw_lisp'
        ? first.rawExpr ?? '(emit 0)'
        : first?.kind === 'set_widget'
          ? `(emit "${first.value ?? ''}")`
          : '(emit 0)'
    );
  };

  return (
    <section
      aria-label="Qt<T>, Sensor, and Handler editor"
      className="rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <LayoutTemplate className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
          <h2 className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
            Holons · Qt&lt;T&gt;, Sensor &amp; Handler CRUD
          </h2>
        </div>

        <div className="flex items-center gap-0.5 rounded bg-slate-100 p-0.5 dark:bg-slate-800">
          {(
            [
              { id: 'qt', label: `Qt<T> (${qtWidgets.length})`, icon: LayoutTemplate },
              { id: 'sensor', label: `Sensors (${sensorWidgets.length})`, icon: Cpu },
              { id: 'handler', label: `Handlers (${handlers.length})`, icon: Activity },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-2 py-0.5 font-mono text-[10.5px] font-medium transition-colors ${
                  tab === item.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Qt<T> CRUD */}
      {tab === 'qt' && (
        <div className="mt-2.5 grid gap-2.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="flex flex-col gap-1.5 rounded border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#0B0F17]">
            <div className="grid grid-cols-2 gap-1.5">
              <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500">
                <span>Class</span>
                <select
                  aria-label="Qt<T> widget class"
                  value={qtClass}
                  onChange={(e) => {
                    const cls = e.target.value as QtElementClass;
                    setQtClass(cls);
                    if (!qtEditingId) {
                      const m = getCatalogItem(cls);
                      setQtLabel(m.defaultLabel);
                      setQtValue(m.defaultValue);
                      setQtAction(m.defaultAction);
                    }
                  }}
                  className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
                >
                  {nonSensorCatalog.map((c) => (
                    <option key={c.qtClass} value={c.qtClass}>
                      {c.qtClass}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500">
                <span>Label</span>
                <input
                  aria-label="Qt<T> widget label"
                  value={qtLabel}
                  onChange={(e) => setQtLabel(e.target.value)}
                  className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500">
                <span>Value</span>
                <input
                  aria-label="Qt<T> widget value"
                  value={qtValue}
                  onChange={(e) => setQtValue(e.target.value)}
                  className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
                />
              </label>
              <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500">
                <span>Lisp Action</span>
                <input
                  aria-label="Qt<T> Lisp action"
                  value={qtAction}
                  onChange={(e) => setQtAction(e.target.value)}
                  className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
                />
              </label>
            </div>
            <div className="grid grid-cols-4 gap-1 font-mono text-[10px] text-slate-500">
              {(['x', 'y', 'w', 'h'] as const).map((k) => (
                <label key={k} className="flex flex-col gap-0.5">
                  <span>{k.toUpperCase()}</span>
                  <input
                    type="number"
                    value={qtRect[k]}
                    onChange={(e) => setQtRect((r) => ({ ...r, [k]: Number(e.target.value) }))}
                    className="rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10.5px] text-slate-900 tabular-nums dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
                  />
                </label>
              ))}
            </div>
            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={submitQt}
                className="inline-flex items-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
              >
                {qtEditingId ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                <span>{qtEditingId ? `Save ${qtEditingId}` : 'Add Qt<T>'}</span>
              </button>
              {qtEditingId && (
                <button
                  type="button"
                  onClick={resetQtForm}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-600 dark:border-slate-700 dark:text-slate-300"
                >
                  <X className="h-3 w-3" />
                  <span>Cancel</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex max-h-[188px] flex-col gap-1 overflow-y-auto pr-0.5">
            {qtWidgets.length === 0 ? (
              <div className="rounded border border-dashed border-slate-300 px-3 py-6 text-center font-mono text-[11px] text-slate-400 dark:border-slate-700">
                No Qt&lt;T&gt; widgets yet — add one to populate the HWA flow floor.
              </div>
            ) : (
              qtWidgets.map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between gap-2 rounded border border-slate-200/80 bg-slate-50/70 px-2 py-1.5 font-mono text-[10.5px] dark:border-slate-800 dark:bg-[#0B0F17]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-900 dark:text-slate-100">
                      {w.label} <span className="font-normal text-sky-600 dark:text-sky-400">{w.qtClass}</span>
                    </div>
                    <div className="truncate text-[9.5px] text-slate-500 dark:text-slate-400">
                      {w.id} · ({w.x},{w.y},{w.w}×{w.h}) · {w.action}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {onInspectInFloor && (
                      <button
                        type="button"
                        title="Open in ASM/Lisp floor"
                        onClick={() => onInspectInFloor(`HWA::qt_group::w_${w.id}`)}
                        className="rounded border border-slate-200 p-1 text-slate-500 hover:text-emerald-600 dark:border-slate-700 dark:hover:text-emerald-400"
                      >
                        <CornerDownRight className="h-3 w-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Edit ${w.label}`}
                      onClick={() => startEditQt(w)}
                      className="rounded border border-slate-200 p-1 text-slate-500 hover:text-sky-600 dark:border-slate-700 dark:hover:text-sky-400"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${w.label}`}
                      onClick={() => {
                        if (qtEditingId === w.id) resetQtForm();
                        onDeleteWidget(w.id);
                      }}
                      className="rounded border border-slate-200 p-1 text-slate-500 hover:text-rose-600 dark:border-slate-700 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Sensor CRUD */}
      {tab === 'sensor' && (
        <div className="mt-2.5 grid gap-2.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="flex flex-col gap-1.5 rounded border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#0B0F17]">
            <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500">
              <span>Hardware / Virtual Sensor</span>
              <select
                aria-label="Sensor binding type"
                value={snsPartId}
                onChange={(e) => pickSensorPart(e.target.value)}
                className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
              >
                {sensorBindings.map((b) => (
                  <option key={b.partId} value={b.partId}>
                    {b.name} ({b.unit})
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500">
                <span>Label</span>
                <input
                  aria-label="Sensor label"
                  value={snsLabel}
                  onChange={(e) => setSnsLabel(e.target.value)}
                  className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
                />
              </label>
              <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500">
                <span>GPIO Pins</span>
                <input
                  aria-label="Sensor GPIO pins"
                  value={snsPinsText}
                  onChange={(e) => setSnsPinsText(e.target.value)}
                  placeholder="14, 21"
                  className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
                />
              </label>
              <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500">
                <span>Value</span>
                <input
                  aria-label="Sensor sample value"
                  value={snsValue}
                  onChange={(e) => setSnsValue(e.target.value)}
                  className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
                />
              </label>
            </div>
            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={submitSensor}
                className="inline-flex items-center gap-1 rounded bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 dark:bg-rose-500 dark:text-slate-950"
              >
                {snsEditingId ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                <span>{snsEditingId ? `Save ${snsEditingId}` : 'Add Sensor'}</span>
              </button>
              {snsEditingId && (
                <button
                  type="button"
                  onClick={resetSensorForm}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-600 dark:border-slate-700 dark:text-slate-300"
                >
                  <X className="h-3 w-3" />
                  <span>Cancel</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex max-h-[188px] flex-col gap-1 overflow-y-auto pr-0.5">
            {sensorWidgets.length === 0 ? (
              <div className="rounded border border-dashed border-slate-300 px-3 py-6 text-center font-mono text-[11px] text-slate-400 dark:border-slate-700">
                No sensors bound yet — attach one to generate native IO ASM opcodes.
              </div>
            ) : (
              sensorWidgets.map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between gap-2 rounded border border-slate-200/80 bg-slate-50/70 px-2 py-1.5 font-mono text-[10.5px] dark:border-slate-800 dark:bg-[#0B0F17]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-900 dark:text-slate-100">
                      {w.label} <span className="font-normal text-rose-600 dark:text-rose-400">{w.partId}</span>
                    </div>
                    <div className="truncate text-[9.5px] text-slate-500 dark:text-slate-400">
                      GPIO [{(w.pins ?? []).join(',')}] · val={w.value}{w.unit ?? ''} · {w.hwInterface ?? 'IO'}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {onInspectInFloor && (
                      <button
                        type="button"
                        title="Open in ASM/Lisp floor"
                        onClick={() => onInspectInFloor(`HWA::sensor_group::w_${w.id}`)}
                        className="rounded border border-slate-200 p-1 text-slate-500 hover:text-emerald-600 dark:border-slate-700 dark:hover:text-emerald-400"
                      >
                        <CornerDownRight className="h-3 w-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Edit sensor ${w.label}`}
                      onClick={() => startEditSensor(w)}
                      className="rounded border border-slate-200 p-1 text-slate-500 hover:text-sky-600 dark:border-slate-700 dark:hover:text-sky-400"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete sensor ${w.label}`}
                      onClick={() => {
                        if (snsEditingId === w.id) resetSensorForm();
                        onDeleteWidget(w.id);
                      }}
                      className="rounded border border-slate-200 p-1 text-slate-500 hover:text-rose-600 dark:border-slate-700 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Handler CRUD */}
      {tab === 'handler' && (
        <div className="mt-2.5 grid gap-2.5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="flex flex-col gap-1.5 rounded border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#0B0F17]">
            <div className="grid grid-cols-3 gap-1.5">
              <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500">
                <span>Label</span>
                <input
                  aria-label="Handler label"
                  value={hdlLabel}
                  onChange={(e) => setHdlLabel(e.target.value)}
                  className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
                />
              </label>
              <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500">
                <span>Target</span>
                <select
                  aria-label="Handler target widget"
                  value={hdlWidgetId}
                  onChange={(e) => setHdlWidgetId(e.target.value)}
                  className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
                >
                  <option value="system">system (global)</option>
                  {widgets.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.label} ({w.id})
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500">
                <span>Event</span>
                <select
                  aria-label="Handler event"
                  value={hdlEvent}
                  onChange={(e) => setHdlEvent(e.target.value as HandlerEventType)}
                  className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
                >
                  {HANDLER_EVENTS.map((ev) => (
                    <option key={ev} value={ev}>
                      {ev}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500">
                <span>From State</span>
                <input
                  value={hdlFrom}
                  onChange={(e) => setHdlFrom(e.target.value)}
                  className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10.5px] text-slate-900 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
                />
              </label>
              <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500">
                <span>To State</span>
                <input
                  value={hdlTo}
                  onChange={(e) => setHdlTo(e.target.value)}
                  className="rounded border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10.5px] text-slate-900 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
                />
              </label>
            </div>
            <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500">
              <span>Lisp Expression</span>
              <input
                aria-label="Handler Lisp expression"
                value={hdlExpr}
                onChange={(e) => setHdlExpr(e.target.value)}
                className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0F141F] dark:text-slate-100"
              />
            </label>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={submitHandler}
                  className="inline-flex items-center gap-1 rounded bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700 dark:bg-amber-500 dark:text-slate-950"
                >
                  {hdlEditingId ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                  <span>{hdlEditingId ? 'Save Handler' : 'Add Handler'}</span>
                </button>
                {hdlEditingId && (
                  <button
                    type="button"
                    onClick={resetHandlerForm}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-600 dark:border-slate-700 dark:text-slate-300"
                  >
                    <X className="h-3 w-3" />
                    <span>Cancel</span>
                  </button>
                )}
              </div>
              <span
                className={`font-mono text-[10px] font-semibold tabular-nums ${
                  previewCompile.errors.length === 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {previewCompile.errors.length === 0
                  ? `VM OK · ${previewCompile.asmLines.length} ops`
                  : `ERR: ${previewCompile.errors[0].slice(0, 28)}`}
              </span>
            </div>
          </div>

          <div className="flex max-h-[188px] flex-col gap-1 overflow-y-auto pr-0.5">
            {handlers.length === 0 ? (
              <div className="rounded border border-dashed border-slate-300 px-3 py-6 text-center font-mono text-[11px] text-slate-400 dark:border-slate-700">
                No handlers yet — add a reactive Lisp rule to lower straight into ASM.
              </div>
            ) : (
              handlers.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between gap-2 rounded border border-slate-200/80 bg-slate-50/70 px-2 py-1.5 font-mono text-[10.5px] dark:border-slate-800 dark:bg-[#0B0F17]"
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-slate-900 dark:text-slate-100">
                      {h.label} <span className="font-normal text-amber-600 dark:text-amber-400">{h.widgetId}.{h.event}</span>
                    </div>
                    <div className="truncate text-[9.5px] text-slate-500 dark:text-slate-400">
                      {h.fromState} → {h.targetState} · {h.blocks.length} block{h.blocks.length === 1 ? '' : 's'}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {onInspectInFloor && (
                      <button
                        type="button"
                        title="Open in ASM/Lisp floor"
                        onClick={() => onInspectInFloor(`HWA::handler_group::h_${h.id}`)}
                        className="rounded border border-slate-200 p-1 text-slate-500 hover:text-emerald-600 dark:border-slate-700 dark:hover:text-emerald-400"
                      >
                        <CornerDownRight className="h-3 w-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Edit handler ${h.label}`}
                      onClick={() => startEditHandler(h)}
                      className="rounded border border-slate-200 p-1 text-slate-500 hover:text-sky-600 dark:border-slate-700 dark:hover:text-sky-400"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete handler ${h.label}`}
                      onClick={() => {
                        if (hdlEditingId === h.id) resetHandlerForm();
                        onDeleteHandler(h.id);
                      }}
                      className="rounded border border-slate-200 p-1 text-slate-500 hover:text-rose-600 dark:border-slate-700 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}
