// 预埋件（锚板 + 锚筋）详图（v75）
// 大门柱脚、楼梯柱脚、梯段踏在混凝土地坪上的地方，详图里都画一块锚板、下面焊几根锚筋，旁边写“6Φ10”“Φ8”。图上往往不写“埋件”两个字，也不编号。
// 图形认法：侧面是一条细长矩形（锚板厚），同一侧垂直伸出 ≥2 根锚筋；平面是一块同样长的矩形，里面 ≥4 个锚筋圆点。两个视图的板长对得上才认。
// 尺寸按图形量、比例取尺寸标注；板厚先看文字“t=14mm”，没写的按侧面矩形的画出来的厚度。
const clean = s => String(s || '').replace(/\s+/g, '').replace(/[×X＊*]/g, 'x').replace(/%%c/gi, 'Φ');
const bb = P => { let a = 1e18, b = 1e18, c = -1e18, d = -1e18; for (const p of P) { if (p[0] < a) a = p[0]; if (p[0] > c) c = p[0]; if (p[1] < b) b = p[1]; if (p[1] > d) d = p[1]; } return { x0: a, y0: b, x1: c, y1: d, w: c - a, h: d - b }; };
const mode = a => { const m = new Map(); for (const v of a) m.set(v, (m.get(v) || 0) + 1); return [...m].sort((x, y) => y[1] - x[1])[0]?.[0]; };
const near = (v, t, tol) => Math.abs(v - t) <= tol * t;
const THK = [6, 8, 10, 12, 14, 16, 18, 20, 25, 30];

