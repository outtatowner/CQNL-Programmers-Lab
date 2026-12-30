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

/**
 * Studio 5D cornerstone strip — VM peer mesh<T> is the runtime law.
 */
export function CqnlCornerstonePanel({
  state,
  onBuildImage,
  onExportShim,
  compact = false,
}: CqnlCornerstonePanelProps) {
  const witness = formatCornerstoneWitness(state);

  if (compact) {
    return (
      <div
        title={witness}
        className="inline-flex items-center gap-1 rounded border border-violet-500/40 bg-violet-500/10 px-1.5 py-0.5 font-mono text-[9.5px] text-violet-900 dark:text-violet-200"
      >
        <span className="font-bold">mesh&lt;T&gt;</span>
        <span className="opacity-70">
          {state.lastImage ? `${state.lastImage.instructions.length}op` : '—'}
        </span>
      </div>
    );
  }

  return (
    <div className="rounded-md border border-violet-500/30 bg-violet-500/5 px-2.5 py-2 dark:bg-violet-500/10">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="font-mono text-[10px] font-bold uppercase tracking-wide text-violet-800 dark:text-violet-200">
            {CQNL_CORNERSTONE.title}
          </div>
          <div className="font-mono text-[9.5px] text-slate-600 dark:text-slate-400">
            {CQNL_CORNERSTONE.law}
          </div>
          <div className="mt-0.5 truncate font-mono text-[9px] text-slate-500 dark:text-slate-500">
            {CQNL_CORNERSTONE.equation} · self:=student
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
        </div>
      </div>
      {state.lastImage && (
        <pre className="mt-2 max-h-24 overflow-auto rounded bg-black/5 p-1.5 font-mono text-[9px] text-slate-700 dark:bg-black/30 dark:text-slate-300">
          {state.lastImage.asmSource.slice(0, 600)}
        </pre>
      )}
    </div>
  );
}
