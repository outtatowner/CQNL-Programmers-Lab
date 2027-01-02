/**
 * Pure-logic registry and live telemetry builder unifying the 10 Scope 5D->()
 * family panels: Scope, EPOC, UML->Scheme, 5D->1D, 3D+t, HWA Edit, Qt<T>.,
 * Code, 6NF, and FSM.
 *
 * Also defines the single source of truth for secondary IDE panels hidden in
 * the header dropdown menu.
 */

import type { ScopeChannelId } from './oscilloscope_5d';
import { SCOPE_CHANNELS } from './oscilloscope_5d';

export type ScopeFamilyTabId =
  | 'oscilloscope'
  | 'epoc'
  | 'uml'
  | 'quadbit5d'
  | 'narrative'
  | 'hwa'
  | 'wysiwyg'
  | 'logic'
  | 'datastore'
  | 'handlers';

export type SecondaryIdeTabId =
  | 'voxel'
  | 'tensor'
  | 'sketch'
  | 'idea'
  | 'debug'
  | 'trace'
  | 'http'
  | 'cqnlnet'
  | 'kit'
  | 'library'
  | 'package'
  | 'guide';

export interface ScopePanelSpec {
  id: ScopeFamilyTabId;
  shortLabel: string;
  fullTitle: string;
  channelId: ScopeChannelId;
  accentHex: string;
  roleHint: string;
  /** Panels most directly coupled downstream/upstream in the causal pipeline */
  coupledIds: ReadonlyArray<ScopeFamilyTabId>;
}

export const PRIMARY_SCOPE_PANELS: ReadonlyArray<ScopePanelSpec> = [
  {
    id: 'oscilloscope',
    shortLabel: 'Scope 5D→()',
    fullTitle: '5D → 4D → 3D → 2D → 1D → () || HWA Oscilloscope',
    channelId: 'hwa',
    accentHex: '#2DD4BF',
    roleHint: '6-CH Narrative Debugger',
    coupledIds: ['epoc', 'uml', 'quadbit5d', 'hwa', 'logic'],
  },
  {
    id: 'epoc',
    shortLabel: 'EPOC',
    fullTitle: 'EPOC · EBBE Planet On a Chip',
    channelId: '4d',
    accentHex: '#38BDF8',
    roleHint: '44:16:4 Bus · Quorum',
    coupledIds: ['uml', 'quadbit5d', 'oscilloscope', 'hwa'],
  },
  {
    id: 'uml',
    shortLabel: 'UML→Scheme',
    fullTitle: 'UML 2.x → Executable Scheme',
    channelId: '5d',
    accentHex: '#A78BFA',
    roleHint: 'Contracts · Codegen',
    coupledIds: ['epoc', 'logic', 'wysiwyg', 'oscilloscope'],
  },
  {
    id: 'quadbit5d',
    shortLabel: '5D→1D',
    fullTitle: '5D → 1D Quadbit Paradigm IDE',
    channelId: '3d',
    accentHex: '#34D399',
    roleHint: '64×2b Morton Bijection',
    coupledIds: ['hwa', 'narrative', 'logic', 'oscilloscope'],
  },
  {
    id: 'narrative',
    shortLabel: '3D+t',
    fullTitle: '3D+t Narrative Development Interface',
    channelId: '5d',
    accentHex: '#A78BFA',
    roleHint: 'Spatial Loop t=0..6',
    coupledIds: ['quadbit5d', 'hwa', 'wysiwyg', 'oscilloscope'],
  },
  {
    id: 'hwa',
    shortLabel: 'HWA Edit',
    fullTitle: 'HWA Edit · 5D → 4D → 3D → 2D → 1D → quadbit || ()',
    channelId: 'hwa',
    accentHex: '#2DD4BF',
    roleHint: 'Direct Cascade Editor',
    coupledIds: ['quadbit5d', 'wysiwyg', 'handlers', 'oscilloscope'],
  },
  {
    id: 'wysiwyg',
    shortLabel: 'Qt<T>.',
    fullTitle: 'Qt<T>. Mocless UI Designer',
    channelId: '2d',
    accentHex: '#FBBF24',
    roleHint: '/dev/fb1 Widget Tree',
    coupledIds: ['handlers', 'logic', 'hwa', 'oscilloscope'],
  },
  {
    id: 'logic',
    shortLabel: 'Code',
    fullTitle: 'Code · (. lisp (. asm ())) Live Sync',
    channelId: '1d',
    accentHex: '#FB7185',
    roleHint: 'Lisp ↔ ASM Pipeline',
    coupledIds: ['uml', 'handlers', 'datastore', 'oscilloscope'],
  },
  {
    id: 'datastore',
    shortLabel: '6NF',
    fullTitle: '6NF Temporal Datastore · /spiffs',
    channelId: '1d',
    accentHex: '#FB7185',
    roleHint: 'Irreducible Atoms',
    coupledIds: ['handlers', 'logic', 'epoc', 'oscilloscope'],
  },
  {
    id: 'handlers',
    shortLabel: 'FSM',
    fullTitle: 'FSM · Qt<T> Lisp Handlers & State Machine',
    channelId: 'hwa',
    accentHex: '#2DD4BF',
    roleHint: 'Event → Guard → 6NF',
    coupledIds: ['wysiwyg', 'logic', 'datastore', 'oscilloscope'],
  },
];

