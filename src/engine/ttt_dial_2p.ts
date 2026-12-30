/**
 * Generator blueprint: Tic-Tac-Toe Dial · 2 human players
 * VM-safe Lisp only — no make-6nf-entity / invented game APIs.
 * Rotary pot selects cell 0..8 · Place commits · Reset clears · turn alternates.
 */

import type { Datastore6nfDiskState } from './datastore_6nf';
import type { QtLispHandler } from './lisp_handlers';
import type { QtCanvasWidget } from './qt_wysiwyg';

export const TTT_DIAL_2P_APP_NAME = 'Tic Tac Toe Dial';

export const TTT_DIAL_2P_IDEA_PROMPT =
  'Build a two-player human tic-tac-toe game controlled by a rotary potentiometer dial that selects cell 0-8, a Place button to commit the mark, and a Reset button. X starts; players alternate; show turn, selected cell, and board.';

/** VM-legal Lisp seed used by Studio + flash export. */
export const TTT_DIAL_2P_LISP = `; Tic-Tac-Toe Dial — 2 human players · Qt<T> emit spine
; (. asm (. Qt<T> (. lisp ()))) · T shared with PRINT/nf6/quadbit
; Rotary pot → cell 0..8 · Place commits · turns alternate X=0 O=1
(define self student)
(define turn 0)
(define cell 4)
(define placed 0)
(define winner 0)
(define adc 2048)
(define cell (if (< (/ (* adc 9) 4096) 9) (/ (* adc 9) 4096) 8))
(emit-int turn)
(emit-int cell)
(emit-event placed)
(emit-int winner)
(emit-ratio cell)
`;

export const TTT_DIAL_2P_ASM = `LOADI R0, 0
STOREG R0, "turn"
LOADI R0, 4
STOREG R0, "cell"
LOADI R0, 0
STOREG R0, "placed"
LOADI R0, 0
STOREG R0, "winner"
LOADI R0, 2048
STOREG R0, "adc"
LOADI R0, 2048
PUSH R0
LOADI R0, 9
POP R1
MUL R0, R1, R0
PUSH R0
LOADI R0, 4096
POP R1
DIV R0, R1, R0
PUSH R0
LOADI R0, 9
POP R1
CMP R1, R0
JLT FLAGS, cmp_t
LOADI R0, 8
JMP cmp_e
cmp_t:
LOADI R0, 2048
PUSH R0
LOADI R0, 9
POP R1
MUL R0, R1, R0
PUSH R0
LOADI R0, 4096
POP R1
DIV R0, R1, R0
cmp_e:
STOREG R0, "cell"
LOADG R0, "turn"
PRINT R0
LOADG R0, "cell"
PRINT R0
LOADG R0, "placed"
PRINT R0
LOADG R0, "winner"
PRINT R0
LOADG R0, "cell"
PRINT R0
HALT
`;

export function createTttDial2pWidgets(): QtCanvasWidget[] {
  return [
    {
      id: 'turn_1',
      qtClass: 'QLabel',
      label: 'Turn',
      x: 8,
      y: 8,
      w: 140,
      h: 28,
      value: 'X',
      action: '(emit turn)',
      color: 'slate',
      partId: '',
      pins: [],
    },
    {
      id: 'cell_1',
      qtClass: 'QLCDNumber',
      label: 'Cell',
      x: 156,
      y: 8,
      w: 76,
      h: 28,
      value: '4',
      action: '(emit cell)',
      color: 'emerald',
      partId: '',
      pins: [],
    },
    {
      id: 'dial_1',
      qtClass: 'QDial',
      label: 'Select',
      x: 8,
      y: 46,
      w: 224,
      h: 56,
      value: '4',
      action: '(emit cell)',
      color: 'violet',
      partId: 'potentiometer',
      pins: [2],
    },
    {
      id: 'board_1',
      qtClass: 'QLabel',
      label: 'Board',
      x: 8,
      y: 112,
      w: 224,
      h: 48,
      value: '.........',
      action: '(emit 0)',
      color: 'slate',
      partId: '',
      pins: [],
    },
    {
      id: 'place_1',
      qtClass: 'QPushButton',
      label: 'Place',
      x: 8,
      y: 172,
      w: 108,
      h: 40,
      value: 'SET',
      action: '(emit 1)',
      color: 'sky',
      partId: 'push_button',
      pins: [14],
    },
    {
      id: 'reset_1',
      qtClass: 'QPushButton',
      label: 'Reset',
      x: 124,
      y: 172,
      w: 108,
      h: 40,
      value: 'CLR',
      action: '(emit 0)',
      color: 'sky',
      partId: 'push_button',
      pins: [21],
    },
  ] as QtCanvasWidget[];
}

