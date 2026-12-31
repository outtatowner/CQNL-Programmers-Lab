/**
 * Pure release provenance & verification helpers for CQNL Concept Lab:
 *   - NIP-94 (kind:1063) unsigned event builder & validator (x/ox parity, lowercase m, size, imeta)
 *   - Offline BIP-340 signing policy & nsec/secret scanner
 *   - Embedded cqnl_vm_esp32_shim/ SHA-256 deduplication against slice-manifest.json
 *   - llms.txt Markdown structure validator (single H1, blockquote, H2 sections, honest crawler note)
 */

export interface Nip94ArtifactInput {
  url: string;
  relativePath: string;
  mimeType: string;
  size: number;
  sha256Served: string;
  sha256Original?: string;
  alt?: string;
}

export interface Nip94EventTemplate {
  kind: 1063;
  unsigned: true;
  signingPolicy: 'offline_bip340_only';
  created_at: number;
  content: string;
  relativePath: string;
  tags: string[][];
  imeta: string[];
}

export interface Nip94ValidationResult {
  ok: boolean;
  errors: string[];
}

export interface ManifestFixtureEntry {
  id: string;
  path: string;
  role: string;
  testRef: string;
  sha256: string;
}

export type ShimDedupStatus = 'duplicate_canonical' | 'modified_mismatch' | 'unlisted';

export interface ShimDedupFinding {
  path: string;
  sha256: string;
  canonicalSha256: string | null;
  status: ShimDedupStatus;
  detail: string;
}

export interface LlmsTxtValidationResult {
  ok: boolean;
  h1Count: number;
  hasBlockquote: boolean;
  h2Count: number;
  linkCount: number;
  hasHonestCrawlerNote: boolean;
  errors: string[];
}

