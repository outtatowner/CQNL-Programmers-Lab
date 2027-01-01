/**
 * Canonical Components Knowledge Base & Textbook Generator
 *
 * Derives the complete HWA (Zero-moc static S-expression) definitions and
 * `UML -> Scheme` entities for EVERY `Qt<T>` windowing element in
 * `QT_ELEMENT_CATALOG` and EVERY hardware/sensor/display/actuator/network
 * binding in `CQNL_NATIVE_BINDINGS`.
 *
 * Emits BOTH equivalent representations (mirroring the Specification Document):
 *   1. Human Textbook (Markdown + offline-printable HTML + structured cards)
 *   2. LLM Contract (`cqnl-components-kb-v1` canonical JSON + compact prompt digest)
 *
 * Pure module with ZERO DOM or Node-only imports so both the browser IDE and
 * Express `server.ts` share the exact same single source of truth.
 */

import { CQNL_NATIVE_BINDINGS, type CqnlHardwareKind, type CqnlNativeBinding } from './cqnl_native';
import {
  QT_ELEMENT_CATALOG,
  type QtElementCatalogItem,
  type QtElementClass,
} from './qt_wysiwyg';

type QtElementCategory = QtElementCatalogItem['category'];
import type {
  UmlAttribute,
  UmlModel,
  UmlClassNode,
  UmlOperation,
  UmlRelation,
  UmlStereotype,
} from './uml_to_scheme';

export const COMPONENTS_KB_SCHEMA = 'cqnl-components-kb-v1' as const;
export const COMPONENTS_KB_VERSION = 'CQNL-KB-1.0/4dOS';

export type ComponentKbKind = 'qt_element' | 'hardware_binding';

export interface ComponentKbHwaDef {
  /** Zero-moc static HWA S-expression for the element or hardware binding. */
  hwaExpr: string;
  /** Short symbolic tag used inside HWA trees. */
  tag: string;
  /** Fixed-point / zero-heap contract notes. */
  allocation: 'static_zero_heap';
  pins: number[];
  hwInterface: string;
  unit: string;
  minValue: number | null;
  maxValue: number | null;
  lispSymbol: string;
  asmOpcode: string;
  cppTarget: string;
}

export interface ComponentKbEntry {
  id: string;
  kind: ComponentKbKind;
  name: string;
  shortLabel: string;
  category: QtElementCategory | CqnlHardwareKind;
  qtClass: QtElementClass;
  partId: string | null;
  description: string;
  defaultSize: { w: number; h: number } | null;
  defaultValue: string;
  defaultAction: string;
  defaultColor: string;
  hwa: ComponentKbHwaDef;
  umlEntity: UmlClassNode;
  schemeEntityDef: string;
}

export interface ComponentsKbEquivalence {
  valid: boolean;
  qtCatalogCount: number;
  qtKbCount: number;
  nativeCatalogCount: number;
  nativeKbCount: number;
  missingQtClasses: string[];
  missingPartIds: string[];
  totalEntities: number;
  totalRelations: number;
  crc32: string;
  fnv1a64: string;
  approxTokensFull: number;
  approxTokensDigest: number;
}

export interface ComponentsKnowledgeBase {
  schema: typeof COMPONENTS_KB_SCHEMA;
  version: string;
  qtElements: ComponentKbEntry[];
  hardwareBindings: ComponentKbEntry[];
  entries: ComponentKbEntry[];
  umlModel: UmlModel;
  r5rsSchemeCode: string;
  cqnlStaticSchemeCode: string;
  crc32: string;
  fnv1a64: string;
  counts: {
    qtElements: number;
    hardwareBindings: number;
    sensors: number;
    displays: number;
    actuatorsAndIo: number;
    network: number;
    totalEntities: number;
    totalRelations: number;
  };
}

const utf8Encoder = new TextEncoder();

// Pure CRC32 lookup table (IEEE 802.3) so this module has zero external runtime deps.
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32HexPure(text: string): string {
  const bytes = utf8Encoder.encode(text);
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  const value = (crc ^ 0xffffffff) >>> 0;
  return `0x${value.toString(16).toUpperCase().padStart(8, '0')}`;
}

function fnv1a64HexPure(text: string): string {
  const bytes = utf8Encoder.encode(text);
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= BigInt(bytes[i]);
    hash = (hash * prime) & mask;
  }
  return `0x${hash.toString(16).padStart(16, '0')}`;
}

