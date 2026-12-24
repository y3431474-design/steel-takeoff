// 围护算量里的结构图：读轴网、檩条、刚架、标高，再和建筑图逐项核对。只读图上写的和画的，不写死某一栋。
const near = (a, b, t) => Math.abs(a - b) <= t;
const main = s => /^(?:\d{1,2}|[A-Z])$/.test(s);

// 排成一行或一列的轴号：[{ dir:'x'|'y', c: 另一方向坐标, p: [{ s, v }] }]
function gridRuns(F) {
  const C = F.C.filter(c => c.r > 300 && c.r < 3000), A = F.T.filter(t => main(t.s)).flatMap(t => { const c = C.find(c => Math.hypot(c.x - t.x, c.y - t.y) < 1.3 * c.r); return c ? [{ s: t.s, x: c.x, y: c.y }] : []; }), out = [];
  for (const [dir, o] of [['x', 'y'], ['y', 'x']]) for (const re of [/\d/, /[A-Z]/]) {
    const L = A.filter(a => re.test(a.s)).sort((p, q) => p[o] - q[o] || p[dir] - q[dir]), rows = [];
    for (const a of L) { const r = rows[rows.length - 1]; if (r && near(r[0][o], a[o], 150)) r.push(a); else rows.push([a]); }
    for (const r of rows) { r.sort((p, q) => p[dir] - q[dir]); let run = []; const push = () => { if (run.length > 2) out.push({ dir, c: run[0][o], p: run.map(a => ({ s: a.s, v: a[dir] })) }); run = []; };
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
  return { is: heads.length > 1, runs, purlins: purlinsOf(F, runs), size, canopy, levels, beams, plans, joint: { roof: F.phr.some(t => /屋面檩条伸缩缝/.test(t.s)), wall: F.phr.some(t => /墙檩条伸缩缝|墙面檩条伸缩缝/.test(t.s)) }, deckNote: F.phr.map(t => t.s.match(/[^，,。；;]*楼承板[^，,。；;]*/)?.[0]).find(Boolean) || null };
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
