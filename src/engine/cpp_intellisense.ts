/**
 * Pure-logic C/C++17 + Qt<T> + CQNL / Ebbe (EPOC 44:16:4) IntelliSense Engine
 *
 * Zero external dependencies. Powers:
 *   1. Context-aware autocomplete (namespace `::`, member `.` / `->`, `#include`,
 *      Qt<T>, CQNL core, Ebbe/EPOC 44:16:4, ESP32/Arduino, and live local symbols)
 *   2. Lightweight real-time C/C++ diagnostics (unmatched/unclosed braces/parens/
 *      brackets, unterminated strings & block comments, freestanding heap notes)
 *   3. Exact bracket/brace/paren matching for the active caret offset
 */

import type { DiagnosticItem, ParenPair } from './diagnostics';

export type CppCompletionCategory = 'Qt<T>' | 'CQNL' | 'Ebbe' | 'ESP32' | 'C++' | 'Local';

export type CppCompletionKind =
  | 'class'
  | 'struct'
  | 'enum'
  | 'func'
  | 'const'
  | 'macro'
  | 'keyword'
  | 'namespace'
  | 'header'
  | 'field'
  | 'snippet';

export interface CppCompletionItem {
  label: string;
  /** Insertion text. Use `$0` once to indicate desired caret placement. */
  insertText: string;
  kind: CppCompletionKind;
  category: CppCompletionCategory;
  signature: string;
  detail: string;
  /** Optional parent type/namespace hint for dot/arrow/`::` completions. */
  scope?: string;
}

export interface CppCompletionResult {
  items: CppCompletionItem[];
  replaceStart: number;
  replaceEnd: number;
  trigger: 'auto' | 'scope' | 'member' | 'include' | 'manual';
  query: string;
}

