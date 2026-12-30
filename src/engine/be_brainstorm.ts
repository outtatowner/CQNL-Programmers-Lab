import { generateTttDial2pBlueprint, isTttDial2pIdea } from './ttt_dial_2p';
/**
 * Pure-logic BE <> Idea Brainstorming & Blueprint Composer
 *
 * Transforms natural-language application ideas or starter templates into
 * complete end-to-end specs grounded in:
 *   Be <> := (. asm (. lisp ()))
 *   HWA   := (. asm (. Qt<T> (. lisp ())))
 *
 * Every generated blueprint outputs pixel-clamped mocless Qt<T> widgets fitted
 * to the selected ESP32-S3 display module, valid compilable Lisp source,
 * lowered assembly, and qt_ui_layout.h coordinates.
 */

import { getEsp32Profile, type Esp32DisplayProfile } from './esp32s3';
import { compileLispToAsm } from './lisp';
import {
  clampWidgetToScreen,
  defaultWysiwygWidgets,
  generateWysiwygCode,
  type QtCanvasWidget,
} from './qt_wysiwyg';
import { estimateMoclessRamBytes, getPlatformTarget, profileToPlatformTarget } from './qt_mocless';

export interface BeIdeaTemplate {
  id: string;
  title: string;
  category: string;
  prompt: string;
  description: string;
}

export const BE_IDEA_TEMPLATES: ReadonlyArray<BeIdeaTemplate> = [
  {
    id: 'thermostat',
    title: 'Smart Thermostat',
    category: 'Control',
    prompt: 'Build a smart thermostat with a temperature dial, target LCD readout, mode selector, heat toggle, and status bar.',
    description: 'PID-style setpoint dial, live LCD, mode combo, and guard toggle.',
  },
  {
    id: 'calculator',
    title: 'CQNL Calculator',
    category: 'Compute',
    prompt: 'Create a 4-operation integer calculator with LCD display and keypad grid running Lisp arithmetic on the VM.',
    description: 'Classic 16-key pad driving live VM arithmetic and SPI/USB tracing.',
  },
  {
    id: 'sensor_hud',
    title: 'Sensor Telemetry HUD',
    category: 'Monitoring',
    prompt: 'Design a sensor dashboard showing Q16.16 reading, DMA load bar, gain slider, sample log table, and refresh button.',
    description: 'Telemetry readout, BAN3 gain control, progress meter, and live log.',
  },
  {
    id: 'synth',
    title: 'Wave Synth Console',
    category: 'Audio',
    prompt: 'Make a sound synthesizer controller with frequency dial, resonance slider, waveform combo, mute checkbox, and emit button.',
    description: 'Rotary frequency dial, filter slider, waveform picker, and patch output.',
  },
  {
    id: 'timer',
    title: 'Countdown Timer',
    category: 'Utility',
    prompt: 'Build a countdown timer with epoch display, minute spinbox, progress bar, start/reset buttons, and alert banner.',
    description: 'Clock readout, spinbox preset, completion bar, and status feedback.',
  },
  {
    id: 'tracker',
    title: 'Habit & Task Panel',
    category: 'Productivity',
    prompt: 'Create a minimal daily habit tracker with task list, completion progress bar, radio priority selector, and quick add button.',
    description: 'Compact checklist panel with progress feedback and priority radio.',
  },
  {
    id: 'ttt_dial_2p',
    title: 'Tic-Tac-Toe Dial (2P)',
    category: 'Game',
    prompt:
      'Build a two-player human tic-tac-toe game with a rotary potentiometer dial selecting cell 0-8, a Place button to commit X/O, and Reset. X starts; alternate turns; show turn, cell, and board. Use only VM-safe Lisp: define emit if arithmetic. No make-6nf-entity helpers.',
    description: 'Rotary cell select · Place · Reset · two humans.',
  },
  {
    id: 'blank',
    title: 'Blank () Seed',
    category: 'Minimal',
    prompt: 'Start from an empty () unit canvas and add mocless Qt<T> bindings manually.',
    description: 'Pure () seed with zero preset widgets for custom exploration.',
  },
];

