/**
 * Studio-side Ollama model configuration (local only).
 * Persists in localStorage; server reads overrides via request body / headers.
 */

import {
  DEFAULT_HARDWARE_PROFILE,
  normalizeOllamaBaseUrl,
  type OllamaHardwareProfile,
  type OllamaTierId,
} from './ollama_hardware';

export interface OllamaStudioConfig {
  baseUrl: string;
  /** Active model sent to `/api/mc5d/ai-assist` (tracks active tier). */
  model: string;
  keepAlive: string;
  numPredict: number;
  activeTier?: OllamaTierId;
  tierModels?: Record<OllamaTierId, string>;
  hardware?: OllamaHardwareProfile;
}

const STORAGE_KEY = 'cqnl_ollama_config_v1';

export const DEFAULT_OLLAMA_CONFIG: OllamaStudioConfig = {
  baseUrl: 'http://127.0.0.1:11434',
  model: 'qwen2.5-coder:7b',
  keepAlive: '24h',
  numPredict: 4096,
  activeTier: 'default',
  tierModels: {
    default: 'qwen2.5-coder:7b',
    plan: 'qwen2.5-coder:14b',
    max: 'qwen2.5-coder:32b',
  },
  hardware: DEFAULT_HARDWARE_PROFILE,
};

export function loadOllamaConfig(): OllamaStudioConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_OLLAMA_CONFIG };
    const parsed = JSON.parse(raw) as Partial<OllamaStudioConfig>;
    const model =
      typeof parsed.model === 'string' && parsed.model.trim()
        ? parsed.model.trim()
        : DEFAULT_OLLAMA_CONFIG.model;
    const activeTier: OllamaTierId =
      parsed.activeTier === 'plan' || parsed.activeTier === 'max' || parsed.activeTier === 'default'
        ? parsed.activeTier
        : 'default';
    return {
      baseUrl:
        typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim()
          ? normalizeOllamaBaseUrl(parsed.baseUrl)
          : DEFAULT_OLLAMA_CONFIG.baseUrl,
      model,
      keepAlive:
        typeof parsed.keepAlive === 'string' && parsed.keepAlive.trim()
          ? parsed.keepAlive.trim()
          : DEFAULT_OLLAMA_CONFIG.keepAlive,
      numPredict:
        typeof parsed.numPredict === 'number' && parsed.numPredict > 0
          ? Math.floor(parsed.numPredict)
          : DEFAULT_OLLAMA_CONFIG.numPredict,
      activeTier,
      tierModels: {
        default: parsed.tierModels?.default?.trim() || model,
        plan: parsed.tierModels?.plan?.trim() || DEFAULT_OLLAMA_CONFIG.tierModels!.plan,
        max: parsed.tierModels?.max?.trim() || DEFAULT_OLLAMA_CONFIG.tierModels!.max,
      },
      hardware:
        parsed.hardware && typeof parsed.hardware.systemRamGb === 'number'
          ? parsed.hardware
          : DEFAULT_HARDWARE_PROFILE,
    };
  } catch {
    return { ...DEFAULT_OLLAMA_CONFIG };
  }
}

export function saveOllamaConfig(cfg: OllamaStudioConfig): void {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...cfg,
        baseUrl: normalizeOllamaBaseUrl(cfg.baseUrl),
      })
    );
  } catch {
    /* ignore */
  }
}

export interface OllamaModelInfo {
  name: string;
  size?: number;
  modifiedAt?: string;
  digest?: string;
}

export interface OllamaRunningModel {
  name: string;
  size?: number;
  sizeVram?: number;
  expiresAt?: string;
}

export interface OllamaHealth {
  ok: boolean;
  aiConfigured: boolean;
  provider: string;
  model: string;
  base: string;
  version?: string;
  models?: OllamaModelInfo[];
}

export interface OllamaPullProgress {
  status: string;
  digest?: string;
  total?: number;
  completed?: number;
  percent?: number;
  error?: string;
}

/** Probe Studio /api/health (server → Ollama at specified base URL). */
export async function fetchOllamaHealth(baseUrl?: string): Promise<OllamaHealth> {
  const qs = baseUrl ? `?base=${encodeURIComponent(normalizeOllamaBaseUrl(baseUrl))}` : '';
  const res = await fetch(`/api/health${qs}`);
  const data = (await res.json().catch(() => ({}))) as OllamaHealth;
  return {
    ok: Boolean(data.ok),
    aiConfigured: Boolean(data.aiConfigured),
    provider: data.provider ?? 'ollama',
    model: data.model ?? '',
    base: data.base ?? '',
    version: data.version,
    models: Array.isArray(data.models) ? data.models : undefined,
  };
}