const SHA256_HEX_RE = /^[0-9a-f]{64}$/;
const SIGNING_SECRET_PATTERNS: ReadonlyArray<{ label: string; re: RegExp }> = [
  { label: 'bech32_nsec', re: /\bnsec1[023456789acdefghjklmnpqrstuvwxyz]{20,}\b/i },
  { label: 'nostr_nsec_assignment', re: /\bNOSTR_(?:NSEC|PRIVATE_KEY|PRIVKEY|SECRET)\s*[:=]\s*['"]?[A-Za-z0-9_]{16,}/i },
];

/** Normalizes a MIME type to lowercase without optional charset parameters for NIP-94 `m` tags. */
export function normalizeLowercaseMime(raw: string): string {
  return raw.split(';')[0].trim().toLowerCase();
}

/** Builds an unsigned NIP-94 (kind:1063) file-metadata event template with aligned `imeta` tags. */
export function buildNip94EventTemplate(
  input: Nip94ArtifactInput,
  createdAtSec = Math.floor(Date.now() / 1000)
): Nip94EventTemplate {
  const m = normalizeLowercaseMime(input.mimeType);
  const x = input.sha256Served.trim().toLowerCase();
  const ox = (input.sha256Original ?? input.sha256Served).trim().toLowerCase();
  const sizeStr = String(Math.max(0, Math.floor(input.size)));
  const url = input.url.trim();

  const tags: string[][] = [
    ['url', url],
    ['m', m],
    ['x', x],
    ['ox', ox],
    ['size', sizeStr],
  ];
  if (input.alt?.trim()) {
    tags.push(['alt', input.alt.trim()]);
  }

  const imeta: string[] = [
    'imeta',
    `url ${url}`,
    `m ${m}`,
    `x ${x}`,
    `ox ${ox}`,
    `size ${sizeStr}`,
  ];
  if (input.alt?.trim()) {
    imeta.push(`alt ${input.alt.trim()}`);
  }

  return {
    kind: 1063,
    unsigned: true,
    signingPolicy: 'offline_bip340_only',
    created_at: createdAtSec,
    content: input.alt?.trim() || input.relativePath,
    relativePath: input.relativePath,
    tags,
    imeta,
  };
}

function getTagValue(tags: string[][], name: string): string | undefined {
  const row = tags.find((t) => Array.isArray(t) && t[0] === name);
  return row?.[1];
}

function parseImetaMap(imeta: string[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (let i = 1; i < imeta.length; i += 1) {
    const entry = imeta[i];
    const sp = entry.indexOf(' ');
    if (sp > 0) {
      map[entry.slice(0, sp)] = entry.slice(sp + 1);
    }
  }
  return map;
}

/**
 * Validates a NIP-94 (kind:1063) template:
 *   - unsigned offline-signing only (no `sig`, no `nsec`)
 *   - exact `url`, strictly lowercase `m`, integer `size > 0`
 *   - `x` === `ox` (and equals expected disk SHA-256 when provided)
 *   - `imeta` fields exactly aligned with tags
 */
export function validateNip94Event(
  event: Record<string, unknown>,
  expectedSha256?: string
): Nip94ValidationResult {
  const errors: string[] = [];

  if (event.kind !== 1063) {
    errors.push(`Expected kind 1063, got ${String(event.kind)}.`);
  }
  if (event.unsigned !== true || 'sig' in event || 'nsec' in event) {
    errors.push('Event template must stay unsigned (offline BIP-340 signing only; no sig/nsec).');
  }
  if (event.signingPolicy !== 'offline_bip340_only') {
    errors.push('signingPolicy must be "offline_bip340_only".');
  }

  const tags = Array.isArray(event.tags) ? (event.tags as string[][]) : [];
  const url = getTagValue(tags, 'url') ?? '';
  const m = getTagValue(tags, 'm') ?? '';
  const x = getTagValue(tags, 'x') ?? '';
  const ox = getTagValue(tags, 'ox') ?? '';
  const size = getTagValue(tags, 'size') ?? '';

  if (!url) errors.push('Missing url tag.');
  if (!m) {
    errors.push('Missing m (MIME type) tag.');
  } else if (m !== m.toLowerCase()) {
    errors.push(`MIME type tag m must be lowercase, got "${m}".`);
  }
  if (!SHA256_HEX_RE.test(x)) errors.push(`Invalid x SHA-256 digest: "${x}".`);
  if (!SHA256_HEX_RE.test(ox)) errors.push(`Invalid ox SHA-256 digest: "${ox}".`);
  if (x && ox && x !== ox) errors.push(`x/ox digest mismatch: x=${x} ox=${ox}.`);
  if (expectedSha256 && x !== expectedSha256.toLowerCase()) {
    errors.push(`x digest (${x}) does not match expected artifact SHA-256 (${expectedSha256}).`);
  }
  if (!/^[1-9][0-9]*$/.test(size)) errors.push(`Invalid byte size tag: "${size}".`);

  // Verify imeta alignment
  const imeta = Array.isArray(event.imeta) ? (event.imeta as string[]) : null;
  if (!imeta || imeta[0] !== 'imeta') {
    errors.push('Missing aligned imeta tag array.');
  } else {
    const imap = parseImetaMap(imeta);
    if (imap.url !== url) errors.push(`imeta url (${imap.url}) != tag url (${url}).`);
    if (imap.m !== m) errors.push(`imeta m (${imap.m}) != tag m (${m}).`);
    if (imap.x !== x) errors.push(`imeta x (${imap.x}) != tag x (${x}).`);
    if (imap.ox !== ox) errors.push(`imeta ox (${imap.ox}) != tag ox (${ox}).`);
    if (imap.size !== size) errors.push(`imeta size (${imap.size}) != tag size (${size}).`);
  }

  return { ok: errors.length === 0, errors };
}

/** Scans text for accidental Nostr private signing keys (`nsec1...` or private key assignments). */
export function detectSigningSecrets(text: string): string[] {
  const hits: string[] = [];
  for (const { label, re } of SIGNING_SECRET_PATTERNS) {
    if (re.test(text)) hits.push(label);
  }
  return hits;
}

/**
 * Deduplicates embedded copies of `cqnl_vm_esp32_shim/*` against the canonical
 * SHA-256 fixture entries in `slice-manifest.json`.
 */
export function verifyShimDeduplication(
  candidateFiles: ReadonlyArray<{ path: string; sha256: string }>,
  canonicalFixtures: ReadonlyArray<ManifestFixtureEntry>
): ShimDedupFinding[] {
  const canonicalByRel = new Map<string, string>();
  for (const fx of canonicalFixtures) {
    if (fx.path.startsWith('cqnl_vm_esp32_shim/')) {
      canonicalByRel.set(fx.path, fx.sha256.toLowerCase());
    }
  }

  const findings: ShimDedupFinding[] = [];
  for (const cand of candidateFiles) {
    const markerIdx = cand.path.indexOf('cqnl_vm_esp32_shim/');
    if (markerIdx < 0) continue;
    const normalizedRel = cand.path.slice(markerIdx);
    const canonicalSha = canonicalByRel.get(normalizedRel) ?? null;
    const digest = cand.sha256.toLowerCase();

    if (!canonicalSha) {
      findings.push({
        path: cand.path,
        sha256: digest,
        canonicalSha256: null,
        status: 'unlisted',
        detail: `No canonical entry in slice-manifest.json for ${normalizedRel}.`,
      });
    } else if (digest === canonicalSha) {
      findings.push({
        path: cand.path,
        sha256: digest,
        canonicalSha256: canonicalSha,
        status: 'duplicate_canonical',
        detail: `Matches canonical ${normalizedRel} — do not count as independent proof.`,
      });
    } else {
      findings.push({
        path: cand.path,
        sha256: digest,
        canonicalSha256: canonicalSha,
        status: 'modified_mismatch',
        detail: `SHA-256 diverges from canonical ${normalizedRel} in slice-manifest.json.`,
      });
    }
  }
  return findings;
}

/** Validates `public/llms.txt` structure (single H1, blockquote summary, H2 sections, links, honest crawler note). */
export function validateLlmsTxtStructure(markdown: string): LlmsTxtValidationResult {
  const lines = markdown.split(/\r?\n/);
  const h1Count = lines.filter((l) => /^# [^#]/.test(l)).length;
  const h2Count = lines.filter((l) => /^## [^#]/.test(l)).length;
  const hasBlockquote = lines.some((l) => /^>\s+\S+/.test(l));
  const linkMatches = markdown.match(/\[[^\]]+\]\([^)]+\)/g) ?? [];
  const hasHonestCrawlerNote = /inference-time discovery/i.test(markdown) && /does not force/i.test(markdown);

  const errors: string[] = [];
  if (h1Count !== 1) errors.push(`Expected exactly 1 H1 heading, found ${h1Count}.`);
  if (!hasBlockquote) errors.push('Missing summary blockquote (> ...) under H1.');
  if (h2Count < 2) errors.push(`Expected at least 2 H2 sections, found ${h2Count}.`);
  if (linkMatches.length < 3) errors.push(`Expected concise Markdown links (>= 3), found ${linkMatches.length}.`);
  if (!hasHonestCrawlerNote) {
    errors.push('Missing honest crawler expectation note (inference-time discovery; does not force indexing).');
  }

  return {
    ok: errors.length === 0,
    h1Count,
    hasBlockquote,
    h2Count,
    linkCount: linkMatches.length,
    hasHonestCrawlerNote,
    errors,
  };
}