export interface BeBlueprint {
  id: string;
  title: string;
  summary: string;
  beExpression: string;
  domain: 'thermostat' | 'calculator' | 'sensor' | 'synth' | 'timer' | 'tracker' | 'custom' | 'blank';
  profile: Esp32DisplayProfile;
  features: string[];
  widgets: QtCanvasWidget[];
  lispCode: string;
  asmCode: string;
  cppLayout: string;
  estimatedRamBytes: number;
  platformSummary: string;
  asmOpCount: number;
  hasCompileErrors: boolean;
}

function titleFromPrompt(prompt: string, fallback: string): string {
  const clean = prompt.trim();
  if (!clean) return fallback;
  const match = clean.match(/(?:build|create|design|make)\s+(?:a|an|the)?\s*([^,.!]+?)(?:\s+with|\s+showing|\s+for|\s+running|$)/i);
  if (match && match[1]) {
    const words = match[1].trim().split(/\s+/).slice(0, 3);
    return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }
  return fallback;
}

function detectDomain(prompt: string): BeBlueprint['domain'] {
  const p = prompt.toLowerCase();
  if (!p || /\bblank\b|\bempty\s*\(\)/.test(p)) return 'blank';
  if (/thermostat|temp|heat|cool|hvac|pid|climate/.test(p)) return 'thermostat';
  if (/calc|keypad|arithmetic|math|sum|multiply/.test(p)) return 'calculator';
  if (/synth|audio|sound|wave|osc|music|tone|freq/.test(p)) return 'synth';
  if (/timer|countdown|clock|pomodoro|stopwatch|alarm/.test(p)) return 'timer';
  if (/habit|task|todo|check|track|note|list/.test(p)) return 'tracker';
  if (/sensor|telemetry|hud|monitor|dma|gauge|voltage|meter/.test(p)) return 'sensor';
  return 'custom';
}

