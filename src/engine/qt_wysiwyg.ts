/**
 * Pure-logic Qt<T> WYSIWYG UI Designer Engine
 *
 * Defines a clean set of zero-moc Qt<T> elements, profile-aware starter layouts
 * (exact pixel geometry for ST7789 240x240, ILI9341 320x240, SSD1306 128x64),
 * and deterministic code pre-generation across Lisp, compiled ASM, C++17 Qt<T>,
 * and standalone HTTP /dev/fb0 HTML canvas views.
 */

import { compileLispToAsm } from './lisp';
import { getEsp32Profile, type Esp32DisplayProfile } from './esp32s3';
import type { QtElementCategory } from './qt_mocless';
import {
  createMultiPageTabbedPreset,
  createNestedDashboardPreset,
  formatHwaHierarchySexpr,
  resolveStaticLayout,
} from './qt_nested_layout';

export type QtElementClass =
  // Classic core 7
  | 'QLabel'
  | 'QLineEdit'
  | 'QPushButton'
  | 'QSlider'
  | 'QCheckBox'
  | 'QLCDNumber'
  | 'QProgressBar'
  // Extended Display
  | 'QFrame'
  | 'QPixmap'
  // Extended Input
  | 'QToolButton'
  | 'QRadioButton'
  | 'QDial'
  | 'QSpinBox'
  | 'QDoubleSpinBox'
  | 'QComboBox'
  | 'QTextEdit'
  | 'QDateTimeEdit'
  // Containers & Layouts
  | 'QGroupBox'
  | 'QTabWidget'
  | 'QScrollArea'
  | 'QSplitter'
  | 'QStackedWidget'
  | 'QListWidget'
  | 'QTableWidget'
  | 'QVBoxLayout'
  | 'QHBoxLayout'
  | 'QGridLayout'
  // Chrome & Feedback
  | 'QStatusBar'
  | 'QMenuBar'
  | 'QToolBar'
  | 'QDialog'
  | 'QMessageBox'
  // Hardware Sensors, Displays, Actuators, Audio & ICs (18)
  | 'QUltrasonicSensor'
  | 'QThermistorSensor'
  | 'QPhotoresistorSensor'
  | 'QJoystickInput'
  | 'QPotentiometerDial'
  | 'QHardwareButton'
  | 'QLcd1602Display'
  | 'QSevenSegDisplay'
  | 'QLedBarGraph'
  | 'QRgbLedIndicator'
  | 'QStatusLed'
  | 'QSpiTftDisplay'
  | 'QOled128x64Display'
  | 'QServoGauge'
  | 'QDcMotorDrive'
  | 'QBuzzerOutput'
  | 'QShiftReg74hc595'
  | 'QCameraModule'
  // Networking Qt<T> objects (6)
  | 'QWiFiClient'
  | 'QHttpRequest'
  | 'QWebSocket'
  | 'QMqttClient'
  | 'QBleGatt'
  | 'QMeshPeer'
  // Extended ESP32 Ecosystem Sensors, Displays, LED Matrices & Touch Controllers (22)
  | 'QDhtSensor'
  | 'QEnvI2cSensor'
  | 'QAirQualitySensor'
  | 'QGasAnalogSensor'
  | 'QSoilMoistureSensor'
  | 'QImuSensor'
  | 'QTofRangeSensor'
  | 'QPresenceSensor'
  | 'QRotaryEncoder'
  | 'QTouchPadSensor'
  | 'QHallSensor'
  | 'QGpsGnssSensor'
  | 'QLuxI2cSensor'
  | 'QColorSensor'
  | 'QPowerMonitor'
  | 'QAdc16Sensor'
  | 'QLoadCellSensor'
  | 'QEPaperDisplay'
  | 'QNeoPixelMatrix'
  | 'QMax7219Matrix'
  | 'QTm1637Display'
  | 'QTouchController'
  // Extended Qt-Compatible Inputs (15)
  | 'QCommandLinkButton'
  | 'QDialogButtonBox'
  | 'QButtonGroup'
  | 'QToggleSwitch'
  | 'QPlainTextEdit'
  | 'QFontComboBox'
  | 'QKeySequenceEdit'
  | 'QScrollBar'
  | 'QTimeEdit'
  | 'QDateEdit'
  | 'QCalendarWidget'
  | 'QColorPicker'
  | 'QInputDialog'
  | 'QFileDialog'
  | 'QTouchArea'
  // Extended Qt-Compatible Displays, Chrome, Views & Layouts (16)
  | 'QTextBrowser'
  | 'QGraphicsView'
  | 'QChartView'
  | 'QSparkline'
  | 'QFramebufferView'
  | 'QSplashScreen'
  | 'QProgressDialog'
  | 'QToolTip'
  | 'QTreeWidget'
  | 'QColumnView'
  | 'QHeaderView'
  | 'QToolBox'
  | 'QDockWidget'
  | 'QMdiArea'
  | 'QFormLayout'
  | 'QSpacerItem';

export type QtAccentColor = 'sky' | 'emerald' | 'violet' | 'amber' | 'rose' | 'slate';

export interface QtElementCatalogItem {
  qtClass: QtElementClass;
  category: QtElementCategory;
  lispKind: 'label' | 'display' | 'button' | 'slider' | 'toggle';
  shortLabel: string;
  description: string;
  defaultW: number;
  defaultH: number;
  defaultLabel: string;
  defaultAction: string;
  defaultValue: string;
  defaultColor: QtAccentColor;
}

