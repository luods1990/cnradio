import test from 'node:test';
import assert from 'node:assert/strict';
import { adjacent, filterCity, initial, readPosition, restorePosition, uniqueStations } from '../public/js/library.js';
import { picker, top, field } from '../public/js/navigation.js';

const a = { id: 'a', c: '省台' }, b = { id: 'b', c: '广州市' }, c = { id: 'c' };

test('recent undo keeps new listens first, deduplicates and caps the list', () => {
  const current = { ...a, n: 'updated' };
  assert.deepEqual(uniqueStations([current, b, a, c], 2), [current, b]);
});

test('next and previous wrap within the queue in which playback started', () => {
  const queue = [b, c, a];
  assert.equal(adjacent(queue, 'b', -1), a);
  assert.equal(adjacent(queue, 'a', 1), b);
  assert.equal(adjacent(queue, 'missing', 1), null);
  assert.equal(adjacent([], 'a', -1), null);
});

test('all, provincial, city and unlabelled filters match the displayed counts', () => {
  const items = [a, b, c];
  assert.deepEqual(filterCity(items, ''), items);
  for (const item of items) assert.deepEqual(filterCity(items, item.c || '_'), [item]);
  const html = picker('city', [], [], '广东', '', items, '');
  assert.match(html, /全部电台 <small>3/);
  assert.match(html, /仅省级台 <small>1/);
  assert.match(html, /未标注城市 <small>1/);
  assert.match(html, /data-act="area:广州市"/);
});

test('city index uses geographical readings and province list starts with A', () => {
  assert.deepEqual(['长春市','长沙市','重庆市','广州市','武汉市','西安市','厦门市','郑州市'].map(initial),
    ['C','C','C','G','W','X','X','Z']);
  const html = picker('regions', ['广东', '重庆', '安徽'].map(name => ({ name, count: 3 })), [], '', '', [], '');
  assert.deepEqual([...html.matchAll(/data-key="(.)"/g)].map(m => m[1]), ['A', 'C', 'G']);
});

test('search text is escaped and both station directories are available directly', () => {
  assert.doesNotMatch(field('搜索','"><img src=x>'), /<img/);
  assert.match(top(false), /data-act="nat".*中央台.*data-act="local".*地方台.*精选/);
});

test('restore the first visible station after program text changes row heights', () => {
  let top = 32;
  const list = {
    scrollTop: 125,
    getBoundingClientRect: () => ({ top: 42 }),
    children: [{ dataset: { id: 'a' }, getBoundingClientRect: () => ({ top, bottom: top + 72 }) }],
  };
  const mark = readPosition(list);
  top += 20;
  restorePosition(list, mark);
  assert.equal(list.scrollTop, 145);
  list.children = [];
  restorePosition(list, mark);
  assert.equal(list.scrollTop, 125);
});
