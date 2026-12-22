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
  const L = near(a, b), dir = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], c = [0, 0, 0], K = Math.min(240, Math.max(8, Math.ceil(L / 1000))), runs = []; let rr = null;
  for (let i = 0; i < K; i++) { const f = (i + 0.5) / K, h = segNear(g, [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], dir); const v = h ? h.lv : 0; c[v]++; if (h && !rr) rr = h.r.key; const q = runs[runs.length - 1]; if (q && q[2] === v) q[1] = (i + 1) / K; else runs.push([i / K, (i + 1) / K, v, h?.r.key || null]); }
  return { L, inc: c[2] / K, dup: c[1] / K, out: c[0] / K, r: rr, runs };
}

// ---------- 刚架：平面图上那一排轴号，和写在轴线上的 GJ 编号，从原图重新数 ----------
const FID = /^[(（]?\s*((?:GJ|GJL|RF|KJ)-?\d+[a-zA-Z]?)\s*[)）]?$/i, AX = /^(?:\d{1,3}|[A-Z]{1,2})$/;
// 轴号要真的按顺序排成一排（防止把柱脚编号、尺寸数字当成轴号）
const axVal = s => /^\d/.test(s) ? +s : s.length * 26 + s.charCodeAt(s.length - 1) + (s.length > 1 ? s.charCodeAt(0) * 26 : 0);
// 一张图框里所有成排的轴号：d=0 横着排（管左右范围），d=1 竖着排（管上下范围）；并排几张图的轴号断开成几段
function axisRuns(R) {
  const I = R.evidenceInput; if (!I) return new Map(); if (R._axisRuns) return R._axisRuns; const by = new Map(), out = new Map();
  for (const t of I.F) { if (t.kind !== 'text') continue; const s = (t.text || '').trim(); if (!AX.test(s)) continue; const sh = I.sheetOf(t.p); (by.get(sh) || by.set(sh, []).get(sh)).push({ s, p: t.p }); }
  for (const [sh, l] of by) { const runs = []; out.set(sh, runs);
    for (const d of [0, 1]) { const o = 1 - d, rowsA = new Map(); for (const a of l) { const k = Math.round(a.p[o] / 800); (rowsA.get(k) || rowsA.set(k, []).get(k)).push(a); }
      for (const row of rowsA.values()) for (const fam of [/^\d/, /^[A-Z]/]) { const c = row.filter(a => fam.test(a.s)).sort((a, b) => a.p[d] - b.p[d]); let cur = [];
        const flush = () => { const A = cur; cur = []; if (A.length < 2) return; const gaps = A.slice(1).map((a, i) => a.p[d] - A[i].p[d]).sort((a, b) => a - b), gp = gaps[gaps.length >> 1], r = A.slice(1).filter((a, i) => axVal(a.s) > axVal(A[i].s)).length / (A.length - 1); if (!(gp > 2500) || r > 0.1 && r < 0.9) return; runs.push({ d, o: A[0].p[o], lo: A[0].p[d], hi: A[A.length - 1].p[d], gp, A }); };
        for (const a of c) { const q = cur[cur.length - 1]; if (q && (a.p[d] - q.p[d] > 45000 || cur.some(x => x.s === a.s))) flush(); else if (q && a.p[d] - q.p[d] < 300) continue; cur.push(a); } flush(); } } }
  Object.defineProperty(R, '_axisRuns', { value: out, enumerable: false }); return out;
}
// 一张图的范围：离图名最近的那排轴号管左右，旁边那排管上下（平面图）。放大画的节点详图在这个范围外面，不参加数数
function viewBox(R, title, sh, plan) {
  const T = title?.p, runs = axisRuns(R).get(sh) || []; if (!T) return null; const len = r => r.hi - r.lo;
  const h = runs.filter(r => r.d === 0 && T[0] > r.lo - 0.3 * len(r) - 8000 && T[0] < r.hi + 0.3 * len(r) + 8000 && Math.abs(r.o - T[1]) < 90000).sort((a, b) => Math.abs(a.o - T[1]) - Math.abs(b.o - T[1]))[0]; if (!h) return null;
  const v = plan ? runs.filter(r => r.d === 1 && r.o > h.lo - 40000 && r.o < h.hi + 40000 && r.hi > T[1] - 5000 && r.lo < h.o + 90000 && Math.min(Math.abs(r.lo - h.o), Math.abs(r.hi - h.o)) < 60000).sort((a, b) => Math.min(Math.abs(a.o - h.lo), Math.abs(a.o - h.hi)) - Math.min(Math.abs(b.o - h.lo), Math.abs(b.o - h.hi)))[0] : null;
  return { x0: h.lo - 3000, x1: h.hi + 3000, y0: v ? v.lo - 3000 : -Infinity, y1: v ? v.hi + 3000 : Infinity };
}
export function recountFrames(R) {
  const I = R.evidenceInput; if (!I) return null; const { F, titleOf, sheetOf } = I, byV = new Map(), all = new Map();
  for (const t of F) { if (t.kind !== 'text') continue; const m = FID.exec((t.text || '').trim()); if (!m) continue; const v = titleOf(t.p); if (!v || !/平面|布置/.test(v.text) || /立面|详图|剖面|大样|节点/.test(v.text)) continue;
    const sh = sheetOf(t.p), k = v.text + '|' + sh; (byV.get(k) || byV.set(k, { v, sh, ps: [] }).get(k)).ps.push({ p: t.p, id: nid(m[1]) }); }
  let best = null; const runs = axisRuns(R);
  for (const [k, { v, sh, ps }] of byV) { if (ps.length < 3) continue; let vb = null;
    for (const r of runs.get(sh) || []) { if (r.A.length < 5) continue; const d = r.d, xs = []; for (const q of ps.map(q => q.p[d]).sort((a, b) => a - b)) if (!xs.length || q - xs[xs.length - 1] > 1200) xs.push(q); if (xs.length < 3 || r.hi < xs[0] || r.lo > xs[xs.length - 1]) continue;
      const A = r.A, gp = r.gp, mk = A.map((a, i) => { const L = i ? a.p[d] - A[i - 1].p[d] : gp, Rr = i < A.length - 1 ? A[i + 1].p[d] - a.p[d] : gp, on = ps.filter(q => q.p[d] > a.p[d] - 0.5 * Math.min(L, 2 * gp) && q.p[d] <= a.p[d] + 0.5 * Math.min(Rr, 2 * gp)); return { ax: a.s, p: a.p, ids: [...new Set(on.map(q => q.id))] }; });
      const hit = mk.filter(q => q.ids.length).length; if (hit < 0.4 * A.length) continue; const sc = hit * 1000 + A.length, o = { sc, view: v, sh, d, marks: mk, n: A.length, hit }; if (!vb || sc > vb.sc) vb = o; }
    if (vb) { all.set(k, vb); if (!best || vb.sc > best.sc) best = vb; } }
  if (best) best.all = all; return best;
}

