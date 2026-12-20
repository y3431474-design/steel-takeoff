// 出结果前的“可信度”自检（与图纸写法无关的结构常识检查）。
// 目的：新图纸第一次跑时，常见的大错是“某一整类构件成批没算或被删”（图名、规格写法换了个说法，某条规则就失效）。
//   这类错从单个构件上看不出来，但从整栋楼的构成上一眼就能看出来：门式刚架厂房的柱、梁、檩条、吊车梁各占多少、梁和柱的比例，
//   在 14 套已核对的图里都很稳定。这里按这些常识算“期望范围”，越界时估一个“可能差多少 t”，按吨数从大到小排在结果最前面。
// 只报警和估差额，不改任何计量行（自动纠正写在各自的规则里，并在这里列出来）。
//
// 参考范围来自 14 套已核对的项目（合肥40/41/43/44/45/46/47/53/54/64/68/69号、大连致和、璧山能源中心，v53 结果，手算稿总量差 ±6% 以内），
//   单层厂房（楼层面积不到占地 30%）、占地 8000 m² 以上才用面积类指标；比例类指标（梁/柱）不看面积。
//   阈值取“参考最小值的约 6 成”为红、“约 8 成”为黄，宁可少报：首跑出过大错的 45/53/54/69号都远低于红线，
//   首跑只差 3%~8% 的 46/47/64/68号都不会被报。
export const GUARD_REF = {
  col:    { name: '钢柱',            unit: 'kg/m²（占地+楼层）', min: 10.1, med: 15.2, red: 6,   mid: 8 },
  beam:   { name: '钢梁（含刚架梁）', unit: 'kg/m²（占地+楼层）', min: 15.0, med: 17.4, red: 9,   mid: 12 },
  purlin: { name: '檩条（屋面+墙面）', unit: 'kg/m²（占地）',     min: 7.1,  med: 8.5,  red: 5,   mid: 6.8 },
  brace:  { name: '支撑、系杆、隅撑、拉条', unit: 'kg/m²（占地）', min: 2.6, med: 4.5, red: 1.2, mid: 1.8 },
  ratio:  { name: '钢梁/钢柱重量比', min: 0.82, max: 1.94, med: 1.33, redLo: 0.5, midLo: 0.65, redHi: 3.2, midHi: 2.5 },
  crane:  { name: '吊车梁（每米轨道线）', unit: 'kg/m', min: 100, med: 150, red: 50, mid: 75 },
};

const sysOf = std => /吊车梁/.test(std) ? 'crane' : /檩条/.test(std) && !/雨棚/.test(std) ? 'purlin'
  : /^(支撑|系杆|隅撑|拉条及折件)$/.test(std) ? 'brace' : std === '钢柱' ? 'col' : std === '钢梁' ? 'beam' : '';
const nid = id => String(id || '').toUpperCase().replace(/[-_\s]/g, '').replace(/([A-Z])0+(\d)/, '$1$2');
const t1 = kg => (kg / 1000).toFixed(kg >= 100000 ? 0 : 1);

