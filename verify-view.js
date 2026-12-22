// “核对”页：左边一类构件一行（图上数到多少、清单算了多少、对上没有），右边是放大的原图，下面是对应的清单行。
// 数据来自 verify.js；这里只管显示，不改任何数。
const LV = { bad: ['✗', '没对上', 'bad'], warn: ['!', '看一眼', 'mid'], ok: ['✓', '对上了', 'ok'], skip: ['—', '没法核对', 'na'] };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const t1 = kg => kg >= 99500 ? Math.round(kg / 1000).toLocaleString() : (kg / 1000).toFixed(1);
const $ = id => document.getElementById(id);
const C = { inc: '#0a9a63', dup: '#d08a00', out: '#e02020', sel: '#1f6bff' };

let keepK = null, D = null, item = null, view = null, bg = null, cam = null, hit = null, step = -1, rowSel = null, F = null, info = null, all = false;

// 打开 / 刷新：d = { verify, F(原图图元), weight(行)→kg, label(楼栋名), notes(分栋说明) }
export function renderVerify(d) {
  D = d; F = d.F; const V = d.verify, el = $('vfHead'); if (!el) return;
  if (!V && d.err) { el.innerHTML = `<div class="vfsum bad"><b>✗ 核对没跑完，这次的总量没有经过核对</b><p>原因：${esc(d.err)}。清单照常能看，请把图纸发我查。</p></div>`; $('vfList').innerHTML = ''; $('vfBody').hidden = true; return; }
  if (!V) { el.innerHTML = '<p class="note">导入图纸后，这里会把图纸和清单放在一起对。</p>'; $('vfList').innerHTML = ''; $('vfBody').hidden = true; return; }
  $('vfBody').hidden = false;
  const p = x => Math.round(100 * x / Math.max(1, V.total)), n = lv => V.items.filter(o => o.lv === lv).length, nb = n('bad') + n('warn');
  const cls = { bad: 'bad', warn: 'mid', ok: 'ok' }[V.lv], who = d.label ? `「${d.label}」` : '';
  const big = V.lv === 'bad' ? `✗ ${who}总量先别用，图纸和清单没对上` : V.lv === 'warn' ? `! ${who}大体对得上，有 ${nb} 类请您看一眼` : `✓ ${who}图纸和清单对得上，没发现成批漏算`;
  el.innerHTML = `<div class="vfsum ${cls}"><b>${esc(big)}</b>` + (V.why.length ? `<ul>${V.why.slice(0, 5).map(w => `<li>${esc(w)}</li>`).join('')}</ul>` : '') +
    `<p>总重 ${t1(V.total)} 吨里，<b>${p(V.okKg)}%</b> 对上了${p(V.total - V.okKg - V.skKg) > 0 ? `，<b>${p(V.total - V.okKg - V.skKg)}%</b> 要看一眼` : ''}，<b>${p(V.skKg)}%</b> 图上没有第二处可以对。${V.missKg > 0.003 * V.total ? `估计少算了约 ${t1(V.missKg)} 吨。` : ''}${V.gapKg > 100 ? `对上的里面还有零星没盖住的，合计约 ${t1(V.gapKg)} 吨（${(100 * V.gapKg / Math.max(1, V.total)).toFixed(1)}%），各行都在放行线以内，点开能看到红线。` : ''}${V.fillKg > 0 ? `对上的里面有约 ${t1(V.fillKg)} 吨图上没写编号，是您点“补上”按旁边同类推算的，不是图上写明的。` : ''}</p>
    <p class="note">点左边一行，右边就是原图上的位置。这一页只能查漏算和重复算，查不出截面、长度读错，也不保证吨数一点不差；那些疑点在“复核提示”里。各行吨数不含连接板、柱脚板，它们单独列在下面，所以会比“分类汇总”小一点。</p></div>` +
    (d.notes || []).map(([lv, t]) => `<p class="vfnote ${lv === 'bad' ? 'bad' : lv === 'mid' ? 'mid' : ''}">${esc(t)}</p>`).join('');
  const order = { bad: 0, warn: 1, ok: 2, skip: 3 }, its = V.items.map((o, i) => [o, i]).sort((a, b) => order[a[0].lv] - order[b[0].lv] || a[1] - b[1]);
  const tr = ([o, i]) => `<tr data-k="${i}" class="${LV[o.lv][2]}" tabindex="0"><td><b>${esc(o.k)}</b><small>${o.kg > 0 ? t1(o.kg) + ' 吨' : ''}</small></td><td>${esc(o.want || '—')}</td><td>${esc(o.got || '—')}</td><td><span class="vft">${LV[o.lv][0]} ${LV[o.lv][1]}</span></td><td>${esc(o.say)}</td></tr>`;
  const main = its.filter(x => x[0].lv !== 'skip'), sk = its.filter(x => x[0].lv === 'skip');
  $('vfList').innerHTML = `<table><colgroup><col style="width:23%"><col style="width:17%"><col style="width:16%"><col style="width:15%"><col></colgroup><thead><tr><th>构件</th><th>图上数到</th><th>清单算了</th><th>结果</th><th>说明</th></tr></thead><tbody>${main.map(tr).join('')}` +
    (sk.length ? `<tr class="sep"><td colspan="5">下面这些图上没有第二处可以对，不打勾，只列出来（共 ${t1(V.skKg)} 吨，占 ${p(V.skKg)}%）</td></tr>${sk.map(tr).join('')}` : '') + '</tbody></table>';
  $('vfList').querySelectorAll('tr[data-k]').forEach(r => { const go = () => pickItem(+r.dataset.k); r.onclick = go; r.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } }; });
  const s = $('verifySignal'); if (s) { s.hidden = V.lv === 'ok'; s.className = 'signal ' + cls; }
  const keep = keepK && V.items.findIndex(o => o.k === keepK); keepK = null; item = null; if (its.length) pickItem(keep >= 0 && keep !== null ? keep : its[0][1]);
}

