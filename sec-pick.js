// 同一个编号图上写了两种截面（v75）：不替用户拍板，把两种截面、各写在哪、各多少吨并排列出来给用户选。
// 没选之前按构件表算，总重旁边写明最多差多少；选了以后这个编号的每一根都换成选定的截面。
const sizeKey = s => s ? JSON.stringify([s.kind, s.mult || 1, s.dims]) : '';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// 每个有冲突的编号：第一种是构件表里的，后面是图上别处写的（同样截面写在几处的并成一条）
export function sectionChoices(R, parseSpec) {
  const by = new Map();
  for (const c of R?.specConflicts || []) {
    const a = parseSpec(c.table), b = parseSpec(c.other); if (!a?.wPerM || !b?.wPerM || a.kind !== b.kind || sizeKey(a) === sizeKey(b)) continue;
    const o = by.get(c.id) || by.set(c.id, { id: c.id, opts: [{ text: a.text, spec: a, where: ['构件表'], table: true }] }).get(c.id);
    if (sizeKey(o.opts[0].spec) !== sizeKey(a)) { const t = o.opts.find(x => sizeKey(x.spec) === sizeKey(a)); if (t) { if (!t.where.includes('构件表')) t.where.unshift('构件表'); } else o.opts.push({ text: a.text, spec: a, where: ['另一张构件表'] }); }
    const h = o.opts.find(x => sizeKey(x.spec) === sizeKey(b)) || (o.opts.push({ text: b.text, spec: b, where: [] }), o.opts.at(-1));
    for (const w of c.wheres || [c.where]) if (w && !h.where.includes(w)) h.where.push(w);
  }
  // 别的图上的构件表也写了这个编号、截面是另一种的，写进出处
  for (const o of by.values()) for (const e of R.specMap?.get(o.id) || []) { if (!e.spec || e.fuzzyOf) continue; const h = o.opts.find(x => sizeKey(x.spec) === sizeKey(e.spec)); if (h && !h.where.some(w => /构件表/.test(w))) h.where.unshift('另一张图上的构件表'); }
  return [...by.values()].filter(o => o.opts.length > 1);
}
// 用在哪些行上：清单里这个编号、现在用的截面是候选之一的行
const rowsOf = (rows, o) => rows.filter(r => r.id === o.id && r.spec?.wPerM && r.st !== 'info' && r.len > 0 && r.n > 0 && (r.secPicked || o.opts.some(x => sizeKey(x.spec) === sizeKey(r.spec))));
export function applySectionPick(rows, choices, pick) {
  for (const o of choices) { const t = pick?.get(o.id), h = t && o.opts.find(x => x.text === t); if (!h) continue;
    for (const r of rowsOf(rows, o)) { if (r.st === 'dup') continue; const old = r.specText || r.spec.text; r.secPicked = true; if (sizeKey(r.spec) === sizeKey(h.spec)) continue; r.spec = h.spec; r.specText = h.text; r.remark = (r.remark ? r.remark + '；' : '') + `图上有两种截面，按你选的 ${h.text} 算（原来按 ${old}）`; } }
}
// 每种截面各多少吨（只算主体重量，连接板另计）；diff = 改选后总重最多差多少
export function sectionTally(rows, choices, pick) {
  const out = [];
  for (const o of choices) { const rs = rowsOf(rows, o).filter(r => r.inc && r.st !== 'dup'); if (!rs.length) continue;
    if (!pick?.get(o.id) && new Set(rs.map(r => sizeKey(r.spec))).size > 1) continue; // 图上这几处本来就各按各的截面算了，不用选
    const m = rs.reduce((a, r) => a + r.len * r.n / 1000, 0), now = rs.reduce((a, r) => a + r.spec.wPerM * r.len * r.n / 1e6, 0), opts = o.opts.map(x => ({ ...x, t: x.spec.wPerM * m / 1000 })), picked = pick?.get(o.id) || null;
    const d = opts.map(x => x.t - now), diff = d.reduce((a, v) => Math.abs(v) > Math.abs(a) ? v : a, 0); if (!picked && Math.abs(diff) < 0.005) continue;
    out.push({ id: o.id, n: rs.reduce((a, r) => a + r.n, 0), m, now, opts, picked, diff, cur: picked || opts.find(x => sizeKey(x.spec) === sizeKey(rs[0].spec))?.text || '' }); }
  return out.sort((a, b) => !!a.picked - !!b.picked || Math.abs(b.diff) - Math.abs(a.diff));
}
export function renderSectionPick(el, list, onPick) {
  const open = list.filter(o => !o.picked), w = v => v.toFixed(2) + ' t', where = a => a.length > 3 ? `${a.slice(0, 2).join('、')}等 ${a.length} 处` : a.join('、');
  el.hidden = !list.length; if (!list.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<h2>${open.length ? `有 ${open.length} 个编号图上写了两种截面，请你选` : '同一编号两种截面，已按你选的算'}</h2><p class="note">没选之前按构件表算。吨数只算构件本身，不含连接板。</p><div class="secs">` + list.map((o, i) => `<div class="secrow"><div class="sechead"><b>${esc(o.id)}</b><span>${o.n} 根，共 ${o.m.toFixed(1)} m</span></div><div class="secopts" role="radiogroup" aria-label="${esc(o.id)} 用哪种截面">` +
    o.opts.map((x, j) => `<button type="button" role="radio" aria-checked="${o.picked === x.text}" class="secopt${o.picked === x.text ? ' on' : ''}" data-s="${i}" data-o="${j}"><b>${esc(x.text)}</b><strong>${w(x.t)}</strong><small>${esc(where(x.where))}写的${!o.picked && o.cur === x.text ? '，现在按这个算' : ''}</small></button>`).join('') + '</div></div>').join('') + '</div>';
  el.querySelectorAll('.secopt').forEach(b => b.onclick = () => { const o = list[+b.dataset.s]; onPick(o.id, o.picked === o.opts[+b.dataset.o].text ? null : o.opts[+b.dataset.o].text); });
}
