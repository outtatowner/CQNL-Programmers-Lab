/**
 * Pure-logic Virtual Sensor Handler Engine
 *
 * Generates connection "virtual" Qt<T> handlers that mimic realistic UI element
 * interactions with every hardware sensor, display, actuator, audio emitter, IC,
 * and board peripheral in CQNL_NATIVE_BINDINGS (read, move, press, display, tone,
 * shift, capture, sync).
 *
 * Every generated handler compiles cleanly down to register-machine ASM via
 * `compileAndTestHandler`, links to compatible UI Qt<T> widgets when present,
 * writes 6NF datum atoms, and exports a zero-moc C++17 dispatch table.
 */

import {
  CQNL_NATIVE_BINDINGS,
  getNativeBindingForPart,
  getNativeBindingForQtClass,
  type CqnlHardwareKind,
} from './cqnl_native';
import {
  compileAndTestHandler,
  type CompiledHandlerResult,
  type HandlerEventType,
  type LispLogicBlock,
  type QtLispHandler,
} from './lisp_handlers';
import { EXTENDED_VIRTUAL_SENSOR_PROFILES } from './esp32_ecosystem_catalog';
import type { QtCanvasWidget, QtElementClass } from './qt_wysiwyg';

export type VirtualInteractionVerb =
  | 'read'
  | 'move'
  | 'press'
  | 'display'
  | 'tone'
  | 'shift'
  | 'capture'
  | 'sync'
  | 'connect'
  | 'send'
  | 'poll';

export interface VirtualSensorSample {
  /** Exact value stored on the hardware Qt<T> widget (may be numeric, tuple, hex, or text). */
  rawValue: string;
  /** Safe integer representation used inside Lisp/ASM VM arithmetic & BAN3 clamps. */
  vmInt: number;
  /** Short human-readable label for the virtual interaction trace. */
  label: string;
}

export interface VirtualSensorProfile {
  partId: string;
  hwKind: CqnlHardwareKind;
  qtClass: QtElementClass;
  verbs: ReadonlyArray<VirtualInteractionVerb>;
  defaultVerb: VirtualInteractionVerb;
  eventByVerb: Partial<Record<VirtualInteractionVerb, HandlerEventType>>;
  samplesByVerb: Partial<Record<VirtualInteractionVerb, ReadonlyArray<VirtualSensorSample>>>;
  clampMin: number;
  clampMax: number;
  dbEntityType: string;
  dbAttr: string;
  uiTargetClasses: ReadonlyArray<QtElementClass>;
  actionSummary: string;
}

export const VIRTUAL_VERB_LABELS: Record<VirtualInteractionVerb, string> = {
  read: 'Read',
  move: 'Move',
  press: 'Press',
  display: 'Display',
  tone: 'Tone',
  shift: 'Shift',
  capture: 'Capture',
  sync: 'Sync',
  connect: 'Connect',
  send: 'Send',
  poll: 'Poll',
};

export const VIRTUAL_VERB_TARGET_STATE: Record<VirtualInteractionVerb, string> = {
  read: 'SENSED',
  move: 'MOVED',
  press: 'PRESSED',
  display: 'DISPLAYED',
  tone: 'TONING',
  shift: 'SHIFTED',
  capture: 'CAPTURED',
  sync: 'SYNCED',
  connect: 'LINKED',
  send: 'SENT',
  poll: 'POLLED',
};

const DEFAULT_EVENT_FOR_VERB: Record<VirtualInteractionVerb, HandlerEventType> = {
  read: 'onTick',
  move: 'onChange',
  press: 'onClick',
  display: 'onTick',
  tone: 'onClick',
  shift: 'onChange',
  capture: 'onClick',
  sync: 'onDbCommit',
  connect: 'onToggle',
  send: 'onClick',
  poll: 'onTick',
};

