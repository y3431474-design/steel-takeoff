// 成对核对（v75）：图上成对出现的东西，清单里两边的数要对得上，对不上就提示，不自动补。
//   楼梯平面几部 ↔ 清单里几部有梯段；柱旁“+T”几处 ↔ 清单几根；雨篷梁几根 ↔ 拉杆几根；有雨篷梁 ↔ 有雨篷檩条；有吊车梁 ↔ 有连接板
export function pairChecks(rows, R, cls) {
  const out = [], on = rows.filter(r => r.inc && r.st !== 'dup' && r.st !== 'info' && r.n > 0), sum = a => a.reduce((s, r) => s + r.n, 0), key = (r, re) => re.test(r.key || '');
  // 楼梯
  const st = R.stairPlates || []; if (st.length) { const have = n => on.some(r => key(r, /^(STF|M)\|/) && (r.key + '|' + r.grp).includes(n)), miss = st.filter(s => s.name && !have(s.name)).map(s => s.name);
    if (miss.length) out.push(['bad', `楼梯对数：楼梯平面上画了 ${st.length} 种楼梯，清单里 ${[...new Set(miss)].join('、')} 没有算到梯段，请补上`]); }
  // +T
  const nT = (R.addOns || []).filter(a => a.kind === 'T').reduce((s, a) => s + (a.n || 1), 0), hT = sum(on.filter(r => key(r, /^ADD\|/) && r.tcol === 'T')); if (nT !== hT) out.push([hT < nT ? 'bad' : 'mid', `柱上加焊的 T 型截面：图上柱子旁边写了 ${nT} 处“+T…”，清单里算了 ${hT} 根，请核对`]);
  // 雨篷
  const beams = on.filter(r => cls(r) === '雨棚梁' && r.len >= 3000 && /^(H|H2)$/.test(r.spec?.kind || '') && !key(r, /^T\|/)), nB = sum(beams), nTie = sum(on.filter(r => r.catFix === '雨篷拉杆' && !key(r, /^CNP/)));
  if (nB && nTie && nTie < nB) out.push(['mid', `雨篷拉杆：挑出 3 m 以上的雨篷梁有 ${nB} 根，拉杆只有 ${nTie} 根。有几根雨篷梁上没读到拉杆，请看雨篷立面`]);
  if (nTie && !R.canopyNode) out.push(['mid', `雨篷拉杆连接板：有 ${nTie} 根雨篷拉杆，图里没读到雨篷梁和拉杆的连接节点，两头的板只按比例估`]);
  const rp = sum(on.filter(r => cls(r) === '屋面檩条' && r.len >= 3000)); if (rp >= 50 && !R.smallPlates?.cleat) out.push(['mid', `檩托板：有 ${rp} 根屋面檩条，图里没读到檩托板详图，檩托板只按比例估`]);
  if (nB >= 3 && !on.some(r => cls(r) === '雨棚檩条')) out.push(['mid', `雨篷檩条：清单里有 ${nB} 根雨篷梁，没有一根雨篷檩条。雨篷檩条可能没编号，或者已经算在屋面檩条里，请看屋面檩条平面的雨篷范围`]);
  // 吊车梁
  const cb = on.filter(r => cls(r) === '吊车梁' && r.len >= 3000 && !key(r, /^CRANE\|/)); if (cb.length && !on.some(r => key(r, /^CRANE\|N\|/))) out.push(['mid', `吊车梁连接板：有 ${sum(cb)} 根吊车梁，图里没读到吊车梁和柱子的连接节点详图，连接板只按比例估`]);
  return out;
}