export const QT_ELEMENT_CATALOG: ReadonlyArray<QtElementCatalogItem> = [
  // Display
  { qtClass: 'QLabel', category: 'display', lispKind: 'label', shortLabel: 'QLabel', description: 'Static or bound text caption.', defaultW: 112, defaultH: 20, defaultLabel: 'Title', defaultAction: '', defaultValue: '4dOS Ready', defaultColor: 'slate' },
  { qtClass: 'QLineEdit', category: 'display', lispKind: 'display', shortLabel: 'QLineEdit', description: 'Single-line output / display field.', defaultW: 160, defaultH: 32, defaultLabel: 'Display', defaultAction: '(emit cur)', defaultValue: '42', defaultColor: 'sky' },
  { qtClass: 'QLCDNumber', category: 'display', lispKind: 'display', shortLabel: 'QLCDNumber', description: 'High-contrast numeric readout.', defaultW: 120, defaultH: 36, defaultLabel: 'Readout', defaultAction: '(emit val)', defaultValue: '42', defaultColor: 'emerald' },
  { qtClass: 'QProgressBar', category: 'display', lispKind: 'display', shortLabel: 'QProgressBar', description: 'Meter bar for DMA or value level.', defaultW: 136, defaultH: 18, defaultLabel: 'SRAM', defaultAction: '', defaultValue: '48', defaultColor: 'amber' },
  { qtClass: 'QFrame', category: 'display', lispKind: 'label', shortLabel: 'QFrame', description: 'Structural border or divider rule.', defaultW: 140, defaultH: 20, defaultLabel: 'Divider', defaultAction: '', defaultValue: 'Rule', defaultColor: 'slate' },
  { qtClass: 'QPixmap', category: 'display', lispKind: 'display', shortLabel: 'QPixmap', description: 'Embedded /dev/fb0 bitmap surface.', defaultW: 88, defaultH: 56, defaultLabel: 'fb0 View', defaultAction: '', defaultValue: 'FB0', defaultColor: 'sky' },

  // Input
  { qtClass: 'QPushButton', category: 'input', lispKind: 'button', shortLabel: 'QPushButton', description: 'Interactive button emitting Lisp action.', defaultW: 52, defaultH: 28, defaultLabel: 'Run', defaultAction: '(+ 6 7)', defaultValue: '', defaultColor: 'sky' },
  { qtClass: 'QToolButton', category: 'input', lispKind: 'button', shortLabel: 'QToolButton', description: 'Compact icon or command button.', defaultW: 48, defaultH: 26, defaultLabel: 'Tool', defaultAction: '(+ 1 1)', defaultValue: '', defaultColor: 'violet' },
  { qtClass: 'QCheckBox', category: 'input', lispKind: 'toggle', shortLabel: 'QCheckBox', description: 'Boolean toggle or guard switch.', defaultW: 108, defaultH: 22, defaultLabel: 'BAN3 Guard', defaultAction: '(toggle guard)', defaultValue: 'true', defaultColor: 'emerald' },
  { qtClass: 'QRadioButton', category: 'input', lispKind: 'toggle', shortLabel: 'QRadioButton', description: 'Exclusive radio option selector.', defaultW: 112, defaultH: 22, defaultLabel: 'Mode A', defaultAction: '(toggle mode)', defaultValue: 'true', defaultColor: 'sky' },
  { qtClass: 'QSlider', category: 'input', lispKind: 'slider', shortLabel: 'QSlider', description: 'BAN3-bounded horizontal value slider.', defaultW: 128, defaultH: 24, defaultLabel: 'Gain', defaultAction: '(clamp v ban3)', defaultValue: '64', defaultColor: 'violet' },
  { qtClass: 'QDial', category: 'input', lispKind: 'slider', shortLabel: 'QDial', description: 'Rotary setpoint dial control.', defaultW: 68, defaultH: 56, defaultLabel: 'Dial', defaultAction: '(emit 64)', defaultValue: '64', defaultColor: 'amber' },
  { qtClass: 'QSpinBox', category: 'input', lispKind: 'slider', shortLabel: 'QSpinBox', description: 'Stepped integer numeric input.', defaultW: 96, defaultH: 26, defaultLabel: 'Step', defaultAction: '(emit 22)', defaultValue: '22', defaultColor: 'sky' },
  { qtClass: 'QDoubleSpinBox', category: 'input', lispKind: 'slider', shortLabel: 'QDoubleSpinBox', description: 'Q16.16 fixed-point decimal stepper.', defaultW: 112, defaultH: 26, defaultLabel: 'Scale', defaultAction: '(emit 1)', defaultValue: '1.25', defaultColor: 'violet' },
  { qtClass: 'QComboBox', category: 'input', lispKind: 'toggle', shortLabel: 'QComboBox', description: 'Compact dropdown mode picker.', defaultW: 120, defaultH: 26, defaultLabel: 'Profile', defaultAction: '', defaultValue: 'Auto · Eco', defaultColor: 'sky' },
  { qtClass: 'QTextEdit', category: 'input', lispKind: 'display', shortLabel: 'QTextEdit', description: 'Multi-line text or log output box.', defaultW: 148, defaultH: 52, defaultLabel: 'Notes', defaultAction: '', defaultValue: 'Log ready\nCRC nominal', defaultColor: 'slate' },
  { qtClass: 'QDateTimeEdit', category: 'input', lispKind: 'display', shortLabel: 'QDateTimeEdit', description: 'Epoch / clock timestamp field.', defaultW: 132, defaultH: 26, defaultLabel: 'Epoch', defaultAction: '', defaultValue: '00:01:30', defaultColor: 'sky' },

  // Containers & Layouts
  { qtClass: 'QGroupBox', category: 'container', lispKind: 'label', shortLabel: 'QGroupBox', description: 'Titled container panel frame.', defaultW: 168, defaultH: 92, defaultLabel: 'Panel', defaultAction: '', defaultValue: '', defaultColor: 'slate' },
  { qtClass: 'QTabWidget', category: 'container', lispKind: 'toggle', shortLabel: 'QTabWidget', description: 'Multi-tab page switcher header.', defaultW: 168, defaultH: 26, defaultLabel: 'Tabs', defaultAction: '', defaultValue: 'Main | Log | IO', defaultColor: 'violet' },
  { qtClass: 'QScrollArea', category: 'container', lispKind: 'display', shortLabel: 'QScrollArea', description: 'Scrollable viewport region.', defaultW: 156, defaultH: 64, defaultLabel: 'Scroll', defaultAction: '', defaultValue: 'Viewport content', defaultColor: 'slate' },
  { qtClass: 'QSplitter', category: 'container', lispKind: 'label', shortLabel: 'QSplitter', description: 'Resizable dual-pane split view.', defaultW: 156, defaultH: 52, defaultLabel: 'Split', defaultAction: '', defaultValue: 'A | B', defaultColor: 'slate' },
  { qtClass: 'QStackedWidget', category: 'container', lispKind: 'toggle', shortLabel: 'QStackedWidget', description: 'Card deck showing active page.', defaultW: 144, defaultH: 48, defaultLabel: 'Stack', defaultAction: '', defaultValue: 'Page 1/3', defaultColor: 'sky' },
  { qtClass: 'QListWidget', category: 'view', lispKind: 'display', shortLabel: 'QListWidget', description: 'Scrollable item list rows.', defaultW: 148, defaultH: 64, defaultLabel: 'List', defaultAction: '', defaultValue: 'Item 1 · Item 2 · Item 3', defaultColor: 'sky' },
  { qtClass: 'QTableWidget', category: 'view', lispKind: 'display', shortLabel: 'QTableWidget', description: 'Compact 2D data table grid.', defaultW: 168, defaultH: 58, defaultLabel: 'Table', defaultAction: '', defaultValue: 'CH0:8192 | CH1:4096', defaultColor: 'emerald' },
  { qtClass: 'QVBoxLayout', category: 'container', lispKind: 'label', shortLabel: 'QVBoxLayout', description: 'Vertical flow layout anchor.', defaultW: 120, defaultH: 48, defaultLabel: 'VBox', defaultAction: '', defaultValue: 'Vertical', defaultColor: 'slate' },
  { qtClass: 'QHBoxLayout', category: 'container', lispKind: 'label', shortLabel: 'QHBoxLayout', description: 'Horizontal flow layout anchor.', defaultW: 148, defaultH: 32, defaultLabel: 'HBox', defaultAction: '', defaultValue: 'Horizontal', defaultColor: 'slate' },
  { qtClass: 'QGridLayout', category: 'container', lispKind: 'label', shortLabel: 'QGridLayout', description: 'Row/column grid layout anchor.', defaultW: 144, defaultH: 56, defaultLabel: 'Grid', defaultAction: '', defaultValue: '2×2 Grid', defaultColor: 'slate' },

  // Chrome & Feedback
  { qtClass: 'QStatusBar', category: 'chrome', lispKind: 'label', shortLabel: 'QStatusBar', description: 'Compact bottom status strip.', defaultW: 200, defaultH: 18, defaultLabel: 'Status', defaultAction: '', defaultValue: 'Ready · 0 errors', defaultColor: 'slate' },
  { qtClass: 'QMenuBar', category: 'chrome', lispKind: 'button', shortLabel: 'QMenuBar', description: 'Top command menu bar.', defaultW: 200, defaultH: 20, defaultLabel: 'Menu', defaultAction: '', defaultValue: 'File  Edit  View', defaultColor: 'slate' },
  { qtClass: 'QToolBar', category: 'chrome', lispKind: 'button', shortLabel: 'QToolBar', description: 'Quick action strip bar.', defaultW: 180, defaultH: 24, defaultLabel: 'Toolbar', defaultAction: '', defaultValue: 'Run | Step | Flash', defaultColor: 'sky' },
  { qtClass: 'QDialog', category: 'chrome', lispKind: 'label', shortLabel: 'QDialog', description: 'Modal prompt or settings card.', defaultW: 148, defaultH: 68, defaultLabel: 'Dialog', defaultAction: '', defaultValue: 'Confirm settings', defaultColor: 'violet' },
  { qtClass: 'QMessageBox', category: 'chrome', lispKind: 'button', shortLabel: 'QMessageBox', description: 'Alert notification box.', defaultW: 148, defaultH: 56, defaultLabel: 'Alert', defaultAction: '(emit 1)', defaultValue: 'Check OK', defaultColor: 'amber' },

  // Hardware: Sensors, Displays, Actuators, Audio & ICs (18)
  { qtClass: 'QUltrasonicSensor', category: 'hardware', lispKind: 'display', shortLabel: 'QUltrasonicSensor', description: 'HC-SR04 sonar distance binding (TRIG/ECHO).', defaultW: 120, defaultH: 48, defaultLabel: 'HC-SR04', defaultAction: '(cqnl:ultrasonic-cm 14 21)', defaultValue: '42', defaultColor: 'sky' },
  { qtClass: 'QThermistorSensor', category: 'hardware', lispKind: 'display', shortLabel: 'QThermistorSensor', description: 'NTC thermistor ADC1 temperature binding (°C).', defaultW: 112, defaultH: 44, defaultLabel: 'NTC Temp', defaultAction: '(cqnl:ntc-temp-c 1)', defaultValue: '22', defaultColor: 'rose' },
  { qtClass: 'QPhotoresistorSensor', category: 'hardware', lispKind: 'display', shortLabel: 'QPhotoresistorSensor', description: 'LDR photoresistor ambient light binding.', defaultW: 112, defaultH: 44, defaultLabel: 'LDR Lux', defaultAction: '(cqnl:ldr-lux 3)', defaultValue: '640', defaultColor: 'amber' },
  { qtClass: 'QJoystickInput', category: 'hardware', lispKind: 'slider', shortLabel: 'QJoystickInput', description: '2-axis analog thumbstick + click SW binding.', defaultW: 84, defaultH: 76, defaultLabel: 'Joystick', defaultAction: '(cqnl:joy-read 1 2 42)', defaultValue: '50,50,0', defaultColor: 'violet' },
  { qtClass: 'QPotentiometerDial', category: 'hardware', lispKind: 'slider', shortLabel: 'QPotentiometerDial', description: '10KΩ rotary potentiometer ADC1 trim binding.', defaultW: 78, defaultH: 64, defaultLabel: 'Pot 10K', defaultAction: '(cqnl:adc-read 2)', defaultValue: '2048', defaultColor: 'amber' },
  { qtClass: 'QHardwareButton', category: 'hardware', lispKind: 'button', shortLabel: 'QHardwareButton', description: 'Physical tactile switch (INPUT_PULLUP).', defaultW: 76, defaultH: 42, defaultLabel: 'SW1', defaultAction: '(cqnl:btn-read 14)', defaultValue: '0', defaultColor: 'emerald' },
  { qtClass: 'QLcd1602Display', category: 'hardware', lispKind: 'display', shortLabel: 'QLcd1602Display', description: '16×2 I2C character LCD module (0x27).', defaultW: 172, defaultH: 52, defaultLabel: 'LCD1602', defaultAction: '(cqnl:lcd1602-print 41 42)', defaultValue: 'CQNL Ready|22C OK', defaultColor: 'emerald' },
  { qtClass: 'QSevenSegDisplay', category: 'hardware', lispKind: 'display', shortLabel: 'QSevenSegDisplay', description: 'Single-digit 7-segment LED via 74HC595.', defaultW: 54, defaultH: 68, defaultLabel: '7-Seg', defaultAction: '(cqnl:seg7-digit 7)', defaultValue: '7', defaultColor: 'rose' },
  { qtClass: 'QLedBarGraph', category: 'hardware', lispKind: 'display', shortLabel: 'QLedBarGraph', description: '10-segment LED array proximity / VU meter.', defaultW: 140, defaultH: 38, defaultLabel: 'LED Bar', defaultAction: '(cqnl:ledbar-set 6)', defaultValue: '6', defaultColor: 'emerald' },
  { qtClass: 'QRgbLedIndicator', category: 'hardware', lispKind: 'display', shortLabel: 'QRgbLedIndicator', description: 'Tri-color RGB LED driven by 3× LEDC PWM.', defaultW: 68, defaultH: 54, defaultLabel: 'RGB LED', defaultAction: '(cqnl:rgb-write 56 189 248)', defaultValue: '56,189,248', defaultColor: 'sky' },
  { qtClass: 'QStatusLed', category: 'hardware', lispKind: 'toggle', shortLabel: 'QStatusLed', description: 'Discrete status LED (Red/Green/Blue GPIO).', defaultW: 64, defaultH: 42, defaultLabel: 'LED', defaultAction: '(cqnl:led-set 2 1)', defaultValue: '1', defaultColor: 'rose' },
  { qtClass: 'QSpiTftDisplay', category: 'hardware', lispKind: 'display', shortLabel: 'QSpiTftDisplay', description: 'Bound ST7789 / ILI9341 SPI2 TFT surface.', defaultW: 112, defaultH: 88, defaultLabel: 'SPI TFT', defaultAction: '(cqnl:tft-blit 11 12)', defaultValue: '240x240', defaultColor: 'sky' },
  { qtClass: 'QOled128x64Display', category: 'hardware', lispKind: 'display', shortLabel: 'QOled128x64Display', description: 'Bound SSD1306 128×64 1bpp OLED surface.', defaultW: 124, defaultH: 60, defaultLabel: 'SSD1306', defaultAction: '(cqnl:oled-flush 41 42)', defaultValue: '128x64', defaultColor: 'sky' },
  { qtClass: 'QServoGauge', category: 'hardware', lispKind: 'slider', shortLabel: 'QServoGauge', description: 'SG90 180° micro servo (50 Hz LEDC PWM).', defaultW: 108, defaultH: 60, defaultLabel: 'SG90', defaultAction: '(cqnl:servo-write 21 90)', defaultValue: '90', defaultColor: 'violet' },
  { qtClass: 'QDcMotorDrive', category: 'hardware', lispKind: 'slider', shortLabel: 'QDcMotorDrive', description: 'DC motor + L293D H-bridge speed/direction.', defaultW: 116, defaultH: 52, defaultLabel: 'L293D Motor', defaultAction: '(cqnl:motor-pwm 14 120)', defaultValue: '120', defaultColor: 'amber' },
  { qtClass: 'QBuzzerOutput', category: 'hardware', lispKind: 'button', shortLabel: 'QBuzzerOutput', description: 'Active/passive buzzer or speaker tone output.', defaultW: 88, defaultH: 48, defaultLabel: 'Buzzer', defaultAction: '(cqnl:tone-hz 47 440)', defaultValue: '440', defaultColor: 'amber' },
  { qtClass: 'QShiftReg74hc595', category: 'hardware', lispKind: 'display', shortLabel: 'QShiftReg74hc595', description: '74HC595 8-bit serial-to-parallel latch IC.', defaultW: 132, defaultH: 46, defaultLabel: '74HC595', defaultAction: '(cqnl:shift-out 63)', defaultValue: '0x3F', defaultColor: 'violet' },
  { qtClass: 'QCameraModule', category: 'hardware', lispKind: 'display', shortLabel: 'QCameraModule', description: 'OV2640 DVP camera or microSDMMC binding.', defaultW: 96, defaultH: 62, defaultLabel: 'OV2640', defaultAction: '(cqnl:cam-snap 0)', defaultValue: 'QVGA', defaultColor: 'slate' },

  // Networking: Wi-Fi, HTTP, WebSocket, MQTT, BLE GATT, Mesh / Thread (6)
  { qtClass: 'QWiFiClient', category: 'network', lispKind: 'toggle', shortLabel: 'QWiFiClient', description: 'Wi-Fi STA/AP radio link state & RSSI signal.', defaultW: 116, defaultH: 44, defaultLabel: 'Wi-Fi', defaultAction: '(cqnl:wifi-connect 1)', defaultValue: 'STA · -52dBm', defaultColor: 'sky' },
  { qtClass: 'QHttpRequest', category: 'network', lispKind: 'button', shortLabel: 'QHttpRequest', description: 'REST HTTP GET/POST action with status code.', defaultW: 116, defaultH: 44, defaultLabel: 'HTTP GET', defaultAction: '(cqnl:http-get 200)', defaultValue: '200 OK', defaultColor: 'emerald' },
  { qtClass: 'QWebSocket', category: 'network', lispKind: 'display', shortLabel: 'QWebSocket', description: 'Bidirectional WebSocket frame stream.', defaultW: 116, defaultH: 44, defaultLabel: 'WebSocket', defaultAction: '(cqnl:ws-send 1)', defaultValue: 'OPEN · 14ms', defaultColor: 'violet' },
  { qtClass: 'QMqttClient', category: 'network', lispKind: 'display', shortLabel: 'QMqttClient', description: 'MQTT broker publish/subscribe telemetry topic.', defaultW: 120, defaultH: 46, defaultLabel: 'MQTT Pub', defaultAction: '(cqnl:mqtt-pub 42)', defaultValue: 'cqnl/t · 42', defaultColor: 'amber' },
  { qtClass: 'QBleGatt', category: 'network', lispKind: 'toggle', shortLabel: 'QBleGatt', description: 'BLE 5 GATT service advertise & notify characteristic.', defaultW: 116, defaultH: 44, defaultLabel: 'BLE GATT', defaultAction: '(cqnl:ble-notify 1)', defaultValue: 'ADV · 1 peer', defaultColor: 'sky' },
  { qtClass: 'QMeshPeer', category: 'network', lispKind: 'button', shortLabel: 'QMeshPeer', description: 'ESP-NOW / 802.15.4 Thread peer-to-peer mesh.', defaultW: 116, defaultH: 44, defaultLabel: 'Mesh Peer', defaultAction: '(cqnl:mesh-tx 4)', defaultValue: '3 peers · OK', defaultColor: 'emerald' },

  // Extended ESP32 Ecosystem: Env, Air, Motion, Optical, Power, Displays, LED Matrices & Touch (22)
  { qtClass: 'QDhtSensor', category: 'hardware', lispKind: 'display', shortLabel: 'QDhtSensor', description: '1-Wire DHT11/DHT22 temperature & humidity sensor.', defaultW: 118, defaultH: 46, defaultLabel: 'DHT22', defaultAction: '(cqnl:dht-read 4)', defaultValue: '23°C 48%', defaultColor: 'sky' },
  { qtClass: 'QEnvI2cSensor', category: 'hardware', lispKind: 'display', shortLabel: 'QEnvI2cSensor', description: 'I2C environmental probe (BME280/BMP280/SHT31/SHT40).', defaultW: 128, defaultH: 48, defaultLabel: 'BME280', defaultAction: '(cqnl:bme-read 41 42)', defaultValue: '22°C 1013hPa', defaultColor: 'emerald' },
  { qtClass: 'QAirQualitySensor', category: 'hardware', lispKind: 'display', shortLabel: 'QAirQualitySensor', description: 'I2C eCO2/TVOC air quality sensor (SGP30/ENS160/CCS811).', defaultW: 126, defaultH: 46, defaultLabel: 'SGP30', defaultAction: '(cqnl:aq-read 41 42)', defaultValue: '450ppm', defaultColor: 'emerald' },
  { qtClass: 'QGasAnalogSensor', category: 'hardware', lispKind: 'display', shortLabel: 'QGasAnalogSensor', description: 'Analog MQ-2 / MQ-135 gas concentration sensor.', defaultW: 116, defaultH: 44, defaultLabel: 'MQ-2 Gas', defaultAction: '(cqnl:gas-read 4)', defaultValue: '185', defaultColor: 'amber' },
  { qtClass: 'QSoilMoistureSensor', category: 'hardware', lispKind: 'display', shortLabel: 'QSoilMoistureSensor', description: 'Capacitive soil moisture or water-level ADC probe.', defaultW: 120, defaultH: 44, defaultLabel: 'Soil %', defaultAction: '(cqnl:soil-pct 5)', defaultValue: '58', defaultColor: 'sky' },
  { qtClass: 'QImuSensor', category: 'hardware', lispKind: 'display', shortLabel: 'QImuSensor', description: '6/9-DOF IMU motion sensor (MPU6050/ICM-20948/BNO055).', defaultW: 128, defaultH: 48, defaultLabel: 'MPU6050', defaultAction: '(cqnl:imu-read 41 42)', defaultValue: '0,0,98', defaultColor: 'violet' },
  { qtClass: 'QTofRangeSensor', category: 'hardware', lispKind: 'display', shortLabel: 'QTofRangeSensor', description: 'I2C Time-of-Flight laser rangefinder (VL53L0X/VL53L1X).', defaultW: 122, defaultH: 46, defaultLabel: 'VL53L0X', defaultAction: '(cqnl:tof-mm 41 42)', defaultValue: '320', defaultColor: 'sky' },
  { qtClass: 'QPresenceSensor', category: 'hardware', lispKind: 'toggle', shortLabel: 'QPresenceSensor', description: 'PIR (HC-SR501) or mmWave radar (LD2410) presence detector.', defaultW: 116, defaultH: 44, defaultLabel: 'Presence', defaultAction: '(cqnl:pir-read 15)', defaultValue: 'CLEAR', defaultColor: 'emerald' },
  { qtClass: 'QRotaryEncoder', category: 'hardware', lispKind: 'slider', shortLabel: 'QRotaryEncoder', description: 'EC11 quadrature rotary encoder with push switch.', defaultW: 96, defaultH: 58, defaultLabel: 'EC11', defaultAction: '(cqnl:ec11-read 16 17)', defaultValue: '12', defaultColor: 'violet' },
  { qtClass: 'QTouchPadSensor', category: 'hardware', lispKind: 'button', shortLabel: 'QTouchPadSensor', description: 'Native ESP32 capacitive touch pad electrode.', defaultW: 90, defaultH: 44, defaultLabel: 'Touch', defaultAction: '(cqnl:touch-read 6)', defaultValue: '0', defaultColor: 'sky' },
  { qtClass: 'QHallSensor', category: 'hardware', lispKind: 'display', shortLabel: 'QHallSensor', description: 'Hall-effect magnetic field detector.', defaultW: 108, defaultH: 44, defaultLabel: 'Hall', defaultAction: '(cqnl:hall-read 3)', defaultValue: '12', defaultColor: 'amber' },
  { qtClass: 'QGpsGnssSensor', category: 'hardware', lispKind: 'display', shortLabel: 'QGpsGnssSensor', description: 'UART NMEA GPS/GNSS receiver (NEO-6M).', defaultW: 132, defaultH: 46, defaultLabel: 'NEO-6M', defaultAction: '(cqnl:gps-read 18 17)', defaultValue: '7 sat · FIX', defaultColor: 'emerald' },
  { qtClass: 'QLuxI2cSensor', category: 'hardware', lispKind: 'display', shortLabel: 'QLuxI2cSensor', description: 'I2C ambient light meter (BH1750, lux).', defaultW: 116, defaultH: 44, defaultLabel: 'BH1750', defaultAction: '(cqnl:bh1750-lux 41 42)', defaultValue: '420', defaultColor: 'amber' },
  { qtClass: 'QColorSensor', category: 'hardware', lispKind: 'display', shortLabel: 'QColorSensor', description: 'I2C RGB color sensor (TCS34725).', defaultW: 116, defaultH: 46, defaultLabel: 'TCS34725', defaultAction: '(cqnl:rgb-read 41 42)', defaultValue: '120,200,240', defaultColor: 'sky' },
  { qtClass: 'QPowerMonitor', category: 'hardware', lispKind: 'display', shortLabel: 'QPowerMonitor', description: 'I2C bus voltage/current/power sensor (INA219/INA226).', defaultW: 126, defaultH: 46, defaultLabel: 'INA219', defaultAction: '(cqnl:ina-mw 41 42)', defaultValue: '5.0V 180mA', defaultColor: 'amber' },
  { qtClass: 'QAdc16Sensor', category: 'hardware', lispKind: 'display', shortLabel: 'QAdc16Sensor', description: '16-bit precision I2C ADC (ADS1115).', defaultW: 118, defaultH: 44, defaultLabel: 'ADS1115', defaultAction: '(cqnl:ads-mv 41 42)', defaultValue: '1650', defaultColor: 'violet' },
  { qtClass: 'QLoadCellSensor', category: 'hardware', lispKind: 'display', shortLabel: 'QLoadCellSensor', description: 'HX711 24-bit bridge load cell amplifier (grams).', defaultW: 118, defaultH: 44, defaultLabel: 'HX711', defaultAction: '(cqnl:hx711-g 4 5)', defaultValue: '250', defaultColor: 'emerald' },
  { qtClass: 'QEPaperDisplay', category: 'hardware', lispKind: 'display', shortLabel: 'QEPaperDisplay', description: 'GxEPD2 SPI e-Paper / e-Ink low-power display panel.', defaultW: 132, defaultH: 64, defaultLabel: 'E-Paper', defaultAction: '(cqnl:epd-flush 10 9)', defaultValue: '250x122', defaultColor: 'slate' },
  { qtClass: 'QNeoPixelMatrix', category: 'hardware', lispKind: 'display', shortLabel: 'QNeoPixelMatrix', description: 'WS2812B addressable RGB LED strip or matrix.', defaultW: 128, defaultH: 44, defaultLabel: 'WS2812B', defaultAction: '(cqnl:neopixel-set 38 64)', defaultValue: '8 px · #38BDF8', defaultColor: 'sky' },
  { qtClass: 'QMax7219Matrix', category: 'hardware', lispKind: 'display', shortLabel: 'QMax7219Matrix', description: 'MAX7219 SPI 8×8 LED dot-matrix display.', defaultW: 88, defaultH: 72, defaultLabel: 'MAX7219', defaultAction: '(cqnl:max7219-draw 10 12)', defaultValue: '0xAA55', defaultColor: 'rose' },
  { qtClass: 'QTm1637Display', category: 'hardware', lispKind: 'display', shortLabel: 'QTm1637Display', description: 'TM1637 4-digit 7-segment LED clock display.', defaultW: 120, defaultH: 44, defaultLabel: 'TM1637', defaultAction: '(cqnl:tm1637-show 16 17)', defaultValue: '12:34', defaultColor: 'rose' },
  { qtClass: 'QTouchController', category: 'hardware', lispKind: 'button', shortLabel: 'QTouchController', description: 'Touch panel controller (XPT2046 SPI / FT6336 / CST816S / GT911 I2C).', defaultW: 118, defaultH: 46, defaultLabel: 'Touch IC', defaultAction: '(cqnl:touch-pt 41 42)', defaultValue: '120,120', defaultColor: 'violet' },

  // Extended Qt-Compatible Inputs (15)
  { qtClass: 'QCommandLinkButton', category: 'input', lispKind: 'button', shortLabel: 'QCommandLinkButton', description: 'Vista-style command link action button with subtitle.', defaultW: 156, defaultH: 36, defaultLabel: 'Deploy Node', defaultAction: '(emit 1)', defaultValue: 'Flash firmware', defaultColor: 'sky' },
  { qtClass: 'QDialogButtonBox', category: 'input', lispKind: 'button', shortLabel: 'QDialogButtonBox', description: 'Standard OK / Cancel / Apply dialog button row.', defaultW: 156, defaultH: 28, defaultLabel: 'Confirm', defaultAction: '(emit 0)', defaultValue: 'OK | Cancel | Apply', defaultColor: 'emerald' },
  { qtClass: 'QButtonGroup', category: 'input', lispKind: 'toggle', shortLabel: 'QButtonGroup', description: 'Exclusive segmented choice button group (enum).', defaultW: 152, defaultH: 26, defaultLabel: 'Mode', defaultAction: '(emit 0)', defaultValue: 'Low | Mid | High', defaultColor: 'violet' },
  { qtClass: 'QToggleSwitch', category: 'input', lispKind: 'toggle', shortLabel: 'QToggleSwitch', description: 'Binary sliding toggle switch (bool).', defaultW: 96, defaultH: 24, defaultLabel: 'Relay', defaultAction: '(toggle relay)', defaultValue: 'true', defaultColor: 'emerald' },
  { qtClass: 'QPlainTextEdit', category: 'input', lispKind: 'display', shortLabel: 'QPlainTextEdit', description: 'Lightweight monospace plain-text editor buffer.', defaultW: 156, defaultH: 52, defaultLabel: 'Buffer', defaultAction: '', defaultValue: '(emit 42)\n; ready', defaultColor: 'slate' },
  { qtClass: 'QFontComboBox', category: 'input', lispKind: 'toggle', shortLabel: 'QFontComboBox', description: 'Bitmap/mono font family selector dropdown (enum).', defaultW: 132, defaultH: 26, defaultLabel: 'Font', defaultAction: '', defaultValue: '5x7 | 6x8 | Mono12', defaultColor: 'sky' },
  { qtClass: 'QKeySequenceEdit', category: 'input', lispKind: 'display', shortLabel: 'QKeySequenceEdit', description: 'Keyboard shortcut capture input field.', defaultW: 124, defaultH: 26, defaultLabel: 'Shortcut', defaultAction: '', defaultValue: 'Ctrl+R', defaultColor: 'amber' },
  { qtClass: 'QScrollBar', category: 'input', lispKind: 'slider', shortLabel: 'QScrollBar', description: 'Compact ratio scrollbar track (0..100%).', defaultW: 132, defaultH: 18, defaultLabel: 'Scroll', defaultAction: '(clamp s ban3)', defaultValue: '35', defaultColor: 'slate' },
  { qtClass: 'QTimeEdit', category: 'input', lispKind: 'display', shortLabel: 'QTimeEdit', description: 'HH:MM:SS time picker field.', defaultW: 108, defaultH: 26, defaultLabel: 'Time', defaultAction: '', defaultValue: '12:30:00', defaultColor: 'sky' },
  { qtClass: 'QDateEdit', category: 'input', lispKind: 'display', shortLabel: 'QDateEdit', description: 'YYYY-MM-DD date picker field.', defaultW: 112, defaultH: 26, defaultLabel: 'Date', defaultAction: '', defaultValue: '2027-01-01', defaultColor: 'sky' },
  { qtClass: 'QCalendarWidget', category: 'input', lispKind: 'display', shortLabel: 'QCalendarWidget', description: 'Compact mini month calendar date picker.', defaultW: 152, defaultH: 96, defaultLabel: 'Calendar', defaultAction: '', defaultValue: '2027-01-01', defaultColor: 'sky' },
  { qtClass: 'QColorPicker', category: 'input', lispKind: 'slider', shortLabel: 'QColorPicker', description: 'RGB565 / 24-bit color swatch picker (int).', defaultW: 116, defaultH: 34, defaultLabel: 'Accent', defaultAction: '(emit 3718904)', defaultValue: '#38BDF8', defaultColor: 'sky' },
  { qtClass: 'QInputDialog', category: 'input', lispKind: 'display', shortLabel: 'QInputDialog', description: 'Inline modal text prompt input dialog.', defaultW: 152, defaultH: 58, defaultLabel: 'Prompt', defaultAction: '(emit 1)', defaultValue: 'node-01', defaultColor: 'violet' },
  { qtClass: 'QFileDialog', category: 'input', lispKind: 'display', shortLabel: 'QFileDialog', description: 'Virtual LittleFS / SDMMC file path chooser.', defaultW: 160, defaultH: 62, defaultLabel: 'Open File', defaultAction: '(emit 1)', defaultValue: '/littlefs/app.lisp', defaultColor: 'amber' },
  { qtClass: 'QTouchArea', category: 'input', lispKind: 'button', shortLabel: 'QTouchArea', description: 'Capacitive/resistive pointer coordinate surface (x,y).', defaultW: 120, defaultH: 64, defaultLabel: 'Touch Zone', defaultAction: '(cqnl:touch-xy 0 0)', defaultValue: '60,32', defaultColor: 'violet' },

  // Extended Qt-Compatible Displays & Chrome (8)
  { qtClass: 'QTextBrowser', category: 'display', lispKind: 'display', shortLabel: 'QTextBrowser', description: 'Read-only formatted rich-text / manual viewer.', defaultW: 156, defaultH: 56, defaultLabel: 'Docs', defaultAction: '', defaultValue: 'CQNL Ready\nBAN3 Nominal', defaultColor: 'sky' },
  { qtClass: 'QGraphicsView', category: 'display', lispKind: 'display', shortLabel: 'QGraphicsView', description: 'Static 2D vector scene viewport surface.', defaultW: 144, defaultH: 68, defaultLabel: 'Scene', defaultAction: '', defaultValue: '4 items', defaultColor: 'emerald' },
  { qtClass: 'QChartView', category: 'display', lispKind: 'display', shortLabel: 'QChartView', description: 'Q16.16 telemetry waveform chart display.', defaultW: 164, defaultH: 72, defaultLabel: 'Chart', defaultAction: '', defaultValue: '12,28,24,42,38,54', defaultColor: 'sky' },
  { qtClass: 'QSparkline', category: 'display', lispKind: 'display', shortLabel: 'QSparkline', description: 'Compact inline Q16.16 trend sparkline.', defaultW: 112, defaultH: 28, defaultLabel: 'Trend', defaultAction: '', defaultValue: '10,18,14,29,24,36,42', defaultColor: 'emerald' },
  { qtClass: 'QFramebufferView', category: 'display', lispKind: 'display', shortLabel: 'QFramebufferView', description: 'Embedded /dev/fb1 RGB565 surface mirror.', defaultW: 120, defaultH: 68, defaultLabel: 'FB1', defaultAction: '', defaultValue: 'RGB565', defaultColor: 'sky' },
  { qtClass: 'QSplashScreen', category: 'chrome', lispKind: 'label', shortLabel: 'QSplashScreen', description: 'Boot splash banner displaying firmware version.', defaultW: 160, defaultH: 64, defaultLabel: 'CQNL Boot', defaultAction: '', defaultValue: 'v0.1 · 0 heap', defaultColor: 'violet' },
  { qtClass: 'QProgressDialog', category: 'chrome', lispKind: 'display', shortLabel: 'QProgressDialog', description: 'Modal ratio progress dialog with cancel cue.', defaultW: 156, defaultH: 54, defaultLabel: 'Flashing', defaultAction: '', defaultValue: '64', defaultColor: 'amber' },
  { qtClass: 'QToolTip', category: 'chrome', lispKind: 'label', shortLabel: 'QToolTip', description: 'Compact inline contextual hint tooltip.', defaultW: 124, defaultH: 24, defaultLabel: 'Tip', defaultAction: '', defaultValue: 'Hold 2s to reset', defaultColor: 'slate' },

  // Structured Data Views (4 new; QListWidget & QTableWidget also under 'view')
  { qtClass: 'QTreeWidget', category: 'view', lispKind: 'display', shortLabel: 'QTreeWidget', description: 'Hierarchical expandable node tree view (enum).', defaultW: 156, defaultH: 72, defaultLabel: 'Tree', defaultAction: '', defaultValue: 'root|io|wifi|fb1', defaultColor: 'sky' },
  { qtClass: 'QColumnView', category: 'view', lispKind: 'display', shortLabel: 'QColumnView', description: 'Miller-column master/detail browser view (enum).', defaultW: 168, defaultH: 64, defaultLabel: 'Columns', defaultAction: '', defaultValue: 'src|core|vm', defaultColor: 'violet' },
  { qtClass: 'QHeaderView', category: 'view', lispKind: 'label', shortLabel: 'QHeaderView', description: 'Section column header bar for table/tree views.', defaultW: 168, defaultH: 20, defaultLabel: 'Header', defaultAction: '', defaultValue: 'ID | Type | Val', defaultColor: 'slate' },
  { qtClass: 'QToolBox', category: 'view', lispKind: 'toggle', shortLabel: 'QToolBox', description: 'Accordion stacked drawer selector (enum).', defaultW: 148, defaultH: 68, defaultLabel: 'ToolBox', defaultAction: '', defaultValue: 'GPIO | I2C | Radio', defaultColor: 'emerald' },

  // Containers, Dock & Layout Primitives (4)
  { qtClass: 'QDockWidget', category: 'container', lispKind: 'label', shortLabel: 'QDockWidget', description: 'Titled dockable side panel container.', defaultW: 156, defaultH: 72, defaultLabel: 'Dock', defaultAction: '', defaultValue: 'Inspector', defaultColor: 'slate' },
  { qtClass: 'QMdiArea', category: 'container', lispKind: 'label', shortLabel: 'QMdiArea', description: 'Multi-document subwindow workspace container.', defaultW: 168, defaultH: 80, defaultLabel: 'Workspace', defaultAction: '', defaultValue: 'Sub 1 | Sub 2', defaultColor: 'slate' },
  { qtClass: 'QFormLayout', category: 'container', lispKind: 'label', shortLabel: 'QFormLayout', description: 'Two-column label/field form layout anchor.', defaultW: 156, defaultH: 60, defaultLabel: 'Form', defaultAction: '', defaultValue: '2-col Form', defaultColor: 'slate' },
  { qtClass: 'QSpacerItem', category: 'container', lispKind: 'label', shortLabel: 'QSpacerItem', description: 'Zero-draw proportional layout spacer item.', defaultW: 64, defaultH: 18, defaultLabel: 'Spacer', defaultAction: '', defaultValue: '', defaultColor: 'slate' },
];

