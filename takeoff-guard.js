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
//   完整门刚（占地≥2万 m²、楼层≤10%）红黄都报；占地 8000~2万 或楼层 10%~30% 的，面积类指标最高只报黄；更小或多层的不用面积类指标。
//   梁柱比：14 套 0.82~1.77，中位 1.28。吊车梁每米轨道：8 套有吊车的 102~184 kg/m，中位约 155。
//   每条提示带“方向”：missing 可能少算、excess 可能多算、unknown 重量不可靠方向不定；impact 是这条牵涉的吨位，用于排序。
export const GUARD_REF = {
  col:    { name: '钢柱',            unit: 'kg/m²（占地+楼层）', min: 10.1, med: 15.2, red: 6,   mid: 8 },
  beam:   { name: '钢梁（含刚架梁）', unit: 'kg/m²（占地+楼层）', min: 15.0, med: 17.4, red: 9,   mid: 12 },
  purlin: { name: '檩条（屋面+墙面）', unit: 'kg/m²（占地）',     min: 7.1,  med: 8.5,  red: 5,   mid: 6.8 },
  brace:  { name: '支撑、系杆、隅撑、拉条', unit: 'kg/m²（占地）', min: 2.6, med: 4.5, red: 1.2, mid: 1.8 },
  ratio:  { name: '钢梁/钢柱重量比', min: 0.82, max: 1.77, med: 1.28, redLo: 0.5, midLo: 0.65, redHi: 3.2, midHi: 2.5 },
  crane:  { name: '吊车梁（每米轨道线）', unit: 'kg/m', min: 100, med: 155, red: 50, mid: 75 },
};

const sysOf = std => /吊车梁/.test(std) ? 'crane' : /檩条/.test(std) && !/雨棚/.test(std) ? 'purlin'
  : /^(支撑|系杆|隅撑|拉条及折件)$/.test(std) ? 'brace' : std === '钢柱' ? 'col' : std === '钢梁' ? 'beam' : '';
const nid = id => String(id || '').toUpperCase().replace(/[-_\s]/g, '').replace(/([A-Z])0+(\d)/, '$1$2');
const t1 = kg => (kg / 1000).toFixed(kg >= 100000 ? 0 : 1);
// 真正计入了工程量的行（“待确认”只能说明有候选，不能说明已计入）
const counted = r => !!r.inc && r.st !== 'dup' && r.st !== 'info';
// 规格文字统一写法（乘号、空格、大小写），再看是不是主构件截面：箱型/方管，或高度≥300 的 H 型钢
const normSpec = t => String(t || '').replace(/[×*＊Xx]/g, 'x').replace(/\s+/g, '').toUpperCase();
const heavySpec = t => /^(B|口|□|箱|BOX)|箱[型形]|矩形管/.test(t) || (/^(H|HN|HM|HW|BH|WH)(\d+)/.test(t) && +t.match(/^(?:H|HN|HM|HW|BH|WH)(\d+)/)[1] >= 300);

