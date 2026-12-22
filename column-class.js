// 钢柱细分（用户 2026-12-22 定的分法，只管柱子，梁不按这个分）：
//   三块板焊的 H 型柱 → H型钢柱；热轧 H 型钢（HW/HM/HN/HT 或写明热轧）→ 热轧H型钢柱；T型柱；十字柱；格构柱；
//   方形、矩形柱：长边 400 以上 → 箱型柱；长边 400 及以下、壁厚 ≥16 → 箱型柱；其余 → 方管柱。圆管 → 圆管柱。
//   柱脚板件、牛腿、柱上节点板跟着它所在的那根柱走。
export const COL_CLASSES = ['H型钢柱', '热轧H型钢柱', 'T型柱', '十字柱', '格构柱', '箱型柱', '方管柱', '圆管柱'];
export const isColClass = c => COL_CLASSES.includes(c);
const nid = s => String(s || '').toUpperCase().replace(/[-－_\s]/g, '').replace(/^([A-Z]+)0+(\d)/, '$1$2');
export const isRolled = s => /(?:^|[^A-Z])H\s*[WMNT]\s*\d|热[轧扎]/i.test(String(s || ''));
// 箱形/方管：长边和壁厚
export const boxSide = sp => { const d = sp?.dims || {}; return { side: Math.max(d.b || 0, d.h || 0), t: d.t || Math.max(d.tf || 0, d.tw || 0) }; };
export const boxClass = sp => { const { side, t } = boxSide(sp); return side > 400 || t >= 16 ? '箱型柱' : '方管柱'; };
export function specClass(sp, text = '') {
  const k = sp?.kind; if (!k) return null;
  if (k === 'BOX') return boxClass(sp); if (k === 'PIPE') return '圆管柱'; if (k === 'CROSS') return '十字柱'; if (k === 'T') return 'T型柱';
  if (/^(H|H2|BU|I)$/.test(k)) return (sp.mult || 1) > 1 ? '格构柱' : k === 'I' || isRolled(text) || isRolled(sp.text) ? '热轧H型钢柱' : 'H型钢柱';
  if (k === 'SUM' && /^\s*十字/.test(sp.text || '')) return '十字柱'; return null;
}
export function frameColClass(f, R) {
  if (f.lat || f.onLat) return '格构柱'; if (f.how === '十字柱') return '十字柱';
  const a = (R?.addOns || []).find(o => o.host === f); if (a) return a.kind === 'T' ? 'T型柱' : '十字柱';
  return specClass(f.spec, f.text) || 'H型钢柱';
}
// 每榀刚架的落地柱：从左到右，记下是哪一类、在哪根字母轴上
function groundByFrame(R) {
  const by = new Map(); for (const f of R.frameParts || []) { if (!f.vert || f.brace || f.outside || f.insteadOf || f.gx == null || !f.geom?.length) continue; const k = nid(f.frame), o = by.get(k) || by.set(k, []).get(k); o.push({ f, x: f.gx, y: Math.min(...f.geom.flatMap(g => [g[1], g[3]])), s: f.scale || 1 }); }
  const out = new Map(); for (const [k, ps] of by) { const y0 = Math.min(...ps.map(p => p.y)), s = ps[0].s, cols = []; // 同一根柱上下几段只要有一段是格构/十字/T，整根都是
    for (const p of ps.slice().sort((a, b) => a.y - b.y)) { const c = cols.find(c => Math.abs(c.x - p.x) <= 700 * s), cls = frameColClass(p.f, R); if (c) { if (/格构|十字|T型/.test(cls) && !/格构|十字|T型/.test(c.cls)) c.cls = cls; } else if (p.y < y0 + 2500 * s) cols.push({ x: p.x, cls, only: p.f.only || null, grid: null }); }
    const ax = (ps[0].f.sectionAxes || []); for (const [s1, x] of ax) { const c = cols.filter(c => !c.grid).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0]; if (c && Math.abs(c.x - x) <= 1500 * s) c.grid = s1; }
    out.set(k, cols); }
  return out;
}
// 柱脚板件行：每个柱脚站的是哪一类柱。同一编号的柱脚分属两类柱时记下各有几个（汇总和导出时按个数分开列，行本身不拆，总重不变）
export function annotateAttachments(rows, R, classOf) {
  const G = groundByFrame(R), wt = new Map(); for (const r of rows) { if (!r.inc || r.footDet || r.spec?.kind === 'SUM') continue; const c = classOf(r); if (isColClass(c)) wt.set(c, (wt.get(c) || 0) + (r.n || 0) * (r.len || 0) * (r.spec?.wPerM || 0)); }
  const main = [...wt].sort((a, b) => b[1] - a[1])[0]?.[0] || 'H型钢柱', memo = new Map();
  const classesOf = det => { if (memo.has(det)) return memo.get(det); const cnt = new Map(), add = c => cnt.set(c, (cnt.get(c) || 0) + 1); let un = 0;
    const cp = (R.siteCopies || []).find(c => c.foot === det.id), cpRow = cp && rows.find(r => r.inc && cp.titles.includes(r.grp) && isColClass(classOf(r))), cpCls = cpRow && classOf(cpRow);
    for (const u of det.locations || []) { if (cpCls) { add(cpCls); continue; } const cols = u.frame && G.get(nid(u.frame)); if (!cols) { un++; continue; }
      const hit = cols.find(c => c.grid && c.grid === u.grid); if (hit) { add(hit.cls); continue; }
      const rest = cols.filter(c => !c.grid && (!c.only || c.only.includes(String(u.axis)))), cs = new Set(rest.map(c => c.cls)); if (cs.size === 1) { add([...cs][0]); continue; }
      // 抗风柱站在 1/B、2/C 这种分轴线上，立面里没有这个轴号，剩下的柱又不止一类：同一根数字轴上这种柱脚有几个，就看哪一类柱正好剩几根
      const n = det.locations.filter(v => v.frame === u.frame && v.axis === u.axis && !cols.some(c => c.grid && c.grid === v.grid)).length, fit = [...cs].filter(k => rest.filter(c => c.cls === k).length === n); if (n > 1 && fit.length === 1) add(fit[0]); else un++; }
    // 没对上柱位的：跟同编号里对上的多数走；一个都没对上就归到最重的那一类
    un += Math.max(0, (det.bases || 0) - (det.locations || []).length); const none = !cnt.size, top = [...cnt].sort((a, b) => b[1] - a[1])[0]?.[0] || main; if (un) cnt.set(top, (cnt.get(top) || 0) + un);
    const o = { cs: [...cnt].sort((a, b) => b[1] - a[1]), none }; memo.set(det, o); return o; };
  for (const r of rows) { r.colMix = undefined; if (!/柱/.test(r.sumFix || '') || r.lattice || r.colCls) continue;
    if (r.footDet) { const o = classesOf(r.footDet); r.colKind = o.cs[0]?.[0] || main; r.colGuess = o.none; if (o.cs.length > 1 && o.cs.reduce((a, c) => a + c[1], 0) === r.n) r.colMix = o.cs; }
    else if (r.spec?.kind === 'SUM' && !/^\s*十字/.test(r.spec.text || '')) { r.colKind = main; r.colGuess = true; } }
  return main;
}
