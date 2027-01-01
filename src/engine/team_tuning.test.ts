import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TEAM_KNOWLEDGE_DOMAIN_IDS,
  TEAM_KNOWLEDGE_DOMAINS,
  STEP_CUSTOM_DATASET_MAX_CHARS,
  MEMBER_DATASET_PROMPT_BUDGET,
  getDefaultDomainsForStage,
  getDefaultWebSearchForStage,
  normalizeKnowledgeDomains,
  sanitizeMemberCustomDataset,
  buildMemberDatasetPrompt,
  WEB_SEARCH_INSISTENCE_DIRECTIVE,
  THINKING_BUFFER_DIRECTIVE,
} from './team_member_datasets';
import {
  extractChunkThinking,
  extractInlineThinkingFromText,
  createStreamingThinkExtractor,
} from './thinking_extract';
import {
  upsertStepTuningRecord,
  formatSingleStepTuningJson,
  formatAllStepsTuningBundleJson,
  formatAllStepsTuningMarkdown,
  type StepTuningRecord,
} from './step_tuning_log';
import {
  DEFAULT_PIPELINE_STEPS,
  DEFAULT_STUDIO_TEAMS,
  STEP_NOTES_MAX_CHARS,
  normalizePipelineSteps,
  normalizeStudioTeams,
} from './ollama_config';
import { buildCqnlStageSystemPrompt } from './cqnl_llm_spec';
import { runRecursiveAppPipeline } from './recursive_pipeline';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import {
  sanitizeSearchQuery,
  isSafeHttpUrl,
  stripHtmlToPlainText,
  buildStageResearchQuery,
  formatWebSearchFindingsForPrompt,
  OLLAMA_WEB_SEARCH_TOOL,
} from '../../server/webSearch';

test('team_member_datasets covers all 7 deep domains (CQNL/EBBE/4dOS/Qt<T>/ASM/LISP/EPOC)', () => {
  assert.deepEqual(
    [...TEAM_KNOWLEDGE_DOMAIN_IDS],
    ['cqnl', 'ebbe', '4dos', 'qt_t', 'asm', 'lisp', 'epoc']
  );
  assert.equal(TEAM_KNOWLEDGE_DOMAINS.length, 7);

  for (const pack of TEAM_KNOWLEDGE_DOMAINS) {
    assert.ok(
      pack.referenceText.length >= 600,
      `Domain pack ${pack.id} should be a deep reference pack (>= 600 chars), got ${pack.referenceText.length}`
    );
  }

  // Logic synthesizer should get LISP + ASM + CQNL + EBBE by default
  const logicDefaults = getDefaultDomainsForStage('logic_synthesize');
  assert.ok(logicDefaults.includes('lisp'));
  assert.ok(logicDefaults.includes('asm'));
  assert.ok(logicDefaults.includes('cqnl'));

  // Edge compute architect should get EPOC + ASM + EBBE + 4dOS
  const edgeDefaults = getDefaultDomainsForStage('edge_compute_architect');
  assert.ok(edgeDefaults.includes('epoc'));
  assert.ok(edgeDefaults.includes('asm'));

  // UI synthesizer should get Qt<T> + 4dOS
  const uiDefaults = getDefaultDomainsForStage('ui_synthesize');
  assert.ok(uiDefaults.includes('qt_t'));
  assert.ok(uiDefaults.includes('4dos'));

  // Web search enabled by default on research-capable stages
  assert.equal(getDefaultWebSearchForStage('uml_draft'), true);
  assert.equal(getDefaultWebSearchForStage('edge_compute_architect'), true);
});

