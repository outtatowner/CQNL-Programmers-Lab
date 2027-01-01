import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Globe2,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  addEpocSpecialist,
  auditBusFrame64,
  BUS_BIND_BYTES,
  BUS_FRAME_BYTES,
  BUS_SELF_STATE_BYTES,
  BUS_WORKSPACE_BYTES,
  decodeBusFrame64,
  emitEpocPlanetHeader,
  encodeBusFrame64,
  evaluateEpocQuorum,
  formatBytesHex,
  getEpocHardwareProfile,
  getMaxEpocCore,
  getMaxEpocSpecialists,
  healEpocPlanet,
  injectSpecialistFault,
  normalizePlanetBusState,
  removeEpocSpecialist,
  runEpocPlanetTick,
  runEpocSpecialistStep,
  SELF_OFF_STATUS,
  SELF_OFF_VOTE,
  updateEpocSpecialist,
  upgradeEpocPlanetForBoard,
  type EpocCoreId,
  type EpocPlanet,
  type EpocPlanetScope,
  type EpocQuorumPolicy,
} from '../engine/epoc_planet';
import {
  getEffectiveVddSpiMv,
  getEsp32Chip,
  isFullQtUnlocked,
  type Esp32BoardConfig,
} from '../engine/esp32s3';

export interface EpocPlanetPanelProps {
  config: Esp32BoardConfig;
  planet: EpocPlanet;
  projectScope?: EpocPlanetScope;
  onChangeProjectScope?: (next: EpocPlanetScope) => void;
  onChangePlanet: (next: EpocPlanet) => void;
  onOpenHeaderInPackage?: () => void;
  onOpen5dPlanet?: () => void;
}

