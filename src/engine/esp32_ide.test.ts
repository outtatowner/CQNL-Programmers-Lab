import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import {
  buildCalcTraceFrames,
  buildFb0FrameData,
  buildFb0PacketHex,
  buildFlashPackageFiles,
  buildHttpFb0ServerHeader,
  buildLiveLogicSummary,
  buildStoreZip,
  crc32,
} from './esp32_ide';
import { CALC_TEXTBOOK_CHAPTERS } from './calc_textbook';
import { clonePreset, generateUiHwaBundle } from './ui_hwa';
import { compileLispToAsm } from './lisp';
import { assemble, createInitialVMState, runVM } from './vm';

test('buildCalcTraceFrames produces SPI frames for ST7789 and USB CDC frames for Headless', () => {
  const spiTrace = buildCalcTraceFrames(DEFAULT_ESP32_CONFIG, '*', 6, 7);
  assert.equal(spiTrace.ok, true);
  assert.equal(spiTrace.resultDisplay, '42');
  assert.ok(spiTrace.frames.some((f) => f.bus === 'SPI2'));
  assert.ok(spiTrace.frames.some((f) => f.activeWire === 'mosi'));
  assert.ok(spiTrace.frames.some((f) => f.activeWire === 'dc'));

  const headlessTrace = buildCalcTraceFrames(
    { ...DEFAULT_ESP32_CONFIG, profile: 'headless' },
    '+',
    12,
    30
  );
  assert.equal(headlessTrace.ok, true);
  assert.equal(headlessTrace.resultDisplay, '42');
  assert.ok(headlessTrace.frames.some((f) => f.bus === 'USB CDC'));
  assert.equal(headlessTrace.frames.some((f) => f.bus === 'SPI2'), false);
});

