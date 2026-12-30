import { useMemo, useState } from 'react';
import { Check, Copy, Database, HardDrive, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  PRE_GENERATED_6NF_DATASETS,
  build6nfSnapshotHex,
  computeDiskChecksum,
  estimate6nfDiskBytes,
  export6nfJson,
  export6nfSql,
  generate6nfHeader,
  list6nfTables,
  queryAtomsAtEpoch,
  type Datastore6nfDiskState,
  type Datastore6nfValueType,
} from '../engine/datastore_6nf';
import { CodeHighlight } from './CodeHighlight';

interface Datastore6nfPanelProps {
  disk: Datastore6nfDiskState;
  appName: string;
  onLoadDataset: (datasetId: string) => void;
  onPutAtom: (input: {
    entityType: string;
    entityId: string;
    attr: string;
    value: string;
    valueType: Datastore6nfValueType;
  }) => void;
  onRetractAtom: (atomId: number) => void;
}

type DiskViewTab = 'table' | 'db_tables' | 'db_query' | 'snapshot' | 'header' | 'sql';

export function Datastore6nfPanel({
  disk,
  appName,
  onLoadDataset,
  onPutAtom,
  onRetractAtom,
}: Datastore6nfPanelProps) {
  const [selectedTableKey, setSelectedTableKey] = useState<string>('all');
  const [viewTab, setViewTab] = useState<DiskViewTab>('table');
  const [includeHistory, setIncludeHistory] = useState(false);
  const [epochFilter, setEpochFilter] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const [formEntityType, setFormEntityType] = useState('zone');
  const [formEntityId, setFormEntityId] = useState('z1');
  const [formAttr, setFormAttr] = useState('setpoint_c');
  const [formValue, setFormValue] = useState('23');
  const [formType, setFormType] = useState<Datastore6nfValueType>('int');

  const tables = useMemo(() => list6nfTables(disk), [disk]);
  const usedBytes = useMemo(() => estimate6nfDiskBytes(disk), [disk]);
  const diskChecksum = useMemo(() => computeDiskChecksum(disk), [disk]);
  const pctUsed = Math.min(100, (usedBytes / disk.partitionBytes) * 100);

  const [filterEntityType, filterAttr] =
    selectedTableKey !== 'all' ? selectedTableKey.split('.') : [undefined, undefined];

  const rows = useMemo(
    () =>
      queryAtomsAtEpoch(disk, {
        epoch: epochFilter,
        entityType: filterEntityType,
        attr: filterAttr,
        includeHistory,
      }),
    [disk, epochFilter, filterEntityType, filterAttr, includeHistory]
  );

  const headerCode = useMemo(() => generate6nfHeader(disk, appName), [disk, appName]);
  const sqlCode = useMemo(() => export6nfSql(disk), [disk]);
  const jsonCode = useMemo(() => export6nfJson(disk), [disk]);
  const snapshotRows = useMemo(() => build6nfSnapshotHex(disk), [disk]);

  const handleSubmitAtom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formEntityType.trim() || !formEntityId.trim() || !formAttr.trim() || !formValue.trim()) {
      return;
    }
    onPutAtom({
      entityType: formEntityType,
      entityId: formEntityId,
      attr: formAttr,
      value: formValue,
      valueType: formType,
    });
    setEpochFilter(null);
  };

  const handleCopyActive = async () => {
    const text =
      viewTab === 'header'
        ? headerCode
        : viewTab === 'sql'
          ? sqlCode
          : viewTab === 'db_tables'
            ? JSON.stringify(tables, null, 2)
            : viewTab === 'snapshot'
              ? snapshotRows.join('\n')
              : jsonCode;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard blocked in iframe
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* Top 6NF Disk Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <HardDrive className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>6NF Datastore · /spiffs</span>
          </div>

          <select
            aria-label="Pre-generated 6NF dataset"
            value={disk.activeDatasetId}
            onChange={(e) => {
              onLoadDataset(e.target.value);
              setSelectedTableKey('all');
              setEpochFilter(null);
            }}
            className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
          >
            {PRE_GENERATED_6NF_DATASETS.map((ds) => (
              <option key={ds.id} value={ds.id}>
                {ds.filename} — {ds.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              onLoadDataset(disk.activeDatasetId);
              setEpochFilter(null);
            }}
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Reset Seed</span>
          </button>
        </div>

        <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
          {(usedBytes / 1024).toFixed(1)}/1024 KB ({pctUsed.toFixed(1)}%) · Epoch {disk.currentEpoch} · CRC {diskChecksum.slice(2, 8)}
        </span>
      </div>

      {/* Main Split: Fact Tables + Explorer */}
      <div className="grid min-w-0 gap-3 xl:grid-cols-[248px_minmax(0,1fr)]">
        {/* Left: Irreducible 6NF Fact Tables + Write Form */}
        <aside className="flex min-w-0 flex-col gap-3">
          <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
            <div className="mb-2 flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Fact Tables (6NF)
              </span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {tables.length}
              </span>
            </div>

            <div className="flex max-h-[210px] flex-col gap-1 overflow-y-auto">
              <button
                type="button"
                onClick={() => setSelectedTableKey('all')}
                className={`flex items-center justify-between rounded px-2 py-1.5 font-mono text-[11px] transition-colors ${
                  selectedTableKey === 'all'
                    ? 'bg-slate-900 font-semibold text-white dark:bg-white dark:text-slate-950'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <span>* (All Atoms)</span>
                <span className="tabular-nums">{disk.atoms.length}</span>
              </button>
              {tables.map((t) => (
                <button
                  key={t.tableKey}
                  type="button"
                  onClick={() => setSelectedTableKey(t.tableKey)}
                  className={`flex items-center justify-between rounded px-2 py-1.5 font-mono text-[11px] transition-colors ${
                    selectedTableKey === t.tableKey
                      ? 'bg-sky-600 font-semibold text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="truncate">{t.tableKey}</span>
                  <span className="tabular-nums">
                    {t.activeCount}/{t.totalHistoryCount}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Atomic 6NF Upsert Form */}
          <form
            onSubmit={handleSubmitAtom}
            className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-3 text-xs dark:border-slate-800 dark:bg-[#0F141F]"
          >
            <div className="flex items-center gap-1.5 border-b border-slate-200 pb-2 font-semibold text-slate-800 dark:border-slate-800 dark:text-slate-100">
              <Database className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>POST /db/put</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <input
                aria-label="Entity type"
                value={formEntityType}
                onChange={(e) => setFormEntityType(e.target.value)}
                placeholder="zone"
                className="min-w-0 w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-[#0B0F17]"
              />
              <input
                aria-label="Entity ID"
                value={formEntityId}
                onChange={(e) => setFormEntityId(e.target.value)}
                placeholder="z1"
                className="min-w-0 w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-[#0B0F17]"
              />
            </div>

            <input
              aria-label="Attribute name"
              value={formAttr}
              onChange={(e) => setFormAttr(e.target.value)}
              placeholder="setpoint_c"
              className="min-w-0 w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-[#0B0F17]"
            />

            <div className="grid grid-cols-[minmax(0,1fr)_68px] gap-1.5">
              <input
                aria-label="Attribute value"
                value={formValue}
                onChange={(e) => setFormValue(e.target.value)}
                placeholder="23"
                className="min-w-0 w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-[#0B0F17]"
              />
              <select
                aria-label="Value type"
                value={formType}
                onChange={(e) => setFormType(e.target.value as Datastore6nfValueType)}
                className="min-w-0 w-full rounded border border-slate-200 bg-slate-50 px-1 py-1 font-mono text-[11px] dark:border-slate-700 dark:bg-[#0B0F17]"
              >
                <option value="int">int</option>
                <option value="q16">q16</option>
                <option value="text">text</option>
                <option value="bool">bool</option>
              </select>
            </div>

            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Write Atom to Disk</span>
            </button>
          </form>
        </aside>

        {/* Right: Data View + Time Travel + HTTP / Header Exports */}
        <section className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2 dark:border-slate-800">
            <div className="flex items-center gap-1 overflow-x-auto">
              {(
                [
                  { id: 'table', label: 'Atoms Table' },
                  { id: 'db_tables', label: '/db/tables' },
                  { id: 'db_query', label: '/db/query' },
                  { id: 'snapshot', label: '/db/snapshot.bin' },
                  { id: 'header', label: 'datastore_6nf.h' },
                  { id: 'sql', label: 'SQL DDL' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setViewTab(tab.id)}
                  className={`shrink-0 whitespace-nowrap rounded px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                    viewTab === tab.id
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleCopyActive}
              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          {viewTab === 'table' ? (
            <div className="flex flex-col">
              {/* Time-Travel Controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2 text-xs dark:border-slate-800 dark:bg-[#0B0F17]">
                <label className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                  <span>Time travel epoch:</span>
                  <input
                    type="range"
                    min={1}
                    max={Math.max(1, disk.currentEpoch)}
                    value={epochFilter ?? disk.currentEpoch}
                    onChange={(e) => setEpochFilter(Number(e.target.value))}
                    className="w-28 accent-sky-600"
                  />
                  <span className="tabular-nums font-semibold">
                    {epochFilter === null ? `LATEST (${disk.currentEpoch})` : `Epoch ${epochFilter}`}
                  </span>
                  {epochFilter !== null && (
                    <button
                      type="button"
                      onClick={() => setEpochFilter(null)}
                      className="text-sky-600 underline dark:text-sky-400"
                    >
                      latest
                    </button>
                  )}
                </label>

                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={includeHistory}
                    onChange={(e) => setIncludeHistory(e.target.checked)}
                    className="accent-sky-600"
                  />
                  <span>Show superseded history</span>
                </label>
              </div>

              <div className="max-h-[380px] overflow-auto">
                <table className="w-full min-w-[540px] border-collapse text-left font-mono text-xs">
                  <thead className="sticky top-0 bg-slate-100 text-[10.5px] text-slate-600 dark:bg-slate-900 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2">Table (entity.attr)</th>
                      <th className="px-3 py-2">Entity ID</th>
                      <th className="px-3 py-2">Value</th>
                      <th className="px-3 py-2">Valid From–To</th>
                      <th className="px-3 py-2">CRC</th>
                      <th className="px-3 py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {rows.map((a) => {
                      const active = a.validToEpoch === null;
                      return (
                        <tr
                          key={a.id}
                          className={
                            active
                              ? 'bg-white dark:bg-[#0F141F]'
                              : 'bg-slate-50/70 opacity-70 dark:bg-[#0B0F17]'
                          }
                        >
                          <td className="px-3 py-2 font-semibold text-sky-700 dark:text-sky-300">
                            {a.entityType}.{a.attr}
                          </td>
                          <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                            {a.entityId}
                          </td>
                          <td className="px-3 py-2 text-emerald-700 dark:text-emerald-300">
                            {a.value}
                          </td>
                          <td className="px-3 py-2 tabular-nums text-slate-500 dark:text-slate-400">
                            e{a.validFromEpoch} → {active ? '∞' : `e${a.validToEpoch}`}
                          </td>
                          <td className="px-3 py-2 text-[10.5px] text-slate-500">
                            {a.checksumHex.slice(2, 8)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {active ? (
                              <button
                                type="button"
                                onClick={() => onRetractAtom(a.id)}
                                aria-label={`Retract atom ${a.id}`}
                                className="inline-flex items-center rounded p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            ) : (
                              <span className="text-[10px] text-slate-400">sealed</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {rows.length === 0 && (
                      <tr>
                        <td
                          colSpan={6}
                          className="px-3 py-8 text-center text-xs text-slate-500 dark:text-slate-400"
                        >
                          No 6NF atoms match the current table or epoch filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : viewTab === 'db_tables' ? (
            <CodeHighlight code={JSON.stringify(tables, null, 2)} lang="json" className="max-h-[410px] p-4" />
          ) : viewTab === 'db_query' ? (
            <CodeHighlight code={jsonCode} lang="json" className="max-h-[410px] p-4" />
          ) : viewTab === 'snapshot' ? (
            <CodeHighlight code={snapshotRows.join('\n')} lang="asm" className="max-h-[410px] p-4" />
          ) : viewTab === 'header' ? (
            <CodeHighlight code={headerCode} lang="cpp" className="max-h-[410px] p-4" />
          ) : (
            <CodeHighlight code={sqlCode} lang="plain" className="max-h-[410px] p-4" />
          )}
        </section>
      </div>
    </div>
  );
}