export const VIRTUAL_SENSOR_PROFILES: ReadonlyArray<VirtualSensorProfile> = [
  // Sensors (6)
  {
    partId: 'ultrasonic_hcsr04',
    hwKind: 'sensor',
    qtClass: 'QUltrasonicSensor',
    verbs: ['read'],
    defaultVerb: 'read',
    eventByVerb: { read: 'onTick' },
    samplesByVerb: {
      read: [
        { rawValue: '18', vmInt: 18, label: 'near 18cm' },
        { rawValue: '42', vmInt: 42, label: 'mid 42cm' },
        { rawValue: '125', vmInt: 125, label: 'far 125cm' },
        { rawValue: '280', vmInt: 280, label: 'clear 280cm' },
      ],
    },
    clampMin: 2,
    clampMax: 400,
    dbEntityType: 'sensor',
    dbAttr: 'distance_cm',
    uiTargetClasses: ['QLCDNumber', 'QProgressBar', 'QLineEdit', 'QLabel'],
    actionSummary: 'Triggers virtual echo ping and mirrors distance (cm) to linked UI readouts.',
  },
  {
    partId: 'thermistor_ntc',
    hwKind: 'sensor',
    qtClass: 'QThermistorSensor',
    verbs: ['read'],
    defaultVerb: 'read',
    eventByVerb: { read: 'onTick' },
    samplesByVerb: {
      read: [
        { rawValue: '19', vmInt: 19, label: 'cool 19°C' },
        { rawValue: '22', vmInt: 22, label: 'room 22°C' },
        { rawValue: '28', vmInt: 28, label: 'warm 28°C' },
        { rawValue: '37', vmInt: 37, label: 'hot 37°C' },
      ],
    },
    clampMin: -20,
    clampMax: 100,
    dbEntityType: 'sensor',
    dbAttr: 'temp_c',
    uiTargetClasses: ['QLCDNumber', 'QProgressBar', 'QLineEdit', 'QLabel'],
    actionSummary: 'Samples ADC1 thermistor curve and updates linked thermal display widgets.',
  },
  {
    partId: 'photoresistor_ldr',
    hwKind: 'sensor',
    qtClass: 'QPhotoresistorSensor',
    verbs: ['read'],
    defaultVerb: 'read',
    eventByVerb: { read: 'onTick' },
    samplesByVerb: {
      read: [
        { rawValue: '120', vmInt: 120, label: 'dim 120lux' },
        { rawValue: '640', vmInt: 640, label: 'indoor 640lux' },
        { rawValue: '1850', vmInt: 1850, label: 'bright 1850lux' },
        { rawValue: '3400', vmInt: 3400, label: 'sun 3400lux' },
      ],
    },
    clampMin: 0,
    clampMax: 4095,
    dbEntityType: 'sensor',
    dbAttr: 'light_lux',
    uiTargetClasses: ['QProgressBar', 'QLCDNumber', 'QLineEdit', 'QLabel'],
    actionSummary: 'Reads ambient LDR lux and drives linked brightness bars or gauges.',
  },
  {
    partId: 'joystick',
    hwKind: 'sensor',
    qtClass: 'QJoystickInput',
    verbs: ['move', 'press'],
    defaultVerb: 'move',
    eventByVerb: { move: 'onChange', press: 'onClick' },
    samplesByVerb: {
      move: [
        { rawValue: '15,50,0', vmInt: 15, label: 'left (15,50)' },
        { rawValue: '85,50,0', vmInt: 85, label: 'right (85,50)' },
        { rawValue: '50,15,0', vmInt: 50, label: 'up (50,15)' },
        { rawValue: '50,85,0', vmInt: 50, label: 'down (50,85)' },
        { rawValue: '50,50,0', vmInt: 50, label: 'center (50,50)' },
      ],
      press: [
        { rawValue: '50,50,1', vmInt: 1, label: 'SW pressed' },
        { rawValue: '50,50,0', vmInt: 0, label: 'SW released' },
      ],
    },
    clampMin: 0,
    clampMax: 100,
    dbEntityType: 'input',
    dbAttr: 'joystick_xy',
    uiTargetClasses: ['QDial', 'QSlider', 'QLCDNumber', 'QLineEdit'],
    actionSummary: 'Simulates dual-axis stick deflection (move) and active-low center switch (press).',
  },
  {
    partId: 'potentiometer',
    hwKind: 'sensor',
    qtClass: 'QPotentiometerDial',
    verbs: ['move', 'read'],
    defaultVerb: 'move',
    eventByVerb: { move: 'onChange', read: 'onTick' },
    samplesByVerb: {
      move: [
        { rawValue: '512', vmInt: 512, label: '12% (512)' },
        { rawValue: '1536', vmInt: 1536, label: '37% (1536)' },
        { rawValue: '2048', vmInt: 2048, label: '50% (2048)' },
        { rawValue: '3584', vmInt: 3584, label: '88% (3584)' },
      ],
      read: [
        { rawValue: '1024', vmInt: 1024, label: 'poll 1024' },
        { rawValue: '2048', vmInt: 2048, label: 'poll 2048' },
        { rawValue: '3072', vmInt: 3072, label: 'poll 3072' },
      ],
    },
    clampMin: 0,
    clampMax: 4095,
    dbEntityType: 'input',
    dbAttr: 'pot_adc',
    uiTargetClasses: ['QSlider', 'QDial', 'QProgressBar', 'QLCDNumber'],
    actionSummary: 'Mimics rotary knob turns (move) and ADC1 polling (read) tied to sliders/dials.',
  },
  {
    partId: 'push_button',
    hwKind: 'sensor',
    qtClass: 'QHardwareButton',
    verbs: ['press'],
    defaultVerb: 'press',
    eventByVerb: { press: 'onClick' },
    samplesByVerb: {
      press: [
        { rawValue: '1', vmInt: 1, label: 'HIGH (pressed)' },
        { rawValue: '0', vmInt: 0, label: 'LOW (released)' },
      ],
    },
    clampMin: 0,
    clampMax: 1,
    dbEntityType: 'input',
    dbAttr: 'button_sw1',
    uiTargetClasses: ['QPushButton', 'QCheckBox', 'QLCDNumber', 'QLabel'],
    actionSummary: 'Debounces momentary tactile presses mirroring Qt<T> button clicks.',
  },

  // Displays & Indicators (10)
  {
    partId: 'lcd1602_i2c',
    hwKind: 'display',
    qtClass: 'QLcd1602Display',
    verbs: ['display'],
    defaultVerb: 'display',
    eventByVerb: { display: 'onTick' },
    samplesByVerb: {
      display: [
        { rawValue: 'CQNL Ready|22C OK', vmInt: 22, label: 'ready banner' },
        { rawValue: 'TEMP:28C|FAN:ON', vmInt: 28, label: 'warm alert' },
        { rawValue: 'DIST:42cm|SAFE', vmInt: 42, label: 'range status' },
        { rawValue: '6NF SYNC|OK 0ms', vmInt: 1, label: 'sync confirm' },
      ],
    },
    clampMin: 0,
    clampMax: 999,
    dbEntityType: 'display',
    dbAttr: 'lcd_text',
    uiTargetClasses: ['QLineEdit', 'QLabel', 'QLCDNumber'],
    actionSummary: 'Pushes formatted 2×16 status frames to the I2C LCD character buffer.',
  },
  {
    partId: 'seg7_display',
    hwKind: 'display',
    qtClass: 'QSevenSegDisplay',
    verbs: ['display'],
    defaultVerb: 'display',
    eventByVerb: { display: 'onTick' },
    samplesByVerb: {
      display: [
        { rawValue: '0', vmInt: 0, label: 'digit 0' },
        { rawValue: '3', vmInt: 3, label: 'digit 3' },
        { rawValue: '7', vmInt: 7, label: 'digit 7' },
        { rawValue: '9', vmInt: 9, label: 'digit 9' },
      ],
    },
    clampMin: 0,
    clampMax: 9,
    dbEntityType: 'display',
    dbAttr: 'seg7_digit',
    uiTargetClasses: ['QLCDNumber', 'QSpinBox', 'QLabel'],
    actionSummary: 'Latches numeric digits (0–9) into the common-cathode 7-segment tube.',
  },
  {
    partId: 'led_bar',
    hwKind: 'display',
    qtClass: 'QLedBarGraph',
    verbs: ['display'],
    defaultVerb: 'display',
    eventByVerb: { display: 'onTick' },
    samplesByVerb: {
      display: [
        { rawValue: '2', vmInt: 2, label: 'level 2/10' },
        { rawValue: '5', vmInt: 5, label: 'level 5/10' },
        { rawValue: '8', vmInt: 8, label: 'level 8/10' },
        { rawValue: '10', vmInt: 10, label: 'level 10/10' },
      ],
    },
    clampMin: 0,
    clampMax: 10,
    dbEntityType: 'display',
    dbAttr: 'led_bar_lvl',
    uiTargetClasses: ['QProgressBar', 'QSlider', 'QLCDNumber'],
    actionSummary: 'Maps normalized levels (0–10) onto the 10-segment LED bar meter.',
  },
  {
    partId: 'rgb_led',
    hwKind: 'display',
    qtClass: 'QRgbLedIndicator',
    verbs: ['display'],
    defaultVerb: 'display',
    eventByVerb: { display: 'onTick' },
    samplesByVerb: {
      display: [
        { rawValue: '56,189,248', vmInt: 56, label: 'sky cyan' },
        { rawValue: '52,211,153', vmInt: 52, label: 'emerald ok' },
        { rawValue: '251,191,36', vmInt: 251, label: 'amber warn' },
        { rawValue: '244,63,94', vmInt: 244, label: 'rose alert' },
      ],
    },
    clampMin: 0,
    clampMax: 255,
    dbEntityType: 'display',
    dbAttr: 'rgb_pwm',
    uiTargetClasses: ['QSlider', 'QLCDNumber', 'QLabel'],
    actionSummary: 'Drives tri-channel LEDC PWM color states matching app status.',
  },
  {
    partId: 'red_led',
    hwKind: 'display',
    qtClass: 'QStatusLed',
    verbs: ['display'],
    defaultVerb: 'display',
    eventByVerb: { display: 'onToggle' },
    samplesByVerb: {
      display: [
        { rawValue: '1', vmInt: 1, label: 'ON (alert)' },
        { rawValue: '0', vmInt: 0, label: 'OFF (idle)' },
      ],
    },
    clampMin: 0,
    clampMax: 1,
    dbEntityType: 'display',
    dbAttr: 'red_led',
    uiTargetClasses: ['QCheckBox', 'QRadioButton', 'QPushButton'],
    actionSummary: 'Toggles the red alert indicator LED via digital GPIO output.',
  },
  {
    partId: 'green_led',
    hwKind: 'display',
    qtClass: 'QStatusLed',
    verbs: ['display'],
    defaultVerb: 'display',
    eventByVerb: { display: 'onToggle' },
    samplesByVerb: {
      display: [
        { rawValue: '1', vmInt: 1, label: 'ON (ok)' },
        { rawValue: '0', vmInt: 0, label: 'OFF (standby)' },
      ],
    },
    clampMin: 0,
    clampMax: 1,
    dbEntityType: 'display',
    dbAttr: 'green_led',
    uiTargetClasses: ['QCheckBox', 'QRadioButton', 'QPushButton'],
    actionSummary: 'Toggles the green nominal status LED via digital GPIO output.',
  },
  {
    partId: 'blue_led',
    hwKind: 'display',
    qtClass: 'QStatusLed',
    verbs: ['display'],
    defaultVerb: 'display',
    eventByVerb: { display: 'onToggle' },
    samplesByVerb: {
      display: [
        { rawValue: '1', vmInt: 1, label: 'ON (tx)' },
        { rawValue: '0', vmInt: 0, label: 'OFF (quiet)' },
      ],
    },
    clampMin: 0,
    clampMax: 1,
    dbEntityType: 'display',
    dbAttr: 'blue_led',
    uiTargetClasses: ['QCheckBox', 'QRadioButton', 'QPushButton'],
    actionSummary: 'Toggles the blue comms indicator LED via digital GPIO output.',
  },
  {
    partId: 'st7789_240',
    hwKind: 'display',
    qtClass: 'QSpiTftDisplay',
    verbs: ['display'],
    defaultVerb: 'display',
    eventByVerb: { display: 'onTick' },
    samplesByVerb: {
      display: [
        { rawValue: '240x240', vmInt: 240, label: 'blit 240×240' },
        { rawValue: 'DMA:16row', vmInt: 16, label: 'strip DMA 16r' },
        { rawValue: 'FB1:OK', vmInt: 1, label: 'fb1 present' },
      ],
    },
    clampMin: 0,
    clampMax: 240,
    dbEntityType: 'display',
    dbAttr: 'tft_blit',
    uiTargetClasses: ['QLCDNumber', 'QLabel', 'QLineEdit'],
    actionSummary: 'Flushes 16-row RGB565 DMA strips to the ST7789 SPI TFT display.',
  },
  {
    partId: 'ili9341_320',
    hwKind: 'display',
    qtClass: 'QSpiTftDisplay',
    verbs: ['display'],
    defaultVerb: 'display',
    eventByVerb: { display: 'onTick' },
    samplesByVerb: {
      display: [
        { rawValue: '320x240', vmInt: 320, label: 'blit 320×240' },
        { rawValue: 'DMA:16row', vmInt: 16, label: 'strip DMA 16r' },
        { rawValue: 'FB1:OK', vmInt: 1, label: 'fb1 present' },
      ],
    },
    clampMin: 0,
    clampMax: 320,
    dbEntityType: 'display',
    dbAttr: 'ili_blit',
    uiTargetClasses: ['QLCDNumber', 'QLabel', 'QLineEdit'],
    actionSummary: 'Flushes landscape RGB565 DMA strips to the ILI9341 SPI TFT display.',
  },
  {
    partId: 'ssd1306_128',
    hwKind: 'display',
    qtClass: 'QOled128x64Display',
    verbs: ['display'],
    defaultVerb: 'display',
    eventByVerb: { display: 'onTick' },
    samplesByVerb: {
      display: [
        { rawValue: '128x64', vmInt: 128, label: 'page flush 128×64' },
        { rawValue: 'PG:8x16B', vmInt: 8, label: '8 OLED pages' },
        { rawValue: '1KB:OK', vmInt: 1024, label: '1 KB buffer sync' },
      ],
    },
    clampMin: 0,
    clampMax: 1024,
    dbEntityType: 'display',
    dbAttr: 'oled_flush',
    uiTargetClasses: ['QLabel', 'QLineEdit', 'QLCDNumber'],
    actionSummary: 'Flushes 1 KB monochrome paged frames to the SSD1306 OLED.',
  },
  {
    partId: 'gc9a01_240',
    hwKind: 'display',
    qtClass: 'QSpiTftDisplay',
    verbs: ['display'],
    defaultVerb: 'display',
    eventByVerb: { display: 'onTick' },
    samplesByVerb: {
      display: [
        { rawValue: '240Ø', vmInt: 240, label: 'blit 240×240 round' },
        { rawValue: 'DMA:16row', vmInt: 16, label: 'strip DMA 7.7KB' },
        { rawValue: 'FB1:OK', vmInt: 1, label: 'round bezel OK' },
      ],
    },
    clampMin: 0,
    clampMax: 240,
    dbEntityType: 'display',
    dbAttr: 'gc9a_blit',
    uiTargetClasses: ['QLCDNumber', 'QLabel', 'QLineEdit'],
    actionSummary: 'Flushes circular 240×240 RGB565 strips to the GC9A01 IPS dial.',
  },
  {
    partId: 'sh8601_466',
    hwKind: 'display',
    qtClass: 'QSpiTftDisplay',
    verbs: ['display'],
    defaultVerb: 'display',
    eventByVerb: { display: 'onTick' },
    samplesByVerb: {
      display: [
        { rawValue: '466Ø', vmInt: 466, label: 'blit 466×466 AMOLED' },
        { rawValue: 'DMA:16row', vmInt: 16, label: 'strip DMA 14.9KB' },
        { rawValue: 'FB1:OK', vmInt: 1, label: 'round AMOLED OK' },
      ],
    },
    clampMin: 0,
    clampMax: 466,
    dbEntityType: 'display',
    dbAttr: 'amoled_blit',
    uiTargetClasses: ['QLCDNumber', 'QLabel', 'QLineEdit'],
    actionSummary: 'Flushes 16-row Strip DMA RGB565 frames to the 466×466 SH8601 round AMOLED.',
  },

  // Actuators (2)
  {
    partId: 'servo_sg90',
    hwKind: 'actuator',
    qtClass: 'QServoGauge',
    verbs: ['move'],
    defaultVerb: 'move',
    eventByVerb: { move: 'onChange' },
    samplesByVerb: {
      move: [
        { rawValue: '0', vmInt: 0, label: '0° home' },
        { rawValue: '45', vmInt: 45, label: '45° tilt' },
        { rawValue: '90', vmInt: 90, label: '90° center' },
        { rawValue: '135', vmInt: 135, label: '135° sweep' },
        { rawValue: '180', vmInt: 180, label: '180° max' },
      ],
    },
    clampMin: 0,
    clampMax: 180,
    dbEntityType: 'actuator',
    dbAttr: 'servo_deg',
    uiTargetClasses: ['QDial', 'QSlider', 'QLCDNumber', 'QProgressBar'],
    actionSummary: 'Sweeps the SG90 horn angle (0–180°) via 50 Hz LEDC PWM.',
  },
  {
    partId: 'dc_motor',
    hwKind: 'actuator',
    qtClass: 'QDcMotorDrive',
    verbs: ['move'],
    defaultVerb: 'move',
    eventByVerb: { move: 'onChange' },
    samplesByVerb: {
      move: [
        { rawValue: '0', vmInt: 0, label: 'stop (0)' },
        { rawValue: '120', vmInt: 120, label: 'fwd 120' },
        { rawValue: '240', vmInt: 240, label: 'fwd max 240' },
        { rawValue: '-140', vmInt: -140, label: 'rev -140' },
      ],
    },
    clampMin: -255,
    clampMax: 255,
    dbEntityType: 'actuator',
    dbAttr: 'motor_pwm',
    uiTargetClasses: ['QSlider', 'QDial', 'QLCDNumber', 'QProgressBar'],
    actionSummary: 'Commands bidirectional DC motor speed (-255…255 PWM).',
  },

  // ICs (2)
  {
    partId: 'motor_driver_l293d',
    hwKind: 'ic',
    qtClass: 'QDcMotorDrive',
    verbs: ['move'],
    defaultVerb: 'move',
    eventByVerb: { move: 'onChange' },
    samplesByVerb: {
      move: [
        { rawValue: '0', vmInt: 0, label: 'coast (0)' },
        { rawValue: '160', vmInt: 160, label: 'bridge +160' },
        { rawValue: '255', vmInt: 255, label: 'bridge +255' },
        { rawValue: '-180', vmInt: -180, label: 'bridge -180' },
      ],
    },
    clampMin: -255,
    clampMax: 255,
    dbEntityType: 'ic',
    dbAttr: 'l293d_pwm',
    uiTargetClasses: ['QSlider', 'QDial', 'QLCDNumber'],
    actionSummary: 'Steers dual H-bridge EN/IN1/IN2 polarity and PWM duty.',
  },
  {
    partId: 'shift_74hc595',
    hwKind: 'ic',
    qtClass: 'QShiftReg74hc595',
    verbs: ['shift'],
    defaultVerb: 'shift',
    eventByVerb: { shift: 'onChange' },
    samplesByVerb: {
      shift: [
        { rawValue: '0x01', vmInt: 1, label: 'bit0 0x01' },
        { rawValue: '0x0F', vmInt: 15, label: 'low 0x0F' },
        { rawValue: '0x3F', vmInt: 63, label: 'mask 0x3F' },
        { rawValue: '0xAA', vmInt: 170, label: 'alt 0xAA' },
        { rawValue: '0xFF', vmInt: 255, label: 'all 0xFF' },
      ],
    },
    clampMin: 0,
    clampMax: 255,
    dbEntityType: 'ic',
    dbAttr: 'shift_byte',
    uiTargetClasses: ['QLCDNumber', 'QLineEdit', 'QProgressBar'],
    actionSummary: 'Shifts 8-bit serial patterns over DS/STCP/SHCP into parallel outputs.',
  },

  // Audio (3)
  {
    partId: 'active_buzzer',
    hwKind: 'audio',
    qtClass: 'QBuzzerOutput',
    verbs: ['tone'],
    defaultVerb: 'tone',
    eventByVerb: { tone: 'onClick' },
    samplesByVerb: {
      tone: [
        { rawValue: '2400', vmInt: 2400, label: 'beep 2400Hz' },
        { rawValue: '0', vmInt: 0, label: 'mute 0Hz' },
      ],
    },
    clampMin: 0,
    clampMax: 4000,
    dbEntityType: 'audio',
    dbAttr: 'buzzer_gate',
    uiTargetClasses: ['QPushButton', 'QCheckBox', 'QLCDNumber'],
    actionSummary: 'Gates the fixed-tone active piezo buzzer HIGH or LOW.',
  },
  {
    partId: 'passive_buzzer',
    hwKind: 'audio',
    qtClass: 'QBuzzerOutput',
    verbs: ['tone'],
    defaultVerb: 'tone',
    eventByVerb: { tone: 'onClick' },
    samplesByVerb: {
      tone: [
        { rawValue: '262', vmInt: 262, label: 'C4 262Hz' },
        { rawValue: '440', vmInt: 440, label: 'A4 440Hz' },
        { rawValue: '659', vmInt: 659, label: 'E5 659Hz' },
        { rawValue: '880', vmInt: 880, label: 'A5 880Hz' },
      ],
    },
    clampMin: 0,
    clampMax: 8000,
    dbEntityType: 'audio',
    dbAttr: 'tone_hz',
    uiTargetClasses: ['QSlider', 'QLCDNumber', 'QPushButton'],
    actionSummary: 'Plays variable-frequency piezo tones via LEDC PWM.',
  },
  {
    partId: 'speaker',
    hwKind: 'audio',
    qtClass: 'QBuzzerOutput',
    verbs: ['tone'],
    defaultVerb: 'tone',
    eventByVerb: { tone: 'onClick' },
    samplesByVerb: {
      tone: [
        { rawValue: '523', vmInt: 523, label: 'C5 523Hz' },
        { rawValue: '659', vmInt: 659, label: 'E5 659Hz' },
        { rawValue: '784', vmInt: 784, label: 'G5 784Hz' },
        { rawValue: '1046', vmInt: 1046, label: 'C6 1046Hz' },
      ],
    },
    clampMin: 0,
    clampMax: 8000,
    dbEntityType: 'audio',
    dbAttr: 'spk_hz',
    uiTargetClasses: ['QSlider', 'QLCDNumber', 'QPushButton'],
    actionSummary: 'Outputs harmonic alarm/melody notes through the 8Ω speaker stage.',
  },

  // Board Peripherals (2)
  {
    partId: 'camera_ov2640',
    hwKind: 'board',
    qtClass: 'QCameraModule',
    verbs: ['capture'],
    defaultVerb: 'capture',
    eventByVerb: { capture: 'onClick' },
    samplesByVerb: {
      capture: [
        { rawValue: 'QQVGA', vmInt: 160, label: 'snap QQVGA' },
        { rawValue: 'QVGA', vmInt: 320, label: 'snap QVGA' },
        { rawValue: 'VGA', vmInt: 640, label: 'snap VGA' },
        { rawValue: 'SVGA', vmInt: 800, label: 'snap SVGA' },
      ],
    },
    clampMin: 0,
    clampMax: 1600,
    dbEntityType: 'media',
    dbAttr: 'cam_frame',
    uiTargetClasses: ['QLineEdit', 'QLCDNumber', 'QLabel'],
    actionSummary: 'Triggers a virtual DVP frame capture across camera resolution presets.',
  },
  {
    partId: 'microsd_1gb',
    hwKind: 'board',
    qtClass: 'QCameraModule',
    verbs: ['sync', 'read'],
    defaultVerb: 'sync',
    eventByVerb: { sync: 'onDbCommit', read: 'onTick' },
    samplesByVerb: {
      sync: [
        { rawValue: 'SYNC:16KB', vmInt: 16, label: 'flush 16KB' },
        { rawValue: 'SYNC:32KB', vmInt: 32, label: 'flush 32KB' },
        { rawValue: 'SYNC:64KB', vmInt: 64, label: 'flush 64KB' },
      ],
      read: [
        { rawValue: '64KB', vmInt: 64, label: 'read 64KB' },
        { rawValue: '128KB', vmInt: 128, label: 'read 128KB' },
        { rawValue: '256KB', vmInt: 256, label: 'read 256KB' },
      ],
    },
    clampMin: 0,
    clampMax: 1048576,
    dbEntityType: 'storage',
    dbAttr: 'sd_kb',
    uiTargetClasses: ['QProgressBar', 'QLCDNumber', 'QLineEdit'],
    actionSummary: 'Flushes 6NF temporal atoms to FAT32 microSD (sync) and verifies sector reads.',
  },

  // Networking Qt<T> Objects (6)
  {
    partId: 'wifi_client',
    hwKind: 'network',
    qtClass: 'QWiFiClient',
    verbs: ['connect', 'poll'],
    defaultVerb: 'connect',
    eventByVerb: { connect: 'onToggle', poll: 'onTick' },
    samplesByVerb: {
      connect: [
        { rawValue: 'STA · -52dBm', vmInt: -52, label: 'STA strong (-52dBm)' },
        { rawValue: 'AP · 2 clients', vmInt: 2, label: 'SoftAP (2 peers)' },
        { rawValue: 'OFFLINE', vmInt: 0, label: 'disconnected' },
      ],
      poll: [
        { rawValue: 'RSSI · -48dBm', vmInt: -48, label: 'RSSI -48dBm' },
        { rawValue: 'RSSI · -67dBm', vmInt: -67, label: 'RSSI -67dBm' },
      ],
    },
    clampMin: -95,
    clampMax: 16,
    dbEntityType: 'network',
    dbAttr: 'wifi_link',
    uiTargetClasses: ['QStatusBar', 'QLabel', 'QProgressBar'],
    actionSummary: 'Toggles Wi-Fi STA/AP radio association and samples live RSSI dBm.',
  },
  {
    partId: 'http_client',
    hwKind: 'network',
    qtClass: 'QHttpRequest',
    verbs: ['send', 'poll'],
    defaultVerb: 'send',
    eventByVerb: { send: 'onClick', poll: 'onTick' },
    samplesByVerb: {
      send: [
        { rawValue: '200 OK', vmInt: 200, label: 'GET /api 200 OK' },
        { rawValue: '201 Created', vmInt: 201, label: 'POST /6nf 201' },
        { rawValue: '204 No Content', vmInt: 204, label: 'PUT /sync 204' },
      ],
      poll: [
        { rawValue: '200 · 18ms', vmInt: 200, label: 'poll 200 (18ms)' },
        { rawValue: '304 Not Mod', vmInt: 304, label: 'poll 304 cached' },
      ],
    },
    clampMin: 100,
    clampMax: 599,
    dbEntityType: 'network',
    dbAttr: 'http_status',
    uiTargetClasses: ['QLCDNumber', 'QLineEdit', 'QLabel'],
    actionSummary: 'Issues deterministic HTTP GET/POST calls and logs response codes to 6NF.',
  },
  {
    partId: 'ws_client',
    hwKind: 'network',
    qtClass: 'QWebSocket',
    verbs: ['connect', 'send'],
    defaultVerb: 'send',
    eventByVerb: { connect: 'onToggle', send: 'onClick' },
    samplesByVerb: {
      connect: [
        { rawValue: 'OPEN · 14ms', vmInt: 14, label: 'WS open (14ms)' },
        { rawValue: 'CLOSED', vmInt: 0, label: 'WS closed' },
      ],
      send: [
        { rawValue: 'TX · 128B', vmInt: 128, label: 'push 128B frame' },
        { rawValue: 'PING · 9ms', vmInt: 9, label: 'ping/pong 9ms' },
        { rawValue: 'RX · delta', vmInt: 64, label: 'recv 64B delta' },
      ],
    },
    clampMin: 0,
    clampMax: 4096,
    dbEntityType: 'network',
    dbAttr: 'ws_frame',
    uiTargetClasses: ['QLineEdit', 'QLabel', 'QLCDNumber'],
    actionSummary: 'Maintains full-duplex WebSocket frame exchange with latency readouts.',
  },
  {
    partId: 'mqtt_client',
    hwKind: 'network',
    qtClass: 'QMqttClient',
    verbs: ['send', 'poll'],
    defaultVerb: 'send',
    eventByVerb: { send: 'onClick', poll: 'onTick' },
    samplesByVerb: {
      send: [
        { rawValue: 'cqnl/t · 24', vmInt: 24, label: 'PUB cqnl/t=24' },
        { rawValue: 'cqnl/t · 42', vmInt: 42, label: 'PUB cqnl/t=42' },
        { rawValue: 'cqnl/fb · OK', vmInt: 1, label: 'PUB cqnl/fb=OK' },
      ],
      poll: [
        { rawValue: 'SUB · 3 msg', vmInt: 3, label: 'SUB queue 3' },
        { rawValue: 'SUB · 7 msg', vmInt: 7, label: 'SUB queue 7' },
      ],
    },
    clampMin: 0,
    clampMax: 65535,
    dbEntityType: 'network',
    dbAttr: 'mqtt_msg',
    uiTargetClasses: ['QLineEdit', 'QLCDNumber', 'QLabel'],
    actionSummary: 'Publishes and subscribes CQNL telemetry payloads on MQTT topics.',
  },
  {
    partId: 'ble_gatt',
    hwKind: 'network',
    qtClass: 'QBleGatt',
    verbs: ['connect', 'send'],
    defaultVerb: 'send',
    eventByVerb: { connect: 'onToggle', send: 'onClick' },
    samplesByVerb: {
      connect: [
        { rawValue: 'ADV · 1 peer', vmInt: 1, label: 'BLE advertising' },
        { rawValue: 'CONN · 2 peer', vmInt: 2, label: '2 GATT peers' },
        { rawValue: 'SLEEP', vmInt: 0, label: 'radio sleep' },
      ],
      send: [
        { rawValue: 'NTF · 0x2A', vmInt: 42, label: 'notify 0x2A (42)' },
        { rawValue: 'NTF · 0x64', vmInt: 100, label: 'notify 0x64 (100)' },
      ],
    },
    clampMin: 0,
    clampMax: 255,
    dbEntityType: 'network',
    dbAttr: 'ble_gatt',
    uiTargetClasses: ['QLCDNumber', 'QLabel', 'QLineEdit'],
    actionSummary: 'Advertises BLE 5 GATT service and emits characteristic notifications.',
  },
  {
    partId: 'mesh_peer',
    hwKind: 'network',
    qtClass: 'QMeshPeer',
    verbs: ['send', 'poll'],
    defaultVerb: 'send',
    eventByVerb: { send: 'onClick', poll: 'onTick' },
    samplesByVerb: {
      send: [
        { rawValue: '3 peers · OK', vmInt: 3, label: 'broadcast 3 peers' },
        { rawValue: '5 peers · OK', vmInt: 5, label: 'flood 5 peers' },
        { rawValue: 'ACK · 1 hop', vmInt: 1, label: 'unicast ACK 1h' },
      ],
      poll: [
        { rawValue: 'LINK · 3 hop', vmInt: 3, label: 'route 3 hops' },
        { rawValue: 'LINK · 1 hop', vmInt: 1, label: 'direct 1 hop' },
      ],
    },
    clampMin: 0,
    clampMax: 32,
    dbEntityType: 'network',
    dbAttr: 'mesh_tx',
    uiTargetClasses: ['QLCDNumber', 'QLabel', 'QLineEdit'],
    actionSummary: 'Broadcasts brokerless ESP-NOW / 802.15.4 Thread peer-to-peer frames.',
  },
  ...EXTENDED_VIRTUAL_SENSOR_PROFILES,
];

