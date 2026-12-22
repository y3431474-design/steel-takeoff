// 一张平面代表几座（通用规则）：厂房里的“房中房”、小平台这类独立小结构，平面布置图只画一座、图上不标轴号，
//   实际盖了几座要看柱脚平面：同一种柱脚的位置正好是这张图柱位排列的几份平移（或镜像）拷贝 → 就是几座。
//   只认几何上完全对得上的：每一份都要一个不差，而且把这种柱脚全部用完；数量凑得上、排列对不上的不算。
export function siteCopies({ titles, colSyms, axPos, levelOf, baseFeet, titleOf }) {
  const out = [], dbg = [];
  const isNum = v => /^\d{1,3}(\/\d{1,3})?$/.test(v);
  // 柱脚平面：按编号取位置（同一编号有几张详图的只取一次）
  //   一根柱画了好几个框（底板、柱身、锚栓垫板）时取最大那个的中心
  //   位置取编号旁边画的柱截面/底板小方框的中心，不用编号文字的位置（最边上一排的编号常挪到另一侧写）
  const feet = new Map(), uniq = cs0 => { const cs = []; for (const c of cs0.slice().sort((a, b) => (b[2] || 0) - (a[2] || 0))) if (!cs.some(q => Math.hypot(q[0] - c[0], q[1] - c[1]) < Math.max(100, 0.75 * (q[2] || 0)))) cs.push(c); return cs; }, symU = new Map();
  for (const f of baseFeet || []) { const ls = (f.locations || []).filter(l => l.p); if (ls.length < 4 || feet.has(f.id) && feet.get(f.id).length >= ls.length) continue;
    const pick = size => { const pr = []; ls.forEach((l, i) => { const tt = titleOf(l.p), sy = tt && (symU.get(tt) || symU.set(tt, uniq(colSyms.get(tt) || [])).get(tt)); if (!sy) return;
        for (const q of sy) { if (size && Math.abs(q[2] - size) > 0.1 * size) continue; const d = Math.hypot(q[0] - l.p[0], q[1] - l.p[1]); if (d < 6000) pr.push([d, i, q]); } });
      pr.sort((a, b) => a[0] - b[0]); const uI = new Set(), uQ = new Set(), ps = []; for (const [, i, q] of pr) { if (uI.has(i) || uQ.has(q)) continue; uI.add(i); uQ.add(q); ps.push(q); } return ps; };
    // 同一种柱脚画的框一样大：先看多数是多大，再只在这个大小的框里配（免得配到旁边别的图形上）
    const ps0 = pick(0), cnt = new Map(); for (const q of ps0) { const k = Math.round((q[2] || 0) / 10) * 10; cnt.set(k, (cnt.get(k) || 0) + 1); } const top = [...cnt].sort((a, b) => b[1] - a[1])[0], ps = top && top[1] >= 0.6 * ps0.length ? pick(top[0]) : ps0;
    if (ps.length === ls.length) feet.set(f.id, ps); }
  if (!feet.size) return { out, dbg };
  const views = [];
  for (const [tt, cs0] of colSyms) { if (tt.detail || !/平面|布置|结构(施工)?图/.test(tt.text) || /柱脚|锚栓|基础|立面|剖面/.test(tt.text)) continue;
    if ((axPos.get(tt) || []).some(b => isNum(b.v))) continue; // 标了数字轴号的平面位置是定死的，画几处就是几处
    const cs = uniq(cs0);
    if (cs.length < 4 || cs.length > 200) continue; views.push({ tt, cs, lv: levelOf(tt) }); }
  if (!views.length) return { out, dbg };
  const match = (P, Q, tol) => { // Q 里能取出几份 P 的拷贝，互不重叠；返回每一份用到的 Q 下标
    let best = []; const cell = 500, grid = new Map(), key = (x, y) => Math.floor(x / cell) + ',' + Math.floor(y / cell); Q.forEach((q, i) => { const k = key(q[0], q[1]); (grid.get(k) || grid.set(k, []).get(k)).push(i); });
    const find = (x, y, used) => { const cx = Math.floor(x / cell), cy = Math.floor(y / cell); let b = -1, bd = tol; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of grid.get((cx + i) + ',' + (cy + j)) || []) { if (used.has(k)) continue; const d = Math.hypot(Q[k][0] - x, Q[k][1] - y); if (d <= bd) { bd = d; b = k; } } return b; };
    const used = new Set(), sets = [];
    for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) for (let i = 0; i < Q.length; i++) { if (used.has(i)) continue; const dx = Q[i][0] - sx * P[0][0], dy = Q[i][1] - sy * P[0][1], got = [], u2 = new Set(used); let ok = true;
        for (const p of P) { const k = find(sx * p[0] + dx, sy * p[1] + dy, u2); if (k < 0) { ok = false; break; } u2.add(k); got.push(k); } if (ok) { got.forEach(k => used.add(k)); sets.push(got); } }
    best = sets; return best; };
  const done = new Set();
  for (const v of views) { if (done.has(v)) continue;
    // 同一座结构的上下几层：柱位排列一样的几张图归一组；同一标高画了两张的，说明两座分开画了
    const grp = views.filter(o => o === v || (!done.has(o) && o.cs.length === v.cs.length && match(v.cs, o.cs, 60).length === 1)); grp.forEach(o => done.add(o));
    let hit = null; for (const [id, ps] of feet) { if (ps.length < 2 * v.cs.length || ps.length % v.cs.length) continue; const sets = match(v.cs, ps, 60); dbg.push({ view: v.tt.text, id, cols: v.cs.length, feet: ps.length, copies: sets.length }); if (sets.length * v.cs.length === ps.length) { hit = { id, k: sets.length, n: ps.length }; break; } }
    if (!hit) continue; const byLv = new Map(); for (const o of grp) { const k = o.lv === undefined ? '?' : (+o.lv).toFixed(1); byLv.set(k, (byLv.get(k) || 0) + 1); }
    const drawn = Math.max(...byLv.values()), k = hit.k / drawn; if (!(k >= 2) || k !== Math.round(k)) continue;
    out.push({ titles: grp.map(o => o.tt), k, foot: hit.id, feet: hit.n, cols: v.cs.length, why: `柱脚平面图里 ${hit.id} 有 ${hit.n} 个，位置正好是这张图 ${v.cs.length} 根柱的 ${hit.k} 份一样的排列，这张图只画了${drawn === 1 ? '一座' : ` ${drawn} 座`}` }); }
  return { out, dbg };
}
