// 围护算量里的结构图：读轴网、檩条、刚架、标高，再和建筑图逐项核对。只读图上写的和画的，不写死某一栋。
const near = (a, b, t) => Math.abs(a - b) <= t;
const main = s => /^(?:\d{1,2}|[A-Z])$/.test(s);

// 排成一行或一列的轴号：[{ dir:'x'|'y', c: 另一方向坐标, p: [{ s, v }] }]
function gridRuns(F, min = 3) {
  const C = F.C.filter(c => c.r > 300 && c.r < 3000), A = F.T.filter(t => main(t.s)).flatMap(t => { const c = C.find(c => Math.hypot(c.x - t.x, c.y - t.y) < 1.3 * c.r); return c ? [{ s: t.s, x: c.x, y: c.y }] : []; }), out = [];
  for (const [dir, o] of [['x', 'y'], ['y', 'x']]) for (const re of [/\d/, /[A-Z]/]) {
    const L = A.filter(a => re.test(a.s)).sort((p, q) => p[o] - q[o] || p[dir] - q[dir]), rows = [];
    for (const a of L) { const r = rows[rows.length - 1]; if (r && near(r[0][o], a[o], 150)) r.push(a); else rows.push([a]); }
    for (const r of rows) { r.sort((p, q) => p[dir] - q[dir]); let run = []; const push = () => { if (run.length >= min) out.push({ dir, c: run[0][o], p: run.map(a => ({ s: a.s, v: a[dir] })) }); run = []; };
      for (const a of r) { const z = run[run.length - 1]; if (z && a.s === z.s && a[dir] - z[dir] < 100) continue; if (z && (a[dir] - z[dir] > 60000 || run.some(b => b.s === a.s))) push(); run.push(a); } push(); } }
  return out;
}
// 一串轴号和建筑图的轴网对得上几根，最大差多少米。左右、上下翻过来画的也认
function fit(run, names, pos) {
  const P = names.map((s, i) => ({ s, v: pos[i] })).filter(p => main(p.s)), M = new Map(run.p.map(p => [p.s, p.v])), K = P.filter(p => M.has(p.s)); if (K.length < 3) return null;
  const a = K[0], b = K[K.length - 1], sg = Math.sign((M.get(b.s) - M.get(a.s)) * (b.v - a.v)) || 1; let d = 0, at = '';
  for (const k of K) { const e = Math.abs((M.get(k.s) - M.get(a.s)) * sg - (k.v - a.v)); if (e > d) { d = e; at = k.s; } }
  return { run, n: K.length, all: P.length, d: d / 1000, at, miss: P.filter(p => !M.has(p.s)).map(p => p.s) };
}
const best = (runs, names, pos) => runs.map(r => fit(r, names, pos)).filter(Boolean).sort((a, b) => (a.d > .05) - (b.d > .05) || b.n - a.n || a.d - b.d)[0] || null;

// 屋面檩条布置：每根通长檩条离第一根字母轴多远。防火吊顶的侧板要固定在檩条上，宽度得靠它定
function purlinsOf(F, runs) {
  const by = new Map(); for (const s of F.L) { if (!/檩条/.test(s.ly) || s.box[3] - s.box[1] > 3 || s.box[2] - s.box[0] < 3000) continue; const y = Math.round(s.box[1]); (by.get(y) || by.set(y, []).get(y)).push(s.box); }
  const out = []; for (const r of runs) { if (r.dir !== 'y' || r.p[0].s !== 'A') continue; const y0 = r.p[0].v, span = r.p[r.p.length - 1].v - y0, off = [];
    for (const [y, B] of by) { if (y < y0 - 1000 || y > y0 + span + 1000) continue; const L = B.filter(b => b[2] > r.c - 350000 && b[0] < r.c + 350000).reduce((t, b) => t + b[2] - b[0], 0); if (L > 50000) off.push({ d: (y - y0) / 1000, L }); }
    const Ls = off.map(o => o.L).sort((p, q) => p - q), M = Ls[Ls.length >> 1] || 0, O = off.filter(o => o.L > .8 * M).map(o => o.d).sort((p, q) => p - q), axes = r.p.map(p => (p.v - y0) / 1000);
    if (O.length > 10 && !out.some(o => near(o.span, span / 1000, .01) && o.axes.length === axes.length && o.axes.every((d, i) => near(d, axes[i], .05)) && o.off.length === O.length && o.off.every((d, i) => near(d, O[i], .01)))) out.push({ span: span / 1000, axes, off: O }); }
  return out;
}

