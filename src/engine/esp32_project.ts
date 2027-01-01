/**
 * Pure-logic Stand-Alone ESP32 Project Library & .cqnl.json Bundle Store
 *
 * Persists complete ESP32 IDE workspaces locally (board config, napkin sketch,
 * Qt<T> widgets, Lisp/ASM code, FSM handlers, and 6NF temporal datastore) so the
 * IDE operates fully stand-alone offline with export/import backups.
 */

import type { Datastore6nfDiskState } from './datastore_6nf';
import type { EpocPlanet, EpocPlanetScope } from './epoc_planet';
import type { Esp32BoardConfig } from './esp32s3';
import type { HwaConsStore } from './hwa_cons';
import type { QtLispHandler } from './lisp_handlers';
import type { NapkinSketchDoc } from './napkin_sketch';
import type { QuadbitLattice5D } from './quadbit_5d';
import type { QtCanvasWidget } from './qt_wysiwyg';
import type { SpecificationDocument } from './uml_spec_doc';
import type { UmlModel } from './uml_to_scheme';
import type { VoxelWorld } from './voxel_world';

export const ESP32_PROJECTS_STORAGE_KEY = 'cqnl-esp32-projects-v1';
export const ESP32_PROJECT_SCHEMA = 'cqnl-esp32-project-v1' as const;

export interface Esp32ProjectSnapshot {
  schema: typeof ESP32_PROJECT_SCHEMA;
  id: string;
  name: string;
  updatedAt: string;
  config: Esp32BoardConfig;
  appName: string;
  ideaPrompt: string;
  logicMode: 'lisp' | 'asm';
  lispCode: string;
  asmCode: string;
  qtLayoutCpp: string;
  widgets: QtCanvasWidget[];
  handlers: QtLispHandler[];
  disk6nf: Datastore6nfDiskState;
  napkinDoc: NapkinSketchDoc;
  activeKitProjectId: string | null;
  epocPlanet?: EpocPlanet;
  projectScope?: EpocPlanetScope;
  umlModel?: UmlModel;
  specDoc?: SpecificationDocument | null;
  fsmStateId?: string;
  voxelWorld?: VoxelWorld;
  quadbitLattice?: QuadbitLattice5D;
  hwaStore?: HwaConsStore;
  fileOverrides?: Record<string, string>;
  customFiles?: Array<{ path: string; content: string }>;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function createProjectId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24) || 'project';
  return `${slug}_${Date.now().toString(36)}`;
}

export function listSavedProjects(storage?: StorageLike | null): Esp32ProjectSnapshot[] {
  const store = storage === undefined ? getDefaultStorage() : storage;
  if (!store) return [];
  try {
    const raw = store.getItem(ESP32_PROJECTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Esp32ProjectSnapshot => isValidProjectSnapshot(item))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

export function isValidProjectSnapshot(value: unknown): value is Esp32ProjectSnapshot {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Partial<Esp32ProjectSnapshot>;
  return (
    obj.schema === ESP32_PROJECT_SCHEMA &&
    typeof obj.id === 'string' &&
    typeof obj.name === 'string' &&
    typeof obj.updatedAt === 'string' &&
    typeof obj.appName === 'string' &&
    typeof obj.lispCode === 'string' &&
    typeof obj.asmCode === 'string' &&
    Boolean(obj.config && typeof obj.config === 'object') &&
    Array.isArray(obj.widgets) &&
    Array.isArray(obj.handlers) &&
    Boolean(obj.napkinDoc && typeof obj.napkinDoc === 'object')
  );
}

function writeList(projects: Esp32ProjectSnapshot[], storage?: StorageLike | null): boolean {
  const store = storage === undefined ? getDefaultStorage() : storage;
  if (!store) return false;
  try {
    store.setItem(ESP32_PROJECTS_STORAGE_KEY, JSON.stringify(projects));
    return true;
  } catch {
    return false;
  }
}

export function saveProjectToStore(
  snapshot: Esp32ProjectSnapshot,
  storage?: StorageLike | null
): Esp32ProjectSnapshot[] {
  const current = listSavedProjects(storage);
  const stamped: Esp32ProjectSnapshot = {
    ...snapshot,
    schema: ESP32_PROJECT_SCHEMA,
    updatedAt: new Date().toISOString(),
  };
  const next = [stamped, ...current.filter((p) => p.id !== stamped.id)].slice(0, 24);
  writeList(next, storage);
  return next;
}

export function deleteProjectFromStore(
  projectId: string,
  storage?: StorageLike | null
): Esp32ProjectSnapshot[] {
  const next = listSavedProjects(storage).filter((p) => p.id !== projectId);
  writeList(next, storage);
  return next;
}

export function duplicateProjectInStore(
  projectId: string,
  storage?: StorageLike | null
): { projects: Esp32ProjectSnapshot[]; copy: Esp32ProjectSnapshot | null } {
  const current = listSavedProjects(storage);
  const source = current.find((p) => p.id === projectId);
  if (!source) return { projects: current, copy: null };
  const copyName = `${source.name} Copy`;
  const copy: Esp32ProjectSnapshot = {
    ...JSON.parse(JSON.stringify(source)),
    id: createProjectId(copyName),
    name: copyName,
    updatedAt: new Date().toISOString(),
  };
  const next = [copy, ...current].slice(0, 24);
  writeList(next, storage);
  return { projects: next, copy };
}

export function serializeProjectFile(snapshot: Esp32ProjectSnapshot): string {
  return JSON.stringify(
    {
      ...snapshot,
      schema: ESP32_PROJECT_SCHEMA,
    },
    null,
    2
  );
}

export function parseProjectFile(rawJson: string): { ok: true; project: Esp32ProjectSnapshot } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawJson);
    if (!isValidProjectSnapshot(parsed)) {
      return { ok: false, error: 'Invalid .cqnl.json project bundle structure.' };
    }
    return { ok: true, project: parsed };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to parse JSON file.',
    };
  }
}

export function isWebSerialSupported(): boolean {
  try {
    return typeof navigator !== 'undefined' && 'serial' in navigator;
  } catch {
    return false;
  }
}
