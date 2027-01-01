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

export type Esp32ChipVariantId =
  | 'esp32'
  | 'esp32_s2'
  | 'esp32_s3'
  | 'esp32_c2'
  | 'esp32_c3'
  | 'esp32_c5'
  | 'esp32_c6'
  | 'esp32_c61'
  | 'esp32_h2'
  | 'esp32_p4'
  | 'esp32_auto';

export type Esp32DisplayProfile =
  | 'headless'
  | 'st7735_160'
  | 'st7789_240'
  | 'st7789_320'
  | 'ili9341_320'
  | 'st7796_480'
  | 'ili9488_480'
  | 'ssd1306_128'
  | 'ssd1306_32'
  | 'sh1106_128'
  | 'ssd1351_128'
  | 'gc9a01_240'
  | 'sh8601_466'
  | 'epd_213'
  | 'epd_290'
  | 'epd_420'
  | 'mipi_dsi_800x480'
  | 'mipi_dsi_1024x600'
  | 'mipi_dsi_1280x800'
  | 'mipi_dsi_1080p';

export interface Esp32Pins {
  mosi: number;
  sclk: number;
  cs: number;
  dc: number;
  rst: number;
  bl: number;
  led: number;
}

export type Esp32BarrierIsa = 'xtensa_memw' | 'riscv_fence' | 'auto';

export interface Esp32ChipMeta {
  id: Esp32ChipVariantId;
  label: string;
  short: string;
  arch:
    | 'Xtensa LX6'
    | 'Xtensa LX7'
    | 'RISC-V RV32IMC'
    | 'RISC-V RV32IMAC'
    | 'RISC-V Dual HP'
    | 'ESP32* Auto';
  cores: 1 | 2;
  maxMhz: number;
  sramBytes: number;
  maxGpio: number;
  psramMaxMb: number;
  flashMaxMb: number;
  simdLanes: number;
  hasDualBandWifi: boolean;
  hasMipiDsi: boolean;
  hasUsbOtg: boolean;
  hasLpCore: boolean;
  maxSpiMhz: 20 | 40 | 80;
  adcChannels: number;
  pwmChannels: number;
  barrierIsa: Esp32BarrierIsa;
  idfTargetMacro: string;
  flashPins: number[];
  usbPins: number[];
  octalPsramPins: number[];
  strappingPins: number[];
  hasWifi: boolean;
  hasBle: boolean;
  hasThread: boolean;
  hasEthernet: boolean;
  /** Optional ESP32-P4 / high-bandwidth multimedia & AI flags. */
  logicalCores?: 1 | 2 | 3;
  hasMipiCsi?: boolean;
  hasIsp?: boolean;
  hasPpa2dDma?: boolean;
  hasH264Codec?: boolean;
  hasJpegCodec?: boolean;
  hasPieSimd?: boolean;
  hasSdmmc?: boolean;
  platformioBoard: string;
  defaultPins: Esp32Pins;
  summary: string;
}

export interface TargetMaxCapability {
  chipId: Esp32ChipVariantId;
  chipLabel: string;
  formula: string;
  barrierIsa: Esp32BarrierIsa;
  idfTargetMacro: string;
  cores: 1 | 2;
  maxMhz: number;
  sramBytes: number;
  usableSramBytes: number;
  psramMaxMb: number;
  flashMaxMb: number;
  vectorLanes: number;
  consCap: number;
  organelleSlots: number;
  continuumPages: number;
  holodbPages: number;
  estQ16Mops: number;
  maxSpiMhz: 20 | 40 | 80;
  serialBaud: 921600;
  psramOctal: boolean;
  stripDma: boolean;
  recommendedBufferMode: 'headless_cdc' | 'mono_full' | 'strip_dma_16' | 'full_frame_psram';
  radioSummary: string;
  peripherals: string[];
}

export type Esp32BoardModuleId =
  | 's3_n16r8'
  | 's3_n32r16v'
  | 'p4_n16r16'
  | 'p4_n32r32';

export interface Esp32BoardModuleSpec {
  id: Esp32BoardModuleId;
  label: string;
  short: string;
  chip: Esp32ChipVariantId;
  flashMb: 16 | 32;
  psramMb: 8 | 16 | 32;
  flashMode: 'qio' | 'opi';
  psramMode: 'opi' | 'hex';
  memoryType: 'qio_opi' | 'opi_opi' | 'qio_hex';
  vddSpiMv: 1800 | 3300;
  partitions: string;
  platformioBoard: string;
  platformioEnv: string;
  epocMaxSlots: 6 | 8;
  epocPsramArenaBudgetMb: 6 | 12 | 24;
  unlocksFullQt: boolean;
  strappingGuardPins: number[];
  summary: string;
  hardwareNotes: string;
}

export const ESP32_BOARD_MODULES: ReadonlyArray<Esp32BoardModuleSpec> = [
  {
    id: 's3_n16r8',
    label: 'ESP32-S3-WROOM-1-N16R8 (16MB Flash · 8MB PSRAM)',
    short: 'S3 N16R8',
    chip: 'esp32_s3',
    flashMb: 16,
    psramMb: 8,
    flashMode: 'qio',
    psramMode: 'opi',
    memoryType: 'qio_opi',
    vddSpiMv: 3300,
    partitions: 'default_16MB.csv',
    platformioBoard: 'esp32-s3-devkitc-1',
    platformioEnv: 'esp32_s3_n16r8_cqnl',
    epocMaxSlots: 6,
    epocPsramArenaBudgetMb: 6,
    unlocksFullQt: false,
    strappingGuardPins: [],
    summary: '16 MB Quad SPI Flash + 8 MB Octal PSRAM (qio_opi @ 3.3V VDD_SPI) with 6-slot EPOC & 6 MB PSRAM arenas.',
    hardwareNotes: 'GPIO26–32 wired to 16 MB QIO Flash; GPIO33–37 reserved for 8 MB Octal PSRAM.',
  },
  {
    id: 's3_n32r16v',
    label: 'ESP32-S3-WROOM-2-N32R16V (32MB Flash · 16MB PSRAM · 1.8V)',
    short: 'S3 N32R16V',
    chip: 'esp32_s3',
    flashMb: 32,
    psramMb: 16,
    flashMode: 'opi',
    psramMode: 'opi',
    memoryType: 'opi_opi',
    vddSpiMv: 1800,
    partitions: 'default_32MB.csv',
    platformioBoard: 'esp32-s3-devkitc-1',
    platformioEnv: 'esp32_s3_n32r16v_cqnl',
    epocMaxSlots: 8,
    epocPsramArenaBudgetMb: 12,
    unlocksFullQt: true,
    strappingGuardPins: [45],
    summary: '32 MB Octal Flash + 16 MB Octal PSRAM (opi_opi @ 1.8V VDD_SPI) with 8-slot EPOC, 12 MB arenas & Full Qt<T>.',
    hardwareNotes: '1.8V VDD_SPI rail (V suffix): GPIO45 strapping/eFuse locks 1.8V; GPIO26–37 strictly reserved for OPI Flash/PSRAM.',
  },
  {
    id: 'p4_n16r16',
    label: 'ESP32-P4 N16R16 (16MB Flash · 16MB PSRAM · 400MHz)',
    short: 'P4 N16R16',
    chip: 'esp32_p4',
    flashMb: 16,
    psramMb: 16,
    flashMode: 'qio',
    psramMode: 'hex',
    memoryType: 'qio_hex',
    vddSpiMv: 3300,
    partitions: 'default_16MB.csv',
    platformioBoard: 'esp32-p4-function-ev',
    platformioEnv: 'esp32_p4_n16r16_cqnl',
    epocMaxSlots: 8,
    epocPsramArenaBudgetMb: 12,
    unlocksFullQt: true,
    strappingGuardPins: [],
    summary: 'Dual 400 MHz RISC-V HP + LP0 core, 16 MB Flash + 16 MB Hex PSRAM, 8-slot EPOC, Full Qt<T>, MIPI-DSI & PPA 2D-DMA.',
    hardwareNotes: 'No onboard Wi-Fi/BLE radio; enable optional ESP32-C6 hosted SDIO companion for wireless.',
  },
  {
    id: 'p4_n32r32',
    label: 'ESP32-P4 Function EV N32R32 (32MB Flash · 32MB PSRAM)',
    short: 'P4 N32R32',
    chip: 'esp32_p4',
    flashMb: 32,
    psramMb: 32,
    flashMode: 'qio',
    psramMode: 'hex',
    memoryType: 'qio_hex',
    vddSpiMv: 3300,
    partitions: 'default_32MB.csv',
    platformioBoard: 'esp32-p4-function-ev',
    platformioEnv: 'esp32_p4_cqnl',
    epocMaxSlots: 8,
    epocPsramArenaBudgetMb: 24,
    unlocksFullQt: true,
    strappingGuardPins: [],
    summary: 'Flagship ESP32-P4 (32 MB Flash + 32 MB Hex PSRAM), 8-slot EPOC (HP0/HP1/LP0), 24 MB PSRAM arenas & Full Qt<T>.',
    hardwareNotes: 'Full MIPI-DSI/CSI + ISP + H.264/JPEG + PIE SIMD + 24 MB isolated EPOC PSRAM arenas.',
  },
];

