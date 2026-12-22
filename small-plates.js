// 焊在屋面梁上的小板（v75）
// 刚架梁上除了梁端节点板，每道檩条下面焊一块檩托板，每根隅撑下端焊一块小连接板。图上单独画了详图（「屋面檩托板图」写“焊于屋面梁上翼缘”、
// 「屋面隅撑连接节点」写“t=6mm”），但不在刚架节点图里，过去混在比例里估。这里从详图读每块多大，块数由清单里的檩条、隅撑根数定。
const clean = s => String(s || '').replace(/\s+/g, '');
const bb = P => { let a = 1e18, b = 1e18, c = -1e18, d = -1e18; for (const p of P) { if (p[0] < a) a = p[0]; if (p[0] > c) c = p[0]; if (p[1] < b) b = p[1]; if (p[1] > d) d = p[1]; } return { x0: a, y0: b, x1: c, y1: d, w: c - a, h: d - b }; };
const mode = a => { const m = new Map(); for (const v of a) m.set(v, (m.get(v) || 0) + 1); return [...m].sort((x, y) => y[1] - x[1])[0]?.[0]; };
const RHO = 7.85e-6;

export function readSmallPlates({ F }) {
  const T = F.filter(g => g.kind === 'text' && g.text && g.p).map(g => ({ p: g.p, h: g.h || 300, t: clean(g.text), raw: String(g.text).trim() }));
  const tc = T.filter(t => t.t.length <= 16 && !/墙/.test(t.t) && /^(屋面)?檩托板?(详)?图$|^屋面檩托板?详图$/.test(t.t)), tb = T.filter(t => t.t.length <= 16 && !/墙/.test(t.t) && /^(屋面)?(梁)?隅撑(与梁)?(连接)?(节点|详图|大样)图?$/.test(t.t));
  const out = { cleat: null, brace: null }; if (!tc.length && !tb.length) return out;
  const area = (c, l, r, u) => { const H = c.h, w = c.raw.length * H; return { x0: c.p[0] - l * H, x1: c.p[0] + w + r * H, y0: c.p[1], y1: c.p[1] + u * H }; }, isIn = (b, q) => b.x0 > q.x0 && b.x1 < q.x1 && b.y0 > q.y0 && b.y1 < q.y1, at = (p, q) => p[0] > q.x0 && p[0] < q.x1 && p[1] > q.y0 && p[1] < q.y1;
  const pl = F.filter(g => g.kind === 'pl' && g.pts && g.pts.length >= 2 && g.pts.length <= 12), dims = F.filter(g => g.kind === 'dim' && g.p && g.k > 0), kOf = q => mode(dims.filter(d => at(d.p, q)).map(d => +d.k.toFixed(2)));
  const rects = q => pl.filter(g => (g.closed ? g.pts.length === 4 : g.pts.length === 5 && Math.hypot(g.pts[0][0] - g.pts[4][0], g.pts[0][1] - g.pts[4][1]) < 1)).map(g => ({ ...bb(g.pts), g })).filter(b => isIn(b, q));
  const tks = q => T.filter(t => at(t.p, q)).map(t => /^(?:t=|δ=|-)(\d{1,2})(?:mm)?$/.exec(t.t)).filter(Boolean).map(m => +m[1]).filter(v => v >= 3 && v <= 16);
  // 檩托板：正面是一块带螺栓孔的竖板，侧面是同样高的细条，条旁边有一道斜边就是加劲的三角（梯形）板
  for (const c of tc) { const q = area(c, 6, 8, 20), k = kOf(q); if (!k) continue; const R = rects(q), bolt = pl.filter(g => /螺栓|BOLT/i.test(g.layer || '')).map(g => { const b = bb(g.pts); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; }).filter(p => at(p, q)).concat(F.filter(g => g.kind === 'circle' && g.c && at(g.c, q)).map(g => g.c));
    const f = R.filter(b => b.w >= 80 * k && b.w <= 320 * k && b.h >= 100 * k && b.h <= 480 * k && bolt.filter(p => p[0] > b.x0 && p[0] < b.x1 && p[1] > b.y0 && p[1] < b.y1).length >= 2).sort((a, b) => b.w * b.h - a.w * a.h)[0]; if (!f) continue;
    const s = R.filter(b => b.h > 0.9 * f.h && b.h < 1.1 * f.h && b.w >= 3 * k && b.w <= 14 * k && (b.x0 > f.x1 || b.x1 < f.x0)).sort((a, b) => Math.abs(a.x0 - f.x1) - Math.abs(b.x0 - f.x1))[0], tt = tks(q), t = tt.length ? mode(tt) : s ? Math.round(s.w / k) : 0; if (!t) continue;
    let rib = 0; if (s) for (const g of pl) { if (g.pts.length !== 2) continue; const b = bb(g.pts); if (!isIn(b, q) || b.h < 0.6 * f.h || b.h > 1.05 * f.h || b.w < 5 * k || b.w > 200 * k || b.x0 < s.x1 || b.x0 > s.x1 + 120 * k) continue; const A = ((b.x0 - s.x1) + (b.x1 - s.x1)) / 2 * b.h / k / k; if (A > rib) rib = A; }
    const w = Math.round(f.w / k), h = Math.round(f.h / k), kg = (w * h + rib) * t * RHO; out.cleat = { w, h, t, rib: Math.round(rib), kg: +kg.toFixed(3), title: c.raw, weld: T.some(u => at(u.p, q) && /焊于.*梁/.test(u.t)) }; break; }
  // 隅撑连接板：梁腹板两侧各一块一样大的小方板
  for (const c of tb) { const q = area(c, 26, 26, 34), k = kOf(q), tt = tks(q); if (!k || !tt.length) continue; const R = rects(q).filter(b => b.w >= 50 * k && b.w <= 180 * k && b.h >= 50 * k && b.h <= 180 * k); let best = null;
    for (const a of R) for (const b of R) if (b.x0 > a.x1 - 2 * k && b.x0 - a.x1 < 40 * k && Math.abs(a.y0 - b.y0) < 3 * k && Math.abs(a.w - b.w) < 3 * k && Math.abs(a.h - b.h) < 3 * k && (!best || a.y0 < best.y0)) best = a; if (!best) continue;
    const near = T.filter(t => at(t.p, q)).map(t => ({ m: /^(?:t=|δ=|-)(\d{1,2})(?:mm)?$/.exec(t.t), d: Math.hypot(t.p[0] - best.x1, t.p[1] - best.y0) })).filter(o => o.m).sort((a, b) => a.d - b.d)[0], t = +near.m[1], w = Math.round(best.w / k), h = Math.round(best.h / k);
    out.brace = { w, h, t, kg: +(w * h * t * RHO).toFixed(3), title: c.raw }; break; }
  return out;
}
