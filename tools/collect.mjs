// Step 1: crawl live-radio directories into data/raw/
//   - data/raw/qtfm.json : Qingting FM (all 13 categories + all 31 province regions)
//   - data/raw/rb.json   : radio-browser.info (CN, TW, HK, MO HTTPS stations)
// Usage: node tools/collect.mjs
import { getJSON, writeJSON, readJSON, p, https } from './lib.mjs';

const QT_API = 'https://rapi.qingting.fm';
const RB_HOSTS = ['de1.api.radio-browser.info', 'de2.api.radio-browser.info', 'fi1.api.radio-browser.info', 'nl1.api.radio-browser.info'];

async function crawlQingting() {
  const cfg = readJSON(p('data/config.json'));
  const cats = (await getJSON(`${QT_API}/categories?type=channel`)).Data;
  const all = new Map();
  const ingest = async (catId, label) => {
    for (let page = 1; ; page++) {
      const d = (await getJSON(`${QT_API}/categories/${catId}/channels?with_total=true&page=${page}&pagesize=100`)).Data;
      const items = d?.items || [];
      for (const it of items) {
        if (it.content_type !== 'channel') continue;
        const prev = all.get(it.content_id);
        const cat = (it.categories || []).map(x => x.title);
        if (prev) { prev.cat = [...new Set([...prev.cat, ...cat])]; continue; }
        all.set(it.content_id, {
          id: it.content_id,
          name: (it.title || '').trim(),
          desc: (it.description || '').trim(),
          province: it.region?.title || '',
          city: it.city?.title || '',
          cat,
          cover: https(it.cover),
          audience: it.audience_count || 0,
        });
      }
      if (items.length < 100) break;
    }
    if (label) process.stdout.write(`${label} `);
  };

  for (const c of cats) await ingest(c.id, c.title);
  for (const pv of cfg.provinces) if (pv.qt) await ingest(pv.qt, '');

  const list = [...all.values()].sort((a, b) => a.id - b.id);
  writeJSON(p('data/raw/qtfm.json'), { source: 'rapi.qingting.fm', fetchedAt: new Date().toISOString(), count: list.length, channels: list });
  console.log(`\n蜻蜓FM：共 ${list.length} 个直播电台`);
}

async function rbGet(path) {
  let err;
  for (const h of RB_HOSTS) {
    try { return await getJSON(`https://${h}${path}`, { tries: 2, timeout: 15000 }); }
    catch (e) { err = e; }
  }
  throw err || new Error('all radio-browser hosts failed');
}

async function crawlRadioBrowser() {
  const clean = list => list
    .filter(s => s.lastcheckok && /^https:\/\//.test(s.url_resolved || s.url || ''))
    .map(s => ({
      uuid: s.stationuuid,
      name: (s.name || '').trim(),
      url: (s.url_resolved || s.url || '').trim(),
      cover: /^https:\/\//.test(s.favicon || '') ? s.favicon : '',
      state: (s.state || '').trim(),
      tags: (s.tags || '').trim(),
      codec: s.codec || '',
      bitrate: s.bitrate || 0,
      votes: s.votes || 0,
    }));
  try {
    const [cnRaw, twRaw, hkRaw, moRaw] = await Promise.all([
      rbGet('/json/stations/bycountrycodeexact/CN?hidebroken=true&order=votes&reverse=true&limit=2000'),
      rbGet('/json/stations/bycountrycodeexact/TW?hidebroken=true&order=votes&reverse=true&limit=500'),
      rbGet('/json/stations/bycountrycodeexact/HK?hidebroken=true&order=votes&reverse=true&limit=200'),
      rbGet('/json/stations/bycountrycodeexact/MO?hidebroken=true&order=votes&reverse=true&limit=100'),
    ]);
    const cn = clean(cnRaw), tw = clean(twRaw), hk = clean(hkRaw), mo = clean(moRaw);
    writeJSON(p('data/raw/rb.json'), {
      source: 'radio-browser.info', fetchedAt: new Date().toISOString(),
      cnCount: cn.length, twCount: tw.length, hkCount: hk.length, moCount: mo.length,
      cn, tw, hk, mo,
    });
    console.log(`radio-browser.info：大陆 ${cn.length} / 台湾 ${tw.length} / 香港 ${hk.length} / 澳门 ${mo.length}`);
  } catch (e) {
    console.warn('radio-browser.info 采集失败（保留旧数据）：', e.message);
  }
}

async function main() {
  await crawlQingting();
  await crawlRadioBrowser();
}
main().catch(e => { console.error(e); process.exit(1); });
