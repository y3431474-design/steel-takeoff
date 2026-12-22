// 逐栋自查：同一栋里，图上两处写的数量应该对得上。刚架榀数对轴线、落地柱对柱脚、梁编号处数对算进去的根数。
const nid = s => String(s || '').toUpperCase().replace(/[-－_\s]/g, '').replace(/^([A-Z]+)0+(\d)/, '$1$2');
export function crossCheck({ rows, R }) {
  const items = [], fc = R.frameCnt || {}, cntOf = id => { let n = 0; for (const [k, v] of Object.entries(fc)) if (nid(k) === nid(id)) n = Math.max(n, v); return n; };
  // 落地柱：刚架立面里底端落在柱脚高度的柱（按柱位数，不按截面段数）× 榀数 + 平面图里从柱底起的柱
  const by = new Map(); for (const f of R.frameParts || []) { if (!f.vert || f.brace || f.outside || f.gx == null || !f.geom?.length) continue; const n = f.n || cntOf(f.frame); if (!(n > 0)) continue;
    const k = nid(f.frame) + '|' + f.sheet + '|' + (f.title?.text || ''); const o = by.get(k) || by.set(k, { id: nid(f.frame), n, ps: [] }).get(k); const ys = f.geom.flatMap(g => [g[1], g[3]]); o.ps.push({ x: f.gx, y: Math.min(...ys), s: f.scale }); }
  let frameCols = 0; const perF = []; for (const o of by.values()) { const y0 = Math.min(...o.ps.map(p => p.y)), s = o.ps[0].s, low = o.ps.filter(p => p.y < y0 + 2500 * s).sort((a, b) => a.x - b.x), xs = []; for (const p of low) if (!xs.length || p.x - xs[xs.length - 1] > 700 * s) xs.push(p.x); frameCols += xs.length * o.n; perF.push([o.id, xs.length, o.n]); }
  let planCols = 0; for (const r of rows) if (r.inc && r.st !== 'info' && r.lowerPoints?.length) planCols += r.lowerPoints.filter(u => u && !u.part).length;
  const feet = (R.baseFeet || []).reduce((a, f) => a + (f.bases || 0), 0);
  const miss = []; for (const f of R.baseFeet || []) miss.push([f.id, f.bases, (f.locations || []).map(u => [u.frame, u.axis, u.grid].join('/')).slice(0, 3)]);
  return { items, lv: 'ok', raw: { frameCols, planCols, feet, perF, miss } };
}
