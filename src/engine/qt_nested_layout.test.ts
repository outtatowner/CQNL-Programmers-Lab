import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ESP32_CONFIG, getEsp32Profile, type Esp32DisplayProfile } from './esp32s3';
import { compileLispToAsm } from './lisp';
import { buildFb1FrameData } from './qt_fb1';
import {
  addTabPageToWidget,
  createMultiPageTabbedPreset,
  createNestedDashboardPreset,
  deleteWidgetCascade,
  formatHwaHierarchySexpr,
  getContainerBreadcrumbs,
  getDirectChildren,
  getTabTitlesForWidget,
  isAutoLayoutQtClass,
  isContainerQtClass,
  renameWidgetIdCascade,
  reparentWidgetSafe,
  reorderSiblingInContainer,
  resolveStaticLayout,
  syncTabWidgetTitles,
} from './qt_nested_layout';
import {
  defaultWysiwygWidgets,
  generateWysiwygCode,
  getEffectiveBaseFont,
  type QtCanvasWidget,
} from './qt_wysiwyg';
import { buildMultiPageUiFromModel, createUmlPreset } from './uml_to_scheme';
import { assemble, createInitialVMState, runVM } from './vm';

test('isContainerQtClass and isAutoLayoutQtClass classify all layout and frame containers', () => {
  for (const cls of ['QVBoxLayout', 'QHBoxLayout', 'QGridLayout', 'QSplitter', 'QTabWidget', 'QStackedWidget'] as const) {
    assert.equal(isContainerQtClass(cls), true);
    assert.equal(isAutoLayoutQtClass(cls), true);
  }
  for (const cls of ['QGroupBox', 'QFrame', 'QScrollArea', 'QDialog'] as const) {
    assert.equal(isContainerQtClass(cls), true);
    assert.equal(isAutoLayoutQtClass(cls), false);
  }
  assert.equal(isContainerQtClass('QPushButton'), false);
  assert.equal(isContainerQtClass('QLCDNumber'), false);
});

test('QVBoxLayout stacks children vertically with deterministic integer pixels and zero overflow', () => {
  const widgets: QtCanvasWidget[] = [
    {
      id: 'vbox_1',
      qtClass: 'QVBoxLayout',
      label: 'Main VBox',
      x: 10,
      y: 10,
      w: 220,
      h: 220,
      action: '(hwa vbox_1)',
      value: '',
      color: 'sky',
      layoutPadding: 4,
      layoutGap: 6,
    },
    { id: 'c1', qtClass: 'QLabel', label: 'Top', x: 0, y: 0, w: 50, h: 20, action: '', value: 'Top', color: 'sky', parentId: 'vbox_1' },
    { id: 'c2', qtClass: 'QLCDNumber', label: 'Mid', x: 0, y: 0, w: 50, h: 20, action: '', value: '42', color: 'emerald', parentId: 'vbox_1' },
    { id: 'c3', qtClass: 'QPushButton', label: 'Go', x: 0, y: 0, w: 50, h: 20, action: '(+ 1 2)', value: '', color: 'amber', parentId: 'vbox_1' },
  ];

  const layout = resolveStaticLayout(widgets, 240, 240);
  const vbox = layout.byId['vbox_1'];
  const c1 = layout.byId['c1'];
  const c2 = layout.byId['c2'];
  const c3 = layout.byId['c3'];

  assert.equal(layout.maxDepth, 1);
  assert.equal(vbox.directChildCount, 3);
  assert.equal(vbox.descendantCount, 3);

  // Content area: x=14..226 (w=212), y=14..226 (h=212)
  assert.equal(c1.absX, 14);
  assert.equal(c1.absW, 212);
  assert.equal(c2.absX, 14);
  assert.equal(c3.absX, 14);

  // Strictly stacked top-to-bottom with 6px gap and exact bottom alignment
  assert.equal(c1.absY, 14);
  assert.equal(c2.absY, c1.absY + c1.absH + 6);
  assert.equal(c3.absY, c2.absY + c2.absH + 6);
  assert.equal(c3.absY + c3.absH, 226);

  for (const r of layout.resolved) {
    assert.ok(Number.isInteger(r.absX) && Number.isInteger(r.absY));
    assert.ok(Number.isInteger(r.absW) && Number.isInteger(r.absH));
    assert.ok(r.absX >= 0 && r.absY >= 0);
    assert.ok(r.absX + r.absW <= 240 && r.absY + r.absH <= 240);
  }
});

