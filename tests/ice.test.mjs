import test from 'node:test';
import assert from 'node:assert/strict';
import { stationRowHeight, swipeDirection } from '../public/js/library.js';

test('the iPhone list can show eight national or six local stations with playback controls', () => {
  for (const [height, national, count] of [[564, true, 8], [513, false, 6]]) {
    const row = stationRowHeight(height, 376, national);
    assert.ok(row * count <= height);
    assert.ok(height - row * count < 1);
  }
});

test('narrow screens leave room for wrapping without shrinking touch targets', () => {
  assert.equal(stationRowHeight(320, 306, false), 106.65625);
  assert.ok(stationRowHeight(40, 300, true) >= 64);
  assert.ok(stationRowHeight(40, 300, false) >= 77);
});

test('horizontal swipes change station, taps and vertical gestures do not', () => {
  assert.equal(swipeDirection(-80, 4), 1);
  assert.equal(swipeDirection(70, -12), -1);
  for (const [dx, dy] of [[0, 0], [-45, 1], [46, 100], [-90, -50]]) {
    assert.equal(swipeDirection(dx, dy), 0);
  }
});