// 屋面檩条布置图旁边没有轴号的：把一张图上又长又平行的檩条收成一组，留给建筑图按总跨去对（两头的檩条对称地压在两边轴线外）
function purlinRowsOf(F) {
  const S = F.L.filter(s => /檩条/.test(s.ly) && s.box[3] - s.box[1] < 3 && s.box[2] - s.box[0] > 3000).map(s => s.box).sort((a, b) => a[0] - b[0]), G = [];
  for (const b of S) { const g = G[G.length - 1]; if (g && b[0] < g.r + 3000) { g.B.push(b); g.r = Math.max(g.r, b[2]); } else G.push({ B: [b], r: b[2] }); }
  return G.filter(g => g.B.length > 20).flatMap(g => { const by = []; for (const b of g.B.sort((p, q) => p[1] - q[1])) { const o = by[by.length - 1]; if (o && b[1] - o.y < 40) { o.S.push([b[0], b[2]]); } else by.push({ y: b[1], S: [[b[0], b[2]]] }); }
    return [by.map(o => { const S = o.S.sort((p, q) => p[0] - q[0]); let L = 0, e = -Infinity; for (const [p, q] of S) { L += Math.max(0, q - Math.max(p, e)); e = Math.max(e, q); } return { y: o.y, L }; })]; });
}
// 用总跨和总长在没有轴号的檩条图上定位：最外两根都是通长檩条、伸出两边轴线一样多、再往外没有通长的，只有一种摆法才算对上
export function purlinFit(rows, span, len) {
  const hit = []; for (const R of rows) { const A = R.filter(o => o.L > .8 * len && o.L < 1.1 * len), full = A.filter(o => o.L > .97 * len); if (full.length < 11) continue;
    const p = full[0], q = full[full.length - 1], e = (q.y - p.y - span) / 2; if (e >= 0 && e <= 500) hit.push(A.filter(o => o.y >= p.y && o.y <= q.y).map(o => (o.y - p.y - e) / 1000)); }
  return hit.length && hit.every(h => h.length === hit[0].length && h.every((d, i) => near(d, hit[0][i], .05))) ? { off: hit[0], span: span / 1000 } : null;
}

// 刚架立面图上梁分几段：截面写在尺寸链下面，一段一个；尺寸链加起来要正好等于总跨，对不上就不用
function segsOf(F, Q, a, b, flat) {
  const Y = Math.max(...Q.map(q => q.y)), S = Q.filter(q => near(q.y, Y, 300)), D = F.T.filter(t => flat(t) && /^\d{3,5}$/.test(t.s) && t.y > Y && t.y - Y < 1500 && t.x > a && t.x < b).sort((p, q) => p.x - q.x); let x = a; const out = [];
  for (const d of D) { const L = +d.s, q = S.filter(q => q.x > x - 500 && q.x < x + L); if (q.length !== 1 || Math.abs(d.x - x - L / 2) > .3 * L + 300) return null; const m = q[0].s.match(/^H(\d+)(?:~(\d+))?/); out.push({ a: x, b: x + L, h0: +m[1], h1: +(m[2] || m[1]), s: q[0].s }); x += L; }
  return out.length && near(x, b, 20) ? out : null;
}
// 防火墙旁边那根刚架梁，在 from~to（离第一根轴，毫米）这一段里每段多长、平均多高
function wrapOf(b, names, pos, from, to) {
  const M = new Map(b.run.p.map(p => [p.s, p.v])), i = names.findIndex(s => M.has(s)), j = names.length - 1 - [...names].reverse().findIndex(s => M.has(s)), sg = Math.sign((M.get(names[j]) - M.get(names[i])) * (pos[j] - pos[i])), f = v => (v - M.get(names[i])) * sg + pos[i] - pos[0], out = [];
  for (const s of b.seg || []) { const p = f(s.a), q = f(s.b), lo = Math.max(Math.min(p, q), from), hi = Math.min(Math.max(p, q), to); if (hi - lo < 1) continue; const h = v => s.h0 + (s.h1 - s.h0) * (v - p) / (q - p); out.push({ L: Math.round(hi - lo) / 1000, h: Math.round((h(lo) + h(hi)) / 2) / 1000, s: s.s, lo }); }
  return out.sort((a, b) => a.lo - b.lo);
}

