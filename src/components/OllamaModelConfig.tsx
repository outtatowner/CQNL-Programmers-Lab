/**
 * Forward-facing Studio control: pick Ollama base URL + model + keep-alive / num_predict.
 */
import { useCallback, useEffect, useState } from 'react';
import { Cpu, RefreshCw, Save, CircleDot } from 'lucide-react';
import {
  DEFAULT_OLLAMA_CONFIG,
  fetchOllamaHealth,
  formatModelSize,
  listOllamaModels,
  loadOllamaConfig,
  saveOllamaConfig,
  type OllamaModelInfo,
  type OllamaStudioConfig,
} from '../engine/ollama_config';

interface OllamaModelConfigProps {
  compact?: boolean;
  onSaved?: (cfg: OllamaStudioConfig) => void;
}

export function OllamaModelConfig({ compact = false, onSaved }: OllamaModelConfigProps) {
  const [cfg, setCfg] = useState<OllamaStudioConfig>(() => loadOllamaConfig());
  const [models, setModels] = useState<OllamaModelInfo[]>([]);
  const [healthOk, setHealthOk] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string>('');

  const refresh = useCallback(async () => {
    setBusy(true);
    setMsg('');
    try {
      const health = await fetchOllamaHealth();
      setHealthOk(health.aiConfigured);
      const list = await listOllamaModels(cfg.baseUrl);
      setModels(list);
      if (list.length === 0 && health.aiConfigured) {
        setMsg('Ollama up, but no models listed — pull one (e.g. qwen2.5-coder:7b).');
      }
    } catch (e) {
      setHealthOk(false);
      setMsg(e instanceof Error ? e.message : 'Health check failed');
    } finally {
      setBusy(false);
    }
  }, [cfg.baseUrl]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleSave = () => {
    saveOllamaConfig(cfg);
    setMsg(`Saved · model=${cfg.model}`);
    onSaved?.(cfg);
  };

  return (
    <section
      className={`rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F] ${
        compact ? 'p-3' : 'p-4'
      }`}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-violet-600 dark:text-violet-400">
          <Cpu className="h-3.5 w-3.5" />
          <span>Ollama · local co-author</span>
          <span
            className={`ml-1 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] ${
              healthOk === true
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : healthOk === false
                  ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                  : 'bg-slate-500/15 text-slate-500'
            }`}
          >
            <CircleDot className="h-2.5 w-2.5" />
            {healthOk === true ? 'online' : healthOk === false ? 'offline' : '…'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          disabled={busy}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900"
        >
          <RefreshCw className={`h-3 w-3 ${busy ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className={`grid gap-3 ${compact ? '' : 'sm:grid-cols-2'}`}>
        <label className="flex flex-col gap-1 text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">Base URL</span>
          <input
            type="text"
            value={cfg.baseUrl}
            onChange={(e) => setCfg((c) => ({ ...c, baseUrl: e.target.value }))}
            className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            placeholder="http://127.0.0.1:11434"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">Model</span>
          {models.length > 0 ? (
            <select
              value={cfg.model}
              onChange={(e) => setCfg((c) => ({ ...c, model: e.target.value }))}
              className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            >
              {!models.some((m) => m.name === cfg.model) && (
                <option value={cfg.model}>{cfg.model} (saved)</option>
              )}
              {models.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                  {m.size ? ` · ${formatModelSize(m.size)}` : ''}
                </option>
              ))}
            </select>
          ) : (
            <input
              type="text"
              value={cfg.model}
              onChange={(e) => setCfg((c) => ({ ...c, model: e.target.value }))}
              className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
              placeholder="qwen2.5-coder:7b"
            />
          )}
        </label>

        {!compact && (
          <>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">keep_alive</span>
              <input
                type="text"
                value={cfg.keepAlive}
                onChange={(e) => setCfg((c) => ({ ...c, keepAlive: e.target.value }))}
                className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
                placeholder="24h"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">num_predict</span>
              <input
                type="number"
                min={256}
                step={256}
                value={cfg.numPredict}
                onChange={(e) =>
                  setCfg((c) => ({
                    ...c,
                    numPredict: Number(e.target.value) || DEFAULT_OLLAMA_CONFIG.numPredict,
                  }))
                }
                className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
              />
            </label>
          </>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleSave}
          className="inline-flex items-center gap-1 rounded-md bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500"
        >
          <Save className="h-3 w-3" />
          Save for Studio
        </button>
        {msg && (
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">{msg}</span>
        )}
      </div>
    </section>
  );
}
