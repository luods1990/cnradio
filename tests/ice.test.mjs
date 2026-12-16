import test from 'node:test';
import assert from 'node:assert/strict';
import { stationRowHeight, swipeDirection } from '../public/js/library.js';

test('the iPhone list can show eight national or eight local stations cleanly', () => {
  for (const [height, national, count] of [[564, true, 8], [520, false, 8]]) {
    const row = stationRowHeight(height, 402, national);
    assert.ok(row * count <= height);
    assert.ok(row >= 64 && row <= 70);
  }
});

test('narrow screens leave room for wrapping without shrinking touch targets', () => {
  assert.ok(stationRowHeight(320, 306, false) >= 84);
  assert.ok(stationRowHeight(40, 300, true) >= 64);
  assert.ok(stationRowHeight(40, 300, false) >= 84);
});

test('horizontal swipes change station, taps and vertical gestures do not', () => {
  assert.equal(swipeDirection(-80, 4), 1);
  assert.equal(swipeDirection(70, -12), -1);
  for (const [dx, dy] of [[0, 0], [-45, 1], [46, 100], [-90, -50]]) {
    assert.equal(swipeDirection(dx, dy), 0);
  }
});
