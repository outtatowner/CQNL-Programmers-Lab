/**
 * Pure-logic ESP32-S3 Challenge Mode Engine.
 *
 * Generates real, deterministic CQNL 1.0 firmware bundles for ESP32-S3 boards
 * both WITH an SPI display (ST7789 240x240, ILI9341 320x240, SSD1306 128x64)
 * and WITHOUT a display (headless USB CDC Serial REPL @ 115200 baud).
 *
 * Hardware invariants grounded in ESP32-S3 TRM & CQNL 1.0:
 *   - Internal SRAM: 512 KB (524,288 B)
 *   - USB D-/D+: GPIO19, GPIO20 (avoid!)
 *   - Flash / Octal PSRAM: GPIO26..GPIO32 (always flash), GPIO33..GPIO37 (octal PSRAM)
 *   - Strapping pins: GPIO0, GPIO3, GPIO45, GPIO46 (warn!)
 *   - Safe FSPI (SPI2_HOST) defaults: MOSI=11, SCLK=12, CS=10, DC=9, RST=8, BL=7
 *   - Arithmetic shift right Q16.16 multiply matches Part A oracle freeze
 */

import { BAN3, MAGIC_4DOS, MAGIC_HQ6T, TAG_HOLON_QT6_T, WAVE_N } from './qt_bridge';
import { hex16, hex32 } from './cqnl';
import { q16MulAsr } from './cqnl_core';

export type Esp32DisplayProfile = 'headless' | 'st7789_240' | 'ili9341_320' | 'ssd1306_128';

export interface Esp32Pins {
  mosi: number;
  sclk: number;
  cs: number;
  dc: number;
  rst: number;
  bl: number;
  led: number;
}

export interface Esp32BoardConfig {
  profile: Esp32DisplayProfile;
  psramOctal: boolean;
  stripDma: boolean;
  spiMhz: 20 | 40 | 80;
  serialBaud: 115200 | 921600;
  pins: Esp32Pins;
}

export interface Esp32ProfileMeta {
  id: Esp32DisplayProfile;
  label: string;
  short: string;
  width: number;
  height: number;
  bpp: number; // bits per pixel
  driver: string;
  hasScreen: boolean;
  summary: string;
}

export const ESP32_INTERNAL_SRAM_BYTES = 512 * 1024;
export const ESP32_CQNL_CORE_BYTES = 4096 + 256 * 16 + WAVE_N * 4 * 3 + 24576; // continuum ctx + self[256] + waves + FreeRTOS/stack reserve

export const ESP32_PROFILES: ReadonlyArray<Esp32ProfileMeta> = [
  {
    id: 'headless',
    label: 'Headless (No SPI)',
    short: 'Headless',
    width: 0,
    height: 0,
    bpp: 0,
    driver: 'USB_CDC_ONLY',
    hasScreen: false,
    summary: 'Runs CQNL directly over USB Serial REPL with optional RGB status LED (GPIO48).',
  },
  {
    id: 'st7789_240',
    label: 'ST7789 · 240×240 SPI',
    short: 'ST7789',
    width: 240,
    height: 240,
    bpp: 16,
    driver: 'ST7789',
    hasScreen: true,
    summary: 'RGB565 square IPS display: 8×8 CQNL patches map cleanly to 30×30 px tiles.',
  },
  {
    id: 'ili9341_320',
    label: 'ILI9341 · 320×240 SPI',
    short: 'ILI9341',
    width: 320,
    height: 240,
    bpp: 16,
    driver: 'ILI9341',
    hasScreen: true,
    summary: 'RGB565 landscape TFT: wide standing-wave oscilloscope + 8×8 patch minimap.',
  },
  {
    id: 'ssd1306_128',
    label: 'SSD1306 · 128×64 OLED',
    short: 'SSD1306',
    width: 128,
    height: 64,
    bpp: 1,
    driver: 'SSD1306_SPI',
    hasScreen: true,
    summary: 'Ultra-lean 1 KB monochrome framebuffer ideal for low-power battery CQNL nodes.',
  },
];

