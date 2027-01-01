/**
 * Pure-logic CQNL Native Library Engine (`src/cqnl_native.h` & `logic/cqnl_native.lisp`)
 *
 * Generates the zero-moc, header-only C++17 native hardware binding library
 * uniting safe ESP32-S3 GPIO validation, BAN3/Q16.16 math guards, Freenove kit
 * sensor/actuator/audio/IC drivers, and display bindings (ST7789, ILI9341,
 * SSD1306, LCD1602, 7-Segment, LED Bar) with Qt<T> WYSIWYG elements and Lisp/ASM
 * runtime primitives.
 */

import { getEsp32Chip, getEsp32Profile, type Esp32BoardConfig, type Esp32DisplayProfile } from './esp32s3';
import { ESP32S3_RESERVED_PINS } from './freenove_kit';
import { hex32 } from './cqnl';
import {
  buildExtendedCppDriversBlock,
  EXTENDED_ESP32_NATIVE_BINDINGS,
  type CqnlBusKind,
} from './esp32_ecosystem_catalog';
import { nextUniqueWidgetId } from './qt_fb1';
import {
  clampWidgetToCircle,
  clampWidgetToScreen,
  getCatalogItem,
  type QtAccentColor,
  type QtCanvasWidget,
  type QtElementClass,
} from './qt_wysiwyg';

export type CqnlHardwareKind = 'sensor' | 'display' | 'actuator' | 'audio' | 'ic' | 'board' | 'network';

export interface CqnlNativeBinding {
  partId: string;
  name: string;
  hwKind: CqnlHardwareKind;
  qtClass: QtElementClass;
  cppNamespace: string;
  cppStruct: string;
  cppMethod: string;
  lispSymbol: string;
  asmOpcode: string;
  hwInterface: string;
  defaultPins: number[];
  unit: string;
  minValue: number;
  maxValue: number;
  defaultValue: string;
  defaultLabel: string;
  defaultColor: QtAccentColor;
  lispStubBody: string;
  description: string;
  /** Optional physical bus metadata for conflict checking and driver codegen. */
  bus?: CqnlBusKind;
  /** Primary 7-bit I2C address when `bus === 'i2c'`. */
  i2cAddress?: number;
  /** Alternate jumper-selectable I2C addresses. */
  altI2cAddresses?: number[];
  /** Index inside `defaultPins` representing SPI chip-select (`CS`). */
  spiCsPinIndex?: number;
  /** PlatformIO `lib_deps` entries automatically added when active. */
  libDeps?: ReadonlyArray<string>;
  /** Extra PlatformIO `build_flags` emitted when active. */
  buildFlags?: ReadonlyArray<string>;
  /** Concise zero-moc header-only C++17 driver struct with BAN3 clamping. */
  cppDriverHeader?: string;
}

