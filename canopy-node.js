// 悬挑雨篷节点（v75）
// 带斜拉杆的悬挑雨篷梁，梁上和柱上各有一组连接板：中间一块带销孔的耳板（写“t=18mm”），两侧贴加劲肋、盖板（写“-8x90(2块)”“-8x70加劲肋 双面设置”），
// 拉杆两头各有封头板、双耳板、插进圆管的开槽板（在 1-1 剖面里）。这里从「悬挑雨蓬节点」把每块板的大小量出来，块数由雨篷拉杆根数定（一根拉杆 = 梁上一组 + 柱上一组 + 两个端头）。
const clean = s => String(s || '').replace(/\s+/g, '');
const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mode = a => { const m = new Map(); for (const v of a) m.set(v, (m.get(v) || 0) + 1); return [...m].sort((x, y) => y[1] - x[1])[0]?.[0]; };
const RHO = 7.85e-6;
const hull = P => { P = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = Q => { const h = []; for (const p of Q) { while (h.length > 1 && cr(h.at(-2), h.at(-1), p) <= 0) h.pop(); h.push(p); } h.pop(); return h; }; return [...half(P), ...half([...P].reverse())]; };
const area = P => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
const inside = (p, P) => { let r = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > p[1]) !== (P[j][1] > p[1]) && p[0] < (P[j][0] - P[i][0]) * (p[1] - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) r = !r; return r; };

