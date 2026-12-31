import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('expired WebSocket ticks clear the displayed quote and invalidate its live marker', () => {
  const marker = 'LIVE TICK STALE · WAITING FOR FRESH DATA';
  const staleIndex = html.indexOf(marker);
  assert.notEqual(staleIndex, -1, 'stale WebSocket state is explicit');
  const start = html.lastIndexOf('const priceEl = document.getElementById("price" + selectedMarket);', staleIndex);
  const staleBlock = html.slice(start, staleIndex + marker.length);
  assert.notEqual(start, -1, 'stale handler clears the selected price');
  assert.match(staleBlock, /priceEl\.textContent = "—"/);
  assert.match(staleBlock, /priceEl\.dataset\.liveTickAt = "0"/);
  assert.match(staleBlock, /priceEl\.dataset\.live = "false"/);
});

test('REST refresh is allowed to revalidate after a WebSocket tick becomes stale', () => {
  const staleIndex = html.indexOf('LIVE TICK STALE · WAITING FOR FRESH DATA');
  const refreshIndex = html.indexOf('const recentWsTick = Number(priceEl?.dataset.liveTickAt || 0);');
  assert.notEqual(staleIndex, -1);
  assert.notEqual(refreshIndex, -1);
  assert.match(html.slice(staleIndex, staleIndex + 500), /WAITING FOR FRESH DATA/);
  assert.match(html.slice(refreshIndex, refreshIndex + 500), /Date\.now\(\) - recentWsTick < 20000/);
});

test('stale watchdog consumes its timestamp so the transition runs only once', () => {
  const staleIndex = html.indexOf('LIVE TICK STALE · WAITING FOR FRESH DATA');
  const resetIndex = html.lastIndexOf('lastAcceptedTickReceivedAt = 0;', staleIndex);
  assert.notEqual(staleIndex, -1);
  assert.notEqual(resetIndex, -1, 'stale transition resets the watchdog timestamp');
  assert.ok(resetIndex < staleIndex, 'watchdog reset occurs before stale UI updates');
});

test('REST snapshot price parser rejects coercible non-numeric values', () => {
  const parserIndex = html.indexOf('const rawPrice=q.lastPrice ?? q.last_price ?? q.ltp ?? q.price;');
  assert.notEqual(parserIndex, -1, 'snapshot parser reads the provider price field');
  const parserBlock = html.slice(parserIndex, parserIndex + 500);
  assert.match(parserBlock, /typeof rawPrice==='number'/);
  assert.match(parserBlock, /typeof rawPrice==='string'&&rawPrice\.trim\(\)!==''/);
  assert.match(parserBlock, /Number\.isFinite\(p\)&&p>0/);
  assert.doesNotMatch(parserBlock, /Number\(q\.lastPrice/);
});

test('REST trade-time formatter rejects timestamps more than one minute in the future', () => {
  const guard = html.indexOf("if(date.getTime()>Date.now()+60000)return '';");
  assert.notEqual(guard, -1, 'future provider timestamps are rejected');
  const formatter = html.slice(html.indexOf('function formatTradeTime(value){'), guard + 60);
  assert.match(formatter, /!Number\.isFinite\(date\.getTime\(\)\)/);
  assert.match(formatter, /date\.getTime\(\)>Date\.now\(\)\+60000/);
});