function sanitizeId(raw: string): string {
  return raw.trim().replace(/[^A-Za-z0-9_]/g, '_').replace(/^_+|_+$/g, '') || 'hw';
}

export function getVirtualProfileForPart(partId: string): VirtualSensorProfile | undefined {
  return VIRTUAL_SENSOR_PROFILES.find((p) => p.partId === partId);
}

export function getVirtualProfileForWidget(widget: QtCanvasWidget): VirtualSensorProfile | undefined {
  if (widget.partId) {
    const byPart = getVirtualProfileForPart(widget.partId);
    if (byPart) return byPart;
  }
  const native = getNativeBindingForQtClass(widget.qtClass);
  if (native) {
    const byNativePart = getVirtualProfileForPart(native.partId);
    if (byNativePart) return byNativePart;
  }
  return VIRTUAL_SENSOR_PROFILES.find((p) => p.qtClass === widget.qtClass);
}

export function isVirtualSensorHandler(handler: QtLispHandler): boolean {
  return handler.id.startsWith('vh_');
}

export function findBestUiTargetWidget(
  sourceWidget: QtCanvasWidget,
  allWidgets: QtCanvasWidget[],
  preferredClasses: ReadonlyArray<QtElementClass>
): QtCanvasWidget | null {
  for (const cls of preferredClasses) {
    const match = allWidgets.find((w) => w.id !== sourceWidget.id && w.qtClass === cls);
    if (match) return match;
  }
  return null;
}

