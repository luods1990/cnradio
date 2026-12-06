import { Player } from './player.js';

/* ---------- tiny helpers ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LS = {
  get: (k, d) => { try { const v = localStorage.getItem('cnradio.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('cnradio.' + k, JSON.stringify(v)); } catch {} },
};
const fmt = { fm: v => v.toFixed(1), am: v => String(v) };
const pad2 = n => String(n).padStart(2, '0');
let toastT = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hide'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hide'), 2600); }

const ICON = {
  play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zm8 0h4v14h-4z"/></svg>',
  load: '<svg viewBox="0 0 24 24" class="spin"><path d="M12 3a9 9 0 1 0 9 9h-2a7 7 0 1 1-7-7z"/></svg>',
  heart: '<svg viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.5-9.3C1 8 3.3 4.5 7 4.5c2 0 3.6 1.2 5 3 1.4-1.8 3-3 5-3 3.7 0 6 3.5 4.5 7.2C19.5 16.4 12 21 12 21Z"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M4 6h16v2H4zm0 5h16v2H4zm0 5h11v2H4z"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16Zm.5-13H11v6l5.2 3.2.8-1.3-4.5-2.7V7Z"/></svg>',
  flag: '<svg viewBox="0 0 24 24"><path d="M5 3h9l.8 2H20v10h-6.8l-.8-2H7v8H5V3Zm2 2v6h6.6l.8 2H18V7h-4.4l-.8-2H7Z"/></svg>',
  radio: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#2a2f3a"/><rect x="12" y="24" width="40" height="26" rx="5" fill="#e8553f"/><circle cx="24" cy="37" r="7" fill="#2a2f3a"/><rect x="35" y="32" width="12" height="3" rx="1.5" fill="#fff"/><rect x="35" y="39" width="12" height="3" rx="1.5" fill="#fff"/><path d="M20 24 44 12" stroke="#c9ced8" stroke-width="3" stroke-linecap="round"/></svg>'),
  cnr: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#c82820"/><circle cx="32" cy="32" r="20" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="2"/><text x="32" y="38" text-anchor="middle" fill="#fff" font-family="-apple-system,PingFang SC,sans-serif" font-size="18" font-weight="700">央广</text></svg>'),
};
const fallbackImg = s => s?.p === '中央台' ? ICON.cnr : ICON.radio;
const coverOf = s => s?.img || fallbackImg(s);
function setImg(el, s) { el.onerror = () => { el.onerror = null; el.src = fallbackImg(s); }; el.src = coverOf(s); }
const qtIdOf = s => (s?.id && /^qt(\d+)$/.test(s.id)) ? s.id.slice(2) : null;

const NAT_CODE = 'national';
const GITHUB_REPO = 'luods1990/cnradio';

/* ---------- live-program quick matchers (音乐 / 新闻 / 评书) ---------- */
const QUICK = {
  music: {
    label: '此刻在播 · 音乐',
    progRe: /音乐|歌|金曲|流行|民谣|古典|旋律|乐享|乐动|听歌|点歌|唱片|怀旧|夜色|爵士|摇滚|蓝调|榜单|爱乐|留声|好声音|经典|唱|DJ|Hit|Music|Classic/i,
    stationRe: /音乐|金曲|流行|古典|爱乐|Music|Classic/i,
  },
  news: {
    label: '此刻在播 · 新闻',
    progRe: /新闻|资讯|早报|晚报|联播|播报|头条|要闻|时事|纵横|观察|评说|早高峰|晚高峰|快讯|热点|天下|焦点|视点|报道|政务|晨报|夜线/i,
    stationRe: /中国之声|新闻|資訊|资讯|News/i,
  },
  pingshu: {
    label: '此刻在播 · 评书',
    progRe: /评书|相声|书场|说书|小品|故事|曲艺|戏曲|粤剧|黄梅戏|楚剧|广播剧|书会|单田芳|袁阔成|刘兰芳|郭德纲|长篇|连播|小说|讲古|剧场/i,
    stationRe: /评书|书场|曲艺|戏曲|故事/i,
  },
};