export const CPP_INTELLISENSE_ITEMS: ReadonlyArray<CppCompletionItem> = [
  // ── Qt<T> Zero-Moc Framework (cqnl::qt) ────────────────────────────────────
  {
    label: 'ESP32_CQNL_QT<T>',
    insertText: 'cqnl::qt::ESP32_CQNL_QT<$0>',
    kind: 'class',
    category: 'Qt<T>',
    signature: 'template <typename T, QtQuadPlane Plane = CQNL> class ESP32_CQNL_QT',
    detail: 'Zero-moc freestanding reactive Qt<T> state container with 16-slot SelfEmitRing.',
  },
  {
    label: 'NormativeQt<T>',
    insertText: 'cqnl::qt::NormativeQt<$0>',
    kind: 'class',
    category: 'Qt<T>',
    signature: 'using NormativeQt<T> = ESP32_CQNL_QT<T, QtQuadPlane::CQNL>',
    detail: 'Shorthand alias for a CQNL-plane freestanding Qt<T> cell.',
  },
  {
    label: 'Qt6QuadbitFace<Plane>',
    insertText: 'cqnl::qt::Qt6QuadbitFace<cqnl::qt::QtQuadPlane::$0>',
    kind: 'struct',
    category: 'Qt<T>',
    signature: 'template <QtQuadPlane Plane = CQNL> struct Qt6QuadbitFace',
    detail: 'Quadbit UI face binding BAN3 damped Q16.16 psi state to a 2-bit lattice state.',
  },
  {
    label: 'QtQuadPlane',
    insertText: 'cqnl::qt::QtQuadPlane::$0',
    kind: 'enum',
    category: 'Qt<T>',
    signature: 'enum class QtQuadPlane : uint8_t { CQNL, EBBE, OS4D, EPOC }',
    detail: 'The 4 canonical orthogonal CQNL / Ebbe / 4dOS / EPOC planes.',
  },
  {
    label: 'QtQuadPlane::CQNL',
    insertText: 'CQNL',
    kind: 'const',
    category: 'Qt<T>',
    scope: 'QtQuadPlane',
    signature: 'QtQuadPlane::CQNL = 0',
    detail: 'Canonical CQNL plane.',
  },
  {
    label: 'QtQuadPlane::EBBE',
    insertText: 'EBBE',
    kind: 'const',
    category: 'Qt<T>',
    scope: 'QtQuadPlane',
    signature: 'QtQuadPlane::EBBE = 1',
    detail: 'Ebbe distributed specialist plane.',
  },
  {
    label: 'QtQuadPlane::OS4D',
    insertText: 'OS4D',
    kind: 'const',
    category: 'Qt<T>',
    scope: 'QtQuadPlane',
    signature: 'QtQuadPlane::OS4D = 2',
    detail: '4dOS temporal execution plane.',
  },
  {
    label: 'QtQuadPlane::EPOC',
    insertText: 'EPOC',
    kind: 'const',
    category: 'Qt<T>',
    scope: 'QtQuadPlane',
    signature: 'QtQuadPlane::EPOC = 3',
    detail: 'EPOC 44:16:4 parallel quorum plane.',
  },
  {
    label: 'SelfEmitRing',
    insertText: 'cqnl::qt::SelfEmitRing<16>',
    kind: 'class',
    category: 'Qt<T>',
    signature: 'template <size_t Depth = 16> class SelfEmitRing',
    detail: 'Fixed-size zero-heap ring buffer recording epoch, craft opcode, and Q16.16 emissions.',
  },
  {
    label: 'EmitRecord',
    insertText: 'cqnl::qt::EmitRecord',
    kind: 'struct',
    category: 'Qt<T>',
    signature: 'struct EmitRecord { uint32_t epoch; uint16_t craft_opcode; int32_t value_q16; const char* carrier; }',
    detail: 'Single emission record stored in SelfEmitRing (*EARTH, wan_cost = 0).',
  },
  {
    label: 'WidgetRect',
    insertText: 'cqnl::qt::WidgetRect',
    kind: 'struct',
    category: 'Qt<T>',
    signature: 'struct WidgetRect { const char* id, *qt_class, *label; int16_t x, y, w, h; }',
    detail: 'Static screen-clamped geometry entry generated from Qt<T> designer.',
  },
  {
    label: 'kIdeWidgets',
    insertText: 'cqnl::qt::kIdeWidgets',
    kind: 'const',
    category: 'Qt<T>',
    signature: 'inline constexpr WidgetRect kIdeWidgets[]',
    detail: 'Compile-time array of active UI widgets for /dev/fb1 rendering.',
  },
  {
    label: 'kTargetMax',
    insertText: 'cqnl::qt::kTargetMax',
    kind: 'const',
    category: 'Qt<T>',
    signature: 'inline constexpr const cqnl::target::TargetCaps& kTargetMax',
    detail: 'Reference to active ESP32* compile-time capability ceiling.',
  },
  {
    label: 'QtFb1Widget',
    insertText: 'QtFb1Widget',
    kind: 'struct',
    category: 'Qt<T>',
    signature: 'struct QtFb1Widget',
    detail: 'Mocless widget descriptor bound to /dev/fb1 framebuffer.',
  },
  {
    label: 'QtFb0Widget',
    insertText: 'QtFb0Widget',
    kind: 'struct',
    category: 'Qt<T>',
    signature: 'struct QtFb0Widget',
    detail: 'Mocless widget descriptor bound to /dev/fb0 causal trace plane.',
  },
  {
    label: 'QPushButton',
    insertText: '"QPushButton"',
    kind: 'const',
    category: 'Qt<T>',
    signature: 'Qt<T> class: QPushButton',
    detail: 'Tactile action button widget (emits onClick).',
  },
  {
    label: 'QLCDNumber',
    insertText: '"QLCDNumber"',
    kind: 'const',
    category: 'Qt<T>',
    signature: 'Qt<T> class: QLCDNumber',
    detail: 'Numeric readout widget for live VM / sensor values.',
  },
  {
    label: 'QSlider',
    insertText: '"QSlider"',
    kind: 'const',
    category: 'Qt<T>',
    signature: 'Qt<T> class: QSlider',
    detail: 'Horizontal range slider widget (emits onChange).',
  },
  {
    label: 'QDial',
    insertText: '"QDial"',
    kind: 'const',
    category: 'Qt<T>',
    signature: 'Qt<T> class: QDial',
    detail: 'Circular dial control ideal for round GC9A01 / SH8601 displays.',
  },
  {
    label: 'QProgressBar',
    insertText: '"QProgressBar"',
    kind: 'const',
    category: 'Qt<T>',
    signature: 'Qt<T> class: QProgressBar',
    detail: 'Bounded meter bar widget.',
  },
  {
    label: 'QStatusLed',
    insertText: '"QStatusLed"',
    kind: 'const',
    category: 'Qt<T>',
    signature: 'Qt<T> class: QStatusLed',
    detail: 'Binary/quorum status indicator LED widget.',
  },
  {
    label: 'QVBoxLayout',
    insertText: '"QVBoxLayout"',
    kind: 'const',
    category: 'Qt<T>',
    signature: 'Qt<T> container: QVBoxLayout',
    detail: 'Static zero-heap vertical layout container.',
  },
  {
    label: 'QHBoxLayout',
    insertText: '"QHBoxLayout"',
    kind: 'const',
    category: 'Qt<T>',
    signature: 'Qt<T> container: QHBoxLayout',
    detail: 'Static zero-heap horizontal layout container.',
  },
  {
    label: 'QGridLayout',
    insertText: '"QGridLayout"',
    kind: 'const',
    category: 'Qt<T>',
    signature: 'Qt<T> container: QGridLayout',
    detail: 'Static zero-heap multi-column grid layout container.',
  },

  // ── Ebbe / EPOC 44:16:4 Parallel Quorum (cqnl::epoc) ───────────────────────
  {
    label: 'cqnl::epoc',
    insertText: 'cqnl::epoc::$0',
    kind: 'namespace',
    category: 'Ebbe',
    signature: 'namespace cqnl::epoc',
    detail: 'EPOC · Ebbe Planet On a Chip — 44:16:4 cache-line-aligned quorum runtime.',
  },
  {
    label: 'BusFrame44_16_4',
    insertText: 'BusFrame44_16_4',
    kind: 'struct',
    category: 'Ebbe',
    scope: 'cqnl::epoc',
    signature: 'struct alignas(64) BusFrame44_16_4 { uint8_t workspace[44]; uint8_t self_state[16]; uint8_t bind[4]; }',
    detail: '64-byte isolated Ebbe specialist frame (44B private + 16B quorum + 4B thread bind).',
  },
  {
    label: 'SpecialistDescriptor',
    insertText: 'SpecialistDescriptor',
    kind: 'struct',
    category: 'Ebbe',
    scope: 'cqnl::epoc',
    signature: 'struct SpecialistDescriptor',
    detail: 'Static descriptor binding a specialist entry symbol to ESP32 core_id & thread_slot.',
  },
  {
    label: 'QuorumPolicy',
    insertText: 'QuorumPolicy::$0',
    kind: 'enum',
    category: 'Ebbe',
    scope: 'cqnl::epoc',
    signature: 'enum class QuorumPolicy : uint8_t { Majority = 0, Supermajority = 1, Unanimous = 2 }',
    detail: 'Consensus rule used by evaluate_quorum() across active Ebbe specialists.',
  },
  {
    label: 'kWorkspaceBytes',
    insertText: 'kWorkspaceBytes',
    kind: 'const',
    category: 'Ebbe',
    scope: 'cqnl::epoc',
    signature: 'inline constexpr size_t kWorkspaceBytes = 44u',
    detail: 'Size of each specialist’s isolated private workspace in bytes.',
  },
  {
    label: 'kSelfStateBytes',
    insertText: 'kSelfStateBytes',
    kind: 'const',
    category: 'Ebbe',
    scope: 'cqnl::epoc',
    signature: 'inline constexpr size_t kSelfStateBytes = 16u',
    detail: 'Size of each specialist’s published quorum self-state lane in bytes.',
  },
  {
    label: 'kBindBytes',
    insertText: 'kBindBytes',
    kind: 'const',
    category: 'Ebbe',
    scope: 'cqnl::epoc',
    signature: 'inline constexpr size_t kBindBytes = 4u',
    detail: 'Size of the 4-byte thread-binding header (mask, core, epoch, flags).',
  },
  {
    label: 'kBusFrameBytes',
    insertText: 'kBusFrameBytes',
    kind: 'const',
    category: 'Ebbe',
    scope: 'cqnl::epoc',
    signature: 'inline constexpr size_t kBusFrameBytes = 64u',
    detail: 'Total cache-line-aligned EPOC bus frame size (44 + 16 + 4 = 64 bytes).',
  },
  {
    label: 'kMaxSpecialists',
    insertText: 'kMaxSpecialists',
    kind: 'const',
    category: 'Ebbe',
    scope: 'cqnl::epoc',
    signature: 'inline constexpr size_t kMaxSpecialists = 4u',
    detail: 'Maximum parallel Ebbe specialist slots per planet.',
  },
  {
    label: 'g_bus_frames',
    insertText: 'g_bus_frames[$0]',
    kind: 'const',
    category: 'Ebbe',
    scope: 'cqnl::epoc',
    signature: 'inline BusFrame44_16_4 g_bus_frames[kMaxSpecialists]',
    detail: 'Static 64B-aligned bus frame table shared across cores.',
  },
  {
    label: 'EPOC_SPECIALISTS',
    insertText: 'EPOC_SPECIALISTS[$0]',
    kind: 'const',
    category: 'Ebbe',
    scope: 'cqnl::epoc',
    signature: 'static constexpr SpecialistDescriptor EPOC_SPECIALISTS[kSpecialistCount]',
    detail: 'Compile-time Ebbe specialist binding table.',
  },
  {
    label: 'evaluate_quorum',
    insertText: 'evaluate_quorum(cqnl::epoc::kThreadMask4, cqnl::epoc::kPlanetPolicy, &$0)',
    kind: 'func',
    category: 'Ebbe',
    scope: 'cqnl::epoc',
    signature: 'inline bool evaluate_quorum(uint8_t bind_mask4, QuorumPolicy policy, uint8_t* out_votes_for = nullptr) noexcept',
    detail: 'Evaluates live Ebbe specialist votes against the configured QuorumPolicy.',
  },
  {
    label: 'epoc_bind_all_threads',
    insertText: 'epoc_bind_all_threads($0);',
    kind: 'func',
    category: 'Ebbe',
    scope: 'cqnl::epoc',
    signature: 'inline void epoc_bind_all_threads(uint16_t epoch) noexcept',
    detail: 'Writes thread mask, core_id, and epoch into every specialist’s 4B bind header.',
  },
  {
    label: 'epoc_launch_planet',
    insertText: 'epoc_launch_planet();',
    kind: 'func',
    category: 'Ebbe',
    scope: 'cqnl::epoc',
    signature: 'inline void epoc_launch_planet() noexcept',
    detail: 'Binds and invokes all enabled Ebbe specialists across assigned ESP32 cores.',
  },
  {
    label: 'Ebbe specialist entry',
    insertText: 'void my_specialist(cqnl::epoc::BusFrame44_16_4* bus) noexcept {\n  bus->self_state[0] = 1u;\n  bus->self_state[1] = 1u;\n  $0\n}',
    kind: 'snippet',
    category: 'Ebbe',
    signature: 'void entry(cqnl::epoc::BusFrame44_16_4* bus) noexcept',
    detail: 'Scaffold a zero-heap Ebbe 44:16:4 specialist task function.',
  },

  // ── CQNL Core Namespaces (target, a01u, hwa, q16, net, q5d1d) ──────────────
  {
    label: 'cqnl::target',
    insertText: 'cqnl::target::$0',
    kind: 'namespace',
    category: 'CQNL',
    signature: 'namespace cqnl::target',
    detail: 'Compile-time ESP32* target capability traits (. target (. max ())).',
  },
  {
    label: 'cqnl::a01u',
    insertText: 'cqnl::a01u::$0',
    kind: 'namespace',
    category: 'CQNL',
    signature: 'namespace cqnl::a01u',
    detail: 'Atomic (0|1|U) Kleene logic, quadbit lattice, and Xtensa/RISC-V barriers.',
  },
  {
    label: 'cqnl::hwa',
    insertText: 'cqnl::hwa::$0',
    kind: 'namespace',
    category: 'CQNL',
    signature: 'namespace cqnl::hwa',
    detail: 'Recursive HWA := (. HWA HWA[]) zero-heap static cons-chain & Merkle seal.',
  },
  {
    label: 'cqnl::q16',
    insertText: 'cqnl::q16::$0',
    kind: 'namespace',
    category: 'CQNL',
    signature: 'namespace cqnl::q16',
    detail: 'Q16.16 oracle math, BAN3 clamp, LYAP monotonicity, and 4096 B ContinuumPage.',
  },
  {
    label: 'cqnl::qt',
    insertText: 'cqnl::qt::$0',
    kind: 'namespace',
    category: 'Qt<T>',
    signature: 'namespace cqnl::qt',
    detail: 'Freestanding zero-moc ESP32_CQNL_QT<T>, Qt6QuadbitFace, and SelfEmitRing.',
  },
  {
    label: 'cqnl::net',
    insertText: 'cqnl::net::$0',
    kind: 'namespace',
    category: 'CQNL',
    signature: 'namespace cqnl::net',
    detail: 'Radio-guarded 44 B PSMR netcast and 188 B / 1316 B simplex cell framing.',
  },
  {
    label: 'cqnl::q5d1d',
    insertText: 'cqnl::q5d1d::$0',
    kind: 'namespace',
    category: 'CQNL',
    signature: 'namespace cqnl::q5d1d',
    detail: 'Lossless 5D <-> 4D <-> 3D <-> 2D <-> 1D Morton quadbit bijection helpers.',
  },
  {
    label: 'kActive',
    insertText: 'kActive',
    kind: 'const',
    category: 'CQNL',
    scope: 'cqnl::target',
    signature: 'inline constexpr TargetCaps kActive',
    detail: 'Active compile-time ESP32* chip capabilities struct.',
  },
  {
    label: 'TargetCaps',
    insertText: 'TargetCaps',
    kind: 'struct',
    category: 'CQNL',
    scope: 'cqnl::target',
    signature: 'struct TargetCaps',
    detail: 'Hardware trait limits: cores, psram_max_mb, simd_lanes, has_wifi, has_ble, has_thread.',
  },
  {
    label: 'StaticConsStore',
    insertText: 'StaticConsStore<$0>',
    kind: 'class',
    category: 'CQNL',
    scope: 'cqnl::hwa',
    signature: 'template <size_t Cap = kActive.cons_cap> class StaticConsStore',
    detail: 'Zero-heap static HWA cons-chain container with FNV-1a L7->L0 Merkle seal.',
  },
  {
    label: 'seed_ide_hwa_chain',
    insertText: 'seed_ide_hwa_chain($0);',
    kind: 'func',
    category: 'CQNL',
    scope: 'cqnl::hwa',
    signature: 'void seed_ide_hwa_chain(StaticConsStore<Cap>& store) noexcept',
    detail: 'Seeds the 8-craft L0..L7 chromosome cells into a StaticConsStore.',
  },
  {
    label: 'tautology_holds',
    insertText: 'tautology_holds($0, true)',
    kind: 'func',
    category: 'CQNL',
    scope: 'cqnl::hwa',
    signature: 'constexpr bool tautology_holds(bool is_mesh, bool is_network) noexcept',
    detail: 'Checks peer mesh tautology invariant (is_mesh == is_network).',
  },
  {
    label: 'no_masters_no_slaves_ok',
    insertText: 'no_masters_no_slaves_ok(0, 0, true, true)',
    kind: 'func',
    category: 'CQNL',
    scope: 'cqnl::hwa',
    signature: 'constexpr bool no_masters_no_slaves_ok(uint16_t m, uint16_t s, bool mesh, bool net) noexcept',
    detail: 'Verifies peerless node symmetry.',
  },
  {
    label: 'fnv1a32',
    insertText: 'fnv1a32($0)',
    kind: 'func',
    category: 'CQNL',
    scope: 'cqnl::hwa',
    signature: 'constexpr uint32_t fnv1a32(const char* s, uint32_t seed = 0x811C9DC5u) noexcept',
    detail: 'Deterministic 32-bit FNV-1a hash used for cons seals.',
  },
  {
    label: 'ConsCell',
    insertText: 'ConsCell',
    kind: 'struct',
    category: 'CQNL',
    scope: 'cqnl::hwa',
    signature: 'struct ConsCell',
    detail: 'Single static cons cell in StaticConsStore.',
  },
  {
    label: 'kEightCraft',
    insertText: 'kEightCraft[$0]',
    kind: 'const',
    category: 'CQNL',
    scope: 'cqnl::hwa',
    signature: 'inline constexpr CraftGene kEightCraft[8]',
    detail: 'The 8 canonical craft opcodes (0xA0C0..0xA0C7).',
  },
  {
    label: 'ban3',
    insertText: 'ban3($0)',
    kind: 'func',
    category: 'CQNL',
    scope: 'cqnl::q16',
    signature: 'constexpr int32_t ban3(int32_t v) noexcept',
    detail: 'Clamps a Q16.16 value symmetrically into ±QCNL10_SANCTUARY (±28672).',
  },
  {
    label: 'mul_asr',
    insertText: 'mul_asr($0, cqnl::q16::QCNL10_BANACH_GAMMA)',
    kind: 'func',
    category: 'CQNL',
    scope: 'cqnl::q16',
    signature: 'constexpr int32_t mul_asr(int32_t a, int32_t b) noexcept',
    detail: 'Exact Q16.16 fixed-point multiply with arithmetic shift right 16.',
  },
  {
    label: 'lyap_monotone_ok',
    insertText: 'lyap_monotone_ok($0, next_e)',
    kind: 'func',
    category: 'CQNL',
    scope: 'cqnl::q16',
    signature: 'constexpr bool lyap_monotone_ok(int32_t e_prev, int32_t e_next) noexcept',
    detail: 'Checks non-increasing Lyapunov energy stability bound.',
  },
  {
    label: 'QCNL10_UNITY',
    insertText: 'QCNL10_UNITY',
    kind: 'const',
    category: 'CQNL',
    scope: 'cqnl::q16',
    signature: 'inline constexpr int32_t QCNL10_UNITY = 0x00010000u',
    detail: 'Q16.16 representation of 1.0.',
  },
  {
    label: 'QCNL10_SANCTUARY',
    insertText: 'QCNL10_SANCTUARY',
    kind: 'const',
    category: 'CQNL',
    scope: 'cqnl::q16',
    signature: 'inline constexpr int32_t QCNL10_SANCTUARY',
    detail: 'Symmetric BAN3 clamp sanctuary limit (±28672).',
  },
  {
    label: 'QCNL10_BANACH_GAMMA',
    insertText: 'QCNL10_BANACH_GAMMA',
    kind: 'const',
    category: 'CQNL',
    scope: 'cqnl::q16',
    signature: 'inline constexpr int32_t QCNL10_BANACH_GAMMA',
    detail: 'Banach contraction factor (~0.95 in Q16.16).',
  },
  {
    label: 'ReplayWatermark',
    insertText: 'ReplayWatermark',
    kind: 'struct',
    category: 'CQNL',
    scope: 'cqnl::q16',
    signature: 'struct ReplayWatermark { uint32_t high_water_id; bool apply_once(uint32_t); }',
    detail: 'Exactly-once monotonic event replay guard.',
  },
  {
    label: 'ContinuumPage4096',
    insertText: 'ContinuumPage4096',
    kind: 'struct',
    category: 'CQNL',
    scope: 'cqnl::q16',
    signature: 'struct alignas(16) ContinuumPage4096',
    detail: 'Static 4096-byte continuum storage page (8 × 256 B slots).',
  },
  {
    label: 'barrier_rw',
    insertText: 'barrier_rw();',
    kind: 'func',
    category: 'CQNL',
    scope: 'cqnl::a01u',
    signature: 'inline void barrier_rw() noexcept',
    detail: 'Portable full memory barrier (Xtensa `memw` / RISC-V `fence rw, rw`).',
  },
  {
    label: 'barrier_r',
    insertText: 'barrier_r();',
    kind: 'func',
    category: 'CQNL',
    scope: 'cqnl::a01u',
    signature: 'inline void barrier_r() noexcept',
    detail: 'Portable acquire/read memory barrier.',
  },
  {
    label: 'barrier_w',
    insertText: 'barrier_w();',
    kind: 'func',
    category: 'CQNL',
    scope: 'cqnl::a01u',
    signature: 'inline void barrier_w() noexcept',
    detail: 'Portable release/write memory barrier.',
  },
  {
    label: 'read_cycle_counter',
    insertText: 'read_cycle_counter()',
    kind: 'func',
    category: 'CQNL',
    scope: 'cqnl::a01u',
    signature: 'inline uint32_t read_cycle_counter() noexcept',
    detail: 'Reads hardware cycle counter register (CCOUNT / mcycle).',
  },
  {
    label: 'selftest_exhaustive',
    insertText: 'selftest_exhaustive()',
    kind: 'func',
    category: 'CQNL',
    scope: 'cqnl::a01u',
    signature: 'inline bool selftest_exhaustive() noexcept',
    detail: 'Runs exhaustive (0|1|U) Kleene algebra self-test laws.',
  },
  {
    label: 'Quadbit',
    insertText: 'Quadbit::$0',
    kind: 'enum',
    category: 'CQNL',
    scope: 'cqnl::a01u',
    signature: 'enum class Quadbit : uint8_t { ZeroF = 0, PlusT = 1, MinusU = 2, MeshTaut = 3 }',
    detail: '2-bit quadbit lattice state.',
  },
  {
    label: 'consensus',
    insertText: 'consensus($0, b)',
    kind: 'func',
    category: 'CQNL',
    scope: 'cqnl::a01u',
    signature: 'constexpr uint8_t consensus(uint8_t a, uint8_t b) noexcept',
    detail: 'Kleene consensus operator on (0|1|U).',
  },
  {
    label: 'majority3',
    insertText: 'majority3($0, b, c)',
    kind: 'func',
    category: 'CQNL',
    scope: 'cqnl::a01u',
    signature: 'constexpr uint8_t majority3(uint8_t a, uint8_t b, uint8_t c) noexcept',
    detail: '3-input symmetric majority gate on (0|1|U).',
  },
  {
    label: 'PsmrNetcast44',
    insertText: 'PsmrNetcast44',
    kind: 'struct',
    category: 'CQNL',
    scope: 'cqnl::net',
    signature: 'struct PsmrNetcast44 (44 bytes packed)',
    detail: 'Packed 44-byte deterministic peer mesh netcast packet.',
  },
  {
    label: 'can_use_wifi',
    insertText: 'can_use_wifi()',
    kind: 'func',
    category: 'CQNL',
    scope: 'cqnl::net',
    signature: 'constexpr bool can_use_wifi() noexcept',
    detail: 'Compile-time radio guard for Wi-Fi on active ESP32* target.',
  },
  {
    label: 'can_use_ble',
    insertText: 'can_use_ble()',
    kind: 'func',
    category: 'CQNL',
    scope: 'cqnl::net',
    signature: 'constexpr bool can_use_ble() noexcept',
    detail: 'Compile-time radio guard for BLE on active ESP32* target.',
  },
  {
    label: 'can_use_thread',
    insertText: 'can_use_thread()',
    kind: 'func',
    category: 'CQNL',
    scope: 'cqnl::net',
    signature: 'constexpr bool can_use_thread() noexcept',
    detail: 'Compile-time radio guard for Thread / 802.15.4.',
  },
  {
    label: 'Coord5D',
    insertText: 'Coord5D{$0, 0, 0, 0, 0}',
    kind: 'struct',
    category: 'CQNL',
    scope: 'cqnl::q5d1d',
    signature: 'struct Coord5D { uint8_t d0, d1, d2, d3, d4; }',
    detail: '5D lattice intent coordinate.',
  },
  {
    label: 'fold5to1',
    insertText: 'fold5to1($0)',
    kind: 'func',
    category: 'CQNL',
    scope: 'cqnl::q5d1d',
    signature: 'constexpr uint8_t fold5to1(Coord5D c) noexcept',
    detail: 'Lossless Morton bijection from 5D coordinate to 1D[0..63].',
  },
  {
    label: 'get_quadbit_5d',
    insertText: 'get_quadbit_5d(cqnl::q5d1d::kWords128, $0)',
    kind: 'func',
    category: 'CQNL',
    scope: 'cqnl::q5d1d',
    signature: 'constexpr uint8_t get_quadbit_5d(const uint32_t words[4], Coord5D c) noexcept',
    detail: 'Reads a 2-bit quadbit directly by 5D coordinate.',
  },

  // ── Member completions (after `.` or `->`) ──────────────────────────────────
  {
    label: 'workspace',
    insertText: 'workspace[$0]',
    kind: 'field',
    category: 'Ebbe',
    scope: 'member',
    signature: 'uint8_t workspace[44]',
    detail: 'Isolated 44-byte private Ebbe specialist workspace.',
  },
  {
    label: 'self_state',
    insertText: 'self_state[$0]',
    kind: 'field',
    category: 'Ebbe',
    scope: 'member',
    signature: 'uint8_t self_state[16]',
    detail: '16-byte quorum state exported by specialist ([0]=status, [1]=vote).',
  },
  {
    label: 'bind',
    insertText: 'bind[$0]',
    kind: 'field',
    category: 'Ebbe',
    scope: 'member',
    signature: 'uint8_t bind[4]',
    detail: '4-byte thread bind header (mask, core_id, epoch, flags).',
  },
  {
    label: 'get',
    insertText: 'get()',
    kind: 'func',
    category: 'Qt<T>',
    scope: 'member',
    signature: 'const T& get() const noexcept',
    detail: 'Reads current value of ESP32_CQNL_QT<T>.',
  },
  {
    label: 'set',
    insertText: 'set($0, g_epoch, 0xA0C2u)',
    kind: 'func',
    category: 'Qt<T>',
    scope: 'member',
    signature: 'void set(const T& next, uint32_t epoch, uint16_t craft_opcode = 0xA0C2u) noexcept',
    detail: 'Updates Qt<T> state and pushes a Q16.16 EmitRecord into SelfEmitRing.',
  },
  {
    label: 'ring',
    insertText: 'ring()',
    kind: 'func',
    category: 'Qt<T>',
    scope: 'member',
    signature: 'const SelfEmitRing<16>& ring() const noexcept',
    detail: 'Returns the 16-slot SelfEmitRing attached to this Qt<T> cell.',
  },
  {
    label: 'step',
    insertText: 'step($0)',
    kind: 'func',
    category: 'Qt<T>',
    scope: 'member',
    signature: 'void step(int32_t drive_q16) noexcept',
    detail: 'Applies BAN3-clamped Banach contraction step on Qt6QuadbitFace.',
  },
  {
    label: 'prepend',
    insertText: 'prepend(0xA0C7u, "$0", "L0", true, true)',
    kind: 'func',
    category: 'CQNL',
    scope: 'member',
    signature: 'bool prepend(uint16_t craft_opcode, const char* tag, const char* layer, bool is_mesh, bool is_network)',
    detail: 'Prepends a new immutable cell onto StaticConsStore.',
  },
  {
    label: 'merkle_l7_to_l0',
    insertText: 'merkle_l7_to_l0()',
    kind: 'func',
    category: 'CQNL',
    scope: 'member',
    signature: 'uint32_t merkle_l7_to_l0() const noexcept',
    detail: 'Computes deterministic FNV-1a L7->L0 chain digest.',
  },
  {
    label: 'mesh_tautology_ok',
    insertText: 'mesh_tautology_ok()',
    kind: 'func',
    category: 'CQNL',
    scope: 'member',
    signature: 'bool mesh_tautology_ok() const noexcept',
    detail: 'Verifies is_mesh == is_network on head cons cell.',
  },
  {
    label: 'apply_once',
    insertText: 'apply_once($0)',
    kind: 'func',
    category: 'CQNL',
    scope: 'member',
    signature: 'bool apply_once(uint32_t event_id) noexcept',
    detail: 'Accepts event_id only if strictly greater than high_water_id.',
  },
  {
    label: 'latest',
    insertText: 'latest()',
    kind: 'func',
    category: 'Qt<T>',
    scope: 'member',
    signature: 'const EmitRecord& latest() const noexcept',
    detail: 'Returns the newest emission record from SelfEmitRing.',
  },
  {
    label: 'count',
    insertText: 'count()',
    kind: 'func',
    category: 'Qt<T>',
    scope: 'member',
    signature: 'size_t count() const noexcept',
    detail: 'Current occupied count in ring buffer.',
  },
  {
    label: 'push',
    insertText: 'push($0, 0xA0C2u, 0)',
    kind: 'func',
    category: 'Qt<T>',
    scope: 'member',
    signature: 'bool push(uint32_t epoch, uint16_t craft_opcode, int32_t value_q16) noexcept',
    detail: 'Pushes an emission record into SelfEmitRing.',
  },
  {
    label: 'cores',
    insertText: 'cores',
    kind: 'field',
    category: 'CQNL',
    scope: 'member',
    signature: 'uint8_t TargetCaps::cores',
    detail: 'Active MCU core count (1 or 2).',
  },
  {
    label: 'cons_cap',
    insertText: 'cons_cap',
    kind: 'field',
    category: 'CQNL',
    scope: 'member',
    signature: 'size_t TargetCaps::cons_cap',
    detail: 'Max static HWA cons-chain slots for active ESP32* target.',
  },
  {
    label: 'has_wifi',
    insertText: 'has_wifi',
    kind: 'field',
    category: 'CQNL',
    scope: 'member',
    signature: 'bool TargetCaps::has_wifi',
    detail: 'Whether target chip includes Wi-Fi radio.',
  },
  {
    label: 'has_ble',
    insertText: 'has_ble',
    kind: 'field',
    category: 'CQNL',
    scope: 'member',
    signature: 'bool TargetCaps::has_ble',
    detail: 'Whether target chip includes Bluetooth LE radio.',
  },
  {
    label: 'has_thread',
    insertText: 'has_thread',
    kind: 'field',
    category: 'CQNL',
    scope: 'member',
    signature: 'bool TargetCaps::has_thread',
    detail: 'Whether target chip includes 802.15.4 / Thread radio.',
  },
  {
    label: 'printf',
    insertText: 'printf("$0\\n");',
    kind: 'func',
    category: 'ESP32',
    scope: 'member',
    signature: 'size_t Serial.printf(const char* fmt, ...)',
    detail: 'Formatted output to USB/UART serial monitor.',
  },
  {
    label: 'begin',
    insertText: 'begin(${0}115200);'.replace('${0}', '$0'),
    kind: 'func',
    category: 'ESP32',
    scope: 'member',
    signature: 'void Serial.begin(unsigned long baud)',
    detail: 'Initializes UART/USB serial monitor at baud rate.',
  },

  // ── Headers (#include) ─────────────────────────────────────────────────────
  {
    label: 'esp32_cqnl_qt.hpp',
    insertText: '"esp32_cqnl_qt.hpp"',
    kind: 'header',
    category: 'Qt<T>',
    scope: 'include',
    signature: '#include "esp32_cqnl_qt.hpp"',
    detail: 'Umbrella header: target_max + a01u + hwa_cons + q16 + qt_face + transport.',
  },
  {
    label: 'epoc_planet.h',
    insertText: '"epoc_planet.h"',
    kind: 'header',
    category: 'Ebbe',
    scope: 'include',
    signature: '#include "epoc_planet.h"',
    detail: 'EPOC 44:16:4 BusFrame, Ebbe specialists, and quorum runtime.',
  },
  {
    label: 'esp32_cqnl_qt_face.hpp',
    insertText: '"esp32_cqnl_qt_face.hpp"',
    kind: 'header',
    category: 'Qt<T>',
    scope: 'include',
    signature: '#include "esp32_cqnl_qt_face.hpp"',
    detail: 'Zero-moc ESP32_CQNL_QT<T>, Qt6QuadbitFace, and SelfEmitRing.',
  },
  {
    label: 'esp32_cqnl_hwa_cons.hpp',
    insertText: '"esp32_cqnl_hwa_cons.hpp"',
    kind: 'header',
    category: 'CQNL',
    scope: 'include',
    signature: '#include "esp32_cqnl_hwa_cons.hpp"',
    detail: 'Static zero-heap HWA cons-chain & L7->L0 Merkle digest.',
  },
  {
    label: 'esp32_cqnl_q16_organelle.hpp',
    insertText: '"esp32_cqnl_q16_organelle.hpp"',
    kind: 'header',
    category: 'CQNL',
    scope: 'include',
    signature: '#include "esp32_cqnl_q16_organelle.hpp"',
    detail: 'Q16.16 arithmetic, BAN3, LYAP, ReplayWatermark, ContinuumPage4096.',
  },
  {
    label: 'esp32_cqnl_a01u_barrier.hpp',
    insertText: '"esp32_cqnl_a01u_barrier.hpp"',
    kind: 'header',
    category: 'CQNL',
    scope: 'include',
    signature: '#include "esp32_cqnl_a01u_barrier.hpp"',
    detail: '(0|1|U) Kleene logic & Xtensa/RISC-V memory barriers.',
  },
  {
    label: 'esp32_cqnl_target_max.hpp',
    insertText: '"esp32_cqnl_target_max.hpp"',
    kind: 'header',
    category: 'CQNL',
    scope: 'include',
    signature: '#include "esp32_cqnl_target_max.hpp"',
    detail: 'Compile-time ESP32* TargetCaps dispatch header.',
  },
  {
    label: 'esp32_cqnl_transport.hpp',
    insertText: '"esp32_cqnl_transport.hpp"',
    kind: 'header',
    category: 'CQNL',
    scope: 'include',
    signature: '#include "esp32_cqnl_transport.hpp"',
    detail: 'Packed 44 B PSMR netcast and radio capability guards.',
  },
  {
    label: 'esp32_cqnl_quadbit5d.hpp',
    insertText: '"esp32_cqnl_quadbit5d.hpp"',
    kind: 'header',
    category: 'CQNL',
    scope: 'include',
    signature: '#include "esp32_cqnl_quadbit5d.hpp"',
    detail: '5D->1D Morton bijection & kWords128 quadbit table.',
  },
  {
    label: 'Arduino.h',
    insertText: '<Arduino.h>',
    kind: 'header',
    category: 'ESP32',
    scope: 'include',
    signature: '#include <Arduino.h>',
    detail: 'Core Arduino ESP32 framework API.',
  },
  {
    label: 'cstdint',
    insertText: '<cstdint>',
    kind: 'header',
    category: 'C++',
    scope: 'include',
    signature: '#include <cstdint>',
    detail: 'Fixed-width integer types (uint8_t, int32_t, ...).',
  },
  {
    label: 'cstddef',
    insertText: '<cstddef>',
    kind: 'header',
    category: 'C++',
    scope: 'include',
    signature: '#include <cstddef>',
    detail: 'size_t and std::nullptr_t definitions.',
  },

  // ── ESP32 / Arduino / FreeRTOS ─────────────────────────────────────────────
  {
    label: 'Serial',
    insertText: 'Serial.$0',
    kind: 'const',
    category: 'ESP32',
    signature: 'HardwareSerial Serial',
    detail: 'Primary USB/UART debug console.',
  },
  {
    label: 'pinMode',
    insertText: 'pinMode($0, OUTPUT);',
    kind: 'func',
    category: 'ESP32',
    signature: 'void pinMode(uint8_t pin, uint8_t mode)',
    detail: 'Configures GPIO direction (INPUT, OUTPUT, INPUT_PULLUP).',
  },
  {
    label: 'digitalWrite',
    insertText: 'digitalWrite($0, HIGH);',
    kind: 'func',
    category: 'ESP32',
    signature: 'void digitalWrite(uint8_t pin, uint8_t val)',
    detail: 'Drives a GPIO output pin HIGH or LOW.',
  },
  {
    label: 'digitalRead',
    insertText: 'digitalRead($0)',
    kind: 'func',
    category: 'ESP32',
    signature: 'int digitalRead(uint8_t pin)',
    detail: 'Samples digital logic level on a GPIO pin.',
  },
  {
    label: 'analogRead',
    insertText: 'analogRead($0)',
    kind: 'func',
    category: 'ESP32',
    signature: 'uint16_t analogRead(uint8_t pin)',
    detail: 'Reads 12-bit ADC value from an analog-capable GPIO pin.',
  },
  {
    label: 'delay',
    insertText: 'delay($0);',
    kind: 'func',
    category: 'ESP32',
    signature: 'void delay(uint32_t ms)',
    detail: 'Blocks active FreeRTOS task for milliseconds.',
  },
  {
    label: 'millis',
    insertText: 'millis()',
    kind: 'func',
    category: 'ESP32',
    signature: 'unsigned long millis()',
    detail: 'Milliseconds elapsed since ESP32 boot.',
  },
  {
    label: 'xTaskCreatePinnedToCore',
    insertText: 'xTaskCreatePinnedToCore($0, "ebbe", 4096, nullptr, 1, nullptr, 1);',
    kind: 'func',
    category: 'ESP32',
    signature: 'BaseType_t xTaskCreatePinnedToCore(fn, name, stack, param, prio, handle, core_id)',
    detail: 'Pins an Ebbe/FreeRTOS task to ESP32 Core 0 or Core 1.',
  },
  {
    label: 'IRAM_ATTR',
    insertText: 'IRAM_ATTR ',
    kind: 'macro',
    category: 'ESP32',
    signature: '#define IRAM_ATTR',
    detail: 'Places ISR or hot function directly in internal IRAM.',
  },

  // ── Core C/C++17 Keywords & Snippets ───────────────────────────────────────
  {
    label: '#include',
    insertText: '#include $0',
    kind: 'macro',
    category: 'C++',
    signature: '#include "header.hpp" | <header>',
    detail: 'Includes a C/C++ header file.',
  },
  {
    label: '#pragma once',
    insertText: '#pragma once\n$0',
    kind: 'macro',
    category: 'C++',
    signature: '#pragma once',
    detail: 'Single-inclusion header guard.',
  },
  {
    label: 'static constexpr',
    insertText: 'static constexpr $0',
    kind: 'keyword',
    category: 'C++',
    signature: 'static constexpr <type> <name> = <expr>;',
    detail: 'Compile-time evaluated zero-RAM constant.',
  },
  {
    label: 'static_assert',
    insertText: 'static_assert($0, "invariant failed");',
    kind: 'keyword',
    category: 'C++',
    signature: 'static_assert(cond, msg)',
    detail: 'Compile-time structural or size contract check.',
  },
  {
    label: 'alignas(64)',
    insertText: 'alignas(64) $0',
    kind: 'keyword',
    category: 'C++',
    signature: 'struct alignas(64) Name { ... };',
    detail: 'Aligns struct to a 64-byte cache line (EPOC 44:16:4 parity).',
  },
  {
    label: 'noexcept',
    insertText: 'noexcept',
    kind: 'keyword',
    category: 'C++',
    signature: 'fn(...) noexcept',
    detail: 'Guarantees function throws no exceptions (required for freestanding).',
  },
  {
    label: 'template <typename T>',
    insertText: 'template <typename T>\n$0',
    kind: 'snippet',
    category: 'C++',
    signature: 'template <typename T>',
    detail: 'Declares a C++17 generic template.',
  },
  {
    label: 'namespace',
    insertText: 'namespace $0 {\n\n} // namespace',
    kind: 'snippet',
    category: 'C++',
    signature: 'namespace name { ... }',
    detail: 'Opens a C++ namespace block.',
  },
  {
    label: 'uint8_t',
    insertText: 'uint8_t ',
    kind: 'keyword',
    category: 'C++',
    signature: 'unsigned 8-bit integer',
    detail: 'Exact-width unsigned byte type.',
  },
  {
    label: 'uint16_t',
    insertText: 'uint16_t ',
    kind: 'keyword',
    category: 'C++',
    signature: 'unsigned 16-bit integer',
    detail: 'Exact-width 16-bit unsigned integer.',
  },
  {
    label: 'uint32_t',
    insertText: 'uint32_t ',
    kind: 'keyword',
    category: 'C++',
    signature: 'unsigned 32-bit integer',
    detail: 'Exact-width 32-bit unsigned integer.',
  },
  {
    label: 'int32_t',
    insertText: 'int32_t ',
    kind: 'keyword',
    category: 'C++',
    signature: 'signed 32-bit integer',
    detail: 'Exact-width signed integer (used for Q16.16 fixed-point).',
  },
  {
    label: 'size_t',
    insertText: 'size_t ',
    kind: 'keyword',
    category: 'C++',
    signature: 'unsigned size type',
    detail: 'Memory & array index size type.',
  },
];

