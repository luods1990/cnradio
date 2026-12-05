import { Player } from './player.js';

/* ---------- tiny helpers ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = {
  get: (k, d) => { try { const v = localStorage.getItem('cnradio.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('cnradio.' + k, JSON.stringify(v)); } catch {} },
};
const fmt = { fm: v => v.toFixed(1), am: v => String(v) };
let toastT = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hide'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hide'), 2600); }

const ICON = {
  play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>',
  load: '<svg viewBox="0 0 24 24" class="spin"><path d="M12 3a9 9 0 1 0 9 9h-2a7 7 0 1 1-7-7z"/></svg>',
  heart: '<svg viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.5-9.3C1 8 3.3 4.5 7 4.5c2 0 3.6 1.2 5 3 1.4-1.8 3-3 5-3 3.7 0 6 3.5 4.5 7.2C19.5 16.4 12 21 12 21Z"/></svg>',
  radio: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#2a2f3a"/><rect x="12" y="24" width="40" height="26" rx="5" fill="#e8553f"/><circle cx="24" cy="37" r="7" fill="#2a2f3a"/><rect x="35" y="32" width="12" height="3" rx="1.5" fill="#fff"/><rect x="35" y="39" width="12" height="3" rx="1.5" fill="#fff"/><path d="M20 24 44 12" stroke="#c9ced8" stroke-width="3" stroke-linecap="round"/></svg>'),
};

/* ---------- state ---------- */
const S = {
  index: null, prov: null, provData: {}, nowplaying: {},
  band: LS.get('band', 'all'), sort: LS.get('sort', 'hot'), city: '', q: '',
  favs: LS.get('favs', []), recent: LS.get('recent', []),
  visible: [], current: null,
};
const player = new Player();

/* ---------- data ---------- */
async function getJSON(url) { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); }

async function loadProvince(code) {
  if (S.provData[code]) return S.provData[code];
  const d = await getJSON(`data/p/${code}.json`);
  const pv = S.index.provinces.find(p => p.code === code);
  d.stations.forEach(s => { s.p = pv.name; });
  // national stations, with this province's local frequencies where we know them
  const relay = Object.fromEntries((d.relays || []).map(r => [r.id, r]));
  d.national = S.index.national.map(n => {
    const r = relay[n.id];
    return { ...n, p: '中央', c: '中央台', ...(r ? { fm: r.fm, am: r.am, note: r.note, relay: 1 } : {}) };
  });
  S.provData[code] = d;
  return d;
}

/** live "now playing" from Qingting, refreshed every few minutes for the current province */
async function refreshNowPlaying() {
  const pv = S.prov; if (!pv?.qt) return;
  try {
    for (let page = 1; page < 5; page++) {
      const d = await getJSON(`https://rapi.qingting.fm/categories/${pv.qt}/channels?page=${page}&pagesize=100`);
      for (const it of d.Data.items) if (it.nowplaying?.title) S.nowplaying['qt' + it.content_id] = it.nowplaying.title;
      if (d.Data.items.length < 100) break;
    }
    document.querySelectorAll('.row[data-id]').forEach(el => { const n = S.nowplaying[el.dataset.id]; const x = el.querySelector('.np'); if (x && n) x.textContent = '正在播：' + n; });
    updateFull();
  } catch (e) { /* optional feature */ }
}
setInterval(refreshNowPlaying, 4 * 60 * 1000);

