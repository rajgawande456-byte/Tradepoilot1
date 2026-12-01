import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('stale historical cache status exposes cache age and upstream outage', () => {
  assert.match(html, /historyData\?\.cacheAgeMs/);
  assert.ok(html.includes('CACHED HISTORICAL DATA · "+cacheAgeLabel+" · UPSTREAM UNAVAILABLE'));
  assert.ok(html.includes('age unavailable'));
});

test('fresh historical candles keep a distinct non-cached label', () => {
  assert.ok(html.includes('"HISTORICAL DATA"'));
});
