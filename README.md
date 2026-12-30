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
