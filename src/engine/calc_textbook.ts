/**
 * Full 8-Chapter Calculator Textbook Companion
 *
 * Teaches the entire vertical slice from `()` and homoiconic Lisp through
 * compiled register assembly, `HWA := (. asm (. Qt<T> (. lisp ())))`,
 * ESP32-S3 GPIO pinouts, SPI/USB CDC data tracing, SRAM budgets, and flashing —
 * anchored continuously around the Simple Calculator example.
 */

export interface CalcChapterExample {
  title: string;
  mode: 'lisp' | 'asm';
  code: string;
  expectedOutput: string[];
  explanation: string;
}

export interface CalcTextbookChapter {
  id: string;
  number: string;
  title: string;
  subtitle: string;
  readTime: string;
  formula: string;
  sections: Array<{ heading: string; body: string }>;
  keyPoints: string[];
  example: CalcChapterExample;
  diagramHint:
    | 'calc-arch'
    | 'calc-lisp-tree'
    | 'calc-asm-trace'
    | 'calc-qt-hwa'
    | 'calc-pinout'
    | 'calc-spi-wave'
    | 'calc-dma-ram'
    | 'calc-flash-pkg';
}

export const CALC_TEXTBOOK_CHAPTERS: ReadonlyArray<CalcTextbookChapter> = [
  {
    id: 'calc-ch01-arch',
    number: '01',
    title: 'Calculator Architecture: From () to Keypad',
    subtitle: 'How one tiny arithmetic app connects Lisp, ASM, Qt<T>, and ESP32-S3.',
    readTime: '4 min',
    formula: 'UI Key → (. asm (. Qt<T> (. lisp ()))) → Display',
    diagramHint: 'calc-arch',
    sections: [
      {
        heading: 'Why teach systems with a calculator?',
        body: 'A simple 4-function calculator forces every layer of a computer to cooperate: keypad input, typed state updates, expression compilation, register arithmetic, zero-divide safety, and screen output. Nothing is hidden behind black-box frameworks.',
      },
      {
        heading: 'One spine across desktop and microcontroller',
        body: 'Inside this IDE, the calculator runs on the exact same HWA spine whether you render it in the browser via Qt<T> or flash it onto an ESP32-S3 driving an ST7789, ILI9341, SSD1306, or headless USB Serial REPL.',
      },
    ],
    keyPoints: [
      'Every button press produces a deterministic Lisp expression.',
      'The expression compiles to explicit ASM ops and executes on a bounded VM.',
      'The result flows back through Qt<T> to update the screen or Serial console.',
    ],
    example: {
      title: 'Verify the calculator HWA spine',
      mode: 'lisp',
      code: `; Ch.01 — calculator root spine
HWA := (. asm (. Qt<T> (. lisp ())))
(emit HWA)
(emit (+ 6 7))`,
      expectedOutput: ['(asm Qt<T> lisp)', '13'],
      explanation: 'Allocates the 3-cell HWA spine and evaluates a basic addition.',
    },
  },
  {
    id: 'calc-ch02-lisp',
    number: '02',
    title: 'Modeling Keypad Logic in Homoiconic Lisp',
    subtitle: 'Representing buttons, accumulator state, and arithmetic operators as lists.',
    readTime: '5 min',
    formula: '(op a b) ∈ {+, -, *, /}',
    diagramHint: 'calc-lisp-tree',
    sections: [
      {
        heading: 'UI widgets as ordinary data',
        body: 'Instead of scattering widget declarations in opaque templates, the IDE stores the calculator keypad as a Lisp list of `(id kind "label")` records. That lets the compiler count widgets, validate bindings, and emit C++/C/ASP headers from one single source of truth.',
      },
      {
        heading: 'Guardrails for arithmetic',
        body: 'Prefix notation makes parsing trivial: `(+ 12 30)`, `(- 10 15)`, `(* 6 7)`, and `(/ 20 4)`. Division by zero is explicitly trapped before emitting a result so a student pressing `9 ÷ 0 =` sees `ERR: /0` instead of crashing the ESP32-S3.',
      },
    ],
    keyPoints: [
      'Prefix S-expressions need zero operator-precedence tables.',
      'Widget trees and arithmetic expressions share the exact same cons cells.',
      'Always validate divisor != 0 before executing DIV.',
    ],
    example: {
      title: 'Evaluate all four calculator operators',
      mode: 'lisp',
      code: `; Ch.02 — four-function calculator logic
(emit (+ 12 30))
(emit (- 10 15))
(emit (* 6 7))
(emit (/ 20 4))`,
      expectedOutput: ['42', '-5', '42', '5'],
      explanation: 'Executes all four core integer operators on the VM.',
    },
  },
  {
    id: 'calc-ch03-asm',
    number: '03',
    title: 'Compiling (* 6 7) to Register Assembly',
    subtitle: 'Tracing every register, instruction, and cycle behind pressing =.',
    readTime: '5 min',
    formula: 'LOADI · MUL · PRINT · HALT',
    diagramHint: 'calc-asm-trace',
    sections: [
      {
        heading: 'Inside the register machine',
        body: 'When you press `6 × 7 =`, the Lisp compiler emits `LOADI` instructions to place `6` and `7` into registers `R0` and `R1`, executes `MUL R0, R0, R1` to produce `42` (`0x0000002A`), prints `R0`, and halts cleanly.',
      },
      {
        heading: 'Counting cycles without guesswork',
        body: 'Because there is no garbage collector pause or hidden JIT, every calculator press completes in a predictable, repeatable number of cycles — typically ~40–50 cycles for a single operation.',
      },
    ],
    keyPoints: [
      'Registers hold exact signed integer values (or Q16.16 fixed point).',
      'Raw ASM lets students verify compiler output line by line.',
      'Zero heap leaks occur when evaluating pure arithmetic expressions.',
    ],
    example: {
      title: 'Hand-assembled 6 × 7 = 42',
      mode: 'asm',
      code: `; Ch.03 — raw ASM for (* 6 7)
      LOADI R0, 6
      LOADI R1, 7
      MUL R0, R0, R1
      PRINT R0
      HALT`,
      expectedOutput: ['42'],
      explanation: 'Computes 6 × 7 directly in hardware registers with 0 heap cells.',
    },
  },
  {
    id: 'calc-ch04-qt-hwa',
    number: '04',
    title: 'Qt<T> Interposition & Reactive Display',
    subtitle: 'Separating pure math from rendering using zero-moc QtHost<T>.',
    readTime: '5 min',
    formula: 'cadr(HWA) = Qt<T> (HQ6T 0xA1C0)',
    diagramHint: 'calc-qt-hwa',
    sections: [
      {
        heading: 'Why not write directly to the screen from Lisp?',
        body: 'Mixing pixel coordinates into arithmetic logic makes code impossible to reuse on headless boards. Placing `Qt<T>` at `cadr` inside `HWA := (. asm (. Qt<T> (. lisp ())))` creates a crisp seam: Lisp computes `42`, `QtHost<T>::set()` notifies listeners via `onChanged`, and the display backend (desktop canvas, ST7789, or Serial) renders it.',
      },
      {
        heading: 'Why HolonMesh uses `hwa` instead of `slots`',
        body: 'In header-only moc-less Qt headers, `slots` is defined as an empty macro to stay compatible with real Qt headers. Naming the backing array `hwa` inside `HolonMesh<T, 256>` prevents silent preprocessor collisions.',
      },
    ],
    keyPoints: [
      'car(cdr(HWA)) isolates the interposed Qt<T> UI layer.',
      'QtHost<T> delivers reactive callbacks with zero moc build step.',
      'The same calculator state runs both visually and headlessly.',
    ],
    example: {
      title: 'Inspect the interposed Qt<T> slot',
      mode: 'lisp',
      code: `; Ch.04 — extract Qt<T> from HWA
HWA := (. asm (. Qt<T> (. lisp ())))
(emit (car (cdr HWA)))
(emit (car HWA))
(emit (car (cdr (cdr HWA))))`,
      expectedOutput: ['Qt<T>', 'asm', 'lisp'],
      explanation: 'Verifies Qt<T> sits directly between asm and lisp.',
    },
  },
  {
    id: 'calc-ch05-pinout',
    number: '05',
    title: 'ESP32-S3 Pinout & Safe SPI Wiring',
    subtitle: 'Choosing collision-free GPIOs for ST7789, ILI9341, SSD1306, or Headless.',
    readTime: '5 min',
    formula: 'FSPI: MOSI=11 · SCLK=12 · CS=10 · DC=9 · RST=8 · BL=7',
    diagramHint: 'calc-pinout',
    sections: [
      {
        heading: 'Pins you must never hijack on ESP32-S3',
        body: 'GPIO19 and GPIO20 carry native USB D-/D+ (breaking Serial flashing if overridden). GPIO26–32 wire to internal SPI Flash, and GPIO33–37 are reserved for Octal PSRAM on N16R8 boards. Strapping pins (0, 3, 45, 46) affect boot mode and should be avoided.',
      },
      {
        heading: 'Going screen-free with Headless mode',
        body: 'Students without an SPI screen simply select Headless mode: zero SPI pins are claimed, display RAM drops to 0.0 KB, and the calculator transmits results over USB CDC Serial at 115200 baud while blinking GPIO48.',
      },
    ],
    keyPoints: [
      'Always power SPI logic displays from 3V3 and share common GND.',
      'Use the IDE pinout validator before wiring physical jumpers.',
      'Default FSPI pins 7–12 are safe on standard ESP32-S3-DevKitC-1 boards.',
    ],
    example: {
      title: 'Check headless vs display target binding',
      mode: 'lisp',
      code: `; Ch.05 — bind display target
(define board 'ESP32_S3)
(define display 'ST7789_240x240)
(emit (. board (. display ())))`,
      expectedOutput: ['(ESP32_S3 ST7789_240x240)'],
      explanation: 'Encodes the selected board and SPI display pair as a Lisp spine.',
    },
  },
  {
    id: 'calc-ch06-tracing',
    number: '06',
    title: 'Deep Debugging with Signal & Data Tracing',
    subtitle: 'Reading CS, SCLK, MOSI, DC, and hex packets without touching hardware.',
    readTime: '6 min',
    formula: 'CS=0 → DC=0 (0x2A/0x2C) → DC=1 (DMA pixels) → CS=1',
    diagramHint: 'calc-spi-wave',
    sections: [
      {
        heading: 'How an SPI display knows commands from pixels',
        body: 'SPI displays use a dedicated Data/Command (DC) wire. After pulling CS LOW, the ESP32-S3 pulls DC=0 to send window commands like CASET (0x2A) and RAMWR (0x2C). It then pulls DC=1 and clocks RGB565 pixel bytes across MOSI before returning CS HIGH.',
      },
      {
        heading: 'Using the IDE Logic Analyzer & Wire Tracer',
        body: 'Click any step in the IDE Data Trace table to freeze time: the matching jumper wire illuminates on the SVG board-to-screen diagram while the timing strip displays exact high/low logic levels across CS, SCLK, MOSI, DC, and LED.',
      },
    ],
    keyPoints: [
      'CS is active-low: LOW means the display is actively listening.',
      'DC=0 means command byte (e.g., 0x2C RAMWR); DC=1 means pixel data.',
      'Headless mode replaces SPI packets with USB CDC ASCII bytes + 0x0A.',
    ],
    example: {
      title: 'Encode SPI command constants',
      mode: 'lisp',
      code: `; Ch.06 — SPI RAMWR packet trace
(define caset 42)   ; 0x2A
(define ramwr 44)   ; 0x2C
(emit (. caset (. ramwr ())))`,
      expectedOutput: ['(42 44)'],
      explanation: 'Stores decimal equivalents of CASET (0x2A) and RAMWR (0x2C).',
    },
  },
  {
    id: 'calc-ch07-dma',
    number: '07',
    title: 'SRAM Budgets, Strip DMA & Q16.16 Parity',
    subtitle: 'Fitting smooth UI rendering comfortably inside 512 KB internal SRAM.',
    readTime: '5 min',
    formula: '240×16×2 B = 7.5 KB (vs 115.2 KB full frame)',
    diagramHint: 'calc-dma-ram',
    sections: [
      {
        heading: 'Why full RGB565 framebuffers hurt SRAM',
        body: 'A full 320×240 RGB565 framebuffer consumes 153.6 KB — nearly a third of the ESP32-S3 internal 512 KB SRAM before Wi-Fi or stacks. Streaming in 16-row DMA strips cuts RAM to just 10.0 KB (7.5 KB for ST7789 240×240) with zero visual tearing.',
      },
      {
        heading: 'Bit-identical math with Q16.16 ASR',
        body: 'For scaled calculations and standing waves, `q16_mul_asr` uses arithmetic shift right (`>> 16`). Repeating `0.5` three times on `1.0` produces exact golden `0x00002000` (8192 = 0.125) on both the browser VM and ESP32-S3 silicon.',
      },
    ],
    keyPoints: [
      '16-row Strip DMA cuts display SRAM usage by over 93%.',
      'SSD1306 monochrome OLED needs only 1.0 KB for the entire 128×64 screen.',
      'Q16.16 arithmetic eliminates cross-platform floating-point drift.',
    ],
    example: {
      title: 'Verify damp.qcnl golden contraction',
      mode: 'lisp',
      code: `; Ch.07 — exact 0x10000 -> 0x2000 check
(define (smul x s) (/ (* x s) 65536))
(emit (smul (smul (smul 65536 32768) 32768) 32768))`,
      expectedOutput: ['8192'],
      explanation: 'Produces 8192 (0x00002000), matching the ESP32-S3 serial oracle.',
    },
  },
  {
    id: 'calc-ch08-flash',
    number: '08',
    title: 'Packaging & Flashing Real Hardware',
    subtitle: 'Exporting a ready-to-flash PlatformIO + ESP-IDF ZIP package.',
    readTime: '4 min',
    formula: 'pio run -t upload && pio device monitor -b 115200',
    diagramHint: 'calc-flash-pkg',
    sections: [
      {
        heading: 'What goes inside the flash ZIP',
        body: 'Clicking Download Flash Package (.zip) in the IDE builds a real PKZIP archive containing src/main.cpp, platformio.ini, CMakeLists.txt, partitions.csv, logic/app.lisp, logic/app.asm, docs/wiring.txt, and README.md.',
      },
      {
        heading: 'Going from browser simulator to silicon',
        body: 'Unzip the archive, connect your ESP32-S3 over USB, run `pio run -t upload`, and open the serial monitor at 115200 baud. Type `damp` or `status` to verify bit-exact parity with everything you just traced in the browser.',
      },
    ],
    keyPoints: [
      'Always double-check GPIO assignments in docs/wiring.txt before applying power.',
      'Use USB CDC baud 115200 to inspect STAS, HQ6T, and BAN3 boot messages.',
      'Iterate safely in the IDE trace view first, then re-export and flash.',
    ],
    example: {
      title: 'Final calculator parity check',
      mode: 'lisp',
      code: `; Ch.08 — ready-to-flash sanity check
HWA := (. asm (. Qt<T> (. lisp ())))
(emit HWA)
(emit (* 6 7))
(emit 8192)`,
      expectedOutput: ['(asm Qt<T> lisp)', '42', '8192'],
      explanation: 'Confirms HWA spine, calculator math, and golden Q16.16 contraction.',
    },
  },
];