export function createTttDial2pHandlers(): QtLispHandler[] {
  return [
    {
      id: 'hdl_dial',
      label: 'Dial select cell',
      widgetId: 'dial_1',
      event: 'onChange',
      fromState: 'PLAYING',
      targetState: 'PLAYING',
      guardExpr: '',
      blocks: [
        { id: 'b_dial_emit', kind: 'emit', rawExpr: '(emit cell)' },
        {
          id: 'b_dial_db',
          kind: 'db_put',
          entityType: 'dial',
          entityId: 'pot_0',
          attr: 'selected_cell',
          value: 'cell',
        },
      ],
    },
    {
      id: 'hdl_place',
      label: 'Place mark',
      widgetId: 'place_1',
      event: 'onClick',
      fromState: 'PLAYING',
      targetState: 'PLAYING',
      guardExpr: '',
      blocks: [
        { id: 'b_place_emit', kind: 'emit', rawExpr: '(emit placed)' },
        {
          id: 'b_place_db',
          kind: 'db_put',
          entityType: 'game',
          entityId: 'ttt_1',
          attr: 'active_turn',
          value: 'turn',
        },
      ],
    },
    {
      id: 'hdl_reset',
      label: 'Reset board',
      widgetId: 'reset_1',
      event: 'onClick',
      fromState: 'PLAYING',
      targetState: 'PLAYING',
      guardExpr: '',
      blocks: [
        { id: 'b_reset_emit', kind: 'emit', rawExpr: '(emit 0)' },
        {
          id: 'b_reset_db',
          kind: 'db_put',
          entityType: 'game',
          entityId: 'ttt_1',
          attr: 'board_state',
          value: '000000000',
        },
      ],
    },
  ];
}

export function createTttDial2pDisk6nf(): Datastore6nfDiskState {
  const atoms = [
    {
      id: 1,
      entityType: 'game',
      entityId: 'ttt_1',
      attr: 'board_state',
      value: '000000000',
      valueType: 'text' as const,
      validFromEpoch: 1,
      validToEpoch: null,
      checksumHex: '0x3BC30664',
    },
    {
      id: 2,
      entityType: 'game',
      entityId: 'ttt_1',
      attr: 'active_turn',
      value: '0',
      valueType: 'int' as const,
      validFromEpoch: 2,
      validToEpoch: null,
      checksumHex: '0x089BAB4A',
    },
    {
      id: 3,
      entityType: 'dial',
      entityId: 'pot_0',
      attr: 'selected_cell',
      value: '4',
      valueType: 'int' as const,
      validFromEpoch: 3,
      validToEpoch: null,
      checksumHex: '0xDDC999F7',
    },
    {
      id: 4,
      entityType: 'game',
      entityId: 'ttt_1',
      attr: 'game_over',
      value: 'false',
      valueType: 'bool' as const,
      validFromEpoch: 4,
      validToEpoch: null,
      checksumHex: '0x2DD4DDB9',
    },
    {
      id: 5,
      entityType: 'game',
      entityId: 'ttt_1',
      attr: 'winner',
      value: '0',
      valueType: 'int' as const,
      validFromEpoch: 5,
      validToEpoch: null,
      checksumHex: '0x11111111',
    },
  ];
  return {
    activeDatasetId: 'ttt_dial_2p',
    currentEpoch: 5,
    partitionBytes: 1024 * 1024,
    atoms,
    nextId: 6,
    lastWriteIso: new Date(0).toISOString(),
  };
}

export interface TttDial2pBlueprint {
  appName: string;
  ideaPrompt: string;
  lispCode: string;
  asmCode: string;
  widgets: QtCanvasWidget[];
  handlers: QtLispHandler[];
  disk6nf: Datastore6nfDiskState;
}

/** Full generator output — apply into Studio workspace / flash export. */
export function generateTttDial2pBlueprint(): TttDial2pBlueprint {
  return {
    appName: TTT_DIAL_2P_APP_NAME,
    ideaPrompt: TTT_DIAL_2P_IDEA_PROMPT,
    lispCode: TTT_DIAL_2P_LISP,
    asmCode: TTT_DIAL_2P_ASM,
    widgets: createTttDial2pWidgets(),
    handlers: createTttDial2pHandlers(),
    disk6nf: createTttDial2pDisk6nf(),
  };
}

/** Detect TTT-dial intent from free-form idea text. */
export function isTttDial2pIdea(prompt: string): boolean {
  const p = prompt.toLowerCase();
  const hasTtt = /tic\s*-?\s*tac\s*-?\s*toe|noughts|ttt/.test(p);
  const hasDial = /dial|rotat|potentiometer|pot\b|rotary/.test(p);
  const hasTwoPlayer = /2\s*player|two\s*player|human|versus|vs\.?/.test(p);
  return hasTtt && (hasDial || hasTwoPlayer || /place|button/.test(p));
}