test('buildFlashPackageFiles live-wires student Lisp/ASM edits into main.cpp, platformio.ini, and CMakeLists', () => {
  const spec = clonePreset('calculator');
  const customLisp = `; Student custom calculator
(define ui_name 'Lab_Calc_V2)
(define ui_widgets (list '(disp display "Out") '(b1 button "1")))
(emit (+ 100 23))`;
  const compiled = compileLispToAsm(customLisp);
  assert.equal(compiled.errors.length, 0);
  const program = assemble(compiled.asm, compiled.lineMap);
  const vm = runVM(createInitialVMState(), program, 2000);
  const summary = buildLiveLogicSummary({
    mode: 'lisp',
    lispSource: customLisp,
    asmSource: compiled.asm,
    output: vm.output,
    cycles: vm.cycles,
    heapCells: vm.heap.length,
    errors: [],
    fallbackName: spec.name,
  });

  assert.equal(summary.appName, 'Lab Calc V2');
  assert.equal(summary.widgetCount, 2);
  assert.equal(summary.primaryValue, '123');

  const customQtHeader = '#pragma once\n// Custom Qt<T> layout\n';
  const files = buildFlashPackageFiles(
    DEFAULT_ESP32_CONFIG,
    customLisp,
    compiled.asm,
    spec,
    summary,
    customQtHeader
  );
  assert.equal(files.length, 18);
  const traceManifest = files.find((f) => f.path === 'docs/trace_5d_manifest.json')!.content;
  assert.ok(traceManifest.includes('"schema": "cqnl-trace-5d-v1"'));
  const mainCpp = files.find((f) => f.path === 'src/main.cpp')!.content;
  const nativeHeader = files.find((f) => f.path === 'src/cqnl_native.h')!.content;
  const nativeLisp = files.find((f) => f.path === 'logic/cqnl_native.lisp')!.content;
  const httpHeader = files.find((f) => f.path === 'src/http_fb0_server.h')!.content;
  const datastoreHeader = files.find((f) => f.path === 'src/datastore_6nf.h')!.content;
  const datasetJson = files.find((f) => f.path === 'data/dataset.6nf.json')!.content;
  const freenoveHeader = files.find((f) => f.path === 'src/freenove_kit.h')!.content;
  const handlersHeader = files.find((f) => f.path === 'src/qt_handlers.h')!.content;
  const moclessHeader = files.find((f) => f.path === 'src/qt_mocless_all.h')!.content;
  const qtHeader = files.find((f) => f.path === 'src/qt_ui_layout.h')!.content;
  const ini = files.find((f) => f.path === 'platformio.ini')!.content;
  const cmake = files.find((f) => f.path === 'CMakeLists.txt')!.content;
  assert.ok(mainCpp.includes('Lab Calc V2'));
  assert.ok(mainCpp.includes('CQNL_APP_VM_OUTPUT   "123"'));
  assert.ok(mainCpp.includes(summary.checksumHex));
  assert.ok(mainCpp.includes('CQNL_APP_ASM[]'));
  assert.ok(mainCpp.includes('#include "cqnl_native.h"'));
  assert.ok(mainCpp.includes('cqnl_native_init();'));
  assert.ok(nativeHeader.includes('namespace cqnl::native'));
  assert.ok(nativeLisp.includes('cqnl_active_hw'));
  assert.ok(mainCpp.includes('#include "datastore_6nf.h"'));
  assert.ok(mainCpp.includes('#include "freenove_kit.h"'));
  assert.ok(mainCpp.includes('#include "http_fb0_server.h"'));
  assert.ok(mainCpp.includes('#include "qt_handlers.h"'));
  assert.ok(mainCpp.includes('#include "qt_mocless_all.h"'));
  assert.ok(mainCpp.includes('#include "qt_ui_layout.h"'));
  assert.ok(mainCpp.includes('cqnl_6nf_register_http()'));
  assert.ok(datastoreHeader.includes('CQNL_6NF_DATASET'));
  assert.ok(datasetJson.includes('"schema": "cqnl-6nf-v1"'));
  assert.ok(freenoveHeader.includes('FN_KIT_PART_TYPES'));
  assert.ok(handlersHeader.includes('CQNL_HANDLER_COUNT'));
  assert.ok(moclessHeader.includes('HEADER_ONLY_MOCLESS_C++17'));
  assert.ok(mainCpp.includes('cqnl_http_fb0_begin()'));
  assert.ok(httpHeader.includes('/fb0.bin'));
  assert.ok(httpHeader.includes('/fb1.bin'));
  assert.ok(httpHeader.includes('/fb0.json'));
  assert.ok(httpHeader.includes('/fb1.json'));
  assert.ok(httpHeader.includes('/rebind'));
  assert.equal(qtHeader, customQtHeader);
  assert.ok(ini.includes(`-DCQNL_APP_CHECKSUM=${summary.checksumHex}u`));
  assert.ok(cmake.includes('project(cqnl_esp32s3_lab_calc_v2)'));

  const directHeader = buildHttpFb0ServerHeader(DEFAULT_ESP32_CONFIG, summary, 'sta');
  assert.ok(directHeader.includes('/fb0.bin'));
  assert.ok(directHeader.includes('/fb1.bin'));
  assert.ok(directHeader.includes('WiFi.begin('));

  const zip = buildStoreZip(files);
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  // PK\x03\x04 local header magic
  assert.equal(dv.getUint32(0, true), 0x04034b50);
  // PK\x05\x06 EOCD magic at end - 22
  assert.equal(dv.getUint32(zip.length - 22, true), 0x06054b50);
  // Entry count matches 18 files (EOCD offsets 8 & 10)
  assert.equal(dv.getUint16(zip.length - 14, true), 18);
  assert.equal(dv.getUint16(zip.length - 12, true), 18);
  // Central directory size (EOCD offset 12) is positive
  assert.ok(dv.getUint32(zip.length - 10, true) > 0);

  // Check standard CRC32 vector for "123456789"
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('buildFb0FrameData produces profile-accurate /dev/fb0 buffers and responds to epoch & code edits', () => {
  const spec = clonePreset('calculator');
  const bundle = generateUiHwaBundle(spec);
  const summaryA = buildLiveLogicSummary({
    mode: 'lisp',
    lispSource: bundle.lisp,
    asmSource: bundle.asm,
    output: ['42'],
    cycles: 40,
    heapCells: 8,
    errors: [],
    fallbackName: spec.name,
  });
  const stFrame = buildFb0FrameData(DEFAULT_ESP32_CONFIG, summaryA, '42', 0);
  assert.equal(stFrame.width, 240);
  assert.equal(stFrame.height, 240);
  assert.equal(stFrame.bufferBytes, 240 * 16 * 2); // 16-row Strip DMA
  assert.equal(stFrame.patches64.length, 64);
  assert.equal(stFrame.wave64.length, 64);

  const stFrameNext = buildFb0FrameData(DEFAULT_ESP32_CONFIG, summaryA, '42', 2);
  assert.notEqual(stFrameNext.dmaRowStart, stFrame.dmaRowStart);
  assert.notEqual(stFrameNext.checksumHex, stFrame.checksumHex);

  const oledFrame = buildFb0FrameData(
    { ...DEFAULT_ESP32_CONFIG, profile: 'ssd1306_128' },
    summaryA,
    '42',
    0
  );
  assert.equal(oledFrame.bpp, 1);
  assert.equal(oledFrame.bufferBytes, 1024);

  const hexRows = buildFb0PacketHex(stFrame);
  assert.equal(hexRows.length, 4);
  for (const row of hexRows) {
    assert.ok(row.length > 12);
    assert.match(row, /^00[0-9A-F]{2}: /);
  }

  const headlessFrame = buildFb0FrameData(
    { ...DEFAULT_ESP32_CONFIG, profile: 'headless' },
    summaryA,
    '42',
    0
  );
  assert.equal(headlessFrame.bufferBytes, 0);
});

test('all 8 CALC_TEXTBOOK_CHAPTERS code examples compile and execute accurately on VM', () => {
  assert.equal(CALC_TEXTBOOK_CHAPTERS.length, 8);
  for (const ch of CALC_TEXTBOOK_CHAPTERS) {
    let asm = ch.example.code;
    let lineMap: (number | undefined)[] | undefined;
    if (ch.example.mode === 'lisp') {
      const compiled = compileLispToAsm(ch.example.code);
      assert.equal(compiled.errors.length, 0, `${ch.id}: ${compiled.errors.map((e) => e.message).join('; ')}`);
      asm = compiled.asm;
      lineMap = compiled.lineMap;
    }
    const program = assemble(asm, lineMap);
    assert.equal(program.errors.length, 0, `${ch.id}: ${program.errors.map((e) => e.message).join('; ')}`);
    const vm = runVM(createInitialVMState(), program, 4000);
    assert.equal(vm.flags.halted, true);
    assert.equal(vm.error, null);
    assert.deepEqual(vm.output, ch.example.expectedOutput, `${ch.id} output mismatch`);
  }
});


