import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildVoxelWorldFromAiApp,
  classifyVoxelBlock,
  normalizeAiAppBundle,
  normalizeAiAtoms,
  normalizeAiSingleHandler,
} from './mc5d_block_modal.ts';
import { DEFAULT_ESP32_CONFIG } from './esp32s3.ts';
import { buildFlashPackageFiles } from './esp32_ide.ts';
import { buildHandlersBundleHeader, compileAndTestHandler } from './lisp_handlers.ts';
import { compileLispToAsm } from './lisp.ts';
import {
  evaluatePhysicalResolution,
  evaluateTautologicalResolution,
} from './voxel_world.ts';

test('Block = HWA or () classifies every voxel block id to its dedicated modal', () => {
  const origin = classifyVoxelBlock(1);
  assert.equal(origin.kind, '()');
  assert.equal(origin.modalKind, 'origin');

  const expected: Array<[2 | 3 | 4 | 5 | 6, string]> = [
    [2, 'qt'],
    [3, 'lisp'],
    [4, 'asm'],
    [5, 'datastore'],
    [6, 'verify'],
  ];

  for (const [id, modalKind] of expected) {
    const cls = classifyVoxelBlock(id);
    assert.equal(cls.kind, 'HWA');
    assert.equal(cls.modalKind, modalKind);
    assert.ok(cls.modalTitle.length > 0);
  }
});

test('normalizeAiAppBundle sanitizes widgets, sensors, handlers, lisp loop, and 6NF atoms', () => {
  const bundle = normalizeAiAppBundle({
    appName: 'Smart Greenhouse',
    summary: 'Monitor temp and drive cooling fan.',
    lispLoop: '(emit (+ 20 5))',
    widgets: [
      { qtClass: 'QLabel', label: 'Temp', value: '25C', x: 10, y: 12, w: 100, h: 36, action: '(emit 25)', partId: 'thermistor_ntc' },
      { qtClass: 'QPushButton', label: 'Fan', value: 'ON', x: 120, y: 12, w: 96, h: 36, action: '(emit 1)' },
      { qtClass: 'BogusClass', label: 'Safe', value: '0', x: 999, y: -10, w: 10, h: 400, action: 'not lisp' },
    ],
    handlers: [
      { label: 'Auto Fan', widgetIndex: 0, event: 'onTick', fromState: 'boot', targetState: 'cool', rawExpr: '(emit 1)' },
    ],
    atoms6nf: [
      { entityType: 'sensor reading', entityId: 'ntc-1', attr: 'temp c', value: '25', valueType: 'int' },
      { entityType: 'fan', entityId: 'relay_1', attr: 'active', value: 'true', valueType: 'bad_type' },
    ],
  });

  assert.equal(bundle.appName, 'Smart Greenhouse');
  assert.equal(bundle.widgets.length, 3);
  assert.equal(bundle.widgets[0].partId, 'thermistor_ntc');
  assert.equal(bundle.widgets[2].qtClass, 'QPushButton');
  assert.equal(bundle.widgets[2].x, 210);
  assert.equal(bundle.widgets[2].y, 4);
  assert.equal(bundle.widgets[2].w, 40);
  assert.equal(bundle.widgets[2].h, 96);
  assert.equal(bundle.widgets[2].action, '(emit 1)');

  assert.equal(compileLispToAsm(bundle.lispLoop).errors.length, 0);
  assert.equal(bundle.handlers.length, 1);
  assert.equal(compileAndTestHandler(bundle.handlers[0]).errors.length, 0);

  assert.equal(bundle.atoms6nf.length, 2);
  assert.equal(bundle.atoms6nf[0].entityType, 'sensor_reading');
  assert.equal(bundle.atoms6nf[0].valueType, 'int');
  assert.equal(bundle.atoms6nf[1].valueType, 'text');
});

test('normalizeAiAppBundle maps common sensor aliases, handles atoms fallback, and populates 5D OK voxel world', () => {
  const bundle = normalizeAiAppBundle(
    {
      appName: 'Greenhouse Node',
      lispLoop: '(define t 26) (emit (if (> t 24) 1 0))',
      widgets: [
        { qtClass: 'QLCDNumber', label: 'Temp', value: '26', x: 10, y: 10, w: 120, h: 40, action: 'read', partId: 'dht22_temp' },
        { qtClass: 'QPushButton', label: 'Fan', value: 'ON', x: 10, y: 60, w: 120, h: 36, action: 'toggle', partId: 'fan_relay' },
      ],
      handlers: [
        { label: 'Sample', widgetIndex: 0, event: 'onTick', fromState: 'IDLE', targetState: 'COOL', rawExpr: '(emit 1)' },
      ],
      atoms: [
        { entityType: 'sensor', entityId: 's1', attr: 'temp_c', value: '26', valueType: 'int' },
      ],
    },
    'ssd1306_128'
  );

  assert.equal(bundle.widgets[0].partId, 'thermistor_ntc');
  assert.equal(bundle.widgets[1].partId, 'dc_motor');
  assert.ok(bundle.widgets[0].x + bundle.widgets[0].w <= 128);
  assert.equal(bundle.atoms6nf.length, 1);

  const world = buildVoxelWorldFromAiApp(bundle, DEFAULT_ESP32_CONFIG);
  const phys = evaluatePhysicalResolution(world, DEFAULT_ESP32_CONFIG);
  const taut = evaluateTautologicalResolution(world);
  assert.equal(phys.status, 'PASS');
  assert.equal(taut.status, 'TAUT');
  assert.ok(phys.totalBlocks > 16);
});

