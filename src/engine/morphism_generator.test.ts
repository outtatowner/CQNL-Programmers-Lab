import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeAsmStructure,
  analyzeLispAstShape,
  buildMorphismGeometrySpec,
  quadbitToStyle,
  resolveHardwareSilhouette,
} from './morphism_generator';
import { buildBlockMorphismSpec } from './block_morph';
import { CQNL_PRIMITIVE_T } from './qt_t_typemap';
import type { QtCanvasWidget } from './qt_wysiwyg';

function mockWidget(qtClass: QtCanvasWidget['qtClass'], label = 'W'): QtCanvasWidget {
  return {
    id: `w_${qtClass}`,
    qtClass,
    label,
    x: 0,
    y: 0,
    w: 80,
    h: 32,
    action: 'none',
    value: '0',
    color: 'sky',
  };
}

test('buildMorphismGeometrySpec is strictly deterministic with bounded extent', () => {
  const input = {
    blockId: 4 as const,
    lispCode: '(let ((x 1)) (if (> x 0) (emit (+ x 2)) (emit 0)))',
    asmCode: 'LOADN R0, 1\nBAN3 R0\nLOADN R1, 2\nADD R0, R1\nHALT',
    openDatumCount: 2,
    sealedFactumCount: 1,
    handlerArity: 3,
  };
  const a = buildMorphismGeometrySpec(input);
  const b = buildMorphismGeometrySpec(input);
  assert.deepEqual(a, b);
  assert.match(a.signature, /^mg_0x[0-9A-Fa-f]{10}$/);
  assert.ok(a.maxHalfExtent <= 0.46);
  assert.equal(a.lisp.orbitalRingCount, 2);
  assert.equal(a.asm.collarCount, 1);
  assert.equal(a.portSockets.length, 3);
  assert.equal(a.temporal.activeStrata, 2);
  assert.equal(a.temporal.crystallineBaseLayers, 1);
});

test('all 8 closed CqnlPrimitiveT types map to deterministic distinct silhouettes', () => {
  const seen = new Set<string>();
  for (const t of CQNL_PRIMITIVE_T) {
    const spec = buildMorphismGeometrySpec({
      blockId: 2,
      primitiveTOverride: t,
    });
    assert.equal(spec.primitiveT, t);
    seen.add(spec.silhouette);
  }
  assert.equal(seen.size, 8);
});

test('hardware classes resolve specialized silhouettes', () => {
  assert.equal(resolveHardwareSilhouette('QUltrasonicSensor'), 'ultrasonic_twin');
  assert.equal(resolveHardwareSilhouette('QSpiTftDisplay'), 'display_bezel');
  assert.equal(resolveHardwareSilhouette('QOled128x64Display'), 'display_bezel');
  assert.equal(resolveHardwareSilhouette('QServoGauge'), 'servo_horn');
  assert.equal(resolveHardwareSilhouette('QWiFiClient'), 'antenna_mast');
  assert.equal(resolveHardwareSilhouette('QMeshPeer'), 'antenna_mast');

  const usSpec = buildMorphismGeometrySpec({
    blockId: 5,
    linkedWidget: mockWidget('QUltrasonicSensor', 'Range'),
  });
  assert.equal(usSpec.silhouette, 'ultrasonic_twin');

  const dispSpec = buildBlockMorphismSpec(2, {
    linkedWidget: mockWidget('QOled128x64Display', 'OLED'),
  });
  assert.equal(dispSpec.silhouette, 'display_bezel');
});

test('Lisp AST analysis, ASM BAN3 clamp collars, and Quadbit styles work cleanly', () => {
  const ast = analyzeLispAstShape('(a (b (c (d 1)) (e 2)))');
  assert.equal(ast.depth, 4);
  assert.ok(ast.branches >= 4);
  assert.ok(ast.orbitalRingCount >= 2);
  assert.ok(ast.orbitalNodeCount >= 4);

  const asm = analyzeAsmStructure('main:\nLOADN R0, 5 ; comment\nBAN3 R0\nCLAMP R0\nHALT');
  assert.equal(asm.instructionCount, 4);
  assert.equal(asm.ban3ClampCount, 2);
  assert.equal(asm.collarCount, 2);

  assert.equal(quadbitToStyle(0, '#10B981').bits, '00');
  assert.equal(quadbitToStyle(1, '#10B981').bits, '01');
  assert.equal(quadbitToStyle(2, '#10B981').bits, '10');
  assert.equal(quadbitToStyle(2, '#10B981').wireframeTrim, true);
  assert.equal(quadbitToStyle(3, '#10B981').bits, '11');
});
