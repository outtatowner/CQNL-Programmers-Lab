import type { ReactNode } from 'react';
import {
  BookOpen,
  BookOpenCheck,
  Code2,
  Cpu,
  FileCode2,
  GitBranch,
  Globe2,
  HardDrive,
  LayoutGrid,
  LayoutTemplate,
  Monitor,
  ShieldCheck,
  Sparkles,
  Usb,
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

export type PrimaryWorkflowGroupId = 'learn' | 'ai' | 'build';

export function resolveWorkflowGroup(activeTab: string): PrimaryWorkflowGroupId {
  if (activeTab === 'book' || activeTab === 'examples' || activeTab === 'components') {
    return 'learn';
  }
  if (activeTab === 'teams' || activeTab === 'epoc' || activeTab === 'idea' || activeTab === 'sketch') {
    return 'ai';
  }
  return 'build';
}

export interface HeaderWorkflowNavProps {
  activeTab: string;
  onSelectGroup: (group: PrimaryWorkflowGroupId) => void;
  specScore?: number | null;
  isContractSealed?: boolean;
}

/**
 * Primary 1 / 2 / 3 workflow navigation promoted directly into the static top header:
 *   1 · Learn  (Textbook, Examples, Components)
 *   2 · AI     (Spec/Contract, TEAMs, EPOC, Ollama)
 *   3 · Build  (Studio 5D + contextual stage panels)
 */
export function HeaderWorkflowNav({
  activeTab,
  onSelectGroup,
  specScore,
  isContractSealed = false,
}: HeaderWorkflowNavProps) {
  const group = resolveWorkflowGroup(activeTab);

  const items: ReadonlyArray<{
    id: PrimaryWorkflowGroupId;
    step: string;
    label: string;
    hint: string;
    badge?: string;
    activeClass: string;
    idleClass: string;
  }> = [
    {
      id: 'learn',
      step: '1',
      label: 'Learn',
      hint: 'Textbook, Examples & Components reference',
      activeClass: 'bg-emerald-600 text-white shadow-xs dark:bg-emerald-500 dark:text-slate-950',
      idleClass: 'text-emerald-800 hover:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/20',
    },
    {
      id: 'ai',
      step: '2',
      label: 'AI',
      hint: 'Spec/Contract, TEAMs, EPOC planet & Ollama models',
      badge: isContractSealed
        ? 'Sealed'
        : typeof specScore === 'number'
          ? `${specScore}%`
          : undefined,
      activeClass: 'bg-violet-600 text-white shadow-xs dark:bg-violet-500 dark:text-slate-950',
      idleClass: 'text-violet-800 hover:bg-violet-500/15 dark:text-violet-300 dark:hover:bg-violet-500/20',
    },
    {
      id: 'build',
      step: '3',
      label: 'Build',
      hint: 'Studio 5D & stage-gated engineering lenses',
      activeClass: 'bg-sky-600 text-white shadow-xs dark:bg-sky-500 dark:text-slate-950',
      idleClass: 'text-sky-900 hover:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/20',
    },
  ];

  return (
    <nav
      aria-label="Primary workflow navigation"
      className="flex shrink-0 items-center gap-0.5 rounded-md border border-slate-200/80 bg-slate-100/80 p-0.5 dark:border-slate-700/80 dark:bg-[#0B0F17]/85"
    >
      {items.map((item) => {
        const active = group === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-current={active ? 'page' : undefined}
            onClick={() => onSelectGroup(item.id)}
            title={item.hint}
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-0.5 font-mono text-[10.5px] font-bold transition-colors ${
              active ? item.activeClass : item.idleClass
            }`}
          >
            <span className="opacity-75">{item.step}</span>
            <span aria-hidden="true" className="opacity-45">
              ·
            </span>
            <span>{item.label}</span>
            {item.badge && (
              <span
                className={`hidden rounded px-1 py-0.2 text-[8.5px] font-bold tabular-nums sm:inline ${
                  active
                    ? 'bg-white/25 text-current'
                    : isContractSealed
                      ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-200'
                      : 'bg-violet-500/15 text-violet-800 dark:text-violet-200'
                }`}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

interface StudioScopeNavBarProps {
  activeTab: string;
  onSelectPrimary: (tab: PrimaryStudioTabId) => void;
  onSelectSecondary: (tab: SecondaryIdeTabId) => void;
  onOpenTextbook?: () => void;
  onOpenExamples?: () => void;
  onOpenSpec?: () => void;
  onOpenOllama?: () => void;
  onOpenFbPreview?: () => void;
  onOpenFlash?: () => void;
  onOpenWorkbench?: () => void;
  onOpenLab?: () => void;
  onOpenFb0?: () => void;
  specScore?: number | null;
  isContractSealed?: boolean;
  /** True once the project contains UI widgets (unlocks /dev/fb* preview button). */
  hasUi?: boolean;
  /** True once the project has UI, handlers, or Lisp logic (unlocks Flash button). */
  hasBuildReady?: boolean;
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
 * Contextual sub-bar scoped directly to the active header workflow (1 · Learn, 2 · AI, 3 · Build).
 * Later-stage sub-panel buttons (/dev/fb*, Flash) stay hidden until the project hits those stages;
 * `More` always keeps every secondary tool 1 click away.
 */
export function StudioScopeNavBar({
  activeTab,
  onSelectPrimary,
  onSelectSecondary,
  onOpenTextbook,
  onOpenExamples,
  onOpenSpec,
  onOpenOllama,
  onOpenFbPreview,
  onOpenFlash,
  onOpenWorkbench,
  onOpenLab,
  onOpenFb0,
  specScore,
  isContractSealed = false,
  hasUi = false,
  hasBuildReady = false,
  rightSlot,
}: StudioScopeNavBarProps) {
  const group = resolveWorkflowGroup(activeTab);
  const studioActive = activeTab === 'studio';
  const textbookActive = activeTab === 'book';
  const examplesActive = activeTab === 'examples';
  const componentsActive = activeTab === 'components';
  const teamsActive = activeTab === 'teams';
  const epocActive = activeTab === 'epoc';

  return (
    <div className="relative z-40 flex shrink-0 flex-wrap items-center justify-between gap-1 border-b border-slate-200/80 bg-white/80 px-2.5 py-1 backdrop-blur-md xl:flex-nowrap dark:border-slate-800/80 dark:bg-[#0D121C]/80">
      <div className="flex min-w-0 items-center gap-1">
        <div
          role="tablist"
          aria-label="Workflow sub-panels"
          className="flex min-w-0 items-center gap-0.5 overflow-x-auto"
        >
          {/* GROUP 1 · LEARN */}
          {group === 'learn' && (
            <>
              {onOpenTextbook && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={textbookActive}
                  onClick={onOpenTextbook}
                  title="CQNL Era Textbook — Learn how to program with Studio 5D"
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
              {onOpenExamples && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={examplesActive}
                  onClick={onOpenExamples}
                  title="Browse interactive CQNL & ESP32 examples"
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 font-mono text-[10.5px] font-semibold transition-colors ${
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
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 font-mono text-[10.5px] font-semibold transition-colors ${
                  componentsActive
                    ? 'bg-emerald-600 text-white shadow-xs dark:bg-emerald-500 dark:text-slate-950'
                    : 'text-emerald-800 hover:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/20'
                }`}
              >
                <BookOpenCheck className="h-3 w-3" />
                <span>Components</span>
              </button>
              {(onOpenWorkbench || onOpenLab || onOpenFb0) && (
                <>
                  <span
                    aria-hidden="true"
                    className="mx-1 h-4 w-px shrink-0 bg-slate-200/90 dark:bg-slate-700/80"
                  />
                  {onOpenWorkbench && (
                    <button
                      type="button"
                      onClick={onOpenWorkbench}
                      className="shrink-0 whitespace-nowrap rounded px-1.5 py-1 font-mono text-[10.5px] font-medium text-slate-600 hover:bg-slate-200/60 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      Workbench
                    </button>
                  )}
                  {onOpenLab && (
                    <button
                      type="button"
                      onClick={onOpenLab}
                      className="shrink-0 whitespace-nowrap rounded px-1.5 py-1 font-mono text-[10.5px] font-medium text-slate-600 hover:bg-slate-200/60 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      Lab
                    </button>
                  )}
                  {onOpenFb0 && (
                    <button
                      type="button"
                      onClick={onOpenFb0}
                      className="shrink-0 whitespace-nowrap rounded px-1.5 py-1 font-mono text-[10.5px] font-medium text-slate-600 hover:bg-slate-200/60 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                    >
                      fb0
                    </button>
                  )}
                </>
              )}
            </>
          )}

          {/* GROUP 2 · AI */}
          {group === 'ai' && (
            <>
              <button
                type="button"
                role="tab"
                aria-selected={teamsActive}
                onClick={() => onSelectPrimary('teams')}
                title="TEAMs — configure ebbe_specialists rosters, capability attachments & quorum policy"
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 font-mono text-[10.5px] font-semibold transition-colors ${
                  teamsActive
                    ? 'bg-violet-600 text-white shadow-xs dark:bg-violet-500 dark:text-slate-950'
                    : 'text-violet-800 hover:bg-violet-500/15 dark:text-violet-300 dark:hover:bg-violet-500/20'
                }`}
              >
                <Users className="h-3 w-3" />
                <span>TEAMs</span>
              </button>
              {onOpenSpec && (
                <button
                  type="button"
                  onClick={onOpenSpec}
                  aria-label={isContractSealed ? 'Open sealed software contract' : 'Open specification document'}
                  title={
                    isContractSealed
                      ? 'Software Contract — sealed by Human-AI quorum'
                      : 'Open Working Spec — awaiting Human-AI quorum seal'
                  }
                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border px-2 py-1 font-mono text-[10.5px] font-semibold tabular-nums transition-colors ${
                    isContractSealed
                      ? 'border-emerald-400 bg-emerald-100/90 text-emerald-900 hover:bg-emerald-200/80 dark:border-emerald-400/60 dark:bg-emerald-500/20 dark:text-emerald-100'
                      : 'border-violet-300 bg-violet-50/90 text-violet-800 hover:bg-violet-100 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-200'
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
                aria-selected={epocActive}
                onClick={() => onSelectPrimary('epoc')}
                title="EPOC — ebbe_planet 44:16:4 bus & concurrent specialist slots"
                className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-2 py-1 font-mono text-[10.5px] font-semibold transition-colors ${
                  epocActive
                    ? 'bg-violet-600 text-white shadow-xs dark:bg-violet-500 dark:text-slate-950'
                    : 'text-violet-800 hover:bg-violet-500/15 dark:text-violet-300 dark:hover:bg-violet-500/20'
                }`}
              >
                <Globe2 className="h-3 w-3" />
                <span>EPOC</span>
              </button>
              {onOpenOllama && (
                <button
                  type="button"
                  onClick={onOpenOllama}
                  title="Configure local Ollama LLM endpoint & models"
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-violet-300/80 bg-white px-2 py-1 font-mono text-[10.5px] font-semibold text-violet-800 hover:bg-violet-50 dark:border-violet-500/40 dark:bg-[#0B0F17] dark:text-violet-200 dark:hover:bg-violet-500/20"
                >
                  <Cpu className="h-3 w-3" />
                  <span>Ollama</span>
                </button>
              )}
            </>
          )}

          {/* GROUP 3 · BUILD */}
          {group === 'build' && (
            <>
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

              {/* Stage-gated contextual buttons: appear only once project hits UI / Build stage */}
              {(hasUi && onOpenFbPreview) || (hasBuildReady && onOpenFlash) ? (
                <span
                  aria-hidden="true"
                  className="mx-1 h-4 w-px shrink-0 bg-slate-200/90 dark:bg-slate-700/80"
                />
              ) : null}
              {hasUi && onOpenFbPreview && (
                <button
                  type="button"
                  onClick={onOpenFbPreview}
                  title="Preview /dev/fb* hardware framebuffer (unlocked because project has UI widgets)"
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-sky-300 bg-sky-50/90 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25"
                >
                  <Monitor className="h-3 w-3" />
                  <span>/dev/fb*</span>
                </button>
              )}
              {hasBuildReady && onOpenFlash && (
                <button
                  type="button"
                  onClick={onOpenFlash}
                  title="Open USB Flash & Firmware Package (unlocked because project has runnable artifacts)"
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border border-emerald-300/80 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25"
                >
                  <Usb className="h-3 w-3" />
                  <span>Flash</span>
                </button>
              )}
            </>
          )}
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
