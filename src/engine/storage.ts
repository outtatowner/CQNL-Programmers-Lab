const STORAGE_KEY = 'asm_lisp_workbench_v1';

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


