/**
 * Pure-logic Freenove ESP32-S3 Starter Kit (FNK0082 / FNK0083) Engine
 *
 * Catalogs every sensor, actuator, display, IC, and passive component from the
 * kit's itemized parts sheet, provides 12 progressive projects aligned with
 * https://docs.freenove.com/projects/fnk0082/en/latest/, enforces safe ESP32-S3
 * GPIO rules (avoiding USB 19/20, Flash 26-32, Octal PSRAM 33-37), and builds
 * live runnable Qt<T> + Lisp + ASM + 6NF + C++17 header bundles.
 */

import { getEsp32Profile, type Esp32DisplayProfile } from './esp32s3';
import {
  clampWidgetToScreen,
  generateWysiwygCode,
  type QtAccentColor,
  type QtCanvasWidget,
  type QtElementClass,
} from './qt_wysiwyg';
import {
  compileAndTestHandler,
  type HandlerEventType,
  type LispLogicBlock,
  type QtLispHandler,
} from './lisp_handlers';

export const FREENOVE_MEDIA_ASSETS = {
  overview: '/assets/aistudio/FNK0083.MAIN_0a98a5ef-1d2f-44ff-8548-d39023682e8e_9645cf3c.jpg',
  partsSheet: '/assets/aistudio/FNK0083.PT01_e45fe1d9-4aa0-4e28-b89c-9db5536e74a2_3d0b951a.jpg',
  docsUrl: 'https://docs.freenove.com/projects/fnk0082/en/latest/',
} as const;

export const ESP32S3_RESERVED_PINS = new Set<number>([
  19, 20, // Native USB D-/D+
  26, 27, 28, 29, 30, 31, 32, // SPI Flash
  33, 34, 35, 36, 37, // Octal PSRAM
]);

export type FreenovePartCategory =
  | 'board'
  | 'sensors'
  | 'displays'
  | 'actuators'
  | 'audio'
  | 'ics'
  | 'passives'
  | 'accessories';

export interface FreenovePart {
  id: string;
  name: string;
  qty: number;
  category: FreenovePartCategory;
  interface: string;
  safePins: number[];
  voltage: string;
  description: string;
  lispExample: string;
  relatedProjectIds: string[];
}

