// Assemble the full station list from Qingting FM + radio-browser.info + national list + per-province overrides.
// Shared by check.mjs (which streams to test) and build.mjs (what to publish).
import { p, readJSON, parseFreqs } from './lib.mjs';

// Three Qingting CDN endpoints for failover redundancy
export const qtUrls = id => [
  `https://lhttp.qtfm.cn/live/${id}/64k.mp3`,
  `https://lhttp-hw.qtfm.cn/live/${id}/64k.mp3`,
  `https://lhttp.qingting.fm/live/${id}/64k.mp3`,
];

const uniq = a => [...new Set(a)].sort((x, y) => x - y);
const uniqStr = a => [...new Set(a.filter(Boolean))];
const CITY_FIX = { '襄樊市': '襄阳市' };
const fixCity = c => CITY_FIX[c] || c || '';

// Normalize station name for matching backup streams from radio-browser.info
const normName = s => (s || '').replace(/[\s\-·（）()【】\[\]FMAM\d.]+/gi, '').replace(/广播电视台|人民广播电台|广播电台|电台|广播/g, '');

// Map Taiwan station names/states into clean city labels
function twCity(s) {
  const t = `${s.state || ''} ${s.name || ''}`;
  if (/臺北|台北|Taipei|世新|民本|正聲|正声|佳音|飛碟|飞碟|九八|中廣|中广|RTI|臺灣之音|台湾之音|ICRT/i.test(t)) return '台北';
  if (/桃園|桃园|Taoyuan|環宇|环宇|亞太|亚太|亞洲|亚洲/i.test(t)) return '桃园';
  if (/臺中|台中|Taichung|全國廣播|全国广播/i.test(t)) return '台中';
  if (/高雄|Kaohsiung|漁業|渔业/i.test(t)) return '高雄';
  if (/臺南|台南|Tainan/i.test(t)) return '台南';
  if (/新竹|Hsinchu|飛揚|飞扬/i.test(t)) return '新竹';
  if (/花蓮|花莲|Hualien/i.test(t)) return '花莲';
  if (/宜蘭|宜兰|Yilan/i.test(t)) return '宜兰';
  if (/臺東|台东|Taitung/i.test(t)) return '台东';
  return '全岛';
}

function twCat(s) {
  const t = `${s.name || ''} ${s.tags || ''}`;
  if (/新聞|新闻|news/i.test(t)) return ['资讯台'];
  if (/音樂|音乐|古典|流行|music|classic|jazz|hit|rock/i.test(t)) return ['音乐台'];
  if (/交通|警廣|警察|traffic/i.test(t)) return ['交通台'];
  return ['综合台'];
}

export function loadConfig() {
  const cfg = readJSON(p('data/config.json'));
  const all = cfg.provinces.map(x => x.name);
  cfg.enabledList = cfg.enabled === 'all' ? all : cfg.enabled;
  return cfg;
}

export function loadOverrides(province) {
  return readJSON(p(`data/overrides/${province}.json`), { stations: {}, relays: [], hide: [], extraStations: [] });
}

/** Returns { cfg, stations: Station[], national: Station[] } for enabled provinces. */
export function assemble() {
  const cfg = loadConfig();
  const raw = readJSON(p('data/raw/qtfm.json'), { channels: [] }).channels;
  const rb = readJSON(p('data/raw/rb.json'), { cn: [], tw: [] });

  // Index non-Qingting HTTPS CN streams from radio-browser.info as extra backup URLs
  const rbBackups = new Map();
  for (const r of (rb.cn || [])) {
    if (/qtfm\.cn|qingting\.fm/.test(r.url)) continue;
    const key = normName(r.name);
    if (key.length < 3) continue;
    if (!rbBackups.has(key)) rbBackups.set(key, []);
    rbBackups.get(key).push(r.url);
  }

  const national = readJSON(p('data/national.json'), { stations: [] }).stations.map(s => ({
    id: s.id, name: s.name, province: '中央', city: '', cat: s.cat || [], desc: s.desc || '',
    cover: s.cover || '', urls: uniqStr(s.urls), fm: s.fm || [], am: s.am || [], fsrc: s.fm || s.am ? 'manual' : '',
  }));

  const stations = [];
  for (const prov of cfg.enabledList) {
    const ov = loadOverrides(prov);
    const hide = new Set((ov.hide || []).map(String));
    const pvCfg = cfg.provinces.find(x => x.name === prov);

    if (pvCfg?.src === 'rb' && prov === '台湾') {
      // Build Taiwan stations from radio-browser.info TW HTTPS entries + curated extraStations
      const seenUrl = new Set();
      const seenName = new Set();
      const pushTw = item => {
        const cleanUrls = uniqStr(item.urls).filter(u => !seenUrl.has(u));
        if (!cleanUrls.length) return;
        cleanUrls.forEach(u => seenUrl.add(u));
        stations.push(item);
      };

      for (const ex of (ov.extraStations || [])) {
        seenName.add(ex.name);
        pushTw({
          id: ex.id, name: ex.name, province: prov, city: ex.city || '全岛', cat: ex.cat || ['综合台'],
          desc: ex.desc || '', cover: ex.cover || '', urls: ex.urls, fm: ex.fm || [], am: ex.am || [],
          audience: ex.audience || 5000, fsrc: 'manual', note: ex.note || '',
        });
      }

      for (const r of (rb.tw || [])) {
        if (!r.name || hide.has(r.uuid) || hide.has(r.name)) continue;
        // Skip CNR mainland streams already listed in 中央台
        if (/satellitepull\.cnr\.cn|台海之聲|台海之声|神州之聲|神州之声|中國華藝|中国华艺/.test(r.name + ' ' + r.url)) continue;
        // Skip duplicates by normalized name
        const nk = r.name.replace(/\s+/g, '').toLowerCase();
        if (seenName.has(nk)) continue;
        seenName.add(nk);
        const auto = parseFreqs(r.name, r.tags);
        // Strip dynamic expired query tokens if any on akamai/ginnet? No, keep exact working URL from RB
        pushTw({
          id: 'rb' + r.uuid.slice(0, 8), name: r.name, province: prov, city: twCity(r), cat: twCat(r),
          desc: '', cover: r.cover || '', urls: [r.url], fm: auto.fm, am: auto.am,
          audience: (r.votes || 0) * 100, fsrc: auto.fm.length || auto.am.length ? 'auto' : '', note: '',
        });
      }
      continue;
    }

    for (const c of raw.filter(c => c.province === prov && !hide.has(String(c.id)))) {
      const auto = parseFreqs(c.name, c.desc);
      const o = ov.stations?.[c.id] || {};
      const fm = o.replace ? (o.fm || []) : uniq([...auto.fm, ...(o.fm || [])]);
      const am = o.replace ? (o.am || []) : uniq([...auto.am, ...(o.am || [])]);
      const rbUrls = rbBackups.get(normName(o.name || c.name)) || [];
      const urls = uniqStr([...qtUrls(c.id), ...(o.extraUrls || []), ...rbUrls]);
      stations.push({
        id: 'qt' + c.id, name: o.name || c.name, province: prov, city: o.city ?? fixCity(c.city), cat: c.cat, desc: c.desc,
        cover: c.cover, urls, fm, am, audience: c.audience,
        fsrc: o.fm || o.am ? 'manual' : (auto.fm.length || auto.am.length ? 'auto' : ''),
        note: o.note || '',
      });
    }
  }
  return { cfg, stations, national };
}
