/**
 * Planet Constitution Panel & Modal (`2 · AI Whole App`).
 *
 * Configures the LLM + EPOC quorum as a formal Planet Constitution:
 *   - Project  → `ebbe_planet`
 *   - Teams    → `ebbe_specialists` (isolated 44-byte workspaces, weights & veto)
 *   - Blocks   → Organs (`Qt<T>`, `Lisp`, `ASM`, `6NF`, `T*`, intermediate `()`)
 *   - Final () → Irreducible Organelle (`STAS`/`BOND`/`THAL`/`BAN3`/`HALT`)
 *   - Full 8-layer CQNL → EPOC stack attestation & live audit
 */

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Atom,
  Blocks,
  CheckCircle2,
  Cpu,
  Download,
  Globe2,
  Layers,
  Plus,
  RotateCcw,
  Save,
  Scale,
  ScrollText,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { EpocPlanet, EpocQuorumPolicy } from '../engine/epoc_planet';
import type { Esp32BoardConfig } from '../engine/esp32s3';
import type { QtLispHandler } from '../engine/lisp_handlers';
import type { Datastore6nfDiskState } from '../engine/datastore_6nf';
import {
  loadOllamaConfig,
  saveOllamaConfig,
  type QuorumPolicy,
  type StudioTeam,
} from '../engine/ollama_config';
import {
  applyConstitutionToEpocPlanet,
  auditPlanetConstitution,
  computeConstitutionSealHex,
  createDefaultPlanetConstitution,
  savePlanetConstitution,
  type ConstitutionArticle,
  type PlanetConstitution,
  type PlanetConstitutionAudit,
} from '../engine/planet_constitution';
import type { QtCanvasWidget } from '../engine/qt_wysiwyg';
import type { VoxelWorld } from '../engine/voxel_world';

export interface PlanetConstitutionCardProps {
  constitution: PlanetConstitution;
  audit: PlanetConstitutionAudit;
  onOpen: () => void;
}