function buildWidgetsForDomain(
  domain: BeBlueprint['domain'],
  profile: Esp32DisplayProfile
): QtCanvasWidget[] {
  const meta = getEsp32Profile(profile);
  const w = meta.hasScreen ? meta.width : 240;
  const h = meta.hasScreen ? meta.height : 240;
  const isOled = profile === 'ssd1306_128';

  const fit = (list: QtCanvasWidget[]) => list.map((item) => clampWidgetToScreen(item, w, h));

  if (domain === 'blank') return [];
  if (domain === 'calculator') return defaultWysiwygWidgets(profile, 'calculator');

  if (domain === 'thermostat') {
    if (isOled) {
      return fit([
        { id: 'hdr', qtClass: 'QLabel', label: 'Mode', x: 2, y: 2, w: 68, h: 12, action: '', value: 'HEAT · PID', color: 'slate' },
        { id: 'lcd', qtClass: 'QLCDNumber', label: 'Temp', x: 2, y: 16, w: 80, h: 28, action: '(emit 22)', value: '22', color: 'emerald' },
        { id: 'dial', qtClass: 'QDial', label: 'Set', x: 86, y: 12, w: 40, h: 36, action: '(clamp t 30)', value: '68', color: 'amber' },
        { id: 'bar', qtClass: 'QProgressBar', label: 'Duty', x: 2, y: 48, w: 124, h: 12, action: '', value: '62', color: 'sky' },
      ]);
    }
    return fit([
      { id: 'grp', qtClass: 'QGroupBox', label: 'Zone 1 Thermostat', x: 8, y: 8, w: w - 16, h: h - 38, action: '', value: '', color: 'slate' },
      { id: 'lcd', qtClass: 'QLCDNumber', label: 'Current °C', x: 16, y: 30, w: Math.round((w - 40) * 0.56), h: 52, action: '(emit 22)', value: '22', color: 'emerald' },
      { id: 'dial', qtClass: 'QDial', label: 'Target', x: w - 92, y: 28, w: 74, h: 58, action: '(* 2 11)', value: '64', color: 'amber' },
      { id: 'mode', qtClass: 'QComboBox', label: 'Mode', x: 16, y: 94, w: Math.round((w - 40) * 0.49), h: 26, action: '(emit 1)', value: 'Auto · Eco', color: 'sky' },
      { id: 'spin', qtClass: 'QSpinBox', label: 'Set°', x: w - 110, y: 94, w: 94, h: 26, action: '(+ 20 2)', value: '22', color: 'violet' },
      { id: 'heat', qtClass: 'QCheckBox', label: 'BAN3 Heat Guard', x: 16, y: 130, w: 148, h: 22, action: '(toggle heat)', value: 'true', color: 'emerald' },
      { id: 'duty', qtClass: 'QProgressBar', label: 'PWM Duty', x: 16, y: 160, w: w - 32, h: 20, action: '', value: '62', color: 'amber' },
      { id: 'apply', qtClass: 'QPushButton', label: 'Apply Setpoint', x: 16, y: h - 62, w: w - 32, h: 28, action: '(+ 18 4)', value: '', color: 'sky' },
      { id: 'stat', qtClass: 'QStatusBar', label: 'Status', x: 8, y: h - 24, w: w - 16, h: 18, action: '', value: 'PID nominal · 22°C', color: 'slate' },
    ]);
  }

  if (domain === 'synth') {
    if (isOled) {
      return fit([
        { id: 'lbl', qtClass: 'QLabel', label: 'Synth', x: 2, y: 2, w: 70, h: 12, action: '', value: 'SAW 440Hz', color: 'violet' },
        { id: 'freq', qtClass: 'QDial', label: 'Hz', x: 2, y: 16, w: 42, h: 34, action: '(emit 440)', value: '44', color: 'sky' },
        { id: 'res', qtClass: 'QSlider', label: 'Res', x: 48, y: 22, w: 76, h: 18, action: '(emit 64)', value: '64', color: 'violet' },
        { id: 'out', qtClass: 'QProgressBar', label: 'Level', x: 2, y: 50, w: 124, h: 12, action: '', value: '75', color: 'emerald' },
      ]);
    }
    return fit([
      { id: 'tabs', qtClass: 'QTabWidget', label: 'Synth Tabs', x: 8, y: 8, w: w - 16, h: 24, action: '', value: 'OSC | FLT | ENV', color: 'violet' },
      { id: 'lcd', qtClass: 'QLCDNumber', label: 'Freq Hz', x: 12, y: 38, w: w - 24, h: 40, action: '(emit 440)', value: '440', color: 'sky' },
      { id: 'dial', qtClass: 'QDial', label: 'Pitch', x: 12, y: 86, w: 76, h: 62, action: '(* 22 20)', value: '55', color: 'violet' },
      { id: 'wave', qtClass: 'QComboBox', label: 'Wave', x: 96, y: 88, w: w - 108, h: 26, action: '', value: 'Sawtooth', color: 'sky' },
      { id: 'mute', qtClass: 'QCheckBox', label: 'Gate Open', x: 96, y: 122, w: 120, h: 22, action: '', value: 'true', color: 'emerald' },
      { id: 'res', qtClass: 'QSlider', label: 'Res', x: 12, y: 156, w: w - 24, h: 24, action: '(emit 72)', value: '72', color: 'violet' },
      { id: 'btn', qtClass: 'QPushButton', label: 'Trigger 440 Hz', x: 12, y: h - 54, w: w - 24, h: 26, action: '(* 22 20)', value: '', color: 'emerald' },
      { id: 'stat', qtClass: 'QStatusBar', label: 'Audio', x: 8, y: h - 22, w: w - 16, h: 16, action: '', value: 'DAC ready · Q16.16', color: 'slate' },
    ]);
  }

  if (domain === 'timer') {
    if (isOled) {
      return fit([
        { id: 'clk', qtClass: 'QLCDNumber', label: 'Timer', x: 4, y: 4, w: 120, h: 26, action: '(emit 90)', value: '01:30', color: 'sky' },
        { id: 'bar', qtClass: 'QProgressBar', label: 'Left', x: 4, y: 34, w: 120, h: 12, action: '', value: '60', color: 'emerald' },
        { id: 'go', qtClass: 'QPushButton', label: 'Start', x: 4, y: 48, w: 58, h: 14, action: '(* 6 15)', value: '', color: 'emerald' },
        { id: 'rst', qtClass: 'QPushButton', label: 'Reset', x: 66, y: 48, w: 58, h: 14, action: '(reset 0)', value: '', color: 'rose' },
      ]);
    }
    return fit([
      { id: 'hdr', qtClass: 'QLabel', label: 'Title', x: 12, y: 10, w: w - 24, h: 18, action: '', value: 'Epoch Countdown Timer', color: 'slate' },
      { id: 'dt', qtClass: 'QDateTimeEdit', label: 'Clock', x: 12, y: 32, w: w - 24, h: 26, action: '', value: '00:01:30', color: 'sky' },
      { id: 'lcd', qtClass: 'QLCDNumber', label: 'Remaining', x: 12, y: 64, w: w - 24, h: 46, action: '(* 6 15)', value: '90', color: 'emerald' },
      { id: 'spin', qtClass: 'QSpinBox', label: 'Minutes', x: 12, y: 118, w: w - 24, h: 26, action: '(+ 1 2)', value: '3', color: 'violet' },
      { id: 'bar', qtClass: 'QProgressBar', label: 'Progress', x: 12, y: 152, w: w - 24, h: 20, action: '', value: '65', color: 'amber' },
      { id: 'go', qtClass: 'QPushButton', label: 'Start', x: 12, y: h - 56, w: Math.floor((w - 30) / 2), h: 28, action: '(* 6 15)', value: '', color: 'emerald' },
      { id: 'rst', qtClass: 'QPushButton', label: 'Reset', x: 18 + Math.floor((w - 30) / 2), y: h - 56, w: Math.floor((w - 30) / 2), h: 28, action: '(reset 0)', value: '', color: 'rose' },
      { id: 'stat', qtClass: 'QStatusBar', label: 'Status', x: 8, y: h - 22, w: w - 16, h: 16, action: '', value: 'Armed · 1 Hz tick', color: 'slate' },
    ]);
  }

  if (domain === 'tracker') {
    if (isOled) {
      return fit([
        { id: 'hdr', qtClass: 'QLabel', label: 'Tasks', x: 2, y: 2, w: 72, h: 12, action: '', value: '2/3 Done', color: 'emerald' },
        { id: 't1', qtClass: 'QCheckBox', label: 'Flash FW', x: 2, y: 18, w: 122, h: 14, action: '', value: 'true', color: 'emerald' },
        { id: 't2', qtClass: 'QCheckBox', label: 'Test fb1', x: 2, y: 34, w: 122, h: 14, action: '', value: 'true', color: 'sky' },
        { id: 'bar', qtClass: 'QProgressBar', label: 'Done', x: 2, y: 50, w: 124, h: 12, action: '', value: '67', color: 'emerald' },
      ]);
    }
    return fit([
      { id: 'hdr', qtClass: 'QLabel', label: 'Header', x: 12, y: 8, w: w - 24, h: 20, action: '', value: 'Daily Habit & Task List', color: 'slate' },
      { id: 'list', qtClass: 'QListWidget', label: 'Tasks', x: 12, y: 32, w: w - 24, h: 78, action: '', value: 'Flash ESP32 · Test fb1 · Log CRC', color: 'sky' },
      { id: 'prio', qtClass: 'QRadioButton', label: 'High Priority', x: 12, y: 118, w: 130, h: 22, action: '', value: 'true', color: 'rose' },
      { id: 'chk', qtClass: 'QCheckBox', label: 'Daily Sync', x: 12, y: 144, w: 120, h: 22, action: '', value: 'true', color: 'emerald' },
      { id: 'bar', qtClass: 'QProgressBar', label: 'Complete', x: 12, y: 170, w: w - 24, h: 18, action: '', value: '67', color: 'emerald' },
      { id: 'add', qtClass: 'QPushButton', label: '+ Log Complete', x: 12, y: h - 42, w: w - 24, h: 28, action: '(+ 2 1)', value: '', color: 'sky' },
    ]);
  }

  if (domain === 'sensor') {
    if (isOled) return defaultWysiwygWidgets(profile, 'sensor');
    return fit([
      { id: 'hdr', qtClass: 'QLabel', label: 'Header', x: 12, y: 8, w: w - 24, h: 18, action: '', value: 'CQNL Sensor HUD', color: 'slate' },
      { id: 'lcd', qtClass: 'QLCDNumber', label: 'Q16 Read', x: 12, y: 30, w: w - 24, h: 42, action: '(emit 8192)', value: '8192', color: 'emerald' },
      { id: 'tbl', qtClass: 'QTableWidget', label: 'Samples', x: 12, y: 78, w: w - 24, h: 52, action: '', value: 'CH0:8192 | CH1:4096', color: 'sky' },
      { id: 'gain', qtClass: 'QSlider', label: 'Gain', x: 12, y: 136, w: w - 24, h: 24, action: '(clamp g ban3)', value: '64', color: 'violet' },
      { id: 'bar', qtClass: 'QProgressBar', label: 'DMA', x: 12, y: 164, w: w - 24, h: 18, action: '', value: '38', color: 'amber' },
      { id: 'btn', qtClass: 'QPushButton', label: 'Sample Now', x: 12, y: h - 50, w: w - 24, h: 26, action: '(* 16 8)', value: '', color: 'sky' },
      { id: 'stat', qtClass: 'QStatusBar', label: 'Bus', x: 8, y: h - 20, w: w - 16, h: 16, action: '', value: 'SPI2 40 MHz · Nominal', color: 'slate' },
    ]);
  }

  // Custom general control surface
  return fit([
    { id: 'hdr', qtClass: 'QLabel', label: 'Title', x: 12, y: 10, w: w - 24, h: 20, action: '', value: 'BE <> Custom App', color: 'slate' },
    { id: 'lcd', qtClass: 'QLCDNumber', label: 'Output', x: 12, y: 34, w: w - 24, h: 42, action: '(* 6 7)', value: '42', color: 'sky' },
    { id: 'spin', qtClass: 'QSpinBox', label: 'Input', x: 12, y: 84, w: w - 24, h: 26, action: '(+ 20 22)', value: '42', color: 'violet' },
    { id: 'chk', qtClass: 'QCheckBox', label: 'Guard Active', x: 12, y: 118, w: 140, h: 22, action: '', value: 'true', color: 'emerald' },
    { id: 'bar', qtClass: 'QProgressBar', label: 'Load', x: 12, y: 148, w: w - 24, h: 18, action: '', value: '50', color: 'amber' },
    { id: 'run', qtClass: 'QPushButton', label: 'Evaluate', x: 12, y: h - 52, w: w - 24, h: 28, action: '(+ 20 22)', value: '', color: 'emerald' },
    { id: 'stat', qtClass: 'QStatusBar', label: 'Status', x: 8, y: h - 20, w: w - 16, h: 16, action: '', value: 'Ready · mocless Qt<T>', color: 'slate' },
  ]);
}

