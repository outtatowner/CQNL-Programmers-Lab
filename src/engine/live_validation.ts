/**
 * Pure-logic Live Project Validator for 5D WYSIWYG <-> IDE bidirectional mirroring.
 *
 * Audits every live project mutation across:
 *   - 5D Voxel physics (floating blocks, SRAM/GPIO budget) & tautology conflicts
 *   - Application flow ordering
 *   - Qt<T> WYSIWYG widgets (duplicate IDs, out-of-bounds geometry, pinouts)
 *   - Hardware GPIO conflicts & radio compatibility on the selected ESP32* chip
 *   - Lisp/ASM compile/VM errors
 *   - EPOC 44:16:4 planet specialists (0 bound, core overflow, duplicate entry symbol,
 *     workspace isolation, quorum degradation / split-brain)
 */

import { checkNetworkRadioCompat, validateWidgetPins } from './cqnl_native';
import {
  evaluateEpocQuorum,
  getEpocHardwareProfile,
  getMaxEpocCore,
  type EpocPlanet,
} from './epoc_planet';
import { getEsp32Chip, getEsp32Profile, validateEsp32Pins, type Esp32BoardConfig } from './esp32s3';
import { resolveStaticLayout } from './qt_nested_layout';
import type { QtCanvasWidget } from './qt_wysiwyg';
import {
  evaluateFlowLayout,
  evaluatePhysicalResolution,
  evaluateTautologicalResolution,
  type VoxelWorld,
} from './voxel_world';

export type ValidationSeverity = 'error' | 'warning';
export type ValidationTargetTab = 'voxel' | 'wysiwyg' | 'epoc' | 'logic' | 'trace' | 'handlers';

export interface LiveValidationIssue {
  id: string;
  severity: ValidationSeverity;
  source: '5D' | 'Qt<T>' | 'EPOC' | 'GPIO' | 'Code';
  targetTab: ValidationTargetTab;
  message: string;
}

export interface LiveValidationReport {
  ok: boolean;
  errorCount: number;
  warnCount: number;
  issues: LiveValidationIssue[];
  signature: string;
}

