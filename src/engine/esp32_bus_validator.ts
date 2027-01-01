/**
 * Pure-logic ESP32 Bus & Peripheral Pin Conflict Validator.
 *
 * Validates attached Qt<T> hardware peripherals and board display configs across
 * ESP32, ESP32-S2, ESP32-S3, ESP32-C3, and ESP32-C6:
 *   - Shared I2C SDA/SCL is allowed; duplicate 7-bit I2C addresses are errors.
 *   - Shared SPI MOSI/MISO/SCLK is allowed; duplicate SPI CS pins are errors.
 *   - ADC2 pins trigger a warning when Wi-Fi is active.
 *   - Input-only GPIOs (classic ESP32 GPIO 34–39) trigger an error on output pins.
 *   - Strapping, USB, Flash, and Octal PSRAM pins are checked per chip family.
 */

import {
  CQNL_NATIVE_BINDINGS,
  getNativeBindingForPart,
  getNativeBindingForQtClass,
  isHardwareQtClass,
  type CqnlNativeBinding,
} from './cqnl_native';
import {
  getEsp32Chip,
  validateEsp32Pins,
  type Esp32BoardConfig,
  type Esp32ChipVariantId,
  type PinIssue,
} from './esp32s3';
import type { QtCanvasWidget } from './qt_wysiwyg';

export type BusIssueCategory =
  | 'i2c_addr_conflict'
  | 'spi_cs_conflict'
  | 'adc2_wifi'
  | 'input_only'
  | 'strapping'
  | 'reserved'
  | 'out_of_range'
  | 'pin_collision'
  | 'bus_shared_ok';

export interface BusPinIssue extends PinIssue {
  category: BusIssueCategory;
  widgetIds?: string[];
  i2cAddress?: number;
}

export interface BusValidationOptions {
  /** Assume Wi-Fi radio is active (triggers ADC2 conflict warnings). Default: true when chip has Wi-Fi. */
  wifiEnabled?: boolean;
  /** Optional override binding list for unit tests. */
  bindings?: ReadonlyArray<CqnlNativeBinding>;
}

