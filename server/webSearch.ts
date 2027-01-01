/**
 * Safe Server-Side Web Search Grounding for Capable Team Members.
 *
 * Security invariants:
 *   - Queries ONLY hardcoded HTTPS allowlisted search APIs (DuckDuckGo Instant
 *     Answer / Lite & Wikipedia API). Never fetches arbitrary user URLs (no SSRF).
 *   - Sanitizes & bounds query length, enforces strict AbortSignal timeouts,
 *     and strips HTML tags into plain text before returning or injecting into prompts.
 *   - Fails gracefully when offline or rate-limited so local pipelines never stall.
 */

export interface WebSearchHit {
  title: string;
  url: string;
  snippet: string;
  source: 'duckduckgo' | 'wikipedia';
}

export interface WebSearchResponse {
  query: string;
  results: WebSearchHit[];
  source: string;
  elapsedMs: number;
  error?: string;
}

export const WEB_SEARCH_QUERY_MAX_CHARS = 180;
export const WEB_SEARCH_MAX_RESULTS = 6;
export const WEB_SEARCH_DEFAULT_TIMEOUT_MS = 6500;

/**
 * Ollama function-calling tool definition exposed to tool-capable models when
 * a team member has Web Search enabled.
 */
export const OLLAMA_WEB_SEARCH_TOOL = {
  type: 'function',
  function: {
    name: 'web_search',
    description:
      'Search the web to refine technical definitions, ESP32/sensor/display datasheets, pinout constraints, protocol specifications, or Qt/C++17/Lisp/6NF domain concepts before producing your final JSON output.',
    parameters: {
      type: 'object',
      properties: {
        query: {
          type: 'string',
          description: 'Focused technical search query (max 180 characters).',
        },
      },
      required: ['query'],
    },
  },
} as const;

export function sanitizeSearchQuery(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.length > WEB_SEARCH_QUERY_MAX_CHARS
    ? cleaned.slice(0, WEB_SEARCH_QUERY_MAX_CHARS).trim()
    : cleaned;
}

export function isSafeHttpUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 512) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function stripHtmlToPlainText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Derives 1 focused technical research query from the pipeline stage, prompt,
 * and hardware context for pre-flight grounding when the model does not support
 * native tool calling or skips calling `web_search`.
 */