test('normalizeAiSingleHandler and normalizeAiAtoms handle partial or invalid AI shapes gracefully', () => {
  const h = normalizeAiSingleHandler({ rawExpr: 'invalid(((lisp', event: 'weird' }, [], 'system');
  assert.equal(h.event, 'onClick');
  assert.equal(h.widgetId, 'system');
  assert.equal(compileAndTestHandler(h).errors.length, 0);

  const atoms = normalizeAiAtoms([{ entityType: '', entityId: '', attr: '', value: '42', valueType: 'int' }]);
  assert.equal(atoms.length, 1);
  assert.equal(atoms[0].entityType, 'device');
  assert.equal(atoms[0].entityId, 'node_1');
  assert.equal(atoms[0].attr, 'metric_1');
});

test('AI generation wires closed-loop multi-block handlers into executable C++17 firmware & HTTP routes', () => {
  const bundle = normalizeAiAppBundle({
    appName: 'TicTacToe Dial',
    summary: 'Circular dial + button Tic-Tac-Toe game.',
    lispLoop: '(define cell 4) (define turn 1) (emit (+ (* turn 10) cell))',
    widgets: [
      { qtClass: 'QDial', label: 'Cell', value: '4', x: 10, y: 40, w: 96, h: 96, action: '(emit 4)', partId: 'potentiometer' },
      { qtClass: 'QPushButton', label: 'Mark', value: 'X', x: 120, y: 50, w: 104, h: 48, action: '(emit 1)', partId: 'push_button' },
      { qtClass: 'QLCDNumber', label: 'Turn', value: '1', x: 120, y: 112, w: 104, h: 40, action: '(emit 1)' },
    ],
    handlers: [
      {
        label: 'Dial Cursor',
        widgetIndex: 0,
        event: 'onChange',
        fromState: 'SELECT',
        targetState: 'CURSOR',
        rawExpr: '(emit 4)',
        targetWidgetIndex: 2,
        targetValue: 'C4',
        dbEntityType: 'game',
        dbEntityId: 'ttt_0',
        dbAttr: 'cursor',
        dbValue: '4',
      },
      {
        label: 'Place Mark',
        widgetIndex: 1,
        event: 'onClick',
        fromState: 'CURSOR',
        targetState: 'NEXT_TURN',
        rawExpr: '(emit 1)',
      },
    ],
    atoms6nf: [
      { entityType: 'game', entityId: 'ttt_0', attr: 'turn', value: 'X', valueType: 'text' },
    ],
  });

  // Explicit and inferred closed-loop blocks exist on both handlers
  assert.ok(bundle.handlers[0].blocks.some((b) => b.kind === 'set_widget' && b.targetWidgetId === 'qt_3'));
  assert.ok(bundle.handlers[0].blocks.some((b) => b.kind === 'db_put' && b.entityType === 'game' && b.attr === 'cursor'));
  assert.ok(bundle.handlers[1].blocks.some((b) => b.kind === 'db_put'));

  const handlersHeader = buildHandlersBundleHeader(bundle.handlers, bundle.appName, 'st7789_240');
  assert.ok(handlersHeader.includes('CQNL_H_ASM_0'));
  assert.ok(handlersHeader.includes('CQNL_HANDLER_DB_WRITES'));
  assert.ok(handlersHeader.includes('CQNL_HANDLER_UI_UPDATES'));
  assert.ok(handlersHeader.includes('cqnl_dispatch_handler('));
  assert.ok(handlersHeader.includes('cqnl_dispatch_boot_handlers()'));
  assert.ok(handlersHeader.includes('cqnl_dispatch_tick_handlers('));
  assert.ok(handlersHeader.includes('cqnl_handlers_json()'));

  const files = buildFlashPackageFiles(
    DEFAULT_ESP32_CONFIG,
    bundle.lispLoop,
    compileLispToAsm(bundle.lispLoop).asm,
    { id: 'ttt', name: bundle.appName, summary: bundle.summary, wrapWithQt: true, includeFb0: true, columns: 2, widgets: [] },
    undefined,
    undefined,
    { handlersHeaderCpp: handlersHeader }
  );
  const mainCpp = files.find((f) => f.path === 'src/main.cpp')?.content ?? '';
  const httpH = files.find((f) => f.path === 'src/http_fb0_server.h')?.content ?? '';
  assert.ok(mainCpp.includes('cqnl_dispatch_boot_handlers();'));
  assert.ok(mainCpp.includes('cqnl_dispatch_tick_handlers(millis());'));
  assert.ok(httpH.includes('"/handlers.json"'));
  assert.ok(httpH.includes('"/state.json"'));
  assert.ok(httpH.includes('"/event"'));
});