export interface QtCanvasWidget {
  id: string;
  qtClass: QtElementClass;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  action: string;
  value: string;
  color: QtAccentColor;
  partId?: string;
  hwInterface?: string;
  pins?: number[];
  unit?: string;
  /** Optional container nesting (HWA := (. HWA HWA[])). Absent or undefined = Root Screen. */
  parentId?: string;
  /** Auto-layout inner gap in integer pixels (compile-time static ESP32 layout). */
  layoutGap?: number;
  /** Container inner padding in integer pixels (compile-time static ESP32 layout). */
  layoutPadding?: number;
  /** Column count for QGridLayout (default 2). */
  layoutCols?: number;
  /** Active visible child index for QTabWidget / QStackedWidget (default 0). */
  activeChildIdx?: number;
  /** Optional base font size in px (clamped 7..28). */
  fontSize?: number;
  /** Optional base font bold toggle. */
  fontBold?: boolean;
  /** Optional base font italic toggle. */
  fontItalic?: boolean;
  /** Optional proportional weight inside QVBoxLayout / QHBoxLayout / QSplitter (default 1). */
  layoutWeight?: number;
  /** Optional fixed integer span (height in QVBoxLayout, width in QHBoxLayout). */
  layoutFixedSize?: number;
}

export const MIN_QT_FONT_SIZE = 7;
export const MAX_QT_FONT_SIZE = 28;

