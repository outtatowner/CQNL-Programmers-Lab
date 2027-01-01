import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ESP32_CONFIG, applyBoardModule } from './esp32s3';
import { buildFlashPackageFiles } from './esp32_ide';
import { clonePreset } from './ui_hwa';
import {
  BUS_BIND_BYTES,
  BUS_FRAME_BYTES,
  BUS_SELF_STATE_BYTES,
  BUS_WORKSPACE_BYTES,
  MAX_EPOC_SPECIALISTS,
  MAX_EPOC_SPECIALISTS_N16R8,
  MAX_EPOC_SPECIALISTS_P4,
  SELF_OFF_OUT_I32,
  SELF_OFF_STATUS,
  SELF_OFF_VOTE,
  addEpocSpecialist,
  auditBusFrame64,
  clampPlanetCoresForChip,
  computeSpecialistMessages,
  createEpocPlanet,
  decodeBusFrame64,
  emitEpocManifestJson,
  emitEpocPlanetHeader,
  encodeBusFrame64,
  evaluateEpocQuorum,
  getEpocHardwareProfile,
  getMaxEpocSpecialists,
  healEpocPlanet,
  injectSpecialistFault,
  removeEpocSpecialist,
  runEpocPlanetTick,
  runEpocSpecialistStep,
  updateEpocSpecialist,
  upgradeEpocPlanetForBoard,
  verifyWorkspaceIsolation,
  type EpocPlanet,
} from './epoc_planet';

test('44:16:4 bus geometry equals exactly 64 bytes and round-trips losslessly', () => {
  assert.equal(BUS_WORKSPACE_BYTES, 44);
  assert.equal(BUS_SELF_STATE_BYTES, 16);
  assert.equal(BUS_BIND_BYTES, 4);
  assert.equal(BUS_WORKSPACE_BYTES + BUS_SELF_STATE_BYTES + BUS_BIND_BYTES, 64);
  assert.equal(BUS_FRAME_BYTES, 64);

  const planet = runEpocPlanetTick(createEpocPlanet('quad_planet', 'Test'), DEFAULT_ESP32_CONFIG);
  for (const spec of planet.specialists) {
    const frame = encodeBusFrame64(spec);
    assert.equal(frame.raw.length, 64);
    assert.equal(frame.workspace44.length, 44);
    assert.equal(frame.selfState16.length, 16);
    assert.equal(frame.bind4.length, 4);

    const decoded = decodeBusFrame64(frame.raw);
    assert.equal(decoded.core, spec.core);
    assert.equal(decoded.threadSlot, spec.threadSlot);
    assert.equal(decoded.epoch, planet.epoch);
    assert.equal(decoded.threadMask4, 0b1111);
    assert.equal(decoded.voteFor, true);
    assert.equal(decoded.status, 'CONVERGED');

    const audit = auditBusFrame64(spec);
    assert.equal(audit.roundTripOk, true);
    assert.equal(audit.frameLength, 64);
    assert.equal(audit.workspaceBytes, 44);
    assert.equal(audit.selfStateBytes, 16);
    assert.equal(audit.bindBytes, 4);
    assert.match(audit.sealTag16, /^0x[0-9A-F]{4}$/);
  }
});

test('decodeBusFrame64 rejects non-64-byte frames and preserves signed int32 output', () => {
  assert.throws(() => decodeBusFrame64(new Uint8Array(63)), /Expected 64-byte/);
  assert.throws(() => decodeBusFrame64(new Uint8Array(65)), /Expected 64-byte/);

  let planet = createEpocPlanet('empty', 'NegTest');
  planet = updateEpocSpecialist(planet, planet.specialists[0].id, {
    lispCode: '(print (- 5 47))',
  });
  planet = runEpocPlanetTick(planet, DEFAULT_ESP32_CONFIG);
  const frame = encodeBusFrame64(planet.specialists[0]);
  const decoded = decodeBusFrame64(frame.raw);
  assert.equal(decoded.outputI32, -42);
  assert.equal(
    planet.specialists[0].selfState16[SELF_OFF_OUT_I32],
    (-42) & 0xff
  );
});

