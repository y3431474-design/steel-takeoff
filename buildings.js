// 自动分栋：一个 DWG 里放了几栋楼时，先把图纸按栋分开，每栋单独算一遍再合起来。
//   两路一起看、对得上才分：文字（图签、图名、文件名里的楼栋名）和图形（同样的图有没有成套出现、各套图位置是不是分开、轴网是不是各有一套）。
//   编号、尺寸一样不能当成“重复”的理由：两栋一模一样的厂房，图上本来就是一样的编号和尺寸。
import { findSheets, TITLE_RE } from './takeoff-core.js';

const NOUN = '厂房|车间|仓库|库房|宿舍楼?|食堂|办公楼|综合楼|楼|馆|站房|站|中心|棚|房';
const LIST = '(?:\\d{1,3}|[A-Z])(?:\\s*[#＃号栋幢]?\\s*(?:[、,，\\/和及&]|[~～至])\\s*(?:\\d{1,3}|[A-Z])(?![A-Za-z\\d]))*';
// 整段文字就是楼栋名：15#厂房、15号厂房、15栋、15、17号厂房、A栋、三车间
const NAME_FULL = new RegExp(`^(${LIST})\\s*([#＃号栋幢])\\s*(${NOUN})?$`), NAME_CN = new RegExp(`^([一二三四五六七八九十]{1,2})\\s*([号栋幢])?\\s*(${NOUN})$`), NAME_AB = /^([A-Z])\s*(厂房|车间|仓库|库房|办公楼|宿舍楼?)$/;
// 图名以楼栋名开头：73#柱脚锚栓平面布置图、15号厂房屋面檩条布置图（“1#楼梯平面图”是楼梯编号，不是楼栋）
const NAME_HEAD = new RegExp(`^(${LIST})\\s*([#＃号栋幢])\\s*(厂房|车间|仓库|库房)?(?!\\s*(?:楼梯|梯|轴|线|节点|吊车|行车|门|窗|螺栓|柱间|支撑|大样|详图))`);
const NAME_ONLY = /^(门卫室?|警卫室|泵房|水泵房|配电房|变电所|设备房|空压站|办公楼|综合楼|宿舍楼?|食堂)$/; // 没有编号的单体名，只在图签里认
const ADDRESS = /路|街|大道|院.*号|设计|证书|资质|电话|邮编/;
const squash = s => String(s || '').replace(/[\s\u3000]+/g, '');
const cnNum = s => { const D = '一二三四五六七八九'; if (s === '十') return 10; if (s[0] === '十') return 10 + D.indexOf(s[1]) + 1; if (s[1] === '十') return (D.indexOf(s[0]) + 1) * 10; return D.indexOf(s[0]) + 1; };
const splitList = s => { const out = []; let last = null, range = false; for (const m of s.matchAll(/\d{1,3}|[A-Z]|[~～至]/g)) { const v = m[0]; if (/[~～至]/.test(v)) { range = true; continue; }
    if (range && /\d/.test(v) && /\d/.test(last || '') && +v > +last && +v - +last <= 20) for (let n = +last + 1; n < +v; n++) out.push(String(n));
    out.push(/\d/.test(v) ? String(+v) : v); last = v; range = false; } return [...new Set(out)]; };
