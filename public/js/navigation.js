import { collator, initial } from './library.js';
export const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const PINYIN_GROUP = {
  安徽: ['A', 'anhui'],
  澳门: ['A', 'aomen'],
  北京: ['B', 'beijing'],
  重庆: ['C', 'chongqing'],
  福建: ['F', 'fujian'],
  甘肃: ['G', 'gansu'],
  广东: ['G', 'guangdong'],
  广西: ['G', 'guangxi'],
  贵州: ['G', 'guizhou'],
  海南: ['H', 'hainan'],
  河北: ['H', 'hebei'],
  河南: ['H', 'henan'],
  黑龙江: ['H', 'heilongjiang'],
  湖北: ['H', 'hubei'],
  湖南: ['H', 'hunan'],
  吉林: ['J', 'jilin'],
  江苏: ['J', 'jiangsu'],
  江西: ['J', 'jiangxi'],
  辽宁: ['L', 'liaoning'],
  内蒙古: ['N', 'neimenggu'],
  宁夏: ['N', 'ningxia'],
  青海: ['Q', 'qinghai'],
  山东: ['S', 'shandong'],
  山西: ['S', 'shanxi1'],
  陕西: ['S', 'shaanxi'],
  上海: ['S', 'shanghai'],
  四川: ['S', 'sichuan'],
  台湾: ['T', 'taiwan'],
  天津: ['T', 'tianjin'],
  西藏: ['X', 'xizang'],
  香港: ['X', 'xianggang'],
  新疆: ['X', 'xinjiang'],
  云南: ['Y', 'yunnan'],
  浙江: ['Z', 'zhejiang'],
};

const SHORT_CITY_RE =
  /(土家族苗族自治州|朝鲜族自治州|藏族羌族自治州|藏族自治州|彝族自治州|白族自治州|傣族景颇族自治州|傣族自治州|哈尼族彝族自治州|壮族苗族自治州|傈僳族自治州|回族自治州|蒙古族藏族自治州|蒙古自治州|哈萨克自治州|柯尔克孜自治州|苗族侗族自治州|布依族苗族自治州|自治州|地区|盟|市)$/;
export const shortCity = (c) => (c || '').replace(SHORT_CITY_RE, '');

const icons = {
  search: '<circle cx="10.5" cy="10.5" r="7.4"/><path d="m16 16 5.2 5.2"/>',
  heart: '<path d="M12 20.5 4.2 13C-2.2 6.3 6.8.1 12 6.2 17.2.1 26.2 6.3 19.8 13Z"/>',
  radio:
    '<circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M7.8 7.7a6 6 0 0 0 0 8.6M16.2 7.7a6 6 0 0 1 0 8.6M5 4.8a10 10 0 0 0 0 14.4M19 4.8a10 10 0 0 1 0 14.4"/>',
  clock: '<path d="M3 5v5h5M3.5 9a9 9 0 1 1 .2 6M12 7.5v5l3.4 2"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  down: '<path d="m5 9 7 7 7-7"/>',
  pin: '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.6"/>',
  sparkle:
    '<path fill="currentColor" stroke="none" d="M9 2Q10 11 18 12Q10 13 9 22Q8 13 0 12Q8 11 9 2M19 0Q19 5 24 5Q19 6 19 11Q18 6 14 5Q18 5 19 0"/>',
  music:
    '<path d="M9 18V6l12-3v13M9 10l12-3"/><ellipse cx="6" cy="18" rx="3" ry="2.6"/><ellipse cx="18" cy="16" rx="3" ry="2.6"/>',
  news: '<path d="M3 4h15v14a2 2 0 0 0 4 0V8h-4M3 4v14q0 2 2 2h15M7 8h7m-7 4h7m-7 4h4"/>',
  mic: '<rect x="8" y="2" width="8" height="13" rx="4"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v4m-4 0h8"/>',
  more: '<circle cx="5" cy="12" r="1.7" stroke="none" fill="currentColor"/><circle cx="12" cy="12" r="1.7" stroke="none" fill="currentColor"/><circle cx="19" cy="12" r="1.7" stroke="none" fill="currentColor"/>',
};

