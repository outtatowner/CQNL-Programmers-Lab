import { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  CopyPlus,
  LayoutGrid,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Workflow,
} from 'lucide-react';
import { getEsp32Profile, type Esp32BoardConfig } from '../engine/esp32s3';
import {
  getHandlersForWidget,
  getIncomingHandlersForWidget,
  resolveHandlerLinks,
  type QtLispHandler,
} from '../engine/lisp_handlers';
import { nextUniqueWidgetId } from '../engine/qt_fb1';
import {
  QT_CATEGORY_LABELS,
  QT_PLATFORM_TARGETS,
  estimateMoclessRamBytes,
  generateMoclessHeader,
  getMoclessCompat,
  getPlatformTarget,
  profileToPlatformTarget,
  type QtElementCategory,
  type QtPlatformTargetId,
} from '../engine/qt_mocless';
import {
  QT_ELEMENT_CATALOG,
  clampWidgetToCircle,
  clampWidgetToScreen,
  defaultWysiwygWidgets,
  generateWysiwygCode,
  getCatalogItem,
  type QtCanvasWidget,
  type QtElementClass,
} from '../engine/qt_wysiwyg';
import {
  createHardwareQtWidget,
  generateCqnlNativeHeader,
  generateCqnlNativeLispBindings,
  isHardwareQtClass,
  parsePinList,
  validateWidgetPins,
} from '../engine/cqnl_native';
import { CodeHighlight, type CodeLang } from './CodeHighlight';
import { QT_ACCENT_STYLES, QtWidgetFace } from './QtWidgetRenderer';

interface QtWysiwygEditorProps {
  config: Esp32BoardConfig;
  widgets: QtCanvasWidget[];
  handlers?: QtLispHandler[];
  appName: string;
  liveDisplayValue: string;
  hasUnappliedChanges?: boolean;
  focusWidgetId?: string | null;
  onChangeWidgets: (next: QtCanvasWidget[]) => void;
  onChangeAppName: (next: string) => void;
  onRenameWidgetId?: (oldId: string, newId: string) => void;
  onApplyToIde: (lispCode: string, asmCode: string, cppLayout: string) => void;
  onAttachHandler?: (widgetId: string) => void;
  onOpenHandler?: (handlerId: string, widgetId: string) => void;
}

