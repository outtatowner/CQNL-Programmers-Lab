/**
 * cqnl_vm_t.hpp — Shallow native CQNL VM for ESP32*
 *
 *   (. asm (. Qt<T> (. lisp ())))  on bare metal
 *
 * No masters. No slaves. Only <T> as peer mesh<T>.
 * Every node is a peer that emits typed values and accepts typed values.
 * Congruence is local; mesh is voluntary fold of peer PRINT tags.
 */
#pragma once
#include <cstdint>
#include <cstring>

namespace cqnl {

/* ---- Primitive T (same table as Studio typemap) ---- */
enum class T : uint8_t {
  Nil = 0,
  Bool,
  Int,
  Q16,
  Text,
  Event,
  Ratio,
  Enum,
  COUNT
};

inline const char* t_name(T t) {
  static const char* n[] = {
    "nil", "bool", "int", "q16", "text", "event", "ratio", "enum"
  };
  const auto i = static_cast<uint8_t>(t);
  return i < static_cast<uint8_t>(T::COUNT) ? n[i] : "?";
}

/* ---- Peer identity (no rank, no master bit) ---- */
struct PeerId {
  uint32_t node;   /* local stable id (MAC hash / chip id fold) */
  uint16_t epoch;  /* logical epoch, not authority */
};

/* ---- Typed value carrier ---- */
struct Value {
  T t;
  union {
    int32_t i;
    uint32_t u;
    bool b;
  } as;
  /* short text inline; longer lives in mesh slab if needed */
  char text[24];

