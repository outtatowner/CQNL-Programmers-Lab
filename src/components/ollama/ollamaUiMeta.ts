import type { ModelFitKind, OllamaTierId } from '../../engine/ollama_hardware';

export const VISION_SUGGESTIONS = ['qwen2.5vl:7b', 'llava:7b', 'gemma3:12b'];

export const TIER_ORDER: ReadonlyArray<OllamaTierId> = ['default', 'plan', 'max'];

export const TIER_META: Record<
  OllamaTierId,
  { label: string; short: string; accent: string; ring: string; badge: string }
> = {
  default: {
    label: 'Default',
    short: 'Daily',
    accent: 'text-sky-600 dark:text-sky-400',
    ring: 'border-sky-500 bg-sky-50/70 dark:border-sky-400 dark:bg-sky-500/10',
    badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  plan: {
    label: 'Plan',
    short: 'Reasoning',
    accent: 'text-violet-600 dark:text-violet-400',
    ring: 'border-violet-500 bg-violet-50/70 dark:border-violet-400 dark:bg-violet-500/10',
    badge: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  },
  max: {
    label: 'Max',
    short: 'Flagship',
    accent: 'text-amber-600 dark:text-amber-400',
    ring: 'border-amber-500 bg-amber-50/70 dark:border-amber-400 dark:bg-amber-500/10',
    badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
};

export function fitBadgeClasses(fit: ModelFitKind): string {
  switch (fit) {
    case 'full_vram':
    case 'unified_fit':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
    case 'hybrid_offload':
      return 'bg-sky-500/15 text-sky-700 dark:text-sky-300';
    case 'cpu_only':
      return 'bg-slate-500/15 text-slate-700 dark:text-slate-300';
    case 'tight':
    default:
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300';
  }
}

export function formatModifiedDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
