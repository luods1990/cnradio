// Review pending station feedback in data/feedback.json, or suppress broken stations and rebuild.
// Usage:
//   node tools/review-feedback.mjs                 # list open feedback reports
//   node tools/review-feedback.mjs --hide=qt1234   # add station ID to hiddenIds & mark reports resolved
import { p, readJSON, writeJSON } from './lib.mjs';

const f = p('data/feedback.json');
const db = readJSON(f, { hiddenIds: [], reports: [] });
const hideArg = (process.argv.find(a => a.startsWith('--hide=')) || '').slice(7).split(',').filter(Boolean);

if (hideArg.length) {
  const set = new Set([...(db.hiddenIds || []), ...hideArg]);
  db.hiddenIds = [...set];
  for (const r of (db.reports || [])) {
    if (hideArg.includes(r.id)) r.status = 'resolved';
  }
  writeJSON(f, db, true);
  console.log(`已将 ${hideArg.join(', ')} 加入 hiddenIds，请运行 npm run build 更新发布数据。`);
  process.exit(0);
}

const open = (db.reports || []).filter(r => r.status !== 'resolved');
console.log(`当前已屏蔽失效电台数: ${(db.hiddenIds || []).length}`);
console.log(`待处理用户反馈数: ${open.length}`);
for (const r of open) {
  console.log(`- [${r.reportedAt?.slice(0, 10) || ''}] ${r.province || ''} ${r.name} (${r.id}) | ${r.reason}${r.note ? ' · ' + r.note : ''}${r.error ? ' | err: ' + r.error : ''}`);
}
