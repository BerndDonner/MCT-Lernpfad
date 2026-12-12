const test = require('node:test');
const assert = require('node:assert/strict');
const { memoryStart, memoryStep, analyzeSwitch, switchStep, functionState, cycleEnumerator } = require('../diagrams/debugger.js');

function run(mode, disabled = []) {
  const a = analyzeSwitch(new Set(disabled), mode);
  let s = { pc: 0, pattern: 0 };
  for (let i = 0; i < a.trace.length; i++) s = switchStep(s, a);
  return { ...a, ...s };
}

test('memory copies, not aliases; a read uses the current edited register', () => {
  let s = memoryStep(memoryStart());
  assert.equal(s.port, 0xAA);
  s = memoryStep({ ...s, port: 0xAB });
  assert.equal(s.x, 0xAB); assert.equal(s.area, 1);
  s = memoryStep(s);
  assert.equal(s.port, 0x55); assert.equal(s.x, 0xAB);
  s = memoryStep(s);
  assert.equal(s.x, 0xFF); assert.equal(s.port, 0x55);
  s = memoryStep({ ...s, x: 0xFE });
  assert.equal(s.port, 0xFE); assert.equal(s.area, 0);
  assert.strictEqual(memoryStep(s), s);
});
test('normal branches, default and missing default', () => {
  assert.equal(run('OFF').pattern, 0);
  assert.equal(run('RUNNING').pattern, 0xAA);
  assert.equal(run('ERROR').pattern, 0xFF);
  assert.equal(run('READY').pattern, 0x81);
  assert.equal(run('READY', [19]).pattern, 0);
});
test('fallthrough respects active labels and breaks, including default', () => {
  assert.equal(run('OFF', [12]).pattern, 0xAA);
  assert.equal(run('OFF', [12, 15, 18]).pattern, 0x81);
  assert.equal(run('OFF', [12, 13]).pattern, 0xAA);
  assert.equal(run('ERROR', [18]).pattern, 0x81);
});
test('enum numbering and undeclared names are recomputed', () => {
  assert.deepEqual(run('RUNNING', [1, 10]).values, { RUNNING: 0, ERROR: 4, READY: 5 });
  assert.equal(run('RUNNING', [1]).errors[0].name, 'OFF');
  assert.equal(run('OFF', [1, 10]).errors[0].line, 7);
  assert.equal(run('OFF', [1]).pc, 0);
});
test('unreachable is a warning independent of the selected mode', () => {
  assert.deepEqual(run('OFF', [13]).warnings, [14, 15]);
  assert.deepEqual(run('OFF', [12, 13]).warnings, []);
  assert.deepEqual(run('OFF', [10]).warnings, [11, 12]);
});
test('function parameters exist only during invocation; result only after return', () => {
  assert.equal(functionState(0).callee, false);
  assert.equal(functionState(1).callee, true);
  assert.equal(functionState(1).sum, false);
  assert.equal(functionState(2).sum, true);
  assert.equal(functionState(3).callee, false);
  assert.equal(functionState(3).result, 30);
  assert.equal(functionState(4).caller, false);
});

test('enumerator selection cycles in declaration order in both directions', () => {
  const active = new Set();
  assert.equal(cycleEnumerator('OFF', active), 'RUNNING');
  assert.equal(cycleEnumerator('READY', active), 'OFF');
  assert.equal(cycleEnumerator('OFF', active, true), 'READY');
  assert.equal(cycleEnumerator('ERROR', active, true), 'RUNNING');
});
test('enumerator selection skips excluded entries even if current is excluded', () => {
  const excluded = new Set([1, 3]);
  assert.equal(cycleEnumerator('OFF', excluded), 'RUNNING');
  assert.equal(cycleEnumerator('OFF', excluded, true), 'READY');
  assert.equal(cycleEnumerator('RUNNING', excluded), 'READY');
  assert.equal(cycleEnumerator('READY', excluded, true), 'RUNNING');
});
test('enumerator selection is stable with one or zero active entries', () => {
  const one = new Set([1, 2, 4]);
  assert.equal(cycleEnumerator('OFF', one), 'ERROR');
  assert.equal(cycleEnumerator('ERROR', one), 'ERROR');
  assert.equal(cycleEnumerator('ERROR', one, true), 'ERROR');
  const none = new Set([1, 2, 3, 4]);
  assert.equal(cycleEnumerator('OFF', none), 'OFF');
  assert.equal(cycleEnumerator('READY', none, true), 'READY');
});
