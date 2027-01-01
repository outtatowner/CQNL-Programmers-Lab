import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COMPONENTS_KB_SCHEMA,
  buildComponentsKnowledgeBase,
  renderComponentsHumanMarkdown,
  renderComponentsLlmJson,
  renderComponentsLlmPromptDigest,
  renderComponentsPrintableHtml,
  verifyComponentsKbEquivalence,
} from './components_kb.ts';
import { QT_ELEMENT_CATALOG } from './qt_wysiwyg.ts';
import { CQNL_NATIVE_BINDINGS } from './cqnl_native.ts';
import { getCqnlStageSpec } from './cqnl_llm_spec.ts';

test('components KB covers 100% of Qt<T> elements and native hardware/sensor bindings as HWA + UML->Scheme entities', () => {
  const kb = buildComponentsKnowledgeBase();
  const eq = verifyComponentsKbEquivalence(kb);

  assert.equal(eq.valid, true);
  assert.deepEqual(eq.missingQtClasses, []);
  assert.deepEqual(eq.missingPartIds, []);
  assert.equal(kb.qtElements.length, QT_ELEMENT_CATALOG.length);
  assert.equal(kb.hardwareBindings.length, CQNL_NATIVE_BINDINGS.length);
  assert.equal(kb.umlModel.classes.length, QT_ELEMENT_CATALOG.length + CQNL_NATIVE_BINDINGS.length);
  assert.ok(kb.counts.sensors >= 6, 'Expected at least 6 sensor bindings');
  assert.ok(kb.counts.totalRelations >= kb.hardwareBindings.length - 5);

  for (const entry of kb.entries) {
    assert.match(entry.hwa.hwaExpr, /^\(hwa:/);
    assert.equal(entry.hwa.allocation, 'static_zero_heap');
    assert.ok(entry.umlEntity.id.length > 0);
    assert.ok(entry.umlEntity.operations.length >= 1);
    assert.ok(entry.umlEntity.invariants.length >= 1);
  }
});

test('generates both Human (Markdown/HTML) and LLM (JSON/digest) representations with matching parity hash', () => {
  const kb = buildComponentsKnowledgeBase();
  const md = renderComponentsHumanMarkdown(kb);
  const html = renderComponentsPrintableHtml(kb);
  const jsonText = renderComponentsLlmJson(kb);
  const digest = renderComponentsLlmPromptDigest(kb, { compact: true });

  assert.match(md, /# CQNL Components Textbook/);
  assert.ok(md.includes(kb.crc32));
  assert.ok(md.includes('ultrasonic_hcsr04'));
  assert.ok(md.includes('QPushButton'));

  assert.match(html, /<!doctype html>/i);
  assert.ok(html.includes(kb.crc32));
  assert.ok(html.includes('QUltrasonicSensor'));

  const parsed = JSON.parse(jsonText) as {
    schema: string;
    equivalence: { crc32: string; fnv1a64: string };
    qtElements: unknown[];
    hardwareBindings: unknown[];
  };
  assert.equal(parsed.schema, COMPONENTS_KB_SCHEMA);
  assert.equal(parsed.equivalence.crc32, kb.crc32);
  assert.equal(parsed.equivalence.fnv1a64, kb.fnv1a64);
  assert.equal(parsed.qtElements.length, QT_ELEMENT_CATALOG.length);
  assert.equal(parsed.hardwareBindings.length, CQNL_NATIVE_BINDINGS.length);

  assert.ok(digest.includes(kb.crc32));
  assert.ok(digest.includes('ultrasonic_hcsr04'));
  assert.ok(digest.includes('QTabWidget'));

  assert.match(kb.r5rsSchemeCode, /define \(make-/);
  assert.match(kb.cqnlStaticSchemeCode, /define-hwa-qt/);
  assert.match(kb.cqnlStaticSchemeCode, /define-hwa-hw/);
});

test('expert LLM stage specs include COMPONENTS_KB while keeping 6nf lean', () => {
  for (const stage of ['idea', 'uml_draft', 'ux_pre_layout', 'ui_synthesize', 'ux_post_tidy', 'spec_review', 'visual_verify'] as const) {
    const spec = getCqnlStageSpec(stage);
    assert.ok(spec.sections.includes('COMPONENTS_KB'), `Expected COMPONENTS_KB in ${stage}`);
    assert.match(spec.text, /COMPONENTS_HWA_UML_SCHEME_KB/);
    assert.match(spec.text, /ultrasonic_hcsr04/);
    assert.match(spec.text, /QPushButton/);
  }
  const sixNf = getCqnlStageSpec('6nf');
  assert.ok(!sixNf.sections.includes('COMPONENTS_KB'));
  assert.ok(sixNf.chars < getCqnlStageSpec('idea').chars);
});
