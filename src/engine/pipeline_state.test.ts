import test from 'node:test';
import assert from 'node:assert/strict';

import {
  mergeAtoms6nfAdditive,
  mergeEdgeComputeAdditive,
  mergeHandlersAdditive,
  mergeLispLoopAdditive,
  mergeMediaPipelineAdditive,
  mergeUmlModelAdditive,
  mergeUxPlanAdditive,
  mergeWidgetsAdditive,
  diffProjectStates,
  serializeProjectStateForPrompt,
} from './pipeline_state';
import { runRecursiveAppPipeline } from './recursive_pipeline';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import type { QtCanvasWidget } from './qt_wysiwyg';
import type { QtLispHandler } from './lisp_handlers';
import type { NormalizedAtom6nf } from './mc5d_block_modal';
import type { UmlModel } from './uml_to_scheme';
import type { UxLayoutPlan } from './qt_ux_expert';
import {
  formatAllStepsTuningBundleJson,
  formatAllStepsTuningMarkdown,
  formatSingleStepTuningJson,
} from './step_tuning_log';
import { buildAiUserPrompt } from '../../server/prompts';

test('mergeUmlModelAdditive preserves prior classes, invariants, states, relations, and stories', () => {
  const prev: UmlModel = {
    id: 'uml_1',
    preset: 'live',
    name: 'AirMonitor',
    description: 'Initial model',
    classes: [
      {
        id: 'cls_sensor',
        name: 'SensorNode',
        stereotype: 'boundary',
        core: 0,
        threadSlot: 0,
        x: 40,
        y: 60,
        attributes: [{ name: 'tempQ16', type: 'q16', visibility: '+', initialValue: '1507328' }],
        operations: [{ name: 'sample', params: '', returnType: 'q16', visibility: '+', schemeExpr: '(read-bme280)' }],
        invariants: ['tempQ16 >= -2621440'],
        states: [{ from: 'IDLE', to: 'SAMPLE', event: 'TICK', guard: '1', action: '(sample)' }],
      },
    ],
    relations: [],
    userStories: [
      {
        id: 'us_1',
        text: 'As operator I read BME280 temperature',
        actor: 'operator',
      },
    ],
  };

  const incoming: UmlModel = {
    id: 'uml_2',
    preset: 'live',
    name: 'AirMonitor Pro',
    description: 'Pass 2 model',
    classes: [
      {
        id: 'cls_sensor_renamed_id',
        name: 'SensorNode',
        stereotype: 'boundary',
        core: 0,
        threadSlot: 0,
        x: 200,
        y: 200,
        attributes: [{ name: 'humQ16', type: 'q16', visibility: '+', initialValue: '3276800' }],
        operations: [],
        invariants: ['humQ16 <= 6553600'],
        states: [{ from: 'SAMPLE', to: 'ALARM', event: 'OVER_TEMP', guard: '1', action: '(alert)' }],
      },
      {
        id: 'cls_relay',
        name: 'FanRelay',
        stereotype: 'specialist',
        core: 1,
        threadSlot: 1,
        x: 340,
        y: 80,
        attributes: [{ name: 'active', type: 'bool', visibility: '+', initialValue: '0' }],
        operations: [],
        invariants: ['active == 0 || active == 1'],
      },
    ],
    relations: [{ id: 'rel_1', fromId: 'cls_sensor_renamed_id', toId: 'cls_relay', kind: 'association', label: 'drives' }],
    userStories: [
      {
        id: 'us_2',
        text: 'As operator I trigger exhaust fan when over-temp',
        actor: 'operator',
      },
    ],
  };

  const merged = mergeUmlModelAdditive(prev, incoming);
  assert.equal(merged.classes.length, 2);
  const sensor = merged.classes.find((c) => c.name === 'SensorNode');
  assert.ok(sensor);
  // Canonical ID preserved from prev
  assert.equal(sensor.id, 'cls_sensor');
  // Both prior and incoming attributes, invariants, and states preserved
  assert.equal(sensor.attributes.length, 2);
  assert.equal(sensor.invariants.length, 2);
  assert.equal(sensor.states?.length, 2);
  // Relation remapped to canonical prev ID
  assert.equal(merged.relations.length, 1);
  assert.equal(merged.relations[0].fromId, 'cls_sensor');
  assert.equal(merged.relations[0].toId, 'cls_relay');
  // Both stories preserved
  assert.equal(merged.userStories?.length, 2);
});

