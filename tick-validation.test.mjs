import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTick } from './tick.mjs';

const valid = {
  symbol: 'NIFTY 50',
  sequence: 42,
  price: 25000,
  asOf: '2026-12-02T08:00:00.000Z'
};

test('accepts a safe integer sequence', () => {
  assert.equal(normalizeTick(valid).sequence, 42);
});

test('rejects sequence values outside JavaScript safe integer range', () => {
  assert.throws(
    () => normalizeTick({ ...valid, sequence: Number.MAX_SAFE_INTEGER + 1 }),
    error => error.code === 'INVALID_PROVIDER_EVENT'
  );
});

test('rejects fractional, negative and non-numeric sequences', () => {
  for (const sequence of [1.5, -1, 'not-a-sequence']) {
    assert.throws(
      () => normalizeTick({ ...valid, sequence }),
      error => error.code === 'INVALID_PROVIDER_EVENT'
    );
  }
});
