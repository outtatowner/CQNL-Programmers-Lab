/**
 * Deterministic Local Persistence (Auto-Save) & Crash Recovery
 *
 * Persists the lossless `CqnlProjectWorkingSet` into browser `localStorage`
 * (or any Storage-compatible adapter for unit tests) with CRC32 + FNV-1a
 * integrity seals and a dirty-session sentinel so an app or LLM crash
 * automatically recovers the user's last known working state on reload.
 */

import { hex32 } from './cqnl';
import { crc32 } from './esp32_ide';
import {
  CQNL_WORKING_SET_SCHEMA,
  canonicalStringify,
  fnv1a64Hex,
  type CqnlProjectWorkingSet,
} from './cqnl_project_bundle';

export const AUTOSAVE_STORAGE_KEY = 'cqnl_project_autosave_v1';
export const SESSION_DIRTY_KEY = 'cqnl_session_dirty_v1';
export const AUTOSAVE_SCHEMA = 'cqnl-project-autosave-v1' as const;

export type ProjectAutosaveReason =
  | 'debounced'
  | 'before_ai'
  | 'manual'
  | 'unload'
  | 'visibility';

export interface ProjectAutosaveEnvelope {
  schema: typeof AUTOSAVE_SCHEMA;
  savedAt: string;
  reason: ProjectAutosaveReason;
  activeTab: string;
  crc32: string;
  fnv1a64: string;
  bytes: number;
  compacted?: boolean;
  workingSet: CqnlProjectWorkingSet;
}

export interface AutosaveStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SaveAutosaveOptions {
  storage?: AutosaveStorageLike | null;
  activeTab?: string;
  reason?: ProjectAutosaveReason;
  nowIso?: string;
}

export interface SaveAutosaveResult {
  ok: boolean;
  compacted: boolean;
  envelope?: ProjectAutosaveEnvelope;
  error?: string;
}

export interface LoadAutosaveResult {
  found: boolean;
  valid: boolean;
  envelope?: ProjectAutosaveEnvelope;
  error?: string;
}

const utf8Encoder = new TextEncoder();

function resolveStorage(explicit?: AutosaveStorageLike | null): AutosaveStorageLike | null {
  if (explicit !== undefined) return explicit;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function crc32Hex(text: string): string {
  return hex32(crc32(utf8Encoder.encode(text)));
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = (err as { name?: string }).name ?? '';
  const code = (err as { code?: number }).code;
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    code === 22 ||
    code === 1014
  );
}

/**
 * Returns true if the working set contains user-authored or generated work
 * worth protecting from an empty fresh-boot overwrite.
 */
export function hasMeaningfulProjectState(ws: CqnlProjectWorkingSet | null | undefined): boolean {
  if (!ws) return false;
  if (ws.specDoc) return true;
  if (ws.ideaPrompt && ws.ideaPrompt.trim().length > 0) return true;
  const trimmedName = (ws.wysiwygAppName || ws.name || '').trim();
  if (
    trimmedName.length > 0 &&
    trimmedName !== 'Untitled ()' &&
    trimmedName !== 'cqnl_project' &&
    trimmedName !== 'New Project'
  ) {
    return true;
  }
  if (ws.umlModel && Array.isArray(ws.umlModel.classes) && ws.umlModel.classes.length > 0) return true;
  if (Array.isArray(ws.customFiles) && ws.customFiles.length > 0) return true;
  if (ws.fileOverrides && Object.keys(ws.fileOverrides).length > 0) return true;
  if (Array.isArray(ws.handlers) && ws.handlers.length > 0) return true;
  if (Array.isArray(ws.wysiwygWidgets) && ws.wysiwygWidgets.length > 0) return true;
  if (ws.disk6nf && Array.isArray(ws.disk6nf.atoms) && ws.disk6nf.atoms.length > 0) return true;
  if (ws.napkinDoc && Array.isArray(ws.napkinDoc.strokes) && ws.napkinDoc.strokes.length > 0) return true;
  return false;
}

function buildEnvelope(
  workingSet: CqnlProjectWorkingSet,
  opts: { activeTab: string; reason: ProjectAutosaveReason; nowIso: string; compacted: boolean }
): { envelope: ProjectAutosaveEnvelope; serialized: string } {
  const normalizedWs: CqnlProjectWorkingSet = {
    ...workingSet,
    schema: CQNL_WORKING_SET_SCHEMA,
  };
  const canonicalPayload = canonicalStringify(normalizedWs);
  const crc = crc32Hex(canonicalPayload);
  const fnv = fnv1a64Hex(canonicalPayload);
  const envelope: ProjectAutosaveEnvelope = {
    schema: AUTOSAVE_SCHEMA,
    savedAt: opts.nowIso,
    reason: opts.reason,
    activeTab: opts.activeTab,
    crc32: crc,
    fnv1a64: fnv,
    bytes: utf8Encoder.encode(canonicalPayload).length,
    ...(opts.compacted ? { compacted: true } : {}),
    workingSet: normalizedWs,
  };
  const serialized = JSON.stringify(envelope);
  return { envelope, serialized };
}

