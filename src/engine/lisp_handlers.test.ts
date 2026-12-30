import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultHandlersForWidgets,
  buildHandlersBundleHeader,
  buildLogicStateMachine,
  compileAndTestHandler,
  compileHandlerToLisp,
  getHandlersForWidget,
  getIncomingHandlersForWidget,
  LOGIC_BLOCK_TEMPLATES,
  renameWidgetInHandlers,
  resolveHandlerLinks,
} from './lisp_handlers';
import { defaultWysiwygWidgets } from './qt_wysiwyg';
import { brainstormFromIdea } from './be_brainstorm';

test('all WYSIWYG Lisp logic block templates compile cleanly on real VM', () => {
  assert.ok(LOGIC_BLOCK_TEMPLATES.length >= 8);
  for (const tmpl of LOGIC_BLOCK_TEMPLATES) {
    const block = tmpl.makeDefault(`t_${tmpl.kind}`, 'lcd');
    const handler = {
      id: `h_${tmpl.kind}`,
      widgetId: 'lcd',
      event: 'onClick' as const,
      label: tmpl.label,
      fromState: 'IDLE',
      targetState: 'NEXT',
      guardExpr: '',
      blocks:
        tmpl.kind === 'math_op'
          ? [{ id: 'v', kind: 'define_var' as const, name: 'val', value: '5' }, block]
          : tmpl.kind === 'clamp_ban3' || tmpl.kind === 'emit'
            ? [{ id: 'r', kind: 'define_var' as const, name: 'res', value: '12' }, block]
            : tmpl.kind === 'if_branch'
              ? [{ id: 'v2', kind: 'define_var' as const, name: 'val', value: '25' }, block]
              : [block],
    };
    const res = compileAndTestHandler(handler);
    assert.equal(res.errors.length, 0, `${tmpl.kind}: ${res.errors.join('; ')}`);
    assert.ok(res.asmLines.length > 0);
  }
});

test('buildDefaultHandlersForWidgets produces runnable handlers and connected state machine', () => {
  const bp = brainstormFromIdea('smart thermostat', 'st7789_240', 'Smart Thermostat');
  const handlers = buildDefaultHandlersForWidgets(bp.widgets, bp.title);
  assert.ok(handlers.length >= 3);

  const fsm = buildLogicStateMachine(handlers);
  assert.equal(fsm.totalErrors, 0);
  assert.ok(fsm.nodes.some((n) => n.id === 'BOOT'));
  assert.ok(fsm.nodes.some((n) => n.id === 'IDLE'));
  assert.ok(fsm.edges.length === handlers.length);
  assert.ok(fsm.totalDbWrites > 0);
  assert.ok(fsm.totalAsmOps > 0);

  const header = buildHandlersBundleHeader(handlers, bp.title, 'st7789_240');
  assert.ok(header.includes('CQNL_HANDLER_EDGES'));
  assert.ok(header.includes('apply'));
});

test('compileHandlerToLisp generates valid S-expressions for calculator widgets', () => {
  const widgets = defaultWysiwygWidgets('st7789_240', 'calculator');
  const handlers = buildDefaultHandlersForWidgets(widgets, 'CQNL Calculator');
  for (const h of handlers) {
    const lisp = compileHandlerToLisp(h);
    assert.ok(lisp.includes(`; Handler: ${h.widgetId}.${h.event}`));
    const res = compileAndTestHandler(h);
    assert.equal(res.errors.length, 0, `${h.id}: ${res.errors.join('; ')}`);
  }
});

test('attaching onClick to #title links to #disp and evaluates set_widget values via VM', () => {
  const widgets = defaultWysiwygWidgets('st7789_240', 'calculator');
  const titleHandler = {
    id: 'h_title_click',
    widgetId: 'title',
    event: 'onClick' as const,
    label: 'CalcTitle onClick',
    fromState: 'IDLE',
    targetState: 'ACTIVE',
    guardExpr: '',
    blocks: [
      { id: 'b1', kind: 'define_var' as const, name: 'val', value: '99' },
      { id: 'b2', kind: 'emit' as const, value: 'val' },
    ],
  };

  const links = resolveHandlerLinks(titleHandler, widgets);
  assert.equal(links.emitsToDisplay, true);
  assert.equal(links.displayTargetId, 'disp');
  assert.deepEqual(links.allTargetIds, ['disp']);

  assert.equal(getHandlersForWidget([titleHandler], 'title').length, 1);
  const incoming = getIncomingHandlersForWidget([titleHandler], 'disp', widgets);
  assert.equal(incoming.length, 1);
  assert.equal(incoming[0].via, 'emit');
  assert.equal(incoming[0].handler.widgetId, 'title');

  const res = compileAndTestHandler(titleHandler);
  assert.equal(res.errors.length, 0);
  assert.deepEqual(res.output, ['99']);

  // Explicit set_widget referencing a variable resolves via VM globals
  const setWidgetHandler = {
    ...titleHandler,
    blocks: [
      { id: 'b1', kind: 'define_var' as const, name: 'val', value: '123' },
      { id: 'b2', kind: 'set_widget' as const, targetWidgetId: 'disp', value: 'val' },
    ],
  };
  const setRes = compileAndTestHandler(setWidgetHandler);
  assert.equal(setRes.errors.length, 0);
  assert.deepEqual(setRes.widgetUpdates, [{ targetWidgetId: 'disp', value: '123' }]);

  const renamed = renameWidgetInHandlers([setWidgetHandler], 'disp', 'lcd_main');
  assert.equal(renamed[0].blocks[1].targetWidgetId, 'lcd_main');
});


