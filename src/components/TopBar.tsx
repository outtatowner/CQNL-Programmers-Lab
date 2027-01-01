import { Play, Square } from 'lucide-react';

export type ActiveTab =
  | 'landing'
  | 'workbench'
  | 'book'
  | 'lab'
  | 'esp32ide'
  | 'fb0'
  | 'memory'
  | 'instructions'
  | 'examples';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  isRunning: boolean;
  onPrimaryAction: () => void;
  hasErrors: boolean;
}

const NAV_GROUPS: Array<{
  id: string;
  items: Array<{ id: ActiveTab; label: string; mobileLabel: string }>;
}> = [
  {
    id: 'learn',
    items: [
      { id: 'book', label: 'Textbook', mobileLabel: 'Text' },
      { id: 'examples', label: 'Examples', mobileLabel: 'Ex' },
      { id: 'lab', label: 'Lab', mobileLabel: 'Lab' },
    ],
  },
  {
    id: 'build',
    items: [
      { id: 'esp32ide', label: 'Studio 5D', mobileLabel: '5D' },
      { id: 'workbench', label: 'Workbench', mobileLabel: 'Bench' },
      { id: 'fb0', label: 'fb0 & HWA', mobileLabel: 'fb0' },
      { id: 'memory', label: 'Memory', mobileLabel: 'Mem' },
      { id: 'instructions', label: 'ISA', mobileLabel: 'ISA' },
    ],
  },
];

const NAV_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export function TopBar({ activeTab, onSelectTab, isRunning, onPrimaryAction, hasErrors }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-[#0E131D]/95">
      <div className={`mx-auto flex h-10 items-center justify-between gap-3 px-2.5 sm:gap-4 sm:px-3.5 ${activeTab === 'esp32ide' ? 'w-full max-w-none' : 'max-w-[1600px]'}`}>
        {/* Zone 1: Single-element brand wordmark (returns to self&&self[] landing) */}
        <button
          type="button"
          onClick={() => onSelectTab('landing')}
          className="whitespace-nowrap shrink-0 font-mono text-xs sm:text-sm font-semibold tracking-tight text-slate-900 transition-colors hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-sm dark:text-slate-100 dark:hover:text-blue-400"
        >
          (. asm (.lisp ()))
        </button>

        {/* Zone 2: Clean single-line navigation grouped by Learn | Build */}
        <nav aria-label="Primary" className="hidden items-center gap-3 md:flex lg:gap-4">
          {NAV_GROUPS.map((group, gIdx) => (
            <div key={group.id} className="flex items-center gap-3 lg:gap-4">
              {gIdx > 0 && (
                <span aria-hidden="true" className="h-3.5 w-px bg-slate-200 dark:bg-slate-700/80" />
              )}
              {group.items.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectTab(item.id)}
                    className={`relative whitespace-nowrap shrink-0 py-1 text-[12.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-sm ${
                      active
                        ? 'text-slate-900 dark:text-slate-50'
                        : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {item.label}
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 -bottom-[7px] h-[2px] bg-blue-600 dark:bg-blue-400"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={onPrimaryAction}
            disabled={hasErrors && !isRunning}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md px-3 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0E131D] ${
              isRunning
                ? 'bg-red-600 text-white hover:bg-red-700'
                : 'bg-blue-600 text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50'
            }`}
          >
            {isRunning ? <Square className="h-3 w-3 fill-current" /> : <Play className="h-3 w-3 fill-current" />}
            <span>{isRunning ? 'Stop' : 'Run'}</span>
          </button>
        </div>
      </div>

      {/* Compact mobile nav bar */}
      <nav
        aria-label="Mobile navigation"
        className="flex items-center justify-between gap-0.5 overflow-x-auto border-t border-slate-100 px-2 py-1 md:hidden dark:border-slate-800/80"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`whitespace-nowrap shrink-0 rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                active
                  ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-800/50'
              }`}
            >
              {item.mobileLabel}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
