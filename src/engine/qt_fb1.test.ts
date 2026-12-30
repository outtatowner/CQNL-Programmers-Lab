import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import { buildFb1FrameData, validateFramebufferSurface } from './qt_fb1';

describe('qt_fb1 validateFramebufferSurface', () => {
  it('flags out-of-bounds and overlapping widgets cleanly', () => {
    const config = { ...DEFAULT_ESP32_CONFIG, profile: 'st7789_240' as const, stripDma: true };
    const widgets = [
      {
        id: 'w1',
        qtClass: 'QPushButton' as const,
        label: 'A',
        x: 10,
        y: 10,
        w: 100,
        h: 40,
        value: '',
        action: '(emit 1)',
        color: 'sky' as const,
      },
      {
        id: 'w2',
        qtClass: 'QPushButton' as const,
        label: 'B',
        x: 20,
        y: 20,
        w: 100,
        h: 40,
        value: '',
        action: '(emit 2)',
        color: 'emerald' as const,
      },
      {
        id: 'w3',
        qtClass: 'QLCDNumber' as const,
        label: 'Offscreen',
        x: 200,
        y: 210,
        w: 80,
        h: 40,
        value: '99',
        action: '',
        color: 'amber' as const,
      },
    ];
    const fb1 = buildFb1FrameData(config, widgets, '99', 1);
    const report = validateFramebufferSurface(config, widgets, fb1);

    assert.equal(report.overallOk, false);
    assert.ok(report.errorCount >= 1);
    assert.ok(report.warningCount >= 1);
    assert.ok(report.checks.some((c) => c.id === 'oob_w3'));
    assert.ok(report.checks.some((c) => c.id.startsWith('ov_')));
  });

  it('passes cleanly when widgets fit within ST7789 240x240', () => {
    const config = { ...DEFAULT_ESP32_CONFIG, profile: 'st7789_240' as const, stripDma: true };
    const widgets = [
      {
        id: 'lcd',
        qtClass: 'QLCDNumber' as const,
        label: 'Out',
        x: 12,
        y: 12,
        w: 216,
        h: 52,
        value: '42',
        action: '',
        color: 'sky' as const,
      },
    ];
    const fb1 = buildFb1FrameData(config, widgets, '42', 0);
    const report = validateFramebufferSurface(config, widgets, fb1);
    assert.equal(report.overallOk, true);
    assert.equal(report.errorCount, 0);
    assert.equal(report.warningCount, 0);
  });
});
