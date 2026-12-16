// Assemble the full station list from Qingting FM + radio-browser.info + national list + per-province overrides.
// Enforces global Qingting ID deduplication and strict identity checks to prevent cross-region / cross-station spoofing.
import { p, readJSON, parseFreqs } from './lib.mjs';

export const qtUrls = id => [
  `https://lhttp.qtfm.cn/live/${id}/64k.mp3`,
  `https://lhttp-hw.qtfm.cn/live/${id}/64k.mp3`,
  `https://lhttp.qingting.fm/live/${id}/64k.mp3`,
];

const uniq = a => [...new Set(a)].sort((x, y) => x - y);
const uniqStr = a => [...new Set(a.filter(Boolean))];

const CITY_FIX = {
  '襄樊市': '襄阳市',
  '巢湖市': '合肥市',
  '莱芜市': '济南市',
  '思茅市': '普洱市',
  '日喀则地区': '日喀则市',
  '昌都地区': '昌都市',
  '林芝地区': '林芝市',
  '山南地区': '山南市',
  '那曲地区': '那曲市',
  '海东地区': '海东市',
  '吐鲁番地区': '吐鲁番市',
  '哈密地区': '哈密市',
  '毕节地区': '毕节市',
  '铜仁地区': '铜仁市',
};
const MUNICIPALITIES = new Set(['北京', '天津', '上海', '重庆']);
const GLOBAL_HIDE_QT = new Set(['15318233']); // foreign stations misfiled in Qingting (e.g. Korean CBS)

const fixCity = c => CITY_FIX[c] || c || '';

const normName = s => (s || '')
  .replace(/[\s\-·_（）()【】\[\]FMAM\d.]+/gi, '')
  .replace(/广播电视台|人民广播电台|广播电台|融媒体中心|电台|广播|频道|频率/g, '');

function inferCity(prov, rawCity, name) {
  const fixed = fixCity(rawCity);
  if (MUNICIPALITIES.has(prov)) return fixed || `${prov}市`;
  if (name.startsWith(prov) || (prov === '湖北' && /^(楚天|长江之声)/.test(name)) || (prov === '浙江' && /^(动听968|民生996)/.test(name))) {
    if (!name.startsWith(`${prov}市`)) return '省台';
  }
  return fixed;
}

function twCity(s) {
  const t = `${s.state || ''} ${s.name || ''}`;
  if (/臺北|台北|Taipei|世新|民本|正聲|正声|佳音|飛碟|飞碟|九八|中廣|中广|RTI|臺灣之音|台湾之音|ICRT/i.test(t)) return '台北';
  if (/桃園|桃园|Taoyuan|環宇|环宇|亞太|亚太|亞洲|亚洲/i.test(t)) return '桃园';
  if (/臺中|台中|Taichung|全國廣播|全国广播/i.test(t)) return '台中';
  if (/高雄|Kaohsiung|漁業|渔业|港都/i.test(t)) return '高雄';
  if (/臺南|台南|Tainan/i.test(t)) return '台南';
  if (/新竹|Hsinchu|飛揚|飞扬/i.test(t)) return '新竹';
  if (/花蓮|花莲|Hualien/i.test(t)) return '花莲';
  if (/宜蘭|宜兰|Yilan|羅東|罗东/i.test(t)) return '宜兰';
  if (/苗栗/i.test(t)) return '苗栗';
  if (/南投/i.test(t)) return '南投';
  if (/臺東|台东|Taitung/i.test(t)) return '台东';
  return '全岛';
}

function rbCat(s) {
  const t = `${s.name || ''} ${s.tags || ''}`;
  if (/新聞|新闻|资讯|資訊|news/i.test(t)) return ['资讯台'];
  if (/音樂|音乐|古典|流行|金曲|music|classic|jazz|hit|rock|pop/i.test(t)) return ['音乐台'];
  if (/交通|警廣|警察|traffic/i.test(t)) return ['交通台'];
  if (/評書|评书|曲藝|曲艺|戲曲|戏曲|故事|相聲|相声/i.test(t)) return ['曲艺台'];
  if (/財經|财经|經濟|经济|finance/i.test(t)) return ['经济台'];
  return ['综合台'];
}

const qtIdFromUrl = u => { const m = (u || '').match(/(?:qtfm\.cn|qingting\.fm)\/live\/(\d+)/); return m ? Number(m[1]) : null; };

