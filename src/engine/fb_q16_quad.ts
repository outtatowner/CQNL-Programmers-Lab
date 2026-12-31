/**
 * Q16_16_QUAD_PIXEL — 4-pixel macro-block packed into a single 32-bit Q16.16 word.
 *
 * Bit layout (unsigned view for shifts/math to avoid bit-31 sign corruption):
 *   Bits 31-24 : Integer MSB  -> Pixel 0 (Top-Left / Span[0])
 *   Bits 23-16 : Integer LSB  -> Pixel 1 (Top-Right / Span[1])
 *   Bits 15-8  : Frac MSB     -> Pixel 2 (Bottom-Left / Span[2])
 *   Bits  7-0  : Frac LSB     -> Pixel 3 (Bottom-Right / Span[3])
 *
 * Supports RGB332, Y8 (grayscale), and 8-bit Palette Index encodings across
 * either 2x2 tiles (spatial locality) or 1x4 horizontal spans (scanline blit),
 * plus bidirectional image <-> executable direct-blit packing.
 */

export type QuadPixelColorFormat = 'rgb332' | 'y8' | 'palette';
export type QuadPixelPackingMode = '2x2' | '1x4';

export const QUAD_EXEC_MAGIC = 0x51313642; // ASCII 'Q16B'
export const QUAD_EXEC_HEADER_BYTES = 12; // [magic u32][length u32][crc32 u32]

export interface QuadPixelFb0Geometry {
  linearWidth: number;
  linearHeight: number;
  /** /dev/fb0 ARGB8888 width when memcpy-ing packed Q16.16 words directly (1/4 width). */
  argbPackedWidth: number;
  argbPackedHeight: number;
  linearBytesRgb332: number;
  linearBytesArgb8888: number;
  packedQ16Words: number;
  packedQ16Bytes: number;
  bandwidthReductionVsArgb: number;
  packing: QuadPixelPackingMode;
}

export interface QuadPixelEncodeResult {
  words: Int32Array;
  width: number;
  height: number;
  format: QuadPixelColorFormat;
  packing: QuadPixelPackingMode;
  negativeWordCount: number;
  geometry: QuadPixelFb0Geometry;
}

export interface QuadExecEncodeResult {
  words: Int32Array;
  width: number;
  height: number;
  packing: QuadPixelPackingMode;
  format: QuadPixelColorFormat;
  exactByteLength: number;
  capacityBytes: number;
  truncated: boolean;
  crc32Hex: string;
  negativeWordCount: number;
  geometry: QuadPixelFb0Geometry;
  rgbaPreview: Uint8ClampedArray;
}

export interface QuadExecDecodeResult {
  ok: boolean;
  bytes: Uint8Array;
  byteLength: number;
  expectedCrcHex: string;
  actualCrcHex: string;
  crcMatch: boolean;
  negativeWordCount: number;
  error?: string;
}

export interface QuadExecRoundTripReport {
  ok: boolean;
  bitExact: boolean;
  inputBytes: number;
  recoveredBytes: number;
  capacityBytes: number;
  packedWords: number;
  negativeWordCount: number;
  crc32Hex: string;
  recoveredCrcHex: string;
  packing: QuadPixelPackingMode;
  format: QuadPixelColorFormat;
  words: Int32Array;
  rgbaPreview: Uint8ClampedArray;
  sampleRows: string[];
  error?: string;
}

export interface QuadRawScanoutImage {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
}

export interface QuadQ16SummaryMeta {
  packing: QuadPixelPackingMode;
  format: QuadPixelColorFormat;
  geometry: QuadPixelFb0Geometry;
  negativeWordCount: number;
  quadHexRows: string[];
}

export interface QuadShiftSafetyCheck {
  rawQuadUnsigned: number;
  signBitSet: boolean;
  signedArithmeticShift8: number;
  unsignedSafeShift8: number;
  shiftCorruptedWhenSigned: boolean;
  scaledProductQ16Unsigned: number;
}

/**
 * Deterministic 256-entry RGB palette distinct from direct RGB332:
 *   0..215   : 6x6x6 perceptual color cube (uniform channel steps 0..255)
 *   216..239 : 24-step smooth grayscale ramp
 *   240..255 : 16 high-contrast embedded status/HUD accents
 */
