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
 * Deterministic compile-time weighted + fixed-span splitter for ESP32 static layouts.
 * Honors child.layoutFixedSize (exact px cap when space permits) and child.layoutWeight
 * (relative flex ratio, default 1). Falls back to exact equal split when no child sets either.
 */
function splitStaticSpanWeighted(
  totalSpan: number,
  children: ReadonlyArray<QtCanvasWidget>,
  gap: number
): Array<{ offset: number; size: number }> {
  const count = children.length;
  if (count <= 0) return [];
  const hasSizingHint = children.some(
    (c) =>
      (typeof c.layoutFixedSize === 'number' && Number.isFinite(c.layoutFixedSize) && c.layoutFixedSize > 0) ||
      (typeof c.layoutWeight === 'number' && Number.isFinite(c.layoutWeight) && c.layoutWeight > 0 && c.layoutWeight !== 1)
  );
  if (!hasSizingHint) {
    return splitStaticSpan(totalSpan, count, gap);
  }

  const safeSpan = Math.max(count, Math.floor(totalSpan));
  const maxGap = count > 1 ? Math.floor((safeSpan - count) / (count - 1)) : 0;
  const effGap = Math.max(0, Math.min(gap, maxGap));
  const available = Math.max(count, safeSpan - effGap * (count - 1));

  const fixedIndices: number[] = [];
  const flexIndices: number[] = [];
  const sizes = new Array<number>(count).fill(1);

  children.forEach((c, i) => {
    if (typeof c.layoutFixedSize === 'number' && Number.isFinite(c.layoutFixedSize) && c.layoutFixedSize > 0) {
      fixedIndices.push(i);
    } else {
      flexIndices.push(i);
    }
  });

  // Allocate fixed children first while reserving at least 1px for every remaining child
  let fixedBudget = 0;
  const maxFixedTotal = Math.max(fixedIndices.length, available - flexIndices.length);
  const rawFixed = fixedIndices.map((idx) => Math.max(4, Math.round(children[idx].layoutFixedSize!)));
  const rawFixedSum = rawFixed.reduce((a, b) => a + b, 0);

  if (fixedIndices.length > 0) {
    if (rawFixedSum <= maxFixedTotal) {
      fixedIndices.forEach((idx, j) => {
        sizes[idx] = rawFixed[j];
        fixedBudget += rawFixed[j];
      });
    } else {
      // Scale fixed sizes proportionally down so nothing ever overflows
      let allocated = 0;
      fixedIndices.forEach((idx, j) => {
        const share = Math.max(1, Math.floor((rawFixed[j] / Math.max(1, rawFixedSum)) * maxFixedTotal));
        sizes[idx] = share;
        allocated += share;
      });
      let rem = maxFixedTotal - allocated;
      for (let j = 0; rem > 0 && j < fixedIndices.length; j++, rem--) {
        sizes[fixedIndices[j]] += 1;
      }
      fixedBudget = maxFixedTotal;
    }
  }

  // Distribute remaining space across flex children proportionally by layoutWeight
  const remainingSpan = Math.max(0, available - fixedBudget);
  if (flexIndices.length > 0) {
    const weights = flexIndices.map((idx) => {
      const w = children[idx].layoutWeight;
      return typeof w === 'number' && Number.isFinite(w) && w > 0 ? w : 1;
    });
    const weightSum = weights.reduce((a, b) => a + b, 0);
    let allocated = 0;
    flexIndices.forEach((idx, j) => {
      const s = Math.max(1, Math.floor((weights[j] / Math.max(0.001, weightSum)) * remainingSpan));
      sizes[idx] = s;
      allocated += s;
    });
    let rem = remainingSpan - allocated;
    // Give remainder pixels from largest-weight child or first flex child for exact fit
    let k = 0;
    while (rem > 0) {
      sizes[flexIndices[k % flexIndices.length]] += 1;
      rem--;
      k++;
    }
    // Trim 1px if rounding forced sum over available
    while (rem < 0) {
      const pick = flexIndices.find((idx) => sizes[idx] > 1);
      if (pick === undefined) break;
      sizes[pick] -= 1;
      rem++;
    }
  } else if (fixedBudget < available && fixedIndices.length > 0) {
    sizes[fixedIndices[fixedIndices.length - 1]] += available - fixedBudget;
  }

  const slots: Array<{ offset: number; size: number }> = [];
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    slots.push({ offset: cursor, size: sizes[i] });
    cursor += sizes[i] + effGap;
  }
  return slots;
}