/* ---------- state ---------- */
const S = {
  index: null, prov: null, provData: {}, national: [], nowplaying: {}, playbills: {},
  tab: 'all', quick: '', city: '', q: '',
  favs: LS.get('favs', []), recent: LS.get('recent', []),
  visible: [], current: null,
  sleepAt: 0, sleepLabel: '',
  progDay: 0, allNpAt: 0,
};
const player = new Player();

/* ---------- sleep timer (scroll-snap wheel HH:MM) ---------- */
let sleepTick = 0, pickH = 0, pickM = 0;
const ITEM_H = 44;
function buildWheels() {
  const wh = $('#wheelH'), wm = $('#wheelM');
  if (wh.children.length) return;
  wh.innerHTML = Array.from({ length: 24 }, (_, i) => `<div data-v="${i}">${pad2(i)}</div>`).join('');
  wm.innerHTML = Array.from({ length: 60 }, (_, i) => `<div data-v="${i}">${pad2(i)}</div>`).join('');
  const wire = (el, max, set) => {
    let t = 0;
    const sync = () => {
      const idx = Math.max(0, Math.min(max - 1, Math.round(el.scrollTop / ITEM_H)));
      set(idx);
      [...el.children].forEach((c, i) => c.classList.toggle('on', i === idx));
      updateTimerPreview();
    };
    el.addEventListener('scroll', () => { clearTimeout(t); t = setTimeout(sync, 40); }, { passive: true });
    el.addEventListener('click', e => {
      const d = e.target.closest('div[data-v]'); if (!d) return;
      el.scrollTo({ top: Number(d.dataset.v) * ITEM_H, behavior: 'smooth' });
    });
  };
  wire(wh, 24, v => { pickH = v; });
  wire(wm, 60, v => { pickM = v; });
}
function updateTimerPreview() {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), pickH, pickM, 0, 0);
  const day = target.getTime() <= now.getTime() ? '明天' : '今天';
  $('#timerPreview').textContent = `将于 ${day} ${pad2(pickH)}:${pad2(pickM)} 自动停止播放`;
}
function openTimer(show = true) {
  $('#timerSheet').classList.toggle('hide', !show);
  if (!show) return;
  buildWheels();
  const d = S.sleepAt ? new Date(S.sleepAt) : new Date(Date.now() + 30 * 60 * 1000);
  pickH = d.getHours(); pickM = d.getMinutes();
  const wh = $('#wheelH'), wm = $('#wheelM');
  wh.scrollTop = pickH * ITEM_H;
  wm.scrollTop = pickM * ITEM_H;
  [...wh.children].forEach((c, i) => c.classList.toggle('on', i === pickH));
  [...wm.children].forEach((c, i) => c.classList.toggle('on', i === pickM));
  updateTimerPreview();
}
function saveTimer() {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), pickH, pickM, 0, 0);
  let tomorrow = false;
  if (target.getTime() <= now.getTime()) { target.setDate(target.getDate() + 1); tomorrow = true; }
  S.sleepAt = target.getTime();
  S.sleepLabel = `${pad2(pickH)}:${pad2(pickM)}`;
  clearInterval(sleepTick);
  sleepTick = setInterval(() => {
    if (Date.now() >= S.sleepAt) {
      clearInterval(sleepTick); S.sleepAt = 0; S.sleepLabel = '';
      player.stop(); updateTimerBtn(); toast('定时时间到，已停止播放');
    }
  }, 1000);
  updateTimerBtn();
  openTimer(false);
  toast(`已设定${tomorrow ? '明天' : '今天'} ${S.sleepLabel} 停止播放`);
}
function clearTimer() {
  clearInterval(sleepTick); S.sleepAt = 0; S.sleepLabel = '';
  updateTimerBtn(); openTimer(false); toast('已关闭定时');
}
function updateTimerBtn() {
  const btn = $('#fTimer'); if (!btn) return;
  if (!S.sleepAt) { btn.innerHTML = ICON.clock + '定时关闭'; btn.classList.remove('on'); return; }
  btn.innerHTML = ICON.clock + `${S.sleepLabel} 停`; btn.classList.add('on');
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

async function fetchQtNowPlaying(qtId) {
  for (let page = 1; page < 5; page++) {
    const d = await getJSON(`https://rapi.qingting.fm/categories/${qtId}/channels?with_total=true&page=${page}&pagesize=100`);
    const items = Array.isArray(d.Data) ? d.Data : (d.Data?.items || []);
    for (const it of items) if (it.nowplaying?.title) S.nowplaying['qt' + it.content_id] = it.nowplaying.title;
    if (items.length < 100) break;
  }
}

/** live "now playing" from Qingting for the current province */
async function refreshNowPlaying() {
  const pv = S.prov; if (!pv?.qt) return;
  try {
    await fetchQtNowPlaying(pv.qt);
    document.querySelectorAll('.row[data-id]').forEach(el => { const n = S.nowplaying[el.dataset.id]; const x = el.querySelector('.np'); if (x && n) x.textContent = '正在播：' + n; });
    updateMini(); updateFull();
  } catch {}
}

/** run async fn over items with bounded concurrency (friendly for 34-region nationwide fetches) */
async function mapPool(items, limit, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const cur = items[i++]; try { await fn(cur); } catch {} }
  }));
}

