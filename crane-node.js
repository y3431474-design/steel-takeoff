// 吊车梁节点详图里单独下料的小件（v75）
// 吊车梁本体按详图逐块量（crane-beam.js），可吊车梁和柱、牛腿连接用的板不在梁上，也不在牛腿上，要到节点图里找：
//   「吊车梁与牛腿连接节点图」：梁底和支座垫板之间那块长条连接板（引注“t=12mm,先与支座垫板焊接，再安装吊车梁”）、填板“-12x70x70 填板(4块)”
//   「吊车梁与上翼缘连接节点图」：梁上翼缘和柱上角钢之间的连接板（矩形带螺栓孔）、斜撑角钢（写“L90x5”）和它的节点板
//   「吊车梁,牛腿,柱连接节点图」：连接板厚“t=12mm”和柱上角钢“L110x10”写在一起
//   「制动板连接节点」：走道板两头的端板“-10x150”、柱边的异形板“-10”，走道板在柱子处断开多宽
//   「车挡详图」：车挡本身的翼缘、腹板、横隔
// 厚度看文字，长宽按图形量，比例由“写的厚度＝画的厚度”反推，两路对得上才算；量不出的不猜，返回空
const RHO = 7.85e-6;
const STD = [1, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10, 12, 12.5, 15, 20, 25, 30, 40, 50];
const num = v => +v, clean = s => String(s || '').replace(/\s+/g, '').replace(/[×X＊*]/g, 'x');
const bb = P => { let a = 1e18, b = 1e18, c = -1e18, d = -1e18; for (const p of P) { if (p[0] < a) a = p[0]; if (p[0] > c) c = p[0]; if (p[1] < b) b = p[1]; if (p[1] > d) d = p[1]; } return { x0: a, y0: b, x1: c, y1: d, w: c - a, h: d - b }; };
// 横平竖直的矩形（闭合四点，或五点首尾重合）
const rectOf = g => { let P = g.pts; if (P.length === 5 && Math.hypot(P[0][0] - P[4][0], P[0][1] - P[4][1]) < 1e-3 * (1 + Math.abs(P[0][0] - P[2][0]))) P = P.slice(0, 4); else if (!(g.closed && P.length === 4)) return null;
  const b = bb(P), e = 0.004 * Math.max(b.w, b.h) + 1e-6; for (const p of P) if (Math.min(p[0] - b.x0, b.x1 - p[0]) > e || Math.min(p[1] - b.y0, b.y1 - p[1]) > e) return null; return b.w > 0 && b.h > 0 ? b : null; };
const mode = a => { const m = new Map(); for (const v of a) m.set(v, (m.get(v) || 0) + 1); return [...m].sort((x, y) => y[1] - x[1])[0]?.[0]; };
const near = (v, t, tol = 0.04) => Math.abs(v - t) <= tol * t;

