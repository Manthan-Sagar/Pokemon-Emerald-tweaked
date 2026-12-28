import assert from 'node:assert/strict';
import test from 'node:test';
import { hasSceneDetail } from './frameQuality.mjs';

test('a minimap and isolated specks do not hide a blank transition', () => {
  for (const value of [0, 17, 255]) {
    const frame = new Uint8Array(64 * 64 * 4).fill(value);
    for (let i = 3; i < frame.length; i += 4) frame[i] = 255;
    frame.fill(255 - value, 0, 16 * 64 * 4);
    frame[32 * 64 * 4 + 128] = 255 - value;
    assert.equal(hasSceneDetail(frame, 64, 64), false);
  }
});

test('dark but visible scenes pass, transparent or truncated data fails', () => {
  const frame = new Uint8Array(64 * 64 * 4);
  frame.fill(12, frame.length / 2);
  for (let i = 3; i < frame.length; i += 4) frame[i] = 0;
  assert.equal(hasSceneDetail(frame, 64, 64), false);
  for (let i = 3; i < frame.length; i += 4) frame[i] = 255;
  assert.equal(hasSceneDetail(frame, 64, 64), true);
  assert.equal(hasSceneDetail(frame.subarray(4), 64, 64), false);
});