function pickItem(i) {
  item = D.verify.items[i]; $('vfList').querySelectorAll('tr[data-k]').forEach(r => r.classList.toggle('sel', +r.dataset.k === i));
  $('vfName').textContent = item.k; $('vfHow').textContent = item.how || (item.lv === 'skip' ? '图上没有第二处独立的依据，只能看清单里算在哪。' : '');
  const fb = $('vfFill'), f = item.fill, fd = item.filled; fb.hidden = !(f || fd?.n > 0); // 没写编号的线：给出推算，点了才计入
  if (!fb.hidden) { fb.innerHTML = fd?.n > 0 ? `<span>已按旁边同类构件补了 ${fd.n} 根，约 ${t1(fd.kg)} 吨（推算，在清单里标着“没编号（参照…）”）。</span><button type="button" class="btn">撤回</button>`
    : `<span>红线里有 ${f.n} 根（${Math.round(f.L / 1000)} 米）旁边没写编号。按旁边同类构件的规格推算，约 <b>${t1(f.kg)} 吨</b>，现在没有计入。</span><button type="button" class="btn">补上</button>`; const on = !(fd?.n > 0); fb.querySelector('button').onclick = () => { keepK = item.k; D.onFill?.(item.k, on); }; }
  let vs = item.views; if (!vs.length) { // 没有独立依据的：只把清单行画出来，全部用灰蓝色，不表示对上
    const by = new Map(); for (const r of item.rows) for (const p of r.pieces || []) if (p.p0 && p.p1 && isFinite(p.p0[0]) && isFinite(p.p1[0])) { const v = by.get(r.grp) || by.set(r.grp, { name: r.grp, lines: [], marks: [], out: 0 }).get(r.grp); v.lines.push({ a: p.p0, b: p.p1, st: 'only', r: r.key }); } vs = [...by.values()].sort((a, b) => b.lines.length - a.lines.length); }
  item._v = vs; $('vfView').innerHTML = vs.map((v, k) => { const o = v.lines.filter(l => l.st === 'out').length + v.marks.filter(m => !m.ok).length; return `<option value="${k}">${esc(v.name)}（${o ? `${o} 处没对上` : v.lines.length ? v.lines.length + ' 段' : v.marks.length + ' 处'}）</option>`; }).join('');
  $('vfView').hidden = !vs.length; all = false; pickView(0);
}
function pickView(k) { view = item._v[k] || null; hit = null; rowSel = null; step = -1; info = null; loadBg(); fit(); rows(); const n = outs().length; $('vfNext').hidden = !n; $('vfNext').textContent = `下一处没对上的（共 ${n} 处）`; draw(); }
const outs = () => !view ? [] : [...view.lines.filter(l => l.st === 'out').map(l => ({ l, c: [(l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2], w: Math.hypot(l.a[0] - l.b[0], l.a[1] - l.b[1]) })).sort((a, b) => b.w - a.w), ...view.marks.filter(m => !m.ok).map(m => ({ m, c: m.p, w: 6000 }))];

function box() { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const e = p => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); };
  view.lines.forEach(l => { e(l.a); e(l.b); }); view.marks.forEach(m => e(m.p)); return [x0, y0, x1, y1]; }
