/**
 * ESP32-S3 IDE Teaching Guide Engine
 *
 * Provides a classroom-ready, 8-lab sequential studio curriculum matching the
 * exact workflow of the stand-alone ESP32-S3 IDE, complete with checkable lab
 * steps, instructor notes, common pitfalls, a 4-week syllabus pacing table,
 * hardware safety & boot diagnostics cheat sheet, and live VM sanity checks.
 */

export type GuideIdeTab =
  | 'hwa'
  | 'tensor'
  | 'idea'
  | 'wysiwyg'
  | 'handlers'
  | 'logic'
  | 'debug'
  | 'trace'
  | 'kit'
  | 'http'
  | 'datastore'
  | 'quadbit5d'
  | 'narrative'
  | 'voxel'
  | 'library'
  | 'package';

export interface Esp32GuideLab {
  id: string;
  number: string;
  week: string;
  duration: string;
  title: string;
  subtitle: string;
  ideTab: GuideIdeTab;
  bookChapterId: string;
  objective: string;
  steps: ReadonlyArray<string>;
  observableOutcome: string;
  instructorNote: string;
  pitfall: string;
  verifyExample: {
    title: string;
    mode: 'lisp' | 'asm';
    code: string;
    expectedOutput: string[];
  };
}

export interface Esp32SyllabusRow {
  session: string;
  topic: string;
  bookChapters: string;
  labId: string;
  deliverable: string;
}

export interface Esp32QuickRefRow {
  category: 'GPIO Safety' | 'Boot Magic' | 'Serial REPL' | 'DMA / SRAM';
  key: string;
  value: string;
  note: string;
}