export interface BuildVirtualHandlerOptions {
  sampleOverride?: VirtualSensorSample;
}

function makeVirtualHandlerForVerb(
  widget: QtCanvasWidget,
  profile: VirtualSensorProfile,
  verb: VirtualInteractionVerb,
  allWidgets: QtCanvasWidget[],
  sampleOverride?: VirtualSensorSample
): QtLispHandler {
  const event = profile.eventByVerb[verb] ?? DEFAULT_EVENT_FOR_VERB[verb];
  const samples = profile.samplesByVerb[verb] ?? [{ rawValue: '0', vmInt: 0, label: '0' }];
  const sample = sampleOverride ?? samples[0];
  const wid = sanitizeId(widget.id);
  const hid = `vh_${wid}_${verb}`;
  const targetWidget = findBestUiTargetWidget(widget, allWidgets, profile.uiTargetClasses);
  const verbCap = VIRTUAL_VERB_LABELS[verb];

  const blocks: LispLogicBlock[] = [
    {
      id: `${hid}_v`,
      kind: 'define_var',
      name: 'raw_hw',
      value: String(sample.vmInt),
    },
    {
      id: `${hid}_c`,
      kind: 'clamp_ban3',
      name: 'safe_hw',
      value: 'raw_hw',
      argA: String(profile.clampMin),
      argB: String(profile.clampMax),
    },
  ];

  if (targetWidget) {
    blocks.push({
      id: `${hid}_ui`,
      kind: 'set_widget',
      targetWidgetId: targetWidget.id,
      value: 'safe_hw',
    });
  }

  blocks.push({
    id: `${hid}_db`,
    kind: 'db_put',
    entityType: profile.dbEntityType,
    entityId: wid,
    attr: `${profile.dbAttr}_${verb}`,
    value: 'safe_hw',
  });

  blocks.push({
    id: `${hid}_em`,
    kind: 'emit',
    value: 'safe_hw',
  });

  return {
    id: hid,
    widgetId: widget.id,
    event,
    label: `${verbCap} ${widget.label || widget.partId || widget.id} (virtual)`,
    fromState: verb === 'read' || verb === 'display' ? 'READY' : 'IDLE',
    targetState: VIRTUAL_VERB_TARGET_STATE[verb],
    guardExpr: '',
    blocks,
  };
}

