import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeCppSource,
  applyCppCompletion,
  extractLocalCppSymbols,
  getCppCompletions,
} from './cpp_intellisense';

describe('C/C++17 + Qt<T> + CQNL/Ebbe IntelliSense Engine', () => {
  it('completes Qt<T>, CQNL, and Ebbe symbols with prefix ranking', () => {
    const qtRes = getCppCompletions('ESP32_', 6);
    assert.ok(qtRes.items.some((i) => i.label === 'ESP32_CQNL_QT<T>'));

    const epocScope = getCppCompletions('cqnl::epoc::ev', 14);
    assert.equal(epocScope.trigger, 'scope');
    assert.ok(epocScope.items.some((i) => i.label === 'evaluate_quorum'));

    const cqnlScope = getCppCompletions('cqnl::', 6);
    assert.ok(cqnlScope.items.some((i) => i.label === 'epoc'));
    assert.ok(cqnlScope.items.some((i) => i.label === 'qt'));
    assert.ok(cqnlScope.items.some((i) => i.label === 'hwa'));
  });

  it('completes member fields/methods after . and ->', () => {
    const busMember = getCppCompletions('bus->se', 7);
    assert.equal(busMember.trigger, 'member');
    assert.ok(busMember.items.some((i) => i.label === 'self_state'));

    const hwaMember = getCppCompletions('g_hwa.me', 8);
    assert.ok(hwaMember.items.some((i) => i.label === 'merkle_l7_to_l0'));
    assert.ok(hwaMember.items.some((i) => i.label === 'mesh_tautology_ok'));
  });

  it('completes #include headers for ESP32_CQNL_QT and Ebbe', () => {
    const inc = getCppCompletions('#include "esp32_', 16);
    assert.equal(inc.trigger, 'include');
    assert.ok(inc.items.some((i) => i.label === 'esp32_cqnl_qt.hpp'));
    assert.ok(inc.items.some((i) => i.label === 'esp32_cqnl_qt_face.hpp'));
  });

  it('extracts local symbols from the edited C++ buffer and applies snippets cleanly', () => {
    const code = [
      'struct SensorPacket { int16_t temp_c; };',
      'static constexpr uint32_t kSampleMs = 500u;',
      'void poll_sensor() noexcept {}',
    ].join('\n');
    const locals = extractLocalCppSymbols(code);
    assert.ok(locals.some((i) => i.label === 'SensorPacket'));
    assert.ok(locals.some((i) => i.label === 'kSampleMs'));
    assert.ok(locals.some((i) => i.label === 'poll_sensor'));

    const res = getCppCompletions('cqnl::qt::ESP32_', 16);
    const hit = res.items.find((i) => i.label === 'ESP32_CQNL_QT<T>')!;
    const applied = applyCppCompletion('cqnl::qt::ESP32_', res.replaceStart, res.replaceEnd, hit);
    assert.equal(applied.nextSource, 'cqnl::qt::ESP32_CQNL_QT<>');
    assert.equal(applied.nextCursor, 'cqnl::qt::ESP32_CQNL_QT<'.length);
  });

  it('detects C/C++ structural errors, ignores comments/strings, and warns on heap usage', () => {
    const clean = `// { ignored brace in comment\nconst char* s = "unclosed ( in string";\nvoid setup() {\n  cqnl::a01u::barrier_rw();\n}\n`;
    const okRes = analyzeCppSource(clean);
    assert.equal(okRes.errorCount, 0);
    assert.equal(okRes.warningCount, 0);
    assert.equal(okRes.isValid, true);
    assert.ok(okRes.bracketPairs.length >= 2);

    const broken = `void loop() {\n  void* p = malloc(32);\n  if (p) {\n`;
    const badRes = analyzeCppSource(broken);
    assert.ok(badRes.errorCount >= 2);
    assert.ok(badRes.warningCount >= 1);
    assert.ok(badRes.diagnostics.some((d) => d.message.includes('malloc')));
  });
});