// 剖切、坡向箭头：三条短线首尾相接成小三角，加上连着三角的那根杆，不是构件
function arrows(lines) {
  const K = p => Math.round(p[0] / 5) + '|' + Math.round(p[1] / 5), at = new Map(), S3 = lines.filter(l => near(l.a, l.b) < 1800), out = new Set();
  for (const l of S3) for (const p of [l.a, l.b]) (at.get(K(p)) || at.set(K(p), []).get(K(p))).push(l);
  const ends = []; for (const l of S3) { if (out.has(l)) continue; const A = K(l.a), B = K(l.b); for (const m of at.get(B) || []) { if (m === l) continue; const C = K(m.a) === B ? K(m.b) : K(m.a), n = (at.get(C) || []).find(x => x !== l && x !== m && (K(x.a) === A || K(x.b) === A)); if (n && C !== A) { [l, m, n].forEach(x => out.add(x)); ends.push(l.a, l.b, m.a, m.b, [(l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2], [(m.a[0] + m.b[0]) / 2, (m.a[1] + m.b[1]) / 2], [(n.a[0] + n.b[0]) / 2, (n.a[1] + n.b[1]) / 2]); break; } } }
  if (ends.length) for (const l of lines) if (!out.has(l) && ends.some(p => near(p, l.a) < 30 || near(p, l.b) < 30) && near(l.a, l.b) < 6000) out.add(l);
  return out;
}
// 一条长线有的地方盖住、有的地方没盖住：拆成几段画，红的只画没盖住的那一段（零头不到 1.5 米的并到旁边）
function pieces(q, s) {
  const whole = [{ a: q.a, b: q.b, st: s.out > 0.5 ? 'out' : s.dup > s.inc ? 'dup' : 'inc', r: s.r }]; if (s.L < 6000 || s.runs.length < 2) return whole;
  const at = t => [q.a[0] + (q.b[0] - q.a[0]) * t, q.a[1] + (q.b[1] - q.a[1]) * t], l = []; for (const [t0, t1, v, r] of s.runs) { const k = l[l.length - 1]; if (k && ((t1 - t0) * s.L < 1500 || k.v === v)) { k.t1 = t1; continue; } if (k && (k.t1 - k.t0) * s.L < 1500) { k.t1 = t1; k.v = v; k.r = r; continue; } l.push({ t0, t1, v, r }); }
  return l.length < 2 ? whole : l.map(k => ({ a: at(k.t0), b: at(k.t1), st: ['out', 'dup', 'inc'][k.v], r: k.r }));
}
const inPlan = t => /平面|布置/.test(t) && !/立面|详图|剖面|大样|节点|荷载|墙架|墙面/.test(t) && !/^\s*(?:GJ|KJ|RF|GWJ)-?\d/i.test(t);
// 放大画的节点详图：旁边的尺寸标注写的数和画的长度对不上（放大了 1.8 倍以上），这种线不参加数数
function detailAt(R) {
  if (R._detAt) return R._detAt; const g = new Map(), C = 4000; for (const f of R.evidenceInput?.F || []) if (f.kind === 'dim' && f.k > 0 && isPt(f.p)) { const k = Math.floor(f.p[0] / C) + '|' + Math.floor(f.p[1] / C); (g.get(k) || g.set(k, []).get(k)).push(f); }
  const fn = p => { const cx = Math.floor(p[0] / C), cy = Math.floor(p[1] / C), l = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const f of g.get((cx + i) + '|' + (cy + j)) || []) l.push([near(f.p, p), f.k]); if (l.length < 2) return false; l.sort((a, b) => a[0] - b[0]); const n = l.slice(0, 5); return n.filter(x => x[1] > 1.8).length > 0.6 * n.length; };
  Object.defineProperty(R, '_detAt', { value: fn, enumerable: false }); return fn;
}
// 把没对上的线按挨着的分成一堆一堆，每一堆判断是不是另外两种情况：
//   detail：放大的节点详图（旁边写的是螺栓、板厚、孔径，没有构件编号）；same：同一层又画了一遍（楼板配筋图），平移过去能整个落在清单里那几根梁上，而且自己没写编号
const DET = /^(?:\d*-?\d*M\d{2}|[-–—]\s*\d+\s*[xX×*]|PL\s*\d|孔|hf|\d+厚|t\s*=|加劲|垫板|焊|坡口|双螺母)/, MID = /^[(（]?(?:G?[A-Z]?K?[LC]|G?[A-Z]{0,3}L|XG|SC|ZC|GXG|CG|YC|LT|QL|[A-Z]?QL)[A-Z]{0,2}-?\d/;
function textGrid(R) { if (R._txGrid) return R._txGrid; const C = 4000, g = new Map(); for (const t of R.evidenceInput?.F || []) { if (t.kind !== 'text' || !t.text) continue; const s = t.text.trim(), k = DET.test(s) ? 'd' : MID.test(s) ? 'm' : null; if (!k) continue; const q = Math.floor(t.p[0] / C) + '|' + Math.floor(t.p[1] / C); (g.get(q) || g.set(q, []).get(q)).push({ p: t.p, k, s }); }
  const fn = (b, k) => { const l = []; for (let i = Math.floor(b[0] / C); i <= Math.floor(b[2] / C); i++) for (let j = Math.floor(b[1] / C); j <= Math.floor(b[3] / C); j++) for (const t of g.get(i + '|' + j) || []) if (t.k === k && t.p[0] >= b[0] && t.p[0] <= b[2] && t.p[1] >= b[1] && t.p[1] <= b[3]) l.push(t); return l; };
  Object.defineProperty(R, '_txGrid', { value: fn, enumerable: false }); return fn; }
function clusters(lines, gap = 1200) { // 端点或线身相距 gap 以内算挨着
  const C = 3000, g = new Map(), par = lines.map((_, i) => i), f = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
  lines.forEach((l, i) => { const L = near(l.a, l.b), n = Math.max(1, Math.ceil(L / 900)); for (let k = 0; k <= n; k++) { const x = l.a[0] + (l.b[0] - l.a[0]) * k / n, y = l.a[1] + (l.b[1] - l.a[1]) * k / n, cx = Math.floor(x / C), cy = Math.floor(y / C); for (let u = -1; u <= 1; u++) for (let w = -1; w <= 1; w++) for (const q of g.get((cx + u) + '|' + (cy + w)) || []) if (f(q.i) !== f(i) && Math.hypot(q.x - x, q.y - y) < gap) par[f(q.i)] = f(i); const key = cx + '|' + cy; (g.get(key) || g.set(key, []).get(key)).push({ x, y, i }); } });
  const by = new Map(); lines.forEach((l, i) => { const k = f(i); (by.get(k) || by.set(k, []).get(k)).push(l); }); return [...by.values()]; }
// “详钢架立面图”“详见GJ-1”这种引注：写在线旁边，表示这根在那张图里画、在那张图里算
function seeTexts(R) { if (R._see) return R._see; const l = []; for (const t of R.evidenceInput?.F || []) { const s = (t.kind === 'text' && t.text || '').replace(/\s/g, ''); if (s.length <= 16 && /^(?:另?详见?|见)[^，。；]*(?:立面|剖面|钢架|刚架|框架|GJ)[^，。；]*$/.test(s)) l.push({ p: t.p, s }); } Object.defineProperty(R, '_see', { value: l, enumerable: false }); return l; }
const boxOf = (ls, m = 0) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const l of ls) for (const p of [l.a, l.b]) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); } return [b[0] - m, b[1] - m, b[2] + m, b[3] + m]; };
// 平移：红的一堆里每条线去找一样长、一样方向的清单线，看哪个平移量得票最多
function shiftTo(g, ls, pool, min = 0) { // min：给了就不要求整堆都对上，挑对上线最多的那个平移，至少 min 条
  let best = null; const votes = new Map(), hz = l => Math.abs(l.a[0] - l.b[0]) > Math.abs(l.a[1] - l.b[1]), mid = l => [(l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2], P = pool.map(l => ({ L: near(l.a, l.b), h: hz(l), m: mid(l) })); const smp = ls.slice().sort((a, b) => near(b.a, b.b) - near(a.a, a.b)).slice(0, 60);
  for (const l of smp) { const L = near(l.a, l.b), h = hz(l), m = mid(l); for (const q of P) if (q.h === h && Math.abs(q.L - L) < 60) { const X = q.m[0] - m[0], Y = q.m[1] - m[1], k = Math.round(X / 200) + '|' + Math.round(Y / 200), o = votes.get(k) || votes.set(k, { n: 0, x: 0, y: 0 }).get(k); o.n++; o.x += X; o.y += Y; } }
  for (const o of [...votes.values()].filter(o => o.n >= Math.min(min || 3, 3, smp.length)).sort((a, b) => b.n - a.n).slice(0, min ? 8 : 4)) { const dx = o.x / o.n, dy = o.y / o.n; if (Math.hypot(dx, dy) < 1000) continue; let T = 0, c = 0; const mv = p => [p[0] + dx, p[1] + dy], st = ls.map(l => { const s = lineState(g, mv(l.a), mv(l.b)); T += s.L; c += s.L * s.inc; return s.inc >= 0.5; }); if (min) { if (st.filter(Boolean).length >= Math.max(min, best ? best.n + 1 : 0)) best = { st, n: st.filter(Boolean).length }; } else if (c > 0.7 * T) return st; }
  return best && best.st; }
const floorKey = t => String(t || '').replace(/[\s（）()]/g, '').replace(/结构|钢结构|钢梁|梁|楼板|板|配筋|平面|布置|图|钢/g, '');
function sortOut(R, g, lines, pool, beam, byNo, far = []) { // → {detail:Set, same:Set, byNo:Map(线→清单行)}
  const detail = new Set(), same = new Set(), else_ = new Set(), rest = [], no = new Map(), tx = textGrid(R), out = lines.filter(l => l.st === 'out'); if (!out.length) return { detail, same, else_, no };
  const slope = (R.evidenceInput?.F || []).filter(t => t.kind === 'text' && /^\s*i?\s*(?:≤|<|＜|%%?p)?\s*=?\s*1\s*[:：]\s*\d(?:\.\d+)?\s*$/i.test(t.text || '') && /i|≤|<|＜/.test(t.text)).map(t => t.p);
  const see = beam ? seeTexts(R) : []; if (see.length) for (const l of out) { const L = near(l.a, l.b), u = [(l.b[0] - l.a[0]) / L, (l.b[1] - l.a[1]) / L]; const t = L > 1500 && see.find(t => { const dx = t.p[0] - l.a[0], dy = t.p[1] - l.a[1], q = dx * u[0] + dy * u[1]; return q > -0.1 * L && q < 0.9 * L && Math.abs(dx * u[1] - dy * u[0]) < 900; }); if (t) { l.see = t.s; else_.add(l); } }
  for (const c of clusters(out.filter(l => !else_.has(l)))) { const b = boxOf(c, 900), idT = tx(b, 'm'), ids = idT.length, dw = tx(boxOf(c, 2500), 'd').length;
    // 清单里按编号 × 详图算、没有记图上位置的（如门形柱间支撑）：这一堆旁边写的就是这个编号
    if (b[2] - b[0] < 16000 && b[3] - b[1] < 16000) { const hit = tx(boxOf(c, 1800), 'm').map(t => byNo.get(nid(t.s.replace(/[()（）]/g, '')))).find(Boolean); if (hit) { c.forEach(l => no.set(l, hit)); continue; } }
    // 实际宽度画成双线的（一对一对平行、隔 60~800mm）是放大详图，布置图上的梁是单线（25 套图上：真的梁网这一项都是 0，详图都在 0.25 以上）
    const pr = c.length >= 5 || c.length >= 2 && !ids && b[2] - b[0] < 9000 && b[3] - b[1] < 9000 ? c.filter(l => { const L = near(l.a, l.b); if (L > 9000 || L < 300) return false; const u = [(l.b[0] - l.a[0]) / L, (l.b[1] - l.a[1]) / L], m = [(l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2]; return c.some(q => { if (q === l) return false; const M = near(q.a, q.b) || 1; if (Math.abs(u[0] * (q.b[1] - q.a[1]) - u[1] * (q.b[0] - q.a[0])) > 0.05 * M) return false; const dx = (q.a[0] + q.b[0]) / 2 - m[0], dy = (q.a[1] + q.b[1]) / 2 - m[1], h = Math.abs(dx * u[1] - dy * u[0]), t = Math.abs(dx * u[0] + dy * u[1]); return h > 60 && h < 800 && t < 0.5 * (L + M) * 0.8; }); }).length : 0;
    // 旁边写着“i≤1:3”这种坡度的，是梁变高、变截面的放大详图
    if (!ids && b[2] - b[0] < 16000 && b[3] - b[1] < 16000 && slope.some(p => p[0] > b[0] && p[0] < b[2] && p[1] > b[1] && p[1] < b[3])) { c.forEach(l => detail.add(l)); continue; }
    if (dw >= 2 && dw > ids || pr > (c.length >= 5 ? 0.2 : 0.6) * c.length && ids < 0.1 * c.length) { c.forEach(l => detail.add(l)); continue; }
    if (beam && ids < 0.15 * c.length) { const st = c.length >= 4 ? shiftTo(g, c, pool) : null; if (st) c.forEach((l, i) => { if (st[i]) same.add(l); }); else rest.push(...c); } }
  // 整张图上自己写了编号的梁几乎没有（如屋面结构平面图上带出来的下层梁）：拿别的图已经算进清单的梁去对，对得上就是同一批梁的衬底。
  //   几块下层屋面可能来自几张图，所以一批一批地平移着对；剩下的如果和某一张图的梁根数、长度一一对得上（图转了 90° 的情况），也算同一批
  if (beam && far.length && rest.length >= 4) { let left = rest.slice(); for (let k = 0; k < 6 && left.length; k++) { const st = shiftTo(g, left, far, k ? 2 : 4); if (!st) break; left = left.filter((l, i) => { if (st[i]) else_.add(l); return !st[i]; }); }
    if (left.length >= 4) { const by = new Map(); for (const q of far) (by.get(q.grp) || by.set(q.grp, []).get(q.grp)).push(near(q.a, q.b)); for (const ls of by.values()) { if (ls.length > 1.5 * left.length) continue; const fr = ls.slice().sort((a, b) => a - b), hit = left.filter(l => { const L = near(l.a, l.b), i = fr.findIndex(x => Math.abs(x - L) < 0.04 * L); if (i < 0) return false; fr.splice(i, 1); return true; }); if (hit.length >= 0.8 * left.length && hit.length >= 0.8 * ls.length) { hit.forEach(l => else_.add(l)); break; } } } }
  return { detail, same, else_, no };
}
// 只留这张图本身范围里的线：放大的节点详图、没有成排轴号的典型做法图不数；清单里已经用了这张图的，范围放宽到把清单的线都包进来
function trim(R, g, v, plan, inList) {
  const b = viewBox(R, v.title, v.sh, plan), cov = l => lineState(g, l.a, l.b).inc >= 0.5; if (!b) return inList ? v.lines : null;
  const det = detailAt(R), ins = l => { const x = (l.a[0] + l.b[0]) / 2, y = (l.a[1] + l.b[1]) / 2; return !det([x, y]) && x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1; }, sum = f => v.lines.filter(f).reduce((a, l) => a + near(l.a, l.b), 0), c0 = sum(cov), c1 = sum(l => cov(l) && !ins(l));
  return c1 > 0.3 * c0 && c0 > 0 ? v.lines : v.lines.filter(l => ins(l) || cov(l));
}
// 图上画了、旁边没写编号的线：按同一张图里挨着它、和它平行的同类构件给出推算规格。只给建议，用户在核对页点了“补上”才计入
//   顺着同一条直线接着的那根最像；其次是平行、长短差不多、离得近的（短梁不照抄旁边的大框架梁）
function suggest(views, rows, stds, stdOf) {
  const out = new Map(); let kg = 0, n = 0, L = 0; for (const v of views) { const red = v.lines.filter(l => l.st === 'out' && near(l.a, l.b) >= 800), sum = st => v.lines.filter(l => l.st === st).reduce((a, l) => a + near(l.a, l.b), 0); if (!red.length || sum('dup') > sum('inc') || sum('out') > 0.6 * sum('inc')) continue;
    const ps = []; for (const r of rows) if (r.inc && r.grp === v.name && !r.frame && !r.vfill && stds.includes(stdOf(r)) && r.spec?.wPerM > 0 && r.id !== '未注明') for (const p of r.pieces || []) if (isPt(p.p0) && isPt(p.p1)) ps.push({ r, a: p.p0, b: p.p1, L: near(p.p0, p.p1) }); if (!ps.length) continue;
    for (const l of red) { const len = near(l.a, l.b), u = [(l.b[0] - l.a[0]) / len, (l.b[1] - l.a[1]) / len], m = [(l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2]; let b = null;
      for (const p of ps) { if (p.L < 1 || Math.abs(u[0] * (p.b[1] - p.a[1]) - u[1] * (p.b[0] - p.a[0])) > 0.05 * p.L) continue; const dx = (p.a[0] + p.b[0]) / 2 - m[0], dy = (p.a[1] + p.b[1]) / 2 - m[1], h = Math.abs(dx * u[1] - dy * u[0]), t = Math.max(0, Math.abs(dx * u[0] + dy * u[1]) - (len + p.L) / 2); if (h > 25000 || t > 25000) continue;
        const col = h < 250 && t < 1200, sc = h + t + (col ? -1e6 : 20000 * Math.min(2, Math.abs(Math.log(p.L / len)))); if (!b || sc < b.sc) b = { sc, p, col }; }
      if (!b) continue; const r = b.p.r, k = v.name + '|' + r.id + '|' + r.spec.text + '|' + Math.round(len / 50), o = out.get(k) || out.set(k, { grp: v.name, from: r, len: Math.round(len), n: 0, pieces: [], col: 0 }).get(k); o.n++; o.col += b.col ? 1 : 0; o.pieces.push({ p0: l.a, p1: l.b, len, sheet: v.sh }); kg += len / 1000 * r.spec.wPerM; n++; L += len; } }
  return n ? { rows: [...out.values()], kg, n, L } : null;
}
const colPlan = t => /柱/.test(t) && !/梁/.test(t); // 柱平面图上的梁线是衬底，梁在梁平面图里算
const LINE = [ // [显示名, 图形统计里的类别（可几种）, 图名要求, 图名排除, 清单里的标准类]
  ['楼层、夹层钢梁', ['钢梁'], t => inPlan(t) && !colPlan(t), /楼梯|梯段|^LT\d|梯\s*\S*平面|吊车|檩条|雨[棚篷蓬]|柱脚|锚栓|支撑平面|支撑.*屋面/, ['钢梁']],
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
  // views：点开这一行能看的图，一张图一项 {name, sh, title, lines:[{a,b,st,r}], marks:[{p,ok,t}], out}；差得多的排前面
  const add = o => { o = Object.assign({ rows: [], miss: 0, views: [] }, o); o.views.sort((a, b) => (b.out || 0) - (a.out || 0) || b.lines.length + b.marks.length - a.lines.length - a.marks.length); out.push(o); return o; };
  // ① 刚架
  const N = Object.values(R.frameCnt || {}).reduce((a, b) => a + (b || 0), 0);
  const fr = recountFrames(R);
  if ((R.frameParts || []).length) { const rs = inc.filter(r => r.frame && !r.wallCol && stdOf(r) === '钢梁'), w = rs.reduce((a, r) => a + (wOf(r) || 0), 0);
    if (!fr) add({ k: '刚架（梁）', want: '', got: `${N} 榀`, lv: N ? 'skip' : 'bad', say: N ? '平面图上没找到成排的轴号，没法数一共该有几榀' : '画了刚架立面，平面图上却一榀都没数到', kg: w, miss: N ? 0 : total, rows: rs });
    else { const no = fr.marks.filter(m => !m.ids.length), d = fr.n - N, two = fr.marks.filter(m => m.ids.length > 1).length, okN = N >= fr.hit * 0.95 && no.length <= Math.max(2, 0.06 * fr.n);
      const lv = N < 0.6 * fr.n - 1 ? 'bad' : okN && N <= 1.15 * (fr.n + two) + 1 ? 'ok' : 'warn';
      add({ k: '刚架（梁）', want: `${fr.n} 根轴线`, got: `${N} 榀`, lv, kg: w, rows: rs, miss: lv === 'bad' ? total * (1 - N / fr.n) * 0.5 : 0,
        say: lv === 'ok' ? (d ? `${d < 0 ? `比轴线多 ${-d} 榀（约 ${(w / N * -d / 1000).toFixed(1)} 吨），请看是不是同一根轴线上有两种刚架` : `比轴线少 ${d} 榀（约 ${(w / N * d / 1000).toFixed(1)} 吨）`}${no.length ? `，${no.map(m => m.ax).slice(0, 5).join('、')} 轴没写刚架编号` : two ? `，有 ${two} 根轴线分左右写了两种编号` : ''}` : '一根轴线一榀，对上了')
          : N > fr.n ? '比轴线多，可能同一榀数了两遍' : `有 ${no.length} 根轴线没对上刚架：${no.map(m => m.ax).slice(0, 10).join('、')}${no.length > 10 ? '…' : ''}`,
        how: '图上数：平面图那一排轴号有几个。清单：各种刚架的榀数加起来。', views: [{ name: fr.view?.text || '平面图', sh: fr.sh, title: fr.view, lines: [], marks: fr.marks.map(m => ({ p: m.p, ok: m.ids.length > 0, t: m.ax + (m.ids.length ? ' ' + m.ids.join('/') : ' 没有') })), out: no.length }] }); } }
  // ② 柱子
  { const c = xc?.items.find(i => i.name === '柱子对柱脚'), rs = pick(['钢柱'], r => !r.footDet && r.st !== 'info'), feet = R.baseFeet || [], w = kg(['钢柱']);
    if (!c) add({ k: '柱子', want: '', got: `${xc?.raw ? xc.raw.frameCols + xc.raw.planCols : ''} 根落地柱`, lv: 'skip', say: '图上没找到写了编号的柱脚图，没法数该有几根', kg: w, rows: rs });
    else { const g0 = groundColumns(rows, R), bad = new Map(), nL = inc.filter(r => /^LONE\|/.test(r.key || '')).reduce((a, r) => a + r.n, 0); // 立面没画、按柱脚推算补的柱：不能拿柱脚再证明它对上了
      for (const f of feet) for (const u of f.locations || []) { const id = u.frame && nid(u.frame); if (u.axis && id && g0.per.has(id)) { const o = bad.get(u.axis) || bad.set(u.axis, { n: 0, c: g0.per.get(id).filter(x => !x.only || x.only.includes(String(u.axis))).length }).get(u.axis); o.n++; } }
      add({ k: '柱子', want: `${c.want} 个柱脚`, got: `${nL ? `${c.got - nL} 根画了的落地柱，加 ${nL} 根按柱脚推算的` : `${c.got} 根落地柱`}${c.stair ? `，楼梯柱 ${c.stair} 根` : ''}`, lv: c.lv === 'miss' || (nL && c.lv === 'ok') ? 'warn' : c.lv, miss: c.lv === 'warn' && c.want > c.got ? c.kg || 0 : c.lv === 'bad' ? c.kg : 0, gap: c.lv === 'ok' && !c.stair && c.want > c.got ? w / Math.max(1, c.got) * (c.want - c.got) : 0, kg: w, rows: rs,
        say: (nL ? `有 ${nL} 个柱脚，刚架立面上没画柱：清单里照同一排的柱推算补了 ${nL} 根（${inc.filter(r => /^LONE\|/.test(r.key || '')).map(r => r.id).slice(0, 4).join('、')}），请看一眼。` : '') + (c.stair ? `多出来的 ${c.want - c.got} 个柱脚按楼梯柱的看（楼梯柱清单里已经算了 ${c.stair} 根）` : c.lv === 'ok' ? (c.want === c.got ? (nL ? '其余一个柱脚一根柱' : '一个柱脚一根柱，对上了') : `${c.want > c.got ? '少' : '多'} ${Math.abs(c.want - c.got)} 根，按平均重约 ${(w / Math.max(1, c.got) * Math.abs(c.want - c.got) / 1000).toFixed(1)} 吨，在 3% 以内${c.want > c.got && R.loneFeet?.exact ? `。没有柱子的柱脚是：${R.loneFeet.lone.slice(0, 8).map(u => u.id + (u.grid ? `（${u.grid} 轴）` : '')).join('、')}` : ''}`) : c.msg.replace(/^柱脚 \d+ 个，/, '')),
        how: '图上数：柱脚图上写了编号的柱脚。清单：从基础顶面立起来的柱子（上柱、楼层以上的柱不算第二根）。',
        views: (() => { const by = new Map(); for (const f of feet) for (const u of f.locations || []) { const o = bad.get(u.axis), nm = (R.evidenceInput?.titleOf(u.p) || f.title)?.text || String(f.title?.text || f.title || '柱脚图'), v = by.get(nm) || by.set(nm, { name: nm, sh: R.evidenceInput?.sheetOf(u.p), lines: [], marks: [], out: 0 }).get(nm), ok = !(c.lv !== 'ok' && o && o.n > o.c); v.marks.push({ p: u.p, ok, t: f.id + (u.axis ? '（' + u.axis + '轴）' : '') }); if (!ok) v.out++; } return [...by.values()]; })() }); } }
  // ③ 吊车梁：平面上写的编号数（从原图文字直接数）、轴线分出来的跨数，和清单根数比
  { const cs = (ev?.checks || []).filter(c => c.k === '吊车梁跨数'), rs = pick(['吊车梁'], r => r.pieces?.length), w = kg(['吊车梁']);
    if (w > 0 || cs.length) { const seen = new Set(), use = cs.filter(c => { const k = c.text + '|' + c.ids; if (seen.has(k)) return false; seen.add(k); return true; }), ge = use.reduce((a, c) => a + (c.geo || 0), 0), at = new Set(); let tx = 0;
      for (const t of R.evidenceInput?.F || []) { if (t.kind !== 'text' || !/^[(（]?\s*GDL/i.test(t.text || '')) continue; const s = t.text.replace(/\s/g, ''); if (!/^[(（]?GDL[-\dA-Z()（）]*$/i.test(s)) continue; const v = R.evidenceInput.titleOf(t.p); if (!v || !/吊车|行车/.test(v.text) || !/平面|布置/.test(v.text) || /详图|节点|示意/.test(v.text) || !rs.some(r => r.grp === v.text)) continue; const k = s + Math.round(t.p[0] / 300) + '|' + Math.round(t.p[1] / 300); if (!at.has(k)) { at.add(k); tx++; } }
      // 一根画了两跨长的（旁边那跨的编号没写截面，跟着这根一起算）按两跨数
      const all = rs.flatMap(r => Array(Math.max(1, Math.min(2000, r.n || 1))).fill(r.len || 0)).sort((a, b) => a - b), L0 = all[all.length >> 1] || 1, n2 = all.reduce((a, L) => a + (L > 1.75 * L0 ? Math.round(L / L0) : 1), 0), close = v => Math.min(...[tx, ge].filter(x => x > 0).map(x => Math.abs(x - v)), 1e9), n = close(n2) < close(all.length) ? n2 : all.length, dbl = n - all.length;
      const w0 = [tx, ge].filter(x => x > 0).sort((a, b) => Math.abs(a - n) - Math.abs(b - n))[0] || 0, ok = w0 && (Math.abs(w0 - n) <= Math.max(1, 0.02 * w0) || tx && ge && n >= Math.min(tx, ge) && n <= Math.max(tx, ge));
      // 吊车本身的示意线（横在两根吊车梁中间）不是吊车梁：和主方向垂直、清单里又没有的线不画
      const vs = (ev?.views || []).filter(v => v.k === '吊车梁' && v.lines?.length).map(v => { const hz = l => Math.abs(l.a[0] - l.b[0]) > Math.abs(l.a[1] - l.b[1]), sum = f => v.lines.filter(f).reduce((a, l) => a + near(l.a, l.b), 0), h = sum(hz) >= sum(l => !hz(l)); return { ...v, lines: (trim(R, g, v, true, false) || []).filter(l => hz(l) === h || lineState(g, l.a, l.b).out < 0.5) }; }).filter(v => v.lines.length);
      add({ k: '吊车梁', want: w0 ? `${w0} 跨` : '', got: `${n} 跨`, lv: !w0 ? 'skip' : ok ? 'ok' : 'warn', kg: w, miss: !w0 || ok || n >= w0 ? 0 : (w0 - n) / Math.max(1, n) * w, rows: rs,
        say: !w0 ? '图上没数出跨数，没法核对' : (ok ? (tx === n && ge === n ? '写的编号、画的跨数、清单里的跨数三个都一样' : `图上写了 ${tx} 个编号${ge ? `，轴线分出 ${ge} 跨` : ''}`) : `图上写了 ${tx} 个编号${ge ? `，轴线分出 ${ge} 跨` : ''}，和清单差 ${Math.abs(w0 - n)} 跨`) + (dbl ? `；清单里有 ${dbl} 根是两跨连着算的` : ''),
        how: '图上数：吊车梁平面图上写的编号，和轴线把吊车梁分成的跨数。', views: vs.map(v => ({ name: v.view, sh: v.sh, title: v.title, marks: [], out: 0, lines: v.lines.map(l => { const q = lineState(g, l.a, l.b); return { a: l.a, b: l.b, st: q.out > 0.5 ? 'out' : q.dup > q.inc ? 'dup' : 'inc', r: q.r }; }) })) }); } }
  // 清单里没有记图上位置、只按编号数的行
  const byNo = new Map(); for (const r of inc) if (r.n > 0 && !(r.pieces || []).length && /^[A-Z]{1,5}-?\d/.test(r.id || '') && r.spec?.wPerM) byNo.set(nid(r.id), r.key);
  const frLines = [];
  // ④ 按线核对：图上这一类的线，清单里有没有盖住
  for (const [name, ks, want, no, std] of LINE) { const vs = (ev?.views || []).filter(v => ks.includes(v.k) && v.lines?.length && want(v.view) && !(no && no.test(v.view))), w = kg(std.length === 1 && std[0] === '支撑' ? [] : std);
    let wk = std[0] === '支撑' ? inc.filter(r => stdOf(r) === '支撑' && (name === '柱间支撑') === !/平面|屋面/.test(r.grp || '')).reduce((a, r) => a + (wOf(r) || 0), 0) : name === '楼层、夹层钢梁' ? pick(['钢梁'], r => !r.frame).reduce((a, r) => a + (wOf(r) || 0), 0) : w;
    let L = 0, cov = 0, dup = 0, nn = 0, no0 = 0; const rowsOn = t => { const k = floorKey(t); return inc.filter(r => stdOf(r) === '钢梁' && !r.frame && floorKey(r.grp) === k).flatMap(r => (r.pieces || []).filter(p => isPt(p.p0) && isPt(p.p1)).map(p => ({ a: p.p0, b: p.p1 }))); };
    const farBeams = t => inc.filter(r => stdOf(r) === '钢梁' && !r.frame && r.grp !== t).flatMap(r => (r.pieces || []).filter(p => isPt(p.p0) && isPt(p.p1)).map(p => ({ a: p.p0, b: p.p1, grp: r.grp })));
    const preV = [], bgV = [], per = [], skipV = [], same = [], grps = new Set(inc.filter(r => std.includes(stdOf(r)) && r.pieces?.length).map(r => r.grp));
    for (const v of vs) { let l0 = 0, o0 = 0, c0 = 0; const src = trim(R, g, v, inPlan(v.view), grps.has(v.view)); if (!src) { skipV.push(v.view); continue; }
      const beam = name === '楼层、夹层钢梁', lines = [], ar = beam ? arrows(src) : new Set(), fv = beam && fr?.all.get(v.view + '|' + v.sh);
      for (const q of src) { if (ar.has(q)) continue;
        // 平面图上顺着刚架方向、压在标了 GJ 的轴线上的线就是刚架本身，在“刚架”那一行核对
        if (beam && near(q.a, q.b) > 30000 && lineState(g, q.a, q.b).out > 0.5) continue; // 通长一条、没有哪根梁盖着的：屋脊、天沟、分界这类线
        if (fv && Math.abs(q.a[fv.d] - q.b[fv.d]) < 300) { const m = fv.marks.find(m => Math.abs(m.p[fv.d] - q.a[fv.d]) < 700); if (m) { if (fv === fr) frLines.push({ a: q.a, b: q.b, st: m.ids.length ? 'inc' : 'out', r: null }); continue; } } const s = lineState(g, q.a, q.b); l0 += s.L; o0 += s.L * s.out; c0 += s.L * s.inc; dup += s.L * s.dup; nn++; for (const x of pieces(q, s)) { if (x.st === 'out') no0++; lines.push(x); } }
      // 立面上写“2XG1”这种带根数的：清单按写的根数算、没有逐根记位置，这张图上的线就算有着落，不当漏算
      const byN = inc.find(r => r.grp === v.view && std.includes(stdOf(r)) && !r.pieces?.length && /数量前缀差量/.test(r.id || '')); if (byN) { for (const l of lines) if (l.st === 'out') { const n = near(l.a, l.b); l.st = 'inc'; l.r = byN.key; o0 -= n; c0 += n; no0--; } o0 = Math.max(0, o0); preV.push(v.view); }
      { const own = beam ? rowsOn(v.view) : [], pool = beam ? own.concat(lines.filter(l => l.st === 'inc')) : [], q = sortOut(R, g, lines, pool, beam, byNo, beam && !own.length && c0 < 0.1 * l0 ? farBeams(v.view) : []); for (const [l, k] of q.no) { const n = near(l.a, l.b); l.st = 'inc'; l.r = k; o0 -= n; c0 += n; no0--; } for (const l of q.detail) { const n = near(l.a, l.b); l0 -= n; o0 -= n; no0--; nn--; lines.splice(lines.indexOf(l), 1); } for (const l of q.same) { l.st = 'dup'; o0 -= near(l.a, l.b); no0--; dup += near(l.a, l.b); } if (q.same.size) same.push(v.view); for (const l of q.else_) { l.st = 'dup'; o0 -= near(l.a, l.b); no0--; dup += near(l.a, l.b); } if (q.else_.size) bgV.push(v.view); o0 = Math.max(0, o0); }
      L += l0; cov += c0; per.push({ view: v.view, name: v.view, title: v.title, sh: v.sh, n: lines.length, L: l0, out: o0, cov: c0, lines, marks: [] }); }
    const rs = pick(std, r => vs.some(v => v.view === r.grp)); rs.forEach(r => used.add(r.key));
    if (name === '楼层、夹层钢梁' && vs.length) wk = rs.filter(r => !r.frame).reduce((a, r) => a + (wOf(r) || 0), 0);
    if (!per.length) { if (wk > 0) { const r0 = pick(std, r => name !== '楼层、夹层钢梁' || !r.frame); if (name === '楼层、夹层钢梁') r0.forEach(r => used.add(r.key)); add({ k: name, want: '', got: T(wk), lv: 'skip', say: '图上没有单独的图层或线，没法重新数', kg: wk, rows: r0 }); } continue; }
    const out0 = Math.max(0, L - cov - dup), f = L ? out0 / L : 0, bad = per.filter(p => p.out > 0.08 * p.L && p.out > 3000).sort((a, b) => b.out - a.out), fill = ['楼层、夹层钢梁', '屋面水平支撑', '系杆'].includes(name) ? suggest(per, inc, std, stdOf) : null,
      // 少了多少吨：能参照旁边同类的按参照的规格算，剩下的才按这类构件平均每米重
      missW = Math.min(total, wk * (L ? Math.max(0, out0 - (fill?.L || 0)) / Math.max(0.2 * L, cov) : 0) + (fill ? fill.kg * Math.min(1, out0 / fill.L) : 0)), small = missW < Math.max(1000, 0.001 * total);
    const lv = small || f <= 0.05 && !bad.some(p => p.out > 0.3 * p.L && p.n > 5) ? 'ok' : 'warn';
    add({ k: name, want: `${nn} 段，共 ${M(L)}`, got: `盖住 ${M(cov + dup)}`, lv, kg: wk, miss: lv === 'ok' ? 0 : missW, gap: lv === 'ok' ? missW : 0, rows: rs, views: per,
      fill, filled: inc.filter(r => r.vfill === name).reduce((a, r) => ({ n: a.n + (r.n || 0), kg: a.kg + (wOf(r) || 0) }), { n: 0, kg: 0 }),
      say: lv === 'ok' ? `图上画的线，清单里 ${Math.min(100, Math.round((1 - f) * 100))}% 都有${out0 > 2000 && missW > 50 ? `，没盖住的 ${M(out0)} 约 ${(missW / 1000).toFixed(1)} 吨，${f > 0.05 ? '量小' : '在 5% 以内'}` : ''}` : `${M(out0)} 没在清单里${bad.length ? `，主要在「${bad[0].view}」${bad[1] ? `、「${bad[1].view}」` : ''}` : ''}`,
      how: '图上数：把这类构件的线从原图重新找一遍。清单：每一行都记着它对应图上哪条线，盖得住就算对上。' + (skipV.length ? `没数的图：${[...new Set(skipV)].slice(0, 4).join('、')}（没有成排的轴号，当典型做法图）。` : '') + (preV.length ? `「${[...new Set(preV)].slice(0, 3).join('」「')}」按编号前面写的根数算，清单没有逐根记位置。` : '') + (same.length ? `黄线：「${[...new Set(same)].slice(0, 3).join('」「')}」里同样的梁画了两遍，只有一遍写了编号（另一遍多半是楼板图），按一层算；如果其实是两层，请告诉我。` : '') + (bgV.length ? `「${[...new Set(bgV)].slice(0, 3).join('」「')}」上的黄线：别的图里已经算过的同一批梁（或旁边写着“详××图”），不重复算。` : '') }); }
  // ⑤ 隅撑：图上画的短线，一处记一根还是两根按清单，只看每一处有没有算到
  { const w = kg(['隅撑']), vs = (ev?.views || []).filter(v => v.k === '隅撑' && v.lines?.length && /平面|布置|立面/.test(v.view) && !/详图|大样|节点|剖面/.test(v.view));
    // 屋面隅撑：说明、节点图写了要设，清单里却只有墙面的 → 漏了一整类
    const roofR = inc.filter(r => stdOf(r) === '隅撑' && !/墙/.test((r.grp || '') + (r.cat || ''))), ask = R.roofYC?.note || (R.evidenceInput?.F || []).find(t => t.kind === 'text' && /屋面(?:梁)?隅撑/.test(t.text || ''))?.text, noRoof = ask && !roofR.length, tri = roofR.find(r => r.key === 'ROOFYC');
    if (w > 0 || vs.length || noRoof) { let n = 0, o = 0; const per = new Map(), views = vs.map(v => { let u = 0; const lines = (trim(R, g, v, inPlan(v.view), true) || []).map(q => { const s = lineState(g, q.a, q.b), st = s.out > 0.5 ? 'out' : s.dup > s.inc ? 'dup' : 'inc'; n++; if (st === 'out') { o++; u++; } return { a: q.a, b: q.b, st, r: s.r }; }); if (u) per.set(v.view, (per.get(v.view) || 0) + u); return { name: v.view, sh: v.sh, title: v.title, lines, marks: [], out: u }; });
      const rs = pick(['隅撑']), top = [...per].sort((a, b) => b[1] - a[1])[0], ok = n && o <= Math.max(2, 0.05 * n);
      add({ k: '隅撑', want: n ? `${n} 处` : '', got: n ? `${n - o} 处` : T(w), lv: noRoof ? 'warn' : !n ? 'skip' : ok ? 'ok' : 'warn', kg: w, miss: ok || !n ? 0 : w * o / Math.max(1, n - o), rows: rs, views,
        say: noRoof ? `图上写了要设屋面隅撑（“${String(ask).trim().slice(0, 24)}”），清单里一根也没有` : !n ? '图上没画隅撑线，根数是按檩条和说明推的' : ok ? '图上画的每一处，清单里都有' + (tri ? `；另有屋面隅撑 ${tri.n} 根，按刚架图上画的标志数的` : '') : `${o} 处没在清单里，主要在「${top[0]}」`, how: '图上数：隅撑图层上的短线有几处。清单：每一处按图或说明算一根或两根。' }); } }
  if (frLines.length && out[0]?.views[0]?.marks.length) out[0].views[0].lines = frLines;
  // 自查里另外查出来的：没找到位置的刚架编号、节点图里成批的构件
  for (const i of xc?.items || []) if (i.name !== '柱子对柱脚') add({ k: i.name, want: String(i.want || '成批编号'), got: String(i.got || '没计入'), lv: i.lv === 'miss' ? 'warn' : i.lv, miss: i.kg || 0, kg: 0, say: i.msg });
  // ⑥ 其余：图上没有第二处可以对，照实写
  const done = new Set(['钢柱', '吊车梁', '系杆', '屋面檩条', '墙面檩条', '支撑', '隅撑']), WHY = { 地脚锚栓: '根数 = 柱脚数 × 每个柱脚的孔数，柱脚对上了它就对上了，没有第二处可数', 拉条及折件: '按檩条跨数和说明推算', 钢梯及踏板: '楼梯是按平面、剖面尺寸算的，没有第二处可数', 吊车走道板: '图上一般只写做法，长度跟着吊车梁走', 走道边梁及收边: '图上一般只写做法，长度跟着吊车梁走' };
  const rest = [...kgBy].filter(([k, v]) => !done.has(k) && v > 0).map(([k, v]) => [k, k === '钢梁' ? inc.filter(r => stdOf(r) === '钢梁' && !r.frame && !used.has(r.key)).reduce((a, r) => a + (wOf(r) || 0), 0) : v]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
  let sm = 0; const smR = []; for (const [k, v] of rest) { if (v < 0.005 * total) { sm += v; smR.push(k); continue; }
    add({ k: k === '钢梁' ? '其他钢梁' : k, want: '', got: T(v), lv: 'skip', kg: v, say: WHY[k] || '图上没有第二处可以对', rows: inc.filter(r => stdOf(r) === k && !(k === '钢梁' && (r.frame || used.has(r.key)))) }); }
  if (partsKg > 0) add({ k: '连接板、加劲肋等小件', want: '', got: T(partsKg), lv: 'skip', kg: partsKg, say: '多数按详图或重量比例估，图上数不出总块数' });
  if (sm > 0) add({ k: `其余小项（${smR.slice(0, 4).join('、')}${smR.length > 4 ? '等' : ''}）`, want: '', got: T(sm), lv: 'skip', kg: sm, say: '单项不到总重的 0.5%，没有单独核对' });
  // 结论
  const missKg = out.reduce((a, o) => a + (o.lv === 'warn' || o.lv === 'bad' ? o.miss || 0 : 0), 0); for (const o of out) if (o.lv === 'warn' && o.miss > LIMIT * total) o.lv = 'bad';
  for (const o of out) if (o.filled?.n > 0) o.say += `；其中 ${o.filled.n} 根、约 ${(o.filled.kg / 1000).toFixed(1)} 吨是点“补上”按旁边同类推算的`;
  const okKg = out.reduce((a, o) => a + (o.lv === 'ok' ? o.kg : 0), 0), skKg = out.reduce((a, o) => a + (o.lv === 'skip' ? o.kg : 0), 0), bad = out.filter(o => o.lv === 'bad'), warn = out.filter(o => o.lv === 'warn');
  const lv = bad.length || missKg > LIMIT * total ? 'bad' : warn.length ? 'warn' : 'ok';
  return { items: out, lv, missKg, okKg, skKg, total, fillKg: out.reduce((a, o) => a + (o.filled?.kg || 0), 0), gapKg: out.reduce((a, o) => a + (o.lv === 'ok' ? o.gap || 0 : 0), 0), head: lv === 'bad' ? '总量不能用' : lv === 'warn' ? `没发现大漏项，有 ${warn.length} 处请看一眼` : '没发现漏项', why: (bad.length ? bad : warn).map(o => `${o.k}：${o.say}`) };
}
export { T as tons, axisRuns, viewBox, detailAt, floorKey, clusters };
