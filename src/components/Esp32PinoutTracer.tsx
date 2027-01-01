import { AlertTriangle, ChevronLeft, ChevronRight, Cpu, Monitor, Radio, Terminal } from 'lucide-react';
import {
  ESP32_P4_PERIPHERAL_BUSES,
  getBoardMemoryType,
  getEffectiveFlashMb,
  getEffectivePsramMb,
  getEffectiveVddSpiMv,
  getEsp32BoardModule,
  getEsp32Chip,
  getEsp32Profile,
  isFullQtUnlocked,
  type Esp32BoardConfig,
  type PinIssue,
} from '../engine/esp32s3';
import { getEpocHardwareProfile } from '../engine/epoc_planet';
import type { BusPinIssue } from '../engine/esp32_bus_validator';
import type { ActiveWireId, DataTraceFrame } from '../engine/esp32_ide';

interface Esp32PinoutTracerProps {
  config: Esp32BoardConfig;
  pinIssues: PinIssue[];
  busIssues?: BusPinIssue[];
  frames: DataTraceFrame[];
  activeStep: number;
  displayValue: string;
  onSelectStep: (step: number) => void;
  onStepPrev: () => void;
  onStepNext: () => void;
}

const WIRE_COLORS: Record<Exclude<ActiveWireId, 'none'>, { base: string; active: string; label: string }> = {
  usb: { base: '#64748b', active: '#0ea5e9', label: 'USB D-/D+' },
  mosi: { base: '#0284c7', active: '#38bdf8', label: 'MOSI' },
  sclk: { base: '#d97706', active: '#fbbf24', label: 'SCLK' },
  cs: { base: '#7c3aed', active: '#a78bfa', label: 'CS' },
  dc: { base: '#059669', active: '#34d399', label: 'DC' },
  rst: { base: '#6366f1', active: '#818cf8', label: 'RST' },
  bl: { base: '#ea580c', active: '#fb923c', label: 'BL' },
  led: { base: '#16a34a', active: '#4ade80', label: 'LED' },
};

const SIGNAL_ROWS: Array<{
  key: keyof DataTraceFrame['pinStates'];
  label: string;
  color: string;
}> = [
  { key: 'cs', label: 'CS', color: '#8b5cf6' },
  { key: 'sclk', label: 'SCLK', color: '#f59e0b' },
  { key: 'mosi', label: 'MOSI', color: '#0ea5e9' },
  { key: 'dc', label: 'DC', color: '#10b981' },
  { key: 'led', label: 'LED', color: '#22c55e' },
];

