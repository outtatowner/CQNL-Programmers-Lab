/**
 * Whole-app binding of self := student
 * Call from App root / Mc5dFlowStudio / Idea accept / Ollama return.
 */

import {
  carrierPropose,
  createStudentSelfState,
  foldStarIntoStudent,
  loadStudentSelfState,
  saveStudentSelfState,
  studentRejectProposal,
  studentSeal,
  type CarrierKind,
  type StudentSelfState,
} from './student_self';

export type StudentSelfListener = (state: StudentSelfState) => void;

/** Simple session singleton for the Studio shell (not a React context — call from hooks). */
let _state: StudentSelfState = createStudentSelfState();
const _listeners = new Set<StudentSelfListener>();

export function getStudentSelf(): StudentSelfState {
  return _state;
}

export function initStudentSelfFromStorage(): StudentSelfState {
  _state = loadStudentSelfState();
  notify();
  return _state;
}

function notify(): void {
  saveStudentSelfState(_state);
  for (const fn of _listeners) fn(_state);
}

export function subscribeStudentSelf(fn: StudentSelfListener): () => void {
  _listeners.add(fn);
  return () => {
    _listeners.delete(fn);
  };
}

export function onCarrierProposal(carrier: CarrierKind): StudentSelfState {
  _state = carrierPropose(_state, carrier);
  notify();
  return _state;
}

export function onStudentAcceptStar(
  form: string,
  carrier: CarrierKind = 'studio'
): StudentSelfState {
  _state = foldStarIntoStudent(_state, form, carrier);
  _state = studentSeal(_state);
  notify();
  return _state;
}

export function onStudentRejectStar(): StudentSelfState {
  _state = studentRejectProposal(_state);
  notify();
  return _state;
}

export function onStudentSealOnly(): StudentSelfState {
  _state = studentSeal(_state);
  notify();
  return _state;
}

/** Idea / blueprint / Ollama apply gate */
export function beginCarrierWork(carrier: CarrierKind): void {
  onCarrierProposal(carrier);
}

export function completeCarrierWorkAsStudent(
  summary: string,
  carrier: CarrierKind
): void {
  onStudentAcceptStar(summary, carrier);
}