const PALETTE_ACCENTS: ReadonlyArray<readonly [number, number, number]> = [
  [5, 11, 20],
  [15, 23, 42],
  [56, 189, 248],
  [14, 165, 233],
  [16, 185, 129],
  [52, 211, 153],
  [245, 158, 11],
  [251, 191, 36],
  [244, 63, 94],
  [251, 113, 133],
  [139, 92, 246],
  [167, 139, 250],
  [165, 243, 252],
  [186, 230, 253],
  [226, 232, 240],
  [255, 255, 255],
];

export const Q16_DEFAULT_PALETTE: ReadonlyArray<readonly [number, number, number]> = (() => {
  const pal: Array<readonly [number, number, number]> = [];
  for (let r = 0; r < 6; r += 1) {
    for (let g = 0; g < 6; g += 1) {
      for (let b = 0; b < 6; b += 1) {
        pal.push([Math.round((r * 255) / 5), Math.round((g * 255) / 5), Math.round((b * 255) / 5)]);
      }
    }
  }
  for (let i = 0; i < 24; i += 1) {
    const v = Math.round((i * 255) / 23);
    pal.push([v, v, v]);
  }
  for (const accent of PALETTE_ACCENTS) {
    pal.push(accent);
  }
  return pal;
})();

/** Standard IEEE 802.3 CRC-32 helper (self-contained to avoid circular engine imports). */
function crc32Bytes(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) {
    crc ^= data[i];
    for (let bit = 0; bit < 8; bit += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function hex32Upper(v: number): string {
  return `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

function hex16Upper(v: number): string {
  return `0x${(v & 0xffff).toString(16).toUpperCase().padStart(4, '0')}`;
}

function hex8Upper(v: number): string {
  return (v & 0xff).toString(16).toUpperCase().padStart(2, '0');
}

/** Pack four 8-bit pixels into a single signed 32-bit Q16.16 word. */
export function packQuadQ16(p0: number, p1: number, p2: number, p3: number): number {
  const b0 = p0 & 0xff;
  const b1 = p1 & 0xff;
  const b2 = p2 & 0xff;
  const b3 = p3 & 0xff;
  return ((b0 << 24) | (b1 << 16) | (b2 << 8) | b3) | 0;
}

/** Unsigned-safe view preventing bit-31 sign-extension corruption when p0 >= 128. */
export function quadAsUint32(quad: number): number {
  return quad >>> 0;
}

/** Extract pixel 0..3 from a Q16.16 word using unsigned right-shift. */
export function unpackPixelQ16(quad: number, index: 0 | 1 | 2 | 3): number {
  const safe = quadAsUint32(quad);
  return (safe >>> ((3 - index) * 8)) & 0xff;
}

/** True when Pixel 0 has bit 7 set (>= 128), making signed int32 Q16.16 negative. */
export function hasQ16SignBitSet(quad: number): boolean {
  return (quad | 0) < 0;
}

/** Unsigned-safe logical right-shift on a whole packed Q16.16 macro-block word. */
export function shiftQuadRightUnsigned(quad: number, bits: number): number {
  const shift = Math.max(0, Math.min(31, Math.floor(bits)));
  return quadAsUint32(quad) >>> shift;
}

/**
 * Demonstrates why uint32_t casting is required before right-shifts or
 * fixed-point scaling on a Q16.16 quad-pixel word whose MSB pixel >= 128.
 */
export function fixedPointMulQuadSafe(
  quad: number,
  multiplierQ16: number
): QuadShiftSafetyCheck {
  const rawQuadUnsigned = quadAsUint32(quad);
  const signBitSet = hasQ16SignBitSet(quad);
  const signedArithmeticShift8 = ((quad | 0) >> 8) >>> 0;
  const unsignedSafeShift8 = rawQuadUnsigned >>> 8;
  const prod = (BigInt(rawQuadUnsigned) * BigInt(multiplierQ16 >>> 0)) >> 16n;
  return {
    rawQuadUnsigned,
    signBitSet,
    signedArithmeticShift8,
    unsignedSafeShift8,
    shiftCorruptedWhenSigned: signedArithmeticShift8 !== unsignedSafeShift8,
    scaledProductQ16Unsigned: Number(prod & 0xffffffffn) >>> 0,
  };
}

export function encodeRgbTo8Bit(
  r: number,
  g: number,
  b: number,
  format: QuadPixelColorFormat
): number {
  const rr = Math.max(0, Math.min(255, Math.round(r)));
  const gg = Math.max(0, Math.min(255, Math.round(g)));
  const bb = Math.max(0, Math.min(255, Math.round(b)));
  if (format === 'y8') {
    return (rr * 77 + gg * 150 + bb * 29) >>> 8;
  }
  if (format === 'palette') {
    // Fast 6x6x6 cube quantization unless an exact/near accent entry wins
    const ri = Math.round((rr * 5) / 255);
    const gi = Math.round((gg * 5) / 255);
    const bi = Math.round((bb * 5) / 255);
    let bestIdx = ri * 36 + gi * 6 + bi;
    const cube = Q16_DEFAULT_PALETTE[bestIdx];
    let bestDist =
      (rr - cube[0]) * (rr - cube[0]) +
      (gg - cube[1]) * (gg - cube[1]) +
      (bb - cube[2]) * (bb - cube[2]);

    // Check grayscale ramp (216..239) and HUD accents (240..255)
    for (let i = 216; i < Q16_DEFAULT_PALETTE.length; i += 1) {
      const c = Q16_DEFAULT_PALETTE[i];
      const d =
        (rr - c[0]) * (rr - c[0]) +
        (gg - c[1]) * (gg - c[1]) +
        (bb - c[2]) * (bb - c[2]);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx & 0xff;
  }
  // RGB332: R:3 G:3 B:2
  return (rr & 0xe0) | ((gg & 0xe0) >>> 3) | (bb >>> 6);
}

export function decode8BitToRgb(
  px: number,
  format: QuadPixelColorFormat
): [number, number, number] {
  const v = px & 0xff;
  if (format === 'y8') return [v, v, v];
  if (format === 'palette') {
    const c = Q16_DEFAULT_PALETTE[v];
    return [c[0], c[1], c[2]];
  }
  const r3 = (v >>> 5) & 0x07;
  const g3 = (v >>> 2) & 0x07;
  const b2 = v & 0x03;
  return [
    Math.round((r3 * 255) / 7),
    Math.round((g3 * 255) / 7),
    Math.round((b2 * 255) / 3),
  ];
}

export function computeFb0QuadGeometry(
  linearWidth: number,
  linearHeight: number,
  packing: QuadPixelPackingMode = '2x2'
): QuadPixelFb0Geometry {
  const w = Math.max(1, Math.floor(linearWidth));
  const h = Math.max(1, Math.floor(linearHeight));
  const totalPixels = w * h;
  const packedQ16Words =
    packing === '2x2'
      ? Math.ceil(w / 2) * Math.ceil(h / 2)
      : Math.ceil(w / 4) * h;
  const packedQ16Bytes = packedQ16Words * 4;
  const linearBytesArgb8888 = totalPixels * 4;
  return {
    linearWidth: w,
    linearHeight: h,
    argbPackedWidth: Math.ceil(w / 4),
    argbPackedHeight: h,
    linearBytesRgb332: totalPixels,
    linearBytesArgb8888,
    packedQ16Words,
    packedQ16Bytes,
    bandwidthReductionVsArgb: linearBytesArgb8888 / Math.max(1, packedQ16Bytes),
    packing,
  };
}

/**
 * Direct-blit RGBA image bytes into packed Q16.16 quad-pixel words.
 */
export function encodeRgbaToQuadQ16(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  format: QuadPixelColorFormat = 'rgb332',
  packing: QuadPixelPackingMode = '2x2'
): QuadPixelEncodeResult {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const sample = (x: number, y: number): number => {
    const cx = Math.min(w - 1, Math.max(0, x));
    const cy = Math.min(h - 1, Math.max(0, y));
    const off = (cy * w + cx) * 4;
    if (off + 2 >= rgba.length) return 0;
    return encodeRgbTo8Bit(rgba[off], rgba[off + 1], rgba[off + 2], format);
  };

  const geometry = computeFb0QuadGeometry(w, h, packing);
  const words = new Int32Array(geometry.packedQ16Words);
  let cursor = 0;
  let negativeWordCount = 0;

  if (packing === '2x2') {
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const word = packQuadQ16(
          sample(x, y),
          sample(x + 1, y),
          sample(x, y + 1),
          sample(x + 1, y + 1)
        );
        words[cursor++] = word;
        if (hasQ16SignBitSet(word)) negativeWordCount += 1;
      }
    }
  } else {
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 4) {
        const word = packQuadQ16(
          sample(x, y),
          sample(x + 1, y),
          sample(x + 2, y),
          sample(x + 3, y)
        );
        words[cursor++] = word;
        if (hasQ16SignBitSet(word)) negativeWordCount += 1;
      }
    }
  }

  return {
    words,
    width: w,
    height: h,
    format,
    packing,
    negativeWordCount,
    geometry,
  };
}

/**
 * Reverse-blit packed Q16.16 quad-pixel words back into linear RGBA bytes
 * (suitable for direct scanout or executable asset round-trip verification).
 */
export function decodeQuadQ16ToRgba(
  words: Int32Array,
  width: number,
  height: number,
  format: QuadPixelColorFormat = 'rgb332',
  packing: QuadPixelPackingMode = '2x2'
): Uint8ClampedArray {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const out = new Uint8ClampedArray(w * h * 4);
  const writePx = (x: number, y: number, px8: number) => {
    if (x >= w || y >= h) return;
    const [r, g, b] = decode8BitToRgb(px8, format);
    const off = (y * w + x) * 4;
    out[off] = r;
    out[off + 1] = g;
    out[off + 2] = b;
    out[off + 3] = 255;
  };

  let cursor = 0;
  if (packing === '2x2') {
    for (let y = 0; y < h; y += 2) {
      for (let x = 0; x < w; x += 2) {
        const word = words[cursor++] ?? 0;
        writePx(x, y, unpackPixelQ16(word, 0));
        writePx(x + 1, y, unpackPixelQ16(word, 1));
        writePx(x, y + 1, unpackPixelQ16(word, 2));
        writePx(x + 1, y + 1, unpackPixelQ16(word, 3));
      }
    }
  } else {
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 4) {
        const word = words[cursor++] ?? 0;
        writePx(x, y, unpackPixelQ16(word, 0));
        writePx(x + 1, y, unpackPixelQ16(word, 1));
        writePx(x + 2, y, unpackPixelQ16(word, 2));
        writePx(x + 3, y, unpackPixelQ16(word, 3));
      }
    }
  }

  return out;
}

/**
 * Visualizes the /dev/fb0 Horizontal Resolution Trick:
 * When ARGB8888 is configured at 1/4th horizontal width (e.g. 480x1080 instead of 1920x1080),
 * direct memcpy of packed Q16.16 words displays each 32-bit word as one wide pixel
 * with A=p0, R=p1, G=p2, B=p3. Composited over #05080F so alpha variation is visible.
 */
export function renderArgb8888RawScanoutRgba(
  words: Int32Array,
  linearWidth: number,
  linearHeight: number,
  packing: QuadPixelPackingMode = '2x2'
): QuadRawScanoutImage {
  const geom = computeFb0QuadGeometry(linearWidth, linearHeight, packing);
  const w = geom.argbPackedWidth;
  const h = geom.argbPackedHeight;
  const totalOut = w * h;
  const rgba = new Uint8ClampedArray(totalOut * 4);

  for (let i = 0; i < totalOut; i += 1) {
    const word = words[i] ?? 0;
    const p0 = unpackPixelQ16(word, 0); // A
    const p1 = unpackPixelQ16(word, 1); // R
    const p2 = unpackPixelQ16(word, 2); // G
    const p3 = unpackPixelQ16(word, 3); // B
    const alpha = p0 / 255;
    const invA = 1 - alpha;
    const off = i * 4;
    // Composite ARGB8888 word over dark framebuffer backing (5, 8, 15)
    rgba[off] = Math.round(p1 * alpha + 5 * invA);
    rgba[off + 1] = Math.round(p2 * alpha + 8 * invA);
    rgba[off + 2] = Math.round(p3 * alpha + 15 * invA);
    rgba[off + 3] = 255;
  }

  return { width: w, height: h, rgba };
}

/**
 * Direct-blits executable/VM bytecode bytes into a self-describing Q16.16 quad-pixel
 * framebuffer image:
 *   Word 0: QUAD_EXEC_MAGIC ('Q16B')
 *   Word 1: Exact payload byte length (uint32)
 *   Word 2: Payload IEEE CRC-32 (uint32)
 *   Word 3+: Raw executable bytes packed 4 per Q16.16 word (big-endian p0..p3)
 */
export function encodeExecutableToQuadQ16(
  bytes: Uint8Array,
  width: number,
  height: number,
  packing: QuadPixelPackingMode = '2x2',
  format: QuadPixelColorFormat = 'rgb332'
): QuadExecEncodeResult {
  const geometry = computeFb0QuadGeometry(width, height, packing);
  const words = new Int32Array(geometry.packedQ16Words);
  const capacityBytes = Math.max(0, geometry.packedQ16Words * 4 - QUAD_EXEC_HEADER_BYTES);
  const truncated = bytes.length > capacityBytes;
  const payload = truncated ? bytes.subarray(0, capacityBytes) : bytes;
  const crc = crc32Bytes(payload);
  const crc32Hex = hex32Upper(crc);

  const packU32 = (v: number): number =>
    packQuadQ16((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);

  let negativeWordCount = 0;
  const setWord = (idx: number, word: number) => {
    if (idx >= words.length) return;
    words[idx] = word;
    if (hasQ16SignBitSet(word)) negativeWordCount += 1;
  };

  if (words.length >= 3) {
    setWord(0, packU32(QUAD_EXEC_MAGIC));
    setWord(1, packU32(payload.length >>> 0));
    setWord(2, packU32(crc));
  }

  let wordIdx = 3;
  for (let off = 0; off < payload.length && wordIdx < words.length; off += 4) {
    const b0 = payload[off] ?? 0;
    const b1 = payload[off + 1] ?? 0;
    const b2 = payload[off + 2] ?? 0;
    const b3 = payload[off + 3] ?? 0;
    setWord(wordIdx, packQuadQ16(b0, b1, b2, b3));
    wordIdx += 1;
  }

  const rgbaPreview = decodeQuadQ16ToRgba(words, geometry.linearWidth, geometry.linearHeight, format, packing);

  return {
    words,
    width: geometry.linearWidth,
    height: geometry.linearHeight,
    packing,
    format,
    exactByteLength: payload.length,
    capacityBytes,
    truncated,
    crc32Hex,
    negativeWordCount,
    geometry,
    rgbaPreview,
  };
}

/**
 * Reverse-blits a framed Q16.16 quad-pixel framebuffer image straight back into
 * its exact executable Uint8Array bytes and validates the embedded CRC-32.
 */
export function decodeQuadQ16ToExecutable(words: Int32Array): QuadExecDecodeResult {
  if (words.length < 3) {
    return {
      ok: false,
      bytes: new Uint8Array(0),
      byteLength: 0,
      expectedCrcHex: '0x00000000',
      actualCrcHex: '0x00000000',
      crcMatch: false,
      negativeWordCount: 0,
      error: 'Buffer too small for Q16B header (requires >= 3 words).',
    };
  }

  const magic = quadAsUint32(words[0]);
  if (magic !== QUAD_EXEC_MAGIC) {
    return {
      ok: false,
      bytes: new Uint8Array(0),
      byteLength: 0,
      expectedCrcHex: '0x00000000',
      actualCrcHex: '0x00000000',
      crcMatch: false,
      negativeWordCount: 0,
      error: `Invalid Q16B magic ${hex32Upper(magic)} (expected ${hex32Upper(QUAD_EXEC_MAGIC)}).`,
    };
  }

  const byteLength = quadAsUint32(words[1]);
  const expectedCrc = quadAsUint32(words[2]);
  const maxBytes = (words.length - 3) * 4;
  if (byteLength > maxBytes) {
    return {
      ok: false,
      bytes: new Uint8Array(0),
      byteLength,
      expectedCrcHex: hex32Upper(expectedCrc),
      actualCrcHex: '0x00000000',
      crcMatch: false,
      negativeWordCount: 0,
      error: `Declared payload (${byteLength} B) exceeds image capacity (${maxBytes} B).`,
    };
  }

  let negativeWordCount = 0;
  for (let i = 0; i < words.length; i += 1) {
    if (hasQ16SignBitSet(words[i])) negativeWordCount += 1;
  }

  const bytes = new Uint8Array(byteLength);
  let cursor = 0;
  const wordCountNeeded = Math.ceil(byteLength / 4);
  for (let wIdx = 0; wIdx < wordCountNeeded; wIdx += 1) {
    const word = words[3 + wIdx];
    for (let px = 0; px < 4 && cursor < byteLength; px += 1) {
      bytes[cursor++] = unpackPixelQ16(word, px as 0 | 1 | 2 | 3);
    }
  }

  const actualCrc = crc32Bytes(bytes);
  const crcMatch = actualCrc === expectedCrc;

  return {
    ok: crcMatch,
    bytes,
    byteLength,
    expectedCrcHex: hex32Upper(expectedCrc),
    actualCrcHex: hex32Upper(actualCrc),
    crcMatch,
    negativeWordCount,
    error: crcMatch ? undefined : 'CRC-32 mismatch during reverse-blit.',
  };
}

/**
 * One-shot bidirectional self-test:
 * executable bytes -> Q16.16 quad-pixel image -> executable bytes -> bit-exact compare.
 */
export function verifyQuadExecutableRoundTrip(
  bytes: Uint8Array,
  width: number,
  height: number,
  packing: QuadPixelPackingMode = '2x2',
  format: QuadPixelColorFormat = 'rgb332'
): QuadExecRoundTripReport {
  const enc = encodeExecutableToQuadQ16(bytes, width, height, packing, format);
  const dec = decodeQuadQ16ToExecutable(enc.words);
  let bitExact = dec.ok && !enc.truncated && dec.bytes.length === bytes.length;
  if (bitExact) {
    for (let i = 0; i < bytes.length; i += 1) {
      if (dec.bytes[i] !== bytes[i]) {
        bitExact = false;
        break;
      }
    }
  }
  return {
    ok: dec.ok && !enc.truncated,
    bitExact,
    inputBytes: bytes.length,
    recoveredBytes: dec.bytes.length,
    capacityBytes: enc.capacityBytes,
    packedWords: enc.words.length,
    negativeWordCount: enc.negativeWordCount,
    crc32Hex: enc.crc32Hex,
    recoveredCrcHex: dec.actualCrcHex,
    packing,
    format,
    words: enc.words,
    rgbaPreview: enc.rgbaPreview,
    sampleRows: formatQuadPacketHexRows(enc.words, 10),
    error: enc.truncated
      ? `Executable (${bytes.length} B) exceeded frame capacity (${enc.capacityBytes} B).`
      : dec.error,
  };
}

/**
 * Formats packed Q16.16 macro-block words showing raw word, int/frac split,
 * unpacked pixels [p0,p1,p2,p3], and NEG sign-bit warnings when p0 >= 128.
 */
export function formatQuadPacketHexRows(words: Int32Array, maxWords = 8): string[] {
  const rows: string[] = [];
  const count = Math.min(words.length, Math.max(0, maxWords));
  for (let i = 0; i < count; i += 1) {
    const word = words[i] ?? 0;
    const u32 = quadAsUint32(word);
    const intPart = (u32 >>> 16) & 0xffff;
    const fracPart = u32 & 0xffff;
    const p0 = unpackPixelQ16(word, 0);
    const p1 = unpackPixelQ16(word, 1);
    const p2 = unpackPixelQ16(word, 2);
    const p3 = unpackPixelQ16(word, 3);
    const negTag = hasQ16SignBitSet(word) ? '  NEG' : '  POS';
    const addr = (i * 4).toString(16).toUpperCase().padStart(4, '0');
    rows.push(
      `${addr}: ${hex32Upper(u32)}  int=${hex16Upper(intPart)} frac=${hex16Upper(fracPart)}  px=[${hex8Upper(p0)},${hex8Upper(p1)},${hex8Upper(p2)},${hex8Upper(p3)}]${negTag}`
    );
  }
  return rows;
}

/**
 * Emits the drop-in C header implementing Q16_16_QUAD_PIXEL packing/unpacking,
 * unsigned-shift safety helpers, and direct executable <-> /dev/fb0 blit notes.
 */
export function generateQuadPixelQ16CHeader(
  width: number,
  height: number,
  packing: QuadPixelPackingMode = '2x2',
  format: QuadPixelColorFormat = 'rgb332'
): string {
  const geom = computeFb0QuadGeometry(width, height, packing);
  const fmtLabel =
    format === 'y8' ? 'Y8 (Grayscale)' : format === 'palette' ? '8-bit Palette Index' : 'RGB332';
  return `#ifndef Q16_16_QUAD_PIXEL_H
#define Q16_16_QUAD_PIXEL_H

#include <stdint.h>

#define Q16_FB0_LINEAR_W   ${geom.linearWidth}u
#define Q16_FB0_LINEAR_H   ${geom.linearHeight}u
#define Q16_FB0_PACKED_W   ${geom.argbPackedWidth}u   // 1/4 width ARGB8888 direct-memcpy mode
#define Q16_FB0_PACKED_H   ${geom.argbPackedHeight}u
#define Q16_FB0_WORDS      ${geom.packedQ16Words}u   // ${geom.packedQ16Bytes} B vs ${geom.linearBytesArgb8888} B (${geom.bandwidthReductionVsArgb.toFixed(1)}x savings)
#define Q16_EXEC_MAGIC     0x51313642u // 'Q16B' framed image <-> executable header

// Packing: ${packing === '2x2' ? '2x2 tile (spatial locality)' : '1x4 horizontal span (scanline blit)'}
// Pixel format: ${fmtLabel}
// /dev/fb0 Horizontal Resolution Trick:
//   Configure ARGB8888 as ${geom.argbPackedWidth}x${geom.argbPackedHeight} for direct memcpy
//   (outputs each 32-bit word as one wide pixel: A=p0, R=p1, G=p2, B=p3 unless unpacked).
// Signed Overflow Caveat:
//   Bit 31 is the sign bit. If Pixel 0 >= 128 (0x80), q16_16_t is negative.
//   Always cast to uint32_t before right-shifts (>>) or whole-word fixed-point scaling.

typedef int32_t q16_16_t;

// Union allowing zero-overhead access as Q16.16 or 4 individual pixels
typedef union {
    q16_16_t raw_q16_16;      // Full 32-bit Q16.16 representation
    struct {
        uint16_t frac_part;   // Lower 16 bits (Pixels 2 & 3)
        uint16_t int_part;    // Upper 16 bits (Pixels 0 & 1)
    } fixed;
    uint8_t px[4];            // Little-endian: px[0]=LSB (Pixel 3) ... px[3]=MSB (Pixel 0)
} QuadPixelQ16_t;

// Pack four 8-bit pixels into a single 32-bit Q16.16 word
static inline q16_16_t pack_quad_q16(uint8_t p0, uint8_t p1, uint8_t p2, uint8_t p3) {
    return (q16_16_t)(((uint32_t)p0 << 24) |
                      ((uint32_t)p1 << 16) |
                      ((uint32_t)p2 << 8)  |
                      ((uint32_t)p3));
}

// Extract a specific pixel (0 to 3) from the Q16.16 word (unsigned-safe)
static inline uint8_t unpack_pixel_q16(q16_16_t quad, uint8_t index) {
    return (uint8_t)(((uint32_t)quad >> ((3u - (index & 3u)) * 8u)) & 0xFFu);
}

// Unsigned-safe right shift preventing bit-31 sign extension when Pixel 0 >= 128
static inline uint32_t shift_quad_right_u32(q16_16_t quad, uint8_t bits) {
    return ((uint32_t)quad) >> (bits & 31u);
}

// Direct blit: pack 4 raw executable bytes straight into one Q16.16 pixel word
static inline q16_16_t pack_exec_word_q16(const uint8_t bytes[4]) {
    return pack_quad_q16(bytes[0], bytes[1], bytes[2], bytes[3]);
}

// Reverse blit: unpack one Q16.16 pixel word back into 4 raw executable bytes
static inline void unpack_exec_word_q16(q16_16_t quad, uint8_t out[4]) {
    out[0] = unpack_pixel_q16(quad, 0);
    out[1] = unpack_pixel_q16(quad, 1);
    out[2] = unpack_pixel_q16(quad, 2);
    out[3] = unpack_pixel_q16(quad, 3);
}

#endif // Q16_16_QUAD_PIXEL_H
`;
}
