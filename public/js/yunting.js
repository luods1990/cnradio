// Dynamic Yunting (radio.cn) live HTTPS stream resolver.
// Fetches fresh signed HLS (.m3u8) / MP3 URLs per province in the background when a region is opened,
// giving sub-1.5s native AVPlayer & hls.js startup with zero token staleness.

const YT_API = 'https://ytmsout.radio.cn/web/appBroadcast/list';
const YT_KEY = 'f0fc4c668392f9f9a447e48584c214ee';
const CACHE_TTL_MS = 15 * 60 * 1000;
const SKIP_CODES = new Set(['710000', '810000', '820000']);
// Confirmed broken Yunting channels (0-byte .m3u8 or 404 .ts segments) so they never block live backups.
const BROKEN_YT_IDS = new Set(['532', '534', '1029', '1039', '1645', '1948', '1949', '3467']);
const STATION_ALIASES = {
  '襄阳之声': '襄阳综合广播',
  '深圳先锋898': '深圳新闻频率-先锋898',
  '投资传媒（股市广播）': '广东股市广播',
  '江门旅游之声': '江门旅游音乐广播',
};

const cache = new Map();     // ytCode -> { at, list }
const inflight = new Map();  // ytCode -> Promise<Array>

// Compact RFC 1321 MD5 (UTF-8 -> uppercase hex) for ytmsout.radio.cn request signing.
export function md5Hex(input) {
  const bytes = new TextEncoder().encode(String(input));
  const len = bytes.length;
  const words = new Int32Array((((len + 8) >> 6) + 1) << 4);
  for (let i = 0; i < len; i++) words[i >> 2] |= bytes[i] << ((i & 3) << 3);
  words[len >> 2] |= 0x80 << ((len & 3) << 3);
  words[words.length - 2] = len << 3;
  words[words.length - 1] = len >>> 29;

  let a = 0x67452301, b = 0xefcdab89, c = 0x98badcfe, d = 0x10325476;
  const s = [
    7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21,
  ];
  const k = new Int32Array(64);
  for (let i = 0; i < 64; i++) k[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) | 0;

  for (let i = 0; i < words.length; i += 16) {
    let A = a, B = b, C = c, D = d;
    for (let j = 0; j < 64; j++) {
      let f, g;
      if (j < 16) { f = (B & C) | (~B & D); g = j; }
      else if (j < 32) { f = (D & B) | (~D & C); g = (5 * j + 1) & 15; }
      else if (j < 48) { f = B ^ C ^ D; g = (3 * j + 5) & 15; }
      else { f = C ^ (B | ~D); g = (7 * j) & 15; }
      const shift = s[((j >> 4) << 2) + (j & 3)];
      const sum = (A + f + k[j] + words[i + g]) | 0;
      A = D; D = C; C = B;
      B = (B + ((sum << shift) | (sum >>> (32 - shift)))) | 0;
    }
    a = (a + A) | 0; b = (b + B) | 0; c = (c + C) | 0; d = (d + D) | 0;
  }

  let hex = '';
  for (const v of [a, b, c, d]) {
    for (let j = 0; j < 4; j++) hex += ((v >>> (j * 8)) & 0xff).toString(16).padStart(2, '0');
  }
  return hex.toUpperCase();
}

function toYtCode(provCode) {
  if (!provCode) return '';
  if (provCode === 'national') return '0';
  const code = String(provCode);
  if (SKIP_CODES.has(code) || !/^\d{6}$/.test(code)) return '';
  return code;
}

export function normStationName(s) {
  return String(s || '')
    .replace(/FM\s*\d+(?:\.\d+)?/gi, '')
    .replace(/AM\s*\d+/gi, '')
    .replace(/[（）()·\-\s._]/g, '')
    .replace(/广播电视台|人民广播电台|融媒体中心|广播电台|电台|广播|频率|频道/g, '')
    .replace(/经典音乐/g, '音乐')
    .replace(/新闻综合/g, '综合')
    .replace(/交通音乐/g, '交通')
    .replace(/汽车/g, '交通')
    .replace(/90\.?1/g, '901')
    .replace(/106\.?4/g, '1064')
    .replace(/96\.?4/g, '964')
    .toLowerCase();
}

