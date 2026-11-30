import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('chart bootstrap contains no random synthetic candle generator', () => {
  const start = html.indexOf('const marketNames =');
  const end = html.indexOf('function calcEMA(', start);
  assert.notEqual(start, -1, 'chart bootstrap exists');
  assert.notEqual(end, -1, 'indicator engine follows chart bootstrap');
  const bootstrap = html.slice(start, end);
  assert.doesNotMatch(bootstrap, /\bmakeBars\b/);
  assert.doesNotMatch(bootstrap, /Math\.random\s*\(/);
  assert.doesNotMatch(bootstrap, /\bmarketBases\b/);
  for (const declaration of [
    'let selectedMarket = 0;',
    'let selectedTF = "1m";',
    'let chart;',
    'let candleSeries;',
    'let candles = [];',
    'function scrollToSection(id)'
  ]) assert.ok(bootstrap.includes(declaration), declaration);
});

test('market cards iterate over real supported symbols, not demo price bases', () => {
  const start = html.indexOf('function updateMarketCards()');
  const end = html.indexOf('function updateAnalysis()', start);
  assert.notEqual(start, -1, 'market card updater exists');
  assert.notEqual(end, -1, 'analysis updater follows market card updater');
  const updater = html.slice(start, end);
  assert.match(updater, /marketNames\.forEach/);
  assert.doesNotMatch(updater, /marketBases/);
});
