// 材质：每一行构件是 Q235 还是 Q355，只认图上写了的，并记下是在哪里写的；图上没写的标“材质未注明”，不猜。
//   先看构件自己（构件表同一行、截面文字后面的括号），再看它所在那张图的说明，最后看总说明里按构件类型写的材质。
export const NOMAT = '材质未注明';
const GR = /(Q)\s?(\d{3})\s?([A-E])?(?![0-9])/ig;
const norm = (q, n, l) => 'Q' + n + (l || '').toUpperCase();
export const gradesIn = s => [...String(s || '').matchAll(GR)].filter(m => +m[2] >= 195 && +m[2] <= 690).map(m => norm(m[1], m[2], m[3]));
// 说明里的叫法 → 管哪几类（顺序有讲究：先认长的、具体的，认过的字去掉再认短的）
const SUBJ = [
  [/吊车梁/g, ['吊车梁']], [/楼梯平台[梁柱](?:[、和及]?平台[梁柱])*|梯段|踏步|楼梯(?!间)|钢梯|梯梁|梯柱/g, ['钢梯及踏板']], [/锚栓|地脚螺栓|柱脚螺栓|预埋螺栓/g, ['地脚锚栓']], [/预埋件|埋件|预埋板/g, ['预埋件']], [/栓钉/g, ['栓钉']],
  [/(?:屋面)?(?:水平)?支撑梁/g, ['钢梁']], [/柱间支撑|水平支撑|屋面支撑|支撑/g, ['支撑']], [/隅撑/g, ['隅撑']], [/系杆/g, ['系杆']], [/斜拉条|直拉条|拉条|撑杆|套管/g, ['拉条及折件']],
  [/屋面檩条|屋檩/g, ['屋面檩条']], [/墙面檩条|墙檩|墙梁|门[窗洞]?柱|窗柱|门窗[梁柱]/g, ['墙面檩条']], [/檩条|檩/g, ['屋面檩条', '墙面檩条', '雨棚檩条']], [/雨[棚篷蓬]/g, ['雨棚梁', '雨棚柱', '雨棚杆件']],
  [/次(?:要)?(?:构件|结构)|次钢构/g, ['支撑', '系杆', '隅撑', '拉条及折件']], [/(?:主)?(?:门式)?刚架|主(?:要)?(?:构件|结构|钢构)|钢?框架|承重(?:构件|结构)|梁柱|梁、柱|柱、梁/g, ['钢柱', '钢梁']], [/抗风柱|钢?柱(?!脚|顶|底|间|距|网)/g, ['钢柱']], [/钢?梁(?!顶|底|柱|端|面)/g, ['钢梁']]];
const PLATE = /节点板|连接板|端板|加劲[肋板]|底板|垫板|焊条|焊丝|螺母|高强|级|螺栓(?!.*锚)|钢筋|HRB|HPB|压型|楼承板|彩钢|花纹|格栅|铸钢/;
// 一句说明管哪几类、写了什么材质；“未注明……均为 Q355B”管所有没另写的
export function parseMaterialNote(text) {
  const out = []; const s0 = String(text || '').replace(/\s+/g, ' ');
  for (const part of s0.split(/[；;。\n]|(?:^|\s)\d{1,2}\s*[.、．)）]\s*(?!\d)/)) { let carry = [];
    for (const cl of part.split(/[，,]/)) { const gs = [...new Set(gradesIn(cl))]; let rest = cl; const cats = new Set(); for (const [re, cs] of SUBJ) { re.lastIndex = 0; if (re.test(rest)) { cs.forEach(c => cats.add(c)); re.lastIndex = 0; rest = rest.replace(re, ' '); } }
      if (!gs.length) { carry = [...cats]; continue; } if (gs.length > 1) { carry = []; continue; }
      const all = /未(?:特别|另行|单独)?(?:注明|标注|说明|标明)/.test(cl) && !/梁顶|定位|焊缝|标高/.test(cl); let cs = [...cats];
      if (!cs.length && PLATE.test(rest)) { carry = []; continue; } if (!cs.length) cs = carry; carry = [];
      if (all && !cs.length) out.push({ all: true, g: gs[0], text: cl.trim() }); else if (cs.length) out.push({ cats: cs, g: gs[0], all: false, text: cl.trim(), un: all });
      else if (/(?:钢材|材质|钢号|牌号|钢板)/.test(cl) && cl.length < 40) out.push({ all: true, g: gs[0], text: cl.trim() }); } }
  return out;
}
export function buildMaterials({ R }) {
  const T = R.matTexts || [], per = new Map(), global = [], suffix = {};
  for (const t of T) for (const g of gradesIn(t.s)) if (g.length > 4) { const k = g.slice(0, 4); (suffix[k] ??= {})[g] = (suffix[k][g] || 0) + 1; }
  // “Q355”没写质量等级、而整套图写了等级的都是同一种（都写 Q355B）：按那一种
  const full = g => { if (g.length > 4) return g; const o = Object.keys(suffix[g] || {}); return o.length === 1 ? o[0] : g; };
  for (const t of T) { if (/^\s*Q\d{3}[A-E]?\s*$/i.test(t.s)) continue; for (const n of parseMaterialNote(t.s)) { const e = { ...n, g: full(n.g), view: t.view || '', gen: !t.view || /说明|总则|目录/.test(t.view), n: 1 }; if (!e.gen) (per.get(t.view) || per.set(t.view, []).get(t.view)).push(e); global.push(e); } }
  const vote = es => { const c = new Map(); for (const e of es) c.set(e.g, (c.get(e.g) || 0) + 1); const s = [...c].sort((a, b) => b[1] - a[1]); return s.length && (s.length === 1 || s[0][1] >= 2 * s[1][1]) ? { g: s[0][0], text: es.find(e => e.g === s[0][0]).text } : null; };
  const memo = new Map();
  const byNote = (std, view) => { const k = std + '|' + view; if (memo.has(k)) return memo.get(k); const V = per.get(view) || [], G = global.filter(e => e.gen); let r = null;
    const hit = (es, w) => { const v = vote(es); return v && { g: v.g, src: `${w}“${v.text.slice(0, 40)}”` }; };
    r = hit(V.filter(e => e.cats?.includes(std)), '本图说明') || hit(V.filter(e => e.all), '本图说明') || hit(G.filter(e => e.cats?.includes(std)), '总说明') || hit(G.filter(e => e.all), '总说明') ||
      hit(global.filter(e => e.cats?.includes(std) && !e.un), '别的图上说明'); memo.set(k, r); return r; };
  return { full, byNote, notes: global };
}
// 手算稿惯例（22 份写了材质的手算稿一致）：只放在“材质来源”里供参考，不当作图上写的
export const usualGrade = std => /^(钢柱|钢梁|吊车梁|屋面檩条|墙面檩条|地脚锚栓|雨棚梁|雨棚柱)$/.test(std) ? 'Q355B' : /^(隅撑|支撑|系杆|拉条及折件|钢梯及踏板|走道边梁及收边)$/.test(std) ? 'Q235B' : '';