/** Compact summary card placed inside the `2 · AI Whole App` section. */
export function PlanetConstitutionCard({
  constitution,
  audit,
  onOpen,
}: PlanetConstitutionCardProps) {
  const hwLabel =
    constitution.hardwareQuorumPolicy === 'unanimous'
      ? 'Unanimous'
      : constitution.hardwareQuorumPolicy === 'supermajority'
        ? '2/3 Super'
        : 'Majority';

  return (
    <div
      data-testid="planet-constitution-card"
      className="flex flex-col gap-1 rounded-md border border-amber-400/45 bg-amber-50/75 p-1.5 dark:border-amber-500/35 dark:bg-amber-500/10"
    >
      <div className="flex items-center justify-between gap-1">
        <span className="inline-flex min-w-0 items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300">
          <Globe2 className="h-3 w-3 shrink-0" />
          <span className="truncate">{constitution.planetName} Constitution</span>
        </span>
        <span
          className={`shrink-0 rounded px-1 py-0.2 font-mono text-[8px] font-bold ${
            audit.compliant
              ? 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
              : 'bg-amber-500/25 text-amber-900 dark:text-amber-200'
          }`}
        >
          {audit.verifiedLayers}/{audit.layers.length}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-1 font-mono text-[8px]">
        <div
          className="rounded bg-white/75 px-1 py-0.5 text-center dark:bg-[#0B0F17]/75"
          title="Studio teams & members serving as concurrent ebbe_specialists"
        >
          <div className="font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {audit.activeSpecialistCount}
          </div>
          <div className="text-[7.5px] text-slate-500 dark:text-slate-400">specialists</div>
        </div>
        <div
          className="rounded bg-white/75 px-1 py-0.5 text-center dark:bg-[#0B0F17]/75"
          title="5D blocks classified as functional organs"
        >
          <div className="font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {audit.organs.filter((o) => !o.isFinalOrganelle).length}
          </div>
          <div className="text-[7.5px] text-slate-500 dark:text-slate-400">organs</div>
        </div>
        <div
          className="rounded bg-white/75 px-1 py-0.5 text-center dark:bg-[#0B0F17]/75"
          title={
            audit.finalOrganelle
              ? `Final () organelle at (${audit.finalOrganelle.t}:${audit.finalOrganelle.x}:${audit.finalOrganelle.y}:${audit.finalOrganelle.z})`
              : 'No final () organelle block placed yet'
          }
        >
          <div
            className={`font-bold tabular-nums ${
              audit.finalOrganelle
                ? 'text-emerald-700 dark:text-emerald-300'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {audit.finalOrganelle ? '()' : '—'}
          </div>
          <div className="text-[7.5px] text-slate-500 dark:text-slate-400">organelle</div>
        </div>
      </div>

      <div className="h-1 w-full overflow-hidden rounded-full bg-amber-200/70 dark:bg-amber-950/70">
        <div
          className="h-full bg-gradient-to-r from-amber-500 via-sky-500 to-emerald-500 transition-all"
          style={{ width: `${audit.coveragePct}%` }}
        />
      </div>

      <div className="flex items-center justify-between gap-1">
        <span className="truncate font-mono text-[8px] font-semibold text-amber-900/80 dark:text-amber-200/80">
          {hwLabel} · {constitution.quorumMode === 'strict_confirm' ? 'Strict' : 'Auto'} ·{' '}
          {constitution.sealHex.slice(0, 6)}
        </span>
        <button
          type="button"
          onClick={onOpen}
          aria-label="Open Planet Constitution configurator"
          className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-500/50 bg-amber-600 px-1.5 py-0.5 font-mono text-[8.5px] font-bold text-white hover:bg-amber-500"
        >
          <Scale className="h-2.5 w-2.5" />
          <span>Constitution</span>
        </button>
      </div>
    </div>
  );
}

export interface PlanetConstitutionModalProps {
  open: boolean;
  constitution: PlanetConstitution;
  world: VoxelWorld;
  config: Esp32BoardConfig;
  epocPlanet?: EpocPlanet;
  teams: StudioTeam[];
  widgets: QtCanvasWidget[];
  handlers: QtLispHandler[];
  disk6nf?: Datastore6nfDiskState;
  lispCode?: string;
  asmCode?: string;
  onChangeConstitution: (next: PlanetConstitution) => void;
  onSyncEpocPlanet?: (nextPlanet: EpocPlanet) => void;
  onClose: () => void;
}

type ModalTab = 'charter' | 'stack' | 'organs' | 'specialists';

export function PlanetConstitutionModal({
  open,
  constitution,
  world,
  config,
  epocPlanet,
  teams,
  widgets,
  handlers,
  disk6nf,
  lispCode,
  asmCode,
  onChangeConstitution,
  onSyncEpocPlanet,
  onClose,
}: PlanetConstitutionModalProps) {
  const [tab, setTab] = useState<ModalTab>('charter');
  const [draft, setDraft] = useState<PlanetConstitution>(constitution);
  const [notice, setNotice] = useState<string | null>(null);
  const [newArtTitle, setNewArtTitle] = useState('');
  const [newArtText, setNewArtText] = useState('');

  const sealedDraft = useMemo(() => {
    const { sealHex: _ignored, ...rest } = draft;
    return { ...rest, sealHex: computeConstitutionSealHex(rest) };
  }, [draft]);

  const audit = useMemo(
    () =>
      auditPlanetConstitution(sealedDraft, {
        world,
        config,
        epocPlanet,
        teams,
        widgets,
        handlers,
        disk6nf,
        lispCode,
        asmCode,
      }),
    [sealedDraft, world, config, epocPlanet, teams, widgets, handlers, disk6nf, lispCode, asmCode]
  );

  if (!open) return null;

  const commitSave = (nextRaw: PlanetConstitution, msg?: string) => {
    const saved = savePlanetConstitution(nextRaw);
    setDraft(saved);
    onChangeConstitution(saved);
    // Keep global OllamaStudioConfig quorumPolicy in lockstep
    const cfg = loadOllamaConfig();
    if (cfg.quorumPolicy !== saved.quorumMode) {
      saveOllamaConfig({ ...cfg, quorumPolicy: saved.quorumMode });
    }
    if (msg) setNotice(msg);
  };

  const handleSyncPlanet = () => {
    commitSave(sealedDraft, `Saved ${sealedDraft.planetName} constitution (${sealedDraft.sealHex.slice(0, 8)}).`);
    if (epocPlanet && onSyncEpocPlanet) {
      const updated = applyConstitutionToEpocPlanet(epocPlanet, sealedDraft);
      onSyncEpocPlanet(updated);
      setNotice(
        `Synced ebbe_planet "${updated.name}" (${updated.quorumPolicy}) · seal ${sealedDraft.sealHex.slice(0, 8)}.`
      );
    }
  };

  const handleExportJson = () => {
    const payload = {
      constitution: sealedDraft,
      audit: {
        coveragePct: audit.coveragePct,
        verifiedLayers: audit.verifiedLayers,
        totalLayers: audit.layers.length,
        epochsCovered: audit.epochsCovered,
        organCount: audit.organs.filter((o) => !o.isFinalOrganelle).length,
        finalOrganelle: audit.finalOrganelle,
        activeSpecialists: audit.activeSpecialistCount,
        requiredAiVotes: audit.requiredAiVotes,
        requiredHardwareVotes: audit.requiredHardwareVotes,
        violations: audit.violations,
        layers: audit.layers,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${sealedDraft.planetName.replace(/[^a-zA-Z0-9_-]+/g, '_')}_constitution.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(`Exported ${a.download}`);
  };

  const handleAddArticle = () => {
    if (!newArtTitle.trim() || !newArtText.trim()) return;
    const numerals = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
    const idx = draft.articles.length;
    const nextArt: ConstitutionArticle = {
      id: `art_${Date.now().toString(36)}`,
      numeral: numerals[idx] ?? String(idx + 1),
      title: newArtTitle.trim().slice(0, 96),
      text: newArtText.trim().slice(0, 600),
      mandatory: true,
    };
    setDraft((prev) => ({ ...prev, articles: [...prev.articles, nextArt] }));
    setNewArtTitle('');
    setNewArtText('');
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Planet Constitution configurator"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-amber-500/40 bg-white shadow-2xl dark:bg-[#0B0F17]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-gradient-to-r from-amber-50 via-white to-sky-50 px-4 py-3 dark:border-slate-800 dark:from-amber-950/35 dark:via-[#0D121C] dark:to-sky-950/25">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-500/20 text-amber-700 dark:text-amber-300">
              <Globe2 className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                  Planet Constitution · {sealedDraft.planetName}
                </h2>
                <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-amber-800 dark:text-amber-300">
                  seal {sealedDraft.sealHex.slice(0, 10)}
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold ${
                    audit.compliant
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                  }`}
                >
                  {audit.compliant ? 'COMPLIANT' : `${audit.violations.length} ISSUE${audit.violations.length === 1 ? '' : 'S'}`}
                </span>
              </div>
              <p className="font-mono text-[10px] text-slate-600 dark:text-slate-400">
                project=<strong className="text-slate-800 dark:text-slate-200">ebbe_planet</strong> · teams=<strong className="text-slate-800 dark:text-slate-200">ebbe_specialists</strong> · blocks=<strong className="text-slate-800 dark:text-slate-200">organs</strong> · final ()=<strong className="text-emerald-700 dark:text-emerald-300">organelle</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[10.5px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              JSON
            </button>
            <button
              type="button"
              onClick={() => {
                const def = createDefaultPlanetConstitution(draft.planetName || 'ebbe_planet');
                setDraft(def);
                setNotice('Restored default Planet Constitution (click Save to persist).');
              }}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[10.5px] font-semibold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-300"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Defaults
            </button>
            {epocPlanet && onSyncEpocPlanet && (
              <button
                type="button"
                onClick={handleSyncPlanet}
                className="inline-flex items-center gap-1 rounded-md border border-sky-400/60 bg-sky-600 px-2.5 py-1 font-mono text-[10.5px] font-bold text-white hover:bg-sky-500"
              >
                <Cpu className="h-3.5 w-3.5" />
                Sync ebbe_planet
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                commitSave(
                  sealedDraft,
                  `Saved Planet Constitution (${sealedDraft.planetName} · seal ${sealedDraft.sealHex.slice(0, 8)}).`
                )
              }
              className="inline-flex items-center gap-1 rounded-md bg-amber-600 px-3 py-1 font-mono text-[10.5px] font-bold text-white hover:bg-amber-500"
            >
              <Save className="h-3.5 w-3.5" />
              Save
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Planet Constitution modal"
              className="rounded-md border border-slate-200 p-1 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Notice & Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 dark:border-slate-800 dark:bg-[#0D121C]">
          <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Constitution sections">
            {(
              [
                { id: 'charter', label: 'Charter & Quorum', icon: ScrollText },
                { id: 'stack', label: `CQNL→EPOC Stack (${audit.verifiedLayers}/${audit.layers.length})`, icon: Layers },
                { id: 'organs', label: `Organs & () Organelle (${audit.organs.length})`, icon: Blocks },
                { id: 'specialists', label: `ebbe_specialists (${audit.activeSpecialistCount})`, icon: Users },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-mono text-[10.5px] font-bold transition-colors ${
                    active
                      ? 'bg-amber-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="font-mono text-[10px] text-slate-600 tabular-nums dark:text-slate-400">
            AI quorum ≥ {audit.requiredAiVotes} wt · EPOC 44:16:4 ≥ {audit.requiredHardwareVotes} vote{audit.requiredHardwareVotes === 1 ? '' : 's'} · {audit.coveragePct}% stack
          </div>
        </div>

        {notice && (
          <div className="flex items-center gap-2 border-b border-emerald-300/60 bg-emerald-50 px-4 py-1.5 font-mono text-[10.5px] text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {audit.violations.length > 0 && (
            <div className="mb-3 rounded-lg border border-rose-300 bg-rose-50/80 p-2.5 dark:border-rose-500/35 dark:bg-rose-500/10">
              <div className="mb-1 flex items-center gap-1.5 font-mono text-[10.5px] font-bold text-rose-800 dark:text-rose-200">
                <AlertTriangle className="h-3.5 w-3.5" />
                Active Constitutional Warnings
              </div>
              <ul className="list-disc space-y-0.5 pl-5 font-mono text-[10px] text-rose-700 dark:text-rose-300">
                {audit.violations.map((v, i) => (
                  <li key={i}>{v}</li>
                ))}
              </ul>
            </div>
          )}

          {/* TAB 1: CHARTER & QUORUM */}
          {tab === 'charter' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0D121C]">
                  <div className="mb-2 font-mono text-[10.5px] font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200">
                    Planet Identity &amp; Dual Quorum Law
                  </div>
                  <div className="space-y-2.5">
                    <label className="block">
                      <span className="mb-0.5 block font-mono text-[9.5px] uppercase text-slate-500">
                        Planet Name (ebbe_planet)
                      </span>
                      <input
                        type="text"
                        aria-label="Planet name"
                        value={draft.planetName}
                        onChange={(e) => setDraft((p) => ({ ...p, planetName: e.target.value }))}
                        className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs font-bold text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                      />
                    </label>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="mb-0.5 block font-mono text-[9.5px] uppercase text-slate-500">
                          LLM Interposer Mode
                        </span>
                        <select
                          aria-label="Constitution LLM quorum mode"
                          value={draft.quorumMode}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, quorumMode: e.target.value as QuorumPolicy }))
                          }
                          className="w-full rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[10.5px] font-semibold text-slate-800 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                        >
                          <option value="auto_when_llm_present">Auto (pause on risk)</option>
                          <option value="strict_confirm">Strict Human Confirm</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="mb-0.5 block font-mono text-[9.5px] uppercase text-slate-500">
                          EPOC 44:16:4 Bus Rule
                        </span>
                        <select
                          aria-label="Constitution hardware quorum policy"
                          value={draft.hardwareQuorumPolicy}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              hardwareQuorumPolicy: e.target.value as EpocQuorumPolicy,
                            }))
                          }
                          className="w-full rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[10.5px] font-semibold text-slate-800 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                        >
                          <option value="majority">Majority (&gt;50%)</option>
                          <option value="supermajority">Supermajority (≥2/3)</option>
                          <option value="unanimous">Unanimous (100%)</option>
                        </select>
                      </label>
                    </div>

                    <label className="block">
                      <div className="mb-0.5 flex items-center justify-between font-mono text-[9.5px] uppercase text-slate-500">
                        <span>Min AI Confidence to Auto-Pass</span>
                        <span className="font-bold text-slate-800 tabular-nums dark:text-slate-200">
                          {draft.minConfidence}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={99}
                        value={draft.minConfidence}
                        onChange={(e) =>
                          setDraft((p) => ({ ...p, minConfidence: Number(e.target.value) }))
                        }
                        aria-label="Minimum quorum confidence"
                        className="w-full accent-amber-500"
                      />
                    </label>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0D121C]">
                  <div className="mb-2 flex items-center gap-1.5 font-mono text-[10.5px] font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Mandatory Constitutional Laws
                  </div>
                  <div className="space-y-1.5 font-mono text-[10.5px]">
                    {(
                      [
                        {
                          key: 'requiredHumanSignOff',
                          label: 'Require human co-signature on contested votes',
                        },
                        {
                          key: 'vetoEnabled',
                          label: 'Allow veto-holding ebbe_specialists to halt quorum',
                        },
                        {
                          key: 'enforceWorkspaceIsolation',
                          label: '44-byte private workspace isolation (:44 zero-share)',
                        },
                        {
                          key: 'enforceClosedCqnlT',
                          label: 'Closed CqnlPrimitiveT typemap across all organs',
                        },
                        {
                          key: 'enforceQ16Sanctuary',
                          label: 'Q16.16 BAN3 sanctuary clamp |x| ≤ 0x00007000',
                        },
                        {
                          key: 'enforceOrganelleSeal',
                          label: 'Final () organelle must commit STAS/BOND/THAL/HALT',
                        },
                      ] as const
                    ).map((item) => (
                      <label
                        key={item.key}
                        className="flex cursor-pointer items-center gap-2 rounded border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-[#0B0F17]"
                      >
                        <input
                          type="checkbox"
                          checked={draft[item.key]}
                          onChange={(e) =>
                            setDraft((p) => ({ ...p, [item.key]: e.target.checked }))
                          }
                          className="h-3.5 w-3.5 accent-amber-500"
                        />
                        <span className="text-slate-800 dark:text-slate-200">{item.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              {/* Articles */}
              <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-[#0D121C]">
                <div className="mb-2 flex items-center justify-between">
                  <div className="font-mono text-[10.5px] font-bold uppercase tracking-wide text-slate-800 dark:text-slate-200">
                    Constitutional Articles ({draft.articles.length})
                  </div>
                  <span className="font-mono text-[9.5px] text-slate-500">
                    Injected into every LLM Quorum Interposer vote
                  </span>
                </div>
                <div className="space-y-2">
                  {draft.articles.map((art, idx) => (
                    <div
                      key={art.id}
                      className="rounded-md border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-[#0B0F17]"
                    >
                      <div className="mb-1.5 flex items-center gap-2">
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-800 dark:text-amber-300">
                          Art. {art.numeral}
                        </span>
                        <input
                          type="text"
                          value={art.title}
                          onChange={(e) =>
                            setDraft((p) => ({
                              ...p,
                              articles: p.articles.map((a, i) =>
                                i === idx ? { ...a, title: e.target.value } : a
                              ),
                            }))
                          }
                          className="min-w-0 flex-1 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-800 dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-100"
                        />
                        <label className="inline-flex shrink-0 cursor-pointer items-center gap-1 font-mono text-[9.5px] text-slate-600 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={art.mandatory}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                articles: p.articles.map((a, i) =>
                                  i === idx ? { ...a, mandatory: e.target.checked } : a
                                ),
                              }))
                            }
                            className="h-3 w-3 accent-amber-500"
                          />
                          Mandatory
                        </label>
                        {draft.articles.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraft((p) => ({
                                ...p,
                                articles: p.articles.filter((_, i) => i !== idx),
                              }))
                            }
                            aria-label={`Remove Article ${art.numeral}`}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                      <textarea
                        rows={2}
                        value={art.text}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            articles: p.articles.map((a, i) =>
                              i === idx ? { ...a, text: e.target.value } : a
                            ),
                          }))
                        }
                        className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[10.5px] leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-200"
                      />
                    </div>
                  ))}
                </div>

                {/* Add article */}
                <div className="mt-3 grid grid-cols-1 gap-2 rounded-md border border-dashed border-slate-300 bg-white/60 p-2.5 sm:grid-cols-12 dark:border-slate-700 dark:bg-[#0B0F17]/60">
                  <input
                    type="text"
                    placeholder="New article title…"
                    value={newArtTitle}
                    onChange={(e) => setNewArtTitle(e.target.value)}
                    className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[10.5px] sm:col-span-4 dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-100"
                  />
                  <input
                    type="text"
                    placeholder="Constitutional rule text enforced by Quorum Interposer…"
                    value={newArtText}
                    onChange={(e) => setNewArtText(e.target.value)}
                    className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-[10.5px] sm:col-span-6 dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={handleAddArticle}
                    className="inline-flex items-center justify-center gap-1 rounded bg-slate-800 px-2 py-1 font-mono text-[10.5px] font-bold text-white hover:bg-slate-700 sm:col-span-2 dark:bg-amber-600 dark:hover:bg-amber-500"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: FULL CQNL -> EPOC STACK */}
          {tab === 'stack' && (
            <div className="space-y-3">
              <div className="rounded-lg border border-sky-300/60 bg-sky-50/70 p-3 dark:border-sky-500/35 dark:bg-sky-500/10">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-mono text-xs font-bold text-sky-900 dark:text-sky-200">
                      Complete CQNL → EBBE → 4dOS → EPOC System Representation
                    </div>
                    <p className="font-mono text-[10px] text-sky-800/80 dark:text-sky-300/80">
                      Every epoch (`t=0 CQNL`, `t=1 EBBE`, `t=2 4dOS`, `t=3 EPOC`) and runtime layer audited live against {sealedDraft.planetName}.
                    </p>
                  </div>
                  <span className="rounded-md bg-sky-600 px-2.5 py-1 font-mono text-xs font-bold text-white tabular-nums">
                    {audit.coveragePct}% Verified
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {audit.layers.map((layer) => (
                  <div
                    key={layer.id}
                    className={`rounded-lg border p-3 ${
                      layer.status === 'verified'
                        ? 'border-emerald-300 bg-emerald-50/50 dark:border-emerald-500/35 dark:bg-emerald-500/10'
                        : layer.status === 'partial'
                          ? 'border-amber-300 bg-amber-50/50 dark:border-amber-500/35 dark:bg-amber-500/10'
                          : 'border-rose-300 bg-rose-50/50 dark:border-rose-500/35 dark:bg-rose-500/10'
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-slate-900/10 px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-700 dark:bg-white/10 dark:text-slate-200">
                          {layer.order} · {layer.epochTag}
                        </span>
                        <span className="font-mono text-[11px] font-bold text-slate-900 dark:text-slate-100">
                          {layer.title}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
                          layer.status === 'verified'
                            ? 'bg-emerald-600 text-white'
                            : layer.status === 'partial'
                              ? 'bg-amber-500 text-white'
                              : 'bg-rose-600 text-white'
                        }`}
                      >
                        {layer.status}
                      </span>
                    </div>
                    <p className="mb-1.5 text-[10.5px] leading-snug text-slate-600 dark:text-slate-300">
                      {layer.summary}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-1 font-mono text-[9.5px]">
                      <span className="text-slate-700 dark:text-slate-200">{layer.evidence}</span>
                      <span className="rounded border border-slate-300/70 bg-white/80 px-1.5 py-0.5 font-semibold text-slate-600 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300">
                        {layer.opcodeOrBusTag}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: ORGANS & FINAL () ORGANELLE */}
          {tab === 'organs' && (
            <div className="space-y-3">
              {/* Final () Organelle Spotlight */}
              <div
                className={`rounded-lg border p-3 ${
                  audit.finalOrganelle
                    ? 'border-emerald-400 bg-emerald-50/70 dark:border-emerald-500/45 dark:bg-emerald-500/15'
                    : 'border-rose-400 bg-rose-50/70 dark:border-rose-500/45 dark:bg-rose-500/15'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Atom className="h-5 w-5 text-emerald-700 dark:text-emerald-300" />
                    <div>
                      <div className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                        Final () Organelle — Irreducible Terminal Unit
                      </div>
                      <p className="font-mono text-[10px] text-slate-600 dark:text-slate-300">
                        {audit.finalOrganelle
                          ? `Bound at (${audit.finalOrganelle.t}:${audit.finalOrganelle.x}:${audit.finalOrganelle.y}:${audit.finalOrganelle.z}) · ${audit.finalOrganelle.epochLabel} · ${audit.finalOrganelle.displayLabel} · commits STAS → BOND → THAL → BAN3 → HALT.`
                          : 'No () block found in the 5D world yet. Place an Origin Stone () block to anchor the terminal organelle.'}
                      </p>
                    </div>
                  </div>
                  <span className="rounded bg-emerald-600 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                    {audit.finalOrganelle ? 'SEALED ORGANELLE' : 'MISSING'}
                  </span>
                </div>
              </div>

              {/* Organ counts */}
              <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                {Object.entries(audit.organCountsByKind).map(([kind, count]) => (
                  <span
                    key={kind}
                    className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-semibold text-slate-700 dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-200"
                  >
                    {kind}: <strong className="tabular-nums">{count}</strong>
                  </span>
                ))}
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left font-mono text-[10.5px]">
                  <thead className="bg-slate-100 text-[9.5px] uppercase text-slate-600 dark:bg-[#0D121C] dark:text-slate-400">
                    <tr>
                      <th className="px-2.5 py-2">Coord</th>
                      <th className="px-2.5 py-2">Epoch</th>
                      <th className="px-2.5 py-2">Role</th>
                      <th className="px-2.5 py-2">Block / Label</th>
                      <th className="px-2.5 py-2">Functional Domain</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white dark:divide-slate-800 dark:bg-[#0B0F17]">
                    {audit.organs.map((o) => (
                      <tr
                        key={o.key}
                        className={
                          o.isFinalOrganelle
                            ? 'bg-emerald-50/60 dark:bg-emerald-500/10'
                            : undefined
                        }
                      >
                        <td className="px-2.5 py-1.5 font-bold tabular-nums text-slate-700 dark:text-slate-200">
                          {o.key}
                        </td>
                        <td className="px-2.5 py-1.5 text-slate-600 dark:text-slate-300">
                          {o.epochLabel}
                        </td>
                        <td className="px-2.5 py-1.5">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                              o.isFinalOrganelle
                                ? 'bg-emerald-600 text-white'
                                : 'bg-sky-500/15 text-sky-800 dark:text-sky-300'
                            }`}
                          >
                            {o.entityKind}
                          </span>
                        </td>
                        <td className="px-2.5 py-1.5 font-semibold text-slate-900 dark:text-slate-100">
                          <span
                            className="mr-1.5 inline-block h-2 w-2 rounded-full"
                            style={{ backgroundColor: o.colorHex }}
                          />
                          {o.displayLabel}
                        </td>
                        <td className="px-2.5 py-1.5 text-slate-600 dark:text-slate-400">
                          {o.organDomain}
                        </td>
                      </tr>
                    ))}
                    {audit.organs.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                          No organs placed in Studio 5D yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: ebbe_specialists */}
          {tab === 'specialists' && (
            <div className="space-y-3">
              <p className="font-mono text-[10.5px] text-slate-600 dark:text-slate-400">
                Every Studio team member serves as an <strong className="text-slate-900 dark:text-slate-100">ebbe_specialist</strong> with an isolated 44-byte workspace (<code className="rounded bg-slate-100 px-1 dark:bg-slate-800">:44</code>). Assign quorum vote weights (1–5) and veto power below.
              </p>
              <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left font-mono text-[10.5px]">
                  <thead className="bg-slate-100 text-[9.5px] uppercase text-slate-600 dark:bg-[#0D121C] dark:text-slate-400">
                    <tr>
                      <th className="px-2.5 py-2">Team / Specialist</th>
                      <th className="px-2.5 py-2">Capability</th>
                      <th className="px-2.5 py-2">Core / Slot</th>
                      <th className="px-2.5 py-2">Workspace</th>
                      <th className="px-2.5 py-2">Weight</th>
                      <th className="px-2.5 py-2">Veto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white dark:divide-slate-800 dark:bg-[#0B0F17]">
                    {audit.specialists.map((sp) => (
                      <tr key={sp.specialistSlotId} className={sp.enabled ? undefined : 'opacity-50'}>
                        <td className="px-2.5 py-1.5">
                          <div className="font-bold text-slate-900 dark:text-slate-100">
                            {sp.memberLabel}
                          </div>
                          <div className="text-[9.5px] text-slate-500">{sp.teamName}</div>
                        </td>
                        <td className="px-2.5 py-1.5 text-slate-700 dark:text-slate-300">
                          {sp.capability}
                        </td>
                        <td className="px-2.5 py-1.5 tabular-nums text-slate-600 dark:text-slate-300">
                          {sp.core === 2 ? 'LP0' : `HP${sp.core}`} · slot {sp.threadSlot}
                        </td>
                        <td className="px-2.5 py-1.5">
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:text-emerald-300">
                            {sp.workspaceBytes}B iso
                          </span>
                        </td>
                        <td className="px-2.5 py-1.5">
                          <input
                            type="number"
                            min={1}
                            max={5}
                            value={sp.weight}
                            aria-label={`Quorum weight for ${sp.memberLabel}`}
                            onChange={(e) => {
                              const w = Math.max(1, Math.min(5, Math.round(Number(e.target.value) || 1)));
                              setDraft((p) => ({
                                ...p,
                                specialistWeights: { ...p.specialistWeights, [sp.specialistSlotId]: w },
                              }));
                            }}
                            className="w-12 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-center font-bold tabular-nums dark:border-slate-700 dark:bg-[#0D121C] dark:text-slate-100"
                          />
                        </td>
                        <td className="px-2.5 py-1.5">
                          <input
                            type="checkbox"
                            checked={sp.vetoPower}
                            aria-label={`Veto power for ${sp.memberLabel}`}
                            onChange={(e) =>
                              setDraft((p) => ({
                                ...p,
                                specialistVetoes: {
                                  ...p.specialistVetoes,
                                  [sp.specialistSlotId]: e.target.checked,
                                },
                              }))
                            }
                            className="h-3.5 w-3.5 accent-rose-500"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
