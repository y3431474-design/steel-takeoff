// 围护算量页面。自己的上传、参数、清单和导出，只和结构算量共用解析引擎，不读也不改结构算量的数据。
import { Dwg_File_Type, LibreDwg } from './lib/dist/libredwg-web.js';
import { sheetsOf, slabsOf, calcEnvelope, ITEMS } from './envelope-calc.js';
import { envelopeBook } from './envelope-xlsx.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 2) => v == null || !isFinite(v) ? '' : Number(v).toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: d });
const icon = id => `<svg class="ico" aria-hidden="true"><use href="#${id}"/></svg>`;
const HASH = '#weihu';

const css = document.createElement('style');
css.textContent = `
.mode { display:inline-flex; padding:3px; gap:2px; border-radius:8px; background:var(--subtle); border:1px solid var(--edge); margin-left:6px }
.mode button { padding:0 13px; height:28px; border-radius:6px; color:var(--muted) }
.mode button[aria-pressed=true] { background:var(--paper); color:var(--main); box-shadow:var(--shadow) }
body.env > main:not(#envMain), body:not(.env) > #envMain, body.env #vlog, body.env #rerun, body.env #xlsx, body:not(.env) #envXlsx { display:none !important }
.ev-top { display:grid; grid-template-columns:minmax(0,5fr) minmax(0,7fr); gap:var(--gap); flex:none }
.ev-box { padding:14px 16px; display:flex; flex-direction:column; gap:10px }
.ev-drop { display:flex; align-items:center; gap:12px; padding:11px 13px; min-height:70px; cursor:pointer; border:1px dashed color-mix(in srgb,var(--main) 52%,var(--paper)); background:var(--wash); border-radius:7px }
.ev-drop.on, .ev-drop:hover { border-color:var(--main); background:var(--selected) }
.ev-drop:focus-within { outline:2px solid var(--main); outline-offset:2px }
.ev-drop > span:first-of-type { flex:1; min-width:0 }
.ev-drop b { display:block; font-size:15px; overflow-wrap:anywhere }
#evStatus { display:block; font-size:12px; color:var(--muted); overflow-wrap:anywhere }
#evStatus.error { color:var(--red); font-weight:600 }
.ev-pick { flex:none; background:var(--main); color:var(--on-main); padding:7px 12px; border-radius:6px; font-size:13px; font-weight:600 }
.ev-files { margin:0; padding:0; list-style:none; font-size:13px }
.ev-files li { display:flex; gap:8px; align-items:baseline; padding:3px 0 }
.ev-files li span { min-width:0; overflow-wrap:anywhere }
.ev-files li em { font-style:normal; color:var(--muted); font-size:12px; flex:none }
.ev-files button { margin-left:auto; color:var(--muted); font-weight:500 }
.ev-form { display:grid; grid-template-columns:repeat(auto-fill,minmax(172px,1fr)); gap:10px 18px }
.ev-form label { display:grid; gap:4px; font-size:13px; color:var(--muted); align-content:start }
.ev-form label.wide { grid-column:1/-1 }
.ev-form input, .ev-form select { color:var(--ink) }
.ev-form .need input { border-color:var(--red); background:var(--red-bg) }
.ev-out { flex:1 1 0; min-height:340px; display:flex; flex-direction:column; overflow:hidden }
.ev-tabs { display:flex; gap:4px; padding:7px 12px; border-bottom:1px solid var(--grid); align-items:center; flex-wrap:wrap }
.ev-tabs button { padding:0 12px; height:32px; border-radius:6px; color:var(--muted) }
.ev-tabs button[aria-pressed=true] { background:var(--wash); color:var(--main) }
.ev-tabs i { font-style:normal; padding:0 6px; border-radius:8px; background:var(--yellow-bg); color:var(--yellow); font-size:12px }
.ev-body { flex:1; overflow:auto; min-height:0 }
.ev-body table { width:100%; border-collapse:collapse; font-size:13px }
.ev-body th { position:sticky; top:0; z-index:1; background:var(--group); color:var(--group-ink); text-align:left; padding:8px 10px; font-weight:600; white-space:nowrap }
.ev-body td { padding:7px 10px; border-top:1px solid var(--grid); vertical-align:top; overflow-wrap:anywhere }
.ev-body .n { text-align:right; white-space:nowrap }
.ev-body tr.sec td { background:var(--subtle); font-weight:600; color:var(--group-ink) }
.ev-body tr.go { cursor:pointer }
.ev-body tr.go:hover td { background:var(--wash) }
.ev-body tr.neg td { background:var(--red-bg) }
.ev-body tr.zero td { color:var(--muted) }
.ev-body tr.miss td { color:var(--red) }
.ev-body td button { font-weight:500; text-align:left; white-space:normal }
.ev-body h3 { margin:16px 14px 6px } .ev-body h3+p { margin:0 14px 10px } .ev-body ul { margin:0 14px 14px; padding-left:20px }
.ev-empty { padding:40px 20px; text-align:center; color:var(--muted) }
@media(max-width:1099px) { .ev-top { grid-template-columns:minmax(0,1fr) } .ev-out { flex:none; height:max(460px,75vh) } }
@media(max-width:640px) { .mode { order:3; margin:0; width:100% } .mode button { flex:1 } .ev-body .opt { display:none } .ev-body td, .ev-body th { padding:6px } .ev-drop { flex-wrap:wrap } }`;
document.head.appendChild(css);

