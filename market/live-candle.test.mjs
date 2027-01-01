import test from 'node:test';
import assert from 'node:assert/strict';
import { applyLiveTick as applyLiveTickCore, mergeHistoryWithLiveCandle } from './live-candle.mjs';

const tick = (overrides = {}) => ({
  symbol: 'NIFTY 50', sequence: 10, price: 25001.5,
  asOf: '2026-11-27T09:15:20+05:30', provider: 'UPSTOX V3 WS', freshnessMs: 10000, ...overrides
});
const options = { symbol: 'NIFTY 50', intervalSeconds: 60 };

// Keep historical fixtures deterministic while exercising consumer-side age checks.
function applyLiveTick(args) {
  const timestampMs = Date.parse(args.tick?.asOf);
  const fixtureNow = timestampMs + (args.tick?.freshnessMs ?? 0);
  return applyLiveTickCore({ ...args, nowMs: args.nowMs ?? fixtureNow });
}

test('creates a live OHLC candle without inventing volume', () => {
  const result = applyLiveTick({ ...options, tick: tick() });
  assert.equal(result.accepted, true);
  assert.equal(result.candles.length, 1);
  assert.deepEqual(
    [result.liveCandle.open, result.liveCandle.high, result.liveCandle.low, result.liveCandle.close],
    [25001.5, 25001.5, 25001.5, 25001.5]
  );
  assert.equal(result.liveCandle.volume, null);
});

test('updates the current candle OHLC and preserves historical volume', () => {
  const historical = [{
    time: Math.floor(Date.parse('2026-11-27T09:15:00+05:30') / 1000),
    open: 24990, high: 25000, low: 24980, close: 24995, volume: 1234
  }];
  const result = applyLiveTick({
    ...options, candles: historical,
    tick: tick({ price: 25002, sequence: 11, asOf: '2026-11-27T09:15:25+05:30' })
  });
  assert.equal(result.accepted, true);
  assert.equal(result.candles.length, 1);
  assert.deepEqual(
    [result.liveCandle.open, result.liveCandle.high, result.liveCandle.low, result.liveCandle.close, result.liveCandle.volume],
    [24990, 25002, 24980, 25002, 1234]
  );
});

test('normalizes numeric-string history fields when applying a live tick', () => {
  const time = Math.floor(Date.parse('2026-11-27T09:15:00+05:30') / 1000);
  const candles = [{ time: String(time), open: '24990', high: '25000', low: '24980', close: '24995', volume: '1234' }];
  const result = applyLiveTick({
    ...options, candles,
    tick: tick({ price: 25002, sequence: 11, asOf: '2026-11-27T09:15:25+05:30' })
  });
  assert.equal(result.accepted, true);
  for (const field of ['time', 'open', 'high', 'low', 'close', 'volume']) {
    assert.equal(typeof result.liveCandle[field], 'number', field);
  }
  assert.deepEqual(
    [result.liveCandle.open, result.liveCandle.high, result.liveCandle.low, result.liveCandle.close, result.liveCandle.volume],
    [24990, 25002, 24980, 25002, 1234]
  );
});

test('rejects malformed last chart candle instead of propagating invalid OHLC values', () => {
  const malformedCandles = [
    [{ time: 1795751100, open: 25000, high: 24990, low: 24980, close: 25000, volume: 100 }],
    [{ time: 1795751100, open: 25000, high: true, low: 24980, close: 25000, volume: 100 }],
    [{ time: 1795751100, open: 25000, high: 25010, low: 24980, close: 25000, volume: -1 }]
  ];
  for (const candles of malformedCandles) {
    const result = applyLiveTick({ ...options, candles, tick: tick() });
    assert.equal(result.accepted, false);
    assert.equal(result.reason, 'invalid_last_candle');
    assert.equal(result.candles, undefined);
  }
});

test('rejects duplicate or out-of-order chart history before live updates', () => {
  const first = {
    time: Math.floor(Date.parse('2026-11-27T09:15:00+05:30') / 1000),
    open: 24990, high: 25000, low: 24980, close: 24995, volume: 100
  };
  const next = {
    time: first.time + 60,
    open: 24995, high: 25005, low: 24990, close: 25000, volume: 120
  };
  for (const candles of [
    [first, { ...first, close: 24996 }],
    [next, first]
  ]) {
    const result = applyLiveTick({ ...options, candles, tick: tick() });
    assert.equal(result.accepted, false);
    assert.equal(result.reason, 'invalid_candle_order');
  }
});

