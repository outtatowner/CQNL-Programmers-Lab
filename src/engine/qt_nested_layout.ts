/**
 * Recursive Static ESP32 Layout Engine
 *
 * Implements compile-time container nesting for:
 *   HWA := (. HWA HWA[])  &&  HWA := (. asm (. lisp ()))
 *
 * Because ESP32 microcontrollers target deterministic static UIs with zero
 * runtime heap allocation (0 malloc / 0 dynamic flexbox layout passes at run
 * time), this engine resolves arbitrary container hierarchies (QVBoxLayout,
 * QHBoxLayout, QGridLayout, QGroupBox, QFrame, QTabWidget, QStackedWidget,
 * QSplitter, QScrollArea, QDialog) into exact integer pixel rectangles
 * (absX, absY, absW, absH) at design & code-generation time.
 */

import { getEsp32Profile, type Esp32DisplayProfile } from './esp32s3';
import type { QtCanvasWidget, QtElementClass } from './qt_wysiwyg';

export const MAX_NESTING_DEPTH = 8;

export const AUTO_LAYOUT_QT_CLASSES: ReadonlyArray<QtElementClass> = [
  'QVBoxLayout',
  'QHBoxLayout',
  'QGridLayout',
  'QSplitter',
  'QTabWidget',
  'QStackedWidget',
];

export const FRAME_CONTAINER_QT_CLASSES: ReadonlyArray<QtElementClass> = [
  'QGroupBox',
  'QFrame',
  'QScrollArea',
  'QDialog',
];

export const CONTAINER_QT_CLASSES: ReadonlyArray<QtElementClass> = [
  ...AUTO_LAYOUT_QT_CLASSES,
  ...FRAME_CONTAINER_QT_CLASSES,
];

const CONTAINER_SET = new Set<string>(CONTAINER_QT_CLASSES);
const AUTO_LAYOUT_SET = new Set<string>(AUTO_LAYOUT_QT_CLASSES);

export function isContainerQtClass(qtClass: QtElementClass | string): boolean {
  return CONTAINER_SET.has(qtClass);
}

export function isAutoLayoutQtClass(qtClass: QtElementClass | string): boolean {
  return AUTO_LAYOUT_SET.has(qtClass);
}

export interface ContainerInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export function getContainerContentInsets(
  qtClass: QtElementClass,
  paddingOverride?: number
): ContainerInsets {
  const pad = Math.max(0, Math.min(24, Math.round(paddingOverride ?? defaultPaddingForClass(qtClass))));
  switch (qtClass) {
    case 'QGroupBox':
      return { top: Math.max(14, pad + 11), right: pad, bottom: pad, left: pad };
    case 'QDialog':
      return { top: Math.max(16, pad + 13), right: pad, bottom: pad, left: pad };
    case 'QTabWidget':
      return { top: Math.max(18, pad + 15), right: pad, bottom: pad, left: pad };
    case 'QScrollArea':
      return { top: pad, right: pad + 6, bottom: pad, left: pad };
    default:
      return { top: pad, right: pad, bottom: pad, left: pad };
  }
}

export function defaultPaddingForClass(qtClass: QtElementClass): number {
  switch (qtClass) {
    case 'QVBoxLayout':
    case 'QHBoxLayout':
    case 'QGridLayout':
      return 3;
    case 'QGroupBox':
    case 'QFrame':
    case 'QDialog':
    case 'QScrollArea':
    case 'QTabWidget':
    case 'QStackedWidget':
      return 4;
    case 'QSplitter':
      return 2;
    default:
      return 0;
  }
}

export function defaultGapForClass(qtClass: QtElementClass): number {
  switch (qtClass) {
    case 'QVBoxLayout':
    case 'QHBoxLayout':
    case 'QGridLayout':
      return 4;
    case 'QSplitter':
      return 4;
    default:
      return 0;
  }
}