const html = s => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstElementChild; };
const mode = html(`<div class="mode" role="group" aria-label="算量内容"><button type="button" data-m="">结构算量</button><button type="button" data-m="env">围护算量</button></div>`);
document.querySelector('.appbar h1').after(mode);
const out = html(`<button class="btn primary" type="button" id="envXlsx" disabled>${icon('i-down')} 导出围护清单</button>`);
document.getElementById('xlsx').after(out);
const main = html(`<main id="envMain">
  <div class="ev-top">
    <section class="ev-box card" aria-label="围护图纸">
      <label class="ev-drop" id="evDrop"><input id="evFile" class="visually-hidden" type="file" accept=".dwg,.dxf" multiple aria-label="选择建筑图和结构图，可多选">
        <span><b>拖入建筑图，最好把结构图也一起放进来</b><span id="evStatus" role="status" aria-live="polite">自动分辨哪张是建筑图、哪张是结构图。</span></span><span class="ev-pick">选择图纸</span></label>
      <ul class="ev-files" id="evFiles"></ul>
      <p class="note">建筑图用来算全部围护分项。结构图只用来读楼板布置图，楼承板按板边线算；没有结构图时按建筑图填充算，可能偏小。</p>
    </section>
    <section class="ev-box card" aria-label="围护参数"><h2 class="rowtitle">${icon('i-sliders')} 围护参数</h2><div class="ev-form" id="evForm"><p class="note">放入图纸后，这里列出从图上读到的参数，可以改。</p></div>
      <details id="evLossBox" hidden><summary>损耗系数</summary><div class="ev-form" id="evLoss" style="margin-top:10px"></div></details></section>
  </div>
  <section class="ev-out card" aria-label="围护算量结果">
    <div class="ev-tabs" id="evTabs"><button type="button" data-t="sum" aria-pressed="true">围护汇总</button><button type="button" data-t="det" aria-pressed="false">围护明细</button><button type="button" data-t="chk" aria-pressed="false">推算和冲突 <i id="evFlag" hidden></i></button></div>
    <div class="ev-body" id="evBody" tabindex="0" role="region" aria-label="围护清单"><div class="ev-empty">放入建筑图后，这里显示围护清单。和结构算量互不影响。</div></div>
  </section></main>`);
document.querySelector('main').after(main);
const $ = id => document.getElementById(id);

// ---------- 切换 ----------
function setMode(env) {
  document.body.classList.toggle('env', env);
  for (const b of mode.children) b.setAttribute('aria-pressed', String(!!b.dataset.m === env));
}
mode.onclick = e => { const b = e.target.closest('button'); if (!b) return; const env = !!b.dataset.m; setMode(env); try { history.replaceState(null, '', env ? HASH : location.pathname + location.search); } catch (x) { /* 内嵌页面里可能不让改地址，不影响切换 */ } };
addEventListener('hashchange', () => setMode(location.hash === HASH));
setMode(location.hash === HASH);