export function buildVirtualHandlersForWidget(
  widget: QtCanvasWidget,
  allWidgets: QtCanvasWidget[],
  options?: BuildVirtualHandlerOptions
): QtLispHandler[] {
  const profile = getVirtualProfileForWidget(widget);
  if (!profile) return [];
  return profile.verbs.map((verb) =>
    makeVirtualHandlerForVerb(widget, profile, verb, allWidgets, options?.sampleOverride)
  );
}

/**
 * Idempotently appends virtual sensor connection handlers for all hardware
 * Qt<T> widgets that do not already have a matching virtual handler ID or
 * `(widgetId, event)` binding.
 */
export function buildAllVirtualSensorHandlers(
  widgets: QtCanvasWidget[],
  existingHandlers: QtLispHandler[]
): QtLispHandler[] {
  const next = [...existingHandlers];
  const seenIds = new Set(existingHandlers.map((h) => h.id));
  const seenWidgetEvents = new Set(existingHandlers.map((h) => `${h.widgetId}::${h.event}`));

  for (const w of widgets) {
    const generated = buildVirtualHandlersForWidget(w, widgets);
    for (const h of generated) {
      const key = `${h.widgetId}::${h.event}`;
      if (seenIds.has(h.id) || seenWidgetEvents.has(key)) continue;
      next.push(h);
      seenIds.add(h.id);
      seenWidgetEvents.add(key);
    }
  }

  return next;
}