function loadBg() { // 这张图范围里的原图线条和文字
  bg = null; if (!view || !F) return; let [x0, y0, x1, y1] = box(); if (!isFinite(x0)) return; const m = Math.max(4000, 0.12 * Math.max(x1 - x0, y1 - y0)); x0 -= m; y0 -= m; x1 += m; y1 += m;
  const L = [], T = [], inn = p => p && p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1;
  for (const g of F) { if (g.kind === 'text') { if (inn(g.p) && g.text.length < 40) T.push(g); } else if (g.kind === 'pl') { const n = g.pts.length, e = g.closed ? n : n - 1; for (let i = 0; i < e; i++) { const a = g.pts[i], b = g.pts[(i + 1) % n]; if (inn(a) || inn(b)) L.push(a[0], a[1], b[0], b[1]); } }
    else if (g.kind === 'arc') { if (inn(g.p0)) L.push(g.p0[0], g.p0[1], g.pm[0], g.pm[1], g.pm[0], g.pm[1], g.p1[0], g.p1[1]); }
    else if (g.kind === 'circle') { if (inn(g.c) && g.r > 0) for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, b = a + Math.PI / 6; L.push(g.c[0] + g.r * Math.cos(a), g.c[1] + g.r * Math.sin(a), g.c[0] + g.r * Math.cos(b), g.c[1] + g.r * Math.sin(b)); } } }
  bg = { L, T };
}
function fit(b) { const cv = $('vfCv'), W = cv.clientWidth || 600, H = cv.clientHeight || 400; if (!view) { cam = null; return; } const [x0, y0, x1, y1] = b || box(); if (!isFinite(x0)) { cam = null; return; }
  const w = Math.max(3000, x1 - x0) * 1.08, h = Math.max(3000, y1 - y0) * 1.08; cam = { k: Math.min(W / w, H / h), x: (x0 + x1) / 2, y: (y0 + y1) / 2 }; }