// ---------- 读图 ----------
const E = { files: [], pick: 0, opt: {}, loss: {}, tab: 'sum', only: null, R: null, busy: false };
window.__ENV = E; // 调试用：无头浏览器读取结果
let own = null;
async function engine() {
  if (window.__S?.lib) return window.__S.lib;
  own ||= LibreDwg.create(new URL('./lib/wasm/', import.meta.url).href.replace(/\/$/, ''));
  return own;
}
const say = (t, bad = false) => { $('evStatus').textContent = t; $('evStatus').classList.toggle('error', bad); };
const rest = () => new Promise(r => setTimeout(r, 30));

async function add(list) {
  if (E.busy || !list.length) return;
  E.busy = true; const failed = [];
  try {
    say('正在加载解析引擎…'); const lib = await engine();
    for (const f of list) {
      say(`正在读取 ${f.name}（${(f.size / 1048576).toFixed(1)} MB）…`); await rest();
      try {
        const dwg = lib.dwg_read_data(await f.arrayBuffer(), /\.dxf$/i.test(f.name) ? Dwg_File_Type.DXF : Dwg_File_Type.DWG);
        if (!dwg) throw new Error('文件打不开，可能加密、损坏或版本不支持');
        const db = lib.convert(dwg); try { lib.dwg_free(dwg); } catch (e) { /* 忽略 */ }
        const slabs = slabsOf(db), { F, sets } = sheetsOf(db), arch = sets.length > 0 && !slabs.length;
        E.files = E.files.filter(o => o.name !== f.name); E.files.push({ name: f.name, slabs, F: arch ? F : null, sets: arch ? sets : [] });
      } catch (e) { console.error(e); failed.push(`${f.name}：${e.message}`); }
    }
    E.pick = 0; E.opt = E.opt.purlin ? { purlin: E.opt.purlin } : {}; calc();
    if (failed.length) say('读取失败：' + failed.join('；'), true);
  } catch (e) { console.error(e); say('解析引擎加载失败：' + e.message, true); }
  E.busy = false;
}
const drop = $('evDrop');
for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('on'); });
for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('on'); });
drop.addEventListener('drop', e => add([...e.dataTransfer.files]));
$('evFile').addEventListener('change', e => { const l = [...e.target.files]; e.target.value = ''; add(l); });

// ---------- 计算 ----------
const choices = () => E.files.flatMap(f => f.sets.map(set => ({ f, set }))).sort((a, b) => b.set.score - a.set.score);
function calc() {
  const all = choices(), slabs = E.files.flatMap(f => f.slabs), c = all[E.pick] || all[0]; E.R = null;
  if (c) try { E.R = calcEnvelope(c.f.F, c.set, { ...E.opt, loss: E.loss, slabs }); } catch (e) { console.error(e); say('计算出错：' + e.message, true); }
  if (E.R) say(`算好了：${E.R.rows.length} 行明细。` + (E.R.missing.length ? `有 ${E.R.missing.length} 个参数图上没读到，请在右边填写。` : ''));
  else if (E.files.length && !c) say('没找到一套完整的建筑图（要有一层平面图和立面图）。请放入建筑图。', true);
  out.disabled = !E.R; E.only = null; form(all); files(); show();
}
function files() {
  $('evFiles').innerHTML = E.files.map((f, i) => `<li><span>${esc(f.name)}</span><em>${f.sets.length ? `建筑图，${f.sets.length} 套` : f.slabs.length ? `结构图，读到 ${f.slabs.length} 块楼板` : '没读到能用的内容'}</em><button type="button" data-i="${i}" aria-label="移除 ${esc(f.name)}">移除</button></li>`).join('');
}
$('evFiles').onclick = e => { const b = e.target.closest('button'); if (!b) return; E.files.splice(+b.dataset.i, 1); E.pick = 0; if (!E.files.length) say('自动分辨哪张是建筑图、哪张是结构图。'); calc(); };

