import { useMemo, useState } from 'react';
import {
  Cpu,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Play,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import {
  FREENOVE_MEDIA_ASSETS,
  FREENOVE_PARTS,
  FREENOVE_PROJECTS,
  buildFreenoveProjectBundle,
  getFreenovePartById,
  type FreenovePartCategory,
  type FreenoveProjectCategory,
} from '../engine/freenove_kit';
import type { Esp32DisplayProfile } from '../engine/esp32s3';
import { getNativeBindingForPart } from '../engine/cqnl_native';
import { CodeHighlight } from './CodeHighlight';

interface FreenoveKitPanelProps {
  profile: Esp32DisplayProfile;
  activeProjectId: string | null;
  onLoadProject: (projectId: string, targetTab: 'wysiwyg' | 'trace') => void;
  onAddHardwarePart?: (partId: string) => void;
}

const PROJECT_CATEGORIES: ReadonlyArray<{ id: 'all' | FreenoveProjectCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'sensors', label: 'Sensors' },
  { id: 'displays', label: 'Displays' },
  { id: 'actuators', label: 'Actuators' },
  { id: 'audio', label: 'Audio' },
  { id: 'comms', label: 'Comms' },
];

const PART_CATEGORIES: ReadonlyArray<{ id: 'all' | FreenovePartCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'sensors', label: 'Sensors' },
  { id: 'displays', label: 'Displays' },
  { id: 'actuators', label: 'Actuators' },
  { id: 'audio', label: 'Audio' },
  { id: 'ics', label: 'ICs' },
  { id: 'board', label: 'Board' },
  { id: 'passives', label: 'Passives' },
  { id: 'accessories', label: 'Accessories' },
];

