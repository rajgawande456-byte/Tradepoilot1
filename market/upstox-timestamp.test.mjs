import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeUpstoxFeedTick,
  toEpochMilliseconds
} from './upstox-timestamp.mjs';

const now = Date.parse('2026-11-26T00:00:00.000Z');
const iso = new Date(now).toISOString();

test('converts Upstox seconds, milliseconds, microseconds, nanoseconds and ISO timestamps', () => {
  const cases = [
    now / 1000,
    now,
    now * 1000,
    now * 1e6,
    iso
  ];

  for (const value of cases) {
    assert.equal(toEpochMilliseconds(value), now, String(value));
  }
});

test('normalizes a provider tick using the envelope timestamp first', () => {
  const tick = normalizeUpstoxFeedTick(
    'NIFTY 50',
    { ltp: '26123.45', ltt: now - 5000 },
    now,
    now
  );

  assert.deepEqual(tick, {
    symbol: 'NIFTY 50',
    price: 26123.45,
    asOf: iso
  });
});

test('falls back to instrument trade time only when envelope timestamp is malformed', () => {
  const tick = normalizeUpstoxFeedTick(
    'BANKNIFTY',
    { ltp: 58000, ltt: now },
    'not-a-provider-time',
    now
  );

  assert.equal(tick?.asOf, iso);
});

test('does not fabricate a timestamp when provider timestamps are missing', () => {
  assert.equal(normalizeUpstoxFeedTick('NIFTY 50', { ltp: 26000 }, null, now), null);
  assert.equal(normalizeUpstoxFeedTick('NIFTY 50', { ltp: 26000, ltt: 'invalid' }, undefined, now), null);
});

test('rejects coercible non-number quote values', () => {
  for (const price of [true, false, [], [26100], {}, '']) {
    assert.equal(
      normalizeUpstoxFeedTick('NIFTY 50', { ltp: price, ltt: now }, null, now),
      null,
      String(price)
    );
  }
});

test('rejects invalid prices, invalid symbols, pre-2000 timestamps and far-future timestamps', () => {
  for (const price of [0, -1, NaN, Infinity, 'not-a-price']) {
    assert.equal(
      normalizeUpstoxFeedTick('NIFTY 50', { ltp: price, ltt: now }, null, now),
      null,
      String(price)
    );
  }

  assert.equal(normalizeUpstoxFeedTick('', { ltp: 100, ltt: now }, null, now), null);
  assert.equal(normalizeUpstoxFeedTick('NIFTY 50', { ltp: 100, ltt: '1999-12-31T23:59:59Z' }, null, now), null);
  assert.equal(normalizeUpstoxFeedTick('NIFTY 50', { ltp: 100, ltt: now + 60001 }, null, now), null);
});

test('uses a valid provider trade timestamp when envelope timestamp is absent', () => {
  const tick = normalizeUpstoxFeedTick(
    'FINNIFTY',
    { ltp: 24000, ltt: now / 1000 },
    undefined,
    now
  );

  assert.equal(tick?.asOf, iso);
});


test('converts numeric timestamp strings across supported epoch units', () => {
  for (const value of [
    String(now / 1000),
    String(now),
    String(now * 1000),
    String(now * 1e6),
    `  ${now}  `
  ]) {
    assert.equal(toEpochMilliseconds(value), now, JSON.stringify(value));
  }
});

test('rejects ISO timestamps without an explicit timezone', () => {
  for (const value of [
    '2026-11-26T00:00:00',
    '2026-11-26',
    'tomorrow',
    ''
  ]) {
    assert.equal(toEpochMilliseconds(value), NaN, JSON.stringify(value));
  }
});

test('accepts timezone-qualified ISO timestamps with UTC offsets', () => {
  assert.equal(
    toEpochMilliseconds('2026-11-26T05:30:00+05:30'),
    now
  );
});

test('rejects impossible calendar dates and out-of-range time or offset fields', () => {
  for (const value of [
    '2026-02-29T12:00:00Z',
    '2024-02-30T12:00:00Z',
    '2026-13-01T12:00:00Z',
    '2026-04-31T12:00:00Z',
    '2026-11-26T24:00:00Z',
    '2026-11-26T12:60:00Z',
    '2026-11-26T12:00:60Z',
    '2026-11-26T12:00:00+24:00',
    '2026-11-26T12:00:00+05:60'
  ]) {
    assert.equal(toEpochMilliseconds(value), NaN, value);
  }

  assert.equal(
    toEpochMilliseconds('2024-02-29T12:00:00Z'),
    Date.parse('2024-02-29T12:00:00Z')
  );
});

test('enforces the ISO-8601 timezone offset boundary', () => {
  assert.equal(
    toEpochMilliseconds('2026-11-26T14:00:00+14:00'),
    Date.parse('2026-11-26T00:00:00Z')
  );
  for (const value of [
    '2026-11-26T14:01:00+14:01',
    '2026-11-26T00:00:00+14:30',
    '2026-11-26T00:00:00+15:00',
    '2026-11-26T00:00:00-15:00'
  ]) {
    assert.equal(toEpochMilliseconds(value), NaN, value);
  }
});

test('normalizes fractional ISO timestamps with positive and negative UTC offsets', () => {
  const cases = [
    ['2026-11-26T05:30:00.1+05:30', Date.parse('2026-11-26T00:00:00.100Z')],
    ['2026-11-26T05:30:00.123+05:30', Date.parse('2026-11-26T00:00:00.123Z')],
    ['2026-11-25T19:00:00.456-05:00', Date.parse('2026-11-26T00:00:00.456Z')],
    ['2026-11-26T00:00:00.123456789Z', Date.parse('2026-11-26T00:00:00.123Z')]
  ];

  for (const [value, expected] of cases) {
    assert.equal(toEpochMilliseconds(value), expected, value);
  }
});
