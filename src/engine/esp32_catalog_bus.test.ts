import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CQNL_NATIVE_BINDINGS,
  computePlatformioDepsAndFlags,
  generateCqnlNativeHeader,
  getNativeBindingForPart,
} from './cqnl_native';
import { validatePeripheralBusConflicts } from './esp32_bus_validator';
import { buildFlashPackageFiles } from './esp32_ide';
import { DEFAULT_ESP32_CONFIG, getEsp32Chip, getEsp32Profile } from './esp32s3';
import { getCatalogItem, type QtCanvasWidget } from './qt_wysiwyg';
import { getVirtualProfileForPart } from './sensor_handlers';

const REQUIRED_EXTENDED_PARTS = [
  'dht11', 'dht22', 'bme280', 'bmp280', 'sht31', 'sht40', 'ds18b20',
  'sgp30', 'ens160', 'ccs811', 'mq2_gas', 'mq135_gas', 'soil_moisture_cap', 'water_level_sensor',
  'mpu6050', 'icm20948', 'bno055', 'vl53l0x', 'vl53l1x', 'pir_hcsr501', 'ld2410_mmwave',
  'rotary_ec11', 'cap_touch_pad', 'hall_sensor', 'gps_neo6m',
  'bh1750', 'tcs34725', 'ina219', 'ina226', 'ads1115', 'hx711',
  'st7735_160', 'st7789_320', 'st7796_480', 'ili9488_480',
  'ssd1306_32', 'sh1106_128', 'ssd1351_128',
  'epd_213', 'epd_290', 'epd_420',
  'ws2812b_strip', 'max7219_matrix', 'tm1637_seg',
  'touch_xpt2046', 'touch_ft6336', 'touch_cst816s', 'touch_gt911',
];

function mkWidget(id: string, partId: string, pins?: number[]): QtCanvasWidget {
  const b = getNativeBindingForPart(partId)!;
  return {
    id,
    qtClass: b.qtClass,
    label: b.defaultLabel,
    x: 0,
    y: 0,
    w: 80,
    h: 40,
    action: '',
    value: b.defaultValue,
    color: b.defaultColor,
    partId,
    pins: pins ?? [...b.defaultPins],
  };
}

test('all requested ESP32 ecosystem parts exist with valid Qt<T>, virtual profile, and safe defaults', () => {
  for (const partId of REQUIRED_EXTENDED_PARTS) {
    const b = getNativeBindingForPart(partId);
    assert.ok(b, `Missing binding for ${partId}`);
    assert.equal(getCatalogItem(b.qtClass).qtClass, b.qtClass, `Missing Qt<T> catalog entry for ${b.qtClass}`);
    assert.ok(getVirtualProfileForPart(partId), `Missing virtual sensor profile for ${partId}`);
  }
  assert.ok(CQNL_NATIVE_BINDINGS.length >= 81);
});

test('generated cqnl_native.h includes extended C++17 drivers with zero Q_OBJECT / slots:', () => {
  const widgets = [mkWidget('bme1', 'bme280'), mkWidget('epd1', 'epd_213'), mkWidget('t1', 'touch_gt911')];
  const header = generateCqnlNativeHeader('EcoNode', widgets, DEFAULT_ESP32_CONFIG);
  assert.ok(header.includes('struct Bme280Driver'));
  assert.ok(header.includes('struct EpaperGxEpd2Driver'));
  assert.ok(header.includes('struct NeoPixelDriver'));
  assert.ok(header.includes('struct TouchControllerDriver'));
  assert.ok(!header.includes('Q_OBJECT\n'));
  assert.ok(!/\bslots\s*:/.test(header));
});

