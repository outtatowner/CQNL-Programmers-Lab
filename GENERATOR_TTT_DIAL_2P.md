# Generator patch — Tic-Tac-Toe Dial (2P human)

## What was added

| File | Role |
|------|------|
| `src/engine/ttt_dial_2p.ts` | Canonical blueprint (Lisp, ASM, widgets, handlers, 6NF) |
| `src/engine/ttt_dial_2p_example.ts` | Workbench example entry |
| `src/engine/be_brainstorm.ts` | Template `ttt_dial_2p` + `brainstormTttDial2pIfMatched` |

## Apply blueprint in Studio (Mc5dFlowStudio / Idea accept)

```ts
import { brainstormTttDial2pIfMatched } from '../engine/be_brainstorm';
// or
import { generateTttDial2pBlueprint, isTttDial2pIdea } from '../engine/ttt_dial_2p';

// On Idea accept / AI idea mode:
const sealed = brainstormTttDial2pIfMatched(prompt);
if (sealed) {
  onChangeAppName(sealed.appName);
  onChangeLispCode(sealed.lispCode);
  onChangeWidgets(sealed.widgets);
  onChangeHandlers(sealed.handlers);
  onChangeDisk6nf(sealed.disk6nf);
  // optional: set asm from sealed.asmCode
  return;
}
// else fall through to Ollama / generic brainstorm
```

## Ollama system prompt addition (server.ts)

Append to SYSTEM_BASE or idea user prompt:

```
For tic-tac-toe with dial/rotary/pot: use only VM primitives (define emit if + - * /).
Never emit make-6nf-entity-type, set-game-state-*, makeMove, or closures.
Prefer QDial + Place + Reset widgets; cell 0..8 from (/ (* adc 9) 4096).
```

## Example registration

In `examples.ts`:

```ts
import { TTT_DIAL_2P_EXAMPLE } from './ttt_dial_2p_example';
// EXAMPLES.push(TTT_DIAL_2P_EXAMPLE) or spread into array
```

## Contract

- Lisp must compile on the integer VM (no unbound symbols).
- 6NF holds board_state / active_turn / selected_cell as **data**, not Lisp constructors.
- Hardware: pot GPIO2, place GPIO14, reset GPIO21.
