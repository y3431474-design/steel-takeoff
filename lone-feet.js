// 柱脚图上有、清单里却没有柱子站在上面的柱脚（v75）
// 刚架立面一榀一榀画，两榀之间单独立的柱（夹层端头、楼梯间旁）不在任何一榀上，只有柱脚平面看得见。
// 做法：柱脚按轴线和刚架配对 → 整排偏开的、和某榀缺的根数正好相等的，算那一榀的 → 平面图里按柱脚数的柱（房中房柱）扣掉
//   → 剩下的就是没有柱子的柱脚，逐个点名。旁边那榀同一排有柱、又看得出只到夹层的，按它的截面和高度补（推算）；看不出来的只点名，不补
import { groundColumns, nid } from './cross-check.js';
const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];

export function loneFeet(R, rows) {
  const feet = (R.baseFeet || []).flatMap(f => (f.locations || []).map(u => ({ id: f.id, p: u.p, axis: u.axis, frame: u.frame && nid(u.frame), grid: u.grid })));
  const total = (R.baseFeet || []).reduce((a, f) => a + (f.bases || 0), 0); if (!feet.length || feet.length !== total) return null; // 柱脚位置没逐个记下来的，不猜
  const g = groundColumns(rows, R), d = total - g.frame - g.plan; if (!(d > 0) || d > Math.max(12, 0.08 * total)) return null;
  // 平面图里从柱底起的柱（房中房柱、楼层柱）也站在柱脚上：哪一两种编号的柱脚加起来正好是这么多根，就是它们的；凑不出整数的不往下猜
  const byId = new Map(); for (const f of R.baseFeet) if (f.bases > 0) byId.set(f.id, (byId.get(f.id) || 0) + f.bases); const offShare = id => { const l = feet.filter(u => u.id === id); return l.filter(u => !(u.axis && u.frame && g.per.has(u.frame))).length / Math.max(1, l.length); };
  let planIds = new Set(); if (g.plan) { const c = [...byId].filter(([id, n]) => n <= g.plan && offShare(id) > 0.3).sort((x, y) => y[1] - x[1]); let hit = c.find(([, n]) => n === g.plan)?.slice(0, 1); for (let i = 0; !hit && i < c.length; i++) for (let j = i + 1; j < c.length; j++) if (c[i][1] + c[j][1] === g.plan) { hit = [c[i][0], c[j][0]]; break; } if (!hit) return { d, lone: [], cols: [], exact: false }; planIds = new Set(hit); }
  // 每根数字轴上该有几根柱、实际配上几个柱脚
  const onAx = new Map(), off = []; for (const u of feet) { if (planIds.has(u.id)) continue; if (u.axis && u.frame && g.per.has(u.frame)) (onAx.get(u.axis) || onAx.set(u.axis, { frame: u.frame, list: [] }).get(u.axis)).list.push(u); else off.push(u); }
  if (!onAx.size) return null;
  // 数字轴在图上是竖着的还是横着的：同一根轴上的柱脚，哪个坐标基本不变
  const spread = k => med([...onAx.values()].filter(o => o.list.length > 2).map(o => { const v = o.list.map(u => u.p[k]); return Math.max(...v) - Math.min(...v); })); if (![...onAx.values()].some(o => o.list.length > 2)) return null;
  const a = spread(0) <= spread(1) ? 0 : 1, b = 1 - a;
  const need = new Map(), cnt = R.frameCnt || {}, cntOf = id => Math.max(0, ...Object.entries(cnt).filter(([k]) => nid(k) === id).map(([, v]) => v));
  for (const [id, xs] of g.per) { const n = cntOf(id), have = [...onAx.values()].filter(o => o.frame === id), want = xs.reduce((s, x) => s + (x.only ? Math.min(n, x.only.length) : n), 0), got = have.reduce((s, o) => s + o.list.length, 0); if (want > got) need.set(id, want - got); }
  const lines = []; for (const u of off.sort((x, y) => x.p[a] - y.p[a])) { const l = lines.at(-1); if (l && Math.abs(u.p[a] - l.c) < 600) { l.list.push(u); l.c = med(l.list.map(q => q.p[a])); } else lines.push({ c: u.p[a], list: [u] }); }
  const left = new Set(off);
  for (const l of lines.slice().sort((x, y) => y.list.length - x.list.length)) { const hit = [...need].filter(([, n]) => n === l.list.length).map(([id]) => id); if (hit.length !== 1) continue; for (const u of l.list) left.delete(u); need.delete(hit[0]); }
  const lone = [...left], out = { d, lone, cols: [], exact: lone.length === d }; if (!out.exact) return out;
  // 补柱：离它最近的那榀刚架，同一排的柱脚 → 立面上同一次序的柱
  const groups = []; for (const u of lone) { const G = groups.find(q => Math.abs(q.c - u.p[a]) < 600); if (G) G.list.push(u); else groups.push({ c: u.p[a], list: [u] }); }
  for (const G of groups) { const nb = [...onAx].map(([ax, o]) => ({ ax, o, c: med(o.list.map(u => u.p[a])) })).filter(q => G.list.every(u => q.o.list.some(v => Math.abs(v.p[b] - u.p[b]) < 600))).sort((x, y) => Math.abs(x.c - G.c) - Math.abs(y.c - G.c))[0]; if (!nb || Math.abs(nb.c - G.c) > 9000) continue;
    const fp = (R.frameParts || []).filter(f => f.vert && !f.brace && !f.outside && !f.insteadOf && nid(f.frame) === nb.o.frame && f.spec && f.gx != null && f.geom?.length && (!f.only || f.only.includes(String(nb.ax))));
    const cs = []; for (const f of fp.sort((x, y) => x.gx - y.gx)) { const y0 = Math.min(...f.geom.flatMap(q => [q[1], q[3]])), l = cs.at(-1), s = f.scale || 1; if (l && f.gx - l.gx < 700 * s) l.seg.push({ f, y0 }); else cs.push({ gx: f.gx, seg: [{ f, y0 }] }); }
    for (const c of cs) { c.seg.sort((x, y) => x.y0 - y.y0); const lv = []; for (const q of c.seg) if (!lv.some(z => Math.abs(z.y0 - q.y0) < 100 * (q.f.scale || 1))) lv.push(q); c.L = lv.reduce((s, q) => s + q.f.len, 0); c.low = c.seg[0].f; c.grid = c.low.grid; }
    const row = nb.o.list.slice().sort((x, y) => x.p[b] - y.p[b]); if (row.length !== cs.length || cs.length < 2) continue;
    // 立面从左到右是平面从小到大还是从大到小：看首尾两根的字母轴
    const L = s => String(s || '').replace(/^\d+\//, '')[0] || '', up = L(cs[0].grid) === L(row[0].grid) || L(cs.at(-1).grid) === L(row.at(-1).grid), dn = L(cs[0].grid) === L(row.at(-1).grid) || L(cs.at(-1).grid) === L(row[0].grid); if (up === dn) continue; if (dn) row.reverse();
    const Lmax = Math.max(...cs.map(c => c.L)), pairs = G.list.map(u => { const i = row.findIndex(v => Math.abs(v.p[b] - u.p[b]) < 600); return i < 0 ? null : { u, c: cs[i], v: row[i] }; }); if (pairs.some(q => !q)) continue;
    // 这几根柱不在刚架上，撑不到屋面：高度取同一排里只到夹层的那根柱；同一组里别的柱（旁边那榀上是通高柱）也只算到这个高度
    const short = pairs.filter(q => q.c.L < 0.75 * Lmax); if (!short.length) { out.cols.push(...pairs.map(q => ({ ...q, len: 0, ax: nb.ax, frame: nb.o.frame }))); continue; }
    const H = Math.min(...short.map(q => q.c.L)); for (const q of pairs) out.cols.push({ u: q.u, spec: q.c.low.spec, len: Math.round(Math.min(H, q.c.L)), full: q.c.L > 1.05 * H, ax: nb.ax, frame: q.c.low.frame, dx: Math.round(Math.abs(q.u.p[a] - q.v.p[a])), H }); }
  return out;
}