test('mergeWidgetsAdditive preserves canonical IDs and never drops prior widgets', () => {
  const prev: QtCanvasWidget[] = [
    { id: 'w_temp_0', qtClass: 'QLCDNumber', label: 'Temp', value: '23.0', x: 8, y: 8, w: 120, h: 36, action: '', color: 'sky', partId: 'bme280' },
    { id: 'w_btn_fan', qtClass: 'QPushButton', label: 'Fan Toggle', value: 'OFF', x: 8, y: 52, w: 120, h: 36, action: '', color: 'sky' },
  ];
  const incoming: QtCanvasWidget[] = [
    // Same partId/label with a newly invented LLM ID — must keep canonical 'w_temp_0'
    { id: 'llm_new_99', qtClass: 'QLCDNumber', label: 'Temp', value: '24.5', x: 10, y: 10, w: 130, h: 38, action: '', color: 'sky', partId: 'bme280' },
    // Brand new widget added in pass 2
    { id: 'w_co2_new', qtClass: 'QProgressBar', label: 'eCO2', value: '42', x: 8, y: 96, w: 120, h: 24, action: '', color: 'sky' },
  ];

  const merged = mergeWidgetsAdditive(prev, incoming);
  assert.equal(merged.length, 3);
  assert.ok(merged.some((w) => w.id === 'w_temp_0' && w.value === '24.5' && w.w === 130));
  assert.ok(merged.some((w) => w.id === 'w_btn_fan' && w.label === 'Fan Toggle'));
  assert.ok(merged.some((w) => w.id === 'w_co2_new' && w.label === 'eCO2'));
});

test('mergeLispLoopAdditive preserves prior (define ...) helpers when later pass writes a new body', () => {
  const prev = `(define sensor-gain 65536)\n(define alarm-limit 2621440)\n(set-val 'temp 100)`;
  const incoming = `(define alarm-limit 3000000)\n(define fan-speed 128)\n(if (> (get-val 'temp) alarm-limit) (set-val 'fan fan-speed) 0)`;

  const merged = mergeLispLoopAdditive(prev, incoming);
  assert.ok(merged.includes('(define sensor-gain 65536)'), 'Prior non-redefined helper must be preserved');
  assert.ok(merged.includes('(define alarm-limit 3000000)'), 'Updated helper must be present');
  assert.ok(!merged.includes('(define alarm-limit 2621440)'), 'Redefined helper should not duplicate old value');
  assert.ok(merged.includes('(define fan-speed 128)'), 'New helper must be present');
});

test('mergeHandlersAdditive and mergeAtoms6nfAdditive preserve prior items while upserting matching keys', () => {
  const widgets: QtCanvasWidget[] = [
    { id: 'w_btn_1', qtClass: 'QPushButton', label: 'Start', value: '0', x: 0, y: 0, w: 80, h: 32, action: '', color: 'sky' },
    { id: 'w_btn_2', qtClass: 'QPushButton', label: 'Stop', value: '0', x: 90, y: 0, w: 80, h: 32, action: '', color: 'sky' },
  ];
  const prevH: QtLispHandler[] = [
    {
      id: 'h_start',
      label: 'Start handler',
      widgetId: 'w_btn_1',
      event: 'onClick',
      fromState: 'IDLE',
      targetState: 'RUNNING',
      guardExpr: '1',
      blocks: [{ id: 'b0', kind: 'raw_lisp', rawExpr: '(set-state RUNNING)' }],
    },
  ];
  const nextH: QtLispHandler[] = [
    {
      id: 'h_stop',
      label: 'Stop handler',
      widgetId: 'w_btn_2',
      event: 'onClick',
      fromState: 'RUNNING',
      targetState: 'IDLE',
      guardExpr: '1',
      blocks: [{ id: 'b0', kind: 'raw_lisp', rawExpr: '(set-state IDLE)' }],
    },
  ];

  const mergedH = mergeHandlersAdditive(prevH, nextH, widgets);
  assert.equal(mergedH.length, 2);
  assert.ok(mergedH.some((h) => h.widgetId === 'w_btn_1'));
  assert.ok(mergedH.some((h) => h.widgetId === 'w_btn_2'));

  const prevAtoms: NormalizedAtom6nf[] = [
    { entityType: 'sensor', entityId: 'bme280', attr: 'temp_q16', value: '1500000', valueType: 'q16' },
    { entityType: 'system', entityId: 'boot', attr: 'status', value: 'ready', valueType: 'text' },
  ];
  const nextAtoms: NormalizedAtom6nf[] = [
    { entityType: 'sensor', entityId: 'bme280', attr: 'temp_q16', value: '1600000', valueType: 'q16' },
    { entityType: 'actuator', entityId: 'fan', attr: 'pwm', value: '80', valueType: 'int' },
  ];

  const mergedAtoms = mergeAtoms6nfAdditive(prevAtoms, nextAtoms);
  assert.equal(mergedAtoms.length, 3);
  assert.equal(
    mergedAtoms.find((a) => a.entityId === 'bme280' && a.attr === 'temp_q16')?.value,
    '1600000'
  );
  assert.ok(mergedAtoms.some((a) => a.entityId === 'boot' && a.attr === 'status'));
  assert.ok(mergedAtoms.some((a) => a.entityId === 'fan' && a.attr === 'pwm'));
});

