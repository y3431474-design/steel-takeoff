// 逐栋自查：同一栋里，图上两处各写各的数量应该对得上——刚架榀数对轴线、落地柱对柱脚、节点图里不该有成批的梁。
//   每一项都写清“图上有多少、算进去多少、差什么”。估出来的漏量合计超过这栋总量的 3%（验收线），或者刚架榀数对不上，这栋的总量就不能用。
export const nid = s => String(s || '').toUpperCase().replace(/[-－_\s]/g, '').replace(/^([A-Z]+)0+(\d)/, '$1$2');
const T = kg => kg >= 9500 ? `${Math.round(kg / 1000)} 吨` : `${(kg / 1000).toFixed(1)} 吨`;
export const LIMIT = 0.03;

// 落地柱：刚架立面里底端落在柱脚高度的柱（按柱位数，不按截面段数）× 榀数；平面图里从柱底起的柱另算
export function groundColumns(rows, R) {
  const fc = R.frameCnt || {}, cntOf = id => { let n = 0; for (const [k, v] of Object.entries(fc)) if (nid(k) === nid(id)) n = Math.max(n, v); return n; };
  const by = new Map();
  for (const f of R.frameParts || []) { if (!f.vert || f.brace || f.outside || f.insteadOf || f.gx == null || !f.geom?.length) continue; const n = f.nAll || f.n || cntOf(f.frame); if (!(n > 0)) continue;
    const k = nid(f.frame) + '|' + f.sheet + '|' + (f.title?.text || ''), o = by.get(k) || by.set(k, { id: nid(f.frame), n, ps: [] }).get(k); o.ps.push({ x: f.gx, y: Math.min(...f.geom.flatMap(g => [g[1], g[3]])), s: f.scale || 1, L: f.len || 0, only: f.only || null }); }
  let frame = 0; const per = new Map();
  for (const o of by.values()) { const s = o.ps[0].s, cs = []; // 同一根轴线位置上下几段算一根柱，取最低那段的底
    for (const p of o.ps.sort((a, b) => a.x - b.x)) { const l = cs[cs.length - 1]; if (!l || p.x - l.x > 700 * s) cs.push({ x: p.x, y: p.y, L: p.L, only: p.only }); else { l.L += p.L; if (p.y < l.y) l.y = p.y; if (!p.only) l.only = null; } }
    // 柱脚高度 = 柱子总长最多的那一层；同一张图里另画在别的高度的局部立面（只画一两根柱）不能把它带偏
    let y0 = 0, best = -1; for (const c of cs) { const t = cs.reduce((a, d) => a + (d.y > c.y - 100 * s && d.y < c.y + 2500 * s ? d.L : 0), 0); if (t > best) { best = t; y0 = c.y; } }
    const xs = cs.filter(c => c.y > y0 - 2500 * s && c.y < y0 + 2500 * s);
    for (const x of xs) frame += x.only ? Math.min(o.n, x.only.length) : o.n; if (!per.has(o.id)) per.set(o.id, xs); }
  // 平面图里从柱底起的柱；已并到刚架里的（根数减掉了的）、写明是二层以上柱平面的不算
  let plan = 0; for (const r of rows) { if (!r.inc || r.st === 'info' || /[二三四五六七八九]层柱/.test(r.grp || '')) continue; if (r.lowerPoints?.length) plan += Math.min(r.n || 0, r.lowerPoints.filter(u => u && !u.part).length * (r.siteCopy || 1)); else plan += r.groundN || 0; }
  return { frame, plan, per };
}