export const CQNL_NATIVE_BINDINGS: ReadonlyArray<CqnlNativeBinding> = [
  // Sensors (6)
  {
    partId: 'ultrasonic_hcsr04',
    name: 'Ultrasonic Ranging Module (HC-SR04)',
    hwKind: 'sensor',
    qtClass: 'QUltrasonicSensor',
    cppNamespace: 'cqnl::native::sensor',
    cppStruct: 'HcSr04Driver',
    cppMethod: 'read_cm',
    lispSymbol: 'cqnl:ultrasonic-cm',
    asmOpcode: 'HWA_US_PING',
    hwInterface: 'Digital TRIG / ECHO',
    defaultPins: [14, 21],
    unit: 'cm',
    minValue: 2,
    maxValue: 400,
    defaultValue: '42',
    defaultLabel: 'HC-SR04',
    defaultColor: 'sky',
    lispStubBody: '(/ 2436 58)',
    description: 'Measures distance (2–400 cm) via 10µs trigger pulse and echo division by 58.',
  },
  {
    partId: 'thermistor_ntc',
    name: 'Thermistor (NTC)',
    hwKind: 'sensor',
    qtClass: 'QThermistorSensor',
    cppNamespace: 'cqnl::native::sensor',
    cppStruct: 'NtcThermistorDriver',
    cppMethod: 'read_celsius',
    lispSymbol: 'cqnl:ntc-temp-c',
    asmOpcode: 'HWA_ADC_NTC',
    hwInterface: 'ADC1 Analog Input',
    defaultPins: [1],
    unit: '°C',
    minValue: -20,
    maxValue: 100,
    defaultValue: '22',
    defaultLabel: 'NTC Temp',
    defaultColor: 'rose',
    lispStubBody: '(+ 10 (/ 1536 128))',
    description: 'Converts ADC1 divider voltage across the 10KΩ NTC thermistor into degrees Celsius.',
  },
  {
    partId: 'photoresistor_ldr',
    name: 'Photoresistor (LDR)',
    hwKind: 'sensor',
    qtClass: 'QPhotoresistorSensor',
    cppNamespace: 'cqnl::native::sensor',
    cppStruct: 'LdrSensorDriver',
    cppMethod: 'read_lux',
    lispSymbol: 'cqnl:ldr-lux',
    asmOpcode: 'HWA_ADC_LDR',
    hwInterface: 'ADC1 Analog Input',
    defaultPins: [3],
    unit: 'lux',
    minValue: 0,
    maxValue: 4095,
    defaultValue: '640',
    defaultLabel: 'LDR Lux',
    defaultColor: 'amber',
    lispStubBody: '(- 1024 384)',
    description: 'Reads ambient light level from the LDR photoresistor divider on ADC1.',
  },
  {
    partId: 'joystick',
    name: 'Joystick (2-axis + SW)',
    hwKind: 'sensor',
    qtClass: 'QJoystickInput',
    cppNamespace: 'cqnl::native::input',
    cppStruct: 'Joystick2AxisDriver',
    cppMethod: 'read_axes',
    lispSymbol: 'cqnl:joy-read',
    asmOpcode: 'HWA_JOY_XY',
    hwInterface: '2× ADC1 + Digital SW',
    defaultPins: [1, 2, 42],
    unit: 'xy',
    minValue: 0,
    maxValue: 100,
    defaultValue: '50,50,0',
    defaultLabel: 'Joystick',
    defaultColor: 'violet',
    lispStubBody: '(/ 2048 41)',
    description: 'Dual-potentiometer X/Y axes plus active-low push button click switch.',
  },
  {
    partId: 'potentiometer',
    name: 'Potentiometer',
    hwKind: 'sensor',
    qtClass: 'QPotentiometerDial',
    cppNamespace: 'cqnl::native::input',
    cppStruct: 'PotentiometerDriver',
    cppMethod: 'read_adc',
    lispSymbol: 'cqnl:adc-read',
    asmOpcode: 'HWA_ADC_POT',
    hwInterface: 'ADC1 Analog Input',
    defaultPins: [2],
    unit: 'adc',
    minValue: 0,
    maxValue: 4095,
    defaultValue: '2048',
    defaultLabel: 'Pot 10K',
    defaultColor: 'amber',
    lispStubBody: '(/ 2048 16)',
    description: '12-bit rotary trim knob on ADC1 scaled for PWM dimming or setpoint tuning.',
  },
  {
    partId: 'push_button',
    name: 'Push Button',
    hwKind: 'sensor',
    qtClass: 'QHardwareButton',
    cppNamespace: 'cqnl::native::input',
    cppStruct: 'TactileButtonDriver',
    cppMethod: 'is_pressed',
    lispSymbol: 'cqnl:btn-read',
    asmOpcode: 'HWA_GPIO_IN',
    hwInterface: 'Digital INPUT_PULLUP',
    defaultPins: [14],
    unit: 'dig',
    minValue: 0,
    maxValue: 1,
    defaultValue: '0',
    defaultLabel: 'SW1',
    defaultColor: 'emerald',
    lispStubBody: '(* 1 1)',
    description: 'Debounced active-low momentary switch with internal ESP32-S3 pull-up.',
  },

  // Displays & Indicators (9 entries covering all kit LEDs + SPI/OLED screens)
  {
    partId: 'lcd1602_i2c',
    name: '16×2 LCD Module (I2C)',
    hwKind: 'display',
    qtClass: 'QLcd1602Display',
    cppNamespace: 'cqnl::native::display',
    cppStruct: 'Lcd1602I2cDriver',
    cppMethod: 'print_lines',
    lispSymbol: 'cqnl:lcd1602-print',
    asmOpcode: 'HWA_I2C_LCD',
    hwInterface: 'I2C (SDA/SCL @ 0x27)',
    defaultPins: [41, 42],
    unit: 'txt',
    minValue: 0,
    maxValue: 32,
    defaultValue: 'CQNL Ready|22C OK',
    defaultLabel: 'LCD1602',
    defaultColor: 'emerald',
    lispStubBody: '1602',
    description: '2-row × 16-column alphanumeric backlit LCD over 2-wire I2C bus (0x27).',
  },
  {
    partId: 'seg7_display',
    name: '7-Segment Display',
    hwKind: 'display',
    qtClass: 'QSevenSegDisplay',
    cppNamespace: 'cqnl::native::display',
    cppStruct: 'SevenSegDriver',
    cppMethod: 'write_digit',
    lispSymbol: 'cqnl:seg7-digit',
    asmOpcode: 'HWA_SEG7_OUT',
    hwInterface: 'Via 74HC595 Shift Reg',
    defaultPins: [14, 21, 47],
    unit: 'dig',
    minValue: 0,
    maxValue: 9,
    defaultValue: '7',
    defaultLabel: '7-Seg',
    defaultColor: 'rose',
    lispStubBody: '(+ 6 1)',
    description: 'Single-digit common-cathode 7-segment display latched via 74HC595.',
  },
  {
    partId: 'led_bar',
    name: 'LED Bar Graph (10-seg)',
    hwKind: 'display',
    qtClass: 'QLedBarGraph',
    cppNamespace: 'cqnl::native::display',
    cppStruct: 'LedBarGraphDriver',
    cppMethod: 'write_level',
    lispSymbol: 'cqnl:ledbar-set',
    asmOpcode: 'HWA_BAR_SET',
    hwInterface: '10× Digital GPIO / PWM',
    defaultPins: [1, 2, 3, 14, 21, 38, 41, 42, 47, 48],
    unit: 'seg',
    minValue: 0,
    maxValue: 10,
    defaultValue: '6',
    defaultLabel: 'LED Bar',
    defaultColor: 'emerald',
    lispStubBody: '(/ 30 5)',
    description: '10-element bar graph for proximity meters, VU levels, and LED chasers.',
  },
  {
    partId: 'rgb_led',
    name: 'RGB LED',
    hwKind: 'display',
    qtClass: 'QRgbLedIndicator',
    cppNamespace: 'cqnl::native::display',
    cppStruct: 'RgbLedPwmDriver',
    cppMethod: 'write_rgb',
    lispSymbol: 'cqnl:rgb-write',
    asmOpcode: 'HWA_RGB_PWM',
    hwInterface: '3× LEDC PWM',
    defaultPins: [38, 41, 42],
    unit: 'rgb',
    minValue: 0,
    maxValue: 255,
    defaultValue: '56,189,248',
    defaultLabel: 'RGB LED',
    defaultColor: 'sky',
    lispStubBody: '(+ 56 189)',
    description: 'Tri-color PWM LED mixing 8-bit R/G/B duties over three LEDC channels.',
  },
  {
    partId: 'red_led',
    name: 'Red LED',
    hwKind: 'display',
    qtClass: 'QStatusLed',
    cppNamespace: 'cqnl::native::display',
    cppStruct: 'StatusLedDriver',
    cppMethod: 'write_state',
    lispSymbol: 'cqnl:led-set',
    asmOpcode: 'HWA_GPIO_OUT',
    hwInterface: 'Digital GPIO / PWM',
    defaultPins: [2],
    unit: 'bool',
    minValue: 0,
    maxValue: 1,
    defaultValue: '1',
    defaultLabel: 'Red LED',
    defaultColor: 'rose',
    lispStubBody: '1',
    description: 'Alert / status red indicator LED with 220Ω series resistor.',
  },
  {
    partId: 'green_led',
    name: 'Green LED',
    hwKind: 'display',
    qtClass: 'QStatusLed',
    cppNamespace: 'cqnl::native::display',
    cppStruct: 'StatusLedDriver',
    cppMethod: 'write_state',
    lispSymbol: 'cqnl:led-green',
    asmOpcode: 'HWA_GPIO_OUT',
    hwInterface: 'Digital GPIO / PWM',
    defaultPins: [3],
    unit: 'bool',
    minValue: 0,
    maxValue: 1,
    defaultValue: '1',
    defaultLabel: 'Green LED',
    defaultColor: 'emerald',
    lispStubBody: '1',
    description: 'Nominal state green indicator LED with 220Ω series resistor.',
  },
  {
    partId: 'blue_led',
    name: 'Blue LED',
    hwKind: 'display',
    qtClass: 'QStatusLed',
    cppNamespace: 'cqnl::native::display',
    cppStruct: 'StatusLedDriver',
    cppMethod: 'write_state',
    lispSymbol: 'cqnl:led-blue',
    asmOpcode: 'HWA_GPIO_OUT',
    hwInterface: 'Digital GPIO / PWM',
    defaultPins: [41],
    unit: 'bool',
    minValue: 0,
    maxValue: 1,
    defaultValue: '1',
    defaultLabel: 'Blue LED',
    defaultColor: 'sky',
    lispStubBody: '1',
    description: 'Comms / nightlight blue indicator LED with 220Ω series resistor.',
  },
  {
    partId: 'st7789_240',
    name: 'ST7789 SPI TFT (240×240)',
    hwKind: 'display',
    qtClass: 'QSpiTftDisplay',
    cppNamespace: 'cqnl::native::display',
    cppStruct: 'SpiTftDmaDriver',
    cppMethod: 'blit_strip',
    lispSymbol: 'cqnl:tft-blit',
    asmOpcode: 'HWA_SPI_BLIT',
    hwInterface: 'SPI2_HOST DMA RGB565',
    defaultPins: [11, 12, 10, 9, 8],
    unit: 'px',
    minValue: 0,
    maxValue: 240,
    defaultValue: '240x240',
    defaultLabel: 'ST7789',
    defaultColor: 'sky',
    lispStubBody: '(* 240 16)',
    description: '16-row Strip DMA RGB565 SPI TFT display binding for /dev/fb1.',
  },
  {
    partId: 'ili9341_320',
    name: 'ILI9341 SPI TFT (320×240)',
    hwKind: 'display',
    qtClass: 'QSpiTftDisplay',
    cppNamespace: 'cqnl::native::display',
    cppStruct: 'SpiTftDmaDriver',
    cppMethod: 'blit_strip',
    lispSymbol: 'cqnl:ili-blit',
    asmOpcode: 'HWA_SPI_BLIT',
    hwInterface: 'SPI2_HOST DMA RGB565',
    defaultPins: [11, 12, 10, 9, 8],
    unit: 'px',
    minValue: 0,
    maxValue: 320,
    defaultValue: '320x240',
    defaultLabel: 'ILI9341',
    defaultColor: 'violet',
    lispStubBody: '(* 320 16)',
    description: 'Landscape 320×240 SPI TFT display binding with optional touch.',
  },
  {
    partId: 'ssd1306_128',
    name: 'SSD1306 OLED (128×64)',
    hwKind: 'display',
    qtClass: 'QOled128x64Display',
    cppNamespace: 'cqnl::native::display',
    cppStruct: 'Ssd1306OledDriver',
    cppMethod: 'flush_pages',
    lispSymbol: 'cqnl:oled-flush',
    asmOpcode: 'HWA_OLED_PAGE',
    hwInterface: 'SPI/I2C 1bpp Paged',
    defaultPins: [11, 12, 10, 9, 8],
    unit: 'px',
    minValue: 0,
    maxValue: 128,
    defaultValue: '128x64',
    defaultLabel: 'SSD1306',
    defaultColor: 'sky',
    lispStubBody: '1024',
    description: '1 KB monochrome 128×64 OLED paged framebuffer binding.',
  },
  {
    partId: 'gc9a01_240',
    name: 'GC9A01 Round IPS (240×240)',
    hwKind: 'display',
    qtClass: 'QSpiTftDisplay',
    cppNamespace: 'cqnl::native::display',
    cppStruct: 'SpiTftDmaDriver',
    cppMethod: 'blit_strip',
    lispSymbol: 'cqnl:gc9a-blit',
    asmOpcode: 'HWA_ROUND_BLIT',
    hwInterface: 'SPI2_HOST Round RGB565',
    defaultPins: [11, 12, 10, 9, 8],
    unit: 'px',
    minValue: 0,
    maxValue: 240,
    defaultValue: '240Ø',
    defaultLabel: 'GC9A01',
    defaultColor: 'sky',
    lispStubBody: '(* 240 16)',
    description: 'Circular 240×240 SPI IPS display with radial bezel safe-zone clipping.',
  },
  {
    partId: 'sh8601_466',
    name: 'SH8601 Round AMOLED (466×466)',
    hwKind: 'display',
    qtClass: 'QSpiTftDisplay',
    cppNamespace: 'cqnl::native::display',
    cppStruct: 'SpiTftDmaDriver',
    cppMethod: 'blit_strip',
    lispSymbol: 'cqnl:amoled-blit',
    asmOpcode: 'HWA_AMOLED_DMA',
    hwInterface: 'QSPI Round RGB565 DMA',
    defaultPins: [11, 12, 10, 9, 8],
    unit: 'px',
    minValue: 0,
    maxValue: 466,
    defaultValue: '466Ø',
    defaultLabel: 'SH8601',
    defaultColor: 'violet',
    lispStubBody: '(* 466 16)',
    description: 'High-DPI circular 466×466 AMOLED using 16-row Strip DMA (14.9 KB vs 434 KB).',
  },

  // Actuators, Audio & ICs (7 entries)
  {
    partId: 'servo_sg90',
    name: 'Servo (SG90)',
    hwKind: 'actuator',
    qtClass: 'QServoGauge',
    cppNamespace: 'cqnl::native::actuator',
    cppStruct: 'ServoSg90Driver',
    cppMethod: 'write_angle',
    lispSymbol: 'cqnl:servo-write',
    asmOpcode: 'HWA_SERVO_DEG',
    hwInterface: '50 Hz LEDC PWM',
    defaultPins: [21],
    unit: '°',
    minValue: 0,
    maxValue: 180,
    defaultValue: '90',
    defaultLabel: 'SG90',
    defaultColor: 'violet',
    lispStubBody: '(/ 180 2)',
    description: 'Positional 180° micro servo driven by 50 Hz LEDC pulse width (500–2400µs).',
  },
  {
    partId: 'dc_motor',
    name: 'DC Motor',
    hwKind: 'actuator',
    qtClass: 'QDcMotorDrive',
    cppNamespace: 'cqnl::native::actuator',
    cppStruct: 'L293dMotorDriver',
    cppMethod: 'write_speed',
    lispSymbol: 'cqnl:motor-pwm',
    asmOpcode: 'HWA_MOTOR_PWM',
    hwInterface: 'Via L293D H-Bridge',
    defaultPins: [14, 41, 42],
    unit: 'pwm',
    minValue: -255,
    maxValue: 255,
    defaultValue: '120',
    defaultLabel: 'DC Motor',
    defaultColor: 'amber',
    lispStubBody: '(* 6 20)',
    description: 'Bidirectional brushed DC motor controlled through L293D EN/IN1/IN2.',
  },
  {
    partId: 'motor_driver_l293d',
    name: 'Motor Driver Chip (L293D)',
    hwKind: 'ic',
    qtClass: 'QDcMotorDrive',
    cppNamespace: 'cqnl::native::ic',
    cppStruct: 'L293dMotorDriver',
    cppMethod: 'write_bridge',
    lispSymbol: 'cqnl:l293d-drive',
    asmOpcode: 'HWA_HBRIDGE',
    hwInterface: 'Dual H-Bridge (EN + IN1/IN2)',
    defaultPins: [14, 41, 42],
    unit: 'pwm',
    minValue: -255,
    maxValue: 255,
    defaultValue: '180',
    defaultLabel: 'L293D',
    defaultColor: 'amber',
    lispStubBody: '(* 9 20)',
    description: 'DIP-16 dual H-bridge driver shielding ESP32-S3 pins from motor current.',
  },
  {
    partId: 'active_buzzer',
    name: 'Active Buzzer',
    hwKind: 'audio',
    qtClass: 'QBuzzerOutput',
    cppNamespace: 'cqnl::native::audio',
    cppStruct: 'BuzzerAudioDriver',
    cppMethod: 'set_gate',
    lispSymbol: 'cqnl:buzzer-beep',
    asmOpcode: 'HWA_BEEP_GATE',
    hwInterface: 'Digital GPIO (via NPN)',
    defaultPins: [21],
    unit: 'Hz',
    minValue: 0,
    maxValue: 4000,
    defaultValue: '2400',
    defaultLabel: 'Active Buz',
    defaultColor: 'amber',
    lispStubBody: '2400',
    description: 'Fixed-tone oscillator buzzer gated HIGH through an NPN driver.',
  },
  {
    partId: 'passive_buzzer',
    name: 'Passive Buzzer',
    hwKind: 'audio',
    qtClass: 'QBuzzerOutput',
    cppNamespace: 'cqnl::native::audio',
    cppStruct: 'BuzzerAudioDriver',
    cppMethod: 'write_tone_hz',
    lispSymbol: 'cqnl:tone-hz',
    asmOpcode: 'HWA_TONE_PWM',
    hwInterface: 'Variable-freq LEDC PWM',
    defaultPins: [47],
    unit: 'Hz',
    minValue: 0,
    maxValue: 8000,
    defaultValue: '440',
    defaultLabel: 'Buzzer',
    defaultColor: 'amber',
    lispStubBody: '(* 220 2)',
    description: 'Variable-frequency piezo tone emitter driven directly via LEDC PWM.',
  },
  {
    partId: 'speaker',
    name: 'Speaker',
    hwKind: 'audio',
    qtClass: 'QBuzzerOutput',
    cppNamespace: 'cqnl::native::audio',
    cppStruct: 'BuzzerAudioDriver',
    cppMethod: 'write_tone_hz',
    lispSymbol: 'cqnl:spk-note',
    asmOpcode: 'HWA_SPK_PWM',
    hwInterface: 'PWM / DAC Audio Amp',
    defaultPins: [48],
    unit: 'Hz',
    minValue: 0,
    maxValue: 8000,
    defaultValue: '523',
    defaultLabel: 'Speaker',
    defaultColor: 'violet',
    lispStubBody: '523',
    description: '8Ω dynamic speaker driven via NPN transistor stage for melodies & alarms.',
  },
  {
    partId: 'shift_74hc595',
    name: 'Serial-to-Parallel Chip (74HC595)',
    hwKind: 'ic',
    qtClass: 'QShiftReg74hc595',
    cppNamespace: 'cqnl::native::ic',
    cppStruct: 'Shift74hc595Driver',
    cppMethod: 'shift_byte',
    lispSymbol: 'cqnl:shift-out',
    asmOpcode: 'HWA_SHIFT_8B',
    hwInterface: '3-wire Shift (DS/STCP/SHCP)',
    defaultPins: [14, 21, 47],
    unit: 'hex',
    minValue: 0,
    maxValue: 255,
    defaultValue: '0x3F',
    defaultLabel: '74HC595',
    defaultColor: 'violet',
    lispStubBody: '63',
    description: '8-bit latched shift register driving LEDs or 7-segment displays over 3 GPIOs.',
  },
  {
    partId: 'camera_ov2640',
    name: 'OV2640 Camera',
    hwKind: 'board',
    qtClass: 'QCameraModule',
    cppNamespace: 'cqnl::native::board',
    cppStruct: 'Ov2640CameraDriver',
    cppMethod: 'capture_frame',
    lispSymbol: 'cqnl:cam-snap',
    asmOpcode: 'HWA_CAM_CAP',
    hwInterface: 'DVP Ribbon (CAM FPC)',
    defaultPins: [4, 5, 6, 7, 8, 9, 10, 11],
    unit: 'mode',
    minValue: 0,
    maxValue: 3,
    defaultValue: 'QVGA',
    defaultLabel: 'OV2640',
    defaultColor: 'slate',
    lispStubBody: '320',
    description: '2MP DVP ribbon camera module for snapshots and MJPEG streaming.',
  },
  {
    partId: 'microsd_1gb',
    name: '1 GB Memory Card',
    hwKind: 'board',
    qtClass: 'QCameraModule',
    cppNamespace: 'cqnl::native::board',
    cppStruct: 'SdmmcStoreDriver',
    cppMethod: 'flush_6nf',
    lispSymbol: 'cqnl:sd-flush',
    asmOpcode: 'HWA_SD_SYNC',
    hwInterface: 'SDMMC 1-bit (GPIO 38–40)',
    defaultPins: [38, 39, 40],
    unit: 'KB',
    minValue: 0,
    maxValue: 1048576,
    defaultValue: 'SDMMC',
    defaultLabel: 'microSD',
    defaultColor: 'emerald',
    lispStubBody: '1024',
    description: 'FAT32 microSD storage slot for 6NF temporal logs and camera frames.',
  },

  // Networking Qt<T> Objects (6 — onboard radios / protocol stacks)
  {
    partId: 'wifi_client',
    name: 'Wi-Fi Client (STA/AP)',
    hwKind: 'network',
    qtClass: 'QWiFiClient',
    cppNamespace: 'cqnl::native::net',
    cppStruct: 'WifiClientDriver',
    cppMethod: 'connect_ap',
    lispSymbol: 'cqnl:wifi-connect',
    asmOpcode: 'HWA_WIFI_LINK',
    hwInterface: 'Internal 2.4GHz Wi-Fi Radio',
    defaultPins: [],
    unit: 'dBm',
    minValue: -95,
    maxValue: -20,
    defaultValue: 'STA · -52dBm',
    defaultLabel: 'Wi-Fi',
    defaultColor: 'sky',
    lispStubBody: '(- 0 52)',
    description: 'Connects ESP32 Wi-Fi radio (STA/SoftAP) and reports live RSSI strength.',
  },
  {
    partId: 'http_client',
    name: 'HTTP REST Client',
    hwKind: 'network',
    qtClass: 'QHttpRequest',
    cppNamespace: 'cqnl::native::net',
    cppStruct: 'HttpRequestDriver',
    cppMethod: 'send_get',
    lispSymbol: 'cqnl:http-get',
    asmOpcode: 'HWA_HTTP_REQ',
    hwInterface: 'TCP/IP HTTP/1.1',
    defaultPins: [],
    unit: 'code',
    minValue: 100,
    maxValue: 599,
    defaultValue: '200 OK',
    defaultLabel: 'HTTP GET',
    defaultColor: 'emerald',
    lispStubBody: '200',
    description: 'Dispatches deterministic HTTP GET/POST actions with status code readout.',
  },
  {
    partId: 'ws_client',
    name: 'WebSocket Stream',
    hwKind: 'network',
    qtClass: 'QWebSocket',
    cppNamespace: 'cqnl::native::net',
    cppStruct: 'WebSocketDriver',
    cppMethod: 'send_frame',
    lispSymbol: 'cqnl:ws-send',
    asmOpcode: 'HWA_WS_FRAME',
    hwInterface: 'Full-duplex WS / WSS',
    defaultPins: [],
    unit: 'ms',
    minValue: 0,
    maxValue: 999,
    defaultValue: 'OPEN · 14ms',
    defaultLabel: 'WebSocket',
    defaultColor: 'violet',
    lispStubBody: '14',
    description: 'Streams live Qt<T> state & 6NF deltas over a persistent WebSocket.',
  },
  {
    partId: 'mqtt_client',
    name: 'MQTT Pub/Sub Client',
    hwKind: 'network',
    qtClass: 'QMqttClient',
    cppNamespace: 'cqnl::native::net',
    cppStruct: 'MqttClientDriver',
    cppMethod: 'publish_topic',
    lispSymbol: 'cqnl:mqtt-pub',
    asmOpcode: 'HWA_MQTT_PUB',
    hwInterface: 'MQTT v3.1.1 TCP:1883',
    defaultPins: [],
    unit: 'msg',
    minValue: 0,
    maxValue: 65535,
    defaultValue: 'cqnl/t · 42',
    defaultLabel: 'MQTT Pub',
    defaultColor: 'amber',
    lispStubBody: '42',
    description: 'Publishes and subscribes telemetry payloads over typed MQTT topics.',
  },
  {
    partId: 'ble_gatt',
    name: 'BLE 5 GATT Service',
    hwKind: 'network',
    qtClass: 'QBleGatt',
    cppNamespace: 'cqnl::native::net',
    cppStruct: 'BleGattDriver',
    cppMethod: 'notify_char',
    lispSymbol: 'cqnl:ble-notify',
    asmOpcode: 'HWA_BLE_ADV',
    hwInterface: 'Internal BLE 5.0/5.3 Radio',
    defaultPins: [],
    unit: 'peer',
    minValue: 0,
    maxValue: 8,
    defaultValue: 'ADV · 1 peer',
    defaultLabel: 'BLE GATT',
    defaultColor: 'sky',
    lispStubBody: '1',
    description: 'Advertises BLE GATT characteristics and pushes low-power notifications.',
  },
  {
    partId: 'mesh_peer',
    name: 'ESP-NOW / Thread Mesh',
    hwKind: 'network',
    qtClass: 'QMeshPeer',
    cppNamespace: 'cqnl::native::net',
    cppStruct: 'MeshPeerDriver',
    cppMethod: 'broadcast_peer',
    lispSymbol: 'cqnl:mesh-tx',
    asmOpcode: 'HWA_MESH_TX',
    hwInterface: 'ESP-NOW / 802.15.4 Thread',
    defaultPins: [],
    unit: 'hop',
    minValue: 0,
    maxValue: 32,
    defaultValue: '3 peers · OK',
    defaultLabel: 'Mesh Peer',
    defaultColor: 'emerald',
    lispStubBody: '3',
    description: 'Brokerless peer-to-peer frame broadcast via ESP-NOW or 802.15.4 Thread.',
  },
  ...EXTENDED_ESP32_NATIVE_BINDINGS,
];