export function clampFontSize(size?: number): number | undefined {
  if (size === undefined || !Number.isFinite(size)) return undefined;
  return Math.max(MIN_QT_FONT_SIZE, Math.min(MAX_QT_FONT_SIZE, Math.round(size)));
}

export function defaultBaseFontSizeForClass(qtClass: QtElementClass, compact = false): number {
  const scale = compact ? 0.85 : 1;
  let base = 10;
  switch (qtClass) {
    case 'QLCDNumber':
      base = compact ? 14 : 16;
      break;
    case 'QLineEdit':
    case 'QPushButton':
      base = 11;
      break;
    case 'QLabel':
    case 'QToolButton':
    case 'QDateTimeEdit':
      base = 10;
      break;
    case 'QProgressBar':
    case 'QStatusBar':
    case 'QMenuBar':
    case 'QToolBar':
    case 'QTabWidget':
    case 'QGroupBox':
    case 'QTableWidget':
      base = 8.5;
      break;
    default:
      base = 9;
      break;
  }
  return Math.max(MIN_QT_FONT_SIZE, Math.round(base * scale * 2) / 2);
}

export function getEffectiveBaseFont(
  widget: Pick<QtCanvasWidget, 'qtClass' | 'fontSize' | 'fontBold' | 'fontItalic'>,
  compact = false
): { fontSize: number; fontBold: boolean; fontItalic: boolean } {
  const customSize = clampFontSize(widget.fontSize);
  const defaultBold =
    widget.qtClass === 'QLCDNumber' ||
    widget.qtClass === 'QLineEdit' ||
    widget.qtClass === 'QPushButton' ||
    widget.qtClass === 'QToolButton' ||
    widget.qtClass === 'QGroupBox';
  return {
    fontSize: customSize ?? defaultBaseFontSizeForClass(widget.qtClass, compact),
    fontBold: widget.fontBold ?? defaultBold,
    fontItalic: Boolean(widget.fontItalic),
  };
}