export function ic(k, z = 22) {
  return (
    '<svg width="' +
    z +
    '" height="' +
    z +
    '" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    icons[k] +
    '</svg>'
  );
}
export const btn = (a, t, c = '', title = '') =>
  '<button class="' +
  c +
  '" data-act="' +
  esc(a) +
  '" ' +
  (title ? 'aria-label="' + esc(title) + '"' : '') +
  '>' +
  t +
  '</button>';
export const icon = (k, title, a = k, z = 22, c = '') => btn(a, ic(k, z), 'ico ' + c, title);
const categories = ['音乐节目', '新闻资讯', '评书曲艺'];
const cityName = (c) => (c === '省台' ? '仅省级台' : c === '_' ? '未标注城市' : shortCity(c) || '全部电台');
export function top(local) {
  return (
    '<div class="top"><div class="tabs">' +
    btn('nat', '中央台', local ? '' : 'selected') +
    btn('local', '地方台', local ? 'selected' : '') +
    '</div><div class="tools">' +
    icon('search', '搜索电台') +
    btn('feature', ic('sparkle', 16) + '精选' + ic('down', 13), 'feature') +
    '</div></div>'
  );
}
export function regionBar(region, city, stations, count) {
  const many = new Set(stations.map((s) => s.c)).size > 1;
  return (
    '<div class="scope flex">' +
    btn('regions', ic('pin', 17) + '<span class="ell">' + esc(region) + '</span>' + ic('down', 14)) +
    (many
      ? btn('city', '<span class="ell">' + esc(cityName(city)) + '</span>' + ic('down', 14), city ? 'chosen' : '')
      : '') +
    '<small>共 ' +
    count +
    ' 个电台</small></div>'
  );
}
export function pop() {
  return (
    '<div class="screen"><div class="popup"><h3>全国精选</h3>' +
    categories
      .map((n, i) =>
        btn(
          'cat:' + i,
          '<span class="sym c' + i + '">' + ic(['music', 'news', 'mic'][i], 20) + '</span>' + n + ic('right', 16),
        ),
      )
      .join('') +
    '</div></div>'
  );
}
export const head = (title, other = '') =>
  '<div class="head">' +
  icon('right', '返回', 'back', 22, 'back') +
  '<h2>' +
  esc(title) +
  '</h2>' +
  other +
  '</div>';
export const topTitle = (title, other = '') =>
  '<div class="top top-unified"><h2>' +
  esc(title) +
  '</h2><div class="tools">' +
  other +
  '</div></div>';
export function field(ph, query) {
  return (
    '<div class="sbox flex">' +
    ic('search', 19) +
    '<input type="search" placeholder="' +
    ph +
    '" value="' +
    esc(query) +
    '" aria-label="' +
    ph +
    '"></div>'
  );
}
export function picker(page, provinces, recent, region, city, stations, query) {
  const regNames = provinces
    .map((p) => p.name)
    .sort((a, b) => (PINYIN_GROUP[a]?.[1] || a).localeCompare(PINYIN_GROUP[b]?.[1] || b));
  const totals = Object.fromEntries(provinces.map((p) => [p.name, p.count]));
  const isR = page === 'regions';
  const count = {},
    key = (s) => s.c || '_';
  stations.forEach((s) => (count[key(s)] = (count[key(s)] || 0) + 1));
  const list = isR
    ? regNames
    : Object.keys(count)
        .filter((c) => c !== '省台' && c !== '_')
        .sort(collator.compare);
  const filtered = list.filter((n) => n.includes(query.trim()));
  const cell = (n) =>
    btn(
      (isR ? 'choose:' : 'area:') + n,
      '<span class="ell">' +
        esc(isR ? n : shortCity(n)) +
        '</span><small>' +
        (isR ? totals[n] : count[n]) +
        '</small>',
      (isR ? region : city) === n ? 'sel' : '',
      n,
    );
  let intro = '';
  if (!query) {
    if (isR && recent.length)
      intro =
        '<h3>最近选择</h3><div class="pills">' +
        recent.map((n) => btn('choose:' + n, esc(n), region === n ? 'sel' : '')).join('') +
        '</div>';
    else if (!isR)
      intro =
        '<div class="range">' +
        btn('area:', '全部电台 <small>' + stations.length + '</small>', !city ? 'sel' : '') +
        (count['省台']
          ? btn('area:省台', '仅省级台 <small>' + count['省台'] + '</small>', city === '省台' ? 'sel' : '')
          : '') +
        '</div><h3>' +
        (region === '香港' || region === '台湾' ? '按分组查找' : '按城市查找') +
        '</h3>';
  }
  const map = {};
  filtered.forEach((n) => {
    const l = (isR && PINYIN_GROUP[n]?.[0]) || initial(n);
    (map[l] ??= []).push(n);
  });
  const letters = Object.keys(map).sort();
  return (
    '<div class="pickbody"><div class="content picker">' +
    intro +
    '<div class="citygroup">' +
    letters
      .map(
        (l) =>
          '<div class="area-row" data-key="' +
          l +
          '"><b>' +
          l +
          '</b><div class="listgrid">' +
          map[l].map(cell).join('') +
          '</div></div>',
      )
      .join('') +
    '</div>' +
    (!letters.length ? '<div class="empty">没有匹配的地区</div>' : '') +
    (!isR && count._ && !query
      ? '<div class="range">' +
        btn('area:_', '未标注城市 <small>' + count._ + '</small>', city === '_' ? 'sel' : '') +
        '</div>'
      : '') +
    '</div><div class="jump">' +
    letters.map((l) => btn('jump:' + l, l)).join('') +
    '</div></div>'
  );
}