export function getNativeBindingForPart(partId: string): CqnlNativeBinding | undefined {
  return CQNL_NATIVE_BINDINGS.find((b) => b.partId === partId);
}

export function getNativeBindingForQtClass(qtClass: QtElementClass): CqnlNativeBinding | undefined {
  return CQNL_NATIVE_BINDINGS.find((b) => b.qtClass === qtClass);
}

export function isHardwareQtClass(qtClass: QtElementClass): boolean {
  const cat = getCatalogItem(qtClass).category;
  return cat === 'hardware' || cat === 'network';
}

export function checkNetworkRadioCompat(
  qtClass: QtElementClass,
  config: Esp32BoardConfig
): { ok: boolean; warning: string | null } {
  const chip = getEsp32Chip(config.chip);
  const wifiClasses: ReadonlyArray<QtElementClass> = ['QWiFiClient', 'QHttpRequest', 'QWebSocket', 'QMqttClient'];
  if (wifiClasses.includes(qtClass) && !chip.hasWifi) {
    return {
      ok: false,
      warning: `${chip.short} has no onboard Wi-Fi radio (use BLE/Thread or pair with ESP32-C6).`,
    };
  }
  if (qtClass === 'QBleGatt' && !chip.hasBle) {
    return {
      ok: false,
      warning: `${chip.short} has no onboard BLE radio.`,
    };
  }
  if (qtClass === 'QMeshPeer' && !chip.hasThread) {
    return {
      ok: false,
      warning: chip.hasWifi
        ? `${chip.short} has no 802.15.4 Thread/Zigbee radio (supports ESP-NOW over Wi-Fi only; switch to C6/H2 for Thread).`
        : `${chip.short} lacks Wi-Fi/ESP-NOW and 802.15.4 Thread radios.`,
    };
  }
  return { ok: true, warning: null };
}

