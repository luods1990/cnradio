// Shared helpers for the data tools (Node 20+, no dependencies).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const p = (...a) => path.join(ROOT, ...a);

export const readJSON = (f, def) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return def; } };
export const writeJSON = (f, obj, pretty = true) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, JSON.stringify(obj, null, pretty ? 1 : 0) + '\n');
};

export const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function getJSON(url, { tries = 3, timeout = 20000 } = {}) {
  let err;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: { 'User-Agent': 'Mozilla/5.0 cnradio-collector' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) { err = e; await sleep(800 * (i + 1)); }
  }
  throw new Error(`GET ${url} failed: ${err?.message}`);
}

/** Run async fn over items with limited concurrency. */
export async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

/* ---------- frequency parsing ---------- */
const isFM = v => v >= 87 && v <= 108 && Math.abs(v * 10 - Math.round(v * 10)) < 1e-6;
const isAM = v => v >= 522 && v <= 1611 && Number.isInteger(v);
const num = s => parseFloat(s);

/**
 * Extract FM (MHz) and AM (kHz) frequencies from free text (station title / description).
 * Only explicit markers are trusted in descriptions: FM / 调频 / MHz / 兆赫, AM / 中波 / kHz / 千赫.
 * In the title, a trailing number such as "爱乐102.6" or "先锋898" is also accepted as FM.
 */
export function parseFreqs(title = '', desc = '') {
  const fm = new Set(), am = new Set();
  const text = `${title} ${desc}`.replace(/[Ｆｆ]/g, 'F').replace(/[Ｍｍ]/g, 'M').replace(/[Ａａ]/g, 'A').replace(/[０-９]/g, d => String.fromCharCode(d.charCodeAt(0) - 0xFEE0));
  const LIST = String.raw`(\d{2,4}(?:\.\d{1,2})?(?:\s*(?:[、,，/和及与]|\s)\s*(?:FM|AM|调频|中波)?\s*\d{2,4}(?:\.\d{1,2})?)*)`;
  const each = (re, cb) => { for (const m of text.matchAll(re)) m[1].split(/[^\d.]+/).filter(Boolean).forEach(cb); };

  each(new RegExp(String.raw`(?:FM|调频)\s*` + LIST, 'gi'), s => { const v = num(s); if (isFM(v)) fm.add(v); else if (v > 870 && v <= 1080 && isFM(v / 10)) fm.add(v / 10); });
  each(new RegExp(String.raw`(?:AM|中波|MW)\s*` + LIST, 'gi'), s => { const v = num(s); if (isAM(v)) am.add(v); });
  for (const m of text.matchAll(/(\d{2,3}(?:\.\d{1,2})?)\s*(?:MHz|兆赫|兆)/gi)) { const v = num(m[1]); if (isFM(v)) fm.add(v); }
  for (const m of text.matchAll(/(\d{3,4})\s*(?:kHz|千赫)/gi)) { const v = num(m[1]); if (isAM(v)) am.add(v); }

  // Title-only heuristics: "爱乐102.6", "先锋898", "畅快1017", "FM947" already handled above.
  const t = title.replace(/\s/g, '');
  const tm = t.match(/(\d{2,3}\.\d)(?!\d)/) || t.match(/(?<![\d.])(\d{3,4})(?![\d.])/);
  if (tm) {
    const v = num(tm[1]);
    if (tm[1].includes('.')) { if (isFM(v)) fm.add(v); }
    else if (isFM(v / 10) && !/(AM|中波)/i.test(t)) fm.add(Math.round(v) / 10);
  }
  return { fm: [...fm].sort((a, b) => a - b), am: [...am].sort((a, b) => a - b) };
}

export const https = u => (u || '').replace(/^http:\/\//, 'https://');
