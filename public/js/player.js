// Audio playback: <audio> + hls.js, with strict multi-URL failover (no unverified fuzzy fallback, preventing station spoofing).
const CONNECT_MS = 20000;
const STALL_MS = 14000;

export class Player extends EventTarget {
  constructor() {
    super();
    this.audio = new Audio();
    this.audio.preload = 'none';
    this.audio.setAttribute('playsinline', '');
    this.hls = null; this.station = null; this.urls = []; this.idx = 0;
    this.state = 'idle'; this.timer = 0; this.token = 0; this.lastError = '';
    const a = this.audio;
    a.addEventListener('playing', () => { this.lastError = ''; this._set('playing'); clearTimeout(this.timer); });
    a.addEventListener('waiting', () => { if (this.state === 'playing') this._set('loading'); this._watch(STALL_MS); });
    a.addEventListener('pause', () => { if (this.state !== 'loading' && this.state !== 'error') this._set('paused'); });
    a.addEventListener('ended', () => { if (this.station && this.state === 'playing') this._start(); });
    a.addEventListener('error', () => { if (!this.hls && a.getAttribute('src')) this._fail('media error ' + (a.error?.code || '')); });
    a.addEventListener('timeupdate', () => { if (this.state === 'playing') clearTimeout(this.timer); });
  }

  get playing() { return this.state === 'playing' || this.state === 'loading'; }
  get currentUrl() { return this.urls[this.idx]; }

  play(station) {
    this.station = station; this.urls = [...station.u]; this.idx = 0; this.lastError = '';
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
    const tok = ++this.token; this._teardown(); this._set('loading'); this._watch(CONNECT_MS);
    const url = this.currentUrl, a = this.audio;
    const isHls = /\.m3u8(\?|$)/i.test(url);
    const nativeHls = a.canPlayType('application/vnd.apple.mpegurl');
    if (isHls && window.Hls?.isSupported()) {
      // Prefer hls.js where MSE is supported; liveSyncDurationCount: 1 avoids jumping to expiring segment #0 on 3-segment playlists (e.g. RTHK)
      const hls = this.hls = new window.Hls({
        lowLatencyMode: false,
        liveSyncDurationCount: 1,
        liveMaxLatencyDurationCount: 5,
        maxBufferLength: 20,
        manifestLoadingMaxRetry: 2,
        levelLoadingMaxRetry: 3,
        fragLoadingMaxRetry: 3,
      });
      let medRec = 0;
      hls.on(window.Hls.Events.ERROR, (_, d) => {
        if (!d?.fatal || tok !== this.token) return;
        if (d.type === window.Hls.ErrorTypes.MEDIA_ERROR && medRec++ < 2) { try { hls.recoverMediaError(); return; } catch {} }
        this._fail('hls ' + d.details);
      });
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
        if (tok !== this.token) return;
        this._watch(CONNECT_MS);
        a.play().catch(e => { if (tok !== this.token) return; if (e.name === 'NotAllowedError') this._set('paused'); else this._fail(e.message); });
      });
      hls.on(window.Hls.Events.FRAG_LOADED, () => {
        if (tok === this.token && this.state === 'loading') this._watch(STALL_MS);
      });
      hls.loadSource(url); hls.attachMedia(a);
    } else if (!isHls || nativeHls) {
      a.src = url;
      a.play().catch(e => { if (tok !== this.token) return; if (e.name === 'NotAllowedError') this._set('paused'); else this._fail(e.message); });
    } else {
      this._fail('hls unsupported');
    }
  }

  _watch(ms = STALL_MS) {
    clearTimeout(this.timer); const tok = this.token;
    this.timer = setTimeout(() => { if (tok === this.token && this.state === 'loading') this._fail('timeout'); }, ms);
  }

  _fail(why) {
    if (!this.station || this.state === 'paused') return;
    this.lastError = `${why} (${this.currentUrl || ''})`;
    console.warn('[player]', this.station.n, this.currentUrl, why);
    if (this.idx < this.urls.length - 1) { this.idx++; this._start(); return; }
    this.token++; clearTimeout(this.timer); this._teardown(); this._set('error');
  }

  _set(s) { if (this.state === s) return; this.state = s; this.dispatchEvent(new CustomEvent('state', { detail: s })); }
}
