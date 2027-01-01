/**
 * Components Textbook Panel — Human & AI Validation Surface
 *
 * Displays the authoritative HWA (static zero-heap) and UML->Scheme entity
 * definitions for every Qt<T> windowing element and native hardware/sensor
 * binding in BOTH equivalent representations (matching SpecDocumentPanel):
 *   - Human Textbook (searchable/filterable cards + Markdown + printable HTML)
 *   - UML -> Scheme (R5RS + zero-heap CQNL static Scheme + load into UML Studio)
 *   - LLM Contract (`cqnl-components-kb-v1` JSON + compact expert prompt digest)
 */

import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpenCheck,
  Braces,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  FileCode2,
  FileText,
  GitBranch,
  Printer,
  Search,
  Sparkles,
  AlertTriangle,
} from 'lucide-react';
import {
  buildComponentsKnowledgeBase,
  renderComponentsHumanMarkdown,
  renderComponentsLlmJson,
  renderComponentsLlmPromptDigest,
  renderComponentsPrintableHtml,
  verifyComponentsKbEquivalence,
  type ComponentKbEntry,
} from '../engine/components_kb';
import type { UmlModel } from '../engine/uml_to_scheme';

type TextbookTab = 'human' | 'scheme' | 'markdown' | 'llm';
type CategoryFilter =
  | 'all'
  | 'qt_display'
  | 'qt_input'
  | 'qt_container'
  | 'qt_chrome'
  | 'sensor'
  | 'display_hw'
  | 'actuator_io'
  | 'network';

interface ComponentsTextbookPanelProps {
  onLoadUmlEntities?: (model: UmlModel) => void;
  onBackToStudio?: () => void;
}

const FILTER_OPTIONS: ReadonlyArray<{ id: CategoryFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'qt_display', label: 'Qt Display' },
  { id: 'qt_input', label: 'Qt Input' },
  { id: 'qt_container', label: 'Containers' },
  { id: 'qt_chrome', label: 'Chrome' },
  { id: 'sensor', label: 'Sensors' },
  { id: 'display_hw', label: 'Displays & LEDs' },
  { id: 'actuator_io', label: 'Actuators / Audio / IC' },
  { id: 'network', label: 'Network' },
];

function matchesFilter(entry: ComponentKbEntry, filter: CategoryFilter): boolean {
  if (filter === 'all') return true;
  if (entry.kind === 'qt_element') {
    if (filter === 'qt_display') return entry.category === 'display';
    if (filter === 'qt_input') return entry.category === 'input';
    if (filter === 'qt_container') return entry.category === 'container';
    if (filter === 'qt_chrome') return entry.category === 'chrome';
    if (filter === 'network') return entry.category === 'network';
    return false;
  }
  if (filter === 'sensor') return entry.category === 'sensor';
  if (filter === 'display_hw') return entry.category === 'display';
  if (filter === 'network') return entry.category === 'network';
  if (filter === 'actuator_io') {
    return (
      entry.category === 'actuator' ||
      entry.category === 'audio' ||
      entry.category === 'ic' ||
      entry.category === 'board'
    );
  }
  return false;
}

