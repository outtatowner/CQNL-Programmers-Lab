/**
 * Extended Zero-Moc Qt<T> Toolkit — Cross-Platform Compatibility Layer
 *
 * Extends the Qt<T> element catalog to all standard mocless Qt widgets,
 * inputs, containers, layouts, and chrome/feedback elements, and emits
 * a header-only C++17 parity layer (`src/qt_mocless_all.h`) supporting:
 *   - ESP32-S3 (ST7789 240x240, ILI9341 320x240, SSD1306 128x64, Headless USB CDC)
 *   - Desktop C++17 (`HAS_REAL_QT6` / `QT6_MOCLESS_PARITY_C++17` / `HEADER_ONLY_MOCLESS_C++17`)
 *   - Mobile Web Touch / Responsive viewport
 *   - Web Canvas / WASM framebuffer (`/dev/fb1`)
 *
 * Uses `hwa` signal dispatch (never collides with Qt's `slots` macro).
 */

import type { Esp32DisplayProfile } from './esp32s3';

export type QtElementCategory = 'display' | 'input' | 'view' | 'container' | 'chrome' | 'hardware' | 'network';

export type QtPlatformTargetId =
  | 'esp32_st7789'
  | 'esp32_ili9341'
  | 'esp32_ssd1306'
  | 'esp32_gc9a01'
  | 'esp32_sh8601'
  | 'esp32_headless'
  | 'desktop_qt6'
  | 'desktop_mocless'
  | 'mobile_web'
  | 'wasm_canvas';

export interface QtPlatformTarget {
  id: QtPlatformTargetId;
  label: string;
  shortLabel: string;
  backendMacro: string;
  width: number;
  height: number;
  bpp: number;
  requiresMoc: false;
  supportsTouch: boolean;
  supportsExceptions: boolean;
  runtimeNotes: string;
}

export const QT_PLATFORM_TARGETS: ReadonlyArray<QtPlatformTarget> = [
  {
    id: 'esp32_st7789',
    label: 'ESP32-S3 · ST7789 (240×240)',
    shortLabel: 'ST7789',
    backendMacro: 'ESP32S3_SPI_DMA_FB1',
    width: 240,
    height: 240,
    bpp: 16,
    requiresMoc: false,
    supportsTouch: false,
    supportsExceptions: false,
    runtimeNotes: '16-row Strip DMA RGB565 over SPI2_HOST',
  },
  {
    id: 'esp32_ili9341',
    label: 'ESP32-S3 · ILI9341 (320×240)',
    shortLabel: 'ILI9341',
    backendMacro: 'ESP32S3_SPI_DMA_FB1',
    width: 320,
    height: 240,
    bpp: 16,
    requiresMoc: false,
    supportsTouch: true,
    supportsExceptions: false,
    runtimeNotes: 'Landscape RGB565 with optional XPT2046 touch',
  },
  {
    id: 'esp32_ssd1306',
    label: 'ESP32 · SSD1306 (128×64)',
    shortLabel: 'SSD1306',
    backendMacro: 'ESP32S3_OLED_1BPP_FB1',
    width: 128,
    height: 64,
    bpp: 1,
    requiresMoc: false,
    supportsTouch: false,
    supportsExceptions: false,
    runtimeNotes: '1bpp paged monochrome framebuffer (1 KB)',
  },
  {
    id: 'esp32_gc9a01',
    label: 'ESP32 · GC9A01 (240×240 Round)',
    shortLabel: 'GC9A01 Ø',
    backendMacro: 'ESP32_GC9A01_ROUND_FB1',
    width: 240,
    height: 240,
    bpp: 16,
    requiresMoc: false,
    supportsTouch: false,
    supportsExceptions: false,
    runtimeNotes: 'Circular 240px RGB565 SPI watch/gauge bezel',
  },
  {
    id: 'esp32_sh8601',
    label: 'ESP32 · SH8601 (466×466 AMOLED)',
    shortLabel: 'SH8601 Ø',
    backendMacro: 'ESP32_SH8601_AMOLED_FB1',
    width: 466,
    height: 466,
    bpp: 16,
    requiresMoc: false,
    supportsTouch: true,
    supportsExceptions: false,
    runtimeNotes: 'High-DPI round QSPI AMOLED with 16-row Strip DMA',
  },
  {
    id: 'esp32_headless',
    label: 'ESP32 · Headless USB CDC',
    shortLabel: 'Headless',
    backendMacro: 'USB_CDC_HEADLESS',
    width: 240,
    height: 240,
    bpp: 0,
    requiresMoc: false,
    supportsTouch: false,
    supportsExceptions: false,
    runtimeNotes: 'Virtual DOM tree serialized over USB CDC / HTTP JSON',
  },
  {
    id: 'desktop_qt6',
    label: 'Desktop · Native Qt6 Parity',
    shortLabel: 'Desktop Qt6',
    backendMacro: 'HAS_REAL_QT6',
    width: 480,
    height: 320,
    bpp: 32,
    requiresMoc: false,
    supportsTouch: false,
    supportsExceptions: true,
    runtimeNotes: 'Direct QWidget template mapping with zero Q_OBJECT / moc',
  },
  {
    id: 'desktop_mocless',
    label: 'Desktop · Header-Only C++17',
    shortLabel: 'POSIX C++17',
    backendMacro: 'HEADER_ONLY_MOCLESS_C++17',
    width: 480,
    height: 320,
    bpp: 32,
    requiresMoc: false,
    supportsTouch: false,
    supportsExceptions: true,
    runtimeNotes: 'Zero-dependency Linux/macOS/Windows C++17 header',
  },
  {
    id: 'mobile_web',
    label: 'Mobile · Responsive Touch',
    shortLabel: 'Mobile',
    backendMacro: 'MOBILE_TOUCH_FB1',
    width: 320,
    height: 480,
    bpp: 32,
    requiresMoc: false,
    supportsTouch: true,
    supportsExceptions: false,
    runtimeNotes: 'Touch-friendly scaled layout on iOS/Android browsers',
  },
  {
    id: 'wasm_canvas',
    label: 'Web / WASM · /dev/fb1 Canvas',
    shortLabel: 'WASM',
    backendMacro: 'WEB_CANVAS_FB1',
    width: 320,
    height: 240,
    bpp: 32,
    requiresMoc: false,
    supportsTouch: true,
    supportsExceptions: false,
    runtimeNotes: 'Identical widget coordinates blitted via Canvas2D',
  },
];