export interface ResolvedStaticWidget {
  widget: QtCanvasWidget;
  absX: number;
  absY: number;
  absW: number;
  absH: number;
  contentX: number;
  contentY: number;
  contentW: number;
  contentH: number;
  depth: number;
  parentId: string | null;
  pathIds: string[];
  visible: boolean;
  isContainer: boolean;
  isAutoLayout: boolean;
  directChildCount: number;
  descendantCount: number;
  slotIndex: number;
}

export interface StaticLayoutSummary {
  /** Pre-order traversal: every parent appears strictly before its children. */
  resolved: ResolvedStaticWidget[];
  byId: Record<string, ResolvedStaticWidget>;
  maxDepth: number;
  containerCount: number;
  leafCount: number;
  /** Exact static flash/SRAM bytes for QtFb1Widget CQNL_UI_WIDGETS[] (48B each, 0 heap). */
  staticTableBytes: number;
}

export interface BreadcrumbItem {
  id: string | null;
  label: string;
  qtClass: string;
  depth: number;
}

/**
 * Returns direct children of `parentId` (or root-level widgets when `parentId === null`).
 * Orphan widgets whose `parentId` does not match any existing container are treated as root.
 */
export function getDirectChildren(
  widgets: ReadonlyArray<QtCanvasWidget>,
  parentId: string | null
): QtCanvasWidget[] {
  const validContainerIds = new Set<string>();
  for (const w of widgets) {
    if (isContainerQtClass(w.qtClass)) {
      validContainerIds.add(w.id);
    }
  }
  if (parentId === null) {
    return widgets.filter((w) => !w.parentId || !validContainerIds.has(w.parentId) || w.parentId === w.id);
  }
  return widgets.filter((w) => w.parentId === parentId && w.id !== parentId);
}

/**
 * Cycle-safe set of all descendant widget IDs beneath `rootId`.
 */
export function getDescendantIds(
  widgets: ReadonlyArray<QtCanvasWidget>,
  rootId: string
): Set<string> {
  const out = new Set<string>();
  const queue: string[] = [rootId];
  const visited = new Set<string>([rootId]);

  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const w of widgets) {
      if (w.parentId === current && !visited.has(w.id)) {
        visited.add(w.id);
        out.add(w.id);
        queue.push(w.id);
      }
    }
  }
  return out;
}

/**
 * Removes `widgetId` along with all of its nested descendants.
 */
export function deleteWidgetCascade(
  widgets: ReadonlyArray<QtCanvasWidget>,
  widgetId: string
): QtCanvasWidget[] {
  const descendants = getDescendantIds(widgets, widgetId);
  descendants.add(widgetId);
  return widgets.filter((w) => !descendants.has(w.id));
}

/**
 * Renames `oldId` to `newId` and updates `parentId` references on all direct children.
 */
export function renameWidgetIdCascade(
  widgets: ReadonlyArray<QtCanvasWidget>,
  oldId: string,
  newId: string
): QtCanvasWidget[] {
  if (!newId || oldId === newId) return [...widgets];
  return widgets.map((w) => {
    if (w.id === oldId) {
      return { ...w, id: newId };
    }
    if (w.parentId === oldId) {
      return { ...w, parentId: newId };
    }
    return w;
  });
}

/**
 * Moves a child up or down among its siblings inside the same container (`parentId`).
 */
export function reorderSiblingInContainer(
  widgets: ReadonlyArray<QtCanvasWidget>,
  widgetId: string,
  direction: 'up' | 'down'
): QtCanvasWidget[] {
  const target = widgets.find((w) => w.id === widgetId);
  if (!target) return [...widgets];
  const parentKey = target.parentId ?? null;

  const siblingIndices: number[] = [];
  widgets.forEach((w, idx) => {
    if ((w.parentId ?? null) === parentKey) {
      siblingIndices.push(idx);
    }
  });

  const pos = siblingIndices.findIndex((idx) => widgets[idx].id === widgetId);
  if (pos < 0) return [...widgets];
  const swapPos = direction === 'up' ? pos - 1 : pos + 1;
  if (swapPos < 0 || swapPos >= siblingIndices.length) return [...widgets];

  const a = siblingIndices[pos];
  const b = siblingIndices[swapPos];
  const next = [...widgets];
  const tmp = next[a];
  next[a] = next[b];
  next[b] = tmp;
  return next;
}

