import { AlertTriangle, CheckCircle2, X, XCircle } from 'lucide-react';
import type { LiveValidationIssue, ValidationTargetTab } from '../engine/live_validation';

export interface ValidationToastItem {
  id: string;
  severity: 'error' | 'warning' | 'ok';
  source: string;
  message: string;
  targetTab?: ValidationTargetTab;
}

interface LiveValidationToastsProps {
  toasts: ValidationToastItem[];
  onDismiss: (id: string) => void;
  onJumpToTab?: (tab: ValidationTargetTab) => void;
}

export function LiveValidationToasts({
  toasts,
  onDismiss,
  onJumpToTab,
}: LiveValidationToastsProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed right-3 bottom-3 z-50 flex w-[min(360px,calc(100vw-24px))] flex-col gap-1.5"
    >
      {toasts.slice(0, 4).map((t) => {
        const isErr = t.severity === 'error';
        const isOk = t.severity === 'ok';
        const tone = isErr
          ? 'border-rose-500/60 bg-rose-50 text-rose-950 dark:border-rose-400/60 dark:bg-[#1B0D12] dark:text-rose-100'
          : isOk
            ? 'border-emerald-500/60 bg-emerald-50 text-emerald-950 dark:border-emerald-400/60 dark:bg-[#0B1C16] dark:text-emerald-100'
            : 'border-amber-500/60 bg-amber-50 text-amber-950 dark:border-amber-400/60 dark:bg-[#1D1609] dark:text-amber-100';

        return (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2 rounded-md border px-2.5 py-2 shadow-lg ${tone}`}
          >
            {isErr ? (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            ) : isOk ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase tracking-wide opacity-80">
                <span>{t.source}</span>
                {t.targetTab && onJumpToTab && (
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToTab(t.targetTab!);
                      onDismiss(t.id);
                    }}
                    className="underline hover:opacity-100"
                  >
                    Fix in {t.targetTab === 'voxel' ? '5D' : t.targetTab === 'wysiwyg' ? 'Qt<T>' : t.targetTab.toUpperCase()}
                  </button>
                )}
              </div>
              <p className="mt-0.5 text-[11px] leading-snug">{t.message}</p>
            </div>
            <button
              type="button"
              aria-label="Dismiss validation toast"
              onClick={() => onDismiss(t.id)}
              className="rounded p-0.5 opacity-60 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function issuesToToasts(issues: ReadonlyArray<LiveValidationIssue>): ValidationToastItem[] {
  return issues.slice(0, 4).map((i) => ({
    id: i.id,
    severity: i.severity,
    source: `${i.source} · ${i.severity}`,
    message: i.message,
    targetTab: i.targetTab,
  }));
}
