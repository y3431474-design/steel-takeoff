// 核对页的数据：把图纸和清单放在一起对，一类构件一行。
// “图上数到的”只从原图重新数（轴号、柱脚编号、画出来的线、写出来的编号），不取清单里的数；没有这种独立依据的写“没法核对”，不打勾。
// 只能查漏项和重复：根数对上了，不等于截面、长度都对。
import { LIMIT, groundColumns, nid } from './cross-check.js';

const T = kg => kg >= 99500 ? `${Math.round(kg / 1000).toLocaleString()} 吨` : `${(kg / 1000).toFixed(1)} 吨`;
const M = mm => `${Math.round(mm / 1000).toLocaleString()} 米`;
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const isPt = p => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]);

// ---------- 清单里每一段线放进网格，用来查图上某条线有没有算 ----------
const CELL = 3000, TOL = 450;
function segIndex(rows) {
  const g = new Map(), put = (k, s) => { const a = g.get(k); if (a) a.push(s); else g.set(k, [s]); };
  for (const r of rows) for (const p of r.pieces || []) { if (!isPt(p.p0) || !isPt(p.p1)) continue;
    const L = near(p.p0, p.p1), n = Math.max(1, Math.ceil(L / CELL)), s = { a: p.p0, b: p.p1, L, r }, seen = new Set();
    for (let i = 0; i <= n; i++) { const x = p.p0[0] + (p.p1[0] - p.p0[0]) * i / n, y = p.p0[1] + (p.p1[1] - p.p0[1]) * i / n, k = Math.floor(x / CELL) + '|' + Math.floor(y / CELL); if (!seen.has(k)) { seen.add(k); put(k, s); } } }
  return g;
}
function segNear(g, p, dir) { // 这一点旁边、方向差不多的清单线；计入的优先
  let best = null; const cx = Math.floor(p[0] / CELL), cy = Math.floor(p[1] / CELL);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const s of g.get((cx + i) + '|' + (cy + j)) || []) {
    const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], L2 = dx * dx + dy * dy; if (!L2) continue;
    if (Math.abs(dx * dir[1] - dy * dir[0]) > 0.2 * Math.sqrt(L2)) continue;
    const t = Math.max(0, Math.min(1, ((p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * dy) / L2)), d = Math.hypot(p[0] - s.a[0] - t * dx, p[1] - s.a[1] - t * dy); if (d > TOL) continue;
    const lv = s.r.inc && s.r.st !== 'dup' ? 2 : s.r.st === 'dup' ? 1 : 0; if (!best || lv > best.lv || lv === best.lv && d < best.d) best = { lv, d, r: s.r }; if (lv === 2 && d < 60) return best; }
  return best;
}
// 图上一条线：分 8 段看各段有没有清单线盖着 → 盖住（计入）/ 写明重复不计 / 没有
function lineState(g, a, b) {
  const L = near(a, b), dir = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], c = [0, 0, 0]; const K = 8;
  for (let i = 0; i < K; i++) { const f = (i + 0.5) / K, h = segNear(g, [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], dir); c[h ? h.lv : 0]++; }
  return { L, inc: c[2] / K, dup: c[1] / K, out: c[0] / K };
}