/**
 * Resolves visible tab titles for a QTabWidget from its direct child pages,
 * falling back to pipe-separated widget.value when it has no child widgets yet.
 */
export function getTabTitlesForWidget(
  tabWidget: QtCanvasWidget,
  directChildren: ReadonlyArray<QtCanvasWidget>
): string[] {
  if (directChildren.length > 0) {
    return directChildren.map((child, idx) => (child.label || child.id || `Page ${idx + 1}`).trim());
  }
  const fromVal = (tabWidget.value || 'Main | Controls | Data')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
  return fromVal.length > 0 ? fromVal : ['Main', 'IO'];
}

/**
 * Synchronizes a QTabWidget's pipe-separated `value` string with its child page labels.
 */
export function syncTabWidgetTitles(
  widgets: ReadonlyArray<QtCanvasWidget>,
  tabWidgetId: string
): QtCanvasWidget[] {
  const kids = getDirectChildren(widgets, tabWidgetId);
  if (kids.length === 0) return widgets.slice();
  const nextValue = kids.map((k, idx) => (k.label || `Page ${idx + 1}`).trim()).join(' | ');
  return widgets.map((w) => {
    if (w.id !== tabWidgetId || w.qtClass !== 'QTabWidget') return w;
    const maxIdx = Math.max(0, kids.length - 1);
    const activeChildIdx = Math.max(0, Math.min(maxIdx, w.activeChildIdx ?? 0));
    return { ...w, value: nextValue, activeChildIdx };
  });
}

/**
 * Appends a new nested QVBoxLayout page inside a QTabWidget or QStackedWidget and activates it.
 */
export function addTabPageToWidget(
  widgets: ReadonlyArray<QtCanvasWidget>,
  tabWidgetId: string,
  pageLabel?: string
): { widgets: QtCanvasWidget[]; newPageId: string } {
  const existingIds = new Set(widgets.map((w) => w.id));
  const kids = getDirectChildren(widgets, tabWidgetId);
  const pageNum = kids.length + 1;
  let newPageId = `${tabWidgetId}_p${pageNum}`;
  let suffix = pageNum;
  while (existingIds.has(newPageId)) {
    suffix += 1;
    newPageId = `${tabWidgetId}_p${suffix}`;
  }
  const label = (pageLabel?.trim() || `Page ${pageNum}`).slice(0, 20);
  const newPage: QtCanvasWidget = {
    id: newPageId,
    qtClass: 'QVBoxLayout',
    label,
    x: 0,
    y: 0,
    w: 160,
    h: 100,
    action: `(tab ${tabWidgetId} ${kids.length})`,
    value: '',
    color: 'sky',
    parentId: tabWidgetId,
    layoutPadding: 3,
    layoutGap: 3,
  };
  const nextList = [...widgets, newPage];
  const synced = syncTabWidgetTitles(nextList, tabWidgetId).map((w) =>
    w.id === tabWidgetId ? { ...w, activeChildIdx: kids.length } : w
  );
  return { widgets: synced, newPageId };
}

/**
 * Safely reparents a widget into `newParentId` (or root when `null`), guarding against cycles.
 */
