/**
 * Studio-side Ollama model configuration (local only).
 * Persists in localStorage; server reads overrides via request body / headers.
 */

export interface OllamaStudioConfig {
  baseUrl: string;
  model: string;
  keepAlive: string;
  numPredict: number;
}

const STORAGE_KEY = 'cqnl_ollama_config_v1';

export const DEFAULT_OLLAMA_CONFIG: OllamaStudioConfig = {
  baseUrl: 'http://127.0.0.1:11434',
  model: 'qwen2.5-coder:7b',
  keepAlive: '24h',
  numPredict: 4096,
};

export function loadOllamaConfig(): OllamaStudioConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_OLLAMA_CONFIG };
    const parsed = JSON.parse(raw) as Partial<OllamaStudioConfig>;
    return {
      baseUrl: typeof parsed.baseUrl === 'string' && parsed.baseUrl.trim() ? parsed.baseUrl.trim() : DEFAULT_OLLAMA_CONFIG.baseUrl,
      model: typeof parsed.model === 'string' && parsed.model.trim() ? parsed.model.trim() : DEFAULT_OLLAMA_CONFIG.model,
      keepAlive: typeof parsed.keepAlive === 'string' && parsed.keepAlive.trim() ? parsed.keepAlive.trim() : DEFAULT_OLLAMA_CONFIG.keepAlive,
      numPredict:
        typeof parsed.numPredict === 'number' && parsed.numPredict > 0
          ? Math.floor(parsed.numPredict)
          : DEFAULT_OLLAMA_CONFIG.numPredict,
    };
  } catch {
    return { ...DEFAULT_OLLAMA_CONFIG };
  }
}

export function saveOllamaConfig(cfg: OllamaStudioConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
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

export interface OllamaHealth {
  ok: boolean;
  aiConfigured: boolean;
  provider: string;
  model: string;
  base: string;
  models?: OllamaModelInfo[];
}

/** Probe Studio /api/health (server → Ollama). */
export async function fetchOllamaHealth(): Promise<OllamaHealth> {
  const res = await fetch('/api/health');
  const data = (await res.json().catch(() => ({}))) as OllamaHealth;
  return {
    ok: Boolean(data.ok),
    aiConfigured: Boolean(data.aiConfigured),
    provider: data.provider ?? 'ollama',
    model: data.model ?? '',
    base: data.base ?? '',
    models: Array.isArray(data.models) ? data.models : undefined,
  };
}

/** List models directly from Ollama (browser → baseUrl) when CORS allows; else use /api/ollama/tags. */
export async function listOllamaModels(baseUrl?: string): Promise<OllamaModelInfo[]> {
  const base = (baseUrl || loadOllamaConfig().baseUrl).replace(/\/$/, '');
  // Prefer Studio proxy (avoids CORS)
  try {
    const res = await fetch(`/api/ollama/tags?base=${encodeURIComponent(base)}`);
    if (res.ok) {
      const data = (await res.json()) as { models?: Array<{ name: string; size?: number; modified_at?: string; digest?: string }> };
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

export function formatModelSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  const gb = bytes / (1024 ** 3);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 ** 2);
  return `${mb.toFixed(0)} MB`;
}