export function formatFontFlagsCpp(widget: Pick<QtCanvasWidget, 'fontBold' | 'fontItalic'>): number {
  return (widget.fontBold ? 1 : 0) | (widget.fontItalic ? 2 : 0);
}

export function formatFontStyleBadge(
  widget: Pick<QtCanvasWidget, 'fontSize' | 'fontBold' | 'fontItalic'>
): string {
  const parts: string[] = [];
  if (widget.fontSize) parts.push(`${clampFontSize(widget.fontSize)}px`);
  if (widget.fontBold) parts.push('B');
  if (widget.fontItalic) parts.push('I');
  return parts.join(' ');
}

export function getCatalogItem(qtClass: QtElementClass): QtElementCatalogItem {
  return QT_ELEMENT_CATALOG.find((c) => c.qtClass === qtClass) ?? QT_ELEMENT_CATALOG[0];
}

export function clampWidgetToScreen(
  widget: QtCanvasWidget,
  screenW: number,
  screenH: number
): QtCanvasWidget {
  const safeW = Math.max(24, Math.min(screenW, widget.w));
  const safeH = Math.max(14, Math.min(screenH, widget.h));
  const safeX = Math.max(0, Math.min(screenW - safeW, Math.round(widget.x)));
  const safeY = Math.max(0, Math.min(screenH - safeH, Math.round(widget.y)));
  return { ...widget, x: safeX, y: safeY, w: safeW, h: safeH };
}

