/**
 * Shared configuration, URL/tag validation, hardware detection, and Ollama helpers.
 */
import { execFileSync } from 'child_process';
import os from 'os';
import {
  MAX_THINKING_BUFFER_CHARS,
  extractChunkThinking,
  extractInlineThinkingFromText,
  type ThinkingCaptureStatus,
} from '../src/engine/thinking_extract';

export const PORT = Number(process.env.PORT || 3000);
export const OLLAMA_BASE = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');
export const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3.2';

const BLOCKED_METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  '100.100.100.200',
  'fd00:ec2::254',
  '[fd00:ec2::254]',
]);

export function parseSafeOllamaBase(raw: unknown): string | null {
  if (raw === undefined || raw === null) return OLLAMA_BASE;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return OLLAMA_BASE;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.search || parsed.hash) return null;
  const host = parsed.hostname.toLowerCase();
  if (!host) return null;
  if (BLOCKED_METADATA_HOSTS.has(host) || host.startsWith('169.254.')) return null;
  const cleanPath = parsed.pathname.replace(/\/+$/, '');
  return `${parsed.protocol}//${parsed.host}${cleanPath}`;
}

export function isValidModelTag(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const s = raw.trim();
  if (!s || s.includes('..')) return false;
  return /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(s);
}

export interface DetectedHardware {
  label: string;
  cpuSummary: string;
  systemRamGb: number;
  vramGb: number;
  unifiedMemory: boolean;
  gpuName: string;
  platform: string;
  arch: string;
  gpuDetected: boolean;
}

export function detectHostHardware(): DetectedHardware {
  const cpus = os.cpus();
  const cpuModel = (cpus[0]?.model || `${os.arch()} CPU`).trim().replace(/\s+/g, ' ');
  const coreCount = cpus.length || 1;
  const totalRamGb = Math.max(1, Math.round(os.totalmem() / 1024 ** 3));
  const platform = os.platform();
  const arch = os.arch();
  const isAppleSilicon = platform === 'darwin' && arch === 'arm64';

  let gpuName = isAppleSilicon ? 'Apple Silicon Unified GPU' : 'None detected (CPU / unknown GPU)';
  let vramGb = isAppleSilicon ? totalRamGb : 0;
  let gpuDetected = isAppleSilicon;

  if (!isAppleSilicon) {
    try {
      const out = execFileSync(
        'nvidia-smi',
        ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits'],
        { timeout: 2000, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
      ).trim();
      const firstLine = out.split(/\r?\n/)[0]?.trim() || '';
      if (firstLine) {
        const parts = firstLine.split(',');
        const name = parts[0]?.trim() || 'NVIDIA GPU';
        const memMib = Number(parts[1]?.trim() || 0);
        gpuName = name;
        vramGb = memMib > 0 ? Math.max(1, Math.round(memMib / 1024)) : 0;
        gpuDetected = true;
      }
    } catch {
      /* nvidia-smi absent or unavailable in container — non-fatal */
    }
  }

  const label = isAppleSilicon
    ? `Detected · ${cpuModel} · ${totalRamGb}GB Unified`
    : gpuDetected && vramGb > 0
      ? `Detected · ${totalRamGb}GB RAM · ${gpuName}`
      : `Detected · ${coreCount}C · ${totalRamGb}GB RAM`;

  return {
    label,
    cpuSummary: `${cpuModel} (${coreCount} threads, ${arch})`,
    systemRamGb: totalRamGb,
    vramGb,
    unifiedMemory: isAppleSilicon,
    gpuName,
    platform,
    arch,
    gpuDetected,
  };
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeBase64Image(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^data:image\/(?:png|jpeg|webp);base64,/i, '');
  if (!cleaned || cleaned.length > 2_800_000) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) return null;
  return cleaned;
}

