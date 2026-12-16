import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { Player } from '../public/js/player.js';
import { md5Hex, matchYuntingStation } from '../public/js/yunting.js';

class AudioFixture extends EventTarget {
  src = '';
  visits = [];
  currentTime = 0;
  paused = true;
  volume = 1;
  muted = false;
  hls = '';
  setAttribute() {}
  canPlayType() { return this.hls; }
  getAttribute(name) { return name === 'src' ? this.src : null; }
  removeAttribute(name) { if (name === 'src') this.src = ''; }
  load() { this.currentTime = 0; }
  play() { this.paused = false; this.visits.push(this.src); return Promise.resolve(); }
  pause() { this.paused = true; this.dispatchEvent(new Event('pause')); }
  progress(time) { this.currentTime = time; this.dispatchEvent(new Event('timeupdate')); }
}

const first = 'https://main.example/one.mp3';
const backup = 'https://backup.example/one.mp3';
const hlsUrl = 'https://main.example/one.m3u8';
const station = { id: 'one', n: '测试电台', u: [first, backup] };

function setup(t, saved = {}) {
  const storage = new Map(Object.entries(saved));
  const origFetch = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
  t.after(() => { if (origFetch) Object.defineProperty(globalThis, 'fetch', origFetch); });
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: new Date('2026-12-07T00:00:00Z') });
  t.mock.method(console, 'warn', () => {});
  Object.defineProperties(globalThis, {
    Audio: { value: AudioFixture, configurable: true },
    window: { value: {}, configurable: true },
    fetch: { value: undefined, configurable: true },
    localStorage: { configurable: true, value: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    } },
  });
  return { player: new Player(), storage };
}

test('fresh volume is audible and an explicitly saved zero remains muted', t => {
  const { player, storage } = setup(t);
  assert.equal(player.audio.volume, 0.8);
  assert.equal(player.audio.muted, false);
  player.setVolume(0);
  assert.equal(storage.get('cnradio.vol'), '0');
  assert.equal(new Player().audio.muted, true);
});

test('waiting events during startup do not postpone the backup', t => {
  const { player } = setup(t);
  player.play(station);
  t.mock.timers.tick(11500);
  player.audio.dispatchEvent(new Event('waiting'));
  t.mock.timers.tick(500);
  assert.deepEqual(player.audio.visits, [first, backup]);
  player.stop();
});

test('HLS manifest retries do not extend the first source deadline', t => {
  const { player } = setup(t);
  class HlsFixture {
    static isSupported() { return true; }
    static Events = { ERROR: 'error', MANIFEST_PARSED: 'manifestParsed', FRAG_LOADED: 'fragLoaded' };
    listeners = {};
    on(name, handler) { this.listeners[name] = handler; }
    loadSource() {}
    attachMedia() {}
    destroy() {}
  }
  window.Hls = HlsFixture;
  player.play({ ...station, u: [hlsUrl, backup] });
  const hls = player.hls;
  t.mock.timers.tick(9500);
  hls.listeners.manifestParsed();
  t.mock.timers.tick(500);
  assert.equal(player.currentUrl, backup);
  assert.equal(player.hls, null);
  player.stop();
});

test('real progress keeps a stream active and records a backup that worked', t => {
  const { player, storage } = setup(t);
  player.play(station);
  t.mock.timers.tick(12000);
  player.audio.dispatchEvent(new Event('playing'));
  t.mock.timers.tick(10000);
  player.audio.progress(4);
  t.mock.timers.tick(10000);
  assert.equal(player.state, 'playing');
  assert.equal(JSON.parse(storage.get('cnradio.lastGoodStream'))[0][1].url, backup);
  player.stop();

  const next = new Player();
  next.play(station);
  assert.equal(next.currentUrl, backup);
  next.stop();
  next.play({ ...station, u: [first] });
  assert.equal(next.currentUrl, first);
  next.stop();
});

