import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CQNL_AI_MODE_ORDER,
  CQNL_CUSTOM_CONTEXT_MAX_CHARS,
  CQNL_SPEC_VERSION,
  CQNL_STAGE_SECTIONS,
  buildCqnlStageSystemPrompt,
  estimateSpecTokens,
  getCqnlStageSpec,
  sanitizeCustomContextBlock,
} from './cqnl_llm_spec.ts';
import { CQNL_NATIVE_BINDINGS } from './cqnl_native.ts';

test('every AI stage returns a deterministic CQNL core spec scoped to its stage', () => {
  for (const mode of CQNL_AI_MODE_ORDER) {
    const spec = getCqnlStageSpec(mode);
    assert.equal(spec.mode, mode);
    assert.equal(spec.version, CQNL_SPEC_VERSION);
    assert.deepEqual(spec.sections, CQNL_STAGE_SECTIONS[mode]);
    assert.equal(spec.chars, spec.text.length);
    assert.equal(spec.approxTokens, estimateSpecTokens(spec.text));
    assert.match(spec.text, /0x00007000/);
    assert.match(spec.text, /Q16\.16/);
    assert.match(spec.text, /self := student/);
    assert.match(spec.text, new RegExp(`STAGE: ${mode}`));
  }
});

test('stage specs include only stage-appropriate sections', () => {
  const sixNf = getCqnlStageSpec('6nf');
  assert.match(sixNf.text, /DATASTORE_6NF_INVARIANTS/);
  assert.doesNotMatch(sixNf.text, /DUAL_FRAMEBUFFER_TARGET/);
  assert.doesNotMatch(sixNf.text, /QT_STATIC_LAYOUT_ALGEBRA/);
  assert.ok(sixNf.chars < getCqnlStageSpec('idea').chars);

  const ui = getCqnlStageSpec('ui_synthesize');
  assert.match(ui.text, /QTabWidget/);
  assert.match(ui.text, /fontSize/);
  assert.match(ui.text, /layoutWeight/);
  assert.match(ui.text, /ALLOWED_HARDWARE_PARTIDS/);
  assert.doesNotMatch(ui.text, /DATASTORE_6NF_INVARIANTS/);

  const verify = getCqnlStageSpec('visual_verify');
  assert.match(verify.text, /\/dev\/fb1/);
  assert.match(verify.text, /safe-circle/);

  const critique = getCqnlStageSpec('uml_critique');
  assert.match(critique.text, /HUMAN_AI_QUORUM_CONTRACT/);
  assert.match(critique.text, /open_spec/);
  assert.match(critique.text, /contract_sealed/);

  const lisp = getCqnlStageSpec('lisp_loop');
  assert.match(lisp.text, /VM_LISP_PRIMITIVES/);
  assert.doesNotMatch(lisp.text, /ALLOWED_HARDWARE_PARTIDS/);
});

test('all partIds listed in the LLM spec match CQNL_NATIVE_BINDINGS', () => {
  const uiText = getCqnlStageSpec('ui_synthesize').text;
  for (const binding of CQNL_NATIVE_BINDINGS) {
    assert.ok(
      uiText.includes(binding.partId),
      `Expected HW_PINS spec section to include native partId "${binding.partId}"`
    );
  }
});

test('sanitizeCustomContextBlock strips nulls, normalizes newlines, trims, and caps length', () => {
  assert.equal(sanitizeCustomContextBlock(undefined), '');
  assert.equal(sanitizeCustomContextBlock(42), '');
  assert.equal(sanitizeCustomContextBlock('   \r\n  '), '');
  assert.equal(sanitizeCustomContextBlock('  line1\u0000\r\nline2  '), 'line1\nline2');
  const huge = 'x'.repeat(CQNL_CUSTOM_CONTEXT_MAX_CHARS + 500);
  const capped = sanitizeCustomContextBlock(huge);
  assert.equal(capped.length, CQNL_CUSTOM_CONTEXT_MAX_CHARS);
});

test('buildCqnlStageSystemPrompt toggles CQNL spec and appends sanitized custom context', () => {
  const base = 'Reply with ONE JSON object only.';

  const withDefault = buildCqnlStageSystemPrompt('handler', base);
  assert.ok(withDefault.startsWith(base));
  assert.match(withDefault, /CQNL-1\.0\/4dOS SPEC \(STAGE: handler\)/);
  assert.doesNotMatch(withDefault, /USER CUSTOM CONTEXT/);

  const withCustomAndNoSpec = buildCqnlStageSystemPrompt('handler', base, {
    sendCqnlSpec: false,
    customContextBlock: '  Prefer short label names.\r\nPin GPIO4 is active-low. ',
  });
  assert.ok(withCustomAndNoSpec.startsWith(base));
  assert.doesNotMatch(withCustomAndNoSpec, /CORE_SUBSTRATE/);
  assert.match(withCustomAndNoSpec, /=== USER CUSTOM CONTEXT ===/);
  assert.match(withCustomAndNoSpec, /Prefer short label names\.\nPin GPIO4 is active-low\./);

  const withBoth = buildCqnlStageSystemPrompt('data_synthesize', base, {
    sendCqnlSpec: true,
    customContextBlock: 'Always include unit attribute.',
  });
  assert.match(withBoth, /DATASTORE_6NF_INVARIANTS/);
  assert.match(withBoth, /Always include unit attribute\./);

  const selectedMode = buildCqnlStageSystemPrompt('lisp_loop', base, {
    specMode: 'selected',
    selectedSpecStage: 'ux_post_tidy',
    customContextBlock: 'Keep labels <= 12 chars.',
  });
  assert.match(selectedMode, /STAGE: ux_post_tidy/);
  assert.match(selectedMode, /UX_EXPERT_DESIGN_SYSTEM/);
  assert.doesNotMatch(selectedMode, /STAGE: lisp_loop/);
  assert.match(selectedMode, /Keep labels <= 12 chars\./);

  const stageSpecificMode = buildCqnlStageSystemPrompt('ux_pre_layout', base, {
    specMode: 'stage_specific',
    selectedSpecStage: '6nf',
    customContextBlock: 'Round bezel safe margin.',
  });
  assert.match(stageSpecificMode, /STAGE: ux_pre_layout/);
  assert.match(stageSpecificMode, /UX_EXPERT_DESIGN_SYSTEM/);
  assert.doesNotMatch(stageSpecificMode, /STAGE: 6nf/);
  assert.match(stageSpecificMode, /Round bezel safe margin\./);

  const noneMode = buildCqnlStageSystemPrompt('idea', base, {
    specMode: 'none',
    selectedSpecStage: 'idea',
    customContextBlock: 'User text only prompt.',
  });
  assert.ok(noneMode.startsWith(base));
  assert.doesNotMatch(noneMode, /CORE_SUBSTRATE/);
  assert.doesNotMatch(noneMode, /UX_EXPERT_DESIGN_SYSTEM/);
  assert.match(noneMode, /User text only prompt\./);
});

