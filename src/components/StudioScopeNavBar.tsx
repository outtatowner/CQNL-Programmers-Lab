import type { ReactNode } from 'react';
import {
  Activity,
  BookOpen,
  Code2,
  Compass,
  FileCode2,
  GitBranch,
  Globe2,
  Grid3X3,
  HardDrive,
  LayoutTemplate,
  ShieldCheck,
  Sparkles,
  Workflow,
} from 'lucide-react';
import type { SecondaryIdeTabId } from '../engine/scope_crosswire';
import { SecondaryPanelsMenu } from './SecondaryPanelsMenu';

export type PrimaryStudioTabId =
  | 'studio'
  | 'oscilloscope'
  | 'epoc'
  | 'uml'
  | 'quadbit5d'
  | 'narrative'
  | 'hwa'
  | 'wysiwyg'
  | 'logic'
  | 'datastore'
  | 'handlers';

interface StudioScopeNavBarProps {
  activeTab: string;
  onSelectPrimary: (tab: PrimaryStudioTabId) => void;
  onSelectSecondary: (tab: SecondaryIdeTabId) => void;
  onOpenTextbook?: () => void;
  onOpenSpec?: () => void;
  specScore?: number | null;
  isContractSealed?: boolean;
  rightSlot?: ReactNode;
}

const TEACHING_TABS: ReadonlyArray<{
  id: Exclude<PrimaryStudioTabId, 'studio'>;
  label: string;
  icon: typeof Activity;
}> = [
  { id: 'oscilloscope', label: 'Scope 5D→()', icon: Activity },
  { id: 'epoc', label: 'EPOC', icon: Globe2 },
  { id: 'uml', label: 'UML→Scheme', icon: GitBranch },
  { id: 'quadbit5d', label: '5D→1D', icon: Grid3X3 },
  { id: 'narrative', label: '3D+t', icon: Compass },
  { id: 'hwa', label: 'HWA Edit', icon: Sparkles },
  { id: 'wysiwyg', label: 'Qt<T>.', icon: LayoutTemplate },
  { id: 'logic', label: 'Code', icon: Code2 },
  { id: 'datastore', label: '6NF', icon: HardDrive },
  { id: 'handlers', label: 'FSM', icon: Workflow },
];

/**
 * Shared frosted-glass Concept Lab navigation bar framing Studio 5D as the
 * primary TOOL and Textbook + interactive Scope-family panels as the Teachings
 * on the TOOL.
 */
export function StudioScopeNavBar({
  activeTab,
  onSelectPrimary,
  onSelectSecondary,
  onOpenTextbook,
  onOpenSpec,
  specScore,
  isContractSealed = false,
  rightSlot,
}: StudioScopeNavBarProps) {
  const studioActive = activeTab === 'studio';
  const textbookActive = activeTab === 'book';

  return (
    <div className="relative z-40 flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-slate-200/80 bg-white/75 px-2.5 py-1 backdrop-blur-md xl:flex-nowrap dark:border-slate-800/80 dark:bg-[#0D121C]/75">
      <div className="flex min-w-0 items-center gap-1">
        <div
          role="tablist"
          aria-label="Studio 5D Tool and Teachings"
          className="flex min-w-0 items-center gap-0.5 overflow-x-auto"
        >
          {/* THE TOOL */}
          <button
            type="button"
            role="tab"
            aria-selected={studioActive}
            onClick={() => onSelectPrimary('studio')}
            title="Studio 5D — The primary CQNL Concept Lab TOOL"
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 font-mono text-[10.5px] font-bold transition-colors ${
              studioActive
                ? 'bg-sky-600 text-white shadow-xs dark:bg-sky-500 dark:text-slate-950'
                : 'bg-sky-500/10 text-sky-900 hover:bg-sky-500/20 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25'
            }`}
          >
            <Sparkles className="h-3 w-3" />
            <span>Studio 5D</span>
            <span
              className={`rounded px-1 py-0.2 text-[8.5px] font-bold tracking-wider uppercase ${
                studioActive
                  ? 'bg-white/20 text-white dark:bg-slate-950/20 dark:text-slate-950'
                  : 'bg-sky-600/15 text-sky-800 dark:bg-sky-400/20 dark:text-sky-200'
              }`}
            >
              TOOL
            </span>
          </button>

          {onOpenSpec && (
            <button
              type="button"
              onClick={onOpenSpec}
              aria-label={isContractSealed ? 'Open sealed software contract' : 'Open specification document'}
              title={
                isContractSealed
                  ? 'Software Contract — sealed by Human-AI quorum (click to inspect, export, or reopen)'
                  : 'Open Working Spec — awaiting Human-AI quorum seal'
              }
              className={`ml-0.5 inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border px-2 py-1 font-mono text-[10.5px] font-semibold transition-colors ${
                isContractSealed
                  ? 'border-emerald-400 bg-emerald-100/90 text-emerald-900 hover:bg-emerald-200/80 dark:border-emerald-400/60 dark:bg-emerald-500/20 dark:text-emerald-100 dark:hover:bg-emerald-500/30'
                  : 'border-emerald-300 bg-emerald-50/90 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25'
              }`}
            >
              {isContractSealed ? (
                <ShieldCheck className="h-3 w-3" />
              ) : (
                <FileCode2 className="h-3 w-3" />
              )}
              <span>
                {isContractSealed
                  ? 'Contract'
                  : typeof specScore === 'number'
                    ? `Spec ${specScore}%`
                    : 'Spec'}
              </span>
            </button>
          )}

          <span
            aria-hidden="true"
            className="mx-1 h-4 w-px shrink-0 bg-slate-200/90 dark:bg-slate-700/80"
          />

          <span className="hidden shrink-0 pr-0.5 font-mono text-[9px] font-semibold tracking-wider text-slate-400 uppercase 2xl:inline dark:text-slate-500">
            Teachings
          </span>

          {/* FIRST TEACHING: TEXTBOOK */}
          {onOpenTextbook && (
            <button
              type="button"
              role="tab"
              aria-selected={textbookActive}
              onClick={onOpenTextbook}
              title="CQNL Era Textbook — How to program with the Studio 5D TOOL alongside everyday dev tools"
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 font-mono text-[10.5px] font-semibold transition-colors ${
                textbookActive
                  ? 'bg-emerald-600 text-white shadow-xs dark:bg-emerald-500 dark:text-slate-950'
                  : 'text-emerald-800 hover:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/20'
              }`}
            >
              <BookOpen className="h-3 w-3" />
              <span>Textbook</span>
            </button>
          )}

          {/* INTERACTIVE TEACHINGS ON THE TOOL */}
          {TEACHING_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectPrimary(tab.id)}
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 font-mono text-[10.5px] font-semibold transition-colors ${
                  active
                    ? 'bg-sky-500/20 text-sky-900 ring-1 ring-inset ring-sky-500/40 dark:bg-sky-500/20 dark:text-sky-200 dark:ring-sky-400/50'
                    : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800/80 dark:hover:text-white'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
        <span className="h-4 w-px shrink-0 bg-slate-200/80 dark:bg-slate-700/80" />
        <SecondaryPanelsMenu activeTab={activeTab} onSelect={onSelectSecondary} />
      </div>

      {rightSlot && <div className="flex shrink-0 flex-wrap items-center gap-1.5">{rightSlot}</div>}
    </div>
  );
}