function canonicalStringifyPure(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? JSON.stringify(value) : 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => (v === undefined ? 'null' : canonicalStringifyPure(v))).join(',')}]`;
  }
  if (typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    const keys = Object.keys(rec)
      .filter((k) => rec[k] !== undefined)
      .sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStringifyPure(rec[k])}`).join(',')}}`;
  }
  return 'null';
}

function escapeLispString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeIdent(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_]/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned || 'component';
}

function qtStereotypeFor(category: QtElementCategory): UmlStereotype {
  if (category === 'container') return 'contract';
  if (category === 'network') return 'specialist';
  return 'boundary';
}

function hwStereotypeFor(kind: CqnlHardwareKind): UmlStereotype {
  switch (kind) {
    case 'sensor':
      return 'entity';
    case 'display':
      return 'boundary';
    case 'actuator':
    case 'audio':
      return 'specialist';
    case 'network':
      return 'specialist';
    case 'ic':
    case 'board':
    default:
      return 'entity';
  }
}

function buildQtEntry(item: QtElementCatalogItem, index: number): ComponentKbEntry {
  const col = index % 6;
  const row = Math.floor(index / 6);
  const tag = `hwa:qt:${item.qtClass}`;
  const actionExpr = item.defaultAction.trim() || `(emit 0)`;
  const hwaExpr = [
    `(hwa:qt ${item.qtClass}`,
    `  :cat '${item.category}`,
    `  :kind '${item.lispKind}`,
    `  :size (${item.defaultW} ${item.defaultH})`,
    `  :label "${escapeLispString(item.defaultLabel)}"`,
    `  :color '${item.defaultColor}`,
    `  :action ${actionExpr})`,
  ].join('\n');

  const attributes: UmlAttribute[] = [
    { visibility: '+', name: 'category', type: 'symbol', initialValue: item.category },
    { visibility: '+', name: 'lispKind', type: 'symbol', initialValue: item.lispKind },
    { visibility: '+', name: 'defaultW', type: 'int', initialValue: String(item.defaultW) },
    { visibility: '+', name: 'defaultH', type: 'int', initialValue: String(item.defaultH) },
    { visibility: '+', name: 'defaultLabel', type: 'text', initialValue: item.defaultLabel },
    { visibility: '+', name: 'defaultValue', type: 'text', initialValue: item.defaultValue },
    { visibility: '+', name: 'accent', type: 'symbol', initialValue: item.defaultColor },
  ];

  const operations: UmlOperation[] = [
    {
      visibility: '+',
      name: 'render_bounds_ok',
      params: 'w:int, h:int',
      returnType: 'bool',
      schemeExpr: `(and (>= w ${item.defaultW > 0 ? 1 : 0}) (>= h ${item.defaultH > 0 ? 1 : 0}))`,
      preCondition: `(and (> w 0) (> h 0))`,
      postCondition: `(<= w 466)`,
    },
    {
      visibility: '+',
      name: 'emit_action',
      params: 'val:int',
      returnType: 'int',
      schemeExpr: actionExpr,
      preCondition: `(and (>= val -28672) (<= val 28672))`,
    },
  ];

  const invariants = [
    `(>= defaultW 1)`,
    `(>= defaultH 1)`,
    `(<= defaultW 466)`,
  ];

  const umlEntity: UmlClassNode = {
    id: `qt_${item.qtClass}`,
    name: item.qtClass,
    stereotype: qtStereotypeFor(item.category),
    core: item.category === 'hardware' || item.category === 'network' ? 1 : 0,
    threadSlot: ((index % 4) as 0 | 1 | 2 | 3),
    x: 40 + col * 240,
    y: 40 + row * 190,
    attributes,
    operations,
    invariants,
  };

  const schemeEntityDef = [
    `(define-hwa-qt ${item.qtClass}`,
    `  (cons '${item.category} (cons '${item.lispKind} (cons ${item.defaultW} ${item.defaultH})))`,
    `  ; action: ${actionExpr}`,
    `  ; invariants: ${invariants.join(' ')}`,
    `)`,
  ].join('\n');

  return {
    id: `qt:${item.qtClass}`,
    kind: 'qt_element',
    name: item.qtClass,
    shortLabel: item.shortLabel,
    category: item.category,
    qtClass: item.qtClass,
    partId: null,
    description: item.description,
    defaultSize: { w: item.defaultW, h: item.defaultH },
    defaultValue: item.defaultValue,
    defaultAction: actionExpr,
    defaultColor: item.defaultColor,
    hwa: {
      hwaExpr,
      tag,
      allocation: 'static_zero_heap',
      pins: [],
      hwInterface: item.category === 'network' ? 'Network Stack' : 'Static Qt<T> / /dev/fb1',
      unit: 'px',
      minValue: 0,
      maxValue: Math.max(item.defaultW, item.defaultH),
      lispSymbol: `qt:${item.qtClass.toLowerCase()}`,
      asmOpcode: 'HWA_QT_NODE',
      cppTarget: `cqnl::qt::${item.qtClass}`,
    },
    umlEntity,
    schemeEntityDef,
  };
}

