import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CAPABILITY_META,
  LLM_CAPABILITY_ORDER,
  clearLlmPresenceCache,
  evaluateGenerationQuorum,
  invokeLlmWithInterposer,
  parseQuorumInterposerPayload,
  registerInterposerUiHost,
  resolveTeamMemberForCapability,
  type InterposerModalSnapshot,
  type QuorumDecision,
} from './llm_interposer';
import {
  DEFAULT_STUDIO_TEAMS,
  cloneDefaultStudioTeams,
  normalizeStudioTeams,
  resolveTeamPipelineSteps,
} from './ollama_config';

test('all 17 LLM capabilities resolve to a valid team and member slot', () => {
  assert.equal(LLM_CAPABILITY_ORDER.length, 17);
  for (const cap of LLM_CAPABILITY_ORDER) {
    assert.ok(CAPABILITY_META[cap], `Missing CAPABILITY_META for ${cap}`);
    const resolved = resolveTeamMemberForCapability(cap);
    assert.equal(resolved.capability, cap);
    assert.equal(resolved.team.id, CAPABILITY_META[cap].defaultTeamId);
    assert.ok(resolved.memberSlot, `Expected specialist member slot for ${cap}`);
    assert.ok(resolved.memberLabel.length > 0);
    assert.ok(resolved.effectiveModel.length > 0);
  }

  // Verify exact newly extended specialists
  assert.equal(
    resolveTeamMemberForCapability('quorum_interposer').memberSlot?.id,
    'team_research_interposer_1'
  );
  assert.equal(
    resolveTeamMemberForCapability('spec_review').memberSlot?.id,
    'team_research_spec_review_1'
  );
  assert.equal(
    resolveTeamMemberForCapability('explain').memberSlot?.id,
    'team_research_explain_1'
  );
  assert.equal(
    resolveTeamMemberForCapability('multimedia_architect').memberSlot?.id,
    'team_ux_multimedia_1'
  );
  assert.equal(
    resolveTeamMemberForCapability('edge_compute_architect').memberSlot?.id,
    'team_dev_edge_1'
  );
});

test('capabilityTeamMap overrides route capability to reassigned team', () => {
  const resolved = resolveTeamMemberForCapability('explain', {
    capabilityTeamMap: { explain: 'ux' },
  });
  assert.equal(resolved.team.id, 'ux');
  assert.ok(resolved.memberLabel.length > 0);
});

test('normalizeStudioTeams backfills new on-demand capability specialists without clobbering edits', () => {
  assert.equal(DEFAULT_STUDIO_TEAMS.length, 3);
  const legacyTeams = cloneDefaultStudioTeams().map((team) => ({
    ...team,
    steps: team.steps
      .filter((s) => s.pipelineAutoRun !== false)
      .map((s, idx) =>
        idx === 0 && team.id === 'research'
          ? { ...s, label: 'Custom Lead Architect', notes: 'keep my notes' }
          : s
      ),
  }));

  const normalized = normalizeStudioTeams(legacyTeams);
  const research = normalized.find((t) => t.id === 'research')!;
  const ux = normalized.find((t) => t.id === 'ux')!;
  const dev = normalized.find((t) => t.id === 'dev_test')!;

  // User customization preserved
  assert.equal(research.steps[0].label, 'Custom Lead Architect');
  assert.equal(research.steps[0].notes, 'keep my notes');

  // Newly added on-demand capability members backfilled
  assert.ok(research.steps.some((s) => s.capability === 'quorum_interposer' && s.pipelineAutoRun === false));
  assert.ok(research.steps.some((s) => s.capability === 'spec_review' && s.pipelineAutoRun === false));
  assert.ok(research.steps.some((s) => s.capability === 'explain' && s.pipelineAutoRun === false));
  assert.ok(ux.steps.some((s) => s.capability === 'multimedia_architect' && s.pipelineAutoRun === false));
  assert.ok(dev.steps.some((s) => s.capability === 'edge_compute_architect' && s.pipelineAutoRun === false));

  // Default pipeline sweep excludes pipelineAutoRun: false slots
  const sweep = resolveTeamPipelineSteps(normalized, 'all');
  assert.ok(sweep.length > 0);
  assert.ok(sweep.every((s) => s.pipelineAutoRun !== false));
});

