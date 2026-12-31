/**
 * Pure-logic ASP -> C -> C++ -> () lowering chain & Qt<T> /dev/fb0 UI transposer/interposer.
 *
 * Faithful to the attached 4dOS / qt_mocless / cqnl_qt6_mocless_holon_standalone headers:
 *   - MAGIC_HQ6T = 0x48513654 ("HQ6T"), TAG_HOLON_QT6_T = 0xA1C0
 *   - MAGIC_4DOS = 0x34644F53 ("4dOS"), MMIO_BASE = 0x4000E000, MMIO_SPEC_GATE = 0x4000E400
 *   - MMIO_LIBRARY = 0x40020000, MMIO_WEAR = 0x4002F800
 *   - BAN3 clamp = ±0x00007000 (±0.4375 in Q16.16)
 *   - Standing-wave pure model: psi_model = ban3(backward - (forward >> 1))
 *   - HolonMesh<T, 256> stores its backing array as `hwa` (never `slots`, which is a no-op macro)
 *   - FB0 multimodal scratchpad: 384x384 conceptual surface mapped as 8x8 = 64 patches (1:1 WAVE_N)
 *   - NativeQt6Runtime role atoms (`AtomShell` inherits `Chrome + Surface + Tick`)
 *   - GOLD modals bound to `collapse_stable()` seal
 *
 * Host vs. target framing (explicit non-claims):
 *   SIMULATED_HOST_MODEL — this TypeScript workstation bridge models Qt<T> /dev/fb0
 *   deltas in the browser. It does NOT claim native Qt 6 binary parity, sky130 GDS/DRC
 *   closure, or compiled Lean/lake proofs.
 */

import {
  BAN3,
  GOLDEN,
  MAGIC_HQ6T,
  PATCH_GRID,
  TAG_HOLON_QT6_T,
  WAVE_N,
  ban3,
  fnv1a32,
  hex16,
  hex32,
} from './cqnl';
import type { SelfContainer } from './manifold';

export { MAGIC_HQ6T, TAG_HOLON_QT6_T, BAN3, WAVE_N, PATCH_GRID };

export const MAGIC_4DOS = 0x34644f53;
export const AGENCY_MAGIC = 0x4147454e;
export const MMIO_BASE = 0x4000e000;
export const MMIO_SPEC_GATE = 0x4000e400;
export const MMIO_LIBRARY = 0x40020000;
export const MMIO_WEAR = 0x4002f800;
export const MOTION_FRAME_TAG = 0x9ec3;
export const FB0_CONCEPT_W = 384;
export const FB0_CONCEPT_H = 384;
export const FB0_CONCEPT_PATCH_SZ = 48; // 384 / 8 = 48px
export const QUOTIENT_W = 640;
export const QUOTIENT_H = 240;

export type QtLinkMode =
  | 'QT6_MOCLESS_PARITY_C++17'
  | 'HEADER_ONLY_MOCLESS_C++17'
  | 'SYSTEM_QT6';

export type AspChainStage = 'asp' | 'c' | 'cpp' | 'lisp';

export type AtomKindId =
  | 'Surface'
  | 'TextBuffer'
  | 'Chrome'
  | 'FilePick'
  | 'Tick'
  | 'Shell'
  | 'Runtime'
  | 'Layout'
  | 'Status';

export interface QtRoleAtom {
  id: AtomKindId;
  cppName: string;
  inherits: readonly AtomKindId[];
  role: string;
  widgetParity: string;
}