test('every ebbe_specialist owns a strictly isolated 44B workspace', () => {
  const planet = runEpocPlanetTick(createEpocPlanet('quad_planet', 'Iso'), DEFAULT_ESP32_CONFIG);
  assert.equal(verifyWorkspaceIsolation(planet.specialists), true);

  // Mutating specialist 0 workspace must never leak into sibling specialists
  const beforeSibling1 = planet.specialists[1].workspace44.slice();
  planet.specialists[0].workspace44[10] = 0xab;
  planet.specialists[0].workspace44[43] = 0xcd;
  assert.deepEqual(planet.specialists[1].workspace44, beforeSibling1);

  // Fault injection modifies only target specialist's :44 workspace
  const faulted = injectSpecialistFault(planet, planet.specialists[2].id);
  assert.equal(faulted.specialists[2].workspace44[0], 0xfa);
  assert.equal(faulted.specialists[0].workspace44[10], 0xab);
  assert.equal(faulted.specialists[0].workspace44[43], 0xcd);
  assert.equal(faulted.specialists[1].workspace44[0], 0x45); // 'E' from "EBWS"

  // Shared array reference must fail isolation audit and block QUORUM_MET
  const aliased = [
    planet.specialists[0],
    { ...planet.specialists[1], workspace44: planet.specialists[0].workspace44 },
  ];
  assert.equal(verifyWorkspaceIsolation(aliased), false);
  const badQuorum = evaluateEpocQuorum({ ...planet, specialists: aliased });
  assert.equal(badQuorum.workspaceIsolationOk, false);
  assert.notEqual(badQuorum.status, 'QUORUM_MET');
});

test('quad_planet and quorum_reactor presets execute cleanly and achieve QUORUM_MET', () => {
  for (const preset of ['quad_planet', 'quorum_reactor'] as const) {
    const initial = createEpocPlanet(preset, 'Verify');
    assert.equal(initial.specialists.length, MAX_EPOC_SPECIALISTS);
    assert.equal(evaluateEpocQuorum(initial).status, 'IDLE');

    const ticked = runEpocPlanetTick(initial, DEFAULT_ESP32_CONFIG);
    for (const s of ticked.specialists) {
      assert.equal(s.lastError, null, `${preset}:${s.name} had VM error`);
      assert.equal(s.status, 'CONVERGED');
      assert.ok(s.lastAsmOps > 0);
      assert.ok(s.lastCycles > 0);
      assert.match(s.sealHex, /^0x[0-9a-f]{16}$/i);
    }

    const quorum = evaluateEpocQuorum(ticked);
    assert.equal(quorum.status, 'QUORUM_MET');
    assert.equal(quorum.votesFor, 4);
    assert.equal(quorum.bindMask4, 0b1111);
    assert.equal(quorum.bindMaskBin, '0b1111');
    assert.equal(quorum.workspaceIsolationOk, true);
  }
});

test('quorum transitions accurately under majority, supermajority, and unanimous policies', () => {
  const base = runEpocPlanetTick(createEpocPlanet('quad_planet', 'Policy'), DEFAULT_ESP32_CONFIG);

  // Majority (need 3 of 4): 1 fault -> still QUORUM_MET; 2 faults -> DEGRADED
  const maj1Fault = injectSpecialistFault(base, base.specialists[0].id);
  assert.equal(evaluateEpocQuorum(maj1Fault).status, 'QUORUM_MET');
  const maj2Fault = injectSpecialistFault(maj1Fault, base.specialists[1].id);
  assert.equal(evaluateEpocQuorum(maj2Fault).status, 'DEGRADED');
  assert.equal(evaluateEpocQuorum(maj2Fault).votesFault, 2);

  // Supermajority (need 3 of 4): 2 faults -> DEGRADED
  const supBase = { ...base, quorumPolicy: 'supermajority' as const };
  const sup1 = injectSpecialistFault(supBase, supBase.specialists[0].id);
  assert.equal(evaluateEpocQuorum(sup1).status, 'QUORUM_MET');
  const sup2 = injectSpecialistFault(sup1, sup1.specialists[1].id);
  assert.equal(evaluateEpocQuorum(sup2).status, 'DEGRADED');

  // Unanimous (need 4 of 4): 1 fault -> DEGRADED
  const uniBase = { ...base, quorumPolicy: 'unanimous' as const };
  const uni1 = injectSpecialistFault(uniBase, uniBase.specialists[0].id);
  assert.equal(evaluateEpocQuorum(uni1).status, 'DEGRADED');

  // All 4 faulted -> SPLIT_BRAIN
  let allFault: EpocPlanet = uniBase;
  for (const s of uniBase.specialists) {
    allFault = injectSpecialistFault(allFault, s.id);
  }
  assert.equal(evaluateEpocQuorum(allFault).status, 'SPLIT_BRAIN');

  // Heal restores QUORUM_MET
  const healed = healEpocPlanet(allFault, DEFAULT_ESP32_CONFIG);
  assert.equal(evaluateEpocQuorum(healed).status, 'QUORUM_MET');
  assert.equal(healed.specialists[0].selfState16[SELF_OFF_STATUS], 2);
  assert.equal(healed.specialists[0].selfState16[SELF_OFF_VOTE], 1);
});

