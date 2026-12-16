import { Player } from './player.js';
import { prefetchYunting, enrichStationUrls, yuntingUrlsFor } from './yunting.js';
import { adjacent, uniqueStations, readPosition, restorePosition, filterCity, stationRowHeight, swipeDirection } from './library.js';
import { esc, shortCity, icon, btn, bindIndex, nav, regionBar, top, topTitle, picker, head, pop, field } from './navigation.js';

/* ---------- tiny helpers ---------- */
const $ = s => document.querySelector(s);
const LS = {
  get: (k, d) => { try { const v = localStorage.getItem('cnradio.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('cnradio.' + k, JSON.stringify(v)); } catch {} },
};
const fmt = { fm: v => v.toFixed(1), am: v => String(v) };
const pad2 = n => String(n).padStart(2, '0');
let toastT = 0;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hide'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hide'), 2600); }

const ICON = {
  play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l11-6.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M6.5 5.5h3.8v13H6.5zm7.2 0h3.8v13h-3.8z"/></svg>',
  load: '<svg viewBox="0 0 24 24" class="spin"><path d="M12 3a9 9 0 1 0 9 9h-2a7 7 0 1 1-7-7z"/></svg>',
  heart: '<svg viewBox="0 0 24 24"><path d="m12 21.35-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>',
  heartLine: '<svg viewBox="0 0 24 24"><path d="M16.5 3c-1.74 0-3.41.81-4.5 2.09C10.91 3.81 9.24 3 7.5 3 4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54L12 21.35l1.45-1.32C18.6 15.36 22 12.28 22 8.5 22 5.42 19.58 3 16.5 3zm-4.4 15.55-.1.1-.1-.1C7.14 14.24 4 11.39 4 8.5 4 6.5 5.5 5 7.5 5c1.54 0 3.04.99 3.57 2.36h1.87C13.46 5.99 14.96 5 16.5 5c2 0 3.5 1.5 3.5 3.5 0 2.89-3.14 5.74-7.9 10.05z"/></svg>',
  list: '<svg viewBox="0 0 24 24"><path d="M4 6h16v2H4zm0 5h16v2H4zm0 5h11v2H4z"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16Zm.5-13H11v6l5.2 3.2.8-1.3-4.5-2.7V7Z"/></svg>',
  flag: '<svg viewBox="0 0 24 24"><path d="M5 3h9l.8 2H20v10h-6.8l-.8-2H7v8H5V3Zm2 2v6h6.6l.8 2H18V7h-4.4l-.8-2H7Z"/></svg>',
  volOn: '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.47 4.47 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/></svg>',
  volMute: '<svg viewBox="0 0 24 24"><path d="M16.5 12A4.5 4.5 0 0 0 14 8v2.2l2.5 2.5V12zM19 12c0 .9-.2 1.8-.5 2.6l1.5 1.5A8.9 8.9 0 0 0 21 12a9 9 0 0 0-7-8.8v2.1A7 7 0 0 1 19 12zM4.3 3 3 4.3 7.7 9H3v6h4l5 5v-6.7l4.3 4.3c-.7.5-1.4.9-2.3 1.1v2.1a8.9 8.9 0 0 0 3.7-1.8l2 2 1.3-1.3L4.3 3zM12 4 9.9 6.1 12 8.2V4z"/></svg>',
  radio: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#2a2f3a"/><rect x="12" y="24" width="40" height="26" rx="5" fill="#e8553f"/><circle cx="24" cy="37" r="7" fill="#2a2f3a"/><rect x="35" y="32" width="12" height="3" rx="1.5" fill="#fff"/><rect x="35" y="39" width="12" height="3" rx="1.5" fill="#fff"/><path d="M20 24 44 12" stroke="#c9ced8" stroke-width="3" stroke-linecap="round"/></svg>'),
  cnr: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#c82820"/><circle cx="32" cy="32" r="20" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="2"/><text x="32" y="38" text-anchor="middle" fill="#fff" font-family="-apple-system,PingFang SC,sans-serif" font-size="18" font-weight="700">央广</text></svg>'),
};
const CNR_BADGES = {
  'cnr-zgzs': ['CNR 1', '#C82820'],
  'cnr-jjzs': ['CNR 2', '#D97706'],
  'cnr-yyzs': ['CNR 3', '#7C3AED'],
  'cnr-jdyy': ['CNR 4', '#0F766E'],
  'cnr-thzs': ['CNR 5', '#0284C7'],
  'cnr-szzs': ['CNR 6', '#B45309'],
  'cnr-dwqzs': ['CNR 7', '#2563EB'],
  'cnr-mzzs': ['CNR 8', '#059669'],
  'cnr-wyzs': ['CNR 9', '#9333EA'],
  'cnr-lnzs': ['CNR 10', '#C2410C'],
  'cnr-zygb': ['CNR 11', '#9A3412'],
  'cnr-wygb': ['CNR 13', '#4F46E5'],
  'cnr-xgzs': ['CNR 14', '#BE123C'],
  'cnr-xczs': ['CNR 16', '#15803D'],
  'cnr-hygb': ['CNR 17', '#1D4ED8'],
  'cnr-nhzs': ['CMG', '#0369A1'],
};
const cnrBadgeCache = {};
function cnrBadgeImg(s) {
  const spec = s?.id && CNR_BADGES[s.id];
  if (!spec) return ICON.cnr;
  if (!cnrBadgeCache[s.id]) {
    const [code, bg] = spec;
    const fs = code.length >= 6 ? 13.5 : 15.5;
    cnrBadgeCache[s.id] = 'data:image/svg+xml,' + encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${bg}"/><text x="32" y="37" text-anchor="middle" fill="#fff" font-family="-apple-system,BlinkMacSystemFont,PingFang SC,sans-serif" font-size="${fs}" font-weight="800" letter-spacing="-0.3">${code}</text></svg>`
    );
  }
  return cnrBadgeCache[s.id];
}
const fallbackImg = s => s?.p === '中央台' ? cnrBadgeImg(s) : ICON.radio;
const coverOf = s => s?.img || fallbackImg(s);
function setImg(el, s) { el.onerror = () => { el.onerror = null; el.src = fallbackImg(s); }; el.src = coverOf(s); }
const qtIdOf = s => (s?.id && /^qt(\d+)$/.test(s.id)) ? s.id.slice(2) : null;