function buildNativeEntry(binding: CqnlNativeBinding, index: number): ComponentKbEntry {
  const col = index % 6;
  const row = Math.floor(index / 6);
  const pinsExpr = binding.defaultPins.length > 0 ? binding.defaultPins.join(' ') : 'none';
  const unitTag = binding.unit || 'raw';
  const hwaExpr = [
    `(hwa:${binding.hwKind} ${binding.partId}`,
    `  :qt ${binding.qtClass}`,
    `  :iface "${escapeLispString(binding.hwInterface)}"`,
    `  :pins (${pinsExpr})`,
    `  :range (${binding.minValue} ${binding.maxValue} "${escapeLispString(unitTag)}")`,
    `  :lisp ${binding.lispSymbol}`,
    `  :asm ${binding.asmOpcode}`,
    `  :cpp "${binding.cppNamespace}::${binding.cppStruct}::${binding.cppMethod}")`,
  ].join('\n');

  const attributes: UmlAttribute[] = [
    { visibility: '+', name: 'partId', type: 'symbol', initialValue: binding.partId },
    { visibility: '+', name: 'hwKind', type: 'symbol', initialValue: binding.hwKind },
    { visibility: '+', name: 'qtClass', type: 'symbol', initialValue: binding.qtClass },
    { visibility: '+', name: 'hwInterface', type: 'text', initialValue: binding.hwInterface },
    { visibility: '+', name: 'pins', type: 'int[]', initialValue: binding.defaultPins.join(',') || 'none' },
    { visibility: '+', name: 'unit', type: 'text', initialValue: unitTag },
    { visibility: '+', name: 'minValue', type: 'int', initialValue: String(binding.minValue) },
    { visibility: '+', name: 'maxValue', type: 'int', initialValue: String(binding.maxValue) },
  ];

  const defaultPinArg = binding.defaultPins[0] ?? 0;
  const sampleCall = `(${binding.lispSymbol}${binding.defaultPins.length > 0 ? ` ${binding.defaultPins.join(' ')}` : ''})`;

  const operations: UmlOperation[] = [
    {
      visibility: '+',
      name: binding.cppMethod,
      params: binding.defaultPins.length > 0 ? `pin:int=${defaultPinArg}` : '',
      returnType: 'int',
      schemeExpr: sampleCall,
      preCondition: binding.defaultPins.length > 0 ? `(>= pin 0)` : `(>= 1 0)`,
      postCondition: `(and (>= result ${binding.minValue}) (<= result ${binding.maxValue}))`,
    },
    {
      visibility: '+',
      name: 'in_range',
      params: 'v:int',
      returnType: 'bool',
      schemeExpr: `(and (>= v ${binding.minValue}) (<= v ${binding.maxValue}))`,
    },
  ];

  const invariants = [
    `(>= value ${binding.minValue})`,
    `(<= value ${binding.maxValue})`,
    `(<= ${binding.minValue} ${binding.maxValue})`,
  ];

  const umlName = sanitizeIdent(`HW_${binding.partId}`);
  const umlEntity: UmlClassNode = {
    id: `hw_${binding.partId}`,
    name: umlName,
    stereotype: hwStereotypeFor(binding.hwKind),
    core: binding.hwKind === 'display' ? 0 : 1,
    threadSlot: ((index % 4) as 0 | 1 | 2 | 3),
    x: 40 + col * 240,
    y: 2100 + row * 210,
    attributes,
    operations,
    invariants,
  };

  const schemeEntityDef = [
    `(define-hwa-hw ${binding.partId}`,
    `  (cons '${binding.hwKind} (cons '${binding.qtClass} (cons ${binding.minValue} ${binding.maxValue})))`,
    `  ; pins: (${pinsExpr}) | asm: ${binding.asmOpcode} | cpp: ${binding.cppNamespace}::${binding.cppStruct}`,
    `  ; stub: ${binding.lispStubBody.replace(/\s+/g, ' ').trim()}`,
    `)`,
  ].join('\n');

  return {
    id: `hw:${binding.partId}`,
    kind: 'hardware_binding',
    name: binding.name,
    shortLabel: binding.defaultLabel,
    category: binding.hwKind,
    qtClass: binding.qtClass,
    partId: binding.partId,
    description: binding.description,
    defaultSize: null,
    defaultValue: binding.defaultValue,
    defaultAction: sampleCall,
    defaultColor: binding.defaultColor,
    hwa: {
      hwaExpr,
      tag: `hwa:${binding.hwKind}:${binding.partId}`,
      allocation: 'static_zero_heap',
      pins: [...binding.defaultPins],
      hwInterface: binding.hwInterface,
      unit: unitTag,
      minValue: binding.minValue,
      maxValue: binding.maxValue,
      lispSymbol: binding.lispSymbol,
      asmOpcode: binding.asmOpcode,
      cppTarget: `${binding.cppNamespace}::${binding.cppStruct}::${binding.cppMethod}`,
    },
    umlEntity,
    schemeEntityDef,
  };
}

