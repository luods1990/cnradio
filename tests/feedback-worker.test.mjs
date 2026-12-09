import assert from 'node:assert/strict';
import test from 'node:test';
import worker, { buildIssuePayload } from '../worker/feedback-worker.js';

test('buildIssuePayload formats markdown + JSON block matching feedback-sync.yml', () => {
  const res = buildIssuePayload({
    id: 'qt1297',
    name: '武汉经典音乐广播',
    province: '湖北',
    reason: '无法播放',
    note: '连接超时',
    url: 'https://lhttp.qtfm.cn/live/1297/64k.mp3',
  });
  assert.ok(res);
  assert.equal(res.title, '[反馈] 湖北 · 武汉经典音乐广播（无法播放）');
  assert.deepEqual(res.labels, ['station-feedback']);
  const match = res.body.match(/```json\s*([\s\S]*?)```/);
  assert.ok(match);
  const parsed = JSON.parse(match[1]);
  assert.equal(parsed.id, 'qt1297');
  assert.equal(parsed.note, '连接超时');
  assert.equal(parsed.source, 'web-direct');
});

test('worker accepts allowed origin POST and relays to GitHub Issues API', async t => {
  const calls = [];
  const origFetch = Object.getOwnPropertyDescriptor(globalThis, 'fetch');
  t.after(() => { if (origFetch) Object.defineProperty(globalThis, 'fetch', origFetch); });
  Object.defineProperty(globalThis, 'fetch', {
    configurable: true,
    value: async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ number: 42, html_url: 'https://github.com/luods1990/cnradio/issues/42' }), { status: 201 });
    },
  });

  const req = new Request('https://cnradio-feedback.example.workers.dev/api/feedback', {
    method: 'POST',
    headers: { Origin: 'https://luods1990.github.io', 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.2.3.4' },
    body: JSON.stringify({ id: 'qt1303', name: '湖北之声', province: '湖北', reason: '卡顿断流' }),
  });
  const res = await worker.fetch(req, { GITHUB_TOKEN: 'test-secret', GITHUB_REPO: 'luods1990/cnradio' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), 'https://luods1990.github.io');
  const data = await res.json();
  assert.deepEqual(data, { ok: true, issueNumber: 42 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.github.com/repos/luods1990/cnradio/issues');
});

test('worker rejects disallowed origins with 403', async () => {
  const req = new Request('https://cnradio-feedback.example.workers.dev/api/feedback', {
    method: 'POST',
    headers: { Origin: 'https://evil.example.com', 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: 'qt1303', name: '湖北之声' }),
  });
  const res = await worker.fetch(req, { GITHUB_TOKEN: 'test-secret' });
  assert.equal(res.status, 403);
});
