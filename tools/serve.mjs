// Local preview server with direct feedback write to data/feedback.json.
// Usage: node tools/serve.mjs [port=8080]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { p, readJSON, writeJSON } from './lib.mjs';

const PORT = Number(process.argv[2]) || 8080;
const PUB = p('public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function appendFeedback(item) {
  const f = p('data/feedback.json');
  const db = readJSON(f, { _说明: '电台失效与问题反馈档案。', hiddenIds: [], reports: [] });
  if (!Array.isArray(db.reports)) db.reports = [];
  const entry = {
    id: String(item.id || '').slice(0, 40),
    name: String(item.name || '').slice(0, 80),
    province: String(item.province || '').slice(0, 30),
    reason: String(item.reason || '无法播放').slice(0, 40),
    note: String(item.note || '').slice(0, 300),
    url: String(item.url || '').slice(0, 300),
    error: String(item.error || '').slice(0, 200),
    status: 'open',
    source: 'local-app',
    reportedAt: new Date().toISOString(),
  };
  db.reports.unshift(entry);
  writeJSON(f, db, true);
  return entry;
}

const srv = http.createServer((req, res) => {
  const u = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'POST' && u.pathname === '/api/feedback') {
    let body = '';
    req.on('data', c => { if (body.length < 16384) body += c; });
    req.on('end', () => {
      try {
        const data = JSON.parse(body || '{}');
        if (!data.id || !data.name) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ ok: false, error: 'missing station id/name' }));
        }
        const saved = appendFeedback(data);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, mode: 'local-repo', saved }));
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: e.message }));
      }
    });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405); return res.end();
  }

  let rel = decodeURIComponent(u.pathname);
  if (rel.endsWith('/')) rel += 'index.html';
  const filePath = path.resolve(PUB, '.' + rel);
  if (!filePath.startsWith(PUB + path.sep) && filePath !== path.join(PUB, 'index.html')) {
    res.writeHead(403); return res.end();
  }
  fs.stat(filePath, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('Not Found'); }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(filePath).pipe(res);
  });
});

srv.listen(PORT, () => {
  console.log(`CNRadio 本地服务已启动: http://localhost:${PORT} （支持反馈直写 data/feedback.json）`);
});