/**
 * Builds the clickable breadcrumb trail from Root down to `activeContainerId`.
 */
export function getContainerBreadcrumbs(
  widgets: ReadonlyArray<QtCanvasWidget>,
  activeContainerId: string | null,
  rootLabel = 'Root Screen'
): BreadcrumbItem[] {
  const trail: BreadcrumbItem[] = [
    { id: null, label: rootLabel, qtClass: 'HWA::Root', depth: 0 },
  ];
  if (!activeContainerId) return trail;

  const byId = new Map<string, QtCanvasWidget>();
  for (const w of widgets) byId.set(w.id, w);

  const chain: QtCanvasWidget[] = [];
  const seen = new Set<string>();
  let cursor = byId.get(activeContainerId);
  while (cursor && !seen.has(cursor.id) && chain.length < MAX_NESTING_DEPTH) {
    seen.add(cursor.id);
    chain.unshift(cursor);
    cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined;
  }

  chain.forEach((node, idx) => {
    trail.push({
      id: node.id,
      label: node.label || node.id,
      qtClass: node.qtClass,
      depth: idx + 1,
    });
  });

  return trail;
}

/**
 * Splits `totalSpan` into `count` integer segments with `gap` pixels between
 * consecutive segments, distributing remainder pixels evenly from the first
 * slot so segments fill `totalSpan` cleanly without overflowing.
 */
function splitStaticSpan(totalSpan: number, count: number, gap: number): Array<{ offset: number; size: number }> {
  if (count <= 0) return [];
  const safeSpan = Math.max(count, Math.floor(totalSpan));
  const maxGap = count > 1 ? Math.floor((safeSpan - count) / (count - 1)) : 0;
  const effGap = Math.max(0, Math.min(gap, maxGap));
  const available = Math.max(count, safeSpan - effGap * (count - 1));
  const base = Math.floor(available / count);
  let remainder = available - base * count;

  const slots: Array<{ offset: number; size: number }> = [];
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    const extra = remainder > 0 ? 1 : 0;
    if (remainder > 0) remainder--;
    const size = Math.max(1, base + extra);
    slots.push({ offset: cursor, size });
    cursor += size + effGap;
  }
  return slots;
}

/**
 * Deterministic compile-time static layout solver for ESP32 Qt<T> trees.
 * Guarantees integer coordinates strictly bounded by `[0..screenW] x [0..screenH]`.
 */
