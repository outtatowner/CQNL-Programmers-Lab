/**
 * User Stories as an Annotation Superset for UML -> Studio 5D
 *
 * Humanist user stories carry three distinct epistemic layers that users often
 * fuse into a single sentence:
 *   - Datum   : raw observable inputs, sensor readings, counts, thresholds, events
 *   - Factum  : constructed/committed rules, invariants, state transitions, 6NF facts
 *   - Qualia  : humanist experiential specifics (feel, pacing, tone, visual/haptic character)
 *
 * This module deterministically separates those layers, detects compounded
 * (datum + factum) clauses, round-trips stories through the UML text DSL, builds
 * structured LLM prompts for `/api/mc5d/ai-assist`, and provides a clean
 * zero-network deterministic fallback when the local Ollama server is offline.
 */

import { CQNL_NATIVE_BINDINGS } from './cqnl_native';
import { getEsp32Profile, type Esp32BoardConfig } from './esp32s3';
import { compileAndTestHandler, type QtLispHandler } from './lisp_handlers';
import {
  normalizeAiAppBundle,
  type NormalizedAiAppBundle,
  type NormalizedAtom6nf,
} from './mc5d_block_modal';
import {
  clampWidgetToCircle,
  clampWidgetToScreen,
  getCatalogItem,
  type QtCanvasWidget,
  type QtElementClass,
} from './qt_wysiwyg';
import type { MaterializedUmlBundle, UmlModel } from './uml_to_scheme';

export interface UmlUserStoryAnnotation {
  id: string;
  /** Optional persona / actor (e.g. "player", "operator", "gardener"). */
  actor?: string;
  /** Optional target UML class ID (omitted for whole-model annotation). */
  targetClassId?: string;
  /** Optional target UML relation ID. */
  targetRelationId?: string;
  /** Raw humanist user story text. */
  text: string;
}

export interface CompoundedStoryClause {
  clause: string;
  datumHint: string;
  factumHint: string;
}

export interface FilteredStoryBreakdown {
  datum: string[];
  factum: string[];
  qualia: string[];
  compounded: CompoundedStoryClause[];
  suggestedPartIds: string[];
  suggestedQtClasses: string[];
}

export interface AggregatedStoryAnnotations extends FilteredStoryBreakdown {
  storyCount: number;
  compoundedCount: number;
  perStory: Array<{
    storyId: string;
    targetClassId?: string;
    targetRelationId?: string;
    actor?: string;
    breakdown: FilteredStoryBreakdown;
  }>;
}

const DATUM_RULES: Array<{ re: RegExp; label?: string; partId?: string; qtClass?: QtElementClass }> = [
  { re: /\b(?:potentiometer|pot|dial|knob|rotary|spin|turn(?:s|ing)?\s+the\s+dial|angle)\b/i, partId: 'potentiometer', qtClass: 'QDial' },
  { re: /\b(?:button|push[\s-]?button|switch|sw1|press(?:es|ed|ing)?|tap(?:s|ped|ping)?|click(?:s|ed|ing)?)\b/i, partId: 'push_button', qtClass: 'QPushButton' },
  { re: /\b(?:joystick|thumbstick|stick|d-pad|axis)\b/i, partId: 'joystick', qtClass: 'QSlider' },
  { re: /\b(?:temp|temperature|thermistor|ntc|dht\d*|bme\d*|bmp\d*|celsius|fahrenheit|heat|overheat|cold|warmth)\b/i, partId: 'thermistor_ntc', qtClass: 'QLCDNumber' },
  { re: /\b(?:light|lux|ldr|photoresistor|brightness|ambient|dark(?:ness)?|sunlight)\b/i, partId: 'photoresistor_ldr', qtClass: 'QProgressBar' },
  { re: /\b(?:ultrasonic|hc[\s-]?sr04|distance|range|proximity|sonar|cm|mm|near|closer)\b/i, partId: 'ultrasonic_hcsr04', qtClass: 'QLCDNumber' },
  { re: /\b(?:soil|moisture|humid(?:ity)?|water\s+level)\b/i, partId: 'potentiometer', qtClass: 'QProgressBar' },
  { re: /\b(?:slider|fader|drag|level)\b/i, qtClass: 'QSlider' },
  { re: /\b(?:sensor|reading|measure(?:s|ment|d)?|sample(?:s|d|ing)?|adc|pin|gpio|voltage|mv|snr|db|hz|rpm|freq(?:uency)?|signal|packet|frame|byte(?:s)?|rx|receive(?:s|d)?|input|event|tick|pulse|count(?:er)?)\b/i },
  { re: /\b(?:pass(?:es|ed|ing)?|exceed(?:s|ed)?|reach(?:es|ed)?|cross(?:es|ed)?|drop(?:s|ped)?|rise(?:s)?|fall(?:s)?|above|below|under|over|between|at\s+least|at\s+most|threshold|limit)\s*\d*/i },
  { re: /\b\d+(?:\.\d+)?\s*(?:°?c|°?f|db|hz|ms|s|sec|%|cm|mm|v|mv|b|bytes)?\b/i },
];

