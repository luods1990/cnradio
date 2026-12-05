// Step 1: crawl live-radio directories into data/raw/
//   - data/raw/qtfm.json : Qingting FM (蜻蜓FM) mainland provinces
//   - data/raw/rb.json   : radio-browser.info (CN backup streams + TW stations)
// Usage: node tools/collect.mjs
import { getJSON, writeJSON, p, https } from './lib.mjs';

const QT_API = 'https://rapi.qingting.fm';
const RB_HOSTS = ['de1.api.radio-browser.info', 'de2.api.radio-browser.info', 'fi1.api.radio-browser.info', 'nl1.api.radio-browser.info'];

async function crawlQingting() {
  const cats = (await getJSON(`${QT_API}/categories?type=channel`)).Data;
  const all = new Map();
  for (const c of cats) {
    for (let page = 1; ; page++) {
      const d = (await getJSON(`${QT_API}/categories/${c.id}/channels?with_total=true&page=${page}&pagesize=100`)).Data;
      for (const it of d.items) {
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
      if (d.items.length < 100) break;
    }
    process.stdout.write(`${c.title} `);
  }
  const list = [...all.values()].sort((a, b) => a.id - b.id);
  writeJSON(p('data/raw/qtfm.json'), { source: 'rapi.qingting.fm', fetchedAt: new Date().toISOString(), count: list.length, channels: list });
  console.log(`\n蜻蜓FM：共 ${list.length} 个直播电台`);
}

async function rbGet(path) {
  let err;
  for (const h of RB_HOSTS) {
    try { return await getJSON(`https://${h}${path}`, { tries: 1, timeout: 12000 }); }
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
    const [cnRaw, twRaw] = await Promise.all([
      rbGet('/json/stations/bycountrycodeexact/CN?hidebroken=true&order=votes&reverse=true&limit=500'),
      rbGet('/json/stations/bycountrycodeexact/TW?hidebroken=true&order=votes&reverse=true&limit=200'),
    ]);
    const cn = clean(cnRaw), tw = clean(twRaw);
    writeJSON(p('data/raw/rb.json'), { source: 'radio-browser.info', fetchedAt: new Date().toISOString(), cnCount: cn.length, twCount: tw.length, cn, tw });
    console.log(`radio-browser.info：大陆 HTTPS ${cn.length} 条，台湾 HTTPS ${tw.length} 条`);
  } catch (e) {
    console.warn('radio-browser.info 采集失败（保留旧数据）：', e.message);
  }
}

async function main() {
  await crawlQingting();
  await crawlRadioBrowser();
}
main().catch(e => { console.error(e); process.exit(1); });