// 夹层结构平面：没画板边线、只画了钢梁的，由钢梁和钢柱围出楼板的外边（报价部规则：无板边线时算到柱外皮）。
// 梁格里没有次梁的大空格是可能的楼梯洞，是不是洞由建筑图的楼梯线来定
function mezzOf(F, runs) {
  const out = [], one = (V, t) => { const o = []; for (const v of [...V].sort((a, b) => a - b)) if (!o.length || v - o[o.length - 1] > t) o.push(v); return o; };
  for (const t of F.phr) { if (t.r || t.s.length > 30 || !/平面.{0,4}?(布置)?图/.test(t.s) || !/(二|三|四)层|夹层|平台|楼面/.test(t.s) || /荷载|柱脚|柱平面|屋面|檩条|支撑|基础|楼梯|吊顶|LT/.test(t.s)) continue;
    const run = runs.filter(r => r.dir === 'x' && /\d/.test(r.p[0].s) && r.c > t.y && r.c - t.y < 15000 && t.x > r.p[0].v - 5000 && t.x < r.p[r.p.length - 1].v + 5000).sort((a, b) => a.c - b.c)[0]; if (!run) continue;
    const N = F.phr.filter(q => q.y < t.y && t.y - q.y < 7000 && q.x > t.x - 15000 && q.x < t.x + 25000 && /(板顶|梁顶|板面)标高|楼板厚度?为/.test(q.s)), val = q => { const m = q?.s.match(/([\d.]+)\s*m?\s*$/); return m ? +m[1] : null; }, thk = +(N.map(q => q.s.match(/厚度?为?\s*(\d{2,3})\s*mm/)?.[1]).find(Boolean) || 0) / 1000;
    const top = val(N.find(q => /板(顶|面)标高/.test(q.s))), bt = val(N.find(q => /梁顶标高/.test(q.s))), lv = top ?? (bt != null && thk ? +(bt + thk).toFixed(3) : null); 
    const x0 = run.p[0].v, x1 = run.p[run.p.length - 1].v; let S = [], skew = 0, tot = 0;
    for (const l of F.L) { if (!/梁/.test(l.ly) || /吊车|雨|楼梯|屋/.test(l.ly) || l.box[0] < x0 - 3000 || l.box[2] > x1 + 3000 || l.box[1] < run.c || l.box[3] > run.c + 75000) continue; for (let i = 1; i < l.P.length; i++) { const [a, b] = [l.P[i - 1], l.P[i]], L = Math.hypot(a[0] - b[0], a[1] - b[1]); if (L < 800) continue; tot += L; const hz = near(a[1], b[1], 5), vt = near(a[0], b[0], 5); if (!hz && !vt) { skew += L; continue; } S.push({ hz, at: hz ? a[1] : a[0], a: Math.min(a[hz ? 0 : 1], b[hz ? 0 : 1]), b: Math.max(a[hz ? 0 : 1], b[hz ? 0 : 1]) }); } }
    if (S.length < 6 || skew > .05 * tot) continue;
    const Y = S.map(s => s.hz ? [s.at, s.at] : [s.a, s.b]).sort((a, b) => a[0] - b[0]); let hi = Y[0][1]; for (const [a, b] of Y) { if (a - hi > 5000) break; hi = Math.max(hi, b); } S = S.filter(s => (s.hz ? s.at : s.b) <= hi + 1); // 上面另一张图的梁不要
    const xs = one(S.filter(s => !s.hz).map(s => s.at), 150), ys = one(S.filter(s => s.hz).map(s => s.at), 150); if (xs.length < 2 || ys.length < 2) continue;
    const B = [xs[0], ys[0], xs[xs.length - 1], ys[ys.length - 1]], O = [...B]; let cols = 0;
    for (const l of F.L) { const b = l.box; if (!/柱/.test(l.ly) || b[2] - b[0] > 1500 || b[3] - b[1] > 1500 || b[2] < B[0] - 300 || b[0] > B[2] + 300 || b[3] < B[1] - 300 || b[1] > B[3] + 300) continue; cols++; O[0] = Math.min(O[0], b[0]); O[1] = Math.min(O[1], b[1]); O[2] = Math.max(O[2], b[2]); O[3] = Math.max(O[3], b[3]); }
    // 梁格：两格之间有梁就断开，没有梁就并成一格
    const has = (hz, at, a, b) => S.filter(s => s.hz === hz && near(s.at, at, 150)).reduce((n, s) => n + Math.max(0, Math.min(s.b, b) - Math.max(s.a, a)), 0) > .5 * (b - a), seen = new Set(), faces = [], K = (i, j) => i + ',' + j;
    for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) { if (seen.has(K(i, j))) continue; const st = [[i, j]], C = []; seen.add(K(i, j)); while (st.length) { const [u, v] = st.pop(); C.push([u, v]); for (const [p, q, hz, at, a, b] of [[u + 1, v, false, xs[u + 1], ys[v], ys[v + 1]], [u - 1, v, false, xs[u], ys[v], ys[v + 1]], [u, v + 1, true, ys[v + 1], xs[u], xs[u + 1]], [u, v - 1, true, ys[v], xs[u], xs[u + 1]]]) if (p >= 0 && q >= 0 && p + 1 < xs.length && q + 1 < ys.length && !seen.has(K(p, q)) && !has(hz, at, a, b)) { seen.add(K(p, q)); st.push([p, q]); } }
      const U = C.map(c => c[0]), V = C.map(c => c[1]), f = [xs[Math.min(...U)], ys[Math.min(...V)], xs[Math.max(...U) + 1], ys[Math.max(...V) + 1]]; faces.push({ b: f, rect: C.length === (Math.max(...U) - Math.min(...U) + 1) * (Math.max(...V) - Math.min(...V) + 1), d: Math.min(f[2] - f[0], f[3] - f[1]) }); }
    // 外圈缺梁、围不住的，不算一整块板
    if (!['0', '1', '2', '3'].every(k => has(k % 2 === 1, B[k], B[(+k + 1) % 2], B[(+k + 1) % 2 + 2]))) continue;
    const D = faces.map(f => f.d).sort((a, b) => a - b), md = D[D.length >> 1], gap = faces.filter(f => f.rect && f.d > 1.8 * md).map(f => f.b.map((v, i) => near(v, B[i], 1) ? O[i] : v)), e = v => Math.round(v) / 1000;
    out.push({ title: t.s, lv, cols, run, a: e(O[2] - O[0]), c: e(O[3] - O[1]), x: O[0], gaps: gap.map(b => ({ x: b[0] - O[0], y: b[1] - O[1], a: e(b[2] - b[0]), c: e(b[3] - b[1]) })) }); }
  return out;
}

