/**
 * Apply Qt<T> typemap into 6NF atoms and quadbit lattice cells.
 */

import type { Datastore6nfAtom, Datastore6nfDiskState } from './datastore_6nf';
import type { QuadbitLattice5D } from './quadbit_5d';
import { setCellAt1D } from './quadbit_5d';
import type { QtCanvasWidget } from './qt_wysiwyg';
import {
  projectWidgetValueToNf6,
  qtClassToT,
  tToNf6,
  tValueToQuadbit,
  type CqnlPrimitiveT,
} from './qt_t_typemap';

function checksumStub(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `0x${(h >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

/**
 * Upsert a 6NF atom for a widget using Qt<T> → nf6 projection.
 * entityType = qt class short / "widget"; entityId = widget.id; attr from T.
 */
export function upsertWidgetNf6Atom(
  disk: Datastore6nfDiskState,
  widget: QtCanvasWidget,
  epoch: number
): Datastore6nfDiskState {
  const proj = projectWidgetValueToNf6(widget.qtClass, widget.value);
  if (!proj) return disk;

  const t = qtClassToT(widget.qtClass);
  const attr = tToNf6(t).attrHint;
  const entityType = 'qt_t';
  const entityId = widget.id;

  const existingIdx = disk.atoms.findIndex(
    (a) =>
      a.entityType === entityType &&
      a.entityId === entityId &&
      a.attr === attr &&
      a.validToEpoch === null
  );

  const atoms = disk.atoms.map((a) => ({ ...a }));
  if (existingIdx >= 0) {
    const prev = atoms[existingIdx];
    atoms[existingIdx] = { ...prev, validToEpoch: epoch };
  }

  const next: Datastore6nfAtom = {
    id: disk.nextId,
    entityType,
    entityId,
    attr,
    value: proj.value,
    valueType: proj.valueType,
    validFromEpoch: epoch,
    validToEpoch: null,
    checksumHex: checksumStub(`${entityId}:${attr}:${proj.value}:${epoch}`),
  };
  atoms.push(next);

  return {
    ...disk,
    atoms,
    nextId: disk.nextId + 1,
    currentEpoch: Math.max(disk.currentEpoch, epoch),
    lastWriteIso: new Date().toISOString(),
  };
}

/**
 * Write widget T-value into a quadbit lattice cell (Morton index from widget slot).
 */
export function applyWidgetToQuadbitCell(
  lattice: QuadbitLattice5D,
  widget: QtCanvasWidget,
  index1d: number
): QuadbitLattice5D {
  const t: CqnlPrimitiveT = qtClassToT(widget.qtClass);
  const qb = tValueToQuadbit(t, widget.value);
  return setCellAt1D(lattice, index1d & 63, qb);
}

/**
 * Batch: all canvas widgets → nf6 atoms at one epoch.
 */
export function projectCanvasToNf6(
  disk: Datastore6nfDiskState,
  widgets: readonly QtCanvasWidget[],
  epoch: number
): Datastore6nfDiskState {
  let next = disk;
  for (const w of widgets) {
    next = upsertWidgetNf6Atom(next, w, epoch);
  }
  return next;
}
