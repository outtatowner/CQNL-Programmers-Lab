import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_SECONDARY_ITEMS,
  PRIMARY_SCOPE_PANELS,
  buildScopeCrosswireMetrics,
  formatNerdyHeaderExpr,
  getPrimaryTabForChannel,
  getSecondaryItemLabel,
  isSecondaryIdeTab,
  sanitizeIdeaAppName,
} from './scope_crosswire';

test('primary scope panels contain Scope plus all 9 requested panels with no overlap with secondary dropdown', () => {
  const primaryIds = new Set<string>(PRIMARY_SCOPE_PANELS.map((p) => p.id));
  for (const required of [
    'oscilloscope',
    'epoc',
    'uml',
    'quadbit5d',
    'narrative',
    'hwa',
    'wysiwyg',
    'logic',
    'datastore',
    'handlers',
  ]) {
    assert.equal(primaryIds.has(required), true, `missing primary panel ${required}`);
  }
  assert.equal(PRIMARY_SCOPE_PANELS.length, 10);

  for (const sec of ALL_SECONDARY_ITEMS) {
    assert.equal(primaryIds.has(sec.id), false, `secondary item ${sec.id} duplicates a primary panel`);
  }
  assert.equal(isSecondaryIdeTab('http'), true);
  assert.equal(isSecondaryIdeTab('voxel'), true);
  assert.equal(isSecondaryIdeTab('epoc'), false);
  assert.equal(getSecondaryItemLabel('package'), 'ZIP');
});

test('buildScopeCrosswireMetrics produces live telemetry badges for all 10 panels', () => {
  const metrics = buildScopeCrosswireMetrics({
    appName: 'CQNL Calc',
    checksumHex: '0xAABBCCDD',
    fixedPointClosed: true,
    epocEnabledCount: 4,
    epocTotalCount: 4,
    epocQuorumStatus: 'QUORUM_MET',
    umlClassCount: 4,
    umlRelationCount: 3,
    quadbitEpoch: 2,
    quadbitActiveCells: 19,
    widgetCount: 14,
    asmOpCount: 48,
    hasLogicError: false,
    atomCount: 12,
    diskEpoch: 5,
    handlerCount: 7,
    fsmStateId: 'ACTIVE',
  });

  assert.equal(metrics.length, 10);
  const byId = Object.fromEntries(metrics.map((m) => [m.id, m]));
  assert.equal(byId.oscilloscope.badge, 'CLOSED');
  assert.equal(byId.epoc.badge, '4/4C');
  assert.equal(byId.uml.badge, '4cls');
  assert.equal(byId.quadbit5d.badge, 'ep2');
  assert.equal(byId.wysiwyg.badge, '14qt');
  assert.equal(byId.logic.badge, '48op');
  assert.equal(byId.datastore.badge, '12a');
  assert.equal(byId.handlers.badge, '7h');
  assert.equal(byId.handlers.statusLine, 'ACTIVE');
  assert.equal(getPrimaryTabForChannel('4d'), 'epoc');
  assert.equal(getPrimaryTabForChannel('2d'), 'wysiwyg');
});

test('nerdy header expression wraps app name inside (. asm (. lisp (. idea "...")))', () => {
  assert.equal(formatNerdyHeaderExpr('Thermostat'), '(. asm (. lisp (. idea "Thermostat")))');
  assert.equal(sanitizeIdeaAppName('My\nApp'), 'My App');
});
