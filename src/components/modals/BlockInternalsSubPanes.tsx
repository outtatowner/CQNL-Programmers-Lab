import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import type { Esp32BoardConfig } from '../../engine/esp32s3';
import {
  applyPhysicalSupport,
  applyTautologySeal,
  resolveBothPhysicalAndTautological,
  type VoxelWorld,
} from '../../engine/voxel_world';

interface PhysicalSummary {
  status: string;
  summary: string;
  estimatedSramBytes: number;
  estimatedGpioCount: number;
  maxGpio: number;
  floatingCoords: ReadonlyArray<unknown>;
}

interface TautologicalSummary {
  status: string;
  summary: string;
  merkle64: string;
}

export function BlockAsmLoweringPane({
  config,
  phys,
  asmCode,
  headerPreview,
}: {
  config: Esp32BoardConfig;
  phys: PhysicalSummary;
  asmCode: string;
  headerPreview: string;
}) {
  return (
    <div className="flex flex-col gap-3 font-mono">
      <div className="grid grid-cols-3 gap-2 text-xs">
        <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center gap-1 text-[10px] text-slate-500">
            <Cpu className="h-3 w-3" />
            <span>Target</span>
          </div>
          <div className="mt-1 font-bold text-slate-900 dark:text-slate-100">
            {(config.chip ?? 's3').toUpperCase()} · {config.profile}
          </div>
        </div>
        <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="text-[10px] text-slate-500">SRAM Est.</div>
          <div className="mt-1 font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {(phys.estimatedSramBytes / 1024).toFixed(1)} KB
          </div>
        </div>
        <div className="rounded-md border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="text-[10px] text-slate-500">GPIO Used</div>
          <div className="mt-1 font-bold tabular-nums text-slate-900 dark:text-slate-100">
            {phys.estimatedGpioCount} / {phys.maxGpio}
          </div>
        </div>
      </div>

      <div className="grid gap-2 md:grid-cols-2">
        <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="mb-1.5 text-[11px] font-bold text-slate-900 dark:text-slate-100">
            Active App ASM Lowering
          </div>
          <pre className="max-h-[52vh] overflow-auto rounded border border-slate-200 bg-white p-2 text-[10.5px] leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-indigo-200">
            {asmCode || '; No ASM emitted yet'}
          </pre>
        </div>
        <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="mb-1.5 text-[11px] font-bold text-slate-900 dark:text-slate-100">
            esp32_cqnl_voxel4d.hpp
          </div>
          <pre className="max-h-[52vh] overflow-auto rounded border border-slate-200 bg-white p-2 text-[10.5px] leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-emerald-200">
            {headerPreview}
          </pre>
        </div>
      </div>
    </div>
  );
}

export function BlockVerifyPane({
  world,
  config,
  phys,
  taut,
  onChangeWorld,
}: {
  world: VoxelWorld;
  config: Esp32BoardConfig;
  phys: PhysicalSummary;
  taut: TautologicalSummary;
  onChangeWorld: (next: VoxelWorld) => void;
}) {
  return (
    <div className="flex flex-col gap-3 font-mono">
      <div className="grid gap-2 md:grid-cols-2">
        <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
              <Wrench className="h-3.5 w-3.5 text-sky-500" />
              <span>Physical Resolution</span>
            </span>
            <span className={phys.status === 'PASS' ? 'text-xs font-bold text-emerald-500' : 'text-xs font-bold text-rose-500'}>
              {phys.status}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">{phys.summary}</p>
          <button
            type="button"
            onClick={() => onChangeWorld(applyPhysicalSupport(world, config))}
            className="mt-3 rounded bg-sky-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-700"
          >
            Drop () Support Pillars ({phys.floatingCoords.length})
          </button>
        </div>

        <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              <span>Tautological Resolution</span>
            </span>
            <span className={taut.status === 'TAUT' ? 'text-xs font-bold text-emerald-500' : 'text-xs font-bold text-amber-500'}>
              {taut.status}
            </span>
          </div>
          <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-300">
            {taut.summary} · Merkle64 {taut.merkle64}
          </p>
          <button
            type="button"
            onClick={() => onChangeWorld(applyTautologySeal(world))}
            className="mt-3 rounded bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-700"
          >
            Seal with T* Beacons
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-500/40 bg-emerald-50 p-3 dark:bg-emerald-950/30">
        <div className="flex items-center gap-2 text-xs text-emerald-950 dark:text-emerald-100">
          {phys.status === 'PASS' && taut.status === 'TAUT' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-amber-600" />
          )}
          <span className="font-semibold">
            {phys.status === 'PASS' && taut.status === 'TAUT'
              ? 'Both Physical & Tautological Proofs Verified (256/256)'
              : 'Resolution defects detected — click to seal both'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onChangeWorld(resolveBothPhysicalAndTautological(world, config))}
          className="rounded bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800"
        >
          Resolve Both ()
        </button>
      </div>
    </div>
  );
}
