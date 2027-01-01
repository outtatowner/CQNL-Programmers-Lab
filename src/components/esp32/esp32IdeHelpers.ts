import type { CalcOp } from '../../engine/esp32_ide';
import { CLEAN_STUDIO_APP_NAME } from '../../engine/student_self_app';
import type { UiHwaSpec } from '../../engine/ui_hwa';
import type { CodeLang } from '../CodeHighlight';

export type IdeTab =
  | 'studio'
  | 'quadbit5d'
  | 'narrative'
  | 'oscilloscope'
  | 'voxel'
  | 'sketch'
  | 'hwa'
  | 'tensor'
  | 'idea'
  | 'kit'
  | 'wysiwyg'
  | 'handlers'
  | 'logic'
  | 'debug'
  | 'trace'
  | 'http'
  | 'datastore'
  | 'library'
  | 'epoc'
  | 'uml'
  | 'cqnlnet'
  | 'teams'
  | 'components'
  | 'package'
  | 'guide';

export interface CalcState {
  display: string;
  acc: number | null;
  op: CalcOp | null;
  resetNext: boolean;
  lastA: number;
  lastB: number;
  lastOp: CalcOp;
  lastTrace: string;
}

export const EMPTY_APP_NAME = CLEAN_STUDIO_APP_NAME;

export const EMPTY_UI_SPEC: UiHwaSpec = {
  id: 'empty',
  name: EMPTY_APP_NAME,
  summary: 'Minimal () unit app waiting for Qt<T> widgets, Lisp logic, and 6NF datum rows.',
  wrapWithQt: true,
  includeFb0: true,
  columns: 2,
  widgets: [],
};

export const INITIAL_CALC: CalcState = {
  display: '0',
  acc: null,
  op: null,
  resetNext: true,
  lastA: 0,
  lastB: 0,
  lastOp: '+',
  lastTrace: '() empty unit seed',
};

export function filePathToLang(path: string): CodeLang {
  if (
    path.endsWith('.cpp') ||
    path.endsWith('.cc') ||
    path.endsWith('.cxx') ||
    path.endsWith('.c') ||
    path.endsWith('.h') ||
    path.endsWith('.hpp') ||
    path.endsWith('.ino')
  ) {
    return 'cpp';
  }
  if (path.endsWith('.lisp')) return 'lisp';
  if (path.endsWith('.asm')) return 'asm';
  if (path.endsWith('.ini') || path.endsWith('.csv')) return 'ini';
  if (path.endsWith('.json')) return 'json';
  if (path.endsWith('.html')) return 'html';
  return 'plain';
}

export function downloadBytes(bytes: Uint8Array, filename: string, mime: string): void {
  const safeCopy = new Uint8Array(bytes);
  const blob = new Blob([safeCopy], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
