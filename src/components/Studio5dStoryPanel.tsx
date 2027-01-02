import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookmarkCheck,
  BookmarkPlus,
  Camera,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Cpu,
  Download,
  Film,
  Pause,
  Play,
  Presentation,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  exportStoryJson,
  exportStoryMarkdown,
  getStoryTotalDurationMs,
  sampleStoryAtElapsed,
  type StoryEasing,
  type Studio5dStory,
  type Studio5dStoryBeat,
} from '../engine/studio5d_story';

export interface Studio5dStoryPanelProps {
  open: boolean;
  story: Studio5dStory;
  elapsedMs: number;
  playing: boolean;
  presentMode: boolean;
  storedUmlStories?: Studio5dStory[];
  onClose: () => void;
  onTogglePlay: () => void;
  onScrub: (elapsedMs: number) => void;
  onTogglePresentMode: () => void;
  onOpenEditorFromPresent?: () => void;
  onCaptureBeat: () => void;
  onAutoGenerate: () => void;
  onSaveToUml?: (story: Studio5dStory) => void;
  onLoadStory?: (story: Studio5dStory, autoPresent?: boolean) => void;
  onUpdateBeat: (beatId: string, patch: Partial<Omit<Studio5dStoryBeat, 'id'>>) => void;
  onDeleteBeat: (beatId: string) => void;
  onDuplicateBeat: (beatId: string) => void;
  onReorderBeat: (beatId: string, direction: 'up' | 'down') => void;
  onJumpToBeat: (beatIndex: number) => void;
  onImportJson: (raw: string) => boolean;
}

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function Studio5dStoryPanel({
  open,
  story,
  elapsedMs,
  playing,
  presentMode,
  storedUmlStories = [],
  onClose,
  onTogglePlay,
  onScrub,
  onTogglePresentMode,
  onOpenEditorFromPresent,
  onCaptureBeat,
  onAutoGenerate,
  onSaveToUml,
  onLoadStory,
  onUpdateBeat,
  onDeleteBeat,
  onDuplicateBeat,
  onReorderBeat,
  onJumpToBeat,
  onImportJson,
}: Studio5dStoryPanelProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [importErr, setImportErr] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [justSavedToUml, setJustSavedToUml] = useState(false);

  const isStoredInUml = storedUmlStories.some((s) => s.id === story.id);

  useEffect(() => {
    if (!justSavedToUml) return;
    const t = window.setTimeout(() => setJustSavedToUml(false), 2200);
    return () => window.clearTimeout(t);
  }, [justSavedToUml]);

  const handleSaveUml = () => {
    if (!onSaveToUml || story.beats.length === 0) return;
    onSaveToUml(story);
    setJustSavedToUml(true);
  };

  const sample = sampleStoryAtElapsed(story, elapsedMs);
  const totalMs = Math.max(1000, getStoryTotalDurationMs(story));
  const activeBeat = sample.activeBeat;

  // Present mode: on-canvas bottom comment bubble anchored cleanly over the 3D stage (no backdrop-blur over WebGL)
  if (presentMode && activeBeat) {
    return (
      <div
        role="region"
        aria-label="Story commentary bubble"
        className="pointer-events-none absolute inset-x-3 bottom-3 z-40 flex flex-col items-center"
      >
        <div className="pointer-events-auto w-full max-w-3xl rounded-xl border border-fuchsia-500/45 bg-slate-950/94 px-4 py-3 text-slate-100 shadow-2xl">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] font-semibold tracking-wide text-fuchsia-300">
                <span className="uppercase">
                  Step {sample.beatIndex + 1}/{story.beats.length}
                </span>
                <span className="text-slate-600">·</span>
                <span>t={activeBeat.epochT}</span>
                {story.scopeLabel && (
                  <>
                    <span className="text-slate-600">·</span>
                    <span className="truncate text-sky-300">{story.scopeLabel}</span>
                  </>
                )}
                {activeBeat.injectPulse && (
                  <>
                    <span className="text-slate-600">·</span>
                    <span className="text-emerald-400">pulse:{activeBeat.injectPulse.value}</span>
                  </>
                )}
                {isStoredInUml && (
                  <>
                    <span className="text-slate-600">·</span>
                    <span className="text-emerald-300">Stored in UML</span>
                  </>
                )}
              </div>

              <h3 className="mt-0.5 truncate text-sm font-bold text-white">{activeBeat.title}</h3>

              {activeBeat.caption && (
                <p className="mt-1 text-xs leading-relaxed text-slate-200">{activeBeat.caption}</p>
              )}

              {(activeBeat.sensorNote || activeBeat.timingNote) && (
                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-800/90 pt-1.5 font-mono text-[10px]">
                  {activeBeat.sensorNote && (
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      <Cpu className="h-3 w-3 shrink-0" />
                      <span>{activeBeat.sensorNote}</span>
                    </span>
                  )}
                  {activeBeat.timingNote && (
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <Clock className="h-3 w-3 shrink-0" />
                      <span>{activeBeat.timingNote}</span>
                    </span>
                  )}
                </div>
              )}

              {activeBeat.codePeek?.snippet && (
                <pre className="mt-1.5 max-h-16 overflow-x-auto rounded border border-slate-800 bg-slate-900/95 px-2 py-1 font-mono text-[10px] text-emerald-300">
                  {activeBeat.codePeek.snippet}
                </pre>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
              <button
                type="button"
                aria-label="Previous story beat"
                title="Previous step"
                onClick={() => onJumpToBeat(Math.max(0, sample.beatIndex - 1))}
                className="rounded border border-slate-700 p-1 text-slate-200 hover:bg-slate-800"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label={playing ? 'Pause story' : 'Play story'}
                title={playing ? 'Pause walkthrough' : 'Play walkthrough'}
                onClick={onTogglePlay}
                className="rounded bg-fuchsia-600 p-1 text-white hover:bg-fuchsia-500"
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                aria-label="Next story beat"
                title="Next step"
                onClick={() => onJumpToBeat(Math.min(story.beats.length - 1, sample.beatIndex + 1))}
                className="rounded border border-slate-700 p-1 text-slate-200 hover:bg-slate-800"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>

              {onSaveToUml && (
                <button
                  type="button"
                  onClick={handleSaveUml}
                  title="Store this walked story directly on the UML model for sensor & timing reference"
                  className={`ml-1 inline-flex items-center gap-1 rounded border px-2 py-1 font-mono text-[10px] font-semibold transition-colors ${
                    justSavedToUml || isStoredInUml
                      ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                      : 'border-sky-500/60 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30'
                  }`}
                >
                  {justSavedToUml || isStoredInUml ? (
                    <BookmarkCheck className="h-3 w-3" />
                  ) : (
                    <BookmarkPlus className="h-3 w-3" />
                  )}
                  <span>{justSavedToUml ? 'Saved to UML' : isStoredInUml ? 'Update UML' : 'Save to UML'}</span>
                </button>
              )}

              {onOpenEditorFromPresent && (
                <button
                  type="button"
                  onClick={onOpenEditorFromPresent}
                  title="Open Visual Story editor drawer"
                  className="rounded border border-slate-700 p-1 text-slate-300 hover:bg-slate-800 hover:text-white"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                </button>
              )}

              <button
                type="button"
                aria-label="Exit present mode"
                title="Exit Present Mode"
                onClick={onTogglePresentMode}
                className="rounded border border-slate-700 px-2 py-1 font-mono text-[10px] font-semibold text-slate-200 hover:bg-slate-800"
              >
                Exit
              </button>
            </div>
          </div>

          {/* Step pills + scrubber */}
          <div className="mt-2 flex items-center gap-2">
            <div className="flex items-center gap-1">
              {story.beats.map((b, i) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onJumpToBeat(i)}
                  title={`Step ${i + 1}: ${b.title}`}
                  className={`h-1.5 rounded-full transition-all ${
                    i === sample.beatIndex
                      ? 'w-5 bg-fuchsia-400'
                      : i < sample.beatIndex
                        ? 'w-2 bg-sky-500/80 hover:bg-sky-400'
                        : 'w-2 bg-slate-700 hover:bg-slate-500'
                  }`}
                  aria-label={`Jump to step ${i + 1}: ${b.title}`}
                />
              ))}
            </div>
            <input
              type="range"
              min={0}
              max={totalMs}
              step={50}
              value={Math.min(totalMs, elapsedMs)}
              onChange={(e) => onScrub(Number(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer accent-fuchsia-400"
              aria-label="Story timeline scrubber"
            />
            <span className="shrink-0 font-mono text-[9.5px] text-slate-400">
              {(elapsedMs / 1000).toFixed(1)}s / {(totalMs / 1000).toFixed(1)}s
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (!open) return null;

  return (
    <aside
      aria-label="Studio 5D Visual Story"
      className="absolute right-2 top-2 z-30 flex max-h-[calc(100%-3.5rem)] w-80 max-w-[92vw] flex-col overflow-hidden rounded-xl border border-slate-300/90 bg-white/96 shadow-xl dark:border-slate-700/90 dark:bg-[#0D1320]/96"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800">
        <div className="flex min-w-0 items-center gap-1.5">
          <Film className="h-3.5 w-3.5 shrink-0 text-amber-500" />
          <span className="truncate font-mono text-[11px] font-bold uppercase tracking-wide text-slate-900 dark:text-slate-100">
            Visual Story
          </span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {story.beats.length}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={story.beats.length === 0}
            onClick={onTogglePresentMode}
            title="Enter Present Mode with on-canvas bottom comment bubble"
            className="inline-flex items-center gap-1 rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-700 hover:border-sky-500 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
          >
            <Presentation className="h-3 w-3" />
            Present
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Visual Story panel"
            title="Close Visual Story drawer"
            className="rounded p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Authoring Actions */}
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 bg-slate-50/80 px-2.5 py-1.5 dark:border-slate-800 dark:bg-[#0A0F1A]">
        <button
          type="button"
          onClick={onCaptureBeat}
          title="Capture current 3D camera, epoch, and selected block/tube as a new story step"
          className="inline-flex items-center gap-1 rounded bg-sky-600 px-2 py-1 font-mono text-[10px] font-semibold text-white hover:bg-sky-700"
        >
          <Camera className="h-3 w-3" />
          Capture
        </button>
        <button
          type="button"
          onClick={onAutoGenerate}
          title="Auto-generate a deterministic walkthrough of the current epoch"
          className="inline-flex items-center gap-1 rounded border border-amber-500/50 bg-amber-500/10 px-2 py-1 font-mono text-[10px] font-semibold text-amber-800 hover:bg-amber-500/20 dark:text-amber-300"
        >
          <Sparkles className="h-3 w-3" />
          Auto
        </button>
        {onSaveToUml && (
          <button
            type="button"
            disabled={story.beats.length === 0}
            onClick={handleSaveUml}
            title="Store this walked story alongside the UML model (saved in .cqnl bundles)"
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-mono text-[10px] font-semibold disabled:opacity-40 ${
              justSavedToUml || isStoredInUml
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                : 'border-fuchsia-500/50 bg-fuchsia-500/10 text-fuchsia-800 hover:bg-fuchsia-500/20 dark:text-fuchsia-300'
            }`}
          >
            {justSavedToUml || isStoredInUml ? (
              <BookmarkCheck className="h-3 w-3" />
            ) : (
              <BookmarkPlus className="h-3 w-3" />
            )}
            <span>{justSavedToUml ? 'Saved' : 'Save UML'}</span>
          </button>
        )}
        <div className="ml-auto flex items-center gap-0.5">
          <button
            type="button"
            title="Export JSON"
            onClick={() => downloadText(`${story.id}.story.json`, exportStoryJson(story), 'application/json')}
            className="rounded border border-slate-200 p-1 text-slate-600 hover:border-sky-500 dark:border-slate-700 dark:text-slate-300"
          >
            <Download className="h-3 w-3" />
          </button>
          <button
            type="button"
            title="Export Markdown storyboard"
            onClick={() => downloadText(`${story.id}.md`, exportStoryMarkdown(story), 'text/markdown')}
            className="rounded border border-slate-200 px-1 py-0.5 font-mono text-[9px] font-bold text-slate-600 hover:border-sky-500 dark:border-slate-700 dark:text-slate-300"
          >
            MD
          </button>
          <button
            type="button"
            title="Import Story JSON"
            onClick={() => fileRef.current?.click()}
            className="rounded border border-slate-200 p-1 text-slate-600 hover:border-sky-500 dark:border-slate-700 dark:text-slate-300"
          >
            <Upload className="h-3 w-3" />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              f.text().then((txt) => {
                const ok = onImportJson(txt);
                setImportErr(ok ? null : 'Invalid story JSON.');
              });
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {/* Stored in UML quick-loader */}
      {storedUmlStories.length > 0 && onLoadStory && (
        <div className="border-b border-slate-200 bg-fuchsia-50/40 px-2.5 py-1.5 dark:border-slate-800 dark:bg-fuchsia-950/15">
          <div className="mb-1 flex items-center justify-between font-mono text-[9.5px] font-bold uppercase tracking-wider text-fuchsia-700 dark:text-fuchsia-300">
            <span>Stored in UML ({storedUmlStories.length})</span>
            <span className="font-normal text-slate-400">click to present</span>
          </div>
          <div className="flex max-h-20 flex-col gap-1 overflow-y-auto">
            {storedUmlStories.map((us) => (
              <button
                key={us.id}
                type="button"
                onClick={() => onLoadStory(us, true)}
                title={`Load & present "${us.title}" (${us.beats.length} steps)`}
                className={`flex items-center justify-between gap-1.5 rounded border px-1.5 py-0.5 text-left font-mono text-[10px] transition-colors ${
                  us.id === story.id
                    ? 'border-fuchsia-500/60 bg-fuchsia-500/15 text-fuchsia-900 dark:text-fuchsia-200'
                    : 'border-slate-200 bg-white/90 text-slate-700 hover:border-fuchsia-400 dark:border-slate-700 dark:bg-[#0B101C] dark:text-slate-300'
                }`}
              >
                <span className="truncate font-semibold">{us.title}</span>
                <span className="shrink-0 text-[9px] text-slate-400">{us.beats.length}st</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {importErr && (
        <div className="border-b border-rose-300 bg-rose-50 px-3 py-1 font-mono text-[10px] text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
          {importErr}
        </div>
      )}

      {/* Playback Controls */}
      <div className="border-b border-slate-200 px-3 py-2 dark:border-slate-800">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={story.beats.length === 0}
            aria-label="Previous beat"
            title="Previous step"
            onClick={() => onJumpToBeat(Math.max(0, sample.beatIndex - 1))}
            className="rounded border border-slate-200 p-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={story.beats.length === 0}
            aria-label={playing ? 'Pause story playback' : 'Play story playback'}
            title={playing ? 'Pause playback' : 'Play story'}
            onClick={onTogglePlay}
            className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 font-mono text-[10px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-40"
          >
            {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {playing ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            disabled={story.beats.length === 0}
            aria-label="Next beat"
            title="Next step"
            onClick={() => onJumpToBeat(Math.min(story.beats.length - 1, sample.beatIndex + 1))}
            className="rounded border border-slate-200 p-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <span className="ml-auto font-mono text-[10px] text-slate-500 dark:text-slate-400">
            {(elapsedMs / 1000).toFixed(1)}s / {(getStoryTotalDurationMs(story) / 1000).toFixed(1)}s
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={totalMs}
          step={50}
          disabled={story.beats.length === 0}
          value={Math.min(totalMs, elapsedMs)}
          onChange={(e) => onScrub(Number(e.target.value))}
          className="mt-2 h-1.5 w-full cursor-pointer accent-amber-500 disabled:opacity-40"
          aria-label="Scrub visual story timeline"
        />
      </div>

      {/* Beat Timeline List */}
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2.5">
        {story.beats.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 p-3 text-center font-mono text-[10.5px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
            No beats yet. Use the <strong>Explain</strong> AI button, orbit &amp; click <strong>Capture</strong>, or click{' '}
            <strong>Auto</strong>.
          </div>
        ) : (
          story.beats.map((b, idx) => {
            const isActive = idx === sample.beatIndex;
            const isEditing = editingId === b.id;
            return (
              <div
                key={b.id}
                className={`rounded-lg border p-2 transition-colors ${
                  isActive
                    ? 'border-amber-500/80 bg-amber-50/70 dark:bg-amber-950/25'
                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0B101C]'
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => onJumpToBeat(idx)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-1.5 font-mono text-[9.5px] font-semibold text-slate-500 dark:text-slate-400">
                      <span className="text-amber-600 dark:text-amber-400">#{idx + 1}</span>
                      <span>t={b.epochT}</span>
                      <span>{(b.durationMs / 1000).toFixed(1)}s</span>
                      <span>{b.easing}</span>
                    </div>
                    <div className="truncate text-[11px] font-bold text-slate-900 dark:text-slate-100">
                      {b.title}
                    </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => onReorderBeat(b.id, 'up')}
                      title="Move up"
                      className="rounded p-0.5 text-slate-400 hover:text-slate-800 disabled:opacity-30 dark:hover:text-white"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === story.beats.length - 1}
                      onClick={() => onReorderBeat(b.id, 'down')}
                      title="Move down"
                      className="rounded p-0.5 text-slate-400 hover:text-slate-800 disabled:opacity-30 dark:hover:text-white"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDuplicateBeat(b.id)}
                      title="Duplicate beat"
                      className="rounded p-0.5 text-slate-400 hover:text-sky-600"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteBeat(b.id)}
                      title="Delete beat"
                      className="rounded p-0.5 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {isEditing ? (
                  <div className="mt-2 space-y-1.5 border-t border-slate-200 pt-1.5 dark:border-slate-700/80">
                    <input
                      type="text"
                      value={b.title}
                      onChange={(e) => onUpdateBeat(b.id, { title: e.target.value })}
                      placeholder="Step title"
                      className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-[10px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <textarea
                      rows={2}
                      value={b.caption}
                      onChange={(e) => onUpdateBeat(b.id, { caption: e.target.value })}
                      placeholder="On-canvas step commentary"
                      className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-[10px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={b.sensorNote ?? ''}
                      onChange={(e) => onUpdateBeat(b.id, { sensorNote: e.target.value || undefined })}
                      placeholder="Sensor / hardware note (optional)"
                      className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-[10px] text-emerald-800 dark:border-slate-700 dark:bg-slate-900 dark:text-emerald-300"
                    />
                    <input
                      type="text"
                      value={b.timingNote ?? ''}
                      onChange={(e) => onUpdateBeat(b.id, { timingNote: e.target.value || undefined })}
                      placeholder="Timing / cycle note (optional)"
                      className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-[10px] text-amber-800 dark:border-slate-700 dark:bg-slate-900 dark:text-amber-300"
                    />
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={500}
                        max={20000}
                        step={250}
                        value={b.durationMs}
                        onChange={(e) =>
                          onUpdateBeat(b.id, { durationMs: Math.max(500, Number(e.target.value) || 3000) })
                        }
                        className="w-20 rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-900"
                      />
                      <select
                        value={b.easing}
                        onChange={(e) => onUpdateBeat(b.id, { easing: e.target.value as StoryEasing })}
                        className="flex-1 rounded border border-slate-300 bg-white px-1 py-0.5 font-mono text-[10px] dark:border-slate-700 dark:bg-slate-900"
                      >
                        <option value="smoothstep">smoothstep</option>
                        <option value="easeInOutCubic">easeInOutCubic</option>
                        <option value="linear">linear</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-white dark:bg-slate-200 dark:text-slate-900"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-1 space-y-1">
                    <div className="flex items-end justify-between gap-2">
                      <p className="line-clamp-2 text-[10px] text-slate-600 dark:text-slate-400">
                        {b.caption || 'No caption.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => setEditingId(b.id)}
                        className="shrink-0 font-mono text-[9.5px] font-semibold text-sky-600 hover:underline dark:text-sky-400"
                      >
                        Edit
                      </button>
                    </div>
                    {(b.sensorNote || b.timingNote) && (
                      <div className="flex flex-col gap-0.5 font-mono text-[9px]">
                        {b.sensorNote && (
                          <span className="truncate text-emerald-700 dark:text-emerald-400">HW: {b.sensorNote}</span>
                        )}
                        {b.timingNote && (
                          <span className="truncate text-amber-700 dark:text-amber-400">T: {b.timingNote}</span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