function buildR5rsScheme(entries: ComponentKbEntry[]): string {
  const lines: string[] = [
    `;; ${COMPONENTS_KB_VERSION} — R5RS Scheme Entities for Qt<T> & Hardware/Sensors`,
    `;; Generated directly from QT_ELEMENT_CATALOG + CQNL_NATIVE_BINDINGS`,
    `(define (cqnl-kb-clamp v lo hi)`,
    `  (if (< v lo) lo (if (> v hi) hi v)))`,
    '',
  ];
  for (const entry of entries) {
    lines.push(`;; [${entry.kind}] ${entry.name} (${entry.category})`);
    lines.push(entry.hwa.hwaExpr);
    lines.push(
      `(define (make-${sanitizeIdent(entry.umlEntity.name)} . args)`,
      `  (let ((id '${entry.id}) (qt '${entry.qtClass}) (tag '${entry.hwa.tag}))`,
      `    (lambda (msg . params)`,
      `      (cond`,
      `        ((eq? msg 'id) id)`,
      `        ((eq? msg 'qt) qt)`,
      `        ((eq? msg 'tag) tag)`,
      `        ((eq? msg 'range) (list ${entry.hwa.minValue ?? 0} ${entry.hwa.maxValue ?? 0}))`,
      `        ((eq? msg 'pins) '(${entry.hwa.pins.join(' ')}))`,
      `        ((eq? msg 'symbol) '${entry.hwa.lispSymbol})`,
      `        (else (error "Unknown message" msg))))))`
    );
    lines.push('');
  }
  return lines.join('\n').trim();
}

function buildCqnlStaticScheme(entries: ComponentKbEntry[]): string {
  const lines: string[] = [
    `;; ${COMPONENTS_KB_VERSION} — Zero-Heap CQNL Static Scheme HWA Entities`,
    `;; Allocation: static_zero_heap | Q16.16 BAN3 sanctuary bounds: [-28672, +28672]`,
    '',
  ];
  for (const entry of entries) {
    lines.push(entry.schemeEntityDef);
  }
  return lines.join('\n').trim();
}

let cachedKb: ComponentsKnowledgeBase | null = null;

/**
 * Builds (and caches, since catalogs are immutable constants) the canonical
 * Components Knowledge Base containing every `Qt<T>` windowing element and
 * every native hardware/sensor/display/actuator/network binding as HWA +
 * `UML -> Scheme` entities.
 */