export interface VirtualSimulationResult {
  widgetId: string;
  partId: string;
  verb: VirtualInteractionVerb;
  stepIndex: number;
  nextValue: string;
  displayValue: string;
  sampleLabel: string;
  handler: QtLispHandler;
  compiled: CompiledHandlerResult;
  targetWidgetUpdates: Array<{ targetWidgetId: string; value: string }>;
  dbWrites: Array<{ entityType: string; entityId: string; attr: string; value: string }>;
  trace: string;
}

/**
 * Deterministically steps a hardware widget through its virtual interaction
 * sample sequence, executes the generated handler through the real Lisp->ASM
 * VM (`compileAndTestHandler`), and returns concrete widget + 6NF updates.
 */
export function simulateVirtualSensorStep(
  widget: QtCanvasWidget,
  verb: VirtualInteractionVerb,
  stepIndex: number,
  allWidgets: QtCanvasWidget[]
): VirtualSimulationResult | null {
  const profile = getVirtualProfileForWidget(widget);
  if (!profile) return null;
  const activeVerb = profile.verbs.includes(verb) ? verb : profile.defaultVerb;
  const samples = profile.samplesByVerb[activeVerb] ?? [
    { rawValue: widget.value || '0', vmInt: 0, label: widget.value || '0' },
  ];
  const idx = ((Math.floor(stepIndex) % samples.length) + samples.length) % samples.length;
  const sample = samples[idx];

  const handler = makeVirtualHandlerForVerb(widget, profile, activeVerb, allWidgets, sample);
  const compiled = compileAndTestHandler(handler);
  const native = getNativeBindingForPart(profile.partId);
  const unitSuffix = native?.unit && native.unit !== 'txt' && native.unit !== 'xy' && native.unit !== 'rgb' && native.unit !== 'mode' && native.unit !== 'hex' && native.unit !== 'bool' && native.unit !== 'dig' ? native.unit : '';
  const displayValue = unitSuffix && !sample.rawValue.includes(unitSuffix) ? `${sample.rawValue}${unitSuffix}` : sample.rawValue;

  const trace = `[virtual:${activeVerb}] #${widget.id} -> ${sample.label} (${compiled.asmLines.length} ops${compiled.dbWrites.length ? ` · +${compiled.dbWrites.length} 6NF` : ''})`;

  return {
    widgetId: widget.id,
    partId: profile.partId,
    verb: activeVerb,
    stepIndex: idx,
    nextValue: sample.rawValue,
    displayValue,
    sampleLabel: sample.label,
    handler,
    compiled,
    targetWidgetUpdates: compiled.widgetUpdates,
    dbWrites: compiled.dbWrites.map((w) => ({
      ...w,
      value: sample.rawValue,
    })),
    trace,
  };
}

