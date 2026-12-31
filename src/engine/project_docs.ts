/**
 * Pure-logic Project Package Documentation Generators:
 *   - Bill of Materials (`docs/BOM.md`)
 *   - Hardware Assembly Guide (`docs/HARDWARE_ASSEMBLY.md`)
 *   - Deployment Guide (`docs/DEPLOYMENT_GUIDE.md`)
 *
 * Deterministically derived from the active ESP32* chip variant, display
 * profile, placed Qt<T> hardware/network widgets, and live logic summary.
 */

import {
  checkNetworkRadioCompat,
  getNativeBindingForPart,
  validateWidgetPins,
  type CqnlNativeBinding,
} from './cqnl_native';
import {
  estimateEsp32Budget,
  getEsp32Chip,
  getEsp32Profile,
  validateEsp32Pins,
  type Esp32BoardConfig,
} from './esp32s3';
import { hex32 } from './cqnl';
import { MAGIC_4DOS } from './qt_bridge';
import type { QtCanvasWidget } from './qt_wysiwyg';

export interface BomLineItem {
  sku: string;
  category: 'MCU' | 'Display' | 'Sensor' | 'Actuator' | 'Audio/IC' | 'Network' | 'Passive' | 'Accessory';
  name: string;
  qty: number;
  interface: string;
  gpios: string;
  estUnitUsd: number;
  notes: string;
}

export interface ProjectBomReport {
  items: BomLineItem[];
  totalPartsCount: number;
  estimatedTotalUsd: number;
  markdown: string;
}

export interface ProjectDocsSummary {
  appName: string;
  mode: 'lisp' | 'asm';
  asmOps: number;
  checksumHex: string;
  outputPreview: string;
  planetSpecSummary?: string;
  planetBoundCount?: number;
  planetCapabilities?: string[];
}

const CHIP_EST_USD: Record<string, number> = {
  esp32: 5.5,
  esp32_s2: 4.5,
  esp32_s3: 7.5,
  esp32_c3: 3.5,
  esp32_c6: 5.0,
  esp32_h2: 4.8,
  esp32_p4: 14.0,
};

const DISPLAY_EST_USD: Record<string, number> = {
  headless: 0,
  ssd1306_128: 4.0,
  st7789_240: 6.5,
  ili9341_320: 9.0,
  gc9a01_240: 8.5,
  sh8601_466: 19.0,
};

const HW_KIND_EST_USD: Record<CqnlNativeBinding['hwKind'], number> = {
  sensor: 2.5,
  display: 5.0,
  actuator: 3.5,
  audio: 1.8,
  ic: 1.2,
  board: 3.0,
  network: 0, // onboard silicon radio
};

function fmtUsd(n: number): string {
  return `$${n.toFixed(2)}`;
}

function bindingToBomCategory(kind: CqnlNativeBinding['hwKind']): BomLineItem['category'] {
  if (kind === 'sensor') return 'Sensor';
  if (kind === 'display') return 'Display';
  if (kind === 'actuator') return 'Actuator';
  if (kind === 'network') return 'Network';
  if (kind === 'audio' || kind === 'ic') return 'Audio/IC';
  return 'Accessory';
}

function resolvePlacedBindings(widgets: ReadonlyArray<QtCanvasWidget>): Array<{
  widget: QtCanvasWidget;
  binding: CqnlNativeBinding;
  pins: number[];
}> {
  const out: Array<{ widget: QtCanvasWidget; binding: CqnlNativeBinding; pins: number[] }> = [];
  for (const w of widgets) {
    if (!w.partId) continue;
    const binding = getNativeBindingForPart(w.partId);
    if (!binding) continue;
    out.push({
      widget: w,
      binding,
      pins: w.pins && w.pins.length > 0 ? w.pins : binding.defaultPins,
    });
  }
  return out;
}

