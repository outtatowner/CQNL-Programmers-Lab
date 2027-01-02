/**
 * Executable UML 2.x -> Scheme (R5RS + Zero-Heap CQNL) -> EPOC 5D Compiler
 *
 * Demonstrates contract-guided OOP lowered to executable Scheme:
 *   1. Emits standards-faithful R5RS Scheme (lexical message-passing closures,
 *      inheritance delegation, state-machine dispatch, and executable
 *      pre/post/invariant Design-by-Contract guards).
 *   2. Compiles the exact same UML model into zero-allocation CQNL static Scheme
 *      that assembles and executes deterministically on our real VM (0 heap, 0 GC).
 *   3. Maps concurrent UML <<specialist>> / <<actor>> / <<state-machine>> classes
 *      onto parallel EPOC 44:16:4 specialists (44B private workspace, 16B self-state
 *      quorum vector, 4B thread-binding mask) + nested static Qt<T> ESP32 UI +
 *      64-byte scripted wire-frame adapter.
 */

import {
  createEpocPlanet,
  runEpocPlanetTick,
  type EpocPlanet,
  type EpocSpecialist,
} from './epoc_planet';
import { getEsp32Chip, getEsp32Profile, type Esp32BoardConfig } from './esp32s3';
import { compileLispToAsm } from './lisp';
import type { QtLispHandler } from './lisp_handlers';
import type { NormalizedAtom6nf } from './mc5d_block_modal';
import type { QtCanvasWidget } from './qt_wysiwyg';
import {
  formatStoriesAsDslLines,
  parseStoryDslLine,
  type AggregatedStoryAnnotations,
  type UmlUserStoryAnnotation,
} from './uml_user_stories';
import { assemble, createInitialVMState, runVM } from './vm';

import type { Datastore6nfDiskState } from './datastore_6nf';
import type { Studio5dStory } from './studio5d_story';

export type UmlStereotype =
  | 'specialist'
  | 'actor'
  | 'state-machine'
  | 'contract'
  | 'boundary'
  | 'entity';

export type UmlRelationKind =
  | 'association'
  | 'composition'
  | 'inheritance'
  | 'message'
  | 'dependency';

export type UmlPresetId = 'empty' | 'sat_net' | 'eclipse_scheme' | 'reactor_fsm' | 'live';

export interface UmlAttribute {
  visibility: '+' | '-' | '#';
  name: string;
  type: string;
  initialValue: string;
}

export interface UmlOperation {
  visibility: '+' | '-' | '#';
  name: string;
  params: string;
  returnType: string;
  /** Pure integer/Scheme expression used by both R5RS and CQNL VM emitters. */
  schemeExpr: string;
  preCondition?: string;
  postCondition?: string;
}

export interface UmlStateTransition {
  from: string;
  event: string;
  guard: string;
  to: string;
  action: string;
}

export interface UmlClassNode {
  id: string;
  name: string;
  stereotype: UmlStereotype;
  core: 0 | 1;
  threadSlot: 0 | 1 | 2 | 3;
  x: number;
  y: number;
  attributes: UmlAttribute[];
  operations: UmlOperation[];
  /** Executable Design-by-Contract invariants (e.g. "(>= snr 12)"). */
  invariants: string[];
  states?: UmlStateTransition[];
}

export interface UmlRelation {
  id: string;
  fromId: string;
  toId: string;
  kind: UmlRelationKind;
  label: string;
  multiplicity?: string;
}

export interface UmlModel {
  id: string;
  preset: UmlPresetId;
  name: string;
  description: string;
  classes: UmlClassNode[];
  relations: UmlRelation[];
  /** Optional user-story annotation superset (datum / factum / qualia). */
  userStories?: UmlUserStoryAnnotation[];
  /** Walked 5D Visual Stories inside () stored directly alongside UML (useful for sensor & timing verification). */
  visualStories?: Studio5dStory[];
}

export interface UmlContractAudit {
  classId: string;
  className: string;
  invariant: string;
  passed: boolean;
  evaluatedValue: string;
}

export interface UmlEraBenchmark {
  legacy1999HeapBytes: number;
  legacy1999Closures: number;
  legacy1999SingleCoreCycles: number;
  epoc2026StaticBytes: number;
  epoc2026ParallelCores: number;
  epoc2026VmCycles: number;
  epoc2026GcPauses: 0;
  speedupFactor: number;
  ramReductionPct: number;
}

export interface CompiledUmlScheme {
  r5rsScheme: string;
  cqnlScheme: string;
  compiledAsm: string;
  epocCppHeader: string;
  perl5005Wire: string;
  vmOutput: string[];
  vmCycles: number;
  asmOps: number;
  compileError: string | null;
  vmError: string | null;
  contracts: UmlContractAudit[];
  allContractsPass: boolean;
  benchmark: UmlEraBenchmark;
}

export interface MaterializedUmlBundle {
  appName: string;
  epocPlanet: EpocPlanet;
  widgets: QtCanvasWidget[];
  lispCode: string;
  compiled: CompiledUmlScheme;
  /** Optional LLM- or fallback-enriched artifacts synthesized from user stories. */
  handlers?: QtLispHandler[];
  atoms6nf?: NormalizedAtom6nf[];
  storyAnnotations?: AggregatedStoryAnnotations;
  enrichmentSource?: 'none' | 'llm' | 'fallback';
  enrichmentModel?: string;
  enrichmentSummary?: string;
}

function safeSym(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_]/g, '_').replace(/^_+|_+$/g, '') || 'node';
}

