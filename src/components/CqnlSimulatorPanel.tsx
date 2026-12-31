import { useMemo, useState } from 'react';
import { CheckCircle2, XCircle, Zap } from 'lucide-react';
import {
  BOUNDARY_PROBE_FIXTURES,
  CQNL_EXPLICIT_NON_CLAIMS,
  checkConsOrder,
  exportDeterministicTraceJson,
  informationLeq,
  runDeterministicReplay,
  stepReplayCursor,
  type BoundaryFrameInput,
} from '../engine/boundary_gate';
import {
  HOLON_ATTESTATION_GATES,
  QCNL10_LYAP_DELTA,
  QCNL10_MAGIC,
  QCNL10_OPCODES,
  QCNL10_PERMEABILITY,
  QCNL10_SANCTUARY,
  QCNL10_UNITY,
  QCNL10_VERSION_CODE,
  buildAndRunQco,
  fmtHex32,
  fmtHexByte,
  simulateBaremetalOsmosis,
  type HolonGateRow,
} from '../engine/cqnl_core';

const QCO_PRESETS = [
  { label: 'damp.qcnl', scales: '0.5, 0.25', steps: 3 },
  { label: '0.125', scales: '0.125', steps: 2 },
  { label: '1.0 (reject)', scales: '0.5, 1.0', steps: 3 },
  { label: '0.999999 (reject)', scales: '0.999999', steps: 3 },
] as const;

const STATUS_STYLE: Record<HolonGateRow['status'], string> = {
  PASS: 'text-emerald-700 dark:text-emerald-400',
  PASS_LIMITED: 'text-blue-700 dark:text-sky-400',
  PARTIAL: 'text-amber-700 dark:text-amber-400',
  CURRENT: 'text-slate-700 dark:text-slate-300',
};

function fmtQ16Decimal(v: number): string {
  return (v / QCNL10_UNITY).toFixed(6);
}