test('computePlatformioDepsAndFlags and buildFlashPackageFiles auto-populate lib_deps and build_flags', () => {
  const widgets = [mkWidget('bme1', 'bme280'), mkWidget('neo1', 'ws2812b_strip')];
  const cfg = { ...DEFAULT_ESP32_CONFIG, profile: 'epd_213' as const };
  const auto = computePlatformioDepsAndFlags(widgets, cfg);
  assert.ok(auto.libDeps.some((d) => d.includes('BME280')));
  assert.ok(auto.libDeps.some((d) => d.includes('NeoPixel')));
  assert.ok(auto.libDeps.some((d) => d.includes('GxEPD2')));
  assert.ok(auto.buildFlags.includes('-DCQNL_HAS_BME280=1'));

  const files = buildFlashPackageFiles(
    cfg,
    '(emit 1)',
    'HALT',
    { id: 'eco_node', name: 'EcoNode', summary: 'Test', wrapWithQt: true, includeFb0: true, columns: 1, widgets: [] },
    undefined,
    undefined,
    { activeWidgets: widgets }
  );
  const pioFile = files.find((f) => f.path === 'platformio.ini');
  assert.ok(pioFile?.content.includes('lib_deps ='));
  assert.ok(pioFile?.content.includes('Adafruit BME280 Library'));
  assert.ok(pioFile?.content.includes('-DCQNL_DISP_EPD_213=1'));
  assert.equal(getEsp32Profile('epd_213').width, 250);
});

test('bus validator allows shared I2C with distinct addresses but flags duplicate I2C addresses', () => {
  // Different addresses on shared SDA=41, SCL=42 -> NO address conflict error
  const okIssues = validatePeripheralBusConflicts(DEFAULT_ESP32_CONFIG, [
    mkWidget('bme1', 'bme280', [41, 42]), // 0x76
    mkWidget('lux1', 'bh1750', [41, 42]), // 0x23
  ]);
  assert.equal(okIssues.filter((i) => i.category === 'i2c_addr_conflict').length, 0);

  // Two sensors at 0x76 on same bus -> error with jumper hint
  const badIssues = validatePeripheralBusConflicts(DEFAULT_ESP32_CONFIG, [
    mkWidget('bme1', 'bme280', [41, 42]), // 0x76
    mkWidget('bmp1', 'bmp280', [41, 42]), // 0x76
  ]);
  const collision = badIssues.find((i) => i.category === 'i2c_addr_conflict');
  assert.ok(collision, 'Expected I2C address collision error');
  assert.equal(collision.severity, 'error');
  assert.ok(collision.message.includes('0x76'));
  assert.ok(collision.message.includes('0x77'));
});

test('bus validator allows shared SPI lines with distinct CS but flags duplicate CS pins', () => {
  const okIssues = validatePeripheralBusConflicts(DEFAULT_ESP32_CONFIG, [
    mkWidget('tft1', 'st7789_320', [11, 12, 10, 9, 8]),
    mkWidget('mat1', 'max7219_matrix', [11, 12, 14]),
  ]);
  assert.equal(okIssues.filter((i) => i.category === 'spi_cs_conflict').length, 0);

  const badIssues = validatePeripheralBusConflicts(DEFAULT_ESP32_CONFIG, [
    mkWidget('tft1', 'st7789_320', [11, 12, 10, 9, 8]),
    mkWidget('mat1', 'max7219_matrix', [11, 12, 10]),
  ]);
  const csErr = badIssues.find((i) => i.category === 'spi_cs_conflict');
  assert.ok(csErr, 'Expected SPI CS conflict error');
  assert.equal(csErr.severity, 'error');
});

test('bus validator catches ADC2+Wi-Fi warnings, strapping pins, and classic ESP32 input-only outputs', () => {
  const classicCfg = {
    ...DEFAULT_ESP32_CONFIG,
    chip: 'esp32' as const,
    psramOctal: false,
    pins: { ...getEsp32Chip('esp32').defaultPins },
  };

  // Classic ESP32: GPIO4 is ADC2 (Wi-Fi warning), GPIO34 is input-only (error on output driver), GPIO12 is strapping
  const issues = validatePeripheralBusConflicts(
    classicCfg,
    [
      mkWidget('gas1', 'mq2_gas', [4]),
      mkWidget('neo1', 'ws2812b_strip', [34]),
      mkWidget('dht1', 'dht11', [12]),
    ],
    { wifiEnabled: true }
  );
  assert.ok(issues.some((i) => i.category === 'adc2_wifi' && i.severity === 'warning'));
  assert.ok(issues.some((i) => i.category === 'input_only' && i.severity === 'error'));
  assert.ok(issues.some((i) => i.category === 'strapping' && i.severity === 'warning'));
});
