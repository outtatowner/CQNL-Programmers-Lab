import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Q16_DEFAULT_PALETTE,
  QUAD_EXEC_MAGIC,
  computeFb0QuadGeometry,
  decode8BitToRgb,
  decodeQuadQ16ToExecutable,
  decodeQuadQ16ToRgba,
  encodeExecutableToQuadQ16,
  encodeRgbTo8Bit,
  encodeRgbaToQuadQ16,
  fixedPointMulQuadSafe,
  formatQuadPacketHexRows,
  generateQuadPixelQ16CHeader,
  hasQ16SignBitSet,
  packQuadQ16,
  quadAsUint32,
  renderArgb8888RawScanoutRgba,
  shiftQuadRightUnsigned,
  unpackPixelQ16,
  verifyQuadExecutableRoundTrip,
} from './fb_q16_quad.ts';

test('packQuadQ16 and unpackPixelQ16 preserve all 4 bytes including bit-31 sign safety', () => {
  const p0 = 0xe5; // >= 128 -> bit 31 set (negative signed q16_16_t)
  const p1 = 0x7c;
  const p2 = 0xa1;
  const p3 = 0x0f;

  const quad = packQuadQ16(p0, p1, p2, p3);
  assert.equal(hasQ16SignBitSet(quad), true);
  assert.equal(quadAsUint32(quad), 0xe57ca10f);
  assert.equal(unpackPixelQ16(quad, 0), p0);
  assert.equal(unpackPixelQ16(quad, 1), p1);
  assert.equal(unpackPixelQ16(quad, 2), p2);
  assert.equal(unpackPixelQ16(quad, 3), p3);
  assert.equal(shiftQuadRightUnsigned(quad, 24), p0);
});

test('fixedPointMulQuadSafe detects signed right-shift corruption when bit 31 is set', () => {
  const negQuad = packQuadQ16(0x9a, 0x33, 0x55, 0x77);
  const check = fixedPointMulQuadSafe(negQuad, 0x00018000); // 1.5x
  assert.equal(check.signBitSet, true);
  assert.equal(check.shiftCorruptedWhenSigned, true);
  assert.equal(check.unsignedSafeShift8, 0x009a3355);
  assert.equal(check.signedArithmeticShift8, 0xff9a3355);
  assert.ok(check.scaledProductQ16Unsigned > 0);
});

test('all 3 color formats (rgb332, y8, palette) are distinct and round-trip cleanly', () => {
  assert.equal(Q16_DEFAULT_PALETTE.length, 256);

  // Embedded sky accent (56, 189, 248) maps distinctly in y8 vs rgb332 vs palette
  const px332 = encodeRgbTo8Bit(56, 189, 248, 'rgb332');
  const pxY8 = encodeRgbTo8Bit(56, 189, 248, 'y8');
  const pxPal = encodeRgbTo8Bit(56, 189, 248, 'palette');

  assert.notEqual(pxPal, px332);
  assert.notEqual(pxY8, px332);
  assert.deepEqual(decode8BitToRgb(pxPal, 'palette'), [56, 189, 248]);
  assert.deepEqual(decode8BitToRgb(pxY8, 'y8'), [pxY8, pxY8, pxY8]);
});

test('computeFb0QuadGeometry reports 1/4 width ARGB8888 trick and 4x bandwidth savings', () => {
  const geom2x2 = computeFb0QuadGeometry(1920, 1080, '2x2');
  assert.equal(geom2x2.argbPackedWidth, 480);
  assert.equal(geom2x2.argbPackedHeight, 1080);
  assert.equal(geom2x2.packedQ16Words, 960 * 540);
  assert.equal(geom2x2.bandwidthReductionVsArgb, 4);

  const geom1x4 = computeFb0QuadGeometry(240, 240, '1x4');
  assert.equal(geom1x4.argbPackedWidth, 60);
  assert.equal(geom1x4.packedQ16Words, 60 * 240);
  assert.equal(geom1x4.bandwidthReductionVsArgb, 4);
});