test('mergeUxPlanAdditive, mergeMediaPipelineAdditive, and mergeEdgeComputeAdditive preserve prior plans', () => {
  const ux1: UxLayoutPlan = {
    theme: 'instrument',
    density: 'balanced',
    useTabs: true,
    gridUnit: 8,
    safeMarginPx: 6,
    minTouchHeight: 36,
    baseFontSize: 12,
    recommendedTabs: ['Telemetry'],
    zones: [{ id: 'primary', label: 'Climate', purpose: 'BME280 readout', yRatio: 0.15, heightRatio: 0.45 }],
    elements: [{ qtClass: 'QLabel', label: 'Temp', role: 'readout', partId: '', accent: 'sky', priority: 1 }],
    rationale: 'Pass 1 layout',
    source: 'llm',
    model: 'test-model',
  };
  const ux2: UxLayoutPlan = {
    ...ux1,
    recommendedTabs: ['Controls'],
    zones: [{ id: 'controls', label: 'Controls', purpose: 'Relay controls', yRatio: 0.6, heightRatio: 0.35 }],
    elements: [{ qtClass: 'QPushButton', label: 'Boost', role: 'control', partId: '', accent: 'emerald', priority: 2 }],
    rationale: 'Pass 2 added controls',
  };

  const mergedUx = mergeUxPlanAdditive(ux1, ux2);
  assert.equal(mergedUx.zones.length, 2);
  assert.equal(mergedUx.elements.length, 2);
  assert.deepEqual(mergedUx.recommendedTabs, ['Telemetry', 'Controls']);

  const media1 = mergeMediaPipelineAdditive(undefined, {
    summary: 'P4 double-buffered DSI',
    framebufferMode: 'double_psram_dsi',
    displayProfile: '800x480_dsi',
    accelerators: ['PPA_2D_DMA', 'MIPI_DSI'],
    psramBudgetKb: 4096,
    recommendations: ['Pin /dev/fb1 to PSRAM'],
  });
  const media2 = mergeMediaPipelineAdditive(media1, {
    accelerators: ['H264_JPEG'],
    recommendations: ['Use ISP zero-copy DMA'],
  });
  assert.deepEqual(media2.accelerators, ['PPA_2D_DMA', 'MIPI_DSI', 'H264_JPEG']);
  assert.equal(media2.psramBudgetKb, 4096);
  assert.equal(media2.recommendations.length, 2);

  const edge1 = mergeEdgeComputeAdditive(undefined, {
    summary: 'HP0 UI + HP1 SIMD',
    epocPreset: 'p4_edge_compute_planet',
    busSlots: 8,
    coreAssignments: [{ core: 'HP0', role: 'Qt<T> UI', arenaKb: 2048 }],
    pinLockoutWarnings: ['GPIO35 reserved for PSRAM'],
    recommendations: ['Isolate LP0 watchdog'],
  });
  const edge2 = mergeEdgeComputeAdditive(edge1, {
    coreAssignments: [{ core: 'HP1', role: 'PIE SIMD inference', arenaKb: 4096 }],
    recommendations: ['Bind C6 SDIO to slot 6'],
  });
  assert.equal(edge2.coreAssignments.length, 2);
  assert.equal(edge2.pinLockoutWarnings.length, 1);
  assert.equal(edge2.recommendations.length, 2);
});

