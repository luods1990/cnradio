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
  clock: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16Zm.5-13H11v6l5.2 3.2.8-1.3-4.5-2.7V7Z"/></svg>',
  radio: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#2a2f3a"/><rect x="12" y="24" width="40" height="26" rx="5" fill="#e8553f"/><circle cx="24" cy="37" r="7" fill="#2a2f3a"/><rect x="35" y="32" width="12" height="3" rx="1.5" fill="#fff"/><rect x="35" y="39" width="12" height="3" rx="1.5" fill="#fff"/><path d="M20 24 44 12" stroke="#c9ced8" stroke-width="3" stroke-linecap="round"/></svg>'),
  cnr: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#c82820"/><circle cx="32" cy="32" r="20" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="2"/><text x="32" y="38" text-anchor="middle" fill="#fff" font-family="-apple-system,PingFang SC,sans-serif" font-size="18" font-weight="700">央广</text></svg>'),
};
const fallbackImg = s => s?.p === '中央台' ? ICON.cnr : ICON.radio;
const coverOf = s => s?.img || fallbackImg(s);
function setImg(el, s) { el.onerror = () => { el.onerror = null; el.src = fallbackImg(s); }; el.src = coverOf(s); }

const NAT_CODE = 'national';

/* ---------- state ---------- */
const S = {
  index: null, prov: null, provData: {}, national: [], nowplaying: {},
  tab: 'all', city: '', q: '',
  favs: LS.get('favs', []), recent: LS.get('recent', []),
  visible: [], current: null,
  sleepAt: 0, sleepStep: 0,
};
const player = new Player();

/* ---------- sleep timer ---------- */
const SLEEP_MINS = [0, 15, 30, 60];
let sleepTick = 0;
function cycleSleep() {
  S.sleepStep = (S.sleepStep + 1) % SLEEP_MINS.length;
  const mins = SLEEP_MINS[S.sleepStep];
  clearInterval(sleepTick);
  if (!mins) {
    S.sleepAt = 0; updateTimerBtn(); toast('已关闭定时'); return;
  }
  S.sleepAt = Date.now() + mins * 60 * 1000;
  updateTimerBtn(); toast(`将在 ${mins} 分钟后停止播放`);
  sleepTick = setInterval(() => {
    const left = S.sleepAt - Date.now();
    if (left <= 0) {
      clearInterval(sleepTick); S.sleepAt = 0; S.sleepStep = 0;
      player.stop(); updateTimerBtn(); toast('定时时间到，已停止播放');
    } else updateTimerBtn();
  }, 1000);
}
function updateTimerBtn() {
  const btn = $('#fTimer'); if (!btn) return;
  if (!S.sleepAt) { btn.innerHTML = ICON.clock + '定时关闭'; btn.classList.remove('on'); return; }
  const sec = Math.max(0, Math.ceil((S.sleepAt - Date.now()) / 1000));
  const m = Math.floor(sec / 60), s = String(sec % 60).padStart(2, '0');
  btn.innerHTML = ICON.clock + `${m}:${s}`; btn.classList.add('on');
}

/* ---------- data ---------- */
async function getJSON(url) { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); }