export const nav = (page) =>
  '<div class="nav">' +
  [
    ['home', 'radio', '电台'],
    ['recent', 'clock', '最近收听'],
    ['favorites', 'heart', '我的收藏'],
  ]
    .map(([a, k, t]) => btn(a, ic(k, 22) + t, page === a ? 'active' : ''))
    .join('') +
  '</div>';

export function bindIndex(box) {
  const $ = (selector) => box.querySelector(selector);
  let drag = null,
    bubbleClock = 0;
  function hideLetter() {
    clearTimeout(bubbleClock);
    $('#alphaBubble').hidden = true;
    document.querySelectorAll('.jump .picked').forEach((b) => b.classList.remove('picked'));
  }
  function jumpTo(b) {
    const p = $('.picker'),
      l = b.dataset.act.slice(5),
      dest = p?.querySelector('[data-key="' + l + '"]');
    if (!dest) return;
    p.scrollTop += dest.getBoundingClientRect().top - p.getBoundingClientRect().top - 8;
    const bubble = $('#alphaBubble');
    bubble.textContent = l;
    bubble.hidden = false;
    const rect = b.getBoundingClientRect();
    bubble.style.top = rect.top + rect.height / 2 - box.getBoundingClientRect().top + 'px';
    for (const item of document.querySelectorAll('.jump button')) item.classList.toggle('picked', item === b);
    clearTimeout(bubbleClock);
    if (!drag) bubbleClock = setTimeout(hideLetter, 430);
  }
  function followFinger(e) {
    if (!drag || drag.pointer !== e.pointerId) return;
    const hit = drag.items.reduce((best, i) =>
      Math.abs(i.y - e.clientY) < Math.abs(best.y - e.clientY) ? i : best,
    );
    if (hit !== drag.hit) {
      drag.hit = hit;
      jumpTo(hit.b);
    }
  }
  $('#picker').addEventListener('pointerdown', (e) => {
    const rail = e.target.closest('.jump');
    if (!rail || !e.isPrimary || e.button !== 0) return;
    const items = Array.from(rail.querySelectorAll('button'), (b) => {
      const r = b.getBoundingClientRect();
      return { b, y: r.top + r.height / 2 };
    });
    if (!items.length) return;
    e.preventDefault();
    drag = { pointer: e.pointerId, items };
    rail.setPointerCapture(e.pointerId);
    followFinger(e);
  });
  $('#picker').addEventListener('pointermove', followFinger);
  function finishJump(e) {
    if (drag?.pointer !== e.pointerId) return;
    drag = null;
    clearTimeout(bubbleClock);
    bubbleClock = setTimeout(hideLetter, 330);
  }
  for (const event of ['pointercancel', 'pointerup', 'lostpointercapture'])
    $('#picker').addEventListener(event, finishJump);
  return { hideLetter, jumpTo };
}