export const QT_ROLE_ATOMS: ReadonlyArray<QtRoleAtom> = [
  {
    id: 'Surface',
    cppName: 'AtomSurface',
    inherits: [],
    role: '/dev/fb0 raster target & live manifold projection plane',
    widgetParity: 'QWidget / QImage(384x384)',
  },
  {
    id: 'Chrome',
    cppName: 'AtomChrome',
    inherits: [],
    role: 'Obsidian titlebar, borders, and focus frame',
    widgetParity: 'QMainWindow / QFrame',
  },
  {
    id: 'Tick',
    cppName: 'AtomTick',
    inherits: [],
    role: 'Deterministic epoch driver & standing-wave clock',
    widgetParity: 'QTimer / epoch()',
  },
  {
    id: 'Shell',
    cppName: 'AtomShell',
    inherits: ['Chrome', 'Surface', 'Tick'],
    role: 'Composite host window wrapping self&&self[] inside Qt<T>',
    widgetParity: 'QtHost<HolonState>',
  },
  {
    id: 'TextBuffer',
    cppName: 'AtomTextBuffer',
    inherits: [],
    role: 'Query () ingress editor and ASP->C->C++ code viewer',
    widgetParity: 'QLineEdit / QPlainTextEdit',
  },
  {
    id: 'FilePick',
    cppName: 'AtomFilePick',
    inherits: [],
    role: 'Manifest & .qco bundle selection gate',
    widgetParity: 'QFileDialog (airgapped stub)',
  },
  {
    id: 'Layout',
    cppName: 'AtomLayout',
    inherits: [],
    role: '8x8 patch grid & responsive drawer geometry',
    widgetParity: 'QVBoxLayout / QGridLayout',
  },
  {
    id: 'Status',
    cppName: 'AtomStatus',
    inherits: [],
    role: 'HQ6T magic, MMIO base, epoch, and BAN3 rail readout',
    widgetParity: 'QStatusBar / QLabel',
  },
  {
    id: 'Runtime',
    cppName: 'NativeQt6Runtime',
    inherits: ['Shell', 'Layout', 'Status'],
    role: 'Zero-moc signal/listener pump binding onChanged -> /dev/fb0',
    widgetParity: 'QApplication (moc-less)',
  },
];

export interface GoldModalSpec {
  id: 'MODAL1_Avatar' | 'MODAL2_Ingress' | 'MODAL3_Bicameral' | 'MODAL4_Substrate';
  label: string;
  binding: string;
  sourceHeader: string;
}

export const GOLD_MODALS: ReadonlyArray<GoldModalSpec> = [
  {
    id: 'MODAL1_Avatar',
    label: 'Avatar',
    binding: '(. self self[]) visual manifold carrier',
    sourceHeader: 'cqnl_qt_hwa_polish.hpp',
  },
  {
    id: 'MODAL2_Ingress',
    label: 'Ingress',
    binding: '() query projection & .qco gate',
    sourceHeader: 'cqnl_qt_hwa_polish.hpp',
  },
  {
    id: 'MODAL3_Bicameral',
    label: 'Bicameral',
    binding: 'psi- = ban3(bwd - (fwd >> 1)) wave mirror',
    sourceHeader: 'cqnl_standing_wave_chat.hpp',
  },
  {
    id: 'MODAL4_Substrate',
    label: 'Substrate',
    binding: '4dOS MMIO 0x4000E000 + /dev/fb0 interposer',
    sourceHeader: '4dos_core.hpp',
  },
];

export interface QuadbitRails {
  a0: number;
  a1: number;
  aU: number;
  aX: number;
}

export interface Fb0Patch {
  index: number; // 0..63 (1:1 with WAVE_N)
  gx: number; // 0..7
  gy: number; // 0..7
  slotIndex: number; // 0..255
  energyQ16: number; // BAN3-clamped signed Q16.16
  r: number;
  g: number;
  b: number;
}

export interface HolonQt6State {
  magic: number; // MAGIC_HQ6T = 0x48513654
  tag: number; // TAG_HOLON_QT6_T = 0xA1C0
  query: string;
  epoch: number;
  phaseDeltaQ16: number; // user slider
  permeabilityQ16: number; // user slider (0..BAN3)
  ban3Guard: boolean;
  interposeEnabled: boolean;
  rails: QuadbitRails;
  waveFwd: number[]; // length 64
  waveBwd: number[]; // length 64
  wavePure: number[]; // length 64: ban3(bwd - (fwd >> 1))
  fb0Patches: Fb0Patch[]; // length 64 (8x8)
  collapseSeal: number;
  activeAtom: AtomKindId;
  activeModal: GoldModalSpec['id'];
}

function clampByte(n: number): number {
  if (n < 0) return 0;
  if (n > 255) return 255;
  return n | 0;
}

function computeRails(wavePure: number[], waveFwd: number[], phaseDeltaQ16: number): QuadbitRails {
  let posSum = 0;
  let negSum = 0;
  let absSum = 0;
  for (let i = 0; i < wavePure.length; i += 1) {
    const v = wavePure[i];
    if (v >= 0) posSum += v;
    else negSum += -v;
    absSum += Math.abs(waveFwd[i] - v);
  }
  const n = Math.max(1, wavePure.length);
  return {
    a0: ban3(Math.trunc(negSum / n)),
    a1: ban3(Math.trunc(posSum / n)),
    aU: ban3(Math.trunc(absSum / (n * 2))),
    aX: ban3(phaseDeltaQ16),
  };
}