export interface PinSafetyAudit {
  validPins: number[];
  reservedConflicts: number[];
  outOfRange: number[];
  isSafe: boolean;
}

export function validateWidgetPins(pins: ReadonlyArray<number>): PinSafetyAudit {
  const validPins: number[] = [];
  const reservedConflicts: number[] = [];
  const outOfRange: number[] = [];
  for (const p of pins) {
    if (!Number.isInteger(p) || p < 0 || p > 48) {
      outOfRange.push(p);
    } else if (ESP32S3_RESERVED_PINS.has(p)) {
      reservedConflicts.push(p);
    } else {
      validPins.push(p);
    }
  }
  return {
    validPins,
    reservedConflicts,
    outOfRange,
    isSafe: reservedConflicts.length === 0 && outOfRange.length === 0,
  };
}

export function parsePinList(raw: string): number[] {
  return raw
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => Number.parseInt(s, 10))
    .filter((n) => Number.isFinite(n));
}

export function createHardwareQtWidget(
  partIdOrClass: string,
  existingWidgets: ReadonlyArray<QtCanvasWidget>,
  profile: Esp32DisplayProfile
): QtCanvasWidget {
  const meta = getEsp32Profile(profile);
  const screenW = meta.hasScreen ? meta.width : 240;
  const screenH = meta.hasScreen ? meta.height : 240;

  const binding =
    getNativeBindingForPart(partIdOrClass) ??
    CQNL_NATIVE_BINDINGS.find((b) => b.qtClass === partIdOrClass);

  if (!binding) {
    const fallbackItem = getCatalogItem('QUltrasonicSensor');
    const id = nextUniqueWidgetId(existingWidgets, fallbackItem.qtClass);
    return clampWidgetToScreen(
      {
        id,
        qtClass: fallbackItem.qtClass,
        label: fallbackItem.defaultLabel,
        x: 10,
        y: 10,
        w: Math.min(screenW - 8, fallbackItem.defaultW),
        h: Math.min(screenH - 8, fallbackItem.defaultH),
        action: fallbackItem.defaultAction,
        value: fallbackItem.defaultValue,
        color: fallbackItem.defaultColor,
        partId: 'ultrasonic_hcsr04',
        hwInterface: 'Digital TRIG / ECHO',
        pins: [14, 21],
        unit: 'cm',
      },
      screenW,
      screenH
    );
  }

  const cat = getCatalogItem(binding.qtClass);
  const id = nextUniqueWidgetId(existingWidgets, binding.qtClass);
  const scale = profile === 'ssd1306_128' ? 0.62 : 1;
  const idx = existingWidgets.length;

  const rawWidget: QtCanvasWidget = {
    id,
    qtClass: binding.qtClass,
    label: binding.defaultLabel,
    x: meta.shape === 'round' ? Math.round((screenW - Math.min(screenW - 24, Math.max(44, Math.round(cat.defaultW * scale)))) / 2) : 8 + (idx % 4) * 14,
    y: meta.shape === 'round' ? Math.round(screenH * 0.28 + (idx % 3) * 28) : 8 + (idx % 5) * 14,
    w: Math.min(screenW - 8, Math.max(44, Math.round(cat.defaultW * scale))),
    h: Math.min(screenH - 8, Math.max(24, Math.round(cat.defaultH * scale))),
    action: `(${binding.lispSymbol} ${binding.defaultPins.slice(0, 2).join(' ') || '0'})`,
    value: binding.defaultValue,
    color: binding.defaultColor,
    partId: binding.partId,
    hwInterface: binding.hwInterface,
    pins: [...binding.defaultPins],
    unit: binding.unit,
  };
  return meta.shape === 'round'
    ? clampWidgetToCircle(rawWidget, screenW)
    : clampWidgetToScreen(rawWidget, screenW, screenH);
}