export function generateProjectBom(
  config: Esp32BoardConfig,
  widgets: ReadonlyArray<QtCanvasWidget>,
  appName: string
): ProjectBomReport {
  const chip = getEsp32Chip(config.chip);
  const meta = getEsp32Profile(config.profile);
  const placed = resolvePlacedBindings(widgets);

  const items: BomLineItem[] = [
    {
      sku: chip.id.toUpperCase(),
      category: 'MCU',
      name: `${chip.label} Dev Board`,
      qty: 1,
      interface: chip.usbPins.length > 0 ? 'USB CDC' : 'UART0',
      gpios: `0–${chip.maxGpio}`,
      estUnitUsd: CHIP_EST_USD[chip.id] ?? 6.5,
      notes: `${chip.cores}C ${chip.arch} @ ${chip.maxMhz} MHz · ${Math.round(chip.sramBytes / 1024)} KB SRAM`,
    },
  ];

  if (meta.hasScreen) {
    const dispPins =
      meta.id === 'ssd1306_128'
        ? `MOSI:${config.pins.mosi} SCLK:${config.pins.sclk} CS:${config.pins.cs} DC:${config.pins.dc} RST:${config.pins.rst}`
        : `MOSI:${config.pins.mosi} SCLK:${config.pins.sclk} CS:${config.pins.cs} DC:${config.pins.dc} RST:${config.pins.rst} BL:${config.pins.bl}`;
    items.push({
      sku: meta.driver,
      category: 'Display',
      name: meta.label,
      qty: 1,
      interface: meta.id === 'sh8601_466' ? 'QSPI 3V3' : 'SPI 3V3',
      gpios: dispPins,
      estUnitUsd: DISPLAY_EST_USD[meta.id] ?? 7.5,
      notes: `${meta.width}×${meta.height}${meta.shape === 'round' ? ' Round' : ''} · ${config.stripDma ? '16-row Strip DMA' : 'Full Framebuffer'}`,
    });
  }

  // Group identical placed parts so qty reflects duplicate placements cleanly
  const grouped = new Map<string, { binding: CqnlNativeBinding; qty: number; pins: Set<number> }>();
  for (const entry of placed) {
    const key = entry.binding.partId;
    const prev = grouped.get(key);
    if (prev) {
      prev.qty += 1;
      entry.pins.forEach((p) => prev.pins.add(p));
    } else {
      grouped.set(key, {
        binding: entry.binding,
        qty: 1,
        pins: new Set(entry.pins),
      });
    }
  }

  let needsI2cPullups = false;
  let needsNtcDivider = false;
  let needs5vRail = false;
  let pinWireCount = meta.hasScreen ? (meta.id === 'ssd1306_128' ? 7 : 8) : 2;

  for (const { binding, qty, pins } of grouped.values()) {
    const pinArr = Array.from(pins).sort((a, b) => a - b);
    const iface = binding.hwInterface;
    if (/I2C/i.test(iface)) needsI2cPullups = true;
    if (binding.partId === 'thermistor_ntc') needsNtcDivider = true;
    if (/ultrasonic|servo|lcd1602|dc_motor/i.test(binding.partId)) needs5vRail = true;
    pinWireCount += pinArr.length + (binding.hwKind === 'network' ? 0 : 2 * qty);

    const isNet = binding.hwKind === 'network';
    items.push({
      sku: binding.partId.toUpperCase(),
      category: bindingToBomCategory(binding.hwKind),
      name: binding.name,
      qty,
      interface: iface,
      gpios: isNet ? 'Internal radio' : pinArr.length > 0 ? pinArr.map((p) => `GPIO${p}`).join(', ') : '—',
      estUnitUsd: HW_KIND_EST_USD[binding.hwKind] ?? 2.0,
      notes: isNet ? `Onboard ${binding.qtClass} stack (0 external wires)` : `${binding.qtClass} · ${binding.description}`,
    });
  }

  if (needsI2cPullups) {
    items.push({
      sku: 'RES-4K7',
      category: 'Passive',
      name: '4.7 kΩ ¼W Resistor (I2C pull-up)',
      qty: 2,
      interface: 'I2C SDA/SCL',
      gpios: '3V3 rail',
      estUnitUsd: 0.05,
      notes: 'Required if breakout module omits onboard I2C pull-ups.',
    });
  }

  if (needsNtcDivider) {
    items.push({
      sku: 'RES-10K',
      category: 'Passive',
      name: '10 kΩ 1% Resistor (NTC divider)',
      qty: 1,
      interface: 'ADC divider',
      gpios: '3V3 / GND',
      estUnitUsd: 0.05,
      notes: 'Forms voltage divider with NTC thermistor for Steinhart-Hart read.',
    });
  }

  // Standard bench accessories for assembly
  const jumperQty = Math.max(10, Math.min(80, Math.ceil(pinWireCount / 10) * 10));
  items.push(
    {
      sku: 'BB-830',
      category: 'Accessory',
      name: 'Solderless Breadboard (830 tie-point)',
      qty: 1,
      interface: '3V3/5V rails',
      gpios: '—',
      estUnitUsd: 3.5,
      notes: needs5vRail ? 'Use split rails: 3V3 logic rail + 5V actuator/sensor rail.' : 'Keep display & sensor leads short (<15 cm).',
    },
    {
      sku: 'JMP-M2F',
      category: 'Accessory',
      name: `Dupont Jumper Wires (M-M / M-F, ~${pinWireCount} used)`,
      qty: jumperQty,
      interface: '0.1" header',
      gpios: '—',
      estUnitUsd: 0.08,
      notes: 'Color code: Red=3V3/5V, Black=GND, Yellow=CLK, Green=DATA.',
    },
    {
      sku: 'USB-C-DATA',
      category: 'Accessory',
      name: 'USB-C Data Cable (Power + Data)',
      qty: 1,
      interface: 'USB 2.0',
      gpios: chip.usbPins.length > 0 ? `GPIO${chip.usbPins.join('/')}` : 'UART0 bridge',
      estUnitUsd: 3.0,
      notes: 'Must support data lines (charge-only cables will not enumerate).',
    }
  );

  const totalPartsCount = items.reduce((s, it) => s + it.qty, 0);
  const estimatedTotalUsd = Number(items.reduce((s, it) => s + it.qty * it.estUnitUsd, 0).toFixed(2));

  const tableRows = items.map(
    (it) =>
      `| \`${it.sku}\` | ${it.category} | ${it.name} | ${it.qty} | ${it.interface} | ${it.gpios} | ${fmtUsd(it.estUnitUsd)} | ${fmtUsd(it.qty * it.estUnitUsd)} |`
  );

  const markdown = `# Bill of Materials (BOM) — ${appName}

- **Target MCU**: ${chip.label} (\`${chip.platformioBoard}\`)
- **Display Profile**: ${meta.label} (${meta.driver})
- **Total Line Items**: ${items.length} (${totalPartsCount} total units)
- **Estimated Prototype Cost**: **${fmtUsd(estimatedTotalUsd)} USD** *(indicative hobbyist pricing)*

| SKU | Category | Part Description | Qty | Bus / Interface | GPIO / Rail | Unit (Est.) | Subtotal |
| --- | --- | --- | ---: | --- | --- | ---: | ---: |
${tableRows.join('\n')}

## Notes
- ${needs5vRail ? '⚠️ **Mixed Voltage Notice**: Some placed parts require **5V** power (e.g., servo / ultrasonic / LCD1602). Use a 1kΩ/2kΩ voltage divider on 5V echo/data return lines so **ESP32 GPIOs never exceed 3.3V**.' : '✅ All listed logic parts operate safely on the **3.3V** rail.'}
- Always verify breakout board pin silk-screen ordering before powering on.
- Networking \`Qt<T>\` objects run on internal silicon radios where available and require **0 external wires**.
`;

  return { items, totalPartsCount, estimatedTotalUsd, markdown };
}