export async function ollamaAvailable(base = OLLAMA_BASE): Promise<boolean> {
  try {
    // Short probe only — does not constrain generation.
    const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Local models often emit prose, fences, or trailing commentary even with format:json.
 * Peel layers until a parseable object/array remains.
 */
export function extractJson(text: string): unknown {
  let candidate = extractInlineThinkingFromText(text).content.trim();
  if (!candidate) throw new Error('Empty model output.');

  const fenceMatch = candidate.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (fenceMatch) candidate = fenceMatch[1].trim();

  candidate = candidate.replace(/^(?:here(?:'s| is)|output|result|json)\s*[:\-]?\s*/i, '');

  try {
    return JSON.parse(candidate);
  } catch {
    /* fall through */
  }

  const startObj = candidate.indexOf('{');
  const startArr = candidate.indexOf('[');
  let start = -1;
  if (startObj >= 0 && (startArr < 0 || startObj < startArr)) start = startObj;
  else if (startArr >= 0) start = startArr;
  if (start < 0) throw new Error('No JSON object/array found in model output.');

  const slice = candidate.slice(start);
  const open = slice[0];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inStr = false;
  let esc = false;
  let end = -1;
  for (let i = 0; i < slice.length; i++) {
    const ch = slice[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      continue;
    }
    if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }

  const attempts: string[] = [];
  if (end > 0) attempts.push(slice.slice(0, end));
  attempts.push(slice);
  for (let len = slice.length; len > 1; len--) {
    attempts.push(slice.slice(0, len));
  }

  let lastErr: unknown;
  const seen = new Set<string>();
  for (const a of attempts) {
    if (seen.has(a)) continue;
    seen.add(a);
    try {
      return JSON.parse(a);
    } catch (e) {
      lastErr = e;
    }
  }

  for (const a of attempts.slice(0, 3)) {
    const repaired = a.replace(/,\s*([}\]])/g, '$1').replace(/'/g, '"');
    try {
      return JSON.parse(repaired);
    } catch (e) {
      lastErr = e;
    }
  }

  const hint = lastErr instanceof Error ? lastErr.message : String(lastErr);
  throw new Error(`Failed to parse JSON from model output (${hint}).`);
}

export interface OllamaCallResult {
  text: string;
  thinking: string;
  thinkingStatus: ThinkingCaptureStatus;
}

/**
 * Local generation with universal thinking-buffer support and graceful fallback
 * for Ollama models that reject `think: true` or emit inline `<think>` tags.
 */
export async function callOllamaWithThinking(
  system: string,
  user: string,
  opts?: {
    base?: string;
    model?: string;
    keepAlive?: string;
    numPredict?: number;
    enableThinking?: boolean;
  }
): Promise<OllamaCallResult> {
  const base = (opts?.base || OLLAMA_BASE).replace(/\/$/, '');
  const model = (opts?.model || OLLAMA_MODEL).trim() || OLLAMA_MODEL;
  const numPredict = opts?.numPredict ?? Number(process.env.OLLAMA_NUM_PREDICT || 4096);
  const keepAlive = opts?.keepAlive || process.env.OLLAMA_KEEP_ALIVE || '24h';
  const wantThinking = opts?.enableThinking !== false;

  const postChat = (withThink: boolean) => {
    const bodyObj: Record<string, unknown> = {
      model,
      stream: false,
      format: 'json',
      keep_alive: keepAlive,
      options: {
        temperature: 0.2,
        num_predict: Number.isFinite(numPredict) && numPredict > 0 ? numPredict : 4096,
      },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    };
    if (withThink) {
      bodyObj.think = true;
    }
    return fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyObj),
    });
  };

  let usedThinkFallback = false;
  let res = await postChat(wantThinking);
  if (!res.ok && wantThinking && res.status === 400) {
    const errText = await res.text().catch(() => '');
    if (/think/i.test(errText)) {
      usedThinkFallback = true;
      res = await postChat(false);
    } else {
      throw Object.assign(new Error(`Ollama error ${res.status}: ${errText.slice(0, 300)}`), {
        status: res.status,
      });
    }
  }

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw Object.assign(new Error(`Ollama error ${res.status}: ${body.slice(0, 300)}`), {
      status: res.status >= 400 && res.status < 600 ? res.status : 502,
    });
  }

  const payload = (await res.json()) as {
    message?: { content?: string; thinking?: string; reasoning?: string; reasoning_content?: string };
    response?: string;
    thinking?: string;
  };
  const nativeThinking = extractChunkThinking(payload);
  const rawContent = payload.message?.content ?? payload.response ?? '';
  const inlineParsed = extractInlineThinkingFromText(rawContent);
  const combinedThinking = [nativeThinking, inlineParsed.thinking]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, MAX_THINKING_BUFFER_CHARS);
  const text = inlineParsed.content || rawContent;

  if (!text.trim()) {
    throw Object.assign(new Error('Ollama returned an empty response.'), { status: 502 });
  }

  const thinkingStatus: ThinkingCaptureStatus = !wantThinking
    ? 'disabled'
    : nativeThinking
      ? 'native'
      : inlineParsed.foundInlineTag
        ? 'inline_tag'
        : usedThinkFallback
          ? 'unsupported_fallback'
          : 'not_emitted';

  return {
    text,
    thinking: combinedThinking,
    thinkingStatus,
  };
}

/**
 * Local generation: wall-clock time is free.
 * No AbortSignal / fetch timeout — leave for the night, return to finished work.
 */
export async function callOllama(
  system: string,
  user: string,
  opts?: { base?: string; model?: string; keepAlive?: string; numPredict?: number }
): Promise<string> {
  const res = await callOllamaWithThinking(system, user, opts);
  return res.text;
}