test('QHBoxLayout and QGridLayout partition static children cleanly across nested levels', () => {
  const preset = createNestedDashboardPreset('st7789_240');
  const layout = resolveStaticLayout(preset, 240, 240);

  // Root -> vbox_root (d0) -> hbox_header/grid_metrics/hbox_controls (d1) -> leaves (d2)
  assert.equal(layout.maxDepth, 2);
  assert.equal(layout.byId['vbox_root'].depth, 0);
  assert.equal(layout.byId['grid_metrics'].depth, 1);
  assert.equal(layout.byId['lcd_temp'].depth, 2);

  // QHBoxLayout header splits horizontally: lbl_title left of led_sync
  const lbl = layout.byId['lbl_title'];
  const led = layout.byId['led_sync'];
  assert.equal(lbl.absY, led.absY);
  assert.ok(lbl.absX + lbl.absW < led.absX, 'QHBoxLayout children should sit side by side');

  // QGridLayout (2 cols) places 4 telemetry widgets in a 2x2 grid
  const lcd = layout.byId['lcd_temp'];
  const bar = layout.byId['bar_load'];
  const ntc = layout.byId['sens_ntc'];
  const dial = layout.byId['dial_gain'];
  assert.equal(lcd.absY, bar.absY);
  assert.ok(lcd.absX + lcd.absW < bar.absX);
  assert.equal(ntc.absY, dial.absY);
  assert.ok(lcd.absY + lcd.absH < ntc.absY);
  assert.equal(lcd.absX, ntc.absX);
  assert.equal(bar.absX, dial.absX);

  // Pre-order guarantee: every parent appears strictly before its children
  const indexById = new Map(layout.resolved.map((r, i) => [r.widget.id, i]));
  for (const r of layout.resolved) {
    if (r.parentId) {
      assert.ok(
        indexById.get(r.parentId)! < indexById.get(r.widget.id)!,
        `Parent ${r.parentId} must precede child ${r.widget.id}`
      );
    }
  }
});

test('Nested HWA preset fits every ESP32 screen profile cleanly with 0 overflow', () => {
  const profiles: Esp32DisplayProfile[] = [
    'st7789_240',
    'ili9341_320',
    'ssd1306_128',
    'gc9a01_240',
    'sh8601_466',
  ];
  for (const profile of profiles) {
    const meta = getEsp32Profile(profile);
    const widgets = defaultWysiwygWidgets(profile, 'nested');
    assert.ok(widgets.length >= 5, `${profile} nested preset should have containers + leaves`);
    const layout = resolveStaticLayout(widgets, meta.width, meta.height);
    assert.ok(layout.maxDepth >= 2, `${profile} should nest at least 2 levels deep`);
    for (const r of layout.resolved) {
      assert.ok(r.absX >= 0 && r.absY >= 0, `${profile}/${r.widget.id} negative origin`);
      assert.ok(r.absX + r.absW <= meta.width, `${profile}/${r.widget.id} exceeds width ${meta.width}`);
      assert.ok(r.absY + r.absH <= meta.height, `${profile}/${r.widget.id} exceeds height ${meta.height}`);
    }
  }
});

test('QTabWidget and QStackedWidget control static child visibility via activeChildIdx', () => {
  const widgets: QtCanvasWidget[] = [
    {
      id: 'tabs_1',
      qtClass: 'QTabWidget',
      label: 'Pages',
      x: 8,
      y: 8,
      w: 220,
      h: 180,
      action: '',
      value: 'Main | Config',
      color: 'sky',
      activeChildIdx: 1,
    },
    { id: 'page_main', qtClass: 'QLabel', label: 'Main', x: 0, y: 0, w: 100, h: 40, action: '', value: 'Main', color: 'sky', parentId: 'tabs_1' },
    { id: 'page_cfg', qtClass: 'QPushButton', label: 'Save', x: 0, y: 0, w: 100, h: 40, action: '(+ 1 1)', value: '', color: 'emerald', parentId: 'tabs_1' },
  ];

  const layout = resolveStaticLayout(widgets, 240, 240);
  assert.equal(layout.byId['tabs_1'].visible, true);
  assert.equal(layout.byId['page_main'].visible, false);
  assert.equal(layout.byId['page_cfg'].visible, true);
});

