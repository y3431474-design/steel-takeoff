// 围护清单导出：第 1 页汇总，第 2 页明细（保留公式和依据），第 3 页范围划分，第 4 页推算和冲突。
// 公式格子同时写上算好的数，WPS、手机预览不用重算也能看到。
const DETAIL = '围护明细';
const formula = (f, v, z = '0.00') => ({ t: 'n', f, v, z });
const value = (v, z = '0.00') => ({ t: 'n', v, z });
const widths = a => a.map(wch => ({ wch }));

export function envelopeBook(X, R) {
  const wb = X.utils.book_new(), order = new Map(R.items.map((it, k) => [it[0], k]));
  const list = R.rows.map((r, i) => ({ ...r, i })).sort((a, b) => order.get(a.key) - order.get(b.key) || a.i - b.i);
  const last = list.length + 1;

  // 第 2 页：明细
  const det = [['序号', '版块', '分项', '部位', '长/周长(m)', '宽/高(m)', '个数', '工程量', '单位', '依据']];
  list.forEach((r, i) => {
    const [, sec, name, unit] = R.items[order.get(r.key)], n = i + 2;
    const f = [r.a != null && `E${n}`, r.b != null && `F${n}`, `G${n}`].filter(Boolean).join('*');
    det.push([i + 1, sec, name, r.where, r.a != null ? value(r.a, '0.000') : null, r.b != null ? value(r.b, '0.000') : null, r.n, formula(f, r.v), unit, r.src || '']);
  });
  const w2 = X.utils.aoa_to_sheet(det);
  w2['!cols'] = widths([6, 16, 28, 46, 12, 11, 8, 12, 6, 62]);
  w2['!autofilter'] = { ref: `A1:J${last}` };

  // 第 1 页：汇总。先列我们范围，再列待确认、不在范围；后两类图上有，单独放，不混进我们范围
  const SC = { in: '我们范围', ask: '请您分辨', proj: '看项目定', cut: '只算开洞和收边', out: '不在我们范围' }, clsOf = k => { const op = R.options?.find(o => o.key === k); return op ? op.on ? 'in' : 'ask' : R.itemScope[k].cls; };
  const SCOPE = '范围划分', scp = [...R.scope].sort((x, y) => 'in ask proj cut out'.indexOf(x.cls) - 'in ask proj cut out'.indexOf(y.cls) || x.kind.localeCompare(y.kind)), lastS = scp.length + 1;
  const sum = [[`${R.name} 围护工程量汇总`], ['序号', '版块', '分项', '单位', '净量', '含损耗量', '范围', '图上做法', '我们的做法', '备注']]; let no = 0;
  for (const cls of ['in', 'ask', 'proj', 'cut', 'out']) {
    const I = R.items.filter(i => clsOf(i[0]) === cls), K = cls === 'in' ? [] : [...new Set(scp.filter(q => q.cls === cls).map(q => q.kind))]; if (cls !== 'in' && !I.length && !K.length && !R.others.some(q => q.cls === cls)) continue;
    if (cls !== 'in') sum.push([cls === 'ask' ? '请您分辨：图上有，是不是我们范围请定，没有计入我们范围' : cls === 'proj' ? '看项目定：窗体、百叶本体单独列项，默认没有计入我们范围' : cls === 'cut' ? '窗洞口、百叶洞口、洞口：只用来算彩板的开洞扣减和收边，已经算在上面的板和收边里，面积不计入' : '不计入：不在我们范围，或方案图没提归谁做的，单独列出']);
    for (const [key, sec, name, unit] of I) {
      const n = sum.length + 1, op = R.options?.find(o => o.key === key), net = R.sum[key], k = R.loss[key], has = R.rows.some(r => r.key === key && r.n);
      const note = R.lack[key] ? '要填或确认后才算：' + R.lack[key].join('、') : [R.remark[key], cls === 'in' ? '' : R.itemScope[key].why].filter(Boolean).join('；') || (has ? '' : key === 'door' && R.scope.some(q => q.kind === '门') ? '图上有，都在下面的“请您分辨”或“不计入”里' : '图上没找到，数量为 0'), off = op && !op.on && op.v != null;
      sum.push([++no, sec, name, unit, off ? value(op.v) : formula(`SUMIF('${DETAIL}'!$C$2:$C$${last},C${n},'${DETAIL}'!$H$2:$H$${last})`, net), off ? value(op.v * k) : formula(k === 1 ? `E${n}` : `E${n}*${k}`, net * k), SC[cls], R.mats[key]?.d || '', R.mats[key]?.u || '', note]);
    }
    for (const kind of K) { const n = sum.length + 1, L = scp.filter(q => q.cls === cls && q.kind === kind), c = L.reduce((t, q) => t + q.n, 0); sum.push([++no, '图上另有', `${kind}（${SC[cls]}）`, L[0].unit, formula(`SUMIFS('${SCOPE}'!$H$2:$H$${lastS},'${SCOPE}'!$A$2:$A$${lastS},G${n},'${SCOPE}'!$B$2:$B$${lastS},"${kind}")`, L.reduce((t, q) => t + q.v, 0)), null, SC[cls], [...new Set(L.map(q => q.matD))].join('；'), [...new Set(L.map(q => q.matU))].join('；'), `${c} ${/门|窗|百叶/.test(kind) ? '樘' : '处'}，每一处见“${SCOPE}”页`]); }
    for (const q of R.others.filter(q => q.cls === cls)) sum.push([++no, '图上另有', q.name, q.unit, q.v == null ? '没量出来' : value(q.v), null, q.note && cls === 'out' ? q.note : SC[cls], q.matD, q.matU, (cls === 'in' ? '您选了我们范围；要另外报。' : '') + q.why]);
  }
  const w1 = X.utils.aoa_to_sheet(sum);
  w1['!cols'] = widths([6, 18, 30, 6, 12, 12, 13, 52, 52, 44]);
  w1['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 9 } }];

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
  const w5 = X.utils.aoa_to_sheet([['名称', '在哪', '宽(m)', '高(m)', '单樘面积(㎡)', '个数', '扣不扣', '扣外板(㎡)', '扣保温棉(㎡)', '扣内板(㎡)', '外板收边(m)', '内板收边(m)', '为什么'], ...ho.map((q, i) => [q.name, q.where, value(q.wm, '0.000'), value(q.hm, '0.000'), formula(`C${i + 2}*D${i + 2}`, q.wm * q.hm), q.n, q.res, ...KS.map(([k]) => value(q.cut[k])), q.why]), ...(ho.length ? [['合计（已经在围护明细里，不另外计入）', '', null, null, null, { t: 'n', f: `SUM(F2:F${hl})`, v: ho.reduce((t, q) => t + q.n, 0) }, '', ...KS.map(([k, c]) => formula(`SUM(${c}2:${c}${hl})`, ho.reduce((t, q) => t + q.cut[k], 0))), '']] : [])]);
  w5['!cols'] = widths([20, 34, 9, 9, 12, 8, 12, 12, 13, 12, 12, 12, 90]); w5['!autofilter'] = { ref: `A1:M${hl}` };

  X.utils.book_append_sheet(wb, w1, '围护汇总');
  X.utils.book_append_sheet(wb, w2, DETAIL);
  X.utils.book_append_sheet(wb, w4, SCOPE);
  if (ho.length) X.utils.book_append_sheet(wb, w5, '窗洞口');
  X.utils.book_append_sheet(wb, w3, '推算和冲突');
  return wb;
}