export function EpocPlanetPanel({
  config,
  planet,
  projectScope = 'planet',
  onChangeProjectScope,
  onChangePlanet,
  onOpenHeaderInPackage,
  onOpen5dPlanet,
}: EpocPlanetPanelProps) {
  const chip = useMemo(() => getEsp32Chip(config.chip), [config.chip]);
  const hw = useMemo(() => getEpocHardwareProfile(config), [config]);
  const vddSpiMv = useMemo(() => getEffectiveVddSpiMv(config), [config]);
  const fullQtUnlocked = useMemo(() => isFullQtUnlocked(config), [config]);
  const maxSlots = useMemo(() => getMaxEpocSpecialists(config), [config]);
  const maxCore = useMemo(() => getMaxEpocCore(config), [config]);
  const quorum = useMemo(() => evaluateEpocQuorum(planet), [planet]);
  const [selectedId, setSelectedId] = useState<string>(
    () => planet.specialists[0]?.id ?? ''
  );
  const [copiedCpp, setCopiedCpp] = useState(false);
  const [upgradeNotice, setUpgradeNotice] = useState<string | null>(null);

  useEffect(() => {
    setUpgradeNotice(null);
  }, [hw.tierId]);

  const selected =
    planet.specialists.find((s) => s.id === selectedId) ?? planet.specialists[0];

  const selectedFrame = useMemo(
    () => (selected ? encodeBusFrame64(selected) : null),
    [selected]
  );
  const selectedDecoded = useMemo(
    () => (selectedFrame ? decodeBusFrame64(selectedFrame.raw) : null),
    [selectedFrame]
  );
  const selectedAudit = useMemo(
    () => (selected ? auditBusFrame64(selected) : null),
    [selected]
  );

  const planetCapabilities = useMemo(() => {
    const caps = new Set<string>();
    for (const s of planet.specialists) {
      if (!s.enabled) continue;
      for (const c of s.capabilities) {
        if (c.trim()) caps.add(c.trim());
      }
    }
    return Array.from(caps).sort();
  }, [planet.specialists]);


  const handleAddSpecialist = () => {
    const next = addEpocSpecialist(planet, config);
    onChangePlanet(next);
    setSelectedId(next.specialists[next.specialists.length - 1]?.id ?? selectedId);
  };

  const handleUpgradeForBoard = () => {
    const res = upgradeEpocPlanetForBoard(planet, config);
    onChangePlanet(res.planet);
    if (res.addedSlots > 0) {
      setSelectedId(res.planet.specialists[res.planet.specialists.length - 1]?.id ?? selectedId);
    }
    setUpgradeNotice(res.summary);
  };

  const psramBudgetKb = hw.psramArenaBudgetKb;
  const psramBudgetMb = (psramBudgetKb / 1024).toFixed(0);
  const bindLabel = hw.useBind8 ? 'bind8' : 'bind4';
  const psramOverBudget = psramBudgetKb > 0 && quorum.totalPsramArenaKb > psramBudgetKb;
  const psramPct =
    psramBudgetKb > 0
      ? Math.min(100, Math.round((quorum.totalPsramArenaKb / psramBudgetKb) * 100))
      : 0;

  const handleCopyHeader = async () => {
    try {
      await navigator.clipboard.writeText(emitEpocPlanetHeader(planet, config));
      setCopiedCpp(true);
      window.setTimeout(() => setCopiedCpp(false), 1200);
    } catch {
      // Clipboard may be restricted in iframe
    }
  };

  const statusTone =
    quorum.status === 'QUORUM_MET'
      ? 'border-emerald-500/50 bg-emerald-50 text-emerald-900 dark:border-emerald-400/50 dark:bg-emerald-500/15 dark:text-emerald-200'
      : quorum.status === 'DEGRADED'
        ? 'border-amber-500/50 bg-amber-50 text-amber-900 dark:border-amber-400/50 dark:bg-amber-500/15 dark:text-amber-200'
        : quorum.status === 'SPLIT_BRAIN'
          ? 'border-rose-500/50 bg-rose-50 text-rose-900 dark:border-rose-400/50 dark:bg-rose-500/15 dark:text-rose-200'
          : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300';

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {/* Top Control Bar */}
      <section className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Globe2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <h1 className="font-mono text-xs font-semibold text-slate-900 sm:text-[13px] dark:text-slate-100">
            EPOC · EBBE Planet On a Chip
          </h1>
          <input
            type="text"
            aria-label="EPOC planet name"
            value={planet.name}
            onChange={(e) =>
              onChangePlanet(normalizePlanetBusState({ ...planet, name: e.target.value }))
            }
            className="w-40 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
          />
          <span className="font-mono text-[10.5px] text-slate-500 tabular-nums dark:text-slate-400">
            Bus {BUS_WORKSPACE_BYTES}:{BUS_SELF_STATE_BYTES}:{BUS_BIND_BYTES} ({BUS_FRAME_BYTES}B) ·{' '}
            <strong className="text-slate-800 dark:text-slate-200">{hw.boardBadge}</strong> · {bindLabel}
            {vddSpiMv === 1800 && (
              <span className="ml-1 font-semibold text-amber-700 dark:text-amber-300">
                · 1.8V VDD_SPI
              </span>
            )}
            {fullQtUnlocked && (
              <span className="ml-1 font-semibold text-emerald-700 dark:text-emerald-300">
                · Full Qt&lt;T&gt;
              </span>
            )}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {hw.tierId !== 'classic_sram' && (
            <button
              type="button"
              aria-label="Upgrade EPOC planet for target board"
              onClick={handleUpgradeForBoard}
              title={`Non-destructively upgrade active planet for ${hw.label} (${hw.maxSpecialists} slots, ${psramBudgetMb} MB PSRAM arenas)`}
              className="inline-flex items-center gap-1 rounded border border-indigo-500/50 bg-indigo-50 px-2 py-1 font-mono text-[11px] font-semibold text-indigo-900 hover:bg-indigo-100 dark:border-indigo-400/50 dark:bg-indigo-500/15 dark:text-indigo-200"
            >
              <Cpu className="h-3 w-3" />
              <span>Upgrade EPOC ({hw.maxSpecialists}s)</span>
            </button>
          )}

          <select
            aria-label="Quorum policy"
            value={planet.quorumPolicy}
            onChange={(e) =>
              onChangePlanet(
                normalizePlanetBusState({
                  ...planet,
                  quorumPolicy: e.target.value as EpocQuorumPolicy,
                })
              )
            }
            className="rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-800 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
          >
            <option value="majority">Majority</option>
            <option value="supermajority">Supermajority (2/3)</option>
            <option value="unanimous">Unanimous</option>
          </select>

          <button
            type="button"
            onClick={() => onChangePlanet(runEpocPlanetTick(planet, config))}
            className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 font-mono text-[11px] font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
          >
            <Zap className="h-3.5 w-3.5" />
            <span>Tick All ({planet.epoch})</span>
          </button>

          <button
            type="button"
            onClick={() => onChangePlanet(healEpocPlanet(planet, config))}
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Heal</span>
          </button>

          <button
            type="button"
            onClick={handleCopyHeader}
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
          >
            {copiedCpp ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
            <span>{copiedCpp ? 'Copied .h' : 'epoc_planet.h'}</span>
          </button>
          {onChangeProjectScope && (
            <select
              aria-label="Project generation scope"
              value={projectScope}
              onChange={(e) => onChangeProjectScope(e.target.value as EpocPlanetScope)}
              className="rounded border border-emerald-500/40 bg-emerald-50 px-2 py-1 font-mono text-[11px] font-semibold text-emerald-900 focus:outline-none dark:border-emerald-400/40 dark:bg-emerald-500/15 dark:text-emerald-200"
            >
              <option value="single">Scope: Single ()</option>
              <option value="planet">Scope: EPOC Planet</option>
            </select>
          )}
          {onOpen5dPlanet && (
            <button
              type="button"
              onClick={onOpen5dPlanet}
              className="rounded border border-violet-500/40 bg-violet-50 px-2 py-1 font-mono text-[11px] font-semibold text-violet-900 hover:bg-violet-100 dark:border-violet-400/40 dark:bg-violet-500/15 dark:text-violet-200"
            >
              5D View
            </button>
          )}
          {onOpenHeaderInPackage && (
            <button
              type="button"
              onClick={onOpenHeaderInPackage}
              className="rounded border border-sky-500/40 bg-sky-50 px-2 py-1 font-mono text-[11px] font-semibold text-sky-900 hover:bg-sky-100 dark:border-sky-400/40 dark:bg-sky-500/15 dark:text-sky-200"
            >
              ZIP
            </button>
          )}
        </div>
      </section>

      {upgradeNotice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-indigo-300/70 bg-indigo-50/80 px-3 py-1.5 font-mono text-[10.5px] text-indigo-950 dark:border-indigo-500/40 dark:bg-indigo-500/15 dark:text-indigo-200"
        >
          <span>{upgradeNotice}</span>
          <button
            type="button"
            onClick={() => setUpgradeNotice(null)}
            className="text-[10px] underline opacity-80 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Planet Quorum & Seal Summary Strip */}
      <section className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 font-mono text-[11px] ${statusTone}`}>
        <div className="flex flex-wrap items-center gap-2">
          {quorum.status === 'QUORUM_MET' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : quorum.status === 'DEGRADED' || quorum.status === 'SPLIT_BRAIN' ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : (
            <ShieldCheck className="h-4 w-4 shrink-0" />
          )}
          <span className="font-bold">{quorum.status}</span>
          <span>· {quorum.summary}</span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[10.5px] tabular-nums">
          <span>
            {bindLabel}:{' '}
            <strong>{hw.useBind8 ? quorum.bindMask8Bin : quorum.bindMaskBin}</strong>
          </span>
          <span>votes: <strong>{quorum.votesFor}/{quorum.enabledCount}</strong> (need {quorum.requiredVotes})</span>
          <span>seal: <strong>{quorum.planetSealHex}</strong></span>
        </div>
      </section>

      {/* Visual 44:16:4 Bus Architecture Bar */}
      <section className="rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
            <Cpu className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            <span>44:16:4 Bus Frame — {selected?.name ?? 'none'} (slot {selected?.threadSlot ?? 0})</span>
          </div>
          {selectedAudit && (
            <span className="font-mono text-[10.5px] text-emerald-700 tabular-nums dark:text-emerald-400">
              {selectedAudit.frameLength}B exact · round-trip {selectedAudit.roundTripOk ? 'OK' : 'ERR'} · sealTag {selectedAudit.sealTag16}
            </span>
          )}
        </div>

        {/* Exact proportional 44 : 16 : 4 bus bar */}
        <div
          className="grid w-full overflow-hidden rounded border border-slate-300 font-mono text-[10px] dark:border-slate-700"
          style={{ gridTemplateColumns: '44fr 16fr 4fr' }}
        >
          <div className="border-r border-slate-300 bg-sky-50 px-2 py-2 text-sky-950 dark:border-slate-700 dark:bg-sky-950/60 dark:text-sky-100">
            <div className="font-bold">44B Independent Workspace</div>
            <div className="text-[9.5px] opacity-80">0x00–0x2B · private thread RAM (zero share)</div>
          </div>
          <div className="border-r border-slate-300 bg-emerald-50 px-2 py-2 text-emerald-950 dark:border-slate-700 dark:bg-emerald-950/60 dark:text-emerald-100">
            <div className="truncate font-bold">16B Self-State</div>
            <div className="truncate text-[9.5px] opacity-80">0x2C–0x3B · quorum</div>
          </div>
          <div className="bg-amber-50 px-1 py-2 text-center text-amber-950 dark:bg-amber-950/60 dark:text-amber-100">
            <div className="font-bold">4B</div>
            <div className="text-[9px] opacity-80">bind</div>
          </div>
        </div>

        {/* Isolated PSRAM Arena Budget Bar (N16R8 / N32R16V / ESP32-P4) */}
        {hw.supportsPsramArenas && (
          <div
            className={`mt-2 rounded border px-2.5 py-1.5 font-mono text-[10px] ${
              psramOverBudget
                ? 'border-amber-400/80 bg-amber-50/70 dark:border-amber-500/40 dark:bg-amber-950/25'
                : 'border-violet-200/80 bg-violet-50/50 dark:border-violet-500/30 dark:bg-violet-950/25'
            }`}
          >
            <div
              className={`flex flex-wrap items-center justify-between gap-2 ${
                psramOverBudget
                  ? 'text-amber-950 dark:text-amber-200'
                  : 'text-violet-950 dark:text-violet-200'
              }`}
            >
              <span>
                <strong>PSRAM Isolated Arenas</strong> · {hw.label} ({hw.memoryType} · {(vddSpiMv / 1000).toFixed(1)}V)
                {psramOverBudget && ' · Over budget (click Upgrade EPOC to fit)'}
              </span>
              <span className="tabular-nums">
                <strong>{(quorum.totalPsramArenaKb / 1024).toFixed(1)} MB</strong> / {psramBudgetMb} MB ({psramPct}%)
              </span>
            </div>
            <div
              className={`mt-1 h-1.5 w-full overflow-hidden rounded-full ${
                psramOverBudget
                  ? 'bg-amber-200/80 dark:bg-amber-950'
                  : 'bg-violet-200/80 dark:bg-violet-950'
              }`}
            >
              <div
                className={`h-full rounded-full transition-all ${
                  psramOverBudget
                    ? 'bg-amber-500 dark:bg-amber-400'
                    : 'bg-violet-600 dark:bg-violet-400'
                }`}
                style={{ width: `${psramPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Planet Capabilities aggregated across all enabled specialists */}
        <div className="mt-2 flex flex-wrap items-center gap-1 font-mono text-[10px]">
          <span className="font-semibold text-slate-500 dark:text-slate-400">
            Planet capabilities ({planetCapabilities.length}):
          </span>
          {planetCapabilities.length > 0 ? (
            planetCapabilities.map((cap) => (
              <span
                key={cap}
                className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-slate-700 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300"
              >
                {cap}
              </span>
            ))
          ) : (
            <span className="text-slate-400">none</span>
          )}
        </div>
      </section>

      {/* Main Split: Concurrent ebbe_specialist Cards + Selected Entry-Point & Bus Inspector */}
      <div className="grid min-w-0 gap-1.5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        {/* Left: Concurrent ebbe_specialist Entry Points (max 4 bound by :4 lane) */}
        <section className="flex min-w-0 flex-col gap-1.5 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
              Concurrent `ebbe_specialist` Entry Points ({planet.specialists.length}/{maxSlots})
              {quorum.totalPsramArenaKb > 0 && (
                <span className="ml-2 text-[10px] font-normal text-violet-600 dark:text-violet-400">
                  PSRAM Arenas: {(quorum.totalPsramArenaKb / 1024).toFixed(1)} MB · {quorum.bindMask8Bin}
                </span>
              )}
            </h2>
            <button
              type="button"
              disabled={planet.specialists.length >= maxSlots}
              onClick={handleAddSpecialist}
              className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-50 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-40 dark:bg-emerald-500/15 dark:text-emerald-200"
            >
              <Plus className="h-3 w-3" />
              <span>Add Specialist</span>
            </button>
          </div>

          <div className="grid gap-1.5 sm:grid-cols-2">
            {planet.specialists.map((sp) => {
              const active = sp.id === selected?.id;
              const voteByte = sp.selfState16[SELF_OFF_VOTE] ?? 0;
              const statusByte = sp.selfState16[SELF_OFF_STATUS] ?? 0;
              const badgeTone =
                sp.status === 'CONVERGED' || sp.status === 'READY'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : sp.status === 'FAULT'
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-slate-500 dark:text-slate-400';

              return (
                <div
                  key={sp.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedId(sp.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setSelectedId(sp.id);
                  }}
                  className={`flex cursor-pointer flex-col gap-1.5 rounded-md border p-2.5 text-left transition-colors ${
                    active
                      ? 'border-sky-500 bg-sky-50/40 dark:border-sky-400 dark:bg-sky-500/10'
                      : 'border-slate-200 bg-slate-50/50 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0B0F17]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate font-mono text-[11.5px] font-bold text-slate-900 dark:text-slate-100">
                        {sp.name}
                      </div>
                      <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                        {sp.role}
                      </div>
                    </div>
                    <span className={`shrink-0 font-mono text-[10px] font-bold ${badgeTone}`}>
                      {sp.enabled ? sp.status : 'OFF'}
                    </span>
                  </div>

                  {/* Dedicated core/thread/seal line */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] text-slate-600 tabular-nums dark:text-slate-300">
                    <span>{sp.core === 2 ? 'LP0' : chip.id === 'esp32_p4' ? `HP${sp.core}` : `core:${sp.core}`}</span>
                    <span>slot:{sp.threadSlot}</span>
                    <span>vote:{voteByte}</span>
                    {sp.psramArenaKb ? <span className="text-violet-600 dark:text-violet-400">{sp.psramArenaKb}K</span> : null}
                    <span className="text-slate-400">s={statusByte}</span>
                  </div>
                  <div className="truncate font-mono text-[9.5px] text-slate-400 tabular-nums">
                    seal {sp.sealHex}
                  </div>
                  <div className="flex items-center justify-between gap-1 font-mono text-[10px]">
                    <span className="truncate text-slate-700 dark:text-slate-200">
                      out: <strong>{sp.lastOutput || '—'}</strong> ({sp.lastAsmOps} ops)
                    </span>
                  </div>

                  <div className="mt-auto flex flex-wrap items-center gap-1 pt-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onChangePlanet(runEpocSpecialistStep(planet, sp.id, config));
                      }}
                      className="inline-flex items-center gap-0.5 rounded border border-emerald-500/40 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-900 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-200"
                    >
                      <Play className="h-2.5 w-2.5" />
                      <span>Run</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onChangePlanet(injectSpecialistFault(planet, sp.id));
                      }}
                      className="rounded border border-rose-500/40 bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-800 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-200"
                    >
                      Fault
                    </button>
                    {planet.specialists.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove ${sp.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          const next = removeEpocSpecialist(planet, sp.id);
                          onChangePlanet(next);
                          if (selectedId === sp.id) setSelectedId(next.specialists[0]?.id ?? '');
                        }}
                        className="ml-auto rounded border border-slate-200 bg-white p-0.5 text-slate-500 hover:border-rose-400 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Selected Specialist Entry Editor + Live 44:16:4 Hex Dump */}
        {selected && selectedFrame && (
          <section className="flex min-w-0 flex-col gap-2 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="grid gap-1.5 sm:grid-cols-2">
              <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                <span>Specialist Name</span>
                <input
                  type="text"
                  value={selected.name}
                  onChange={(e) =>
                    onChangePlanet(updateEpocSpecialist(planet, selected.id, { name: e.target.value }, config))
                  }
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </label>
              <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                <span>Entry Symbol (C++17)</span>
                <input
                  type="text"
                  value={selected.entrySymbol}
                  onChange={(e) =>
                    onChangePlanet(
                      updateEpocSpecialist(planet, selected.id, { entrySymbol: e.target.value }, config)
                    )
                  }
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </label>
            </div>

            <div
              className={`grid gap-1.5 ${
                hw.supportsPsramArenas
                  ? 'sm:grid-cols-[120px_105px_minmax(0,1fr)_auto]'
                  : 'sm:grid-cols-[120px_minmax(0,1fr)_auto]'
              }`}
            >
              <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                <span>Core Pin</span>
                <select
                  value={selected.core}
                  onChange={(e) =>
                    onChangePlanet(
                      updateEpocSpecialist(
                        planet,
                        selected.id,
                        { core: Number(e.target.value) as EpocCoreId },
                        config
                      )
                    )
                  }
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                >
                  <option value={0}>{maxCore === 2 ? 'Core 0 (HP0)' : 'Core 0'}</option>
                  {maxCore >= 1 && <option value={1}>{maxCore === 2 ? 'Core 1 (HP1)' : 'Core 1'}</option>}
                  {maxCore >= 2 && <option value={2}>Core 2 (LP0)</option>}
                </select>
              </label>
              {hw.supportsPsramArenas && (
                <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  <span>PSRAM (KB)</span>
                  <input
                    type="number"
                    min={0}
                    max={psramBudgetKb}
                    step={256}
                    value={selected.psramArenaKb ?? 0}
                    onChange={(e) => {
                      const raw = Number.parseInt(e.target.value, 10);
                      const clamped = Number.isFinite(raw)
                        ? Math.max(0, Math.min(psramBudgetKb, raw))
                        : 0;
                      onChangePlanet(
                        updateEpocSpecialist(
                          planet,
                          selected.id,
                          { psramArenaKb: clamped },
                          config
                        )
                      );
                    }}
                    className="rounded border border-violet-200 bg-violet-50/40 px-2 py-1 text-[11px] text-slate-900 tabular-nums focus:border-violet-500 focus:outline-none dark:border-violet-500/40 dark:bg-[#0B0F17] dark:text-violet-200"
                  />
                </label>
              )}
              <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                <span>Capabilities (comma-separated)</span>
                <input
                  type="text"
                  value={selected.capabilities.join(', ')}
                  onChange={(e) =>
                    onChangePlanet(
                      updateEpocSpecialist(
                        planet,
                        selected.id,
                        {
                          capabilities: e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        },
                        config
                      )
                    )
                  }
                  className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                />
              </label>
              <label className="flex items-end gap-1.5 pb-1 font-mono text-[10.5px] text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={selected.enabled}
                  onChange={(e) =>
                    onChangePlanet(
                      updateEpocSpecialist(planet, selected.id, { enabled: e.target.checked }, config)
                    )
                  }
                />
                <span>Bind</span>
              </label>
            </div>

            <label className="flex flex-col gap-0.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
              <span>Entry Point Lisp Source (`{selected.entrySymbol}`)</span>
              <textarea
                value={selected.lispCode}
                onChange={(e) =>
                  onChangePlanet(updateEpocSpecialist(planet, selected.id, { lispCode: e.target.value }, config))
                }
                spellCheck={false}
                rows={4}
                className="w-full resize-y rounded border border-slate-200 bg-slate-50 p-2 font-mono text-[11px] text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
              />
            </label>

            {selected.lastError && (
              <div className="rounded border border-rose-300 bg-rose-50 px-2 py-1 font-mono text-[10.5px] text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
                {selected.lastError}
              </div>
            )}

            {/* Live Hex Dumps of the Exact 44:16:4 Bus Lanes */}
            <div className="grid gap-1.5 sm:grid-cols-2">
              <div className="rounded border border-sky-200/80 bg-sky-50/40 p-2 dark:border-sky-900/60 dark:bg-[#0B1220]">
                <div className="mb-1 flex items-center justify-between font-mono text-[9.5px] font-bold uppercase text-sky-700 dark:text-sky-400">
                  <span>:44 Workspace (Isolated)</span>
                  <span>44B</span>
                </div>
                <pre className="overflow-x-auto font-mono text-[9.5px] leading-tight text-slate-800 tabular-nums dark:text-sky-100">
                  {formatBytesHex(selectedFrame.workspace44, 11)}
                </pre>
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="rounded border border-emerald-200/80 bg-emerald-50/40 p-2 dark:border-emerald-900/60 dark:bg-[#081A14]">
                  <div className="mb-1 flex items-center justify-between font-mono text-[9.5px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                    <span>:16 Self-State (Quorum)</span>
                    <span>16B</span>
                  </div>
                  <pre className="overflow-x-auto font-mono text-[9.5px] leading-tight text-slate-800 tabular-nums dark:text-emerald-100">
                    {formatBytesHex(selectedFrame.selfState16, 8)}
                  </pre>
                  <div className="mt-1 font-mono text-[9.5px] text-emerald-700/90 dark:text-emerald-300/90">
                    status={selectedFrame.selfState16[SELF_OFF_STATUS]} · vote={selectedFrame.selfState16[SELF_OFF_VOTE]} · out={selectedDecoded?.outputI32 ?? 0}
                  </div>
                </div>
                <div className="rounded border border-amber-200/80 bg-amber-50/40 p-2 dark:border-amber-900/60 dark:bg-[#1A1408]">
                  <div className="mb-1 flex items-center justify-between font-mono text-[9.5px] font-bold uppercase text-amber-700 dark:text-amber-400">
                    <span>:4 Thread Bind Lane</span>
                    <span>4B</span>
                  </div>
                  <pre className="font-mono text-[10px] font-semibold text-slate-900 tabular-nums dark:text-amber-200">
                    {formatBytesHex(selectedFrame.bind4, 4)}
                  </pre>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
