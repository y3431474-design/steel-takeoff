// 围护清单导出：第 1 页计算稿（照手稿排，保留算式和依据），第 2 页汇总，后面是范围划分、窗洞口、推算和冲突。
// 公式格子同时写上算好的数，WPS、手机预览不用重算也能看到。
const formula = (f, v, z = '0.00') => ({ t: 'n', f, v, z });
const value = (v, z = '0.00') => ({ t: 'n', v, z });
const widths = a => a.map(wch => ({ wch }));

export function envelopeBook(X, R) {
  const wb = X.utils.book_new(), order = new Map(R.items.map((it, k) => [it[0], k]));
  // 项次先排好：先列我们范围，再列待确认、不在范围
  const SC = { in: '我们范围', ask: '请您分辨', proj: '看项目定', cut: '只算开洞和收边', out: '不在我们范围' }, clsOf = k => { const op = R.options?.find(o => o.key === k); return op ? op.on ? 'in' : 'ask' : R.itemScope[k].cls; };
  const SCOPE = '范围划分', scp = [...R.scope].sort((x, y) => 'in ask proj cut out'.indexOf(x.cls) - 'in ask proj cut out'.indexOf(y.cls) || x.kind.localeCompare(y.kind)), lastS = scp.length + 1;
  const num = new Map(); { let k = 0; for (const cls of ['in', 'ask', 'proj', 'cut', 'out']) { for (const i of R.items.filter(i => clsOf(i[0]) === cls)) num.set(i[0], ++k); if (cls !== 'in') k += new Set(scp.filter(q => q.cls === cls).map(q => q.kind)).size; k += R.others.filter(q => q.cls === cls).length; } }
  const list = R.rows.map((r, i) => ({ ...r, i })).sort((a, b) => order.get(a.key) - order.get(b.key) || a.i - b.i);
  const draft = draftSheet({ title: `${R.name} 围护计算稿`, items: R.items.map(([key, sec, name, unit]) => ({ key, no: num.get(key), sec, name, unit })), rows: list, base: R.base });

  // 第 2 页：汇总。先列我们范围，再列待确认、不在范围；后两类图上有，单独放，不混进我们范围
  const sum = [[`${R.name} 围护工程量汇总`], ['序号', '版块', '分项', '单位', '净量', '含损耗量', '范围', '图上做法', '我们的做法', '备注', '点这里看计算']]; let no = 0;
  for (const cls of ['in', 'ask', 'proj', 'cut', 'out']) {
    const I = R.items.filter(i => clsOf(i[0]) === cls), K = cls === 'in' ? [] : [...new Set(scp.filter(q => q.cls === cls).map(q => q.kind))]; if (cls !== 'in' && !I.length && !K.length && !R.others.some(q => q.cls === cls)) continue;
    if (cls !== 'in') sum.push([cls === 'ask' ? '请您分辨：图上有，是不是我们范围请定，没有计入我们范围' : cls === 'proj' ? '看项目定：窗体、百叶本体单独列项，默认没有计入我们范围' : cls === 'cut' ? '窗洞口、百叶洞口、洞口：只用来算彩板的开洞扣减和收边，已经算在上面的板和收边里，面积不计入' : '不计入：不在我们范围，或方案图没提归谁做的，单独列出']);
    for (const [key, sec, name, unit] of I) {
      const n = sum.length + 1, op = R.options?.find(o => o.key === key), net = R.sum[key], k = R.loss[key], has = R.rows.some(r => r.key === key && r.n);
      const note = R.lack[key] ? '要填或确认后才算：' + R.lack[key].join('、') : [R.remark[key], cls === 'in' ? '' : R.itemScope[key].why].filter(Boolean).join('；') || (has ? '' : key === 'door' && R.scope.some(q => q.kind === '门') ? '图上有，都在下面的“请您分辨”或“不计入”里' : '图上没找到，数量为 0'), off = op && !op.on && op.v != null;
      sum.push([++no, sec, name, unit, off ? value(op.v) : draft.total[key] ? formula(draft.total[key].f, net) : value(net), off ? value(op.v * k) : formula(k === 1 ? `E${n}` : `E${n}*${k}`, net * k), SC[cls], R.mats[key]?.d || '', R.mats[key]?.u || '', note, !off && draft.total[key] ? { t: 's', v: `${DRAFT} ${draft.total[key].at}`, l: { Target: `#'${DRAFT}'!${draft.total[key].at}` } } : '']);
    }
    for (const kind of K) { const n = sum.length + 1, L = scp.filter(q => q.cls === cls && q.kind === kind), c = L.reduce((t, q) => t + q.n, 0); sum.push([++no, '图上另有', `${kind}（${SC[cls]}）`, L[0].unit, formula(`SUMIFS('${SCOPE}'!$H$2:$H$${lastS},'${SCOPE}'!$A$2:$A$${lastS},G${n},'${SCOPE}'!$B$2:$B$${lastS},"${kind}")`, L.reduce((t, q) => t + q.v, 0)), null, SC[cls], [...new Set(L.map(q => q.matD))].join('；'), [...new Set(L.map(q => q.matU))].join('；'), `${c} ${/门|窗|百叶/.test(kind) ? '樘' : '处'}，每一处见“${SCOPE}”页`]); }
    for (const q of R.others.filter(q => q.cls === cls)) sum.push([++no, '图上另有', q.name, q.unit, q.v == null ? '没量出来' : value(q.v), null, q.note && cls === 'out' ? q.note : SC[cls], q.matD, q.matU, (cls === 'in' ? '您选了我们范围；要另外报。' : '') + q.why]);
  }
  const w1 = X.utils.aoa_to_sheet(sum);
  w1['!cols'] = widths([6, 18, 30, 6, 12, 12, 13, 52, 52, 44, 16]);
  w1['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 10 } }];

  // 第 3 页：推算和冲突
  const none = [['没有']], q = [];
  const part = (title, head, body) => { if (q.length) q.push([]); q.push([title]); if (body.length) q.push(head, ...body); else q.push(...none); };
  const ST = R.struct;
  if (ST) part('建筑图和结构图核对', ['项目', '建筑图', '结构图', '结果', '说明'], ST.none ? [['没放结构图', '', '', '没核', '下面的数量只按建筑图算']] : ST.rows.map(r => [r.what, r.a, r.b, r.res, r.why]));
  if (R.options?.length) { part('单独列项（勾选了才计入）', ['项目', '勾没勾', '图上量的数量', '单位', '说明'], R.options.map(o => [o.name, o.on ? '已勾选，计入' : '没勾选，不计入', o.v == null ? '没算出来：缺 ' + o.bad.join('、') : value(o.v), o.unit, o.why]));
    for (const o of R.options) if (o.rows.length) q.push([`${o.name}：怎么算的`], ['部位', '长(m)', '高(m)', '工程量(㎡)', '依据'], ...o.rows.map(r => [r[0], value(r[1], '0.000'), value(r[2], '0.000'), value(r[1] * r[2] * r[3]), r[4]])); }
  part('一、推算项（图上没有直接依据，请确认）', ['项目', '数量', '说明'], R.infer.map(c => [c.what, c.v, c.why]));
  part('二、图纸互相对不上的地方', ['项目', '一处', '另一处', '本清单用的', '为什么', '差多少'], R.conf.map(c => [c.what, c.x, c.y, c.used, c.why, c.diff]));
  if (R.skipped?.length) part('没算的东西（规则要求或图上有，不在本清单里）', ['项目', '图上情况', '说明'], R.skipped);
  part('三、图上没读到、需要填写的参数', ['参数'], R.missing.map(m => [m]));
  part('四、用到的参数', ['参数', '数值', '单位', '出处'], R.notes.map(n => [n.name, n.v, n.unit, n.src]));
  part('五、文字和图形两路核对', ['项目', '第一路', '第二路', '结果'], R.check.map(c => [c.what, c.a, c.b, c.ok ? '一致' : c.one ? '只有一处依据' : '不一致']));
  part('六、算法口径（报价前请看）', ['口径'], R.rules.map(t => [t]));
  const w3 = X.utils.aoa_to_sheet(q);
  w3['!cols'] = widths([38, 30, 30, 24, 40, 14]);

  // 范围划分：每一樘门窗、每一处雨篷和洞口归哪类，为什么
  const w4 = X.utils.aoa_to_sheet([['范围', '类别', '名称', '在哪', '宽(m)', '高(m)', '个数', '面积(㎡)', '为什么这样分', '依据', '图上做法', '我们的做法'], ...scp.map((q, i) => [SC[q.cls], q.kind, q.name, q.where, q.wm != null ? value(q.wm, '0.000') : null, q.hm != null ? value(q.hm, '0.000') : null, q.n, q.wm != null && q.hm != null ? formula(`E${i + 2}*F${i + 2}*G${i + 2}`, q.v) : value(q.v), q.why + (q.pick ? '（人工改过）' : ''), q.src || '', q.matD, q.matU])]);
  w4['!cols'] = widths([13, 8, 18, 40, 9, 9, 8, 11, 60, 60, 40, 40]); w4['!autofilter'] = { ref: `A1:L${lastS}` };

  // 窗洞口：每一种多大、扣没扣、扣多少、收边多少、为什么
  const HO = ['要核对', '待填', '扣了', '按规则不扣', '不用扣'], ho = R.scope.filter(q => q.cut).sort((x, y) => HO.indexOf(x.res) - HO.indexOf(y.res)), hl = ho.length + 1, KS = [['outer', 'H'], ['wool', 'I'], ['inner', 'J'], ['oTrim', 'K'], ['nTrim', 'L']];
  const w5 = X.utils.aoa_to_sheet([['名称', '在哪', '宽(m)', '高(m)', '单樘面积(㎡)', '个数', '扣不扣', '扣外板(㎡)', '扣保温棉(㎡)', '扣内板(㎡)', '外板收边(m)', '内板收边(m)', '为什么'], ...ho.map((q, i) => [q.name, q.where, value(q.wm, '0.000'), value(q.hm, '0.000'), formula(`C${i + 2}*D${i + 2}`, q.wm * q.hm), q.n, q.res, ...KS.map(([k]) => value(q.cut[k])), q.why]), ...(ho.length ? [['合计（已经在计算稿里，不另外计入）', '', null, null, null, { t: 'n', f: `SUM(F2:F${hl})`, v: ho.reduce((t, q) => t + q.n, 0) }, '', ...KS.map(([k, c]) => formula(`SUM(${c}2:${c}${hl})`, ho.reduce((t, q) => t + q.cut[k], 0))), '']] : [])]);
  w5['!cols'] = widths([20, 34, 9, 9, 12, 8, 12, 12, 13, 12, 12, 12, 90]); w5['!autofilter'] = { ref: `A1:M${hl}` };

  const w0 = {}, AD = (r, c) => X.utils.encode_cell({ r, c }), dress = (w, f) => { const g = X.utils.decode_range(w['!ref']); for (let y = 0; y <= g.e.r; y++) for (let x = 0; x <= g.e.c; x++) { const q = f(y, x, w[AD(y, x)]); if (!q) continue; const c = w[AD(y, x)] ||= { t: 's', v: '' }; c.z = MARK(q, typeof c.v === 'number' ? c.z || 'General' : '@'); } };
  for (const c of draft.cells) w0[AD(c.r - 1, c.c - 1)] = { ...(typeof c.v === 'number' ? { t: 'n', v: c.v } : { t: 's', v: String(c.v) }), ...(c.f ? { f: c.f } : {}), z: MARK(c.s, typeof c.v === 'number' ? c.z : '@') };
  w0['!ref'] = `A1:${AD(draft.end, draft.last - 1)}`; w0['!merges'] = draft.merges.map(([a, b, c, d]) => ({ s: { r: a - 1, c: b - 1 }, e: { r: c - 1, c: d - 1 } })); w0['!cols'] = widths(draft.widths); w0['!rows'] = Array.from({ length: draft.end }, (_, i) => draft.heights[i + 1] ? { hpt: draft.heights[i + 1] } : { hpt: 16 });
  // 其他几页也加上边框、表头底色
  dress(w1, (y, x, c) => y === 0 ? 't' : y === 1 ? 'h' : c && x === 10 && c.l ? 'l' : typeof sum[y]?.[0] === 'string' ? (x === 0 ? 'k' : null) : x < 7 && x !== 2 ? 'n' : 'm');
  dress(w4, y => y ? 'm' : 'h'); if (ho.length) dress(w5, y => y ? 'm' : 'h');
  X.utils.book_append_sheet(wb, w0, DRAFT);
  X.utils.book_append_sheet(wb, w1, '围护汇总');
  X.utils.book_append_sheet(wb, w4, SCOPE);
  if (ho.length) X.utils.book_append_sheet(wb, w5, '窗洞口');
  X.utils.book_append_sheet(wb, w3, '推算和冲突');
  return wb;
}

// 表格库免费版不写底色和边框：先把样式名记在数字格式里，写出文件以后再换成真的字体、底色、边框，顺便冻结表头、设好打印
const MARK = (s, z) => `${z}"§${s}"`, NOZ = '&quot;§';
export function envelopeBytes(X, R) {
  const wb = envelopeBook(X, R), raw = X.write(wb, { type: 'array', bookType: 'xlsx' }), zip = X.CFB.read(new Uint8Array(raw), { type: 'array' }), at = n => zip.FileIndex[zip.FullPaths.findIndex(p => p.endsWith(n))], text = f => new TextDecoder().decode(new Uint8Array(f.content)), save = (f, t) => { f.content = new TextEncoder().encode(t); f.size = f.content.length; };
  const st = at('xl/styles.xml'); let t = text(st); const names = Object.keys(STYLES), fills = [...new Set(names.map(n => STYLES[n][3]).filter(Boolean))], code = new Map();
  t = t.replace(/<numFmt [^>]*?numFmtId="(\d+)"[^>]*?formatCode="([^"]*)"[^>]*?\/>|<numFmt [^>]*?formatCode="([^"]*)"[^>]*?numFmtId="(\d+)"[^>]*?\/>/g, (m, a, b, c, d) => { const id = a || d, f = b ?? c, k = f.indexOf(NOZ); if (k < 0) return m; code.set(id, names.indexOf(f.slice(k + NOZ.length, -6))); return m.replace(f, f.slice(0, k)).replace(`numFmtId="${id}"`, `numFmtId="${+id + 200}"`); }); // 编号挪到 200 以后，不和表格软件自带的撞
  t = t.replace(/<fonts[\s\S]*?<\/fonts>/, `<fonts count="${names.length + 1}"><font><sz val="11"/><name val="宋体"/></font>${names.map(n => { const [z, b, c] = STYLES[n]; return `<font>${b ? '<b/>' : ''}${n === 'l' ? '<u/>' : ''}<sz val="${z}"/>${c ? `<color rgb="FF${c}"/>` : ''}<name val="宋体"/></font>`; }).join('')}</fonts>`);
  t = t.replace(/<fills[\s\S]*?<\/fills>/, `<fills count="${fills.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${fills.map(c => `<fill><patternFill patternType="solid"><fgColor rgb="FF${c}"/><bgColor indexed="64"/></patternFill></fill>`).join('')}</fills>`);
  const side = ['left', 'right', 'top', 'bottom'].map(n => `<${n} style="thin"><color rgb="FF808080"/></${n}>`).join(''); t = t.replace(/<borders[\s\S]*?<\/borders>/, `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${side}<diagonal/></border></borders>`);
  t = t.replace(/<cellXfs[\s\S]*?<\/cellXfs>/, m => m.replace(/<xf [^>]*?numFmtId="(\d+)"[^>]*?\/>/g, (q, id) => { if (!code.has(id)) return q; const i = code.get(id), [, , , f, al, b] = STYLES[names[i]]; return `<xf numFmtId="${+id + 200}" fontId="${i + 1}" fillId="${f ? fills.indexOf(f) + 2 : 0}" borderId="${b}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="${al}" vertical="center"${names[i] === 'k' ? '' : ' wrapText="1"'}/></xf>`; }));
  save(st, t);
  wb.SheetNames.forEach((_, i) => { const [c, x, y] = [['C3', 2, 2], ['A3', 0, 2]][i] || ['A2', 0, 1]; const f = at(`xl/worksheets/sheet${i + 1}.xml`); let q = text(f); const pane = `<pane ${x ? `xSplit="${x}" ` : ''}ySplit="${y}" topLeftCell="${c}" activePane="${x ? 'bottomRight' : 'bottomLeft'}" state="frozen"/>`; q = q.replace(/<sheetViews>[\s\S]*?<\/sheetViews>/, `<sheetViews><sheetView ${i ? '' : 'tabSelected="1" '}zoomScale="85" workbookViewId="0">${pane}</sheetView></sheetViews>`);
    q = /<sheetPr/.test(q) ? q : q.replace(/<dimension/, '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension'); q = q.replace(/(<pageMargins[^>]*\/>)/, '$1<pageSetup paperSize="8" orientation="landscape" fitToHeight="0"/>'); if (!/<pageSetup /.test(q)) q = q.replace(/(<ignoredErrors|<\/worksheet>)/, '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="8" orientation="landscape" fitToHeight="0"/>$1'); save(f, q); });
  return new Uint8Array(X.CFB.write(zip, { type: 'array', fileType: 'zip', compression: true }));
}

// ==== 计算稿：照手稿的样子排。先是基础数据，再按位置一块一块列，每块写项目、相应轴线位置、长、宽、数量、各种材料的算式 ====
// 输入 D：{ title, items:[{ key, no, sec, name, unit }], rows:[{ key, where, a, b, n, src, ax }], base:{…} }；输出格子、合并、行高和每一项合计在哪几格
export const DRAFT = '计算稿';
const COL = c => { let s = ''; for (; c > 0; c = (c - 1 - (c - 1) % 26) / 26) s = String.fromCharCode(65 + (c - 1) % 26) + s; return s; };
const colNo = s => [...s].reduce((t, c) => t * 26 + c.charCodeAt(0) - 64, 0);
export const STYLES = { // 字号、粗体、字色、底色、对齐、边框
  t: [16, 1, '0000FF', 'BFBFBF', 'center', 0], h: [11, 1, '', 'EDEDED', 'center', 1], i: [10, 0, 'C00000', '', 'center', 1], b: [11, 1, '', '', 'center', 1], p: [10, 0, '', '', 'left', 1],
  n: [11, 0, '', '', 'center', 1], g: [11, 0, '', 'E2EFDA', 'center', 1], s: [9, 0, '595959', '', 'center', 1], r: [11, 1, 'FF0000', '', 'center', 0], m: [10, 0, '', '', 'left', 1], k: [11, 1, 'C00000', '', 'left', 0], c: [11, 0, '', '', 'left', 1], l: [11, 0, '0563C1', '', 'left', 1] };
const eq = (a, b) => a != null && b != null && Math.abs(a - b) < 1e-7, r4 = x => Math.round((x + Number.EPSILON) * 1e4) / 1e4, trimN = x => String(+x.toFixed(6));
const WALL = /（([^（）]+?)-([^（）]+?)）轴墙体（([^（）]+?轴)）/, AXN = '(?:\\d+\\/)?(?:\\d+|[A-Z]{1,2})', HOLE = '(?:风机洞/百叶|风机洞|防雨百叶|洞口|百叶|留洞)';
const CODE1 = new RegExp(`(?:[A-Za-z\\u4e00-\\u9fa5]*(?:C|M|DK)[A-Z\\u4e00-\\u9fa5]?\\d{4}[A-Za-z\\d/]*)|\\d+(?:\\.\\d+)?×\\d+(?:\\.\\d+)?m? ?${HOLE}|${HOLE} ?\\d+(?:\\.\\d+)?×\\d+(?:\\.\\d+)?|\\d{3,}×\\d{3,}`);
const short = s => s.replace(/（.*?）/g, '');
const catOf = ({ name, unit }) => { const m = unit !== '㎡';
  if (/(?:门窗|洞口).*收边/.test(name) && !/天窗|气楼|采光|风机|屋面/.test(name)) return 'open'; if (/雨[棚篷]/.test(name)) return 'can'; if (/^门/.test(name) && !m) return 'door';
  if (/天沟|雨水|落水|爬梯/.test(name)) return 'drain'; if (/楼板|楼承板|边模/.test(name) && !/收边/.test(name)) return 'deck'; if (/隔墙/.test(name)) return m ? 'partT' : 'part';
  if (/屋面|采光板|天窗|气楼|屋脊|风机/.test(name)) return m ? 'roofT' : 'roof'; if (/墙|内板|外板|色带/.test(name)) return m ? 'wallT' : 'wall'; return m ? 'miscT' : 'misc'; };

export function draftSheet(D) {
  const cells = new Map(), merges = [], heights = {}, T = {}, N = {}, B = D.base || {}, it = new Map(D.items.map(i => [i.key, { ...i, cat: catOf(i) }]));
  const rows = D.rows.filter(q => q.n && it.has(q.key)).map(q => ({ ...q, it: it.get(q.key), cat: it.get(q.key).cat })), of = (...c) => rows.filter(q => c.includes(q.cat)), cols = L => D.items.filter(i => L.some(q => q.key === i.key)).map(i => it.get(i.key));
  const nWall = cols(of('wall')).length, LAST = Math.max(15, 7 + Math.max(cols(of('roof')).length, cols(of('can')).length, cols(of('deck')).length, nWall, cols(of('wallT')).length - 4)), W = c => c === 1 ? 26 : c === 2 ? 34 : c === LAST ? 34 : c < 6 ? 12 : 13;
  let r = 1;
  const A = (c, q = r) => COL(c) + q, put = (c, v, s = 'n', z = '0.00', q = r) => { if (typeof v === 'string' && v[0] === '=') v = '=' + v.slice(1).replace(/\{(.+?)\}/g, (_, k) => N[k]); cells.set(A(c, q), { r: q, c, v: v ?? '', s, z }); };
  const lines = (t, w) => String(t ?? '').split('\n').reduce((n, p) => { let k = 0; for (const c of p) k += c.charCodeAt(0) > 127 ? 2 : 1; return n + Math.max(1, Math.ceil(k / Math.max(1, Math.floor(w * 1.04)))); }, 0), wOf = (a, b) => { let t = 0; for (let c = a; c <= b; c++) t += W(c); return t; };
  const span = (c0, v, s, q = r) => { for (let c = c0; c <= LAST; c++) put(c, c === c0 ? v : '', s, '@', q); if (c0 < LAST) merges.push([q, c0, q, LAST]); };
  const fit = (nm, pos, nt, c0) => { heights[r] = Math.max(18, 14.5 * Math.max(lines(pos, W(2)), lines(nt, wOf(c0, LAST)), lines(nm, W(1) * .85))); };
  const title = t => { span(1, t, 't'); heights[r] = 24; r++; }, uniq = L => { const o = [...new Set(L.filter(Boolean).flatMap(t => t.split('；')))]; return (o.length > 1 ? o.filter(t => !/^同上/.test(t)) : o).join('；'); };
  const head = (names, its) => { names.forEach((h, i) => put(i + 1, h, 'h', '@')); span(names.length + 1, '数据从哪来、备注', 'h'); heights[r] = Math.max(34, 15 * Math.max(...names.map((h, i) => lines(h, W(i + 1) * .8)))); r++; if (its) { names.forEach((_, i) => put(i + 1, its[i + 1] ? '项次 ' + its[i + 1].no : i ? '' : '对应汇总', 'i', '@')); span(names.length + 1, '', 'm'); r++; } };
  const got = (k, ...a) => (T[k] ||= []).push(...a), unitH = i => `${short(i.name)}\n(${i.unit})`;

  // ---- 基础数据 ----
  title(D.title); title('基础数据');
  const baseRow = L => { L = L.filter(q => q[2] != null && q[2] !== ''); if (L.length < 3) return; L.forEach(([h, k, v, s, z], i) => { put(i + 1, h, 'h', '@'); put(i + 1, v, k ? (String(v)[0] === '=' ? 'n' : 'g') : 'b', z || '0.00##', r + 1); put(i + 1, s || '', 's', '@', r + 2); if (k) N[k] = `$${COL(i + 1)}$${r + 1}`; }); heights[r] = 34; heights[r + 1] = 22; heights[r + 2] = Math.max(38, 12.5 * Math.max(...L.map((q, i) => lines(q[3], W(i + 1) * .9)))); r += 4; };
  const S = B.src || {}, P9 = [...(B.paras || [])].sort((a, b) => a - b), R0 = r + 1, c1 = [['名称', '', B.name || '主厂房', '数据从哪来'], ['相应轴线位置', '', B.nx && B.ny ? `${B.nx} / ${B.ny}` : null, '']]; let c0 = 2;
  const push = (h, k, v, s, z) => { if (v == null) return null; c1.push([h, k, v, s, z]); return `${COL(c1.length)}${R0}`; };
  const qL = push('轴线长', '轴线长', B.axL, '平面图轴线尺寸'), qW = push('轴线宽', '轴线宽', B.axW, '平面图轴线尺寸'), qP = push('墙檩外扩', '墙檩外扩', B.pl || null, S.pl || '两边各加一道墙檩');
  const len = (h, k, v, q) => push(h, k, q && qP && eq(v, (k === '长' ? B.axL : B.axW) + 2 * B.pl) ? `=${q}+${qP}*2` : v, q && qP ? '轴线长加两边墙檩' : S.L || '平面图'); const qLen = len('长度', '长', B.L, qL), qWid = len('宽度', '宽', B.W, qW);
  const qE = push('檐口标高', '檐口', B.eave, S.eave), qS = push('屋面坡度', '坡度', B.slope, S.slope, '0.0#%'), half = B.span ? (eq(B.span, B.W) ? [qWid, B.W] : eq(B.span, B.L) ? [qLen, B.L] : null) : null, ridge = qE && qS && half ? B.eave + B.slope * half[1] / 2 : null;
  if (ridge != null) push('屋脊标高（算出来的）', '屋脊', `=${qE}+${qS}*${half[0]}/2`, '檐口加坡度乘半宽' + (B.ridge != null && Math.abs(B.ridge - ridge) > 5e-3 ? `；立面图标 ${B.ridge}` : ''));
  P9.forEach((p, i) => push('女儿墙标高' + (P9.length > 1 ? `（${i + 1}）` : ''), '女' + i, p, S.para)); push('砖墙高度', '砖墙', B.brick, S.brick); push('室外地坪标高', '地坪', B.ground, S.ground + '；有的墙面地坪不一样，那里直接写数'); baseRow(c1);
  baseRow([['名称', '', '其他', '数据从哪来'], ['相应轴线位置', '', '全厂', ''], ['雨水管另加长度', '管加', .5, '报价部计算规则'], ['外板有效宽', '外宽', B.outMod, S.outMod], ['内板有效宽', '内宽', B.inMod, S.inMod], ['色带高度', '色带', B.band, S.band]]);
  put(1, `绿底的是从图上读来的数，改这里，下面用到它的算式会跟着变；直接写数的格子不会跟着变，要自己改。点开格子能看到是算式还是数。红字“项次”就是“围护汇总”页的序号。`, 'k', '@'); r += 2;
  // 一个数能对上基础数据的，写成算式；对不上的照写数
  const Q = []; const addQ = (kind, f, v) => { if (v != null && [...f.matchAll(/\{(.+?)\}/g)].every(m => N[m[1]])) Q.push([kind, f, v]); };
  addQ('L', '{长}', B.L); addQ('L', '{宽}', B.W); if (!eq(B.axL, B.L)) { addQ('L', '{轴线长}', B.axL); addQ('L', '{轴线宽}', B.axW); }
  if (B.eave != null) { const br = B.brick ?? NaN; addQ('H', '{檐口}-{砖墙}', B.eave - br); P9.forEach((p, i) => { addQ('H', `{女${i}}-{砖墙}`, p - br); addQ('E', `{女${i}}-{檐口}`, p - B.eave); P9.forEach((p2, j) => { if (j < i) addQ('E', `{女${i}}-{女${j}}`, p - p2); }); }); if (ridge != null) { addQ('H', '({檐口}+{屋脊})/2-{砖墙}', (B.eave + ridge) / 2 - br); addQ('H', '({檐口}+{屋脊})/2', (B.eave + ridge) / 2); } if (B.ground != null) addQ('G', '{檐口}-{地坪}+{管加}', B.eave - B.ground + .5); }
  addQ('H', '{色带}', B.band);
  const X = (v, k, o) => { if (v == null || !k) return null ?? v; if (k.includes('L') && o && N.宽 && eq(v, B.W) && /\d轴$/.test(o)) return '={宽}'; for (const [t, f, q] of Q) if (k.includes(t) && eq(v, q)) return '=' + f; for (const [t, f, q] of Q) if (k.includes(t) && f.length > 5 && eq(v, r4(q))) return `=ROUND(${f},4)`; return v; };

  // ---- 位置、名称 ----
  const posOf = q => pos0(q).replace(/，\s*(?=（)/g, '').replace(/[ ，]+$/, ''), pos0 = q => { const w = q.where.replace(/^扣 ?/, '').replace(/离檐口 /, '水平方向离檐口 ').replace(q.open ? /，地面到砖墙高度/ : /$^/, ''), m = w.match(WALL); if (q.ax) { const t = (m ? w.replace(WALL, '') : w).replace(CODE1, '').replace(/^[ ，]+/, ''), t2 = t.replace(new RegExp(`^${AXN}轴(?:、${AXN}轴)*(?:外墙门上|外)?[，、]?|^${AXN}-${AXN}轴 ?`), ''); return q.ax + (t2 && !/^(屋面|屋脊|外|屋脊 \d+-\d+轴)$/.test(t2) ? '，' + t2 : ''); } if (m) { const t = w.replace(WALL, '').replace(/ +/g, ' ').replace(/^[ ，]+/, ''); return `${m[3]} / ${m[1]}-${m[2]}轴${t ? '，' + t : ''}`; } if (w === '整个屋面' && B.nx) return `${B.nx} / ${B.ny}，整个屋面`; return /^(屋面|)$/.test(w) ? '全屋面' : w.replace(/^(\S+)-\1 交 (\S+) 轴/, '$1轴附近，沿 $2 轴').replace(/^(\S+-\S+) 交 (\S+) 轴/, '$2轴 / $1轴'); };
  const wallOf = q => { const w = q.where.replace(/^扣 ?/, ''), m = w.match(WALL); if (m) return [m[3], `${m[1]}-${m[2]}轴墙体（${m[3]}）`]; const x = w.match(new RegExp(`(?:^|\\s)(${AXN}轴)(?![+/、\\d])`)); if (x && (x.index === 0 || q.open)) return [x[1], `${x[1]}墙体`]; const y = w.match(/(?:^|\s)([^\s（）]{2,10}（[^）]*轴外?）)/); return y ? [y[1], y[1] + '墙体'] : ['', '跨几面墙的合并项']; };
  for (const q of rows) { q.open = q.cat === 'open' || (q.cat === 'wall' && q.n < 0 && CODE1.test(q.where)); q.w = wallOf(q); }
  // 同一处、同样大小的几种材料并成一行，每种材料占一列；同一种材料不会并进同一格，所以不会丢行
  const group = (L, keyOf) => { const G = []; for (const q of L) { const k = keyOf(q), g = G.find(g => g.k === k && !g.L.some(o => o.key === q.key)); if (g) g.L.push(q); else G.push({ k, L: [q] }); } return G; };
  const areaTab = (its, G, label = '合计', kd = '') => { head(['项目名称', '相应轴线位置', '长度(m)', '宽/高度(m)', '数量', '投影面积(㎡)', ...its.map(unitH)], Object.fromEntries(its.map((i, k) => [k + 7, i]))); const q0 = r, at = [];
    for (const g of G) { const q = g.L.find(q => q.n > 0) || g.L[0], n = q.n, nt = uniq(g.L.map(o => o.src)), ps = posOf(q), lenOnly = q.it.unit !== '㎡'; put(1, g.name, 'b', '@'); put(2, ps, 'p', '@'); const two = q.a != null && q.b != null; put(3, two || lenOnly ? X(q.a, kd.includes('L') ? 'L' : '', q.w[0]) : '', 'n', '0.00##'); put(4, two ? kd === 'L' && N.宽 && eq(q.b, B.W) ? '={宽}' : X(q.b, kd) : '', 'n', '0.00##'); put(5, n, 'n', '0'); put(6, lenOnly ? '' : two ? `=C${r}*D${r}*E${r}` : q.a != null ? `=${trimN(q.a)}*E${r}` : `=E${r}`); its.forEach((_, k) => put(7 + k, ''));
      for (const o of g.L) { const c = 7 + its.findIndex(i => i.key === o.key); put(c, o.f ? o.f.replace(/#/g, r) : lenOnly ? (o.a != null ? `=C${r}*E${r}` : `=E${r}`) : o.n === n ? `=F${r}` : `=-F${r}`); } span(7 + its.length, nt, 'm'); fit(g.name, ps, nt, 7 + its.length); at.push([r, g]); r++; }
    put(6, label, 'r', '@'); const tot = {}; its.forEach((i, k) => { put(7 + k, `=SUM(${A(7 + k, q0)}:${A(7 + k, r - 1)})`, 'r'); if (G.some(g => g.L.some(o => o.key === i.key))) tot[i.key] = A(7 + k); else put(7 + k, '', 'r'); }); r += 2; return { tot, at }; };
  const trimTab = (L, h = '收边名称', fx = () => null) => { head([h, '相应轴线位置', '单个长度(m)', '数量', L.some(q => q.it.unit !== 'm') ? '总长度(m)/个数' : '总长度(m)', '对应汇总']); const o = {}; for (const q of L) { const ps = posOf(q), nm = (q.n < 0 ? '扣减，' : '') + short(q.it.name), f = fx(q) || {}; put(1, nm, 'b', '@'); put(2, ps, 'p', '@'); put(3, f.a || X(q.a, q.cat === 'drain' ? 'LG' : q.cat === 'roofT' ? 'L' : q.cat !== 'wallT' ? '' : /端部/.test(q.it.name) ? 'E' : 'LH', q.w[0] || (/^\d+-\d+轴/.test(q.where) ? '1轴' : '')), 'n', '0.00##'); put(4, f.n || q.n, 'n', '0'); put(5, q.a != null ? `=C${r}*D${r}` : `=D${r}`); put(6, '项次 ' + q.it.no, 'i', '@'); span(7, q.src || '', 'm'); fit(nm, ps, q.src, 7); (o[q.key] ||= []).push(A(5)); r++; } r++; return o; };
  const gotAll = o => { for (const [k, v] of Object.entries(o)) got(k, ...[v].flat()); }, dims = q => [q.a, q.b, Math.abs(q.n)].join('|');

  // ---- 屋面 ----
  let roofAt = []; const RL = of('roof'); if (RL.length) { title('屋面系统'); const G = group(RL, dims); for (const g of G) { const o = g.L.filter(q => q.n > 0), n0 = o.find(q => !/屋面(板|保温棉)/.test(q.it.name)) || o[0]; g.name = !o.length ? '扣减' : /屋面(板|保温棉)/.test(n0.it.name) ? '屋面投影面积' : short(n0.it.name); } const t = areaTab(cols(RL), G, '合计', 'L'); gotAll(t.tot); roofAt = t.at; }
  if (of('roofT').length) { title('屋面收边'); const word = s => s.match(/采光板|天窗|气楼|风机/)?.[0]; gotAll(trimTab(of('roofT'), '收边名称', q => { const w = word(q.it.name); if (w) { const x = roofAt.find(([, g]) => word(g.name) === w && g.L.some(o => o.b != null && eq(2 * (o.a + o.b), q.a) && Math.abs(o.n) === q.n)); return x ? { a: `=(C${x[0]}+D${x[0]})*2`, n: `=E${x[0]}` } : null; } if (/屋脊/.test(q.it.name)) { const V = roofAt.filter(([, g]) => word(g.name) === '气楼'), s = V.reduce((t, [, g]) => t + g.L[0].a * Math.abs(g.L[0].n), 0); for (const [k, v] of [['{长}', B.L], ['{宽}', B.W]]) if (V.length && N[k.slice(1, -1)] && eq(v - s, q.a)) return { a: `=${k}` + V.map(([z]) => `-C${z}*E${z}`).join('') }; } return null; })); }
  if (of('drain').length) { title('排水系统及配件'); gotAll(trimTab(of('drain'), '名称')); }

  // ---- 楼板、雨棚：面积一行，周长、天沟、落水管这些能对上同一块的，跟在同一行 ----
  const attach = (L, same) => { const G = L.filter(q => q.it.unit === '㎡').length ? group(L.filter(q => q.it.unit === '㎡'), q => q.where + '|' + dims(q)) : []; for (const g of G) g.main = g.L.length; for (const q of L.filter(q => q.it.unit !== '㎡')) { const C = G.filter(g => g.main && g.L[0].n > 0 && !g.L.some(o => o.key === q.key) && same(q, g.L[0])), fs = g => { const { a, b, n } = g.L[0]; if (q.a == null || b == null) return null; const e = q.n === n ? 'E#' : trimN(q.n); return eq(q.a, 2 * (a + b)) ? `=(C#+D#)*2*${e}` : eq(q.a, a + 2 * b) ? `=(C#+D#*2)*${e}` : eq(q.a, a) ? `=C#*${e}` : null; };
      const g = C.find(fs) || (C.length === 1 ? C[0] : null); if (g) g.L.push({ ...q, f: fs(g) || (q.a != null ? `=${trimN(q.a)}*${trimN(q.n)}` : `=${trimN(q.n)}`) }); else G.push({ L: [q] }); } return G; };
  const seg = s => s.split(/[，（]/)[0].trim(), lead = s => s.match(new RegExp(`^${AXN}轴(?:、${AXN}轴)*`))?.[0] || seg(s);
  if (of('deck').length) { title('楼层建筑面积'); const bare = q => seg(q.where).replace(/ *四边| *外圈/g, '').replace(new RegExp(`^${AXN}-${AXN}轴 ?`), ''); const G = attach(of('deck'), (q, g) => bare(q) === bare(g)); for (const g of G) { const q = g.L[0], s = q.where.split('，')[0]; g.name = q.n < 0 ? '扣减' : q.ax && /^[\u4e00-\u9fa5]+\d*$/.test(s) ? s : short(q.it.name); } gotAll(areaTab(cols(of('deck')), G).tot); }
  if (of('can').length) { title('雨棚系统'); const big = q => !/门上|钢雨篷/.test(q.where), G = attach(of('can'), (q, g) => big(q) === big(g) && lead(q.where) === lead(g.where) && (!q.ax || q.ax === g.ax)); for (const g of G) g.name = g.main ? (g.L.some(q => /卸货/.test(q.it.name)) ? '卸货雨棚' : /玻璃/.test(g.L[0].it.name) ? '玻璃雨棚' : '小雨棚') : short(g.L[0].it.name); gotAll(areaTab(cols(of('can')), G).tot); }

  // ---- 墙面：先留两张汇总，再一面墙一块 ----
  const WL = rows.filter(q => q.cat === 'wall' && !q.open), TL = of('wallT'), OP = rows.filter(q => q.open), ids = new Map(); for (const q of [...WL, ...TL]) { const [id, nm] = q.w; if (!ids.has(id) || /轴墙体（/.test(nm)) ids.set(id, nm); } if (ids.has('')) { const x = ids.get(''); ids.delete(''); ids.set('', x); }
  const wi = cols([...WL, ...OP.filter(q => q.cat === 'wall')]), ti = cols(TL), at = {}; if (wi.length) { title('墙面板系统（汇总）'); at.w = r; r += 2 + ids.size + (OP.some(q => q.cat === 'wall') ? 1 : 0) + 2; } if (ti.length) { title('墙面收边（汇总）'); at.t = r; r += 2 + ids.size + 2; }
  const wT = new Map(); for (const [id, nm] of ids) { title(nm); const a = WL.filter(q => q.w[0] === id), t = TL.filter(q => q.w[0] === id), o = {}; if (a.length) { const G = group(a, q => q.where + '|' + [q.a, q.b, q.n].join('|')); for (const g of G) { const K = g.L.map(q => short(q.it.name)), main = K.some(k => /外墙板/.test(k)) ? '外墙' : K.join('、'); g.name = (g.L[0].n < 0 ? '扣减，' : '') + main; } o.a = areaTab(wi, G, '总数', 'LH').tot; } if (t.length) o.t = trimTab(t); wT.set(id, o); }

  // ---- 内隔墙 ----
  const PL = of('part'); if (PL.length) { title('内隔墙墙体'); const G = group(PL, q => q.where + '|' + dims(q)); for (const g of G) g.name = g.L[0].n < 0 ? '扣门窗洞口' : short(g.L[0].it.name); gotAll(areaTab(cols(PL), G, '总数').tot); } if (of('partT').length) { if (!PL.length) title('内隔墙墙体'); gotAll(trimTab(of('partT'))); }

  // ---- 门窗统计表 ----
  const opT = {}; if (OP.length) { const slot = q => q.cat === 'open' ? (/内/.test(q.it.name) ? 'n' : 'o') : /棉/.test(q.it.name) ? 'w' : /内板/.test(q.it.name) ? 'i' : 'u', byS = {}; for (const q of OP) byS[q.s = slot(q)] ||= q.it;
    const clean = q => { const w = q.where.replace(/^扣 ?/, ''), c = w.match(CODE1)?.[0] || ''; return [q.w[0], c.replace(/ /g, ''), w.replace(WALL, '').replace(c, '').replace(/，(?:每樘 ?)?\d+ 块板[宽高]/, '').replace(/，两侧.*$|四边/g, '').replace(/（(?!窗台)[^）]*）/g, '').replace(new RegExp(`${AXN}轴`), '').replace(/[ ，]/g, '')].join('|'); };
    const G = group(OP, clean); for (const g of G) { g.code = g.k.split('|')[1] || seg(g.L[0].where); const m = g.code.match(/(\d+(?:\.\d+)?)×(\d+(?:\.\d+)?)/), z = g.code.match(/(\d\d)(\d\d)/), u = m && +m[1] > 50 ? 1000 : 1; [g.W, g.H] = m ? [m[1] / u, m[2] / u] : z ? [z[1] / 10, z[2] / 10] : [null, null]; g.kind = m || !/[CM]/.test(g.code) ? '洞口、百叶' : /M/.test(g.code) ? '门' : '窗'; }
    title('门窗统计表（彩板上的门窗洞口）'); head(['墙体', '相应轴线位置', '型号', '长度(m)', '高度(m)', '数量', '总面积(㎡)', '应扣高度(m)', '外板应扣(㎡)', '保温棉应扣(㎡)', '内板应扣(㎡)', '外板收边(m)', '内板收边(m)'], { 9: byS.u, 10: byS.w, 11: byS.i, 12: byS.o, 13: byS.n });
    const C = { u: 9, w: 10, i: 11, o: 12, n: 13 }, mod = { u: ['外宽', B.outMod], i: ['内宽', B.inMod] };
    for (const kind of ['窗', '门', '洞口、百叶']) { const K = G.filter(g => g.kind === kind); if (!K.length) continue; const q0 = r; for (const g of K) { const q = g.L[0], n = Math.max(...g.L.map(o => Math.abs(o.n))), cut = g.L.find(o => o.b != null), nt = uniq(g.L.map(o => o.src)), ps = posOf(q).replace(CODE1, '').replace(/，(?:每樘 ?)?\d+ 块板[宽高]/, '').replace(/，两侧.*$/, '').replace(/ +/g, ' ').replace(/^[ ，]+|[ ，]+$/g, '') || '几面墙上合计', nm = !q.w[0] ? '各面墙' : ids.get(q.w[0])?.split('（')[0] || q.w[1];
        put(1, nm, 'b', '@'); put(2, ps, 'p', '@'); put(3, g.code, 'n', '@'); put(4, g.W ?? '', 'n', '0.00##'); put(5, g.H ?? '', 'n', '0.00##'); put(6, n, 'n', '0'); put(7, g.W ? `=D${r}*E${r}*F${r}` : ''); put(8, !cut ? '' : eq(cut.b, g.H) ? `=E${r}` : N.砖墙 && eq(cut.b, g.H - B.brick) ? `=E${r}-{砖墙}` : cut.b, 'n', '0.00##'); for (let c = 9; c <= 13; c++) put(c, '');
        for (const o of g.L) { const a = Math.abs(o.n) === n ? `F${r}` : trimN(Math.abs(o.n)); let f; if (o.cat === 'open') f = eq(o.a, 2 * (g.W + g.H)) ? `(D${r}+E${r})*2` : eq(o.a, g.W + 2 * g.H) ? `(D${r}+E${r}*2)` : trimN(o.a); else { const [k, m] = mod[o.s] || [], x = m && N[k] ? o.a / m : 0, c = Math.round(x); f = (c > 0 && Math.abs(c * m - o.a) < 1e-7 ? `${c}*{${k}}` : eq(o.a, g.W) ? `D${r}` : trimN(o.a)) + '*' + (eq(o.b, cut.b) ? `H${r}` : trimN(o.b)); } put(C[o.s], `=${f}*${a}`); }
        span(14, nt, 'm'); fit(nm, ps, nt, 14); heights[r] = Math.max(heights[r], 15 * lines(g.code, W(3))); r++; }
      put(3, kind + '合计', 'r', '@'); for (const c of [6, 7, 9, 10, 11, 12, 13]) put(c, `=SUM(${A(c, q0)}:${A(c, r - 1)})`, 'r', c === 6 ? '0' : '0.00'); for (const [s, c] of Object.entries(C)) if (K.some(g => g.L.some(o => o.s === s))) (opT[s] ||= []).push(A(c)); r += 2; }
    for (const s of ['o', 'n']) if (byS[s] && opT[s]) got(byS[s].key, ...opT[s]);
    put(1, '外板、内板按“扣几块板的宽度”扣，保温棉按实际宽度扣；“应扣高度”是落在彩板上的高度。应扣三列空着的，是不到 2.5㎡ 按规则不扣，或那里本来没有这种材料；收边照算。', 'k', '@'); r += 2; opT.by = byS; }
  if (of('door').length) { title('门本体'); const L = of('door'), G = group(L, q => q.where + '|' + dims(q)); for (const g of G) g.name = g.L[0].where.match(CODE1)?.[0] || '门'; gotAll(areaTab(cols(L), G).tot); }
  if (of('misc', 'miscT').length) { title('其他'); if (of('misc').length) { const G = group(of('misc'), q => q.where + '|' + dims(q)); for (const g of G) g.name = short(g.L[0].it.name); gotAll(areaTab(cols(of('misc')), G).tot); } if (of('miscT').length) gotAll(trimTab(of('miscT'), '名称')); }
  const END = r;

  // ---- 回填两张墙面汇总 ----
  const name2 = nm => { const i = nm.indexOf('（'); return i < 0 ? [nm, ''] : [nm.slice(0, i), nm.slice(i + 1).replace(/）(墙体)?$/, '')]; };
  if (at.w) { r = at.w; head(['项目名称', '相应轴线位置', '', '', '', '', ...wi.map(unitH)], Object.fromEntries(wi.map((i, k) => [k + 7, i]))); const q0 = r; for (const [id, nm] of ids) { const [a, b] = name2(nm); put(1, a, 'b', '@'); put(2, b || id, 'p', '@'); for (let c = 3; c < 7; c++) put(c, ''); wi.forEach((i, k) => put(7 + k, wT.get(id).a?.[i.key] ? '=' + wT.get(id).a[i.key] : '')); span(7 + wi.length, `见下面“${nm}”`, 'm'); r++; }
    if (OP.some(q => q.cat === 'wall')) { put(1, '扣门窗洞口', 'b', '@'); put(2, '见下面“门窗统计表”', 'p', '@'); for (let c = 3; c < 7; c++) put(c, ''); wi.forEach((i, k) => { const s = ['u', 'w', 'i'].find(s => opT.by[s]?.key === i.key); put(7 + k, s && opT[s] ? `=-(${opT[s].join('+')})` : ''); }); span(7 + wi.length, '', 'm'); r++; }
    put(6, '汇总', 'r', '@'); wi.forEach((i, k) => { put(7 + k, `=SUM(${A(7 + k, q0)}:${A(7 + k, r - 1)})`, 'r'); got(i.key, A(7 + k)); }); }
  if (at.t) { r = at.t; head(['项目名称', '相应轴线位置', ...ti.map(unitH)], Object.fromEntries(ti.map((i, k) => [k + 3, i]))); const q0 = r; for (const [id, nm] of ids) { const [a, b] = name2(nm); put(1, a, 'b', '@'); put(2, b || id, 'p', '@'); ti.forEach((i, k) => put(3 + k, wT.get(id).t?.[i.key] ? '=' + wT.get(id).t[i.key].join('+') : '')); span(3 + ti.length, '', 'm'); r++; } put(1, '汇总', 'r', '@'); ti.forEach((i, k) => { put(3 + k, `=SUM(${A(3 + k, q0)}:${A(3 + k, r - 1)})`, 'r'); got(i.key, A(3 + k)); }); }

  // ---- 每个算式的数一起算好，WPS、手机预览不用重算也能看到 ----
  const val = a => { const c = cells.get(a); if (!c || c.v === '') return 0; if (c.x !== undefined) return c.x; if (typeof c.v !== 'string') return c.x = c.v; if (c.v[0] !== '=') return 0; c.x = 0; return c.x = calc(c.v.slice(1)); };
  const calc = s => { s = s.replace(/[\s$]/g, ''); let i = 0; const eat = c => s[i] === c && ++i; const sum = () => { let v = mul(); for (;;) if (eat('+')) v += mul(); else if (eat('-')) v -= mul(); else return v; }, mul = () => { let v = one(); for (;;) if (eat('*')) v *= one(); else if (eat('/')) v /= one(); else return v; };
    const one = () => { if (eat('-')) return -one(); if (eat('(')) { const v = sum(); eat(')'); return v; } const t = s.slice(i), m = t.match(/^SUM\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)/); if (m) { i += m[0].length; let v = 0; for (let y = +m[2]; y <= +m[4]; y++) for (let x = colNo(m[1]); x <= colNo(m[3]); x++) v += val(COL(x) + y); return v; } if (t.startsWith('ROUND(')) { i += 6; const v = sum(); eat(','); const d = 10 ** sum(); eat(')'); return Math.round((v + Number.EPSILON) * d) / d; } const q = t.match(/^[A-Z]+\d+/); if (q) { i += q[0].length; return val(q[0]); } const n = t.match(/^[\d.]+/); if (!n) throw new Error('算式读不懂：' + s); i += n[0].length; return +n[0]; }; return sum(); };
  for (const [a, c] of cells) if (typeof c.v === 'string' && c.v[0] === '=') { c.f = c.v.slice(1); c.v = val(a); }
  // 每一项的合计格：挨着的写成 SUM，点汇总能直接跳到第一格
  const total = {}; for (const i of D.items) { const L = T[i.key]; if (!L) continue; const o = []; for (const a of L) { const [, c, y] = a.match(/([A-Z]+)(\d+)/), z = o[o.length - 1]; if (z && z[0] === c && z[2] + 1 === +y) z[2]++; else o.push([c, +y, +y]); } total[i.key] = { f: o.map(([c, a, b]) => a === b ? `${DRAFT}!${c}${a}` : `SUM(${DRAFT}!${c}${a}:${c}${b})`).join('+'), at: L[0], v: L.reduce((t, a) => t + val(a), 0) }; }
  return { cells: [...cells.values()], merges, heights, widths: Array.from({ length: LAST }, (_, i) => W(i + 1)), total, last: LAST, end: END };
}
