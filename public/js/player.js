// Audio playback: <audio> + hls.js, with multi-URL failover and live radio-browser.info fallback.
const STALL_MS = 12000;
const RB_HOSTS = ['de1.api.radio-browser.info', 'fi1.api.radio-browser.info', 'nl1.api.radio-browser.info'];

async function rbFallback(name) {
  if (!name) return [];
  const key = name.replace(/[\sFMAM\d.]+/gi, '').slice(0, 4);
  if (key.length < 2) return [];
  for (const h of RB_HOSTS) {
    try {
      const r = await fetch(`https://${h}/json/stations/search?hidebroken=true&limit=12&name=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(5000) });
      if (!r.ok) continue;
      const list = await r.json();
      const urls = list
        .filter(x => x.lastcheckok && (x.name || '').includes(key.slice(0, 2)))
        .map(x => x.url_resolved || x.url)
        .filter(u => /^https:\/\//.test(u));
      if (urls.length) return [...new Set(urls)].slice(0, 4);
    } catch {}
  }
  return [];
}

export class Player extends EventTarget {
  constructor() {
    super();
    this.audio = new Audio();
    this.audio.preload = 'none';
    this.audio.setAttribute('playsinline', '');
    this.hls = null; this.station = null; this.urls = []; this.idx = 0;
    this.state = 'idle'; this.timer = 0; this.token = 0; this.rbTried = false;
    const a = this.audio;
    a.addEventListener('playing', () => this._set('playing'));
    a.addEventListener('waiting', () => { if (this.state === 'playing') this._set('loading'); this._watch(); });
    a.addEventListener('pause', () => { if (this.state !== 'loading' && this.state !== 'error') this._set('paused'); });
    a.addEventListener('ended', () => { if (this.station && this.state === 'playing') this._start(); });
    a.addEventListener('error', () => { if (!this.hls && a.getAttribute('src')) this._fail('media error ' + (a.error?.code || '')); });
    a.addEventListener('timeupdate', () => { if (this.state === 'playing') this._watch(); });
  }

  get playing() { return this.state === 'playing' || this.state === 'loading'; }
  get currentUrl() { return this.urls[this.idx]; }

  play(station) {
    this.station = station; this.urls = [...station.u]; this.idx = 0; this.rbTried = false;
    this._start();
  }

  toggle() {
    if (!this.station) return;
    if (this.playing) this.stop(); else this._start();   // live radio: resume = reconnect to the live edge
  }

  stop() {
    this.token++; clearTimeout(this.timer);
    this._teardown();
    this._set('paused');
  }

  _teardown() {
    if (this.hls) { this.hls.destroy(); this.hls = null; }
    this.audio.pause();
    if (this.audio.getAttribute('src')) { this.audio.removeAttribute('src'); this.audio.load(); }
  }

  _start() {
    const tok = ++this.token; this._teardown(); this._set('loading'); this._watch();
    const url = this.currentUrl, a = this.audio;
    const isHls = /\.m3u8(\?|$)/.test(url);
    const nativeHls = a.canPlayType('application/vnd.apple.mpegurl');
    if (isHls && !nativeHls && window.Hls?.isSupported()) {
      const hls = this.hls = new window.Hls({ lowLatencyMode: false, liveSyncDurationCount: 3, liveMaxLatencyDurationCount: 10, manifestLoadingMaxRetry: 3, levelLoadingMaxRetry: 4, fragLoadingMaxRetry: 4 });
      let medRec = 0;
      hls.on(window.Hls.Events.ERROR, (_, d) => {
        if (!d?.fatal || tok !== this.token) return;
        if (d.type === window.Hls.ErrorTypes.MEDIA_ERROR && medRec++ < 2) { try { hls.recoverMediaError(); return; } catch {} }
        this._fail('hls ' + d.details);
      });
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
        if (tok !== this.token) return;
        a.play().catch(e => { if (tok !== this.token) return; if (e.name === 'NotAllowedError') this._set('paused'); else this._fail(e.message); });
      });
      hls.loadSource(url); hls.attachMedia(a);
    } else {
      a.src = url;
      a.play().catch(e => { if (tok !== this.token) return; if (e.name === 'NotAllowedError') this._set('paused'); else this._fail(e.message); });
    }
  }

  _watch() {   // if no progress for STALL_MS, move to the next backup URL
    clearTimeout(this.timer); const tok = this.token;
    this.timer = setTimeout(() => { if (tok === this.token && this.state === 'loading') this._fail('timeout'); }, STALL_MS);
  }

  _fail(why) {
    if (!this.station || this.state === 'paused') return;
    console.warn('[player]', this.station.n, this.currentUrl, why);
    if (this.idx < this.urls.length - 1) { this.idx++; this._start(); return; }
    // All built-in URLs failed → try radio-browser.info once as a live safety net
    if (!this.rbTried) {
      this.rbTried = true;
      const tok = ++this.token; clearTimeout(this.timer); this._teardown(); this._set('loading');
      rbFallback(this.station.n).then(extra => {
        if (tok !== this.token) return;
        const fresh = extra.filter(u => !this.urls.includes(u));
        if (fresh.length) { this.urls.push(...fresh); this.idx = this.urls.length - fresh.length; this._start(); }
        else { this._set('error'); }
      });
      return;
    }
    this.token++; clearTimeout(this.timer); this._teardown(); this._set('error');
  }

  _set(s) { if (this.state === s) return; this.state = s; this.dispatchEvent(new CustomEvent('state', { detail: s })); }
}
