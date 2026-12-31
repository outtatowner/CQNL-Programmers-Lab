import { useRef } from 'react';
import { sanitizeIdeaAppName } from '../engine/scope_crosswire';

interface NerdyAppHeaderExprProps {
  appName: string;
  onChangeAppName: (next: string) => void;
  onClickRoot?: () => void;
  chipBadge?: string;
}

/**
 * Editable S-expression header control embedding the app name directly inside:
 *   (. asm (. lisp (. idea "{APP NAME}")))
 */
export function NerdyAppHeaderExpr({
  appName,
  onChangeAppName,
  onClickRoot,
  chipBadge,
}: NerdyAppHeaderExprProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const charWidth = Math.max(6, Math.min(26, (appName.length || 6) + 1));

  return (
    <div
      className="flex max-w-full shrink-0 items-center gap-0 rounded-md border border-slate-200/90 bg-slate-950 pl-2 pr-2.5 py-0.5 font-mono text-[11px] leading-tight text-slate-300 shadow-inner dark:border-slate-700/90 dark:bg-[#050811]"
      title={`(. asm (. lisp (. idea "${appName}")))`}
    >
      <button
        type="button"
        onClick={onClickRoot}
        title="Return to landing manifold"
        className="shrink-0 whitespace-nowrap font-semibold text-sky-400 transition-colors hover:text-sky-300 focus:outline-none focus-visible:underline"
      >
        (. asm
      </button>
      <span className="shrink-0 whitespace-nowrap pl-1 text-teal-400">(. lisp</span>
      <button
        type="button"
        onClick={() => inputRef.current?.focus()}
        tabIndex={-1}
        className="shrink-0 whitespace-nowrap pl-1 text-violet-300 focus:outline-none"
      >
        (. idea &quot;
      </button>
      <input
        ref={inputRef}
        type="text"
        aria-label="Project title"
        value={appName}
        placeholder="app"
        style={{ width: `${charWidth}ch` }}
        onChange={(e) => onChangeAppName(sanitizeIdeaAppName(e.target.value))}
        className="min-w-[4.5ch] max-w-[20ch] rounded-[2px] border border-transparent bg-transparent px-0.5 py-0 font-mono text-[11px] font-bold text-amber-200 placeholder-slate-500 transition-colors hover:bg-white/10 focus:border-teal-400/70 focus:bg-white/10 focus:text-white focus:outline-none"
      />
      <span className="shrink-0 whitespace-nowrap font-semibold">
        <span className="text-violet-300">&quot;)</span>
        <span className="text-teal-400">)</span>
        <span className="text-sky-400">)</span>
      </span>
      {chipBadge && (
        <span className="ml-2 hidden shrink-0 whitespace-nowrap border-l border-slate-700 pl-2 text-[10px] font-semibold text-emerald-300 xl:inline">
          {chipBadge}
        </span>
      )}
    </div>
  );
}
