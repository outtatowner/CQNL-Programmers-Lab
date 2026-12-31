import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_ESP32_CONFIG } from './esp32s3';
import { compileUmlToScheme, createUmlPreset } from './uml_to_scheme';
import {
  approveContractByAi,
  approveContractByHuman,
  buildSpecificationDocument,
  ensureSpecContractFields,
  renderLlmContractJson,
  renderLlmSystemPromptBundle,
  reopenContractAsWorkingSpec,
  verifySpecEquivalence,
} from './uml_spec_doc';
import { buildPrintableSpecHtml } from './cqnl_project_bundle';

function makeFreshSpec() {
  const model = createUmlPreset('sat_net');
  const compiled = compileUmlToScheme(model, DEFAULT_ESP32_CONFIG);
  return buildSpecificationDocument(model, compiled, DEFAULT_ESP32_CONFIG, {
    ideaPrompt: 'Telemetry satellite quorum node',
  });
}

test('buildSpecificationDocument produces equivalent Human Markdown and LLM JSON with shared hash', () => {
  const spec = makeFreshSpec();
  assert.equal(spec.status, 'open_spec');
  assert.equal(spec.llmSpec.schema, 'cqnl-llm-contract-v1');
  assert.equal(spec.llmSpec.semantic_hash, spec.semanticHash);
  assert.equal(spec.llmSpec.semantic_crc32, spec.semanticCrc32);
  assert.ok(spec.markdown.includes(spec.semanticCrc32));
  assert.ok(renderLlmContractJson(spec).includes(spec.semanticHash));

  const equiv = verifySpecEquivalence(spec);
  assert.equal(equiv.equivalent, true);
  assert.deepEqual(equiv.driftReasons, []);

  // Tamper the LLM twin — equivalence check must catch drift immediately
  const drifted = {
    ...spec,
    llmSpec: {
      ...spec.llmSpec,
      title: 'TAMPERED TITLE',
    },
  };
  const driftCheck = verifySpecEquivalence(drifted);
  assert.equal(driftCheck.equivalent, false);
  assert.ok(driftCheck.driftReasons.length > 0);
});

test('Human-AI quorum is strictly required to seal the Software Contract (order independent)', () => {
  const spec = makeFreshSpec();

  // Human-only cannot seal
  const humanOnly = approveContractByHuman(spec, 'jakub');
  assert.equal(humanOnly.status, 'open_spec');
  assert.equal(humanOnly.contractSeal, null);
  assert.equal(humanOnly.quorum.humanApproved, true);
  assert.equal(humanOnly.quorum.aiApproved, false);
  assert.equal(humanOnly.quorum.quorumReached, false);

  // Adding AI sign-off completes quorum and seals the Software Contract
  const sealedHumanFirst = approveContractByAi(humanOnly, 'ollama:qwen');
  assert.equal(sealedHumanFirst.status, 'contract_sealed');
  assert.ok(sealedHumanFirst.contractSeal);
  assert.equal(sealedHumanFirst.contractSeal.basis, 'human-ai-quorum');
  assert.equal(sealedHumanFirst.contractSeal.humanSigner, 'jakub');
  assert.equal(sealedHumanFirst.contractSeal.aiSigner, 'ollama:qwen');
  assert.equal(sealedHumanFirst.contractSeal.crc32, spec.semanticCrc32);

  // AI-only also cannot seal
  const aiOnly = approveContractByAi(spec, 'cqnl-verifier');
  assert.equal(aiOnly.status, 'open_spec');
  assert.equal(aiOnly.contractSeal, null);
  assert.equal(aiOnly.quorum.aiApproved, true);
  assert.equal(aiOnly.quorum.humanApproved, false);

  // Adding Human sign-off seals
  const sealedAiFirst = approveContractByHuman(aiOnly, 'student');
  assert.equal(sealedAiFirst.status, 'contract_sealed');
  assert.ok(sealedAiFirst.contractSeal);
  assert.equal(sealedAiFirst.quorum.quorumReached, true);

  // Prompt bundle reflects sealed status
  const promptXml = renderLlmSystemPromptBundle(sealedAiFirst);
  assert.ok(promptXml.startsWith('<cqnl_software_contract '));
  assert.ok(promptXml.includes('SEALED SOFTWARE CONTRACT'));
});

