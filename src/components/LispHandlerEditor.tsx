import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Database,
  Play,
  Plus,
  Trash2,
  Zap,
} from 'lucide-react';
import type { QtCanvasWidget } from '../engine/qt_wysiwyg';
import {
  HANDLER_EVENT_TYPES,
  LOGIC_BLOCK_TEMPLATES,
  buildLogicStateMachine,
  compileAndTestHandler,
  type HandlerEventType,
  type LispLogicBlock,
  type LogicBlockKind,
  type QtLispHandler,
  type StateMachineEdge,
} from '../engine/lisp_handlers';
import {
  VIRTUAL_VERB_LABELS,
  generateVirtualHandlersHeader,
  getVirtualProfileForWidget,
  isVirtualSensorHandler,
  type VirtualInteractionVerb,
} from '../engine/sensor_handlers';
import { CodeHighlight } from './CodeHighlight';
import { LogicStateMachineView } from './LogicStateMachineView';

interface LispHandlerEditorProps {
  widgets: QtCanvasWidget[];
  handlers: QtLispHandler[];
  initialWidgetId?: string | null;
  initialHandlerId?: string | null;
  activeStateId: string;
  lastFiredEdgeId: string | null;
  fireLog: string[];
  onChangeHandlers: (next: QtLispHandler[]) => void;
  onFireHandler: (handler: QtLispHandler, source: 'fsm' | 'display') => void;
  onGenerateVirtualHandlers?: () => void;
  onSimulateVirtualStep?: (widgetId: string, verb?: VirtualInteractionVerb) => string | null;
  onResetFsm: () => void;
  onRunInDebugger: (lisp: string) => void;
  appName?: string;
}

let blockSeq = 100;

