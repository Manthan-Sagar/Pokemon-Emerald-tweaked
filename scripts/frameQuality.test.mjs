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

function flipRows(pixels, width, height) {
  const out = new Uint8Array(pixels.length);
  const stride = width * 4;
  for (let y = 0; y < height; y++) {
    out.set(pixels.subarray((height - 1 - y) * stride, (height - y) * stride), y * stride);
  }
  return out;
}

function makeBandedSlab(width, height) {
  const frame = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    // Pink slab with two horizontal ridge/trough grooves matching occlusion captures.
    let r = 144, g = 116, b = 120;
    if (y === 16 || y === 42) { r = 169; g = 141; b = 147; }
    else if (y === 17 || y === 43) { r = 152; g = 124; b = 130; }
    else if (y === 18 || y === 44) { r = 120; g = 94; b = 98; }
    else if (y === 19 || y === 45) { r = 105; g = 81; b = 82; }
    else if (y === 20 || y === 46) { r = 126; g = 100; b = 101; }
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      // Narrow far-edge slivers and a top-right minimap must not hide the slab.
      if (x < 2 || x >= width - 1) {
        frame[i] = 74; frame[i + 1] = 112; frame[i + 2] = 146; frame[i + 3] = 255;
      } else if (y < 14 && x >= width - 14) {
        frame[i] = 220; frame[i + 1] = 230; frame[i + 2] = 190; frame[i + 3] = 255;
      } else {
        frame[i] = r; frame[i + 1] = g; frame[i + 2] = b; frame[i + 3] = 255;
      }
    }
  }
  return frame;
}

test('flat horizontally banded occlusion fails in both row orders and when serialized', () => {
  const standalone = new Function(`return (${hasSceneDetail.toString()});`)();
  const slab = makeBandedSlab(64, 64);
  assert.equal(standalone(slab, 64, 64), false);
  assert.equal(standalone(flipRows(slab, 64, 64), 64, 64), false);
});

test('banded wall above a horizontally varied floor passes in both row orders', () => {
  const frame = makeBandedSlab(64, 64);
  for (let y = 50; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const i = (y * 64 + x) * 4;
      const seam = x % 16 === 0;
      const v = seam ? 95 : 155;
      frame[i] = v; frame[i + 1] = v; frame[i + 2] = v; frame[i + 3] = 255;
    }
  }
  assert.equal(hasSceneDetail(frame, 64, 64), true);
  assert.equal(hasSceneDetail(flipRows(frame, 64, 64), 64, 64), true);
});

test('monotonic vertical gradient passes', () => {
  const frame = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) {
    const v = 60 + y;
    for (let x = 0; x < 64; x++) {
      const i = (y * 64 + x) * 4;
      frame[i] = v; frame[i + 1] = v; frame[i + 2] = v; frame[i + 3] = 255;
    }
  }
  assert.equal(hasSceneDetail(frame, 64, 64), true);
});
