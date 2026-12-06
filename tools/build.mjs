// Step 3: publish app data into public/data/.
//   public/data/index.json        provinces list + national (中央) stations
//   public/data/p/<adcode>.json   stations of one province (+ national relays with local frequencies)
// Usage: node tools/build.mjs
import fs from 'node:fs';
import { p, readJSON, writeJSON } from './lib.mjs';
import { assemble, loadOverrides } from './stations.mjs';

const MAX_FAILS = 3;   // a URL failing this many daily checks in a row is dropped

function main() {
  const { cfg, stations, national } = assemble();
  const health = readJSON(p('data/health.json'), {});
  const stat = { kept: 0, dropped: [] };

  const usable = s => {
    const urls = s.urls.filter(u => { const h = health[u]; return !!(h && h.lastOk && h.fails < MAX_FAILS); });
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
    if (u.some(x => health[x] && !health[x].ok)) o.warn = 1;   // failed the latest check, but not yet dropped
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
  console.log(`发布 ${stat.kept} 个电台（${cfg.enabledList.join('、')} + 中央台）`);
  if (stat.dropped.length) console.log(`因直播流不可用未发布 ${stat.dropped.length} 个：`, stat.dropped.join('，'));
}
main();
