import type { ExampleProgram } from './types';
import { TTT_DIAL_2P_LISP } from './ttt_dial_2p';

/** Drop into EXAMPLES array or ExamplesView. */
export const TTT_DIAL_2P_EXAMPLE: ExampleProgram = {
  id: 'ttt-dial-2p',
  title: 'Tic-Tac-Toe Dial · 2P',
  mode: 'lisp',
  category: 'ESP32 Games',
  summary:
    'Two human players share a rotary dial (cell 0-8), Place, and Reset. VM-safe Lisp only.',
  expected: '0 / 4 / 0 / 0 / 4',
  code: TTT_DIAL_2P_LISP,
};