function extractUrls(entry) {
  if (!entry || BROKEN_YT_IDS.has(String(entry.contentId || ''))) return [];
  const raw = [entry.playUrlLow, entry.playUrlHigh, entry.mp3PlayUrlLow]
    .filter(u => typeof u === 'string' && /^https?:\/\//i.test(u))
    .map(u => u.replace(/^http:\/\//i, 'https://'));
  const hls = raw.filter(u => /\.m3u8(?:[?#]|$)/i.test(u));
  const mp3 = raw.filter(u => !/\.m3u8(?:[?#]|$)/i.test(u));
  return [...new Set([...hls, ...mp3])];
}

export function prefetchYunting(provCode) {
  const ytCode = toYtCode(provCode);
  if (!ytCode || typeof fetch !== 'function') return Promise.resolve([]);
  const hit = cache.get(ytCode);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return Promise.resolve(hit.list);
  if (inflight.has(ytCode)) return inflight.get(ytCode);

  const ts = String(Date.now());
  const q = `categoryId=0&provinceCode=${ytCode}`;
  const sign = md5Hex(`${q}&timestamp=${ts}&key=${YT_KEY}`);
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 4500) : 0;

  const req = fetch(`${YT_API}?${q}`, {
    signal: ctrl?.signal,
    headers: {
      'Content-Type': 'application/json',
      platformCode: 'WEB',
      equipmentId: '0000',
      timestamp: ts,
      sign,
    },
  })
    .then(r => (r.ok ? r.json() : null))
    .then(j => {
      const list = Array.isArray(j?.data) ? j.data : [];
      if (list.length) cache.set(ytCode, { at: Date.now(), list });
      return list;
    })
    .catch(() => [])
    .finally(() => {
      clearTimeout(timer);
      inflight.delete(ytCode);
    });

  inflight.set(ytCode, req);
  return req;
}

export function matchYuntingStation(stationName, ytList) {
  if (!stationName || !Array.isArray(ytList) || !ytList.length) return null;
  const alias = STATION_ALIASES[stationName];
  if (alias) {
    const byAlias = ytList.find(y => y.title === alias);
    if (byAlias) return byAlias;
  }
  const exact = ytList.find(y => y.title === stationName);
  if (exact) return exact;
  const n1 = normStationName(stationName);
  if (!n1) return null;
  const byNorm = ytList.find(y => normStationName(y.title) === n1);
  if (byNorm) return byNorm;
  // Handle common city-voice aliases like "襄阳之声" <-> "襄阳综合广播" and "孝昌964电台" <-> "孝昌综合广播 FM96.4"
  const num = stationName.match(/(\d{3,4}(?:\.\d)?)/)?.[1];
  if (num) {
    const prefix = n1.replace(/\d+/g, '').slice(0, 2);
    const byNum = ytList.find(y => {
      const t = String(y.title || '').replace(/\./g, '');
      return prefix.length >= 2 && t.includes(prefix) && t.includes(num.replace(/\./g, ''));
    });
    if (byNum) return byNum;
  }
  return ytList.find(y => {
    const n2 = normStationName(y.title);
    return n1.length >= 3 && n2.length >= 3 && (n1.includes(n2) || n2.includes(n1));
  }) || null;
}

export function yuntingUrlsFor(station, provCode) {
  const ytCode = toYtCode(provCode);
  if (!ytCode) return [];
  const hit = cache.get(ytCode);
  if (!hit || Date.now() - hit.at >= CACHE_TTL_MS) return [];
  const match = matchYuntingStation(station?.n, hit.list);
  return extractUrls(match);
}

export function enrichStationUrls(station, provCode) {
  const yt = yuntingUrlsFor(station, provCode);
  const base = Array.isArray(station?.u) ? station.u : [];
  if (!yt.length) return base;
  return [...new Set([...yt, ...base])];
}