const FACTUM_RULES: Array<{ re: RegExp; partId?: string; qtClass?: QtElementClass }> = [
  { re: /\b(?:lock(?:s|ed|ing)?|unlock(?:s|ed)?|commit(?:s|ted)?|confirm(?:s|ed)?|accept(?:s|ed)?|reject(?:s|ed)?|deny|allow|defer|approve(?:s|d)?)\b/i },
  { re: /\b(?:save(?:s|d)?|store(?:s|d)?|persist(?:s|ed)?|record(?:s|ed)?|log(?:s|ged)?|archive(?:s|d)?|history|ledger|6nf|atom(?:s)?|tuple(?:s)?|disk|spiffs|littlefs)\b/i },
  { re: /\b(?:mark(?:s|ed)?|assign(?:s|ed)?|set(?:s)?|update(?:s|d)?|clear(?:s|ed)?|reset(?:s)?|toggle(?:s|d)?|increment(?:s|ed)?|decrement(?:s|ed)?|score|win(?:s|ner)?|draw|tie|turn|move)\b/i },
  { re: /\b(?:state|mode|fsm|transition(?:s|ed)?|enter(?:s|ed)?|switch(?:es|ed)?\s+to|phase|stage|arm(?:s|ed)?|disarm(?:s|ed)?|enable(?:s|d)?|disable(?:s|d)?|start(?:s|ed)?|stop(?:s|ped)?|pause(?:s|d)?|halt(?:s|ed)?)\b/i },
  { re: /\b(?:quorum|seal(?:s|ed)?|verify|verifies|verified|invariant|contract|guard(?:s|ed)?|enforce(?:s|d)?|prevent(?:s|ed)?|forbid(?:s)?|rule|must|never|always|cutoff|trip(?:s|ped)?|interlock)\b/i },
  { re: /\b(?:alarm|alert(?:s|ed)?|warn(?:s|ing)?|notify|notifies|beep(?:s|ed)?|buzzer|chime(?:s)?)\b/i, partId: 'active_buzzer' },
  { re: /\b(?:fan|motor|pump|relay|heater|actuator|servo|drive(?:s)?)\b/i },
  { re: /\b(?:send(?:s)?|emit(?:s|ted)?|publish(?:es|ed)?|broadcast(?:s)?|sync(?:s|ed)?|report(?:s|ed)?|compute(?:s|d)?|calculate(?:s|d)?|clamp(?:s|ed)?)\b/i },
  { re: /\b(?:rgb|led|indicator|beacon|status\s+light|lamp)\b/i, partId: 'rgb_led', qtClass: 'QLabel' },
];

const QUALIA_RULES: Array<{ re: RegExp; qtClass?: QtElementClass }> = [
  { re: /\b(?:feel(?:s|ing)?|tactile|clicky|weighted|analog|organic|physical)\b/i, qtClass: 'QDial' },
  { re: /\b(?:responsive|snappy|instant(?:ly)?|immediate(?:ly)?|zero[\s-]?lag|crisp|brisk|fluid|smooth(?:ly)?|continuous)\b/i },
  { re: /\b(?:calm(?:ing)?|quiet(?:ly)?|gentle|soft(?:ly)?|subtle|unobtrusive|serene|peace(?:ful)?|mind|soothing|relaxed)\b/i },
  { re: /\b(?:warm(?:ly|th)?|cool|cozy|inviting|friendly|human|humane|delight(?:ful)?|satisfying|playful|joy(?:ful)?|enjoyable|welcoming)\b/i },
  { re: /\b(?:glow(?:s|ing)?|shimmer(?:s|ing)?|pulse(?:s|ing)?|breath(?:e|es|ing)|amber|emerald|crimson|dim(?:ly)?|vivid|luminous|radiant)\b/i, qtClass: 'QProgressBar' },
  { re: /\b(?:glanceable|readable|legible|clear(?:ly)?|obvious|unmistakable|minimal(?:ist)?|focused|clean|scannable|effortless|intuitive|ergonomic|comfortable)\b/i, qtClass: 'QLCDNumber' },
  { re: /\b(?:reassuring|trust(?:worthy)?|confident|reliable|predictable|forgiving|safe|urgent|dramatic|tense|alerting|crisp\s+feedback|haptic)\b/i },
  { re: /\b(?:tone|mood|aesthetic|atmosphere|rhythm|cadence|pace|pacing|character|vibe|experience|humanist|story)\b/i },
];

const ACTUATOR_DISPLAY_WORDS: Array<{ re: RegExp; partId: string }> = [
  { re: /\b(?:7[\s-]?seg(?:ment)?|seven[\s-]?seg)\b/i, partId: 'seg7_display' },
  { re: /\b(?:led\s*bar|bargraph|bar\s+graph)\b/i, partId: 'led_bar' },
  { re: /\b(?:rgb|glow(?:s|ing)?|halo|ambient\s+led)\b/i, partId: 'rgb_led' },
  { re: /\b(?:lcd\s*1602|character\s+lcd|16x2)\b/i, partId: 'lcd1602_i2c' },
  { re: /\b(?:st7789|tft|screen|display)\b/i, partId: 'st7789_240' },
];

