/**
 * Pure-logic Qt<T> Designer / UX Expert Pipeline Module.
 *
 * Wraps the generation pipeline with two dedicated ergonomics passes:
 *   1. Pre-UI (`ux_plan`): defines layout architecture, multi-page/tab flow,
 *      typography scale, spacing/tap targets, and domain element inventory
 *      BEFORE `ui_synthesize` places concrete Qt<T> widgets and sensor bindings.
 *   2. Post-Logic (`ux_polish`): performs a final tidy-up on the working
 *      UI + Lisp/Handlers model — clamping bounds (including round bezel safe-circles),
 *      resolving vertical sibling overlaps, tuning typography & tap ergonomics,
 *      cleaning overlong/truncated labels, and flagging unwired interactive controls.
 *
 * Zero DOM or Node-only imports so browser, server, and unit tests share one contract.
 */

import { getEsp32Profile, type Esp32BoardConfig } from './esp32s3';
import type { QtLispHandler } from './lisp_handlers';
import { clampFontSize, type QtCanvasWidget, type QtElementClass } from './qt_wysiwyg';
import type { UmlModel } from './uml_to_scheme';
import { truncateWordSafe, type AggregatedStoryAnnotations } from './uml_user_stories';

export type UxLayoutPattern =
  | 'single_screen'
  | 'tabbed_pages'
  | 'split_dashboard'
  | 'round_dial';

export interface UxPagePlan {
  name: string;
  purpose: string;
  primaryMetric?: string;
}

export interface UxTypographyPlan {
  headingSize: number;
  bodySize: number;
  metricSize: number;
  boldHeadings: boolean;
  italicHints: boolean;
}

export interface UxSpacingPlan {
  margin: number;
  gap: number;
  minTapHeight: number;
}

export interface UxElementPlan {
  role: 'title' | 'metric' | 'input' | 'action' | 'status' | 'nav' | 'sensor';
  qtClass: QtElementClass | string;
  label: string;
  page?: string;
  partId?: string;
  weight?: number;
  rationale: string;
}

export interface UxPlan {
  summary: string;
  layoutPattern: UxLayoutPattern;
  pages: UxPagePlan[];
  typography: UxTypographyPlan;
  spacing: UxSpacingPlan;
  elementPlan: UxElementPlan[];
  uxGuidelines: string[];
  source: 'llm' | 'deterministic';
  model?: string;
}

export interface UxPolishFinding {
  severity: 'error' | 'warn' | 'info';
  widgetId?: string;
  category: 'bounds' | 'overlap' | 'touch' | 'typography' | 'wiring' | 'label' | 'layout';
  message: string;
  actionTaken?: string;
}

export interface UxPolishReport {
  summary: string;
  score: number;
  appliedCount: number;
  findings: UxPolishFinding[];
  typographyAdjustments: number;
  boundsAdjustments: number;
  unwiredInteractiveIds: string[];
  source: 'llm' | 'deterministic';
  model?: string;
}

const INTERACTIVE_CLASSES = new Set<string>([
  'QPushButton',
  'QToolButton',
  'QSlider',
  'QDial',
  'QCheckBox',
  'QRadioButton',
  'QSpinBox',
  'QDoubleSpinBox',
  'QComboBox',
  'QHardwareButton',
  'QJoystickInput',
  'QPotentiometerDial',
]);

const TAP_CLASSES = new Set<string>([
  'QPushButton',
  'QToolButton',
  'QSlider',
  'QCheckBox',
  'QRadioButton',
  'QSpinBox',
  'QComboBox',
  'QHardwareButton',
]);

const HEADING_OR_METRIC_CLASSES = new Set<string>([
  'QLCDNumber',
  'QSevenSegDisplay',
]);

const ALLOWED_LAYOUT_PATTERNS = new Set<UxLayoutPattern>([
  'single_screen',
  'tabbed_pages',
  'split_dashboard',
  'round_dial',
]);

