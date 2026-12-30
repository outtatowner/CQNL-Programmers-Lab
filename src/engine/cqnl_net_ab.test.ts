import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCqnlNetProjectBundle,
  createInitialCqnlNetSim,
  fragmentTextToCqnlFrames,
  generateVariableStatusReport,
  reassembleCqnlFrames,
  runCqnlNetStressBurst,
  setCqnlNetDistance,
  stepCqnlNetProtocol,
  transmitVariableStatusReport,
  type CqnlNetNodeRole,
} from './cqnl_net_ab';
import { evaluateEpocQuorum, projectPlanetToVoxelCells } from './epoc_planet';
import { getEsp32Profile } from './esp32s3';
import { compileLispToAsm } from './lisp';
import { compileAndTestHandler } from './lisp_handlers';
import { validateLiveProject } from './live_validation';
import { resolveStaticLayout } from './qt_nested_layout';
import { compileUmlToScheme } from './uml_to_scheme';
import { assemble, createInitialVMState, runVM } from './vm';
import type { VoxelWorld } from './voxel_world';

describe('CQNL_NET_A|B Dual-Node Protocol, Framing & Loadable Project Bundles', () => {
  it('transitions Wi-Fi/BLE advertise -> discover -> handshake -> join cqnl_net based on RF range', () => {
    let sim = createInitialCqnlNetSim();
    assert.equal(sim.phase, 'JOINED_CQNL_NET');
    assert.equal(sim.nodeA.rxReports, 1);

    // Move out of range (> 35m) -> drops to ADVERTISING on regular Wi-Fi/BLE channels
    sim = setCqnlNetDistance(sim, 48);
    assert.equal(sim.phase, 'ADVERTISING');
    assert.equal(sim.nodeA.peerOnline, false);

    // Stepping while out of range stays ADVERTISING and increments beacon count
    const beaconsBefore = sim.nodeA.beaconCount;
    sim = stepCqnlNetProtocol(sim);
    assert.equal(sim.phase, 'ADVERTISING');
    assert.equal(sim.nodeA.beaconCount, beaconsBefore + 1);

    // Move back in range (18m <= 35m) -> DISCOVERED -> HANDSHAKE -> JOINED_CQNL_NET
    sim = setCqnlNetDistance(sim, 18);
    assert.equal(sim.phase, 'DISCOVERED');
    sim = stepCqnlNetProtocol(sim);
    assert.equal(sim.phase, 'HANDSHAKE');
    sim = stepCqnlNetProtocol(sim);
    assert.equal(sim.phase, 'JOINED_CQNL_NET');
    assert.equal(sim.nodeA.peerOnline, true);
  });

  it('fragments variable-length network status text across strict 64B 44:16:4 frames and detects CRC tamper', () => {
    const shortTxt = generateVariableStatusReport({
      msgId: 1,
      tick: 2,
      rssiDbm: -52,
      snrDb: 26,
      verbosity: 'short',
      uptimeSec: 100,
      txFramesTotal: 0,
    });
    const stdTxt = generateVariableStatusReport({
      msgId: 2,
      tick: 3,
      rssiDbm: -52,
      snrDb: 26,
      verbosity: 'standard',
      uptimeSec: 110,
      txFramesTotal: 2,
    });
    const diagTxt = generateVariableStatusReport({
      msgId: 3,
      tick: 4,
      rssiDbm: -52,
      snrDb: 26,
      verbosity: 'diagnostic',
      uptimeSec: 120,
      txFramesTotal: 6,
    });

    assert.ok(shortTxt.length < stdTxt.length, 'expected standard report longer than short');
    assert.ok(stdTxt.length < diagTxt.length, 'expected diagnostic report longer than standard');

    for (const [idx, txt] of [shortTxt, stdTxt, diagTxt].entries()) {
      const frames = fragmentTextToCqnlFrames({
        msgId: 200 + idx,
        text: txt,
        fromNode: 'B',
        toNode: 'A',
        rssiDbm: -54,
        snrDb: 25,
        channel: 'CQNL_NET_WIFI_BLE',
      });
      assert.ok(frames.length >= 2, 'expected multi-frame fragmentation');
      for (const f of frames) {
        assert.equal(f.totalBytes, 64);
        assert.equal(f.workspace44Bytes + f.selfState16Bytes + f.bind4Bytes, 64);
        assert.ok(f.chunkLen <= 40);
      }
      const reasm = reassembleCqnlFrames(frames);
      assert.equal(reasm.complete, true);
      assert.equal(reasm.crcOk, true);
      assert.equal(reasm.text, txt);

      // Tamper with a single character -> CRC must fail!
      const tampered = frames.map((f, i) =>
        i === 0 ? { ...f, chunkText: `X${f.chunkText.slice(1)}` } : f
      );
      const badReasm = reassembleCqnlFrames(tampered);
      assert.equal(badReasm.crcOk, false);
    }
  });

  it('executes Stress Burst x5 with variable packet sizes and exact A/B counter parity', () => {
    let sim = createInitialCqnlNetSim();
    sim = transmitVariableStatusReport(sim, 'diagnostic');
    const afterDiagFrames = sim.history[0].frameCount;
    assert.ok(afterDiagFrames >= 6, `expected >= 6 frames for diagnostic report, got ${afterDiagFrames}`);

    sim = runCqnlNetStressBurst(sim, 5);
    assert.equal(sim.nodeA.rxReports, 7);
    assert.equal(sim.nodeB.txReports, 7);
    assert.equal(sim.nodeA.rxBytes, sim.nodeB.txBytes);
    assert.equal(sim.nodeA.rxFrames, sim.nodeB.txFrames);
    assert.equal(sim.nodeA.crcPassCount, 7);
  });

  const roles: CqnlNetNodeRole[] = ['node_a', 'node_b'];
  for (const role of roles) {
    it(`builds a complete zero-error end-to-end IDE bundle for "${role}"`, () => {
      const bundle = buildCqnlNetProjectBundle(role);

      // 1. Display profile matches hardware role
      assert.equal(bundle.config.chip, 'esp32_s3');
      assert.equal(bundle.config.profile, role === 'node_a' ? 'st7789_240' : 'headless');

      // 2. Lisp -> ASM -> VM compiles & runs with 0 errors
      const compiled = compileLispToAsm(bundle.lispCode);
      assert.equal(compiled.errors.length, 0, `Lisp errors: ${compiled.errors.map((e) => e.message).join('; ')}`);
      const prog = assemble(compiled.asm, compiled.lineMap);
      assert.equal(prog.errors.length, 0, `ASM errors: ${prog.errors.map((e) => e.message).join('; ')}`);
      const vm = runVM(createInitialVMState(), prog, 4000);
      assert.equal(vm.error, null, `VM error: ${vm.error?.message}`);
      assert.ok(vm.output.length >= 4);

      // 3. All FSM handlers compile & execute cleanly
      for (const h of bundle.handlers) {
        const res = compileAndTestHandler(h);
        assert.equal(res.errors.length, 0, `Handler ${h.id} failed: ${res.errors.join('; ')}`);
      }

      // 4. Node A nested Qt<T> layout stays strictly inside 240x240 display bounds
      if (role === 'node_a') {
        const meta = getEsp32Profile(bundle.config.profile);
        const layout = resolveStaticLayout(bundle.widgets, meta.width, meta.height);
        assert.ok(layout.maxDepth >= 2);
        for (const r of layout.resolved) {
          assert.ok(r.absX >= 0 && r.absY >= 0);
          assert.ok(r.absX + r.absW <= meta.width);
          assert.ok(r.absY + r.absH <= meta.height);
        }
      }

      // 5. EPOC 4-specialist planet reaches QUORUM_MET
      assert.equal(bundle.epocPlanet.specialists.length, 4);
      const quorum = evaluateEpocQuorum(bundle.epocPlanet);
      assert.equal(quorum.status, 'QUORUM_MET');

      // 6. UML 2.x model compiles with 0 errors and all Design-by-Contract invariants passing
      const umlRes = compileUmlToScheme(bundle.umlModel, bundle.config);
      assert.equal(umlRes.compileError, null);
      assert.equal(umlRes.vmError, null);
      assert.equal(umlRes.allContractsPass, true);

      // 7. Full live project validation passes with 0 errors
      const projectedWorld: VoxelWorld = {
        name: bundle.appName,
        revision: 1,
        cells: projectPlanetToVoxelCells(bundle.epocPlanet) as VoxelWorld['cells'],
      };
      const validation = validateLiveProject({
        config: bundle.config,
        widgets: bundle.widgets,
        world: projectedWorld,
        epocPlanet: bundle.epocPlanet,
        codeErrors: [],
      });
      assert.equal(
        validation.errorCount,
        0,
        `Validation errors for ${role}: ${validation.issues.map((i) => i.message).join('; ')}`
      );

      // 8. C++17 & Perl 5.005 artifacts verified
      assert.match(bundle.cppHeader, /static_assert\(sizeof\(CqnlNetFrame64\) == 64/);
      assert.match(bundle.perl5005Bridge, /require 5\.005;/);
      assert.match(bundle.perl5005Bridge, /unpack\('a44 a16 C4'/);
    });
  }
});