export const ESP32_GUIDE_LABS: ReadonlyArray<Esp32GuideLab> = [
  {
    id: 'lab-01-empty-hwa',
    number: '01',
    week: 'Week 1 · Session 1',
    duration: '20 min',
    title: 'Start Empty () & Explore HWA Edit Mode',
    subtitle: 'Navigate the 5D → 4D → 3D → 2D → 1D → quadbit || () projection cascade.',
    ideTab: 'hwa',
    bookChapterId: 'book-06-hwa-cascade',
    objective: 'Confirm the IDE boots cleanly at empty () stasis and trace how editing one dimension updates the others.',
    steps: [
      'Click "() Empty" inside 5D Manifold & App to verify 0 widgets, 0 handlers, and 0 active 6NF rows.',
      'Toggle between "All 6" matrix view and focused 5D / 1D / qb||() split view.',
      'Click quadbit preset chips (0x7, 0xA, 0xF) and press "Emit Seed" to push a minimal seed into 1D Lisp.',
      'Confirm the 1D ASM pane compiles with 0 errors and shows live cycle and heap counts.',
    ],
    observableOutcome: 'Empty () baseline compiles cleanly; toggling quadbit || () updates the seal checksum across the cascade strip.',
    instructorNote: 'Starting from () prevents students from mistaking preloaded demos for compiler magic. Ask them to name what STAS (0x00) guarantees before adding any UI widget.',
    pitfall: 'Students sometimes skip clicking "() Empty" after experimenting with a template and wonder why old 6NF rows remain in 4D.',
    verifyExample: {
      title: 'Confirm STAS empty unit',
      mode: 'lisp',
      code: `; Lab 01 — baseline empty unit ()
(emit ())
(emit 'STAS_OK)`,
      expectedOutput: ['()', 'STAS_OK'],
    },
  },
  {
    id: 'lab-02-tensor-idea',
    number: '02',
    week: 'Week 1 · Session 2',
    duration: '25 min',
    title: 'Brainstorm an Idea & Inspect the 5D Tensor',
    subtitle: 'Turn a natural-language app brief into a traceable datum/factum 3D flow.',
    ideTab: 'idea',
    bookChapterId: 'book-07-tensor-5d',
    objective: 'Generate a structured blueprint (BE <>) and inspect its end-to-end 5D code-paths before writing custom code.',
    steps: [
      'Open the "Idea" stage and pick the Thermostat or Sensor HUD prompt (or type a custom device idea).',
      'Inspect the generated Qt<T> widgets, Lisp handlers, and initial 6NF schema, then click Accept Blueprint.',
      'Switch to "5D 3D" and orbit the tensor graph from Idea inception through Flash ZIP.',
      'Click any node to distinguish open datums (active facts) from closed factums (history).',
    ],
    observableOutcome: 'The 5D Tensor renders connected spines across all five dimensions with live datum/factum counts.',
    instructorNote: 'Emphasize that every UI widget, handler edge, and 6NF atom traces back to an explicit user intent — nothing is orphaned.',
    pitfall: 'Using the Simulator directly without checking the 5D Tensor hides whether handlers actually persist to the 6NF layer.',
    verifyExample: {
      title: 'Compose Be <> bridge spine',
      mode: 'lisp',
      code: `; Lab 02 — blueprint bridge
Be <> := (. asm (. lisp ()))
(emit <>)`,
      expectedOutput: ['(asm lisp)'],
    },
  },
  {
    id: 'lab-03-wysiwyg-ui',
    number: '03',
    week: 'Week 2 · Session 1',
    duration: '25 min',
    title: 'Compose a Zero-Moc Qt<T> UI Layout',
    subtitle: 'Drag, size, and inspect typed elements fitting ST7789, ILI9341, or SSD1306.',
    ideTab: 'wysiwyg',
    bookChapterId: 'book-05-hwa-qt',
    objective: 'Place at least three Qt<T> UI controls (e.g., QLabel, QLCDNumber, QPushButton) within screen bounds and apply to the IDE.',
    steps: [
      'Select target display profile st7789_240 (240×240) or ssd1306_128 (128×64).',
      'Add a QLCDNumber for live readings, a QProgressBar for normalized range, and a QPushButton for user actions.',
      'Inspect the generated Lisp, ASM, and header-only C++17 layout strip below the canvas.',
      'Click Apply to IDE so /dev/fb1 reflects your new layout.',
    ],
    observableOutcome: 'Widgets stay strictly clamped inside the display bounds and emit valid zero-moc C++17 structs.',
    instructorNote: 'Have students switch profiles between ST7789 (240×240) and SSD1306 (128×64) to observe automatic clamping and SRAM budget recalculation.',
    pitfall: 'Renaming a widget ID without updating references can confuse beginners — remind them the IDE automatically renames linked handlers.',
    verifyExample: {
      title: 'Extract interposed Qt<T> layer',
      mode: 'lisp',
      code: `; Lab 03 — Qt<T> at cadr
HWA := (. asm (. Qt<T> (. lisp ())))
(emit (car (cdr HWA)))`,
      expectedOutput: ['Qt<T>'],
    },
  },
  {
    id: 'lab-04-cqnl-hardware',
    number: '04',
    week: 'Week 2 · Session 2',
    duration: '25 min',
    title: 'Bind Sensors & Displays via CQNL Native Library',
    subtitle: 'Add ESP32-S3 Lab Kit sensors and displays directly as typed Qt<T> bindings with GPIO checks.',
    ideTab: 'hwa',
    bookChapterId: 'book-09-cqnl-native',
    objective: 'Bind multiple real-world parts (+NTC, +HC-SR04, +Servo, +LCD) and verify collision-free GPIO pin assignments.',
    steps: [
      'In HWA Edit → 3D HW & GPIO Spatial, click +NTC, +HC-SR04, +Servo, and +LCD.',
      'Confirm the footer reads "GPIO safe" for default pins (1, 14/21, 21, 41/42).',
      'Temporarily type reserved pin 19 (USB D-) or 33 (PSRAM) into a GPIO field to observe the red safety warning.',
      'Restore a safe GPIO and verify the badge returns to green "GPIO safe".',
    ],
    observableOutcome: 'All 4 bound hardware parts appear in 3D, 2D, and cqnl_native.h with zero reserved pin conflicts.',
    instructorNote: 'Letting students intentionally trigger a reserved-pin error in software builds strong instinct before they ever plug wires into a real ESP32-S3.',
    pitfall: 'Avoid assigning GPIO19/20 (USB flashing), GPIO26–32 (SPI Flash), or GPIO33–37 (Octal PSRAM on N16R8 boards).',
    verifyExample: {
      title: 'Check NTC thermistor integer curve',
      mode: 'lisp',
      code: `; Lab 04 — NTC conversion
(emit (+ 10 (/ 1536 128)))`,
      expectedOutput: ['22'],
    },
  },
  {
    id: 'lab-05-virtual-handlers',
    number: '05',
    week: 'Week 3 · Session 1',
    duration: '30 min',
    title: 'Exercise Virtual Sensor Handlers & FSM Compilation',
    subtitle: 'Run read, move, press, display, tone, shift, capture, and sync without physical wiring.',
    ideTab: 'handlers',
    bookChapterId: 'book-10-virtual-handlers',
    objective: 'Inspect auto-generated VH handlers, simulate sensor verbs step by step, and verify zero-moc C++17 dispatch output.',
    steps: [
      'Open the "FSM" tab and review the Virtual Sensor Connections bar above the handler list.',
      'Click "Gen Virtual" if any bound hardware part lacks a VH-badged handler.',
      'Click Read, Move, and Display repeatedly to cycle through realistic deterministic sensor readings.',
      'Toggle "Virtual C++17" to inspect namespace cqnl::virtual_hw (zero Q_OBJECT, zero slots:) and verify 0 errors.',
    ],
    observableOutcome: 'Every virtual handler compiles cleanly on the VM, transitions the FSM graph, and updates linked UI widgets.',
    instructorNote: 'Point out the BAN3 clamp block inside every virtual handler: sensor spikes never overflow fixed-point ranges or crash downstream widgets.',
    pitfall: 'Remember that display widgets emit display verbs, actuators use move, audio uses tone, and 74HC595 uses shift — each verb matches physical behavior.',
    verifyExample: {
      title: 'Clamped servo move handler',
      mode: 'lisp',
      code: `; Lab 05 — virtual SG90 servo clamp
(define angle 135)
(define safe (if (< angle 0) 0 (if (> angle 180) 180 angle)))
(emit safe)
(emit 'MOVED)`,
      expectedOutput: ['135', 'MOVED'],
    },
  },
  {
    id: 'lab-06-datastore-6nf',
    number: '06',
    week: 'Week 3 · Session 2',
    duration: '20 min',
    title: 'Audit Time-Travel History in 6NF Datastore',
    subtitle: 'Verify open datums, closed factums, and zero-NULL persistence on Flash.',
    ideTab: 'datastore',
    bookChapterId: 'book-11-datastore-6nf',
    objective: 'Update an attribute twice and prove the previous value survives as a closed historical factum.',
    steps: [
      'Open the "6NF" stage after triggering virtual sensor steps in Lab 05.',
      'Manually commit a new reading for the same entity and attribute.',
      'Inspect the temporal epoch table: confirm the old row has validToEpoch set while the new row remains open (null).',
      'Review the generated src/datastore_6nf.h and data/dataset.6nf.json preview.',
    ],
    observableOutcome: 'Zero NULL cells exist and every state transition leaves an auditable historical record.',
    instructorNote: 'Contrast 6NF atomic append logs with traditional UPDATE-in-place tables — ideal discussion for IoT telemetry and deterministic debugging.',
    pitfall: 'Resetting to empty () clears the simulated disk in localStorage; export the Flash ZIP before resetting if you want to keep a dataset.',
    verifyExample: {
      title: 'Verify atomic 6NF fact structure',
      mode: 'lisp',
      code: `; Lab 06 — single irreducible fact
(emit (. 'sensor (. 'ntc_1 (. 'temp_c (. 28 ())))))`,
      expectedOutput: ['(sensor ntc_1 temp_c 28)'],
    },
  },
  {
    id: 'lab-07-sim-trace',
    number: '07',
    week: 'Week 4 · Session 1',
    duration: '25 min',
    title: 'Signal Tracing, /dev/fb1 Surface & HTTP /dev/fb0',
    subtitle: 'Step through SPI waveforms, CS/SCLK/MOSI/DC lines, and live interactive widgets.',
    ideTab: 'trace',
    bookChapterId: 'book-14-spi-tracing',
    objective: 'Interact with live widgets on /dev/fb1 and trace how commands vs pixel data traverse the SPI2 bus.',
    steps: [
      'Open "Sim" and click a bound hardware widget or its verb chip (e.g., DISPLAY / READ) inside App View.',
      'Verify the readout footer updates live with the virtual verb trace and OUT value.',
      'Click through timing steps T0–T7 in the Logic Analyzer to trace CS=LOW, DC=0 command, and DC=1 DMA pixels.',
      'Switch briefly to "HTTP" to inspect /dev/fb0 and /dev/fb1 dual framebuffer carrier binding.',
    ],
    observableOutcome: 'Wire tracer illuminates the active GPIO jumper in sync with the logic analyzer and live ST7789 display.',
    instructorNote: 'Ask students to locate the exact tick where DC flips from LOW (command 0x2C RAMWR) to HIGH (RGB565 pixel stream).',
    pitfall: 'Always connect common GND and 3.3V logic when moving from simulator to physical TFT panels.',
    verifyExample: {
      title: 'Check SPI command constants',
      mode: 'lisp',
      code: `; Lab 07 — CASET (0x2A) and RAMWR (0x2C)
(emit (. 42 (. 44 ())))`,
      expectedOutput: ['(42 44)'],
    },
  },
  {
    id: 'lab-08-kit-flash',
    number: '08',
    week: 'Week 4 · Session 2',
    duration: '30 min',
    title: 'Lab Kit Projects & Flash ZIP Deployment',
    subtitle: 'Validate SRAM budgets, golden Q16.16 parity, and export PlatformIO firmware.',
    ideTab: 'package',
    bookChapterId: 'book-16-flash-zip',
    objective: 'Inspect the complete 18-file Flash ZIP archive and confirm build/upload readiness for physical ESP32-S3 hardware.',
    steps: [
      'Check "Lab Kit" to review ESP32-S3 Sensor & Actuator Lab Kit project presets and wiring notes.',
      'Open "ZIP" and inspect src/main.cpp, src/cqnl_native.h, src/qt_handlers.h, src/datastore_6nf.h, and docs/trace_5d.json.',
      'Verify SRAM usage stays comfortably under 512 KB (enable Strip DMA to save >93% display RAM).',
      'Download Flash ZIP and review platformio.ini + docs/wiring.txt prior to running pio run -t upload.',
    ],
    observableOutcome: 'Valid 18-file PKZIP archive downloads containing firmware, native headers, virtual handlers, 6NF data, and 5D provenance.',
    instructorNote: 'Have students verify the golden contraction output 8192 (0x00002000) in both the browser VM and over USB CDC Serial at 115200 baud.',
    pitfall: 'Forgetting to toggle Strip DMA on ILI9341 (320×240) inflates display RAM from 10.0 KB to 153.6 KB.',
    verifyExample: {
      title: 'Golden Q16.16 damp parity check',
      mode: 'lisp',
      code: `; Lab 08 — golden 0x10000 -> 0x2000
(define (smul x s) (/ (* x s) 65536))
(emit (smul (smul (smul 65536 32768) 32768) 32768))`,
      expectedOutput: ['8192'],
    },
  },
];