test('add/remove specialists obey 1..4 bounds and chip core clamping respects single-core MCUs', () => {
  const s3Cfg = { ...DEFAULT_ESP32_CONFIG, chip: 'esp32_s3' as const };
  const c3Cfg = { ...DEFAULT_ESP32_CONFIG, chip: 'esp32_c3' as const };

  let planet = createEpocPlanet('empty', 'Bounds');
  assert.equal(planet.specialists.length, 1);

  // Cannot remove the last specialist
  const triedRemove = removeEpocSpecialist(planet, planet.specialists[0].id);
  assert.equal(triedRemove.specialists.length, 1);

  planet = addEpocSpecialist(planet, s3Cfg, { name: 'sensor_io' });
  planet = addEpocSpecialist(planet, s3Cfg, { name: 'net_tx' });
  planet = addEpocSpecialist(planet, s3Cfg, { name: 'ui_fb' });
  planet = addEpocSpecialist(planet, s3Cfg, { name: 'overflow_ignored' });
  assert.equal(planet.specialists.length, MAX_EPOC_SPECIALISTS);

  // Dual-core ESP32-S3 retains core 1 assignments
  assert.equal(planet.specialists.some((s) => s.core === 1), true);

  // Single-core ESP32-C3 clamps all cores to 0
  const clamped = clampPlanetCoresForChip(planet, c3Cfg);
  assert.equal(clamped.specialists.every((s) => s.core === 0), true);

  // Stepping a single specialist leaves other specialists' tickCount unchanged
  const stepped = runEpocSpecialistStep(clamped, clamped.specialists[0].id, c3Cfg);
  assert.equal(stepped.specialists[0].tickCount, 1);
  assert.equal(stepped.specialists[1].tickCount, 0);
});