/** live "now playing" across ALL enabled provinces (for national 音乐/新闻/评书 quick finder) */
async function refreshAllNowPlaying(force = false) {
  if (!force && Date.now() - S.allNpAt < 3 * 60 * 1000) return;
  const provs = S.index.provinces.filter(p => p.enabled && p.qt);
  await mapPool(provs, 6, p => fetchQtNowPlaying(p.qt));
  S.allNpAt = Date.now();
}
setInterval(() => { if (S.quick) refreshAllNowPlaying(true).then(() => render()); else refreshNowPlaying(); }, 4 * 60 * 1000);

/** fetch full-week program schedule for a Qingting station */
async function loadPlaybill(s) {
  const qid = qtIdOf(s); if (!qid) return null;
  if (S.playbills[qid]) return S.playbills[qid];
  const d = await getJSON(`https://rapi.qingting.fm/v2/channels/${qid}/playbills?day=1,2,3,4,5,6,7`);
  const data = d?.data || null;
  if (data) {
    S.playbills[qid] = data;
    const cur = findLiveProgram(data);
    if (cur) { S.nowplaying[s.id] = cur.title; updateMini(); updateFull(); }
  }
  return data;
}
function dayKey(offset = 0) {
  const d = new Date(); d.setDate(d.getDate() + offset);
  return String(d.getDay() + 1);   // Qingting: 1=Sun .. 7=Sat
}
function nowHMS() {
  const d = new Date();
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}
function findLiveProgram(pb) {
  const list = pb?.[dayKey(0)] || [];
  const t = nowHMS();
  return list.find(p => p.start_time <= t && t < p.end_time) || null;
}

/* ---------- program schedule sheet (Scheme A) ---------- */
async function openProg(show = true) {
  $('#progSheet').classList.toggle('hide', !show);
  if (!show || !S.current) return;
  S.progDay = 0;
  $('#progTitle').textContent = `${S.current.n} · 节目单`;
  $('#progDays').querySelectorAll('button').forEach(b => b.classList.toggle('on', Number(b.dataset.d) === 0));
  $('#progList').innerHTML = `<div class="empty">加载节目单中…</div>`;
  try {
    const pb = await loadPlaybill(S.current);
    renderProgList(pb);
  } catch {
    $('#progList').innerHTML = `<div class="empty">暂时无法获取节目单</div>`;
  }
}
function renderProgList(pb) {
  const box = $('#progList');
  const list = pb?.[dayKey(S.progDay)] || [];
  if (!list.length) { box.innerHTML = `<div class="empty">暂无当日节目单</div>`; return; }
  const t = nowHMS();
  box.innerHTML = list.map(p => {
    const isLive = S.progDay === 0 && p.start_time <= t && t < p.end_time;
    const isPast = S.progDay < 0 || (S.progDay === 0 && p.end_time <= t);
    const hosts = (p.broadcasters || []).map(b => b.username).filter(Boolean).join('、');
    const time = `${(p.start_time || '').slice(0, 5)} - ${(p.end_time || '').slice(0, 5)}`;
    return `<div class="prog-item${isLive ? ' live' : ''}${isPast ? ' past' : ''}">
      <span class="prog-time">${esc(time)}</span>
      <div class="prog-info"><b>${esc(p.title)}</b>${hosts ? `<small>主播：${esc(hosts)}</small>` : ''}</div>
      ${isLive ? '<span class="prog-live">直播中</span>' : ''}
    </div>`;
  }).join('');
  const liveEl = box.querySelector('.prog-item.live');
  if (liveEl) setTimeout(() => liveEl.scrollIntoView({ block: 'center' }), 60);
}