export function ComponentsTextbookPanel({
  onLoadUmlEntities,
  onBackToStudio,
}: ComponentsTextbookPanelProps) {
  const [tab, setTab] = useState<TextbookTab>('human');
  const [filter, setFilter] = useState<CategoryFilter>('all');
  const [query, setQuery] = useState('');
  const [schemeMode, setSchemeMode] = useState<'r5rs' | 'cqnl'>('r5rs');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const kb = useMemo(() => buildComponentsKnowledgeBase(), []);
  const eq = useMemo(() => verifyComponentsKbEquivalence(kb), [kb]);
  const markdown = useMemo(() => renderComponentsHumanMarkdown(kb), [kb]);
  const llmJson = useMemo(() => renderComponentsLlmJson(kb), [kb]);
  const llmDigest = useMemo(() => renderComponentsLlmPromptDigest(kb, { compact: true }), [kb]);

  const filteredEntries = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return kb.entries.filter((entry) => {
      if (!matchesFilter(entry, filter)) return false;
      if (!needle) return true;
      return (
        entry.name.toLowerCase().includes(needle) ||
        entry.qtClass.toLowerCase().includes(needle) ||
        (entry.partId ?? '').toLowerCase().includes(needle) ||
        entry.description.toLowerCase().includes(needle) ||
        entry.hwa.lispSymbol.toLowerCase().includes(needle) ||
        entry.hwa.asmOpcode.toLowerCase().includes(needle) ||
        entry.umlEntity.name.toLowerCase().includes(needle)
      );
    });
  }, [kb.entries, filter, query]);

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      /* ignore clipboard restrictions */
    }
  };

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPrintableHtml = () => {
    const html = renderComponentsPrintableHtml(kb);
    downloadFile('cqnl-components-textbook.html', html, 'text/html;charset=utf-8');
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#0B0F17] dark:text-slate-100">
      {/* Header */}
      <div className="shrink-0 border-b border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-[#0E131D]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <BookOpenCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <h1 className="font-mono text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                Components Textbook — HWA &amp; UML→Scheme
              </h1>
              <span
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${
                  eq.valid
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200'
                    : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
                }`}
              >
                {eq.valid ? (
                  <CheckCircle2 className="h-3 w-3" />
                ) : (
                  <AlertTriangle className="h-3 w-3" />
                )}
                {eq.valid ? `Parity Verified · ${eq.crc32}` : 'Coverage Drift'}
              </span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-slate-600 dark:text-slate-400">
              {kb.counts.qtElements} Qt&lt;T&gt; elements · {kb.counts.hardwareBindings} hardware/sensor bindings ({kb.counts.sensors} sensors) · {kb.counts.totalEntities} UML→Scheme entities · {kb.counts.totalRelations} binding relations · Digest ~{eq.approxTokensDigest} tok
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {onLoadUmlEntities && (
              <button
                type="button"
                onClick={() => onLoadUmlEntities(kb.umlModel)}
                className="inline-flex items-center gap-1.5 rounded border border-sky-400/60 bg-sky-50 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25"
              >
                <GitBranch className="h-3.5 w-3.5" />
                Load into UML→Scheme
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadPrintableHtml}
              className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-[11px] font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Printer className="h-3.5 w-3.5" />
              Download Printable HTML
            </button>
            {onBackToStudio && (
              <button
                type="button"
                onClick={onBackToStudio}
                className="inline-flex items-center gap-1.5 rounded bg-sky-600 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-white hover:bg-sky-500 dark:bg-sky-500 dark:text-slate-950"
              >
                Studio 5D
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="mt-3 flex flex-wrap items-center gap-1">
          {[
            { id: 'human' as const, label: 'Human Textbook', icon: BookOpenCheck },
            { id: 'scheme' as const, label: 'UML→Scheme', icon: FileCode2 },
            { id: 'markdown' as const, label: 'Markdown', icon: FileText },
            { id: 'llm' as const, label: 'LLM Contract', icon: Braces },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-mono text-[11px] font-semibold transition-colors ${
                  active
                    ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Body */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {tab === 'human' && (
          <div className="space-y-3">
            {/* Search & Category Filter */}
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-[#0E131D]">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search Qt<T>, partId, pin, Lisp symbol, ASM opcode..."
                  aria-label="Search components textbook"
                  className="w-full rounded border border-slate-300 bg-slate-50 py-1.5 pr-2.5 pl-8 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {FILTER_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFilter(opt.id)}
                    className={`rounded px-2 py-1 font-mono text-[10.5px] font-semibold transition-colors ${
                      filter === opt.id
                        ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              Showing {filteredEntries.length} of {kb.entries.length} authoritative entries
            </div>

            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {filteredEntries.map((entry) => {
                const isExpanded = expandedId === entry.id;
                const isHw = entry.kind === 'hardware_binding';
                return (
                  <article
                    key={entry.id}
                    className={`flex flex-col rounded-xl border bg-white p-3 transition-colors dark:bg-[#0E131D] ${
                      isHw
                        ? 'border-amber-200/80 dark:border-amber-500/30'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          {isHw ? (
                            <Cpu className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                          )}
                          <h3 className="truncate font-mono text-xs font-bold text-slate-900 dark:text-white">
                            {isHw ? entry.partId : entry.qtClass}
                          </h3>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          {isHw ? `${entry.name} → ${entry.qtClass}` : `Qt<T> · ${entry.category}`}
                        </div>
                      </div>
                      <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        &lt;&lt;{entry.umlEntity.stereotype}&gt;&gt;
                      </span>
                    </div>

                    <p className="mt-2 text-[11.5px] leading-relaxed text-slate-600 dark:text-slate-400">
                      {entry.description}
                    </p>

                    <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px] text-slate-600 dark:text-slate-400">
                      {entry.defaultSize && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 dark:bg-slate-800/80">
                          {entry.defaultSize.w}×{entry.defaultSize.h}px
                        </span>
                      )}
                      {isHw && (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
                          pins: {entry.hwa.pins.join('/') || 'none'}
                        </span>
                      )}
                      {isHw && (
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200">
                          {entry.hwa.minValue}..{entry.hwa.maxValue} {entry.hwa.unit}
                        </span>
                      )}
                      <span className="rounded bg-sky-50 px-1.5 py-0.5 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200">
                        Core {entry.umlEntity.core}
                      </span>
                    </div>

                    <pre className="mt-2.5 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-[10px] leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-emerald-200">
                      {entry.hwa.hwaExpr}
                    </pre>

                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                      className="mt-2 self-start font-mono text-[10px] font-semibold text-sky-700 hover:underline dark:text-sky-300"
                    >
                      {isExpanded ? 'Hide UML→Scheme Entity' : 'Inspect UML→Scheme Entity'}
                    </button>

                    {isExpanded && (
                      <div className="mt-2 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/80 p-2 font-mono text-[10px] dark:border-slate-800 dark:bg-slate-900/70">
                        <div className="font-bold text-slate-800 dark:text-slate-100">
                          class {entry.umlEntity.name} &lt;&lt;{entry.umlEntity.stereotype}&gt;&gt;
                        </div>
                        <div className="text-slate-600 dark:text-slate-400">
                          Lisp: <span className="text-slate-900 dark:text-slate-200">{entry.hwa.lispSymbol}</span> · ASM: <span className="text-slate-900 dark:text-slate-200">{entry.hwa.asmOpcode}</span>
                        </div>
                        <div className="text-slate-600 dark:text-slate-400">
                          C++: <span className="text-slate-900 dark:text-slate-200">{entry.hwa.cppTarget}</span>
                        </div>
                        <div className="text-slate-600 dark:text-slate-400">
                          Invariants: {entry.umlEntity.invariants.join(' ∧ ')}
                        </div>
                        <pre className="mt-1 overflow-x-auto rounded border border-slate-200 bg-white p-1.5 text-[9.5px] text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-sky-200">
                          {entry.schemeEntityDef}
                        </pre>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'scheme' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSchemeMode('r5rs')}
                  className={`rounded px-2.5 py-1 font-mono text-[11px] font-semibold ${
                    schemeMode === 'r5rs'
                      ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'bg-white text-slate-700 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
                  }`}
                >
                  R5RS Entities
                </button>
                <button
                  type="button"
                  onClick={() => setSchemeMode('cqnl')}
                  className={`rounded px-2.5 py-1 font-mono text-[11px] font-semibold ${
                    schemeMode === 'cqnl'
                      ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'bg-white text-slate-700 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700'
                  }`}
                >
                  CQNL Static HWA
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      `scheme-${schemeMode}`,
                      schemeMode === 'r5rs' ? kb.r5rsSchemeCode : kb.cqnlStaticSchemeCode
                    )
                  }
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-[11px] font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
                >
                  {copiedKey === `scheme-${schemeMode}` ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedKey === `scheme-${schemeMode}` ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadFile(
                      schemeMode === 'r5rs'
                        ? 'cqnl-components-r5rs.scm'
                        : 'cqnl-components-hwa.lisp',
                      schemeMode === 'r5rs' ? kb.r5rsSchemeCode : kb.cqnlStaticSchemeCode,
                      'text/plain;charset=utf-8'
                    )
                  }
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-[11px] font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
              </div>
            </div>
            <pre className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4 font-mono text-[11px] leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-[#0E131D] dark:text-emerald-200">
              {schemeMode === 'r5rs' ? kb.r5rsSchemeCode : kb.cqnlStaticSchemeCode}
            </pre>
          </div>
        )}

        {tab === 'markdown' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                Human-readable textbook Markdown · CRC32 {kb.crc32}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => copyText('md', markdown)}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-[11px] font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
                >
                  {copiedKey === 'md' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedKey === 'md' ? 'Copied' : 'Copy Markdown'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadFile('cqnl-components-textbook.md', markdown, 'text/markdown;charset=utf-8')
                  }
                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-[11px] font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .md
                </button>
              </div>
            </div>
            <pre className="overflow-x-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-white p-4 font-mono text-[11px] leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-[#0E131D] dark:text-slate-200">
              {markdown}
            </pre>
          </div>
        )}

        {tab === 'llm' && (
          <div className="space-y-4">
            <section className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 dark:border-emerald-500/30 dark:bg-emerald-500/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-mono text-[11px] font-bold text-emerald-900 dark:text-emerald-200">
                  Expert LLM Prompt Digest (Injected into Stage Specs · ~{eq.approxTokensDigest} tokens)
                </div>
                <button
                  type="button"
                  onClick={() => copyText('digest', llmDigest)}
                  className="inline-flex items-center gap-1 rounded border border-emerald-400/60 bg-white px-2 py-1 font-mono text-[10.5px] font-semibold text-emerald-800 hover:bg-emerald-50 dark:border-emerald-500/40 dark:bg-slate-900 dark:text-emerald-200"
                >
                  {copiedKey === 'digest' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedKey === 'digest' ? 'Copied' : 'Copy Digest'}
                </button>
              </div>
              <pre className="mt-2 max-h-72 overflow-auto rounded-lg border border-emerald-200/80 bg-white p-3 font-mono text-[10.5px] leading-relaxed text-slate-800 dark:border-emerald-500/30 dark:bg-slate-950 dark:text-emerald-100">
                {llmDigest}
              </pre>
            </section>

            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                  Canonical JSON Contract (`{kb.schema}`) · FNV-1a {kb.fnv1a64} · ~{eq.approxTokensFull} tokens
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => copyText('json', llmJson)}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-[11px] font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
                  >
                    {copiedKey === 'json' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedKey === 'json' ? 'Copied' : 'Copy JSON'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadFile('cqnl-components-kb.json', llmJson, 'application/json;charset=utf-8')
                    }
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-[11px] font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download .json
                  </button>
                </div>
              </div>
              <pre className="max-h-[68vh] overflow-auto rounded-xl border border-slate-200 bg-white p-3 font-mono text-[10.5px] leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-[#0E131D] dark:text-sky-200">
                {llmJson}
              </pre>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