export function LispHandlerEditor({
  widgets,
  handlers,
  initialWidgetId,
  initialHandlerId,
  activeStateId,
  lastFiredEdgeId,
  fireLog,
  onChangeHandlers,
  onFireHandler,
  onGenerateVirtualHandlers,
  onSimulateVirtualStep,
  onResetFsm,
  onRunInDebugger,
  appName = 'App',
}: LispHandlerEditorProps) {
  const [selectedHandlerId, setSelectedHandlerId] = useState<string>(
    () =>
      (initialHandlerId && handlers.find((h) => h.id === initialHandlerId)?.id) ??
      (initialWidgetId && handlers.find((h) => h.widgetId === initialWidgetId)?.id) ??
      handlers[0]?.id ??
      ''
  );
  const [newWidgetId, setNewWidgetId] = useState<string>(
    initialWidgetId ?? widgets[0]?.id ?? 'system'
  );
  const [newEvent, setNewEvent] = useState<HandlerEventType>('onClick');
  const [showVirtualCpp, setShowVirtualCpp] = useState(false);

  const hardwareWidgets = useMemo(
    () =>
      widgets
        .map((w) => ({ widget: w, profile: getVirtualProfileForWidget(w) }))
        .filter((entry): entry is { widget: QtCanvasWidget; profile: NonNullable<ReturnType<typeof getVirtualProfileForWidget>> } => Boolean(entry.profile)),
    [widgets]
  );

  const virtualCpp = useMemo(
    () => (showVirtualCpp ? generateVirtualHandlersHeader(widgets, appName) : ''),
    [showVirtualCpp, widgets, appName]
  );

  const fsm = useMemo(() => buildLogicStateMachine(handlers), [handlers]);
  const selectedHandler =
    handlers.find((h) => h.id === selectedHandlerId) ?? handlers[0] ?? null;

  const selectedCompiled = selectedHandler
    ? fsm.compiledByHandler[selectedHandler.id] ?? compileAndTestHandler(selectedHandler)
    : null;

  const updateHandler = (id: string, patch: Partial<QtLispHandler>) => {
    onChangeHandlers(handlers.map((h) => (h.id === id ? { ...h, ...patch } : h)));
  };

  const handleAttachHandler = () => {
    const widget = widgets.find((w) => w.id === newWidgetId);
    const id = `h_${Date.now().toString(36).slice(-4)}`;
    const nextHandler: QtLispHandler = {
      id,
      widgetId: newWidgetId || 'system',
      event: newEvent,
      label: widget ? `${widget.label || widget.id} ${newEvent}` : `System ${newEvent}`,
      fromState: activeStateId === 'BOOT' ? 'IDLE' : activeStateId,
      targetState: 'ACTIVE',
      guardExpr: '',
      blocks: [
        {
          id: `blk_${++blockSeq}`,
          kind: 'define_var',
          name: 'val',
          value: '1',
        },
        {
          id: `blk_${++blockSeq}`,
          kind: 'emit',
          value: 'val',
        },
      ],
    };
    onChangeHandlers([...handlers, nextHandler]);
    setSelectedHandlerId(id);
  };

  const handleDeleteHandler = (id: string) => {
    const remaining = handlers.filter((h) => h.id !== id);
    onChangeHandlers(remaining);
    if (selectedHandlerId === id) {
      setSelectedHandlerId(remaining[0]?.id ?? '');
    }
  };

  const handleAddBlock = (kind: LogicBlockKind) => {
    if (!selectedHandler) return;
    const tmpl = LOGIC_BLOCK_TEMPLATES.find((t) => t.kind === kind);
    if (!tmpl) return;
    const nextBlock = tmpl.makeDefault(`blk_${++blockSeq}`, widgets[0]?.id ?? 'lcd');
    updateHandler(selectedHandler.id, {
      blocks: [...selectedHandler.blocks, nextBlock],
    });
  };

  const handleUpdateBlock = (blockId: string, patch: Partial<LispLogicBlock>) => {
    if (!selectedHandler) return;
    updateHandler(selectedHandler.id, {
      blocks: selectedHandler.blocks.map((b) => (b.id === blockId ? { ...b, ...patch } : b)),
    });
  };

  const handleRemoveBlock = (blockId: string) => {
    if (!selectedHandler) return;
    updateHandler(selectedHandler.id, {
      blocks: selectedHandler.blocks.filter((b) => b.id !== blockId),
    });
  };

  const handleMoveBlock = (idx: number, dir: -1 | 1) => {
    if (!selectedHandler) return;
    const target = idx + dir;
    if (target < 0 || target >= selectedHandler.blocks.length) return;
    const copy = [...selectedHandler.blocks];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    updateHandler(selectedHandler.id, { blocks: copy });
  };

  const executeAndLogEdge = (edge: StateMachineEdge) => {
    const h = handlers.find((item) => item.id === edge.handlerId);
    if (h) onFireHandler(h, 'fsm');
  };

  const handleTestFireSelected = () => {
    if (!selectedHandler) return;
    onFireHandler(selectedHandler, 'fsm');
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* Top Attach Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Attach Handler to Qt&lt;T&gt;
          </span>
          <select
            aria-label="Target Qt widget for new handler"
            value={newWidgetId}
            onChange={(e) => setNewWidgetId(e.target.value)}
            className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
          >
            <option value="system">system (lifecycle)</option>
            {widgets.map((w) => (
              <option key={w.id} value={w.id}>
                #{w.id} ({w.qtClass})
              </option>
            ))}
          </select>
          <select
            aria-label="Handler event type"
            value={newEvent}
            onChange={(e) => setNewEvent(e.target.value as HandlerEventType)}
            className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
          >
            {HANDLER_EVENT_TYPES.map((ev) => (
              <option key={ev} value={ev}>
                {ev}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleAttachHandler}
            className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Attach</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onGenerateVirtualHandlers && (
            <button
              type="button"
              onClick={onGenerateVirtualHandlers}
              className="inline-flex items-center gap-1 rounded-md border border-emerald-300/80 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/12 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
            >
              <Zap className="h-3 w-3" />
              <span>Gen Virtual</span>
            </button>
          )}
          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {handlers.length} handlers · {fsm.totalErrors} errors · {fsm.totalDbWrites} 6NF bindings
          </span>
        </div>
      </div>

      {/* Compact Virtual Sensor Connections Strip */}
      {hardwareWidgets.length > 0 && (
        <div className="flex flex-col gap-1.5 rounded-lg border border-emerald-200/80 bg-emerald-50/40 px-3 py-2 dark:border-emerald-500/30 dark:bg-[#0B1416]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-900 dark:text-emerald-200">
              <Zap className="h-3 w-3" />
              <span>Virtual Sensor Connections ({hardwareWidgets.length})</span>
              <span className="font-mono text-[10px] font-normal text-emerald-700/80 dark:text-emerald-300/75">
                mimic read · move · press · display · tone · shift · capture · sync
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowVirtualCpp((v) => !v)}
              className="rounded border border-emerald-300/70 bg-white px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-[#0B0F17] dark:text-emerald-300 dark:hover:bg-emerald-500/15"
            >
              {showVirtualCpp ? 'Hide C++17' : 'Virtual C++17'}
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {hardwareWidgets.map(({ widget, profile }) => (
              <div
                key={widget.id}
                className="flex flex-wrap items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[10px] dark:border-slate-700 dark:bg-[#0B0F17]"
              >
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  #{widget.id}
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {widget.partId ?? profile.partId}
                </span>
                {widget.value && (
                  <span className="rounded bg-slate-100 px-1 text-sky-700 tabular-nums dark:bg-slate-800 dark:text-sky-300">
                    {widget.value}
                  </span>
                )}
                {profile.verbs.map((verb) => (
                  <button
                    key={verb}
                    type="button"
                    onClick={() => onSimulateVirtualStep?.(widget.id, verb)}
                    className="rounded border border-sky-300/80 bg-sky-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-sky-700 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/12 dark:text-sky-300 dark:hover:bg-sky-500/20"
                  >
                    {VIRTUAL_VERB_LABELS[verb]}
                  </button>
                ))}
              </div>
            ))}
          </div>
          {showVirtualCpp && (
            <CodeHighlight code={virtualCpp} lang="cpp" className="max-h-[160px] rounded border border-slate-800 p-2.5 text-[10.5px]" />
          )}
        </div>
      )}

      {/* Main 3-Column WYSIWYG Editor Grid */}
      <div className="grid min-w-0 gap-3 xl:grid-cols-[240px_minmax(0,1fr)]">
        {/* Left: Attached Handlers List */}
        <aside className="flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              Attached Handlers
            </span>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
              {handlers.length}
            </span>
          </div>

          <div className="flex max-h-[380px] flex-col gap-1.5 overflow-y-auto">
            {handlers.map((h) => {
              const active = selectedHandler?.id === h.id;
              const compiled = fsm.compiledByHandler[h.id];
              const hasErr = (compiled?.errors.length ?? 0) > 0;
              return (
                <button
                  key={h.id}
                  type="button"
                  onClick={() => setSelectedHandlerId(h.id)}
                  className={`flex flex-col items-start rounded-md border px-2.5 py-2 text-left transition-colors ${
                    active
                      ? 'border-sky-500 bg-sky-50/70 dark:border-sky-400/70 dark:bg-sky-500/12'
                      : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0B0F17] dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1 font-mono text-[11px] font-semibold">
                    <span className="flex min-w-0 items-center gap-1 truncate text-slate-900 dark:text-slate-100">
                      {isVirtualSensorHandler(h) && (
                        <span className="shrink-0 rounded bg-emerald-100 px-1 text-[9px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                          VH
                        </span>
                      )}
                      <span className="truncate">
                        {h.widgetId}.{h.event}
                      </span>
                    </span>
                    <span
                      className={`text-[10px] ${
                        hasErr ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {hasErr ? 'ERR' : `${compiled?.asmLines.length ?? 0}op`}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    {h.fromState} → {h.targetState} · {h.blocks.length} blk
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right: Visual Block Editor for Selected Handler */}
        <section className="flex min-w-0 flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#0F141F]">
          {selectedHandler && selectedCompiled ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input
                    type="text"
                    aria-label="Handler label"
                    value={selectedHandler.label}
                    onChange={(e) => updateHandler(selectedHandler.id, { label: e.target.value })}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-semibold text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                  />
                  <label className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
                    <span>from</span>
                    <input
                      type="text"
                      aria-label="From state"
                      value={selectedHandler.fromState}
                      onChange={(e) =>
                        updateHandler(selectedHandler.id, {
                          fromState: e.target.value.toUpperCase(),
                        })
                      }
                      className="w-20 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-800 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
                    <span>to</span>
                    <input
                      type="text"
                      aria-label="Target state"
                      value={selectedHandler.targetState}
                      onChange={(e) =>
                        updateHandler(selectedHandler.id, {
                          targetState: e.target.value.toUpperCase(),
                        })
                      }
                      className="w-20 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-800 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleTestFireSelected}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    <span>Test Fire</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRunInDebugger(selectedCompiled.lisp)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <span>Step ASM</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteHandler(selectedHandler.id)}
                    aria-label="Delete handler"
                    className="inline-flex items-center rounded border border-rose-200 px-1.5 py-1 text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Logic Block Palette */}
              <div className="flex flex-wrap items-center gap-1">
                <span className="mr-1 text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                  + Block:
                </span>
                {LOGIC_BLOCK_TEMPLATES.map((t) => (
                  <button
                    key={t.kind}
                    type="button"
                    onClick={() => handleAddBlock(t.kind)}
                    title={t.description}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10.5px] text-slate-700 transition-colors hover:border-sky-400 hover:bg-sky-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:border-sky-500/50"
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Visual Logic Blocks Stack */}
              <div className="flex flex-col gap-1.5">
                {selectedHandler.blocks.map((block, idx) => (
                  <div
                    key={block.id}
                    className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-slate-50/70 px-2.5 py-2 font-mono text-[11px] dark:border-slate-800 dark:bg-[#0B0F17]"
                  >
                    <span className="inline-flex items-center gap-1 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-semibold text-white dark:bg-slate-800 dark:text-sky-300">
                      {block.kind === 'db_put' && <Database className="h-2.5 w-2.5 text-emerald-400" />}
                      {block.kind}
                    </span>

                    {block.kind === 'define_var' && (
                      <>
                        <input
                          value={block.name ?? ''}
                          onChange={(e) => handleUpdateBlock(block.id, { name: e.target.value })}
                          placeholder="var"
                          className="w-24 rounded border border-slate-200 bg-white px-1.5 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <span className="text-slate-400">:=</span>
                        <input
                          value={block.value ?? ''}
                          onChange={(e) => handleUpdateBlock(block.id, { value: e.target.value })}
                          placeholder="expr"
                          className="w-24 rounded border border-slate-200 bg-white px-1.5 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        />
                      </>
                    )}

                    {block.kind === 'math_op' && (
                      <>
                        <input
                          value={block.name ?? ''}
                          onChange={(e) => handleUpdateBlock(block.id, { name: e.target.value })}
                          placeholder="res"
                          className="w-20 rounded border border-slate-200 bg-white px-1.5 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <span className="text-slate-400">:=</span>
                        <select
                          value={block.op ?? '+'}
                          onChange={(e) =>
                            handleUpdateBlock(block.id, {
                              op: e.target.value as '+' | '-' | '*' | '/',
                            })
                          }
                          className="rounded border border-slate-200 bg-white px-1 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        >
                          <option value="+">+</option>
                          <option value="-">−</option>
                          <option value="*">×</option>
                          <option value="/">÷</option>
                        </select>
                        <input
                          value={block.argA ?? ''}
                          onChange={(e) => handleUpdateBlock(block.id, { argA: e.target.value })}
                          className="w-16 rounded border border-slate-200 bg-white px-1.5 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <input
                          value={block.argB ?? ''}
                          onChange={(e) => handleUpdateBlock(block.id, { argB: e.target.value })}
                          className="w-16 rounded border border-slate-200 bg-white px-1.5 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        />
                      </>
                    )}

                    {block.kind === 'clamp_ban3' && (
                      <>
                        <input
                          value={block.name ?? ''}
                          onChange={(e) => handleUpdateBlock(block.id, { name: e.target.value })}
                          className="w-20 rounded border border-slate-200 bg-white px-1.5 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <span className="text-slate-400">clamp</span>
                        <input
                          value={block.value ?? ''}
                          onChange={(e) => handleUpdateBlock(block.id, { value: e.target.value })}
                          className="w-16 rounded border border-slate-200 bg-white px-1.5 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <span className="text-slate-400">[</span>
                        <input
                          value={block.argA ?? ''}
                          onChange={(e) => handleUpdateBlock(block.id, { argA: e.target.value })}
                          className="w-12 rounded border border-slate-200 bg-white px-1 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <span className="text-slate-400">,</span>
                        <input
                          value={block.argB ?? ''}
                          onChange={(e) => handleUpdateBlock(block.id, { argB: e.target.value })}
                          className="w-12 rounded border border-slate-200 bg-white px-1 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <span className="text-slate-400">]</span>
                      </>
                    )}

                    {block.kind === 'if_branch' && (
                      <>
                        <input
                          value={block.name ?? ''}
                          onChange={(e) => handleUpdateBlock(block.id, { name: e.target.value })}
                          className="w-16 rounded border border-slate-200 bg-white px-1 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <input
                          value={block.cond ?? ''}
                          onChange={(e) => handleUpdateBlock(block.id, { cond: e.target.value })}
                          placeholder="(> v 0)"
                          className="w-28 rounded border border-slate-200 bg-white px-1.5 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <span className="text-slate-400">?</span>
                        <input
                          value={block.thenExpr ?? ''}
                          onChange={(e) => handleUpdateBlock(block.id, { thenExpr: e.target.value })}
                          className="w-12 rounded border border-slate-200 bg-white px-1 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <span className="text-slate-400">:</span>
                        <input
                          value={block.elseExpr ?? ''}
                          onChange={(e) => handleUpdateBlock(block.id, { elseExpr: e.target.value })}
                          className="w-12 rounded border border-slate-200 bg-white px-1 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        />
                      </>
                    )}

                    {block.kind === 'set_widget' && (
                      <>
                        <select
                          value={block.targetWidgetId ?? widgets[0]?.id ?? 'lcd'}
                          onChange={(e) =>
                            handleUpdateBlock(block.id, { targetWidgetId: e.target.value })
                          }
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        >
                          {widgets.map((w) => (
                            <option key={w.id} value={w.id}>
                              #{w.id}
                            </option>
                          ))}
                        </select>
                        <span className="text-slate-400">←</span>
                        <input
                          value={block.value ?? ''}
                          onChange={(e) => handleUpdateBlock(block.id, { value: e.target.value })}
                          className="w-24 rounded border border-slate-200 bg-white px-1.5 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        />
                      </>
                    )}

                    {block.kind === 'db_put' && (
                      <>
                        <input
                          value={block.entityType ?? ''}
                          onChange={(e) =>
                            handleUpdateBlock(block.id, { entityType: e.target.value })
                          }
                          placeholder="type"
                          className="w-16 rounded border border-slate-200 bg-white px-1 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <input
                          value={block.entityId ?? ''}
                          onChange={(e) =>
                            handleUpdateBlock(block.id, { entityId: e.target.value })
                          }
                          placeholder="id"
                          className="w-14 rounded border border-slate-200 bg-white px-1 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <input
                          value={block.attr ?? ''}
                          onChange={(e) => handleUpdateBlock(block.id, { attr: e.target.value })}
                          placeholder="attr"
                          className="w-20 rounded border border-slate-200 bg-white px-1 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        />
                        <span className="text-slate-400">=</span>
                        <input
                          value={block.value ?? ''}
                          onChange={(e) => handleUpdateBlock(block.id, { value: e.target.value })}
                          placeholder="val"
                          className="w-16 rounded border border-slate-200 bg-white px-1 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                        />
                      </>
                    )}

                    {(block.kind === 'emit' || block.kind === 'transition') && (
                      <input
                        value={block.value ?? ''}
                        onChange={(e) => handleUpdateBlock(block.id, { value: e.target.value })}
                        placeholder={block.kind === 'transition' ? 'STATE' : 'expr'}
                        className="w-28 rounded border border-slate-200 bg-white px-1.5 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                      />
                    )}

                    {block.kind === 'raw_lisp' && (
                      <input
                        value={block.rawExpr ?? ''}
                        onChange={(e) => handleUpdateBlock(block.id, { rawExpr: e.target.value })}
                        placeholder="(emit (* 6 7))"
                        className="min-w-[160px] flex-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 dark:border-slate-700 dark:bg-slate-900"
                      />
                    )}

                    <div className="ml-auto flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => handleMoveBlock(idx, -1)}
                        disabled={idx === 0}
                        aria-label="Move block up"
                        className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveBlock(idx, 1)}
                        disabled={idx === selectedHandler.blocks.length - 1}
                        aria-label="Move block down"
                        className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveBlock(block.id)}
                        aria-label="Remove block"
                        className="rounded p-0.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {selectedCompiled.errors.length > 0 && (
                <div
                  role="alert"
                  className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 font-mono text-[11px] text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-300"
                >
                  Handler error: {selectedCompiled.errors.join(' · ')}
                </div>
              )}

              <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[10.5px] text-slate-600 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-300">
                Last trace: {fireLog[0]}
              </div>
            </>
          ) : (
            <p className="text-xs text-slate-500">Attach a handler to a Qt&lt;T&gt; object above to start building visual Lisp logic.</p>
          )}
        </section>
      </div>

      {/* Combined ASM + LISP State Machine Visualizer */}
      <section className="rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#0F141F]">
        <LogicStateMachineView
          fsm={fsm}
          handlers={handlers}
          activeStateId={activeStateId}
          selectedHandlerId={selectedHandler?.id ?? null}
          lastFiredEdgeId={lastFiredEdgeId}
          onSelectHandler={(id) => setSelectedHandlerId(id)}
          onFireEdge={executeAndLogEdge}
          onResetFsm={onResetFsm}
        />
      </section>
    </div>
  );
}

