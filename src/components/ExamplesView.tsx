import { ArrowRight } from 'lucide-react';
import { EXAMPLES } from '../engine/examples';
import type { ExampleProgram } from '../engine/types';

interface ExamplesViewProps {
  activeExampleId: string;
  onLoadExample: (example: ExampleProgram) => void;
}

export function ExamplesView({ activeExampleId, onLoadExample }: ExamplesViewProps) {
  return (
    <div className="mx-auto max-w-[1160px] space-y-6 px-4 py-6 sm:px-6">
      <div className="border-b border-slate-200 pb-4 dark:border-slate-800">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
          Example Programs
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-500 dark:text-slate-400">
          Load a curated Lisp or raw assembly program into the workbench to trace stack frames, branching, and heap cons cells.
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {EXAMPLES.map((ex) => {
          const isActive = ex.id === activeExampleId;
          return (
            <article
              key={ex.id}
              className={`flex flex-col rounded-lg border bg-white p-5 transition-colors dark:bg-[#0F141F] ${
                isActive
                  ? 'border-blue-600 dark:border-blue-500'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{ex.category}</span>
                <span aria-hidden="true">·</span>
                <span>{ex.mode === 'lisp' ? 'Lisp → ASM' : 'Raw ASM'}</span>
              </div>

              <h2 className="mt-1.5 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                {ex.title}
              </h2>

              <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">{ex.summary}</p>

              <pre className="mt-4 flex-1 overflow-x-auto rounded-md border border-slate-100 bg-slate-50 p-3 font-mono text-[11px] leading-5 text-slate-800 dark:border-slate-800/80 dark:bg-[#0B0F17] dark:text-slate-200">
                {ex.code.trim().split('\n').slice(0, 6).join('\n')}
              </pre>

              <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <span className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  Expects: {ex.expected}
                </span>
                <button
                  type="button"
                  onClick={() => onLoadExample(ex)}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-600 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-blue-500 dark:hover:text-white"
                >
                  <span>{isActive ? 'Open' : 'Load'}</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}


