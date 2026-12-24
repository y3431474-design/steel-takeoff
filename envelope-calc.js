// 围护算量：按图算各分项。规则都从图上的说明、标高、填充图例里读，不写死某一栋的尺寸、坐标、轴号。
import { flattenArch, readSheets, phrases, boxOf, areaOf, inside, median } from './envelope-read.js';
import { crossStruct, structOf, wrongStruct } from './envelope-struct.js';

export const ITEMS = [ // 键、版块、分项、单位、默认损耗系数
  ['roof', '屋面系统', '屋面板', '㎡', 1.01], ['roofWool', '屋面系统', '屋面保温棉', '㎡', 1.01], ['skylight', '屋面系统', '采光板', '㎡', 1], ['smoke', '屋面系统', '排烟天窗', '㎡', 1], ['fireCeil', '屋面系统', '屋面防火吊顶', '㎡', 1, true], ['beamWrap', '屋面系统', '包钢梁的防火板', '㎡', 1, true], ['roofIn', '屋面系统', '屋面内衬板', '㎡', 1, true], ['ridgeVent', '屋面系统', '气楼洞口', '㎡', 1],
  ['ridgeCap', '屋面收边', '屋脊盖板', 'm', 1], ['skyTrim', '屋面收边', '采光板内收边', 'm', 1], ['smokeTrim', '屋面收边', '天窗洞口收边', 'm', 1], ['ventTrim', '屋面收边', '气楼洞口收边', 'm', 1], ['startPlate', '屋面收边', '屋面起始板、结束板', 'm', 1, true], ['roofInTrim', '屋面收边', '屋面内衬板收边', 'm', 1, true],
  ['gutter', '排水系统及配件', '外天沟', 'm', 1], ['pipe', '排水系统及配件', '雨水管', 'm', 1], ['sump', '排水系统及配件', '雨水斗', '个', 1], ['ladder', '排水系统及配件', '爬梯', 'm', 1],
  ['deck', '楼层板系统', '钢筋桁架楼承板', '㎡', 1], ['deckEdge', '楼层板系统', '边模', 'm', 1],
  ['doorCanTop', '雨棚系统', '门上雨篷上板', '㎡', 1], ['doorCanBot', '雨棚系统', '门上雨篷底衬板', '㎡', 1], ['canTrim', '雨棚系统', '雨棚收边', 'm', 1], ['canCeilTrim', '雨棚系统', '雨篷吊顶收边', 'm', 1], ['glassCan', '雨棚系统', '玻璃雨棚', '㎡', 1],
  ['bigCan', '雨棚系统', '卸货雨棚屋面板', '㎡', 1.01], ['bigCanGutter', '雨棚系统', '卸货雨棚天沟', 'm', 1], ['bigCanSump', '雨棚系统', '卸货雨棚落水斗', '个', 1], ['bigCanPipe', '雨棚系统', '卸货雨棚落水管', 'm', 1],
  ['outer', '墙面板系统', '外墙板', '㎡', 1.025], ['band', '墙面板系统', '外贴色带', '㎡', 1.025], ['wool', '墙面板系统', '墙面保温棉', '㎡', 1.025], ['inner', '墙面板系统', '墙面内板', '㎡', 1.025], ['back', '墙面板系统', '女儿墙背板', '㎡', 1.04], ['fire', '墙面板系统', '防火内隔墙', '㎡', 1],
  ['tBase', '墙面收边', '外板墙裙（板底）收边', 'm', 1], ['tTop', '墙面收边', '外板板顶收边', 'm', 1], ['gTrim', '墙面收边', '山墙收边', 'm', 1, true], ['tCorner', '墙面收边', '外板转角收边', 'm', 1], ['iBase', '墙面收边', '内板板底收边（含遇楼层板）', 'm', 1], ['iTop', '墙面收边', '内板板顶收边（含遇楼层板）', 'm', 1],
  ['pCap', '墙面收边', '女儿墙盖板', 'm', 1], ['pBase', '墙面收边', '女儿墙背板板底泛水', 'm', 1], ['pEnd', '墙面收边', '女儿墙端部收边', 'm', 1],
  ['oTrim', '门窗收边', '门窗外板收边', 'm', 1], ['nTrim', '门窗收边', '门窗内板收边', 'm', 1], ['win', '门窗', '外墙窗面积', '㎡', 1], ['door', '门窗', '外墙门面积', '㎡', 1]];

const r4 = v => v == null ? null : Math.round(v * 1e4) / 1e4, m3 = v => Math.round(v) / 1000, near = (a, b, t) => Math.abs(a - b) <= t;
const CODE = /(?:F[MC][甲乙丙]?|F?GM[甲乙丙]?|F?JLM|JM|TLM|BYC|XC[A-Z]?|C|M)\d{4}[A-Za-z]?/g;
const num = s => { const m = String(s).match(/[±+\-]?\d+\.\d{3}/); return m ? parseFloat(m[0].replace('±', '')) : null; };
const union = (S, lo, hi) => { const a = S.map(([p, q]) => [Math.max(p, lo), Math.min(q, hi)]).filter(([p, q]) => q - p > 1).sort((x, y) => x[0] - y[0]), o = []; for (const s of a) { const l = o[o.length - 1]; if (l && s[0] <= l[1] + 5) l[1] = Math.max(l[1], s[1]); else o.push([...s]); } return o; };
const minus = (S, D) => { let o = S.map(s => [...s]); for (const [a, b] of D) o = o.flatMap(([p, q]) => b <= p || a >= q ? [[p, q]] : [[p, Math.max(p, a)], [Math.min(q, b), q]].filter(([x, y]) => y - x > 1)); return o; };

// 报价部《围护计算规则》第 12 条第 7~10 款：窗宽超过一块板才扣一块，刚好等于整块数时少扣一块。780、795 用文件里的分档，别的板宽和 3m 以上照同样办法推
export const SMALL = 2.5; // ㎡，不超过这么大的门窗，板和棉都不扣，收边照算（第 12 款）
export function panelN(w, mod) { if (!mod) return 0; if (near(mod, .78, .001) && w <= 3 + 1e-6) return [.8, 1.5, 2.4].filter(t => w > t + 1e-6).length; const step = near(mod, .78, .001) || near(mod, .795, .001) ? .8 : mod; return Math.max(0, Math.ceil(w / step - 1e-6) - 1); }

// 结构图“楼板布置图”里的混凝土板边线：楼承板以它为准（板要铺过钢梁，建筑图的填充只画到墙边）
export function slabsOf(db) {
  const F = flattenArch(db); readSheets(F);
  const heads = F.phr.filter(t => /楼(承)?板布置图/.test(t.s) && t.s.length < 30), out = [];
  for (const s of F.L) { if (!/板边/.test(s.ly) || !s.closed || s.P.length < 4) continue; const Q = s.P.slice(), z = Q[Q.length - 1]; if (Math.hypot(z[0] - Q[0][0], z[1] - Q[0][1]) < 1) Q.pop();
    if (areaOf(Q) < 4e6) continue; const w = s.box[2] - s.box[0], cx = (s.box[0] + s.box[2]) / 2;
    const t = heads.filter(t => t.y < s.box[1] && s.box[1] - t.y < w + 8000 && Math.abs(t.x - cx) < w / 2 + 6000).sort((a, b) => Math.hypot(a.x - cx, a.y - s.box[1]) - Math.hypot(b.x - cx, b.y - s.box[1]))[0]; if (!t) continue;
    const lv = F.phr.filter(q => /板顶面?标高/.test(q.s) && num(q.s) != null && q.y < t.y && t.y - q.y < 3000 && Math.abs(q.x - t.x) < 6000).sort((a, b) => b.y - a.y)[0];
    if (!out.some(o => o.name === t.s && Math.abs(areaOf(o.Q) - areaOf(Q)) < 1e4 && Math.abs(o.x - s.box[0]) < 10)) out.push({ Q, box: s.box, x: s.box[0], name: t.s.replace(/楼(承)?板布置图.*/, '').trim() || '楼板', lv: lv ? num(lv.s) : null, title: t.s }); }
  out.sort((a, b) => a.name.localeCompare(b.name, 'zh')); return out;
}

export function sheetsOf(db) { const F = flattenArch(db), sets = readSheets(F); return { F, sets, struct: structOf(F) }; }

