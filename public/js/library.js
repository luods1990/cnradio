// Keep listening order independent of browsing and the mutable recent history.
export function uniqueStations(stations, limit = Infinity) {
  const byId = new Map();
  for (const s of stations) {
    if (!byId.has(s.id)) byId.set(s.id, s);
    if (byId.size === limit) break;
  }
  return [...byId.values()];
}

export function adjacent(order, currentId, direction) {
  const i = order.findIndex((s) => s.id === currentId);
  if (i < 0) return null;
  return order[(i + direction + order.length) % order.length];
}

export function filterCity(stations, city) {
  return city ? stations.filter((s) => (s.c || '_') === city) : stations;
}

export const collator = new Intl.Collator('zh-CN-u-co-pinyin');
const initials = [...'阿八嚓哒妸发旮哈击喀垃妈拿哦啪期然撒塌挖西压匝'];
export function initial(name) {
  // Chinese collation can sort polyphonic names using their non-geographical readings.
  if (/^(长春|长沙|长治|重庆)/.test(name)) return 'C';
  if (name.startsWith('厦门')) return 'X';
  for (let i = initials.length - 1; i >= 0; --i) {
    if (collator.compare(name, initials[i]) >= 0) return 'ABCDEFGHJKLMNOPQRSTWXYZ'[i];
  }
  return '#';
}

// Prefer a station anchor over absolute pixels when program names change row heights.
export function readPosition(list) {
  const top = list.getBoundingClientRect().top;
  for (const row of list.children) {
    if (!row.dataset.id) continue;
    const r = row.getBoundingClientRect();
    if (r.bottom > top + 1) return { id: row.dataset.id, delta: r.top - top, y: list.scrollTop };
  }
  return { y: list.scrollTop };
}
export function restorePosition(list, mark) {
  if (!mark?.y) {
    list.scrollTop = 0;
    return;
  }
  const anchor = mark.id && Array.from(list.children).find((row) => row.dataset.id === mark.id);
  list.scrollTop = anchor
    ? list.scrollTop + anchor.getBoundingClientRect().top - list.getBoundingClientRect().top - mark.delta
    : mark.y;
}

// Width is the list's inner width after side margins. Use min-height in CSS
// so a station with extra lines can still grow beyond this target.
export function stationRowHeight(height, width, national) {
  const target = width < 330 ? (national ? 64 : 84) : 64;
  const rows = Math.max(1, Math.floor(height / target));
  return Math.max(target, Math.min(target + 6, Math.floor((height / rows) * 64) / 64));
}

export function swipeDirection(dx, dy) {
  if (Math.abs(dx) <= 45 || Math.abs(dx) <= Math.abs(dy) * 1.8) return 0;
  return dx < 0 ? 1 : -1;
}
