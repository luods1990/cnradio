import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const code = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const home = 'https://luods1990.github.io/cnradio/';

function fixture() {
  const handlers = new Map();
  const deleted = [];
  const matched = [];
  const opened = [];
  const cached = new Response('CNRadio offline data');
  runInNewContext(code, {
    Response,
    self: {
      registration: { scope: home },
      clients: { claim: async () => {} },
      addEventListener: (name, callback) => handlers.set(name, callback),
    },
    caches: {
      keys: async () => ['cnradio-v15', 'cnradio-v16', 'cnradio-v17', 'cnradio-v18', 'radio2p3-assets'],
      delete: async name => deleted.push(name),
      open: async name => {
        opened.push(name);
        return { match: async request => { matched.push(request.url); return cached; } };
      },
    },
    fetch: async () => { throw new Error('offline'); },
  });
  return { handlers, deleted, matched, opened, cached };
}

test('activation keeps other apps’ same-origin caches', async () => {
  const { handlers, deleted } = fixture();
  let pending;
  handlers.get('activate')({ waitUntil: work => { pending = work; } });
  await pending;
  assert.deepEqual(deleted, ['cnradio-v15', 'cnradio-v16', 'cnradio-v17']);
});

test('offline requests use only the current CNRadio cache and scope', async () => {
  const { handlers, matched, opened, cached } = fixture();
  let pending;
  const respondWith = value => { pending = value; };
  handlers.get('fetch')({ request: new Request('https://luods1990.github.io/radio2p3/'), respondWith });
  assert.equal(pending, undefined);
  const url = home + 'data/index.json';
  handlers.get('fetch')({ request: new Request(url), respondWith });
  assert.equal(await pending, cached);
  assert.deepEqual(opened, ['cnradio-v18']);
  assert.deepEqual(matched, [url]);
});
