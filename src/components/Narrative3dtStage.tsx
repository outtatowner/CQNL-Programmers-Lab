import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Narrative3dtTimeline, NarrativeSample } from '../engine/narrative_3dt';

export type NarrativeCameraMode = 'follow' | 'overview' | 'top';

interface Narrative3dtStageProps {
  timeline: Narrative3dtTimeline;
  sample: NarrativeSample;
  theme: 'light' | 'dark';
  cameraMode: NarrativeCameraMode;
  onSelectChapter: (t: number) => void;
}

const OVERVIEW_POS: [number, number, number] = [0, 12.5, 36.5];
const OVERVIEW_TARGET: [number, number, number] = [0, 1.4, 0];
const TOP_POS: [number, number, number] = [0, 34.0, 7.5];
const TOP_TARGET: [number, number, number] = [0, 0.4, 0];

function detectSoftwareGl(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const s = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '').toLowerCase();
      if (/swiftshader|llvmpipe|software|mesa offscreen|subzero/.test(s)) return true;
    }
    const base = String(gl.getParameter(gl.RENDERER) ?? '').toLowerCase();
    return /swiftshader|llvmpipe|software/.test(base);
  } catch {
    return false;
  }
}

function makePlateTexture(
  symbol: string,
  title: string,
  tIndex: number,
  accentHex: string,
  isDark: boolean,
  maxAniso: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = isDark ? 'rgba(12, 18, 30, 0.94)' : 'rgba(255, 255, 255, 0.96)';
  ctx.beginPath();
  ctx.roundRect(4, 4, 312, 88, 14);
  ctx.fill();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = accentHex;
  ctx.fillRect(16, 18, 8, 60);

  ctx.fillStyle = isDark ? '#94A3B8' : '#64748B';
  ctx.font = '700 18px "JetBrains Mono", ui-monospace, monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(`t = ${tIndex}  ·  ${symbol}`, 36, 34);

  ctx.fillStyle = isDark ? '#F8FAFC' : '#0F172A';
  ctx.font = '700 26px "DM Sans", system-ui, sans-serif';
  ctx.fillText(title.slice(0, 18), 36, 66);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function makeDeckTexture(accentHex: string, isDark: boolean, maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isDark ? '#111827' : '#F1F5F9';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(71, 85, 105, 0.14)';
  ctx.lineWidth = 1.5;
  for (let i = 0; i <= size; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.42;
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, size - 8, size - 8);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

function disposeTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = m.material;
    if (Array.isArray(mat)) {
      for (const item of mat) {
        const s = item as THREE.MeshStandardMaterial & { map?: THREE.Texture | null };
        s.map?.dispose();
        item.dispose();
      }
    } else if (mat) {
      const s = mat as THREE.MeshStandardMaterial & { map?: THREE.Texture | null };
      s.map?.dispose();
      mat.dispose();
    }
  });
}

interface ChapterVisual {
  t: number;
  group: THREE.Group;
  deckMat: THREE.MeshPhysicalMaterial;
  ringMat: THREE.MeshStandardMaterial;
  haloMesh: THREE.Mesh;
  beaconGroup: THREE.Group;
  tokenMats: THREE.MeshStandardMaterial[];
  baseY: number;
}