test('a stalled stream switches sources, while a stop cancels pending work', t => {
  const { player } = setup(t);
  player.play(station);
  player.audio.dispatchEvent(new Event('playing'));
  player.audio.progress(2);
  t.mock.timers.tick(12000);
  assert.equal(player.currentUrl, backup);
  player.stop();
  t.mock.timers.tick(20000);
  assert.equal(player.state, 'paused');
  assert.deepEqual(player.audio.visits, [first, backup]);
});

test('remote play is idempotent and remote pause retains the media element source', t => {
  const { player } = setup(t);
  player.play(station);
  player.audio.dispatchEvent(new Event('playing'));
  player.audio.progress(2);

  player.resume();
  assert.equal(player.state, 'playing');
  assert.deepEqual(player.audio.visits, [first]);

  player.pause();
  assert.equal(player.hasPausedMedia, true);
  assert.equal(player.audio.src, first);
  t.mock.timers.tick(30000);
  assert.equal(player.audio.src, first);

  player.resume();
  player.audio.dispatchEvent(new Event('playing'));
  assert.equal(player.state, 'playing');
  assert.deepEqual(player.audio.visits, [first, first]);

  player.pause();
  const states = [];
  player.addEventListener('state', e => states.push(e.detail));
  player.stop();
  assert.deepEqual(states, ['paused']);
  assert.equal(player.hasPausedMedia, false);
  assert.equal(player.audio.src, '');
});

test('yunting md5Hex matches Node crypto MD5 and station matcher resolves Hubei aliases', () => {
  const sample = 'categoryId=0&provinceCode=420000&timestamp=1796798400000&key=f0fc4c668392f9f9a447e48584c214ee';
  const expected = crypto.createHash('md5').update(sample).digest('hex').toUpperCase();
  assert.equal(md5Hex(sample), expected);
  assert.equal(md5Hex(''), 'D41D8CD98F00B204E9800998ECF8427E');

  const ytList = [
    { contentId: '1', title: '武汉音乐广播' },
    { contentId: '2', title: '襄阳交通广播' },
    { contentId: '3', title: '荆州901交通广播' },
    { contentId: '4', title: '孝昌综合广播 FM96.4' },
    { contentId: '2008', title: '襄阳综合广播' },
    { contentId: '1074', title: '深圳新闻频率-先锋898' },
    { contentId: '488', title: '广东股市广播' },
    { contentId: '1986', title: '江门旅游音乐广播' },
  ];
  assert.equal(matchYuntingStation('武汉经典音乐广播', ytList)?.title, '武汉音乐广播');
  assert.equal(matchYuntingStation('襄阳交通音乐广播', ytList)?.title, '襄阳交通广播');
  assert.equal(matchYuntingStation('荆州广播电视台90.1汽车广播', ytList)?.title, '荆州901交通广播');
  assert.equal(matchYuntingStation('孝昌964电台', ytList)?.title, '孝昌综合广播 FM96.4');
  assert.equal(matchYuntingStation('襄阳之声', ytList)?.title, '襄阳综合广播');
  assert.equal(matchYuntingStation('深圳先锋898', ytList)?.title, '深圳新闻频率-先锋898');
  assert.equal(matchYuntingStation('投资传媒（股市广播）', ytList)?.title, '广东股市广播');
  assert.equal(matchYuntingStation('江门旅游之声', ytList)?.title, '江门旅游音乐广播');
});

