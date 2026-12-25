import test from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedSymbol } from './stream.mjs';

test('allows only exact string identifiers from the market allow-list', () => {
  for (const symbol of ['NIFTY 50', 'BANKNIFTY', 'FINNIFTY']) {
    assert.equal(isAllowedSymbol(symbol), true);
  }
  for (const symbol of ['', ' nifty 50 ', 'UNKNOWN', 50, true, null, [], ['NIFTY 50'], {}]) {
    assert.equal(isAllowedSymbol(symbol), false);
  }
});

test('does not invoke custom coercion on non-string subscription input', () => {
  let invoked = false;
  const hostile = {
    toString() {
      invoked = true;
      return 'NIFTY 50';
    }
  };
  assert.equal(isAllowedSymbol(hostile), false);
  assert.equal(invoked, false);
});