// rows：清单行；wOf(r)：这一行计入的重量 kg（含节点小件，不含的也可以，只用于比例）；stdOf(r)：标准分项名
// fp：{area, floorArea, craneT}（网站从轴网量的）；crane：{Lrail(mm), lines}；R：takeoff-core 的结果（frameCnt 等）
export function guard({ rows, wOf, stdOf, estOf = () => false, fp, crane, R, fixes = [] }) {
  const items = [], W = { col: 0, beam: 0, purlin: 0, brace: 0, crane: 0 }, E = { col: 0, beam: 0, purlin: 0, brace: 0, crane: 0 };
  let tot = 0;
  for (const r of rows) { if (!r.inc || r.st === 'info' || r.st === 'dup') continue; const w = wOf(r); if (!(w > 0)) continue; tot += w; const s = sysOf(stdOf(r)); if (s) { W[s] += w; if (estOf(r)) E[s] += w; } }
  const area = fp?.area || 0, floor = fp?.floorArea || 0, A = area + floor, single = area >= 8000 && floor <= 0.3 * area;
  const push = (lv, sys, gapKg, msg) => items.push({ lv, sys, gap: Math.max(0, gapKg || 0), msg });
  // ① 各系统单方用钢量
  if (single && tot > 50000) {
    for (const [s, base] of [['col', A], ['beam', A], ['purlin', area], ['brace', area]]) {
      const g = GUARD_REF[s], k = W[s] / base; if (k >= g.mid) continue;
      const lv = k < g.red ? 'bad' : 'mid', gap = (g.med - k) * base;
      push(lv, s, gap, `${g.name}只有 ${k.toFixed(1)} ${g.unit}，同类厂房一般 ${g.min}~ 以上（中位 ${g.med}）。${lv === 'bad' ? '很可能整批没算到或被当重复删了' : '可能有一部分没算到'}，按中位数估约少 ${t1(gap)} t。`);
    }
  }
  // ② 梁柱比例（和面积无关，小项目也查）
  if (W.col > 20000 && W.beam >= 0) {
    const g = GUARD_REF.ratio, q = W.beam / W.col;
    if (q < g.midLo) { const lv = q < g.redLo ? 'bad' : 'mid', gap = g.med * W.col - W.beam;
      push(lv, 'beam', gap, `钢梁/钢柱重量比只有 ${q.toFixed(2)}（同类厂房 ${g.min}~${g.max}）：梁明显偏少，多半是刚架梁/屋面梁整批没算或被当重复删了，按常见比例估约少 ${t1(gap)} t。`); }
    else if (q > g.midHi) { const lv = q > g.redHi ? 'bad' : 'mid', gap = W.beam / g.med - W.col;
      push(lv, 'col', gap, `钢梁/钢柱重量比高达 ${q.toFixed(2)}（同类厂房 ${g.min}~${g.max}）：柱明显偏少，多半是刚架柱/平面柱整批没算到（刚架立面没认出来、柱高算不出），按常见比例估约少 ${t1(gap)} t。`); }
  }
  // ③ 吊车梁：认出了吊车（吨位或吊车梁平面的轨道线），吊车梁每米重量要在常见范围
  const Lr = (crane?.Lrail || 0) / 1000;
  if ((fp?.craneT > 0 || crane?.lines > 0) && Lr > 30) {
    const g = GUARD_REF.crane, k = W.crane / Lr;
    if (k < g.mid) { const lv = k < g.red ? 'bad' : 'mid', gap = (g.med - k) * Lr;
      push(lv, 'crane', gap, `吊车梁只有 ${k.toFixed(0)} kg/m（轨道线 ${crane.lines || '?'} 条共 ${Lr.toFixed(0)} m${fp?.craneT ? `，吊车 ${fp.craneT} t` : ''}），同类一般 ${g.min}~ 以上：吊车梁截面可能没读懂（被按图集估小了）或整批没算，按中位数估约少 ${t1(gap)} t。`); }
  }
  // ④ 刚架完整性：平面上数到榀数的刚架，立面里柱和梁都要算到
  const fc = R?.frameCnt || {}, fr = new Map();
  for (const r of rows) { if (!r.frame || !r.id) continue; const fid = nid(r.id), e = fr.get(fid) || fr.set(fid, { col: 0, beam: 0, dupBeam: 0, dupCol: 0 }).get(fid), w = wOf(r) || 0, isCol = /柱/.test(r.cat || '');
    if (r.inc && r.st !== 'dup') e[isCol ? 'col' : 'beam'] += w; else if (r.st === 'dup') e[isCol ? 'dupCol' : 'dupBeam'] += w; }
  const per = []; const fcN = {}; for (const [id, n] of Object.entries(fc)) fcN[nid(id)] = Math.max(fcN[nid(id)] || 0, n);
  for (const [id, e] of fr) if (fcN[id] > 0 && e.col > 0 && e.beam > 0) per.push((e.col + e.beam) / fcN[id]);
  per.sort((a, b) => a - b); const perMed = per.length ? per[Math.floor(per.length / 2)] : 0;
  for (const [id0, n] of Object.entries(fc)) { if (!(n > 0)) continue; const id = nid(id0), e = fr.get(id) || { col: 0, beam: 0, dupBeam: 0, dupCol: 0 };
    if (e.col > 0 && e.beam > 0) continue;
    const miss = !e.col && !e.beam ? '柱和梁都没算到' : !e.beam ? '只算了柱、梁一根没计入' : '只算了梁、柱一根没计入';
    const dupT = e.dupBeam + e.dupCol, gap = perMed ? perMed * n - e.col - e.beam : dupT;
    push(n >= 3 || gap >= 0.02 * tot ? 'bad' : 'mid', !e.beam ? 'beam' : 'col', gap, `刚架 ${id0}：平面上有 ${n} 榀，立面里${miss}${dupT > 0 ? `（${t1(dupT)} t 被判为“已在别的图算过”删掉了）` : ''}。${perMed ? `按其他刚架每榀约 ${t1(perMed)} t 估约少 ${t1(gap)} t。` : ''}请核对刚架立面是否认出来、有没有“同 GJ-xx / 镜像”的说明。`); }
  // ⑤ 去重删光：一个编号所有的行都被判为重复、别处又没有同编号计入的
  const byId = new Map();
  for (const r of rows) { const id = r.id; if (!id || id === '未注明' || /（/.test(id) || r.anchor) continue; const e = byId.get(id) || byId.set(id, { inc: 0, dup: 0, dupKg: 0, sys: '', why: '' }).get(id);
    // 只查“同编号另有一份”的去重（平面已算、整张图重复）；明确指向别的构件（刚架柱、外挑梁等）的去重有自己的依据，不在这里查
    if (r.st === 'dup' && !/已在平面图中计入|内容重复/.test(r.remark || '')) continue;
    if (r.st === 'dup') { e.dup += r.n || 0; const w = wOf(r) || 0; e.dupKg += w; if (!e.why) e.why = r.remark || ''; if (!e.sys) e.sys = sysOf(stdOf(r)); } else if (r.inc || r.pend) e.inc += r.n || 0; }
  const wiped = [...byId].filter(([id, e]) => !e.inc && e.dupKg >= 2000 && !fcN[nid(id)]).sort((a, b) => b[1].dupKg - a[1].dupKg);
  for (const [id, e] of wiped.slice(0, 8)) push('mid', e.sys || 'dup:' + id, e.dupKg, `编号 ${id} 所有 ${e.dup} 根都被判为重复（${t1(e.dupKg)} t），清单里一根也没留：理由是“${e.why.slice(0, 40)}”。请核对“已经算过”的那一份是不是真在别的图里。`);
  // ⑥ 截面靠估的：某个系统的重量大部分来自“读不懂、按图集/同类估的截面”，量级可能差很多（截面读不懂时估大估小都有）
  for (const s of ['crane', 'col', 'beam', 'purlin']) { const sh = W[s] > 0 ? E[s] / W[s] : 0;
    if (E[s] >= 20000 && (sh >= 0.3 || E[s] >= 0.03 * tot)) push(sh >= 0.6 ? 'bad' : 'mid', 'est:' + s, 0, `${GUARD_REF[s]?.name || s}有 ${t1(E[s])} t（占这一类 ${(sh * 100).toFixed(0)}%）的截面是读不懂后按图集/同类估的，不是图上读出来的；截面写法没读懂时估大估小都可能，请先核对构件表里这些编号的截面写法。`); }
  // ⑦ 图上标了好几处、清单里一根也没计入的编号（规格写法没读懂、或去重/归类把它弄丢了）
  { const LC = R?.labelCount || {}, live = new Set(), seen = new Set();
    for (const r of rows) { const id = String(r.id || '').replace(/[（(].*$/, '').trim(); seen.add(id); if (r.tbId) seen.add(r.tbId); if (((r.inc || r.pend) && r.st !== 'dup') || (r.st === 'dup' && !/已在平面图中计入|内容重复/.test(r.remark || ''))) { live.add(id); if (r.tbId) live.add(r.tbId); } } // 明确指向别的已计构件的去重（平面柱=刚架柱等）算有去向
    const lost = Object.entries(LC).filter(([id, n]) => n >= 4 && !live.has(id) && !fcN[nid(id)] && /^[A-Z]{1,5}-?\d{1,4}[a-zA-Z]?$/.test(id) && !/^(ZJ|JC|J|M|Q|DJ|CT|JD|XJ|MJ)\d|^Q\d{3}/.test(id)).sort((a, b) => b[1] - a[1]);
    if (lost.length) push('mid', 'lost', 0, `图上标了好几处、清单里却一根也没计入的编号：${lost.slice(0, 8).map(([id, n]) => `${id}（${n} 处${seen.has(id) ? '，有行但都没计入' : '，没生成任何行'}）`).join('、')}${lost.length > 8 ? ` 等 ${lost.length} 个` : ''}。常见原因是构件表里的规格写法没读懂，请核对这些编号的规格。`); }
  // ⑧ 规格文字没读懂：这类编号常常整批不进清单（如“B500x16 箱型”），列出原文
  { const ri = (R?.readIssues || []).filter(x => /规格未完整解析/.test(x.code || '')), tx = [...new Set(ri.map(x => (x.text || '').trim()).filter(Boolean))];
    const heavy = tx.filter(t => /^\s*(H|B|口|□|箱|BOX)|箱[型形]|矩形管/i.test(t)), ord = [...heavy, ...tx.filter(t => !heavy.includes(t))];
    if (tx.length) push(heavy.length >= 3 ? 'bad' : 'mid', 'spec', 0, `有 ${tx.length} 种规格写法网站没读懂${heavy.length ? `（其中 ${heavy.length} 种是 H 型钢/箱型等主构件截面）` : ''}（${ord.slice(0, 5).map(t => '“' + t.slice(0, 24) + '”').join('、')}${tx.length > 5 ? ' 等' : ''}），用这些规格的构件可能没算或按估算算了，请核对构件表。`); }
  // 汇总：同一系统只取估得最大的一条，避免重复加
  const bySys = new Map(); for (const it of items) { const k = it.sys; if (!bySys.has(k) || bySys.get(k).gap < it.gap) bySys.set(k, it); }
  const gapKg = [...bySys.values()].filter(it => it.lv === 'bad' || it.gap > 0.02 * tot).reduce((a, it) => a + it.gap, 0);
  items.sort((a, b) => (a.lv === 'bad' ? 0 : 1) - (b.lv === 'bad' ? 0 : 1) || b.gap - a.gap);
  const lv = items.some(it => it.lv === 'bad') ? 'bad' : items.some(it => it.lv === 'mid') ? 'mid' : 'ok';
  return { lv, tot, gapKg, items, fixes, W, A, area, single };
}

export function guardHeadline(g) {
  if (!g) return '';
  const fx = g.fixes.length ? `网站已自动纠正 ${g.fixes.length} 处（见下）。` : '';
  if (g.lv === 'ok') return `✓ 可信度检查通过：柱、梁、檩条、支撑、吊车梁的单方用钢量和梁柱比例都在同类厂房正常范围内。${fx}`;
  const pct = g.tot > 0 ? g.gapKg / g.tot * 100 : 0;
  return (g.lv === 'bad' ? `✗ 这份清单很可能漏算了：` : `! 这份清单有疑点：`) +
    (g.gapKg > 0 ? `按同类厂房常识估，可能少算约 ${t1(g.gapKg)} t（约占现总量 ${pct.toFixed(0)}%），` : '') +
    `原因按影响从大到小列在下面。${g.lv === 'bad' ? '这几条没核对前，总量不要直接用。' : ''}${fx}`;
}