  static Value nil() {
    Value v{};
    v.t = T::Nil;
    return v;
  }
  static Value from_int(int32_t x) {
    Value v{};
    v.t = T::Int;
    v.as.i = x;
    return v;
  }
  static Value from_bool(bool x) {
    Value v{};
    v.t = T::Bool;
    v.as.b = x;
    return v;
  }
  static Value from_event(int32_t edge = 1) {
    Value v{};
    v.t = T::Event;
    v.as.i = edge;
    return v;
  }
  static Value from_ratio(int32_t level) {
    Value v{};
    v.t = T::Ratio;
    v.as.i = level;
    return v;
  }
  static Value from_q16(uint32_t q) {
    Value v{};
    v.t = T::Q16;
    v.as.u = q;
    return v;
  }
  static Value from_text(const char* s) {
    Value v{};
    v.t = T::Text;
    if (s) {
      std::strncpy(v.text, s, sizeof(v.text) - 1);
    }
    return v;
  }
};

/* ---- Mesh frame: peer → peer, typed payload ---- */
struct MeshFrame {
  uint8_t magic[2]; /* 0xC0, 0x4E  "ÇN" / CQNL mesh */
  uint8_t t;        /* T as uint8 */
  uint8_t flags;    /* bit0 = has_text, never authority bits */
  PeerId from;
  PeerId to;        /* to.node == 0 → broadcast peer ring */
  int32_t payload_i;
  char payload_text[24];
};

inline void mesh_frame_init(MeshFrame& f, T t, PeerId from, PeerId to = PeerId{0, 0}) {
  f.magic[0] = 0xC0;
  f.magic[1] = 0x4E;
  f.t = static_cast<uint8_t>(t);
  f.flags = 0;
  f.from = from;
  f.to = to;
  f.payload_i = 0;
  f.payload_text[0] = '\0';
}

/* ---- Register machine (shallow) ---- */
static constexpr int VM_REGS = 4;
static constexpr int VM_STACK = 32;
static constexpr int VM_GLOBALS = 16;
static constexpr int VM_OUT = 16;
static constexpr int VM_CODE_MAX = 128;

enum class Op : uint8_t {
  NOP = 0,
  LOADI,  /* Rk, imm */
  LOADB,
  LOADN,  /* nil → R0 */
  MOV,
  ADD,
  SUB,
  MUL,
  DIV,
  PUSH,
  POP,
  PRINT,  /* Rk ; T tag in high nibble of imm field */
  STOREG, /* Rk → global slot */
  LOADG,
  HALT,
  PEER_EMIT, /* push typed value to mesh outbox */
  PEER_RECV, /* pop mesh inbox → R0 if T matches */
};

struct Instr {
  Op op;
  uint8_t a;   /* reg or slot */
  uint8_t b;
  uint8_t t;   /* T tag for PRINT / PEER_* */
  int32_t imm;
};

struct VM {
  int32_t r[VM_REGS];
  int32_t stack[VM_STACK];
  int sp;
  int32_t globals[VM_GLOBALS];
  Value out[VM_OUT];
  uint8_t out_n;
  uint8_t out_t[VM_OUT]; /* T tag per print */
  Instr code[VM_CODE_MAX];
  uint16_t code_n;
  uint16_t ip;
  bool halted;
  PeerId self;
};

inline void vm_reset(VM& vm, PeerId self) {
  std::memset(&vm, 0, sizeof(vm));
  vm.self = self;
  vm.halted = false;
}

inline bool vm_push(VM& vm, int32_t v) {
  if (vm.sp >= VM_STACK) return false;
  vm.stack[vm.sp++] = v;
  return true;
}

inline bool vm_pop(VM& vm, int32_t& v) {
  if (vm.sp <= 0) return false;
  v = vm.stack[--vm.sp];
  return true;
}

inline void vm_print(VM& vm, uint8_t reg, T t) {
  if (vm.out_n >= VM_OUT) return;
  const int32_t x = (reg < VM_REGS) ? vm.r[reg] : 0;
  Value val = Value::nil();
  switch (t) {
    case T::Bool:  val = Value::from_bool(x != 0); break;
    case T::Event: val = Value::from_event(x); break;
    case T::Ratio: val = Value::from_ratio(x); break;
    case T::Q16:   val = Value::from_q16(static_cast<uint32_t>(x)); break;
    case T::Nil:   val = Value::nil(); break;
    default:       val = Value::from_int(x); break;
  }
  vm.out[vm.out_n] = val;
  vm.out_t[vm.out_n] = static_cast<uint8_t>(t);
  vm.out_n++;
}

/** One step. Returns false if halted or fault. */
inline bool vm_step(VM& vm) {
  if (vm.halted || vm.ip >= vm.code_n) {
    vm.halted = true;
    return false;
  }
  const Instr& in = vm.code[vm.ip++];
  switch (in.op) {
    case Op::NOP:
      break;
    case Op::LOADI:
      if (in.a < VM_REGS) vm.r[in.a] = in.imm;
      break;
    case Op::LOADB:
      if (in.a < VM_REGS) vm.r[in.a] = in.imm ? 1 : 0;
      break;
    case Op::LOADN:
      if (in.a < VM_REGS) vm.r[in.a] = 0;
      break;
    case Op::MOV:
      if (in.a < VM_REGS && in.b < VM_REGS) vm.r[in.a] = vm.r[in.b];
      break;
    case Op::ADD:
      if (in.a < VM_REGS && in.b < VM_REGS) vm.r[in.a] = vm.r[in.a] + vm.r[in.b];
      break;
    case Op::SUB:
      if (in.a < VM_REGS && in.b < VM_REGS) vm.r[in.a] = vm.r[in.a] - vm.r[in.b];
      break;
    case Op::MUL:
      if (in.a < VM_REGS && in.b < VM_REGS) vm.r[in.a] = vm.r[in.a] * vm.r[in.b];
      break;
    case Op::DIV:
      if (in.a < VM_REGS && in.b < VM_REGS) {
        vm.r[in.a] = vm.r[in.b] != 0 ? vm.r[in.a] / vm.r[in.b] : 0;
      }
      break;
    case Op::PUSH:
      if (in.a < VM_REGS) vm_push(vm, vm.r[in.a]);
      break;
    case Op::POP: {
      int32_t v = 0;
      if (vm_pop(vm, v) && in.a < VM_REGS) vm.r[in.a] = v;
      break;
    }
    case Op::PRINT:
      vm_print(vm, in.a, static_cast<T>(in.t));
      break;
    case Op::STOREG:
      if (in.a < VM_REGS && in.imm >= 0 && in.imm < VM_GLOBALS)
        vm.globals[in.imm] = vm.r[in.a];
      break;
    case Op::LOADG:
      if (in.a < VM_REGS && in.imm >= 0 && in.imm < VM_GLOBALS)
        vm.r[in.a] = vm.globals[in.imm];
      break;
    case Op::HALT:
      vm.halted = true;
      return false;
    case Op::PEER_EMIT:
    case Op::PEER_RECV:
      /* mesh hooks filled by mesh_t peer layer */
      break;
    default:
      break;
  }
  return !vm.halted;
}

inline void vm_run(VM& vm, uint32_t max_steps = 10000) {
  while (max_steps-- && vm_step(vm)) {
  }
}

} // namespace cqnl
