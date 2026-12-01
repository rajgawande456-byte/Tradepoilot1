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
