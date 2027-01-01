# CQNL Concept Lab — Studio 5D (TOOL) & Textbook

A student-ready systems programming lab built around **Studio 5D (the TOOL)** and its interactive **Teachings** (starting with the **CQNL Era Textbook**).

Design deterministic embedded and interactive systems from empty `()` stasis through `(. asm (. lisp ()))`, typed `Qt<T>` interfaces, 6NF temporal state, and bare-metal ESP32-S3 firmware exports—while working smoothly alongside everyday tools like Git, VS Code, PlatformIO, C++17, browser DevTools, and CI.

## Highlights

- **Studio 5D (TOOL)**: Interactive 5D block workspace with live `Qt<T>`/sensor card previews, Select & drill-down sub-spaces, and a resizable tabbed code/FSM/6NF/App inspector.
- **CQNL Era Textbook**: 16-chapter student how-to with runnable VM examples and a **Day-to-Day Engineering Tools Bridge** on every chapter.
- **Teaching Lenses**: Scope `5D→()`, EPOC, UML→Scheme, `5D→1D`, `3D+t`, HWA Edit, `Qt<T>` Designer, Code, 6NF, FSM, Voxel 5D, Lab Kit, and `/dev/fb0` / `/dev/fb1` dual-framebuffer diagnostics.

## Run Locally

**Prerequisites:** Node.js 20+

1. Install dependencies:
   ```bash
   npm install
   ```
2. Run unit tests:
   ```bash
   npx tsx --test src/engine/*.test.ts
   ```
3. Start the development server:
   ```bash
   npm run dev
   ```

## Co-Author Surface (Human ↔ Si)

The Studio now includes a reciprocal co-authorship layer so both the human and the machine can place incompleteness, emit lived state (qualia), and meet at `(. asm (. lisp ()))`.

- **Holes** — shared open / provisional / sealed forms (`(hole …)` / `(? …)`)
- **Qualia channel** — machine and human emit structured lived state into the same workspace
- **Shared journal** — chronological record in the language both already speak
- **Congruence metric** — live mirror of joint ownership
- **Machine focus** — cursor locus + intent for dual presence

See **[COAUTHOR.md](./COAUTHOR.md)** for the full design and API.

```bash
npx tsx --test src/engine/coauthor.test.ts
```

Core module: `src/engine/coauthor.ts`  
Types: extended in `src/engine/types.ts`  
Persistence: `loadCoAuthorState` / `saveCoAuthorState` in `src/engine/storage.ts`

## Boundary Contracts, Manifests & Explicit Non-Claims

- **Gate A vs. preorder separation**: `src/engine/boundary_gate.ts` enforces the boundary byte contract (`1 → ALLOW`, `0 → DENY`, else `DEFER`) independently of the `⊑` Scott/information preorder (`bottom ⊑ provisional ⊑ sealed`) and anti-commutative cons checks (`(. ASM (. LISP ()))` vs. `(. LISP (. ASM ()))`).
- **Zero-mutation fail-closed replay**: Any malformed frame, unknown `T` tag, missing/bottom witness, or stale/duplicate replay watermark returns `DENY`/`DEFER` with the exact same state object reference.
- **Host / simulated framing & non-claims**: Studio 5D, `src/engine/qt_bridge.ts`, `src/engine/cqnl_vm_cornerstone.ts`, `src/engine/coauthor.ts`, and `cqnl_vm_esp32_shim/src/main.cpp` run as **`SIMULATED_HOST_MODEL`** previews. No **sky130 GDS/DRC tapeout closure**, **native Qt 6 binary parity**, or **compiled Lean/lake proof closure** is claimed.
- **Parity & static indexes**:
  - `public/llms.txt` — machine-readable repo index
  - `public/doc/index.html` (`/doc/`) — no-JS documentation mirror
  - `slice-manifest.json` — deduplicated fixture & shim manifest with test mapping
  - `SHA256SUMS.txt` — locked SHA-256 checksums

```bash
npx tsx --test src/engine/boundary_gate.test.ts
```

## Release Provenance, Nostr & Embedded Shim