test('AI refuses to co-sign if Human and LLM representations drifted', () => {
  const spec = makeFreshSpec();
  const drifted = {
    ...spec,
    llmSpec: {
      ...spec.llmSpec,
      idea_prompt: 'Altered prompt',
    },
  };
  const attempt = approveContractByAi(drifted, 'cqnl-verifier');
  assert.equal(attempt.status, 'open_spec');
  assert.equal(attempt.quorum.aiApproved, false);
  assert.equal(attempt.contractSeal, null);
});

test('reopenContractAsWorkingSpec reverts a sealed Software Contract back to Open Working Spec and preserves history', () => {
  const spec = makeFreshSpec();
  const sealed = approveContractByAi(approveContractByHuman(spec, 'jakub'), 'cqnl-verifier');
  const priorCrc = sealed.contractSeal!.crc32;
  const priorVersion = sealed.version;

  const reopened = reopenContractAsWorkingSpec(sealed, 'Add watchdog pin invariant', 'jakub');
  assert.equal(reopened.status, 'open_spec');
  assert.equal(reopened.ratified, false);
  assert.equal(reopened.contractSeal, null);
  assert.equal(reopened.quorum.humanApproved, false);
  assert.equal(reopened.quorum.aiApproved, false);
  assert.equal(reopened.quorum.quorumReached, false);
  assert.equal(reopened.version, priorVersion + 1);
  assert.equal(reopened.reopenHistory.length, 1);
  assert.equal(reopened.reopenHistory[0].previousSealCrc32, priorCrc);
  assert.equal(reopened.reopenHistory[0].reason, 'Add watchdog pin invariant');
  assert.ok(renderLlmSystemPromptBundle(reopened).startsWith('<cqnl_open_working_spec '));
});

test('printable HTML reflects Software Contract vs Open Working Spec and embeds LLM-equivalent JSON', () => {
  const openSpec = makeFreshSpec();
  const openHtml = buildPrintableSpecHtml(openSpec);
  assert.ok(openHtml.includes('OPEN WORKING SPEC'));
  assert.ok(openHtml.includes('cqnl-llm-contract-v1'));
  assert.ok(openHtml.includes(openSpec.semanticCrc32));

  const sealed = approveContractByAi(approveContractByHuman(openSpec, 'jakub'), 'cqnl-verifier');
  const sealedHtml = buildPrintableSpecHtml(sealed);
  assert.ok(sealedHtml.includes('SOFTWARE CONTRACT · SEALED'));
  assert.ok(sealedHtml.includes('SIGNED (jakub)'));
  assert.ok(sealedHtml.includes('SIGNED (cqnl-verifier)'));
  assert.ok(sealedHtml.includes('VERIFIED'));
});

test('ensureSpecContractFields backfills legacy spec records cleanly', () => {
  const spec = makeFreshSpec();
  const legacy = {
    ...spec,
    status: undefined,
    quorum: undefined,
    contractSeal: undefined,
    reopenHistory: undefined,
    llmSpec: undefined,
    semanticHash: undefined,
    semanticCrc32: undefined,
  } as unknown as typeof spec;

  const upgraded = ensureSpecContractFields(legacy);
  assert.equal(upgraded.status, 'open_spec');
  assert.equal(upgraded.quorum.quorumReached, false);
  assert.equal(upgraded.llmSpec.schema, 'cqnl-llm-contract-v1');
  assert.equal(verifySpecEquivalence(upgraded).equivalent, true);
});