export function Narrative3dtStage({
  timeline,
  sample,
  theme,
  cameraMode,
  onSelectChapter,
}: Narrative3dtStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onSelectRef = useRef(onSelectChapter);
  onSelectRef.current = onSelectChapter;

  const stateRef = useRef({
    sample,
    cameraMode,
    theme,
  });
  stateRef.current = { sample, cameraMode, theme };

  const sceneCtxRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    chaptersGroup: THREE.Group;
    visuals: ChapterVisual[];
    pickables: THREE.Object3D[];
    pulseGroup: THREE.Group;
    pulseCoreMat: THREE.MeshStandardMaterial;
    groundMat: THREE.MeshStandardMaterial;
    grid: THREE.GridHelper;
    hemi: THREE.HemisphereLight;
    rim: THREE.DirectionalLight;
    requestRender: () => void;
    updateCameraGoal: (pos: [number, number, number], target: [number, number, number]) => void;
    applyVisualState: () => void;
    isSoftwareGl: boolean;
  } | null>(null);

  // Initialize Three.js WebGL scene once
  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    const isDark = stateRef.current.theme === 'dark';
    const isSoftwareGlProbe = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) ?? '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGlProbe,
      powerPreference: 'high-performance',
    });
    const isSoftwareGl = isSoftwareGlProbe || detectSoftwareGl(renderer);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = isDark ? 1.08 : 1.04;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isDark ? '#090E18' : '#F4F7FB');
    scene.fog = new THREE.Fog(isDark ? '#090E18' : '#F4F7FB', 46, 98);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const width = Math.max(host.clientWidth, 320);
    const height = Math.max(host.clientHeight, 320);
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 140);
    camera.position.set(...stateRef.current.sample.cameraPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...stateRef.current.sample.cameraTarget);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 5.5;
    controls.maxDistance = 52;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();

    // Studio Lighting Rig
    const hemi = new THREE.HemisphereLight(isDark ? '#93C5FD' : '#FFFFFF', isDark ? '#0F172A' : '#CBD5E1', isDark ? 0.95 : 1.15);
    scene.add(hemi);

    const key = new THREE.DirectionalLight('#FFFFFF', isDark ? 1.8 : 1.6);
    key.position.set(14, 22, 18);
    key.castShadow = !isSoftwareGl;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 4;
    key.shadow.camera.far = 65;
    key.shadow.camera.left = -26;
    key.shadow.camera.right = 26;
    key.shadow.camera.top = 18;
    key.shadow.camera.bottom = -18;
    scene.add(key);

    const rim = new THREE.DirectionalLight('#38BDF8', isDark ? 0.95 : 0.45);
    rim.position.set(-18, 10, -14);
    scene.add(rim);

    // Subtle ground datum plane & horizon grid
    const groundGeo = new THREE.PlaneGeometry(110, 80);
    const groundMat = new THREE.MeshStandardMaterial({
      color: isDark ? '#0B1120' : '#E8EEF6',
      roughness: 0.92,
      metalness: 0.05,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -2.2;
    ground.receiveShadow = !isSoftwareGl;
    scene.add(ground);

    const grid = new THREE.GridHelper(64, 32, isDark ? '#1E293B' : '#CBD5E1', isDark ? '#131C2E' : '#DCE4EF');
    grid.position.y = -2.18;
    scene.add(grid);

    // Live traveler pulse along the t axis
    const pulseGroup = new THREE.Group();
    const pulseCoreMat = new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      emissive: '#0EA5E9',
      emissiveIntensity: 1.4,
      roughness: 0.18,
      metalness: 0.6,
    });
    const pulseCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 1), pulseCoreMat);
    const pulseCollar = new THREE.Mesh(
      new THREE.TorusGeometry(0.52, 0.055, 12, 32),
      new THREE.MeshStandardMaterial({ color: '#E0F2FE', roughness: 0.25, metalness: 0.85 })
    );
    pulseCollar.rotation.x = Math.PI / 2;
    pulseGroup.add(pulseCore, pulseCollar);
    scene.add(pulseGroup);

    const chaptersGroup = new THREE.Group();
    scene.add(chaptersGroup);

    renderer.setSize(width, height, false);

    // Camera transition goal (user drag cancels auto-glide immediately)
    let goalPos: THREE.Vector3 | null = null;
    let goalTarget: THREE.Vector3 | null = null;
    let rafId: number | null = null;
    let renderScheduled = false;
    let disposed = false;

    const applyVisualState = () => {
      const ctx = sceneCtxRef.current;
      if (!ctx) return;
      const cur = stateRef.current.sample;

      ctx.pulseGroup.position.set(cur.pulseX, cur.pulseY - 0.68, cur.pulseZ);
      ctx.pulseGroup.rotation.y = cur.t * 1.15;

      for (const v of ctx.visuals) {
        const dist = Math.abs(cur.t - v.t);
        const isCurrent = dist < 0.55;
        const isPast = v.t < cur.t - 0.45;
        const focus = Math.max(0, 1 - dist / 1.4);

        const targetLift = isCurrent ? 0.34 * focus : isPast ? 0.0 : -0.14;
        v.group.position.y = v.baseY + targetLift;

        v.deckMat.opacity = isCurrent ? 0.96 : isPast ? 0.78 : 0.42;
        v.deckMat.emissiveIntensity = isCurrent ? 0.26 * focus : isPast ? 0.06 : 0.0;
        v.ringMat.emissiveIntensity = isCurrent ? 1.15 : isPast ? 0.38 : 0.12;
        v.haloMesh.visible = isCurrent;
        v.beaconGroup.rotation.y = cur.t * 0.45 + v.t * 0.7;

        for (const tm of v.tokenMats) {
          tm.emissiveIntensity = isCurrent ? 0.52 : isPast ? 0.15 : 0.04;
          tm.opacity = isCurrent ? 1.0 : isPast ? 0.85 : 0.5;
        }
      }
    };

    const drawFrame = () => {
      renderScheduled = false;
      if (disposed) return;

      let needsMore = false;
      if (goalPos && goalTarget) {
        const alpha = isSoftwareGl ? 1.0 : 0.14;
        camera.position.lerp(goalPos, alpha);
        controls.target.lerp(goalTarget, alpha);
        if (camera.position.distanceTo(goalPos) < 0.04 && controls.target.distanceTo(goalTarget) < 0.04) {
          camera.position.copy(goalPos);
          controls.target.copy(goalTarget);
          goalPos = null;
          goalTarget = null;
        } else {
          needsMore = true;
        }
      }

      if (controls.enableDamping) {
        controls.update();
      } else {
        controls.update();
      }

      applyVisualState();
      renderer.render(scene, camera);

      if (needsMore) {
        scheduleRender();
      }
    };

    const scheduleRender = () => {
      if (disposed || renderScheduled) return;
      renderScheduled = true;
      rafId = window.requestAnimationFrame(drawFrame);
    };

    const updateCameraGoal = (pos: [number, number, number], target: [number, number, number]) => {
      goalPos = new THREE.Vector3(...pos);
      goalTarget = new THREE.Vector3(...target);
      scheduleRender();
    };

    const cancelGlide = () => {
      goalPos = null;
      goalTarget = null;
    };
    controls.addEventListener('start', cancelGlide);
    controls.addEventListener('change', scheduleRender);

    // Raycasting click-to-jump to any chapter plinth along ()
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const ctx = sceneCtxRef.current;
      if (!ctx) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(ctx.pickables, true);
      if (hits.length > 0) {
        let obj: THREE.Object3D | null = hits[0].object;
        while (obj) {
          if (typeof obj.userData.chapterT === 'number') {
            onSelectRef.current(obj.userData.chapterT);
            return;
          }
          obj = obj.parent;
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry || disposed) return;
      const w = Math.max(Math.floor(entry.contentRect.width), 200);
      const h = Math.max(Math.floor(entry.contentRect.height), 220);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      scheduleRender();
    });
    ro.observe(host);

    sceneCtxRef.current = {
      renderer,
      scene,
      camera,
      controls,
      chaptersGroup,
      visuals: [],
      pickables: [],
      pulseGroup,
      pulseCoreMat,
      groundMat,
      grid,
      hemi,
      rim,
      requestRender: scheduleRender,
      updateCameraGoal,
      applyVisualState,
      isSoftwareGl,
    };

    scheduleRender();

    return () => {
      disposed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener('start', cancelGlide);
      controls.removeEventListener('change', scheduleRender);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      disposeTree(chaptersGroup);
      groundGeo.dispose();
      groundMat.dispose();
      disposeTree(pulseGroup);
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
      sceneCtxRef.current = null;
    };
  }, []);

  // Update theme colors smoothly when user switches light/dark mode
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    const isDark = theme === 'dark';
    const bgHex = isDark ? '#090E18' : '#F4F7FB';
    ctx.scene.background = new THREE.Color(bgHex);
    ctx.scene.fog = new THREE.Fog(bgHex, 46, 98);
    ctx.groundMat.color.set(isDark ? '#0B1120' : '#E8EEF6');
    ctx.hemi.color.set(isDark ? '#93C5FD' : '#FFFFFF');
    ctx.hemi.groundColor.set(isDark ? '#0F172A' : '#CBD5E1');
    ctx.hemi.intensity = isDark ? 0.95 : 1.15;
    ctx.rim.intensity = isDark ? 0.95 : 0.45;
    const gridMat = ctx.grid.material;
    const gridMats = Array.isArray(gridMat) ? gridMat : [gridMat];
    gridMats.forEach((m, idx) => {
      const lm = m as THREE.LineBasicMaterial;
      lm.color?.set(isDark ? (idx === 0 ? '#243248' : '#152033') : idx === 0 ? '#CBD5E1' : '#DCE4EF');
    });
    ctx.renderer.toneMappingExposure = isDark ? 1.08 : 1.04;
    ctx.requestRender();
  }, [theme]);

  // Rebuild 3D+t chapter plinths, () portal rings, return loop tube, and live artifact tokens
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    const isDark = theme === 'dark';
    const maxAniso = ctx.renderer.capabilities.getMaxAnisotropy();

    while (ctx.chaptersGroup.children.length > 0) {
      const child = ctx.chaptersGroup.children[0];
      disposeTree(child);
      ctx.chaptersGroup.remove(child);
    }
    ctx.visuals = [];
    ctx.pickables = [];

    const first = timeline.chapters[0];
    const last = timeline.chapters[timeline.chapters.length - 1];

    // Forward time-axis spine curve along t = 0 .. 6
    const spinePts = timeline.chapters.map(
      (c) => new THREE.Vector3(c.worldX, c.worldY - 0.68, c.worldZ)
    );
    const spineCurve = new THREE.CatmullRomCurve3(spinePts);
    const spineTube = new THREE.Mesh(
      new THREE.TubeGeometry(spineCurve, 72, 0.085, 10, false),
      new THREE.MeshStandardMaterial({
        color: isDark ? '#334155' : '#94A3B8',
        roughness: 0.32,
        metalness: 0.8,
      })
    );
    ctx.chaptersGroup.add(spineTube);

    // Return loop arch connecting t=6 back to t=0 across ()
    const loopPts = [
      new THREE.Vector3(last.worldX + 2.3, last.worldY + 0.7, 0),
      new THREE.Vector3(last.worldX + 3.2, last.worldY + 3.4, -2.5),
      new THREE.Vector3(0, 6.2, -5.0),
      new THREE.Vector3(first.worldX - 3.2, first.worldY + 3.4, -2.5),
      new THREE.Vector3(first.worldX - 2.3, first.worldY + 0.7, 0),
    ];
    const loopCurve = new THREE.CatmullRomCurve3(loopPts);
    const loopTube = new THREE.Mesh(
      new THREE.TubeGeometry(loopCurve, 80, 0.06, 10, false),
      new THREE.MeshStandardMaterial({
        color: '#38BDF8',
        emissive: '#0284C7',
        emissiveIntensity: 0.35,
        roughness: 0.25,
        metalness: 0.75,
        transparent: true,
        opacity: isDark ? 0.62 : 0.48,
      })
    );
    ctx.chaptersGroup.add(loopTube);

    // Composite () Portal Rings framing origin (t=0) and closure (t=6)
    const addPortalRing = (x: number, y: number, colorHex: string, chapterT: number) => {
      const portal = new THREE.Group();
      portal.position.set(x, y + 0.8, 0);
      portal.userData.chapterT = chapterT;

      const outer = new THREE.Mesh(
        new THREE.TorusGeometry(2.55, 0.11, 16, 48),
        new THREE.MeshStandardMaterial({
          color: colorHex,
          emissive: colorHex,
          emissiveIntensity: 0.32,
          roughness: 0.22,
          metalness: 0.85,
        })
      );
      const inner = new THREE.Mesh(
        new THREE.TorusGeometry(2.15, 0.035, 12, 48),
        new THREE.MeshStandardMaterial({
          color: isDark ? '#E2E8F0' : '#334155',
          roughness: 0.3,
          metalness: 0.9,
        })
      );
      portal.rotation.y = Math.PI / 2;
      portal.add(outer, inner);
      ctx.chaptersGroup.add(portal);
      ctx.pickables.push(portal);
    };
    addPortalRing(first.worldX - 2.35, first.worldY, '#38BDF8', 0);
    addPortalRing(last.worldX + 2.35, last.worldY, '#6366F1', 6);

    // Build the 7 chapter architectural plinths along t
    for (const ch of timeline.chapters) {
      const group = new THREE.Group();
      group.position.set(ch.worldX, ch.worldY, ch.worldZ);
      group.userData.chapterT = ch.t;

      // Support pillar grounded cleanly to datum plane
      const pillarHeight = Math.max(0.4, ch.worldY + 2.2 - 0.18);
      const pillar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.22, pillarHeight, 12),
        new THREE.MeshStandardMaterial({
          color: isDark ? '#1E293B' : '#CBD5E1',
          roughness: 0.48,
          metalness: 0.65,
        })
      );
      pillar.position.y = -0.18 - pillarHeight / 2;
      group.add(pillar);

      // Base collar on ground
      const foot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.48, 0.56, 0.14, 16),
        new THREE.MeshStandardMaterial({
          color: isDark ? '#0F172A' : '#94A3B8',
          roughness: 0.5,
          metalness: 0.7,
        })
      );
      foot.position.y = -ch.worldY - 2.13;
      group.add(foot);

      // Primary epoch deck plate
      const deckTex = makeDeckTexture(ch.accentHex, isDark, maxAniso);
      const deckMat = new THREE.MeshPhysicalMaterial({
        map: deckTex,
        color: isDark ? '#CBD5E1' : '#FFFFFF',
        emissive: new THREE.Color(ch.accentHex),
        emissiveIntensity: 0.08,
        roughness: 0.28,
        metalness: 0.15,
        transparent: true,
        opacity: 0.85,
        clearcoat: 0.35,
      });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.24, 3.2), deckMat);
      deck.castShadow = !ctx.isSoftwareGl;
      deck.receiveShadow = !ctx.isSoftwareGl;
      group.add(deck);

      // Brushed perimeter trim ring
      const ringMat = new THREE.MeshStandardMaterial({
        color: ch.accentHex,
        emissive: ch.accentHex,
        emissiveIntensity: 0.3,
        roughness: 0.22,
        metalness: 0.82,
      });
      const trim = new THREE.Mesh(new THREE.BoxGeometry(3.94, 0.06, 3.34), ringMat);
      trim.position.y = -0.1;
      group.add(trim);

      // Active focus halo around the plinth
      const haloMesh = new THREE.Mesh(
        new THREE.TorusGeometry(2.55, 0.055, 10, 48),
        new THREE.MeshStandardMaterial({
          color: ch.accentHex,
          emissive: ch.accentHex,
          emissiveIntensity: 1.0,
          roughness: 0.2,
          metalness: 0.5,
        })
      );
      haloMesh.rotation.x = Math.PI / 2;
      haloMesh.position.y = -0.22;
      haloMesh.visible = false;
      group.add(haloMesh);

      // Crisp floating header plate
      const plateTex = makePlateTexture(ch.symbol, ch.shortTitle, ch.t, ch.accentHex, isDark, maxAniso);
      const plate = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4, 1.02),
        new THREE.MeshBasicMaterial({ map: plateTex, transparent: true, side: THREE.DoubleSide, fog: false })
      );
      plate.position.set(0, 1.95, -1.25);
      group.add(plate);

      // Live Artifact Tokens resting cleanly on the epoch deck
      const beaconGroup = new THREE.Group();
      const tokenMats: THREE.MeshStandardMaterial[] = [];

      for (const tok of ch.artifacts) {
        const mat = new THREE.MeshStandardMaterial({
          color: tok.accentHex,
          emissive: tok.accentHex,
          emissiveIntensity: 0.22,
          roughness: tok.kind === 'factum' ? 0.65 : 0.24,
          metalness: tok.kind === 'bundle' ? 0.72 : 0.35,
          transparent: true,
          opacity: 0.9,
        });
        tokenMats.push(mat);

        const geo =
          tok.kind === 'seed'
            ? new THREE.TorusGeometry(0.42, 0.13, 14, 32)
            : tok.kind === 'widget'
              ? new THREE.BoxGeometry(0.62, 0.42, 0.22)
              : tok.kind === 'handler'
                ? new THREE.OctahedronGeometry(0.32, 0)
                : tok.kind === 'op'
                  ? new THREE.CylinderGeometry(0.24, 0.28, 0.52, 6)
                  : tok.kind === 'datum'
                    ? new THREE.SphereGeometry(0.28, 16, 12)
                    : tok.kind === 'factum'
                      ? new THREE.BoxGeometry(0.42, 0.42, 0.42)
                      : new THREE.DodecahedronGeometry(0.36, 0);

        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(tok.localPos[0], tok.localPos[1], tok.localPos[2]);
        mesh.castShadow = !ctx.isSoftwareGl;
        beaconGroup.add(mesh);
      }

      group.add(beaconGroup);
      ctx.chaptersGroup.add(group);
      ctx.pickables.push(group);

      ctx.visuals.push({
        t: ch.t,
        group,
        deckMat,
        ringMat,
        haloMesh,
        beaconGroup,
        tokenMats,
        baseY: ch.worldY,
      });
    }

    ctx.applyVisualState();
    ctx.requestRender();
  }, [timeline, theme]);

  // Update visual reveal state & camera follow as t changes
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    ctx.applyVisualState();

    if (cameraMode === 'follow') {
      ctx.updateCameraGoal(sample.cameraPos, sample.cameraTarget);
    } else {
      ctx.requestRender();
    }
  }, [sample, cameraMode]);

  // Switch camera explicitly when camera mode button changes
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    if (cameraMode === 'overview') {
      ctx.updateCameraGoal(OVERVIEW_POS, OVERVIEW_TARGET);
    } else if (cameraMode === 'top') {
      ctx.updateCameraGoal(TOP_POS, TOP_TARGET);
    } else {
      ctx.updateCameraGoal(stateRef.current.sample.cameraPos, stateRef.current.sample.cameraTarget);
    }
  }, [cameraMode]);

  return (
    <div
      ref={containerRef}
      aria-label="Interactive 3D+t narrative timeline across ()"
      className="relative h-full w-full cursor-grab overflow-hidden active:cursor-grabbing"
    />
  );
}