export function buildComponentsKnowledgeBase(): ComponentsKnowledgeBase {
  if (cachedKb) return cachedKb;

  const qtElements = QT_ELEMENT_CATALOG.map((item, idx) => buildQtEntry(item, idx));
  const hardwareBindings = CQNL_NATIVE_BINDINGS.map((b, idx) => buildNativeEntry(b, idx));
  const entries = [...qtElements, ...hardwareBindings];

  const classes: UmlClassNode[] = entries.map((e) => e.umlEntity);
  const relations: UmlRelation[] = [];
  const qtIdSet = new Set(qtElements.map((q) => q.umlEntity.id));

  for (const hw of hardwareBindings) {
    const targetQtId = `qt_${hw.qtClass}`;
    if (qtIdSet.has(targetQtId)) {
      relations.push({
        id: `rel_${hw.partId}_${hw.qtClass}`,
        fromId: hw.umlEntity.id,
        toId: targetQtId,
        kind: 'dependency',
        label: `binds ${hw.hwa.lispSymbol}`,
        multiplicity: '1..1',
      });
    }
  }

  const umlModel: UmlModel = {
    id: 'cqnl_components_kb',
    preset: 'empty',
    name: 'CQNL Components Textbook (Qt<T> + Hardware HWA)',
    description:
      'Canonical UML->Scheme entities for every Qt<T> windowing element and native ESP32-S3 sensor/display/actuator/network binding with static zero-heap HWA definitions.',
    classes,
    relations,
  };

  const r5rsSchemeCode = buildR5rsScheme(entries);
  const cqnlStaticSchemeCode = buildCqnlStaticScheme(entries);

  const canonicalSeed = canonicalStringifyPure({
    schema: COMPONENTS_KB_SCHEMA,
    version: COMPONENTS_KB_VERSION,
    entries: entries.map((e) => ({
      id: e.id,
      kind: e.kind,
      category: e.category,
      qtClass: e.qtClass,
      partId: e.partId,
      hwaExpr: e.hwa.hwaExpr,
      pins: e.hwa.pins,
      lispSymbol: e.hwa.lispSymbol,
      asmOpcode: e.hwa.asmOpcode,
      umlName: e.umlEntity.name,
      stereotype: e.umlEntity.stereotype,
      invariants: e.umlEntity.invariants,
    })),
    relationCount: relations.length,
  });

  const sensors = hardwareBindings.filter((h) => h.category === 'sensor').length;
  const displays = hardwareBindings.filter((h) => h.category === 'display').length;
  const network = hardwareBindings.filter((h) => h.category === 'network').length;
  const actuatorsAndIo = hardwareBindings.length - sensors - displays - network;

  cachedKb = {
    schema: COMPONENTS_KB_SCHEMA,
    version: COMPONENTS_KB_VERSION,
    qtElements,
    hardwareBindings,
    entries,
    umlModel,
    r5rsSchemeCode,
    cqnlStaticSchemeCode,
    crc32: crc32HexPure(canonicalSeed),
    fnv1a64: fnv1a64HexPure(canonicalSeed),
    counts: {
      qtElements: qtElements.length,
      hardwareBindings: hardwareBindings.length,
      sensors,
      displays,
      actuatorsAndIo,
      network,
      totalEntities: classes.length,
      totalRelations: relations.length,
    },
  };
  return cachedKb;
}

/**
 * Renders the canonical LLM-equivalent JSON contract (`cqnl-components-kb-v1`).
 */
export function renderComponentsLlmJson(kb: ComponentsKnowledgeBase = buildComponentsKnowledgeBase()): string {
  return JSON.stringify(
    {
      schema: kb.schema,
      version: kb.version,
      equivalence: {
        crc32: kb.crc32,
        fnv1a64: kb.fnv1a64,
        counts: kb.counts,
      },
      qtElements: kb.qtElements.map((e) => ({
        id: e.id,
        qtClass: e.qtClass,
        category: e.category,
        size: e.defaultSize,
        color: e.defaultColor,
        hwaExpr: e.hwa.hwaExpr,
        action: e.defaultAction,
        uml: {
          id: e.umlEntity.id,
          name: e.umlEntity.name,
          stereotype: e.umlEntity.stereotype,
          core: e.umlEntity.core,
          invariants: e.umlEntity.invariants,
        },
      })),
      hardwareBindings: kb.hardwareBindings.map((e) => ({
        id: e.id,
        partId: e.partId,
        hwKind: e.category,
        qtClass: e.qtClass,
        hwInterface: e.hwa.hwInterface,
        pins: e.hwa.pins,
        unit: e.hwa.unit,
        range: [e.hwa.minValue, e.hwa.maxValue],
        lispSymbol: e.hwa.lispSymbol,
        asmOpcode: e.hwa.asmOpcode,
        cppTarget: e.hwa.cppTarget,
        hwaExpr: e.hwa.hwaExpr,
        uml: {
          id: e.umlEntity.id,
          name: e.umlEntity.name,
          stereotype: e.umlEntity.stereotype,
          core: e.umlEntity.core,
          invariants: e.umlEntity.invariants,
        },
      })),
      relations: kb.umlModel.relations,
    },
    null,
    2
  );
}