const PARAM = { brick: '砖墙高度 m', eave: '檐口标高 m', ridge: '屋脊标高 m', ground: '室外地坪标高 m', slope: '屋面坡度（5% 填 0.05）', outMod: '外板板宽 m', inMod: '内板板宽 m' };
function form(all) {
  const R = E.R; $('evLossBox').hidden = !R; if (!R) { $('evForm').innerHTML = '<p class="note">放入图纸后，这里列出从图上读到的参数，可以改。</p>'; return; }
  const name = (c, i) => `${c.set.name}（第 ${i + 1} 套，${c.set.views.length} 张图）` + (new Set(all.map(a => a.f)).size > 1 ? ' · ' + c.f.name : '');
  $('evForm').innerHTML = (all.length > 1 ? `<label class="wide">图里有 ${all.length} 套建筑图，算哪一套<select data-k="set">${all.map((c, i) => `<option value="${i}"${i === E.pick ? ' selected' : ''}>${esc(name(c, i))}</option>`).join('')}</select></label>` : '')
    + `<label title="填了，墙长和屋面按“轴线长 + 两边墙檩高度”算；不填，按图上外墙线">墙檩高度 m（不填按外墙线）<input type="number" step="0.01" min="0" max="1" data-k="purlin" value="${esc(E.opt.purlin ?? '')}" placeholder="例如 0.25"></label>`
    + Object.entries(PARAM).map(([k, t]) => { const v = R.P[k], src = R.notes.find(n => n.k === k)?.src || ''; return `<label class="${v == null ? 'need' : ''}" title="${esc(src)}">${t}${v == null ? '：图上没读到' : ''}<input type="number" step="any" data-k="${k}" value="${v ?? ''}"></label>`; }).join('');
  $('evLoss').innerHTML = ITEMS.filter(i => i[4] !== 1 || E.loss[i[0]] != null).map(([k, , n]) => `<label>${esc(n)}<input type="number" step="0.005" min="1" max="2" data-l="${k}" value="${R.loss[k]}"></label>`).join('');
}
$('evForm').onchange = e => { const k = e.target.dataset.k; if (!k) return; if (k === 'set') { E.pick = +e.target.value; E.opt = E.opt.purlin ? { purlin: E.opt.purlin } : {}; } else if (e.target.value === '') delete E.opt[k]; else E.opt[k] = e.target.value; calc(); };
$('evLoss').onchange = e => { const k = e.target.dataset.l, v = +e.target.value; if (!k) return; if (v >= 1) E.loss[k] = v; else delete E.loss[k]; calc(); };