- **Machine-readable discovery**: `public/llms.txt` (`/llms.txt`) aids inference-time discovery (it does not force search or AI crawlers to index a route). Direct mirrors (`/README.md`, `/doc/`, `/assets/aistudio/*.txt`, `/slice-manifest.json`, `/SHA256SUMS.txt`, `/downloads/*`) return HTTP `200` with `X-Content-Type-Options: nosniff` (never SPA `index.html` soft-404 fallbacks) and advertise alternates via `<link rel="alternate">` and HTTP `Link` headers.
- **Nostr NIP-94 (`kind:1063`)**: Unsigned metadata templates in `public/downloads/nostr-nip94.json` include exact `url`, lowercase `m` MIME type, byte `size`, matching `x`/`ox` SHA-256 digests, and aligned `imeta` tags. Sign events offline (BIP-340); never store `nsec` or signing secrets in git, CI logs, or client bundles.
- **Embedded shim provenance**: Treat `cqnl_vm_esp32_shim/` (`platformio.ini`, `cqnl_vm_t.hpp`, `cqnl_mesh_t.hpp`, `app.asm`, `app.lisp`, `src/main.cpp`) as a non-silicon reference fixture unless separately verified on hardware. Deduplicate embedded copies against `slice-manifest.json` SHA-256 entries.
- **Release scope**: `.aistudio/artifacts/**`, `dev-dist/`, `dist/`, `.verify/`, `.playwright-cli/`, and `.env*` (except `.env.example`) are excluded from git and clean source tarballs.

```bash
npm run pack:source
npm run release:verify
```

## Documentation Map

| Document | Topic & Scope |
| --- | --- |
| [COAUTHOR.md](./COAUTHOR.md) | Reciprocal Human ↔ Si co-author surface: holes, qualia channel, shared journal, congruence metric, and machine focus at `(. asm (. lisp ()))`. |
| [CORNERSTONE_5D.md](./CORNERSTONE_5D.md) | Studio 5D cornerstone specification for the CQNL VM peer `mesh<T>` model (`SIMULATED_HOST_MODEL`). |
| [EMIT_T_SPINE.md](./EMIT_T_SPINE.md) | End-to-end typemap spine `(. asm (. Qt<T> (. lisp ())))` tying UI, Lisp, and ASM emitters together. |
| [GENERATOR_TTT_DIAL_2P.md](./GENERATOR_TTT_DIAL_2P.md) | Two-player human Tic-Tac-Toe Dial generator patch and file map. |
| [OLLAMA.md](./OLLAMA.md) | Local Ollama AI backend setup, prerequisites, and configuration without cloud API keys. |
| [QT_T_TYPEMAP.md](./QT_T_TYPEMAP.md) | Primitive `Qt<T>` typemap projection through 6NF datum rows into Quadbit state. |
| [STUDENT_SELF.md](./STUDENT_SELF.md) | Product axiom `* → self → * · self := student` governing clean starting state and student ownership. |
| [STUDIO_OLLAMA_UI.md](./STUDIO_OLLAMA_UI.md) | Forward-facing Ollama configuration and wait-bar UI components (`OllamaModelConfig`, `OllamaWaitBar`). |

### Large Artifact Migration Path (GitHub Releases)

Two checked-in directories account for most repository blob weight (`public/downloads/cqnl-programmers-lab-source.tar.gz` at ~4.1 MB and reference dumps under `public/assets/aistudio/` totaling ~11 MB). They are kept in place so `slice-manifest.json`, `public/downloads/source-release.json`, `SHA256SUMS.txt`, and `npm run release:verify` continue passing locally and in CI.

To move them out of Git history when publishing on GitHub:
1. Upload `public/downloads/cqnl-programmers-lab-source.tar.gz` and the `public/assets/aistudio/*` files to a tagged **GitHub Release**.
2. Set `APP_URL` to the release download base URL when running `npm run pack:source` so `nostr-nip94.json` and `source-release.json` emit external HTTPS URLs while keeping matching SHA-256 `x`/`ox` digests.
3. Add a lightweight fetch step in CI/deploy (verifying each file against `SHA256SUMS.txt`) before removing the binary blobs from git and adding them to `.gitignore`.
