import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { buildOscilloscopeTrace, SCOPE_CHANNELS } from './oscilloscope_5d';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import { createVoxelWorld } from './voxel_world';
import { createSeededHwaStore } from './hwa_cons';

describe('oscilloscope_5d', () => {
  it('generates all 6 coupled channels and synchronized narrative events', () => {
    const config = DEFAULT_ESP32_CONFIG;
    const world = createVoxelWorld('sanctuary');
    const hwaStore = createSeededHwaStore(8);
    const trace = buildOscilloscopeTrace({
      sourceLabel: 'Test App',
      config,
      world,
      widgets: [
        {
          id: 'lcd_1',
          qtClass: 'QLCDNumber',
          label: 'Value',
          x: 8,
          y: 8,
          w: 120,
          h: 40,
          value: '42',
          action: '',
          color: 'sky',
        },
      ],
      handlers: [
        {
          id: 'h1',
          label: 'Tick',
          widgetId: 'lcd_1',
          event: 'onClick',
          fromState: 'idle',
          targetState: 'run',
          guardExpr: '1',
          blocks: [{ id: 'b1', kind: 'raw_lisp', rawExpr: '(emit 42)' }],
        },
      ],
      lispCode: '(emit 42)',
      asmLines: ['LOADI R0, 42', 'EMIT R0', 'HALT'],
      hwaStore,
      sampleCount: 48,
    });

    assert.equal(trace.sampleCount, 48);
    assert.equal(trace.events.length, 48);
    assert.equal(trace.fixedPointClosed, true);

    for (const ch of SCOPE_CHANNELS) {
      const series = trace.channels[ch.id];
      assert.equal(series.length, 48, `channel ${ch.id} length`);
      assert.ok(
        series.every((v) => v >= -1 && v <= 1),
        `channel ${ch.id} clamped to [-1,1]`
      );
    }

    const last = trace.events[trace.events.length - 1];
    assert.equal(last.triggerKind, 'origin');
    assert.equal(last.stages.length, 6);
    assert.match(last.title, /\(\)/);
  });

  it('flags non-closed fixed-point when ASM includes an error comment', () => {
    const trace = buildOscilloscopeTrace({
      sourceLabel: 'Broken ()',
      asmLines: ['; ERR: bad token', 'HALT'],
      sampleCount: 24,
    });
    assert.equal(trace.fixedPointClosed, false);
    assert.equal(trace.sampleCount, 24);
    assert.equal(trace.events[0].epochT, 0);
  });
});
