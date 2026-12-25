// 围护算量页面。自己的上传、参数、清单和导出，只和结构算量共用解析引擎，不读也不改结构算量的数据。
import { Dwg_File_Type, LibreDwg } from './lib/dist/libredwg-web.js';
import { sheetsOf, slabsOf, calcEnvelope, ITEMS } from './envelope-calc.js';
import { whyNot } from './envelope-read.js';
import { envelopeBook } from './envelope-xlsx.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, d = 2) => v == null || !isFinite(v) ? '' : Number(v).toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: d });
const icon = id => `<svg class="ico" aria-hidden="true"><use href="#${id}"/></svg>`;
const HASH = '#weihu';

const css = document.createElement('style');
css.textContent = `
.mode { display:inline-flex; padding:4px; gap:4px; border-radius:10px; background:var(--group); border:1px solid var(--control); margin-left:10px }
.mode button { padding:0 20px; height:36px; border-radius:7px; color:var(--group-ink); font-size:15px }
.mode button[aria-pressed=true] { background:var(--main); color:var(--on-main); box-shadow:var(--shadow) }
.ev-hint { flex:none; display:flex; align-items:center; gap:12px; flex-wrap:wrap; padding:12px 16px; border:1px solid var(--main); border-radius:var(--radius); background:var(--wash); font-size:14px }
.ev-hint p { flex:1; min-width:220px } .ev-hint .btn { white-space:normal; padding:7px 14px }
.ev-ask { border:1px solid var(--yellow); background:var(--yellow-bg); border-radius:7px; padding:10px 12px; display:grid; gap:9px }
.ev-ask > b { color:var(--yellow) }
.ev-ask small { color:var(--muted); font-size:12px }
.ev-ask .btn { min-height:28px; padding:2px 10px; font-size:12px; justify-self:start; white-space:normal; text-align:left }
.ev-steps { display:inline-block; text-align:left; margin:12px 0 0; padding-left:20px; line-height:2 }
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
.ev-opt { display:inline-flex; align-items:center; gap:6px; margin-left:10px; font-size:12px; cursor:pointer } .ev-opt input { width:17px; height:17px; margin:0 }
.ev-pick2 { height:30px; margin-left:8px; font-size:12px; max-width:120px } td>.ev-pick2:first-child { margin-left:0 }
.ev-body tr.grp td { background:var(--yellow-bg); color:var(--yellow); font-weight:600; border-top:2px solid var(--grid) }
.ev-body td button { font-weight:500; text-align:left; white-space:normal }
.ev-body h3 { margin:16px 14px 6px } .ev-body h3+p { margin:0 14px 10px } .ev-body ul { margin:0 14px 14px; padding-left:20px }
.ev-empty { padding:40px 20px; text-align:center; color:var(--muted) }
@media(max-width:1099px) { .ev-top { grid-template-columns:minmax(0,1fr) } .ev-out { flex:none; height:max(460px,75vh) } }
@media(max-width:640px) { .mode { order:3; margin:0; width:100% } .mode button { flex:1 } .ev-body .opt { display:none } .ev-body td, .ev-body th { padding:6px } .ev-drop { flex-wrap:wrap } }`;
document.head.appendChild(css);

