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
