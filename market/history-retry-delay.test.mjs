import test from 'node:test';
import assert from 'node:assert/strict';
import { historyRetryDelayMs } from './history-retry-delay.mjs';

test('parses Retry-After delta seconds and bounds the wait', () => {
  assert.equal(historyRetryDelayMs('2', 0, 0), 2000);
  assert.equal(historyRetryDelayMs('0', 0, 0), 1000);
  assert.equal(historyRetryDelayMs('90', 0, 0), 10000);
  assert.equal(historyRetryDelayMs('0.2', 0, 0), 1500);
  assert.equal(historyRetryDelayMs('1e2', 0, 0), 1500);
});

test('parses HTTP-date Retry-After against supplied clock', () => {
  const now = Date.UTC(2026, 0, 1, 0, 0, 0);
  assert.equal(historyRetryDelayMs('Thu, 01 Jan 2026 00:00:04 GMT', 0, now), 4000);
  assert.equal(historyRetryDelayMs('Wed, 31 Dec 2025 23:59:59 GMT', 3, now), 1000);
});

test('falls back exponentially for missing or malformed headers', () => {
  assert.equal(historyRetryDelayMs(null, 0, 0), 1500);
  assert.equal(historyRetryDelayMs('not-a-date', 1, 0), 3000);\n  assert.equal(historyRetryDelayMs('tomorrow', 1, 0), 3000);\n  assert.equal(historyRetryDelayMs('Thu, 01 Jan 2026 00:00:04 UTC', 1, 0), 3000);
  assert.equal(historyRetryDelayMs('', 8, 0), 10000);
});

test('invalid retry attempt values safely use the first fallback interval', () => {
  assert.equal(historyRetryDelayMs(null, -1, 0), 1500);
  assert.equal(historyRetryDelayMs(null, 1.5, 0), 1500);
  assert.equal(historyRetryDelayMs(null, Infinity, 0), 1500);
});
