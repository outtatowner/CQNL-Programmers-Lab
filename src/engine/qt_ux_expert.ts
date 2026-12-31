/**
 * Qt<T> Designer/UX Expert Pipeline — pure deterministic + LLM merge helpers.
 *
 * Wraps UI & Sensors and Lisp & Handlers with two explicit passes:
 *   1. Pre-Pass (`ux_pre_layout`): runs BEFORE UI & Sensors synthesis to plan
 *      the visual hierarchy, screen density, safe margins, touch targets, tabs/
 *      containers, base font size, and ordered element/sensor inventory.
 *   2. Post-Pass (`ux_post_tidy`): runs AFTER Lisp & Handlers synthesis to tidy
 *      the working UI+UX model: clamps geometry inside display / round bezel,
 *      snaps to 4px grid, resolves sibling overlaps, enforces readable fonts and
 *      minimum touch target heights, harmonizes accent roles, trims verbose
 *      labels, and audits handler-to-widget wiring consistency.
 */

import { getEsp32Profile, type Esp32BoardConfig } from './esp32s3';
import type { QtLispHandler } from './lisp_handlers';
import {
  MAX_QT_FONT_SIZE,
  MIN_QT_FONT_SIZE,
  clampFontSize,
  clampWidgetToCircle,
  clampWidgetToScreen,
  type QtAccentColor,
  type QtCanvasWidget,
  type QtElementClass,
} from './qt_wysiwyg';

export type UxThemeKind =
  | 'compact_hud'
  | 'instrument'
  | 'multipage_console'
  | 'round_dial';

export type UxDensityKind = 'airy' | 'balanced' | 'dense';

export type UxElementRole = 'readout' | 'control' | 'status' | 'nav' | 'action';

export interface UxLayoutZone {
  id: 'header' | 'primary' | 'controls' | 'status';
  label: string;
  purpose: string;
  yRatio: number;
  heightRatio: number;
}

export interface UxPlannedElement {
  qtClass: QtElementClass;
  label: string;
  role: UxElementRole;
  priority: number;
  partId: string;
  accent: QtAccentColor;
}

export interface UxLayoutPlan {
  theme: UxThemeKind;
  density: UxDensityKind;
  useTabs: boolean;
  recommendedTabs: string[];
  gridUnit: number;
  safeMarginPx: number;
  minTouchHeight: number;
  baseFontSize: number;
  rationale: string;
  zones: UxLayoutZone[];
  elements: UxPlannedElement[];
  source: 'deterministic' | 'llm';
  model?: string;
}

export interface UxTidyAction {
  kind: 'bounds' | 'grid' | 'overlap' | 'touch' | 'font' | 'label' | 'accent' | 'wiring';
  widgetId: string;
  message: string;
}

export interface UxPostTidyResult {
  widgets: QtCanvasWidget[];
  scoreBefore: number;
  scoreAfter: number;
  changedCount: number;
  overlapFixes: number;
  boundsFixes: number;
  labelFixes: number;
  touchFixes: number;
  accentFixes: number;
  fontFixes: number;
  danglingHandlerIds: string[];
  unwiredInteractiveIds: string[];
  actions: UxTidyAction[];
  summary: string;
  source: 'deterministic' | 'llm';
  model?: string;
}

const VALID_ACCENTS = new Set<QtAccentColor>([
  'sky',
  'emerald',
  'violet',
  'amber',
  'rose',
  'slate',
]);

const VALID_ROLES = new Set<UxElementRole>([
  'readout',
  'control',
  'status',
  'nav',
  'action',
]);

const INTERACTIVE_CLASSES = new Set<string>([
  'QPushButton',
  'QSlider',
  'QDial',
  'QCheckBox',
  'QSwitch',
  'QComboBox',
  'QSpinBox',
  'QLineEdit',
]);

const CONTAINER_CLASSES = new Set<string>([
  'QVBoxLayout',
  'QHBoxLayout',
  'QGridLayout',
  'QTabWidget',
  'QStackedWidget',
  'QGroupBox',
  'QScrollArea',
  'QSplitter',
  'QFrame',
]);