export function validateLiveProject(input: {
  config: Esp32BoardConfig;
  world: VoxelWorld;
  widgets: ReadonlyArray<QtCanvasWidget>;
  epocPlanet: EpocPlanet;
  codeErrors: ReadonlyArray<string>;
}): LiveValidationReport {
  const { config, world, widgets, epocPlanet, codeErrors } = input;
  const chip = getEsp32Chip(config.chip);
  const meta = getEsp32Profile(config.profile);
  const issues: LiveValidationIssue[] = [];

  // 1. 5D Physical & Tautological proofs
  const phys = evaluatePhysicalResolution(world, config);
  if (phys.floatingCoords.length > 0) {
    const fc = phys.floatingCoords[0];
    issues.push({
      id: `voxel-float-${phys.floatingCoords.length}`,
      severity: phys.floatingCoords.length > 2 ? 'error' : 'warning',
      source: '5D',
      targetTab: 'voxel',
      message: `${phys.floatingCoords.length} floating block${phys.floatingCoords.length === 1 ? '' : 's'} (e.g. t=${fc.t} (${fc.x},${fc.y},${fc.z})) need ground support.`,
    });
  }
  if (phys.estimatedSramBytes > phys.sramBudgetBytes) {
    issues.push({
      id: 'voxel-sram-over',
      severity: 'error',
      source: '5D',
      targetTab: 'voxel',
      message: `5D SRAM estimate exceeds ${chip.short} budget (${(phys.estimatedSramBytes / 1024).toFixed(1)} KB / ${(phys.sramBudgetBytes / 1024).toFixed(0)} KB).`,
    });
  }

  const taut = evaluateTautologicalResolution(world);
  if (taut.conflictPairs.length > 0) {
    const cp = taut.conflictPairs[0];
    issues.push({
      id: `voxel-conflict-${taut.conflictPairs.length}`,
      severity: 'error',
      source: '5D',
      targetTab: 'voxel',
      message: `${taut.conflictPairs.length} unmediated PLUS_T ↔ MINUS_U conflict${taut.conflictPairs.length === 1 ? '' : 's'} (t=${cp.a.t} (${cp.a.x},${cp.a.y},${cp.a.z})). Seal with T*.`,
    });
  } else if (taut.status === 'CONTINGENT') {
    issues.push({
      id: 'voxel-contingent',
      severity: 'warning',
      source: '5D',
      targetTab: 'voxel',
      message: '5D world has active logic with no T* beacon seal.',
    });
  }

  const flow = evaluateFlowLayout(world);
  if (flow.status === 'ORDER_WARN' && flow.issues.length > 0 && phys.totalBlocks > 0) {
    const orderIssue = flow.issues.find((m) => m.includes('left of'));
    if (orderIssue) {
      issues.push({
        id: 'voxel-flow-order',
        severity: 'warning',
        source: '5D',
        targetTab: 'voxel',
        message: `App flow order: ${orderIssue}.`,
      });
    }
  }

  // 2. Qt<T> WYSIWYG widgets & pin compatibility
  const staticLayout = meta.hasScreen
    ? resolveStaticLayout(widgets, meta.width, meta.height)
    : null;
  const seenIds = new Set<string>();
  for (const w of widgets) {
    if (seenIds.has(w.id)) {
      issues.push({
        id: `widget-dup-${w.id}`,
        severity: 'error',
        source: 'Qt<T>',
        targetTab: 'wysiwyg',
        message: `Duplicate Qt<T> widget ID "${w.id}".`,
      });
    }
    seenIds.add(w.id);

    if (meta.hasScreen) {
      const resolved = staticLayout?.byId[w.id];
      const checkX = w.parentId && resolved ? resolved.absX : w.x;
      const checkY = w.parentId && resolved ? resolved.absY : w.y;
      const checkW = w.parentId && resolved ? resolved.absW : w.w;
      const checkH = w.parentId && resolved ? resolved.absH : w.h;
      if (
        checkX < 0 ||
        checkY < 0 ||
        checkX + checkW > meta.width + 1 ||
        checkY + checkH > meta.height + 1
      ) {
        issues.push({
          id: `widget-oob-${w.id}`,
          severity: 'warning',
          source: 'Qt<T>',
          targetTab: 'wysiwyg',
          message: `Widget "${w.label || w.id}" extends outside ${meta.width}×${meta.height} display bounds.`,
        });
      }
    }

    const radioCompat = checkNetworkRadioCompat(w.qtClass, config);
    if (!radioCompat.ok && radioCompat.warning) {
      issues.push({
        id: `radio-${w.id}`,
        severity: 'error',
        source: 'GPIO',
        targetTab: 'wysiwyg',
        message: `${w.label || w.qtClass}: ${radioCompat.warning}`,
      });
    }
    if (w.pins && w.pins.length > 0) {
      const pinAudit = validateWidgetPins(w.pins);
      if (!pinAudit.isSafe) {
        const detail =
          pinAudit.reservedConflicts.length > 0
            ? `reserved GPIO ${pinAudit.reservedConflicts.join(', ')}`
            : `out-of-range GPIO ${pinAudit.outOfRange.join(', ')}`;
        issues.push({
          id: `wpin-${w.id}`,
          severity: 'error',
          source: 'GPIO',
          targetTab: 'trace',
          message: `${w.label || w.id}: uses ${detail}.`,
        });
      }
    }
  }

  // 3. Board GPIO pin conflicts
  const boardPinIssues = validateEsp32Pins(config);
  for (const pi of boardPinIssues) {
    issues.push({
      id: `bpin-${pi.pinName}-${pi.message.slice(0, 12)}`,
      severity: 'error',
      source: 'GPIO',
      targetTab: 'trace',
      message: pi.message,
    });
  }

  // 4. Lisp / ASM compile or VM errors
  if (codeErrors.length > 0) {
    issues.push({
      id: `code-err-${codeErrors[0].slice(0, 24)}`,
      severity: 'error',
      source: 'Code',
      targetTab: 'logic',
      message: `Code error: ${codeErrors[0]}`,
    });
  }

  // 5. EPOC 44:16:4 Planet validation
  const quorum = evaluateEpocQuorum(epocPlanet);
  if (quorum.enabledCount === 0) {
    issues.push({
      id: 'epoc-no-bound',
      severity: 'error',
      source: 'EPOC',
      targetTab: 'epoc',
      message: 'No ebbe_specialist threads are bound (:4 mask = 0b0000). Enable at least one.',
    });
  }
  if (!quorum.workspaceIsolationOk) {
    issues.push({
      id: 'epoc-iso-fail',
      severity: 'error',
      source: 'EPOC',
      targetTab: 'epoc',
      message: 'EPOC :44 workspace isolation check failed across specialists.',
    });
  }
  const maxEpocCore = getMaxEpocCore(config);
  const epocHw = getEpocHardwareProfile(config);
  const seenSyms = new Set<string>();
  for (const sp of epocPlanet.specialists) {
    if (seenSyms.has(sp.entrySymbol)) {
      issues.push({
        id: `epoc-sym-dup-${sp.entrySymbol}`,
        severity: 'error',
        source: 'EPOC',
        targetTab: 'epoc',
        message: `Duplicate specialist entry symbol "${sp.entrySymbol}".`,
      });
    }
    seenSyms.add(sp.entrySymbol);
    if (sp.enabled && sp.core > maxEpocCore) {
      issues.push({
        id: `epoc-core-${sp.id}`,
        severity: 'error',
        source: 'EPOC',
        targetTab: 'epoc',
        message: `${sp.name} is pinned to Core ${sp.core}, exceeding ${chip.short} (max core ${maxEpocCore}).`,
      });
    }
    if (sp.enabled && sp.lastError) {
      issues.push({
        id: `epoc-err-${sp.id}`,
        severity: 'error',
        source: 'EPOC',
        targetTab: 'epoc',
        message: `${sp.name}: ${sp.lastError}`,
      });
    }
  }
  if (epocHw.supportsPsramArenas && quorum.totalPsramArenaKb > epocHw.psramArenaBudgetKb) {
    issues.push({
      id: 'epoc-psram-over-budget',
      severity: 'warning',
      source: 'EPOC',
      targetTab: 'epoc',
      message: `EPOC PSRAM arenas (${(quorum.totalPsramArenaKb / 1024).toFixed(1)} MB) exceed ${epocHw.label} budget (${(epocHw.psramArenaBudgetKb / 1024).toFixed(0)} MB).`,
    });
  }
  if (quorum.status === 'SPLIT_BRAIN') {
    issues.push({
      id: 'epoc-split-brain',
      severity: 'error',
      source: 'EPOC',
      targetTab: 'epoc',
      message: `EPOC quorum lost (SPLIT_BRAIN · ${quorum.votesFor}/${quorum.enabledCount} votes).`,
    });
  } else if (quorum.status === 'DEGRADED') {
    issues.push({
      id: 'epoc-degraded',
      severity: 'warning',
      source: 'EPOC',
      targetTab: 'epoc',
      message: `EPOC quorum degraded (${quorum.votesFor}/${quorum.enabledCount}, need ${quorum.requiredVotes}).`,
    });
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warnCount = issues.filter((i) => i.severity === 'warning').length;
  const signature = issues.map((i) => `${i.severity}:${i.id}`).join('|');

  return {
    ok: errorCount === 0,
    errorCount,
    warnCount,
    issues,
    signature,
  };
}