test('starts a new interval candle when the timestamp enters the next bucket', () => {
  const first = applyLiveTick({ ...options, tick: tick() });
  const second = applyLiveTick({
    ...options,
    candles: first.candles, lastSequence: first.lastSequence, lastTickAtMs: first.lastTickAtMs,
    tick: tick({ sequence: 11, price: 25005, asOf: '2026-11-27T09:16:02+05:30' })
  });
  assert.equal(second.accepted, true);
  assert.equal(second.candles.length, 2);
  assert.equal(second.liveCandle.open, 25005);
  assert.equal(second.liveCandle.volume, null);
});

test('rejects ticks outside NSE regular weekday hours', () => {
  for (const asOf of [
    '2026-11-27T09:14:59+05:30',
    '2026-11-27T15:30:00+05:30',
    '2026-11-28T09:30:00+05:30'
  ]) {
    const result = applyLiveTick({ ...options, tick: tick({ asOf }) });
    assert.equal(result.accepted, false, asOf);
    assert.equal(result.reason, 'outside_nse_session', asOf);
  }
});

test('accepts the NSE regular-session opening and final minute', () => {
  for (const asOf of [
    '2026-11-27T09:15:00+05:30',
    '2026-11-27T15:29:59+05:30'
  ]) {
    const result = applyLiveTick({ ...options, tick: tick({ asOf }) });
    assert.equal(result.accepted, true, asOf);
  }
});

test('rejects missing timestamps instead of substituting local receipt time', () => {
  const result = applyLiveTick({ ...options, tick: tick({ asOf: undefined }) });
  assert.equal(result.accepted, false);
  assert.equal(result.reason, 'missing_timestamp');
});

test('rejects a tick that becomes stale while in transit', () => {
  const asOf = '2026-11-27T09:15:20+05:30';
  const result = applyLiveTick({
    ...options,
    tick: tick({ asOf, freshnessMs: 1000 }),
    nowMs: Date.parse(asOf) + 16000
  });
  assert.equal(result.accepted, false);
  assert.equal(result.reason, 'stale_or_future_tick');
});

test('rejects stale, future, wrong-symbol and provider-less ticks', () => {
  for (const candidate of [
    tick({ freshnessMs: 20000 }),
    tick({ freshnessMs: -1 }),
    tick({ freshnessMs: undefined }),
    tick({ symbol: 'BANKNIFTY' }),
    tick({ provider: '' })
  ]) assert.equal(applyLiveTick({ ...options, tick: candidate }).accepted, false);
});

test('rejects duplicate sequence and backward exchange timestamps', () => {
  assert.equal(
    applyLiveTick({ ...options, lastSequence: 10, tick: tick({ sequence: 10 }) }).reason,
    'out_of_order_sequence'
  );
  assert.equal(
    applyLiveTick({
      ...options, lastTickAtMs: Date.parse('2026-11-27T09:15:25+05:30'),
      tick: tick({ asOf: '2026-11-27T09:15:20+05:30' })
    }).reason,
    'out_of_order_timestamp'
  );
});

test('accepts a restarted backend sequence only when exchange time advances', () => {
  const result = applyLiveTick({
    ...options,
    lastSequence: 500,
    lastTickAtMs: Date.parse('2026-11-27T09:15:15+05:30'),
    tick: tick({ sequence: 1, asOf: '2026-11-27T09:15:25+05:30' })
  });
  assert.equal(result.accepted, true);
  assert.equal(result.lastSequence, 1);
});

test('rejects a restarted backend sequence when exchange time does not advance', () => {
  const result = applyLiveTick({
    ...options,
    lastSequence: 500,
    lastTickAtMs: Date.parse('2026-11-27T09:15:25+05:30'),
    tick: tick({ sequence: 1, asOf: '2026-11-27T09:15:20+05:30' })
  });
  assert.equal(result.accepted, false);
  assert.equal(result.reason, 'out_of_order_sequence');
});

test('anchors hourly candles to the NSE 09:15 IST session open', () => {
  const result = applyLiveTick({
    symbol: 'NIFTY 50',
    intervalSeconds: 3600,
    tick: tick({ asOf: '2026-11-27T10:20:00+05:30' })
  });
  assert.equal(result.accepted, true);
  assert.equal(result.liveCandle.time, Math.floor(Date.parse('2026-11-27T10:15:00+05:30') / 1000));
});

test('rejects a tick whose candle bucket predates the chart', () => {
  const later = [{
    time: Math.floor(Date.parse('2026-11-27T09:16:00+05:30') / 1000),
    open: 25000, high: 25010, low: 24990, close: 25005, volume: 500
  }];
  const result = applyLiveTick({
    ...options, candles: later,
    tick: tick({ asOf: '2026-11-27T09:15:20+05:30' })
  });
  assert.equal(result.accepted, false);
  assert.equal(result.reason, 'older_than_chart');
});


