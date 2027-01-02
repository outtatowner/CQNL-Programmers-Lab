import type { ReactNode } from 'react';
import type { QtCanvasWidget } from '../engine/qt_wysiwyg';

export const EXTENDED_SENSOR_QT_CLASSES = new Set<string>([
  'QDhtSensor',
  'QEnvI2cSensor',
  'QAirQualitySensor',
  'QGasAnalogSensor',
  'QSoilMoistureSensor',
  'QImuSensor',
  'QTofRangeSensor',
  'QPresenceSensor',
  'QRotaryEncoder',
  'QTouchPadSensor',
  'QHallSensor',
  'QGpsGnssSensor',
  'QLuxI2cSensor',
  'QColorSensor',
  'QPowerMonitor',
  'QAdc16Sensor',
  'QLoadCellSensor',
  'QEPaperDisplay',
  'QNeoPixelMatrix',
  'QMax7219Matrix',
  'QTm1637Display',
  'QTouchController',
]);

export interface ExtendedSensorQtFaceProps {
  widget: QtCanvasWidget;
  displayValue: string;
  interactive: boolean;
  compact: boolean;
  onValueChange?: (nextVal: string) => void;
  onButtonClick?: () => void;
}

function parseNum(val: string, fallback: number): number {
  const n = Number.parseFloat(String(val).replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function HeaderStrip({
  tag,
  meta,
  colorClass = 'text-sky-300',
  compact,
}: {
  tag: string;
  meta: string;
  colorClass?: string;
  compact: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between gap-1 font-mono leading-none ${
        compact ? 'text-[7px]' : 'text-[8px]'
      }`}
    >
      <span className={`truncate font-bold tracking-wide ${colorClass}`}>{tag}</span>
      <span className="shrink-0 truncate text-slate-400">{meta}</span>
    </div>
  );
}

/**
 * Unique visual & interactive Qt<T> faces for all 22 extended hardware sensor,
 * display, LED matrix, and touch controller classes (with per-`partId` sibling
 * styling so DHT11 != DHT22, BME280 != BMP280 != SHT31 != SHT40, etc.).
 */
export function renderExtendedSensorQtFace({
  widget: w,
  displayValue,
  interactive,
  compact,
  onValueChange,
  onButtonClick,
}: ExtendedSensorQtFaceProps): ReactNode | null {
  const pid = (w.partId || '').toLowerCase();
  const unit = w.unit || '';
  const shown = displayValue || w.value || '0';
  const num = parseNum(w.value, 0);
  const pad = compact ? 'p-1' : 'p-1.5';
  const valSize = compact ? 'text-[10px]' : 'text-[12px]';
  const pinTag = w.pins?.length ? `GP${w.pins[0]}` : w.qtClass.slice(1, 5).toUpperCase();

  switch (w.qtClass) {
    case 'QDhtSensor': {
      const isDht11 = pid === 'dht11';
      const tempC = clamp(num || (isDht11 ? 24 : 23.4), 0, isDht11 ? 50 : 80);
      const rh = clamp(Math.round(45 + ((tempC * 1.7) % 45)), 10, 99);
      return (
        <div
          className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border ${pad} ${
            isDht11
              ? 'border-sky-500/60 bg-gradient-to-br from-sky-950 to-slate-950'
              : 'border-slate-300/60 bg-gradient-to-br from-slate-800 to-slate-950'
          }`}
        >
          <HeaderStrip
            tag={isDht11 ? 'DHT11 · BLUE' : 'DHT22 · AM2302'}
            meta={pinTag}
            colorClass={isDht11 ? 'text-sky-300' : 'text-slate-100'}
            compact={compact}
          />
          <div className="flex items-center gap-1.5">
            <div className="grid shrink-0 grid-cols-3 gap-0.5 rounded-xs border border-white/15 bg-slate-900/90 p-0.5">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className={`h-1 w-1.5 rounded-[1px] ${isDht11 ? 'bg-sky-400/70' : 'bg-slate-200/75'}`}
                />
              ))}
            </div>
            <div className="min-w-0 flex-1 font-mono leading-tight tabular-nums">
              <div className={`${valSize} font-bold text-white`}>
                {isDht11 ? tempC.toFixed(0) : tempC.toFixed(1)}°C
              </div>
              <div className="text-[8px] text-cyan-300">{rh}% RH</div>
            </div>
          </div>
          {interactive && onValueChange && (
            <input
              type="range"
              min={0}
              max={isDht11 ? 50 : 80}
              step={isDht11 ? 1 : 0.5}
              value={tempC}
              aria-label={`${w.label} temperature`}
              onChange={(e) => onValueChange(e.target.value)}
              className="h-1 w-full cursor-pointer accent-sky-400"
            />
          )}
        </div>
      );
    }

    case 'QEnvI2cSensor': {
      const isBme = pid === 'bme280';
      const isBmp = pid === 'bmp280';
      const isSht31 = pid === 'sht31';
      const tag = isBme ? 'BME280 · TPH' : isBmp ? 'BMP280 · TP' : isSht31 ? 'SHT31 · PTFE' : 'SHT40 · µRH';
      const borderCls = isBme
        ? 'border-violet-400/60'
        : isBmp
          ? 'border-fuchsia-400/60'
          : isSht31
            ? 'border-emerald-400/60'
            : 'border-teal-400/60';
      const baro = isBme || isBmp;
      const pct = clamp(baro ? ((num - 950) / 100) * 100 : (num / 100) * 100, 5, 98);
      const displayVal = shown.includes(unit) ? shown : `${(num || (baro ? 1013 : 48)).toFixed(baro ? 0 : 1)}${unit || (baro ? 'hPa' : '%')}`;
      return (
        <div
          className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border ${borderCls} bg-slate-950 ${pad}`}
        >
          <HeaderStrip tag={tag} meta="I2C" colorClass={isBme || isBmp ? 'text-violet-300' : 'text-emerald-300'} compact={compact} />
          <div className="flex items-center gap-1.5">
            <svg viewBox="0 0 36 22" className={compact ? 'h-4 w-7 shrink-0' : 'h-6 w-10 shrink-0'}>
              <path d="M 4 19 A 14 14 0 0 1 32 19" fill="none" stroke="#1e293b" strokeWidth="4" strokeLinecap="round" />
              <path
                d="M 4 19 A 14 14 0 0 1 32 19"
                fill="none"
                stroke={isBme ? '#a78bfa' : isBmp ? '#e879f9' : '#34d399'}
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={`${(pct / 100) * 44} 44`}
              />
              <circle cx="18" cy="19" r="2.2" fill="#f8fafc" />
            </svg>
            <div className={`min-w-0 flex-1 truncate font-mono ${valSize} font-bold text-white tabular-nums`}>
              {displayVal}
            </div>
          </div>
          {interactive && onValueChange && (
            <input
              type="range"
              min={baro ? 950 : 0}
              max={baro ? 1050 : 100}
              value={num || (baro ? 1013 : 48)}
              aria-label={`${w.label} value`}
              onChange={(e) => onValueChange(e.target.value)}
              className="h-1 w-full cursor-pointer accent-emerald-400"
            />
          )}
        </div>
      );
    }

    case 'QAirQualitySensor': {
      const ppm = clamp(num || 420, 400, 2500);
      const ratio = (ppm - 400) / 2100;
      const chipTag = pid === 'ens160' ? 'ENS160 · 4-MOX' : pid === 'ccs811' ? 'CCS811 · eCO2' : 'SGP30 · TVOC';
      const tone = ratio > 0.65 ? 'text-rose-400' : ratio > 0.35 ? 'text-amber-300' : 'text-emerald-300';
      return (
        <div className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border border-emerald-500/55 bg-slate-950 ${pad}`}>
          <HeaderStrip tag={chipTag} meta="I2C" colorClass="text-emerald-300" compact={compact} />
          <div className="flex items-end justify-between gap-1">
            <span className={`font-mono ${valSize} font-bold tabular-nums ${tone}`}>{Math.round(ppm)} ppm</span>
            <div className="flex items-end gap-0.5">
              {[0.2, 0.4, 0.6, 0.8, 1].map((t, i) => (
                <div
                  key={i}
                  className={`w-1.5 rounded-[1px] ${
                    ratio >= t - 0.15
                      ? i >= 4
                        ? 'bg-rose-400'
                        : i >= 2
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                      : 'bg-slate-800'
                  }`}
                  style={{ height: `${6 + i * 2}px` }}
                />
              ))}
            </div>
          </div>
          {interactive && onValueChange && (
            <input
              type="range"
              min={400}
              max={2500}
              step={10}
              value={ppm}
              aria-label={`${w.label} CO2`}
              onChange={(e) => onValueChange(e.target.value)}
              className="h-1 w-full cursor-pointer accent-emerald-400"
            />
          )}
        </div>
      );
    }

    case 'QGasAnalogSensor': {
      const isMq135 = pid === 'mq135_gas';
      const raw = clamp(num || 180, 0, 1000);
      const alert = raw > 550;
      return (
        <div
          className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border ${pad} ${
            alert ? 'border-rose-400 bg-rose-950/70' : 'border-amber-500/55 bg-slate-950'
          }`}
        >
          <HeaderStrip tag={isMq135 ? 'MQ-135 · NH3' : 'MQ-2 · LPG'} meta="ADC" colorClass={alert ? 'text-rose-300' : 'text-amber-300'} compact={compact} />
          <div className="flex items-center gap-1.5">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-300/60 bg-[radial-gradient(circle,#e2e8f0_15%,#475569_75%)] font-mono text-[6px] font-bold text-slate-950">
              {isMq135 ? 'AIR' : 'GAS'}
            </div>
            <div className="min-w-0 flex-1">
              <div className={`font-mono ${valSize} font-bold text-white tabular-nums`}>{Math.round(raw)}</div>
              <div className="text-[7px] font-mono text-amber-200/80">{alert ? 'THRESHOLD' : 'NOMINAL'}</div>
            </div>
          </div>
          {interactive && onValueChange && (
            <input
              type="range"
              min={0}
              max={1000}
              value={raw}
              aria-label={`${w.label} gas ppm`}
              onChange={(e) => onValueChange(e.target.value)}
              className="h-1 w-full cursor-pointer accent-amber-400"
            />
          )}
        </div>
      );
    }

    case 'QSoilMoistureSensor': {
      const isWater = pid === 'water_level_sensor';
      const pct = clamp(num || 42, 0, 100);
      return (
        <div className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border ${isWater ? 'border-rose-400/60' : 'border-sky-400/60'} bg-slate-950 ${pad}`}>
          <HeaderStrip tag={isWater ? 'WATER LADDER' : 'SOIL CAP'} meta="ADC" colorClass={isWater ? 'text-sky-300' : 'text-cyan-300'} compact={compact} />
          <div className="flex items-center gap-1.5">
            <div className="relative h-6 w-5 shrink-0 overflow-hidden rounded-[2px] border border-slate-500 bg-slate-900">
              <div
                className={`absolute inset-x-0 bottom-0 ${isWater ? 'bg-sky-400' : 'bg-cyan-500'}`}
                style={{ height: `${pct}%` }}
              />
            </div>
            <div className={`font-mono ${valSize} font-bold text-white tabular-nums`}>
              {Math.round(pct)}%
            </div>
          </div>
          {interactive && onValueChange && (
            <input
              type="range"
              min={0}
              max={100}
              value={pct}
              aria-label={`${w.label} moisture`}
              onChange={(e) => onValueChange(e.target.value)}
              className="h-1 w-full cursor-pointer accent-sky-400"
            />
          )}
        </div>
      );
    }

    case 'QImuSensor': {
      const deg = clamp(num || 0, -180, 180);
      const label = pid === 'icm20948' ? 'ICM20948 · 9DOF' : pid === 'bno055' ? 'BNO055 · EULER' : 'MPU6050 · 6DOF';
      return (
        <div className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border border-violet-500/60 bg-slate-950 ${pad}`}>
          <HeaderStrip tag={label} meta="I2C" colorClass="text-violet-300" compact={compact} />
          <div className="flex items-center gap-1.5">
            <svg viewBox="0 0 32 32" className={compact ? 'h-5 w-5 shrink-0' : 'h-7 w-7 shrink-0'}>
              <circle cx="16" cy="16" r="13" fill="#0f172a" stroke="#475569" strokeWidth="1.5" />
              <g transform={`rotate(${deg} 16 16)`}>
                <line x1="16" y1="16" x2="26" y2="16" stroke="#fb7185" strokeWidth="2.2" />
                <line x1="16" y1="16" x2="16" y2="6" stroke="#34d399" strokeWidth="2.2" />
                <circle cx="16" cy="16" r="2.2" fill="#38bdf8" />
              </g>
            </svg>
            <div className="min-w-0 flex-1 font-mono leading-tight tabular-nums">
              <div className={`${valSize} font-bold text-white`}>{deg.toFixed(0)}°</div>
              <div className="text-[7px] text-violet-300">{pid === 'bno055' ? 'QUAT' : 'XYZ'}</div>
            </div>
          </div>
          {interactive && onValueChange && (
            <input
              type="range"
              min={-180}
              max={180}
              value={deg}
              aria-label={`${w.label} tilt`}
              onChange={(e) => onValueChange(e.target.value)}
              className="h-1 w-full cursor-pointer accent-violet-400"
            />
          )}
        </div>
      );
    }

    case 'QTofRangeSensor': {
      const isL1 = pid === 'vl53l1x';
      const maxMm = isL1 ? 4000 : 2000;
      const mm = clamp(num || 420, 30, maxMm);
      const pct = (mm / maxMm) * 100;
      return (
        <div className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border border-rose-500/55 bg-slate-950 ${pad}`}>
          <HeaderStrip tag={isL1 ? 'VL53L1X · 4m' : 'VL53L0X · 2m'} meta="I2C" colorClass="text-rose-300" compact={compact} />
          <div className={`font-mono ${valSize} font-bold text-white tabular-nums`}>{Math.round(mm)} mm</div>
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div className="h-full bg-gradient-to-r from-rose-500 to-amber-400" style={{ width: `${pct}%` }} />
          </div>
          {interactive && onValueChange && (
            <input
              type="range"
              min={30}
              max={maxMm}
              step={10}
              value={mm}
              aria-label={`${w.label} distance mm`}
              onChange={(e) => onValueChange(e.target.value)}
              className="h-1 w-full cursor-pointer accent-rose-400"
            />
          )}
        </div>
      );
    }

    case 'QPresenceSensor': {
      const isRadar = pid === 'ld2410_mmwave';
      const active = w.value === '1' || w.value === 'true' || num > 0;
      const body = (
        <div
          className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border ${pad} ${
            active
              ? isRadar
                ? 'border-sky-400 bg-sky-950/75'
                : 'border-amber-400 bg-amber-950/70'
              : 'border-slate-700 bg-slate-950'
          }`}
        >
          <HeaderStrip tag={isRadar ? 'LD2410 · 24G' : 'PIR · HC-SR501'} meta={pinTag} colorClass={active ? 'text-white' : 'text-slate-400'} compact={compact} />
          <div className="flex items-center justify-between gap-1">
            <svg viewBox="0 0 28 20" className="h-5 w-7 shrink-0">
              <circle cx="14" cy="17" r="3" fill={active ? (isRadar ? '#38bdf8' : '#fbbf24') : '#475569'} />
              <path d="M8 14 A 8 8 0 0 1 20 14" fill="none" stroke={active ? '#38bdf8' : '#334155'} strokeWidth="1.6" />
              <path d="M4 11 A 13 13 0 0 1 24 11" fill="none" stroke={active ? '#7dd3fc' : '#1e293b'} strokeWidth="1.4" />
            </svg>
            <span className={`font-mono ${valSize} font-bold ${active ? 'text-emerald-300' : 'text-slate-400'}`}>
              {active ? 'MOTION' : 'CLEAR'}
            </span>
          </div>
        </div>
      );
      if (interactive && onValueChange) {
        return (
          <button
            type="button"
            onClick={() => {
              onValueChange(active ? '0' : '1');
              onButtonClick?.();
            }}
            className="h-full w-full cursor-pointer text-left"
          >
            {body}
          </button>
        );
      }
      return body;
    }

    case 'QRotaryEncoder': {
      const steps = Math.round(num || 0);
      const deg = (steps * 15) % 360;
      return (
        <div className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border border-sky-500/55 bg-slate-950 ${pad}`}>
          <HeaderStrip tag="EC11 · ENC" meta={pinTag} colorClass="text-sky-300" compact={compact} />
          <div className="flex items-center gap-1.5">
            <svg viewBox="0 0 28 28" className="h-6 w-6 shrink-0">
              <circle cx="14" cy="14" r="11" fill="#1e293b" stroke="#94a3b8" strokeWidth="1.5" />
              <line
                x1="14"
                y1="14"
                x2={14 + Math.cos(((deg - 90) * Math.PI) / 180) * 8}
                y2={14 + Math.sin(((deg - 90) * Math.PI) / 180) * 8}
                stroke="#38bdf8"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
            <span className={`font-mono ${valSize} font-bold text-white tabular-nums`}>{steps}</span>
            {interactive && onValueChange && (
              <div className="ml-auto flex gap-0.5">
                <button
                  type="button"
                  onClick={() => onValueChange(String(steps - 1))}
                  className="rounded-xs bg-slate-800 px-1 font-mono text-[9px] text-white hover:bg-slate-700"
                >
                  −
                </button>
                <button
                  type="button"
                  onClick={() => onValueChange(String(steps + 1))}
                  className="rounded-xs bg-sky-600 px-1 font-mono text-[9px] text-white hover:bg-sky-500"
                >
                  +
                </button>
              </div>
            )}
          </div>
        </div>
      );
    }

    case 'QTouchPadSensor': {
      const touched = w.value === '1' || w.value === 'true' || num > 0;
      return (
        <button
          type="button"
          disabled={!interactive}
          onClick={() => {
            onValueChange?.(touched ? '0' : '1');
            onButtonClick?.();
          }}
          className={`flex h-full w-full flex-col items-center justify-between overflow-hidden rounded-xs border ${pad} ${
            touched
              ? 'border-amber-300 bg-amber-500/25 text-amber-100'
              : 'border-amber-500/50 bg-slate-950 text-amber-300'
          } ${interactive ? 'cursor-pointer' : ''}`}
        >
          <HeaderStrip tag="CAP TOUCH" meta={pinTag} colorClass="text-amber-300" compact={compact} />
          <div className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-dashed border-current font-mono text-[8px] font-bold">
            {touched ? 'ON' : 'T'}
          </div>
        </button>
      );
    }

    case 'QHallSensor': {
      const mag = clamp(num || 0, -100, 100);
      return (
        <div className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border border-indigo-400/60 bg-slate-950 ${pad}`}>
          <HeaderStrip tag="HALL · mT" meta={pinTag} colorClass="text-indigo-300" compact={compact} />
          <div className="flex items-center gap-1">
            <span className="rounded-xs bg-rose-600 px-1 font-mono text-[7px] font-bold text-white">N</span>
            <div className="relative h-2 flex-1 rounded-full bg-slate-800">
              <div
                className="absolute top-0 h-2 w-2 -translate-x-1/2 rounded-full bg-white"
                style={{ left: `${((mag + 100) / 200) * 100}%` }}
              />
            </div>
            <span className="rounded-xs bg-sky-600 px-1 font-mono text-[7px] font-bold text-white">S</span>
          </div>
          {interactive && onValueChange ? (
            <input
              type="range"
              min={-100}
              max={100}
              value={mag}
              aria-label={`${w.label} flux`}
              onChange={(e) => onValueChange(e.target.value)}
              className="h-1 w-full cursor-pointer accent-indigo-400"
            />
          ) : (
            <div className="text-center font-mono text-[8px] text-slate-200 tabular-nums">{mag} mT</div>
          )}
        </div>
      );
    }

    case 'QGpsGnssSensor': {
      const sats = clamp(Math.round(num || 7), 0, 16);
      const locked = sats >= 4;
      return (
        <div className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border border-sky-500/60 bg-slate-950 ${pad}`}>
          <HeaderStrip tag="NEO-6M · GNSS" meta="UART" colorClass="text-sky-300" compact={compact} />
          <div className="flex items-center justify-between font-mono">
            <span className={`${valSize} font-bold tabular-nums ${locked ? 'text-emerald-300' : 'text-amber-300'}`}>
              {sats} SAT
            </span>
            <span className="text-[7.5px] text-slate-300">{locked ? '3D FIX' : 'ACQ'}</span>
          </div>
          {interactive && onValueChange && (
            <input
              type="range"
              min={0}
              max={12}
              value={sats}
              aria-label={`${w.label} satellites`}
              onChange={(e) => onValueChange(e.target.value)}
              className="h-1 w-full cursor-pointer accent-emerald-400"
            />
          )}
        </div>
      );
    }

    case 'QLuxI2cSensor': {
      const lux = clamp(num || 320, 0, 65535);
      const glow = clamp(lux / 1200, 0.12, 1);
      return (
        <div className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border border-amber-400/60 bg-slate-950 ${pad}`}>
          <HeaderStrip tag="BH1750 · LUX" meta="I2C" colorClass="text-amber-300" compact={compact} />
          <div className="flex items-center gap-1.5">
            <div
              className="h-5 w-5 shrink-0 rounded-full border border-amber-300/70"
              style={{ background: `rgba(251,191,36,${glow})` }}
            />
            <span className={`font-mono ${valSize} font-bold text-white tabular-nums`}>{Math.round(lux)} lx</span>
          </div>
          {interactive && onValueChange && (
            <input
              type="range"
              min={0}
              max={2000}
              step={20}
              value={Math.min(2000, lux)}
              aria-label={`${w.label} lux`}
              onChange={(e) => onValueChange(e.target.value)}
              className="h-1 w-full cursor-pointer accent-amber-400"
            />
          )}
        </div>
      );
    }

    case 'QColorSensor': {
      const hue = Math.round(clamp(num || 195, 0, 360));
      return (
        <div className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border border-slate-500/70 bg-slate-950 ${pad}`}>
          <HeaderStrip tag="TCS34725 · RGB" meta="I2C" colorClass="text-white" compact={compact} />
          <div className="flex items-center gap-1.5">
            <div
              className="h-5 w-8 shrink-0 rounded-xs border border-white/30"
              style={{ backgroundColor: `hsl(${hue} 85% 55%)` }}
            />
            <span className="truncate font-mono text-[9px] font-bold text-slate-200 tabular-nums">{hue}° HUE</span>
          </div>
          {interactive && onValueChange && (
            <input
              type="range"
              min={0}
              max={360}
              value={hue}
              aria-label={`${w.label} hue`}
              onChange={(e) => onValueChange(e.target.value)}
              className="h-1 w-full cursor-pointer accent-sky-400"
            />
          )}
        </div>
      );
    }

    case 'QPowerMonitor': {
      const is226 = pid === 'ina226';
      const mA = clamp(num || 240, 0, 3200);
      const v = is226 ? 12.1 : 5.0;
      const mw = Math.round(v * mA);
      return (
        <div className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border border-amber-500/60 bg-slate-950 ${pad}`}>
          <HeaderStrip tag={is226 ? 'INA226 · 36V' : 'INA219 · 26V'} meta="I2C" colorClass="text-amber-300" compact={compact} />
          <div className="grid grid-cols-3 gap-0.5 font-mono text-[8px] leading-tight tabular-nums">
            <div><span className="text-slate-400">V </span><span className="text-emerald-300">{v.toFixed(1)}</span></div>
            <div><span className="text-slate-400">A </span><span className="text-sky-300">{Math.round(mA)}m</span></div>
            <div><span className="text-slate-400">W </span><span className="text-amber-300">{(mw / 1000).toFixed(1)}</span></div>
          </div>
          {interactive && onValueChange && (
            <input
              type="range"
              min={0}
              max={2000}
              step={20}
              value={Math.min(2000, mA)}
              aria-label={`${w.label} current`}
              onChange={(e) => onValueChange(e.target.value)}
              className="h-1 w-full cursor-pointer accent-amber-400"
            />
          )}
        </div>
      );
    }

    case 'QAdc16Sensor': {
      const mv = clamp(num || 1650, 0, 3300);
      return (
        <div className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border border-cyan-500/60 bg-slate-950 ${pad}`}>
          <HeaderStrip tag="ADS1115 · 16b" meta="4CH" colorClass="text-cyan-300" compact={compact} />
          <div className="grid grid-cols-4 gap-0.5 items-end h-5">
            {[1, 0.72, 0.45, 0.28].map((mult, i) => (
              <div key={i} className="h-full rounded-[1px] bg-slate-900 flex items-end overflow-hidden">
                <div
                  className="w-full bg-cyan-400"
                  style={{ height: `${clamp((mv / 3300) * 100 * mult, 8, 100)}%` }}
                />
              </div>
            ))}
          </div>
          <div className="font-mono text-[8px] text-white tabular-nums">{Math.round(mv)} mV</div>
        </div>
      );
    }

    case 'QLoadCellSensor': {
      const g = clamp(num || 250, 0, 5000);
      return (
        <div className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border border-emerald-500/55 bg-slate-950 ${pad}`}>
          <HeaderStrip tag="HX711 · 24b" meta="LOAD" colorClass="text-emerald-300" compact={compact} />
          <div className="flex items-center justify-between font-mono">
            <span className={`${valSize} font-bold text-white tabular-nums`}>{Math.round(g)} g</span>
            <span className="text-[7px] text-emerald-300">TARE</span>
          </div>
          {interactive && onValueChange && (
            <input
              type="range"
              min={0}
              max={5000}
              step={25}
              value={g}
              aria-label={`${w.label} weight`}
              onChange={(e) => onValueChange(e.target.value)}
              className="h-1 w-full cursor-pointer accent-emerald-400"
            />
          )}
        </div>
      );
    }

    case 'QEPaperDisplay': {
      const sz = pid.includes('420') ? '4.2"' : pid.includes('290') ? '2.9"' : '2.13"';
      return (
        <div className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border-2 border-slate-500 bg-[#e7e5df] text-slate-900 ${pad}`}>
          <div className="flex items-center justify-between font-mono text-[7px] font-bold">
            <span>E-INK {sz}</span>
            <span>B/W/R</span>
          </div>
          <div className="truncate font-serif text-[11px] font-bold leading-tight">{displayValue || w.label}</div>
          <div className="h-0.5 w-full bg-slate-900" />
        </div>
      );
    }

    case 'QNeoPixelMatrix': {
      const hueShift = Math.round(num || 0);
      return (
        <div className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border border-fuchsia-500/55 bg-slate-950 ${pad}`}>
          <HeaderStrip tag="WS2812B" meta="RGB" colorClass="text-fuchsia-300" compact={compact} />
          <div className="grid grid-cols-8 gap-0.5">
            {Array.from({ length: 16 }).map((_, i) => (
              <div
                key={i}
                className="aspect-square rounded-full"
                style={{ backgroundColor: `hsl(${(i * 22 + hueShift) % 360} 88% 58%)` }}
              />
            ))}
          </div>
        </div>
      );
    }

    case 'QMax7219Matrix': {
      return (
        <div className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border border-rose-500/60 bg-black ${pad}`}>
          <HeaderStrip tag="MAX7219 · 8×8" meta="SPI" colorClass="text-rose-400" compact={compact} />
          <div className="grid grid-cols-8 gap-[2px]">
            {Array.from({ length: 24 }).map((_, i) => {
              const lit = (i % 9 === 0) || (i > 7 && i < 16 && i % 2 === 0);
              return (
                <div
                  key={i}
                  className={`aspect-square rounded-full ${lit ? 'bg-rose-500 shadow-[0_0_4px_#f43f5e]' : 'bg-rose-950/80'}`}
                />
              );
            })}
          </div>
        </div>
      );
    }

    case 'QTm1637Display': {
      const digits = (shown.replace(/[^0-9.:-]/g, '') || '12:34').slice(0, 5);
      return (
        <div className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border border-rose-500/60 bg-black ${pad}`}>
          <HeaderStrip tag="TM1637 · 4D" meta="CLK" colorClass="text-rose-300" compact={compact} />
          <div className="text-center font-mono text-[13px] font-bold tracking-[0.18em] text-rose-400 tabular-nums">
            {digits}
          </div>
        </div>
      );
    }

    case 'QTouchController': {
      const chip = pid.includes('gt911')
        ? 'GT911 · 5PT'
        : pid.includes('ft6336')
          ? 'FT6336 · 2PT'
          : pid.includes('cst816')
            ? 'CST816S'
            : 'XPT2046 · RES';
      return (
        <div className={`flex h-full w-full flex-col justify-between overflow-hidden rounded-xs border border-sky-400/60 bg-slate-950 ${pad}`}>
          <HeaderStrip tag={chip} meta="TCH" colorClass="text-sky-300" compact={compact} />
          <div className="relative flex flex-1 items-center justify-center rounded-xs border border-dashed border-sky-500/40 bg-sky-950/25">
            <div className="h-3 w-3 rounded-full border border-sky-300 bg-sky-400/40" />
            <span className="ml-1 font-mono text-[8px] text-sky-200 tabular-nums">
              {w.value || 'x:120,y:96'}
            </span>
          </div>
        </div>
      );
    }

    default:
      return null;
  }
}
