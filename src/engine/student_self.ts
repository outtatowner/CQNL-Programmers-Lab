/**
 * * → self → *   where   self := student
 *
 * Whole-app axiom: the student is the only self.
 * Studio, Ollama, blueprints, firmware scaffolds are * (carriers).
 *
 *   *->self->*
 *   emit *
 *   * := self
 *   self := (. self (. * ()))
 *   self := student
 */

export type CarrierKind =
  | 'studio'
  | 'ollama'
  | 'blueprint'
  | 'firmware'
  | 'template'
  | 'coauthor_si';

export interface StudentSelfState {
  /** Fixed identity axiom */
  self: 'student';
  /** Last form student emitted or accepted */
  lastEmit: string;
  /** Holes student still owns open */
  openHoleCount: number;
  /** Joint work student sealed */
  sealedCount: number;
  /** Carrier (*) has a proposal waiting for student seal */
  pendingCarrierProposal: boolean;
  /** Which carrier last spoke */
  lastCarrier: CarrierKind | null;
  /** Session started */
  sessionIso: string;
}

export function createStudentSelfState(): StudentSelfState {
  return {
    self: 'student',
    lastEmit: '*',
    openHoleCount: 0,
    sealedCount: 0,
    pendingCarrierProposal: false,
    lastCarrier: null,
    sessionIso: new Date().toISOString(),
  };
}

/** Fold: self := (. self (. * ())) — * nests under student. */
export function foldStarIntoStudent(
  state: StudentSelfState,
  starForm: string,
  carrier: CarrierKind = 'studio'
): StudentSelfState {
  return {
    ...state,
    lastEmit: starForm.slice(0, 240),
    pendingCarrierProposal: false,
    lastCarrier: carrier,
  };
}

/** Carrier emits * — does not become self. */
export function carrierPropose(
  state: StudentSelfState,
  carrier: CarrierKind
): StudentSelfState {
  return {
    ...state,
    pendingCarrierProposal: true,
    lastCarrier: carrier,
  };
}

/** Student seals — only path that increases sealedCount. */
export function studentSeal(state: StudentSelfState): StudentSelfState {
  return {
    ...state,
    sealedCount: state.sealedCount + 1,
    pendingCarrierProposal: false,
    openHoleCount: Math.max(0, state.openHoleCount - 1),
  };
}

export function studentOpenHole(state: StudentSelfState): StudentSelfState {
  return { ...state, openHoleCount: state.openHoleCount + 1 };
}

export function studentRejectProposal(state: StudentSelfState): StudentSelfState {
  return { ...state, pendingCarrierProposal: false };
}

/** Workbench / journal witness — VM-safe Lisp. */
export const STUDENT_SELF_LISP = `; *->self->*  self := student
(define self student)
(define * self)
(emit *)
(emit self)
; self := (. self (. * ()))
(emit (list self *))
`;

export function formatStudentSelfWitness(state: StudentSelfState): string {
  const pending = state.pendingCarrierProposal
    ? ` · * pending (${state.lastCarrier ?? 'carrier'})`
    : ' · * folded';
  return `self:=student · sealed ${state.sealedCount} · open ${state.openHoleCount}${pending}`;
}

/** Storage key for whole-app persistence. */
export const STUDENT_SELF_STORAGE_KEY = 'cqnl-student-self-v1';

export function loadStudentSelfState(
  storage?: { getItem(k: string): string | null } | null
): StudentSelfState {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return createStudentSelfState();
    const raw = store.getItem(STUDENT_SELF_STORAGE_KEY);
    if (!raw) return createStudentSelfState();
    const parsed = JSON.parse(raw) as Partial<StudentSelfState>;
    return {
      ...createStudentSelfState(),
      ...parsed,
      self: 'student', // axiom never overridden
    };
  } catch {
    return createStudentSelfState();
  }
}

export function saveStudentSelfState(
  state: StudentSelfState,
  storage?: { setItem(k: string, v: string): void } | null
): void {
  try {
    const store = storage ?? (typeof window !== 'undefined' ? window.localStorage : null);
    if (!store) return;
    store.setItem(STUDENT_SELF_STORAGE_KEY, JSON.stringify({ ...state, self: 'student' }));
  } catch {
    /* ignore quota */
  }
}

/**
 * Whole-app gate: Idea / Ollama / blueprint results must pass through student seal.
 * Returns true if the student should be prompted to accept before applying.
 */
export function requiresStudentSeal(state: StudentSelfState): boolean {
  return state.pendingCarrierProposal;
}
