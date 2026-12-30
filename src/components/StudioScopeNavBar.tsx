import type { ReactNode } from 'react';
import {
  Activity,
  Code2,
  Compass,
  GitBranch,
  Globe2,
  Grid3X3,
  HardDrive,
  LayoutTemplate,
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
  rightSlot?: ReactNode;
}

const PRIMARY_TABS: ReadonlyArray<{
  id: PrimaryStudioTabId;
  label: string;
  icon: typeof Activity;
}> = [
  { id: 'studio', label: 'Studio 5D', icon: Sparkles },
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
 * Shared frosted-glass Studio 5D primary panel navigation bar + More dropdown
 * for secondary panels. Rendered identically in both Studio 5D and every IDE
 * panel so switching views never shifts chrome or breaks cross-wiring.
 */
export function StudioScopeNavBar({
  activeTab,
  onSelectPrimary,
  onSelectSecondary,
  rightSlot,
}: StudioScopeNavBarProps) {
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-slate-200/80 bg-white/75 px-2.5 py-1 backdrop-blur-md xl:flex-nowrap dark:border-slate-800/80 dark:bg-[#0D121C]/75">
      <div className="flex min-w-0 items-center gap-1">
        <div
          role="tablist"
          aria-label="Primary Studio 5D and Scope panels"
          className="flex min-w-0 items-center gap-0.5 overflow-x-auto"
        >
          {PRIMARY_TABS.map((tab) => {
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
                    ? tab.id === 'studio'
                      ? 'bg-sky-600 text-white shadow-xs dark:bg-sky-500 dark:text-slate-950'
                      : 'bg-sky-500/20 text-sky-900 ring-1 ring-inset ring-sky-500/40 dark:bg-sky-500/20 dark:text-sky-200 dark:ring-sky-400/50'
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
