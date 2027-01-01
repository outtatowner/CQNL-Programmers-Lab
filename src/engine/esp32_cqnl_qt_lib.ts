/**
 * ESP32_CQNL_QT<T> Library Generator
 *
 * Emits a complete, freestanding, zero-moc C++17 / Arduino / PlatformIO / ESP-IDF
 * library accommodating ANY ESP32* target (ESP32, S2, S3, C2, C3, C5, C6, C61, H2, P4, Auto)
 * with:
 *   - `HWA := (. HWA HWA[])` zero-heap static cons-chain + L7 -> L0 Merkle recompute
 *   - `(. target (. max ()))` compile-time trait ceilings & `CONFIG_IDF_TARGET_*` dispatch
 *   - Atomic `(0|1|U)` Kleene algebra, quadbit lattice & Xtensa `memw` / RISC-V `fence` barriers
 *   - Q16.16 oracle-frozen arithmetic, BAN3, LYAP, `high_water_id` replay watermark, 4096 B continuum
 *   - Header-only zero-moc `ESP32_CQNL_QT<T>`, `Qt6QuadbitFace<Plane>`, `SelfEmitRing`
 *   - Radio-guarded transport (ESP-NOW, Wi-Fi, BLE, Thread/802.15.4, Ethernet, 44B PSMR, 188B cell)
 */

import {
  computeTargetMaxCapability,
  getEsp32Chip,
  getEsp32Profile,
  type Esp32BoardConfig,
} from './esp32s3';
import type { FlashProjectFile } from './esp32_ide';
import { CQNL_PRIMITIVE_T, qtClassToT } from './qt_t_typemap';
import {
  EIGHT_CRAFT_CHROMOSOME,
  QCNL10_BANACH_GAMMA,
  QCNL10_LYAP_DE,
  QCNL10_MAGIC,
  QCNL10_OPCODES,
  QCNL10_SANCTUARY,
  QCNL10_UNITY,
  QCNL10_VERSION_CODE,
  recomputeUpwardChainL7ToL0,
  walkHwaConsChain,
  type HwaConsStore,
} from './hwa_cons';
import type { QtCanvasWidget } from './qt_wysiwyg';

function hex32u(n: number): string {
  return '0x' + (n >>> 0).toString(16).toUpperCase().padStart(8, '0') + 'u';
}

function hex16u(n: number): string {
  return '0x' + (n & 0xffff).toString(16).toUpperCase().padStart(4, '0') + 'u';
}

function safeCppIdent(raw: string): string {
  const cleaned = raw.replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned.length > 0 ? cleaned : 'App';
}

