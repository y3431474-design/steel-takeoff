// 围护算量：读图。把 DWG 摊平成线、文字、填充，再认出平面、立面、剖面、门窗表。
// 与结构算量完全独立，不引用也不改动结构算量的任何文件。所有尺寸单位为图上的毫米。

const mul = (m, k) => [m[0] * k[0] + m[2] * k[1], m[1] * k[0] + m[3] * k[1], m[0] * k[2] + m[2] * k[3], m[1] * k[2] + m[3] * k[3], m[0] * k[4] + m[2] * k[5] + m[4], m[1] * k[4] + m[3] * k[5] + m[5]];
const at = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
export const boxOf = P => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of P) { if (x < a) a = x; if (x > c) c = x; if (y < b) b = y; if (y > d) d = y; } return [a, b, c, d]; };
export const areaOf = P => { let s = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; s += p[0] * q[1] - q[0] * p[1]; } return Math.abs(s) / 2; };
export const inside = (P, x, y) => { let r = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [a, b] = P[i], [c, d] = P[j]; if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) r = !r; } return r; };
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const plain = s => String(s ?? '').replace(/\\[A-Za-z]+[^;\\{}]*;/g, '').replace(/\\P/g, '\n').replace(/[{}]/g, '').replace(/%%[pP]/g, '±').replace(/%%%/g, '%').replace(/%%[cC]/g, 'φ');

export function flattenArch(db) {
  const off = new Set(db.tables.LAYER.entries.filter(l => l.off || l.frozen).map(l => l.name));
  const B = new Map(db.tables.BLOCK_RECORD.entries.map(b => [b.name, b]));
  const L = [], T = [], H = [], C = []; let skipped = 0;
  const go = (es, m, pl, dep) => {
    for (const e of es) {
      let ly = e.layer ?? '0'; if (ly === '0' && pl) ly = pl;
      if (e.isVisible === false || off.has(ly)) continue;
      const M = (e.extrusionDirection?.z ?? 1) < 0 && e.type !== 'LINE' ? mul(m, [-1, 0, 0, 1, 0, 0]) : m;
      const add = (P, closed, w = 0) => { const Q = P.map(p => at(M, p[0], p[1])); if (Q.length > 1) L.push({ ly, P: Q, closed: !!closed, box: boxOf(Q), w: w * Math.hypot(M[0], M[1]), c: e.colorIndex }); };
      switch (e.type) {
        case 'LINE': add([[e.startPoint.x, e.startPoint.y], [e.endPoint.x, e.endPoint.y]]); break;
        case 'LWPOLYLINE': case 'POLYLINE2D': case 'POLYLINE': {
          const v = (e.vertices || []).map(q => [q.x, q.y]); if (v.length < 2) break;
          const cl = !!((e.flag || 0) & 513) || (v.length > 3 && Math.hypot(v[0][0] - v[v.length - 1][0], v[0][1] - v[v.length - 1][1]) < 1);
          add(v, cl, e.constantWidth || 0); break; }
        case 'CIRCLE': { const c = at(M, e.center.x, e.center.y); C.push({ ly, x: c[0], y: c[1], r: e.radius * Math.hypot(M[0], M[1]) }); break; }
        case 'TEXT': case 'ATTRIB': { const q = e.type === 'TEXT' ? e : (typeof e.text === 'object' ? e.text : e); const s = plain(q.text).trim(); if (!s || !q.startPoint) break;
          const p = at(M, q.startPoint.x, q.startPoint.y); T.push({ ly, x: p[0], y: p[1], h: (q.textHeight || 0) * Math.hypot(M[2], M[3]), rot: (q.rotation || 0) + Math.atan2(M[1], M[0]), s }); break; }
        case 'MTEXT': { const s = plain(e.text).trim(); if (!s) break; const p = at(M, e.insertionPoint.x, e.insertionPoint.y), h = e.textHeight * Math.hypot(M[2], M[3]);
          T.push({ ly, x: p[0], y: p[1] - h, h, rot: (e.rotation || 0) + Math.atan2(M[1], M[0]), s }); break; }
        case 'DIMENSION': { const b = B.get(e.name); if (b && dep < 12) go(b.entities, M, ly, dep + 1); break; }
        case 'HATCH': {
          const loops = [], txtBox = new Set(); // txtBox：填充避开文字留的框，不是洞
          for (const bp of e.boundaryPaths || []) {
            const n0 = loops.length; if (bp.vertices?.length) loops.push(bp.vertices.map(q => at(M, q.x, q.y)));
            else { const P = []; for (const g of bp.edges || []) if (g.start && g.end) { P.push(at(M, g.start.x, g.start.y)); } if (P.length > 2) loops.push(P); }
            if (loops.length > n0 && (bp.boundaryPathTypeFlag & 8)) txtBox.add(loops[n0]); }
          if (!loops.length) break;
          const d = e.definitionLines?.length === 1 ? e.definitionLines[0] : null; let step = 0, org = null;
          const mod = d && !(d.numberOfDashLengths > 0) ? Math.hypot(d.offset.x, d.offset.y) * Math.hypot(M[0], M[1]) : 0; // 排板线间距，横着竖着都算
          if (d && Math.abs(Math.cos(d.angle)) < 1e-3 && !(d.numberOfDashLengths > 0)) { step = Math.abs(d.offset.x) * Math.hypot(M[0], M[1]); org = at(M, d.base.x, d.base.y)[0]; }
          const box = boxOf(loops.flat()); H.push({ ly, mod, pat: String(e.patternName || '').replace(/,.*$/, ''), step, org, loops, txtBox, box, area: areaOf(loops[0]) }); break; }
        case 'INSERT': {
          const b = B.get(e.name); if (!b) { skipped++; break; }
          const c = Math.cos(e.rotation || 0), s = Math.sin(e.rotation || 0), sx = e.xScale ?? 1, sy = e.yScale ?? 1;
          if (dep < 12) for (let i = 0; i < Math.max(1, e.columnCount || 1); i++) for (let j = 0; j < Math.max(1, e.rowCount || 1); j++) {
            const ox = i * (e.columnSpacing || 0), oy = j * (e.rowSpacing || 0);
            let k = [c * sx, s * sx, -s * sy, c * sy, e.insertionPoint.x + c * ox - s * oy, e.insertionPoint.y + s * ox + c * oy];
            k = mul(k, [1, 0, 0, 1, -b.basePoint.x, -b.basePoint.y]); go(b.entities, mul(M, k), ly, dep + 1); }
          else skipped++;
          for (const a of e.attribs || []) go([{ ...a, type: 'ATTRIB' }], m, ly, dep + 1);
          break; } } } };
  go(db.entities, [1, 0, 0, 1, 0, 0], null, 0);
  return { L, T, H, C, skipped };
}