const NAT_CODE = 'national';
const FEEDBACK_API = 'https://cnradio-feedback.cnradio-luods.workers.dev/api/feedback';
const REMOTE_DATA_BASE = 'https://luods1990.github.io/cnradio/';
const IS_APK = location.hostname === 'appassets.androidplatform.net';
const IS_IOS_WEB = !IS_APK && (/iPad|iPhone|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

/* ---------- "精选" live-program matchers (音乐 / 新闻 / 评书) ---------- */
const QUICK = {
  music: {
    label: '精选 · 音乐节目',
    progRe: /音乐|歌|金曲|流行|民谣|古典|旋律|乐享|乐动|听歌|点歌|唱片|怀旧|夜色|爵士|摇滚|蓝调|榜单|爱乐|留声|好声音|经典|唱|DJ|Hit|Music|Classic/i,
    stationRe: /音乐|金曲|流行|古典|爱乐|Music|Classic/i,
  },
  news: {
    label: '精选 · 新闻资讯',
    progRe: /新闻|资讯|早报|晚报|联播|播报|头条|要闻|时事|纵横|观察|评说|早高峰|晚高峰|快讯|热点|天下|焦点|视点|报道|政务|晨报|夜线/i,
    stationRe: /中国之声|新闻|資訊|资讯|News/i,
  },
  pingshu: {
    label: '精选 · 评书曲艺',
    progRe: /评书|相声|书场|说书|小品|故事|曲艺|戏曲|粤剧|黄梅戏|楚剧|广播剧|书会|单田芳|袁阔成|刘兰芳|郭德纲|长篇|连播|小说|讲古|剧场/i,
    stationRe: /评书|书场|曲艺|戏曲|故事/i,
  },
};

/* ---------- state ---------- */
const S = {
  index: null, prov: null, provData: {}, national: [], nowplaying: {}, playbills: {},
  quick: '', swCity: '',
  favs: LS.get('favs', []), recent: LS.get('recent', []), recentProvs: LS.get('recentProvs', []),
  visible: [], current: null,
  sleepAt: 0, sleepLabel: '',
  progDay: 0, allNpAt: 0,
};
const player = new Player();
player.audio.hidden = true;
document.body.append(player.audio);

/* ---------- volume UI ---------- */
function syncVolumeUI() {
  const v = Math.round(player.volume * 100);
  const sl = $('#volRange');
  if (sl) {
    sl.value = String(v);
    sl.style.setProperty('--vp', v + '%');
  }
  const btn = $('#volMute');
  if (btn) btn.innerHTML = player.muted ? ICON.volMute : ICON.volOn;
}
player.addEventListener('volume', syncVolumeUI);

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
  // A tap on Confirm can precede the debounced wheel scroll handler.
  pickH = Math.max(0, Math.min(23, Math.round($('#wheelH').scrollTop / ITEM_H)));
  pickM = Math.max(0, Math.min(59, Math.round($('#wheelM').scrollTop / ITEM_H)));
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
  syncMiniExtras();
  const btn = $('#fTimer'); if (!btn) return;
  if (!S.sleepAt) { btn.innerHTML = ICON.clock + '定时关闭'; btn.classList.remove('on'); return; }
  btn.innerHTML = ICON.clock + `${S.sleepLabel} 停`; btn.classList.add('on');
}

/* ---------- data (with APK online auto-sync fallback to embedded assets) ---------- */
async function getJSON(url, timeout = 12000) {
  const r = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(timeout) });
  if (!r.ok) throw new Error(url + ' ' + r.status);
  return r.json();
}
async function getDataJSON(relPath) {
  if (IS_APK) {
    try { return await getJSON(REMOTE_DATA_BASE + relPath, 3500); }
    catch { /* fall back to embedded APK asset */ }
  }
  return getJSON(relPath);
}

const pendingProvinces = new Map();
async function loadProvince(code) {
  if (code === NAT_CODE) return { province: '中央台', code, stations: S.national };
  if (S.provData[code]) return S.provData[code];
  if (!pendingProvinces.has(code)) {
    const request = getDataJSON(`data/p/${code}.json`).then(d => {
      d.stations.forEach(s => { s.p = d.province; });
      S.provData[code] = d;
      return d;
    }).finally(() => pendingProvinces.delete(code));
    pendingProvinces.set(code, request);
  }
  return pendingProvinces.get(code);
}
async function fetchQtNowPlaying(qtId) {
  for (let page = 1; page < 5; page++) {
    const d = await getJSON(`https://rapi.qingting.fm/categories/${qtId}/channels?with_total=true&page=${page}&pagesize=100`);
    const items = Array.isArray(d.Data) ? d.Data : (d.Data?.items || []);
    for (const it of items) if (it.nowplaying?.title) S.nowplaying['qt' + it.content_id] = it.nowplaying.title;
    if (items.length < 100) break;
  }
}

function syncPrograms() {
  if (!isPicker()) {
    const list = scrollBox();
    const mark = readPosition(list);
    for (const el of list.querySelectorAll('.row[data-id]')) {
      const title = S.nowplaying[el.dataset.id];
      if (title) el.querySelector('.np').textContent = '正在播：' + title;
    }
    restorePosition(list, mark);
  }
  updateMini();
  updateFull();
}

async function refreshNowPlaying() {
  const pv = S.prov; if (!pv?.qt) return;
  try {
    await fetchQtNowPlaying(pv.qt);
    syncPrograms();
  } catch {}
}