export const DEFAULT_ESP32_CONFIG: Esp32BoardConfig = {
  profile: 'st7789_240',
  psramOctal: true,
  stripDma: true,
  spiMhz: 40,
  serialBaud: 115200,
  pins: {
    mosi: 11,
    sclk: 12,
    cs: 10,
    dc: 9,
    rst: 8,
    bl: 7,
    led: 48,
  },
};

export interface PinIssue {
  severity: 'error' | 'warning';
  pinName: string;
  gpio: number;
  message: string;
}

export function getEsp32Profile(profile: Esp32DisplayProfile): Esp32ProfileMeta {
  return ESP32_PROFILES.find((p) => p.id === profile) ?? ESP32_PROFILES[0];
}

export function validateEsp32Pins(config: Esp32BoardConfig): PinIssue[] {
  const meta = getEsp32Profile(config.profile);
  const issues: PinIssue[] = [];

  const activeEntries: Array<[string, number]> = meta.hasScreen
    ? [
        ['MOSI', config.pins.mosi],
        ['SCLK', config.pins.sclk],
        ['CS', config.pins.cs],
        ['DC', config.pins.dc],
        ['RST', config.pins.rst],
        ...(meta.id === 'ssd1306_128' ? [] : [['BL', config.pins.bl] as [string, number]]),
        ['LED', config.pins.led],
      ]
    : [['LED', config.pins.led]];

  const seen = new Map<number, string>();

  for (const [name, gpio] of activeEntries) {
    if (!Number.isInteger(gpio) || gpio < 0 || gpio > 48) {
      issues.push({
        severity: 'error',
        pinName: name,
        gpio,
        message: `${name} GPIO${gpio} is out of ESP32-S3 range (0–48).`,
      });
      continue;
    }

    if (seen.has(gpio)) {
      issues.push({
        severity: 'error',
        pinName: name,
        gpio,
        message: `${name} collides with ${seen.get(gpio)} on GPIO${gpio}.`,
      });
    } else {
      seen.set(gpio, name);
    }

    if (gpio === 19 || gpio === 20) {
      issues.push({
        severity: 'error',
        pinName: name,
        gpio,
        message: `${name} uses GPIO${gpio}, which is reserved for native USB D-/D+.`,
      });
    } else if (gpio >= 26 && gpio <= 32) {
      issues.push({
        severity: 'error',
        pinName: name,
        gpio,
        message: `${name} uses GPIO${gpio}, which is wired to internal SPI Flash.`,
      });
    } else if (config.psramOctal && gpio >= 33 && gpio <= 37) {
      issues.push({
        severity: 'error',
        pinName: name,
        gpio,
        message: `${name} uses GPIO${gpio}, which is reserved for Octal PSRAM (disable Octal PSRAM or remap).`,
      });
    } else if (gpio === 0 || gpio === 3 || gpio === 45 || gpio === 46) {
      issues.push({
        severity: 'warning',
        pinName: name,
        gpio,
        message: `${name} uses boot strapping pin GPIO${gpio} — pull state affects reset.`,
      });
    }
  }

  return issues;
}

export interface Esp32MemoryBudget {
  coreBytes: number;
  displayBufferBytes: number;
  fullFrameBytes: number;
  totalSramBytes: number;
  sramPercent: number;
  usesStripDma: boolean;
  fitsComfortable: boolean;
}

export function estimateEsp32Budget(config: Esp32BoardConfig): Esp32MemoryBudget {
  const meta = getEsp32Profile(config.profile);
  const fullFrameBytes = meta.hasScreen
    ? Math.ceil((meta.width * meta.height * meta.bpp) / 8)
    : 0;

  let displayBufferBytes = 0;
  let usesStripDma = false;

  if (meta.hasScreen) {
    if (meta.bpp === 1) {
      displayBufferBytes = fullFrameBytes; // 1 KB for 128x64 OLED
    } else if (config.stripDma) {
      usesStripDma = true;
      displayBufferBytes = Math.ceil((meta.width * 16 * meta.bpp) / 8); // 16-row DMA strip
    } else {
      displayBufferBytes = fullFrameBytes;
    }
  }

  const totalSramBytes = ESP32_CQNL_CORE_BYTES + displayBufferBytes;
  const sramPercent = Math.round((totalSramBytes / ESP32_INTERNAL_SRAM_BYTES) * 100);

  return {
    coreBytes: ESP32_CQNL_CORE_BYTES,
    displayBufferBytes,
    fullFrameBytes,
    totalSramBytes,
    sramPercent,
    usesStripDma,
    fitsComfortable: sramPercent <= 45,
  };
}