// 同一行上挨着写的字拼成一句（门窗编号“FM 丙 1522”、标高“8.650 ( 檐口 )”常被拆成几段）
const FULL = /(?:F[MC][甲乙丙]?|F?GM[甲乙丙]?|F?JLM|JM|TLM|BYC|XC[A-Z]?|C|M)\d{4}/;
function phrases(T, gap = 1.2) {
  const G = [[], [], [], []], out = [];
  for (const t of T) { const r = Math.round(t.rot / (Math.PI / 2)) & 3, u = [Math.cos(t.rot), Math.sin(t.rot)]; G[r].push({ ...t, a: t.x * u[0] + t.y * u[1], b: -t.x * u[1] + t.y * u[0], r }); }
  for (const g of G) { g.sort((p, q) => p.b - q.b); const lines = []; // 基线差不到半个字高的算同一行
    for (const t of g) { const l = lines[lines.length - 1]; if (l && t.b - l[l.length - 1].b < .25 * Math.max(t.h, 1) && t.b - l[0].b < .5 * Math.max(t.h, 1)) l.push(t); else lines.push([t]); }
    for (const l of lines) { l.sort((p, q) => p.a - q.a || p.s.localeCompare(q.s)); let cur = null;
      for (const t of l) { const w = [...t.s].reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? 1 : .62), 0) * t.h;
        if (cur && Math.abs(t.a - cur.a0) < t.h * .3 && t.s === cur.last) continue; // 同一处重复写了两遍
        const two = cur && FULL.test(cur.s) && /^[A-Z甲乙丙]/.test(t.s); // 前面已经是完整的门窗编号，后面是另一个编号
        if (cur && !two && t.a - cur.end < gap * t.h && t.a - cur.end > -1.1 * t.h && Math.abs(t.h - cur.h) < .4 * t.h) { cur.s += t.s; cur.end = Math.max(cur.end, t.a + w); cur.last = t.s; cur.a0 = t.a; }
        else { cur = { s: t.s, x: t.x, y: t.y, h: t.h, r: t.r, ly: t.ly, a0: t.a, end: t.a + w, last: t.s }; out.push(cur); } } } }
  return out;
}