export const FREENOVE_PARTS: ReadonlyArray<FreenovePart> = [
  // Board & Core
  {
    id: 'esp32s3_cam',
    name: 'ESP32-S3 WROOM CAM',
    qty: 1,
    category: 'board',
    interface: 'Dual-Core Xtensa · Wi-Fi / BLE',
    safePins: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 21, 38, 39, 40, 41, 42, 47, 48],
    voltage: '3.3V logic (5V USB)',
    description: 'Main dual-core 240 MHz microcontroller with onboard Octal PSRAM, camera port, and microSD slot.',
    lispExample: '(emit 240)',
    relatedProjectIds: ['fnk_ch01_blink_btn', 'fnk_ch21_sd_6nf_logger', 'fnk_ch22_cam_webserver'],
  },
  {
    id: 'camera_ov2640',
    name: 'OV2640 Camera',
    qty: 1,
    category: 'board',
    interface: 'DVP Ribbon (CAM FPC)',
    safePins: [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 15, 16, 17, 18],
    voltage: '3.3V',
    description: '2-megapixel camera ribbon module for snapshots and MJPEG Wi-Fi web streaming.',
    lispExample: "(define cam_mode 'QVGA)",
    relatedProjectIds: ['fnk_ch22_cam_webserver'],
  },
  {
    id: 'microsd_1gb',
    name: '1 GB Memory Card',
    qty: 1,
    category: 'board',
    interface: 'SDMMC 1-bit (GPIO 38–40)',
    safePins: [38, 39, 40],
    voltage: '3.3V',
    description: 'Pre-sized FAT32 microSD card for 6NF telemetry logs, CSV snapshots, and camera captures.',
    lispExample: '(emit 1024)',
    relatedProjectIds: ['fnk_ch21_sd_6nf_logger'],
  },
  {
    id: 'sd_reader',
    name: 'Memory Card Reader',
    qty: 1,
    category: 'accessories',
    interface: 'USB Mass Storage',
    safePins: [],
    voltage: '5V USB',
    description: 'USB microSD adapter for flashing pre-generated 6NF datasets from your computer.',
    lispExample: "(emit 'READY)",
    relatedProjectIds: ['fnk_ch21_sd_6nf_logger'],
  },
  {
    id: 'gpio_ext',
    name: 'GPIO Extension Board',
    qty: 1,
    category: 'accessories',
    interface: 'Breadboard Breakout',
    safePins: [],
    voltage: '3.3V / 5V rails',
    description: 'T-shaped breakout board that routes every ESP32-S3 pin cleanly onto the breadboard.',
    lispExample: "(emit 'GPIO_EXT)",
    relatedProjectIds: ['fnk_ch01_blink_btn', 'fnk_ch13_shift_7seg'],
  },
  {
    id: 'usb_cable',
    name: 'USB Cable',
    qty: 1,
    category: 'accessories',
    interface: 'USB-C Data + Power',
    safePins: [],
    voltage: '5V',
    description: 'Flashing, serial REPL, and USB CDC debug cable for ESP32-S3.',
    lispExample: '(emit 115200)',
    relatedProjectIds: ['fnk_ch01_blink_btn'],
  },
  {
    id: 'breadboard',
    name: 'Project Board (Breadboard)',
    qty: 1,
    category: 'accessories',
    interface: '830-Point Solderless',
    safePins: [],
    voltage: '3.3V / 5V',
    description: 'Full-size solderless prototyping board with dual power rails.',
    lispExample: "(emit 'PROTO)",
    relatedProjectIds: ['fnk_ch01_blink_btn', 'fnk_ch03_led_bar'],
  },
  {
    id: 'battery_cable',
    name: '9V Battery Cable',
    qty: 1,
    category: 'accessories',
    interface: 'Barrel DC Power',
    safePins: [],
    voltage: '9V DC (regulated down)',
    description: 'External power lead for DC motors, servos, and untethered battery builds.',
    lispExample: '(emit 9000)',
    relatedProjectIds: ['fnk_ch16_motor_gate'],
  },
  {
    id: 'resistor_card',
    name: 'Resistor Color Code Card',
    qty: 1,
    category: 'accessories',
    interface: 'Reference Card',
    safePins: [],
    voltage: 'N/A',
    description: 'Quick 4-band and 5-band resistor value lookup chart for lab wiring.',
    lispExample: '(emit 220)',
    relatedProjectIds: ['fnk_ch01_blink_btn'],
  },
  {
    id: 'plastic_box',
    name: 'Plastic Box',
    qty: 1,
    category: 'accessories',
    interface: 'Organizer Case',
    safePins: [],
    voltage: 'N/A',
    description: 'Compartment storage case keeping resistors, LEDs, and ICs sorted.',
    lispExample: "(emit 'KIT)",
    relatedProjectIds: [],
  },
  {
    id: 'wires_ff',
    name: '10 Jump Wire F-F',
    qty: 1,
    category: 'accessories',
    interface: 'Female-to-Female Ribbon',
    safePins: [],
    voltage: '3.3V / 5V',
    description: 'Ideal for direct LCD1602 I2C and HC-SR04 Ultrasonic connections.',
    lispExample: "(emit 'FF)",
    relatedProjectIds: ['fnk_ch18_ultrasonic'],
  },
  {
    id: 'wires_fm',
    name: '10 Jump Wire F-M',
    qty: 1,
    category: 'accessories',
    interface: 'Female-to-Male Ribbon',
    safePins: [],
    voltage: '3.3V / 5V',
    description: 'Connects Joystick, LCD, or Servo headers directly into breadboard rails.',
    lispExample: "(emit 'FM)",
    relatedProjectIds: ['fnk_ch10_joystick_servo'],
  },
  {
    id: 'wires_mm',
    name: '65 Jump Wire M-M',
    qty: 1,
    category: 'accessories',
    interface: 'Male-to-Male Assortment',
    safePins: [],
    voltage: '3.3V / 5V',
    description: 'Flexible breadboard jumper bundle for LED bars, shift registers, and buttons.',
    lispExample: "(emit 'MM)",
    relatedProjectIds: ['fnk_ch03_led_bar', 'fnk_ch13_shift_7seg'],
  },

  // Sensors & Inputs
  {
    id: 'ultrasonic_hcsr04',
    name: 'Ultrasonic Ranging Module (HC-SR04)',
    qty: 1,
    category: 'sensors',
    interface: 'Digital TRIG / ECHO',
    safePins: [14, 21],
    voltage: '5V VCC (voltage-divide ECHO to 3.3V)',
    description: 'Non-contact sonar distance sensor measuring 2 cm to 400 cm via pulse echo timing.',
    lispExample: '(define dist_cm (/ echo_us 58))',
    relatedProjectIds: ['fnk_ch18_ultrasonic'],
  },
  {
    id: 'thermistor_ntc',
    name: 'Thermistor (NTC)',
    qty: 1,
    category: 'sensors',
    interface: 'ADC1 Analog Input',
    safePins: [1, 2],
    voltage: '3.3V divider w/ 10KΩ',
    description: 'Negative temperature coefficient resistor whose resistance drops as temperature rises.',
    lispExample: '(define temp_c (+ 10 (/ adc 128)))',
    relatedProjectIds: ['fnk_ch09_thermistor_temp'],
  },
  {
    id: 'photoresistor_ldr',
    name: 'Photoresistor (LDR)',
    qty: 1,
    category: 'sensors',
    interface: 'ADC1 Analog Input',
    safePins: [1, 3],
    voltage: '3.3V divider w/ 10KΩ',
    description: 'Ambient light-dependent resistor for automatic nightlights and lux thresholds.',
    lispExample: '(if (< lux 1200) 1 0)',
    relatedProjectIds: ['fnk_ch08_ldr_nightlight'],
  },
  {
    id: 'joystick',
    name: 'Joystick (2-axis + SW)',
    qty: 1,
    category: 'sensors',
    interface: '2× ADC1 + Digital SW',
    safePins: [1, 2, 42],
    voltage: '3.3V',
    description: 'Thumbstick combining X/Y analog potentiometers with a click push switch.',
    lispExample: '(define angle (/ joy_x 23))',
    relatedProjectIds: ['fnk_ch10_joystick_servo'],
  },
  {
    id: 'potentiometer',
    name: 'Potentiometer',
    qty: 3,
    category: 'sensors',
    interface: 'ADC1 Analog Input',
    safePins: [1, 2, 3],
    voltage: '3.3V',
    description: 'Three rotary 10KΩ trim knobs ideal for PWM dimming, RGB mixing, or synth pitch.',
    lispExample: '(define pwm (/ adc 16))',
    relatedProjectIds: ['fnk_ch04_pwm_rgb', 'fnk_ch06_buzzer_synth'],
  },
  {
    id: 'push_button',
    name: 'Push Button',
    qty: 4,
    category: 'sensors',
    interface: 'Digital INPUT_PULLUP',
    safePins: [14, 21, 41, 42],
    voltage: '3.3V',
    description: 'Momentary tactile switches for lamps, doorbells, menu navigation, and counters.',
    lispExample: '(if (= btn 0) 1 0)',
    relatedProjectIds: ['fnk_ch01_blink_btn', 'fnk_ch06_buzzer_synth', 'fnk_ch13_shift_7seg'],
  },

  // Displays & Indicators
  {
    id: 'lcd1602_i2c',
    name: '16×2 LCD Module (I2C)',
    qty: 1,
    category: 'displays',
    interface: 'I2C (SDA/SCL @ 0x27)',
    safePins: [41, 42],
    voltage: '5V backlight / 3.3V I2C',
    description: 'Classic 2-row, 16-character alphanumeric LCD panel driven over two I2C wires.',
    lispExample: '(emit 1602)',
    relatedProjectIds: ['fnk_ch09_thermistor_temp', 'fnk_ch18_ultrasonic', 'fnk_ch21_sd_6nf_logger'],
  },
  {
    id: 'seg7_display',
    name: '7-Segment Display',
    qty: 1,
    category: 'displays',
    interface: 'Via 74HC595 Shift Reg',
    safePins: [14, 21, 47],
    voltage: '3.3V w/ 220Ω',
    description: 'Single-digit numeric LED readout driven cleanly through the 74HC595 shift register.',
    lispExample: '(define digit (+ count 1))',
    relatedProjectIds: ['fnk_ch13_shift_7seg'],
  },
  {
    id: 'led_bar',
    name: 'LED Bar Graph (10-seg)',
    qty: 1,
    category: 'displays',
    interface: '10× Digital GPIO / PWM',
    safePins: [1, 2, 3, 14, 21, 41, 42, 47, 48, 38],
    voltage: '3.3V w/ 220Ω each',
    description: 'Ten-element LED array for flowing chasers, VU meters, and ultrasonic proximity bars.',
    lispExample: '(define level (/ dist_cm 5))',
    relatedProjectIds: ['fnk_ch03_led_bar', 'fnk_ch18_ultrasonic'],
  },
  {
    id: 'rgb_led',
    name: 'RGB LED',
    qty: 1,
    category: 'displays',
    interface: '3× LEDC PWM',
    safePins: [38, 41, 42],
    voltage: '3.3V w/ 220Ω per leg',
    description: 'Common-anode/cathode tri-color LED mixed with three independent PWM channels.',
    lispExample: '(define mix (+ r (+ g b)))',
    relatedProjectIds: ['fnk_ch04_pwm_rgb'],
  },
  {
    id: 'red_led',
    name: 'Red LED',
    qty: 4,
    category: 'displays',
    interface: 'Digital GPIO / PWM',
    safePins: [2, 14, 48],
    voltage: '3.3V (~2.0V Vf, 220Ω)',
    description: 'Status, alert, and blink indicator LEDs.',
    lispExample: '(emit 1)',
    relatedProjectIds: ['fnk_ch01_blink_btn', 'fnk_ch08_ldr_nightlight'],
  },
  {
    id: 'green_led',
    name: 'Green LED',
    qty: 4,
    category: 'displays',
    interface: 'Digital GPIO / PWM',
    safePins: [3, 21, 47],
    voltage: '3.3V (~3.0V Vf, 220Ω)',
    description: 'Nominal state and safe-zone LEDs.',
    lispExample: '(emit 1)',
    relatedProjectIds: ['fnk_ch01_blink_btn'],
  },
  {
    id: 'blue_led',
    name: 'Blue LED',
    qty: 4,
    category: 'displays',
    interface: 'Digital GPIO / PWM',
    safePins: [41, 42, 38],
    voltage: '3.3V (~3.0V Vf, 220Ω)',
    description: 'Active comms, Wi-Fi, and nightlight accent LEDs.',
    lispExample: '(emit 1)',
    relatedProjectIds: ['fnk_ch08_ldr_nightlight'],
  },

  // Actuators & Audio
  {
    id: 'servo_sg90',
    name: 'Servo (SG90)',
    qty: 1,
    category: 'actuators',
    interface: '50 Hz LEDC PWM',
    safePins: [21, 47],
    voltage: '5V power, 3.3V signal',
    description: 'Micro 180° positional servo ideal for robot arms, gauges, and automated gates.',
    lispExample: '(define angle 90)',
    relatedProjectIds: ['fnk_ch10_joystick_servo', 'fnk_ch16_motor_gate'],
  },
  {
    id: 'dc_motor',
    name: 'DC Motor',
    qty: 1,
    category: 'actuators',
    interface: 'Via L293D H-Bridge',
    safePins: [14, 41, 42],
    voltage: '5V–9V external rail',
    description: 'Brushed DC hobby motor driven bidirectionally through the L293D driver chip.',
    lispExample: '(define speed 180)',
    relatedProjectIds: ['fnk_ch16_motor_gate'],
  },
  {
    id: 'motor_driver_l293d',
    name: 'Motor Driver Chip (L293D)',
    qty: 1,
    category: 'ics',
    interface: 'Dual H-Bridge (EN + IN1/IN2)',
    safePins: [14, 41, 42],
    voltage: '5V logic / 5V–9V motor',
    description: 'DIP-16 H-bridge IC protecting ESP32-S3 GPIOs from high motor current and direction changes.',
    lispExample: '(define dir 1)',
    relatedProjectIds: ['fnk_ch16_motor_gate'],
  },
  {
    id: 'active_buzzer',
    name: 'Active Buzzer',
    qty: 1,
    category: 'audio',
    interface: 'Digital GPIO (via NPN)',
    safePins: [21],
    voltage: '3.3V / 5V',
    description: 'Built-in oscillator buzzer that beeps whenever its control pin goes HIGH.',
    lispExample: '(define beep 1)',
    relatedProjectIds: ['fnk_ch06_buzzer_synth', 'fnk_ch18_ultrasonic'],
  },
  {
    id: 'passive_buzzer',
    name: 'Passive Buzzer',
    qty: 1,
    category: 'audio',
    interface: 'Variable-freq LEDC PWM',
    safePins: [47],
    voltage: '3.3V',
    description: 'Tone-capable piezo buzzer that plays melodies and frequency sweeps from PWM.',
    lispExample: '(define hz 440)',
    relatedProjectIds: ['fnk_ch06_buzzer_synth'],
  },
  {
    id: 'speaker',
    name: 'Speaker',
    qty: 1,
    category: 'audio',
    interface: 'PWM / DAC Audio Amp',
    safePins: [48],
    voltage: 'Driven via NPN transistor',
    description: 'Compact 8Ω speaker for richer synth tones, alarms, and audio cues.',
    lispExample: '(define note 523)',
    relatedProjectIds: ['fnk_ch06_buzzer_synth'],
  },

  // ICs & Passives
  {
    id: 'shift_74hc595',
    name: 'Serial-to-Parallel Chip (74HC595)',
    qty: 1,
    category: 'ics',
    interface: '3-wire Shift (DS/STCP/SHCP)',
    safePins: [14, 21, 47],
    voltage: '3.3V / 5V',
    description: '8-bit serial-in, parallel-out shift register driving 8 LEDs or a 7-segment display from 3 GPIOs.',
    lispExample: '(define mask 63)',
    relatedProjectIds: ['fnk_ch13_shift_7seg'],
  },
  {
    id: 'npn_transistor',
    name: 'NPN Transistor',
    qty: 2,
    category: 'ics',
    interface: 'Low-Side Switch',
    safePins: [21, 48],
    voltage: '3.3V base w/ 1KΩ',
    description: 'Bipolar driver transistors for buzzers, speaker coils, and higher-current loads.',
    lispExample: '(emit 1)',
    relatedProjectIds: ['fnk_ch06_buzzer_synth'],
  },
  {
    id: 'pnp_transistor',
    name: 'PNP Transistor',
    qty: 2,
    category: 'ics',
    interface: 'High-Side Switch',
    safePins: [],
    voltage: '3.3V / 5V',
    description: 'Complementary PNP transistors for high-side switching experiments.',
    lispExample: '(emit 0)',
    relatedProjectIds: ['fnk_ch06_buzzer_synth'],
  },
  {
    id: 'rectifier_diode',
    name: 'Rectifier Diode',
    qty: 2,
    category: 'passives',
    interface: 'Flyback Protection',
    safePins: [],
    voltage: 'Inductive clamp',
    description: 'Protects transistors and ESP32-S3 pins from inductive flyback spikes on motors.',
    lispExample: '(emit 1)',
    relatedProjectIds: ['fnk_ch16_motor_gate'],
  },
  {
    id: 'resistor_220',
    name: 'Resistor 220Ω',
    qty: 20,
    category: 'passives',
    interface: 'Current Limiter',
    safePins: [],
    voltage: '1/4 W',
    description: 'Safe LED, RGB LED, LED Bar, and 7-segment current-limiting resistors.',
    lispExample: '(emit 220)',
    relatedProjectIds: ['fnk_ch01_blink_btn', 'fnk_ch03_led_bar', 'fnk_ch04_pwm_rgb'],
  },
  {
    id: 'resistor_1k',
    name: 'Resistor 1KΩ',
    qty: 10,
    category: 'passives',
    interface: 'Base / Divider',
    safePins: [],
    voltage: '1/4 W',
    description: 'Transistor base drive resistors and HC-SR04 ECHO level-shifting divider pair.',
    lispExample: '(emit 1000)',
    relatedProjectIds: ['fnk_ch06_buzzer_synth', 'fnk_ch18_ultrasonic'],
  },
  {
    id: 'resistor_10k',
    name: 'Resistor 10KΩ',
    qty: 10,
    category: 'passives',
    interface: 'Pull-up / ADC Divider',
    safePins: [],
    voltage: '1/4 W',
    description: 'Sensor voltage dividers for the NTC thermistor, LDR photoresistor, and button pull-ups.',
    lispExample: '(emit 10000)',
    relatedProjectIds: ['fnk_ch08_ldr_nightlight', 'fnk_ch09_thermistor_temp'],
  },
];