// ---------- 显示 ----------
const table = (head, rows) => `<table><thead><tr>${head.map(h => `<th scope="col"${h[1] ? ` class="${h[1]}"` : ''}>${h[0]}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
function sumView(R) {
  let sec = ''; const rows = [];
  for (const [k, s, name, unit] of R.items) {
    if (s !== sec) rows.push(`<tr class="sec"><td colspan="6">${esc(sec = s)}</td></tr>`);
    const has = R.rows.some(r => r.key === k && r.n), lack = R.lack[k];
    rows.push(`<tr class="${lack ? 'miss' : has ? 'go' : 'zero'}" data-k="${has ? k : ''}"><td>${has ? `<button type="button" title="看明细">${esc(name)}</button>` : esc(name)}</td><td>${unit}</td><td class="n">${lack ? '没算' : fmt(R.sum[k])}</td><td class="n">${lack ? '' : fmt(R.sum[k] * R.loss[k])}</td><td class="opt">${esc(R.mat[k])}</td><td class="opt">${lack ? '缺参数：' + esc(lack.join('、')) : has ? '' : '图上没找到'}</td></tr>`);
  }
  return table([['分项'], ['单位'], ['净量', 'n'], ['含损耗量', 'n'], ['材质做法（图上说明）', 'opt'], ['备注', 'opt']], rows);
}
function detView(R) {
  const rows = [];
  for (const [k, , name, unit] of R.items) { if (E.only && E.only !== k) continue; const L = R.rows.filter(r => r.key === k); if (!L.length) continue;
    rows.push(`<tr class="sec"><td colspan="5">${esc(name)}</td><td class="n">${fmt(R.sum[k])} ${unit}</td><td class="opt"></td></tr>`);
    for (const r of L) rows.push(`<tr class="${r.n < 0 ? 'neg' : ''}"><td>${esc(r.where)}</td><td class="n">${r.a == null ? '' : fmt(r.a, 3)}</td><td class="n">${r.b == null ? '' : fmt(r.b, 3)}</td><td class="n">${r.n}</td><td class="n">${fmt(r.v)}</td><td>${unit}</td><td class="opt">${esc(r.src)}</td></tr>`); }
  return (E.only ? '<p style="margin:10px 14px"><button type="button" class="btn" data-all>显示全部分项</button></p>' : '') + table([['部位'], ['长/周长 m', 'n'], ['宽/高 m', 'n'], ['个数', 'n'], ['工程量', 'n'], ['单位'], ['依据', 'opt']], rows);
}
function chkView(R) {
  const line = a => `<tr${a.c ? ` class="${a.c}"` : ''}>${a.t.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`, H = a => a.map(x => [x]), none = '<p class="note">没有。</p>';
  return '<h3>推算项（图上没有直接依据，请确认）</h3>' + (R.infer.length ? table(H(['项目', '数量', '说明']), R.infer.map(c => line({ t: [c.what, c.v, c.why] }))) : none)
    + '<h3>图纸互相对不上的地方</h3>' + (R.conf.length ? table(H(['项目', '一处', '另一处', '清单用的', '为什么', '差多少']), R.conf.map(c => line({ t: [c.what, c.x, c.y, c.used, c.why, c.diff] }))) : none)
    + '<h3>用到的参数</h3>' + table(H(['参数', '数值', '单位', '出处']), R.notes.map(n => line({ t: [n.name, n.v, n.unit, n.src] })))
    + '<h3>文字和图形两路核对</h3>' + table(H(['项目', '第一路', '第二路', '结果']), [...R.check].sort((a, b) => a.ok - b.ok).map(c => line({ c: c.ok ? '' : 'neg', t: [c.what, c.a, c.b, c.ok ? '一致' : '不一致'] })))
    + '<h3>算法口径</h3><ul>' + R.rules.map(t => `<li>${esc(t)}</li>`).join('') + '</ul>';
}
function show() {
  const R = E.R, n = R ? R.infer.length + R.conf.length : 0; $('evFlag').hidden = !n; $('evFlag').textContent = n;
  for (const b of $('evTabs').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.t === E.tab));
  $('evBody').innerHTML = !R ? '<div class="ev-empty">放入建筑图后，这里显示围护清单。和结构算量互不影响。</div>' : E.tab === 'sum' ? sumView(R) : E.tab === 'det' ? detView(R) : chkView(R);
  $('evBody').scrollTop = 0;
}
$('evTabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; E.tab = b.dataset.t; E.only = null; show(); };
$('evBody').onclick = e => { if (e.target.closest('[data-all]')) { E.only = null; show(); return; } const r = e.target.closest('tr.go'); if (r) { E.only = r.dataset.k; E.tab = 'det'; show(); } };

// ---------- 导出 ----------
out.onclick = async () => {
  if (!E.R) return; if (!window.XLSX) { say('Excel 组件未加载，请刷新页面重试。', true); return; }
  const data = window.XLSX.write(envelopeBook(window.XLSX, E.R), { type: 'array', bookType: 'xlsx' }), name = `${E.R.name.replace(/[\\/:*?"<>|]/g, '-')}-围护清单.xlsx`;
  const blob = new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  try { // 在 Claude 里打开时用它的下载功能，和结构算量一样
    const dl = window.claude?.use ? await Promise.race([window.claude.use('downloads'), new Promise(r => setTimeout(() => r(null), 4000))]) : null;
    if (dl) { await dl.save({ filename: name, data: blob }); return; }
  } catch (e) { console.warn(e); }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
};