export function generateHardwareAssemblyGuide(
  config: Esp32BoardConfig,
  widgets: ReadonlyArray<QtCanvasWidget>,
  appName: string
): string {
  const chip = getEsp32Chip(config.chip);
  const meta = getEsp32Profile(config.profile);
  const pinIssues = validateEsp32Pins(config);
  const placed = resolvePlacedBindings(widgets);

  const displayRows: string[] = meta.hasScreen
    ? [
        '| VCC | `3V3` | Power | Never connect SPI display logic to 5V |',
        '| GND | `GND` | Ground | Common reference with MCU |',
        `| MOSI / SDA | \`GPIO${config.pins.mosi}\` | SPI Data | ${config.spiMhz} MHz clock target |`,
        `| SCLK / SCK | \`GPIO${config.pins.sclk}\` | SPI Clock | Keep wire < 12 cm for 40–80 MHz |`,
        `| CS | \`GPIO${config.pins.cs}\` | Chip Select | Active-low |`,
        `| DC / RS | \`GPIO${config.pins.dc}\` | Data / Cmd | Register vs GRAM select |`,
        `| RST | \`GPIO${config.pins.rst}\` | Reset | Hardware display reset |`,
        ...(meta.id === 'ssd1306_128'
          ? []
          : [`| BL / LED | \`GPIO${config.pins.bl}\` | Backlight | PWM dimming or HIGH |`]),
      ]
    : ['| USB / Serial | `' + (chip.usbPins.length ? `GPIO${chip.usbPins.join('/')}` : 'UART0 TX/RX') + '` | Host Link | Headless mode — no display wires required |'];

  const sensorRows: string[] = [];
  const radioWarnings: string[] = [];
  for (const { widget, binding, pins } of placed) {
    if (binding.hwKind === 'network') {
      const compat = checkNetworkRadioCompat(binding.qtClass, config);
      if (!compat.ok && compat.warning) {
        radioWarnings.push(`- **${widget.label}** (\`${binding.qtClass}\`): ${compat.warning}`);
      }
      sensorRows.push(
        `| ${widget.label} (\`${binding.qtClass}\`) | Internal Radio | ${binding.hwInterface} | ${compat.ok ? '✅ Ready (0 wires)' : '⚠️ No onboard radio'} |`
      );
      continue;
    }
    const audit = validateWidgetPins(pins);
    const pinLabel = pins.length > 0 ? pins.map((p) => `GPIO${p}`).join(', ') : '—';
    sensorRows.push(
      `| ${widget.label} (\`${binding.name}\`) | ${pinLabel} | ${binding.hwInterface} | ${audit.isSafe ? '✅ Safe' : '⚠️ Check conflict'} |`
    );
  }

  const issueSection =
    pinIssues.length > 0
      ? pinIssues.map((iss) => `- [${iss.severity.toUpperCase()}] \`GPIO${iss.gpio}\` (${iss.pinName}): ${iss.message}`).join('\n')
      : '- ✅ Zero display/heartbeat pin conflicts detected.';

  return `# Hardware Assembly Guide — ${appName}

Target Platform: **${chip.label}** (${chip.arch}, ${chip.cores}C @ ${chip.maxMhz} MHz, ${Math.round(chip.sramBytes / 1024)} KB SRAM)

## 1. Power & Logic-Level Safety
1. **Unplug USB power** before inserting or moving any jumper wire.
2. **3.3V Logic Only**: ESP32 GPIOs are **not 5V tolerant**. Power displays and bare sensors from \`3V3\`.
3. For 5V peripherals (e.g., HC-SR04 \`ECHO\`, servo power rail), share a common \`GND\` and step any 5V output signal down to 3.3V via a resistor divider.
4. Tie the onboard heartbeat LED to \`GPIO${config.pins.led}\`.

## 2. Reserved Pins — DO NOT WIRE (${chip.short})
- **Internal SPI Flash**: ${chip.flashPins.length ? chip.flashPins.map((p) => `\`GPIO${p}\``).join(', ') : 'None listed'}
- **Native USB D-/D+**: ${chip.usbPins.length ? chip.usbPins.map((p) => `\`GPIO${p}\``).join(', ') : 'Uses external UART bridge'}
- **Octal PSRAM**: ${config.psramOctal && chip.octalPsramPins.length ? chip.octalPsramPins.map((p) => `\`GPIO${p}\``).join(', ') : 'Disabled / N/A'}
- **Boot Strapping Pins** *(avoid strong external pulls)*: ${chip.strappingPins.map((p) => `\`GPIO${p}\``).join(', ')}

