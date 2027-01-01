import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import { runRecursiveAppPipeline } from './recursive_pipeline';
import {
  compileUmlToScheme,
  createUmlPreset,
  deriveUmlModelFromLiveProject,
  materializeUmlToStudio5d,
  mergeMaterializedWidgetsPreservingGeometry,
  type UmlClassNode,
} from './uml_to_scheme';
import {
  buildDefaultHandlersForWidgets,
  findDanglingHandlerWidgetIds,
  reconcileHandlersWithWidgets,
  type QtLispHandler,
} from './lisp_handlers';
import { generateWysiwygCode, type QtCanvasWidget } from './qt_wysiwyg';
import { compileLispToAsm } from './lisp';
import { assemble, createInitialVMState, runVM } from './vm';
import { buildFb1FrameData } from './qt_fb1';
import { buildLiveLogicSummary, buildFlashPackageFiles } from './esp32_ide';
import { createDiskFromDataset, putAtom6nf } from './datastore_6nf';
import { createEpocPlanet, runEpocPlanetTick } from './epoc_planet';
import { createVoxelWorld } from './voxel_world';
import { createQuadbitLattice } from './quadbit_5d';
import { createSeededHwaStore } from './hwa_cons';
import {
  parseProjectFile,
  serializeProjectFile,
  type Esp32ProjectSnapshot,
} from './esp32_project';
import {
  openCqnlProject,
  sealCqnlProject,
  type CqnlProjectWorkingSet,
} from './cqnl_project_bundle';
import {
  hasMeaningfulProjectState,
  loadProjectAutosave,
  saveProjectAutosave,
} from './project_autosave';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe('End-to-End Pipeline Integrity & Single Source of Truth', () => {
  it('runs generation -> UML live hydration -> Scheme -> Qt<T>/handlers/Lisp/ASM/VM/fb1 -> 6NF -> EPOC -> autosave & sealed .cqnl round-trip with zero data loss', async () => {
    const config = { ...DEFAULT_ESP32_CONFIG, pins: { ...DEFAULT_ESP32_CONFIG.pins } };

    // 1. Generate a real live project via offline deterministic recursive pipeline
    const pipelineResult = await runRecursiveAppPipeline({
      idea: 'Build a greenhouse humidity monitor with fan relay and setpoint slider',
      config,
      epocPlanet: createEpocPlanet('empty', 'Greenhouse Monitor'),
      useLlm: false,
    });

    assert.ok(pipelineResult.model.classes.length > 0, 'Generated project must contain UML classes');
    assert.ok(pipelineResult.bundle.widgets.length > 0, 'Generated project must materialize Qt<T> widgets');
    assert.ok(pipelineResult.spec.version >= 1, 'Specification document must be produced');

    // 2. UML -> Scheme edits remain live and non-destructive
    const editedClass: UmlClassNode = {
      id: 'cls_humid_guard',
      name: 'HumidityGuard',
      stereotype: 'specialist',
      core: 1,
      threadSlot: 2,
      x: 320,
      y: 220,
      attributes: [{ visibility: '+', name: 'max_rh', type: 'int16', initialValue: '72' }],
      operations: [
        {
          visibility: '+',
          name: 'evaluate',
          params: '',
          returnType: 'int32',
          schemeExpr: '(+ max_rh 1)',
        },
      ],
      invariants: ['(<= max_rh 100)'],
    };
    const editedUml = {
      ...pipelineResult.model,
      classes: [...pipelineResult.model.classes, editedClass],
    };
    const compiledUml = compileUmlToScheme(editedUml, config);
    assert.equal(compiledUml.compileError, null, 'Edited UML must compile cleanly to Scheme/CQNL/ASM');
    assert.ok(compiledUml.r5rsScheme.includes('HumidityGuard'), 'Scheme output must reflect edited UML class');

    // Customize geometry on an existing widget, then rematerialize non-destructively
    const existingWidgets: QtCanvasWidget[] = pipelineResult.bundle.widgets.map((w, idx) =>
      idx === 0 ? { ...w, x: 44, y: 52, w: 128, h: 36 } : { ...w }
    );
    const customHardwareWidget: QtCanvasWidget = {
      id: 'hw_custom_dht22',
      qtClass: 'QProgressBar',
      label: 'DHT22 RH%',
      value: '64',
      x: 16,
      y: 196,
      w: 140,
      h: 22,
      color: 'emerald',
      action: '(read-dht22 14)',
      partId: 'dht22_sensor',
      pins: [14],
    };
    const rematerialized = materializeUmlToStudio5d(editedUml, config);
    const mergedWidgets = mergeMaterializedWidgetsPreservingGeometry(
      [...existingWidgets, customHardwareWidget],
      rematerialized.widgets
    );
    const preservedFirst = mergedWidgets.find((w) => w.id === existingWidgets[0].id);
    assert.ok(preservedFirst, 'First widget must remain after rematerialization');
    assert.equal(preservedFirst.x, 44, 'Existing widget X geometry must be preserved');
    assert.equal(preservedFirst.y, 52, 'Existing widget Y geometry must be preserved');
    assert.ok(
      mergedWidgets.some((w) => w.id === 'hw_custom_dht22'),
      'Custom non-UML hardware widget must survive UML rematerialization'
    );

    // 3. Handler reconciliation guarantees zero dangling widget IDs
    const baseHandlers = buildDefaultHandlersForWidgets(mergedWidgets, rematerialized.appName);
    const danglingHandler: QtLispHandler = {
      id: 'hdl_dangling',
      label: 'Dangling Button Handler',
      widgetId: 'deleted_widget_999',
      event: 'onClick',
      fromState: 'BOOT',
      targetState: 'ACTIVE',
      guardExpr: '1',
      blocks: [{ id: 'blk_1', kind: 'emit', value: '42' }],
    };
    const danglingBefore = findDanglingHandlerWidgetIds(
      [...baseHandlers, danglingHandler],
      mergedWidgets
    );
    assert.deepEqual(
      danglingBefore.map((d) => d.missingWidgetId),
      ['deleted_widget_999']
    );
    const reconciledHandlers = reconcileHandlersWithWidgets(
      [...baseHandlers, danglingHandler],
      mergedWidgets
    );
    assert.deepEqual(
      findDanglingHandlerWidgetIds(reconciledHandlers, mergedWidgets),
      [],
      'Reconciled handlers must have zero dangling widget IDs'
    );
    assert.ok(
      reconciledHandlers.some((h) => h.widgetId === 'system'),
      'Built-in system lifecycle handlers (BOOT/tick) must be preserved'
    );

    // 4. Lisp -> ASM -> VM -> /dev/fb1 pipeline stays accurate
    const codeBundle = generateWysiwygCode(mergedWidgets, rematerialized.appName, config.profile);
    const compiledLisp = compileLispToAsm(rematerialized.lispCode);
    assert.equal(compiledLisp.errors.length, 0, 'Materialized Lisp must compile with zero errors');
    const assembled = assemble(compiledLisp.asm);
    assert.equal(assembled.errors.length, 0, 'Compiled ASM must assemble with zero errors');
    const vm = runVM(createInitialVMState(), assembled);
    assert.equal(vm.error, null, 'VM must execute without runtime errors');

    const summary = buildLiveLogicSummary({
      mode: 'lisp',
      lispSource: rematerialized.lispCode,
      asmSource: compiledLisp.asm,
      output: vm.output,
      cycles: vm.cycles,
      heapCells: vm.heap.length,
      errors: [],
      fallbackName: rematerialized.appName,
      overrideAppName: rematerialized.appName,
      overrideWidgets: mergedWidgets,
    });
    const fb1 = buildFb1FrameData(config, mergedWidgets, vm.output[0] ?? '0', 1);
    assert.ok(fb1.width > 0 && fb1.height > 0, '/dev/fb1 frame must have valid dimensions');
    assert.equal(fb1.widgetCount, mergedWidgets.length, '/dev/fb1 widgetCount must match merged widgets');
    assert.ok(fb1.checksumHex.startsWith('0x'), '/dev/fb1 checksum must be deterministic hex');

    // 5. 6NF datastore commit + EPOC tick stay coherent
    const disk = putAtom6nf(createDiskFromDataset('empty'), {
      entityType: 'greenhouse',
      entityId: 'bay1',
      attr: 'humidity_pct',
      value: '64',
      valueType: 'int',
    });
    assert.equal(disk.atoms.length, 1, '6NF commit must append live atom');

    const tickedPlanet = runEpocPlanetTick(rematerialized.epocPlanet, config);
    assert.equal(tickedPlanet.epoch, rematerialized.epocPlanet.epoch + 1, 'EPOC tick must advance epoch');

    // 6. Fallback live UML derivation works cleanly when no explicit UML exists yet
    const derivedUml = deriveUmlModelFromLiveProject({
      appName: rematerialized.appName,
      ideaPrompt: 'Greenhouse humidity monitor',
      widgets: mergedWidgets,
      handlers: reconciledHandlers,
      lispCode: rematerialized.lispCode,
      disk6nf: disk,
      epocPlanet: tickedPlanet,
      config,
      existingModel: createUmlPreset('empty'),
    });
    assert.equal(derivedUml.preset, 'live', 'Derived model must be marked live, never a demo fixture');
    assert.ok(derivedUml.classes.length >= 2, 'Derived model must project live widgets/6NF/EPOC entities');
    assert.ok(!derivedUml.name.includes('Quorum Mesh Link'), 'Derived model must never fall back to demo name');

    // Virgin () workspace must remain a clean 0-class model (not a synthetic RootSpecialist stub)
    const virginUml = deriveUmlModelFromLiveProject({
      appName: 'Untitled ()',
      ideaPrompt: '',
      widgets: [],
      handlers: [],
      lispCode: '()',
      disk6nf: createDiskFromDataset('empty'),
      epocPlanet: createEpocPlanet('empty', 'Untitled ()'),
      config,
      existingModel: createUmlPreset('empty'),
    });
    assert.equal(virginUml.preset, 'empty');
    assert.equal(virginUml.classes.length, 0, 'Virgin () workspace must not synthesize phantom UML classes');

    // 7. Snapshot (.cqnl.json), autosave, and sealed .cqnl package preserve 100% of live state
    const voxelWorld = createVoxelWorld('flat_world');
    const quadbitLattice = createQuadbitLattice('vacuum', rematerialized.appName, 0);
    const hwaStore = createSeededHwaStore(16);

    const snapshot: Esp32ProjectSnapshot = {
      schema: 'cqnl-esp32-project-v1',
      id: 'proj_greenhouse_test',
      name: rematerialized.appName,
      updatedAt: new Date().toISOString(),
      config,
      appName: rematerialized.appName,
      ideaPrompt: 'Greenhouse humidity monitor',
      logicMode: 'lisp',
      lispCode: rematerialized.lispCode,
      asmCode: compiledLisp.asm,
      qtLayoutCpp: codeBundle.cpp,
      widgets: mergedWidgets,
      handlers: reconciledHandlers,
      disk6nf: disk,
      napkinDoc: { title: rematerialized.appName, note: '', strokes: [], stamps: [], wires: [] },
      activeKitProjectId: null,
      epocPlanet: tickedPlanet,
      projectScope: 'planet',
      umlModel: editedUml,
      specDoc: pipelineResult.spec,
      fsmStateId: 'ACTIVE',
      voxelWorld,
      quadbitLattice,
      hwaStore,
    };

    const parsedSnap = parseProjectFile(serializeProjectFile(snapshot));
    assert.equal(parsedSnap.ok, true, 'Serialized Esp32ProjectSnapshot must parse cleanly');
    if (parsedSnap.ok) {
      assert.equal(parsedSnap.project.umlModel?.classes.length, editedUml.classes.length);
      assert.equal(parsedSnap.project.specDoc?.version, pipelineResult.spec.version);
      assert.equal(parsedSnap.project.fsmStateId, 'ACTIVE');
      assert.equal(parsedSnap.project.widgets.length, mergedWidgets.length);
      assert.equal(parsedSnap.project.disk6nf.atoms.length, 1);
    }

    const workingSet: CqnlProjectWorkingSet = {
      schema: 'cqnl-working-set-v1',
      projectId: snapshot.id,
      name: snapshot.name,
      config,
      uiSpec: {
        id: 'greenhouse',
        name: snapshot.name,
        summary: snapshot.ideaPrompt,
        wrapWithQt: true,
        includeFb0: true,
        columns: 2,
        widgets: [],
      },
      logicMode: 'lisp',
      displaySource: 'code',
      lispCode: snapshot.lispCode,
      asmCode: snapshot.asmCode,
      qtLayoutCpp: snapshot.qtLayoutCpp,
      wysiwygAppName: snapshot.appName,
      wysiwygWidgets: mergedWidgets,
      appliedAppName: snapshot.appName,
      appliedWidgets: mergedWidgets,
      ideaPrompt: snapshot.ideaPrompt,
      fbBindTarget: 'fb1',
      fileOverrides: {},
      customFiles: [],
      handlers: reconciledHandlers,
      fsmStateId: 'ACTIVE',
      disk6nf: disk,
      hwaStore,
      quadbitLattice,
      voxelWorld,
      epocPlanet: tickedPlanet,
      umlModel: editedUml,
      projectScope: 'planet',
      activeKitProjectId: null,
      napkinDoc: snapshot.napkinDoc,
      specDoc: pipelineResult.spec,
    };

    assert.equal(hasMeaningfulProjectState(workingSet), true);

    const memStorage = createMemoryStorage();
    const saved = saveProjectAutosave(workingSet, {
      storage: memStorage,
      activeTab: 'uml',
      reason: 'manual',
    });
    assert.equal(saved.ok, true, 'Autosave must succeed');
    const restored = loadProjectAutosave(memStorage);
    assert.equal(restored.found, true);
    assert.equal(restored.valid, true);
    assert.equal(restored.envelope?.workingSet.umlModel.classes.length, editedUml.classes.length);

    const flashFiles = buildFlashPackageFiles(
      config,
      snapshot.lispCode,
      snapshot.asmCode,
      workingSet.uiSpec,
      summary,
      snapshot.qtLayoutCpp
    );
    const sealed = sealCqnlProject(workingSet, flashFiles);
    const opened = openCqnlProject(sealed.text);
    assert.equal(opened.ok, true, 'Sealed .cqnl file must open with zero drift');
    assert.equal(opened.driftDetected, false);
    assert.equal(opened.workingSet?.umlModel.classes.length, editedUml.classes.length);
    assert.equal(opened.workingSet?.wysiwygWidgets.length, mergedWidgets.length);
    assert.equal(opened.workingSet?.disk6nf.atoms.length, 1);
  });
});