/* ---------- filtering / sorting ---------- */
const primary = (s, band) => {
  if (band === 'am') return s.am?.length ? ['am', s.am[0]] : null;
  if (band === 'fm') return s.fm?.length ? ['fm', s.fm[0]] : null;
  return s.fm?.length ? ['fm', s.fm[0]] : s.am?.length ? ['am', s.am[0]] : null;
};
const passBand = s => S.band === 'all' || (s[S.band]?.length > 0);
function sortList(list) {
  const by = {
    hot: (a, b) => (b.hot || 0) - (a.hot || 0),
    name: (a, b) => a.n.localeCompare(b.n, 'zh'),
    freq: (a, b) => { const pa = primary(a, S.band), pb = primary(b, S.band); if (!pa || !pb) return pa ? -1 : pb ? 1 : 0; return pa[0] !== pb[0] ? (pa[0] === 'fm' ? -1 : 1) : pa[1] - pb[1]; },
  }[S.sort];
  return [...list].sort(by);
}
function matchQuery(s, q) {
  const num = q.replace(/^(fm|am|调频|中波)\s*/i, '');
  if (/^\d+(\.\d+)?$/.test(num)) { const v = parseFloat(num); return (s.fm || []).some(f => Math.abs(f - v) < 0.05) || (s.am || []).includes(v); }
  const t = `${s.n} ${s.c || ''} ${s.p || ''} ${s.cat || ''}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).every(w => t.includes(w));
}

/* ---------- rendering ---------- */
function badge(s) {
  const pr = primary(s, S.band);
  if (!pr) return `<span class="fq none">频率<br>待补</span>`;
  const [b, v] = pr; const more = (s.fm?.length || 0) + (s.am?.length || 0) - 1;
  return `<span class="fq ${b}"><i>${b.toUpperCase()}</i>${fmt[b](v)}${more > 0 ? `<em>+${more}</em>` : ''}</span>`;
}
function freqText(s) {
  const a = [];
  if (s.fm?.length) a.push('FM ' + s.fm.map(fmt.fm).join(' / '));
  if (s.am?.length) a.push('AM ' + s.am.join(' / '));
  return a.join('　');
}
function row(s) {
  const fav = S.favs.some(f => f.id === s.id);
  const np = S.nowplaying[s.id];
  const sub = [s.c, s.cat].filter(Boolean).join(' · ');
  return `<div class="row${S.current?.id === s.id ? ' cur' : ''}" data-id="${esc(s.id)}" role="button" tabindex="0">
    ${badge(s)}
    <div class="meta"><b>${esc(s.n)}</b><small>${esc(sub)}${s.warn ? ' · <span class="warn">信号不稳</span>' : ''}</small><small class="np">${np ? '正在播：' + esc(np) : ''}</small></div>
    <button class="fav${fav ? ' on' : ''}" data-fav="${esc(s.id)}" aria-label="收藏">${ICON.heart}</button>
  </div>`;
}
function section(title, list, extra = '') {
  if (!list.length) return '';
  return `<h3>${esc(title)}<span>${list.length}</span>${extra}</h3>` + list.map(row).join('');
}

let renderTok = 0;
async function render() {
  const tok = ++renderTok;
  const main = $('#list');
  if (!S.prov) { main.innerHTML = `<div class="empty">请先选择省份</div>`; return; }
  let d; try { d = await loadProvince(S.prov.code); } catch (e) { main.innerHTML = `<div class="empty">数据加载失败，请检查网络后重试</div>`; return; }
  if (tok !== renderTok) return;

  let html = '', visible = [];
  if (S.q) {
    // search: national + every published province
    const all = [...d.national];
    for (const pv of S.index.provinces.filter(p => p.enabled)) { try { const x = await loadProvince(pv.code); all.push(...x.stations); } catch {} }
    if (tok !== renderTok) return;
    const seen = new Set();
    const hits = sortList(all.filter(s => !seen.has(s.id) && seen.add(s.id) && passBand(s) && matchQuery(s, S.q))
      .map(s => s.p && s.p !== '中央' && s.p !== S.prov.name ? { ...s, c: [s.p, s.c].filter(Boolean).join(' · ') } : s));
    visible = hits;
    html = hits.length ? section(`搜索“${S.q}”`, hits) : `<div class="empty">没有找到“${esc(S.q)}”</div>`;
  } else {
    const favIds = new Set(S.favs.map(f => f.id));
    const lookup = id => d.stations.find(s => s.id === id) || d.national.find(s => s.id === id);
    const favs = S.favs.map(f => lookup(f.id) || f).filter(passBand);
    const recent = S.recent.filter(r => !favIds.has(r.id)).slice(0, 6).map(r => lookup(r.id) || r).filter(passBand);
    const nat = sortList(d.national.filter(passBand)).sort((a, b) => (b.relay || 0) - (a.relay || 0));
    let local = d.stations.filter(passBand);
    if (S.city) local = local.filter(s => s.c === S.city);
    local = sortList(local);
    visible = [...favs, ...recent, ...nat, ...local];
    html = section('我的收藏', favs) + section('最近收听', recent) + section('中央台', nat) + section(`${S.prov.name}${S.city ? ' · ' + S.city : ''}`, local);
    if (!local.length && !nat.length) html += `<div class="empty">这个筛选条件下没有电台</div>`;
  }
  S.visible = visible;
  main.innerHTML = html + `<p class="foot">数据更新于 ${new Date(S.index.generatedAt).toLocaleDateString('zh-CN')} · 直播流来自蜻蜓FM、央广，频率仅供参考</p>`;
}

function renderCities() {
  const d = S.provData[S.prov?.code]; const box = $('#cities');
  if (!d || S.q) { box.innerHTML = ''; return; }
  const cnt = {}; d.stations.forEach(s => { if (s.c) cnt[s.c] = (cnt[s.c] || 0) + 1; });
  const cities = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
  box.innerHTML = `<button data-c="" class="${S.city ? '' : 'on'}">全省</button>` + cities.map(([c, n]) => `<button data-c="${esc(c)}" class="${S.city === c ? 'on' : ''}">${esc(c.replace(/(市|土家族苗族自治州)$/, ''))}<i>${n}</i></button>`).join('');
}

/* ---------- player UI ---------- */
function stationById(id) {
  for (const d of Object.values(S.provData)) { const s = d.stations.find(x => x.id === id) || d.national.find(x => x.id === id); if (s) return s; }
  return S.visible.find(s => s.id === id) || S.favs.find(s => s.id === id) || S.recent.find(s => s.id === id);
}
const snap = s => ({ id: s.id, n: s.n, u: s.u, fm: s.fm, am: s.am, img: s.img, c: s.c, p: s.p, cat: s.cat });

function play(s) {
  S.current = s;
  player.play(s);
  S.recent = [snap(s), ...S.recent.filter(r => r.id !== s.id)].slice(0, 20); LS.set('recent', S.recent);
  LS.set('last', snap(s));
  document.querySelectorAll('.row.cur').forEach(e => e.classList.remove('cur'));
  document.querySelectorAll(`.row[data-id="${CSS.escape(s.id)}"]`).forEach(e => e.classList.add('cur'));
  updateMini(); updateFull(); mediaSession();
}
function step(dir) {
  if (!S.current || !S.visible.length) return;
  const uniq = S.visible.filter((s, i, a) => a.findIndex(x => x.id === s.id) === i);
  const i = uniq.findIndex(s => s.id === S.current.id);
  play(uniq[(i + dir + uniq.length) % uniq.length]);
}
function ppIcon() { return player.state === 'loading' ? ICON.load : player.playing ? ICON.pause : ICON.play; }
function updateMini() {
  const s = S.current; if (!s) return;
  $('#mini').classList.remove('hide'); document.body.classList.add('has-mini');
  $('#miniImg').src = s.img || ICON.radio;
  $('#miniName').textContent = s.n;
  const pr = primary(s, S.band);
  const st = { loading: '连接中…', error: '暂时无法播放', paused: '已暂停' }[player.state];
  $('#miniSub').textContent = st || [pr ? `${pr[0].toUpperCase()} ${fmt[pr[0]](pr[1])}` : '', S.nowplaying[s.id] || s.c || ''].filter(Boolean).join(' · ');
  $('#miniPP').innerHTML = ppIcon();
}
function updateFull() {
  const s = S.current; if (!s) return;
  const pr = primary(s, S.band) || primary(s, 'all');
  $('#fBand').textContent = pr ? pr[0].toUpperCase() : 'NET';
  $('#fFreq').textContent = pr ? fmt[pr[0]](pr[1]) : '----';
  $('#fUnit').textContent = pr ? (pr[0] === 'fm' ? 'MHz' : 'kHz') : '';
  drawScale(pr);
  $('#fImg').src = s.img || ICON.radio;
  $('#fName').textContent = s.n;
  $('#fWhere').textContent = [s.p && s.p !== '中央' ? s.p : '', s.c, s.cat].filter(Boolean).join(' · ') + (freqText(s) ? `\n${freqText(s)}` : '\n频率待补');
  $('#fNow').textContent = S.nowplaying[s.id] ? '正在播：' + S.nowplaying[s.id] : '';
  $('#fDesc').textContent = [s.note, s.d].filter(Boolean).join('\n');
  $('#fPP').innerHTML = ppIcon();
  const fav = S.favs.some(f => f.id === s.id);
  $('#fFav').innerHTML = ICON.heart + (fav ? '已收藏' : '收藏'); $('#fFav').classList.toggle('on', fav);
  $('#fState').textContent = { loading: '连接中…', error: '暂时无法播放，可稍后再试或换个台', paused: '', playing: '直播中', idle: '' }[player.state];
  $('#fState').className = player.state;
}
function drawScale(pr) {
  const el = $('#fScale');
  const [b, v] = pr || ['fm', null];
  const [lo, hi, major] = b === 'fm' ? [87, 108, 2] : [522, 1611, 100];
  let ticks = '';
  const start = b === 'fm' ? 88 : 600;
  for (let x = start; x <= hi; x += major) ticks += `<span style="left:${((x - lo) / (hi - lo)) * 100}%">${x}</span>`;
  const pos = v == null ? -10 : ((v - lo) / (hi - lo)) * 100;
  el.innerHTML = ticks + `<i style="left:${pos}%"></i>`;
}
function mediaSession() {
  if (!('mediaSession' in navigator) || !S.current) return;
  const s = S.current; const pr = primary(s, 'all');
  navigator.mediaSession.metadata = new MediaMetadata({
    title: s.n, artist: [pr ? `${pr[0].toUpperCase()} ${fmt[pr[0]](pr[1])}` : '', s.c].filter(Boolean).join(' · '), album: '全国电台',
    artwork: s.img ? [{ src: s.img, sizes: '400x400' }] : [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
  });
  const ms = navigator.mediaSession;
  ms.setActionHandler('play', () => player.toggle());
  ms.setActionHandler('pause', () => player.stop());
  ms.setActionHandler('stop', () => player.stop());
  ms.setActionHandler('previoustrack', () => step(-1));
  ms.setActionHandler('nexttrack', () => step(1));
}
player.addEventListener('state', e => {
  updateMini(); updateFull();
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = player.playing ? 'playing' : 'paused';
  if (e.detail === 'error') toast(`${S.current?.n || ''} 暂时无法播放`);
});

function toggleFav(id) {
  const s = stationById(id); if (!s) return;
  const on = S.favs.some(f => f.id === id);
  S.favs = on ? S.favs.filter(f => f.id !== id) : [...S.favs, snap(s)];
  LS.set('favs', S.favs);
  toast(on ? '已取消收藏' : '已收藏');
  render(); updateFull();
}

/* ---------- province picker ---------- */
function openProv(show = true) {
  $('#provSheet').classList.toggle('hide', !show);
  if (!show) return;
  $('#provGrid').innerHTML = S.index.provinces.map(p =>
    `<button data-code="${p.code}" class="${p.enabled ? '' : 'off'} ${S.prov?.code === p.code ? 'on' : ''}" ${p.enabled ? '' : 'disabled'}>${esc(p.name)}${p.enabled ? `<i>${p.count}</i>` : ''}</button>`).join('');
}
async function setProv(code, silent) {
  const pv = S.index.provinces.find(p => p.code === code && p.enabled); if (!pv) return;
  S.prov = pv; S.city = ''; LS.set('prov', code);
  $('#provName').textContent = pv.name;
  openProv(false);
  await render(); renderCities(); refreshNowPlaying();
  if (!silent) window.scrollTo({ top: 0 });
}
function locate() {
  if (!navigator.geolocation) return toast('此设备不支持定位');
  toast('正在定位…');
  navigator.geolocation.getCurrentPosition(pos => {
    const { latitude: la, longitude: lo } = pos.coords;
    const near = [...S.index.provinces].sort((a, b) => ((a.lat - la) ** 2 + (a.lng - lo) ** 2) - ((b.lat - la) ** 2 + (b.lng - lo) ** 2))[0];
    if (near.enabled) { setProv(near.code); toast(`定位到 ${near.name}`); }
    else toast(`定位到 ${near.name}，该省数据还在整理中`);
  }, () => toast('定位失败，请手动选择'), { timeout: 10000, maximumAge: 3600e3 });
}

/* ---------- events ---------- */
function bind() {
  $('#provBtn').onclick = () => openProv(true);
  $('#provClose').onclick = () => openProv(false);
  $('#provSheet').onclick = e => { if (e.target.id === 'provSheet') openProv(false); };
  $('#provGrid').onclick = e => { const b = e.target.closest('button[data-code]'); if (b) setProv(b.dataset.code); };
  $('#locBtn').onclick = locate;

  const seg = $('#band');
  seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === S.band));
  seg.onclick = e => { const b = e.target.closest('button'); if (!b) return; S.band = b.dataset.v; LS.set('band', S.band); seg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); if (S.band !== 'all' && S.sort === 'hot') { S.sort = 'freq'; $('#sort').value = 'freq'; } render(); };
  $('#sort').value = S.sort;
  $('#sort').onchange = e => { S.sort = e.target.value; LS.set('sort', S.sort); render(); };
  $('#cities').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.city = b.dataset.c; renderCities(); render(); };

  let qT = 0;
  $('#q').oninput = e => { clearTimeout(qT); qT = setTimeout(() => { S.q = e.target.value.trim(); renderCities(); render(); }, 200); };

  $('#list').onclick = e => {
    const f = e.target.closest('[data-fav]'); if (f) { e.stopPropagation(); toggleFav(f.dataset.fav); return; }
    const r = e.target.closest('.row'); if (!r) return;
    const s = S.visible.find(x => x.id === r.dataset.id) || stationById(r.dataset.id);
    if (!s) return;
    if (S.current?.id === s.id && player.playing) { openFull(true); return; }
    play(s);
  };
  $('#list').onkeydown = e => { if (e.key === 'Enter' && e.target.classList.contains('row')) e.target.click(); };

  $('#miniPP').onclick = () => player.toggle();
  $('#miniOpen').onclick = () => openFull(true);
  $('#fullClose').onclick = () => openFull(false);
  $('#fPP').onclick = () => player.toggle();
  $('#fPrev').onclick = () => step(-1);
  $('#fNext').onclick = () => step(1);
  $('#fFav').onclick = () => S.current && toggleFav(S.current.id);
  window.addEventListener('popstate', () => { if (!$('#full').classList.contains('hide')) openFull(false, true); });
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'Space') { e.preventDefault(); player.toggle(); }
    if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'Escape') { openFull(false); openProv(false); }
  });
}
function openFull(show, fromPop) {
  const el = $('#full'); if (show === !el.classList.contains('hide')) return;
  el.classList.toggle('hide', !show);
  if (show) { updateFull(); history.pushState({ full: 1 }, ''); } else if (!fromPop && history.state?.full) history.back();
}

/* ---------- boot ---------- */
(async function boot() {
  bind();
  try { S.index = await getJSON('data/index.json'); }
  catch { $('#list').innerHTML = `<div class="empty">数据加载失败，请检查网络后刷新</div>`; return; }
  const last = LS.get('last'); if (last) { S.current = last; updateMini(); mediaSession(); }
  const saved = LS.get('prov');
  const first = S.index.provinces.find(p => p.code === saved && p.enabled);
  if (first) setProv(first.code, true);
  else { $('#list').innerHTML = `<div class="empty">请先选择所在省份</div>`; openProv(true); }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