export interface Esp32SerialOutput {
  lines: string[];
  dampSteps: number[]; // [0x10000, 0x8000, 0x4000, 0x2000]
}

export function runEsp32SerialCommand(cmd: string, epoch: number): Esp32SerialOutput {
  const clean = cmd.trim().toLowerCase();
  const s0 = 0x00010000;
  const s1 = q16MulAsr(s0, 0x00008000);
  const s2 = q16MulAsr(s1, 0x00008000);
  const s3 = q16MulAsr(s2, 0x00008000);

  if (clean === 'damp') {
    return {
      dampSteps: [s0, s1, s2, s3],
      lines: [
        `> damp`,
        `STAS 0x00 OK (1 == 1)`,
        `step 0: ${hex32(s0)} (1.0000)`,
        `step 1: ${hex32(s1)} (0.5000)`,
        `step 2: ${hex32(s2)} (0.2500)`,
        `step 3: ${hex32(s3)} (0.1250) [GOLDEN MATCH]`,
      ],
    };
  }

  if (clean === 'ban3') {
    return {
      dampSteps: [s0, s1, s2, s3],
      lines: [
        `> ban3`,
        `BAN3_Q16 = ±${hex32(BAN3)} (±28672, ±0.4375)`,
        `clamp(+0x7FFF) -> ${hex32(BAN3)}`,
        `clamp(-0x7FFF) -> -${hex32(BAN3)}`,
      ],
    };
  }

  if (clean === 'status' || clean === 'info') {
    return {
      dampSteps: [s0, s1, s2, s3],
      lines: [
        `> ${clean}`,
        `MCU: ESP32-S3 · MAGIC ${hex32(MAGIC_4DOS)} · HQ6T ${hex32(MAGIC_HQ6T)}`,
        `TAG: ${hex16(TAG_HOLON_QT6_T)} · WAVE_N=${WAVE_N} · epoch=${epoch}`,
        `STAS..BAN3 frozen opcode bijection active.`,
      ],
    };
  }

  if (clean === 'step') {
    return {
      dampSteps: [s0, s1, s2, s3],
      lines: [
        `> step`,
        `epoch ${epoch} -> ${epoch + 1} · psi- = ban3(bwd - (fwd >> 1))`,
        `HWA := (. asm (. Qt<T> (. lisp ()))) OK`,
      ],
    };
  }

  return {
    dampSteps: [s0, s1, s2, s3],
    lines: [
      `> ${clean || '(empty)'}`,
      `Commands: damp | ban3 | status | step`,
    ],
  };
}

export interface Esp32FirmwareBundle {
  mainCpp: string;
  platformioIni: string;
  wiringTable: string;
  lispTest: string;
}

