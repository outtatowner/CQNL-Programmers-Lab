/**
 * Fuzzy wait-loop bar for long local Ollama generations.
 * Elapsed time + soft phase labels + indeterminate pulse (overnight-safe).
 */
import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

export type OllamaWaitPhase =
  | 'idle'
  | 'connecting'
  | 'thinking'
  | 'decoding'
  | 'parsing'
  | 'done'
  | 'error';

interface OllamaWaitBarProps {
  active: boolean;
  phase?: OllamaWaitPhase;
  model?: string;
  detail?: string;
  className?: string;
}

const PHASE_LABEL: Record<OllamaWaitPhase, string> = {
  idle: 'Idle',
  connecting: 'Contacting Ollama…',
  thinking: 'Model thinking (local)…',
  decoding: 'Decoding tokens…',
  parsing: 'Parsing structured result…',
  done: 'Done',
  error: 'Failed',
};

function formatElapsed(ms: number): string {
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m < 60) return `${m}m ${r.toString().padStart(2, '0')}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${(m % 60).toString().padStart(2, '0')}m`;
}

function fuzzyPhase(elapsedMs: number): OllamaWaitPhase {
  if (elapsedMs < 1500) return 'connecting';
  if (elapsedMs < 8000) return 'thinking';
  if (elapsedMs < 60000) return 'decoding';
  return 'thinking';
}

export function OllamaWaitBar({
  active,
  phase,
  model,
  detail,
  className = '',
}: OllamaWaitBarProps) {
  const [elapsed, setElapsed] = useState(0);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!active) {
      setElapsed(0);
      return;
    }
    const started = Date.now();
    const id = window.setInterval(() => {
      setElapsed(Date.now() - started);
      setTick((t) => t + 1);
    }, 250);
    return () => window.clearInterval(id);
  }, [active]);

  if (!active && phase !== 'error' && phase !== 'done') {
    return null;
  }

  const resolved: OllamaWaitPhase =
    phase && phase !== 'idle' ? phase : active ? fuzzyPhase(elapsed) : 'idle';

  const bounce = active ? (Math.sin(tick / 6) + 1) / 2 : 0;
  const barLeft = 10 + bounce * 55;

  return (
    <div
      className={`rounded-lg border border-violet-200/80 bg-violet-50/80 px-3 py-2 dark:border-violet-500/30 dark:bg-violet-950/40 ${className}`}
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 font-medium text-violet-800 dark:text-violet-200">
          {active && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          <span>{PHASE_LABEL[resolved]}</span>
          {model && (
            <span className="font-mono text-[10px] font-normal text-violet-600/80 dark:text-violet-300/80">
              {model}
            </span>
          )}
        </div>
        <span className="font-mono text-[11px] tabular-nums text-violet-700/90 dark:text-violet-300/90">
          {formatElapsed(elapsed)}
          {active && <span className="ml-1 text-violet-500/70">· no timeout</span>}
        </span>
      </div>

      <div className="relative mt-2 h-1.5 overflow-hidden rounded-full bg-violet-200/60 dark:bg-violet-900/60">
        {active ? (
          <div
            className="absolute top-0 h-full w-[35%] rounded-full bg-violet-500 transition-[left] duration-300 ease-linear dark:bg-violet-400"
            style={{ left: `${barLeft}%` }}
          />
        ) : (
          <div
            className={`h-full rounded-full ${
              resolved === 'done'
                ? 'w-full bg-emerald-500'
                : resolved === 'error'
                  ? 'w-full bg-rose-500'
                  : 'w-0'
            }`}
          />
        )}
      </div>

      {detail && (
        <p className="mt-1.5 font-mono text-[10px] leading-snug text-violet-700/80 dark:text-violet-300/70">
          {detail}
        </p>
      )}
      {active && elapsed > 120_000 && (
        <p className="mt-1 text-[10px] text-violet-600/70 dark:text-violet-400/60">
          Long local run — safe to leave; Studio will not kill this request.
        </p>
      )}
    </div>
  );
}

export function useOllamaWait() {
  const [active, setActive] = useState(false);
  const [phase, setPhase] = useState<OllamaWaitPhase>('idle');
  const [detail, setDetail] = useState<string>('');

  async function runWithWait<T>(fn: () => Promise<T>, model?: string): Promise<T> {
    setActive(true);
    setPhase('connecting');
    setDetail(model ? `model ${model}` : '');
    try {
      setPhase('thinking');
      const result = await fn();
      setPhase('done');
      setActive(false);
      return result;
    } catch (e) {
      setPhase('error');
      setDetail(e instanceof Error ? e.message : String(e));
      setActive(false);
      throw e;
    }
  }

  return { active, phase, detail, setPhase, setDetail, runWithWait };
}