export const SCOPE_PANEL_BY_ID: Record<ScopeFamilyTabId, ScopePanelSpec> =
  PRIMARY_SCOPE_PANELS.reduce(
    (acc, p) => {
      acc[p.id] = p;
      return acc;
    },
    {} as Record<ScopeFamilyTabId, ScopePanelSpec>
  );

export function getScopePanelSpec(id: ScopeFamilyTabId): ScopePanelSpec {
  return SCOPE_PANEL_BY_ID[id];
}

export function getPrimaryTabForChannel(channelId: ScopeChannelId): ScopeFamilyTabId {
  switch (channelId) {
    case '5d':
      return 'uml';
    case '4d':
      return 'epoc';
    case '3d':
      return 'quadbit5d';
    case '2d':
      return 'wysiwyg';
    case '1d':
      return 'logic';
    case 'hwa':
    default:
      return 'oscilloscope';
  }
}

export interface SecondaryDropdownGroup {
  id: string;
  label: string;
  items: ReadonlyArray<{
    id: SecondaryIdeTabId;
    label: string;
    desc: string;
  }>;
}

export const SECONDARY_IDE_GROUPS: ReadonlyArray<SecondaryDropdownGroup> = [
  {
    id: 'learn',
    label: '1 · Learn & Reference',
    items: [
      { id: 'guide', label: 'Labs', desc: '8-session guided classroom labs' },
      { id: 'kit', label: 'Lab Kit', desc: 'ESP32-S3 / P4 sensor & actuator lab kit' },
    ],
  },
  {
    id: 'ai_arch',
    label: '2 · AI & Architecture',
    items: [
      { id: 'idea', label: 'Idea', desc: 'Blueprint brainstorm & starter seeds' },
      { id: 'sketch', label: 'Napkin', desc: 'Sketch-to-firmware concept studio' },
      { id: 'voxel', label: 'Voxel 5D · IDE', desc: '4D block-world spatial IDE lens' },
      { id: 'tensor', label: '5D 3D', desc: '3D code-paths tensor graph' },
    ],
  },
  {
    id: 'design_code',
    label: '3 · Libraries & Framebuffer',
    items: [
      { id: 'library', label: 'QT<T> Lib', desc: 'Header-only ESP32_CQNL_QT<T> library' },
      { id: 'http', label: 'HTTP', desc: '/dev/fb0 + /dev/fb1 web mirror' },
    ],
  },
  {
    id: 'verify_hw',
    label: '4 · Simulate, Verify & Hardware',
    items: [
      { id: 'debug', label: 'VM', desc: 'Interactive Lisp/ASM register debugger' },
      { id: 'trace', label: 'Sim', desc: 'ESP32 pinout & SPI logic analyzer' },
      { id: 'cqnlnet', label: 'CQNL_NET A|B', desc: 'Dual-node Wi-Fi/BLE mesh lab' },
      { id: 'package', label: 'ZIP', desc: 'PlatformIO & ESP-IDF flash bundle' },
    ],
  },
];

export const ALL_SECONDARY_ITEMS = SECONDARY_IDE_GROUPS.flatMap((g) => g.items);

