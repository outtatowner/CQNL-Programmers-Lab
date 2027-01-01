import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Film,
  Pause,
  Play,
  Presentation,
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
  onClose: () => void;
  onTogglePlay: () => void;
  onScrub: (elapsedMs: number) => void;
  onTogglePresentMode: () => void;
  onCaptureBeat: () => void;
  onAutoGenerate: () => void;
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
  onClose,
  onTogglePlay,
  onScrub,
  onTogglePresentMode,
  onCaptureBeat,
  onAutoGenerate,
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

  const sample = sampleStoryAtElapsed(story, elapsedMs);
  const totalMs = Math.max(1000, getStoryTotalDurationMs(story));
  const activeBeat = sample.activeBeat;

  // Present mode: minimal floating caption bar at top-center over the full 3D canvas
  if (presentMode && activeBeat) {
    return (
      <div className="pointer-events-none absolute inset-x-3 bottom-12 z-40 flex flex-col items-center gap-2">
        <div className="pointer-events-auto w-full max-w-2xl rounded-xl border border-sky-500/40 bg-slate-950/88 px-4 py-3 text-slate-100 shadow-2xl backdrop-blur-md">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-sky-400">
                <span>
                  Beat {sample.beatIndex + 1}/{story.beats.length}
                </span>
                <span>·</span>
                <span>t={activeBeat.epochT}</span>
                {activeBeat.injectPulse && (
                  <>
                    <span>·</span>
                    <span className="text-emerald-400">pulse:{activeBeat.injectPulse.value}</span>
                  </>
                )}
              </div>
              <h3 className="truncate text-sm font-bold text-white">{activeBeat.title}</h3>
              {activeBeat.caption && (
                <p className="mt-1 text-xs leading-relaxed text-slate-300">{activeBeat.caption}</p>
              )}
              {activeBeat.codePeek?.snippet && (
                <pre className="mt-2 max-h-20 overflow-x-auto rounded border border-slate-700/80 bg-slate-900/90 px-2 py-1 font-mono text-[10px] text-emerald-300">
                  {activeBeat.codePeek.snippet}
                </pre>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                aria-label="Previous story beat"
                onClick={() => onJumpToBeat(Math.max(0, sample.beatIndex - 1))}
                className="rounded border border-slate-700 p-1 text-slate-200 hover:bg-slate-800"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label={playing ? 'Pause story' : 'Play story'}
                onClick={onTogglePlay}
                className="rounded bg-sky-600 p-1 text-white hover:bg-sky-500"
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                aria-label="Next story beat"
                onClick={() => onJumpToBeat(Math.min(story.beats.length - 1, sample.beatIndex + 1))}
                className="rounded border border-slate-700 p-1 text-slate-200 hover:bg-slate-800"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Exit present mode"
                onClick={onTogglePresentMode}
                className="ml-1 rounded border border-slate-700 px-2 py-1 font-mono text-[10px] font-semibold text-slate-200 hover:bg-slate-800"
              >
                Exit
              </button>
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={totalMs}
            step={50}
            value={Math.min(totalMs, elapsedMs)}
            onChange={(e) => onScrub(Number(e.target.value))}
            className="mt-2 h-1.5 w-full cursor-pointer accent-sky-400"
            aria-label="Story timeline scrubber"
          />
        </div>
      </div>
    );
  }

  if (!open) return null;

  return (
    <aside
      aria-label="Studio 5D Visual Story"
      className="absolute right-2 top-2 z-30 flex max-h-[calc(100%-3.5rem)] w-80 max-w-[92vw] flex-col overflow-hidden rounded-xl border border-slate-300/90 bg-white/95 shadow-xl backdrop-blur-md dark:border-slate-700/90 dark:bg-[#0D1320]/95"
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
            title="Enter distraction-free Present Mode"
            className="inline-flex items-center gap-1 rounded border border-slate-200 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-700 hover:border-sky-500 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
          >
            <Presentation className="h-3 w-3" />
            Present
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Visual Story panel"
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
          className="inline-flex items-center gap-1 rounded bg-sky-600 px-2 py-1 font-mono text-[10px] font-semibold text-white hover:bg-sky-700"
        >
          <Camera className="h-3 w-3" />
          Capture Beat
        </button>
        <button
          type="button"
          onClick={onAutoGenerate}
          className="inline-flex items-center gap-1 rounded border border-amber-500/50 bg-amber-500/10 px-2 py-1 font-mono text-[10px] font-semibold text-amber-800 hover:bg-amber-500/20 dark:text-amber-300"
        >
          <Sparkles className="h-3 w-3" />
          Auto-Generate
        </button>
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
            onClick={() => onJumpToBeat(Math.max(0, sample.beatIndex - 1))}
            className="rounded border border-slate-200 p-1 text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={story.beats.length === 0}
            aria-label={playing ? 'Pause story playback' : 'Play story playback'}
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
            No beats yet. Orbit the 3D scene and click <strong>Capture Beat</strong>, or click{' '}
            <strong>Auto-Generate</strong>.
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
                      className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-[10px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                    <textarea
                      rows={2}
                      value={b.caption}
                      onChange={(e) => onUpdateBeat(b.id, { caption: e.target.value })}
                      className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-[10px] text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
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
                  <div className="mt-1 flex items-end justify-between gap-2">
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
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
