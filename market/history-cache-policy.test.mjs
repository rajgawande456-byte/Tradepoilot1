import test from 'node:test';
import assert from 'node:assert/strict';
import { isTransientHistoryFailure } from './history-cache-policy.mjs';

test('treats upstream 5xx and rate limiting as transient', () => {
  assert.equal(isTransientHistoryFailure({ status: 408 }), true);
  assert.equal(isTransientHistoryFailure({ status: 429 }), true);
  assert.equal(isTransientHistoryFailure({ status: 502 }), true);
  assert.equal(isTransientHistoryFailure({ status: 503 }), true);
  assert.equal(isTransientHistoryFailure({ status: 504 }), true);
});

test('treats fetch and timeout failures as transient', () => {
  for (const name of ['TypeError', 'AbortError', 'TimeoutError']) {
    assert.equal(isTransientHistoryFailure({ name }), true, name);
  }
});

test('recognizes direct and nested network error codes', () => {
  assert.equal(isTransientHistoryFailure({ code: 'ENOTFOUND' }), true);
  assert.equal(isTransientHistoryFailure({ cause: { code: 'ETIMEDOUT' } }), true);
});

test('does not mask client or validation failures with stale history', () => {
  assert.equal(isTransientHistoryFailure({ status: 400 }), false);
  assert.equal(isTransientHistoryFailure({ status: 404 }), false);
  assert.equal(isTransientHistoryFailure({ status: 401 }), false);
  assert.equal(isTransientHistoryFailure({ status: 422 }), false);
  assert.equal(isTransientHistoryFailure({ status: 403 }), false);
  assert.equal(isTransientHistoryFailure({ code: 'INVALID_CANDLE' }), false);
  assert.equal(isTransientHistoryFailure(new Error('unknown error')), false);
});