export function isSecondaryIdeTab(tab: string): tab is SecondaryIdeTabId {
  return ALL_SECONDARY_ITEMS.some((item) => item.id === tab);
}

export function getSecondaryItemLabel(tab: string): string | null {
  return ALL_SECONDARY_ITEMS.find((item) => item.id === tab)?.label ?? null;
}

export interface ScopeCrosswireSnapshot {
  appName: string;
  checksumHex: string;
  fixedPointClosed: boolean;
  epocEnabledCount: number;
  epocTotalCount: number;
  epocQuorumStatus: string;
  umlClassCount: number;
  umlRelationCount: number;
  quadbitEpoch: number;
  quadbitActiveCells: number;
  narrativeCheckpointCount?: number;
  widgetCount: number;
  asmOpCount: number;
  hasLogicError: boolean;
  atomCount: number;
  diskEpoch: number;
  handlerCount: number;
  fsmStateId: string;
}

export interface ScopeCrosswireMetric {
  id: ScopeFamilyTabId;
  shortLabel: string;
  channelCode: string;
  accentHex: string;
  badge: string;
  statusLine: string;
  ok: boolean;
}

export function buildScopeCrosswireMetrics(
  snap: ScopeCrosswireSnapshot
): ScopeCrosswireMetric[] {
  const shortCrc = snap.checksumHex ? snap.checksumHex.slice(2, 8) : '000000';
  const map: Record<ScopeFamilyTabId, { badge: string; statusLine: string; ok: boolean }> = {
    oscilloscope: {
      badge: snap.fixedPointClosed ? 'CLOSED' : 'DRIFT',
      statusLine: `6ch · CRC ${shortCrc}`,
      ok: snap.fixedPointClosed,
    },
    epoc: {
      badge: `${snap.epocEnabledCount}/${Math.max(1, snap.epocTotalCount)}C`,
      statusLine: snap.epocQuorumStatus,
      ok: snap.epocQuorumStatus !== 'SPLIT_BRAIN',
    },
    uml: {
      badge: `${snap.umlClassCount}cls`,
      statusLine: `${snap.umlRelationCount} links → Scheme`,
      ok: true,
    },
    quadbit5d: {
      badge: `ep${snap.quadbitEpoch}`,
      statusLine: `${snap.quadbitActiveCells}/64 active cells`,
      ok: true,
    },
    narrative: {
      badge: `${snap.narrativeCheckpointCount ?? 6}ch`,
      statusLine: 't=0..6 spatial loop',
      ok: true,
    },
    hwa: {
      badge: snap.fixedPointClosed ? 'EQUIV' : 'SKEW',
      statusLine: `CRC ${shortCrc}`,
      ok: snap.fixedPointClosed,
    },
    wysiwyg: {
      badge: `${snap.widgetCount}qt`,
      statusLine: '0 moc · /dev/fb1',
      ok: true,
    },
    logic: {
      badge: snap.hasLogicError ? 'ERR' : `${snap.asmOpCount}op`,
      statusLine: snap.hasLogicError ? 'Sync paused' : `CRC ${shortCrc}`,
      ok: !snap.hasLogicError,
    },
    datastore: {
      badge: `${snap.atomCount}a`,
      statusLine: `/spiffs · ep${snap.diskEpoch}`,
      ok: true,
    },
    handlers: {
      badge: `${snap.handlerCount}h`,
      statusLine: snap.fsmStateId || 'BOOT',
      ok: true,
    },
  };

  return PRIMARY_SCOPE_PANELS.map((panel) => {
    const ch = SCOPE_CHANNELS.find((c) => c.id === panel.channelId)!;
    const entry = map[panel.id];
    return {
      id: panel.id,
      shortLabel: panel.shortLabel,
      channelCode: ch.code,
      accentHex: panel.accentHex,
      badge: entry.badge,
      statusLine: entry.statusLine,
      ok: entry.ok,
    };
  });
}

export function formatNerdyHeaderExpr(appName: string): string {
  const clean = appName.replace(/\r?\n/g, ' ');
  return `(. asm (. lisp (. idea "${clean}")))`;
}

export function sanitizeIdeaAppName(raw: string): string {
  return raw.replace(/\r?\n/g, ' ').slice(0, 64);
}
