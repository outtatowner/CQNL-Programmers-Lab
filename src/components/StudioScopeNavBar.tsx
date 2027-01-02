import type { ReactNode } from 'react';
import {
  BookOpen,
  BookOpenCheck,
  Code2,
  FileCode2,
  GitBranch,
  HardDrive,
  LayoutGrid,
  LayoutTemplate,
  ShieldCheck,
  Sparkles,
  Users,
  Workflow,
} from 'lucide-react';
import { SCOPE_PANEL_BY_ID, type SecondaryIdeTabId } from '../engine/scope_crosswire';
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
  | 'handlers'
  | 'teams'
  | 'components';

interface StudioScopeNavBarProps {
  activeTab: string;
  onSelectPrimary: (tab: PrimaryStudioTabId) => void;
  onSelectSecondary: (tab: SecondaryIdeTabId) => void;
  onOpenTextbook?: () => void;
  onOpenExamples?: () => void;
  onOpenSpec?: () => void;
  specScore?: number | null;
  isContractSealed?: boolean;
  rightSlot?: ReactNode;
}

const BUILD_TABS: ReadonlyArray<{
  id: Exclude<PrimaryStudioTabId, 'studio' | 'teams' | 'components'>;
  label: string;
  icon: typeof Code2;
}> = [
  { id: 'uml', label: 'UML→Scheme', icon: GitBranch },
  { id: 'wysiwyg', label: 'Qt<T>.', icon: LayoutTemplate },
  { id: 'hwa', label: 'HWA Edit', icon: Sparkles },
  { id: 'handlers', label: 'FSM', icon: Workflow },
  { id: 'logic', label: 'Code', icon: Code2 },
  { id: 'datastore', label: '6NF', icon: HardDrive },
];

/**
 * Shared frosted-glass navigation bar ordered strictly around the 3 driving
 * CQNL user goals:
 *   1 · Learn (Textbook, Examples, Components)
 *   2 · AI App (Spec/Contract, TEAMs)
 *   3 · Build (+AI) (Studio 5D, UML→Scheme, Qt<T>., HWA Edit, FSM, Code, 6NF)
 */