export type FreenoveProjectCategory = 'sensors' | 'displays' | 'actuators' | 'audio' | 'comms';
export type FreenoveDifficulty = 'Beginner' | 'Intermediate' | 'Advanced';

export interface FreenoveWiringRow {
  part: string;
  pin: number;
  mode: string;
  note: string;
}

interface WidgetSpec {
  id: string;
  qtClass: QtElementClass;
  label: string;
  value: string;
  action: string;
  color: QtAccentColor;
}

interface HandlerSpec {
  id: string;
  widgetId: string;
  event: HandlerEventType;
  label: string;
  fromState: string;
  targetState: string;
  guardExpr: string;
  blocks: LispLogicBlock[];
}

export interface FreenoveProject {
  id: string;
  chapter: string;
  title: string;
  category: FreenoveProjectCategory;
  difficulty: FreenoveDifficulty;
  summary: string;
  partIds: string[];
  wiring: FreenoveWiringRow[];
  datasetId: string;
  docsPath: string;
  headerTitle: string;
  widgets: WidgetSpec[];
  handlers: HandlerSpec[];
}

export const FREENOVE_PROJECTS: ReadonlyArray<FreenoveProject> = [
  {
    id: 'fnk_ch01_blink_btn',
    chapter: 'Ch 1–2',
    title: 'Blink & Button Lamp',
    category: 'actuators',
    difficulty: 'Beginner',
    summary: 'Drive Red & Green LEDs with 220Ω resistors and toggle the lamp from a debounced push button.',
    partIds: ['esp32s3_cam', 'red_led', 'green_led', 'push_button', 'resistor_220', 'resistor_10k', 'breadboard'],
    wiring: [
      { part: 'Red LED (anode)', pin: 2, mode: 'OUTPUT', note: 'Through 220Ω to GND' },
      { part: 'Green LED (anode)', pin: 3, mode: 'OUTPUT', note: 'Through 220Ω to GND' },
      { part: 'Push Button', pin: 14, mode: 'INPUT_PULLUP', note: 'Active LOW to GND' },
    ],
    datasetId: 'habit_tracker',
    docsPath: 'docs/tutorials/ch01-02-led-button',
    headerTitle: 'Ch 1–2 Lamp',
    widgets: [
      { id: 'title', qtClass: 'QLabel', label: 'Project', value: 'Ch 1-2 · Button Lamp', action: '', color: 'slate' },
      { id: 'lamp_val', qtClass: 'QLCDNumber', label: 'Lamp', value: '1', action: '(emit 1)', color: 'emerald' },
      { id: 'btn_toggle', qtClass: 'QPushButton', label: 'Toggle', value: '', action: '(* 1 1)', color: 'sky' },
      { id: 'chk_auto', qtClass: 'QCheckBox', label: 'Blink Mode', value: 'true', action: '(toggle blink)', color: 'amber' },
    ],
    handlers: [
      {
        id: 'fnk_lamp_boot',
        widgetId: 'system',
        event: 'onBoot',
        label: 'Init Lamp GPIO',
        fromState: 'BOOT',
        targetState: 'OFF',
        guardExpr: '',
        blocks: [
          { id: 'lb1', kind: 'define_var', name: 'lamp', value: '0' },
          { id: 'lb2', kind: 'emit', value: 'lamp' },
        ],
      },
      {
        id: 'fnk_lamp_toggle',
        widgetId: 'btn_toggle',
        event: 'onClick',
        label: 'Button Toggle LED',
        fromState: 'OFF',
        targetState: 'LIT',
        guardExpr: '',
        blocks: [
          { id: 'lt1', kind: 'define_var', name: 'lamp', value: '1' },
          { id: 'lt2', kind: 'set_widget', targetWidgetId: 'lamp_val', value: 'lamp' },
          { id: 'lt3', kind: 'db_put', entityType: 'gpio', entityId: 'led2', attr: 'state', value: '1' },
          { id: 'lt4', kind: 'emit', value: 'lamp' },
        ],
      },
      {
        id: 'fnk_lamp_auto',
        widgetId: 'chk_auto',
        event: 'onToggle',
        label: 'Auto Blink Tick',
        fromState: 'LIT',
        targetState: 'OFF',
        guardExpr: '',
        blocks: [
          { id: 'la1', kind: 'define_var', name: 'lamp', value: '0' },
          { id: 'la2', kind: 'set_widget', targetWidgetId: 'lamp_val', value: 'lamp' },
          { id: 'la3', kind: 'emit', value: 'lamp' },
        ],
      },
    ],
  },
  {
    id: 'fnk_ch03_led_bar',
    chapter: 'Ch 3',
    title: 'LED Bar Flowing Light',
    category: 'displays',
    difficulty: 'Beginner',
    summary: 'Animate a 10-segment LED bar graph with chasing patterns controlled by a speed slider.',
    partIds: ['esp32s3_cam', 'led_bar', 'resistor_220', 'breadboard', 'wires_mm'],
    wiring: [
      { part: 'LED Bar Seg 0', pin: 1, mode: 'OUTPUT', note: '220Ω series resistor' },
      { part: 'LED Bar Seg 1', pin: 2, mode: 'OUTPUT', note: '220Ω series resistor' },
      { part: 'LED Bar Seg 2', pin: 3, mode: 'OUTPUT', note: '220Ω series resistor' },
      { part: 'LED Bar Seg 3', pin: 14, mode: 'OUTPUT', note: '220Ω series resistor' },
      { part: 'LED Bar Seg 4', pin: 21, mode: 'OUTPUT', note: '220Ω series resistor' },
      { part: 'LED Bar Seg 5', pin: 38, mode: 'OUTPUT', note: '220Ω series resistor' },
      { part: 'LED Bar Seg 6', pin: 41, mode: 'OUTPUT', note: '220Ω series resistor' },
      { part: 'LED Bar Seg 7', pin: 42, mode: 'OUTPUT', note: '220Ω series resistor' },
      { part: 'LED Bar Seg 8', pin: 47, mode: 'OUTPUT', note: '220Ω series resistor' },
      { part: 'LED Bar Seg 9', pin: 48, mode: 'OUTPUT', note: '220Ω series resistor' },
    ],
    datasetId: 'sensor_telemetry',
    docsPath: 'docs/tutorials/ch03-led-bar',
    headerTitle: 'Ch 3 LED Bar',
    widgets: [
      { id: 'title', qtClass: 'QLabel', label: 'Project', value: 'Ch 3 · LED Bar Flow', action: '', color: 'slate' },
      { id: 'step_lcd', qtClass: 'QLCDNumber', label: 'Segment', value: '5', action: '(emit 5)', color: 'emerald' },
      { id: 'bar_lvl', qtClass: 'QProgressBar', label: 'Bar Fill', value: '50', action: '', color: 'sky' },
      { id: 'speed', qtClass: 'QSlider', label: 'Speed', value: '60', action: '(clamp v 100)', color: 'violet' },
      { id: 'btn_step', qtClass: 'QPushButton', label: 'Step Wave', value: '', action: '(+ 5 1)', color: 'sky' },
    ],
    handlers: [
      {
        id: 'fnk_bar_boot',
        widgetId: 'system',
        event: 'onBoot',
        label: 'Clear Bar Graph',
        fromState: 'BOOT',
        targetState: 'SWEEP',
        guardExpr: '',
        blocks: [
          { id: 'bb1', kind: 'define_var', name: 'seg', value: '0' },
          { id: 'bb2', kind: 'emit', value: 'seg' },
        ],
      },
      {
        id: 'fnk_bar_step',
        widgetId: 'btn_step',
        event: 'onClick',
        label: 'Advance LED Bar',
        fromState: 'SWEEP',
        targetState: 'SWEEP',
        guardExpr: '',
        blocks: [
          { id: 'bs1', kind: 'math_op', name: 'next_seg', op: '+', argA: '4', argB: '1' },
          { id: 'bs2', kind: 'clamp_ban3', name: 'safe_seg', value: 'next_seg', argA: '0', argB: '9' },
          { id: 'bs3', kind: 'math_op', name: 'pct', op: '*', argA: 'safe_seg', argB: '10' },
          { id: 'bs4', kind: 'set_widget', targetWidgetId: 'step_lcd', value: 'safe_seg' },
          { id: 'bs5', kind: 'set_widget', targetWidgetId: 'bar_lvl', value: 'pct' },
          { id: 'bs6', kind: 'emit', value: 'safe_seg' },
        ],
      },
    ],
  },
  {
    id: 'fnk_ch04_pwm_rgb',
    chapter: 'Ch 4–5',
    title: 'PWM Dimmer & RGB Mixer',
    category: 'displays',
    difficulty: 'Beginner',
    summary: 'Read three 10KΩ potentiometers on ADC1 to mix Red, Green, and Blue LEDC PWM channels.',
    partIds: ['esp32s3_cam', 'rgb_led', 'potentiometer', 'resistor_220', 'breadboard'],
    wiring: [
      { part: 'Pot R (wiper)', pin: 1, mode: 'ADC1_CH0', note: '0–3.3V analog dial' },
      { part: 'Pot G (wiper)', pin: 2, mode: 'ADC1_CH1', note: '0–3.3V analog dial' },
      { part: 'Pot B (wiper)', pin: 3, mode: 'ADC1_CH2', note: '0–3.3V analog dial' },
      { part: 'RGB Red', pin: 38, mode: 'LEDC PWM', note: '220Ω series resistor' },
      { part: 'RGB Green', pin: 41, mode: 'LEDC PWM', note: '220Ω series resistor' },
      { part: 'RGB Blue', pin: 42, mode: 'LEDC PWM', note: '220Ω series resistor' },
    ],
    datasetId: 'synth_patches',
    docsPath: 'docs/tutorials/ch04-05-pwm-rgb',
    headerTitle: 'Ch 4–5 RGB Mixer',
    widgets: [
      { id: 'title', qtClass: 'QLabel', label: 'Project', value: 'Ch 4-5 · RGB Mixer', action: '', color: 'slate' },
      { id: 'mix_lcd', qtClass: 'QLCDNumber', label: 'Duty Sum', value: '192', action: '(emit 192)', color: 'violet' },
      { id: 'r_sld', qtClass: 'QSlider', label: 'Red', value: '80', action: '(clamp r 255)', color: 'rose' },
      { id: 'g_sld', qtClass: 'QSlider', label: 'Green', value: '64', action: '(clamp g 255)', color: 'emerald' },
      { id: 'btn_mix', qtClass: 'QPushButton', label: 'Apply RGB', value: '', action: '(+ 80 64)', color: 'sky' },
    ],
    handlers: [
      {
        id: 'fnk_rgb_boot',
        widgetId: 'system',
        event: 'onBoot',
        label: 'Start LEDC PWM',
        fromState: 'BOOT',
        targetState: 'MIXING',
        guardExpr: '',
        blocks: [
          { id: 'rb1', kind: 'define_var', name: 'duty', value: '192' },
          { id: 'rb2', kind: 'emit', value: 'duty' },
        ],
      },
      {
        id: 'fnk_rgb_apply',
        widgetId: 'btn_mix',
        event: 'onClick',
        label: 'Mix RGB Duty',
        fromState: 'MIXING',
        targetState: 'LOCKED',
        guardExpr: '',
        blocks: [
          { id: 'ra1', kind: 'math_op', name: 'rg', op: '+', argA: '80', argB: '64' },
          { id: 'ra2', kind: 'math_op', name: 'total', op: '+', argA: 'rg', argB: '48' },
          { id: 'ra3', kind: 'clamp_ban3', name: 'safe', value: 'total', argA: '0', argB: '255' },
          { id: 'ra4', kind: 'set_widget', targetWidgetId: 'mix_lcd', value: 'safe' },
          { id: 'ra5', kind: 'db_put', entityType: 'rgb', entityId: 'led0', attr: 'sum', value: '192' },
          { id: 'ra6', kind: 'emit', value: 'safe' },
        ],
      },
    ],
  },
  {
    id: 'fnk_ch06_buzzer_synth',
    chapter: 'Ch 6',
    title: 'Doorbell & Tone Synth',
    category: 'audio',
    difficulty: 'Beginner',
    summary: 'Trigger an active buzzer doorbell and synthesize variable-frequency melodies on the passive buzzer & speaker.',
    partIds: ['esp32s3_cam', 'active_buzzer', 'passive_buzzer', 'speaker', 'npn_transistor', 'push_button', 'resistor_1k', 'potentiometer'],
    wiring: [
      { part: 'Active Buzzer (via NPN)', pin: 21, mode: 'OUTPUT', note: '1KΩ base resistor' },
      { part: 'Passive Buzzer', pin: 47, mode: 'LEDC PWM', note: 'Variable tone Hz' },
      { part: 'Speaker (via NPN)', pin: 48, mode: 'PWM Audio', note: '1KΩ base resistor' },
      { part: 'Doorbell Button', pin: 14, mode: 'INPUT_PULLUP', note: 'Triggers chime' },
      { part: 'Pitch Potentiometer', pin: 1, mode: 'ADC1_CH0', note: '220–880 Hz' },
    ],
    datasetId: 'synth_patches',
    docsPath: 'docs/tutorials/ch06-buzzer',
    headerTitle: 'Ch 6 Tone Synth',
    widgets: [
      { id: 'title', qtClass: 'QLabel', label: 'Project', value: 'Ch 6 · Tone Synth', action: '', color: 'slate' },
      { id: 'freq_lcd', qtClass: 'QLCDNumber', label: 'Freq Hz', value: '440', action: '(emit 440)', color: 'amber' },
      { id: 'pitch', qtClass: 'QSlider', label: 'Pitch', value: '60', action: '(clamp p 880)', color: 'violet' },
      { id: 'btn_play', qtClass: 'QPushButton', label: 'Play A4', value: '', action: '(* 220 2)', color: 'sky' },
    ],
    handlers: [
      {
        id: 'fnk_buz_boot',
        widgetId: 'system',
        event: 'onBoot',
        label: 'Arm Buzzers',
        fromState: 'BOOT',
        targetState: 'IDLE',
        guardExpr: '',
        blocks: [
          { id: 'zb1', kind: 'define_var', name: 'hz', value: '440' },
          { id: 'zb2', kind: 'emit', value: 'hz' },
        ],
      },
      {
        id: 'fnk_buz_play',
        widgetId: 'btn_play',
        event: 'onClick',
        label: 'Emit Tone 440Hz',
        fromState: 'IDLE',
        targetState: 'PLAYING',
        guardExpr: '',
        blocks: [
          { id: 'zp1', kind: 'math_op', name: 'hz', op: '*', argA: '220', argB: '2' },
          { id: 'zp2', kind: 'set_widget', targetWidgetId: 'freq_lcd', value: 'hz' },
          { id: 'zp3', kind: 'db_put', entityType: 'patch', entityId: 'p01', attr: 'freq_hz', value: '440' },
          { id: 'zp4', kind: 'emit', value: 'hz' },
        ],
      },
    ],
  },
  {
    id: 'fnk_ch08_ldr_nightlight',
    chapter: 'Ch 8–10',
    title: 'Photoresistor Nightlight',
    category: 'sensors',
    difficulty: 'Beginner',
    summary: 'Sample the LDR voltage divider on ADC1 and automatically brighten a Blue LED when ambient light drops.',
    partIds: ['esp32s3_cam', 'photoresistor_ldr', 'blue_led', 'resistor_10k', 'resistor_220', 'breadboard'],
    wiring: [
      { part: 'LDR Divider Node', pin: 3, mode: 'ADC1_CH2', note: '10KΩ pull-down to GND' },
      { part: 'Blue Nightlight LED', pin: 41, mode: 'LEDC PWM', note: '220Ω series resistor' },
      { part: 'Status Red LED', pin: 14, mode: 'OUTPUT', note: 'Dim-threshold indicator' },
    ],
    datasetId: 'sensor_telemetry',
    docsPath: 'docs/tutorials/ch08-photoresistor',
    headerTitle: 'Ch 8 Nightlight',
    widgets: [
      { id: 'title', qtClass: 'QLabel', label: 'Project', value: 'Ch 8 · LDR Nightlight', action: '', color: 'slate' },
      { id: 'lux_lcd', qtClass: 'QLCDNumber', label: 'ADC Lux', value: '620', action: '(emit 620)', color: 'sky' },
      { id: 'thresh', qtClass: 'QSlider', label: 'Threshold', value: '50', action: '(clamp t 100)', color: 'amber' },
      { id: 'btn_read', qtClass: 'QPushButton', label: 'Sample LDR', value: '', action: '(- 1024 404)', color: 'emerald' },
    ],
    handlers: [
      {
        id: 'fnk_ldr_boot',
        widgetId: 'system',
        event: 'onBoot',
        label: 'Init ADC1 LDR',
        fromState: 'BOOT',
        targetState: 'BRIGHT',
        guardExpr: '',
        blocks: [
          { id: 'db1', kind: 'define_var', name: 'lux', value: '820' },
          { id: 'db2', kind: 'emit', value: 'lux' },
        ],
      },
      {
        id: 'fnk_ldr_read',
        widgetId: 'btn_read',
        event: 'onClick',
        label: 'Check Darkness',
        fromState: 'BRIGHT',
        targetState: 'NIGHTLIGHT',
        guardExpr: '',
        blocks: [
          { id: 'dr1', kind: 'define_var', name: 'lux', value: '320' },
          { id: 'dr2', kind: 'if_branch', name: 'led_on', cond: '(< lux 500)', thenExpr: '255', elseExpr: '0' },
          { id: 'dr3', kind: 'set_widget', targetWidgetId: 'lux_lcd', value: 'lux' },
          { id: 'dr4', kind: 'db_put', entityType: 'sensor', entityId: 'ldr0', attr: 'lux_adc', value: '320' },
          { id: 'dr5', kind: 'emit', value: 'led_on' },
        ],
      },
    ],
  },
  {
    id: 'fnk_ch09_thermistor_temp',
    chapter: 'Ch 9–11',
    title: 'Thermistor Thermometer',
    category: 'sensors',
    difficulty: 'Intermediate',
    summary: 'Convert NTC thermistor readings into Celsius and mirror the live temperature onto the I2C LCD1602.',
    partIds: ['esp32s3_cam', 'thermistor_ntc', 'lcd1602_i2c', 'resistor_10k', 'wires_fm'],
    wiring: [
      { part: 'NTC Thermistor Node', pin: 1, mode: 'ADC1_CH0', note: '10KΩ reference divider' },
      { part: 'LCD1602 SDA', pin: 41, mode: 'I2C SDA', note: 'Address 0x27' },
      { part: 'LCD1602 SCL', pin: 42, mode: 'I2C SCL', note: '400 kHz clock' },
    ],
    datasetId: 'thermostat_log',
    docsPath: 'docs/tutorials/ch09-thermistor',
    headerTitle: 'Ch 9 Thermometer',
    widgets: [
      { id: 'title', qtClass: 'QLabel', label: 'Project', value: 'Ch 9 · NTC Temp LCD', action: '', color: 'slate' },
      { id: 'temp_lcd', qtClass: 'QLCDNumber', label: 'Temp C', value: '24', action: '(emit 24)', color: 'emerald' },
      { id: 'lcd_msg', qtClass: 'QLineEdit', label: 'LCD1602', value: 'T=24C · OK', action: '', color: 'sky' },
      { id: 'btn_read', qtClass: 'QPushButton', label: 'Sample Temp', value: '', action: '(+ 20 4)', color: 'sky' },
    ],
    handlers: [
      {
        id: 'fnk_ntc_boot',
        widgetId: 'system',
        event: 'onBoot',
        label: 'Init I2C LCD1602',
        fromState: 'BOOT',
        targetState: 'POLLING',
        guardExpr: '',
        blocks: [
          { id: 'nb1', kind: 'define_var', name: 'temp_c', value: '22' },
          { id: 'nb2', kind: 'emit', value: 'temp_c' },
        ],
      },
      {
        id: 'fnk_ntc_sample',
        widgetId: 'btn_read',
        event: 'onClick',
        label: 'Convert NTC -> C',
        fromState: 'POLLING',
        targetState: 'LOGGED',
        guardExpr: '',
        blocks: [
          { id: 'ns1', kind: 'math_op', name: 'temp_c', op: '+', argA: '20', argB: '4' },
          { id: 'ns2', kind: 'clamp_ban3', name: 'safe_c', value: 'temp_c', argA: '0', argB: '80' },
          { id: 'ns3', kind: 'set_widget', targetWidgetId: 'temp_lcd', value: 'safe_c' },
          { id: 'ns4', kind: 'db_put', entityType: 'zone', entityId: 'z1', attr: 'temp_c', value: '24' },
          { id: 'ns5', kind: 'emit', value: 'safe_c' },
        ],
      },
    ],
  },
  {
    id: 'fnk_ch10_joystick_servo',
    chapter: 'Ch 10–12',
    title: '2-Axis Joystick & Servo',
    category: 'sensors',
    difficulty: 'Intermediate',
    summary: 'Steer the SG90 micro servo from 0° to 180° using the thumbstick X/Y axes and center-reset switch.',
    partIds: ['esp32s3_cam', 'joystick', 'servo_sg90', 'wires_fm'],
    wiring: [
      { part: 'Joystick VRX', pin: 1, mode: 'ADC1_CH0', note: 'Horizontal steering' },
      { part: 'Joystick VRY', pin: 2, mode: 'ADC1_CH1', note: 'Vertical tilt' },
      { part: 'Joystick SW', pin: 42, mode: 'INPUT_PULLUP', note: 'Center reset 90°' },
      { part: 'SG90 Servo SIG', pin: 21, mode: 'LEDC 50Hz', note: 'Orange signal wire' },
    ],
    datasetId: 'sensor_telemetry',
    docsPath: 'docs/tutorials/ch10-12-joystick-servo',
    headerTitle: 'Ch 10–12 Servo',
    widgets: [
      { id: 'title', qtClass: 'QLabel', label: 'Project', value: 'Ch 10 · Joystick Servo', action: '', color: 'slate' },
      { id: 'angle_lcd', qtClass: 'QLCDNumber', label: 'Angle', value: '90', action: '(emit 90)', color: 'violet' },
      { id: 'joy_sld', qtClass: 'QSlider', label: 'VRX Axis', value: '50', action: '(clamp a 180)', color: 'sky' },
      { id: 'btn_center', qtClass: 'QPushButton', label: 'Center 90', value: '', action: '(/ 180 2)', color: 'emerald' },
    ],
    handlers: [
      {
        id: 'fnk_joy_boot',
        widgetId: 'system',
        event: 'onBoot',
        label: 'Home Servo 90°',
        fromState: 'BOOT',
        targetState: 'READY',
        guardExpr: '',
        blocks: [
          { id: 'jb1', kind: 'define_var', name: 'angle', value: '90' },
          { id: 'jb2', kind: 'emit', value: 'angle' },
        ],
      },
      {
        id: 'fnk_joy_center',
        widgetId: 'btn_center',
        event: 'onClick',
        label: 'SW Click Center',
        fromState: 'READY',
        targetState: 'AIMING',
        guardExpr: '',
        blocks: [
          { id: 'jc1', kind: 'math_op', name: 'angle', op: '/', argA: '180', argB: '2' },
          { id: 'jc2', kind: 'clamp_ban3', name: 'safe_deg', value: 'angle', argA: '0', argB: '180' },
          { id: 'jc3', kind: 'set_widget', targetWidgetId: 'angle_lcd', value: 'safe_deg' },
          { id: 'jc4', kind: 'db_put', entityType: 'servo', entityId: 'sg90', attr: 'angle_deg', value: '90' },
          { id: 'jc5', kind: 'emit', value: 'safe_deg' },
        ],
      },
    ],
  },
  {
    id: 'fnk_ch13_shift_7seg',
    chapter: 'Ch 13–15',
    title: '74HC595 + 7-Segment Counter',
    category: 'displays',
    difficulty: 'Intermediate',
    summary: 'Clock 8-bit segment patterns over 3 GPIOs using the 74HC595 shift register to drive the 7-segment display.',
    partIds: ['esp32s3_cam', 'shift_74hc595', 'seg7_display', 'push_button', 'resistor_220', 'breadboard'],
    wiring: [
      { part: '74HC595 DS (Data)', pin: 14, mode: 'OUTPUT', note: 'Serial bit stream' },
      { part: '74HC595 STCP (Latch)', pin: 21, mode: 'OUTPUT', note: 'Commits byte' },
      { part: '74HC595 SHCP (Clock)', pin: 47, mode: 'OUTPUT', note: 'Shift clock edge' },
      { part: 'Count Button', pin: 42, mode: 'INPUT_PULLUP', note: 'Increments digit' },
    ],
    datasetId: 'calc_history',
    docsPath: 'docs/tutorials/ch13-15-74hc595-7seg',
    headerTitle: 'Ch 13–15 7-Seg',
    widgets: [
      { id: 'title', qtClass: 'QLabel', label: 'Project', value: 'Ch 13 · 74HC595 7-Seg', action: '', color: 'slate' },
      { id: 'digit_lcd', qtClass: 'QLCDNumber', label: 'Digit', value: '7', action: '(emit 7)', color: 'amber' },
      { id: 'btn_inc', qtClass: 'QPushButton', label: 'Shift +1', value: '', action: '(+ 6 1)', color: 'sky' },
    ],
    handlers: [
      {
        id: 'fnk_seg_boot',
        widgetId: 'system',
        event: 'onBoot',
        label: 'Latch Zero (0x3F)',
        fromState: 'BOOT',
        targetState: 'COUNTING',
        guardExpr: '',
        blocks: [
          { id: 'sb1', kind: 'define_var', name: 'digit', value: '0' },
          { id: 'sb2', kind: 'emit', value: 'digit' },
        ],
      },
      {
        id: 'fnk_seg_inc',
        widgetId: 'btn_inc',
        event: 'onClick',
        label: 'Shift Next Digit',
        fromState: 'COUNTING',
        targetState: 'LATCHED',
        guardExpr: '',
        blocks: [
          { id: 'si1', kind: 'math_op', name: 'digit', op: '+', argA: '6', argB: '1' },
          { id: 'si2', kind: 'clamp_ban3', name: 'safe_d', value: 'digit', argA: '0', argB: '9' },
          { id: 'si3', kind: 'set_widget', targetWidgetId: 'digit_lcd', value: 'safe_d' },
          { id: 'si4', kind: 'db_put', entityType: 'seg7', entityId: 'd0', attr: 'digit', value: '7' },
          { id: 'si5', kind: 'emit', value: 'safe_d' },
        ],
      },
    ],
  },
  {
    id: 'fnk_ch16_motor_gate',
    chapter: 'Ch 16–17',
    title: 'L293D DC Motor & Servo Gate',
    category: 'actuators',
    difficulty: 'Intermediate',
    summary: 'Control DC motor speed and direction through the L293D H-bridge alongside a protective flyback diode and SG90 gate.',
    partIds: ['esp32s3_cam', 'dc_motor', 'motor_driver_l293d', 'servo_sg90', 'rectifier_diode', 'battery_cable'],
    wiring: [
      { part: 'L293D EN1 (PWM)', pin: 14, mode: 'LEDC PWM', note: 'Motor speed duty' },
      { part: 'L293D IN1', pin: 41, mode: 'OUTPUT', note: 'Forward logic' },
      { part: 'L293D IN2', pin: 42, mode: 'OUTPUT', note: 'Reverse logic' },
      { part: 'Gate Servo SIG', pin: 21, mode: 'LEDC 50Hz', note: 'Open 90° / Closed 0°' },
    ],
    datasetId: 'thermostat_log',
    docsPath: 'docs/tutorials/ch16-17-motor-servo',
    headerTitle: 'Ch 16–17 Gate',
    widgets: [
      { id: 'title', qtClass: 'QLabel', label: 'Project', value: 'Ch 16 · Motor & Gate', action: '', color: 'slate' },
      { id: 'rpm_lcd', qtClass: 'QLCDNumber', label: 'PWM', value: '180', action: '(emit 180)', color: 'rose' },
      { id: 'speed_bar', qtClass: 'QProgressBar', label: 'Drive', value: '70', action: '', color: 'amber' },
      { id: 'btn_open', qtClass: 'QPushButton', label: 'Open Gate', value: '', action: '(* 9 20)', color: 'emerald' },
    ],
    handlers: [
      {
        id: 'fnk_mot_boot',
        widgetId: 'system',
        event: 'onBoot',
        label: 'Safe Brake L293D',
        fromState: 'BOOT',
        targetState: 'CLOSED',
        guardExpr: '',
        blocks: [
          { id: 'mb1', kind: 'define_var', name: 'pwm', value: '0' },
          { id: 'mb2', kind: 'emit', value: 'pwm' },
        ],
      },
      {
        id: 'fnk_mot_open',
        widgetId: 'btn_open',
        event: 'onClick',
        label: 'Spin Forward + Gate',
        fromState: 'CLOSED',
        targetState: 'OPEN',
        guardExpr: '',
        blocks: [
          { id: 'mo1', kind: 'math_op', name: 'pwm', op: '*', argA: '9', argB: '20' },
          { id: 'mo2', kind: 'clamp_ban3', name: 'safe_pwm', value: 'pwm', argA: '0', argB: '255' },
          { id: 'mo3', kind: 'set_widget', targetWidgetId: 'rpm_lcd', value: 'safe_pwm' },
          { id: 'mo4', kind: 'db_put', entityType: 'motor', entityId: 'm1', attr: 'pwm', value: '180' },
          { id: 'mo5', kind: 'emit', value: 'safe_pwm' },
        ],
      },
    ],
  },
  {
    id: 'fnk_ch18_ultrasonic',
    chapter: 'Ch 18',
    title: 'HC-SR04 Ultrasonic Ranger',
    category: 'sensors',
    difficulty: 'Intermediate',
    summary: 'Ping the HC-SR04 sonar module, divide echo microseconds by 58 for cm, show proximity on the LED bar, and chime on alert.',
    partIds: ['esp32s3_cam', 'ultrasonic_hcsr04', 'lcd1602_i2c', 'active_buzzer', 'led_bar', 'resistor_1k', 'wires_ff'],
    wiring: [
      { part: 'HC-SR04 TRIG', pin: 14, mode: 'OUTPUT', note: '10µs sonar pulse' },
      { part: 'HC-SR04 ECHO', pin: 21, mode: 'INPUT', note: '1KΩ divider to 3.3V' },
      { part: 'LCD1602 SDA', pin: 41, mode: 'I2C SDA', note: 'Distance readout' },
      { part: 'LCD1602 SCL', pin: 42, mode: 'I2C SCL', note: '400 kHz clock' },
      { part: 'Alert Buzzer', pin: 48, mode: 'OUTPUT', note: 'Beeps < 15 cm' },
    ],
    datasetId: 'sensor_telemetry',
    docsPath: 'docs/tutorials/ch18-ultrasonic',
    headerTitle: 'Ch 18 Ultrasonic',
    widgets: [
      { id: 'title', qtClass: 'QLabel', label: 'Project', value: 'Ch 18 · HC-SR04 Sonar', action: '', color: 'slate' },
      { id: 'dist_lcd', qtClass: 'QLCDNumber', label: 'Dist cm', value: '42', action: '(/ 2436 58)', color: 'emerald' },
      { id: 'prox_bar', qtClass: 'QProgressBar', label: 'Range', value: '42', action: '', color: 'sky' },
      { id: 'btn_ping', qtClass: 'QPushButton', label: 'Ping Sonar', value: '', action: '(/ 2436 58)', color: 'sky' },
    ],
    handlers: [
      {
        id: 'fnk_us_boot',
        widgetId: 'system',
        event: 'onBoot',
        label: 'Arm HC-SR04',
        fromState: 'BOOT',
        targetState: 'IDLE',
        guardExpr: '',
        blocks: [
          { id: 'ub1', kind: 'define_var', name: 'dist_cm', value: '42' },
          { id: 'ub2', kind: 'emit', value: 'dist_cm' },
        ],
      },
      {
        id: 'fnk_us_ping',
        widgetId: 'btn_ping',
        event: 'onClick',
        label: 'Measure Echo -> cm',
        fromState: 'IDLE',
        targetState: 'PINGED',
        guardExpr: '',
        blocks: [
          { id: 'up1', kind: 'define_var', name: 'echo_us', value: '2436' },
          { id: 'up2', kind: 'math_op', name: 'dist_cm', op: '/', argA: 'echo_us', argB: '58' },
          { id: 'up3', kind: 'clamp_ban3', name: 'safe_cm', value: 'dist_cm', argA: '2', argB: '400' },
          { id: 'up4', kind: 'set_widget', targetWidgetId: 'dist_lcd', value: 'safe_cm' },
          { id: 'up5', kind: 'set_widget', targetWidgetId: 'prox_bar', value: 'safe_cm' },
          { id: 'up6', kind: 'db_put', entityType: 'sonar', entityId: 'sr04', attr: 'dist_cm', value: '42' },
          { id: 'up7', kind: 'emit', value: 'safe_cm' },
        ],
      },
    ],
  },
  {
    id: 'fnk_ch21_sd_6nf_logger',
    chapter: 'Ch 21',
    title: 'MicroSD 6NF Data Logger',
    category: 'comms',
    difficulty: 'Advanced',
    summary: 'Commit thermistor and sonar facts into the 1 GB microSD card using append-only 6NF temporal atoms over SDMMC.',
    partIds: ['esp32s3_cam', 'microsd_1gb', 'sd_reader', 'thermistor_ntc', 'lcd1602_i2c'],
    wiring: [
      { part: 'SDMMC CLK', pin: 39, mode: 'SDMMC_CLK', note: 'Onboard TF slot' },
      { part: 'SDMMC CMD', pin: 38, mode: 'SDMMC_CMD', note: 'Onboard TF slot' },
      { part: 'SDMMC D0', pin: 40, mode: 'SDMMC_D0', note: '1-bit SD mode' },
      { part: 'NTC Thermistor', pin: 1, mode: 'ADC1_CH0', note: 'Logged each epoch' },
    ],
    datasetId: 'thermostat_log',
    docsPath: 'docs/tutorials/ch21-sd-card',
    headerTitle: 'Ch 21 SD Logger',
    widgets: [
      { id: 'title', qtClass: 'QLabel', label: 'Project', value: 'Ch 21 · SD 6NF Logger', action: '', color: 'slate' },
      { id: 'rows_lcd', qtClass: 'QLCDNumber', label: 'Atoms', value: '12', action: '(+ 11 1)', color: 'emerald' },
      { id: 'sd_bar', qtClass: 'QProgressBar', label: 'Card KB', value: '24', action: '', color: 'sky' },
      { id: 'btn_log', qtClass: 'QPushButton', label: 'Flush 6NF', value: '', action: '(+ 11 1)', color: 'sky' },
    ],
    handlers: [
      {
        id: 'fnk_sd_boot',
        widgetId: 'system',
        event: 'onBoot',
        label: 'Mount 1GB SDMMC',
        fromState: 'BOOT',
        targetState: 'MOUNTED',
        guardExpr: '',
        blocks: [
          { id: 'sdb1', kind: 'define_var', name: 'atoms', value: '11' },
          { id: 'sdb2', kind: 'emit', value: 'atoms' },
        ],
      },
      {
        id: 'fnk_sd_flush',
        widgetId: 'btn_log',
        event: 'onClick',
        label: 'Append 6NF Epoch',
        fromState: 'MOUNTED',
        targetState: 'FLUSHED',
        guardExpr: '',
        blocks: [
          { id: 'sdf1', kind: 'math_op', name: 'atoms', op: '+', argA: '11', argB: '1' },
          { id: 'sdf2', kind: 'set_widget', targetWidgetId: 'rows_lcd', value: 'atoms' },
          { id: 'sdf3', kind: 'db_put', entityType: 'sdlog', entityId: 'card0', attr: 'atoms', value: '12' },
          { id: 'sdf4', kind: 'emit', value: 'atoms' },
        ],
      },
    ],
  },
  {
    id: 'fnk_ch22_cam_webserver',
    chapter: 'Ch 22',
    title: 'OV2640 Camera Web Stream',
    category: 'comms',
    difficulty: 'Advanced',
    summary: 'Initialize the onboard OV2640 camera module with Octal PSRAM buffers and stream frames alongside HTTP /fb0+1.',
    partIds: ['esp32s3_cam', 'camera_ov2640', 'usb_cable'],
    wiring: [
      { part: 'CAM VSYNC', pin: 6, mode: 'DVP Input', note: 'Onboard FPC ribbon' },
      { part: 'CAM HREF', pin: 7, mode: 'DVP Input', note: 'Onboard FPC ribbon' },
      { part: 'CAM PCLK', pin: 13, mode: 'DVP Input', note: 'Pixel clock' },
      { part: 'CAM XCLK', pin: 15, mode: '20MHz OUT', note: 'Sensor master clk' },
      { part: 'CAM SIOD (I2C)', pin: 4, mode: 'SCCB SDA', note: 'OV2640 config' },
      { part: 'CAM SIOC (I2C)', pin: 5, mode: 'SCCB SCL', note: 'OV2640 config' },
    ],
    datasetId: 'sensor_telemetry',
    docsPath: 'docs/tutorials/ch22-camera-webserver',
    headerTitle: 'Ch 22 Camera Web',
    widgets: [
      { id: 'title', qtClass: 'QLabel', label: 'Project', value: 'Ch 22 · OV2640 Stream', action: '', color: 'slate' },
      { id: 'fps_lcd', qtClass: 'QLCDNumber', label: 'FPS', value: '15', action: '(emit 15)', color: 'sky' },
      { id: 'cam_view', qtClass: 'QPixmap', label: 'OV2640', value: 'QVGA', action: '', color: 'violet' },
      { id: 'btn_snap', qtClass: 'QPushButton', label: 'Snap Frame', value: '', action: '(+ 14 1)', color: 'emerald' },
    ],
    handlers: [
      {
        id: 'fnk_cam_boot',
        widgetId: 'system',
        event: 'onBoot',
        label: 'Init OV2640 PSRAM',
        fromState: 'BOOT',
        targetState: 'STREAMING',
        guardExpr: '',
        blocks: [
          { id: 'cb1', kind: 'define_var', name: 'fps', value: '15' },
          { id: 'cb2', kind: 'emit', value: 'fps' },
        ],
      },
      {
        id: 'fnk_cam_snap',
        widgetId: 'btn_snap',
        event: 'onClick',
        label: 'Capture Snapshot',
        fromState: 'STREAMING',
        targetState: 'CAPTURED',
        guardExpr: '',
        blocks: [
          { id: 'cs1', kind: 'math_op', name: 'frames', op: '+', argA: '14', argB: '1' },
          { id: 'cs2', kind: 'set_widget', targetWidgetId: 'fps_lcd', value: 'frames' },
          { id: 'cs3', kind: 'db_put', entityType: 'cam', entityId: 'ov2640', attr: 'frames', value: '15' },
          { id: 'cs4', kind: 'emit', value: 'frames' },
        ],
      },
    ],
  },
];

