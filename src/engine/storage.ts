const STORAGE_KEY = 'asm_lisp_workbench_v1';
const COAUTHOR_KEY = 'asm_lisp_coauthor_v1';

export interface SavedPreferences {
  theme: 'light' | 'dark';
  activeExampleId: string;
  mode: 'lisp' | 'asm';
  code: string;
  completedLessonIds?: string[];
  completedChapterIds?: string[];
  calcTextbookReadIds?: string[];
  completedGuideLabIds?: string[];
  completedGuideSteps?: Record<string, string[]>;
}

export function loadPreferences(): Partial<SavedPreferences> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<SavedPreferences>;
  } catch {
    return {};
  }
}

export function savePreferences(prefs: SavedPreferences): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore quota errors in restricted frames
  }
}

/* ── Co-author persistence ─────────────────────────────────────────────── */

import type { CoAuthorState } from './types';
import { createEmptyCoAuthorState } from './coauthor';

export function loadCoAuthorState(): CoAuthorState {
  try {
    const raw = window.localStorage.getItem(COAUTHOR_KEY);
    if (!raw) return createEmptyCoAuthorState();
    const parsed = JSON.parse(raw) as CoAuthorState;
    // basic shape guard
    if (!parsed.holes || !parsed.journal || !parsed.congruence) {
      return createEmptyCoAuthorState();
    }
    return parsed;
  } catch {
    return createEmptyCoAuthorState();
  }
}

export function saveCoAuthorState(state: CoAuthorState): void {
  try {
    window.localStorage.setItem(COAUTHOR_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}