const blank = () => `<div class="ev-empty"><b>${E.files.length ? choices().length ? '还缺结构图，所以先没算' : '还缺建筑图，所以清单是空的' : '还没有图纸，所以清单是空的'}</b><br><ol class="ev-steps"><li>点左上的“选择图纸”，或把图拖进去：建筑方案图、建筑提资图都可以</li><li>结构图也要放，用来核对；确实没有，就点“我只有建筑图，继续算”</li><li>右边黄框里列出图上没写的数，填好或点一下确认</li><li>看清单，点右上角导出</li></ol></div>`;
const html = s => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstElementChild; };
const mode = html(`<div class="mode" role="group" aria-label="算量内容"><button type="button" data-m="">结构算量</button><button type="button" data-m="env">围护算量</button></div>`);
document.querySelector('.appbar h1').after(mode);
const out = html(`<button class="btn primary" type="button" id="envXlsx" disabled>${icon('i-down')} 导出围护清单</button>`);
document.getElementById('xlsx').after(out);
const main = html(`<main id="envMain">
  <div class="ev-hint" id="evHint" role="status" hidden></div>
  <div class="ev-top">
    <section class="ev-box card" aria-label="围护图纸">
      <label class="ev-drop" id="evDrop"><input id="evFile" class="visually-hidden" type="file" accept=".dwg,.dxf" multiple aria-label="选择建筑图和结构图，可多选">
        <span><b>把建筑图和结构图一起拖进来</b><span id="evStatus" role="status" aria-live="polite">自动分辨哪张是建筑图、哪张是结构图。</span></span><span class="ev-pick">选择图纸</span></label>
      <ul class="ev-files" id="evFiles"></ul>
      <p class="note">建筑图用来算围护分项，结构图用来核对轴网、墙檩、标高、楼板边线、屋面檩条和梁，对不上会提示。只有建筑图时要点一下确认才会算。</p>
    </section>
    <section class="ev-box card" aria-label="围护参数"><h2 class="rowtitle">${icon('i-sliders')} 围护参数</h2><div class="ev-ask" id="evAsk" hidden></div><div class="ev-form" id="evForm"><p class="note">放入图纸后，这里列出从图上读到的参数，可以改。</p></div>
      <details id="evLossBox" hidden><summary>损耗系数</summary><div class="ev-form" id="evLoss" style="margin-top:10px"></div></details></section>
  </div>
  <section class="ev-out card" aria-label="围护算量结果">
    <div class="ev-tabs" id="evTabs"><button type="button" data-t="sum" aria-pressed="true">围护汇总</button><button type="button" data-t="det" aria-pressed="false">围护明细</button><button type="button" data-t="scp" aria-pressed="false">范围划分 <i id="evAskN" hidden></i></button><button type="button" data-t="chk" aria-pressed="false">推算和冲突 <i id="evFlag" hidden></i></button></div>
    <div class="ev-body" id="evBody" tabindex="0" role="region" aria-label="围护清单"></div>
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
  E.busy = true; const failed = []; let fresh = false;
  try {
    say('正在加载解析引擎…'); const lib = await engine();
    for (const f of list) {
      say(`正在读取 ${f.name}（${(f.size / 1048576).toFixed(1)} MB）…`); await rest();
      try {
        const dwg = lib.dwg_read_data(await f.arrayBuffer(), /\.dxf$/i.test(f.name) ? Dwg_File_Type.DXF : Dwg_File_Type.DWG);
        if (!dwg) throw new Error('文件打不开，可能加密、损坏或版本不支持');
        const db = lib.convert(dwg); try { lib.dwg_free(dwg); } catch (e) { /* 忽略 */ }
        const slabs = slabsOf(db), { F, sets, struct } = sheetsOf(db), arch = sets.length > 0 && !slabs.length, st = !arch && (struct.is || slabs.length) ? struct : null;
        E.files = E.files.filter(o => o.name !== f.name); fresh ||= arch; E.files.push({ name: f.name, file: f, slabs, struct: st, F: arch ? F : null, sets: arch ? sets : [], why: !arch && !st ? whyNot(F) : '' });
      } catch (e) { console.error(e); failed.push(`${f.name}：${e.message}`); }
    }
    if (fresh) { E.pick = 0; E.opt = E.opt.purlin ? { purlin: E.opt.purlin } : {}; } calc();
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
  const struct = E.files.map(f => f.struct).filter(Boolean), wait = c && !struct.length && !E.archOnly;
  if (c && !wait) try { E.R = calcEnvelope(c.f.F, c.set, { ...E.opt, loss: E.loss, slabs, struct }); } catch (e) { console.error(e); say('计算出错：' + e.message, true); }
  if (E.R) say(`算好了：${E.R.rows.length} 行明细。` + (E.R.missing.length ? `还有 ${E.R.missing.length} 样图上没写，请在右边黄框里填或确认。` : ''));
  else if (wait) say('还缺结构图。围护量要拿结构图核对，请再放入结构图。', true);
  else if (E.files.length && !c) say('没找到建筑图（要有一层平面图和立面图），请再放入建筑图。' + E.files.filter(f => f.why).map(f => `${f.name}：${f.why}。`).join(''), true);
  onlyStruct(!!E.files.length && !c); if (wait) needStruct(); else if (E.R?.struct && !E.R.struct.none && !E.R.struct.same) warnStruct(E.R.struct);
  out.disabled = !E.R; E.only = null; form(all); files(); show();
}
function files() {
  $('evFiles').innerHTML = E.files.map((f, i) => `<li><span>${esc(f.name)}</span><em>${f.sets.length ? `建筑图，${f.sets.length} 套` : f.struct ? `结构图${[f.slabs.length && `，${f.slabs.filter(s => !s.hole).length} 块楼板`, f.struct.purlins.length && '，屋面檩条', f.struct.plans.length && '，刚架布置'].filter(Boolean).join('')}` : '没读到能用的内容'}</em><button type="button" data-i="${i}" aria-label="移除 ${esc(f.name)}">移除</button></li>`).join('');
}
$('evFiles').onclick = e => { const b = e.target.closest('button'); if (!b) return; E.files.splice(+b.dataset.i, 1); E.pick = 0; delete E.opt.scope; delete E.opt.kindScope; delete E.opt.itemScope; delete E.opt.otherScope; if (!E.files.length) { E.archOnly = false; say('自动分辨哪张是建筑图、哪张是结构图。'); } calc(); };

const PARAM = { brick: '砖墙高度 m', eave: '檐口标高 m', ridge: '屋脊标高 m', ground: '室外地坪标高 m', slope: '屋面坡度（5% 填 0.05）', outMod: '外板板宽 m', inMod: '内板板宽 m' };
function askBox(R) {
  const box = $('evAsk'), L = R?.asks || []; box.hidden = !L.length; if (!L.length) return;
  box.innerHTML = `<b>${R.missing.length ? `图上没写，请填或确认（还差 ${R.missing.length} 样）` : L.some(a => E.opt[a.k] == null) ? '请填或确认' : '图上没写，已按您填的算'}</b><div class="ev-form">` + L.map(a => { const v = E.opt[a.k] ?? '';
    return `<label>${esc(a.label)}<input ${a.text ? 'type="text" placeholder="例如 6×0.5×100"' : 'type="number" step="any" min="0"'} data-k="${a.k}" value="${esc(v)}"><small>${esc(a.why)}</small>${a.hint != null && String(v) !== String(a.hint) ? `<button type="button" class="btn" data-use="${a.k}">图上量到 ${esc(a.hint)}，用它</button>` : ''}</label>`; }).join('')
    + '</div>';
}
function form(all) {
  const R = E.R; askBox(R); $('evLossBox').hidden = !R; if (!R) { $('evForm').innerHTML = '<p class="note">放入图纸后，这里列出从图上读到的参数，可以改。</p>'; return; }
  const name = (c, i) => `${c.set.name}（第 ${i + 1} 套，${c.set.views.length} 张图）` + (new Set(all.map(a => a.f)).size > 1 ? ' · ' + c.f.name : '');
  $('evForm').innerHTML = (all.length > 1 ? `<label class="wide">图里有 ${all.length} 套建筑图，算哪一套<select data-k="set">${all.map((c, i) => `<option value="${i}"${i === E.pick ? ' selected' : ''}>${esc(name(c, i))}</option>`).join('')}</select></label>` : '')
    + (R.asks.some(a => a.k === 'purlin') ? '' : `<label title="填了，墙长和屋面按“轴线长 + 两边墙檩高度”算；不填，按图上外墙线">墙檩高度 m（不填按外墙线）<input type="number" step="0.01" min="0" max="1" data-k="purlin" value="${esc(E.opt.purlin ?? '')}" placeholder="例如 0.25"></label>`)
    + Object.entries(PARAM).filter(([k]) => !R.asks.some(a => a.k === k)).map(([k, t]) => { const v = R.P[k], src = R.notes.find(n => n.k === k)?.src || ''; return `<label class="${v == null ? 'need' : ''}" title="${esc(src)}">${t}${v == null ? '：图上没读到' : ''}<input type="number" step="any" data-k="${k}" value="${v ?? ''}"></label>`; }).join('');
  $('evLoss').innerHTML = ITEMS.filter(i => i[4] !== 1 || E.loss[i[0]] != null).map(([k, , n]) => `<label>${esc(n)}<input type="number" step="0.005" min="1" max="2" data-l="${k}" value="${R.loss[k]}"></label>`).join('');
}
$('evAsk').onclick = e => { const b = e.target.closest('[data-use]'); if (!b) return; e.preventDefault(); const a = E.R.asks.find(a => a.k === b.dataset.use); E.opt[a.k] = String(a.hint); calc(); };
$('evAsk').onchange = $('evForm').onchange = e => { const k = e.target.dataset.k; if (!k) return; if (k === 'set') { E.pick = +e.target.value; E.opt = E.opt.purlin ? { purlin: E.opt.purlin } : {}; } else if (e.target.value === '') delete E.opt[k]; else E.opt[k] = e.target.value; calc(); };
$('evLoss').onchange = e => { const k = e.target.dataset.l, v = +e.target.value; if (!k) return; if (v >= 1) E.loss[k] = v; else delete E.loss[k]; calc(); };

// ---------- 显示 ----------
const table = (head, rows) => `<table><thead><tr>${head.map(h => `<th scope="col"${h[1] ? ` class="${h[1]}"` : ''}>${h[0]}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
// 范围：我们范围 / 待确认 / 不在范围。待确认和不在范围的照样列出来，不计入我们范围的量
const SC = { in: '我们范围', ask: '请您分辨', proj: '看项目定', cut: '只算开洞和收边', out: '不在我们范围' }, itemCls = (R, k) => { const op = R.options.find(o => o.key === k); return op ? op.on ? 'in' : 'ask' : R.itemScope[k].cls; };
const pick = (attr, id, cls, auto) => `<select class="ev-pick2" ${attr}="${esc(id)}" aria-label="归哪一类">${(auto === 'ask' || auto === 'proj' ? [auto, 'in', 'out'] : cls === 'ask' ? ['ask', 'in', 'out'] : ['in', 'out']).map(c => `<option value="${c}"${c === cls ? ' selected' : ''}>${SC[c]}</option>`).join('')}</select>`;
const kinds = (R, cls) => { const M = new Map(); for (const q of R.scope) if (q.cls === cls) { const m = M.get(q.kind) || M.set(q.kind, { kind: q.kind, unit: q.unit, n: 0, v: 0, mat: new Set(), matU: new Set(), why: new Map() }).get(q.kind); m.n += q.n; m.v += q.v; m.mat.add(q.matD); m.matU.add(q.matU); m.why.set(q.why.replace(/顶到 [\d.]+m，|高 [\d.]+m，|；图上.*$/g, ''), 1); } return [...M.values()]; };
const num1 = k => /门|窗|百叶/.test(k) ? '樘' : '处';
// 每一种窗洞口：多大、扣没扣、扣多少、收边多少。先列扣了的，再列按规则不扣的，要核对的排最前
function holeTable(L) {
  const od = ['要核对', '待填', '扣了', '按规则不扣', '不用扣'], z = (v, d) => v ? fmt(v) : d, T = k => L.reduce((t, q) => t + q.cut[k], 0), rows = [];
  for (const res of od) { const G = L.filter(q => q.res === res); if (!G.length) continue; rows.push(`<tr class="sec"><td colspan="11">${{ '要核对': '要核对：分不清在不在彩板上', '待填': '缺参数，填了才算', '扣了': '扣了板', '按规则不扣': '按规则不扣，不是漏扣', '不用扣': '不用扣：洞不在彩板上' }[res]}，${G.reduce((t, q) => t + q.n, 0)} 个</td></tr>`);
    for (const q of G) rows.push(`<tr><td>${esc(q.name)}<br><small>${q.wm}×${q.hm}m</small></td><td>${esc(q.where)}</td><td class="n">${fmt(q.wm * q.hm)}</td><td class="n">${q.n}</td><td>${q.res}</td><td class="n">${z(q.cut.outer, '')}</td><td class="n">${z(q.cut.wool, '')}</td><td class="n">${z(q.cut.inner, '')}</td><td class="n">${z(q.cut.oTrim, '')}</td><td class="n">${z(q.cut.nTrim, '')}</td><td class="opt">${esc(q.why)}</td></tr>`); }
  rows.push(`<tr class="sec"><td colspan="3">合计</td><td class="n">${L.reduce((t, q) => t + q.n, 0)}</td><td></td>${['outer', 'wool', 'inner', 'oTrim', 'nTrim'].map(k => `<td class="n">${fmt(T(k))}</td>`).join('')}<td class="opt"></td></tr>`);
  return '<div style="overflow-x:auto"><h3>窗洞口、百叶洞口、洞口：彩板扣了多少，收边多少</h3><p class="note" style="margin:4px 14px 10px">这些数已经在外墙板、保温棉、内板和门窗收边里了，这里只是拆开给您核对，不另外计入。门的开洞扣减和收边在明细里。</p>' + table([['名称'], ['在哪'], ['单樘 ㎡', 'n'], ['个数', 'n'], ['扣不扣'], ['扣外板 ㎡', 'n'], ['扣保温棉 ㎡', 'n'], ['扣内板 ㎡', 'n'], ['外板收边 m', 'n'], ['内板收边 m', 'n'], ['为什么', 'opt']], rows) + '</div>';
}
function scopeView(R) {
  let h = '<p class="note" style="margin:10px 14px">门按装在什么墙上分：装在彩板墙、钢结构上（或跨到上面）的是我们范围；全在砖墙里、装在土建墙或轻质隔墙上的不在我们范围。窗和百叶拆成两样：<b>窗体、百叶本体</b>看项目定，默认不计入，要算就选“我们范围”；<b>窗洞口、百叶洞口</b>只用来算彩板的开洞扣减和收边，扣没扣、为什么都写在“窗洞口”那张表里。图上打了五角星的拿来核对，没有五角星也照样分。改了只变它自己的面积，收边和扣板按墙上有洞照算，不跟着变。</p>';
  for (const cls of ['ask', 'in', 'proj', 'cut', 'out']) { const L = R.scope.filter(q => q.cls === cls);
    if (cls === 'cut') { if (L.length) h += holeTable(L); continue; }
    h += `<h3>${SC[cls]}${cls === 'in' ? '（已计入）' : '（没计入）'}</h3>`; if (!L.length) { h += '<p class="note">没有。</p>'; continue; }
    const rows = []; for (const m of kinds(R, cls)) { rows.push(`<tr class="sec"><td colspan="4">${m.kind}，小计${L.some(q => q.kind === m.kind && q.auto === 'proj') ? '（右边可以整类改）' : ''}</td><td class="n">${m.n} ${num1(m.kind)}</td><td class="n">${fmt(m.v)} ${m.unit}</td><td>${L.some(q => q.kind === m.kind && q.auto === 'proj') ? pick('data-kind', m.kind, cls, 'proj') : ''}</td><td class="opt"></td></tr>`); for (const q of L.filter(q => q.kind === m.kind)) rows.push(`<tr><td>${esc(q.name)}${q.size ? `<br><small>${esc(q.size)}</small>` : ''}</td><td>${esc(q.where)}</td>${mm({ d: q.matD, u: q.matU })}<td class="n">${q.n}</td><td class="n">${fmt(q.v)}</td><td>${q.fixed ? SC[q.cls] : pick('data-scope', q.id, q.cls, q.auto)}</td><td class="opt">${esc(q.why)}${q.pick ? '（您改过）' : ''}</td></tr>`); }
    h += table([['名称'], ['在哪'], ['图上做法', 'opt'], ['我们的做法', 'opt'], ['个数', 'n'], ['面积 ㎡', 'n'], ['归哪一类'], ['为什么', 'opt']], rows); }
  return h;
}
const mm = m => `<td class="opt">${esc(m?.d || '')}</td><td class="opt">${esc(m?.u || '')}</td>`;
function sumView(R) {
  const seen = k => { const kd = { door: '门' }[k], L = kd ? R.scope.filter(q => q.kind === kd) : []; return L.length ? `图上有 ${L.reduce((t, q) => t + q.n, 0)} 樘，都在下面的“请您分辨”或“不计入”里` : ''; }, rows = []; for (const cls of ['in', 'ask', 'proj', 'cut', 'out']) { let sec = ''; const I = R.items.filter(i => itemCls(R, i[0]) === cls), K = cls === 'in' ? [] : kinds(R, cls), OT = R.others.filter(q => q.cls === cls); if (!I.length && !K.length && !OT.length) continue; if (cls !== 'in') rows.push(`<tr class="grp"><td colspan="7">${cls === 'ask' ? '请您分辨：图上有，是不是我们范围请您定，下面的数没有计入我们范围' : cls === 'proj' ? '看项目定：窗体、百叶本体单独列项，默认没有计入我们范围' : cls === 'cut' ? '窗洞口、百叶洞口、洞口：只用来算彩板的开洞扣减和收边，已经算在上面的板和收边里，这里的面积不计入' : '不计入：不在我们范围，或方案图没提归谁做的，单独列出'}</td></tr>`);
  for (const [k, s, name, unit] of I) {
    if (s !== sec) rows.push(`<tr class="sec"><td colspan="7">${esc(sec = s)}</td></tr>`);
    const has = R.rows.some(r => r.key === k && r.n), lack = R.lack[k], op = R.options.find(o => o.key === k), box = op && !lack ? `<label class="ev-opt"><input type="checkbox" data-opt="${k}"${op.on ? ' checked' : ''}>${op.on ? '已计入' : `要做就勾选（图上量 ${fmt(op.v)}㎡）`}</label>` : '';
    rows.push(`<tr class="${lack ? 'miss' : has ? 'go' : 'zero'}" data-k="${has ? k : ''}"><td>${has ? `<button type="button" title="看明细">${esc(name)}</button>` : esc(name)}${box}${R.itemScope[k].auto === 'ask' || R.itemScope[k].pick ? pick('data-item', k, R.itemScope[k].cls, R.itemScope[k].auto) : ''}</td><td>${unit}</td><td class="n">${lack ? '待填' : fmt(R.sum[k])}</td><td class="n">${lack ? '' : fmt(R.sum[k] * R.loss[k])}</td>${mm(R.mats[k])}<td class="opt">${lack ? '要填或确认：' + esc(lack.join('、')) : has || op ? esc([R.remark[k], cls === 'in' ? '' : R.itemScope[k].why].filter(Boolean).join('；')) : seen(k) || '图上没找到'}</td></tr>`);
  }
    for (const m of K) rows.push(`<tr class="go" data-k="@scope"><td><button type="button" title="看每一樘归哪类">${m.kind}（${SC[cls]}）</button></td><td>${m.unit}</td><td class="n">${fmt(m.v)}</td><td class="n"></td>${mm({ d: [...m.mat].join('；'), u: [...m.matU].join('；') })}<td class="opt">${m.n} ${num1(m.kind)}。${esc([...m.why.keys()].slice(0, 3).join('；'))}</td></tr>`);
    for (const q of OT) rows.push(`<tr class="go"><td>${esc(q.name)}${pick('data-other', q.name, q.cls, q.auto)}</td><td>${q.unit}</td><td class="n">${q.v == null ? '没量出来' : fmt(q.v)}</td><td class="n"></td>${mm({ d: q.matD, u: q.matU })}<td class="opt">${esc((cls === 'in' ? '您选了我们范围；要另外报，没并进上面的合计。' : '') + q.why)}</td></tr>`); }
  return table([['分项'], ['单位'], ['净量', 'n'], ['含损耗量', 'n'], ['图上做法', 'opt'], ['我们的做法', 'opt'], ['备注', 'opt']], rows);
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
  const ST = R.struct, st = !ST ? '' : '<h3>建筑图和结构图核对</h3>' + (ST.none ? '<p class="note">没放结构图，都没核。下面的数量只按建筑图算，可能有偏差。</p>' : table(H(['项目', '建筑图', '结构图', '结果', '说明']), ST.rows.map(r => line({ c: r.res === '不一致' ? 'neg' : '', t: [r.what, r.a, r.b, r.res, r.why] }))));
  const op = R.options.filter(o => o.rows.length).map(o => `<h3>${esc(o.name)}（${o.on ? '已勾选，计入' : '没勾选，不计入'}）</h3><p class="note">${esc(o.why)}。合计 ${fmt(o.v)}${o.unit}。</p>` + table(H(['部位', '长 m', '高 m', '依据']), o.rows.map(r => line({ t: [r[0], fmt(r[1], 3), fmt(r[2], 3), r[4]] })))).join('');
  return st + op + (R.skipped?.length ? '<h3>没算的东西（规则要求，网站还不会自动算；汇总表下面也列了）</h3>' + table(H(['项目', '图上情况', '说明']), R.skipped.map(c => line({ t: c }))) : '') + '<h3>推算项（图上没有直接依据，请确认）</h3>' + (R.infer.length ? table(H(['项目', '数量', '说明']), R.infer.map(c => line({ t: [c.what, c.v, c.why] }))) : none)
    + '<h3>图纸互相对不上的地方</h3>' + (R.conf.length ? table(H(['项目', '一处', '另一处', '清单用的', '为什么', '差多少']), R.conf.map(c => line({ t: [c.what, c.x, c.y, c.used, c.why, c.diff] }))) : none)
    + '<h3>用到的参数</h3>' + table(H(['参数', '数值', '单位', '出处']), R.notes.map(n => line({ t: [n.name, n.v, n.unit, n.src] })))
    + '<h3>文字和图形两路核对</h3>' + table(H(['项目', '第一路', '第二路', '结果']), [...R.check].sort((a, b) => a.ok - b.ok).map(c => line({ c: c.ok ? '' : 'neg', t: [c.what, c.a, c.b, c.ok ? '一致' : '不一致'] })))
    + '<h3>算法口径</h3><ul>' + R.rules.map(t => `<li>${esc(t)}</li>`).join('') + '</ul>';
}
function show() {
  const R = E.R, n = R ? R.infer.length + R.conf.length + (R.struct?.rows.filter(r => r.res === '待确认').length || 0) : 0; $('evFlag').hidden = !n; $('evFlag').textContent = n; const n2 = R ? R.scope.filter(q => q.cls === 'ask' || q.chk).length : 0; $('evAskN').hidden = !n2; $('evAskN').textContent = n2;
  for (const b of $('evTabs').querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.t === E.tab));
  $('evBody').innerHTML = !R ? blank() : E.tab === 'sum' ? sumView(R) : E.tab === 'det' ? detView(R) : E.tab === 'scp' ? scopeView(R) : chkView(R);
  $('evBody').scrollTop = 0;
}
$('evTabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; E.tab = b.dataset.t; E.only = null; show(); };
$('evBody').onchange = e => { const d = e.target.dataset, top = $('evBody').scrollTop, set = (g, k) => { E.opt[g] = { ...E.opt[g], [k]: e.target.value }; calc(); $('evBody').scrollTop = top; }; if (d.kind) { for (const q of E.R.scope) if (q.kind === d.kind && E.opt.scope) delete E.opt.scope[q.id]; return set('kindScope', d.kind); } if (d.scope) return set('scope', d.scope); if (d.item) return set('itemScope', d.item); if (d.other) return set('otherScope', d.other); const k = d.opt; if (!k) return; if (e.target.checked) E.opt[k] = true; else delete E.opt[k]; calc(); };
$('evBody').onclick = e => { if (e.target.closest('.ev-opt, .ev-pick2')) return; if (e.target.closest('[data-all]')) { E.only = null; show(); return; } const r = e.target.closest('tr.go'); if (r?.dataset.k === '@scope') { E.tab = 'scp'; show(); } else if (r?.dataset.k) { E.only = r.dataset.k; E.tab = 'det'; show(); } };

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

// ---------- 放错页时提示，点一下带着图切过去 ----------
const go = env => mode.querySelector(`[data-m="${env ? 'env' : ''}"]`).click();
const onStruct = html('<div class="ev-hint" id="evTip" role="status" hidden></div>');
document.querySelector('main:not(#envMain)').prepend(onStruct);
let dropped = [], checked = null;
const keep = l => { if (l?.length) { dropped = [...l]; checked = null; onStruct.hidden = true; } };
$('file').addEventListener('change', e => keep(e.target.files));
$('drop').addEventListener('drop', e => keep(e.dataTransfer.files));
// 只读结构页已经读进来的图，看它是不是建筑图；不改结构算量的任何数据
function look() {
  const S = window.__S; if (!S?.db || !dropped.length || checked === S.db || /正在|读取/.test($('status').textContent)) return; checked = S.db;
  const none = !S.rows?.length; let arch = false; if (none) try { arch = sheetsOf(S.db).sets.length > 0; } catch (e) { console.warn(e); }
  if (none && arch) tip(onStruct, '<b>这是建筑图，不是结构图。</b>建筑图算围护量，请切到“围护算量”。', '切到围护算量，直接算这张图', () => { go(true); add(dropped); });
  else if (!none && dropped.length > 1) tip(onStruct, '这次放了几张图。里面有建筑图的话，还可以算围护量。', '带着这些图去围护算量', () => { go(true); add(dropped); });
}
function tip(box, text, label, act) { box.innerHTML = `<p>${text}</p><button type="button" class="btn primary">${label}</button>`; box.hidden = false; box.querySelector('button').onclick = () => { box.hidden = true; act(); }; }
new MutationObserver(() => setTimeout(look, 300)).observe($('status'), { childList: true, characterData: true, subtree: true });
const needStruct = () => tip($('evHint'), '<b>还缺结构图，先没算。</b>围护量要拿结构图核对轴网、墙檩、标高、楼板边线、屋面檩条和梁。请把结构图也拖进来，可以一次放几张。', '我只有建筑图，继续算', () => { E.archOnly = true; calc(); });
const warnStruct = s => { const box = $('evHint'), r = s.rows.filter(r => /轴网/.test(r.what) && r.res === '不一致'); box.innerHTML = `<p><b>结构图和建筑图的轴网对不上。</b>${r.map(r => esc(`${r.what}：${r.b}`)).join('；')}。可能放错了楼栋的图，请核对；现在的数量按建筑图算。</p>`; box.hidden = false; };
function onlyStruct(yes) {
  const box = $('evHint'), S = E.files.filter(f => f.struct || !f.sets.length); box.hidden = true; if (!yes || !S.length) return;
  tip(box, '<b>这里只有结构图，没有建筑图。</b>算围护量要再放一张建筑图；要算钢构件重量，请切到“结构算量”。', '切到结构算量，直接算这张图', () => { const d = new DataTransfer(); for (const f of S) d.items.add(f.file); go(false); $('file').files = d.files; $('file').dispatchEvent(new Event('change', { bubbles: true })); });
}
show();