test('emitEpocPlanetHeader emits zero-moc C++17 with static_assert 64B check and valid manifest JSON', () => {
  const planet = runEpocPlanetTick(createEpocPlanet('quad_planet', 'HeaderTest'), DEFAULT_ESP32_CONFIG);
  const header = emitEpocPlanetHeader(planet, DEFAULT_ESP32_CONFIG);

  assert.match(header, /static_assert\(sizeof\(BusFrame44_16_4\) == kBusFrameBytes/);
  assert.match(header, /kWorkspaceBytes = 44u/);
  assert.match(header, /kSelfStateBytes = 16u/);
  assert.match(header, /kBindBytes\s+= 4u/);
  assert.match(header, /kBusFrameBytes\s+= 64u/);
  const headerCodeOnly = header
    .split('\n')
    .map((line) => line.replace(/\/\/.*$/, ''))
    .join('\n');
  assert.doesNotMatch(headerCodeOnly, /\bQ_OBJECT\b/);
  assert.doesNotMatch(headerCodeOnly, /\bslots\s*:/);

  const manifest = JSON.parse(emitEpocManifestJson(planet, DEFAULT_ESP32_CONFIG));
  assert.equal(manifest.schema, 'epoc-planet-44-16-4-v1');
  assert.equal(manifest.bus.layout, '44:16:4');
  assert.equal(manifest.bus.totalFrameBytes, 64);
  assert.equal(manifest.quorum.status, 'QUORUM_MET');
  assert.equal(manifest.specialists.length, 4);
});

test('buildFlashPackageFiles preserves 18-file default and includes EPOC files when provided', () => {
  const spec = clonePreset('calculator');
  const defaultFiles = buildFlashPackageFiles(DEFAULT_ESP32_CONFIG, '(print 1)', 'HALT', spec);
  assert.equal(defaultFiles.length, 18);
  assert.equal(defaultFiles.some((f) => f.path === 'src/epoc_planet.h'), false);
  assert.equal(defaultFiles.some((f) => f.path === 'docs/epoc_planet_manifest.json'), false);

  const planet = runEpocPlanetTick(createEpocPlanet('quad_planet', 'PkgTest'), DEFAULT_ESP32_CONFIG);
  const epocFiles = buildFlashPackageFiles(DEFAULT_ESP32_CONFIG, '(print 1)', 'HALT', spec, undefined, undefined, {
    epocHeaderCpp: emitEpocPlanetHeader(planet, DEFAULT_ESP32_CONFIG),
    epocManifestJson: emitEpocManifestJson(planet, DEFAULT_ESP32_CONFIG),
  });
  assert.equal(epocFiles.length, 20);
  assert.equal(epocFiles.some((f) => f.path === 'src/epoc_planet.h'), true);
  assert.equal(epocFiles.some((f) => f.path === 'docs/epoc_planet_manifest.json'), true);
  const readme = epocFiles.find((f) => f.path === 'README.md')?.content ?? '';
  assert.match(readme, /epoc_planet\.h/);
  assert.match(readme, /epoc_planet_manifest\.json/);
});

test('ESP32-P4 expands EPOC Planet to 8 slots, 3 cores (HP0/HP1/LP0), bindMask8, and isolated PSRAM arenas', () => {
  const p4Cfg = { ...DEFAULT_ESP32_CONFIG, chip: 'esp32_p4' as const, psramMb: 32 as const, flashMb: 32 as const };
  const s3Cfg = { ...DEFAULT_ESP32_CONFIG, chip: 'esp32_s3' as const };
  const c3Cfg = { ...DEFAULT_ESP32_CONFIG, chip: 'esp32_c3' as const };

  for (const preset of ['p4_multimedia_planet', 'p4_edge_compute_planet'] as const) {
    const initial = createEpocPlanet(preset, 'P4Verify');
    assert.equal(initial.specialists.length, 6);
    assert.ok(initial.specialists.some((s) => s.core === 2), `${preset} should pin a worker on LP0 (core 2)`);

    const ticked = runEpocPlanetTick(initial, p4Cfg);
    const quorum = evaluateEpocQuorum(ticked);
    assert.equal(quorum.status, 'QUORUM_MET');
    assert.equal(quorum.votesFor, 6);
    assert.equal(quorum.bindMask8, 0b00111111);
    assert.equal(quorum.bindMask8Bin, '0b00111111');
    assert.equal(quorum.workspaceIsolationOk, true);
    assert.ok(quorum.totalPsramArenaKb > 10000);

    const edges = computeSpecialistMessages(ticked);
    assert.equal(edges.length, 9); // 6 ring + 3 opposite chords

    const header = emitEpocPlanetHeader(ticked, p4Cfg);
    assert.match(header, /kMaxSpecialists = 8u/);
    assert.match(header, /kThreadMask8   = 63u/);
    assert.match(header, /static_assert\(sizeof\(BusFrame44_16_4\) == kBusFrameBytes/);
    assert.doesNotMatch(header.replace(/\/\/.*$/gm, ''), /\bQ_OBJECT\b/);
    assert.doesNotMatch(header.replace(/\/\/.*$/gm, ''), /\bslots\s*:/);

    const manifest = JSON.parse(emitEpocManifestJson(ticked, p4Cfg));
    assert.equal(manifest.bus.bindMask8, '0b00111111');
    assert.equal(manifest.specialists.length, 6);
    assert.ok(manifest.bus.totalPsramArenaKb > 10000);
  }

  // Can expand up to 8 slots on P4, capped at 8
  let planet = createEpocPlanet('p4_multimedia_planet', 'Cap8');
  planet = addEpocSpecialist(planet, p4Cfg, { name: 'extra_a', psramArenaKb: 1024 });
  planet = addEpocSpecialist(planet, p4Cfg, { name: 'extra_b', psramArenaKb: 1024 });
  planet = addEpocSpecialist(planet, p4Cfg, { name: 'overflow_ignored' });
  assert.equal(planet.specialists.length, MAX_EPOC_SPECIALISTS_P4);

  const ticked8 = runEpocPlanetTick(planet, p4Cfg);
  assert.equal(evaluateEpocQuorum(ticked8).bindMask8, 0xff);
  assert.equal(decodeBusFrame64(encodeBusFrame64(ticked8.specialists[7]).raw).threadMask8, 0xff);

  // Clamping core assignments from P4 (0..2) -> S3 (0..1) -> C3 (0)
  const clampedS3 = clampPlanetCoresForChip(ticked8, s3Cfg);
  assert.equal(clampedS3.specialists.every((s) => s.core <= 1), true);
  const clampedC3 = clampPlanetCoresForChip(clampedS3, c3Cfg);
  assert.equal(clampedC3.specialists.every((s) => s.core === 0), true);

  // Aliasing PSRAM arena slots fails workspace isolation audit
  const aliasedArena = [
    ticked8.specialists[0],
    { ...ticked8.specialists[1], threadSlot: ticked8.specialists[0].threadSlot },
  ];
  assert.equal(verifyWorkspaceIsolation(aliasedArena), false);
});

test('EPOC hardware tiers scale across N16R8 (6 slots / 6MB), N32R16V (8 slots / 12MB 1.8V), and ESP32-P4 (8 slots / up to 24MB)', () => {
  const classicHw = getEpocHardwareProfile(DEFAULT_ESP32_CONFIG);
  assert.equal(classicHw.tierId, 'classic_sram');
  assert.equal(classicHw.maxSpecialists, 4);
  assert.equal(classicHw.psramArenaBudgetKb, 0);

  const n16Cfg = applyBoardModule(DEFAULT_ESP32_CONFIG, 's3_n16r8');
  const n16Hw = getEpocHardwareProfile(n16Cfg);
  assert.equal(n16Hw.tierId, 's3_n16r8');
  assert.equal(n16Hw.maxSpecialists, MAX_EPOC_SPECIALISTS_N16R8);
  assert.equal(getMaxEpocSpecialists(n16Cfg), 6);
  assert.equal(n16Hw.psramArenaBudgetKb, 6 * 1024);
  assert.equal(n16Hw.memoryType, 'qio_opi');
  assert.equal(n16Hw.vddSpiMv, 3300);

  const n32Cfg = applyBoardModule(DEFAULT_ESP32_CONFIG, 's3_n32r16v');
  const n32Hw = getEpocHardwareProfile(n32Cfg);
  assert.equal(n32Hw.tierId, 's3_n32r16v');
  assert.equal(n32Hw.maxSpecialists, 8);
  assert.equal(getMaxEpocSpecialists(n32Cfg), 8);
  assert.equal(n32Hw.psramArenaBudgetKb, 12 * 1024);
  assert.equal(n32Hw.memoryType, 'opi_opi');
  assert.equal(n32Hw.vddSpiMv, 1800);

  const p4N16Cfg = applyBoardModule(DEFAULT_ESP32_CONFIG, 'p4_n16r16');
  const p4N16Hw = getEpocHardwareProfile(p4N16Cfg);
  assert.equal(p4N16Hw.tierId, 'p4_n16r16');
  assert.equal(p4N16Hw.maxSpecialists, 8);
  assert.equal(p4N16Hw.psramArenaBudgetKb, 12 * 1024);

  const p4N32Cfg = applyBoardModule(DEFAULT_ESP32_CONFIG, 'p4_n32r32');
  const p4N32Hw = getEpocHardwareProfile(p4N32Cfg);
  assert.equal(p4N32Hw.tierId, 'p4_n32r32');
  assert.equal(p4N32Hw.maxSpecialists, 8);
  assert.equal(p4N32Hw.psramArenaBudgetKb, 24 * 1024);

  // N16R8 6-slot planet runs cleanly to QUORUM_MET with bindMask8 = 0b00111111
  const n16Planet = runEpocPlanetTick(createEpocPlanet('s3_n16r8_planet', 'S3N16'), n16Cfg);
  assert.equal(n16Planet.specialists.length, 6);
  const n16Quorum = evaluateEpocQuorum(n16Planet);
  assert.equal(n16Quorum.status, 'QUORUM_MET');
  assert.equal(n16Quorum.bindMask8, 0b00111111);
  assert.ok(n16Quorum.totalPsramArenaKb <= n16Hw.psramArenaBudgetKb);

  // N32R16V 8-slot planet runs cleanly to QUORUM_MET with bindMask8 = 0xff and 1800mV header metadata
  const n32Planet = runEpocPlanetTick(createEpocPlanet('s3_n32r16v_planet', 'S3N32V'), n32Cfg);
  assert.equal(n32Planet.specialists.length, 8);
  const n32Quorum = evaluateEpocQuorum(n32Planet);
  assert.equal(n32Quorum.status, 'QUORUM_MET');
  assert.equal(n32Quorum.bindMask8, 0xff);
  assert.ok(n32Quorum.totalPsramArenaKb <= n32Hw.psramArenaBudgetKb);

  const n32Header = emitEpocPlanetHeader(n32Planet, n32Cfg);
  assert.match(n32Header, /kBoardModule\s+=\s+"s3_n32r16v"/);
  assert.match(n32Header, /kVddSpiMv\s+=\s+1800u/);
  assert.match(n32Header, /kMaxSpecialists\s+=\s+8u/);
  assert.match(n32Header, /heap_caps_malloc/);

  const n32Manifest = JSON.parse(emitEpocManifestJson(n32Planet, n32Cfg));
  assert.equal(n32Manifest.boardModule, 's3_n32r16v');
  assert.equal(n32Manifest.hardwareTier, 's3_n32r16v');
  assert.equal(n32Manifest.vddSpiMv, 1800);
  assert.equal(n32Manifest.memoryType, 'opi_opi');
  assert.equal(n32Manifest.bus.maxSpecialists, 8);
  assert.equal(n32Manifest.bus.psramArenaBudgetKb, 12 * 1024);
});

test('upgradeEpocPlanetForBoard non-destructively upgrades live user specialists for N16R8, N32R16V, and ESP32-P4', () => {
  // Start with a custom user-authored 1-specialist planet
  let userPlanet = createEpocPlanet('empty', 'Greenhouse');
  userPlanet = updateEpocSpecialist(userPlanet, userPlanet.specialists[0].id, {
    name: 'user_climate_ctrl',
    lispCode: '(print (+ 21 3))',
  });
  const originalId = userPlanet.specialists[0].id;

  // Upgrade for N16R8 -> preserves user specialist, adds complementary specialists up to <= 6, allocates PSRAM arenas within 6MB
  const n16Cfg = applyBoardModule(DEFAULT_ESP32_CONFIG, 's3_n16r8');
  const upN16 = upgradeEpocPlanetForBoard(userPlanet, n16Cfg);
  assert.equal(upN16.tier.tierId, 's3_n16r8');
  assert.ok(upN16.planet.specialists.some((s) => s.id === originalId && s.name === 'user_climate_ctrl' && s.lispCode === '(print (+ 21 3))'));
  assert.ok(upN16.planet.specialists.length > 1 && upN16.planet.specialists.length <= 6);
  assert.ok(upN16.allocatedArenaKb > 0 && upN16.allocatedArenaKb <= 6 * 1024);
  const tickedN16 = runEpocPlanetTick(upN16.planet, n16Cfg);
  assert.equal(evaluateEpocQuorum(tickedN16).status, 'QUORUM_MET');

  // Further upgrade the same live planet for N32R16V -> preserves user specialist, expands up to <= 8, allocates within 12MB
  const n32Cfg = applyBoardModule(DEFAULT_ESP32_CONFIG, 's3_n32r16v');
  const upN32 = upgradeEpocPlanetForBoard(tickedN16, n32Cfg);
  assert.equal(upN32.tier.tierId, 's3_n32r16v');
  assert.ok(upN32.planet.specialists.some((s) => s.id === originalId && s.name === 'user_climate_ctrl'));
  assert.ok(upN32.planet.specialists.length <= 8);
  assert.ok(upN32.allocatedArenaKb <= 12 * 1024);
  assert.ok(upN32.planet.specialists.some((s) => s.capabilities.includes('psram.opi_16mb') && s.capabilities.includes('vdd_spi.1v8')));
  const tickedN32 = runEpocPlanetTick(upN32.planet, n32Cfg);
  assert.equal(evaluateEpocQuorum(tickedN32).status, 'QUORUM_MET');

  // Upgrade for ESP32-P4 N32R32 -> preserves user specialist, adds LP0 core 2 / PPA / PIE capabilities within 24MB
  const p4Cfg = applyBoardModule(DEFAULT_ESP32_CONFIG, 'p4_n32r32');
  const upP4 = upgradeEpocPlanetForBoard(tickedN32, p4Cfg);
  assert.equal(upP4.tier.tierId, 'p4_n32r32');
  assert.ok(upP4.planet.specialists.some((s) => s.id === originalId && s.name === 'user_climate_ctrl'));
  assert.ok(upP4.planet.specialists.length <= 8);
  assert.ok(upP4.allocatedArenaKb <= 24 * 1024);
  const tickedP4 = runEpocPlanetTick(upP4.planet, p4Cfg);
  assert.equal(evaluateEpocQuorum(tickedP4).status, 'QUORUM_MET');
  assert.equal(verifyWorkspaceIsolation(tickedP4.specialists), true);
});