test('direct-blit encode and reverse-blit decode round-trip for 2x2 and 1x4 packing', () => {
  const w = 4;
  const h = 4;
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i += 1) {
    rgba[i * 4] = (i * 16) & 0xff;
    rgba[i * 4 + 1] = (i * 16) & 0xff;
    rgba[i * 4 + 2] = (i * 16) & 0xff;
    rgba[i * 4 + 3] = 255;
  }

  for (const packing of ['2x2', '1x4'] as const) {
    const enc = encodeRgbaToQuadQ16(rgba, w, h, 'y8', packing);
    assert.equal(enc.words.length, 4);
    assert.ok(enc.negativeWordCount > 0);
    const dec = decodeQuadQ16ToRgba(enc.words, w, h, 'y8', packing);
    assert.equal(dec.length, rgba.length);
    for (let i = 0; i < w * h; i += 1) {
      assert.equal(dec[i * 4], rgba[i * 4]);
      assert.equal(dec[i * 4 + 3], 255);
    }
  }
});

test('bidirectional executable <-> Q16.16 quad-pixel blit is bit-exact including odd lengths & high bytes', () => {
  // Odd length (19 bytes), includes bytes >= 0x80 triggering negative signed q16_16_t words
  const payload = new Uint8Array([
    0xff, 0x01, 0x80, 0x7f,
    0xc0, 0xde, 0xad, 0xbe,
    0xef, 0x10, 0x20, 0x30,
    0x99, 0xaa, 0xbb, 0xcc,
    0xdd, 0xee, 0x42,
  ]);

  for (const packing of ['2x2', '1x4'] as const) {
    const report = verifyQuadExecutableRoundTrip(payload, 16, 16, packing, 'palette');
    assert.equal(report.ok, true);
    assert.equal(report.bitExact, true);
    assert.equal(report.inputBytes, payload.length);
    assert.equal(report.recoveredBytes, payload.length);
    assert.equal(report.crc32Hex, report.recoveredCrcHex);
    assert.ok(report.negativeWordCount >= 3);
    assert.equal(quadAsUint32(report.words[0]), QUAD_EXEC_MAGIC);
  }

  // Flip one bit in payload word and confirm CRC failure is detected
  const enc = encodeExecutableToQuadQ16(payload, 16, 16, '2x2', 'rgb332');
  enc.words[3] ^= 1;
  const corrupted = decodeQuadQ16ToExecutable(enc.words);
  assert.equal(corrupted.ok, false);
  assert.equal(corrupted.crcMatch, false);
});

test('renderArgb8888RawScanoutRgba renders 1/4 width with exact A=p0 R=p1 G=p2 B=p3 mapping', () => {
  const words = new Int32Array([packQuadQ16(0xff, 100, 150, 200)]);
  const raw = renderArgb8888RawScanoutRgba(words, 4, 1, '1x4');
  assert.equal(raw.width, 1);
  assert.equal(raw.height, 1);
  assert.equal(raw.rgba[0], 100);
  assert.equal(raw.rgba[1], 150);
  assert.equal(raw.rgba[2], 200);
  assert.equal(raw.rgba[3], 255);
});

test('formatQuadPacketHexRows labels NEG words when p0 >= 128', () => {
  const words = new Int32Array([
    packQuadQ16(0x80, 0x11, 0x22, 0x33),
    packQuadQ16(0x7f, 0x11, 0x22, 0x33),
  ]);
  const rows = formatQuadPacketHexRows(words, 2);
  assert.equal(rows.length, 2);
  assert.match(rows[0], /0x80112233.*int=0x8011 frac=0x2233.*px=\[80,11,22,33\].*NEG/);
  assert.match(rows[1], /0x7F112233.*int=0x7F11 frac=0x2233.*px=\[7F,11,22,33\].*POS/);
});

test('generateQuadPixelQ16CHeader emits drop-in C union, exec-blit helpers, and format notes', () => {
  const header = generateQuadPixelQ16CHeader(1920, 1080, '2x2', 'palette');
  assert.match(header, /typedef union/);
  assert.match(header, /QuadPixelQ16_t/);
  assert.match(header, /pack_quad_q16/);
  assert.match(header, /unpack_pixel_q16/);
  assert.match(header, /shift_quad_right_u32/);
  assert.match(header, /pack_exec_word_q16/);
  assert.match(header, /unpack_exec_word_q16/);
  assert.match(header, /Q16_EXEC_MAGIC/);
  assert.match(header, /8-bit Palette Index/);
  assert.match(header, /480x1080/);
  assert.match(header, /uint32_t/);
});