const S2 = p => { const cv = $('vfCv'); return [cv.clientWidth / 2 + (p[0] - cam.x) * cam.k, cv.clientHeight / 2 - (p[1] - cam.y) * cam.k]; };
function draw() {
  const cv = $('vfCv'); if (!cv) return; const W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return; const dpr = window.devicePixelRatio || 1; cv.width = W * dpr; cv.height = H * dpr; const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
  const dark = matchMedia('(prefers-color-scheme:dark)').matches && document.documentElement.dataset.theme !== 'light';
  if (!view || !cam) { x.fillStyle = '#7a8aa0'; x.font = '14px sans-serif'; x.textAlign = 'center'; x.fillText('这一项没有能在图上指出来的位置，看下面的清单行', W / 2, H / 2); return; }
  if (bg) { x.strokeStyle = dark ? '#4a5a70' : '#b9c3d0'; x.lineWidth = 0.7; x.beginPath(); const L = bg.L; for (let i = 0; i < L.length; i += 4) { const ax = W / 2 + (L[i] - cam.x) * cam.k, bx = W / 2 + (L[i + 2] - cam.x) * cam.k; if (ax < 0 && bx < 0 || ax > W && bx > W) continue; const ay = H / 2 - (L[i + 1] - cam.y) * cam.k, by = H / 2 - (L[i + 3] - cam.y) * cam.k; if (ay < 0 && by < 0 || ay > H && by > H || Math.abs(ax - bx) + Math.abs(ay - by) < 0.6) continue; x.moveTo(ax, ay); x.lineTo(bx, by); } x.stroke();
    x.fillStyle = dark ? '#a9b8cc' : '#5b6b80'; for (const t of bg.T) { const px = (t.h || 300) * cam.k; if (px < 6) continue; const P = S2(t.p); if (P[0] < -200 || P[0] > W || P[1] < 0 || P[1] > H + 20) continue; x.save(); x.translate(P[0], P[1]); x.rotate(-(t.rot || 0)); x.font = `${Math.min(px * 1.2, 40)}px sans-serif`; x.fillText(t.text, 0, 0); x.restore(); } }
  const ln = (l, c, w) => { const a = S2(l.a), b = S2(l.b); x.strokeStyle = c; x.lineWidth = w; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); };
  x.lineCap = 'round'; const w0 = Math.max(1.6, Math.min(5, 220 * cam.k));
  for (const st of ['only', 'inc', 'dup', 'out']) for (const l of view.lines) if (l.st === st) ln(l, st === 'only' ? '#7793b8' : C[st], st === 'out' ? w0 + 1.6 : w0);
  if (rowSel) for (const l of view.lines) if (l.r === rowSel) ln(l, C.sel, w0 + 2.5);
  for (const m of view.marks) { const P = S2(m.p); if (P[0] < -20 || P[0] > W + 20 || P[1] < -20 || P[1] > H + 20) continue; const r = Math.max(3.5, Math.min(9, 500 * cam.k)); x.beginPath(); x.arc(P[0], P[1], r, 0, 7); x.fillStyle = m.ok ? C.inc : C.out; x.globalAlpha = 0.85; x.fill(); x.globalAlpha = 1; if (cam.k * 9000 > 46 && view.marks.length < 60 || cam.k * 3000 > 50) { x.font = '12px sans-serif'; x.fillStyle = m.ok ? (dark ? '#bfe9d5' : '#0b5c3d') : C.out; x.fillText(m.t, P[0] + r + 2, P[1] - r - 1); } }
  if (hit) { const P = S2(hit.c); x.strokeStyle = C.sel; x.lineWidth = 2; x.setLineDash([5, 4]); x.beginPath(); x.arc(P[0], P[1], Math.max(18, Math.min(120, hit.w * cam.k / 2 + 10)), 0, 7); x.stroke(); x.setLineDash([]); }
  $('vfInfo').textContent = info || ''; $('vfInfo').hidden = !info;
}
function rows() { // 对应的清单行
  const box = $('vfRows'); if (!item) { box.innerHTML = ''; return; } let rs = view && !all ? item.rows.filter(r => r.grp === view.name) : item.rows; const only = view && !all && rs.length > 0; if (!rs.length) rs = item.rows; const n = rs.length, tot = rs.reduce((a, r) => a + (D.weight(r) || 0), 0);
  box.innerHTML = `<p class="hrow"><b>清单里对应的 ${n} 行，共 ${t1(tot)} 吨</b>${only && item.rows.length > n ? `<button type="button" class="tool" id="vfAllRows">看这一类全部 ${item.rows.length} 行</button>` : ''}</p>` + (n ? `<table><thead><tr><th>编号</th><th>规格</th><th>数量</th><th>长度 mm</th><th>重量 kg</th><th>在哪张图</th></tr></thead><tbody>${rs.slice(0, 200).map(r => `<tr data-r="${esc(r.key)}"${rowSel === r.key ? ' class="sel"' : ''}><td>${esc(r.id)}</td><td>${esc(r.specText || r.spec?.text || '')}</td><td class="n">${r.n ?? ''}</td><td class="n">${r.len ? Math.round(r.len).toLocaleString() : ''}</td><td class="n">${Math.round(D.weight(r) || 0).toLocaleString()}</td><td>${esc(r.grp)}</td></tr>`).join('')}</tbody></table>${n > 200 ? `<p class="note">只列前 200 行，全部见“工程量清单”。</p>` : ''}` : '<p class="note">清单里没有对应的行。</p>');
  const b = $('vfAllRows'); if (b) b.onclick = () => { all = true; rows(); };
  box.querySelectorAll('tr[data-r]').forEach(tr => tr.onclick = () => { rowSel = tr.dataset.r; hit = null; const r = item.rows.find(q => q.key === rowSel), k = item._v.findIndex(v => v.name === r.grp && v.lines.length); if (k >= 0 && item._v[k] !== view) { const keep = rowSel; $('vfView').value = k; pickView(k); rowSel = keep; } if (view) { const ls = view.lines.filter(l => l.r === rowSel); info = ls.length ? `蓝色是清单里的 ${r.id}，图上 ${ls.length} 段` : `${r.id} 在这张图上没有单独的线（按编号、说明或别的图算的）`; }
    box.querySelectorAll('tr.sel').forEach(q => q.classList.remove('sel')); box.querySelector(`tr[data-r="${CSS.escape(rowSel)}"]`)?.classList.add('sel'); draw(); });
}
function near(p) { // 点到的线或柱脚
  let b = null; const q = 9 / cam.k; for (const l of view.lines) { const dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - l.a[0]) * dx + (p[1] - l.a[1]) * dy) / L2)), d = Math.hypot(p[0] - l.a[0] - t * dx, p[1] - l.a[1] - t * dy); if (d < q && (!b || d < b.d)) b = { d, l }; }
  for (const m of view.marks) { const d = Math.hypot(p[0] - m.p[0], p[1] - m.p[1]); if (d < q * 1.4 && (!b || d < b.d)) b = { d, m }; } return b; }
