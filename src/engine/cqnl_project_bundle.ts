/**
 * Deterministic CQNL Project Bundle & Printable UML Specification Generator
 *
 * - Seals the ENTIRE IDE working set plus the full deployment package
 *   (`flashFiles`) into a canonical, zero-drift `.cqnl` envelope.
 * - Uses sorted-key canonical JSON, CRC32, and synchronous 64-bit FNV-1a
 *   verification (with CQNL 4dOS / HQ6T / BAN3 magic tags) so identical states
 *   always emit byte-for-byte identical files and any tampering/drift is caught
 *   immediately on open.
 * - Generates a self-contained, offline-printable HTML specification document
 *   with inline SVG UML Class & Relationship and State Machine diagrams.
 */

import { BAN3, MAGIC_HQ6T, hex32 } from './cqnl';
import { crc32, type FlashProjectFile } from './esp32_ide';
import type { Esp32BoardConfig } from './esp32s3';
import type { UiHwaSpec } from './ui_hwa';
import type { QtCanvasWidget } from './qt_wysiwyg';
import type { FbBindTarget } from './qt_fb1';
import type { QtLispHandler } from './lisp_handlers';
import type { Datastore6nfDiskState } from './datastore_6nf';
import type { HwaConsStore } from './hwa_cons';
import type { QuadbitLattice5D } from './quadbit_5d';
import type { VoxelWorld } from './voxel_world';
import type { EpocPlanet, EpocPlanetScope } from './epoc_planet';
import type { UmlModel } from './uml_to_scheme';
import type { NapkinSketchDoc } from './napkin_sketch';
import {
  ensureSpecContractFields,
  renderLlmContractJson,
  verifySpecEquivalence,
  type SpecificationDocument,
} from './uml_spec_doc';

export const CQNL_MAGIC_4DOS = 0x34644f53; // "4dOS"
export const CQNL_PROJECT_FORMAT = 'cqnl-project-seal-v1' as const;
export const CQNL_WORKING_SET_SCHEMA = 'cqnl-working-set-v1' as const;

export interface CqnlProjectWorkingSet {
  schema: typeof CQNL_WORKING_SET_SCHEMA;
  projectId: string | null;
  name: string;
  config: Esp32BoardConfig;
  uiSpec: UiHwaSpec;
  logicMode: 'lisp' | 'asm';
  displaySource: 'calc' | 'code';
  lispCode: string;
  asmCode: string;
  qtLayoutCpp: string;
  wysiwygAppName: string;
  wysiwygWidgets: QtCanvasWidget[];
  appliedAppName: string;
  appliedWidgets: QtCanvasWidget[];
  ideaPrompt: string;
  fbBindTarget: FbBindTarget;
  fileOverrides: Record<string, string>;
  customFiles: Array<{ path: string; content: string }>;
  handlers: QtLispHandler[];
  fsmStateId: string;
  disk6nf: Datastore6nfDiskState;
  hwaStore: HwaConsStore;
  quadbitLattice: QuadbitLattice5D;
  voxelWorld: VoxelWorld;
  epocPlanet: EpocPlanet;
  umlModel: UmlModel;
  projectScope: EpocPlanetScope;
  activeKitProjectId: string | null;
  napkinDoc: NapkinSketchDoc;
  specDoc: SpecificationDocument | null;
}

export interface CqnlDeploymentPackage {
  files: FlashProjectFile[];
  fileCount: number;
  totalBytes: number;
  packageCrc32: string;
  packageFnv1a64: string;
}

export interface CqnlProjectSeal {
  format: typeof CQNL_PROJECT_FORMAT;
  magic4dos: string;
  magicHq6t: string;
  ban3: string;
  canonicalBytes: number;
  payloadCrc32: string;
  payloadFnv1a64: string;
  deploymentFileCount: number;
  deploymentBytes: number;
  deploymentCrc32: string;
  deploymentFnv1a64: string;
}

export interface CqnlProjectEnvelope {
  format: typeof CQNL_PROJECT_FORMAT;
  magic: '4dOS';
  version: 1;
  seal: CqnlProjectSeal;
  payload: {
    workingSet: CqnlProjectWorkingSet;
    deploymentPackage: CqnlDeploymentPackage;
  };
}

export interface SealedCqnlProjectResult {
  text: string;
  filename: string;
  seal: CqnlProjectSeal;
  deploymentPackage: CqnlDeploymentPackage;
}

export interface OpenCqnlProjectResult {
  ok: boolean;
  driftDetected: boolean;
  errors: string[];
  workingSet?: CqnlProjectWorkingSet;
  deploymentPackage?: CqnlDeploymentPackage;
  seal?: CqnlProjectSeal;
}

const utf8Encoder = new TextEncoder();

/**
 * Recursively serializes values to JSON with strictly sorted object keys,
 * omitting `undefined` object properties so identical data always produces
 * byte-for-byte identical output.
 */
export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? JSON.stringify(value) : 'null';
  }
  if (Array.isArray(value)) {
    const items = value.map((item) => (item === undefined ? 'null' : canonicalStringify(item)));
    return `[${items.join(',')}]`;
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((k) => record[k] !== undefined)
      .sort();
    const entries = keys.map((k) => `${JSON.stringify(k)}:${canonicalStringify(record[k])}`);
    return `{${entries.join(',')}}`;
  }
  return 'null';
}