// ids：完整性核对的编号表；total：这栋总重 kg；colKg：这栋钢柱重 kg
export function crossCheck({ rows, R, total = 0, colKg = 0 }) {
  const items = [], add = (lv, name, want, got, msg, kg = 0) => items.push({ lv, name, want, got, msg, kg });
  const g = groundColumns(rows, R), cols = g.frame + g.plan;
  // ① 画了立面、平面图上却没有的刚架编号（榀数对轴线在核对页里从原图重新数，见 verify.js 的 recountFrames）
  { const N = Object.values(R.frameCnt || {}).reduce((a, b) => a + (b || 0), 0), drawn = new Set((R.frameParts || []).filter(f => !f.wallCol).map(f => nid(f.frame))), zero = [...drawn].filter(id => !(R.frameParts || []).some(f => nid(f.frame) === id && f.n > 0));
    if (N && zero.length) add('warn', '没找到位置的刚架', `${drawn.size} 种`, `${drawn.size - zero.length} 种`, `${zero.slice(0, 6).join('、')} 画了立面，平面图上没找到这个编号，按 1 榀计`); }
  // ② 落地柱 ↔ 柱脚
  const feet = (R.baseFeet || []).reduce((a, f) => a + (f.bases || 0), 0);
  // 楼梯柱也有自己的柱脚，但不在刚架立面和柱平面上，清单里在楼梯剖面那边计：柱脚多出来的先拿它抵
  const stair = rows.reduce((a, r) => a + (r.inc && r.st !== 'info' && !r.footDet && /^(G|L)?TZ-?\d/i.test(r.id || '') ? r.n || 0 : 0), 0);
  if (feet && cols) { const d = feet - cols, each = cols ? colKg / cols : 0, tol = Math.max(3, 0.03 * feet);
    if (feet < 0.7 * cols) add('skip', '柱子对柱脚', feet, cols, `柱脚图上写了编号的柱脚只有 ${feet} 个，比柱子（${cols} 根）少得多，多半没逐个标，这一项核不了`);
    else if (Math.abs(d) <= tol) add('ok', '柱子对柱脚', feet, cols, `柱脚 ${feet} 个，落地柱 ${cols} 根`); // 差一两根也不放过：核对页里点名（loneFeet）
    else if (d > 0 && stair && d - stair <= tol) { add('ok', '柱子对柱脚', feet, cols, `柱脚 ${feet} 个，落地柱 ${cols} 根，另外楼梯柱算了 ${stair} 根，多出来的 ${d} 个柱脚按楼梯柱的看`); items[items.length - 1].stair = stair; }
    else if (d < 0) add('warn', '柱子对柱脚', feet, cols, `柱脚 ${feet} 个，落地柱却算了 ${cols} 根，多 ${-d} 根，可能有柱子重复，或柱脚图没全标`);
    else { // 差在哪：按数字轴比每榀刚架下面的柱脚数和立面上的落地柱数；不在刚架轴线上的柱脚按编号列
      const perAx = new Map(), off = new Map(); for (const f of R.baseFeet || []) for (const u of f.locations || []) { const id = u.frame && nid(u.frame); if (u.axis && id && g.per.has(id)) { const k = u.axis; const o = perAx.get(k) || perAx.set(k, { id, n: 0 }).get(k); o.n++; } else off.set(f.id, (off.get(f.id) || 0) + 1); }
      const sh = []; for (const [ax, o] of perAx) { const xs = g.per.get(o.id), c = xs.filter(x => !x.only || x.only.includes(String(ax))).length; if (o.n > c) sh.push([ax, o.n, c]); } sh.sort((a, b) => (b[1] - b[2]) - (a[1] - a[2]));
      const tx = [...(off.size ? [`不在刚架轴线上的柱脚 ${[...off].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => `${k} ${n} 个`).join('、')}`] : []), ...(sh.length ? [`${sh.slice(0, 4).map(([a, n, c]) => `${a} 轴柱脚 ${n} 个、刚架立面只有 ${c} 根柱`).join('；')}`] : [])];
      // 少的多半是边上的小柱（雨棚柱、门柱、附跨柱）：柱脚板轻的柱子也轻，按柱脚板重量的比例折算，不拿主刚架柱的平均重硬乘
      const fk = f => (f.kg || 0) + (f.kgQ || 0), all = (R.baseFeet || []).filter(f => f.bases > 0 && fk(f) > 0), avg = all.reduce((a, f) => a + fk(f) * f.bases, 0) / Math.max(1, all.reduce((a, f) => a + f.bases, 0));
      const few = (R.baseFeet || []).filter(f => (f.locations || []).some(u => !(u.axis && u.frame && g.per.has(nid(u.frame))))).map(f => [f.id, f.bases, fk(f) > 0 && avg > 0 ? Math.min(1, fk(f) / avg) : 1]).sort((a, b) => a[2] - b[2]); let left = d, eq = 0; for (const [, n, k] of few) { const t = Math.min(left, n); eq += t * k; left -= t; } eq += left;
      add('miss', '柱子对柱脚', feet, cols, `柱脚 ${feet} 个，只算到 ${cols} 根落地柱，少 ${d} 根${few.length && few[0][2] < 0.6 ? `，多半是边上的小柱（柱脚最小的是 ${few.slice(0, 2).filter(x => x[2] < 0.6).map(x => `${x[0]} ${x[1]} 个`).join('、')}），图上要是没写这些柱子的截面，得您补上规格` : ''}${tx.length ? '。先看：' + tx.join('；') : ''}`, eq * each); } }
  // ③ 节点图、详图里成批的梁柱编号：节点图只画一两根做示例，一张图里同一个编号出现 8 处以上，多半是旁边的平面图被错认成了它
  { const by = new Map(), frameId = /^(GJ|GJL|RF|KJ|GWJ)-?\d/i; for (const r of rows) { if (r.inc && r.st !== 'dup' || frameId.test(r.id || '') || !(r.n >= 8) || !r.spec?.wPerM || !(r.len > 1500) || !/节点|详图|大样|示意/.test(r.grp || '') || /构件详图|刚架|吊车梁|楼梯|支撑详图/.test(r.grp)) continue; const o = by.get(r.grp) || by.set(r.grp, { kg: 0, ids: [] }).get(r.grp); o.kg += r.n * r.len / 1000 * r.spec.wPerM; o.ids.push(`${r.id} ${r.n} 处`); }
    for (const [t, o] of by) if (o.kg > 1000) add('miss', '节点图里有成批构件', '', '', `「${t}」里有 ${o.ids.slice(0, 4).join('、')} 没有计入，节点图不会有这么多，可能是旁边的平面图被认成了它`, o.kg); }
  const missKg = items.reduce((a, i) => a + (i.lv === 'miss' ? i.kg : 0), 0), big = total > 0 && missKg > LIMIT * total;
  for (const i of items) if (i.lv === 'miss') i.lv = big && i.kg > 0.5 * LIMIT * total ? 'bad' : 'warn';
  const lv = items.some(i => i.lv === 'bad') || big ? 'bad' : items.some(i => i.lv === 'warn') ? 'warn' : 'ok';
  return { items, lv, missKg, raw: { frameCols: g.frame, planCols: g.plan, feet } };
}