// ---------- 刚架：平面图上那一排轴号，和写在轴线上的 GJ 编号，从原图重新数 ----------
const FID = /^[(（]?\s*((?:GJ|GJL|RF|KJ)-?\d+[a-zA-Z]?)\s*[)）]?$/i, AX = /^(?:\d{1,3}|[A-Z]{1,2})$/;
export function recountFrames(R) {
  const I = R.evidenceInput; if (!I) return null; const { F, titleOf, sheetOf } = I, byV = new Map(), ax = new Map();
  for (const t of R._texts || F.filter(g => g.kind === 'text')) { const s = (t.text || '').trim(), m = FID.exec(s);
    if (m) { const v = titleOf(t.p); if (!v || !/平面|布置/.test(v.text) || /立面|详图|剖面|大样|节点/.test(v.text)) continue; const k = v.text + '|' + sheetOf(t.p); (byV.get(k) || byV.set(k, { v, sh: sheetOf(t.p), ps: [] }).get(k)).ps.push({ p: t.p, id: nid(m[1]), h: t.h || 300 }); }
    else if (AX.test(s) && Math.abs(Math.sin(t.rot || 0)) < 0.05 + 1) { const sh = sheetOf(t.p); (ax.get(sh) || ax.set(sh, []).get(sh)).push({ s, p: t.p, h: t.h || 300, lay: t.layer || '' }); } }
  let best = null;
  for (const { v, sh, ps } of byV.values()) { if (ps.length < 3) continue;
    for (const d of [0, 1]) { // d=0：刚架沿 x 排（轴号在一条横线上）
      const o = 1 - d, xs = []; for (const q of ps.map(q => q.p[d]).sort((a, b) => a - b)) if (!xs.length || q - xs[xs.length - 1] > 1200) xs.push(q); if (xs.length < 3) continue;
      const lo = xs[0], hi = xs[xs.length - 1], rowsA = new Map();
      for (const a of ax.get(sh) || []) { if (a.p[d] < lo - 15000 || a.p[d] > hi + 15000) continue; const k = Math.round(a.p[o] / 800); for (const kk of [k]) (rowsA.get(kk) || rowsA.set(kk, []).get(kk)).push(a); }
      for (const l of rowsA.values()) { for (const fam of [/^\d/, /^[A-Z]/]) { const m = new Map(); for (const a of l) if (fam.test(a.s) && !m.has(a.s)) m.set(a.s, a); if (m.size < 5) continue;
          const A = [...m.values()].sort((a, b) => a.p[d] - b.p[d]), gaps = A.slice(1).map((a, i) => a.p[d] - A[i].p[d]).sort((a, b) => a - b), gp = gaps[gaps.length >> 1]; if (!(gp > 2500)) continue;
          // 轴号要真的按顺序排成一排（防止把柱脚编号、尺寸数字当成轴号）
          const val = s => /^\d/.test(s) ? +s : s.length * 26 + s.charCodeAt(s.length - 1) + (s.length > 1 ? s.charCodeAt(0) * 26 : 0), inc = A.slice(1).filter((a, i) => val(a.s) > val(A[i].s)).length, r = inc / (A.length - 1); if (r > 0.1 && r < 0.9) continue;
          const mk = A.map((a, i) => { const L = i ? a.p[d] - A[i - 1].p[d] : gp, Rr = i < A.length - 1 ? A[i + 1].p[d] - a.p[d] : gp, on = ps.filter(q => q.p[d] > a.p[d] - 0.5 * Math.min(L, 2 * gp) && q.p[d] <= a.p[d] + 0.5 * Math.min(Rr, 2 * gp)); return { ax: a.s, p: a.p, ids: [...new Set(on.map(q => q.id))], lp: on.map(q => q.p) }; });
          const hit = mk.filter(q => q.ids.length).length, sc = hit * 1000 + A.length; if (hit < 0.4 * A.length) continue; if (!best || sc > best.sc) best = { sc, view: v, sh, d, marks: mk, n: A.length, hit }; } } } }
  return best;
}

