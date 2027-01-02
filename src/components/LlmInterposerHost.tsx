/**
 * Global LLM Interposer Progress Modal Host.
 * Mounted once at the App root so EVERY LLM-facing function across Studio 5D,
 * BlockInternalsModal, UmlSchemeStudio, QtWysiwygEditor, and VoxelMinecraftIdePanel
 * automatically displays the live progress modal, attached team/member badge,
 * and interactive Human-AI Quorum Gate controls.
 */

import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_STAGE_STEPS,
  createIdleInterposerSnapshot,
  registerInterposerUiHost,
  type InterposerModalSnapshot,
  type QuorumDecision,
} from '../engine/llm_interposer';
import { PipelineProgressModal } from './PipelineProgressModal';

export function LlmInterposerHost() {
  const [snap, setSnap] = useState<InterposerModalSnapshot>(() => createIdleInterposerSnapshot());
  const handlersRef = useRef<{
    onStop?: () => void;
    onQuorumDecision?: (decision: QuorumDecision) => void;
  }>({});

  useEffect(() => {
    registerInterposerUiHost({
      update: (next) => setSnap(next),
      close: () => setSnap((prev) => ({ ...prev, open: false, awaitingDecision: false })),
      setHandlers: (handlers) => {
        handlersRef.current = handlers;
      },
    });
    return () => {
      registerInterposerUiHost(null);
    };
  }, []);

  if (!snap.open) return null;

  return (
    <PipelineProgressModal
      open={snap.open}
      running={snap.running}
      title={snap.title}
      idea={snap.idea}
      chip={snap.chip}
      profile={snap.profile}
      modelLabel={snap.modelLabel}
      stageSteps={DEFAULT_STAGE_STEPS}
      exactStages={true}
      stages={snap.stages}
      thinkingLog={snap.thinkingLog}
      tokenLog={snap.tokenLog}
      stepTuningRecords={snap.stepTuningRecords}
      startedAtMs={snap.startedAtMs}
      error={snap.error}
      quorumState={snap.quorumState}
      attachedTeamLabel={snap.attachedTeamLabel}
      awaitingDecision={snap.awaitingDecision}
      onQuorumDecision={(decision) => handlersRef.current.onQuorumDecision?.(decision)}
      onStop={() => handlersRef.current.onStop?.()}
      onClose={() => {
        if (snap.awaitingDecision) {
          handlersRef.current.onQuorumDecision?.('cancel');
        } else if (snap.running) {
          handlersRef.current.onStop?.();
        }
        setSnap((prev) => ({ ...prev, open: false, awaitingDecision: false }));
      }}
    />
  );
}