/**
 * Extracts user-defined structs, classes, enums, functions, constants, macros,
 * and globals from the active C/C++ buffer so local symbols show up live in IntelliSense.
 */
export function extractLocalCppSymbols(source: string): CppCompletionItem[] {
  const seen = new Set<string>(CPP_INTELLISENSE_ITEMS.map((i) => i.label));
  const out: CppCompletionItem[] = [];

  const pushUnique = (
    name: string,
    kind: CppCompletionKind,
    signature: string,
    detail: string
  ) => {
    if (!name || name.length < 2 || seen.has(name)) return;
    seen.add(name);
    out.push({
      label: name,
      insertText: kind === 'func' ? `${name}($0)` : name,
      kind,
      category: 'Local',
      signature,
      detail,
    });
  };

  const lines = source.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.replace(/\/\/.*$/, '').trim();
    if (!line) continue;

    const defMatch = line.match(/^#define\s+([A-Za-z_][A-Za-z0-9_]*)/);
    if (defMatch) {
      pushUnique(defMatch[1], 'macro', `#define ${defMatch[1]}`, 'Local preprocessor macro');
      continue;
    }

    const typeMatch = line.match(
      /^(?:struct|class|enum(?:\s+class)?)\s+(?:alignas\([^)]*\)\s*)?([A-Za-z_][A-Za-z0-9_]*)/
    );
    if (typeMatch) {
      pushUnique(typeMatch[1], 'struct', line.slice(0, 64), 'Local type in active file');
      continue;
    }

    const usingMatch = line.match(/^using\s+([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (usingMatch) {
      pushUnique(usingMatch[1], 'struct', line.slice(0, 64), 'Local type alias');
      continue;
    }

    const constMatch = line.match(
      /^(?:static\s+|inline\s+)?constexpr\s+(?:[A-Za-z0-9_:<>]+\s+)+([A-Za-z_][A-Za-z0-9_]*)\s*=/
    );
    if (constMatch) {
      pushUnique(constMatch[1], 'const', line.slice(0, 64), 'Local constexpr constant');
      continue;
    }

    const fnMatch = line.match(
      /^(?:inline\s+|static\s+|constexpr\s+|IRAM_ATTR\s+)*(?:void|bool|int|uint\d+_t|int\d+_t|size_t|float|double|auto|const\s+char\*)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/
    );
    if (fnMatch && !['if', 'for', 'while', 'switch', 'return'].includes(fnMatch[1])) {
      pushUnique(fnMatch[1], 'func', line.slice(0, 64), 'Local function in active file');
    }
  }

  return out;
}

/**
 * Resolves context-aware IntelliSense completion candidates at `cursorIndex`.
 */
export function getCppCompletions(
  source: string,
  cursorIndex: number,
  extraSymbols: ReadonlyArray<string> = [],
  manual = false
): CppCompletionResult {
  const safeCursor = Math.max(0, Math.min(source.length, cursorIndex));
  const before = source.slice(0, safeCursor);
  const lineStart = before.lastIndexOf('\n') + 1;
  const lineBefore = before.slice(lineStart);

  // Skip completions inside single-line comments (unless manually triggered)
  const commentPos = lineBefore.indexOf('//');
  if (!manual && commentPos !== -1) {
    return { items: [], replaceStart: safeCursor, replaceEnd: safeCursor, trigger: 'auto', query: '' };
  }

  const localItems = extractLocalCppSymbols(source);
  const extraItems: CppCompletionItem[] = extraSymbols
    .filter((sym) => sym && sym.length >= 2)
    .map((sym) => ({
      label: sym,
      insertText: sym,
      kind: 'const' as const,
      category: sym.startsWith('Q') ? ('Qt<T>' as const) : ('Local' as const),
      signature: sym,
      detail: 'Active IDE symbol',
    }));

  const allPool = [...CPP_INTELLISENSE_ITEMS, ...localItems, ...extraItems];

  const dedupeRank = (items: CppCompletionItem[], query: string): CppCompletionItem[] => {
    const q = query.toLowerCase();
    const seen = new Set<string>();
    const filtered: Array<{ item: CppCompletionItem; score: number }> = [];

    for (const item of items) {
      if (seen.has(item.label)) continue;
      const lbl = item.label.toLowerCase();
      let score = 0;
      if (q.length === 0) {
        score = 50;
      } else if (lbl === q) {
        score = 120;
      } else if (lbl.startsWith(q)) {
        score = 100 - Math.min(30, lbl.length - q.length);
      } else if (item.insertText.toLowerCase().startsWith(q)) {
        score = 80;
      } else if (lbl.includes(q)) {
        score = 55;
      } else if (item.signature.toLowerCase().includes(q)) {
        score = 35;
      } else {
        continue;
      }
      // Prioritize domain APIs slightly for discoverability
      if (item.category === 'Qt<T>' || item.category === 'Ebbe') score += 6;
      else if (item.category === 'CQNL') score += 5;
      seen.add(item.label);
      filtered.push({ item, score });
    }

    return filtered
      .sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label))
      .slice(0, 14)
      .map((entry) => entry.item);
  };

  // 1. `#include "` or `#include <` header completion
  const incMatch = lineBefore.match(/^\s*#\s*include\s+["<]([^">]*)$/);
  if (incMatch) {
    const query = incMatch[1];
    const replaceStart = safeCursor - query.length - 1;
    const headers = allPool.filter((i) => i.scope === 'include');
    return {
      items: dedupeRank(headers, query),
      replaceStart,
      replaceEnd: safeCursor,
      trigger: 'include',
      query,
    };
  }

  // 2. Qualified namespace scope completion (`cqnl::epoc::`, `cqnl::qt::`, `QtQuadPlane::`)
  const scopeMatch = lineBefore.match(/([A-Za-z_][A-Za-z0-9_:]*)::([A-Za-z0-9_]*)$/);
  if (scopeMatch) {
    const fullScope = scopeMatch[1];
    const query = scopeMatch[2];
    const replaceStart = safeCursor - query.length;
    let scoped = allPool.filter((item) => {
      if (item.scope && fullScope.endsWith(item.scope)) return true;
      if (fullScope === 'cqnl' && item.kind === 'namespace' && item.label.startsWith('cqnl::')) {
        return true;
      }
      if (fullScope === 'cqnl::qt' && item.category === 'Qt<T>' && item.insertText.startsWith('cqnl::qt::')) {
        return true;
      }
      return false;
    });
    if (fullScope === 'cqnl') {
      scoped = allPool
        .filter((i) => i.kind === 'namespace' && i.label.startsWith('cqnl::'))
        .map((i) => {
          const shortNs = i.label.slice('cqnl::'.length);
          return { ...i, label: shortNs, insertText: `${shortNs}::$0` };
        });
    } else if (fullScope === 'cqnl::qt') {
      scoped = scoped.map((i) => ({
        ...i,
        insertText: i.insertText.replace(/^cqnl::qt::/, ''),
      }));
    }
    return {
      items: dedupeRank(scoped, query),
      replaceStart,
      replaceEnd: safeCursor,
      trigger: 'scope',
      query,
    };
  }

  // 3. Member completion after `.` or `->`
  const memberMatch = lineBefore.match(/(?:\.|->)([A-Za-z0-9_]*)$/);
  if (memberMatch) {
    const query = memberMatch[1];
    const replaceStart = safeCursor - query.length;
    const members = allPool.filter((i) => i.scope === 'member');
    return {
      items: dedupeRank(members, query),
      replaceStart,
      replaceEnd: safeCursor,
      trigger: 'member',
      query,
    };
  }

  // 4. Preprocessor directive `#...`
  const hashMatch = lineBefore.match(/(#[A-Za-z0-9_]*)$/);
  if (hashMatch) {
    const query = hashMatch[1];
    const replaceStart = safeCursor - query.length;
    const directives = allPool.filter((i) => i.label.startsWith('#'));
    return {
      items: dedupeRank(directives, query),
      replaceStart,
      replaceEnd: safeCursor,
      trigger: 'auto',
      query,
    };
  }

  // 5. General identifier / manual Ctrl+Space completion
  const wordMatch = lineBefore.match(/([A-Za-z_][A-Za-z0-9_<>]*)$/);
  const query = wordMatch ? wordMatch[1] : '';
  if (!manual && query.length < 2) {
    return { items: [], replaceStart: safeCursor, replaceEnd: safeCursor, trigger: 'auto', query };
  }

  const replaceStart = safeCursor - query.length;
  const general = allPool.filter((i) => i.scope !== 'include' && i.scope !== 'member');
  return {
    items: dedupeRank(general, query),
    replaceStart,
    replaceEnd: safeCursor,
    trigger: manual ? 'manual' : 'auto',
    query,
  };
}

/**
 * Applies a selected completion item to `source`, honoring `$0` caret marker.
 */
export function applyCppCompletion(
  source: string,
  replaceStart: number,
  replaceEnd: number,
  item: CppCompletionItem
): { nextSource: string; nextCursor: number } {
  const markerIdx = item.insertText.indexOf('$0');
  const cleanText =
    markerIdx === -1 ? item.insertText : item.insertText.slice(0, markerIdx) + item.insertText.slice(markerIdx + 2);
  const nextSource = source.slice(0, replaceStart) + cleanText + source.slice(replaceEnd);
  const nextCursor = replaceStart + (markerIdx === -1 ? cleanText.length : markerIdx);
  return { nextSource, nextCursor };
}

/**
 * Lightweight C/C++ structural diagnostics (delimiters, strings, block comments,
 * and freestanding heap-allocation warnings).
 */
export function analyzeCppSource(source: string): {
  diagnostics: DiagnosticItem[];
  bracketPairs: ParenPair[];
  errorCount: number;
  warningCount: number;
  isValid: boolean;
} {
  const diagnostics: DiagnosticItem[] = [];
  const bracketPairs: ParenPair[] = [];
  const stack: Array<{ ch: string; index: number; line: number; col: number }> = [];
  const openForClose: Record<string, string> = { ')': '(', '}': '{', ']': '[' };

  let line = 1;
  let col = 1;
  let i = 0;

  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    // Single-line comment
    if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') {
        i += 1;
        col += 1;
      }
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      const startLine = line;
      const startCol = col;
      i += 2;
      col += 2;
      let closed = false;
      while (i < source.length) {
        if (source[i] === '*' && source[i + 1] === '/') {
          i += 2;
          col += 2;
          closed = true;
          break;
        }
        if (source[i] === '\n') {
          line += 1;
          col = 1;
        } else {
          col += 1;
        }
        i += 1;
      }
      if (!closed) {
        diagnostics.push({
          line: startLine,
          col: startCol,
          endCol: startCol + 2,
          severity: 'error',
          phase: 'syntax',
          message: 'Unterminated block comment "/*".',
        });
      }
      continue;
    }

    // String or char literal
    if (ch === '"' || ch === "'") {
      const quote = ch;
      const startLine = line;
      const startCol = col;
      i += 1;
      col += 1;
      let closed = false;
      while (i < source.length) {
        if (source[i] === '\\' && i + 1 < source.length) {
          i += 2;
          col += 2;
          continue;
        }
        if (source[i] === quote) {
          i += 1;
          col += 1;
          closed = true;
          break;
        }
        if (source[i] === '\n') {
          break;
        }
        i += 1;
        col += 1;
      }
      if (!closed) {
        diagnostics.push({
          line: startLine,
          col: startCol,
          endCol: startCol + 1,
          severity: 'error',
          phase: 'syntax',
          message: `Unterminated ${quote === '"' ? 'string' : 'character'} literal.`,
        });
      }
      continue;
    }

    if (ch === '\n') {
      line += 1;
      col = 1;
      i += 1;
      continue;
    }

    if (ch === '(' || ch === '{' || ch === '[') {
      stack.push({ ch, index: i, line, col });
      i += 1;
      col += 1;
      continue;
    }

    if (ch === ')' || ch === '}' || ch === ']') {
      const expected = openForClose[ch];
      const top = stack[stack.length - 1];
      if (!top) {
        diagnostics.push({
          line,
          col,
          endCol: col + 1,
          severity: 'error',
          phase: 'syntax',
          message: `Unexpected closing "${ch}".`,
        });
      } else if (top.ch !== expected) {
        diagnostics.push({
          line,
          col,
          endCol: col + 1,
          severity: 'error',
          phase: 'syntax',
          message: `Mismatched "${ch}" — expected closing for "${top.ch}" opened at line ${top.line}.`,
        });
      } else {
        stack.pop();
        bracketPairs.push({
          openIndex: top.index,
          closeIndex: i,
          openLine: top.line,
          openCol: top.col,
          closeLine: line,
          closeCol: col,
        });
      }
      i += 1;
      col += 1;
      continue;
    }

    i += 1;
    col += 1;
  }

  for (const unclosed of stack) {
    diagnostics.push({
      line: unclosed.line,
      col: unclosed.col,
      endCol: unclosed.col + 1,
      severity: 'error',
      phase: 'syntax',
      message: `Unclosed "${unclosed.ch}" — add a matching closing delimiter.`,
    });
  }

  // Zero-heap lint note for freestanding CQNL/Ebbe files
  const lines = source.split(/\r?\n/);
  lines.forEach((raw, idx) => {
    const codeOnly = raw.replace(/\/\/.*$/, '').replace(/"(?:\\.|[^"\\])*"/g, '""');
    const heapMatch = codeOnly.match(/\b(malloc|calloc|realloc|new\s+[A-Za-z_])\b/);
    if (heapMatch) {
      const c = raw.indexOf(heapMatch[1]);
      diagnostics.push({
        line: idx + 1,
        col: Math.max(1, c + 1),
        endCol: Math.max(1, c + 1 + heapMatch[1].length),
        severity: 'warning',
        phase: 'lint',
        message: `Dynamic heap allocation "${heapMatch[1].trim()}" — CQNL/Ebbe prefers static/zero-heap storage.`,
      });
    }
  });

  diagnostics.sort((a, b) => a.line - b.line || a.col - b.col);
  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;

  return {
    diagnostics,
    bracketPairs,
    errorCount,
    warningCount,
    isValid: errorCount === 0,
  };
}