// 两栋图面几乎一样，算出来却差很多：多半有一栋没读全。list：[{label, W(kg), cats}]；pairs：分栋时算的两张图相似度 [{a, b, sim, cover}]（a、b 是栋的序号）
export function compareBuildings(list, pairs) {
  const out = []; for (const p of pairs || []) { const A = list[p.a], B = list[p.b]; if (!A || !B || !(A.W > 0) || !(B.W > 0) || p.sim < 0.9 || p.cover < 0.7) continue; const d = Math.abs(A.W - B.W) / Math.max(A.W, B.W), lo = A.W < B.W ? A : B, hi = lo === A ? B : A;
    const df = Object.keys({ ...A.cats, ...B.cats }).map(k => [k, (hi.cats[k] || 0) - (lo.cats[k] || 0)]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).filter(x => Math.abs(x[1]) > 0.002 * hi.W).slice(0, 3);
    const msg = `${A.label} 和 ${B.label} 的图几乎一样（相似度 ${Math.round(p.sim * 100)}%），算出来 ${T(A.W)} 和 ${T(B.W)}，差 ${(d * 100).toFixed(1)}%`;
    out.push({ a: p.a, b: p.b, lv: d > LIMIT ? 'bad' : 'ok', d, msg: msg + (d > LIMIT ? `。${lo.label} 少的主要是 ${df.map(([k, v]) => `${k} ${T(Math.abs(v))}`).join('、')}，多半没读全` : '，对得上') }); }
  return out;
}
