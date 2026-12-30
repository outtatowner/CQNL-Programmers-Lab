# Qt&lt;T&gt; as primitive typemap → 6NF → Quadbit

## Spine

```
Qt<T>  →  nf6(T)  →  quadbit(T)  →  5D→1D cell
```

`T` is a closed primitive set. Widgets do not invent types; they instantiate `Qt<T>`.

## Primitive T

| T | 6NF valueType | Quadbit (empty → present) |
|---|---------------|---------------------------|
| nil | — | 00 ZERO_F |
| bool | bool | 00 → 01 PLUS_T |
| int | int | 00 → 01 |
| q16 | q16 | 00 → 11 MESH_TAUT |
| text | text | 00 → 10 MINUS_U |
| event | int | 00 → 01 |
| ratio | int | 00 → 01/11 by level |
| enum | text | 00 → 10 |

## Qt&lt;T&gt; examples

| Widget | T |
|--------|---|
| QDial / QPotentiometerDial / QSlider | ratio |
| QPushButton / QHardwareButton | event |
| QLCDNumber / QSpinBox | int |
| QLabel / QLineEdit | text |
| QCheckBox / QStatusLed | bool |
| QComboBox / QTabWidget | enum |
| QVBoxLayout / QFrame | nil |

## Files

- `src/engine/qt_t_typemap.ts` — T, Qt↦T, T↦nf6, T↦quadbit
- `src/engine/qt_t_nf6_quadbit.ts` — upsert atoms + lattice writes
- `src/engine/qt_t_typemap.test.ts` — vitest

## Use

```ts
import { qtWidgetTypeChain, qtClassToT } from './qt_t_typemap';
import { upsertWidgetNf6Atom, applyWidgetToQuadbitCell } from './qt_t_nf6_quadbit';

const chain = qtWidgetTypeChain('QDial', '4');
// chain.t === 'ratio', chain.nf6, chain.quadbit

disk = upsertWidgetNf6Atom(disk, widget, epoch);
lattice = applyWidgetToQuadbitCell(lattice, widget, mortonIndex);
```

## Law

- `self := student` still seals.
- `T` types the carrier; it does not become self.
- 6NF never stores invented types outside this map.
- Quadbit cells receive only projections of T.

## Next

Extend the same `T` through Lisp emit tags and ASM PRINT kinds so the full
`(. asm (. Qt<T> (. lisp ())))` spine shares one typemap.