function snapTo(val: number, grid: number): number {
  const g = Math.max(1, grid);
  return Math.round(val / g) * g;
}

function getScreenBounds(config: Esp32BoardConfig): {
  width: number;
  height: number;
  isRound: boolean;
  safeMargin: number;
  minTouchH: number;
  baseFont: number;
} {
  const meta = getEsp32Profile(config.profile);
  const width = meta.hasScreen ? meta.width : 240;
  const height = meta.hasScreen ? meta.height : 240;
  const isRound = config.profile === 'gc9a01_240' || config.profile === 'sh8601_466';
  const safeMargin = isRound ? Math.round(width * 0.12) : width <= 160 ? 4 : 8;
  const minTouchH = height <= 80 ? 16 : height >= 360 ? 34 : 28;
  const baseFont = height <= 80 ? 8 : width >= 320 ? 11 : 10;
  return { width, height, isRound, safeMargin, minTouchH, baseFont };
}

function clampForPanel(
  w: QtCanvasWidget,
  width: number,
  height: number,
  isRound: boolean
): QtCanvasWidget {
  return isRound ? clampWidgetToCircle(w, width) : clampWidgetToScreen(w, width, height);
}

function inferSemanticAccent(w: QtCanvasWidget): QtAccentColor {
  const text = `${w.label} ${w.value} ${w.action}`.toLowerCase();
  if (/reset|clear|stop|fault|err|panic|delete|cancel|halt/.test(text)) return 'rose';
  if (/warn|alert|limit|thresh|dial|tune|gain|set|trim|temp/.test(text)) return 'amber';
  if (/ok|live|start|run|ready|save|apply|on\b|bond|beacon|sync/.test(text)) return 'emerald';
  if (/tab|mode|menu|page|nav|spec|log|data|hist/.test(text)) return 'violet';
  if (w.qtClass === 'QPushButton' || w.qtClass === 'QLCDNumber' || w.qtClass === 'QProgressBar') {
    return 'sky';
  }
  return w.color || 'slate';
}