const idText = c => { let b = null; for (const t of bg?.T || []) { if (!/^[（(]?[A-Za-z]{1,5}-?\d+[a-zA-Z]?/.test(t.text.trim())) continue; const d = Math.hypot(t.p[0] - c[0], t.p[1] - c[1]); if (d < 2500 && (!b || d < b.d)) b = { d, t: t.text.trim() }; } return b?.t; };
function show(o) { hit = { c: o.c, w: o.w }; const l = o.l; rowSel = l && l.st !== 'out' && l.r || null;
  if (o.m) info = o.m.ok ? `${o.m.t}：对上了` : `${o.m.t}：清单里没有对应的`; else { const L = (o.w / 1000).toFixed(1) + ' 米', r = item.rows.find(q => q.key === l.r), nt = idText(o.c); info = l.st === 'out' ? `这根线长 ${L}，清单里没有${nt ? `，旁边写着 ${nt}` : '，旁边没有编号'}` : l.st === 'dup' ? `这根线长 ${L}，和别的图是同一根，不重复计` : `这根线长 ${L}${r ? `，清单里是 ${r.id}（${r.specText || ''}）` : '，清单里有'}`; }
  if (rowSel && item.rows.some(r => r.key === rowSel)) { const r = item.rows.find(q => q.key === rowSel); if (r.grp !== view.name) all = true; rows(); $('vfRows').querySelector('tr.sel')?.scrollIntoView({ block: 'nearest' }); } }

export function initVerify() {
  const cv = $('vfCv'); if (!cv) return; let dn = null;
  new ResizeObserver(() => { if (view && !cam?.moved) fit(); draw(); }).observe(cv);
  $('vfView').onchange = e => pickView(+e.target.value);
  $('vfFit').onclick = () => { fit(); hit = null; info = null; draw(); };
  const zoom = (f, px, py) => { if (!cam) return; const W = cv.clientWidth, H = cv.clientHeight; px ??= W / 2; py ??= H / 2; const wx = cam.x + (px - W / 2) / cam.k, wy = cam.y - (py - H / 2) / cam.k; cam.k = Math.max(1e-4, Math.min(2, cam.k * f)); cam.x = wx - (px - W / 2) / cam.k; cam.y = wy + (py - H / 2) / cam.k; cam.moved = true; draw(); };
  $('vfIn').onclick = () => zoom(1.5); $('vfOut').onclick = () => zoom(1 / 1.5);
  cv.addEventListener('wheel', e => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.offsetX, e.offsetY); }, { passive: false });
  cv.addEventListener('pointerdown', e => { dn = { x: e.offsetX, y: e.offsetY, cx: cam?.x, cy: cam?.y, mv: false }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', e => { if (!dn || !cam) return; const dx = e.offsetX - dn.x, dy = e.offsetY - dn.y; if (Math.hypot(dx, dy) > 4) dn.mv = true; if (dn.mv) { cam.x = dn.cx - dx / cam.k; cam.y = dn.cy + dy / cam.k; cam.moved = true; draw(); } });
  cv.addEventListener('pointerup', e => { const d = dn; dn = null; if (!d || d.mv || !view || !cam) return; const p = [cam.x + (e.offsetX - cv.clientWidth / 2) / cam.k, cam.y - (e.offsetY - cv.clientHeight / 2) / cam.k], b = near(p); if (!b) { hit = null; info = null; rowSel = null; draw(); return; }
    show(b.l ? { l: b.l, c: [(b.l.a[0] + b.l.b[0]) / 2, (b.l.a[1] + b.l.b[1]) / 2], w: Math.hypot(b.l.a[0] - b.l.b[0], b.l.a[1] - b.l.b[1]) } : { m: b.m, c: b.m.p, w: 1500 }); draw(); });
  $('vfNext').onclick = () => { const o = outs(); if (!o.length) return; step = (step + 1) % o.length; const q = o[step], r = Math.max(7000, q.w * 1.2); fit([q.c[0] - r, q.c[1] - r * 0.6, q.c[0] + r, q.c[1] + r * 0.6]); cam.moved = true; show(q); info = `第 ${step + 1}/${o.length} 处：` + info; draw(); };
}