/**
 * Generates a zero-moc, header-only C++17 virtual sensor connection table
 * mapping Qt<T> widgets to applicable interaction verbs (no Q_OBJECT, no slots:).
 */
export function generateVirtualHandlersHeader(
  widgets: QtCanvasWidget[],
  appName: string
): string {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const rows: string[] = [];

  for (const w of widgets) {
    const profile = getVirtualProfileForWidget(w);
    if (!profile) continue;
    const target = findBestUiTargetWidget(w, widgets, profile.uiTargetClasses);
    for (const verb of profile.verbs) {
      const event = profile.eventByVerb[verb] ?? DEFAULT_EVENT_FOR_VERB[verb];
      rows.push(
        `  { "${esc(w.id)}", "${esc(profile.partId)}", "${esc(verb)}", "${esc(event)}", "${esc(target?.id ?? '')}", ${profile.clampMin}, ${profile.clampMax} },`
      );
    }
  }

  return `// Virtual Sensor <-> Qt<T> Connection Dispatch Table (${esc(appName)})
// Zero-moc C++17 constexpr binding table — no meta-object compiler, no runtime signals
namespace cqnl::virtual_hw {

struct VirtualConnBinding {
  const char* widget_id;
  const char* part_id;
  const char* verb;
  const char* event_name;
  const char* target_ui_id;
  int32_t clamp_min;
  int32_t clamp_max;
};

static constexpr uint16_t VIRTUAL_CONN_COUNT = ${rows.length}u;

static const VirtualConnBinding VIRTUAL_CONNS[] = {
${rows.length > 0 ? rows.join('\n') : '  // (no virtual sensor handlers bound)'}
};

}  // namespace cqnl::virtual_hw
`;
}

/** Sanity list of all partIds covered by CQNL_NATIVE_BINDINGS. */
export const COVERED_NATIVE_PART_IDS: ReadonlyArray<string> = CQNL_NATIVE_BINDINGS.map(
  (b) => b.partId
);
