import { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  CopyPlus,
  LayoutGrid,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { getEsp32Profile, type Esp32BoardConfig } from '../engine/esp32s3';
import { nextUniqueWidgetId } from '../engine/qt_fb1';
import {
  QT_ELEMENT_CATALOG,
  clampWidgetToScreen,
  defaultWysiwygWidgets,
  generateWysiwygCode,
  getCatalogItem,
  type QtAccentColor,
  type QtCanvasWidget,
  type QtElementClass,
} from '../engine/qt_wysiwyg';
import { CodeHighlight, type CodeLang } from './CodeHighlight';

interface QtWysiwygEditorProps {
  config: Esp32BoardConfig;
  widgets: QtCanvasWidget[];
  appName: string;
  liveDisplayValue: string;
  hasUnappliedChanges?: boolean;
  onChangeWidgets: (next: QtCanvasWidget[]) => void;
  onChangeAppName: (next: string) => void;
  onApplyToIde: (lispCode: string, asmCode: string, cppLayout: string) => void;
}

const ACCENT_STYLES: Record<QtAccentColor, { btn: string; bar: string; border: string }> = {
  sky: { btn: 'bg-sky-600 text-white', bar: 'bg-sky-500', border: 'border-sky-400' },
  emerald: { btn: 'bg-emerald-600 text-white', bar: 'bg-emerald-500', border: 'border-emerald-400' },
  violet: { btn: 'bg-violet-600 text-white', bar: 'bg-violet-500', border: 'border-violet-400' },
  amber: { btn: 'bg-amber-500 text-slate-950', bar: 'bg-amber-400', border: 'border-amber-400' },
  rose: { btn: 'bg-rose-600 text-white', bar: 'bg-rose-500', border: 'border-rose-400' },
  slate: { btn: 'bg-slate-800 text-slate-100', bar: 'bg-slate-400', border: 'border-slate-500' },
};

const CODE_TABS: Array<{ id: 'lisp' | 'asm' | 'cpp' | 'html'; label: string; lang: CodeLang }> = [
  { id: 'lisp', label: 'Lisp (HWA)', lang: 'lisp' },
  { id: 'asm', label: 'Compiled ASM', lang: 'asm' },
  { id: 'cpp', label: 'C++ /dev/fb1', lang: 'cpp' },
  { id: 'html', label: 'HTTP HTML', lang: 'html' },
];

type DragState =
  | {
      mode: 'move';
      id: string;
      startClientX: number;
      startClientY: number;
      origX: number;
      origY: number;
      moved: boolean;
    }
  | {
      mode: 'resize';
      id: string;
      startClientX: number;
      startClientY: number;
      origW: number;
      origH: number;
    };

export function QtWysiwygEditor({
  config,
  widgets,
  appName,
  liveDisplayValue,
  hasUnappliedChanges = false,
  onChangeWidgets,
  onChangeAppName,
  onApplyToIde,
}: QtWysiwygEditorProps) {
  const meta = getEsp32Profile(config.profile);
  const screenW = meta.hasScreen ? meta.width : 240;
  const screenH = meta.hasScreen ? meta.height : 240;
  const scale = config.profile === 'ssd1306_128' ? 2.5 : config.profile === 'ili9341_320' ? 1.15 : 1.3;

  const [selectedId, setSelectedId] = useState<string | null>(widgets[0]?.id ?? null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [snapGrid, setSnapGrid] = useState(true);
  const [codeTab, setCodeTab] = useState<'lisp' | 'asm' | 'cpp' | 'html'>('lisp');
  const [copied, setCopied] = useState(false);

  const dragRef = useRef<DragState | null>(null);

  const generated = useMemo(
    () => generateWysiwygCode(widgets, appName, config.profile),
    [widgets, appName, config.profile]
  );

  const selected = widgets.find((w) => w.id === selectedId) ?? null;

  const handleAddElement = (qtClass: QtElementClass) => {
    const item = getCatalogItem(qtClass);
    const id = nextUniqueWidgetId(widgets, qtClass);
    const raw: QtCanvasWidget = {
      id,
      qtClass,
      label: item.defaultLabel,
      x: 12 + (widgets.length % 4) * 10,
      y: 12 + (widgets.length % 5) * 12,
      w: Math.min(screenW - 8, config.profile === 'ssd1306_128' ? Math.round(item.defaultW * 0.65) : item.defaultW),
      h: Math.min(screenH - 8, config.profile === 'ssd1306_128' ? Math.max(14, Math.round(item.defaultH * 0.65)) : item.defaultH),
      action: item.defaultAction,
      value: item.defaultValue,
      color: item.defaultColor,
    };
    const next = clampWidgetToScreen(raw, screenW, screenH);
    onChangeWidgets([...widgets, next]);
    setSelectedId(next.id);
    setEditingId(null);
  };

  const handleUpdateSelected = (patch: Partial<QtCanvasWidget>) => {
    if (!selected) return;
    let nextId = selected.id;
    if (patch.id !== undefined) {
      const cleaned = patch.id.replace(/[^A-Za-z0-9_]/g, '_');
      if (!cleaned) return;
      const conflict = widgets.some((w) => w.id !== selected.id && w.id === cleaned);
      if (conflict) return;
      nextId = cleaned;
    }
    onChangeWidgets(
      widgets.map((w) =>
        w.id === selected.id
          ? clampWidgetToScreen({ ...w, ...patch, id: nextId }, screenW, screenH)
          : w
      )
    );
    if (nextId !== selected.id) {
      setSelectedId(nextId);
    }
  };

  const handleDuplicateSelected = () => {
    if (!selected) return;
    const id = nextUniqueWidgetId(widgets, selected.qtClass);
    const copy = clampWidgetToScreen(
      {
        ...selected,
        id,
        x: selected.x + 8,
        y: selected.y + 8,
      },
      screenW,
      screenH
    );
    onChangeWidgets([...widgets, copy]);
    setSelectedId(copy.id);
  };

  const handleDeleteSelected = () => {
    if (!selected) return;
    const remaining = widgets.filter((w) => w.id !== selected.id);
    onChangeWidgets(remaining);
    setSelectedId(remaining[0]?.id ?? null);
    setEditingId(null);
  };

  const handlePreset = (preset: 'calculator' | 'sensor' | 'blank') => {
    const next = defaultWysiwygWidgets(config.profile, preset);
    onChangeWidgets(next);
    setSelectedId(next[0]?.id ?? null);
    setEditingId(null);
    if (preset === 'calculator') onChangeAppName('CQNL Calculator');
    else if (preset === 'sensor') onChangeAppName('Sensor HUD');
    else onChangeAppName('Custom () App');
  };

  const handleWidgetPointerDown = (e: React.PointerEvent, w: QtCanvasWidget) => {
    if (editingId === w.id) return; // allow clicking inside inline editor input
    e.stopPropagation();
    setSelectedId(w.id);
    dragRef.current = {
      mode: 'move',
      id: w.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: w.x,
      origY: w.y,
      moved: false,
    };
  };

  const handleResizePointerDown = (e: React.PointerEvent, w: QtCanvasWidget) => {
    e.stopPropagation();
    e.preventDefault();
    setSelectedId(w.id);
    dragRef.current = {
      mode: 'resize',
      id: w.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origW: w.w,
      origH: w.h,
    };
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Capture may be unavailable in synthetic pointer tests
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dxPx = e.clientX - drag.startClientX;
    const dyPx = e.clientY - drag.startClientY;
    const step = snapGrid ? 4 : 1;

    if (drag.mode === 'move') {
      if (!drag.moved && Math.hypot(dxPx, dyPx) < 4) return;
      drag.moved = true;
      const nx = Math.round((drag.origX + dxPx / scale) / step) * step;
      const ny = Math.round((drag.origY + dyPx / scale) / step) * step;
      onChangeWidgets(
        widgets.map((w) =>
          w.id === drag.id ? clampWidgetToScreen({ ...w, x: nx, y: ny }, screenW, screenH) : w
        )
      );
    } else {
      const nw = Math.max(24, Math.round((drag.origW + dxPx / scale) / step) * step);
      const nh = Math.max(14, Math.round((drag.origH + dyPx / scale) / step) * step);
      onChangeWidgets(
        widgets.map((w) =>
          w.id === drag.id ? clampWidgetToScreen({ ...w, w: nw, h: nh }, screenW, screenH) : w
        )
      );
    }
  };

  const handleCanvasPointerUp = () => {
    dragRef.current = null;
  };

  const handleInlineEditCommit = (w: QtCanvasWidget, rawText: string) => {
    if (w.qtClass === 'QLabel' || w.qtClass === 'QLCDNumber' || w.qtClass === 'QLineEdit') {
      handleUpdateSelected({ value: rawText });
    } else {
      handleUpdateSelected({ label: rawText });
    }
  };

  const activeCodeText = generated[codeTab];
  const activeCodeLang = CODE_TABS.find((t) => t.id === codeTab)?.lang ?? 'lisp';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeCodeText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard blocked in restricted frames
    }
  };

  const inlineEditValue = (w: QtCanvasWidget) =>
    w.qtClass === 'QLabel' || w.qtClass === 'QLCDNumber' || w.qtClass === 'QLineEdit'
      ? w.value
      : w.label;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* Top Designer Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <span className="font-medium">App</span>
            <input
              type="text"
              value={appName}
              onChange={(e) => onChangeAppName(e.target.value)}
              className="w-36 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            />
          </label>

          <div className="flex items-center gap-1">
            {(['calculator', 'sensor', 'blank'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => handlePreset(p)}
                className="rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {p === 'sensor' ? 'Sensor HUD' : p === 'blank' ? '() Blank' : 'Calculator'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSnapGrid((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-xs transition-colors ${
              snapGrid
                ? 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300'
                : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>Snap 4px</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {hasUnappliedChanges && (
            <span className="font-mono text-[11px] text-amber-600 dark:text-amber-400">
              Unsaved edits
            </span>
          )}
          <button
            type="button"
            onClick={() => onApplyToIde(generated.lisp, generated.asm, generated.cpp)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <span>Apply to IDE &amp; Flash ZIP</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 3-Column WYSIWYG Workspace */}
      <div className="grid min-w-0 gap-3 xl:grid-cols-[220px_minmax(0,1fr)_270px]">
        {/* Palette: 7 Typed Qt<T> Elements */}
        <aside className="flex min-w-0 flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              Qt&lt;T&gt; Elements
            </span>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {QT_ELEMENT_CATALOG.length}
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            {QT_ELEMENT_CATALOG.map((item) => (
              <button
                key={item.qtClass}
                type="button"
                onClick={() => handleAddElement(item.qtClass)}
                className="flex items-start justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2 text-left transition-colors hover:border-sky-400 hover:bg-sky-50 dark:border-slate-700/80 dark:bg-[#0B0F17] dark:hover:border-sky-500/50 dark:hover:bg-sky-500/10"
              >
                <div className="min-w-0">
                  <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {item.shortLabel}
                  </div>
                  <div className="mt-0.5 text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                    {item.description}
                  </div>
                </div>
                <Plus className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
              </button>
            ))}
          </div>
        </aside>

        {/* Center Interactive Physical Screen Canvas (/dev/fb1) */}
        <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2 dark:border-slate-800">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              {meta.hasScreen
                ? `${meta.short} /dev/fb1 (${screenW}×${screenH})`
                : 'Headless Virtual /dev/fb1 (240×240)'}
            </span>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              Click to select · Double-click to edit · Drag corner to resize
            </span>
          </div>

          <div
            className="flex min-h-[370px] flex-1 items-center justify-center overflow-x-auto bg-slate-100/80 p-4 dark:bg-[#080C12]"
            onClick={() => {
              setSelectedId(null);
              setEditingId(null);
            }}
          >
            <div className="rounded-xl border-2 border-slate-700 bg-slate-950 p-2.5 shadow-md">
              <div
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={handleCanvasPointerUp}
                onPointerLeave={handleCanvasPointerUp}
                style={{
                  width: Math.round(screenW * scale),
                  height: Math.round(screenH * scale),
                  backgroundImage: snapGrid
                    ? 'linear-gradient(to right, rgba(56,189,248,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.08) 1px, transparent 1px)'
                    : undefined,
                  backgroundSize: snapGrid ? `${Math.round(16 * scale)}px ${Math.round(16 * scale)}px` : undefined,
                }}
                className={`relative overflow-hidden rounded ${
                  config.profile === 'ssd1306_128' ? 'bg-[#031117]' : 'bg-[#060E1A]'
                }`}
              >
                {widgets.length === 0 ? (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center"
                  >
                    <div className="font-mono text-xs font-semibold text-sky-300">
                      Blank () Canvas
                    </div>
                    <p className="text-[11px] leading-snug text-slate-400">
                      Click any Qt&lt;T&gt; element on the left or start with a control below.
                    </p>
                    <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                      {(['QLabel', 'QLCDNumber', 'QPushButton'] as const).map((cls) => (
                        <button
                          key={cls}
                          type="button"
                          onClick={() => handleAddElement(cls)}
                          className="rounded border border-sky-500/40 bg-sky-500/15 px-2 py-1 font-mono text-[10px] font-medium text-sky-200 hover:bg-sky-500/25"
                        >
                          + {cls}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  widgets.map((w) => {
                    const isSel = w.id === selectedId;
                    const isEditing = w.id === editingId;
                    const accent = ACCENT_STYLES[w.color];
                    const valPct = Math.max(0, Math.min(100, Number.parseInt(w.value, 10) || 40));

                    return (
                      <div
                        key={w.id}
                        role="button"
                        tabIndex={0}
                        aria-label={`Edit ${w.qtClass} ${w.label}`}
                        onPointerDown={(e) => handleWidgetPointerDown(e, w)}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedId(w.id);
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setSelectedId(w.id);
                          setEditingId(w.id);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !isEditing) {
                            setEditingId(w.id);
                          }
                        }}
                        style={{
                          left: w.x * scale,
                          top: w.y * scale,
                          width: w.w * scale,
                          height: w.h * scale,
                        }}
                        className={`absolute flex select-none items-center rounded-xs border transition-shadow ${
                          isEditing ? 'z-30 cursor-text' : 'cursor-grab active:cursor-grabbing'
                        } ${
                          isSel
                            ? 'z-20 border-sky-300 ring-2 ring-sky-400/70'
                            : 'z-10 border-white/15 hover:border-sky-300/60'
                        }`}
                      >
                        <div className="flex h-full w-full items-center overflow-hidden">
                          {isEditing ? (
                            <input
                              type="text"
                              autoFocus
                              value={inlineEditValue(w)}
                              onChange={(e) => handleInlineEditCommit(w, e.target.value)}
                              onBlur={() => setEditingId(null)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === 'Escape') {
                                  setEditingId(null);
                                }
                              }}
                              onClick={(e) => e.stopPropagation()}
                              className="h-full w-full bg-slate-950 px-1.5 text-center font-mono text-xs font-semibold text-sky-200 focus:outline-none"
                            />
                          ) : (
                            <>
                              {w.qtClass === 'QLabel' && (
                                <span className="truncate px-1 font-mono text-[11px] font-medium text-sky-200">
                                  {w.value || w.label}
                                </span>
                              )}

                              {w.qtClass === 'QLineEdit' && (
                                <div className="flex h-full w-full items-center justify-end bg-slate-900 px-2 font-mono text-xs font-semibold text-white">
                                  {w.value || liveDisplayValue}
                                </div>
                              )}

                              {w.qtClass === 'QLCDNumber' && (
                                <div className="flex h-full w-full items-center justify-end bg-[#040911] px-2 font-mono text-lg font-bold text-emerald-300 tabular-nums">
                                  {w.value || liveDisplayValue}
                                </div>
                              )}

                              {w.qtClass === 'QPushButton' && (
                                <div
                                  className={`flex h-full w-full items-center justify-center font-mono text-xs font-semibold ${accent.btn}`}
                                >
                                  <span className="truncate px-1">{w.label}</span>
                                </div>
                              )}

                              {w.qtClass === 'QSlider' && (
                                <div className="flex h-full w-full items-center gap-1.5 bg-slate-900/90 px-2">
                                  <span className="shrink-0 font-mono text-[10px] text-slate-300">
                                    {w.label}
                                  </span>
                                  <div className="relative h-1.5 flex-1 rounded-full bg-slate-700">
                                    <div
                                      className={`absolute inset-y-0 left-0 rounded-full ${accent.bar}`}
                                      style={{ width: `${valPct}%` }}
                                    />
                                  </div>
                                </div>
                              )}

                              {w.qtClass === 'QCheckBox' && (
                                <div className="flex h-full w-full items-center gap-1.5 bg-slate-900/80 px-2 font-mono text-[10px] text-slate-200">
                                  <span className="inline-flex h-3 w-3 shrink-0 items-center justify-center rounded-xs bg-emerald-500 text-[9px] font-bold text-slate-950">
                                    ✓
                                  </span>
                                  <span className="truncate">{w.label}</span>
                                </div>
                              )}

                              {w.qtClass === 'QProgressBar' && (
                                <div className="relative flex h-full w-full items-center bg-slate-900 p-0.5">
                                  <div
                                    className={`h-full rounded-xs ${accent.bar}`}
                                    style={{ width: `${valPct}%` }}
                                  />
                                  <span className="absolute inset-0 flex items-center justify-center font-mono text-[9px] font-bold text-white drop-shadow">
                                    {w.label} {valPct}%
                                  </span>
                                </div>
                              )}
                            </>
                          )}
                        </div>

                        {/* Corner Resize Handle */}
                        {isSel && !isEditing && (
                          <div
                            onPointerDown={(e) => handleResizePointerDown(e, w)}
                            title="Drag to resize"
                            className="absolute -right-1 -bottom-1 z-30 h-2.5 w-2.5 cursor-nwse-resize rounded-xs border border-slate-950 bg-sky-300"
                          />
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Quick Widget Selector Strip */}
          {widgets.length > 0 && (
            <div className="flex items-center gap-1 overflow-x-auto border-t border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-[#0B0F17]">
              {widgets.map((w) => {
                const active = w.id === selectedId;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(w.id);
                      setEditingId(null);
                    }}
                    className={`shrink-0 whitespace-nowrap rounded border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                      active
                        ? 'border-sky-500 bg-sky-600 font-semibold text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {w.qtClass === 'QPushButton' ? w.label || w.id : w.id}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Property Inspector */}
        <aside className="flex min-w-0 flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              Inspector
            </span>
            {selected && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleDuplicateSelected}
                  aria-label="Duplicate selected widget"
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <CopyPlus className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  aria-label="Delete selected widget"
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3 w-3" />
                  <span>Delete</span>
                </button>
              </div>
            )}
          </div>

          {selected ? (
            <div className="flex flex-col gap-2.5 text-xs">
              <div className="font-mono text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                {selected.qtClass} · #{selected.id}
              </div>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Widget ID</span>
                <input
                  type="text"
                  value={selected.id}
                  onChange={(e) => handleUpdateSelected({ id: e.target.value })}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {selected.qtClass === 'QPushButton' ? 'Button Text (Label)' : 'Label'}
                </span>
                <input
                  type="text"
                  value={selected.label}
                  onChange={(e) => handleUpdateSelected({ label: e.target.value })}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Value / Text</span>
                <input
                  type="text"
                  value={selected.value}
                  onChange={(e) => handleUpdateSelected({ value: e.target.value })}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Lisp Action</span>
                <input
                  type="text"
                  value={selected.action}
                  onChange={(e) => handleUpdateSelected({ action: e.target.value })}
                  placeholder="(+ 12 30)"
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                {(['x', 'y', 'w', 'h'] as const).map((k) => (
                  <label key={k} className="flex items-center justify-between gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 dark:border-slate-700 dark:bg-[#0B0F17]">
                    <span className="font-mono text-[11px] uppercase text-slate-500">{k}</span>
                    <input
                      type="number"
                      value={selected[k]}
                      onChange={(e) => handleUpdateSelected({ [k]: Number(e.target.value) || 0 })}
                      className="w-12 bg-transparent text-right font-mono text-xs text-slate-900 tabular-nums focus:outline-none dark:text-slate-100"
                    />
                  </label>
                ))}
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Accent</span>
                <div className="flex flex-wrap gap-1.5">
                  {(['sky', 'emerald', 'violet', 'amber', 'rose', 'slate'] as const).map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => handleUpdateSelected({ color: col })}
                      aria-label={`Set color ${col}`}
                      className={`h-5 w-5 rounded-full border-2 ${ACCENT_STYLES[col].bar} ${
                        selected.color === col ? 'border-slate-900 dark:border-white' : 'border-transparent'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
              <p>Click any element on the canvas or in the strip below to edit its text, ID, size, color, or Lisp action.</p>
              <button
                type="button"
                onClick={() => handlePreset('calculator')}
                className="inline-flex items-center gap-1 rounded border border-slate-200 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Restore Calculator</span>
              </button>
            </div>
          )}
        </aside>
      </div>

      {/* Syntax-Highlighted Pre-Generated Code Strip */}
      <section className="min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1">
            {CODE_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setCodeTab(t.id)}
                className={`whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  codeTab === t.id
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Copied' : 'Copy Code'}</span>
          </button>
        </div>

        <CodeHighlight code={activeCodeText} lang={activeCodeLang} className="max-h-[300px] p-4" />
      </section>
    </div>
  );
}