export function CqnlSimulatorPanel() {
  const [scalesInput, setScalesInput] = useState('0.5, 0.25');
  const [steps, setSteps] = useState(3);
  const [midOp, setMidOp] = useState<'LYAP' | 'BAN3'>('LYAP');
  const [rawAdc, setRawAdc] = useState(2048);
  const [replayFrames, setReplayFrames] = useState<BoundaryFrameInput[]>([
    BOUNDARY_PROBE_FIXTURES.validAllow,
    BOUNDARY_PROBE_FIXTURES.staleReplay,
    BOUNDARY_PROBE_FIXTURES.invalidGateByte,
    BOUNDARY_PROBE_FIXTURES.malformedMagic,
    BOUNDARY_PROBE_FIXTURES.missingWitness,
  ]);
  const [replayCursor, setReplayCursor] = useState(5);
  const [consFlipped, setConsFlipped] = useState(false);

  const qco = useMemo(() => buildAndRunQco(scalesInput, steps, midOp), [scalesInput, steps, midOp]);
  const hal = useMemo(() => simulateBaremetalOsmosis(rawAdc), [rawAdc]);
  const replaySession = useMemo(() => {
    const base = runDeterministicReplay(replayFrames);
    return { ...base, cursor: Math.max(0, Math.min(base.history.length, replayCursor)) };
  }, [replayFrames, replayCursor]);
  const traceJson = useMemo(() => exportDeterministicTraceJson(replaySession), [replaySession]);
  const consCheck = useMemo(
    () =>
      checkConsOrder(
        consFlipped ? { car: 'LISP', cdr: '(. ASM ())' } : { car: 'ASM', cdr: '(. LISP ())' }
      ),
    [consFlipped]
  );

  const dampedPct = Math.min(100, Math.max(0, (Math.abs(hal.dampedQ16) / QCNL10_UNITY) * 100));
  const sanctuaryPct = (QCNL10_SANCTUARY / QCNL10_UNITY) * 100;

  return (
    <div className="space-y-5">
      {/* Part A: .qco Compiler, Admission Gate & Exact VM */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-slate-800">
          <div>
            <h2 className="font-display text-base font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              Part A · .qco Admission Gate &amp; Exact Q16.16 VM
            </h2>
            <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
              A_normative/src/qcnl10_core.c · magic {fmtHex32(QCNL10_MAGIC)} · ver 0x{QCNL10_VERSION_CODE.toString(16).toUpperCase().padStart(4, '0')} · ΔE {fmtHex32(QCNL10_LYAP_DELTA)}
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 font-mono text-xs font-semibold ${
              qco.admitted ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
            }`}
          >
            {qco.admitted ? (
              <>
                <CheckCircle2 className="h-4 w-4" />
                <span>ADMIT</span>
              </>
            ) : (
              <>
                <XCircle className="h-4 w-4" />
                <span>REJECT</span>
              </>
            )}
          </span>
        </div>

        {/* Controls */}
        <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto_auto]">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
              Contractive Q16.16 scales (0 &lt; s &lt; 1, comma-separated, max 16)
            </span>
            <input
              aria-label="QCO contractive scales"
              type="text"
              value={scalesInput}
              onChange={(e) => setScalesInput(e.target.value)}
              placeholder="0.5, 0.25"
              className="rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            />
          </label>

          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">Steps (1–8)</span>
            <div className="flex items-center gap-2 rounded-md border border-slate-300 bg-slate-50 px-2.5 py-1 dark:border-slate-700 dark:bg-[#0B0F17]">
              <input
                aria-label="VM execution steps"
                type="range"
                min={1}
                max={8}
                value={steps}
                onChange={(e) => setSteps(Number(e.target.value))}
                className="w-24 accent-blue-600"
              />
              <span className="w-4 text-right font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                {steps}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">Mid-Op Policy</span>
            <div className="inline-flex self-start overflow-hidden rounded-md border border-slate-300 dark:border-slate-700">
              {(['LYAP', 'BAN3'] as const).map((op) => (
                <button
                  key={op}
                  type="button"
                  onClick={() => setMidOp(op)}
                  className={`whitespace-nowrap px-3 py-1.5 font-mono text-xs font-medium transition-colors ${
                    midOp === op
                      ? 'bg-blue-600 text-white'
                      : 'bg-white text-slate-600 hover:bg-slate-50 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {op}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Presets */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {QCO_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setScalesInput(p.scales);
                setSteps(p.steps);
              }}
              className={`whitespace-nowrap rounded-md border px-2.5 py-1 font-mono text-[11px] transition-colors ${
                scalesInput.trim() === p.scales
                  ? 'border-blue-500 bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-sky-300'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Result */}
        {!qco.admitted ? (
          <div className="mt-4 rounded-md border border-red-200 bg-red-50/70 px-4 py-3 text-xs text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">
            <p className="font-mono font-semibold">{qco.reason}</p>
            <p className="mt-1 opacity-85">
              Strict parser admits only positive decimal literals quantizing into [1, 65535] Q16.16 — rejecting zero, unity, negatives, hex, and NaN/Inf.
            </p>
          </div>
        ) : (
          <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
            {/* Wire Hex Dump & Opcode Sequence */}
            <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#0B0F17]">
              <div>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Canonical grammar ({qco.opcodes.length} ops · {qco.wireBytes.length} bytes LE)
                </span>
                <p className="mt-1 break-words font-mono text-xs font-medium text-slate-900 dark:text-sky-300">
                  {qco.opcodes.join(' → ')}
                </p>
              </div>
              <div className="space-y-1.5 border-t border-slate-200 pt-2.5 font-mono text-[11px] dark:border-slate-800">
                <div className="flex flex-wrap gap-x-2">
                  <span className="w-16 shrink-0 text-slate-500 dark:text-slate-400">hdr 16B</span>
                  <span className="break-all text-slate-800 dark:text-slate-200">{qco.headerHex}</span>
                </div>
                <div className="flex flex-wrap gap-x-2">
                  <span className="w-16 shrink-0 text-slate-500 dark:text-slate-400">code</span>
                  <span className="break-all text-blue-700 dark:text-sky-400">{qco.codeHex}</span>
                </div>
                <div className="flex flex-wrap gap-x-2">
                  <span className="w-16 shrink-0 text-slate-500 dark:text-slate-400">imms</span>
                  <span className="break-all text-emerald-700 dark:text-emerald-400">{qco.immHex}</span>
                </div>
              </div>
            </div>

            {/* Registers & Energy */}
            <div className="rounded-md border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-[#0B0F17]">
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span className="font-medium">VM Registers after {qco.stepsRun} step{qco.stepsRun === 1 ? '' : 's'}</span>
                <span className="font-mono tabular-nums">
                  E = {fmtHex32(qco.energyQ16)}
                </span>
              </div>
              <div className="mt-2 divide-y divide-slate-200 font-mono text-xs dark:divide-slate-800">
                {qco.registers.map((val, idx) => (
                  <div key={idx} className="flex items-center justify-between py-1.5 tabular-nums">
                    <span className="text-slate-500 dark:text-slate-400">
                      r{idx} <span className="text-[11px]">(s={qco.scalesRaw[idx]})</span>
                    </span>
                    <span className="text-slate-900 dark:text-slate-100">
                      {fmtHex32(val)}{' '}
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        ({fmtQ16Decimal(val)})
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Part F: Bare-Metal HAL + RTL OP_OSMOSIS */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3.5 dark:border-slate-800">
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              Part F · Bare-Metal HAL &amp; RTL OP_OSMOSIS
            </h2>
            <p className="mt-0.5 break-words [overflow-wrap:anywhere] font-mono text-[11px] text-slate-500 dark:text-slate-400">
              F_silicon/cqnl_baremetal_hal/src/cqnl_baremetal_hal.c · permeability {fmtHex32(QCNL10_PERMEABILITY)} · BAN3 {fmtHex32(QCNL10_SANCTUARY)}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRawAdc(2048)}
              className="whitespace-nowrap rounded-md border border-slate-200 bg-white px-2.5 py-1 font-mono text-[11px] font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Mid (2048)
            </button>
            <button
              type="button"
              onClick={() => setRawAdc(4095)}
              className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1 font-mono text-[11px] font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200 dark:hover:bg-amber-900/50"
            >
              <Zap className="h-3 w-3" />
              <span>Inject Spike (4095)</span>
            </button>
          </div>
        </div>

        <div className="mt-4">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="hal-adc-slider" className="font-medium text-slate-700 dark:text-slate-300">
              12-bit ADC Sensor Input
            </label>
            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {hal.clampedAdc} / 4095
            </span>
          </div>
          <input
            id="hal-adc-slider"
            type="range"
            min={0}
            max={4095}
            value={rawAdc}
            onChange={(e) => setRawAdc(Number(e.target.value))}
            className="mt-2 w-full accent-blue-600"
          />

          {/* Damped output bar with BAN3 threshold marker */}
          <div className="relative mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className={`h-full transition-all duration-100 ${
                hal.banachViolation ? 'bg-amber-500' : 'bg-blue-600 dark:bg-sky-500'
              }`}
              style={{ width: `${dampedPct}%` }}
            />
            <span
              aria-hidden="true"
              title="BAN3 sanctuary limit 0x7000"
              className="absolute top-0 bottom-0 w-px bg-slate-900/70 dark:bg-white/70"
              style={{ left: `${sanctuaryPct}%` }}
            />
          </div>
          <div className="relative mt-1 h-4 font-mono text-[10px] text-slate-500 dark:text-slate-400">
            <span className="absolute left-0">0x00000000</span>
            <span
              className="absolute -translate-x-1/2 whitespace-nowrap"
              style={{ left: `${sanctuaryPct}%` }}
            >
              BAN3 0x7000
            </span>
            <span className="absolute right-0">UNITY 0x10000</span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'Q16 Normalized', value: fmtHex32(hal.normalizedQ16) },
            {
              label: 'BAN3 Guard',
              value: hal.banachViolation ? 'CLAMP 0x7000' : 'PASS',
              highlight: hal.banachViolation ? 'amber' : 'emerald',
            },
            { label: 'OP_OSMOSIS Out', value: fmtHex32(hal.dampedQ16) },
            { label: 'Damped Float', value: fmtQ16Decimal(hal.dampedQ16) },
            { label: 'PWM Duty', value: `${hal.pwmDuty} / 1000` },
            { label: 'Gamma Budget', value: `${hal.gammaBudget} step${hal.gammaBudget === 1 ? '' : 's'}` },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-md border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-[#0B0F17]"
            >
              <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">{stat.label}</div>
              <div
                className={`mt-0.5 font-mono text-xs font-semibold tabular-nums ${
                  stat.highlight === 'amber'
                    ? 'text-amber-700 dark:text-amber-400'
                    : stat.highlight === 'emerald'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {stat.value}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Truthful Attestation + Wire Opcode Bijection */}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
              HOLON_ATTESTATION_2026_11_01.json
            </h2>
            <span className="font-mono text-[11px] text-amber-700 dark:text-amber-400">
              H = 0 · holon_closed: false
            </span>
          </div>
          {/* Stacked layout on narrow mobile so Evidence Note never clips */}
          <ul className="divide-y divide-slate-100 text-xs sm:hidden dark:divide-slate-800">
            {HOLON_ATTESTATION_GATES.map((row) => (
              <li key={row.gate} className="space-y-1 px-4 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    <span className="mr-2 font-mono font-semibold">{row.gate}</span>
                    {row.title}
                  </span>
                  <span className={`shrink-0 font-mono text-[11px] font-semibold ${STATUS_STYLE[row.status]}`}>
                    {row.status}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">{row.note}</p>
              </li>
            ))}
          </ul>
          {/* Full table on tablet & desktop */}
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/70 font-mono text-[10px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2">Gate</th>
                  <th className="px-3 py-2">Subsystem</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-4 py-2">Evidence Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {HOLON_ATTESTATION_GATES.map((row) => (
                  <tr key={row.gate}>
                    <td className="px-4 py-2 font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {row.gate}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-medium text-slate-700 dark:text-slate-300">
                      {row.title}
                    </td>
                    <td className={`whitespace-nowrap px-3 py-2 font-mono font-semibold ${STATUS_STYLE[row.status]}`}>
                      {row.status}
                    </td>
                    <td className="px-4 py-2 text-slate-600 dark:text-slate-400">{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
              Frozen Opcode Wire Bijection
            </h2>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              qcnl10.h
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/70 font-mono text-[10px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-400">
                <tr>
                  <th className="px-4 py-2">Op</th>
                  <th className="px-3 py-2">Wire</th>
                  <th className="px-4 py-2">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {QCNL10_OPCODES.map((op) => (
                  <tr key={op.name}>
                    <td className="px-4 py-1.5 font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {op.name}
                    </td>
                    <td className="px-3 py-1.5 font-mono text-blue-700 tabular-nums dark:text-sky-400">
                      0x{fmtHexByte(op.wire)}
                    </td>
                    <td className="px-4 py-1.5 text-slate-600 dark:text-slate-400">{op.role}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Boundary Gate A · Preorder Separation · Break-the-Invariant · Deterministic Replay */}
      <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
              Boundary Gate A · Preorder (⊑) · Fail-Closed Replay
            </h2>
            <p className="mt-0.5 font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
              Gate A (1→ALLOW, 0→DENY, else→DEFER) is strictly separate from ⊑ (bottom ⊑ provisional ⊑ sealed) and anti-commutative cons order.
            </p>
          </div>
          <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-800 dark:text-amber-200">
            SIMULATED_HOST_MODEL
          </span>
        </div>

        {/* One-Click Break-the-Invariant Triggers */}
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-mono text-[10px] font-semibold uppercase tracking-wide text-slate-400">
            Break Invariant
          </span>
          {(
            [
              { label: 'Q16 Overflow (1.0)', action: () => setScalesInput('0.5, 1.0') },
              {
                label: 'Gate A = 2 (DEFER)',
                action: () => {
                  const next = [...replayFrames, BOUNDARY_PROBE_FIXTURES.invalidGateByte];
                  setReplayFrames(next);
                  setReplayCursor(next.length);
                },
              },
              {
                label: 'Duplicate Replay',
                action: () => {
                  const next = [...replayFrames, BOUNDARY_PROBE_FIXTURES.staleReplay];
                  setReplayFrames(next);
                  setReplayCursor(next.length);
                },
              },
              {
                label: 'Missing Witness',
                action: () => {
                  const next = [...replayFrames, BOUNDARY_PROBE_FIXTURES.missingWitness];
                  setReplayFrames(next);
                  setReplayCursor(next.length);
                },
              },
              {
                label: 'Bad Magic (DENY)',
                action: () => {
                  const next = [...replayFrames, BOUNDARY_PROBE_FIXTURES.malformedMagic];
                  setReplayFrames(next);
                  setReplayCursor(next.length);
                },
              },
              {
                label: consFlipped ? 'Restore Cons Order' : 'Flip Cons Order',
                action: () => setConsFlipped((v) => !v),
              },
            ] as const
          ).map((btn) => (
            <button
              key={btn.label}
              type="button"
              onClick={btn.action}
              className="rounded border border-rose-300/70 bg-rose-50 px-2 py-1 font-mono text-[10px] font-semibold text-rose-800 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/35 dark:text-rose-200"
            >
              {btn.label}
            </button>
          ))}
        </div>

        {/* Cons + Scott Preorder Readout */}
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <div
            className={`rounded border px-3 py-2 font-mono text-[10.5px] ${
              consCheck.ok
                ? 'border-emerald-300/70 bg-emerald-50/70 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200'
                : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/35 dark:text-rose-200'
            }`}
          >
            <div className="font-bold">Cons Check: {consCheck.ok ? 'OK' : consCheck.invariantTripped}</div>
            <div>{consCheck.reason}</div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50/70 px-3 py-2 font-mono text-[10.5px] text-slate-700 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-300">
            <div className="font-bold">Scott Preorder (⊑)</div>
            <div>
              bottom ⊑ provisional ({String(informationLeq('bottom', 'provisional'))}) · provisional ⊑ sealed ({String(informationLeq('provisional', 'sealed'))}) · sealed ⊑ bottom ({String(informationLeq('sealed', 'bottom'))})
            </div>
          </div>
        </div>

        {/* Deterministic Forward / Backward Replay Stepper */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setReplayCursor(stepReplayCursor(replaySession, -1).cursor)}
              className="rounded border border-slate-300 bg-white px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
            >
              ◀ Back
            </button>
            <button
              type="button"
              onClick={() => setReplayCursor(stepReplayCursor(replaySession, 1).cursor)}
              className="rounded border border-slate-300 bg-white px-2 py-0.5 font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
            >
              Forward ▶
            </button>
            <span className="text-slate-600 dark:text-slate-400">
              cursor {replaySession.cursor}/{replaySession.history.length}
            </span>
          </div>
          <div className="flex flex-wrap gap-1">
            {CQNL_EXPLICIT_NON_CLAIMS.map((nc) => (
              <span
                key={nc.id}
                title={nc.detail}
                className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[9.5px] text-slate-600 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-400"
              >
                {nc.status === 'HOST_SIMULATED' ? 'SIM' : 'NOT CLAIMED'}: {nc.label}
              </span>
            ))}
          </div>
        </div>

        <pre
          aria-label="Deterministic boundary replay trace export"
          className="mt-2 max-h-40 overflow-auto rounded border border-slate-200 bg-slate-50 p-2 font-mono text-[10px] leading-snug text-slate-800 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-200"
        >
          {traceJson}
        </pre>
      </section>
    </div>
  );
}
