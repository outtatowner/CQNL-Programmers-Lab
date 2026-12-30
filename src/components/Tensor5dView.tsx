import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Download,
  Layers,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  exportTraceManifestJson,
  TENSOR_DIMENSIONS,
  traceLineage,
  type Tensor5dGraph,
  type TensorDimKey,
  type TensorNode,
  type TensorPolarity,
} from '../engine/tensor_5d';

export interface Tensor5dViewProps {
  graph: Tensor5dGraph;
  theme: 'light' | 'dark';
  onOpenStage: (tab: 'idea' | 'wysiwyg' | 'handlers' | 'logic' | 'datastore' | 'package') => void;
  onQuickSeedTemplate: (templateId: 'thermostat' | 'calculator' | 'sensor_hud') => void;
  onDownloadFlashZip: () => void;
}

type CameraPresetId = 'iso' | 'top' | 'spine' | 'deploy';
type PolarityFilter = 'all' | 'datum' | 'factum';

interface CameraPreset {
  id: CameraPresetId;
  label: string;
  position: [number, number, number];
  target: [number, number, number];
}

const CAMERA_PRESETS: ReadonlyArray<CameraPreset> = [
  { id: 'iso', label: 'Isometric', position: [17.5, 5.0, 23.2], target: [0, -1.75, 0] },
  { id: 'top', label: 'Top Tensor', position: [0.2, 21.5, 7.5], target: [0, 0.0, 0] },
  { id: 'spine', label: 'Spine Side', position: [21.5, -0.8, 0.4], target: [0, -1.4, 0] },
  { id: 'deploy', label: 'Deploy Focus', position: [10.5, -2.2, 12.2], target: [0, -3.6, 0] },
];

function detectSoftwareGl(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const rStr = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '').toLowerCase();
      if (/swiftshader|llvmpipe|software|mesa offscreen|subzero/.test(rStr)) return true;
    }
    const baseStr = String(gl.getParameter(gl.RENDERER) ?? '').toLowerCase();
    return /swiftshader|llvmpipe|software/.test(baseStr);
  } catch {
    return false;
  }
}

function makeTextPlateTexture(
  text: string,
  subtext: string,
  accentHex: string,
  isDark: boolean,
  maxAnisotropy: number,
  width = 320,
  height = 76
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = isDark ? 'rgba(11, 17, 30, 0.94)' : 'rgba(255, 255, 255, 0.96)';
  const r = 10;
  ctx.beginPath();
  ctx.roundRect(2, 2, width - 4, height - 4, r);
  ctx.fill();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Left color bar
  ctx.fillStyle = accentHex;
  ctx.fillRect(10, 14, 6, height - 28);

  ctx.fillStyle = isDark ? '#F8FAFC' : '#0F172A';
  ctx.font = '700 24px "JetBrains Mono", ui-monospace, monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.slice(0, 22), 24, subtext ? height * 0.37 : height * 0.5);

  if (subtext) {
    ctx.fillStyle = isDark ? '#CBD5E1' : '#334155';
    ctx.font = '600 16px "DM Sans", system-ui, sans-serif';
    ctx.fillText(subtext.slice(0, 28), 24, height * 0.72);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function makeDeckGridTexture(isDark: boolean, accentHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isDark ? '#0D1424' : '#E8EEF5';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(51, 65, 85, 0.12)';
  ctx.lineWidth = 1;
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
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, size - 4, size - 4);
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1.4);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = mesh.material;
    if (Array.isArray(mat)) {
      mat.forEach((m) => {
        const std = m as THREE.MeshStandardMaterial & { map?: THREE.Texture | null };
        if (std.map) std.map.dispose();
        m.dispose();
      });
    } else if (mat) {
      const std = mat as THREE.MeshStandardMaterial & { map?: THREE.Texture | null };
      if (std.map) std.map.dispose();
      const spriteMat = mat as THREE.SpriteMaterial;
      if (spriteMat.map && spriteMat.map !== std.map) spriteMat.map.dispose();
      mat.dispose();
    }
  });
}

function dimKeyToIdeTab(key: TensorDimKey): 'idea' | 'wysiwyg' | 'handlers' | 'logic' | 'datastore' | 'package' {
  switch (key) {
    case 'idea':
      return 'idea';
    case 'qt':
      return 'wysiwyg';
    case 'lisp':
      return 'handlers';
    case 'asm':
      return 'logic';
    case 'db6nf':
      return 'datastore';
    case 'deploy':
      return 'package';
  }
}

