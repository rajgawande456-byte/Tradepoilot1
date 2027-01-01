import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeUpstoxCandles } from './upstox-candles.mjs';

const nowMs = Date.parse('2026-11-27T10:00:00+05:30');
const t915 = Date.parse('2026-11-27T09:15:00+05:30');
const t920 = Date.parse('2026-11-27T09:20:00+05:30');
const t925 = Date.parse('2026-11-27T09:25:00+05:30');

test('normalizes provider ISO, epoch-second and epoch-millisecond timestamps', () => {
  const candles = normalizeUpstoxCandles([
    ['2026-11-27T09:15:00+05:30', 100, 105, 99, 104, 1200, 0],
    [t920 / 1000, 104, 107, 103, 106, 1500, 10],
    [t925, 106, 108, 105, 107, 1800]
  ], { nowMs });

  assert.deepEqual(candles.map(candle => candle.time), [
    Math.floor(t915 / 1000),
    Math.floor(t920 / 1000),
    Math.floor(t925 / 1000)
  ]);
  assert.equal(candles[0].oi, 0);
  assert.equal(candles[2].oi, null);
});

test('rejects missing, zero or negative OHLC and invalid volume or open interest', () => {
  const candles = normalizeUpstoxCandles([
    ['2026-11-27T09:15:00+05:30', 0, 105, 99, 104, 1200, 0],
    ['2026-11-27T09:20:00+05:30', -1, 105, 99, 104, 1200, 0],
    ['2026-11-27T09:25:00+05:30', 100, 105, 99, 104, -1, 0],
    ['2026-11-27T09:30:00+05:30', 100, 105, 99, 104, 1200, -1],
    ['2026-11-27T09:35:00+05:30', 100, 105, 99, 104, null, 0],
    ['2026-11-27T09:40:00+05:30', 100, 105, 99, 104]
  ], { nowMs });

  assert.equal(candles.length, 0);
});

test('rejects impossible OHLC relationships and timestamps outside the accepted range', () => {
  const candles = normalizeUpstoxCandles([
    ['2026-11-27T09:15:00+05:30', 100, 99, 98, 104, 1200, 0],
    ['2026-11-27T09:20:00+05:30', 100, 105, 101, 104, 1200, 0],
    ['1999-12-31T23:59:00Z', 100, 105, 99, 104, 1200, 0],
    ['2026-11-27T10:06:00+05:30', 100, 105, 99, 104, 1200, 0],
    ['not-a-timestamp', 100, 105, 99, 104, 1200, 0]
  ], { nowMs });

  assert.equal(candles.length, 0);
});

test('sorts candles and excludes conflicting duplicate timestamps', () => {
  const candles = normalizeUpstoxCandles([
    ['2026-11-27T09:20:00+05:30', 104, 107, 103, 106, 1500, 0],
    ['2026-11-27T09:15:00+05:30', 100, 105, 99, 104, 1200, 0],
    ['2026-11-27T09:20:00+05:30', 104, 108, 103, 107, 1700, 0]
  ], { nowMs });

  assert.equal(candles.length, 1);
  assert.equal(candles[0].time, Math.floor(t915 / 1000));
});

test('keeps identical duplicate rows only once', () => {
  const row = ['2026-11-27T09:15:00+05:30', 100, 105, 99, 104, 1200, 0];
  const candles = normalizeUpstoxCandles([row, [...row]], { nowMs });
  assert.equal(candles.length, 1);
  assert.equal(candles[0].volume, 1200);
});

test('returns an empty list for a non-array provider payload', () => {
  assert.deepEqual(normalizeUpstoxCandles(null, { nowMs }), []);
});

test('recognizes early epoch-millisecond timestamps before the 1e12 boundary', () => {
  const earlyMs = Date.UTC(2001, 0, 1);
  const candles = normalizeUpstoxCandles([
    [earlyMs, 100, 105, 99, 104, 1200, 0]
  ], { nowMs });

  assert.equal(candles.length, 1);
  assert.equal(candles[0].time, Math.floor(earlyMs / 1000));
});

test('caps caller-supplied future tolerance at five minutes', () => {
  const candles = normalizeUpstoxCandles([
    ['2026-11-27T11:00:00+05:30', 100, 105, 99, 104, 1200, 0]
  ], { nowMs, futureToleranceMs: 24 * 60 * 60 * 1000 });

  assert.equal(candles.length, 0);
});

test('rejects fractional and unsafe integer volume or open-interest counts', () => {
  const rows = [
    ['2026-11-27T09:15:00+05:30', 100, 105, 99, 104, 1200.5, 0],
    ['2026-11-27T09:20:00+05:30', 100, 105, 99, 104, 1200, 10.25],
    ['2026-11-27T09:25:00+05:30', 100, 105, 99, 104, '9007199254740993', 0],
    ['2026-11-27T09:30:00+05:30', 100, 105, 99, 104, 1200, '9007199254740993']
  ];
  assert.deepEqual(normalizeUpstoxCandles(rows, { nowMs }), []);
});

test('rejects coercible non-numeric OHLC, volume, and open-interest values', () => {
  const invalidValues = [true, false, [], [100], {}, { value: 100 }, ''];
  for (const invalid of invalidValues) {
    const rows = [
      ['2026-11-27T09:15:00+05:30', invalid, 105, 99, 104, 1200, 0],
      ['2026-11-27T09:20:00+05:30', 100, invalid, 99, 104, 1200, 0],
      ['2026-11-27T09:25:00+05:30', 100, 105, 99, 104, invalid, 0],
      ['2026-11-27T09:30:00+05:30', 100, 105, 99, 104, 1200, invalid]
    ];
    assert.deepEqual(
      normalizeUpstoxCandles(rows, { nowMs }),
      [],
      `invalid provider value: ${String(invalid)}`
    );
  }
});

test('continues to accept finite numeric strings in provider candle rows', () => {
  const candles = normalizeUpstoxCandles([
    ['2026-11-27T09:15:00+05:30', '100', '105', '99', '104', '1200', '0']
  ], { nowMs });
  assert.equal(candles.length, 1);
  assert.equal(candles[0].close, 104);
  assert.equal(candles[0].volume, 1200);
  assert.equal(candles[0].oi, 0);
});

test('rejects timezone-less, date-only and impossible historical candle timestamps', () => {
  const invalidTimes = [
    '2026-11-27T09:15:00',
    '2026-11-27',
    '2026-02-29T09:15:00+05:30',
    '2026-04-31T09:15:00+05:30',
    '2026-11-27T25:15:00+05:30',
    '2026-11-27T09:15:00+14:01',
    '2026-11-27T09:15:00+15:00'
  ];
  for (const timestamp of invalidTimes) {
    const candles = normalizeUpstoxCandles([
      [timestamp, 100, 105, 99, 104, 1200, 0]
    ], { nowMs });
    assert.deepEqual(candles, [], timestamp);
  }
});

test('accepts valid timezone-qualified historical timestamps at the ISO offset boundary', () => {
  const candles = normalizeUpstoxCandles([
    ['2026-11-26T14:00:00+14:00', 100, 105, 99, 104, 1200, 0]
  ], { nowMs });
  assert.equal(candles.length, 1);
});