export function resolveStaticLayout(
  widgets: ReadonlyArray<QtCanvasWidget>,
  screenW: number,
  screenH: number
): StaticLayoutSummary {
  const safeScreenW = Math.max(16, Math.round(screenW));
  const safeScreenH = Math.max(16, Math.round(screenH));

  const validContainers = new Set<string>();
  for (const w of widgets) {
    if (isContainerQtClass(w.qtClass)) {
      validContainers.add(w.id);
    }
  }

  // Group children by parentId (null = root)
  const childrenByParent = new Map<string | null, QtCanvasWidget[]>();
  const pushChild = (key: string | null, w: QtCanvasWidget) => {
    const arr = childrenByParent.get(key);
    if (arr) arr.push(w);
    else childrenByParent.set(key, [w]);
  };

  for (const w of widgets) {
    const parentKey =
      w.parentId && w.parentId !== w.id && validContainers.has(w.parentId) ? w.parentId : null;
    pushChild(parentKey, w);
  }

  // Precompute descendant counts safely
  const descendantCountMap = new Map<string, number>();
  const countDescendants = (id: string, stack: Set<string>): number => {
    if (descendantCountMap.has(id)) return descendantCountMap.get(id)!;
    const kids = childrenByParent.get(id) ?? [];
    let total = 0;
    for (const k of kids) {
      if (stack.has(k.id)) continue;
      stack.add(k.id);
      total += 1 + countDescendants(k.id, stack);
      stack.delete(k.id);
    }
    descendantCountMap.set(id, total);
    return total;
  };
  for (const w of widgets) {
    countDescendants(w.id, new Set([w.id]));
  }

  const resolved: ResolvedStaticWidget[] = [];
  const byId: Record<string, ResolvedStaticWidget> = {};
  const visited = new Set<string>();
  let maxDepth = 0;
  let containerCount = 0;
  let leafCount = 0;

  const clampRect = (
    x: number,
    y: number,
    w: number,
    h: number,
    boundX: number,
    boundY: number,
    boundW: number,
    boundH: number
  ) => {
    const cw = Math.max(4, Math.min(Math.round(w), Math.max(4, boundW)));
    const ch = Math.max(4, Math.min(Math.round(h), Math.max(4, boundH)));
    const cx = Math.max(boundX, Math.min(Math.round(x), boundX + Math.max(0, boundW - cw)));
    const cy = Math.max(boundY, Math.min(Math.round(y), boundY + Math.max(0, boundH - ch)));
    return { x: cx, y: cy, w: cw, h: ch };
  };

  const visitNode = (
    w: QtCanvasWidget,
    rect: { x: number; y: number; w: number; h: number },
    depth: number,
    parentId: string | null,
    ancestorIds: string[],
    visible: boolean,
    slotIndex: number
  ) => {
    if (visited.has(w.id) || depth > MAX_NESTING_DEPTH) return;
    visited.add(w.id);

    const isContainer = isContainerQtClass(w.qtClass);
    const isAutoLayout = isAutoLayoutQtClass(w.qtClass);
    const insets = isContainer
      ? getContainerContentInsets(w.qtClass, w.layoutPadding)
      : { top: 0, right: 0, bottom: 0, left: 0 };

    const contentX = Math.min(rect.x + insets.left, rect.x + rect.w - 4);
    const contentY = Math.min(rect.y + insets.top, rect.y + rect.h - 4);
    const contentW = Math.max(4, rect.w - insets.left - insets.right);
    const contentH = Math.max(4, rect.h - insets.top - insets.bottom);

    const directChildren = isContainer ? childrenByParent.get(w.id) ?? [] : [];
    const pathIds = [...ancestorIds, w.id];

    const entry: ResolvedStaticWidget = {
      widget: w,
      absX: rect.x,
      absY: rect.y,
      absW: rect.w,
      absH: rect.h,
      contentX,
      contentY,
      contentW,
      contentH,
      depth,
      parentId,
      pathIds,
      visible,
      isContainer,
      isAutoLayout,
      directChildCount: directChildren.length,
      descendantCount: descendantCountMap.get(w.id) ?? 0,
      slotIndex,
    };

    resolved.push(entry);
    byId[w.id] = entry;
    if (depth > maxDepth) maxDepth = depth;
    if (isContainer) containerCount++;
    else leafCount++;

    if (!isContainer || directChildren.length === 0) return;

    const gap = Math.max(0, Math.min(20, Math.round(w.layoutGap ?? defaultGapForClass(w.qtClass))));

    if (w.qtClass === 'QVBoxLayout') {
      // Optional proportional height hints using child.h when children are containers vs leaf bars
      const slots = splitStaticSpan(contentH, directChildren.length, gap);
      directChildren.forEach((child, i) => {
        const slot = slots[i];
        const childRect = {
          x: contentX,
          y: contentY + slot.offset,
          w: contentW,
          h: slot.size,
        };
        visitNode(child, childRect, depth + 1, w.id, pathIds, visible, i);
      });
    } else if (w.qtClass === 'QHBoxLayout') {
      const slots = splitStaticSpan(contentW, directChildren.length, gap);
      directChildren.forEach((child, i) => {
        const slot = slots[i];
        const childRect = {
          x: contentX + slot.offset,
          y: contentY,
          w: slot.size,
          h: contentH,
        };
        visitNode(child, childRect, depth + 1, w.id, pathIds, visible, i);
      });
    } else if (w.qtClass === 'QGridLayout') {
      const cols = Math.max(1, Math.min(6, Math.round(w.layoutCols ?? 2)));
      const rows = Math.max(1, Math.ceil(directChildren.length / cols));
      const colSlots = splitStaticSpan(contentW, cols, gap);
      const rowSlots = splitStaticSpan(contentH, rows, gap);
      directChildren.forEach((child, i) => {
        const r = Math.floor(i / cols);
        const c = i % cols;
        const childRect = {
          x: contentX + colSlots[c].offset,
          y: contentY + rowSlots[r].offset,
          w: colSlots[c].size,
          h: rowSlots[r].size,
        };
        visitNode(child, childRect, depth + 1, w.id, pathIds, visible, i);
      });
    } else if (w.qtClass === 'QSplitter') {
      const isVertical = contentH > contentW * 1.15;
      const slots = splitStaticSpan(isVertical ? contentH : contentW, directChildren.length, gap);
      directChildren.forEach((child, i) => {
        const slot = slots[i];
        const childRect = isVertical
          ? { x: contentX, y: contentY + slot.offset, w: contentW, h: slot.size }
          : { x: contentX + slot.offset, y: contentY, w: slot.size, h: contentH };
        visitNode(child, childRect, depth + 1, w.id, pathIds, visible, i);
      });
    } else if (w.qtClass === 'QTabWidget' || w.qtClass === 'QStackedWidget') {
      const activeIdx = Math.max(
        0,
        Math.min(directChildren.length - 1, Math.round(w.activeChildIdx ?? 0))
      );
      directChildren.forEach((child, i) => {
        const childRect = {
          x: contentX,
          y: contentY,
          w: contentW,
          h: contentH,
        };
        visitNode(child, childRect, depth + 1, w.id, pathIds, visible && i === activeIdx, i);
      });
    } else {
      // Framed free-form container (QGroupBox, QFrame, QScrollArea, QDialog):
      // child.x / child.y are container-local coordinates inside contentW x contentH.
      directChildren.forEach((child, i) => {
        const clamped = clampRect(
          contentX + child.x,
          contentY + child.y,
          child.w,
          child.h,
          contentX,
          contentY,
          contentW,
          contentH
        );
        visitNode(child, clamped, depth + 1, w.id, pathIds, visible, i);
      });
    }
  };

  const rootWidgets = childrenByParent.get(null) ?? [];
  rootWidgets.forEach((w, idx) => {
    const clamped = clampRect(w.x, w.y, w.w, w.h, 0, 0, safeScreenW, safeScreenH);
    visitNode(w, clamped, 0, null, [], true, idx);
  });

  // Safety sweep: if a cycle prevented any widget from being visited, attach it at root
  for (const w of widgets) {
    if (!visited.has(w.id)) {
      const clamped = clampRect(w.x, w.y, w.w, w.h, 0, 0, safeScreenW, safeScreenH);
      visitNode(w, clamped, 0, null, [], true, resolved.length);
    }
  }

  return {
    resolved,
    byId,
    maxDepth,
    containerCount,
    leafCount,
    staticTableBytes: resolved.length * 48,
  };
}