export function getCircleSafeInsets(diameter: number): { radius: number; safeRadius: number; inset: number } {
  const radius = diameter / 2;
  const inset = Math.round(diameter * 0.06);
  return { radius, safeRadius: Math.max(16, radius - inset), inset };
}

export function isPointInsideCircle(x: number, y: number, diameter: number, inset = 0): boolean {
  const r = diameter / 2 - inset;
  const dx = x - diameter / 2;
  const dy = y - diameter / 2;
  return dx * dx + dy * dy <= r * r + 0.5;
}

export function clampWidgetToCircle(
  widget: QtCanvasWidget,
  diameter: number,
  inset = 4
): QtCanvasWidget {
  const maxDim = Math.max(24, Math.round(diameter * 0.82));
  const safeW = Math.max(24, Math.min(maxDim, widget.w));
  const safeH = Math.max(14, Math.min(maxDim, widget.h));
  const cx = diameter / 2;
  const cy = diameter / 2;
  const safeR = Math.max(safeW / 2, safeH / 2, diameter / 2 - inset);
  let wx = Math.round(widget.x);
  let wy = Math.round(widget.y);
  const wcx = wx + safeW / 2;
  const wcy = wy + safeH / 2;
  const dx = wcx - cx;
  const dy = wcy - cy;
  const dist = Math.hypot(dx, dy);
  const cornerDist = Math.hypot(Math.abs(dx) + safeW / 2, Math.abs(dy) + safeH / 2);

  if (cornerDist > safeR) {
    const allowedCenterR = Math.max(0, Math.sqrt(Math.max(0, safeR * safeR - Math.pow(Math.min(safeW, safeH) / 2, 2))) - Math.max(safeW, safeH) / 4);
    const targetDist = Math.min(dist, Math.max(0, safeR - Math.hypot(safeW / 2, safeH / 2) * 0.72));
    if (dist > 0.001) {
      const clampedR = Math.min(dist, Math.max(targetDist, allowedCenterR * 0.5));
      const scale = clampedR / dist;
      wx = Math.round(cx + dx * scale - safeW / 2);
      wy = Math.round(cy + dy * scale - safeH / 2);
    } else {
      wx = Math.round(cx - safeW / 2);
      wy = Math.round(cy - safeH / 2);
    }
  }

  return clampWidgetToScreen({ ...widget, x: wx, y: wy, w: safeW, h: safeH }, diameter, diameter);
}

