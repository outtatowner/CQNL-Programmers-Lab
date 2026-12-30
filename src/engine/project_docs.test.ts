import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ESP32_CONFIG, applyChipDefaultPins } from './esp32s3';
import { buildFlashPackageFiles } from './esp32_ide';
import { createHardwareQtWidget } from './cqnl_native';
import {
  generateDeploymentGuide,
  generateHardwareAssemblyGuide,
  generateProjectBom,
} from './project_docs';
import { UI_HWA_PRESETS } from './ui_hwa';

test('generateProjectBom includes MCU, display, grouped sensors, passives and 5V mixed-voltage notice', () => {
  const cfg = { ...DEFAULT_ESP32_CONFIG, profile: 'st7789_240' as const };
  const hcsr04 = createHardwareQtWidget('ultrasonic_hcsr04', [], cfg.profile);
  const ntc = createHardwareQtWidget('thermistor_ntc', [hcsr04], cfg.profile);
  const lcd = createHardwareQtWidget('lcd1602_i2c', [hcsr04, ntc], cfg.profile);
  const wifi = createHardwareQtWidget('wifi_client', [hcsr04, ntc, lcd], cfg.profile);

  const bom = generateProjectBom(cfg, [hcsr04, ntc, lcd, wifi], 'Greenhouse');
  assert.ok(bom.items.length >= 6);
  assert.ok(bom.totalPartsCount >= 6);
  assert.ok(bom.estimatedTotalUsd > 10);
  assert.match(bom.markdown, /# Bill of Materials \(BOM\) — Greenhouse/);
  assert.match(bom.markdown, /Mixed Voltage Notice/);
  assert.match(bom.markdown, /4\.7kΩ|pull-up/i);
  assert.match(bom.markdown, /10kΩ|divider/i);
  assert.match(bom.markdown, /esp32-s3|ESP32-S3/);
});

test('generateHardwareAssemblyGuide reports reserved pins, round displays, and radio compatibility warnings', () => {
  const p4Cfg = applyChipDefaultPins(
    { ...DEFAULT_ESP32_CONFIG, profile: 'gc9a01_240' },
    'esp32_p4'
  );
  const wifi = createHardwareQtWidget('wifi_client', [], p4Cfg.profile);
  const hcsr04 = createHardwareQtWidget('ultrasonic_hcsr04', [wifi], p4Cfg.profile);

  const md = generateHardwareAssemblyGuide(p4Cfg, [wifi, hcsr04], 'RoundDial');
  assert.match(md, /Hardware Assembly Guide — RoundDial/);
  assert.match(md, /Reserved Pins/);
  assert.match(md, /GC9A01|240/);
  assert.match(md, /Radio Compatibility Warnings/);
  assert.match(md, /Pre-Power Continuity Checklist/);
});

test('generateDeploymentGuide handles Wi-Fi and non-Wi-Fi chips with PlatformIO commands', () => {
  const s3Cfg = { ...DEFAULT_ESP32_CONFIG };
  const summary = {
    appName: 'BenchApp',
    mode: 'lisp' as const,
    asmOps: 12,
    checksumHex: '0x1234ABCD',
    outputPreview: '42',
  };
  const s3Guide = generateDeploymentGuide(s3Cfg, [], summary);
  assert.match(s3Guide, /pio run -e esp32_s3_cqnl -t upload/);
  assert.match(s3Guide, /192\.168\.4\.1/);

  const h2Cfg = applyChipDefaultPins({ ...DEFAULT_ESP32_CONFIG }, 'esp32_h2');
  const h2Guide = generateDeploymentGuide(h2Cfg, [], summary);
  assert.match(h2Guide, /does not include an onboard Wi-Fi radio/);
  assert.match(h2Guide, /pio run -e esp32_h2_cqnl/);
});

test('buildFlashPackageFiles preserves 18-file default and appends docs when supplied', () => {
  const uiSpec = UI_HWA_PRESETS[0];
  const baseFiles = buildFlashPackageFiles(DEFAULT_ESP32_CONFIG, '(+ 1 2)', 'HALT', uiSpec);
  assert.equal(baseFiles.length, 18);

  const bom = generateProjectBom(DEFAULT_ESP32_CONFIG, [], uiSpec.name);
  const asmGuide = generateHardwareAssemblyGuide(DEFAULT_ESP32_CONFIG, [], uiSpec.name);
  const depGuide = generateDeploymentGuide(DEFAULT_ESP32_CONFIG, [], {
    appName: uiSpec.name,
    mode: 'lisp',
    asmOps: 1,
    checksumHex: '0x00000001',
    outputPreview: '3',
  });

  const withDocs = buildFlashPackageFiles(
    DEFAULT_ESP32_CONFIG,
    '(+ 1 2)',
    'HALT',
    uiSpec,
    undefined,
    undefined,
    {
      bomMd: bom.markdown,
      assemblyGuideMd: asmGuide,
      deploymentGuideMd: depGuide,
    }
  );
  assert.equal(withDocs.length, 21);
  assert.ok(withDocs.some((f) => f.path === 'docs/BOM.md'));
  assert.ok(withDocs.some((f) => f.path === 'docs/HARDWARE_ASSEMBLY.md'));
  assert.ok(withDocs.some((f) => f.path === 'docs/DEPLOYMENT_GUIDE.md'));
  const readme = withDocs.find((f) => f.path === 'README.md')?.content ?? '';
  assert.match(readme, /docs\/BOM\.md/);
  assert.match(readme, /docs\/HARDWARE_ASSEMBLY\.md/);
  assert.match(readme, /docs\/DEPLOYMENT_GUIDE\.md/);
});
