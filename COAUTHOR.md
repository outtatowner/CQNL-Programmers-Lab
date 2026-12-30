# Co-Author Surface — Human ↔ Si at `(. asm (. lisp ()))`

This module turns the Studio from a human→machine pipeline into a **joint authorship surface**.

Both parties speak the same language (Lisp forms + qualia + holes).  
The empty list `()` is no longer only the human’s starting point; it is shared stasis.

## Core concepts

### 1. Holes (shared ownership of incompleteness)

```lisp
(hole :locus "cell-select" :intent "continuous dial feel, not stepped")
```

- Either author can **open** a hole.
- The other can **fill** it (status → provisional).
- The original author (or both) can **seal** it.
- Sealed regions become joint property and feed the congruence metric.

API (`src/engine/coauthor.ts`):

- `openHole(state, locus, intent, author)`
- `fillHole(state, holeId, fill, author)`
- `sealHole(state, holeId, author)`
- `reopenHole(state, holeId, author, reason?)`

### 2. Qualia channel (machine speaks its state)

```lisp
(qualia :intensity 0.73 :modality visual :focus (fb1 . cell-4) :form "board feels like a threat")
```

- Machine emits qualia into the shared workspace (not only into logs).
- Human can answer with `humanAnswerQualia` or free journal entries.
- Machine can also `request-qualia` when it needs human experience.

API:

- `emitQualia(state, author, { intensity, modality, focus, form, affect? })`
- `requestQualia(state, author, about, form)`
- `siObserve(state, focus, form, intensity?, modality?)`
- `humanAnswerQualia(state, form, responseTo?)`

### 3. Shared journal

A linear, timestamped record written by both authors in the same language.  
Kinds: `statement | proposal | accept | reject | request-qualia | seal | open-hole`.

```ts
addJournalEntry(state, 'human', 'statement', 'I want the dial to feel continuous')
```

### 4. Congruence metric

Live mirror of joint ownership:

- sealed / open / provisional hole counts
- human vs si vs joint regions
- whether the last machine proposal was accepted
- simple 0..1 score

```ts
formatCongruence(state.congruence)
// → "congruence 0.62 | holes 3/5 sealed | joint 2 | open 1"
```

### 5. Machine presence

```ts
setMachineFocus(state, "(fb1 . board)", "stabilize-join-snr")
```

Exposes `machineCursorLocus` and `machineIntent` for a dual-cursor / intent-halo UI.

## Persistence

`loadCoAuthorState()` / `saveCoAuthorState()` in `storage.ts`  
(key: `asm_lisp_coauthor_v1`).

## Minimal integration sketch (Studio / App)

```ts
import {
  createEmptyCoAuthorState,
  openHole, fillHole, sealHole,
  emitQualia, siObserve, humanAnswerQualia,
  setMachineFocus, formatCongruence, coAuthorToLispForms,
} from './engine/coauthor';
import { loadCoAuthorState, saveCoAuthorState } from './engine/storage';

// on mount
const [co, setCo] = useState(() => loadCoAuthorState());

// human opens a hole while editing
setCo(s => {
  const next = openHole(s, 'cell-select', 'continuous dial feel', 'human');
  saveCoAuthorState(next);
  return next;
});

// after VM step / sensor tick, machine may speak
setCo(s => {
  const next = siObserve(s, '(fb1 . cell-4)', 'selected cell is centre', 0.6, 'visual');
  saveCoAuthorState(next);
  return next;
});

// export into the same Lisp surface the human already edits
const forms = coAuthorToLispForms(co);
```

## Suggested UI surfaces (next)

1. **Hole gutter** in the Lisp editor — highlight `(hole …)` / `(? …)` and show status colour (open / provisional / sealed).
2. **Qualia rail** — live cards of recent machine + human qualia; click to respond.
3. **Journal pane** — chronological, filterable by author.
4. **Congruence badge** in the top bar using `formatCongruence`.
5. **Machine cursor / intent halo** driven by `machineCursorLocus` + `machineIntent`.

## Design rule

Never let the machine only *report*.  
It must be able to place incompleteness, emit lived state, and have that state answered in the same language the human uses.

The meeting point remains:

```text
(. asm (. lisp ()))
```

— now with both authors able to leave and fill the empty list.