export function readCanopyNode({ F }) {
  const T = F.filter(g => g.kind === 'text' && g.text && g.p).map(g => ({ p: g.p, h: g.h || 300, t: clean(g.text) }));
  const title = T.find(t => t.t.length <= 16 && /悬挑.{0,4}雨[篷蓬棚].{0,6}节点/.test(t.t)); if (!title) return null;
  const H = title.h, q = [title.p[0] - 22 * H, title.p[1], title.p[0] + 50 * H, title.p[1] + 28 * H], at = p => p[0] > q[0] && p[0] < q[2] && p[1] > q[1] && p[1] < q[3];
  const G = F.filter(g => g.kind === 'pl' && g.pts && g.pts.length >= 2 && g.pts.length <= 8 && g.pts.every(at)), dims = F.filter(g => g.kind === 'dim' && g.k > 0 && g.p && at(g.p)), near = p => mode(dims.map(d => ({ k: +d.k.toFixed(1), d: D(d.p, p) })).sort((a, b) => a.d - b.d).slice(0, 5).map(o => o.k));
  if (!dims.length) return null;
  const axis = g => /轴|AXIS|DOTE/i.test(g.layer || ''), txt = T.filter(t => at(t.p));
  // 文字的引线尖：文字下面有一段水平线，离文字最远的那一头就是指着的位置；同一条水平线上可以接出几根引线
  const tips = t => { const w = t.t.replace(/[^\x00-\xff]/g, 'xx').length * t.h * 0.5, c = [t.p[0] + w / 2, t.p[1]], under = G.filter(g => g.pts.length <= 4 && g.pts.some((p, i) => { const n = g.pts[i + 1]; return n && Math.abs(p[1] - n[1]) < 0.1 * t.h && Math.abs(p[1] - t.p[1]) < 1.1 * t.h && Math.min(p[0], n[0]) < c[0] + 0.2 * w && Math.max(p[0], n[0]) > c[0] - 0.2 * w; })), out = [];
    for (const g of under) { const e = [g.pts[0], g.pts.at(-1)].sort((a, b) => D(b, c) - D(a, c))[0]; out.push(e); if (g.pts.length === 2) for (const o of G) if (o !== g && o.pts.length === 2) for (const [a, b] of [[o.pts[0], o.pts[1]], [o.pts[1], o.pts[0]]]) if (D(a, g.pts[0]) < 0.1 * t.h || D(a, g.pts[1]) < 0.1 * t.h) out.push(b); }
    return out; };
  // 细长条：闭合矩形，或两条等长平行线
  const bar = (a, b, w) => ({ a, b, L: D(a, b), w, u: [(b[0] - a[0]) / D(a, b), (b[1] - a[1]) / D(a, b)] }), bars = k => { const out = [], S = []; for (const g of G) { if (axis(g)) continue; if ((g.closed && g.pts.length === 4) || (g.pts.length === 5 && D(g.pts[0], g.pts[4]) < 0.1 * k)) { const [p0, p1, p2, p3] = g.pts, s = D(p0, p1), l = D(p1, p2), m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; out.push(s < l ? bar(m(p0, p1), m(p2, p3), s) : bar(m(p1, p2), m(p3, p0), l)); } else if (g.pts.length === 2 && !/引线/.test(g.layer || '')) S.push(g.pts); else if (g.pts.length === 4 && !g.closed && Math.abs(D(g.pts[0], g.pts[1]) - D(g.pts[2], g.pts[3])) < k) S.push([g.pts[0], g.pts[1]], [g.pts[3], g.pts[2]]); }
    for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) { let [a, b] = S[i], [c, d] = S[j]; if (D(a, d) < D(a, c)) [c, d] = [d, c]; const w = D(a, c); if (w < 4 * k || w > 26 * k || Math.abs(D(b, d) - w) > 1.5 * k || D(a, b) < 3 * w) continue; out.push(bar([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], [(b[0] + d[0]) / 2, (b[1] + d[1]) / 2], w)); }
    return out.filter(b => b.L > 60 * k && b.L < 900 * k); };
  const onBar = (p, b, tol) => { const s = (p[0] - b.a[0]) * b.u[0] + (p[1] - b.a[1]) * b.u[1], d = Math.abs((p[0] - b.a[0]) * b.u[1] - (p[1] - b.a[1]) * b.u[0]); return s > -tol && s < b.L + tol && d < b.w / 2 + tol; };
  const twice = t => /2块|双面/.test(t.t) || T.some(o => /双面/.test(o.t) && Math.abs(o.p[0] - t.p[0]) < 4 * t.h && t.p[1] - o.p[1] > 0.5 * t.h && t.p[1] - o.p[1] < 2.6 * t.h) ? 2 : 1;
  const holes = [], tk = txt.map(t => ({ t, m: /^(?:连接板[，,]?)?t=(\d{1,2})(?:mm)?$/.exec(t.t) })).filter(o => o.m), dia = txt.map(t => /孔[^\d]{0,4}(\d{2}(?:\.\d)?)/.exec(t.t)).filter(Boolean).map(m => +m[1]); if (!dia.length) return null;
  for (const g of F) if (g.kind === 'circle' && g.c && at(g.c)) { const k = near(g.c); if (dia.some(d => Math.abs(2 * g.r / k - d) <= 4) && !holes.some(h => D(h.c, g.c) < 50 * k)) holes.push({ c: g.c, r: g.r, k }); }
  // 孔画得比标注大（示意）时，看“孔Φ40.5”那几个字的引线是不是指在圆心上
  for (const t of txt) if (/孔[^\d]{0,4}\d{2}/.test(t.t)) for (const e of tips(t)) for (const g of F) if (g.kind === 'circle' && g.c && at(g.c) && D(g.c, e) < 0.4 * g.r) { const k = near(g.c); if (g.r < 60 * k && !holes.some(h => D(h.c, g.c) < 50 * k)) holes.push({ c: g.c, r: g.r, k }); }
  const out = { title: title.t, beam: null, col: null, tie: null };
  for (const h of holes) { const { c, k } = h, L = [];
    // 耳板轮廓：两条边线从销孔旁边（离孔心几十到一百多毫米）往构件方向张开，写厚度的引线尖落在里面
    for (const g of G) { if (g.closed || axis(g) || /引线/.test(g.layer || '')) continue; for (const P of [g.pts, [...g.pts].reverse()]) { const d = D(P[0], c); if (d > 40 * k && d < 180 * k && D(P.at(-1), c) > d + 150 * k) L.push({ P, d }); } }
    let best = null; for (const { t, m } of tk) for (const e of tips(t)) for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const A = L[i], B = L[j]; if (D(A.P[0], B.P[0]) < 1.2 * Math.max(A.d, B.d) || Math.abs(A.d - B.d) > 25 * k) continue; const N = hull([...A.P, ...B.P, c]); if (!inside(e, N) && !N.some((p, z) => { const n = N[(z + 1) % N.length], l = D(p, n); return l > 0 && Math.abs((e[0] - p[0]) * (n[1] - p[1]) - (e[1] - p[1]) * (n[0] - p[0])) / l < 3 * k && D(e, p) < l && D(e, n) < l; })) continue;
      const ar = area(N); if (!best || A.d + B.d < best.d - 5 * k || Math.abs(A.d + B.d - best.d) <= 5 * k && ar > best.ar) best = { t: +m[1], A, B, N, ar, d: A.d + B.d }; }
    if (!best) continue; const rho = (best.A.d + best.B.d) / 2, fa = best.A.P.at(-1), fb = best.B.P.at(-1), vert = Math.abs(fa[1] - fb[1]) > 2 * Math.abs(fa[0] - fb[0]);
    const plates = [{ name: '耳板', t: best.t, A: (best.ar + Math.PI / 2 * rho * rho) / k / k, q: 1, size: `约 ${Math.round((best.ar + Math.PI / 2 * rho * rho) / k / k / 100)} cm²` }];
    // 耳板两侧和构件腹板两侧的肋、盖板：引线指着的那条量长度，宽和厚按字；同厚、平行、上下齐的另一条按同一种算
    const B0 = bars(k), mid = [(fa[0] + fb[0]) / 2, (fa[1] + fb[1]) / 2], R = Math.max(...best.N.map(p => D(p, mid))) + 60 * k, lab = [];
    for (const t of txt) { const m = /^-(\d{1,2})[xX×*](\d{2,3})/.exec(t.t), m2 = !m && /^t=(\d{1,2})(?:mm)?加劲肋/.exec(t.t); if (!m && !m2) continue; const th = +(m || m2)[1]; for (const e of tips(t)) { const b = B0.filter(b => Math.abs(b.w / k - th) < 5 && onBar(e, b, 3 * k)).sort((a, b) => Math.abs(a.w / k - th) - Math.abs(b.w / k - th) || b.L - a.L)[0]; if (b && !lab.some(o => o.b === b)) { lab.push({ b, t: th, W: m ? +m[2] : 0, q: twice(t), rib: /肋/.test(t.t) }); break; } } }
    const mine = lab.filter(o => D([(o.b.a[0] + o.b.b[0]) / 2, (o.b.a[1] + o.b.b[1]) / 2], mid) < R); if (!mine.length) { out[vert ? 'col' : 'beam'] ??= { plates, part: true }; continue; }
    const wd = mode(mine.filter(o => o.W && !o.rib).map(o => o.W)) || mode(mine.filter(o => o.W).map(o => o.W)), all = [...mine];
    for (const b of B0) { if (all.some(o => o.b === b || onBar([(b.a[0] + b.b[0]) / 2, (b.a[1] + b.b[1]) / 2], o.b, 4 * k))) continue; const o = mine.find(o => { if (Math.abs(b.w - o.b.w) > 1.2 * k || Math.abs(b.u[0] * o.b.u[1] - b.u[1] * o.b.u[0]) > 0.12) return false; const s = p => (p[0] - o.b.a[0]) * o.b.u[0] + (p[1] - o.b.a[1]) * o.b.u[1], v = [s(b.a), s(b.b)].sort((x, y) => x - y); return Math.min(v[1], o.b.L) - Math.max(v[0], 0) > 0.6 * Math.min(b.L, o.b.L) && D(b.a, mid) < R && D(b.b, mid) < R; }); if (o) all.push({ ...o, b, same: true }); }
    for (const o of all) { const L = Math.round(o.b.L / k), W = o.W || wd; plates.push({ name: o.rib ? '加劲肋' : '盖板', t: o.t, W, L, A: W * L, q: o.q, size: `${W}×${L}`, ...(o.W ? {} : { est: '宽度没写，按旁边盖板同宽' }) }); }
    out[vert ? 'col' : 'beam'] = { plates }; }
  // 拉杆端头：1-1 剖面里双耳板、开槽板量长度，封头板量宽度（几块板都按封头板的宽）
  const ear = txt.find(t => /双耳板/.test(t.t)); if (ear) { const et = txt.map(t => ({ t, m: /^(?:双耳板[，,]?)?t=(\d{1,2})(?:mm)?$/.exec(t.t), d: D(t.p, ear.p) })).filter(o => o.m && o.d < 3 * o.t.h).sort((a, b) => a.d - b.d)[0], k = et && near(et.t.p), ts = et ? tips(et.t) : [], B1 = k ? bars(k) : [], e1 = ts.map(e => B1.find(b => onBar(e, b, 3 * k) && Math.abs(b.w / k - +et.m[1]) < 2.6)).find(Boolean);
    if (e1) { const horiz = Math.abs(e1.u[0]) > 0.7, ends = [e1.a, e1.b]; let cap = null; for (const e of ends) { const P = G.filter(g => !axis(g) && g.pts.some(p => Math.abs(p[horiz ? 0 : 1] - e[horiz ? 0 : 1]) < 2 * k && D(p, e) < 160 * k)).map(g => { const X = g.pts.map(p => p[horiz ? 0 : 1]), Y = g.pts.map(p => p[horiz ? 1 : 0]); return { w: Math.max(...X) - Math.min(...X), y0: Math.min(...Y), y1: Math.max(...Y) }; }).filter(o => o.w > 6 * k && o.w < 30 * k); if (!P.length) continue; const y0 = Math.min(...P.map(o => o.y0)), y1 = Math.max(...P.map(o => o.y1)); if (y1 - y0 > 100 * k && y1 - y0 < 400 * k && (!cap || y1 - y0 > cap.W * k)) cap = { W: Math.round((y1 - y0) / k), t: Math.round(P[0].w / k) }; }
      if (cap) { const W = cap.W, p = [{ name: '封头板', t: cap.t, W, L: W, q: 1 }, { name: '双耳板', t: +et.m[1], W, L: Math.round(e1.L / k), q: 2 }], sl = txt.filter(t => /^t=(\d{1,2})(?:mm)?$/.test(t.t) && T.some(o => /端板焊接|开槽/.test(o.t) && Math.abs(o.p[0] - t.p[0]) < 3 * t.h && D(o.p, t.p) < 4 * t.h)).map(t => ({ t: +/(\d+)/.exec(t.t)[1], b: tips(t).map(e => B1.find(b => onBar(e, b, 5 * k) && b.w < 20 * k)).find(Boolean) })).find(o => o.b);
        if (sl) p.push({ name: '开槽插板', t: sl.t, W, L: Math.round(sl.b.L / k), q: 1 }); out.tie = { plates: p.map(x => ({ ...x, A: x.W * x.L, size: `${x.W}×${x.L}` })) }; } } }
  for (const s of ['beam', 'col', 'tie']) if (out[s]) out[s].kg = +out[s].plates.reduce((a, p) => a + p.A * p.t * p.q * RHO, 0).toFixed(2);
  return out.beam || out.col || out.tie ? out : null;
}