test('merges a live tick received during history loading into the matching candle', () => {
  const history = [{ time: 1795751100, open: 25000, high: 25010, low: 24990, close: 25002, volume: 1200 }];
  const live = { time: 1795751100, open: 25000, high: 25018, low: 24985, close: 25015, volume: null };
  const merged = mergeHistoryWithLiveCandle(history, live);
  assert.equal(merged.length, 1);
  assert.deepEqual([merged[0].open, merged[0].high, merged[0].low, merged[0].close, merged[0].volume], [25000, 25018, 24985, 25015, 1200]);
  assert.equal(history[0].close, 25002, 'does not mutate fetched history');
});

test('appends a newer live candle without inventing volume', () => {
  const history = [{ time: 1795751100, open: 25000, high: 25010, low: 24990, close: 25002, volume: 1200 }];
  const live = { time: 1795751160, open: 25015, high: 25020, low: 25012, close: 25018, volume: null };
  const merged = mergeHistoryWithLiveCandle(history, live);
  assert.equal(merged.length, 2);
  assert.equal(merged[1].close, 25018);
  assert.equal(merged[1].volume, null);
});

test('does not insert an older live candle ahead of newer history', () => {
  const history = [
    { time: 1795751100, open: 25000, high: 25010, low: 24990, close: 25002, volume: 1200 },
    { time: 1795751160, open: 25015, high: 25020, low: 25012, close: 25018, volume: 1400 }
  ];
  const live = { time: 1795751100, open: 25000, high: 25012, low: 24988, close: 25004, volume: null };
  const merged = mergeHistoryWithLiveCandle(history, live);
  assert.equal(merged.length, 2);
  assert.equal(merged[1].close, 25018);
  assert.equal(merged[0].close, 25002);
});

test('rejects malformed live candle data and keeps valid historical bars', () => {
  const history = [{ time: 1795751100, open: 25000, high: 25010, low: 24990, close: 25002, volume: 1200 }];
  const merged = mergeHistoryWithLiveCandle(history, { time: 1795751160, open: 25015, high: 25010, low: 25012, close: 25018, volume: null });
  assert.deepEqual(merged, history);
});

test('rejects coercible non-numeric OHLCV fields during history reconciliation', () => {
  const valid = { time: 1795751100, open: 25000, high: 25010, low: 24990, close: 25002, volume: 1200 };
  for (const field of ['time', 'open', 'high', 'low', 'close', 'volume']) {
    for (const invalid of [true, false, [], [25000], {}, '']) {
      const malformed = { ...valid, [field]: invalid };
      assert.deepEqual(
        mergeHistoryWithLiveCandle([malformed], null),
        [],
        `rejects ${field}=${JSON.stringify(invalid)}`
      );
    }
  }
});

test('continues accepting finite numeric strings from serialized chart history', () => {
  const candle = { time: '1795751100', open: '25000', high: '25010', low: '24990', close: '25002', volume: '1200' };
  const merged = mergeHistoryWithLiveCandle([candle], null);
  assert.equal(merged.length, 1);
  assert.deepEqual(
    [merged[0].time, merged[0].open, merged[0].high, merged[0].low, merged[0].close, merged[0].volume],
    [1795751100, 25000, 25010, 24990, 25002, 1200]
  );
});

test('de-duplicates historical timestamps and rejects invalid volume', () => {
  const merged = mergeHistoryWithLiveCandle([
    { time: 1795751100, open: 25000, high: 25010, low: 24990, close: 25002, volume: 1200 },
    { time: 1795751100, open: 25000, high: 25012, low: 24990, close: 25004, volume: 1300 },
    { time: 1795751160, open: 25015, high: 25020, low: 25012, close: 25018, volume: -1 }
  ], null);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].close, 25004);
  assert.equal(merged[0].volume, 1300);
});

test('rejects timezone-less live tick timestamps instead of using server local time', () => {
  for (const asOf of [
    '2026-11-27T09:15:20',
    '2026-11-27 09:15:20',
    '2026-11-27T09:15:20.000'
  ]) {
    const result = applyLiveTick({ ...options, tick: tick({ asOf }) });
    assert.equal(result.accepted, false, asOf);
    assert.equal(result.reason, 'invalid_timestamp', asOf);
  }
});

test('rejects impossible calendar dates in live tick timestamps', () => {
  for (const asOf of [
    '2026-02-29T09:15:20+05:30',
    '2026-04-31T09:15:20+05:30',
    '2026-11-27T25:15:20+05:30'
  ]) {
    const result = applyLiveTick({ ...options, tick: tick({ asOf }) });
    assert.equal(result.accepted, false, asOf);
    assert.equal(result.reason, 'invalid_timestamp', asOf);
  }
});