export function getFreenovePartById(id: string): FreenovePart | undefined {
  return FREENOVE_PARTS.find((p) => p.id === id);
}

export function getFreenoveProjectById(id: string): FreenoveProject | undefined {
  return FREENOVE_PROJECTS.find((p) => p.id === id);
}

function layoutProjectWidgets(
  specs: WidgetSpec[],
  profile: Esp32DisplayProfile
): QtCanvasWidget[] {
  const meta = getEsp32Profile(profile);
  const w = meta.hasScreen ? meta.width : 240;
  const h = meta.hasScreen ? meta.height : 240;

  if (profile === 'ssd1306_128') {
    const rowCount = Math.max(1, Math.min(3, specs.length));
    const slotH = Math.floor((h - 6) / rowCount);
    return specs.slice(0, 3).map((spec, idx) =>
      clampWidgetToScreen(
        {
          id: spec.id,
          qtClass: spec.qtClass,
          label: spec.label,
          x: 4,
          y: 3 + idx * slotH,
          w: w - 8,
          h: Math.max(14, slotH - 3),
          action: spec.action,
          value: spec.value,
          color: spec.color,
        },
        w,
        h
      )
    );
  }

  const pad = 10;
  const gap = 8;
  const innerW = w - pad * 2;
  let y = pad;

  return specs.map((spec) => {
    let wh = 28;
    if (spec.qtClass === 'QLabel') wh = 20;
    else if (spec.qtClass === 'QLCDNumber') wh = 44;
    else if (spec.qtClass === 'QPixmap') wh = 54;
    else if (spec.qtClass === 'QProgressBar') wh = 20;
    else if (spec.qtClass === 'QLineEdit') wh = 28;
    else if (spec.qtClass === 'QSlider') wh = 26;
    else if (spec.qtClass === 'QCheckBox') wh = 22;
    else if (spec.qtClass === 'QPushButton') wh = 30;

    if (y + wh > h - 8) {
      wh = Math.max(16, h - 8 - y);
    }

    const widget = clampWidgetToScreen(
      {
        id: spec.id,
        qtClass: spec.qtClass,
        label: spec.label,
        x: pad,
        y,
        w: innerW,
        h: wh,
        action: spec.action,
        value: spec.value,
        color: spec.color,
      },
      w,
      h
    );
    y = Math.min(h - 24, y + wh + gap);
    return widget;
  });
}