export const ESP32_SYLLABUS_ROWS: ReadonlyArray<Esp32SyllabusRow> = [
  { session: 'Wk 1 · S1', topic: 'Empty () Stasis & HWA Edit Cascade', bookChapters: 'Ch. 01, 06', labId: 'lab-01-empty-hwa', deliverable: 'Zero-error () & quadbit seed' },
  { session: 'Wk 1 · S2', topic: 'Idea Inception & 5D Tensor Trace', bookChapters: 'Ch. 02, 07', labId: 'lab-02-tensor-idea', deliverable: 'Exported 5D trace_5d.json' },
  { session: 'Wk 2 · S1', topic: 'Zero-Moc Qt<T> WYSIWYG Layout', bookChapters: 'Ch. 03, 05', labId: 'lab-03-wysiwyg-ui', deliverable: 'Multi-widget /dev/fb1 screen' },
  { session: 'Wk 2 · S2', topic: 'CQNL Native Library & GPIO Safety', bookChapters: 'Ch. 04, 09', labId: 'lab-04-cqnl-hardware', deliverable: '4 safe bound hardware parts' },
  { session: 'Wk 3 · S1', topic: 'Virtual Sensor Handlers & FSM', bookChapters: 'Ch. 10', labId: 'lab-05-virtual-handlers', deliverable: '0-error VH suite + C++17 table' },
  { session: 'Wk 3 · S2', topic: '6NF Temporal Datastore & Factums', bookChapters: 'Ch. 11', labId: 'lab-06-datastore-6nf', deliverable: 'Multi-epoch dataset.6nf.json' },
  { session: 'Wk 4 · S1', topic: 'SPI Logic Analyzer & /dev/fb0/1', bookChapters: 'Ch. 12–14', labId: 'lab-07-sim-trace', deliverable: 'Verified T0–T7 bus trace' },
  { session: 'Wk 4 · S2', topic: 'Strip DMA, Parity & Flash ZIP', bookChapters: 'Ch. 15–16', labId: 'lab-08-kit-flash', deliverable: 'Deployable 18-file Flash ZIP' },
];

