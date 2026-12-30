# (. asm (. Qt&lt;T&gt; (. lisp ()))) — one typemap end-to-end

## Equation

```
Qt<T>
  → (emit-T v) | (emit :T v)
  → PRINT R0 ; T=<t>
  → nf6(T)
  → quadbit(T)
```

Same closed `T ∈ {nil,bool,int,q16,text,event,ratio,enum}` at every layer.

## Lisp

| Form | T |
|------|---|
| `(emit-int 4)` | int |
| `(emit-bool 1)` | bool |
| `(emit-ratio 50)` | ratio |
| `(emit-event 1)` | event |
| `(emit-text "X")` | text |
| `(emit :q16 0x3800)` | q16 |
| `(emit 4)` | inferred int |

## ASM

```
LOADI R0, 4
PRINT R0 ; T=int
```

VM executes `PRINT R0`. The `; T=` tag is the typemap witness for Studio,
6NF projection, and quadbit writes (`parsePrintKindTag`).

## API

```ts
import {
  projectSpine,
  lowerWidgetsToEmitSpine,
  compileEmitSpineLisp,
  makeTypedPrint,
} from './emit_t_spine';

const p = projectSpine('QDial', '4');
// p.lispEmit === '(emit-ratio 4)'
// p.asmLines includes 'PRINT R0 ; T=ratio'

const { lisp, asm } = lowerWidgetsToEmitSpine(widgets);
```

## Files

- `src/engine/emit_t_spine.ts` — emit tags, PRINT kinds, full projection
- `src/engine/emit_t_spine.test.ts`
- `src/engine/qt_t_typemap.ts` — re-exports spine
- TTT dial Lisp updated to `emit-int` / `emit-event` / `emit-ratio`

## Law

- One `T` table only (`qt_t_typemap.TYPE_WITNESS`).
- Lisp, ASM, Qt, nf6, quadbit all index that table.
- `self := student` seals; `T` does not become self.
