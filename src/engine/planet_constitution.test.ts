import assert from 'node:assert/strict';
import test from 'node:test';

import { createEpocPlanet } from './epoc_planet';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import { evaluateGenerationQuorum } from './llm_interposer';
import { cloneDefaultStudioTeams } from './ollama_config';
import {
  applyConstitutionToEpocPlanet,
  auditPlanetConstitution,
  compileConstitutionPromptBlock,
  computeConstitutionSealHex,
  createDefaultPlanetConstitution,
  normalizePlanetConstitution,
} from './planet_constitution';
import { createVoxelWorld, setVoxel } from './voxel_world';

test('default planet constitution enforces ebbe_planet, ebbe_specialists, organs, and organelle seal', () => {
  const c = createDefaultPlanetConstitution('ebbe_planet');
  assert.equal(c.planetName, 'ebbe_planet');
  assert.equal(c.projectEntity, 'ebbe_planet');
  assert.equal(c.teamEntity, 'ebbe_specialists');
  assert.equal(c.blockEntity, 'organ');
  assert.equal(c.terminalEntity, 'organelle');
  assert.equal(c.articles.length, 6);
  assert.equal(c.enforceWorkspaceIsolation, true);
  assert.equal(c.enforceClosedCqnlT, true);
  assert.equal(c.enforceQ16Sanctuary, true);
  assert.equal(c.enforceOrganelleSeal, true);

  const { sealHex: _s, ...rest } = c;
  assert.equal(c.sealHex, computeConstitutionSealHex(rest));

  // Normalization clamps minConfidence and weights safely
  const norm = normalizePlanetConstitution({
    planetName: '  my_planet  ',
    minConfidence: 150,
    hardwareQuorumPolicy: 'unanimous',
    specialistWeights: { s1: 99, s2: 0 },
  });
  assert.equal(norm.planetName, 'my_planet');
  assert.equal(norm.minConfidence, 99);
  assert.equal(norm.hardwareQuorumPolicy, 'unanimous');
  assert.equal(norm.specialistWeights.s1, 5);
  assert.equal(norm.specialistWeights.s2, 1);
});

test('auditPlanetConstitution classifies blocks as organs, final () as organelle, and verifies all 8 CQNL->EPOC layers', () => {
  const c = createDefaultPlanetConstitution('ebbe_planet');
  let world = createVoxelWorld();
  world = { ...world, cells: new Array(world.cells.length).fill(0) };
  world = setVoxel(world, 0, 0, 0, 0, 1); // early () anchor organ
  world = setVoxel(world, 0, 1, 0, 0, 2); // Qt<T> organ
  world = setVoxel(world, 1, 1, 0, 0, 3); // Lisp organ
  world = setVoxel(world, 1, 2, 0, 0, 4); // ASM organ
  world = setVoxel(world, 1, 3, 0, 0, 5); // 6NF organ
  world = setVoxel(world, 2, 1, 0, 0, 6); // T* beacon organ
  world = setVoxel(world, 3, 2, 1, 2, 1); // FINAL () organelle

  const planet = createEpocPlanet('quad_planet', 'ebbe_planet');
  const teams = cloneDefaultStudioTeams();
  const audit = auditPlanetConstitution(c, {
    world,
    config: { ...DEFAULT_ESP32_CONFIG, chip: 'esp32_p4' },
    epocPlanet: planet,
    teams,
    widgets: [
      {
        id: 'w1',
        qtClass: 'QLabel',
        label: 'OK',
        x: 8,
        y: 8,
        w: 80,
        h: 24,
        action: '(emit 1)',
        value: 'OK',
        color: 'sky',
      },
    ],
    handlers: [
      {
        id: 'h1',
        widgetId: 'w1',
        event: 'onClick',
        label: 'Handle click',
        fromState: 'IDLE',
        targetState: 'READY',
        guardExpr: 'true',
        blocks: [],
      },
    ],
    disk6nf: {
      activeDatasetId: 'planet',
      currentEpoch: 1,
      partitionBytes: 1024 * 1024,
      nextId: 2,
      lastWriteIso: new Date().toISOString(),
      atoms: [
        {
          id: 1,
          entityType: 'planet',
          entityId: 'ebbe_planet',
          attr: 'mode',
          value: 'ready',
          valueType: 'text',
          validFromEpoch: 1,
          validToEpoch: null,
          checksumHex: 'DEADBEEF',
        },
      ],
    },
    lispCode: '(define (main) (emit 1))',
    asmCode: 'STAS\nBAN3\nBOND\nTHAL\nHALT',
  });

  assert.equal(audit.layers.length, 8);
  assert.equal(audit.verifiedLayers, 8);
  assert.equal(audit.coveragePct, 100);
  assert.equal(audit.compliant, true);
  assert.equal(audit.organs.length, 7);
  assert.ok(audit.finalOrganelle);
  assert.equal(audit.finalOrganelle?.key, '3:2:1:2');
  assert.equal(audit.finalOrganelle?.entityKind, 'organelle');
  assert.equal(audit.organs.filter((o) => o.entityKind === 'organ').length, 6);
  // On ESP32-P4, quorum_interposer & edge_compute_architect pin to LP0 (core 2)
  assert.ok(audit.specialists.some((s) => s.capability === 'quorum_interposer' && s.core === 2));
  assert.ok(audit.specialists.every((s) => s.workspaceBytes === 44));
});

test('compileConstitutionPromptBlock and evaluateGenerationQuorum enforce constitution rules and minConfidence', async () => {
  const constitution = normalizePlanetConstitution({
    ...createDefaultPlanetConstitution('ebbe_planet'),
    minConfidence: 85,
  });
  const block = compileConstitutionPromptBlock(constitution);
  assert.match(block, /ebbe_planet/);
  assert.match(block, /ebbe_specialists/);
  assert.match(block, /blocks=organs/);
  assert.match(block, /final\(\)=organelle/);
  assert.match(block, /minConfidence=85%/);

  let seenDigest = '';
  const ticket = await evaluateGenerationQuorum({
    capability: 'idea',
    prompt: 'Add a telemetry card',
    constitutionOverride: constitution,
    presenceOverride: {
      present: true,
      provider: 'ollama',
      baseUrl: 'http://127.0.0.1:11434',
      model: 'qwen2.5-coder:7b',
      checkedAt: Date.now(),
    },
    interposerCallOverride: async ({ context }) => {
      seenDigest = String(context.specDigest || '');
      return {
        data: {
          approved: true,
          confidence: 75, // below constitution minConfidence of 85!
          rationale: 'Looks fine but only 75% confident.',
          risks: [],
        },
      };
    },
  });

  assert.match(seenDigest, /PLANET CONSTITUTION \(ebbe_planet/);
  assert.equal(ticket.proceedAllowed, false);
  assert.equal(ticket.quorumState.status, 'awaiting_human');
  assert.ok(ticket.quorumState.constraints.some((s) => s.includes('Final () organelle')));

  const updatedPlanet = applyConstitutionToEpocPlanet(
    createEpocPlanet('empty', 'old_name'),
    { ...constitution, planetName: 'ebbe_planet', hardwareQuorumPolicy: 'supermajority' }
  );
  assert.equal(updatedPlanet.name, 'ebbe_planet');
  assert.equal(updatedPlanet.quorumPolicy, 'supermajority');
});