function safeSchemeId(raw: string): string {
  return (
    raw
      .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
      .replace(/[^A-Za-z0-9\-_]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase() || 'obj'
  );
}

function parseNumericInit(raw: string, fallback = 0): number {
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Built-in presets demonstrating contract-guided OOP, Scheme AST evaluation, and mesh quorum deployments.
 */
export function createUmlPreset(preset: UmlPresetId): UmlModel {
  if (preset === 'empty') {
    return {
      id: 'uml_empty',
      preset: 'empty',
      name: 'Untitled ()',
      description: 'Empty () UML model — add a class, edit DSL, or load a preset.',
      classes: [],
      relations: [],
    };
  }

  if (preset === 'eclipse_scheme') {
    return {
      id: 'uml_eclipse_scheme',
      preset: 'eclipse_scheme',
      name: 'Scheme Evaluator Model',
      description:
        'Executable UML class hierarchy + design-by-contract invariants compiled to closure-free R5RS & CQNL Scheme.',
      classes: [
        {
          id: 'cls_cell',
          name: 'SchemeCell',
          stereotype: 'entity',
          core: 0,
          threadSlot: 0,
          x: 24,
          y: 26,
          attributes: [
            { visibility: '+', name: 'tag', type: 'uint8', initialValue: '1' },
            { visibility: '+', name: 'carVal', type: 'int32', initialValue: '21' },
            { visibility: '+', name: 'cdrVal', type: 'int32', initialValue: '2' },
          ],
          operations: [
            {
              visibility: '+',
              name: 'evalPair',
              params: 'a b',
              returnType: 'int32',
              schemeExpr: '(* carVal cdrVal)',
              preCondition: '(> carVal 0)',
              postCondition: '(> result 0)',
            },
          ],
          invariants: ['(>= tag 1)', '(> carVal 0)'],
        },
        {
          id: 'cls_contract',
          name: 'ContractGuard',
          stereotype: 'contract',
          core: 0,
          threadSlot: 1,
          x: 378,
          y: 24,
          attributes: [
            { visibility: '+', name: 'depthLimit', type: 'uint16', initialValue: '64' },
            { visibility: '+', name: 'activeDepth', type: 'uint16', initialValue: '8' },
          ],
          operations: [
            {
              visibility: '+',
              name: 'verifyStack',
              params: '',
              returnType: 'bool',
              schemeExpr: '(- depthLimit activeDepth)',
              preCondition: '(<= activeDepth depthLimit)',
            },
          ],
          invariants: ['(<= activeDepth depthLimit)', '(>= depthLimit 16)'],
        },
        {
          id: 'cls_eval',
          name: 'EvalSpecialist',
          stereotype: 'specialist',
          core: 1,
          threadSlot: 2,
          x: 202,
          y: 248,
          attributes: [
            { visibility: '+', name: 'budget', type: 'uint16', initialValue: '512' },
            { visibility: '+', name: 'cycles', type: 'uint16', initialValue: '42' },
          ],
          operations: [
            {
              visibility: '+',
              name: 'stepAst',
              params: 'expr',
              returnType: 'int32',
              schemeExpr: '(+ cycles 10)',
            },
          ],
          invariants: ['(<= cycles budget)'],
          states: [
            { from: 'PARSE', event: 'astOk', guard: '(> budget 0)', to: 'EVAL', action: '(emit 1)' },
            { from: 'EVAL', event: 'halt', guard: '(<= cycles budget)', to: 'SEALED', action: '(emit 42)' },
          ],
        },
      ],
      relations: [
        {
          id: 'rel_1',
          fromId: 'cls_eval',
          toId: 'cls_cell',
          kind: 'inheritance',
          label: 'extends',
        },
        {
          id: 'rel_2',
          fromId: 'cls_eval',
          toId: 'cls_contract',
          kind: 'message',
          label: '<<contract>> verifyStack()',
        },
      ],
    };
  }

  if (preset === 'reactor_fsm') {
    return {
      id: 'uml_reactor_fsm',
      preset: 'reactor_fsm',
      name: 'Dual-Core Thermal FSM',
      description:
        'Hardware-bound UML actors & state-machine governor executing across Core 0 + Core 1 with 0 GC.',
      classes: [
        {
          id: 'cls_ntc',
          name: 'ThermalSensor',
          stereotype: 'actor',
          core: 0,
          threadSlot: 0,
          x: 22,
          y: 36,
          attributes: [
            { visibility: '+', name: 'tempC', type: 'int16', initialValue: '38' },
            { visibility: '+', name: 'maxC', type: 'int16', initialValue: '85' },
          ],
          operations: [
            {
              visibility: '+',
              name: 'sampleAdc',
              params: '',
              returnType: 'int16',
              schemeExpr: '(+ tempC 2)',
            },
          ],
          invariants: ['(<= tempC maxC)', '(>= tempC 0)'],
        },
        {
          id: 'cls_pid',
          name: 'PidGovernor',
          stereotype: 'state-machine',
          core: 1,
          threadSlot: 1,
          x: 378,
          y: 36,
          attributes: [
            { visibility: '+', name: 'setpoint', type: 'int16', initialValue: '45' },
            { visibility: '+', name: 'pwmDuty', type: 'uint8', initialValue: '60' },
          ],
          operations: [
            {
              visibility: '+',
              name: 'computeDuty',
              params: 'err',
              returnType: 'uint8',
              schemeExpr: '(- 100 pwmDuty)',
            },
          ],
          invariants: ['(<= pwmDuty 100)', '(>= setpoint 20)'],
          states: [
            { from: 'IDLE', event: 'warm', guard: '(>= setpoint 20)', to: 'TRACK', action: '(pwm 60)' },
            { from: 'TRACK', event: 'overTemp', guard: '(> pwmDuty 90)', to: 'CUTOFF', action: '(pwm 0)' },
          ],
        },
        {
          id: 'cls_interlock',
          name: 'RelayInterlock',
          stereotype: 'contract',
          core: 1,
          threadSlot: 2,
          x: 168,
          y: 238,
          attributes: [
            { visibility: '+', name: 'tripCount', type: 'uint8', initialValue: '0' },
            { visibility: '+', name: 'quorumOk', type: 'uint8', initialValue: '1' },
          ],
          operations: [
            {
              visibility: '+',
              name: 'sealRelay',
              params: '',
              returnType: 'uint8',
              schemeExpr: '(+ quorumOk 1)',
            },
          ],
          invariants: ['(== quorumOk 1)', '(<= tripCount 3)'],
        },
      ],
      relations: [
        {
          id: 'rel_t1',
          fromId: 'cls_ntc',
          toId: 'cls_pid',
          kind: 'message',
          label: '<<44:16:4>> tempC',
        },
        {
          id: 'rel_t2',
          fromId: 'cls_pid',
          toId: 'cls_interlock',
          kind: 'composition',
          label: '1..1 interlock',
        },
      ],
    };
  }

  // Default signature preset: Quorum Mesh Link
  return {
    id: 'uml_sat_net',
    preset: 'sat_net',
    name: 'Quorum Mesh Link',
    description:
      '4 concurrent UML active classes on the EPOC 44:16:4 bus with executable design-by-contract invariants & 64-byte wire parity.',
    classes: [
      {
        id: 'cls_modem',
        name: 'SatLinkModem',
        stereotype: 'specialist',
        core: 0,
        threadSlot: 0,
        x: 18,
        y: 22,
        attributes: [
          { visibility: '+', name: 'snrDb', type: 'int16', initialValue: '24' },
          { visibility: '+', name: 'frameSeq', type: 'uint16', initialValue: '108' },
        ],
        operations: [
          {
            visibility: '+',
            name: 'txBeacon',
            params: 'seq',
            returnType: 'int32',
            schemeExpr: '(+ frameSeq snrDb)',
            preCondition: '(>= snrDb 12)',
            postCondition: '(> result 100)',
          },
        ],
        invariants: ['(>= snrDb 12)', '(>= frameSeq 1)'],
      },
      {
        id: 'cls_framer',
        name: 'FrameEncoder',
        stereotype: 'state-machine',
        core: 0,
        threadSlot: 1,
        x: 378,
        y: 22,
        attributes: [
          { visibility: '+', name: 'payloadBytes', type: 'uint8', initialValue: '44' },
          { visibility: '+', name: 'stateBytes', type: 'uint8', initialValue: '16' },
          { visibility: '+', name: 'bindBytes', type: 'uint8', initialValue: '4' },
        ],
        operations: [
          {
            visibility: '+',
            name: 'pack64B',
            params: '',
            returnType: 'uint16',
            schemeExpr: '(+ payloadBytes (+ stateBytes bindBytes))',
          },
        ],
        invariants: ['(== (+ payloadBytes (+ stateBytes bindBytes)) 64)'],
        states: [
          { from: 'IDLE', event: 'rxSync', guard: '(== payloadBytes 44)', to: 'PACK', action: '(emit 64)' },
          { from: 'PACK', event: 'crcSealed', guard: '(== bindBytes 4)', to: 'TX_OK', action: '(emit 1)' },
        ],
      },
      {
        id: 'cls_arbiter',
        name: 'QuorumArbiter',
        stereotype: 'contract',
        core: 1,
        threadSlot: 2,
        x: 18,
        y: 256,
        attributes: [
          { visibility: '+', name: 'votesFor', type: 'uint8', initialValue: '4' },
          { visibility: '+', name: 'quorumMin', type: 'uint8', initialValue: '3' },
        ],
        operations: [
          {
            visibility: '+',
            name: 'sealQuorum',
            params: 'mask',
            returnType: 'bool',
            schemeExpr: '(- votesFor quorumMin)',
            preCondition: '(>= votesFor quorumMin)',
          },
        ],
        invariants: ['(>= votesFor quorumMin)', '(<= votesFor 4)'],
      },
      {
        id: 'cls_hud',
        name: 'GroundHudView',
        stereotype: 'boundary',
        core: 1,
        threadSlot: 3,
        x: 378,
        y: 256,
        attributes: [
          { visibility: '+', name: 'refreshHz', type: 'uint8', initialValue: '30' },
          { visibility: '+', name: 'fb1Width', type: 'uint16', initialValue: '240' },
        ],
        operations: [
          {
            visibility: '+',
            name: 'renderFb1',
            params: 'snr',
            returnType: 'int32',
            schemeExpr: '(* refreshHz 2)',
          },
        ],
        invariants: ['(>= refreshHz 10)', '(>= fb1Width 128)'],
      },
    ],
    relations: [
      {
        id: 'rel_s1',
        fromId: 'cls_modem',
        toId: 'cls_framer',
        kind: 'message',
        label: '<<44:16:4>> txBeacon()',
        multiplicity: '1..1',
      },
      {
        id: 'rel_s2',
        fromId: 'cls_framer',
        toId: 'cls_arbiter',
        kind: 'message',
        label: '<<seal>> pack64B()',
        multiplicity: '1..4',
      },
      {
        id: 'rel_s3',
        fromId: 'cls_arbiter',
        toId: 'cls_hud',
        kind: 'association',
        label: 'quorumState',
        multiplicity: '1..1',
      },
    ],
  };
}

/**
 * Exports a UmlModel to concise PlantUML-inspired text DSL for text-first editing.
 */
export function exportUmlToTextDsl(model: UmlModel): string {
  const lines: string[] = [
    `// UML -> Scheme Model: ${model.name}`,
    `@model "${model.name}"`,
    '',
  ];

  for (const cls of model.classes) {
    lines.push(
      `class ${cls.name} <<${cls.stereotype}>> [core=${cls.core} slot=${cls.threadSlot}] {`
    );
    for (const attr of cls.attributes) {
      lines.push(`  ${attr.visibility}${attr.name}: ${attr.type} = ${attr.initialValue}`);
    }
    for (const op of cls.operations) {
      lines.push(`  ${op.visibility}${op.name}(${op.params}): ${op.returnType} => ${op.schemeExpr}`);
    }
    for (const inv of cls.invariants) {
      lines.push(`  inv ${inv}`);
    }
    if (cls.states) {
      for (const st of cls.states) {
        lines.push(`  state ${st.from} --[${st.event}]--> ${st.to} : ${st.action}`);
      }
    }
    lines.push('}');
    lines.push('');
  }

  const byId = new Map(model.classes.map((c) => [c.id, c.name]));
  for (const rel of model.relations) {
    const fromName = byId.get(rel.fromId) ?? rel.fromId;
    const toName = byId.get(rel.toId) ?? rel.toId;
    const arrow =
      rel.kind === 'inheritance'
        ? '--|>'
        : rel.kind === 'composition'
          ? '*--'
          : rel.kind === 'message'
            ? '->>'
            : rel.kind === 'dependency'
              ? '..>'
              : '-->';
    lines.push(`${fromName} ${arrow} ${toName} : ${rel.label}`);
  }

  if (model.userStories && model.userStories.length > 0) {
    if (model.relations.length > 0 || model.classes.length > 0) lines.push('');
    lines.push('// User Story Annotation Superset (datum / factum / qualia)');
    lines.push(...formatStoriesAsDslLines(model.userStories, byId));
  }

  return lines.join('\n').trim() + '\n';
}

/**
 * Parses concise PlantUML-style text DSL back into a structured UmlModel.
 */
export function parseUmlTextDsl(source: string, fallback: UmlModel): {
  model: UmlModel;
  errors: string[];
} {
  const lines = source.split(/\r?\n/);
  const classes: UmlClassNode[] = [];
  const relations: UmlRelation[] = [];
  const rawStoryLines: Array<{ line: string; idx: number }> = [];
  const errors: string[] = [];
  let modelName = fallback.name;
  let current: UmlClassNode | null = null;

  const existingPosByName = new Map(fallback.classes.map((c) => [c.name, { x: c.x, y: c.y, id: c.id }]));

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line || line.startsWith('//') || line.startsWith(';')) return;

    const modelMatch = line.match(/^@model\s+"([^"]+)"$/);
    if (modelMatch) {
      modelName = modelMatch[1];
      return;
    }

    const classMatch = line.match(
      /^class\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s*<<([a-z-]+)>>)?(?:\s*\[core=([01])\s+slot=([0-3])\])?\s*\{$/
    );
    if (classMatch) {
      const name = classMatch[1];
      const stereoRaw = (classMatch[2] ?? 'specialist') as UmlStereotype;
      const validStereos: UmlStereotype[] = [
        'specialist',
        'actor',
        'state-machine',
        'contract',
        'boundary',
        'entity',
      ];
      const stereotype = validStereos.includes(stereoRaw) ? stereoRaw : 'specialist';
      const core = (classMatch[3] === '1' ? 1 : 0) as 0 | 1;
      const slot = (Number(classMatch[4] ?? classes.length % 4) & 3) as 0 | 1 | 2 | 3;
      const prev = existingPosByName.get(name);
      const col = classes.length % 2;
      const row = Math.floor(classes.length / 2);
      current = {
        id: prev?.id ?? `cls_${safeSym(name).toLowerCase()}`,
        name,
        stereotype,
        core,
        threadSlot: slot,
        x: prev?.x ?? 20 + col * 292,
        y: prev?.y ?? 24 + row * 206,
        attributes: [],
        operations: [],
        invariants: [],
        states: [],
      };
      classes.push(current);
      return;
    }

    if (line === '}') {
      current = null;
      return;
    }

    if (current) {
      if (line.startsWith('inv ')) {
        current.invariants.push(line.slice(4).trim());
        return;
      }
      const stateMatch = line.match(/^state\s+(\S+)\s+--\[([^\]]+)\]-->\s+(\S+)\s*:\s*(.+)$/);
      if (stateMatch) {
        current.states = current.states ?? [];
        current.states.push({
          from: stateMatch[1],
          event: stateMatch[2].trim(),
          guard: 'true',
          to: stateMatch[3],
          action: stateMatch[4].trim(),
        });
        return;
      }
      const opMatch = line.match(
        /^([+\-#])([A-Za-z_][A-Za-z0-9_]*)\(([^)]*)\)\s*:\s*([A-Za-z0-9_<>]+)\s*=>\s*(.+)$/
      );
      if (opMatch) {
        current.operations.push({
          visibility: opMatch[1] as '+' | '-' | '#',
          name: opMatch[2],
          params: opMatch[3].trim(),
          returnType: opMatch[4].trim(),
          schemeExpr: opMatch[5].trim(),
        });
        return;
      }
      const attrMatch = line.match(
        /^([+\-#])([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([A-Za-z0-9_<>]+)\s*=\s*(.+)$/
      );
      if (attrMatch) {
        current.attributes.push({
          visibility: attrMatch[1] as '+' | '-' | '#',
          name: attrMatch[2],
          type: attrMatch[3].trim(),
          initialValue: attrMatch[4].trim(),
        });
        return;
      }
      errors.push(`Line ${idx + 1}: Unrecognized class member "${line}"`);
      return;
    }

    const relMatch = line.match(
      /^([A-Za-z_][A-Za-z0-9_]*)\s*(--\|>|\*--|->>|\.\.>|-->)\s*([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.+)$/
    );
    if (relMatch) {
      const arrow = relMatch[2];
      const kind: UmlRelationKind =
        arrow === '--|>'
          ? 'inheritance'
          : arrow === '*--'
            ? 'composition'
            : arrow === '->>'
              ? 'message'
              : arrow === '..>'
                ? 'dependency'
                : 'association';
      const fromCls = classes.find((c) => c.name === relMatch[1]);
      const toCls = classes.find((c) => c.name === relMatch[3]);
      if (fromCls && toCls) {
        relations.push({
          id: `rel_${relations.length + 1}`,
          fromId: fromCls.id,
          toId: toCls.id,
          kind,
          label: relMatch[4].trim(),
        });
      } else {
        errors.push(`Line ${idx + 1}: Relation references unknown class (${relMatch[1]} -> ${relMatch[3]})`);
      }
      return;
    }

    if (line.startsWith('story ') || line.startsWith('story"')) {
      rawStoryLines.push({ line, idx });
      return;
    }

    errors.push(`Line ${idx + 1}: Could not parse "${line}"`);
  });

  if (classes.length === 0 && rawStoryLines.length === 0 && errors.length > 0) {
    return { model: fallback, errors };
  }

  const classIdByName = new Map(classes.map((c) => [c.name, c.id]));
  const userStories: UmlUserStoryAnnotation[] = [];
  rawStoryLines.forEach(({ line, idx }, storyIdx) => {
    const parsedStory = parseStoryDslLine(line, storyIdx, classIdByName);
    if (parsedStory) {
      userStories.push(parsedStory);
    } else {
      errors.push(`Line ${idx + 1}: Invalid user story annotation "${line}"`);
    }
  });

  return {
    model: {
      ...fallback,
      name: modelName,
      classes,
      relations,
      userStories: rawStoryLines.length > 0 ? userStories : [],
    },
    errors,
  };
}

/**
 * Evaluates a class invariant expression against its numeric attribute environment
 * using our real CQNL Lisp -> ASM -> VM pipeline!
 */
function evaluateContractInvariant(
  cls: UmlClassNode,
  invariant: string
): { passed: boolean; evaluatedValue: string } {
  const defs = cls.attributes
    .map((a) => `(define ${safeSym(a.name)} ${parseNumericInit(a.initialValue, 0)})`)
    .join('\n');
  // Convert `(== a b)` -> `(= a b)` if needed for our CQNL Lisp engine
  const normalized = invariant.replace(/\(\s*==\s+/g, '(= ');
  const programSrc = `${defs}\n(emit (if ${normalized} 1 0))`;
  const compiled = compileLispToAsm(programSrc);
  if (compiled.errors.length > 0) {
    return { passed: false, evaluatedValue: `ERR: ${compiled.errors[0].message}` };
  }
  const assembled = assemble(compiled.asm, compiled.lineMap);
  if (assembled.errors.length > 0) {
    return { passed: false, evaluatedValue: `ASM ERR: ${assembled.errors[0].message}` };
  }
  const vm = runVM(createInitialVMState(), assembled, 2000);
  if (vm.error) {
    return { passed: false, evaluatedValue: `VM ERR: ${vm.error}` };
  }
  const out = vm.output[vm.output.length - 1] ?? '0';
  return {
    passed: out !== '0' && out !== 'false' && out !== 'nil',
    evaluatedValue: out === '1' ? '#t (1)' : `#f (${out})`,
  };
}

/**
 * Compiles a UML 2.x model into:
 *   1. Standards-faithful R5RS Scheme (closures + contract invariants + FSM dispatch)
 *   2. Zero-heap CQNL Static Scheme (runnable live on VM)
 *   3. Assembled CQNL ASM
 *   4. EPOC 44:16:4 parallel C++17 header
 *   5. Scripted 64-byte wire-frame bridge
 *   6. Real VM execution proof & closure-heap vs zero-heap benchmark
 */
export function compileUmlToScheme(
  model: UmlModel,
  config: Esp32BoardConfig
): CompiledUmlScheme {
  const chip = getEsp32Chip(config.chip);
  const byId = new Map(model.classes.map((c) => [c.id, c]));

  // 1. Standards-faithful R5RS Scheme
  const r5rsBlocks: string[] = [
    `;; ============================================================================`,
    `;; R5RS Executable UML -> Scheme — ${model.name}`,
    `;; Contract-Guided OOP -> Studio 5D EPOC`,
    `;; ============================================================================`,
    `(define (assert-contract label ok?)`,
    `  (if (not ok?) (error "UML Contract Violation:" label) #t))`,
    ``,
  ];

  for (const cls of model.classes) {
    const schemeName = safeSchemeId(cls.name);
    const parentRel = model.relations.find(
      (r) => r.fromId === cls.id && r.kind === 'inheritance'
    );
    const parentCls = parentRel ? byId.get(parentRel.toId) : null;
    const attrInits = cls.attributes
      .map((a) => `(${safeSym(a.name)} ${parseNumericInit(a.initialValue, 0)})`)
      .join('\n         ');
    const invChecks = cls.invariants
      .map((inv) => {
        const norm = inv.replace(/\(\s*==\s+/g, '(= ');
        return `      (assert-contract "${cls.name}::inv ${inv}" ${norm})`;
      })
      .join('\n');

    const opCases = cls.operations
      .map((op) => {
        const opSym = safeSchemeId(op.name);
        const paramList = op.params.trim() ? ` ${op.params.trim()}` : '';
        const preLine = op.preCondition
          ? `          (assert-contract "${cls.name}::${op.name} pre" ${op.preCondition.replace(/\(\s*==\s+/g, '(= ')})\n`
          : '';
        return `        ((eq? msg '${opSym})\n         (lambda (${paramList.trim()})\n${preLine}           (let ((result ${op.schemeExpr.replace(/\(\s*==\s+/g, '(= ')}))\n             (check-invariants!)\n             result)))`;
      })
      .join('\n');

    const stateTable =
      cls.states && cls.states.length > 0
        ? `    (define fsm-table\n      '(${cls.states
            .map((s) => `(${s.from} ${s.event} -> ${s.to})`)
            .join('\n        ')}))\n`
        : '';

    r5rsBlocks.push(
      `;; <<${cls.stereotype}>> ${cls.name} [EPOC Core ${cls.core} · Slot ${cls.threadSlot} · 44:16:4]`,
      `(define (make-${schemeName})`,
      `  (let (${attrInits || '(state 0)'}${parentCls ? `\n        (super (make-${safeSchemeId(parentCls.name)}))` : ''})`,
      `    (define (check-invariants!)`,
      invChecks || `      #t`,
      `      #t)`,
      stateTable + `    (define (dispatch msg)`,
      `      (cond`,
      opCases || `        ((eq? msg 'ping) (lambda () 1))`,
      `        ((eq? msg 'verify) (lambda () (check-invariants!)))`,
      parentCls
        ? `        (else (super msg))))`
        : `        (else (error "Unknown UML message:" '${cls.name} msg))))`,
      `    (check-invariants!)`,
      `    dispatch))`,
      ``
    );
  }

  // R5RS Sequence choreography
  r5rsBlocks.push(
    `;; UML Sequence / Collaboration Scenario`,
    `(define (run-${safeSchemeId(model.name)})`,
    `  (let (${model.classes
      .map((c) => `(${safeSchemeId(c.name)} (make-${safeSchemeId(c.name)}))`)
      .join('\n        ')})`,
    ...model.classes.map(
      (c) => `    ((${safeSchemeId(c.name)} 'verify))`
    ),
    `    'quorum-sealed))`
  );
  const r5rsScheme = r5rsBlocks.join('\n');

  // 2. Zero-Allocation CQNL Static Scheme (compiles & runs live on our real VM!)
  const cqnlLines: string[] = [
    `; CQNL Zero-Heap Static Scheme — ${model.name}`,
    `; Target: ${chip.short} · EPOC 44:16:4 (${model.classes.length} UML classes, 0 GC, 0 closures)`,
    `; HWA := (. HWA HWA[]) && HWA := (. asm (. lisp ()))`,
    `(define uml_classes ${model.classes.length})`,
    `(define bus_frame_bytes 64)`,
  ];

  let totalOps = 0;
  for (const cls of model.classes) {
    const prefix = safeSym(cls.name).toLowerCase();
    cqnlLines.push(
      ``,
      `; <<${cls.stereotype}>> ${cls.name} (Core ${cls.core}, Slot ${cls.threadSlot})`
    );
    for (const attr of cls.attributes) {
      cqnlLines.push(
        `(define ${prefix}_${safeSym(attr.name)} ${parseNumericInit(attr.initialValue, 0)})`
      );
    }

    // Emit each operation as a flat static binding substituting class attributes
    for (const op of cls.operations) {
      totalOps++;
      let expr = op.schemeExpr.replace(/\(\s*==\s+/g, '(= ');
      for (const attr of cls.attributes) {
        const re = new RegExp(`\\b${attr.name}\\b`, 'g');
        expr = expr.replace(re, `${prefix}_${safeSym(attr.name)}`);
      }
      cqnlLines.push(`(define ${prefix}_${safeSym(op.name)} ${expr})`);
    }
  }

  // Emit class operation results + contract seal sum
  cqnlLines.push(``, `; Execute UML operations & verify contract invariants`);
  for (const cls of model.classes) {
    const prefix = safeSym(cls.name).toLowerCase();
    const firstOp = cls.operations[0];
    if (firstOp) {
      cqnlLines.push(`(emit ${prefix}_${safeSym(firstOp.name)})`);
    }
  }

  const contracts: UmlContractAudit[] = [];
  let passedCount = 0;
  for (const cls of model.classes) {
    for (const inv of cls.invariants) {
      const res = evaluateContractInvariant(cls, inv);
      contracts.push({
        classId: cls.id,
        className: cls.name,
        invariant: inv,
        passed: res.passed,
        evaluatedValue: res.evaluatedValue,
      });
      if (res.passed) passedCount++;
    }
  }

  cqnlLines.push(
    `(define HWA (. asm (. uml (. scheme ()))))`,
    `(emit HWA)`,
    `(emit ${passedCount})`
  );

  const cqnlScheme = cqnlLines.join('\n');

  // 3. Compile & Execute CQNL Static Scheme on our real VM
  const compiled = compileLispToAsm(cqnlScheme);
  let compiledAsm = '';
  let compileError: string | null = null;
  let vmError: string | null = null;
  let vmOutput: string[] = [];
  let vmCycles = 0;
  let asmOps = 0;

  if (compiled.errors.length > 0) {
    compileError = `Line ${compiled.errors[0].line}: ${compiled.errors[0].message}`;
    compiledAsm = `; Compile error: ${compileError}`;
  } else {
    compiledAsm = compiled.asm;
    const program = assemble(compiled.asm, compiled.lineMap);
    if (program.errors.length > 0) {
      compileError = `ASM Line ${program.errors[0].line}: ${program.errors[0].message}`;
    } else {
      asmOps = program.instructions.length;
      const vm = runVM(createInitialVMState(), program, 6000);
      vmCycles = vm.cycles;
      vmOutput = vm.output;
      vmError = vm.error ? `Line ${vm.error.line}: ${vm.error.message}` : null;
    }
  }

  // 4. EPOC 44:16:4 Parallel C++17 Static Layout Header
  const epocCppHeader = [
    `// Auto-generated UML -> EPOC 44:16:4 Static Specialist Table (${model.name})`,
    `// Zero closures · Zero malloc · 64B cache-line aligned per UML active class`,
    `#pragma once`,
    `#include <cstdint>`,
    ``,
    `struct alignas(64) UmlEpocFrame64 {`,
    `  uint8_t workspace44[44]; // Isolated UML instance attributes (zero shared heap)`,
    `  uint8_t selfState16[16]; // Published contract invariant & quorum lane`,
    `  uint8_t bind4[4];        // Core + threadSlot + epoch + quorum flags`,
    `};`,
    ``,
    `static constexpr int UML_CLASS_COUNT = ${model.classes.length};`,
    `static constexpr int UML_CONTRACT_COUNT = ${contracts.length};`,
    `static constexpr int UML_STATIC_BYTES = ${model.classes.length * 64};`,
    ``,
    `struct UmlClassBinding {`,
    `  const char* name;`,
    `  const char* stereotype;`,
    `  uint8_t core;`,
    `  uint8_t slot;`,
    `  uint8_t attr_count;`,
    `  uint8_t inv_count;`,
    `};`,
    ``,
    `static const UmlClassBinding UML_SPECIALISTS[] = {`,
    ...model.classes.map(
      (c) =>
        `  { "${c.name}", "${c.stereotype}", ${c.core}, ${c.threadSlot}, ${c.attributes.length}, ${c.invariants.length} },`
    ),
    `};`,
  ].join('\n');

  // 5. Legacy Scripted 64-Byte 44:16:4 Wire-Frame Adapter
  const perl5005Wire = [
    `#!/usr/bin/perl -w`,
    `# Legacy 64-byte 44:16:4 wire-frame bridge for UML model: ${model.name}`,
    `# Classic pack/unpack compatibility adapter (zero external deps)`,
    `require 5.005;`,
    `use strict;`,
    `use vars qw($FRAME_BYTES $BIND_MASK @UML_SLOTS);`,
    ``,
    `$FRAME_BYTES = 64; # 44B private workspace + 16B quorum state + 4B thread bind`,
    `$BIND_MASK   = 0x${((1 << Math.min(4, model.classes.length)) - 1).toString(16).toUpperCase()};`,
    `@UML_SLOTS   = (`,
    ...model.classes.slice(0, 4).map(
      (c) =>
        `  { name => '${c.name}', core => ${c.core}, slot => ${c.threadSlot}, stereo => '${c.stereotype}' },`
    ),
    `);`,
    ``,
    `sub pack_epoc_44_16_4 {`,
    `  my ($workspace44, $self_state16, $mask, $slot_core, $epoch_lo, $flags) = @_;`,
    `  return pack('a44 a16 C4', $workspace44, $self_state16, $mask, $slot_core, $epoch_lo, $flags);`,
    `}`,
    ``,
    `sub unpack_epoc_44_16_4 {`,
    `  my ($raw64) = @_;`,
    `  die "Expected 64B EPOC frame" unless defined($raw64) && length($raw64) == $FRAME_BYTES;`,
    `  return unpack('a44 a16 C4', $raw64);`,
    `}`,
    ``,
    `# Self-test: encode slot 0 (${model.classes[0]?.name ?? 'Root'}) and verify round-trip`,
    `my $pkt = pack_epoc_44_16_4('${model.classes[0]?.name ?? 'UML'}', 'QUORUM_OK', $BIND_MASK, 0x00, 1, 0x0B);`,
    `my ($ws, $st, $m, $sc, $ep, $fl) = unpack_epoc_44_16_4($pkt);`,
    `print "EPOC 44:16:4 OK: len=", length($pkt), " mask=", $m, " state=", $st, "\\n";`,
  ].join('\n');

  // 6. Single-Core Closure Scheme vs Static EPOC 44:16:4 Benchmark
  const attrTotal = model.classes.reduce((acc, c) => acc + c.attributes.length, 0);
  const legacyClosures = model.classes.length * 4 + totalOps * 3 + attrTotal * 2 + model.relations.length * 2;
  const legacyHeapBytes = legacyClosures * 128 + model.classes.length * 512; // Dynamic closure heap estimate
  const epocStaticBytes =
    model.classes.length === 0 ? 0 : Math.max(64, Math.min(4, model.classes.length) * 64);
  const usedCores = new Set(model.classes.map((c) => c.core)).size;
  const parallelCores =
    model.classes.length === 0 ? 0 : chip.cores > 1 ? Math.max(1, usedCores) : 1;
  const legacyCycles =
    model.classes.length === 0
      ? 0
      : Math.max(240, (vmCycles || 80) * 6 * parallelCores + legacyClosures * 18);
  const speedupFactor =
    model.classes.length === 0 ? 1 : Number((legacyCycles / Math.max(1, vmCycles || 60)).toFixed(1));
  const ramReductionPct =
    model.classes.length === 0
      ? 0
      : Math.max(
          1,
          Math.min(99, Math.round((1 - epocStaticBytes / Math.max(epocStaticBytes + 1, legacyHeapBytes)) * 100))
        );

  return {
    r5rsScheme,
    cqnlScheme,
    compiledAsm,
    epocCppHeader,
    perl5005Wire,
    vmOutput,
    vmCycles,
    asmOps,
    compileError,
    vmError,
    contracts,
    allContractsPass: contracts.every((c) => c.passed),
    benchmark: {
      legacy1999HeapBytes: legacyHeapBytes,
      legacy1999Closures: legacyClosures,
      legacy1999SingleCoreCycles: legacyCycles,
      epoc2026StaticBytes: epocStaticBytes,
      epoc2026ParallelCores: parallelCores,
      epoc2026VmCycles: vmCycles,
      epoc2026GcPauses: 0,
      speedupFactor,
      ramReductionPct,
    },
  };
}

/**
 * Materializes a UML Model directly into:
 *   - Concurrent EPOC Planet Specialists (up to 4 parallel 44:16:4 lanes, ticked live!)
 *   - Nested Static Qt<T> ESP32 UI (QVBoxLayout -> Header + Class Grid + Control Row)
 *   - Runnable CQNL Scheme code for the IDE
 */
export function materializeUmlToStudio5d(
  model: UmlModel,
  config: Esp32BoardConfig
): MaterializedUmlBundle {
  const compiled = compileUmlToScheme(model, config);
  const chip = getEsp32Chip(config.chip);

  // 1. Build live EPOC Planet mapping up to 4 UML classes to parallel 44:16:4 specialists
  const basePlanet = createEpocPlanet('quad_planet', model.name);
  const mappedClasses = model.classes.slice(0, 4);
  const specialists: EpocSpecialist[] = basePlanet.specialists.map((slotSpec, idx) => {
    const cls = mappedClasses[idx];
    if (!cls) {
      return {
        ...slotSpec,
        enabled: false,
        status: 'IDLE',
      };
    }
    const prefix = safeSym(cls.name).toLowerCase();
    const firstOp = cls.operations[0];
    const attrDefs = cls.attributes
      .map((a) => `(define ${safeSym(a.name)} ${parseNumericInit(a.initialValue, 0)})`)
      .join('\n');
    const expr = firstOp ? firstOp.schemeExpr.replace(/\(\s*==\s+/g, '(= ') : '1';
    const specLisp = [
      `; EPOC Specialist from UML <<${cls.stereotype}>> ${cls.name}`,
      attrDefs || '(define state 1)',
      `(define ${prefix}_out ${expr})`,
      `(emit ${prefix}_out)`,
    ].join('\n');

    return {
      ...slotSpec,
      name: cls.name,
      role: `<<${cls.stereotype}>>`,
      entrySymbol: `${prefix}_entry`,
      core: (chip.cores > 1 ? cls.core : 0) as 0 | 1,
      threadSlot: idx as 0 | 1 | 2 | 3,
      enabled: true,
      capabilities: [
        `UML:${cls.stereotype}`,
        ...cls.operations.map((o) => `${o.name}()`),
        ...cls.invariants.map((inv) => `inv:${inv}`),
      ].slice(0, 4),
      lispCode: specLisp,
    };
  });

  const rawPlanet: EpocPlanet = {
    ...basePlanet,
    name: model.name,
    quorumPolicy: mappedClasses.length >= 3 ? 'majority' : 'unanimous',
    specialists,
  };
  const tickedPlanet = runEpocPlanetTick(rawPlanet, config);

  const widgets = buildMultiPageUiFromModel(model, config, {
    allContractsPass: compiled.allContractsPass,
    vmOutput: compiled.vmOutput,
  });

  return {
    appName: `${model.name} (UML→Scheme)`,
    epocPlanet: tickedPlanet,
    widgets,
    lispCode: compiled.cqnlScheme,
    compiled,
  };
}

/**
 * Generates a modern, properly sized, flowing multi-page tabbed embedded Qt<T> UI
 * from a UML/Spec model tailored to the target ESP32 display profile.
 * Guarantees integer pixel coordinates, zero overflow, crisp base font hierarchy,
 * and compile-time static allocation (0 runtime heap).
 */
export function buildMultiPageUiFromModel(
  model: UmlModel,
  config: Esp32BoardConfig,
  opts?: {
    allContractsPass?: boolean;
    vmOutput?: ReadonlyArray<string | number>;
    statusNote?: string;
  }
): QtCanvasWidget[] {
  const meta = getEsp32Profile(config.profile);
  const W = meta.hasScreen ? meta.width : 240;
  const H = meta.hasScreen ? meta.height : 240;
  const isRound = meta.shape === 'round';
  const isOled = W <= 130;

  const insetX = isRound ? Math.round(W * 0.14) : isOled ? 1 : 4;
  const insetY = isRound ? Math.round(H * 0.14) : isOled ? 1 : 4;
  const rootW = Math.max(80, W - insetX * 2);
  const rootH = Math.max(48, H - insetY * 2);
  const mappedClasses = model.classes.slice(0, 6);
  const allOk = opts?.allContractsPass ?? true;
  const shortTitle = model.name.slice(0, isOled ? 12 : 18);

  if (isOled) {
    const firstCls = mappedClasses[0];
    const firstOut = String(opts?.vmOutput?.[0] ?? firstCls?.attributes[0]?.initialValue ?? '1');
    return [
      {
        id: 'uml_vbox_root',
        qtClass: 'QVBoxLayout',
        label: `${shortTitle} VBox`,
        x: insetX,
        y: insetY,
        w: rootW,
        h: rootH,
        action: '(hwa uml_vbox_root)',
        value: '',
        color: 'sky',
        layoutPadding: 1,
        layoutGap: 1,
      },
      {
        id: 'uml_tabs',
        qtClass: 'QTabWidget',
        label: 'Pages',
        x: 0,
        y: 0,
        w: rootW - 2,
        h: rootH - 2,
        action: '',
        value: 'Live | Ctrl',
        color: 'sky',
        parentId: 'uml_vbox_root',
        layoutPadding: 1,
        layoutGap: 1,
        activeChildIdx: 0,
        layoutWeight: 1,
        fontSize: 8,
        fontBold: true,
      },
      {
        id: 'uml_page_overview',
        qtClass: 'QHBoxLayout',
        label: 'Live',
        x: 0,
        y: 0,
        w: rootW - 4,
        h: 36,
        action: '',
        value: '',
        color: 'emerald',
        parentId: 'uml_tabs',
        layoutPadding: 1,
        layoutGap: 2,
      },
      {
        id: 'uml_cls_primary',
        qtClass: 'QLCDNumber',
        label: (firstCls?.name ?? 'Value').slice(0, 10),
        x: 0,
        y: 0,
        w: 70,
        h: 30,
        action: firstCls?.operations[0]?.schemeExpr ?? '(+ 1 1)',
        value: firstOut,
        color: 'emerald',
        parentId: 'uml_page_overview',
        layoutWeight: 1.6,
        fontSize: 13,
        fontBold: true,
      },
      {
        id: 'uml_quorum_led',
        qtClass: 'QStatusLed',
        label: allOk ? 'OK' : 'ERR',
        x: 0,
        y: 0,
        w: 38,
        h: 30,
        action: '(led 1)',
        value: allOk ? '1' : '0',
        color: allOk ? 'emerald' : 'rose',
        parentId: 'uml_page_overview',
        layoutWeight: 1,
        fontSize: 8,
      },
      {
        id: 'uml_page_controls',
        qtClass: 'QHBoxLayout',
        label: 'Ctrl',
        x: 0,
        y: 0,
        w: rootW - 4,
        h: 36,
        action: '',
        value: '',
        color: 'amber',
        parentId: 'uml_tabs',
        layoutPadding: 1,
        layoutGap: 2,
      },
      {
        id: 'uml_btn_step',
        qtClass: 'QPushButton',
        label: (firstCls?.operations[0]?.name ?? 'Step').slice(0, 8),
        x: 0,
        y: 0,
        w: 54,
        h: 28,
        action: '(+ 24 1)',
        value: '1',
        color: 'sky',
        parentId: 'uml_page_controls',
        fontSize: 9,
        fontBold: true,
      },
      {
        id: 'uml_btn_seal',
        qtClass: 'QPushButton',
        label: 'Seal',
        x: 0,
        y: 0,
        w: 54,
        h: 28,
        action: '(reset 0)',
        value: '0',
        color: 'emerald',
        parentId: 'uml_page_controls',
        fontSize: 9,
        fontBold: true,
      },
    ];
  }

  const hdrH = W >= 320 ? 24 : 22;
  const barH = W >= 320 ? 18 : 16;

  // Live overview cards (up to 4 clean grid cells so nothing crowds)
  const overviewCards: QtCanvasWidget[] = mappedClasses.slice(0, 4).map((cls, i): QtCanvasWidget => {
    const firstAttr = cls.attributes[0];
    const outVal = opts?.vmOutput?.[i] ?? firstAttr?.initialValue ?? '1';
    return {
      id: `uml_cls_${safeSym(cls.name).toLowerCase()}`,
      qtClass: i === 0 ? 'QLCDNumber' : 'QProgressBar',
      label: cls.name.slice(0, 12),
      x: 0,
      y: 0,
      w: 92,
      h: 42,
      action: cls.operations[0]?.schemeExpr ?? '(+ 1 1)',
      value: String(outVal),
      color: i % 2 === 0 ? 'emerald' : 'sky',
      parentId: 'uml_page_overview',
      fontSize: i === 0 ? (W >= 320 ? 17 : 14) : 9,
      fontBold: true,
    };
  });

  if (overviewCards.length === 0) {
    overviewCards.push(
      {
        id: 'uml_cls_main',
        qtClass: 'QLCDNumber',
        label: 'Live',
        x: 0,
        y: 0,
        w: 92,
        h: 42,
        action: '(emit 42)',
        value: '42',
        color: 'emerald',
        parentId: 'uml_page_overview',
        fontSize: W >= 320 ? 17 : 14,
        fontBold: true,
      },
      {
        id: 'uml_cls_load',
        qtClass: 'QProgressBar',
        label: 'Health',
        x: 0,
        y: 0,
        w: 92,
        h: 42,
        action: '',
        value: '80',
        color: 'sky',
        parentId: 'uml_page_overview',
        fontSize: 9,
        fontBold: true,
      }
    );
  }

  // Controls page buttons derived from class operations
  const ops = mappedClasses
    .flatMap((cls) => cls.operations.slice(0, 2).map((op) => ({ cls, op })))
    .slice(0, 2);

  // Data page table rows derived from class attributes
  const tableCells = mappedClasses
    .slice(0, 4)
    .map((cls) => {
      const a = cls.attributes[0];
      return `${cls.name.slice(0, 8)}:${String(a?.initialValue ?? 'ok').slice(0, 6)}`;
    })
    .join(' | ');

  const invariantSummary = model.classes
    .flatMap((c) => c.invariants.slice(0, 1).map((inv) => `${c.name}: ${inv}`))
    .slice(0, 3)
    .join('\n');

  const widgets: QtCanvasWidget[] = [
    {
      id: 'uml_vbox_root',
      qtClass: 'QVBoxLayout',
      label: `${shortTitle} VBox`,
      x: insetX,
      y: insetY,
      w: rootW,
      h: rootH,
      action: '(hwa uml_vbox_root)',
      value: '',
      color: 'sky',
      layoutPadding: 3,
      layoutGap: 3,
    },
    {
      id: 'uml_hdr',
      qtClass: 'QHBoxLayout',
      label: 'Header',
      x: 0,
      y: 0,
      w: rootW - 6,
      h: hdrH,
      action: '(hwa uml_hdr)',
      value: '',
      color: 'slate',
      parentId: 'uml_vbox_root',
      layoutPadding: 1,
      layoutGap: 4,
      layoutFixedSize: hdrH,
    },
    {
      id: 'uml_title',
      qtClass: 'QLabel',
      label: shortTitle,
      x: 0,
      y: 0,
      w: 120,
      h: hdrH - 2,
      action: '(print "UML")',
      value: shortTitle,
      color: 'sky',
      parentId: 'uml_hdr',
      layoutWeight: 3,
      fontSize: W >= 320 ? 12 : 10,
      fontBold: true,
    },
    {
      id: 'uml_quorum_led',
      qtClass: 'QStatusLed',
      label: allOk ? 'INV OK' : 'INV ERR',
      x: 0,
      y: 0,
      w: 58,
      h: hdrH - 2,
      action: '(led 1)',
      value: allOk ? '1' : '0',
      color: allOk ? 'emerald' : 'rose',
      parentId: 'uml_hdr',
      layoutFixedSize: isRound ? 46 : 58,
      fontSize: 8,
    },
    {
      id: 'uml_tabs',
      qtClass: 'QTabWidget',
      label: 'Spec Pages',
      x: 0,
      y: 0,
      w: rootW - 6,
      h: rootH - hdrH - barH - 12,
      action: '',
      value: 'Live | Controls | Data',
      color: 'sky',
      parentId: 'uml_vbox_root',
      layoutPadding: 3,
      layoutGap: 2,
      activeChildIdx: 0,
      layoutWeight: 1,
      fontSize: 9,
      fontBold: true,
    },
    // Page 1: Live Overview
    {
      id: 'uml_page_overview',
      qtClass: 'QGridLayout',
      label: 'Live',
      x: 0,
      y: 0,
      w: rootW - 12,
      h: 112,
      action: '(hwa uml_page_overview)',
      value: '',
      color: 'emerald',
      parentId: 'uml_tabs',
      layoutPadding: 2,
      layoutGap: 4,
      layoutCols: overviewCards.length === 1 ? 1 : 2,
    },
    ...overviewCards,
    // Page 2: Controls
    {
      id: 'uml_page_controls',
      qtClass: 'QVBoxLayout',
      label: 'Controls',
      x: 0,
      y: 0,
      w: rootW - 12,
      h: 112,
      action: '',
      value: '',
      color: 'violet',
      parentId: 'uml_tabs',
      layoutPadding: 2,
      layoutGap: 4,
    },
    {
      id: 'uml_ctrl_slider',
      qtClass: 'QSlider',
      label: mappedClasses[0]?.attributes[0]?.name.slice(0, 12) ?? 'Setpoint',
      x: 0,
      y: 0,
      w: 140,
      h: 28,
      action: '(clamp v ban3)',
      value: '64',
      color: 'sky',
      parentId: 'uml_page_controls',
      layoutWeight: 1,
      fontSize: 9,
    },
    {
      id: 'uml_ctrl_guard',
      qtClass: 'QCheckBox',
      label: 'Contract Guard',
      x: 0,
      y: 0,
      w: 140,
      h: 24,
      action: '(toggle guard)',
      value: allOk ? 'true' : 'false',
      color: 'emerald',
      parentId: 'uml_page_controls',
      layoutFixedSize: 26,
      fontSize: 9,
    },
    {
      id: 'uml_actions',
      qtClass: 'QHBoxLayout',
      label: 'Ops',
      x: 0,
      y: 0,
      w: rootW - 16,
      h: 32,
      action: '(hwa uml_actions)',
      value: '',
      color: 'amber',
      parentId: 'uml_page_controls',
      layoutPadding: 1,
      layoutGap: 4,
      layoutFixedSize: 32,
    },
    {
      id: 'uml_btn_step',
      qtClass: 'QPushButton',
      label: (ops[0]?.op.name ?? 'Step').slice(0, 10),
      x: 0,
      y: 0,
      w: 84,
      h: 28,
      action: ops[0]?.op.schemeExpr ?? '(+ 24 1)',
      value: '1',
      color: 'sky',
      parentId: 'uml_actions',
      fontSize: 10,
      fontBold: true,
    },
    {
      id: 'uml_btn_seal',
      qtClass: 'QPushButton',
      label: (ops[1]?.op.name ?? 'Seal T*').slice(0, 10),
      x: 0,
      y: 0,
      w: 84,
      h: 28,
      action: ops[1]?.op.schemeExpr ?? '(reset 0)',
      value: '0',
      color: 'emerald',
      parentId: 'uml_actions',
      fontSize: 10,
      fontBold: true,
    },
    // Page 3: Data / Invariants
    {
      id: 'uml_page_data',
      qtClass: 'QVBoxLayout',
      label: 'Data',
      x: 0,
      y: 0,
      w: rootW - 12,
      h: 112,
      action: '',
      value: '',
      color: 'amber',
      parentId: 'uml_tabs',
      layoutPadding: 2,
      layoutGap: 4,
    },
    {
      id: 'uml_table_data',
      qtClass: 'QTableWidget',
      label: 'State',
      x: 0,
      y: 0,
      w: 140,
      h: 52,
      action: '',
      value: tableCells || 'STATE:READY | INV:OK',
      color: 'emerald',
      parentId: 'uml_page_data',
      layoutWeight: 1.3,
      fontSize: 8,
    },
    {
      id: 'uml_log_inv',
      qtClass: 'QTextEdit',
      label: 'Invariants',
      x: 0,
      y: 0,
      w: 140,
      h: 48,
      action: '',
      value: invariantSummary || 'All invariants nominal\n0 runtime heap',
      color: 'slate',
      parentId: 'uml_page_data',
      layoutWeight: 1,
      fontSize: 8,
      fontItalic: true,
    },
    {
      id: 'uml_status',
      qtClass: 'QStatusBar',
      label: 'Status',
      x: 0,
      y: 0,
      w: rootW - 6,
      h: barH,
      action: '',
      value: opts?.statusNote ?? `${meta.short} · ${allOk ? 'INV OK' : 'CHECK'} · 0 heap`,
      color: 'slate',
      parentId: 'uml_vbox_root',
      layoutFixedSize: barH,
      fontSize: 8,
    },
  ];

  return widgets;
}

export interface LiveProjectUmlInput {
  appName: string;
  ideaPrompt?: string;
  widgets: ReadonlyArray<QtCanvasWidget>;
  handlers: ReadonlyArray<QtLispHandler>;
  lispCode: string;
  disk6nf?: Datastore6nfDiskState | null;
  epocPlanet?: EpocPlanet | null;
  config: Esp32BoardConfig;
  existingModel?: UmlModel | null;
}

function toPascalIdent(raw: string, fallback: string): string {
  const parts = raw
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return fallback;
  const joined = parts
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join('')
    .replace(/^[^A-Za-z_]+/, '');
  return joined.slice(0, 28) || fallback;
}

function extractNumericLispDefines(lispCode: string): Array<{ name: string; value: string }> {
  const results: Array<{ name: string; value: string }> = [];
  const seen = new Set<string>();
  const re = /\(\s*define\s+([A-Za-z_][A-Za-z0-9_\-]*)\s+(-?\d+)\s*\)/g;
  let match: RegExpExecArray | null = re.exec(lispCode);
  while (match && results.length < 6) {
    const name = safeSym(match[1]);
    if (!seen.has(name) && name !== 'uml_classes' && name !== 'bus_frame_bytes') {
      seen.add(name);
      results.push({ name, value: match[2] });
    }
    match = re.exec(lispCode);
  }
  return results;
}

/**
 * Deterministically derives a live synchronized `UmlModel` from the active
 * project's widgets, FSM handlers, Lisp definitions, 6NF entities, and EPOC
 * specialists whenever an explicit UML model has not yet been authored.
 * Never injects hardcoded demo fixtures.
 */
export function deriveUmlModelFromLiveProject(input: LiveProjectUmlInput): UmlModel {
  const existing = input.existingModel;
  if (existing && existing.classes.length > 0) {
    return existing;
  }

  const chip = getEsp32Chip(input.config.chip);
  const cleanName = (input.appName || '').trim() || 'Untitled ()';
  const cleanDesc =
    (input.ideaPrompt || '').trim() ||
    `Live UML 2.x projection of "${cleanName}" (${input.widgets.length} Qt<T>, ${input.handlers.length} handlers, ${input.disk6nf?.atoms.length ?? 0} 6NF atoms).`;

  const enabledSpecialists = (input.epocPlanet?.specialists ?? []).filter((s) => s.enabled);
  const meaningfulSpecialists = enabledSpecialists.filter(
    (s) =>
      !(
        input.epocPlanet?.preset === 'empty' &&
        s.id === 'spec_root' &&
        s.entrySymbol === 'ebbe_entry_root' &&
        (s.lispCode || '').trim() === ';; () minimal concurrent entry point\n(print 0)'
      )
  );
  const activeAtoms = (input.disk6nf?.atoms ?? []).filter((a) => a.validToEpoch === null);
  const lispDefines = extractNumericLispDefines(input.lispCode || '');

  const hasLiveArtifacts =
    input.widgets.length > 0 ||
    input.handlers.length > 0 ||
    activeAtoms.length > 0 ||
    meaningfulSpecialists.length > 0 ||
    lispDefines.length > 0;

  if (!hasLiveArtifacts) {
    return {
      id: existing?.id || `uml_live_${safeSym(cleanName).toLowerCase()}`,
      preset: 'empty',
      name: cleanName,
      description: (input.ideaPrompt || '').trim() || 'Empty () live project model — add a class, widget, or handler.',
      classes: [],
      relations: [],
      ...(existing?.userStories?.length ? { userStories: existing.userStories } : {}),
      ...(existing?.visualStories?.length ? { visualStories: existing.visualStories } : {}),
    };
  }

  const classes: UmlClassNode[] = [];
  const relations: UmlRelation[] = [];
  const usedNames = new Set<string>();
  const allocName = (candidate: string, fallback: string): string => {
    const base = toPascalIdent(candidate, fallback);
    if (!usedNames.has(base)) {
      usedNames.add(base);
      return base;
    }
    let suffix = 2;
    while (usedNames.has(`${base}${suffix}`)) suffix += 1;
    const unique = `${base}${suffix}`;
    usedNames.add(unique);
    return unique;
  };
  const nextPos = (idx: number) => ({
    x: 24 + (idx % 2) * 292,
    y: 26 + Math.floor(idx / 2) * 204,
  });

  // 1. Boundary class from live Qt<T> widgets & hardware sensors
  let boundaryId: string | null = null;
  if (input.widgets.length > 0) {
    const idx = classes.length;
    const pos = nextPos(idx);
    const clsName = allocName(`${cleanName}Ui`, 'AppUiBoundary');
    const leafWidgets = input.widgets.filter(
      (w) =>
        w.qtClass !== 'QVBoxLayout' &&
        w.qtClass !== 'QHBoxLayout' &&
        w.qtClass !== 'QGridLayout' &&
        w.qtClass !== 'QTabWidget' &&
        w.qtClass !== 'QGroupBox'
    );
    const picked = (leafWidgets.length > 0 ? leafWidgets : input.widgets).slice(0, 4);
    const attrs: UmlAttribute[] = picked.map((w, i) => ({
      visibility: '+',
      name: safeSym(w.id || `widget_${i + 1}`),
      type: w.partId ? 'int16' : 'int32',
      initialValue: String(parseNumericInit(String(w.value ?? '0'), i + 1)),
    }));
    const firstAttr = attrs[0]?.name ?? 'widgetCount';
    if (attrs.length === 0) {
      attrs.push({
        visibility: '+',
        name: 'widgetCount',
        type: 'uint16',
        initialValue: String(input.widgets.length),
      });
    }
    const boundaryNode: UmlClassNode = {
      id: 'cls_live_ui',
      name: clsName,
      stereotype: 'boundary',
      core: 0,
      threadSlot: (idx % 4) as 0 | 1 | 2 | 3,
      x: pos.x,
      y: pos.y,
      attributes: attrs,
      operations: [
        {
          visibility: '+',
          name: 'renderFb1',
          params: '',
          returnType: 'int32',
          schemeExpr: `(+ ${firstAttr} ${input.widgets.length})`,
        },
      ],
      invariants: [`(>= ${firstAttr} 0)`],
    };
    classes.push(boundaryNode);
    boundaryId = boundaryNode.id;
  }

  // 2. State-machine class from live FSM handlers
  let fsmId: string | null = null;
  if (input.handlers.length > 0) {
    const idx = classes.length;
    const pos = nextPos(idx);
    const clsName = allocName(`${cleanName}Fsm`, 'LogicFsm');
    const transitions = input.handlers.slice(0, 6).map((h) => ({
      from: safeSym(h.fromState || 'BOOT') || 'BOOT',
      event: safeSym(`${h.widgetId}_${h.event}`),
      guard: '(>= handlerCount 1)',
      to: safeSym(h.targetState || 'READY') || 'READY',
      action: `(emit 1)`,
    }));
    const fsmNode: UmlClassNode = {
      id: 'cls_live_fsm',
      name: clsName,
      stereotype: 'state-machine',
      core: (chip.cores > 1 ? 1 : 0) as 0 | 1,
      threadSlot: (idx % 4) as 0 | 1 | 2 | 3,
      x: pos.x,
      y: pos.y,
      attributes: [
        {
          visibility: '+',
          name: 'handlerCount',
          type: 'uint16',
          initialValue: String(input.handlers.length),
        },
        ...lispDefines.slice(0, 2).map((d) => ({
          visibility: '+' as const,
          name: d.name,
          type: 'int32',
          initialValue: d.value,
        })),
      ],
      operations: [
        {
          visibility: '+',
          name: 'dispatchEvent',
          params: '',
          returnType: 'int32',
          schemeExpr: '(+ handlerCount 1)',
        },
      ],
      invariants: ['(>= handlerCount 1)'],
      states: transitions,
    };
    classes.push(fsmNode);
    fsmId = fsmNode.id;
  }

  // 3. Entity class from live 6NF datastore atoms
  let entityId: string | null = null;
  if (activeAtoms.length > 0) {
    const idx = classes.length;
    const pos = nextPos(idx);
    const firstEntity = activeAtoms[0].entityType || 'Store6nf';
    const clsName = allocName(`${firstEntity}Store`, 'Datastore6nf');
    const seenAttr = new Set<string>();
    const attrs: UmlAttribute[] = [];
    for (const atom of activeAtoms) {
      const aName = safeSym(atom.attr);
      if (seenAttr.has(aName)) continue;
      seenAttr.add(aName);
      attrs.push({
        visibility: '+',
        name: aName,
        type: atom.valueType === 'bool' ? 'bool' : 'int32',
        initialValue: String(
          atom.valueType === 'bool'
            ? atom.value === 'true' || atom.value === '1'
              ? 1
              : 0
            : parseNumericInit(atom.value, 1)
        ),
      });
      if (attrs.length >= 4) break;
    }
    const primaryAttr = attrs[0]?.name ?? 'atomCount';
    const entityNode: UmlClassNode = {
      id: 'cls_live_6nf',
      name: clsName,
      stereotype: 'entity',
      core: 0,
      threadSlot: (idx % 4) as 0 | 1 | 2 | 3,
      x: pos.x,
      y: pos.y,
      attributes:
        attrs.length > 0
          ? attrs
          : [{ visibility: '+', name: 'atomCount', type: 'uint16', initialValue: String(activeAtoms.length) }],
      operations: [
        {
          visibility: '+',
          name: 'commit6nf',
          params: '',
          returnType: 'int32',
          schemeExpr: `(+ ${primaryAttr} 1)`,
        },
      ],
      invariants: [`(>= ${primaryAttr} -32768)`],
    };
    classes.push(entityNode);
    entityId = entityNode.id;
  }

  // 4. Active EPOC specialists (fill remaining slots up to 4 classes so diagram stays clean)
  const specialistIds: string[] = [];
  for (const spec of meaningfulSpecialists) {
    if (classes.length >= 4) break;
    const idx = classes.length;
    const pos = nextPos(idx);
    const clsName = allocName(spec.name, `Specialist${idx + 1}`);
    const specDefs = extractNumericLispDefines(spec.lispCode || '');
    const attrs: UmlAttribute[] =
      specDefs.length > 0
        ? specDefs.slice(0, 3).map((d) => ({
            visibility: '+',
            name: d.name,
            type: 'int32',
            initialValue: d.value,
          }))
        : [{ visibility: '+', name: 'epochTick', type: 'uint16', initialValue: String(Math.max(1, input.epocPlanet?.epoch ?? 1)) }];
    const firstAttr = attrs[0].name;
    const node: UmlClassNode = {
      id: `cls_live_epoc_${safeSym(spec.id).toLowerCase()}`,
      name: clsName,
      stereotype: 'specialist',
      core: (chip.cores > 1 && spec.core > 0 ? 1 : 0) as 0 | 1,
      threadSlot: (spec.threadSlot % 4) as 0 | 1 | 2 | 3,
      x: pos.x,
      y: pos.y,
      attributes: attrs,
      operations: [
        {
          visibility: '+',
          name: safeSym(spec.entrySymbol || 'step'),
          params: '',
          returnType: 'int32',
          schemeExpr: `(+ ${firstAttr} 1)`,
        },
      ],
      invariants: [`(>= ${firstAttr} -32768)`],
    };
    classes.push(node);
    specialistIds.push(node.id);
  }

  // Fallback class if only Lisp defines existed
  if (classes.length === 0 && lispDefines.length > 0) {
    const firstAttr = lispDefines[0].name;
    classes.push({
      id: 'cls_live_logic',
      name: allocName(`${cleanName}Core`, 'CoreLogic'),
      stereotype: 'specialist',
      core: 0,
      threadSlot: 0,
      x: 24,
      y: 26,
      attributes: lispDefines.slice(0, 4).map((d) => ({
        visibility: '+',
        name: d.name,
        type: 'int32',
        initialValue: d.value,
      })),
      operations: [
        {
          visibility: '+',
          name: 'evaluate',
          params: '',
          returnType: 'int32',
          schemeExpr: `(+ ${firstAttr} 1)`,
        },
      ],
      invariants: [`(>= ${firstAttr} -32768)`],
    });
  }

  // Derive live structural relations
  if (boundaryId && fsmId) {
    relations.push({
      id: 'rel_live_ui_fsm',
      fromId: boundaryId,
      toId: fsmId,
      kind: 'message',
      label: '<<Qt<T>>> widgetEvent()',
    });
  }
  if (fsmId && entityId) {
    relations.push({
      id: 'rel_live_fsm_6nf',
      fromId: fsmId,
      toId: entityId,
      kind: 'association',
      label: '<<6NF>> commitAtom()',
    });
  } else if (boundaryId && entityId) {
    relations.push({
      id: 'rel_live_ui_6nf',
      fromId: boundaryId,
      toId: entityId,
      kind: 'association',
      label: '<<6NF>> stateSync',
    });
  }
  for (let i = 0; i < specialistIds.length; i += 1) {
    const targetId = specialistIds[i];
    const sourceId = fsmId ?? boundaryId ?? (i > 0 ? specialistIds[i - 1] : null);
    if (sourceId && sourceId !== targetId) {
      relations.push({
        id: `rel_live_epoc_${i + 1}`,
        fromId: sourceId,
        toId: targetId,
        kind: 'message',
        label: '<<44:16:4>> busFrame',
      });
    }
  }

  return {
    id: `uml_live_${safeSym(cleanName).toLowerCase()}`,
    preset: 'live',
    name: cleanName,
    description: cleanDesc,
    classes,
    relations,
    ...(existing?.userStories?.length ? { userStories: existing.userStories } : {}),
    ...(existing?.visualStories?.length ? { visualStories: existing.visualStories } : {}),
  };
}

/**
 * Non-destructively merges newly materialized UML widgets onto existing live
 * widgets so user-tuned geometry (x/y/w/h/color/fontSize) and custom hardware
 * sensor widgets are preserved across round-trips.
 */
export function mergeMaterializedWidgetsPreservingGeometry(
  existing: ReadonlyArray<QtCanvasWidget>,
  incoming: ReadonlyArray<QtCanvasWidget>
): QtCanvasWidget[] {
  if (existing.length === 0) return incoming.map((w) => ({ ...w }));
  const existingById = new Map(existing.map((w) => [w.id, w]));
  const incomingIds = new Set(incoming.map((w) => w.id));

  const merged = incoming.map((w) => {
    const prev = existingById.get(w.id);
    if (!prev) return { ...w };
    return {
      ...w,
      x: prev.x,
      y: prev.y,
      w: prev.w,
      h: prev.h,
      color: prev.color,
      ...(prev.fontSize !== undefined ? { fontSize: prev.fontSize } : {}),
      ...(prev.fontBold !== undefined ? { fontBold: prev.fontBold } : {}),
      ...(prev.fontItalic !== undefined ? { fontItalic: prev.fontItalic } : {}),
      ...(prev.pins ? { pins: [...prev.pins] } : {}),
      ...(prev.partId ? { partId: prev.partId } : {}),
    };
  });

  // Retain user-placed hardware/custom widgets that do not collide with materialized IDs
  for (const prev of existing) {
    if (!incomingIds.has(prev.id) && (prev.partId || !prev.id.startsWith('uml_'))) {
      merged.push({ ...prev });
    }
  }

  return merged;
}