// Match province STRICTLY from station Chinese name (never from noisy RB `state` field, which misplaces 新疆 stations into Beijing)
const PROV_PATTERNS = [
  ['北京', /^北京/], ['天津', /^天津/], ['河北', /^(河北|石家庄|唐山|保定|秦皇岛|邯郸|沧州|廊坊|邢台|张家口|承德|衡水)/],
  ['山西', /^(山西|太原|大同|长治|晋城|运城|临汾|吕梁|忻州|晋中|朔州|阳泉)/],
  ['内蒙古', /^(内蒙古|呼和浩特|包头|鄂尔多斯|赤峰|通辽|呼伦贝尔)/],
  ['辽宁', /^(辽宁|沈阳|大连|鞍山|抚顺|本溪|丹东|锦州|营口|阜新|辽阳|盘锦|铁岭|朝阳|葫芦岛)/],
  ['吉林', /^(吉林|长春|延边|四平|通化|白山|松原|白城|辽源)/],
  ['黑龙江', /^(黑龙江|哈尔滨|齐齐哈尔|牡丹江|佳木斯|大庆|鸡西|双鸭山|伊春|七台河|鹤岗|黑河|绥化)/],
  ['上海', /^(上海|动感101|东方都市|经典947)/],
  ['江苏', /^(江苏|南京|苏州|无锡|常州|南通|扬州|镇江|泰州|徐州|淮安|盐城|连云港|宿迁)/],
  ['浙江', /^(浙江|杭州|宁波|温州|嘉兴|湖州|绍兴|金华|衢州|舟山|台州|丽水)/],
  ['安徽', /^(安徽|合肥|芜湖|蚌埠|淮南|马鞍山|淮北|铜陵|安庆|黄山|滁州|阜阳|宿州|六安|亳州|池州|宣城)/],
  ['福建', /^(福建|福州|厦门|泉州|漳州|莆田|三明|南平|龙岩|宁德)/],
  ['江西', /^(江西|南昌|景德镇|萍乡|九江|新余|鹰潭|赣州|吉安|宜春|抚州|上饶)/],
  ['山东', /^(山东|济南|青岛|淄博|枣庄|东营|烟台|潍坊|济宁|泰安|威海|日照|临沂|德州|聊城|滨州|菏泽)/],
  ['河南', /^(河南|郑州|开封|洛阳|平顶山|安阳|鹤壁|新乡|焦作|濮阳|许昌|漯河|三门峡|南阳|商丘|信阳|周口|驻马店)/],
  ['湖北', /^(湖北|武汉|黄石|十堰|宜昌|襄阳|襄樊|鄂州|荆门|孝感|荆州|黄冈|咸宁|随州|恩施|仙桃|天门|潜江|楚天)/],
  ['湖南', /^(湖南|长沙|株洲|湘潭|衡阳|邵阳|岳阳|常德|张家界|益阳|郴州|永州|怀化|娄底|湘西)/],
  ['广东', /^(广东|广州|深圳|珠海|汕头|佛山|韶关|湛江|肇庆|江门|茂名|惠州|梅州|汕尾|河源|阳江|清远|东莞|中山|潮州|揭阳|云浮|羊城|珠江|顺德|番禺|花都)/],
  ['广西', /^(广西|南宁|柳州|桂林|梧州|北海|防城港|钦州|贵港|玉林|百色|贺州|河池|来宾|崇左)/],
  ['海南', /^(海南|海口|三亚|三沙|儋州)/],
  ['重庆', /^重庆/],
  ['四川', /^(四川|成都|自贡|攀枝花|泸州|德阳|绵阳|广元|遂宁|内江|乐山|南充|眉山|宜宾|广安|达州|雅安|巴中|资阳|阿坝|甘孜|凉山)/],
  ['贵州', /^(贵州|贵阳|六盘水|遵义|安顺|毕节|铜仁|黔西南|黔东南|黔南)/],
  ['云南', /^(云南|昆明|曲靖|玉溪|保山|昭通|丽江|普洱|临沧|楚雄|红河|文山|西双版纳|大理|德宏|怒江|迪庆)/],
  ['西藏', /^(西藏|拉萨|日喀则|昌都|林芝|山南|那曲|阿里)/],
  ['陕西', /^(陕西|西安|铜川|宝鸡|咸阳|渭南|延安|汉中|榆林|安康|商洛)/],
  ['甘肃', /^(甘肃|兰州|嘉峪关|金昌|白银|天水|武威|张掖|平凉|酒泉|庆阳|定西|陇南|临夏|甘南)/],
  ['青海', /^(青海|西宁|海东|海北|黄南|海南州|果洛|玉树|海西)/],
  ['宁夏', /^(宁夏|银川|石嘴山|吴忠|固原|中卫)/],
  ['新疆', /^(新疆|乌鲁木齐|克拉玛依|吐鲁番|哈密|昌吉|博尔塔拉|巴音郭楞|阿克苏|克孜勒苏|喀什|和田|伊犁|塔城|阿勒泰)/],
];