// 双柱（两根轴线离得比平常柱距近得多）中间，檩条一根根都断开的，就是伸缩缝，图上不一定写字。
// 断开的檩条分布超过 30m 的是屋面檩条，30m 以内的是墙檩
function brokeOf(F, runs) {
  const out = { roof: new Set(), wall: new Set() }, B = F.L.filter(s => /檩条/.test(s.ly) && s.box[3] - s.box[1] < 5 && s.box[2] - s.box[0] > 1000).map(s => s.box);
  for (const r of runs) { if (r.dir !== 'x' || !/\d/.test(r.p[0].s) || r.p.length < 6) continue; const D = r.p.slice(1).map((p, i) => p.v - r.p[i].v), md = [...D].sort((a, b) => a - b)[D.length >> 1];
    D.forEach((d, i) => { if (d > .4 * md || d < 300) return; const a = r.p[i].v, b = r.p[i + 1].v, mid = (a + b) / 2, L = B.filter(q => q[2] > a - 1500 && q[2] < mid + 50 && q[0] < a - 1000 && Math.abs(q[1] - r.c) < 200000), R = B.filter(q => q[0] > mid - 50 && q[0] < b + 1500 && q[2] > b + 1000), Y = [];
      for (const q of L) if (!Y.some(y => near(y, q[1], 20)) && R.some(z => near(z[1], q[1], 5) && z[0] - q[2] > 20) && !B.some(z => near(z[1], q[1], 5) && z[0] < a - 500 && z[2] > b + 500)) Y.push(q[1]);
      Y.sort((p, q) => p - q); const key = [r.p[i].s, r.p[i + 1].s].sort((p, q) => p - q).join('-'); let g = []; const done = () => { if (g.length > 3) out[g[g.length - 1] - g[0] > 30000 ? 'roof' : 'wall'].add(key); g = []; }; for (const y of Y) { if (g.length && y - g[g.length - 1] > 6000) done(); g.push(y); } done(); }); }
  return { roof: [...out.roof], wall: [...out.wall] };
}
// 图名带标高的夹层、机房结构平面（“5.370m 夹层平面布置图”）：没画板边线的，量钢柱外皮围的长和宽
function outlOf(F, runs) {
  const out = [], C = F.L.filter(l => { const w = l.box[2] - l.box[0], h = l.box[3] - l.box[1]; return l.P.length >= 12 && l.P.length <= 13 && l.closed && w > 100 && w < 1200 && h > 100 && h < 1200 && !/梁|标注|轴/.test(l.ly); }).map(l => l.box);
  for (const t of F.phr) { const m = !t.r && t.s.length < 36 && t.s.match(/^\+?(\d{1,2}\.\d{3})\s*m\s*.{0,14}平面布置图/); if (!m) continue; const near1 = r => r.dir === 'x' && /\d/.test(r.p[0].s) && r.c > t.y && r.c - t.y < 25000 && t.x > r.p[0].v - 5000 && t.x < r.p[r.p.length - 1].v + 5000, run = runs.flatMap(r => { const o = [[]]; r.p.forEach((p, i) => { if (i && Math.abs(+p.s - +r.p[i - 1].s) !== 1) o.push([]); o[o.length - 1].push(p); }); return o.filter(p => p.length > 1).map(p => ({ ...r, p })); }).filter(near1).sort((a, b) => a.c - b.c)[0];
    const thk = +(F.phr.filter(q => q.y < t.y && t.y - q.y < 3000 && Math.abs(q.x - t.x) < 15000).map(q => q.s.match(/板厚度?为?\s*(\d{2,3})\s*mm/)?.[1]).find(Boolean) || 0) / 1000, x0 = run ? run.p[0].v : t.x - 3000, x1 = run ? run.p[run.p.length - 1].v : t.x + 11000, I = C.filter(b => b[0] > x0 - 1200 && b[2] < x1 + 1200 && b[1] > t.y && b[3] < t.y + 60000).sort((a, b) => a[1] - b[1]); if (I.length < 4) continue;
    const G = [I[0]]; let hi = I[0][3]; for (const b of I.slice(1)) { if (b[1] - hi > 14000) break; G.push(b); hi = Math.max(hi, b[3]); } if (G.length < 4) continue; const B = [Math.min(...G.map(b => b[0])), Math.min(...G.map(b => b[1])), Math.max(...G.map(b => b[2])), Math.max(...G.map(b => b[3]))];
    if (![[0, 1], [2, 1], [0, 3], [2, 3]].every(([i, j]) => G.some(b => Math.abs(b[i] - B[i]) < 400 && Math.abs(b[j] - B[j]) < 400))) continue; // 四个角都要有柱子
    if (F.L.some(l => /板边/.test(l.ly) && l.box[0] < B[2] && l.box[2] > B[0] && l.box[1] < B[3] && l.box[3] > B[1] && l.box[2] - l.box[0] + l.box[3] - l.box[1] > .5 * (B[2] - B[0] + B[3] - B[1]))) continue; // 画了板边线的不用柱外皮
    out.push({ title: t.s.replace(/\s*1\s*[:：]\s*\d+$/, ''), lv: +(+m[1] + thk).toFixed(3), a: Math.round(B[2] - B[0]) / 1000, c: Math.round(B[3] - B[1]) / 1000 }); }
  return out;
}
export function structOf(F) {
  const heads = F.phr.filter(t => /(柱脚|锚栓|柱网|刚架|檩条|钢梁|柱间支撑|结构及?支?撑?|楼(承)?板).{0,6}(布置图|立面图)/.test(t.s) && t.s.length < 30), runs = gridRuns(F), size = { wall: new Map(), roof: new Map() };
  // 构件表：一行里写着“墙面檩条 / 屋面檩条”和截面 C250x75x20x2.0
  const names = F.phr.filter(t => /^(墙面|屋面)檩条$/.test(t.s)); for (const t of F.phr) { const m = t.s.match(/^[CZ](\d{3})[xX×*]\d+[xX×*]/); if (!m) continue; const q = names.filter(n => near(n.y, t.y, 1.5 * t.h) && n.x < t.x && t.x - n.x < 40 * t.h).sort((a, b) => b.x - a.x)[0]; if (q) { const M = size[q.s[0] === '墙' ? 'wall' : 'roof'], h = +m[1] / 1000; M.set(h, (M.get(h) || 0) + 1); } }
  // 构件表里“雨篷梁”那一行的 H 型钢高度
  const canopy = new Map(), cn = F.phr.filter(t => /^雨[篷棚蓬]梁$/.test(t.s)); for (const t of F.phr) { const m = t.s.match(/^H(\d{3})[xX×*]\d+[xX×*]/); if (m && cn.some(n => near(n.y, t.y, 1.5 * t.h) && n.x < t.x && t.x - n.x < 40 * t.h)) canopy.set(+m[1] / 1000, (canopy.get(+m[1] / 1000) || 0) + 1); }
  const levels = new Map(); for (const t of F.phr) if (/^[+]?\d+\.\d{3}$/.test(t.s)) levels.set(+t.s, (levels.get(+t.s) || 0) + 1);
  const id = s => { const m = s.match(/^GJ-?0?(\d+)$/); return m ? +m[1] : null; }, flat = t => near(Math.sin(t.rot || 0), 0, .1);
  const marks = F.T.filter(t => id(t.s) != null), secs = F.T.filter(t => flat(t) && /^H\d+(~\d+)?[xX×]\d+[xX×]/.test(t.s)), beams = [], plans = [];
  for (const r of runs.filter(r => r.dir === 'x' && /[A-Z]/.test(r.p[0].s))) { const a = r.p[0].v, b = r.p[r.p.length - 1].v, t = marks.filter(t => t.x > a && t.x < b && t.y < r.c && r.c - t.y < 6000).sort((p, q) => q.y - p.y)[0]; if (!t) continue;
    const Q = secs.filter(q => q.x > a - 3000 && q.x < b + 3000 && q.y > r.c && q.y - r.c < 45000), H = Q.flatMap(q => q.s.match(/^H(\d+)(?:~(\d+))?/).slice(1).filter(Boolean).map(Number)); if (H.length) beams.push({ id: id(t.s), nm: t.s, run: r, lo: Math.min(...H), hi: Math.max(...H), seg: segsOf(F, Q, a, b, flat) }); }
  for (const r of runs.filter(r => r.dir === 'x' && /\d/.test(r.p[0].s))) for (const l of runs) { if (l.dir !== 'y' || !/[A-Z]/.test(l.p[0].s) || Math.abs(l.c - r.p[0].v) > 60000) continue; const y0 = l.p[0].v, y1 = l.p[l.p.length - 1].v; if (Math.min(Math.abs(r.c - y0), Math.abs(r.c - y1)) > 40000) continue;
    const at = new Map(); for (const t of marks) if (t.y > y0 && t.y < y1) { const p = r.p.find(p => near(p.v, t.x, 1200)); if (p) at.set(p.s, id(t.s)); } if (at.size > 2) plans.push({ run: r, col: l, at }); }
  return { is: heads.length > 1, runs, mezz: mezzOf(F, gridRuns(F, 2)), outl: outlOf(F, gridRuns(F, 2)), purlins: purlinsOf(F, runs), purlinRows: purlinRowsOf(F), size, canopy, levels, beams, plans, col: { st: F.phr.filter(t => /^(?:夹层)?钢柱$|^GKZ?\d|框架柱[BH]\d/.test(t.s.trim())).length, rc: F.phr.filter(t => /^KZ\d|(?:钢筋)?混凝土(?:框架)?柱(?![顶脚])|[砼]柱(?![顶脚])/.test(t.s.trim())).length }, joint: { roof: F.phr.some(t => /屋面檩条伸缩缝/.test(t.s)), wall: F.phr.some(t => /墙檩条伸缩缝|墙面檩条伸缩缝/.test(t.s)), broke: brokeOf(F, runs) }, girtRooms: [...new Set(F.phr.map(t => t.s.replace(/\s/g, '').match(/^([\u4e00-\u9fa5]{2,8}?)(?:外?墙面?)檩条布置图/)?.[1]).filter(q => q && !/轴|屋面/.test(q)))], deckNote: F.phr.map(t => t.s.match(/[^，,。；;]*楼承板[^，,。；;]*/)?.[0]).find(Boolean) || null };
}