test('buildMemberDatasetPrompt composes domains + custom dataset + notes within budget', () => {
  const customOverflow = 'X'.repeat(STEP_CUSTOM_DATASET_MAX_CHARS + 500);
  const sanitized = sanitizeMemberCustomDataset(customOverflow);
  assert.equal(sanitized.length, STEP_CUSTOM_DATASET_MAX_CHARS);

  const built = buildMemberDatasetPrompt({
    stage: 'logic_synthesize',
    label: 'Logic Specialist',
    knowledgeDomains: ['cqnl', 'lisp', 'asm'],
    customDataset: ';; Custom PID guard\n(define pid-max 65536)',
    notes: 'Prefer tail-recursive Q16 loops.',
    enableWebSearch: true,
    enableThinking: true,
  });

  assert.deepEqual(built.domains, ['cqnl', 'lisp', 'asm']);
  assert.ok(built.text.includes('DOMAIN PACK: CQNL'));
  assert.ok(built.text.includes('DOMAIN PACK: LISP'));
  assert.ok(built.text.includes('DOMAIN PACK: ASM'));
  assert.ok(built.text.includes('(define pid-max 65536)'));
  assert.ok(built.text.includes('Prefer tail-recursive Q16 loops.'));
  assert.ok(built.approxTokens > 200);
  assert.equal(built.webSearchEnabled, true);
  assert.equal(built.thinkingEnabled, true);

  // Full 7-domain + max custom dataset respects MEMBER_DATASET_PROMPT_BUDGET
  const maxed = buildMemberDatasetPrompt({
    stage: 'uml_draft',
    knowledgeDomains: [...TEAM_KNOWLEDGE_DOMAIN_IDS],
    customDataset: customOverflow,
  });
  assert.ok(maxed.text.length <= MEMBER_DATASET_PROMPT_BUDGET + 64);

  // normalizeKnowledgeDomains filters invalid entries & deduplicates
  assert.deepEqual(
    normalizeKnowledgeDomains(['cqnl', 'invalid_domain', 'epoc', 'cqnl'], 'uml_draft'),
    ['cqnl', 'epoc']
  );
  // Explicit empty array stays empty (user disabled all packs)
  assert.deepEqual(normalizeKnowledgeDomains([], 'uml_draft'), []);
});

test('ollama_config persists per-member knowledgeDomains, customDataset, enableWebSearch, enableThinking', () => {
  assert.ok(STEP_NOTES_MAX_CHARS >= 1200);
  assert.ok(DEFAULT_PIPELINE_STEPS.every((s) => Array.isArray(s.knowledgeDomains) && s.knowledgeDomains.length > 0));
  assert.ok(DEFAULT_PIPELINE_STEPS.every((s) => s.enableThinking === true));
  assert.ok(DEFAULT_STUDIO_TEAMS.length >= 2);

  const normalized = normalizePipelineSteps([
    {
      id: 'slot_custom_1',
      stage: 'logic_synthesize',
      label: 'Custom Lisp Expert',
      model: 'qwen3:8b',
      knowledgeDomains: ['lisp', 'asm', 'epoc'],
      customDataset: 'Custom Q16 table',
      notes: 'Keep deterministic',
      enableWebSearch: true,
      enableThinking: true,
    },
    {
      id: 'slot_custom_2',
      stage: 'ux_post_tidy',
      label: 'Fast Tidy',
      model: '',
      knowledgeDomains: ['qt_t'],
      enableWebSearch: false,
      enableThinking: false,
    },
  ]);

  assert.equal(normalized.length, 2);
  assert.deepEqual(normalized[0].knowledgeDomains, ['lisp', 'asm', 'epoc']);
  assert.equal(normalized[0].customDataset, 'Custom Q16 table');
  assert.equal(normalized[0].enableWebSearch, true);
  assert.equal(normalized[0].enableThinking, true);

  assert.deepEqual(normalized[1].knowledgeDomains, ['qt_t']);
  assert.equal(normalized[1].enableWebSearch, false);
  assert.equal(normalized[1].enableThinking, false);

  const teams = normalizeStudioTeams([
    {
      id: 'research',
      name: 'Research Team',
      shortName: 'Research',
      description: 'Test',
      steps: normalized,
    },
  ]);
  assert.deepEqual(teams[0].steps[0].knowledgeDomains, ['lisp', 'asm', 'epoc']);
  assert.equal(teams[0].steps[0].customDataset, 'Custom Q16 table');
});

test('buildCqnlStageSystemPrompt injects member dataset, web search mandate, and thinking guidance', () => {
  const prompt = buildCqnlStageSystemPrompt('uml_draft', 'Return strictly JSON.', {
    memberDatasetBlock: '=== TEAM MEMBER REFERENCE DATASET ===\nCustom EPOC rule',
    insistWebSearch: true,
    enableThinking: true,
  });

  assert.ok(prompt.includes('Custom EPOC rule'));
  assert.ok(prompt.includes(WEB_SEARCH_INSISTENCE_DIRECTIVE));
  assert.ok(prompt.includes(THINKING_BUFFER_DIRECTIVE));
});

