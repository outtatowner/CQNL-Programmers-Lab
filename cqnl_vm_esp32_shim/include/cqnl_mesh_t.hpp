/**
 * cqnl_mesh_t.hpp — Peer mesh<T>
 *
 * No masters. No slaves. Only peers exchanging typed frames.
 * Authority is never a field; congruence is local accept/reject by T.
 */
#pragma once
#include "cqnl_vm_t.hpp"

namespace cqnl {

static constexpr int MESH_INBOX = 8;
static constexpr int MESH_OUTBOX = 8;

struct MeshPeer {
  PeerId id;
  MeshFrame inbox[MESH_INBOX];
  uint8_t in_n;
  MeshFrame outbox[MESH_OUTBOX];
  uint8_t out_n;
};

inline void mesh_init(MeshPeer& p, PeerId id) {
  std::memset(&p, 0, sizeof(p));
  p.id = id;
}

/** Enqueue typed value for any peer (to.node == 0 → ring broadcast). */
inline bool mesh_emit(MeshPeer& p, T t, int32_t payload, PeerId to = PeerId{0, 0}) {
  if (p.out_n >= MESH_OUTBOX) return false;
  MeshFrame& f = p.outbox[p.out_n++];
  mesh_frame_init(f, t, p.id, to);
  f.payload_i = payload;
  return true;
}

/** Accept frame only if T is known; peer equality is not hierarchy. */
inline bool mesh_accept(MeshPeer& p, const MeshFrame& f) {
  if (f.magic[0] != 0xC0 || f.magic[1] != 0x4E) return false;
  if (f.t >= static_cast<uint8_t>(T::COUNT)) return false;
  /* directed: to.node == 0 or matches self */
  if (f.to.node != 0 && f.to.node != p.id.node) return false;
  if (p.in_n >= MESH_INBOX) return false;
  p.inbox[p.in_n++] = f;
  return true;
}

/** Pop inbox → Value. Returns nil if empty. */
inline Value mesh_recv(MeshPeer& p) {
  if (p.in_n == 0) return Value::nil();
  const MeshFrame f = p.inbox[0];
  for (uint8_t i = 1; i < p.in_n; ++i) p.inbox[i - 1] = p.inbox[i];
  p.in_n--;
  Value v = Value::nil();
  v.t = static_cast<T>(f.t);
  v.as.i = f.payload_i;
  if (f.payload_text[0]) {
    std::strncpy(v.text, f.payload_text, sizeof(v.text) - 1);
  }
  return v;
}

/**
 * Wire PEER_EMIT / PEER_RECV into a VM step extension.
 * Call after decoding those opcodes in the host loop.
 */
inline void mesh_vm_peer_emit(VM& vm, MeshPeer& peer, T t, uint8_t reg) {
  const int32_t x = (reg < VM_REGS) ? vm.r[reg] : 0;
  mesh_emit(peer, t, x);
}

inline void mesh_vm_peer_recv(VM& vm, MeshPeer& peer, uint8_t reg) {
  const Value v = mesh_recv(peer);
  if (reg < VM_REGS) {
    vm.r[reg] = (v.t == T::Nil) ? 0 : v.as.i;
  }
}

/**
 * Exchange: drain A outbox into B accept (and optional reverse).
 * Symmetric. Neither side is master.
 */
inline void mesh_exchange(MeshPeer& a, MeshPeer& b) {
  for (uint8_t i = 0; i < a.out_n; ++i) mesh_accept(b, a.outbox[i]);
  a.out_n = 0;
  for (uint8_t i = 0; i < b.out_n; ++i) mesh_accept(a, b.outbox[i]);
  b.out_n = 0;
}

} // namespace cqnl
