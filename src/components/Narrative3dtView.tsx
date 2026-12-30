import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  Compass,
  Download,
  Eye,
  NotebookPen,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  buildNarrative3dtTimeline,
  evaluateNarrativeCompletion,
  exportNarrativeMarkdown,
  loadNarrativeChecks,
  loadNarrativeNotes,
  sampleNarrativeAtTime,
  saveNarrativeChecks,
  saveNarrativeNotes,
  type Narrative3dtInput,
  type NarrativeNote,
} from '../engine/narrative_3dt';
import type { GuideIdeTab } from '../engine/esp32_guide';
import { CodeHighlight } from './CodeHighlight';
import { Narrative3dtStage, type NarrativeCameraMode } from './Narrative3dtStage';

export interface Narrative3dtViewProps {
  input: Narrative3dtInput;
  theme: 'light' | 'dark';
  onOpenStage: (tab: Exclude<GuideIdeTab, 'narrative'>) => void;
  onQuickSeedTemplate: (templateId: 'thermostat' | 'calculator' | 'sensor_hud') => void;
}

function downloadMarkdown(text: string, filename: string): void {
  const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const PHASE_LABEL: Record<string, string> = {
  origin: 'Origin ()',
  unfold: 'Unfolding',
  live: 'Live System',
  seal: 'Return to ()',
};

export function Narrative3dtView({
  input,
  theme,
  onOpenStage,
  onQuickSeedTemplate,
}: Narrative3dtViewProps) {
  const [tVal, setTVal] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [cameraMode, setCameraMode] = useState<NarrativeCameraMode>('overview');
  const [detailTab, setDetailTab] = useState<'story' | 'code' | 'note'>('story');
  const [checkedIds, setCheckedIds] = useState<string[]>(() => loadNarrativeChecks());
  const [notes, setNotes] = useState<Record<string, NarrativeNote>>(() => loadNarrativeNotes());
  const [copiedSummary, setCopiedSummary] = useState(false);

  const timeline = useMemo(() => buildNarrative3dtTimeline(input), [input]);
  const sample = useMemo(() => sampleNarrativeAtTime(timeline, tVal), [timeline, tVal]);
  const activeChapter = timeline.chapters[sample.activeIndex];
  const completion = useMemo(
    () => evaluateNarrativeCompletion(timeline, checkedIds),
    [timeline, checkedIds]
  );

  // Smooth continuous playback along t = 0 -> 6
  useEffect(() => {
    if (!isPlaying) return;
    let lastTs = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setTVal((prev) => {
        const next = prev + dtSec * 0.48;
        if (next >= timeline.tMax) {
          setIsPlaying(false);
          return timeline.tMax;
        }
        return next;
      });
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, timeline.tMax]);

  const jumpToChapter = (nextT: number) => {
    setIsPlaying(false);
    setTVal(Math.max(timeline.tMin, Math.min(timeline.tMax, nextT)));
  };

  const toggleCheckpoint = (chapterId: string) => {
    setCheckedIds((prev) => {
      const next = prev.includes(chapterId)
        ? prev.filter((id) => id !== chapterId)
        : [...prev, chapterId];
      saveNarrativeChecks(next);
      return next;
    });
  };

  const updateNote = (chapterId: string, text: string) => {
    setNotes((prev) => {
      const next = {
        ...prev,
        [chapterId]: {
          chapterId,
          text,
          updatedAtIso: new Date().toISOString(),
        },
      };
      saveNarrativeNotes(next);
      return next;
    });
  };

  const handleTogglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (tVal >= timeline.tMax - 0.05) {
      setTVal(0);
    }
    setCameraMode('follow');
    setIsPlaying(true);
  };

  const handleExportMd = () => {
    const md = exportNarrativeMarkdown(timeline, checkedIds, notes);
    const slug =
      timeline.appName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'cqnl';
    downloadMarkdown(md, `${slug}_3dt_story.md`);
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(
        `${activeChapter.title}\n${activeChapter.headline}\n\n${activeChapter.humanStory}`
      );
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 1200);
    } catch {
      // Clipboard may be blocked inside iframe
    }
  };

  const isChecked = checkedIds.includes(activeChapter.id);
  const currentNote = notes[activeChapter.id]?.text ?? '';

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {/* Compact Header Strip */}
      <section className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <div className="flex items-center gap-1.5">
            <Compass className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <h1 className="font-mono text-xs font-semibold text-slate-900 sm:text-[13px] dark:text-slate-100">
              3D+t Narrative Development Interface
            </h1>
          </div>
          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {timeline.appName} · {completion.checkedCount}/{completion.totalCount} checkpoints · {timeline.targetLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {timeline.isEmptyApp && (
            <div className="flex items-center gap-1 rounded border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-[#0B0F17]">
              <Sparkles className="ml-1 h-3 w-3 text-sky-600 dark:text-sky-400" />
              <span className="px-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                Seed:
              </span>
              {(
                [
                  { id: 'thermostat', label: 'Thermostat' },
                  { id: 'sensor_hud', label: 'Sensor HUD' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onQuickSeedTemplate(t.id)}
                  className="rounded px-1.5 py-0.5 text-[10.5px] font-medium text-slate-700 hover:bg-white dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-0.5 rounded bg-slate-100 p-0.5 dark:bg-slate-800">
            {(
              [
                { id: 'overview', label: 'Full Loop' },
                { id: 'follow', label: 'Follow t' },
                { id: 'top', label: 'Top Map' },
              ] as const
            ).map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => setCameraMode(cam.id)}
                className={`rounded px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                  cameraMode === cam.id
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {cam.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportMd}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Download className="h-3 w-3" />
            <span>Story .md</span>
          </button>
        </div>
      </section>

      {/* Main Split: Interactive 3D+t Spatial Loop + Human Story Reader */}
      <div className="grid min-w-0 gap-1.5 lg:grid-cols-[minmax(0,1.45fr)_minmax(320px,0.95fr)]">
        {/* Left: Three.js 3D+t Viewport */}
        <section className="relative flex h-[360px] min-w-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-[#F4F7FB] sm:h-[430px] lg:h-[500px] dark:border-slate-800 dark:bg-[#090E18]">
          <Narrative3dtStage
            timeline={timeline}
            sample={sample}
            theme={theme}
            cameraMode={cameraMode}
            onSelectChapter={(nextT) => {
              setCameraMode('follow');
              jumpToChapter(nextT);
            }}
          />

          {/* Subtle corner HUD */}
          <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-2 rounded-md border border-slate-200/80 bg-white/85 px-2.5 py-1 backdrop-blur-sm dark:border-slate-700/80 dark:bg-[#0B0F17]/80">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: activeChapter.accentHex }}
            />
            <span className="font-mono text-[11px] font-semibold text-slate-800 tabular-nums dark:text-slate-100">
              {sample.timeLabel}
            </span>
            <span className="hidden text-[10.5px] text-slate-500 sm:inline dark:text-slate-400">
              · {PHASE_LABEL[activeChapter.phase]}
            </span>
          </div>

          <div className="pointer-events-none absolute bottom-2.5 left-2.5 hidden rounded border border-slate-200/70 bg-white/75 px-2 py-0.5 font-mono text-[10px] text-slate-600 backdrop-blur-sm sm:block dark:border-slate-700/70 dark:bg-[#0B0F17]/75 dark:text-slate-300">
            Drag to orbit · Scroll to zoom · Click any stage to jump
          </div>
        </section>

        {/* Right: Calm Human Narrative Reader */}
        <section className="flex min-w-0 flex-col rounded-md border border-slate-200 bg-white p-3.5 lg:h-[500px] dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5 dark:border-slate-800">
            <div className="min-w-0">
              <div className="flex items-center gap-2 font-mono text-[10.5px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <span style={{ color: activeChapter.accentHex }}>
                  Chapter {activeChapter.t + 1}/7 · {activeChapter.symbol}
                </span>
                <span>·</span>
                <span>{PHASE_LABEL[activeChapter.phase]}</span>
              </div>
              <h2 className="mt-1 font-display text-lg font-semibold leading-snug text-slate-900 dark:text-slate-50">
                {activeChapter.title}
              </h2>
            </div>

            <button
              type="button"
              onClick={handleCopyPrompt}
              className="shrink-0 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[10.5px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {copiedSummary ? 'Copied' : 'Copy'}
            </button>
          </div>

          {/* Live Snapshot Strip */}
          <div className="mt-2.5 grid grid-cols-3 gap-1.5">
            {activeChapter.metrics.map((m) => (
              <div
                key={m.label}
                className="rounded border border-slate-100 bg-slate-50/80 px-2 py-1.5 dark:border-slate-800 dark:bg-[#0B0F17]"
              >
                <div className="font-mono text-[9.5px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  {m.label}
                </div>
                <div className="truncate font-mono text-xs font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {m.value}
                </div>
              </div>
            ))}
          </div>

          {/* Reader Sub-tabs */}
          <div className="mt-3 flex items-center gap-1 rounded bg-slate-100 p-0.5 dark:bg-slate-800">
            {(
              [
                { id: 'story', label: 'Story', icon: Eye },
                { id: 'code', label: 'Peek Code', icon: Code2 },
                { id: 'note', label: currentNote.trim() ? 'Note •' : 'Your Note', icon: NotebookPen },
              ] as const
            ).map((sub) => {
              const Icon = sub.icon;
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setDetailTab(sub.id)}
                  className={`inline-flex flex-1 items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                    detailTab === sub.id
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  <span>{sub.label}</span>
                </button>
              );
            })}
          </div>

          {/* Sub-tab Content */}
          <div className="mt-3 flex min-h-0 flex-1 flex-col overflow-y-auto pr-0.5">
            {detailTab === 'story' && (
              <div className="flex flex-col gap-3">
                <p className="text-[13.5px] font-medium leading-relaxed text-slate-900 dark:text-slate-100">
                  {activeChapter.headline}
                </p>
                <p className="text-[12.5px] leading-relaxed text-slate-600 dark:text-slate-300">
                  {activeChapter.humanStory}
                </p>

                <div className="rounded-md border border-sky-200/70 bg-sky-50/70 p-2.5 dark:border-sky-500/25 dark:bg-sky-500/10">
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wide text-sky-800 dark:text-sky-300">
                    Why this moment matters
                  </div>
                  <p className="mt-1 text-[12px] leading-relaxed text-sky-950 dark:text-sky-100">
                    {activeChapter.whyItMatters}
                  </p>
                </div>

                {/* Human Checkpoint Toggle */}
                <button
                  type="button"
                  onClick={() => toggleCheckpoint(activeChapter.id)}
                  className={`flex items-start gap-2 rounded-md border p-2.5 text-left transition-colors ${
                    isChecked
                      ? 'border-emerald-500/40 bg-emerald-50 text-emerald-950 dark:bg-emerald-500/10 dark:text-emerald-100'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:border-slate-700'
                  }`}
                >
                  <CheckCircle2
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      isChecked ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] font-semibold uppercase tracking-wide">
                      {isChecked ? 'Checkpoint verified' : 'Mark checkpoint'}
                    </div>
                    <p className="mt-0.5 text-[11.5px] leading-snug">
                      {activeChapter.checkpointPrompt}
                    </p>
                  </div>
                </button>
              </div>
            )}

            {detailTab === 'code' && (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded border border-slate-200 dark:border-slate-800">
                <div className="border-b border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[10px] text-slate-500 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-400">
                  Live snapshot at t = {activeChapter.t} ({activeChapter.symbol})
                </div>
                <CodeHighlight
                  code={activeChapter.codePeek}
                  lang={activeChapter.codeLang}
                  className="min-h-[180px] flex-1 p-2.5"
                />
              </div>
            )}

            {detailTab === 'note' && (
              <div className="flex flex-1 flex-col gap-2">
                <label
                  htmlFor="narrative-author-note"
                  className="text-[11.5px] font-medium text-slate-600 dark:text-slate-300"
                >
                  Keep a human note pinned to <span className="font-mono font-semibold">t = {activeChapter.t} ({activeChapter.shortTitle})</span>. Saved locally and included in your Story .md export.
                </label>
                <textarea
                  id="narrative-author-note"
                  value={currentNote}
                  onChange={(e) => updateNote(activeChapter.id, e.target.value)}
                  placeholder="Write what changed, why you chose this layout, or what to test next..."
                  className="min-h-[170px] flex-1 resize-none rounded-md border border-slate-200 bg-slate-50 p-2.5 text-[12.5px] leading-relaxed text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
                <div className="flex items-center gap-1.5 font-mono text-[10.5px] text-emerald-700 dark:text-emerald-400">
                  <Check className="h-3 w-3" />
                  <span>Auto-saved in browser storage</span>
                </div>
              </div>
            )}
          </div>

          {/* Primary Action Footer */}
          <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
            <span className="truncate font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
              {activeChapter.populated ? 'Live data projected' : 'Waiting for input'}
            </span>
            <button
              type="button"
              onClick={() => onOpenStage(activeChapter.targetTab)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              <span>{activeChapter.targetTabLabel}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>
      </div>

      {/* Bottom Time-Axis Scrubber & 7 Chapter Stops across () */}
      <section className="flex min-w-0 flex-col gap-2 rounded-md border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleTogglePlay}
              className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              type="button"
              aria-label="Previous chapter"
              onClick={() => {
                setCameraMode('follow');
                jumpToChapter(Math.max(0, sample.activeIndex - 1));
              }}
              disabled={sample.activeIndex === 0}
              className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Next chapter"
              onClick={() => {
                setCameraMode('follow');
                jumpToChapter(Math.min(6, sample.activeIndex + 1));
              }}
              disabled={sample.activeIndex === 6}
              className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Return to () origin"
              onClick={() => {
                setCameraMode('follow');
                jumpToChapter(0);
              }}
              className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>

          <div className="flex min-w-[160px] flex-1 items-center gap-2">
            <span className="font-mono text-[10.5px] font-semibold text-sky-700 dark:text-sky-400">
              ()
            </span>
            <input
              type="range"
              aria-label="Scrub narrative time t"
              min={0}
              max={6}
              step={0.02}
              value={tVal}
              onChange={(e) => {
                setIsPlaying(false);
                setCameraMode('follow');
                setTVal(Number(e.target.value));
              }}
              className="h-1.5 flex-1 cursor-pointer appearance-none rounded-lg bg-slate-200 accent-sky-600 dark:bg-slate-700 dark:accent-sky-400"
            />
            <span className="font-mono text-[10.5px] font-semibold text-indigo-600 dark:text-indigo-400">
              ()
            </span>
          </div>

          <span className="font-mono text-[11px] font-semibold text-slate-700 tabular-nums dark:text-slate-200">
            t = {sample.t.toFixed(2)} / 6.00
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1 sm:grid-cols-4 lg:grid-cols-7">
          {timeline.chapters.map((ch) => {
            const active = sample.activeIndex === ch.t;
            const done = checkedIds.includes(ch.id);
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  setCameraMode('follow');
                  jumpToChapter(ch.t);
                }}
                className={`flex min-w-0 flex-col items-start rounded border px-2 py-1.5 text-left transition-colors ${
                  active
                    ? 'border-sky-600 bg-sky-50 text-sky-950 dark:border-sky-400 dark:bg-sky-500/15 dark:text-sky-100'
                    : 'border-slate-200 bg-slate-50/60 text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-1 font-mono text-[10px]">
                  <span className="font-semibold tabular-nums">t={ch.t}</span>
                  {done ? (
                    <CheckCircle2 className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <span
                      className="h-2 w-2 shrink-0 rounded-full opacity-75"
                      style={{ backgroundColor: ch.accentHex }}
                    />
                  )}
                </div>
                <span className="mt-0.5 w-full truncate text-[11px] font-medium">
                  {ch.shortTitle}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
