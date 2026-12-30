import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTensor5dGraph,
  exportTraceManifestJson,
  TENSOR_DIMENSIONS,
  traceLineage,
} from './tensor_5d';
import { createDiskFromDataset } from './datastore_6nf';
import { brainstormFromIdea } from './be_brainstorm';
import { buildDefaultHandlersForWidgets } from './lisp_handlers';

test('buildTensor5dGraph models an empty app as a minimal () identity spine spanning all 5 dims to deploy', () => {
  const disk = createDiskFromDataset('empty');
  const graph = buildTensor5dGraph({
    appName: 'Empty () App',
    profileLabel: 'ST7789 240x240',
    profileId: 'st7789_240',
    widgets: [],
    handlers: [],
    lispCode: '(emit 0)',
    asmLines: [],
    cycles: 0,
    heapCells: 0,
    vmOutput: [],
    disk,
    appChecksumHex: '0x00000000',
  });

  assert.equal(graph.isEmptyApp, true);
  assert.equal(graph.stats.widgetCount, 0);
  assert.equal(graph.stats.handlerCount, 0);
  assert.equal(graph.stats.activeAtomCount, 0);
  assert.equal(graph.stats.closedAtomCount, 0);

  // Every layer 0..5 is represented in the empty spine
  const dimsPresent = new Set(graph.nodes.map((n) => n.dim));
  for (const d of TENSOR_DIMENSIONS) {
    assert.ok(dimsPresent.has(d.dim), `Missing dim ${d.dim}`);
  }

  // Tracing from Idea reaches the final trace_5d_manifest.json deploy artifact
  const trace = traceLineage(graph, 'idea:root');
  assert.ok(trace);
  assert.ok(trace.downstreamIds.includes('zip:trace_5d_manifest.json'));
  assert.ok(trace.pathSummary.includes('Idea'));
  assert.ok(trace.pathSummary.includes('Deploy ZIP'));
});

test('buildTensor5dGraph separates datum vs factum and traces populated thermostat blueprint end-to-end', () => {
  const bp = brainstormFromIdea(
    'Build a smart thermostat with a temperature dial, target LCD readout, mode selector, heat toggle, and status bar.',
    'st7789_240',
    'Smart Thermostat'
  );
  const handlers = buildDefaultHandlersForWidgets(bp.widgets, bp.title);
  const disk = createDiskFromDataset('thermostat_log');

  const graph = buildTensor5dGraph({
    appName: bp.title,
    profileLabel: 'ST7789 240x240',
    profileId: bp.profile,
    widgets: bp.widgets,
    handlers,
    lispCode: bp.lispCode,
    asmLines: bp.asmCode.split(/\r?\n/).filter((l) => l.trim().length > 0),
    cycles: 42,
    heapCells: 18,
    vmOutput: ['22'],
    disk,
    appChecksumHex: '0x1234ABCD',
    ideaPrompt: 'Smart Thermostat PID control',
  });

  assert.equal(graph.isEmptyApp, false);
  assert.ok(graph.stats.widgetCount >= 5);
  assert.ok(graph.stats.handlerCount >= 1);
  assert.ok(graph.stats.datumCount >= 1);
  assert.ok(graph.stats.factumCount >= 1);
  assert.ok(graph.stats.activeAtomCount > 0);
  assert.ok(graph.stats.closedAtomCount > 0);

  // Check closed 6NF history produces a factum node
  const histNode = graph.nodes.find((n) => n.id.startsWith('6nf_factum:'));
  assert.ok(histNode, 'Expected closed 6NF factum node for thermostat_log');
  assert.equal(histNode.kind, 'factum');

  // Check tracing from a 6NF factum walks upstream to idea and downstream to manifest
  const trace = traceLineage(graph, histNode.id);
  assert.ok(trace);
  assert.ok(trace.upstreamIds.length > 0);
  assert.ok(trace.downstreamIds.includes('zip:dataset.6nf.json'));
  assert.ok(trace.downstreamIds.includes('zip:trace_5d_manifest.json'));
  assert.ok(trace.factumTrail.some((n) => n.id === histNode.id));

  // Verify manifest JSON export schema and determinism
  const jsonA = exportTraceManifestJson(graph);
  const jsonB = exportTraceManifestJson(graph);
  assert.equal(jsonA, jsonB);
  const parsed = JSON.parse(jsonA);
  assert.equal(parsed.schema, 'cqnl-trace-5d-v1');
  assert.equal(parsed.app_name, 'Smart Thermostat');
  assert.equal(parsed.manifest_seal_crc32, graph.manifestSealHex);
  assert.equal(parsed.nodes.length, graph.nodes.length);
  assert.equal(parsed.edges.length, graph.edges.length);
});
