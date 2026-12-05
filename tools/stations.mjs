// Assemble the full station list from raw crawl + national list + per-province overrides.
// Shared by check.mjs (which streams to test) and build.mjs (what to publish).
import fs from 'node:fs';
import { p, readJSON, parseFreqs } from './lib.mjs';

export const qtUrls = id => [`https://lhttp.qtfm.cn/live/${id}/64k.mp3`, `https://lhttp-hw.qtfm.cn/live/${id}/64k.mp3`];

const uniq = a => [...new Set(a)].sort((x, y) => x - y);
const CITY_FIX = { '襄樊市': '襄阳市' };
const fixCity = c => CITY_FIX[c] || c || '';

export function loadConfig() {
  const cfg = readJSON(p('data/config.json'));
  const all = cfg.provinces.map(x => x.name);
  cfg.enabledList = cfg.enabled === 'all' ? all : cfg.enabled;
  return cfg;
}

export function loadOverrides(province) {
  return readJSON(p(`data/overrides/${province}.json`), { stations: {}, relays: [], hide: [] });
}

/** Returns { stations: Station[], national: Station[] } for enabled provinces. */
export function assemble() {
  const cfg = loadConfig();
  const raw = readJSON(p('data/raw/qtfm.json'), { channels: [] }).channels;
  const national = readJSON(p('data/national.json'), { stations: [] }).stations.map(s => ({
    id: s.id, name: s.name, province: '中央', city: '', cat: s.cat || [], desc: s.desc || '',
    cover: s.cover || '', urls: s.urls, fm: s.fm || [], am: s.am || [], fsrc: s.fm || s.am ? 'manual' : '',
  }));

  const stations = [];
  for (const prov of cfg.enabledList) {
    const ov = loadOverrides(prov);
    const hide = new Set((ov.hide || []).map(String));
    for (const c of raw.filter(c => c.province === prov && !hide.has(String(c.id)))) {
      const auto = parseFreqs(c.name, c.desc);
      const o = ov.stations?.[c.id] || {};
      const fm = o.replace ? (o.fm || []) : uniq([...auto.fm, ...(o.fm || [])]);
      const am = o.replace ? (o.am || []) : uniq([...auto.am, ...(o.am || [])]);
      stations.push({
        id: 'qt' + c.id, name: o.name || c.name, province: prov, city: o.city ?? fixCity(c.city), cat: c.cat, desc: c.desc,
        cover: c.cover, urls: qtUrls(c.id), fm, am, audience: c.audience,
        fsrc: o.fm || o.am ? 'manual' : (auto.fm.length || auto.am.length ? 'auto' : ''),
        note: o.note || '',
      });
    }
  }
  return { cfg, stations, national };
}