function matchCnProvince(r) {
  const name = (r.name || '').trim();
  if (/CNR|CCTV|中央|中国之声|经济之声|音乐之声|文艺之声|台海之声|神州之声|大湾区之声|香港之声|民族之声|老年之声|乡村之声|南海之声|伴音|Tiktok|80后|网络电台|KBS|BBC|VOA/i.test(name)) return null;
  for (const [prov, re] of PROV_PATTERNS) if (re.test(name)) return prov;
  return null;
}

export function loadConfig() {
  const cfg = readJSON(p('data/config.json'));
  const all = cfg.provinces.map(x => x.name);
  cfg.enabledList = cfg.enabled === 'all' ? all : cfg.enabled;
  return cfg;
}

export function loadOverrides(province) {
  return readJSON(p(`data/overrides/${province}.json`), { stations: {}, relays: [], hide: [], extraStations: [] });
}

export function assemble() {
  const cfg = loadConfig();
  const raw = readJSON(p('data/raw/qtfm.json'), { channels: [] }).channels;
  const rb = readJSON(p('data/raw/rb.json'), { cn: [], tw: [], hk: [], mo: [] });
  const feedbackHide = new Set((readJSON(p('data/feedback.json'), { hiddenIds: [] }).hiddenIds || []).map(String));
  const freqMap = readJSON(p('data/freqs.json'), {});

  // Global set of all Qingting channel IDs in the official catalog so RB never duplicates a Qingting station into the wrong province
  const globalQtCatalogIds = new Set(raw.map(c => c.id));

  // Strict backup matching: require exact region-prefixed normalized name >= 5 chars
  const rbBackups = new Map();
  const rbExtraByProv = new Map();
  for (const r of (rb.cn || [])) {
    const prov = matchCnProvince(r);
    if (!prov) continue;
    const key = `${prov}:${normName(r.name)}`;
    if (!/qtfm\.cn|qingting\.fm/.test(r.url) && normName(r.name).length >= 4) {
      if (!rbBackups.has(key)) rbBackups.set(key, []);
      rbBackups.get(key).push(r.url);
    }
    if (!rbExtraByProv.has(prov)) rbExtraByProv.set(prov, []);
    rbExtraByProv.get(prov).push(r);
  }

  const national = readJSON(p('data/national.json'), { stations: [] }).stations
    .filter(s => !feedbackHide.has(s.id))
    .map(s => ({
      id: s.id, name: s.name, province: '中央', city: '', cat: s.cat || [], desc: s.desc || '',
      cover: s.cover || '', urls: uniqStr(s.urls), fm: s.fm || [], am: s.am || [], fsrc: s.fm || s.am ? 'manual' : '',
    }));

  const stations = [];
  for (const prov of cfg.enabledList) {
    const ov = loadOverrides(prov);
    const hide = new Set([...(ov.hide || []).map(String), ...GLOBAL_HIDE_QT]);
    const pvCfg = cfg.provinces.find(x => x.name === prov);

    if (pvCfg?.src === 'rb') {
      const rbKey = { '台湾': 'tw', '香港': 'hk', '澳门': 'mo' }[prov];
      const rbList = rb[rbKey] || [];
      const seenUrl = new Set();
      const seenName = new Set();
      const pushSar = item => {
        if (feedbackHide.has(item.id) || hide.has(item.id) || hide.has(item.name)) return;
        const cleanUrls = uniqStr(item.urls).filter(u => !seenUrl.has(u));
        if (!cleanUrls.length) return;
        cleanUrls.forEach(u => seenUrl.add(u));
        stations.push(item);
      };

      for (const ex of (ov.extraStations || [])) {
        seenName.add(normName(ex.name));
        pushSar({
          id: ex.id, name: ex.name, province: prov, city: ex.city || prov, cat: ex.cat || ['综合台'],
          desc: ex.desc || '', cover: ex.cover || '', urls: ex.urls, fm: ex.fm || [], am: ex.am || [],
          audience: ex.audience || 400000, fsrc: 'manual', note: ex.note || '',
        });
      }

      for (const r of rbList) {
        if (!r.name || hide.has(r.uuid) || hide.has(r.name)) continue;
        // Skip mainland / foreign / duplicate streams misfiled into HK/MO/TW on Radio Browser
        if (/satellitepull\.cnr\.cn|qtfm\.cn|qingting\.fm|台海之聲|台海之声|神州之聲|神州之声|中國華藝|中国华艺|VOA|Supreme Master|念佛|熱血時報/i.test(r.name + ' ' + r.url)) continue;
        if (prov === '香港' && /rthk|香港电台|香港電台|香港普通话|香港普通話|新城|radio\s*[1-8]|第[一二三四五]台|深圳|中山|珠海|广州|廣州|东莞|東莞|佛山|大连|大連/i.test(r.name + ' ' + r.url)) continue;
        if (prov === '澳门' && /tdm\.com\.mo|macaofm995|澳門電台|澳门电台|綠邨|绿邨/i.test(r.name + ' ' + r.url)) continue;

        const nk = normName(r.name) || r.name.toLowerCase();
        if (seenName.has(nk)) continue;
        seenName.add(nk);
        const auto = parseFreqs(r.name, r.tags);
        const city = prov === '台湾' ? twCity(r) : '其他电台';
        pushSar({
          id: 'rb' + r.uuid.slice(0, 8), name: r.name, province: prov, city, cat: rbCat(r),
          desc: '', cover: r.cover || '', urls: [r.url], fm: auto.fm, am: auto.am,
          audience: Math.min(200000, (r.votes || 0) * 100), fsrc: auto.fm.length || auto.am.length ? 'auto' : '', note: '',
        });
      }
      continue;
    }

    // Mainland provinces
    const seenNorm = new Set();
    const seenUrl = new Set();

    for (const c of raw.filter(c => c.province === prov && !hide.has(String(c.id)) && !feedbackHide.has('qt' + c.id))) {
      const o = ov.stations?.[c.id] || {};
      const name = o.name || c.name;
      if (hide.has(name)) continue;
      seenNorm.add(normName(name));
      const auto = parseFreqs(name, c.desc);
      const fm = o.replace ? (o.fm || []) : uniq([...auto.fm, ...(o.fm || [])]);
      const am = o.replace ? (o.am || []) : uniq([...auto.am, ...(o.am || [])]);
      const rbUrls = rbBackups.get(`${prov}:${normName(name)}`) || [];
      const urls = uniqStr([...qtUrls(c.id), ...(o.extraUrls || []), ...rbUrls]);
      urls.forEach(u => seenUrl.add(u));
      stations.push({
        id: 'qt' + c.id, name, province: prov, city: o.city ?? inferCity(prov, c.city, name), cat: c.cat, desc: c.desc,
        cover: c.cover, urls, fm, am, audience: c.audience,
        fsrc: o.fm || o.am ? 'manual' : (auto.fm.length || auto.am.length ? 'auto' : ''),
        note: o.note || '',
      });
    }

    for (const ex of (ov.extraStations || [])) {
      if (feedbackHide.has(ex.id) || hide.has(ex.id)) continue;
      seenNorm.add(normName(ex.name));
      ex.urls.forEach(u => seenUrl.add(u));
      stations.push({
        id: ex.id, name: ex.name, province: prov, city: ex.city || (MUNICIPALITIES.has(prov) ? `${prov}市` : '省台'),
        cat: ex.cat || ['综合台'], desc: ex.desc || '', cover: ex.cover || '', urls: uniqStr(ex.urls),
        fm: ex.fm || [], am: ex.am || [], audience: ex.audience || 5000, fsrc: 'manual', note: ex.note || '',
      });
    }

    for (const r of (rbExtraByProv.get(prov) || [])) {
      if (!r.name || hide.has(r.uuid) || hide.has(r.name)) continue;
      const qid = qtIdFromUrl(r.url);
      if (qid && globalQtCatalogIds.has(qid)) continue; // never re-add an existing Qingting station into another province
      const id = qid ? 'qt' + qid : 'rb' + r.uuid.slice(0, 8);
      if (feedbackHide.has(id) || hide.has(id)) continue;
      if (seenUrl.has(r.url)) continue;
      const nk = normName(r.name);
      if (nk.length < 3 || seenNorm.has(nk)) continue;
      seenNorm.add(nk);
      seenUrl.add(r.url);
      if (qid) globalQtCatalogIds.add(qid);
      const auto = parseFreqs(r.name, r.tags);
      const urls = qid ? uniqStr([...qtUrls(qid), r.url]) : [r.url];
      stations.push({
        id, name: r.name, province: prov, city: inferCity(prov, '', r.name), cat: rbCat(r),
        desc: '', cover: r.cover || '', urls, fm: auto.fm, am: auto.am,
        audience: (r.votes || 0) * 50, fsrc: auto.fm.length || auto.am.length ? 'auto' : '', note: '',
      });
    }
  }
  for (const s of stations) {
    if (!s.fm.length && !s.am.length) {
      const f = freqMap[s.id];
      if (f) {
        if (Array.isArray(f.fm) && f.fm.length) s.fm = uniq(f.fm);
        if (Array.isArray(f.am) && f.am.length) s.am = uniq(f.am);
        if (f.fl) s.fl = f.fl;
        if (s.fm.length || s.am.length || s.fl) s.fsrc = 'verified';
      }
    }
  }
  return { cfg, stations, national };
}