export function generateEsp32Bundle(config: Esp32BoardConfig): Esp32FirmwareBundle {
  const meta = getEsp32Profile(config.profile);
  const hasScreenFlag = meta.hasScreen ? 1 : 0;

  const mainCpp = `// CQNL 1.0 ESP32-S3 Firmware Bundle (${meta.label})
// Target: ESP32-S3 · Dual-Core LX7 · ${config.psramOctal ? 'Octal PSRAM enabled' : 'Internal SRAM only'}
// Mode: ${meta.hasScreen ? `SPI Display (${meta.driver} ${meta.width}x${meta.height}, ${config.stripDma ? '16-row Strip DMA' : 'Full Frame'})` : 'Headless USB CDC Serial REPL'}
#include <Arduino.h>
#include <cstdint>
${meta.hasScreen ? '#include <SPI.h>' : '// No SPI display headers linked in headless build'}

#define CQNL_HAS_SPI_DISPLAY ${hasScreenFlag}
#define CQNL_MAGIC_4DOS      ${hex32(MAGIC_4DOS)}u
#define CQNL_MAGIC_HQ6T      ${hex32(MAGIC_HQ6T)}u
#define CQNL_TAG_HOLON_QT6_T ${hex16(TAG_HOLON_QT6_T)}u
#define CQNL_BAN3_Q16        ${hex32(BAN3)}
#define CQNL_WAVE_N          ${WAVE_N}
#define CQNL_LED_GPIO        ${config.pins.led}
${
  meta.hasScreen
    ? `#define CQNL_SPI_MOSI        ${config.pins.mosi}
#define CQNL_SPI_SCLK        ${config.pins.sclk}
#define CQNL_SPI_CS          ${config.pins.cs}
#define CQNL_SPI_DC          ${config.pins.dc}
#define CQNL_SPI_RST         ${config.pins.rst}
#define CQNL_SPI_BL          ${config.pins.bl}
#define CQNL_SPI_HZ          ${config.spiMhz * 1000000}u
#define CQNL_DISP_W          ${meta.width}
#define CQNL_DISP_H          ${meta.height}`
    : ''
}

static inline int32_t cqnl_ban3(int32_t v) {
  if (v >  CQNL_BAN3_Q16) return  CQNL_BAN3_Q16;
  if (v < -CQNL_BAN3_Q16) return -CQNL_BAN3_Q16;
  return v;
}

// Part A oracle-frozen Q16.16 multiply (arithmetic shift right 16)
static inline int32_t cqnl_q16_mul_asr(int32_t a, int32_t b) {
  int64_t p = static_cast<int64_t>(a) * static_cast<int64_t>(b);
  return static_cast<int32_t>(p >> 16);
}

static int32_t wave_fwd[CQNL_WAVE_N] = {};
static int32_t wave_bwd[CQNL_WAVE_N] = {};
static uint32_t cqnl_epoch = 0;

static void cqnl_print_damp_oracle() {
  int32_t x = 0x00010000;
  Serial.println("STAS 0x00 OK (1 == 1)");
  for (int i = 1; i <= 3; ++i) {
    x = cqnl_q16_mul_asr(x, 0x00008000);
    Serial.printf("step %d: 0x%08X\\n", i, static_cast<unsigned>(x));
  }
}

void setup() {
  Serial.begin(${config.serialBaud});
  delay(250);
  pinMode(CQNL_LED_GPIO, OUTPUT);

#if CQNL_HAS_SPI_DISPLAY
  SPI.begin(CQNL_SPI_SCLK, -1, CQNL_SPI_MOSI, CQNL_SPI_CS);
  pinMode(CQNL_SPI_CS, OUTPUT);
  pinMode(CQNL_SPI_DC, OUTPUT);
  pinMode(CQNL_SPI_RST, OUTPUT);
  digitalWrite(CQNL_SPI_RST, HIGH);
  Serial.printf("CQNL SPI %s %dx%d ready @ %u MHz\\n",
                "${meta.driver}", CQNL_DISP_W, CQNL_DISP_H, ${config.spiMhz});
#else
  Serial.println("CQNL Headless USB CDC REPL ready (no SPI screen).");
#endif

  Serial.printf("MAGIC=%08X HQ6T=%08X TAG=%04X\\n",
                CQNL_MAGIC_4DOS, CQNL_MAGIC_HQ6T, CQNL_TAG_HOLON_QT6_T);
  cqnl_print_damp_oracle();
}

void loop() {
  if (Serial.available()) {
    String cmd = Serial.readStringUntil('\\n');
    cmd.trim();
    if (cmd == "damp") cqnl_print_damp_oracle();
    else if (cmd == "ban3") Serial.printf("BAN3=±0x%08X\\n", CQNL_BAN3_Q16);
    else if (cmd == "status") {
      Serial.printf("epoch=%u mode=%s\\n", cqnl_epoch, "${meta.driver}");
    } else {
      Serial.println("cmds: damp | ban3 | status");
    }
  }

  // Deterministic standing-wave tick: psi- = ban3(bwd - (fwd >> 1))
  int32_t psi = cqnl_ban3(wave_bwd[cqnl_epoch & 63] - (wave_fwd[cqnl_epoch & 63] >> 1));
  (void)psi;
  digitalWrite(CQNL_LED_GPIO, (cqnl_epoch & 1) ? HIGH : LOW);
  ++cqnl_epoch;
  delay(250);
}`;

  const platformioIni = `; PlatformIO project configuration for CQNL 1.0 on ESP32-S3