function macroName(raw: string): string {
  return (
    raw
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'SIGNAL'
  );
}

export function generateFreenoveHeader(projectId?: string): string {
  const project = projectId ? getFreenoveProjectById(projectId) : undefined;
  const headerLines = [
    '// Freenove ESP32-S3 Starter Kit (FNK0082 / FNK0083) Pin & Sensor Map',
    `// Docs: ${FREENOVE_MEDIA_ASSETS.docsUrl}`,
    '// Reserved pins avoided: USB (19, 20), Flash (26-32), Octal PSRAM (33-37)',
    '#pragma once',
    '#include <cstdint>',
    '',
    `static constexpr uint16_t FN_KIT_PART_TYPES = ${FREENOVE_PARTS.length}u;`,
    `static constexpr uint16_t FN_KIT_PROJECT_COUNT = ${FREENOVE_PROJECTS.length}u;`,
    '',
  ];

  if (project) {
    headerLines.push(`// Active Project: ${project.chapter} — ${project.title}`);
    headerLines.push(`#define FN_PROJECT_ID   "${project.id}"`);
    headerLines.push(`#define FN_PROJECT_NAME "${project.title}"`);
    headerLines.push(`#define FN_DATASET_ID   "${project.datasetId}"`);
    headerLines.push('');
    for (const row of project.wiring) {
      headerLines.push(
        `#define FN_PIN_${macroName(row.part)} ${row.pin} // ${row.mode} — ${row.note}`
      );
    }
    headerLines.push('');
  } else {
    headerLines.push('// Default Freenove ESP32-S3 Kit Safe GPIO Suggestions');
    headerLines.push('#define FN_PIN_LED_RED      2');
    headerLines.push('#define FN_PIN_LED_GREEN    3');
    headerLines.push('#define FN_PIN_BUTTON       14');
    headerLines.push('#define FN_PIN_TRIG         14');
    headerLines.push('#define FN_PIN_ECHO         21');
    headerLines.push('#define FN_PIN_I2C_SDA      41');
    headerLines.push('#define FN_PIN_I2C_SCL      42');
    headerLines.push('#define FN_PIN_SERVO_SG90   21');
    headerLines.push('#define FN_PIN_ADC_SENSOR   1');
    headerLines.push('');
  }

  return headerLines.join('\n');
}

