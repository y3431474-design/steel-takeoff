// 吊车梁按详图逐块量（v73）
// 吊车梁详图的立面一般按 1:1~1:50 画，图名就是平面上的编号（GDL-100Z1）。平面只给跨距，本体的真实长度、支座端腹板加厚（t=30）、
// 端部变截面、横向加劲肋、支座端板都只在详图里有。这里用“写法＋图形”两路：
//   写法：编号、构件表截面 H1500x16x400(300)x20(16)、引注“-90x8 双面设置”“支座端板 -270x16”“t=30”
//   图形：上翼缘那对长线（间距=翼缘厚）、下翼缘那对长线（间距=翼缘厚）、两者相距=梁高，三处同一个比例都对得上，才认定是这根梁的立面
// 量出：梁长 L、每根总重（翼缘＋腹板分段＋加劲肋＋端板），和“截面×长度”的差就是附加板件重量。量不全的返回原因，网站继续用比例估
const RHO = 7.85e-6;
const STD = [1, 1.5, 2, 2.5, 3, 10 / 3, 4, 5, 6, 7.5, 8, 10, 12, 12.5, 15, 20, 25, 30, 40, 50];
const BADL = /AXIS|轴线|DIM|标注|TEXT|文字|引线|LEAD|HATCH|填充|PUB_|图框|TK|说明|焊缝|螺栓|BOLT/i;
const nid = s => String(s || '').toUpperCase().replace(/[-－_\s]/g, '');
export function measureCraneBeams({ F, beams }) {
  const out = [], byId = new Map(); for (const b of beams) (byId.get(nid(b.id)) || byId.set(nid(b.id), []).get(nid(b.id))).push(b);
  if (!byId.size) return out;
  // 同一编号有几种截面写法的，一种一种量
  const nAlt = Math.max(...[...byId.values()].map(a => a.length)); if (nAlt > 1) { for (let i = 0; i < nAlt; i++) out.push(...measureCraneBeams({ F, beams: [...byId.values()].map(a => i < a.length ? a[i] : null).filter(Boolean) })); return out; }
  for (const [k, a] of byId) byId.set(k, a[0]);
  const texts = F.filter(g => g.kind === 'text' && g.text && g.p), lines = F.filter(g => g.kind === 'pl' && g.pts.length >= 2 && !BADL.test(g.layer || ''));
  const HS = []; for (const g of lines) { const P = g.closed ? [...g.pts, g.pts[0]] : g.pts; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], L = Math.abs(a[0] - b[0]); if (L >= 1000 && Math.abs(a[1] - b[1]) < 0.0005 * L + 0.5) HS.push({ y: (a[1] + b[1]) / 2, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]) }); } }
  // 同一条直线中间多了一个点、被拆成两段的，接回一条
  { HS.sort((a, b) => Math.round(a.y) - Math.round(b.y) || a.x0 - b.x0); const M = []; for (const s of HS) { const z = M.at(-1); if (z && Math.abs(z.y - s.y) < 0.6 && s.x0 <= z.x1 + 1) { if (s.x1 > z.x1) z.x1 = s.x1; } else M.push(s); } HS.length = 0; for (const s of M) if (s.x1 - s.x0 >= 2500) HS.push(s); }
  HS.sort((a, b) => a.y - b.y);
  const lb = y => { let lo = 0, hi = HS.length; while (lo < hi) { const m = (lo + hi) >> 1; if (HS[m].y < y) lo = m + 1; else hi = m; } return lo; };
  const at = (y, tol, x0, x1, cov) => { const L = x1 - x0; let s = 0; for (let i = lb(y - tol); i < HS.length && HS[i].y <= y + tol; i++) s = Math.max(s, (Math.min(HS[i].x1, x1) - Math.max(HS[i].x0, x0)) / L); return s >= cov; };
  const caps = []; for (const t of texts) { if (t.text.length > 40) continue; const ids = [];
    for (const w of t.text.split(/[、,，\/()（）\s;；与和]+/)) { const s = nid(w.replace(/详图|大样图?|立面图?|镜像|对称|反向/g, '')); if (!s) continue;
      if (byId.has(s)) ids.push({ id: s, v: s }); else { const b = s.replace(/[ZBSD]\d?$/, ''); if (b !== s && byId.has(b)) ids.push({ id: b, v: s }); } } // 构件表只写 GDL-40a、详图分中跨 GDL-40aZ 和边跨 GDL-40aB
    if (ids.length) caps.push({ t, ids: ids.filter((q, i) => ids.findIndex(o => o.v === q.v) === i) }); }
  const best = new Map(), all = [];
  for (const c of caps) { const H = c.t.h || 300, b0 = byId.get(c.ids[0].id), d = b0.dims; if (!d?.h) continue; const h = d.h, t1 = d.t1 || d.tf, t2 = d.t2 || d.tf; const hits = [];
    const yLo = c.t.p[1] - 2 * H, yHi = c.t.p[1] + 90 * H;
    for (let i = lb(yLo); i < HS.length && HS[i].y <= yHi; i++) { const s = HS[i]; if (s.x0 > c.t.p[0] + 12 * H || s.x1 < c.t.p[0]) continue; const len = s.x1 - s.x0;
      for (const k of STD) { const L = len / k; if (L < 3000 || L > 16500 || b0.bays?.length && !b0.bays.some(v => L < v * 1.14 + 100 && L > v * 0.86 - 100)) continue;
        const yb = s.y - h * k; if (yb < yLo) continue; const e = Math.max(0.6, 0.004 * h * k);
        if (!at(yb, e, s.x0, s.x1, 0.5) || !at(s.y - 0.5 * (t1 + 14) * k, 0.5 * (t1 + 6) * k, s.x0, s.x1, 0.9) || !at(yb + 0.5 * (t2 + 14) * k, 0.5 * (t2 + 6) * k, s.x0, s.x1, 0.5)) continue; // 翼缘厚画得不一定准（14、16 都画成 20）
        hits.push({ dy: yb - c.t.p[1], k, x0: s.x0, x1: s.x1, y1: s.y, y0: yb, L }); } }
    if (hits.length) all.push({ c, hits }); }
  // 同一套图的吊车梁详图比例是统一的：先每张取离图名最近的那个，数出最多的比例，再按这个比例重挑一遍
  const near = (hs, k) => { const a = k ? hs.filter(q => q.k === k) : hs; return a.length ? a.reduce((m, q) => q.dy < m.dy - 0.5 ? q : m) : null; };
  const cnt = new Map(); for (const o of all) { const q = near(o.hits); if (q.k >= 1.5) cnt.set(q.k, (cnt.get(q.k) || 0) + 1); } const kM = [...cnt].sort((a, b) => b[1] - a[1])[0]?.[0];
  for (const { c, hits } of all) { const hit = near(hits, kM) || (cnt.get(kM) >= 3 ? null : near(hits)); if (!hit) continue; for (const { id, v } of c.ids) { const o = best.get(v), rk = q => (q.k === kM ? 2 : q.k > 1 ? 1 : 0); if (!o || rk(hit) > rk(o.hit)) best.set(v, { c, hit, id }); } }
  const done = new Map();
  for (const [v, { c, hit, id }] of best) { const b = byId.get(id), key = `${Math.round(hit.x0)},${Math.round(hit.y1)},${b.specText}`; let r = done.get(key);
    if (!r) { try { r = measureOne({ lines, texts, hit, d: b.dims }); } catch (e) { r = { miss: ['读取出错：' + (e.message || e)] }; } done.set(key, r); }
    out.push({ id: b.id, ...(v !== nid(b.id) ? { variant: v } : {}), cap: c.t.p.map(Math.round), ...r }); }
  return out;
}
function measureOne({ lines, texts, hit, d }) {
  const { k, x0, x1, y0, y1 } = hit, h = d.h, tw = d.tw, t1 = d.t1 || d.tf, t2 = d.t2 || d.tf, b1 = d.b1 || d.b, b2 = d.b2 || d.b, m = 60 * k, e = Math.max(0.6, 1.2 * k);
  const inB = p => p[0] > x0 - m && p[0] < x1 + m && p[1] > y0 - m && p[1] < y1 + 0.2 * m;
  // 1) 薄板：闭合矩形，或两条平行线（间距 5~60 mm）
  const h0 = [], v0 = [], pl = [];
  for (const g of lines) { let P = g.pts; if (!P.every(inB)) continue; let cl = !!g.closed;
    if (P.length >= 4 && Math.abs(P[0][0] - P.at(-1)[0]) < 0.01 && Math.abs(P[0][1] - P.at(-1)[1]) < 0.01) { P = P.slice(0, -1); cl = true; } // 首尾点重复画了一次的闭合框
    if (cl && P.length === 4) { const xs = P.map(p => p[0]), ys = P.map(p => p[1]), q = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; q.w = q.x1 - q.x0; q.h = q.y1 - q.y0; const e2 = Math.max(e, 0.0008 * Math.max(q.w, q.h)); // 七米长的翼缘画斜了两三毫米也认
      if (P.every(p => (Math.abs(p[0] - q.x0) < e2 || Math.abs(p[0] - q.x1) < e2) && (Math.abs(p[1] - q.y0) < e2 || Math.abs(p[1] - q.y1) < e2))) { const s = Math.min(q.w, q.h) / k, l = Math.max(q.w, q.h) / k; if (s >= 5 && s <= 60 && l >= 100) { pl.push({ ...q, o: q.w > q.h ? 'h' : 'v', t: s, L: l }); continue; } } }
    const Q = cl ? [...P, P[0]] : P; for (let i = 0; i + 1 < Q.length; i++) { const a = Q[i], b = Q[i + 1]; if (Math.abs(a[1] - b[1]) < Math.max(e, 0.0021 * Math.abs(a[0] - b[0])) && Math.abs(a[0] - b[0]) > 60 * k) h0.push({ c: (a[1] + b[1]) / 2, lo: Math.min(a[0], b[0]), hi: Math.max(a[0], b[0]) }); else if (Math.abs(a[0] - b[0]) < e && Math.abs(a[1] - b[1]) > 60 * k) v0.push({ c: (a[0] + b[0]) / 2, lo: Math.min(a[1], b[1]), hi: Math.max(a[1], b[1]) }); } }
  const merge = (A, gap = e) => { A.sort((p, q) => p.c - q.c || p.lo - q.lo); const R = []; for (const q of A) { const z = R.find(r => Math.abs(r.c - q.c) < e && q.lo <= r.hi + gap && q.hi >= r.lo - gap); if (z) { z.lo = Math.min(z.lo, q.lo); z.hi = Math.max(z.hi, q.hi); } else R.push({ ...q }); } return R; };
  const hs = merge(h0, 45 * k), vs = merge(v0), used = new Set();
  for (const [A, o] of [[hs, 'h'], [vs, 'v']]) for (let i = 0; i < A.length; i++) { const s = A[i]; if (used.has(s)) continue; let bq = null;
    for (let j = i + 1; j < A.length; j++) { const q = A[j], t = (q.c - s.c) / k; if (t > 45) break; if (t < 5 || used.has(q)) continue; const ov = Math.min(s.hi, q.hi) - Math.max(s.lo, q.lo); if (ov < 0.8 * Math.max(s.hi - s.lo, q.hi - q.lo)) continue; bq = q; break; }
    if (!bq) continue; const lo = Math.min(s.lo, bq.lo), hi = Math.max(s.hi, bq.hi), q = o === 'h' ? { x0: lo, x1: hi, y0: s.c, y1: bq.c } : { x0: s.c, x1: bq.c, y0: lo, y1: hi };
    if (pl.some(p => p.o === o && Math.abs(p.x0 - q.x0) < 2 * e && Math.abs(p.x1 - q.x1) < 2 * e && Math.abs(p.y0 - q.y0) < 2 * e)) { used.add(s); used.add(bq); continue; }
    used.add(s); used.add(bq); pl.push({ ...q, w: q.x1 - q.x0, h: q.y1 - q.y0, o, t: (bq.c - s.c) / k, L: (hi - lo) / k }); }
  const uniq = []; for (const p of pl) if (!uniq.some(q => q.o === p.o && Math.abs(q.x0 - p.x0) < 2 * e && Math.abs(q.x1 - p.x1) < 2 * e && Math.abs(q.y0 - p.y0) < 2 * e && Math.abs(q.y1 - p.y1) < 2 * e)) uniq.push(p);
  // 翼缘、封口板的板厚：引注写了规格（“-20x300X480”，宽和长都对得上）的按引注；否则按截面表的翼缘厚（画图常不按比例，14、16、25 都可能画成 16 或 20）
  const snap = (t, c, w, l) => { const q = labs.find(q => q.l && [q.w, q.l].some(v => Math.abs(v - w) <= 3) && [q.w, q.l].some(v => Math.abs(v - l) <= 0.05 * l + 5) && Math.abs(q.th - t) <= 6); return q ? q.th : c[0]; };
  // 2) 引注：-90x8、-20x140、支座端板 -270x16、-20x300X480
  const T = texts.filter(t => t.p[0] > x0 - 1500 * k && t.p[0] < x1 + 900 * k && t.p[1] > y0 - 120 * k && t.p[1] < y1 + 500 * k), labs = [];
  for (const t of T) { const s = t.text.replace(/\s+/g, ''); let q = /^(支座)?(?:端板|加劲[肋板])?[-－—](\d{1,3})[xX×*](\d{1,3})(?:\(?双面)?$/.exec(s); const end = /端板/.test(s);
    if (q) { const a = +q[2], b = +q[3]; labs.push({ t, th: Math.min(a, b), w: Math.max(a, b), end }); continue; }
    q = /^[-－—](\d{1,2})[xX×*](\d{2,4})[xX×*](\d{2,4})$/.exec(s); if (q) labs.push({ t, th: +q[1], w: +q[2], l: +q[3] }); }
  const L = (x1 - x0) / k, plates = [], Hz = uniq.filter(p => p.o === 'h' && p.t >= 6), Vt = uniq.filter(p => p.o === 'v');
  // 下翼缘和斜段、端头连成一条多段线时配不成矩形：直接用梁底那条线
  if (!Hz.some(p => Math.abs(p.y0 - y0) < 4 * e)) { const s = hs.filter(q => Math.abs(q.c - y0) < 2 * e).sort((a, b) => (b.hi - b.lo) - (a.hi - a.lo))[0]; if (s) Hz.push({ o: 'h', x0: s.lo, x1: s.hi, y0: s.c, y1: s.c + t2 * k, t: t2, L: (s.hi - s.lo) / k }); }
  const top = Hz.filter(p => Math.abs(p.y1 - y1) < 2 * e && p.L > 0.5 * L), low = Hz.filter(p => p.y1 < y1 - 0.4 * h * k && p.L >= 200); if (!top.length || !low.length) return { k, L: Math.round(L), miss: ['翼缘没认全'] };
  const push = (name, t, w, l, q = 1, why = '') => plates.push({ name, t, W: Math.round(w), L: Math.round(l), q, kg: t * w * l * q * RHO, why });
  push('上翼缘', t1, b1, L); for (const p of low) push('下翼缘', snap(p.t, [t2], b2, p.L), b2, p.L);
  // 3) 腹板：按“每一小段的高度 × 厚度”累加；厚度变化处是一条贯通的单线，上方写着 t=30
  const covB = x => { let yb = null; for (const p of low) if (x > p.x0 - e && x < p.x1 + e && (yb === null || p.y0 < yb.y0)) yb = p; return yb; };
  const cut = new Set([x0, x1]); for (const p of low) { if (p.x0 > x0 + e) cut.add(p.x0); if (p.x1 < x1 - e) cut.add(p.x1); }
  // 变截面台阶：下层翼缘端头附近那块竖板才是腹板高度变化的位置
  const steps = Vt.filter(v => low.some(p => Math.abs(v.y0 - p.y1) < 3 * e && p.x0 > x0 + 0.02 * (x1 - x0) && (Math.abs(v.x0 - p.x0) < 80 * k || Math.abs(v.x1 - p.x1) < 80 * k)) && v.L < 0.75 * h && low.some(p => Math.abs(v.y1 - p.y0) < 3 * e));
  for (const s of steps) { const p = low.find(p => Math.abs(s.y0 - p.y1) < 3 * e && (Math.abs(s.x0 - p.x0) < 80 * k || Math.abs(s.x1 - p.x1) < 80 * k)); if (!p) continue; if (Math.abs(s.x0 - p.x0) < 80 * k) { cut.delete(p.x0); cut.add(s.x0); p.wx0 = s.x0; } else { cut.delete(p.x1); cut.add(s.x1); p.wx1 = s.x1; } }
  const inP = v => uniq.some(p => p.o === 'v' && v.c >= p.x0 - e && v.c <= p.x1 + e);
  const spl = vs.filter(v => !used.has(v) && !inP(v) && v.c > x0 + 0.03 * (x1 - x0) && v.c < x1 - 0.03 * (x1 - x0) && v.hi > y1 - (t1 + 25) * k && (v.hi - v.lo) / k > 0.85 * (h - t1 - t2) && v.hi < y1 + 5 * k); for (const v of spl) cut.add(v.c);
  const xs = [...cut].sort((a, b) => a - b), tt = T.map(t => ({ x: t.p[0], y: t.p[1], m: /^(?:腹板)?\s*(?:厚)?\s*t\s*[=＝]\s*(\d{1,2})\s*(?:mm)?$/i.exec(t.text.trim()) })).filter(o => o.m && o.y > y0).map(o => ({ x: o.x, t: +o.m[1] }));
  const zones = [x0, ...spl.map(v => v.c).sort((a, b) => a - b), x1], zT = []; for (let i = 0; i + 1 < zones.length; i++) { const z = tt.filter(o => o.x > zones[i] && o.x < zones[i + 1]); zT.push(spl.length && z.length && z.every(o => o.t === z[0].t) ? z[0].t : tw); }
  if (tt.length && !spl.length) return { k, L: Math.round(L), miss: [`图上写了腹板 t=${tt[0].t}，没找到变厚的分界线`] };
  let webKg = 0; for (let i = 0; i + 1 < xs.length; i++) { const a = xs[i], b = xs[i + 1], x = (a + b) / 2; if (b - a < e) continue; let p = null; for (const q of low) { const l0 = q.wx0 ?? q.x0, l1 = q.wx1 ?? q.x1; if (x > l0 && x < l1 && (!p || q.y0 < p.y0)) p = q; } if (!p) continue;
    const z = zT[Math.max(0, zones.findIndex((v, j) => j + 1 < zones.length && x > v && x < zones[j + 1]))], H = (y1 - p.y1) / k - t1; push('腹板', z, H, (b - a) / k); webKg += plates.at(-1).kg; }
  // 梁高变化处下翼缘是斜的（两段水平下翼缘之间空着的那一截）：腹板按两头高度的平均、下翼缘按斜长
  { const F2 = low.map(p => ({ a: p.wx0 ?? p.x0, b: p.wx1 ?? p.x1, H: (y1 - p.y1) / k - t1 })).sort((p, q) => p.a - q.a); let cur = F2[0];
    for (const q of F2.slice(1)) { const g = (q.a - cur.b) / k; if (g > 30 && g < 2500) { const dH = Math.abs(q.H - cur.H); push('腹板（斜段）', tw, (q.H + cur.H) / 2, g); push('下翼缘（斜段）', t2, b2, Math.hypot(g, dH)); } if (q.b > cur.b) cur = q; } }
  // 4) 竖板：两头的是支座端板，变截面处的是封口板，其余是横向加劲肋（双面）
  const lab4 = (v, f) => labs.filter(q => f(q) && Math.abs(q.th - v.t) <= 2).map(q => ({ q, d: Math.max(v.x0 - q.t.p[0], 0, q.t.p[0] - v.x1) + Math.max(v.y0 - q.t.p[1], 0, q.t.p[1] - v.y1) })).sort((a, b) => a.d - b.d)[0]?.q;
  let nR = 0, ribNo = 0; const ribW = labs.filter(q => !q.end && !q.l && q.w <= 220);
  for (const v of Vt) { const hh = v.L; if (v.t > 42 || v.y0 > y1 - 0.3 * h * k && hh < 0.25 * h || hh < 80) continue;
    if (steps.includes(v)) { push('变截面封口板', snap(v.t, [t2], b2, hh), b2, hh); continue; }
    const xc = (v.x0 + v.x1) / 2, atEnd = Math.min(Math.abs(xc - x0), Math.abs(xc - x1)) < 45 * k;
    if (hh < 0.35 * h && !low.some(p => Math.abs(v.y1 - p.y0) < 40 * k)) continue; // 端头连接垫板、螺栓一类小件
    if (v.x1 < x0 - 45 * k || v.x0 > x1 + 45 * k || v.y1 > y1 + 40 * k) continue;
    if (atEnd && hh < 0.55 * h) continue; if (atEnd) { const q = lab4(v, q => q.end) || labs.find(q => q.end); push('支座端板', q ? q.th : Math.round(v.t), q ? q.w : b2, hh, 1, q ? q.t.text : '宽按下翼缘'); continue; }
    const wMax = (Math.max(b1, b2) - tw) / 2 + 5, okW = q => !q.end && !q.l && q.w <= wMax, q = lab4(v, okW) || ribW.filter(okW).sort((a, b) => Math.abs(a.th - v.t) - Math.abs(b.th - v.t))[0], w = q ? q.w : Math.floor((Math.min(b1, b2) - tw) / 2 / 10) * 10 - 10; if (!q) ribNo++;
    push('加劲肋', q ? q.th : Math.min(10, Math.round(v.t)), w, hh, 2, q ? q.t.text : ''); nR++; }
  // 端头连接垫板“-10x460x310”：引注写在梁端外侧，每根梁算一块（两根梁之间共用一块）
  { const q = labs.find(q => q.l && q.th <= 16 && q.w >= 150 && q.l >= 150 && !Vt.some(v => steps.includes(v) && Math.abs(v.t - q.th) < 1.5) && (q.t.p[0] < x0 || q.t.p[0] > x1)); if (q) push('梁端连接垫板', q.th, q.w, q.l, 1, q.t.text); }
  const kg = plates.reduce((a, p) => a + p.kg, 0), main = (b1 * t1 + b2 * t2 + (h - t1 - t2) * tw) * L * RHO;
  const miss = []; if (kg < 0.85 * main || kg > 1.6 * main) miss.push(`量出每根 ${Math.round(kg)} kg，和截面算的 ${Math.round(main)} kg 差得太多，不用`);
  return { k, L: Math.round(L), kg, main, add: kg - main, plates, nRib: nR, ribNo, webT: [...new Set(zT)], miss };
}