// 轴号认得出、间距却对不上，就是放错了楼栋的结构图
export const wrongStruct = (S, xl, ax, yl, ay) => { const runs = S.flatMap(s => s.runs), a = best(runs, xl, ax), b = best(runs, yl, ay); return !!(a && a.d > .05 || b && b.d > .05); };

// 建筑图和结构图逐项核对。A：建筑图读到的东西；S：放进来的几份结构图
export function crossStruct(A, S) {
  const rows = [], add = (what, a, b, res, why = '') => rows.push({ what, a, b, res, why }), runs = S.flatMap(s => s.runs), pick = (names, pos) => best(runs, names, pos);
  let same = true; const wraps = [], gx = pick(A.xl, A.ax), gy = pick(A.yl, A.ay);
  for (const [nm, g, names, pos] of [['数字轴', gx, A.xl, A.ax], ['字母轴', gy, A.yl, A.ay]]) { const P = names.filter(main), tot = `${P[0]}-${P[P.length - 1]} 轴，共 ${P.length} 根，总长 ${(Math.abs(pos[pos.length - 1] - pos[0]) / 1000).toFixed(2)}m`;
    if (!g) { same = false; add(`轴网（${nm}）`, tot, '没找到能对上的轴号', '不一致', '可能放错了楼栋的结构图'); } else if (g.d > .05) { same = false; add(`轴网（${nm}）`, tot, `${g.at} 轴差 ${g.d.toFixed(2)}m`, '不一致', '可能放错了楼栋，或者两张图版本不同'); } else add(`轴网（${nm}）`, tot, g.miss.length ? `对上 ${g.n} 根，结构图没有 ${g.miss.join('、')} 轴` : `${g.n} 根全对上`, '一致'); }
  const one = k => { const M = new Map(); for (const s of S) for (const [h, n] of s.size[k]) M.set(h, (M.get(h) || 0) + n); return [...M].sort((a, b) => b[1] - a[1]).map(a => a[0]); }, wall = one('wall'), roof = one('roof');
  if (!wall.length) add('墙檩高度', A.purlin != null ? `填的 ${A.purlin}m` : '没填', '没读到墙面檩条截面', '没核'); else if (A.purlin == null) add('墙檩高度', '没填，墙长现在按图上外墙线算', `构件表 ${wall.map(h => h + 'm').join('、')}`, '没核', '填上墙檩高度后，墙长和屋面按轴线加两边墙檩算'); else add('墙檩高度', `填的 ${A.purlin}m`, `构件表 ${wall.map(h => h + 'm').join('、')}`, wall.some(h => near(h, A.purlin, .005)) ? '一致' : '不一致');
  if (A.eave != null) { const L = new Set(S.flatMap(s => [...s.levels.keys()])), h = roof[0], e = h != null ? +(A.eave - h).toFixed(3) : null; if (e != null && L.has(e)) add('檐口标高', `建筑 ${A.eave.toFixed(3)}m`, `钢梁顶 ${e.toFixed(3)}m + 屋面檩条 ${h}m`, '一致'); else if (L.has(+A.eave.toFixed(3))) add('檐口标高', `建筑 ${A.eave.toFixed(3)}m`, `也写着 ${A.eave.toFixed(3)}m`, '一致'); else { const q = [...L].filter(v => near(v, A.eave, 1)).sort((a, b) => a - b); add('檐口标高', `建筑 ${A.eave.toFixed(3)}m`, q.length ? `附近的标高有 ${q.map(v => v.toFixed(3)).join('、')}m` : '没读到接近的标高', '没核', '两边标的可能不是同一个点，请人工看一眼'); } }
  if (A.arcSlabs || A.strSlabs) add('楼承板', `填充 ${A.arcSlabs} 块`, `板边线 ${A.strSlabs} 块`, A.arcSlabs === A.strSlabs ? '一致' : A.strSlabs ? '不一致' : '没核', A.strSlabs ? '面积按结构图板边线算' : '结构图没读到楼板布置图，面积按建筑图填充算，可能偏小');
  if (A.ceil?.length) { add('屋面防火吊顶宽度', '详图两侧各 2m', A.purlinOk ? '读到屋面檩条位置，沿檩条方向的墙做到 2m 外第一根' : '没读到这一栋的屋面檩条布置', A.purlinOk ? '一致' : '没核', A.purlinOk ? '' : '宽度按两侧各 2m 算，可能偏小');
    const plan = S.flatMap(s => s.plans).find(p => { const f = fit(p.col, A.yl, A.ay), g = fit(p.run, A.xl, A.ax); return f && g && f.d < .05 && g.d < .05; }), B = S.flatMap(s => s.beams);
    for (const w of A.ceil) { const m = plan?.at.get(w.ax); if (m == null) continue; const b = B.filter(b => b.id === m).find(b => { const f = fit(b.run, A.yl, A.ay); return f && f.d < .05 && f.n === f.all; }); wraps.push({ ax: w.ax, nm: b?.nm || 'GJ' + m, seg: b?.seg ? wrapOf(b, A.yl, A.ay, w.from, w.to) : null }); add(`${w.ax}轴防火墙旁边的屋面梁`, A.wrap ? '详图画了包覆钢梁的防火吊顶' : '详图没画包梁', `有同方向的刚架 ${b?.nm || 'GJ' + m}${b ? `，梁高 ${b.lo === b.hi ? b.lo : b.lo + '~' + b.hi}` : ''}`, A.wrap ? '待确认' : '一致', A.wrap ? '详图画了包板。包不包请在“包钢梁的防火板”那一项勾选' : ''); } }
  return { rows, same, wall, roof, wraps };
}