test('parseQuorumInterposerPayload normalizes approval, risks, constraints, and rewrittenPrompt', () => {
  const approved = parseQuorumInterposerPayload(
    {
      approved: true,
      confidence: 88,
      rationale: 'Scoped cleanly for ESP32-P4 MIPI-DSI.',
      constraints: ['Preserve CqnlPrimitiveT', 'Use Q16.16 math'],
      risks: [],
      rewrittenPrompt: 'Synthesize 1024x600 dashboard using QTabWidget.',
    },
    'idea',
    'original prompt'
  );
  assert.equal(approved.approved, true);
  assert.equal(approved.confidence, 88);
  assert.equal(approved.rewrittenPrompt, 'Synthesize 1024x600 dashboard using QTabWidget.');
  assert.equal(approved.constraints.length, 2);

  const fallback = parseQuorumInterposerPayload(null, 'explain', 'Explain sensor timing');
  assert.equal(fallback.approved, true);
  assert.equal(fallback.rewrittenPrompt, 'Explain sensor timing');
});

test('evaluateGenerationQuorum bypasses cleanly when no LLM is present', async () => {
  const ticket = await evaluateGenerationQuorum({
    capability: 'explain',
    prompt: 'Explain thermal loop timing',
    presenceOverride: {
      present: false,
      provider: 'none',
      baseUrl: 'http://127.0.0.1:11434',
      model: '',
      checkedAt: Date.now(),
    },
  });
  assert.equal(ticket.llmPresent, false);
  assert.equal(ticket.proceedAllowed, true);
  assert.equal(ticket.quorumState.status, 'offline_bypass');
  assert.equal(ticket.quorumState.humanApproved, true);
  assert.equal(ticket.quorumState.aiApproved, false);
  assert.equal(ticket.effectivePrompt, 'Explain thermal loop timing');
});

test('evaluateGenerationQuorum grants quorum when live LLM approves', async () => {
  const ticket = await evaluateGenerationQuorum({
    capability: 'lisp_loop',
    prompt: 'Control fan PWM with hysteresis',
    policy: 'auto_when_llm_present',
    presenceOverride: {
      present: true,
      provider: 'ollama',
      baseUrl: 'http://127.0.0.1:11434',
      model: 'qwen2.5-coder:7b',
      checkedAt: Date.now(),
    },
    interposerCallOverride: async () => ({
      model: 'qwen2.5-coder:7b',
      thinking: 'Checked Q16.16 hysteresis invariants.',
      data: {
        approved: true,
        confidence: 92,
        rationale: 'Pure-integer hysteresis fits ESP32-S3 VM limits.',
        constraints: ['Q16.16 fixed-point only'],
        risks: [],
        rewrittenPrompt: 'Emit Q16.16 hysteresis PWM fan control Lisp loop.',
      },
    }),
  });
  assert.equal(ticket.llmPresent, true);
  assert.equal(ticket.proceedAllowed, true);
  assert.equal(ticket.quorumState.status, 'quorum_reached');
  assert.equal(ticket.quorumState.aiApproved, true);
  assert.equal(ticket.effectivePrompt, 'Emit Q16.16 hysteresis PWM fan control Lisp loop.');
});