export function readCraneNodes({ F }) {
  const texts = F.filter(g => g.kind === 'text' && g.text && g.p).map(g => ({ p: g.p, h: g.h || 300, t: clean(g.text), raw: g.text }));
  const caps = { seat: /^吊车梁与(牛腿|柱|钢柱).{0,3}连接(节点|详图|大样)/, top: /^吊车梁(与上翼缘|上翼缘与(钢)?柱).{0,3}连接(节点|详图|大样)?/, brk: /^吊车梁[,，、]牛腿[,，、](钢)?柱连接/, walk: /^制动板连接节点/, stop: /^车[挡档](详图|大样|节点)/ };
  const title = k => texts.filter(t => caps[k].test(t.t) && t.t.length < 26 && !/螺栓连接/.test(t.t));
  const any = Object.keys(caps).some(k => title(k).length) || texts.some(t => /先与支座垫板焊接/.test(t.t)); if (!any) return null;
  const pls = F.filter(g => g.kind === 'pl' && g.pts && g.pts.length >= 2), rects = []; for (const g of pls) { const r = rectOf(g); if (r) rects.push({ ...r, layer: g.layer || '' }); }
  const dims = F.filter(g => g.kind === 'dim' && g.p && g.k > 0);
  const inBox = (p, b) => p[0] > b.x0 && p[0] < b.x1 && p[1] > b.y0 && p[1] < b.y1, rIn = (r, b) => r.x0 > b.x0 && r.x1 < b.x1 && r.y0 > b.y0 && r.y1 < b.y1;
  const kOf = b => { const v = dims.filter(d => inBox(d.p, b)).map(d => d.k); return v.length ? mode(v) : null; };
  const out = { src: [] }, note = (k, s) => { out.src.push(s); };

  // 一、梁底连接板：文字“t=12mm,先与支座垫板焊接…”定厚度和位置；图形里找一对“垫板（t=25）＋压在它上面、伸出去的长条（t=12）”，两块板的厚度用同一个比例都对得上
  for (const t of texts) { if (out.bottom) break; const m = /t=(\d{1,2})(?:mm)?[,，]?先与支座垫板焊接/.exec(t.t); if (!m) continue; const tb = +m[1], H = t.h, box = { x0: t.p[0] - 40 * H, x1: t.p[0] + 30 * H, y0: t.p[1] - 12 * H, y1: t.p[1] + 16 * H };
    const st = texts.filter(u => /^支座垫板$/.test(u.t) && inBox(u.p, box)), pt = st.map(s => texts.filter(u => /^t=\d+(mm)?$/.test(u.t) && Math.hypot(u.p[0] - s.p[0], u.p[1] - s.p[1]) < 4 * H).sort((a, b) => Math.hypot(a.p[0] - s.p[0], a.p[1] - s.p[1]) - Math.hypot(b.p[0] - s.p[0], b.p[1] - s.p[1]))[0]).find(Boolean), tp = pt ? +/\d+/.exec(pt.t)[0] : 25;
    const R = rects.filter(r => rIn(r, box)), k0 = kOf(box), hits = [];
    for (const k of (k0 ? [k0] : STD)) for (const a of R) { if (!near(a.h, tb * k) || a.w < 200 * k || a.w > 900 * k) continue;
      const pad = R.find(p => near(p.h, tp * k) && p.w >= 150 * k && p.w <= 700 * k && Math.abs(p.y1 - a.y0) < 0.2 * tb * k && Math.min(p.x1, a.x1) - Math.max(p.x0, a.x0) > 20 * k); if (pad) hits.push({ k, L: Math.round(a.w / k), pad: Math.round(pad.w / k), y: a.y1, a }); }
    if (!hits.length) continue; const L = mode(hits.map(h => h.L)), h = hits.find(q => q.L === L);
    const top = R.filter(r => near(r.h, tb * h.k) && Math.abs(r.y0 - h.y) < 0.2 * tb * h.k && r.w < 0.8 * L * h.k && r.w > 100 * h.k)[0];
    out.bottom = { t: tb, L, padT: tp, padL: h.pad, k: h.k, filler: top ? Math.round(top.w / h.k) : 0 }; note('bottom', '吊车梁与牛腿连接节点图'); }
  // 填板：-12x70x70 填板(4块)
  for (const t of texts) { const m = /^填板[（(](\d+)块[)）]/.exec(t.t); if (!m) continue; const s = texts.filter(u => /^-?\d{1,2}x\d{2,3}x\d{2,3}(mm)?$/.test(u.t) && Math.hypot(u.p[0] - t.p[0], u.p[1] - t.p[1]) < 5 * t.h).sort((a, b) => Math.hypot(a.p[0] - t.p[0], a.p[1] - t.p[1]) - Math.hypot(b.p[0] - t.p[0], b.p[1] - t.p[1]))[0];
    if (s) { const v = s.t.match(/\d+/g).map(num); out.fill = { t: v[0], w: v[1], l: v[2], n: +m[1], text: s.raw }; break; } }

  // 二、上翼缘连接板。厚度：和“L110x10”（柱上角钢）上下写在一起的“t=12mm”
  { const pair = []; for (const t of texts) { if (!/^t=\d{1,2}(mm)?$/.test(t.t)) continue; const L = texts.find(u => /^L\d{2,3}(x\d{2,3})?x\d{1,2}$/.test(u.t) && Math.abs(u.p[0] - t.p[0]) < 4 * t.h && Math.abs(u.p[1] - t.p[1]) < 4 * t.h && Math.abs(u.p[1] - t.p[1]) > 0.5 * t.h); if (L) pair.push({ t: +/\d+/.exec(t.t)[0], L: L.t }); }
    const key = mode(pair.map(q => q.t + '|' + q.L)); if (key) out.colAngle = { t: +key.split('|')[0], spec: key.split('|')[1] };
    for (const c of title('top')) { const H = c.h, others = texts.filter(u => u !== c && u.h >= 0.9 * H && /图|^\d+-\d+$|^[A-Z]-[A-Z]$/.test(u.t) && Math.abs(u.p[1] - c.p[1]) < 3 * H), xl = Math.max(c.p[0] - 22 * H, ...others.filter(u => u.p[0] < c.p[0]).map(u => u.p[0] + 0.3 * (c.p[0] - u.p[0]))), xr = Math.min(c.p[0] + 26 * H, ...others.filter(u => u.p[0] > c.p[0]).map(u => u.p[0] - 0.15 * (u.p[0] - c.p[0])));
      const box = { x0: xl, x1: xr, y0: c.p[1] + 0.5 * H, y1: c.p[1] + 24 * H }, k = kOf(box); if (!k) continue; const R = rects.filter(r => rIn(r, box));
      // 连接板：成对出现的同样矩形，宽 100~260、长 200~600，内部有螺栓（长向两排孔）
      const cand = R.filter(r => r.w >= 90 * k && r.w <= 300 * k && r.h >= 180 * k && r.h <= 700 * k).map(r => `${Math.round(r.w / k)}x${Math.round(r.h / k)}`); const s = mode(cand);
      if (s && !out.top) { const [w, L] = s.split('x').map(num); out.top = { w, L, t: out.colAngle?.t || out.bottom?.t || 0, n: cand.filter(x => x === s).length }; note('top', c.raw.trim()); }
      // 斜撑：45° 左右的长线，最长的一对；规格取这个图里写的角钢
      const A = texts.filter(u => inBox(u.p, box) && /^L\d{2,3}(x\d{2,3})?x\d{1,2}$/.test(u.t)), sl = pls.filter(g => g.pts.length === 2 && !/轴|AXIS|标注|DIM|引/i.test(g.layer || '') && inBox(g.pts[0], box) && inBox(g.pts[1], box)).map(g => ({ dx: g.pts[1][0] - g.pts[0][0], dy: g.pts[1][1] - g.pts[0][1] })).map(v => ({ L: Math.hypot(v.dx, v.dy) / k, s: Math.sign(v.dx * v.dy), a: Math.abs(Math.atan2(Math.abs(v.dy), Math.abs(v.dx)) * 180 / Math.PI) })).filter(v => v.a > 25 && v.a < 65 && v.L > 400 && v.L < 2500);
      if (A.length && sl.length) { const L = Math.round(Math.max(...sl.map(v => v.L))), dirs = new Set(sl.filter(v => v.L > 0.9 * L).map(v => v.s)).size, spec = mode(A.map(u => u.t)); (out.brace ??= []).push({ spec, L, n: dirs, title: c.raw.trim() });
        // 斜撑连到梁上的节点板：写“t=10mm”，图形是切了角的矩形（五边形）
        const gt = texts.filter(u => inBox(u.p, box) && /^t=\d{1,2}(mm)?$/.test(u.t)).map(u => +/\d+/.exec(u.t)[0]); const gp = pls.filter(g => g.pts.length >= 4 && g.pts.length <= 7).map(g => ({ g, b: bb(g.pts) })).filter(o => rIn(o.b, box) && o.b.w > 120 * k && o.b.w < 450 * k && o.b.h > 100 * k && o.b.h < 450 * k && !rectOf(o.g) && o.g.pts.some((p, i) => i && Math.abs(p[0] - o.g.pts[i - 1][0]) > 0.1 * o.b.w && Math.abs(p[1] - o.g.pts[i - 1][1]) > 0.1 * o.b.h))[0];
        if (gt.length && gp) { let ar = 0; const P = gp.g.pts; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; ar += a[0] * b[1] - b[0] * a[1]; } out.gus ??= { t: mode(gt), w: Math.round(gp.b.w / k), h: Math.round(gp.b.h / k), A: Math.round(Math.abs(ar) / 2 / k / k) }; } } } }
  return out;
}