/** ADC2 GPIOs that cannot be read reliably while Wi-Fi is active. */
export const CHIP_ADC2_PINS: Partial<Record<Esp32ChipVariantId, ReadonlyArray<number>>> = {
  esp32: [0, 2, 4, 12, 13, 14, 15, 25, 26, 27],
  esp32_s2: [11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
  esp32_s3: [11, 12, 13, 14, 15, 16, 17, 18, 19, 20],
  esp32_c3: [5],
};

/** Input-only GPIOs (no internal pull-up/pull-down or output driver). */
export const CHIP_INPUT_ONLY_PINS: Partial<Record<Esp32ChipVariantId, ReadonlyArray<number>>> = {
  esp32: [34, 35, 36, 37, 38, 39],
};

function fmtAddr(addr: number): string {
  return `0x${addr.toString(16).toUpperCase().padStart(2, '0')}`;
}

export function isOutputDriverBinding(binding: CqnlNativeBinding): boolean {
  return (
    binding.hwKind === 'display' ||
    binding.hwKind === 'actuator' ||
    binding.hwKind === 'audio' ||
    binding.bus === 'pwm' ||
    binding.bus === 'onewire'
  );
}

/**
 * Validates both base board/display pins and all attached peripheral widgets.
 * Returns structured issues sorted with errors first.
 */
export function validatePeripheralBusConflicts(
  config: Esp32BoardConfig,
  widgets: ReadonlyArray<QtCanvasWidget>,
  options?: BusValidationOptions
): BusPinIssue[] {
  const chip = getEsp32Chip(config.chip);
  const wifiEnabled = options?.wifiEnabled ?? chip.hasWifi;
  const bindingPool = options?.bindings ?? CQNL_NATIVE_BINDINGS;
  const lookupPart = (id: string) => bindingPool.find((b) => b.partId === id) ?? getNativeBindingForPart(id);

  const issues: BusPinIssue[] = [];

  // 1. Base display/board pin checks
  for (const baseIssue of validateEsp32Pins(config)) {
    const msg = baseIssue.message.toLowerCase();
    const category: BusIssueCategory = msg.includes('strapping')
      ? 'strapping'
      : msg.includes('out of')
        ? 'out_of_range'
        : msg.includes('collides')
          ? 'pin_collision'
          : 'reserved';
    issues.push({ ...baseIssue, category });
  }

  // 2. Classic ESP32 input-only pin guard for base output pins
  const inputOnly = new Set(CHIP_INPUT_ONLY_PINS[chip.id] ?? []);
  const adc2 = new Set(CHIP_ADC2_PINS[chip.id] ?? []);
  const baseOutPins: Array<[string, number]> = [
    ['MOSI', config.pins.mosi],
    ['SCLK', config.pins.sclk],
    ['CS', config.pins.cs],
    ['DC', config.pins.dc],
    ['RST', config.pins.rst],
    ['BL', config.pins.bl],
    ['LED', config.pins.led],
  ];
  for (const [name, gpio] of baseOutPins) {
    if (inputOnly.has(gpio)) {
      issues.push({
        severity: 'error',
        category: 'input_only',
        pinName: name,
        gpio,
        message: `${name} on ${chip.short} GPIO${gpio} is input-only (no output driver).`,
      });
    }
  }

  // 3. Peripheral-level bus & pin checks
  const i2cAddrMap = new Map<string, Array<{ widgetId: string; partId: string; binding: CqnlNativeBinding }>>();
  const spiCsMap = new Map<number, Array<{ widgetId: string; partId: string }>>();

  for (const w of widgets) {
    const binding =
      (w.partId ? lookupPart(w.partId) : undefined) ??
      (isHardwareQtClass(w.qtClass) ? getNativeBindingForQtClass(w.qtClass) : undefined);
    if (!binding) continue;
    const pins = w.pins && w.pins.length > 0 ? w.pins : binding.defaultPins;

    // Range, reserved, strapping, input-only, ADC2+Wi-Fi checks
    pins.forEach((gpio, idx) => {
      const label = `${w.id}[p${idx}]`;
      if (!Number.isInteger(gpio) || gpio < 0 || gpio > chip.maxGpio) {
        issues.push({
          severity: 'error',
          category: 'out_of_range',
          pinName: label,
          gpio,
          widgetIds: [w.id],
          message: `${w.id} (${binding.partId}) GPIO${gpio} exceeds ${chip.short} range (0–${chip.maxGpio}).`,
        });
        return;
      }
      if (chip.usbPins.includes(gpio)) {
        issues.push({
          severity: 'error',
          category: 'reserved',
          pinName: label,
          gpio,
          widgetIds: [w.id],
          message: `${w.id} (${binding.partId}) uses USB D-/D+ pin GPIO${gpio} on ${chip.short}.`,
        });
      } else if (chip.flashPins.includes(gpio)) {
        issues.push({
          severity: 'error',
          category: 'reserved',
          pinName: label,
          gpio,
          widgetIds: [w.id],
          message: `${w.id} (${binding.partId}) uses internal Flash pin GPIO${gpio} on ${chip.short}.`,
        });
      } else if (config.psramOctal && chip.octalPsramPins.includes(gpio)) {
        issues.push({
          severity: 'error',
          category: 'reserved',
          pinName: label,
          gpio,
          widgetIds: [w.id],
          message: `${w.id} (${binding.partId}) uses PSRAM pin GPIO${gpio} on ${chip.short}.`,
        });
      } else if (chip.strappingPins.includes(gpio)) {
        issues.push({
          severity: 'warning',
          category: 'strapping',
          pinName: label,
          gpio,
          widgetIds: [w.id],
          message: `${w.id} (${binding.partId}) uses strapping pin GPIO${gpio} on ${chip.short}.`,
        });
      }

      if (inputOnly.has(gpio) && isOutputDriverBinding(binding)) {
        issues.push({
          severity: 'error',
          category: 'input_only',
          pinName: label,
          gpio,
          widgetIds: [w.id],
          message: `${w.id} (${binding.partId}) drives output on input-only ${chip.short} GPIO${gpio}.`,
        });
      }

      if (wifiEnabled && binding.bus === 'adc' && adc2.has(gpio)) {
        issues.push({
          severity: 'warning',
          category: 'adc2_wifi',
          pinName: label,
          gpio,
          widgetIds: [w.id],
          message: `${w.id} (${binding.partId}) uses ADC2 GPIO${gpio}, which conflicts with active Wi-Fi on ${chip.short} (move to ADC1).`,
        });
      }
    });

    // I2C address conflict detection (shared SDA/SCL is explicitly allowed!)
    if (binding.bus === 'i2c' && binding.i2cAddress !== undefined && pins.length >= 2) {
      const busKey = `${pins[0]}:${pins[1]}@${binding.i2cAddress}`;
      const list = i2cAddrMap.get(busKey) ?? [];
      list.push({ widgetId: w.id, partId: binding.partId, binding });
      i2cAddrMap.set(busKey, list);
    }

    // SPI chip-select (CS) conflict detection (shared MOSI/MISO/SCLK is explicitly allowed!)
    if (binding.bus === 'spi' && binding.spiCsPinIndex !== undefined) {
      const csPin = pins[binding.spiCsPinIndex];
      if (Number.isInteger(csPin)) {
        const list = spiCsMap.get(csPin) ?? [];
        list.push({ widgetId: w.id, partId: binding.partId });
        spiCsMap.set(csPin, list);
      }
    }
  }

  for (const [key, devices] of i2cAddrMap.entries()) {
    if (devices.length <= 1) continue;
    const addr = devices[0].binding.i2cAddress!;
    const sda = key.split(':')[0];
    const altHint = devices
      .flatMap((d) => d.binding.altI2cAddresses ?? [])
      .map(fmtAddr);
    const uniqueAlts = Array.from(new Set(altHint));
    issues.push({
      severity: 'error',
      category: 'i2c_addr_conflict',
      pinName: `I2C ${fmtAddr(addr)}`,
      gpio: Number(sda),
      i2cAddress: addr,
      widgetIds: devices.map((d) => d.widgetId),
      message: `I2C address collision at ${fmtAddr(addr)} between ${devices
        .map((d) => `${d.widgetId} (${d.partId})`)
        .join(' and ')}${uniqueAlts.length ? ` — strap one to ${uniqueAlts.join('/')}.` : '.'}`,
    });
  }

  for (const [csPin, devices] of spiCsMap.entries()) {
    if (devices.length <= 1) continue;
    issues.push({
      severity: 'error',
      category: 'spi_cs_conflict',
      pinName: 'SPI CS',
      gpio: csPin,
      widgetIds: devices.map((d) => d.widgetId),
      message: `SPI CS pin collision on GPIO${csPin} between ${devices
        .map((d) => `${d.widgetId} (${d.partId})`)
        .join(' and ')} — assign distinct CS pins.`,
    });
  }

  return issues.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1));
}
