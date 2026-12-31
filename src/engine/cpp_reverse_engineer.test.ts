import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  LEGACY_CPP_SAMPLES,
  reverseEngineerCppToStudio5d,
} from './cpp_reverse_engineer';
import { createDiskFromDataset, generate6nfHeader } from './datastore_6nf';
import { createEpocPlanet, emitEpocPlanetHeader } from './epoc_planet';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import { buildHandlersBundleHeader, type QtLispHandler } from './lisp_handlers';
import { generateWysiwygCode, type QtCanvasWidget } from './qt_wysiwyg';
import { createVoxelWorld, emitVoxelWorldHeader, getVoxel, setVoxel } from './voxel_world';

describe('Bi-Directional C/C++ -> Studio 5D Reverse-Engineering Engine', () => {
  it('round-trips src/qt_ui_layout.h back into QtCanvasWidget[] and display profile', () => {
    const widgets: QtCanvasWidget[] = [
      { id: 'lcd_main', qtClass: 'QLCDNumber', label: 'Temp', x: 8, y: 8, w: 120, h: 36, value: '22', action: '(emit 22)', color: 'emerald' },
      { id: 'btn_ok', qtClass: 'QPushButton', label: 'Boost', x: 136, y: 8, w: 72, h: 32, value: '', action: '(+ 22 1)', color: 'sky', pins: [48] },
    ];
    const generated = generateWysiwygCode(widgets, 'Lab Thermo', 'st7789_240');
    const editedCpp = generated.cpp.replace('"Temp"', '"Zone 1 Temp"');
    const rev = reverseEngineerCppToStudio5d('src/qt_ui_layout.h', editedCpp);

    assert.equal(rev.sourceKind, 'qt_ui_layout');
    assert.equal(rev.profile, 'st7789_240');
    assert.equal(rev.widgets?.length, 2);
    assert.equal(rev.widgets?.[0].label, 'Zone 1 Temp');
    assert.deepEqual(rev.widgets?.[1].pins, [48]);
  });

  it('round-trips src/qt_handlers.h back into FSM QtLispHandler[]', () => {
    const handlers: QtLispHandler[] = [
      {
        id: 'h_boost',
        widgetId: 'btn_ok',
        event: 'onClick',
        label: 'Boost Click',
        fromState: 'READY',
        targetState: 'ACTIVE',
        guardExpr: '',
        blocks: [
          { id: 'b1', kind: 'set_widget', targetWidgetId: 'lcd_main', value: '24' },
          { id: 'b2', kind: 'db_put', entityType: 'zone', entityId: 'z1', attr: 'setpoint_c', value: '24' },
          { id: 'b3', kind: 'emit', value: '24' },
        ],
      },
    ];
    const hdr = buildHandlersBundleHeader(handlers, 'Lab Thermo', 'st7789_240');
    const rev = reverseEngineerCppToStudio5d('src/qt_handlers.h', hdr);

    assert.equal(rev.sourceKind, 'qt_handlers');
    assert.equal(rev.handlers?.length, 1);
    assert.equal(rev.handlers?.[0].id, 'h_boost');
    assert.equal(rev.handlers?.[0].targetState, 'ACTIVE');
    assert.ok(rev.handlers?.[0].blocks.some((b) => b.kind === 'db_put' && b.attr === 'setpoint_c'));
    assert.ok(rev.handlers?.[0].blocks.some((b) => b.kind === 'set_widget' && b.targetWidgetId === 'lcd_main'));
  });

  it('round-trips src/datastore_6nf.h and src/epoc_planet.h accurately', () => {
    const disk = createDiskFromDataset('thermostat_log');
    const dsHdr = generate6nfHeader(disk, 'Thermo');
    const revDs = reverseEngineerCppToStudio5d('src/datastore_6nf.h', dsHdr);
    assert.equal(revDs.sourceKind, 'datastore_6nf');
    assert.equal(revDs.datasetId, 'thermostat_log');
    assert.ok((revDs.atoms?.length ?? 0) >= 3);

    const planet = createEpocPlanet('quad_planet', 'Lab Planet');
    const epocHdr = emitEpocPlanetHeader(planet, DEFAULT_ESP32_CONFIG);
    const revEpoc = reverseEngineerCppToStudio5d('src/epoc_planet.h', epocHdr);
    assert.equal(revEpoc.sourceKind, 'epoc_planet');
    assert.equal(revEpoc.epocPlanet?.specialists.length, planet.specialists.length);
  });

  it('decodes edited kWorldPacked[128] from voxel4d.hpp straight into a VoxelWorld', () => {
    let world = createVoxelWorld('flat_world');
    world = setVoxel(world, 0, 2, 1, 2, 3); // Lisp block at (0,2,1,2)
    world = setVoxel(world, 3, 1, 2, 1, 6); // T* beacon at (3,1,2,1)
    const hdr = emitVoxelWorldHeader(world, DEFAULT_ESP32_CONFIG);
    const rev = reverseEngineerCppToStudio5d('include/esp32_cqnl_voxel4d.hpp', hdr);

    assert.equal(rev.sourceKind, 'voxel4d');
    assert.ok(rev.voxelWorld);
    assert.equal(getVoxel(rev.voxelWorld!, 0, 2, 1, 2), 3);
    assert.equal(getVoxel(rev.voxelWorld!, 3, 1, 2, 1), 6);
  });

  it('reverse-engineers legacy Arduino, FreeRTOS, and Qt C/C++ samples into Studio 5D', () => {
    const arduino = LEGACY_CPP_SAMPLES.find((s) => s.id === 'arduino_thermostat')!;
    const revArd = reverseEngineerCppToStudio5d(arduino.filename, arduino.code);
    assert.equal(revArd.sourceKind, 'legacy_cpp');
    assert.equal(revArd.detectedLegacy, true);
    assert.ok((revArd.widgets?.length ?? 0) >= 3);
    assert.ok((revArd.handlers?.length ?? 0) >= 2);
    assert.ok((revArd.atoms?.length ?? 0) >= 4);
    assert.ok(revArd.findings.some((f) => f.oldPattern.includes('malloc')));
    assert.ok(revArd.findings.some((f) => f.oldPattern.includes('delay(')));
    assert.ok(revArd.lispCode?.includes('(define '));

    const rtos = LEGACY_CPP_SAMPLES.find((s) => s.id === 'freertos_dual_core')!;
    const revRtos = reverseEngineerCppToStudio5d(rtos.filename, rtos.code);
    assert.equal(revRtos.epocPlanet?.specialists.length, 2);

    const qt = LEGACY_CPP_SAMPLES.find((s) => s.id === 'classic_qt_moc')!;
    const revQt = reverseEngineerCppToStudio5d(qt.filename, qt.code);
    assert.ok((revQt.widgets?.length ?? 0) >= 4);
    assert.ok(revQt.findings.some((f) => f.oldPattern.includes('Q_OBJECT')));
  });
});