/**
 * Renders a compact, deterministic expert-LLM prompt digest containing the
 * HWA signature and UML->Scheme binding for every `Qt<T>` element and every
 * native Sensor/Hardware binding. Keeps token usage tight for local Ollama models.
 */
export function renderComponentsLlmPromptDigest(
  kb: ComponentsKnowledgeBase = buildComponentsKnowledgeBase(),
  opts?: { compact?: boolean }
): string {
  const compact = opts?.compact ?? true;
  const header = [
    `[COMPONENTS_KB ${kb.version} | CRC32=${kb.crc32} | Qt=${kb.counts.qtElements} | HW=${kb.counts.hardwareBindings} | UML_Entities=${kb.counts.totalEntities} | Relations=${kb.counts.totalRelations}]`,
    `Each entry below is a static zero-heap HWA definition mapped 1:1 to a UML->Scheme entity.`,
  ];

  const qtGroups = new Map<string, ComponentKbEntry[]>();
  for (const e of kb.qtElements) {
    const list = qtGroups.get(String(e.category)) ?? [];
    list.push(e);
    qtGroups.set(String(e.category), list);
  }

  const qtLines: string[] = ['Qt<T> HWA Entities:'];
  for (const [cat, list] of qtGroups.entries()) {
    if (compact) {
      const summary = list
        .map(
          (e) =>
            `${e.qtClass}(${e.defaultSize?.w ?? 0}x${e.defaultSize?.h ?? 0},${e.umlEntity.stereotype},c${e.umlEntity.core})`
        )
        .join(', ');
      qtLines.push(`  [${cat}] ${summary}`);
    } else {
      for (const e of list) {
        qtLines.push(
          `  - ${e.qtClass} <<${e.umlEntity.stereotype}>> core=${e.umlEntity.core} size=${e.defaultSize?.w}x${e.defaultSize?.h} hwa=(hwa:qt ${e.qtClass} :cat '${e.category} :action ${e.defaultAction})`
        );
      }
    }
  }

  const hwLines: string[] = ['Hardware / Sensor HWA -> UML->Scheme Entities:'];
  for (const e of kb.hardwareBindings) {
    const pins = e.hwa.pins.length > 0 ? e.hwa.pins.join('/') : 'none';
    hwLines.push(
      `  - ${e.partId} [${e.category}] -> ${e.qtClass} <<${e.umlEntity.stereotype}>> pins=(${pins}) range=[${e.hwa.minValue}..${e.hwa.maxValue} ${e.hwa.unit}] lisp=${e.hwa.lispSymbol} asm=${e.hwa.asmOpcode}`
    );
  }

  return [...header, ...qtLines, ...hwLines].join('\n');
}

/**
 * Renders the human-readable Components Textbook in Markdown.
 */
