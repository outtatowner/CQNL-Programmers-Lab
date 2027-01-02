import * as THREE from 'three';
import type { QtElementClass } from '../engine/qt_wysiwyg';
import type { HolonBlockMeta } from '../engine/voxel_world';
import { getNativeBindingForQtClass } from '../engine/cqnl_native';
import { buildUniqueSensorBlockGroup } from './sensorBlockModels';

/**
 * Unique composite procedural 3D block designs for every UI `Qt<T>` element
 * class in `QT_ELEMENT_CATALOG` (plus fallback delegation to
 * `buildUniqueSensorBlockGroup` for hardware/network classes placed without a
 * specific `partId`).
 *
 * Every assembled `THREE.Group`:
 *   - Fits strictly inside `[-0.47, 0.47]^3` (max extent 0.94 inside a 1x1x1 voxel cell)
 *   - Uses 4–11 distinct silhouette parts across housing/bezel, hero interactive
 *     feature (keycap, slider thumb, dial knob, tab deck, chart ribs, calendar grid,
 *     color wheel, tree branches, etc.), and metallic/emissive accents
 *   - Uses shared cached geometries (`ownsGeo: false`) and marks unique materials
 *     `ownsMat: true` on the first mesh using each material so cleanup never double-frees.
 */

export type QtBlockArchetype =
  | 'label_plaque'
  | 'lineedit_slot'
  | 'lcd_bezel_7seg'
  | 'progress_trough'
  | 'frame_miter'
  | 'pixmap_frame'
  | 'push_button_cap'
  | 'tool_button_sq'
  | 'checkbox_tile'
  | 'radio_ring'
  | 'slider_fader'
  | 'dial_fluted'
  | 'spinbox_stepper'
  | 'dblspin_precision'
  | 'combobox_drop'
  | 'textedit_sheet'
  | 'datetime_clock'
  | 'groupbox_frame'
  | 'tabwidget_folder'
  | 'scrollarea_well'
  | 'splitter_dual'
  | 'stacked_deck'
  | 'listwidget_rows'
  | 'tablewidget_grid'
  | 'vbox_columns'
  | 'hbox_beams'
  | 'grid_lattice'
  | 'statusbar_rail'
  | 'menubar_strip'
  | 'toolbar_rack'
  | 'dialog_window'
  | 'messagebox_alert'
  | 'cmdlink_arrow'
  | 'dialogbox_trio'
  | 'buttongroup_seg'
  | 'toggleswitch_pill'
  | 'plaintext_mono'
  | 'fontcombo_glyph'
  | 'keyseq_keycap'
  | 'scrollbar_track'
  | 'timeedit_dial'
  | 'dateedit_page'
  | 'calendar_matrix'
  | 'colorpicker_wheel'
  | 'inputdialog_prompt'
  | 'filedialog_folder'
  | 'toucharea_pad'
  | 'textbrowser_book'
  | 'graphicsview_scene'
  | 'chartview_bars'
  | 'sparkline_ridge'
  | 'fbview_scan'
  | 'splashscreen_banner'
  | 'progressdlg_modal'
  | 'tooltip_bubble'
  | 'treewidget_branch'
  | 'columnview_miller'
  | 'headerview_cols'
  | 'toolbox_accordion'
  | 'dockwidget_wing'
  | 'mdiarea_tiles'
  | 'formlayout_pairs'
  | 'spacer_struts';

export interface QtBlockModelSpec {
  qtClass: QtElementClass;
  archetype: QtBlockArchetype;
  shellHex: string;
  accentHex: string;
  metalHex: string;
  partCount: number;
  silhouetteTag: string;
}