/** Detect server host hardware (CPU, RAM, GPU) for recommending Default/Plan/Max models. */
export async function detectServerHardware(): Promise<OllamaHardwareProfile | null> {
  try {
    const res = await fetch('/api/system/hardware');
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<OllamaHardwareProfile> & { ok?: boolean };
    if (!data || typeof data.systemRamGb !== 'number') return null;
    return {
      id: 'detected_host',
      label: data.label || 'Detected Server Host',
      cpuSummary: data.cpuSummary || 'Host CPU',
      systemRamGb: data.systemRamGb,
      vramGb: typeof data.vramGb === 'number' ? data.vramGb : 0,
      unifiedMemory: Boolean(data.unifiedMemory),
      gpuName: data.gpuName || (data.vramGb ? `${data.vramGb}GB GPU` : 'CPU only'),
      source: 'detected',
    };
  } catch {
    return null;
  }
}

/** List installed models via Studio proxy (`/api/ollama/tags`). */
export async function listOllamaModels(baseUrl?: string): Promise<OllamaModelInfo[]> {
  const base = normalizeOllamaBaseUrl(baseUrl || loadOllamaConfig().baseUrl);
  try {
    const res = await fetch(`/api/ollama/tags?base=${encodeURIComponent(base)}`);
    if (res.ok) {
      const data = (await res.json()) as {
        models?: Array<{ name: string; size?: number; modified_at?: string; digest?: string }>;
      };
      return (data.models ?? []).map((m) => ({
        name: m.name,
        size: m.size,
        modifiedAt: m.modified_at,
        digest: m.digest,
      }));
    }
  } catch {
    /* fall through */
  }
  return [];
}

/** List currently loaded models in VRAM/RAM via `/api/ollama/ps`. */
export async function listRunningOllamaModels(baseUrl?: string): Promise<OllamaRunningModel[]> {
  const base = normalizeOllamaBaseUrl(baseUrl || loadOllamaConfig().baseUrl);
  try {
    const res = await fetch(`/api/ollama/ps?base=${encodeURIComponent(base)}`);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      models?: Array<{ name: string; size?: number; size_vram?: number; expires_at?: string }>;
    };
    return (data.models ?? []).map((m) => ({
      name: m.name,
      size: m.size,
      sizeVram: m.size_vram,
      expiresAt: m.expires_at,
    }));
  } catch {
    return [];
  }
}

/**
 * Instruct Ollama to pull/install a model via Studio streaming proxy (`/api/ollama/pull`).
 */
export async function pullOllamaModel(
  baseUrl: string,
  model: string,
  onProgress: (p: OllamaPullProgress) => void,
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch('/api/ollama/pull', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      baseUrl: normalizeOllamaBaseUrl(baseUrl),
      model: model.trim(),
    }),
    signal,
  });

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Pull request failed (${res.status}).`);
  }

  if (!res.body) {
    onProgress({ status: 'success', percent: 100 });
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const evt = JSON.parse(trimmed) as {
          status?: string;
          digest?: string;
          total?: number;
          completed?: number;
          error?: string;
        };
        if (evt.error) {
          throw new Error(evt.error);
        }
        const percent =
          typeof evt.total === 'number' && evt.total > 0 && typeof evt.completed === 'number'
            ? Math.min(100, Math.round((evt.completed / evt.total) * 100))
            : evt.status === 'success'
              ? 100
              : undefined;
        onProgress({
          status: evt.status || 'pulling',
          digest: evt.digest,
          total: evt.total,
          completed: evt.completed,
          percent,
        });
      } catch (err) {
        if (err instanceof Error && !(err instanceof SyntaxError)) {
          throw err;
        }
      }
    }
  }
}

/** Delete a local model via Studio proxy (`/api/ollama/model`). */
export async function deleteOllamaModel(baseUrl: string, model: string): Promise<void> {
  const res = await fetch('/api/ollama/model', {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      baseUrl: normalizeOllamaBaseUrl(baseUrl),
      model: model.trim(),
    }),
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errBody.error || `Delete failed (${res.status}).`);
  }
}

export function formatModelSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  const gb = bytes / 1024 ** 3;
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / 1024 ** 2;
  return `${mb.toFixed(0)} MB`;
}
