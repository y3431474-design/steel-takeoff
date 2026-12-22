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
const areaOf = P => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; };
const mode = a => { const m = new Map(); for (const v of a) m.set(v, (m.get(v) || 0) + 1); return [...m].sort((x, y) => y[1] - x[1])[0]?.[0]; };
const near = (v, t, tol = 0.04) => Math.abs(v - t) <= tol * t;

export function readCraneNodes({ F }) {
  const texts = F.filter(g => g.kind === 'text' && g.text && g.p).map(g => ({ p: g.p, h: g.h || 300, t: clean(g.text), raw: g.text }));
  const caps = { seat: /^吊车梁与(牛腿|柱|钢柱).{0,3}连接(节点|详图|大样)/, top: /^(注[:：])?(\d+t)?吊车梁(与上翼缘|上翼缘与(钢)?柱|与(钢)?柱).{0,3}连接(节点|详图|大样)/, brk: /^吊车梁[,，、]牛腿[,，、](钢)?柱连接/, walk: /^制动板连接节点/, stop: /^车[挡档](详图|大样|节点)/ };
  const title = k => texts.filter(t => caps[k].test(t.t) && t.t.length < 26 && !/螺栓连接/.test(t.t));
  const any = Object.keys(caps).some(k => title(k).length) || texts.some(t => /先与支座垫板焊接/.test(t.t)); if (!any) return null;
  const pls = F.filter(g => g.kind === 'pl' && g.pts && g.pts.length >= 2), rects = []; for (const g of pls) { const r = rectOf(g); if (r) rects.push({ ...r, layer: g.layer || '' }); }
  // 一块板被梁挡住半截时，露出的一段画实线、被挡的一段画虚线，各是一个缺口框：左右边对齐、首尾相接的两个缺口框拼成一块
  { const U = []; for (const g of pls) { if (g.pts.length !== 4 || g.closed) continue; const b = bb(g.pts), e = 0.01 * Math.max(b.w, b.h); if (!(b.w > 0 && b.h > 0) || g.pts.some(p => Math.min(p[0] - b.x0, b.x1 - p[0]) > e || Math.min(p[1] - b.y0, b.y1 - p[1]) > e)) continue; U.push(b); }
    for (const a of U) for (const b of U) { const e = 0.03 * a.w; if (a !== b && Math.abs(a.x0 - b.x0) < e && Math.abs(a.x1 - b.x1) < e && Math.abs(a.y1 - b.y0) < e) rects.push({ x0: a.x0, x1: a.x1, y0: a.y0, y1: b.y1, w: a.w, h: b.y1 - a.y0, layer: '' }); } }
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

  // 框里真有螺栓的板：短竖线和短横线十字相交算一个螺栓，板里至少两个、上下分两排。柱子轮廓、角钢肢没有螺栓，不会混进来
  const bolted = (box, k) => { const sg = pls.filter(g => g.pts.length === 2 && inBox(g.pts[0], box) && inBox(g.pts[1], box)).map(g => bb(g.pts)), ok = v => v > 40 * k && v < 160 * k, V = sg.filter(b => b.w < 2 * k && ok(b.h)), Hz = sg.filter(b => b.h < 2 * k && ok(b.w)), X = [];
    for (const v of V) for (const h of Hz) if (Math.abs((v.x0 + v.x1) / 2 - (h.x0 + h.x1) / 2) < 12 * k && Math.abs((v.y0 + v.y1) / 2 - (h.y0 + h.y1) / 2) < 12 * k) X.push([(v.x0 + v.x1) / 2, (v.y0 + v.y1) / 2]);
    const seen = new Set(), m = new Map(); for (const r of rects) { if (!rIn(r, box) || r.w < 90 * k || r.w > 320 * k || r.h < 180 * k || r.h > 700 * k) continue; const ys = X.filter(q => inBox(q, r)).map(q => (q[1] - r.y0) / r.h); if (!ys.some(y => y < 0.4) || !ys.some(y => y > 0.6)) continue; const at = [r.x0, r.y0].map(v => Math.round(v / (5 * k))).join(); if (seen.has(at)) continue; seen.add(at); const z = `${Math.round(r.w / k)}x${Math.round(r.h / k)}`; m.set(z, (m.get(z) || 0) + 1); }
    return [...m].map(([z, q]) => ({ w: +z.split('x')[0], L: +z.split('x')[1], q })).sort((a, b) => b.q - a.q); };
  // 二、上翼缘连接板。厚度：和“L110x10”（柱上角钢）上下写在一起的“t=12mm”
  { const pair = []; for (const t of texts) { if (!/^(t=\d{1,2}|-\d{1,2}x\d{3})(mm)?$/.test(t.t)) continue; const L = texts.find(u => /^L\d{2,3}(x\d{2,3})?x\d{1,2}$/.test(u.t) && Math.abs(u.p[0] - t.p[0]) < 4 * t.h && Math.abs(u.p[1] - t.p[1]) < 4 * t.h && Math.abs(u.p[1] - t.p[1]) > 0.5 * t.h); if (L) pair.push({ t: +/\d+/.exec(t.t)[0], L: L.t }); }
    const key = mode(pair.map(q => q.t + '|' + q.L)); if (key) out.colAngle = { t: +key.split('|')[0], spec: key.split('|')[1] };
    for (const c of title('top')) { const H = c.h, others = texts.filter(u => u !== c && u.h >= 0.9 * H && /图|^\d+-\d+$|^[A-Z]-[A-Z]$/.test(u.t) && Math.abs(u.p[1] - c.p[1]) < 3 * H && Math.abs(u.p[0] - c.p[0]) > 10 * H), xl = Math.max(c.p[0] - 22 * H, ...others.filter(u => u.p[0] < c.p[0]).map(u => u.p[0] + 0.3 * (c.p[0] - u.p[0]))), xr = Math.min(c.p[0] + 26 * H, ...others.filter(u => u.p[0] > c.p[0]).map(u => u.p[0] - 0.15 * (u.p[0] - c.p[0])));
      const box = { x0: xl, x1: xr, y0: c.p[1] + 0.5 * H, y1: c.p[1] + (H < 600 ? 36 : 24) * H }, k = kOf(box); if (!k) continue; const R = rects.filter(r => rIn(r, box));
      // 连接板：成对出现的同样矩形，宽 100~260、长 200~600，内部有螺栓（长向两排孔）
      const cand = R.filter(r => r.w >= 90 * k && r.w <= 300 * k && r.h >= 180 * k && r.h <= 700 * k).map(r => `${Math.round(r.w / k)}x${Math.round(r.h / k)}`); const s = mode(cand);
      if (s) { const [w, L] = s.split('x').map(num), own = texts.filter(u => inBox(u.p, box) && /^-\d{1,2}$/.test(u.t)).map(u => +u.t.slice(1)); const o = { w, L, t: own.length ? mode(own) : out.colAngle?.t || out.bottom?.t || 0, tGuess: !own.length && !out.colAngle, n: cand.filter(x => x === s).length, title: c.raw.trim(), ton: +(/^(?:注[:：])?(\d+(?:\.\d+)?)t/i.exec(c.t)?.[1] || 0), sizes: bolted(box, k) }; if (o.t) { (out.tops ??= []).push(o); if (!out.top) { out.top = o; note('top', o.title); } } }
      // 柱上那根角钢的长度：平面图里高＝角钢肢宽、长 200~600 的框
      if (out.colAngle && !out.colAngle.L) { const leg = +/^L(\d+)/.exec(out.colAngle.spec)[1], g = pls.map(q => bb(q.pts)).find(b => rIn(b, box) && near(b.h, leg * k, 0.03) && b.w >= 180 * k && b.w <= 700 * k); if (g) out.colAngle.L = Math.round(g.w / k); }
      // 斜撑：45° 左右的长线，最长的一对；规格取这个图里写的角钢
      const A = texts.filter(u => inBox(u.p, box) && /^L\d{2,3}(x\d{2,3})?x\d{1,2}$/.test(u.t)), sl = pls.filter(g => g.pts.length === 2 && !/轴|AXIS|标注|DIM|引/i.test(g.layer || '') && inBox(g.pts[0], box) && inBox(g.pts[1], box)).map(g => ({ dx: g.pts[1][0] - g.pts[0][0], dy: g.pts[1][1] - g.pts[0][1] })).map(v => ({ L: Math.hypot(v.dx, v.dy) / k, s: Math.sign(v.dx * v.dy), a: Math.abs(Math.atan2(Math.abs(v.dy), Math.abs(v.dx)) * 180 / Math.PI) })).filter(v => v.a > 25 && v.a < 65 && v.L > 400 && v.L < 2500);
      if (A.length && sl.length) { const L = Math.round(Math.max(...sl.map(v => v.L))), dirs = new Set(sl.filter(v => v.L > 0.9 * L).map(v => v.s)).size, spec = mode(A.map(u => u.t)); (out.brace ??= []).push({ spec, L, n: dirs, title: c.raw.trim() });
        // 斜撑连到梁上的节点板：写“t=10mm”，图形是切了角的矩形（五边形）
        const gt = texts.filter(u => inBox(u.p, box) && /^t=\d{1,2}(mm)?$/.test(u.t)).map(u => +/\d+/.exec(u.t)[0]); const gp = pls.filter(g => g.pts.length >= 4 && g.pts.length <= 7).map(g => ({ g, b: bb(g.pts) })).filter(o => rIn(o.b, box) && o.b.w > 120 * k && o.b.w < 450 * k && o.b.h > 100 * k && o.b.h < 450 * k && !rectOf(o.g) && o.g.pts.some((p, i) => i && Math.abs(p[0] - o.g.pts[i - 1][0]) > 0.1 * o.b.w && Math.abs(p[1] - o.g.pts[i - 1][1]) > 0.1 * o.b.h))[0];
        // 有的图节点板没画成一条闭合线：斜切边是一小段 45° 线，两头各接一条竖边、一条横边
        if (gt.length && !gp) for (const g of pls) { if (g.pts.length !== 2 || !inBox(g.pts[0], box) || !inBox(g.pts[1], box)) continue; const [a, b] = g.pts, dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]), e = 1.5 * k; if (dx < 40 * k || dy < 40 * k || dx > 200 * k || dy > 200 * k) continue;
          const at = (p, v) => { let z = 0; for (const q of pls) { if (q === g || q.pts.length !== 2) continue; const [c, d] = q.pts, w = Math.abs(c[0] - d[0]), h = Math.abs(c[1] - d[1]); if ((v ? w : h) > e || (v ? h : w) < 50 * k || (v ? h : w) > 400 * k) continue; if (Math.hypot(c[0] - p[0], c[1] - p[1]) < e || Math.hypot(d[0] - p[0], d[1] - p[1]) < e) z = Math.max(z, v ? h : w); } return z / k; };
          const v = [at(a, 1), at(b, 1)], h = [at(a, 0), at(b, 0)], vv = v[0] && h[1] ? [v[0], h[1]] : v[1] && h[0] ? [v[1], h[0]] : null; if (!vv) continue; const W = Math.round(vv[1] + dx / k), Hh = Math.round(vv[0] + dy / k); out.gus ??= { t: mode(gt), w: W, h: Hh, A: Math.round(W * Hh - dx * dy / 2 / k / k) }; }
        if (gt.length && gp) { out.gus ??= { t: mode(gt), w: Math.round(gp.b.w / k), h: Math.round(gp.b.h / k), A: Math.round(areaOf(gp.g.pts) / k / k) }; } } } }

  // 只写编号的节点（圆圈里“01”“02”）：标题没写“吊车梁与上翼缘连接”，画的却是同一种板（“-12”、10.9s 螺栓、走道板收边角钢）。
  //   旁边写了“3t吊车梁与柱连接节点”的那几个编号已经在上面按吨位读过，不重复
  if (!(out.tops || []).some(t => !t.ton)) { const cap = texts.filter(u => caps.top.test(u.t)), nb = texts.filter(u => /^0\d$/.test(u.t) && !cap.some(c => Math.abs(c.p[1] - u.p[1]) < 6 * u.h && Math.abs(c.p[0] - u.p[0]) < 14 * u.h));
    for (const c of nb) { const H = c.h, up = nb.filter(u => u !== c && Math.abs(u.p[0] - c.p[0]) < 4 * H && u.p[1] > c.p[1]).map(u => u.p[1] - 1.5 * H), box = { x0: c.p[0] - 18 * H, x1: c.p[0] + 18 * H, y0: c.p[1] + 0.5 * H, y1: Math.min(c.p[1] + 22 * H, ...up) }, tx = texts.filter(u => inBox(u.p, box));
      const ts = tx.map(u => /^-(\d{1,2})$/.exec(u.t)).filter(Boolean).map(m => +m[1]); if (!ts.length || !tx.some(u => /^M\d\d[,，]?10\.9s$/i.test(u.t)) || !tx.some(u => /走道|收边角钢|^W\d{2,3}x\d/.test(u.t))) continue;
      const k = kOf(box); if (!k) continue; const z = bolted(box, k); if (z.length) (out.nums ??= []).push({ title: c.raw.trim(), t: mode(ts), sizes: z }); }
    if (out.nums) note('nums', `节点 ${out.nums.map(n => n.title).join('、')}`); }

  // 三、制动板（两条吊车梁之间的走道板）在柱子处的连接：走道板断开多宽、两头端板“-10x150”、柱边异形板“-10”
  for (const c of title('walk')) { const H = c.h, box = { x0: c.p[0] - 30 * H, x1: c.p[0] + 32 * H, y0: c.p[1] + 0.5 * H, y1: c.p[1] + 32 * H }, k = kOf(box); if (!k) continue; const R = rects.filter(r => rIn(r, box));
    const big = R.filter(r => r.h > 500 * k && r.h < 3500 * k && r.w > 400 * k); let gap = 0, wB = 0; for (const a of big) for (const b of big) { const g = b.x0 - a.x1; if (g > 100 * k && g < 1500 * k && near(a.h, b.h, 0.01) && Math.abs(a.y0 - b.y0) < 5 * k && (!gap || g / k < gap)) { gap = Math.round(g / k); wB = Math.round(a.h / k); } }
    const et = texts.map(u => inBox(u.p, box) && /^-(\d{1,2})x(\d{2,3})$/.exec(u.t)).find(Boolean), thin = et && R.filter(r => near(r.w, +et[1] * k, 0.3) && r.h > 400 * k).sort((a, b) => b.h - a.h)[0];
    const pt = texts.map(u => inBox(u.p, box) && /^-(\d{1,2})$/.exec(u.t)).find(Boolean), pg = pls.filter(g => g.closed && g.pts.length >= 6 && g.pts.length <= 14).map(g => ({ b: bb(g.pts), A: areaOf(g.pts) })).filter(o => rIn(o.b, box) && o.b.w > 120 * k && o.b.w < 900 * k && o.b.h > 200 * k && o.b.h < 1500 * k && o.A > 0.75 * o.b.w * o.b.h);
    const grp = mode(pg.map(o => `${Math.round(o.b.w / k)}x${Math.round(o.b.h / k)}`)), colP = pt && pg.find(o => `${Math.round(o.b.w / k)}x${Math.round(o.b.h / k)}` === grp);
    const tp = mode(R.filter(r => r.w >= 90 * k && r.w <= 300 * k && r.h >= 180 * k && r.h <= 700 * k).map(r => `${Math.round(r.w / k)}x${Math.round(r.h / k)}`));
    // 走道板两边的收边角钢：剖面（同一张图、走道节点附近）里“波纹板 / W188x40x2.5”左右各写一个同样的角钢
    const pl = texts.filter(u => /^W\d{2,3}x\d{2,3}x\d/.test(u.t) && Math.hypot(u.p[0] - c.p[0], u.p[1] - c.p[1]) < 45 * H).map(u => { const a = texts.filter(v => /^L\d{2,3}(x\d{2,3})?x\d{1,2}$/.test(v.t) && Math.abs(v.p[0] - u.p[0]) < 25 * u.h && Math.abs(v.p[1] - u.p[1]) < 14 * u.h).map(v => v.t), s = mode(a); return s && a.filter(x => x === s).length >= 2 ? s : null; }).find(Boolean);
    out.walk = { edge: pl || null, gap, wB, end: et ? { t: +et[1], b: +et[2], L: thin ? Math.round(thin.h / k) : wB } : null, col: colP ? { t: +pt[1], w: Math.round(colP.b.w / k), h: Math.round(colP.b.h / k), A: Math.round(colP.A / k / k) } : null, top: tp ? { w: +tp.split('x')[0], L: +tp.split('x')[1] } : null }; note('walk', c.raw.trim()); break; }

  // 四、车挡详图：立面是“外框（含两块翼缘）套内框（腹板）”，正面那块翼缘的外形、剖面里的板厚都按图量
  for (const c of title('stop')) { const H = c.h, box = { x0: c.p[0] - 24 * H, x1: c.p[0] + 24 * H, y0: c.p[1] - 1 * H, y1: c.p[1] + 24 * H }, k = kOf(box); if (!k) continue; const R = rects.filter(r => rIn(r, box));
    let best = null; for (const o of R) { if (o.h < 300 * k || o.h > 1500 * k || o.w < 200 * k || o.w > 1200 * k) continue; const i = R.find(q => q !== o && Math.abs(q.h - o.h) < 2 * k && Math.abs(q.y0 - o.y0) < 2 * k && q.x0 > o.x0 + 4 * k && q.x1 < o.x1 - 4 * k && near(q.x0 - o.x0, o.x1 - q.x1, 0.1) && q.x0 - o.x0 < 45 * k); if (i && (!best || o.w * o.h > best.o.w * best.o.h)) best = { o, i }; }
    if (!best) continue; const { o, i } = best, tf = Math.round((i.x0 - o.x0) / k), hw = Math.round(i.w / k), Hh = Math.round(o.h / k);
    const st = R.filter(r => r.x0 > i.x0 - 2 * k && r.x1 < i.x1 + 2 * k && r.y0 > i.y0 && r.y1 < i.y1 && r.w > 0.9 * i.w && r.h < 40 * k), ts = st.length ? Math.round(st[0].h / k) : 0;
    const tw = mode(R.filter(r => near(r.w, i.w, 0.01) && r.h < 40 * k && r.h >= 5 * k && !st.includes(r)).map(r => Math.round(r.h / k))), fb = R.filter(r => near(r.w, tf * k, 0.05) && r.h >= 80 * k && r.h <= 600 * k).map(r => Math.round(r.h / k)).sort((a, b) => b - a);
    const fr = pls.filter(g => g.closed && g !== o).map(g => ({ b: bb(g.pts), A: areaOf(g.pts) / k / k })).filter(q => Math.abs(q.b.h - o.h) < 2 * k && Math.abs(q.b.y0 - o.y0) < 2 * k && (q.b.x0 > o.x1 || q.b.x1 < o.x0) && q.b.w > 80 * k)[0];
    if (!tw || (!fb.length && !fr)) continue; const b1 = fr ? Math.round(fr.b.w / k) : fb[0], b2 = fb.length ? Math.min(...fb) : b1, A1 = fr ? fr.A : b1 * Hh;
    const parts = [[`腹板 -${tw}x${hw}x${Hh}`, tw * hw * Hh], [`正面翼缘 -${tf}（最宽 ${b1}）x${Hh}`, A1 * tf], [`背面翼缘 -${tf}x${b2}x${Hh}`, b2 * Hh * tf], ...(st.length ? [[`横隔 -${ts}×${st.length * 2} 块`, st.length * 2 * hw * ((b1 + b2) / 2 - tw) / 2 * ts]] : [])];
    out.stop = { kg: +(parts.reduce((a, p) => a + p[1], 0) * RHO).toFixed(1), parts: parts.map(p => `${p[0]} ${(p[1] * RHO).toFixed(1)} kg`), title: c.raw.trim() }; note('stop', c.raw.trim()); break; }
  return out;
}
