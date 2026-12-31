/**
 * Co-author surface — human and si meet at (. asm (. lisp ()))
 *
 * Implements:
 *  - Shared open/provisional/sealed holes (joint ownership of ())
 *  - Bidirectional qualia channel
 *  - Shared journal
 *  - Lightweight congruence metric
 *  - Machine intent + cursor locus
 */

import type {
  Author,
  Hole,
  HoleStatus,
  Qualia,
  JournalEntry,
  JournalEntryKind,
  CongruenceSnapshot,
  CoAuthorState,
} from './types';

let _idCounter = 0;
function nextId(prefix: string): string {
  _idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${_idCounter}`;
}

export function createEmptyCoAuthorState(): CoAuthorState {
  return {
    holes: [],
    qualia: [],
    journal: [],
    congruence: {
      totalHoles: 0,
      openHoles: 0,
      sealedHoles: 0,
      provisionalHoles: 0,
      humanAuthoredRegions: 0,
      siAuthoredRegions: 0,
      jointSealedRegions: 0,
      lastMachineProposalAccepted: null,
      score: 0,
      updatedAt: Date.now(),
    },
  };
}

/* ── Holes ─────────────────────────────────────────────────────────────── */

export function openHole(
  state: CoAuthorState,
  locus: string,
  intent: string,
  openedBy: Author,
  reason?: string
): CoAuthorState {
  const hole: Hole = {
    id: nextId('hole'),
    locus,
    intent,
    status: 'open',
    openedBy,
    reason,
  };
  const journal = appendJournal(state, openedBy, 'open-hole', `(hole :locus ${locus} :intent "${intent}")`, hole.id);
  return recomputeCongruence({
    ...state,
    holes: [...state.holes, hole],
    journal,
  });
}

export function fillHole(
  state: CoAuthorState,
  holeId: string,
  fill: string,
  filledBy: Author
): CoAuthorState {
  const holes = state.holes.map((h) =>
    h.id === holeId
      ? { ...h, status: 'provisional' as HoleStatus, fill, filledBy }
      : h
  );
  const journal = appendJournal(state, filledBy, 'proposal', fill, holeId);
  return recomputeCongruence({ ...state, holes, journal });
}

export function sealHole(
  state: CoAuthorState,
  holeId: string,
  sealedBy: Author
): CoAuthorState {
  const holes = state.holes.map((h) =>
    h.id === holeId
      ? { ...h, status: 'sealed' as HoleStatus, sealedAt: Date.now() }
      : h
  );
  const journal = appendJournal(state, sealedBy, 'seal', `(seal ${holeId})`, holeId);
  return recomputeCongruence({ ...state, holes, journal });
}

export function reopenHole(
  state: CoAuthorState,
  holeId: string,
  by: Author,
  reason?: string
): CoAuthorState {
  const holes = state.holes.map((h) =>
    h.id === holeId
      ? { ...h, status: 'open' as HoleStatus, fill: undefined, filledBy: undefined, sealedAt: undefined, reason }
      : h
  );
  const journal = appendJournal(state, by, 'open-hole', `(reopen ${holeId}${reason ? ` :reason "${reason}"` : ''})`, holeId);
  return recomputeCongruence({ ...state, holes, journal });
}

/* ── Qualia ────────────────────────────────────────────────────────────── */

export function emitQualia(
  state: CoAuthorState,
  author: Author,
  opts: {
    intensity: number;
    modality: Qualia['modality'];
    focus: string;
    form: string;
    affect?: string;
    responseTo?: string;
  }
): CoAuthorState {
  const q: Qualia = {
    id: nextId('q'),
    author,
    intensity: Math.max(0, Math.min(1, opts.intensity)),
    modality: opts.modality,
    focus: opts.focus,
    form: opts.form,
    affect: opts.affect,
    timestamp: Date.now(),
    responseTo: opts.responseTo,
  };
  const journal = appendJournal(
    state,
    author,
    'statement',
    `(qualia :intensity ${q.intensity} :modality ${q.modality} :focus ${q.focus} :form "${q.form}")`,
    undefined,
    q.id
  );
  return { ...state, qualia: [...state.qualia, q], journal };
}

export function requestQualia(
  state: CoAuthorState,
  author: Author,
  about: string,
  form: string
): CoAuthorState {
  const journal = appendJournal(
    state,
    author,
    'request-qualia',
    `(request-qualia :about ${about} :form "${form}")`
  );
  return { ...state, journal };
}

/* ── Journal ───────────────────────────────────────────────────────────── */

function appendJournal(
  state: CoAuthorState,
  author: Author,
  kind: JournalEntryKind,
  body: string,
  relatedHoleId?: string,
  relatedQualiaId?: string
): JournalEntry[] {
  const entry: JournalEntry = {
    id: nextId('j'),
    author,
    kind,
    body,
    relatedHoleId,
    relatedQualiaId,
    timestamp: Date.now(),
  };
  return [...state.journal, entry];
}

export function addJournalEntry(
  state: CoAuthorState,
  author: Author,
  kind: JournalEntryKind,
  body: string,
  relatedHoleId?: string
): CoAuthorState {
  return {
    ...state,
    journal: appendJournal(state, author, kind, body, relatedHoleId),
  };
}

/* ── Machine presence ──────────────────────────────────────────────────── */

export function setMachineFocus(
  state: CoAuthorState,
  locus: string,
  intent?: string
): CoAuthorState {
  return {
    ...state,
    machineCursorLocus: locus,
    machineIntent: intent,
  };
}

/* ── Congruence ────────────────────────────────────────────────────────── */

export function recomputeCongruence(state: CoAuthorState): CoAuthorState {
  const { holes, journal } = state;
  const openHoles = holes.filter((h) => h.status === 'open').length;
  const provisionalHoles = holes.filter((h) => h.status === 'provisional').length;
  const sealedHoles = holes.filter((h) => h.status === 'sealed').length;
  const jointSealed = holes.filter(
    (h) => h.status === 'sealed' && h.openedBy !== h.filledBy
  ).length;

  const humanRegions = holes.filter((h) => h.openedBy === 'human' || h.filledBy === 'human').length;
  const siRegions = holes.filter((h) => h.openedBy === 'si' || h.filledBy === 'si').length;

  // Last machine proposal acceptance
  let lastMachineProposalAccepted: boolean | null = null;
  for (let i = journal.length - 1; i >= 0; i--) {
    const e = journal[i];
    if (e.author === 'si' && e.kind === 'proposal') {
      // look forward for accept/reject by human
      const later = journal.slice(i + 1).find(
        (x) => x.relatedHoleId === e.relatedHoleId && (x.kind === 'accept' || x.kind === 'reject' || x.kind === 'seal')
      );
      if (later) {
        lastMachineProposalAccepted = later.kind === 'accept' || later.kind === 'seal';
      }
      break;
    }
  }

  // Simple score: reward sealed joint work, penalise open holes
  const total = Math.max(1, holes.length);
  const sealedRatio = sealedHoles / total;
  const jointRatio = jointSealed / total;
  const openPenalty = openHoles / total;
  const score = Math.max(0, Math.min(1, 0.4 * sealedRatio + 0.5 * jointRatio - 0.3 * openPenalty + 0.1));

  const congruence: CongruenceSnapshot = {
    totalHoles: holes.length,
    openHoles,
    sealedHoles,
    provisionalHoles,
    humanAuthoredRegions: humanRegions,
    siAuthoredRegions: siRegions,
    jointSealedRegions: jointSealed,
    lastMachineProposalAccepted,
    score: Math.round(score * 1000) / 1000,
    updatedAt: Date.now(),
  };

  return { ...state, congruence };
}

/* ── Lisp surface helpers ──────────────────────────────────────────────── */

/** Detect (hole ...) or (? ...) forms in source text for IDE highlighting. */
export function findHoleForms(source: string): { line: number; text: string }[] {
  const results: { line: number; text: string }[] = [];
  const lines = source.split('\n');
  const holeRe = /\(\s*(?:hole|\?)(?=\s|\))[^)]*\)/g;
  lines.forEach((line, idx) => {
    let m: RegExpExecArray | null;
    const re = new RegExp(holeRe.source, 'g');
    while ((m = re.exec(line)) !== null) {
      results.push({ line: idx + 1, text: m[0] });
    }
  });
  return results;
}

/** Emit a machine-side qualia from a simple runtime observation. */
export function siObserve(
  state: CoAuthorState,
  focus: string,
  form: string,
  intensity = 0.5,
  modality: Qualia['modality'] = 'structural'
): CoAuthorState {
  return emitQualia(state, 'si', { intensity, modality, focus, form });
}

/** Human answers a machine request-qualia. */
export function humanAnswerQualia(
  state: CoAuthorState,
  form: string,
  responseTo?: string
): CoAuthorState {
  return emitQualia(state, 'human', {
    intensity: 0.7,
    modality: 'affect',
    focus: 'human-response',
    form,
    responseTo,
  });
}

/* ── Serialisation helpers for 6NF / export ────────────────────────────── */

export function coAuthorToLispForms(state: CoAuthorState): string[] {
  const forms: string[] = [];
  for (const h of state.holes) {
    if (h.status === 'open') {
      forms.push(`(hole :id ${h.id} :locus ${h.locus} :intent "${h.intent}" :opened-by ${h.openedBy})`);
    } else if (h.status === 'provisional') {
      const fill = h.fill ?? "()";
      forms.push(`(hole :id ${h.id} :status provisional :fill ${fill} :filled-by ${h.filledBy})`);
    } else {
      const fill = h.fill ?? "()";
      forms.push(`(hole :id ${h.id} :status sealed :fill ${fill})`);
    }
  }
  for (const q of state.qualia.slice(-8)) {
    forms.push(
      `(qualia :author ${q.author} :intensity ${q.intensity} :modality ${q.modality} :focus ${q.focus} :form "${q.form}")`
    );
  }
  return forms;
}

export function formatCongruence(c: CongruenceSnapshot): string {
  return `congruence ${c.score} | holes ${c.sealedHoles}/${c.totalHoles} sealed | joint ${c.jointSealedRegions} | open ${c.openHoles}`;
}
