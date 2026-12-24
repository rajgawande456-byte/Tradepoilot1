import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTick, validateSequenceAndFreshness } from './tick.mjs';

const recent = offsetMs => new Date(Date.now() + offsetMs).toISOString();

test('accepts increasing sequence and non-regressing exchange timestamp', () => {
  const first = normalizeTick({ symbol: 'NIFTY 50', sequence: 10, price: 25000, asOf: recent(-1000) });
  const second = normalizeTick({ symbol: 'NIFTY 50', sequence: 11, price: 25001, asOf: recent(-500) });
  validateSequenceAndFreshness(first, null, 15000);
  assert.doesNotThrow(() => validateSequenceAndFreshness(second, first.sequence, 15000, Date.parse(first.asOf)));
});

test('rejects newer sequence carrying an older exchange timestamp', () => {
  const first = normalizeTick({ symbol: 'NIFTY 50', sequence: 20, price: 25000, asOf: recent(-500) });
  const replay = normalizeTick({ symbol: 'NIFTY 50', sequence: 21, price: 24999, asOf: recent(-1000) });
  assert.throws(
    () => validateSequenceAndFreshness(replay, first.sequence, 15000, Date.parse(first.asOf)),
    error => error.code === 'OUT_OF_ORDER_TIMESTAMP'
  );
});

test('allows equal exchange timestamps when provider sequence increases', () => {
  const timestamp = recent(-500);
  const first = normalizeTick({ symbol: 'NIFTY 50', sequence: 30, price: 25000, asOf: timestamp });
  const second = normalizeTick({ symbol: 'NIFTY 50', sequence: 31, price: 25002, asOf: timestamp });
  assert.doesNotThrow(() => validateSequenceAndFreshness(second, first.sequence, 15000, Date.parse(first.asOf)));
});

test('normalizes Unix epoch milliseconds without Date.parse numeric ambiguity', () => {
  const epochMs = Date.now() - 1000;
  const tick = normalizeTick({ symbol: 'NIFTY 50', sequence: 40, price: 25000, timestamp: epochMs });
  assert.equal(Date.parse(tick.asOf), epochMs);
});

test('normalizes Unix epoch seconds to milliseconds', () => {
  const epochSeconds = Math.floor((Date.now() - 1000) / 1000);
  const tick = normalizeTick({ symbol: 'NIFTY 50', sequence: 41, price: 25000, timestamp: epochSeconds });
  assert.equal(Date.parse(tick.asOf), epochSeconds * 1000);
});

test('rejects ambiguous or unsafe numeric epoch timestamps', () => {
  assert.throws(
    () => normalizeTick({ symbol: 'NIFTY 50', sequence: 42, price: 25000, timestamp: 123456 }),
    error => error.code === 'INVALID_PROVIDER_EVENT'
  );
  assert.throws(
    () => normalizeTick({ symbol: 'NIFTY 50', sequence: 43, price: 25000, timestamp: Number.MAX_SAFE_INTEGER + 1 }),
    error => error.code === 'INVALID_PROVIDER_EVENT'
  );
});

test('rejects coercible non-numeric symbols, prices and sequences', () => {
  const timestamp = Date.now() - 1000;
  for (const symbol of [true, 50, {}, []]) {
    assert.throws(
      () => normalizeTick({ symbol, sequence: 44, price: 25000, timestamp }),
      error => error.code === 'INVALID_PROVIDER_EVENT'
    );
  }
  for (const price of [true, false, [], [25000], {}, '']) {
    assert.throws(
      () => normalizeTick({ symbol: 'NIFTY 50', sequence: 45, price, timestamp }),
      error => error.code === 'INVALID_PROVIDER_EVENT'
    );
  }
  for (const sequence of [true, false, [], [46], {}, '']) {
    assert.throws(
      () => normalizeTick({ symbol: 'NIFTY 50', sequence, price: 25000, timestamp }),
      error => error.code === 'INVALID_PROVIDER_EVENT'
    );
  }
});

test('accepts numeric strings from providers without accepting boolean coercion', () => {
  const timestamp = Date.now() - 1000;
  const tick = normalizeTick({
    symbol: 'NIFTY 50',
    sequence: '47',
    price: '25001.5',
    timestamp
  });
  assert.equal(tick.sequence, 47);
  assert.equal(tick.price, 25001.5);
});

test('rejects empty, oversized, and control-character market symbols', () => {
  const timestamp = Date.now() - 1000;
  for (const symbol of ['', '   ', 'NIFTY\n50', 'BANK\u000050', 'X'.repeat(129)]) {
    assert.throws(
      () => normalizeTick({ symbol, sequence: 48, price: 25000, timestamp }),
      error => error.code === 'INVALID_PROVIDER_EVENT'
    );
  }
});

test('preserves ordinary provider symbols with spaces and separators', () => {
  const timestamp = Date.now() - 1000;
  const tick = normalizeTick({
    symbol: 'NSE_INDEX|Nifty 50',
    sequence: 49,
    price: 25000,
    timestamp
  });
  assert.equal(tick.symbol, 'NSE_INDEX|Nifty 50');
});

test('rejects impossible calendar dates and invalid ISO time components', () => {
  const invalidTimestamps = [
    '2026-02-29T10:00:00Z',
    '2026-04-31T10:00:00Z',
    '2026-13-01T10:00:00Z',
    '2026-01-01T24:00:00Z',
    '2026-01-01T10:60:00Z',
    '2026-01-01T10:00:60Z',
    '2026-01-01T10:00:00+14:01',
    '2026-01-01T10:00:00+05:60'
  ];
  for (const timestamp of invalidTimestamps) {
    assert.throws(
      () => normalizeTick({ symbol: 'NIFTY 50', sequence: 50, price: 25000, timestamp }),
      error => error.code === 'INVALID_PROVIDER_EVENT'
    );
  }
});

test('accepts leap-day timestamps only in leap years', () => {
  const valid = normalizeTick({
    symbol: 'NIFTY 50',
    sequence: 51,
    price: 25000,
    timestamp: '2024-02-29T10:00:00+05:30'
  });
  assert.equal(valid.asOf, '2024-02-29T04:30:00.000Z');
});
