/**
 * CQNL VM native shim — ESP32*
 * No masters. No slaves. Only <T> as peer mesh<T>.
 *
 * Runs a shallow register machine with typed PRINT and peer frames.
 * Optional second soft-peer in-process demonstrates mesh exchange
 * without hierarchy (same binary, two PeerIds).
 */
#include <Arduino.h>
#include "cqnl_vm_t.hpp"
#include "cqnl_mesh_t.hpp"

using namespace cqnl;

/* Program: dial-style cell + turn emit (typed) — mirrors Studio spine */
static void load_ttt_dial_prog(VM& vm) {
  uint16_t n = 0;
  auto emit = [&](Op op, uint8_t a = 0, uint8_t b = 0, uint8_t t = 0, int32_t imm = 0) {
    if (n >= VM_CODE_MAX) return;
    vm.code[n++] = Instr{op, a, b, t, imm};
  };

  /* turn = 0 */
  emit(Op::LOADI, 0, 0, 0, 0);
  emit(Op::STOREG, 0, 0, 0, 0); /* global 0 = turn */
  /* cell = 4 */
  emit(Op::LOADI, 0, 0, 0, 4);
  emit(Op::STOREG, 0, 0, 0, 1); /* global 1 = cell */
  /* emit-int turn */
  emit(Op::LOADG, 0, 0, 0, 0);
  emit(Op::PRINT, 0, 0, static_cast<uint8_t>(T::Int), 0);
  /* emit-int cell */
  emit(Op::LOADG, 0, 0, 0, 1);
  emit(Op::PRINT, 0, 0, static_cast<uint8_t>(T::Int), 0);
  /* emit-ratio cell (dial) */
  emit(Op::LOADG, 0, 0, 0, 1);
  emit(Op::PRINT, 0, 0, static_cast<uint8_t>(T::Ratio), 0);
  /* peer-emit cell as ratio to mesh ring */
  emit(Op::LOADG, 0, 0, 0, 1);
  emit(Op::PEER_EMIT, 0, 0, static_cast<uint8_t>(T::Ratio), 0);
  emit(Op::HALT);

  vm.code_n = n;
  vm.ip = 0;
  vm.halted = false;
}

/* Soft peer B: recv ratio and print as int — still a peer, not a slave */
static void load_peer_b_prog(VM& vm) {
  uint16_t n = 0;
  auto emit = [&](Op op, uint8_t a = 0, uint8_t b = 0, uint8_t t = 0, int32_t imm = 0) {
    if (n >= VM_CODE_MAX) return;
    vm.code[n++] = Instr{op, a, b, t, imm};
  };
  emit(Op::PEER_RECV, 0, 0, static_cast<uint8_t>(T::Ratio), 0);
  emit(Op::PRINT, 0, 0, static_cast<uint8_t>(T::Ratio), 0);
  emit(Op::HALT);
  vm.code_n = n;
  vm.ip = 0;
  vm.halted = false;
}

static void run_with_mesh(VM& vm, MeshPeer& peer) {
  while (!vm.halted && vm.ip < vm.code_n) {
    const Instr& in = vm.code[vm.ip];
    if (in.op == Op::PEER_EMIT) {
      vm.ip++;
      mesh_vm_peer_emit(vm, peer, static_cast<T>(in.t), in.a);
      continue;
    }
    if (in.op == Op::PEER_RECV) {
      vm.ip++;
      mesh_vm_peer_recv(vm, peer, in.a);
      continue;
    }
    if (!vm_step(vm)) break;
  }
}

static void print_out(const VM& vm, const char* tag) {
  Serial.printf("[%s] PRINT outs=%u\n", tag, vm.out_n);
  for (uint8_t i = 0; i < vm.out_n; ++i) {
    const Value& v = vm.out[i];
    Serial.printf("  #%u T=%s i=%ld\n", i, t_name(static_cast<T>(vm.out_t[i])),
                  static_cast<long>(v.as.i));
  }
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println();
  Serial.println(F("CQNL VM shim · peer mesh<T> · no masters · no slaves"));
  Serial.println(F("(. asm (. Qt<T> (. lisp ())))"));

  const PeerId id_a{0xA11CEu, 1};
  const PeerId id_b{0xB0B0u, 1};

  VM vm_a;
  VM vm_b;
  MeshPeer peer_a;
  MeshPeer peer_b;
  vm_reset(vm_a, id_a);
  vm_reset(vm_b, id_b);
  mesh_init(peer_a, id_a);
  mesh_init(peer_b, id_b);

  load_ttt_dial_prog(vm_a);
  run_with_mesh(vm_a, peer_a);
  print_out(vm_a, "peer-A");

  /* Symmetric exchange — neither side commands the other */
  mesh_exchange(peer_a, peer_b);

  load_peer_b_prog(vm_b);
  run_with_mesh(vm_b, peer_b);
  print_out(vm_b, "peer-B");

  Serial.printf("mesh A inbox=%u outbox=%u | B inbox=%u outbox=%u\n",
                peer_a.in_n, peer_a.out_n, peer_b.in_n, peer_b.out_n);
  Serial.println(F("self := student · T types the carrier · peers only"));
}

void loop() {
  delay(1000);
}