function trimLabel(raw: string, maxChars: number): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, Math.max(4, maxChars - 1)).trimEnd()}…`;
}

function isOverlapping(a: QtCanvasWidget, b: QtCanvasWidget): boolean {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return ox > 2 && oy > 2;
}

function isOutsideBounds(
  w: QtCanvasWidget,
  width: number,
  height: number,
  isRound: boolean
): boolean {
  if (w.x < 0 || w.y < 0 || w.x + w.w > width || w.y + w.h > height) return true;
  if (!isRound) return false;
  const cx = width / 2;
  const cy = height / 2;
  const maxR = Math.min(cx, cy) - 2;
  const corners = [
    [w.x, w.y],
    [w.x + w.w, w.y],
    [w.x, w.y + w.h],
    [w.x + w.w, w.y + w.h],
  ];
  return corners.some(([px, py]) => Math.hypot(px - cx, py - cy) > maxR);
}

/**
 * Computes a deterministic 0–100 UX health score for a flat/top-level Qt<T> widget list
 * paired with reactive handlers.
 */
export function scoreUxHealth(
  config: Esp32BoardConfig,
  widgets: ReadonlyArray<QtCanvasWidget>,
  handlers: ReadonlyArray<QtLispHandler> = []
): number {
  if (widgets.length === 0) return 60;
  const { width, height, isRound, minTouchH } = getScreenBounds(config);
  const topLeaf = widgets.filter((w) => !w.parentId && !CONTAINER_CLASSES.has(w.qtClass));
  const widgetIds = new Set(widgets.map((w) => w.id));
  const wiredIds = new Set(handlers.map((h) => h.widgetId));

  let score = 100;

  for (const w of topLeaf) {
    if (isOutsideBounds(w, width, height, isRound)) score -= 12;
    if (w.qtClass === 'QPushButton' && w.h < minTouchH) score -= 5;
    if (w.fontSize !== undefined && (w.fontSize < MIN_QT_FONT_SIZE || w.fontSize > MAX_QT_FONT_SIZE)) {
      score -= 4;
    }
    if (!w.label.trim() && !w.value.trim()) score -= 5;
    if (w.label.trim().length > (width <= 160 ? 12 : 20)) score -= 3;
    if (INTERACTIVE_CLASSES.has(w.qtClass) && !wiredIds.has(w.id) && !w.action.trim()) {
      score -= 4;
    }
  }

  for (let i = 0; i < topLeaf.length; i += 1) {
    for (let j = i + 1; j < topLeaf.length; j += 1) {
      if (isOverlapping(topLeaf[i], topLeaf[j])) score -= 10;
    }
  }

  for (const h of handlers) {
    if (h.widgetId && !widgetIds.has(h.widgetId)) score -= 8;
  }

  return Math.max(0, Math.min(100, Math.round(score)));
}

/**
 * Deterministic Pre-UI & Sensors Designer/UX Expert plan.
 * Analyses screen geometry, idea prompt, and any existing widgets to emit
 * a clean architectural blueprint before UI synthesis runs.
 */
export function buildDeterministicUxPrePlan(
  config: Esp32BoardConfig,
  ideaOrAppName: string,
  existingWidgets: ReadonlyArray<QtCanvasWidget> = []
): UxLayoutPlan {
  const { width, height, isRound, safeMargin, minTouchH, baseFont } = getScreenBounds(config);
  const lower = ideaOrAppName.toLowerCase();
  const hasManyControls =
    existingWidgets.length > 5 ||
    /dashboard|console|network|monitor|settings|multi|tabs|config|telemetry/.test(lower);
  const isOled = height <= 80;

  const theme: UxThemeKind = isRound
    ? 'round_dial'
    : isOled
      ? 'compact_hud'
      : hasManyControls
        ? 'multipage_console'
        : 'instrument';

  const density: UxDensityKind = isOled ? 'dense' : width >= 320 ? 'airy' : 'balanced';
  const useTabs = !isOled && !isRound && hasManyControls;
  const recommendedTabs = useTabs ? ['Live', 'Controls', 'Data'] : ['Main'];

  const zones: UxLayoutZone[] = isOled
    ? [
        { id: 'header', label: 'Top Strip', purpose: 'Title & live mode', yRatio: 0, heightRatio: 0.22 },
        { id: 'primary', label: 'Value', purpose: 'Primary readout', yRatio: 0.22, heightRatio: 0.52 },
        { id: 'status', label: 'Footer', purpose: 'Heartbeat / state', yRatio: 0.74, heightRatio: 0.26 },
      ]
    : [
        { id: 'header', label: 'Header', purpose: 'App title, state badge & safe nav', yRatio: 0, heightRatio: 0.16 },
        { id: 'primary', label: 'Primary Readout', purpose: 'High-contrast KPI / LCD / dial', yRatio: 0.16, heightRatio: 0.42 },
        { id: 'controls', label: 'Action Deck', purpose: 'Primary interactive buttons & sliders', yRatio: 0.58, heightRatio: 0.3 },
        { id: 'status', label: 'Status Bar', purpose: 'Fault, quorum & link feedback', yRatio: 0.88, heightRatio: 0.12 },
      ];

  const elements: UxPlannedElement[] =
    existingWidgets.length > 0
      ? existingWidgets.slice(0, 10).map((w, idx) => ({
          qtClass: w.qtClass,
          label: trimLabel(w.label || w.value || w.qtClass, width <= 160 ? 12 : 18) || w.qtClass,
          role:
            w.qtClass === 'QLCDNumber' || w.qtClass === 'QProgressBar'
              ? 'readout'
              : w.qtClass === 'QPushButton'
                ? 'action'
                : w.qtClass === 'QTabWidget'
                  ? 'nav'
                  : INTERACTIVE_CLASSES.has(w.qtClass)
                    ? 'control'
                    : 'status',
          priority: idx + 1,
          partId: w.partId ?? '',
          accent: inferSemanticAccent(w),
        }))
      : [
          { qtClass: 'QLabel', label: trimLabel(ideaOrAppName || 'App Status', 14), role: 'status', priority: 1, partId: '', accent: 'slate' },
          { qtClass: 'QLCDNumber', label: 'Reading', role: 'readout', priority: 2, partId: '', accent: 'emerald' },
          { qtClass: isRound ? 'QDial' : 'QSlider', label: 'Adjust', role: 'control', priority: 3, partId: 'potentiometer', accent: 'amber' },
          { qtClass: 'QPushButton', label: 'Apply', role: 'action', priority: 4, partId: 'push_button', accent: 'sky' },
          { qtClass: 'QPushButton', label: 'Reset', role: 'action', priority: 5, partId: '', accent: 'rose' },
        ];

  const rationale = isRound
    ? `Round ${width}×${height} dial: inset ${safeMargin}px safe-circle, keep primary readout centered, and cap labels short.`
    : isOled
      ? `Compact ${width}×${height} OLED: dense 3-band layout with ${baseFont}px text and minimal chrome.`
      : useTabs
        ? `Multi-page console (${width}×${height}): group controls under ${recommendedTabs.join(' / ')} tabs with ${minTouchH}px touch targets.`
        : `Balanced ${width}×${height} instrument: 4px grid, ${safeMargin}px margin, ${minTouchH}px min button height, clear semantic accents.`;

  return {
    theme,
    density,
    useTabs,
    recommendedTabs,
    gridUnit: 4,
    safeMarginPx: safeMargin,
    minTouchHeight: minTouchH,
    baseFontSize: baseFont,
    rationale,
    zones,
    elements,
    source: 'deterministic',
  };
}

/**
 * Merges LLM JSON from `mode: 'ux_pre_layout'` into a deterministic baseline plan.
 */
export function applyLlmUxPrePlan(
  raw: unknown,
  baseline: UxLayoutPlan,
  model?: string
): UxLayoutPlan {
  if (!raw || typeof raw !== 'object') return baseline;
  const obj = raw as Record<string, unknown>;
  const theme =
    obj.theme === 'compact_hud' ||
    obj.theme === 'instrument' ||
    obj.theme === 'multipage_console' ||
    obj.theme === 'round_dial'
      ? obj.theme
      : baseline.theme;
  const density =
    obj.density === 'airy' || obj.density === 'balanced' || obj.density === 'dense'
      ? obj.density
      : baseline.density;
  const useTabs = typeof obj.useTabs === 'boolean' ? obj.useTabs : baseline.useTabs;
  const recommendedTabs = Array.isArray(obj.recommendedTabs)
    ? obj.recommendedTabs
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => trimLabel(t, 14))
        .slice(0, 5)
    : baseline.recommendedTabs;
  const gridUnit =
    typeof obj.gridUnit === 'number' && Number.isFinite(obj.gridUnit)
      ? Math.max(2, Math.min(12, Math.round(obj.gridUnit)))
      : baseline.gridUnit;
  const safeMarginPx =
    typeof obj.safeMarginPx === 'number' && Number.isFinite(obj.safeMarginPx)
      ? Math.max(2, Math.min(48, Math.round(obj.safeMarginPx)))
      : baseline.safeMarginPx;
  const minTouchHeight =
    typeof obj.minTouchHeight === 'number' && Number.isFinite(obj.minTouchHeight)
      ? Math.max(16, Math.min(56, Math.round(obj.minTouchHeight)))
      : baseline.minTouchHeight;
  const baseFontSize =
    typeof obj.baseFontSize === 'number' && Number.isFinite(obj.baseFontSize)
      ? (clampFontSize(obj.baseFontSize) ?? baseline.baseFontSize)
      : baseline.baseFontSize;
  const rationale =
    typeof obj.rationale === 'string' && obj.rationale.trim()
      ? obj.rationale.trim().slice(0, 220)
      : baseline.rationale;

  const zones: UxLayoutZone[] = Array.isArray(obj.zones) && obj.zones.length > 0
    ? obj.zones
        .slice(0, 4)
        .map((z, idx) => {
          const zObj = (z ?? {}) as Record<string, unknown>;
          const id =
            zObj.id === 'header' || zObj.id === 'primary' || zObj.id === 'controls' || zObj.id === 'status'
              ? zObj.id
              : (['header', 'primary', 'controls', 'status'][idx] as UxLayoutZone['id']);
          return {
            id,
            label: typeof zObj.label === 'string' && zObj.label.trim() ? trimLabel(zObj.label, 18) : id,
            purpose: typeof zObj.purpose === 'string' ? zObj.purpose.trim().slice(0, 80) : '',
            yRatio: typeof zObj.yRatio === 'number' ? Math.max(0, Math.min(1, zObj.yRatio)) : idx * 0.25,
            heightRatio:
              typeof zObj.heightRatio === 'number'
                ? Math.max(0.08, Math.min(1, zObj.heightRatio))
                : 0.25,
          };
        })
    : baseline.zones;

  const elements: UxPlannedElement[] =
    Array.isArray(obj.elements) && obj.elements.length > 0
      ? obj.elements
          .slice(0, 14)
          .map((e, idx) => {
            const eObj = (e ?? {}) as Record<string, unknown>;
            const rawRole = typeof eObj.role === 'string' ? eObj.role : 'control';
            const rawAccent = typeof eObj.accent === 'string' ? eObj.accent : 'sky';
            return {
              qtClass:
                typeof eObj.qtClass === 'string' && eObj.qtClass.startsWith('Q')
                  ? (eObj.qtClass as QtElementClass)
                  : 'QLabel',
              label:
                typeof eObj.label === 'string' && eObj.label.trim()
                  ? trimLabel(eObj.label, 18)
                  : `Item ${idx + 1}`,
              role: VALID_ROLES.has(rawRole as UxElementRole)
                ? (rawRole as UxElementRole)
                : 'control',
              priority:
                typeof eObj.priority === 'number' && Number.isFinite(eObj.priority)
                  ? Math.max(1, Math.round(eObj.priority))
                  : idx + 1,
              partId: typeof eObj.partId === 'string' ? eObj.partId.trim() : '',
              accent: VALID_ACCENTS.has(rawAccent as QtAccentColor)
                ? (rawAccent as QtAccentColor)
                : 'sky',
            };
          })
      : baseline.elements;

  return {
    theme,
    density,
    useTabs,
    recommendedTabs: recommendedTabs.length > 0 ? recommendedTabs : baseline.recommendedTabs,
    gridUnit,
    safeMarginPx,
    minTouchHeight,
    baseFontSize,
    rationale,
    zones,
    elements,
    source: 'llm',
    model,
  };
}

/**
 * Formats a compact UX Pre-Plan summary string for injection into downstream
 * UI & Sensors LLM prompts.
 */
export function formatUxPlanSummary(plan: UxLayoutPlan): string {
  const zones = plan.zones.map((z) => `${z.id}:${z.label}(${Math.round(z.heightRatio * 100)}%)`).join(', ');
  const els = plan.elements
    .slice(0, 8)
    .map((e) => `${e.qtClass}("${e.label}"${e.partId ? `:${e.partId}` : ''})`)
    .join(', ');
  return [
    `theme=${plan.theme} density=${plan.density} useTabs=${plan.useTabs} grid=${plan.gridUnit}px margin=${plan.safeMarginPx}px minTouch=${plan.minTouchHeight}px font=${plan.baseFontSize}px`,
    `rationale: ${plan.rationale}`,
    `zones: ${zones}`,
    `elements: ${els}`,
  ].join('\n');
}

/**
 * Deterministic Post-Lisp & Handlers UX tidy-up pass.
 * Non-destructively fixes geometry, alignment, overlap, touch target heights,
 * font clamping, verbose labels, and reports wiring anomalies.
 */
export function runDeterministicUxPostTidy(
  config: Esp32BoardConfig,
  widgets: ReadonlyArray<QtCanvasWidget>,
  handlers: ReadonlyArray<QtLispHandler> = [],
  plan?: UxLayoutPlan | null
): UxPostTidyResult {
  const { width, height, isRound, safeMargin, minTouchH, baseFont } = getScreenBounds(config);
  const grid = plan?.gridUnit ?? 4;
  const targetTouchH = plan?.minTouchHeight ?? minTouchH;
  const targetMargin = plan?.safeMarginPx ?? safeMargin;
  const maxLabelChars = width <= 160 ? 12 : width <= 240 ? 16 : 22;

  const scoreBefore = scoreUxHealth(config, widgets, handlers);
  const actions: UxTidyAction[] = [];

  let overlapFixes = 0;
  let boundsFixes = 0;
  let labelFixes = 0;
  let touchFixes = 0;
  let accentFixes = 0;
  let fontFixes = 0;

  const widgetIds = new Set(widgets.map((w) => w.id));
  const wiredIds = new Set(handlers.map((h) => h.widgetId));
  const danglingHandlerIds = handlers
    .filter((h) => h.widgetId && !widgetIds.has(h.widgetId))
    .map((h) => h.id);
  const unwiredInteractiveIds = widgets
    .filter((w) => INTERACTIVE_CLASSES.has(w.qtClass) && !wiredIds.has(w.id) && !w.action.trim())
    .map((w) => w.id);

  // Pass 1: Normalize individual widget properties (label, font, touch, accent, grid, bounds)
  const next: QtCanvasWidget[] = widgets.map((orig) => {
    let w: QtCanvasWidget = { ...orig };

    // Clean & trim blank/verbose labels
    const cleanLabel = orig.label.replace(/\s+/g, ' ').trim();
    if (!cleanLabel && !orig.value.trim()) {
      w.label = orig.qtClass.replace(/^Q/, '');
      labelFixes += 1;
      actions.push({ kind: 'label', widgetId: w.id, message: `Added default label "${w.label}"` });
    } else if (cleanLabel.length > maxLabelChars && !CONTAINER_CLASSES.has(w.qtClass)) {
      const trimmed = trimLabel(cleanLabel, maxLabelChars);
      if (trimmed !== cleanLabel) {
        w.label = trimmed;
        labelFixes += 1;
        actions.push({ kind: 'label', widgetId: w.id, message: `Shortened label to "${trimmed}"` });
      }
    }

    // Clamp font size to legible range
    if (w.fontSize !== undefined) {
      const clamped = clampFontSize(w.fontSize);
      if (clamped !== w.fontSize) {
        w.fontSize = clamped;
        fontFixes += 1;
        actions.push({ kind: 'font', widgetId: w.id, message: `Clamped fontSize to ${clamped}px` });
      }
    } else if (orig.qtClass === 'QPushButton' || orig.qtClass === 'QLabel') {
      if (baseFont !== 10 && height <= 80) {
        w.fontSize = baseFont;
      }
    }

    // Only adjust top-level coordinates (nested children are positioned by their parent layout)
    if (!w.parentId) {
      // Touch target height for buttons on panels >= 120px tall
      if (w.qtClass === 'QPushButton' && w.h < targetTouchH && height >= 120) {
        w.h = Math.min(targetTouchH, Math.max(16, height - targetMargin * 2));
        touchFixes += 1;
        actions.push({
          kind: 'touch',
          widgetId: w.id,
          message: `Raised touch height to ${w.h}px`,
        });
      }

      // Snap coordinates & dimensions to grid
      const gx = snapTo(w.x, grid);
      const gy = snapTo(w.y, grid);
      const gw = Math.max(20, snapTo(w.w, grid));
      const gh = Math.max(14, snapTo(w.h, grid));
      if (gx !== w.x || gy !== w.y || gw !== w.w || gh !== w.h) {
        w.x = gx;
        w.y = gy;
        w.w = gw;
        w.h = gh;
      }

      // Clamp strictly inside screen / circular bezel
      const wasOut = isOutsideBounds(w, width, height, isRound);
      const clamped = clampForPanel(w, width, height, isRound);
      if (
        wasOut ||
        clamped.x !== w.x ||
        clamped.y !== w.y ||
        clamped.w !== w.w ||
        clamped.h !== w.h
      ) {
        w = clamped;
        if (wasOut) {
          boundsFixes += 1;
          actions.push({
            kind: 'bounds',
            widgetId: w.id,
            message: `Clamped inside ${width}×${height}${isRound ? ' round bezel' : ''}`,
          });
        }
      }
    }

    // Harmonize semantic accent when obvious mismatch (e.g. Reset not rose)
    if (!CONTAINER_CLASSES.has(w.qtClass)) {
      const semantic = inferSemanticAccent(w);
      const lowerLabel = w.label.toLowerCase();
      if (/reset|clear|stop|fault|halt/.test(lowerLabel) && w.color !== 'rose') {
        w.color = 'rose';
        accentFixes += 1;
        actions.push({ kind: 'accent', widgetId: w.id, message: 'Set semantic accent to rose (destructive/reset)' });
      } else if (!VALID_ACCENTS.has(w.color)) {
        w.color = semantic;
        accentFixes += 1;
      }
    }

    return w;
  });

  // Pass 2: Deterministic vertical reflow for overlapping top-level leaf siblings
  const topLeafIndices: number[] = [];
  for (let i = 0; i < next.length; i += 1) {
    const w = next[i];
    if (!w.parentId && !CONTAINER_CLASSES.has(w.qtClass)) {
      topLeafIndices.push(i);
    }
  }

  topLeafIndices.sort((ia, ib) => next[ia].y - next[ib].y || next[ia].x - next[ib].x);

  const placed: QtCanvasWidget[] = [];
  for (const idx of topLeafIndices) {
    let cur = next[idx];
    let moved = false;
    let attempts = 0;
    while (placed.some((p) => isOverlapping(cur, p)) && attempts < 12) {
      const blocker = placed.find((p) => isOverlapping(cur, p))!;
      const nextY = snapTo(blocker.y + blocker.h + Math.max(4, grid), grid);
      if (nextY + cur.h <= height) {
        cur = { ...cur, y: nextY };
      } else {
        // Wrap to next horizontal slot if panel bottom reached
        const nextX = snapTo(blocker.x + blocker.w + grid, grid);
        if (nextX + cur.w <= width) {
          cur = { ...cur, x: nextX, y: Math.min(cur.y, Math.max(0, height - cur.h)) };
        } else {
          // Shrink height slightly to fit remaining space cleanly
          const shrunkH = Math.max(18, cur.h - 6);
          cur = { ...cur, h: shrunkH, y: Math.max(0, height - shrunkH) };
        }
      }
      cur = clampForPanel(cur, width, height, isRound);
      moved = true;
      attempts += 1;
    }
    if (moved) {
      overlapFixes += 1;
      actions.push({
        kind: 'overlap',
        widgetId: cur.id,
        message: `Reflowed to (${cur.x},${cur.y}) to clear sibling overlap`,
      });
    }
    next[idx] = cur;
    placed.push(cur);
  }

  // Record wiring notices (non-destructive)
  for (const hid of danglingHandlerIds) {
    actions.push({
      kind: 'wiring',
      widgetId: hid,
      message: `Handler "${hid}" references a missing widget`,
    });
  }
  for (const wid of unwiredInteractiveIds.slice(0, 4)) {
    actions.push({
      kind: 'wiring',
      widgetId: wid,
      message: `Interactive widget "${wid}" has no Lisp handler or action yet`,
    });
  }

  const changedCount =
    overlapFixes + boundsFixes + labelFixes + touchFixes + accentFixes + fontFixes;
  const scoreAfter = scoreUxHealth(config, next, handlers);

  const summary =
    changedCount > 0
      ? `Tidied ${changedCount} item(s) (bounds ${boundsFixes}, overlap ${overlapFixes}, touch ${touchFixes}, label ${labelFixes}, accent ${accentFixes}, font ${fontFixes}). UX ${scoreBefore}% → ${scoreAfter}%.`
      : `Layout already clean on ${grid}px grid (UX ${scoreAfter}%).`;

  return {
    widgets: next,
    scoreBefore,
    scoreAfter,
    changedCount,
    overlapFixes,
    boundsFixes,
    labelFixes,
    touchFixes,
    accentFixes,
    fontFixes,
    danglingHandlerIds,
    unwiredInteractiveIds,
    actions,
    summary,
    source: 'deterministic',
  };
}

/**
 * Applies optional LLM `ux_post_tidy` widget suggestions on top of the deterministic
 * tidy result, then re-clamps strictly inside panel bounds so LLM output can never
 * break geometry.
 */
export function applyLlmUxPostTidy(
  raw: unknown,
  baseline: UxPostTidyResult,
  config: Esp32BoardConfig,
  handlers: ReadonlyArray<QtLispHandler> = [],
  model?: string
): UxPostTidyResult {
  if (!raw || typeof raw !== 'object') return baseline;
  const obj = raw as Record<string, unknown>;
  const { width, height, isRound } = getScreenBounds(config);

  const updates = Array.isArray(obj.widgetUpdates) ? obj.widgetUpdates : [];
  const updateMap = new Map<string, Record<string, unknown>>();
  for (const u of updates) {
    if (u && typeof u === 'object') {
      const uObj = u as Record<string, unknown>;
      if (typeof uObj.id === 'string' && uObj.id.trim()) {
        updateMap.set(uObj.id.trim(), uObj);
      }
    }
  }

  const extraActions: UxTidyAction[] = [];
  const mergedWidgets = baseline.widgets.map((w) => {
    const patch = updateMap.get(w.id);
    if (!patch) return w;
    let next: QtCanvasWidget = { ...w };
    if (typeof patch.label === 'string' && patch.label.trim()) {
      next.label = trimLabel(patch.label, width <= 160 ? 12 : 20);
    }
    if (typeof patch.color === 'string' && VALID_ACCENTS.has(patch.color as QtAccentColor)) {
      next.color = patch.color as QtAccentColor;
    }
    if (typeof patch.fontSize === 'number' && Number.isFinite(patch.fontSize)) {
      next.fontSize = clampFontSize(patch.fontSize);
    }
    if (!next.parentId) {
      if (typeof patch.x === 'number' && Number.isFinite(patch.x)) next.x = Math.round(patch.x);
      if (typeof patch.y === 'number' && Number.isFinite(patch.y)) next.y = Math.round(patch.y);
      if (typeof patch.w === 'number' && Number.isFinite(patch.w)) next.w = Math.max(20, Math.round(patch.w));
      if (typeof patch.h === 'number' && Number.isFinite(patch.h)) next.h = Math.max(14, Math.round(patch.h));
      next = clampForPanel(next, width, height, isRound);
    }
    extraActions.push({
      kind: 'accent',
      widgetId: w.id,
      message: `Refined by UX Expert (${model || 'ollama'})`,
    });
    return next;
  });

  const notes = Array.isArray(obj.notes)
    ? obj.notes.filter((n): n is string => typeof n === 'string' && n.trim().length > 0).slice(0, 6)
    : [];
  const scoreAfter = scoreUxHealth(config, mergedWidgets, handlers);
  const summary =
    typeof obj.summary === 'string' && obj.summary.trim()
      ? obj.summary.trim().slice(0, 220)
      : baseline.summary;

  return {
    ...baseline,
    widgets: mergedWidgets,
    scoreAfter,
    changedCount: baseline.changedCount + extraActions.length,
    actions: [
      ...baseline.actions,
      ...extraActions,
      ...notes.map((n) => ({ kind: 'label' as const, widgetId: 'ux', message: n.trim().slice(0, 120) })),
    ],
    summary,
    source: 'llm',
    model,
  };
}
