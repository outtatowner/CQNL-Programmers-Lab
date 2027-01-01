import * as THREE from 'three';
import type {
  MorphismGeometrySpec,
  MorphismPortSide,
} from '../engine/morphism_generator';

/**
 * Signature-keyed shared geometry cache for procedural 3D morphisms.
 * All geometries built here are shared across matching specs and marked `ownsGeo: false`
 * on meshes so `worldGroup` rebuilds never double-dispose cached buffers.
 * Call `disposeMorphismGeometryCache()` once when the Three.js stage unmounts.
 */
const geometryCache = new Map<string, THREE.BufferGeometry>();

function cachedGeo<T extends THREE.BufferGeometry>(key: string, factory: () => T): T {
  const existing = geometryCache.get(key);
  if (existing) return existing as T;
  const created = factory();
  geometryCache.set(key, created);
  return created;
}

export function disposeMorphismGeometryCache(): void {
  geometryCache.forEach((geo) => geo.dispose());
  geometryCache.clear();
}

export function getMorphismGeometryCacheSize(): number {
  return geometryCache.size;
}

export interface ProceduralMorphismOptions {
  selected?: boolean;
  dimmed?: boolean;
  isDark?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
  pickUserData?: Record<string, unknown>;
}

function portVector(side: MorphismPortSide, offsetY: number): {
  pos: [number, number, number];
  rot: [number, number, number];
} {
  switch (side) {
    case '+x':
      return { pos: [0.43, offsetY, 0], rot: [0, 0, Math.PI / 2] };
    case '-x':
      return { pos: [-0.43, offsetY, 0], rot: [0, 0, Math.PI / 2] };
    case '+z':
      return { pos: [0, offsetY, 0.43], rot: [Math.PI / 2, 0, 0] };
    case '-z':
      return { pos: [0, offsetY, -0.43], rot: [Math.PI / 2, 0, 0] };
    case '+y':
      return { pos: [0, 0.43, 0], rot: [0, 0, 0] };
    case '-y':
      return { pos: [0, -0.43, 0], rot: [0, 0, 0] };
  }
}

function createWedgeGeometry(key: string): THREE.ExtrudeGeometry {
  return cachedGeo(key, () => {
    const s = new THREE.Shape();
    s.moveTo(-0.38, -0.40);
    s.lineTo(0.38, -0.40);
    s.lineTo(0.38, -0.06);
    s.lineTo(-0.10, 0.36);
    s.lineTo(-0.38, 0.36);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, {
      depth: 0.76,
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 1,
    });
    g.center();
    g.rotateY(-Math.PI / 2);
    return g;
  });
}

function tagMesh(
  mesh: THREE.Mesh,
  castShadow: boolean,
  receiveShadow: boolean,
  pickUserData?: Record<string, unknown>,
  ownsMat = true
): THREE.Mesh {
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  mesh.userData = {
    ownsGeo: false,
    ownsMat,
    ...(pickUserData ?? {}),
  };
  return mesh;
}

/**
 * Builds a bounded multi-part Three.js Group (strictly within [-0.47, 0.47]^3)
 * representing a deterministic `MorphismGeometrySpec`.
 */
