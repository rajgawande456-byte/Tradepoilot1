import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUpstoxCandles } from './upstox-candles.mjs';

const nowMs = Date.parse('2026-11-27T10:00:00+05:30');
const epochMs = Date.UTC(2001, 0, 1);
const epochSeconds = Math.floor(Date.parse('2026-11-27T09:15:00+05:30') / 1000);

test('normalizes numeric-string milliseconds and seconds without changing units', () => {
  const rows = [
    [String(epochMs), 100, 105, 99, 104, 1200, 0],
    [String(epochSeconds), 101, 106, 100, 105, 1300, 0]
  ];
  const candles = normalizeUpstoxCandles(rows, { nowMs });

  assert.deepEqual(candles.map(c => c.time), [
    Math.floor(epochMs / 1000),
    epochSeconds
  ]);
});

test('rejects numeric timestamp strings that overflow finite number range', () => {
  const candles = normalizeUpstoxCandles([
    ['9'.repeat(400), 100, 105, 99, 104, 1200, 0]
  ], { nowMs });

  assert.deepEqual(candles, []);
});