test('Tree utilities: breadcrumbs, direct children, reorder, cascade rename, cascade delete, cycle guard', () => {
  const preset = createNestedDashboardPreset('st7789_240');

  // Breadcrumbs from Root -> vbox_root -> grid_metrics
  const crumbs = getContainerBreadcrumbs(preset, 'grid_metrics', 'Root (240x240)');
  assert.deepEqual(
    crumbs.map((c) => c.id),
    [null, 'vbox_root', 'grid_metrics']
  );

  // Direct children filtering
  const rootChildren = getDirectChildren(preset, null);
  assert.deepEqual(rootChildren.map((w) => w.id), ['vbox_root']);
  const vboxChildren = getDirectChildren(preset, 'vbox_root');
  assert.deepEqual(vboxChildren.map((w) => w.id), ['hbox_header', 'grid_metrics', 'hbox_controls']);

  // Reorder sibling down
  const reordered = reorderSiblingInContainer(preset, 'hbox_header', 'down');
  assert.deepEqual(
    getDirectChildren(reordered, 'vbox_root').map((w) => w.id),
    ['grid_metrics', 'hbox_header', 'hbox_controls']
  );

  // Cascade rename updates children's parentId
  const renamed = renameWidgetIdCascade(preset, 'grid_metrics', 'telemetry_grid');
  assert.equal(renamed.some((w) => w.id === 'telemetry_grid'), true);
  assert.equal(getDirectChildren(renamed, 'telemetry_grid').length, 4);

  // Cascade delete removes container + all descendants
  const afterDel = deleteWidgetCascade(preset, 'grid_metrics');
  assert.equal(afterDel.some((w) => w.id === 'grid_metrics'), false);
  assert.equal(afterDel.some((w) => w.id === 'lcd_temp'), false);
  assert.equal(afterDel.some((w) => w.id === 'dial_gain'), false);
  assert.equal(afterDel.some((w) => w.id === 'hbox_header'), true);

  // Cycle guard never hangs
  const cyclic: QtCanvasWidget[] = [
    { id: 'a', qtClass: 'QVBoxLayout', label: 'A', x: 0, y: 0, w: 100, h: 100, action: '', value: '', color: 'sky', parentId: 'b' },
    { id: 'b', qtClass: 'QHBoxLayout', label: 'B', x: 0, y: 0, w: 100, h: 100, action: '', value: '', color: 'sky', parentId: 'a' },
  ];
  const cyclicResolved = resolveStaticLayout(cyclic, 240, 240);
  assert.equal(cyclicResolved.resolved.length, 2);
});

test('generateWysiwygCode emits recursive HWA S-expr and compile-time static C++17 table that runs on VM', () => {
  const preset = createNestedDashboardPreset('st7789_240');
  const sexpr = formatHwaHierarchySexpr(preset, 240, 240);
  assert.ok(sexpr.includes('(. HWA::Root'));
  assert.ok(sexpr.includes('(QVBoxLayout vbox_root'));
  assert.ok(sexpr.includes('(QGridLayout grid_metrics'));

  const code = generateWysiwygCode(preset, 'Nested ESP32 HUD', 'st7789_240');
  assert.ok(code.lisp.includes('HWA := (. HWA HWA[])'));
  assert.ok(code.cpp.includes('CQNL_UI_MAX_DEPTH = 2'));
  assert.ok(code.cpp.includes('"vbox_root"'));
  assert.ok(code.cpp.includes('0 runtime layout solver'));

  // Generated Lisp compiles cleanly to ASM and runs to halt on the CQNL VM
  const compiled = compileLispToAsm(code.lisp);
  assert.equal(compiled.errors.length, 0, compiled.errors[0]?.message);
  const program = assemble(compiled.asm, compiled.lineMap);
  assert.equal(program.errors.length, 0, program.errors[0]?.message);
  const vm = runVM(createInitialVMState(), program, 6000);
  assert.equal(vm.flags.halted, true);
  assert.equal(vm.error, null);
});

test('Weighted and fixed-span QVBoxLayout keeps header/status compact while expanding main content', () => {
  const widgets: QtCanvasWidget[] = [
    { id: 'root', qtClass: 'QVBoxLayout', label: 'Root', x: 0, y: 0, w: 240, h: 240, action: '', value: '', color: 'sky', layoutPadding: 4, layoutGap: 4 },
    { id: 'hdr', qtClass: 'QLabel', label: 'Header', x: 0, y: 0, w: 200, h: 22, action: '', value: 'Header', color: 'sky', parentId: 'root', layoutFixedSize: 22 },
    { id: 'body', qtClass: 'QTabWidget', label: 'Pages', x: 0, y: 0, w: 200, h: 120, action: '', value: 'Live | Ctrl', color: 'sky', parentId: 'root', layoutWeight: 1 },
    { id: 'bar', qtClass: 'QStatusBar', label: 'Status', x: 0, y: 0, w: 200, h: 16, action: '', value: 'OK', color: 'slate', parentId: 'root', layoutFixedSize: 16 },
  ];
  const layout = resolveStaticLayout(widgets, 240, 240);
  assert.equal(layout.byId['hdr'].absH, 22);
  assert.equal(layout.byId['bar'].absH, 16);
  // Content height: 240 - 8 padding - 8 gaps - 22 hdr - 16 bar = 186
  assert.equal(layout.byId['body'].absH, 186);
  assert.equal(layout.byId['bar'].absY + layout.byId['bar'].absH, 236);
});

