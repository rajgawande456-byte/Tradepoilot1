import test from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedUpstoxFeedUrl } from './upstox-feed-url.mjs';

test('allows secure Upstox-owned websocket hosts', () => {
  assert.equal(isAllowedUpstoxFeedUrl('wss://ws-api.upstox.com/v3/feed'), true);
  assert.equal(isAllowedUpstoxFeedUrl('wss://feed.upstox.com/socket'), true);
});

test('rejects insecure, non-Upstox and malformed feed URLs', () => {
  for (const value of [
    'ws://ws-api.upstox.com/feed',
    'https://ws-api.upstox.com/feed',
    'wss://evil.example/feed',
    'wss://upstox.com.evil.example/feed',
    'wss://user:pass@feed.upstox.com/feed',
    'not a url',
    '',
    null
  ]) {
    assert.equal(isAllowedUpstoxFeedUrl(value), false, String(value));
  }
});