function clampInt(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

function safeInsetForProfile(config: Esp32BoardConfig): {
  width: number;
  height: number;
  insetX: number;
  insetY: number;
  isRound: boolean;
  isCompact: boolean;
} {
  const meta = getEsp32Profile(config.profile);
  const width = meta.hasScreen ? meta.width : 240;
  const height = meta.hasScreen ? meta.height : 240;
  const isRound = meta.shape === 'round';
  const isCompact = !meta.hasScreen || width <= 160 || height <= 100 || meta.bpp === 1;
  const insetX = isRound ? Math.round(width * 0.1) : isCompact ? 2 : 8;
  const insetY = isRound ? Math.round(height * 0.1) : isCompact ? 2 : 8;
  return { width, height, insetX, insetY, isRound, isCompact };
}

function isBoardGameModel(model: UmlModel): boolean {
  const hay = `${model.name} ${model.description} ${model.classes.map((c) => c.name).join(' ')}`;
  return /tic[\s-]?tac|board\s*game|connect\s*4|checkers|chess|pong|snake/i.test(hay);
}

/**
 * Produces a deterministic, profile-aware Designer/UX blueprint BEFORE `ui_synthesize`
 * creates widgets and sensor bindings.
 */
export function buildDeterministicUxPlan(
  model: UmlModel,
  config: Esp32BoardConfig,
  aggregated?: AggregatedStoryAnnotations
): UxPlan {
  const { width, height, insetX, isRound, isCompact } = safeInsetForProfile(config);
  const isGame = isBoardGameModel(model);
  const suggestedParts = aggregated?.suggestedPartIds ?? [];

  const layoutPattern: UxLayoutPattern = isRound
    ? 'round_dial'
    : isCompact
      ? 'single_screen'
      : isGame
        ? 'single_screen'
        : width >= 300 || suggestedParts.length >= 2
          ? 'tabbed_pages'
          : 'split_dashboard';

  const typography: UxTypographyPlan = {
    headingSize: isCompact ? 10 : isRound ? 12 : 13,
    bodySize: isCompact ? 8 : 10,
    metricSize: isCompact ? 12 : isRound ? 18 : 16,
    boldHeadings: true,
    italicHints: !isCompact,
  };

  const spacing: UxSpacingPlan = {
    margin: insetX,
    gap: isCompact ? 2 : 6,
    minTapHeight: isCompact ? 16 : 28,
  };

  const pages: UxPagePlan[] =
    layoutPattern === 'tabbed_pages'
      ? [
          { name: 'Live', purpose: 'Primary readout and live status', primaryMetric: 'State' },
          { name: 'Controls', purpose: 'User input controls and primary actions' },
          { name: 'Data', purpose: 'Saved 6NF facts and fault reset' },
        ]
      : [
          {
            name: 'Main',
            purpose: isGame ? 'Turn status, cell selector, board & primary actions' : 'Primary status, readout & controls',
            primaryMetric: isGame ? 'Turn' : 'Value',
          },
        ];

  const elementPlan: UxElementPlan[] = [];
  if (isGame) {
    elementPlan.push(
      {
        role: 'title',
        qtClass: 'QLabel',
        label: truncateWordSafe(model.name || 'Board Game', 18),
        page: 'Main',
        rationale: 'Anchors player orientation with a bold single-line title.',
      },
      {
        role: 'input',
        qtClass: 'QDial',
        label: 'Cell 0-8',
        page: 'Main',
        rationale: 'Maps rotary input directly onto 3x3 board cells 0–8.',
      },
      {
        role: 'action',
        qtClass: 'QPushButton',
        label: 'Place X/O',
        page: 'Main',
        rationale: 'Primary move action with comfortable tap target.',
      },
      {
        role: 'action',
        qtClass: 'QPushButton',
        label: 'Reset',
        page: 'Main',
        rationale: 'Explicit fail-safe reset back to PLAYER_X.',
      },
      {
        role: 'status',
        qtClass: 'QLabel',
        label: 'Board',
        page: 'Main',
        rationale: 'Renders turn and board state in crisp legible text.',
      }
    );
  } else {
    elementPlan.push(
      {
        role: 'title',
        qtClass: 'QLabel',
        label: truncateWordSafe(model.name || 'Control App', 18),
        page: pages[0].name,
        rationale: 'Single clear header identifying active app mode.',
      },
      {
        role: 'metric',
        qtClass: 'QLCDNumber',
        label: 'Reading',
        page: pages[0].name,
        partId: suggestedParts[0] ?? '',
        rationale: 'High-contrast primary numeric readout for immediate glanceability.',
      }
    );
    if (suggestedParts[1]) {
      elementPlan.push({
        role: 'sensor',
        qtClass: 'QProgressBar',
        label: 'Level',
        page: pages[0].name,
        partId: suggestedParts[1],
        rationale: 'Secondary normalized indicator keeps visual hierarchy balanced.',
      });
    }
    elementPlan.push(
      {
        role: 'action',
        qtClass: 'QPushButton',
        label: 'Apply',
        page: pages.length > 1 ? pages[1].name : pages[0].name,
        rationale: 'Single primary action wired to deterministic FSM transition.',
      },
      {
        role: 'action',
        qtClass: 'QPushButton',
        label: 'Reset',
        page: pages.length > 1 ? pages[pages.length - 1].name : pages[0].name,
        rationale: 'Fail-closed return to IDLE / FAULT_SAFE state.',
      }
    );
  }

  const qualiaNotes = (aggregated?.qualia ?? []).slice(0, 2);
  const uxGuidelines: string[] = [
    isRound
      ? `Keep all elements inside the ${insetX}px round bezel safe-circle inset.`
      : `Maintain ${spacing.margin}px outer margin and ${spacing.gap}px gap inside ${width}x${height}.`,
    `Use bold ${typography.headingSize}px headings, ${typography.metricSize}px primary metrics, and ${typography.bodySize}px body text.`,
    `Minimum interactive target height ${spacing.minTapHeight}px with concise 1–2 word labels.`,
    ...qualiaNotes.map((q) => `Qualia cue: ${truncateWordSafe(q, 54)}`),
  ];

  return {
    summary: `${layoutPattern.replace('_', ' ')} layout for ${width}x${height}${isRound ? ' round' : ''} with ${pages.length} page(s) and ${elementPlan.length} planned elements.`,
    layoutPattern,
    pages,
    typography,
    spacing,
    elementPlan,
    uxGuidelines,
    source: 'deterministic',
  };
}

/**
 * Normalizes an LLM `ux_plan` JSON payload safely against our deterministic fallback.
 */
export function normalizeLlmUxPlan(
  raw: unknown,
  fallback: UxPlan,
  modelLabel?: string
): UxPlan {
  if (!raw || typeof raw !== 'object') return fallback;
  const data = raw as Record<string, unknown>;

  const rawPattern = typeof data.layoutPattern === 'string' ? data.layoutPattern.trim() : '';
  const layoutPattern: UxLayoutPattern = ALLOWED_LAYOUT_PATTERNS.has(rawPattern as UxLayoutPattern)
    ? (rawPattern as UxLayoutPattern)
    : fallback.layoutPattern;

  const rawPages = Array.isArray(data.pages) ? data.pages : [];
  const pages: UxPagePlan[] = rawPages
    .slice(0, 4)
    .map((p) => {
      const po = (p ?? {}) as Record<string, unknown>;
      const name = truncateWordSafe(String(po.name ?? ''), 16);
      const purpose = truncateWordSafe(String(po.purpose ?? ''), 64);
      if (!name) return null;
      const page: UxPagePlan = {
        name,
        purpose: purpose || 'App view',
      };
      if (typeof po.primaryMetric === 'string' && po.primaryMetric.trim()) {
        page.primaryMetric = truncateWordSafe(po.primaryMetric, 18);
      }
      return page;
    })
    .filter((p): p is UxPagePlan => p !== null);

  const typoRaw = (data.typography ?? {}) as Record<string, unknown>;
  const typography: UxTypographyPlan = {
    headingSize: clampFontSize(Number(typoRaw.headingSize)) ?? fallback.typography.headingSize,
    bodySize: clampFontSize(Number(typoRaw.bodySize)) ?? fallback.typography.bodySize,
    metricSize: clampFontSize(Number(typoRaw.metricSize)) ?? fallback.typography.metricSize,
    boldHeadings:
      typeof typoRaw.boldHeadings === 'boolean'
        ? typoRaw.boldHeadings
        : fallback.typography.boldHeadings,
    italicHints:
      typeof typoRaw.italicHints === 'boolean'
        ? typoRaw.italicHints
        : fallback.typography.italicHints,
  };

  const spRaw = (data.spacing ?? {}) as Record<string, unknown>;
  const spacing: UxSpacingPlan = {
    margin: Number.isFinite(Number(spRaw.margin))
      ? clampInt(Number(spRaw.margin), 2, 32)
      : fallback.spacing.margin,
    gap: Number.isFinite(Number(spRaw.gap))
      ? clampInt(Number(spRaw.gap), 2, 20)
      : fallback.spacing.gap,
    minTapHeight: Number.isFinite(Number(spRaw.minTapHeight))
      ? clampInt(Number(spRaw.minTapHeight), 14, 56)
      : fallback.spacing.minTapHeight,
  };

  const allowedRoles = new Set<UxElementPlan['role']>([
    'title',
    'metric',
    'input',
    'action',
    'status',
    'nav',
    'sensor',
  ]);
  const rawEls = Array.isArray(data.elementPlan) ? data.elementPlan : [];
  const elementPlan: UxElementPlan[] = rawEls
    .slice(0, 10)
    .map((e) => {
      const eo = (e ?? {}) as Record<string, unknown>;
      const label = truncateWordSafe(String(eo.label ?? ''), 20);
      const qtClass = String(eo.qtClass ?? 'QLabel').trim() || 'QLabel';
      if (!label) return null;
      const roleRaw = String(eo.role ?? 'status').trim() as UxElementPlan['role'];
      const role: UxElementPlan['role'] = allowedRoles.has(roleRaw) ? roleRaw : 'status';
      const el: UxElementPlan = {
        role,
        qtClass,
        label,
        rationale: truncateWordSafe(String(eo.rationale ?? 'Supports primary user flow'), 72),
      };
      if (typeof eo.page === 'string' && eo.page.trim()) {
        el.page = truncateWordSafe(eo.page, 16);
      }
      if (typeof eo.partId === 'string' && eo.partId.trim()) {
        el.partId = eo.partId.trim();
      }
      if (typeof eo.weight === 'number' && Number.isFinite(eo.weight)) {
        el.weight = clampInt(eo.weight, 1, 6);
      }
      return el;
    })
    .filter((e): e is UxElementPlan => e !== null);

  const rawGuidelines = Array.isArray(data.uxGuidelines) ? data.uxGuidelines : [];
  const uxGuidelines = rawGuidelines
    .slice(0, 6)
    .map((g) => truncateWordSafe(String(g ?? ''), 84))
    .filter((g) => g.length > 0);

  return {
    summary:
      typeof data.summary === 'string' && data.summary.trim()
        ? truncateWordSafe(data.summary.trim(), 120)
        : fallback.summary,
    layoutPattern,
    pages: pages.length > 0 ? pages : fallback.pages,
    typography,
    spacing,
    elementPlan: elementPlan.length > 0 ? elementPlan : fallback.elementPlan,
    uxGuidelines: uxGuidelines.length > 0 ? uxGuidelines : fallback.uxGuidelines,
    source: 'llm',
    model: modelLabel,
  };
}

/**
 * Formats a compact Designer/UX blueprint digest for downstream LLM prompts.
 */
export function formatUxPlanDigest(plan: UxPlan): string {
  const pages = plan.pages.map((p) => `${p.name} (${p.purpose})`).join(' | ');
  const els = plan.elementPlan
    .map((e) => `${e.qtClass} "${e.label}" [${e.role}${e.partId ? ` · ${e.partId}` : ''}${e.page ? ` @${e.page}` : ''}]`)
    .join('; ');
  return [
    `UX LAYOUT: ${plan.layoutPattern} — ${plan.summary}`,
    `PAGES: ${pages}`,
    `TYPOGRAPHY: head ${plan.typography.headingSize}px${plan.typography.boldHeadings ? ' bold' : ''}, metric ${plan.typography.metricSize}px, body ${plan.typography.bodySize}px${plan.typography.italicHints ? ', hints italic' : ''}`,
    `SPACING: margin=${plan.spacing.margin}px gap=${plan.spacing.gap}px minTap=${plan.spacing.minTapHeight}px`,
    `ELEMENTS: ${els}`,
    plan.uxGuidelines.length > 0 ? `GUIDELINES: ${plan.uxGuidelines.join(' | ')}` : '',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 1100);
}

function rectsOverlap(a: QtCanvasWidget, b: QtCanvasWidget): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/**
 * Runs a deterministic post-logic UX tidy-up pass over the working UI + handlers model.
 */
export function applyDeterministicUxPolish(
  widgets: ReadonlyArray<QtCanvasWidget>,
  handlers: ReadonlyArray<QtLispHandler>,
  config: Esp32BoardConfig,
  plan?: UxPlan
): { widgets: QtCanvasWidget[]; report: UxPolishReport } {
  const { width, height, insetX, insetY, isCompact } = safeInsetForProfile(config);
  const gap = plan?.spacing.gap ?? (isCompact ? 2 : 6);
  const minTap = plan?.spacing.minTapHeight ?? (isCompact ? 16 : 28);
  const marginX = Math.min(insetX, Math.floor(width * 0.12));
  const marginY = Math.min(insetY, Math.floor(height * 0.12));

  const findings: UxPolishFinding[] = [];
  let boundsAdjustments = 0;
  let typographyAdjustments = 0;

  const wiredIds = new Set(handlers.map((h) => h.widgetId).filter(Boolean));
  const next: QtCanvasWidget[] = widgets.map((w) => {
    const out: QtCanvasWidget = { ...w };

    // 1. Label cleanup (never mid-word truncated or padded with stray whitespace)
    const cleanLabel = truncateWordSafe((out.label ?? '').replace(/\s+/g, ' ').trim(), isCompact ? 16 : 24);
    if (cleanLabel && cleanLabel !== out.label) {
      findings.push({
        severity: 'info',
        widgetId: out.id,
        category: 'label',
        message: `Tidied label "${out.label}" for display clarity.`,
        actionTaken: `Renamed to "${cleanLabel}".`,
      });
      out.label = cleanLabel;
    }

    // 2. Base font scale alignment (7..28px)
    const desiredSize = HEADING_OR_METRIC_CLASSES.has(out.qtClass)
      ? (plan?.typography.metricSize ?? (isCompact ? 12 : 16))
      : out.qtClass === 'QLabel' && out.y <= marginY + 24
        ? (plan?.typography.headingSize ?? (isCompact ? 10 : 12))
        : (plan?.typography.bodySize ?? (isCompact ? 8 : 10));
    const currentFont = clampFontSize(out.fontSize);
    if (currentFont === undefined) {
      out.fontSize = clampFontSize(desiredSize);
      typographyAdjustments += 1;
    } else if (currentFont !== out.fontSize) {
      out.fontSize = currentFont;
      typographyAdjustments += 1;
    }
    if (
      out.fontBold === undefined &&
      (HEADING_OR_METRIC_CLASSES.has(out.qtClass) ||
        (out.qtClass === 'QLabel' && out.y <= marginY + 24 && (plan?.typography.boldHeadings ?? true)))
    ) {
      out.fontBold = true;
      typographyAdjustments += 1;
    }
    if (
      out.fontItalic === undefined &&
      plan?.typography.italicHints &&
      out.qtClass === 'QLabel' &&
      out.y > marginY + 24 &&
      /hint|tip|note|status|ready/i.test(out.label)
    ) {
      out.fontItalic = true;
      typographyAdjustments += 1;
    }

    // 3. Bounds & minimum tap target ergonomics (for root widgets)
    if (!out.parentId) {
      const origX = out.x;
      const origY = out.y;
      const origW = out.w;
      const origH = out.h;

      const maxW = Math.max(24, width - marginX * 2);
      const maxH = Math.max(14, height - marginY * 2);
      out.w = clampInt(out.w, Math.min(36, maxW), maxW);
      const targetMinH = TAP_CLASSES.has(out.qtClass) ? Math.min(minTap, maxH) : 14;
      if (out.h < targetMinH) {
        out.h = targetMinH;
        findings.push({
          severity: 'info',
          widgetId: out.id,
          category: 'touch',
          message: `"${out.label}" tap height was ${origH}px.`,
          actionTaken: `Expanded height to ${out.h}px.`,
        });
      } else {
        out.h = clampInt(out.h, 14, maxH);
      }

      out.x = clampInt(out.x, marginX, Math.max(marginX, width - marginX - out.w));
      out.y = clampInt(out.y, marginY, Math.max(marginY, height - marginY - out.h));

      if (out.x !== origX || out.y !== origY || out.w !== origW || out.h !== origH) {
        boundsAdjustments += 1;
        if (origX < 0 || origY < 0 || origX + origW > width || origY + origH > height) {
          findings.push({
            severity: 'warn',
            widgetId: out.id,
            category: 'bounds',
            message: `"${out.label}" extended outside ${width}x${height} safe area.`,
            actionTaken: `Clamped to (${out.x},${out.y}) ${out.w}x${out.h}.`,
          });
        }
      }
    }

    return out;
  });

  // 4. Resolve overlaps among root widgets deterministically (stable reading order)
  const rootIndices = next
    .map((w, idx) => ({ w, idx }))
    .filter(({ w }) => !w.parentId)
    .sort((a, b) => a.w.y - b.w.y || a.w.x - b.w.x);

  for (let i = 1; i < rootIndices.length; i += 1) {
    const cur = next[rootIndices[i].idx];
    for (let j = 0; j < i; j += 1) {
      const prev = next[rootIndices[j].idx];
      if (!rectsOverlap(prev, cur)) continue;
      // Only reflow if nudging fits inside safe vertical bounds
      const candidateY = prev.y + prev.h + gap;
      if (candidateY + cur.h <= height - marginY) {
        cur.y = candidateY;
        boundsAdjustments += 1;
        findings.push({
          severity: 'warn',
          widgetId: cur.id,
          category: 'overlap',
          message: `"${cur.label}" overlapped "${prev.label}".`,
          actionTaken: `Reflowed downward to y=${cur.y}.`,
        });
      } else {
        findings.push({
          severity: 'warn',
          widgetId: cur.id,
          category: 'overlap',
          message: `"${cur.label}" still crowds "${prev.label}" inside ${height}px height.`,
        });
      }
    }
  }

  // 5. Wiring audit against working Lisp handlers
  const unwiredInteractiveIds: string[] = [];
  for (const w of next) {
    if (INTERACTIVE_CLASSES.has(w.qtClass) && !wiredIds.has(w.id)) {
      unwiredInteractiveIds.push(w.id);
      findings.push({
        severity: 'warn',
        widgetId: w.id,
        category: 'wiring',
        message: `Interactive ${w.qtClass} "${w.label}" has no attached Lisp handler yet.`,
      });
    }
  }

  const warnCount = findings.filter((f) => f.severity === 'warn').length;
  const errCount = findings.filter((f) => f.severity === 'error').length;
  const score = Math.max(40, Math.min(100, 100 - errCount * 15 - warnCount * 6));
  const appliedCount = boundsAdjustments + typographyAdjustments;

  return {
    widgets: next,
    report: {
      summary: `UX tidy ${score}% · ${appliedCount} adjustment(s) (${boundsAdjustments} bounds/spacing, ${typographyAdjustments} font)${unwiredInteractiveIds.length > 0 ? ` · ${unwiredInteractiveIds.length} unwired control(s)` : ''}.`,
      score,
      appliedCount,
      findings,
      typographyAdjustments,
      boundsAdjustments,
      unwiredInteractiveIds,
      source: 'deterministic',
    },
  };
}

/**
 * Merges an LLM `ux_polish` pass onto the working widgets & deterministic baseline report.
 * Always clamps coordinates to screen bounds, font sizes to 7..28px, and preserves valid partIds.
 */
export function applyLlmUxPolish(
  raw: unknown,
  widgets: ReadonlyArray<QtCanvasWidget>,
  handlers: ReadonlyArray<QtLispHandler>,
  config: Esp32BoardConfig,
  baseline: UxPolishReport,
  modelLabel?: string
): { widgets: QtCanvasWidget[]; report: UxPolishReport } {
  if (!raw || typeof raw !== 'object') {
    return { widgets: widgets.map((w) => ({ ...w })), report: baseline };
  }
  const data = raw as Record<string, unknown>;
  const { width, height, insetX, insetY, isCompact } = safeInsetForProfile(config);
  const marginX = Math.min(insetX, Math.floor(width * 0.12));
  const marginY = Math.min(insetY, Math.floor(height * 0.12));

  const rawFixes = Array.isArray(data.widgetFixes) ? data.widgetFixes : [];
  const next = widgets.map((w) => ({ ...w }));
  let extraApplied = 0;

  for (const fixRaw of rawFixes.slice(0, 16)) {
    const f = (fixRaw ?? {}) as Record<string, unknown>;
    const targetId = String(f.widgetId ?? '').trim();
    const target = next.find((w) => w.id === targetId);
    if (!target) continue;

    let touched = false;
    if (typeof f.w === 'number' && Number.isFinite(f.w)) {
      const wMax = Math.max(24, width - marginX * 2);
      target.w = clampInt(f.w, Math.min(36, wMax), wMax);
      touched = true;
    }
    if (typeof f.h === 'number' && Number.isFinite(f.h)) {
      const hMax = Math.max(14, height - marginY * 2);
      target.h = clampInt(f.h, 14, hMax);
      touched = true;
    }
    if (typeof f.x === 'number' && Number.isFinite(f.x)) {
      target.x = clampInt(f.x, marginX, Math.max(marginX, width - marginX - target.w));
      touched = true;
    }
    if (typeof f.y === 'number' && Number.isFinite(f.y)) {
      target.y = clampInt(f.y, marginY, Math.max(marginY, height - marginY - target.h));
      touched = true;
    }
    if (typeof f.label === 'string' && f.label.trim()) {
      target.label = truncateWordSafe(f.label.trim(), isCompact ? 16 : 24);
      touched = true;
    }
    if (typeof f.fontSize === 'number' && Number.isFinite(f.fontSize)) {
      target.fontSize = clampFontSize(f.fontSize);
      touched = true;
    }
    if (typeof f.fontBold === 'boolean') {
      target.fontBold = f.fontBold;
      touched = true;
    }
    if (typeof f.fontItalic === 'boolean') {
      target.fontItalic = f.fontItalic;
      touched = true;
    }
    if (typeof f.layoutWeight === 'number' && Number.isFinite(f.layoutWeight)) {
      target.layoutWeight = clampInt(f.layoutWeight, 1, 6);
      touched = true;
    }
    if (touched) extraApplied += 1;
  }

  // Re-verify bounds/overlaps cleanly after LLM tweaks
  const wiredIds = new Set(handlers.map((h) => h.widgetId).filter(Boolean));
  const unwiredInteractiveIds = next
    .filter((w) => INTERACTIVE_CLASSES.has(w.qtClass) && !wiredIds.has(w.id))
    .map((w) => w.id);

  const rawFindings = Array.isArray(data.findings) ? data.findings : [];
  const llmFindings: UxPolishFinding[] = rawFindings.slice(0, 10).map((item) => {
    const o = (item ?? {}) as Record<string, unknown>;
    const sev = o.severity === 'error' || o.severity === 'warn' ? o.severity : 'info';
    const catRaw = String(o.category ?? 'layout');
    const category: UxPolishFinding['category'] =
      catRaw === 'bounds' ||
      catRaw === 'overlap' ||
      catRaw === 'touch' ||
      catRaw === 'typography' ||
      catRaw === 'wiring' ||
      catRaw === 'label' ||
      catRaw === 'layout'
        ? catRaw
        : 'layout';
    return {
      severity: sev,
      widgetId: typeof o.widgetId === 'string' && o.widgetId.trim() ? o.widgetId.trim() : undefined,
      category,
      message: truncateWordSafe(String(o.message ?? 'UX refinement applied'), 100),
      actionTaken:
        typeof o.actionTaken === 'string' && o.actionTaken.trim()
          ? truncateWordSafe(o.actionTaken.trim(), 80)
          : undefined,
    };
  });

  const score =
    typeof data.score === 'number' && Number.isFinite(data.score)
      ? clampInt(data.score, 0, 100)
      : baseline.score;

  return {
    widgets: next,
    report: {
      summary:
        typeof data.summary === 'string' && data.summary.trim()
          ? truncateWordSafe(data.summary.trim(), 120)
          : baseline.summary,
      score,
      appliedCount: baseline.appliedCount + extraApplied,
      findings: llmFindings.length > 0 ? llmFindings : baseline.findings,
      typographyAdjustments: baseline.typographyAdjustments,
      boundsAdjustments: baseline.boundsAdjustments + extraApplied,
      unwiredInteractiveIds,
      source: 'llm',
      model: modelLabel,
    },
  };
}