// rows：清单行；wOf(r)：这一行计入的重量 kg（含节点小件，不含的也可以，只用于比例）；stdOf(r)：标准分项名
// fp：{area, floorArea, craneT}（网站从轴网量的）；crane：{Lrail(mm), lines}；R：takeoff-core 的结果（frameCnt 等）
export function guard({ rows, wOf, stdOf, estOf = () => false, fp, crane, R, fixes = [] }) {
  const items = [], W = { col: 0, beam: 0, purlin: 0, brace: 0, crane: 0 }, E = { col: 0, beam: 0, purlin: 0, brace: 0, crane: 0 };
  let tot = 0; const checked = [], skipped = [];
  for (const r of rows) { if (!counted(r)) continue; const w = wOf(r); if (!(w > 0)) continue; tot += w; const s = sysOf(stdOf(r)); if (s) { W[s] += w; if (estOf(r)) E[s] += w; } }
  const area = fp?.area || 0, floor = fp?.floorArea || 0, A = area + floor, single = area >= 8000 && floor <= 0.3 * area;
  const full = area >= 20000 && floor <= 0.1 * area; // 完整大型门刚：面积类指标才敢报红
  const push = (lv, sys, gapKg, msg, o = {}) => items.push({ lv, sys, gap: Math.max(0, gapKg || 0), gapMin: o.gapMin, msg, dir: o.dir || 'missing', impact: Math.max(0, o.impact ?? gapKg ?? 0), key: o.key || sys });
  // ⓪ 几乎没算出东西 / 柱或梁整类为零：其他检查的前提不成立，直接报
  if (area >= 8000 && tot <= 50000) push('bad', 'all', 0, `占地约 ${Math.round(area)} m²，清单却只有 ${t1(tot)} t：很可能大部分图纸没认出来，总量不能用。`, { impact: 30 * area });
  else if (tot > 50000 && (W.col === 0) !== (W.beam === 0)) { const z = W.col === 0 ? 'col' : 'beam', o = z === 'col' ? 'beam' : 'col';
    push('bad', z, 0, `${GUARD_REF[z].name}一根都没算进来，${GUARD_REF[o].name}却有 ${t1(W[o])} t：多半是整类没认出来或被当重复删了。`, { impact: W[o] }); }
  // ① 各系统单方用钢量
  if (single && tot > 50000) { checked.push('单方用钢量');
    for (const [s, base] of [['col', A], ['beam', A], ['purlin', area], ['brace', area]]) {
      const g = GUARD_REF[s], k = W[s] / base; if (k >= g.mid) continue;
      const lv = k < g.red && full ? 'bad' : 'mid', gap = (g.med - k) * base;
      push(lv, s, gap, `${g.name}只有 ${k.toFixed(1)} ${g.unit}，同类厂房一般 ${g.min}~ 以上（中位 ${g.med}）。${lv === 'bad' ? '很可能整批没算到或被当重复删了' : '可能有一部分没算到'}，按中位数估约少 ${t1(gap)} t。`, { gapMin: Math.max(0, (g.min - k) * base) });
    }
  } else if (!single && area >= 8000 && tot > 50000) {
    // 楼层面积超过占地 30%（带大面积楼层/辅房）：不再整项跳过（v63，韶关17 少了 37% 也没报）。改按占地面积单算柱、檩条、支撑——
    //   有楼层只会让这几类更多，所以按占地比还偏低就一定偏少；梁和楼层关系大，不在这里比。低于红线报红，其余只报黄
    checked.push('单方用钢量（按占地，楼层大）');
    for (const s of ['col', 'purlin', 'brace']) { const g = GUARD_REF[s], k = W[s] / area; if (k >= g.mid) continue;
      const lv = k < g.red ? 'bad' : 'mid', gap = (g.med - k) * area;
      push(lv, s, gap, `${g.name}只有 ${k.toFixed(1)} kg/m²（按占地 ${Math.round(area)} m² 算；这栋楼层面积大，正常应比单层厂房更高），同类厂房一般 ${g.min}~ 以上（中位 ${g.med}）：${lv === 'bad' ? '很可能整批没算到（如格构柱、柱详图被当成别的图）' : '可能有一部分没算到'}，按中位数估约少 ${t1(gap)} t。`); }
  } else if (!single) skipped.push(area < 8000 ? '单方用钢量（面积没量到或项目太小）' : '单方用钢量（楼层面积超过占地 30%，不按单层厂房比）');
  // ② 梁柱比例（和面积无关，小项目也查）
  if (W.col > 20000 && W.beam > 0 && (single || !area)) { checked.push('梁柱比');
    const g = GUARD_REF.ratio, q = W.beam / W.col;
    if (q < g.midLo) { const lv = q < g.redLo ? 'bad' : 'mid', gap = g.med * W.col - W.beam;
      push(lv, 'beam', gap, `钢梁/钢柱重量比只有 ${q.toFixed(2)}（同类厂房 ${g.min}~${g.max}）：梁明显偏少，多半是刚架梁/屋面梁整批没算或被当重复删了，按常见比例估约少 ${t1(gap)} t。`); }
    else if (q > g.midHi) { const lv = q > g.redHi ? 'bad' : 'mid', gap = W.beam / g.med - W.col;
      push(lv, 'col', gap, `钢梁/钢柱重量比高达 ${q.toFixed(2)}（同类厂房 ${g.min}~${g.max}）：柱明显偏少，多半是刚架柱/平面柱整批没算到（刚架立面没认出来、柱高算不出），按常见比例估约少 ${t1(gap)} t。`); }
  }
  else if (W.col > 20000 && W.beam > 0) skipped.push('梁柱比（多层/有大面积楼层，不按厂房比例比）');
  // ③ 吊车梁：认出了吊车（吨位或吊车梁平面的轨道线），吊车梁每米重量要在常见范围
  const Lr = (crane?.Lrail || 0) / 1000;
  if ((fp?.craneT > 0 || crane?.lines > 0) && Lr > 30) { checked.push('吊车梁每米重量');
    const g = GUARD_REF.crane, k = W.crane / Lr;
    if (k < g.mid) { const lv = k < g.red ? 'bad' : 'mid', gap = (g.med - k) * Lr;
      push(lv, 'crane', gap, `吊车梁只有 ${k.toFixed(0)} kg/m（轨道线 ${crane.lines || '?'} 条共 ${Lr.toFixed(0)} m${fp?.craneT ? `，吊车 ${fp.craneT} t` : ''}），同类一般 ${g.min}~ 以上：吊车梁截面可能没读懂（被按图集估小了）或整批没算，按中位数估约少 ${t1(gap)} t。`); }
  } else if (fp?.craneT > 0 && !(R?.craneGraph?.L > 30000)) skipped.push('吊车梁每米重量（吊车梁平面的轨道线没认出来）');
  // ③b 图形一路：吊车梁平面图上吊车梁图层的线量出来的总长（不看文字），和文字一路算出的吊车梁对数
  { const Lg = (R?.craneGraph?.L || 0) / 1000; if (Lg > 30) { checked.push('吊车梁图形对数');
    const g = GUARD_REF.crane, k = W.crane / Lg;
    // 图层上的线可能含图块里的示意线，长度偏多，估差额按同类下限（每米 ${g.min} kg）算，宁可估少
    //   只在明显偏少（低于红线）时报：图层线里混有示意线、走道线时每米重量会被摊薄，黄线一档容易误报（合肥68号 64 kg/m 实际没漏）
    if (k < g.red) { const lv = 'bad', gap = Math.max(0, g.min * Lg - W.crane);
      push(lv, 'crane', gap, `吊车梁平面图上吊车梁的线一共约 ${Lg.toFixed(0)} m（${R.craneGraph.n} 条，不看文字直接量的），清单里吊车梁却只有 ${t1(W.crane)} t（${k.toFixed(0)} kg/m，同类一般 ${g.min}~ 以上）：多半是编号写法没对上构件表，整批没算到，按同类下限估约少 ${t1(gap)} t。`); } } }
  // ④ 刚架完整性：平面上数到榀数的刚架，立面里柱和梁都要算到
  const fc = R?.frameCnt || {}, fr = new Map();
  for (const r of rows) { if (!r.frame || !r.id) continue; const part = /柱/.test(r.cat || '') ? 'col' : /梁/.test(r.cat || '') ? 'beam' : ''; if (!part) continue; // 只认明确是柱或梁的行，节点板、支撑等不算
    const fid = nid(r.id), e = fr.get(fid) || fr.set(fid, { col: 0, beam: 0, dupBeam: 0, dupCol: 0 }).get(fid), w = wOf(r) || 0;
    if (counted(r)) e[part] += w; else if (r.st === 'dup') e[part === 'col' ? 'dupCol' : 'dupBeam'] += w; }
  const fcN = {}; for (const [id, n] of Object.entries(fc)) fcN[nid(id)] = Math.max(fcN[nid(id)] || 0, n);
  const med = a => { a.sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : 0; };
  // 缺柱按“这榀已经算到的梁 × 同类刚架的柱梁比”估，缺梁反过来；柱梁都没有的才按同类每榀估。
  //   雨篷刚架（YGJ/YPGJ）和主体刚架轻重差十几倍，分开取参照：雨篷刚架没有同类可比时只报警、不估数
  const canF = id => /^YP?GJ/.test(id), fullFr = [...fr].filter(([id, e]) => fcN[id] > 0 && e.col > 0 && e.beam > 0), like = id => fullFr.filter(([o]) => canF(o) === canF(id));
  const estFr = (id, e, n) => { const L = like(id); if (!L.length) return 0;
    if (!e.col && !e.beam) return (med(L.map(([o, x]) => x.col / fcN[o])) + med(L.map(([o, x]) => x.beam / fcN[o]))) * n;
    return e.beam ? e.beam * med(L.map(([, x]) => x.col / x.beam)) : e.col * med(L.map(([, x]) => x.beam / x.col)); };
  if (Object.keys(fc).length) checked.push('刚架榀数');
  for (const [id0, n] of Object.entries(fc)) { if (!(n > 0)) continue; const id = nid(id0), e = fr.get(id) || { col: 0, beam: 0, dupBeam: 0, dupCol: 0 };
    if (e.col > 0 && e.beam > 0) continue;
    if (!e.col && e.beam > 0 && R?.frameHung?.[id]) continue; // 从主体刚架柱上挑出来的雨篷梁，本来就没有自己的柱
    const miss = !e.col && !e.beam ? '柱和梁都没算到' : !e.beam ? '只算了柱、梁一根没计入' : '只算了梁、柱一根没计入';
    const dupT = e.dupBeam + e.dupCol, est = estFr(id, e, n), gap = est || dupT; // 只估缺的那部分
    push(n >= 3 || gap >= 0.02 * tot ? 'bad' : 'mid', !e.beam ? 'beam' : 'col', gap, `刚架 ${id0}：平面上有 ${n} 榀，立面里${miss}${dupT > 0 ? `（${t1(dupT)} t 被判为“已在别的图算过”删掉了）` : ''}。${gap > 0 ? `按同类刚架的柱梁比例估约少 ${t1(gap)} t。` : ''}请核对刚架立面是否认出来、有没有“同 GJ-xx / 镜像”的说明。`, { key: 'frame:' + id }); }
  // ⑤ 去重删光：一个编号所有的行都被判为重复、别处又没有同编号计入的
  const byId = new Map();
  for (const r of rows) { const id = r.id; if (!id || id === '未注明' || /（/.test(id) || r.anchor) continue; const e = byId.get(id) || byId.set(id, { inc: 0, dup: 0, dupKg: 0, sys: '', why: '' }).get(id);
    // 只查“同编号另有一份”的去重（平面已算、整张图重复）；明确指向别的构件（刚架柱、外挑梁等）的去重有自己的依据，不在这里查
    if (r.st === 'dup' && !/已在平面图中计入|内容重复/.test(r.remark || '')) continue;
    if (r.st === 'dup') { e.dup += r.n || 0; const w = wOf(r) || 0; e.dupKg += w; if (!e.why) e.why = r.remark || ''; if (!e.sys) e.sys = sysOf(stdOf(r)); } else if (counted(r)) e.inc += r.n || 0; }
  const wiped = [...byId].filter(([id, e]) => !e.inc && e.dupKg >= 2000 && !fcN[nid(id)]).sort((a, b) => b[1].dupKg - a[1].dupKg);
  for (const [id, e] of wiped.slice(0, 8)) push('mid', e.sys || 'dup:' + id, e.dupKg, `编号 ${id} 所有 ${e.dup} 根都被判为重复（${t1(e.dupKg)} t），清单里一根也没留：理由是“${e.why.slice(0, 40)}”。请核对“已经算过”的那一份是不是真在别的图里。`);
  // ⑥ 截面靠估的：某个系统的重量大部分来自“读不懂、按图集/同类估的截面”，量级可能差很多（截面读不懂时估大估小都有）
  for (const s of ['crane', 'col', 'beam', 'purlin']) { const sh = W[s] > 0 ? E[s] / W[s] : 0;
    if (E[s] >= 20000 && (sh >= 0.3 || E[s] >= 0.03 * tot)) push(sh >= 0.6 ? 'bad' : 'mid', 'est:' + s, 0, `${GUARD_REF[s]?.name || s}有 ${t1(E[s])} t（占这一类 ${(sh * 100).toFixed(0)}%）的截面是读不懂后按图集/同类估的，不是图上读出来的；估大估小都可能（多算少算方向不定），请先核对构件表里这些编号的截面写法。`, { dir: 'unknown', impact: E[s], key: 'est:' + s }); }
  // ⑦ 图上标了好几处、清单里一根也没计入的编号（规格写法没读懂、或去重/归类把它弄丢了）
  { const LC = R?.labelCount || {}, live = new Set(), seen = new Set();
    for (const r of rows) { const id = String(r.id || '').replace(/[（(].*$/, '').trim(); seen.add(id); if (r.tbId) seen.add(r.tbId); if (counted(r) || (r.st === 'dup' && !/已在平面图中计入|内容重复/.test(r.remark || ''))) { live.add(id); if (r.tbId) live.add(r.tbId); } } // 明确指向别的已计构件的去重（平面柱=刚架柱等）算有去向
    const lost = Object.entries(LC).filter(([id, n]) => n >= 4 && !live.has(id) && !fcN[nid(id)] && /^[A-Z]{1,5}-?\d{1,4}[a-zA-Z]?$/.test(id) && !/^(ZJ|JC|J|M|Q|DJ|CT|JD|XJ|MJ)\d|^Q\d{3}/.test(id)).sort((a, b) => b[1] - a[1]);
    if (lost.length) push('mid', 'lost', 0, `图上标了好几处、清单里却一根也没计入的编号：${lost.slice(0, 8).map(([id, n]) => `${id}（${n} 处${seen.has(id) ? '，有行但都没计入' : '，没生成任何行'}）`).join('、')}${lost.length > 8 ? ` 等 ${lost.length} 个` : ''}。常见原因是构件表里的规格写法没读懂，请核对这些编号的规格。`); }
  // ⑧ 规格文字没读懂：这类编号常常整批不进清单（如“B500x16 箱型”），列出原文
  { const ri = (R?.readIssues || []).filter(x => /规格未完整解析/.test(x.code || '')), byN = new Map();
    for (const x of ri) { const t = (x.text || '').trim(); if (t && !byN.has(normSpec(t))) byN.set(normSpec(t), t); } // 同一规格的不同写法（× * x、空格）算一种
    const heavy = [...byN].filter(([k]) => heavySpec(k)).map(([, t]) => t), light = [...byN].filter(([k]) => !heavySpec(k)).map(([, t]) => t), ord = [...heavy, ...light];
    if (heavy.length) push(heavy.length >= 3 ? 'bad' : 'mid', 'spec', 0, `有 ${heavy.length} 种主构件截面（箱型/大 H 型钢）网站没读懂（${heavy.slice(0, 5).map(t => '“' + t.slice(0, 24) + '”').join('、')}${heavy.length > 5 ? ' 等' : ''}），用这些规格的柱/梁可能整批没算或按估算算了，请核对构件表。`, { dir: 'unknown' });
    if (light.length) push('mid', 'spec:light', 0, `另有 ${light.length} 种零星规格写法没读懂（${light.slice(0, 4).map(t => '“' + t.slice(0, 20) + '”').join('、')}${light.length > 4 ? ' 等' : ''}），多是拉条、加劲肋、板件，影响一般不大。`, { dir: 'unknown' });
    if (byN.size) checked.push('规格读取'); }
  // ⑨ 写法与图示对数：图上每种主构件截面文字、每个构件表编号（含括号里、带说明的写法）出现了几处，和清单里实际算进去的量对。
  //   图上写了好几处、清单里却是 0 kg，就是这批构件没读到（写法没见过、或图形没配上），按“处数×同图构件常见长度×每米重”估个吨数报红。
  //   只报警、不自动补进总量。
  { const CT = R?.crossTally; if (CT) {
    const wSpec = new Map(), wId = new Map(), lenBy = new Map(), allLen = [], wKind = [], nId = new Map();
    const strip = k => k.replace(/^[2-4](?=[A-Z□口Φ\[∠])/, '');
    for (const r of rows) { if (!counted(r)) continue; const w = wOf(r); if (!(w > 0)) continue;
      if (r.spec?.wPerM) wKind.push([r.spec.kind, r.spec.wPerM / (r.spec.mult || 1), r.spec.wPerM]);
      const k = normSpec(r.specText || r.spec?.text); if (k) { wSpec.set(k, (wSpec.get(k) || 0) + w); wSpec.set(strip(k), (wSpec.get(strip(k)) || 0) + w); }
      const id = String(r.tbId || r.id || '').replace(/[（(*].*$/, '').trim(); wId.set(id, (wId.get(id) || 0) + w); nId.set(id, (nId.get(id) || 0) + (+r.n || 0));
      if (r.len > 500 && r.len < 40000) { const g = String(r.grp || ''); (lenBy.get(g) || lenBy.set(g, []).get(g)).push(r.len); allLen.push(r.len); } }
    const med = a => { if (!a.length) return 0; const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
    const typLen = views => { const a = views.flatMap(v => lenBy.get(v) || []); return med(a.length >= 3 ? a : allLen); };
    const perM = t => { try { const sp = R.parseSpecFn ? R.parseSpecFn(t) : null; return sp?.wPerM || 0; } catch (e) { return 0; } };
    const hitS = [];
    for (const o of CT.specs) { if (o.n < 4) continue; const k = o.key; if (!heavySpec(strip(k))) continue; if ((wSpec.get(k) || 0) > 0 || (wSpec.get(strip(k)) || 0) > 0) continue;
      if (o.ok && o.w > 0 && wKind.some(([kd, w1, wa]) => kd === o.kind && Math.abs(wa - o.w) <= 0.02 * o.w)) continue; // 同一截面换了种写法（口250x6 = 口250x250x6）
      const L = typLen(o.views), est = o.n * L * (o.w || perM(o.text) || 0) / 1000; hitS.push({ o, est }); }
    for (const { o, est } of hitS.sort((a, b) => b.est - a.est).slice(0, 6))
      push('bad', 'cross', est, `写法和图示对不上：图上写了 ${o.n} 处“${o.text}”${o.ok ? '' : '（这种写法网站没读懂）'}，在${o.views.slice(0, 3).map(v => '「' + v + '」').join('、') || '图上'}，清单里这个截面却是 0 kg${est > 0 ? `，按每处一根、同图构件常见长度估，至少少 ${t1(est)} t（一张图代表几榀时会更多）` : ''}。请看这几处画的是什么构件。`, { key: 'cross:' + o.key, impact: est || 20000 });
    const hitI = [];
    for (const o of CT.ids) { const have = nId.get(o.id) || 0; if (o.n < 4 || have >= 0.5 * o.n) continue; /* 别的写法出现的处数，清单里连一半都没有 */ const tb = R.specMap?.get?.(o.id)?.[0]; const pre = o.id.replace(/\d.*$/, '');
      const L = med(rows.filter(r => counted(r) && String(r.id || '').startsWith(pre) && r.len > 500).map(r => r.len)) || typLen(o.views), est = (o.n - have) * L * (tb?.spec?.wPerM || 0) / 1000; hitI.push({ o, est, tb, have }); }
    for (const { o, est, tb, have } of hitI.sort((a, b) => b.est - a.est).slice(0, 6))
      push(est >= 5000 ? 'bad' : 'mid', 'cross', est, `写法和图示对不上：构件表编号 ${o.id}${tb?.spec?.text ? `（${tb.spec.text}）` : ''}在图上以“${o.sample}”这类写法出现了 ${o.n} 处，清单里这个编号只算了 ${have} 根${est > 0 ? `，按差的根数估约少 ${t1(est)} t` : ''}。请核对这种写法指的是不是另一批构件。`, { key: 'crossId:' + o.id, impact: est || 5000 });
    checked.push('写法与图示对数'); } }
  // 汇总“可能少算”：同一系统的几条统计类提示（单方、梁柱比）说的是同一个缺口，只取最大；
  //   不同刚架编号缺的是不同的构件，可以相加；两者之间也可能是同一个缺口，取较大者。只算“少算”方向的。
  const sysGap = new Map();
  for (const it of items) { if (it.dir !== 'missing' || !(it.lv === 'bad' || it.gap > 0.02 * tot)) continue; const o = sysGap.get(it.sys) || sysGap.set(it.sys, { stat: 0, parts: 0 }).get(it.sys);
    if (it.key !== it.sys) o.parts += it.gap; else o.stat = Math.max(o.stat, it.gap); }
  const gapKg = [...sysGap.values()].reduce((a, o) => a + Math.max(o.stat, o.parts), 0);
  items.sort((a, b) => (a.lv === 'bad' ? 0 : 1) - (b.lv === 'bad' ? 0 : 1) || Math.max(b.gap, b.impact) - Math.max(a.gap, a.impact));
  const lv = items.some(it => it.lv === 'bad') ? 'bad' : items.some(it => it.lv === 'mid') ? 'mid' : 'ok';
  const dir = items.filter(it => it.lv === lv).every(it => it.dir === 'missing') ? 'missing' : 'mixed';
  return { lv, dir, tot, gapKg, items, fixes, W, A, area, single, checked, skipped };
}
// 估算补差（v56，按 GPT 第 1 轮意见收紧）：
//   ① 只补红色、少算方向；黄色只提醒。
//   ② 还要有“这类构件本来就该有”的证据：图纸里有这一类的图名（含目录、图签），或这一类已经读到了一部分构件；
//      两样都没有（如无檩体系、没有吊车）不补，只提醒。
//   ③ 统计类缺口按同类厂房“常见下限”（参考最小值，偏保守）补，不按中位数；分刚架编号的缺口按同类刚架的柱梁比例估。
//   ④ 分类按手算稿：钢柱 / 钢梁 / 支撑 / 吊车梁；檩条缺口分不清屋面还是墙面，单列“檩条（屋墙待分）”，不全塞进屋面檩条。
export const FILL_CAT = { col: '钢柱', beam: '钢梁', purlin: '檩条（屋墙待分）', brace: '支撑（类型待分）', crane: '吊车梁' };
// “这类构件本来就该有”的图名证据：避开柱脚/柱间支撑/柱网、吊车梁/墙梁、吊车荷载这类容易误配的词
const FILL_TITLE = { col: /刚架|柱(?!脚|间|网)/, beam: /刚架|(?<!吊车|墙|檩)梁/, purlin: /檩条/, brace: /支撑|系杆/, crane: /吊车梁/ };
const ttxt = t => typeof t === 'string' ? t : (t?.text || '');
export function guardFills(g, titles = []) {
  if (!g) return [];
  const by = new Map();
  for (const it of g.items) { if (it.lv !== 'bad' || it.dir !== 'missing' || !(it.gap > 0) || !FILL_CAT[it.sys]) continue;
    const o = by.get(it.sys) || by.set(it.sys, { stat: 0, parts: 0, why: [] }).get(it.sys);
    if (/^frame:/.test(it.key)) o.parts += it.gap; // 各刚架编号缺的是不同构件，可以相加
    else if (it.key === it.sys && it.gapMin != null) o.stat = Math.max(o.stat, it.gapMin); // 统计类只认按常见下限算的缺口（梁柱比等没有下限口径的不补）
    else continue;
    o.why.push(it.msg); }
  const out = [];
  for (const [sys, o] of by) { const kg = Math.round(Math.max(o.stat, o.parts)); if (kg < 1000) continue;
    const tHit = titles.map(ttxt).find(t => FILL_TITLE[sys].test(t)), have = (g.W?.[sys] || 0) > 0;
    if (!tHit && !have) continue;
    out.push({ sys, cat: FILL_CAT[sys], kg, why: o.why.join('；') + `（实际补入 ${(kg / 1000).toFixed(1)} t：${o.parts > o.stat ? '按同类刚架的柱梁比例估' : '按同类厂房常见下限，偏保守，不按中位数'}；依据：${tHit ? `图纸里有「${tHit}」` : '这一类已读到一部分构件'}）` }); }
  return out;
}
export function guardHeadline(g) {
  if (!g) return '';
  const fx = g.fixes.length ? `网站已自动纠正 ${g.fixes.length} 处（见下）。` : '';
  const sk = g.skipped?.length ? `没做的检查：${g.skipped.join('、')}。` : '';
  if (g.lv === 'ok') return g.checked?.some(c => /单方|梁柱比/.test(c))
    ? `✓ 可信度检查通过：${g.checked.join('、')}都正常。${sk}${fx}`
    : `○ 未充分核验：这类项目没有可比的同类数据（${g.skipped.join('、') || '面积没量到'}），只做了${g.checked?.join('、') || '基本检查'}，没发现问题，但不代表量一定准。${fx}`;
  const pct = g.tot > 0 ? g.gapKg / g.tot * 100 : 0;
  const head = g.lv === 'bad' ? (g.dir === 'missing' ? '✗ 这份清单很可能漏算了：' : '✗ 这份清单很可能有大错（有的可能少算、有的重量不可靠）：') : '! 这份清单有疑点：';
  return head + (g.gapKg > 0 ? `按同类厂房常识估，可能少算约 ${t1(g.gapKg)} t（约占现总量 ${pct.toFixed(0)}%），` : '') +
    `原因按影响从大到小列在下面。${g.lv === 'bad' ? '这几条没核对前，总量不要直接用。' : ''}${sk}${fx}`;
}
