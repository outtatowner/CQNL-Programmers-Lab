import { useMemo, useState } from 'react';
import { Database, Play, RotateCcw } from 'lucide-react';
import type { LogicStateMachine, QtLispHandler, StateMachineEdge } from '../engine/lisp_handlers';
import { CodeHighlight } from './CodeHighlight';

interface LogicStateMachineViewProps {
  fsm: LogicStateMachine;
  handlers: QtLispHandler[];
  activeStateId: string;
  selectedHandlerId: string | null;
  lastFiredEdgeId: string | null;
  onSelectHandler: (handlerId: string) => void;
  onFireEdge: (edge: StateMachineEdge) => void;
  onResetFsm: () => void;
}

export function LogicStateMachineView({
  fsm,
  handlers,
  activeStateId,
  selectedHandlerId,
  lastFiredEdgeId,
  onSelectHandler,
  onFireEdge,
  onResetFsm,
}: LogicStateMachineViewProps) {
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);

  const selectedEdge = useMemo(() => {
    if (selectedEdgeId) {
      const exact = fsm.edges.find((e) => e.id === selectedEdgeId);
      if (exact) return exact;
    }
    if (selectedHandlerId) {
      const byHandler = fsm.edges.find((e) => e.handlerId === selectedHandlerId);
      if (byHandler) return byHandler;
    }
    return fsm.edges[0] ?? null;
  }, [fsm.edges, selectedEdgeId, selectedHandlerId]);

  const nodeById = useMemo(() => {
    const map = new Map(fsm.nodes.map((n) => [n.id, n]));
    return map;
  }, [fsm.nodes]);

  const fireableEdges = useMemo(
    () => fsm.edges.filter((e) => e.from === activeStateId),
    [fsm.edges, activeStateId]
  );

  const selectedHandler = selectedEdge
    ? handlers.find((h) => h.id === selectedEdge.handlerId) ?? null
    : null;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* FSM Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Combined ASM + LISP State Machine
          </span>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {fsm.nodes.length} states · {fsm.edges.length} edges · {fsm.totalAsmOps} ASM ops
            {fsm.totalDbWrites > 0 ? ` · ${fsm.totalDbWrites} 6NF writes` : ''}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded bg-sky-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
            Active: {activeStateId}
          </span>
          <button
            type="button"
            onClick={onResetFsm}
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset BOOT</span>
          </button>
        </div>
      </div>

      {/* Interactive SVG State Graph */}
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-[#080C12]">
        <svg
          viewBox={`0 0 ${fsm.svgWidth} ${fsm.svgHeight}`}
          role="img"
          aria-label="Combined ASM and LISP application state machine diagram"
          className="mx-auto h-auto max-h-[300px] w-full max-w-[960px]"
        >
          <defs>
            <marker
              id="fsm-arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b" />
            </marker>
            <marker
              id="fsm-arrow-active"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#0ea5e9" />
            </marker>
            <marker
              id="fsm-arrow-err"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#e11d48" />
            </marker>
          </defs>

          {/* Transition Edges */}
          {fsm.edges.map((edge) => {
            const pFrom = nodeById.get(edge.from);
            const pTo = nodeById.get(edge.to);
            if (!pFrom || !pTo) return null;

            const isSelected = selectedEdge?.id === edge.id;
            const isLast = lastFiredEdgeId === edge.id;
            const isFireable = edge.from === activeStateId;

            const stroke = edge.hasErrors
              ? '#e11d48'
              : isSelected || isLast
                ? '#0ea5e9'
                : isFireable
                  ? '#38bdf8'
                  : '#64748b';
            const marker = edge.hasErrors
              ? 'url(#fsm-arrow-err)'
              : isSelected || isLast || isFireable
                ? 'url(#fsm-arrow-active)'
                : 'url(#fsm-arrow)';

            const d = edge.isSelfLoop
              ? `M ${pFrom.x - 24} ${pFrom.y - 24} C ${pFrom.x - 56} ${pFrom.y - 78}, ${pFrom.x + 56} ${pFrom.y - 78}, ${pFrom.x + 24} ${pFrom.y - 24}`
              : `M ${pFrom.x} ${pFrom.y} Q ${edge.controlX} ${edge.controlY} ${pTo.x} ${pTo.y}`;

            const labelX = edge.isSelfLoop ? pFrom.x : edge.controlX;
            const labelY = edge.isSelfLoop ? pFrom.y - 60 : edge.controlY;

            return (
              <g
                key={edge.id}
                className="cursor-pointer"
                onClick={() => {
                  setSelectedEdgeId(edge.id);
                  onSelectHandler(edge.handlerId);
                }}
              >
                <path
                  d={d}
                  fill="none"
                  stroke={stroke}
                  strokeWidth={isSelected || isLast ? 2.6 : 1.75}
                  strokeDasharray={edge.isBackEdge ? '5 4' : undefined}
                  markerEnd={marker}
                  opacity={isSelected || isLast || isFireable ? 1 : 0.72}
                />
                {/* Clickable label pill */}
                <g transform={`translate(${labelX}, ${labelY})`}>
                  <rect
                    x={-63}
                    y={-11}
                    width={126}
                    height={22}
                    rx={4}
                    className={
                      isSelected || isLast
                        ? 'fill-sky-600 stroke-sky-400'
                        : 'fill-white stroke-slate-300 dark:fill-[#0F141F] dark:stroke-slate-700'
                    }
                    strokeWidth={1}
                  />
                  <text
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={9}
                    fontFamily="ui-monospace, SFMono-Regular, monospace"
                    fontWeight={600}
                    className={
                      isSelected || isLast
                        ? 'fill-white'
                        : 'fill-slate-700 dark:fill-slate-200'
                    }
                  >
                    {edge.eventLabel.length > 20
                      ? `${edge.eventLabel.slice(0, 19)}…`
                      : edge.eventLabel}
                  </text>
                </g>
              </g>
            );
          })}

          {/* State Nodes */}
          {fsm.nodes.map((node) => {
            const isActive = node.id === activeStateId;
            return (
              <g key={node.id} transform={`translate(${node.x}, ${node.y})`}>
                {isActive && (
                  <rect
                    x={-60}
                    y={-28}
                    width={120}
                    height={56}
                    rx={10}
                    fill="none"
                    stroke="#0ea5e9"
                    strokeWidth={2}
                    opacity={0.45}
                  />
                )}
                <rect
                  x={-54}
                  y={-22}
                  width={108}
                  height={44}
                  rx={8}
                  className={
                    isActive
                      ? 'fill-sky-600 stroke-sky-300'
                      : node.kind === 'boot'
                        ? 'fill-slate-900 stroke-slate-600 dark:fill-slate-800 dark:stroke-slate-500'
                        : 'fill-white stroke-slate-300 dark:fill-[#0F141F] dark:stroke-slate-600'
                  }
                  strokeWidth={isActive ? 2 : 1.5}
                />
                <text
                  y={-4}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={11}
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                  fontWeight={700}
                  className={
                    isActive || node.kind === 'boot'
                      ? 'fill-white'
                      : 'fill-slate-900 dark:fill-slate-100'
                  }
                >
                  {node.label}
                </text>
                <text
                  y={12}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={8.5}
                  fontFamily="ui-monospace, SFMono-Regular, monospace"
                  className={
                    isActive || node.kind === 'boot'
                      ? 'fill-sky-100'
                      : 'fill-slate-500 dark:fill-slate-400'
                  }
                >
                  {node.asmOpCount} ops{node.hasDbWrite ? ' · 6NF' : ''}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Quick Fire Buttons from Active State */}
      {fireableEdges.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Fire from <code className="font-mono">{activeStateId}</code>:
          </span>
          {fireableEdges.map((edge) => (
            <button
              key={edge.id}
              type="button"
              onClick={() => {
                setSelectedEdgeId(edge.id);
                onFireEdge(edge);
              }}
              className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-sky-700 transition-colors hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-500/25"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>
                {edge.eventLabel} → {edge.to}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Selected Transition Lisp + Compiled ASM Inspector */}
      {selectedEdge && (
        <div className="grid min-w-0 gap-2.5 lg:grid-cols-2">
          <div className="overflow-hidden rounded-md border border-slate-800 bg-slate-950">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3 py-1.5 font-mono text-[10.5px] text-slate-300">
              <span>
                Lisp · {selectedEdge.eventLabel} ({selectedEdge.from} → {selectedEdge.to})
              </span>
              {selectedEdge.dbWriteCount > 0 && (
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <Database className="h-3 w-3" />
                  <span>{selectedEdge.dbWriteCount} 6NF write</span>
                </span>
              )}
            </div>
            <CodeHighlight code={selectedEdge.lispPreview} lang="lisp" className="max-h-[175px] p-2.5" />
          </div>

          <div className="overflow-hidden rounded-md border border-slate-800 bg-slate-950">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3 py-1.5 font-mono text-[10.5px] text-slate-300">
              <span>
                Lowered ASM · {selectedEdge.asmOpCount} ops · {selectedEdge.cycles} cycles
              </span>
              <span className="text-sky-400">OUT: {selectedEdge.outputPreview}</span>
            </div>
            <CodeHighlight
              code={
                selectedEdge.asmPreview.join('\n') ||
                (selectedHandler ? '; no ASM emitted' : '; select an edge')
              }
              lang="asm"
              className="max-h-[175px] p-2.5"
            />
          </div>
        </div>
      )}
    </div>
  );
}

