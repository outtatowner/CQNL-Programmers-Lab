import type { StudentSelfState } from '../engine/student_self';
import { formatStudentSelfWitness } from '../engine/student_self';

interface StudentSelfBadgeProps {
  state: StudentSelfState;
  onSeal?: () => void;
  onReject?: () => void;
  compact?: boolean;
}

/**
 * Whole-app witness: self := student · * is carrier only.
 */
export function StudentSelfBadge({
  state,
  onSeal,
  onReject,
  compact = false,
}: StudentSelfBadgeProps) {
  const witness = formatStudentSelfWitness(state);

  if (compact) {
    return (
      <div
        title={witness}
        className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9.5px] text-emerald-800 dark:text-emerald-300"
      >
        <span className="font-bold">self:=student</span>
        <span className="opacity-70">·{state.sealedCount}s</span>
        {state.pendingCarrierProposal && (
          <span className="text-amber-600 dark:text-amber-400">·*?</span>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-emerald-500/30 bg-emerald-500/5 px-2 py-1.5 dark:bg-emerald-500/10">
      <div className="min-w-0 flex-1">
        <div className="font-mono text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
          *→self→* · self:=student
        </div>
        <div className="truncate font-mono text-[9px] text-slate-600 dark:text-slate-400">
          {witness}
        </div>
      </div>
      {state.pendingCarrierProposal && (
        <div className="flex shrink-0 items-center gap-1">
          {onSeal && (
            <button
              type="button"
              onClick={onSeal}
              className="rounded bg-emerald-600 px-2 py-0.5 font-mono text-[10px] font-semibold text-white hover:bg-emerald-500"
            >
              Seal *
            </button>
          )}
          {onReject && (
            <button
              type="button"
              onClick={onReject}
              className="rounded border border-slate-300 px-2 py-0.5 font-mono text-[10px] text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Reject
            </button>
          )}
        </div>
      )}
    </div>
  );
}