function escapeCString(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

export function buildEsp32CqnlQtLibraryFiles(
  config: Esp32BoardConfig,
  hwaStore: HwaConsStore,
  appName = 'CQNL Node',
  widgets: ReadonlyArray<QtCanvasWidget> = []
): FlashProjectFile[] {
  const chip = getEsp32Chip(config.chip);
  const meta = getEsp32Profile(config.profile);
  const maxCap = computeTargetMaxCapability(config);
  const chain = walkHwaConsChain(hwaStore);
  const merkle = recomputeUpwardChainL7ToL0(hwaStore);
  const ident = safeCppIdent(appName);

  const libraryJson = JSON.stringify(
    {
      name: 'ESP32_CQNL_QT',
      version: '1.0.0',
      description:
        'Freestanding zero-moc HWA := (. HWA HWA[]) & CQNL 1.0 Qt<T> library accommodating any ESP32* target (. target (. max ())).',
      keywords: ['esp32', 'esp32s3', 'esp32c6', 'esp32p4', 'cqnl', 'hwa', 'qt', 'q16', 'zero-moc'],
      frameworks: ['arduino', 'espidf'],
      platforms: ['espressif32'],
      headers: 'esp32_cqnl_qt.hpp',
      build: {
        includeDir: 'include',
        flags: [
          '-std=gnu++17',
          '-DCQNL_QT_FREESTANDING_FORCED=1',
          `-DCQNL_TARGET_MAX_CONS=${maxCap.consCap}`,
        ],
      },
    },
    null,
    2
  );

  const libraryProperties = [
    'name=ESP32_CQNL_QT',
    'version=1.0.0',
    'author=CQNL Studio',
    'maintainer=CQNL Studio',
    'sentence=Freestanding HWA := (. HWA HWA[]) and zero-moc Qt<T> library for any ESP32* MCU.',
    'paragraph=Provides compile-time ESP32* capability ceilings (. target (. max ())), atomic (0|1|U) Kleene logic, Xtensa/RISC-V barriers, static zero-heap HWA cons-chains, Q16.16 oracle math, Qt6QuadbitFace, and 44B PSMR / 188B simplex mesh framing.',
    'category=Data Processing',
    'url=https://local.cqnl/esp32_cqnl_qt',
    'architectures=esp32',
    'includes=esp32_cqnl_qt.hpp',
  ].join('\n');

  const cmakeLists = `cmake_minimum_required(VERSION 3.16)
idf_component_register(
  INCLUDE_DIRS "include"
)
target_compile_features(\${COMPONENT_LIB} INTERFACE cxx_std_17)
target_compile_definitions(\${COMPONENT_LIB} INTERFACE
  CQNL_QT_FREESTANDING_FORCED=1
  CQNL_TARGET_MAX_CONS=${maxCap.consCap}
  CQNL_TARGET_MAX_ORGS=${maxCap.organelleSlots}
  CQNL_TARGET_MAX_PAGES=${maxCap.continuumPages}
)
`;

  const isP4 = chip.id === 'esp32_p4';
  const umbrellaHeader = `// ESP32_CQNL_QT<T> — Umbrella Header (Zero-moc, Freestanding, ESP32* Auto-Dispatch)
// Formula: HWA := (. HWA HWA[]) | target := ESP32* | max := ${maxCap.formula}
// Selected IDE profile: ${chip.label} (${maxCap.idfTargetMacro}, ${maxCap.barrierIsa})
#pragma once

#define ESP32_CQNL_QT_VERSION "1.0.0"
#define CQNL_QT_FREESTANDING_FORCED 1
#define CQNL_TARGET_ESP32_P4 ${isP4 ? 1 : 0}
#define CQNL_FULL_QT_T ${isP4 ? 1 : 0}
#define CQNL_P4_PPA_2D_DMA ${chip.hasPpa2dDma ? 1 : 0}
#define CQNL_EPOC_MAX_SLOTS ${isP4 ? 8 : 4}

#include "esp32_cqnl_target_max.hpp"
#include "esp32_cqnl_a01u_barrier.hpp"
#include "esp32_cqnl_hwa_cons.hpp"
#include "esp32_cqnl_q16_organelle.hpp"
#include "esp32_cqnl_qt_face.hpp"
#include "esp32_cqnl_transport.hpp"

namespace cqnl::qt {
using ActiveTargetCaps = TargetMaxCaps;
inline constexpr bool kFullQtUnlocked = (CQNL_FULL_QT_T != 0);
inline constexpr bool kPpa2dDmaAvailable = (CQNL_P4_PPA_2D_DMA != 0);
} // namespace cqnl::qt
`;

  const targetMaxHeader = `// (. target (. max ())) — Compile-Time Hardware Ceiling Traits for Any ESP32*
#pragma once
#include <cstdint>
#include <cstddef>

namespace cqnl::target {

enum class BarrierIsa : uint8_t {
  XtensaMemw = 0,
  RiscvFence = 1,
  GenericAtomic = 2,
};

struct TargetCaps {
  const char* id;
  const char* arch;
  BarrierIsa barrier;
  uint8_t cores;
  uint16_t max_mhz;
  uint32_t sram_bytes;
  uint8_t psram_max_mb;
  uint8_t flash_max_mb;
  uint8_t simd_lanes;
  uint8_t max_gpio;
  uint8_t adc_channels;
  uint8_t pwm_channels;
  uint8_t max_spi_mhz;
  bool has_wifi;
  bool has_dual_band_wifi;
  bool has_ble;
  bool has_thread;
  bool has_ethernet;
  bool has_usb_otg;
  bool has_lp_core;
  bool has_mipi_dsi;
  size_t cons_cap;
  size_t organelle_slots;
  size_t continuum_pages;
  size_t holodb_pages;
};

#if defined(CONFIG_IDF_TARGET_ESP32P4)
inline constexpr TargetCaps kActive = {
  "esp32_p4", "RISC-V Dual HP", BarrierIsa::RiscvFence,
  2, 400, 768u * 1024u, 32, 32, 8, 54, 14, 8, 80,
  false, false, false, false, true, true, true, true,
  128, 64, 24, 256
};
#elif defined(CONFIG_IDF_TARGET_ESP32S3)
inline constexpr TargetCaps kActive = {
  "esp32_s3", "Xtensa LX7", BarrierIsa::XtensaMemw,
  2, 240, 512u * 1024u, 16, 32, 8, 48, 20, 8, 80,
  true, false, true, false, false, true, true, false,
  128, 64, 16, 256
};
#elif defined(CONFIG_IDF_TARGET_ESP32S2)
inline constexpr TargetCaps kActive = {
  "esp32_s2", "Xtensa LX7", BarrierIsa::XtensaMemw,
  1, 240, 320u * 1024u, 8, 16, 1, 46, 20, 8, 80,
  true, false, false, false, false, true, true, false,
  64, 64, 9, 256
};
#elif defined(CONFIG_IDF_TARGET_ESP32C5)
inline constexpr TargetCaps kActive = {
  "esp32_c5", "RISC-V RV32IMAC", BarrierIsa::RiscvFence,
  1, 240, 384u * 1024u, 8, 16, 1, 28, 6, 6, 80,
  true, true, true, true, false, false, true, false,
  96, 64, 11, 256
};
#elif defined(CONFIG_IDF_TARGET_ESP32C61)
inline constexpr TargetCaps kActive = {
  "esp32_c61", "RISC-V RV32IMAC", BarrierIsa::RiscvFence,
  1, 160, 320u * 1024u, 8, 16, 1, 28, 4, 6, 80,
  true, false, true, false, false, false, false, false,
  64, 64, 9, 256
};
#elif defined(CONFIG_IDF_TARGET_ESP32C6)
inline constexpr TargetCaps kActive = {
  "esp32_c6", "RISC-V RV32IMAC", BarrierIsa::RiscvFence,
  1, 160, 512u * 1024u, 0, 16, 1, 30, 7, 6, 80,
  true, false, true, true, false, false, true, false,
  128, 32, 15, 128
};
#elif defined(CONFIG_IDF_TARGET_ESP32H2)
inline constexpr TargetCaps kActive = {
  "esp32_h2", "RISC-V RV32IMAC", BarrierIsa::RiscvFence,
  1, 96, 320u * 1024u, 0, 4, 1, 27, 5, 6, 40,
  false, false, true, true, false, false, false, false,
  64, 16, 9, 32
};
#elif defined(CONFIG_IDF_TARGET_ESP32C3)
inline constexpr TargetCaps kActive = {
  "esp32_c3", "RISC-V RV32IMC", BarrierIsa::RiscvFence,
  1, 160, 400u * 1024u, 0, 16, 1, 21, 6, 6, 80,
  true, false, true, false, false, false, false, false,
  96, 16, 12, 128
};
#elif defined(CONFIG_IDF_TARGET_ESP32C2)
inline constexpr TargetCaps kActive = {
  "esp32_c2", "RISC-V RV32IMC", BarrierIsa::RiscvFence,
  1, 120, 272u * 1024u, 0, 4, 1, 20, 5, 6, 40,
  true, false, true, false, false, false, false, false,
  64, 16, 8, 32
};
#elif defined(CONFIG_IDF_TARGET_ESP32)
inline constexpr TargetCaps kActive = {
  "esp32", "Xtensa LX6", BarrierIsa::XtensaMemw,
  2, 240, 520u * 1024u, 8, 16, 1, 39, 18, 16, 40,
  true, false, true, false, true, false, false, false,
  128, 64, 15, 256
};
#else
// Host / ESP32* Auto fallback (mirrors active IDE configuration)
inline constexpr TargetCaps kActive = {
  "${chip.id}", "${chip.arch}", BarrierIsa::${
    chip.barrierIsa === 'xtensa_memw'
      ? 'XtensaMemw'
      : chip.barrierIsa === 'riscv_fence'
        ? 'RiscvFence'
        : 'GenericAtomic'
  },
  ${maxCap.cores}, ${maxCap.maxMhz}, ${maxCap.sramBytes}u, ${maxCap.psramMaxMb}, ${maxCap.flashMaxMb}, ${maxCap.vectorLanes},
  ${chip.maxGpio}, ${chip.adcChannels}, ${chip.pwmChannels}, ${maxCap.maxSpiMhz},
  ${chip.hasWifi}, ${chip.hasDualBandWifi}, ${chip.hasBle}, ${chip.hasThread}, ${chip.hasEthernet},
  ${chip.hasUsbOtg}, ${chip.hasLpCore}, ${chip.hasMipiDsi},
  ${maxCap.consCap}, ${maxCap.organelleSlots}, ${maxCap.continuumPages}, ${maxCap.holodbPages}
};
#endif

} // namespace cqnl::target

namespace cqnl::qt {
using TargetMaxCaps = cqnl::target::TargetCaps;
inline constexpr const cqnl::target::TargetCaps& kTargetMax = cqnl::target::kActive;
} // namespace cqnl::qt
`;

  const barrierHeader = `// Atomic (0|1|U) Kleene 3-Valued Algebra & Xtensa/RISC-V Hardware Barriers
#pragma once
#include <cstdint>

namespace cqnl::a01u {

inline constexpr uint8_t kZero = 0b00u;
inline constexpr uint8_t kOne  = 0b01u;
inline constexpr uint8_t kUnk  = 0b10u;
inline constexpr uint8_t kIll  = 0b11u;

inline constexpr uint8_t norm(uint8_t d) noexcept {
  uint8_t v = d & 0x03u;
  return (v == kIll) ? kUnk : v;
}

inline constexpr uint8_t lnot(uint8_t a) noexcept {
  uint8_t x = norm(a);
  return (x == kZero) ? kOne : (x == kOne ? kZero : kUnk);
}

inline constexpr uint8_t land(uint8_t a, uint8_t b) noexcept {
  uint8_t x = norm(a), y = norm(b);
  if (x == kZero || y == kZero) return kZero;
  return (x == kOne && y == kOne) ? kOne : kUnk;
}

inline constexpr uint8_t lor(uint8_t a, uint8_t b) noexcept {
  uint8_t x = norm(a), y = norm(b);
  if (x == kOne || y == kOne) return kOne;
  return (x == kZero && y == kZero) ? kZero : kUnk;
}

inline constexpr uint8_t consensus(uint8_t a, uint8_t b) noexcept {
  uint8_t x = norm(a), y = norm(b);
  return (x == y) ? x : kUnk;
}

inline constexpr uint8_t majority3(uint8_t a, uint8_t b, uint8_t c) noexcept {
  uint8_t x = norm(a), y = norm(b), z = norm(c);
  if (x == y || x == z) return x;
  if (y == z) return y;
  return kUnk;
}

inline constexpr uint8_t mux(uint8_t sel, uint8_t w0, uint8_t w1) noexcept {
  uint8_t s = norm(sel);
  if (s == kZero) return norm(w0);
  if (s == kOne) return norm(w1);
  return consensus(w0, w1);
}

// 16-lane quadbit lattice (2 bits/lane)
enum class Quadbit : uint8_t {
  ZeroF = 0,
  PlusT = 1,
  MinusU = 2,
  MeshTaut = 3,
};

inline constexpr Quadbit quadbit_invert(Quadbit q) noexcept {
  return static_cast<Quadbit>((static_cast<uint8_t>(q) & 0x03u) ^ 0x03u);
}

inline constexpr uint32_t quadbit_word_invert(uint32_t w) noexcept {
  return ~w;
}

// Architecture-specific hardware memory barriers
inline void barrier_rw() noexcept {
#if defined(__xtensa__)
  __asm__ volatile("memw" ::: "memory");
#elif defined(__riscv)
  __asm__ volatile("fence rw, rw" ::: "memory");
#else
  __atomic_thread_fence(__ATOMIC_SEQ_CST);
#endif
}

inline void barrier_r() noexcept {
#if defined(__xtensa__)
  __asm__ volatile("memw" ::: "memory");
#elif defined(__riscv)
  __asm__ volatile("fence r, r" ::: "memory");
#else
  __atomic_thread_fence(__ATOMIC_ACQUIRE);
#endif
}

inline void barrier_w() noexcept {
#if defined(__xtensa__)
  __asm__ volatile("memw" ::: "memory");
#elif defined(__riscv)
  __asm__ volatile("fence w, w" ::: "memory");
#else
  __atomic_thread_fence(__ATOMIC_RELEASE);
#endif
}

inline void barrier_i() noexcept {
#if defined(__xtensa__)
  __asm__ volatile("isync" ::: "memory");
#elif defined(__riscv)
  __asm__ volatile("fence.i" ::: "memory");
#else
  __atomic_thread_fence(__ATOMIC_SEQ_CST);
#endif
}

inline uint32_t read_cycle_counter() noexcept {
#if defined(__xtensa__)
  uint32_t c = 0;
  __asm__ volatile("rsr.ccount %0" : "=a"(c));
  return c;
#elif defined(__riscv)
  uint32_t c = 0;
  __asm__ volatile("rdcycle %0" : "=r"(c));
  return c;
#else
  return 0u;
#endif
}

inline bool selftest_exhaustive() noexcept {
  constexpr uint8_t kVals[3] = {kZero, kOne, kUnk};
  if (norm(kIll) != kUnk) return false;
  for (uint8_t a : kVals) {
    if (lnot(lnot(a)) != a) return false;
    if (land(a, a) != a || lor(a, a) != a || consensus(a, a) != a) return false;
    for (uint8_t b : kVals) {
      if (lnot(land(a, b)) != lor(lnot(a), lnot(b))) return false;
      if (lnot(lor(a, b)) != land(lnot(a), lnot(b))) return false;
      if (mux(kZero, a, b) != a || mux(kOne, a, b) != b) return false;
    }
  }
  return true;
}

} // namespace cqnl::a01u
`;

  const craftTableRows = EIGHT_CRAFT_CHROMOSOME.map(
    (g) => `  { ${hex16u(g.opcode)}, "${g.id}", "${g.layer}" },`
  ).join('\n');

  const seedLines = chain
    .slice()
    .reverse()
    .slice(0, 16)
    .map(
      (c) =>
        `  store.prepend(${hex16u(c.craftOpcode)}, "${escapeCString(c.tag)}", "${escapeCString(c.layer)}", ${c.isMesh ? 'true' : 'false'}, ${c.isNetwork ? 'true' : 'false'});`
    )
    .join('\n');

  const hwaConsHeader = `// HWA := (. HWA HWA[]) — Zero-Heap Recursive Cons-Chain & L7->L0 Merkle Seal
#pragma once
#include <cstdint>
#include <cstddef>
#include "esp32_cqnl_target_max.hpp"
#include "esp32_cqnl_a01u_barrier.hpp"

namespace cqnl::hwa {

struct CraftGene {
  uint16_t opcode;
  const char* name;
  const char* layer;
};

inline constexpr CraftGene kEightCraft[8] = {
${craftTableRows}
};

inline constexpr bool tautology_holds(bool is_mesh, bool is_network) noexcept {
  return is_mesh == is_network;
}

inline constexpr bool no_masters_no_slaves_ok(
    uint16_t master_count, uint16_t slave_count, bool is_mesh, bool is_network) noexcept {
  return master_count == 0u && slave_count == 0u && is_mesh && is_network && tautology_holds(is_mesh, is_network);
}

inline constexpr uint32_t fnv1a32(const char* s, uint32_t seed = 0x811C9DC5u) noexcept {
  uint32_t h = seed;
  if (!s) return h;
  while (*s) {
    h ^= static_cast<uint8_t>(*s++);
    h *= 0x01000193u;
  }
  return h;
}

struct ConsCell {
  uint16_t craft_opcode;
  const char* tag;
  const char* layer;
  int32_t tail_idx; // -1 terminates the cons-chain
  uint32_t seal32;
  uint8_t quadbit;
  bool is_mesh;
  bool is_network;
};

template <size_t Cap = cqnl::target::kActive.cons_cap>
class StaticConsStore {
 public:
  static constexpr size_t kCap = Cap;

  constexpr StaticConsStore() = default;

  bool prepend(uint16_t craft_opcode, const char* tag, const char* layer,
               bool is_mesh = true, bool is_network = true) noexcept {
    if (count_ >= Cap) return false;
    const int32_t prev = head_idx_;
    const uint32_t prev_seal = (prev >= 0) ? cells_[prev].seal32 : 0x811C9DC5u;
    const uint8_t q = static_cast<uint8_t>((is_mesh ? 1u : 0u) | (is_network ? 2u : 0u));
    uint32_t seal = fnv1a32(tag, prev_seal);
    seal = fnv1a32(layer, seal ^ craft_opcode ^ (static_cast<uint32_t>(q) << 24));
    cells_[count_] = ConsCell{craft_opcode, tag, layer, prev, seal, q, is_mesh, is_network};
    head_idx_ = static_cast<int32_t>(count_);
    ++count_;
    return true;
  }

  int32_t head() const noexcept { return head_idx_; }
  size_t size() const noexcept { return count_; }
  const ConsCell& at(size_t idx) const noexcept { return cells_[idx]; }

  uint32_t merkle_l7_to_l0() const noexcept {
    uint32_t h = 0x811C9DC5u;
    int32_t cur = head_idx_;
    size_t guard = 0;
    while (cur >= 0 && static_cast<size_t>(cur) < count_ && guard++ < Cap) {
      h ^= cells_[cur].seal32;
      h *= 0x01000193u;
      cur = cells_[cur].tail_idx;
    }
    return h;
  }

  bool mesh_tautology_ok() const noexcept {
    if (head_idx_ < 0) return true;
    const ConsCell& c = cells_[head_idx_];
    return tautology_holds(c.is_mesh, c.is_network);
  }

 private:
  ConsCell cells_[Cap]{};
  int32_t head_idx_ = -1;
  size_t count_ = 0;
};

// IDE snapshot Merkle64 root: ${merkle.rootMerkle64}
template <size_t Cap = cqnl::target::kActive.cons_cap>
inline void seed_ide_hwa_chain(StaticConsStore<Cap>& store) noexcept {
${seedLines || '  store.prepend(0xA0C7u, "HWA||UI_SDK_BEHAVIOR", "L0", true, true);'}
}

} // namespace cqnl::hwa
`;

  const q16OrganelleHeader = `// Normative QCNL 1.0 Q16.16 Oracle, BAN3, LYAP, Replay Watermark & 4096 B Continuum Page
#pragma once
#include <cstdint>
#include <cstddef>

namespace cqnl::q16 {

inline constexpr uint32_t QCNL10_MAGIC        = ${hex32u(QCNL10_MAGIC)}; // "QNL1" LE
inline constexpr uint16_t QCNL10_VERSION_CODE = ${hex16u(QCNL10_VERSION_CODE)};
inline constexpr int32_t  QCNL10_UNITY        = ${hex32u(QCNL10_UNITY)};
inline constexpr int32_t  QCNL10_SANCTUARY    = ${hex32u(QCNL10_SANCTUARY)}; // BAN3 ±28672
inline constexpr int32_t  QCNL10_BANACH_GAMMA = ${hex32u(QCNL10_BANACH_GAMMA)}; // ~0.95
inline constexpr int32_t  QCNL10_LYAP_DE      = ${hex32u(QCNL10_LYAP_DE)};

// Frozen wire-byte bijection (STAS..BAN3)
enum class Opcode : uint8_t {
  STAS = ${QCNL10_OPCODES.STAS},
  SADD = ${QCNL10_OPCODES.SADD},
  SSUB = ${QCNL10_OPCODES.SSUB},
  SMUL = ${QCNL10_OPCODES.SMUL},
  LYAP = ${QCNL10_OPCODES.LYAP},
  BOND = ${QCNL10_OPCODES.BOND},
  THAL = ${QCNL10_OPCODES.THAL},
  HALT = ${QCNL10_OPCODES.HALT},
  BAN3 = ${QCNL10_OPCODES.BAN3},
};

inline constexpr int32_t ban3(int32_t v) noexcept {
  if (v >  QCNL10_SANCTUARY) return  QCNL10_SANCTUARY;
  if (v < -QCNL10_SANCTUARY) return -QCNL10_SANCTUARY;
  return v;
}

inline constexpr int32_t mul_asr(int32_t a, int32_t b) noexcept {
  return static_cast<int32_t>((static_cast<int64_t>(a) * static_cast<int64_t>(b)) >> 16);
}

inline constexpr bool lyap_monotone_ok(int32_t e_prev, int32_t e_next) noexcept {
  return e_next <= e_prev;
}

struct ReplayWatermark {
  uint32_t high_water_id = 0u;
  bool apply_once(uint32_t event_id) noexcept {
    if (event_id > high_water_id) {
      high_water_id = event_id;
      return true;
    }
    return false;
  }
};

// 4096 B Continuum page (8 x 256 B slots + metadata header)
struct alignas(16) ContinuumSlot256 {
  uint8_t bytes[256];
};

struct alignas(16) ContinuumPage4096 {
  uint32_t magic = QCNL10_MAGIC;
  uint32_t epoch = 0u;
  uint32_t active_mask = 0u;
  uint32_t reserved[509]{}; // pads total header to 2048 B
  ContinuumSlot256 slots_data[8]{}; // 8 x 256 B = 2048 B (total = 4096 B)
};

static_assert(sizeof(ContinuumPage4096) == 4096, "ContinuumPage4096 must be exactly 4096 bytes");

} // namespace cqnl::q16
`;

  const primitiveEnumEntries = CQNL_PRIMITIVE_T.map((t, i) => `  ${t.toUpperCase()} = ${i},`).join('\n');
  const widgetTable = widgets.map((w) => {
    const prim = qtClassToT(w.qtClass).toUpperCase();
    return `  { "${escapeCString(w.id)}", "${escapeCString(w.qtClass)}", "${escapeCString(w.label)}", CqnlPrimitiveTag::${prim}, ${Math.round(w.x)}, ${Math.round(w.y)}, ${Math.round(w.w)}, ${Math.round(w.h)} },`;
  }).join('\n');

  const qtFaceHeader = `// Zero-moc ESP32_CQNL_QT<T> — Freestanding Qt6QuadbitFace & 16-Slot SelfEmitRing
// No meta-object macro, no moc codegen, no heap allocation.
#pragma once
#include <cstdint>
#include <cstddef>
#include "esp32_cqnl_hwa_cons.hpp"
#include "esp32_cqnl_q16_organelle.hpp"

namespace cqnl::qt {

enum class QtQuadPlane : uint8_t {
  CQNL = 0,
  EBBE = 1,
  OS4D = 2,
  EPOC = 3,
};

struct EmitRecord {
  uint32_t epoch;
  uint16_t craft_opcode;
  int32_t value_q16;
  const char* carrier; // "*EARTH", wan_cost = 0
};

template <size_t Depth = 16>
class SelfEmitRing {
 public:
  bool push(uint32_t epoch, uint16_t craft_opcode, int32_t value_q16) noexcept {
    ring_[head_ % Depth] = EmitRecord{epoch, craft_opcode, value_q16, "*EARTH"};
    ++head_;
    return true;
  }

  size_t count() const noexcept { return (head_ < Depth) ? head_ : Depth; }
  const EmitRecord& latest() const noexcept {
    return ring_[(head_ == 0u ? 0u : head_ - 1u) % Depth];
  }

 private:
  EmitRecord ring_[Depth]{};
  size_t head_ = 0u;
};

enum class CqnlPrimitiveTag : uint8_t {
${primitiveEnumEntries}
};

struct WidgetRect {
  const char* id;
  const char* qt_class;
  const char* label;
  CqnlPrimitiveTag primitive_t;
  int16_t x, y, w, h;
};

inline constexpr WidgetRect kIdeWidgets[] = {
${widgetTable || '  { "root", "QWidget", "Root Surface", CqnlPrimitiveTag::NIL, 0, 0, 240, 240 },'}
};

inline constexpr size_t kIdeWidgetCount = sizeof(kIdeWidgets) / sizeof(kIdeWidgets[0]);

using WidgetDispatchCb = void (*)(const WidgetRect&, uint8_t event_code, int32_t value_q16, void* ctx);

inline bool dispatch_ide_widget_event(
    size_t widget_index,
    uint8_t event_code,
    int32_t value_q16,
    WidgetDispatchCb cb,
    void* ctx = nullptr) noexcept {
  if (!cb || widget_index >= kIdeWidgetCount) return false;
  cb(kIdeWidgets[widget_index], event_code, cqnl::q16::ban3(value_q16), ctx);
  return true;
}

template <typename T, QtQuadPlane Plane = QtQuadPlane::CQNL>
class ESP32_CQNL_QT {
 public:
  using value_type = T;
  static constexpr QtQuadPlane kPlane = Plane;

  constexpr explicit ESP32_CQNL_QT(const T& initial = T{}) noexcept : state_(initial) {}

  const T& get() const noexcept { return state_; }
  void set(const T& next, uint32_t epoch, uint16_t craft_opcode = 0xA0C2u) noexcept {
    state_ = next;
    epoch_ = epoch;
    emit_.push(epoch, craft_opcode, cqnl::q16::ban3(static_cast<int32_t>(next)));
  }

  uint32_t epoch() const noexcept { return epoch_; }
  const SelfEmitRing<16>& ring() const noexcept { return emit_; }

 private:
  T state_{};
  uint32_t epoch_ = 0u;
  SelfEmitRing<16> emit_{};
};

template <typename T>
using NormativeQt = ESP32_CQNL_QT<T, QtQuadPlane::CQNL>;

template <QtQuadPlane Plane = QtQuadPlane::CQNL>
struct Qt6QuadbitFace {
  static constexpr QtQuadPlane kPlane = Plane;
  cqnl::a01u::Quadbit state = cqnl::a01u::Quadbit::MeshTaut;
  int32_t psi_q16 = 0;

  void step(int32_t drive_q16) noexcept {
    psi_q16 = cqnl::q16::ban3(cqnl::q16::mul_asr(drive_q16, cqnl::q16::QCNL10_BANACH_GAMMA));
    if (psi_q16 == 0) state = cqnl::a01u::Quadbit::ZeroF;
  }
};

} // namespace cqnl::qt
`;

  const transportHeader = `// Radio-Guarded ESP32* Transport: 44 B PSMR Netcast & 188 B / 1316 B Simplex Cell
#pragma once
#include <cstdint>
#include <cstddef>
#include "esp32_cqnl_target_max.hpp"

namespace cqnl::net {

inline constexpr uint32_t PSMR_MAGIC = 0x50534D52u; // "PSMR"
inline constexpr uint8_t  CELL_SYNC  = 0x47u;
inline constexpr uint16_t ETH_SHIM   = 0x4D4Fu;
inline constexpr size_t   CELL_BYTES = 188u;
inline constexpr size_t   SUPERFRAME_BYTES = 1316u; // 7 * 188 B

#pragma pack(push, 1)
struct PsmrNetcast44 {
  uint32_t magic = PSMR_MAGIC;
  uint16_t version = 0x0100u;
  uint16_t flags = 0u;
  uint32_t seq = 0u;
  uint32_t epoch = 0u;
  uint32_t origin_hash = 0u;
  uint32_t merkle_root = 0u;
  int32_t  psi_q16 = 0;
  uint32_t wan_cost = 0u; // *EARTH => 0
  uint8_t  payload[12]{};
};
#pragma pack(pop)

static_assert(sizeof(PsmrNetcast44) == 44, "PsmrNetcast44 must be exactly 44 bytes");

inline constexpr bool can_use_wifi() noexcept   { return cqnl::target::kActive.has_wifi; }
inline constexpr bool can_use_ble() noexcept    { return cqnl::target::kActive.has_ble; }
inline constexpr bool can_use_thread() noexcept { return cqnl::target::kActive.has_thread; }
inline constexpr bool can_use_eth() noexcept    { return cqnl::target::kActive.has_ethernet; }

} // namespace cqnl::net
`;

  const exampleIno = `// ESP32_CQNL_QT<T> Universal Example — Works on ANY ESP32* Target
// App: ${appName} | Active IDE Profile: ${chip.label} (${meta.driver})
#include <Arduino.h>
#include <esp32_cqnl_qt.hpp>

static cqnl::hwa::StaticConsStore<> g_hwa;
static cqnl::qt::ESP32_CQNL_QT<int32_t> g_psi(cqnl::q16::QCNL10_UNITY);
static cqnl::qt::Qt6QuadbitFace<cqnl::qt::QtQuadPlane::CQNL> g_face;
static cqnl::q16::ReplayWatermark g_wm;
static uint32_t g_epoch = 0u;

void setup() {
  Serial.begin(${maxCap.serialBaud});
  delay(200);
  cqnl::hwa::seed_ide_hwa_chain(g_hwa);
  bool a01u_ok = cqnl::a01u::selftest_exhaustive();
  Serial.printf("ESP32_CQNL_QT v%s target=%s barrier=%d cons_cap=%u a01u=%s taut=%s\\n",
                ESP32_CQNL_QT_VERSION,
                cqnl::target::kActive.id,
                static_cast<int>(cqnl::target::kActive.barrier),
                static_cast<unsigned>(cqnl::target::kActive.cons_cap),
                a01u_ok ? "PASS" : "FAIL",
                g_hwa.mesh_tautology_ok() ? "OK" : "DRIFT");
  Serial.printf("HWA Merkle32=0x%08X\\n", g_hwa.merkle_l7_to_l0());
}

void loop() {
  ++g_epoch;
  if (g_wm.apply_once(g_epoch)) {
    g_face.step(g_psi.get());
    g_psi.set(g_face.psi_q16, g_epoch, 0xA0C5u);
    cqnl::a01u::barrier_rw();
    Serial.printf("epoch=%u psi=0x%08X cycles=%u\\n",
                  g_epoch,
                  static_cast<unsigned>(g_psi.get()),
                  cqnl::a01u::read_cycle_counter());
  }
  delay(500);
}
`;

  const hostTestCpp = `// Host C++17 Smoke Test for ESP32_CQNL_QT<T> (${ident})
#include <cassert>
#include <cstdio>
#include "../include/esp32_cqnl_qt.hpp"

int main() {
  assert(cqnl::a01u::selftest_exhaustive());
  assert(cqnl::hwa::tautology_holds(true, true));
  assert(cqnl::hwa::no_masters_no_slaves_ok(0, 0, true, true));

  cqnl::hwa::StaticConsStore<16> store;
  cqnl::hwa::seed_ide_hwa_chain(store);
  assert(store.size() > 0);
  assert(store.mesh_tautology_ok());

  cqnl::q16::ReplayWatermark wm;
  assert(wm.apply_once(1u));
  assert(!wm.apply_once(1u));

  cqnl::qt::ESP32_CQNL_QT<int32_t> q(cqnl::q16::QCNL10_UNITY);
  int32_t step1 = cqnl::q16::mul_asr(q.get(), 0x00008000);
  assert(step1 == 0x00008000);
  q.set(step1, 1u);
  assert(q.ring().count() == 1u);

  std::printf("PASS ESP32_CQNL_QT host test (target=%s, merkle=0x%08X)\\n",
              cqnl::target::kActive.id, store.merkle_l7_to_l0());
  return 0;
}
`;

  const readme = `# ESP32_CQNL_QT<T> Library — ${appName}

Freestanding, zero-moc C++17 library accommodating **any ESP32*** target:
- \`HWA := (. HWA HWA[])\` static zero-heap cons-chain with L7→L0 Merkle seal
- \`target := ESP32*\` (\`ESP32\`, \`S2\`, \`S3\`, \`C2\`, \`C3\`, \`C5\`, \`C6\`, \`C61\`, \`H2\`, \`P4\`, \`Auto\`)
- \`(. target (. max ()))\` compile-time hardware ceilings (\`${maxCap.formula}\`)
- Atomic \`(0|1|U)\` Kleene algebra, quadbit lattice, Xtensa \`memw\` / RISC-V \`fence\` barriers
- Normative Q16.16 oracle math (\`BAN3\`, \`LYAP\`, \`high_water_id\` replay watermark, 4096 B continuum)
- Zero-moc \`ESP32_CQNL_QT<T>\`, \`Qt6QuadbitFace<Plane>\`, and 16-slot \`SelfEmitRing\`
- Radio-guarded transport with 44 B \`PSMR\` netcast & 188 B / 1316 B simplex cells

## PlatformIO
Place this folder under \`lib/ESP32_CQNL_QT/\` (already bundled automatically inside the IDE Flash ZIP).

## Host Verification
\`\`\`bash
g++ -std=c++17 -Iinclude test/test_esp32_cqnl_qt_host.cpp -o /tmp/cqnl_test && /tmp/cqnl_test
\`\`\`
`;

  return [
    { path: 'library.json', content: libraryJson },
    { path: 'library.properties', content: libraryProperties },
    { path: 'CMakeLists.txt', content: cmakeLists },
    { path: 'include/esp32_cqnl_qt.hpp', content: umbrellaHeader },
    { path: 'include/esp32_cqnl_target_max.hpp', content: targetMaxHeader },
    { path: 'include/esp32_cqnl_a01u_barrier.hpp', content: barrierHeader },
    { path: 'include/esp32_cqnl_hwa_cons.hpp', content: hwaConsHeader },
    { path: 'include/esp32_cqnl_q16_organelle.hpp', content: q16OrganelleHeader },
    { path: 'include/esp32_cqnl_qt_face.hpp', content: qtFaceHeader },
    { path: 'include/esp32_cqnl_transport.hpp', content: transportHeader },
    { path: 'examples/esp32_any_target/esp32_any_target.ino', content: exampleIno },
    { path: 'test/test_esp32_cqnl_qt_host.cpp', content: hostTestCpp },
    { path: 'README.md', content: readme },
  ];
}