/**
 * Formats the nested widget hierarchy as an explicit recursive HWA S-expression:
 *   HWA := (. HWA HWA[])
 */
export function formatHwaHierarchySexpr(
  widgets: ReadonlyArray<QtCanvasWidget>,
  screenW: number,
  screenH: number
): string {
  const layout = resolveStaticLayout(widgets, screenW, screenH);
  const childrenMap = new Map<string | null, ResolvedStaticWidget[]>();
  for (const entry of layout.resolved) {
    const arr = childrenMap.get(entry.parentId);
    if (arr) arr.push(entry);
    else childrenMap.set(entry.parentId, [entry]);
  }

  const renderNode = (entry: ResolvedStaticWidget, indent: number): string => {
    const pad = '  '.repeat(indent);
    const kids = childrenMap.get(entry.widget.id) ?? [];
    const rectTag = `${entry.absX} ${entry.absY} ${entry.absW} ${entry.absH}`;
    if (kids.length === 0) {
      return `${pad}(. (${entry.widget.qtClass} ${entry.widget.id} ${rectTag}) ())`;
    }
    const kidLines = kids.map((k) => renderNode(k, indent + 1)).join('\n');
    return `${pad}(. (${entry.widget.qtClass} ${entry.widget.id} ${rectTag})\n${kidLines})`;
  };

  const roots = childrenMap.get(null) ?? [];
  if (roots.length === 0) {
    return '(. HWA::Root ())';
  }
  const rootLines = roots.map((r) => renderNode(r, 1)).join('\n');
  return `(. HWA::Root\n${rootLines})`;
}