export function StudioScopeNavBar({
  activeTab,
  onSelectPrimary,
  onSelectSecondary,
  onOpenTextbook,
  onOpenExamples,
  onOpenSpec,
  specScore,
  isContractSealed = false,
  rightSlot,
}: StudioScopeNavBarProps) {
  const studioActive = activeTab === 'studio';
  const textbookActive = activeTab === 'book';
  const examplesActive = activeTab === 'examples';
  const componentsActive = activeTab === 'components';
  const teamsActive = activeTab === 'teams';

  return (
    <div className="relative z-40 flex shrink-0 flex-wrap items-center justify-between gap-1 border-b border-slate-200/80 bg-white/80 px-2 py-1 backdrop-blur-md xl:flex-nowrap dark:border-slate-800/80 dark:bg-[#0D121C]/80">
      <div className="flex min-w-0 items-center gap-1">
        <div
          role="tablist"
          aria-label="Studio 5D Workflows: Learn, AI Build, Manual Build"
          className="flex min-w-0 items-center gap-0.5 overflow-x-auto"
        >
          {/* 1 · LEARN */}
          <span className="hidden shrink-0 pr-0.5 font-mono text-[9px] font-bold tracking-wider text-emerald-700/80 uppercase 2xl:inline dark:text-emerald-400/80">
            1·Learn
          </span>
          {onOpenTextbook && (
            <button
              type="button"
              role="tab"
              aria-selected={textbookActive}
              onClick={onOpenTextbook}
              title="CQNL Era Textbook — Learn how to program with Studio 5D"
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-1 font-mono text-[10.5px] font-semibold transition-colors ${
                textbookActive
                  ? 'bg-emerald-600 text-white shadow-xs dark:bg-emerald-500 dark:text-slate-950'
                  : 'text-emerald-800 hover:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/20'
              }`}
            >
              <BookOpen className="h-3 w-3" />
              <span>Textbook</span>
            </button>
          )}
          {onOpenExamples && (
            <button
              type="button"
              role="tab"
              aria-selected={examplesActive}
              onClick={onOpenExamples}
              title="Browse interactive CQNL & ESP32 examples"
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-1 font-mono text-[10.5px] font-semibold transition-colors ${
                examplesActive
                  ? 'bg-emerald-600 text-white shadow-xs dark:bg-emerald-500 dark:text-slate-950'
                  : 'text-emerald-800 hover:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/20'
              }`}
            >
              <LayoutGrid className="h-3 w-3" />
              <span>Examples</span>
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={componentsActive}
            onClick={() => onSelectPrimary('components')}
            title="Components Textbook — Qt<T> & Sensor HWA reference for humans and AI"
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-1 font-mono text-[10.5px] font-semibold transition-colors ${
              componentsActive
                ? 'bg-emerald-600 text-white shadow-xs dark:bg-emerald-500 dark:text-slate-950'
                : 'text-emerald-800 hover:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/20'
            }`}
          >
            <BookOpenCheck className="h-3 w-3" />
            <span>Components</span>
          </button>

          <span
            aria-hidden="true"
            className="mx-1 h-4 w-px shrink-0 bg-slate-200/90 dark:bg-slate-700/80"
          />

          {/* 2 · USE AI TO MAKE APP */}
          <span className="hidden shrink-0 pr-0.5 font-mono text-[9px] font-bold tracking-wider text-violet-700/80 uppercase 2xl:inline dark:text-violet-400/80">
            2·AI
          </span>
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
              className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border px-1.5 py-1 font-mono text-[10.5px] font-semibold tabular-nums transition-colors ${
                isContractSealed
                  ? 'border-emerald-400 bg-emerald-100/90 text-emerald-900 hover:bg-emerald-200/80 dark:border-emerald-400/60 dark:bg-emerald-500/20 dark:text-emerald-100 dark:hover:bg-emerald-500/30'
                  : 'border-violet-300 bg-violet-50/90 text-violet-800 hover:bg-violet-100 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-200 dark:hover:bg-violet-500/25'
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
          <button
            type="button"
            role="tab"
            aria-selected={teamsActive}
            onClick={() => onSelectPrimary('teams')}
            title="TEAMs — configure Research, UX, and Dev/Test specialist rosters & models"
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-1 font-mono text-[10.5px] font-semibold transition-colors ${
              teamsActive
                ? 'bg-violet-600 text-white shadow-xs dark:bg-violet-500 dark:text-slate-950'
                : 'text-violet-800 hover:bg-violet-500/15 dark:text-violet-300 dark:hover:bg-violet-500/20'
            }`}
          >
            <Users className="h-3 w-3" />
            <span>TEAMs</span>
          </button>

          <span
            aria-hidden="true"
            className="mx-1 h-4 w-px shrink-0 bg-slate-200/90 dark:bg-slate-700/80"
          />

          {/* 3 · BUILD MANUALLY (+ AI SUB-COMPONENTS) */}
          <span className="hidden shrink-0 pr-0.5 font-mono text-[9px] font-bold tracking-wider text-sky-700/80 uppercase 2xl:inline dark:text-sky-400/80">
            3·Build
          </span>
          <button
            type="button"
            role="tab"
            aria-selected={studioActive}
            onClick={() => onSelectPrimary('studio')}
            title="Studio 5D — Build apps manually and add sub-components with AI"
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 font-mono text-[10.5px] font-bold transition-colors ${
              studioActive
                ? 'bg-sky-600 text-white shadow-xs dark:bg-sky-500 dark:text-slate-950'
                : 'bg-sky-500/10 text-sky-900 hover:bg-sky-500/20 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25'
            }`}
          >
            <Sparkles className="h-3 w-3" />
            <span>Studio 5D</span>
          </button>

          {BUILD_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            const spec = SCOPE_PANEL_BY_ID[tab.id as keyof typeof SCOPE_PANEL_BY_ID];
            const tip = spec ? `${spec.fullTitle} — ${spec.roleHint}` : tab.label;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                title={tip}
                onClick={() => onSelectPrimary(tab.id)}
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-1 font-mono text-[10.5px] font-semibold transition-colors ${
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
        <SecondaryPanelsMenu
          activeTab={activeTab}
          onSelect={onSelectSecondary}
          onSelectVisualizer={(tab) => onSelectPrimary(tab)}
        />
      </div>

      {rightSlot && <div className="flex shrink-0 flex-wrap items-center gap-1">{rightSlot}</div>}
    </div>
  );
}