export function readEmbeds({ F }) {
  const texts = F.filter(g => g.kind === 'text' && g.text && g.p).map(g => ({ p: g.p, h: g.h || 300, t: clean(g.text), raw: String(g.text).trim() }));
  const bars = texts.map(t => { const m = /^(\d{1,2})?[ΦφØ∅⌀](6|8|10|12|14|16|18|20)(钢筋|锚筋)?$/.exec(t.t); return m ? { ...t, n: +m[1] || 0, d: +m[2] } : null; }).filter(Boolean); if (!bars.length) return [];
  const dims = F.filter(g => g.kind === 'dim' && g.p && g.k > 0), pls = F.filter(g => g.kind === 'pl' && g.pts && g.pts.length >= 2 && g.pts.length <= 6).map(g => ({ g, b: bb(g.pts) })), cir = F.filter(g => g.kind === 'circle' && (g.c || g.p) && g.r > 0).map(g => ({ p: g.c || g.p, r: g.r }));
  const isRect = o => { let P = o.g.pts; if (P.length === 5) { if (Math.hypot(P[0][0] - P[4][0], P[0][1] - P[4][1]) > 1e-3 * (o.b.w + o.b.h)) return false; P = P.slice(0, 4); } else if (!(o.g.closed && P.length === 4)) return false;
    const e = 0.004 * Math.max(o.b.w, o.b.h) + 1e-6; return o.b.w > 0 && o.b.h > 0 && P.every(p => Math.min(p[0] - o.b.x0, o.b.x1 - p[0]) <= e && Math.min(p[1] - o.b.y0, o.b.y1 - p[1]) <= e); };
  const title = texts.filter(t => /(节点|详图|大样|剖面图?|柱脚)[一二三四五六七八九十\d]*$/.test(t.t) && t.t.length >= 4 && t.t.length <= 22);
  const val = d => { const m = /^(\d+(?:\.\d+)?)$/.exec(clean(d.txt)); return m ? +m[1] : d.val; };
  // 一条边有多长：沿这条边的一串尺寸首尾相接、正好从头到尾的，把写的数加起来（门柱脚常按“柱宽 + 70”写字，图形是示意，写的数和画的不一样时以写的为准）
  const chain = (b, hor, k) => { const lo = hor ? b.x0 : b.y0, hi = hor ? b.x1 : b.y1, e = 3 * k, cr = hor ? [b.y0, b.y1] : [b.x0, b.x1], by = new Map();
    for (const d of dims) { if (d.ori !== (hor ? 'h' : 'v') || !d.a || !d.b) continue; const u = hor ? [d.a[0], d.b[0]] : [d.a[1], d.b[1]], q = [Math.min(...u), Math.max(...u)]; if (q[0] < lo - e || q[1] > hi + e || q[1] - q[0] < 1) continue; const c = hor ? d.p[1] : d.p[0]; if (c < cr[0] - 130 * k || c > cr[1] + 130 * k) continue; const key = Math.round(c / (4 * k)); (by.get(key) || by.set(key, []).get(key)).push({ q, v: val(d), t: !!clean(d.txt) }); }
    let best = null; for (const L of by.values()) { L.sort((a, b) => a.q[0] - b.q[0]); let x = lo, sum = 0, ok = true, tx = false; for (const o of L) { if (Math.abs(o.q[0] - x) > e) { if (o.q[1] <= x + e) continue; ok = false; break; } sum += o.v; tx ||= o.t; x = o.q[1]; } if (ok && Math.abs(x - hi) <= e && (!best || tx > best.tx)) best = { v: Math.round(sum), tx }; }
    return best?.v || 0; };
  const out = [];
  for (const t of bars) { const H = t.h, B = { x0: t.p[0] - 40 * H, x1: t.p[0] + 40 * H, y0: t.p[1] - 30 * H, y1: t.p[1] + 34 * H }, inB = b => b.x0 > B.x0 && b.x1 < B.x1 && b.y0 > B.y0 && b.y1 < B.y1;
    const ks = dims.filter(d => d.p[0] > B.x0 && d.p[0] < B.x1 && d.p[1] > B.y0 && d.p[1] < B.y1).map(d => +d.k.toFixed(3)); const k = mode(ks); if (!k) continue;
    const L = pls.filter(o => inB(o.b)), R = L.filter(isRect), legs = L.filter(o => { const a = Math.max(o.b.w, o.b.h), c = Math.min(o.b.w, o.b.h); return a >= 60 * k && a <= 700 * k && c <= 26 * k && !/轴|AXIS|DIM|标注/i.test(o.g.layer || ''); });
    const hits = [];
    for (const s of R) { const hor = s.b.w > s.b.h, W = hor ? s.b.w : s.b.h, T = hor ? s.b.h : s.b.w; if (W < 120 * k || W > 700 * k || T < 4 * k || T > 32 * k || W < 8 * T) continue;
      // 锚筋：从板的一侧垂直伸出去，根部贴着板（留 1.5 倍板厚的焊缝空隙）
      const side = sg => legs.filter(o => { if (o === s) return false; const v = o.b.h > o.b.w; if (v !== hor) return false; const lo = hor ? o.b.x0 : o.b.y0, hi = hor ? o.b.x1 : o.b.y1, c = (lo + hi) / 2; if (c < (hor ? s.b.x0 : s.b.y0) || c > (hor ? s.b.x1 : s.b.y1)) return false;
        const gap = hor ? (sg < 0 ? s.b.y0 - o.b.y1 : o.b.y0 - s.b.y1) : (sg < 0 ? s.b.x0 - o.b.x1 : o.b.x0 - s.b.x1); return gap > -0.3 * T && gap <= 1.5 * T; });
      for (const sg of [-1, 1]) { const g = side(sg); const cs = [...new Set(g.map(o => Math.round((hor ? (o.b.x0 + o.b.x1) : (o.b.y0 + o.b.y1)) / 2 / (14 * k))))]; if (cs.length < 2) continue; const Lb = Math.max(...g.map(o => Math.max(o.b.w, o.b.h))); if (g.some(o => near(Math.max(o.b.w, o.b.h), Lb, 0.02)) && g.filter(o => near(Math.max(o.b.w, o.b.h), Lb, 0.12)).length < 2) continue;
        // 平面：同样长的矩形、里面有锚筋圆点；矩形和侧面视图上下（或左右）对齐
        const pl = R.filter(q => q !== s && (hor ? near(q.b.w, W, 0.02) && Math.abs(q.b.x0 - s.b.x0) < 0.1 * W && q.b.h >= 80 * k && q.b.h <= 700 * k : near(q.b.h, W, 0.02) && Math.abs(q.b.y0 - s.b.y0) < 0.1 * W && q.b.w >= 80 * k && q.b.w <= 700 * k))
          .map(q => ({ q, c: cir.filter(c => c.p[0] > q.b.x0 && c.p[0] < q.b.x1 && c.p[1] > q.b.y0 && c.p[1] < q.b.y1 && c.r <= 16 * k) })).filter(o => o.c.length >= 4).map(o => ({ ...o, d: Math.hypot(o.q.b.x0 - s.b.x0, o.q.b.y0 - s.b.y0) })).sort((a, b) => a.d - b.d)[0];
        if (!pl) continue; const c = [(s.b.x0 + s.b.x1) / 2, (s.b.y0 + s.b.y1) / 2]; hits.push({ s, W, T, Lb, pl, d: Math.hypot(c[0] - t.p[0], c[1] - t.p[1]) }); } }
    if (!hits.length) continue; const h = hits.sort((a, b) => a.d - b.d)[0], q = h.pl.q.b;
    const uniqC = new Set(h.pl.c.map(c => Math.round(c.p[0] / (6 * k)) + ',' + Math.round(c.p[1] / (6 * k)))).size;
    const tx = texts.filter(u => /^t=(\d{1,2})(mm)?$/.test(u.t) && Math.hypot(Math.max(q.x0 - u.p[0], u.p[0] - q.x1, 0), Math.max(q.y0 - u.p[1], u.p[1] - q.y1, 0)) < 8 * H).map(u => +/\d+/.exec(u.t)[0]), td = h.T / k, tw = tx.find(v => near(td, v, 0.25)) || chain(h.s.b, h.s.b.w < h.s.b.h, k), tk = tw || THK.slice().sort((a, b) => Math.abs(a - td) - Math.abs(b - td))[0];
    const dm = chain(q, true, k) || Math.round(q.w / k), dn = chain(q, false, k) || Math.round(q.h / k), n = Math.max(t.n, uniqC), lb = Math.round(h.Lb / k);
    const cc = [(q.x0 + q.x1) / 2, Math.min(q.y0, h.s.b.y0)], cap = title.filter(u => u.p[1] < cc[1] + H && cc[1] - u.p[1] < 24 * H && Math.abs(u.p[0] + u.raw.length * u.h * 0.35 - cc[0]) < 26 * H).sort((a, b) => Math.hypot(a.p[0] - cc[0], (a.p[1] - cc[1]) * 1.2) - Math.hypot(b.p[0] - cc[0], (b.p[1] - cc[1]) * 1.2))[0];
    const by = texts.filter(u => Math.abs(u.p[0] - cc[0]) < 24 * H && u.p[1] > cc[1] - 12 * H && u.p[1] < q.y1 + 40 * H);
    const tube = R.map(o => o.b).filter(b => b.x0 > q.x0 && b.x1 < q.x1 && b.y0 > q.y0 && b.y1 < q.y1 && Math.abs(b.x0 + b.x1 - q.x0 - q.x1) < 0.06 * q.w && Math.abs(b.y0 + b.y1 - q.y0 - q.y1) < 0.06 * q.h && b.w > 0.35 * q.w).sort((a, b) => b.w - a.w)[0];
    const use = /门.{0,2}柱|MZ|^方管柱/.test(cap?.t || '') ? 'door' : /梯.{0,3}(与|和).{0,3}(地坪|地面|基础)/.test(cap?.t || '') ? 'flight' : /梯.{0,3}柱脚|梯柱/.test(cap?.t || '') && !by.some(u => /地坪/.test(u.t) && Math.abs(u.p[0] - cc[0]) < 14 * H) ? 'stairCol' : by.some(u => /混凝土地坪|踏步/.test(u.t)) ? 'flight' : /梯.{0,3}柱脚|梯柱/.test(cap?.t || '') ? 'stairCol' : '';
    out.push({ use, w: Math.min(dm, dn), L: Math.max(dm, dn), t: tk, tText: !!tw, nBar: n, nText: t.n, nDraw: uniqC, tube: tube ? Math.round(tube.w / k) : 0, dBar: t.d, lBar: lb, k, title: cap?.raw || '', p: t.p,
      kg: +(dm * dn * tk * 7.85e-6 + n * lb * t.d * t.d * 0.00617e-3).toFixed(2) }); }
  // 同一个详图里锚筋文字写了两遍、同一张详图重复贴的：同尺寸同用途只留一份
  return out.filter((o, i) => out.findIndex(q => q.use === o.use && q.w === o.w && q.L === o.L && q.t === o.t && q.nBar === o.nBar) === i);
}
