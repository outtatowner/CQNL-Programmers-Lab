# CQNL VM native shim · ESP32* · peer mesh&lt;T&gt;

## Law

```
No masters.
No slaves.
Only <T> as peer mesh<T>.
(. asm (. Qt<T> (. lisp ())))
self := student
```

## What this package is

A **shallow** register machine that runs on ESP32* without a host IDE:

| Piece | Role |
|-------|------|
| `cqnl_vm_t.hpp` | VM + primitive `T` + typed `PRINT` |
| `cqnl_mesh_t.hpp` | Peer frames, emit/accept/exchange — **symmetric** |
| `main.cpp` | Loads a tiny program, runs two peers in-process |

Peers share **T**, not rank. `mesh_exchange(A,B)` drains both outboxes into the other inbox. Neither node is authority.

## T (same Studio table)

`nil | bool | int | q16 | text | event | ratio | enum`

`PRINT R0 ; T=ratio` and `PEER_EMIT` carry the same tag the Studio typemap uses for Qt / nf6 / quadbit.

## Build

```bash
cd cqnl_vm_esp32_shim
pio run -e esp32_s3_cqnl_vm -t upload
pio device monitor
```

Or `esp32_cqnl_vm` for classic ESP32.

## Expected monitor

```
CQNL VM shim · peer mesh<T> · no masters · no slaves
[peer-A] PRINT outs=3
  #0 T=int i=0
  #1 T=int i=4
  #2 T=ratio i=4
[peer-B] PRINT outs=1
  #0 T=ratio i=4
```

## Non-goals (shallow) & explicit non-claims

- Full Lisp parser on-device (load precompiled `Instr[]` from Studio)
- TCP/UDP transport (inbox is RAM; swap `mesh_exchange` for radio later)
- Master election, roles, or “coordinator” bits in the frame
- **Host vs. target framing**: `main.cpp` runs two peers in-process in RAM (`SIMULATED_HOST_MODEL`). Studio previews simulate host deltas — not live radio hardware.
- **No sky130 GDS/DRC tapeout**, **no native Qt 6 binary parity**, and **no compiled Lean/lake proof closure** are claimed here.

## Extension

Replace in-process `mesh_exchange` with ESP-NOW / UDP that serializes `MeshFrame` bytes. Frame has **no authority field** — do not add one.