const inPlan = t => /平面|布置/.test(t) && !/立面|详图|剖面|大样|节点|荷载/.test(t);
const LINE = [ // [显示名, 图形统计里的类别（可几种）, 图名要求, 图名排除, 清单里的标准类]
  ['楼层、夹层钢梁', ['钢梁'], t => inPlan(t), /楼梯|梯段|^LT\d|梯\s*\S*平面|吊车|檩条|雨[棚篷蓬]|柱脚|锚栓|支撑平面|支撑.*屋面/, ['钢梁']],
  ['屋面水平支撑', ['水平支撑'], t => inPlan(t), null, ['支撑']],
  ['柱间支撑', ['柱间支撑'], t => /支撑/.test(t) && !/平面|详图|大样|节点/.test(t), null, ['支撑']],
  ['系杆', ['系杆'], () => true, /详图|大样|节点/, ['系杆']],
  ['屋面檩条', ['屋面檩条'], t => inPlan(t), /详图|大样|节点/, ['屋面檩条']],
  ['墙面檩条', ['墙面檩条'], t => /墙|立面/.test(t), /详图|大样|节点/, ['墙面檩条']],
];
// rows：清单；wOf：一行重量（含节点件）；stdOf：标准类；ev：两路统计；total：总重 kg
export function buildVerify({ rows, R, ev, wOf, stdOf, total, xc, partsKg = 0 }) {
  const out = [], kgBy = new Map(), inc = rows.filter(r => r.inc); for (const r of inc) { const k = stdOf(r); kgBy.set(k, (kgBy.get(k) || 0) + (wOf(r) || 0)); }
  const kg = ks => ks.reduce((a, k) => a + (kgBy.get(k) || 0), 0), g = segIndex(rows), used = new Set(), pick = (ks, f) => inc.filter(r => ks.includes(stdOf(r)) && (!f || f(r)));
  const add = o => { out.push(Object.assign({ marks: [], lines: [], rows: [], miss: 0 }, o)); return out[out.length - 1]; };
  // ① 刚架
  const N = Object.values(R.frameCnt || {}).reduce((a, b) => a + (b || 0), 0);
  if ((R.frameParts || []).length) { const fr = recountFrames(R), rs = inc.filter(r => r.frame && !r.wallCol), w = rs.reduce((a, r) => a + (wOf(r) || 0), 0);
    if (!fr) add({ k: '刚架', want: '', got: `${N} 榀`, lv: N ? 'skip' : 'bad', say: N ? '平面图上没找到成排的轴号，没法数一共该有几榀' : '画了刚架立面，平面图上却一榀都没数到', kg: w, miss: N ? 0 : total, rows: rs });
    else { const no = fr.marks.filter(m => !m.ids.length), d = fr.n - N, two = fr.marks.filter(m => m.ids.length > 1).length, okN = N >= fr.hit * 0.95 && no.length <= Math.max(2, 0.06 * fr.n);
      const lv = N < 0.6 * fr.n - 1 ? 'bad' : okN && N <= 1.15 * (fr.n + two) + 1 ? 'ok' : 'warn';
      add({ k: '刚架', want: `${fr.n} 根轴线`, got: `${N} 榀`, lv, kg: w, view: fr.view, sh: fr.sh, rows: rs, miss: lv === 'bad' ? total * (1 - N / fr.n) * 0.5 : 0,
        say: lv === 'ok' ? (d ? `数量差 ${Math.abs(d)}${no.length ? `，${no.map(m => m.ax).slice(0, 5).join('、')} 轴没写刚架编号` : two ? `，有 ${two} 根轴线分左右写了两种编号` : ''}` : '一根轴线一榀，对上了')
          : N > fr.n ? '比轴线多，可能同一榀数了两遍' : `有 ${no.length} 根轴线没对上刚架：${no.map(m => m.ax).slice(0, 10).join('、')}${no.length > 10 ? '…' : ''}`,
        how: '图上数：平面图那一排轴号有几个。清单：各种刚架的榀数加起来。', marks: fr.marks.map(m => ({ p: m.p, ok: m.ids.length > 0, t: m.ax + (m.ids.length ? ' ' + m.ids.join('/') : ' 没有') })) }); } }
  // ② 柱子
  { const c = xc?.items.find(i => i.name === '柱子对柱脚'), rs = pick(['钢柱'], r => !r.footDet && r.st !== 'info'), feet = R.baseFeet || [], w = kg(['钢柱']);
    if (!c) add({ k: '柱子', want: '', got: `${xc?.raw ? xc.raw.frameCols + xc.raw.planCols : ''} 根落地柱`, lv: 'skip', say: '图上没找到写了编号的柱脚图，没法数该有几根', kg: w, rows: rs });
    else { const v = feet.find(f => f.locations?.length)?.title, g0 = groundColumns(rows, R), bad = new Map();
      for (const f of feet) for (const u of f.locations || []) { const id = u.frame && nid(u.frame); if (u.axis && id && g0.per.has(id)) { const o = bad.get(u.axis) || bad.set(u.axis, { n: 0, c: g0.per.get(id).filter(x => !x.only || x.only.includes(String(u.axis))).length }).get(u.axis); o.n++; } }
      add({ k: '柱子', want: `${c.want} 个柱脚`, got: `${c.got} 根落地柱`, lv: c.lv === 'miss' ? 'warn' : c.lv, miss: c.lv === 'warn' && c.want > c.got ? c.kg || 0 : c.lv === 'bad' ? c.kg : 0, kg: w, view: v, rows: rs,
        say: c.lv === 'ok' ? (c.want === c.got ? '一个柱脚一根柱，对上了' : `差 ${Math.abs(c.want - c.got)}，在 3% 以内`) : c.msg.replace(/^柱脚 \d+ 个，/, ''),
        how: '图上数：柱脚图上写了编号的柱脚。清单：从基础顶面立起来的柱子（上柱、楼层以上的柱不算第二根）。',
        marks: feet.flatMap(f => (f.locations || []).map(u => { const o = bad.get(u.axis); return { p: u.p, ok: !(c.lv !== 'ok' && o && o.n > o.c), t: f.id }; })) }); } }
  // ③ 吊车梁：平面上写的编号数、轴线分出来的跨数，两边各数一遍
  { const cs = (ev?.checks || []).filter(c => c.k === '吊车梁跨数'), rs = pick(['吊车梁'], r => r.pieces?.length), n = rs.reduce((a, r) => a + (r.n || 0), 0), w = kg(['吊车梁']);
    if (w > 0 || cs.length) { const seen = new Set(), use = cs.filter(c => { const k = c.text + '|' + c.ids; if (seen.has(k)) return false; seen.add(k); return true; }), tx = use.reduce((a, c) => a + (c.text || 0), 0), ge = use.reduce((a, c) => a + (c.geo || 0), 0), w0 = Math.abs(ge - n) < Math.abs(tx - n) ? ge : tx, ok = w0 && Math.abs(w0 - n) <= Math.max(1, 0.02 * w0);
      const vs = (ev?.views || []).filter(v => v.k === '吊车梁' && v.lines?.length);
      add({ k: '吊车梁', want: w0 ? `${w0} 跨` : '', got: `${n} 根`, lv: !w0 ? 'skip' : ok ? 'ok' : 'warn', kg: w, miss: !w0 || ok || n >= w0 ? 0 : (w0 - n) / Math.max(1, n) * w, rows: rs, view: vs[0]?.title, sh: vs[0]?.sh,
        say: !w0 ? '图上没数出跨数，没法核对' : ok ? (tx === ge ? '写的编号、画的跨数、清单根数三个都一样' : `写了 ${tx} 个编号，轴线分出 ${ge} 跨`) : `图上写了 ${tx} 个编号，轴线分出 ${ge} 跨，和清单差 ${Math.abs(w0 - n)} 根`,
        how: '图上数：吊车梁平面图上写的编号，和轴线把吊车梁分成的跨数。', lines: vs.flatMap(v => v.lines.map(l => ({ a: l.a, b: l.b, st: 'inc' }))) }); } }
  // ④ 按线核对：图上这一类的线，清单里有没有盖住
  for (const [name, ks, want, no, std] of LINE) { const vs = (ev?.views || []).filter(v => ks.includes(v.k) && v.lines?.length && want(v.view) && !(no && no.test(v.view))), w = kg(std.length === 1 && std[0] === '支撑' ? [] : std);
    const wk = std[0] === '支撑' ? inc.filter(r => stdOf(r) === '支撑' && (name === '柱间支撑') === !/平面|屋面/.test(r.grp || '')).reduce((a, r) => a + (wOf(r) || 0), 0) : name === '楼层、夹层钢梁' ? pick(['钢梁'], r => !r.frame).reduce((a, r) => a + (wOf(r) || 0), 0) : w;
    let L = 0, cov = 0, dup = 0, nn = 0, no0 = 0; const lines = [], per = [];
    for (const v of vs) { let l0 = 0, o0 = 0, c0 = 0; for (const q of v.lines) { const s = lineState(g, q.a, q.b), st = s.out > 0.5 ? 'out' : s.dup > s.inc ? 'dup' : 'inc'; l0 += s.L; o0 += s.L * s.out; c0 += s.L * s.inc; dup += s.L * s.dup; nn++; if (st === 'out') no0++; lines.push({ a: q.a, b: q.b, st }); }
      L += l0; cov += c0; per.push({ view: v.view, title: v.title, sh: v.sh, n: v.lines.length, L: l0, out: o0, cov: c0 }); }
    const rs = pick(std, r => vs.some(v => v.view === r.grp)); rs.forEach(r => used.add(r.key));
    if (!vs.length) { if (wk > 0) add({ k: name, want: '', got: T(wk), lv: 'skip', say: '图上没有单独的图层或线，没法重新数', kg: wk, rows: pick(std, r => name !== '楼层、夹层钢梁' || !r.frame) }); continue; }
    const out0 = L - cov - dup, f = L ? out0 / L : 0, bad = per.filter(p => p.out > 0.08 * p.L && p.out > 3000).sort((a, b) => b.out - a.out), lv = f <= 0.05 && !bad.some(p => p.out > 0.3 * p.L && p.n > 5) ? 'ok' : 'warn';
    add({ k: name, want: `${nn} 段，共 ${M(L)}`, got: `盖住 ${M(cov + dup)}`, lv, kg: wk, miss: lv === 'ok' ? 0 : wk * (L ? out0 / Math.max(1, cov) : 0), rows: rs, lines, per, view: (bad[0] || per.slice().sort((a, b) => b.L - a.L)[0])?.title, sh: (bad[0] || per[0])?.sh,
      say: lv === 'ok' ? `图上画的线，清单里 ${Math.min(100, Math.round((1 - f) * 100))}% 都有` : `${M(out0)} 没在清单里${bad.length ? `，主要在「${bad[0].view}」${bad[1] ? `、「${bad[1].view}」` : ''}` : ''}`,
      how: '图上数：把这类构件的线从原图重新找一遍。清单：每一行都记着它对应图上哪条线，盖得住就算对上。' }); }
  // ⑤ 隅撑：图上画的短线，一处记一根还是两根按清单，只看每一处有没有算到
  { const w = kg(['隅撑']), vs = (ev?.views || []).filter(v => v.k === '隅撑' && v.lines?.length && /平面|布置|立面/.test(v.view) && !/详图|大样|节点|剖面/.test(v.view));
    if (w > 0 || vs.length) { let n = 0, o = 0; const lines = [], per = new Map(); for (const v of vs) for (const q of v.lines) { const s = lineState(g, q.a, q.b), st = s.out > 0.5 ? 'out' : s.dup > s.inc ? 'dup' : 'inc'; n++; if (st === 'out') { o++; per.set(v.view, (per.get(v.view) || 0) + 1); } lines.push({ a: q.a, b: q.b, st }); }
      const rs = pick(['隅撑']), top = [...per].sort((a, b) => b[1] - a[1])[0], ok = n && o <= Math.max(2, 0.05 * n);
      add({ k: '隅撑', want: n ? `${n} 处` : '', got: n ? `${n - o} 处` : T(w), lv: !n ? 'skip' : ok ? 'ok' : 'warn', kg: w, miss: ok || !n ? 0 : w * o / Math.max(1, n - o), rows: rs, lines, view: vs.sort((a, b) => b.lines.length - a.lines.length)[0]?.title, sh: vs[0]?.sh,
        say: !n ? '图上没画隅撑线，根数是按檩条和说明推的' : ok ? '图上画的每一处，清单里都有' : `${o} 处没在清单里，主要在「${top[0]}」`, how: '图上数：隅撑图层上的短线有几处。清单：每一处按图或说明算一根或两根。' }); } }
  // ⑥ 其余：图上没有第二处可以对，照实写
  const done = new Set(['钢柱', '吊车梁', '系杆', '屋面檩条', '墙面檩条', '支撑', '隅撑']), WHY = { 地脚锚栓: '根数 = 柱脚数 × 每个柱脚的孔数，柱脚对上了它就对上了，没有第二处可数', 拉条及折件: '按檩条跨数和说明推算', 钢梯及踏板: '楼梯是按平面、剖面尺寸算的，没有第二处可数', 吊车走道板: '图上一般只写做法，长度跟着吊车梁走', 走道边梁及收边: '图上一般只写做法，长度跟着吊车梁走' };
  const rest = [...kgBy].filter(([k, v]) => !done.has(k) && v > 0).map(([k, v]) => [k, k === '钢梁' ? inc.filter(r => stdOf(r) === '钢梁' && !r.frame && !used.has(r.key)).reduce((a, r) => a + (wOf(r) || 0), 0) : v]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
  let sm = 0; const smR = []; for (const [k, v] of rest) { if (v < 0.005 * total) { sm += v; smR.push(k); continue; }
    add({ k: k === '钢梁' ? '其他钢梁' : k, want: '', got: T(v), lv: 'skip', kg: v, say: WHY[k] || '图上没有第二处可以对', rows: inc.filter(r => stdOf(r) === k && !(k === '钢梁' && (r.frame || used.has(r.key)))) }); }
  if (partsKg > 0) add({ k: '连接板、加劲肋等小件', want: '', got: T(partsKg), lv: 'skip', kg: partsKg, say: '多数按详图或重量比例估，图上数不出总块数' });
  if (sm > 0) add({ k: `其余小项（${smR.slice(0, 4).join('、')}${smR.length > 4 ? '等' : ''}）`, want: '', got: T(sm), lv: 'skip', kg: sm, say: '单项不到总重的 0.5%，没有单独核对' });
  // 结论
  const missKg = out.reduce((a, o) => a + (o.lv === 'warn' || o.lv === 'bad' ? o.miss || 0 : 0), 0); for (const o of out) if (o.lv === 'warn' && o.miss > LIMIT * total) o.lv = 'bad';
  const okKg = out.reduce((a, o) => a + (o.lv === 'ok' ? o.kg : 0), 0), skKg = out.reduce((a, o) => a + (o.lv === 'skip' ? o.kg : 0), 0), bad = out.filter(o => o.lv === 'bad'), warn = out.filter(o => o.lv === 'warn');
  const lv = bad.length || missKg > LIMIT * total ? 'bad' : warn.length ? 'warn' : 'ok';
  return { items: out, lv, missKg, okKg, skKg, total, head: lv === 'bad' ? '总量不能用' : lv === 'warn' ? `没发现大漏项，有 ${warn.length} 处请看一眼` : '没发现漏项', why: (bad.length ? bad : warn).map(o => `${o.k}：${o.say}`) };
}
export { T as tons };