export interface Esp32BoardConfig {
  chip?: Esp32ChipVariantId;
  /** Optional explicit module/SKU profile (N16R8, N32R16V, P4 N16R16, P4 N32R32). */
  boardModule?: Esp32BoardModuleId;
  profile: Esp32DisplayProfile;
  psramOctal: boolean;
  stripDma: boolean;
  spiMhz: 20 | 40 | 80;
  serialBaud: 115200 | 921600;
  pins: Esp32Pins;
  /** Optional configurable external PSRAM size in MB (up to 32 MB on ESP32-P4). */
  psramMb?: 0 | 8 | 16 | 32;
  /** Optional configurable Flash size in MB (up to 32 MB on ESP32-P4). */
  flashMb?: 4 | 8 | 16 | 32;
  /** Optional ESP32-C6 hosted wireless companion link via SDIO/SPI (used on ESP32-P4). */
  companionC6?: boolean;
  /** Explicitly toggle Full Qt<T> multi-pane / high-res desktop-class widget mode (auto-unlocked on P4 & N32R16V). */
  fullQtMode?: boolean;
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
  shape: 'rect' | 'round';
  interface?: 'spi' | 'i2c' | 'mipi_dsi' | 'usb_cdc';
  summary: string;
}

export const ESP32_P4_COMPANION_C6_SDIO_PINS = {
  clk: 18,
  cmd: 19,
  d0: 14,
  d1: 15,
  d2: 16,
  d3: 17,
  reset: 54,
} as const;

export const ESP32_P4_PERIPHERAL_BUSES: ReadonlyArray<{
  bus: string;
  pins: string;
  notes: string;
}> = [
  { bus: 'MIPI-DSI (2-lane)', pins: 'Dedicated DSI PHY', notes: '800×480 / 1024×600 / 1280×800 / 1080p + PPA 2D-DMA' },
  { bus: 'MIPI-CSI (2-lane)', pins: 'Dedicated CSI PHY', notes: 'Camera input → hardware ISP → H.264 / JPEG' },
  { bus: 'SDMMC (4-bit)', pins: 'GPIO39–44', notes: 'SD card / eMMC high-speed storage' },
  { bus: 'USB 2.0 HS OTG', pins: 'Dedicated HS PHY / GPIO22–23', notes: '480 Mbps host/device & CDC REPL' },
  { bus: 'RMII Ethernet', pins: 'GPIO49–53 / MDC / MDIO', notes: '10/100 Mbps wired MAC (no onboard radio)' },
  { bus: 'I2C0 / I2S Audio', pins: 'GPIO7–8 (I2C) · GPIO9–13 (I2S)', notes: 'Touch controller, sensors & audio DSP' },
  { bus: 'ESP32-C6 Hosted SDIO', pins: 'CLK18 · CMD19 · D0–D3 14–17 · RST54', notes: 'Optional Wi-Fi 6 / BLE 5.3 / Thread companion' },
];

export const ESP32_INTERNAL_SRAM_BYTES = 512 * 1024;
export const ESP32_CQNL_CORE_BYTES = 4096 + 256 * 16 + WAVE_N * 4 * 3 + 24576; // continuum ctx + self[256] + waves + FreeRTOS/stack reserve