export function defaultWysiwygWidgets(
  profile: Esp32DisplayProfile,
  preset: 'calculator' | 'sensor' | 'nested' | 'multipage' | 'blank' = 'calculator'
): QtCanvasWidget[] {
  if (preset === 'blank') {
    return [];
  }
  if (preset === 'nested') {
    return createNestedDashboardPreset(profile);
  }
  if (preset === 'multipage') {
    return createMultiPageTabbedPreset(profile);
  }

  const meta = getEsp32Profile(profile);
  const w = meta.hasScreen ? meta.width : 240;
  const h = meta.hasScreen ? meta.height : 240;

  if (meta.shape === 'round') {
    const scale = w / 240;
    const sc = (n: number) => Math.round(n * scale);
    if (preset === 'sensor') {
      return [
        { id: 'hdr', qtClass: 'QLabel', label: 'Dial', x: sc(64), y: sc(24), w: sc(112), h: sc(18), action: '', value: `${meta.short} Node`, color: 'slate' },
        { id: 'lcd', qtClass: 'QLCDNumber', label: 'Reading', x: sc(46), y: sc(52), w: sc(148), h: sc(44), action: '(emit 8192)', value: '8192', color: 'emerald' },
        { id: 'dial', qtClass: 'QDial', label: 'Gain', x: sc(80), y: sc(104), w: sc(80), h: sc(58), action: '(clamp g ban3)', value: '64', color: 'violet' },
        { id: 'bar', qtClass: 'QProgressBar', label: 'DMA', x: sc(52), y: sc(168), w: sc(136), h: sc(16), action: '', value: '28', color: 'amber' },
        { id: 'btn', qtClass: 'QPushButton', label: 'Step', x: sc(76), y: sc(192), w: sc(88), h: sc(26), action: '(* 6 7)', value: '', color: 'sky' },
      ];
    }
    return [
      { id: 'title', qtClass: 'QLabel', label: 'WatchCalc', x: sc(62), y: sc(22), w: sc(116), h: sc(18), action: '', value: `${meta.short} Calc`, color: 'slate' },
      { id: 'disp', qtClass: 'QLCDNumber', label: 'Display', x: sc(42), y: sc(44), w: sc(156), h: sc(40), action: '(* 6 7)', value: '42', color: 'sky' },
      { id: 'b7', qtClass: 'QPushButton', label: '7', x: sc(36), y: sc(94), w: sc(38), h: sc(28), action: '(push 7)', value: '', color: 'slate' },
      { id: 'b8', qtClass: 'QPushButton', label: '8', x: sc(80), y: sc(94), w: sc(38), h: sc(28), action: '(push 8)', value: '', color: 'slate' },
      { id: 'b9', qtClass: 'QPushButton', label: '9', x: sc(124), y: sc(94), w: sc(38), h: sc(28), action: '(push 9)', value: '', color: 'slate' },
      { id: 'bmul', qtClass: 'QPushButton', label: '×', x: sc(168), y: sc(94), w: sc(36), h: sc(28), action: '(* 6 7)', value: '', color: 'sky' },
      { id: 'b4', qtClass: 'QPushButton', label: '4', x: sc(36), y: sc(128), w: sc(38), h: sc(28), action: '(push 4)', value: '', color: 'slate' },
      { id: 'b5', qtClass: 'QPushButton', label: '5', x: sc(80), y: sc(128), w: sc(38), h: sc(28), action: '(push 5)', value: '', color: 'slate' },
      { id: 'b6', qtClass: 'QPushButton', label: '6', x: sc(124), y: sc(128), w: sc(38), h: sc(28), action: '(push 6)', value: '', color: 'slate' },
      { id: 'badd', qtClass: 'QPushButton', label: '+', x: sc(168), y: sc(128), w: sc(36), h: sc(28), action: '(+ 6 7)', value: '', color: 'sky' },
      { id: 'bclr', qtClass: 'QPushButton', label: 'C', x: sc(54), y: sc(162), w: sc(40), h: sc(28), action: '(reset 0)', value: '', color: 'rose' },
      { id: 'b0', qtClass: 'QPushButton', label: '0', x: sc(100), y: sc(162), w: sc(40), h: sc(28), action: '(push 0)', value: '', color: 'slate' },
      { id: 'beq', qtClass: 'QPushButton', label: '=', x: sc(146), y: sc(162), w: sc(40), h: sc(28), action: '(* 6 7)', value: '', color: 'emerald' },
      { id: 'bar', qtClass: 'QProgressBar', label: 'FB1', x: sc(74), y: sc(196), w: sc(92), h: sc(14), action: '', value: '42', color: 'emerald' },
    ];
  }

  if (preset === 'sensor') {
    if (profile === 'ssd1306_128') {
      return [
        { id: 'hdr', qtClass: 'QLabel', label: 'Node', x: 4, y: 2, w: 68, h: 14, action: '', value: 'ESP32', color: 'slate' },
        { id: 'lcd', qtClass: 'QLCDNumber', label: 'Temp', x: 4, y: 18, w: 120, h: 24, action: '(emit 24)', value: '24', color: 'emerald' },
        { id: 'bar', qtClass: 'QProgressBar', label: 'SRAM', x: 4, y: 46, w: 120, h: 14, action: '', value: '18', color: 'sky' },
      ];
    }
    return [
      { id: 'hdr', qtClass: 'QLabel', label: 'Header', x: 12, y: 10, w: w - 24, h: 20, action: '', value: 'CQNL Sensor Node', color: 'slate' },
      { id: 'lcd', qtClass: 'QLCDNumber', label: 'Reading', x: 12, y: 36, w: w - 24, h: 46, action: '(emit 8192)', value: '8192', color: 'emerald' },
      { id: 'gain', qtClass: 'QSlider', label: 'BAN3 Gain', x: 12, y: 94, w: w - 24, h: 28, action: '(clamp g ban3)', value: '64', color: 'violet' },
      { id: 'grd', qtClass: 'QCheckBox', label: 'BAN3 Guard', x: 12, y: 132, w: 130, h: 24, action: '(toggle guard)', value: 'true', color: 'emerald' },
      { id: 'bar', qtClass: 'QProgressBar', label: 'DMA Load', x: 12, y: 168, w: w - 24, h: 20, action: '', value: '35', color: 'amber' },
      { id: 'btn', qtClass: 'QPushButton', label: 'Step Frame', x: 12, y: h - 38, w: w - 24, h: 28, action: '(* 6 7)', value: '', color: 'sky' },
    ];
  }

  // Calculator preset sized precisely per screen geometry
  if (profile === 'ssd1306_128') {
    return [
      { id: 'disp', qtClass: 'QLineEdit', label: 'Out', x: 4, y: 4, w: 120, h: 20, action: '(emit 42)', value: '42', color: 'sky' },
      { id: 'b6', qtClass: 'QPushButton', label: '6', x: 4, y: 28, w: 28, h: 16, action: '(push 6)', value: '', color: 'slate' },
      { id: 'bmul', qtClass: 'QPushButton', label: '×', x: 35, y: 28, w: 28, h: 16, action: '(* 6 7)', value: '', color: 'sky' },
      { id: 'b7', qtClass: 'QPushButton', label: '7', x: 66, y: 28, w: 28, h: 16, action: '(push 7)', value: '', color: 'slate' },
      { id: 'beq', qtClass: 'QPushButton', label: '=', x: 97, y: 28, w: 27, h: 16, action: '(* 6 7)', value: '', color: 'emerald' },
      { id: 'bar', qtClass: 'QProgressBar', label: 'FB0', x: 4, y: 48, w: 120, h: 12, action: '', value: '42', color: 'emerald' },
    ];
  }

  const pad = 10;
  const cols = 4;
  const gap = 6;
  const btnW = Math.floor((w - pad * 2 - gap * (cols - 1)) / cols);
  const btnH = profile === 'st7789_240' ? 30 : 28;
  const dispH = 44;
  const row0Y = pad + 24 + dispH + 10;

  const keys: Array<{ id: string; label: string; action: string; color: QtAccentColor }> = [
    { id: 'b7', label: '7', action: '(push 7)', color: 'slate' },
    { id: 'b8', label: '8', action: '(push 8)', color: 'slate' },
    { id: 'b9', label: '9', action: '(push 9)', color: 'slate' },
    { id: 'bdiv', label: '÷', action: '(/ a b)', color: 'sky' },
    { id: 'b4', label: '4', action: '(push 4)', color: 'slate' },
    { id: 'b5', label: '5', action: '(push 5)', color: 'slate' },
    { id: 'b6', label: '6', action: '(push 6)', color: 'slate' },
    { id: 'bmul', label: '×', action: '(* 6 7)', color: 'sky' },
    { id: 'b1', label: '1', action: '(push 1)', color: 'slate' },
    { id: 'b2', label: '2', action: '(push 2)', color: 'slate' },
    { id: 'b3', label: '3', action: '(push 3)', color: 'slate' },
    { id: 'bsub', label: '−', action: '(- a b)', color: 'sky' },
    { id: 'bclr', label: 'C', action: '(reset 0)', color: 'rose' },
    { id: 'b0', label: '0', action: '(push 0)', color: 'slate' },
    { id: 'beq', label: '=', action: '(* 6 7)', color: 'emerald' },
    { id: 'badd', label: '+', action: '(+ a b)', color: 'sky' },
  ];

  const list: QtCanvasWidget[] = [
    { id: 'title', qtClass: 'QLabel', label: 'CalcTitle', x: pad, y: pad, w: w - pad * 2, h: 18, action: '', value: 'CQNL Calc · Qt<T>', color: 'slate' },
    { id: 'disp', qtClass: 'QLCDNumber', label: 'Display', x: pad, y: pad + 22, w: w - pad * 2, h: dispH, action: '(* 6 7)', value: '42', color: 'sky' },
  ];

  keys.forEach((k, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    list.push({
      id: k.id,
      qtClass: 'QPushButton',
      label: k.label,
      x: pad + col * (btnW + gap),
      y: row0Y + row * (btnH + gap),
      w: btnW,
      h: btnH,
      action: k.action,
      value: '',
      color: k.color,
    });
  });

  return list;
}

export interface GeneratedWysiwygCode {
  lisp: string;
  asm: string;
  cpp: string;
  html: string;
}

function sanitizeSym(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_]/g, '_').replace(/^_+|_+$/g, '') || 'ui_app';
}

