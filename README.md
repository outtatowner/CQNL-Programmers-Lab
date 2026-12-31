# CQNL-Programmers-Lab (`Studio 5D`)

**Status:** Public testing & staging release (target publication window: **2027-01-01 UTC**)  
**Repository:** `https://github.com/outtatowner/CQNL-Programmers-Lab.git`  
**Companion Provenance Anchor:** `https://github.com/outtatowner/Incrypt-Lab`  

`CQNL-Programmers-Lab` is an educational, browser-first workbench and engine testbed for exploring **CQNL**, **4dOS** spatial-temporal/epoch framing, **EBBE** autopoietic `Qt<T>` holon concepts, **ESP32/PlatformIO shim** targets (`cqnl_vm_esp32_shim`), and **sky130 EPOC** architectural abstractions. It is built so human testers, students, skeptics, and LLM/agent crawlers can inspect deterministic simulations, run unit tests, and audit provenance without conflating simulation (`datum`) with verified silicon or formal closure (`factum`).

---

## Table of Contents

1. [Strict Non-Claims & Scope Boundaries](#strict-non-claims--scope-boundaries)
2. [Core Invariants & Grammar Rules](#core-invariants--grammar-rules)
3. [Architecture & Repository Layout](#architecture--repository-layout)
4. [Quickstart for Testers](#quickstart-for-testers)
5. [LLM Crawling, `llms.txt`, and Machine-Readable Surface](#llm-crawling-llmstxt-and-machine-readable-surface)
6. [Nostr Publishing, `kind:1063` Parity, and Provenance](#nostr-publishing-kind1063-parity-and-provenance)
7. [Embedded Shim & Patch Provenance](#embedded-shim--patch-provenance)
8. [Historical Case Study (Non-Executable)](#historical-case-study-non-executable)
9. [Verification Checklist Before & During Testing](#verification-checklist-before--during-testing)
10. [Reporting Bugs, Ambiguities, and Falsifications](#reporting-bugs-ambiguities-and-falsifications)

---

## Strict Non-Claims & Scope Boundaries

Read this before citing or benchmarking anything in this repository:

- **Not production security or cryptography:** Nothing in this repository constitutes audited cryptographic primitives, side-channel resistance, or production access control.
- **Not silicon sign-off:** Browser/WASM execution, `src/engine/` simulators, and `cqnl_vm_esp32_shim/` do **not** establish `sky130` DRC/LVS/GDSII closure, tapeout readiness, or physical hardware certification.
- **Not formal theorem closure:** TypeScript tests and host checks do **not** substitute for compiled Lean/proof correspondence or full holon gate closure (`H = N ∧ E ∧ I ∧ C ∧ R ∧ V ∧ A`).
- **Datum vs. Factum:** Fixtures, traces, and UI views are **datum** (inspectable models and slices), not **factum** (independently certified physical or mathematical artifacts).
- **No live offensive tooling:** Any historical incident references are strictly non-executable provenance and systems-race analogies.

---

## Core Invariants & Grammar Rules

- **Fail-closed boundary semantics:** Invalid, partial, ambiguous, or duplicate-replay inputs must resolve to `DEFER` or `DENY` with **zero state mutation**.
- **Gate A vs. Information Preorder (`⊑`) separation:**
  - Boundary byte/gate contracts (`ALLOW` / `DENY` / `DEFER`) remain orthogonal to representation ordering.
  - `⊑` denotes a Scott-style information/nesting preorder (`⊥ ⊑ x`; flat/branching forms below nested forms), **not** an automatic admission oracle.
- **Cons / cell semantics (`.`):** In grammar notes and holon fixtures, `.` denotes right-associative cell/cons construction (`(. H T)`), not C/TypeScript struct-field access.
- **Freestanding / Q16.16 scope guards:** Where Q16.16 / freestanding contracts are tested (`src/engine/fb_q16_quad.ts`, `src/engine/boundary_gate.ts`, etc.), treat host/network/AI helpers (`server.ts`, Ollama/model panels) as workbench conveniences outside freestanding core claims.

---

## Architecture & Repository Layout

```text
CQNL-Programmers-Lab/
├── README.md                          # This canonical repository overview
├── index.html                         # App entry + discovery/alternate links
├── package.json / bun.lock            # Scripts and dependency lockfiles
├── vite.config.ts / tsconfig.json     # Build and TypeScript configuration
├── server.ts                          # Optional local/workbench server layer
├── slice-manifest.json                # Registered slice paths, sizes, and hashes
├── SHA256SUMS.txt                     # Release integrity checksums
├── scripts/
│   └── pack-source.mjs                # Source bundle packager
├── public/
│   ├── llms.txt                       # Curated LLM entry index (v2.1-compatible)
│   ├── doc/                           # Static documentation mirror (e.g. index.html / .md)
│   ├── assets/aistudio/               # Exported bundles & study transcripts
│   └── downloads/
│       ├── source-release.json        # Release metadata pointer
│       └── cqnl-programmers-lab-source.tar.gz
├── cqnl_vm_esp32_shim/                # Embedded ESP32/PlatformIO VM & mesh shim
│   ├── platformio.ini
│   ├── docs/SHIM.md
│   ├── include/{cqnl_vm_t.hpp,cqnl_mesh_t.hpp}
│   ├── logic/{app.asm,app.lisp}
│   └── src/main.cpp
└── src/
    ├── App.tsx                        # Main Studio 5D workbench shell
    ├── components/                    # Inspectors, editors, views, drawers, panels
    ├── engine/                        # Simulators, VM/Q16/gate logic, and *.test.ts suites
    └── hooks/                         # PWA / UI hooks