/* ---------- search ---------- */
function matchQuery(s, q) {
  const num = q.replace(/^(fm|am|调频|中波)\s*/i, '');
  if (/^\d+(\.\d+)?$/.test(num)) { const v = parseFloat(num); return (s.fm || []).some(f => Math.abs(f - v) < 0.05) || (s.am || []).includes(v); }
  const np = S.nowplaying[s.id] || '';
  const t = `${s.n} ${np} ${s.c || ''} ${s.p || ''}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).every(w => t.includes(w));
}

/* ---------- rendering ---------- */
function freqLine(s) {
  const a = [];
  if (s.fm?.length) a.push('FM ' + s.fm.map(fmt.fm).join(' / '));
  if (s.am?.length) a.push('AM ' + s.am.join(' / '));
  return a.join(' · ');
}
function row(s, opts = {}) {
  const fav = S.favs.some(f => f.id === s.id);
  const np = S.nowplaying[s.id];
  const isCur = S.current?.id === s.id;
  const isPlaying = isCur && player.playing;
  const fq = freqLine(s);
  const metaLine = opts.showProv && s.p ? [s.p, fq].filter(Boolean).join(' · ') : fq;
  return `<div class="row${isCur ? ' cur' : ''}" data-id="${esc(s.id)}" role="button" tabindex="0">
    <div class="thumb-wrap">
      <img src="${esc(coverOf(s))}" alt="" loading="lazy" data-fb="${esc(fallbackImg(s))}">
      ${isPlaying ? '<div class="eq"><i></i><i></i><i></i></div>' : ''}
    </div>
    <div class="meta">
      <b>${esc(s.n)}</b>
      <small class="freq">${esc(metaLine)}${s.warn ? (metaLine ? ' · ' : '') + '<span class="warn">信号不稳</span>' : ''}</small>
      <small class="np${opts.hitNp && np ? ' hit' : ''}">${np ? '正在播：' + esc(np) : ''}</small>
    </div>
    <button class="fav${fav ? ' on' : ''}" data-fav="${esc(s.id)}" aria-label="收藏">${ICON.heart}</button>
  </div>`;
}
function section(title, list, actHtml = '', opts = {}) {
  if (!list.length) return '';
  return `<div class="sec-hd"><h3>${esc(title)}<span>${list.length}</span></h3>${actHtml}</div>` + list.map(s => row(s, opts)).join('');
}
function bindImgFallbacks(root) {
  root.querySelectorAll('img[data-fb]').forEach(img => {
    img.onerror = () => { img.onerror = null; img.src = img.dataset.fb; };
  });
}

async function allEnabledStations() {
  const all = [...S.national];
  const provs = S.index.provinces.filter(p => p.enabled);
  await mapPool(provs, 8, async p => { const d = await loadProvince(p.code); all.push(...d.stations); });
  const seen = new Set();
  return all.filter(s => !seen.has(s.id) && seen.add(s.id));
}

let renderTok = 0;
async function render() {
  const tok = ++renderTok;
  const main = $('#list');

  let html = '', visible = [];
  if (S.q) {
    const all = await allEnabledStations();
    if (tok !== renderTok) return;
    const hits = all.filter(s => matchQuery(s, S.q));
    visible = hits;
    html = hits.length ? section(`搜索“${S.q}”`, hits, '', { showProv: true }) : `<div class="empty">没有找到“${esc(S.q)}”</div>`;
  } else if (S.quick) {
    const qcfg = QUICK[S.quick];
    if (!S.allNpAt) main.innerHTML = `<div class="empty">正在检索全国此刻在播节目…</div>`;
    const [all] = await Promise.all([allEnabledStations(), refreshAllNowPlaying()]);
    if (tok !== renderTok) return;
    // Tier 1: live program title explicitly matches right now; Tier 2: dedicated stations with no live program feed
    const liveHits = [], dedicated = [];
    for (const s of all) {
      const np = S.nowplaying[s.id] || '';
      if (np && qcfg.progRe.test(np)) liveHits.push(s);
      else if (!np && qcfg.stationRe.test(`${s.n} ${s.cat || ''}`)) dedicated.push(s);
    }
    visible = [...liveHits, ...dedicated];
    html = visible.length
      ? section(qcfg.label, visible, '<button class="sec-act" id="refreshQuick">刷新节目</button>', { showProv: true, hitNp: true })
      : `<div class="empty">此刻全国已上线电台暂无此类节目，可稍后点刷新</div>`;
  } else if (S.tab === 'recent') {
    const list = S.recent.map(r => stationById(r.id) || r);
    visible = list;
    html = list.length ? section('最近收听', list, '<button class="sec-act" id="clearRecent">清空</button>') : `<div class="empty">还没有收听记录</div>`;
  } else if (S.tab === 'fav') {
    const list = S.favs.map(f => stationById(f.id) || f);
    visible = list;
    html = list.length ? section('我的收藏', list) : `<div class="empty">还没有收藏的电台，点电台右侧爱心即可收藏</div>`;
  } else {
    if (!S.prov) { main.innerHTML = `<div class="empty">请先选择地区</div>`; return; }
    let d; try { d = await loadProvince(S.prov.code); } catch { main.innerHTML = `<div class="empty">数据加载失败，请检查网络后重试</div>`; return; }
    if (tok !== renderTok) return;
    let list = d.stations;
    if (S.city) list = list.filter(s => s.c === S.city);
    visible = list;
    const title = S.prov.code === NAT_CODE ? '中央台' : `${S.prov.name}${S.city ? ' · ' + shortCity(S.city) : ''}`;
    html = list.length ? section(title, list) : `<div class="empty">这个地区暂无电台</div>`;
  }
  S.visible = visible;
  main.innerHTML = html;
  bindImgFallbacks(main);
  const clr = $('#clearRecent');
  if (clr) clr.onclick = () => { S.recent = []; LS.set('recent', []); toast('已清空最近收听'); render(); };
  const ref = $('#refreshQuick');
  if (ref) ref.onclick = async () => { ref.textContent = '刷新中…'; await refreshAllNowPlaying(true); toast('已更新此刻在播节目'); render(); };
}

const SHORT_CITY_RE = /(土家族苗族自治州|朝鲜族自治州|藏族羌族自治州|藏族自治州|彝族自治州|白族自治州|傣族景颇族自治州|傣族自治州|哈尼族彝族自治州|壮族苗族自治州|傈僳族自治州|回族自治州|蒙古族藏族自治州|蒙古自治州|哈萨克自治州|柯尔克孜自治州|苗族侗族自治州|布依族苗族自治州|自治州|地区|盟|市)$/;
const shortCity = c => (c || '').replace(SHORT_CITY_RE, '');
const NON_PROV = new Set(['北京', '天津', '上海', '重庆', '内蒙古', '广西', '西藏', '宁夏', '新疆', '台湾', '香港', '澳门']);
const TOP_GROUPS = new Set(['省台', '全岛', '香港电台', '澳广视']);

function renderCities() {
  const box = $('#cities');
  if (S.q || S.quick || S.tab !== 'all' || !S.prov || S.prov.code === NAT_CODE) { box.innerHTML = ''; return; }
  const d = S.provData[S.prov.code];
  if (!d) { box.innerHTML = ''; return; }
  const cnt = {}; d.stations.forEach(s => { if (s.c) cnt[s.c] = (cnt[s.c] || 0) + 1; });
  const cities = Object.entries(cnt).sort((a, b) => {
    const ta = TOP_GROUPS.has(a[0]) ? 1 : 0, tb = TOP_GROUPS.has(b[0]) ? 1 : 0;
    if (ta !== tb) return tb - ta;
    return b[1] - a[1];
  });
  if (cities.length < 2) { box.innerHTML = ''; return; }
  const allLabel = NON_PROV.has(S.prov.name) ? '全部' : '全省';
  box.innerHTML = `<button data-c="" class="${S.city ? '' : 'on'}">${allLabel}</button>` + cities.map(([c, n]) => `<button data-c="${esc(c)}" class="${S.city === c ? 'on' : ''}">${esc(shortCity(c))}<i>${n}</i></button>`).join('');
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
  if (S.tab === 'recent' && !S.q && !S.quick) render(); else syncRowIndicators();
  updateMini(); updateFull(); mediaSession();
  if (qtIdOf(s) && !S.nowplaying[s.id]) loadPlaybill(s).catch(() => {});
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
  const st = { loading: '连接中…', error: '暂时无法播放', paused: '已暂停' }[player.state];
  $('#miniSub').textContent = st || S.nowplaying[s.id] || freqLine(s) || '直播中';
  $('#miniPP').innerHTML = ppIcon();
}
function updateFull() {
  const s = S.current; if (!s) return;
  setImg($('#fImg'), s);
  setImg($('#fBg'), s);
  $('#fName').textContent = s.n;
  $('#fNow').textContent = S.nowplaying[s.id] ? `正在播：${S.nowplaying[s.id]}` : (freqLine(s) || '');
  $('#fPP').innerHTML = ppIcon();
  const fav = S.favs.some(f => f.id === s.id);
  $('#fFav').innerHTML = ICON.heart + (fav ? '已收藏' : '收藏'); $('#fFav').classList.toggle('on', fav);
  const hasProg = !!qtIdOf(s);
  $('#fProg').classList.toggle('hide', !hasProg);
  $('#fProg').innerHTML = ICON.list + '节目单';
  updateTimerBtn();
  $('#fReport').innerHTML = ICON.flag + '反馈';
  $('#fState').textContent = { loading: '连接中…', error: '暂时无法播放 · 点此反馈问题', paused: '', playing: '直播中', idle: '' }[player.state];
  $('#fState').className = 'fstate ' + player.state;
}

/* ---------- station feedback -> repo sync ---------- */
let fbReason = '无法播放';
function openFeedback(show = true) {
  $('#fbSheet').classList.toggle('hide', !show);
  if (!show || !S.current) return;
  const s = S.current;
  $('#fbStation').textContent = `${s.p ? s.p + ' · ' : ''}${s.n} (${s.id})`;
  fbReason = '无法播放';
  $('#fbReasons').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.r === fbReason));
  $('#fbNote').value = '';
}
async function submitFeedback() {
  const s = S.current; if (!s) return;
  const payload = {
    id: s.id,
    name: s.n,
    province: s.p || '',
    reason: fbReason,
    note: $('#fbNote').value.trim(),
    url: player.currentUrl || (s.u?.[0] || ''),
    error: player.lastError || '',
    reportedAt: new Date().toISOString(),
  };
  const saved = LS.get('feedback', []);
  LS.set('feedback', [payload, ...saved].slice(0, 50));

  // 1. Local dev server mode: directly write into repo data/feedback.json
  try {
    const r = await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (r.ok) {
      const j = await r.json();
      if (j?.ok) {
        openFeedback(false);
        toast('已同步写入本地代码仓库 data/feedback.json');
        return;
      }
    }
  } catch {}

  // 2. GitHub Pages online mode: open pre-filled GitHub Issue -> Action auto-commits to data/feedback.json
  const title = `[反馈] ${payload.province ? payload.province + ' · ' : ''}${payload.name}（${payload.reason}）`;
  const body = [
    `**电台名称**：${payload.name} (\`${payload.id}\`)`,
    `**所属地区**：${payload.province || '-'}`,
    `**问题类型**：${payload.reason}`,
    payload.note ? `**补充说明**：${payload.note}` : '',
    '',
    '<!-- 自动同步数据块，请勿修改下方 JSON -->',
    '```json',
    JSON.stringify(payload, null, 2),
    '```',
  ].filter(Boolean).join('\n');
  const issueUrl = `https://github.com/${GITHUB_REPO}/issues/new?labels=station-feedback&title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  window.open(issueUrl, '_blank', 'noopener');
  openFeedback(false);
  toast('已打开代码仓库反馈单，点击提交即可自动入库');
}
function mediaSession() {
  if (!('mediaSession' in navigator) || !S.current) return;
  const s = S.current;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: s.n, artist: S.nowplaying[s.id] || freqLine(s) || '全国电台', album: '全国电台',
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
  try { window.AndroidHost?.setPlaying(player.playing, S.current?.n || ''); } catch {}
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

/* ---------- region picker (中央台 + 各省含台湾) ---------- */
function openProv(show = true) {
  $('#provSheet').classList.toggle('hide', !show);
  if (!show) return;
  const natBtn = `<button data-code="${NAT_CODE}" class="nat ${S.prov?.code === NAT_CODE ? 'on' : ''}">中央台<i>${S.national.length}</i></button>`;
  const provBtns = S.index.provinces.map(p =>
    `<button data-code="${p.code}" class="${p.enabled ? '' : 'off'} ${S.prov?.code === p.code ? 'on' : ''}" ${p.enabled ? '' : 'disabled'}>${esc(p.name)}${p.enabled ? `<i>${p.count}</i>` : ''}</button>`).join('');
  $('#provGrid').innerHTML = natBtn + provBtns;
  const hint = $('#provSheet .hint');
  if (hint) hint.classList.toggle('hide', S.index.provinces.every(p => p.enabled));
}
function setQuick(k) {
  S.quick = S.quick === k ? '' : k;
  $('#quick').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === S.quick));
  if (S.quick && S.q) { S.q = ''; $('#q').value = ''; }
  renderCities(); render();
}
function setTab(v) {
  S.tab = v;
  if (S.quick) { S.quick = ''; $('#quick').querySelectorAll('button').forEach(b => b.classList.remove('on')); }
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
  if (S.quick) { S.quick = ''; $('#quick').querySelectorAll('button').forEach(b => b.classList.remove('on')); }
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
  $('#quick').onclick = e => { const b = e.target.closest('button[data-k]'); if (!b) return; setQuick(b.dataset.k); };
  $('#cities').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.city = b.dataset.c; renderCities(); render(); };

  let qT = 0;
  $('#q').oninput = e => {
    clearTimeout(qT);
    qT = setTimeout(() => {
      S.q = e.target.value.trim();
      if (S.q && S.quick) { S.quick = ''; $('#quick').querySelectorAll('button').forEach(b => b.classList.remove('on')); }
      renderCities(); render();
    }, 200);
  };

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
  $('#fProg').onclick = () => openProg(true);
  $('#fTimer').onclick = () => openTimer(true);
  $('#fReport').onclick = () => openFeedback(true);
  $('#fState').onclick = () => { if (player.state === 'error') openFeedback(true); };

  $('#fbClose').onclick = () => openFeedback(false);
  $('#fbSheet').onclick = e => { if (e.target.id === 'fbSheet') openFeedback(false); };
  $('#fbReasons').onclick = e => {
    const b = e.target.closest('button[data-r]'); if (!b) return;
    fbReason = b.dataset.r;
    $('#fbReasons').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  };
  $('#fbSubmit').onclick = submitFeedback;

  $('#progClose').onclick = () => openProg(false);
  $('#progSheet').onclick = e => { if (e.target.id === 'progSheet') openProg(false); };
  $('#progDays').onclick = e => {
    const b = e.target.closest('button[data-d]'); if (!b || !S.current) return;
    S.progDay = Number(b.dataset.d);
    $('#progDays').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    const qid = qtIdOf(S.current);
    if (qid && S.playbills[qid]) renderProgList(S.playbills[qid]);
  };

  $('#timerClose').onclick = () => openTimer(false);
  $('#timerSheet').onclick = e => { if (e.target.id === 'timerSheet') openTimer(false); };
  $('#timerSave').onclick = saveTimer;
  $('#timerClear').onclick = clearTimer;

  window.addEventListener('popstate', () => { if (!$('#full').classList.contains('hide')) openFull(false, true); });
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'Space') { e.preventDefault(); player.toggle(); }
    if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'Escape') { openFeedback(false); openProg(false); openTimer(false); openFull(false); openProv(false); }
  });
}
function openFull(show, fromPop) {
  const el = $('#full'); if (show === !el.classList.contains('hide')) return;
  el.classList.toggle('hide', !show);
  if (show) {
    updateFull();
    if (S.current && qtIdOf(S.current) && !S.nowplaying[S.current.id]) loadPlaybill(S.current).catch(() => {});
    history.pushState({ full: 1 }, '');
  } else if (!fromPop && history.state?.full) history.back();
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
