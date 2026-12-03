const assert = require('node:assert/strict');
const test = require('node:test');
const { readyCountdown, updateCountdown } = require('../src/life-bank/countdown.ts');

test('pause and resume preserve partial seconds and exclude time spent paused', () => {
  const ready = readyCountdown(1);
  const running = updateCountdown(ready, { type: 'start', now: 1000 });
  const paused = updateCountdown(running, { type: 'pause', now: 2250 });
  assert.equal(paused.remainingMs, 58750);
  assert.equal(updateCountdown(paused, { type: 'tick', now: 90000 }), paused);
  const resumed = updateCountdown(paused, { type: 'start', now: 100000 });
  assert.equal(resumed.endsAt, 158750);
  assert.deepEqual(updateCountdown(resumed, { type: 'reset' }), ready);
});

test('returning after the deadline finishes once and allows a fresh session', () => {
  const ready = updateCountdown(readyCountdown(25), { type: 'duration', minutes: 5 });
  const running = updateCountdown(ready, { type: 'start', now: 0 });
  assert.equal(updateCountdown(running, { type: 'start', now: 1000 }), running);
  assert.equal(updateCountdown(running, { type: 'duration', minutes: 1 }), running);
  const finished = updateCountdown(running, { type: 'tick', now: 305000 });
  assert.equal(finished.phase, 'finished');
  assert.equal(finished.remainingMs, 0);
  assert.equal(updateCountdown(finished, { type: 'tick', now: 306000 }), finished);
  assert.equal(updateCountdown(finished, { type: 'start', now: 310000 }).endsAt, 610000);
});