export interface FreenoveProjectBundle {
  project: FreenoveProject;
  appName: string;
  widgets: QtCanvasWidget[];
  handlers: QtLispHandler[];
  lispCode: string;
  asmCode: string;
  cppLayout: string;
  datasetId: string;
  headerCpp: string;
}

export function buildFreenoveProjectBundle(
  projectId: string,
  profile: Esp32DisplayProfile
): FreenoveProjectBundle {
  const project = getFreenoveProjectById(projectId) ?? FREENOVE_PROJECTS[0];
  const widgets = layoutProjectWidgets(project.widgets, profile);
  const generated = generateWysiwygCode(widgets, project.title, profile);

  const handlers: QtLispHandler[] = project.handlers.map((h) => ({
    ...h,
    blocks: h.blocks.map((b) => ({ ...b })),
  }));

  // Verify primary handler compiles cleanly (surfaced via unit tests)
  const firstActionHandler = handlers.find((h) => h.event === 'onClick') ?? handlers[0];
  if (firstActionHandler) {
    compileAndTestHandler(firstActionHandler);
  }

  return {
    project,
    appName: project.title,
    widgets,
    handlers,
    lispCode: generated.lisp,
    asmCode: generated.asm,
    cppLayout: generated.cpp,
    datasetId: project.datasetId,
    headerCpp: generateFreenoveHeader(project.id),
  };
}