export const ESP32_QUICK_REF_ROWS: ReadonlyArray<Esp32QuickRefRow> = [
  { category: 'GPIO Safety', key: 'FSPI Default', value: 'MOSI 11 · SCLK 12 · CS 10 · DC 9 · RST 8 · BL 7', note: 'Safe on ESP32-S3-DevKitC-1.' },
  { category: 'GPIO Safety', key: 'Do Not Use', value: '19/20 (USB) · 26–32 (Flash) · 33–37 (PSRAM)', note: 'Flagged automatically by validator.' },
  { category: 'GPIO Safety', key: 'Strapping Pins', value: '0 · 3 · 45 · 46', note: 'Avoid for active driven loads.' },
  { category: 'Boot Magic', key: 'STAS / 4dOS / HQ6T', value: '0x00 · 0x34644F53 · 0x48513654', note: 'Verified at boot before loop().' },
  { category: 'Boot Magic', key: 'BAN3 Sanctuary', value: '±0x7000 (±28672 Q16.16)', note: 'Clamps wave & sensor spikes.' },
  { category: 'Serial REPL', key: 'USB CDC Baud', value: '115200 · damp / ban3 / status / step', note: 'Golden damp output: 0x00002000 (8192).' },
  { category: 'DMA / SRAM', key: 'ST7789 240×240', value: '7.5 KB (16-row DMA) vs 115.2 KB full', note: 'Saves ~93% internal SRAM.' },
  { category: 'DMA / SRAM', key: 'ILI9341 320×240', value: '10.0 KB (16-row DMA) vs 153.6 KB full', note: 'Saves ~93% internal SRAM.' },
  { category: 'DMA / SRAM', key: 'SSD1306 128×64', value: '1.0 KB full 1bpp paged buffer', note: 'Ideal low-power monochrome target.' },
];