test('Multi-page tabbed preset and buildMultiPageUiFromModel fit all 5 ESP32 profiles with interactive pages', () => {
  const profiles: Esp32DisplayProfile[] = [
    'st7789_240',
    'ili9341_320',
    'ssd1306_128',
    'gc9a01_240',
    'sh8601_466',
  ];
  const sampleUml = createUmlPreset('sat_net');
  for (const profile of profiles) {
    const meta = getEsp32Profile(profile);
    const preset = createMultiPageTabbedPreset(profile, 'Hub App');
    const layout = resolveStaticLayout(preset, meta.width, meta.height);
    assert.ok(layout.resolved.some((r) => r.widget.qtClass === 'QTabWidget'), `${profile} preset should include QTabWidget`);
    for (const r of layout.resolved) {
      assert.ok(r.absX >= 0 && r.absY >= 0);
      assert.ok(r.absX + r.absW <= meta.width, `${profile}/${r.widget.id} exceeds width`);
      assert.ok(r.absY + r.absH <= meta.height, `${profile}/${r.widget.id} exceeds height`);
    }

    const fromSpec = buildMultiPageUiFromModel(sampleUml, {
      ...DEFAULT_ESP32_CONFIG,
      profile,
    });
    const specLayout = resolveStaticLayout(fromSpec, meta.width, meta.height);
    assert.ok(specLayout.resolved.some((r) => r.widget.qtClass === 'QTabWidget'));
    for (const r of specLayout.resolved) {
      assert.ok(r.absX >= 0 && r.absY >= 0);
      assert.ok(r.absX + r.absW <= meta.width, `${profile}/spec/${r.widget.id} exceeds width`);
      assert.ok(r.absY + r.absH <= meta.height, `${profile}/spec/${r.widget.id} exceeds height`);
    }
  }
});

test('Tab page management, reparenting cycle guard, and synced tab titles work deterministically', () => {
  const base = createMultiPageTabbedPreset('st7789_240');
  const tabsId = 'mp_tabs';
  const beforeKids = getDirectChildren(base, tabsId);
  assert.equal(beforeKids.length, 3);
  assert.deepEqual(getTabTitlesForWidget(base.find((w) => w.id === tabsId)!, beforeKids), ['Live', 'Controls', 'Data']);

  const added = addTabPageToWidget(base, tabsId, 'Diag');
  assert.equal(getDirectChildren(added.widgets, tabsId).length, 4);
  const updatedTabs = added.widgets.find((w) => w.id === tabsId)!;
  assert.equal(updatedTabs.activeChildIdx, 3);
  assert.equal(updatedTabs.value, 'Live | Controls | Data | Diag');

  // Rename a page label and sync titles
  const renamedPage = added.widgets.map((w) => (w.id === added.newPageId ? { ...w, label: 'Health' } : w));
  const synced = syncTabWidgetTitles(renamedPage, tabsId);
  assert.equal(synced.find((w) => w.id === tabsId)!.value, 'Live | Controls | Data | Health');

  // Cycle guard refuses moving root into its own descendant
  const cycleAttempt = reparentWidgetSafe(synced, 'mp_root', tabsId);
  assert.equal(cycleAttempt.find((w) => w.id === 'mp_root')!.parentId, undefined);

  // Valid reparent moves a leaf widget into the new page
  const moved = reparentWidgetSafe(synced, 'mp_log', added.newPageId);
  assert.equal(moved.find((w) => w.id === 'mp_log')!.parentId, added.newPageId);
});

test('Base font (size/bold/italic) propagates to effective font, /dev/fb1 CRC32, and C++17 struct', () => {
  const config = {
    ...DEFAULT_ESP32_CONFIG,
    profile: 'st7789_240' as const,
  };
  const plain: QtCanvasWidget[] = [
    { id: 'lbl', qtClass: 'QLabel', label: 'Hello', x: 10, y: 10, w: 120, h: 24, action: '', value: 'Hello', color: 'sky' },
  ];
  const styled: QtCanvasWidget[] = [
    { ...plain[0], fontSize: 16, fontBold: true, fontItalic: true },
  ];

  const eff = getEffectiveBaseFont(styled[0], false);
  assert.equal(eff.fontSize, 16);
  assert.equal(eff.fontBold, true);
  assert.equal(eff.fontItalic, true);

  const f1 = buildFb1FrameData(config, plain, '42', 1);
  const f2 = buildFb1FrameData(config, styled, '42', 1);
  assert.notEqual(f1.checksumHex, f2.checksumHex);

  const code = generateWysiwygCode(styled, 'Font Demo', 'st7789_240');
  assert.ok(code.cpp.includes('uint8_t font_size;'));
  assert.ok(code.cpp.includes('uint8_t font_flags;'));
  // 16px, bold|italic = 3, active_child = 0
  assert.ok(code.cpp.includes('16, 3, 0 },'));
});
