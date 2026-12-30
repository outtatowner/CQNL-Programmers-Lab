import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkNetworkRadioCompat,
  createHardwareQtWidget,
  generateCqnlNativeHeader,
} from './cqnl_native';
import {
  DEFAULT_ESP32_CONFIG,
  ESP32_CHIP_VARIANTS,
  applyChipDefaultPins,
  applyMaxCapabilityConfig,
  computeTargetMaxCapability,
  estimateEsp32Budget,
  generateEsp32Bundle,
  getEsp32Chip,
  getEsp32Profile,
  runEsp32SerialCommand,
  validateEsp32Pins,
  type Esp32BoardConfig,
  type Esp32ChipVariantId,
} from './esp32s3';
import {
  clampWidgetToCircle,
  defaultWysiwygWidgets,
  generateWysiwygCode,
  isPointInsideCircle,
} from './qt_wysiwyg';
import { simulateVirtualSensorStep } from './sensor_handlers';

const ALL_CHIPS: Esp32ChipVariantId[] = [
  'esp32',
  'esp32_s2',
  'esp32_s3',
  'esp32_c2',
  'esp32_c3',
  'esp32_c5',
  'esp32_c6',
  'esp32_c61',
  'esp32_h2',
  'esp32_p4',
  'esp32_auto',
];

test('all 11 ESP32* chip variants validate their own default pins with zero errors', () => {
  assert.equal(ESP32_CHIP_VARIANTS.length, 11);
  for (const chipId of ALL_CHIPS) {
    const chip = getEsp32Chip(chipId);
    const cfg = applyChipDefaultPins(DEFAULT_ESP32_CONFIG, chipId);
    assert.equal(cfg.chip, chipId);
    const issues = validateEsp32Pins(cfg);
    const errors = issues.filter((i) => i.severity === 'error');
    assert.deepEqual(
      errors,
      [],
      `Chip ${chip.label} default pins produced errors: ${errors.map((e) => e.message).join('; ')}`
    );
  }
});

test('ESP32* max capability profile (. target (. max ())) scales cleanly across C2, C5, C61, P4, and auto', () => {
  const c2 = computeTargetMaxCapability(applyChipDefaultPins(DEFAULT_ESP32_CONFIG, 'esp32_c2'));
  const c5 = computeTargetMaxCapability(applyChipDefaultPins(DEFAULT_ESP32_CONFIG, 'esp32_c5'));
  const c61 = computeTargetMaxCapability(applyChipDefaultPins(DEFAULT_ESP32_CONFIG, 'esp32_c61'));
  const p4 = computeTargetMaxCapability(applyChipDefaultPins(DEFAULT_ESP32_CONFIG, 'esp32_p4'));
  const auto = computeTargetMaxCapability(applyChipDefaultPins(DEFAULT_ESP32_CONFIG, 'esp32_auto'));

  assert.equal(c2.barrierIsa, 'riscv_fence');
  assert.equal(c2.maxSpiMhz, 40);
  assert.equal(c2.psramOctal, false);
  assert.ok(c5.radioSummary.includes('2.4/5G'));
  assert.equal(c61.psramMaxMb, 8);
  assert.equal(p4.vectorLanes, 8);
  assert.ok(p4.estQ16Mops > c2.estQ16Mops * 5);
  assert.ok(p4.consCap > c2.consCap);
  assert.equal(auto.barrierIsa, 'auto');
  assert.equal(auto.idfTargetMacro, 'CONFIG_IDF_TARGET_AUTO');

  const applied = applyMaxCapabilityConfig({
    ...applyChipDefaultPins(DEFAULT_ESP32_CONFIG, 'esp32_s3'),
    spiMhz: 20,
    serialBaud: 115200,
    psramOctal: false,
  });
  assert.equal(applied.spiMhz, 80);
  assert.equal(applied.serialBaud, 921600);
  assert.equal(applied.psramOctal, true);

  const bundle = generateEsp32Bundle(applied);
  assert.ok(bundle.mainCpp.includes('CONFIG_IDF_TARGET_ESP32S3'));
  assert.ok(bundle.mainCpp.includes('CQNL_BARRIER_ISA'));
  assert.ok(bundle.mainCpp.includes('CQNL_MAX_CAP_CONS'));
});

test('validateEsp32Pins enforces variant-specific max GPIO and reserved flash/USB pins', () => {
  // ESP32-C3 max GPIO is 21
  const c3Base = applyChipDefaultPins(DEFAULT_ESP32_CONFIG, 'esp32_c3');
  const c3Cfg: Esp32BoardConfig = {
    ...c3Base,
    pins: { ...c3Base.pins, sclk: 30 },
  };
  const c3Issues = validateEsp32Pins(c3Cfg);
  assert.ok(
    c3Issues.some((i) => i.severity === 'error' && i.gpio === 30),
    'Expected ESP32-C3 to flag GPIO 30 out of range'
  );

  // Classic ESP32 reserves SPI flash pins 6-11
  const classicBase = applyChipDefaultPins(DEFAULT_ESP32_CONFIG, 'esp32');
  const classicCfg: Esp32BoardConfig = {
    ...classicBase,
    pins: { ...classicBase.pins, dc: 8 },
  };
  const classicIssues = validateEsp32Pins(classicCfg);
  assert.ok(
    classicIssues.some((i) => i.severity === 'error' && i.gpio === 8),
    'Expected classic ESP32 to flag flash GPIO 8'
  );
});

