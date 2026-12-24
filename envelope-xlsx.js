// 围护清单导出：第 1 页汇总，第 2 页明细（保留公式和依据），第 3 页推算和冲突。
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

  // 第 1 页：汇总
  const sum = [[`${R.name} 围护工程量汇总`], ['序号', '版块', '分项', '单位', '净量', '含损耗量', '材质做法（图上说明）', '备注']];
  R.items.forEach(([key, sec, name, unit], i) => {
    const n = i + 3, net = R.sum[key], k = R.loss[key], has = R.rows.some(r => r.key === key && r.n);
    const note = R.lack[key] ? '要填或确认后才算：' + R.lack[key].join('、') : R.remark[key] || (has ? '' : '图上没找到，数量为 0');
    sum.push([i + 1, sec, name, unit, formula(`SUMIF('${DETAIL}'!$C$2:$C$${last},C${n},'${DETAIL}'!$H$2:$H$${last})`, net), formula(k === 1 ? `E${n}` : `E${n}*${k}`, net * k), R.mat[key] || '', note]);
  });
  const w1 = X.utils.aoa_to_sheet(sum);
  w1['!cols'] = widths([6, 18, 30, 6, 12, 12, 80, 30]);
  w1['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 7 } }];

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

  X.utils.book_append_sheet(wb, w1, '围护汇总');
  X.utils.book_append_sheet(wb, w2, DETAIL);
  X.utils.book_append_sheet(wb, w3, '推算和冲突');
  return wb;
}