const QT_ARCHETYPE_MAP: Partial<Record<QtElementClass, Omit<QtBlockModelSpec, 'qtClass'>>> = {
  // Display (6)
  QLabel: { archetype: 'label_plaque', shellHex: '#334155', accentHex: '#94A3B8', metalHex: '#CBD5E1', partCount: 4, silhouetteTag: 'Text Plaque' },
  QLineEdit: { archetype: 'lineedit_slot', shellHex: '#1E293B', accentHex: '#38BDF8', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'Input Slot' },
  QLCDNumber: { archetype: 'lcd_bezel_7seg', shellHex: '#0F172A', accentHex: '#10B981', metalHex: '#94A3B8', partCount: 8, silhouetteTag: 'LCD Readout' },
  QProgressBar: { archetype: 'progress_trough', shellHex: '#1E293B', accentHex: '#F59E0B', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'Fill Trough' },
  QFrame: { archetype: 'frame_miter', shellHex: '#334155', accentHex: '#64748B', metalHex: '#E2E8F0', partCount: 5, silhouetteTag: 'Miter Frame' },
  QPixmap: { archetype: 'pixmap_frame', shellHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#94A3B8', partCount: 6, silhouetteTag: 'Bitmap Glass' },

  // Input (11)
  QPushButton: { archetype: 'push_button_cap', shellHex: '#1E293B', accentHex: '#0EA5E9', metalHex: '#E2E8F0', partCount: 6, silhouetteTag: 'Keycap Switch' },
  QToolButton: { archetype: 'tool_button_sq', shellHex: '#1E1B4B', accentHex: '#8B5CF6', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'Square Key' },
  QCheckBox: { archetype: 'checkbox_tile', shellHex: '#0F172A', accentHex: '#10B981', metalHex: '#E2E8F0', partCount: 6, silhouetteTag: 'Check Tile' },
  QRadioButton: { archetype: 'radio_ring', shellHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#CBD5E1', partCount: 5, silhouetteTag: 'Radio Ring' },
  QSlider: { archetype: 'slider_fader', shellHex: '#1E1B4B', accentHex: '#A78BFA', metalHex: '#E2E8F0', partCount: 7, silhouetteTag: 'Fader Rail' },
  QDial: { archetype: 'dial_fluted', shellHex: '#1E293B', accentHex: '#F59E0B', metalHex: '#CBD5E1', partCount: 8, silhouetteTag: 'Rotary Dial' },
  QSpinBox: { archetype: 'spinbox_stepper', shellHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#E2E8F0', partCount: 7, silhouetteTag: 'Int Stepper' },
  QDoubleSpinBox: { archetype: 'dblspin_precision', shellHex: '#1E1B4B', accentHex: '#8B5CF6', metalHex: '#E2E8F0', partCount: 8, silhouetteTag: 'Q16 Stepper' },
  QComboBox: { archetype: 'combobox_drop', shellHex: '#1E293B', accentHex: '#0EA5E9', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'Dropdown' },
  QTextEdit: { archetype: 'textedit_sheet', shellHex: '#0F172A', accentHex: '#64748B', metalHex: '#CBD5E1', partCount: 7, silhouetteTag: 'Text Sheet' },
  QDateTimeEdit: { archetype: 'datetime_clock', shellHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#E2E8F0', partCount: 7, silhouetteTag: 'Clock Field' },

  // Containers & Layouts (10)
  QGroupBox: { archetype: 'groupbox_frame', shellHex: '#1E293B', accentHex: '#64748B', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'Titled Box' },
  QTabWidget: { archetype: 'tabwidget_folder', shellHex: '#1E1B4B', accentHex: '#8B5CF6', metalHex: '#CBD5E1', partCount: 7, silhouetteTag: 'Tab Deck' },
  QScrollArea: { archetype: 'scrollarea_well', shellHex: '#0F172A', accentHex: '#475569', metalHex: '#94A3B8', partCount: 6, silhouetteTag: 'Scroll Well' },
  QSplitter: { archetype: 'splitter_dual', shellHex: '#1E293B', accentHex: '#38BDF8', metalHex: '#E2E8F0', partCount: 6, silhouetteTag: 'Split Panes' },
  QStackedWidget: { archetype: 'stacked_deck', shellHex: '#0F172A', accentHex: '#0EA5E9', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'Card Stack' },
  QListWidget: { archetype: 'listwidget_rows', shellHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#94A3B8', partCount: 7, silhouetteTag: 'List Rows' },
  QTableWidget: { archetype: 'tablewidget_grid', shellHex: '#0F172A', accentHex: '#10B981', metalHex: '#CBD5E1', partCount: 9, silhouetteTag: 'Data Grid' },
  QVBoxLayout: { archetype: 'vbox_columns', shellHex: '#1E293B', accentHex: '#38BDF8', metalHex: '#94A3B8', partCount: 5, silhouetteTag: 'V-Stack' },
  QHBoxLayout: { archetype: 'hbox_beams', shellHex: '#1E293B', accentHex: '#38BDF8', metalHex: '#94A3B8', partCount: 5, silhouetteTag: 'H-Stack' },
  QGridLayout: { archetype: 'grid_lattice', shellHex: '#1E293B', accentHex: '#0EA5E9', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: '2x2 Lattice' },

  // Chrome & Feedback (5)
  QStatusBar: { archetype: 'statusbar_rail', shellHex: '#1E293B', accentHex: '#10B981', metalHex: '#94A3B8', partCount: 5, silhouetteTag: 'Status Rail' },
  QMenuBar: { archetype: 'menubar_strip', shellHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'Menu Strip' },
  QToolBar: { archetype: 'toolbar_rack', shellHex: '#1E293B', accentHex: '#0EA5E9', metalHex: '#E2E8F0', partCount: 7, silhouetteTag: 'Tool Rack' },
  QDialog: { archetype: 'dialog_window', shellHex: '#1E1B4B', accentHex: '#8B5CF6', metalHex: '#E2E8F0', partCount: 7, silhouetteTag: 'Modal Card' },
  QMessageBox: { archetype: 'messagebox_alert', shellHex: '#451A03', accentHex: '#F59E0B', metalHex: '#FEF3C7', partCount: 6, silhouetteTag: 'Alert Box' },

  // Extended Qt Inputs (15)
  QCommandLinkButton: { archetype: 'cmdlink_arrow', shellHex: '#0C4A6E', accentHex: '#38BDF8', metalHex: '#E0F2FE', partCount: 6, silhouetteTag: 'Cmd Arrow' },
  QDialogButtonBox: { archetype: 'dialogbox_trio', shellHex: '#0F172A', accentHex: '#10B981', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'OK/Cancel' },
  QButtonGroup: { archetype: 'buttongroup_seg', shellHex: '#1E1B4B', accentHex: '#A78BFA', metalHex: '#E2E8F0', partCount: 6, silhouetteTag: 'Seg Group' },
  QToggleSwitch: { archetype: 'toggleswitch_pill', shellHex: '#0F172A', accentHex: '#10B981', metalHex: '#F8FAFC', partCount: 5, silhouetteTag: 'Pill Toggle' },
  QPlainTextEdit: { archetype: 'plaintext_mono', shellHex: '#020617', accentHex: '#64748B', metalHex: '#94A3B8', partCount: 6, silhouetteTag: 'Mono Buffer' },
  QFontComboBox: { archetype: 'fontcombo_glyph', shellHex: '#1E293B', accentHex: '#38BDF8', metalHex: '#E2E8F0', partCount: 6, silhouetteTag: 'Font Picker' },
  QKeySequenceEdit: { archetype: 'keyseq_keycap', shellHex: '#27272A', accentHex: '#F59E0B', metalHex: '#F8FAFC', partCount: 6, silhouetteTag: 'Chord Caps' },
  QScrollBar: { archetype: 'scrollbar_track', shellHex: '#1E293B', accentHex: '#64748B', metalHex: '#E2E8F0', partCount: 6, silhouetteTag: 'Scroll Rail' },
  QTimeEdit: { archetype: 'timeedit_dial', shellHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#E2E8F0', partCount: 6, silhouetteTag: 'Time Field' },
  QDateEdit: { archetype: 'dateedit_page', shellHex: '#0F172A', accentHex: '#0EA5E9', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'Date Field' },
  QCalendarWidget: { archetype: 'calendar_matrix', shellHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#E2E8F0', partCount: 10, silhouetteTag: 'Month Grid' },
  QColorPicker: { archetype: 'colorpicker_wheel', shellHex: '#1E293B', accentHex: '#F472B6', metalHex: '#F8FAFC', partCount: 9, silhouetteTag: 'Color Wheel' },
  QInputDialog: { archetype: 'inputdialog_prompt', shellHex: '#1E1B4B', accentHex: '#8B5CF6', metalHex: '#E2E8F0', partCount: 6, silhouetteTag: 'Prompt Card' },
  QFileDialog: { archetype: 'filedialog_folder', shellHex: '#451A03', accentHex: '#F59E0B', metalHex: '#FDE68A', partCount: 6, silhouetteTag: 'File Folder' },
  QTouchArea: { archetype: 'toucharea_pad', shellHex: '#1E1B4B', accentHex: '#A78BFA', metalHex: '#E2E8F0', partCount: 6, silhouetteTag: 'Touch Pad' },

  // Extended Displays, Chrome, Views & Layouts (16)
  QTextBrowser: { archetype: 'textbrowser_book', shellHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#E2E8F0', partCount: 6, silhouetteTag: 'Doc Reader' },
  QGraphicsView: { archetype: 'graphicsview_scene', shellHex: '#064E3B', accentHex: '#34D399', metalHex: '#CBD5E1', partCount: 7, silhouetteTag: '2D Scene' },
  QChartView: { archetype: 'chartview_bars', shellHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#CBD5E1', partCount: 8, silhouetteTag: 'Bar Chart' },
  QSparkline: { archetype: 'sparkline_ridge', shellHex: '#064E3B', accentHex: '#10B981', metalHex: '#CBD5E1', partCount: 7, silhouetteTag: 'Trend Wave' },
  QFramebufferView: { archetype: 'fbview_scan', shellHex: '#020617', accentHex: '#38BDF8', metalHex: '#FBBF24', partCount: 7, silhouetteTag: 'FB1 Mirror' },
  QSplashScreen: { archetype: 'splashscreen_banner', shellHex: '#312E81', accentHex: '#818CF8', metalHex: '#E0E7FF', partCount: 6, silhouetteTag: 'Boot Banner' },
  QProgressDialog: { archetype: 'progressdlg_modal', shellHex: '#451A03', accentHex: '#F59E0B', metalHex: '#FDE68A', partCount: 7, silhouetteTag: 'Flash Modal' },
  QToolTip: { archetype: 'tooltip_bubble', shellHex: '#1E293B', accentHex: '#94A3B8', metalHex: '#E2E8F0', partCount: 5, silhouetteTag: 'Hint Bubble' },
  QTreeWidget: { archetype: 'treewidget_branch', shellHex: '#0F172A', accentHex: '#38BDF8', metalHex: '#94A3B8', partCount: 8, silhouetteTag: 'Node Tree' },
  QColumnView: { archetype: 'columnview_miller', shellHex: '#1E1B4B', accentHex: '#A78BFA', metalHex: '#CBD5E1', partCount: 7, silhouetteTag: 'Miller Cols' },
  QHeaderView: { archetype: 'headerview_cols', shellHex: '#334155', accentHex: '#94A3B8', metalHex: '#E2E8F0', partCount: 6, silhouetteTag: 'Col Header' },
  QToolBox: { archetype: 'toolbox_accordion', shellHex: '#064E3B', accentHex: '#34D399', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'Accordion' },
  QDockWidget: { archetype: 'dockwidget_wing', shellHex: '#1E293B', accentHex: '#64748B', metalHex: '#CBD5E1', partCount: 6, silhouetteTag: 'Dock Wing' },
  QMdiArea: { archetype: 'mdiarea_tiles', shellHex: '#0F172A', accentHex: '#64748B', metalHex: '#94A3B8', partCount: 7, silhouetteTag: 'MDI Tiles' },
  QFormLayout: { archetype: 'formlayout_pairs', shellHex: '#1E293B', accentHex: '#38BDF8', metalHex: '#CBD5E1', partCount: 8, silhouetteTag: '2-Col Form' },
  QSpacerItem: { archetype: 'spacer_struts', shellHex: '#1E293B', accentHex: '#64748B', metalHex: '#CBD5E1', partCount: 5, silhouetteTag: 'Flex Spacer' },
};

const qGeoCache = new Map<string, THREE.BufferGeometry>();

function qBox(w: number, h: number, d: number): THREE.BufferGeometry {
  const k = `b:${w}:${h}:${d}`;
  let g = qGeoCache.get(k);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    qGeoCache.set(k, g);
  }
  return g;
}

function qCyl(rt: number, rb: number, h: number, seg = 16): THREE.BufferGeometry {
  const k = `c:${rt}:${rb}:${h}:${seg}`;
  let g = qGeoCache.get(k);
  if (!g) {
    g = new THREE.CylinderGeometry(rt, rb, h, seg);
    qGeoCache.set(k, g);
  }
  return g;
}

function qTorus(r: number, tube: number, seg = 16): THREE.BufferGeometry {
  const k = `t:${r}:${tube}:${seg}`;
  let g = qGeoCache.get(k);
  if (!g) {
    g = new THREE.TorusGeometry(r, tube, 8, seg);
    qGeoCache.set(k, g);
  }
  return g;
}

function qSphere(r: number, seg = 12): THREE.BufferGeometry {
  const k = `s:${r}:${seg}`;
  let g = qGeoCache.get(k);
  if (!g) {
    g = new THREE.SphereGeometry(r, seg, seg);
    qGeoCache.set(k, g);
  }
  return g;
}

export function disposeQtBlockGeoCache(): void {
  qGeoCache.forEach((g) => g.dispose());
  qGeoCache.clear();
}

export function getQtBlockModelSpec(qtClass: QtElementClass): QtBlockModelSpec | null {
  const entry = QT_ARCHETYPE_MAP[qtClass];
  if (!entry) return null;
  return { qtClass, ...entry };
}

export function getAllMappedQtUiClasses(): QtElementClass[] {
  return Object.keys(QT_ARCHETYPE_MAP) as QtElementClass[];
}

export function buildUniqueQtBlockGroup(
  qtClass: QtElementClass,
  meta: HolonBlockMeta | undefined,
  faceTexture: THREE.CanvasTexture | null,
  opts: {
    selected?: boolean;
    dimmed?: boolean;
    isDark?: boolean;
    castShadow?: boolean;
    receiveShadow?: boolean;
    pickUserData: Record<string, unknown>;
  }
): THREE.Group | null {
  const spec = getQtBlockModelSpec(qtClass);
  if (!spec) {
    // Hardware/network Qt<T> placed without explicit partId → delegate to unique sensor block model
    const binding = getNativeBindingForQtClass(qtClass);
    if (binding) {
      return buildUniqueSensorBlockGroup(binding.partId, meta, faceTexture, opts);
    }
    return null;
  }

  const {
    selected = false,
    dimmed = false,
    castShadow = false,
    receiveShadow = false,
    pickUserData,
  } = opts;

  const grp = new THREE.Group();
  grp.userData = { qtBlockClass: qtClass, qtArchetype: spec.archetype, ...pickUserData };

  const opacity = dimmed ? 0.28 : 1;
  const accentCol = new THREE.Color(meta?.selfState?.accentHex || spec.accentHex);

  const shellMat = new THREE.MeshStandardMaterial({
    color: spec.shellHex,
    roughness: 0.56,
    metalness: 0.22,
    emissive: selected ? accentCol : new THREE.Color('#000000'),
    emissiveIntensity: selected ? 0.2 : 0,
    transparent: dimmed,
    opacity,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: accentCol,
    roughness: 0.34,
    metalness: 0.28,
    emissive: accentCol,
    emissiveIntensity: selected ? 0.42 : 0.16,
    transparent: dimmed,
    opacity,
  });

  const metalMat = new THREE.MeshStandardMaterial({
    color: spec.metalHex,
    roughness: 0.28,
    metalness: 0.72,
    transparent: dimmed,
    opacity,
  });

  const screenMat = new THREE.MeshStandardMaterial({
    color: '#0B1220',
    map: faceTexture ?? undefined,
    roughness: 0.3,
    metalness: 0.15,
    emissive: faceTexture ? new THREE.Color('#1E293B') : accentCol,
    emissiveIntensity: faceTexture ? 0.25 : 0.08,
    transparent: dimmed,
    opacity,
  });

  const usedMats = new Set<THREE.Material>();
  const addPart = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    px: number,
    py: number,
    pz: number,
    rx = 0,
    ry = 0,
    rz = 0
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(px, py, pz);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    m.castShadow = castShadow;
    m.receiveShadow = receiveShadow;
    const ownsMat = !usedMats.has(mat);
    usedMats.add(mat);
    m.userData = { ownsGeo: false, ownsMat };
    grp.add(m);
    return m;
  };

  const mkMat = (hex: string, roughness = 0.35, metalness = 0.2, emissive = 0.15) =>
    new THREE.MeshStandardMaterial({
      color: hex,
      roughness,
      metalness,
      emissive: emissive > 0 ? new THREE.Color(hex) : new THREE.Color('#000000'),
      emissiveIntensity: emissive,
      transparent: dimmed,
      opacity,
    });

  // Base pedestal plate (every Qt<T> block sits cleanly on a 0.88×0.14×0.76 studio chassis)
  const addBase = (w = 0.88, h = 0.14, d = 0.72) => {
    addPart(qBox(w, h, d), shellMat, 0, -0.34, 0);
    // Subtle corner bezel screws
    addPart(qCyl(0.025, 0.025, 0.025, 8), metalMat, -w * 0.42, -0.26, d * 0.4);
    addPart(qCyl(0.025, 0.025, 0.025, 8), metalMat, w * 0.42, -0.26, d * 0.4);
  };

  // Optional tiny live face plaque on the lower front bevel
  const addFrontBadge = (y = -0.34, z = 0.365) => {
    if (faceTexture) {
      addPart(qBox(0.54, 0.11, 0.015), screenMat, 0, y, z);
    }
  };

  switch (spec.archetype) {
    case 'push_button_cap':
    case 'tool_button_sq': {
      addBase(0.84, 0.18, 0.84);
      const isSq = spec.archetype === 'tool_button_sq';
      addPart(qBox(isSq ? 0.56 : 0.7, 0.14, isSq ? 0.56 : 0.6), metalMat, 0, -0.18, 0);
      addPart(qBox(isSq ? 0.46 : 0.6, 0.24, isSq ? 0.46 : 0.5), accentMat, 0, 0.02, 0);
      addPart(qBox(isSq ? 0.36 : 0.5, 0.03, isSq ? 0.36 : 0.4), metalMat, 0, 0.155, 0);
      addFrontBadge(-0.34, 0.425);
      break;
    }

    case 'toggleswitch_pill': {
      addBase(0.86, 0.14, 0.58);
      addPart(qBox(0.7, 0.22, 0.34), shellMat, 0, -0.14, 0);
      addPart(qCyl(0.14, 0.14, 0.34, 16), accentMat, -0.2, -0.14, 0, Math.PI / 2);
      addPart(qCyl(0.14, 0.14, 0.34, 16), accentMat, 0.2, -0.14, 0, Math.PI / 2);
      addPart(qSphere(0.16, 16), metalMat, 0.18, -0.02, 0);
      addFrontBadge(-0.34, 0.295);
      break;
    }

    case 'slider_fader':
    case 'scrollbar_track': {
      addBase(0.9, 0.14, 0.56);
      addPart(qBox(0.78, 0.08, 0.14), shellMat, 0, -0.22, 0);
      addPart(qBox(0.46, 0.09, 0.12), accentMat, -0.16, -0.21, 0);
      addPart(qBox(0.18, 0.26, 0.32), metalMat, 0.08, -0.05, 0);
      addPart(qBox(0.19, 0.04, 0.33), accentMat, 0.08, 0.09, 0);
      addPart(qBox(0.03, 0.08, 0.22), shellMat, -0.34, -0.22, 0.22);
      addPart(qBox(0.03, 0.08, 0.22), shellMat, 0.34, -0.22, 0.22);
      break;
    }

    case 'dial_fluted':
    case 'timeedit_dial': {
      addBase(0.84, 0.14, 0.84);
      addPart(qTorus(0.32, 0.035, 24), accentMat, 0, -0.2, 0, Math.PI / 2);
      addPart(qCyl(0.24, 0.27, 0.28, 20), shellMat, 0, -0.08, 0);
      addPart(qCyl(0.21, 0.21, 0.04, 20), metalMat, 0, 0.08, 0);
      addPart(qBox(0.045, 0.05, 0.18), accentMat, 0.04, 0.11, -0.08, 0, -0.45, 0);
      for (let i = 0; i < 4; i += 1) {
        const a = -2.2 + i * 1.45;
        addPart(qBox(0.03, 0.03, 0.07), metalMat, Math.sin(a) * 0.36, -0.22, Math.cos(a) * 0.36, 0, a, 0);
      }
      break;
    }

    case 'checkbox_tile': {
      addBase(0.8, 0.14, 0.8);
      addPart(qBox(0.56, 0.22, 0.56), accentMat, 0, -0.14, 0);
      addPart(qBox(0.44, 0.06, 0.44), shellMat, 0, -0.01, 0);
      // 3D checkmark chevron
      addPart(qBox(0.07, 0.06, 0.2), metalMat, -0.08, 0.04, 0.06, 0, -0.75, 0);
      addPart(qBox(0.07, 0.06, 0.34), metalMat, 0.07, 0.04, -0.02, 0, 0.78, 0);
      break;
    }

    case 'radio_ring': {
      addBase(0.8, 0.14, 0.8);
      addPart(qTorus(0.27, 0.055, 24), metalMat, 0, -0.14, 0, Math.PI / 2);
      addPart(qCyl(0.16, 0.16, 0.16, 20), accentMat, 0, -0.14, 0);
      addPart(qSphere(0.12, 16), accentMat, 0, -0.04, 0);
      break;
    }

    case 'lcd_bezel_7seg':
    case 'fbview_scan':
    case 'pixmap_frame': {
      addBase(0.9, 0.12, 0.68);
      addPart(qBox(0.84, 0.46, 0.14), shellMat, 0, 0.02, -0.06);
      addPart(qBox(0.74, 0.36, 0.03), screenMat, 0, 0.02, 0.02);
      addPart(qBox(0.78, 0.03, 0.04), accentMat, 0, 0.23, 0.02);
      addPart(qBox(0.78, 0.03, 0.04), accentMat, 0, -0.19, 0.02);
      if (spec.archetype === 'fbview_scan') {
        addPart(qBox(0.72, 0.045, 0.045), mkMat('#FBBF24', 0.3, 0.3, 0.5), 0, 0.06, 0.035);
      }
      if (spec.archetype === 'lcd_bezel_7seg') {
        addPart(qBox(0.08, 0.18, 0.025), accentMat, -0.16, 0.02, 0.045);
        addPart(qBox(0.08, 0.18, 0.025), accentMat, 0.0, 0.02, 0.045);
        addPart(qBox(0.08, 0.18, 0.025), accentMat, 0.16, 0.02, 0.045);
      }
      break;
    }

    case 'progress_trough':
    case 'progressdlg_modal': {
      addBase(0.9, 0.14, 0.64);
      if (spec.archetype === 'progressdlg_modal') {
        addPart(qBox(0.84, 0.38, 0.12), shellMat, 0, 0.06, -0.12);
        addPart(qBox(0.84, 0.09, 0.13), accentMat, 0, 0.22, -0.12);
      }
      addPart(qBox(0.76, 0.14, 0.22), shellMat, 0, -0.14, 0.04);
      addPart(qBox(0.48, 0.1, 0.18), accentMat, -0.12, -0.12, 0.06);
      addPart(qBox(0.24, 0.1, 0.18), metalMat, 0.24, -0.13, 0.06);
      break;
    }

    case 'spinbox_stepper':
    case 'dblspin_precision': {
      addBase(0.88, 0.14, 0.58);
      addPart(qBox(0.54, 0.24, 0.34), screenMat, -0.1, -0.12, 0);
      addPart(qBox(0.2, 0.11, 0.34), accentMat, 0.28, -0.05, 0);
      addPart(qBox(0.2, 0.11, 0.34), metalMat, 0.28, -0.18, 0);
      addPart(qBox(0.08, 0.02, 0.08), shellMat, 0.28, 0.015, 0);
      if (spec.archetype === 'dblspin_precision') {
        addPart(qSphere(0.045, 10), accentMat, -0.02, 0.02, 0.16);
      }
      break;
    }

    case 'combobox_drop':
    case 'fontcombo_glyph': {
      addBase(0.9, 0.14, 0.62);
      addPart(qBox(0.62, 0.22, 0.32), screenMat, -0.1, -0.12, -0.06);
      addPart(qBox(0.18, 0.22, 0.32), accentMat, 0.32, -0.12, -0.06);
      // Dropped menu leaf
      addPart(qBox(0.8, 0.04, 0.28), metalMat, 0, -0.24, 0.18);
      break;
    }

    case 'tabwidget_folder':
    case 'stacked_deck':
    case 'toolbox_accordion': {
      addBase(0.9, 0.12, 0.72);
      const cols = ['#8B5CF6', '#38BDF8', '#34D399'];
      for (let i = 0; i < 3; i += 1) {
        const cardMat = i === 0 ? accentMat : mkMat(cols[i], 0.45, 0.2, 0.12);
        if (spec.archetype === 'tabwidget_folder') {
          addPart(qBox(0.8, 0.26, 0.08), cardMat, 0, -0.06, -0.14 + i * 0.14);
          addPart(qBox(0.24, 0.1, 0.08), cardMat, -0.24 + i * 0.24, 0.12, -0.14 + i * 0.14);
        } else if (spec.archetype === 'stacked_deck') {
          addPart(qBox(0.74 - i * 0.05, 0.08, 0.54 - i * 0.04), cardMat, i * 0.03, -0.16 + i * 0.12, -i * 0.03);
        } else {
          addPart(qBox(0.78, 0.1, 0.52), cardMat, 0, -0.16 + i * 0.14, 0);
        }
      }
      break;
    }

    case 'chartview_bars':
    case 'sparkline_ridge': {
      addBase(0.9, 0.12, 0.7);
      addPart(qBox(0.82, 0.04, 0.56), screenMat, 0, -0.24, 0);
      const heights = [0.18, 0.34, 0.26, 0.44, 0.38, 0.52];
      const barColors = ['#38BDF8', '#34D399', '#818CF8', '#FBBF24', '#38BDF8', '#10B981'];
      heights.forEach((bh, i) => {
        const bm = mkMat(barColors[i], 0.3, 0.25, 0.22);
        addPart(
          qBox(spec.archetype === 'chartview_bars' ? 0.095 : 0.075, bh, spec.archetype === 'chartview_bars' ? 0.22 : 0.08),
          bm,
          -0.31 + i * 0.125,
          -0.22 + bh / 2,
          spec.archetype === 'sparkline_ridge' ? (i % 2 === 0 ? 0.04 : -0.04) : 0
        );
      });
      break;
    }

    case 'calendar_matrix':
    case 'dateedit_page': {
      addBase(0.88, 0.12, 0.72);
      addPart(qBox(0.8, 0.44, 0.1), shellMat, 0, 0.02, -0.04);
      addPart(qBox(0.8, 0.11, 0.12), accentMat, 0, 0.2, -0.04);
      if (spec.archetype === 'calendar_matrix') {
        for (let r = 0; r < 2; r += 1) {
          for (let c = 0; c < 4; c += 1) {
            const isToday = r === 0 && c === 2;
            addPart(
              qBox(0.12, 0.1, 0.04),
              isToday ? accentMat : metalMat,
              -0.24 + c * 0.16,
              0.04 - r * 0.14,
              0.03
            );
          }
        }
      } else {
        addPart(qBox(0.56, 0.18, 0.04), metalMat, 0, -0.02, 0.03);
      }
      break;
    }

    case 'colorpicker_wheel': {
      addBase(0.86, 0.14, 0.86);
      const swatches = ['#EF4444', '#F97316', '#EAB308', '#22C55E', '#06B6D4', '#3B82F6', '#A855F7'];
      swatches.forEach((hex, idx) => {
        const ang = (idx / swatches.length) * Math.PI * 2;
        addPart(
          qCyl(0.095, 0.095, 0.18, 12),
          mkMat(hex, 0.28, 0.15, 0.25),
          Math.cos(ang) * 0.26,
          -0.12,
          Math.sin(ang) * 0.26
        );
      });
      addPart(qCyl(0.12, 0.12, 0.26, 16), metalMat, 0, -0.08, 0);
      break;
    }

    case 'tablewidget_grid':
    case 'formlayout_pairs': {
      addBase(0.9, 0.12, 0.76);
      addPart(qBox(0.82, 0.06, 0.64), shellMat, 0, -0.24, 0);
      for (let r = 0; r < 2; r += 1) {
        for (let c = 0; c < 3; c += 1) {
          addPart(
            qBox(c === 0 && spec.archetype === 'formlayout_pairs' ? 0.18 : 0.22, 0.12, 0.24),
            c === 0 ? accentMat : metalMat,
            -0.27 + c * 0.27,
            -0.14,
            -0.16 + r * 0.3
          );
        }
      }
      break;
    }

    case 'treewidget_branch': {
      addBase(0.88, 0.12, 0.74);
      addPart(qBox(0.07, 0.44, 0.12), metalMat, -0.28, 0.02, 0);
      [0.16, 0.0, -0.16].forEach((py, i) => {
        const len = 0.24 + i * 0.14;
        addPart(qBox(len, 0.07, 0.12), i === 0 ? accentMat : metalMat, -0.28 + len / 2, py, 0);
        addPart(qBox(0.14, 0.1, 0.16), i === 1 ? accentMat : shellMat, -0.28 + len + 0.07, py, 0);
      });
      break;
    }

    case 'dialog_window':
    case 'messagebox_alert':
    case 'inputdialog_prompt':
    case 'filedialog_folder': {
      addBase(0.9, 0.12, 0.72);
      addPart(qBox(0.82, 0.46, 0.32), shellMat, 0, -0.02, -0.04);
      addPart(qBox(0.84, 0.11, 0.34), accentMat, 0, 0.19, -0.04);
      addPart(qSphere(0.035, 10), mkMat('#F43F5E', 0.3, 0.2, 0.4), 0.32, 0.19, 0.14);
      if (spec.archetype === 'filedialog_folder') {
        addPart(qBox(0.32, 0.1, 0.18), accentMat, -0.22, 0.27, -0.12);
      } else {
        addPart(qBox(0.56, 0.14, 0.06), screenMat, 0, -0.05, 0.13);
      }
      break;
    }

    case 'tooltip_bubble': {
      addBase(0.86, 0.12, 0.62);
      addPart(qBox(0.76, 0.26, 0.22), accentMat, 0, 0.02, 0);
      addPart(qBox(0.68, 0.18, 0.24), shellMat, 0, 0.02, 0.01);
      addPart(qBox(0.16, 0.16, 0.16), accentMat, 0, -0.14, 0, 0, 0, Math.PI / 4);
      break;
    }

    case 'splitter_dual':
    case 'columnview_miller':
    case 'mdiarea_tiles':
    case 'dockwidget_wing': {
      addBase(0.9, 0.12, 0.74);
      const count = spec.archetype === 'columnview_miller' ? 3 : 2;
      for (let i = 0; i < count; i += 1) {
        const w = count === 3 ? 0.24 : 0.36;
        const x = count === 3 ? -0.28 + i * 0.28 : -0.22 + i * 0.44;
        addPart(qBox(w, 0.38, 0.44), i === 0 ? accentMat : shellMat, x, -0.05, i === 1 && spec.archetype === 'mdiarea_tiles' ? 0.06 : 0);
        addPart(qBox(w - 0.04, 0.05, 0.46), metalMat, x, 0.15, i === 1 && spec.archetype === 'mdiarea_tiles' ? 0.06 : 0);
      }
      break;
    }

    case 'buttongroup_seg':
    case 'dialogbox_trio':
    case 'toolbar_rack':
    case 'menubar_strip':
    case 'headerview_cols': {
      addBase(0.92, 0.14, 0.6);
      const colors = [spec.accentHex, '#38BDF8', '#94A3B8'];
      for (let i = 0; i < 3; i += 1) {
        const active = i === 0;
        addPart(
          qBox(0.24, active ? 0.2 : 0.14, 0.38),
          active ? accentMat : mkMat(colors[i], 0.4, 0.25, 0.1),
          -0.28 + i * 0.28,
          active ? -0.1 : -0.13,
          0
        );
      }
      addFrontBadge(-0.34, 0.305);
      break;
    }

    case 'vbox_columns':
    case 'hbox_beams':
    case 'grid_lattice': {
      addBase(0.88, 0.12, 0.72);
      if (spec.archetype === 'vbox_columns') {
        for (let i = 0; i < 3; i += 1) addPart(qBox(0.68, 0.09, 0.48), i === 1 ? accentMat : metalMat, 0, -0.18 + i * 0.16, 0);
      } else if (spec.archetype === 'hbox_beams') {
        for (let i = 0; i < 3; i += 1) addPart(qBox(0.18, 0.36, 0.48), i === 1 ? accentMat : metalMat, -0.26 + i * 0.26, -0.06, 0);
      } else {
        for (let r = 0; r < 2; r += 1) {
          for (let c = 0; c < 2; c += 1) {
            addPart(qBox(0.32, 0.26, 0.28), (r + c) % 2 === 0 ? accentMat : metalMat, -0.2 + c * 0.4, -0.12, -0.18 + r * 0.36);
          }
        }
      }
      break;
    }

    case 'spacer_struts': {
      addBase(0.88, 0.1, 0.48);
      addPart(qBox(0.08, 0.3, 0.36), metalMat, -0.34, -0.1, 0);
      addPart(qBox(0.08, 0.3, 0.36), metalMat, 0.34, -0.1, 0);
      addPart(qCyl(0.025, 0.025, 0.62, 10), accentMat, 0, -0.1, 0, 0, 0, Math.PI / 2);
      break;
    }

    case 'listwidget_rows':
    case 'textedit_sheet':
    case 'plaintext_mono':
    case 'textbrowser_book':
    case 'graphicsview_scene':
    case 'splashscreen_banner':
    case 'toucharea_pad':
    case 'cmdlink_arrow':
    case 'keyseq_keycap':
    case 'label_plaque':
    case 'lineedit_slot':
    case 'frame_miter':
    case 'groupbox_frame':
    case 'scrollarea_well':
    case 'statusbar_rail':
    default: {
      addBase(0.88, 0.14, 0.72);
      addPart(qBox(0.8, 0.34, 0.48), shellMat, 0, -0.06, 0);
      addPart(qBox(0.72, 0.24, 0.04), screenMat, 0, -0.05, 0.25);
      addPart(qBox(0.76, 0.05, 0.5), accentMat, 0, 0.13, 0);
      if (spec.archetype === 'toucharea_pad') {
        addPart(qTorus(0.16, 0.025, 20), accentMat, 0, 0.16, 0, Math.PI / 2);
      } else if (spec.archetype === 'listwidget_rows') {
        for (let i = 0; i < 3; i += 1) {
          addPart(qBox(0.58, 0.04, 0.04), i === 0 ? accentMat : metalMat, 0, 0.02 - i * 0.08, 0.27);
        }
      } else if (spec.archetype === 'cmdlink_arrow') {
        addPart(qBox(0.16, 0.12, 0.08), accentMat, 0.22, -0.05, 0.26, 0, 0, Math.PI / 4);
      } else if (spec.archetype === 'keyseq_keycap') {
        addPart(qBox(0.24, 0.14, 0.24), metalMat, -0.18, 0.18, 0);
        addPart(qBox(0.24, 0.14, 0.24), accentMat, 0.18, 0.18, 0);
      } else if (spec.archetype === 'graphicsview_scene') {
        addPart(qSphere(0.1, 14), accentMat, -0.16, 0.22, 0);
        addPart(qBox(0.18, 0.18, 0.18), metalMat, 0.18, 0.22, 0, 0.3, 0.6, 0);
      } else if (spec.archetype === 'splashscreen_banner') {
        addPart(qBox(0.78, 0.12, 0.08), accentMat, 0, 0.2, 0.2);
      }
      break;
    }
  }

  // Invisible full-voxel hit proxy so raycasting always picks the block reliably
  const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  const hitMesh = new THREE.Mesh(qBox(0.92, 0.92, 0.92), hitMat);
  hitMesh.userData = { ...pickUserData, ownsGeo: false, ownsMat: true };
  grp.add(hitMesh);

  return grp;
}