function defaultFeaturesForDomain(domain: BeBlueprint['domain']): string[] {
  switch (domain) {
    case 'thermostat':
      return ['Target temperature QDial + QSpinBox', 'BAN3 heating guard QCheckBox', 'PID duty cycle QProgressBar', 'Auto/Eco/Heat QComboBox'];
    case 'calculator':
      return ['QLCDNumber result readout', '4×4 QPushButton keypad matrix', 'Direct Lisp VM arithmetic dispatch', 'Live SPI/USB packet tracing'];
    case 'synth':
      return ['Tabbed OSC/FLT/ENV QTabWidget', 'Pitch QDial + resonance QSlider', 'Waveform QComboBox selector', 'Gate toggle and trigger button'];
    case 'timer':
      return ['QDateTimeEdit epoch clock', 'Minute QSpinBox preset', 'Completion QProgressBar', 'Start & Reset Lisp actions'];
    case 'tracker':
      return ['QListWidget task rows', 'Priority QRadioButton selector', 'Completion QProgressBar', 'Quick-add increment binding'];
    case 'sensor':
      return ['Q16.16 QLCDNumber readout', 'QTableWidget multi-channel log', 'BAN3 gain QSlider', 'DMA load bar & trigger'];
    case 'blank':
      return ['Minimal () unit state', 'Add any of 56 mocless Qt<T> elements', 'Zero starter overhead'];
    default:
      return ['QLCDNumber live output', 'QSpinBox parameter input', 'Guard toggle & load meter', 'Custom Lisp action button'];
  }
}