export function FreenoveKitPanel({
  profile,
  activeProjectId,
  onLoadProject,
  onAddHardwarePart,
}: FreenoveKitPanelProps) {
  const [viewMode, setViewMode] = useState<'projects' | 'parts'>('projects');
  const [showPartsSheet, setShowPartsSheet] = useState(false);
  const [overviewMissing, setOverviewMissing] = useState(false);
  const [partsSheetMissing, setPartsSheetMissing] = useState(false);
  const [projectCategory, setProjectCategory] = useState<'all' | FreenoveProjectCategory>('all');
  const [selectedProjectId, setSelectedProjectId] = useState<string>(
    activeProjectId ?? 'fnk_ch18_ultrasonic'
  );
  const [codeTab, setCodeTab] = useState<'header' | 'lisp'>('header');
  const [partCategory, setPartCategory] = useState<'all' | FreenovePartCategory>('all');
  const [partSearch, setPartSearch] = useState('');

  const filteredProjects = useMemo(() => {
    if (projectCategory === 'all') return FREENOVE_PROJECTS;
    return FREENOVE_PROJECTS.filter((p) => p.category === projectCategory);
  }, [projectCategory]);

  const activeBundle = useMemo(
    () => buildFreenoveProjectBundle(selectedProjectId, profile),
    [selectedProjectId, profile]
  );

  const filteredParts = useMemo(() => {
    const q = partSearch.trim().toLowerCase();
    return FREENOVE_PARTS.filter((part) => {
      if (partCategory !== 'all' && part.category !== partCategory) return false;
      if (!q) return true;
      return (
        part.name.toLowerCase().includes(q) ||
        part.interface.toLowerCase().includes(q) ||
        part.description.toLowerCase().includes(q)
      );
    });
  }, [partCategory, partSearch]);

  const totalUnitCount = useMemo(
    () => FREENOVE_PARTS.reduce((sum, p) => sum + p.qty, 0),
    []
  );

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* Kit Overview Banner */}
      <section className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="grid min-w-0 gap-4 p-4 md:grid-cols-[minmax(0,1fr)_220px] md:items-center">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex items-center gap-2">
              <Wrench className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Freenove ESP32-S3 Starter Kit (FNK0082 / FNK0083)
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              Explore {FREENOVE_PARTS.length} kit components ({totalUnitCount} total pieces) and{' '}
              {FREENOVE_PROJECTS.length} progressive projects wired to safe ESP32-S3 GPIOs (USB
              19/20, Flash 26–32, and Octal PSRAM 33–37 avoided). Load any project directly into the
              Qt&lt;T&gt; Designer, live simulator, and PlatformIO Flash ZIP.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <div className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-[#0B0F17]">
                <button
                  type="button"
                  onClick={() => setViewMode('projects')}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                    viewMode === 'projects'
                      ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>Projects ({FREENOVE_PROJECTS.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('parts')}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                    viewMode === 'parts'
                      ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <Cpu className="h-3.5 w-3.5" />
                  <span>Sensors &amp; Parts ({FREENOVE_PARTS.length})</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowPartsSheet((v) => !v)}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {showPartsSheet ? <X className="h-3.5 w-3.5" /> : <ImageIcon className="h-3.5 w-3.5" />}
                <span>{showPartsSheet ? 'Hide Parts Sheet' : 'Parts Sheet'}</span>
              </button>

              <a
                href={FREENOVE_MEDIA_ASSETS.docsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 whitespace-nowrap px-2 py-1.5 text-xs font-medium text-sky-700 hover:underline dark:text-sky-400"
              >
                <span>FNK0082 Docs</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          <div className="overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#0B0F17]">
            {overviewMissing ? (
              <div className="flex aspect-square max-h-[180px] w-full flex-col items-center justify-center gap-1.5 p-3 text-center text-xs text-slate-500 dark:text-slate-400">
                <Cpu className="h-7 w-7 text-sky-500" />
                <span className="font-mono text-[11px] font-semibold">FNK0082 / FNK0083</span>
                <span className="text-[10px]">Kit overview photo unavailable offline</span>
              </div>
            ) : (
              <img
                src={FREENOVE_MEDIA_ASSETS.overview}
                alt="Freenove ESP32-S3 Starter Kit overview showing WROOM CAM board, LCD1602, ultrasonic sensor, joystick, servo, motor, buzzers, and breadboard"
                className="aspect-square max-h-[180px] w-full object-contain bg-white p-1"
                onError={() => setOverviewMissing(true)}
              />
            )}
          </div>
        </div>

        {showPartsSheet && (
          <div className="border-t border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#0B0F17]">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Itemized Parts Sheet (FNK0083.PT01)
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                Exact kit quantities included
              </span>
            </div>
            <div className="overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-700 dark:bg-[#0B0F17]">
              {partsSheetMissing ? (
                <div className="flex flex-col items-center justify-center gap-1.5 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  <ImageIcon className="h-6 w-6 text-slate-400" />
                  <span>Parts checklist image unavailable — browse the interactive Parts Inventory tab below.</span>
                </div>
              ) : (
                <img
                  src={FREENOVE_MEDIA_ASSETS.partsSheet}
                  alt="Freenove ESP32-S3 kit itemized parts checklist with exact quantities"
                  className="mx-auto max-h-[540px] w-full object-contain bg-white p-2"
                  onError={() => setPartsSheetMissing(true)}
                />
              )}
            </div>
          </div>
        )}
      </section>

      {/* PROJECTS VIEW */}
      {viewMode === 'projects' && (
        <div className="grid min-w-0 gap-3 lg:grid-cols-[310px_minmax(0,1fr)]">
          {/* Left Rail: Filter + 12 Projects List */}
          <aside className="flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="flex flex-wrap gap-1 border-b border-slate-200 pb-2 dark:border-slate-800">
              {PROJECT_CATEGORIES.map((cat) => {
                const active = projectCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setProjectCategory(cat.id)}
                    className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            <div className="flex max-h-[640px] flex-col gap-1 overflow-y-auto pr-0.5">
              {filteredProjects.map((proj) => {
                const selected = proj.id === activeBundle.project.id;
                const isLoaded = proj.id === activeProjectId;
                return (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => setSelectedProjectId(proj.id)}
                    className={`flex flex-col gap-0.5 rounded-md border px-2.5 py-2 text-left transition-colors ${
                      selected
                        ? 'border-sky-500 bg-sky-50 dark:border-sky-400 dark:bg-sky-500/15'
                        : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-sky-700 dark:text-sky-400">
                        {proj.chapter}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                        {isLoaded ? 'ACTIVE · ' : ''}
                        {proj.wiring.length} pins
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {proj.title}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {proj.difficulty} · {proj.category}
                    </span>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right Pane: Project Detail, Wiring Table & Code Preview */}
          <section className="flex min-w-0 flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="flex flex-col gap-3 border-b border-slate-200 pb-3 xl:flex-row xl:items-start xl:justify-between dark:border-slate-800">
              <div className="flex min-w-0 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="font-semibold text-sky-700 dark:text-sky-400">
                    {activeBundle.project.chapter}
                  </span>
                  <span>·</span>
                  <span>{activeBundle.project.difficulty}</span>
                  <span>·</span>
                  <span>6NF: {activeBundle.datasetId}</span>
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {activeBundle.project.title}
                </h3>
                <p className="max-w-2xl text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {activeBundle.project.summary}
                </p>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onLoadProject(activeBundle.project.id, 'wysiwyg')}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-600 dark:bg-[#0B0F17] dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <LayoutTemplate className="h-3.5 w-3.5" />
                  <span>Load in Qt&lt;T&gt; Designer</span>
                </button>
                <button
                  type="button"
                  onClick={() => onLoadProject(activeBundle.project.id, 'trace')}
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Run on ESP32-S3 Display</span>
                </button>
              </div>
            </div>

            {/* Required Kit Parts */}
            <div className="flex flex-col gap-1.5">
              <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Required Kit Parts
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {activeBundle.project.partIds.map((pid) => {
                  const part = getFreenovePartById(pid);
                  if (!part) return null;
                  return (
                    <span
                      key={pid}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300"
                    >
                      {part.name} <span className="font-mono text-slate-400">×{part.qty}</span>
                    </span>
                  );
                })}
              </div>
            </div>

            {/* ESP32-S3 Safe Wiring Table */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  ESP32-S3 Safe GPIO Wiring
                </h4>
                <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                  0 reserved pin conflicts
                </span>
              </div>
              <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-700">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] font-semibold text-slate-600 dark:bg-[#0B0F17] dark:text-slate-300">
                    <tr>
                      <th className="px-3 py-2">Part / Signal</th>
                      <th className="px-3 py-2">GPIO</th>
                      <th className="px-3 py-2">Mode</th>
                      <th className="px-3 py-2">Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {activeBundle.project.wiring.map((row) => (
                      <tr key={`${row.part}-${row.pin}`} className="text-slate-700 dark:text-slate-300">
                        <td className="px-3 py-1.5 font-medium text-slate-900 dark:text-slate-100">
                          {row.part}
                        </td>
                        <td className="px-3 py-1.5 font-mono text-sky-700 tabular-nums dark:text-sky-400">
                          GPIO {row.pin}
                        </td>
                        <td className="px-3 py-1.5 font-mono text-[11px]">{row.mode}</td>
                        <td className="px-3 py-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {row.note}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Header / Lisp Preview */}
            <div className="flex min-w-0 flex-col overflow-hidden rounded-md border border-slate-200 dark:border-slate-700">
              <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-1.5 dark:border-slate-700 dark:bg-[#0B0F17]">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setCodeTab('header')}
                    className={`rounded px-2 py-1 font-mono text-[11px] font-medium ${
                      codeTab === 'header'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    src/freenove_kit.h
                  </button>
                  <button
                    type="button"
                    onClick={() => setCodeTab('lisp')}
                    className={`rounded px-2 py-1 font-mono text-[11px] font-medium ${
                      codeTab === 'lisp'
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    logic/app.lisp
                  </button>
                </div>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {activeBundle.widgets.length} Qt&lt;T&gt; · {activeBundle.handlers.length} handlers
                </span>
              </div>
              <CodeHighlight
                code={codeTab === 'header' ? activeBundle.headerCpp : activeBundle.lispCode}
                lang={codeTab === 'header' ? 'cpp' : 'lisp'}
                className="max-h-[260px] p-3"
              />
            </div>
          </section>
        </div>
      )}

      {/* SENSORS & PARTS VIEW */}
      {viewMode === 'parts' && (
        <section className="flex min-w-0 flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
            <div className="flex flex-wrap gap-1">
              {PART_CATEGORIES.map((cat) => {
                const active = partCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setPartCategory(cat.id)}
                    className={`rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            <label className="relative flex min-w-[210px] items-center">
              <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="search"
                value={partSearch}
                onChange={(e) => setPartSearch(e.target.value)}
                placeholder="Search sensors, pins, ICs..."
                aria-label="Search Freenove kit parts"
                className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
              />
            </label>
          </div>

          <div className="grid min-w-0 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredParts.map((part) => {
              const primaryProjId = part.relatedProjectIds[0];
              return (
                <article
                  key={part.id}
                  className="flex min-w-0 flex-col justify-between gap-2 rounded-md border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0B0F17]"
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {part.name}
                      </h3>
                      <span className="shrink-0 font-mono text-[11px] font-semibold text-sky-700 tabular-nums dark:text-sky-400">
                        ×{part.qty}
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {part.interface} · {part.voltage}
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                      {part.description}
                    </p>
                    {part.safePins.length > 0 && (
                      <div className="font-mono text-[10px] text-emerald-700 dark:text-emerald-400">
                        Safe GPIO: {part.safePins.slice(0, 8).join(', ')}
                        {part.safePins.length > 8 ? '…' : ''}
                      </div>
                    )}
                    <code className="mt-0.5 block truncate rounded bg-slate-900 px-2 py-1 font-mono text-[10px] text-sky-300">
                      {part.lispExample}
                    </code>
                  </div>

                  {(() => {
                    const binding = getNativeBindingForPart(part.id);
                    if (!primaryProjId && !(binding && onAddHardwarePart)) return null;
                    return (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {binding && onAddHardwarePart && (
                          <button
                            type="button"
                            onClick={() => onAddHardwarePart(part.id)}
                            title={`Bind ${part.name} as ${binding.qtClass} on WYSIWYG canvas`}
                            className="inline-flex items-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
                          >
                            <LayoutTemplate className="h-3 w-3" />
                            <span>Bind Qt&lt;T&gt;</span>
                          </button>
                        )}
                        {primaryProjId && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedProjectId(primaryProjId);
                              setViewMode('projects');
                            }}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <Layers className="h-3 w-3" />
                            <span>Open Project</span>
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

