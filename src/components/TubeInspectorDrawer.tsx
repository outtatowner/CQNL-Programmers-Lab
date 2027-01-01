import { useState } from 'react';
import {
  Activity,
  ArrowRight,
  Crosshair,
  GitFork,
  ShieldAlert,
  ShieldCheck,
  X,
  Zap,
} from 'lucide-react';
import type {
  TubeInspectionReport,
  TubePathTrace,
  TubeSignalLogEntry,
} from '../engine/tube_inspector';

export interface TubeInspectorDrawerProps {
  report: TubeInspectionReport | null;
  tracedPath: TubePathTrace | null;
  signalLog: ReadonlyArray<TubeSignalLogEntry>;
  onClose: () => void;
  onFocusEndpoint: (coord: { t: 0 | 1 | 2 | 3; x: number; y: number; z: number; blockId: 0 | 1 | 2 | 3 | 4 | 5 | 6 }) => void;
  onTracePath: () => void;
  onInjectPulse: (rawValue: string) => void;
}

export function TubeInspectorDrawer({
  report,
  tracedPath,
  signalLog,
  onClose,
  onFocusEndpoint,
  onTracePath,
  onInjectPulse,
}: TubeInspectorDrawerProps) {
  const [pulseInput, setPulseInput] = useState('42');

  if (!report) return null;

  const isAllow = report.boundary.decision === 'ALLOW';
  const isDefer = report.boundary.decision === 'DEFER';
  const tubeLogs = signalLog.filter((l) => l.tubeId === report.tubeId).slice(-8).reverse();

  return (
    <aside
      aria-label="3D Tube Inspector"
      className="absolute bottom-12 left-2 z-30 flex max-h-[calc(100%-4rem)] w-80 max-w-[92vw] flex-col overflow-hidden rounded-xl border border-sky-500/50 bg-white/95 shadow-2xl backdrop-blur-md dark:border-sky-500/40 dark:bg-[#0C1220]/95"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800">
        <div className="flex min-w-0 items-center gap-1.5">
          <Activity className="h-3.5 w-3.5 shrink-0 text-sky-500" />
          <span className="truncate font-mono text-[11px] font-bold uppercase tracking-wide text-slate-900 dark:text-slate-100">
            Tube · {report.edge.kind}
          </span>
          <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-sky-700 dark:text-sky-300">
            Qt&lt;{report.carrierT}&gt;
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Tube Inspector"
          className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3 text-[10.5px]">
        {/* Topology */}
        <section className="rounded-lg border border-slate-200 bg-slate-50/80 p-2 dark:border-slate-800 dark:bg-[#090E18]">
          <div className="flex items-center justify-between gap-1 font-mono text-[10px]">
            <span className="truncate font-bold text-slate-900 dark:text-slate-100">
              {report.source.name}
            </span>
            <ArrowRight className="h-3 w-3 shrink-0 text-sky-500" />
            <span className="truncate font-bold text-slate-900 dark:text-slate-100">
              {report.target.name}
            </span>
          </div>
          <div className="mt-1 flex items-center justify-between font-mono text-[9.5px] text-slate-500 dark:text-slate-400">
            <span>{report.source.coordKey}</span>
            <span>qb:{report.quadbitBits}</span>
            <span>{report.target.coordKey}</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() =>
                onFocusEndpoint({
                  t: report.source.t,
                  x: report.source.x,
                  y: report.source.y,
                  z: report.source.z,
                  blockId: report.source.blockId,
                })
              }
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-700 hover:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Crosshair className="h-2.5 w-2.5" />
              Focus Source
            </button>
            <button
              type="button"
              onClick={() =>
                onFocusEndpoint({
                  t: report.target.t,
                  x: report.target.x,
                  y: report.target.y,
                  z: report.target.z,
                  blockId: report.target.blockId,
                })
              }
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-700 hover:border-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Crosshair className="h-2.5 w-2.5" />
              Focus Target
            </button>
            <button
              type="button"
              onClick={onTracePath}
              className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-semibold ${
                tracedPath && tracedPath.selectedTubeId === report.tubeId
                  ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
                  : 'border-slate-300 bg-white text-slate-700 hover:border-amber-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              <GitFork className="h-2.5 w-2.5" />
              Trace Path
            </button>
          </div>
          {tracedPath && tracedPath.selectedTubeId === report.tubeId && (
            <div className="mt-1.5 font-mono text-[9.5px] text-amber-700 dark:text-amber-300">
              Path: {tracedPath.upstreamTubeIds.length} up · {tracedPath.downstreamTubeIds.length} down ({tracedPath.blockKeys.length} blocks)
            </div>
          )}
        </section>

        {/* Boundary Gate + 6NF */}
        <section className="grid grid-cols-2 gap-1.5 font-mono text-[9.5px]">
          <div className="rounded-lg border border-slate-200 p-2 dark:border-slate-800">
            <div className="text-[9px] uppercase text-slate-400">6NF Atom</div>
            <div className="mt-0.5 truncate font-semibold text-slate-800 dark:text-slate-200">
              {report.nf6.attr} : {report.nf6.valueType}
            </div>
            <div className="truncate text-slate-500 dark:text-slate-400">
              val={report.nf6.sampleValue}
            </div>
          </div>
          <div
            className={`rounded-lg border p-2 ${
              isAllow
                ? 'border-emerald-500/40 bg-emerald-500/10'
                : isDefer
                  ? 'border-amber-500/40 bg-amber-500/10'
                  : 'border-rose-500/40 bg-rose-500/10'
            }`}
          >
            <div className="flex items-center gap-1 text-[9px] uppercase text-slate-500 dark:text-slate-400">
              {isAllow ? (
                <ShieldCheck className="h-3 w-3 text-emerald-500" />
              ) : (
                <ShieldAlert className="h-3 w-3 text-rose-500" />
              )}
              <span>Gate A</span>
            </div>
            <div
              className={`mt-0.5 font-bold ${
                isAllow
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : isDefer
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-rose-700 dark:text-rose-300'
              }`}
            >
              {report.boundary.decision} · {report.boundary.witnessLevel}
            </div>
            <div className="truncate text-[8.5px] text-slate-500 dark:text-slate-400">
              {report.boundary.domain}
            </div>
          </div>
        </section>

        {/* Inject Test Pulse */}
        <section className="rounded-lg border border-emerald-500/30 bg-emerald-50/60 p-2 dark:bg-emerald-950/20">
          <div className="mb-1 flex items-center justify-between font-mono text-[9.5px] font-bold text-emerald-800 dark:text-emerald-300">
            <span>Inject Test Pulse</span>
            <span className="font-normal text-slate-500 dark:text-slate-400">
              BAN3 [{report.ban3Min}, {report.ban3Max}]
            </span>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onInjectPulse(pulseInput);
            }}
            className="flex gap-1.5"
          >
            <input
              type="text"
              aria-label="Test pulse value"
              value={pulseInput}
              onChange={(e) => setPulseInput(e.target.value)}
              placeholder="e.g. 42 or 99999"
              className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              className="inline-flex shrink-0 items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 font-mono text-[10px] font-semibold text-white hover:bg-emerald-700"
            >
              <Zap className="h-3 w-3" />
              Fire
            </button>
          </form>
        </section>

        {/* Bound Lisp / Lowered ASM */}
        <section className="space-y-1">
          <div className="flex items-center justify-between font-mono text-[9.5px] uppercase text-slate-500 dark:text-slate-400">
            <span>Bound Lisp {report.boundHandlerLabel ? `(${report.boundHandlerLabel})` : ''}</span>
            <span>tag #{report.carrierTypeTagIndex}</span>
          </div>
          <pre className="max-h-16 overflow-auto rounded border border-slate-200 bg-slate-900 px-2 py-1 font-mono text-[9.5px] text-sky-300 dark:border-slate-800">
            {report.boundLispExpr}
          </pre>
          <div className="font-mono text-[9.5px] uppercase text-slate-500 dark:text-slate-400">
            Lowered ASM ({report.asmLines.length} lines)
          </div>
          <pre className="max-h-20 overflow-auto rounded border border-slate-200 bg-slate-950 px-2 py-1 font-mono text-[9.5px] text-emerald-300 dark:border-slate-800">
            {report.asmLines.join('\n')}
          </pre>
        </section>

        {/* Rolling Signal Log */}
        <section className="space-y-1">
          <div className="font-mono text-[9.5px] uppercase text-slate-500 dark:text-slate-400">
            Signal Log ({tubeLogs.length})
          </div>
          {tubeLogs.length === 0 ? (
            <div className="rounded border border-dashed border-slate-300 px-2 py-1.5 font-mono text-[9.5px] text-slate-400 dark:border-slate-700">
              No pulses fired on this tube yet.
            </div>
          ) : (
            <div className="space-y-1 font-mono text-[9.5px]">
              {tubeLogs.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 dark:border-slate-800 dark:bg-slate-900/70"
                >
                  <span className="text-slate-500">#{entry.id}</span>
                  <span className="text-sky-700 dark:text-sky-300">{entry.rawValue}</span>
                  <span className="text-slate-400">→</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                    {entry.output}
                  </span>
                  <span className="text-[8.5px] text-slate-400">{entry.cycles}c</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