test('iOS Safari prioritizes verified HLS ahead of stale MP3 cache without broken ls.qingting.fm', t => {
  const saved = {
    'cnradio.lastGoodStream': JSON.stringify([['qt1303', { url: 'https://lhttp.qtfm.cn/live/1303/64k.mp3', at: Date.parse('2026-12-06T23:00:00Z') }]]),
  };
  const { player } = setup(t, saved);
  const origNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  t.after(() => { if (origNav) Object.defineProperty(globalThis, 'navigator', origNav); });
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', platform: 'iPhone', maxTouchPoints: 5 },
  });
  player.audio.hls = 'maybe';
  const hubei = {
    id: 'qt1303',
    n: '湖北之声',
    u: [
      'https://lhttp.qtfm.cn/live/1303/64k.mp3',
      'https://ytcast.radio.cn/67/radios/11040/index_11040.m3u8?type=1&key=abc&time=123',
      'https://satellitepull.cnr.cn/live/wx32hubzsgb/playlist.m3u8',
      'https://lhttp-hw.qtfm.cn/live/1303/64k.mp3',
    ],
  };
  player.play(hubei);
  assert.deepEqual(player.urls, [
    'https://ytcast.radio.cn/67/radios/11040/index_11040.m3u8?type=1&key=abc&time=123',
    'https://satellitepull.cnr.cn/live/wx32hubzsgb/playlist.m3u8',
    'https://lhttp.qtfm.cn/live/1303/64k.mp3',
    'https://lhttp-hw.qtfm.cn/live/1303/64k.mp3',
  ]);
  assert.equal(player.urls.some(u => /ls\.(?:qingting\.fm|qtfm\.cn)/.test(u)), false);
  player.stop();
});

test('parallel candidate race skips 0-byte Yunting HLS immediately and promotes live backup', async t => {
  const { player } = setup(t);
  const origFetch = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
  t.after(() => { if (origFetch) Object.defineProperty(globalThis, 'fetch', origFetch); });
  const emptyHls = 'https://ytcast.radio.cn/63/radios/10529/index_10529.m3u8?type=1&key=a&time=1';
  const deadSegHls = 'https://ytcast.radio.cn/84/radios/11029/index_11029.m3u8?type=1&key=c&time=1';
  const liveHls = 'https://ytcast.radio.cn/129/radios/13624/index_13624.m3u8?type=1&key=b&time=1';
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    value: async url => {
      if (url === emptyHls) return new Response('', { status: 200 });
      if (url === deadSegHls) return new Response('#EXTM3U\n#EXTINF:10,\ndead.ts\n', { status: 200 });
      if (url === liveHls) return new Response('#EXTM3U\n#EXTINF:10,\nseg1.aac\n', { status: 200 });
      if (url === 'https://ytcast.radio.cn/129/radios/13624/seg1.aac') return new Response('ok', { status: 200 });
      return new Response('', { status: 404 });
    },
  });
  player.audio.hls = 'maybe';
  player.play({ id: 'qt-test', n: '竞速测试台', u: [emptyHls, deadSegHls, liveHls] });
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
  assert.equal(player.currentUrl, liveHls);
  player.stop();
});

test('screen-off playback is not torn down by JS watchdog and confirmed streams auto-reconnect', t => {
  const { player } = setup(t);
  const doc = new EventTarget();
  doc.hidden = false;
  const origDoc = Object.getOwnPropertyDescriptor(globalThis, 'document');
  t.after(() => {
    if (origDoc) Object.defineProperty(globalThis, 'document', origDoc);
    else delete globalThis.document;
  });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: doc });

  // Recreate player so it attaches visibilitychange to our test document
  const p = new Player();
  p.play(station);
  p.audio.dispatchEvent(new Event('playing'));
  p.audio.progress(3);

  // User turns screen OFF -> watchdog must NOT kill healthy background playback even after 60s
  doc.hidden = true;
  doc.dispatchEvent(new Event('visibilitychange'));
  t.mock.timers.tick(60000);
  assert.equal(p.state, 'playing');
  assert.equal(p.currentUrl, first);
  assert.deepEqual(p.audio.visits, [first]);

  // Brief buffering blip in background waits 30s (not 12s) before switching sources
  p.audio.dispatchEvent(new Event('waiting'));
  t.mock.timers.tick(20000);
  assert.equal(p.currentUrl, first);
  t.mock.timers.tick(10000);
  assert.equal(p.currentUrl, backup);

  // If the last URL also ends after stream was previously confirmed, it cycles back to reconnect
  p.audio.dispatchEvent(new Event('ended'));
  t.mock.timers.tick(1500);
  assert.equal(p.currentUrl, first);
  assert.equal(p.playing, true);
  p.stop();
});