function transposeFb0Patches(
  container: SelfContainer,
  wavePure: number[],
  waveFwd: number[],
  epoch: number,
  permeabilityQ16: number,
  interposeEnabled: boolean,
  ban3Guard: boolean
): Fb0Patch[] {
  const patches: Fb0Patch[] = new Array(WAVE_N);
  const perm = Math.max(0, Math.min(BAN3, permeabilityQ16)) / BAN3;

  for (let i = 0; i < WAVE_N; i += 1) {
    const gx = i % PATCH_GRID;
    const gy = Math.floor(i / PATCH_GRID);
    const slotIndex = (i * 4 + (epoch & 3)) & 0xff;
    const slot = container.slots[slotIndex];
    const psi = wavePure[i] ?? 0;
    const fwd = waveFwd[i] ?? 0;
    const rawEnergy = Math.trunc(psi * (0.4 + 0.6 * perm) + (slot ? slot.d4.wQ16 >> 1 : 0));
    const energyQ16 = ban3Guard ? ban3(rawEnergy) : Math.max(-0x10000, Math.min(0x10000, rawEnergy));

    const norm = Math.max(-1, Math.min(1, energyQ16 / BAN3));
    const fwdNorm = Math.max(0, Math.min(1, (fwd + BAN3) / (2 * BAN3)));
    const atom = slot ? slot.d1.atom : 2;

    let r: number;
    let g: number;
    let b: number;

    if (!interposeEnabled) {
      // Raw pass-through luminance from self[] slot magnitude
      const lum = Math.round(30 + Math.abs(norm) * 165);
      r = clampByte(lum - 10);
      g = clampByte(lum);
      b = clampByte(lum + 18);
    } else if (norm >= 0) {
      // Positive antinode: obsidian -> cyan/sky
      r = clampByte(Math.round(14 + norm * 52 + (atom === 2 ? 48 : 0)));
      g = clampByte(Math.round(32 + norm * 168 + fwdNorm * 22));
      b = clampByte(Math.round(68 + norm * 184));
    } else {
      // Negative phase: obsidian -> violet/indigo
      const m = -norm;
      r = clampByte(Math.round(28 + m * 124));
      g = clampByte(Math.round(22 + m * 68 + fwdNorm * 18));
      b = clampByte(Math.round(64 + m * 176));
    }

    patches[i] = { index: i, gx, gy, slotIndex, energyQ16, r, g, b };
  }

  return patches;
}

function computeCollapseSeal(
  query: string,
  epoch: number,
  rails: QuadbitRails,
  interposeEnabled: boolean
): number {
  const payload = `${hex32(MAGIC_HQ6T)}:${hex16(TAG_HOLON_QT6_T)}:${query}:${epoch}:${rails.a0}:${rails.a1}:${rails.aU}:${rails.aX}:${interposeEnabled ? 1 : 0}`;
  return fnv1a32(payload, MAGIC_HQ6T ^ Math.imul(epoch + 1, GOLDEN));
}