async function mapPool(items, limit, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const cur = items[i++]; try { await fn(cur); } catch {} }
  }));
}

let programRequest;
function refreshAllNowPlaying(force = false) {
  if (programRequest) return programRequest;
  if (!force && Date.now() - S.allNpAt < 3 * 60 * 1000) return;
  const provs = provinces().filter(p => p.qt);
  programRequest = mapPool(provs, 6, p => fetchQtNowPlaying(p.qt)).then(() => {
    S.allNpAt = Date.now();
    programRequest = null;
    if (page === 'cat') render();
    syncPrograms();
  });
  return programRequest;
}
setInterval(() => {
  if (page === 'cat') refreshAllNowPlaying(true);
  else refreshNowPlaying();
}, 4 * 60 * 1000);

/* ---------- program schedule ---------- */
async function loadPlaybill(s) {
  const qid = qtIdOf(s); if (!qid) return null;
  if (S.playbills[qid]) return S.playbills[qid];
  const d = await getJSON(`https://rapi.qingting.fm/v2/channels/${qid}/playbills?day=1,2,3,4,5,6,7`);
  const data = d?.data || null;
  if (data) {
    S.playbills[qid] = data;
    const cur = findLiveProgram(data);
    if (cur) { S.nowplaying[s.id] = cur.title; syncPrograms(); }
  }
  return data;
}
function dayKey(offset = 0) {
  const d = new Date(); d.setDate(d.getDate() + offset);
  return String(d.getDay() + 1);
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
  if (a.length) return a.join(' · ');
  if (s.fl) return s.fl;
  if (s.p && s.p !== '中央台' && s.p !== '中央') return '网络电台';
  return '';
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
      <div class="row-title"><b>${esc(s.n)}</b>${s.warn ? '<span class="warn-pill">信号不稳</span>' : ''}</div>
      <div class="row-sub">
        <small class="freq">${esc(metaLine)}</small>
        <small class="np${opts.hitNp && np ? ' hit' : ''}">${np ? '正在播：' + esc(np) : ''}</small>
      </div>
    </div>
    <button class="fav${fav ? ' on' : ''}" data-fav="${esc(s.id)}" aria-pressed="${fav}" aria-label="${fav ? '取消收藏' : '收藏'}${esc(s.n)}">${ICON.heart}</button>
  </div>`;
}
function bindImgFallbacks(root) {
  root.querySelectorAll('img[data-fb]').forEach(img => {
    img.onerror = () => { img.onerror = null; img.src = img.dataset.fb; };
  });
}

async function allEnabledStations() {
  const provs = provinces();
  await mapPool(provs, 8, p => loadProvince(p.code));
  // Preserve the directory order regardless of which network request finishes first.
  return uniqueStations([...S.national, ...provs.flatMap(p => S.provData[p.code]?.stations || [])]);
}

const NON_PROV = new Set(['北京', '天津', '上海', '重庆', '内蒙古', '广西', '西藏', '宁夏', '新疆', '台湾', '香港', '澳门']);
const TOP_GROUPS = new Set(['省台', '全岛', '香港电台', '澳广视']);
function sortedCityEntries(stations) {
  const cnt = {}; stations.forEach(s => { if (s.c) cnt[s.c] = (cnt[s.c] || 0) + 1; });
  return Object.entries(cnt).sort((a, b) => {
    const ta = TOP_GROUPS.has(a[0]) ? 1 : 0, tb = TOP_GROUPS.has(b[0]) ? 1 : 0;
    if (ta !== tb) return tb - ta;
    return b[1] - a[1];
  });
}

let swProvCode = '';
async function openSwitch(show = true) {
  $('#switchSheet').classList.toggle('hide', !show);
  if (!show) return;
  // Determine which region's list to display: prefer current playing station's province, else S.prov
  let code = S.prov?.code || NAT_CODE;
  let regionName = S.prov?.name || '中央台';
  if (S.current?.p) {
    if (S.current.p === '中央台' || S.current.p === '中央') {
      code = NAT_CODE; regionName = '中央台';
    } else {
      const match = S.index.provinces.find(p => p.name === S.current.p && p.enabled);
      if (match) { code = match.code; regionName = match.name; }
    }
  }
  if (swProvCode !== code) { swProvCode = code; S.swCity = ''; }
  $('#swTitle').textContent = `${regionName} · 切换电台`;
  $('#swList').innerHTML = `<div class="empty">加载中…</div>`;
  try {
    const d = await loadProvince(code);
    renderSwitchBody(regionName, d);
  } catch {
    $('#swList').innerHTML = `<div class="empty">加载电台列表失败</div>`;
  }
}
function renderSwitchBody(regionName, d) {
  $('#swCount').textContent = String(d.stations.length);
  const cBox = $('#swCities');
  if (d.code === NAT_CODE) {
    cBox.innerHTML = '';
  } else {
    const cities = sortedCityEntries(d.stations);
    if (cities.length < 2) cBox.innerHTML = '';
    else {
      const allLabel = NON_PROV.has(regionName) ? '全部' : '全省';
      cBox.innerHTML = `<button data-sc="" class="${S.swCity ? '' : 'on'}">${allLabel}</button>` +
        cities.map(([c]) => `<button data-sc="${esc(c)}" class="${S.swCity === c ? 'on' : ''}">${esc(shortCity(c))}</button>`).join('');
    }
  }
  const list = S.swCity ? d.stations.filter(s => s.c === S.swCity) : d.stations;
  const lBox = $('#swList');
  lBox.innerHTML = list.map(s => {
    const isCur = S.current?.id === s.id;
    const fq = freqLine(s);
    const np = S.nowplaying[s.id] ? '正在播：' + S.nowplaying[s.id] : '';
    const sub = [fq, np].filter(Boolean).join(' · ');
    return `<div class="sw-row${isCur ? ' cur' : ''}" data-swid="${esc(s.id)}">
      <img src="${esc(coverOf(s))}" alt="" loading="lazy" data-fb="${esc(fallbackImg(s))}">
      <div class="sw-meta"><b>${esc(s.n)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>
      ${isCur ? '<span class="sw-live">播放中</span>' : ''}
    </div>`;
  }).join('');
  bindImgFallbacks(lBox);
  const curEl = lBox.querySelector('.sw-row.cur');
  if (curEl) setTimeout(() => curEl.scrollIntoView({ block: 'center' }), 40);
}

/* ---------- player UI ---------- */
function stationById(id) {
  const n = S.national.find(x => x.id === id); if (n) return n;
  for (const d of Object.values(S.provData)) { const s = d.stations.find(x => x.id === id); if (s) return s; }
  return S.visible.find(s => s.id === id) || S.favs.find(s => s.id === id) || S.recent.find(s => s.id === id);
}
const snap = s => ({ id: s.id, n: s.n, u: s.u, fm: s.fm, am: s.am, fl: s.fl, img: s.img, c: s.c, p: s.p, cat: s.cat });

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

function provCodeOf(s) {
  if (s?.p === '中央台') return NAT_CODE;
  const byName = s?.p && S.index?.provinces?.find(p => p.name === s.p)?.code;
  return byName || S.prov?.code || '';
}

function play(s) {
  S.current = s;
  prepareIOSPlayback();
  const pCode = provCodeOf(s);
  const enriched = { ...s, u: enrichStationUrls(s, pCode) };
  player.play(enriched);
  if (pCode && !yuntingUrlsFor(s, pCode).length) {
    prefetchYunting(pCode).then(() => {
      const fresh = yuntingUrlsFor(s, pCode);
      if (fresh.length) player.injectPriorityUrls(s.id, fresh);
    }).catch(() => {});
  }
  S.recent = [snap(s), ...S.recent.filter(r => r.id !== s.id)].slice(0, 30); LS.set('recent', S.recent);
  LS.set('last', snap(s));
  if (page === 'recent' || (page === 'search' && !query)) render(); else syncRowIndicators();
  updateMini(); updateFull(); syncMediaSession();
  if (qtIdOf(s) && !S.nowplaying[s.id]) loadPlaybill(s).catch(() => {});
}
function togglePlayback() {
  if (player.state === 'error' && S.current) return play(stationById(S.current.id) || S.current);
  if (player.station) { player.toggle(); return; }
  if (S.current) play(stationById(S.current.id) || S.current);
}

// The list that initiated playback is independent of subsequent browsing.
let playOrder = [];
function rememberOrder(stations) {
  playOrder = uniqueStations(stations);
  LS.set('queue', playOrder.map(s => s.id));
}
function step(dir) {
  const target = adjacent(playOrder, S.current?.id, dir);
  if (target) play(stationById(target.id) || target);
}
function ppIcon() { return player.state === 'loading' ? ICON.load : player.playing ? ICON.pause : ICON.play; }
function updateMini() {
  const s = S.current; if (!s) return;
  $('#mini').classList.remove('hide'); document.body.classList.add('has-mini');
  setImg($('#miniImg'), s);
  const name = $('#miniName');
  name.textContent = s.n;
  name.classList.toggle('long', s.n.length > 8);
  name.classList.toggle('very-long', s.n.length > 14);
  $('#mini').classList.toggle('playing', player.state === 'playing');
  const st = { loading: '连接中…', error: '连接失败，点右侧重试', paused: '已暂停' }[player.state];
  $('#miniSub').textContent = st || (S.nowplaying[s.id] ? '正在播：' + S.nowplaying[s.id] : '') || freqLine(s) || '直播中';
  $('#miniPP').innerHTML = ppIcon();
  syncMiniExtras();
  syncDockHeight();
}
function updateFull() {
  const s = S.current; if (!s) return;
  setImg($('#fImg'), s);
  setImg($('#fBg'), s);
  $('#fName').textContent = s.n;
  $('#fNow').textContent = S.nowplaying[s.id] ? `正在播：${S.nowplaying[s.id]}` : (freqLine(s) || '');
  $('#fPP').innerHTML = ppIcon();
  const fav = S.favs.some(f => f.id === s.id);
  $('#fFav').innerHTML = (fav ? ICON.heart : ICON.heartLine) + '<span>收藏</span>';
  $('#fFav').classList.toggle('on', fav);
  $('#fFav').setAttribute('aria-label', fav ? '取消收藏' : '收藏');
  const hasProg = !!qtIdOf(s);
  $('#fProg').classList.toggle('hide', !hasProg);
  $('#fProg').innerHTML = ICON.list + '节目单';
  updateTimerBtn();
  syncVolumeUI();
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
let fbSubmitting = false;
async function submitFeedback() {
  const s = S.current; if (!s || fbSubmitting) return;
  const btn = $('#fbSubmit');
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

  fbSubmitting = true;
  if (btn) { btn.disabled = true; btn.textContent = '提交中…'; }
  const isLocal = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const endpoints = isLocal ? ['/api/feedback', FEEDBACK_API] : [FEEDBACK_API];

  try {
    for (const ep of endpoints) {
      try {
        const r = await fetch(ep, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const j = await r.json().catch(() => null);
        if (r.ok && j?.ok) {
          openFeedback(false);
          toast(ep === '/api/feedback' ? '反馈已提交并写入本地仓库档案' : '反馈已提交，已自动同步到电台仓库');
          return;
        }
        if (r.status === 429) {
          toast(j?.error || '提交过于频繁，请稍后再试');
          return;
        }
      } catch {}
    }
    toast('网络异常，反馈已暂存本机，请稍后重试');
  } finally {
    fbSubmitting = false;
    if (btn) { btn.disabled = false; btn.textContent = '提交反馈'; }
  }
}

function prepareIOSPlayback() {
  if (!IS_IOS_WEB) return;
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
}

function bindMediaSession() {
  const session = navigator.mediaSession;
  if (!session) return;
  const actions = {
    play: () => {
      prepareIOSPlayback();
      if (player.station) player.resume();
      else if (S.current) play(stationById(S.current.id) || S.current);
    },
    pause: () => player.pause(),
    stop: () => player.stop(),
    previoustrack: () => step(-1),
    nexttrack: () => step(1),
  };
  for (const [action, handler] of Object.entries(actions)) {
    try { session.setActionHandler(action, handler); } catch {}
  }
}

let mediaStation = null;
function syncMediaSession() {
  const session = navigator.mediaSession;
  if (!session) return;
  const station = player.playing || player.hasPausedMedia ? player.station : null;
  if (station !== mediaStation) {
    mediaStation = station;
    session.metadata = station && typeof MediaMetadata !== 'undefined' ? new MediaMetadata({
      title: station.n,
      artist: [S.nowplaying[station.id] || freqLine(station), '全国电台'].filter(Boolean).join(' · '),
      album: '全国电台',
      artwork: [{ src: new URL('icons/icon-512.png', document.baseURI).href, sizes: '512x512', type: 'image/png' }],
    }) : null;
  }
  session.playbackState = player.state === 'playing' ? 'playing' : player.hasPausedMedia ? 'paused' : 'none';
}
player.addEventListener('state', e => {
  updateMini(); updateFull(); syncRowIndicators();
  syncMediaSession();
  try { window.AndroidHost?.setPlaying(player.playing, S.current?.n || ''); } catch {}
  if (e.detail === 'error' && !$('#full').classList.contains('hide')) toast(`${S.current?.n || ''} 暂时无法播放`);
});

function toggleFav(id) {
  const s = stationById(id); if (!s) return;
  const on = S.favs.some(f => f.id === id);
  S.favs = on ? S.favs.filter(f => f.id !== id) : [...S.favs, snap(s)];
  LS.set('favs', S.favs);
  toast(on ? '已取消收藏' : '已收藏');
  render(); updateFull();
}

function syncMiniExtras() {
  const inactive = !player.playing;
  box.classList.toggle('quiet-row', inactive);
  const time = S.sleepAt ? new Date(S.sleepAt) : null;
  const label = time
    ? '定时关闭，' + (time.toDateString() === new Date().toDateString() ? '今天' : '明天') + S.sleepLabel
    : '';
  const badge = $('#clockBadge');
  badge.hidden = !time;
  badge.title = label;
  $('#miniOpen').setAttribute(
    'aria-label',
    [S.current?.n, $('#miniSub').textContent, label, '打开电台详情'].filter(Boolean).join('，'),
  );
  const failed = player.state === 'error',
    pending = player.state === 'loading';
  const pp = $('#miniPP');
  pp.classList.toggle('retry', failed);
  pp.setAttribute(
    'aria-label',
    failed ? '重试当前电台' : pending ? '连接中，点按停止' : inactive ? '播放' : '暂停',
  );

  if (failed) {
    pp.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 10a8.2 8.2 0 1 1 .7 6.1M4 4v6h6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
}
const box = document.body;
const { hideLetter, jumpTo } = bindIndex(box);
const provinces = () => S.index.provinces.filter((p) => p.enabled);
const regionByCode = (code) => provinces().find((p) => p.code === code);
const byName = (name) => provinces().find((p) => p.name === name);
let page = 'home',
  local = false,
  region,
  city = '',
  query = '',
  menu = false,
  searchSource = null;
let revision = 0,
  typing;
const bookmarks = new Map();
const homeKey = () => (local ? 'local:' + region.code + ':' + city : 'national');
const locationKey = () => (page === 'home' ? homeKey() : page === 'cat' ? 'cat:' + S.quick : page);
const scrollBox = () => $('#list');
const stations = () => S.provData[region?.code]?.stations || [];
const isPicker = () => page === 'regions' || page === 'city';
function rememberPosition() {
  if (!isPicker() && S.visible.length) bookmarks.set(locationKey(), readPosition(scrollBox()));
}
function recentRegions() {
  return S.recentProvs
    .map(regionByCode)
    .filter(Boolean)
    .map((p) => p.name);
}
function setLocal(p) {
  if (!p) return;
  if (region?.code !== p.code) city = '';
  region = p;
  local = true;
  S.recentProvs = [p.code, ...S.recentProvs.filter((c) => c !== p.code)].slice(0, 3);
  LS.set('recentProvs', S.recentProvs);
  LS.set('localProv', p.code);
  LS.set('localCity', city);
}
function drawPicker() {
  $('#picker').innerHTML = picker(page, provinces(), recentRegions(), region?.name, city, stations(), query);
}
function libraryList(items) {
  return items.map((item) => stationById(item.id) || item);
}
let deleted = null,
  undoClock;
function clearRecent() {
  deleted = S.recent.slice();
  S.recent = [];
  LS.set('recent', []);
  render(false);
  clearTimeout(undoClock);
  $('#undo').hidden = false;
  undoClock = setTimeout(discardUndo, 6000);
}
function discardUndo() {
  deleted = null;
  $('#undo').hidden = true;
  clearTimeout(undoClock);
}
function undoRecent() {
  if (!deleted) return;
  S.recent = uniqueStations([...S.recent, ...deleted], 30);
  LS.set('recent', S.recent);
  discardUndo();
  if (page === 'recent' || (page === 'search' && !query)) render(false);
}
function resultHtml(list) {
  const more = $('[data-act="more"]');
  if (more) more.hidden = !list.length;
  let title = '';
  if (page === 'search') title = query ? '搜索“' + esc(query) + '”' : '最近收听';
  if (page === 'cat') title = QUICK[S.quick].label;
  const section = title
    ? '<div class="sec-hd"><h3>' +
      title +
      '<span>' +
      list.length +
      '</span></h3>' +
      (page === 'cat' ? btn('refresh', '刷新节目', 'sec-act') : '') +
      '</div>'
    : '';
  const emptyBlock =
    page === 'recent'
      ? '<div class="empty-state"><div class="empty-ic">' + ICON.clock + '</div><h4>还没有收听记录</h4><p>听过的电台会自动记在这里，方便下次一键续听</p>' + btn('home', '去逛逛电台', 'empty-cta') + '</div>'
      : page === 'favorites'
        ? '<div class="empty-state"><div class="empty-ic">' + ICON.heartLine + '</div><h4>暂无收藏电台</h4><p>轻点任意电台右侧的爱心，即可加入常听清单</p>' + btn('home', '去逛逛电台', 'empty-cta') + '</div>'
        : '<div class="empty">暂无匹配的电台</div>';
  const opts = { showProv: page === 'cat' || (page === 'search' && !!query), hitNp: page === 'cat' };
  return (
    section + (list.length ? list.map((s) => row(s, opts)).join('') : emptyBlock)
  );
}
function updateScope() {
  const scope = $('#scope');
  if (!scope || !region) return;
  const list = stations();
  scope.innerHTML = regionBar(region.name, city, list, list.length ? filterCity(list, city).length : region.count);
}
async function render(keep = true, mark) {
  if (isPicker()) return;
  const token = ++revision;
  const list = scrollBox();
  if (keep) mark = readPosition(list);
  if (!keep) {
    S.visible = [];
    list.innerHTML = '<div class="empty">正在加载电台…</div>';
  }
  let items;
  try {
    if (page === 'search') {
      const q = query.trim();
      items = q ? (await allEnabledStations()).filter((s) => matchQuery(s, q)) : libraryList(S.recent);
    } else if (page === 'cat') {
      const cfg = QUICK[S.quick];
      if (!keep) list.innerHTML = '<div class="empty">正在检索全国此刻在播节目…</div>';
      // Show matching stations before every external schedule has responded.
      refreshAllNowPlaying();
      const all = await allEnabledStations();
      if (token !== revision) return;
      const live = [],
        dedicated = [];
      for (const s of all) {
        const np = S.nowplaying[s.id];
        if (np && cfg.progRe.test(np)) live.push(s);
        else if (!np && cfg.stationRe.test(s.n + ' ' + (s.cat || ''))) dedicated.push(s);
      }
      items = live.concat(dedicated);
    } else if (page === 'recent') items = libraryList(S.recent);
    else if (page === 'favorites') items = libraryList(S.favs);
    else if (local) {
      const d = await loadProvince(region.code);
      if (token !== revision) return;
      items = filterCity(d.stations, city);
      if (city && !items.length) {
        city = '';
        LS.set('localCity', '');
        items = d.stations;
      }
      updateScope();
    } else items = S.national;
  } catch {
    if (token === revision)
      list.innerHTML =
        '<div class="empty">数据加载失败，请检查网络。' + btn('reload', '重新加载', 'sec-act') + '</div>';
    return;
  }
  if (token !== revision) return;
  S.visible = items;
  list.innerHTML = resultHtml(items);
  bindImgFallbacks(list);
  fitRows();
  restorePosition(list, mark);
}
function draw() {
  clearTimeout(typing);
  revision++;
  S.prov = local ? region : { name: '中央台', code: NAT_CODE };
  const title =
    page === 'regions'
      ? '选择地区'
      : page === 'city'
        ? region.name + '电台'
        : page === 'cat'
          ? '全国精选'
          : page === 'recent'
            ? '最近收听'
            : page === 'favorites'
              ? '我的收藏'
              : '搜索电台';
  const other =
    page === 'cat'
      ? icon('search', '搜索电台', 'search', 21, 'other')
      : page === 'recent'
        ? btn('more', '清空', 'clear-pill', '清空最近收听')
        : page === 'regions'
          ? icon('pin', '定位当前地区', 'locate', 20, 'other')
          : '';
  const isTopTab = page === 'recent' || page === 'favorites';
  $('#header').innerHTML =
    page === 'home'
      ? top(local) + (local ? '<div id="scope"></div>' : '')
      : isTopTab
        ? topTitle(title, other)
        : head(title, other) +
          (isPicker() || page === 'search'
            ? field(
                page === 'regions'
                  ? '搜索省份或地区'
                  : page === 'city'
                    ? '搜索城市或分组'
                    : '搜索台名、频率、城市、正在播节目',
                query,
              )
            : '');
  $('#picker').classList.toggle('hide', !isPicker());
  if (isPicker()) drawPicker();
  else $('#picker').replaceChildren();
  $('#foot').innerHTML = ['home', 'recent', 'favorites'].includes(page) ? nav(page) : '';
  syncDockHeight();
  scrollBox().className = isPicker()
    ? 'hide'
    : 'content ' + (page === 'home' ? (local ? 'localRows' : 'national') : '');
  updateScope();
  render(false, bookmarks.get(locationKey()));
  if (page === 'home') {
    prefetchYunting(S.prov.code);
    if (local) refreshNowPlaying();
  }
  const input = $('#header input');
  if (input)
    input.oninput = () => {
      query = input.value;
      if (isPicker()) {
        hideLetter();
        drawPicker();
      } else {
        clearTimeout(typing);
        revision++;
        typing = setTimeout(() => render(false), 150);
      }
    };
}
function openPickMenu(show, more = false) {
  menu = show;
  box.classList.toggle('open', show);
  $('#fly').innerHTML = show
    ? more
      ? '<div class="screen"><div class="recent-menu">' + btn('clear', '清空最近收听') + '</div></div>'
      : pop()
    : '';
}
function backPage() {
  if (menu) {
    openPickMenu(false);
    return;
  }
  if (page === 'home') return;
  rememberPosition();
  const origin = page === 'search' && searchSource;
  page = origin?.page || 'home';
  query = '';
  S.quick = origin?.quick || '';
  searchSource = null;
  hideLetter();
  draw();
}
function navigate(a, k) {
  if (a === 'home' && page === 'home') {
    scrollBox().scrollTop = 0;
    return;
  }
  rememberPosition();
  searchSource = a === 'search' ? { page, quick: S.quick } : null;
  query = '';
  S.quick = '';
  if (a === 'nat' || a === 'local') {
    if (a === 'local' && !region) {
      page = 'regions';
    } else {
      if (a === 'local') setLocal(region);
      else local = false;
      page = 'home';
    }
  } else if (a === 'choose') {
    setLocal(byName(k));
    page = 'home';
  } else if (a === 'area') {
    city = k;
    LS.set('localCity', city);
    page = 'home';
  } else if (a === 'cat') {
    page = 'cat';
    S.quick = ['music', 'news', 'pingshu'][+k];
  } else page = a;
  if (page === 'home') LS.set('prov', local ? region.code : NAT_CODE);
  if (a === 'search') bookmarks.delete('search');
  hideLetter();
  draw();
  if (page === 'search') $('#header input').focus();
}
function bindNavigation() {
  box.addEventListener('click', (e) => {
    if (e.target.classList.contains('screen')) return openPickMenu(false);
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const [action, ...args] = b.dataset.act.split(':');
    if (action === 'feature' || action === 'more') {
      openPickMenu(!menu, action === 'more');
      return;
    }
    openPickMenu(false);
    switch (action) {
      case 'jump':
        return jumpTo(b);
      case 'clear':
        return clearRecent();
      case 'undo':
        return undoRecent();
      case 'back':
        return backPage();
      case 'locate':
        return locate();
      case 'reload':
        return draw();
      case 'refresh':
        b.disabled = true;
        b.textContent = '刷新中…';
        refreshAllNowPlaying(true);
        return;
      default:
        navigate(action, args.join(':'));
    }
  });
}
function handleBack() {
  const close = $('.sheet:not(.hide) .x');
  if (close) close.click();
  else if (!$('#full').classList.contains('hide')) openFull(false);
  else if (menu || page !== 'home') backPage();
  else return false;
  return true;
}

function locate() {
  if (!navigator.geolocation) return toast('此设备不支持定位');
  toast('正在定位…');
  navigator.geolocation.getCurrentPosition(pos => {
    const { latitude: la, longitude: lo } = pos.coords;
    const near = [...S.index.provinces].sort((a, b) => ((a.lat - la) ** 2 + (a.lng - lo) ** 2) - ((b.lat - la) ** 2 + (b.lng - lo) ** 2))[0];
    if (near.enabled) { if (page !== 'regions') return; navigate('choose', near.name); toast(`定位到 ${near.name}`); }
    else toast(`定位到 ${near.name}`);
  }, () => toast('定位失败，请手动选择'), { timeout: 10000, maximumAge: 3600e3 });
}

function syncDockHeight() {
  const dock = $('#bottomDock');
  if (!dock) return;
  const h = Math.round(dock.getBoundingClientRect().height);
  box.style.setProperty('--dock-h', h + 'px');
}

// Fit whole rows in the actual list area after the player and safe insets take their space.
function fitRows() {
  syncDockHeight();
  const list = scrollBox();
  const { width, height } = list.getBoundingClientRect();
  if (!height) return;
  const dockH = parseFloat(box.style.getPropertyValue('--dock-h')) || 0;
  const usable = Math.max(180, height - dockH);
  const size = stationRowHeight(usable, width, list.classList.contains('national'));
  list.style.setProperty('--row-height', size + 'px');
}

function bindViewport() {
  const viewport = window.visualViewport;
  const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
  const sync = () => {
    // In iOS standalone PWA (e.g. iPhone 17), let 100dvh + env(safe-area-inset-*) govern full height
    // unless a text input is focused (software keyboard open), avoiding bottom safe-area gaps.
    const typingInput = document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
    if (viewport && viewport.scale === 1 && viewport.height > 0 && (!isStandalone || typingInput)) {
      box.style.setProperty('--visible-height', viewport.height + 'px');
    } else if (isStandalone && !typingInput) {
      box.style.removeProperty('--visible-height');
    }
    fitRows();
  };
  viewport?.addEventListener('resize', sync);
  window.addEventListener('resize', sync);
  window.addEventListener('pageshow', sync);
  if (window.ResizeObserver) {
    new ResizeObserver(fitRows).observe(scrollBox());
    const dock = $('#bottomDock');
    if (dock) new ResizeObserver(syncDockHeight).observe(dock);
  }
  sync();
}

function bindMiniSwipe(button) {
  let start;
  button.addEventListener('touchstart', e => {
    start = e.touches.length === 1 ? e.touches[0] : null;
  }, { passive: true });
  button.addEventListener('touchcancel', () => { start = null; });
  button.addEventListener('touchend', e => {
    if (!start) return;
    const end = e.changedTouches[0];
    const direction = swipeDirection(end.clientX - start.clientX, end.clientY - start.clientY);
    start = null;
    if (!direction) return;
    // Suppress the synthetic tap that would also open the detail page.
    if (e.cancelable) e.preventDefault();
    step(direction);
  }, { passive: false });
}

/* ---------- events ---------- */
function bind() {
  bindNavigation();
  bindViewport();
  window.cnradioBack = handleBack;
  $('#clockBadge').innerHTML = ICON.clock;
  $('#list').onclick = e => {
    const f = e.target.closest('[data-fav]'); if (f) { e.stopPropagation(); toggleFav(f.dataset.fav); return; }
    const r = e.target.closest('.row'); if (!r) return;
    const s = S.visible.find(x => x.id === r.dataset.id) || stationById(r.dataset.id);
    if (!s) return;
    if (S.current?.id === s.id && player.playing) { openFull(true); return; }
    rememberOrder(S.visible);
    play(s);
  };
  $('#list').onkeydown = e => { if (e.key === 'Enter' && e.target.classList.contains('row')) e.target.click(); };

  // Symmetric mini player controls
  $('#miniPrev').onclick = () => step(-1);
  $('#miniPP').onclick = togglePlayback;
  $('#miniNext').onclick = () => step(1);
  bindMiniSwipe($('#miniOpen'));
  $('#miniOpen').onclick = () => openFull(true);

  // Full detail player controls
  $('#fullClose').onclick = () => openFull(false);
  $('#fFav').onclick = () => S.current && toggleFav(S.current.id);
  $('#fPrev').onclick = () => step(-1);
  $('#fPP').onclick = togglePlayback;
  $('#fNext').onclick = () => step(1);
  $('#fSwitch').onclick = () => openSwitch(true);

  // Volume controls: present on Web & Android APK, removed on iOS Web
  if (IS_IOS_WEB) {
    document.body.classList.add('ios-web');
    $('#volRow')?.remove();
  } else {
    $('#volMute').onclick = () => player.toggleMute();
    $('#volRange').oninput = e => player.setVolume(Number(e.target.value) / 100);
  }

  // Horizontal swipe on cover to switch station
  let sx = 0, sy = 0;
  const cov = $('#fImg');
  cov.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
  cov.addEventListener('touchend', e => {
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  }, { passive: true });

  // Bottom 3 pills: 节目单 | 定时关闭 | 反馈
  $('#fProg').onclick = () => openProg(true);
  $('#fTimer').onclick = () => openTimer(true);
  $('#fReport').onclick = () => openFeedback(true);
  $('#fState').onclick = () => { if (player.state === 'error') openFeedback(true); };

  // "换台" drawer events
  $('#swClose').onclick = () => openSwitch(false);
  $('#switchSheet').onclick = e => { if (e.target.id === 'switchSheet') openSwitch(false); };
  $('#swCities').onclick = e => {
    const b = e.target.closest('button[data-sc]'); if (!b) return;
    S.swCity = b.dataset.sc;
    const d = swProvCode === NAT_CODE ? { code: NAT_CODE, stations: S.national } : S.provData[swProvCode];
    const rn = swProvCode === NAT_CODE ? '中央台' : (S.index.provinces.find(p => p.code === swProvCode)?.name || '');
    if (d) renderSwitchBody(rn, d);
  };
  $('#swList').onclick = e => {
    const r = e.target.closest('.sw-row[data-swid]'); if (!r) return;
    const d = swProvCode === NAT_CODE ? { stations: S.national } : S.provData[swProvCode];
    const s = d?.stations.find(x => x.id === r.dataset.swid) || stationById(r.dataset.swid);
    if (!s) return;
    rememberOrder(filterCity(d?.stations || [s], S.swCity));
    play(s);
    openSwitch(false);
  };

  // Schedule drawer
  $('#progClose').onclick = () => openProg(false);
  $('#progSheet').onclick = e => { if (e.target.id === 'progSheet') openProg(false); };
  $('#progDays').onclick = e => {
    const b = e.target.closest('button[data-d]'); if (!b || !S.current) return;
    S.progDay = Number(b.dataset.d);
    $('#progDays').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
    const qid = qtIdOf(S.current);
    if (qid && S.playbills[qid]) renderProgList(S.playbills[qid]);
  };

  // Sleep timer sheet
  $('#timerClose').onclick = () => openTimer(false);
  $('#timerSheet').onclick = e => { if (e.target.id === 'timerSheet') openTimer(false); };
  $('#timerSave').onclick = saveTimer;
  $('#timerClear').onclick = clearTimer;

  // Feedback sheet
  $('#fbClose').onclick = () => openFeedback(false);
  $('#fbSheet').onclick = e => { if (e.target.id === 'fbSheet') openFeedback(false); };
  $('#fbReasons').onclick = e => {
    const b = e.target.closest('button[data-r]'); if (!b) return;
    fbReason = b.dataset.r;
    $('#fbReasons').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  };
  $('#fbSubmit').onclick = submitFeedback;

  window.addEventListener('popstate', () => { if (!$('#full').classList.contains('hide')) openFull(false, true); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { handleBack(); return; }
    if (e.target.closest('input,button')) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlayback(); }
    if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1);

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

async function restoreQueue(last) {
  if (!last) return;
  const code = provCodeOf(last);
  const ids = LS.get('queue', []);
  const order = Array.isArray(ids) ? ids : [];
  try {
    const { stations } = await loadProvince(code);
    if (playOrder.length) return;
    // Keep favorites, history and same-province queues without loading all provinces at startup.
    const known = new Map([...S.recent, ...S.favs, ...S.national, ...stations].map(s => [s.id, s]));
    const restored = order.map(id => known.get(id)).filter(Boolean);
    playOrder = restored.length === order.length && restored.some(s => s.id === last.id) ? restored : stations;
  } catch {
    if (!playOrder.length) playOrder = [last];
  }
}
/* ---------- boot ---------- */
(async function boot() {
  bind();
  bindMediaSession();
  syncVolumeUI();
  try { S.index = await getDataJSON('data/index.json'); }
  catch { $('#list').innerHTML = `<div class="empty">数据加载失败，请检查网络后刷新</div>`; return; }
  S.national = S.index.national.map(n => ({ ...n, p: '中央台', c: '' }));
  const last = LS.get('last'); if (last) { S.current = last; updateMini(); }
  const saved = LS.get('prov');

  S.recentProvs = S.recentProvs.filter(code => regionByCode(code));
  region = regionByCode(saved) || regionByCode(LS.get('localProv')) || regionByCode(S.recentProvs[0]) || regionByCode('440000') || provinces()[0];
  local = !!regionByCode(saved);
  if (region?.code === LS.get('localProv')) city = LS.get('localCity', '');
  draw();
  restoreQueue(last);
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !IS_APK) {
    navigator.serviceWorker.register('sw.js', { scope: './' }).then(r => r.update()).catch(() => {});
  }
})();
