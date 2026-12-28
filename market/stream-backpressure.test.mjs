import test from 'node:test';
import assert from 'node:assert/strict';
import { createMarketStream } from './stream.mjs';

test('removes and closes a client when its socket applies backpressure', () => {
  const stream = createMarketStream({ provider: {}, maxAgeMs: 15000 });
  const closed = [];
  const client = {
    send() { return true; },
    close(code) { closed.push(code); }
  };

  stream.addClient(client, 'NIFTY 50');
  assert.equal(stream.clientCount(), 1);

  stream.publish({
    symbol: 'NIFTY 50',
    sequence: 1,
    price: 25000,
    timestamp: Date.now()
  });

  // Simulate a saturated socket on the next tick.
  client.send = () => false;
  stream.publish({
    symbol: 'NIFTY 50',
    sequence: 2,
    price: 25001,
    timestamp: Date.now()
  });

  assert.equal(stream.clientCount(), 0);
  assert.deepEqual(closed, [1013]);
});

test('does not retain a client when its initial status frame is backpressured', () => {
  const stream = createMarketStream({ provider: {} });
  const closed = [];
  const client = {
    send() { return false; },
    close(code) { closed.push(code); }
  };

  const cleanup = stream.addClient(client, 'NIFTY 50');

  assert.equal(stream.clientCount(), 0);
  assert.deepEqual(closed, [1013]);
  cleanup();
  assert.equal(stream.clientCount(), 0);
});


test('detects real ws bufferedAmount backpressure when send returns undefined', () => {
  const stream = createMarketStream({ provider: {}, maxAgeMs: 15000 });
  const closed = [];
  const client = {
    bufferedAmount: 0,
    send() { this.bufferedAmount = 1024 * 1024; },
    close(code) { closed.push(code); }
  };

  stream.addClient(client, 'NIFTY 50');
  assert.equal(stream.clientCount(), 1);
  stream.publish({ symbol: 'NIFTY 50', sequence: 1, price: 25000, timestamp: Date.now() });
  assert.equal(stream.clientCount(), 0);
  assert.deepEqual(closed, [1013]);
});

test('closes an initially backpressured ws client using bufferedAmount', () => {
  const stream = createMarketStream({ provider: {} });
  const closed = [];
  const client = {
    bufferedAmount: 1024 * 1024,
    send() {},
    close(code) { closed.push(code); }
  };
  stream.addClient(client, 'NIFTY 50');
  assert.equal(stream.clientCount(), 0);
  assert.deepEqual(closed, [1013]);
});


test('does not enqueue another tick when bufferedAmount is already saturated', () => {
  const stream = createMarketStream({ provider: {}, maxAgeMs: 15000 });
  const closed = [];
  let sendCalls = 0;
  const client = {
    bufferedAmount: 1024 * 1024,
    send() { sendCalls += 1; },
    close(code) { closed.push(code); }
  };

  // The initial status frame is rejected before send() is called.
  stream.addClient(client, 'NIFTY 50');
  assert.equal(sendCalls, 0);
  assert.equal(stream.clientCount(), 0);
  assert.deepEqual(closed, [1013]);
});

test('does not enqueue a tick when a connected client buffer becomes saturated', () => {
  const stream = createMarketStream({ provider: {}, maxAgeMs: 15000 });
  const closed = [];
  let sendCalls = 0;
  const client = {
    bufferedAmount: 0,
    send() { sendCalls += 1; },
    close(code) { closed.push(code); }
  };

  stream.addClient(client, 'NIFTY 50');
  assert.equal(sendCalls, 1);
  client.bufferedAmount = 1024 * 1024;
  stream.publish({ symbol: 'NIFTY 50', sequence: 1, price: 25000, timestamp: Date.now() });

  assert.equal(sendCalls, 1);
  assert.equal(stream.clientCount(), 0);
  assert.deepEqual(closed, [1013]);
});
