// Step 3: publish app data into public/data/.
//   - Drops any HLS (.m3u8) URL lacking CORS (would fail in Chrome hls.js)
//   - Drops any URL whose latest check failed on fresh strict builds (--strict) or exceeded MAX_FAILS
// Usage: node tools/build.mjs [--strict]
import fs from 'node:fs';
import { p, readJSON, writeJSON } from './lib.mjs';
import { assemble, loadOverrides } from './stations.mjs';

const MAX_FAILS = 3;

function main() {
  const strict = process.argv.includes('--strict');
  const { cfg, stations, national } = assemble();
  const health = readJSON(p('data/health.json'), {});
  const stat = { kept: 0, dropped: [] };

  const usable = s => {
    const urls = s.urls.filter(u => {
      const h = health[u];
      if (!h) return false;
      if (/\.m3u8(\?|$)/i.test(u) && !h.cors) return false; // desktop Chrome hls.js requires CORS
      return strict ? !!h.ok : !!(h.lastOk && h.fails < MAX_FAILS);
    });
    urls.sort((a, b) => (health[b]?.ok ? 1 : 0) - (health[a]?.ok ? 1 : 0) || (health[a]?.ms ?? 9e9) - (health[b]?.ms ?? 9e9));
    return urls;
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
    if (s.fsrc) o.fs = s.fsrc;
    if (s.note) o.note = s.note;
    if (s.audience) o.hot = s.audience;
    if (u.some(x => health[x] && !health[x].ok)) o.warn = 1;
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