export const ESP32_CHIP_VARIANTS: ReadonlyArray<Esp32ChipMeta> = [
  {
    id: 'esp32',
    label: 'ESP32 (Classic)',
    short: 'ESP32',
    arch: 'Xtensa LX6',
    cores: 2,
    maxMhz: 240,
    sramBytes: 520 * 1024,
    maxGpio: 39,
    psramMaxMb: 8,
    flashMaxMb: 16,
    simdLanes: 1,
    hasDualBandWifi: false,
    hasMipiDsi: false,
    hasUsbOtg: false,
    hasLpCore: false,
    maxSpiMhz: 40,
    adcChannels: 18,
    pwmChannels: 16,
    barrierIsa: 'xtensa_memw',
    idfTargetMacro: 'CONFIG_IDF_TARGET_ESP32',
    flashPins: [6, 7, 8, 9, 10, 11],
    usbPins: [],
    octalPsramPins: [16, 17],
    strappingPins: [0, 2, 5, 12, 15],
    hasWifi: true,
    hasBle: true,
    hasThread: false,
    hasEthernet: true,
    platformioBoard: 'esp32dev',
    defaultPins: { mosi: 23, sclk: 18, cs: 5, dc: 19, rst: 21, bl: 22, led: 2 },
    summary: 'Dual-core classic Xtensa LX6 with Wi-Fi, Bluetooth Classic/BLE, and RMII Ethernet.',
  },
  {
    id: 'esp32_s2',
    label: 'ESP32-S2 (Single LX7)',
    short: 'S2',
    arch: 'Xtensa LX7',
    cores: 1,
    maxMhz: 240,
    sramBytes: 320 * 1024,
    maxGpio: 46,
    psramMaxMb: 8,
    flashMaxMb: 16,
    simdLanes: 1,
    hasDualBandWifi: false,
    hasMipiDsi: false,
    hasUsbOtg: true,
    hasLpCore: true,
    maxSpiMhz: 80,
    adcChannels: 20,
    pwmChannels: 8,
    barrierIsa: 'xtensa_memw',
    idfTargetMacro: 'CONFIG_IDF_TARGET_ESP32S2',
    flashPins: [26, 27, 28, 29, 30, 31, 32],
    usbPins: [19, 20],
    octalPsramPins: [33, 34, 35, 36, 37],
    strappingPins: [0, 45, 46],
    hasWifi: true,
    hasBle: false,
    hasThread: false,
    hasEthernet: false,
    platformioBoard: 'esp32-s2-saola-1',
    defaultPins: { mosi: 11, sclk: 12, cs: 10, dc: 9, rst: 8, bl: 7, led: 15 },
    summary: 'Native USB OTG + Wi-Fi single-core LX7 with ULP-RISC-V coprocessor; no BLE radio onboard.',
  },
  {
    id: 'esp32_s3',
    label: 'ESP32-S3 (Dual LX7)',
    short: 'S3',
    arch: 'Xtensa LX7',
    cores: 2,
    maxMhz: 240,
    sramBytes: 512 * 1024,
    maxGpio: 48,
    psramMaxMb: 16,
    flashMaxMb: 32,
    simdLanes: 8,
    hasDualBandWifi: false,
    hasMipiDsi: false,
    hasUsbOtg: true,
    hasLpCore: true,
    maxSpiMhz: 80,
    adcChannels: 20,
    pwmChannels: 8,
    barrierIsa: 'xtensa_memw',
    idfTargetMacro: 'CONFIG_IDF_TARGET_ESP32S3',
    flashPins: [26, 27, 28, 29, 30, 31, 32],
    usbPins: [19, 20],
    octalPsramPins: [33, 34, 35, 36, 37],
    strappingPins: [0, 3, 45, 46],
    hasWifi: true,
    hasBle: true,
    hasThread: false,
    hasEthernet: false,
    platformioBoard: 'esp32-s3-devkitc-1',
    defaultPins: { mosi: 11, sclk: 12, cs: 10, dc: 9, rst: 8, bl: 7, led: 48 },
    summary: 'Flagship dual-core LX7 with PIE vector SIMD, Octal PSRAM, Wi-Fi 4, and BLE 5.',
  },
  {
    id: 'esp32_c2',
    label: 'ESP32-C2 / ESP8684 (RISC-V)',
    short: 'C2',
    arch: 'RISC-V RV32IMC',
    cores: 1,
    maxMhz: 120,
    sramBytes: 272 * 1024,
    maxGpio: 20,
    psramMaxMb: 0,
    flashMaxMb: 4,
    simdLanes: 1,
    hasDualBandWifi: false,
    hasMipiDsi: false,
    hasUsbOtg: false,
    hasLpCore: false,
    maxSpiMhz: 40,
    adcChannels: 5,
    pwmChannels: 6,
    barrierIsa: 'riscv_fence',
    idfTargetMacro: 'CONFIG_IDF_TARGET_ESP32C2',
    flashPins: [12, 13, 14, 15, 16, 17],
    usbPins: [],
    octalPsramPins: [],
    strappingPins: [8, 9],
    hasWifi: true,
    hasBle: true,
    hasThread: false,
    hasEthernet: false,
    platformioBoard: 'esp32-c2-devkitm-1',
    defaultPins: { mosi: 6, sclk: 4, cs: 7, dc: 5, rst: 10, bl: 3, led: 2 },
    summary: 'Ultra-compact ESP8684 RISC-V MCU (120 MHz, 272 KB SRAM) with Wi-Fi 4 and BLE 5.',
  },
  {
    id: 'esp32_c3',
    label: 'ESP32-C3 (RISC-V)',
    short: 'C3',
    arch: 'RISC-V RV32IMC',
    cores: 1,
    maxMhz: 160,
    sramBytes: 400 * 1024,
    maxGpio: 21,
    psramMaxMb: 0,
    flashMaxMb: 16,
    simdLanes: 1,
    hasDualBandWifi: false,
    hasMipiDsi: false,
    hasUsbOtg: false,
    hasLpCore: false,
    maxSpiMhz: 80,
    adcChannels: 6,
    pwmChannels: 6,
    barrierIsa: 'riscv_fence',
    idfTargetMacro: 'CONFIG_IDF_TARGET_ESP32C3',
    flashPins: [12, 13, 14, 15, 16, 17],
    usbPins: [18, 19],
    octalPsramPins: [],
    strappingPins: [2, 8, 9],
    hasWifi: true,
    hasBle: true,
    hasThread: false,
    hasEthernet: false,
    platformioBoard: 'esp32-c3-devkitm-1',
    defaultPins: { mosi: 6, sclk: 4, cs: 7, dc: 5, rst: 10, bl: 3, led: 8 },
    summary: 'Ultra-lean single-core RISC-V MCU with Wi-Fi 4 and BLE 5 (22 GPIOs).',
  },
  {
    id: 'esp32_c5',
    label: 'ESP32-C5 (Dual-Band Wi-Fi 6)',
    short: 'C5',
    arch: 'RISC-V RV32IMAC',
    cores: 1,
    maxMhz: 240,
    sramBytes: 384 * 1024,
    maxGpio: 28,
    psramMaxMb: 8,
    flashMaxMb: 16,
    simdLanes: 1,
    hasDualBandWifi: true,
    hasMipiDsi: false,
    hasUsbOtg: false,
    hasLpCore: true,
    maxSpiMhz: 80,
    adcChannels: 6,
    pwmChannels: 6,
    barrierIsa: 'riscv_fence',
    idfTargetMacro: 'CONFIG_IDF_TARGET_ESP32C5',
    flashPins: [16, 17, 18, 19, 20, 21],
    usbPins: [13, 14],
    octalPsramPins: [],
    strappingPins: [2, 7, 27],
    hasWifi: true,
    hasBle: true,
    hasThread: true,
    hasEthernet: false,
    platformioBoard: 'esp32-c5-devkitc-1',
    defaultPins: { mosi: 6, sclk: 4, cs: 10, dc: 5, rst: 8, bl: 3, led: 9 },
    summary: 'Dual-band 2.4/5 GHz Wi-Fi 6 + BLE 5 + 802.15.4 Thread/Zigbee RISC-V @ 240 MHz.',
  },
  {
    id: 'esp32_c6',
    label: 'ESP32-C6 (Wi-Fi 6 + Thread)',
    short: 'C6',
    arch: 'RISC-V RV32IMAC',
    cores: 1,
    maxMhz: 160,
    sramBytes: 512 * 1024,
    maxGpio: 30,
    psramMaxMb: 0,
    flashMaxMb: 16,
    simdLanes: 1,
    hasDualBandWifi: false,
    hasMipiDsi: false,
    hasUsbOtg: false,
    hasLpCore: true,
    maxSpiMhz: 80,
    adcChannels: 7,
    pwmChannels: 6,
    barrierIsa: 'riscv_fence',
    idfTargetMacro: 'CONFIG_IDF_TARGET_ESP32C6',
    flashPins: [24, 25, 26, 27, 28, 29, 30],
    usbPins: [12, 13],
    octalPsramPins: [],
    strappingPins: [8, 9, 15],
    hasWifi: true,
    hasBle: true,
    hasThread: true,
    hasEthernet: false,
    platformioBoard: 'esp32-c6-devkitc-1',
    defaultPins: { mosi: 6, sclk: 7, cs: 18, dc: 19, rst: 20, bl: 21, led: 8 },
    summary: 'Multi-radio RISC-V: Wi-Fi 6, BLE 5.3, and 802.15.4 Thread/Zigbee.',
  },
  {
    id: 'esp32_c61',
    label: 'ESP32-C61 (Wi-Fi 6 + PSRAM)',
    short: 'C61',
    arch: 'RISC-V RV32IMAC',
    cores: 1,
    maxMhz: 160,
    sramBytes: 320 * 1024,
    maxGpio: 28,
    psramMaxMb: 8,
    flashMaxMb: 16,
    simdLanes: 1,
    hasDualBandWifi: false,
    hasMipiDsi: false,
    hasUsbOtg: false,
    hasLpCore: false,
    maxSpiMhz: 80,
    adcChannels: 4,
    pwmChannels: 6,
    barrierIsa: 'riscv_fence',
    idfTargetMacro: 'CONFIG_IDF_TARGET_ESP32C61',
    flashPins: [16, 17, 18, 19, 20, 21],
    usbPins: [12, 13],
    octalPsramPins: [],
    strappingPins: [8, 9],
    hasWifi: true,
    hasBle: true,
    hasThread: false,
    hasEthernet: false,
    platformioBoard: 'esp32-c61-devkitc-1',
    defaultPins: { mosi: 6, sclk: 7, cs: 10, dc: 5, rst: 4, bl: 3, led: 8 },
    summary: 'Cost-optimized Wi-Fi 6 + BLE 5 RISC-V with external PSRAM support (up to 8 MB).',
  },
  {
    id: 'esp32_h2',
    label: 'ESP32-H2 (BLE + Thread)',
    short: 'H2',
    arch: 'RISC-V RV32IMAC',
    cores: 1,
    maxMhz: 96,
    sramBytes: 320 * 1024,
    maxGpio: 27,
    psramMaxMb: 0,
    flashMaxMb: 4,
    simdLanes: 1,
    hasDualBandWifi: false,
    hasMipiDsi: false,
    hasUsbOtg: false,
    hasLpCore: false,
    maxSpiMhz: 40,
    adcChannels: 5,
    pwmChannels: 6,
    barrierIsa: 'riscv_fence',
    idfTargetMacro: 'CONFIG_IDF_TARGET_ESP32H2',
    flashPins: [15, 16, 17, 18, 19, 20, 21],
    usbPins: [26, 27],
    octalPsramPins: [],
    strappingPins: [8, 9, 25],
    hasWifi: false,
    hasBle: true,
    hasThread: true,
    hasEthernet: false,
    platformioBoard: 'esp32-h2-devkitm-1',
    defaultPins: { mosi: 4, sclk: 5, cs: 1, dc: 2, rst: 3, bl: 0, led: 8 },
    summary: 'Low-power 802.15.4 Thread/Zigbee & BLE 5.3 Matter node (no Wi-Fi radio).',
  },
  {
    id: 'esp32_p4',
    label: 'ESP32-P4 (Dual HP RISC-V)',
    short: 'P4',
    arch: 'RISC-V Dual HP',
    cores: 2,
    maxMhz: 400,
    sramBytes: 768 * 1024,
    maxGpio: 54,
    psramMaxMb: 32,
    flashMaxMb: 32,
    simdLanes: 8,
    hasDualBandWifi: false,
    hasMipiDsi: true,
    hasUsbOtg: true,
    hasLpCore: true,
    maxSpiMhz: 80,
    adcChannels: 14,
    pwmChannels: 8,
    barrierIsa: 'riscv_fence',
    idfTargetMacro: 'CONFIG_IDF_TARGET_ESP32P4',
    flashPins: [24, 25, 26, 27, 28, 29],
    usbPins: [22, 23],
    octalPsramPins: [30, 31, 32, 33, 34, 35],
    strappingPins: [36, 37, 38],
    hasWifi: false,
    hasBle: false,
    hasThread: false,
    hasEthernet: true,
    logicalCores: 3,
    hasMipiCsi: true,
    hasIsp: true,
    hasPpa2dDma: true,
    hasH264Codec: true,
    hasJpegCodec: true,
    hasPieSimd: true,
    hasSdmmc: true,
    platformioBoard: 'esp32-p4-function-ev',
    defaultPins: { mosi: 11, sclk: 12, cs: 10, dc: 9, rst: 8, bl: 7, led: 40 },
    summary: '400 MHz dual-core HP RISC-V + LP core HMI MCU with 32 MB PSRAM/Flash, PIE SIMD, MIPI DSI/CSI, ISP, PPA 2D-DMA, H.264/JPEG, USB HS & Ethernet (no integrated radio; optional ESP32-C6 SDIO companion).',
  },
  {
    id: 'esp32_auto',
    label: 'ESP32* Universal Auto-Detect',
    short: 'ESP32*',
    arch: 'ESP32* Auto',
    cores: 2,
    maxMhz: 240,
    sramBytes: 512 * 1024,
    maxGpio: 48,
    psramMaxMb: 16,
    flashMaxMb: 32,
    simdLanes: 8,
    hasDualBandWifi: true,
    hasMipiDsi: false,
    hasUsbOtg: true,
    hasLpCore: true,
    maxSpiMhz: 80,
    adcChannels: 20,
    pwmChannels: 8,
    barrierIsa: 'auto',
    idfTargetMacro: 'CONFIG_IDF_TARGET_AUTO',
    flashPins: [26, 27, 28, 29, 30, 31, 32],
    usbPins: [19, 20],
    octalPsramPins: [33, 34, 35, 36, 37],
    strappingPins: [0, 3, 45, 46],
    hasWifi: true,
    hasBle: true,
    hasThread: true,
    hasEthernet: true,
    platformioBoard: 'esp32-s3-devkitc-1',
    defaultPins: { mosi: 11, sclk: 12, cs: 10, dc: 9, rst: 8, bl: 7, led: 48 },
    summary: 'Portable CONFIG_IDF_TARGET_* dispatch accommodating any ESP32* chip with compile-time guards.',
  },
];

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
    shape: 'rect',
    summary: 'Runs CQNL directly over USB Serial REPL with optional RGB status LED.',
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
    shape: 'rect',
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
    shape: 'rect',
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
    shape: 'rect',
    summary: 'Ultra-lean 1 KB monochrome framebuffer ideal for low-power battery CQNL nodes.',
  },
  {
    id: 'gc9a01_240',
    label: 'GC9A01 · 240×240 Round SPI',
    short: 'GC9A01 Ø',
    width: 240,
    height: 240,
    bpp: 16,
    driver: 'GC9A01_ROUND',
    hasScreen: true,
    shape: 'round',
    summary: 'Circular 240px IPS watch/gauge face; radial safe-zone clipping keeps Qt<T> inside bezel.',
  },
  {
    id: 'sh8601_466',
    label: 'SH8601 · 466×466 Round AMOLED',
    short: 'SH8601 Ø',
    width: 466,
    height: 466,
    bpp: 16,
    driver: 'SH8601_AMOLED',
    hasScreen: true,
    shape: 'round',
    summary: 'High-DPI circular AMOLED (434 KB full frame vs 14.9 KB Strip DMA — massive SRAM savings!).',
  },
  {
    id: 'st7735_160',
    label: 'ST7735 · 128×160 SPI TFT',
    short: 'ST7735',
    width: 128,
    height: 160,
    bpp: 16,
    driver: 'ST7735_SPI',
    hasScreen: true,
    shape: 'rect',
    summary: 'Compact 1.8" 128×160 RGB565 SPI display for pocket nodes.',
  },
  {
    id: 'st7789_320',
    label: 'ST7789 · 240×320 SPI TFT',
    short: 'ST7789V',
    width: 240,
    height: 320,
    bpp: 16,
    driver: 'ST7789_320',
    hasScreen: true,
    shape: 'rect',
    summary: 'Portrait 240×320 IPS SPI TFT panel with wide viewing angles.',
  },
  {
    id: 'st7796_480',
    label: 'ST7796 · 320×480 SPI TFT',
    short: 'ST7796',
    width: 320,
    height: 480,
    bpp: 16,
    driver: 'ST7796_SPI',
    hasScreen: true,
    shape: 'rect',
    summary: 'High-resolution 3.5"–4.0" 320×480 SPI panel ideal for Strip DMA.',
  },
  {
    id: 'ili9488_480',
    label: 'ILI9488 · 320×480 SPI TFT',
    short: 'ILI9488',
    width: 320,
    height: 480,
    bpp: 16,
    driver: 'ILI9488_SPI',
    hasScreen: true,
    shape: 'rect',
    summary: '3.5" 320×480 SPI TFT commonly paired with XPT2046 resistive touch.',
  },
  {
    id: 'ssd1306_32',
    label: 'SSD1306 · 128×32 OLED',
    short: 'OLED32',
    width: 128,
    height: 32,
    bpp: 1,
    driver: 'SSD1306_32',
    hasScreen: true,
    shape: 'rect',
    summary: 'Minimal 512-byte 1bpp monochrome OLED status strip.',
  },
  {
    id: 'sh1106_128',
    label: 'SH1106 · 128×64 OLED',
    short: 'SH1106',
    width: 128,
    height: 64,
    bpp: 1,
    driver: 'SH1106_I2C',
    hasScreen: true,
    shape: 'rect',
    summary: '1.3" 128×64 monochrome I2C OLED (1 KB framebuffer, 2px column offset).',
  },
  {
    id: 'ssd1351_128',
    label: 'SSD1351 · 128×128 Color OLED',
    short: 'SSD1351',
    width: 128,
    height: 128,
    bpp: 16,
    driver: 'SSD1351_SPI',
    hasScreen: true,
    shape: 'rect',
    summary: '1.5" RGB565 high-contrast OLED over SPI (32 KB full frame).',
  },
  {
    id: 'epd_213',
    label: 'GxEPD2 · 2.13" E-Paper',
    short: 'EPD 2.13"',
    width: 250,
    height: 122,
    bpp: 1,
    driver: 'GXEPD2_213',
    hasScreen: true,
    shape: 'rect',
    summary: 'Bistable ultra-low-power 250×122 e-Ink panel.',
  },
  {
    id: 'epd_290',
    label: 'GxEPD2 · 2.9" E-Paper',
    short: 'EPD 2.9"',
    width: 296,
    height: 128,
    bpp: 1,
    driver: 'GXEPD2_290',
    hasScreen: true,
    shape: 'rect',
    summary: 'Bistable 296×128 e-Ink badge display.',
  },
  {
    id: 'epd_420',
    label: 'GxEPD2 · 4.2" E-Paper',
    short: 'EPD 4.2"',
    width: 400,
    height: 300,
    bpp: 1,
    driver: 'GXEPD2_420',
    hasScreen: true,
    shape: 'rect',
    interface: 'spi',
    summary: 'Large 400×300 e-Ink dashboard panel (15 KB monochrome buffer).',
  },
  {
    id: 'mipi_dsi_800x480',
    label: 'MIPI-DSI · 800×480 WVGA',
    short: 'DSI 800',
    width: 800,
    height: 480,
    bpp: 16,
    driver: 'MIPI_DSI_800x480',
    hasScreen: true,
    shape: 'rect',
    interface: 'mipi_dsi',
    summary: 'ESP32-P4 2-lane MIPI-DSI 800×480 RGB565 (750 KB/frame · double-buffered in PSRAM via PPA 2D-DMA).',
  },
  {
    id: 'mipi_dsi_1024x600',
    label: 'MIPI-DSI · 1024×600 WSVGA',
    short: 'DSI 1024',
    width: 1024,
    height: 600,
    bpp: 16,
    driver: 'MIPI_DSI_1024x600',
    hasScreen: true,
    shape: 'rect',
    interface: 'mipi_dsi',
    summary: 'ESP32-P4 2-lane MIPI-DSI 1024×600 HMI panel (1.17 MB/frame · Full Qt<T> multi-pane ready).',
  },
  {
    id: 'mipi_dsi_1280x800',
    label: 'MIPI-DSI · 1280×800 WXGA',
    short: 'DSI 1280',
    width: 1280,
    height: 800,
    bpp: 16,
    driver: 'MIPI_DSI_1280x800',
    hasScreen: true,
    shape: 'rect',
    interface: 'mipi_dsi',
    summary: 'ESP32-P4 2-lane MIPI-DSI 1280×800 tablet panel (1.95 MB/frame · PSRAM double-buffered).',
  },
  {
    id: 'mipi_dsi_1080p',
    label: 'MIPI-DSI · 1920×1080 FHD',
    short: 'DSI 1080p',
    width: 1920,
    height: 1080,
    bpp: 16,
    driver: 'MIPI_DSI_1080P',
    hasScreen: true,
    shape: 'rect',
    interface: 'mipi_dsi',
    summary: 'ESP32-P4 1080p MIPI-DSI / H.264 showcase panel (3.96 MB/frame · requires 16–32 MB PSRAM).',
  },
];