export function calcEnvelope(F, set, opt = {}) {
  const rows = [], conf = [], notes = [], check = [], missing = [];
  const row = (key, where, a, b, n, src, extra = {}) => { const r = { key, where, a: r4(a), b: r4(b), n, src, ...extra }; r.v = (r.a ?? 1) * (r.b ?? 1) * r.n; rows.push(r); return r; };
  const conflict = (what, x, y, used, why, diff = '') => conf.push({ what, x, y, used, why, diff });
    const inB = (b, x, y) => x > b[0] && x < b[2] && y > b[1] && y < b[3];
  const PH = F.phr.filter(t => inB(set.box, t.x, t.y)), V = k => set.views.filter(v => v.kind === k);
  const g = V('ground')[0], roofV = V('roof')[0], upper = V('floor'), elev = V('elev'), sect = V('sect')[0];
  const txt = PH.map(t => t.s.replace(/\s+/g, ' ')), find = re => { for (const s of txt) { const m = s.match(re); if (m) return m; } return null; }, line = re => txt.find(s => re.test(s)) || '';

  // 图例：说明文字左边画一小块填充或一段粗线，图上同样填充、同样颜色粗线的地方就是它指的范围
  const swatch = re => { const o = []; for (const t of PH) { if (t.r || !re.test(t.s)) continue; const cy = t.y + t.h / 2, h = F.H.filter(h => h.box[2] - h.box[0] < 8 * t.h && h.box[3] - h.box[1] < 2.5 * t.h && Math.abs((h.box[1] + h.box[3]) / 2 - cy) < 1.2 * t.h && h.box[0] < t.x + 4 * t.h && h.box[2] > t.x - 6 * t.h).sort((a, b) => Math.abs(a.box[0] - t.x) - Math.abs(b.box[0] - t.x))[0]; if (h && !o.some(q => q.pat === h.pat)) o.push({ pat: h.pat, t }); } return o; };
  const patches = (re, b) => { const q = swatch(re), of = h => q.find(q => q.pat === h.pat); return F.H.filter(h => of(h) && h.box[0] >= b[0] && h.box[2] <= b[2] && h.box[1] >= b[1] && h.box[3] <= b[3]).flatMap(h => h.loops.map(l => ({ l, box: boxOf(l), src: of(h).t.s }))); };

  // ---- 参数：图上说明 ----
  const P = {}, par = (k, name, v, src, unit = 'm') => { const o = opt[k]; const has = o != null && o !== '' && isFinite(+o); P[k] = has ? +o : v; notes.push({ k, name, v: P[k], unit, src: has ? '手工填写' : v == null ? '图上没读到，请填写' : src }); if (P[k] == null) missing.push(name); return P[k]; };
  // 图上没写、要用户填或确认的：hint 是图上量到的候选值，点一下才计入
  const asks = [], remark = {}, given = k => opt[k] != null && String(opt[k]).trim() !== '', ask = (k, label, hint, why, text = false) => asks.push({ k, label, hint, why, text });
  let m = find(/砖墙高度\s*\+?\s*([\d.]+)/) || find(/墙面?板起始高度\s*\+?\s*([\d.]+)/); par('brick', '砖墙高度', m ? +m[1] : null, m?.input);
  m = find(/(?:坡度|找坡)[^\d]{0,4}([\d.]+)\s*%/); const slopeText = m ? [+m[1] / 100, m.input] : null;
  m = find(/外板.{0,6}板型\s*[A-Z]+\s*-?(\d{3,4})/) || find(/VR\s*-?(\d{3,4})/) || find(/墙面.{0,12}夹[芯心]板.{0,12}板宽\s*(\d{3,4})/); par('outMod', '外板板宽', m ? +m[1] / 1000 : null, m?.input); // 外板排板线间距也用它找
  m = find(/内板.{0,6}板型\s*[A-Z]+-?(\d{3,4})/) || find(/Q\s*-?(900|\d{3,4})\b/); par('inMod', '内板板宽', m ? +m[1] / 1000 : null, m?.input);
  m = find(/外贴\s*(\d{3,4})\s*高?.{0,3}色带/) || find(/(\d{3,4})\s*[宽高].{0,3}色带/); P.band = m ? +m[1] / 1000 : 0; if (!m && given('band')) P.band = +opt.band || 0; notes.push({ name: '外贴色带高度', v: P.band, unit: 'm', src: m?.input || (given('band') ? '手工填写' : '图上没写色带，不算') }); if (!m) ask('band', '外贴色带高度 m（没有就空着）', null, '图上没写色带');
  m = find(/防火隔墙.{0,4}自\s*([\d.]+)\s*米/); const fireWall = find(/防火隔墙.{0,4}到(?:屋)?顶/), fireNote = m?.input || fireWall?.input; let fire0 = m ? +m[1] : null;
  if (fire0 == null && fireWall) { if (given('fire0')) { fire0 = +opt.fire0; notes.push({ name: '防火隔墙起算高度', v: fire0, unit: 'm', src: '手工填写' }); } else missing.push('防火隔墙起算高度'); ask('fire0', '防火隔墙从多高算起 m', null, '图上写了“防火隔墙到顶”，没写轻质隔墙从多高开始。整面都是的填 0'); }
  const mat = { roof: line(/^(?!.*雨[篷棚蓬]).*屋面.{0,12}板布置|屋面板[:：]/), roofWool: line(/屋面保温/), outer: line(/^\d*\.?\s*外板板型/) || line(/^(?!.*(?:色带|雨[篷棚蓬])).*墙面板\s*VR/), band: line(/外贴.*色带/) || line(/色带[:：]/) || line(/色带/), wool: line(/墙面.{0,4}保温/), inner: line(/^\d*\.?\s*内板/) || line(/墙面.{0,8}内衬?板/), back: line(/女儿墙背板/), gutter: line(/外?天沟[:：]/), doorCanTop: line(/门上.{0,4}雨[篷棚蓬]/), bigCan: line(/雨[篷棚蓬]屋面/), deck: line(/无组合楼板/) || line(/楼板\s*\.?$|组合楼板|楼承板/), pipe: line(/屋面檐口雨水管|雨水管[:：]/), fire: fireNote || '' };
  mat.doorCanBot = mat.doorCanTop; for (const k in mat) mat[k] = mat[k].replace(/^\d+[.、]?\s*(?!宽|高)/, '');

  const sand = /夹[芯心]/.test(mat.outer), hor = /横[铺向]/.test(mat.outer), oh = h => hor && P.outMod ? +(Math.ceil(h / P.outMod - 1e-6) * P.outMod).toFixed(3) : h; // 横铺：高度凑成整块板
  if (hor || sand) notes.push({ name: '外墙板铺法', v: (sand ? '夹芯板' : '彩板') + (hor ? '横铺' : '竖铺'), unit: '', src: mat.outer + '。这种铺法还没有用实际项目核对过，请重点复核' });

  // ---- 平面：轴线和外墙线 ----
  const plan = v => { if (v.w) return v.w; const xs = v.row.pts.map(p => p.x), ys = v.col.pts.map(p => p.y), A = [xs[0], ys[0], xs[xs.length - 1], ys[ys.length - 1]];
    const W = { l: A[0], b: A[1], r: A[2], t: A[3], ax: xs, ay: ys, A, ok: 0 };
    for (const s of F.L) { if (!/墙|WALL|屋面线/i.test(s.ly) || /填充|HATCH/i.test(s.ly)) continue; const b = s.box; if (b[0] < A[0] - 2500 || b[2] > A[2] + 2500 || b[1] < A[1] - 2500 || b[3] > A[3] + 2500) continue;
      for (let i = 1; i < s.P.length + (s.closed ? 1 : 0); i++) { const p = s.P[i - 1], q = s.P[i % s.P.length], dx = Math.abs(p[0] - q[0]), dy = Math.abs(p[1] - q[1]);
        if (dy < 1 && dx > .3 * (A[2] - A[0])) { if (p[1] < A[1] && p[1] > A[1] - 1000) W.b = Math.min(W.b, p[1]), W.ok |= 1; if (p[1] > A[3] && p[1] < A[3] + 1000) W.t = Math.max(W.t, p[1]), W.ok |= 2; }
        if (dx < 1 && dy > .3 * (A[3] - A[1])) { if (p[0] < A[0] && p[0] > A[0] - 1000) W.l = Math.min(W.l, p[0]), W.ok |= 4; if (p[0] > A[2] && p[0] < A[2] + 1000) W.r = Math.max(W.r, p[0]), W.ok |= 8; } } }
    return v.w = W; };
  const G = plan(g);
  // 一层外墙被门窗断开，读不全的那一侧用上层平面、屋顶平面的外墙线补
  if (G.ok !== 15) for (const v of [...upper, roofV].filter(Boolean)) { const w = plan(v); if (!near(w.A[2] - w.A[0], G.A[2] - G.A[0], 5) || !near(w.A[3] - w.A[1], G.A[3] - G.A[1], 5)) continue;
    for (const [k, bit, i] of [['b', 1, 1], ['t', 2, 3], ['l', 4, 0], ['r', 8, 2]]) if (!(G.ok & bit) && w.ok & bit) { G[k] = G.A[i] + w[k] - w.A[i]; G.ok |= bit; } }
  // 还缺的一侧：墙线被门窗切得很碎时，同一条直线上的短线加起来超过三成长，也算外墙线
  for (const [k, bit, i, o] of [['b', 1, 1, 1], ['t', 2, 3, 1], ['l', 4, 0, 0], ['r', 8, 2, 0]]) { if (G.ok & bit) continue; const q = 1 - o, sg = i < 2 ? -1 : 1, by = new Map();
    for (const s of F.L) { if (!/墙|WALL/i.test(s.ly) || /填充|HATCH/i.test(s.ly) || s.box[o + 2] < G.A[i] - 1000 || s.box[o] > G.A[i] + 1000) continue; for (let j = 1; j < s.P.length + (s.closed ? 1 : 0); j++) { const a = s.P[j - 1], b = s.P[j % s.P.length], d = sg * (a[o] - G.A[i]); if (Math.abs(a[o] - b[o]) < 1 && d > 1 && d < 1000) { const z = Math.round(d / 5); (by.get(z) || by.set(z, []).get(z)).push([Math.min(a[q], b[q]), Math.max(a[q], b[q])]); } } }
    const ok = [...by].filter(([, S]) => union(S, G.A[q], G.A[q + 2]).reduce((t, [a, b]) => t + b - a, 0) > .3 * (G.A[q + 2] - G.A[q])).map(([z]) => z * 5); if (ok.length) { G[k] = G.A[i] + sg * Math.max(...ok); G.ok |= bit; } }
  for (const v of [...upper, roofV].filter(Boolean)) { const w = plan(v); if (near(w.A[2] - w.A[0], G.A[2] - G.A[0], 5) && near(w.A[3] - w.A[1], G.A[3] - G.A[1], 5)) for (const [k, bit, i] of [['b', 1, 1], ['t', 2, 3], ['l', 4, 0], ['r', 8, 2]]) if (!(w.ok & bit) && G.ok & bit) { w[k] = w.A[i] + G[k] - G.A[i]; w.ok |= bit; } } // 上层、屋顶平面没读到的外墙线，反过来用一层的
  const axW = m3(G.A[2] - G.A[0]), axH = m3(G.A[3] - G.A[1]), outW = m3(G.r - G.l), outH = m3(G.t - G.b), pl = +opt.purlin || 0;
  if (G.ok !== 15) conf.push({ what: '外墙线', x: '有一侧没读到', y: '', used: '该侧按轴线', why: '平面图上没找到通长的外墙线', diff: '' });
  const LX = pl ? axW + 2 * pl : outW, LY = pl ? axH + 2 * pl : outH, lenSrc = pl ? `轴线长 + 两边墙檩各 ${pl}m` : '平面图外墙线';
  notes.push({ name: '墙长、屋面长宽', v: `${LX} × ${LY}`, unit: 'm', src: lenSrc + (pl ? `；图上外墙线是 ${outW} × ${outH}` : '') });
  const xl = g.row.pts.map(p => p.s), yl = g.col.pts.map(p => p.s), X0 = xl[0], X9 = xl[xl.length - 1], Y0 = yl[0], Y9 = yl[yl.length - 1];
  // 四面墙：b 下、r 右、t 上、l 左；名称按立面图的读法
  const walls = { b: { name: `（${X0}-${X9}）轴墙体（${Y0}轴）`, L: LX, on: Y0 + '轴' }, r: { name: `（${Y0}-${Y9}）轴墙体（${X9}轴）`, L: LY, on: X9 + '轴' }, t: { name: `（${X9}-${X0}）轴墙体（${Y9}轴）`, L: LX, on: Y9 + '轴' }, l: { name: `（${Y9}-${Y0}）轴墙体（${X0}轴）`, L: LY, on: X0 + '轴' } };
  for (const v of elev) { const s = v.row.pts.map(p => p.s), a = s[0], z = s[s.length - 1]; const k = a === X0 && z === X9 ? 'b' : a === X9 && z === X0 ? 't' : a === Y0 && z === Y9 ? 'r' : a === Y9 && z === Y0 ? 'l' : null; if (k && !walls[k].v) { walls[k].v = v; v.wall = k; } }

  // ---- 立面：标高、屋面坡线、女儿墙 ----
  const LV = [];
  for (const v of [...elev, sect].filter(Boolean)) { const W = v.x1 - v.x0; const q = PH.filter(t => t.r === 0 && t.x > v.x0 - .35 * W && t.x < v.x1 + .35 * W && t.y > v.y0 && t.y < v.y1 && num(t.s) != null && /^[±+\-]?\d+\.\d{3}/.test(t.s));
    const tri = F.L.filter(s => s.box[2] > v.x0 - .35 * W && s.box[0] < v.x1 + .35 * W && s.box[1] > v.y0 && s.box[3] < v.y1 && s.P.length === 2 && near(s.box[2] - s.box[0], s.box[3] - s.box[1], 2) && s.box[2] - s.box[0] > 100 && s.box[2] - s.box[0] < 1200);
    const off = []; for (const t of q) { let b = null; for (const s of tri) { const d = Math.abs(s.box[0] - t.x) + Math.abs((s.box[1] + s.box[3]) / 2 - t.y); if (d < 6 * t.h && (!b || d < b.d)) b = { d, s }; } if (!b) continue; for (const y of [b.s.box[1], b.s.box[3]]) off.push(y - 1000 * num(t.s)); }
    const bin = new Map(); for (const o of off) { const k = Math.round(o / 20); bin.set(k, (bin.get(k) || 0) + 1); } const best = [...bin].sort((a, b) => b[1] - a[1])[0]; v.zero = best ? median(off.filter(o => Math.abs(o - best[0] * 20) <= 25)) : null;
    for (const t of q) { const val = num(t.s), k = /檐口/.test(t.s) ? 'eave' : /屋脊/.test(t.s) ? 'ridge' : /女儿墙/.test(t.s) ? 'para' : ''; LV.push({ v, val, k, x: t.x }); } }
  const maxOf = k => { const a = LV.filter(l => l.k === k).map(l => l.val); return a.length ? Math.max(...a) : null; };
  par('eave', '檐口标高', maxOf('eave'), '立面图标高（檐口）'); par('ridge', '屋脊标高', maxOf('ridge'), '立面图标高（屋脊）');
  const neg = LV.map(l => l.val).filter(x => x < 0); par('ground', '室外地坪标高', neg.length ? Math.min(...neg) : null, '立面图标高');
  // 室外地坪：各面墙看自己立面上的标高。k 墙、[a, b] 是立面上的左右范围；范围里标了就用，没标用这面墙上最高的那个负标高
  const groundOf = (k, a, b) => { if (given('ground')) return P.ground; const v = walls[k].v, L = LV.filter(l => l.v === v && l.val < 0), q = a == null ? [] : L.filter(l => l.x > a && l.x < b); return q.length ? Math.min(...q.map(l => l.val)) : L.length ? Math.max(...L.map(l => l.val)) : P.ground; };
  if (!given('ground') && new Set(LV.filter(l => l.val < 0).map(l => l.val)).size > 1) { const g = notes.find(n => n.k === 'ground'); g.name = '室外地坪标高（全图最低处）'; for (const k of ['b', 'r', 't', 'l']) if (walls[k].v) { const q = [...new Set(LV.filter(l => l.v === walls[k].v && l.val < 0).map(l => l.val))].sort((a, b) => b - a); if (q.length) notes.push({ name: `室外地坪标高，${walls[k].on}这一面`, v: q.join('；局部 '), unit: 'm', src: '立面图标高，雨水管和爬梯按所在位置的地坪算' }); } }
  const ST0 = opt.struct || [], wrong = ST0.length && wrongStruct(ST0, xl, G.ax, yl, G.ay), cross = { ceil: [], wrap: F.phr.some(t => /包覆钢梁/.test(t.s)) }; // 结构图读到的东西；和它核对要用的数
  const deckN = {};
  const ceil = []; // 顶到屋面的防火隔墙，防火吊顶沿着它做
  const extra = []; // 图上看得出、但要用户确认的加量
  let paras = [...new Set(LV.filter(l => l.k === 'para').map(l => l.val))].sort((a, b) => b - a), paraSrc = '立面图标高（女儿墙）';
  // “女儿墙”三个字和标高数字分开写、或只有一个标高旁边写了“女儿墙”时：山墙立面上高过檐口、而且正好有通长横线的标高，就是各段女儿墙顶
  if (P.eave != null && PH.some(t => /女儿墙/.test(t.s) && elev.some(v => t.x > v.x0 - 5000 && t.x < v.x1 + 25000 && t.y > v.y0 && t.y < v.y1))) { const f = l => l.v.zero != null && l.v !== sect && l.val > P.eave + .3 && l.k !== 'ridge' && l.val !== P.ridge && union(F.L.filter(s => s.box[1] < l.v.zero + 1000 * l.val + 15 && s.box[3] > l.v.zero + 1000 * l.val - 15 && s.box[0] > l.v.x0 - 1500 && s.box[2] < l.v.x1 + 1500).flatMap(s => { const o = []; for (let i = 1; i < s.P.length + (s.closed ? 1 : 0); i++) { const e = s.P[i - 1], g = s.P[i % s.P.length], y = l.v.zero + 1000 * l.val; if (near(e[1], y, 15) && near(g[1], y, 15)) o.push([Math.min(e[0], g[0]), Math.max(e[0], g[0])]); } return o; }), l.v.x0 - 500, l.v.x1 + 500).reduce((t, [a, b]) => t + b - a, 0) > .1 * (l.v.x1 - l.v.x0);
    const G2 = ['l', 'r', 'b', 't'].map(k => walls[k].v).filter(Boolean), spanV = G2.filter(v => LV.filter(l => l.v === v && f(l)).length > 1); const more = [...new Set(LV.filter(l => spanV.includes(l.v) && f(l)).map(l => l.val))].filter(v => !paras.includes(v)); if (more.length) { paraSrc = paras.length ? '立面图标高（女儿墙），加上高过檐口、画着通长横线的标高' : '立面图上高过檐口、画着通长横线的标高'; paras = [...paras, ...more].sort((a, b) => b - a); } }
  notes.push({ name: '女儿墙标高', v: paras.join('、'), unit: 'm', src: paraSrc });
  { // 说明里没写坡度时，量立面图上从檐口斜到屋脊的屋面线
    const S = []; if (!slopeText && P.eave != null && P.ridge != null) for (const v of elev) { if (v.zero == null) continue; const lo = v.zero + 1000 * P.eave - 800, hi = v.zero + 1000 * P.ridge + 300;
      for (const s of F.L) { if (s.box[0] < v.x0 - 500 || s.box[2] > v.x1 + 500 || s.box[1] < lo || s.box[3] > hi) continue; for (let i = 1; i < s.P.length; i++) { const dx = Math.abs(s.P[i][0] - s.P[i - 1][0]), dy = Math.abs(s.P[i][1] - s.P[i - 1][1]); if (dx > .3 * (v.x1 - v.x0) && dy / dx > .01 && dy / dx < .6) S.push(dy / dx); } } }
    par('slope', '屋面坡度', slopeText ? slopeText[0] : S.length ? +median(S).toFixed(3) : null, slopeText ? slopeText[1] : '立面图屋面线量得', ''); }
  for (const k in walls) { const w = walls[k], v = w.v; if (!v || v.zero == null) { conf.push({ what: w.name, x: '没有对应的立面图或读不出标高', y: '', used: '不算这面墙', why: '', diff: '' }); continue; }
    const pad = k === 'b' || k === 't' ? [G.A[0] - G.l, G.r - G.A[2]] : [G.A[1] - G.b, G.t - G.A[3]]; const rev = k === 't' || k === 'l'; v.wl = v.x0 - pad[rev ? 1 : 0]; v.wr = v.x1 + pad[rev ? 0 : 1];
    const ye = v.zero + 1000 * P.eave; // 山墙：看得见从檐口斜着上去的屋面线
    w.gable = F.L.some(s => s.box[0] > v.wl - 500 && s.box[2] < v.wr + 500 && s.box[1] > ye - 800 && s.box[3] < v.zero + 1000 * P.ridge + 300 && s.P.some((p, i) => i && Math.abs(p[0] - s.P[i - 1][0]) > .3 * (v.wr - v.wl) && near(Math.abs((p[1] - s.P[i - 1][1]) / (p[0] - s.P[i - 1][0])), P.slope, .15 * P.slope))); }
  if (!find(/砖墙高度\s*\+?\s*([\d.]+)/) && !find(/墙面?板起始高度\s*\+?\s*([\d.]+)/)) { const c = new Map(), E4 = Object.values(walls).filter(w => w.v?.zero != null);
    for (const w of E4) for (const val of new Set(LV.filter(l => l.v === w.v && l.val >= .2 && l.val <= 3 && !l.k).map(l => l.val))) { const y = w.v.zero + 1000 * val, l = union(F.L.filter(s => near(s.box[1], y, 15) && s.box[3] - s.box[1] < 2 && s.box[0] >= w.v.wl - 600 && s.box[2] <= w.v.wr + 600).map(s => [s.box[0], s.box[2]]), w.v.wl, w.v.wr).reduce((t, [a, b]) => t + b - a, 0); if (l > .5 * (w.v.wr - w.v.wl)) c.set(val, (c.get(val) || 0) + 1); }
    const b = [...c].sort((p, q) => q[1] - p[1] || p[0] - q[0])[0]; ask('brick', '砖墙高度 m（外墙板从多高开始）', b ? b[0] : null, b ? `${b[1]} 个立面在 ${b[0].toFixed(3)} 处都有通长横线，没写是砖墙顶` : '图上没写'); }
  for (const [k, t, re] of [['outMod', '外板板宽 m', /VR\s*-?\d{3,4}/], ['inMod', '内板板宽 m', /内板.{0,6}板型\s*[A-Z]+-?\d{3,4}|Q\s*-?\d{3,4}\b/]]) if (!find(re) && (k !== 'outMod' || P.outMod == null || given(k))) ask(k, t, null, `图上没写板型。${k === 'outMod' ? '例如 VR1026 填 1.026' : '例如 Q900 填 0.9'}`);
  const gab = Object.keys(walls).filter(k => walls[k].gable), spanY = gab.includes('l') || gab.includes('r');
  if (gab.length !== 2) conf.push({ what: '山墙', x: `认出 ${gab.length} 面山墙`, y: '应为 2 面', used: '按认出的算', why: '立面图上的屋面坡线不是双坡，请核对', diff: '' });
  const span = spanY ? LY : LX, run = spanY ? LX : LY, ridgeH = P.eave + P.slope * span / 2, roofAt = d => P.eave + P.slope * Math.min(d, span - d); // d：离檐口的距离
  if (!near(ridgeH, P.ridge, .02)) conflict('屋脊标高', `图上标 ${P.ridge}`, `檐口加坡度算得 ${ridgeH.toFixed(3)}`, ridgeH.toFixed(3), '按檐口标高和坡度');

  // ---- 屋面 ----
  const R = roofV ? plan(roofV) : null, rs = roofV ? '屋顶层平面图' : '';
  const reg = v => { const w = plan(v); return [w.l - 3000, w.b - 3000, w.r + 3000, w.t + 3000]; };
  const segs = (b, f) => F.L.filter(s => s.box[0] >= b[0] && s.box[2] <= b[2] && s.box[1] >= b[1] && s.box[3] <= b[3] && (!f || f(s)));
  const uniq = (A, t = 60) => { const o = []; for (const b of A) if (!o.some(c => near(c[0], b[0], t) && near(c[1], b[1], t) && near(c[2], b[2], t) && near(c[3], b[3], t))) o.push(b); return o; };
  const rects = b => segs(b, s => s.closed || s.P.length >= 5).map(s => s.box).filter(x => x[2] - x[0] > 1 && x[3] - x[1] > 1), sz = (b, w, h, t) => (near(b[2] - b[0], w, t) && near(b[3] - b[1], h, t)) || (near(b[2] - b[0], h, t) && near(b[3] - b[1], w, t));
  row('roof', '整个屋面', run, span, 1, lenSrc); row('roofWool', '整个屋面', run, span, 1, lenSrc);
  if (roofV) { const b = reg(roofV), RR = rects(b), bg = F.H.filter(h => h.box[0] >= b[0] && h.box[2] <= b[2] && h.box[1] >= b[1] && h.box[3] <= b[3]);
    const pick = a => { const v = [...String(a).matchAll(/[\d.]+/g)].map(x => +x[0]); return v.length >= 2 && v.every(x => x > 0) ? v : null; };
    const dims = (re, k) => { const q = find(re); return q ? pick(q[1]) : given(k) ? pick(opt[k]) : null; }, noText = re => !find(re);
    // 说明没写尺寸时看图形：屋面里大小一样、成批出现的方框。细长的像采光板，宽一点的像天窗
    const RW = plan(roofV), inR = RR.filter(x => x[0] > RW.l + 50 && x[1] > RW.b + 50 && x[2] < RW.r - 50 && x[3] < RW.t - 50), side = x => [Math.min(x[2] - x[0], x[3] - x[1]), Math.max(x[2] - x[0], x[3] - x[1])];
    const unitBox = inR.filter(x => side(x)[0] > 250 && side(x)[1] < 15000 && side(x)[0] < 6000), within = (a, b) => a !== b && a[0] >= b[0] - 5 && a[1] >= b[1] - 5 && a[2] <= b[2] + 5 && a[3] <= b[3] + 5 && areaOf([[a[0], a[1]], [a[2], a[1]], [a[2], a[3]], [a[0], a[3]]]) < .98 * (b[2] - b[0]) * (b[3] - b[1]);
    const outer1 = uniq(unitBox.filter(x => !unitBox.some(y => within(x, y)))), groups = []; for (const x of outer1) { const [a, b] = side(x), g = groups.find(g => near(g.a, a, 15) && near(g.b, b, 15)); if (g) g.L.push(x); else groups.push({ a, b, L: [x] }); }
    const batch = groups.filter(g => g.L.length >= 4).sort((p, q) => q.L.length - p.L.length), thin = batch.find(g => g.b / g.a >= 3 && g.a < 1500), wide = batch.find(g => g.b / g.a < 3 && g.a >= 800);
    const f2 = v => +(v / 1000).toFixed(2), core = g => { const x = g.L[0], k = unitBox.filter(y => within(y, x)); if (!k.length) return [g.b, g.a]; const b = [Math.min(...k.map(q => q[0])), Math.min(...k.map(q => q[1])), Math.max(...k.map(q => q[2])), Math.max(...k.map(q => q[3]))]; return side(b).reverse(); };
    const two = (name, d, nDraw) => { const nT = d.length > 2 ? d[2] : 1; if (nDraw && nDraw !== nT) conflict(name + '数量', `说明写 ${nT}`, `平面图画 ${nDraw}`, nDraw, '没有布置规则说明，按平面图', ((nDraw - nT) * d[0] * d[1]).toFixed(2) + '㎡'); check.push({ what: name, a: `说明 ${nT}`, b: `平面 ${nDraw}`, ok: nDraw === nT }); return nDraw || nT; };
    const skyRe = /采光板[:：]?\s*((?:[\d.]+\s*[x×X*]\s*){1,2}[\d.]+)/, smokeRe = /(?:排烟)?天窗[:：]?\s*((?:[\d.]+\s*[x×X*]\s*){1,2}[\d.]+)/, ventRe = /气楼[:：]?\s*((?:[\d.]+\s*[x×X*]\s*){1,2}[\d.]+)/;
    // 另一种写法：“2m*12m采光窗，共58个；2m*4.5m，共3个”“气楼：540m2”
    const winText = line(/[\d.]+\s*m?\s*[*xX×]\s*[\d.]+\s*m?\s*(?:采光窗|排烟窗|天窗).{0,3}共\s*\d+\s*个/), winList = noText(smokeRe) && winText ? [...winText.matchAll(/([\d.]+)\s*m?\s*[*xX×]\s*([\d.]+)\s*m?\D{0,8}?共\s*(\d+)\s*个/g)].map(x => [Math.max(+x[1], +x[2]), Math.min(+x[1], +x[2]), +x[3]]) : [], ventA = find(/气楼[:：]?\s*([\d.]+)\s*(?:m2|m²|㎡|平方)/);
    if (winList.length) { let A = 0; for (const d of winList) { const c = uniq(RR.filter(x => sz(x, d[0] * 1000, d[1] * 1000, 60) && !RR.some(y => within(x, y) && winList.some(z => z[0] > d[0] && sz(y, z[0] * 1000, z[1] * 1000, 60)))), 400).length, n = two(`天窗 ${d[1]}×${d[0]}`, d, c); row('smoke', `屋面，屋面板不扣，${d[1]}×${d[0]}`, d[0], d[1], n, rs + '，说明'); row('smokeTrim', `${d[1]}×${d[0]} 天窗，每个周长`, 2 * (d[0] + d[1]), null, n, rs + '，说明'); A += d[0] * d[1] * n; }
      const T = [...new Set(txt.join(' ').match(/(?:面积共|天窗|采光窗)[:：]\s*(\d+)\s*m2/g) || [])]; for (const t of T) { const a = +t.match(/(\d+)\s*m2/)[1]; if (Math.abs(a - A) > 1) conflict('天窗总面积', `说明写 ${a}㎡`, `按尺寸和个数算 ${A.toFixed(2)}㎡`, A.toFixed(2) + '㎡', '按尺寸乘个数'); }
      if (/采光/.test(winText)) conflict('天窗算哪一类', '说明叫“采光窗”', PH.some(t => /排烟天窗/.test(t.s) && inB([RW.l, RW.b, RW.r, RW.t], t.x, t.y)) ? '屋顶平面图引注叫“排烟天窗”' : '说明又叫“天窗”', '按天窗，屋面板不扣', '天窗不扣屋面板；要是按采光板算，屋面板要扣掉', `${A.toFixed(2)}㎡`); }
    if (noText(skyRe) && !winList.length) { const h = thin ? `${f2(thin.b)}×${f2(thin.a)}×${thin.L.length}` : null; const rate = find(/采光板[^\d%]{0,6}([\d.]+)\s*%/) || find(/([\d.]+)\s*%\s*[（(]采光板/); ask('sky', '采光板 长×宽×块数', h, rate ? `图上写采光板占 ${rate[1]}%，约 ${(run * span * rate[1] / 100).toFixed(1)}㎡。没有别的要求时每块按 6m 长、宽同屋面板板宽，折出块数` : h ? '屋顶平面图上画了这么多一样大的细长框，没写名字' : '图上没写，也没认出来', true); if (h && !given('sky')) { missing.push('采光板尺寸和块数'); remark.roof = '还没扣采光板，等您确认'; } }
    if (noText(smokeRe) && !winList.length) { const c = wide && core(wide), h = c ? `${f2(c[0])}×${f2(c[1])}×${wide.L.length}` : null; ask('smoke', '排烟天窗 长×宽×个数', h, h ? '屋顶平面图上画了这么多一样大的窗框，没写名字；尺寸按里圈窗扇量，请核对洞口' : '图上没写，也没认出来', true); if (h && !given('smoke')) missing.push('排烟天窗尺寸和个数'); }
    let ventBox = null; if (noText(ventRe) && ventA && !given('vent')) { ventBox = [...bg.flatMap(h => h.loops.map(boxOf)), ...inR].filter(x => near((x[2] - x[0]) * (x[3] - x[1]) / 1e6, +ventA[1], .01 * +ventA[1]) && x[0] >= RW.l && x[2] <= RW.r)[0]; if (ventBox) notes.push({ name: '气楼洞口', v: side(ventBox).reverse().map(f2).join(' × '), unit: 'm', src: ventA.input + '；尺寸按屋顶平面图上同面积的方框量得' }); }
    if (!ventBox && noText(ventRe) && !given('vent')) { const t = PH.find(t => /气楼/.test(t.s) && t.s.length < 8 && inB([RW.l, RW.b, RW.r, RW.t], t.x, t.y)); if (t) ventBox = inR.filter(x => side(x)[0] > 800 && side(x)[0] < 12000 && side(x)[1] > 4000 && inB(x, t.x, t.y + t.h / 2)).sort((a, b) => side(a)[0] * side(a)[1] - side(b)[0] * side(b)[1])[0]; if (ventBox) notes.push({ name: '气楼洞口', v: side(ventBox).reverse().map(f2).join(' × '), unit: 'm', src: '屋顶平面图上写着“气楼”的方框量得' }); else ask('vent', '气楼洞口 长×宽×个数', null, '图上没认出气楼；没有就空着', true); }
    for (const [name, re] of [['采光板', /采光板[:：]?\s*[\d.]+\s*[x×X*]/], ['排烟天窗', /天窗[:：]?\s*[\d.]+\s*[x×X*]/], ['气楼', /气楼[:：]?\s*[\d.]+\s*[x×X*]/]]) if (!find(re) && !(winList.length && name === '排烟天窗')) { const k = { 采光板: 'sky', 排烟天窗: 'smoke', 气楼: 'vent' }[name]; if (given(k)) notes.push({ name, v: opt[k], unit: 'm', src: '图上没写，手工确认或填写' }); else if (name !== '气楼' || !ventBox) notes.push({ name, v: '没算', unit: '', src: '图上说明没写尺寸和数量' }); }
    let d = dims(skyRe, 'sky'); if (d) { d = d[0] > d[1] ? [d[0], d[1], d[2]] : [d[1], d[0], d[2]]; const c = uniq([...RR, ...bg.map(h => h.box)].filter(x => sz(x, d[0] * 1000, d[1] * 1000, 15))).length, n = two('采光板', d, c); row('skylight', '屋面', d[0], d[1], n, rs + '，说明'); row('roof', '扣采光板', d[0], d[1], -n, rs); row('skyTrim', '每块周长', 2 * (d[0] + d[1]), null, n, rs); }
    d = dims(smokeRe, 'smoke'); if (d) { const w = Math.min(d[0], d[1]) * 1000, h = Math.max(d[0], d[1]) * 1000, cand = uniq(RR.filter(x => { const p = Math.min(x[2] - x[0], x[3] - x[1]), q = Math.max(x[2] - x[0], x[3] - x[1]); return p > w - 100 && p < w + 700 && q > h - 120 && q < h + 700; }), 700); const n = two('排烟天窗', d, cand.length); row('smoke', '屋面，屋面板不扣', Math.max(d[0], d[1]), Math.min(d[0], d[1]), n, rs + '，说明'); row('smokeTrim', '每个天窗周长', 2 * (d[0] + d[1]), null, n, rs + '，说明'); }
    const skyW = d0 => d0 ? Math.min(d0[0], d0[1]) : null, roofMod = given('roofMod') ? +opt.roofMod : skyW(dims(skyRe, 'sky')), mid = spanY ? (RW.b + RW.t) / 2 : (RW.l + RW.r) / 2, ext = x => spanY ? [x[2] - x[0], x[3] - x[1]] : [x[3] - x[1], x[2] - x[0]]; // [沿屋脊的尺寸, 顺坡的尺寸]
    const slopeVent = x => { const [al, sl] = ext(x), c = spanY ? (x[1] + x[3]) / 2 : (x[0] + x[2]) / 2; return sl > al || Math.abs(c - mid) > 1500 + sl / 2; }, fit = (w, m) => +(Math.floor(w / m + 1e-6) * m).toFixed(3); let vents = [];
    d = ventBox ? [...side(ventBox).reverse().map(f2), 1] : dims(ventRe, 'vent'); if (d) { const V0 = uniq(RR.filter(x => sz(x, d[0] * 1000, d[1] * 1000, 60))), n = two('气楼', d, V0.length), a = Math.max(d[0], d[1]), w = Math.min(d[0], d[1]); vents = ventBox ? [ventBox] : V0; const slope = vents.length > 0 && vents.every(slopeVent);
      row('ridgeVent', slope ? '屋面，顺坡' : '屋脊', a, w, n, rs + '，说明'); row('ventTrim', '每个气楼洞口周长', 2 * (a + w), null, n, rs + '，说明');
      if (!slope) { row('roof', '扣气楼洞口', a, w, -n, rs); row('roofWool', '扣气楼洞口', a, w, -n, rs); P.vent = a * n; }
      else { const [al, sl] = ext(vents[0]).map(f2); if (roofMod == null) { ask('roofMod', '屋面板板宽 m', null, '顺坡气楼在屋面板上的扣洞宽度要按板宽的倍数算，图上没读到板宽'); missing.push('屋面板板宽'); } else row('roof', `扣顺坡气楼洞口，宽 ${al}m 按屋面板 ${roofMod}m 的倍数`, sl, fit(al, roofMod), -n, rs); row('roofWool', `扣顺坡气楼洞口，宽 ${al}m 按棉卷 1.2m 的倍数`, sl, fit(al, 1.2), -n, rs); P.vent = vents.reduce((t, x) => { const [lo, hi] = spanY ? [x[1], x[3]] : [x[0], x[2]]; return t + (lo < mid && hi > mid ? f2(ext(x)[0]) : 0); }, 0);
        conflict('顺坡气楼扣洞', `洞宽 ${al}m`, '不一定是板宽的整倍数', '取放得下的整倍数', '报价部规则只写“按倍数”，没写往大取还是往小取'); } }
    for (const q of patches(/屋面.{0,6}内衬板/, b)) { const x = q.box, w = m3(x[2] - x[0]), h = m3(x[3] - x[1]), a = areaOf(q.l) / 1e6; if (near(a, w * h, .5)) row('roofIn', '屋面填充“内衬板”的范围', Math.max(w, h), Math.min(w, h), 1, rs + '，图例填充'); else row('roofIn', '屋面填充“内衬板”的范围（按填充面积）', a, null, 1, rs + '，图例填充'); mat.roofIn = q.src.replace(/^\d+[.、]?\s*/, ''); { const [al] = ext(x).map(f2), [lo, hi, e0, e1] = spanY ? [x[1], x[3], RW.b, RW.t] : [x[0], x[2], RW.l, RW.r], open = [lo - e0, e1 - hi].filter(t => t > 1000).length; if (open) row('roofInTrim', '内衬板范围靠里的通长边', al, null, open, rs + '，图例填充'); if (lo < mid - 500 && hi > mid + 500) row('roofInTrim', '内衬板跨屋脊，屋脊内收边', al, null, 1, rs + '，图例填充'); } for (const z of vents) { const ow = (Math.min(x[2], z[2]) - Math.max(x[0], z[0])) / 1000, oh2 = (Math.min(x[3], z[3]) - Math.max(x[1], z[1])) / 1000; if (ow > .05 && oh2 > .05) { const [al, sl] = spanY ? [ow, oh2] : [oh2, ow]; row('roofIn', '扣气楼洞口', +sl.toFixed(3), slopeVent(z) ? fit(al, P.inMod || .9) : +al.toFixed(3), -1, rs); } } }
    row('ridgeCap', '屋脊长减气楼长', run - (P.vent || 0), null, 1, rs); }
  // 雨水管：先按布置说明数，再数平面图上画的圆
  const eaveK = spanY ? ['b', 't'] : ['l', 'r'], pipes = (v, side, len) => { const w = plan(v), b = side === 'b' ? [w.l - 600, w.b - 1500, w.r + 600, w.b + 300] : side === 't' ? [w.l - 600, w.t - 300, w.r + 600, w.t + 1500] : side === 'l' ? [w.l - 1500, w.b - 600, w.l + 300, w.t + 600] : [w.r - 300, w.b - 600, w.r + 1500, w.t + 600]; return count(b); };
  const count = b => { const o = []; for (const c of F.C) if (inB(b, c.x, c.y) && c.r > 40 && c.r < 200 && /水|漏|沟|DRAIN|PIPE/i.test(c.ly) && !o.some(q => Math.hypot(q.x - c.x, q.y - c.y) < 60)) o.push(c); return o.length; };
  const ruleN = (s, n) => { if (!/双排/.test(s) || !/端跨.{0,8}单排/.test(s)) return null; const k = /隔一跨/.test(s) ? Math.floor((n - 1) / 2) + 1 : n; return (k - 2) * 2 + 2; };
  const wr = line(/^(?!.*雨[篷棚蓬]).*雨水管.*双排/), cr = line(/雨[篷棚蓬]雨水管.*双排/), hPipeOf = k => P.eave - groundOf(k) + .5;
  const pipeAsk = roofV && !wr && eaveK.every(k => !pipes(roofV, k)); if (pipeAsk) { ask('pipeN', '屋面每侧檐口雨水管根数', null, '图上没画雨水管，也没写布置说明'); if (!given('pipeN')) missing.push('屋面雨水管根数'); }
  if (roofV) for (const k of eaveK) { const n = (spanY ? R.ax : R.ay).length, r = pipeAsk && given('pipeN') ? +opt.pipeN : ruleN(wr, n), d = pipes(roofV, k); let u = r ?? d; if (r != null && d && r !== d) conflict(`雨水管（${walls[k].on}）`, `说明应为 ${r} 根`, `平面图画 ${d} 根`, r, '图上有布置说明，按说明', ((r - d) * hPipeOf(k)).toFixed(2) + 'm'); if (pipeAsk) check.push({ what: `雨水管（${walls[k].on}）`, a: given('pipeN') ? `手工填 ${r}` : '没写布置说明', b: '平面没画', ok: given('pipeN') }); else check.push({ what: `雨水管（${walls[k].on}）`, a: r == null ? '没写布置说明' : `说明 ${r}`, b: `平面 ${d}`, ok: r === d });
    row('gutter', walls[k].on, run, null, 1, lenSrc); row('pipe', walls[k].on, hPipeOf(k), null, u, '檐口到室外地坪再加 0.5m；' + rs); row('sump', walls[k].on, null, null, u, '每根 1 个'); }

  // ---- 雨篷 ----
  const U = upper[0]; if (U) { const w = plan(U), b = [w.l - 40000, w.b - 40000, w.r + 40000, w.t + 40000], us = U.title;
    let all = uniq([...segs(b, s => /雨[篷棚蓬]|CANOPY/i.test(s.ly) && (s.closed || s.P.length >= 4)).map(s => s.box), ...F.H.filter(h => h.mod && near(h.mod, 1000 * (P.outMod || 0), 2) && inB(b, h.box[0], h.box[1])).map(h => h.box)]).filter(x => x[2] - x[0] > 800 && x[3] - x[1] > 800);
    const nearWall = x => (Math.min(x[2], w.r) > Math.max(x[0], w.l) && (near(x[3], w.b, 1000) || near(x[1], w.t, 1000))) || (Math.min(x[3], w.t) > Math.max(x[1], w.b) && (near(x[2], w.l, 1000) || near(x[0], w.r, 1000)));
    // 图层名和排板线都认不出雨篷时，看图例：“小雨篷”“大雨篷”文字左边那种填充，画在外墙边上的就是
    const leg = !all.some(nearWall); if (leg) { all = uniq([...patches(/小雨[篷棚蓬]/, b), ...patches(/大雨[篷棚蓬]/, b), ...F.H.filter(h => R && h.mod && inB(b, h.box[0], h.box[1]) && nearWall(h.box) && /大雨[篷棚蓬]/.test(txt.join())).map(h => ({ box: h.box }))].map(q => q.box)).filter(x => nearWall(x) && x[2] - x[0] > 800 && x[3] - x[1] > 800); if (all.length) notes.push({ name: '雨篷', v: `${all.length} 处`, unit: '', src: us + '，按图例填充认的；没填充的（例如写“混凝土雨棚”的）不算' }); }
    const can = all.map(x => { for (const [k, d, l, dist] of [['b', x[3] - x[1], x[2] - x[0], x[3] - w.b], ['t', x[3] - x[1], x[2] - x[0], x[1] - w.t], ['l', x[2] - x[0], x[3] - x[1], x[2] - w.l], ['r', x[2] - x[0], x[3] - x[1], x[0] - w.r]]) if (near(dist, 0, leg && d >= 4000 ? 1000 : 300)) return { k, d: leg && d < 4000 ? d + (k === 't' || k === 'r' ? dist : -dist) : d, l, x, gap: Math.abs(dist) }; return null; }).filter(Boolean);
    const grp = new Map(); for (const c of can.filter(c => c.d < 4000)) { // 立面上同一处雨篷画多宽
      const v = walls[c.k].v; if (v) { const rev = c.k === 't' || c.k === 'l', o = c.k === 'b' || c.k === 't' ? [c.x[0] - w.A[0], c.x[2] - w.A[0]] : [c.x[1] - w.A[1], c.x[3] - w.A[1]]; const e0 = rev ? v.x1 - o[1] : v.x0 + o[0], e1 = rev ? v.x1 - o[0] : v.x0 + o[1];
        const e = segs([e0 - 1500, v.zero + 1500, e1 + 1500, v.zero + 7000], s => /雨[篷棚蓬]|CANOPY/i.test(s.ly) && (s.closed || s.P.length >= 4)).map(s => s.box).filter(x => x[3] - x[1] < 600 && Math.min(x[2], e1) - Math.max(x[0], e0) > .2 * (x[2] - x[0])).sort((p, q) => (q[2] - q[0]) - (p[2] - p[0]))[0];
        if (!e) leg || check.push({ what: `门上雨篷 ${m3(c.l)}m`, a: '平面有', b: '立面没找到', ok: false }); else if (!near(e[2] - e[0], c.l, 100)) conflict(`门上雨篷宽度（${walls[c.k].on}，平面宽 ${m3(c.l)}m）`, `平面 ${m3(c.l)}m`, `立面 ${m3(e[2] - e[0])}m`, m3(c.l) + 'm', '平面、立面不一致，按平面图', (q => `上板、底衬板各 ${(q * c.d / 1e6).toFixed(2)}㎡，雨棚收边 ${(2 * q / 1000).toFixed(2)}m，吊顶收边 ${(q / 1000).toFixed(2)}m`)(c.l - e[2] + e[0])); }
      const k = Math.round(c.l / 10) + 'x' + Math.round(c.d / 10); const q = grp.get(k) || { l: Math.round(c.l / 10) / 100, d: Math.round(c.d / 10) / 100, n: 0, at: new Set() }; q.n++; q.at.add(walls[c.k].on); grp.set(k, q); }
    for (const q of [...grp.values()].sort((a, b) => a.l - b.l)) { const at = [...q.at].join('、') + '外墙门上'; row('doorCanTop', at, q.l, q.d, q.n, us); row('doorCanBot', at, q.l, q.d, q.n, us); row('canTrim', at + '，周长', 2 * (q.l + q.d), null, q.n, us); row('canCeilTrim', at, q.l, null, q.n, us); }
    P.nCan = can.filter(c => c.d < 4000).length;
    // 雨篷檐口 = 梁顶 + 檩条：图上只标板底（梁底）时，用结构图的雨篷梁高和檩条高往上加
    const cb = ST0.flatMap(s => [...s.canopy]).reduce((M, [h, n]) => M.set(h, (M.get(h) || 0) + n), new Map()), cp = ST0.flatMap(s => [...s.size.roof]).sort((a, b) => b[1] - a[1])[0]?.[0], ch = [...cb].sort((a, b) => b[1] - a[1])[0]?.[0], canTop = given('canTop') ? +opt.canTop : ch != null && cp != null ? +(ch + cp).toFixed(3) : null;
    if (can.some(c => c.d >= 4000) && PH.some(t => /板底标高/.test(t.s))) { if (canTop == null) ask('canTop', '大雨篷 梁高+檩条高 m', null, '图上只标了雨篷板底标高，算落水管要到檐口'); else notes.push({ name: '大雨篷梁高+檩条高', v: canTop, unit: 'm', src: given('canTop') ? '手工填写' : `结构图构件表：雨篷梁 ${[...cb.keys()].join('、')}m（取最多的），檩条 ${cp}m` }); }
    for (const c of can.filter(c => c.d >= 4000)) { const hz = c.k === 'b' || c.k === 't', full = near(c.l, hz ? w.r - w.l : w.t - w.b, 500), ex = full ? walls[c.k].L - m3(c.l) : 0;
      // 雨棚不一定是整块矩形：沿墙切成几段，每段量自己的进深
      const poly = F.L.filter(s => s.closed && s.P.length > 4 && /雨[篷棚蓬]|CANOPY/i.test(s.ly) && s.box.every((q, i) => near(q, c.x[i], 60)))[0], o = hz ? 0 : 1, Q = poly ? poly.P : [[c.x[0], c.x[1]], [c.x[2], c.x[1]], [c.x[2], c.x[3]], [c.x[0], c.x[3]]];
      const cut = [...new Set(Q.map(p => Math.round(p[o])))].sort((p, q) => p - q), S = [];
      for (let i = 1; i < cut.length; i++) { const p = cut[i - 1], q = cut[i]; if (q - p < 50) continue; let t = 0; for (let j = 0; j < Q.length; j++) { const e = Q[j], f = Q[(j + 1) % Q.length]; if (Math.min(e[o], f[o]) < (p + q) / 2 && Math.max(e[o], f[o]) > (p + q) / 2) t = Math.max(t, ...[e, f].map(z => c.k === 'l' ? c.x[2] - z[0] : c.k === 'r' ? z[0] - c.x[0] : c.k === 'b' ? c.x[3] - z[1] : z[1] - c.x[1])); } if (t > 50) S.push({ p, q, d: t }); }
      const v = walls[c.k].v, rev = c.k === 't' || c.k === 'l', A0 = w.A[o], use = [], tag = S.length > 1;
      const nd = S.map(s => { const y = c.k === 'l' ? c.x[2] - s.d : c.k === 'r' ? c.x[0] + s.d : c.k === 'b' ? c.x[3] - s.d : c.x[1] + s.d; s.y = y; if (c.gap > 300) { s.y = c.k === 'l' ? w.l : c.k === 'r' ? w.r : c.k === 'b' ? w.b : w.t; const e = c.k === 'l' || c.k === 'b' ? [s.y - 1500, s.y + 100] : [s.y - 100, s.y + 1500]; s.box = hz ? [s.p - 300, e[0], s.q + 300, e[1]] : [e[0], s.p - 300, e[1], s.q + 300]; const P0 = []; for (const o of F.C) if (inB(s.box, o.x, o.y) && o.r > 40 && o.r < 200 && /水|漏|沟|DRAIN|PIPE/i.test(o.ly) && !P0.some(z => Math.hypot(z.x - o.x, z.y - o.y) < 60)) P0.push(o); const main = eaveK.includes(c.k) ? (hz ? w.ax : w.ay).filter(t => P0.some(z => near(hz ? z.x : z.y, t, 900))).length : 0; return s.n = P0.length - main; } s.box = hz ? [s.p - 600, y - 600, s.q + 600, y + 600] : [y - 600, s.p - 600, y + 600, s.q + 600]; return s.n = count(s.box); }), n0 = nd.reduce((t, x) => t + x, 0);
      // 天沟靠墙的雨篷：平面图上常画不全，再数立面图上顶到雨篷高度为止的立管；穿过雨篷往上走的是屋面雨水管，不能算成雨篷的
      let own = null; if (c.gap > 300 && v && v.zero != null) { const a0 = rev ? v.x1 - (c.x[o + 2] - A0) : v.x0 + (c.x[o] - A0), a1 = a0 + c.l, X = []; for (const g of F.L) if (/雨水|落水/.test(g.ly)) for (let i = 1; i < g.P.length; i++) { const [e, f] = [g.P[i - 1], g.P[i]], lo = Math.min(e[1], f[1]) - v.zero, hi = Math.max(e[1], f[1]) - v.zero; if (Math.abs(e[0] - f[0]) < 2 && lo < 800 && hi > 3000 && hi < 1000 * P.eave - 2000 && e[0] > a0 - 700 && e[0] < a1 + 700) X.push(e[0]); }
        X.sort((p, q) => p - q); own = X.reduce((n, x, i) => n + (i === 0 || x - X[i - 1] > 400 ? 1 : 0), 0); const axN = (hz ? w.ax : w.ay).filter(t => t > c.x[o] - 300 && t < c.x[o + 2] + 300).length;
        if (own) { if (own !== n0) conflict(`卸货雨棚雨水管（${walls[c.k].on}外）`, `平面图画 ${n0}`, `立面图画 ${own}`, own, '立面图每根都画到雨篷底，按立面图'); }
        else if (eaveK.includes(c.k)) { row('bigCanSump', walls[c.k].on + '外，每根轴线 1 个', null, null, axN, us); notes.push({ name: `卸货雨棚雨水管（${walls[c.k].on}外）`, v: '不另算', unit: '', src: '立面图上这里只有从屋面檐口一直到地面的雨水管，没有雨篷自己的；雨篷天沟接到这些管上，落水斗按每根轴线 1 个' }); } }
      const byElev = own != null && (own > 0 || eaveK.includes(c.k));
      const single = !cr && line(/雨[篷棚蓬]雨水管.*每跨单排/), noPipe = !byElev && !cr && !single && !n0; if (noPipe) { ask('canPipeN', '卸货雨棚雨水管根数', null, '图上没画，也没写布置说明'); if (!given('canPipeN')) missing.push('卸货雨棚雨水管根数'); }
      const ax = hz ? w.ax : w.ay; for (const s of S) s.r = single ? ax.filter(t => t > s.p - 300 && t < s.q + 300).length : null;
      const r = byElev ? own : noPipe && given('canPipeN') ? +opt.canPipeN : single ? S.reduce((t, s) => t + s.r, 0) : ruleN(cr, ax.length), u = r ?? n0;
      if (!byElev) check.push({ what: '卸货雨棚雨水管', a: r == null ? '没写布置说明' : noPipe ? `手工填 ${r}` : `说明 ${r}`, b: noPipe ? '平面没画' : `平面 ${n0}`, ok: r === n0 || (noPipe && r != null), one: r == null && n0 > 0 }); if (!byElev && r != null && n0 && r !== n0) conflict('卸货雨棚雨水管', `说明应为 ${r}`, `平面画 ${n0}`, r, '图上有布置说明，按说明');
      if (S.length > 1 && noPipe && r != null) { // 人填的总根数：按每段占几根轴线分
        const A = S.map(s => ax.filter(t => t > s.p - 300 && t < s.q + 300).length), T = A.reduce((t, x) => t + x, 0); let left = r; S.forEach((s, i) => { s.k = i === S.length - 1 ? left : Math.round(r * A[i] / T); left -= s.k; }); }
      const eav = LV.filter(q => q.k === 'eave' && q.val < P.eave - .3).map(q => q.val), def = eav.length ? Math.max(...eav) : null; let per = 0; // 墙檩让墙面两头各外移一半，所以加长归第一段和最后一段
      // 雨水管立在哪里：看旁边那面墙的立面图。只在墙根画了立管、雨棚外沿没画的，管子要沿雨棚底横着走回墙边，加一段进深
      const sides = Object.entries(walls).filter(([k, q]) => q.v && q.v.zero != null && (k === 'b' || k === 't') !== hz).map(([k, q]) => { const r2 = k === 't' || k === 'l', first = c.k === 'l' || c.k === 'b', left = first !== r2, x0 = left ? q.v.wl : q.v.wr, z = q.v.zero, D = [];
        for (const g of F.L) if (/水|漏|沟|管/.test(g.ly)) for (let i = 1; i < g.P.length; i++) { const [e, f] = [g.P[i - 1], g.P[i]]; if (Math.abs(e[0] - f[0]) < 2 && Math.abs(e[1] - f[1]) > 3000 && Math.min(e[1], f[1]) > z - 2500 && Math.max(e[1], f[1]) < z + 1000 * P.eave) { const t = left ? x0 - e[0] : e[0] - x0; if (t > 5 && t < 30000) D.push(t); } } return D; });
      const back = d => sides.some(D => D.some(t => t < 600) && !D.some(t => Math.abs(t - d) < 700));
      S.forEach((s, i) => { const l = m3(s.q - s.p) + ((i === 0) + (i === S.length - 1)) * ex / 2, d = m3(s.d + (c.gap > 300 ? c.gap : 0)), nm = walls[c.k].on + '外' + (tag ? `，第 ${i + 1} 段（进深 ${d}m）` : c.gap > 300 ? '，宽度按挑出长度，含靠墙天沟' : '');
        const near1 = PH.filter(t => (/檐口/.test(t.s) || (leg && /板?底标高/.test(t.s))) && num(t.s) != null && inB(hz ? [s.p, s.y - (leg ? 12000 : 4000), s.q, s.y + (leg ? 12000 : 4000)] : [s.y - (leg ? 12000 : 4000), s.p, s.y + (leg ? 12000 : 4000), s.q], t.x, t.y)).sort((a, b) => leg ? Math.abs((hz ? a.x : a.y) - (s.p + s.q) / 2) - Math.abs((hz ? b.x : b.y) - (s.p + s.q) / 2) : 0).map(t => ({ v: num(t.s), low: !/檐口/.test(t.s) }))[0], up = near1?.low ? canTop : 0, he = near1 ? +(near1.v + (up ?? 0)).toFixed(3) : def; if (near1?.low && up == null) remark.bigCanPipe = '图上只有雨篷板底标高，没读到雨篷梁高和檩条高，管长偏短，请填'; const heS = near1?.low && up ? `${near1.v}（板底）+ 雨篷梁和檩条 ${up} = ${he}` : he; if (he == null) missing.push('卸货雨棚檐口标高');
        const e0 = v ? (rev ? v.x1 - (s.q - A0) : v.x0 + (s.p - A0)) : null, e1 = v ? (rev ? v.x1 - (s.p - A0) : v.x0 + (s.q - A0)) : null, gr = v ? (tag ? groundOf(c.k, e0, e1) : groundOf(c.k)) : P.ground, k = S.length === 1 ? u : s.k ?? s.r ?? s.n;
        row('bigCan', nm, l, d, 1, us); row('bigCanGutter', nm.replace(/，宽度按.*/, ''), l, null, 1, us); if (k || !byElev) row('bigCanSump', nm.replace(/，宽度按.*/, ''), null, null, k, us); const run = tag && back(s.d) ? d : 0; if (run && k && he != null) extra.push({ what: '卸货雨棚雨水管的横管', v: `${k} 根各加 ${run}m，共 ${m3(1000 * run * k)}m，已计入`, why: `${nm}：旁边那面墙的立面图上，立管贴着墙，雨棚外沿没有立管，所以按从天沟横走回墙边算；横的那段图上没画出来，不对的话请减掉` }); if (he != null && (k || !byElev)) row('bigCanPipe', nm.replace(/，宽度按.*/, ''), he - gr + .5 + run, null, k, `雨棚檐口 ${heS} 到室外地坪 ${gr} 再加 0.5m${run ? `，再加横着走回墙边 ${run}m（侧面的立面图上立管贴着墙）` : ''}；` + us); per += 2 * l; });
      const dd = S.map(s => m3(s.d)), gap = ex * (Math.max(...dd) - Math.min(...dd)); if (tag && gap > .005) conflict('卸货雨棚屋面板的墙檩加长', `两头各 ${m3(500 * ex)}m`, '各段进深不一样，图上没写加长归哪段', '按两头各一半', '墙檩让两头的墙面外移', `归别的段最多少 ${gap.toFixed(2)}㎡`);
      if (c.gap > 300) per = per / 2 + 2 * m3(S[0].d + c.gap); // 天沟在靠墙一侧：只有外边和两侧有收边，挑出长度含天沟
      else per += m3(S[0].d + S[S.length - 1].d + S.slice(1).reduce((t, s, i) => t + Math.abs(s.d - S[i].d), 0)); row('canTrim', walls[c.k].on + '外卸货雨棚，' + (c.gap > 300 ? '外边和两侧' : '周长'), per, null, 1, us); }
    // ---- 楼承板：写了“组合楼板”的填充区 ----
    const wb = [w.l, w.b, w.r, w.t], fl = F.H.filter(h => h.area > 4e6 && h.area < .5 * (w.r - w.l) * (w.t - w.b) && h.box[0] >= wb[0] - 50 && h.box[2] <= wb[2] + 50 && h.box[1] >= wb[1] - 50 && h.box[3] <= wb[3] + 50);
    const T = F.phr.filter(t => inB(wb, t.x, t.y)); let i = 0; const slabs = [];
    for (const h of fl) { const s = T.filter(t => inside(h.loops[0], t.x + t.h, t.y + t.h / 2)).map(t => t.s); if (!s.some(x => /组合楼板|楼承板/.test(x))) continue; const lv = s.map(num).find(x => x != null); slabs.push({ h, lv }); }
    slabs.sort((a, b) => (a.lv ?? 0) - (b.lv ?? 0) || a.h.box[0] - b.h.box[0]);
    // 一块板：外接矩形，再扣没有板的角
    const plate = (Q, nm, src) => { const bx = boxOf(Q), a = m3(bx[2] - bx[0]), c = m3(bx[3] - bx[1]); row('deck', nm, a, c, 1, src); row('deckEdge', nm + '，周长', 2 * (a + c), null, 1, src);
      const cut = a * c - areaOf(Q) / 1e6; if (cut <= .05) return; const xs = [...new Set(Q.map(p => Math.round(p[0])))].filter(x => x > bx[0] + 20 && x < bx[2] - 20), ys = [...new Set(Q.map(p => Math.round(p[1])))].filter(y => y > bx[1] + 20 && y < bx[3] - 20);
      if (xs.length === 1 && ys.length === 1) for (const p of [xs[0] - bx[0], bx[2] - xs[0]]) for (const q of [ys[0] - bx[1], bx[3] - ys[0]]) if (near(p * q / 1e6, cut, .02)) { row('deck', nm + '，扣没有楼板的一角', m3(p), m3(q), -1, src); return; }
      row('deck', nm + '，扣没有楼板的部分（按板边线围的面积）', cut, null, -1, src); };
    const ST = wrong ? [] : opt.slabs || []; // 别的楼栋的板边线不能拿来用
     Object.assign(deckN, { arcSlabs: slabs.length, strSlabs: ST.length }); const fillA = slabs.reduce((t, o) => t + o.h.area / 1e6, 0);
    const hole = o => ST.some(p => p !== o && p.title === o.title && areaOf(p.Q) > areaOf(o.Q) + 1 && o.Q.every(q => inside(p.Q, q[0], q[1]))), HO = ST.filter(hole);
    if (ST.length) { for (const o of HO) { const a = areaOf(o.Q) / 1e6, l = o.Q.reduce((t, q, i) => { const z = o.Q[(i + 1) % o.Q.length]; return t + Math.hypot(z[0] - q[0], z[1] - q[1]); }, 0) / 1000; row('deck', `${o.name}，扣板中间的洞口`, a, null, -1, `结构图 ${o.title}，板边线里面的一圈`); row('deckEdge', `${o.name}，洞口周边`, l, null, 1, `结构图 ${o.title}`); conflict('楼承板中间的洞口', '板边线里面还有一圈板边线', '', `按洞口扣 ${a.toFixed(2)}㎡，洞边算边模`, '如果这一圈是降板，不该扣，只算降板边模'); }
      for (const o of ST.filter(o => !HO.includes(o))) plate(o.Q, `${o.name}${o.lv != null ? '，板顶标高 ' + o.lv.toFixed(3) : ''}`, `结构图 ${o.title}，板边线`); const A = ST.reduce((t, o) => t + (HO.includes(o) ? -1 : 1) * areaOf(o.Q) / 1e6, 0);
      check.push({ what: '楼承板块数', a: `建筑图填充 ${slabs.length}`, b: `结构图板边线 ${ST.length - HO.length}`, ok: slabs.length === ST.length - HO.length });
      if (Math.abs(A - fillA) > .5) conflict('楼承板范围', `建筑图填充 ${fillA.toFixed(2)}㎡`, `结构图板边线 ${A.toFixed(2)}㎡`, A.toFixed(2) + '㎡', '有结构图时按楼板布置图的板边线：板铺过钢梁，建筑图填充只画到墙边', (A - fillA).toFixed(2) + '㎡'); }
    else if (slabs.length) notes.push({ name: '楼承板范围', v: '按建筑图填充', unit: '', src: ST0.length ? '结构图没读到板边线。报价部规则是算到柱外皮，填充一般只画到墙边，可能偏小，请核对' : '没有放结构图。填充一般只画到墙边，板实际要铺过钢梁，放进结构图后会按楼板布置图的板边线算' });
    for (const { h, lv } of slabs) { i++; const same = [...ST].sort((p, q) => Math.abs(areaOf(p.Q) - h.area) - Math.abs(areaOf(q.Q) - h.area))[0]; // 板名跟着结构图走，免得两边编号对不上
      const nm = same ? same.name : `夹层${i}${lv != null ? '，标高 ' + lv.toFixed(3) : ''}`; if (!ST.length) plate(h.loops[0], nm, us);
      for (const k of ['b', 'r', 't', 'l']) { const E = []; const Q = h.loops[0]; for (let j = 0; j < Q.length; j++) { const p = Q[j], q = Q[(j + 1) % Q.length], hz = Math.abs(p[1] - q[1]) < 2, vt = Math.abs(p[0] - q[0]) < 2; if ((k === 'b' || k === 't') && hz && near(p[1], w[k], 700)) E.push([Math.min(p[0], q[0]), Math.max(p[0], q[0])]); if ((k === 'l' || k === 'r') && vt && near(p[0], w[k], 700)) E.push([Math.min(p[1], q[1]), Math.max(p[1], q[1])]); }
        const l = m3(union(E, -Infinity, Infinity).reduce((s, [p, q]) => s + q - p, 0)); if (l > .1) (walls[k].slab ||= []).push([nm, l]); } }
    if (!slabs.length) notes.push({ name: '楼承板', v: '没有', unit: '', src: line(/无组合楼板|支模现浇/) || us + ' 没找到写“组合楼板”的区域' });
    // ---- 防火隔墙：上层平面里仍然画着的内墙 ----
    // 图例粗线：左边一段带颜色的粗线，右边写“+3.100以上为防火隔墙”，平面图上同样颜色的粗线就是这种墙
    const fl0 = PH.map(t => { const m = t.s.match(/\+?([\d.]+)\s*米?以上.*防火隔?墙/) || t.s.match(/防火隔?墙.{0,3}自\s*([\d.]+)\s*米/); if (!m) return null; const z = F.L.filter(s => s.w > 0 && s.c < 256 && s.box[3] - s.box[1] < 5 && near(s.box[1], t.y + t.h / 2, 1.2 * t.h) && s.box[2] < t.x + t.h && s.box[2] > t.x - 5 * t.h)[0], e = t.s.match(/至\s*([\d.]+)\s*m/); return z ? { c: z.c, lo: +m[1], hi: e ? +e[1] : null, s: t.s } : null; }).filter(Boolean), fk = new Map();
    for (const q of fl0) if (!fk.has(q.c)) fk.set(q.c, { ...q, R: new Map() });
    for (const v of fk.size ? [g, ...upper] : []) { const p = plan(v); for (const s of F.L) { if (!(s.w > 0) || !fk.has(s.c) || s.box[0] < p.l - 50 || s.box[2] > p.r + 50 || s.box[1] < p.b - 50 || s.box[3] > p.t + 50) continue; for (let i = 1; i < s.P.length; i++) { const e = s.P[i - 1], f = s.P[i], hz = Math.abs(e[1] - f[1]) < 30, vt = Math.abs(e[0] - f[0]) < 30; if (hz === vt) continue; const o = hz ? 1 : 0, at = Math.round((e[o] - p.A[o]) / 200), q = [e[1 - o] - p.A[1 - o], f[1 - o] - p.A[1 - o]].sort((a, b) => a - b), R1 = fk.get(s.c).R, k0 = [...R1.keys()].find(k => k[0] === (hz ? 'h' : 'v') && Math.abs(+k.slice(1) - at) <= 1) ?? (hz ? 'h' : 'v') + at; (R1.get(k0) || R1.set(k0, []).get(k0)).push(q); } } }
    if (fk.size && [...fk.values()].some(q => q.R.size)) { fire0 = null; const nm = (A, S, v) => { let j = 0; S.forEach((x, q) => { if (Math.abs(x - v) < Math.abs(S[j] - v)) j = q; }); return A[j]; };
      for (const q of fk.values()) for (const [k0, S] of q.R) { const hz = k0[0] === 'h', pos = +k0.slice(1) * 200; for (const [a, b] of union(S, -1e9, 1e9)) { const L = m3(b - a), off = (hz ? w.A[1] - w.b : w.A[0] - w.l), f = v => roofAt((v + (hz === spanY ? (hz ? w.A[1] - w.b : w.A[0] - w.l) : (hz ? w.A[0] - w.l : w.A[1] - w.b))) / 1000), N = 200;
          // 顺着坡走的墙，高度取这一段屋面线的平均
          let hi = q.hi; if (hi == null) { if (hz === spanY) hi = f(pos); else { hi = 0; for (let i = 0; i < N; i++) hi += f(a + (b - a) * (i + .5) / N) / N; } }
          const X = hz ? [xl, w.ax, w.A[0]] : [yl, w.ay, w.A[1]], Y = hz ? [yl, w.ay, w.A[1]] : [xl, w.ax, w.A[0]], at = `${nm(X[0], X[1], a + X[2])}-${nm(X[0], X[1], b + X[2])} 交 ${nm(Y[0], Y[1], pos + Y[2])} 轴`;
          if (q.hi == null) ceil.push({ hz, pos, a, b });
          row('fire', at, L, +(hi - q.lo).toFixed(3), 1, `平面图粗线，图例“${q.s}”；从 ${q.lo}m 到 ${q.hi != null ? q.hi + 'm' : '屋面线'}`);
          const pg = plan(g), D = new Map(); for (const t of PH) { const u = [t.x - pg.A[0], t.y - pg.A[1]], al = hz ? u[0] : u[1], ac = hz ? u[1] : u[0]; if (al < a || al > b || Math.abs(ac - pos) > 2500 || (t.r % 2 === 0) !== hz) continue; for (const c of t.s.replace(/\s|特/g, '').match(CODE) || []) D.set(c, (D.get(c) || 0) + 1); }
          for (const [c, n] of D) { const z = c.match(/(\d\d)(\d\d)/), wd = +z[1] / 10, hd = +z[2] / 10 - q.lo; if (hd > 0 && wd * hd >= 2.5) row('fire', `${at}，扣 ${c}`, wd, +hd.toFixed(3), -n, `${g.title}编号；只扣 ${q.lo}m 以上的部分`); } } } }
    if (fire0 != null) { const N = F.L.filter(s => /墙|WALL/i.test(s.ly) && !/填充/.test(s.ly) && s.P.length === 2 && s.box[0] >= w.l + 250 - 1 && s.box[2] <= w.r + 1 && s.box[1] >= w.b - 1 && s.box[3] <= w.t + 1).map(s => ({ b: s.box, hz: s.box[3] - s.box[1] < 1, L: Math.max(s.box[2] - s.box[0], s.box[3] - s.box[1]) })).filter(s => s.L > 1000 && !(s.hz && (s.b[1] < w.b + 450 || s.b[1] > w.t - 450)) && !(!s.hz && (s.b[0] < w.l + 450 || s.b[0] > w.r - 450)));
      const used = new Set(); for (let a = 0; a < N.length; a++) { if (used.has(a)) continue; for (let c = a + 1; c < N.length; c++) { if (used.has(c) || N[a].hz !== N[c].hz) continue; const o = N[a].hz ? 1 : 0, p = 1 - o, dd = Math.abs(N[a].b[o] - N[c].b[o]); if (dd < 80 || dd > 420) continue; const ov = Math.min(N[a].b[p + 2], N[c].b[p + 2]) - Math.max(N[a].b[p], N[c].b[p]); if (ov < .8 * Math.max(N[a].L, N[c].L)) continue; used.add(a); used.add(c);
          const L = m3((N[a].L + N[c].L) / 2), pos = (N[a].b[o] + N[c].b[o]) / 2, mid = (N[a].b[p] + N[a].b[p + 2] + N[c].b[p] + N[c].b[p + 2]) / 4, d = spanY ? ((N[a].hz ? pos : mid) - w.b) / 1000 : ((N[a].hz ? mid : pos) - w.l) / 1000;
          const nm = (A, S, v) => { let j = 0; S.forEach((x, q) => { if (Math.abs(x - v) < Math.abs(S[j] - v)) j = q; }); return A[j]; }, lo = N[a].hz ? N[a].b[0] : N[a].b[1], hi = N[a].hz ? N[a].b[2] : N[a].b[3];
          const at = N[a].hz ? `${nm(xl, w.ax, lo)}-${nm(xl, w.ax, hi)} 交 ${nm(yl, w.ay, pos)} 轴` : `${nm(yl, w.ay, lo)}-${nm(yl, w.ay, hi)} 交 ${nm(xl, w.ax, pos)} 轴`;
          row('fire', at, L, +(roofAt(d) - fire0).toFixed(3), 1, `${us}；从 ${fire0}m 到屋面线`); break; } } } }

  // ---- 门窗：平面图编号为准，立面图形和门窗表核对 ----
  const codes = []; for (const t of PH) { if (!inB([G.l - 3000, G.b - 3000, G.r + 3000, G.t + 3000], t.x, t.y) || t.h > 1500) continue; for (const c of t.s.replace(/\s|特/g, '').match(CODE) || []) if (!codes.some(q => q.c === c && Math.hypot(q.x - t.x, q.y - t.y) < 600)) codes.push({ c, x: t.x, y: t.y, r: t.r }); }
  const tab = new Map(); for (const TH of [PH, F.phr]) { if (tab.size) break; for (const t of TH) { const s = t.s.match(/^(\d{3,4})\s*[xX×*]\s*(\d{3,4})$/); if (!s) continue; const R0 = TH.filter(q => q !== t && Math.abs(q.y - t.y) < t.h * 1.5 && Math.abs(q.x - t.x) < 40 * t.h); const c = R0.filter(q => q.x < t.x).map(q => q.s.replace(/\s|特/g, '').match(CODE)?.[0]).find(Boolean), n = R0.filter(q => q.x > t.x && /^\d{1,3}$/.test(q.s)).sort((a, b) => a.x - b.x)[0]; if (c && n) tab.set(c, { w: +s[1], h: +s[2], n: +n.s, by: t.y }); } }
  const size = c => { const t = tab.get(c); if (t) return [t.w, t.h]; const d = c.match(/(\d\d)(\d\d)/); return [+d[1] * 100, +d[2] * 100]; };
  const isWin = c => /^(X?C|BYC|FC)/.test(c), wallOpen = { b: [], r: [], t: [], l: [] };
  for (const q of codes) { const D = { b: Math.abs(q.y - G.b), t: Math.abs(q.y - G.t), l: Math.abs(q.x - G.l), r: Math.abs(q.x - G.r) }; const k = Object.keys(D).filter(k => (k === 'b' || k === 't' ? q.r % 2 === 0 : q.r % 2 === 1)).sort((a, b) => D[a] - D[b])[0]; if (k && D[k] < 2000) wallOpen[k].push(q); }
  const tot = new Map();
  // 外板扣门窗。竖铺看洞口宽，横铺看洞口高；窗按规则分档，门按放得下的整块数
  const outCut = (nm, wm, h, n, win, src) => { const k = win ? panelN(hor ? h : wm, P.outMod) : Math.floor((hor ? h : wm) / P.outMod + 1e-6), t = +(k * P.outMod).toFixed(3); if (k) row('outer', `扣 ${nm}，每樘 ${k} 块板${hor ? '高' : '宽'}`, hor ? wm : t, hor ? t : h, -n, src); };
  const inN = (wm, win) => win ? panelN(wm, P.inMod) : Math.floor(wm / P.inMod + 1e-6);
  const bandPat = swatch(/色带/).map(q => q.pat);
  for (const k of ['b', 'r', 't', 'l']) { const w = walls[k], v = w.v; if (!v || v.zero == null) continue;
    const hz = P.eave - P.brick, S = '立面图 ' + w.name.replace(/轴墙体.*/, '轴'); let steps = [];
    if (w.gable && !paras.length) { const avg = (P.eave + ridgeH) / 2; for (const key of ['outer', 'wool', 'inner']) row(key, w.name + '，山墙平均高', w.L, key === 'outer' ? oh(avg - P.brick) : avg - P.brick, 1, S); row('gTrim', w.name, w.L, null, 1, S); row('tCorner', w.name + ' 两端', hz, null, 2, S); }
    else if (w.gable) { let left = [[v.wl, v.wr]]; for (const p of paras) { const y = v.zero + 1000 * p; const u = union(left.flatMap(([a, b]) => { const o = []; for (const s of F.L) for (let i = 1; i < s.P.length + (s.closed ? 1 : 0); i++) { const e = s.P[i - 1], f = s.P[i % s.P.length]; if (near(e[1], y, 15) && near(f[1], y, 15) && Math.abs(e[0] - f[0]) > 500 && Math.min(e[0], f[0]) >= v.wl - 50 && Math.max(e[0], f[0]) <= v.wr + 50) o.push([Math.max(a, Math.min(e[0], f[0])), Math.min(b, Math.max(e[0], f[0]))]); } return o; }), v.wl, v.wr); if (u.length) { for (const [a, b] of u) steps.push({ p, a, b }); left = minus(left, u); } }
      const un = left.reduce((s, [a, b]) => s + b - a, 0); if (un > 200) { conflict(w.name + ' 女儿墙', `有 ${m3(un)}m 没找到女儿墙顶线`, '', '这段按最低的女儿墙标高', '立面图没画全'); for (const [a, b] of left) steps.push({ p: Math.min(...paras), a, b }); }
      steps.sort((a, b) => a.a - b.a); const ex = w.L - (v.wr - v.wl) / 1000; steps.forEach(s => s.L = m3(s.b - s.a)); const mid = steps.reduce((a, b) => b.L > a.L ? b : a, steps[0]); mid.L += ex; // 檩条那点加长放在最长一段
      const by = new Map(); for (const s of steps) by.set(s.p, [...(by.get(s.p) || []), s]);
      for (const [p, A] of by) { const same = A.every(s => near(s.L, A[0].L, .01)); for (const s of same ? [{ L: A[0].L, n: A.length }] : A.map(s => ({ L: s.L, n: 1 }))) for (const key of ['outer', 'wool']) row(key, `${w.name} 女儿墙顶 ${p.toFixed(3)} 段`, s.L, key === 'outer' ? oh(p - P.brick) : p - P.brick, s.n, S); }
      const avg = (P.eave + ridgeH) / 2; row('inner', w.name + '，山墙平均高', w.L, avg - P.brick, 1, S);
      let d = 0; for (const s of steps) { // 背板：这一段女儿墙顶到屋面线的平均高
        const x0 = d, x1 = d + s.L, half = span / 2; const I = (a, b) => (roofAt(a) + roofAt(b)) / 2 * (b - a); const ar = x0 < half && x1 > half ? I(x0, half) + I(half, x1) : I(x0, x1); row('back', `${w.name} ${s.p.toFixed(3)} 段，到屋面线平均高`, s.L, +(s.p - ar / (x1 - x0)).toFixed(4), 1, S); d = x1; }
      row('pCap', w.name, w.L, null, 1, S); row('startPlate', w.name + '，屋面板靠女儿墙的那条边', w.L, null, 1, S); row('pBase', w.name, w.L, null, 1, S); const lo = steps[0].p, hi = steps[steps.length - 1].p; row('pEnd', w.name + ' 两端', (lo + hi) / 2 - P.eave, null, 2, S); let js = 0; for (let i = 1; i < steps.length; i++) js += Math.abs(steps[i].p - steps[i - 1].p); if (js > .01) row('pEnd', w.name + ' 高低跨', js, null, 1, S); }
    else { for (const key of ['outer', 'wool', 'inner']) row(key, w.name, w.L, key === 'outer' ? oh(hz) : hz, 1, S); row('tTop', w.name, w.L, null, 1, S); row('tCorner', w.name + ' 两端', hz, null, 2, S); }
    row('tBase', w.name, w.L, null, 1, S); row('iBase', w.name, w.L, null, 1, S); row('iTop', w.name, w.L, null, 1, S); for (const [nm, l] of w.slab || []) { row('iBase', `${w.name} 遇${nm}`, l, null, 1, U.title); row('iTop', `${w.name} 遇${nm}`, l, null, 1, U.title); }
    if (P.band) { const sol = F.H.filter(h => (/SOLID/.test(h.pat) || bandPat.includes(h.pat)) && near(h.box[3] - h.box[1], 1000 * P.band, 10) && h.box[0] >= v.wl - 50 && h.box[2] <= v.wr + 50 && h.box[1] > v.zero && h.box[3] < v.y1); const l = m3(union(sol.map(h => [h.box[0], h.box[2]]), v.wl, v.wr).reduce((s, [a, b]) => s + b - a, 0)), fullL = near(l, (v.wr - v.wl) / 1000, .2); if (w.gable || l) check.push({ what: '色带 ' + w.name, a: `说明高 ${P.band}m`, b: `立面填充长 ${l}m`, ok: l > 0 }); if (l) row('band', w.name, fullL ? w.L : l, P.band, 1, S); else if (w.gable && given('band')) row('band', w.name + '，立面没画，按整面墙长', w.L, P.band, 1, '手工填的色带高度'); }
    // 图上的排板线
    const H = F.H.filter(h => h.step && near(h.step, 1000 * P.outMod, 3) && h.box[0] < v.wl + 500 && h.box[2] > v.wr - 500 && h.box[1] > v.y0 && h.box[3] < v.y1)[0];
    if (H && !w.gable) { const top = (H.box[3] - v.zero) / 1000; if (P.eave - top > .2 && P.eave - top < 1) conflict(`外墙板顶（${w.on}）`, `檐口标高 ${P.eave}`, `立面图排板填充只画到 ${top.toFixed(2)}`, P.eave, '按檐口标高算到顶', `按填充算会少 ${(w.L * (P.eave - top)).toFixed(2)}㎡`); }
    const box = rects([v.wl - 50, v.zero - 400, v.wr + 50, v.zero + 1000 * P.eave]);
    for (const q of patches(/泄爆.*无.{0,3}内板|无.{0,3}内板.*泄爆/, [v.wl - 50, v.zero - 800, v.wr + 50, v.zero + 1000 * P.eave])) { const l = m3(q.box[2] - q.box[0]), h = +((q.box[3] - v.zero) / 1000 - P.brick).toFixed(3); if (h > 0) row('inner', `扣 ${w.name} 泄爆区（说明写没有内板）`, l, h, -1, S + '，图例填充');
if (q.box[1] < v.zero + 300) { // 泄爆墙从地面起，砖墙高度以下这一截也是墙板
        const at = `${w.name} 泄爆区，地面到砖墙高度`; for (const key of ['outer', 'wool']) row(key, at, l, P.brick, 1, S + '，图例填充落到 ±0.000');
        const M = new Map(), put = (c, x) => (M.get(c) || M.set(c, []).get(c)).push(x), plan1 = k === 'b' || k === 't', rev = k === 't' || k === 'l', A0 = plan1 ? G.A[0] : G.A[1];
        for (const o of wallOpen[k]) { const t = (plan1 ? o.x : o.y) - A0, x = rev ? v.x1 - t : v.x0 + t; if (x > q.box[0] && x < q.box[2]) { put(o.c, x); o.blast = true; } }
        for (const [c, X] of M) { const [W, Hh] = size(c), wm = W / 1000, hm = Hh / 1000, n = X.length, nm = `${c} ${at}`;
          if (Hh > 1000 * P.brick) continue; row('oTrim', nm, isWin(c) ? 2 * (wm + hm) : wm + 2 * hm, null, n, S); if (wm * hm <= SMALL) continue; row('wool', `扣 ${nm}`, wm, hm, -n, S); outCut(nm, wm, hm, n, isWin(c), S); } } }
    const gp = new Map(); for (const q of wallOpen[k]) (gp.get(q.c) || gp.set(q.c, []).get(q.c)).push(q);
    const upr = segs([v.wl - 50, v.zero - 400, v.wr + 50, v.zero + 1000 * P.eave]).flatMap(s => { const o = []; for (let i = 1; i < s.P.length + (s.closed ? 1 : 0); i++) { const p = s.P[i - 1], q = s.P[i % s.P.length]; if (Math.abs(p[0] - q[0]) < 1 && Math.abs(p[1] - q[1]) > 1500) o.push({ x: p[0], lo: Math.min(p[1], q[1]), hi: Math.max(p[1], q[1]) }); } return o; });
    // 上层窗：一层平面看不到，立面图上写了编号、窗台高过 3m 的，按立面编号数，再和上层平面核对
    const up = new Map(); for (const t of PH) { if (t.x < v.wl || t.x > v.wr || t.y < v.zero + 3000 || t.y > v.zero + 1000 * P.eave || t.r) continue; for (const c of t.s.replace(/\s|特/g, '').match(CODE) || []) if (isWin(c)) (up.get(c) || up.set(c, []).get(c)).push(t); }
    // 两个同样大小的窗号叠在同一处，是一樘窗写了两遍，留带后缀的那个
    const upAll = [...up].flatMap(([c, A]) => A.map(t => ({ c, t }))); for (const q of upAll) if (upAll.some(o => o !== q && size(o.c).join() === size(q.c).join() && o.c.length > q.c.length && Math.hypot(o.t.x - q.t.x, o.t.y - q.t.y) < 600)) { const A = up.get(q.c); A.splice(A.indexOf(q.t), 1); if (!A.length) up.delete(q.c); }
    const hiWin = []; for (const [c, A] of up) { const [W, Hh] = size(c), F0 = []; for (const b of box.filter(b => near(b[2] - b[0], W, 60) && b[1] > v.zero + 3000).sort((p, q) => p[1] - q[1])) { const o = F0.find(o => near(o.x, b[0], 200) && b[1] < o.hi + 300); if (o && near(o.hi - o.lo, Hh, 80) && b[1] > o.hi - 100) continue; if (o) o.hi = Math.max(o.hi, b[3]); else F0.push({ x: b[0], lo: b[1], hi: b[3] }); }
      const E = []; for (const t of A) { const o = F0.filter(o => !E.includes(o) && near(o.hi - o.lo, Hh, 80) && t.x > o.x - 1500 && t.x < o.x + W + 1500 && t.y > o.lo - 2500 && t.y < o.hi + 2500).sort((p, q) => Math.hypot(p.x + W / 2 - t.x, (p.lo + p.hi) / 2 - t.y) - Math.hypot(q.x + W / 2 - t.x, (q.lo + q.hi) / 2 - t.y))[0]; if (o) E.push(o); }
      if (!E.length) continue;
      // 上层平面这面墙旁边写的窗号，按同样大小数；平面、立面编号可能不一样（例如平面写防火窗 FC乙6012，立面写 C6012）
      const pl2 = upper.map(u => { const p = plan(u), dd = q => ({ b: Math.abs(q.y - p.b), t: Math.abs(q.y - p.t), l: Math.abs(q.x - p.l), r: Math.abs(q.x - p.r) }[k]), M = new Map(); for (const q of PH) if (q.x > p.l - 3000 && q.x < p.r + 3000 && q.y > p.b - 3000 && q.y < p.t + 3000 && (q.r % 2 === 0) === (k === 'b' || k === 't') && dd(q) < 2500) for (const z of q.s.replace(/\s|特/g, '').match(CODE) || []) if (isWin(z) && size(z)[0] === W && size(z)[1] === Hh) M.set(z, (M.get(z) || 0) + 1); return M; }).sort((a, b) => [...b.values()].reduce((x, y) => x + y, 0) - [...a.values()].reduce((x, y) => x + y, 0))[0] || new Map();
      hiWin.push({ c, W, Hh, E, n: A.length, pl2 }); }
    for (const { c, W, Hh, E, n, pl2 } of hiWin) { const wm = W / 1000, hm = Hh / 1000, z0 = Math.round((median(E.map(o => o.lo)) - v.zero) / 10) / 100, h9 = hm, src = `${S}编号，窗台标高 ${z0.toFixed(2)}m`, nm = `${c} ${w.name}（窗台 ${z0.toFixed(1)}m）`;
      const same = hiWin.filter(q => q.W === W && q.Hh === Hh), nE = same.reduce((t, q) => t + q.n, 0), nP = [...pl2.values()].reduce((t, q) => t + q, 0), odd = [...pl2].filter(([z]) => !same.some(q => q.c === z));
      check.push({ what: nm, a: `立面编号 ${n}${nE !== n ? `，同尺寸共 ${nE}` : ''}`, b: `立面窗框 ${E.length}，上层平面同尺寸 ${nP}`, ok: n === E.length && nE === nP }); if (nE !== nP || n !== E.length) conflict(nm + ' 数量', `立面编号 ${n}，窗框 ${E.length}`, `上层平面同尺寸 ${nP}`, n, '按立面图编号');
      else if (odd.length && c === same[0].c) conflict(`上层窗编号（${w.on}）`, `立面图写 ${c}`, `平面图其中 ${odd.map(([z, m]) => `${m} 樘写 ${z}`).join('、')}`, '数量和尺寸一样，面积不变', '编号不同，订货前请核对窗的类型');
      const t = tot.get(c) || { n: 0, wm, hm }; t.n += n; tot.set(c, t); row('win', nm, wm, hm, n, src); row('oTrim', nm, 2 * (wm + hm), null, n, src); row('nTrim', nm, 2 * (wm + hm), null, n, src);
      if (wm * hm <= SMALL) { notes.push({ name: `${nm} 不扣板`, v: +(wm * hm).toFixed(2), unit: '㎡', src: '不超过 2.5㎡，外板、棉、内板都不扣，收边照算' }); continue; }
      row('wool', `扣 ${nm}`, wm, h9, -n, src); const im = inN(wm, true); if (im) row('inner', `扣 ${nm}，${im} 块板宽`, +(im * P.inMod).toFixed(3), h9, -n, src); outCut(nm, wm, h9, n, true, src); }
    for (const [c, A] of [...gp].sort((a, b) => isWin(b[0]) - isWin(a[0]) || a[0].localeCompare(b[0]))) { const [W, Hh] = size(c), n = A.length, wm = W / 1000, hm = Hh / 1000;
      // 立面上同样大小的框（允许上下分格画成几段）
      const cd = box.filter(b => near(b[2] - b[0], W, 30)), cols = []; for (const b of cd) { const o = cols.find(o => near(o.x, b[0], 200) && b[1] < o.hi + 500 && b[3] > o.lo - 500); if (o) { o.lo = Math.min(o.lo, b[1]); o.hi = Math.max(o.hi, b[3]); } else cols.push({ x: b[0], lo: b[1], hi: b[3] }); }
      let el = cols.filter(o => near(o.hi - o.lo, Hh, 60) && !hiWin.some(q => q.E.some(e => near(e.x, o.x, 200) && near(e.lo, o.lo, 300))));
      // 双开门常按两扇分开画，找左右两根最外的竖线
      if (!el.length) { const vs = upr.filter(l => near(l.hi - l.lo, Hh, 110)), pr = []; for (const p of vs) for (const q of vs) if (near(q.x - p.x, W, 60) && near(p.lo, q.lo, 30) && !pr.some(o => near(o.x, p.x, 200))) pr.push({ x: p.x, lo: p.lo, hi: p.hi }); pr.sort((a, b) => a.x - b.x); for (const o of pr) if (!el.length || o.x > el[el.length - 1].x + W + 50) el.push(o); } // 挨着的两樘门，前一樘的右边线会和后一樘的边线凑成假的一对，不能重叠着数
      const sameSize = [...gp].filter(([d]) => size(d)[0] === W && size(d)[1] === Hh).reduce((s, [, x]) => s + x.length, 0);
      const nCode = PH.filter(t => !t.r && t.x > v.wl && t.x < v.wr && t.y > v.zero - 600 && t.y < v.zero + 3000).reduce((m, t) => m + (t.s.replace(/\s|特/g, '').match(CODE) || []).filter(z => z === c).length, 0); // 立面上写的编号也数一遍，窗框被别的线挡住时靠它核对
      // 双开门常画一个菱形表示开启方向：数菱形下尖角，也能核对樘数
      const tip = new Set(); if (!isWin(c) && el.length !== sameSize) for (const q of F.L) { if (q.box[0] < v.wl || q.box[2] > v.wr || q.box[1] < v.zero - 700 || q.box[1] > v.zero + 1000 * P.brick) continue; for (let i = 1; i < q.P.length; i++) { const [e, f] = q.P[i - 1][1] < q.P[i][1] ? [q.P[i - 1], q.P[i]] : [q.P[i], q.P[i - 1]], dy = f[1] - e[1]; if (near(Math.abs(f[0] - e[0]), W / 2, 20) && dy > .4 * Hh && dy < .6 * Hh && e[1] < v.zero + 600) tip.add(Math.round(e[0] / 100)); } }
      if (tip.size && tip.size === sameSize) check.push({ what: `${c} ${w.name}`, a: `平面 ${n}${sameSize !== n ? `，同尺寸共 ${sameSize}` : ''}`, b: `立面门扇 ${tip.size}`, ok: true });
      else if (el.length !== sameSize && nCode === n) check.push({ what: `${c} ${w.name}`, a: `平面 ${n}`, b: `立面编号 ${nCode}`, ok: true }); else check.push({ what: `${c} ${w.name}`, a: `平面 ${n}${sameSize !== n ? `，同尺寸共 ${sameSize}` : ''}`, b: `立面 ${el.length}`, ok: el.length === sameSize }); if (el.length !== sameSize && nCode !== n && tip.size !== sameSize) conflict(`${c} 数量 ${w.name}`, `平面 ${n}`, `立面同尺寸 ${el.length}`, n, '按平面图');
      const sill = el.length ? (median(el.map(o => o.lo)) - v.zero) / 1000 : isWin(c) ? P.brick : 0, z0 = Math.round(sill * 100) / 100, h9 = Math.max(0, +(z0 + hm - Math.max(z0, P.brick)).toFixed(3)), ar = wm * h9, src = `一层平面图编号，${S}核对${!isWin(c) && z0 > .01 ? `；门底图上在 ${z0.toFixed(2)}m` : ''}`;
      const t = tot.get(c) || { n: 0, wm, hm }; t.n += n; tot.set(c, t); row(isWin(c) ? 'win' : 'door', `${c} ${w.name}`, wm, hm, n, src); if (h9 <= .01) { const nb = A.filter(o => o.blast).length, nw = n - nb; if (nb) notes.push({ name: `${c} ${w.name} 在泄爆区彩板上`, v: nb, unit: '樘', src: '泄爆区彩板从地面起，这几樘已按墙板上的门窗算扣减和收边' }); if (nw) notes.push({ name: `${c} ${w.name} 不扣板、不算收边`, v: nw, unit: '樘', src: `洞口顶 ${(z0 + hm).toFixed(2)}m，全在砖墙（${P.brick}m）里` }); continue; } const per = isWin(c) ? 2 * (wm + hm) : wm + 2 * hm; row('oTrim', `${c} ${w.name}`, per, null, n, src); row('nTrim', `${c} ${w.name}`, per, null, n, src);
      const big = isWin(c) ? wm * hm : ar; // 窗按整樘面积；跨砖墙的门只算落在墙板上的部分
      if (big <= SMALL) { notes.push({ name: `${c} ${w.name} 不扣板`, v: +big.toFixed(2), unit: '㎡', src: (isWin(c) ? '' : '砖墙顶以上') + '不超过 2.5㎡，外板、棉、内板都不扣，收边照算' }); continue; }
      row('wool', `扣 ${c} ${w.name}`, wm, h9, -n, src); const im = inN(wm, isWin(c)); if (im) row('inner', `扣 ${c} ${w.name}，${im} 块板宽`, +(im * P.inMod).toFixed(3), h9, -n, src); outCut(`${c} ${w.name}`, wm, h9, n, isWin(c), src); } }
  const dimSum = new Map(), dimTab = new Map(); for (const [c, t] of tot) { const k = (isWin(c) ? '窗' : c.replace(/[a-zA-Z]$/, '')) + ` ${t.wm}x${t.hm}`; dimSum.set(k, (dimSum.get(k) || 0) + t.n); }
  for (const [c, t] of tab) { const k = (isWin(c) ? '窗' : c.replace(/[a-zA-Z]$/, '')) + ` ${t.w / 1000}x${t.h / 1000}`; dimTab.set(k, (dimTab.get(k) || 0) + t.n); }
  for (const [k, n] of dimSum) { const t = dimTab.get(k); if (dimTab.size) check.push({ what: '外墙 ' + k, a: `平面 ${n}`, b: t == null ? '门窗表没有' : `门窗表 ${t}`, ok: t === n }); if (t == null && dimTab.size) conflict(k + ' 数量', `外墙平面 ${n}`, '门窗表没有这个编号', n, '按平面图；看门窗表里有没有同尺寸、换了编号的门窗'); if (t != null && t !== n) conflict(k + ' 数量', `外墙平面 ${n}`, `门窗表 ${t}`, n, '门窗表可能含内墙门窗，按平面图'); }

  if (P.band && (hor || sand) && P.band > (sand ? .5 : .35) + 1e-6) for (const q of rows.filter(q => q.key === 'band')) { row('outer', `扣色带 ${q.where}`, q.a, q.b, -1, '报价部规则：' + (sand ? '夹芯板色带高过 500 用夹芯板拼接' : '横铺色带高过 350 搭接，外板按实际扣')); if (!sand && P.outMod) { q.b = P.outMod; q.v = q.a * q.b * q.n; q.where += '，按一块板算'; } }
  // ---- 爬梯：山墙立面上一格格的踏棍 ----
  for (const k of gab) { const v = walls[k].v, c = new Map(); for (const s of segs([v.wl, v.zero - 600, v.wr, v.y1])) { const l = s.box[2] - s.box[0]; if (l < 350 || l > 900 || s.box[3] - s.box[1] > 60) continue; const q = Math.round((s.box[0] + s.box[2]) / 100); (c.get(q) || c.set(q, new Set()).get(q)).add(Math.round(s.box[1] / 60)); }
    const b = [...c].sort((a, b) => b[1].size - a[1].size)[0]; if (!b || b[1].size < 12) continue; const x = b[0] * 50, d = Math.min(x - v.wl, v.wr - x) / 1000; const pv = paras.length ? (() => { let q = Math.min(...paras); for (const p of paras) if (F.L.some(s => s.P.some((e, i) => i && near(e[1], v.zero + 1000 * p, 15) && near(s.P[i - 1][1], v.zero + 1000 * p, 15) && Math.min(e[0], s.P[i - 1][0]) < x && Math.max(e[0], s.P[i - 1][0]) > x))) { q = p; break; } return q; })() : roofAt(d);
    row('ladder', `${walls[k].on}，离檐口 ${d.toFixed(2)}m`, +(pv - groundOf(k) + 2 + pv - roofAt(d)).toFixed(3), null, 1, '立面图；女儿墙顶到地坪，加顶上 1m、翻过去 1m 和女儿墙顶到屋面'); }
  rows.push({ key: 'glassCan', where: '图上没有玻璃雨棚', a: null, b: null, n: 0, v: 0, src: '' });

  const rules = ['屋面板、屋面棉按水平投影算；屋面板扣气楼洞口和采光板，不扣排烟天窗（屋面做完再开洞）；屋面棉只扣气楼洞口。', '气楼、天窗只列洞口面积和洞口收边，本体没有列。', '外墙板、墙面棉算到女儿墙顶，内板只算到屋面线，女儿墙内侧另算背板。',
    '门窗按报价部《围护计算规则》扣，只扣砖墙顶以上的部分。不超过 2.5㎡ 的，板和棉都不扣，收边照算：窗看整樘面积，跨砖墙的门只看落在墙板上的面积。棉按实际洞口扣。',
    '窗扣板：宽度超过一块板才扣一块，刚好等于整块数时少扣一块。例如内板 900：901~1800 扣 1 块，1801~2700 扣 2 块。外板 VR1026 和 3m 以上的窗，规则没列表，照同样办法推。门按放得下的整块板扣。横铺板看洞口高度。', '墙长按实际长度，不凑整块板。竖铺墙面的色带都按外贴，外墙板不扣。',
    '墙面收边按通长算，遇门窗洞不断开；门窗收边：窗算四边，门算两侧加顶边，门侧边从门底算起。', '雨棚收边按四边周长算。防火内隔墙按单面面积算。'];
  if (notes.some(n => /不扣板、不算收边/.test(n.name))) rules.push('门窗整个在砖墙高度以内的，只列面积，不扣板，也不算门窗收边。');
  { // ---- 屋面防火吊顶：防火墙顶到屋面的地方，沿墙做一条吊顶，两侧往上翻到屋面 ----
    const W = [...ceil], note = PH.some(t => /防火(?:挑檐|吊顶)/.test(t.s)) || F.phr.some(t => /防火吊顶/.test(t.s)); if (note && W.length) { const up = given('ceilUp') ? +opt.ceilUp : .5, pur = ST0.flatMap(s => s.purlins).find(p => near(p.span, spanY ? axH : axW, .02) && G.ay.filter((y, i) => /^[A-Z]$/.test(yl[i])).every(y => p.axes.some(d => near(d, (y - G.A[1]) / 1000, .05))) && p.off[0] < 2 && p.off[p.off.length - 1] > p.span - 2 && p.off[p.off.length - 1] < p.span + 2) /* 一份结构图常放几栋：字母轴线位置要一根根对得上，檩条要从第一根轴铺到最后一根轴 */, strips = [];
      const uniqL = new Map(); for (const q of W) { const k = q.hz + '|' + Math.round(q.pos / 300); (uniqL.get(k) || uniqL.set(k, []).get(k)).push(q); }
      const ax = (q) => { const S = q.hz ? G.ay.map(y => y - G.A[1]) : G.ax.map(x => x - G.A[0]); return S.reduce((a, b) => Math.abs(b - q.pos) < Math.abs(a - q.pos) ? b : a); };
      const G1 = [...uniqL.values()].map(A => ({ hz: A[0].hz, pos: A[0].pos, S: union(A.map(q => [q.a, q.b]), -1e9, 1e9) })), par = q => q.hz === spanY; // par：墙和檩条同方向
      for (const q of G1.filter(par)) { const c0 = ax(q) / 1000, lo = pur?.off.filter(d => d <= c0 - 1.95).pop(), hi = pur?.off.find(d => d >= c0 + 1.95), ok = lo != null && hi != null, w1 = ok ? c0 - lo : 2, w2 = ok ? hi - c0 : 2; strips.push({ lo: c0 - w1, hi: c0 + w2 }); cross.purlinOk = ok;
        for (const [a, b] of q.S) { const L = m3(b - a), full = L > .98 * (spanY ? axW : axH), l = full ? run : L; row('fireCeil', `沿${(q.hz ? yl : xl)[(q.hz ? G.ay : G.ax).findIndex(v => near(v - (q.hz ? G.A[1] : G.A[0]), ax(q), 1))]}轴防火墙，两侧到檩条 ${w1.toFixed(2)}+${w2.toFixed(2)}，再加两边上翻各 ${up}m`, l, +(w1 + w2 + 2 * up).toFixed(3), 1, ok ? '结构图屋面檩条位置；详图两侧各不少于 2m' : '没有檩条图，按详图两侧各 2m'); }
        if (!ok) notes.push({ name: '防火吊顶宽度', v: '两侧各 2m', unit: '', src: '没放结构图或没读到屋面檩条，和檩条同方向的防火墙应该做到 2m 外第一根檩条，可能偏小' }); }
      for (const q of G1.filter(q => !par(q))) for (const [a0, b0] of q.S) { const D = spanY ? LY : LX, ext = (D - (spanY ? axH : axW)) / 2; let a = a0 / 1000, b = b0 / 1000; if (a < .5) a = -ext; if (b > D - 2 * ext - .5) b = D - ext; for (const s of strips) { if (a > s.lo && a < s.hi) a = s.hi; if (b > s.lo && b < s.hi) b = s.lo; }
        row('fireCeil', `沿${(q.hz ? yl : xl)[(q.hz ? G.ay : G.ax).reduce((m, v, i, A) => Math.abs(v - (q.hz ? G.A[1] : G.A[0]) - q.pos) < Math.abs(A[m] - (q.hz ? G.A[1] : G.A[0]) - q.pos) ? i : m, 0)]}轴防火墙，两侧各 2m，再加两边上翻各 ${up}m`, +(b - a).toFixed(3), 4 + 2 * up, 1, '详图两侧各 2m；和另一条吊顶相交处不重复算'); }
      cross.ceil = G1.filter(q => !par(q)).map(q => ({ ax: (q.hz ? yl : xl)[(q.hz ? G.ay : G.ax).findIndex(v => near(v - (q.hz ? G.A[1] : G.A[0]), ax(q), 1))], from: Math.min(...q.S.map(s => s[0])), to: Math.max(...q.S.map(s => s[1])) })); notes.push({ name: '防火吊顶两边上翻', v: up, unit: 'm', src: given('ceilUp') ? '手填' : '每边 0.5m，通用做法；图上标了高度就改成图上的' }); mat.fireCeil = '详图：防火墙与屋面交接处的防火吊顶'; } }
  // 缺参数的分项不出数，不拿别的图的数顶替
  const NEED = { brick: ['砖墙高度', 'outer wool inner tCorner'], eave: ['檐口标高', 'pipe outer wool inner back fire ladder pEnd tCorner'], slope: ['屋面坡度', 'gutter pipe sump ridgeCap outer wool inner back band fire ladder pCap pBase pEnd tTop gTrim startPlate tCorner'], ground: ['室外地坪标高', 'pipe bigCanPipe ladder'], outMod: ['外板板宽', 'outer'], inMod: ['内板板宽', 'inner'] }, lack = {};
  for (const [t, keys] of [['采光板尺寸和块数', 'skylight skyTrim'], ['排烟天窗尺寸和个数', 'smoke'], ['屋面雨水管根数', 'pipe sump'], ['卸货雨棚雨水管根数', 'bigCanPipe bigCanSump'], ['防火隔墙起算高度', 'fire']]) if (missing.includes(t)) for (const key of keys.split(' ')) (lack[key] ||= []).push(t);
  for (const k in NEED) if (P[k] == null) for (const key of NEED[k][1].split(' ')) (lack[key] ||= []).push(NEED[k][0]);
  if (missing.includes('卸货雨棚檐口标高')) lack.bigCanPipe = [...(lack.bigCanPipe || []), '卸货雨棚檐口标高'];
  for (let i = rows.length - 1; i >= 0; i--) if (lack[rows[i].key]) rows.splice(i, 1);
  for (let i = conf.length - 1; i >= 0; i--) if (/NaN|Infinity|null/.test(Object.values(conf[i]).join())) conf.splice(i, 1);
  // ---- 建筑图和结构图核对 ----
  const A = { xl, yl, ax: G.ax, ay: G.ay, purlin: given('purlin') ? +opt.purlin : null, eave: P.eave, ...cross, ...deckN }, struct = ST0.length ? crossStruct(A, ST0) : { rows: [], same: false, none: true };
  // ---- 包钢梁的防火板：详图画了才有这一项，勾选才计入 ----
  const options = []; if (cross.wrap && cross.ceil.length) {
    const more = F.phr.map(t => t.s.replace(/\s+/g, '').match(/梁高h\+(\d+)/)).find(Boolean), add = more ? +more[1] / 1000 : null, on = !!opt.beamWrap, R = [], bad = [];
    if (add == null) bad.push('详图没写梁高加多少'); if (struct.none) bad.push('结构图（要用梁高）'); else if (!struct.wraps?.length) bad.push('防火墙旁边的屋面梁（结构图上没找到）');
    if (!bad.length) for (const w of struct.wraps) { if (!w.seg?.length) { bad.push(`${w.ax}轴 ${w.nm} 的梁高（结构图上没读出来）`); continue; } for (const s of w.seg) R.push([`沿${w.ax}轴防火墙，${w.nm}，${s.s}`, s.L, +(s.h + add).toFixed(4), 1, `结构图刚架立面分段和梁高（变高的取平均）；详图包到梁高+${add * 1000}mm`]); }
    const v = R.reduce((t, r) => t + r[1] * r[2], 0); if (bad.length) lack.beamWrap = bad; else if (on) for (const r of R) row('beamWrap', ...r);
    options.push({ key: 'beamWrap', name: '包钢梁的防火板', unit: '㎡', on, v: bad.length ? null : v, rows: bad.length ? [] : R, bad, why: '图上画了包钢梁，包不包请按项目勾选。只算梁侧面那块板，梁底已经在防火吊顶的宽度里。横穿防火墙的梁，详图没画怎么包，没算' });
    remark.beamWrap = bad.length ? '' : on ? '已勾选，计入' : `没勾选，不计入。图上量 ${v.toFixed(2)}㎡`; mat.beamWrap = '详图：包覆钢梁的防火吊顶'; }
  // ---- 规则要求、网站还不会自动算的：图上写到就列出来，不能不声不响漏掉 ----
  const skipped = [], roofT = roofV ? PH.filter(t => inB(reg(roofV), t.x, t.y)).map(t => t.s) : [], planT = [g, roofV, ...upper].filter(Boolean).flatMap(v => PH.filter(t => inB(reg(v), t.x, t.y)).map(t => t.s)), hitS = (A, re) => A.find(s => s.length < 80 && re.test(s)), wo = rows.filter(q => q.key === 'roofWool').reduce((t, q) => t + q.v, 0).toFixed(2);
  for (const [nm, A, re, why] of [['柔性屋面', [...roofT, ...txt.filter(s => /屋面/.test(s) && !/\d\s*[、)）].*规范/.test(s))], /B-?DECK|(?:TPO|PVC|SBS|EPDM).{0,6}卷材屋面|柔性屋面/i, 'B-DECK 板、PE 膜、岩棉、卷材和它们的收边都没算'], ['虹吸排水', roofT, /虹吸/, '没统计每条天沟的汇水面积'], ['内天沟', roofT, /内天沟/, '天沟和落水管按外天沟算的，请核对'], ['变形缝', planT, /变形缝|伸缩缝|沉降缝|抗震缝/, '屋面、外墙板、内板在变形缝处各加一条收边，楼承板加两条边模，都没算'], ['屋面风机', roofT, /风机/, '洞口不扣屋面板；风机洞口收边没算'], ['防水透气膜', txt.filter(s => /屋面/.test(s)), /透气膜/, `面积等于屋面保温棉，${wo}㎡，没计入`], ['屋面钢丝网', txt.filter(s => /屋面|采光板/.test(s)), /钢丝网/, `在保温棉下面的等于棉面积 ${wo}㎡，在采光板下面的等于采光板面积，没计入`], ['挡檐板', txt, /挡檐板/, '高度按雨篷梁高加檩条高，没计入']]) { const h = hitS(A, re); if (h) skipped.push([nm, `图上写着“${h.slice(0, 40)}”`, why]); }
  if (skipped.some(q => q[0] === '柔性屋面')) for (let i = rows.length - 1; i >= 0; i--) if (rows[i].key === 'startPlate') rows.splice(i, 1); // 起始板、结束板只有彩钢板屋面才有
  skipped.push(['混凝土柱两侧的内板收边', '没有自动认混凝土柱', '外墙内板碰到混凝土柱时，每根柱加两条收边，长度是柱子处内板的高度']);
  const loss = {}, sum = {}; for (const [k, , , , l] of ITEMS) { loss[k] = opt.loss?.[k] ?? l; sum[k] = 0; } for (const r of rows) sum[r.key] += r.v;
  const byLoss = new Map(); for (const [k, , name] of ITEMS) if (loss[k] !== 1) byLoss.set(loss[k], [...(byLoss.get(loss[k]) || []), name]);
  rules.push(`含损耗量 = 净量 × 损耗系数：${[...byLoss].map(([k, a]) => `${a.join('、')} ${k}`).join('；')}；其他分项不加损耗。系数是默认值，不是图上写的。`);
  const infer = [...extra];
  if (struct.none) { infer.unshift({ what: '没放结构图', v: '只按建筑图算', why: '轴网、墙檩高度、檐口标高、楼板边线、屋面檩条和梁都没有核对，数量可能有偏差' }); for (const k of ['deck', 'deckEdge', 'fireCeil']) if (rows.some(r => r.key === k && r.n)) remark[k] = ['没有结构图，可能偏小', remark[k]].filter(Boolean).join('；'); }
  else for (const r of struct.rows) if (r.res === '不一致' && r.what !== '楼承板') conflict(`建筑图和结构图：${r.what}`, r.a, r.b, '建筑图', r.why);
  if (struct.wall?.length && !given('purlin')) ask('purlin', '墙檩高度 m（不填按图上外墙线）', struct.wall[0], '结构图构件表里墙面檩条的高度；填了，墙长和屋面按“轴线长 + 两边墙檩高度”算');
  return { struct, options, name: set.name, rows, sum, loss, conf, notes, check, missing: [...new Set(missing)], lack, asks, remark, skipped, rules, mat, P, infer, items: ITEMS.filter(i => !i[5] || rows.some(r => r.key === i[0]) || options.some(o => o.key === i[0])) };
}
