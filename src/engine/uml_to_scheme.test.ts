import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ESP32_CONFIG, getEsp32Profile } from './esp32s3';
import { evaluateEpocQuorum } from './epoc_planet';
import { resolveStaticLayout } from './qt_nested_layout';
import {
  compileUmlToScheme,
  createUmlPreset,
  exportUmlToTextDsl,
  materializeUmlToStudio5d,
  parseUmlTextDsl,
  type UmlPresetId,
} from './uml_to_scheme';

describe('UML 2.x -> Executable Scheme & EPOC 44:16:4 Compiler', () => {
  const presets: UmlPresetId[] = ['sat_net', 'eclipse_scheme', 'reactor_fsm'];

  for (const preset of presets) {
    it(`compiles preset "${preset}" cleanly to R5RS, CQNL VM, ASM, EPOC C++, and Perl 5.005`, () => {
      const model = createUmlPreset(preset);
      const compiled = compileUmlToScheme(model, DEFAULT_ESP32_CONFIG);

      assert.equal(compiled.compileError, null, `unexpected compileError: ${compiled.compileError}`);
      assert.equal(compiled.vmError, null, `unexpected vmError: ${compiled.vmError}`);
      assert.ok(compiled.vmCycles > 0, 'expected deterministic non-zero VM cycles');
      assert.ok(compiled.asmOps > 0, 'expected compiled CQNL ASM ops');
      assert.ok(compiled.vmOutput.length > 0, 'expected non-empty live VM output');
      assert.ok(compiled.contracts.length > 0, 'expected executable Design-by-Contract invariants');
      assert.equal(compiled.allContractsPass, true, 'all preset invariants should pass by default');

      // Standards-faithful R5RS Scheme checks
      assert.match(compiled.r5rsScheme, /\(define \(make-/);
      assert.match(compiled.r5rsScheme, /assert-contract/);
      assert.match(compiled.r5rsScheme, /dispatch/);

      // EPOC 44:16:4 C++17 static 64-byte frame checks
      assert.match(compiled.epocCppHeader, /struct alignas\(64\) UmlEpocFrame64/);
      assert.match(compiled.epocCppHeader, /workspace44\[44\]/);
      assert.match(compiled.epocCppHeader, /selfState16\[16\]/);
      assert.match(compiled.epocCppHeader, /bind4\[4\]/);

      // Perl 5.005 mission-critical wire-frame checks (no modern Perl 5.10+ features)
      assert.match(compiled.perl5005Wire, /require 5\.005;/);
      assert.match(compiled.perl5005Wire, /use strict;/);
      assert.match(compiled.perl5005Wire, /pack\('a44 a16 C4'/);

      // 1999 vs 2026 era proof metrics
      assert.equal(compiled.benchmark.epoc2026GcPauses, 0);
      assert.ok(compiled.benchmark.ramReductionPct > 90);
      assert.ok(compiled.benchmark.speedupFactor > 1);
    });
  }

  it('starts cleanly from the empty () UML preset with zero errors and round-trips DSL', () => {
    const empty = createUmlPreset('empty');
    assert.equal(empty.preset, 'empty');
    assert.equal(empty.classes.length, 0);
    assert.equal(empty.relations.length, 0);

    const compiled = compileUmlToScheme(empty, DEFAULT_ESP32_CONFIG);
    assert.equal(compiled.compileError, null, `unexpected compileError: ${compiled.compileError}`);
    assert.equal(compiled.vmError, null, `unexpected vmError: ${compiled.vmError}`);
    assert.equal(compiled.contracts.length, 0);
    assert.equal(compiled.allContractsPass, true);
    assert.equal(compiled.benchmark.epoc2026StaticBytes, 0);
    assert.equal(compiled.benchmark.legacy1999HeapBytes, 0);
    assert.equal(compiled.benchmark.ramReductionPct, 0);
    assert.equal(compiled.benchmark.epoc2026ParallelCores, 0);

    const dsl = exportUmlToTextDsl(empty);
    const parsed = parseUmlTextDsl(dsl, empty);
    assert.equal(parsed.errors.length, 0, `unexpected parse errors: ${parsed.errors.join('; ')}`);
    assert.equal(parsed.model.classes.length, 0);
    assert.equal(parsed.model.relations.length, 0);
  });

  it('catches a violated Corriveau Design-by-Contract invariant live on the VM', () => {
    const model = createUmlPreset('sat_net');
    const broken = {
      ...model,
      classes: model.classes.map((cls) =>
        cls.name === 'SatLinkModem'
          ? {
              ...cls,
              attributes: cls.attributes.map((a) =>
                a.name === 'snrDb' ? { ...a, initialValue: '5' } : a
              ),
            }
          : cls
      ),
    };

    const compiled = compileUmlToScheme(broken, DEFAULT_ESP32_CONFIG);
    assert.equal(compiled.compileError, null);
    assert.equal(compiled.vmError, null);
    assert.equal(compiled.allContractsPass, false);

    const snrAudit = compiled.contracts.find(
      (c) => c.className === 'SatLinkModem' && c.invariant.includes('snrDb')
    );
    assert.ok(snrAudit, 'expected SatLinkModem snrDb invariant audit');
    assert.equal(snrAudit.passed, false);
  });

  it('round-trips PlantUML-style UML text DSL cleanly without errors', () => {
    const original = createUmlPreset('sat_net');
    const dsl = exportUmlToTextDsl(original);
    assert.match(dsl, /^@model "Quorum Mesh Link"/m);
    assert.match(dsl, /class SatLinkModem <<specialist>>/);

    const parsed = parseUmlTextDsl(dsl, original);
    assert.equal(parsed.errors.length, 0, `unexpected parse errors: ${parsed.errors.join('; ')}`);
    assert.equal(parsed.model.classes.length, original.classes.length);
    assert.equal(parsed.model.relations.length, original.relations.length);

    for (const origCls of original.classes) {
      const match = parsed.model.classes.find((c) => c.name === origCls.name);
      assert.ok(match, `expected round-tripped class ${origCls.name}`);
      assert.equal(match.stereotype, origCls.stereotype);
      assert.equal(match.core, origCls.core);
      assert.equal(match.threadSlot, origCls.threadSlot);
      assert.equal(match.attributes.length, origCls.attributes.length);
      assert.equal(match.invariants.length, origCls.invariants.length);
    }
  });

  it('materializes UML into parallel EPOC 44:16:4 specialists and valid nested static Qt<T> UI', () => {
    const model = createUmlPreset('sat_net');
    const bundle = materializeUmlToStudio5d(model, DEFAULT_ESP32_CONFIG);

    assert.equal(bundle.epocPlanet.specialists.length, 4);
    const quorum = evaluateEpocQuorum(bundle.epocPlanet);
    assert.equal(quorum.status, 'QUORUM_MET');
    assert.ok(quorum.votesFor >= 3);

    // Must generate a nested QVBoxLayout hierarchy with zero out-of-bounds widgets
    const rootLayout = bundle.widgets.find((w) => w.qtClass === 'QVBoxLayout');
    assert.ok(rootLayout, 'expected root QVBoxLayout container');
    const children = bundle.widgets.filter((w) => w.parentId === rootLayout.id);
    assert.ok(children.length >= 2, 'expected nested child widgets inside QVBoxLayout');

    const meta = getEsp32Profile(DEFAULT_ESP32_CONFIG.profile);
    const summary = resolveStaticLayout(bundle.widgets, meta.width, meta.height);
    assert.ok(summary.maxDepth >= 2, 'expected multi-level nested static layout');
    for (const r of summary.resolved) {
      assert.ok(r.absX >= 0 && r.absY >= 0, `${r.widget.id} must have non-negative coords`);
      assert.ok(r.absX + r.absW <= meta.width, `${r.widget.id} exceeds display width`);
      assert.ok(r.absY + r.absH <= meta.height, `${r.widget.id} exceeds display height`);
    }
    assert.ok(bundle.lispCode.includes('(emit'), 'expected runnable CQNL Scheme/Lisp code');
  });
});
