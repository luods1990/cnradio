// Step 1: crawl the Qingting FM (蜻蜓FM) live-radio directory into data/raw/qtfm.json.
// Usage: node tools/collect.mjs
import { getJSON, writeJSON, p, https } from './lib.mjs';

const API = 'https://rapi.qingting.fm';

async function main() {
  const cats = (await getJSON(`${API}/categories?type=channel`)).Data;   // 资讯台 / 音乐台 / 交通台 …
  const all = new Map();
  for (const c of cats) {
    for (let page = 1; ; page++) {
      const d = (await getJSON(`${API}/categories/${c.id}/channels?with_total=true&page=${page}&pagesize=100`)).Data;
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
  const byProv = {};
  for (const s of list) byProv[s.province || '(无地区)'] = (byProv[s.province || '(无地区)'] || 0) + 1;
  console.log(`\n共 ${list.length} 个直播电台`, byProv);
}
main().catch(e => { console.error(e); process.exit(1); });