test('thinking_extract handles native fields, inline tags, and chunk-boundary streaming', () => {
  // Native Ollama fields
  assert.equal(extractChunkThinking({ message: { thinking: 'step 1' } }), 'step 1');
  assert.equal(extractChunkThinking({ message: { reasoning: 'step 2' } }), 'step 2');
  assert.equal(extractChunkThinking({ message: { reasoning_content: 'step 3' } }), 'step 3');
  assert.equal(extractChunkThinking({ message: { content: 'plain' } }), '');

  // Batch inline tag extraction
  const batch = extractInlineThinkingFromText(
    '<think>Check ESP32-P4 MIPI-DSI constraints.</think>\n{"ok":true}'
  );
  assert.equal(batch.foundInlineTag, true);
  assert.equal(batch.thinking, 'Check ESP32-P4 MIPI-DSI constraints.');
  assert.equal(batch.content, '{"ok":true}');

  // Unclosed tag recovery
  const unclosed = extractInlineThinkingFromText('{"a":1}<thought>Still planning...');
  assert.equal(unclosed.foundInlineTag, true);
  assert.equal(unclosed.thinking, 'Still planning...');
  assert.equal(unclosed.content, '{"a":1}');

  // Streaming chunk-boundary split across partial `<thi` + `nk>` and `</thi` + `nk>`
  const extractor = createStreamingThinkExtractor();
  const chunks = ['<thi', 'nk>Analyze ', 'Q16.16 bounds', '</thi', 'nk>{"app":"Test"}'];
  let streamThinking = '';
  let streamContent = '';
  for (const c of chunks) {
    const d = extractor.push(c);
    streamThinking += d.thinkingDelta;
    streamContent += d.contentDelta;
  }
  const tail = extractor.flush();
  streamThinking += tail.thinkingDelta;
  streamContent += tail.contentDelta;

  assert.equal(extractor.sawInlineTag(), true);
  assert.equal(streamThinking, 'Analyze Q16.16 bounds');
  assert.equal(streamContent, '{"app":"Test"}');
});

test('step_tuning_log pairs each step thinking log with JSON output and web searches', () => {
  const rec1: StepTuningRecord = {
    seq: 1,
    slotId: 'slot_uml_1',
    stage: 'uml_draft',
    label: 'UML Architect',
    step: 1,
    totalSteps: 1,
    model: 'deepseek-r1:14b',
    source: 'llm',
    status: 'done',
    startedAt: '2027-01-01T00:00:00.000Z',
    completedAt: '2027-01-01T00:00:02.000Z',
    durationMs: 2000,
    thinkingStatus: 'native',
    thinking: 'Verified BME280 I2C pins and closed CqnlPrimitiveT types.',
    jsonOutput: { appName: 'AirSentinel', classes: [{ name: 'SensorController' }] },
    webSearches: [
      {
        query: 'ESP32-S3 BME280 I2C specification',
        source: 'wikipedia',
        via: 'ollama_tool',
        results: [
          {
            title: 'I2C Bus Specification',
            url: 'https://en.wikipedia.org/wiki/I%C2%B2C',
            snippet: 'Two-wire serial bus SDA/SCL.',
            source: 'wikipedia',
          },
        ],
      },
    ],
    knowledgeDomains: ['cqnl', 'ebbe', '4dos'],
    memberNotes: 'Split Datum and Factum cleanly.',
    webSearchRequested: true,
  };

  let list = upsertStepTuningRecord([], rec1);
  assert.equal(list.length, 1);
  // Upserting same slotId updates in-place and preserves seq
  list = upsertStepTuningRecord(list, { ...rec1, durationMs: 2150 });
  assert.equal(list.length, 1);
  assert.equal(list[0].seq, 1);
  assert.equal(list[0].durationMs, 2150);

  const singleJson = JSON.parse(
    formatSingleStepTuningJson(list[0], { idea: 'BME280 air monitor', chip: 'ESP32-S3' })
  );
  assert.equal(singleJson.schemaVersion, 'cqnl-step-tuning/1.0');
  assert.equal(singleJson.step.thinkingStatus, 'native');
  assert.ok(singleJson.step.thinkingLog.includes('BME280'));
  assert.equal(singleJson.step.jsonOutput.appName, 'AirSentinel');
  assert.equal(singleJson.step.webSearches.length, 1);

  const bundleJson = JSON.parse(
    formatAllStepsTuningBundleJson(list, { idea: 'BME280 air monitor', teamLabel: 'Core Team' })
  );
  assert.equal(bundleJson.schemaVersion, 'cqnl-team-tuning-bundle/1.0');
  assert.equal(bundleJson.summary.totalSteps, 1);
  assert.equal(bundleJson.summary.thinkingCapturedSteps, 1);
  assert.equal(bundleJson.summary.totalWebSearches, 1);

  const md = formatAllStepsTuningMarkdown(list, { idea: 'BME280 air monitor' });
  assert.ok(md.includes('### Thinking Log'));
  assert.ok(md.includes('### JSON Output'));
  assert.ok(md.includes('### Web Searches'));
  assert.ok(md.includes('AirSentinel'));
});

