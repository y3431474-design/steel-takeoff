// ---------- 图纸全覆盖核对 ----------
// 目的：DWG 里每一张图（布局、图框、图框里的每个小图名）都要过一遍，说清楚：
//   ① 这张图归成哪一类（按图名关键词 + 图面内容一起判断，不能只看图名）；
//   ② 被哪个算量模块用了、算进多少吨；
//   ③ 没被任何模块用的图，如果图面上有构件截面文字、构件编号、刚架编号，就是“可能漏读”，在网页和 Excel“提醒”页最前面红框列出；
//   ④ 图上出现了、但清单里一根都没有的构件编号（含刚架编号 GJ-xx），也红框列出。
// 只做核对、不改算量结果（漏读的图要靠修规则补上；这里的作用是“漏了一定会被看见”）。

// 截面文字：H/HN/HW/B/□/C/Z/L/[/Φ/PL/-/十 开头、能算出单重的
const SEC_HEAD = /^\s*(?:[2-4]\s*)?(?:WH|BH|HN|HW|HM|H|B|□|C|Z|L|∠|\[|Φ|φ|Ø|PL|P|-|十|T|D|[（(]|矩形管|方管|钢管|圆管|圆钢|角钢|槽钢|十字柱|箱[型形])/;
const FRAME_ID = /^(?:GJ|GJL|GKJ|RF|KJ|GKZ?J)-?\d{1,3}[a-zA-Z]?$/;
const FRAME_IN_TITLE = /(?:^|[^A-Z])(GJ|GJL|GKJ|RF|KJ)-?\d{1,3}[a-zA-Z]?(?![0-9])/;
// 一般不含要算重量的构件的图：说明、目录、图例、荷载、柱网、基础/混凝土、节点（节点板按比例估，不按图量）
const NON_MEMBER = /说明|目录|图例|荷载|柱网|定位|基础|承台|地梁|桩|配筋|混凝土|墙身|建筑|门窗|总图|总平面|做法|索引/;
const NODE = /节点|大样|柱脚(?!.*(平面|布置))|示意|连接|构造|搭接|加劲|铰接|刚接|拼接/;

// 图名分类：先看关键词，再看图面内容；内容和关键词不一致时以内容为准并写明依据
function classify(t, c) {
  const x = (t.text || '').replace(/\s+/g, '');
  let kind, by = '图名';
  if (/目录/.test(x)) kind = '目录';
  else if (/说明/.test(x)) kind = '说明';
  else if (/图例/.test(x)) kind = '图例';
  else if (/荷载/.test(x)) kind = '荷载图';
  else if (/柱网|定位/.test(x)) kind = '柱网/定位';
  else if (/柱脚|锚栓|地脚螺栓|预埋螺栓/.test(x) && /平面|布置/.test(x)) kind = '柱脚/锚栓平面';
  else if (/基础|承台|桩/.test(x)) kind = '基础';
  else if (/节点|大样|示意|轴测|构造/.test(x)) kind = '节点/详图';
  else if (/楼?梯/.test(x) && !/梯形/.test(x)) kind = '楼梯';
  else if (/平台/.test(x)) kind = '平台';
  else if (/雨[篷蓬棚]/.test(x)) kind = '雨篷';
  else if (/吊车|行车|牛腿/.test(x)) kind = '吊车/牛腿';
  else if (/(刚架|钢架|框架)(详图|立面|构件)|^(GJ|GJL|GKJ|RF|KJ)-?\d/i.test(x) || FRAME_IN_TITLE.test(x) && /详图|立面|布置|构件/.test(x)) kind = '刚架立面';
  else if (/柱间支撑/.test(x)) kind = '柱间支撑立面';
  else if (/墙(面|梁)|墙檩|山墙|檐墙/.test(x)) kind = '墙面檩条';
  else if (/屋面.*(檩条|檩)/.test(x)) kind = '屋面檩条';
  else if (/屋面|屋顶/.test(x)) kind = '屋面布置';
  else if (t.detail || NODE.test(x)) kind = '节点/详图';
  else if (/剖面/.test(x)) kind = '剖面';
  else if (/立面/.test(x)) kind = '立面';
  else if (/平面|布置|结构(施工)?图/.test(x)) kind = '平面布置';
  else kind = '其他';
  // 图面内容：有刚架编号 + 好几处 H 型柱梁截面，又不是平面（平面上刚架只写编号、不写截面）→ 刚架立面
  const looksFrame = c.frameIds.size >= 1 && c.hSec >= 3 && !/平面/.test(x);
  if (looksFrame && kind !== '刚架立面' && !/楼?梯|平台|雨[篷蓬棚]/.test(x)) { kind = '刚架立面'; by = '图面内容（有刚架编号 ' + [...c.frameIds].slice(0, 3).join('、') + ' 和 ' + c.hSec + ' 处H型截面）'; }
  return { kind, by };
}

/**
 * @param R   analyze() 的结果（要有 _titles/_sheets/_viewAt/_texts）
 * @param rows S.rows
 * @param wOf  行 → 重量(kg，含节点件)
 * @param H    { parseSpec, isIdText, gname, layouts }
 */
export function drawingCoverage(R, rows, wOf, H) {
  const sheets = R._sheets || [], texts = R._texts || [];
  // 图名：识别出的图名 + 算量模块自己认的图名（刚架立面只在下面写“GJ-01 1:100”的编号式图名等）
  const titles = [...(R._titles || [])]; { const seen = new Set(titles);
    for (const o of [...(R.frameParts || []), ...(R.secParts || []), ...rows.flatMap(r => r.pieces || [])]) { const t = o && o.title; if (t && typeof t === 'object' && t.p && !seen.has(t)) { seen.add(t); titles.push(t); } } }
  const viewAt = R._viewAt || (() => undefined);
  const inSheet = p => sheets.findIndex(s => p[0] >= s.x0 && p[0] <= s.x1 && p[1] >= s.y0 && p[1] <= s.y1);
  const gname = H.gname;
  const tSheet = texts.map(t => inSheet(t.p));
  // ---- 1) 每个视图的图面内容 ----
  const C = new Map(); const blank = () => ({ sec: 0, hSec: 0, ids: new Map(), frameIds: new Set(), secSample: [], specs: new Map(), nTxt: 0 });
  const bucket = new Map(); // 没归到任何小图的：按图框（-1 = 图框外）
  // 先按行分组加速“构件表行”判断
  const rowsY = new Map(); for (const u of texts) { if (!H.isIdText((u.text || '').trim())) continue; const k = Math.round(u.p[1] / 200); (rowsY.get(k) || rowsY.set(k, []).get(k)).push(u); }
  const tableCell = t => { const h = t.h || 300, k = Math.round(t.p[1] / 200);
    for (let d = -3; d <= 3; d++) for (const u of rowsY.get(k + d) || []) if (Math.abs(u.p[1] - t.p[1]) < 0.75 * Math.max(h, u.h || h) && t.p[0] - u.p[0] > 0 && t.p[0] - u.p[0] < 25 * h) return true; return false; };
  for (const t of texts) {
    const s = (t.text || '').trim(); if (!s || s.length > 40) continue;
    const isId = H.isIdText(s), isF = FRAME_ID.test(s);
    let sp = null; if (!isId && SEC_HEAD.test(s) && /\d/.test(s)) { try { sp = H.parseSpec(s); } catch (e) { sp = null; } if (sp && !(sp.wPerM > 0)) sp = null; }
    if (!isId && !isF && !sp) continue;
    if (sp && tableCell(t)) continue; // 构件表里的规格，不算图面截面
    const v = viewAt(t.p);
    const c = v ? (C.get(v) || C.set(v, blank()).get(v)) : (() => { const si = inSheet(t.p); return bucket.get(si) || bucket.set(si, blank()).get(si); })();
    if (sp) { c.sec++; c.specs.set(sp.text || s, sp); if (/^(H|H2|BU)$/.test(sp.kind) || /^\s*(WH|BH|HN|HW|HM|H)/.test(s)) c.hSec++; if (c.secSample.length < 4 && !c.secSample.includes(s)) c.secSample.push(s); }
    if (isF) c.frameIds.add(s.replace(/-/, '-'));
    else if (isId) c.ids.set(s, (c.ids.get(s) || 0) + 1);
  }
  for (const t of titles) { const m = FRAME_IN_TITLE.exec(t.text || ''); if (m) { const c = C.get(t) || C.set(t, blank()).get(t); c.frameIds.add(m[0].replace(/^[^A-Z]/, '')); } }
  function norm(s) { return String(s || '').toUpperCase().replace(/[-\s]/g, '').replace(/^([A-Z]+)0+(?=\d)/, '$1'); }
  const frameDone = new Set((R.frameParts || []).flatMap(f => [f.frame, ...String(f.alias || '').split('、')].filter(Boolean).map(norm)));
  // ---- 2) 每个视图被哪些行用了 ----
  const byTitle = new Map(); // title 对象 → {inc, dup, need, cats}
  const use = t => byTitle.get(t) || byTitle.set(t, { incW: 0, n: 0, dup: 0, need: 0, cats: new Map(), direct: false }).get(t);
  const nameToTitles = new Map(); for (const t of titles) { const g = gname(t); (nameToTitles.get(g) || nameToTitles.set(g, []).get(g)).push(t); }
  const catOf = r => r.sumFix || r.catFix || r.cat || '';
  const credit = (t, r, w, direct) => { const u = use(t); if (direct) u.direct = true;
    if (r.st === 'dup') u.dup += r.n || 0; else if (r.st === 'x') u.need += r.n || 0; else if (r.inc) { u.incW += w; u.n += r.n || 0; const k = catOf(r) || '构件'; u.cats.set(k, (u.cats.get(k) || 0) + w); } };
  for (const r of rows) {
    const w = (r.inc && r.st !== 'dup' && r.st !== 'x') ? wOf(r) : 0;
    const direct = new Set((r.pieces || []).map(p => p.title).filter(t => t && typeof t === 'object'));
    if (direct.size) { const k = direct.size; for (const t of direct) credit(t, r, w / k, true); continue; }
    let ts = nameToTitles.get(r.grp);
    if (!ts) { const g = r.grp || ''; const cand = [...nameToTitles.keys()].filter(n => n && g.startsWith(n)).sort((a, b) => b.length - a.length)[0]; ts = cand ? nameToTitles.get(cand) : null; }
    if (!ts) continue;
    // 同名的几张图：重量平分（只用于显示“有没有被用到”，总重不受影响）
    for (const t of ts) credit(t, r, w / ts.length, false);
  }
  // 清单里已有的截面（按单重认，差 1.5% 以内算同一种）：图面截面都在清单里出现过的视图，多半是参照/重复画法（剖面、详图）
  const wIn = []; for (const r of rows) { if (!r.inc || r.st === 'x' || !r.spec?.wPerM) continue; wIn.push(r.spec.wPerM / (r.spec.mult || 1), r.spec.wPerM); }
  for (const f of R.frameParts || []) if (f.spec?.wPerM) wIn.push(f.spec.wPerM);
  wIn.sort((a, b) => a - b);
  const known = w => { let lo = 0, hi = wIn.length; while (lo < hi) { const m = (lo + hi) >> 1; if (wIn[m] < w * 0.985) lo = m + 1; else hi = m; } return lo < wIn.length && wIn[lo] <= w * 1.015; };
  const newSpecs = c => [...c.specs].filter(([, sp]) => sp.kind !== 'PL' && !known(sp.wPerM / (sp.mult || 1)) && !known(sp.wPerM)).map(([k]) => k);
  // ---- 3) 逐张图出结论 ----
  const incIds = new Set(rows.filter(r => r.inc && r.st !== 'x' && r.st !== 'dup').map(r => String(r.id || '')));
  const needIds = t => [...new Set(rows.filter(r => r.st === 'x' && (r.grp === gname(t) || (r.pieces || []).some(p => p.title === t))).map(r => String(r.id || '')).filter(id => !/^Q\d{3}/.test(id)))];
  function frameKnown(f) { const k = norm(f); return frameDone.has(k) || rows.some(r => r.inc && norm(r.id) === k); }
  const T = titles.map((t, i) => { const c = C.get(t) || blank(), u = byTitle.get(t) || { incW: 0, n: 0, dup: 0, need: 0, cats: new Map() };
    const cl = classify(t, c), si = inSheet(t.p);
    const idsSpec = [...c.ids].filter(([id]) => R.specMap?.has(id)), nIds = idsSpec.reduce((a, [, n]) => a + n, 0);
    const memberish = c.sec >= 2 || nIds >= 3 || (c.frameIds.size && c.hSec >= 1);
    const content = [c.sec ? `截面文字 ${c.sec} 处（如 ${c.secSample.slice(0, 2).join('、')}）` : '', nIds ? `构件表里有的编号 ${nIds} 处（${idsSpec.slice(0, 4).map(([k]) => k).join('、')}${idsSpec.length > 4 ? '…' : ''}）` : '', c.frameIds.size ? `刚架编号 ${[...c.frameIds].slice(0, 4).join('、')}` : ''].filter(Boolean).join('；');
    const skipKind = /目录|说明|图例|荷载图|柱网|基础/.test(cl.kind) || (cl.kind === '节点/详图' && !c.frameIds.size);
    const nw = newSpecs(c), fNew = [...c.frameIds].filter(f => !frameKnown(f));
    let lv, st;
    if (u.incW > 0.5) { lv = 'ok'; st = '已计入';
      if (nw.length >= 2 && !skipKind) { lv = 'mid'; st = `已计入，但图上还有 ${nw.length} 种截面清单里一根都没有（${nw.slice(0, 4).join('、')}${nw.length > 4 ? '…' : ''}），请看是不是有构件没量到`; } }
    else if (u.dup) { const big = /平面布置|屋面布置/.test(cl.kind) && nIds >= 10;
      lv = nw.length || big ? 'mid' : 'info'; st = '整张判为重复（构件在别的图已算）' + (nw.length ? `，但图上有 ${nw.length} 种截面清单里没有（${nw.slice(0, 3).join('、')}）` : big ? `；这张平面上有 ${nIds} 处构件编号，请确认它们确实在别的图算过` : ''); }
    else if (u.need && !skipKind && needIds(t).length && needIds(t).some(id => !incIds.has(id))) { lv = 'bad'; st = `找到编号但一根都没量到长度（${needIds(t).filter(id => !incIds.has(id)).slice(0, 4).join('、')}），别的图里也没有算到`; }
    else if (u.need && !skipKind) { lv = 'info'; st = `编号（${needIds(t).slice(0, 4).join('、')}）在这张图没量长度，别的图已计入`; }
    else if (memberish && !skipKind && (nw.length >= 1 || fNew.length)) { lv = (nw.length >= 2 || fNew.length || (c.sec >= 6 && nw.some(k => /^\s*(WH|BH|H|B|□)/i.test(k)))) ? 'bad' : 'mid'; st = `有构件内容，但没有任何算量模块用到这张图${lv === 'bad' ? '（可能漏读）' : '（截面多数清单里已有，请核对）'}${nw.length ? `；其中 ${nw.length} 种截面清单里一根都没有（${nw.slice(0, 4).join('、')}${nw.length > 4 ? '…' : ''}）` : ''}`; }
    else if (memberish && !skipKind) { lv = 'info'; st = '没有单独计入；图上的截面清单里都已经有了（多半是剖面/详图里重复画的同一批构件）'; }
    else if (memberish) { lv = 'info'; st = `没单独计（${cl.kind}：节点板/说明类，按规则不按图量）`; }
    else { lv = 'info'; st = '图上没有构件截面或编号，不需要算'; }
    return { i, title: t, text: t.text, bldg: t.bldg || '', grp: gname(t), sheet: si, kind: cl.kind, by: cl.by, detail: !!t.detail, incW: u.incW, n: u.n, dup: u.dup, need: u.need, cats: [...u.cats].sort((a, b) => b[1] - a[1]).map(([k, w]) => `${k} ${(w / 1000).toFixed(w >= 10000 ? 1 : 2)} t`), content, lv, st, c, newSpecs: nw };
  });
  // 同名图：有一张算进去了、另一张图面有构件却没有直接用到 → 中等提醒（可能是同一批构件画了两遍，也可能漏了一张）
  for (const e of T) { if (e.lv !== 'ok') continue; const u = byTitle.get(e.title); if (!u || u.direct) continue;
    const sib = T.filter(x => x !== e && x.grp === e.grp); if (sib.some(x => (byTitle.get(x.title) || {}).direct)) { e.lv = /\S/.test(e.content) && (e.c.sec >= 2) ? 'mid' : 'info'; e.st = '同名图另一张已计入；这张没有直接量到构件，请确认是不是同一批'; } }
  // ---- 4) 图框：没有任何图名、或有构件内容没归到任何小图 ----
  const S = sheets.map((s, si) => { const ts = T.filter(e => e.sheet === si), b = bucket.get(si) || blank();
    const inS = texts.filter((t, i) => tSheet[i] === si);
    const no = ((inS.find(t => (t.text || '').length <= 12 && /(结施|钢施|建施|JS|GS|S)\s*[-－—]\s*\d{1,3}/.test(t.text || '')) || {}).text || '').trim();
    // 图签里的图纸名称（没认出小图名的图框用它归类）：图框右边或下边 15% 的条带里、像图名的最大字
    const w = s.x1 - s.x0, h = s.y1 - s.y0, inTB = p => p[0] > s.x1 - 0.15 * w || p[1] < s.y0 + 0.15 * h;
    const nm = inS.filter(t => inTB(t.p) && /图|节点|大样|详图|说明|目录|做法/.test(t.text || '') && (t.text || '').trim().length >= 3 && (t.text || '').trim().length <= 20 && !/图\s*[名号幅]|图纸|出图|审图|制图|会签|版本|日期|比例|设计|校对|审核|专业/.test(t.text)).sort((a, b) => b.h - a.h)[0];
    const name = nm ? nm.text.trim() : '';
    const loose = b.sec + [...b.ids].filter(([id]) => R.specMap?.has(id)).reduce((a, [, n]) => a + n, 0) + b.frameIds.size;
    const incW = ts.reduce((a, e) => a + e.incW, 0);
    const bn = newSpecs(b), bf = [...b.frameIds].filter(f => !frameKnown(f));
    let lv = 'ok', st = ts.length ? `${ts.length} 个图名` : '没有认出图名';
    const nodeSheet = name && classify({ text: name }, blank()).kind.match(/节点|说明|目录|图例|基础|荷载/);
    if (!ts.length && loose >= 3 && nodeSheet && !bf.length) { lv = bn.length ? 'mid' : 'info'; st = `没有认出小图名，图签图名“${name}”是${nodeSheet[0]}类图${bn.length ? `；图上有 ${bn.length} 种截面清单里没有（${bn.slice(0, 4).join('、')}），多半是节点里的连接件/短构件，请确认` : '，截面清单里都已有'}`; }
    else if (!ts.length && loose >= 3 && (bn.length >= 2 || bf.length)) { lv = 'bad'; st = `没有认出图名，图面上有截面文字 ${b.sec} 处、构件编号/刚架编号 ${loose - b.sec} 处，其中 ${bn.length} 种截面清单里一根都没有（${bn.slice(0, 4).join('、')}${bn.length > 4 ? '…' : ''}）${bf.length ? '、刚架编号 ' + bf.slice(0, 3).join('、') + ' 没算' : ''}，整张没读（可能漏读）`; }
    else if (!ts.length && loose >= 3) { lv = 'mid'; st = `没有认出图名，图面上有截面文字 ${b.sec} 处${bn.length ? `（${bn.join('、')} 清单里没有）` : '，截面清单里都已有'}，多半是别的图里已算构件的详图/重复画法，请确认`; }
    else if (!ts.length) { lv = 'info'; st = '没有认出图名，也没有构件内容（封面/目录/说明类）'; }
    else if (b.sec >= 5 && (bn.length >= 2 || bf.length) && ts.some(e => !/节点|说明|目录|图例/.test(e.kind))) { lv = 'mid'; st += `；另有 ${b.sec} 处截面文字没归到任何小图，其中 ${bn.length} 种清单里没有（${bn.slice(0, 4).join('、')}），请看是不是有小图的图名没认出来`; }
    if (ts.some(e => e.lv === 'bad')) lv = 'bad';
    return { si, no, name, x0: s.x0, y0: s.y0, titles: ts, incW, lv, st, loose };
  });
  // 图框外：模型空间里没套图框的图
  const out = bucket.get(-1) || blank(), outN = out.sec + [...out.ids].filter(([id]) => R.specMap?.has(id)).reduce((a, [, n]) => a + n, 0);
  const outNew = newSpecs(out);
  const outside = { sec: out.sec, n: outN, sample: out.secSample, newSpecs: outNew, lv: sheets.length && outNew.length >= 2 ? 'mid' : 'info' };
  // ---- 4b) 像图名、网站却没当图名的字：字高和图名一样大、以“…图/图一/图二”结尾，或同一行右边写了比例“1:100” ----
  const SCALE = /^\s*1\s*[:：]\s*\d{1,4}\s*$/, sq = x => (x || '').replace(/\s+/g, '');
  const tKey = new Set(titles.map(t => sq(t.text)));
  const missTitles = [];
  { const scales = texts.filter(t => SCALE.test(t.text || ''));
    const byY = new Map(); for (const t of scales) { const k = Math.round(t.p[1] / 500); (byY.get(k) || byY.set(k, []).get(k)).push(t); }
    const hasScale = t => { const k = Math.round(t.p[1] / 500); for (let d = -2; d <= 2; d++) for (const sc of byY.get(k + d) || []) if (Math.abs(t.p[1] - sc.p[1]) < 0.8 * Math.max(t.h, sc.h) && sc.p[0] > t.p[0] && sc.p[0] - t.p[0] < (sq(t.text).length + 6) * t.h && t.h >= 0.8 * sc.h) return true; return false; };
    const tbStrip = (p, si) => { const s0 = sheets[si]; if (!s0) return false; const w = s0.x1 - s0.x0, h = s0.y1 - s0.y0; return p[0] > s0.x1 - 0.12 * w || p[1] < s0.y0 + 0.08 * h; };
    const nb = x => sq(x).replace(/[()（）]/g, '');
    const known = titles.map(t => nb(t.text)); const knownSet = new Set(known);
    // 有构件内容的字（截面、构件编号），用来判断候选图名附近是不是真有一张图
    const mem = []; for (const t of texts) { const x = (t.text || '').trim(); if (x.length > 40) continue; if (H.isIdText(x) || FRAME_ID.test(x)) { mem.push(t); continue; } if (SEC_HEAD.test(x) && /\d/.test(x)) { let sp = null; try { sp = H.parseSpec(x); } catch (e) { } if (sp && sp.wPerM > 0) mem.push(t); } }
    const memIdx = new Map(); for (const t of mem) { const k = Math.round(t.p[0] / 20000) + ',' + Math.round(t.p[1] / 20000); (memIdx.get(k) || memIdx.set(k, []).get(k)).push(t); }
    const memNear = (p, h) => { let n = 0; const kx = Math.round(p[0] / 20000), ky = Math.round(p[1] / 20000), r = Math.ceil(40 * h / 20000);
      for (let dx = -r; dx <= r; dx++) for (let dy = -1; dy <= r; dy++) for (const u of memIdx.get((kx + dx) + ',' + (ky + dy)) || []) if (Math.abs(u.p[0] - p[0]) < 30 * h && u.p[1] - p[1] > -2 * h && u.p[1] - p[1] < 40 * h) n++; return n; };
    const dirRow = t => texts.some(u => u !== t && Math.abs(u.p[1] - t.p[1]) < 0.8 * (t.h || 300) && Math.abs(u.p[0] - t.p[0]) < 40 * (t.h || 300) && /(结施|钢施|建施|GS|JS|S)\s*[-－—]\s*\d{1,3}/.test(u.text || ''));
    const seen = new Set();
    texts.forEach((t, i) => { const x = sq(t.text); if (x.length < 4 || x.length > 30 || !(t.h >= 300) || tKey.has(x)) return;
      if (!/[\u4e00-\u9fa5]/.test(x) || /[，,。；;：:]|说明|比例|图[名号幅]|^注|见|^详|范围|补强|做法|应|均|按|^(19|20)\d{6}/.test(x) || NON_MEMBER.test(x) || FRAME_ID.test(x)) return;
      if (!(/(布置|平面|立面|剖面|结构|详|大样|节点|平台|梯|雨[篷蓬棚]|檩|支撑|刚架|钢架|框架)[^，,]{0,6}图[一二三四五六七八九十\d]*$|平台图?[一二三四五六七八九十\d]+$/.test(x) || hasScale(t))) return;
      const kind = classify({ text: x }, blank()).kind; if (/节点|说明|目录|图例|荷载|柱网|基础|其他/.test(kind)) return;
      const n0 = nb(x).replace(/^[-~～、,，]+/, ''); if (knownSet.has(n0) || known.some(k => k.includes(n0))) return; // 被拆成两段的图名（“1”+“轴立面图”）、已认出的同名图
      const si = tSheet[i]; if (tbStrip(t.p, si) || dirRow(t)) return;
      const nm = memNear(t.p, t.h); if (nm < 3) return;
      const key = n0 + '|' + si; if (seen.has(key)) return; seen.add(key);
      const v = viewAt(t.p); missTitles.push({ text: x, sheet: si, into: v ? gname(v) : '', n: nm, p: t.p }); }); }
  // ---- 5) 图上出现、清单里一根都没有的编号 ----
  const rowIds = new Set(); for (const r of rows) { if (r.st === 'x') continue; rowIds.add(String(r.id || '').replace(/[（(].*$/, '').trim()); if (r.tbId) rowIds.add(r.tbId); }
  const frameSeen = new Map(); for (const [t, c] of C) for (const f of c.frameIds) { const k = norm(f); const e = frameSeen.get(k) || frameSeen.set(k, { id: f, views: new Set() }).get(k); e.views.add(t.text); }
  const missFrames = [...frameSeen.values()].filter(e => !frameDone.has(norm(e.id)) && !rowIds.has(e.id) && ![...rowIds].some(x => norm(x) === norm(e.id)));
  const missIds = []; for (const [id, n] of Object.entries(R.labelCount || {})) { if (rowIds.has(id) || n < 1) continue; if (FRAME_ID.test(id)) continue;
    const views = new Set(); for (const [t, c] of C) if (c.ids.has(id)) views.add(t.text);
    missIds.push({ id, n, spec: R.specMap?.get(id)?.[0]?.spec?.text || '', views: [...views] }); }
  // ---- 6) 布局（图纸空间） ----
  const layouts = (H.layouts || []).map(l => Object.assign({}, l, { lv: !l.model && l.n > 200 ? 'bad' : 'info', st: !l.model && l.n > 200 ? `布局里有 ${l.n} 个图元，网站只按模型空间的坐标读图，布局里画的图可能没读到` : (l.model ? '模型空间（网站读的就是这里）' : l.n ? `只有 ${l.n} 个图元（视口/图框），不是图纸内容` : '空布局') }));
  const bad = [];
  for (const l of layouts) if (l.lv === 'bad') bad.push(`布局「${l.name}」：${l.st}`);
  if (!rows.some(r => r.inc && r.st !== 'x')) bad.unshift('整个文件没有算出任何构件：如果这是钢结构施工图，说明整套图都没读到；如果是建筑/设备图，可以忽略');
  for (const s of S) if (!s.titles.length && s.lv === 'bad') bad.push(`第 ${s.si + 1} 张图框${s.no || s.name ? `（${[s.no, s.name].filter(Boolean).join(' ')}）` : ''}：${s.st}`);
  for (const e of T) if (e.lv === 'bad') bad.push(`「${e.grp}」（${e.sheet >= 0 ? `第 ${e.sheet + 1} 张图框` : '图框外'}，归类：${e.kind}${e.by !== '图名' ? '，按' + e.by : ''}）：${e.st}。图面有 ${e.content}`);
  for (const f of missFrames) bad.push(`刚架编号 ${f.id}：图上出现在 ${[...f.views].slice(0, 3).join('、')}，但清单里没有这榀刚架的任何构件`);
  const midL = [];
  for (const s of S) if (s.lv === 'mid') midL.push(`第 ${s.si + 1} 张图框${s.no || s.name ? `（${[s.no, s.name].filter(Boolean).join(' ')}）` : ''}：${s.st.replace(/^.*?；/, '')}`);
  for (const e of T) if (e.lv === 'mid') midL.push(`「${e.grp}」：${e.st}${e.content ? '（图面有 ' + e.content + '）' : ''}`);
  for (const m of missTitles.filter(m => m.n >= 10)) bad.push(`${m.sheet >= 0 ? `第 ${m.sheet + 1} 张图框` : '图框外'}里的「${m.text}」像是一张小图的图名，附近有 ${m.n} 处截面/构件编号，网站没认出这个图名${m.into ? `，这张小图的内容被归到了「${m.into}」里` : ''}，这张图可能漏读或算错类别`);
  for (const m of missTitles.filter(m => m.n < 10).slice(0, 20)) midL.push(`${m.sheet >= 0 ? `第 ${m.sheet + 1} 张图框` : '图框外'}里的「${m.text}」像是一张小图的图名（字和图名一样大，或旁边写了比例），附近有 ${m.n} 处截面/构件编号，网站没把它当图名${m.into ? `，这张小图的内容归到了「${m.into}」里` : '，这张小图的内容没有归到任何图名'}，请核对有没有漏算或算错类别`);
  if (outside.lv === 'mid') midL.push(`图框外面（没套图框的地方）还有截面文字 ${outside.sec} 处，其中 ${outNew.length} 种清单里没有（${outNew.slice(0, 4).join('、')}），请确认是不是要算`);
  return { views: T, sheets: S, outside, layouts, missFrames, missIds, missTitles, bad, mid: midL,
    summary: { nSheets: sheets.length, nViews: T.length, used: T.filter(e => e.lv === 'ok').length, bad: bad.length } };
}