[env:esp32s3_cqnl]
platform = espressif32
board = esp32-s3-devkitc-1
framework = arduino
monitor_speed = ${config.serialBaud}
${config.psramOctal ? 'board_build.arduino.memory_type = qio_opi\nboard_upload.flash_size = 16MB' : 'board_build.arduino.memory_type = qio_qspi'}
build_flags =
  -DARDUINO_USB_CDC_ON_BOOT=1
  -DCQNL_HAS_SPI_DISPLAY=${hasScreenFlag}
  -DCQNL_DISP_DRIVER=\\"${meta.driver}\\"
  -DCQNL_STRIP_DMA=${config.stripDma ? 1 : 0}
  -DCQNL_SPI_MHZ=${config.spiMhz}
  -DCQNL_LED_GPIO=${config.pins.led}${
    meta.hasScreen
      ? `\n  -DCQNL_SPI_MOSI=${config.pins.mosi}\n  -DCQNL_SPI_SCLK=${config.pins.sclk}\n  -DCQNL_SPI_CS=${config.pins.cs}\n  -DCQNL_SPI_DC=${config.pins.dc}\n  -DCQNL_SPI_RST=${config.pins.rst}\n  -DCQNL_SPI_BL=${config.pins.bl}`
      : ''
  }`;

  const wiringTable = meta.hasScreen
    ? [
        `ESP32-S3 ↔ ${meta.label} Wiring Table (SPI2_HOST / FSPI)`,
        `--------------------------------------------------------`,
        `Display Pin  | ESP32-S3 GPIO | Notes`,
        `-------------+---------------+--------------------------`,
        `VCC          | 3V3           | Do NOT feed 5V to logic`,
        `GND          | GND           | Common ground`,
        `MOSI / SDA   | GPIO${String(config.pins.mosi).padEnd(9)} | SPI data out`,
        `SCLK / SCK   | GPIO${String(config.pins.sclk).padEnd(9)} | ${config.spiMhz} MHz clock`,
        `CS           | GPIO${String(config.pins.cs).padEnd(9)} | Active-low chip select`,
        `DC / RS      | GPIO${String(config.pins.dc).padEnd(9)} | Data / Command`,
        `RST          | GPIO${String(config.pins.rst).padEnd(9)} | Hardware reset`,
        ...(meta.id === 'ssd1306_128'
          ? []
          : [`BL / LED     | GPIO${String(config.pins.bl).padEnd(9)} | Backlight control`]),
        `Onboard LED  | GPIO${String(config.pins.led).padEnd(9)} | Epoch heartbeat`,
        ``,
        `Avoid: GPIO19/20 (USB), GPIO26-32 (Flash)${config.psramOctal ? ', GPIO33-37 (Octal PSRAM)' : ''}.`,
      ].join('\n')
    : [
        `ESP32-S3 Headless Wiring (No SPI Screen Required)`,
        `--------------------------------------------------`,
        `Signal       | ESP32-S3 GPIO | Notes`,
        `-------------+---------------+--------------------------`,
        `USB D-/D+    | GPIO19/20     | Built-in CDC Serial ${config.serialBaud}`,
        `Onboard LED  | GPIO${String(config.pins.led).padEnd(9)} | Heartbeat / BAN3 pulse`,
      ].join('\n');

  const lispTest = `; ESP32-S3 CQNL parity check (${meta.short})
