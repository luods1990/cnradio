// Cloudflare Worker: anonymous station-feedback relay -> GitHub Issues (triggers feedback-sync.yml -> data/feedback.json).
// Never exposes GitHub credentials to client browsers.

const ALLOWED_ORIGINS = new Set([
  'https://luods1990.github.io',
  'https://appassets.androidplatform.net',
  'http://localhost:8080',
  'http://127.0.0.1:8080',
]);
const ALLOWED_SUFFIXES = ['.workers.dev', '.pages.dev'];
const MAX_BODY_BYTES = 4096;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 8;

const ipBuckets = new Map();

function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  try {
    const u = new URL(origin);
    return u.protocol === 'https:' && ALLOWED_SUFFIXES.some(s => u.hostname.endsWith(s));
  } catch {
    return false;
  }
}

function corsHeaders(origin) {
  const h = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (isAllowedOrigin(origin)) h['Access-Control-Allow-Origin'] = origin;
  return h;
}

function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(origin) },
  });
}

function cleanStr(val, maxLen) {
  return String(val ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, maxLen);
}

function checkRateLimit(ip, now = Date.now()) {
  if (!ip) return true;
  const list = (ipBuckets.get(ip) || []).filter(t => now - t < RATE_WINDOW_MS);
  if (list.length >= RATE_MAX) {
    ipBuckets.set(ip, list);
    return false;
  }
  list.push(now);
  ipBuckets.set(ip, list);
  if (ipBuckets.size > 500) {
    for (const [k, v] of ipBuckets) if (!v.length || now - v[v.length - 1] > RATE_WINDOW_MS) ipBuckets.delete(k);
  }
  return true;
}

export function buildIssuePayload(raw) {
  const payload = {
    id: cleanStr(raw?.id, 64),
    name: cleanStr(raw?.name, 80),
    province: cleanStr(raw?.province, 32),
    reason: cleanStr(raw?.reason || '无法播放', 40),
    note: cleanStr(raw?.note, 200),
    url: cleanStr(raw?.url, 320),
    error: cleanStr(raw?.error, 200),
    reportedAt: cleanStr(raw?.reportedAt, 40) || new Date().toISOString(),
    source: 'web-direct',
  };
  if (!payload.id || !payload.name) return null;

  const title = `[反馈] ${payload.province ? payload.province + ' · ' : ''}${payload.name}（${payload.reason}）`;
  const body = [
    `**电台名称**：${payload.name} (\`${payload.id}\`)`,
    `**所属地区**：${payload.province || '-'}`,
    `**问题类型**：${payload.reason}`,
    payload.note ? `**补充说明**：${payload.note}` : '',
    '',
    '<!-- 自动同步数据块，请勿修改下方 JSON -->',
    '```json',
    JSON.stringify(payload, null, 2),
    '```',
  ].filter(Boolean).join('\n');

  return { payload, title, body, labels: ['station-feedback'] };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health' || url.pathname === '/api/health')) {
      return json({ ok: true, service: 'cnradio-feedback' }, 200, origin);
    }

    if (request.method !== 'POST' || (url.pathname !== '/' && url.pathname !== '/api/feedback')) {
      return json({ ok: false, error: 'Not found' }, 404, origin);
    }

    if (origin && !isAllowedOrigin(origin)) {
      return json({ ok: false, error: 'Origin not allowed' }, 403, origin);
    }

    const ip = request.headers.get('CF-Connecting-IP') || '';
    if (!checkRateLimit(ip)) {
      return json({ ok: false, error: '提交过于频繁，请稍后再试' }, 429, origin);
    }

    const rawText = await request.text();
    if (!rawText || rawText.length > MAX_BODY_BYTES) {
      return json({ ok: false, error: 'Invalid payload size' }, 400, origin);
    }

    let parsed;
    try { parsed = JSON.parse(rawText); } catch {
      return json({ ok: false, error: 'Invalid JSON' }, 400, origin);
    }

    const issue = buildIssuePayload(parsed);
    if (!issue) {
      return json({ ok: false, error: 'Missing station id or name' }, 400, origin);
    }

    const token = env?.GITHUB_TOKEN;
    const repo = env?.GITHUB_REPO || 'luods1990/cnradio';
    if (!token) {
      return json({ ok: false, error: 'Server token not configured' }, 500, origin);
    }

    const ghRes = await fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'cnradio-feedback-worker/1.0',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({ title: issue.title, body: issue.body, labels: issue.labels }),
    });

    if (!ghRes.ok) {
      const errText = await ghRes.text().catch(() => '');
      console.error(JSON.stringify({ event: 'github_issue_failed', status: ghRes.status, detail: errText.slice(0, 200) }));
      return json({ ok: false, error: '同步仓库失败，请稍后重试' }, 502, origin);
    }

    const created = await ghRes.json();
    console.log(JSON.stringify({ event: 'feedback_synced', issueNumber: created.number, id: issue.payload.id, reason: issue.payload.reason }));
    return json({ ok: true, issueNumber: created.number }, 200, origin);
  },
};