function compactWorkingSet(ws: CqnlProjectWorkingSet): CqnlProjectWorkingSet {
  const keepOverrides: Record<string, string> = {};
  if (ws.fileOverrides) {
    for (const [key, val] of Object.entries(ws.fileOverrides)) {
      if (typeof val === 'string' && val.length <= 16_384) {
        keepOverrides[key] = val;
      }
    }
  }
  const keepCustomFiles = Array.isArray(ws.customFiles)
    ? ws.customFiles.filter((f) => f && typeof f.content === 'string' && f.content.length <= 16_384)
    : [];
  const compactSpec = ws.specDoc
    ? {
        ...ws.specDoc,
        rounds: Array.isArray(ws.specDoc.rounds) ? ws.specDoc.rounds.slice(-6) : [],
      }
    : null;
  return {
    ...ws,
    fileOverrides: keepOverrides,
    customFiles: keepCustomFiles,
    specDoc: compactSpec,
  };
}

/**
 * Seals and persists a working set snapshot to localStorage.
 * If the full payload hits QuotaExceededError, automatically retries with a
 * compacted working set that drops oversized generated file overrides (>16KB).
 */
export function saveProjectAutosave(
  workingSet: CqnlProjectWorkingSet,
  opts?: SaveAutosaveOptions
): SaveAutosaveResult {
  const storage = resolveStorage(opts?.storage);
  if (!storage) {
    return { ok: false, compacted: false, error: 'localStorage unavailable' };
  }
  const activeTab = opts?.activeTab ?? 'studio';
  const reason = opts?.reason ?? 'debounced';
  const nowIso = opts?.nowIso ?? new Date().toISOString();

  const full = buildEnvelope(workingSet, { activeTab, reason, nowIso, compacted: false });
  try {
    storage.setItem(AUTOSAVE_STORAGE_KEY, full.serialized);
    return { ok: true, compacted: false, envelope: full.envelope };
  } catch (err) {
    if (!isQuotaError(err)) {
      return {
        ok: false,
        compacted: false,
        error: err instanceof Error ? err.message : 'Unable to save autosave snapshot',
      };
    }
    try {
      const reduced = compactWorkingSet(workingSet);
      const compact = buildEnvelope(reduced, { activeTab, reason, nowIso, compacted: true });
      storage.setItem(AUTOSAVE_STORAGE_KEY, compact.serialized);
      return { ok: true, compacted: true, envelope: compact.envelope };
    } catch (compactErr) {
      return {
        ok: false,
        compacted: true,
        error:
          compactErr instanceof Error
            ? compactErr.message
            : 'Storage quota exceeded while saving autosave snapshot',
      };
    }
  }
}

/**
 * Loads and integrity-verifies the persisted autosave snapshot.
 */
export function loadProjectAutosave(
  explicitStorage?: AutosaveStorageLike | null
): LoadAutosaveResult {
  const storage = resolveStorage(explicitStorage);
  if (!storage) return { found: false, valid: false };
  let raw: string | null = null;
  try {
    raw = storage.getItem(AUTOSAVE_STORAGE_KEY);
  } catch {
    return { found: false, valid: false, error: 'localStorage read failed' };
  }
  if (!raw) return { found: false, valid: false };

  try {
    const parsed = JSON.parse(raw) as Partial<ProjectAutosaveEnvelope>;
    if (!parsed || parsed.schema !== AUTOSAVE_SCHEMA || !parsed.workingSet) {
      return { found: true, valid: false, error: 'Unsupported autosave schema' };
    }
    if (parsed.workingSet.schema !== CQNL_WORKING_SET_SCHEMA) {
      return { found: true, valid: false, error: 'Invalid working set schema' };
    }
    const canonicalPayload = canonicalStringify(parsed.workingSet);
    const expectedCrc = crc32Hex(canonicalPayload);
    const expectedFnv = fnv1a64Hex(canonicalPayload);
    if (parsed.crc32 !== expectedCrc || parsed.fnv1a64 !== expectedFnv) {
      return {
        found: true,
        valid: false,
        error: `Autosave checksum mismatch (expected ${expectedCrc}, got ${parsed.crc32 ?? 'missing'})`,
      };
    }
    return {
      found: true,
      valid: true,
      envelope: parsed as ProjectAutosaveEnvelope,
    };
  } catch (err) {
    return {
      found: true,
      valid: false,
      error: err instanceof Error ? err.message : 'Corrupted autosave JSON',
    };
  }
}

export function clearProjectAutosave(explicitStorage?: AutosaveStorageLike | null): void {
  const storage = resolveStorage(explicitStorage);
  if (!storage) return;
  try {
    storage.removeItem(AUTOSAVE_STORAGE_KEY);
  } catch {
    /* ignore storage cleanup failures */
  }
}

export function markSessionDirty(explicitStorage?: AutosaveStorageLike | null): void {
  const storage = resolveStorage(explicitStorage);
  if (!storage) return;
  try {
    storage.setItem(SESSION_DIRTY_KEY, '1');
  } catch {
    /* ignore */
  }
}

export function markSessionClean(explicitStorage?: AutosaveStorageLike | null): void {
  const storage = resolveStorage(explicitStorage);
  if (!storage) return;
  try {
    storage.removeItem(SESSION_DIRTY_KEY);
  } catch {
    /* ignore */
  }
}

export function wasPreviousSessionDirty(explicitStorage?: AutosaveStorageLike | null): boolean {
  const storage = resolveStorage(explicitStorage);
  if (!storage) return false;
  try {
    return storage.getItem(SESSION_DIRTY_KEY) === '1';
  } catch {
    return false;
  }
}