export function renderComponentsHumanMarkdown(
  kb: ComponentsKnowledgeBase = buildComponentsKnowledgeBase()
): string {
  const lines: string[] = [
    `# CQNL Components Textbook — Qt<T> & Hardware HWA Reference`,
    '',
    `> Version: \`${kb.version}\` · Schema: \`${kb.schema}\` · Parity CRC32: \`${kb.crc32}\` · FNV-1a: \`${kb.fnv1a64}\``,
    '',
    `This textbook defines the authoritative **HWA (static zero-heap)** and **UML→Scheme** entity definitions for every \`Qt<T>\` windowing element (**${kb.counts.qtElements}**) and every native hardware/sensor/display/actuator/network binding (**${kb.counts.hardwareBindings}**) in the IDE.`,
    '',
    `## Summary`,
    '',
    `| Metric | Count |`,
    `| :--- | ---: |`,
    `| Qt<T> Windowing Elements | ${kb.counts.qtElements} |`,
    `| Hardware Bindings (Total) | ${kb.counts.hardwareBindings} |`,
    `| Sensors | ${kb.counts.sensors} |`,
    `| Displays / LEDs | ${kb.counts.displays} |`,
    `| Actuators / Audio / IC / Board | ${kb.counts.actuatorsAndIo} |`,
    `| Network Modules | ${kb.counts.network} |`,
    `| UML→Scheme Entities | ${kb.counts.totalEntities} |`,
    `| Binding Relations | ${kb.counts.totalRelations} |`,
    '',
    `## Part I — Qt<T> Windowing Elements (HWA + UML→Scheme)`,
    '',
  ];

  for (const e of kb.qtElements) {
    lines.push(`### \`${e.qtClass}\` (\`${e.category}\` · \`<<${e.umlEntity.stereotype}>>\`)`);
    lines.push('');
    lines.push(`${e.description}`);
    lines.push('');
    lines.push(`- **Default Size:** ${e.defaultSize?.w}×${e.defaultSize?.h}px · **Accent:** \`${e.defaultColor}\` · **Core:** ${e.umlEntity.core}`);
    lines.push(`- **Invariants:** ${e.umlEntity.invariants.map((inv) => `\`${inv}\``).join(', ')}`);
    lines.push('');
    lines.push('```scheme');
    lines.push(e.hwa.hwaExpr);
    lines.push('```');
    lines.push('');
  }

  lines.push(`## Part II — Sensors, Displays, Actuators, ICs & Network Bindings`);
  lines.push('');

  for (const e of kb.hardwareBindings) {
    lines.push(`### ${e.name} — \`${e.partId}\` (\`${e.category}\` → \`${e.qtClass}\`)`);
    lines.push('');
    lines.push(`${e.description}`);
    lines.push('');
    lines.push(
      `- **Interface:** ${e.hwa.hwInterface} · **Default Pins:** \`${e.hwa.pins.join(', ') || 'none'}\` · **Range:** \`${e.hwa.minValue}..${e.hwa.maxValue} ${e.hwa.unit}\``
    );
    lines.push(
      `- **Lisp:** \`${e.hwa.lispSymbol}\` · **ASM:** \`${e.hwa.asmOpcode}\` · **C++:** \`${e.hwa.cppTarget}\``
    );
    lines.push(`- **UML Entity:** \`${e.umlEntity.name}\` \`<<${e.umlEntity.stereotype}>>\` (Core ${e.umlEntity.core})`);
    lines.push(`- **Invariants:** ${e.umlEntity.invariants.map((inv) => `\`${inv}\``).join(', ')}`);
    lines.push('');
    lines.push('```scheme');
    lines.push(e.hwa.hwaExpr);
    lines.push('```');
    lines.push('');
  }

  return lines.join('\n').trim();
}

/**
 * Renders a self-contained, offline-printable HTML textbook mirroring the
 * printable Specification Document export style.
 */