export function Esp32PinoutTracer({
  config,
  pinIssues,
  busIssues = [],
  frames,
  activeStep,
  displayValue,
  onSelectStep,
  onStepPrev,
  onStepNext,
}: Esp32PinoutTracerProps) {
  const chip = getEsp32Chip(config.chip);
  const meta = getEsp32Profile(config.profile);
  const clampedStep = Math.max(0, Math.min(frames.length - 1, activeStep));
  const currentFrame = frames[clampedStep] ?? frames[0];
  const activeWire = currentFrame?.activeWire ?? 'none';

  const errorPins = new Set<string>(
    pinIssues.filter((i) => i.severity === 'error').map((i) => i.pinName.toUpperCase())
  );
  const warnPins = new Set<string>(
    pinIssues.filter((i) => i.severity === 'warning').map((i) => i.pinName.toUpperCase())
  );

  // Left board pin rows (ESP32-S3-DevKitC-1)
  const boardPins: Array<{
    id: ActiveWireId | 'vcc' | 'gnd';
    name: string;
    gpioLabel: string;
    y: number;
  }> = meta.hasScreen
    ? [
        { id: 'vcc', name: '3V3', gpioLabel: '3V3', y: 78 },
        { id: 'gnd', name: 'GND', gpioLabel: 'GND', y: 106 },
        { id: 'mosi', name: 'MOSI', gpioLabel: `GPIO${config.pins.mosi}`, y: 138 },
        { id: 'sclk', name: 'SCLK', gpioLabel: `GPIO${config.pins.sclk}`, y: 166 },
        { id: 'cs', name: 'CS', gpioLabel: `GPIO${config.pins.cs}`, y: 194 },
        { id: 'dc', name: 'DC', gpioLabel: `GPIO${config.pins.dc}`, y: 222 },
        { id: 'rst', name: 'RST', gpioLabel: `GPIO${config.pins.rst}`, y: 250 },
        ...(meta.id === 'ssd1306_128'
          ? []
          : [{ id: 'bl' as const, name: 'BL', gpioLabel: `GPIO${config.pins.bl}`, y: 278 }]),
        { id: 'led', name: 'LED', gpioLabel: `GPIO${config.pins.led}`, y: 310 },
      ]
    : [
        { id: 'vcc', name: '5V', gpioLabel: 'VBUS', y: 102 },
        { id: 'gnd', name: 'GND', gpioLabel: 'GND', y: 136 },
        { id: 'usb', name: 'D-', gpioLabel: 'GPIO19', y: 178 },
        { id: 'usb', name: 'D+', gpioLabel: 'GPIO20', y: 212 },
        { id: 'led', name: 'LED', gpioLabel: `GPIO${config.pins.led}`, y: 266 },
      ];

  const wireConnections: Array<{
    key: string;
    wireId: ActiveWireId | 'vcc' | 'gnd';
    pinName: string;
    y1: number;
    y2: number;
    color: string;
    hasError: boolean;
    hasWarn: boolean;
    isActive: boolean;
    dashed?: boolean;
  }> = meta.hasScreen
    ? boardPins
        .filter((p) => p.id !== 'led')
        .map((p) => {
          const isPower = p.id === 'vcc' || p.id === 'gnd';
          const baseColor = isPower
            ? p.id === 'vcc'
              ? '#ef4444'
              : '#64748b'
            : WIRE_COLORS[p.id as Exclude<ActiveWireId, 'none'>].base;
          const activeColor = isPower
            ? baseColor
            : WIRE_COLORS[p.id as Exclude<ActiveWireId, 'none'>].active;
          const hasError = errorPins.has(p.name);
          const hasWarn = !hasError && warnPins.has(p.name);
          const isActive = activeWire === p.id;
          return {
            key: `${p.id}-${p.name}`,
            wireId: p.id,
            pinName: p.name === '3V3' ? 'VCC' : p.name,
            y1: p.y,
            y2: p.y,
            color: hasError ? '#e11d48' : hasWarn ? '#f59e0b' : isActive ? activeColor : baseColor,
            hasError,
            hasWarn,
            isActive,
            dashed: p.id === 'gnd',
          };
        })
    : [
        {
          key: 'usb-dminus',
          wireId: 'usb',
          pinName: 'USB D−',
          y1: 178,
          y2: 178,
          color: activeWire === 'usb' ? '#38bdf8' : '#64748b',
          hasError: false,
          hasWarn: false,
          isActive: activeWire === 'usb',
        },
        {
          key: 'usb-dplus',
          wireId: 'usb',
          pinName: 'USB D+',
          y1: 212,
          y2: 212,
          color: activeWire === 'usb' ? '#0ea5e9' : '#64748b',
          hasError: false,
          hasWarn: false,
          isActive: activeWire === 'usb',
        },
      ];

  const ledOn = currentFrame?.pinStates.led === 1;
  const waveW = 540;
  const waveColW = waveW / Math.max(1, frames.length);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* Interactive SVG Board w/ Pinout <-> Screen w/ Pinout */}
      <div className="min-w-0 rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
            <Cpu className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            <span>{chip.label} ↔ {meta.hasScreen ? meta.driver : 'USB CDC Host'}</span>
          </div>
          <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {pinIssues.length > 0 ? (
              <span className="inline-flex items-center gap-1 font-medium text-rose-600 dark:text-rose-400">
                <AlertTriangle className="h-3 w-3" />
                {pinIssues.length} pin {pinIssues.length === 1 ? 'issue' : 'issues'}
              </span>
            ) : (
              <span className="text-emerald-600 dark:text-emerald-400">Pinout verified</span>
            )}
            <span aria-hidden="true">·</span>
            <span>
              Step {clampedStep + 1}/{frames.length}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto bg-slate-50/70 p-2 sm:p-3 dark:bg-[#090D14]">
          <svg
            viewBox="0 0 740 344"
            className="mx-auto block w-full min-w-[540px] max-w-[740px]"
            role="img"
            aria-label={`ESP32-S3 pinout diagram wired to ${meta.label}`}
          >
            {/* Subtle engineering grid */}
            <defs>
              <pattern id="pcb-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                <path
                  d="M 20 0 L 0 0 0 20"
                  fill="none"
                  className="stroke-slate-200/70 dark:stroke-slate-800/60"
                  strokeWidth="0.6"
                />
              </pattern>
            </defs>
            <rect width="740" height="344" rx="8" fill="url(#pcb-grid)" />

            {/* Left PCB: ESP32-S3-DevKitC-1 */}
            <g transform="translate(22, 22)">
              <rect
                x="0"
                y="0"
                width="216"
                height="306"
                rx="10"
                className="fill-slate-900 stroke-slate-700 dark:fill-[#111827] dark:stroke-slate-600"
                strokeWidth="1.5"
              />
              {/* Antenna top strip */}
              <rect x="48" y="8" width="120" height="18" rx="3" className="fill-slate-800 stroke-slate-600" strokeWidth="0.8" />
              <path
                d="M 60 21 L 60 13 L 72 13 L 72 21 L 84 21 L 84 13 L 96 13 L 96 21 L 108 21 L 108 13 L 120 13 L 120 21 L 132 21 L 132 13 L 144 13 L 144 21"
                fill="none"
                stroke="#d4af37"
                strokeWidth="1.5"
              />
              {/* Main ESP32 metallic RF shield */}
              <rect x="44" y="42" width="102" height="110" rx="4" className="fill-slate-700 stroke-slate-500" strokeWidth="1" />
              <text x="95" y="82" textAnchor="middle" className="fill-slate-100 font-mono text-[11px] font-bold">
                {chip.id.toUpperCase().replace('_', '-')}
              </text>
              <text x="95" y="98" textAnchor="middle" className="fill-sky-300 font-mono text-[8.5px]">
                {chip.arch.replace('RISC-V ', 'RV ').slice(0, 14)}
              </text>
              <text x="95" y="114" textAnchor="middle" className="fill-slate-300 font-mono text-[8.5px]">
                {chip.maxMhz} MHz · {Math.round(chip.sramBytes / 1024)} KB
              </text>
              <text x="95" y="130" textAnchor="middle" className="fill-slate-400 font-mono text-[7.5px]">
                {[chip.hasWifi ? 'WiFi' : null, chip.hasBle ? 'BLE' : null, chip.hasThread ? 'Thread' : null, chip.hasEthernet ? 'ETH' : null].filter(Boolean).join('·') || 'No Radio'}
              </text>

              {/* Heartbeat RGB LED */}
              <g transform="translate(82, 184)">
                <rect x="0" y="0" width="26" height="26" rx="4" className="fill-slate-800 stroke-slate-600" strokeWidth="1" />
                <circle
                  cx="13"
                  cy="13"
                  r={ledOn ? 7 : 5}
                  fill={ledOn ? '#22c55e' : '#334155'}
                  opacity={ledOn ? 1 : 0.7}
                />
                {ledOn && <circle cx="13" cy="13" r="10.5" fill="none" stroke="#4ade80" strokeWidth="1.2" opacity="0.7" />}
                <text x="13" y="39" textAnchor="middle" className="fill-slate-400 font-mono text-[8px]">
                  GPIO{config.pins.led}
                </text>
              </g>

              {/* Reserved pins note */}
              <rect x="16" y="242" width="136" height="32" rx="4" className="fill-slate-800/90 stroke-slate-700" strokeWidth="0.8" />
              <text x="24" y="256" className="fill-slate-300 font-mono text-[8px]">
                Flash: {chip.flashPins[0]}–{chip.flashPins[chip.flashPins.length - 1]}
              </text>
              <text x="24" y="268" className="fill-slate-400 font-mono text-[8px]">
                {chip.usbPins.length > 0 ? `USB ${chip.usbPins.join('/')}` : 'UART0'} · GPIO 0–{chip.maxGpio}
              </text>

              {/* Bottom USB-C port */}
              <rect x="78" y="286" width="52" height="24" rx="4" className="fill-slate-400 stroke-slate-300" strokeWidth="1" />
              <text x="104" y="301" textAnchor="middle" className="fill-slate-900 font-mono text-[8px] font-bold">
                USB-C
              </text>

              {/* Right-side active header pins */}
              {boardPins.map((pin) => {
                const localY = pin.y - 22;
                const isConflict = errorPins.has(pin.name);
                const isWarn = !isConflict && warnPins.has(pin.name);
                const isActive =
                  (pin.id === activeWire && activeWire !== 'none') ||
                  (pin.id === 'led' && ledOn);
                return (
                  <g key={`${pin.id}-${pin.name}`}>
                    <text
                      x="194"
                      y={localY + 3.5}
                      textAnchor="end"
                      className={`font-mono text-[9.5px] font-semibold ${
                        isConflict
                          ? 'fill-rose-400'
                          : isWarn
                            ? 'fill-amber-300'
                            : isActive
                              ? 'fill-sky-300'
                              : 'fill-slate-300'
                      }`}
                    >
                      {pin.gpioLabel}
                    </text>
                    <circle
                      cx="208"
                      cy={localY}
                      r={isActive ? 5.5 : 4.2}
                      fill={
                        isConflict
                          ? '#e11d48'
                          : isWarn
                            ? '#f59e0b'
                            : isActive
                              ? '#38bdf8'
                              : '#eab308'
                      }
                      stroke="#0f172a"
                      strokeWidth="1.2"
                    />
                  </g>
                );
              })}
            </g>

            {/* Jumper wires between ESP32-S3 and Screen/USB Host */}
            {wireConnections.map((w, idx) => {
              const x1 = 230;
              const x2 = 486;
              const midX = (x1 + x2) / 2;
              const arcSpread = (idx - wireConnections.length / 2) * 8;
              const pathD = `M ${x1} ${w.y1} C ${midX + arcSpread} ${w.y1}, ${midX - arcSpread} ${w.y2}, ${x2} ${w.y2}`;
              return (
                <g key={w.key}>
                  {w.isActive && (
                    <path
                      d={pathD}
                      fill="none"
                      stroke={w.color}
                      strokeWidth="8"
                      strokeLinecap="round"
                      opacity="0.22"
                    />
                  )}
                  <path
                    d={pathD}
                    fill="none"
                    stroke={w.color}
                    strokeWidth={w.isActive || w.hasError ? 3.2 : 1.9}
                    strokeDasharray={w.dashed ? '6 4' : w.isActive ? '10 4' : undefined}
                    strokeLinecap="round"
                    opacity={w.isActive || w.hasError || w.hasWarn ? 1 : 0.65}
                  />
                  {/* Inline signal label badge */}
                  <g transform={`translate(${midX}, ${(w.y1 + w.y2) / 2})`}>
                    <rect
                      x="-26"
                      y="-9"
                      width="52"
                      height="18"
                      rx="4"
                      className={
                        w.hasError
                          ? 'fill-rose-600'
                          : w.isActive
                            ? 'fill-slate-900 dark:fill-white'
                            : 'fill-white/95 stroke-slate-300 dark:fill-slate-900/95 dark:stroke-slate-700'
                      }
                      strokeWidth="0.9"
                    />
                    <text
                      x="0"
                      y="3.5"
                      textAnchor="middle"
                      className={`font-mono text-[8.5px] font-semibold ${
                        w.hasError
                          ? 'fill-white'
                          : w.isActive
                            ? 'fill-sky-300 dark:fill-slate-950'
                            : 'fill-slate-700 dark:fill-slate-300'
                      }`}
                    >
                      {w.pinName}
                    </text>
                  </g>
                  {w.isActive && (
                    <circle cx={x2 - 36} cy={w.y2} r="4.5" fill={w.color} stroke="#0f172a" strokeWidth="1" />
                  )}
                </g>
              );
            })}

            {/* Right PCB: Display Module OR Headless USB CDC Serial Host */}
            {meta.hasScreen ? (
              <g transform="translate(478, 22)">
                <rect
                  x="0"
                  y="0"
                  width="240"
                  height="306"
                  rx="10"
                  className="fill-[#0f2b46] stroke-sky-700/70 dark:fill-[#0c1d30] dark:stroke-sky-600/60"
                  strokeWidth="1.5"
                />
                {/* Screen bezel (circular for GC9A01/SH8601) */}
                {meta.shape === 'round' ? (
                  <>
                    <circle cx="139" cy="126" r="82" className="fill-slate-950 stroke-slate-600" strokeWidth="2.5" />
                    <circle
                      cx="139"
                      cy="126"
                      r="72"
                      fill="#06111c"
                      stroke={activeWire === 'mosi' ? '#38bdf8' : '#1e293b'}
                      strokeWidth={activeWire === 'mosi' ? '2' : '1.2'}
                    />
                    <circle cx="139" cy="126" r="65" fill="none" stroke="#38bdf8" strokeDasharray="3 3" strokeOpacity="0.3" strokeWidth="1" />
                    <text x="139" y="88" textAnchor="middle" className="fill-sky-400/90 font-mono text-[8px]">
                      CQNL · {meta.short}
                    </text>
                    <text x="139" y="130" textAnchor="middle" className="fill-white font-mono text-[26px] font-bold">
                      {displayValue.slice(0, 9)}
                    </text>
                    <text x="139" y="152" textAnchor="middle" className="fill-emerald-300 font-mono text-[8.5px]">
                      Ø {meta.width}px · RGB565
                    </text>
                    <text x="139" y="168" textAnchor="middle" className="fill-slate-400 font-mono text-[7.5px]">
                      SPI @ {config.spiMhz} MHz
                    </text>
                  </>
                ) : (
                  <>
                    <rect
                      x="56"
                      y="32"
                      width="166"
                      height="208"
                      rx="6"
                      className="fill-slate-950 stroke-slate-700"
                      strokeWidth="1.5"
                    />
                    <rect
                      x="66"
                      y="46"
                      width="146"
                      height="150"
                      rx="3"
                      fill={meta.bpp === 1 ? '#041219' : '#06111c'}
                      stroke={activeWire === 'mosi' ? '#38bdf8' : '#1e293b'}
                      strokeWidth={activeWire === 'mosi' ? '1.8' : '1'}
                    />
                    <text x="139" y="65" textAnchor="middle" className="fill-sky-400/90 font-mono text-[8px]">
                      CQNL · {meta.driver}
                    </text>
                    <text x="139" y="114" textAnchor="middle" className="fill-white font-mono text-[26px] font-bold">
                      {displayValue.slice(0, 9)}
                    </text>
                    <line x1="78" y1="138" x2="200" y2="138" stroke="#1e3a5f" strokeWidth="1" />
                    <text x="139" y="156" textAnchor="middle" className="fill-emerald-300 font-mono text-[8.5px]">
                      {meta.width}×{meta.height} · {meta.bpp === 1 ? '1bpp' : 'RGB565'}
                    </text>
                    <text x="139" y="174" textAnchor="middle" className="fill-slate-400 font-mono text-[7.5px]">
                      SPI2 @ {config.spiMhz} MHz
                    </text>
                  </>
                )}

                <text x="139" y="232" textAnchor="middle" className="fill-slate-200 font-mono text-[10px] font-semibold">
                  {meta.short} Module
                </text>
                <text x="139" y="246" textAnchor="middle" className="fill-sky-300/80 font-mono text-[8px]">
                  {config.stripDma ? '16-row Strip DMA' : 'Full Framebuffer'}
                </text>

                {/* Left header pins on screen PCB */}
                {wireConnections.map((w) => {
                  const localY = w.y2 - 22;
                  return (
                    <g key={`scr-${w.key}`}>
                      <circle
                        cx="8"
                        cy={localY}
                        r={w.isActive ? 5.5 : 4.2}
                        fill={w.hasError ? '#e11d48' : w.isActive ? '#38bdf8' : '#eab308'}
                        stroke="#0f172a"
                        strokeWidth="1.2"
                      />
                      <text
                        x="20"
                        y={localY + 3.5}
                        className={`font-mono text-[9.5px] font-semibold ${
                          w.isActive ? 'fill-sky-300' : 'fill-slate-200'
                        }`}
                      >
                        {w.pinName}
                      </text>
                    </g>
                  );
                })}

                <text x="139" y="280" textAnchor="middle" className="fill-slate-300/80 font-mono text-[8.5px]">
                  Logic: 3.3V · Common GND
                </text>
              </g>
            ) : (
              <g transform="translate(478, 52)">
                <rect
                  x="0"
                  y="0"
                  width="240"
                  height="244"
                  rx="10"
                  className="fill-slate-900 stroke-slate-700"
                  strokeWidth="1.5"
                />
                <rect x="20" y="22" width="200" height="162" rx="6" className="fill-[#05080f] stroke-slate-700" strokeWidth="1.2" />
                <text x="32" y="42" className="fill-emerald-400 font-mono text-[9px] font-semibold">
                  USB CDC @ {config.serialBaud}
                </text>
                <text x="32" y="64" className="fill-slate-400 font-mono text-[8.5px]">
                  $ pio device monitor
                </text>
                <text x="32" y="90" className="fill-sky-300 font-mono text-[9.5px]">
                  [CQNL] headless ready
                </text>
                <text x="32" y="114" className="fill-slate-200 font-mono text-[9.5px]">
                  CALC=&gt; {displayValue}
                </text>
                <text x="32" y="138" className="fill-slate-400 font-mono text-[8.5px]">
                  Q16: 0x00002000 PASS
                </text>
                <text x="32" y="162" className="fill-emerald-300 font-mono text-[8.5px]">
                  Display RAM: 0.0 KB
                </text>
                <circle cx="8" cy="126" r={activeWire === 'usb' ? 5.5 : 4.2} fill={activeWire === 'usb' ? '#38bdf8' : '#eab308'} />
                <circle cx="8" cy="160" r={activeWire === 'usb' ? 5.5 : 4.2} fill={activeWire === 'usb' ? '#0ea5e9' : '#eab308'} />
                <text x="120" y="212" textAnchor="middle" className="fill-slate-200 font-mono text-[10px] font-semibold">
                  No SPI Screen Attached
                </text>
                <text x="120" y="227" textAnchor="middle" className="fill-slate-400 font-mono text-[8px]">
                  Native USB Serial Console
                </text>
              </g>
            )}
          </svg>
        </div>

        {/* Focused Active Step Detail Bar */}
        {currentFrame && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                <span className="font-semibold text-sky-700 dark:text-sky-300">
                  [{currentFrame.bus}]
                </span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {currentFrame.label}
                </span>
                <span className="text-slate-500 tabular-nums dark:text-slate-400">
                  {currentFrame.hexBytes}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                {currentFrame.detail}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={onStepPrev}
                disabled={clampedStep === 0}
                aria-label="Previous trace step"
                className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onStepNext}
                disabled={clampedStep >= frames.length - 1}
                aria-label="Next trace step"
                className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Digital Logic Analyzer Waveform Strip */}
      <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2 dark:border-slate-800">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
            {meta.hasScreen ? (
              <Monitor className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
            ) : (
              <Terminal className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            )}
            <span>Logic Analyzer Timing ({meta.hasScreen ? 'SPI2 Bus' : 'USB CDC + LED'})</span>
          </div>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
            Click step below to inspect
          </span>
        </div>

        <div className="overflow-x-auto p-3">
          <svg
            viewBox={`0 0 ${waveW + 58} 138`}
            className="block w-full min-w-[460px]"
            role="img"
            aria-label="Digital logic analyzer waveforms"
          >
            {/* Active step highlight column */}
            <rect
              x={52 + clampedStep * waveColW}
              y="0"
              width={waveColW}
              height="120"
              className="fill-sky-500/12 dark:fill-sky-400/15"
            />
            {frames.map((f, i) => (
              <g
                key={f.step}
                onClick={() => onSelectStep(i)}
                className="cursor-pointer"
              >
                <rect
                  x={52 + i * waveColW}
                  y="0"
                  width={waveColW}
                  height="138"
                  fill="transparent"
                />
                <text
                  x={52 + i * waveColW + waveColW / 2}
                  y="133"
                  textAnchor="middle"
                  className={`font-mono text-[9px] tabular-nums ${
                    i === clampedStep
                      ? 'fill-sky-600 font-bold dark:fill-sky-400'
                      : 'fill-slate-400'
                  }`}
                >
                  T{f.step}
                </text>
              </g>
            ))}

            {SIGNAL_ROWS.map((sig, rowIdx) => {
              const baseY = 20 + rowIdx * 23;
              const hiY = baseY - 11;
              let d = '';
              frames.forEach((f, i) => {
                const level = f.pinStates[sig.key];
                const y = level === 1 ? hiY : baseY;
                const xStart = 52 + i * waveColW;
                const xEnd = xStart + waveColW;
                if (i === 0) {
                  d += `M ${xStart} ${y} L ${xEnd} ${y}`;
                } else {
                  const prevY = frames[i - 1].pinStates[sig.key] === 1 ? hiY : baseY;
                  if (prevY !== y) d += ` L ${xStart} ${y}`;
                  d += ` L ${xEnd} ${y}`;
                }
              });

              return (
                <g key={sig.key}>
                  <text
                    x="44"
                    y={baseY - 2}
                    textAnchor="end"
                    className="fill-slate-600 font-mono text-[10px] font-semibold dark:fill-slate-300"
                  >
                    {sig.label}
                  </text>
                  <line
                    x1="52"
                    y1={baseY + 2}
                    x2={52 + waveW}
                    y2={baseY + 2}
                    className="stroke-slate-200 dark:stroke-slate-800"
                    strokeWidth="0.6"
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke={sig.color}
                    strokeWidth="2"
                    strokeLinejoin="round"
                  />
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Clickable Data Trace Frame Table */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[500px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-mono text-[11px] text-slate-500 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-400">
                <th className="px-3 py-2 font-medium">Step</th>
                <th className="px-3 py-2 font-medium">Bus</th>
                <th className="px-3 py-2 font-medium">Wire</th>
                <th className="px-3 py-2 font-medium">Hex / Signal</th>
                <th className="px-3 py-2 font-medium">Trace Event</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {frames.map((frame, i) => {
                const selected = i === clampedStep;
                return (
                  <tr
                    key={frame.step}
                    onClick={() => onSelectStep(i)}
                    className={`cursor-pointer transition-colors ${
                      selected
                        ? 'bg-sky-50 dark:bg-sky-500/10'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="px-3 py-2 font-mono text-[11px] font-semibold text-slate-700 tabular-nums dark:text-slate-200">
                      T{frame.step}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {frame.bus}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] uppercase text-sky-700 dark:text-sky-300">
                      {frame.activeWire === 'none' ? 'internal' : frame.activeWire}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-700 tabular-nums dark:text-slate-200">
                      {frame.hexBytes}
                    </td>
                    <td className="px-3 py-2 text-slate-700 dark:text-slate-200">
                      {frame.label}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {(() => {
        const boardMod = getEsp32BoardModule(config.boardModule);
        if (!boardMod) return null;
        const epocHw = getEpocHardwareProfile(config);
        const vddMv = getEffectiveVddSpiMv(config);
        const memType = getBoardMemoryType(config);
        return (
          <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-3 text-[11px] dark:border-indigo-500/30 dark:bg-indigo-950/20">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-indigo-950 dark:text-indigo-200">
                <Cpu className="h-3.5 w-3.5 shrink-0" />
                <span>{boardMod.label} · Memory, Rail &amp; EPOC Profile</span>
              </div>
              <span className="font-mono text-[10px] text-indigo-800 tabular-nums dark:text-indigo-300">
                {boardMod.flashMb} MB {boardMod.flashMode.toUpperCase()} Flash · {boardMod.psramMb} MB {boardMod.psramMode.toUpperCase()} PSRAM ({memType}) ·{' '}
                <strong className={vddMv === 1800 ? 'text-amber-700 dark:text-amber-300' : ''}>
                  VDD_SPI {(vddMv / 1000).toFixed(1)}V
                </strong>
              </span>
            </div>
            <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded border border-indigo-200/70 bg-white/80 px-2.5 py-1.5 dark:border-indigo-800/60 dark:bg-[#0B0F17]">
                <div className="font-mono text-[10px] font-bold text-slate-900 dark:text-slate-100">
                  Flash &amp; Partitions
                </div>
                <div className="font-mono text-[10px] text-indigo-700 dark:text-indigo-300">
                  {boardMod.flashMb} MB {boardMod.flashMode.toUpperCase()} · {boardMod.partitions}
                </div>
                <div className="text-[10px] text-slate-600 dark:text-slate-400">
                  Env: {boardMod.platformioEnv}
                </div>
              </div>
              <div className="rounded border border-indigo-200/70 bg-white/80 px-2.5 py-1.5 dark:border-indigo-800/60 dark:bg-[#0B0F17]">
                <div className="font-mono text-[10px] font-bold text-slate-900 dark:text-slate-100">
                  PSRAM &amp; Qt&lt;T&gt;
                </div>
                <div className="font-mono text-[10px] text-indigo-700 dark:text-indigo-300">
                  {boardMod.psramMb} MB ({memType}) · {isFullQtUnlocked(config) ? 'Full Qt<T> UNLOCKED' : 'Standard Qt<T>'}
                </div>
                <div className="text-[10px] text-slate-600 dark:text-slate-400">
                  {boardMod.hardwareNotes}
                </div>
              </div>
              <div className="rounded border border-indigo-200/70 bg-white/80 px-2.5 py-1.5 dark:border-indigo-800/60 dark:bg-[#0B0F17]">
                <div className="font-mono text-[10px] font-bold text-slate-900 dark:text-slate-100">
                  VDD_SPI Rail &amp; Guards
                </div>
                <div className={`font-mono text-[10px] font-semibold ${vddMv === 1800 ? 'text-amber-700 dark:text-amber-300' : 'text-emerald-700 dark:text-emerald-300'}`}>
                  {(vddMv / 1000).toFixed(1)}V ({vddMv} mV){boardMod.strappingGuardPins.length > 0 ? ` · Guard GPIO${boardMod.strappingGuardPins.join(', ')}` : ''}
                </div>
                <div className="text-[10px] text-slate-600 dark:text-slate-400">
                  {vddMv === 1800
                    ? '1.8V OPI flash/PSRAM rail — keep GPIO45 strapping untouched.'
                    : 'Standard 3.3V SPI flash/PSRAM supply.'}
                </div>
              </div>
              <div className="rounded border border-indigo-200/70 bg-white/80 px-2.5 py-1.5 dark:border-indigo-800/60 dark:bg-[#0B0F17]">
                <div className="font-mono text-[10px] font-bold text-slate-900 dark:text-slate-100">
                  EPOC Planet Upgrade
                </div>
                <div className="font-mono text-[10px] text-emerald-700 dark:text-emerald-300">
                  {epocHw.maxSpecialists} concurrent slots ({epocHw.useBind8 ? 'bind8' : 'bind4'}) · {(epocHw.psramArenaBudgetKb / 1024).toFixed(0)} MB arenas
                </div>
                <div className="text-[10px] text-slate-600 dark:text-slate-400">
                  {epocHw.defaultSpecialistArenaKb} KB/slot default · {epocHw.supportsLpCore ? 'HP0/HP1/LP0' : epocHw.maxCore > 0 ? '2C SMP' : '1C'}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {chip.id === 'esp32_p4' && (
        <div className="rounded-lg border border-sky-200 bg-sky-50/50 p-3 text-[11px] dark:border-sky-500/30 dark:bg-sky-950/20">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-semibold text-sky-900 dark:text-sky-200">
              <Radio className="h-3.5 w-3.5 shrink-0" />
              <span>ESP32-P4 High-Bandwidth Bus Map · HP0 + HP1 + LP0</span>
            </div>
            <span className="font-mono text-[10px] text-sky-800 tabular-nums dark:text-sky-300">
              {getEffectivePsramMb(config)} MB PSRAM · {getEffectiveFlashMb(config)} MB Flash ·{' '}
              {isFullQtUnlocked(config) ? 'Full Qt<T> UNLOCKED' : 'Standard Qt<T>'} ·{' '}
              {config.companionC6 ? 'C6 Hosted SDIO ON' : 'No onboard Wi-Fi/BLE'}
            </span>
          </div>
          <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {ESP32_P4_PERIPHERAL_BUSES.map((row) => (
              <div
                key={row.bus}
                className="rounded border border-sky-200/70 bg-white/80 px-2.5 py-1.5 dark:border-sky-800/60 dark:bg-[#0B0F17]"
              >
                <div className="font-mono text-[10.5px] font-bold text-slate-900 dark:text-slate-100">
                  {row.bus}
                </div>
                <div className="font-mono text-[10px] text-sky-700 dark:text-sky-300">{row.pins}</div>
                <div className="text-[10px] text-slate-600 dark:text-slate-400">{row.notes}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {busIssues.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-[11px] dark:border-amber-500/30 dark:bg-amber-950/25">
          <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-amber-900 dark:text-amber-200">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>Bus &amp; Peripheral Validation ({busIssues.length})</span>
          </div>
          <ul className="space-y-1 font-mono text-[10.5px]">
            {busIssues.map((issue, idx) => (
              <li
                key={`${issue.category}-${issue.pinName}-${idx}`}
                className={
                  issue.severity === 'error'
                    ? 'text-rose-700 dark:text-rose-300'
                    : 'text-amber-800 dark:text-amber-200'
                }
              >
                <span className="mr-1.5 rounded bg-black/10 px-1 py-0.5 text-[9px] uppercase dark:bg-white/10">
                  {issue.category.replace(/_/g, ' ')}
                </span>
                {issue.message}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