// 一段文字里的楼栋名 → [{no, noun}]；认不出返回 null
export function buildingNames(text, where = 'label') {
  const s = squash(text); if (!s || s.length > 40 || ADDRESS.test(s)) return null;
  let m;
  if ((m = NAME_FULL.exec(s)) || (where === 'title' && (m = NAME_HEAD.exec(s)))) { const nos = splitList(m[1]); if (nos.some(n => n === '0')) return null; return nos.map(no => ({ no, sign: m[2], noun: m[3] || '' })); }
  if ((m = NAME_CN.exec(s))) return [{ no: String(cnNum(m[1])), sign: m[2] || '', noun: m[3] }];
  if ((m = NAME_AB.exec(s))) return [{ no: m[1], sign: '', noun: m[2] }];
  if (where === 'tb' && (m = NAME_ONLY.exec(s))) return [{ no: '', sign: '', noun: m[1] }];
  return null;
}
// 文件名里的楼栋：“15,17号厂房”“15#17#”“合肥43号”
export function fileBuildings(name) {
  const s = squash(String(name || '').replace(/(\d)\s+(?=\d)/g, '$1_')).replace(/\.(dwg|dxf)$/i, ''), out = new Set();
  for (const m of s.matchAll(/(?<!\d)((?:\d{1,3}\s*[#＃号栋幢]?\s*(?:[、,，和及&]|[~～至])\s*)*\d{1,3})\s*[#＃号栋幢](?!\s*(?:楼?梯|轴|线))/g)) for (const n of splitList(m[1])) out.add(n);
  if (!out.size) { const m = /(?:^|[^\d.])(\d{1,3}(?:[、,，和及&]\d{1,3})+)(?![\d.])/.exec(s); if (m) for (const n of splitList(m[1])) out.add(n); }
  return [...out];
}
const KINDS = [['base', '柱脚/柱网', /柱脚|锚栓|地脚螺栓|预埋螺栓|柱网|柱平面|柱.{0,4}布置/], ['frame', '刚架/立面', /[刚钢]架|立面|轴.{0,6}剖面/], ['roof', '屋面', /屋面|屋顶|屋盖/], ['wall', '墙面', /墙面|墙檩|墙梁|围护/], ['crane', '吊车梁', /吊车梁/], ['floor', '夹层/平台', /夹层|楼面|平台|[二三四]层|梁平面/]];
const kindSet = ts => { const k = new Set(); for (const t of ts) { if (/楼梯|梯段|节点|大样|示意/.test(t)) continue; for (const [c, , re] of KINDS) if (re.test(t)) k.add(c); } return k; };
const kindNames = ks => KINDS.filter(([c]) => ks.has(c)).map(([, n]) => n).join('、');

// 每张图纸：图签里的楼栋名、图号、图名、日期版本；图面上的图名、轴号；文字“指纹”（两张图像不像）
export function readSheets(F) {
  const rects = findSheets(F.filter(g => g.kind === 'pl')), T = F.filter(g => g.kind === 'text' && g.text && g.p);
  const sheetOf = p => rects.findIndex(s => p[0] >= s.x0 && p[0] <= s.x1 && p[1] >= s.y0 && p[1] <= s.y1);
  const per = rects.map(() => []); for (const t of T) { const i = sheetOf(t.p); if (i >= 0) per[i].push(t); }
  const out = rects.map((r, i) => {
    const W = r.x1 - r.x0, H = r.y1 - r.y0, ts = per[i];
    const inTB = t => (t.p[0] > r.x1 - 0.25 * W && t.p[1] < r.y0 + 0.35 * H) || t.p[1] < r.y0 + 0.1 * H;
    const tb = ts.filter(inTB), near = (labRe, ok) => { let best = null, bd = Infinity; for (const l of tb) { if (!labRe.test(squash(l.text))) continue;
        for (const t of tb) { if (t === l || !ok(squash(t.text), t)) continue; const d = Math.abs(t.p[0] - l.p[0]) + 1.5 * Math.abs(t.p[1] - l.p[1]); if (t.p[0] < l.p[0] - 2 * l.h || d > 40 * l.h) continue; if (d < bd) { bd = d; best = t; } } } return best ? squash(best.text) : ''; };
    const no = near(/^(图号|图纸编号|图纸号)$/, s => /^[A-Z\u4e00-\u9fa5]{0,4}-?[A-Z]{0,4}-?\d{1,3}[A-Za-z]?(?:-\d{1,2})?$/.test(s) && /\d/.test(s) && !/^Q\d{3}|^M\d{2}$|^1$/.test(s));
    const tbTitle = near(/^(图名|图纸名称)$/, s => /[\u4e00-\u9fa5]/.test(s) && /图|说明|目录|表/.test(s) && !/^(图名|图号|图纸名称|出图|制图|图纸编号|版次|图幅|图纸目录)/.test(s));
    const date = near(/^(日期|出图日期)$/, s => /^(19|20)\d{2}[.\-\/年]?\d{0,2}/.test(s)), ver = near(/^(版次|版本|版本号)$/, s => /^(\d(\.\d)?版?|[A-Z]\d?版?|第?[一二三四五]版)$/.test(s));
    const score = new Map(), add = (ns, w) => { if (!ns) return; const k = ns.map(n => n.no + '|' + n.noun).join('+'); const o = score.get(k) || score.set(k, { ns, w: 0 }).get(k); o.w += w; };
    const sub = near(/^(子项名称|子项目名称|单体名称|单项名称|单位工程名称|子项)$/, s => !!buildingNames(s, 'tb')); if (sub) add(buildingNames(sub, 'tb'), 20);
    for (const t of ts) { const n = buildingNames(t.text); if (n && (n[0].noun || inTB(t))) add(n, inTB(t) ? 5 : 2); }
    const vt = ts.filter(t => TITLE_RE.test(t.text) && t.text.length <= 30 && !/详见|见|未注明|均为/.test(t.text)), mh = Math.max(0, ...vt.map(t => t.h || 0)), titles = [...new Set(vt.filter(t => t.h >= 0.6 * mh || inTB(t)).map(t => squash(t.text)))];
    for (const t of titles) add(buildingNames(t, 'title'), 3);
    const top = [...score.values()].filter(o => o.w >= 1).sort((a, b) => b.w - a.w)[0] || null;
    const sig = new Map(); for (const t of ts) { const s = squash(t.text); if (!s || buildingNames(s) || s === no) continue; const k = s.replace(/^\d{1,3}[#＃号栋幢](厂房|车间)?/, ''); sig.set(k, (sig.get(k) || 0) + 1); }
    const axes = [...new Set(ts.map(t => squash(t.text)).filter(s => /^(\d{1,2}|[A-Z]{1,2})$/.test(s)))];
    const all = [...titles, tbTitle].filter(Boolean);
    return { i, rect: r, W, H, n: ts.length, names: top ? top.ns : null, no, tbTitle, title: tbTitle || titles[0] || '', titles: all, date, ver, kinds: kindSet(all), sig, axes, plan: all.some(t => /平面|立面|布置|剖面/.test(t)) }; });
  return { rects, sheetOf, sheets: out };
}
export function similarity(a, b) { let mn = 0, mx = 0; for (const [k, v] of a.sig) { const w = b.sig.get(k) || 0; mn += Math.min(v, w); mx += Math.max(v, w); } for (const [k, v] of b.sig) if (!a.sig.has(k)) mx += v; return mx ? mn / mx : 0; }

const ptOf = g => { const c = [g.p, g.c, g.pm, g.p0, g.a, g.pts && g.pts[0]]; for (const q of c) if (Array.isArray(q) && Number.isFinite(q[0]) && Number.isFinite(q[1]) && (q[0] || q[1])) return q; return null; };
const rectDist = (r, p) => Math.hypot(Math.max(r.x0 - p[0], 0, p[0] - r.x1), Math.max(r.y0 - p[1], 0, p[1] - r.y1));
const rectGap = (a, b) => Math.hypot(Math.max(a.x0 - b.x1, 0, b.x0 - a.x1), Math.max(a.y0 - b.y1, 0, b.y0 - a.y1));
const mainKinds = ss => { const k = new Set(); for (const s of ss) for (const x of s.kinds) k.add(x); return k; };
const sameDrawing = (a, b) => (a.no && b.no ? a.no === b.no && (!a.title || !b.title || a.title === b.title || similarity(a, b) > 0.6) : !!a.title && a.title === b.title && !/^施工图$/.test(a.title));
const nameNo = s => { const m = /^(.*?)(\d{1,3})([A-Za-z]?)$/.exec(s.no || ''); return m ? { pre: m[1], n: +m[2] } : null; };
const sheetTag = s => `第 ${s.i + 1} 张${s.no ? '（' + s.no + '）' : ''}${s.title ? '「' + s.title + '」' : ''}`;
const listSheets = (ss, n = 5) => ss.slice(0, n).map(sheetTag).join('、') + (ss.length > n ? ` 等 ${ss.length} 张` : '');

// 分栋方案。opt：{ file 文件名, pick 用户选了用哪份（新旧版、或分不清的两套）：'0' | '1' | 'both' }
//   返回 { list:[{key,label,sheets,kinds,own}], notes:[[级别,文字]], ask:{type,msg,options}|null, common:[…], drop:[…], entitiesOf(b) }
export function planBuildings(F, opt = {}) {
  const { rects, sheetOf, sheets } = readSheets(F), notes = [], byName = new Map();
  // 同一个编号写法不同（15#、15号厂房、15栋）是同一栋；编号相同、名称不同（1#车间、1#仓库）是两栋
  const nouns = new Map(); for (const s of sheets) for (const n of s.names || []) { const m = nouns.get(n.no) || nouns.set(n.no, new Map()).get(n.no); if (n.noun) m.set(n.noun, (m.get(n.noun) || 0) + 1); }
  const keyOf = n => { const m = nouns.get(n.no); const noun = n.noun || (m && m.size ? [...m].sort((a, b) => b[1] - a[1])[0][0] : ''); return n.no + '|' + noun; };
  const labels = new Map(), named = [], shared = [], blank = [];
  for (const s of sheets) { if (!s.names) { blank.push(s); continue; }
    const ks = [...new Set(s.names.map(keyOf))]; s.names.forEach(n => { const k = keyOf(n), noun = k.split('|')[1], lb = n.no ? n.no + (/[号栋幢]/.test(n.sign) ? n.sign : '号').replace(/^[栋幢]$/, noun ? '号' : n.sign) + noun : noun; const m = labels.get(k) || labels.set(k, new Map()).get(k); m.set(lb, (m.get(lb) || 0) + 1); });
    if (ks.length > 1) { s.keys = ks; shared.push(s); } else { s.key = ks[0]; named.push(s); (byName.get(ks[0]) || byName.set(ks[0], []).get(ks[0])).push(s); } }
  const labelOf = k => [...(labels.get(k) || [[k.replace('|', '号'), 1]])].sort((a, b) => b[1] - a[1])[0][0];
  // 哪几个楼栋名真的有自己的一套图：和别的楼栋有同样的图（同图号或同图名），而且至少有两类主要的图（柱脚、刚架、屋面…）
  //   图号正好补在另一栋的空号里、图名也不重复的几张，是复制图框忘了改名，归回那一栋
  let groups = [...byName].map(([key, ss]) => ({ key, label: labelOf(key), sheets: ss })).sort((a, b) => b.sheets.length - a.sheets.length);
  if (groups.length > 1) { const main = groups[0], keep = [main];
    for (const g of groups.slice(1)) {
      const dup = g.sheets.filter(s => keep.some(o => o.sheets.some(q => sameDrawing(s, q)))), ks = mainKinds(g.sheets), mk = mainKinds(main.sheets), both = [...ks].filter(k => mk.has(k));
      const mn = main.sheets.map(nameNo).filter(Boolean), nums = new Set(mn.map(x => x.pre + x.n)), gap = g.sheets.map(nameNo).filter(x => x && mn.some(y => y.pre === x.pre) && !nums.has(x.pre + x.n));
      const isShared = shared.some(s => s.keys.includes(g.key));
      if (!dup.length && (gap.length || g.sheets.length <= 0.25 * main.sheets.length) && !(ks.has('base') && ks.has('roof'))) { main.sheets.push(...g.sheets);
        notes.push(['mid', `${listSheets(g.sheets)} 图签写的是「${g.label}」，但图上没有「${g.label}」自己的成套图${gap.length ? `，图号又正好是「${main.label}」缺的号` : ''}：多半是复制图框忘了改名，按「${main.label}」的图算，请核对`]); continue; }
      if (both.length < 2 && dup.length < 2 && !isShared) { g.weak = true; notes.push(['bad', `「${g.label}」只找到 ${g.sheets.length} 张图（${listSheets(g.sheets)}），和「${main.label}」的图有重复，看不出是另一栋没画全，还是图签写错：已单独分开算、两边都留着，请确认`]); }
      keep.push(g); }
    groups = keep; }
  // 没写楼栋名的图：看它挨着哪一栋；整个文件只有一份的说明、构件表、通用节点，每栋都用
  const common = [];
  const attach = (s, pool) => { let best = null, bd = Infinity; for (const g of pool) for (const q of g.sheets) { const d = rectGap(s.rect, q.rect); if (d < bd) { bd = d; best = g; } } return best; };
  if (groups.length > 1) { const add = []; const orig = groups.map(g => ({ g, sheets: g.sheets.slice() }));
    for (const s of blank) { const twin = blank.some(q => q !== s && similarity(q, s) > 0.8);
      if (!twin && !s.plan && s.n > 15) { common.push(s); continue; }
      const o = attach(s, orig); add.push([o.g, s]); if (!twin && s.plan) notes.push(['mid', `${sheetTag(s)} 没写是哪一栋，按位置最近归到「${o.g.label}」，请核对`]); }
    for (const [g, s] of add) g.sheets.push(s);
    for (const s of shared) { const gs = groups.filter(g => s.keys.includes(g.key)); if (gs.length === 1) gs[0].sheets.push(s); else { common.push(s); s.only = gs.length ? gs : null; } }
    if (common.length) notes.push(['ok', `${listSheets(common)} 是几栋共用的图，每栋都用到了`]);
  } else { const g = groups[0] || { key: '', label: '', sheets: [] }; g.sheets.push(...blank, ...shared); groups = [g];
    if (shared.length) { const ks = [...new Set(shared.flatMap(s => s.keys))]; notes.push(['bad', `图签写的是 ${ks.map(labelOf).join('、')} 共用这一套图（${listSheets(shared, 3)}）：网站只按一栋算了一份，几栋一样的话总量要按栋数乘，请确认`]); } }
  // 只认出一栋，但图其实是两套不同的楼：各有柱脚（柱网）加屋面或刚架的成套图、放在两片分开的地方、图又不是同一份 → 先分开算，请用户确认
  if (groups.length === 1 && opt.pick !== 'one') { const g = groups[0], full = ss => { const k = mainKinds(ss); return ss.length >= 4 && k.has('base') && (k.has('roof') || k.has('frame')); }, pl = g.sheets.filter(s => s.n >= 30);
    const nn = pl.map(s => Math.min(...pl.filter(q => q !== s).map(q => rectGap(s.rect, q.rect)))).filter(Number.isFinite).sort((a, b) => a - b), med = Math.max(nn[nn.length >> 1] || 0, 0.25 * Math.min(...pl.map(s => s.W), 1e9)), sets = [];
    for (const s of pl) { const hit = sets.filter(c => c.some(q => rectGap(s.rect, q.rect) <= 3 * med)); const m = [s, ...hit.flat()]; for (const h of hit) sets.splice(sets.indexOf(h), 1); sets.push(m); } // 挨着的图框连成一片
    const big = sets.filter(full), nameOf = ss => ss.some(s => s.key), dupN = (a, b) => a.filter(s => b.some(q => sameDrawing(s, q) && similarity(s, q) > 0.5)).length;
    if (big.length === 2 && dupN(big[0], big[1]) < 2) { const [A, B] = nameOf(big[1]) && !nameOf(big[0]) ? [big[1], big[0]] : big, near = s => Math.min(...A.map(q => rectGap(s.rect, q.rect))) <= Math.min(...B.map(q => rectGap(s.rect, q.rect))) ? A : B;
      const rest = g.sheets.filter(s => !A.includes(s) && !B.includes(s)); for (const s of rest) near(s).push(s); const by = (x, y) => x.i - y.i; A.sort(by); B.sort(by);
      const l1 = g.label && nameOf(A) ? g.label : '第1套图', l2 = nameOf(A) && g.label ? '没写楼栋名的一套图' : '第2套图'; groups = [{ key: g.key && nameOf(A) ? g.key : '#1', label: l1, sheets: A }, { key: '#2', label: l2, sheets: B }];
      notes.push(['bad', `图里有两套不一样的图，各有自己的柱脚图和屋面（刚架）图，放在两片分开的地方：「${l1}」${A.length} 张，「${l2}」${B.length} 张（${listSheets(B, 3)}）。图签没写清是哪一栋，已分成两栋算，请确认`]); } }
  // 同一栋里同图号、同图名的图出现两份：内容一样算重复，只用一份；内容、日期或版次不同，可能是新旧两版，要问用哪份
  const drop = []; let ask = null;
  for (const g of groups.slice()) { const pairs = [];
    for (let i = 0; i < g.sheets.length; i++) for (let j = i + 1; j < g.sheets.length; j++) { const a = g.sheets[i], b = g.sheets[j]; if (a.n < 30 || b.n < 30 || common.includes(a) || common.includes(b) || !sameDrawing(a, b)) continue;
      const q = similarity(a, b); if (q < 0.5 || (!a.no && q < 0.97)) continue; const da = a.date !== b.date || a.ver !== b.ver; pairs.push({ a, b, q, da }); }
    if (!pairs.length) continue;
    // 两份图分成两边：按两份之间的位移方向
    const mid = (r => [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2]), vs = pairs.map(p => { const u = mid(p.a.rect), v = mid(p.b.rect); return [v[0] - u[0], v[1] - u[1]]; });
    const ax = vs.reduce((s, v) => s + Math.abs(v[0]), 0) >= vs.reduce((s, v) => s + Math.abs(v[1]), 0) ? 0 : 1, A = [], B = [];
    pairs.forEach((p, i) => { const fwd = vs[i][ax] >= 0; const x = fwd ? p.a : p.b, y = fwd ? p.b : p.a; if (!A.includes(x) && !B.includes(x)) A.push(x); if (!B.includes(y) && !A.includes(y)) B.push(y); });
    const whole = pairs.length >= 3 && mainKinds(pairs.map(p => p.a)).size >= 2, diff = pairs.filter(p => p.da || p.q < 0.995), isNamed = !!g.key;
    if (!diff.length && (isNamed || !whole)) { drop.push(...B); g.sheets = g.sheets.filter(s => !B.includes(s)); notes.push(['mid', `${g.label ? '「' + g.label + '」' : ''}同一张图出现两份（图名、图号、编号都一样），只算一次，去掉了：${listSheets(B, 8)}`]); continue; }
    const verOf = ss => { const d = [...new Set(ss.map(s => [s.date, s.ver].filter(Boolean).join(' ')).filter(Boolean))]; return d.length ? d.sort().slice(-1)[0] : ''; }, va = verOf(A), vb = verOf(B);
    const rest = g.sheets.filter(s => !A.includes(s) && !B.includes(s));
    if (isNamed || pairs.some(p => p.da)) { // 新旧两版：默认用日期、版次新的那份（一样新就用后一份），等用户定
      const newer = va > vb ? 0 : 1, use = opt.pick === '0' ? 0 : opt.pick === '1' ? 1 : newer, gone = use ? A : B;
      ask = { type: 'version', group: g.key, use, chosen: opt.pick === '0' || opt.pick === '1', options: [[`第 1 份${va ? '（' + va + '）' : ''}`, A.length], [`第 2 份${vb ? '（' + vb + '）' : ''}`, B.length]],
        msg: `${g.label ? '「' + g.label + '」' : ''}有 ${pairs.length} 张图同图号、同图名出现两份，内容${pairs.some(p => p.da) ? '或日期版次' : ''}不一样，可能是新旧两版（${listSheets(A, 3)}）。不能两份都算` };
      drop.push(...gone); g.sheets = g.sheets.filter(s => !gone.includes(s)); }
    else { // 没写楼栋名、两套一样：看不出是两栋还是重复，两套都留着
      const near = s => { let bA = Infinity, bB = Infinity; for (const q of A) bA = Math.min(bA, rectGap(s.rect, q.rect)); for (const q of B) bB = Math.min(bB, rectGap(s.rect, q.rect)); return bA <= bB ? A : B; };
      const cm = []; for (const s of rest) { const twin = rest.some(q => q !== s && similarity(q, s) > 0.8); if (!twin && !s.plan && s.n > 15) cm.push(s); else near(s).push(s); }
      const g1 = { key: '#1', label: '第1套图', sheets: A }, g2 = { key: '#2', label: '第2套图', sheets: B }; common.push(...cm);
      const pk = opt.pick === '0' || opt.pick === '1' ? opt.pick : 'both';
      ask = { type: 'unsure', use: pk, chosen: !!opt.pick, options: [['只算第1套', A.length], ['只算第2套', B.length], ['是两栋，都算', A.length + B.length]],
        msg: `同样的图成套出现两份（${pairs.length} 张同图名同图号），图上没写楼栋名，看不出是两栋一样的楼，还是重复画了一遍` };
      groups.splice(groups.indexOf(g), 1, ...(pk === '0' ? [g1] : pk === '1' ? [g2] : [g1, g2])); if (pk !== 'both') drop.push(...(pk === '0' ? B : A)); }
    break; }
  const num = k => { const m = /^\d+/.exec(k); return m ? +m[0] : 1e6; }; groups.sort((a, b) => num(a.key) - num(b.key) || a.key.localeCompare(b.key));
  const multi = groups.length > 1;
  // 几张小图画在一个图框里、各写各的楼栋名：图框分不开，只能提醒
  for (const s of sheets) { const ks = new Set(); for (const t of s.titles) { const n = buildingNames(t, 'title'); if (n && n.length === 1) ks.add(n[0].no); } if (ks.size > 1) notes.push(['bad', `${sheetTag(s)} 一个图框里画了 ${[...ks].map(k => k + '号').join('、')} 几栋的图，没法按图框自动分开，请分开出图或单独核对这张`]); }
  // 位置、轴网两条图形依据
  if (multi) for (const g of groups) { g.kinds = mainKinds(g.sheets); const own = g.sheets.filter(s => { let bg = null, bd = Infinity; for (const o of groups) for (const q of o.sheets) if (q !== s) { const d = rectGap(s.rect, q.rect); if (d < bd) { bd = d; bg = o; } } return bg === g; }); g.apart = own.length / Math.max(1, g.sheets.length);
    const base = g.sheets.find(s => s.kinds.has('base') && s.axes.length >= 4) || g.sheets.find(s => s.plan && s.axes.length >= 4); g.axes = base ? base.axes.length : 0; }
  const fb = fileBuildings(opt.file || ''), found = new Set(groups.map(g => g.key.split('|')[0]).filter(k => /^\d+$|^[A-Z]$/.test(k)));
  if (fb.length > 1 && fb.some(n => found.has(n) || !found.size)) { const miss = fb.filter(n => !found.has(n)); if (miss.length && !(ask && ask.type === 'unsure' && groups.length >= fb.length)) notes.push(['bad', `文件名写的是 ${fb.join('、')} 号 ${fb.length} 栋，图里只认出 ${found.size ? [...found].join('、') + ' 号' : '一套图'}，缺 ${miss.join('、')} 号的图，或者图签没写楼栋名`]); }
  if (multi) notes.unshift(['ok', `这个文件里有 ${groups.length} 栋：${groups.map(g => `${g.label} ${g.sheets.length} 张图（${kindNames(g.kinds)}）`).join('；')}。依据：${groups.some(g => g.key[0] === '#') ? '图成套出现两份' : '图签写的楼栋名不同'}，各有一套图${groups.every(g => g.apart >= 0.7) ? '，位置分开' : ''}${groups.every(g => g.axes) ? '，各有一套轴网' : ''}。每栋单独算，最后相加`]);
  // 两栋的图像不像（像的话，算出来的量也应该差不多）
  const pairSim = []; for (let i = 0; i < groups.length; i++) for (let j = i + 1; j < groups.length; j++) { const qs = []; for (const a of groups[i].sheets) { const b = groups[j].sheets.filter(q => sameDrawing(a, q)).sort((x, y) => similarity(a, y) - similarity(a, x))[0]; if (b) qs.push({ a, b, q: similarity(a, b) }); }
    pairSim.push({ i, j, n: qs.length, cover: qs.length / Math.max(1, Math.min(groups[i].sheets.length, groups[j].sheets.length)), sim: qs.length ? qs.reduce((s, x) => s + x.q, 0) / qs.length : 0, diff: qs.filter(x => x.q < 0.95).sort((x, y) => x.q - y.q) }); }
  // 每个图元归哪一栋：看它自己的位置（块已经展开，不看块的插入点）；图框外的归最近的那张图
  let owner = null;
  const assign = () => { const of = rects.map(() => null); groups.forEach((g, k) => { for (const s of g.sheets) of[s.i] = k; }); for (const s of common) of[s.i] = s.only ? s.only.map(g => groups.indexOf(g)) : 'all'; for (const s of drop) of[s.i] = 'drop';
    owner = new Array(F.length); for (let n = 0; n < F.length; n++) { const p = ptOf(F[n]); if (!p) { owner[n] = 'all'; continue; } let i = sheetOf(p); if (i < 0) { let bd = Infinity; for (let k = 0; k < rects.length; k++) { const d = rectDist(rects[k], p); if (d < bd) { bd = d; i = k; } } } owner[n] = i < 0 ? 'all' : of[i]; } };
  const entitiesOf = k => { if (!owner) assign(); return F.filter((g, n) => { const o = owner[n]; return o === k || o === 'all' || (Array.isArray(o) && o.includes(k)); }).map(g => Object.assign({}, g)); };
  return { sheets, list: groups, multi, common, drop, notes, ask, pairSim, entitiesOf };
}
