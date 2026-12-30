import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ESP32S3_RESERVED_PINS,
  FREENOVE_MEDIA_ASSETS,
  FREENOVE_PARTS,
  FREENOVE_PROJECTS,
  buildFreenoveProjectBundle,
  generateFreenoveHeader,
  getFreenovePartById,
} from './freenove_kit';
import { ESP32_PROFILES, getEsp32Profile } from './esp32s3';
import { compileLispToAsm } from './lisp';
import { compileAndTestHandler } from './lisp_handlers';

test('all Freenove kit parts have exact positive quantities and zero reserved ESP32-S3 GPIOs', () => {
  assert.ok(FREENOVE_PARTS.length >= 30);
  const seenIds = new Set<string>();
  for (const part of FREENOVE_PARTS) {
    assert.ok(!seenIds.has(part.id), `Duplicate part id: ${part.id}`);
    seenIds.add(part.id);
    assert.ok(part.qty >= 1, `Invalid qty for ${part.id}`);
    for (const pin of part.safePins) {
      assert.equal(
        ESP32S3_RESERVED_PINS.has(pin),
        false,
        `Part ${part.id} uses reserved pin GPIO ${pin}`
      );
    }
  }

  // Spot-check key quantities from FNK0083.PT01 parts sheet
  assert.equal(getFreenovePartById('potentiometer')?.qty, 3);
  assert.equal(getFreenovePartById('push_button')?.qty, 4);
  assert.equal(getFreenovePartById('resistor_220')?.qty, 20);
  assert.equal(getFreenovePartById('resistor_1k')?.qty, 10);
  assert.equal(getFreenovePartById('resistor_10k')?.qty, 10);
  assert.equal(getFreenovePartById('ultrasonic_hcsr04')?.qty, 1);
  assert.equal(getFreenovePartById('lcd1602_i2c')?.qty, 1);
  assert.ok(FREENOVE_MEDIA_ASSETS.overview.startsWith('/assets/aistudio/'));
  assert.ok(FREENOVE_MEDIA_ASSETS.partsSheet.startsWith('/assets/aistudio/'));
});

test('all 12 Freenove projects use unique safe GPIOs and valid part references', () => {
  assert.equal(FREENOVE_PROJECTS.length, 12);
  const seenProjectIds = new Set<string>();

  for (const project of FREENOVE_PROJECTS) {
    assert.ok(!seenProjectIds.has(project.id), `Duplicate project id: ${project.id}`);
    seenProjectIds.add(project.id);
    assert.ok(project.wiring.length >= 3, `Expected >= 3 wires for ${project.id}`);

    const usedPins = new Set<number>();
    for (const row of project.wiring) {
      assert.equal(
        ESP32S3_RESERVED_PINS.has(row.pin),
        false,
        `Project ${project.id} (${row.part}) uses reserved GPIO ${row.pin}`
      );
      assert.equal(
        usedPins.has(row.pin),
        false,
        `Project ${project.id} duplicates GPIO ${row.pin}`
      );
      usedPins.add(row.pin);
    }

    for (const pid of project.partIds) {
      assert.ok(getFreenovePartById(pid), `Unknown partId "${pid}" in ${project.id}`);
    }
  }
});

test('buildFreenoveProjectBundle fits every display profile and compiles all handlers on the real VM', () => {
  for (const project of FREENOVE_PROJECTS) {
    for (const prof of ESP32_PROFILES) {
      const bundle = buildFreenoveProjectBundle(project.id, prof.id);
      const meta = getEsp32Profile(prof.id);
      const maxW = meta.hasScreen ? meta.width : 240;
      const maxH = meta.hasScreen ? meta.height : 240;

      assert.ok(bundle.widgets.length >= 3, `Expected widgets for ${project.id} on ${prof.id}`);
      for (const w of bundle.widgets) {
        assert.ok(w.x >= 0 && w.y >= 0, `Negative pos for ${w.id} in ${project.id}`);
        assert.ok(
          w.x + w.w <= maxW && w.y + w.h <= maxH,
          `Widget ${w.id} overflows ${maxW}x${maxH} in ${project.id} (${prof.id})`
        );
      }

      const lispCheck = compileLispToAsm(bundle.lispCode);
      assert.equal(
        lispCheck.errors.length,
        0,
        `Lisp compile error in ${project.id} (${prof.id}): ${lispCheck.errors.map((e) => e.message).join(', ')}`
      );
    }

    // Every attached handler must compile & run with 0 VM errors
    const mainBundle = buildFreenoveProjectBundle(project.id, 'st7789_240');
    assert.ok(mainBundle.handlers.length >= 2);
    for (const h of mainBundle.handlers) {
      const res = compileAndTestHandler(h);
      assert.equal(
        res.errors.length,
        0,
        `Handler ${h.id} in ${project.id} failed: ${res.errors.join('; ')}`
      );
      assert.ok(res.asmLines.length > 0, `Handler ${h.id} produced no ASM ops`);
    }

    // Header macro check
    const header = generateFreenoveHeader(project.id);
    assert.ok(header.includes('#pragma once'));
    assert.ok(header.includes(`#define FN_PROJECT_ID   "${project.id}"`));
    for (const row of project.wiring) {
      assert.ok(header.includes(`${row.pin}`), `Missing GPIO ${row.pin} in header for ${project.id}`);
    }
  }
});