export function buildProceduralMorphismGroup(
  spec: MorphismGeometrySpec,
  faceTex: THREE.CanvasTexture | null,
  opts: ProceduralMorphismOptions = {}
): THREE.Group {
  const {
    selected = false,
    dimmed = false,
    isDark = false,
    castShadow = false,
    receiveShadow = false,
    pickUserData,
  } = opts;

  const grp = new THREE.Group();
  grp.userData = { morphismSignature: spec.signature, ...(pickUserData ?? {}) };

  const baseOpacity = dimmed ? 0.22 : 1.0;
  const transparentBody = dimmed || spec.primitiveT === 'q16';
  const emissiveBoost = selected ? 0.48 : 0;

  const primaryMat = new THREE.MeshStandardMaterial({
    color: spec.primaryHex,
    roughness: spec.roughness,
    metalness: spec.metalness,
    emissive: spec.quadbitStyle.emissiveHex,
    emissiveIntensity: dimmed
      ? 0.05
      : Math.max(spec.quadbitStyle.emissiveIntensity * 0.45, emissiveBoost),
    transparent: transparentBody,
    opacity: transparentBody ? (dimmed ? 0.22 : 0.92) : 1.0,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: spec.accentHex,
    roughness: 0.28,
    metalness: 0.62,
    emissive: spec.accentHex,
    emissiveIntensity: dimmed ? 0.06 : selected ? 0.72 : Math.max(0.22, spec.quadbitStyle.emissiveIntensity * 0.65),
    transparent: dimmed,
    opacity: baseOpacity,
  });

  const metalMat = new THREE.MeshStandardMaterial({
    color: isDark ? '#334155' : '#94A3B8',
    roughness: 0.24,
    metalness: 0.82,
    transparent: dimmed,
    opacity: baseOpacity,
  });

  // Dispose helper tags: only first mesh using a shared material sets ownsMat=true.
  let usedPrimary = false;
  let usedAccent = false;
  let usedMetal = false;
  const usePrimary = () => {
    const o = !usedPrimary;
    usedPrimary = true;
    return o;
  };
  const useAccent = () => {
    const o = !usedAccent;
    usedAccent = true;
    return o;
  };
  const useMetal = () => {
    const o = !usedMetal;
    usedMetal = true;
    return o;
  };

  // Facets clamped to keep geometry low-poly & snappy across dozens of morphisms
  const segs = Math.max(6, Math.min(20, spec.asm.facetCount));
  let facePos: [number, number, number] = [0, 0.02, 0.415];
  let faceRotX = 0;
  let faceSize: [number, number] = [0.56, 0.56];

  switch (spec.silhouette) {
    case 'torus_plinth': {
      // Layered bedrock plinth + origin torus ring ()
      const baseGeo = cachedGeo('torus_base', () => new THREE.BoxGeometry(0.84, 0.16, 0.84));
      const base = new THREE.Mesh(baseGeo, primaryMat);
      base.position.y = -0.34;
      grp.add(tagMesh(base, castShadow, receiveShadow, pickUserData, usePrimary()));

      const ringGeo = cachedGeo(`torus_ring_${segs}`, () => new THREE.TorusGeometry(0.27, 0.085, 10, segs));
      const ring = new THREE.Mesh(ringGeo, accentMat);
      ring.position.y = 0.06;
      grp.add(tagMesh(ring, castShadow, receiveShadow, pickUserData, useAccent()));

      const coreGeo = cachedGeo('torus_core', () => new THREE.CylinderGeometry(0.11, 0.11, 0.12, 12));
      const core = new THREE.Mesh(coreGeo, metalMat);
      core.position.y = -0.22;
      grp.add(tagMesh(core, castShadow, receiveShadow, pickUserData, useMetal()));
      facePos = [0, 0.06, 0.16];
      faceSize = [0.42, 0.42];
      break;
    }

    case 'toggle_dome': {
      // Crisp binary toggle plinth + dome cap
      const plinthGeo = cachedGeo('dome_plinth', () => new THREE.BoxGeometry(0.82, 0.28, 0.82));
      const plinth = new THREE.Mesh(plinthGeo, primaryMat);
      plinth.position.y = -0.24;
      grp.add(tagMesh(plinth, castShadow, receiveShadow, pickUserData, usePrimary()));

      const capGeo = cachedGeo(
        `dome_cap_${segs}`,
        () => new THREE.SphereGeometry(0.32, Math.max(12, segs), 10, 0, Math.PI * 2, 0, Math.PI / 2)
      );
      const cap = new THREE.Mesh(capGeo, accentMat);
      cap.position.y = -0.10;
      grp.add(tagMesh(cap, castShadow, receiveShadow, pickUserData, useAccent()));
      facePos = [0, -0.24, 0.42];
      faceSize = [0.56, 0.24];
      break;
    }

    case 'fluted_prism': {
      // Stepped fluted prism driven by ASM strata & facets
      const strata = Math.max(1, Math.min(4, spec.asm.strataCount));
      const bodyGeo = cachedGeo(
        `fluted_${segs}`,
        () => new THREE.CylinderGeometry(0.36, 0.40, 0.68, Math.max(6, Math.min(12, segs)))
      );
      const body = new THREE.Mesh(bodyGeo, primaryMat);
      grp.add(tagMesh(body, castShadow, receiveShadow, pickUserData, usePrimary()));

      const tierGeo = cachedGeo('fluted_tier', () => new THREE.CylinderGeometry(0.41, 0.41, 0.055, 8));
      for (let i = 0; i < strata; i += 1) {
        const tier = new THREE.Mesh(tierGeo, i % 2 === 0 ? metalMat : accentMat);
        tier.position.y = -0.28 + (i / Math.max(1, strata - 1)) * 0.56 * (strata > 1 ? 1 : 0);
        grp.add(tagMesh(tier, castShadow, receiveShadow, pickUserData, i % 2 === 0 ? useMetal() : useAccent()));
      }
      facePos = [0, 0.02, 0.395];
      faceSize = [0.48, 0.48];
      break;
    }

    case 'octa_crystal': {
      // Faceted fixed-point q16 octahedral crystal on pedestal
      const baseGeo = cachedGeo('octa_base', () => new THREE.BoxGeometry(0.72, 0.14, 0.72));
      const base = new THREE.Mesh(baseGeo, metalMat);
      base.position.y = -0.35;
      grp.add(tagMesh(base, castShadow, receiveShadow, pickUserData, useMetal()));

      const gemGeo = cachedGeo('octa_gem', () => new THREE.OctahedronGeometry(0.34, 0));
      const gem = new THREE.Mesh(gemGeo, primaryMat);
      gem.position.y = 0.06;
      grp.add(tagMesh(gem, castShadow, receiveShadow, pickUserData, usePrimary()));

      const beltGeo = cachedGeo('octa_belt', () => new THREE.TorusGeometry(0.33, 0.025, 6, 8));
      const belt = new THREE.Mesh(beltGeo, accentMat);
      belt.rotation.x = Math.PI / 2;
      belt.position.y = 0.06;
      grp.add(tagMesh(belt, castShadow, receiveShadow, pickUserData, useAccent()));
      facePos = [0, 0.06, 0.345];
      faceSize = [0.36, 0.36];
      break;
    }

    case 'readout_console': {
      // Angled slate/console facing +Z
      const wedgeGeo = createWedgeGeometry('readout_wedge');
      const wedge = new THREE.Mesh(wedgeGeo, primaryMat);
      grp.add(tagMesh(wedge, castShadow, receiveShadow, pickUserData, usePrimary()));
      facePos = [0, 0.11, 0.25];
      faceRotX = -0.78;
      faceSize = [0.60, 0.44];
      break;
    }

    case 'capsule_plunger': {
      // Tactile event button dock + raised capsule plunger
      const dockGeo = cachedGeo('plunger_dock', () => new THREE.BoxGeometry(0.82, 0.22, 0.74));
      const dock = new THREE.Mesh(dockGeo, metalMat);
      dock.position.y = -0.30;
      grp.add(tagMesh(dock, castShadow, receiveShadow, pickUserData, useMetal()));

      const capGeo = cachedGeo('plunger_cap', () => new THREE.CapsuleGeometry(0.22, 0.26, 6, 14));
      const cap = new THREE.Mesh(capGeo, primaryMat);
      cap.position.y = 0.06;
      grp.add(tagMesh(cap, castShadow, receiveShadow, pickUserData, usePrimary()));

      const rimGeo = cachedGeo('plunger_rim', () => new THREE.TorusGeometry(0.26, 0.032, 6, 16));
      const rim = new THREE.Mesh(rimGeo, accentMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = -0.17;
      grp.add(tagMesh(rim, castShadow, receiveShadow, pickUserData, useAccent()));
      facePos = [0, 0.06, 0.24];
      faceSize = [0.36, 0.36];
      break;
    }

    case 'rotary_drum': {
      // Graduated ratio rotary cylinder drum + indicator cap
      const drumGeo = cachedGeo('rotary_drum', () => new THREE.CylinderGeometry(0.36, 0.39, 0.64, 20));
      const drum = new THREE.Mesh(drumGeo, primaryMat);
      drum.position.y = -0.05;
      grp.add(tagMesh(drum, castShadow, receiveShadow, pickUserData, usePrimary()));

      const knobGeo = cachedGeo('rotary_knob', () => new THREE.CylinderGeometry(0.27, 0.29, 0.14, 16));
      const knob = new THREE.Mesh(knobGeo, accentMat);
      knob.position.y = 0.32;
      grp.add(tagMesh(knob, castShadow, receiveShadow, pickUserData, useAccent()));

      const tickGeo = cachedGeo('rotary_tick', () => new THREE.BoxGeometry(0.05, 0.06, 0.24));
      const tick = new THREE.Mesh(tickGeo, metalMat);
      tick.position.set(0, 0.39, 0.10);
      grp.add(tagMesh(tick, castShadow, receiveShadow, pickUserData, useMetal()));
      facePos = [0, -0.04, 0.395];
      faceSize = [0.46, 0.44];
      break;
    }

    case 'selector_turret': {
      // Multi-facet stacked selector turret
      const pBotGeo = cachedGeo('turret_bot', () => new THREE.BoxGeometry(0.84, 0.18, 0.84));
      const pMidGeo = cachedGeo('turret_mid', () => new THREE.CylinderGeometry(0.34, 0.38, 0.24, 6));
      const pTopGeo = cachedGeo('turret_top', () => new THREE.CylinderGeometry(0.24, 0.28, 0.22, 6));
      const bot = new THREE.Mesh(pBotGeo, primaryMat);
      bot.position.y = -0.32;
      const mid = new THREE.Mesh(pMidGeo, metalMat);
      mid.position.y = -0.08;
      const top = new THREE.Mesh(pTopGeo, accentMat);
      top.position.y = 0.18;
      grp.add(
        tagMesh(bot, castShadow, receiveShadow, pickUserData, usePrimary()),
        tagMesh(mid, castShadow, receiveShadow, pickUserData, useMetal()),
        tagMesh(top, castShadow, receiveShadow, pickUserData, useAccent())
      );
      facePos = [0, -0.08, 0.365];
      faceSize = [0.42, 0.30];
      break;
    }

    case 'ultrasonic_twin': {
      // Twin transducer cones on compact carrier PCB
      const pcbGeo = cachedGeo('us_pcb', () => new THREE.BoxGeometry(0.86, 0.50, 0.24));
      const pcb = new THREE.Mesh(pcbGeo, primaryMat);
      pcb.position.set(0, -0.04, -0.08);
      grp.add(tagMesh(pcb, castShadow, receiveShadow, pickUserData, usePrimary()));

      const canGeo = cachedGeo('us_can', () => new THREE.CylinderGeometry(0.18, 0.18, 0.30, 16));
      const coneL = new THREE.Mesh(canGeo, metalMat);
      coneL.rotation.x = Math.PI / 2;
      coneL.position.set(-0.21, -0.04, 0.14);
      const coneR = new THREE.Mesh(canGeo, metalMat);
      coneR.rotation.x = Math.PI / 2;
      coneR.position.set(0.21, -0.04, 0.14);
      grp.add(
        tagMesh(coneL, castShadow, receiveShadow, pickUserData, useMetal()),
        tagMesh(coneR, castShadow, receiveShadow, pickUserData, false)
      );

      const eyeGeo = cachedGeo('us_eye', () => new THREE.TorusGeometry(0.14, 0.025, 6, 14));
      const eyeL = new THREE.Mesh(eyeGeo, accentMat);
      eyeL.position.set(-0.21, -0.04, 0.295);
      const eyeR = new THREE.Mesh(eyeGeo, accentMat);
      eyeR.position.set(0.21, -0.04, 0.295);
      grp.add(
        tagMesh(eyeL, castShadow, receiveShadow, pickUserData, useAccent()),
        tagMesh(eyeR, castShadow, receiveShadow, pickUserData, false)
      );
      facePos = [0, 0.29, 0.06];
      faceSize = [0.54, 0.18];
      break;
    }

    case 'display_bezel': {
      // Framed TFT / OLED display bezel on angled stand
      const bezelGeo = cachedGeo('disp_bezel', () => new THREE.BoxGeometry(0.88, 0.66, 0.18));
      const bezel = new THREE.Mesh(bezelGeo, metalMat);
      bezel.position.set(0, 0.08, 0.06);
      grp.add(tagMesh(bezel, castShadow, receiveShadow, pickUserData, useMetal()));

      const footGeo = cachedGeo('disp_foot', () => new THREE.BoxGeometry(0.68, 0.12, 0.44));
      const foot = new THREE.Mesh(footGeo, primaryMat);
      foot.position.set(0, -0.34, 0);
      grp.add(tagMesh(foot, castShadow, receiveShadow, pickUserData, usePrimary()));

      const trimGeo = cachedGeo('disp_trim', () => new THREE.BoxGeometry(0.80, 0.58, 0.04));
      const trim = new THREE.Mesh(trimGeo, accentMat);
      trim.position.set(0, 0.08, 0.145);
      grp.add(tagMesh(trim, castShadow, receiveShadow, pickUserData, useAccent()));
      facePos = [0, 0.08, 0.172];
      faceSize = [0.74, 0.52];
      break;
    }

    case 'servo_horn': {
      // Servo gearbox housing + rotating actuator horn
      const bodyGeo = cachedGeo('servo_body', () => new THREE.BoxGeometry(0.76, 0.48, 0.48));
      const body = new THREE.Mesh(bodyGeo, primaryMat);
      body.position.set(0, -0.14, 0);
      grp.add(tagMesh(body, castShadow, receiveShadow, pickUserData, usePrimary()));

      const hubGeo = cachedGeo('servo_hub', () => new THREE.CylinderGeometry(0.14, 0.14, 0.16, 16));
      const hub = new THREE.Mesh(hubGeo, metalMat);
      hub.position.set(0.14, 0.18, 0);
      grp.add(tagMesh(hub, castShadow, receiveShadow, pickUserData, useMetal()));

      const armGeo = cachedGeo('servo_arm', () => new THREE.BoxGeometry(0.46, 0.07, 0.13));
      const arm = new THREE.Mesh(armGeo, accentMat);
      arm.position.set(-0.02, 0.28, 0.08);
      arm.rotation.y = 0.45;
      grp.add(tagMesh(arm, castShadow, receiveShadow, pickUserData, useAccent()));
      facePos = [0, -0.14, 0.25];
      faceSize = [0.54, 0.36];
      break;
    }

    case 'antenna_mast': {
      // Base radio transceiver + vertical mast + radiating ring
      const radioGeo = cachedGeo('ant_base', () => new THREE.BoxGeometry(0.74, 0.30, 0.74));
      const radio = new THREE.Mesh(radioGeo, primaryMat);
      radio.position.y = -0.26;
      grp.add(tagMesh(radio, castShadow, receiveShadow, pickUserData, usePrimary()));

      const mastGeo = cachedGeo('ant_mast', () => new THREE.CylinderGeometry(0.032, 0.048, 0.56, 8));
      const mast = new THREE.Mesh(mastGeo, metalMat);
      mast.position.y = 0.16;
      grp.add(tagMesh(mast, castShadow, receiveShadow, pickUserData, useMetal()));

      const tipGeo = cachedGeo('ant_tip', () => new THREE.SphereGeometry(0.075, 10, 10));
      const tip = new THREE.Mesh(tipGeo, accentMat);
      tip.position.y = 0.42;
      grp.add(tagMesh(tip, castShadow, receiveShadow, pickUserData, useAccent()));

      const waveGeo = cachedGeo('ant_wave', () => new THREE.TorusGeometry(0.20, 0.018, 6, 16));
      const wave = new THREE.Mesh(waveGeo, accentMat);
      wave.rotation.x = Math.PI / 2;
      wave.position.y = 0.30;
      grp.add(tagMesh(wave, false, false, undefined, false));
      facePos = [0, -0.26, 0.38];
      faceSize = [0.52, 0.24];
      break;
    }
  }

  // Front-face live texture overlay (describes (), Qt<T> widget, or block state)
  if (faceTex) {
    const faceGeo = cachedGeo(`face_${faceSize[0].toFixed(2)}_${faceSize[1].toFixed(2)}`, () =>
      new THREE.PlaneGeometry(faceSize[0], faceSize[1])
    );
    const faceMat = new THREE.MeshBasicMaterial({
      map: faceTex,
      transparent: dimmed,
      opacity: dimmed ? 0.32 : 1.0,
    });
    const face = new THREE.Mesh(faceGeo, faceMat);
    face.position.set(...facePos);
    face.rotation.x = faceRotX;
    grp.add(tagMesh(face, false, false, pickUserData, true));
  }

  // Lisp AST orbital rings & branching satellite nodes
  if (spec.lisp.orbitalRingCount > 0 && !dimmed) {
    const ringGeo = cachedGeo('lisp_orb_ring', () => new THREE.TorusGeometry(0.43, 0.011, 5, 24));
    const nodeGeo = cachedGeo('lisp_orb_node', () => new THREE.OctahedronGeometry(0.042, 0));
    const orbMat = new THREE.MeshStandardMaterial({
      color: spec.accentHex,
      emissive: spec.accentHex,
      emissiveIntensity: selected ? 0.9 : 0.42,
      roughness: 0.2,
      metalness: 0.5,
    });
    for (let r = 0; r < spec.lisp.orbitalRingCount; r += 1) {
      const ring = new THREE.Mesh(ringGeo, orbMat);
      ring.rotation.x = Math.PI / 2 + r * 0.52;
      ring.rotation.y = r * 0.72;
      grp.add(tagMesh(ring, false, false, undefined, r === 0));
    }
    for (let n = 0; n < spec.lisp.orbitalNodeCount; n += 1) {
      const ang = (n / Math.max(1, spec.lisp.orbitalNodeCount)) * Math.PI * 2;
      const node = new THREE.Mesh(nodeGeo, orbMat);
      node.position.set(Math.cos(ang) * 0.43, Math.sin(ang * 2) * 0.10, Math.sin(ang) * 0.43);
      grp.add(tagMesh(node, false, false, undefined, false));
    }
  }

  // ASM BAN3 fixed-point clamp collars
  if (spec.asm.collarCount > 0) {
    const collarGeo = cachedGeo('ban3_collar', () => new THREE.TorusGeometry(0.39, 0.022, 6, 16));
    for (let c = 0; c < spec.asm.collarCount; c += 1) {
      const collar = new THREE.Mesh(collarGeo, metalMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.y = -0.22 + c * 0.22;
      grp.add(tagMesh(collar, false, false, undefined, false));
    }
  }

  // 6NF sealed factum crystalline base plate layers
  if (spec.temporal.crystallineBaseLayers > 0) {
    const plateGeo = cachedGeo('nf6_plate', () => new THREE.BoxGeometry(0.88, 0.032, 0.88));
    for (let l = 0; l < spec.temporal.crystallineBaseLayers; l += 1) {
      const plate = new THREE.Mesh(plateGeo, accentMat);
      plate.position.y = -0.44 + l * 0.04;
      grp.add(tagMesh(plate, false, false, undefined, false));
    }
  }

  // I/O port socket stubs corresponding to handler/FSM arity
  if (spec.portSockets.length > 0) {
    const sockGeo = cachedGeo('port_sock', () => new THREE.CylinderGeometry(0.055, 0.055, 0.08, 8));
    for (const port of spec.portSockets) {
      const pv = portVector(port.side, port.offsetY);
      const sock = new THREE.Mesh(sockGeo, metalMat);
      sock.position.set(...pv.pos);
      sock.rotation.set(...pv.rot);
      grp.add(tagMesh(sock, false, false, undefined, false));
    }
  }

  // Invisible hit-proxy cube so raycasting/hover/context-menu always feels crisp on thin silhouettes
  if (pickUserData) {
    const proxyGeo = cachedGeo('morph_hit_proxy', () => new THREE.BoxGeometry(0.92, 0.92, 0.92));
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
    const proxy = new THREE.Mesh(proxyGeo, proxyMat);
    proxy.userData = { ownsGeo: false, ownsMat: true, ...pickUserData };
    grp.add(proxy);
  }

  // Optional Quadbit wireframe trim for qb 10 / 11 or active selection
  if ((spec.quadbitStyle.wireframeTrim || selected) && !dimmed) {
    const wireGeo = cachedGeo('morph_wire_cage', () => new THREE.EdgesGeometry(new THREE.BoxGeometry(0.95, 0.95, 0.95)));
    const wireMat = new THREE.LineBasicMaterial({
      color: selected ? '#38BDF8' : spec.quadbitStyle.emissiveHex,
      transparent: true,
      opacity: selected ? 0.92 : 0.36,
    });
    const wire = new THREE.LineSegments(wireGeo, wireMat);
    wire.userData = { ownsGeo: false, ownsMat: true };
    grp.add(wire);
  }

  return grp;
}