export function generateWysiwygCode(
  widgets: QtCanvasWidget[],
  appName: string,
  profile: Esp32DisplayProfile
): GeneratedWysiwygCode {
  const meta = getEsp32Profile(profile);
  const w = meta.hasScreen ? meta.width : 240;
  const h = meta.hasScreen ? meta.height : 240;
  const safeName = sanitizeSym(appName);

  const layout = resolveStaticLayout(widgets, w, h);
  const hwaTreeComment = formatHwaHierarchySexpr(widgets, w, h)
    .split('\n')
    .map((line) => `;   ${line}`)
    .join('\n');

  const lispRows = layout.resolved.map((entry) => {
    const item = entry.widget;
    const kind = getCatalogItem(item.qtClass).lispKind;
    const parentSym = entry.parentId ? sanitizeSym(entry.parentId) : 'root';
    return `  '(${sanitizeSym(item.id)} ${kind} ${parentSym} "${item.label.replace(/"/g, '\\"')}")`;
  });

  const sampleEvalWidget = widgets.find((item) => /\([+\-*/]\s+\d+\s+\d+\)/.test(item.action));
  const sampleExpr = sampleEvalWidget
    ? sampleEvalWidget.action.match(/\([+\-*/]\s+\d+\s+\d+\)/)?.[0] ?? '(* 6 7)'
    : '(* 6 7)';

  const lisp = `; Qt<T> WYSIWYG Generated UI — ${appName}
; Target: ${meta.label} (${w}x${h}) · ${layout.resolved.length} elements · depth ${layout.maxDepth} · 0 runtime heap
; HWA := (. HWA HWA[]) && HWA := (. asm (. lisp ()))
${hwaTreeComment}
(define ui_name '${safeName})
(define ui_widgets (list
${lispRows.join('\n') || "  '(empty label root \"Empty\")"}
))
(define HWA (. asm (. Qt<T> (. lisp ()))))

(emit HWA)
(emit ui_name)
(emit ${layout.resolved.length})
(emit ${sampleExpr})`;

  const compiled = compileLispToAsm(lisp);
  const asm = compiled.errors.length === 0 ? compiled.asm : `; Fix syntax error: ${compiled.errors[0].message}`;

  const cppWidgets = layout.resolved
    .map((entry) => {
      const item = entry.widget;
      const partAttr = item.partId ?? '';
      const pinsAttr = item.pins && item.pins.length > 0 ? item.pins.join(',') : '';
      const parentAttr = entry.parentId ?? '';
      const visFlag = entry.visible ? 1 : 0;
      const effFont = getEffectiveBaseFont(item, profile === 'ssd1306_128');
      const fontPx = Math.round(effFont.fontSize);
      const fontFlags = formatFontFlagsCpp({ fontBold: effFont.fontBold, fontItalic: effFont.fontItalic });
      const activeIdx = Math.max(0, Math.round(item.activeChildIdx ?? 0));
      const safeLabel = (item.label ?? '').replace(/"/g, '\\"');
      const safeValue = (item.value ?? '').replace(/"/g, '\\"');
      const safeAction = (item.action ?? '').replace(/"/g, '\\"');
      return `  { "${item.id}", "${item.qtClass}", "${safeLabel}", ${entry.absX}, ${entry.absY}, ${entry.absW}, ${entry.absH}, "${safeValue}", "${safeAction}", "${item.color}", "${partAttr}", "${pinsAttr}", "${parentAttr}", ${entry.depth}, ${visFlag}, ${fontPx}, ${fontFlags}, ${activeIdx} },`;
    })
    .join('\n');

  const cpp = `// Auto-generated zero-moc Qt<T> Static UI Layout for /dev/fb1 (${meta.driver} ${w}x${h})
// Compile-time flattened HWA := (. HWA HWA[]) tree — 0 runtime layout solver, 0 heap malloc (${layout.staticTableBytes}B flash table).
// /dev/fb0 = CQNL heartbeat pixel provenance | /dev/fb1 = Qt<T> App View UI surface.
#pragma once
#include <cstdint>

// font_flags bit0 = bold, bit1 = italic
struct QtFb1Widget {
  const char* id;
  const char* qt_class;
  const char* label;
  int16_t x, y, w, h;
  const char* value;
  const char* lisp_action;
  const char* accent;
  const char* part_id;
  const char* safe_pins;
  const char* parent_id;
  uint8_t depth;
  uint8_t visible;
  uint8_t font_size;
  uint8_t font_flags;
  uint8_t active_child;
};

static constexpr int CQNL_UI_W = ${w};
static constexpr int CQNL_UI_H = ${h};
static constexpr int CQNL_UI_ROUND = ${meta.shape === 'round' ? 1 : 0};
static constexpr int CQNL_UI_COUNT = ${layout.resolved.length};
static constexpr int CQNL_UI_MAX_DEPTH = ${layout.maxDepth};

static const QtFb1Widget CQNL_UI_WIDGETS[] = {
${cppWidgets || '  // (empty layout — built from ())'}
};

template <typename DrawFn>
inline void cqnl_render_qt_fb1(DrawFn&& draw_rect, const char* live_result) {
  for (int i = 0; i < CQNL_UI_COUNT; ++i) {
    const auto& el = CQNL_UI_WIDGETS[i];
    if (!el.visible) continue;
    draw_rect(el.x, el.y, el.w, el.h, el.qt_class, el.label, el.value, el.accent, el.font_size, el.font_flags, live_result);
  }
}`;

  const roundRadius = meta.shape === 'round' ? '50%' : '8px';
  const safeTitle = appName.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const html = `<!doctype html>
<html>
<head><meta charset="utf-8"><title>${safeTitle} — ESP32 /dev/fb1 UI</title></head>
<body style="background:#050b14;color:#e2e8f0;font-family:monospace;text-align:center;padding:24px">
  <h3>${safeTitle} · ${meta.driver} (${w}×${h}${meta.shape === 'round' ? ' Round' : ''}) · /dev/fb1 UI</h3>
  <canvas id="fb1" width="${w}" height="${h}" tabindex="0" style="border:2px solid #334155;border-radius:${roundRadius};image-rendering:pixelated;cursor:crosshair;outline:none"></canvas>
  <p style="color:#94a3b8;font-size:12px">Heartbeat provenance: /fb0.bin · Qt&lt;T&gt; UI surface: /fb1.bin</p>
  <pre id="inp" style="color:#86efac;font-size:11px">Input: click, move, wheel, or type keys (sent to POST /input)</pre>
  <script>
    const cv = document.getElementById('fb1');
    const ctx = cv.getContext('2d');
    const inp = document.getElementById('inp');
    function fbCoord(ev) {
      const r = cv.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(${w - 1}, Math.round((ev.clientX - r.left) * (${w} / r.width)))),
        y: Math.max(0, Math.min(${h - 1}, Math.round((ev.clientY - r.top) * (${h} / r.height))))
      };
    }
    function postInput(payload) {
      inp.textContent = 'Input: ' + payload.type + (payload.x != null ? ' (' + payload.x + ',' + payload.y + ')' : '') + (payload.key ? ' key=' + payload.key : '');
      fetch('/input', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }).catch(() => {});
    }
    let lastMove = 0;
    cv.addEventListener('mousemove', (e) => {
      const now = Date.now();
      if (now - lastMove < 60) return;
      lastMove = now;
      const p = fbCoord(e);
      postInput({ type: 'mousemove', x: p.x, y: p.y, buttons: e.buttons });
    });
    cv.addEventListener('mousedown', (e) => { cv.focus(); const p = fbCoord(e); postInput({ type: 'mousedown', x: p.x, y: p.y, button: e.button }); });
    cv.addEventListener('mouseup', (e) => { const p = fbCoord(e); postInput({ type: 'mouseup', x: p.x, y: p.y, button: e.button }); });
    cv.addEventListener('click', (e) => { const p = fbCoord(e); postInput({ type: 'click', x: p.x, y: p.y, button: e.button }); });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); const p = fbCoord(e); postInput({ type: 'wheel', x: p.x, y: p.y, dy: Math.round(e.deltaY) }); }, { passive: false });
    window.addEventListener('keydown', (e) => {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      postInput({ type: 'keydown', key: e.key, code: e.code });
    });
    window.addEventListener('keyup', (e) => {
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      postInput({ type: 'keyup', key: e.key, code: e.code });
    });
    async function poll() {
      const r = await fetch('/fb1.bin');
      const buf = new Uint8Array(await r.arrayBuffer());
      const img = ctx.createImageData(${w}, ${h});
      // Blit exact /dev/fb1 UI bytes (${meta.bpp === 1 ? '1bpp SSD1306' : 'RGB565'})
      for (let i = 0; i < ${w * h}; i++) {
        const px = i * 4;
        ${
          meta.bpp === 1
            ? `const on = (buf[i >> 3] >> (7 - (i & 7))) & 1; img.data[px]=on?165:3; img.data[px+1]=on?243:17; img.data[px+2]=on?252:23; img.data[px+3]=255;`
            : `const c = (buf[i*2] << 8) | buf[i*2+1]; img.data[px]=((c>>11)&31)<<3; img.data[px+1]=((c>>5)&63)<<2; img.data[px+2]=(c&31)<<3; img.data[px+3]=255;`
        }
      }
      ctx.putImageData(img, 0, 0);
    }
    setInterval(poll, 250);
    poll();
  </script>
</body>
</html>`;

  return { lisp, asm, cpp, html };
}
