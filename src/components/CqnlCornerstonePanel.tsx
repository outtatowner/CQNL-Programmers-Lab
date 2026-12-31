import { useState } from 'react';
import {
  BOUNDARY_PROBE_FIXTURES,
  createInitialBoundaryState,
  evaluateBoundaryFrame,
  type BoundaryStepResult,
} from '../engine/boundary_gate';
import {
  CQNL_CORNERSTONE,
  formatCornerstoneWitness,
  type Studio5dCornerstoneState,
} from '../engine/cqnl_vm_cornerstone';

interface CqnlCornerstonePanelProps {
  state: Studio5dCornerstoneState;
  onBuildImage?: () => void;
  onExportShim?: () => void;
  compact?: boolean;
}

const FAULT_ORDER = [
  { key: 'invalidGateByte', label: 'Gate A=2' },
  { key: 'malformedMagic', label: 'Bad Magic' },
  { key: 'staleReplay', label: 'Replay Dup' },
  { key: 'missingWitness', label: 'No Witness' },
] as const;

/**
 * Studio 5D cornerstone strip — VM peer mesh<T> (SIMULATED HOST PREVIEW).
 */
export function CqnlCornerstonePanel({
  state,
  onBuildImage,
  onExportShim,
  compact = false,
}: CqnlCornerstonePanelProps) {
  const [faultIdx, setFaultIdx] = useState(0);
  const [lastProbe, setLastProbe] = useState<BoundaryStepResult | null>(null);
  const witness = formatCornerstoneWitness(state);

  const runFaultProbe = () => {
    const base = evaluateBoundaryFrame(createInitialBoundaryState(), BOUNDARY_PROBE_FIXTURES.validAllow);
    const entry = FAULT_ORDER[faultIdx % FAULT_ORDER.length];
    const probe = evaluateBoundaryFrame(base.nextState, BOUNDARY_PROBE_FIXTURES[entry.key]);
    setLastProbe(probe);
    setFaultIdx((i) => (i + 1) % FAULT_ORDER.length);
  };

  if (compact) {
    return (
      <div
        title={`${witness} · ${CQNL_CORNERSTONE.executionDomain}`}
        className="inline-flex items-center gap-1 rounded border border-violet-500/40 bg-violet-500/10 px-1.5 py-0.5 font-mono text-[9.5px] text-violet-900 dark:text-violet-200"
      >
        <span className="font-bold">mesh&lt;T&gt;</span>
        <span className="opacity-70">
          {state.lastImage ? `${state.lastImage.instructions.length}op` : 'SIM'}
        </span>
      </div>
    );
  }

  return (
    <div className="rounded-md border border-violet-500/30 bg-violet-500/5 px-2.5 py-2 dark:bg-violet-500/10">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wide text-violet-800 dark:text-violet-200">
              {CQNL_CORNERSTONE.title}
            </span>
            <span className="rounded border border-amber-500/40 bg-amber-500/10 px-1 py-0.5 font-mono text-[8.5px] font-semibold text-amber-800 dark:text-amber-200">
              HOST SIM
            </span>
          </div>
          <div className="font-mono text-[9.5px] text-slate-600 dark:text-slate-400">
            {CQNL_CORNERSTONE.law}
          </div>
          <div className="mt-0.5 truncate font-mono text-[9px] text-slate-500 dark:text-slate-500">
            {CQNL_CORNERSTONE.equation} · {CQNL_CORNERSTONE.nonClaims}
          </div>
          <div className="mt-1 truncate font-mono text-[9.5px] text-violet-900/80 dark:text-violet-100/80">
            {witness}
          </div>
        </div>
        <div className="flex shrink-0 flex-col gap-1">
          {onBuildImage && (
            <button
              type="button"
              onClick={onBuildImage}
              className="rounded bg-violet-600 px-2 py-0.5 font-mono text-[10px] font-semibold text-white hover:bg-violet-500"
            >
              Build image
            </button>
          )}
          {onExportShim && (
            <button
              type="button"
              onClick={onExportShim}
              className="rounded border border-violet-400/60 px-2 py-0.5 font-mono text-[10px] text-violet-800 hover:bg-violet-500/10 dark:text-violet-200"
            >
              Export shim
            </button>
          )}
          <button
            type="button"
            onClick={runFaultProbe}
            className="rounded border border-rose-400/60 bg-rose-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-800 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-200"
          >
            Test Fault ({FAULT_ORDER[faultIdx % FAULT_ORDER.length].label})
          </button>
        </div>
      </div>
      {lastProbe && (
        <div
          role="status"
          className="mt-1.5 rounded border border-rose-300/70 bg-rose-50/90 px-2 py-1 font-mono text-[9px] text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
        >
          <strong>{lastProbe.decision}</strong> · invariant={lastProbe.invariantTripped} · mutated={String(lastProbe.mutated)} — {lastProbe.reason}
        </div>
      )}
      {state.lastImage && (
        <pre className="mt-2 max-h-24 overflow-auto rounded bg-black/5 p-1.5 font-mono text-[9px] text-slate-700 dark:bg-black/30 dark:text-slate-300">
          {state.lastImage.asmSource.slice(0, 600)}
        </pre>
      )}
    </div>
  );
}
