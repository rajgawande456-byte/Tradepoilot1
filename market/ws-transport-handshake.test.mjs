import test from 'node:test';
import assert from 'node:assert/strict';
import { isWebSocketUpgrade } from './ws-transport.mjs';

const valid = {
  headers: {
    upgrade: 'websocket',
    'sec-websocket-version': '13',
    'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ=='
  }
};

test('accepts a valid RFC 6455 version-13 handshake key', () => {
  assert.equal(isWebSocketUpgrade(valid), true);
});

test('rejects missing or unsupported WebSocket versions', () => {
  for (const version of ['', '8', '12', '14']) {
    assert.equal(isWebSocketUpgrade({ headers: { ...valid.headers, 'sec-websocket-version': version } }), false);
  }
});

test('rejects malformed, non-canonical and whitespace-padded keys', () => {
  for (const key of ['abc', 'AAAAAAAAAAAAAAAAAAAAAA==', 'dGhlIHNhbXBsZSBub25jZQ== ', ' dGhlIHNhbXBsZSBub25jZQ==']) {
    assert.equal(isWebSocketUpgrade({ headers: { ...valid.headers, 'sec-websocket-key': key } }), false);
  }
});

test('handles absent request headers without throwing', () => {
  assert.equal(isWebSocketUpgrade(undefined), false);
  assert.equal(isWebSocketUpgrade({}), false);
});
