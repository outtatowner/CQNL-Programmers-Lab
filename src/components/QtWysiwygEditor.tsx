import { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronRight,
  Copy,
  CopyPlus,
  CornerDownRight,
  Eye,
  FolderOpen,
  Layers,
  LayoutGrid,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  Wand2,
  Workflow,
  X,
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
  addTabPageToWidget,
  defaultGapForClass,
  defaultPaddingForClass,
  deleteWidgetCascade,
  getContainerBreadcrumbs,
  getDescendantIds,
  getDirectChildren,
  getTabTitlesForWidget,
  isAutoLayoutQtClass,
  isContainerQtClass,
  renameWidgetIdCascade,
  reparentWidgetSafe,
  reorderSiblingInContainer,
  resolveStaticLayout,
  syncTabWidgetTitles,
} from '../engine/qt_nested_layout';
import {
  MAX_QT_FONT_SIZE,
  MIN_QT_FONT_SIZE,
  QT_ELEMENT_CATALOG,
  clampFontSize,
  clampWidgetToCircle,
  clampWidgetToScreen,
  defaultWysiwygWidgets,
  formatFontStyleBadge,
  generateWysiwygCode,
  getCatalogItem,
  getEffectiveBaseFont,
  type QtCanvasWidget,
  type QtElementClass,
} from '../engine/qt_wysiwyg';
import { buildMultiPageUiFromModel, type UmlModel } from '../engine/uml_to_scheme';
import type { SpecificationDocument } from '../engine/uml_spec_doc';
import {
  createHardwareQtWidget,
  generateCqnlNativeHeader,
  generateCqnlNativeLispBindings,
  isHardwareQtClass,
  parsePinList,
  validateWidgetPins,
} from '../engine/cqnl_native';
import {
  applyLlmUxPostTidy,
  applyLlmUxPrePlan,
  buildDeterministicUxPrePlan,
  formatUxPlanSummary,
  runDeterministicUxPostTidy,
  scoreUxHealth,
  type UxLayoutPlan,
  type UxPostTidyResult,
} from '../engine/qt_ux_expert';
import { requestMc5dAiAssist } from '../engine/mc5d_ai_client';
import { fetchOllamaHealth, loadOllamaConfig } from '../engine/ollama_config';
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
  specDoc?: SpecificationDocument | null;
  umlModel?: UmlModel | null;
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
  specDoc = null,
  umlModel = null,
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
  const [activeContainerId, setActiveContainerId] = useState<string | null>(null);
  const [showFullPreview, setShowFullPreview] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [snapGrid, setSnapGrid] = useState(true);
  const [codeTab, setCodeTab] = useState<
    'lisp' | 'asm' | 'cpp' | 'mocless' | 'native_h' | 'native_lisp' | 'html'
  >('lisp');
  const [copied, setCopied] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<'all' | QtElementCategory>('all');
  const [paletteQuery, setPaletteQuery] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [uxDrawerOpen, setUxDrawerOpen] = useState(false);
  const [uxBusy, setUxBusy] = useState<'pre' | 'post' | null>(null);
  const [uxPlan, setUxPlan] = useState<UxLayoutPlan | null>(null);
  const [uxTidyReport, setUxTidyReport] = useState<UxPostTidyResult | null>(null);
  const [uxUndoWidgets, setUxUndoWidgets] = useState<QtCanvasWidget[] | null>(null);

  const dragRef = useRef<DragState | null>(null);

  const liveUxScore = useMemo(
    () => scoreUxHealth(config, widgets, handlers),
    [config, widgets, handlers]
  );

  const handleRunUxPrePlan = async () => {
    setUxDrawerOpen(true);
    setUxBusy('pre');
    const baseline = buildDeterministicUxPrePlan(config, appName || umlModel?.name || 'Qt<T> App', widgets);
    setUxPlan(baseline);
    try {
      const health = await fetchOllamaHealth(loadOllamaConfig().baseUrl);
      if (!health.aiConfigured) return;
      const resp = await requestMc5dAiAssist(
        'ux_pre_layout',
        `Plan layout zones, safe margins, touch targets, and element order for "${appName}" before UI & Sensors synthesis.`,
        {
          appName,
          chip: config.chip,
          profile: config.profile,
          widgets,
          uxPlanJson: formatUxPlanSummary(baseline),
        }
      );
      setUxPlan(applyLlmUxPrePlan(resp.data, baseline, resp.model));
    } catch {
      // Offline / Ollama unreachable — keep deterministic UX plan
      setUxPlan(baseline);
    } finally {
      setUxBusy(null);
    }
  };

  const handleRunUxPostTidy = async () => {
    setUxDrawerOpen(true);
    setUxBusy('post');
    setUxUndoWidgets(widgets.map((w) => ({ ...w })));
    const baseline = runDeterministicUxPostTidy(config, widgets, handlers, uxPlan);
    onChangeWidgets(baseline.widgets);
    setUxTidyReport(baseline);
    try {
      const health = await fetchOllamaHealth(loadOllamaConfig().baseUrl);
      if (!health.aiConfigured) return;
      const handlersSummary = handlers
        .slice(0, 12)
        .map((h) => `#${h.widgetId}.${h.event}->${h.targetState}`)
        .join(', ');
      const resp = await requestMc5dAiAssist(
        'ux_post_tidy',
        `Perform final post-Lisp & Handlers UX tidy-up on "${appName}". Polish labels, accents, bounds, and touch ergonomics.`,
        {
          appName,
          chip: config.chip,
          profile: config.profile,
          widgets: baseline.widgets,
          handlersSummary,
          uxPlanJson: uxPlan ? formatUxPlanSummary(uxPlan) : undefined,
        }
      );
      const merged = applyLlmUxPostTidy(resp.data, baseline, config, handlers, resp.model);
      onChangeWidgets(merged.widgets);
      setUxTidyReport(merged);
    } catch {
      // Keep deterministic tidy result when Ollama is offline
      setUxTidyReport(baseline);
    } finally {
      setUxBusy(null);
    }
  };

  const handleUndoUxTidy = () => {
    if (!uxUndoWidgets) return;
    onChangeWidgets(uxUndoWidgets);
    setUxUndoWidgets(null);
    setUxTidyReport(null);
  };

  const staticLayout = useMemo(
    () => resolveStaticLayout(widgets, screenW, screenH),
    [widgets, screenW, screenH]
  );

  const safeActiveContainerId =
    activeContainerId && staticLayout.byId[activeContainerId]?.isContainer
      ? activeContainerId
      : null;
  const activeContainerEntry = safeActiveContainerId
    ? staticLayout.byId[safeActiveContainerId]
    : null;
  const activeContainerWidget = activeContainerEntry?.widget ?? null;

  const breadcrumbs = useMemo(
    () => getContainerBreadcrumbs(widgets, safeActiveContainerId, `Root (${screenW}×${screenH})`),
    [widgets, safeActiveContainerId, screenW, screenH]
  );

  const scopedWidgets = useMemo(
    () => getDirectChildren(widgets, safeActiveContainerId),
    [widgets, safeActiveContainerId]
  );

  // Dimensions of the currently focused editing stage (either full screen or zoomed container content rect)
  const isDrilledIn = Boolean(activeContainerEntry);
  const scopeW = activeContainerEntry ? Math.max(24, activeContainerEntry.contentW) : canvasW;
  const scopeH = activeContainerEntry ? Math.max(24, activeContainerEntry.contentH) : canvasH;
  const scopeOriginX = activeContainerEntry ? activeContainerEntry.contentX : 0;
  const scopeOriginY = activeContainerEntry ? activeContainerEntry.contentY : 0;
  const scopeScale = activeContainerEntry
    ? Math.max(0.85, Math.min(310 / scopeW, 250 / scopeH, 2.8))
    : displayScale;
  const scopeFitX = activeContainerEntry ? 1 : fitX;
  const scopeFitY = activeContainerEntry ? 1 : fitY;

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
  const inspected = selected ?? activeContainerWidget;

  const selectedOutgoing = useMemo(
    () => (inspected ? getHandlersForWidget(handlers, inspected.id) : []),
    [handlers, inspected]
  );

  const selectedIncoming = useMemo(
    () => (inspected ? getIncomingHandlersForWidget(handlers, inspected.id, widgets) : []),
    [handlers, inspected, widgets]
  );

  const selectedLinks = useMemo(() => {
    if (!inspected) return [] as Array<{ targetId: string; event: string; via: string }>;
    const out: Array<{ targetId: string; event: string; via: string }> = [];
    for (const h of selectedOutgoing) {
      const info = resolveHandlerLinks(h, widgets);
      for (const tid of info.explicitTargetIds) {
        if (tid !== inspected.id) out.push({ targetId: tid, event: h.event, via: 'set_widget' });
      }
      if (info.displayTargetId && !info.explicitTargetIds.includes(info.displayTargetId) && info.displayTargetId !== inspected.id) {
        out.push({ targetId: info.displayTargetId, event: h.event, via: 'emit' });
      }
    }
    return out;
  }, [inspected, selectedOutgoing, widgets]);

  const linkedTargetIdSet = useMemo(
    () => new Set(selectedLinks.map((l) => l.targetId)),
    [selectedLinks]
  );

  const handleDrillIntoContainer = (containerId: string | null) => {
    setActiveContainerId(containerId);
    setEditingId(null);
    if (containerId) {
      const kids = getDirectChildren(widgets, containerId);
      setSelectedId(kids[0]?.id ?? containerId);
    } else {
      const roots = getDirectChildren(widgets, null);
      setSelectedId(roots[0]?.id ?? null);
    }
  };

  const clampForParent = (w: QtCanvasWidget): QtCanvasWidget => {
    if (w.parentId) {
      const parentEntry = staticLayout.byId[w.parentId];
      if (parentEntry && !parentEntry.isAutoLayout) {
        return clampWidgetToScreen(w, Math.max(24, parentEntry.contentW), Math.max(16, parentEntry.contentH));
      }
      return {
        ...w,
        x: Math.max(0, Math.round(w.x)),
        y: Math.max(0, Math.round(w.y)),
        w: Math.max(16, Math.round(w.w)),
        h: Math.max(14, Math.round(w.h)),
      };
    }
    return clampFn(w);
  };

  const handleAddElement = (qtClass: QtElementClass) => {
    const item = getCatalogItem(qtClass);
    const parentId = safeActiveContainerId ?? undefined;
    const isContainer = isContainerQtClass(qtClass);

    if (isHardwareQtClass(qtClass)) {
      const baseHw = createHardwareQtWidget(qtClass, widgets, config.profile);
      const nextHw: QtCanvasWidget = parentId
        ? clampForParent({ ...baseHw, parentId, x: 4, y: 4 })
        : baseHw;
      onChangeWidgets([...widgets, nextHw]);
      setSelectedId(nextHw.id);
      setEditingId(null);
      return;
    }

    const id = nextUniqueWidgetId(widgets, qtClass);
    const siblingCount = scopedWidgets.length;
    const defaultW = isContainer
      ? Math.min(screenW - 12, Math.max(item.defaultW, Math.round(screenW * 0.78)))
      : Math.min(screenW - 8, config.profile === 'ssd1306_128' ? Math.round(item.defaultW * 0.6) : item.defaultW);
    const defaultH = isContainer
      ? Math.min(screenH - 12, Math.max(item.defaultH, Math.round(screenH * 0.55)))
      : Math.min(screenH - 8, config.profile === 'ssd1306_128' ? Math.max(14, Math.round(item.defaultH * 0.6)) : item.defaultH);

    const raw: QtCanvasWidget = {
      id,
      qtClass,
      label: item.defaultLabel,
      x: parentId
        ? (siblingCount % 3) * 8
        : isRound
          ? Math.round((screenW - defaultW) / 2)
          : 8 + (siblingCount % 4) * 10,
      y: parentId
        ? (siblingCount % 4) * 10
        : isRound
          ? Math.round(screenH * 0.22 + (siblingCount % 3) * 14)
          : 8 + (siblingCount % 5) * 12,
      w: parentId && activeContainerEntry ? Math.min(activeContainerEntry.contentW, defaultW) : defaultW,
      h: parentId && activeContainerEntry ? Math.min(activeContainerEntry.contentH, defaultH) : defaultH,
      action: item.defaultAction,
      value: item.defaultValue,
      color: item.defaultColor,
      ...(parentId ? { parentId } : {}),
      ...(isContainer
        ? {
            layoutPadding: defaultPaddingForClass(qtClass),
            layoutGap: defaultGapForClass(qtClass),
            ...(qtClass === 'QGridLayout' ? { layoutCols: 2 } : {}),
          }
        : {}),
    };

    const next = clampForParent(raw);
    onChangeWidgets([...widgets, next]);
    setSelectedId(next.id);
    setEditingId(null);
  };

  const handleUpdateWidgetById = (targetId: string, patch: Partial<QtCanvasWidget>) => {
    const target = widgets.find((w) => w.id === targetId);
    if (!target) return;
    let nextId = target.id;
    if (patch.id !== undefined) {
      const cleaned = patch.id.replace(/[^A-Za-z0-9_]/g, '_');
      if (!cleaned) return;
      if (widgets.some((w) => w.id !== target.id && w.id === cleaned)) return;
      nextId = cleaned;
    }

    let updated = widgets.map((w) =>
      w.id === target.id
        ? clampForParent({ ...w, ...patch, id: nextId })
        : w
    );

    if (nextId !== target.id) {
      updated = renameWidgetIdCascade(updated, target.id, nextId);
      onRenameWidgetId?.(target.id, nextId);
      if (selectedId === target.id) setSelectedId(nextId);
      if (activeContainerId === target.id) setActiveContainerId(nextId);
    }

    // Keep parent QTabWidget pipe titles synced whenever a page label changes
    if (patch.label !== undefined && target.parentId) {
      updated = syncTabWidgetTitles(updated, target.parentId);
    }

    onChangeWidgets(updated);
  };

  const handleUpdateSelected = (patch: Partial<QtCanvasWidget>) => {
    if (!inspected) return;
    handleUpdateWidgetById(inspected.id, patch);
  };

  const handleAddTabPage = (tabWidgetId: string, pageLabel?: string) => {
    const res = addTabPageToWidget(widgets, tabWidgetId, pageLabel);
    onChangeWidgets(res.widgets);
    setSelectedId(res.newPageId);
  };

  const handleReparentWidget = (widgetId: string, nextParentId: string | null) => {
    const next = reparentWidgetSafe(widgets, widgetId, nextParentId);
    onChangeWidgets(next);
  };

  const handleApplyFontToAll = (fontPatch: Pick<QtCanvasWidget, 'fontSize' | 'fontBold' | 'fontItalic'>) => {
    const cleanSize = clampFontSize(fontPatch.fontSize);
    onChangeWidgets(
      widgets.map((w) => ({
        ...w,
        ...(cleanSize !== undefined ? { fontSize: cleanSize } : {}),
        ...(fontPatch.fontBold !== undefined ? { fontBold: fontPatch.fontBold } : {}),
        ...(fontPatch.fontItalic !== undefined ? { fontItalic: fontPatch.fontItalic } : {}),
      }))
    );
  };

  const handleDuplicateSelected = () => {
    if (!inspected) return;
    const id = nextUniqueWidgetId(widgets, inspected.qtClass);
    const copy = clampForParent({
      ...inspected,
      id,
      x: inspected.x + 8,
      y: inspected.y + 8,
    });
    onChangeWidgets([...widgets, copy]);
    setSelectedId(copy.id);
  };

  const handleDeleteWidgetById = (targetId: string) => {
    const remaining = deleteWidgetCascade(widgets, targetId);
    onChangeWidgets(remaining);
    if (activeContainerId && !remaining.some((w) => w.id === activeContainerId)) {
      setActiveContainerId(null);
    }
    if (selectedId === targetId || !remaining.some((w) => w.id === selectedId)) {
      const fallback = getDirectChildren(remaining, safeActiveContainerId)[0]?.id ?? remaining[0]?.id ?? null;
      setSelectedId(fallback);
    }
    setEditingId(null);
  };

  const handleDeleteSelected = () => {
    if (!inspected) return;
    handleDeleteWidgetById(inspected.id);
  };

  const handleReorderChild = (widgetId: string, direction: 'up' | 'down') => {
    onChangeWidgets(reorderSiblingInContainer(widgets, widgetId, direction));
  };

  const handlePreset = (preset: 'calculator' | 'sensor' | 'nested' | 'multipage' | 'blank') => {
    const next = defaultWysiwygWidgets(config.profile, preset);
    onChangeWidgets(next);
    setActiveContainerId(null);
    setShowFullPreview(preset === 'multipage');
    setSelectedId(next[0]?.id ?? null);
    setEditingId(null);
    if (preset === 'calculator') onChangeAppName('CQNL Calculator');
    else if (preset === 'sensor') onChangeAppName('Sensor HUD');
    else if (preset === 'nested') onChangeAppName('Nested HWA HUD');
    else if (preset === 'multipage') onChangeAppName('Multi-Page Hub');
    else onChangeAppName('Custom () App');
  };

  const handleGenerateFromSpec = () => {
    const sourceModel = umlModel ?? null;
    if (sourceModel) {
      const next = buildMultiPageUiFromModel(sourceModel, config, {
        allContractsPass: specDoc ? specDoc.status === 'contract_sealed' || specDoc.classes.some((c) => c.invariants.length > 0) : true,
        statusNote: specDoc
          ? `${specDoc.status === 'contract_sealed' ? 'Contract' : 'Spec'} v${specDoc.version} · 0 heap`
          : undefined,
      });
      onChangeWidgets(next);
      onChangeAppName(sourceModel.name);
      setActiveContainerId(null);
      setShowFullPreview(true);
      setSelectedId(next.find((w) => w.qtClass === 'QTabWidget')?.id ?? next[0]?.id ?? null);
      setEditingId(null);
      return;
    }
    handlePreset('multipage');
  };

  const handleWidgetPointerDown = (e: React.PointerEvent, w: QtCanvasWidget) => {
    if (editingId === w.id) return;
    e.stopPropagation();
    setSelectedId(w.id);
    // Children inside an auto-layout container have compile-time static slots (use Up/Down to reorder)
    if (activeContainerEntry?.isAutoLayout) return;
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
    if (activeContainerEntry?.isAutoLayout) return;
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
      const nx = Math.round((drag.origX + dxPx / (scopeScale * scopeFitX)) / step) * step;
      const ny = Math.round((drag.origY + dyPx / (scopeScale * scopeFitY)) / step) * step;
      onChangeWidgets(
        widgets.map((w) =>
          w.id === drag.id ? clampForParent({ ...w, x: nx, y: ny }) : w
        )
      );
    } else {
      const nw = Math.max(20, Math.round((drag.origW + dxPx / (scopeScale * scopeFitX)) / step) * step);
      const nh = Math.max(14, Math.round((drag.origH + dyPx / (scopeScale * scopeFitY)) / step) * step);
      onChangeWidgets(
        widgets.map((w) =>
          w.id === drag.id ? clampForParent({ ...w, w: nw, h: nh }) : w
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

  const selectedCompat = inspected ? getMoclessCompat(inspected.qtClass) : null;
  const inspectedEntry = inspected ? staticLayout.byId[inspected.id] : null;
  const inspectedDirectChildren = inspected && isContainerQtClass(inspected.qtClass)
    ? getDirectChildren(widgets, inspected.id)
    : [];
  const inspectedParentEntry = inspected?.parentId ? staticLayout.byId[inspected.parentId] : null;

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

          <div className="flex flex-wrap items-center gap-1">
            {(['calculator', 'sensor', 'nested', 'multipage', 'blank'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => handlePreset(p)}
                className={`rounded border px-2 py-1 text-xs transition-colors ${
                  p === 'multipage'
                    ? 'border-emerald-300 bg-emerald-50 font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25'
                    : p === 'nested'
                      ? 'border-sky-300 bg-sky-50 font-medium text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800'
                }`}
              >
                {p === 'sensor'
                  ? 'Sensor HUD'
                  : p === 'nested'
                    ? 'Nested HWA'
                    : p === 'multipage'
                      ? 'Multi-Page'
                      : p === 'blank'
                        ? '() Blank'
                        : 'Calculator'}
              </button>
            ))}
            <button
              type="button"
              onClick={handleGenerateFromSpec}
              title={
                umlModel
                  ? `Generate tabbed multi-page UI from "${umlModel.name}"`
                  : 'Generate tabbed multi-page embedded UI'
              }
              className="inline-flex items-center gap-1 rounded border border-violet-300 bg-violet-50 px-2 py-1 text-xs font-medium text-violet-800 transition-colors hover:bg-violet-100 dark:border-violet-500/40 dark:bg-violet-500/15 dark:text-violet-200 dark:hover:bg-violet-500/25"
            >
              <Sparkles className="h-3 w-3" />
              <span>From Spec</span>
            </button>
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
          <button
            type="button"
            onClick={() => setUxDrawerOpen((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
              uxDrawerOpen
                ? 'border-emerald-400 bg-emerald-50 text-emerald-900 dark:border-emerald-500/50 dark:bg-emerald-500/15 dark:text-emerald-200'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
            title="Open Qt<T> Designer/UX Expert Pre-Layout & Post-Tidy pipeline"
          >
            <Wand2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>UX Expert · {liveUxScore}%</span>
          </button>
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

      {/* Collapsible Designer/UX Expert Pre & Post Pipeline Bar */}
      {uxDrawerOpen && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50/40 px-3 py-2 text-xs dark:border-emerald-500/30 dark:bg-emerald-950/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wide text-emerald-900 dark:text-emerald-200">
                Designer / UX Expert Pipeline
              </span>
              <span className="font-mono text-[10px] text-slate-600 dark:text-slate-400">
                Pre UI &amp; Sensors → Core → Post Lisp &amp; Handlers Tidy
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={uxBusy !== null}
                onClick={() => void handleRunUxPrePlan()}
                className="inline-flex items-center gap-1 rounded border border-sky-300 bg-white px-2 py-1 font-mono text-[10.5px] font-semibold text-sky-800 hover:bg-sky-50 disabled:opacity-50 dark:border-sky-500/40 dark:bg-[#0B0F17] dark:text-sky-300 dark:hover:bg-sky-500/10"
              >
                <Sparkles className="h-3 w-3" />
                {uxBusy === 'pre' ? 'Planning…' : '1. Pre Layout Plan'}
              </button>
              <button
                type="button"
                disabled={uxBusy !== null}
                onClick={() => void handleRunUxPostTidy()}
                className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 font-mono text-[10.5px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950"
              >
                <Wand2 className="h-3 w-3" />
                {uxBusy === 'post' ? 'Tidying…' : '2. Post Tidy Up'}
              </button>
              {uxUndoWidgets && (
                <button
                  type="button"
                  onClick={handleUndoUxTidy}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
                >
                  <Undo2 className="h-3 w-3" />
                  Undo
                </button>
              )}
              <button
                type="button"
                onClick={() => setUxDrawerOpen(false)}
                aria-label="Close UX Expert drawer"
                className="rounded p-1 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {(uxPlan || uxTidyReport) && (
            <div className="mt-2 grid gap-2 border-t border-emerald-200/70 pt-2 dark:border-emerald-500/20 md:grid-cols-2">
              {uxPlan && (
                <div className="rounded border border-slate-200 bg-white/90 p-2 dark:border-slate-800 dark:bg-[#0B0F17]">
                  <div className="mb-1 flex items-center justify-between font-mono text-[10px] font-bold uppercase text-sky-700 dark:text-sky-300">
                    <span>Pre Plan · {uxPlan.theme} ({uxPlan.density})</span>
                    <span className="font-normal text-slate-500 dark:text-slate-400">
                      {uxPlan.source === 'llm' ? uxPlan.model || 'ollama' : 'deterministic'}
                    </span>
                  </div>
                  <p className="text-[11px] leading-snug text-slate-700 dark:text-slate-300">
                    {uxPlan.rationale}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                    <span>Grid: {uxPlan.gridUnit}px</span>
                    <span>Margin: {uxPlan.safeMarginPx}px</span>
                    <span>Touch ≥ {uxPlan.minTouchHeight}px</span>
                    <span>Tabs: {uxPlan.useTabs ? uxPlan.recommendedTabs.join('/') : 'single'}</span>
                  </div>
                </div>
              )}

              {uxTidyReport && (
                <div className="rounded border border-slate-200 bg-white/90 p-2 dark:border-slate-800 dark:bg-[#0B0F17]">
                  <div className="mb-1 flex items-center justify-between font-mono text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                    <span>Post Tidy · UX {uxTidyReport.scoreBefore}% → {uxTidyReport.scoreAfter}%</span>
                    <span className="font-normal text-slate-500 dark:text-slate-400">
                      {uxTidyReport.source === 'llm' ? uxTidyReport.model || 'ollama' : 'deterministic'}
                    </span>
                  </div>
                  <p className="text-[11px] leading-snug text-slate-700 dark:text-slate-300">
                    {uxTidyReport.summary}
                  </p>
                  {uxTidyReport.actions.length > 0 && (
                    <ul className="mt-1 max-h-20 space-y-0.5 overflow-y-auto font-mono text-[10px] text-slate-600 dark:text-slate-400">
                      {uxTidyReport.actions.slice(0, 6).map((act, i) => (
                        <li key={`${act.widgetId}-${i}`}>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">[{act.kind}]</span>{' '}
                          {act.widgetId}: {act.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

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

          {activeContainerWidget && (
            <div className="flex items-center justify-between gap-1 rounded border border-sky-300/70 bg-sky-50 px-2 py-1 font-mono text-[10px] text-sky-900 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200">
              <span className="truncate">
                Insert → #{activeContainerWidget.id}
              </span>
              <button
                type="button"
                onClick={() => handleDrillIntoContainer(activeContainerWidget.parentId ?? null)}
                className="shrink-0 rounded bg-sky-600/15 px-1.5 py-0.5 text-[9.5px] font-semibold hover:bg-sky-600/25 dark:bg-sky-400/20"
              >
                ↑ Up
              </button>
            </div>
          )}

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

          {/* Quick Layout Components Strip */}
          <div className="flex flex-col gap-1 rounded border border-sky-200/70 bg-sky-50/50 p-1.5 dark:border-sky-500/25 dark:bg-sky-500/5">
            <span className="font-mono text-[9.5px] font-semibold uppercase tracking-wide text-sky-800 dark:text-sky-300">
              Layout Components
            </span>
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  { cls: 'QVBoxLayout', short: 'VBox' },
                  { cls: 'QHBoxLayout', short: 'HBox' },
                  { cls: 'QGridLayout', short: 'Grid' },
                  { cls: 'QTabWidget', short: 'Tabs' },
                  { cls: 'QStackedWidget', short: 'Stack' },
                  { cls: 'QGroupBox', short: 'Group' },
                  { cls: 'QScrollArea', short: 'Scroll' },
                  { cls: 'QSplitter', short: 'Split' },
                ] as const
              ).map((item) => (
                <button
                  key={item.cls}
                  type="button"
                  title={`Add ${item.cls}`}
                  onClick={() => handleAddElement(item.cls)}
                  className="rounded border border-sky-300/70 bg-white px-1 py-0.5 font-mono text-[9.5px] font-medium text-sky-800 transition-colors hover:bg-sky-100 dark:border-sky-500/35 dark:bg-[#0B0F17] dark:text-sky-200 dark:hover:bg-sky-500/20"
                >
                  +{item.short}
                </button>
              ))}
            </div>
          </div>

          {/* Category Filters */}
          <div className="flex flex-wrap items-center gap-1">
            {(['all', 'input', 'display', 'view', 'container', 'chrome', 'hardware', 'network'] as const).map((cat) => (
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

          <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-0.5 max-h-[380px] xl:max-h-none">
            {(
              [
                { id: 'inputs', title: 'Inputs', cats: ['input'] },
                { id: 'displays', title: 'Displays', cats: ['display'] },
                { id: 'views', title: 'Views', cats: ['view'] },
                { id: 'containers', title: 'Containers & Layouts', cats: ['container'] },
                { id: 'chrome', title: 'Chrome', cats: ['chrome'] },
                { id: 'hw_net', title: 'Hardware & Network', cats: ['hardware', 'network'] },
              ] as const
            ).map((grp) => {
              const items = filteredCatalog.filter((it) => (grp.cats as readonly string[]).includes(it.category));
              if (items.length === 0) return null;
              const isFiltering = paletteQuery.trim().length > 0 || categoryFilter !== 'all';
              const isCollapsed = !isFiltering && Boolean(collapsedGroups[grp.id]);
              return (
                <div key={grp.id} className="flex flex-col gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsedGroups((prev) => ({ ...prev, [grp.id]: !prev[grp.id] }))
                    }
                    className="flex items-center justify-between rounded bg-slate-100/90 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wide text-slate-600 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <span className="flex items-center gap-1">
                      <ChevronRight
                        className={`h-2.5 w-2.5 transition-transform ${isCollapsed ? '' : 'rotate-90'}`}
                      />
                      {grp.title}
                    </span>
                    <span className="tabular-nums opacity-75">{items.length}</span>
                  </button>
                  {!isCollapsed &&
                    items.map((item) => (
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
              );
            })}
          </div>
        </aside>

        {/* Center Cross-Platform Interactive Screen Canvas + HWA Recursive Container Scope */}
        <section className="flex min-w-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-200 px-2.5 py-1.5 dark:border-slate-800">
            <div className="flex min-w-0 items-center gap-1.5">
              <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                {activeTarget.label}
              </span>
              {staticLayout.maxDepth > 0 && (
                <span className="shrink-0 rounded bg-sky-50 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                  HWA depth {staticLayout.maxDepth} · 0 heap
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto">
              <button
                type="button"
                onClick={() => setShowFullPreview((v) => !v)}
                className={`inline-flex shrink-0 items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10.5px] font-medium transition-colors ${
                  showFullPreview
                    ? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-500/50 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-sky-400 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200'
                }`}
              >
                <Eye className="h-3 w-3" />
                <span>{showFullPreview ? 'Editing Scope' : 'Preview UI'}</span>
              </button>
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

          {/* HWA := (. HWA HWA[]) Recursive Breadcrumb Trail */}
          <nav
            aria-label="HWA Container Hierarchy"
            className="flex flex-wrap items-center justify-between gap-1.5 border-b border-slate-200 bg-slate-50/90 px-2.5 py-1 dark:border-slate-800 dark:bg-[#0B0F17]"
          >
            <div className="flex flex-wrap items-center gap-0.5 font-mono text-[10.5px]">
              <Layers className="mr-1 h-3 w-3 shrink-0 text-sky-600 dark:text-sky-400" />
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <div key={crumb.id ?? 'root'} className="flex items-center gap-0.5">
                    {idx > 0 && <ChevronRight className="h-3 w-3 text-slate-400" />}
                    <button
                      type="button"
                      onClick={() => handleDrillIntoContainer(crumb.id)}
                      className={`rounded px-1.5 py-0.5 transition-colors ${
                        isLast
                          ? 'bg-sky-600 font-semibold text-white dark:bg-sky-500 dark:text-slate-950'
                          : 'text-slate-600 hover:bg-slate-200 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {crumb.id ? `${crumb.qtClass} #${crumb.id}` : crumb.label}
                    </button>
                  </div>
                );
              })}
            </div>

            {activeContainerWidget && (
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[9.5px] text-slate-500 tabular-nums dark:text-slate-400">
                  {activeContainerEntry?.contentW}×{activeContainerEntry?.contentH}px static
                </span>
                <button
                  type="button"
                  onClick={() => handleDrillIntoContainer(activeContainerWidget.parentId ?? null)}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 font-mono text-[10px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <ArrowUp className="h-2.5 w-2.5" />
                  <span>Up One Level</span>
                </button>
              </div>
            )}
          </nav>

          {/* Optional Tab/Page switcher bar when drilled into QTabWidget or QStackedWidget */}
          {activeContainerWidget &&
            (activeContainerWidget.qtClass === 'QTabWidget' ||
              activeContainerWidget.qtClass === 'QStackedWidget') &&
            scopedWidgets.length > 0 && (
              <div className="flex items-center gap-1 border-b border-slate-200 bg-sky-50/60 px-2.5 py-1 font-mono text-[10px] dark:border-slate-800 dark:bg-sky-500/10">
                <span className="text-slate-500 dark:text-slate-400">Active page:</span>
                {scopedWidgets.map((child, idx) => {
                  const isAct = (activeContainerWidget.activeChildIdx ?? 0) === idx;
                  return (
                    <button
                      key={child.id}
                      type="button"
                      onClick={() =>
                        handleUpdateWidgetById(activeContainerWidget.id, { activeChildIdx: idx })
                      }
                      className={`rounded px-1.5 py-0.5 font-medium ${
                        isAct
                          ? 'bg-sky-600 text-white'
                          : 'bg-white text-slate-700 hover:bg-sky-100 dark:bg-slate-900 dark:text-slate-300'
                      }`}
                    >
                      {idx + 1}: {child.label || child.id}
                    </button>
                  );
                })}
              </div>
            )}

          <div
            className="flex min-h-[280px] flex-1 flex-col items-center justify-center gap-2 overflow-auto bg-slate-100/80 p-2.5 dark:bg-[#080C12]"
            onClick={() => {
              setSelectedId(null);
              setEditingId(null);
            }}
          >
            {showFullPreview ? (
              /* Full Composed Static ESP32 Preview Mode */
              <div
                onClick={(e) => e.stopPropagation()}
                className="flex flex-col items-center gap-2"
              >
                <div className="flex items-center gap-2 font-mono text-[10.5px] text-emerald-700 dark:text-emerald-300">
                  <span>
                    Composed Static ESP32 UI ({screenW}×{screenH} · {staticLayout.resolved.length} elements · {staticLayout.staticTableBytes}B static)
                  </span>
                </div>
                <div
                  className={`border-2 border-emerald-500/70 bg-slate-950 p-2.5 shadow-md ${
                    isRound ? 'rounded-full' : 'rounded-xl'
                  }`}
                >
                  <div
                    style={{
                      width: Math.round(canvasW * displayScale),
                      height: Math.round(canvasH * displayScale),
                    }}
                    className={`relative overflow-hidden ${isRound ? 'rounded-full ring-2 ring-slate-600/80' : 'rounded'} ${
                      config.profile === 'ssd1306_128' && !isExternalPlatform ? 'bg-[#031117]' : 'bg-[#060E1A]'
                    }`}
                  >
                    {staticLayout.resolved
                      .filter((entry) => entry.visible)
                      .map((entry) => {
                        const isPopulated = entry.isContainer && entry.directChildCount > 0;
                        const isHighlightedContainer = entry.widget.id === safeActiveContainerId;
                        const isTabWidget = entry.widget.qtClass === 'QTabWidget';
                        const tabTitles = isTabWidget
                          ? getTabTitlesForWidget(entry.widget, getDirectChildren(widgets, entry.widget.id))
                          : undefined;
                        return (
                          <div
                            key={entry.widget.id}
                            style={{
                              left: entry.absX * fitX * displayScale,
                              top: entry.absY * fitY * displayScale,
                              width: entry.absW * fitX * displayScale,
                              height: entry.absH * fitY * displayScale,
                            }}
                            className={`absolute overflow-hidden ${
                              isHighlightedContainer ? 'ring-2 ring-sky-400/90' : ''
                            } ${isPopulated && !isTabWidget ? 'pointer-events-none' : ''}`}
                          >
                            <QtWidgetFace
                              widget={entry.widget}
                              displayValue={liveDisplayValue}
                              compact={config.profile === 'ssd1306_128'}
                              hasNestedChildren={isPopulated}
                              nestedChildCount={entry.directChildCount}
                              tabTitles={tabTitles}
                              onSelectTabChild={
                                isTabWidget
                                  ? (idx) => {
                                      handleUpdateWidgetById(entry.widget.id, { activeChildIdx: idx });
                                      setSelectedId(entry.widget.id);
                                    }
                                  : undefined
                              }
                            />
                          </div>
                        );
                      })}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowFullPreview(false)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-[10.5px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  ← Return to Scoped Editor
                </button>
              </div>
            ) : (
              /* Scoped Interactive Editor (+ Live Mini Full-Screen Preview when drilled into a container) */
              <div className="flex flex-wrap items-center justify-center gap-3">
                <div className="flex flex-col items-center gap-1">
                  {activeContainerWidget && (
                    <div className="font-mono text-[10px] text-sky-700 dark:text-sky-300">
                      Editing inside {activeContainerWidget.qtClass} #{activeContainerWidget.id}
                      {activeContainerEntry?.isAutoLayout
                        ? ' (compile-time static auto-layout)'
                        : ' (framed static container)'}
                    </div>
                  )}
                  <div
                    className={`border-2 bg-slate-950 p-2.5 shadow-md ${
                      isDrilledIn
                        ? 'rounded-xl border-sky-500/80'
                        : isRound
                          ? 'rounded-full border-slate-700'
                          : 'rounded-xl border-slate-700'
                    }`}
                  >
                    <div
                      onPointerMove={handleCanvasPointerMove}
                      onPointerUp={handleCanvasPointerUp}
                      onPointerCancel={handleCanvasPointerUp}
                      onPointerLeave={handleCanvasPointerUp}
                      style={{
                        width: Math.round(scopeW * scopeScale),
                        height: Math.round(scopeH * scopeScale),
                        backgroundImage: snapGrid
                          ? 'linear-gradient(to right, rgba(56,189,248,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(56,189,248,0.08) 1px, transparent 1px)'
                          : undefined,
                        backgroundSize: snapGrid
                          ? `${Math.max(8, Math.round(16 * scopeScale))}px ${Math.max(8, Math.round(16 * scopeScale))}px`
                          : undefined,
                      }}
                      className={`relative overflow-hidden ${
                        !isDrilledIn && isRound ? 'rounded-full ring-2 ring-slate-600/80' : 'rounded'
                      } ${
                        config.profile === 'ssd1306_128' && !isExternalPlatform
                          ? 'bg-[#031117]'
                          : 'bg-[#060E1A]'
                      }`}
                    >
                      {!isDrilledIn && isRound && (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-[6%] rounded-full border border-dashed border-sky-400/35"
                        />
                      )}

                      {scopedWidgets.length === 0 ? (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center"
                        >
                          <div className="font-mono text-xs font-semibold text-sky-300">
                            {activeContainerWidget
                              ? `Empty ${activeContainerWidget.qtClass}`
                              : 'Blank () Canvas'}
                          </div>
                          <p className="text-[11px] leading-snug text-slate-400">
                            {activeContainerWidget
                              ? `Click elements on the left to statically place children inside #${activeContainerWidget.id}.`
                              : 'Click any mocless Qt<T> element on the left or start with a layout below.'}
                          </p>
                          <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                            {(activeContainerWidget
                              ? (['QLabel', 'QLCDNumber', 'QPushButton', 'QHBoxLayout'] as const)
                              : (['QVBoxLayout', 'QGridLayout', 'QLCDNumber', 'QPushButton'] as const)
                            ).map((cls) => (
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
                          {scopedWidgets.map((w) => {
                            const entry = staticLayout.byId[w.id];
                            if (!entry) return null;
                            const isSel = w.id === selectedId;
                            const isTarget = linkedTargetIdSet.has(w.id);
                            const isEditing = w.id === editingId;
                            const isChildContainer = entry.isContainer;
                            const hasHiddenTab = !entry.visible;
                            const widgetHandlers = getHandlersForWidget(handlers, w.id);

                            const relX = (entry.absX - scopeOriginX) * scopeFitX * scopeScale;
                            const relY = (entry.absY - scopeOriginY) * scopeFitY * scopeScale;
                            const relW = entry.absW * scopeFitX * scopeScale;
                            const relH = entry.absH * scopeFitY * scopeScale;

                            // Gather visible nested descendants inside this container for live miniature preview
                            const nestedDescendants =
                              isChildContainer && entry.directChildCount > 0
                                ? staticLayout.resolved.filter(
                                    (r) =>
                                      r.visible &&
                                      r.widget.id !== w.id &&
                                      r.pathIds.includes(w.id)
                                  )
                                : [];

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
                                  if (isChildContainer) {
                                    handleDrillIntoContainer(w.id);
                                  } else {
                                    setSelectedId(w.id);
                                    setEditingId(w.id);
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && !isEditing) {
                                    if (isChildContainer) handleDrillIntoContainer(w.id);
                                    else setEditingId(w.id);
                                  }
                                }}
                                style={{
                                  left: relX,
                                  top: relY,
                                  width: relW,
                                  height: relH,
                                }}
                                className={`absolute flex select-none items-center rounded-xs border transition-shadow ${
                                  hasHiddenTab ? 'opacity-25' : ''
                                } ${
                                  isEditing
                                    ? 'z-30 cursor-text'
                                    : activeContainerEntry?.isAutoLayout
                                      ? 'cursor-pointer'
                                      : 'cursor-grab active:cursor-grabbing'
                                } ${
                                  isSel
                                    ? 'z-20 border-sky-300 ring-2 ring-sky-400/70'
                                    : isTarget
                                      ? 'z-15 border-emerald-400 ring-2 ring-emerald-400/60'
                                      : isChildContainer
                                        ? 'z-10 border-sky-400/45 hover:border-sky-300'
                                        : 'z-10 border-white/15 hover:border-sky-300/60'
                                }`}
                              >
                                <div className="relative flex h-full w-full items-center overflow-hidden">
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
                                    <>
                                      <QtWidgetFace
                                        widget={w}
                                        displayValue={liveDisplayValue}
                                        compact={config.profile === 'ssd1306_128'}
                                        hasNestedChildren={nestedDescendants.length > 0}
                                        nestedChildCount={entry.directChildCount}
                                        tabTitles={
                                          w.qtClass === 'QTabWidget'
                                            ? getTabTitlesForWidget(w, getDirectChildren(widgets, w.id))
                                            : undefined
                                        }
                                        onSelectTabChild={
                                          w.qtClass === 'QTabWidget'
                                            ? (idx) => {
                                                handleUpdateWidgetById(w.id, { activeChildIdx: idx });
                                                setSelectedId(w.id);
                                              }
                                            : undefined
                                        }
                                      />
                                      {/* Live miniature static preview of nested children inside this container */}
                                      {nestedDescendants.length > 0 && (
                                        <div className="pointer-events-none absolute inset-0 overflow-hidden">
                                          {nestedDescendants.map((desc) => (
                                            <div
                                              key={desc.widget.id}
                                              style={{
                                                left: (desc.absX - entry.absX) * scopeFitX * scopeScale,
                                                top: (desc.absY - entry.absY) * scopeFitY * scopeScale,
                                                width: desc.absW * scopeFitX * scopeScale,
                                                height: desc.absH * scopeFitY * scopeScale,
                                              }}
                                              className="absolute overflow-hidden"
                                            >
                                              <QtWidgetFace
                                                widget={desc.widget}
                                                displayValue={liveDisplayValue}
                                                compact
                                                hasNestedChildren={
                                                  desc.isContainer && desc.directChildCount > 0
                                                }
                                                nestedChildCount={desc.directChildCount}
                                              />
                                            </div>
                                          ))}
                                        </div>
                                      )}
                                    </>
                                  )}
                                </div>

                                {/* Click-In Badge for any container widget (QVBoxLayout, QHBoxLayout, QGridLayout, QGroupBox, etc.) */}
                                {isChildContainer && !isEditing && (
                                  <button
                                    type="button"
                                    onPointerDown={(e) => e.stopPropagation()}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDrillIntoContainer(w.id);
                                    }}
                                    aria-label={`Open ${w.qtClass} ${w.id}`}
                                    title={`Click in to edit ${w.qtClass} #${w.id} (${entry.directChildCount} children)`}
                                    className="absolute top-0.5 right-0.5 z-30 inline-flex items-center gap-0.5 rounded bg-sky-600/95 px-1.5 py-0.5 font-mono text-[8.5px] font-semibold text-white shadow-sm hover:bg-sky-500"
                                  >
                                    <CornerDownRight className="h-2.5 w-2.5" />
                                    <span>Enter ({entry.directChildCount})</span>
                                  </button>
                                )}

                                {widgetHandlers.length > 0 && !isEditing && (
                                  <span
                                    title={`Linked handlers: ${widgetHandlers.map((h) => h.event).join(', ')}`}
                                    className="pointer-events-none absolute -top-1 -left-1 z-30 h-2.5 w-2.5 rounded-full border border-slate-950 bg-emerald-400"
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

                                {isSel && !isEditing && !activeContainerEntry?.isAutoLayout && (
                                  <div
                                    onPointerDown={(e) => handleResizePointerDown(e, w)}
                                    title="Drag to resize"
                                    className="absolute -right-1 -bottom-1 z-30 h-2.5 w-2.5 cursor-nwse-resize rounded-xs border border-slate-950 bg-sky-300"
                                  />
                                )}
                              </div>
                            );
                          })}

                          {/* SVG binding link connector between widgets visible in current scope */}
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
                                const srcEntry = staticLayout.byId[selected.id];
                                const tgtEntry = staticLayout.byId[lnk.targetId];
                                if (!srcEntry || !tgtEntry) return null;
                                if (
                                  (srcEntry.parentId ?? null) !== safeActiveContainerId ||
                                  (tgtEntry.parentId ?? null) !== safeActiveContainerId
                                ) {
                                  return null;
                                }
                                const sx =
                                  (srcEntry.absX - scopeOriginX + srcEntry.absW / 2) *
                                  scopeFitX *
                                  scopeScale;
                                const sy =
                                  (srcEntry.absY - scopeOriginY + srcEntry.absH / 2) *
                                  scopeFitY *
                                  scopeScale;
                                const tx =
                                  (tgtEntry.absX - scopeOriginX + tgtEntry.absW / 2) *
                                  scopeFitX *
                                  scopeScale;
                                const ty =
                                  (tgtEntry.absY - scopeOriginY + tgtEntry.absH / 2) *
                                  scopeFitY *
                                  scopeScale;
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
                </div>

                {/* Live Mini Composed Full-Screen Preview whenever drilled inside a container */}
                {activeContainerEntry && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="flex flex-col items-center gap-1 rounded-md border border-slate-200 bg-white/90 p-2 dark:border-slate-700 dark:bg-[#0F141F]"
                  >
                    <div className="flex w-full items-center justify-between gap-2 font-mono text-[9.5px] text-slate-600 dark:text-slate-300">
                      <span>Live ESP32 Preview</span>
                      <button
                        type="button"
                        onClick={() => setShowFullPreview(true)}
                        className="text-sky-600 hover:underline dark:text-sky-400"
                      >
                        Expand
                      </button>
                    </div>
                    {(() => {
                      const miniScale = Math.min(132 / screenW, 132 / screenH);
                      return (
                        <div
                          style={{
                            width: Math.round(screenW * miniScale),
                            height: Math.round(screenH * miniScale),
                          }}
                          className={`relative overflow-hidden border border-slate-700 bg-[#060E1A] ${
                            isRound ? 'rounded-full' : 'rounded-xs'
                          }`}
                        >
                          {staticLayout.resolved
                            .filter((entry) => entry.visible)
                            .map((entry) => {
                              const isPop = entry.isContainer && entry.directChildCount > 0;
                              const isCur = entry.widget.id === activeContainerEntry.widget.id;
                              return (
                                <div
                                  key={entry.widget.id}
                                  style={{
                                    left: entry.absX * miniScale,
                                    top: entry.absY * miniScale,
                                    width: entry.absW * miniScale,
                                    height: entry.absH * miniScale,
                                  }}
                                  className={`absolute overflow-hidden ${
                                    isCur ? 'z-20 ring-1 ring-sky-400' : ''
                                  }`}
                                >
                                  <QtWidgetFace
                                    widget={entry.widget}
                                    displayValue={liveDisplayValue}
                                    compact
                                    hasNestedChildren={isPop}
                                    nestedChildCount={entry.directChildCount}
                                  />
                                </div>
                              );
                            })}
                        </div>
                      );
                    })()}
                    <span className="font-mono text-[9px] text-slate-500 tabular-nums dark:text-slate-400">
                      {screenW}×{screenH} · {staticLayout.resolved.length} static
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
              {activeTarget.runtimeNotes}
            </div>
          </div>

          {scopedWidgets.length > 0 && (
            <div className="flex items-center gap-1 overflow-x-auto border-t border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-[#0B0F17]">
              <span className="mr-1 shrink-0 font-mono text-[9.5px] text-slate-500 dark:text-slate-400">
                {activeContainerWidget ? `In #${activeContainerWidget.id}:` : 'Root:'}
              </span>
              {scopedWidgets.map((w) => {
                const active = w.id === selectedId;
                const count = getHandlersForWidget(handlers, w.id).length;
                const kidCount = staticLayout.byId[w.id]?.directChildCount ?? 0;
                const isCont = isContainerQtClass(w.qtClass);
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(w.id);
                      setEditingId(null);
                    }}
                    onDoubleClick={() => {
                      if (isCont) handleDrillIntoContainer(w.id);
                    }}
                    className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                      active
                        ? 'border-sky-500 bg-sky-600 font-semibold text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {isCont && <FolderOpen className="h-2.5 w-2.5 opacity-80" />}
                    <span>{w.qtClass === 'QPushButton' ? w.label || w.id : w.id}</span>
                    {isCont && <span className="opacity-75">({kidCount})</span>}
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
            {inspected && (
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

          {inspected && selectedCompat ? (
            <div className="flex flex-col gap-2.5 text-xs">
              <div className="flex items-center justify-between gap-1">
                <span className="truncate font-mono text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                  {inspected.qtClass} · #{inspected.id}
                </span>
                {inspectedEntry && (
                  <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9.5px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    d{inspectedEntry.depth}
                  </span>
                )}
              </div>

              {/* Parent Container Link + Slot Order Controls (when nested inside a parent) */}
              {inspectedParentEntry && (
                <div className="flex items-center justify-between gap-1 rounded border border-sky-200 bg-sky-50/70 px-2 py-1 font-mono text-[10px] dark:border-sky-500/30 dark:bg-sky-500/10">
                  <button
                    type="button"
                    onClick={() => handleDrillIntoContainer(inspectedParentEntry.widget.id)}
                    className="truncate text-left text-sky-800 hover:underline dark:text-sky-300"
                  >
                    ↑ Parent: #{inspectedParentEntry.widget.id}
                  </button>
                  {inspectedParentEntry.isAutoLayout && (
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        aria-label={`Move ${inspected.id} up in parent layout`}
                        onClick={() => handleReorderChild(inspected.id, 'up')}
                        className="rounded border border-sky-300/70 bg-white p-0.5 text-sky-700 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-slate-900 dark:text-sky-300"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${inspected.id} down in parent layout`}
                        onClick={() => handleReorderChild(inspected.id, 'down')}
                        className="rounded border border-sky-300/70 bg-white p-0.5 text-sky-700 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-slate-900 dark:text-sky-300"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* HWA Container Scope Panel (for QVBoxLayout, QHBoxLayout, QGridLayout, QGroupBox, etc.) */}
              {isContainerQtClass(inspected.qtClass) && (
                <div className="flex flex-col gap-2 rounded-md border border-sky-300/70 bg-sky-50/70 p-2 dark:border-sky-500/40 dark:bg-sky-500/10">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[10.5px] font-semibold text-sky-900 dark:text-sky-200">
                      HWA Static Container
                    </span>
                    <span className="font-mono text-[9.5px] text-sky-700 tabular-nums dark:text-sky-300">
                      {inspectedDirectChildren.length} direct · {inspectedEntry?.descendantCount ?? 0} total
                    </span>
                  </div>

                  {safeActiveContainerId !== inspected.id ? (
                    <button
                      type="button"
                      onClick={() => handleDrillIntoContainer(inspected.id)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-md bg-sky-600 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-white transition-colors hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
                    >
                      <CornerDownRight className="h-3.5 w-3.5" />
                      <span>Click In &amp; Edit Children ({inspectedDirectChildren.length})</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleDrillIntoContainer(inspected.parentId ?? null)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-md border border-sky-400/60 bg-white px-2.5 py-1 font-mono text-[10.5px] font-semibold text-sky-800 hover:bg-sky-50 dark:bg-slate-900 dark:text-sky-200"
                    >
                      <ArrowUp className="h-3 w-3" />
                      <span>Exit to Parent Scope</span>
                    </button>
                  )}

                  {/* Static Compile-Time Layout Controls */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <label className="flex items-center justify-between gap-1 rounded border border-sky-200 bg-white px-2 py-1 dark:border-sky-500/30 dark:bg-[#0B0F17]">
                      <span className="font-mono text-[10px] text-slate-500">Pad</span>
                      <input
                        type="number"
                        min={0}
                        max={24}
                        value={inspected.layoutPadding ?? defaultPaddingForClass(inspected.qtClass)}
                        onChange={(e) =>
                          handleUpdateSelected({
                            layoutPadding: Math.max(0, Math.min(24, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-10 bg-transparent text-right font-mono text-[11px] text-slate-900 tabular-nums focus:outline-none dark:text-slate-100"
                      />
                    </label>
                    {isAutoLayoutQtClass(inspected.qtClass) &&
                      inspected.qtClass !== 'QTabWidget' &&
                      inspected.qtClass !== 'QStackedWidget' && (
                        <label className="flex items-center justify-between gap-1 rounded border border-sky-200 bg-white px-2 py-1 dark:border-sky-500/30 dark:bg-[#0B0F17]">
                          <span className="font-mono text-[10px] text-slate-500">Gap</span>
                          <input
                            type="number"
                            min={0}
                            max={20}
                            value={inspected.layoutGap ?? defaultGapForClass(inspected.qtClass)}
                            onChange={(e) =>
                              handleUpdateSelected({
                                layoutGap: Math.max(0, Math.min(20, Number(e.target.value) || 0)),
                              })
                            }
                            className="w-10 bg-transparent text-right font-mono text-[11px] text-slate-900 tabular-nums focus:outline-none dark:text-slate-100"
                          />
                        </label>
                      )}
                    {inspected.qtClass === 'QGridLayout' && (
                      <label className="col-span-2 flex items-center justify-between gap-1 rounded border border-sky-200 bg-white px-2 py-1 dark:border-sky-500/30 dark:bg-[#0B0F17]">
                        <span className="font-mono text-[10px] text-slate-500">Grid Columns</span>
                        <input
                          type="number"
                          min={1}
                          max={6}
                          value={inspected.layoutCols ?? 2}
                          onChange={(e) =>
                            handleUpdateSelected({
                              layoutCols: Math.max(1, Math.min(6, Number(e.target.value) || 2)),
                            })
                          }
                          className="w-10 bg-transparent text-right font-mono text-[11px] text-slate-900 tabular-nums focus:outline-none dark:text-slate-100"
                        />
                      </label>
                    )}
                  </div>

                  {/* Direct Children List / Tab Page Manager */}
                  {(inspected.qtClass === 'QTabWidget' || inspected.qtClass === 'QStackedWidget') && (
                    <div className="flex flex-col gap-1.5 rounded border border-violet-300/60 bg-white/80 p-1.5 dark:border-violet-500/35 dark:bg-[#0B0F17]">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[10px] font-semibold text-violet-800 dark:text-violet-300">
                          {inspected.qtClass === 'QTabWidget' ? 'Tab Pages' : 'Stacked Pages'} ({inspectedDirectChildren.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAddTabPage(inspected.id)}
                          className="inline-flex items-center gap-0.5 rounded bg-violet-600 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-white hover:bg-violet-700"
                        >
                          <Plus className="h-2.5 w-2.5" />
                          <span>Add Page</span>
                        </button>
                      </div>
                      {inspectedDirectChildren.length === 0 ? (
                        <span className="font-mono text-[9.5px] text-slate-500">
                          No pages yet — click Add Page to create a tab container.
                        </span>
                      ) : (
                        <div className="flex flex-col gap-1">
                          {inspectedDirectChildren.map((child, idx) => {
                            const isActivePage = (inspected.activeChildIdx ?? 0) === idx;
                            return (
                              <div
                                key={child.id}
                                className={`flex items-center gap-1 rounded border px-1 py-0.5 ${
                                  isActivePage
                                    ? 'border-violet-400 bg-violet-50 dark:border-violet-500/60 dark:bg-violet-500/15'
                                    : 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateWidgetById(inspected.id, { activeChildIdx: idx })
                                  }
                                  title="Activate tab page"
                                  className={`shrink-0 rounded px-1 py-0.5 font-mono text-[9px] font-bold ${
                                    isActivePage
                                      ? 'bg-violet-600 text-white'
                                      : 'bg-slate-200 text-slate-600 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  {idx + 1}
                                </button>
                                <input
                                  type="text"
                                  value={child.label}
                                  aria-label={`Tab ${idx + 1} title`}
                                  onChange={(e) =>
                                    handleUpdateWidgetById(child.id, { label: e.target.value })
                                  }
                                  className="min-w-0 flex-1 bg-transparent font-mono text-[10px] text-slate-900 focus:outline-none dark:text-slate-100"
                                />
                                <button
                                  type="button"
                                  title="Edit inside page"
                                  onClick={() => {
                                    handleUpdateWidgetById(inspected.id, { activeChildIdx: idx });
                                    handleDrillIntoContainer(child.id);
                                  }}
                                  className="rounded px-1 py-0.5 font-mono text-[9px] text-sky-700 hover:bg-sky-100 dark:text-sky-300 dark:hover:bg-sky-500/20"
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete page ${child.label}`}
                                  onClick={() => handleDeleteWidgetById(child.id)}
                                  className="rounded p-0.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15"
                                >
                                  <Trash2 className="h-2.5 w-2.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {inspectedDirectChildren.length > 0 &&
                    inspected.qtClass !== 'QTabWidget' &&
                    inspected.qtClass !== 'QStackedWidget' && (
                    <div className="flex flex-col gap-1">
                      <span className="font-mono text-[9.5px] text-slate-500 dark:text-slate-400">
                        Static Children Order:
                      </span>
                      {inspectedDirectChildren.map((child, idx) => (
                        <div
                          key={child.id}
                          className="flex items-center justify-between gap-1 rounded border border-slate-200 bg-white px-1.5 py-1 font-mono text-[10px] dark:border-slate-700 dark:bg-[#0B0F17]"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (isContainerQtClass(child.qtClass)) {
                                handleDrillIntoContainer(child.id);
                              } else {
                                setActiveContainerId(inspected.id);
                                setSelectedId(child.id);
                              }
                            }}
                            className="min-w-0 flex-1 truncate text-left text-slate-800 hover:text-sky-600 dark:text-slate-200 dark:hover:text-sky-300"
                          >
                            {idx + 1}. {child.qtClass === 'QPushButton' ? child.label : child.id}
                          </button>
                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              aria-label={`Move ${child.id} up`}
                              onClick={() => handleReorderChild(child.id, 'up')}
                              disabled={idx === 0}
                              className="rounded p-0.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                            >
                              <ArrowUp className="h-2.5 w-2.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Move ${child.id} down`}
                              onClick={() => handleReorderChild(child.id, 'down')}
                              disabled={idx === inspectedDirectChildren.length - 1}
                              className="rounded p-0.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30 dark:hover:bg-slate-800"
                            >
                              <ArrowDown className="h-2.5 w-2.5" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Remove ${child.id}`}
                              onClick={() => handleDeleteWidgetById(child.id)}
                              className="rounded p-0.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15"
                            >
                              <Trash2 className="h-2.5 w-2.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-[10px] text-slate-600 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-300">
                <div>{selectedCompat.cppStruct} · hwa: {selectedCompat.hwaSignal}</div>
                {inspectedEntry && (
                  <div className="mt-0.5 text-sky-700 tabular-nums dark:text-sky-300">
                    Static FB1: ({inspectedEntry.absX},{inspectedEntry.absY}) {inspectedEntry.absW}×{inspectedEntry.absH}px
                  </div>
                )}
                <div className="mt-0.5 text-emerald-700 dark:text-emerald-400">
                  ESP32 · Qt6 · POSIX · Mobile · WASM
                </div>
              </div>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Widget ID</span>
                <input
                  type="text"
                  value={inspected.id}
                  onChange={(e) => handleUpdateSelected({ id: e.target.value })}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Label</span>
                <input
                  type="text"
                  value={inspected.label}
                  onChange={(e) => handleUpdateSelected({ label: e.target.value })}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Value / Text</span>
                <input
                  type="text"
                  value={inspected.value}
                  onChange={(e) => handleUpdateSelected({ value: e.target.value })}
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Lisp Binding Action</span>
                <input
                  type="text"
                  value={inspected.action}
                  onChange={(e) => handleUpdateSelected({ action: e.target.value })}
                  placeholder="(+ 12 30)"
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </label>

              {(isHardwareQtClass(inspected.qtClass) || inspected.partId) && (() => {
                const pinAudit = validateWidgetPins(inspected.pins ?? []);
                return (
                  <div className="flex flex-col gap-1.5 rounded-md border border-amber-300/60 bg-amber-50/50 p-2 dark:border-amber-500/30 dark:bg-amber-500/5">
                    <div className="flex items-center justify-between text-[10.5px] font-semibold text-amber-800 dark:text-amber-300">
                      <span>CQNL Hardware Binding</span>
                      <span className="font-mono text-[9.5px]">{inspected.partId ?? 'custom'}</span>
                    </div>
                    <label className="flex flex-col gap-0.5">
                      <span className="text-[10px] text-slate-600 dark:text-slate-400">Safe GPIO Pins (comma-sep)</span>
                      <input
                        type="text"
                        value={(inspected.pins ?? []).join(', ')}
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
                          value={inspected.hwInterface ?? ''}
                          onChange={(e) => handleUpdateSelected({ hwInterface: e.target.value })}
                          className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                        />
                      </label>
                      <label className="flex flex-col gap-0.5">
                        <span className="text-[10px] text-slate-600 dark:text-slate-400">Unit</span>
                        <input
                          type="text"
                          value={inspected.unit ?? ''}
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
                          onClick={() => onOpenHandler?.(h.id, inspected.id)}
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
                    No Lisp handlers linked to #{inspected.id} yet.
                  </span>
                )}

                {onAttachHandler && (
                  <button
                    type="button"
                    onClick={() => onAttachHandler(inspected.id)}
                    className="mt-0.5 inline-flex items-center justify-center gap-1.5 rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] font-semibold text-sky-700 transition-colors hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300 dark:hover:bg-sky-500/25"
                  >
                    <Workflow className="h-3.5 w-3.5" />
                    <span>{selectedOutgoing.length > 0 ? 'Attach Another Handler' : 'Attach Handler / FSM'}</span>
                  </button>
                )}
              </div>

              {/* Parent Container Reparenting */}
              {(() => {
                const descendants = getDescendantIds(widgets, inspected.id);
                const candidateParents = widgets.filter(
                  (w) =>
                    isContainerQtClass(w.qtClass) &&
                    w.id !== inspected.id &&
                    !descendants.has(w.id)
                );
                return (
                  <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Container Parent
                    </span>
                    <select
                      aria-label="Container parent"
                      value={inspected.parentId ?? ''}
                      onChange={(e) =>
                        handleReparentWidget(inspected.id, e.target.value || null)
                      }
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                    >
                      <option value="">Root Screen ({screenW}×{screenH})</option>
                      {candidateParents.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.qtClass} · #{p.id}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })()}

              {/* Base Font Controls (size / bold / italic) */}
              {(() => {
                const effFont = getEffectiveBaseFont(inspected, config.profile === 'ssd1306_128');
                const badge = formatFontStyleBadge(inspected);
                const curSize = Math.round(effFont.fontSize);
                return (
                  <div className="flex flex-col gap-1.5 rounded-md border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-[#0B0F17]">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-700 dark:text-slate-200">
                        Base Font
                      </span>
                      <span className="font-mono text-[9.5px] text-slate-500 tabular-nums dark:text-slate-400">
                        {badge || `${curSize}px auto`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label="Decrease font size"
                        onClick={() =>
                          handleUpdateSelected({
                            fontSize: Math.max(MIN_QT_FONT_SIZE, curSize - 1),
                          })
                        }
                        className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        −
                      </button>
                      <input
                        type="number"
                        aria-label="Base font size"
                        min={MIN_QT_FONT_SIZE}
                        max={MAX_QT_FONT_SIZE}
                        value={curSize}
                        onChange={(e) =>
                          handleUpdateSelected({
                            fontSize: clampFontSize(Number(e.target.value) || curSize),
                          })
                        }
                        className="w-12 rounded border border-slate-200 bg-white px-1.5 py-1 text-center font-mono text-xs text-slate-900 tabular-nums focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        aria-label="Increase font size"
                        onClick={() =>
                          handleUpdateSelected({
                            fontSize: Math.min(MAX_QT_FONT_SIZE, curSize + 1),
                          })
                        }
                        className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        +
                      </button>
                      <button
                        type="button"
                        aria-label="Toggle bold font"
                        aria-pressed={effFont.fontBold}
                        onClick={() => handleUpdateSelected({ fontBold: !effFont.fontBold })}
                        className={`rounded border px-2.5 py-1 font-mono text-xs font-bold transition-colors ${
                          effFont.fontBold
                            ? 'border-sky-500 bg-sky-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                        }`}
                      >
                        B
                      </button>
                      <button
                        type="button"
                        aria-label="Toggle italic font"
                        aria-pressed={effFont.fontItalic}
                        onClick={() => handleUpdateSelected({ fontItalic: !effFont.fontItalic })}
                        className={`rounded border px-2.5 py-1 font-mono text-xs italic transition-colors ${
                          effFont.fontItalic
                            ? 'border-sky-500 bg-sky-600 text-white'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                        }`}
                      >
                        I
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1">
                        {[8, 10, 12, 16].map((sz) => (
                          <button
                            key={sz}
                            type="button"
                            onClick={() => handleUpdateSelected({ fontSize: sz })}
                            className={`rounded px-1.5 py-0.5 font-mono text-[9.5px] tabular-nums ${
                              curSize === sz
                                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                                : 'bg-slate-200/70 text-slate-600 hover:bg-slate-300 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {sz}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleApplyFontToAll({
                            fontSize: curSize,
                            fontBold: effFont.fontBold,
                            fontItalic: effFont.fontItalic,
                          })
                        }
                        className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[9.5px] text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                      >
                        Apply All
                      </button>
                    </div>
                  </div>
                );
              })()}

              {inspectedParentEntry?.isAutoLayout ? (
                <div className="flex flex-col gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-[10px] text-slate-600 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-400">
                  <div>
                    Auto-placed statically by {inspectedParentEntry.widget.qtClass} #{inspectedParentEntry.widget.id}.
                  </div>
                  {(inspectedParentEntry.widget.qtClass === 'QVBoxLayout' ||
                    inspectedParentEntry.widget.qtClass === 'QHBoxLayout' ||
                    inspectedParentEntry.widget.qtClass === 'QSplitter') && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="flex items-center justify-between gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 dark:border-slate-700 dark:bg-slate-900">
                        <span className="text-[9.5px] text-slate-500">Weight</span>
                        <input
                          type="number"
                          step="0.25"
                          min="0.25"
                          max="10"
                          value={inspected.layoutWeight ?? 1}
                          onChange={(e) =>
                            handleUpdateSelected({
                              layoutWeight: Math.max(0.25, Math.min(10, Number(e.target.value) || 1)),
                            })
                          }
                          className="w-10 bg-transparent text-right text-[10.5px] text-slate-900 tabular-nums focus:outline-none dark:text-slate-100"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-1 rounded border border-slate-200 bg-white px-1.5 py-0.5 dark:border-slate-700 dark:bg-slate-900">
                        <span className="text-[9.5px] text-slate-500">Fixed px</span>
                        <input
                          type="number"
                          min="0"
                          max={screenH}
                          placeholder="auto"
                          value={inspected.layoutFixedSize ?? ''}
                          onChange={(e) => {
                            const raw = e.target.value;
                            handleUpdateSelected({
                              layoutFixedSize: raw === '' ? undefined : Math.max(0, Math.min(screenH, Number(raw) || 0)) || undefined,
                            });
                          }}
                          className="w-10 bg-transparent text-right text-[10.5px] text-slate-900 tabular-nums focus:outline-none dark:text-slate-100"
                        />
                      </label>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  {(['x', 'y', 'w', 'h'] as const).map((k) => (
                    <label key={k} className="flex items-center justify-between gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 dark:border-slate-700 dark:bg-[#0B0F17]">
                      <span className="font-mono text-[11px] uppercase text-slate-500">{k}</span>
                      <input
                        type="number"
                        value={inspected[k]}
                        onChange={(e) => handleUpdateSelected({ [k]: Number(e.target.value) || 0 })}
                        className="w-12 bg-transparent text-right font-mono text-xs text-slate-900 tabular-nums focus:outline-none dark:text-slate-100"
                      />
                    </label>
                  ))}
                </div>
              )}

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
                        inspected.color === col ? 'border-slate-900 dark:border-white' : 'border-transparent'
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