export function createHolonQt6(
  container: SelfContainer,
  options?: {
    phaseDeltaQ16?: number;
    permeabilityQ16?: number;
    ban3Guard?: boolean;
    interposeEnabled?: boolean;
  }
): HolonQt6State {
  const phaseDeltaQ16 = ban3(options?.phaseDeltaQ16 ?? 0x00001c00);
  const permeabilityQ16 = Math.max(0, Math.min(BAN3, options?.permeabilityQ16 ?? 0x00004800));
  const ban3Guard = options?.ban3Guard ?? true;
  const interposeEnabled = options?.interposeEnabled ?? true;

  const waveFwd: number[] = new Array(WAVE_N);
  const waveBwd: number[] = new Array(WAVE_N);
  const wavePure: number[] = new Array(WAVE_N);

  for (let i = 0; i < WAVE_N; i += 1) {
    const slot = container.slots[i * 4];
    const fwdRaw = slot ? slot.d4.xQ16 + (phaseDeltaQ16 >> 1) : 0;
    const bwdRaw = slot ? slot.d4.yQ16 - (phaseDeltaQ16 >> 2) : 0;
    const fwd = ban3Guard ? ban3(fwdRaw) : fwdRaw;
    const bwd = ban3Guard ? ban3(bwdRaw) : bwdRaw;
    waveFwd[i] = fwd;
    waveBwd[i] = bwd;
    // Standing-wave model: psi- = ban3(bwd - (fwd >> 1))
    const pureRaw = bwd - (fwd >> 1);
    wavePure[i] = ban3Guard ? ban3(pureRaw) : pureRaw;
  }

  const rails = computeRails(wavePure, waveFwd, phaseDeltaQ16);
  const fb0Patches = transposeFb0Patches(
    container,
    wavePure,
    waveFwd,
    0,
    permeabilityQ16,
    interposeEnabled,
    ban3Guard
  );
  const collapseSeal = computeCollapseSeal(container.query, 0, rails, interposeEnabled);

  return {
    magic: MAGIC_HQ6T,
    tag: TAG_HOLON_QT6_T,
    query: container.query,
    epoch: 0,
    phaseDeltaQ16,
    permeabilityQ16,
    ban3Guard,
    interposeEnabled,
    rails,
    waveFwd,
    waveBwd,
    wavePure,
    fb0Patches,
    collapseSeal,
    activeAtom: 'Shell',
    activeModal: 'MODAL1_Avatar',
  };
}

export function tickHolonQt6(
  state: HolonQt6State,
  container: SelfContainer,
  patch?: {
    phaseDeltaQ16?: number;
    permeabilityQ16?: number;
    ban3Guard?: boolean;
    interposeEnabled?: boolean;
    advanceEpoch?: boolean;
    activeAtom?: AtomKindId;
    activeModal?: GoldModalSpec['id'];
  }
): HolonQt6State {
  const phaseDeltaQ16 = ban3(patch?.phaseDeltaQ16 ?? state.phaseDeltaQ16);
  const permeabilityQ16 = Math.max(
    0,
    Math.min(BAN3, patch?.permeabilityQ16 ?? state.permeabilityQ16)
  );
  const ban3Guard = patch?.ban3Guard ?? state.ban3Guard;
  const interposeEnabled = patch?.interposeEnabled ?? state.interposeEnabled;
  const advanceEpoch = patch?.advanceEpoch ?? true;
  const epoch = advanceEpoch ? state.epoch + 1 : state.epoch;

  const waveFwd = new Array<number>(WAVE_N);
  const waveBwd = new Array<number>(WAVE_N);
  const wavePure = new Array<number>(WAVE_N);

  const permScale = permeabilityQ16 / Math.max(1, BAN3);

  for (let i = 0; i < WAVE_N; i += 1) {
    const left = state.waveFwd[(i + WAVE_N - 1) % WAVE_N];
    const center = state.waveFwd[i];
    const right = state.waveFwd[(i + 1) % WAVE_N];
    const slot = container.slots[(i * 4 + (epoch & 3)) & 0xff];
    const drive = slot ? Math.trunc(slot.d4.zQ16 * 0.18 * permScale) : 0;

    // 1D coupled standing-wave step anchored to self[] container slots
    const fwdRaw = Math.trunc(
      (left + right + center * 2) * 0.25 +
        (advanceEpoch ? drive + (phaseDeltaQ16 >> 2) : 0)
    );
    const bwdRaw = Math.trunc(
      (state.waveBwd[(i + 1) % WAVE_N] + state.waveBwd[(i + WAVE_N - 1) % WAVE_N]) * 0.5 +
        (advanceEpoch ? Math.trunc((slot?.d4.yQ16 ?? 0) * 0.15) - (phaseDeltaQ16 >> 3) : 0)
    );

    const fwd = ban3Guard ? ban3(fwdRaw) : fwdRaw;
    const bwd = ban3Guard ? ban3(bwdRaw) : bwdRaw;
    waveFwd[i] = fwd;
    waveBwd[i] = bwd;
    const pureRaw = bwd - (fwd >> 1);
    wavePure[i] = ban3Guard ? ban3(pureRaw) : pureRaw;
  }

  const rails = computeRails(wavePure, waveFwd, phaseDeltaQ16);
  const fb0Patches = transposeFb0Patches(
    container,
    wavePure,
    waveFwd,
    epoch,
    permeabilityQ16,
    interposeEnabled,
    ban3Guard
  );
  const collapseSeal = computeCollapseSeal(container.query, epoch, rails, interposeEnabled);

  return {
    ...state,
    query: container.query,
    epoch,
    phaseDeltaQ16,
    permeabilityQ16,
    ban3Guard,
    interposeEnabled,
    rails,
    waveFwd,
    waveBwd,
    wavePure,
    fb0Patches,
    collapseSeal,
    activeAtom: patch?.activeAtom ?? state.activeAtom,
    activeModal: patch?.activeModal ?? state.activeModal,
  };
}