test('generateEsp32Bundle emits chip-specific PlatformIO board and round display macros', () => {
  const cfg: Esp32BoardConfig = {
    ...applyChipDefaultPins(DEFAULT_ESP32_CONFIG, 'esp32_c6'),
    profile: 'gc9a01_240',
  };
  const bundle = generateEsp32Bundle(cfg);

  assert.ok(bundle.platformioIni.includes(getEsp32Chip('esp32_c6').platformioBoard));
  assert.ok(bundle.mainCpp.includes('CQNL_CHIP_VARIANT'));
  assert.ok(bundle.mainCpp.includes('esp32_c6'));
  assert.ok(bundle.mainCpp.includes('CQNL_DISP_ROUND      1'));
  assert.ok(bundle.wiringTable.includes('ESP32-C6'));

  const status = runEsp32SerialCommand('status', 1, cfg);
  assert.ok(status.lines.some((l) => l.includes('ESP32-C6')));
  assert.ok(status.lines.some((l) => l.includes('802.15.4')));
});

test('SH8601 466x466 round display Strip DMA saves massive SRAM versus full RGB565 frame', () => {
  const shMeta = getEsp32Profile('sh8601_466');
  assert.equal(shMeta.shape, 'round');
  assert.equal(shMeta.width, 466);
  assert.equal(shMeta.height, 466);

  const cfg: Esp32BoardConfig = { ...DEFAULT_ESP32_CONFIG, profile: 'sh8601_466', stripDma: true };
  const budget = estimateEsp32Budget(cfg);
  const fullFrameBytes = 466 * 466 * 2;
  assert.equal(budget.fullFrameBytes, fullFrameBytes);
  assert.equal(budget.usesStripDma, true);
  assert.ok(
    budget.displayBufferBytes < budget.fullFrameBytes / 20,
    'Expected 16-row Strip DMA to be >20x smaller than full 466x466 RGB565 frame'
  );
  assert.ok(budget.sramPercent < 20, `Expected low SRAM%, got ${budget.sramPercent}%`);
});

test('round display clamping and HTML export honor circular bounds', () => {
  const diameter = 240;
  const corner = {
    id: 'btn_corner',
    qtClass: 'QPushButton' as const,
    label: 'Corner',
    x: 0,
    y: 0,
    w: 60,
    h: 28,
    action: '(+ 1 1)',
    value: '',
    color: 'sky' as const,
  };
  const clamped = clampWidgetToCircle(corner, diameter);
  assert.ok(
    isPointInsideCircle(clamped.x + clamped.w / 2, clamped.y + clamped.h / 2, diameter, 2),
    'Clamped widget center must be inside circular bezel'
  );

  const roundCalc = defaultWysiwygWidgets('gc9a01_240', 'calculator');
  assert.ok(roundCalc.length >= 4);
  const code = generateWysiwygCode(roundCalc, 'Dial Calc', 'gc9a01_240');
  assert.ok(code.cpp.includes('CQNL_UI_ROUND = 1'));
  assert.ok(code.html.includes('border-radius:50%'));
});

test('checkNetworkRadioCompat flags missing Wi-Fi/BLE/Thread radios per chip variant', () => {
  const h2 = applyChipDefaultPins(DEFAULT_ESP32_CONFIG, 'esp32_h2');
  const s2 = applyChipDefaultPins(DEFAULT_ESP32_CONFIG, 'esp32_s2');
  const p4 = applyChipDefaultPins(DEFAULT_ESP32_CONFIG, 'esp32_p4');
  const c6 = applyChipDefaultPins(DEFAULT_ESP32_CONFIG, 'esp32_c6');

  assert.equal(checkNetworkRadioCompat('QWiFiClient', h2).ok, false, 'H2 has no Wi-Fi');
  assert.ok(checkNetworkRadioCompat('QWiFiClient', h2).warning);
  assert.equal(checkNetworkRadioCompat('QHttpRequest', h2).ok, false, 'H2 has no Wi-Fi');
  assert.equal(checkNetworkRadioCompat('QBleGatt', s2).ok, false, 'S2 has no BLE');
  assert.equal(checkNetworkRadioCompat('QWiFiClient', p4).ok, false, 'P4 has no Wi-Fi');
  assert.equal(checkNetworkRadioCompat('QBleGatt', p4).ok, false, 'P4 has no BLE');
  assert.equal(checkNetworkRadioCompat('QMeshPeer', s2).ok, false, 'S2 has no Thread/Mesh');

  assert.equal(checkNetworkRadioCompat('QWiFiClient', c6).ok, true);
  assert.equal(checkNetworkRadioCompat('QWiFiClient', c6).warning, null);
  assert.equal(checkNetworkRadioCompat('QBleGatt', c6).ok, true);
  assert.equal(checkNetworkRadioCompat('QMeshPeer', c6).ok, true);
});

test('all 6 networking Qt<T> objects emit zero-moc C++ drivers and run virtual connect/send/poll on VM', () => {
  const netParts = [
    'wifi_client',
    'http_client',
    'ws_client',
    'mqtt_client',
    'ble_gatt',
    'mesh_peer',
  ];
  const widgets = netParts.map((pid) => createHardwareQtWidget(pid, [], 'gc9a01_240'));

  const hdr = generateCqnlNativeHeader('Net Round', widgets, {
    ...DEFAULT_ESP32_CONFIG,
    profile: 'gc9a01_240',
  });
  for (const drv of [
    'WifiClientDriver',
    'HttpRequestDriver',
    'WebSocketDriver',
    'MqttClientDriver',
    'BleGattDriver',
    'MeshPeerDriver',
  ]) {
    assert.ok(hdr.includes(drv), `Missing C++ driver ${drv}`);
  }
  assert.ok(!/\bslots\s*:/.test(hdr));

  for (const w of widgets) {
    const step = simulateVirtualSensorStep(w, 'connect', 0, widgets);
    assert.ok(step, `No virtual connect step for ${w.partId}`);
    assert.deepEqual(step.compiled.errors, [], `VM error for ${w.partId} connect`);
    assert.ok(step.nextValue.length > 0);
  }
});
