# Studio 5D cornerstone — CQNL VM peer mesh&lt;T&gt;

## Law (product root)

```
No masters.
No slaves.
Only <T> as peer mesh<T>.
(. asm (. Qt<T> (. lisp ())))
self := student
```

The **native ESP32\* shim** (`cqnl_vm_esp32_shim`) is not an accessory export.
It is the **runtime model** of CQNL Studio 5D:

| Studio surface | Maps to shim |
|----------------|--------------|
| Qt widgets | `Qt<T>` → spine projections |
| Lisp emit-T | `PRINT ; T=` / program image |
| ASM PRINT kinds | `cqnl::Instr` opcode stream |
| 6NF / quadbit | same `T` table on device |
| Flow Board | peer image health, not device hierarchy |
| Flash package | `CQNL_STUDIO_IMAGE[]` into shim |

Studio is a **peer that authors**. Devices are **peers that run**.
No master channel. No slave role bit.

## Files

| Path | Role |
|------|------|
| `src/engine/cqnl_vm_cornerstone.ts` | Image build, Instr lower, C++ export, mesh HUD state |
| `src/components/CqnlCornerstonePanel.tsx` | 5D strip · Build image · Export shim |
| `src/components/Mc5dFlowStudio.tsx` | Panel + state |
| `cqnl_vm_esp32_shim.zip` | Native package (flash root) |

## Authoring loop

1. Place Qt&lt;T&gt; widgets (dial, place, labels…).
2. **Build image** → `lastImage` from `lowerWidgetsToEmitSpine` → `Instr[]`.
3. **Export shim** → `formatVmImageAsCpp` → paste over program in shim `main` / blob.
4. `pio run -t upload` on any ESP32\* peer.

## Status strip

`cornerstoneStageStatus` → `VM mesh<T>` ok when an image exists.

## Non-goals

- Studio remote-controlling devices as slaves
- Electing a mesh master in the IDE
- Different type tables on host vs device