const KIND = s => /立面图/.test(s) ? 'elev' : /剖面图/.test(s) ? 'sect' : /屋(顶|面)[层]?.{0,3}平面图/.test(s) ? 'roof' : /(一|首|底|1)层.{0,4}平面图/.test(s) ? 'ground' : /平面图/.test(s) ? 'floor' : null;

// 先按常见画法认；一套都认不出，再放宽一次（柱距大、图名写在图的右下角外面）
export function readSheets(F) { const s = readOnce(F, false); return s.length ? s : readOnce(F, true); }
function readOnce(F, loose) {
  const { T, C } = F;
  // 轴号：圆圈里的数字或字母，成排的是一组
  const big = C.filter(c => c.r > 200 && c.r < 3000), cell = new Map(), key = (x, y) => Math.floor(x / 3000) + ',' + Math.floor(y / 3000);
  for (const c of big) { const k = key(c.x, c.y); (cell.get(k) || cell.set(k, []).get(k)).push(c); }
  const lab = new Map();
  for (const t of T) { if (!/^(\d{1,2}|[A-Z]{1,2}|\d?-?[A-Z]|\d{1,2}\/(?:\d{1,2}|[A-Z]{1,2}))$/.test(t.s)) continue; let best = null;
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const c of cell.get(key(t.x + i * 3000, t.y + j * 3000)) || []) { const d = Math.hypot(c.x - t.x, c.y - t.y); if (d < c.r * 1.3 && (!best || d < best.d)) best = { c, d }; }
    if (best) { const k = Math.round(best.c.x / 20) + ',' + Math.round(best.c.y / 20), was = lab.get(k), two = new Set([...(was?.two || []), t.s]); lab.set(k, { s: t.s, x: best.c.x, y: best.c.y, r: best.c.r, two }); } }
  // 圆圈里分开写着一个数字、一个字母的是分轴号（2/A）。同一排里字母重了才这样改名，免得把“1区A轴”也改掉
  const subName = p => { const T2 = [...(p.two || [])], n = T2.filter(s => /^\d{1,2}$/.test(s)), a = T2.filter(s => /^[A-Z]{1,2}$/.test(s)); return n.length === 1 && a.length === 1 ? n[0] + '/' + a[0] : null; };
  const fixSub = r => { const N = r.pts.map(p => (subName(p) || p.s).split('/').pop()), cnt = s => N.filter(x => x === s).length; r.pts = r.pts.map((p, i) => { const s = subName(p); return s && cnt(N[i]) > 1 && r.pts.some((q, j) => N[j] === N[i] && !subName(q)) ? { ...p, s } : p; }); return r; };
  const line = (ax, o) => { const G = [...lab.values()].sort((a, b) => a[o] - b[o] || a[ax] - b[ax]), rows = [];
    // 同一排轴号的坐标常差零点几毫米，先后次序会乱；一个轴号能把两截接上时要并成一排，不能各算各的
    for (const p of G) { const hit = rows.filter(r => Math.abs(r.at - p[o]) < Math.max(50, .2 * p.r) && Math.min(...r.pts.map(q => Math.abs(q[ax] - p[ax]))) < (loose ? 36000 : 20000)), r = { at: hit[0]?.at ?? p[o], pts: [...hit.flatMap(r => r.pts), p] };
      for (const h of hit) rows.splice(rows.indexOf(h), 1); rows.push(r); }
    return rows.filter(r => r.pts.length >= 2).map(fixSub).map(r => { r.pts.sort((a, b) => a[ax] - b[ax]); r.lo = r.pts[0][ax]; r.hi = r.pts[r.pts.length - 1][ax]; return r; }); };
  const rowsAll = line('x', 'y'), colsAll = line('y', 'x'), rows = rowsAll.filter(r => r.pts.length >= 3), cols = colsAll.filter(r => r.pts.length >= 3);
  const P = phrases(T); F.phr = P;
  const titles = []; for (const t of P) { const k = KIND(t.s); if (k && t.r === 0 && t.s.length < 30 && !titles.some(u => u.kind === k && Math.hypot(u.x - t.x, u.y - t.y) < 10 * t.h)) titles.push({ kind: k, s: t.s, x: t.x, y: t.y, h: t.h }); }
  const views = [], bare = [];
  for (const t of titles) { // 图名上方最近、左右盖得住它的那排轴号
    const r = rows.filter(r => t.x > r.lo - 2000 && t.x < r.hi + 2000 && r.at > t.y && r.at - t.y < .4 * (r.hi - r.lo)).sort((a, b) => a.at - b.at)[0]
      // 图名写在平面图右下角外面，比下面那排轴号还高：找挨着它的那排轴号
      || (loose && t.kind !== 'elev' && t.kind !== 'sect' ? rows.filter(r => t.x > r.hi && t.x < r.hi + .06 * (r.hi - r.lo) && t.y >= r.at && t.y - r.at < .06 * (r.hi - r.lo)).sort((a, b) => b.at - a.at)[0] : null); if (!r || views.some(v => v.row === r)) continue;
    if (r.hi - r.lo < 10000) continue; const v = { kind: t.kind, title: t.s, x: t.x, y: t.y, h: t.h, row: r, x0: r.lo, x1: r.hi };
    if (t.kind === 'elev' || t.kind === 'sect') { v.y0 = r.at; v.y1 = Infinity; }
    else { const top = rows.filter(q => q.at > r.at + 1000 && Math.abs(q.lo - r.lo) < 100 && q.pts.length >= r.pts.length - 1).sort((a, b) => a.at - b.at)[0]; if (!top) continue;
      const c = cols.filter(q => q.lo > r.at && q.hi < top.at && q.at > r.lo - (r.hi - r.lo) && q.at < r.hi + (r.hi - r.lo)).sort((a, b) => b.pts.length - a.pts.length)[0]; v.y0 = r.at; v.y1 = top.at; if (!c) { bare.push(v); continue; }
      v.col = c; }
    views.push(v); }
  // 有的平面图没画字母轴号：同一份图里有一张数字轴线、上下尺寸都一样的平面图，就借它的字母轴号
  for (const v of bare) { const u = views.find(u => u.col && u.kind === v.kind && u.row.pts.length === v.row.pts.length && Math.abs((u.y1 - u.y0) - (v.y1 - v.y0)) < 5 && u.row.pts.every((p, i) => Math.abs((p.x - u.x0) - (v.row.pts[i].x - v.x0)) < 5)); if (!u) continue;
    const dx = v.x0 - u.x0, dy = v.y0 - u.y0; v.col = { ...u.col, at: u.col.at + dx, lo: u.col.lo + dy, hi: u.col.hi + dy, pts: u.col.pts.map(p => ({ ...p, x: p.x + dx, y: p.y + dy })) }; v.lent = true; views.push(v); }
  for (const v of views) if (v.y1 === Infinity) { const up = views.filter(u => u !== v && u.y > v.row.at && u.x0 < v.x1 && u.x1 > v.x0).map(u => u.y); v.y1 = Math.min(v.row.at + .9 * (v.x1 - v.x0), ...up); }
  // 一套图：离得近的几张图归一套
  const sets = [];
  for (const v of views) { const W = v.x1 - v.x0; const hit = sets.filter(s => s.views.some(u => Math.abs(u.x0 - v.x0) < 3 * W && Math.abs(u.y0 - v.y0) < 4 * W)); const s = { views: [v] };
    for (const h of hit) { s.views.push(...h.views); sets.splice(sets.indexOf(h), 1); } sets.push(s); }
  // 两套图（提资图、方案图）左右挨着放时会并成一套：里面有几张一样的一层平面，就按离哪张近拆开
  // 两套图上下叠着放：每张图归它上面最近的那张一层平面（一套图都是平面在上、立面剖面往下排；反过来排的归下面最近的）
  for (const s of [...sets]) { const g = s.views.filter(v => v.kind === 'ground' && s.views.some(u => u !== v && u.kind === 'ground' && u.row.pts.length === v.row.pts.length && Math.abs((u.x1 - u.x0) - (v.x1 - v.x0)) < 100)).sort((a, b) => a.y0 - b.y0); if (g.length < 2) continue;
    if (!g.every((v, i) => !i || (Math.abs(v.x0 - g[0].x0) < .2 * (v.x1 - v.x0) && v.y0 > g[i - 1].y1))) continue; const down = s.views.some(v => v.y1 < g[0].y0), part = g.map(() => ({ views: [] }));
    for (const v of s.views) { let b = g.indexOf(v); if (b < 0) b = down ? g.findIndex(q => q.y0 > v.y0) : g.findLastIndex(q => q.y0 < v.y0); part[b < 0 ? (down ? g.length - 1 : 0) : b].views.push(v); } sets.splice(sets.indexOf(s), 1, ...part); }
  for (const s of [...sets]) { const g = s.views.filter(v => v.kind === 'ground' && s.views.some(u => u !== v && u.kind === 'ground' && u.row.pts.length === v.row.pts.length && Math.abs((u.x1 - u.x0) - (v.x1 - v.x0)) < 100)); if (g.length < 2) continue;
    const part = g.map(() => ({ views: [] })), far = (v, q) => Math.hypot((v.x0 + v.x1 - q.x0 - q.x1) / 2, (v.y0 - q.y0) / 4); for (const v of s.views) { let b = 0; g.forEach((q, i) => { if (far(v, q) < far(v, g[b])) b = i; }); part[b].views.push(v); } sets.splice(sets.indexOf(s), 1, ...part); }
  const full = sets.filter(s => s.views.some(v => v.kind === 'ground') && s.views.some(v => v.kind === 'elev'));
  for (const s of full) { const X0 = Math.min(...s.views.map(v => v.x0)), X1 = Math.max(...s.views.map(v => v.x1)), Y1 = Math.max(...s.views.map(v => v.y1)), W = X1 - X0, h = Math.max(...s.views.map(v => v.h));
    const near = P.filter(t => t.r === 0 && t.h > 5 * h && /厂房|仓库|号|#|方案|车间|提资/.test(t.s) && t.x > X0 - 2.5 * W && t.x < X1 + W && t.y > Y1 - W && t.y < Y1 + 5 * W).sort((a, b) => (/方案图/.test(b.s) - /方案图/.test(a.s)) || a.y - b.y);
    s.name = near[0]?.s || '未命名'; s.box = [X0 - W, Math.min(...s.views.map(v => v.y)) - 1.2 * W, X1 + 1.2 * W, Y1 + .4 * W]; s.score = (/方案图/.test(s.name) ? 100 : 0) + s.views.length; }
  // 局部平面图（例如只画 1-2 轴的夹层）：图名写着“平面图”，上面最近的一排轴号只有几根，按轴号对得上一层平面的才收，不当成整层平面
  for (const s of full) { const g = s.views.find(v => v.kind === 'ground' && v.col); s.parts = []; if (!g) continue; const gx = new Map(g.row.pts.map(p => [p.s, p.x - g.x0])), gy = new Map(g.col.pts.map(p => [p.s, p.y - g.y0]));
    // 只画一跨的夹层，字母轴号常常只标一个：一头只有一个对得上的字母轴号，就用它定位，上边界用竖向轴线画到的地方
    const lvIn = b => { const N = new Map(); for (const q of P) if (/^\+?\d{1,2}\.\d{3}$/.test(q.s) && +q.s > 1 && q.x > b.x0 && q.x < b.x1 && q.y > b.y0 && q.y < b.y1) N.set(+q.s, (N.get(+q.s) || 0) + 1); return [...N].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null; }; // 图名没写标高的，用图里标的楼面标高
    const one = (r, gy) => { const L = [...lab.values()].filter(p => gy.has(p.s) && p.y > r.at + 1000 && p.y - r.at < 40000 && (Math.abs(p.x - r.lo) < 25000 || Math.abs(p.x - r.hi) < 25000)); if (!L.length || L.some(p => p.s !== L[0].s || Math.abs(p.y - L[0].y) > 20)) return null; const y = L[0].y;
      const V = r.pts.map(p => Math.max(...F.L.flatMap(s => s.P.slice(1).map((q, i) => [s.P[i], q])).filter(([a, b]) => Math.abs(a[0] - p.x) < 20 && Math.abs(b[0] - p.x) < 20 && Math.min(a[1], b[1]) < y + 1 && Math.max(a[1], b[1]) > y + 3000 && Math.abs(a[1] - b[1]) < 60000).map(([a, b]) => Math.max(a[1], b[1])))).filter(isFinite).sort((a, b) => a - b);
      return V.length > .5 * r.pts.length ? { at: L[0].x, pts: [L[0]], lo: y, hi: V[V.length >> 1] - 3000, single: true } : null; };
    for (const t of titles) { if (t.kind !== 'floor' || views.some(v => v.x === t.x && v.y === t.y) || t.x < s.box[0] || t.x > s.box[2] || t.y < s.box[1] || t.y > s.box[3]) continue; const te = t.x + t.s.length * t.h, W = g.x1 - g.x0;
      const r = rowsAll.filter(r => /^\d/.test(r.pts[0].s) && r.hi - r.lo > 3000 && r.hi - r.lo < .7 * W && t.x < r.hi + 20000 && te > r.lo && r.at > t.y - 6000 && r.at - t.y < 15000).sort((a, b) => a.at - b.at)[0]; if (!r) continue;
      const c = colsAll.filter(q => q.lo > r.at && q.lo - r.at < 20000 && (Math.abs(q.at - r.lo) < 20000 || Math.abs(q.at - r.hi) < 20000)).sort((a, b) => b.pts.length - a.pts.length)[0] || one(r, gy); if (!c) continue;
      const ok = (P, M, ax) => { const d = P.filter(p => M.has(p.s)).map(p => p[ax] - M.get(p.s)); return d.length >= (c.single && ax === 'y' ? 1 : 2) && d.length === P.length && Math.max(...d) - Math.min(...d) < 20 ? d[0] : null; }, ox = ok(r.pts, gx, 'x'), oy = ok(c.pts, gy, 'y'); if (ox == null || oy == null || s.parts.some(q => q.row === r)) continue;
      const lv = t.s.match(/标高\s*\+?([\d.]+)/); s.parts.push({ kind: 'part', title: t.s.replace(/\s*1\s*[:：]\s*\d+$/, ''), x: t.x, y: t.y, h: t.h, row: r, col: c, x0: r.lo, x1: r.hi, y0: r.at, ox, oy, lv: lv ? +lv[1] : lvIn({ x0: r.lo, x1: r.hi, y0: c.lo, y1: c.hi + 3000 }) }); } } // ox、oy：一层平面的 1 轴、A 轴搬到这张图上的位置
  for (const s of full) { const g = s.views.find(v => v.kind === 'ground'), nm = q => q.row.pts.map(p => p.s).join(), far = q => Math.hypot(q.x0 - q.row.pts[0].x + (q.ox - g.x0), q.y0 - g.y0); // 同一张局部平面图在文件里放了几份的，留离本套一层平面最近的
    if (s.parts?.length > 1) s.parts = s.parts.filter(q => !s.parts.some(u => u !== q && u.title === q.title && nm(u) === nm(q) && u.lv === q.lv && (far(u) < far(q) || (far(u) === far(q) && s.parts.indexOf(u) < s.parts.indexOf(q))))); }
  full.sort((a, b) => b.score - a.score || b.box[0] - a.box[0]);
  return full;
}
export { phrases, median };

// 认不出建筑图时，说清楚缺哪样
export function whyNot(F) {
  const has = re => F.phr.some(t => re.test(t.s) && t.s.length < 40), bub = F.C.filter(c => c.r > 300 && c.r < 3000).length;
  if (!has(/平面图/)) return '没找到“一层平面图”这样的图名';
  if (!has(/立面图/)) return '找到了平面图名，没找到立面图名';
  if (bub < 4) return '找到了图名，没找到轴号圆圈（可能轴号是图块或外部参照，没带进来）';
  return '找到了图名和轴号，但轴号排不成完整的一行和一列，没法对上图名';
}