describe('De-Demo-Button Regression Guard', () => {
  const rootDir = process.cwd();
  const readComponent = (relPath: string) =>
    fs.readFileSync(path.join(rootDir, relPath), 'utf8');

  it('UmlSchemeStudio has zero hardcoded demo preset buttons', () => {
    const src = readComponent('src/components/UmlSchemeStudio.tsx');
    for (const forbidden of [
      'Quorum Mesh Link',
      'Scheme AST Model',
      'Thermal FSM',
      'Load Quorum Mesh Link',
      'handleLoadPreset',
      'createUmlPreset',
    ]) {
      assert.equal(
        src.includes(forbidden),
        false,
        `UmlSchemeStudio.tsx must not include removed demo preset symbol/label "${forbidden}"`
      );
    }
  });

  it('linked panels and toolbars have zero destructive demo preset controls', () => {
    const checks: Array<{ file: string; forbidden: string[] }> = [
      {
        file: 'src/components/QtWysiwygEditor.tsx',
        forbidden: ['handlePreset', 'Restore Calculator', '() Blank'],
      },
      {
        file: 'src/components/Datastore6nfPanel.tsx',
        forbidden: ['Pre-generated 6NF dataset', 'Reset Seed', 'PRE_GENERATED_6NF_DATASETS'],
      },
      {
        file: 'src/components/EpocPlanetPanel.tsx',
        forbidden: ['EPOC planet preset', 'handlePreset', 'Fail-Safe Quorum Reactor'],
      },
      {
        file: 'src/components/HwaEditView.tsx',
        forbidden: ['onQuickSeedTemplate', 'onResetEmptyApp'],
      },
      {
        file: 'src/components/Narrative3dtView.tsx',
        forbidden: ['onQuickSeedTemplate'],
      },
      {
        file: 'src/components/Tensor5dView.tsx',
        forbidden: ['onQuickSeedTemplate', 'Load Thermostat', 'Load Calculator'],
      },
      {
        file: 'src/components/StudioMc5dCodeDeck.tsx',
        forbidden: ['Choose legacy C/C++ sample', 'LEGACY_CPP_SAMPLES'],
      },
      {
        file: 'src/components/BeBrainstormPanel.tsx',
        forbidden: ['BE_IDEA_TEMPLATES', 'Starter Templates Grid'],
      },
      {
        file: 'src/components/Esp32IdeView.tsx',
        forbidden: [
          'ui-preset-select',
          'UI Preset',
          'handleSelectUiPreset',
          'Reverse-Engineer Legacy C/C++',
          'handleLoadLegacySample',
          'handleQuickSeedTemplate',
        ],
      },
    ];

    for (const { file, forbidden } of checks) {
      const src = readComponent(file);
      for (const token of forbidden) {
        assert.equal(
          src.includes(token),
          false,
          `${file} must not contain removed demo control "${token}"`
        );
      }
    }
  });
});