/**
 * Creates a ready-to-explore multi-level static ESP32 dashboard preset:
 *   Root Screen
 *     └─ QVBoxLayout #vbox_root
 *          ├─ QHBoxLayout #hbox_header   (QLabel + QStatusLed)
 *          ├─ QGridLayout #grid_metrics  (QLCDNumber, QProgressBar, QThermistorSensor, QDial)
 *          └─ QHBoxLayout #hbox_controls (QPushButton Sample + QPushButton Reset)
 */
export function createNestedDashboardPreset(profile: Esp32DisplayProfile): QtCanvasWidget[] {
  const meta = getEsp32Profile(profile);
  const W = meta.width;
  const H = meta.height;

  // For circular GC9A01 display, inset comfortably inside the inscribed square
  const isRound = meta.shape === 'round';
  const insetX = isRound ? Math.round(W * 0.14) : Math.min(6, Math.round(W * 0.03));
  const insetY = isRound ? Math.round(H * 0.14) : Math.min(6, Math.round(H * 0.03));
  const rootW = Math.max(80, W - insetX * 2);
  const rootH = Math.max(48, H - insetY * 2);

  if (W <= 130) {
    // Compact 128x64 OLED: 2-tier nested QVBoxLayout -> header QHBoxLayout + metrics QHBoxLayout
    return [
      {
        id: 'vbox_root',
        qtClass: 'QVBoxLayout',
        label: 'OLED Root VBox',
        x: 2,
        y: 2,
        w: W - 4,
        h: H - 4,
        action: '(hwa vbox_root)',
        value: '',
        color: 'sky',
        layoutPadding: 2,
        layoutGap: 2,
      },
      {
        id: 'hbox_header',
        qtClass: 'QHBoxLayout',
        label: 'Header Row',
        x: 0,
        y: 0,
        w: W - 8,
        h: 18,
        action: '(hwa hbox_header)',
        value: '',
        color: 'violet',
        parentId: 'vbox_root',
        layoutPadding: 1,
        layoutGap: 2,
      },
      {
        id: 'lbl_title',
        qtClass: 'QLabel',
        label: 'ESP32 HUD',
        x: 0,
        y: 0,
        w: 76,
        h: 14,
        action: '(print "ESP32")',
        value: 'ESP32 HUD',
        color: 'sky',
        parentId: 'hbox_header',
      },
      {
        id: 'led_sync',
        qtClass: 'QStatusLed',
        label: 'OK',
        x: 0,
        y: 0,
        w: 36,
        h: 14,
        action: '(led 1)',
        value: '1',
        color: 'emerald',
        parentId: 'hbox_header',
      },
      {
        id: 'hbox_body',
        qtClass: 'QHBoxLayout',
        label: 'Telemetry Row',
        x: 0,
        y: 0,
        w: W - 8,
        h: 34,
        action: '(hwa hbox_body)',
        value: '',
        color: 'emerald',
        parentId: 'vbox_root',
        layoutPadding: 1,
        layoutGap: 2,
      },
      {
        id: 'lcd_temp',
        qtClass: 'QLCDNumber',
        label: 'Temp',
        x: 0,
        y: 0,
        w: 60,
        h: 28,
        action: '(display 24)',
        value: '24.6',
        color: 'emerald',
        parentId: 'hbox_body',
      },
      {
        id: 'btn_sample',
        qtClass: 'QPushButton',
        label: 'Read',
        x: 0,
        y: 0,
        w: 52,
        h: 28,
        action: '(+ 24 1)',
        value: '1',
        color: 'sky',
        parentId: 'hbox_body',
      },
    ];
  }

  return [
    {
      id: 'vbox_root',
      qtClass: 'QVBoxLayout',
      label: 'Main Screen VBox',
      x: insetX,
      y: insetY,
      w: rootW,
      h: rootH,
      action: '(hwa vbox_root)',
      value: '',
      color: 'sky',
      layoutPadding: 4,
      layoutGap: 4,
    },
    {
      id: 'hbox_header',
      qtClass: 'QHBoxLayout',
      label: 'Header Strip',
      x: 0,
      y: 0,
      w: rootW - 8,
      h: 36,
      action: '(hwa hbox_header)',
      value: '',
      color: 'violet',
      parentId: 'vbox_root',
      layoutPadding: 2,
      layoutGap: 4,
    },
    {
      id: 'lbl_title',
      qtClass: 'QLabel',
      label: 'EPOC Static UI',
      x: 0,
      y: 0,
      w: 120,
      h: 24,
      action: '(print "EPOC")',
      value: 'EPOC Static UI',
      color: 'sky',
      parentId: 'hbox_header',
    },
    {
      id: 'led_sync',
      qtClass: 'QStatusLed',
      label: 'FB1 SYNC',
      x: 0,
      y: 0,
      w: 72,
      h: 24,
      action: '(led 1)',
      value: '1',
      color: 'emerald',
      parentId: 'hbox_header',
    },
    {
      id: 'grid_metrics',
      qtClass: 'QGridLayout',
      label: 'Telemetry Grid',
      x: 0,
      y: 0,
      w: rootW - 8,
      h: 112,
      action: '(hwa grid_metrics)',
      value: '',
      color: 'emerald',
      parentId: 'vbox_root',
      layoutPadding: 2,
      layoutGap: 4,
      layoutCols: 2,
    },
    {
      id: 'lcd_temp',
      qtClass: 'QLCDNumber',
      label: 'Core Temp',
      x: 0,
      y: 0,
      w: 92,
      h: 44,
      action: '(display 24)',
      value: '24.6',
      color: 'emerald',
      parentId: 'grid_metrics',
    },
    {
      id: 'bar_load',
      qtClass: 'QProgressBar',
      label: 'SRAM',
      x: 0,
      y: 0,
      w: 92,
      h: 44,
      action: '(progress 64)',
      value: '64',
      color: 'sky',
      parentId: 'grid_metrics',
    },
    {
      id: 'sens_ntc',
      qtClass: 'QThermistorSensor',
      label: 'NTC Probe',
      x: 0,
      y: 0,
      w: 92,
      h: 44,
      action: '(adc-read 4)',
      value: '24.6',
      color: 'amber',
      parentId: 'grid_metrics',
      hwInterface: 'ADC',
      pins: [4],
      unit: '°C',
    },
    {
      id: 'dial_gain',
      qtClass: 'QDial',
      label: 'PWM Gain',
      x: 0,
      y: 0,
      w: 92,
      h: 44,
      action: '(pwm 50)',
      value: '50',
      color: 'violet',
      parentId: 'grid_metrics',
    },
    {
      id: 'hbox_controls',
      qtClass: 'QHBoxLayout',
      label: 'Control Bar',
      x: 0,
      y: 0,
      w: rootW - 8,
      h: 40,
      action: '(hwa hbox_controls)',
      value: '',
      color: 'amber',
      parentId: 'vbox_root',
      layoutPadding: 2,
      layoutGap: 4,
    },
    {
      id: 'btn_sample',
      qtClass: 'QPushButton',
      label: 'Sample',
      x: 0,
      y: 0,
      w: 96,
      h: 32,
      action: '(+ 24 1)',
      value: '1',
      color: 'sky',
      parentId: 'hbox_controls',
    },
    {
      id: 'btn_reset',
      qtClass: 'QPushButton',
      label: 'Reset',
      x: 0,
      y: 0,
      w: 96,
      h: 32,
      action: '(reset 0)',
      value: '0',
      color: 'rose',
      parentId: 'hbox_controls',
    },
  ];
}