### Pin Audit Status
${issueSection}

## 3. Display Wiring (${meta.label})
| Module Pin | ${chip.short} Connection | Role | Notes |
| --- | --- | --- | --- |
${displayRows.join('\n')}

## 4. Sensors, Parts & Networking (${placed.length} placed)
${
  sensorRows.length > 0
    ? `| Instance | Pins / Radio | Interface | Status |\n| --- | --- | --- | --- |\n${sensorRows.join('\n')}`
    : '_No external sensors or networking objects are placed yet. Add them in the Sim / Sensors tab or HWA Edit._'
}
${radioWarnings.length > 0 ? `\n### Radio Compatibility Warnings\n${radioWarnings.join('\n')}\n` : ''}

## 5. Pre-Power Continuity Checklist
- [ ] Verify no direct short between \`3V3\`, \`5V\`, and \`GND\` with a multimeter.
- [ ] Confirm display \`VCC\` is connected to \`3V3\` (and **common GND** is wired).
- [ ] Confirm no peripheral shares a pin with \`MOSI/SCLK/CS/DC/RST\`.
- [ ] Check wire lengths (SPI clock lines under 12 cm at ${config.spiMhz} MHz).
- [ ] Connect USB-C data cable to host PC and proceed to \`docs/DEPLOYMENT_GUIDE.md\`.
`;
}