export const DEFAULT_ESP32_CONFIG: Esp32BoardConfig = {
  chip: 'esp32_s3',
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

export function getEsp32Chip(variant?: Esp32ChipVariantId): Esp32ChipMeta {
  return (
    ESP32_CHIP_VARIANTS.find((c) => c.id === (variant ?? 'esp32_s3')) ??
    ESP32_CHIP_VARIANTS.find((c) => c.id === 'esp32_s3')!
  );
}

export function isEsp32P4(config?: Pick<Esp32BoardConfig, 'chip'> | null): boolean {
  return (config?.chip ?? 'esp32_s3') === 'esp32_p4';
}

export function getEsp32BoardModule(
  moduleId?: Esp32BoardModuleId | null
): Esp32BoardModuleSpec | null {
  if (!moduleId) return null;
  return ESP32_BOARD_MODULES.find((m) => m.id === moduleId) ?? null;
}

export function getBoardModulesForChip(
  chipId?: Esp32ChipVariantId
): ReadonlyArray<Esp32BoardModuleSpec> {
  const id = chipId ?? 'esp32_s3';
  return ESP32_BOARD_MODULES.filter((m) => m.chip === id);
}

export function getEffectiveVddSpiMv(config: Esp32BoardConfig): 1800 | 3300 {
  const mod = getEsp32BoardModule(config.boardModule);
  return mod?.vddSpiMv ?? 3300;
}

export function getBoardMemoryType(config: Esp32BoardConfig): string {
  const chip = getEsp32Chip(config.chip);
  const mod = getEsp32BoardModule(config.boardModule);
  if (mod && mod.chip === chip.id) return mod.memoryType;
  if (chip.id === 'esp32_p4') return getEffectivePsramMb(config) > 0 ? 'qio_hex' : 'qio';
  if (chip.id === 'esp32_s3') {
    if (getEffectiveFlashMb(config) >= 32 && config.psramOctal) return 'opi_opi';
    return config.psramOctal ? 'qio_opi' : 'qio_qspi';
  }
  return config.psramOctal ? 'qio_opi' : 'qio';
}

export function getEffectivePsramMb(config: Esp32BoardConfig): number {
  const chip = getEsp32Chip(config.chip);
  if (chip.psramMaxMb <= 0) return 0;
  if (config.psramMb !== undefined) {
    return Math.min(chip.psramMaxMb, Math.max(0, config.psramMb));
  }
  const mod = getEsp32BoardModule(config.boardModule);
  if (mod && mod.chip === chip.id) {
    return Math.min(chip.psramMaxMb, mod.psramMb);
  }
  return config.psramOctal ? chip.psramMaxMb : Math.min(chip.psramMaxMb, 8);
}

export function getEffectiveFlashMb(config: Esp32BoardConfig): number {
  const chip = getEsp32Chip(config.chip);
  if (config.flashMb !== undefined) {
    return Math.min(chip.flashMaxMb, Math.max(4, config.flashMb));
  }
  const mod = getEsp32BoardModule(config.boardModule);
  if (mod && mod.chip === chip.id) {
    return Math.min(chip.flashMaxMb, mod.flashMb);
  }
  return chip.id === 'esp32_p4' ? 32 : Math.min(chip.flashMaxMb, 16);
}

/**
 * Full Qt<T> (multi-pane containers, data views, graphics scene, PSRAM double-buffered
 * /dev/fb1 with PPA 2D-DMA) unlocks automatically on ESP32-P4 with >=16 MB PSRAM,
 * on ESP32-S3 N32R16V (32 MB Flash / 16 MB Octal PSRAM), or when explicitly enabled.
 */
export function isFullQtUnlocked(config?: Esp32BoardConfig | null): boolean {
  if (!config) return false;
  if (config.fullQtMode !== undefined) return config.fullQtMode;
  if (config.boardModule === 's3_n32r16v' && getEffectivePsramMb(config) >= 16) {
    return true;
  }
  return isEsp32P4(config) && getEffectivePsramMb(config) >= 16;
}

export function applyBoardModule(
  config: Esp32BoardConfig,
  moduleId: Esp32BoardModuleId
): Esp32BoardConfig {
  const mod = getEsp32BoardModule(moduleId);
  if (!mod) return config;
  const chipChanged = (config.chip ?? 'esp32_s3') !== mod.chip;
  const base = chipChanged ? applyChipDefaultPins(config, mod.chip) : config;
  const chip = getEsp32Chip(mod.chip);
  const isP4 = mod.chip === 'esp32_p4';
  return {
    ...base,
    chip: mod.chip,
    boardModule: mod.id,
    flashMb: mod.flashMb,
    psramMb: mod.psramMb,
    psramOctal: true,
    fullQtMode: mod.unlocksFullQt,
    stripDma: mod.psramMb >= 16 ? false : base.stripDma,
    companionC6: isP4 ? (base.companionC6 ?? false) : false,
    spiMhz: base.spiMhz > chip.maxSpiMhz ? chip.maxSpiMhz : base.spiMhz,
  };
}

export function applyChipDefaultPins(
  config: Esp32BoardConfig,
  nextChip: Esp32ChipVariantId
): Esp32BoardConfig {
  const chip = getEsp32Chip(nextChip);
  const isP4 = chip.id === 'esp32_p4';
  const nextPsramMb: Esp32BoardConfig['psramMb'] =
    chip.psramMaxMb >= 32 ? 32 : chip.psramMaxMb >= 16 ? 16 : chip.psramMaxMb >= 8 ? 8 : 0;
  const nextFlashMb: Esp32BoardConfig['flashMb'] =
    chip.flashMaxMb >= 32 ? 32 : chip.flashMaxMb >= 16 ? 16 : chip.flashMaxMb >= 8 ? 8 : 4;
  const preservedMod =
    config.boardModule && getEsp32BoardModule(config.boardModule)?.chip === chip.id
      ? config.boardModule
      : isP4
        ? 'p4_n32r32'
        : undefined;
  return {
    ...config,
    chip: chip.id,
    boardModule: preservedMod,
    psramOctal: chip.psramMaxMb > 0 && chip.octalPsramPins.length > 0 ? (isP4 ? true : config.psramOctal) : false,
    psramMb: nextPsramMb,
    flashMb: nextFlashMb,
    companionC6: isP4 ? (config.companionC6 ?? false) : false,
    fullQtMode: isP4 ? true : false,
    stripDma: isP4 ? false : config.stripDma,
    spiMhz: config.spiMhz > chip.maxSpiMhz ? chip.maxSpiMhz : config.spiMhz,
    pins: { ...chip.defaultPins },
  };
}

/**
 * Computes the `(. target (. max ()))` hardware ceiling profile for any ESP32* target
 * and active display configuration.
 */
export function computeTargetMaxCapability(config: Esp32BoardConfig): TargetMaxCapability {
  const chip = getEsp32Chip(config.chip);
  const meta = getEsp32Profile(config.profile);
  const fullFrameBytes = meta.hasScreen
    ? Math.ceil((meta.width * meta.height * meta.bpp) / 8)
    : 0;
  const usableSramBytes = Math.max(64 * 1024, Math.floor(chip.sramBytes * 0.72));
  const hasBigPsram = chip.psramMaxMb >= 8;
  const hasMegaPsram = chip.psramMaxMb >= 16;
  const isMipi = meta.interface === 'mipi_dsi';
  const recommendedBufferMode: TargetMaxCapability['recommendedBufferMode'] = !meta.hasScreen
    ? 'headless_cdc'
    : meta.bpp === 1
      ? 'mono_full'
      : hasMegaPsram && (isMipi || fullFrameBytes <= 4 * 1024 * 1024)
        ? 'full_frame_psram'
        : hasBigPsram && fullFrameBytes <= 512 * 1024
          ? 'full_frame_psram'
          : 'strip_dma_16';

  const consCap = chip.sramBytes >= 768 * 1024 ? 256 : chip.sramBytes >= 512 * 1024 ? 128 : chip.sramBytes >= 384 * 1024 ? 96 : 64;
  const organelleSlots = chip.psramMaxMb >= 32 ? 128 : hasBigPsram ? 64 : chip.sramBytes >= 512 * 1024 ? 32 : 16;
  const continuumPages = Math.max(
    4,
    Math.min(chip.psramMaxMb >= 32 ? 128 : hasBigPsram ? 64 : 16, Math.floor(usableSramBytes / (4096 * 4)))
  );
  const holodbPages = chip.psramMaxMb >= 32 ? 512 : hasBigPsram ? 256 : Math.max(8, Math.floor(chip.flashMaxMb * 8));
  const estQ16Mops = Math.round(
    (chip.cores * chip.maxMhz * (chip.simdLanes > 1 ? 1.8 : 0.42)) * 10
  ) / 10;

  const radios = [
    chip.hasWifi ? (chip.hasDualBandWifi ? 'Wi-Fi 6 (2.4/5G)' : 'Wi-Fi') : null,
    chip.hasBle ? 'BLE 5' : null,
    chip.hasThread ? '802.15.4' : null,
    chip.hasEthernet ? 'ETH' : null,
    !chip.hasWifi && config.companionC6 ? 'C6 Hosted SDIO (Wi-Fi 6/BLE/Thread)' : null,
  ]
    .filter(Boolean)
    .join(' · ') || 'No onboard radio';

  const peripherals: string[] = [
    `${chip.maxGpio + 1} GPIOs`,
    `${chip.adcChannels} ADC`,
    `${chip.pwmChannels} PWM`,
    `SPI ${chip.maxSpiMhz} MHz`,
  ];
  if (chip.logicalCores && chip.logicalCores > 2) peripherals.push(`${chip.logicalCores} Cores (HP0/HP1/LP0)`);
  if (chip.psramMaxMb > 0) peripherals.push(`PSRAM ≤${chip.psramMaxMb} MB`);
  if (chip.flashMaxMb >= 32) peripherals.push(`Flash ≤${chip.flashMaxMb} MB`);
  if (chip.simdLanes > 1) peripherals.push(`PIE SIMD ×${chip.simdLanes}`);
  if (chip.hasUsbOtg) peripherals.push(chip.id === 'esp32_p4' ? 'USB 2.0 HS OTG' : 'USB OTG');
  if (chip.hasLpCore) peripherals.push('LP/ULP Core');
  if (chip.hasMipiDsi) peripherals.push('MIPI-DSI');
  if (chip.hasMipiCsi) peripherals.push('MIPI-CSI + ISP');
  if (chip.hasPpa2dDma) peripherals.push('PPA 2D-DMA');
  if (chip.hasH264Codec || chip.hasJpegCodec) peripherals.push('H.264/JPEG');
  if (chip.hasSdmmc) peripherals.push('SDMMC');
  if (isFullQtUnlocked(config)) peripherals.push('Full Qt<T>');

  return {
    chipId: chip.id,
    chipLabel: chip.label,
    formula: `(. ${chip.id} (. max ()))`,
    barrierIsa: chip.barrierIsa,
    idfTargetMacro: chip.idfTargetMacro,
    cores: chip.cores,
    maxMhz: chip.maxMhz,
    sramBytes: chip.sramBytes,
    usableSramBytes,
    psramMaxMb: chip.psramMaxMb,
    flashMaxMb: chip.flashMaxMb,
    vectorLanes: chip.simdLanes,
    consCap,
    organelleSlots,
    continuumPages,
    holodbPages,
    estQ16Mops,
    maxSpiMhz: chip.maxSpiMhz,
    serialBaud: 921600,
    psramOctal: chip.psramMaxMb > 0 && chip.octalPsramPins.length > 0,
    stripDma: recommendedBufferMode === 'strip_dma_16',
    recommendedBufferMode,
    radioSummary: radios,
    peripherals,
  };
}

/**
 * Applies the maximum safe hardware capability profile `(. target (. max ()))` to a board config.
 */
export function applyMaxCapabilityConfig(config: Esp32BoardConfig): Esp32BoardConfig {
  const maxCap = computeTargetMaxCapability(config);
  return {
    ...config,
    psramOctal: maxCap.psramOctal,
    stripDma: maxCap.stripDma,
    spiMhz: maxCap.maxSpiMhz,
    serialBaud: maxCap.serialBaud,
  };
}

export function getEsp32Profile(profile: Esp32DisplayProfile): Esp32ProfileMeta {
  return ESP32_PROFILES.find((p) => p.id === profile) ?? ESP32_PROFILES[0];
}

export function validateEsp32Pins(config: Esp32BoardConfig): PinIssue[] {
  const chip = getEsp32Chip(config.chip);
  const meta = getEsp32Profile(config.profile);
  const issues: PinIssue[] = [];

  const isMipiDsi = meta.interface === 'mipi_dsi';
  if (isMipiDsi && !chip.hasMipiDsi) {
    issues.push({
      severity: 'error',
      pinName: 'DSI',
      gpio: -1,
      message: `${meta.label} requires a MIPI-DSI PHY (supported on ESP32-P4).`,
    });
  }

  const activeEntries: Array<[string, number]> =
    meta.hasScreen && !isMipiDsi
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

  if (config.companionC6 && chip.id === 'esp32_p4') {
    const c6Reserved = new Set<number>(Object.values(ESP32_P4_COMPANION_C6_SDIO_PINS));
    for (const [name, gpio] of activeEntries) {
      if (c6Reserved.has(gpio)) {
        issues.push({
          severity: 'warning',
          pinName: name,
          gpio,
          message: `${name} uses GPIO${gpio}, which is shared with the optional ESP32-C6 hosted SDIO companion link.`,
        });
      }
    }
  }

  const seen = new Map<number, string>();

  for (const [name, gpio] of activeEntries) {
    if (!Number.isInteger(gpio) || gpio < 0 || gpio > chip.maxGpio) {
      issues.push({
        severity: 'error',
        pinName: name,
        gpio,
        message: `${name} GPIO${gpio} is out of ${chip.label} range (0–${chip.maxGpio}).`,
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

    if (chip.usbPins.includes(gpio)) {
      issues.push({
        severity: 'error',
        pinName: name,
        gpio,
        message: `${name} uses GPIO${gpio}, which is reserved for native USB D-/D+ on ${chip.short}.`,
      });
    } else if (chip.flashPins.includes(gpio)) {
      issues.push({
        severity: 'error',
        pinName: name,
        gpio,
        message: `${name} uses GPIO${gpio}, which is wired to internal SPI Flash on ${chip.short}.`,
      });
    } else if (config.psramOctal && chip.octalPsramPins.includes(gpio)) {
      const mod = getEsp32BoardModule(config.boardModule);
      const memTag = mod
        ? `${mod.short} ${mod.psramMode.toUpperCase()} PSRAM (${mod.memoryType}${mod.vddSpiMv === 1800 ? ' @ 1.8V' : ''})`
        : `PSRAM on ${chip.short}`;
      issues.push({
        severity: 'error',
        pinName: name,
        gpio,
        message: `${name} uses GPIO${gpio}, which is reserved for ${memTag} (disable PSRAM or remap).`,
      });
    } else if (
      getEsp32BoardModule(config.boardModule)?.strappingGuardPins.includes(gpio)
    ) {
      const mod = getEsp32BoardModule(config.boardModule)!;
      issues.push({
        severity: 'error',
        pinName: name,
        gpio,
        message: `${name} uses GPIO${gpio}, which controls ${mod.vddSpiMv === 1800 ? '1.8V VDD_SPI' : 'VDD_SPI'} strapping on ${mod.short} — overriding breaks Octal Flash/PSRAM boot.`,
      });
    } else if (chip.strappingPins.includes(gpio)) {
      issues.push({
        severity: 'warning',
        pinName: name,
        gpio,
        message: `${name} uses boot strapping pin GPIO${gpio} on ${chip.short} — pull state affects reset.`,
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
  chipSramBytes: number;
  sramPercent: number;
  usesStripDma: boolean;
  fitsComfortable: boolean;
  /** External PSRAM & Flash telemetry (N16R8, N32R16V, and ESP32-P4). */
  psramUsedBytes: number;
  psramTotalBytes: number;
  psramPercent: number;
  flashUsedBytes: number;
  flashTotalBytes: number;
  flashPercent: number;
  doubleBufferedPsram: boolean;
  ppa2dDma: boolean;
  fullQtUnlocked: boolean;
  boardModuleLabel: string | null;
  vddSpiMv: 1800 | 3300;
  memoryType: string;
}

export function estimateEsp32Budget(config: Esp32BoardConfig): Esp32MemoryBudget {
  const chip = getEsp32Chip(config.chip);
  const meta = getEsp32Profile(config.profile);
  const mod = getEsp32BoardModule(config.boardModule);
  const fullFrameBytes = meta.hasScreen
    ? Math.ceil((meta.width * meta.height * meta.bpp) / 8)
    : 0;
  const isMipiDsi = meta.interface === 'mipi_dsi';
  const psramTotalBytes = getEffectivePsramMb(config) * 1024 * 1024;
  const flashTotalBytes = getEffectiveFlashMb(config) * 1024 * 1024;
  const fullQtUnlocked = isFullQtUnlocked(config);
  const isHighMemS3 = chip.id === 'esp32_s3' && config.boardModule === 's3_n32r16v' && psramTotalBytes >= 16 * 1024 * 1024;
  const doubleBufferedPsram =
    meta.hasScreen &&
    meta.bpp > 1 &&
    psramTotalBytes >= 8 * 1024 * 1024 &&
    (isMipiDsi || (!config.stripDma && (chip.id === 'esp32_p4' || isHighMemS3)));
  const ppa2dDma = Boolean(chip.hasPpa2dDma && doubleBufferedPsram);

  let displayBufferBytes = 0;
  let usesStripDma = false;
  let psramUsedBytes = 0;

  if (meta.hasScreen) {
    if (doubleBufferedPsram) {
      // Double-buffered RGB565 framebuffers live in PSRAM; only 16 KB line/command bounce stays in SRAM
      psramUsedBytes += fullFrameBytes * 2;
      displayBufferBytes = 16 * 1024;
    } else if (meta.bpp === 1) {
      displayBufferBytes = fullFrameBytes; // 1 KB for 128x64 OLED
    } else if (config.stripDma) {
      usesStripDma = true;
      displayBufferBytes = Math.ceil((meta.width * 16 * meta.bpp) / 8); // 16-row DMA strip
    } else {
      displayBufferBytes = fullFrameBytes;
    }
  }

  // Reserve deterministic PSRAM arenas for P4 & high-memory S3 modules (N16R8 / N32R16V)
  if (chip.id === 'esp32_p4' && psramTotalBytes > 0) {
    psramUsedBytes += fullQtUnlocked ? 1024 * 1024 : 256 * 1024; // Qt<T> surface & font cache
    if (chip.hasMipiCsi && fullFrameBytes >= 800 * 480 * 2) {
      psramUsedBytes += 2 * 1024 * 1024; // CSI/ISP + H.264/JPEG ring buffer
    }
  } else if (config.boardModule === 's3_n32r16v' && psramTotalBytes > 0) {
    psramUsedBytes += 512 * 1024; // Full Qt<T> surface & 32MB OPI flash XIP cache
  } else if (config.boardModule === 's3_n16r8' && psramTotalBytes > 0) {
    psramUsedBytes += 256 * 1024; // N16R8 Octal PSRAM widget & 6NF ring cache
  }

  const totalSramBytes = ESP32_CQNL_CORE_BYTES + displayBufferBytes;
  const sramPercent = Math.round((totalSramBytes / chip.sramBytes) * 100);
  const psramPercent = psramTotalBytes > 0 ? Math.min(100, Math.round((psramUsedBytes / psramTotalBytes) * 100)) : 0;

  // Deterministic static firmware/asset flash estimate
  const flashUsedBytes =
    (chip.id === 'esp32_p4' ? 1680 * 1024 : 920 * 1024) +
    (fullQtUnlocked ? 420 * 1024 : 110 * 1024) +
    (config.companionC6 ? 320 * 1024 : 0);
  const flashPercent = flashTotalBytes > 0 ? Math.min(100, Math.round((flashUsedBytes / flashTotalBytes) * 100)) : 0;

  return {
    coreBytes: ESP32_CQNL_CORE_BYTES,
    displayBufferBytes,
    fullFrameBytes,
    totalSramBytes,
    chipSramBytes: chip.sramBytes,
    sramPercent,
    usesStripDma,
    fitsComfortable: sramPercent <= 45,
    psramUsedBytes,
    psramTotalBytes,
    psramPercent,
    flashUsedBytes,
    flashTotalBytes,
    flashPercent,
    doubleBufferedPsram,
    ppa2dDma,
    fullQtUnlocked,
    boardModuleLabel: mod?.short ?? null,
    vddSpiMv: getEffectiveVddSpiMv(config),
    memoryType: getBoardMemoryType(config),
  };
}

export interface Esp32SerialOutput {
  lines: string[];
  dampSteps: number[]; // [0x10000, 0x8000, 0x4000, 0x2000]
}

export function runEsp32SerialCommand(
  cmd: string,
  epoch: number,
  config?: Esp32BoardConfig
): Esp32SerialOutput {
  const clean = cmd.trim().toLowerCase();
  const chip = getEsp32Chip(config?.chip);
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
    const radios = [
      chip.hasWifi ? 'Wi-Fi' : null,
      chip.hasBle ? 'BLE' : null,
      chip.hasThread ? '802.15.4' : null,
      chip.hasEthernet ? 'ETH' : null,
    ].filter(Boolean).join('/') || 'No onboard radio';
    return {
      dampSteps: [s0, s1, s2, s3],
      lines: [
        `> ${clean}`,
        `MCU: ${chip.label} (${chip.arch}, ${chip.cores}C @ ${chip.maxMhz} MHz) · ${radios}`,
        `MAGIC ${hex32(MAGIC_4DOS)} · HQ6T ${hex32(MAGIC_HQ6T)} · TAG ${hex16(TAG_HOLON_QT6_T)} · epoch=${epoch}`,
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
  const chip = getEsp32Chip(config.chip);
  const meta = getEsp32Profile(config.profile);
  const hasScreenFlag = meta.hasScreen ? 1 : 0;
  const isRoundFlag = meta.shape === 'round' ? 1 : 0;
  const avoided: string[] = [];
  if (chip.usbPins.length > 0) avoided.push(`GPIO${chip.usbPins.join('/')} (USB)`);
  if (chip.flashPins.length > 0) avoided.push(`GPIO${chip.flashPins[0]}-${chip.flashPins[chip.flashPins.length - 1]} (Flash)`);
  if (config.psramOctal && chip.octalPsramPins.length > 0) {
    avoided.push(`GPIO${chip.octalPsramPins[0]}-${chip.octalPsramPins[chip.octalPsramPins.length - 1]} (PSRAM)`);
  }

  const maxCap = computeTargetMaxCapability(config);
  const mainCpp = `// CQNL 1.0 ${chip.label} Firmware Bundle (${meta.label})
// Target: ${chip.label} · ${chip.cores}x ${chip.arch} @ ${chip.maxMhz} MHz · ${Math.round(chip.sramBytes / 1024)} KB SRAM
// Max Cap: ${maxCap.formula} · Barrier=${maxCap.barrierIsa} · ConsCap=${maxCap.consCap} · SIMD=${maxCap.vectorLanes}
// Mode: ${meta.hasScreen ? `SPI Display (${meta.driver} ${meta.width}x${meta.height}${meta.shape === 'round' ? ' ROUND' : ''}, ${config.stripDma ? '16-row Strip DMA' : 'Full Frame'})` : 'Headless USB CDC Serial REPL'}
#include <Arduino.h>
#include <cstdint>
${meta.hasScreen ? '#include <SPI.h>' : '// No SPI display headers linked in headless build'}

#define CQNL_CHIP_VARIANT    "${chip.id}"
#define ${maxCap.idfTargetMacro} 1
#define CQNL_BARRIER_ISA     "${maxCap.barrierIsa}"
#define CQNL_MAX_CAP_CONS    ${maxCap.consCap}
#define CQNL_MAX_CAP_ORGS    ${maxCap.organelleSlots}
#define CQNL_MAX_CAP_PAGES   ${maxCap.continuumPages}
#define CQNL_MAX_CAP_LANES   ${maxCap.vectorLanes}
#define CQNL_CHIP_HAS_WIFI   ${chip.hasWifi ? 1 : 0}
#define CQNL_CHIP_HAS_BLE    ${chip.hasBle ? 1 : 0}
#define CQNL_CHIP_HAS_THREAD ${chip.hasThread ? 1 : 0}
#define CQNL_HAS_SPI_DISPLAY ${hasScreenFlag}
#define CQNL_DISP_ROUND      ${isRoundFlag}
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
  Serial.printf("CQNL %s %s %dx%d%s ready @ %u MHz\\n",
                CQNL_CHIP_VARIANT, "${meta.driver}", CQNL_DISP_W, CQNL_DISP_H,
                CQNL_DISP_ROUND ? " (round)" : "", ${config.spiMhz});
#else
  Serial.printf("CQNL %s Headless USB CDC REPL ready (no SPI screen).\\n", CQNL_CHIP_VARIANT);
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
      Serial.printf("chip=%s epoch=%u mode=%s\\n", CQNL_CHIP_VARIANT, cqnl_epoch, "${meta.driver}");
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

  const effectivePsramMb = getEffectivePsramMb(config);
  const effectiveFlashMb = getEffectiveFlashMb(config);
  const effectiveVddSpiMv = getEffectiveVddSpiMv(config);
  const boardMod = getEsp32BoardModule(config.boardModule);
  const memoryType = getBoardMemoryType(config);
  const fullQtUnlocked = isFullQtUnlocked(config);
  const isMipiDsi = meta.interface === 'mipi_dsi';
  const epocSlotCap =
    boardMod?.epocMaxSlots ?? (chip.id === 'esp32_p4' ? 8 : 4);

  const memLine =
    chip.id === 'esp32_p4'
      ? [
          `board_build.f_cpu = ${chip.maxMhz}000000L`,
          `board_build.flash_size = ${effectiveFlashMb}MB`,
          `board_upload.flash_size = ${effectiveFlashMb}MB`,
          `board_build.partitions = ${boardMod?.partitions ?? (effectiveFlashMb >= 32 ? 'default_32MB.csv' : 'default_16MB.csv')}`,
          `board_build.psram_type = ${effectivePsramMb > 0 ? 'hex' : 'none'}`,
        ].join('\n')
      : chip.id === 'esp32_s3'
        ? config.psramOctal || boardMod
          ? [
              `board_build.arduino.memory_type = ${memoryType}`,
              `board_build.flash_mode = ${boardMod?.flashMode ?? (effectiveFlashMb >= 32 ? 'opi' : 'qio')}`,
              `board_build.flash_size = ${effectiveFlashMb}MB`,
              `board_upload.flash_size = ${effectiveFlashMb}MB`,
              `board_build.partitions = ${boardMod?.partitions ?? (effectiveFlashMb >= 32 ? 'default_32MB.csv' : 'default_16MB.csv')}`,
            ].join('\n')
          : 'board_build.arduino.memory_type = qio_qspi'
        : `board_build.f_cpu = ${chip.maxMhz}000000L`;

  const usbFlag = chip.usbPins.length > 0 && chip.id !== 'esp32' ? '  -DARDUINO_USB_CDC_ON_BOOT=1\n' : '';
  const moduleFlags =
    boardMod || chip.id === 'esp32_p4'
      ? [
          ...(boardMod ? [`  -DCQNL_BOARD_MODULE=\\"${boardMod.id}\\"`] : []),
          ...(effectivePsramMb > 0 && chip.id === 'esp32_s3' ? ['  -DBOARD_HAS_PSRAM'] : []),
          ...(chip.id === 'esp32_p4' ? ['  -DCQNL_TARGET_ESP32_P4=1'] : []),
          `  -DCQNL_PSRAM_MB=${effectivePsramMb}`,
          `  -DCQNL_FLASH_MB=${effectiveFlashMb}`,
          `  -DCQNL_VDD_SPI_MV=${effectiveVddSpiMv}`,
          `  -DCQNL_FULL_QT_T=${fullQtUnlocked ? 1 : 0}`,
          `  -DCQNL_EPOC_SLOTS=${epocSlotCap}`,
          ...(chip.id === 'esp32_p4'
            ? [
                `  -DCQNL_P4_PPA_2D_DMA=${chip.hasPpa2dDma ? 1 : 0}`,
                `  -DCQNL_P4_MIPI_DSI=${isMipiDsi ? 1 : 0}`,
                `  -DCQNL_P4_MIPI_CSI=${chip.hasMipiCsi ? 1 : 0}`,
                `  -DCQNL_COMPANION_C6_SDIO=${config.companionC6 ? 1 : 0}`,
              ]
            : []),
        ].join('\n') + '\n'
      : '';

  const pioEnvName =
    chip.id === 'esp32_p4' && (!boardMod || boardMod.id === 'p4_n32r32')
      ? 'esp32_p4_cqnl'
      : boardMod?.platformioEnv ?? `${chip.id}_cqnl`;

  const platformioIni = `; PlatformIO project configuration for CQNL 1.0 on ${boardMod ? boardMod.label : chip.label}
[env:${pioEnvName}]
platform = espressif32
board = ${boardMod?.platformioBoard ?? chip.platformioBoard}
framework = arduino
monitor_speed = ${config.serialBaud}
${memLine}
build_flags =
${usbFlag}${moduleFlags}  -DCQNL_CHIP_VARIANT=\\"${chip.id}\\"
  -DCQNL_HAS_SPI_DISPLAY=${hasScreenFlag && !isMipiDsi ? 1 : 0}
  -DCQNL_DISP_DRIVER=\\"${meta.driver}\\"
  -DCQNL_DISP_ROUND=${isRoundFlag}
  -DCQNL_STRIP_DMA=${config.stripDma ? 1 : 0}
  -DCQNL_SPI_MHZ=${config.spiMhz}
  -DCQNL_LED_GPIO=${config.pins.led}${
    meta.hasScreen && !isMipiDsi
      ? `\n  -DCQNL_SPI_MOSI=${config.pins.mosi}\n  -DCQNL_SPI_SCLK=${config.pins.sclk}\n  -DCQNL_SPI_CS=${config.pins.cs}\n  -DCQNL_SPI_DC=${config.pins.dc}\n  -DCQNL_SPI_RST=${config.pins.rst}\n  -DCQNL_SPI_BL=${config.pins.bl}`
      : ''
  }`;

  const wiringTable = isMipiDsi
    ? [
        `${chip.label} ↔ ${meta.label} MIPI-DSI Wiring Table`,
        `----------------------------------------------------------------`,
        `Signal       | ${chip.short.padEnd(16)} | Notes`,
        `-------------+------------------+-------------------------------`,
        `MIPI-DSI     | Dedicated 2-Lane | ${meta.width}×${meta.height} RGB565 (PPA 2D-DMA)`,
        `PSRAM FBx2   | ${String(effectivePsramMb).padEnd(2)} MB Hex/Octal  | Double-buffered /dev/fb1`,
        `Flash        | ${String(effectiveFlashMb).padEnd(2)} MB QIO         | Assets, Full Qt<T> & 6NF`,
        `I2C Touch    | GPIO7 / GPIO8    | GT911 / CST816 capacitive touch`,
        `Onboard LED  | GPIO${String(config.pins.led).padEnd(12)} | Epoch heartbeat`,
        ...(config.companionC6
          ? [
              `C6 Hosted    | SDIO GPIO14–19   | Optional Wi-Fi 6/BLE/Thread (RST54)`,
            ]
          : [`Wireless     | None onboard     | Enable ESP32-C6 companion for radio`]),
      ].join('\n')
    : meta.hasScreen
      ? [
          `${chip.label} ↔ ${meta.label} Wiring Table`,
          `--------------------------------------------------------`,
          `Display Pin  | ${chip.short.padEnd(13)} | Notes`,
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
          `Avoid: ${avoided.join(', ') || 'Check datasheet strapping pins'}.`,
        ].join('\n')
      : [
          `${chip.label} Headless Wiring (No SPI Screen Required)`,
          `--------------------------------------------------`,
          `Signal       | ${chip.short.padEnd(13)} | Notes`,
          `-------------+---------------+--------------------------`,
          `Serial REPL  | ${chip.usbPins.length > 0 ? `GPIO${chip.usbPins.join('/')}`.padEnd(13) : 'UART0 TX/RX  '} | ${config.serialBaud} baud`,
          `Onboard LED  | GPIO${String(config.pins.led).padEnd(9)} | Heartbeat / BAN3 pulse`,
        ].join('\n');

  const lispTest = `; ${chip.label} CQNL parity check (${meta.short})
(define (smul x s) (/ (* x s) 65536))
(define damp3 (smul (smul (smul 65536 32768) 32768) 32768))
(define target '${meta.hasScreen ? meta.driver : 'USB_CDC_HEADLESS'})
(define chip '${chip.id})
(define HWA (. asm (. Qt<T> (. lisp ()))))

(emit chip)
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
