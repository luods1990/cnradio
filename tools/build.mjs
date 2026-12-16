// Step 3: publish app data into public/data/.
//   - Drops any HLS (.m3u8) URL lacking CORS (would fail in Chrome hls.js)
//   - Drops any URL whose latest check failed on fresh strict builds (--strict) or exceeded MAX_FAILS
// Usage: node tools/build.mjs [--strict]
import fs from 'node:fs';
import { p, readJSON, writeJSON } from './lib.mjs';
import { assemble, loadOverrides } from './stations.mjs';

const MAX_FAILS = 3;
const ROUTE_MAX_AGE = 14 * 24 * 60 * 60 * 1000;

function sourceFamily(url) {
  const host = new URL(url).hostname;
  return /^(lhttp(?:-hw)?\.)?(?:qingting\.fm|qtfm\.cn)$/.test(host) ? 'qingting' : host;
}

function main() {
  const strict = process.argv.includes('--strict');
  const { cfg, stations, national } = assemble();
  const health = readJSON(p('data/health.json'), {});
  const routeHealth = readJSON(p('data/route-health.json'), {});
  const routeAge = Date.now() - Date.parse(routeHealth.checkedAt);
  const route = routeAge >= 0 && routeAge < ROUTE_MAX_AGE ? (routeHealth.streams || {}) : {};
  const stat = { kept: 0, dropped: [] };

  const routeRank = url => {
    const verified = route[url] || {};
    if (verified.directMs != null && verified.proxyMs != null) return 0;
    if (verified.directMs != null) return 1;
    if (verified.proxyMs != null) return 2;
    return health[url]?.ok ? 3 : 4;
  };

  const latency = url => route[url]?.directMs ?? route[url]?.proxyMs ?? health[url]?.ms ?? Infinity;

  const usable = station => {
    const urls = station.urls.filter(url => {
      const checked = health[url];
      const verified = route[url];
      if (verified?.rejected) return false;
      if (verified?.directMs != null || verified?.proxyMs != null) return true;
      if (!checked || (/\.m3u8(?:[?#]|$)/i.test(url) && !checked.cors)) return false;
      return strict ? !!checked.ok : !!(checked.lastOk && checked.fails < MAX_FAILS);
    });
    urls.sort((a, b) => routeRank(a) - routeRank(b) || latency(a) - latency(b));
    if (!station.urls.some(url => route[url])) return urls;

    // Try a currently verified independent source before repeating the same CDN.
    const families = new Set(), preferred = [], later = [];
    for (const url of urls) {
      const family = sourceFamily(url);
      if (families.has(family) || routeRank(url) === 4) later.push(url);
      else { families.add(family); preferred.push(url); }
    }
    return [...preferred, ...later];
  };
  const pub = s => {
    const u = usable(s);
    if (!u.length) { stat.dropped.push(`${s.province} ${s.name}`); return null; }
    stat.kept++;
    const o = { id: s.id, n: s.name, cat: s.cat[0] || '', u };
    if (s.city) o.c = s.city;
    if (s.desc) o.d = s.desc.length > 140 ? s.desc.slice(0, 138) + '…' : s.desc;
    if (s.cover) o.img = s.cover;
    if (s.fm.length) o.fm = s.fm;
    if (s.am.length) o.am = s.am;
    if (s.fl) o.fl = s.fl;
    if (s.fsrc) o.fs = s.fsrc;
    if (s.note) o.note = s.note;
    if (s.audience) o.hot = s.audience;
    if (u.some(x => health[x] && !health[x].ok && routeRank(x) === 4)) o.warn = 1;
    return o;
  };

  const nat = national.map(pub).filter(Boolean);
  const natIds = new Set(nat.map(s => s.id));
  fs.rmSync(p('public/data/p'), { recursive: true, force: true });

  const provinces = cfg.provinces.map(pv => {
    const enabled = cfg.enabledList.includes(pv.name);
    if (!enabled) return { ...pv, enabled: false, count: 0 };
    const list = stations.filter(s => s.province === pv.name).map(pub).filter(Boolean)
      .sort((a, b) => (b.hot || 0) - (a.hot || 0));
    const relays = (loadOverrides(pv.name).relays || []).filter(r => natIds.has(r.id))
      .map(r => ({ id: r.id, ...(r.fm ? { fm: r.fm } : {}), ...(r.am ? { am: r.am } : {}), ...(r.note ? { note: r.note } : {}) }));
    writeJSON(p(`public/data/p/${pv.code}.json`), { province: pv.name, code: pv.code, stations: list, relays }, false);
    return { ...pv, enabled: true, count: list.length };
  });

  writeJSON(p('public/data/index.json'), { generatedAt: new Date().toISOString(), provinces, national: nat }, false);
  console.log(`发布 ${stat.kept} 个电台（${cfg.enabledList.length} 个地区 + 中央台）`);
  if (stat.dropped.length) console.log(`因直播流未通过校验剔除 ${stat.dropped.length} 个：`, stat.dropped.slice(0, 30).join('，') + (stat.dropped.length > 30 ? '…' : ''));
}
main();