test('server/webSearch enforces query sanitization, safe HTTP(S) URLs, and HTML stripping', () => {
  assert.equal(OLLAMA_WEB_SEARCH_TOOL.function.name, 'web_search');

  const dirty = '  ESP32-P4\u0000\n\t MIPI-DSI   ' + 'a'.repeat(300);
  const clean = sanitizeSearchQuery(dirty);
  assert.ok(clean.length <= 180);
  assert.ok(!clean.includes('\u0000'));
  assert.ok(!clean.includes('\n'));

  assert.equal(isSafeHttpUrl('https://en.wikipedia.org/wiki/ESP32'), true);
  assert.equal(isSafeHttpUrl('http://example.com/spec'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpUrl('file:///etc/passwd'), false);

  const stripped = stripHtmlToPlainText(
    '<script>evil()</script><b>ESP32-P4</b> &amp; <span class="x">MIPI-DSI</span>'
  );
  assert.equal(stripped, 'ESP32-P4 & MIPI-DSI');

  const q = buildStageResearchQuery('multimedia_architect', 'ESP32-P4 H.264 MIPI-CSI camera monitor', {
    chip: 'ESP32-P4',
  });
  assert.ok(q.includes('ESP32-P4'));

  const formatted = formatWebSearchFindingsForPrompt([
    {
      query: 'ESP32-P4 MIPI-DSI',
      source: 'wikipedia',
      elapsedMs: 120,
      results: [
        {
          title: 'ESP32-P4',
          url: 'https://en.wikipedia.org/wiki/ESP32',
          snippet: 'Dual-core RISC-V MCU with MIPI-DSI and H.264.',
          source: 'wikipedia',
        },
      ],
    },
  ]);
  assert.ok(formatted.includes('LIVE WEB RESEARCH FINDINGS'));
  assert.ok(formatted.includes('ESP32-P4'));
});

test('runRecursiveAppPipeline (offline) records per-step thinking + JSON tuning records across all stages', async () => {
  const streamedRecords: StepTuningRecord[] = [];
  const res = await runRecursiveAppPipeline({
    idea: 'ESP32-P4 MIPI-DSI smart camera dashboard with BME280 sensor',
    config: {
      ...DEFAULT_ESP32_CONFIG,
      chip: 'esp32_p4',
      flashMb: 32,
      psramMb: 32,
    },
    useLlm: false,
    onStepTuning: (rec) => {
      streamedRecords.push(rec);
    },
  });

  assert.ok(res.stepTuningRecords.length >= 6, `Expected >= 6 tuning records, got ${res.stepTuningRecords.length}`);
  assert.ok(streamedRecords.length >= res.stepTuningRecords.length);

  const stages = new Set(res.stepTuningRecords.map((r) => r.stage));
  assert.ok(stages.has('uml_draft'));
  assert.ok(stages.has('ux_pre_layout'));
  assert.ok(stages.has('ui_synthesize'));
  assert.ok(stages.has('logic_synthesize'));
  assert.ok(stages.has('data_synthesize'));
  assert.ok(stages.has('multimedia_architect'), 'ESP32-P4 should record multimedia_architect tuning step');
  assert.ok(stages.has('edge_compute_architect'), 'ESP32-P4 should record edge_compute_architect tuning step');

  for (const rec of res.stepTuningRecords) {
    assert.ok(rec.thinking.trim().length > 0, `Step ${rec.stage} should include a thinking log note`);
    assert.ok(rec.jsonOutput !== null && rec.jsonOutput !== undefined, `Step ${rec.stage} should include structured JSON output`);
    assert.ok(Array.isArray(rec.knowledgeDomains) && rec.knowledgeDomains.length > 0, `Step ${rec.stage} should record active knowledgeDomains`);
  }
});
