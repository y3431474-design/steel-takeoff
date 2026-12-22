// 女儿墙柱（v75）：截面先找图上写的，根数和高度先找图上画的，都没有才按经验估
//   截面：节点详图、墙檩详图里“女儿墙柱”四个字正下方（或同一行、括号里）写的 H250x200x6x10；几处写得不一样，用写得多的并提示
//   根数、高度：山墙那榀刚架的立面里，柱顶上面接着画一截宽等于女儿墙柱翼缘宽（或截面高）的竖框，顶到女儿墙标高：一截一根，长度按图量，再乘这榀刚架的榀数
const clean = s => String(s || '').replace(/\s+/g, '').replace(/[×X＊*]/g, 'x').toUpperCase().replace(/X/g, 'x');
const SEC = /(H[WMN]?\d{2,4}x\d{2,4}(?:x\d{1,2}(?:\.\d)?){0,2})/;
export function parapetSpec(texts) {
  const m = new Map(), put = (s, t) => { const o = m.get(s) || m.set(s, { s, n: 0, at: [] }).get(s); o.n++; o.at.push(t.p); };
  for (const t of texts) { const s = clean(t.text); if (!/女儿墙(立)?柱/.test(s) || s.length > 40 || /连接板|节点/.test(s)) continue; const own = SEC.exec(s); if (own) { put(own[1], t); continue; }
    const h = t.h || 300, u = texts.filter(q => q !== t && Math.abs(q.p[0] - t.p[0]) < 5 * h && t.p[1] - q.p[1] > 0.8 * h && t.p[1] - q.p[1] < 2.8 * h && Math.abs((q.h || h) - h) < 0.3 * h).map(q => [SEC.exec(clean(q.text)), q]).filter(q => q[0] && clean(q[1].text) === q[0][1]).sort((a, b) => Math.abs(a[1].p[0] - t.p[0]) - Math.abs(b[1].p[0] - t.p[0]))[0]; if (u) put(u[0][1], t); }
  return [...m.values()].sort((a, b) => b.n - a.n || b.s.length - a.s.length);
}
// frames：刚架立面里量到的柱 [{ frame, title, gx, y0, y1, k, n }]；dims：女儿墙柱截面
export function parapetPosts({ F, frames, dims, titleOf }) {
  const ws = [...new Set([dims.b, dims.h].filter(v => v > 0))]; if (!frames.length || !ws.length) return [];
  // 一个图名下面可能上下画着两榀刚架，按“图名 + 刚架号”分开，免得同一条竖轴上下两根只算一根
  const byT = new Map(); for (const f of frames) { const t = [...byT.keys()].find(q => q.title === f.title && q.frame === f.frame) || { title: f.title, frame: f.frame }; (byT.get(t) || byT.set(t, []).get(t)).push(f); }
  const box = [...byT].map(([t, l]) => ({ t, l, k: l[0].k || 1, x0: Math.min(...l.map(f => f.gx)), x1: Math.max(...l.map(f => f.gx)), y0: Math.min(...l.map(f => f.y0)), y1: Math.max(...l.map(f => f.y1)) }));
  const out = new Map(), hit = (a, c, b, d) => { const w = c - a, h = d - b, x = (a + c) / 2;
    for (const o of box) { if (h < 600 * o.k || h > 5000 * o.k || x < o.x0 - 1500 * o.k || x > o.x1 + 1500 * o.k || d < o.y0 || b > o.y1 + 6000 * o.k) continue; const wd = ws.find(v => Math.abs(w - v * o.k) <= 0.03 * v * o.k); if (!wd) continue;
      const col = o.l.filter(f => Math.abs(f.gx - x) < 700 * o.k).sort((p, q) => q.y1 - p.y1)[0]; if (!col || !(d > col.y1 + 300 * o.k) || b < col.y1 - 3500 * o.k || b > col.y1 + 1500 * o.k) continue;
      const L = out.get(o.t) || out.set(o.t, []).get(o.t); if (!L.some(q => Math.abs(q.x - x) < 300 * o.k)) L.push({ x, y0: b, y1: d, len: Math.round(h / o.k), w: wd, frame: col.frame, n: col.n, k: o.k }); } };
  // 画成一个闭合框的；或者画成顶上一条短横线、两头各接一条竖线的
  const wMax = Math.max(...ws) * Math.max(...box.map(o => o.k)) * 1.05, V = new Map(), caps = [], key = (x, y) => Math.round(x / 50) + '|' + Math.round(y / 50);
  for (const g of F) { if (g.kind !== 'pl' || !g.pts || g.pts.length > 5 || /轴|AXIS|标注|DIM/i.test(g.layer || '')) continue; const P = g.pts;
    if (P.length === 2) { const dx = Math.abs(P[0][0] - P[1][0]), dy = Math.abs(P[0][1] - P[1][1]); if (dx < 1 && dy > 500) { const t = P[0][1] > P[1][1] ? P[0] : P[1], k = key(t[0], t[1]); (V.get(k) || V.set(k, []).get(k)).push({ x: t[0], y1: t[1], y0: t[1] - dy }); } else if (dy < 1 && dx > 80 && dx < wMax) caps.push({ x0: Math.min(P[0][0], P[1][0]), x1: Math.max(P[0][0], P[1][0]), y: P[0][1] }); continue; }
    if (P.length < 4 || !(g.closed || P.length === 5)) continue; let a = 1e18, b = 1e18, c = -1e18, d = -1e18; for (const p of P) { a = Math.min(a, p[0]); c = Math.max(c, p[0]); b = Math.min(b, p[1]); d = Math.max(d, p[1]); }
    if (P.some(p => Math.min(p[0] - a, c - p[0]) > 0.05 * (c - a))) continue; hit(a, c, b, d); }
  const topAt = (x, y) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const v = V.get((Math.round(x / 50) + i) + '|' + (Math.round(y / 50) + j))?.find(q => Math.abs(q.x - x) < 3 && Math.abs(q.y1 - y) < 5); if (v) return v; } return null; };
  for (const h of caps) { const l = topAt(h.x0, h.y), r = topAt(h.x1, h.y); if (l && r && Math.abs(l.y0 - r.y0) < 0.15 * (l.y1 - l.y0)) hit(h.x0, h.x1, Math.min(l.y0, r.y0), h.y); }
  return [...out].filter(([, l]) => l.length >= 3).map(([t, l]) => ({ title: t.title, frame: l[0].frame, n: l[0].n, posts: l.sort((p, q) => p.x - q.x) }));
}