export function buildAspChain(
  container: SelfContainer,
  qtState: HolonQt6State,
  linkMode: QtLinkMode
): Record<AspChainStage, string> {
  const q = container.query.replace(/"/g, '\\"');
  const qSym = container.query.replace(/[^a-zA-Z0-9_]/g, '_') || 'unit';
  const sealHex = hex32(qtState.collapseSeal);
  const a0Hex = hex16(qtState.rails.a0 & 0xffff);
  const a1Hex = hex16(qtState.rails.a1 & 0xffff);

  const asp = [
    `; Stage 0 — ASP declarative lowering primitive`,
    `; Chain: (. ASP (. C (. C++ ())))`,
    `.asp_unit "${q}"`,
    `  .magic        ${hex32(MAGIC_HQ6T)}      ; HQ6T`,
    `  .tag          ${hex16(TAG_HOLON_QT6_T)}          ; TAG_HOLON_QT6_T`,
    `  .dos_magic    ${hex32(MAGIC_4DOS)}      ; 4dOS`,
    `  .mmio_base    ${hex32(MMIO_BASE)}      ; MMIO control window`,
    `  .spec_gate    ${hex32(MMIO_SPEC_GATE)}      ; .qco admission gate`,
    `  .ban3_limit   ${hex32(BAN3)}      ; ±0.4375 Q16.16`,
    `  .fb0_grid     ${PATCH_GRID}x${PATCH_GRID} (${WAVE_N} patches, ${FB0_CONCEPT_W}x${FB0_CONCEPT_H})`,
    `  .quotient     ${QUOTIENT_W}x${QUOTIENT_H} (sacred 8:3)`,
    `  .lower_to     (. C (. C++ ()))`,
    `  .seal         ${sealHex}`,
    `.end_asp`,
  ].join('\n');

  const c = [
    `/* Stage 1 — Freestanding C ABI (lowered from ASP) */`,
    `#include <stdint.h>`,
    ``,
    `#define MAGIC_4DOS      ${hex32(MAGIC_4DOS)}u`,
    `#define MAGIC_HQ6T      ${hex32(MAGIC_HQ6T)}u`,
    `#define TAG_HOLON_QT6_T ${hex16(TAG_HOLON_QT6_T)}u`,
    `#define MMIO_BASE       ${hex32(MMIO_BASE)}u`,
    `#define MMIO_SPEC_GATE  ${hex32(MMIO_SPEC_GATE)}u`,
    `#define MMIO_LIBRARY    ${hex32(MMIO_LIBRARY)}u`,
    `#define MMIO_WEAR       ${hex32(MMIO_WEAR)}u`,
    `#define BAN3_Q16        ${hex32(BAN3)}`,
    `#define MOTION_TAG      ${hex16(MOTION_FRAME_TAG)}u`,
    ``,
    `static inline int32_t ban3_clamp(int32_t v) {`,
    `  if (v >  BAN3_Q16) return  BAN3_Q16;`,
    `  if (v < -BAN3_Q16) return -BAN3_Q16;`,
    `  return v;`,
    `}`,
    ``,
    `typedef struct {`,
    `  uint32_t magic;`,
    `  uint16_t tag;`,
    `  uint16_t epoch;`,
    `  int32_t  a0, a1, aU, aX;`,
    `  int32_t  fb0_patch[${WAVE_N}]; /* 8x8 == WAVE_N */`,
    `} fourdos_fb0_frame_t;`,
    ``,
    `/* Standing-wave pure model: psi- = ban3(bwd - (fwd >> 1)) */`,
    `int32_t fourdos_step_wave(int32_t fwd, int32_t bwd) {`,
    `  return ban3_clamp(bwd - (fwd >> 1));`,
    `}`,
    ``,
    `/* Current snapshot for (${q}): seal=${sealHex} */`,
    `void fourdos_init_${qSym}(fourdos_fb0_frame_t* out) {`,
    `  out->magic = MAGIC_HQ6T;`,
    `  out->tag   = TAG_HOLON_QT6_T;`,
    `  out->epoch = ${qtState.epoch}u;`,
    `  out->a0    = ${qtState.rails.a0}; /* ${a0Hex} */`,
    `  out->a1    = ${qtState.rails.a1}; /* ${a1Hex} */`,
    `  out->aU    = ${qtState.rails.aU};`,
    `  out->aX    = ${qtState.rails.aX};`,
    `}`,
  ].join('\n');

  const cppGuard =
    linkMode === 'SYSTEM_QT6'
      ? '#define HAS_REAL_QT6 1\n#define QT_MOCLESS_LINK "SYSTEM_QT6"'
      : linkMode === 'HEADER_ONLY_MOCLESS_C++17'
        ? '#define QT_MOCLESS_LINK "HEADER_ONLY_MOCLESS_C++17" // zero moc'
        : '#define QT_MOCLESS_LINK "QT6_MOCLESS_PARITY_C++17" // zero moc';

  const cpp = [
    `// Stage 2 — C++17 Qt<T> /dev/fb0 transposer & interposer`,
    `// Link mode: ${linkMode}`,
    cppGuard,
    `#include <array>`,
    `#include <cstdint>`,
    `#include <functional>`,
    ``,
    `template <typename T>`,
    `struct QtHost {`,
    `  T value{};`,
    `  std::function<void(const T&)> onChanged;`,
    `  void set(const T& next) {`,
    `    value = next;`,
    `    if (onChanged) onChanged(value);`,
    `  }`,
    `};`,
    ``,
    `// Member array is named \`hwa\` (NOT \`slots\`,`,
    `// which is a no-op macro under moc-less Qt).`,
    `template <typename T, std::size_t N = 256>`,
    `struct HolonMesh {`,
    `  std::array<T, N> hwa{};`,
    `  uint32_t magic = ${hex32(MAGIC_HQ6T)}u;`,
    `  uint16_t tag   = ${hex16(TAG_HOLON_QT6_T)}u;`,
    `};`,
    ``,
    `struct Fb0InterposerState {`,
    `  uint32_t epoch = ${qtState.epoch}u;`,
    `  uint32_t collapseSeal = ${sealHex}u;`,
    `  bool     interpose = ${qtState.interposeEnabled ? 'true' : 'false'};`,
    `  bool     ban3Guard = ${qtState.ban3Guard ? 'true' : 'false'};`,
    `  // 8x8 patches -> /dev/fb0 (${FB0_CONCEPT_W}x${FB0_CONCEPT_H})`,
    `  std::array<int32_t, ${WAVE_N}> patches{};`,
    `};`,
    ``,
    `// HOLON === HWA === (. HWA p) === (. HWA HWA[]) === Qt<T>(.)`,
    `using SelfQtSurface = QtHost<Fb0InterposerState>;`,
    `using SelfMesh256   = HolonMesh<int32_t, 256>;`,
  ].join('\n');

  // Executable Lisp program verified against src/engine/lisp.ts + vm.ts
  const lisp = [
    `; Stage 3 — Runnable Lisp lowering (. ASP (. C (. C++ ()))) + (. lisp Qt<T>)`,
    `(define ASP 'ASP_primitive)`,
    `(define C 'C_abi_4dOS)`,
    `(define C++ 'Cpp17_mocless)`,
    `(define Qt<T> 'HQ6T_fb0_interposer)`,
    ``,
    `(define chain (. ASP (. C (. C++ ()))))`,
    `(define ui_surface (. lisp Qt<T>))`,
    `(define self_fb0 (cons '${qSym} (cons ${qtState.epoch} '())))`,
    ``,
    `(emit chain)`,
    `(emit ui_surface)`,
    `(emit self_fb0)`,
  ].join('\n');

  return { asp, c, cpp, lisp };
}

export function getAtomById(id: AtomKindId): QtRoleAtom {
  return QT_ROLE_ATOMS.find((a) => a.id === id) ?? QT_ROLE_ATOMS[0];
}