async function loadProvince(code) {
  if (code === NAT_CODE) return { province: '中央台', code: NAT_CODE, stations: S.national };
  if (S.provData[code]) return S.provData[code];
  const d = await getJSON(`data/p/${code}.json`);
  const pv = S.index.provinces.find(p => p.code === code);
  d.stations.forEach(s => { s.p = pv.name; });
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

/* ---------- search ---------- */
const primary = s => s.fm?.length ? ['fm', s.fm[0]] : s.am?.length ? ['am', s.am[0]] : null;
function matchQuery(s, q) {
  const num = q.replace(/^(fm|am|调频|中波)\s*/i, '');
  if (/^\d+(\.\d+)?$/.test(num)) { const v = parseFloat(num); return (s.fm || []).some(f => Math.abs(f - v) < 0.05) || (s.am || []).includes(v); }
  const t = `${s.n} ${s.c || ''} ${s.p || ''} ${s.cat || ''}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).every(w => t.includes(w));
}

/* ---------- rendering ---------- */
function freqTags(s) {
  const tags = [];
  if (s.fm?.length) tags.push(`<span class="ftag fm">FM ${fmt.fm(s.fm[0])}</span>`);
  if (s.am?.length) tags.push(`<span class="ftag am">AM ${s.am[0]}</span>`);
  return tags.join('');
}
function freqText(s) {
  const a = [];
  if (s.fm?.length) a.push('FM ' + s.fm.map(fmt.fm).join(' / '));
  if (s.am?.length) a.push('AM ' + s.am.join(' / '));
  return a.join('　');
}
function row(s, showProv = false) {
  const fav = S.favs.some(f => f.id === s.id);
  const np = S.nowplaying[s.id];
  const isCur = S.current?.id === s.id;
  const isPlaying = isCur && player.playing;
  const where = showProv && s.p && s.p !== s.c ? `${s.p}${s.c ? ' · ' + s.c : ''}` : s.c;
  const sub = [where, s.cat].filter(Boolean).join(' · ');
  return `<div class="row${isCur ? ' cur' : ''}" data-id="${esc(s.id)}" role="button" tabindex="0">
    <div class="thumb-wrap">
      <img src="${esc(coverOf(s))}" alt="" loading="lazy" data-fb="${esc(fallbackImg(s))}">
      ${isPlaying ? '<div class="eq"><i></i><i></i><i></i></div>' : ''}
    </div>
    <div class="meta">
      <b>${esc(s.n)}</b>
      <small>${freqTags(s)}<span class="sub-txt">${esc(sub)}${s.warn ? ' · <span class="warn">信号不稳</span>' : ''}</span></small>
      <small class="np">${np ? '正在播：' + esc(np) : ''}</small>
    </div>
    <button class="fav${fav ? ' on' : ''}" data-fav="${esc(s.id)}" aria-label="收藏">${ICON.heart}</button>
  </div>`;
}
function section(title, list, showProv = false, actHtml = '') {
  if (!list.length) return '';
  return `<div class="sec-hd"><h3>${esc(title)}<span>${list.length}</span></h3>${actHtml}</div>` + list.map(s => row(s, showProv)).join('');
}
function bindImgFallbacks(root) {
  root.querySelectorAll('img[data-fb]').forEach(img => {
    img.onerror = () => { img.onerror = null; img.src = img.dataset.fb; };
  });
}

let renderTok = 0;
async function render() {
  const tok = ++renderTok;
  const main = $('#list');

  let html = '', visible = [];
  if (S.q) {
    const all = [...S.national];
    for (const pv of S.index.provinces.filter(p => p.enabled)) { try { const x = await loadProvince(pv.code); all.push(...x.stations); } catch {} }
    if (tok !== renderTok) return;
    const seen = new Set();
    const hits = all.filter(s => !seen.has(s.id) && seen.add(s.id) && matchQuery(s, S.q));
    visible = hits;
    html = hits.length ? section(`搜索“${S.q}”`, hits, true) : `<div class="empty">没有找到“${esc(S.q)}”</div>`;
  } else if (S.tab === 'recent') {
    const list = S.recent.map(r => stationById(r.id) || r);
    visible = list;
    html = list.length ? section('最近收听', list, true, '<button class="sec-act" id="clearRecent">清空</button>') : `<div class="empty">还没有收听记录</div>`;
  } else if (S.tab === 'fav') {
    const list = S.favs.map(f => stationById(f.id) || f);
    visible = list;
    html = list.length ? section('我的收藏', list, true) : `<div class="empty">还没有收藏的电台，点电台右侧爱心即可收藏</div>`;
  } else {
    if (!S.prov) { main.innerHTML = `<div class="empty">请先选择地区</div>`; return; }
    let d; try { d = await loadProvince(S.prov.code); } catch { main.innerHTML = `<div class="empty">数据加载失败，请检查网络后重试</div>`; return; }
    if (tok !== renderTok) return;
    let list = d.stations;
    if (S.city) list = list.filter(s => s.c === S.city);
    visible = list;
    const title = S.prov.code === NAT_CODE ? '中央台' : `${S.prov.name}${S.city ? ' · ' + S.city.replace(/(市|土家族苗族自治州)$/, '') : ''}`;
    html = list.length ? section(title, list) : `<div class="empty">这个地区暂无电台</div>`;
  }
  S.visible = visible;
  main.innerHTML = html;
  bindImgFallbacks(main);
  const clr = $('#clearRecent');
  if (clr) clr.onclick = () => { S.recent = []; LS.set('recent', []); toast('已清空最近收听'); render(); };
}

function renderCities() {
  const box = $('#cities');
  if (S.q || S.tab !== 'all' || !S.prov || S.prov.code === NAT_CODE) { box.innerHTML = ''; return; }
  const d = S.provData[S.prov.code];
  if (!d) { box.innerHTML = ''; return; }
  const cnt = {}; d.stations.forEach(s => { if (s.c) cnt[s.c] = (cnt[s.c] || 0) + 1; });
  const cities = Object.entries(cnt).sort((a, b) => {
    if (a[0] === '省台') return -1;
    if (b[0] === '省台') return 1;
    return b[1] - a[1];
  });
  box.innerHTML = `<button data-c="" class="${S.city ? '' : 'on'}">全省</button>` + cities.map(([c, n]) => `<button data-c="${esc(c)}" class="${S.city === c ? 'on' : ''}">${esc(c.replace(/(市|土家族苗族自治州)$/, ''))}<i>${n}</i></button>`).join('');
}

/* ---------- player UI ---------- */
function stationById(id) {
  const n = S.national.find(x => x.id === id); if (n) return n;
  for (const d of Object.values(S.provData)) { const s = d.stations.find(x => x.id === id); if (s) return s; }
  return S.visible.find(s => s.id === id) || S.favs.find(s => s.id === id) || S.recent.find(s => s.id === id);
}
const snap = s => ({ id: s.id, n: s.n, u: s.u, fm: s.fm, am: s.am, img: s.img, c: s.c, p: s.p, cat: s.cat });

function syncRowIndicators() {
  document.querySelectorAll('.row').forEach(el => {
    const isCur = S.current?.id === el.dataset.id;
    el.classList.toggle('cur', isCur);
    const wrap = el.querySelector('.thumb-wrap'); if (!wrap) return;
    const eq = wrap.querySelector('.eq');
    const need = isCur && player.playing;
    if (need && !eq) wrap.insertAdjacentHTML('beforeend', '<div class="eq"><i></i><i></i><i></i></div>');
    else if (!need && eq) eq.remove();
  });
}

function play(s) {
  S.current = s;
  player.play(s);
  S.recent = [snap(s), ...S.recent.filter(r => r.id !== s.id)].slice(0, 30); LS.set('recent', S.recent);
  LS.set('last', snap(s));
  if (S.tab === 'recent' && !S.q) render(); else syncRowIndicators();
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
  setImg($('#miniImg'), s);
  $('#miniName').textContent = s.n;
  const pr = primary(s);
  const st = { loading: '连接中…', error: '暂时无法播放', paused: '已暂停' }[player.state];
  $('#miniSub').textContent = st || [pr ? `${pr[0].toUpperCase()} ${fmt[pr[0]](pr[1])}` : '', S.nowplaying[s.id] || s.c || s.p || ''].filter(Boolean).join(' · ');
  $('#miniPP').innerHTML = ppIcon();
}
function updateFull() {
  const s = S.current; if (!s) return;
  setImg($('#fImg'), s);
  $('#fName').textContent = s.n;
  $('#fWhere').textContent = [s.p, s.c && s.c !== s.p ? s.c : '', s.cat].filter(Boolean).join(' · ') + (freqText(s) ? `\n${freqText(s)}` : '');
  $('#fNow').textContent = S.nowplaying[s.id] ? '正在播：' + S.nowplaying[s.id] : '';
  $('#fPP').innerHTML = ppIcon();
  const fav = S.favs.some(f => f.id === s.id);
  $('#fFav').innerHTML = ICON.heart + (fav ? '已收藏' : '收藏'); $('#fFav').classList.toggle('on', fav);
  updateTimerBtn();
  $('#fState').textContent = { loading: '连接中…', error: '暂时无法播放，可稍后再试或换个台', paused: '', playing: '直播中', idle: '' }[player.state];
  $('#fState').className = 'fstate ' + player.state;
}
function mediaSession() {
  if (!('mediaSession' in navigator) || !S.current) return;
  const s = S.current; const pr = primary(s);
  navigator.mediaSession.metadata = new MediaMetadata({
    title: s.n, artist: [pr ? `${pr[0].toUpperCase()} ${fmt[pr[0]](pr[1])}` : '', s.c || s.p].filter(Boolean).join(' · '), album: '全国电台',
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
  updateMini(); updateFull(); syncRowIndicators();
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

/* ---------- region picker (中央台 + 各省) ---------- */
function openProv(show = true) {
  $('#provSheet').classList.toggle('hide', !show);
  if (!show) return;
  const natBtn = `<button data-code="${NAT_CODE}" class="nat ${S.prov?.code === NAT_CODE ? 'on' : ''}">中央台<i>${S.national.length}</i></button>`;
  const provBtns = S.index.provinces.map(p =>
    `<button data-code="${p.code}" class="${p.enabled ? '' : 'off'} ${S.prov?.code === p.code ? 'on' : ''}" ${p.enabled ? '' : 'disabled'}>${esc(p.name)}${p.enabled ? `<i>${p.count}</i>` : ''}</button>`).join('');
  $('#provGrid').innerHTML = natBtn + provBtns;
}
function setTab(v) {
  S.tab = v;
  $('#tab').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  renderCities(); render();
}
async function setProv(code, silent) {
  const pv = code === NAT_CODE
    ? { name: '中央台', code: NAT_CODE, enabled: true, count: S.national.length }
    : S.index.provinces.find(p => p.code === code && p.enabled);
  if (!pv) return;
  S.prov = pv; S.city = ''; LS.set('prov', code);
  if (S.q) { S.q = ''; $('#q').value = ''; }
  $('#provName').textContent = pv.name;
  openProv(false);
  if (S.tab !== 'all') setTab('all');
  else { await render(); renderCities(); }
  refreshNowPlaying();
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

  $('#tab').onclick = e => { const b = e.target.closest('button'); if (!b) return; setTab(b.dataset.v); };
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
  $('#fTimer').onclick = cycleSleep;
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
  S.national = S.index.national.map(n => ({ ...n, p: '中央台', c: '' }));
  const last = LS.get('last'); if (last) { S.current = last; updateMini(); mediaSession(); }
  const saved = LS.get('prov');
  const first = saved === NAT_CODE ? NAT_CODE : S.index.provinces.find(p => p.code === saved && p.enabled)?.code;
  if (first) setProv(first, true);
  else { $('#list').innerHTML = `<div class="empty">请先选择地区</div>`; openProv(true); }
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
