import assert from 'node:assert/strict';
import test from 'node:test';
import {
  OLLAMA_HARDWARE_PRESETS,
  isModelInstalled,
  isValidOllamaModelTag,
  normalizeOllamaBaseUrl,
  recommendOllamaModels,
} from './ollama_hardware';

function preset(id: string) {
  const found = OLLAMA_HARDWARE_PRESETS.find((p) => p.id === id);
  assert.ok(found, `preset ${id} should exist`);
  return found;
}

test('i7-10g / 48GB / RTX 3060 12GB recommends substantially larger tiers than M1 8GB', () => {
  const rig = recommendOllamaModels(preset('i7_10g_48_3060'));
  const m1 = recommendOllamaModels(preset('m1_8gb'));

  assert.equal(rig.tiers.default.model, 'qwen2.5-coder:7b');
  assert.equal(rig.tiers.plan.model, 'qwen2.5-coder:14b');
  assert.equal(rig.tiers.max.model, 'qwen2.5-coder:32b');
  assert.equal(rig.tiers.default.fit, 'full_vram');
  assert.equal(rig.tiers.max.fit, 'hybrid_offload');
  assert.ok(rig.hybridBudgetGb > 35);

  assert.equal(m1.tiers.default.model, 'qwen2.5-coder:3b');
  assert.equal(m1.tiers.plan.model, 'llama3.2:3b');
  assert.equal(m1.tiers.max.model, 'qwen2.5-coder:7b');
  assert.ok(rig.tiers.max.approxSizeGb > m1.tiers.max.approxSizeGb * 3);
  assert.ok(rig.fastBudgetGb > m1.fastBudgetGb);
});

test('Apple M1 16GB steps up meaningfully over M1 8GB', () => {
  const m1_8 = recommendOllamaModels(preset('m1_8gb'));
  const m1_16 = recommendOllamaModels(preset('m1_16gb'));
  assert.ok(m1_16.tiers.default.approxSizeGb > m1_8.tiers.default.approxSizeGb);
  assert.equal(m1_16.tiers.default.model, 'qwen2.5-coder:7b');
  assert.equal(m1_16.tiers.plan.model, 'deepseek-r1:8b');
});

test('24GB+ VRAM workstation recommends full-VRAM 14B/32B tiers', () => {
  const ws = recommendOllamaModels(preset('rtx_3090_4090_64gb'));
  assert.equal(ws.tiers.default.model, 'qwen2.5-coder:14b');
  assert.equal(ws.tiers.plan.model, 'deepseek-r1:32b');
  assert.equal(ws.tiers.max.model, 'qwen2.5-coder:32b');
  assert.equal(ws.tiers.max.fit, 'full_vram');
});

test('CPU-only 16GB stays conservative and tags cpu_only fit', () => {
  const cpu = recommendOllamaModels(preset('cpu_16gb'));
  assert.equal(cpu.fastBudgetGb, 0);
  assert.equal(cpu.tiers.default.model, 'qwen2.5-coder:1.5b');
  assert.equal(cpu.tiers.default.fit, 'cpu_only');
});

test('isModelInstalled handles exact and :latest tags', () => {
  assert.equal(isModelInstalled('qwen2.5-coder:7b', ['qwen2.5-coder:7b', 'llama3.2:latest']), true);
  assert.equal(isModelInstalled('llama3.2', ['llama3.2:latest']), true);
  assert.equal(isModelInstalled('llama3.2:latest', ['llama3.2']), true);
  assert.equal(isModelInstalled('qwen2.5-coder:32b', ['qwen2.5-coder:7b']), false);
});

test('normalizeOllamaBaseUrl cleans trailing slashes and defaults scheme', () => {
  assert.equal(normalizeOllamaBaseUrl(''), 'http://127.0.0.1:11434');
  assert.equal(normalizeOllamaBaseUrl('http://localhost:11434///'), 'http://localhost:11434');
  assert.equal(normalizeOllamaBaseUrl('192.168.1.25:11434/'), 'http://192.168.1.25:11434');
  assert.equal(normalizeOllamaBaseUrl('https://ollama.local/'), 'https://ollama.local');
});

test('isValidOllamaModelTag accepts valid tags and rejects unsafe inputs', () => {
  assert.equal(isValidOllamaModelTag('qwen2.5-coder:7b'), true);
  assert.equal(isValidOllamaModelTag('hf.co/user/model-gguf:Q4_K_M'), true);
  assert.equal(isValidOllamaModelTag(''), false);
  assert.equal(isValidOllamaModelTag('llama3.2; rm -rf /'), false);
  assert.equal(isValidOllamaModelTag('llama3.2 && echo hi'), false);
  assert.equal(isValidOllamaModelTag('bad model name'), false);
  assert.equal(isValidOllamaModelTag('-leading-dash'), false);
});