/** Synchronous 64-bit FNV-1a hash over UTF-8 bytes, returned as `0x` + 16 hex digits. */
export function fnv1a64Hex(text: string): string {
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

function crc32Hex(text: string): string {
  return hex32(crc32(utf8Encoder.encode(text)));
}

function safeProjectFilename(rawName: string): string {
  const slug = rawName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return `${slug || 'cqnl_project'}.cqnl`;
}

function normalizeDeploymentFiles(files: FlashProjectFile[]): FlashProjectFile[] {
  return files
    .map((f) => ({ path: String(f.path), content: String(f.content) }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

function buildDeploymentPackage(files: FlashProjectFile[]): CqnlDeploymentPackage {
  const normalized = normalizeDeploymentFiles(files);
  const canonicalFiles = canonicalStringify(normalized);
  const totalBytes = normalized.reduce((sum, f) => sum + utf8Encoder.encode(f.content).length, 0);
  return {
    files: normalized,
    fileCount: normalized.length,
    totalBytes,
    packageCrc32: crc32Hex(canonicalFiles),
    packageFnv1a64: fnv1a64Hex(canonicalFiles),
  };
}

/**
 * Seals the entire IDE working set and deployment package into a zero-drift,
 * deterministic `.cqnl` save-state file. No volatile timestamps are included
 * inside the sealed payload so repeated saves of the same state match byte-for-byte.
 */
export function sealCqnlProject(
  workingSet: CqnlProjectWorkingSet,
  deploymentFiles: FlashProjectFile[]
): SealedCqnlProjectResult {
  const deploymentPackage = buildDeploymentPackage(deploymentFiles);
  const canonicalWorkingSet = JSON.parse(canonicalStringify(workingSet)) as CqnlProjectWorkingSet;
  const payload = {
    deploymentPackage,
    workingSet: canonicalWorkingSet,
  };
  const payloadCanonical = canonicalStringify(payload);
  const payloadBytes = utf8Encoder.encode(payloadCanonical).length;

  const seal: CqnlProjectSeal = {
    format: CQNL_PROJECT_FORMAT,
    magic4dos: hex32(CQNL_MAGIC_4DOS),
    magicHq6t: hex32(MAGIC_HQ6T),
    ban3: hex32(BAN3),
    canonicalBytes: payloadBytes,
    payloadCrc32: crc32Hex(payloadCanonical),
    payloadFnv1a64: fnv1a64Hex(payloadCanonical),
    deploymentFileCount: deploymentPackage.fileCount,
    deploymentBytes: deploymentPackage.totalBytes,
    deploymentCrc32: deploymentPackage.packageCrc32,
    deploymentFnv1a64: deploymentPackage.packageFnv1a64,
  };

  const envelope: CqnlProjectEnvelope = {
    format: CQNL_PROJECT_FORMAT,
    magic: '4dOS',
    version: 1,
    seal,
    payload,
  };

  const headerLines = [
    `; CQNL-PROJECT-V1 (zero-drift deterministic save-state)`,
    `; MAGIC: ${seal.magic4dos} (4dOS) · HQ6T: ${seal.magicHq6t} · BAN3: ${seal.ban3}`,
    `; SEAL: CRC32=${seal.payloadCrc32} · FNV64=${seal.payloadFnv1a64} · BYTES=${seal.canonicalBytes}`,
    `; DEPLOY: FILES=${seal.deploymentFileCount} · BYTES=${seal.deploymentBytes} · CRC32=${seal.deploymentCrc32}`,
  ];

  const text = `${headerLines.join('\n')}\n${canonicalStringify(envelope)}\n`;

  return {
    text,
    filename: safeProjectFilename(workingSet.name || workingSet.wysiwygAppName || 'cqnl_project'),
    seal,
    deploymentPackage,
  };
}

/**
 * Parses and deterministically verifies a `.cqnl` save-state bundle.
 * Flags any byte drift, header mismatch, or missing deployment files.
 */
export function openCqnlProject(rawText: string): OpenCqnlProjectResult {
  const errors: string[] = [];
  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    return { ok: false, driftDetected: false, errors: ['Empty project file.'] };
  }

  const lines = rawText.replace(/^\uFEFF/, '').split(/\r?\n/);
  const headerLines: string[] = [];
  let bodyStart = 0;
  while (bodyStart < lines.length) {
    const trimmed = lines[bodyStart].trim();
    if (trimmed.length === 0 || trimmed.startsWith(';')) {
      if (trimmed.startsWith(';')) headerLines.push(trimmed);
      bodyStart += 1;
    } else {
      break;
    }
  }

  const jsonBody = lines.slice(bodyStart).join('\n').trim();
  if (!jsonBody) {
    return { ok: false, driftDetected: false, errors: ['Missing CQNL JSON envelope body.'] };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonBody);
  } catch (err) {
    return {
      ok: false,
      driftDetected: true,
      errors: [`Invalid JSON in CQNL project file: ${err instanceof Error ? err.message : String(err)}`],
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, driftDetected: false, errors: ['CQNL project root must be an object.'] };
  }

  const env = parsed as Partial<CqnlProjectEnvelope>;
  if (env.format !== CQNL_PROJECT_FORMAT || env.magic !== '4dOS' || env.version !== 1) {
    return {
      ok: false,
      driftDetected: false,
      errors: ['Unsupported or unrecognized CQNL project format header.'],
    };
  }

  if (!env.seal || typeof env.seal !== 'object' || !env.payload || typeof env.payload !== 'object') {
    return {
      ok: false,
      driftDetected: false,
      errors: ['CQNL project envelope is missing seal or payload.'],
    };
  }

  const { workingSet, deploymentPackage } = env.payload;
  if (!workingSet || typeof workingSet !== 'object' || !deploymentPackage || !Array.isArray(deploymentPackage.files)) {
    return {
      ok: false,
      driftDetected: false,
      errors: ['CQNL payload is missing workingSet or deploymentPackage.files.'],
    };
  }

  if (workingSet.schema !== CQNL_WORKING_SET_SCHEMA) {
    errors.push(`Unexpected workingSet schema "${String((workingSet as { schema?: unknown }).schema)}".`);
  }

  let driftDetected = false;
  const payloadCanonical = canonicalStringify(env.payload);
  const actualPayloadBytes = utf8Encoder.encode(payloadCanonical).length;
  const actualPayloadCrc32 = crc32Hex(payloadCanonical);
  const actualPayloadFnv1a64 = fnv1a64Hex(payloadCanonical);

  if (env.seal.magic4dos !== hex32(CQNL_MAGIC_4DOS) || env.seal.magicHq6t !== hex32(MAGIC_HQ6T) || env.seal.ban3 !== hex32(BAN3)) {
    driftDetected = true;
    errors.push('CQNL magic constants mismatch (expected 4dOS / HQ6T / BAN3).');
  }
  if (actualPayloadBytes !== env.seal.canonicalBytes) {
    driftDetected = true;
    errors.push(`Payload size drift: expected ${env.seal.canonicalBytes} bytes, got ${actualPayloadBytes}.`);
  }
  if (actualPayloadCrc32 !== env.seal.payloadCrc32) {
    driftDetected = true;
    errors.push(`Payload CRC32 drift: expected ${env.seal.payloadCrc32}, got ${actualPayloadCrc32}.`);
  }
  if (actualPayloadFnv1a64 !== env.seal.payloadFnv1a64) {
    driftDetected = true;
    errors.push(`Payload FNV1a-64 drift: expected ${env.seal.payloadFnv1a64}, got ${actualPayloadFnv1a64}.`);
  }

  const normalizedFiles = normalizeDeploymentFiles(deploymentPackage.files);
  const canonicalFiles = canonicalStringify(normalizedFiles);
  const actualDeployBytes = normalizedFiles.reduce((sum, f) => sum + utf8Encoder.encode(f.content).length, 0);
  const actualDeployCrc32 = crc32Hex(canonicalFiles);
  const actualDeployFnv1a64 = fnv1a64Hex(canonicalFiles);

  if (
    normalizedFiles.length !== deploymentPackage.fileCount ||
    normalizedFiles.length !== env.seal.deploymentFileCount
  ) {
    driftDetected = true;
    errors.push(
      `Deployment file count drift: seal expects ${env.seal.deploymentFileCount}, found ${normalizedFiles.length}.`
    );
  }
  if (actualDeployBytes !== deploymentPackage.totalBytes || actualDeployBytes !== env.seal.deploymentBytes) {
    driftDetected = true;
    errors.push(`Deployment byte size drift: seal expects ${env.seal.deploymentBytes}, found ${actualDeployBytes}.`);
  }
  if (actualDeployCrc32 !== deploymentPackage.packageCrc32 || actualDeployCrc32 !== env.seal.deploymentCrc32) {
    driftDetected = true;
    errors.push(`Deployment CRC32 drift: seal expects ${env.seal.deploymentCrc32}, found ${actualDeployCrc32}.`);
  }
  if (actualDeployFnv1a64 !== deploymentPackage.packageFnv1a64 || actualDeployFnv1a64 !== env.seal.deploymentFnv1a64) {
    driftDetected = true;
    errors.push(`Deployment FNV1a-64 drift: seal expects ${env.seal.deploymentFnv1a64}, found ${actualDeployFnv1a64}.`);
  }

  // Also verify human-readable `; SEAL:` and `; DEPLOY:` comment lines if present
  const sealHeader = headerLines.find((l) => l.startsWith('; SEAL:'));
  if (sealHeader) {
    const crcMatch = sealHeader.match(/CRC32=(0x[0-9a-fA-F]+)/);
    const fnvMatch = sealHeader.match(/FNV64=(0x[0-9a-fA-F]+)/);
    if (crcMatch && crcMatch[1].toLowerCase() !== actualPayloadCrc32.toLowerCase()) {
      driftDetected = true;
      errors.push(`Header comment CRC32 mismatch (${crcMatch[1]} vs ${actualPayloadCrc32}).`);
    }
    if (fnvMatch && fnvMatch[1].toLowerCase() !== actualPayloadFnv1a64.toLowerCase()) {
      driftDetected = true;
      errors.push(`Header comment FNV64 mismatch (${fnvMatch[1]} vs ${actualPayloadFnv1a64}).`);
    }
  }

  if (errors.length > 0) {
    return { ok: false, driftDetected, errors };
  }

  return {
    ok: true,
    driftDetected: false,
    errors: [],
    workingSet,
    deploymentPackage: {
      ...deploymentPackage,
      files: normalizedFiles,
    },
    seal: env.seal,
  };
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function truncateText(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function buildClassDiagramSvg(spec: SpecificationDocument): string {
  if (spec.classes.length === 0) {
    return `<div class="empty-diagram">No UML classes defined yet. Add classes in UML→Scheme to render the class diagram.</div>`;
  }

  const cols = Math.min(3, Math.max(1, Math.ceil(Math.sqrt(spec.classes.length))));
  const boxW = 248;
  const colGap = 52;
  const rowGap = 56;
  const padX = 28;
  const padY = 28;

  const boxMeta = spec.classes.map((cls) => {
    const attrLines = cls.attributes.slice(0, 6);
    const opLines = cls.operations.slice(0, 5);
    const invLines = cls.invariants.slice(0, 2);
    const bodyHeight =
      52 +
      Math.max(1, attrLines.length) * 14 +
      10 +
      Math.max(1, opLines.length) * 14 +
      (invLines.length > 0 ? 14 + invLines.length * 13 : 0) +
      14;
    return { cls, attrLines, opLines, invLines, h: bodyHeight };
  });

  const rows = Math.ceil(boxMeta.length / cols);
  const rowHeights: number[] = [];
  for (let r = 0; r < rows; r += 1) {
    let maxH = 110;
    for (let c = 0; c < cols; c += 1) {
      const idx = r * cols + c;
      if (idx < boxMeta.length) maxH = Math.max(maxH, boxMeta[idx].h);
    }
    rowHeights.push(maxH);
  }

  const positions = new Map<string, { x: number; y: number; w: number; h: number }>();
  const rowY: number[] = [];
  let cursorY = padY;
  for (let r = 0; r < rows; r += 1) {
    rowY.push(cursorY);
    cursorY += rowHeights[r] + rowGap;
  }

  boxMeta.forEach((item, idx) => {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const x = padX + c * (boxW + colGap);
    const y = rowY[r];
    positions.set(item.cls.name, { x, y, w: boxW, h: item.h });
  });

  const totalW = padX * 2 + cols * boxW + (cols - 1) * colGap;
  const totalH = Math.max(180, cursorY - rowGap + padY);

  const relationSvgs = spec.relations
    .map((rel, idx) => {
      const from = positions.get(rel.from);
      const to = positions.get(rel.to);
      if (!from || !to) return '';
      const fcx = from.x + from.w / 2;
      const fcy = from.y + from.h / 2;
      const tcx = to.x + to.w / 2;
      const tcy = to.y + to.h / 2;

      if (rel.from === rel.to) {
        const sx = from.x + from.w;
        const sy = from.y + 26;
        return `<path d="M ${sx} ${sy} C ${sx + 34} ${sy - 20}, ${sx + 34} ${sy + 36}, ${sx} ${sy + 26}" fill="none" stroke="#475569" stroke-width="1.4" marker-end="url(#uml-arrow)" />` +
          `<text x="${sx + 20}" y="${sy - 6}" font-size="9" fill="#334155" font-family="ui-monospace, monospace">${escapeHtml(truncateText(rel.label || rel.kind, 18))}</text>`;
      }

      const dx = tcx - fcx;
      const dy = tcy - fcy;
      const sx = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? from.x + from.w : from.x) : fcx;
      const sy = Math.abs(dx) > Math.abs(dy) ? fcy : (dy > 0 ? from.y + from.h : from.y);
      const ex = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? to.x : to.x + to.w) : tcx;
      const ey = Math.abs(dx) > Math.abs(dy) ? tcy : (dy > 0 ? to.y : to.y + to.h);
      const mx = (sx + ex) / 2;
      const my = (sy + ey) / 2 - (idx % 2 === 0 ? 8 : -10);
      const isDashed = rel.kind === 'dependency' || rel.kind === 'realizes' || rel.kind === 'uses';
      const marker =
        rel.kind === 'inherits' || rel.kind === 'extends'
          ? 'url(#uml-inherit)'
          : rel.kind === 'composes'
            ? 'url(#uml-comp)'
            : 'url(#uml-arrow)';

      return (
        `<path d="M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" fill="none" stroke="#334155" stroke-width="1.4"${isDashed ? ' stroke-dasharray="5 3"' : ''} marker-end="${marker}" />` +
        `<rect x="${(mx - 42).toFixed(1)}" y="${(my - 9).toFixed(1)}" width="84" height="14" rx="2" fill="#ffffff" fill-opacity="0.92" />` +
        `<text x="${mx.toFixed(1)}" y="${(my + 1).toFixed(1)}" text-anchor="middle" font-size="9" fill="#0f172a" font-family="ui-monospace, monospace">${escapeHtml(truncateText(rel.label || rel.kind, 18))}</text>`
      );
    })
    .join('\n');

  const classSvgs = boxMeta
    .map(({ cls, attrLines, opLines, invLines, h }) => {
      const pos = positions.get(cls.name)!;
      let y = pos.y;
      const headerBg = cls.core === 1 ? '#ecfdf5' : '#f0f9ff';
      const accent = cls.core === 1 ? '#047857' : '#0369a1';
      const out: string[] = [
        `<g>`,
        `<rect x="${pos.x}" y="${y}" width="${pos.w}" height="${h}" rx="5" fill="#ffffff" stroke="#334155" stroke-width="1.4" />`,
        `<rect x="${pos.x + 0.7}" y="${y + 0.7}" width="${pos.w - 1.4}" height="44" rx="4" fill="${headerBg}" />`,
        `<text x="${pos.x + 10}" y="${y + 16}" font-size="9" fill="${accent}" font-family="ui-monospace, monospace">&lt;&lt;${escapeHtml(cls.stereotype)}&gt;&gt;</text>`,
        `<text x="${pos.x + pos.w - 10}" y="${y + 16}" text-anchor="end" font-size="8.5" fill="#475569" font-family="ui-monospace, monospace">C${cls.core}·S${cls.threadSlot}</text>`,
        `<text x="${pos.x + pos.w / 2}" y="${y + 34}" text-anchor="middle" font-size="13" font-weight="700" fill="#0f172a" font-family="ui-sans-serif, system-ui, sans-serif">${escapeHtml(truncateText(cls.name, 26))}</text>`,
      ];
      y += 45;
      out.push(`<line x1="${pos.x}" y1="${y}" x2="${pos.x + pos.w}" y2="${y}" stroke="#64748b" stroke-width="1" />`);
      y += 14;
      if (attrLines.length === 0) {
        out.push(`<text x="${pos.x + 10}" y="${y}" font-size="9.5" fill="#94a3b8" font-family="ui-monospace, monospace">(no attributes)</text>`);
        y += 14;
      } else {
        for (const a of attrLines) {
          out.push(`<text x="${pos.x + 10}" y="${y}" font-size="9.5" fill="#1e293b" font-family="ui-monospace, monospace">${escapeHtml(truncateText(a, 36))}</text>`);
          y += 14;
        }
      }
      y -= 4;
      out.push(`<line x1="${pos.x}" y1="${y}" x2="${pos.x + pos.w}" y2="${y}" stroke="#cbd5e1" stroke-width="1" />`);
      y += 14;
      if (opLines.length === 0) {
        out.push(`<text x="${pos.x + 10}" y="${y}" font-size="9.5" fill="#94a3b8" font-family="ui-monospace, monospace">(no operations)</text>`);
        y += 14;
      } else {
        for (const o of opLines) {
          out.push(`<text x="${pos.x + 10}" y="${y}" font-size="9.5" fill="#0f172a" font-family="ui-monospace, monospace">${escapeHtml(truncateText(o, 36))}</text>`);
          y += 14;
        }
      }
      if (invLines.length > 0) {
        y -= 4;
        out.push(`<line x1="${pos.x}" y1="${y}" x2="${pos.x + pos.w}" y2="${y}" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="3 2" />`);
        y += 13;
        for (const inv of invLines) {
          out.push(`<text x="${pos.x + 10}" y="${y}" font-size="8.5" fill="#047857" font-family="ui-monospace, monospace">{inv: ${escapeHtml(truncateText(inv, 31))}}</text>`);
          y += 13;
        }
      }
      out.push(`</g>`);
      return out.join('\n');
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="100%" role="img" aria-label="UML Class and Relationship Diagram">
    <defs>
      <marker id="uml-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M 0 1 L 9 5 L 0 9" fill="none" stroke="#334155" stroke-width="1.5" />
      </marker>
      <marker id="uml-inherit" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
        <path d="M 1 1 L 11 6 L 1 11 z" fill="#ffffff" stroke="#334155" stroke-width="1.4" />
      </marker>
      <marker id="uml-comp" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
        <path d="M 1 6 L 6 2 L 11 6 L 6 10 z" fill="#334155" stroke="#334155" stroke-width="1" />
      </marker>
    </defs>
    ${relationSvgs}
    ${classSvgs}
  </svg>`;
}

function buildStateMachineSvg(spec: SpecificationDocument): string {
  if (spec.states.length === 0) {
    return `<div class="empty-diagram">No UML state transitions defined yet.</div>`;
  }

  const nodeNames: string[] = [];
  const seen = new Set<string>();
  for (const s of spec.states) {
    if (!seen.has(s.from)) {
      seen.add(s.from);
      nodeNames.push(s.from);
    }
    if (!seen.has(s.to)) {
      seen.add(s.to);
      nodeNames.push(s.to);
    }
  }

  const count = nodeNames.length;
  const cx = 360;
  const cy = count <= 2 ? 120 : 175;
  const rx = count <= 2 ? 170 : 250;
  const ry = count <= 2 ? 0 : 112;
  const nodeW = 128;
  const nodeH = 42;
  const totalW = 720;
  const totalH = count <= 2 ? 230 : 350;

  const coords = new Map<string, { x: number; y: number }>();
  nodeNames.forEach((name, idx) => {
    const angle = -Math.PI / 2 + (idx / Math.max(1, count)) * Math.PI * 2;
    const x = count === 1 ? cx : cx + Math.cos(angle) * rx;
    const y = count <= 2 ? cy : cy + Math.sin(angle) * ry;
    coords.set(name, { x, y });
  });

  const firstNode = coords.get(nodeNames[0])!;
  const initMarker =
    `<circle cx="${(firstNode.x - nodeW / 2 - 34).toFixed(1)}" cy="${firstNode.y.toFixed(1)}" r="7" fill="#0f172a" />` +
    `<line x1="${(firstNode.x - nodeW / 2 - 27).toFixed(1)}" y1="${firstNode.y.toFixed(1)}" x2="${(firstNode.x - nodeW / 2 - 2).toFixed(1)}" y2="${firstNode.y.toFixed(1)}" stroke="#0f172a" stroke-width="1.5" marker-end="url(#fsm-arrow)" />`;

  const edges = spec.states
    .map((tr, idx) => {
      const from = coords.get(tr.from);
      const to = coords.get(tr.to);
      if (!from || !to) return '';
      const label = tr.guard ? `${tr.event} [${tr.guard}]` : tr.event;
      if (tr.from === tr.to) {
        const sx = from.x + nodeW / 2 - 14;
        const sy = from.y - nodeH / 2;
        return (
          `<path d="M ${sx} ${sy} C ${sx + 28} ${sy - 36}, ${sx - 28} ${sy - 36}, ${sx - 18} ${sy}" fill="none" stroke="#0369a1" stroke-width="1.4" marker-end="url(#fsm-arrow)" />` +
          `<text x="${sx}" y="${sy - 30}" text-anchor="middle" font-size="8.5" fill="#0c4a6e" font-family="ui-monospace, monospace">${escapeHtml(truncateText(label, 22))}</text>`
        );
      }
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const curveOffset = (idx % 2 === 0 ? 1 : -1) * 18;
      const nx = -uy * curveOffset;
      const ny = ux * curveOffset;
      const sx = from.x + ux * (nodeW / 2);
      const sy = from.y + uy * (nodeH / 2);
      const ex = to.x - ux * (nodeW / 2);
      const ey = to.y - uy * (nodeH / 2);
      const mx = (sx + ex) / 2 + nx;
      const my = (sy + ey) / 2 + ny;
      return (
        `<path d="M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}" fill="none" stroke="#0369a1" stroke-width="1.4" marker-end="url(#fsm-arrow)" />` +
        `<rect x="${(mx - 48).toFixed(1)}" y="${(my - 8).toFixed(1)}" width="96" height="13" rx="2" fill="#ffffff" fill-opacity="0.92" />` +
        `<text x="${mx.toFixed(1)}" y="${(my + 2).toFixed(1)}" text-anchor="middle" font-size="8.5" fill="#0c4a6e" font-family="ui-monospace, monospace">${escapeHtml(truncateText(label, 22))}</text>`
      );
    })
    .join('\n');

  const nodes = nodeNames
    .map((name) => {
      const p = coords.get(name)!;
      return (
        `<g>` +
        `<rect x="${(p.x - nodeW / 2).toFixed(1)}" y="${(p.y - nodeH / 2).toFixed(1)}" width="${nodeW}" height="${nodeH}" rx="12" fill="#f8fafc" stroke="#0f172a" stroke-width="1.6" />` +
        `<text x="${p.x.toFixed(1)}" y="${(p.y + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#0f172a" font-family="ui-monospace, monospace">${escapeHtml(truncateText(name, 16))}</text>` +
        `</g>`
      );
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="100%" role="img" aria-label="UML State Machine Diagram">
    <defs>
      <marker id="fsm-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M 0 1 L 9 5 L 0 9 z" fill="#0369a1" />
      </marker>
    </defs>
    ${initMarker}
    ${edges}
    ${nodes}
  </svg>`;
}

/**
 * Produces a standalone, offline-printable HTML5 specification document
 * containing inline SVG UML Class & Relationship and State Machine diagrams.
 */
export function buildPrintableSpecHtml(rawSpec: SpecificationDocument): string {
  const spec = ensureSpecContractFields(rawSpec);
  const equiv = verifySpecEquivalence(spec);
  const llmJson = renderLlmContractJson(spec);
  const isSealed = spec.status === 'contract_sealed' && Boolean(spec.contractSeal);
  const sealCrc = spec.contractSeal?.crc32 ?? spec.semanticCrc32;
  const classSvg = buildClassDiagramSvg(spec);
  const stateSvg = buildStateMachineSvg(spec);

  const bindingsRows =
    spec.bindings.length > 0
      ? spec.bindings
          .map(
            (b) => `<tr>
              <td class="mono">${escapeHtml(b.partId)}</td>
              <td>${escapeHtml(b.label)}</td>
              <td class="mono">${escapeHtml(b.hwKind)}</td>
              <td class="mono">${escapeHtml(b.pins)}</td>
              <td>${escapeHtml(b.role)}</td>
              <td class="mono">${escapeHtml(b.datumSource)}</td>
            </tr>`
          )
          .join('\n')
      : `<tr><td colspan="6" class="muted">No hardware part bindings declared.</td></tr>`;

  const stateRows =
    spec.states.length > 0
      ? spec.states
          .map(
            (s) => `<tr>
              <td class="mono">${escapeHtml(s.owner)}</td>
              <td class="mono">${escapeHtml(s.from)}</td>
              <td class="mono">${escapeHtml(s.event)}</td>
              <td class="mono">${escapeHtml(s.guard || '—')}</td>
              <td class="mono">${escapeHtml(s.to)}</td>
              <td class="mono">${escapeHtml(s.action || '—')}</td>
            </tr>`
          )
          .join('\n')
      : `<tr><td colspan="6" class="muted">No transitions defined.</td></tr>`;

  const roundRows =
    spec.rounds.length > 0
      ? spec.rounds
          .map(
            (r) => `<tr>
              <td class="mono">R${r.round}</td>
              <td>${escapeHtml(r.source)}</td>
              <td class="mono">${r.score}%</td>
              <td>${r.ratified ? 'Ratified' : 'Draft'}</td>
              <td>${escapeHtml(r.summary)}</td>
            </tr>`
          )
          .join('\n')
      : `<tr><td colspan="5" class="muted">Initial deterministic snapshot (no refinement rounds recorded yet).</td></tr>`;

  const renderStoryList = (title: string, items: string[], accent: string) =>
    `<div class="story-card" style="border-top: 3px solid ${accent};">
      <h3>${escapeHtml(title)} (${items.length})</h3>
      ${
        items.length > 0
          ? `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
          : `<p class="muted">None recorded.</p>`
      }
    </div>`;

  const renderStringItems = (items: string[], emptyMsg: string) =>
    items.length > 0
      ? `<ul>${items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`
      : `<p class="muted">${escapeHtml(emptyMsg)}</p>`;

  const epocSummary = spec.hardware.epocEnabled
    ? spec.hardware.epocSummary
    : `Single-node (${spec.hardware.epocSummary || 'local MCU'})`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(spec.title)} — CQNL Printable Specification</title>
  <style>
    @page { size: letter portrait; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      background: #f1f5f9;
      color: #0f172a;
      font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      font-size: 12px;
      line-height: 1.5;
    }
    .sheet {
      max-width: 960px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      padding: 28px 32px;
    }
    .print-bar {
      max-width: 960px;
      margin: 0 auto 12px auto;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    .print-btn {
      background: #0284c7;
      color: #ffffff;
      border: none;
      border-radius: 5px;
      padding: 8px 14px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .print-btn:hover { background: #0369a1; }
    .doc-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 14px;
      margin-bottom: 20px;
    }
    h1 { margin: 0 0 4px 0; font-size: 20px; line-height: 1.2; }
    h2 {
      margin: 22px 0 8px 0;
      font-size: 13px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: #0369a1;
      border-bottom: 1px solid #e2e8f0;
      padding-bottom: 4px;
    }
    h3 { margin: 0 0 6px 0; font-size: 12px; }
    .badge {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 4px;
      font-family: ui-monospace, monospace;
      font-size: 11px;
      font-weight: 700;
      border: 1px solid ${isSealed ? '#059669' : '#d97706'};
      background: ${isSealed ? '#ecfdf5' : '#fffbeb'};
      color: ${isSealed ? '#065f46' : '#92400e'};
      white-space: nowrap;
    }
    .meta-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      margin: 12px 0 18px 0;
    }
    .meta-box {
      border: 1px solid #e2e8f0;
      border-radius: 5px;
      padding: 8px 10px;
      background: #f8fafc;
    }
    .meta-label { font-size: 10px; color: #64748b; text-transform: uppercase; letter-spacing: 0.04em; }
    .meta-value { font-family: ui-monospace, monospace; font-size: 11px; font-weight: 600; margin-top: 2px; }
    .diagram-frame {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 10px;
      background: #ffffff;
      overflow-x: auto;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .empty-diagram {
      padding: 20px;
      text-align: center;
      color: #64748b;
      font-style: italic;
    }
    .story-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 10px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .story-card {
      border: 1px solid #e2e8f0;
      border-radius: 5px;
      padding: 10px 12px;
      background: #f8fafc;
    }
    .story-card ul, ul { margin: 4px 0 0 16px; padding: 0; }
    li { margin-bottom: 3px; }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 6px;
      font-size: 11px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 5px 7px;
      text-align: left;
      vertical-align: top;
    }
    th { background: #f1f5f9; font-weight: 600; color: #334155; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 10.5px; }
    .muted { color: #64748b; font-style: italic; }
    .axiom {
      border-left: 3px solid #0284c7;
      background: #f0f9ff;
      padding: 8px 12px;
      font-family: ui-monospace, monospace;
      font-size: 11px;
      margin: 8px 0 14px 0;
    }
    .two-col {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .doc-footer {
      margin-top: 24px;
      padding-top: 10px;
      border-top: 1px solid #cbd5e1;
      display: flex;
      justify-content: space-between;
      font-family: ui-monospace, monospace;
      font-size: 10px;
      color: #475569;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .print-bar { display: none !important; }
      .sheet { border: none; border-radius: 0; padding: 0; max-width: none; }
      h2 { page-break-after: avoid; break-after: avoid; }
    }
  </style>
</head>
<body>
  <div class="print-bar">
    <span class="mono">CQNL Specification · ${escapeHtml(spec.id)} · v${spec.version}</span>
    <button type="button" class="print-btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <main class="sheet">
    <header class="doc-header">
      <div>
        <h1>${escapeHtml(spec.title)}</h1>
        <div class="mono" style="color:#475569;">ID: ${escapeHtml(spec.id)} · Version ${spec.version} · Updated ${escapeHtml(spec.updatedAt)}</div>
        ${spec.ideaPrompt ? `<p style="margin:6px 0 0 0;color:#334155;"><strong>Idea Prompt:</strong> ${escapeHtml(spec.ideaPrompt)}</p>` : ''}
      </div>
      <div class="badge">${isSealed ? 'SOFTWARE CONTRACT · SEALED' : 'OPEN WORKING SPEC'} · v${spec.version}</div>
    </header>

    <section>
      <h2>Preamble</h2>
      ${(spec.prosePreamble || '')
        .split(/\n\n+/)
        .filter((p) => p.trim().length > 0)
        .map((p) => `<p style="margin:0 0 8px 0;line-height:1.55;color:#1e293b;">${escapeHtml(p)}</p>`)
        .join('\n      ')}
      <h3>Executive Summary</h3>
      <p>${escapeHtml(spec.executiveSummary)}</p>
      <div class="axiom">${escapeHtml(spec.groundingAxiom)}</div>
      <div class="meta-grid">
        <div class="meta-box">
          <div class="meta-label">Chip / Profile</div>
          <div class="meta-value">${escapeHtml(spec.hardware.chipLabel)} · ${escapeHtml(spec.hardware.profileLabel)}</div>
        </div>
        <div class="meta-box">
          <div class="meta-label">Display / Screen</div>
          <div class="meta-value">${escapeHtml(spec.hardware.screenSummary)}</div>
        </div>
        <div class="meta-box">
          <div class="meta-label">EPOC Topology</div>
          <div class="meta-value">${escapeHtml(epocSummary)}</div>
        </div>
      </div>
    </section>

    <section>
      <h2>1. UML Class &amp; Relationship Diagram</h2>
      <div class="diagram-frame">${classSvg}</div>
    </section>

    <section>
      <h2>2. UML State Machine Diagram</h2>
      <div class="diagram-frame">${stateSvg}</div>
      <table>
        <thead><tr><th>Owner</th><th>From</th><th>Event</th><th>Guard</th><th>To</th><th>Action</th></tr></thead>
        <tbody>${stateRows}</tbody>
      </table>
    </section>

    <section>
      <h2>3. Datum / Factum / Qualia Stories</h2>
      <div class="story-grid">
        ${renderStoryList('Datum (Inputs & Signals)', spec.stories.datum, '#0284c7')}
        ${renderStoryList('Factum (Contracts & Effects)', spec.stories.factum, '#059669')}
        ${renderStoryList('Qualia (Experience & Safety)', spec.stories.qualia, '#7c3aed')}
      </div>
    </section>

    <section>
      <h2>4. Hardware &amp; Native Part Bindings</h2>
      <table>
        <thead><tr><th>Part ID</th><th>Label</th><th>Kind</th><th>Pins</th><th>Role</th><th>Datum Source</th></tr></thead>
        <tbody>${bindingsRows}</tbody>
      </table>
    </section>

    <section>
      <h2>5. Verification, Boundaries &amp; Non-Claims</h2>
      <p class="mono">Contracts: ${spec.verification.passedCount}/${spec.verification.contractCount} passed (${spec.verification.allContractsPass ? 'PASS' : 'NEEDS WORK'}) · VM Cycles: ${spec.verification.vmCycles} · ASM Ops: ${spec.verification.asmOps}</p>
      <div class="two-col">
        <div>
          <h3>Boundary Checks</h3>
          ${renderStringItems(spec.verification.boundaryChecks, 'No boundary checks recorded.')}
        </div>
        <div>
          <h3>Explicit Non-Claims</h3>
          ${renderStringItems(spec.verification.nonClaims, 'No non-claims listed.')}
        </div>
      </div>
    </section>

    <section>
      <h2>6. Refinement History &amp; Human-AI Quorum</h2>
      <div class="meta-grid">
        <div class="meta-box">
          <div class="meta-label">Human Sign-Off</div>
          <div class="meta-value">${spec.quorum.humanApproved ? escapeHtml(`SIGNED (${spec.quorum.humanSigner || 'student'})`) : 'PENDING'}</div>
        </div>
        <div class="meta-box">
          <div class="meta-label">AI Sign-Off</div>
          <div class="meta-value">${spec.quorum.aiApproved ? escapeHtml(`SIGNED (${spec.quorum.aiSigner || 'cqnl-verifier'})`) : 'PENDING'}</div>
        </div>
        <div class="meta-box">
          <div class="meta-label">Human ≡ LLM Equivalence</div>
          <div class="meta-value">${equiv.equivalent ? escapeHtml(`VERIFIED (${spec.semanticCrc32})`) : 'DRIFT DETECTED'}</div>
        </div>
      </div>
      ${
        spec.reopenHistory.length > 0
          ? `<p class="mono"><strong>Reopen Log:</strong> ${spec.reopenHistory
              .map((ev) => escapeHtml(`v${ev.fromVersion} (${ev.previousSealCrc32}) reopened by ${ev.reopenedBy}: ${ev.reason}`))
              .join(' | ')}</p>`
          : ''
      }
      <table>
        <thead><tr><th>Round</th><th>Source</th><th>Score</th><th>Status</th><th>Summary</th></tr></thead>
        <tbody>${roundRows}</tbody>
      </table>
    </section>

    <section>
      <h2>7. Generation &amp; Provenance Logs (${spec.generationLogs.length})</h2>
      <table>
        <thead><tr><th>#</th><th>Timestamp</th><th>Level</th><th>Stage / Actor</th><th>Message &amp; Detail</th></tr></thead>
        <tbody>${
          spec.generationLogs.length > 0
            ? spec.generationLogs
                .map(
                  (e) =>
                    `<tr><td class="mono">${String(e.seq).padStart(4, '0')}</td><td class="mono">${escapeHtml(e.timestamp)}</td><td class="mono"><strong>${escapeHtml(e.level.toUpperCase())}</strong></td><td class="mono">${escapeHtml(e.stage)}${e.actor ? `<br/><span style="color:#64748b;">${escapeHtml(e.actor)}</span>` : ''}</td><td>${escapeHtml(e.message)}${e.detail ? `<pre class="mono" style="margin:4px 0 0 0;white-space:pre-wrap;word-break:break-word;color:#475569;">${escapeHtml(e.detail)}</pre>` : ''}</td></tr>`
                )
                .join('')
            : '<tr><td colspan="5" class="muted">No generation provenance entries recorded yet.</td></tr>'
        }</tbody>
      </table>
    </section>

    <section>
      <h2>8. Appendix — LLM-Equivalent Contract (cqnl-llm-contract-v1)</h2>
      <p class="mono">Canonical machine-readable twin sharing semantic hash ${escapeHtml(spec.semanticHash)} (CRC32 ${escapeHtml(spec.semanticCrc32)}).</p>
      <pre class="mono" style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:6px;padding:10px;white-space:pre-wrap;word-break:break-word;font-size:9px;line-height:1.4;">${escapeHtml(llmJson)}</pre>
    </section>

    <footer class="doc-footer">
      <span>${isSealed ? 'CQNL Software Contract (Human-AI Quorum)' : 'CQNL Open Working Spec'} · 4dOS=${hex32(CQNL_MAGIC_4DOS)} · HQ6T=${hex32(MAGIC_HQ6T)}</span>
      <span>SEMANTIC-CRC32=${escapeHtml(sealCrc)}</span>
    </footer>
  </main>
</body>
</html>
`;
}
