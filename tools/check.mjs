// Step 2: test every stream URL and record the result in data/health.json.
//   ok    : audio data actually arrived within the timeout
//   cors  : the browser may read it (Access-Control-Allow-Origin present) — needed for volume / visualiser on iPhone
// Usage: node tools/check.mjs [--only qt1303,cnr-zgzs]
import { p, readJSON, writeJSON, pool } from './lib.mjs';
import { assemble } from './stations.mjs';

const TIMEOUT = 12000, NEED = 8 * 1024;
const UA = { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1', Origin: 'https://example.github.io' };

async function readSome(url, need, signal) {
  const r = await fetch(url, { headers: UA, signal, redirect: 'follow' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const reader = r.body.getReader(); let got = 0; const chunks = [];
  while (got < need) { const { done, value } = await reader.read(); if (done) break; got += value.length; chunks.push(value); }
  reader.cancel().catch(() => {});
  return { r, buf: Buffer.concat(chunks), cors: r.headers.get('access-control-allow-origin') };
}

async function checkUrl(url) {
  const signal = AbortSignal.timeout(TIMEOUT); const t0 = Date.now();
  try {
    if (/\.m3u8(\?|$)/.test(url)) {
      // master → (variant) → media playlist → first segment
      let cur = url, cors = true, text;
      for (let hop = 0; hop < 3; hop++) {
        const { r, buf, cors: c } = await readSome(cur, 1 << 20, signal);
        cors = cors && !!c; text = buf.toString('utf8'); cur = r.url;
        const lines = text.split(/\r?\n/).filter(l => l && !l.startsWith('#'));
        if (!lines.length) throw new Error('empty playlist');
        const next = new URL(lines[lines.length - 1], cur).href;
        if (/#EXT-X-STREAM-INF/.test(text)) { cur = new URL(lines[0], cur).href; continue; }
        const seg = await readSome(next, 2048, signal);
        cors = cors && !!seg.cors;
        return { ok: seg.buf.length >= 1024, cors, type: 'hls', ms: Date.now() - t0 };
      }
      throw new Error('too many playlist hops');
    }
    const { r, buf, cors } = await readSome(url, NEED, signal);
    const ct = r.headers.get('content-type') || '';
    const looksAudio = /audio|mpeg|aac|octet/.test(ct) || buf[0] === 0x49 /* ID3 */ || buf[0] === 0xff;
    return { ok: buf.length >= NEED && looksAudio, cors: !!cors, type: /aac/.test(ct) ? 'aac' : 'mp3', ms: Date.now() - t0 };
  } catch (e) {
    return { ok: false, err: String(e.message || e).slice(0, 80), ms: Date.now() - t0 };
  }
}

async function main() {
  const only = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
  const { stations, national } = assemble();
  let list = [...national, ...stations];
  if (only.length) list = list.filter(s => only.includes(s.id));
  const urls = [...new Set(list.flatMap(s => s.urls))];
  const health = readJSON(p('data/health.json'), {});
  const now = new Date().toISOString();
  let done = 0, ok = 0;
  await pool(urls, 12, async url => {
    const res = await checkUrl(url);
    const prev = health[url] || {};
    health[url] = {
      ok: res.ok, cors: res.cors ?? prev.cors ?? false, type: res.type || prev.type, ms: res.ms,
      checkedAt: now, lastOk: res.ok ? now : prev.lastOk || null,
      fails: res.ok ? 0 : (prev.fails || 0) + 1, ...(res.err ? { err: res.err } : {}),
    };
    done++; if (res.ok) ok++;
    if (done % 20 === 0 || done === urls.length) process.stdout.write(`\r检测 ${done}/${urls.length}，可用 ${ok}`);
  });
  writeJSON(p('data/health.json'), Object.fromEntries(Object.entries(health).sort()));
  console.log(`\n完成：${ok}/${urls.length} 个地址可用`);
}
main().catch(e => { console.error(e); process.exit(1); });
