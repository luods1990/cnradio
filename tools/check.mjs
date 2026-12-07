// Step 2: strict stream verification -> data/health.json
//   - Standard TLS verification (expired / untrusted certificates are rejected)
//   - Real audio decoding check via FFmpeg (empty containers or non-audio responses are rejected)
//   - Full-chain CORS verification for HLS (.m3u8), required by desktop Chrome hls.js
// Usage: node tools/check.mjs [--only=qt1303,cnr-zgzs] [--recheck-nonqt]
import { spawn } from 'node:child_process';
import { p, readJSON, writeJSON, pool } from './lib.mjs';
import { assemble } from './stations.mjs';

const TIMEOUT = 14000, NEED = 12 * 1024, CONCURRENCY = 20;
const ORIGIN = 'https://luods1990.github.io';
const UA = { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1', Origin: ORIGIN };

function probeAudioBytes(buf) {
  return new Promise(resolve => {
    const proc = spawn('ffmpeg', [
      '-nostdin', '-v', 'error', '-probesize', '131072', '-analyzeduration', '1500000',
      '-i', 'pipe:0', '-map', '0:a:0', '-t', '0.25', '-ac', '1', '-ar', '8000',
      '-f', 's16le', 'pipe:1',
    ], { stdio: ['pipe', 'pipe', 'ignore'] });
    let pcm = 0;
    const timer = setTimeout(() => { proc.kill('SIGKILL'); resolve(false); }, 5000);
    proc.stdout.on('data', chunk => { pcm += chunk.length; });
    proc.on('error', () => { clearTimeout(timer); resolve(false); });
    proc.on('close', () => { clearTimeout(timer); resolve(pcm >= 1600); });
    proc.stdin.on('error', () => {});
    proc.stdin.end(buf);
  });
}

async function readSome(url, need, signal) {
  let current = new URL(url), cors = true;
  for (let hop = 0; hop < 7; hop++) {
    if (current.protocol !== 'https:') throw new Error('insecure stream redirect');
    const r = await fetch(current, { headers: UA, signal, redirect: 'manual' });
    const allowed = r.headers.get('access-control-allow-origin');
    cors = cors && (allowed === '*' || allowed === ORIGIN);
    const location = r.headers.get('location');
    if ([301, 302, 303, 307, 308].includes(r.status) && location) {
      r.body?.cancel().catch(() => {});
      current = new URL(location, current);
      continue;
    }
    if (!r.ok) { r.body?.cancel().catch(() => {}); throw new Error('HTTP ' + r.status); }
    const reader = r.body.getReader();
    let got = 0;
    const chunks = [];
    while (got < need) {
      const { done, value } = await reader.read();
      if (done) break;
      got += value.length;
      chunks.push(value);
    }
    reader.cancel().catch(() => {});
    return { r, buf: Buffer.concat(chunks), cors };
  }
  throw new Error('too many HTTP redirects');
}

async function checkOnce(url) {
  const signal = AbortSignal.timeout(TIMEOUT); const t0 = Date.now();
  try {
    if (/\.m3u8(?:[?#]|$)/i.test(url)) {
      let cur = url, cors = true, text;
      for (let hop = 0; hop < 3; hop++) {
        const { r, buf, cors: c } = await readSome(cur, 1 << 20, signal);
        cors = cors && !!c; text = buf.toString('utf8'); cur = r.url;
        if (!text.trimStart().startsWith('#EXTM3U')) throw new Error('invalid HLS playlist');
        const lines = text.split(/\r?\n/).map(line => line.trim()).filter(l => l && !l.startsWith('#'));
        if (!lines.length) throw new Error('empty playlist');
        if (/#EXT-X-STREAM-INF/.test(text)) { cur = new URL(lines[0], cur).href; continue; }
        if (/#EXT-X-KEY:.*METHOD=(?!NONE)/.test(text)) throw new Error('encrypted HLS not verified');
        const mapUri = text.match(/#EXT-X-MAP:[^\r\n]*?URI="([^"]+)"/)?.[1];
        const init = mapUri ? await readSome(new URL(mapUri, cur).href, 64 * 1024, signal) : null;
        const segUrl = new URL(lines.at(lines.length > 1 ? -2 : -1), cur).href;
        const seg = await readSome(segUrl, 96 * 1024, signal);
        cors = cors && seg.cors && (init?.cors ?? true);
        if (!cors) return { ok: false, cors: false, type: 'hls', err: 'hls missing CORS', ms: Date.now() - t0 };
        const ms = Date.now() - t0;
        const decodable = await probeAudioBytes(init ? Buffer.concat([init.buf, seg.buf]) : seg.buf);
        return { ok: decodable, cors, type: 'hls', ...(decodable ? {} : { err: 'no decoded audio' }), ms };
      }
      throw new Error('too many playlist hops');
    }
    const { r, buf, cors } = await readSome(url, NEED, signal);
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    const head = buf.slice(0, 64).toString('utf8').trim().toLowerCase();
    if (ct.includes('text/html') || head.startsWith('<!doctype') || head.startsWith('<html')) {
      return { ok: false, err: 'html response', ms: Date.now() - t0 };
    }
    const ms = Date.now() - t0;
    const decodable = await probeAudioBytes(buf);
    return { ok: decodable, cors, type: /aac/.test(ct) ? 'aac' : 'mp3', ...(decodable ? {} : { err: 'no decoded audio' }), ms };
  } catch (e) {
    const cause = e?.cause?.code || e?.cause?.message || '';
    const msg = cause ? `${e.message} (${cause})` : String(e.message || e);
    return { ok: false, err: msg.slice(0, 80), ms: Date.now() - t0 };
  }
}

async function checkUrl(url) {
  const res = await checkOnce(url);
  if (res.ok) return res;
  if (/timeout|aborted|fetch failed/i.test(res.err || '') && !/CERT|TLS|SSL/i.test(res.err || '')) return checkOnce(url);
  return res;
}

async function main() {
  const only = (process.argv.find(a => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
  const nonQtOnly = process.argv.includes('--recheck-nonqt');
  const { stations, national } = assemble();
  let list = [...national, ...stations];
  if (only.length) list = list.filter(s => only.includes(s.id));
  const health = readJSON(p('data/health.json'), {});
  let urls = [...new Set(list.flatMap(s => s.urls))];
  if (nonQtOnly) {
    // Recheck all non-Qingting URLs + any Qingting URL that previously failed or wasn't checked
    urls = urls.filter(u => !/qtfm\.cn|qingting\.fm/.test(u) || !health[u]?.ok);
  }
  const now = new Date().toISOString();
  let done = 0, ok = 0;
  console.log(`准备严格测活 ${urls.length} 条直播流地址（标准 TLS + HLS CORS + FFmpeg 解码）…`);
  await pool(urls, CONCURRENCY, async url => {
    const res = await checkUrl(url);
    const prev = health[url] || {};
    health[url] = {
      ok: res.ok, cors: res.cors ?? false, type: res.type || prev.type, ms: res.ms,
      checkedAt: now, lastOk: res.ok ? now : prev.lastOk || null,
      fails: res.ok ? 0 : (prev.fails || 0) + 1, ...(res.err ? { err: res.err } : {}),
    };
    done++; if (res.ok) ok++;
    if (done % 40 === 0 || done === urls.length) process.stdout.write(`\r检测 ${done}/${urls.length}，可用 ${ok}`);
  });
  writeJSON(p('data/health.json'), Object.fromEntries(Object.entries(health).sort()));
  console.log(`\n完成：${ok}/${urls.length} 个地址通过严格解码校验`);
}
main().catch(e => { console.error(e); process.exit(1); });