const CODE_TABS: Array<{
  id: 'lisp' | 'asm' | 'cpp' | 'mocless' | 'native_h' | 'native_lisp' | 'html';
  label: string;
  lang: CodeLang;
}> = [
  { id: 'lisp', label: 'Lisp (HWA)', lang: 'lisp' },
  { id: 'asm', label: 'Compiled ASM', lang: 'asm' },
  { id: 'cpp', label: 'qt_ui_layout.h', lang: 'cpp' },
  { id: 'mocless', label: 'qt_mocless_all.h', lang: 'cpp' },
  { id: 'native_h', label: 'cqnl_native.h', lang: 'cpp' },
  { id: 'native_lisp', label: 'cqnl_native.lisp', lang: 'lisp' },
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
  handlers = [],
  appName,
  liveDisplayValue,
  hasUnappliedChanges = false,
  focusWidgetId = null,
  onChangeWidgets,
  onChangeAppName,
  onRenameWidgetId,
  onApplyToIde,
  onAttachHandler,
  onOpenHandler,
}: QtWysiwygEditorProps) {
  const meta = getEsp32Profile(config.profile);
  const [previewPlatform, setPreviewPlatform] = useState<QtPlatformTargetId>(() =>
    profileToPlatformTarget(config.profile)
  );
  const activeTarget = getPlatformTarget(previewPlatform);

  const screenW = meta.hasScreen ? meta.width : 240;
  const screenH = meta.hasScreen ? meta.height : 240;
  const isRound = !previewPlatform.startsWith('esp32_') ? false : meta.shape === 'round';
  const clampFn = (w: QtCanvasWidget) =>
    isRound ? clampWidgetToCircle(w, screenW) : clampWidgetToScreen(w, screenW, screenH);
  const isExternalPlatform = !previewPlatform.startsWith('esp32_');
  const displayScale = isExternalPlatform
    ? Math.min(1.15, 380 / activeTarget.width)
    : config.profile === 'ssd1306_128'
      ? 2.8
      : config.profile === 'sh8601_466'
        ? 0.78
        : config.profile === 'ili9341_320'
          ? 1.25
          : 1.45;
  const canvasW = isExternalPlatform ? activeTarget.width : screenW;
  const canvasH = isExternalPlatform ? activeTarget.height : screenH;
  const fitX = canvasW / screenW;
  const fitY = canvasH / screenH;

  const [selectedId, setSelectedId] = useState<string | null>(
    () => (focusWidgetId && widgets.some((w) => w.id === focusWidgetId) ? focusWidgetId : widgets[0]?.id ?? null)
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [snapGrid, setSnapGrid] = useState(true);
  const [codeTab, setCodeTab] = useState<
    'lisp' | 'asm' | 'cpp' | 'mocless' | 'native_h' | 'native_lisp' | 'html'
  >('lisp');
  const [copied, setCopied] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<'all' | QtElementCategory>('all');
  const [paletteQuery, setPaletteQuery] = useState('');

  const dragRef = useRef<DragState | null>(null);

  const generated = useMemo(
    () => generateWysiwygCode(widgets, appName, config.profile),
    [widgets, appName, config.profile]
  );

  const moclessHeader = useMemo(
    () => generateMoclessHeader(appName, widgets.map((w) => w.qtClass)),
    [appName, widgets]
  );

  const nativeHeaderCpp = useMemo(
    () => generateCqnlNativeHeader(appName, widgets, config),
    [appName, widgets, config]
  );

  const nativeLispBindings = useMemo(
    () => generateCqnlNativeLispBindings(appName, widgets),
    [appName, widgets]
  );

  const estimatedRam = useMemo(
    () => estimateMoclessRamBytes(widgets.map((w) => w.qtClass)),
    [widgets]
  );

  const filteredCatalog = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    return QT_ELEMENT_CATALOG.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.qtClass.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, paletteQuery]);

  const selected = widgets.find((w) => w.id === selectedId) ?? null;

  const selectedOutgoing = useMemo(
    () => (selected ? getHandlersForWidget(handlers, selected.id) : []),
    [handlers, selected]
  );

  const selectedIncoming = useMemo(
    () => (selected ? getIncomingHandlersForWidget(handlers, selected.id, widgets) : []),
    [handlers, selected, widgets]
  );

  const selectedLinks = useMemo(() => {
    if (!selected) return [] as Array<{ targetId: string; event: string; via: string }>;
    const out: Array<{ targetId: string; event: string; via: string }> = [];
    for (const h of selectedOutgoing) {
      const info = resolveHandlerLinks(h, widgets);
      for (const tid of info.explicitTargetIds) {
        if (tid !== selected.id) out.push({ targetId: tid, event: h.event, via: 'set_widget' });
      }
      if (info.displayTargetId && !info.explicitTargetIds.includes(info.displayTargetId) && info.displayTargetId !== selected.id) {
        out.push({ targetId: info.displayTargetId, event: h.event, via: 'emit' });
      }
    }
    return out;
  }, [selected, selectedOutgoing, widgets]);

  const linkedTargetIdSet = useMemo(
    () => new Set(selectedLinks.map((l) => l.targetId)),
    [selectedLinks]
  );

  const handleAddElement = (qtClass: QtElementClass) => {
    const item = getCatalogItem(qtClass);
    if (isHardwareQtClass(qtClass)) {
      const nextHw = createHardwareQtWidget(qtClass, widgets, config.profile);
      onChangeWidgets([...widgets, nextHw]);
      setSelectedId(nextHw.id);
      setEditingId(null);
      return;
    }
    const id = nextUniqueWidgetId(widgets, qtClass);
    const raw: QtCanvasWidget = {
      id,
      qtClass,
      label: item.defaultLabel,
      x: isRound ? Math.round((screenW - item.defaultW) / 2) : 8 + (widgets.length % 4) * 10,
      y: isRound ? Math.round(screenH * 0.32 + (widgets.length % 3) * 18) : 8 + (widgets.length % 5) * 12,
      w: Math.min(screenW - 8, config.profile === 'ssd1306_128' ? Math.round(item.defaultW * 0.6) : item.defaultW),
      h: Math.min(screenH - 8, config.profile === 'ssd1306_128' ? Math.max(14, Math.round(item.defaultH * 0.6)) : item.defaultH),
      action: item.defaultAction,
      value: item.defaultValue,
      color: item.defaultColor,
    };
    const next = clampFn(raw);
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
      if (widgets.some((w) => w.id !== selected.id && w.id === cleaned)) return;
      nextId = cleaned;
    }
    onChangeWidgets(
      widgets.map((w) =>
        w.id === selected.id
          ? clampFn({ ...w, ...patch, id: nextId })
          : w
      )
    );
    if (nextId !== selected.id) {
      onRenameWidgetId?.(selected.id, nextId);
      setSelectedId(nextId);
    }
  };

  const handleDuplicateSelected = () => {
    if (!selected) return;
    const id = nextUniqueWidgetId(widgets, selected.qtClass);
    const copy = clampWidgetToScreen(
      { ...selected, id, x: selected.x + 8, y: selected.y + 8 },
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
    if (editingId === w.id) return;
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
      // Ignore synthetic capture errors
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
      const nx = Math.round((drag.origX + dxPx / (displayScale * fitX)) / step) * step;
      const ny = Math.round((drag.origY + dyPx / (displayScale * fitY)) / step) * step;
      onChangeWidgets(
        widgets.map((w) =>
          w.id === drag.id ? clampFn({ ...w, x: nx, y: ny }) : w
        )
      );
    } else {
      const nw = Math.max(24, Math.round((drag.origW + dxPx / (displayScale * fitX)) / step) * step);
      const nh = Math.max(14, Math.round((drag.origH + dyPx / (displayScale * fitY)) / step) * step);
      onChangeWidgets(
        widgets.map((w) =>
          w.id === drag.id ? clampFn({ ...w, w: nw, h: nh }) : w
        )
      );
    }
  };

  const handleCanvasPointerUp = () => {
    dragRef.current = null;
  };

  const inlineEditValue = (w: QtCanvasWidget) =>
    w.qtClass === 'QLabel' || w.qtClass === 'QLCDNumber' || w.qtClass === 'QLineEdit'
      ? w.value
      : w.label;

  const handleInlineEditCommit = (w: QtCanvasWidget, rawText: string) => {
    if (w.qtClass === 'QLabel' || w.qtClass === 'QLCDNumber' || w.qtClass === 'QLineEdit') {
      handleUpdateSelected({ value: rawText });
    } else {
      handleUpdateSelected({ label: rawText });
    }
  };

  const handlerAnnotations = useMemo(() => {
    if (handlers.length === 0) return '';
    const lines = handlers.map((h) => {
      const links = resolveHandlerLinks(h, widgets);
      const targets = links.allTargetIds.map((t) => `#${t}`).join(', ') || 'OUT';
      return `; Handler: #${h.widgetId}.${h.event} -> ${targets} (${h.fromState} -> ${h.targetState})`;
    });
    return `\n\n; Attached Qt<T> Handlers (${handlers.length})\n${lines.join('\n')}`;
  }, [handlers, widgets]);

  const activeCodeText =
    codeTab === 'mocless'
      ? moclessHeader
      : codeTab === 'native_h'
        ? nativeHeaderCpp
        : codeTab === 'native_lisp'
          ? nativeLispBindings
          : codeTab === 'lisp'
            ? `${generated.lisp}${handlerAnnotations}`
            : generated[codeTab];
  const activeCodeLang = CODE_TABS.find((t) => t.id === codeTab)?.lang ?? 'lisp';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeCodeText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard may be restricted in iframe
    }
  };

  const selectedCompat = selected ? getMoclessCompat(selected.qtClass) : null;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {/* Top Designer Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-[#0F141F]">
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

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            ~{estimatedRam} B · 0 moc
          </span>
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
            <span>Apply &amp; Simulate</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 3-Column WYSIWYG Workspace */}
      <div className="grid min-w-0 gap-1.5 xl:h-[525px] xl:grid-cols-[240px_minmax(0,1fr)_258px]">
        {/* Palette: All 50 Mocless Qt<T> Elements */}
        <aside className="flex min-h-0 min-w-0 flex-col gap-1.5 overflow-hidden rounded-md border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between border-b border-slate-200 pb-1.5 dark:border-slate-800">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              Mocless Qt&lt;T&gt; Elements
            </span>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
              {filteredCatalog.length}/{QT_ELEMENT_CATALOG.length}
            </span>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={paletteQuery}
              onChange={(e) => setPaletteQuery(e.target.value)}
              placeholder="Filter elements..."
              aria-label="Filter Qt mocless elements"
              className="w-full rounded-md border border-slate-200 bg-slate-50 py-1.5 pr-2 pl-8 text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            />
          </div>

          {/* Category Filters */}
          <div className="flex flex-wrap items-center gap-1">
            {(['all', 'network', 'hardware', 'display', 'input', 'container', 'chrome'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                  categoryFilter === cat
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                {cat === 'all' ? 'All' : cat === 'hardware' ? 'Sensors' : QT_CATEGORY_LABELS[cat].split(' ')[0]}
              </button>
            ))}
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-0.5 max-h-[380px] xl:max-h-none">
            {filteredCatalog.map((item) => (
              <button
                key={item.qtClass}
                type="button"
                onClick={() => handleAddElement(item.qtClass)}
                className="flex items-center justify-between gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-left transition-colors hover:border-sky-400 hover:bg-sky-50 dark:border-slate-700/80 dark:bg-[#0B0F17] dark:hover:border-sky-500/50 dark:hover:bg-sky-500/10"
              >
                <div className="min-w-0">
                  <div className="font-mono text-[11px] font-semibold leading-tight text-slate-900 dark:text-slate-100">
                    {item.shortLabel}
                  </div>
                  <div className="truncate text-[10px] leading-tight text-slate-500 dark:text-slate-400">
                    {item.description}
                  </div>
                </div>
                <Plus className="h-3 w-3 shrink-0 text-sky-600 dark:text-sky-400" />
              </button>
            ))}
          </div>
        </aside>

        {/* Center Cross-Platform Interactive Screen Canvas */}
        <section className="flex min-w-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-200 px-2.5 py-1.5 dark:border-slate-800">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              {activeTarget.label}
            </span>
            <div className="flex items-center gap-1 overflow-x-auto">
              <label htmlFor="qt-platform-preview" className="sr-only">
                Cross-platform preview target
              </label>
              <select
                id="qt-platform-preview"
                value={previewPlatform}
                onChange={(e) => setPreviewPlatform(e.target.value as QtPlatformTargetId)}
                className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[10.5px] text-slate-700 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
              >
                {QT_PLATFORM_TARGETS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.shortLabel} · {t.backendMacro}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div
            className="flex min-h-[280px] flex-1 flex-col items-center justify-center gap-1.5 overflow-x-auto bg-slate-100/80 p-2 dark:bg-[#080C12]"
            onClick={() => {
              setSelectedId(null);
              setEditingId(null);
            }}
          >
            <div
              className={`border-2 border-slate-700 bg-slate-950 p-2.5 shadow-md ${
                isRound ? 'rounded-full' : 'rounded-xl'
              }`}
            >
              <div
                onPointerMove={handleCanvasPointerMove}
                onPointerUp={handleCanvasPointerUp}
                onPointerCancel={handleCanvasPointerUp}
                onPointerLeave={handleCanvasPointerUp}
                style={{
                  width: Math.round(canvasW * displayScale),
                  height: Math.round(canvasH * displayScale),
                  backgroundImage: snapGrid
                    ? 'linear-gradient(to right, rgba(56,189,248,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.08) 1px, transparent 1px)'
                    : undefined,
                  backgroundSize: snapGrid
                    ? `${Math.round(16 * displayScale)}px ${Math.round(16 * displayScale)}px`
                    : undefined,
                }}
                className={`relative overflow-hidden ${isRound ? 'rounded-full ring-2 ring-slate-600/80' : 'rounded'} ${
                  config.profile === 'ssd1306_128' && !isExternalPlatform ? 'bg-[#031117]' : 'bg-[#060E1A]'
                }`}
              >
                {isRound && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-[6%] rounded-full border border-dashed border-sky-400/35"
                  />
                )}
                {widgets.length === 0 ? (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center"
                  >
                    <div className="font-mono text-xs font-semibold text-sky-300">
                      Blank () Canvas
                    </div>
                    <p className="text-[11px] leading-snug text-slate-400">
                      Click any mocless Qt&lt;T&gt; element on the left or start with a control below.
                    </p>
                    <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                      {(['QLabel', 'QLCDNumber', 'QDial', 'QPushButton'] as const).map((cls) => (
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
                  <>
                    {widgets.map((w) => {
                      const isSel = w.id === selectedId;
                      const isTarget = linkedTargetIdSet.has(w.id);
                      const isEditing = w.id === editingId;
                      const widgetHandlers = getHandlersForWidget(handlers, w.id);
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
                            if (e.key === 'Enter' && !isEditing) setEditingId(w.id);
                          }}
                          style={{
                            left: w.x * fitX * displayScale,
                            top: w.y * fitY * displayScale,
                            width: w.w * fitX * displayScale,
                            height: w.h * fitY * displayScale,
                          }}
                          className={`absolute flex select-none items-center rounded-xs border transition-shadow ${
                            isEditing ? 'z-30 cursor-text' : 'cursor-grab active:cursor-grabbing'
                          } ${
                            isSel
                              ? 'z-20 border-sky-300 ring-2 ring-sky-400/70'
                              : isTarget
                                ? 'z-15 border-emerald-400 ring-2 ring-emerald-400/60'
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
                                  if (e.key === 'Enter' || e.key === 'Escape') setEditingId(null);
                                }}
                                onClick={(e) => e.stopPropagation()}
                                className="h-full w-full bg-slate-950 px-1.5 text-center font-mono text-xs font-semibold text-sky-200 focus:outline-none"
                              />
                            ) : (
                              <QtWidgetFace
                                widget={w}
                                displayValue={liveDisplayValue}
                                compact={config.profile === 'ssd1306_128'}
                              />
                            )}
                          </div>

                          {widgetHandlers.length > 0 && !isEditing && (
                            <span
                              title={`Linked handlers: ${widgetHandlers.map((h) => h.event).join(', ')}`}
                              className="pointer-events-none absolute -top-1 -right-1 z-30 h-2.5 w-2.5 rounded-full border border-slate-950 bg-emerald-400"
                            />
                          )}

                          {w.pins && w.pins.length > 0 && isSel && !isEditing && (
                            <span
                              title={`${w.hwInterface ?? 'GPIO'}: ${w.pins.join(', ')}`}
                              className="pointer-events-none absolute right-0.5 bottom-0.5 z-30 rounded bg-slate-950/90 px-1 py-px font-mono text-[6.5px] font-semibold text-amber-300"
                            >
                              G{w.pins.slice(0, 3).join(',')}
                              {w.pins.length > 3 ? '…' : ''}
                            </span>
                          )}

                          {isSel && !isEditing && (
                            <div
                              onPointerDown={(e) => handleResizePointerDown(e, w)}
                              title="Drag to resize"
                              className="absolute -right-1 -bottom-1 z-30 h-2.5 w-2.5 cursor-nwse-resize rounded-xs border border-slate-950 bg-sky-300"
                            />
                          )}
                        </div>
                      );
                    })}

                    {/* SVG binding link connector from selected widget to its target/display widgets */}
                    {selected && selectedLinks.length > 0 && (
                      <svg
                        className="pointer-events-none absolute inset-0 z-25 h-full w-full overflow-visible"
                        aria-hidden="true"
                      >
                        <defs>
                          <marker
                            id="qt-link-arrow"
                            viewBox="0 0 10 10"
                            refX="8"
                            refY="5"
                            markerWidth="6"
                            markerHeight="6"
                            orient="auto"
                          >
                            <path d="M 0 0 L 10 5 L 0 10 z" fill="#34d399" />
                          </marker>
                        </defs>
                        {selectedLinks.map((lnk, idx) => {
                          const target = widgets.find((w) => w.id === lnk.targetId);
                          if (!target) return null;
                          const sx = (selected.x + selected.w / 2) * fitX * displayScale;
                          const sy = (selected.y + selected.h / 2) * fitY * displayScale;
                          const tx = (target.x + target.w / 2) * fitX * displayScale;
                          const ty = (target.y + target.h / 2) * fitY * displayScale;
                          return (
                            <line
                              key={`${lnk.targetId}-${lnk.event}-${idx}`}
                              x1={sx}
                              y1={sy}
                              x2={tx}
                              y2={ty}
                              stroke="#34d399"
                              strokeWidth={2}
                              strokeDasharray="4 3"
                              markerEnd="url(#qt-link-arrow)"
                            />
                          );
                        })}
                      </svg>
                    )}
                  </>
                )}
              </div>
            </div>

            <div className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
              {activeTarget.runtimeNotes}
            </div>
          </div>

          {widgets.length > 0 && (
            <div className="flex items-center gap-1 overflow-x-auto border-t border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-[#0B0F17]">
              {widgets.map((w) => {
                const active = w.id === selectedId;
                const count = getHandlersForWidget(handlers, w.id).length;
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(w.id);
                      setEditingId(null);
                    }}
                    className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                      active
                        ? 'border-sky-500 bg-sky-600 font-semibold text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    <span>{w.qtClass === 'QPushButton' ? w.label || w.id : w.id}</span>
                    {count > 0 && (
                      <span
                        title={`${count} handler${count > 1 ? 's' : ''} attached`}
                        className="h-1.5 w-1.5 rounded-full bg-emerald-400"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Right Property Inspector + Cross-Platform Parity */}
        <aside className="flex min-h-0 min-w-0 flex-col gap-2 overflow-y-auto rounded-md border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between border-b border-slate-200 pb-1.5 dark:border-slate-800">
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

          {selected && selectedCompat ? (
            <div className="flex flex-col gap-2.5 text-xs">
              <div className="font-mono text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                {selected.qtClass} · #{selected.id}
              </div>

              <div className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[10px] text-slate-600 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-300">
                <div>{selectedCompat.cppStruct} · hwa: {selectedCompat.hwaSignal}</div>
                <div className="mt-0.5 text-emerald-700 dark:text-emerald-400">
                  ESP32 · Qt6 · POSIX · Mobile · WASM
                </div>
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
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Label</span>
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
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Lisp Binding Action</span>
                <input
                  type="text"
                  value={selected.action}
                  onChange={(e) => handleUpdateSelected({ action: e.target.value })}
                  placeholder="(+ 12 30)"
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </label>

              {(isHardwareQtClass(selected.qtClass) || selected.partId) && (() => {
                const pinAudit = validateWidgetPins(selected.pins ?? []);
                return (
                  <div className="flex flex-col gap-1.5 rounded-md border border-amber-300/60 bg-amber-50/50 p-2 dark:border-amber-500/30 dark:bg-amber-500/5">
                    <div className="flex items-center justify-between text-[10.5px] font-semibold text-amber-800 dark:text-amber-300">
                      <span>CQNL Hardware Binding</span>
                      <span className="font-mono text-[9.5px]">{selected.partId ?? 'custom'}</span>
                    </div>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] text-slate-600 dark:text-slate-400">Safe GPIO Pins (comma-sep)</span>
                      <input
                        type="text"
                        value={(selected.pins ?? []).join(', ')}
                        onChange={(e) => handleUpdateSelected({ pins: parsePinList(e.target.value) })}
                        placeholder="14, 21"
                        className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                      />
                    </label>
                    <div className="grid grid-cols-[minmax(0,1fr)_56px] gap-1.5">
                      <label className="flex flex-col gap-0.5">
                        <span className="text-[10px] text-slate-600 dark:text-slate-400">Interface</span>
                        <input
                          type="text"
                          value={selected.hwInterface ?? ''}
                          onChange={(e) => handleUpdateSelected({ hwInterface: e.target.value })}
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="text-[10px] text-slate-600 dark:text-slate-400">Unit</span>
                        <input
                          type="text"
                          value={selected.unit ?? ''}
                          onChange={(e) => handleUpdateSelected({ unit: e.target.value })}
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                        />
                      </label>
                    </div>
                    {!pinAudit.isSafe && (
                      <div className="rounded bg-rose-100 px-1.5 py-1 font-mono text-[10px] text-rose-800 dark:bg-rose-500/20 dark:text-rose-200">
                        Reserved/invalid GPIO:{' '}
                        {[...pinAudit.reservedConflicts, ...pinAudit.outOfRange].join(', ')}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Linked Handlers & Target Display Bindings */}
              <div className="flex flex-col gap-1.5 rounded-md border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-[#0B0F17]">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Linked Handlers
                  </span>
                  <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                    {selectedOutgoing.length} out · {selectedIncoming.length} in
                  </span>
                </div>

                {selectedOutgoing.length > 0 && (
                  <div className="flex flex-col gap-1">
                    {selectedOutgoing.map((h) => {
                      const info = resolveHandlerLinks(h, widgets);
                      const targets = info.allTargetIds.map((t) => `#${t}`);
                      const summary =
                        targets.length > 0
                          ? targets.join(', ')
                          : info.emitsToDisplay
                            ? 'display OUT'
                            : h.targetState;
                      return (
                        <button
                          key={h.id}
                          type="button"
                          onClick={() => onOpenHandler?.(h.id, selected.id)}
                          className="flex flex-col items-start rounded border border-emerald-300/70 bg-emerald-50/70 px-2 py-1 text-left font-mono text-[10px] transition-colors hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20"
                        >
                          <div className="flex w-full items-center justify-between gap-1 font-semibold text-emerald-800 dark:text-emerald-300">
                            <span>{h.event} → {summary}</span>
                          </div>
                          <span className="text-[9.5px] text-slate-600 dark:text-slate-400">
                            {h.fromState} → {h.targetState}
                            {info.dbWriteTables.length > 0 ? ` · 6NF ${info.dbWriteTables.join(', ')}` : ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {selectedIncoming.length > 0 && (
                  <div className="flex flex-col gap-1">
                    {selectedIncoming.map(({ handler: h, via }) => (
                      <button
                        key={`${h.id}-${via}`}
                        type="button"
                        onClick={() => onOpenHandler?.(h.id, h.widgetId)}
                        className="flex items-center justify-between gap-1 rounded border border-sky-200 bg-sky-50/70 px-2 py-1 text-left font-mono text-[10px] text-sky-800 hover:bg-sky-100 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300"
                      >
                        <span className="truncate">← #{h.widgetId}.{h.event}</span>
                        <span className="shrink-0 text-[9px] opacity-80">{via}</span>
                      </button>
                    ))}
                  </div>
                )}

                {selectedOutgoing.length === 0 && selectedIncoming.length === 0 && (
                  <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    No Lisp handlers linked to #{selected.id} yet.
                  </span>
                )}

                {onAttachHandler && (
                  <button
                    type="button"
                    onClick={() => onAttachHandler(selected.id)}
                    className="mt-0.5 inline-flex items-center justify-center gap-1.5 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-semibold text-sky-700 transition-colors hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-500/25"
                  >
                    <Workflow className="h-3.5 w-3.5" />
                    <span>{selectedOutgoing.length > 0 ? 'Attach Another Handler' : 'Attach Handler / FSM'}</span>
                  </button>
                )}
              </div>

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
                      className={`h-5 w-5 rounded-full border-2 ${QT_ACCENT_STYLES[col].bar} ${
                        selected.color === col ? 'border-slate-900 dark:border-white' : 'border-transparent'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
              <p>Select any element on the canvas to inspect its C++17 mocless struct, Lisp binding, and cross-platform parity.</p>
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
      <section className="min-w-0 overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-200 px-2.5 py-1.5 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1">
            {CODE_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setCodeTab(t.id)}
                className={`whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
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
            className="inline-flex items-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? 'Copied' : 'Copy Code'}</span>
          </button>
        </div>

        <CodeHighlight code={activeCodeText} lang={activeCodeLang} className="max-h-[195px] p-2.5 text-[11px]" />
      </section>
    </div>
  );
}