(define (smul x s) (/ (* x s) 65536))
(define damp3 (smul (smul (smul 65536 32768) 32768) 32768))
(define target '${meta.hasScreen ? meta.driver : 'USB_CDC_HEADLESS'})
(define HWA (. asm (. Qt<T> (. lisp ()))))

(emit target)
(emit damp3)
(emit HWA)`;

  return { mainCpp, platformioIni, wiringTable, lispTest };
}

export interface Esp32Challenge {
  id: string;
  code: string;
  title: string;
  goal: string;
  check: (config: Esp32BoardConfig) => { passed: boolean; message: string };
}

export const ESP32_CHALLENGES: ReadonlyArray<Esp32Challenge> = [
  {
    id: 'c1-headless-boot',
    code: 'C1',
    title: 'Headless Serial Bring-Up',
    goal: 'Switch to Headless (No SPI) mode with zero pin errors so students without screens can run CQNL over USB CDC.',
    check: (cfg) => {
      const errs = validateEsp32Pins(cfg).filter((i) => i.severity === 'error');
      const ok = cfg.profile === 'headless' && errs.length === 0;
      return {
        passed: ok,
        message: ok
          ? 'Passed! Headless build uses 0 B display RAM and runs CQNL over USB CDC.'
          : 'Select "Headless (No SPI)" and resolve any pin errors.',
      };
    },
  },
  {
    id: 'c2-st7789-safe',
    code: 'C2',
    title: 'Pin-Safe ST7789 Bring-Up',
    goal: 'Enable ST7789 240×240 SPI with zero pin conflicts and no USB/Flash/PSRAM violations.',
    check: (cfg) => {
      const errs = validateEsp32Pins(cfg).filter((i) => i.severity === 'error');
      const ok = cfg.profile === 'st7789_240' && errs.length === 0;
      return {
        passed: ok,
        message: ok
          ? 'Passed! ST7789 240×240 wired cleanly on safe FSPI GPIOs.'
          : errs.length > 0
            ? `Resolve ${errs.length} pin error(s): ${errs[0].message}`
            : 'Switch display profile to ST7789 · 240×240 SPI.',
      };
    },
  },
  {
    id: 'c3-strip-dma-budget',
    code: 'C3',
    title: 'Keep SRAM Lean with Strip DMA',
    goal: 'Drive ILI9341 320×240 SPI while keeping total internal SRAM usage under 20% using 16-row Strip DMA.',
    check: (cfg) => {
      const budget = estimateEsp32Budget(cfg);
      const ok = cfg.profile === 'ili9341_320' && cfg.stripDma && budget.sramPercent <= 20;
      return {
        passed: ok,
        message: ok
          ? `Passed! ILI9341 fits in ${budget.sramPercent}% internal SRAM (${(budget.displayBufferBytes / 1024).toFixed(1)} KB strip DMA).`
          : 'Select ILI9341 · 320×240 SPI and enable 16-row Strip DMA.',
      };
    },
  },
  {
    id: 'c4-oled-low-power',
    code: 'C4',
    title: '1 KB Monochrome OLED Node',
    goal: 'Configure SSD1306 128×64 SPI OLED with zero pin errors for battery-powered CQNL nodes.',
    check: (cfg) => {
      const errs = validateEsp32Pins(cfg).filter((i) => i.severity === 'error');
      const ok = cfg.profile === 'ssd1306_128' && errs.length === 0;
      return {
        passed: ok,
        message: ok
          ? 'Passed! SSD1306 uses only 1.0 KB framebuffer RAM with zero pin conflicts.'
          : 'Select SSD1306 · 128×64 OLED and verify pins are conflict-free.',
      };
    },
  },
  {
    id: 'c5-high-speed-spi',
    code: 'C5',
    title: '80 MHz SPI Frame Flush',
    goal: 'Run any color SPI display (ST7789 or ILI9341) at 80 MHz SPI clock with Strip DMA enabled and zero pin errors.',
    check: (cfg) => {
      const errs = validateEsp32Pins(cfg).filter((i) => i.severity === 'error');
      const isColor = cfg.profile === 'st7789_240' || cfg.profile === 'ili9341_320';
      const ok = isColor && cfg.spiMhz === 80 && cfg.stripDma && errs.length === 0;
      return {
        passed: ok,
        message: ok
          ? 'Challenge complete! Color SPI display running at 80 MHz with safe Strip DMA.'
          : 'Choose ST7789 or ILI9341, set SPI clock to 80 MHz, enable Strip DMA, and fix any pin errors.',
      };
    },
  },
];