function escapeCppStr(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

function crc32Simple(text: string): number {
  const bytes = new TextEncoder().encode(text);
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

export interface CqnlNativeManifest {
  libraryVersion: string;
  sealHex: string;
  totalDriverCount: number;
  activeBindingCount: number;
  reservedPinConflicts: number;
  safePinsUsed: number[];
}

export function computeCqnlNativeManifest(
  appName: string,
  widgets: ReadonlyArray<QtCanvasWidget>,
  config: Esp32BoardConfig
): CqnlNativeManifest {
  const hwWidgets = widgets.filter((w) => isHardwareQtClass(w.qtClass) || Boolean(w.partId));
  let conflicts = 0;
  const usedPinSet = new Set<number>();
  for (const w of hwWidgets) {
    const binding = (w.partId && getNativeBindingForPart(w.partId)) || getNativeBindingForQtClass(w.qtClass);
    const pins = w.pins && w.pins.length > 0 ? w.pins : binding?.defaultPins ?? [];
    const audit = validateWidgetPins(pins);
    conflicts += audit.reservedConflicts.length + audit.outOfRange.length;
    for (const p of audit.validPins) usedPinSet.add(p);
  }
  const sig = `${appName}|${config.profile}|${hwWidgets.map((w) => `${w.id}:${w.qtClass}:${w.partId ?? ''}:${(w.pins ?? []).join('.')}`).join(',')}`;
  return {
    libraryVersion: '1.0.0',
    sealHex: hex32(crc32Simple(sig)),
    totalDriverCount: CQNL_NATIVE_BINDINGS.length,
    activeBindingCount: hwWidgets.length,
    reservedPinConflicts: conflicts,
    safePinsUsed: Array.from(usedPinSet).sort((a, b) => a - b),
  };
}

/**
 * Generates header-only zero-moc C++17 CQNL Native Hardware Library (`src/cqnl_native.h`).
 * Compiles identically on ESP32-S3 Arduino/ESP-IDF and POSIX host simulation.
 */
export function generateCqnlNativeHeader(
  appName: string,
  widgets: ReadonlyArray<QtCanvasWidget>,
  config: Esp32BoardConfig
): string {
  const meta = getEsp32Profile(config.profile);
  const manifest = computeCqnlNativeManifest(appName, widgets, config);
  const hwWidgets = widgets.filter((w) => isHardwareQtClass(w.qtClass) || Boolean(w.partId));

  const bindingRows = hwWidgets.map((w) => {
    const b =
      (w.partId && getNativeBindingForPart(w.partId)) ||
      getNativeBindingForQtClass(w.qtClass) ||
      CQNL_NATIVE_BINDINGS[0];
    const pins = w.pins && w.pins.length > 0 ? w.pins : b.defaultPins;
    const p0 = pins[0] ?? 255;
    const p1 = pins[1] ?? 255;
    const p2 = pins[2] ?? 255;
    return `  { "${escapeCppStr(w.id)}", "${w.qtClass}", "${b.partId}", "${b.lispSymbol}", "${b.asmOpcode}", ${p0}, ${p1}, ${p2}, "${escapeCppStr(w.unit ?? b.unit)}", "${escapeCppStr(w.value)}" },`;
  });

  return `// ============================================================================
// cqnl_native.h — CQNL 1.0 Native Hardware & Qt<T> Binding Library (Header-Only)
// App: ${escapeCppStr(appName)} | Target: ${meta.label} (${meta.driver})
// Active Bindings: ${manifest.activeBindingCount} | Drivers: ${manifest.totalDriverCount} | Safe Seal: ${manifest.sealHex}
//
// Zero Q_OBJECT / zero moc / zero heap allocation / ESP32-S3 safe GPIO checks.
// Dispatches Qt<T> hardware bindings through hwa callbacks on both ESP32-S3
// (#ifdef ARDUINO) and host POSIX/WASM simulation (#else).
// ============================================================================
#pragma once
#include <cstdint>
#include <cstddef>

namespace cqnl::native {

static constexpr const char* kLibraryVersion = "${manifest.libraryVersion}";
static constexpr uint32_t kManifestSeal = ${manifest.sealHex}u;
static constexpr int32_t kBan3Rail = 0x7000;
static constexpr size_t kTotalDrivers = ${manifest.totalDriverCount};
static constexpr size_t kActiveBindings = ${manifest.activeBindingCount};

// Compile-time ESP32-S3 reserved GPIO guard (USB 19/20, Flash 26-32, PSRAM 33-37)
constexpr bool is_safe_gpio(uint8_t pin) noexcept {
  if (pin == 255) return true; // unused sentinel
  if (pin > 48) return false;
  if (pin == 19 || pin == 20) return false;
  if (pin >= 26 && pin <= 37) return false;
  return true;
}

constexpr int32_t ban3_clamp(int32_t v, int32_t lo, int32_t hi) noexcept {
  return (v < lo) ? lo : ((v > hi) ? hi : v);
}

// Q16.16 fixed-point helper for deterministic sensor scaling
constexpr int32_t q16_from_int(int32_t x) noexcept { return x << 16; }
constexpr int32_t q16_to_int(int32_t q) noexcept { return q >> 16; }

struct CqnlBindingEntry {
  const char* widget_id;
  const char* qt_class;
  const char* part_id;
  const char* lisp_symbol;
  const char* asm_opcode;
  uint8_t pin0;
  uint8_t pin1;
  uint8_t pin2;
  const char* unit;
  const char* initial_value;
};

// Active WYSIWYG Qt<T> hardware bindings placed on /dev/fb1
static const CqnlBindingEntry CQNL_ACTIVE_BINDINGS[] = {
${bindingRows.length > 0 ? bindingRows.join('\n') : '  // (no hardware Qt<T> widgets bound yet — add from Sensors & Parts)'}
};

// Native sensor/display/actuator/audio/IC drivers
struct HcSr04Driver {
  uint8_t trig;
  uint8_t echo;
  int32_t read_cm() const noexcept {
#if defined(ARDUINO)
    digitalWrite(trig, LOW); delayMicroseconds(2);
    digitalWrite(trig, HIGH); delayMicroseconds(10);
    digitalWrite(trig, LOW);
    const unsigned long us = pulseIn(echo, HIGH, 24000UL);
    return ban3_clamp(static_cast<int32_t>(us / 58UL), 2, 400);
#else
    return 42;
#endif
  }
};

struct NtcThermistorDriver {
  uint8_t adc_pin;
  int32_t read_celsius() const noexcept {
#if defined(ARDUINO)
    const int raw = analogRead(adc_pin);
    return ban3_clamp(10 + (raw / 128), -20, 100);
#else
    return 22;
#endif
  }
};

struct LdrSensorDriver {
  uint8_t adc_pin;
  int32_t read_lux() const noexcept {
#if defined(ARDUINO)
    return ban3_clamp(analogRead(adc_pin), 0, 4095);
#else
    return 640;
#endif
  }
};

struct Joystick2AxisDriver {
  uint8_t pin_x, pin_y, pin_sw;
  int32_t read_x_pct() const noexcept {
#if defined(ARDUINO)
    return ban3_clamp((analogRead(pin_x) * 100) / 4095, 0, 100);
#else
    return 50;
#endif
  }
};

struct Lcd1602I2cDriver {
  uint8_t sda, scl, addr = 0x27;
  void print_lines(const char* row0, const char* row1) const noexcept {
    (void)row0; (void)row1;
#if defined(ARDUINO)
    // Hook LiquidCrystal_I2C(addr, 16, 2) over Wire.begin(sda, scl)
#endif
  }
};

struct SevenSegDriver {
  uint8_t ds, stcp, shcp;
  static constexpr uint8_t kGlyphs[10] = {
    0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F
  };
  uint8_t write_digit(uint8_t d) const noexcept {
    const uint8_t mask = kGlyphs[d % 10];
#if defined(ARDUINO)
    digitalWrite(stcp, LOW);
    shiftOut(ds, shcp, MSBFIRST, mask);
    digitalWrite(stcp, HIGH);
#endif
    return mask;
  }
};

struct ServoSg90Driver {
  uint8_t sig_pin;
  int32_t write_angle(int32_t deg) const noexcept {
    const int32_t clamped = ban3_clamp(deg, 0, 180);
#if defined(ARDUINO)
    // Map 0..180 deg to 500..2400us pulse @ 50Hz LEDC
#endif
    return clamped;
  }
};

struct L293dMotorDriver {
  uint8_t en_pwm, in1, in2;
  int32_t write_speed(int32_t speed) const noexcept {
    const int32_t clamped = ban3_clamp(speed, -255, 255);
#if defined(ARDUINO)
    digitalWrite(in1, clamped >= 0 ? HIGH : LOW);
    digitalWrite(in2, clamped < 0 ? HIGH : LOW);
    analogWrite(en_pwm, clamped >= 0 ? clamped : -clamped);
#endif
    return clamped;
  }
};

struct BuzzerAudioDriver {
  uint8_t pin;
  int32_t write_tone_hz(int32_t hz) const noexcept {
    const int32_t clamped = ban3_clamp(hz, 0, 8000);
#if defined(ARDUINO)
    if (clamped > 0) tone(pin, clamped); else noTone(pin);
#endif
    return clamped;
  }
};

struct SpiTftDmaDriver {
  uint8_t mosi, sclk, cs, dc, rst;
  uint16_t width, height;
  void blit_strip(const uint16_t* rgb565, size_t px_count) const noexcept {
    (void)rgb565; (void)px_count;
  }
};

struct Ssd1306OledDriver {
  uint8_t pin_a, pin_b;
  void flush_pages(const uint8_t* fb_1kb) const noexcept {
    (void)fb_1kb;
  }
};

struct Shift74hc595Driver {
  uint8_t ds, stcp, shcp;
  void shift_byte(uint8_t mask) const noexcept {
#if defined(ARDUINO)
    digitalWrite(stcp, LOW);
    shiftOut(ds, shcp, MSBFIRST, mask);
    digitalWrite(stcp, HIGH);
#else
    (void)mask;
#endif
  }
};

// Networking Qt<T> zero-moc driver stubs (internal Wi-Fi / BLE / 802.15.4 radios)
struct WifiClientDriver {
  int32_t connect_ap(const char* ssid) const noexcept { (void)ssid; return -52; }
};
struct HttpRequestDriver {
  int32_t send_get(const char* url) const noexcept { (void)url; return 200; }
};
struct WebSocketDriver {
  int32_t send_frame(const char* payload) const noexcept { (void)payload; return 14; }
};
struct MqttClientDriver {
  int32_t publish_topic(const char* topic, int32_t val) const noexcept { (void)topic; return val; }
};
struct BleGattDriver {
  int32_t notify_char(int32_t val) const noexcept { return val; }
};
struct MeshPeerDriver {
  int32_t broadcast_peer(int32_t hops) const noexcept { return ban3_clamp(hops, 0, 32); }
};

// Extended ESP32 Ecosystem Drivers (env, air, motion, optical, power, displays, touch)
${buildExtendedCppDriversBlock()}

// Runtime init & hwa poll hook invoked from src/main.cpp
inline bool cqnl_native_init() noexcept {
  for (size_t i = 0; i < kActiveBindings; ++i) {
    const auto& b = CQNL_ACTIVE_BINDINGS[i];
    if (!is_safe_gpio(b.pin0) || !is_safe_gpio(b.pin1) || !is_safe_gpio(b.pin2)) {
      return false;
    }
  }
  return true;
}

template <typename HwaDispatchFn>
inline void cqnl_native_poll_bindings(HwaDispatchFn&& hwa_emit) noexcept {
  for (size_t i = 0; i < kActiveBindings; ++i) {
    const auto& b = CQNL_ACTIVE_BINDINGS[i];
    hwa_emit(b.widget_id, b.lisp_symbol, b.asm_opcode, b.initial_value);
  }
}

} // namespace cqnl::native

using cqnl::native::cqnl_native_init;
using cqnl::native::cqnl_native_poll_bindings;
`;
}

/**
 * Deduplicates PlatformIO `lib_deps` and `build_flags` for all active hardware
 * widgets plus the selected target display profile.
 */
export function computePlatformioDepsAndFlags(
  widgets: ReadonlyArray<QtCanvasWidget>,
  config: Esp32BoardConfig
): { libDeps: string[]; buildFlags: string[] } {
  const libDepSet = new Set<string>();
  const flagSet = new Set<string>();

  const profileBinding = getNativeBindingForPart(config.profile);
  if (profileBinding) {
    for (const d of profileBinding.libDeps ?? []) libDepSet.add(d);
    for (const f of profileBinding.buildFlags ?? []) flagSet.add(f);
  }

  for (const w of widgets) {
    const b =
      (w.partId && getNativeBindingForPart(w.partId)) ||
      (isHardwareQtClass(w.qtClass) ? getNativeBindingForQtClass(w.qtClass) : undefined);
    if (!b) continue;
    for (const d of b.libDeps ?? []) libDepSet.add(d);
    for (const f of b.buildFlags ?? []) flagSet.add(f);
  }

  return {
    libDeps: Array.from(libDepSet),
    buildFlags: Array.from(flagSet),
  };
}

/**
 * Generates runnable Lisp FFI wrappers (`logic/cqnl_native.lisp`) that compile
 * cleanly through `compileLispToAsm` + `assemble` + `runVM` on the CQNL VM.
 */
export function generateCqnlNativeLispBindings(
  appName: string,
  widgets: ReadonlyArray<QtCanvasWidget>
): string {
  const hwWidgets = widgets.filter((w) => isHardwareQtClass(w.qtClass) || Boolean(w.partId));
  const usedPartIds = new Set(
    hwWidgets
      .map((w) => w.partId ?? getNativeBindingForQtClass(w.qtClass)?.partId)
      .filter((id): id is string => Boolean(id))
  );

  const selectedBindings =
    usedPartIds.size > 0
      ? CQNL_NATIVE_BINDINGS.filter((b) => usedPartIds.has(b.partId))
      : CQNL_NATIVE_BINDINGS.slice(0, 6);

  const defs = selectedBindings.map((b) => {
    const sym = b.lispSymbol.replace(/[^a-zA-Z0-9_]/g, '_');
    return `; ${b.name} (${b.hwInterface} · ${b.asmOpcode})\n(define ${sym} ${b.lispStubBody})`;
  });

  const activeRows = hwWidgets.map((w) => {
    const id = w.id.replace(/[^a-zA-Z0-9_]/g, '_');
    const pinStr = (w.pins ?? []).join('_') || 'none';
    return `  '(${id} ${w.qtClass} gpio_${pinStr})`;
  });

  return `; CQNL 1.0 Native Hardware Library Bindings — ${appName}
; Generated runnable S-expr wrappers for ${selectedBindings.length} native driver(s)
${defs.join('\n\n')}

(define cqnl_active_hw (list
${activeRows.length > 0 ? activeRows.join('\n') : "  '(empty none gpio_none)"}
))

(emit ${hwWidgets.length})
(emit ${selectedBindings.length})`;
}

/**
 * Generates concise ASM dispatch table comments mapping active hardware widgets
 * to their native CQNL opcodes.
 */
export function generateCqnlNativeAsmStubs(widgets: ReadonlyArray<QtCanvasWidget>): string {
  const hwWidgets = widgets.filter((w) => isHardwareQtClass(w.qtClass) || Boolean(w.partId));
  if (hwWidgets.length === 0) {
    return '; CQNL Native Dispatch Table (0 active hardware bindings)\nHALT';
  }
  const lines = hwWidgets.map((w, i) => {
    const b =
      (w.partId && getNativeBindingForPart(w.partId)) ||
      getNativeBindingForQtClass(w.qtClass) ||
      CQNL_NATIVE_BINDINGS[0];
    const pStr = (w.pins ?? b.defaultPins).slice(0, 3).join(',');
    return `  LOADI R1, ${i} ; #${w.id} -> ${b.asmOpcode} (${b.partId}) GPIO[${pStr}]`;
  });
  return `; CQNL Native Dispatch Table (${hwWidgets.length} active hardware bindings)\n${lines.join('\n')}\nHALT`;
}