export function reparentWidgetSafe(
  widgets: ReadonlyArray<QtCanvasWidget>,
  widgetId: string,
  newParentId: string | null
): QtCanvasWidget[] {
  if (newParentId === widgetId) return widgets.slice();
  if (newParentId !== null) {
    const target = widgets.find((w) => w.id === newParentId);
    if (!target || !isContainerQtClass(target.qtClass)) return widgets.slice();
    const descendants = getDescendantIds(widgets, widgetId);
    if (descendants.has(newParentId)) return widgets.slice();
  }
  const oldParent = widgets.find((w) => w.id === widgetId)?.parentId ?? null;
  let next = widgets.map((w) => {
    if (w.id !== widgetId) return w;
    if (newParentId === null) {
      const rest = { ...w };
      delete rest.parentId;
      return rest;
    }
    return { ...w, parentId: newParentId };
  });
  if (oldParent) next = syncTabWidgetTitles(next, oldParent);
  if (newParentId) next = syncTabWidgetTitles(next, newParentId);
  return next;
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
      const slots = splitStaticSpanWeighted(contentH, directChildren, gap);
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
      const slots = splitStaticSpanWeighted(contentW, directChildren, gap);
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
      const slots = splitStaticSpanWeighted(isVertical ? contentH : contentW, directChildren, gap);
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

/**
 * Generates a modern, properly sized, flowing multi-page embedded control layout
 * rooted in a weighted QVBoxLayout with a compact header strip, interactive QTabWidget
 * pages (Live / Controls / Data), and a compact status bar.
 */
export function createMultiPageTabbedPreset(
  profile: Esp32DisplayProfile,
  appTitle = 'Embedded Hub'
): QtCanvasWidget[] {
  const meta = getEsp32Profile(profile);
  const W = meta.hasScreen ? meta.width : 240;
  const H = meta.hasScreen ? meta.height : 240;
  const isRound = meta.shape === 'round';
  const isOled = W <= 130;

  const insetX = isRound ? Math.round(W * 0.14) : isOled ? 1 : 4;
  const insetY = isRound ? Math.round(H * 0.14) : isOled ? 1 : 4;
  const rootW = Math.max(80, W - insetX * 2);
  const rootH = Math.max(48, H - insetY * 2);
  const shortTitle = appTitle.slice(0, isOled ? 12 : 18);

  if (isOled) {
    return [
      {
        id: 'mp_root',
        qtClass: 'QVBoxLayout',
        label: 'OLED Root',
        x: insetX,
        y: insetY,
        w: rootW,
        h: rootH,
        action: '(hwa mp_root)',
        value: '',
        color: 'sky',
        layoutPadding: 1,
        layoutGap: 1,
      },
      {
        id: 'mp_tabs',
        qtClass: 'QTabWidget',
        label: 'Pages',
        x: 0,
        y: 0,
        w: rootW - 2,
        h: rootH - 2,
        action: '',
        value: 'Live | Ctrl',
        color: 'sky',
        parentId: 'mp_root',
        layoutPadding: 1,
        layoutGap: 1,
        activeChildIdx: 0,
        layoutWeight: 1,
        fontSize: 8,
        fontBold: true,
      },
      {
        id: 'mp_page_live',
        qtClass: 'QHBoxLayout',
        label: 'Live',
        x: 0,
        y: 0,
        w: rootW - 4,
        h: 36,
        action: '',
        value: '',
        color: 'emerald',
        parentId: 'mp_tabs',
        layoutPadding: 1,
        layoutGap: 2,
      },
      {
        id: 'mp_lcd_main',
        qtClass: 'QLCDNumber',
        label: 'Val',
        x: 0,
        y: 0,
        w: 72,
        h: 30,
        action: '(emit 42)',
        value: '24.6',
        color: 'emerald',
        parentId: 'mp_page_live',
        layoutWeight: 1.5,
        fontSize: 13,
        fontBold: true,
      },
      {
        id: 'mp_led_ok',
        qtClass: 'QStatusLed',
        label: 'OK',
        x: 0,
        y: 0,
        w: 40,
        h: 30,
        action: '(led 1)',
        value: '1',
        color: 'emerald',
        parentId: 'mp_page_live',
        layoutWeight: 1,
        fontSize: 8,
      },
      {
        id: 'mp_page_ctrl',
        qtClass: 'QHBoxLayout',
        label: 'Ctrl',
        x: 0,
        y: 0,
        w: rootW - 4,
        h: 36,
        action: '',
        value: '',
        color: 'amber',
        parentId: 'mp_tabs',
        layoutPadding: 1,
        layoutGap: 2,
      },
      {
        id: 'mp_btn_run',
        qtClass: 'QPushButton',
        label: 'Run',
        x: 0,
        y: 0,
        w: 54,
        h: 28,
        action: '(+ 1 1)',
        value: '',
        color: 'sky',
        parentId: 'mp_page_ctrl',
        fontSize: 9,
        fontBold: true,
      },
      {
        id: 'mp_btn_rst',
        qtClass: 'QPushButton',
        label: 'Reset',
        x: 0,
        y: 0,
        w: 54,
        h: 28,
        action: '(reset 0)',
        value: '',
        color: 'rose',
        parentId: 'mp_page_ctrl',
        fontSize: 9,
        fontBold: true,
      },
    ];
  }

  const hdrH = W >= 320 ? 24 : 22;
  const barH = W >= 320 ? 18 : 16;

  return [
    {
      id: 'mp_root',
      qtClass: 'QVBoxLayout',
      label: `${shortTitle} Root`,
      x: insetX,
      y: insetY,
      w: rootW,
      h: rootH,
      action: '(hwa mp_root)',
      value: '',
      color: 'sky',
      layoutPadding: 3,
      layoutGap: 3,
    },
    {
      id: 'mp_header',
      qtClass: 'QHBoxLayout',
      label: 'Header',
      x: 0,
      y: 0,
      w: rootW - 6,
      h: hdrH,
      action: '(hwa mp_header)',
      value: '',
      color: 'slate',
      parentId: 'mp_root',
      layoutPadding: 1,
      layoutGap: 4,
      layoutFixedSize: hdrH,
    },
    {
      id: 'mp_title',
      qtClass: 'QLabel',
      label: shortTitle,
      x: 0,
      y: 0,
      w: 140,
      h: hdrH - 2,
      action: '',
      value: shortTitle,
      color: 'sky',
      parentId: 'mp_header',
      layoutWeight: 3,
      fontSize: W >= 320 ? 12 : 10,
      fontBold: true,
    },
    {
      id: 'mp_led',
      qtClass: 'QStatusLed',
      label: 'OK',
      x: 0,
      y: 0,
      w: 48,
      h: hdrH - 2,
      action: '(led 1)',
      value: '1',
      color: 'emerald',
      parentId: 'mp_header',
      layoutFixedSize: isRound ? 42 : 52,
      fontSize: 8,
    },
    {
      id: 'mp_tabs',
      qtClass: 'QTabWidget',
      label: 'App Pages',
      x: 0,
      y: 0,
      w: rootW - 6,
      h: rootH - hdrH - barH - 12,
      action: '',
      value: 'Live | Controls | Data',
      color: 'sky',
      parentId: 'mp_root',
      layoutPadding: 3,
      layoutGap: 2,
      activeChildIdx: 0,
      layoutWeight: 1,
      fontSize: 9,
      fontBold: true,
    },
    // Page 1: Live Overview
    {
      id: 'mp_page_live',
      qtClass: 'QGridLayout',
      label: 'Live',
      x: 0,
      y: 0,
      w: rootW - 12,
      h: 120,
      action: '',
      value: '',
      color: 'emerald',
      parentId: 'mp_tabs',
      layoutPadding: 2,
      layoutGap: 4,
      layoutCols: 2,
    },
    {
      id: 'mp_lcd_main',
      qtClass: 'QLCDNumber',
      label: 'Primary',
      x: 0,
      y: 0,
      w: 92,
      h: 48,
      action: '(emit 24)',
      value: '24.6',
      color: 'emerald',
      parentId: 'mp_page_live',
      fontSize: W >= 320 ? 18 : 15,
      fontBold: true,
    },
    {
      id: 'mp_bar_load',
      qtClass: 'QProgressBar',
      label: 'Load',
      x: 0,
      y: 0,
      w: 92,
      h: 48,
      action: '',
      value: '68',
      color: 'sky',
      parentId: 'mp_page_live',
      fontSize: 9,
      fontBold: true,
    },
    {
      id: 'mp_ntc',
      qtClass: 'QThermistorSensor',
      label: 'Temp',
      x: 0,
      y: 0,
      w: 92,
      h: 48,
      action: '(cqnl:ntc-temp-c 1)',
      value: '24',
      color: 'amber',
      parentId: 'mp_page_live',
      hwInterface: 'ADC',
      pins: [1],
      unit: '°C',
      fontSize: 9,
    },
    {
      id: 'mp_ldr',
      qtClass: 'QPhotoresistorSensor',
      label: 'Ambient',
      x: 0,
      y: 0,
      w: 92,
      h: 48,
      action: '(cqnl:ldr-lux 3)',
      value: '640',
      color: 'violet',
      parentId: 'mp_page_live',
      hwInterface: 'ADC',
      pins: [3],
      unit: 'lux',
      fontSize: 9,
    },
    // Page 2: Controls
    {
      id: 'mp_page_ctrl',
      qtClass: 'QVBoxLayout',
      label: 'Controls',
      x: 0,
      y: 0,
      w: rootW - 12,
      h: 120,
      action: '',
      value: '',
      color: 'violet',
      parentId: 'mp_tabs',
      layoutPadding: 2,
      layoutGap: 4,
    },
    {
      id: 'mp_slider_set',
      qtClass: 'QSlider',
      label: 'Setpoint',
      x: 0,
      y: 0,
      w: 140,
      h: 28,
      action: '(clamp v ban3)',
      value: '64',
      color: 'sky',
      parentId: 'mp_page_ctrl',
      layoutWeight: 1,
      fontSize: 9,
    },
    {
      id: 'mp_chk_guard',
      qtClass: 'QCheckBox',
      label: 'Auto Guard',
      x: 0,
      y: 0,
      w: 140,
      h: 24,
      action: '(toggle guard)',
      value: 'true',
      color: 'emerald',
      parentId: 'mp_page_ctrl',
      layoutFixedSize: 26,
      fontSize: 9,
    },
    {
      id: 'mp_ctrl_btns',
      qtClass: 'QHBoxLayout',
      label: 'Actions',
      x: 0,
      y: 0,
      w: 140,
      h: 32,
      action: '',
      value: '',
      color: 'amber',
      parentId: 'mp_page_ctrl',
      layoutPadding: 1,
      layoutGap: 4,
      layoutFixedSize: 32,
    },
    {
      id: 'mp_btn_run',
      qtClass: 'QPushButton',
      label: 'Sample',
      x: 0,
      y: 0,
      w: 72,
      h: 28,
      action: '(+ 24 1)',
      value: '',
      color: 'sky',
      parentId: 'mp_ctrl_btns',
      fontSize: 10,
      fontBold: true,
    },
    {
      id: 'mp_btn_rst',
      qtClass: 'QPushButton',
      label: 'Reset',
      x: 0,
      y: 0,
      w: 72,
      h: 28,
      action: '(reset 0)',
      value: '',
      color: 'rose',
      parentId: 'mp_ctrl_btns',
      fontSize: 10,
      fontBold: true,
    },
    // Page 3: Data / Log
    {
      id: 'mp_page_data',
      qtClass: 'QVBoxLayout',
      label: 'Data',
      x: 0,
      y: 0,
      w: rootW - 12,
      h: 120,
      action: '',
      value: '',
      color: 'amber',
      parentId: 'mp_tabs',
      layoutPadding: 2,
      layoutGap: 4,
    },
    {
      id: 'mp_table',
      qtClass: 'QTableWidget',
      label: 'Metrics',
      x: 0,
      y: 0,
      w: 140,
      h: 52,
      action: '',
      value: 'TEMP:24C | LUX:640 | LOAD:68% | MODE:AUTO',
      color: 'emerald',
      parentId: 'mp_page_data',
      layoutWeight: 1.3,
      fontSize: 8,
    },
    {
      id: 'mp_log',
      qtClass: 'QTextEdit',
      label: 'Log',
      x: 0,
      y: 0,
      w: 140,
      h: 48,
      action: '',
      value: 'System ready\nAll bounds nominal',
      color: 'slate',
      parentId: 'mp_page_data',
      layoutWeight: 1,
      fontSize: 8,
      fontItalic: true,
    },
    {
      id: 'mp_status',
      qtClass: 'QStatusBar',
      label: 'Status',
      x: 0,
      y: 0,
      w: rootW - 6,
      h: barH,
      action: '',
      value: `${meta.short} · Ready · 0 heap`,
      color: 'slate',
      parentId: 'mp_root',
      layoutFixedSize: barH,
      fontSize: 8,
    },
  ];
}
