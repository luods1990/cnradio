// Audio playback: <audio> + hls.js, with volume/mute persistence, iOS native HLS upgrade, and strict multi-URL failover.
import { attachMpegStream, canStreamMpeg } from './mpeg-stream.js';

const MPEG_START_MS = 6500;
const NATIVE_START_MS = 12000;
const HLS_START_MS = 10000;
const STALL_MS = 12000;
const BG_STALL_MS = 30000;
const MAX_RECONNECTS = 6;
const RECONNECT_DELAY_MS = 1500;
const LAST_GOOD_KEY = 'cnradio.lastGoodStream';
const LAST_GOOD_MAX_AGE = 24 * 60 * 60 * 1000;
const QINGTING_MP3_ID = /^https:\/\/lhttp(?:-hw)?\.(?:qtfm\.cn|qingting\.fm)\/live\/(\d+)\/\d+k\.mp3(?:\?.*)?$/i;
const IS_HLS = /\.m3u8(?:[?#]|$)/i;

function isAppleMobile() {
  if (typeof navigator === 'undefined') return false;
  return (navigator.maxTouchPoints > 1 || /iP(?:hone|ad|od)/.test(navigator.userAgent || '')) &&
    /Mac|iP(?:hone|ad|od)/.test(navigator.platform || '');
}

function isPageHidden() {
  return typeof document !== 'undefined' && !!document.hidden;
}

// On iOS Safari / Home Screen web apps, native AVPlayer HLS (.m3u8) buffers rolling chunks
// inside mediaserverd and survives screen-off uninterrupted far better than progressive HTTP MP3.
// Desktop Chrome/Firefox/Android use hls.js (which needs CORS) or MSE MP3, so keep base URLs there.
function buildPlaybackUrls(rawUrls, preferNativeHls) {
  const base = [...new Set(rawUrls || [])];
  if (!preferNativeHls) return base;
  const qtIds = [];
  for (const url of base) {
    const match = url.match(QINGTING_MP3_ID);
    if (match && !qtIds.includes(match[1])) qtIds.push(match[1]);
  }
  const qtHls = qtIds.flatMap(id => [
    `https://ls.qingting.fm/live/${id}/64k.m3u8`,
    `https://ls.qtfm.cn/live/${id}/64k.m3u8`,
  ]);
  const otherHls = base.filter(url => IS_HLS.test(url));
  const nonHls = base.filter(url => !IS_HLS.test(url));
  return [...new Set([...qtHls, ...otherHls, ...nonHls])];
}

function loadLastGood() {
  try {
    const saved = JSON.parse(localStorage.getItem(LAST_GOOD_KEY) || '[]');
    return new Map(saved.filter(([id, entry]) => typeof id === 'string' &&
      typeof entry?.url === 'string' && Date.now() - entry.at < LAST_GOOD_MAX_AGE));
  } catch { return new Map(); }
}

function loadNum(k, def) {
  try {
    const saved = localStorage.getItem(k);
    const v = saved === null ? def : Number(saved);
    return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : def;
  }
  catch { return def; }
}

export class Player extends EventTarget {
  constructor() {
    super();
    this.audio = new Audio();
    this.audio.preload = 'none';
    this.audio.setAttribute('playsinline', '');
    this.hls = null; this.mpeg = null; this.station = null; this.urls = []; this.idx = 0;
    this.state = 'idle'; this.timer = 0; this.token = 0; this.lastError = '';
    this.lastGood = loadLastGood();
    this.everPlayed = false; this.lastTime = 0; this.confirmed = false;
    this.hadConfirmed = false; this.reconnects = 0;
    this._vol = loadNum('cnradio.vol', 0.8);
    this._muted = false;
    this._applyVolume();

    const a = this.audio;
    a.addEventListener('playing', () => {
      if (!this.playing || a.paused) return;
      this.everPlayed = true;
      this.lastTime = a.currentTime;
      this._set('playing');
      if (isPageHidden()) clearTimeout(this.timer);
      else this._watch(STALL_MS, 'no audio progress');
    });
    a.addEventListener('waiting', () => {
      if (this.state !== 'playing') return;
      this._set('loading');
      this._watch(isPageHidden() ? BG_STALL_MS : STALL_MS, 'buffering timeout');
    });
    a.addEventListener('pause', () => {
      if (this.state !== 'playing' || !a.paused) return;
      clearTimeout(this.timer);
      this._set('paused');
    });
    a.addEventListener('ended', () => { if (this.playing) this._fail('stream ended'); });
    a.addEventListener('error', () => {
      if (this.hls || !this.playing || !a.error || !a.getAttribute('src')) return;
      if (this.mpeg && !this.everPlayed) this._start(true);
      else this._fail('media error ' + a.error.code);
    });
    a.addEventListener('timeupdate', () => this._checkProgress());

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', () => this._onVisibilityChange());
    }
  }

  get playing() { return this.state === 'playing' || this.state === 'loading'; }
  get currentUrl() { return this.urls[this.idx]; }
  get hasPausedMedia() { return this.state === 'paused' && this.everPlayed && !!this.audio.getAttribute('src'); }
  get volume() { return this._muted ? 0 : this._vol; }
  get muted() { return this._muted || this._vol === 0; }

  _onVisibilityChange() {
    if (!this.playing) return;
    if (isPageHidden()) {
      // Do not tear down healthy native iOS background playback when screen-off throttles JS events.
      if (this.state === 'playing') clearTimeout(this.timer);
    } else if (this.state === 'playing' && !this.audio.paused) {
      this.lastTime = this.audio.currentTime;
      this._watch(STALL_MS, 'no audio progress');
    }
  }

  setVolume(v) {
    const clamped = Math.min(1, Math.max(0, Number(v) || 0));
    this._vol = clamped;
    if (clamped > 0 && this._muted) this._muted = false;
    try { localStorage.setItem('cnradio.vol', String(clamped)); } catch {}
    this._applyVolume();
    this.dispatchEvent(new CustomEvent('volume', { detail: this.volume }));
  }

  toggleMute() {
    if (this.muted) {
      this._muted = false;
      if (this._vol === 0) this._vol = 0.6;
    } else {
      this._muted = true;
    }
    this._applyVolume();
    this.dispatchEvent(new CustomEvent('volume', { detail: this.volume }));
  }

  _applyVolume() {
    const eff = this._muted ? 0 : this._vol;
    try { this.audio.muted = eff === 0; } catch {}
    try { this.audio.volume = eff; } catch {}
  }

  play(station) {
    this.station = station;
    const preferNativeHls = isAppleMobile() && !!this.audio.canPlayType('application/vnd.apple.mpegurl');
    this.urls = buildPlaybackUrls(station.u, preferNativeHls);
    const good = this.lastGood.get(station.id);
    if (good && Date.now() - good.at < LAST_GOOD_MAX_AGE && this.urls.includes(good.url) &&
        (!preferNativeHls || IS_HLS.test(good.url) || !IS_HLS.test(this.urls[0]))) {
      this.urls = [good.url, ...this.urls.filter(url => url !== good.url)];
    }
    this.idx = 0;
    this.reconnects = 0;
    this.hadConfirmed = false;
    this.lastError = '';
    this._start();
  }

  toggle() {
    if (this.playing) this.stop();
    else this.resume();
  }

  pause() {
    if (!this.playing) return;
    if (!this.everPlayed) { this.stop(); return; }
    clearTimeout(this.timer);
    this.audio.pause();
    this._set('paused');
  }

  resume() {
    if (!this.station || this.playing) return;
    if (this.state === 'error') { this.play(this.station); return; }
    if (!this.hasPausedMedia) { this._start(); return; }

    this._set('loading');
    this._watch(NATIVE_START_MS, 'resume timeout');
    this._playAudio(this.token);
  }

  _checkProgress() {
    const a = this.audio;
    if (!this.playing || !this.everPlayed || a.paused || a.currentTime <= this.lastTime + 0.04) return false;
    this.lastTime = a.currentTime;
    this.lastError = '';
    this.reconnects = 0;
    this._set('playing');
    if (isPageHidden()) clearTimeout(this.timer);
    else this._watch(STALL_MS, 'no audio progress');
    if (!this.confirmed) {
      this.confirmed = true;
      this.hadConfirmed = true;
      this._rememberGood();
    }
    return true;
  }

  _saveLastGood() {
    try { localStorage.setItem(LAST_GOOD_KEY, JSON.stringify([...this.lastGood])); } catch {}
  }

  _rememberGood() {
    const id = this.station?.id;
    if (!id || !this.currentUrl) return;
    this.lastGood.delete(id);
    this.lastGood.set(id, { url: this.currentUrl, at: Date.now() });
    while (this.lastGood.size > 60) this.lastGood.delete(this.lastGood.keys().next().value);
    this._saveLastGood();
  }

  stop() {
    const hadPausedMedia = this.hasPausedMedia;
    this.token++; clearTimeout(this.timer);
    this._teardown(false);
    this.everPlayed = false;
    this.hadConfirmed = false;
    this.reconnects = 0;
    this._set('paused', hadPausedMedia);
  }

  _teardown(keepSession = false) {
    if (this.mpeg) { this.mpeg(); this.mpeg = null; }
    if (this.hls) { this.hls.destroy(); this.hls = null; }
    if (!keepSession) {
      this.audio.pause();
      if (this.audio.getAttribute('src')) { this.audio.removeAttribute('src'); this.audio.load(); }
    }
  }

  _start(nativeMpeg = false, keepSession = false) {
    const tok = ++this.token;
    if (!nativeMpeg) this.attemptAt = Date.now();
    clearTimeout(this.timer);
    this._set('loading');
    this._teardown(keepSession);
    this._applyVolume();
    this.everPlayed = false; this.lastTime = 0; this.confirmed = false;

    const url = this.currentUrl, a = this.audio;
    if (!url) { this._fail('no stream URL'); return; }
    const isHls = IS_HLS.test(url);
    const nativeHls = a.canPlayType('application/vnd.apple.mpegurl');
    const appleMobile = isAppleMobile();
    const useMpeg = !nativeMpeg && !appleMobile && canStreamMpeg(url);
    const hasBackup = this.idx < this.urls.length - 1;
    const baseLimit = isHls ? HLS_START_MS : useMpeg ? MPEG_START_MS : NATIVE_START_MS;
    const startLimit = baseLimit + (hasBackup ? 0 : 3000) + (isPageHidden() ? 6000 : 0);
    this._watch(Math.max(0, startLimit - (Date.now() - this.attemptAt)), 'startup timeout');

    if (isHls && !(nativeHls && appleMobile) && window.Hls?.isSupported()) {
      const hls = this.hls = new window.Hls({
        lowLatencyMode: false,
        liveSyncDurationCount: 1,
        liveMaxLatencyDurationCount: 5,
        maxBufferLength: 20,
      });
      let medRec = 0;
      hls.on(window.Hls.Events.ERROR, (_, d) => {
        if (!d?.fatal || tok !== this.token || !this.playing) return;
        if (d.type === window.Hls.ErrorTypes.MEDIA_ERROR && medRec++ < 1) {
          try { hls.recoverMediaError(); return; } catch {}
        }
        this._fail('hls ' + d.details);
      });
      // Keep one deadline per attempt. A manifest or fragment alone is not playback.
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => this._playAudio(tok));
      hls.loadSource(url); hls.attachMedia(a);
    } else if (useMpeg) {
      try {
        this.mpeg = attachMpegStream(a, url, error => {
          if (tok !== this.token || !this.playing) return;
          if (this.everPlayed || error.status === 404 || error.status === 410) this._fail(error.message);
          else this._start(true);
        });
      } catch {
        this._start(true);
        return;
      }
      this._playAudio(tok);
    } else if (!isHls || nativeHls) {
      const sameSrc = keepSession && a.getAttribute('src') === url;
      a.src = url;
      if (sameSrc) a.load();
      this._playAudio(tok);
    } else {
      this._fail('hls unsupported');
    }
  }

  _playAudio(token) {
    if (token !== this.token || !this.playing) return;
    this.audio.play().catch(error => {
      if (token !== this.token || !this.playing) return;
      if (error.name === 'NotAllowedError') this.stop();
      else this._fail(error.message);
    });
  }

  _watch(ms, why) {
    clearTimeout(this.timer);
    const tok = this.token;
    this.timer = setTimeout(() => {
      if (tok === this.token && this.playing && !this._checkProgress()) this._fail(why);
    }, ms);
  }

  _fail(why) {
    if (!this.station || !this.playing) return;
    this.lastError = `${why} (${this.currentUrl || ''})`;
    console.warn('[player]', this.station.n, this.currentUrl, why);
    if (this.lastGood.get(this.station.id)?.url === this.currentUrl) {
      this.lastGood.delete(this.station.id);
      this._saveLastGood();
    }
    const keepSession = this.everPlayed && isPageHidden();
    if (this.idx < this.urls.length - 1) { this.idx++; this._start(false, keepSession); return; }
    if (this.hadConfirmed && this.reconnects < MAX_RECONNECTS) {
      this.reconnects++;
      this.idx = 0;
      const tok = ++this.token;
      clearTimeout(this.timer);
      this._set('loading');
      this.timer = setTimeout(() => {
        if (tok === this.token && this.playing) this._start(false, isPageHidden());
      }, RECONNECT_DELAY_MS);
      return;
    }
    this.token++; clearTimeout(this.timer); this._teardown(false); this._set('error');
  }

  _set(state, mediaChanged = false) {
    if (this.state === state && !mediaChanged) return;
    this.state = state;
    this.dispatchEvent(new CustomEvent('state', { detail: state }));
  }
}
