import test from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedUpstoxFeedUrl } from './upstox-feed-url.mjs';

test('allows only secure approved Upstox websocket hosts', () => {
  assert.equal(isAllowedUpstoxFeedUrl('wss://ws-api.upstox.com/v3/feed'), true);
  assert.equal(isAllowedUpstoxFeedUrl('wss://feed.upstox.com/socket'), true);
});

test('rejects insecure, non-approved, credentialed and nonstandard-port URLs', () => {
  for (const value of [
    'ws://ws-api.upstox.com/feed',
    'https://ws-api.upstox.com/feed',
    'wss://evil.example/feed',
    'wss://upstox.com.evil.example/feed',
    'wss://unrelated.upstox.com/feed',
    'wss://feed.upstox.com:8443/socket',
    'wss://feed.upstox.com/socket#fragment',
    'wss://user:pass@feed.upstox.com/feed',
    'not a url',
    '',
    null
  ]) {
    assert.equal(isAllowedUpstoxFeedUrl(value), false, String(value));
  }
});