export function buildStageResearchQuery(
  mode: string,
  prompt: string,
  ctx: Record<string, unknown>
): string {
  const chip = typeof ctx.chip === 'string' && ctx.chip.trim() ? ctx.chip.replace(/_/g, '-') : 'ESP32-S3';
  const appName = typeof ctx.appName === 'string' ? ctx.appName.trim() : '';
  const cleanPrompt = sanitizeSearchQuery(prompt)
    .replace(/["'()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Pick high-signal hardware/sensor/domain keywords if present
  const hwTokens = cleanPrompt.match(
    /\b(?:ESP32[-_ ]?(?:P4|S3|C6|C3)|N16R8|N32R16V|BME280|BMP280|DHT22|DHT11|SHT31|SHT40|DS18B20|SGP30|ENS160|CCS811|MPU6050|VL53L0X|ST7789|GC9A01|ILI9341|SSD1306|MIPI[- ]?DSI|MIPI[- ]?CSI|H\.?264|Q16\.16|6NF|Qt|RISC-V|I2C|SPI|PID|PWM|thermostat|oscilloscope|rotary|ultrasonic|HC-SR04)\b/gi
  );
  const uniqueHw = Array.from(new Set((hwTokens ?? []).map((t) => t.trim()))).slice(0, 4);

  if (mode === 'edge_compute_architect') {
    return sanitizeSearchQuery(`${chip} ${uniqueHw.join(' ')} PSRAM dual core architecture specifications`);
  }
  if (mode === 'multimedia_architect') {
    return sanitizeSearchQuery(`${chip} ${uniqueHw.join(' ')} display framebuffer DMA codec specification`);
  }
  if (mode === 'ui_synthesize' || mode === 'ux_pre_layout') {
    const subject = uniqueHw.length > 0 ? uniqueHw.join(' ') : appName || cleanPrompt.slice(0, 70);
    return sanitizeSearchQuery(`${chip} ${subject} embedded UI sensor pinout layout`);
  }
  if (mode === 'logic_synthesize' || mode === 'lisp_loop' || mode === 'handler') {
    const subject = uniqueHw.length > 0 ? uniqueHw.join(' ') : appName || cleanPrompt.slice(0, 70);
    return sanitizeSearchQuery(`${subject} deterministic state machine fixed point Q16 control algorithm`);
  }
  if (mode === 'data_synthesize' || mode === '6nf') {
    return sanitizeSearchQuery(`Sixth normal form 6NF atomic tuple embedded NVS persistence ${appName}`.trim());
  }
  // uml_draft, uml_critique, spec_review, idea
  const coreTopic = uniqueHw.length > 0
    ? `${chip} ${uniqueHw.join(' ')} specification`
    : `${chip} ${appName || cleanPrompt.slice(0, 85)} embedded specification`;
  return sanitizeSearchQuery(coreTopic);
}

async function queryDuckDuckGoInstant(
  query: string,
  maxResults: number,
  timeoutMs: number
): Promise<WebSearchHit[]> {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CQNL-Programmers-Lab/0.1 (local-research-grounding)' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    Heading?: string;
    AbstractText?: string;
    AbstractURL?: string;
    RelatedTopics?: Array<{
      Text?: string;
      FirstURL?: string;
      Topics?: Array<{ Text?: string; FirstURL?: string }>;
    }>;
  };
  const hits: WebSearchHit[] = [];
  if (data.AbstractText && isSafeHttpUrl(data.AbstractURL)) {
    hits.push({
      title: stripHtmlToPlainText(data.Heading || query).slice(0, 120),
      url: data.AbstractURL,
      snippet: stripHtmlToPlainText(data.AbstractText).slice(0, 320),
      source: 'duckduckgo',
    });
  }
  const topics = Array.isArray(data.RelatedTopics) ? data.RelatedTopics : [];
  for (const t of topics) {
    if (hits.length >= maxResults) break;
    if (t.Text && isSafeHttpUrl(t.FirstURL)) {
      const clean = stripHtmlToPlainText(t.Text);
      hits.push({
        title: clean.split(' - ')[0]?.slice(0, 100) || query,
        url: t.FirstURL,
        snippet: clean.slice(0, 280),
        source: 'duckduckgo',
      });
    } else if (Array.isArray(t.Topics)) {
      for (const sub of t.Topics) {
        if (hits.length >= maxResults) break;
        if (sub.Text && isSafeHttpUrl(sub.FirstURL)) {
          const clean = stripHtmlToPlainText(sub.Text);
          hits.push({
            title: clean.split(' - ')[0]?.slice(0, 100) || query,
            url: sub.FirstURL,
            snippet: clean.slice(0, 280),
            source: 'duckduckgo',
          });
        }
      }
    }
  }
  return hits;
}

async function queryWikipediaSearch(
  query: string,
  maxResults: number,
  timeoutMs: number
): Promise<WebSearchHit[]> {
  const url =
    `https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&utf8=1&srlimit=${Math.min(maxResults, 4)}&srsearch=${encodeURIComponent(query)}`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'CQNL-Programmers-Lab/0.1 (local-research-grounding)' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) return [];
  const data = (await res.json()) as {
    query?: { search?: Array<{ title?: string; snippet?: string; pageid?: number }> };
  };
  const items = Array.isArray(data.query?.search) ? data.query!.search! : [];
  const hits: WebSearchHit[] = [];
  for (const item of items) {
    if (hits.length >= maxResults) break;
    const title = stripHtmlToPlainText(item.title ?? '');
    const snippet = stripHtmlToPlainText(item.snippet ?? '');
    if (!title || !snippet) continue;
    const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/\s+/g, '_'))}`;
    hits.push({
      title: title.slice(0, 120),
      url: pageUrl,
      snippet: snippet.slice(0, 280),
      source: 'wikipedia',
    });
  }
  return hits;
}

/**
 * Executes a bounded, allowlisted web search across DuckDuckGo Instant Answer
 * and Wikipedia API, deduplicating hits and never throwing on offline containers.
 */
export async function performSafeWebSearch(
  rawQuery: unknown,
  opts?: { maxResults?: number; timeoutMs?: number }
): Promise<WebSearchResponse> {
  const t0 = Date.now();
  const query = sanitizeSearchQuery(rawQuery);
  const maxResults = Math.max(1, Math.min(WEB_SEARCH_MAX_RESULTS, opts?.maxResults ?? 4));
  const timeoutMs = Math.max(1000, Math.min(12000, opts?.timeoutMs ?? WEB_SEARCH_DEFAULT_TIMEOUT_MS));

  if (!query) {
    return {
      query: '',
      results: [],
      source: 'none',
      elapsedMs: Date.now() - t0,
      error: 'Empty search query.',
    };
  }

  const hits: WebSearchHit[] = [];
  const errors: string[] = [];
  const sources: string[] = [];

  const [ddgRes, wikiRes] = await Promise.allSettled([
    queryDuckDuckGoInstant(query, maxResults, timeoutMs),
    queryWikipediaSearch(query, maxResults, timeoutMs),
  ]);

  if (ddgRes.status === 'fulfilled' && ddgRes.value.length > 0) {
    sources.push('duckduckgo');
    hits.push(...ddgRes.value);
  } else if (ddgRes.status === 'rejected') {
    errors.push(`ddg: ${ddgRes.reason instanceof Error ? ddgRes.reason.message : 'unavailable'}`);
  }

  if (wikiRes.status === 'fulfilled' && wikiRes.value.length > 0) {
    sources.push('wikipedia');
    hits.push(...wikiRes.value);
  } else if (wikiRes.status === 'rejected') {
    errors.push(`wiki: ${wikiRes.reason instanceof Error ? wikiRes.reason.message : 'unavailable'}`);
  }

  // Deduplicate by normalized URL
  const seen = new Set<string>();
  const deduped: WebSearchHit[] = [];
  for (const h of hits) {
    if (!isSafeHttpUrl(h.url)) continue;
    const key = h.url.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(h);
    if (deduped.length >= maxResults) break;
  }

  return {
    query,
    results: deduped,
    source: sources.length > 0 ? sources.join('+') : 'offline_fallback',
    elapsedMs: Date.now() - t0,
    ...(deduped.length === 0 && errors.length > 0 ? { error: errors.join('; ').slice(0, 220) } : {}),
  };
}

export function formatWebSearchFindingsForPrompt(searches: ReadonlyArray<WebSearchResponse>): string {
  const blocks: string[] = [];
  for (const s of searches) {
    if (!s.results.length) continue;
    const lines = s.results.map(
      (r, idx) => `  [${idx + 1}] ${r.title} (${r.source}) — ${r.snippet} [ref: ${r.url}]`
    );
    blocks.push(`Query: "${s.query}"\n${lines.join('\n')}`);
  }
  if (blocks.length === 0) return '';
  return [
    '=== LIVE WEB RESEARCH FINDINGS (USE TO REFINE DEFINITIONS & SPECS) ===',
    ...blocks,
    '=== END LIVE WEB RESEARCH FINDINGS ===',
  ]
    .join('\n\n')
    .slice(0, 3200);
}