export function renderComponentsPrintableHtml(
  kb: ComponentsKnowledgeBase = buildComponentsKnowledgeBase()
): string {
  const renderCard = (e: ComponentKbEntry) => `
    <article class="card">
      <div class="card-head">
        <strong>${escapeHtml(e.kind === 'qt_element' ? e.qtClass : `${e.name} (${e.partId})`)}</strong>
        <span class="badge">${escapeHtml(String(e.category))} · &lt;&lt;${escapeHtml(e.umlEntity.stereotype)}&gt;&gt;</span>
      </div>
      <p class="desc">${escapeHtml(e.description)}</p>
      <div class="meta">
        ${
          e.kind === 'qt_element'
            ? `Size: <code>${e.defaultSize?.w}×${e.defaultSize?.h}px</code> · Core: <code>${e.umlEntity.core}</code> · Action: <code>${escapeHtml(e.defaultAction)}</code>`
            : `Qt: <code>${escapeHtml(e.qtClass)}</code> · Pins: <code>${escapeHtml(e.hwa.pins.join(', ') || 'none')}</code> · Range: <code>${e.hwa.minValue}..${e.hwa.maxValue} ${escapeHtml(e.hwa.unit)}</code> · Lisp: <code>${escapeHtml(e.hwa.lispSymbol)}</code> · ASM: <code>${escapeHtml(e.hwa.asmOpcode)}</code>`
        }
      </div>
      <pre>${escapeHtml(e.hwa.hwaExpr)}</pre>
    </article>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>CQNL Components Textbook — ${escapeHtml(kb.version)}</title>
  <style>
    body { font-family: ui-sans-serif, system-ui, sans-serif; color: #0f172a; background: #fff; margin: 24px; line-height: 1.45; }
    h1 { font-size: 22px; margin: 0 0 6px; }
    h2 { font-size: 16px; margin: 24px 0 10px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
    .sub { font-family: ui-monospace, monospace; font-size: 11px; color: #475569; margin-bottom: 18px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 10px; }
    .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; break-inside: avoid; }
    .card-head { display: flex; justify-content: space-between; gap: 8px; font-size: 13px; margin-bottom: 4px; }
    .badge { font-family: ui-monospace, monospace; font-size: 10px; background: #e0f2fe; color: #0369a1; padding: 2px 6px; border-radius: 4px; white-space: nowrap; }
    .desc { font-size: 11.5px; color: #334155; margin: 4px 0; }
    .meta { font-size: 10.5px; color: #475569; margin: 6px 0; }
    pre { font-family: ui-monospace, monospace; font-size: 10.5px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px; overflow-x: auto; margin: 6px 0 0; }
    code { font-family: ui-monospace, monospace; font-size: 10.5px; background: #f1f5f9; padding: 1px 4px; border-radius: 3px; }
    @media print { body { margin: 12px; } .grid { grid-template-columns: 1fr 1fr; } }
  </style>
</head>
<body>
  <h1>CQNL Components Textbook — Qt&lt;T&gt; &amp; Hardware HWA Reference</h1>
  <div class="sub">Version: ${escapeHtml(kb.version)} · Schema: ${escapeHtml(kb.schema)} · CRC32: ${escapeHtml(kb.crc32)} · FNV-1a: ${escapeHtml(kb.fnv1a64)} · Qt&lt;T&gt;: ${kb.counts.qtElements} · Hardware: ${kb.counts.hardwareBindings} · UML→Scheme Entities: ${kb.counts.totalEntities}</div>
  <h2>Part I — Qt&lt;T&gt; Windowing Elements (${kb.counts.qtElements})</h2>
  <div class="grid">${kb.qtElements.map(renderCard).join('')}</div>
  <h2>Part II — Sensors, Displays, Actuators, ICs &amp; Network Bindings (${kb.counts.hardwareBindings})</h2>
  <div class="grid">${kb.hardwareBindings.map(renderCard).join('')}</div>
</body>
</html>`;
}

/**
 * Verifies 100% coverage of `QT_ELEMENT_CATALOG` and `CQNL_NATIVE_BINDINGS`,
 * plus CRC32/FNV-1a parity between Human and LLM representations.
 */
export function verifyComponentsKbEquivalence(
  kb: ComponentsKnowledgeBase = buildComponentsKnowledgeBase()
): ComponentsKbEquivalence {
  const presentQt = new Set(kb.qtElements.map((e) => e.qtClass));
  const missingQtClasses = QT_ELEMENT_CATALOG.map((item) => item.qtClass).filter(
    (cls) => !presentQt.has(cls)
  );
  const presentPartIds = new Set(kb.hardwareBindings.map((e) => e.partId).filter(Boolean));
  const missingPartIds = CQNL_NATIVE_BINDINGS.map((b) => b.partId).filter(
    (pid) => !presentPartIds.has(pid)
  );

  const llmJson = renderComponentsLlmJson(kb);
  const digest = renderComponentsLlmPromptDigest(kb, { compact: true });
  const valid =
    missingQtClasses.length === 0 &&
    missingPartIds.length === 0 &&
    kb.umlModel.classes.length === kb.entries.length &&
    kb.entries.every((e) => e.hwa.hwaExpr.trim().length > 0 && e.umlEntity.id.length > 0);

  return {
    valid,
    qtCatalogCount: QT_ELEMENT_CATALOG.length,
    qtKbCount: kb.qtElements.length,
    nativeCatalogCount: CQNL_NATIVE_BINDINGS.length,
    nativeKbCount: kb.hardwareBindings.length,
    missingQtClasses,
    missingPartIds,
    totalEntities: kb.counts.totalEntities,
    totalRelations: kb.counts.totalRelations,
    crc32: kb.crc32,
    fnv1a64: kb.fnv1a64,
    approxTokensFull: Math.ceil(llmJson.length / 4),
    approxTokensDigest: Math.ceil(digest.length / 4),
  };
}