test('evaluateGenerationQuorum pauses for human decision on denial, low confidence, or strict_confirm', async () => {
  const livePresence = {
    present: true,
    provider: 'ollama' as const,
    baseUrl: 'http://127.0.0.1:11434',
    model: 'qwen2.5-coder:7b',
    checkedAt: Date.now(),
  };

  // Denied with risks
  const denied = await evaluateGenerationQuorum({
    capability: 'handler',
    prompt: 'Rebind PSRAM pins as GPIO buttons',
    policy: 'auto_when_llm_present',
    presenceOverride: livePresence,
    interposerCallOverride: async () => ({
      data: {
        approved: false,
        confidence: 35,
        rationale: 'Pin conflict with Octal PSRAM.',
        risks: ['GPIO35-37 reserved for PSRAM'],
        constraints: ['Use safe GPIO range'],
      },
    }),
  });
  assert.equal(denied.proceedAllowed, false);
  assert.equal(denied.quorumState.status, 'awaiting_human');
  assert.deepEqual(denied.quorumState.risks, ['GPIO35-37 reserved for PSRAM']);

  // strict_confirm pauses even when AI approves strongly
  const strict = await evaluateGenerationQuorum({
    capability: 'explain',
    prompt: 'Walk through boot sequence',
    policy: 'strict_confirm',
    presenceOverride: livePresence,
    interposerCallOverride: async () => ({
      data: {
        approved: true,
        confidence: 99,
        rationale: 'Safe read-only story explanation.',
        risks: [],
      },
    }),
  });
  assert.equal(strict.proceedAllowed, false);
  assert.equal(strict.quorumState.status, 'awaiting_human');
  assert.equal(strict.quorumState.aiApproved, true);
  assert.equal(strict.quorumState.humanApproved, false);
});

test('invokeLlmWithInterposer drives modal host lifecycle for approve, retry, and cancel', async () => {
  const origFetch = globalThis.fetch;
  let quorumCalls = 0;

  const makeUiHarness = (decisions: QuorumDecision[]) => {
    const snapshots: InterposerModalSnapshot[] = [];
    let onDecision: ((d: QuorumDecision) => void) | undefined;
    registerInterposerUiHost({
      update: (snap) => {
        snapshots.push(snap);
        if (snap.awaitingDecision && onDecision) {
          const next = decisions.shift() ?? 'cancel';
          const cb = onDecision;
          onDecision = undefined;
          queueMicrotask(() => cb(next));
        }
      },
      close: () => {},
      setHandlers: (h) => {
        onDecision = h.onQuorumDecision;
      },
    });
    return snapshots;
  };

  try {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/health')) {
        return new Response(
          JSON.stringify({ ok: true, aiConfigured: true, provider: 'ollama', model: 'qwen2.5-coder:7b' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      quorumCalls += 1;
      const body =
        JSON.stringify({
          type: 'done',
          model: 'qwen2.5-coder:7b',
          data: {
            approved: false,
            confidence: 42,
            rationale: 'Needs human co-sign',
            risks: ['Simulated risk'],
          },
        }) + '\n';
      return new Response(body, {
        status: 200,
        headers: { 'Content-Type': 'application/x-ndjson' },
      });
    }) as typeof fetch;

    // 1. Cancel prevents execute() from running
    clearLlmPresenceCache();
    let executed = 0;
    const cancelSnaps = makeUiHarness(['cancel']);
    const cancelRes = await invokeLlmWithInterposer({
      capability: 'explain',
      prompt: 'Test cancel',
      execute: async () => {
        executed += 1;
        return 'should-not-run';
      },
    });
    assert.equal(cancelRes.cancelled, true);
    assert.equal(executed, 0);
    assert.ok(cancelSnaps.some((s) => s.open && s.attachedTeamLabel?.includes('5D Story Explainer')));
    assert.equal(cancelRes.ticket.quorumState.status, 'cancelled');

    // 2. Retry then Approve invokes execute() with human_override
    clearLlmPresenceCache();
    quorumCalls = 0;
    const approveSnaps = makeUiHarness(['retry', 'approve']);
    const approveRes = await invokeLlmWithInterposer({
      capability: 'explain',
      prompt: 'Test retry then approve',
      execute: async ({ ticket }) => {
        executed += 1;
        return `ran:${ticket.quorumState.status}`;
      },
    });
    assert.equal(approveRes.cancelled, false);
    assert.equal(approveRes.value, 'ran:human_override');
    assert.equal(quorumCalls, 2);
    assert.equal(executed, 1);
    assert.ok(approveSnaps.some((s) => s.quorumState?.status === 'awaiting_human'));
    assert.equal(approveSnaps.at(-1)?.running, false);
  } finally {
    globalThis.fetch = origFetch;
    registerInterposerUiHost(null);
    clearLlmPresenceCache();
  }
});
