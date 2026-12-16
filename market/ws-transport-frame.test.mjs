import test from 'node:test';
import assert from 'node:assert/strict';
import { createWebSocketClient } from './ws-transport.mjs';

function captureFrame(payload) {
  let written;
  const socket = {
    write(buffer) { written = Buffer.from(buffer); }
  };
  createWebSocketClient(socket).send(payload);
  return written;
}

test('encodes payload lengths below the 126-byte extended-length boundary', () => {
  const payload = 'x'.repeat(125);
  const frame = captureFrame(payload);
  assert.equal(frame[0], 0x81);
  assert.equal(frame[1], 125);
  assert.equal(frame.subarray(2).toString(), payload);
});

test('uses the 16-bit extended length at 126 bytes and through 65535 bytes', () => {
  for (const length of [126, 256, 65535]) {
    const payload = 'x'.repeat(length);
    const frame = captureFrame(payload);
    assert.equal(frame[0], 0x81);
    assert.equal(frame[1], 126);
    assert.equal(frame.readUInt16BE(2), length);
    assert.equal(frame.length, 4 + length);
    assert.equal(frame.subarray(4).toString(), payload);
  }
});

test('uses the 64-bit extended length above 65535 bytes', () => {
  const payload = 'x'.repeat(65536);
  const frame = captureFrame(payload);
  assert.equal(frame[0], 0x81);
  assert.equal(frame[1], 127);
  assert.equal(frame.readBigUInt64BE(2), 65536n);
  assert.equal(frame.length, 10 + payload.length);
  assert.equal(frame.subarray(10).toString(), payload);
});