function polarityColorHex(polarity: TensorPolarity, isDark: boolean): number {
  if (polarity === 'datum') return isDark ? 0x22d3ee : 0x0891b2;
  if (polarity === 'factum') return isDark ? 0xf59e0b : 0xd97706;
  return isDark ? 0x94a3b8 : 0x64748b;
}

interface SceneRefs {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  rootGroup: THREE.Group;
  strataGroups: THREE.Group[];
  nodeMeshes: Map<string, { group: THREE.Group; materials: THREE.MeshStandardMaterial[]; sprite?: THREE.Sprite; dim: number; baseX: number; baseY: number; baseZ: number }>;
  edgeEntries: Array<{ mesh: THREE.Mesh; material: THREE.MeshStandardMaterial; id: string; from: string; to: string; polarity: TensorPolarity }>;
  hitProxies: THREE.Mesh[];
  spineCols: THREE.Mesh[];
  envTex: THREE.Texture;
  isSoftwareGl: boolean;
  requestRender: () => void;
  targetCamPos: THREE.Vector3;
  targetLookAt: THREE.Vector3;
  camTransitioning: boolean;
  currentExplode: number;
  targetExplode: number;
}

export function Tensor5dView({
  graph,
  theme,
  onOpenStage,
  onQuickSeedTemplate,
  onDownloadFlashZip,
}: Tensor5dViewProps) {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRefs = useRef<SceneRefs | null>(null);

  const [selectedNodeId, setSelectedNodeId] = useState<string>('idea:root');
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);
  const [polarityFilter, setPolarityFilter] = useState<PolarityFilter>('all');
  const [explodeScale, setExplodeScale] = useState<number>(1.0);
  const [activePreset, setActivePreset] = useState<CameraPresetId>('iso');
  const [dockOpen, setDockOpen] = useState<boolean>(true);
  const [contextLost, setContextLost] = useState<boolean>(false);
  const [webglUnavailable, setWebglUnavailable] = useState<boolean>(false);

  const onSelectNodeRef = useRef<(id: string) => void>(() => {});
  onSelectNodeRef.current = (id: string) => setSelectedNodeId(id);

  // Keep valid selection when graph updates
  useEffect(() => {
    if (!graph.nodes.some((n) => n.id === selectedNodeId)) {
      setSelectedNodeId(graph.nodes[0]?.id ?? 'idea:root');
    }
  }, [graph, selectedNodeId]);

  const lineage = useMemo(
    () => traceLineage(graph, selectedNodeId),
    [graph, selectedNodeId]
  );

  const selectedNode: TensorNode | undefined = useMemo(
    () => graph.nodes.find((n) => n.id === selectedNodeId) ?? graph.nodes[0],
    [graph, selectedNodeId]
  );

  const handleDownloadManifest = useCallback(() => {
    const json = exportTraceManifestJson(graph);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trace_5d_${graph.appName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'empty'}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [graph]);

  const applyCameraPreset = useCallback((presetId: CameraPresetId) => {
    const preset = CAMERA_PRESETS.find((p) => p.id === presetId) ?? CAMERA_PRESETS[0];
    setActivePreset(presetId);
    const s = sceneRefs.current;
    if (!s) return;
    if (s.isSoftwareGl) {
      s.camera.position.set(...preset.position);
      s.controls.target.set(...preset.target);
      s.controls.update();
      s.camTransitioning = false;
      s.requestRender();
    } else {
      s.targetCamPos.set(...preset.position);
      s.targetLookAt.set(...preset.target);
      s.camTransitioning = true;
      s.requestRender();
    }
  }, []);

  // Keyboard shortcut: H toggles controls dock, R resets camera
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (ev.key === 'h' || ev.key === 'H') {
        setDockOpen((o) => !o);
      } else if (ev.key === 'r' || ev.key === 'R') {
        applyCameraPreset('iso');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [applyCameraPreset]);

  // 1. Initialize Three.js WebGLRenderer, Scene, Lights, RoomEnvironment ONCE
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    const isSoftwareGl = detectSoftwareGl(renderer);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(300, container.clientWidth);
    const height = Math.max(360, container.clientHeight);
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.2, 120);
    camera.position.set(17.5, 5.0, 23.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, -1.75, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 6.5;
    controls.maxDistance = 42;
    controls.maxPolarAngle = Math.PI * 0.62;
    controls.update();

    // Three-point + cool/warm contrast lighting
    const hemi = new THREE.HemisphereLight(0xbae6fd, 0x334155, 0.9);
    hemi.name = 'hemiLight';
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.85);
    keyLight.position.set(14, 22, 16);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 4;
      keyLight.shadow.camera.far = 55;
      keyLight.shadow.camera.left = -12;
      keyLight.shadow.camera.right = 12;
      keyLight.shadow.camera.top = 12;
      keyLight.shadow.camera.bottom = -12;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.65);
    rimLight.position.set(-14, 8, -16);
    scene.add(rimLight);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    let rafId: number | null = null;
    let disposed = false;
    let lastTime = performance.now();

    const refs: SceneRefs = {
      renderer,
      scene,
      camera,
      controls,
      rootGroup,
      strataGroups: [],
      nodeMeshes: new Map(),
      edgeEntries: [],
      hitProxies: [],
      spineCols: [],
      envTex,
      isSoftwareGl,
      requestRender: () => {},
      targetCamPos: camera.position.clone(),
      targetLookAt: controls.target.clone(),
      camTransitioning: false,
      currentExplode: 1.0,
      targetExplode: 1.0,
    };

    const drawFrame = () => {
      rafId = null;
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      let needsMore = false;

      if (Math.abs(refs.currentExplode - refs.targetExplode) > 0.002) {
        refs.currentExplode = isSoftwareGl
          ? refs.targetExplode
          : THREE.MathUtils.damp(refs.currentExplode, refs.targetExplode, 7, dt);
        applyExplodePositions(refs);
        needsMore = Math.abs(refs.currentExplode - refs.targetExplode) > 0.002;
      }

      if (refs.camTransitioning) {
        camera.position.x = THREE.MathUtils.damp(camera.position.x, refs.targetCamPos.x, 6, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, refs.targetCamPos.y, 6, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, refs.targetCamPos.z, 6, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, refs.targetLookAt.x, 6, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, refs.targetLookAt.y, 6, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, refs.targetLookAt.z, 6, dt);
        controls.update();
        if (
          camera.position.distanceTo(refs.targetCamPos) < 0.05 &&
          controls.target.distanceTo(refs.targetLookAt) < 0.05
        ) {
          refs.camTransitioning = false;
        } else {
          needsMore = true;
        }
      } else if (controls.enableDamping) {
        controls.update();
      }

      renderer.render(scene, camera);
      if (needsMore && !disposed) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    const requestRender = () => {
      if (disposed || rafId !== null) return;
      rafId = requestAnimationFrame(drawFrame);
    };
    refs.requestRender = requestRender;
    sceneRefs.current = refs;

    controls.addEventListener('change', () => {
      requestRender();
    });
    controls.addEventListener('start', () => {
      refs.camTransitioning = false;
    });

    // Raycasting for node selection & hover
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const updatePointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    const onPointerUp = (ev: PointerEvent) => {
      const dx = ev.clientX - pointerDownPos.x;
      const dy = ev.clientY - pointerDownPos.y;
      if (Math.hypot(dx, dy) > 6) return; // ignore drag orbits
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(refs.hitProxies, false);
      if (hits.length > 0) {
        const nid = hits[0].object.userData.nodeId as string | undefined;
        if (nid) {
          onSelectNodeRef.current(nid);
        }
      }
    };

    let lastHover = 0;
    const onPointerMove = (ev: PointerEvent) => {
      const now = performance.now();
      if (now - lastHover < 60) return;
      lastHover = now;
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(refs.hitProxies, false);
      if (hits.length > 0) {
        const lbl = hits[0].object.userData.label as string | undefined;
        renderer.domElement.style.cursor = 'pointer';
        setHoveredLabel(lbl ?? null);
      } else {
        renderer.domElement.style.cursor = 'grab';
        setHoveredLabel(null);
      }
    };

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setContextLost(true);
    };
    const onContextRestored = () => {
      setContextLost(false);
      requestRender();
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const ro = new ResizeObserver(() => {
      if (disposed) return;
      const w = Math.max(260, container.clientWidth);
      const h = Math.max(300, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    return () => {
      disposed = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      controls.dispose();
      disposeObject3D(rootGroup);
      envTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneRefs.current = null;
    };
  }, []);

  // 2. Rebuild 3D geometry whenever graph or theme changes (reusing single WebGLRenderer)
  useEffect(() => {
    const s = sceneRefs.current;
    if (!s) return;

    const isDark = theme === 'dark';
    const bgHex = isDark ? 0x070b14 : 0xeef2f7;
    s.scene.background = new THREE.Color(bgHex);
    s.scene.fog = new THREE.FogExp2(bgHex, isDark ? 0.0155 : 0.0135);

    const maxAniso = s.renderer.capabilities.getMaxAnisotropy();

    // Clear previous meshes cleanly
    while (s.rootGroup.children.length > 0) {
      const child = s.rootGroup.children[0];
      disposeObject3D(child);
      s.rootGroup.remove(child);
    }
    s.strataGroups = [];
    s.nodeMeshes.clear();
    s.edgeEntries = [];
    s.hitProxies = [];
    s.spineCols = [];

    const plateW = 12.6;
    const plateD = 4.9;

    // Grounded architectural stage floor below Deploy layer
    const floorY = -7.6;
    const floorGeo = new THREE.PlaneGeometry(58, 58, 1, 1);
    const floorMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x0b1220 : 0xdde5ef,
      roughness: 0.92,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.y = floorY;
    floorMesh.receiveShadow = !s.isSoftwareGl;
    s.rootGroup.add(floorMesh);

    const stageGrid = new THREE.GridHelper(
      42,
      28,
      isDark ? 0x1e293b : 0x94a3b8,
      isDark ? 0x111a2d : 0xcbd5e1
    );
    stageGrid.position.y = floorY + 0.02;
    s.rootGroup.add(stageGrid);

    // Subtle soft radial contact shadow disc under the tensor tower
    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(7.8, 32),
      new THREE.MeshBasicMaterial({
        color: isDark ? 0x020617 : 0x64748b,
        transparent: true,
        opacity: isDark ? 0.5 : 0.14,
        depthWrite: false,
      })
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = floorY + 0.035;
    s.rootGroup.add(shadowDisc);

    // 4 Corner structural tensor spine columns
    const colGeo = new THREE.CylinderGeometry(0.065, 0.065, 11.4, 10);
    const colMat = new THREE.MeshStandardMaterial({
      color: isDark ? 0x334155 : 0x64748b,
      roughness: 0.38,
      metalness: 0.72,
    });
    const corners: Array<[number, number]> = [
      [-plateW / 2, -plateD / 2],
      [plateW / 2, -plateD / 2],
      [-plateW / 2, plateD / 2],
      [plateW / 2, plateD / 2],
    ];
    for (const [cx, cz] of corners) {
      const col = new THREE.Mesh(colGeo, colMat);
      col.position.set(cx, 0, cz);
      s.spineCols.push(col);
      s.rootGroup.add(col);
    }

    // 6 Composite Multi-Part Tensor Layer Strata Plates
    const railXGeo = new THREE.BoxGeometry(plateW + 0.14, 0.09, 0.12);
    const railZGeo = new THREE.BoxGeometry(0.12, 0.09, plateD + 0.14);
    const studGeo = new THREE.CylinderGeometry(0.13, 0.15, 0.16, 12);

    TENSOR_DIMENSIONS.forEach((dim) => {
      const g = new THREE.Group();
      g.userData.baseY = dim.baseY;
      g.position.set(0, dim.baseY * s.currentExplode, 0);

      const accent = new THREE.Color(dim.colorHex);
      const deckTex = makeDeckGridTexture(isDark, dim.colorHex, maxAniso);
      const deckMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: deckTex,
        roughness: 0.78,
        metalness: 0.08,
        transparent: true,
        opacity: isDark ? 0.44 : 0.56,
        depthWrite: false,
      });
      const deck = new THREE.Mesh(new THREE.BoxGeometry(plateW, 0.04, plateD), deckMat);
      deck.position.y = -0.36;
      g.add(deck);

      const railMat = new THREE.MeshStandardMaterial({
        color: accent,
        roughness: 0.34,
        metalness: 0.62,
      });
      const frontRail = new THREE.Mesh(railXGeo, railMat);
      frontRail.position.set(0, -0.36, plateD / 2);
      const backRail = new THREE.Mesh(railXGeo, railMat);
      backRail.position.set(0, -0.36, -plateD / 2);
      const leftRail = new THREE.Mesh(railZGeo, railMat);
      leftRail.position.set(-plateW / 2, -0.36, 0);
      const rightRail = new THREE.Mesh(railZGeo, railMat);
      rightRail.position.set(plateW / 2, -0.36, 0);
      g.add(frontRail, backRail, leftRail, rightRail);

      // Corner anchor collars
      const studMat = new THREE.MeshStandardMaterial({
        color: isDark ? 0x64748b : 0x334155,
        roughness: 0.28,
        metalness: 0.85,
      });
      for (const [cx, cz] of corners) {
        const stud = new THREE.Mesh(studGeo, studMat);
        stud.position.set(cx, -0.36, cz);
        g.add(stud);
      }

      // Layer badge plaque mounted at front-left
      const plaqueTex = makeTextPlateTexture(
        dim.axisCode,
        dim.shortLabel,
        dim.colorHex,
        isDark,
        maxAniso,
        240,
        66
      );
      const plaqueMat = new THREE.SpriteMaterial({
        map: plaqueTex,
        transparent: true,
        depthTest: false,
        toneMapped: false,
      });
      const plaque = new THREE.Sprite(plaqueMat);
      plaque.scale.set(2.55, 0.71, 1);
      plaque.position.set(-plateW / 2 - 1.45, -0.08, plateD / 2 - 0.15);
      plaque.renderOrder = 10;
      g.add(plaque);

      s.strataGroups.push(g);
      s.rootGroup.add(g);
    });

    // Composite Multi-Part Node Meshes (3–5 parts per node across silhouette scales)
    const socketGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.18, 10);
    const hitGeo = new THREE.SphereGeometry(0.68, 10, 8);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    const datumBodyGeo = new THREE.CylinderGeometry(0.36, 0.42, 0.34, 8);
    const datumRingGeo = new THREE.TorusGeometry(0.45, 0.055, 8, 16);
    const factumBaseGeo = new THREE.BoxGeometry(0.68, 0.26, 0.54);
    const factumCapGeo = new THREE.OctahedronGeometry(0.24, 0);
    const bridgeRingGeo = new THREE.TorusGeometry(0.42, 0.065, 10, 20);
    const bridgeCoreGeo = new THREE.SphereGeometry(0.22, 12, 10);

    for (const node of graph.nodes) {
      const dimMeta = TENSOR_DIMENSIONS[node.dim];
      const ng = new THREE.Group();
      const [bx, by, bz] = node.position;
      ng.position.set(bx, by * s.currentExplode, bz);

      const primaryColor = polarityColorHex(node.kind, isDark);
      const bodyMat = new THREE.MeshStandardMaterial({
        color: primaryColor,
        roughness: 0.68,
        metalness: 0.22,
        emissive: new THREE.Color(primaryColor),
        emissiveIntensity: isDark ? 0.12 : 0.05,
      });
      const accentMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(dimMeta.colorHex),
        roughness: 0.26,
        metalness: 0.72,
        emissive: new THREE.Color(dimMeta.colorHex),
        emissiveIntensity: isDark ? 0.18 : 0.08,
      });
      const metalMat = new THREE.MeshStandardMaterial({
        color: isDark ? 0xcbd5e1 : 0x334155,
        roughness: 0.24,
        metalness: 0.88,
      });

      if (node.kind === 'datum') {
        const body = new THREE.Mesh(datumBodyGeo, bodyMat);
        body.castShadow = !s.isSoftwareGl;
        const ring = new THREE.Mesh(datumRingGeo, accentMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.02;
        ng.add(body, ring);
      } else if (node.kind === 'factum') {
        const base = new THREE.Mesh(factumBaseGeo, bodyMat);
        base.castShadow = !s.isSoftwareGl;
        const cap = new THREE.Mesh(factumCapGeo, accentMat);
        cap.position.y = 0.28;
        ng.add(base, cap);
      } else {
        const ring = new THREE.Mesh(bridgeRingGeo, accentMat);
        ring.rotation.x = Math.PI / 2;
        const core = new THREE.Mesh(bridgeCoreGeo, bodyMat);
        core.castShadow = !s.isSoftwareGl;
        ng.add(ring, core);
      }

      // Top & bottom connector sockets (docking pins for spline paths)
      const topPin = new THREE.Mesh(socketGeo, metalMat);
      topPin.position.y = 0.28;
      const botPin = new THREE.Mesh(socketGeo, metalMat);
      botPin.position.y = -0.28;
      ng.add(topPin, botPin);

      // Node label sprite (only when concise graph or important nodes)
      const showLabel = graph.nodes.length <= 28 || node.dim === 0 || node.dim === 5 || node.isEmptyPlaceholder;
      let labelSprite: THREE.Sprite | undefined;
      if (showLabel) {
        const tex = makeTextPlateTexture(
          node.label,
          node.kind === 'bridge' ? 'unit' : node.kind,
          dimMeta.colorHex,
          isDark,
          maxAniso,
          310,
          64
        );
        const sMat = new THREE.SpriteMaterial({
          map: tex,
          transparent: true,
          depthTest: false,
          toneMapped: false,
        });
        labelSprite = new THREE.Sprite(sMat);
        labelSprite.scale.set(2.05, 0.43, 1);
        labelSprite.position.set(0, 0.64, 0.25);
        labelSprite.renderOrder = 8;
        ng.add(labelSprite);
      }

      // Simplified invisible hit proxy for fast raycasting
      const proxy = new THREE.Mesh(hitGeo, hitMat);
      proxy.userData.nodeId = node.id;
      proxy.userData.label = `${node.label} · ${node.subtitle}`;
      ng.add(proxy);
      s.hitProxies.push(proxy);

      s.nodeMeshes.set(node.id, {
        group: ng,
        materials: [bodyMat, accentMat, metalMat],
        sprite: labelSprite,
        dim: node.dim,
        baseX: bx,
        baseY: by,
        baseZ: bz,
      });
      s.rootGroup.add(ng);
    }

    // Build curved spline TubeGeometry code-paths between nodes
    const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
    for (const edge of graph.edges) {
      const fromN = nodeById.get(edge.from);
      const toN = nodeById.get(edge.to);
      if (!fromN || !toN) continue;

      const curve = buildEdgeCurve(fromN.position, toN.position, s.currentExplode);
      const tubeGeo = new THREE.TubeGeometry(curve, 14, 0.036, 6, false);
      const col = polarityColorHex(edge.polarity, isDark);
      const eMat = new THREE.MeshStandardMaterial({
        color: col,
        roughness: 0.35,
        metalness: 0.45,
        transparent: true,
        opacity: isDark ? 0.48 : 0.42,
        emissive: new THREE.Color(col),
        emissiveIntensity: 0.08,
      });
      const mesh = new THREE.Mesh(tubeGeo, eMat);
      s.edgeEntries.push({
        mesh,
        material: eMat,
        id: edge.id,
        from: edge.from,
        to: edge.to,
        polarity: edge.polarity,
      });
      s.rootGroup.add(mesh);
    }

    // Pre-warm shaders on GPU only (never on software WebGL)
    if (!s.isSoftwareGl) {
      s.renderer.compile(s.scene, s.camera);
    }
    s.requestRender();
  }, [graph, theme]);

  // 3. Apply selection lineage highlighting & polarity filter smoothly without rebuilding renderer
  useEffect(() => {
    const s = sceneRefs.current;
    if (!s) return;

    const isDark = theme === 'dark';
    const activeSet = new Set(lineage?.activeNodeIds ?? []);
    const activeEdgeSet = new Set(lineage?.activeEdgeIds ?? []);

    for (const node of graph.nodes) {
      const entry = s.nodeMeshes.get(node.id);
      if (!entry) continue;
      const matchesFilter = polarityFilter === 'all' || node.kind === polarityFilter || node.id === selectedNodeId;
      const inLineage = activeSet.size === 0 || activeSet.has(node.id);
      const isFocus = node.id === selectedNodeId;

      const dimOut = !matchesFilter || !inLineage;
      entry.materials.forEach((m, idx) => {
        m.transparent = dimOut;
        m.opacity = dimOut ? 0.2 : 1.0;
        if (idx === 0 || idx === 1) {
          m.emissiveIntensity = isFocus ? 0.72 : inLineage && matchesFilter ? (isDark ? 0.28 : 0.14) : 0.02;
        }
      });
      if (entry.sprite) {
        entry.sprite.material.opacity = isFocus ? 1.0 : dimOut ? 0.22 : 0.92;
      }
      const sc = isFocus ? 1.24 : inLineage && matchesFilter ? 1.0 : 0.86;
      entry.group.scale.set(sc, sc, sc);
    }

    for (const e of s.edgeEntries) {
      const matchesFilter = polarityFilter === 'all' || e.polarity === polarityFilter;
      const inTrace = activeEdgeSet.has(e.id);
      const bright = inTrace && matchesFilter;
      e.material.opacity = bright ? 0.95 : matchesFilter ? 0.18 : 0.05;
      e.material.emissiveIntensity = bright ? 0.85 : 0.02;
    }

    s.requestRender();
  }, [graph, lineage, polarityFilter, selectedNodeId, theme]);

  // 4. Drive exploded-layer separation smoothly
  useEffect(() => {
    const s = sceneRefs.current;
    if (!s) return;
    s.targetExplode = explodeScale;
    if (s.isSoftwareGl) {
      s.currentExplode = explodeScale;
      applyExplodePositions(s);
    }
    s.requestRender();
  }, [explodeScale]);

  return (
    <section
      className="relative flex w-full flex-col overflow-hidden rounded-md border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-[#070B14]"
      style={{ height: 'calc(100vh - 102px)', minHeight: '560px', maxHeight: '920px' }}
    >
      {/* Dedicated isolated WebGL canvas mount — sibling overlays never inside this div */}
      <div
        ref={canvasMountRef}
        data-testid="tensor-5d-canvas"
        data-node-count={graph.stats.totalNodes}
        data-edge-count={graph.stats.totalEdges}
        data-selected-node={selectedNodeId}
        data-empty-app={graph.isEmptyApp ? 'true' : 'false'}
        data-datum-count={graph.stats.datumCount}
        data-factum-count={graph.stats.factumCount}
        className="absolute inset-0 h-full w-full"
      />

      {/* Fallback when WebGL unavailable or context lost */}
      {(webglUnavailable || contextLost) && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-slate-900/95 p-6 text-center text-slate-100">
          <Layers className="h-8 w-8 text-sky-400" />
          <p className="font-display text-base font-semibold">
            {contextLost ? 'WebGL context interrupted' : '3D WebGL viewport unavailable'}
          </p>
          <p className="max-w-md text-xs text-slate-300">
            The 5D traceability manifest is still live ({graph.stats.totalNodes} nodes · {graph.stats.totalEdges} paths). Download the manifest JSON or flash ZIP below.
          </p>
        </div>
      )}

      {/* Minimal Top-Left Header Bar (solid/rgba — zero backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute left-3 top-3 z-10 flex max-w-[calc(100%-190px)] flex-wrap items-center gap-x-2.5 gap-y-1 rounded-md border border-slate-300/80 bg-white/92 px-3 py-1.5 text-xs text-slate-800 dark:border-slate-700/80 dark:bg-[#0B1120]/92 dark:text-slate-100">
        <span className="font-display font-semibold tracking-tight whitespace-nowrap">
          5D Code-Path Tensor
        </span>
        <span className="hidden font-mono text-[11px] text-slate-500 tabular-nums sm:inline dark:text-slate-400">
          {graph.appName} · {graph.stats.totalNodes} nodes · {graph.stats.totalEdges} paths · {graph.stats.datumCount} datum · {graph.stats.factumCount} factum · Seal {graph.manifestSealHex.slice(2, 8)}
        </span>
      </div>

      {/* Minimal Top-Right Controls Toggle & Export */}
      <div className="absolute right-3 top-3 z-10 flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleDownloadManifest}
          className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-300/80 bg-white/92 px-2.5 py-1.5 text-[11px] font-medium text-slate-800 hover:bg-white dark:border-slate-700/80 dark:bg-[#0B1120]/92 dark:text-slate-100 dark:hover:bg-[#11192D]"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Trace JSON</span>
        </button>

        <button
          type="button"
          onClick={() => setDockOpen((o) => !o)}
          className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-300/80 bg-white/92 px-2.5 py-1.5 text-[11px] font-medium text-slate-800 hover:bg-white dark:border-slate-700/80 dark:bg-[#0B1120]/92 dark:text-slate-100 dark:hover:bg-[#11192D]"
        >
          {dockOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          <span>{dockOpen ? 'Hide Controls' : 'Show Controls'}</span>
        </button>
      </div>

      {/* Subtle hover readout in top-center only when hovering a 3D node */}
      {hoveredLabel && (
        <div className="pointer-events-none absolute left-1/2 top-12 z-10 -translate-x-1/2 rounded border border-sky-400/50 bg-slate-950/92 px-2.5 py-1 font-mono text-[11px] text-sky-200">
          {hoveredLabel}
        </div>
      )}

      {/* Collapsible Bottom Control & Datum/Factum Lineage Dock (solid/rgba — zero backdrop-blur) */}
      {dockOpen && (
        <div className="absolute bottom-3 left-3 right-3 z-10 flex flex-col gap-2 rounded-lg border border-slate-300/85 bg-white/95 p-3 text-xs text-slate-800 dark:border-slate-700/85 dark:bg-[#0B1120]/95 dark:text-slate-100">
          {/* Controls Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-1.5">
              {CAMERA_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyCameraPreset(p.id)}
                  className={`whitespace-nowrap rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                    activePreset === p.id
                      ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {p.label}
                </button>
              ))}

              <span className="mx-1 hidden h-4 w-px bg-slate-300 sm:inline-block dark:bg-slate-700" />

              {(['all', 'datum', 'factum'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setPolarityFilter(f)}
                  className={`whitespace-nowrap rounded px-2 py-1 text-[11px] font-medium capitalize transition-colors ${
                    polarityFilter === f
                      ? f === 'datum'
                        ? 'bg-cyan-600 text-white dark:bg-cyan-500 dark:text-slate-950'
                        : f === 'factum'
                          ? 'bg-amber-600 text-white dark:bg-amber-500 dark:text-slate-950'
                          : 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700'
                  }`}
                >
                  {f === 'all' ? 'All Paths' : f === 'datum' ? 'Datum (Live)' : 'Factum (Sealed)'}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                <span>Explode</span>
                <input
                  type="range"
                  min={0.65}
                  max={1.65}
                  step={0.05}
                  value={explodeScale}
                  onChange={(e) => setExplodeScale(Number(e.target.value))}
                  aria-label="Explode 5D layers vertically"
                  className="w-24 accent-sky-600"
                />
                <span className="w-9 text-right tabular-nums">{explodeScale.toFixed(2)}×</span>
              </label>

              <button
                type="button"
                onClick={() => {
                  setPolarityFilter('all');
                  setExplodeScale(1.0);
                  setSelectedNodeId('idea:root');
                  applyCameraPreset('iso');
                }}
                className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {/* Lineage Trace Readout OR Empty-App Quick-Seed Actions */}
          <div className="grid gap-2.5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span
                  className={`font-mono text-[10px] font-semibold uppercase tracking-wide ${
                    selectedNode?.kind === 'datum'
                      ? 'text-cyan-700 dark:text-cyan-400'
                      : selectedNode?.kind === 'factum'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {selectedNode?.kind ?? 'bridge'} · {selectedNode ? TENSOR_DIMENSIONS[selectedNode.dim].axisCode : 'd0'}
                </span>
                <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {selectedNode?.label ?? 'Be <> ()'}
                </span>
                <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {selectedNode?.sourceRef} · CRC {selectedNode?.sealHex.slice(2, 10)}
                </span>
              </div>
              <p className="truncate text-[11px] text-slate-600 dark:text-slate-300">
                {selectedNode?.detail}
              </p>
              {lineage && (
                <div className="font-mono text-[10px] text-sky-700 dark:text-sky-400">
                  Trace ({lineage.upstreamIds.length} up · {lineage.downstreamIds.length} down): {lineage.pathSummary} · Trail Seal {lineage.lineageSealHex.slice(2, 8)}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-start gap-1.5 lg:justify-end">
              {graph.isEmptyApp ? (
                <>
                  <span className="mr-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Empty () app — seed to expand:
                  </span>
                  <button
                    type="button"
                    onClick={() => onQuickSeedTemplate('thermostat')}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>Load Thermostat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onQuickSeedTemplate('calculator')}
                    className="whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Load Calculator
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenStage('wysiwyg')}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <span>Design Qt&lt;T&gt;</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>
                </>
              ) : (
                <>
                  {selectedNode && (
                    <button
                      type="button"
                      onClick={() => onOpenStage(dimKeyToIdeTab(selectedNode.dimKey))}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <span>Open {TENSOR_DIMENSIONS[selectedNode.dim].shortLabel} Layer</span>
                      <ArrowRight className="h-3 w-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onDownloadFlashZip}
                    className="inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:text-slate-950 dark:hover:bg-indigo-400"
                  >
                    <Download className="h-3 w-3" />
                    <span>Export Traced ZIP</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function buildEdgeCurve(
  fromPos: [number, number, number],
  toPos: [number, number, number],
  explode: number
): THREE.CatmullRomCurve3 {
  const start = new THREE.Vector3(fromPos[0], fromPos[1] * explode - 0.28, fromPos[2]);
  const end = new THREE.Vector3(toPos[0], toPos[1] * explode + 0.28, toPos[2]);
  const midY = (start.y + end.y) * 0.5;
  const ctrl1 = new THREE.Vector3(start.x, midY + (start.y - end.y) * 0.12, start.z);
  const ctrl2 = new THREE.Vector3(end.x, midY - (start.y - end.y) * 0.12, end.z);
  return new THREE.CatmullRomCurve3([start, ctrl1, ctrl2, end]);
}

function applyExplodePositions(refs: SceneRefs): void {
  const ex = refs.currentExplode;
  for (const g of refs.strataGroups) {
    const baseY = g.userData.baseY as number;
    g.position.y = baseY * ex;
  }
  const colH = Math.max(8, 10.6 * ex + 0.8);
  for (const col of refs.spineCols) {
    col.scale.y = colH / 11.4;
  }
  const nodePosById = new Map<string, [number, number, number]>();
  for (const [id, entry] of refs.nodeMeshes.entries()) {
    entry.group.position.set(entry.baseX, entry.baseY * ex, entry.baseZ);
    nodePosById.set(id, [entry.baseX, entry.baseY, entry.baseZ]);
  }
  for (const e of refs.edgeEntries) {
    const fp = nodePosById.get(e.from);
    const tp = nodePosById.get(e.to);
    if (!fp || !tp) continue;
    const oldGeo = e.mesh.geometry;
    e.mesh.geometry = new THREE.TubeGeometry(buildEdgeCurve(fp, tp, ex), 14, 0.036, 6, false);
    oldGeo.dispose();
  }
}