function uniqueStrings(items: string[], max = 14): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const cleaned = raw.trim().replace(/\s+/g, ' ');
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= max) break;
  }
  return out;
}

function stripUserStoryFrame(raw: string): { actor?: string; body: string } {
  const trimmed = raw.trim();
  const match = trimmed.match(/^as\s+(?:a|an|the)\s+([^,]+?),\s*(?:i\s+want\s+(?:to\s+)?)?(.+)$/i);
  if (match) {
    return { actor: match[1].trim(), body: match[2].trim() };
  }
  return { body: trimmed };
}

function splitIntoClauses(body: string): string[] {
  return body
    .split(/(?:[.!?;]+|\s+(?:so\s+that|in\s+order\s+to|because|while|whereas|and\s+then|before|after)\s+|,\s+(?:and|but|so|yet)\s+)/i)
    .map((s) => s.trim().replace(/^[,\-–—]+|[,\-–—]+$/g, '').trim())
    .filter((s) => s.length >= 4);
}

/**
 * Truncates text cleanly on a word boundary so tokens, words, and quotes are
 * never chopped in half. Drops dangling unmatched quotes/punctuation.
 */
export function truncateWordSafe(raw: string, maxLen: number): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (maxLen <= 0) return '';
  if (cleaned.length <= maxLen) return cleaned;
  const slice = cleaned.slice(0, maxLen);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLen * 0.45) ? slice.slice(0, lastSpace) : slice;
  let out = cut.replace(/[,;:.\-–—(\s]+$/g, '').trim();
  // Drop an unbalanced trailing double quote so generated C++/JSON/Lisp stays crisp.
  const quoteCount = (out.match(/"/g) ?? []).length;
  if (quoteCount % 2 === 1) {
    out = out.replace(/"[^"]*$/, '').trim() || out.replace(/"/g, '').trim();
  }
  return out;
}

function extractMatchedSnippet(clause: string, re: RegExp): string {
  const cleaned = clause.trim().replace(/\s+/g, ' ');
  const m = cleaned.match(re);
  if (!m || m.index === undefined) return truncateWordSafe(cleaned, 56);
  const maxWin = 72;
  let start = Math.max(0, m.index - 18);
  let end = Math.min(cleaned.length, m.index + m[0].length + 28);

  // Snap start backward to a word boundary (never cut mid-word).
  while (start > 0 && /[A-Za-z0-9_"']/.test(cleaned[start - 1])) {
    start -= 1;
  }
  // Snap end forward to a word boundary.
  while (end < cleaned.length && /[A-Za-z0-9_"']/.test(cleaned[end])) {
    end += 1;
  }
  // If snippet is still huge, keep the matched word centered and trim on word boundaries.
  let frag = cleaned.slice(start, end).trim();
  if (frag.length > maxWin) {
    frag = truncateWordSafe(frag, maxWin);
  }
  // Strip unbalanced outer quotes so we never leave `e" so...` or `tic-t`.
  const qCount = (frag.match(/"/g) ?? []).length;
  if (qCount % 2 === 1) {
    frag = frag.replace(/^"|"$/g, '');
  }
  return frag.replace(/^[,.;:\s]+|[,.;:\s]+$/g, '').trim();
}

/**
 * Pure deterministic lexical/clause filter that decomposes a single humanist
 * user story into Datum (observable), Factum (committed rule/state), and
 * Qualia (experiential intent), flagging clauses that compound Datum + Factum.
 */
export function parseStoryIntoDatumFactumQualia(
  story: UmlUserStoryAnnotation
): FilteredStoryBreakdown {
  const { body } = stripUserStoryFrame(story.text);
  const clauses = splitIntoClauses(body);
  const effectiveClauses = clauses.length > 0 ? clauses : [body];

  const datum: string[] = [];
  const factum: string[] = [];
  const qualia: string[] = [];
  const compounded: CompoundedStoryClause[] = [];
  const partIds: string[] = [];
  const qtClasses: string[] = [];

  for (const clause of effectiveClauses) {
    const datumHits = DATUM_RULES.filter((r) => r.re.test(clause));
    const factumHits = FACTUM_RULES.filter((r) => r.re.test(clause));
    const qualiaHits = QUALIA_RULES.filter((r) => r.re.test(clause));

    for (const h of datumHits) {
      if (h.partId) partIds.push(h.partId);
      if (h.qtClass) qtClasses.push(h.qtClass);
    }
    for (const h of factumHits) {
      if (h.partId) partIds.push(h.partId);
      if (h.qtClass) qtClasses.push(h.qtClass);
    }
    for (const h of qualiaHits) {
      if (h.qtClass) qtClasses.push(h.qtClass);
    }

    const hasDatum = datumHits.length > 0;
    const hasFactum = factumHits.length > 0;
    const hasQualia = qualiaHits.length > 0;

    if (hasDatum && hasFactum) {
      const datumHint = extractMatchedSnippet(clause, datumHits[0].re);
      const factumHint = extractMatchedSnippet(clause, factumHits[0].re);
      compounded.push({
        clause,
        datumHint,
        factumHint,
      });
      datum.push(datumHint);
      factum.push(factumHint);
    } else if (hasDatum) {
      datum.push(clause);
    } else if (hasFactum) {
      factum.push(clause);
    }

    if (hasQualia) {
      if (!hasDatum && !hasFactum) {
        qualia.push(clause);
      } else {
        qualia.push(extractMatchedSnippet(clause, qualiaHits[0].re));
      }
    }

    // If a clause carried none of the lexical signals, keep it as humanist qualia intent
    // rather than silently discarding user-authored context.
    if (!hasDatum && !hasFactum && !hasQualia && clause.length >= 6) {
      qualia.push(clause);
    }
  }

  for (const act of ACTUATOR_DISPLAY_WORDS) {
    if (act.re.test(body)) partIds.push(act.partId);
  }

  // Only keep partIds that genuinely exist in CQNL_NATIVE_BINDINGS
  const validPartSet = new Set(CQNL_NATIVE_BINDINGS.map((b) => b.partId));
  const filteredParts = uniqueStrings(
    partIds.filter((id) => validPartSet.has(id)),
    6
  );

  return {
    datum: uniqueStrings(datum, 10),
    factum: uniqueStrings(factum, 10),
    qualia: uniqueStrings(qualia, 10),
    compounded,
    suggestedPartIds: filteredParts,
    suggestedQtClasses: uniqueStrings(qtClasses, 6),
  };
}

/**
 * Aggregates all user story annotations on a UML model into a unified,
 * deduplicated Datum / Factum / Qualia brief for LLM prompting and fallback synthesis.
 */
export function aggregateUmlUserStories(
  stories: ReadonlyArray<UmlUserStoryAnnotation>
): AggregatedStoryAnnotations {
  const perStory = stories.map((story) => {
    const inferredActor = story.actor?.trim() || stripUserStoryFrame(story.text).actor;
    return {
      storyId: story.id,
      targetClassId: story.targetClassId,
      targetRelationId: story.targetRelationId,
      actor: inferredActor,
      breakdown: parseStoryIntoDatumFactumQualia(story),
    };
  });

  const datum = uniqueStrings(perStory.flatMap((p) => p.breakdown.datum), 16);
  const factum = uniqueStrings(perStory.flatMap((p) => p.breakdown.factum), 16);
  const qualia = uniqueStrings(perStory.flatMap((p) => p.breakdown.qualia), 16);
  const compounded = perStory.flatMap((p) => p.breakdown.compounded);
  const suggestedPartIds = uniqueStrings(perStory.flatMap((p) => p.breakdown.suggestedPartIds), 6);
  const suggestedQtClasses = uniqueStrings(perStory.flatMap((p) => p.breakdown.suggestedQtClasses), 6);

  return {
    datum,
    factum,
    qualia,
    compounded,
    suggestedPartIds,
    suggestedQtClasses,
    storyCount: stories.length,
    compoundedCount: compounded.length,
    perStory,
  };
}

function escapeDslQuoted(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

function unescapeDslQuoted(raw: string): string {
  return raw.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
}

/**
 * Serializes user story annotations as PlantUML-compatible `story` DSL lines.
 * Supports whole-model, `@ClassName`, `->relId`, and `[actor="..."]` qualifiers.
 */
export function formatStoriesAsDslLines(
  stories: ReadonlyArray<UmlUserStoryAnnotation>,
  classNameById: ReadonlyMap<string, string>
): string[] {
  const lines: string[] = [];
  for (const s of stories) {
    const text = s.text.trim();
    if (!text) continue;
    let target = '';
    if (s.targetClassId) {
      const name = classNameById.get(s.targetClassId);
      if (name) target = ` @${name}`;
    } else if (s.targetRelationId) {
      target = ` ->${s.targetRelationId}`;
    }
    const actor = s.actor?.trim() ? ` [actor="${escapeDslQuoted(s.actor.trim())}"]` : '';
    lines.push(`story${target}${actor} "${escapeDslQuoted(text)}"`);
  }
  return lines;
}

/**
 * Parses a single `story ... "..."` DSL line back into a `UmlUserStoryAnnotation`.
 */
export function parseStoryDslLine(
  line: string,
  index: number,
  classIdByName: ReadonlyMap<string, string>
): UmlUserStoryAnnotation | null {
  const match = line.match(
    /^story(?:\s+@([A-Za-z_][A-Za-z0-9_]*)|\s+->([A-Za-z0-9_]+))?(?:\s+\[actor="((?:\\.|[^"\\])*)"\])?\s+"((?:\\.|[^"\\])*)"$/
  );
  if (!match) return null;
  const targetClassName = match[1];
  const targetRelationId = match[2];
  const actor = match[3] ? unescapeDslQuoted(match[3]) : undefined;
  const text = unescapeDslQuoted(match[4]).trim();
  if (!text) return null;

  return {
    id: `story_dsl_${index + 1}`,
    actor,
    targetClassId: targetClassName ? classIdByName.get(targetClassName) : undefined,
    targetRelationId: targetRelationId || undefined,
    text,
  };
}

/**
 * Builds a structured LLM prompt for `/api/mc5d/ai-assist` (`mode: 'idea'`)
 * that explicitly separates Datum, Factum, Qualia, and compounded clauses.
 */
export function buildUserStoryLlmPrompt(
  model: UmlModel,
  stories: ReadonlyArray<UmlUserStoryAnnotation>,
  aggregated: AggregatedStoryAnnotations
): string {
  const classSummary = model.classes
    .map(
      (c) =>
        `- ${c.name} <<${c.stereotype}>> attrs=[${c.attributes.map((a) => `${a.name}:${a.type}=${a.initialValue}`).join(', ')}] ops=[${c.operations.map((o) => o.name).join(', ')}] inv=[${c.invariants.join('; ')}]`
    )
    .join('\n');

  const relSummary = model.relations
    .map((r) => {
      const from = model.classes.find((c) => c.id === r.fromId)?.name ?? r.fromId;
      const to = model.classes.find((c) => c.id === r.toId)?.name ?? r.toId;
      return `- ${from} --(${r.kind}: ${r.label})--> ${to}`;
    })
    .join('\n');

  const classById = new Map(model.classes.map((c) => [c.id, c.name]));
  const rawStories = stories
    .map((s) => {
      const scope = s.targetClassId ? `@${classById.get(s.targetClassId) ?? s.targetClassId}` : s.targetRelationId ? `->${s.targetRelationId}` : '@model';
      return `- [${scope}${s.actor ? ` · ${s.actor}` : ''}] ${s.text}`;
    })
    .join('\n');

  const compoundedLines =
    aggregated.compounded.length > 0
      ? aggregated.compounded
          .map((c) => `- "${c.clause}" => SPLIT datum="${c.datumHint}" | factum="${c.factumHint}"`)
          .join('\n')
      : '- (none detected)';

  return [
    `Materialize UML model "${model.name}" into an ESP32 CQNL/EBBE/4dOS Studio 5D application.`,
    `Separate the user story superset strictly into hardware/inputs (DATUM), rules/logic/6NF (FACTUM), and humanist UI feel/copy/feedback (QUALIA).`,
    ``,
    `UML CLASSES:\n${classSummary || '- (empty)'}`,
    relSummary ? `\nUML RELATIONS:\n${relSummary}` : '',
    `\nRAW USER STORIES (${stories.length}):\n${rawStories || '- (none)'}`,
    `\nDATUM (raw observable inputs -> bind to sensors/partId/input widgets/thresholds):\n${aggregated.datum.map((d) => `- ${d}`).join('\n') || '- (none)'}`,
    `\nFACTUM (committed rules/invariants -> compile to Lisp loop, handlers, and 6NF atoms):\n${aggregated.factum.map((f) => `- ${f}`).join('\n') || '- (none)'}`,
    `\nQUALIA (humanist feel, tone, pacing, visual/haptic character -> guide widget choice, labels, and feedback):\n${aggregated.qualia.map((q) => `- ${q}`).join('\n') || '- (none)'}`,
    `\nCOMPOUNDED CLAUSES (datum & factum fused together — separate cleanly):\n${compoundedLines}`,
    aggregated.suggestedPartIds.length > 0
      ? `\nSUGGESTED NATIVE PARTS: ${aggregated.suggestedPartIds.join(', ')}`
      : '',
    `\nRULES: Use only valid CQNL native partIds when binding sensors/displays. Ensure lispLoop and every handler rawExpr compile cleanly with integer arithmetic and (emit ...). Preserve humanist qualia in widget labels and summary.`,
  ]
    .filter((s) => s !== undefined)
    .join('\n');
}

function buildStoryProvenanceHeader(
  aggregated: AggregatedStoryAnnotations,
  source: 'llm' | 'fallback',
  modelLabel?: string
): string {
  const lines = [
    `; --- User Story Superset (${source === 'llm' ? `LLM: ${modelLabel || 'local'}` : 'Deterministic Fallback'}) ---`,
    `; Stories: ${aggregated.storyCount} · Compounded splits: ${aggregated.compoundedCount}`,
  ];
  if (aggregated.datum.length > 0) {
    lines.push(`; DATUM: ${truncateWordSafe(aggregated.datum.slice(0, 3).join(' | '), 140)}`);
  }
  if (aggregated.factum.length > 0) {
    lines.push(`; FACTUM: ${truncateWordSafe(aggregated.factum.slice(0, 3).join(' | '), 140)}`);
  }
  if (aggregated.qualia.length > 0) {
    lines.push(`; QUALIA: ${truncateWordSafe(aggregated.qualia.slice(0, 3).join(' | '), 140)}`);
  }
  return lines.join('\n');
}

function sanitizeIdent(raw: string, fallback: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/^_+|_+$/g, '').slice(0, 24) || fallback;
}

/**
 * Merges an AI-generated (or deterministically synthesized) app bundle onto a
 * base `MaterializedUmlBundle`, keeping the compiled EPOC 44:16:4 specialists
 * and UML VM proof intact.
 */
export function applyEnrichedBundleToMaterialized(
  base: MaterializedUmlBundle,
  enriched: NormalizedAiAppBundle,
  aggregated: AggregatedStoryAnnotations,
  source: 'llm' | 'fallback',
  modelLabel?: string
): MaterializedUmlBundle {
  const header = buildStoryProvenanceHeader(aggregated, source, modelLabel);
  const mergedWidgets = enriched.widgets.length > 0 ? enriched.widgets : base.widgets;
  const lispParts = [header, base.lispCode];
  const baseTrim = base.lispCode.trim();
  const extraTrim = (enriched.lispLoop ?? '').trim();
  const isDuplicateLoop =
    !extraTrim ||
    extraTrim === baseTrim ||
    baseTrim.includes(extraTrim) ||
    extraTrim.includes(baseTrim) ||
    extraTrim.includes('; --- User Story Superset');
  if (!isDuplicateLoop) {
    lispParts.push('', `; Enriched story logic loop`, extraTrim);
  }

  return {
    ...base,
    appName: enriched.appName || base.appName,
    widgets: mergedWidgets,
    lispCode: lispParts.join('\n'),
    handlers: enriched.handlers,
    atoms6nf: enriched.atoms6nf,
    storyAnnotations: aggregated,
    enrichmentSource: source,
    enrichmentModel: source === 'llm' ? modelLabel || 'ollama' : 'deterministic-fallback',
    enrichmentSummary: enriched.summary,
  };
}

/**
 * Pure deterministic fallback used when the local Ollama endpoint is offline.
 * Still honors Datum -> native sensors/widgets, Factum -> handlers/6NF atoms,
 * and Qualia -> humanist UI copy & Lisp provenance comments.
 */
export function synthesizeFallbackFromStories(
  model: UmlModel,
  base: MaterializedUmlBundle,
  aggregated: AggregatedStoryAnnotations,
  config: Esp32BoardConfig
): MaterializedUmlBundle {
  const metaScreen = getEsp32Profile(config.profile);
  const screenW = metaScreen.hasScreen ? metaScreen.width : 240;
  const screenH = metaScreen.hasScreen ? metaScreen.height : 240;

  const widgets: QtCanvasWidget[] = [];
  const usedPartIds = new Set<string>();

  const isBoardGame = /tic[\s-]?tac|board\s*game|connect\s*4|checkers/i.test(
    `${model.name} ${model.description} ${aggregated.datum.join(' ')} ${aggregated.factum.join(' ')}`
  );

  // 1. Bind domain-specific widgets (board game vs sensor hardware)
  if (isBoardGame && widgets.length === 0) {
    const cellDial: QtCanvasWidget = {
      id: 'qt_cell_dial',
      qtClass: 'QDial',
      label: 'Cell 0-8',
      value: '0',
      x: 12,
      y: 44,
      w: Math.min(84, Math.round(screenW * 0.36)),
      h: 64,
      action: '(emit 0)',
      color: 'amber',
    };
    const placeBtn: QtCanvasWidget = {
      id: 'qt_place_btn',
      qtClass: 'QPushButton',
      label: 'Place X/O',
      value: 'Place',
      x: Math.min(screenW - 110, Math.round(screenW * 0.48)),
      y: 44,
      w: Math.min(104, Math.round(screenW * 0.44)),
      h: 36,
      action: '(emit 1)',
      color: 'emerald',
    };
    const resetBtn: QtCanvasWidget = {
      id: 'qt_reset_btn',
      qtClass: 'QPushButton',
      label: 'Reset Board',
      value: 'Reset',
      x: Math.min(screenW - 110, Math.round(screenW * 0.48)),
      y: 86,
      w: Math.min(104, Math.round(screenW * 0.44)),
      h: 34,
      action: '(emit 0)',
      color: 'rose',
    };
    const boardLbl: QtCanvasWidget = {
      id: 'qt_board_lbl',
      qtClass: 'QLabel',
      label: 'Board',
      value: '. . . | . . . | . . .',
      x: 12,
      y: Math.min(screenH - 64, 130),
      w: Math.min(216, screenW - 24),
      h: 52,
      action: '(emit 0)',
      color: 'sky',
    };
    for (const w of [cellDial, placeBtn, resetBtn, boardLbl]) {
      widgets.push(
        metaScreen.hasScreen
          ? metaScreen.shape === 'round'
            ? clampWidgetToCircle(w, screenW)
            : clampWidgetToScreen(w, screenW, screenH)
          : w
      );
    }
  } else {
    const candidates = aggregated.suggestedPartIds.slice(0, 4);
    candidates.forEach((partId, idx) => {
      const binding = CQNL_NATIVE_BINDINGS.find((b) => b.partId === partId);
      if (!binding || usedPartIds.has(binding.partId)) return;
      usedPartIds.add(binding.partId);
      const meta = getCatalogItem(binding.qtClass);
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const rawWidget: QtCanvasWidget = {
        id: `${binding.hwKind === 'sensor' ? 'sns' : 'hw'}_story_${idx + 1}`,
        qtClass: binding.qtClass,
        label: binding.defaultLabel,
        value: binding.defaultValue,
        x: 10 + col * Math.max(96, Math.round(screenW * 0.48)),
        y: 44 + row * 68,
        w: Math.min(108, Math.max(68, Math.round(screenW * 0.42))),
        h: binding.qtClass === 'QDial' ? 60 : 42,
        action: binding.hwKind === 'sensor' ? '(emit 1)' : '(emit 42)',
        color: meta.defaultColor,
        partId: binding.partId,
        hwInterface: binding.hwInterface,
        pins: [...binding.defaultPins],
        unit: binding.unit,
      };
      const fitted = metaScreen.hasScreen
        ? metaScreen.shape === 'round'
          ? clampWidgetToCircle(rawWidget, screenW)
          : clampWidgetToScreen(rawWidget, screenW, screenH)
        : rawWidget;
      widgets.push(fitted);
    });
  }

  // 2. Humanist Qualia header label
  const qualiaBadgeText = isBoardGame
    ? 'Turn: X'
    : aggregated.qualia.length > 0
      ? truncateWordSafe(aggregated.qualia[0], 26)
      : truncateWordSafe(model.name, 20);
  const headerWidget: QtCanvasWidget = {
    id: 'qt_story_hdr',
    qtClass: 'QLabel',
    label: truncateWordSafe(model.name, 20),
    value: qualiaBadgeText,
    x: 10,
    y: 8,
    w: Math.min(220, screenW - 20),
    h: 28,
    action: '(emit 1)',
    color: 'sky',
  };
  widgets.unshift(
    metaScreen.hasScreen
      ? metaScreen.shape === 'round'
        ? clampWidgetToCircle(headerWidget, screenW)
        : clampWidgetToScreen(headerWidget, screenW, screenH)
      : headerWidget
  );

  // 3. Ensure at least one interactive control/readout if no native parts were matched
  if (widgets.length < 2) {
    const firstClass = model.classes[0];
    const fallbackWidget: QtCanvasWidget = {
      id: 'qt_story_readout',
      qtClass: (aggregated.suggestedQtClasses[0] as QtElementClass) || 'QLCDNumber',
      label: truncateWordSafe(firstClass?.name || 'Status', 16),
      value: base.compiled.vmOutput[0] ?? '1',
      x: 10,
      y: 48,
      w: Math.min(116, screenW - 20),
      h: 44,
      action: '(emit 1)',
      color: 'emerald',
    };
    widgets.push(
      metaScreen.hasScreen
        ? metaScreen.shape === 'round'
          ? clampWidgetToCircle(fallbackWidget, screenW)
          : clampWidgetToScreen(fallbackWidget, screenW, screenH)
        : fallbackWidget
    );
  }

  // 4. Factum-driven handlers with semantic FSM state names (never truncated word fragments)
  const deriveTargetState = (rule: string, idx: number): string => {
    const lower = rule.toLowerCase();
    if (/\b(win|winner|draw|victory)\b/.test(lower)) return 'GAME_OVER';
    if (/\b(reset|clear|restart|idle)\b/.test(lower)) return 'IDLE';
    if (/\b(fault|error|invalid|clamp|deny)\b/.test(lower)) return 'FAULT_SAFE';
    if (/\b(place|move|turn|next)\b/.test(lower)) return idx % 2 === 0 ? 'PLAYER_O' : 'PLAYER_X';
    if (/\b(commit|confirm|lock|save|store|persist|6nf)\b/.test(lower)) return 'COMMITTED';
    if (/\b(alert|alarm|warn|buzz)\b/.test(lower)) return 'ALERT';
    if (/\b(display|show|render|indicator|led|glow)\b/.test(lower)) return 'DISPLAY_READY';
    return idx === 0 ? 'ACTIVE' : idx === 1 ? 'COMMITTED' : `STATE_${idx + 1}`;
  };

  const handlers: QtLispHandler[] = [];
  if (isBoardGame) {
    const gameEdges: Array<{
      id: string;
      widgetId: string;
      event: QtLispHandler['event'];
      label: string;
      fromState: string;
      targetState: string;
      rawExpr: string;
    }> = [
      { id: 'story_h_1', widgetId: 'qt_cell_dial', event: 'onChange', label: 'Select Cell 0-8', fromState: 'PLAYER_X', targetState: 'CELL_SELECTED', rawExpr: '(emit 0)' },
      { id: 'story_h_2', widgetId: 'qt_place_btn', event: 'onClick', label: 'Place Mark & Swap Turn', fromState: 'CELL_SELECTED', targetState: 'PLAYER_O', rawExpr: '(emit 1)' },
      { id: 'story_h_3', widgetId: 'qt_reset_btn', event: 'onClick', label: 'Reset Board', fromState: 'PLAYER_O', targetState: 'PLAYER_X', rawExpr: '(emit 0)' },
    ];
    for (const ge of gameEdges) {
      const h: QtLispHandler = {
        id: ge.id,
        widgetId: ge.widgetId,
        event: ge.event,
        label: ge.label,
        fromState: ge.fromState,
        targetState: ge.targetState,
        guardExpr: '1',
        blocks: [{ id: `${ge.id}_b0`, kind: 'raw_lisp', rawExpr: ge.rawExpr }],
      };
      if (compileAndTestHandler(h).errors.length === 0) handlers.push(h);
    }
  } else {
    const primaryWidget = widgets.find((w) => w.partId) ?? widgets[1] ?? widgets[0];
    const factumItems = aggregated.factum.slice(0, 3);
    const rulesToEmit = factumItems.length > 0 ? factumItems : [`Enforce ${model.name} contract`];
    const entitySlug = sanitizeIdent(model.name, 'uml_app');

    rulesToEmit.forEach((rule, idx) => {
      const hid = `story_h_${idx + 1}`;
      const event =
        primaryWidget.qtClass === 'QPushButton'
          ? 'onClick'
          : primaryWidget.qtClass === 'QDial' || primaryWidget.qtClass === 'QSlider'
            ? 'onChange'
            : 'onTick';
      const targetState = deriveTargetState(rule, idx);
      const h: QtLispHandler = {
        id: hid,
        widgetId: primaryWidget.id,
        event,
        label: truncateWordSafe(rule, 32),
        fromState: idx === 0 ? 'IDLE' : 'ACTIVE',
        targetState,
        guardExpr: '1',
        blocks: [
          { id: `${hid}_b0`, kind: 'raw_lisp', rawExpr: `(emit ${idx + 1})` },
          {
            id: `${hid}_db`,
            kind: 'db_put',
            entityType: 'factum',
            entityId: entitySlug,
            attr: `rule_${idx + 1}`,
            value: truncateWordSafe(rule, 48).replace(/"/g, "'"),
          },
        ],
      };
      if (compileAndTestHandler(h).errors.length === 0) {
        handlers.push(h);
      }
    });
  }

  // 5. 6NF atoms capturing Datum, Factum, and Qualia provenance (word-boundary safe)
  const atoms6nf: NormalizedAtom6nf[] = [];
  const entityId = sanitizeIdent(model.name, 'uml_app');
  if (isBoardGame && aggregated.datum.length === 0) {
    atoms6nf.push(
      { entityType: 'game', entityId, attr: 'selected_cell', value: '0', valueType: 'int' },
      { entityType: 'game', entityId, attr: 'active_turn', value: 'X', valueType: 'text' },
      { entityType: 'game', entityId, attr: 'moves_count', value: '0', valueType: 'int' },
      { entityType: 'game', entityId, attr: 'winner', value: 'NONE', valueType: 'text' }
    );
  } else {
    aggregated.datum.slice(0, 3).forEach((d, i) => {
      atoms6nf.push({
        entityType: 'datum',
        entityId,
        attr: `input_${i + 1}`,
        value: truncateWordSafe(d, 56),
        valueType: 'text',
      });
    });
    aggregated.factum.slice(0, 3).forEach((f, i) => {
      atoms6nf.push({
        entityType: 'factum',
        entityId,
        attr: `rule_${i + 1}`,
        value: truncateWordSafe(f, 56),
        valueType: 'text',
      });
    });
    aggregated.qualia.slice(0, 2).forEach((q, i) => {
      atoms6nf.push({
        entityType: 'qualia',
        entityId,
        attr: `feel_${i + 1}`,
        value: truncateWordSafe(q, 56),
        valueType: 'text',
      });
    });
  }

  const normalized: NormalizedAiAppBundle = normalizeAiAppBundle(
    {
      appName: model.name,
      summary: `Deterministic fallback from ${aggregated.storyCount} user stor${aggregated.storyCount === 1 ? 'y' : 'ies'} (${aggregated.datum.length} datum, ${aggregated.factum.length} factum, ${aggregated.qualia.length} qualia).`,
      lispLoop: isBoardGame
        ? `(define cell 0)\n(define turn 1)\n(define moves 0)\n(emit moves)`
        : '',
      widgets: [],
      handlers: [],
      atoms6nf,
    },
    config.profile
  );

  // Preserve our exact clamped widgets & validated handlers
  return applyEnrichedBundleToMaterialized(
    base,
    {
      ...normalized,
      widgets,
      handlers,
      atoms6nf,
    },
    aggregated,
    'fallback'
  );
}