export function brainstormFromIdea(
  prompt: string,
  profile: Esp32DisplayProfile,
  explicitTitle?: string
): BeBlueprint {
  const domain = detectDomain(prompt);
  const fallbackTitle =
    domain === 'thermostat'
      ? 'Smart Thermostat'
      : domain === 'calculator'
        ? 'CQNL Calculator'
        : domain === 'synth'
          ? 'Wave Synth Console'
          : domain === 'timer'
            ? 'Countdown Timer'
            : domain === 'tracker'
              ? 'Habit Tracker'
              : domain === 'sensor'
                ? 'Sensor Telemetry HUD'
                : domain === 'blank'
                  ? 'Custom () App'
                  : 'BE Control Panel';

  const title = explicitTitle?.trim() || titleFromPrompt(prompt, fallbackTitle);
  const widgets = buildWidgetsForDomain(domain, profile);
  const generated = generateWysiwygCode(widgets, title, profile);
  const compiled = compileLispToAsm(generated.lisp);
  const asmOps = compiled.asm
    .split(/\r?\n/)
    .map((l) => l.replace(/;.*$/, '').trim())
    .filter(Boolean).length;
  const target = getPlatformTarget(profileToPlatformTarget(profile));
  const safeId = title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'be_app';

  const beExpression = `Be <> := (. asm (. Qt<T> (. lisp (${safeId} ${widgets.length}))))`;
  const estimatedRamBytes = estimateMoclessRamBytes(widgets.map((w) => w.qtClass));

  return {
    id: `bp_${safeId}`,
    title,
    summary:
      prompt.trim() ||
      `Generated ${widgets.length} mocless Qt<T> bindings targeting ${target.label}.`,
    beExpression,
    domain,
    profile,
    features: defaultFeaturesForDomain(domain),
    widgets,
    lispCode: generated.lisp,
    asmCode: generated.asm,
    cppLayout: generated.cpp,
    estimatedRamBytes,
    platformSummary: `${target.label} · ${target.backendMacro} · 0 moc overhead`,
    asmOpCount: asmOps,
    hasCompileErrors: compiled.errors.length > 0,
  };
}


/** Prefer the sealed VM-safe dial TTT blueprint when the idea matches. */
export function brainstormTttDial2pIfMatched(prompt: string): ReturnType<typeof generateTttDial2pBlueprint> | null {
  if (!isTttDial2pIdea(prompt)) return null;
  return generateTttDial2pBlueprint();
}