test('buildAiUserPrompt injects END-TO-END CUMULATIVE PROJECT STATE and ADDITIVE CHAIN LAW', () => {
  const prompt = buildAiUserPrompt('ui_synthesize', 'Add an eCO2 gauge', {
    appName: 'AirMonitor',
    stateRevision: 4,
    cumulativeProjectJson: JSON.stringify({ revision: 4, widgets: [{ id: 'w_keep_me' }] }),
  });

  assert.ok(prompt.includes('END-TO-END CUMULATIVE PROJECT STATE (REVISION v4)'));
  assert.ok(prompt.includes('ADDITIVE & ITERATIVE CHAIN LAW'));
  assert.ok(prompt.includes('w_keep_me'));
});

test('End-to-end mocked multi-pass LLM pipeline never wipes JSON between steps and carries full state across handoffs', async () => {
  const originalFetch = globalThis.fetch;
  const capturedRequests: Array<{
    stage: string;
    stateRevision: unknown;
    cumulativeProjectJson: string;
  }> = [];

  const stageCounts: Record<string, number> = {};

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url.includes('/api/devfb')) {
      return new Response(JSON.stringify({ ok: true, url: '/api/devfb' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.includes('/api/mc5d/ai-assist')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        mode: string;
        context?: Record<string, unknown>;
      };
      const stage = body.mode;
      stageCounts[stage] = (stageCounts[stage] ?? 0) + 1;
      const pass = stageCounts[stage];
      capturedRequests.push({
        stage,
        stateRevision: body.context?.stateRevision,
        cumulativeProjectJson: String(body.context?.cumulativeProjectJson ?? ''),
      });

      let data: Record<string, unknown> = {};
      if (stage === 'uml_draft' && pass === 1) {
        data = {
          name: 'GreenhouseP4',
          description: 'Pass 1 greenhouse core',
          classes: [
            {
              name: 'ClimateSensor',
              stereotype: 'sensor',
              attributes: [{ name: 'tempQ16', type: 'q16', initialValue: '1507328' }],
              invariants: ['tempQ16 >= 0'],
              states: [{ from: 'IDLE', to: 'SAMPLE', event: 'TICK' }],
            },
            {
              name: 'MistActuator',
              stereotype: 'actuator',
              attributes: [{ name: 'valveOn', type: 'bool', initialValue: '0' }],
              invariants: ['valveOn == 0 || valveOn == 1'],
            },
          ],
          relations: [{ from: 'ClimateSensor', to: 'MistActuator', label: 'triggers' }],
          userStories: [{ text: 'As grower I inspect BME280 temperature', qualiaKind: 'datum' }],
        };
      } else if (stage === 'uml_draft' && pass === 2) {
        // Deliberately only return a NEW class to prove pass 1's ClimateSensor & MistActuator are NOT wiped!
        data = {
          name: 'GreenhouseP4',
          classes: [
            {
              name: 'CameraGuard',
              stereotype: 'controller',
              attributes: [{ name: 'fps', type: 'int', initialValue: '30' }],
              invariants: ['fps <= 60'],
            },
            {
              name: 'AlertRelay',
              stereotype: 'actuator',
              attributes: [{ name: 'siren', type: 'bool', initialValue: '0' }],
              invariants: ['siren == 0 || siren == 1'],
            },
          ],
          userStories: [{ text: 'As grower I review MIPI-CSI camera alerts', qualiaKind: 'factum' }],
        };
      } else if (stage === 'ux_pre_layout' && pass === 1) {
        data = {
          theme: 'instrument',
          density: 'balanced',
          useTabs: true,
          recommendedTabs: ['Climate'],
          zones: [{ id: 'primary', label: 'Climate', purpose: 'BME280 telemetry', yRatio: 0.15, heightRatio: 0.45 }],
          elements: [{ qtClass: 'QLCDNumber', label: 'Temp C', role: 'telemetry', accent: 'sky', priority: 1 }],
          rationale: 'Pass 1 climate zone',
        };
      } else if (stage === 'ux_pre_layout' && pass === 2) {
        data = {
          theme: 'instrument',
          density: 'balanced',
          useTabs: true,
          recommendedTabs: ['Camera'],
          zones: [{ id: 'controls', label: 'Camera', purpose: 'MIPI-CSI capture', yRatio: 0.6, heightRatio: 0.35 }],
          elements: [{ qtClass: 'QPushButton', label: 'Snapshot', role: 'control', accent: 'emerald', priority: 2 }],
          rationale: 'Pass 2 camera zone',
        };
      } else if (stage === 'ui_synthesize' && pass === 1) {
        data = {
          appName: 'GreenhouseP4',
          widgets: [
            { id: 'w_temp_lcd', qtClass: 'QLCDNumber', label: 'Temp C', value: '24', x: 12, y: 12, w: 140, h: 40, partId: 'bme280' },
            { id: 'w_co2_lcd', qtClass: 'QLCDNumber', label: 'eCO2 ppm', value: '420', x: 160, y: 12, w: 140, h: 40 },
            { id: 'w_mist_btn', qtClass: 'QPushButton', label: 'Mist', value: 'OFF', x: 12, y: 64, w: 140, h: 40 },
          ],
        };
      } else if (stage === 'ui_synthesize' && pass === 2) {
        // Deliberately only return ONE new widget to prove pass 1's w_temp_lcd & w_mist_btn survive with exact IDs!
        data = {
          appName: 'GreenhouseP4',
          widgets: [
            { id: 'w_cam_snap', qtClass: 'QPushButton', label: 'Snapshot', value: 'READY', x: 12, y: 116, w: 140, h: 40 },
          ],
        };
      } else if (stage === 'logic_synthesize' && pass === 1) {
        data = {
          lispLoop: `(define mist-threshold 2293760)\n(set-val 'mist-ready 1)`,
          handlers: [
            { id: 'h_mist', widgetId: 'w_mist_btn', event: 'clicked', fromState: 'IDLE', targetState: 'MISTING', rawExpr: '(set-val \'valve 1)' },
          ],
        };
      } else if (stage === 'logic_synthesize' && pass === 2) {
        // Deliberately omit mist-threshold and h_mist to prove additive merge preserves both!
        data = {
          lispLoop: `(define cam-bitrate 4096)\n(if (> (get-val 'temp) mist-threshold) (set-val 'valve 1) 0)`,
          handlers: [
            { id: 'h_snap', widgetId: 'w_cam_snap', event: 'clicked', fromState: 'IDLE', targetState: 'CAPTURE', rawExpr: '(capture-frame)' },
          ],
        };
      } else if (stage === 'data_synthesize' && pass === 1) {
        data = {
          atoms: [
            { entityType: 'sensor', entityId: 'bme280', attr: 'temp_q16', value: '1507328', valueType: 'q16' },
          ],
        };
      } else if (stage === 'data_synthesize' && pass === 2) {
        data = {
          atoms: [
            { entityType: 'camera', entityId: 'csi0', attr: 'bitrate_kbps', value: '4096', valueType: 'int' },
          ],
        };
      } else if (stage === 'multimedia_architect') {
        data = {
          summary: 'P4 MIPI-DSI 800x480 double-buffered PSRAM + H.264',
          framebufferMode: 'double_psram_dsi',
          displayProfile: '800x480_dsi',
          accelerators: ['PPA_2D_DMA', 'MIPI_CSI_ISP', 'H264_JPEG'],
          psramBudgetKb: 6144,
          recommendations: ['Use zero-copy ISP ring buffer'],
        };
      } else if (stage === 'edge_compute_architect') {
        data = {
          summary: '8-slot P4 EPOC across HP0/HP1/LP0 with C6 SDIO',
          epocPreset: 'p4_edge_compute_planet',
          busSlots: 8,
          coreAssignments: [
            { core: 'HP0', role: 'Qt<T> /dev/fb1', arenaKb: 2048 },
            { core: 'HP1', role: 'PIE SIMD leaf inspection', arenaKb: 4096 },
            { core: 'LP0', role: 'BME280 watchdog', arenaKb: 128 },
          ],
          wirelessNote: 'ESP32-C6 hosted SDIO companion',
          pinLockoutWarnings: ['GPIO35-37 reserved for Octal PSRAM'],
          recommendations: ['Flush 6NF audit to SDMMC on LP0'],
        };
      } else if (stage === 'visual_verify') {
        data = {
          verdict: 'warn',
          score: 88,
          summary: 'Moved Snapshot button right to avoid overlap',
          issues: [{ severity: 'warn', message: 'Adjust Snapshot x coordinate', widgetId: 'w_cam_snap' }],
          widgetFixes: [{ widgetId: 'w_cam_snap', x: 84, y: 64, w: 140, h: 42 }],
        };
      }

      return new Response(
        JSON.stringify({
          ok: true,
          model: 'mock-qwen3:8b',
          data,
          thinking: `Reasoning for ${stage} pass ${pass}`,
          thinkingStatus: 'native',
          webSearches: [],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ ok: false }), { status: 404 });
  }) as typeof fetch;

  try {
    const result = await runRecursiveAppPipeline({
      idea: 'ESP32-P4 greenhouse climate + MIPI-CSI camera controller',
      config: {
        ...DEFAULT_ESP32_CONFIG,
        chip: 'esp32_p4',
        flashMb: 32,
        psramMb: 32,
        companionC6: true,
      },
      useLlm: true,
      streamThinking: false,
      pipelineSteps: [
        { id: 's1', stage: 'uml_draft', label: 'UML Draft #1', enabled: true },
        { id: 's2', stage: 'uml_draft', label: 'UML Draft #2', enabled: true },
        { id: 's3', stage: 'ux_pre_layout', label: 'UX Plan #1', enabled: true },
        { id: 's4', stage: 'ux_pre_layout', label: 'UX Plan #2', enabled: true },
        { id: 's5', stage: 'ui_synthesize', label: 'UI #1', enabled: true },
        { id: 's6', stage: 'ui_synthesize', label: 'UI #2', enabled: true },
        { id: 's7', stage: 'logic_synthesize', label: 'Logic #1', enabled: true },
        { id: 's8', stage: 'logic_synthesize', label: 'Logic #2', enabled: true },
        { id: 's9', stage: 'data_synthesize', label: 'Data #1', enabled: true },
        { id: 's10', stage: 'data_synthesize', label: 'Data #2', enabled: true },
        { id: 's11', stage: 'multimedia_architect', label: 'Media P4', enabled: true },
        { id: 's12', stage: 'edge_compute_architect', label: 'EPOC P4', enabled: true },
        { id: 's13', stage: 'visual_verify', label: 'Visual Verify', enabled: true },
      ],
    });

    assert.equal(capturedRequests.length, 13);
    // Revisions sent into LLM requests must increase strictly 0 -> 1 -> 2 -> ... -> 12
    for (let i = 0; i < capturedRequests.length; i += 1) {
      assert.equal(
        capturedRequests[i].stateRevision,
        i,
        `Step ${i + 1} (${capturedRequests[i].stage}) should receive stateRevision=${i}`
      );
      assert.ok(
        capturedRequests[i].cumulativeProjectJson.length > 50,
        `Step ${i + 1} (${capturedRequests[i].stage}) must receive serialized cumulativeProjectJson`
      );
    }

    // Step 6 (UI #2) MUST see pass 1's updated Temp C sensor + w_co2_lcd + w_mist_btn in its cumulativeProjectJson!
    assert.ok(capturedRequests[5].cumulativeProjectJson.includes('Temp C'));
    assert.ok(capturedRequests[5].cumulativeProjectJson.includes('w_co2_lcd'));
    assert.ok(capturedRequests[5].cumulativeProjectJson.includes('w_mist_btn'));
    // Step 8 (Logic #2) MUST see pass 1's mist-threshold & h_mist!
    assert.ok(capturedRequests[7].cumulativeProjectJson.includes('mist-threshold'));
    assert.ok(capturedRequests[7].cumulativeProjectJson.includes('h_mist'));
    // Step 12 (EPOC P4) MUST see multimedia_architect's structured plan!
    assert.ok(capturedRequests[11].cumulativeProjectJson.includes('double_psram_dsi'));
    assert.ok(capturedRequests[11].cumulativeProjectJson.includes('PPA_2D_DMA'));

    // Final cumulative project state must contain EVERY additive contribution (zero wiping!)
    const ps = result.projectState;
    assert.equal(ps.revision, 13);
    assert.equal(ps.history.length, 13);

    // UML classes from BOTH pass 1 & pass 2 survived
    const classNames = ps.uml.classes.map((c) => c.name);
    assert.ok(classNames.includes('ClimateSensor'));
    assert.ok(classNames.includes('MistActuator'));
    assert.ok(classNames.includes('CameraGuard'));
    assert.ok(classNames.includes('AlertRelay'));

    // UX zones, elements, and tabs from BOTH pass 1 & pass 2 survived
    const zoneLabels = ps.uxPlan.zones.map((z) => z.label);
    assert.ok(zoneLabels.includes('Climate'), 'Pass 1 UX zone Climate preserved');
    assert.ok(zoneLabels.includes('Camera'), 'Pass 2 UX zone Camera preserved');
    assert.ok(ps.uxPlan.recommendedTabs.includes('Climate'));
    assert.ok(ps.uxPlan.recommendedTabs.includes('Camera'));
    assert.ok(ps.uxPlan.elements.some((e) => e.label === 'Temp C'));
    assert.ok(ps.uxPlan.elements.some((e) => e.label === 'Snapshot'));

    // Widgets from BOTH pass 1 & pass 2 survived with exact IDs + final visual_verify fix applied!
    const snapWidget = ps.widgets.find((w) => w.id === 'w_cam_snap');
    assert.ok(ps.widgets.some((w) => w.label === 'Temp C'), 'Updated BME280 Temp C widget preserved');
    assert.ok(ps.widgets.some((w) => w.id === 'w_co2_lcd'), 'Pass 1 widget w_co2_lcd preserved');
    assert.ok(ps.widgets.some((w) => w.id === 'w_mist_btn'), 'Pass 1 widget w_mist_btn preserved');
    assert.ok(snapWidget, 'Pass 2 widget w_cam_snap preserved');
    assert.equal(snapWidget.x, 84, 'Final visual_verify fix must be applied even as last step');

    // Lisp helpers & handlers from BOTH pass 1 & pass 2 survived
    assert.ok(ps.lispLoop.includes('(define mist-threshold 2293760)'));
    assert.ok(ps.lispLoop.includes('(define cam-bitrate 4096)'));
    assert.ok(ps.handlers.some((h) => h.widgetId === 'w_mist_btn'));
    assert.ok(ps.handlers.some((h) => h.widgetId === 'w_cam_snap'));

    // 6NF atoms from BOTH pass 1 & pass 2 survived
    assert.ok(ps.atoms6nf.some((a) => a.entityId === 'bme280' && a.attr === 'temp_q16'));
    assert.ok(ps.atoms6nf.some((a) => a.entityId === 'csi0' && a.attr === 'bitrate_kbps'));

    // Structured media & edge plans survived intact
    assert.equal(ps.mediaPipeline?.framebufferMode, 'double_psram_dsi');
    assert.equal(ps.mediaPipeline?.psramBudgetKb, 6144);
    assert.equal(ps.edgeCompute?.busSlots, 8);
    assert.equal(ps.edgeCompute?.coreAssignments.length, 3);

    // Every stepTuningRecord carries monotonic revision + stateDiff + cumulative projectState
    assert.equal(result.stepTuningRecords.length, 13);
    result.stepTuningRecords.forEach((rec, idx) => {
      assert.equal(rec.revision, idx + 1);
      assert.ok(rec.stateDiff?.summary);
      assert.equal(rec.projectState?.revision, idx + 1);
    });

    // Verify diffProjectStates & serializeProjectStateForPrompt on real step snapshots
    const d1 = diffProjectStates(
      result.stepTuningRecords[4].projectState!,
      result.stepTuningRecords[5].projectState!
    );
    assert.ok(d1.widgetsAdded >= 1);
    assert.ok(serializeProjectStateForPrompt(ps).includes('GreenhouseP4'));

    // Verify tuning exports include both stepDeltaJson and cumulativeProjectState
    const single = JSON.parse(formatSingleStepTuningJson(result.stepTuningRecords[12]));
    assert.equal(single.step.revision, 13);
    assert.equal(single.step.cumulativeProjectState.revision, 13);
    assert.ok(single.step.stepDeltaJson);

    const bundle = JSON.parse(formatAllStepsTuningBundleJson(result.stepTuningRecords));
    assert.equal(bundle.summary.finalRevision, 13);
    assert.equal(bundle.finalCumulativeProjectState.revision, 13);

    const md = formatAllStepsTuningMarkdown(result.stepTuningRecords);
    assert.ok(md.includes('### Cumulative Project State (v13)'));
    assert.ok(md.includes('Additive State Diff'));

    // Verify handoffs carry revision numbers & live counts
    const matHandoff = result.handoffs[result.handoffs.length - 1];
    assert.equal(matHandoff.to, 'materialize');
    assert.equal(matHandoff.stateRevision, 13);
    assert.ok((matHandoff.stateCounts?.widgets ?? 0) >= 3);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