export function generateDeploymentGuide(
  config: Esp32BoardConfig,
  widgets: ReadonlyArray<QtCanvasWidget>,
  summary: ProjectDocsSummary
): string {
  const chip = getEsp32Chip(config.chip);
  const meta = getEsp32Profile(config.profile);
  const budget = estimateEsp32Budget(config);
  const netPlaced = resolvePlacedBindings(widgets).filter((p) => p.binding.hwKind === 'network');

  return `# Deployment Guide — ${summary.appName}

- **Target MCU**: ${chip.label}
- **PlatformIO Board ID**: \`${chip.platformioBoard}\`
- **Display Profile**: ${meta.label} (${meta.driver}${meta.shape === 'round' ? ', Round' : ''})
- **SRAM Budget**: ${(budget.totalSramBytes / 1024).toFixed(1)} KB / ${Math.round(chip.sramBytes / 1024)} KB (${budget.sramPercent}% · ${budget.usesStripDma ? '16-row Strip DMA' : meta.bpp === 1 ? '1bpp paged' : 'Full frame'})
- **Live Logic Seal**: \`${summary.checksumHex}\` (${summary.mode.toUpperCase()}, ${summary.asmOps} ops)${summary.planetSpecSummary ? `\n- **EPOC Planet Scope**: ${summary.planetSpecSummary}` : ''}${summary.planetCapabilities?.length ? `\n- **Planet Capabilities**: ${summary.planetCapabilities.map((c) => `\`${c}\``).join(', ')}` : ''}

## 1. Prerequisites
- Install **VS Code** + **PlatformIO IDE** extension *or* PlatformIO Core CLI (\`pip install platformio\`).
- Extract this ZIP archive into a local folder without spaces in the path.

## 2. Build & Flash Firmware (PlatformIO CLI)
\`\`\`bash
# 1. Compile firmware for ${chip.short}
pio run -e ${chip.id}_cqnl

# 2. Flash firmware over USB
pio run -e ${chip.id}_cqnl -t upload

# 3. Upload 6NF temporal dataset (data/dataset.6nf.json -> SPIFFS @ 0x1F0000)
pio run -e ${chip.id}_cqnl -t uploadfs

# 4. Open serial console to verify boot parity
pio device monitor -b ${config.serialBaud}
\`\`\`

### Entering Bootloader Mode (If Upload Times Out)
1. Hold the **BOOT** button (${chip.strappingPins.includes(0) ? '`GPIO0`' : 'strapping pin'}).
2. Tap and release **EN / RST**.
3. Release **BOOT** after \`Connecting...\` appears in PlatformIO.

## 3. Post-Flash Verification Checklist
Run these commands in the serial monitor @ **${config.serialBaud} baud**:
| Command | Expected Result |
| --- | --- |
| \`status\` | Prints \`chip=${chip.id}\`, \`MAGIC=${hex32(MAGIC_4DOS)}\` / active mode & epoch |
| \`damp\` | Prints \`STAS 0x00 OK\` and \`step 3: 0x00002000\` (Part A Q16.16 oracle match) |
| \`ban3\` | Prints \`BAN3_Q16 = ±0x00007000\` |
| \`step\` | Advances deterministic standing-wave epoch by 1 |

## 4. Live Dual-Framebuffer HTTP Inspection
${
  chip.hasWifi
    ? `1. Connect phone/laptop to AP \`CQNL-ESP32S3\` (password \`4dos-cqnl\`).
2. Visit \`http://192.168.4.1/\` for live canvas UI.
3. Raw telemetry endpoints: \`/fb0.bin\`, \`/fb1.bin\`, \`/fb0.json\`, \`/fb1.json\`, \`/handlers.json\`, \`/state.json\`, \`/status\`.`
    : `> Note: **${chip.short}** does not include an onboard Wi-Fi radio. Inspect framebuffers over USB CDC / Web Serial or pair with an ESP32-C6 co-processor over UART/SDIO.`
}
${
  netPlaced.length > 0
    ? `\n## 5. Placed Networking \`Qt<T>\` Objects (${netPlaced.length})\n${netPlaced
        .map((n) => `- **${n.widget.label}** (\`${n.binding.qtClass}\`) — ${n.binding.hwInterface}`)
        .join('\n')}\n`
    : ''
}
## 6. Troubleshooting Matrix
| Symptom | Likely Cause | Fix |
| --- | --- | --- |
| Port not found | Charge-only USB cable or missing driver | Swap USB-C data cable; install CP210x / CH343 driver if UART bridge |
| Blank / white display | Swapped \`MOSI\`/\`SCLK\`, wrong \`DC\`, or \`BL\` low | Re-check \`docs/HARDWARE_ASSEMBLY.md\` and drop SPI clock from ${config.spiMhz} to 20 MHz |
| Boot loop / Guru Meditation | Pin wired to Flash (${chip.flashPins.slice(0, 2).join('/')}) or PSRAM | Move offending wire off reserved GPIOs and re-flash |
| \`uploadfs\` fails | Partition table mismatch | Keep included \`partitions.csv\` with \`spiffs\` @ \`0x1F0000\` |
`;
}