export function profileToPlatformTarget(profile: Esp32DisplayProfile): QtPlatformTargetId {
  if (profile === 'ili9341_320') return 'esp32_ili9341';
  if (profile === 'ssd1306_128') return 'esp32_ssd1306';
  if (profile === 'gc9a01_240') return 'esp32_gc9a01';
  if (profile === 'sh8601_466') return 'esp32_sh8601';
  if (profile === 'headless') return 'esp32_headless';
  return 'esp32_st7789';
}

export function getPlatformTarget(id: QtPlatformTargetId): QtPlatformTarget {
  return QT_PLATFORM_TARGETS.find((p) => p.id === id) ?? QT_PLATFORM_TARGETS[0];
}

export interface MoclessCompatEntry {
  qtClass: string;
  category: QtElementCategory;
  cppStruct: string;
  lispKind: 'label' | 'display' | 'button' | 'slider' | 'toggle';
  hwaSignal: string;
  byteFootprint: number;
  esp32Ready: boolean;
  desktopReady: boolean;
  mobileReady: boolean;
  wasmReady: boolean;
  headlessSummary: string;
}

export const QT_MOCLESS_COMPAT_MATRIX: ReadonlyArray<MoclessCompatEntry> = [
  // Display (5)
  { qtClass: 'QLabel', category: 'display', cppStruct: 'QLabelT', lispKind: 'label', hwaSignal: 'onText', byteFootprint: 40, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Prints caption line' },
  { qtClass: 'QLineEdit', category: 'display', cppStruct: 'QLineEditT', lispKind: 'display', hwaSignal: 'onEdit', byteFootprint: 56, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Reads/writes single line' },
  { qtClass: 'QLCDNumber', category: 'display', cppStruct: 'QLCDNumberT', lispKind: 'display', hwaSignal: 'onValue', byteFootprint: 48, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Emits numeric value' },
  { qtClass: 'QProgressBar', category: 'display', cppStruct: 'QProgressBarT', lispKind: 'display', hwaSignal: 'onPercent', byteFootprint: 44, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Renders ASCII bar' },
  { qtClass: 'QFrame', category: 'display', cppStruct: 'QFrameT', lispKind: 'label', hwaSignal: 'onPaint', byteFootprint: 36, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Logical divider rule' },
  { qtClass: 'QPixmap', category: 'display', cppStruct: 'QPixmapT', lispKind: 'display', hwaSignal: 'onFrame', byteFootprint: 64, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'CRC32 frame digest' },

  // Input (11)
  { qtClass: 'QPushButton', category: 'input', cppStruct: 'QPushButtonT', lispKind: 'button', hwaSignal: 'onClick', byteFootprint: 48, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Triggers via serial cmd' },
  { qtClass: 'QToolButton', category: 'input', cppStruct: 'QToolButtonT', lispKind: 'button', hwaSignal: 'onTrigger', byteFootprint: 44, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Compact action cmd' },
  { qtClass: 'QCheckBox', category: 'input', cppStruct: 'QCheckBoxT', lispKind: 'toggle', hwaSignal: 'onToggle', byteFootprint: 40, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Boolean [x]/[ ] flag' },
  { qtClass: 'QRadioButton', category: 'input', cppStruct: 'QRadioButtonT', lispKind: 'toggle', hwaSignal: 'onSelect', byteFootprint: 44, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Exclusive mode flag' },
  { qtClass: 'QSlider', category: 'input', cppStruct: 'QSliderT', lispKind: 'slider', hwaSignal: 'onSlide', byteFootprint: 52, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'BAN3-clamped integer' },
  { qtClass: 'QDial', category: 'input', cppStruct: 'QDialT', lispKind: 'slider', hwaSignal: 'onRotate', byteFootprint: 52, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Rotary setpoint angle' },
  { qtClass: 'QSpinBox', category: 'input', cppStruct: 'QSpinBoxT', lispKind: 'slider', hwaSignal: 'onStep', byteFootprint: 48, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Stepped int value' },
  { qtClass: 'QDoubleSpinBox', category: 'input', cppStruct: 'QDoubleSpinBoxT', lispKind: 'slider', hwaSignal: 'onFixed', byteFootprint: 52, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Q16.16 fixed scalar' },
  { qtClass: 'QComboBox', category: 'input', cppStruct: 'QComboBoxT', lispKind: 'toggle', hwaSignal: 'onChoose', byteFootprint: 60, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Enumerated option' },
  { qtClass: 'QTextEdit', category: 'input', cppStruct: 'QTextEditT', lispKind: 'display', hwaSignal: 'onBuffer', byteFootprint: 72, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Multi-line log buffer' },
  { qtClass: 'QDateTimeEdit', category: 'input', cppStruct: 'QDateTimeEditT', lispKind: 'display', hwaSignal: 'onEpoch', byteFootprint: 56, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Epoch / timer stamp' },

  // Containers & Layouts (10)
  { qtClass: 'QGroupBox', category: 'container', cppStruct: 'QGroupBoxT', lispKind: 'label', hwaSignal: 'onGroup', byteFootprint: 44, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Named section header' },
  { qtClass: 'QTabWidget', category: 'container', cppStruct: 'QTabWidgetT', lispKind: 'toggle', hwaSignal: 'onTab', byteFootprint: 64, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Active view selector' },
  { qtClass: 'QScrollArea', category: 'container', cppStruct: 'QScrollAreaT', lispKind: 'display', hwaSignal: 'onScroll', byteFootprint: 48, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Paged list viewport' },
  { qtClass: 'QSplitter', category: 'container', cppStruct: 'QSplitterT', lispKind: 'label', hwaSignal: 'onSplit', byteFootprint: 44, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Pane ratio divider' },
  { qtClass: 'QStackedWidget', category: 'container', cppStruct: 'QStackedWidgetT', lispKind: 'toggle', hwaSignal: 'onIndex', byteFootprint: 52, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Active card index' },
  { qtClass: 'QListWidget', category: 'view', cppStruct: 'QListWidgetT', lispKind: 'display', hwaSignal: 'onRow', byteFootprint: 68, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Numbered rows list' },
  { qtClass: 'QTableWidget', category: 'view', cppStruct: 'QTableWidgetT', lispKind: 'display', hwaSignal: 'onCell', byteFootprint: 80, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'CSV matrix printout' },
  { qtClass: 'QVBoxLayout', category: 'container', cppStruct: 'QVBoxLayoutT', lispKind: 'label', hwaSignal: 'onLayout', byteFootprint: 32, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Vertical flow group' },
  { qtClass: 'QHBoxLayout', category: 'container', cppStruct: 'QHBoxLayoutT', lispKind: 'label', hwaSignal: 'onLayout', byteFootprint: 32, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Horizontal flow group' },
  { qtClass: 'QGridLayout', category: 'container', cppStruct: 'QGridLayoutT', lispKind: 'label', hwaSignal: 'onLayout', byteFootprint: 36, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: '2D grid slot layout' },

  // Chrome & Feedback (5)
  { qtClass: 'QStatusBar', category: 'chrome', cppStruct: 'QStatusBarT', lispKind: 'label', hwaSignal: 'onStatus', byteFootprint: 40, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Footer status line' },
  { qtClass: 'QMenuBar', category: 'chrome', cppStruct: 'QMenuBarT', lispKind: 'button', hwaSignal: 'onMenu', byteFootprint: 48, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Command menu list' },
  { qtClass: 'QToolBar', category: 'chrome', cppStruct: 'QToolBarT', lispKind: 'button', hwaSignal: 'onAction', byteFootprint: 48, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Quick action strip' },
  { qtClass: 'QDialog', category: 'chrome', cppStruct: 'QDialogT', lispKind: 'label', hwaSignal: 'onAccept', byteFootprint: 56, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Prompt overlay box' },
  { qtClass: 'QMessageBox', category: 'chrome', cppStruct: 'QMessageBoxT', lispKind: 'button', hwaSignal: 'onConfirm', byteFootprint: 52, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Alert banner confirm' },

  // Hardware: Sensors, Displays, Actuators, Audio & ICs (18)
  { qtClass: 'QUltrasonicSensor', category: 'hardware', cppStruct: 'QUltrasonicSensorT', lispKind: 'display', hwaSignal: 'onEcho', byteFootprint: 64, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'HC-SR04 sonar cm' },
  { qtClass: 'QThermistorSensor', category: 'hardware', cppStruct: 'QThermistorSensorT', lispKind: 'display', hwaSignal: 'onTemp', byteFootprint: 56, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'NTC ADC1 temp C' },
  { qtClass: 'QPhotoresistorSensor', category: 'hardware', cppStruct: 'QPhotoresistorSensorT', lispKind: 'display', hwaSignal: 'onLux', byteFootprint: 56, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'LDR ADC1 light level' },
  { qtClass: 'QJoystickInput', category: 'hardware', cppStruct: 'QJoystickInputT', lispKind: 'slider', hwaSignal: 'onAxis', byteFootprint: 72, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: '2-axis ADC1 + SW' },
  { qtClass: 'QPotentiometerDial', category: 'hardware', cppStruct: 'QPotentiometerDialT', lispKind: 'slider', hwaSignal: 'onTrim', byteFootprint: 56, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: '10K rotary ADC1' },
  { qtClass: 'QHardwareButton', category: 'hardware', cppStruct: 'QHardwareButtonT', lispKind: 'button', hwaSignal: 'onPress', byteFootprint: 44, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'INPUT_PULLUP switch' },
  { qtClass: 'QLcd1602Display', category: 'hardware', cppStruct: 'QLcd1602DisplayT', lispKind: 'display', hwaSignal: 'onPrint', byteFootprint: 88, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'I2C 0x27 2x16 chars' },
  { qtClass: 'QSevenSegDisplay', category: 'hardware', cppStruct: 'QSevenSegDisplayT', lispKind: 'display', hwaSignal: 'onDigit', byteFootprint: 52, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: '7-segment LED digit' },
  { qtClass: 'QLedBarGraph', category: 'hardware', cppStruct: 'QLedBarGraphT', lispKind: 'display', hwaSignal: 'onLevel', byteFootprint: 64, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: '10-seg LED array' },
  { qtClass: 'QRgbLedIndicator', category: 'hardware', cppStruct: 'QRgbLedIndicatorT', lispKind: 'display', hwaSignal: 'onColor', byteFootprint: 56, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: '3x LEDC PWM RGB' },
  { qtClass: 'QStatusLed', category: 'hardware', cppStruct: 'QStatusLedT', lispKind: 'toggle', hwaSignal: 'onGate', byteFootprint: 40, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'GPIO indicator LED' },
  { qtClass: 'QSpiTftDisplay', category: 'hardware', cppStruct: 'QSpiTftDisplayT', lispKind: 'display', hwaSignal: 'onBlit', byteFootprint: 96, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'ST7789/ILI9341 TFT' },
  { qtClass: 'QOled128x64Display', category: 'hardware', cppStruct: 'QOled128x64DisplayT', lispKind: 'display', hwaSignal: 'onPage', byteFootprint: 80, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'SSD1306 1bpp OLED' },
  { qtClass: 'QServoGauge', category: 'hardware', cppStruct: 'QServoGaugeT', lispKind: 'slider', hwaSignal: 'onAngle', byteFootprint: 60, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'SG90 50Hz PWM deg' },
  { qtClass: 'QDcMotorDrive', category: 'hardware', cppStruct: 'QDcMotorDriveT', lispKind: 'slider', hwaSignal: 'onDrive', byteFootprint: 68, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'L293D H-bridge PWM' },
  { qtClass: 'QBuzzerOutput', category: 'hardware', cppStruct: 'QBuzzerOutputT', lispKind: 'button', hwaSignal: 'onTone', byteFootprint: 52, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Buzzer/Speaker Hz' },
  { qtClass: 'QShiftReg74hc595', category: 'hardware', cppStruct: 'QShiftReg74hc595T', lispKind: 'display', hwaSignal: 'onLatch', byteFootprint: 56, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: '74HC595 8-bit latch' },
  { qtClass: 'QCameraModule', category: 'hardware', cppStruct: 'QCameraModuleT', lispKind: 'display', hwaSignal: 'onCapture', byteFootprint: 96, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'OV2640/SDMMC module' },

  // Networking: Wi-Fi, HTTP, WebSocket, MQTT, BLE GATT, Mesh / Thread (6)
  { qtClass: 'QWiFiClient', category: 'network', cppStruct: 'QWiFiClientT', lispKind: 'toggle', hwaSignal: 'onWifi', byteFootprint: 80, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Wi-Fi STA/AP radio link' },
  { qtClass: 'QHttpRequest', category: 'network', cppStruct: 'QHttpRequestT', lispKind: 'button', hwaSignal: 'onResponse', byteFootprint: 88, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'REST GET/POST client' },
  { qtClass: 'QWebSocket', category: 'network', cppStruct: 'QWebSocketT', lispKind: 'display', hwaSignal: 'onFrame', byteFootprint: 92, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Full-duplex WS stream' },
  { qtClass: 'QMqttClient', category: 'network', cppStruct: 'QMqttClientT', lispKind: 'display', hwaSignal: 'onTopic', byteFootprint: 96, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'MQTT pub/sub telemetry' },
  { qtClass: 'QBleGatt', category: 'network', cppStruct: 'QBleGattT', lispKind: 'toggle', hwaSignal: 'onNotify', byteFootprint: 84, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'BLE 5 GATT notify' },
  { qtClass: 'QMeshPeer', category: 'network', cppStruct: 'QMeshPeerT', lispKind: 'button', hwaSignal: 'onPeerRx', byteFootprint: 76, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'ESP-NOW / Thread peer' },

  // Extended ESP32 Ecosystem (22)
  { qtClass: 'QDhtSensor', category: 'hardware', cppStruct: 'QDhtSensorT', lispKind: 'display', hwaSignal: 'onDht', byteFootprint: 56, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'DHT11/22 temp+RH' },
  { qtClass: 'QEnvI2cSensor', category: 'hardware', cppStruct: 'QEnvI2cSensorT', lispKind: 'display', hwaSignal: 'onEnv', byteFootprint: 68, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'BME/BMP/SHT I2C' },
  { qtClass: 'QAirQualitySensor', category: 'hardware', cppStruct: 'QAirQualitySensorT', lispKind: 'display', hwaSignal: 'onAir', byteFootprint: 68, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'SGP30/ENS160/CCS811' },
  { qtClass: 'QGasAnalogSensor', category: 'hardware', cppStruct: 'QGasAnalogSensorT', lispKind: 'display', hwaSignal: 'onGas', byteFootprint: 52, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'MQ-2/MQ-135 ADC' },
  { qtClass: 'QSoilMoistureSensor', category: 'hardware', cppStruct: 'QSoilMoistureSensorT', lispKind: 'display', hwaSignal: 'onMoisture', byteFootprint: 52, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Soil/water ADC %' },
  { qtClass: 'QImuSensor', category: 'hardware', cppStruct: 'QImuSensorT', lispKind: 'display', hwaSignal: 'onImu', byteFootprint: 76, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'MPU6050/ICM/BNO IMU' },
  { qtClass: 'QTofRangeSensor', category: 'hardware', cppStruct: 'QTofRangeSensorT', lispKind: 'display', hwaSignal: 'onRange', byteFootprint: 60, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'VL53L0X/1X laser mm' },
  { qtClass: 'QPresenceSensor', category: 'hardware', cppStruct: 'QPresenceSensorT', lispKind: 'toggle', hwaSignal: 'onPresence', byteFootprint: 48, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'PIR / LD2410 radar' },
  { qtClass: 'QRotaryEncoder', category: 'hardware', cppStruct: 'QRotaryEncoderT', lispKind: 'slider', hwaSignal: 'onDetent', byteFootprint: 56, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'EC11 quad + push' },
  { qtClass: 'QTouchPadSensor', category: 'hardware', cppStruct: 'QTouchPadSensorT', lispKind: 'button', hwaSignal: 'onCapTouch', byteFootprint: 44, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'ESP32 cap touch pad' },
  { qtClass: 'QHallSensor', category: 'hardware', cppStruct: 'QHallSensorT', lispKind: 'display', hwaSignal: 'onHall', byteFootprint: 48, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Hall magnetic field' },
  { qtClass: 'QGpsGnssSensor', category: 'hardware', cppStruct: 'QGpsGnssSensorT', lispKind: 'display', hwaSignal: 'onNmea', byteFootprint: 88, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'NEO-6M UART NMEA' },
  { qtClass: 'QLuxI2cSensor', category: 'hardware', cppStruct: 'QLuxI2cSensorT', lispKind: 'display', hwaSignal: 'onLux', byteFootprint: 56, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'BH1750 I2C lux' },
  { qtClass: 'QColorSensor', category: 'hardware', cppStruct: 'QColorSensorT', lispKind: 'display', hwaSignal: 'onRgb', byteFootprint: 60, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'TCS34725 RGB color' },
  { qtClass: 'QPowerMonitor', category: 'hardware', cppStruct: 'QPowerMonitorT', lispKind: 'display', hwaSignal: 'onPower', byteFootprint: 68, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'INA219/226 V/I/mW' },
  { qtClass: 'QAdc16Sensor', category: 'hardware', cppStruct: 'QAdc16SensorT', lispKind: 'display', hwaSignal: 'onSample', byteFootprint: 60, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'ADS1115 16-bit I2C' },
  { qtClass: 'QLoadCellSensor', category: 'hardware', cppStruct: 'QLoadCellSensorT', lispKind: 'display', hwaSignal: 'onWeight', byteFootprint: 60, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'HX711 load cell g' },
  { qtClass: 'QEPaperDisplay', category: 'hardware', cppStruct: 'QEPaperDisplayT', lispKind: 'display', hwaSignal: 'onEpdFlush', byteFootprint: 96, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'GxEPD2 e-Paper SPI' },
  { qtClass: 'QNeoPixelMatrix', category: 'hardware', cppStruct: 'QNeoPixelMatrixT', lispKind: 'display', hwaSignal: 'onPixel', byteFootprint: 64, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'WS2812B LED matrix' },
  { qtClass: 'QMax7219Matrix', category: 'hardware', cppStruct: 'QMax7219MatrixT', lispKind: 'display', hwaSignal: 'onMatrix', byteFootprint: 60, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'MAX7219 8x8 SPI' },
  { qtClass: 'QTm1637Display', category: 'hardware', cppStruct: 'QTm1637DisplayT', lispKind: 'display', hwaSignal: 'onDigits', byteFootprint: 52, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'TM1637 4-digit 7seg' },
  { qtClass: 'QTouchController', category: 'hardware', cppStruct: 'QTouchControllerT', lispKind: 'button', hwaSignal: 'onPointer', byteFootprint: 64, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'XPT2046/FT6336/GT911' },

  // Extended Qt-Compatible Inputs (15)
  { qtClass: 'QCommandLinkButton', category: 'input', cppStruct: 'QCommandLinkButtonT', lispKind: 'button', hwaSignal: 'onCommand', byteFootprint: 56, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Command link action' },
  { qtClass: 'QDialogButtonBox', category: 'input', cppStruct: 'QDialogButtonBoxT', lispKind: 'button', hwaSignal: 'onDialogBtn', byteFootprint: 52, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'OK/Cancel/Apply enum' },
  { qtClass: 'QButtonGroup', category: 'input', cppStruct: 'QButtonGroupT', lispKind: 'toggle', hwaSignal: 'onChoice', byteFootprint: 52, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Exclusive button group' },
  { qtClass: 'QToggleSwitch', category: 'input', cppStruct: 'QToggleSwitchT', lispKind: 'toggle', hwaSignal: 'onSwitch', byteFootprint: 40, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Binary toggle switch' },
  { qtClass: 'QPlainTextEdit', category: 'input', cppStruct: 'QPlainTextEditT', lispKind: 'display', hwaSignal: 'onPlainText', byteFootprint: 72, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Plain monospace buffer' },
  { qtClass: 'QFontComboBox', category: 'input', cppStruct: 'QFontComboBoxT', lispKind: 'toggle', hwaSignal: 'onFont', byteFootprint: 56, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Font family enum' },
  { qtClass: 'QKeySequenceEdit', category: 'input', cppStruct: 'QKeySequenceEditT', lispKind: 'display', hwaSignal: 'onKeySeq', byteFootprint: 52, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Key shortcut capture' },
  { qtClass: 'QScrollBar', category: 'input', cppStruct: 'QScrollBarT', lispKind: 'slider', hwaSignal: 'onScrollPos', byteFootprint: 44, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Ratio scroll bar' },
  { qtClass: 'QTimeEdit', category: 'input', cppStruct: 'QTimeEditT', lispKind: 'display', hwaSignal: 'onTime', byteFootprint: 48, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'HH:MM:SS time input' },
  { qtClass: 'QDateEdit', category: 'input', cppStruct: 'QDateEditT', lispKind: 'display', hwaSignal: 'onDate', byteFootprint: 48, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'YYYY-MM-DD date input' },
  { qtClass: 'QCalendarWidget', category: 'input', cppStruct: 'QCalendarWidgetT', lispKind: 'display', hwaSignal: 'onCalendar', byteFootprint: 72, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Mini month calendar' },
  { qtClass: 'QColorPicker', category: 'input', cppStruct: 'QColorPickerT', lispKind: 'slider', hwaSignal: 'onColorPick', byteFootprint: 52, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'RGB565/24-bit color int' },
  { qtClass: 'QInputDialog', category: 'input', cppStruct: 'QInputDialogT', lispKind: 'display', hwaSignal: 'onPromptText', byteFootprint: 60, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Inline modal prompt' },
  { qtClass: 'QFileDialog', category: 'input', cppStruct: 'QFileDialogT', lispKind: 'display', hwaSignal: 'onFilePath', byteFootprint: 68, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'LittleFS/SD file path' },
  { qtClass: 'QTouchArea', category: 'input', cppStruct: 'QTouchAreaT', lispKind: 'button', hwaSignal: 'onTouchXY', byteFootprint: 56, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Pointer (x,y) touch zone' },

  // Extended Qt-Compatible Displays & Chrome (8)
  { qtClass: 'QTextBrowser', category: 'display', cppStruct: 'QTextBrowserT', lispKind: 'display', hwaSignal: 'onAnchor', byteFootprint: 72, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Read-only rich text' },
  { qtClass: 'QGraphicsView', category: 'display', cppStruct: 'QGraphicsViewT', lispKind: 'display', hwaSignal: 'onScene', byteFootprint: 80, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Static 2D vector scene' },
  { qtClass: 'QChartView', category: 'display', cppStruct: 'QChartViewT', lispKind: 'display', hwaSignal: 'onSeries', byteFootprint: 84, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Q16.16 waveform chart' },
  { qtClass: 'QSparkline', category: 'display', cppStruct: 'QSparklineT', lispKind: 'display', hwaSignal: 'onSpark', byteFootprint: 52, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Inline Q16.16 sparkline' },
  { qtClass: 'QFramebufferView', category: 'display', cppStruct: 'QFramebufferViewT', lispKind: 'display', hwaSignal: 'onFbBlit', byteFootprint: 72, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: '/dev/fb1 RGB565 view' },
  { qtClass: 'QSplashScreen', category: 'chrome', cppStruct: 'QSplashScreenT', lispKind: 'label', hwaSignal: 'onSplash', byteFootprint: 48, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Boot splash banner' },
  { qtClass: 'QProgressDialog', category: 'chrome', cppStruct: 'QProgressDialogT', lispKind: 'display', hwaSignal: 'onProgress', byteFootprint: 52, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Modal progress ratio' },
  { qtClass: 'QToolTip', category: 'chrome', cppStruct: 'QToolTipT', lispKind: 'label', hwaSignal: 'onTip', byteFootprint: 40, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Contextual inline tip' },

  // Structured Data Views (4)
  { qtClass: 'QTreeWidget', category: 'view', cppStruct: 'QTreeWidgetT', lispKind: 'display', hwaSignal: 'onNode', byteFootprint: 76, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Hierarchical tree enum' },
  { qtClass: 'QColumnView', category: 'view', cppStruct: 'QColumnViewT', lispKind: 'display', hwaSignal: 'onColumn', byteFootprint: 72, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Miller column view' },
  { qtClass: 'QHeaderView', category: 'view', cppStruct: 'QHeaderViewT', lispKind: 'label', hwaSignal: 'onSection', byteFootprint: 44, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Section header bar' },
  { qtClass: 'QToolBox', category: 'view', cppStruct: 'QToolBoxT', lispKind: 'toggle', hwaSignal: 'onDrawer', byteFootprint: 60, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Accordion toolbox enum' },

  // Containers, Dock & Layout Primitives (4)
  { qtClass: 'QDockWidget', category: 'container', cppStruct: 'QDockWidgetT', lispKind: 'label', hwaSignal: 'onDock', byteFootprint: 48, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Dockable side panel' },
  { qtClass: 'QMdiArea', category: 'container', cppStruct: 'QMdiAreaT', lispKind: 'label', hwaSignal: 'onSubWindow', byteFootprint: 64, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Multi-document area' },
  { qtClass: 'QFormLayout', category: 'container', cppStruct: 'QFormLayoutT', lispKind: 'label', hwaSignal: 'onLayout', byteFootprint: 36, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: '2-column form layout' },
  { qtClass: 'QSpacerItem', category: 'container', cppStruct: 'QSpacerItemT', lispKind: 'label', hwaSignal: 'onSpacer', byteFootprint: 24, esp32Ready: true, desktopReady: true, mobileReady: true, wasmReady: true, headlessSummary: 'Zero-draw spacer item' },
];

export const QT_CATEGORY_LABELS: Record<QtElementCategory, string> = {
  display: 'Displays',
  input: 'Inputs',
  view: 'Views',
  container: 'Containers & Layouts',
  chrome: 'Chrome',
  hardware: 'Sensors & Parts',
  network: 'Network',
};

export function getMoclessCompat(qtClass: string): MoclessCompatEntry {
  return (
    QT_MOCLESS_COMPAT_MATRIX.find((e) => e.qtClass === qtClass) ??
    QT_MOCLESS_COMPAT_MATRIX[0]
  );
}

export function estimateMoclessRamBytes(qtClasses: ReadonlyArray<string>): number {
  return qtClasses.reduce((sum, cls) => sum + getMoclessCompat(cls).byteFootprint, 0);
}

/**
 * Generates the header-only cross-platform mocless Qt<T> C++17 runtime header
 * (`src/qt_mocless_all.h`) supporting ESP32-S3, Desktop Qt6 parity, POSIX C++17,
 * Mobile Touch, and WASM Canvas — with zero Q_OBJECT, zero moc, zero exceptions.
 */
export function generateMoclessHeader(appName: string, widgetClasses: ReadonlyArray<string>): string {
  const uniqueClasses = Array.from(new Set(widgetClasses));
  const usedEntries = uniqueClasses.map((cls) => getMoclessCompat(cls));
  const ramBytes = estimateMoclessRamBytes(widgetClasses);

  const structs = QT_MOCLESS_COMPAT_MATRIX.map(
    (entry) =>
      `struct ${entry.cppStruct} : WidgetBase {\n` +
      `  static constexpr const char* kClass = "${entry.qtClass}";\n` +
      `  static constexpr const char* kSignal = "${entry.hwaSignal}";\n` +
      `  static constexpr uint16_t kFootprint = ${entry.byteFootprint};\n` +
      `  HolonSignal<const char*> ${entry.hwaSignal};\n` +
      `};`
  ).join('\n\n');

  const safeApp = appName.replace(/"/g, '\\"');

  return `// ============================================================================
// qt_mocless_all.h — Header-Only Cross-Platform Mocless Qt<T> Toolkit
// App: ${safeApp} | Elements: ${widgetClasses.length} (${uniqueClasses.length} unique) | ~${ramBytes} B static RAM
//
// Compatible platforms (zero Q_OBJECT / zero moc / zero RTTI / zero exceptions):
//   - ESP32-S3 ST7789 / ILI9341 / SSD1306 / Headless USB CDC
//   - Desktop Qt6 parity   (#define HAS_REAL_QT6)
//   - Desktop C++17 header (#define HEADER_ONLY_MOCLESS_C++17)
//   - WebAssembly / Canvas (#define WEB_CANVAS_FB1)
//
// Uses HolonSignal / hwa dispatch (never collides with Qt's "slots" keyword).
// ============================================================================
#pragma once
#include <cstdint>
#include <cstddef>

#if defined(ESP_PLATFORM) || defined(ARDUINO_ARCH_ESP32)
  #define QT_MOCLESS_PLATFORM "ESP32-S3"
#elif defined(__EMSCRIPTEN__)
  #define QT_MOCLESS_PLATFORM "WASM_CANVAS_FB1"
#elif defined(HAS_REAL_QT6)
  #define QT_MOCLESS_PLATFORM "QT6_MOCLESS_PARITY_C++17"
#else
  #define QT_MOCLESS_PLATFORM "HEADER_ONLY_MOCLESS_C++17"
#endif

namespace cqnl::qt_mocless {

static constexpr uint32_t QT_BAN3_RAIL = 0x7000u;
static constexpr size_t QT_TOTAL_CATALOG = ${QT_MOCLESS_COMPAT_MATRIX.length};
static constexpr size_t QT_APP_WIDGETS = ${widgetClasses.length};
static constexpr size_t QT_APP_RAM_BYTES = ${ramBytes};

// Fixed-capacity mocless callback slot (no heap allocation, safe on ESP32-S3)
template <typename Arg>
struct HolonSignal {
  using Fn = void (*)(Arg, void*);
  static constexpr size_t kMaxListeners = 4;
  Fn fns[kMaxListeners] = {};
  void* ctxs[kMaxListeners] = {};
  uint8_t count = 0;

  void hwa_connect(Fn fn, void* ctx = nullptr) noexcept {
    if (fn && count < kMaxListeners) {
      fns[count] = fn;
      ctxs[count] = ctx;
      ++count;
    }
  }

  void emit_signal(Arg arg) const noexcept {
    for (uint8_t i = 0; i < count; ++i) {
      if (fns[i]) fns[i](arg, ctxs[i]);
    }
  }
};

struct WidgetBounds {
  int16_t x = 0;
  int16_t y = 0;
  int16_t w = 64;
  int16_t h = 24;
};

struct WidgetBase {
  const char* id = "";
  const char* label = "";
  const char* value = "";
  const char* lisp_action = "";
  const char* accent = "sky";
  WidgetBounds bounds{};
  bool visible = true;
  bool enabled = true;
};

${structs}

// Used widget types in "${safeApp}":
// ${usedEntries.length > 0 ? usedEntries.map((e) => e.qtClass).join(', ') : '(empty () app)'}

struct WidgetDescriptor {
  const char* qt_class;
  const char* hwa_signal;
  uint16_t footprint_bytes;
  uint8_t is_interactive;
};

inline constexpr WidgetDescriptor kCatalogDescriptors[] = {
${QT_MOCLESS_COMPAT_MATRIX.map(
  (entry) =>
    `  { "${entry.qtClass}", "${entry.hwaSignal}", ${entry.byteFootprint}u, ${entry.lispKind === 'button' || entry.lispKind === 'slider' || entry.lispKind === 'toggle' ? 1 : 0}u },`
).join('\n')}
};

using WidgetEventFn = void (*)(const WidgetBase&, const char* event_name, const char* payload, void* ctx);

struct EventDispatchEntry {
  const char* qt_class;
  const char* signal_name;
  WidgetEventFn handler;
};

inline bool dispatch_widget_event(
    const EventDispatchEntry* table,
    size_t table_len,
    const WidgetBase& widget,
    const char* qt_class,
    const char* event_name,
    const char* payload,
    void* ctx = nullptr) noexcept {
  if (!table || !qt_class || !event_name) return false;
  for (size_t i = 0; i < table_len; ++i) {
    const char* a = table[i].qt_class;
    const char* b = qt_class;
    while (*a && *b && *a == *b) { ++a; ++b; }
    if (*a == *b && table[i].handler) {
      table[i].handler(widget, event_name, payload, ctx);
      return true;
    }
  }
  return false;
}

template <typename DrawFn>
inline void dispatch_render(const WidgetBase* items, size_t count, DrawFn&& draw) noexcept {
  for (size_t i = 0; i < count; ++i) {
    if (items[i].visible) draw(items[i]);
  }
}

} // namespace cqnl::qt_mocless
`;
}

/**
 * Full Qt<T> desktop-class container & data-view widgets unlocked automatically on
 * ESP32-P4 targets with >=16 MB PSRAM and PPA 2D-DMA double-buffered /dev/fb1.
 * Every class still obeys the closed CqnlPrimitiveT typemap law (QT_T_MAP).
 */
export const FULL_QT_P4_WIDGET_CLASSES: ReadonlyArray<string> = [
  'QTabWidget',
  'QStackedWidget',
  'QSplitter',
  'QDockWidget',
  'QMdiArea',
  'QTableWidget',
  'QTreeWidget',
  'QGraphicsView',
  'QFramebufferView',
  'QListWidget',
];

export function generateP4FullQtBlitHeader(width: number, height: number, psramMb = 32): string {
  const frameBytes = width * height * 2;
  return `// ESP32-P4 Full Qt<T> PPA 2D-DMA Double-Buffered /dev/fb1 Compositor
#pragma once
#include <cstdint>
#include <cstddef>

namespace cqnl::qt_p4 {

inline constexpr uint16_t kFbWidth = ${width}u;
inline constexpr uint16_t kFbHeight = ${height}u;
inline constexpr size_t kFrameBytes = ${frameBytes}u;
inline constexpr size_t kDoubleBufferBytes = kFrameBytes * 2u;
inline constexpr uint8_t kPsramMb = ${psramMb}u;
inline constexpr bool kUsePpa2dDma = true;
inline constexpr bool kFullQtUnlocked = (kPsramMb >= 16u);

struct DoubleBufferedFb1 {
  uint16_t* front = nullptr;  // PSRAM buffer A (scanout to MIPI-DSI)
  uint16_t* back = nullptr;   // PSRAM buffer B (Qt<T> render target)
  uint8_t active_idx = 0u;

  inline void swap() noexcept {
    uint16_t* tmp = front;
    front = back;
    back = tmp;
    active_idx ^= 1u;
  }
};

} // namespace cqnl::qt_p4
`;
}

