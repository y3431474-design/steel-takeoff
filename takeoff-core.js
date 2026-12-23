import { siteCopies } from './site-copies.js';
import { sharedAxes } from './evidence.js';
import { measureCraneBeams } from './crane-beam.js';
import { readCraneNodes } from './crane-node.js';
import { readSmallPlates } from './small-plates.js';
import { readCanopyNode } from './canopy-node.js';
import { readEmbeds } from './embeds.js';
import { sixValues, compositeIds, createAudit, anchorRE, boltMismatch } from './takeoff-audit.js';
// 钢结构算量核心逻辑：DWG 实体 → 构件表 → 构件长度 → 每米单重/展开面积
// 运行环境：浏览器或 Node（无依赖）。输入为 @mlightcad/libredwg-web 转换后的 DwgDatabase。

export const RHO = 7850;      // kg/m3，与参考 Excel 一致
export const PI = 3.14;       // 参考 Excel 使用 3.14

// ---------- 文本清洗 ----------
export function cleanText(s) {
  if (!s) return '';
  let t = String(s);
  t = t.replace(/\\[ACcFfHhQqTtWwp][^;]*;/g, '')   // \A1; \fArial|b0; 等格式码
       .replace(/\\P/g, '\n').replace(/\\[LlOoKk]/g, '')
       .replace(/\\S([^;]*);/g, '$1').replace(/[{}]/g, '')
       .replace(/%%[cC]/g, 'Φ').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±')
       .replace(/%%1\d\d/g, 'Φ');
  return t.trim();
}

// ---------- 截面规格解析 ----------
// 返回 {kind, dims, text, A(mm2), wPerM(kg/m), sPerM(m2/m), note}
// 热轧槽钢 / 工字钢 国标（GB/T 706）：[h, b, d(腹板厚), 理论重量 kg/m]
const CH_TAB = { '5': [50, 37, 4.5, 5.438], '6.3': [63, 40, 4.8, 6.634], '6.5': [65, 40, 4.3, 6.709], '8': [80, 43, 5, 8.045], '10': [100, 48, 5.3, 10.007], '12': [120, 53, 5.5, 12.059], '12.6': [126, 53, 5.5, 12.318], '14a': [140, 58, 6, 14.535], '14b': [140, 60, 8, 16.733], '16a': [160, 63, 6.5, 17.24], '16': [160, 65, 8.5, 19.752], '16b': [160, 65, 8.5, 19.752], '18a': [180, 68, 7, 20.174], '18': [180, 70, 9, 23.0], '18b': [180, 70, 9, 23.0], '20a': [200, 73, 7, 22.637], '20': [200, 75, 9, 25.777], '20b': [200, 75, 9, 25.777], '22a': [220, 77, 7, 24.999], '22': [220, 79, 9, 28.453], '22b': [220, 79, 9, 28.453], '24a': [240, 78, 7, 26.86], '24b': [240, 80, 9, 30.628], '25a': [250, 78, 7, 27.41], '25b': [250, 80, 9, 31.335], '27a': [270, 82, 7.5, 30.838], '28a': [280, 82, 7.5, 31.427], '28b': [280, 84, 9.5, 35.823], '30a': [300, 85, 7.5, 34.463], '30b': [300, 87, 9.5, 39.173], '32a': [320, 88, 8, 38.083], '32b': [320, 90, 10, 43.107], '36a': [360, 96, 9, 47.814], '36b': [360, 98, 11, 53.466], '40a': [400, 100, 10.5, 58.928], '40b': [400, 102, 12.5, 65.208] };
const I_TAB = { '10': [100, 68, 4.5, 11.261], '12': [120, 74, 5, 13.987], '12.6': [126, 74, 5, 14.223], '14': [140, 80, 5.5, 16.89], '16': [160, 88, 6, 20.513], '18': [180, 94, 6.5, 24.143], '20a': [200, 100, 7, 27.929], '20b': [200, 102, 9, 31.069], '22a': [220, 110, 7.5, 33.07], '22b': [220, 112, 9.5, 36.524], '25a': [250, 116, 8, 38.105], '25b': [250, 118, 10, 42.03], '28a': [280, 122, 8.5, 43.492], '28b': [280, 124, 10.5, 47.888], '32a': [320, 130, 9.5, 52.717], '32b': [320, 132, 11.5, 57.741], '36a': [360, 136, 10, 60.037], '36b': [360, 138, 12, 65.689], '40a': [400, 142, 10.5, 67.598], '40b': [400, 144, 12.5, 73.878], '45a': [450, 150, 11.5, 80.42], '50a': [500, 158, 12, 93.654], '56a': [560, 166, 12.5, 106.316], '63a': [630, 176, 13, 121.407] };
// 热轧 H 型钢只写名义尺寸（HW150X150、HN400X200、HM294X200）：按 GB/T 11263-2017 常用规格补全腹板、翼缘厚度（v63）。
//   [h, b, tw, tf]；键是“类别+名义高x名义宽”，也认实际高宽（HM294X200）。同一名义有几种规格时取最常用的那种，并在 note 里写明“按名义尺寸查表”
const HROLL_TAB = { HW100x100: [100, 100, 6, 8], HW125x125: [125, 125, 6.5, 9], HW150x150: [150, 150, 7, 10], HW175x175: [175, 175, 7.5, 11], HW200x200: [200, 200, 8, 12], HW250x250: [250, 250, 9, 14], HW300x300: [300, 300, 10, 15], HW350x350: [350, 350, 12, 19], HW400x400: [400, 400, 13, 21],
  HM150x100: [148, 100, 6, 9], HM200x150: [194, 150, 6, 9], HM250x175: [244, 175, 7, 11], HM300x200: [294, 200, 8, 12], HM350x250: [340, 250, 9, 14], HM400x300: [390, 300, 10, 16], HM450x300: [440, 300, 11, 18], HM500x300: [488, 300, 11, 18], HM550x300: [544, 300, 11, 15], HM600x300: [588, 300, 12, 20],
  HN100x50: [100, 50, 5, 7], HN125x60: [125, 60, 6, 8], HN150x75: [150, 75, 5, 7], HN175x90: [175, 90, 5, 8], HN200x100: [200, 100, 5.5, 8], HN250x125: [250, 125, 6, 9], HN300x150: [300, 150, 6.5, 9], HN350x175: [350, 175, 7, 11], HN400x150: [400, 150, 8, 13], HN400x200: [400, 200, 8, 13], HN450x150: [450, 150, 9, 14], HN450x200: [450, 200, 9, 14], HN500x200: [500, 200, 10, 16], HN550x200: [550, 200, 10, 16], HN600x200: [600, 200, 11, 17], HN650x300: [650, 300, 12, 20], HN700x300: [700, 300, 13, 24], HN800x300: [800, 300, 14, 26], HN900x300: [900, 300, 16, 28] };
const hrollLookup = (cls, a, b) => { cls = cls.toUpperCase(); const k = cls + a + 'x' + b; if (HROLL_TAB[k]) return HROLL_TAB[k];
  // 实际高宽写法（HM294X200）：同类里高差 ≤ 8、宽相同的那一个
  const c = Object.entries(HROLL_TAB).filter(([kk, v]) => kk.startsWith(cls) && Math.abs(v[0] - a) <= 8 && Math.abs(v[1] - b) <= 4); return c.length === 1 ? c[0][1] : null; };
// 格构柱肢距写在截面后面（v73）：“格2H500x280x8x14-1400”“格2:H700x250x10x16-1500”= 两肢 H500x280x8x14、肢中心距 1400。
//   返回两肢合计的截面（mult=2），limbGap=肢距；没写“格”、只在四个数后面跟“-1400”的，也必须有肢数（2H…）才认
const LATRE = /^(?:格构柱|格构|格)?\s*[:：]?\s*([2-4])\s*[:：]?\s*((?:WH|BH|HN|HW|HM|H)\s*\d[\dxX×*.\s]*?)\s*(?:[-－—]\s*(\d{3,4}))?$/i;
// 两个截面是不是同一种：各个尺寸都一样才算（只比每米重会把 H400X340X12X16 和 H400X340X8X18 当成一样）
export function sameSec(a, b) {
  if (!a || !b || a.kind !== b.kind) return false; if (a.text === b.text) return true;
  const da = a.dims || {}, db = b.dims || {}, ks = new Set([...Object.keys(da), ...Object.keys(db)]); if (!ks.size || Math.abs((a.wPerM || 0) - (b.wPerM || 0)) > 0.01 * (b.wPerM || 1)) return false;
  for (const k of ks) { const x = [].concat(da[k] ?? []).map(Number), y = [].concat(db[k] ?? []).map(Number); if (x.length !== y.length || x.some((v, i) => Number.isFinite(v) && Number.isFinite(y[i]) && Math.abs(v - y[i]) > 0.5)) return false; }
  return true;
}
export function parseSpec(raw) {
  if (!raw) return null;
  { const c = cleanText(raw).replace(/\s+/g, ''), m = /^格|[-－—]\d{3,4}$/.test(c) ? LATRE.exec(c) : null;
    if (m) { const one = parseSpec1(m[2]), k = +m[1]; if (one && one.kind === 'H') return Object.assign({}, one, { text: cleanText(raw).trim(), mult: k, A: one.A * k, wPerM: one.wPerM * k, sPerM: one.sPerM * k, ...(m[3] ? { limbGap: +m[3] } : {}), latText: true }); } }
  // 截面后面用“-90”“-90°”注明柱截面转了多少度（山墙抗风柱“H400X250X6X14-90”：强轴垂直于山墙）：只是摆放方向，不影响截面
  { const m = /^(.*\d)\s*[-－—]\s*(?:(?:90|270)\s*[°度]?|(?:0|180)\s*[°度])$/.exec(cleanText(raw).trim()); if (m && /^(?:WH|BH|H)\s*\d+(?:\s*[~～]\s*\d+)?(?:\s*[xX×*]\s*\d+(?:\.\d+)?){3}$/i.test(m[1])) { const one = parseSpec(m[1]); if (one) return Object.assign({}, one, { rot90: true }); } }
  const t0 = cleanText(raw).trim().replace(/\s*(口对口|背对背|背靠背|对扣|双拼|组合)\s*$/, '').replace(/[（(]\s*(\d+(?:\.\d+)?(?:\s*[～~\-－]\s*\d+(?:\.\d+)?)+)\s*[)）]/, (m0, g) => g.replace(/\s*[～~\-－]\s*/g, '~')); // WH(600～450)X300X10X14 → WH600~450X300X10X14
  // 花纹钢板（“花纹钢板PL5x1100（扁豆形）”“-5花纹钢板”）：按钢板算，单重按 GB/T 33974-2017 理论计重比普通钢板重（5mm：菱形 42.2、扁豆形 40.7、圆豆形 39.8、组合形 40.3 kg/m²，没写形状按扁豆形）
  if (/花纹(钢)?板/.test(t0)) { const pm = /(菱形|扁豆|圆豆|组合)/.exec(t0), pat = pm ? pm[1] : '扁豆', W5 = { 菱形: 42.2, 扁豆: 40.7, 圆豆: 39.8, 组合: 40.3 };
    const rest = t0.replace(/花纹(钢)?板/, '').replace(/[（(]?\s*(菱形|扁豆|圆豆|组合)形?\s*[)）]?/, '').trim(); const one = rest ? parseSpec(rest) : null;
    if (one && one.kind === 'PL') return Object.assign({}, one, { text: cleanText(raw).trim(), wPerM: one.wPerM * W5[pat] / 39.25, pat: pat === '菱形' ? pat : pat + '形' }); }
  // “Φ12 双层”（双层拉条）：每处两根 → 单重、面积×2
  if (/\s*双层\s*$/.test(t0)) { const one = parseSpec(t0.replace(/\s*双层\s*$/, '')); if (one) return Object.assign({}, one, { text: cleanText(raw).trim(), mult: 2 * (one.mult || 1), A: one.A * 2, wPerM: one.wPerM * 2, sPerM: one.sPerM * 2 }); }
  // 构件表“规格”栏截面后面又跟了中文说明（“2L100x6  双拼角钢圆钢”“Φ165x3 圆管”）：截面能认出来就按截面算，说明文字不影响
  { const m2 = /^([^\s\u4e00-\u9fa5]\S*?)\s+([\u4e00-\u9fa5（）()]+)$/.exec(t0);
    if (m2 && /角钢|圆钢|钢管|圆管|槽钢|工字钢|型钢|方管|双拼|组合|钢板|箱型|箱形|矩形管/.test(m2[2])) { const one = parseSpec(m2[1]); if (one) {
      // 说明里写的型材种类和截面对不上（“2L100x6 双拼角钢圆钢”里的“圆钢”）：仍按截面算，记下冲突给结果前提醒
      const KW = { 角钢: ['L'], 圆钢: ['ROD'], 钢管: ['PIPE'], 圆管: ['PIPE'], 槽钢: ['CH'], 工字钢: ['I'], 方管: ['BOX'], 箱型: ['BOX'], 箱形: ['BOX'], 矩形管: ['BOX'] };
      const bad = Object.entries(KW).filter(([w, ks]) => m2[2].includes(w) && !ks.includes(one.kind)).map(([w]) => w);
      return Object.assign({}, one, { text: cleanText(raw).trim().replace(/\s+/g, " "), ...(bad.length ? { descConflict: `规格栏“${cleanText(raw).trim().replace(/\s+/g, " ")}”后面的说明里有“${bad.join('、')}”，和截面 ${m2[1]} 对不上，已按截面算` } : {}) }); } } }
  // “2C250x75x20x3.0 口对口”“2[20”“2L75x5”“2H450x200x8x12”（格构柱双肢）：几根型钢拼成一个构件 → 单重、面积乘根数
  if (/^双(?:肢)?(?:槽钢|角钢)\s*2\s*[\[\u3014L∠]/.test(String(t0))) return parseSpec(String(t0).replace(/^双(?:肢)?(?:槽钢|角钢)\s*/, '')); // “双槽钢2[12”
  let m = /^([2-4])\s*(?=[C\[LZ\u3014∠]|槽钢|角钢|(?:WH|BH|HN|HW|HM|H|I)\d)(.+)$/i.exec(t0.replace(/\s+/g, ''));
  if (m) { const one = parseSpec1(m[2]); if (one) { const k = +m[1]; return Object.assign({}, one, { text: cleanText(raw).trim(), mult: k, A: one.A * k, wPerM: one.wPerM * k, sPerM: one.sPerM * k }); } }
  // “Φ32X2.5+Φ12”（撑杆=套管+拉条）等用“+”连起来的组合：各部分都能识别时，单重、面积相加
  //   构件表里的十字柱“十字 H600x350x16x20+H500x300x16x20”（主 H + 另一向剖开的 H）：去掉“十字”前缀后同样按两部分相加
  // “2[25b+L75x6”（双槽钢 + 缀条角钢的格构式支撑/柱）：主材按几肢型钢通长算；缀条角钢没有根数、不是通长，单独记下（lace），
  //   网站把它列进“需要你评估”（按两面斜缀条估），不直接按通长加进单重
  { const mm = /^([2-4]\s*(?:[C\[\u3014]|槽钢|(?:WH|BH|HN|HW|HM|H|I)\d)[^+]*)\+\s*((?:2\s*)?[L∠]\s*\d+[xX×*]\d+(?:[xX×*]\d+)?)$/i.exec(t0.replace(/\s+/g, ''));
    if (mm) { const main = parseSpec(mm[1]), lace = parseSpec1(mm[2].replace(/^2/, '')); if (main && lace) return Object.assign({}, main, { text: cleanText(raw).trim(), lace, hint: `组合构件：主材按 ${mm[1]} 通长算；${mm[2]} 是缀条，没有根数，列进“需要你评估”` }); } }
  if (/\+/.test(t0)) { const parts = t0.replace(/^(十字形?柱?|十字型柱)\s*[:：]?\s*(?=(?:WH|BH|H)\s*\d)/i, '').split('+').map(x => parseSpec1(x)); if (parts.length > 1 && parts.every(Boolean)) {
    const r = { kind: 'SUM', dims: { parts }, text: cleanText(raw).trim(), A: 0, wPerM: 0, sPerM: 0 }; for (const q of parts) { r.A += q.A; r.wPerM += q.wPerM; r.sPerM += q.sPerM; } return r; } }
  const r1 = parseSpec1(t0); if (r1) return r1;
  // 完整的 H 型/箱型截面后面又跟了中文备注（“H1180x380(250)x10x16(14)，括号内数字用于下翼缘”“H500X200X8X12(仅3轴有)”）：按前面的截面算，备注留在 specNote
  { const m3 = /^((?:WH|BH|HN|HW|HM|H|B|□)\s*\d[\d.]*(?:[~～]\d+)?(?:\(\d+\))?(?:[xX×*]\d[\d.]*(?:\(\d+\))?){3})\s*([（(，,；;、][^xX×*]*[\u4e00-\u9fa5][^xX×*]*)$/i.exec(t0);
    if (m3 && !/取消|作废|改为|代替|替换|原为/.test(m3[2])) { const one = parseSpec1(m3[1]); if (one) return Object.assign({}, one, { text: m3[1], specNote: m3[2].replace(/^[（(，,；;、]+|[)）]+$/g, '') }); } }
  return null;
}
function parseSpec1(raw) {
  if (!raw) return null;
  let s = cleanText(raw).replace(/\s+/g, '').replace(/[×X*＊xX]/g, 'x')
    .replace(/mm/gi, '').replace(/^(普通|热轧|热扎|冷弯)(?=槽钢|角钢|工字钢|H型钢)/, '').replace(/^(焊接)?(箱型|箱形)(截面)?(钢柱|柱|钢梁|梁)?[:：]?(?=\d)/, '□').replace(/^(方管|方钢管)[:：]?B(?=\d)/, '□') // “箱型柱400x400x16x16”“方管B200x10”
    .replace(/^(十字柱|十字形柱|十字型柱|T形柱|T型柱)[:：]/i, '') // “十字柱：H400x350x8x18”：十字柱的主 H（另加的“+H…”单独算）
    .replace(/^(矩形钢管|矩形管|方管|方钢管|钢管|圆管|圆钢|角钢|槽钢)[:：]?/, (m, k) => k + ':')
    .replace(/[（(]Q\d{3}[A-Z]?[)）]/g, '').replace(/[（(][A-Za-z][A-Za-z.\s]*[)）]$/, ''); // “Φ12圆钢(Bar)”：括号里的英文名称
  // “圆钢Φ25”“钢管Φ165x3”“角钢L90x6”：名称后面又写了截面符号，去掉名称只按符号认
  s = s.replace(/^箱(?=\d)/,'B').replace(/^(?:圆钢|钢管|圆管):(?=[Φφ Ø])/, '').replace(/^角钢:(?=[L∠])/, '');
  // 截面符号是专用字体的特殊字符（私有区编码、方框、问号），后面写明了型材名称：“?90x6角钢”= L90x6，“?165x3圆管”= Φ165x3
  s = s.replace(/^[\uE000-\uF8FF\uFFFD\u25A1\u25AF?？]?(\d+(?:\.\d+)?(?:x\d+(?:\.\d+)?){1,2})(?:等边|不等边)?角钢$/, 'L$1').replace(/^[\uE000-\uF8FF\uFFFD\u25AF?？]?(\d+(?:\.\d+)?x\d+(?:\.\d+)?)(圆管|圆钢管|钢管)$/, 'Φ$1');
  s = s.replace(/^((?:H|WH|BH|HN|HW|HM|B|□)[\dx.~()]*\d\)?)\+$/i, '$1') // 截面后面多写了一个“+”（下一行另写加强板或另一向的 H）
    .replace(/(\d)\.x(\d+(?:\.\d+)?)(?=x|$)/g, '$1.$2'); // “T100x100x5.x5x8”：小数点后面多打了一个 x
  s = s.replace(/^(?:HT|LH|HF)(?=\d+(?:\.\d+)?(?:x\d+(?:\.\d+)?){3}$)/i, 'H'); // “HT250x150x4.5x8”“LH…”：高频焊接薄壁 H 型钢（檩条、托梁常用），尺寸写法和 H 型钢一样
  const num = '(\\d+(?:\\.\\d+)?)';
  let m, r = null;
  const six = /^(?:H|WH|BH)((?:\d+(?:\.\d+)?x){5}\d+(?:\.\d+)?)$/i.exec(s);
  if (six) {
    const candidate=sixValues(six[1].split('x').map(Number));
    if(!candidate)return null;
    candidate.text=cleanText(raw).trim();
    return Object.assign(candidate,sectionProps(candidate));
  }
  const prefixTube = /^(矩形钢管|矩形管|方管|方钢管):/;
  if ((m = s.match(/^(?:\[|槽钢:?[\[\u3014]?|\u3014)(\d+(?:\.\d)?[abc]?)$/i)) && CH_TAB[m[1].toLowerCase()]) {
    const [h, b, d, w] = CH_TAB[m[1].toLowerCase()];
    r = { kind: 'CH', dims: { h, b, d, w } };
  } else if ((m = s.match(/^(?:I|工|工字钢:?)(\d+(?:\.\d)?[abc]?)$/i)) && I_TAB[m[1].toLowerCase()]) {
    const [h, b, d, w] = I_TAB[m[1].toLowerCase()];
    r = { kind: 'I', dims: { h, b, d, w } };
  } else if ((m = s.match(new RegExp(`^十字?${num}x${num}x${num}x${num}(?:x${num})?$`)))) {
    // 十字形截面（H 型钢 + 两个剖分 T 焊成十字）：十400x220x270x6x12 = 高400、翼缘宽220、另一向高270、腹板6、翼缘12；十400x200x10x12 = 两向都是 H400x200x10x12
    const v = m.slice(1, 6).filter(x => x !== undefined).map(Number);
    const [h, b, h2, tw, tf] = v.length === 5 ? v : [v[0], v[1], v[0], v[2], v[3]];
    if (tw < 40 && tf < 60 && h2 > 2 * tf) r = { kind: 'CROSS', dims: { h, b, h2, tw, tf } };
  } else if ((m = s.match(/^(?:H|BH|WH)(\d+(?:\.\d+)?(?:~\d+(?:\.\d+)?)+)x(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/i))) {
    // 变截面（楔形）H：WH600~900X380X10X18；WH500~700~500X…（两段线性变化）→ 按平均高度计
    const hs = m[1].split('~').map(Number), [b, tw, tf] = m.slice(2, 5).map(Number);
    let h = 0; for (let i = 0; i + 1 < hs.length; i++) h += (hs[i] + hs[i + 1]) / 2; h /= (hs.length - 1);
    r = { kind: 'H', dims: { h, b, tw, tf, hs } };
  } else if ((m = s.match(new RegExp(`^(HW|HM|HN)${num}x${num}$`, 'i'))) && hrollLookup(m[1], +m[2], +m[3])) {
    // 热轧 H 只写名义尺寸（HW150X150）：查 GB/T 11263-2017 补全厚度
    const [h, b, tw, tf] = hrollLookup(m[1], +m[2], +m[3]);
    r = { kind: 'H', dims: { h, b, tw, tf }, hint: `热轧${m[1].toUpperCase()}只写了名义尺寸，按 GB/T 11263-2017 取 ${h}x${b}x${tw}x${tf}` };
  } else if ((m = s.match(new RegExp(`^${num}x${num}x${num}x${num}$`))) && +m[1] >= 100 && +m[2] >= 75 && +m[3] < +m[4] && +m[4] <= 50 && +m[1] > 4 * +m[4]) {
    // 没写 H 的四个数（“500x250x10x14”，格构柱肢常这样写）：第三个数（腹板）比第四个（翼缘）薄、都不超过 50 mm → 按焊接 H 认（v63）。
    //   腹板翼缘一样厚（400x400x20x20）仍按箱型走下面的规则
    const [h, b, tw, tf] = m.slice(1, 5).map(Number);
    const wb = ((2 * (h + b) - 4 * tw) * tw) * RHO / 1e6, wh = (2 * b * tf + (h - 2 * tf) * tw) * RHO / 1e6;
    r = { kind: 'H', dims: { h, b, tw, tf }, note: `规格没写截面符号，四个数按“高x宽x腹板x翼缘”认作焊接H（${wh.toFixed(1)} kg/m）；若实为箱型则约 ${wb.toFixed(1)} kg/m，请按截面详图核对（GPT 复核：无前缀写法只能当候选）` };
  } else if ((m = s.match(new RegExp(`^(?:H|HN|HW|HM|HP|HL|WH|BH)${num}x${num}x${num}x${num}$`, 'i')))) {
    const [h, b, tw, tf] = m.slice(1, 5).map(Number);
    r = { kind: 'H', dims: { h, b, tw, tf } };
  } else if ((m = s.match(/^(?:T|BT|WT)(\d+(?:\.\d+)?(?:~\d+(?:\.\d+)?)+)x(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/i))) {
    // 变高 T 形（柱旁加的“+T300~600x250x6x10”）：按平均高度计
    const hs = m[1].split('~').map(Number), [b, tw, tf] = m.slice(2, 5).map(Number), h = hs.reduce((x, y) => x + y, 0) / hs.length;
    if (tw < 40 && tf < 60 && Math.min(...hs) > 2 * tf) r = { kind: 'T', dims: { h, b, tw, tf, hs } };
  } else if ((m = s.match(new RegExp(`^(?:T|TN|TM|TW|BT|WT)${num}x${num}x${num}x${num}$`, 'i')))) {
    // T 形截面（焊接 T、剖分 T）：T400x250x6x10 = 高400、翼缘宽250、腹板厚6、翼缘厚10
    const [h, b, tw, tf] = m.slice(1, 5).map(Number);
    if (tw < 40 && tf < 60 && h > 2 * tf) r = { kind: 'T', dims: { h, b, tw, tf } };
  } else if ((m = s.match(new RegExp(`^(TW|TM|TN)${num}x${num}$`, 'i'))) && hrollLookup('H' + m[1][1], +m[2] * 2, +m[3])) {
    // 剖分 T 型钢只写名义尺寸（TN100x100）：= 同类热轧 H 型钢（HN200x100）剖开的一半（GB/T 11263-2017）
    const [h, b, tw, tf] = hrollLookup('H' + m[1][1], +m[2] * 2, +m[3]);
    r = { kind: 'T', dims: { h: h / 2, b, tw, tf }, hint: `剖分T型钢 ${m[1].toUpperCase()}${m[2]}x${m[3]} 只写了名义尺寸，按 GB/T 11263-2017 取 T${h / 2}x${b}x${tw}x${tf}` };
  } else if ((m = s.match(new RegExp(`^(?:H|BH|WH)${num}x${num}x${num}\\(${num}\\)x${num}\\(${num}\\)$`, 'i')))) {
    // 变截面 H600x8x350(200)x16(10)：高 x 腹板厚 x 上翼缘宽(下翼缘宽) x 上翼缘厚(下翼缘厚)
    const [h, tw, b1, b2, t1, t2] = m.slice(1, 7).map(Number);
    r = { kind: 'H2', dims: { h, tw, b1, b2, t1, t2 } };
  } else if ((m = s.match(new RegExp(`^(?:H|BH|WH)${num}x${num}\\(${num}\\)x${num}x${num}\\(${num}\\)$`, 'i')))) {
    // 不对称 H（吊车梁常见写法，表头“hxb1(b2)xtwxt1(t2)”）：H900x400(350)x10x18(16) = 高900、上翼缘400x18、下翼缘350x16、腹板10
    const [h, b1, b2, tw, t1, t2] = m.slice(1, 7).map(Number);
    if (tw < 40 && Math.max(t1, t2) < 80) r = { kind: 'H2', dims: { h, tw, b1, b2, t1, t2 } };
  } else if ((m = s.match(new RegExp(`^(?:H|BH|WH)${num}x${num}x${num}x${num}x${num}x${num}$`, 'i')))) {
    // 不对称 H 六个数（吊车梁构件表常见）：按数值大小认排列
    //   H800*8*380*16*250*10 = 高 x 腹板厚 x 上翼缘宽 x 上翼缘厚 x 下翼缘宽 x 下翼缘厚
    //   H800*380*250*8*16*10 = 高 x 上翼缘宽 x 下翼缘宽 x 腹板厚 x 上翼缘厚 x 下翼缘厚
    const v = m.slice(1, 7).map(Number); const thin = x => x < 60, wide = (b, t) => b >= 4 * t && b >= 60;
    if (thin(v[1]) && thin(v[3]) && thin(v[5]) && wide(v[2], v[3]) && wide(v[4], v[5]) && v[0] > v[3] + v[5]) r = { kind: 'H2', dims: { h: v[0], tw: v[1], b1: v[2], t1: v[3], b2: v[4], t2: v[5] } };
    else if (v[1] >= 60 && v[2] >= 60 && thin(v[3]) && thin(v[4]) && thin(v[5]) && v[0] > v[4] + v[5]) r = { kind: 'H2', dims: { h: v[0], tw: v[3], b1: v[1], t1: v[4], b2: v[2], t2: v[5] } };
  } else if ((m = s.match(new RegExp(`^(XZ|Z|C)${num}x${num}x${num}x${num}$`, 'i')))) {
    const [h, b, c, t] = m.slice(2, 6).map(Number);
    r = { kind: m[1].toUpperCase() === 'C' ? 'C' : 'Z', dims: { h, b, c, t } };
  } else if ((m = s.match(new RegExp(`^(XZ|Z|C|G)${num}x${num}\\(${num}\\)x${num}(?:\\(${num}\\))?x${num}$`, 'i')))) {
    // 翼缘不等宽写在括号里：G260x80(120)x30x2.0 = 高260、翼缘80/120、卷边30、厚2.0（卷边也可写 30(35)）
    const [h, b1, b2, c1, c2r, t] = m.slice(2, 8).map(x => x === undefined ? undefined : Number(x)); const c2 = c2r ?? c1;
    if (t <= 8 && h > Math.max(b1, b2) && Math.max(c1, c2) < Math.min(b1, b2)) r = { kind: /^(XZ|Z)$/i.test(m[1]) ? 'Z' : 'C', dims: { h, b: (b1 + b2) / 2, c: (c1 + c2) / 2, t, b1, b2, c1, c2 } };
  } else if ((m = s.match(new RegExp(`^(XZ|Z|C|G)${num}x${num}x${num}x${num}x${num}(?:x${num})?$`, 'i')))) {
    // 两边翼缘（卷边）不等宽的冷弯檩条：G250x80x120x20x30x2.5 = 高250、翼缘80/120、卷边20/30、厚2.5；Z250x70x75x20x2.5 = 翼缘70/75、卷边20
    const v = m.slice(2, 8).filter(x => x !== undefined).map(Number);
    const [h, b1, b2, c1, c2, t] = v.length === 6 ? v : [v[0], v[1], v[2], v[3], v[3], v[4]];
    if (t <= 8 && h > Math.max(b1, b2) && c1 < Math.min(b1, b2) && c2 < Math.min(b1, b2)) r = { kind: /^(XZ|Z)$/i.test(m[1]) ? 'Z' : 'C', dims: { h, b: (b1 + b2) / 2, c: (c1 + c2) / 2, t, b1, b2, c1, c2 } };
  } else if ((m = s.replace(prefixTube, 'B').match(new RegExp(`^(?:B|口|□|RHS|SHS|F)${num}x${num}$`, 'i')))) {
    const [b, t] = m.slice(1, 3).map(Number);
    r = { kind: 'BOX', dims: { b, h: b, t } };
  } else if ((m = s.replace(prefixTube, 'B').match(new RegExp(`^(?:B|口|□|RHS|SHS|F)?${num}x${num}x${num}(?:x${num})?$`, 'i')))) {
    const [b, h, t, tf] = m.slice(1).map(Number);
    if (m[4] != null && tf !== t) {
      // 显式四数焊接箱形按 高×宽×腹板厚×翼缘厚。不能把不同板厚按等厚方管处理。
      if (!(b > 2*tf && h > 2*t && t>0 && tf>0)) return null;
      r = {kind:'BOX', dims:{h:b,b:h,t,tw:t,tf}, box4:true,
        note:'四数箱形暂按高×宽×腹板厚×翼缘厚，须核对截面方向和两种板厚。'};
    } else if (h > 0 && t < Math.min(b, h) / 3) r = { kind: 'BOX', dims: { b, h, t } };
  } else if ((m = s.match(new RegExp(`^(?:L|∠)${num}x${num}x${num}$`, 'i')))) {
    const [a, b, t] = m.slice(1, 4).map(Number);
    r = { kind: 'L', dims: { a, b, t } };
  } else if ((m = s.match(new RegExp(`^(?:L|∠)${num}x${num}$`, 'i')))) {
    const [a, t] = m.slice(1, 3).map(Number);
    r = { kind: 'L', dims: { a, b: a, t } };
  } else if ((m = s.match(new RegExp(`^(?:Φ|φ|Ø|P|D|钢管:|圆管:)${num}x${num}(?:圆管|钢管)?`, 'i')))) {
    const [D, t] = m.slice(1, 3).map(Number);
    r = { kind: 'PIPE', dims: { D, t } };
    if (/\+/.test(s)) r.note = '组合构件，仅按圆管计，另一部分请手工补录';
  } else if ((m = s.match(new RegExp(`^(?:Φ|φ|Ø|圆钢:)${num}(?:圆钢)?$`, 'i')))) {
    r = { kind: 'ROD', dims: { d: Number(m[1]) } };
  } else if ((m = s.match(new RegExp(`^(?:-|PL|钢板)${num}x${num}$`, 'i')))) {
    const [t, w] = [Number(m[1]), Number(m[2])].sort((a, b) => a - b);
    r = { kind: 'PL', dims: { w, t } };
  }
  if (!r) return null;
  r.text = cleanText(raw).trim();
  Object.assign(r, sectionProps(r));
  return r;
}

// 每米单重 / 每米展开面积（与参考 Excel 的计算口径一致）
export function sectionProps(sp) {
  const d = sp.dims; let A = 0, P = 0; // A: mm2, P: 展开周长 mm
  switch (sp.kind) {
    case 'H':  A = 2 * d.b * d.tf + (d.h - 2 * d.tf) * d.tw; P = 4 * d.b + 2 * (d.h - 2 * d.tf); break;
    case 'H2': A = d.b1 * d.t1 + d.b2 * d.t2 + (d.h - d.t1 - d.t2) * d.tw; P = 2 * d.b1 + 2 * d.b2 + 2 * (d.h - d.t1 - d.t2); break;
    case 'T': A = d.b * d.tf + (d.h - d.tf) * d.tw; P = 2 * d.b + 2 * (d.h - d.tf); break;
    case 'CROSS': A = 2 * d.b * d.tf + (d.h - 2 * d.tf) * d.tw + 2 * d.b * d.tf + (d.h2 - 2 * d.tf) * d.tw - d.tw * d.tw; P = 8 * d.b + 2 * (d.h - 2 * d.tf) + 2 * (d.h2 - 2 * d.tf) - 4 * d.tw; break;
    case 'BOX': A = d.tf ? 2*(d.b*d.tf+(d.h-2*d.tf)*d.tw) : (2 * (d.b + d.h) - 4 * d.t) * d.t; P = 2 * (d.b + d.h); break;
    case 'C': case 'Z': { const p = d.h + 2 * d.b + 2 * d.c - 4 * d.t; A = p * d.t; P = 2 * p; break; }
    case 'L':  A = (d.a + d.b - d.t) * d.t; P = 2 * (d.a + d.b - d.t); break;
    case 'ROD': A = PI * d.d * d.d / 4; P = PI * d.d; break;
    case 'PIPE': A = PI * ((d.D / 2) ** 2 - (d.D / 2 - d.t) ** 2); P = PI * d.D; break;
    case 'PL': A = d.w * d.t; P = 2 * d.w; break;
    case 'BU': for (const q of d.plates) { A += q.w * q.t; P += 2 * q.w; } break; // 焊接组合截面：构件表里一格写了几块板（上翼缘/腹板/下翼缘）
    case 'CH': A = d.w / RHO * 1e6; P = 2 * d.h + 4 * d.b - 2 * d.d; break;
    case 'I': A = d.w / RHO * 1e6; P = 2 * d.h + 4 * d.b - 2 * d.d; break;
  }
  return { A, wPerM: A * RHO / 1e6, sPerM: P / 1000 };
}

export const KIND_NAME = { CROSS: '十字形截面', T: 'T型钢', H: 'H型钢', H2: '变截面H型钢', BOX: '箱型/方矩管', C: 'C型钢', Z: 'Z型钢', L: '角钢', ROD: '圆钢', PIPE: '圆管', PL: '钢板', SUM: '组合构件', BU: '焊接组合截面', CH: '槽钢', I: '工字钢' };

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// ---------- 展开（块参照炸开到世界坐标） ----------
export function flatten(db) {
  const blocks = new Map();
  for (const b of db.tables?.BLOCK_RECORD?.entries || []) blocks.set(b.name, b);
  const out = [];
  const ident = p => p;
  const rec = (ents, tf, rotAcc, scAcc, depth, blk, ins) => {
    for (const e of ents || []) {
      const t = e.type;
      if (e.isVisible === false) continue;
      if (t === 'INSERT') {
        const b = blocks.get(e.name);
        if (!b || depth > 8) {
          out.push({kind:'auditSkip', reason:!b?'找不到块定义':'块嵌套过深', text:e.name||'', layer:e.layer, p:e.insertionPoint?tf([e.insertionPoint.x,e.insertionPoint.y]):[]});
          continue;
        }
        const bp = b.basePoint || { x: 0, y: 0 };
        const sx = e.xScale || 1, sy = e.yScale || 1, r = e.rotation || 0;
        const c = Math.cos(r), s = Math.sin(r), ip = e.insertionPoint;
        const tf2 = p => { const x = (p[0] - bp.x) * sx, y = (p[1] - bp.y) * sy; return tf([ip.x + x * c - y * s, ip.y + x * s + y * c]); };
        // 块里“随块”的线型/颜色取插入点的（图例样线、构件线常放在块里）
        const lt0 = /^BYBLOCK$/i.test(e.lineType || '') ? ins?.lt : e.lineType, col0 = e.colorIndex === 0 ? ins?.col : e.colorIndex, lay0 = e.layer || ins?.layer;
        rec(b.entities, tf2, rotAcc + r, scAcc * Math.abs(sx), depth + 1, e.name, { lt: lt0, col: col0, layer: lay0 });
        for (const a of e.attribs || []) {
          const tx = a.text; if (!tx || !tx.text) continue;
          out.push({ kind: 'text', p: tf([tx.startPoint.x, tx.startPoint.y]), text: cleanText(tx.text), h: (tx.textHeight || 0), rot: (tx.rotation || 0), xs: tx.xScale || 1, layer: a.layer, blk: e.name });
        }
        continue;
      }
      let g = null;
      if (t === 'LINE') g = { kind: 'pl', pts: [tf([e.startPoint.x, e.startPoint.y]), tf([e.endPoint.x, e.endPoint.y])], closed: false };
      else if (t === 'LWPOLYLINE' || t === 'POLYLINE2D') {
        const vs = e.vertices || [];
        if (vs.length < 2) continue;
        const mir = (e.extrusionDirection && e.extrusionDirection.z < 0) ? -1 : 1;
        let pts = vs.map(v => tf([mir * v.x, v.y]));
        let closed = !!((e.flag || 0) & 512) || !!e.closed;
        if (!closed && pts.length >= 4 && dist(pts[0], pts[pts.length - 1]) < 1) { closed = true; pts = pts.slice(0, -1); }
        g = { kind: 'pl', pts, closed, width: e.constantWidth || 0 };
        // 带凸度的多段线段 → 圆弧（取起点/中点/终点三点，变换后再求圆）
        const n = vs.length, segN = closed ? n : n - 1;
        const arcSeg = new Set();
        for (let i = 0; i < segN; i++) {
          const v0 = vs[i], v1 = vs[(i + 1) % n], bu = v0.bulge || 0;
          if (Math.abs(bu) < 1e-6) continue;
          arcSeg.add(i);
          const th = 4 * Math.atan(bu), dx = v1.x - v0.x, dy = v1.y - v0.y, d = Math.hypot(dx, dy); if (d < 1e-6) continue;
          const off = (d / 2) / Math.tan(th / 2), mx = (v0.x + v1.x) / 2, my = (v0.y + v1.y) / 2;
          const cx = mx - dy / d * off, cy = my + dx / d * off; const R = Math.hypot(v0.x - cx, v0.y - cy);
          const am = Math.atan2(v0.y - cy, v0.x - cx) + th / 2;
          out.push({ kind: 'arc', p0: tf([mir * v0.x, v0.y]), pm: tf([mir * (cx + R * Math.cos(am)), cy + R * Math.sin(am)]), p1: tf([mir * v1.x, v1.y]), layer: e.layer || '0', blk, width: e.constantWidth || 0 });
        }
        if (arcSeg.size) g.arcSeg = arcSeg;
        if(g.closed && n===2 && arcSeg.size===2 && vs.every(v=>Math.abs(Math.abs(v.bulge)-1)<0.01) &&
           vs[0].bulge*vs[1].bulge>0)g.twoSemicircles=true;
      } else if (t === 'TEXT' || t === 'MTEXT') {
        const p = e.startPoint || e.insertionPoint; if (!p) continue;
        let rot = e.rotation || 0;
        if (t === 'MTEXT' && e.direction && (e.direction.x || e.direction.y)) rot = Math.atan2(e.direction.y, e.direction.x);
        const txt = cleanText(e.text); if (!txt) continue;
        g = { kind: 'text', p: tf([p.x, p.y]), text: txt, h: (e.textHeight || 0) * scAcc, rot: rot + rotAcc, xs: e.xScale || 1, mtext: t === 'MTEXT', attach: e.attachmentPoint || 1 };
      } else if (t === 'DIMENSION') {
        // 尺寸标注：标注两点的图上距离 ÷ 标注数值 = 这一处的绘图放大倍数（详图常在同一模型空间里按 1:20、1:30 放大画）
        const a0 = e.subDefinitionPoint1, b0 = e.subDefinitionPoint2, M = e.measurement; const tp = e.textPoint || e.definitionPoint;
        if (a0 && b0 && tp && M > 1e-6) { const a = tf([a0.x, a0.y]), b = tf([b0.x, b0.y]); let d = dist(a, b);
          if (/Rotated/.test(e.subclassMarker || '')) { const r = (e.rotationAngle || 0) + rotAcc; d = Math.abs((b[0] - a[0]) * Math.cos(r) + (b[1] - a[1]) * Math.sin(r)); }
          // 标注文字被改写成数字（“530”）时按写的数，否则按测量值；ori：量的是横向(h)还是竖向(v)（锚栓长度等示意图不按比例画，只能读数字）
          const ov = typeof e.text === 'string' && /^\s*\d+(\.\d+)?\s*$/.test(e.text) ? parseFloat(e.text) : null;
          let ori = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? 'h' : 'v';
          if (/Rotated/.test(e.subclassMarker || '')) { const r = (e.rotationAngle || 0) + rotAcc; ori = Math.abs(Math.cos(r)) >= Math.abs(Math.sin(r)) ? 'h' : 'v'; }
          // txt：标注上改写的文字（“270x18=<>”楼梯踏步、“9000,8500,7800”典型跨适用的几种跨度）；dl：尺寸线上的点（同一道尺寸线上的分段连成一串用）
          const dp = e.definitionPoint;
          if (d > 1e-6) g = { kind: 'dim', p: tf([tp.x, tp.y]), k: d / M, a, b, val: ov ?? M, ori, txt: typeof e.text === 'string' ? e.text : '', dl: dp ? tf([dp.x, dp.y]) : tf([tp.x, tp.y]) }; }
      } else if (t === 'CIRCLE') {
        // 圆：锚栓孔、螺栓孔（柱脚详图里数锚栓个数用）
        const c0 = e.center; if (c0 && e.radius > 0) g = { kind: 'circle', c: tf([c0.x, c0.y]), r: e.radius * scAcc };
      } else if (t === 'ARC') {
        const c0 = e.center, R = e.radius; let a0 = e.startAngle, a1 = e.endAngle; if (a1 < a0) a1 += 2 * Math.PI;
        const mir = (e.extrusionDirection && e.extrusionDirection.z < 0) ? -1 : 1;
        const P = a => tf([mir * (c0.x + R * Math.cos(a)), c0.y + R * Math.sin(a)]);
        g = { kind: 'arc', p0: P(a0), pm: P((a0 + a1) / 2), p1: P(a1) };
      }
      if (g) { g.layer = g.layer || e.layer || '0'; g.blk = blk;
        if (g.kind === 'pl') { // 线型、颜色（图例里同一图层用实线/虚线区分拉条和撑杆时要用）
          g.lt = /^BYBLOCK$/i.test(e.lineType || '') ? (ins?.lt || '') : (e.lineType || '');
          g.col = e.colorIndex === 0 ? ins?.col : e.colorIndex;
          if (g.layer === '0' && ins?.layer) g.layerEff = ins.layer; }
        out.push(g); }
    }
  };
  rec(db.entities, ident, 0, 1, 0, '', null);
  return out;
}

// ---------- 建筑图里的雨篷投影（和结构图一起上传的建筑平面）----------
// 结构图只画了一跨典型雨篷时，靠建筑平面数有几处：
//   1) 找“雨篷投影线/雨篷/雨棚”这类字，字旁（3 个字高、至少 1.5 m 以内）的矩形或 U 形框线就是雨篷投影（U 形开口那边是墙）；
//   2) 和这些框同一个块名（如 YPX）或同一个专用图层（图层名带“雨篷/雨棚/YP”）的框都算雨篷（没标字的也算）；
//   3) 每个框归到它下方最近的平面图名（一层平面图、标高 11.000m 处平面图…），按图分组；同一张图纸复制了两份的，各算一组（app 里取处数最多的一组，不相加）；
//   4) 每个框给出宽（沿墙）、挑出（垂直墙）和所在轴线（圆圈轴号）
export function canopyOutlines(F) {
  const texts = F.filter(g => g.kind === 'text'), pls = F.filter(g => g.kind === 'pl');
  const labels = texts.filter(t => /雨[篷蓬棚]/.test(t.text || '') && !/做法|排水|落水|雨水|天沟|坡度|找坡|防水/.test(t.text));
  if (!labels.length) return [];
  const rectOf = g => {
    let pts = g.pts, closed = !!g.closed; if (!closed && pts.length === 5 && dist(pts[0], pts[4]) < 1) { pts = pts.slice(0, 4); closed = true; }
    if (pts.length !== 4) return null;
    const n = pts.length, m = closed ? n : n - 1, segs = [];
    for (let i = 0; i < m; i++) { const a = pts[i], b = pts[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1]; if (Math.abs(dx) > 1 && Math.abs(dy) > 1) return null; segs.push({ a, b, L: Math.hypot(dx, dy), hz: Math.abs(dx) >= Math.abs(dy) }); }
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    let w, d, wallHz, wall;
    if (closed) { const W = x1 - x0, H = y1 - y0; wallHz = W >= H; w = Math.max(W, H); d = Math.min(W, H); wall = null; }
    else { const [s0, mid, s2] = segs; if (s0.hz === mid.hz || s2.hz === mid.hz || Math.abs(s0.L - s2.L) > 0.1 * Math.max(s0.L, s2.L)) return null;
      w = mid.L; d = (s0.L + s2.L) / 2; wallHz = mid.hz; wall = wallHz ? s0.a[1] : s0.a[0]; } // U 形：开口那边（两条腿的起止端）是墙
    if (w < 300 || d < 300) return null;
    return { x0, x1, y0, y1, w: Math.round(w), d: Math.round(d), wallHz, wall, c: [(x0 + x1) / 2, (y0 + y1) / 2], sig: g.blk ? 'B:' + g.blk : 'L:' + (g.layerEff || g.layer || ''), g };
  };
  const rects = []; for (const g of pls) { const r = rectOf(g); if (r) rects.push(r); }
  const edgeDist = (r, p) => { const dx = Math.max(r.x0 - p[0], 0, p[0] - r.x1), dy = Math.max(r.y0 - p[1], 0, p[1] - r.y1); const out = Math.hypot(dx, dy); if (out > 0) return out; return Math.min(p[0] - r.x0, r.x1 - p[0], p[1] - r.y0, r.y1 - p[1]); };
  const sigs = new Map(), hit = new Set();
  for (const t of labels) { const c = textCenter(t), lim = Math.max(3 * (t.h || 300), 1500); let best = null, bd = Infinity;
    for (const r of rects) { const e = edgeDist(r, c); if (e < lim && e < bd) { bd = e; best = r; } }
    if (best) { hit.add(best); sigs.set(best.sig, (sigs.get(best.sig) || 0) + 1); } }
  // 专用签名：块名，或带“雨篷/雨棚/YP”的图层（通用图层 0、墙、窗等不扩展）
  const okSig = s => /^B:/.test(s) ? !/^B:\*?[UD]\d+$/i.test(s) : /雨[篷蓬棚]|YP/i.test(s);
  const keep = rects.filter(r => hit.has(r) || (sigs.has(r.sig) && okSig(r.sig)));
  if (!keep.length) return [];
  // 贴墙：雨篷是从外墙挑出去的，靠墙那条边外 600mm 以内要有一条和它平行、比它长的墙线/轴线（单独摆着的矩形、设备基础不算）
  { const segs = []; for (const g of pls) { const P = g.pts, n = P.length, m = g.closed ? n : n - 1; for (let i = 0; i < m; i++) { const a = P[i], b = P[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1];
      if (Math.abs(dy) <= 1 && Math.abs(dx) > 1) segs.push({ hz: true, v: (a[1] + b[1]) / 2, lo: Math.min(a[0], b[0]), hi: Math.max(a[0], b[0]), g });
      else if (Math.abs(dx) <= 1 && Math.abs(dy) > 1) segs.push({ hz: false, v: (a[0] + b[0]) / 2, lo: Math.min(a[1], b[1]), hi: Math.max(a[1], b[1]), g }); } }
    const along = (r, hz, v) => segs.some(sg => sg.g !== r.g && sg.hz === hz && Math.abs(sg.v - v) <= 600 && sg.hi - sg.lo >= 1.5 * r.w && Math.min(sg.hi, hz ? r.x1 : r.y1) - Math.max(sg.lo, hz ? r.x0 : r.y0) >= 0.8 * r.w);
    for (const r of keep) { const sides = r.wall !== null && r.wall !== undefined ? [r.wall] : r.wallHz ? [r.y0, r.y1] : [r.x0, r.x1];
      const ok = sides.filter(v => along(r, r.wallHz, v)); r.attached = ok.length > 0; if (r.wall === null && ok.length === 1) r.wall = ok[0]; } }
  // 平面图名：字高明显大于一般文字的“…平面图”（图签里的小字不算）
  const hs = texts.map(t => t.h || 0).filter(h => h > 0).sort((a, b) => a - b), hMed = hs.length ? hs[Math.floor(hs.length / 2)] : 300;
  const plans = texts.filter(t => /平面图/.test(t.text || '') && (t.h || 0) >= 1.5 * hMed);
  // 轴号圈：圆 + 圈里的字（“1/A”这类分轴号是上下两个字）
  const circles = F.filter(g => g.kind === 'circle' && g.r > 0);
  const bubbles = [];
  { const cell = 5000, cg = new Map(); for (const c of circles) { const k = Math.floor(c.c[0] / cell) + ',' + Math.floor(c.c[1] / cell); (cg.get(k) || cg.set(k, []).get(k)).push(c); }
    const own = new Map();
    for (const t of texts) { const s = (t.text || '').trim(); if (!/^[0-9A-Z\/]{1,4}$/.test(s)) continue; const c0 = textCenter(t), gx = Math.floor(c0[0] / cell), gy = Math.floor(c0[1] / cell);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const c of cg.get((gx + i) + ',' + (gy + j)) || []) if (c.r >= 0.4 * (t.h || 300) && c.r <= 3 * (t.h || 300) && dist(c.c, c0) <= 0.85 * c.r) { (own.get(c) || own.set(c, []).get(c)).push({ s, y: c0[1] }); } }
    for (const [c, arr] of own) { const u = []; for (const a of arr.sort((p, q) => q.y - p.y)) if (!u.includes(a.s)) u.push(a.s); const name = u.length === 2 && /^\d+$/.test(u[0]) && /^[A-Z]+$|^\d+$/.test(u[1]) ? u[0] + '/' + u[1] : u.join(''); bubbles.push({ c: c.c, r: c.r, name, num: /^\d+$/.test(name) || /^\d+\/\d+$/.test(name) }); } }
  const axisName = (v, isX, near) => { // isX：竖向轴线（x 坐标）看数字轴号；否则横向轴线看字母轴号
    const cand = bubbles.filter(b => b.num === isX); if (!cand.length) return null;
    let best = null, bd = Infinity; for (const b of cand) { const dv = Math.abs((isX ? b.c[0] : b.c[1]) - v), dn = Math.abs((isX ? b.c[1] : b.c[0]) - near); const sc = dv * 20 + dn; if (sc < bd) { bd = sc; best = b; } }
    return best ? best.name : null; };
  const groups = new Map();
  for (const r of keep) {
    let tt = null, bd = Infinity; for (const t of plans) { const dy = r.c[1] - t.p[1]; if (dy <= 0) continue; const sc = dy + 0.3 * Math.abs(r.c[0] - t.p[0]); if (sc < bd) { bd = sc; tt = t; } }
    const key = tt ? tt.text + '@' + Math.round(tt.p[0]) + ',' + Math.round(tt.p[1]) : '?';
    const g = groups.get(key) || groups.set(key, { title: tt ? tt.text.trim() : '', p: tt ? tt.p : null, items: [] }).get(key);
    let where = '';
    if (r.wall !== null && r.wall !== undefined || true) {
      if (r.wallHz) { const wy = r.wall ?? r.c[1], a0 = axisName(r.x0, true, r.c[1]), a1 = axisName(r.x1, true, r.c[1]), wl = axisName(wy, false, r.c[0]); where = `${wl || '?'}轴 ${a0 || '?'}–${a1 || '?'}`; }
      else { const wx = r.wall ?? r.c[0], a0 = axisName(r.y0, false, r.c[0]), a1 = axisName(r.y1, false, r.c[0]), wl = axisName(wx, true, r.c[1]); where = `${wl || '?'}轴 ${a0 || '?'}–${a1 || '?'}`; } }
    g.items.push({ w: r.w, d: r.d, c: r.c.map(Math.round), where, sig: r.sig, labeled: hit.has(r), attached: r.attached });
  }
  return [...groups.values()].filter(g => g.items.length);
}

// ---------- 几何工具 ----------
function textCenter(t) {
  const L = t.text.length * t.h * (t.xs || 0.7) * 0.9; // 估算文字宽
  const c = Math.cos(t.rot), s = Math.sin(t.rot);
  if (t.mtext) { // attachment 1=左上 4=左中 7=左下 ...
    const row = Math.floor((t.attach - 1) / 3), col = (t.attach - 1) % 3;
    const dx = [L / 2, 0, -L / 2][col], dy = [-t.h / 2, 0, t.h / 2][row];
    return [t.p[0] + dx * c - dy * s, t.p[1] + dx * s + dy * c];
  }
  return [t.p[0] + (L / 2) * c - (t.h / 2) * s, t.p[1] + (L / 2) * s + (t.h / 2) * c];
}
const ID_RE = /^(?:[A-Z]{1,5}[A-Z]*-?\d{1,5}[a-zA-Z]?(?:-\d+[A-Z]?)?|[A-Z]{2,3}\[\d{1,2}[abc]?|[A-Z]{2,5}-\d{1,3}[A-Z]\d{1,2}|[A-Z]{0,2}DL\d{1,2}-\d{1,3}[A-Z]\d{1,2})$/; // 后一种：图集吊车梁型号 GDL-40B1、GDL-40Z1（编号-吨位+型号字母+序号）
// 表头文字去掉空格、括号里的英文/单位、末尾单位：“檩条编号(Purlin Number.)”→“檩条编号”，“搭接长度mm(lap length)”→“搭接长度”
const hdrText = s => String(s || '').replace(/\s/g, '').replace(/[（(][A-Za-z.,:/&-]*[)）]/g, '').replace(/(?:mm|cm|m)$/i, '');
const materialToken=s=>/^Q\d{3}[A-Z]{0,2}$/i.test((s||'').trim());
export const isIdText = s => ID_RE.test(s) && !materialToken(s);

// ---------- 图框 / 图名 ----------
export function findSheets(F) {
  const rects = [];
  for (const g of F) {
    if (g.kind !== 'pl' || g.pts.length < 4) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of g.pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const w = x1 - x0, h = y1 - y0;
    if (w > 30000 && h > 20000 && w / h < 3 && h / w < 3) rects.push({ x0, y0, x1, y1, area: w * h });
  }
  // 图框常是炸开的块：四条边是各自独立的直线（不是一根闭合多段线）。把“两条等长的水平线 + 两端各一条竖线”拼成矩形；
  // 加长图幅（A1+3/2 等）长宽比可到 4~5
  { const Hs = [], Vs = [];
    for (const g of F) { if (g.kind !== 'pl') continue; const P = g.closed ? [...g.pts, g.pts[0]] : g.pts;
      for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1];
        if (Math.abs(a[1] - b[1]) < 1 && Math.abs(a[0] - b[0]) > 40000) Hs.push({ y: a[1], x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]) });
        else if (Math.abs(a[0] - b[0]) < 1 && Math.abs(a[1] - b[1]) > 25000) Vs.push({ x: a[0], y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) }); } }
    const grp = new Map(); for (const h of Hs) { const k = Math.round(h.x0 / 500) + ',' + Math.round(h.x1 / 500); (grp.get(k) || grp.set(k, []).get(k)).push(h); }
    Vs.sort((a, b) => a.x - b.x);
    const vAt = (x, ya, yb, tol) => { let lo = 0, hi = Vs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (Vs[m].x < x - tol) lo = m + 1; else hi = m; }
      for (let i = lo; i < Vs.length && Vs[i].x <= x + tol; i++) if (Vs[i].y0 <= ya + tol && Vs[i].y1 >= yb - tol) return true; return false; };
    for (const arr of grp.values()) { if (arr.length < 2 || arr.length > 40) continue; arr.sort((a, b) => a.y - b.y);
      for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) { const A = arr[i], B = arr[j];
        const x0 = Math.max(A.x0, B.x0), x1 = Math.min(A.x1, B.x1), w = x1 - x0, h = B.y - A.y, tol = Math.max(50, 0.002 * w);
        if (h < 20000 || w / h > 6 || h / w > 6) continue;
        if (vAt(x0, A.y, B.y, tol) && vAt(x1, A.y, B.y, tol)) rects.push({ x0, y0: A.y, x1, y1: B.y, area: w * h }); } } }
  // 同一套图的图框大多同样大小：尺寸重复出现的矩形优先当图框（单独一个的大矩形常是修改云线框、视口边框）
  //（尺寸差 0.5% 以内算同样大小；同一位置重复画的矩形不算）
  for (const r of rects) { const w = r.x1 - r.x0, h = r.y1 - r.y0;
    r.fam = rects.some(q => q !== r && Math.abs((q.x1 - q.x0) - w) < 0.005 * w && Math.abs((q.y1 - q.y0) - h) < 0.005 * h && (Math.abs(q.x0 - r.x0) > 0.05 * w || Math.abs(q.y0 - r.y0) > 0.05 * h)) ? 0 : 1; }
  rects.sort((a, b) => (a.fam - b.fam) || b.area - a.area);
  const sheets = [];
  // 套在大图框里（或和大图框交叉）的矩形是表格、修改云线框、详图框，不是另一张图纸
  for (const r of rects) if (!sheets.some(s => (r.x0 >= s.x0 - 1 && r.y0 >= s.y0 - 1 && r.x1 <= s.x1 + 1 && r.y1 <= s.y1 + 1) || (r.x0 < s.x1 - 1 && r.x1 > s.x0 + 1 && r.y0 < s.y1 - 1 && r.y1 > s.y0 + 1))) sheets.push(r);
  return sheets;
}
// 只在某几根轴线上有的构件：“(仅适用于8轴线)”“(仅适用于16、17轴)”“仅用于3~5轴”“仅3轴有” → ['8']、['16','17']、['3','4','5']；不是这种写法返回 null
export function axisOnly(text) {
  const m = /仅\s*(?:适用于|适用|用于|限于|限|在|有)?\s*[:：]?\s*([\dA-Z\/、,，.\s~～\-—和及与]+?)\s*(?:号)?轴/.exec(String(text || '')); if (!m) return null;
  const out = []; for (const t of m[1].split(/[、,，.\s和及与]+/)) { const s = t.trim(); if (!s) continue; const r = /^(\d{1,3})\s*[~～\-—]\s*(\d{1,3})$/.exec(s);
    if (r && +r[2] > +r[1] && +r[2] - +r[1] < 60) { for (let i = +r[1]; i <= +r[2]; i++) out.push(String(i)); } else if (/^(\d{1,3}(\/\d{1,3})?|(\d\/)?[A-Z]{1,2})$/.test(s)) out.push(s); else return null; }
  return out.length ? [...new Set(out)] : null;
}
export const TITLE_RE = /(布置图|(?:立面|平面|剖面)布置\s*$|平面图|立面图|剖面图|结构图|结构施工图|檩条图|支撑图|平台图\s*[一二三四五六七八九十\d]*\s*$)/;

// ---------- 门式刚架立面图 ----------
// 截面文字（H400x200x6x8、H(600~900~600)x280x8x12、B400x400x12x12、十400x220x270x6x12…）配到图上的双线构件：
// 从文字中心沿垂直于构件的方向打射线，找“两组轮廓线、间距≈截面高”（侧面画法时≈翼缘宽、中间有腹板线）的构件，
// 再沿轮廓线往两头追到端板/断开处量长度；同一根构件上有几个截面文字时，在两个文字之间轮廓线断开最多的地方分段。
// 图形路数柱（和文字路互相核对）：刚架立面里，柱脚落在底标高、两条通长竖线围成的双线轮廓（宽 150~1300 mm×比例、长 ≥3 m）就是一根柱；
// 文字路（截面文字配轮廓）没配上、旁边也不是格构柱的，报“疑似漏柱”，只报不算量（不知道截面）
// 折断线（中间一个“之”字、两头平的短线）：柱顶、柱脚上画了它，说明这根构件只截了一段画出来、全貌在别的图上。
//   lines=图上的线（含多段线），box=[x0,y0,x1,y1] 只看这个范围；连着画的多段线和一段段分开画的都认
function breakMarks(lines, box, k = 1) {
  const [bx0, by0, bx1, by1] = box, inB = p => p[0] >= bx0 && p[0] <= bx1 && p[1] >= by0 && p[1] <= by1, out = [], loose = [];
  const test = P0 => { const P = P0.filter((p, i) => !i || dist(p, P0[i - 1]) > 0.5 * k); if (P.length < 5 || P.length > 8) return;
    const A = P[0], B = P[P.length - 1], W = Math.abs(B[0] - A[0]); if (Math.abs(A[1] - B[1]) > 2 * k || W < 200 * k || W > 4000 * k) return;
    if (Math.abs(P[1][1] - A[1]) > 2 * k || Math.abs(P[P.length - 2][1] - B[1]) > 2 * k) return; // 两头是平的
    const up = Math.max(...P.map(p => p[1] - A[1])), dn = Math.max(...P.map(p => A[1] - p[1])); if (up < 20 * k || dn < 20 * k || up + dn > 1.2 * W) return; // 中间一上一下
    out.push({ x0: Math.min(A[0], B[0]), x1: Math.max(A[0], B[0]), y: A[1] }); };
  for (const g of lines) { const P = g.pts; if (!P || g.closed || !P.every(inB)) continue; if (P.length >= 5) test(P); else if (P.length === 2) loose.push(P); }
  if (loose.length && loose.length < 3000) { const near = (p, q) => dist(p, q) <= 1 * k, used = new Set();
    for (const L0 of loose) { if (used.has(L0) || Math.abs(L0[0][1] - L0[1][1]) > 2 * k) continue; let tip = L0[0][0] < L0[1][0] ? L0[1] : L0[0]; const ch = [tip === L0[1] ? L0[0] : L0[1], tip], us = [L0];
      for (let n = 0; n < 6; n++) { const nx = loose.find(q => !us.includes(q) && (near(q[0], tip) || near(q[1], tip))); if (!nx) break; tip = near(nx[0], tip) ? nx[1] : nx[0]; ch.push(tip); us.push(nx); }
      const n0 = out.length; test(ch); if (out.length > n0) us.forEach(q => used.add(q)); } }
  return out;
}
// 刚架立面里梁量到了、柱一根也没量到：是漏了柱，还是这榀本来就没有自己的柱（从主体刚架的柱上挑出来的雨篷梁）？
//   图形：梁头靠着一根柱的双线轮廓，而这根柱顶上（或脚下）画着折断线 → 那是主体刚架的柱，只截一段画在这里
//   文字：雨篷刚架（YGJ/YPGJ）立面里的截面文字全都配上了梁、撑杆，没有剩下的 → 没有哪根柱写了截面
//   两路有一路成立才算“没有自己的柱”；柱自己写了截面（文字有剩）的，照旧按漏柱报
function hungOf(segs, lines, parts, unmatched, fid, k = 1) {
  const beams = parts.filter(q => q.H && !q.brace && q.geom && q.geom.length); if (!beams.length || parts.some(q => !q.H && !q.brace)) return null;
  const vs = segs.filter(q => Math.abs(q.a[0] - q.b[0]) <= 0.5 * k && q.L >= 1500 * k).map(q => ({ x: q.a[0], y0: Math.min(q.a[1], q.b[1]), y1: Math.max(q.a[1], q.b[1]) })).sort((a, b) => a.x - b.x);
  const ends = beams.flatMap(b => b.geom.flatMap(g => [[g[0], g[1]], [g[2], g[3]]])), host = [];
  for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) { const A = vs[i], B = vs[j], w = B.x - A.x; if (w > 1300 * k) break; if (w < 150 * k) continue;
    const y0 = Math.max(A.y0, B.y0), y1 = Math.min(A.y1, B.y1); if (y1 - y0 < 1500 * k) continue;
    if (!ends.some(e => e[0] > A.x - 400 * k && e[0] < B.x + 400 * k && e[1] > y0 - 300 * k && e[1] < y1 + 300 * k)) continue; // 梁头要靠着它
    const bk = breakMarks(lines, [A.x - 2000 * k, y0 - 2000 * k, B.x + 2000 * k, y1 + 2000 * k], k).filter(m => m.x0 < A.x + 0.3 * w && m.x1 > B.x - 0.3 * w && (Math.abs(m.y - y1) < 400 * k || Math.abs(m.y - y0) < 400 * k));
    host.push({ x: Math.round((A.x + B.x) / 2), w: Math.round(w / k), brk: bk.length > 0 }); }
  if (host.some(h => h.brk)) return { by: 'break', x: host.find(h => h.brk).x };
  if (/^YP?GJ/i.test(String(fid || '').replace(/[-\s]/g, '')) && !unmatched.length) return { by: 'text', x: host[0]?.x ?? null };
  return null;
}
function frameColGraph(segs, parts, lat, k = 1, secTx = []) {
  const cols = parts.filter(q => !q.H && q.geom && q.geom.length); if (!cols.length) return [];
  const vs = segs.filter(q => Math.abs(q.a[0] - q.b[0]) <= 0.5 * k && q.L >= 1500 * k).map(q => ({ x: q.a[0], y0: Math.min(q.a[1], q.b[1]), y1: Math.max(q.a[1], q.b[1]) }));
  vs.sort((a, b) => a.x - b.x || a.y0 - b.y0); const M = [];
  for (const v of vs) { const m = M.find(m => Math.abs(m.x - v.x) <= 2 * k && v.y0 <= m.y1 + 300 * k && v.y1 >= m.y0 - 300 * k); if (m) { m.y0 = Math.min(m.y0, v.y0); m.y1 = Math.max(m.y1, v.y1); } else M.push({ ...v }); }
  const yBase = Math.min(...cols.flatMap(c => c.geom.flatMap(g => [g[1], g[3]])).filter(Number.isFinite)); if (!Number.isFinite(yBase)) return [];
  const cand = [];
  for (let i = 0; i < M.length; i++) for (let j = i + 1; j < M.length; j++) { const A = M[i], B = M[j], w = B.x - A.x; if (w < 150 * k) continue; if (w > 1300 * k) break;
    const ov = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0); if (ov < 0.8 * Math.max(A.y1 - A.y0, B.y1 - B.y0) || ov < 3000 * k) continue;
    if (Math.abs(Math.min(A.y0, B.y0) - yBase) > 800 * k) continue;
    if (M.some(C => C !== A && C !== B && C.x > A.x + 30 * k && C.x < B.x - 30 * k && (C.y1 - C.y0) > 0.5 * ov && Math.abs(C.x - (A.x + B.x) / 2) > 0.2 * w)) continue;
    cand.push({ x0: A.x, x1: B.x, y0: Math.max(A.y0, B.y0), y1: Math.min(A.y1, B.y1) }); }
  // 重叠、相邻的候选（一根柱的外皮、翼缘内侧线、十字柱的另一肢都会两两配成对）并成一根
  const C2 = cand.sort((a, b) => a.x0 - b.x0);
  const CL = []; for (const c of C2) { const l = CL[CL.length - 1]; if (l && c.x0 <= l.x1 + 200 * k) { l.x1 = Math.max(l.x1, c.x1); l.m.push(c); } else CL.push({ x0: c.x0, x1: c.x1, m: [c] }); }
  const matched = c => cols.some(p => p.geom.some(g => { const gx = (g[0] + g[2]) / 2; return gx >= c.x0 - 60 * k && gx <= c.x1 + 60 * k; }));
  for (const c of CL) { c.L = Math.max(...c.m.map(q => q.y1 - q.y0)); c.w = Math.min(...c.m.map(q => q.x1 - q.x0)); c.mt = c.m.some(matched); c.lt = lat.some(t => Math.abs(t.p[0] - (c.x0 + c.x1) / 2) < 2500 * k); }
  // 格构柱另一肢：同宽同长、3 m 以内有一肢已认成格构柱或已配上
  for (const c of CL) if (!c.mt && !c.lt && CL.some(o => o !== c && (o.lt || o.mt) && Math.abs(o.w - c.w) <= 20 * k && Math.abs(o.L - c.L) <= 100 * k && Math.abs(o.x0 - c.x0) <= 3000 * k)) c.lt = true;
  // 柱旁竖写了截面文字（如十字柱只画侧面、旁边写“+H450x250”，另有专门的规则算）：文字路有它，只是没配上这组线，不算“画了没写”
  const hasTx = c => secTx.some(t => Math.abs(Math.sin(t.rot || 0)) > 0.7 && t.p[0] > c.x0 - 1500 * k && t.p[0] < c.x1 + 1500 * k && t.p[1] > Math.min(...c.m.map(q => q.y0)) && t.p[1] < Math.max(...c.m.map(q => q.y1)));
  return CL.filter(c => !c.mt && !c.lt && !hasTx(c)).map(c => ({ x: Math.round((c.x0 + c.x1) / 2), y: Math.round(Math.min(...c.m.map(q => q.y0))), w: Math.round((c.x1 - c.x0) / k), len: Math.round(c.L / k / 10) * 10, k }));
}
// ---------- 刚架立面里的双肢格构柱（v73）----------
// 怎么认：截面写成“2H…”或“格2H…-1400”（两肢，1400=肢中心距）；图形上两组竖向平行线（每组宽=肢翼缘宽或截面高），两组之间有一串斜缀条。
//   两路都成立才认：主材=两肢×（柱脚到肩梁顶的画出高度）；缀条根数按图数、单长按图量；肩梁按画出的外形量宽高。
function latticeCols(segs, labels, k = 1) {
  const out = []; if (!labels.length) return out;
  const M = []; { const vs = segs.filter(q => Math.abs(q.a[0] - q.b[0]) <= 0.5 * k && q.L >= 400 * k).map(q => ({ x: q.a[0], y0: Math.min(q.a[1], q.b[1]), y1: Math.max(q.a[1], q.b[1]) })).sort((a, b) => a.x - b.x || a.y0 - b.y0);
    let i0 = 0; for (const v of vs) { while (i0 < M.length && M[i0].x < v.x - 2 * k) i0++; let m = null; for (let i = i0; i < M.length; i++) if (v.y0 <= M[i].y1 + 60 * k && v.y1 >= M[i].y0 - 60 * k) { m = M[i]; break; } if (m) { m.y0 = Math.min(m.y0, v.y0); m.y1 = Math.max(m.y1, v.y1); } else M.push({ ...v }); } }
  const flat = segs.filter(q => Math.abs(q.a[1] - q.b[1]) <= 0.5 * k && q.L >= 100 * k).map(q => ({ y: q.a[1], x0: Math.min(q.a[0], q.b[0]), x1: Math.max(q.a[0], q.b[0]) }));
  const obl = segs.filter(q => { const dx = Math.abs(q.a[0] - q.b[0]), dy = Math.abs(q.a[1] - q.b[1]); return dx > 0.3 * dy && dy > 0.3 * dx && q.L >= 300 * k; });
  const used = [];
  for (const lb of labels) { const sp = lb.sp, d = sp?.dims; if (!(sp?.mult >= 2) || sp.kind !== 'H' || !d?.h) continue; const [lx, ly] = lb.c, gap = sp.limbGap || 0; let best = null;
    const near = M.filter(m => Math.abs(m.x - lx) <= 5000 * k && m.y1 - m.y0 >= 2500 * k && m.y0 - 500 * k <= ly && m.y1 + 500 * k >= ly).sort((a, b) => a.x - b.x);
    // 先按写的翼缘宽/截面高配；画的肢宽和写的不一样（改了截面没改图）时，有肢距文字的放宽到 ±35%，靠肢距和缀条认
    for (const [w, free] of [[d.b, 0], [d.h, 0], [d.b, 1]]) { if (free && (best || !gap)) break; const tol = free ? 0.35 * w * k : Math.max(8, 0.03 * w) * k, limbs = [];
      for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) { const A = near[i], B = near[j], dx = B.x - A.x; if (dx > w * k + tol) break; if (Math.abs(dx - w * k) > tol) continue;
        const ov = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0); if (ov < 0.6 * Math.max(A.y1 - A.y0, B.y1 - B.y0) || ov < 2000 * k) continue; limbs.push({ c: (A.x + B.x) / 2, w: dx, y0: Math.min(A.y0, B.y0), y1: Math.max(A.y1, B.y1), ov }); }
      for (let i = 0; i < limbs.length; i++) for (let j = 0; j < limbs.length; j++) { const A = limbs[i], B = limbs[j], D = B.c - A.c; if (D < Math.max(1.2 * w, 500) * k || D > 3500 * k) continue; if (gap && Math.abs(D - gap * k) > Math.max(20, 0.03 * gap) * k) continue;
        if (free && Math.abs(A.w - B.w) > 0.03 * A.w) continue;
        if (Math.abs(A.y0 - B.y0) > 300 * k || Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0) < 0.8 * Math.max(A.y1 - A.y0, B.y1 - B.y0)) continue;
        const y0 = Math.min(A.y0, B.y0), y1 = Math.max(A.y1, B.y1), xa = A.c - 0.7 * w * k, xb = B.c + 0.7 * w * k;
        const dg = []; for (const q of obl) { const my = (q.a[1] + q.b[1]) / 2, qx0 = Math.min(q.a[0], q.b[0]), qx1 = Math.max(q.a[0], q.b[0]); if (my < y0 || my > y1 || qx0 < xa || qx1 > xb || qx1 - qx0 < 0.35 * D) continue;
          const sl = Math.sign((q.b[0] - q.a[0]) * (q.b[1] - q.a[1])), o = dg.find(o => o.sl === sl && Math.abs(o.my - my) < 0.18 * D); if (o) o.L = Math.max(o.L, q.L); else dg.push({ sl, my, L: q.L }); }
        if (dg.length < 2) continue; const dist0 = Math.max(0, A.c - w * k / 2 - lx, lx - (B.c + w * k / 2)), sc = dist0 + (gap ? 0 : 0.2 * Math.abs(w - d.b) * k) + (free ? 0.5 * Math.abs(A.w - w * k) : 0);
        if (!best || sc < best.sc - 1 || (Math.abs(sc - best.sc) <= 1 && D < best.D)) best = { sc, A, B, D, w, y0, y1, dg }; } }
    if (!best) continue; const { A, B, D, w, y0, y1, dg } = best;
    if (used.some(u => Math.abs(u.x - (A.c + B.c) / 2) < 300 * k && Math.min(u.y1, y1) - Math.max(u.y0, y0) > 0.5 * (y1 - y0))) continue; used.push({ x: (A.c + B.c) / 2, y0, y1 });
    // 横穿两肢的水平线：同一高度断开的（上柱穿过肩梁处）连成一条
    const rows = []; for (const q of flat) { if (q.x1 < A.c - 2500 * k || q.x0 > B.c + 2500 * k || q.x1 - q.x0 > D + 6000 * k || q.y < y0 - 100 * k || q.y > y1 + 300 * k) continue; const r = rows.find(r => Math.abs(r.y - q.y) <= 3 * k); if (r) r.s.push(q); else rows.push({ y: q.y, s: [q] }); }
    for (const r of rows) { r.s.sort((a, b) => a.x0 - b.x0); const m = []; for (const q of r.s) { const l = m[m.length - 1]; if (l && q.x0 <= l[1] + 900 * k) l[1] = Math.max(l[1], q.x1); else m.push([q.x0, q.x1]); }
      const c = m.find(v => v[0] <= A.c + 60 * k && v[1] >= B.c - 60 * k); r.L = c ? c[1] - c[0] : 0; r.one = Math.max(...r.s.map(q => Math.min(q.x1, B.c + w * k) - Math.max(q.x0, A.c - w * k))); }
    const wide = rows.filter(r => r.L >= D + 0.6 * w * k && r.L <= D + w * k + 2600 * k).sort((a, b) => b.y - a.y);
    // 肩梁：两肢顶上一对横线（上、下翼缘），间距 300~1800
    let sh = null; const tops = wide.filter(r => Math.abs(r.y - y1) <= 250 * k); for (const t of tops) { const b = wide.filter(r => t.y - r.y >= 300 * k && t.y - r.y <= 1800 * k)[0]; if (b && (!sh || t.L > sh.t.L + 1)) sh = { t, b }; }
    const shY = sh ? sh.b.y : y1 - 0.5 * D;
    // 中段牛腿梁（双层吊车）：肩梁以下、比两肢外皮每边宽出 200 以上的一对横线
    const mid = []; { const W = wide.filter(r => r.y < shY - 500 * k && r.y > y0 + 1500 * k && r.L >= D + w * k + 400 * k); for (const t of W) { if (mid.some(m => t.y >= m.b.y - 50 * k && t.y <= m.t.y + 50 * k)) continue; const b = W.find(r => t.y - r.y >= 300 * k && t.y - r.y <= 1500 * k && Math.abs(r.L - t.L) <= 0.1 * t.L); if (b) mid.push({ t, b }); } }
    const inBox = y => y >= shY - 60 * k || mid.some(m => y >= m.b.y - 60 * k && y <= m.t.y + 60 * k);
    const hz = []; for (const r of rows.slice().sort((a, b) => a.y - b.y)) { if (r.y < y0 + 60 * k || inBox(r.y)) continue; if (r.one < 0.55 * D) continue; const l = hz[hz.length - 1]; if (l && r.y - l.y < 160 * k) { l.L = Math.max(l.L, Math.min(r.one, D)); continue; } hz.push({ y: r.y, L: Math.min(r.one, D) }); }
    // 缀条节点板：肢内侧边线往里 40~300 的短竖线（高 250~900），有才算（缀条直接焊在肢上的没有节点板）
    const gx = []; for (const q of segs) { if (Math.abs(q.a[0] - q.b[0]) > 0.5 * k || q.L < 200 * k || q.L > 900 * k) continue; const my = (q.a[1] + q.b[1]) / 2, x = q.a[0], dl = x - (A.c + A.w / 2), dr = (B.c - B.w / 2) - x, e = Math.min(dl >= 40 * k ? dl : Infinity, dr >= 40 * k ? dr : Infinity); if (e > 300 * k || my < y0 + 800 * k || my > shY - 100 * k || inBox(my)) continue; if (!gx.some(g => Math.abs(g.my - my) < 250 * k)) gx.push({ my, e: e / k, h: q.L / k }); }
    const md = a => a.length ? a.slice().sort((p, q) => p - q)[Math.floor(a.length / 2)] : 0, r5 = v => Math.round(v / k / 5) * 5;
    out.push({ lb, x1: A.c, x2: B.c, y0, y1, w, geom: [[A.c, y0, A.c, y1], [B.c, y0, B.c, y1]], len: (y1 - y0) / k,
      lat: { gap: r5(D), nD: dg.length, lD: r5(md(dg.map(o => o.L))), nH: hz.length, lH: r5(md(hz.map(o => o.L))), gus: gx.length >= 0.4 * dg.length ? { n: gx.length, e: Math.round(md(gx.map(g => g.e))), h: Math.round(md(gx.map(g => g.h)) * 1.25) } : null, H: d.h, b: d.b, tw: d.tw, tf: d.tf,
        sh: sh ? { W: r5(sh.t.L), Wb: r5(sh.b.L), h: r5(sh.t.y - sh.b.y) } : null, mid: mid.map(m => ({ W: r5(m.t.L), Wb: r5(m.b.L), h: r5(m.t.y - m.b.y) })) } }); }
  return out;
}
function frameMembersOf(segs, labels, k = 1) {
  const TOL = 40 * k;
  const depthRange = sp => {
    const d = sp.dims || {};
    if (d.hs) return [Math.min(...d.hs), Math.max(...d.hs)];
    const h = d.h || d.H || d.b || 0; return [h, h];
  };
  const steep = q => Math.abs(q.b[1] - q.a[1]) > Math.abs(q.b[0] - q.a[0]) * 1.2;
  const flat = q => Math.abs(q.b[0] - q.a[0]) > Math.abs(q.b[1] - q.a[1]) * 1.2;
  const P = segs.map((q, i) => Object.assign({ id: i }, q));
  { const hz = labels.filter(l => !l.vert && !l.lead); for (const l of hz) { const h = (l.t && l.t.h) || 300; l.row = hz.filter(m => Math.abs(m.c[1] - l.c[1]) < 0.5 * h).length >= 5; } }
  const angDiff = (q, r) => { let d = Math.abs(q.ang - r.ang); return Math.min(d, Math.PI - d); };
  const crossAt = (q, r) => { // 两线段交点：q 上参数 t、r 上参数 s
    const d1 = [q.b[0] - q.a[0], q.b[1] - q.a[1]], d2 = [r.b[0] - r.a[0], r.b[1] - r.a[1]];
    const den = d1[0] * d2[1] - d1[1] * d2[0]; if (Math.abs(den) < 1e-9) return null;
    const w = [r.a[0] - q.a[0], r.a[1] - q.a[1]];
    return { t: (w[0] * d2[1] - w[1] * d2[0]) / den, s: (w[0] * d1[1] - w[1] * d1[0]) / den };
  };
  // 截面文字中心沿垂直于构件的方向打一条射线：找“两组轮廓线、间距≈截面高（或侧面画法时≈翼缘宽）”的构件
  function probe(lb, sx) {
    const H = !lb.vert; // 横写文字：构件是横的（梁），沿 x 定位；竖写文字：构件是竖的（柱），沿 y 定位
    const s0 = H ? lb.c[0] + sx : lb.c[1] + sx, w0 = H ? lb.c[1] : lb.c[0];
    const hits = [];
    for (const q of P) {
      if (H ? !flat(q) : !steep(q)) continue;
      const u0 = H ? q.a[0] : q.a[1], u1 = H ? q.b[0] : q.b[1];
      if (s0 < Math.min(u0, u1) || s0 > Math.max(u0, u1) || u0 === u1) continue;
      const f = (s0 - u0) / (u1 - u0); const w = H ? q.a[1] + f * (q.b[1] - q.a[1]) : q.a[0] + f * (q.b[0] - q.a[0]);
      const cs = H ? Math.abs(q.b[0] - q.a[0]) / q.L : Math.abs(q.b[1] - q.a[1]) / q.L;
      hits.push({ w, q, cs });
    }
    hits.sort((a, b) => a.w - b.w);
    const G = []; for (const h of hits) { const g = G[G.length - 1]; if (g && h.w - g.w1 <= TOL) { g.w1 = h.w; g.hs.push(h); } else G.push({ w0: h.w, w1: h.w, hs: [h] }); }
    const [hmin, hmax] = depthRange(lb.sp);
    const dd = lb.sp.dims || {};
    const bW = lb.sp.kind === 'H' || lb.sp.kind === 'CROSS' ? (dd.b || 0) : 0; // 侧面（弱轴）画法：看到的是翼缘宽 b，中间有腹板线
    const alts = lb.sp.kind === 'CROSS' ? [dd.h, dd.h2, dd.b].filter(Boolean) : [];
    // 截面文字统一排成一行写在刚架上方（每段梁一个，用短竖线分段）：离构件可能 10 m 以上（雨篷外挑梁比屋面梁低很多），放宽到 16 m
    // 柱的截面文字一般贴着柱写（2.5 m 内）；也有写在柱内侧 2.5~5 m 处的（边柱文字写到跨内）：这时要求截面高对得上（lev 2），
    //   且这根柱旁边没有离它更近的别的竖写截面文字（那根柱另有文字），免得一根柱配上两份文字
    const maxDist = (lb.vert ? 5000 : lb.row ? 16000 : 9000) * k, nearV = 2500 * k;
    const isThin = g => g.w1 - g.w0 <= 25 * k;
    let best = null;
    for (let i = 0; i + 1 < G.length; i++) for (const j of [i + 1, i + 2]) {
      if (j >= G.length) continue;
      const g1 = G[i], g2 = G[j];
      if (j === i + 2) { const gm = G[i + 1]; const mid = (gm.w0 + gm.w1) / 2, c0 = (g1.w0 + g2.w1) / 2; if (!isThin(gm) || Math.abs(mid - c0) > 0.15 * (g2.w1 - g1.w0)) continue; }
      const cs = (g1.hs[0].cs + g2.hs[0].cs) / 2;
      const d = (g2.w1 - g1.w0) * cs / k; // 外皮到外皮，换算成垂直于构件轴线的高度（实长 mm）
      const dist = w0 >= g2.w1 ? w0 - g2.w1 : w0 <= g1.w0 ? g1.w0 - w0 : 0;
      if (dist > maxDist) continue;
      const okR = (lo, hi, f1, f2) => d >= f1 * lo - 30 && d <= f2 * hi + 30;
      let lev = 0, weak = false;
      if (okR(hmin, hmax, 0.88, 1.12) || alts.some(a => okR(a, a, 0.9, 1.1))) lev = 2;
      else if (j === i + 2 && bW && okR(bW, bW, 0.88, 1.12)) { lev = 2; weak = true; }
      else if (j === i + 1 && d >= 0.6 * hmin - 5 && d <= 1.5 * hmax + 5) lev = 1; // ±5：正好卡在 1.5 倍（200 宽画成 300）时，坐标零头会让同样的柱有的认、有的不认
      else if (j === i + 2 && bW && d >= 0.6 * bW - 5 && d <= 1.5 * bW + 5) { lev = 1; weak = true; } // 侧面画法、画的宽度和标注翼缘宽不一致（图面没跟着改）
      if (!lev) continue;
      if (lb.vert && dist > nearV) { if (lev !== 2 || weak) continue; const wc = (g1.w0 + g2.w1) / 2, qq = g1.hs[0].q, y0 = Math.min(qq.a[1], qq.b[1]), y1 = Math.max(qq.a[1], qq.b[1]);
        if (labels.some(o => { if (o === lb || !o.vert || o.c[1] < y0 || o.c[1] > y1 || Math.abs(o.c[0] - wc) >= Math.abs(w0 - wc)) return false;
          const [a0, a1] = o.sp ? depthRange(o.sp) : [0, 0]; return d >= 0.88 * a0 - 30 && d <= 1.12 * a1 + 30; })) continue; } // 只有截面高也对得上这根柱的更近文字才算“竞争”
      const sc = dist + (lev === 2 ? 0 : 3000 * k) + (j === i + 2 ? 50 * k : 0);
      if (!best || sc < best.sc) best = { sc, g1, g2, gm: j === i + 2 ? G[i + 1] : null, d, lev, dist, H, s0, weak };
    }
    return best;
  }
  // 沿一条轮廓线往两头追：接上同图层、同向（≤15°）、端点相距 ≤ 80 的线；缝里横着端板（长度与构件高相当的短线）就停；
  // 被别的构件挡住（缝 ≥100、缝里横着的是长线）时，同一直线上隔开的下一段也接上
  function trace(seed, H, dep, allowJump = false) {
    const key = q => H ? [q.a[0], q.b[0]] : [q.a[1], q.b[1]];
    const plateLike = r => angDiff(r, seed) > 0.75 && r.L >= 0.5 * dep * k && r.L <= 2.5 * dep * k + 300 * k;
    const segsOut = [{ q: seed, lo: Math.min(...key(seed)), hi: Math.max(...key(seed)) }];
    const used = new Set([seed.id]); let jumps = 0;
    for (const dir of [1, -1]) {
      let cur = seed, guard = 0;
      while (guard++ < 80) {
        const [u0, u1] = key(cur); const curEnd = dir > 0 ? Math.max(u0, u1) : Math.min(u0, u1);
        const E = curEnd === u0 ? cur.a : cur.b;
        let nxt = null, nd = Infinity, nfar = Infinity;
        for (const r of P) {
          if (used.has(r.id) || angDiff(r, cur) > 0.26 || r.layer !== cur.layer) continue;
          const [r0, r1] = key(r); const near = dir > 0 ? Math.min(r0, r1) : Math.max(r0, r1);
          const nearPt = near === r0 ? r.a : r.b; const g = Math.hypot(nearPt[0] - E[0], nearPt[1] - E[1]);
          const far = (dir > 0 ? Math.max(r0, r1) : Math.min(r0, r1)) * dir;
          // 几条线从同一点接出去（重线：一条到端板为止，一条画过了头）：取走得最短的那条，不靠线的先后顺序
          if (g > 80 * k || g > nd + 1 * k || (g > nd - 1 * k && far >= nfar)) continue;
          if (far <= curEnd * dir + 20 * k) continue; // 要往前走
          if (g > 1) { const gs = { a: E, b: nearPt }; let blk = false;
            for (const b of P) { if (!plateLike(b)) continue; const x = crossAt(gs, b); if (x && x.t > -0.3 && x.t < 1.3 && x.s > -0.02 && x.s < 1.02) { blk = true; break; } }
            if (blk) continue; }
          nd = Math.min(nd, g); nfar = far; nxt = r;
        }
        if (!nxt && allowJump) {
          const ux = Math.cos(cur.ang), uy = Math.sin(cur.ang);
          for (const r of P) {
            if (used.has(r.id) || angDiff(r, cur) > 0.03 || r.layer !== cur.layer) continue;
            const [r0, r1] = key(r); const near = dir > 0 ? Math.min(r0, r1) : Math.max(r0, r1);
            const nearPt = near === r0 ? r.a : r.b; const g = Math.hypot(nearPt[0] - E[0], nearPt[1] - E[1]);
            if (g < 100 * k || g > Math.max(1500, 2.5 * dep) * k || g >= nd) continue;
            if ((near - curEnd) * dir <= 0) continue;
            const off = Math.abs(-(nearPt[0] - E[0]) * uy + (nearPt[1] - E[1]) * ux); if (off > 15 * k) continue;
            const ex = 30 * k / g, gs = { a: [E[0] - (nearPt[0] - E[0]) * ex, E[1] - (nearPt[1] - E[1]) * ex], b: [nearPt[0] + (nearPt[0] - E[0]) * ex, nearPt[1] + (nearPt[1] - E[1]) * ex] }; let nLong = 0;
            for (const b of P) { if (angDiff(b, cur) < 0.75 || b.L < Math.max(2.5 * dep, 1500) * k) continue; const x = crossAt(gs, b); if (x && x.t > 0 && x.t < 1 && x.s > 0 && x.s < 1) nLong++; }
            if (nLong >= 2) { nd = g; nxt = r; }
          }
          if (nxt) jumps++;
        }
        if (!nxt) break;
        used.add(nxt.id); segsOut.push({ q: nxt, lo: Math.min(...key(nxt)), hi: Math.max(...key(nxt)) }); cur = nxt;
      }
    }
    return { segs: segsOut, lo: Math.min(...segsOut.map(s => s.lo)), hi: Math.max(...segsOut.map(s => s.hi)), jumps };
  }
  function jumpFrom(cur, H, dep, dir, used) {
    const key = q => H ? [q.a[0], q.b[0]] : [q.a[1], q.b[1]];
    const [u0, u1] = key(cur); const curEnd = dir > 0 ? Math.max(u0, u1) : Math.min(u0, u1); const E = curEnd === u0 ? cur.a : cur.b;
    const ux = Math.cos(cur.ang), uy = Math.sin(cur.ang); let best = null;
    for (const r of P) {
      if (used.has(r.id) || angDiff(r, cur) > 0.03 || r.layer !== cur.layer) continue;
      const [r0, r1] = key(r); const near = dir > 0 ? Math.min(r0, r1) : Math.max(r0, r1);
      const nearPt = near === r0 ? r.a : r.b; const g = Math.hypot(nearPt[0] - E[0], nearPt[1] - E[1]);
      if (g < 100 * k || g > Math.max(1500, 2.5 * dep) * k || (best && g >= best.g)) continue;
      if ((near - curEnd) * dir <= 0) continue;
      const off = Math.abs(-(nearPt[0] - E[0]) * uy + (nearPt[1] - E[1]) * ux); if (off > 3 * k) continue; // 必须在同一直线上（宽度不变）；宽度变了的是另一根构件（如女儿墙柱）
      const ex = 30 * k / g, gs = { a: [E[0] - (nearPt[0] - E[0]) * ex, E[1] - (nearPt[1] - E[1]) * ex], b: [nearPt[0] + (nearPt[0] - E[0]) * ex, nearPt[1] + (nearPt[1] - E[1]) * ex] }; let nLong = 0;
      for (const b of P) { if (angDiff(b, cur) < 0.75 || b.L < Math.max(2.5 * dep, 1500) * k) continue; const x = crossAt(gs, b); if (x && x.t > 0 && x.t < 1 && x.s > 0 && x.s < 1) nLong++; }
      if (nLong >= 2) best = { r, g };
    }
    return best;
  }
  // 一组轮廓线（同一翼缘的几条线）：取至少一半的线都覆盖到的范围（个别伸进柱里的参考线不算）
  const groupCover = trs => { const n = trs.length, need = Math.ceil(n / 2);
    const los = trs.map(t => t.lo).sort((a, b) => b - a), his = trs.map(t => t.hi).sort((a, b) => a - b);
    return [los[need - 1], his[need - 1]]; };
  const members = [], unmatched = [];
  for (const lb of labels) {
    // 文字正对着端板/拼接缝时，射线可能穿过缝、配错线（如配到支撑斜线上，间距对不上）：间距对不上的，左右挪一挪再找，找到对得上的就用它
    let m = null; for (const sx of [0, 400 * k, -400 * k, 900 * k, -900 * k]) { const m1 = probe(lb, sx); if (!m1) continue; if (!m || m1.lev > m.lev) m = m1; if (m.lev === 2) break; }
    if (!m) { unmatched.push(lb); continue; }
    const groups = [m.g1, m.g2].concat(m.weak && m.gm ? [m.gm] : []);
    const trG = groups.map(g => g.hs.map(h => trace(h.q, m.H, m.d)));
    const covs = trG.map(groupCover);
    // 构件被前面画的别的构件（斜梁、梁）挡住一段：两侧轮廓线都在同一直线上、隔同样一段又接着画（宽度不变）才算同一根，接过去
    for (const dir of [1, -1]) for (let rep = 0; rep < 3; rep++) {
      const jp = [0, 1].map(gi => { const trs = trG[gi]; const t = trs.reduce((a, b) => (dir > 0 ? (b.hi > a.hi ? b : a) : (b.lo < a.lo ? b : a)));
        const sg = t.segs.reduce((a, b) => (dir > 0 ? (b.hi > a.hi ? b : a) : (b.lo < a.lo ? b : a)));
        return jumpFrom(sg.q, m.H, m.d, dir, new Set(trG.flat().flatMap(x => x.segs.map(y => y.q.id)))); });
      if (!jp[0] || !jp[1] || Math.abs(jp[0].g - jp[1].g) > 60 * k) break;
      jp.forEach((j, gi) => { const t = trace(j.r, m.H, m.d); trG[gi].push(t); });
      [0, 1].forEach(gi => { const c = groupCover(trG[gi]); const all = trG[gi]; const ext = dir > 0 ? Math.max(...all.map(t => t.hi)) : Math.min(...all.map(t => t.lo));
        if (dir > 0) covs[gi] = [covs[gi][0], ext]; else covs[gi] = [ext, covs[gi][1]]; });
      m.jumps = (m.jumps || 0) + 1;
    }
    const ids = new Set(trG.flat().flatMap(t => t.segs.map(s => s.q.id)));
    members.push({ lb, m, H: m.H, trG, ids, lo: Math.min(...covs.map(c => c[0])), hi: Math.max(...covs.map(c => c[1])) });
  }
  // 截面高和图上画的对不上（lev 1）的文字，不能抢已经配准（lev 2）的构件的轮廓线：那是别的构件（如牛腿的截面文字配到了旁边吊车梁、屋面梁的轮廓上）
  { const strong = new Set(); for (const mb of members) if (mb.m.lev === 2) for (const i of mb.ids) strong.add(i);
    for (let i = members.length - 1; i >= 0; i--) { const mb = members[i]; if (mb.m.lev === 2) continue;
      const sh = [...mb.ids].filter(x => strong.has(x)).length;
      // 横放的长构件（>20 m，比一跨刚架梁的一段还长）截面高对不上：多半是牛腿/短梁的截面文字配到了吊车梁、墙梁这类长轮廓上，不算
      const longH = mb.H && !mb.m.weak && (mb.hi - mb.lo) / k > 20000 && members.some(o => o.m.lev === 2);
      if (sh > 0 || longH) { unmatched.push(mb.lb); members.splice(i, 1); } } }
  // 同一根柱上下两段写了两个截面（如夹层以下 H450x420x12x20、以上 H450x250x6x12），图面却按一个宽度通长画（下段宽度没跟着改）：
  //   下段文字按截面宽配不上线。文字紧贴着（≤1 m）一根已配上的柱的轮廓线时，就是这根柱的另一段：也配到这组轮廓线上，后面按两个文字之间的断点/梁位分段
  for (let i = unmatched.length - 1; i >= 0; i--) { const lb = unmatched[i]; if (!lb.vert || !lb.sp) continue;
    const host = members.find(o => !o.H && o.m.lev === 2 && o.lb.text !== lb.text && lb.c[1] > o.lo && lb.c[1] < o.hi && lb.c[0] >= o.m.g1.w0 - 1000 * k && lb.c[0] <= o.m.g2.w1 + 1000 * k && Math.abs(o.lb.c[1] - lb.c[1]) > 1500 * k);
    if (!host) continue;
    const m = Object.assign({}, host.m, { s0: lb.c[1], dist: 0, lev: 2, drawnW: true });
    members.push({ lb, m, H: false, trG: host.trG, ids: host.ids, lo: host.lo, hi: host.hi }); unmatched.splice(i, 1); }
  const spanAt0 = (ms, H, u) => { const ws = [];
    for (const mb of ms) for (const t of mb.trG.flat()) for (const sg of t.segs) { if (u < sg.lo - 20 * k || u > sg.hi + 20 * k) continue; const q = sg.q;
      const [u0, u1] = H ? [q.a[0], q.b[0]] : [q.a[1], q.b[1]]; if (Math.abs(u1 - u0) < 1e-6) continue; const f = Math.max(0, Math.min(1, (u - u0) / (u1 - u0)));
      ws.push(H ? q.a[1] + f * (q.b[1] - q.a[1]) : q.a[0] + f * (q.b[0] - q.a[0])); }
    return ws.length >= 2 ? [Math.min(...ws), Math.max(...ws)] : null; };
  // 同一根构件（轮廓线有共用的）上有几个截面文字：在相邻两个文字之间，找轮廓线断开最多的位置分段
  const chains = [];
  for (const mb of members) {
    const ch = chains.find(c => c.H === mb.H && c.ms.some(o => [...mb.ids].some(i => o.ids.has(i))));
    if (ch) ch.ms.push(mb); else chains.push({ H: mb.H, ms: [mb] });
  }
  // 同一根屋面梁上相邻几段的轮廓线没有共用的（各段描的是重线里不同的那条）：一段量出的范围盖过了另一段的截面文字处、
  // 且两段在那里的上下边重合，就是同一根梁，并成一串再分段（不然一段会一直量到别的段里去，多跨刚架的屋面梁量出 30 多米）
  for (let again = true; again;) { again = false;
    for (let i = 0; i < chains.length && !again; i++) for (let j = 0; j < chains.length && !again; j++) { if (i === j) continue; const A = chains[i], B = chains[j]; if (A.H !== B.H) continue;
      const aLo = Math.min(...A.ms.map(m => m.lo)), aHi = Math.max(...A.ms.map(m => m.hi));
      const hit = B.ms.some(mb => { const u = mb.m.s0; if (u <= aLo + 100 * k || u >= aHi - 100 * k) return false;
        const sa = spanAt0(A.ms, A.H, u), sb = spanAt0([mb], B.H, u); if (!sa || !sb) return false;
        const ov = Math.min(sa[1], sb[1]) - Math.max(sa[0], sb[0]); return ov > 0.6 * Math.min(sa[1] - sa[0], sb[1] - sb[0]) && Math.min(sa[1] - sa[0], sb[1] - sb[0]) > 50 * k; });
      if (hit) { A.ms.push(...B.ms); chains.splice(j, 1); again = true; } } }
  // 构件在 u 处（沿构件方向的坐标）两条边的横向坐标：取覆盖 u 的轮廓线在该处的坐标的最小、最大值
  const spanAt = (ms, H, u) => { const ws = [];
    for (const mb of ms) for (const t of mb.trG.flat()) for (const sg of t.segs) { if (u < sg.lo - 20 * k || u > sg.hi + 20 * k) continue; const q = sg.q;
      const [u0, u1] = H ? [q.a[0], q.b[0]] : [q.a[1], q.b[1]]; if (Math.abs(u1 - u0) < 1e-6) continue; const f = Math.max(0, Math.min(1, (u - u0) / (u1 - u0)));
      ws.push(H ? q.a[1] + f * (q.b[1] - q.a[1]) : q.a[0] + f * (q.b[0] - q.a[0])); }
    return ws.length >= 2 ? [Math.min(...ws), Math.max(...ws)] : null; };
  // pos 处横穿构件的板：先用覆盖 pos 的轮廓线求出构件在该处的两条边，再找方向与构件相差 >43°、长度与截面高相当、跨过大部分截面高的短线
  const platesAt = (ch, pos) => {
    const ws = []; let ang0 = null;
    for (const mb of ch.ms) for (const t of mb.trG.flat()) for (const sg of t.segs) { if (pos < sg.lo - 60 * k || pos > sg.hi + 60 * k) continue; const q = sg.q;
      const [u0, u1] = ch.H ? [q.a[0], q.b[0]] : [q.a[1], q.b[1]]; if (Math.abs(u1 - u0) < 1e-6) continue; const f = (pos - u0) / (u1 - u0);
      ws.push(ch.H ? q.a[1] + f * (q.b[1] - q.a[1]) : q.a[0] + f * (q.b[0] - q.a[0])); if (ang0 === null) ang0 = q.ang; }
    const res = { out: 0, flush: 0 }; if (ws.length < 2) return res;
    const w0 = Math.min(...ws), w1 = Math.max(...ws), dep = w1 - w0; if (dep < 50 * k) return res;
    for (const r of P) { if (angDiff(r, { ang: ang0 }) < 0.75 || r.L < 0.5 * dep || r.L > 2.5 * dep + 300 * k) continue;
      const u = ch.H ? (r.a[0] + r.b[0]) / 2 : (r.a[1] + r.b[1]) / 2; if (Math.abs(u - pos) > 60 * k) continue;
      const wa = ch.H ? Math.min(r.a[1], r.b[1]) : Math.min(r.a[0], r.b[0]), wb = ch.H ? Math.max(r.a[1], r.b[1]) : Math.max(r.a[0], r.b[0]);
      if (wa > w0 + 0.25 * dep || wb < w1 - 0.25 * dep) continue;
      if (wa < w0 - 10 * k || wb > w1 + 10 * k) res.out++; else res.flush++; }
    return res; };
  const parts = [];
  for (const ch of chains) {
    const lo = Math.min(...ch.ms.map(m => m.lo)), hi = Math.max(...ch.ms.map(m => m.hi));
    ch.ms.sort((a, b) => a.m.s0 - b.m.s0);
    const ends = []; for (const mb of ch.ms) for (const t of mb.trG.flat()) for (const sg of t.segs) ends.push(sg.lo, sg.hi);
    // 两头：轮廓线越过端板（伸出翼缘的板）又画了一小段（≤1.5 m 或 3 倍截面高、这段里没有截面文字），那一小段是柱顶/梁端的节点区，构件到端板为止
    const clus = arr => { const cl = []; for (const e of arr.slice().sort((x, y) => x - y)) { const c = cl[cl.length - 1]; if (c && e - c.e1 < 60 * k) { c.e1 = e; c.n++; c.s += e; } else cl.push({ e0: e, e1: e, n: 1, s: e }); } return cl.map(c => c.s / c.n); };
    const depC = Math.max(...ch.ms.map(mb => mb.m.d)), lim = Math.max(1500 * k, 3 * depC);
    //   只有这一小段落在别的构件（柱顶节点区）里面时才截掉；端板外面是独立的短柱头、没有别的构件覆盖时照样计入
    let lo2 = lo, hi2 = hi;
    { const fs0 = ch.ms[0].m.s0, ls0 = ch.ms[ch.ms.length - 1].m.s0;
      // 节点区里构件常只剩一条翼缘线：取端板里侧半个截面高处的上下边，求构件中线
      const insideOther = (a, b, uIn) => { const u = (a + b) / 2; let sp = spanAt(ch.ms, ch.H, u); if (!sp || sp[1] - sp[0] < 0.3 * depC) sp = spanAt(ch.ms, ch.H, uIn); if (!sp) return false; const w = (sp[0] + sp[1]) / 2;
        const pt = ch.H ? [u, w] : [w, u];
        return members.some(o => o.H !== ch.H && !ch.ms.includes(o) && (() => { const ou = o.H ? pt[0] : pt[1], ow = o.H ? pt[1] : pt[0]; if (ou < o.lo - 20 * k || ou > o.hi + 20 * k) return false;
          // 变截面柱在柱顶附近内翼缘可能已断开：在 u 上下一个截面高的范围内多取几处，取最宽的范围
          let w0 = Infinity, w1 = -Infinity; for (const f of [0, -0.5, -1, 0.5, 1]) { const uu = Math.max(o.lo, Math.min(o.hi, ou + f * o.m.d)); const s2 = spanAt([o], o.H, uu); if (s2) { w0 = Math.min(w0, s2[0]); w1 = Math.max(w1, s2[1]); } }
          return w1 - w0 > 0.3 * o.m.d && ow >= w0 - 20 * k && ow <= w1 + 20 * k; })()); };
      const cA = clus(ends.filter(e => e > lo + 100 * k && e < Math.min(lo + lim, fs0))).filter(pos => platesAt(ch, pos).out > 0);
      if (cA.length && insideOther(lo, cA[0], cA[0] + 0.5 * depC)) lo2 = cA[0];
      const cB = clus(ends.filter(e => e < hi - 100 * k && e > Math.max(hi - lim, ls0))).filter(pos => platesAt(ch, pos).out > 0);
      if (cB.length && insideOther(cB[cB.length - 1], hi, cB[cB.length - 1] - 0.5 * depC)) hi2 = cB[cB.length - 1]; }
    const cuts = [lo2];
    for (let i = 0; i + 1 < ch.ms.length; i++) {
      const a = ch.ms[i].m.s0, b = ch.ms[i + 1].m.s0, mid = (a + b) / 2;
      const cand = ends.filter(e => e > a && e < b).sort((x, y) => x - y);
      const cl = []; for (const e of cand) { const c = cl[cl.length - 1]; if (c && e - c.e1 < 60 * k) { c.e1 = e; c.n++; c.s += e; } else cl.push({ e0: e, e1: e, n: 1, s: e }); }
      // 拼接处有端板（横穿整个截面高、常伸出翼缘外的短线），屋脊折点、加劲肋处没有或不伸出：有端板的断点优先，再比断开的线头多少
      // 上下两段截面高差得多的柱（吊车柱下柱 H850、上柱 H500）：分界取图上宽度真正变过来的位置（肩梁顶，下柱自己的翼缘线到头处），
      //   不取肩梁里的第一块横板——肩梁那一段画的还是下柱的宽度，归下柱
      const dA = ch.ms[i].m.d, dB = ch.ms[i + 1].m.d, wAt = u => { const sp = spanAt(ch.ms, ch.H, u); return sp ? (sp[1] - sp[0]) / k : null; };
      const near = (w, d) => w !== null && Math.abs(w - d) <= 0.12 * d + 30;
      const step = !ch.H && Math.max(dA, dB) > 1.2 * Math.min(dA, dB);
      let best = null; for (const c of cl) { const pos = c.s / c.n; const pl = platesAt(ch, pos);
        const wc = step && near(wAt(pos - 60 * k), dA) && near(wAt(pos + 60 * k), dB) ? 1 : 0;
        const sc = wc * 1e10 + Math.min(2, pl.out) * 1e9 + Math.min(2, pl.flush) * 1e8 + c.n * 1e6 - Math.abs(pos - mid); if (!best || sc > best.sc) best = { sc, pos }; }
      cuts.push(best ? best.pos : mid);
    }
    cuts.push(hi2);
    ch.ms.forEach((mb, i) => {
      const t1 = cuts[i], t2 = cuts[i + 1];
      // 长度：沿覆盖最长的那条轮廓线的实际走向（斜梁按坡度），没覆盖到的部分按平均坡度补
      const trBest = mb.trG.flat().reduce((a, t) => (t.hi - t.lo > a.hi - a.lo ? t : a));
      let len = 0, cov = 0; const geom = [];
      for (const sg of trBest.segs) { const a = Math.max(t1, sg.lo), b = Math.min(t2, sg.hi); if (b <= a) continue;
        const q = sg.q; const du = mb.H ? Math.abs(q.b[0] - q.a[0]) : Math.abs(q.b[1] - q.a[1]); len += (b - a) * q.L / du; cov += b - a;
        const at = v => { const [u0, u1] = mb.H ? [q.a[0], q.b[0]] : [q.a[1], q.b[1]]; const f = (v - u0) / (u1 - u0); return [q.a[0] + f * (q.b[0] - q.a[0]), q.a[1] + f * (q.b[1] - q.a[1])]; };
        geom.push([...at(a), ...at(b)]); }
      const f0 = cov > 0 ? len / cov : 1; const rest = (t2 - t1) - cov; if (rest > 0) len += rest * f0;
      parts.push({ text: mb.lb.text, sp: mb.lb.sp, len: len / k, t1, t2, H: mb.H, depth: mb.m.d, lev: mb.m.lev, weak: mb.m.weak, jumps: mb.m.jumps || 0, geom, dist: mb.m.dist / k, chain: chains.indexOf(ch), lb: mb.lb });
    });
  }
  const usedIds = new Set(); for (const mb of members) for (const i of mb.ids) usedIds.add(i);
  return { parts, unmatched, members, usedIds };
}

// 刚架立面里单线画的支撑、系杆、托架腹杆（Φ圆钢、圆管、角钢）：
// 文字与线平行且贴着线写的，配那根线；横写在交叉撑中间的，配交叉的两根斜线；同一根线只算一次
function frameBracesOf(segs, labels, k, usedIds, dbg = null) {
  const out = [], taken = new Set();
  const P = segs.map((q, i) => Object.assign({ id: i }, q));
  const angDiff = (a, b) => { let d = Math.abs(a - b) % Math.PI; return Math.min(d, Math.PI - d); };
  const proj = (q, c) => { const ux = (q.b[0] - q.a[0]) / q.L, uy = (q.b[1] - q.a[1]) / q.L; const vx = c[0] - q.a[0], vy = c[1] - q.a[1]; return { t: vx * ux + vy * uy, d: Math.abs(-vx * uy + vy * ux) }; };
  for (const lb of labels) {
    let best = null;
    for (const q of P) { if (q.L < 1000 * k || usedIds.has(q.id)) continue;
      if (angDiff(q.ang, lb.rot) > 0.2) continue; /* 斜杆旁的文字常和杆件差几度 */ const { t, d } = proj(q, lb.c); if (t < -0.05 * q.L || t > 1.05 * q.L || d > 1200 * k) continue;
      if (!best || d < best.d) best = { q, d }; }
    // 一根长系杆上隔几跨写一次截面：最近的那根线已经被前一个文字算过，这个文字不再另找线
    if (best && taken.has(best.q.id)) { if (dbg) dbg.push({ text: lb.text, c: lb.c, res: 'same-line' }); continue; }
    let lines = null, how = '';
    if (best) { lines = [best.q]; how = '文字顺着线写'; }
    else { // 交叉撑：横写的文字在交叉点附近
      const diag = P.filter(q => { if (q.L < 1500 * k || usedIds.has(q.id) || taken.has(q.id)) return false; const a = q.ang % Math.PI; const dg = Math.min(a, Math.PI - a); if (dg < 0.26 || dg > 1.31) return false;
        const { t, d } = proj(q, lb.c); return t > 0 && t < q.L && d < 1500 * k; });
      let bp = null;
      for (let i = 0; i < diag.length; i++) for (let j = i + 1; j < diag.length; j++) { const A = diag[i], B = diag[j];
        if ((Math.tan(A.ang) > 0) === (Math.tan(B.ang) > 0)) continue;
        const d1 = [A.b[0] - A.a[0], A.b[1] - A.a[1]], d2 = [B.b[0] - B.a[0], B.b[1] - B.a[1]], den = d1[0] * d2[1] - d1[1] * d2[0]; if (Math.abs(den) < 1e-9) continue;
        const w = [B.a[0] - A.a[0], B.a[1] - A.a[1]], t = (w[0] * d2[1] - w[1] * d2[0]) / den, u = (w[0] * d1[1] - w[1] * d1[0]) / den;
        if (t < 0.05 || t > 0.95 || u < 0.05 || u > 0.95) continue;
        const X = [A.a[0] + t * d1[0], A.a[1] + t * d1[1]], dd = Math.hypot(X[0] - lb.c[0], X[1] - lb.c[1]);
        if (dd < 2000 * k && (!bp || dd < bp.dd)) bp = { A, B, dd }; }
      if (bp) { lines = [bp.A, bp.B]; how = '交叉撑'; }
    }
    // 文字横写、用引线指着斜放的圆管/圆钢（如雨篷斜拉杆）：取引线端点贴着的那根线；双线画的圆管两条边线（含重叠的重复线）按一根计
    if (!lines && lb.lead && lb.sp && /^(PIPE|ROD)$/.test(lb.sp.kind)) {
      const D = (lb.sp.dims.D || lb.sp.dims.d || 0) * k, tol = Math.max(1.5 * D, 300 * k);
      let bq = null;
      for (const q of P) { if (q.L < 1000 * k || usedIds.has(q.id) || taken.has(q.id)) continue; const { t, d } = proj(q, lb.c); if (t < -0.02 * q.L || t > 1.02 * q.L || d > tol) continue; if (!bq || d < bq.d) bq = { q, d }; }
      if (bq) { const mid = q => [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2];
        const sib = P.filter(q => q !== bq.q && !usedIds.has(q.id) && !taken.has(q.id) && angDiff(q.ang, bq.q.ang) < 0.03 && proj(bq.q, mid(q)).d <= 1.3 * D + 20 * k && Math.abs(q.L - bq.q.L) <= 0.2 * bq.q.L);
        for (const q of sib) taken.add(q.id); lines = [bq.q]; how = '引线'; }
    }
    // 刚架立面把截面文字统一排在图顶上一行（文字的横坐标对着构件），斜拉杆的文字也在这行里、离杆件很远：
    //   文字在整榀刚架所有线的上方时，找横向范围盖住文字位置的斜线；只有一根（双线画的圆管两条边按一根）才认
    if (!lines && lb.sp && /^(PIPE|ROD|L)$/.test(lb.sp.kind) && P.length) {
      const yTop = Math.max(...P.map(q => Math.max(q.a[1], q.b[1])));
      if (lb.c[1] > yTop) { const D = Math.max((lb.sp.dims.D || lb.sp.dims.d || lb.sp.dims.a || 0) * k, 50 * k);
        const cand = P.filter(q => { if (q.L < 1000 * k || usedIds.has(q.id) || taken.has(q.id)) return false; const a = q.ang % Math.PI, dg = Math.min(a, Math.PI - a); if (dg < 0.26 || dg > 1.31) return false;
          return Math.min(q.a[0], q.b[0]) - 300 * k <= lb.c[0] && Math.max(q.a[0], q.b[0]) + 300 * k >= lb.c[0]; });
        const grp = []; for (const q of cand.sort((a, b) => b.L - a.L)) { const g = grp.find(g => angDiff(g[0].ang, q.ang) < 0.03 && proj(g[0], [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2]).d <= 1.3 * D + 20 * k); if (g) g.push(q); else grp.push([q]); }
        if (grp.length === 1) { for (const q of grp[0]) taken.add(q.id); lines = [grp[0][0]]; how = '截面行'; } else if (dbg) dbg.push({ text: lb.text, c: lb.c, res: 'row-' + grp.length }); } }
    if (!lines) { if (dbg) dbg.push({ text: lb.text, c: lb.c, res: 'none' }); continue; }
    for (const q of lines) taken.add(q.id);
    out.push({ text: lb.text, sp: lb.sp, lb, len: lines.reduce((a, q) => a + q.L, 0) / k, n: lines.length, how, segs: lines.map(q => [q.a, q.b]) });
  }
  return out;
}

// ---------- 主流程 ----------
export function analyze(db, opt = {}) {
  const o = Object.assign({ minSeg: 300, gapTol: 30, angTol: 0.14, perpFactor: 3.0, maxExt: 1200 }, opt);
  let F = db && db.__F ? db.__F : flatten(db); // __F：调试时直接传展开好的图元
  // 同一个字在同一个位置叠着写了两遍（复制时没删干净）：只算一个，不然柱脚、支撑这类按编号数的会多数一遍
  { const seen = new Set(), dup = new Set(); for (const g of F) if (g.kind === 'text' && g.p) { const k = (g.text || '').trim() + '|' + Math.round(g.p[0] / 5) + '|' + Math.round(g.p[1] / 5) + '|' + Math.round((g.rot || 0) * 50) + '|' + Math.round(g.h || 0); if (seen.has(k)) dup.add(g); else seen.add(k); } if (dup.size) F = F.filter(g => !dup.has(g)); }
  // JSON 不能保存 Set。新快照可存索引数组，老快照的 {} 无法还原弧段。
  let lostArcs = 0;
  if (db?.__F) for (const g of F) if (g.arcSeg && typeof g.arcSeg.has !== 'function') {
    if (!Array.isArray(g.arcSeg)) lostArcs++;
    g.arcSeg = new Set(Array.isArray(g.arcSeg) ? g.arcSeg : []);
  }
  const texts = F.filter(g => g.kind === 'text');
  // 转角存成 359.99° 的横写文字（图块拷贝、镜像常有）：就是 0°，不然“是不是横写”的判断全都落空，引线、下划线配不上
  for (const g of texts) if (g.rot && Math.abs(Math.abs(g.rot) - 2 * Math.PI) < 0.02) g.rot -= Math.sign(g.rot) * 2 * Math.PI;
  // 同一根线上叠了另一层构件、编号写在括号里注明标高（“（6.0m处GDL-10Z）”：轨顶 6 m 的另一台吊车梁，和主编号 GDL-40Z2 画在同一条线上）：
  //   括号里是“标高+处+编号”的，按普通编号读（另一层另一批构件），原文留在 rawText
  for (const g of texts) { const m = /^\s*[（(]\s*(?:标高)?\s*[+-]?\d+(?:\.\d+)?\s*m?\s*(?:标高)?处\s*([A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+|[A-Z]{1,4}\d+[A-Za-z0-9]*)\s*[)）]\s*$/.exec(g.text || '');
    if (m) { g.rawText = g.text; g.text = m[1]; g.levelNote = g.rawText.trim(); } }
  // 截面文字漏了一位 0：“H400X25X6X12”翼缘只有 25 宽（比腹板高的 1/8 还小），做不出这种构件；同一套图别处写着高、腹板、翼缘厚都一样、翼缘宽正好是它 10 倍的截面（H400X250X6X12）——按 250 读，并提醒核对
  const secTypos = []; { const SEC = /^(.*?(?:^|[^A-Z\d.])(?:BH|WH|HW|HN|HM|H)\s*)(\d{3,4}(?:\s*[~～]\s*\d{3,4})?)(\s*[x×*]\s*)(\d{2,3})(\s*[x×*]\s*)(\d{1,2})(\s*[x×*]\s*)(\d{1,2})(?!\d)(.*)$/i, seen = new Set(), bad = [];
    for (const g of texts) { const m = SEC.exec(g.text || ''); if (!m) continue; const b = +m[4], h = Math.min(...m[2].split(/[~～]/).map(Number)); if (b >= 60) seen.add([m[2].replace(/\s/g, ''), b, +m[6], +m[8]].join('|')); else if (b < h / 8) bad.push([g, m, b]); }
    for (const [g, m, b] of bad) { const ok = seen.has([m[2].replace(/\s/g, ''), b * 10, +m[6], +m[8]].join('|')); secTypos.push({ text: g.text.trim(), fix: ok ? b * 10 : null, p: g.p }); if (ok) { g.rawText = g.rawText || g.text; g.text = m[1] + m[2] + m[3] + b * 10 + m[5] + m[6] + m[7] + m[8] + m[9]; } } }
  const estNoSpec = new Map(); // 构件表里没有规格、按同套图里的参照估了规格的编号（结果前提醒里写明怎么估的）
  const canopyZones = []; // 平面图上雨篷梁（外挑梁）围出的范围：里面的系杆归雨篷系杆
  const lines = F.filter(g => g.kind === 'pl');
  const arcsRaw = F.filter(g => g.kind === 'arc');
  const dimsK = F.filter(g => g.kind === 'dim' && isFinite(g.k) && g.k > 0);
  const sheets = findSheets(lines);
  const sheetOf = p => sheets.findIndex(s => p[0] >= s.x0 && p[0] <= s.x1 && p[1] >= s.y0 && p[1] <= s.y1);
  const warnings = [];
  for (const y of secTypos) warnings.push(y.fix ? `图上写“${y.text}”，翼缘宽比腹板高的 1/8 还小、做不出来，同一套图别处有同样高、同样板厚、翼缘宽 ${y.fix} 的截面，像是漏写一个 0：按翼缘宽 ${y.fix} 算，请核对原图` : `图上写“${y.text}”，翼缘宽比腹板高的 1/8 还小、像是写错了，现按原文算，请核对原图`);
  const audit = createAudit(texts,sheetOf,parseSpec);
  if (lostArcs) warnings.push('快照缺失 '+lostArcs+' 条多段线的弧段索引。涉及弧线的项目请以原 DWG 为准。');
  for(const g of F)if(g.kind==='auditSkip')audit.issue(g.reason,g);

  // 1) 构件表：编号 + 同行右侧的规格文字（及材质、名称）
  const specMap = new Map(); // id -> [{spec, mat, name, sheet}]
  // 不带数字的编号（XG、SC、ZC、LT、CG、YC、TG）只在构件表行里认：同一行要有构件名称（系杆/支撑/拉条…）和规格
  const BARE_ID = /^[A-Z]{2,3}[a-z]?$/, BARE_NM = /支撑|系杆|隅撑|拉条|撑杆|天沟|檩|刚架|墙梁|门柱|门梁|窗柱|窗梁/; // LTa：编号后带小写字母区分同类构件
  // 构件表一行管几个编号：“GDL1(a、b)”= GDL1、GDL1a、GDL1b 同一规格
  //   “GKL1/2”“GKL1、2”= GKL1、GKL2；“ZC1~3”= ZC1、ZC2、ZC3（保留前导零：GL01~GL05）
  const VAR_ID = /^\s*([A-Z]{1,5}-?\d{1,4}[a-z]?)\s*[（(]\s*([a-z](?:\s*[、,，\/]\s*[a-z])*)\s*[)）]\s*$/;
  const LIST_ID = /^\s*([A-Z]{1,5}-?)(\d{1,4})\s*(?:([\/、,，])\s*(?:\1)?(\d{1,4}(?:\s*[\/、,，]\s*(?:\1)?\d{1,4})*)|[~～\-－]\s*(?:\1)?(\d{1,4}))\s*$/;
  const listIds = s0 => { const m = LIST_ID.exec(s0 || ''); if (!m) return compositeIds(s0); const pre = m[1], w = m[2].length, pad = n => String(n).padStart(w, '0');
    if (m[5] !== undefined) { const a = +m[2], b = +m[5]; if (!(b > a && b - a <= 12)) return null; const out = []; for (let n = a; n <= b; n++) out.push(pre + pad(n)); return out; }
    const rest = m[4].split(/[\/、,，]/).map(x => x.trim().replace(pre, '')); return [pre + m[2], ...rest.map(x => pre + (x.length < w ? pad(+x) : x))]; };
  // 零件材料表（表头有“零件编号/零件规格”）：第一列的构件编号只是这张表的归属，旁边的零件规格（缀条角钢、缀板钢板）不是这个构件的截面（v64，韶关17 GGZ 被当成钢板）
  // 只查同一列带。保持原始出现次序，不改变表格同距候选的优先级。
  const byX0 = texts.map((t,i)=>({x:t.p[0],i})).sort((a,b)=>a.x-b.x);
  const xStart = x => {let a=0,b=byX0.length;while(a<b){const m=(a+b)>>1;if(byX0[m].x<x)a=m+1;else b=m;}return a;};
  const nearbyCells=t=>{const h=t.h||500, x=t.p[0], ids=[];
    for(let i=xStart(x-3*h-1);i<byX0.length && byX0[i].x<=x+46*h+1;i++)ids.push(byX0[i].i);
    return ids.sort((a,b)=>a-b).map(i=>texts[i]);};
  const partHdrs0 = texts.filter(t => /零件(规格|编号|号)/.test(t.text || ''));
  const inPartTable = t => partHdrs0.some(u => u.p[1] > t.p[1] && u.p[1] - t.p[1] < 60 * u.h && u.p[0] > t.p[0] - 6 * u.h && u.p[0] < t.p[0] + 40 * u.h && sheetOf(u.p) === sheetOf(t.p));
  for (const t of texts) {
    const vm = VAR_ID.exec(t.text || ''), lm = vm ? null : listIds(t.text);
    const idT = vm ? vm[1] : lm ? lm[0] : t.text, idAll = vm ? [vm[1], ...vm[2].split(/[、,，\/]/).map(x => vm[1] + x.trim())] : lm || [t.text];
    if(materialToken(idT)){
      const nearSpec=texts.find(u=>u!==t && u.p[0]>t.p[0] && u.p[0]-t.p[0]<25*t.h && Math.abs(u.p[1]-t.p[1])<0.5*Math.max(t.h,u.h) && parseSpec(u.text));
      if(nearSpec)audit.issue('材质与编号冲突',t,idT,'右侧有 '+nearSpec.text+'，按牌号处理。确为编号时须核对编号列表头。');
      continue;
    }
    const bare = !isIdText(idT) && BARE_ID.test(idT || '');
    if ((!isIdText(idT) && !bare) || Math.abs(Math.sin(t.rot)) > 0.1) continue;
    if (partHdrs0.length && inPartTable(t)) continue;
    // 同一行：插入点高度差不到半个字高；表格里字高不同、对齐方式不同（编号左下对齐、规格居中）时按文字中心比，差不到 0.75 个字高
    const tc = textCenter(t)[1], localCells=nearbyCells(t);
    const row = localCells.filter(u => u !== t && (Math.abs(u.p[1] - t.p[1]) < Math.max(t.h, u.h) * 0.5 || Math.abs(textCenter(u)[1] - tc) < Math.max(t.h, u.h) * 0.75) && u.p[0] > t.p[0] && u.p[0] - t.p[0] < 25 * t.h);
    row.sort((a, b) => a.p[0] - b.p[0]);
    audit.row(t,idAll,row,isIdText);
    let spec = null, mat = '', name = '', remark = '';
    for (const u of row) {
      if (isIdText(u.text) && !spec) break; // 遇到下一个编号：不是表格行
      const sp = !spec && parseSpec(u.text);
      if (sp) { spec = sp; spec._p = u.p; spec._h = u.h; continue; }
      if (/^Q\d{3}[A-Z]{0,2}$/.test(u.text)) { mat = mat || u.text; continue; }
      // 中英文对照的名称（“墙面檩条  Wall Purlin”“檩间直拉条  Straight Rod”）只取中文部分
      const zh = /[一-龥]/.test(u.text) ? u.text.replace(/\s+[A-Za-z][A-Za-z\s().\/-]*$/, '').trim() : '';
      if (zh && zh.length <= 12) { if (!spec && !name) name = zh; else if (!remark) remark = zh; }
    }
    // 格构式支撑（表里截面一格画了双肢示意，上面写缀条“L63x6@600”，引线指着肢件“[14a”“L90x6”，两段字都不和编号在一条线上）：
    //   双肢 + 缀条；缀条每 @ 一根斜放，长度按 √(间距² + 肢宽²) 估（肢宽取肢件截面高/肢长），属推算
    if (!spec) { const cell = localCells.filter(u => u !== t && Math.abs(textCenter(u)[1] - tc) < 2.2 * Math.max(t.h, u.h) && u.p[0] > t.p[0] && u.p[0] - t.p[0] < 25 * t.h && !isIdText(u.text) && !/^Q\d{3}/.test(u.text));
      const lac = cell.map(u => /^\s*(.+?)\s*@\s*(\d{2,4})\s*$/.exec(u.text || '')).filter(Boolean).map(m => ({ sp: parseSpec(m[1]), s: +m[2] })).filter(o => o.sp && /^(L|CH|PL|ROD)$/.test(o.sp.kind));
      const mains = cell.filter(u => !/@/.test(u.text) && parseSpec(u.text)).map(u => parseSpec(u.text)).filter(sp => /^(L|CH|I|H)$/.test(sp.kind));
      if (lac.length === 1 && mains.length === 1) { const M = mains[0], B = lac[0].sp, sv = lac[0].s, w = M.dims.h || M.dims.a || 100, Lb = Math.hypot(sv, w) / sv, k = M.mult ? 1 : 2;
        spec = { kind: 'SUM', dims: { parts: [M, B] }, text: `${k === 2 ? '2' : ''}${M.text}+缀条${B.text}@${sv}`, A: k * M.A + B.A * Lb, wPerM: k * M.wPerM + B.wPerM * Lb, sPerM: k * M.sPerM + B.sPerM * Lb, lattice: { main: M.text, k, bat: B.text, s: sv, lb: Math.round(Lb * sv) } };
        remark = `格构式：${k} 肢 ${M.text} + 缀条 ${B.text}@${sv}（缀条长按 √(${sv}²+${w}²)≈${Math.round(Lb * sv)}mm 估）`;
        for (const u of texts) if (Math.abs(u.p[1] - t.p[1]) < 0.5 * t.h && u.p[0] > t.p[0] && u.p[0] - t.p[0] < 25 * t.h && /^Q\d{3}[A-Z]{0,2}$/.test(u.text)) mat = mat || u.text; } }
    // 冷弯异形截面（“G型檩条1  t1=2.0mm(见大样)”）：构件表只写厚度、截面见大样 → 找图名“G型檩条大样”的截面大样，
    //   把大样上各段的尺寸标注（不含厚度标注）相加当展开宽，单重 = 展开宽 × 厚 × 7.85（按图推算，提醒核对）
    if (!spec) { const tm = row.map(u => /^\s*t\d?\s*[=＝]\s*(\d+(?:\.\d+)?)\s*(?:mm)?\s*[(（]?\s*(?:见|详)(?:大样|详图)/i.exec(u.text || '')).find(Boolean);
      const nmT = row.map(u => (u.text || '').trim()).find(x => /^[A-Z一-龥]{1,3}型[一-龥]{1,4}\d*$/.test(x));
      if (tm && nmT) { const base = nmT.replace(/\d+$/, ''), th = +tm[1];
        const tt = texts.find(u => (u.text || '').trim() === base + '大样' || (u.text || '').trim() === base + '详图');
        if (tt) { const h0 = tt.h || 500;
          const ds = F.filter(g => g.kind === 'dim' && g.val >= 5 && Math.abs(g.p[0] - tt.p[0]) < 8 * h0 && g.p[1] > tt.p[1] && g.p[1] - tt.p[1] < 10 * h0 && !(g.txt && !/^\s*(<>)?\s*$/.test(g.txt) && !/^\s*\d+(\.\d+)?\s*$/.test(g.txt)));
          const W = Math.round(ds.reduce((a, g) => a + g.val, 0));
          if (ds.length >= 3 && W > 50 && W < 2000) { const A = W * th;
            spec = { kind: 'PL', dims: { w: W, t: th }, text: `${nmT}(展开${W}x${th})`, A, wPerM: A * RHO / 1e6, sPerM: 2 * W / 1000, est: true };
            remark = `截面见「${tt.text.trim()}」：大样上各段尺寸 ${ds.map(g => Math.round(g.val)).join('+')}=${W}mm 为展开宽，厚 ${th}mm，单重 ${(A * RHO / 1e6).toFixed(2)} kg/m（按大样推算，请核对）`;
            if (!name) name = /檩/.test(nmT) ? '屋面檩条' : nmT; } } } }
    // 参数式构件表（表头分栏写 h、b1、b2、c1、c2、t，各行只填数字，如“EP* 构件表”的檐口檩条）：按表头对上每格数字，
    //   展开宽 = h + 各翼缘宽 + 各卷边宽（只写 b、c 的按两侧相同），单重 = 展开宽 × t × 7.85（不扣弯角，按表计）
    if (!spec) { const H0 = t.h || 500;
      const hdr = localCells.filter(u => u.p[1] > t.p[1] && u.p[1] - t.p[1] < 12 * H0 && u.p[0] > t.p[0] - 2 * H0 && u.p[0] - t.p[0] < 40 * H0 && /^\s*[hHbBcCtT]\d?\s*$/.test(u.text || ''));
      const keys = new Map(); for (const u of hdr) { const k = u.text.trim().toLowerCase(); const o = keys.get(k); if (!o || u.p[1] < o.p[1]) keys.set(k, u); }
      if (keys.has('h') && keys.has('t') && [...keys.keys()].some(k => /^b/.test(k)) && keys.size >= 4) {
        const cx = u => textCenter(u)[0], val = {};
        const nums = localCells.filter(u => Math.abs(textCenter(u)[1] - tc) < 0.75 * Math.max(t.h, u.h) && u.p[0] > t.p[0] && u.p[0] - t.p[0] < 40 * H0 && /^\s*\d+(\.\d+)?\s*$/.test(u.text || ''));
        for (const u of nums) { let bk = null, bd = Infinity; for (const [k, hu] of keys) { const d = Math.abs(cx(hu) - cx(u)); if (d < bd) { bd = d; bk = k; } } if (bk && bd < 2.5 * H0 && val[bk] === undefined) val[bk] = +u.text.trim(); }
        const bs = Object.keys(val).filter(k => /^b/.test(k)).map(k => val[k]), cs = Object.keys(val).filter(k => /^c/.test(k)).map(k => val[k]);
        const th = val.t, hh = val.h;
        if (th > 0 && th < 30 && hh > 50 && bs.length) { const B2 = bs.length === 1 ? [bs[0], bs[0]] : bs, C2 = cs.length === 1 ? [cs[0], cs[0]] : cs;
          const W = hh + B2.reduce((a, b) => a + b, 0) + C2.reduce((a, b) => a + b, 0), A = W * th;
          const isZ = B2.length === 2 && B2[0] !== B2[1] || /Z|斜卷边/.test(name + row.map(u => u.text).join(''));
          spec = { kind: 'PL', dims: { w: W, t: th }, text: `${isZ ? 'Z' : 'C'}${hh}x${B2.join('/')}x${C2.join('/') || 0}x${th}`, A, wPerM: A * RHO / 1e6, sPerM: 2 * W / 1000 };
          remark = (remark ? remark + '；' : '') + `参数式构件表：h${hh}、b ${B2.join('/')}、c ${C2.join('/') || '无'}、t${th}，展开宽 ${W}mm，单重 ${(A * RHO / 1e6).toFixed(2)} kg/m`; } } }
    if (!spec) continue;
    if (bare && !BARE_NM.test(name)) continue;
    // “M27”“M33”这类螺栓/锚栓直径（标准直径系列）不是构件编号；同一行写明了构件名称（埋件、门、梁、柱、支撑……）时才当编号
    if (/^M(8|10|12|14|16|18|20|22|24|27|30|33|36|39|42|45|48|52|56|60|64)$/.test(t.text) && !/埋件|预埋|门|梁|柱|支撑|系杆|檩/.test(name + remark)) continue;
    if (!/双层/.test(remark) && texts.some(u => Math.abs(u.p[1] - t.p[1]) < t.h * 0.5 && u.p[0] > t.p[0] && u.p[0] - t.p[0] < 45 * t.h && /^\s*双层\s*$/.test(u.text))) remark = '双层';
    // 表里备注“双层”（双层拉条/撑杆）：每处两根 → 单重、面积×2
    if (/双层/.test(remark) && !spec.mult) spec = Object.assign({}, spec, { text: spec.text + ' 双层', mult: 2, A: spec.A * 2, wPerM: spec.wPerM * 2, sPerM: spec.sPerM * 2 });
    const sh = sheetOf(t.p);
    for (const id of idAll) { const arr = specMap.get(id) || [];
      if (!arr.some(a => a.sheet === sh && a.spec.text === spec.text)) arr.push({ spec, mat, name, remark: (vm || lm) && idAll.length > 1 ? (remark ? remark + '；' : '') + `构件表一行写“${t.text.trim()}”，${idAll.join('、')} 同规格` : remark, sheet: sh, p: t.p });
      specMap.set(id, arr); }
  }
  audit.finish();
  // 构件表里“截面”一格竖着写了几块板（如吊车梁 -480X22 / -1160X12 / -300X18），且构件名称是梁/柱：
  // 这是一根焊接组合构件的上翼缘、腹板、下翼缘，不是几种板件，合成一个截面给这一组编号
  { const entries = []; for (const [id, arr] of specMap) for (const a of arr) if (a.spec.kind === 'PL' && a.spec._p) entries.push({ id, a });
    const done = new Set();
    for (const { a } of entries) {
      if (done.has(a)) continue; const h = a.spec._h || 300, x = a.spec._p[0];
      const col = texts.filter(u => Math.abs(u.p[0] - x) < 3 * h && Math.abs(u.p[1] - a.spec._p[1]) < 12 * h && parseSpec(u.text)?.kind === 'PL').sort((p, q) => q.p[1] - p.p[1]);
      // 连续一段（行距不超过 2 倍字高）
      let i = col.findIndex(u => u.p === a.spec._p || (u.p[0] === a.spec._p[0] && u.p[1] === a.spec._p[1])); if (i < 0) continue;
      let lo = i, hi = i; while (lo > 0 && col[lo - 1].p[1] - col[lo].p[1] < 2 * h) lo--; while (hi < col.length - 1 && col[hi].p[1] - col[hi + 1].p[1] < 2 * h) hi++;
      const stack = col.slice(lo, hi + 1); if (stack.length < 2 || stack.length > 4) continue;
      const yTop = stack[0].p[1] + h, yBot = stack[stack.length - 1].p[1] - h;
      const grp = entries.filter(e => e.a.sheet === a.sheet && e.a.p[1] <= yTop && e.a.p[1] >= yBot && Math.abs(e.a.p[0] - a.p[0]) < h);
      const names = texts.filter(u => u.p[1] <= yTop && u.p[1] >= yBot && u.p[0] > a.p[0] && u.p[0] < x && /[一-龥]/.test(u.text)).map(u => u.text);
      if (!names.some(n => /梁|柱/.test(n)) && !grp.some(e => /梁|柱/.test(e.a.name))) continue;
      const plates = stack.map(u => parseSpec(u.text).dims);
      const sp = { kind: 'BU', dims: { plates }, text: stack.map(u => cleanText(u.text)).join('+') }; Object.assign(sp, sectionProps(sp));
      const nm = names.find(n => /梁|柱/.test(n)) || '';
      for (const e of grp) { e.a.spec = sp; e.a.name = e.a.name || nm; e.a.remark = (e.a.remark ? e.a.remark + '；' : '') + '表中多块板合成焊接截面'; done.add(e.a); }
    } }
  // 图上直接写在一起的“XG  Φ140x5.0”“ZC L75x5”：编号+规格写在同一段文字里，也作为构件表条目（系杆、支撑、撑杆、隅撑常这样标）
  const PRE = { XG: '系杆', ZC: '支撑', SC: '水平支撑', CG: '撑杆', YC: '隅撑', LG: '系杆', GC: '支撑' };
  //   也认“GZ1:箱型柱400x400x16x16(Q355B)”这种“编号：名称+规格”的说明写法（平台柱、楼梯柱常这样注在平面图下方），
  //   以及图注里带序号的“2.GZ2:箱型柱200x200x8x8(Q355B)”“4.GKZ1为H450x350x12x20”
  for (const t of texts) { const m = /^\s*(?:\d{1,2}\s*[.、．]\s*)?([A-Z]{1,3}\d{0,2}[a-z]?)(?:\s*[:：]\s*|\s*(?:均为|采用|为)\s*|\s{1,})(.+?)\s*$/.exec(t.text || ''); if (!m) continue; const sp = parseSpec(m[2]); if (!sp) continue;
    const id = m[1]; if (specMap.has(id) && specMap.get(id).length) continue; const nm = PRE[id.replace(/\d.*$/, '')] || ((/^\s*((?:焊接)?[一-龥]{1,6}?(?:柱|梁))/.exec(m[2]) || [])[1] || '');
    specMap.set(id, [{ spec: sp, mat: '', name: nm, remark: '编号与规格写在同一处', sheet: sheetOf(t.p), p: t.p }]); }
  // 同一编号既有“编号|名称|规格|材质”完整的表格行，又有只是“编号 … 规格”碰巧排在一条水平线上的（平面图上相邻两个标注）：
  // 后者不是表格，丢掉，只用完整的表格行
  const droppedRows = []; // 被丢掉的行：若它们自己排成一整列（另一张表，如节点选用表），编号文字仍是表格内容，不能当成图上的标注
  for (const [id, arr] of specMap) {
    if (arr.length < 2 || !arr.some(a => a.name || a.mat)) continue;
    // 编号正上方（同一列）有“构件编号/编号”表头的，是正经表格行（材质栏离得远、没读到材质也一样），不丢
    const inTable = a => { const h = a.spec?._h || 300; return a.p && texts.some(u => /^\s*(构件)?编号\s*$/.test(u.text || '') && Math.abs(u.p[0] - a.p[0]) < 3 * h && u.p[1] > a.p[1] && u.p[1] - a.p[1] < 30 * h); };
    const keep = arr.filter(a => a.name || a.mat || a.remark === '编号与规格写在同一处' || inTable(a));
    for (const a of arr) if (!keep.includes(a)) droppedRows.push(a);
    specMap.set(id, keep);
  }
  // 图集吊车梁编号（GDL9-20、GDL9-40B1、GDL40B：吊车梁 + 跨度 m + 起重量 t）：施工图一般不写截面（截面在图集或另出的吊车梁详图里）。
  //   构件表里没有截面（或只配到一块钢板，那是旁边节点的板件）时，按编号里的跨度和起重量估一个等效焊接 H 截面，计入并标“待确定”
  { const CR = /^([A-Z]{0,2}DL)(?:(\d{1,2})-)?(\d{1,3})([A-Z]\d{0,2})?$/, cnt = new Map();
    for (const t of texts) { const s0 = (t.text || '').trim(); const m = CR.exec(s0); if (!m || Math.abs(Math.sin(t.rot || 0)) > 0.1 && Math.abs(Math.cos(t.rot || 0)) > 0.1) continue; const o = cnt.get(s0) || cnt.set(s0, { m, n: 0, t }).get(s0); o.n++; }
    const spans = [...cnt.values()].filter(o => o.m[2]).map(o => +o.m[2]); const L0 = spans.length ? spans.sort((a, b) => spans.filter(x => x === b).length - spans.filter(x => x === a).length)[0] : 6;
    const qTxt = texts.map(t => /(?:Q|Gn)\s*=\s*(\d+(?:\.\d+)?)\s*(?:\/\s*\d+(?:\.\d+)?)?\s*[tT吨]/.exec(t.text || '')).filter(Boolean).map(m => +m[1]);
    // 跨度 9 m 时的等效截面（按起重量分档）；别的跨度按跨度比例放大/缩小梁高
    //   （按 ChatGPT 复核意见和合肥45号详图量校准：9 m、A5，20t 实际 H1030 不等翼缘约 138 kg/m、40t 实际 H1180 约 165 kg/m，不含加劲肋；加劲肋另按吊车梁节点板比例加）
    const TAB = [[5, 600, 220, 8, 12], [10, 700, 250, 8, 14], [20, 900, 300, 10, 14], [32, 950, 320, 10, 18], [50, 1150, 350, 10, 16], [75, 1200, 400, 14, 22], [1e9, 1400, 450, 16, 25]];
    // 先找图上写的截面：吊车梁立面/详图里常把截面（H1180x380(250)x10x16(14)，括号内用于下翼缘）写在编号旁边。
    //   每条型钢截面文字归给离它最近的吊车梁编号（10 倍编号字高以内）；一个编号所有归给它的截面都一致才用
    { const lab = texts.filter(t => CR.test((t.text || '').trim()));
      const got = new Map();
      for (const u of texts) { const s0 = (u.text || '').trim(); if (!/^(H|WH|BH)\d/i.test(s0)) continue;
        const sp = parseSpec(s0.split(/[，,；;\s]/)[0]); if (!sp || !sp.wPerM || !/^H/.test(sp.kind)) continue;
        let best = null, bd = Infinity; for (const l of lab) { const d = Math.hypot(l.p[0] - u.p[0], l.p[1] - u.p[1]); if (d < bd && d < 10 * Math.max(l.h, u.h)) { bd = d; best = l; } }
        if (!best) continue; const id = best.text.trim(); (got.get(id) || got.set(id, []).get(id)).push({ sp, u, mark: best }); }
      for (const [id, a] of got) { const arr = specMap.get(id); if (arr && arr.some(x => x.spec.kind !== 'PL')) continue;
        if (new Set(a.map(x => x.sp.text)).size !== 1) { warnings.push(`吊车梁 ${id} 旁边写的截面不一致：${[...new Set(a.map(x => x.sp.text))].join(' / ')}，没采用，请核对`); continue; }
        // 同号详图须同时出现截面、轴距标注和无覆写的构件全长。只用同块、同一组尺寸界线。
        const lengths = new Set();
        for (const { u, mark } of a) {
          if (!mark.blk || u.blk !== mark.blk || !(mark.h > 0)) continue;
          const ds = dimsK.filter(d => d.blk === mark.blk && d.ori === 'h' && d.a && d.b &&
            d.val > 2000 && Math.abs(d.p[0] - mark.p[0]) < 4 * mark.h &&
            d.p[1] > mark.p[1] && d.p[1] < u.p[1] && d.p[1] - mark.p[1] < 8 * mark.h);
          for (const d of ds) {
            if ((d.txt || '').trim() || Math.abs(d.a[1] - d.b[1]) > d.k ||
                Math.abs(Math.abs(d.a[0]-d.b[0])/d.k - d.val) > 1) continue;
            const mate = ds.some(q => /^\d+(?:\.\d+)?$/.test(q.txt) &&
              Math.abs(q.k/d.k-1)<0.01 && Math.abs(q.val/d.val-1)<0.03 &&
              Math.abs(q.p[0]-d.p[0]) < 0.02*d.k*d.val && [q.a,q.b].some(e =>
                [d.a,d.b].some(b=>Math.abs(e[1]-b[1])<d.k && Math.abs(e[0]-b[0])<0.03*d.val*d.k)));
            if (mate) lengths.add(Math.round(d.val));
          }
        }
        if (lengths.size > 1) warnings.push(`吊车梁 ${id} 同号详图全长冲突 ${[...lengths].join('/')} mm，保留原长待核`);
        specMap.set(id, [{ spec: a[0].sp, mat: '', name: '吊车梁', remark: '截面取自吊车梁详图上编号旁的标注', sheet: sheetOf(a[0].u.p), p: a[0].u.p, crane: true, detailLength: lengths.size === 1 ? [...lengths][0] : null }]); }
      // 编号漏写跨度（“GDL40B”，同图其他都是“GDL9-40B”）：起重量和后缀一样、且只有一种已知截面时，按那个截面
      for (const [id, o] of cnt) { if (o.m[2] || specMap.get(id)?.some(x => x.spec.kind !== 'PL')) continue;
        const sib = [...cnt.keys()].filter(k => k !== id && cnt.get(k).m[3] === o.m[3] && cnt.get(k).m[1] === o.m[1] && (cnt.get(k).m[4] || '') === (o.m[4] || '') && specMap.get(k)?.some(x => x.crane && !x.est));
        const secs = new Set(sib.map(k => specMap.get(k)[0].spec.text)); if (secs.size !== 1) continue; const b = specMap.get(sib[0])[0];
        specMap.set(id, [Object.assign({}, b, { detailId: sib.length === 1 ? sib[0] : null, detailLength: sib.length === 1 ? b.detailLength : null, remark: `编号里没写跨度，按同起重量的 ${sib.join('、')} 的截面（详图标注）` })]); } }
    for (const [id, o] of cnt) { if (o.n < 2) continue; const arr = specMap.get(id); if (arr && arr.some(a => a.spec.kind !== 'PL')) continue;
      const L = o.m[2] ? +o.m[2] : L0, Q = +o.m[3] || (qTxt.length ? Math.max(...qTxt) : 0); if (!(Q >= 1 && Q <= 500) || !(L >= 3 && L <= 36)) continue;
      const r = TAB.find(x => Q <= x[0]); const h = Math.max(450, Math.round(r[1] * Math.pow(L / 9, 0.8) / 50) * 50);
      const sp = parseSpec(`H${h}x${r[2]}x${r[3]}x${r[4]}`); if (!sp) continue;
      audit.issue('吊车梁估算',o.t,id,'暂按跨度 '+L+' m、起重量 '+Q+' t。编号中的数字可能是序号，需核对图集和详图。');
      sp.est = `图集吊车梁 ${id}（跨度 ${L} m、起重量 ${Q} t），未成功取得明确截面，按同档吊车梁常用截面估成 ${sp.text}（约 ${sp.wPerM.toFixed(0)} kg/m，不含加劲肋），请按吊车梁详图/图集核对`;
      specMap.set(id, [{ spec: sp, mat: '', name: '吊车梁', remark: '图集吊车梁，按跨度、起重量估截面', sheet: sheetOf(o.t.p), p: o.t.p, est: true, crane: true }]); } }
  // 同编号不同规格 → 警告
  for (const [id, arr] of specMap) {
    const set = new Set(arr.map(a => a.spec.text.replace(/\s/g, '').replace(/(\d)[×xX*＊](?=\d)/g,'$1X').toUpperCase()));
    if (set.size > 1) warnings.push(`编号 ${id} 在不同表格中规格不一致：${[...set].join(' / ')}（按所在图纸就近取用）`);
  }
  // 图纸上没有这个编号的构件表时：用“同一单体、同类图纸（墙面/屋面/雨篷…）、位置最近”的那张图纸上的表（墙檩图常两张一套，表只画在第一张上）
  let sheetInfo = null;
  // 刚架编号写法不统一（立面写“GJ01”、平面写“GJ-01”）：去掉短横、空格和数字前的 0 再对
  const nidF = s0 => String(s0 || '').toUpperCase().replace(/[-－_\s]/g, '').replace(/^([A-Z]+)0+(\d)/, '$1$2');
  const sheetScore = (i, j) => { const A = sheetInfo?.[i], B = sheetInfo?.[j]; if (!A || !B) return 0;
    let sc = Math.hypot(A.c[0] - B.c[0], A.c[1] - B.c[1]);
    if (A.bldg && B.bldg && A.bldg !== B.bldg) sc += 1e9;
    if (A.kinds.size && B.kinds.size && ![...A.kinds].some(k => B.kinds.has(k))) sc += 1e8;
    return sc; };
  const specFor = (id, sheet) => { const arr = specMap.get(id); if (!arr) return null; const same = arr.find(a => a.sheet === sheet);
    if (same || arr.length === 1 || !sheetInfo || sheet == null || sheet < 0) return same || arr[0];
    return arr.slice().sort((a, b) => sheetScore(sheet, a.sheet) - sheetScore(sheet, b.sheet))[0]; };
  const sheetRank = i => sheets.map((_, j) => j).sort((a, b) => (a === i ? -1 : b === i ? 1 : sheetScore(i, a) - sheetScore(i, b)));

  // 2) 图名（按图纸分组）+ "未注明…规格均为" 说明
  const mergeTitle = t => { // 图名被拆成几段文字时（如 "A-K" + "轴立面图"，或轴号写在圆圈里 "4" + "-   轴钢架详图" + "8"），把同一基线的轴号拼上
    if ((t.text.length > 6 && !/^[-~～\s]*轴/.test(t.text)) || Math.abs(Math.sin(t.rot)) > 0.1) return t;
    const left = texts.filter(u => u !== t && Math.abs(u.p[1] - t.p[1]) < t.h * 0.6 && u.p[0] < t.p[0] && t.p[0] - u.p[0] < 12 * t.h && !TITLE_RE.test(u.text) && u.text.length <= 12)
      .sort((a, b) => b.p[0] - a.p[0]);
    let txt = t.text.trim();
    if (/^[-~～]/.test(txt)) { // 区间的后一个轴号在图名文字中间的圆圈里
      const inner = texts.filter(u => u !== t && Math.abs(u.p[1] - t.p[1]) < t.h * 0.6 && u.p[0] > t.p[0] && u.p[0] - t.p[0] < 3 * t.h && /^[0-9A-Z\/]{1,4}$/.test(u.text.trim())).sort((a, b) => a.p[0] - b.p[0])[0];
      txt = txt.replace(/^([-~～])\s*/, '$1' + (inner ? inner.text.trim() : ''));
    }
    return left.length ? Object.assign({}, t, { text: left[0].text.trim() + txt }) : (txt !== t.text ? Object.assign({}, t, { text: txt }) : t);
  };
  // 改版说明（“20250507修正立面定位，和柱脚平面布置图匹配”，常写在修改图层、字很大）不是图名
  const REVNOTE = t => /^\s*(19|20)\d{6}/.test(t.text) || /修改|修订|REV|版次/i.test(t.layer || '') || /修正|更改|修改|调整|增加|删除|匹配|相符/.test(t.text);
  const titles = texts.filter(t => TITLE_RE.test(t.text) && t.h >= 300 && t.text.length <= 30 && !REVNOTE(t) && !/说明|详见|见|按|未注明|均为|应/.test(t.text) && !/^\s*(规格|做法|构造|大样|节点)?详(?!图)/.test(t.text) /* “详17#地脚锚栓平面布置图”是引注（去看那张图），不是本视图的图名（v63，韶关17 格构柱详图被当成锚栓平面整张漏算） */ && (!/^\s*[\d一二三四五六七八九十]+\s*([、．,，)）]|\.(?!\d))/.test(t.text) || /^\s*[\dA-Z\/]+(\s*[、,，]\s*[\dA-Z\/]+)+\s*轴/.test(t.text))) // “14、19轴墙面檩条布置图”是几根轴线合用一张图，不是编号说明
    .map(t => mergeTitle(t));
  // 节点/示意/详图的图名：它们下方的线是节点大样，不当作无编号构件
  const DETAIL_RE = /(示意图|.{2,}节点图?|构件图|详图|大样图?)[一二三四五六七八九十\d]*(\(.{1,4}\)|（.{1,4}）)?$/; // “梯梁与钢梁连接节点”“柱间支撑节点一”这类节点名也算
  for (const t of texts) if (DETAIL_RE.test(t.text.trim()) && t.h >= 250 && t.text.length <= 24 && !REVNOTE(t) && !/见|核对|说明|均为|其余|未注明|[，,。；;]/.test(t.text) && !titles.includes(t)) titles.push(Object.assign({}, mergeTitle(t), { detail: true })); // 带逗号、“其余均为”的是图注句子，不是图名
  { // 图签里的图纸名字高明显小于视图图名：同一张图纸上有更大的图名时，不把图签名当视图名
    // 节点图/示意图/详图的图名本来就比主视图图名小，不按这个规则删；只有紧挨图签“图名/图号”格子的才算图签名
    const TB = texts.filter(u => /^\s*(图\s*名|图\s*号|图\s*纸\s*名\s*称)\s*$/.test(u.text));
    // 紧挨“图名/图纸名称”格子：周围 8 倍字高以内，或同一行、在格子右边（图名栏常比较宽）
    const inTB = t => TB.some(u => { const m = Math.max(t.h, u.h); return Math.hypot(u.p[0] - t.p[0], u.p[1] - t.p[1]) < 8 * m || (Math.abs(u.p[1] - t.p[1]) < 2 * m && t.p[0] - u.p[0] > -2 * m && t.p[0] - u.p[0] < 20 * m); });
    const mx = new Map(); for (const t of titles) { const k = sheetOf(t.p); mx.set(k, Math.max(mx.get(k) || 0, t.h)); }
    // 同一张图纸上另有一组字高相同的小图名（如按大比例插进来的“LT1 一层平面图”“LT2 夹层平面图”“A-A剖面图”），不靠着图签的，是一组视图，不是图签名
    const smallGroup = t => !inTB(t) && titles.filter(u => u !== t && !u.detail && sheetOf(u.p) === sheetOf(t.p) && Math.abs(u.h - t.h) <= 0.1 * t.h).length >= 2;
    // 复制图框没改视图图名（v56）：同一个大图名（如“73#柱脚锚栓平面布置图”）出现在好几张图纸上，而其中某张图纸右下角图签写的是另一类图
    //   （“屋面檩条平面布置图”“屋面结构及支撑平面布置图”）——这是复制图框后忘了改视图图名，按图签的图名算这张图（否则整张屋面图被当成锚栓平面，檩条、支撑全漏）
    { const KIND = x => { const k = new Set(); if (/柱脚|锚栓|地脚螺栓|预埋螺栓|基础/.test(x)) k.add('base'); if (/屋面|屋顶/.test(x)) k.add('roof'); if (/墙檩|墙梁|墙面|山墙/.test(x)) k.add('wall');
        if (/楼面|夹层|楼层|平台/.test(x)) k.add('floor'); if (/柱网/.test(x)) k.add('grid'); if (/刚架|框架/.test(x)) k.add('frame'); if (/雨篷|雨棚|雨蓬/.test(x)) k.add('canopy'); if (/荷载/.test(x)) k.add('load'); if (/楼梯/.test(x)) k.add('stair'); return k; };
      const norm = x => String(x || '').replace(/\s+/g, '').replace(/^\d{1,3}#/, '');
      const inCorner = t => { const i = sheetOf(t.p); if (i < 0) return false; const s = sheets[i], w = s.x1 - s.x0, h = s.y1 - s.y0; return t.p[0] > s.x0 + 0.72 * w && t.p[1] < s.y0 + 0.22 * h; };
      const EVK = { base: /锚栓|柱脚|地脚/, roof: /屋面|檩|支撑|系杆|撑杆|拉条|隅撑/, wall: /墙/, floor: /楼|夹层|平台|次梁/, grid: /柱/, frame: /刚架/, canopy: /雨[篷棚蓬]/ };
      const EVX = { roof: /墙|柱间/ }; // 墙檩、柱间支撑不当屋面证据
      // 两阶段（GPT 第 2 轮）：先按原始图名快照找出全部候选，再统一改名，避免前一张改名影响后一张的“重名”判断
      const snap = titles.map(t => ({ t, text: t.text })), cand = [];
      for (let i = 0; i < sheets.length; i++) {
        const tb = snap.filter(o => !o.t.detail && sheetOf(o.t.p) === i && inCorner(o.t)); if (tb.length !== 1) continue;
        const main = snap.filter(o => !o.t.detail && sheetOf(o.t.p) === i && !inCorner(o.t) && o.t.h > tb[0].t.h); if (main.length !== 1) continue;
        const m = main[0], kt = KIND(tb[0].text), km = KIND(m.text); if (!kt.size || !km.size || [...kt].some(k => km.has(k))) continue;
        if ([...kt, ...km].some(k => !EVK[k])) continue; // 没有图面证据规则的类别（荷载、楼梯）不自动改
        const dup = snap.some(o => o !== m && !o.t.detail && sheetOf(o.t.p) !== i && norm(o.text) === norm(m.text)); if (!dup) continue;
        // 图面内容证据（GPT 第 1、2 轮）：主视区里按本套构件表的名称，支持图签类别的编号至少 5 处，且至少是支持原图名类别的 2 倍
        const ev = k => { let c = 0; for (const t of texts) { if (sheetOf(t.p) !== i || inCorner(t)) continue; const id = String(t.text || '').trim();
            if (k === 'base' && /^(M\d{2}|ZJ-?\d{1,2})\b/.test(id)) { c++; continue; }
            const a = specMap.get(id); if (a && a.some(e => { const nm = (e.name || '') + (e.remark || ''); return EVK[k].test(nm) && !(EVX[k] && EVX[k].test(nm)); })) c++; } return c; };
        const eT = Math.max(...[...kt].map(ev)), eM = Math.max(...[...km].map(ev)); if (!(eT >= 5 && eT >= 2 * eM)) continue;
        cand.push({ i, m: m.t, tb: tb[0].t, eT, eM }); }
      for (const { i, m, tb, eT, eM } of cand) {
        warnings.push(`第 ${i + 1} 张图纸：视图图名写的是「${m.text}」，和别的图纸重名，但图签写的是「${tb.text}」，图上的构件编号也是图签这一类（${eT} 处，原图名那一类 ${eM} 处），多半是复制图框后忘了改图名，已按图签「${tb.text}」算这张图，请核对`);
        m.textOrig = m.text; m.text = tb.text; m.renamedFromTB = true; const j = titles.indexOf(tb); if (j >= 0) titles.splice(j, 1); }
    }
    for (let i = titles.length - 1; i >= 0; i--) if (titles[i].detail ? inTB(titles[i]) : titles[i].h < 0.6 * mx.get(sheetOf(titles[i].p)) && !smallGroup(titles[i])) titles.splice(i, 1);
  }
  // 楼栋：一个 DWG 里有几栋楼（1#车间、2#仓库…）时，每张图纸按图签里的单体名称归属，同名图（两张“屋面结构布置图”）分开
  const BLD = /^\s*(\d{1,2}#[^\s，。,:：]{1,8}?(?:车间|仓库|厂房|库房|楼|馆|房|站|中心|棚))\s*$|^\s*(设备房|门卫|门卫室|泵房|配电房)\s*$/;
  const sheetBldg = sheets.map(() => null);
  { const cnt = sheets.map(() => new Map()); for (const t of texts) { const m = BLD.exec(t.text || ''); if (!m) continue; const i = sheetOf(t.p); if (i < 0) continue; const b = m[1] || m[2]; cnt[i].set(b, (cnt[i].get(b) || 0) + 1); }
    cnt.forEach((m, i) => { const top = [...m].sort((a, b) => b[1] - a[1])[0]; if (top) sheetBldg[i] = top[0]; }); }
  const bldgs = [...new Set(sheetBldg.filter(Boolean))];
  for (const t of titles) t.bldg = bldgs.length > 1 ? sheetBldg[sheetOf(t.p)] || null : null;
  sheetInfo = sheets.map((sh, i) => { const ks = new Set();
    for (const t of titles) { if (sheetOf(t.p) !== i) continue; const x = t.text;
      if (/墙檩|墙梁|墙面|山墙|立面/.test(x)) ks.add('wall'); if (/屋面|屋顶/.test(x)) ks.add('roof'); if (/雨篷|雨棚/.test(x)) ks.add('canopy');
      if (/楼面|夹层|楼层|平台|楼梯/.test(x)) ks.add('floor'); if (/柱脚|锚栓|地脚螺栓|预埋螺栓|基础/.test(x)) ks.add('base'); }
    return { bldg: sheetBldg[i], kinds: ks, c: [(sh.x0 + sh.x1) / 2, (sh.y0 + sh.y1) / 2] }; });
  const defaults = [], colDefaults = [];
  for (const t of texts) {
    // “未注明钢柱均为 B300x300x16x16(Q355B)”“未注明方管柱为口200*200*8*8”：说的是平面上没写编号的柱截面小方框，不是没编号的线 → 单独记下，见 8.1
    { const mc = /未注明(?:的)?\s*((?:方管|矩形管|箱[形型]|圆管|钢管)?(?:钢)?柱)(?:规格|截面)?\s*(?:均为|均采用|采用|为)\s*[:：]?\s*([□口A-Za-zφΦ]*\s*[\d.]+(?:\s*[x×X*]\s*[\d.]+)+)\s*(?:[（(]\s*(Q\d{3}[A-E]?)[^)）]*[)）])?/.exec(t.text);
      const sp = mc && parseSpec(mc[2].replace(/^[□口]\s*/, 'B').replace(/\*/g, 'x'));
      if (sp && sp.wPerM) { colDefaults.push({ what: mc[1], spec: sp, mat: mc[3] || '', p: t.p, h: t.h, sheet: sheetOf(t.p), text: mc[0].trim(),
        under: titles.filter(u => !u.detail && sheetOf(u.p) === sheetOf(t.p) && u.p[1] > t.p[1] && u.p[1] - t.p[1] < 6 * u.h && Math.abs(u.p[0] - t.p[0]) < 15 * u.h).sort((a, b) => dist(a.p, t.p) - dist(b.p, t.p))[0] || null });
        if (!/未注明(?!的?\s*(?:方管|矩形管|箱[形型]|圆管|钢管)?(?:钢)?柱)/.test(t.text)) continue; } }
    const m = t.text.match(/未注明(.{0,8}?)(?:规格|截面)?(?:均为|采用)[:：]?\s*([A-Za-z]*[\d.]+(?:\s*[x×X*]\s*[\d.]+)+)/);
    if (m) { const sp = parseSpec(m[2]); if (sp) defaults.push({ what: m[1], spec: sp, p: t.p, sheet: sheetOf(t.p), text: t.text }); continue; }
    // “表示屋面檩条，未注明均为WL1”：未注明的线按构件表里的这个编号
    // “表示墙面檩条，未注明均为QL1”“未注明檩条为CQL1”“未注明的檩条均为 WLT1”：构件类型写在“未注明”前面或后面都认
    const m2x = t.text.match(/(?:表示)?(.{0,8}?)[，,]?\s*[未为]注明(?:的)?(.{0,6}?|[^，,。；;]{0,18}(?:檩条?|梁|柱|杆|撑|档|挡|框)(?:截面|规格)?)(?:均为|均是|都为|都是|为|是)\s*([A-Z]{1,4}-?\d{1,4}[a-z]?)\b/);
    // 图注序号“2.未注明钢梁均为GL3015”的“2.”不是构件类型；编号允许 4 位数字（GL3015 = 300 高 150 宽的梁）
    //   “注：1.”“其他”“其余”也不是构件类型；“檩条截面均为”的“截面”去掉
    const m2w = m2x && (m2x[1] || '').replace(/^\s*注\s*[:：]\s*/, '').replace(/^\s*\d{1,2}\s*[.、．]\s*/, '').replace(/其他|其它|其余|除注明外/g, '').trim();
    const m2 = m2x && [m2x[0], (m2w || m2x[2]).replace(/(?:截面|规格)$/, ''), m2x[3]];
    // 图例“表示拉条LT”“表示隅撑YC”：这一类线（同名图层）都是该编号
    const m3 = !m2 && /^\s*表示(.{1,6}?)\s*([A-Z]{1,4}\d{0,3}[a-z]?)\s*$/.exec(t.text);
    if (m3 && specMap.has(m3[2])) { const sh = sheetOf(t.p); const a = specFor(m3[2], sh); defaults.push({ what: m3[1], id: m3[2], spec: a.spec, p: t.p, h: t.h, sheet: sh, text: t.text, legend: true }); continue; }
    // 写在某个视图图名正下方的图注（“注：1.未注明的梁顶面标高…  2.未注明钢梁均为GL3015”）只管这个视图，同一张图纸上别的视图不用它
    const under = m2 && !/^\s*表示/.test(t.text) ? titles.filter(u => !u.detail && u.p[1] > t.p[1] && u.p[1] - t.p[1] < 6 * u.h && Math.abs(u.p[0] - t.p[0]) < 15 * u.h).sort((a, b) => Math.hypot(a.p[0] - t.p[0], a.p[1] - t.p[1]) - Math.hypot(b.p[0] - t.p[0], b.p[1] - t.p[1]))[0] : null;
    if (m2 && specMap.has(m2[2])) { const sh = sheetOf(t.p); const a = specFor(m2[2], sh); defaults.push({ what: m2[1], id: m2[2], spec: a.spec, p: t.p, h: t.h, sheet: sh, text: t.text, leg: /^\s*表示/.test(t.text), under }); }
  }
  // “未注明的门窗洞口竖档和横档檩条截面均为CZ1”：只管门窗洞口四周的竖档、横档，不管一般墙檩
  for (const d of defaults) if (/洞口|门窗|竖\s*[档挡]|横\s*[档挡]/.test(d.what || (/未注明(.{0,20}?)均为/.exec(d.text || '') || [])[1] || '')) d.opening = true;
  // 说明/图例里的构件类型与图层名是否一致（“屋面檩条”↔檩条层，“拉条”↔拉条系杆层）
  const dfMatch = (df, layer) => { const w = (df.what || '').replace(/表示|[，,]/g, ''); const kw = w.replace(/屋面|墙面/, '').slice(0, 2) || '檩';
    return layer.includes(kw) || (w && layer.includes(w)) || (/梁$/.test(w) && !/檩|墙梁/.test(w) && /梁|BEAM/i.test(layer) && !/檩|墙梁|PURLIN/i.test(layer)) || // “未注明钢梁均为GL3015”：钢梁/次梁说明管梁图层（主梁、次梁层）
       (/檩/.test(w) && /檩|PURLIN/i.test(layer) && !/撑|拉|BRAC|ROD|TIE|SAG/i.test(layer)); };
  // 图例样线：“表示拉条LT”“表示撑杆CG”左边画的那一小段线。同一图层上不同图例的样线线型/颜色不同（如虚线=拉条、实线=撑杆）时，
  //   图上的线按线型/颜色归到对应图例（只认图例里真的画了样线、而且样线能区分的图层）
  const LAYT = new Map((db.tables?.LAYER?.entries || []).map(l => [l.name, l]));
  const styOf = g => { let lt = String(g.lt || '').toUpperCase(); if (!lt || lt === 'BYLAYER') lt = String(LAYT.get(g.layer)?.lineType || '').toUpperCase();
    if (!lt || lt === 'CONTINUOUS' || lt === 'BYBLOCK') lt = 'CONT'; let c = g.col; if (c == null || c === 256 || c === 0) c = LAYT.get(g.layer)?.colorIndex ?? ''; return lt + '/' + c; };
  const legendSegs = new Set();
  for (const d of defaults) { if (!(d.legend || d.leg) || !d.h) continue; const ym = d.p[1] + d.h / 2;
    let best = null, bd = Infinity;
    for (const g of lines) { if (g.pts.length !== 2 || sheetOf(g.pts[0]) !== d.sheet) continue; const [a, b] = g.pts; if (Math.abs(a[1] - b[1]) > 0.05 * d.h) continue;
      const L = Math.abs(a[0] - b[0]), xr = Math.max(a[0], b[0]), xl = Math.min(a[0], b[0]); if (L < 1.2 * d.h || L > 10 * d.h) continue;
      if (Math.abs((a[1] + b[1]) / 2 - ym) > 0.6 * d.h || xr > d.p[0] + 0.3 * d.h || xr < d.p[0] - 3 * d.h || xl > d.p[0]) continue;
      const dd = Math.abs((a[1] + b[1]) / 2 - ym) + (d.p[0] - xr); if (dd < bd) { bd = dd; best = g; } }
    if (best) { d.sample = { layer: best.layer, sty: styOf(best) }; legendSegs.add(best); } }
  const styLayers = new Set();
  { const by = new Map(); for (const d of defaults) if (d.sample) { const k = d.sheet + '|' + d.sample.layer; (by.get(k) || by.set(k, new Map()).get(k)).set(d.sample.sty, d.id); }
    for (const [k, m] of by) { const ids = new Set(m.values()); if (m.size >= 2 && ids.size >= 2) styLayers.add(k.slice(k.indexOf('|') + 1)); } }
  // 图例样线能区分的线型（隅撑、撑杆这类短构件）：无编号线不受“≥1m”的限制
  const legendSty = new Set(defaults.filter(d => d.sample && styLayers.has(d.sample.layer)).map(d => d.sample.layer + '|' + d.sample.sty));
  const hasMain = new Set(titles.filter(t => !t.detail).map(t => sheetOf(t.p)));
  // 2.45) 小图分区：一张图纸上常画着好几张小图（平面、剖面、详图…），编号、构件线要归到它所在的那张小图，
  //   不能只看“下方最近的图名”（小图高矮不一、图名不在一条线上时，会归到隔壁小图）。
  //   做法：把图纸上的线、字画进小方格（格子 ≈ 半个图名字高），每一笔往外膨胀 1.5 个图名字高
  //   ——同一张小图里的构件、编号、轴号、尺寸都连得上，小图之间的空白一般比 3 个字高宽；
  //   再从每个图名正上方同时往外“淹”：只沿着有笔画的格子走，谁先走到归谁（两张小图碰在一起时按路程远近分开）。
  //   修改云线和修改引线、图框边线、很长的斜线、图名本身（含下划线、比例）不画进去，免得把几张小图连成一片。
  //   淹不到的地方（孤立的说明、表格）不归任何小图，退回旧办法（下方最近的图名）。
  const viewMaps = sheets.map(() => null), vmDbg = [];
  if (o.viewMap !== false) {
    const VREV = /修改|修订|云线|REVIS|CLOUD|变更|DEFPOINTS/i;
    const byS = sheets.map(() => ({ segs: [], txt: [], circ: [], ttl: [] }));
    const sOf = (x, y) => { for (let i = 0; i < sheets.length; i++) { const s = sheets[i]; if (x >= s.x0 && x <= s.x1 && y >= s.y0 && y <= s.y1) return i; } return -1; };
    for (const t of titles) { const i = sheetOf(t.p); if (i >= 0) byS[i].ttl.push(t); }
    // 修改云线：多段线大部分是凸度弧 → 整条不画；它炸出来的小弧也不画
    const cloudPts = new Set(); const pk = p => Math.round(p[0]) + ',' + Math.round(p[1]);
    for (const g of lines) {
      if (VREV.test(g.layer || '')) continue;
      const segN = g.closed ? g.pts.length : g.pts.length - 1;
      if (g.arcSeg && g.arcSeg.size >= 6 && g.arcSeg.size >= 0.7 * segN) { for (const p of g.pts) cloudPts.add(pk(p)); continue; }
      const P = g.closed ? [...g.pts, g.pts[0]] : g.pts;
      for (let k = 0; k + 1 < P.length; k++) { if (g.arcSeg && g.arcSeg.has(k)) continue; const a = P[k], b = P[k + 1]; const i = sOf((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); if (i >= 0) byS[i].segs.push([a, b]); }
    }
    for (const g of arcsRaw) { if (VREV.test(g.layer || '') || (cloudPts.has(pk(g.p0)) && cloudPts.has(pk(g.p1)))) continue; const i = sOf(g.pm[0], g.pm[1]); if (i >= 0) { byS[i].segs.push([g.p0, g.pm]); byS[i].segs.push([g.pm, g.p1]); } }
    for (const g of F) {
      if (g.kind === 'circle') { if (VREV.test(g.layer || '')) continue; const i = sOf(g.c[0], g.c[1]); if (i >= 0) byS[i].circ.push(g); }
      else if (g.kind === 'dim' && g.a && g.b && g.p) { // 尺寸：两根尺寸界线 + 尺寸线
        const i = sOf(g.p[0], g.p[1]); if (i < 0) continue; const u = g.ori === 'v' ? [0, 1] : [1, 0], n = [-u[1], u[0]];
        const off = q => (g.p[0] - q[0]) * n[0] + (g.p[1] - q[1]) * n[1]; const a2 = [g.a[0] + off(g.a) * n[0], g.a[1] + off(g.a) * n[1]], b2 = [g.b[0] + off(g.b) * n[0], g.b[1] + off(g.b) * n[1]];
        byS[i].segs.push([g.a, a2], [g.b, b2], [a2, b2]); }
    }
    for (const t of texts) { if (VREV.test(t.layer || '') || !(t.text || '').trim()) continue; const i = sOf(t.p[0], t.p[1]); if (i >= 0) byS[i].txt.push(t); }
    for (let si = 0; si < sheets.length; si++) {
      const S = sheets[si], B = byS[si]; if (!B.ttl.length) continue;
      const W = S.x1 - S.x0, H = S.y1 - S.y0;
      const hs = B.ttl.map(t => t.h).sort((a, b) => a - b), hRef = hs[hs.length >> 1];
      let c = Math.max(hRef / 2, Math.max(W, H) / 4000); while ((W / c + 2) * (H / c + 2) > 2.5e6) c *= 1.25;
      const nx = Math.ceil(W / c) + 1, ny = Math.ceil(H / c) + 1, N = nx * ny, r = Math.max(1, Math.round(1.5 * hRef / c));
      const ink = new Uint8Array(N);
      const mark = (x, y) => { const i = Math.floor((x - S.x0) / c), j = Math.floor((y - S.y0) / c); if (i >= 0 && i < nx && j >= 0 && j < ny) ink[j * nx + i] = 1; };
      const seg = (a, b) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (0.7 * c))); for (let k = 0; k <= n; k++) mark(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n); };
      // 图名框：图名文字（按文字中心、估算字宽）
      const tb = B.ttl.map(t => { const L = Math.min((t.text || '').length, 40) * t.h * (t.xs || 0.7) * 0.9, cc = textCenter(t); return { x0: cc[0] - L / 2, x1: cc[0] + L / 2, y0: cc[1] - t.h / 2, y1: cc[1] + t.h / 2, h: t.h, base: t.p[1] }; });
      const isTitleInk = (u) => tb.some(b => Math.abs(u.p[1] - b.base) < 0.6 * b.h && u.p[0] > b.x0 - 12 * b.h && u.p[0] < b.x1 + 5 * b.h && u.h >= 0.3 * b.h && u.h <= 1.5 * b.h);
      const isUnderline = (a, b) => Math.abs(a[1] - b[1]) < 1 && tb.some(q => Math.min(a[0], b[0]) > q.x0 - 2 * q.h && Math.max(a[0], b[0]) < q.x1 + 6 * q.h && a[1] > q.y0 - 1.6 * q.h && a[1] < q.y0 + 0.3 * q.h);
      for (const [a, b] of B.segs) {
        const dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]), L = Math.hypot(dx, dy); if (L < 1e-6) { mark(a[0], a[1]); continue; }
        if (dy < 0.01 * L && dx > 0.4 * W && (Math.min(a[1], b[1]) - S.y0 < 0.08 * H || S.y1 - Math.max(a[1], b[1]) < 0.08 * H)) continue; // 图框、图签边线
        if (dx < 0.01 * L && dy > 0.4 * H && (Math.min(a[0], b[0]) - S.x0 < 0.08 * W || S.x1 - Math.max(a[0], b[0]) < 0.08 * W)) continue;
        if (dx > 0.27 * L && dy > 0.27 * L && L > 0.2 * Math.max(W, H)) continue; // 很长的斜线（引线、修改引线）
        if (isUnderline(a, b)) continue;
        seg(a, b);
      }
      for (const g of B.circ) { if (g.r > 0.1 * Math.max(W, H)) continue; const n = Math.min(64, Math.max(8, Math.ceil(2 * Math.PI * g.r / (0.7 * c)))); for (let k = 0; k < n; k++) mark(g.c[0] + g.r * Math.cos(2 * Math.PI * k / n), g.c[1] + g.r * Math.sin(2 * Math.PI * k / n)); }
      for (const t of B.txt) {
        if (!t.h) { mark(t.p[0], t.p[1]); continue; }
        if (isTitleInk(t)) continue;
        const len = (t.text || '').length; if (len > 60) { mark(t.p[0], t.p[1]); continue; } // 大段说明只点一下
        const L = len * t.h * (t.xs || 0.7) * 0.9, cc = textCenter(t), cs = Math.cos(t.rot || 0), sn = Math.sin(t.rot || 0);
        const nu = Math.max(1, Math.ceil(L / (0.7 * c))), nv = Math.max(1, Math.ceil(t.h / (0.7 * c)));
        for (let a = 0; a <= nu; a++) for (let b = 0; b <= nv; b++) { const du = -L / 2 + L * a / nu, dv = -t.h / 2 + t.h * b / nv; mark(cc[0] + du * cs - dv * sn, cc[1] + du * sn + dv * cs); }
      }
      // 两种膨胀：r1（半个字高，只连紧挨着的笔画 → 一块块“墨团”）、r2（1.5 个字高，用来把零散的编号、轴号接到旁边的小图）
      const dil = (src, rr) => { const T = new Uint8Array(N), O = new Uint8Array(N);
        for (let j = 0; j < ny; j++) { let last = -1e9; const row = j * nx; for (let i = 0; i < nx; i++) { if (src[row + i]) last = i; if (i - last <= rr) T[row + i] = 1; }
          last = 1e9; for (let i = nx - 1; i >= 0; i--) { if (src[row + i]) last = i; if (last - i <= rr) T[row + i] = 1; } }
        for (let i = 0; i < nx; i++) { let last = -1e9; for (let j = 0; j < ny; j++) { if (T[j * nx + i]) last = j; if (j - last <= rr) O[j * nx + i] = 1; }
          last = 1e9; for (let j = ny - 1; j >= 0; j--) { if (T[j * nx + i]) last = j; if (last - j <= rr) O[j * nx + i] = 1; } }
        return O; };
      const r1 = Math.max(1, Math.round(0.5 * hRef / c)), D1 = dil(ink, r1), D = dil(ink, r);
      const Q = new Int32Array(N); const nb4 = (q, f) => { const i = q % nx; if (i > 0) f(q - 1); if (i < nx - 1) f(q + 1); if (q >= nx) f(q - nx); if (q < N - nx) f(q + nx); };
      // 墨团编号
      const comp = new Int32Array(N).fill(-1); let M = 0;
      for (let s0 = 0; s0 < N; s0++) { if (!D1[s0] || comp[s0] >= 0) continue; let qh = 0, qt = 0; Q[qt++] = s0; comp[s0] = M;
        while (qh < qt) { const q = Q[qh++]; nb4(q, p => { if (D1[p] && comp[p] < 0) { comp[p] = M; Q[qt++] = p; } }); } M++; }
      // 图名正上方（先找 2.5 个字高内，找不到再放到 5 个字高）碰到的墨团 = 这张小图的图
      const seeds = new Map(); // 墨团 → Map(图名序号 → 碰到的格子)
      B.ttl.forEach((t, k) => { const b = tb[k];
        for (const up of [2.5, 5]) { let got = 0;
          const i0 = Math.max(0, Math.floor((b.x0 - S.x0) / c)), i1 = Math.min(nx - 1, Math.floor((b.x1 - S.x0) / c)), j0 = Math.max(0, Math.floor((b.y1 - S.y0) / c)), j1 = Math.min(ny - 1, Math.floor((b.y1 + up * b.h - S.y0) / c));
          for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = j * nx + i; if (!D1[q]) continue; const m = comp[q];
            const sm = seeds.get(m) || seeds.set(m, new Map()).get(m); (sm.get(k) || sm.set(k, []).get(k)).push(q); got++; }
          if (got) break; } });
      // 图名离图较远（5 个字高内什么都没碰到）：再往上找到 10 个字高，但只认还没被别的图名认领的墨团
      B.ttl.forEach((t, k) => { const b = tb[k]; if ([...seeds.values()].some(sm => sm.has(k))) return;
        const i0 = Math.max(0, Math.floor((b.x0 - S.x0) / c)), i1 = Math.min(nx - 1, Math.floor((b.x1 - S.x0) / c)), j0 = Math.max(0, Math.floor((b.y1 - S.y0) / c)), j1 = Math.min(ny - 1, Math.floor((b.y1 + 10 * b.h - S.y0) / c));
        for (let j = j0; j <= j1; j++) { let hit = false; for (let i = i0; i <= i1; i++) { const q = j * nx + i; if (!D1[q]) continue; const m = comp[q]; if (seeds.has(m) && !seeds.get(m).has(k)) continue;
            const sm = seeds.get(m) || seeds.set(m, new Map()).get(m); (sm.get(k) || sm.set(k, []).get(k)).push(q); hit = true; } if (hit) break; } });
      // 一个图名正上方同时碰到几块墨团时，只认碰到格子多的（≥ 最多那块的 30%）：图名紧贴着下面那张小图的顶时，不去抢下面那张
      { const per = new Map(); for (const [m, sm] of seeds) for (const [k, qs] of sm) (per.get(k) || per.set(k, []).get(k)).push([m, qs.length]);
        for (const [k, arr] of per) { const mx = Math.max(...arr.map(a => a[1])); for (const [m, n0] of arr) if (n0 < 0.3 * mx) { seeds.get(m).delete(k); if (!seeds.get(m).size) seeds.delete(m); } } }
      const own = new Int16Array(N).fill(-1); const contested = [], cutDbg = [];
      const cOwn = new Int16Array(M).fill(-1); for (const [m, sm] of seeds) { if (sm.size === 1) cOwn[m] = [...sm.keys()][0]; else contested.push(m); }
      // 图名在小图下方：图名下面 1 个字高以外的格子不归这个图名（图名下面的说明、轴网示意、没写图名的节点图不归它）
      const minRow = tb.map(b => Math.floor((b.y0 - b.h - S.y0) / c));
      for (let q = 0; q < N; q++) if (comp[q] >= 0 && cOwn[comp[q]] >= 0 && Math.floor(q / nx) >= minRow[cOwn[comp[q]]]) own[q] = cOwn[comp[q]];
      // 一块墨团被两个以上图名同时碰到（几张小图挨得太近、被尺寸线/引线连在一起，或小详图的图名贴着大平面）：
      //   在这块里找“最窄的连接处”切开（最小割：切断的格子最少），不按路程远近分——按路程分会让贴边的小图名从连接处“淹”进大平面、抢走一大块。
      //   连接太宽（切口超过 64 格）时才按路程远近分。
      if (contested.length) { const loc = new Int32Array(N).fill(-1), CAP = 64;
        const cellsOf = new Map(contested.map(m => [m, []])); for (let q = 0; q < N; q++) { const a = cellsOf.get(comp[q]); if (a) a.push(q); }
        for (const m of contested) { const cells = cellsOf.get(m), n = cells.length; cells.forEach((q, i) => { loc[q] = i; });
          const nbr = new Int32Array(4 * n).fill(-1);
          for (let i = 0; i < n; i++) { const q = cells[i], x = q % nx;
            if (x > 0) nbr[4 * i] = loc[q - 1]; if (x < nx - 1) nbr[4 * i + 1] = loc[q + 1]; if (q >= nx) nbr[4 * i + 2] = loc[q - nx]; if (q < N - nx) nbr[4 * i + 3] = loc[q + nx]; }
          // 每个图名的“种子”：从图名正上方碰到的格子，沿这块墨团往上找，只在图名左右各宽出半个字高的竖条里、到上面另一个图名为止
          //   （小图就在自己图名的正上方；只拿图名上方那一点点格子当种子时，最窄处常是图名上方的一根轴线，会被误切）
          const colSeed = (k, qs, far) => { const b = tb[k], i0 = Math.floor((b.x0 - 0.5 * b.h - S.x0) / c), i1 = Math.floor((b.x1 + 0.5 * b.h - S.x0) / c), j0 = Math.floor((b.y1 - S.y0) / c);
            let j1 = ny - 1; tb.forEach((o, kk) => { if (kk !== k && o.y0 > b.y1 && ((o.x1 > b.x0 && o.x0 < b.x1) || (seeds.get(m).has(kk) && !(far && !B.ttl[k].detail && /平面|布置图/.test(B.ttl[k].text) && Math.max(o.x0 - b.x1, b.x0 - o.x1) > 12 * b.h)))) j1 = Math.min(j1, Math.floor((o.y0 - S.y0) / c) - 1); }); // 到上面另一个图名为止（同一块里争的图名不论左右；far：平面图的竖条不被左右隔着十几个字高以外的另一张图的图名截断）
            const got = new Set(qs), st = [...qs];
            while (st.length) { const q = st.pop(); nb4(q, p => { if (got.has(p) || comp[p] !== m) return; const i = p % nx, j = (p - i) / nx; if (i < i0 || i > i1 || j < j0 || j > j1) return; got.add(p); st.push(p); }); }
            return got; };
          const mkGroups = far => { const cs = [...seeds.get(m)].map(([k, qs]) => ({ k, set: colSeed(k, qs, far), own: new Set(qs) }));
            return cs.map(g => ({ k: g.k, idx: [...g.set].filter(q => g.own.has(q) || !cs.some(h => h !== g && h.set.has(q))).map(q => loc[q]) })).sort((a, b) => b.idx.length - a.idx.length); };
          let groups = mkGroups(false);
          const prev = new Int32Array(n), prevD = new Int8Array(n), QQ = new Int32Array(n);
          // 切法一：最小割（找最窄的连接处）
          const cutMin = () => { const alive = new Uint8Array(n).fill(1), lab = new Int16Array(n).fill(-1); let rest = groups.slice();
            while (rest.length > 1) {
              const g0 = rest[0], src = new Uint8Array(n), snk = new Uint8Array(n);
              for (const i of g0.idx) if (alive[i]) src[i] = 1;
              for (const g of rest.slice(1)) for (const i of g.idx) if (alive[i] && !src[i]) snk[i] = 1;
              const flow = new Int8Array(4 * n); let F = 0;
              for (;;) { prev.fill(-2); let h = 0, t = 0, hit = -1; for (let i = 0; i < n; i++) if (src[i] && alive[i]) { prev[i] = -1; QQ[t++] = i; }
                while (h < t && hit < 0) { const i = QQ[h++]; for (let d = 0; d < 4; d++) { const j = nbr[4 * i + d]; if (j < 0 || !alive[j] || prev[j] !== -2 || flow[4 * i + d] >= 1) continue; prev[j] = i; prevD[j] = d; if (snk[j]) { hit = j; break; } QQ[t++] = j; } }
                if (hit < 0) break;
                for (let j = hit; prev[j] !== -1; j = prev[j]) { const i = prev[j], d = prevD[j]; flow[4 * i + d]++; flow[4 * j + (d ^ 1)]--; }
                if (++F > CAP) return null; }
              for (let i = 0; i < n; i++) if (prev[i] !== -2 && alive[i]) { lab[i] = g0.k; alive[i] = 0; } // 源这一侧
              rest = rest.slice(1);
            }
            if (rest.length === 1) { let qh = 0, qt = 0; const k = rest[0].k; for (const i of rest[0].idx) if (alive[i] && lab[i] < 0) { lab[i] = k; alive[i] = 0; QQ[qt++] = i; }
              while (qh < qt) { const i = QQ[qh++]; for (let d = 0; d < 4; d++) { const j = nbr[4 * i + d]; if (j >= 0 && alive[j]) { lab[j] = k; alive[j] = 0; QQ[qt++] = j; } } } }
            return lab; };
          // 切法二：按路程远近（从各自的种子同时往外走）
          const cutDist = () => { const lab = new Int16Array(n).fill(-1); let qh = 0, qt = 0; for (const g of groups) for (const i of g.idx) if (lab[i] < 0) { lab[i] = g.k; QQ[qt++] = i; }
            while (qh < qt) { const i = QQ[qh++]; for (let d = 0; d < 4; d++) { const j = nbr[4 * i + d]; if (j >= 0 && lab[j] < 0) { lab[j] = lab[i]; QQ[qt++] = j; } } }
            return lab; };
          // 哪种切法合理：主视图（非详图）分到的那块，宽度要不小于图名宽的 0.8 倍、高度不小于 2 个字高；不合理的块少的那种胜（一样少用最小割）
          const bad = lab => { if (!lab) return 1e9; let nb = 0; for (const g of groups) { const t = B.ttl[g.k]; if (t.detail) continue; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
              for (let i = 0; i < n; i++) if (lab[i] === g.k) { const q = cells[i], x = q % nx, y = (q - x) / nx; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
              const b = tb[g.k]; if ((x1 - x0 + 1) * c < 0.8 * (b.x1 - b.x0) || (y1 - y0 + 1) * c < 2 * b.h) nb++; } return nb; };
          const L1 = cutMin(); if (!L1) groups = mkGroups(true); // 切口太宽（好几张图被整排通长的轴线串在一起），只能按远近分：平面图先把自己图名正上方整条都占住，免得上半截归到旁边的楼梯图、剖面图
          const L2 = cutDist(), b1 = bad(L1), b2 = bad(L2), useMin = b1 <= b2, lab = useMin ? L1 : L2, fallback = !useMin;
          // 平面图被“掐”得只剩图名正上方一窄条、整张平面被旁边一张节点详图吞走（最窄处正好落在窄条两边）：
          //   把这两张图的种子都往外长一圈再切一次，让最窄处落到两张图真正相连的地方；切出来平面图没有明显变大就不改
          const regrow = [];
          if (lab === L1) for (const g of groups) { const t = B.ttl[g.k]; if (t.detail || !/平面|布置图/.test(t.text)) continue;
            const cntOf = k => { let c0 = 0; for (let i = 0; i < n; i++) if (lab[i] === k) c0++; return c0; }, n0 = cntOf(g.k); let wx0 = 1e9, wx1 = -1; for (let i = 0; i < n; i++) if (lab[i] === g.k) { const x = cells[i] % nx; if (x < wx0) wx0 = x; if (x > wx1) wx1 = x; }
            if ((wx1 - wx0 + 1) * c > 3 * (tb[g.k].x1 - tb[g.k].x0)) continue; // 分到的块比图名宽得多，不是被掐的
            const nb = new Map(); for (let i = 0; i < n; i++) if (lab[i] === g.k) for (let d = 0; d < 4; d++) { const j = nbr[4 * i + d]; if (j >= 0 && lab[j] >= 0 && lab[j] !== g.k) nb.set(lab[j], (nb.get(lab[j]) || 0) + 1); }
            const wk = [...nb].sort((a, b) => b[1] - a[1])[0]?.[0]; if (wk === undefined || !B.ttl[wk].detail || cntOf(wk) < 5 * n0) continue; const w = groups.find(o => o.k === wk);
            const inR = i => lab[i] === g.k || lab[i] === wk;
            for (const D0 of [8, 16, 32]) { const seed = new Int16Array(n).fill(-1), dis = new Int16Array(n); let qh = 0, qt = 0; for (const o of [g, w]) for (const i of o.idx) if (inR(i) && seed[i] < 0) { seed[i] = o.k; QQ[qt++] = i; }
              while (qh < qt) { const i = QQ[qh++]; if (dis[i] >= D0) continue; for (let d = 0; d < 4; d++) { const j = nbr[4 * i + d]; if (j >= 0 && inR(j) && seed[j] < 0) { seed[j] = seed[i]; dis[j] = dis[i] + 1; QQ[qt++] = j; } } }
              const flow = new Int8Array(4 * n); let F = 0, capped = false;
              for (;;) { prev.fill(-2); let h = 0, t2 = 0, hit = -1; for (let i = 0; i < n; i++) if (seed[i] === wk) { prev[i] = -1; QQ[t2++] = i; }
                while (h < t2 && hit < 0) { const i = QQ[h++]; for (let d = 0; d < 4; d++) { const j = nbr[4 * i + d]; if (j < 0 || !inR(j) || prev[j] !== -2 || flow[4 * i + d] >= 1) continue; prev[j] = i; prevD[j] = d; if (seed[j] === g.k) { hit = j; break; } QQ[t2++] = j; } }
                if (hit < 0) break;
                for (let j = hit; prev[j] !== -1; j = prev[j]) { const i = prev[j], d = prevD[j]; flow[4 * i + d]++; flow[4 * j + (d ^ 1)]--; }
                if (++F > CAP) { capped = true; break; } }
              if (capped) break; let nW = 0, nG = 0, sG = 0; for (let i = 0; i < n; i++) if (inR(i)) { if (prev[i] !== -2) nW++; else nG++; if (seed[i] === g.k) sG++; }
              if (nG < 1.5 * sG || nG < 3 * n0) continue;
              for (let i = 0; i < n; i++) if (inR(i)) lab[i] = prev[i] !== -2 ? wk : g.k; regrow.push([t.text, B.ttl[wk].text, D0, F, n0, nG, nW]); break; } }
          for (let i = 0; i < n; i++) { if (lab[i] >= 0 && Math.floor(cells[i] / nx) >= minRow[lab[i]]) own[cells[i]] = lab[i]; loc[cells[i]] = -1; }
          cutDbg.push({ titles: groups.map(g => B.ttl[g.k].text), how: useMin ? 'mincut' : 'dist', regrow, bad: [b1 === 1e9 ? 'cap' : b1, b2], parts: groups.map(g => { let c0 = 0; for (let i = 0; i < n; i++) if (lab[i] === g.k) c0++; return c0; }) });
        } }
      // 其余零散的墨团（离得稍远的编号、轴号、标注）：从已归属的小图沿 r2 膨胀的笔画往外接，谁先到归谁；已归属的墨团不会被抢
      //   图名在小图下方：往外接的时候不越过自己图名下面 1 个字高（图名下面的东西——说明、轴网示意、别的没写图名的小图——不归它）
      //   没人认领的整块墨团整块归第一个接到它的小图，而且不能比这张小图已有的大一半以上（小详图不能从下面“淹”进一整张没认领的大平面）
      { let qh = 0, qt = 0; const size = new Float64Array(B.ttl.length), csz = new Int32Array(M), takenBy = new Int16Array(M).fill(-1);
        for (let q = 0; q < N; q++) { if (own[q] >= 0) { Q[qt++] = q; size[own[q]]++; } if (comp[q] >= 0) csz[comp[q]]++; }
        for (let m = 0; m < M; m++) if (cOwn[m] >= 0 || seeds.has(m)) takenBy[m] = -2;
        while (qh < qt) { const q = Q[qh++], k = own[q]; nb4(q, p => { if (!D[p] || own[p] >= 0 || Math.floor(p / nx) < minRow[k]) return; const m = comp[p];
            if (m >= 0) { const tk = takenBy[m]; if (tk === -2) return;
              if (tk === -1) { if (csz[m] > 0.5 * size[k]) return; takenBy[m] = k; size[k] += csz[m]; } else if (tk !== k) return; }
            own[p] = k; Q[qt++] = p; }); } }
      for (let q = 0; q < N; q++) if ((D[q] || D1[q]) && own[q] < 0) own[q] = -2; // 有笔画但哪个图名都接不到（孤立的说明、表格）
      vmDbg.push({ sheet: si, comps: M, c, r1, r, cut: cutDbg, contested: contested.map(m => [...seeds.get(m)].map(([k, cells]) => { const xs = cells.map(q => S.x0 + (q % nx) * c), ys = cells.map(q => S.y0 + Math.floor(q / nx) * c); return [B.ttl[k].text, cells.length, Math.round(Math.min(...xs)), Math.round(Math.min(...ys)), Math.round(Math.max(...xs)), Math.round(Math.max(...ys))]; })) });
      viewMaps[si] = { S, c, nx, ny, r, own, ttl: B.ttl, _comp: o.vmDebug ? comp : null, _ink: o.vmDebug ? ink : null };
    }
  }
  // 点所在的小图：所在格子归谁就是谁；附近没有笔画时往外找 2r 格，只碰到一张小图才算；找不到返回 undefined
  const viewAt = p => { const si = sheetOf(p), vm = si >= 0 ? viewMaps[si] : null; if (!vm) return undefined;
    const i = Math.floor((p[0] - vm.S.x0) / vm.c), j = Math.floor((p[1] - vm.S.y0) / vm.c);
    const at = (ii, jj) => (ii >= 0 && ii < vm.nx && jj >= 0 && jj < vm.ny) ? vm.own[jj * vm.nx + ii] : -1;
    const k0 = at(i, j); if (k0 >= 0) return vm.ttl[k0]; if (k0 === -2) return undefined;
    for (let rr = 1; rr <= 2 * vm.r; rr++) { const seen = new Set();
      for (let d = -rr; d <= rr; d++) for (const [ii, jj] of [[i + d, j - rr], [i + d, j + rr], [i - rr, j + d], [i + rr, j + d]]) { const q = at(ii, jj); if (q >= 0) seen.add(q); }
      if (seen.size === 1) return vm.ttl[[...seen][0]]; if (seen.size > 1) return undefined; }
    return undefined; };
  const titleOf = p => { const v = viewAt(p); return v !== undefined ? v : titleNear(p); };
  const titleNear = p => { // 旧办法：位于构件下方最近的图名（小图分区找不到归属时用）
    let best = null, bd = Infinity; const sh = sheetOf(p);
    for (const t of titles) {
      if (sheetOf(t.p) !== sh) continue;
      const dy = p[1] - t.p[1]; if (dy < -Math.min(2000, t.h)) continue;
      // 大样/详图只管它上方附近的一小块：离得远（>25m）的构件线不归到大样名下（避免大平面图的一部分被旁边的大样名“抢走”）
      if (t.detail && hasMain.has(sh) && (dy > 25000 || Math.abs(t.p[0] - p[0]) > 25000)) continue; // 整张都是大样的图纸不限
      const d = Math.abs(dy) + 0.5 * Math.abs(t.p[0] - p[0]);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  };

  // 2.5) 层高表：屋面 / 基础顶 / 1F… 行的标高
  const levels = {};
  for (const t of texts) {
    const k = t.text.replace(/\s/g, ''); if (!/^(屋面|基础顶|女儿墙|檐口|\d+F|地下\d*层?)$/.test(k)) continue;
    const nums = texts.filter(u => Math.abs(u.p[1] - t.p[1]) < t.h * 0.8 && u.p[0] > t.p[0] && u.p[0] - t.p[0] < 30 * t.h && /^[-±%P]*\d+\.\d{2,3}$/.test(u.text.replace(/%%[pP]|±/g, '')))
      .sort((a, b) => a.p[0] - b.p[0]);
    if (nums.length && levels[k] === undefined) levels[k] = parseFloat(nums[0].text.replace(/%%[pP]|±/g, ''));
  }

  // 没有层高表时：读“柱顶标高”“柱底标高是 -0.300m”这类标注
  {
    const num = t => { const m = t.text.replace(/%%[pP]|±/g, '').match(/(-?\d+\.\d{2,3})/); return m ? parseFloat(m[1]) : null; };
    const topC = new Map(); let bot = null;
    for (const t of texts) {
      if (/柱顶标高/.test(t.text)) {
        const v = num(t) ?? (texts.filter(u => u !== t && /^[-±%P]*\d+\.\d{3}$/.test(u.text.replace(/%%[pP]|±/g, '')) && dist(u.p, t.p) < 4 * t.h).sort((a, b) => dist(a.p, t.p) - dist(b.p, t.p)).map(num)[0]);
        if (v != null && v > 0) topC.set(v, (topC.get(v) || 0) + 1);
      } else if (/柱底标高/.test(t.text) && bot == null) { const v = num(t); if (v != null && v < 5) bot = v; }
    }
    const tb = [...topC].sort((a, b) => b[1] - a[1])[0];
    if (tb) levels['柱顶'] = tb[0];
    if (bot != null) levels['柱底'] = bot;
  }

  {
    const top = Math.max(...Object.values(levels).filter(v => isFinite(v)), 0);
    const cnt = new Map();
    for (const t of texts) {
      if (!/^\d{1,3}\.\d{3}$/.test(t.text)) continue; const v = parseFloat(t.text); if (v <= top + 1 || v > 200) continue;
      const tt = titleOf(t.p); if (!tt || !/立面|剖面/.test(tt.text)) continue;
      cnt.set(v, (cnt.get(v) || 0) + 1);
    }
    const best = [...cnt].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    if (best && levels['屋面'] === undefined && levels['柱顶'] === undefined) { levels['屋面'] = best[0]; levels._roofGuessed = true; }
  }

  // 图上编号和构件表差一个字母（表写 GKLX9545，平面写 GKL9545；表写 GL8525，平面写 GKL8525）：数字完全相同（≥3 位）、
  //   字母只多或少一个、表里只有这一个候选时，先按表里那个编号的截面估，但单独成项（fuzzyOf），由用户确认后才计入
  { const keyRe = /^([A-Z]{1,6})-?(\d{3,})$/, oneOff = (a, b) => { if (Math.abs(a.length - b.length) !== 1) return false; const [s1, l1] = a.length < b.length ? [a, b] : [b, a];
      for (let i = 0; i < l1.length; i++) if (l1.slice(0, i) + l1.slice(i + 1) === s1) return true; return false; };
    const byDig = new Map(); for (const k of specMap.keys()) { const m = keyRe.exec(k); if (!m) continue; if (!byDig.has(m[2])) byDig.set(m[2], []); byDig.get(m[2]).push([k, m[1]]); }
    const seen = new Map(); for (const t of texts) { const s0 = (t.text || '').trim(); if (specMap.has(s0)) continue; const m = keyRe.exec(s0); if (!m || !byDig.has(m[2])) continue; seen.set(s0, (seen.get(s0) || 0) + 1); }
    for (const [s0] of seen) { const m = keyRe.exec(s0); if ((byDig.get(m[2]) || []).some(([k, L]) => L === m[1])) continue;
      const c = byDig.get(m[2]).filter(([k, L]) => oneOff(L, m[1])); if (c.length !== 1) continue; const k = c[0][0];
      specMap.set(s0, specMap.get(k).map(a => Object.assign({}, a, { fuzzyOf: k, remark: `图上写“${s0}”，构件表里没有这个编号；表里只差一个字母的是 ${k}（${a.spec?.text || ''}），先按它的截面估` }))); } }
  // 编号本身就带截面高、宽（GL8525 = H850x250、GKL7030 = H700x300）的图：表里漏了 GL8520，按编号定高宽，板厚借同高、宽最接近的那一种，算推算
  //   （同前缀在表里至少 3 种、八成以上都符合这个编法才用）
  { const RE = /^([A-Z]{1,5})[-－]?(\d{2,3})(\d{2})$/, fam = L => L.replace(/^G?K?/, '').replace(/X$/, '') || L, by = new Map();
    for (const [k, arr] of specMap) { const m = RE.exec(k), sp = arr[0]?.spec; if (!m || !sp || sp.kind !== 'H' || !(sp.dims?.h > 0) || arr[0].fuzzyOf || sp.est) continue; const o = by.get(m[1]) || by.set(m[1], { all: 0, ok: [] }).get(m[1]); o.all++; if (Math.abs(sp.dims.h - +m[2] * 10) < 1 && Math.abs(sp.dims.b - +m[3] * 10) < 1) o.ok.push({ k, h: sp.dims.h, b: sp.dims.b, sp, a: arr[0] }); }
    const seen = new Map(); for (const t of texts) { const s0 = (t.text || '').trim(); if (specMap.has(s0) || !RE.test(s0)) continue; seen.set(s0, (seen.get(s0) || 0) + 1); }
    for (const [s0, n] of seen) { const m = RE.exec(s0), o = by.get(m[1]); if (n < 2 || !o || o.ok.length < 3 || o.ok.length < 0.8 * o.all) continue; const h = +m[2] * 10, b = +m[3] * 10; if (h < 150 || b < 100 || b > h) continue;
      const sib = [...by].filter(([L]) => L === m[1] || fam(L) === fam(m[1])).flatMap(([L, q]) => q.ok.map(x => ({ ...x, own: L === m[1] ? 0 : 1 }))).sort((p, q) => Math.abs(p.h - h) - Math.abs(q.h - h) || Math.abs(p.b - b) - Math.abs(q.b - b) || p.own - q.own)[0]; if (!sib || Math.abs(sib.h - h) > 0.25 * h) continue;
      const sp = parseSpec(`H${h}x${b}x${sib.sp.dims.tw}x${sib.sp.dims.tf}`); if (!sp) continue; const why = `构件表里没有 ${s0}；这套图的编号就是截面高宽（${o.ok.slice(0, 3).map(x => x.k + '=' + x.sp.text).join('、')}），按编号取 ${h}x${b}，板厚借最接近的 ${sib.k}（${sib.sp.text}）`;
      specMap.set(s0, [Object.assign({}, sib.a, { spec: Object.assign(sp, { est: why }), remark: why, sizeById: sib.k })]); } }
  // 3) 构件编号标注（在表外的编号）
  const tableIdKeys = new Set();
  for (const arr of specMap.values()) for (const a of arr) tableIdKeys.add(a.p.join(','));
  // 丢掉的表格行：同一竖列、行距均匀、连续 ≥3 行 → 是一张真表格（如“梁柱连接节点选用表”），编号仍算表格文字
  { const rowT = droppedRows.map(a => texts.find(u => u.p === a.p)).filter(Boolean);
    const all = [...specMap.values()].flat().map(a => texts.find(u => u.p === a.p)).filter(Boolean).concat(rowT);
    for (const t of rowT) { const h = t.h || 300, cx = textCenter(t)[0];
      const col = all.filter(u => Math.abs(textCenter(u)[0] - cx) < 2 * h && Math.abs((u.h || h) - h) < 0.25 * h).sort((a, b) => b.p[1] - a.p[1]);
      let i = col.indexOf(t); if (i < 0) continue; let lo = i, hi = i;
      while (lo > 0 && col[lo - 1].p[1] - col[lo].p[1] < 2.5 * h) lo--; while (hi < col.length - 1 && col[hi].p[1] - col[hi + 1].p[1] < 2.5 * h) hi++;
      if (hi - lo + 1 >= 3) tableIdKeys.add(t.p.join(',')); } }
  // 构件表里“规格”一格写“详刚架立面图”“详节点”之类、没有截面的行（GJ-01…GJ-10）：编号不在 specMap 里，
  // 但它们和表里认出的行（或表头“构件编号”）排在同一竖列、行距相同 → 也是表格里的编号，不是平面图上的标注，不能算榀数
  { const IDLIKE = s => isIdText(s) || /^[A-Z]{2,4}$/.test(s);
    const cx = t => textCenter(t)[0];
    const anchors = [];
    for (const arr of specMap.values()) for (const a of arr) { const t = texts.find(u => u.p === a.p); if (t) anchors.push(t); }
    for (const t of texts) { if (!/^(构件)?编号$/.test((t.text || '').trim()) || Math.abs(Math.sin(t.rot || 0)) > 0.1) continue;
      if (texts.some(u => u !== t && Math.abs(u.p[1] - t.p[1]) < t.h * 0.6 && Math.abs(u.p[0] - t.p[0]) < 25 * t.h && /^(名称|规格|截面|材质|材料|备注|型号)/.test((u.text || '').trim()))) anchors.push(t); }
    const rowHas = t => texts.some(u => u !== t && Math.abs(u.p[1] - t.p[1]) < t.h * 0.6 && u.p[0] > t.p[0] && u.p[0] - t.p[0] < 25 * t.h && !IDLIKE((u.text || '').trim()));
    const cand = texts.filter(t => IDLIKE((t.text || '').trim()) && Math.abs(Math.sin(t.rot || 0)) < 0.1 && !tableIdKeys.has(t.p.join(',')));
    const queue = anchors.slice(), seenA = new Set(anchors);
    while (queue.length) { const a = queue.shift(); const x0 = cx(a), h = a.h;
      for (const t of cand) { if (seenA.has(t) || Math.abs(t.h - h) > 0.25 * h) continue;
        if (Math.abs(cx(t) - x0) > 2 * h || Math.abs(t.p[1] - a.p[1]) > 2.5 * h || Math.abs(t.p[1] - a.p[1]) < 0.5 * h || !rowHas(t)) continue;
        seenA.add(t); tableIdKeys.add(t.p.join(',')); queue.push(t); } } }
  // 不带数字的编号（LT、XG…）在楼层平面里常是别的意思（LT=楼梯），只在屋面、立面、檩条、支撑、雨篷等图里认
  const bareOk = t => !BARE_ID.test(t.text) || !/[一二三四五六七八九十\d]层|夹层|平台|楼梯/.test(titleOf(t.p)?.text || '');
  // 同一构件有的图写“XG-1”、构件表写“XG1”：中间的短横不影响编号（表里本身没有带横线的写法时才这样认）
  // 编号后面括号里带着梁顶标高/上下梁说明（“GL2(梁顶标高5.850)”“GKL5(下梁，梁顶标高3.900)”）：编号就是括号前面那段
  const canonId = s0 => { if (specMap.has(s0)) return s0; const e = /^\s*([A-Z]{1,4}-?\d+[a-z]?)\s*[(（][^()（）]*(标高|上梁|下梁|顶标高|梁顶|梁底)[^()（）]*[)）]\s*$/.exec(s0 || ''); if (e) s0 = e[1]; if (specMap.has(s0)) return s0;
    // 编号后括号里只写一个标高数（“GKL2(5.380)”“GKL2(-0.150)”）、或编号后冒号接规格（“YPL1:H350*200*6*10”）：编号就是前面那段
    { const e2 = /^\s*([A-Z]{1,5}-?\d+[a-z]?)\s*(?:[(（]\s*[+-]?\d+(?:\.\d+)?\s*[)）]|[:：]\s*\S+)\s*$/.exec(s0 || ''); if (e2 && specMap.has(e2[1])) return e2[1]; }
    const m = /^([A-Z]{1,4})-(\d+[a-z]?)$/.exec(s0 || ''); if (m && specMap.has(m[1] + m[2])) return m[1] + m[2];
    // 编号“家族”：表里只列基本编号（GDL-60、GDL-40a），平面上写的是基本编号 + 型号后缀（GDL-60Z、GDL-40B1F、GDL-40aZ：
    //   Z=中间跨、B1/B2=边跨、F=镜像）。后缀是 1~2 个大写字母 + 0~2 位数字（可再带 F），且表里没有更完整的写法时，归到表里最长的那个基本编号
    return familyId(s0); };
  const familyKeys = [...specMap.keys()].filter(k => /^[A-Z]{1,5}-?\d{1,3}[a-z]?$/.test(k) && /[0-9a-z]$/.test(k)).sort((a, b) => b.length - a.length);
  const famCache = new Map();
  const familyId = s0 => { if (!s0 || famCache.has(s0)) return famCache.has(s0) ? famCache.get(s0) : s0; let r = s0; const t0 = s0.trim();
    if (/^[A-Z]{1,5}-?\d{1,3}[a-z]?[A-Z]{1,2}\d{0,2}F?$/.test(t0)) for (const k of familyKeys) { if (t0.length > k.length && t0.startsWith(k) && /^[A-Z]{1,2}\d{0,2}F?$/.test(t0.slice(k.length)) && !/^\d/.test(t0.slice(k.length))) { r = k; break; } }
    famCache.set(s0, r); return r; };
  const labels = texts.filter(t => specMap.has(canonId(t.text)) && !tableIdKeys.has(t.p.join(',')) && bareOk(t))
    .map(t => ({ id: canonId(t.text), t, c: textCenter(t), dir: [Math.cos(t.rot), Math.sin(t.rot)], sheet: sheetOf(t.p), alias: canonId(t.text) !== t.text ? t.text : undefined }));
  // 重复图元：同一个编号在同一位置画了两遍（复制粘贴叠在一起），只留一个，否则会被当成两处标注
  { const keep = []; for (const lb of labels) { if (keep.some(k => k.id === lb.id && Math.abs(k.t.p[0] - lb.t.p[0]) < Math.max(5, 0.05 * lb.t.h) && Math.abs(k.t.p[1] - lb.t.p[1]) < Math.max(5, 0.05 * lb.t.h) && Math.abs((k.t.rot || 0) - (lb.t.rot || 0)) < 0.02)) continue; keep.push(lb); }
    if (keep.length < labels.length) { labels.length = 0; labels.push(...keep); } }
  // 柱平面图里的编号指的是柱子本身（截面小框），不和梁线/轴线配对
  const COLPLAN = /柱.*(平面|布置)|(平面|布置).*柱/, NOTCOL = /梁|檩|支撑|立面|剖面/;
  // 柱编号出现在平面布置图（梁平面、结构布置图）里时也是“点”，不能配到梁线上；立面、剖面、详图里的柱才按线量
  const COLID = /^(G|T|M|K|S|SQ|GK|DZ)?Z\d|^GZ|^KZ|^GKZ|^SQZ|^KFZ/;
  for (const lb of labels) { const tt = titleOf(lb.t.p); lb.colPlan = !!(tt && ((COLPLAN.test(tt.text) && !NOTCOL.test(tt.text)) || (COLID.test(lb.id) && /平面|布置|结构施工图/.test(tt.text) && !/立面|剖面|详图|大样|示意|墙檩|檩条/.test(tt.text)))); }

  // 4) 线段 → 按直线分组
  const segs = [];
  for (const g of lines) {
    if (legendSegs.has(g)) continue; // 图例样线不是构件
    const P = g.closed ? [...g.pts, g.pts[0]] : g.pts;
    const sty = styLayers.has(g.layer) ? styOf(g) : '';
    // 闭合多段线的外框尺寸：小框（柱截面框）整个不要；大框（墙面上的门窗洞口框）的竖边是窗柱/门柱，要留下
    const cbox = g.closed ? Math.max(Math.max(...g.pts.map(q => q[0])) - Math.min(...g.pts.map(q => q[0])), Math.max(...g.pts.map(q => q[1])) - Math.min(...g.pts.map(q => q[1]))) : 0;
    for (let i = 0; i + 1 < P.length; i++) {
      if (g.arcSeg && g.arcSeg.has(i)) continue;
      const a = P[i], b = P[i + 1], L = dist(a, b);
      if (L < o.minSeg) continue;
      let ang = Math.atan2(b[1] - a[1], b[0] - a[0]); if (ang < 0) ang += Math.PI; if (ang >= Math.PI - 1e-9) ang -= Math.PI;
      segs.push({ a, b, L, ang, layer: g.layer, closed: g.closed, cbox, w: g.width || 0, sty });
    }
  }
  // 学习构件图层：编号旁最近的平行线所在图层
  // 修改/云线图层（“修改20250424”“REV1”）放的是修改云线、修改说明的引线，不是构件
  const EXCL = /(DIM|标注|轴|AXIS|说明|TEXT|文字|表格|TK|图框|PUB|STAIR|WALL|WINDOW|DOOR|钢筋|桁架|螺栓|栓钉|焊|HATCH|填充|引线|符号|索引|板洞|洞口|砼|混凝土|边线|窗|门|墙体|底板|^A-|^0$|DEFPOINTS|^_TCH|修改|修订|云线|REVIS|CLOUD)/i;
  const layerHits = new Map();
  const TIE_NAME = /拉条|支撑|撑|隅|系杆|BRAC|ROD|TIE|SAG/i, noteLayers = [];
  const nearestSeg = (lb, pool) => {
    let best = null, bd = Infinity;
    const lim = o.perpFactor * lb.t.h;
    for (const s of pool) {
      let da = Math.abs(s.ang - ((lb.t.rot % Math.PI) + Math.PI) % Math.PI); da = Math.min(da, Math.PI - da);
      if (da > o.angTol) continue;
      const ux = Math.cos(s.ang), uy = Math.sin(s.ang);
      const vx = lb.c[0] - s.a[0], vy = lb.c[1] - s.a[1];
      const tt = vx * ux + vy * uy, perp = Math.abs(-vx * uy + vy * ux);
      if (perp > lim || tt < -lb.t.h || tt > s.L + lb.t.h) continue;
      if (perp < bd) { bd = perp; best = s; }
    }
    return best;
  };
  const candSegs = segs.filter(s => !EXCL.test(s.layer));
  // 学图层时只看编号附近的线。包围框覆盖整段，查询范围包含垂距和端部延伸。
  const tileSize=10000, tile=v=>Math.floor(v/tileSize), segBins=new Map(), longSegs=[];
  const learnIndex=candSegs.length*labels.length>3e6;
  if(learnIndex) candSegs.forEach((s,i)=>{
    const l=tile(Math.min(s.a[0],s.b[0])),r=tile(Math.max(s.a[0],s.b[0])),b=tile(Math.min(s.a[1],s.b[1])),t=tile(Math.max(s.a[1],s.b[1]));
    if(!Number.isFinite(l+r+t+b)||Math.max(Math.abs(l),Math.abs(b))>1e12||(r-l+1)*(t-b+1)>1000){longSegs.push(i);return;}
    for(let x=l;x<=r;x++)for(let y=b;y<=t;y++){const key=x+','+y;(segBins.get(key)||segBins.set(key,[]).get(key)).push(i);}
  });
  const segNear=lb=>{
    const [x,y]=lb.c, d=(Math.abs(o.perpFactor)+1)*lb.t.h+1;
    if(!learnIndex||!Number.isFinite(d)||d>20*tileSize)return candSegs;
    const ids=new Set(longSegs);
    for(let i=tile(x-d);i<=tile(x+d);i++)for(let j=tile(y-d);j<=tile(y+d);j++)for(const ix of segBins.get(i+','+j)||[])ids.add(ix);
    return [...ids].sort((a,b)=>a-b).map(i=>candSegs[i]);
  };
  for (const lb of labels) { if (lb.colPlan) continue; const s = nearestSeg(lb, segNear(lb)); if (s) layerHits.set(s.layer, (layerHits.get(s.layer) || 0) + 1); }
  const memberLayers = o.memberLayers || [...layerHits].filter(([, n]) => n >= 3).map(([l]) => l);
  // 图名正下方写了“未注明钢梁均为GL1”，这张图里一整层梁线都没写编号（主梁写了编号、次梁单独一层全靠这句说明）：旁边没有编号，学不到它是构件层，
  //   整层会漏掉。说明管的这张图里，图层名和说明里的构件类型对得上、又画了 2 根以上 1 m 以上的线，也是构件层
  if (!o.memberLayers) for (const d of defaults) { if (!d.under || !d.what || d.legend || d.leg) continue; const by = new Map();
    for (const q of candSegs) { if (q.L < 1000 || q.closed || memberLayers.includes(q.layer) || !dfMatch(d, q.layer) || TIE_NAME.test(q.layer) || titleOf([(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2]) !== d.under) continue; by.set(q.layer, (by.get(q.layer) || 0) + 1); }
    for (const [l, n] of by) if (n >= 2) { memberLayers.push(l); noteLayers.push([l, n, d.text.trim(), d.under.text]); } }
  const mset = new Set(memberLayers);
  // 拉条层（“檩间支撑”“拉条”）：屋面、墙面图上拉条常常只画线、不写编号（规格写在构件表“檩间拉条/斜拉条”里，分区表或说明里写“双层3道”），
  //   编号旁找不到这一层，学不到它是构件层，拉条线就整层漏掉。构件表里有拉条类构件时，这类图层上的线也参与构件线合并，
  //   没有编号的按“无编号拉条”计（直拉条/斜拉条按画法分，规格取表里的同类构件，注明双层的按两层，列推算项）
  const TIE_LY = /拉条|檩间支撑|檩间撑|LT-?LINK/i;
  const hasTieTbl = [...specMap.values()].some(vs => vs.some(v => /拉条/.test(v.name || '')));
  const tieSet = new Set(hasTieTbl ? segs.filter(s => TIE_LY.test(s.layer) && !EXCL.test(s.layer) && !mset.has(s.layer)).map(s => s.layer) : []);
  const msegs = segs.filter(s => (mset.has(s.layer) || tieSet.has(s.layer)) && !(s.closed && s.L < 2000 && (s.cbox < 2000 || s.L < 700))); // 排除柱截面小方框、双线构件框两头的短边

  // 合并共线线段 → 构件线（run）
  const groups = new Map();
  for (const s of msegs) {
    const ux = Math.cos(s.ang), uy = Math.sin(s.ang);
    const rho = -s.a[0] * uy + s.a[1] * ux;
    const key = Math.round(s.ang / 0.002) + '|' + Math.round(rho / 40) + '|' + s.layer + (s.sty ? '|' + s.sty : ''); // 图例按线型区分构件的图层：不同线型分开；不同图层分开：同一位置常同时画了梁线和点划线（中心线/虚线），混在一起会把点划线伸出的部分也算进梁长
    s.rho = rho; s.ta = s.a[0] * ux + s.a[1] * uy; s.tb = s.b[0] * ux + s.b[1] * uy;
    if (s.ta > s.tb) [s.ta, s.tb] = [s.tb, s.ta];
    (groups.get(key) || groups.set(key, []).get(key)).push(s);
  }
  const runs = [];
  for (const arr of groups.values()) {
    arr.sort((a, b) => a.ta - b.ta);
    let cur = null;
    for (const s of arr) {
      if (cur && s.ta <= cur.t1 + o.gapTol) { cur.t1 = Math.max(cur.t1, s.tb); cur.segs.push(s); }
      else { cur = { ang: s.ang, rho: s.rho, t0: s.ta, t1: s.tb, segs: [s], layer: s.layer, sty: s.sty }; runs.push(cur); }
    }
  }
  // 同一位置重叠画了两遍的线，因为有一根画得略斜一点点（几万分之一），或者正好落在分组边界两侧，上面会分到两组、当成两根构件重复算长度：
  //   同图层、同线型、几乎平行、重叠部分相距不到 15 mm、重叠长度超过短的那根一半的，并到长的那根里
  { const by = new Map(), kA = r => Math.round(r.ang / 0.002), kR = r => Math.round(r.rho / 40), kk = (r, i, j) => (kA(r) + i) + '|' + (kR(r) + j) + '|' + r.layer + '|' + (r.sty || '');
    for (const r of runs) (by.get(kk(r, 0, 0)) || by.set(kk(r, 0, 0), []).get(kk(r, 0, 0))).push(r);
    const gone = new Set();
    for (const r of [...runs].sort((x, y) => (y.t1 - y.t0) - (x.t1 - x.t0))) { if (gone.has(r)) continue; const ux = Math.cos(r.ang), uy = Math.sin(r.ang);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { if (!i && !j) continue;
        for (const q of by.get(kk(r, i, j)) || []) { if (q === r || gone.has(q) || q.t1 - q.t0 > r.t1 - r.t0) continue;
          const vx = Math.cos(q.ang), vy = Math.sin(q.ang), at = t => [t * vx - q.rho * vy, t * vy + q.rho * vx], T = c => c[0] * ux + c[1] * uy, N = c => -c[0] * uy + c[1] * ux - r.rho, a = at(q.t0), b = at(q.t1);
          if (Math.abs(N(a)) > 15 || Math.abs(N(b)) > 15) continue; const u = Math.min(T(a), T(b)), v = Math.max(T(a), T(b)); if (Math.min(v, r.t1) - Math.max(u, r.t0) < 0.5 * (v - u)) continue;
          for (const s of q.segs) { const x = T(s.a), y = T(s.b); s.ta = Math.min(x, y); s.tb = Math.max(x, y); r.segs.push(s); } r.t0 = Math.min(r.t0, u); r.t1 = Math.max(r.t1, v); gone.add(q); } } }
    if (gone.size) { for (let i = runs.length - 1; i >= 0; i--) if (gone.has(runs[i])) runs.splice(i, 1); } }
  for (const r of runs) {
    // 去重叠后的实际线长（同一位置画了双线/重复线只算一次）
    const iv = r.segs.map(s => [s.ta, s.tb]).sort((a, b) => a[0] - b[0]);
    r.iv = []; for (const v of iv) { const l = r.iv[r.iv.length - 1]; if (l && v[0] <= l[1]) l[1] = Math.max(l[1], v[1]); else r.iv.push([...v]); }
    r.len = r.iv.reduce((s, v) => s + v[1] - v[0], 0);
    r.u = [Math.cos(r.ang), Math.sin(r.ang)];
    r.pt = t => [t * r.u[0] - r.rho * r.u[1], t * r.u[1] + r.rho * r.u[0]];
    r.labels = [];
  }
  // 圆弧构件线（弧形梁/弧形檩条）
  const circ = (A, B, C) => {
    const d = 2 * (A[0] * (B[1] - C[1]) + B[0] * (C[1] - A[1]) + C[0] * (A[1] - B[1])); if (Math.abs(d) < 1e-9) return null;
    const a2 = A[0] ** 2 + A[1] ** 2, b2 = B[0] ** 2 + B[1] ** 2, c2 = C[0] ** 2 + C[1] ** 2;
    return [(a2 * (B[1] - C[1]) + b2 * (C[1] - A[1]) + c2 * (A[1] - B[1])) / d, (a2 * (C[0] - B[0]) + b2 * (A[0] - C[0]) + c2 * (B[0] - A[0])) / d];
  };
  const norm = a => { while (a < 0) a += 2 * Math.PI; while (a >= 2 * Math.PI) a -= 2 * Math.PI; return a; };
  for (const g of arcsRaw) {
    if (!mset.has(g.layer)) continue;
    const c = circ(g.p0, g.pm, g.p1); if (!c) continue;
    const R = dist(c, g.p0); if (R > 2e5) continue;
    const a0 = Math.atan2(g.p0[1] - c[1], g.p0[0] - c[0]), am = Math.atan2(g.pm[1] - c[1], g.pm[0] - c[0]), a1 = Math.atan2(g.p1[1] - c[1], g.p1[0] - c[0]);
    let sw = norm(a1 - a0); if (norm(am - a0) > sw) sw = sw - 2 * Math.PI; // 顺时针
    const len = R * Math.abs(sw); if (len < o.minSeg) continue;
    const xs = [g.p0[0], g.pm[0], g.p1[0]], ys = [g.p0[1], g.pm[1], g.p1[1]];
    runs.push({ isArc: true, c, R, a0, sw, len, t0: 0, t1: len, iv: [[0, len]], layer: g.layer, labels: [],
      pt: t => { const a = a0 + sw * (t / len); return [c[0] + R * Math.cos(a), c[1] + R * Math.sin(a)]; },
      tan: t => { const a = a0 + sw * (t / len), sg = Math.sign(sw); return [-Math.sin(a) * sg, Math.cos(a) * sg]; },
      bb: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
  }

  let _views = null;
  // 4.5) 视图聚类：相互靠近的构件线归为同一个平面/立面，再取视图下方的图名
  {
    const par = runs.map((_, i) => i); const find = i => par[i] === i ? i : (par[i] = find(par[i]));
    const EXP = 3000, G = 6000, grid = new Map();
    runs.forEach((r, i) => {
      const A = r.pt(r.t0), B = r.pt(r.t1);
      if (!r.isArc) r.bb = [Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[0], B[0]), Math.max(A[1], B[1])];
      r.sh = sheetOf([(r.bb[0] + r.bb[2]) / 2, (r.bb[1] + r.bb[3]) / 2]); // 不同图纸上的线不连成一个视图
      for (let gx = Math.floor((r.bb[0] - EXP) / G); gx <= Math.floor((r.bb[2] + EXP) / G); gx++)
        for (let gy = Math.floor((r.bb[1] - EXP) / G); gy <= Math.floor((r.bb[3] + EXP) / G); gy++) {
          const k = gx + ',' + gy; const arr = grid.get(k) || grid.set(k, []).get(k);
          for (const j of arr) { const q = runs[j].bb; if (runs[j].sh === r.sh && q[0] <= r.bb[2] + EXP && q[2] >= r.bb[0] - EXP && q[1] <= r.bb[3] + EXP && q[3] >= r.bb[1] - EXP) par[find(i)] = find(j); }
          arr.push(i);
        }
    });
    const views = new Map(); _views = views;
    runs.forEach((r, i) => { const k = find(i); const v = views.get(k) || views.set(k, { bb: [...r.bb], runs: [] }).get(k); v.runs.push(r); v.bb = [Math.min(v.bb[0], r.bb[0]), Math.min(v.bb[1], r.bb[1]), Math.max(v.bb[2], r.bb[2]), Math.max(v.bb[3], r.bb[3])]; });
    for (const v of views.values()) {
      const w = v.bb[2] - v.bb[0];
      let best = null, bd = Infinity;
      const vsh = v.runs[0].sh;
      for (const t of titles) {
        const c = textCenter(t);
        if (sheetOf(t.p) !== vsh) continue;
        if (c[0] < v.bb[0] - 0.1 * w || c[0] > v.bb[2] + 0.1 * w) continue;
        const dy = v.bb[1] - c[1]; if (dy < -3000 || dy > 25000) continue;
        const d = Math.abs(dy) + 0.3 * Math.abs(c[0] - (v.bb[0] + v.bb[2]) / 2);
        if (d < bd) { bd = d; best = t; }
      }
      // 聚类里面还夹着别的图名 → 实际是相邻的几张图被连成一片，按每根线各自最近的图名归属
      const inner = titles.filter(t => !t.detail && t !== best && (() => { const c = textCenter(t); return c[0] > v.bb[0] && c[0] < v.bb[2] && c[1] > v.bb[1] + 1000 && c[1] < v.bb[3]; })());
      if (inner.length) {
        // 相邻几张图连成一片：每根线取它正下方最近的那个图名（先比上下距离，差不多时再比左右距离）
        const near = titles.filter(t => !t.detail && (() => { const c = textCenter(t); return c[0] > v.bb[0] - 0.1 * w && c[0] < v.bb[2] + 0.1 * w && c[1] > v.bb[1] - 25000 && c[1] < v.bb[3]; })());
        const cand = [...new Set([...near, ...(best && !best.detail ? [best] : [])])]; if (!cand.length && best) cand.push(best);
        for (const r of v.runs) { const m = r.isArc ? r.pt(r.len / 2) : r.pt((r.t0 + r.t1) / 2); const sh = sheetOf(m);
          const below = cand.filter(t => sheetOf(t.p) === sh).map(t => ({ t, dy: m[1] - textCenter(t)[1], dx: Math.abs(m[0] - textCenter(t)[0]) })).filter(o => o.dy > -500);
          if (!below.length) continue; const mn = Math.min(...below.map(o => o.dy));
          r.viewTitle = below.filter(o => o.dy < mn + 5000).sort((a, b) => a.dx - b.dx)[0].t; }
        continue;
      }
      for (const r of v.runs) r.viewTitle = best;
    }
  }
  // 4.6) 按小图分区归属：构件线落在哪张小图的分区里就归哪张图（取线上 1/4、1/2、3/4 三个点多数）；分区里读不到时才用上面按线簇找的图名
  if (o.viewMap !== false) for (const r of runs) {
    const ps = r.isArc ? [r.pt(r.len / 2)] : [0.5, 0.25, 0.75].map(f => r.pt(r.t0 + f * (r.t1 - r.t0)));
    const cnt = new Map(); for (const p of ps) { const v = viewAt(p); if (v) cnt.set(v, (cnt.get(v) || 0) + 1); }
    if (!cnt.size) continue;
    const best = [...cnt].sort((a, b) => b[1] - a[1])[0][0]; if (best !== r.viewTitle) { r.viewTitle0 = r.viewTitle; r.viewTitle = best; }
  }

  // 5) 编号 → 构件线
  const unmatched = [], xFirst = [];
  // 交叉支撑：横写在两根交叉斜线交点旁的编号（ZC1、SC1 等圆钢/角钢支撑），不去配附近平行的系杆、檩条线，留到 7.5 按交叉的两根斜线计
  const XB_EX = /(DIM|标注|轴|AXIS|TEXT|文字|表格|TAB|TK|图框|PUB|HATCH|填充|引线|LEAD|符号|DEFPOINTS|^_TCH|修改|修订|云线|REVIS|CLOUD)/i;
  const xSegs = segs.filter(q => q.L >= 800 && !XB_EX.test(q.layer) && (() => { const a = Math.min(q.ang, Math.PI - q.ang); return a > 0.17 && a < Math.PI / 2 - 0.17; })());
  const inQuad = (pt, P, X) => { const Q = P.slice().sort((a, b) => Math.atan2(a[1] - X[1], a[0] - X[0]) - Math.atan2(b[1] - X[1], b[0] - X[0]));
    let sg = 0; for (let i = 0; i < 4; i++) { const a = Q[i], b = Q[(i + 1) % 4]; const c = (b[0] - a[0]) * (pt[1] - a[1]) - (b[1] - a[1]) * (pt[0] - a[0]); if (Math.abs(c) < 1e-9) continue; const s1 = Math.sign(c); if (!sg) sg = s1; else if (s1 !== sg) return false; } return true; };
  const xCross = (lb, pool) => { // 交点离编号中心 ≤3 倍字高的一对交叉斜线
    const h = lb.t.h, near = pool.filter(q => { const dx = q.b[0] - q.a[0], dy = q.b[1] - q.a[1]; const t = Math.max(0, Math.min(1, ((lb.c[0] - q.a[0]) * dx + (lb.c[1] - q.a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(q.a[0] + t * dx - lb.c[0], q.a[1] + t * dy - lb.c[1]) <= 4 * h; });
    let best = null;
    for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) { const A = near[i], B = near[j];
      if (A.layer !== B.layer) continue; let da = Math.abs(A.ang - B.ang); da = Math.min(da, Math.PI - da); if (da < 0.3) continue;
      const d1 = [A.b[0] - A.a[0], A.b[1] - A.a[1]], d2 = [B.b[0] - B.a[0], B.b[1] - B.a[1]], den = d1[0] * d2[1] - d1[1] * d2[0]; if (Math.abs(den) < 1e-9) continue;
      const w = [B.a[0] - A.a[0], B.a[1] - A.a[1]], t = (w[0] * d2[1] - w[1] * d2[0]) / den, u = (w[0] * d1[1] - w[1] * d1[0]) / den;
      if (t < -0.02 || t > 1.02 || u < -0.02 || u > 1.02) continue;
      const X = [A.a[0] + t * d1[0], A.a[1] + t * d1[1]], dd = dist(X, lb.c);
      // 编号离交点稍远（写在交叉撑的上端、两根斜线之间）：只要编号在这个“X”四个端点围成的框里、离交点不超过斜线长的 0.3 倍，也算
      if (dd > 3 * h && !(dd <= 0.3 * Math.min(A.L, B.L) && inQuad(lb.c, [A.a, A.b, B.a, B.b], X))) continue;
      if (!best || dd < best.dd) best = { A, B, X, dd }; }
    return best; };
  const braceLike = lb => { const e = specFor(lb.id, lb.sheet); const sp = e?.spec; if (!sp) return false;
    return sp.kind === 'ROD' || ((sp.kind === 'L' || sp.kind === 'PIPE' || sp.kind === 'CH' || sp.lattice) && (/^(ZC|SC|CC|XC|ZXC|LZC|SPC)[\d\[]/i.test(lb.id) || /支撑/.test(e.name || ''))); };
  // 图层名和构件类型对不上时降低优先级：檩条/墙梁/门窗柱这类编号不先配“拉条、撑杆、支撑”图层的线，拉条/撑杆编号不先配檩条层的线
  //   （窗柱 CZ 的竖写编号常紧挨着穿过窗下的直拉条，按距离会配到拉条上）
  const ROD_LY = /拉条|撑|ROD|TIE|SAG|BRAC/i, PUR_LY = /檩|PURLIN|GIRT/i;
  const rodKind = lb => { const e = specFor(lb.id, lb.sheet); const nm = e?.name || ''; if (/拉条|撑杆|支撑|系杆|隅撑/.test(nm)) return 'rod'; if (e?.spec?.kind === 'ROD') return 'rod';
    if (/檩|墙梁|门|窗|柱|梁/.test(nm) && /^(C|Z|H|H2|I|CH|BU|SUM|BOX)$/.test(e?.spec?.kind || '')) return 'pur'; return ''; };
  const rodLayer = layer => ROD_LY.test(layer) && !PUR_LY.test(layer.replace(/檩间|檩条间/g, ''));
  const lyPen = (lb, layer, lim) => { const k = lb._rk ?? (lb._rk = rodKind(lb)); if (k === 'pur' && ROD_LY.test(layer) && !PUR_LY.test(layer.replace(/檩间|檩条间/g, ''))) return 0.5 * lim; if (k === 'rod' && PUR_LY.test(layer) && !ROD_LY.test(layer)) return 0.5 * lim; return 0; };
  // 编号带一根简单引线（引线图层上：字下划线 → 折线 → 末端落在某根构件线上，线上没有表示“多排”的小斜杠，旁边也没写“余同”“x~x轴”）：
  // 引线末端那根线就是这个编号的构件（不管和字是否平行）——比“离字最近的平行线”可靠（字常写在空处，离它最近的可能是地坪线、别的檩条）
  // 引线上的小斜杠也可能是标注箭头图块（_ArchTick、_Oblique），图块里的线在 0 层，不和引线同层
  const isTick = g => /tick|oblique/i.test(g.blk || ''), tickSegs = []; for (const g of lines) if (isTick(g)) for (let i = 0; i + 1 < g.pts.length; i++) { const a = g.pts[i], b = g.pts[i + 1], L = dist(a, b); if (L > 1) { let ang = Math.atan2(b[1] - a[1], b[0] - a[0]); if (ang < 0) ang += Math.PI; if (ang >= Math.PI) ang -= Math.PI; tickSegs.push({ a, b, L, ang, layer: g.layer }); } }
  const tickNear = s => { const x0 = Math.min(s.a[0], s.b[0]) - 100, x1 = Math.max(s.a[0], s.b[0]) + 100, y0 = Math.min(s.a[1], s.b[1]) - 100, y1 = Math.max(s.a[1], s.b[1]) + 100; return tickSegs.filter(q => { const x = (q.a[0] + q.b[0]) / 2, y = (q.a[1] + q.b[1]) / 2; return x >= x0 && x <= x1 && y >= y0 && y <= y1; }); };
  const LEAD0 = []; for (const g of lines) { if (!/LEAD|引线/i.test(g.layer)) continue; const P = g.closed ? [...g.pts, g.pts[0]] : g.pts;
    for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], L = dist(a, b); if (L < 1) continue; let ang = Math.atan2(b[1] - a[1], b[0] - a[0]); if (ang < 0) ang += Math.PI; if (ang >= Math.PI - 1e-9) ang -= Math.PI; LEAD0.push({ a, b, L, ang, layer: g.layer }); } }
  const leadPath = lb => { const h = lb.t.h, rot = lb.t.rot || 0, ux = Math.cos(rot), uy = Math.sin(rot), nx = -uy, ny = ux;
    const W = lb.t.text.length * h * (lb.t.xs || 0.7) * 0.9, cu = lb.c[0] * ux + lb.c[1] * uy, base = lb.c[0] * nx + lb.c[1] * ny - 0.5 * h;
    // 引线必须从字的下划线开始：与字平行、贴在字底边下方（≤0.6 倍字高）、和字的宽度大部分重合
    let ul = null;
    for (const q of LEAD0) { let da = Math.abs(q.ang - (((rot % Math.PI) + Math.PI) % Math.PI)); da = Math.min(da, Math.PI - da); if (da > 0.02 || q.L > 1.6 * W + h) continue; // 下划线和字严格平行、长短和字差不多（门窗洞口的斜线、长的引线不算）
      const m = [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2], d = m[0] * nx + m[1] * ny - base; if (d < -0.6 * h || d > 0.15 * h) continue;
      const a = q.a[0] * ux + q.a[1] * uy, b = q.b[0] * ux + q.b[1] * uy, ov = Math.min(Math.max(a, b), cu + W / 2) - Math.max(Math.min(a, b), cu - W / 2);
      if (ov < 0.5 * Math.min(W, q.L)) continue; ul = q; break; }
    // 也有把引线横着接在字的右边（或左边）、和字的中线齐平的画法（“T1——╱”）：横线一头贴着字的左右边、离字中线不到 0.8 个字高
    if (!ul) { const cm = lb.c[0] * nx + lb.c[1] * ny;
      for (const q of LEAD0) { let da = Math.abs(q.ang - (((rot % Math.PI) + Math.PI) % Math.PI)); da = Math.min(da, Math.PI - da); if (da > 0.02 || q.L > 3 * W + 2 * h) continue;
        const m = [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2]; if (Math.abs(m[0] * nx + m[1] * ny - cm) > 0.8 * h) continue;
        const a = q.a[0] * ux + q.a[1] * uy, b = q.b[0] * ux + q.b[1] * uy, lo = Math.min(a, b), hi = Math.max(a, b);
        if ((Math.abs(lo - (cu + W / 2)) < 1.2 * h && hi > cu + W / 2) || (Math.abs(hi - (cu - W / 2)) < 1.2 * h && lo < cu - W / 2)) { ul = q; break; } } }
    // 一根直线既当下划线又当引线（从字底下一直拉出去、比字长很多）：一头在字的宽度范围内，另一头远远伸出去——远端就是引线终点
    if (!ul) { for (const q of LEAD0) { let da = Math.abs(q.ang - (((rot % Math.PI) + Math.PI) % Math.PI)); da = Math.min(da, Math.PI - da); if (da > 0.02 || q.L <= 1.6 * W + h) continue;
        const m = [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2], d = m[0] * nx + m[1] * ny - base; if (d < -1.0 * h || d > 0.15 * h) continue; // 长引线离字底边可以稍远（≤1 个字高）
        const a = q.a[0] * ux + q.a[1] * uy, b = q.b[0] * ux + q.b[1] * uy, inA = a >= cu - W / 2 - h && a <= cu + W / 2 + h, inB = b >= cu - W / 2 - h && b <= cu + W / 2 + h;
        if (inA === inB) continue; const far = inA ? q.b : q.a, nearE = inA ? q.a : q.b;
        if (LEAD0.some(o => o !== q && (dist(o.a, nearE) < 30 || dist(o.b, nearE) < 30))) continue; // 字底下这一头还接着别的引线：是别的编号的引线经过这里，不是本编号的
        if (LEAD0.some(o => o !== q && (dist(o.a, far) < 30 || dist(o.b, far) < 30))) { ul = q; break; } // 远端还接着折线：按普通引线往下追
        return far; } }
    if (!ul) return null;
    let got = null;
    for (const st of [ul.a, ul.b]) { let pt = st; const path = [], seen = new Set([ul]);
      for (let k = 0; k < 3; k++) { let nx2 = null; for (const q of LEAD0) { if (seen.has(q)) continue; if (dist(q.a, pt) < 30) nx2 = { q, o: q.b }; else if (dist(q.b, pt) < 30) nx2 = { q, o: q.a }; if (nx2) break; } if (!nx2) break; seen.add(nx2.q); path.push(nx2.q); pt = nx2.o; }
      if (!path.length || dist(pt, lb.c) <= 1.5 * h) continue;
      const segD0 = (pt2, q) => { const dx = q.b[0] - q.a[0], dy = q.b[1] - q.a[1]; const t = Math.max(0, Math.min(1, ((pt2[0] - q.a[0]) * dx + (pt2[1] - q.a[1]) * dy) / (dx * dx + dy * dy || 1))); return dist(pt2, [q.a[0] + t * dx, q.a[1] + t * dy]); };
      let tick = false;
      for (const s0 of path) { for (const q of LEAD0.concat(tickNear(s0))) { if (seen.has(q) || q.L < 0.15 * h || q.L > 1.5 * h) continue; const m = [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2]; if (segD0(m, s0) > Math.max(60, 0.1 * h)) continue;
        let d = Math.abs(q.ang - s0.ang); d = Math.min(d, Math.PI - d); if (d > 0.43 && d < 1.14) { tick = true; break; } } if (tick) break; } // 引线上有小斜杠：另有规则（每排斜杠处）
      if (tick) return null;
      if (!got || dist(pt, lb.c) > dist(got, lb.c)) got = pt; }
    return got; };
  // 为引线和配线建包围盒索引。以原始序号排序，保持同距裁决，长线和圆弧走保守分支。
  const locationIndex=(list,bounds,step=5000)=>{
    const grid=new Map(),rest=[], bin=x=>Math.floor(x/step);
    const search=(p,r)=>{
      if(!(r>=0)||r>step*20)return list;
      const ix=new Set(rest);
      for(let x=bin(p[0]-r);x<=bin(p[0]+r);x++)for(let y=bin(p[1]-r);y<=bin(p[1]+r);y++)
        for(const i of grid.get(x+','+y)||[])ix.add(i);
      return [...ix].sort((a,b)=>a-b).map(i=>list[i]);
    };
    list.forEach((g,i)=>{
      const points=bounds(g);if(!points?.length){rest.push(i);return;}
      let a=Infinity,b=-Infinity,c=Infinity,d=-Infinity;
      for(const p of points){a=Math.min(a,bin(p[0]));b=Math.max(b,bin(p[0]));c=Math.min(c,bin(p[1]));d=Math.max(d,bin(p[1]));}
      if(!Number.isFinite(a+b+c+d)||(b-a+1)*(d-c+1)>256||Math.max(Math.abs(a),Math.abs(c))>1e12){rest.push(i);return;}
      for(let x=a;x<=b;x++)for(let y=c;y<=d;y++){const key=x+','+y;(grid.get(key)||grid.set(key,[]).get(key)).push(i);}
    });
    return search;
  };
  const nearbyRuns=locationIndex(runs,r=>r.isArc?null:[r.pt(r.t0),r.pt(r.t1)]);
  const LEADS = segs.filter(q => /LEAD|引线/i.test(q.layer));
  const tickHold = []; // 引线上打了两道以上斜杠的编号：留到 d2) 再配
  // 编号的引线（沿首尾相接的引线走）上有几道标注箭头图块画的小斜杠
  const blockTicks = (lb, own) => { if (!tickSegs.length) return 0; const h = lb.t.h, sd = (pt, q) => { const dx = q.b[0] - q.a[0], dy = q.b[1] - q.a[1], t = Math.max(0, Math.min(1, ((pt[0] - q.a[0]) * dx + (pt[1] - q.a[1]) * dy) / (dx * dx + dy * dy || 1))); return dist(pt, [q.a[0] + t * dx, q.a[1] + t * dy]); };
    const seen = new Set(LEADS.filter(q => q.L > 0.8 * h && sd(lb.c, q) <= 1.2 * h && (!own || Math.abs(Math.sin(q.ang - (lb.t.rot || 0))) < 0.05))); let ends = [...seen].flatMap(q => [q.a, q.b]);
    for (let k = 0; k < 3 && ends.length; k++) { const nx = LEADS.filter(q => !seen.has(q) && ends.some(e => dist(q.a, e) < 50 || dist(q.b, e) < 50)); nx.forEach(q => seen.add(q)); ends = nx.flatMap(q => [q.a, q.b]); }
    const hit = new Set(); for (const s of seen) for (const q of tickNear(s)) { const m = [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2]; let d = Math.abs(q.ang - s.ang); d = Math.min(d, Math.PI - d); if (sd(m, s) <= Math.max(60, 0.1 * h) && d > 0.43 && d < 1.14) hit.add(Math.round(m[0] / 50) + '|' + Math.round(m[1] / 50)); }
    return hit.size; };
  let nearbyRaw=null;
  const NOTE_NEAR = /^(余同|其余同|其他同|余均同|同上)$|^\d{1,2}\s*[-~～]\s*\d{1,2}\s*(轴)?/;
  for (const lb of labels) {
    if (lb.colPlan) { unmatched.push(lb); continue; }
    { const tp = LEAD0.length ? leadPath(lb) : null;
      if (tp && !texts.some(u => NOTE_NEAR.test((u.text || '').trim()) && Math.abs(u.p[0] - lb.t.p[0]) < 3 * lb.t.h && lb.t.p[1] - u.p[1] > 0 && lb.t.p[1] - u.p[1] < 2.5 * lb.t.h)) {
        // 引线末端常落在两根线的交角处（门梁和门柱相交）：优先取末端在线中间（不是线头）的、和字平行的那根
        let lr = null, ld = Infinity; const tol = Math.max(60, 0.15 * lb.t.h), trL = ((lb.t.rot % Math.PI) + Math.PI) % Math.PI;
        const lk = lb._rk ?? (lb._rk = rodKind(lb)), incompat = r => (lk === 'pur' && rodLayer(r.layer)) || (lk === 'rod' && PUR_LY.test(r.layer) && !ROD_LY.test(r.layer)); // 引线终点落在拉条上不配檩条编号（反之亦然）
        for (const r of nearbyRuns(tp,tol+51)) { if (r.isArc || incompat(r)) continue; const t2 = tp[0] * r.u[0] + tp[1] * r.u[1]; if (t2 < r.t0 - 50 || t2 > r.t1 + 50) continue;
          const pp = Math.abs(-tp[0] * r.u[1] + tp[1] * r.u[0] - r.rho); if (pp > tol) continue;
          let da = Math.abs(r.ang - trL); da = Math.min(da, Math.PI - da);
          const sc = pp + (t2 < r.t0 + 100 || t2 > r.t1 - 100 ? tol : 0) + (da > o.angTol ? 0.5 * tol : 0);
          if (sc < ld) { ld = sc; lr = { r, t2 }; } }
        // 引线末端常落在双线构件（槽钢梯梁、H 型钢）两条轮廓线之间：贴线找不到时，取末端两侧都有平行线、间距像截面高的那一对里较近的一根
        if (!lr) { const tol2 = Math.max(400, 2.5 * lb.t.h), cand = [];
          for (const r of nearbyRuns(tp,tol2+1)) { if (r.isArc || incompat(r)) continue; const t2 = tp[0] * r.u[0] + tp[1] * r.u[1]; if (t2 < r.t0 + 100 || t2 > r.t1 - 100) continue;
            const sd = -tp[0] * r.u[1] + tp[1] * r.u[0] - r.rho; if (Math.abs(sd) > tol2) continue; cand.push({ r, t2, sd }); }
          for (const a of cand) for (const b of cand) { if (a === b || a.sd * b.sd >= 0 || a.r.layer !== b.r.layer) continue;
            let da = Math.abs(a.r.ang - b.r.ang); da = Math.min(da, Math.PI - da); if (da > 0.02 || Math.abs(a.sd) + Math.abs(b.sd) > 1200) continue;
            const pick = Math.abs(a.sd) <= Math.abs(b.sd) ? a : b; if (!lr || Math.abs(pick.sd) < ld) { ld = Math.abs(pick.sd); lr = pick; } } }
        if (lr) { lr.r.labels.push(lb); lb.tt = lr.t2; lb.at = tp; continue; }
        // 引线画出来了、终点却不在任何同类构件线上（落在拉条/轴线/空白处，或伸进一片平行构件中间）：引线就是设计人表达“指的是哪根”的证据，
        //   它没指到构件时不再退回去按“离字最近的线”配（那样常配到另一根构件上），留作“有编号没配上”，在提醒里写明引线终点落在什么上
        if (!braceLike(lb)) { let hitL = '', hd = Infinity; nearbyRaw??=locationIndex(lines,g=>g.pts); for (const g of nearbyRaw(tp,Math.max(100,0.3*lb.t.h)+1)) { const P = g.pts; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], dx = b[0] - a[0], dy = b[1] - a[1];
              const t = Math.max(0, Math.min(1, ((tp[0] - a[0]) * dx + (tp[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))), d = dist(tp, [a[0] + t * dx, a[1] + t * dy]);
              if (d < hd && !/LEAD|引线/i.test(g.layer)) { hd = d; hitL = g.layer; } } }
          const onL = hd <= Math.max(100, 0.3 * lb.t.h) ? hitL : '';
          // 终点其实落在构件图层的线上（只是那根线没进构件线集合，如剖面里的斜梯梁）：不算“没指到”，照旧往下按别的规则找
          const NONMEM = /(DIM|标注|轴|AXIS|TEXT|文字|表格|TAB|TK|图框|PUB|HATCH|填充|引线|符号|DEFPOINTS|^_TCH)/i;
          if (!onL || NONMEM.test(onL) || incompat({ layer: onL })) { lb.leadMiss = { p: tp, layer: onL }; unmatched.push(lb); continue; } } } }
    if (braceLike(lb)) { const tr0 = ((lb.t.rot % Math.PI) + Math.PI) % Math.PI;
      const para = xSegs.some(q => { let d = Math.abs(q.ang - tr0); d = Math.min(d, Math.PI - d); if (d > 0.15) return false; const dx = q.b[0] - q.a[0], dy = q.b[1] - q.a[1]; const t = Math.max(0, Math.min(1, ((lb.c[0] - q.a[0]) * dx + (lb.c[1] - q.a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(q.a[0] + t * dx - lb.c[0], q.a[1] + t * dy - lb.c[1]) <= 1.5 * lb.t.h; });
      if (!para) { const bx0 = xCross(lb, xSegs); if (bx0) { lb._xdd = bx0.dd; xFirst.push(lb); continue; } } }
    // 编号下面有下划线、连着的引线上打了两道以上斜杠：一个编号管好几排，由后面 d2) 按斜杠找，不配旁边最近的线（编号写在图下方时，最近的常是地面线）
    if (blockTicks(lb, true) >= 2) { tickHold.push(lb); continue; }
    let best = null, bd = Infinity; const lim = o.perpFactor * lb.t.h;
    let tr = ((lb.t.rot % Math.PI) + Math.PI) % Math.PI;
    for (const r of nearbyRuns(lb.c,Math.abs(lim)+lb.t.h+1)) {
      if (r.isArc) {
        const dc = dist(lb.c, r.c), perp = Math.abs(dc - r.R); if (perp > lim) continue;
        const ang = Math.atan2(lb.c[1] - r.c[1], lb.c[0] - r.c[0]);
        let rel = norm((ang - r.a0) * Math.sign(r.sw)); if (rel > Math.PI * 1.5) rel -= 2 * Math.PI;
        const tt = rel * r.R; if (tt < -lb.t.h || tt > r.len + lb.t.h) continue;
        const tg = r.tan(Math.max(0, Math.min(r.len, tt))); let ta = Math.atan2(tg[1], tg[0]); ta = ((ta % Math.PI) + Math.PI) % Math.PI;
        let da = Math.abs(ta - tr); da = Math.min(da, Math.PI - da); if (da > 0.26) continue;
        if (perp < bd) { bd = perp; best = r; lb.tt = tt; }
        continue;
      }
      let da = Math.abs(r.ang - tr); da = Math.min(da, Math.PI - da); if (da > o.angTol) continue;
      const tt = lb.c[0] * r.u[0] + lb.c[1] * r.u[1];
      const perp0 = Math.abs(-lb.c[0] * r.u[1] + lb.c[1] * r.u[0] - r.rho);
      if (perp0 > lim || tt < r.t0 - lb.t.h || tt > r.t1 + lb.t.h) continue;
      // 编号一般写在构件线上方（字的底边贴着线）：行距和字高差不多时，字上方和字下方的线离字中心一样近，这时取字下方（底边那一侧）的线
      const nx = -r.u[1], ny = r.u[0], sgn = (r.rho - (nx * lb.c[0] + ny * lb.c[1])) * (nx * -Math.sin(lb.t.rot || 0) + ny * Math.cos(lb.t.rot || 0));
      const perp = perp0 + lyPen(lb, r.layer, lim) + (sgn > 0 && perp0 > 0.1 * lb.t.h ? 0.25 * lb.t.h : 0);
      // 同一位置有几个图层的线（梁线 + 点划线）：距离一样时取编号最常配到的那个图层
      if (perp < bd - 1 || (Math.abs(perp - bd) <= 1 && best && !best.isArc && (layerHits.get(r.layer) || 0) > (layerHits.get(best.layer) || 0))) { bd = Math.min(bd, perp); best = r; lb.tt = tt; }
    }
    if (best) best.labels.push(lb); else unmatched.push(lb);
  }

  const rowShift = [];
  // 5.05) 檩条一排挨一排、编号写在两排中间（有的写在自己那根线的上方，有的写在下方）：排距和字高差不多时，“取最近的线”会让一根线分到上下两个编号、
  //   隔壁那根一个也没有。同一竖列里编号和线按上下顺序一一对应重新配：每个编号只能配紧挨着它的上一根或下一根，只有原来出现“一根两个、旁边空着”且能配得开时才改
  { const pr = runs.filter(r => !r.isArc && PUR_LY.test(r.layer) && !rodLayer(r.layer) && r.t1 - r.t0 >= 1000), byG = new Map();
    for (const r of pr) { const k = Math.round(r.ang / 0.01) + '|' + r.layer; (byG.get(k) || byG.set(k, []).get(k)).push(r); }
    const dN = (r, lb) => -lb.c[0] * r.u[1] + lb.c[1] * r.u[0] - r.rho, free = lb => !lb.at && !lb.leadMiss && lb.tt !== undefined, W2 = lb => Math.max(2 * lb.t.h, lb.t.text.length * lb.t.h * 0.6), done = new Set(); let moved = 0;
    for (const G of byG.values()) { if (G.length < 3) continue; G.sort((a, b) => a.rho - b.rho); const labs = G.flatMap(r => r.labels.filter(free).map(lb => ({ lb, r })));
      if (labs.length < 3) continue; labs.sort((a, b) => a.lb.tt - b.lb.tt); const near = (tt, w) => { let lo = 0, hi = labs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (labs[m].lb.tt < tt - w) lo = m + 1; else hi = m; } const o = []; for (; lo < labs.length && labs[lo].lb.tt <= tt + w; lo++) o.push(labs[lo]); return o; };
      for (const r of G) for (const a of r.labels.slice()) { if (!free(a) || done.has(a) || dN(r, a) <= 0) continue; const b = r.labels.find(q => q !== a && free(q) && Math.abs(q.tt - a.tt) < W2(a) && dN(r, q) < 0); if (!b) continue;
        const w = W2(a), h = a.t.h, zone = 40 * h, n0 = q => -q.c[0] * r.u[1] + q.c[1] * r.u[0], col = near(a.tt, w).filter(q => Math.abs(n0(q.lb) - r.rho) < zone).sort((x, y) => n0(x.lb) - n0(y.lb));
        const L = G.filter(q => Math.abs(q.rho - r.rho) < zone && q.t0 < a.tt - 0.3 * h && q.t1 > a.tt + 0.3 * h).filter((q, i, A) => !i || q.rho - A[i - 1].rho > 60); if (L.length < 2 || col.length < 2 || col.length > 40) continue;
        // 只看和这根线连成一片的一段：从 r 往两头，直到碰到“没编号的线”为止
        const own = new Map(L.map(q => [q, col.filter(c => c.r === q)])), i0 = L.indexOf(r); if (i0 < 0) continue; const lim = 1.3 * o.perpFactor * h; let best = null;
        for (const dir of [1, -1]) { let j = i0, ok = true, cost = 0; const mv = []; let cur = dir > 0 ? a : b;
          while (true) { const nx = L[j + dir]; if (!nx || dN(L[j], cur) * dir < -0.35 * h || dN(nx, cur) * dir >= 0 || Math.abs(dN(nx, cur)) > lim || nx.rho * dir - L[j].rho * dir > 2.2 * lim) { ok = false; break; } mv.push([cur, L[j], nx]); cost += Math.abs(dN(nx, cur)) - Math.abs(dN(L[j], cur)); const on = own.get(nx); if (!on.length) break; if (on.length > 1) { ok = false; break; } cur = on[0].lb; j += dir; }
          if (ok && (!best || cost < best.cost)) best = { cost, mv }; }
        if (!best || best.cost > 1.2 * h * best.mv.length) continue;
        for (const [lb, from, to] of best.mv) { from.labels.splice(from.labels.indexOf(lb), 1); to.labels.push(lb); done.add(lb); lb.tt = lb.c[0] * to.u[0] + lb.c[1] * to.u[1]; const e = labs.find(q => q.lb === lb); if (e) e.r = to; moved++; } } }
    if (moved) rowShift.push(moved); }

  // 5.1) 一跨写一句的说明：“此跨未注明檩条均为：WLT5”“未注明雨蓬檩条均为：WLT1”，写在成排檩条线的上方或中间，只管它所在的那一跨。
  //   先找它管的那一排排线：和字平行、离字最近的檩条线，加上左右两头和它一样齐、一根挨一根（间距 ≤3 m）的檩条线。
  //   主屋面的檩条线长短不同，不会混进来；规格怎么按跨切见 6.6 后面的 zoneSplit
  const bayOwn = new Map();
  { const RE = /^(.{0,3}?)(此跨|本跨|该跨)?(?:[未为]注明)(?:的)?(.{0,6}?檩条)(?:编号|规格)?(?:均为|均是|都为|都是|为|采用)\s*[:：]?\s*([A-Z]{1,4}-?\d{1,4}[a-z]?)\s*$/;
    const ns = []; for (const t of texts) { const m = RE.exec((t.text || '').trim()); if (!m || !specMap.has(m[4])) continue; const rot = t.rot || 0;
      ns.push({ t, id: m[4], what: m[3], bay: !!m[2], canopy: /雨[蓬篷棚]/.test(m[3]), sh: sheetOf(t.p), u: [Math.cos(rot), Math.sin(rot)] }); }
    const pr = runs.filter(r => ns.length && !r.isArc && PUR_LY.test(r.layer) && !rodLayer(r.layer) && r.len >= 2000); for (const r of pr) r._s = sheetOf(r.pt((r.t0 + r.t1) / 2));
    const clusters = [];
    for (const n of ns) { const sib = ns.filter(o => o !== n && o.sh === n.sh && o.what === n.what && Math.abs(o.u[0] * n.u[1] - o.u[1] * n.u[0]) < 0.03 && Math.abs((o.t.p[0] - n.t.p[0]) * -n.u[1] + (o.t.p[1] - n.t.p[1]) * n.u[0]) < 2 * n.t.h);
      if (!n.bay && !n.canopy && !sib.length) continue; // “未注明檩条均为 WLT1”只写一处：管整张图，照旧处理
      const A = [n.t.p[0] + 0.5 * n.t.h * n.u[0], n.t.p[1] + 0.5 * n.t.h * n.u[1]], lim = Math.max(5000, 7 * n.t.h); n.at = A;
      const c = pr.filter(r => r._s === n.sh && Math.abs(r.u[0] * n.u[1] - r.u[1] * n.u[0]) < 0.03).map(r => { const k = A[0] * r.u[0] + A[1] * r.u[1]; return { r, k, d: -A[0] * r.u[1] + A[1] * r.u[0] - r.rho }; }).filter(o => o.k > o.r.t0 - 200 && o.k < o.r.t1 && Math.abs(o.d) <= lim).sort((a, b) => Math.abs(a.d) - Math.abs(b.d))[0];
      if (!c) continue; let cl = clusters.find(q => q.rows.includes(c.r));
      if (!cl) { const same = pr.filter(r => r._s === n.sh && r.layer === c.r.layer && Math.abs(r.ang - c.r.ang) < 0.01 && Math.abs(r.t0 - c.r.t0) < 300 && Math.abs(r.t1 - c.r.t1) < 300).sort((a, b) => a.rho - b.rho), i = same.indexOf(c.r); let lo = i, hi = i;
        while (lo > 0 && same[lo].rho - same[lo - 1].rho <= 3000) lo--; while (hi + 1 < same.length && same[hi + 1].rho - same[hi].rho <= 3000) hi++;
        cl = { rows: same.slice(lo, hi + 1), notes: [], canopy: n.canopy, th: Math.abs(Math.cos(c.r.ang)) < 0.03 ? Math.PI / 2 : 0 }; clusters.push(cl); }
      cl.notes.push(n); }
    for (const cl of clusters) { if (cl.canopy && cl.rows[cl.rows.length - 1].rho - cl.rows[0].rho > 15000) continue; // 雨篷不会挑出 15 m：认不准就不切
      for (const r of cl.rows) { bayOwn.set(r, cl);
        // 旁边主屋面那根通长檩条的编号（如檐口檩条 EP1），离雨篷最里面一根更近时会配错：同一编号在旁边那根线上别处也标着 → 还给它
        if (cl.canopy) for (const lb of r.labels.slice()) { const q = pr.find(q => q !== r && !cl.rows.includes(q) && q._s === r._s && Math.abs(q.ang - r.ang) < 0.01 && q.len > 1.2 * r.len && Math.abs(q.rho - r.rho) < Math.max(1500, 3 * lb.t.h) && q.t0 < lb.tt && q.t1 > lb.tt && q.labels.some(o => o.id === lb.id));
          if (q) { r.labels.splice(r.labels.indexOf(lb), 1); q.labels.push(lb); } } } } }

  // 5.5) 节点：柱截面框（小闭合框）+ 构件线。用于把画线端头延伸到轴线/柱心，再按柱边扣减得到净长
  const cols = [];
  for (const g of lines) {
    if (!g.closed || g.pts.length < 4) continue;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of g.pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    const w = x1 - x0, h = y1 - y0;
    if (w >= 150 && h >= 150 && w <= 1500 && h <= 1500 && /柱|COL/i.test(g.layer)) cols.push({ c: [(x0 + x1) / 2, (y0 + y1) / 2], hw: w / 2, hh: h / 2 });
  }
  const colGrid = new Map(); const CG = 2000;
  for (const c of cols) { const k = Math.floor(c.c[0] / CG) + ',' + Math.floor(c.c[1] / CG); (colGrid.get(k) || colGrid.set(k, []).get(k)).push(c); }
  const colsNear = p => { const out = []; const i = Math.floor(p[0] / CG), j = Math.floor(p[1] / CG); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) out.push(...(colGrid.get((i + a) + ',' + (j + b)) || [])); return out; };
  // 端头延伸：沿构件方向向外找最近节点（柱心或相交构件线）
  const extendEnd = (r, t, sgn) => {
    const P = r.pt(t), u0 = r.isArc ? r.tan(t) : r.u, u = [u0[0] * sgn, u0[1] * sgn];
    let best = { ext: 0, type: 'free', half: 0 }, bd = o.maxExt;
    for (const c of colsNear(P)) {
      const vx = c.c[0] - P[0], vy = c.c[1] - P[1];
      const along = vx * u[0] + vy * u[1], perp = Math.abs(-vx * u[1] + vy * u[0]);
      if (along < -Math.max(c.hw, c.hh) || along > bd || perp > Math.max(c.hw, c.hh) * 0.6) continue;
      const half = Math.abs(u[0]) * c.hw + Math.abs(u[1]) * c.hh;
      bd = along; best = { ext: along, type: 'col', half };
    }
    if (best.type === 'free') for (const q of runs) {
      if (q === r || q.isArc) continue;
      if (q.bb && (P[0] < q.bb[0] - bd - 100 || P[0] > q.bb[2] + bd + 100 || P[1] < q.bb[1] - bd - 100 || P[1] > q.bb[3] + bd + 100)) continue;
      const cr = u[0] * q.u[1] - u[1] * q.u[0]; if (Math.abs(cr) < 0.2) continue;
      // P + s*u 落在 q 上：  (P + s u)·n_q = rho_q
      const nq = [-q.u[1], q.u[0]];
      const s = (q.rho - (P[0] * nq[0] + P[1] * nq[1])) / (u[0] * nq[0] + u[1] * nq[1]);
      if (s < -50 || s > bd) continue;
      const X = [P[0] + s * u[0], P[1] + s * u[1]]; const tq = X[0] * q.u[0] + X[1] * q.u[1];
      if (tq < q.t0 - 50 || tq > q.t1 + 50) continue;
      bd = s; best = { ext: s, type: 'beam', half: 0 };
    }
    return best;
  };

  // 6) 构件线按编号切分：多个编号时按相邻编号中点分段（以线段间断点优先）
  const pieces = [];
  // 括号里注明“x.x m处”的另一层编号（levelNote）和主编号画在同一条线上：两层各自分这条线，互不切短
  for (const r0 of runs) { if (!r0.labels.length) continue;
   const lvG = r0.labels.filter(lb => lb.t?.levelNote), mainG = r0.labels.filter(lb => !lb.t?.levelNote);
   for (const grpL of (lvG.length && mainG.length ? [mainG, lvG] : [r0.labels])) {
    const r = grpL === r0.labels ? r0 : Object.assign(Object.create(Object.getPrototypeOf(r0)), r0, { labels: grpL });
    r.labels.sort((a, b) => a.tt - b.tt);
    // 断点候选：间断处
    const breaks = []; for (let i = 0; i + 1 < r.iv.length; i++) breaks.push((r.iv[i][1] + r.iv[i + 1][0]) / 2);
    const bounds = [r.t0];
    for (let i = 0; i + 1 < r.labels.length; i++) {
      const A = r.labels[i].tt, B = r.labels[i + 1].tt;
      const inside = breaks.filter(b => b > A && b < B);
      let cut;
      if (inside.length) { const mid = (A + B) / 2; cut = inside.reduce((p, q) => Math.abs(q - mid) < Math.abs(p - mid) ? q : p); }
      else cut = (A + B) / 2;
      bounds.push(cut);
    }
    bounds.push(r.t1);
    r.labels.forEach((lb, i) => {
      const a = bounds[i], b = bounds[i + 1];
      let len = 0, n = 0;
      for (const v of r.iv) { const l = Math.min(b, v[1]) - Math.max(a, v[0]); if (l > 0) { len += l; n++; } }
      const mid = r.pt((a + b) / 2);
      // 节点长度：两端若是构件线端头，则延伸到节点（柱心/支承梁中线）
      const e0 = i === 0 ? extendEnd(r, r.t0, -1) : { ext: 0, type: 'split', half: 0 };
      const e1 = i === r.labels.length - 1 ? extendEnd(r, r.t1, 1) : { ext: 0, type: 'split', half: 0 };
      const axisLen = (b - a) + e0.ext + e1.ext;
      const clearLen = axisLen - e0.half - e1.half; // 柱心距扣柱半宽 = 柱边净长
      pieces.push({ id: lb.id, len, axisLen, clearLen, ends: [e0.type, e1.type], segCount: n, run: r, a, b, label: lb, sheet: lb.sheet, title: r.viewTitle || titleOf(mid), layer: r.layer, p0: r.pt(a), p1: r.pt(b) });
    });
  } }

  // 5.2) 平面图里配到线上的柱编号：柱在平面里是点，配到的是梁线或轴线 → 撤回，按点状构件（柱高按标高）处理
  for (let i = pieces.length - 1; i >= 0; i--) { const p = pieces[i];
    if (COLID.test(p.id) && p.title && /平面|布置|结构施工图/.test(p.title.text) && !/立面|剖面|详图|大样|示意|墙檩|檩条/.test(p.title.text) && !p.how) {
      pieces.splice(i, 1); if (p.label && !unmatched.includes(p.label) && !pieces.some(q => q.label === p.label)) { p.label.colPlan = true; unmatched.push(p.label); } } }
  // 5.3) 圆钢支撑：编号若被配到梁层的短线上，而编号旁就有“支撑”图层的线，改配到支撑线（支撑多为斜线，常和梁线交叉）
  {
    const BR = /撑|ZC|BRAC|SUPP/i, segD = (q, c) => { const dx = q.b[0] - q.a[0], dy = q.b[1] - q.a[1], L2 = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((c[0] - q.a[0]) * dx + (c[1] - q.a[1]) * dy) / L2)); return Math.hypot(q.a[0] + t * dx - c[0], q.a[1] + t * dy - c[1]); };
    const brs = segs.filter(q => BR.test(q.layer) && !/轴|AXIS|DIM|标注/i.test(q.layer) && q.L > 1000);
    if (brs.length) for (const p of pieces) {
      const sp = specFor(p.id, p.sheet)?.spec; if (!sp || sp.kind !== 'ROD' || BR.test(p.layer || '') || !p.label) continue;
      const c = p.label.at || p.label.c, h = p.label.t.h; const q = brs.map(q => [segD(q, c), q]).filter(([d]) => d < 2 * h).sort((a, b) => a[0] - b[0])[0]?.[1];
      if (!q) continue;
      Object.assign(p, { len: q.L, axisLen: q.L, clearLen: q.L, ends: ['free', 'free'], segCount: 1, run: null, layer: q.layer, p0: q.a, p1: q.b, rebr: true });
    }
  }
  // 5.4) 系杆、支撑这类圆管/圆钢：一个编号只代表它所在的那一跨，跨过轴线的连续线在轴线处截断
  {
    const AX = segs.filter(q => /轴|AXIS/i.test(q.layer) && q.L > 3000).map(q => Object.assign({}, q, { tt: titleOf([(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2]) })); // 轴线常只在图边画一小段，按整条直线延长
    // 延长的轴线可能穿过别处自成一套轴网的部分（如连廊、雨篷）：截断处要有构件线（刚架梁、檩条、雨篷梁…）横穿或碰到，说明那里真有支点，否则不截
    const HARDX = /(DIM|标注|轴|AXIS|TEXT|文字|表格|TAB|TK|图框|PUB|HATCH|填充|引线|符号|DEFPOINTS|^_TCH)/i, CS = 5000, G = new Map();
    for (const q of segs) { if (q.L < 1000 || HARDX.test(q.layer)) continue; const i0 = Math.floor(Math.min(q.a[0], q.b[0]) / CS), i1 = Math.floor(Math.max(q.a[0], q.b[0]) / CS), j0 = Math.floor(Math.min(q.a[1], q.b[1]) / CS), j1 = Math.floor(Math.max(q.a[1], q.b[1]) / CS);
      if ((i1 - i0 + 1) * (j1 - j0 + 1) > 2500) continue; for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i + ',' + j; (G.get(k) || G.set(k, []).get(k)).push(q); } }
    const segDist = (c, q) => { const dx = q.b[0] - q.a[0], dy = q.b[1] - q.a[1], L2 = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((c[0] - q.a[0]) * dx + (c[1] - q.a[1]) * dy) / L2)); return Math.hypot(q.a[0] + t * dx - c[0], q.a[1] + t * dy - c[1]); };
    const supportAt = (X, ux, uy) => { const i = Math.floor(X[0] / CS), j = Math.floor(X[1] / CS);
      for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const q of G.get(a + ',' + b) || []) {
        const cs = Math.abs(((q.b[0] - q.a[0]) * ux + (q.b[1] - q.a[1]) * uy) / q.L); if (cs > 0.87) continue; if (segDist(X, q) <= 600) return true; }
      return false; };
    for (const p of pieces) {
      const sp = specFor(p.id, p.sheet)?.spec; if (!sp || !/PIPE|ROD/.test(sp.kind) || !p.p0 || !p.p1) continue;
      const dx = p.p1[0] - p.p0[0], dy = p.p1[1] - p.p0[1], L = Math.hypot(dx, dy); if (L < 1000) continue;
      const ts = [];
      for (const q of AX) {
        const ex = q.b[0] - q.a[0], ey = q.b[1] - q.a[1], den = dx * ey - dy * ex; if (Math.abs(den) < 1e-9) continue;
        if (Math.abs(den) / (L * q.L) < 0.5) continue; // 与轴线夹角太小
        const t = ((q.a[0] - p.p0[0]) * ey - (q.a[1] - p.p0[1]) * ex) / den, u = ((q.a[0] - p.p0[0]) * dy - (q.a[1] - p.p0[1]) * dx) / den;
        if (q.tt !== p.title && (u < 0 || u > 1)) continue; if (t * L > 500 && (1 - t) * L > 500 && (u >= 0 && u <= 1 || supportAt([p.p0[0] + dx * t, p.p0[1] + dy * t], dx / L, dy / L))) ts.push(t);
      }
      if (!ts.length) continue;
      const lc = p.label.at || p.label.c; const tl = ((lc[0] - p.p0[0]) * dx + (lc[1] - p.p0[1]) * dy) / (L * L);
      const lo = Math.max(0, ...ts.filter(t => t <= tl)), hi = Math.min(1, ...ts.filter(t => t > tl)), f = hi - lo;
      if (f >= 0.999) continue;
      const a = [p.p0[0] + dx * lo, p.p0[1] + dy * lo], b = [p.p0[0] + dx * hi, p.p0[1] + dy * hi];
      p.len *= f; p.axisLen = Math.hypot(b[0] - a[0], b[1] - a[1]); p.clearLen = p.axisLen - (lo > 0 ? 0 : 0); p.p0 = a; p.p1 = b; p.clipped = true;
    }
  }

  // 5.45) 一排檩条画成一根通长线、逐跨写编号（CQL3、CQL3…），有几跨空着没写，图上又注明“其他未注明的檩条截面均为CQL1”：
  //   编号只管自己那一跨（两边最近的轴线之间），空着的跨按说明的编号；整排只写一处编号的仍管整排
  const bayBack = [];
  { const AX = segs.filter(q => /轴|AXIS/i.test(q.layer) && q.L > 1500), byRun = new Map(); for (const p of pieces) if (p.run && !p.how && p.p0 && p.p1 && /檩|PURLIN/i.test(p.layer || '') && p.run.labels.length >= 3) (byRun.get(p.run) || byRun.set(p.run, []).get(p.run)).push(p);
    for (const [r, ps] of byRun) { if (r.isArc) continue; const p0 = ps[0], ds = defaults.filter(d => d.id && !d.opening && !d.legend && !d.leg && d.sheet === p0.sheet && dfMatch(d, r.layer) && (!d.under || p0.title && d.under.p[0] === p0.title.p?.[0] && d.under.p[1] === p0.title.p?.[1])); if (!ds.length || new Set(ds.map(d => d.id)).size !== 1) continue;
      const A = r.pt(0), B = r.pt(1), ux = B[0] - A[0], uy = B[1] - A[1], T = c => (c[0] - A[0]) * ux + (c[1] - A[1]) * uy, N = c => -(c[0] - A[0]) * uy + (c[1] - A[1]) * ux, xs = [];
      for (const q of AX) { const na = N(q.a), nb = N(q.b); if (na * nb > 0 || Math.abs(na - nb) < 0.9 * q.L) continue; const f = na / (na - nb), t = T(q.a) + f * (T(q.b) - T(q.a)); if (t > r.t0 + 300 && t < r.t1 - 300 && !xs.some(x => Math.abs(x - t) < 300)) xs.push(t); }
      xs.sort((a, b) => a - b); if (xs.length < 2) continue; if (runs.some(o => o !== r && o.layer === r.layer && o.labels.length && Math.abs(N(o.pt(o.t0))) < 60 && Math.abs(N(o.pt(o.t1))) < 60 && Math.min(r.t1, Math.max(T(o.pt(o.t0)), T(o.pt(o.t1)))) - Math.max(r.t0, Math.min(T(o.pt(o.t0)), T(o.pt(o.t1)))) > 500)) continue; /* 同一位置还重叠画了别的线、编号分在两边：这排不是“空着没写”，不动 */ const e = [r.t0, ...xs, r.t1], bay = t => { let i = 0; while (i < e.length - 2 && t > e[i + 1]) i++; return i; }, lb = p => p.label.tt ?? T(p.label.at || p.label.c), bs = new Set(ps.map(p => bay(lb(p)))); if (bs.size !== ps.length || bs.size > e.length - 2) continue; // 有两个编号在同一跨，或每跨都写了：不动
      const add = (u, v) => { let len = 0; for (const w of r.iv) { const l = Math.min(v, w[1]) - Math.max(u, w[0]); if (l > 0) len += l; } if (len < 300) return; for (let j = 0; j + 1 < e.length; j++) { const x = Math.max(u, e[j]), y = Math.min(v, e[j + 1]); if (y - x < 300) continue; bayBack.push({ len: len * (y - x) / (v - u), layer: r.layer, sheet: p0.sheet, title: p0.title, def: ds[0], inferId: ds[0].id, explicit: true, p0: r.pt(x), p1: r.pt(y) }); } };
      for (const p of ps) { const j = bay(lb(p)), a = Math.max(p.a, e[j]), b = Math.min(p.b, e[j + 1]); if (b - a < 300) continue; if (a - p.a > 300) add(p.a, a); if (p.b - b > 300) add(b, p.b); if (a - p.a <= 300 && p.b - b <= 300) continue;
        let len = 0; for (const w of r.iv) { const l = Math.min(b, w[1]) - Math.max(a, w[0]); if (l > 0) len += l; } p.len = p.axisLen = p.clearLen = len; p.a = a; p.b = b; p.p0 = r.pt(a); p.p1 = r.pt(b); p.bayOnly = true; } } }
  // 5.5) 双线构件：编号没配上构件线时，找编号旁“成对、平行、等长、间距≈截面高”的两条轮廓线（常画在 0 层等普通图层）
  {
    const HARD = /(DIM|标注|轴|AXIS|TEXT|文字|表格|TAB|TK|图框|PUB|HATCH|填充|引线|符号|DEFPOINTS|^_TCH)/i;
    const dsegs = segs.filter(q => !HARD.test(q.layer) && q.L >= 1500 && !q.closed);
    const used = new Set();
    for (let i = unmatched.length - 1; i >= 0; i--) {
      const lb = unmatched[i]; if (lb.colPlan || lb.leadMiss) continue; // 引线已画出、却没指到同类构件的编号：不再按“离字最近”的线配
      const sp = specFor(lb.id, lb.sheet)?.spec; const D = sp?.dims?.h || sp?.dims?.D || 0; if (D < 80) continue;
      const hs = sp.dims.hs, Dmin = hs ? Math.min(...hs) : D, Dmax = hs ? Math.max(...hs) : D, angTol = 0.25, pairTol = hs ? 0.2 : 0.05; // 变截面梁两条边线不平行
      const tr = ((lb.t.rot % Math.PI) + Math.PI) % Math.PI, near = [];
      for (const q of dsegs) {
        if (used.has(q)) continue;
        let da = Math.abs(q.ang - tr); da = Math.min(da, Math.PI - da); if (da > angTol) continue;
        const sx = Math.cos(q.ang), sy = Math.sin(q.ang), vx = lb.c[0] - q.a[0], vy = lb.c[1] - q.a[1];
        const t = vx * sx + vy * sy, perp = -vx * sy + vy * sx;
        const t0 = Math.min(0, (q.b[0] - q.a[0]) * sx + (q.b[1] - q.a[1]) * sy), t1 = Math.max(0, (q.b[0] - q.a[0]) * sx + (q.b[1] - q.a[1]) * sy);
        if (t < t0 || t > t1 || Math.abs(perp) > 3 * lb.t.h + Dmax) continue;
        near.push({ q, perp, da });
      }
      let best = null;
      for (const A of near) for (const B of near) {
        if (A.perp >= B.perp || A.da > pairTol || B.da > pairTol) continue;
        const gap = B.perp - A.perp;
        if (hs) { if (gap < 0.9 * Dmin || gap > 1.1 * Dmax) continue; if (Math.abs(A.q.L - B.q.L) > 0.03 * Math.max(A.q.L, B.q.L) + 20) continue; }
        else { if (Math.abs(gap - D) > 0.08 * D + 15) continue; if (Math.abs(A.q.L - B.q.L) > 0.01 * Math.max(A.q.L, B.q.L) + 20) continue; }
        const d = Math.min(Math.abs(A.perp), Math.abs(B.perp)); if (!best || d < best.d) best = { A, B, d };
      }
      if (!best) { // 单线构件、但编号与线的夹角稍大（如变截面梁加腋段）：构件图层上唯一的近距离线
        const one = near.filter(n => mset.has(n.q.layer) && Math.abs(n.perp) <= 2 * lb.t.h).sort((a, b) => Math.abs(a.perp) - Math.abs(b.perp));
        if (one.length && (one.length === 1 || Math.abs(one[1].perp) - Math.abs(one[0].perp) > lb.t.h || Math.abs(one[1].q.L - one[0].q.L) < 50)) {
          const q = one[0].q; used.add(q); for (const n of one) if (Math.abs(n.q.L - q.L) < 50) used.add(n.q);
          pieces.push({ id: lb.id, len: q.L, axisLen: q.L, clearLen: q.L, ends: ['free', 'free'], segCount: 1, run: null, label: lb, sheet: lb.sheet, title: titleOf(lb.t.p), layer: q.layer, p0: q.a, p1: q.b, how: 'single' });
          unmatched.splice(i, 1);
        }
        continue;
      }
      used.add(best.A.q); used.add(best.B.q);
      const len = (best.A.q.L + best.B.q.L) / 2;
      pieces.push({ id: lb.id, len, axisLen: len, clearLen: len, ends: ['free', 'free'], segCount: 2, run: null, label: lb, sheet: lb.sheet, title: titleOf(lb.t.p), layer: best.A.q.layer, p0: best.A.q.a, p1: best.A.q.b, how: 'double' });
      unmatched.splice(i, 1);
    }
  }

  const axisSegs = segs.filter(q => /轴|AXIS/i.test(q.layer) && Math.abs(Math.cos(q.ang)) < 0.02 && q.L > 5000);
  const axisXAt = (y, x0, x1) => [...new Set(axisSegs.filter(q => Math.min(q.a[1], q.b[1]) < y && Math.max(q.a[1], q.b[1]) > y && q.a[0] > x0 && q.a[0] < x1).map(q => Math.round(q.a[0] / 10) * 10))];
  // 6.5) 檩条分区表（“檩条编号 | WLT1 | WLT2 | WLT1”按轴线区段指定规格）
  const strips = [], zoneIdAt = new Set();
  // 分区表可能和平面一起转了 90°/270°（整张屋面平面竖着画：檩条是竖线，表头“檩条编号”竖着写）：
  //   按表头的方向建一个“局部坐标”（把表头转平），在局部坐标里照常找表格、分区；用的时候檩条线也转到同一个局部坐标里切分
  const stripFrames = new Map();
  const stripFrame = th => { if (stripFrames.has(th)) return stripFrames.get(th);
    let F; if (!th) F = { th: 0, texts, segs, axisXAt, L: p => p, W: p => p };
    else { const c = Math.round(Math.cos(th)), sn = Math.round(Math.sin(th)); const L = p => [p[0] * c + p[1] * sn, -p[0] * sn + p[1] * c], W = p => [p[0] * c - p[1] * sn, p[0] * sn + p[1] * c];
      const tx = texts.map(u => Object.assign({}, u, { p: L(u.p), rot: (u.rot || 0) - th, _o: u }));
      const sg = segs.map(q => Object.assign({}, q, { a: L(q.a), b: L(q.b), ang: q.ang - th }));
      const ax = sg.filter(q => /轴|AXIS/i.test(q.layer) && Math.abs(Math.cos(q.ang)) < 0.02 && q.L > 5000);
      const axAt = (y, x0, x1) => [...new Set(ax.filter(q => Math.min(q.a[1], q.b[1]) < y && Math.max(q.a[1], q.b[1]) > y && q.a[0] > x0 && q.a[0] < x1).map(q => Math.round(q.a[0] / 10) * 10))];
      F = { th, texts: tx, segs: sg, axisXAt: axAt, L, W }; }
    stripFrames.set(th, F); return F; };
  for (const t0 of texts) {
    // 表头“檩条编号”，也认“檩条型号/檩条规格”（格子里写“ZLT1, Z280x80x25x2.5”这种编号+规格的）
    if (!/^檩条(编号|型号|规格)$/.test(hdrText(t0.text))) continue;
    const qr = Math.round((t0.rot || 0) / (Math.PI / 2)); if (Math.abs((t0.rot || 0) - qr * Math.PI / 2) > 0.1) continue;
    const SF = stripFrame((((qr % 4) + 4) % 4) * Math.PI / 2);
    (function (texts, segs, axisXAt) { const t = SF.th ? texts.find(u => u._o === t0) : t0;
    // 表格的范围：从表头所在那一格起，沿表格横线一直连到头（分区表常和平面一样长，还可能在伸缩缝处断开成左右两张表，横线断开不超过 3 m 的接着算）
    const yh = t.p[1] + t.h / 2;
    const rowSegs = segs.filter(q => Math.abs(Math.sin(q.ang)) < 0.01 && Math.abs((q.a[1] + q.b[1]) / 2 - yh) < 2.5 * t.h);
    let ext = t.p[0] + 250000;
    { const cover = rowSegs.filter(q => Math.min(q.a[0], q.b[0]) <= t.p[0] + t.h && Math.max(q.a[0], q.b[0]) >= t.p[0]);
      if (cover.length) { let end = Math.max(...cover.map(q => Math.max(q.a[0], q.b[0]))), ch = true;
        while (ch) { ch = false; for (const q of rowSegs) { const a = Math.min(q.a[0], q.b[0]), b = Math.max(q.a[0], q.b[0]); if (a <= end + 3000 && b > end + 1) { end = b; ch = true; } }
          // 平面从中间断开画成左右两块（中间隔几十米，如雨篷分两段），右边那块的表格没有再写表头：同一行上还有表格横线、线上写着构件表里有的编号、中间和后面都没有别的表头，就接着算同一张表
          if (!ch) { const row = u => Math.abs(u.p[1] - t.p[1]) < t.h * 0.8 && u.p[0] > end + 3000 && sheetOf(SF.W(u.p)) === sheetOf(SF.W(t.p)), here = texts.some(u => Math.abs(u.p[1] - t.p[1]) < t.h * 0.8 && u.p[0] > t.p[0] && u.p[0] < end && specMap.has(u.text)) /* 表头右边这一截自己先得有编号：表头写在右端、往左排的表不往右接 */, id2 = !here ? [] : texts.filter(u => row(u) && Math.abs(Math.sin(u.rot || 0)) < 0.1 && specMap.has(u.text)), hd2 = texts.some(u => row(u) && /^檩条(编号|型号|规格)$/.test(hdrText(u.text)));
            const nx = hd2 || !id2.length ? null : rowSegs.filter(q => { const a = Math.min(q.a[0], q.b[0]), b = Math.max(q.a[0], q.b[0]); return a > end + 3000 && a - end < 120000 && id2.some(u => u.p[0] > a - t.h && u.p[0] < b); }).sort((a, b) => Math.min(a.a[0], a.b[0]) - Math.min(b.a[0], b.b[0]))[0];
            if (nx) { end = Math.max(nx.a[0], nx.b[0]); ch = true; } } }
        ext = Math.max(end, t.p[0] + 20000); } }
    // 表头也可能写在表格右端（平面图镜像布置，表格往左延伸）：右边没有编号时往左找，表格范围取 [xL, xR]
    const lead = s0 => { const m = /^\s*([A-Z]{1,5}\d{0,3}[a-z]?)\s*(?:[,，:：]\s*|\s+)(.+)$/.exec(s0 || ''); return m && specMap.has(m[1]) && parseSpec(m[2]) ? m[1] : null; };
    let xL = t.p[0], xR = ext;
    { const idR = texts.some(u => Math.abs(u.p[1] - t.p[1]) < t.h * 0.8 && u.p[0] > t.p[0] && u.p[0] < ext && (specMap.has(u.text) || lead(u.text)));
      if (!idR) { const cover = rowSegs.filter(q => Math.min(q.a[0], q.b[0]) <= t.p[0] + t.h && Math.max(q.a[0], q.b[0]) >= t.p[0] - t.h);
        let st = cover.length ? Math.min(...cover.map(q => Math.min(q.a[0], q.b[0]))) : t.p[0] - 250000, ch = cover.length > 0;
        while (ch) { ch = false; for (const q of rowSegs) { const a = Math.min(q.a[0], q.b[0]), b = Math.max(q.a[0], q.b[0]); if (b >= st - 3000 && a < st - 1) { st = a; ch = true; } } }
        xL = Math.min(st, t.p[0] - 20000); xR = t.p[0]; } }
    const ids = texts.filter(u => Math.abs(u.p[1] - t.p[1]) < t.h * 0.8 && u.p[0] > xL && u.p[0] < xR && u !== t && Math.abs(Math.sin(u.rot || 0)) < 0.1 && (specMap.has(u.text) || lead(u.text)))
      .map(u => ({ id: specMap.has(u.text) ? u.text : lead(u.text), x: textCenter(u)[0], inl: !specMap.has(u.text) })).sort((a, b) => a.x - b.x);
    if (!ids.length) return;
    for (const u of texts) if (Math.abs(u.p[1] - t.p[1]) < t.h * 0.8 && u.p[0] > xL && u.p[0] < xR && specMap.has(u.text)) zoneIdAt.add(SF.W(u.p).map(v => Math.round(v)).join()); // 分区表里的编号是表头，不是一根构件
    // 同一格上方另有一行写“云线内檩条…”+另一个编号的：图上有云线框（弧段组成的闭合线）圈住檩条的，框里的檩条按那个编号；找不到云线框的提醒
    let cloud = null;
    { const cl = texts.filter(u => /云线内/.test(u.text) && Math.abs(u.p[1] - t.p[1]) < 6 * t.h && u.p[0] > xL && u.p[0] < xR);
      if (cl.length) { const altT = texts.filter(u => u.p[1] > t.p[1] + 0.8 * t.h && u.p[1] < t.p[1] + 6 * t.h && u.p[0] > xL && u.p[0] < xR && lead(u.text)).map(u => ({ id: lead(u.text), x: textCenter(u)[0] }));
        const sh0 = sheetOf(SF.W(t.p)), box = [];
        for (const g of F) { if (g.kind !== 'pl' || !g.closed || !g.arcSeg || g.pts.length < 20 || sheetOf(g.pts[0]) !== sh0) continue; const P = g.pts.map(q => SF.L(q)); let x0 = 1e18, x1 = -1e18, y0 = 1e18, y1 = -1e18; for (const q of P) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
          if (x1 - x0 < 8000 || y1 - y0 < 3000 || Math.min(x1, xR) - Math.max(x0, xL) < 0.7 * (x1 - x0) || y1 < t.p[1] || y0 > t.p[1] + 150000) continue; box.push({ x0, x1, y0, y1, rev: /修改|修订|REVIS|变更/i.test(g.layer || '') }); }
        const bx = box.some(b => !b.rev) ? box.filter(b => !b.rev) : box;
        if (altT.length && bx.length) cloud = { alt: altT, box: bx };
        const alts = [...new Set(altT.map(u => u.id))].join('、'), ttl = titleOf(SF.W(t.p))?.text || '';
        warnings.push(cloud ? `「${ttl}」檩条表里写了“${cl[0].text.trim()}”用 ${alts}：已按图上的云线框（${bx.length} 处）把框里的檩条改按这些编号计` : `「${ttl}」檩条表里写了“${cl[0].text.trim()}”用 ${alts}：图上没找到云线框，这部分檩条按普通区的 ${[...new Set(ids.map(z => z.id))].join('、')} 计了，请核对`); } }
    const xmax = Math.max(xR, ids[ids.length - 1].x + 1000), xmin = Math.min(xL, ids[0].x - 1000), y = yh;
    const vx = [...new Set(segs.filter(q => Math.abs(Math.cos(q.ang)) < 0.02 && !/轴|AXIS|DOTE|标注|DIM/i.test(q.layer || '') && q.L < 40 * t.h && Math.min(q.a[1], q.b[1]) < y && Math.max(q.a[1], q.b[1]) > y && q.a[0] > xmin - 50 && q.a[0] <= xmax + 50 && Math.abs(q.a[0] - t.p[0]) > 1).map(q => Math.round(q.a[0])))].sort((a, b) => a - b);
    // 分区的边界取表格竖线；最外侧找不到竖线时以表格本身的范围为界（不能无限延伸，否则会管到表格以外的另一块屋面）
    let zones = ids.map(z => ({ id: z.id, x0: Math.max(-Infinity, ...vx.filter(v => v < z.x)), x1: Math.min(Infinity, ...vx.filter(v => v > z.x)) }));
    // 表格没画竖线（格子之间只靠轴线分开）：编号写在各自区段的正中，从最左一根轴线起，依次按“区段中点 = 文字中心”往右推出每段的右端，取最近的轴线
    if (!vx.length && ids.length >= 2) { const yP = t.p[1] + 15 * t.h; let ax = [];
      for (const yy of [yP, t.p[1] + 40 * t.h, t.p[1] + 80 * t.h]) { const a = axisXAt(yy, xmin, xmax + 20000).sort((p, q) => p - q); if (a.length > ax.length) ax = a; }
      if (ax.length >= 3) { const zs = []; let a0 = ax.filter(x => x < ids[0].x).slice(-1)[0] ?? ax[0], ok = true;
        // 第一段的左端：文字中心左边、离中心最近、且右边能对上一根轴线的那根
        { const cands = ax.filter(x => x < ids[0].x); let best = null; for (const a of cands) { const b = 2 * ids[0].x - a; const sn = ax.reduce((p, q) => Math.abs(q - b) < Math.abs(p - b) ? q : p); const err = Math.abs(sn - b); if (!best || err < best.err - 1 || (Math.abs(err - best.err) <= 1 && a < best.a)) best = { a, err }; } if (best) a0 = best.a; }
        for (let i = 0; i < ids.length; i++) { const b0 = 2 * ids[i].x - a0, b = ax.reduce((p, q) => Math.abs(q - b0) < Math.abs(p - b0) ? q : p);
          const nx = ids[i + 1]?.x; if (b <= a0 || Math.abs(b - b0) > 0.35 * (b0 - a0) + 2000 || (nx !== undefined && b >= nx)) { ok = false; break; } zs.push({ id: ids[i].id, x0: a0, x1: b }); a0 = b; }
        if (ok) zones = zs; } }
    // 表格自己的竖线只有外框、格子是轴线穿过表格分开的（几个编号落进同一区）：按轴线分格，写了编号的格归该编号；
    //   空格归左右最近的有编号格，但写在表格最两头那一格的编号（端跨单独定义）只管它自己那一格
    if (vx.length && ids.length >= 2 && zones.some((a, i) => zones.some((b, j) => j > i && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1000))) {
      // 分格线也可能是轴线的延长线画在标注层上（轴线从平面一直拉过表格）：穿过表头这一行、在表格范围里的这类线也当分格线
      const ext2 = segs.filter(q => Math.abs(Math.cos(q.ang)) < 0.02 && /标注|DIM/i.test(q.layer || '') && Math.min(q.a[1], q.b[1]) < y && Math.max(q.a[1], q.b[1]) > y && q.a[0] > xmin - 50 && q.a[0] <= xmax + 50).map(q => q.a[0]);
      const ax = axisXAt(y, xmin - 50, xmax + 50).concat(ext2);
      const bd = [...new Set([...vx, ...ax].map(v => Math.round(v / 10) * 10))].sort((a, b) => a - b);
      const cells = []; for (let i = 0; i + 1 < bd.length; i++) if (bd[i + 1] - bd[i] > 1000) cells.push({ x0: bd[i], x1: bd[i + 1], id: null });
      let ok = cells.length >= ids.length;
      for (const z of ids) { const c = cells.find(c => z.x > c.x0 && z.x < c.x1); if (!c || (c.id && c.id !== z.id)) { ok = false; break; } c.id = z.id; }
      if (ok) { const lab = cells.map((c, i) => c.id ? i : -1).filter(i => i >= 0), n = cells.length;
        const ext = i => !(i === 0 || i === n - 1) || lab.length === 1;
        for (let i = 0; i < n; i++) if (!cells[i].id) { let best = -1, bd2 = Infinity;
          for (const j of lab) if (ext(j) && Math.abs(j - i) < bd2) { bd2 = Math.abs(j - i); best = j; }
          if (best < 0) for (const j of lab) if (Math.abs(j - i) < bd2) { bd2 = Math.abs(j - i); best = j; }
          cells[i].fill = cells[best].id; }
        const zs = []; for (const c of cells) { const id = c.id || c.fill; const last = zs[zs.length - 1];
          if (last && last.id === id) last.x1 = c.x1; else zs.push({ id, x0: c.x0, x1: c.x1 }); }
        zones = zs; } }
    for (const z of zones) { if (!isFinite(z.x1)) z.x1 = Math.max(xR, z.x + 1000); if (!isFinite(z.x0)) z.x0 = xL; }
    // 兜底：分区还互相重叠（格子线没认全），一根檩条会被几个分区重复计——按相邻两个编号文字的中点分界，保证每段只归一个分区
    { const zz = zones.slice().sort((a, b) => (a.x0 + a.x1) - (b.x0 + b.x1));
      if (zz.some((a, i) => i && Math.min(a.x1, zz[i - 1].x1) - Math.max(a.x0, zz[i - 1].x0) > 1000) && ids.length === zones.length) {
        const lo = Math.min(...zones.map(z => z.x0)), hi = Math.max(...zones.map(z => z.x1));
        zones = ids.map((z, i) => ({ id: z.id, x0: i ? (ids[i - 1].x + z.x) / 2 : lo, x1: i + 1 < ids.length ? (z.x + ids[i + 1].x) / 2 : hi }));
        warnings.push(`「${titleOf(SF.W(t.p))?.text || ''}」檩条分区表的格子线没认全，分区边界按相邻两个编号的中点估，分区交界处的檩条规格可能差一跨，请核对`); } }
    // 分区表编号下一格写的截面是“2Z250X75X20X2.5”（两根拼）而构件表里这个编号是单根：这一区按两根拼的截面算（另起一个编号“WLT1(2Z…)”）
    for (const z of zones) { const base = specMap.get(z.id)?.[0]; if (!base?.spec || (base.spec.mult || 1) > 1) continue;
      const u = texts.find(u => u.p[1] < t.p[1] - 0.5 * t.h && u.p[1] > t.p[1] - 4 * t.h && textCenter(u)[0] > z.x0 && textCenter(u)[0] < z.x1 && /^\s*[2-4]\s*[ZC\[]/i.test(u.text || ''));
      if (!u) continue; const sp = parseSpec(u.text); if (!sp || !(sp.mult > 1) || sp.kind !== base.spec.kind || Math.abs(sp.wPerM / sp.mult - base.spec.wPerM) > 0.02 * base.spec.wPerM) continue;
      const nid = `${z.id}(${u.text.trim()})`; if (!specMap.has(nid)) specMap.set(nid, [Object.assign({}, base, { spec: sp, remark: `檩条分区表这一区写“${u.text.trim()}”（两根拼），构件表 ${z.id} 是单根 ${base.spec.text}` })]); z.id = nid; }
    // 两张表之间（伸缩缝处）留的小空当、表两头和檩条端头差的一点：小于 3 m 的空当从中间分给两边的分区，两头各放宽 1 m
    zones.sort((a, b) => a.x0 - b.x0);
    for (let k = 0; k + 1 < zones.length; k++) { const g = zones[k + 1].x0 - zones[k].x1; if (g > 0 && g <= 3000 && isFinite(g)) { const m = (zones[k].x1 + zones[k + 1].x0) / 2; zones[k].x1 = m; zones[k + 1].x0 = m; } }
    if (zones.length && isFinite(zones[0].x0)) zones[0].x0 -= 1000; if (zones.length && isFinite(zones[zones.length - 1].x1)) zones[zones.length - 1].x1 += 1000;
    // 同一分区表中“搭接长度”行（v75 改）：数字写在两跨交接的轴线两边，“450 | 800”是左边那跨右端伸 450、右边那跨左端伸 800；
    //   一跨加长多少 = 它左端的数 + 右端的数，端跨靠外那头没有数、不加；并成一格的好几跨，格子中间写“375/375”，是中间每跨两端的数。
    //   交接处一个数都没写（伸缩缝）的那头不加
    const lapHdr = texts.find(u => /搭接长度$/.test(hdrText(u.text)) && hdrText(u.text).length <= 8 && Math.abs(u.p[0] - t.p[0]) < 5 * t.h && Math.abs(u.p[1] - t.p[1]) < 12 * t.h);
    if (lapHdr) { const bz = zones.flatMap(z => [z.x0, z.x1]), js = [...new Set([...bz, ...[t.p[1], t.p[1] + 15 * t.h, t.p[1] + 40 * t.h].flatMap(yy => axisXAt(yy, xmin, xmax)).filter(x => bz.every(b => Math.abs(b - x) > 2000)) /* 紧挨分区交界的附加轴线不算 */].map(v => Math.round(v / 10) * 10))].sort((a, b) => a - b);
      const zAt = x => zones.find(z => x > z.x0 && x < z.x1), nj = x => js.reduce((p, q) => Math.abs(q - x) < Math.abs(p - x) ? q : p, js[0]), add = (z, k, v) => { if (z && v > 0) (z[k] ??= []).push(v); }; let joints = 0;
      const put = (x, a, b) => { const ed = v => zones.reduce((p, z) => { const e = Math.abs(z[v] - x); return e < 2000 && (!p || e < Math.abs(p[v] - x)) ? z : p; }, null), l = ed('x1') || zAt(x - 60), r = ed('x0') || zAt(x + 60); joints++; if (l && l === r) /* 不在分区交界（差 2 m 以内算交界） */ { add(l, 'lapA', a); add(l, 'lapB', b); } else { if (l && a) l.lapR = a; if (r && b) r.lapL = b; } };
      for (const u of texts) {
        if (Math.abs(u.p[1] - lapHdr.p[1]) > lapHdr.h * 0.8 || u === lapHdr || u.p[0] <= xmin || u.p[0] > xmax || (xR > t.p[0] ? u.p[0] <= lapHdr.p[0] : u.p[0] >= lapHdr.p[0]) || !/^[\d\s\/|｜／]+$/.test(u.text)) continue;
        const nums = (u.text.match(/\d{2,4}/g) || []).map(Number); if (!nums.length || nums.length > 2 || !js.length) continue;
        const cx = textCenter(u)[0], x = nj(cx), d = Math.abs(cx - x), lo = js.filter(v => v < cx - 1).slice(-1)[0] ?? cx - 1e4, hi = js.find(v => v > cx + 1) ?? cx + 1e4;
        if (nums.length === 2) { if (d < Math.min(5 * u.h, 0.3 * (hi - lo)) || d < 1.5 * u.h) put(x, nums[0], nums[1]); else add(zAt(cx), 'lapS', nums[0] + nums[1]); }
        else if (d < 0.36 * (hi - lo) || d < 3 * u.h) put(x, cx < x ? nums[0] : 0, cx < x ? 0 : nums[0]); else add(zAt(cx), 'lapS', nums[0]); }
      const mid = a => a.slice().sort((p, q) => p - q)[a.length >> 1];
      for (const z of zones) { const m = z.lapS ? mid(z.lapS) : z.lapA && z.lapB ? mid(z.lapA) + mid(z.lapB) : 0, ends = (z.lapL || 0) + (z.lapR || 0); if (!m && !ends) continue;
        z.lapMid = m || (z.lapL && z.lapR ? ends : 2 * ends); if (!joints) z.lapL = z.lapR = m / 2; z.lapJ = true; z.lap = m || ends; } }
    for (const z of zones) if (!z.lap) { const q = zones.filter(q => q.id === z.id && q.lap).sort((a, b) => b.lap - a.lap)[0]; if (q && !lapHdr) z.lap = q.lap; }
    if (cloud) for (const z of zones) { const c = cloud.alt.filter(u => u.x > z.x0 && u.x < z.x1); if (c.length) z.alt = c[0].id; }
    strips.push({ cloud: cloud?.box || null, sheet: sheetOf(SF.W(t.p)), y: t.p[1], title: titleOf(SF.W(t.p)), zones, x0: Math.min(...zones.map(z => z.x0)), x1: Math.max(...zones.map(z => z.x1)), th: SF.th });
    })(SF.texts, SF.segs, SF.axisXAt);
  }
  // 局部坐标下的“水平线”：线的方向和分区表方向一致（转 90° 的表管竖线）
  const stripThs = [...new Set(strips.map(z => z.th || 0))];
  const runFrame = r => { if (r.isArc) return null; for (const th of stripThs) if (Math.abs(Math.sin(r.ang - th)) < 0.03) return stripFrame(th); return null; };
  // 分区表画在平面图下方的空处、不在任何视图分区里（没有图名）：按和它左右对齐、最近的檩条线所在的视图定图名，
  //   这样同一张平面里离表超过 120 m 的那几排檩条也归这张表管（广州2 屋面最上面 12 排檩条原来没按分区表算）
  for (const st of strips) { if (st.title) continue; const cnt = new Map();
    const SF = stripFrame(st.th || 0);
    for (const r of runs) { if (r.isArc || Math.abs(Math.sin(r.ang - SF.th)) > 0.03 || !/檩/.test(r.layer) || !r.viewTitle) continue; if (sheetOf(r.pt(r.t0)) !== st.sheet) continue; const A = SF.L(r.pt(r.t0)), B = SF.L(r.pt(r.t1));
      const lo = Math.max(Math.min(A[0], B[0]), st.x0), hi = Math.min(Math.max(A[0], B[0]), st.x1); if (hi - lo < 0.5 * (st.x1 - st.x0) || Math.abs(A[1] - st.y) > 120000) continue; cnt.set(r.viewTitle, (cnt.get(r.viewTitle) || 0) + 1); }
    const b = [...cnt].sort((x, y) => y[1] - x[1]); if (b.length && b[0][1] >= 3 && (b.length === 1 || b[0][1] >= 3 * b[1][1])) st.title = b[0][0]; }
  // 6.6) “编号 + 轴线范围”标注（如 LT1 下方写“1-2轴/8-9轴”）：该视图里主方向的无编号檩条按轴线区段归属
  const rangeStrips = [], elevZones = [];
  {
    const RNG = /^(\d{1,2})\s*[-~～]\s*(\d{1,2})\s*(轴)?\s*[\/、,，]?$/;
    const cand = labels.filter(l => !l.colPlan && Math.abs(Math.sin(l.t.rot)) < 0.05);
    const toks = texts.filter(u => RNG.test(u.text.trim()));
    const byLabel = new Map();
    for (const u of toks) {
      const near = cand.filter(l => l.sheet === sheetOf(u.p) && l.t.p[1] - u.p[1] > 0.5 * l.t.h && l.t.p[1] - u.p[1] < 3 * l.t.h && Math.abs(u.p[0] - l.t.p[0]) < 3 * l.t.h)
        .sort((a, b) => Math.abs(u.p[0] - a.t.p[0]) - Math.abs(u.p[0] - b.t.p[0]));
      if (!near.length) continue;
      const m = u.text.trim().match(RNG); const l = near[0];
      (byLabel.get(l) || byLabel.set(l, []).get(l)).push([+m[1], +m[2]]);
    }
    for (const [l, rs] of byLabel) {
      const tt = titleOf(l.t.p); if (!tt) continue; const isElev = /立面|墙面|剖面/.test(tt.text);
      // 轴号圆圈里的数字 → 轴线位置（同一视图内）
      const nums = texts.filter(u => /^\d{1,2}$/.test(u.text.trim()) && sheetOf(u.p) === l.sheet && Math.abs(u.p[0] - tt.p[0]) < 80000 && titleOf(u.p) === tt);
      const hc = new Map(); for (const u of nums) { const k = Math.round(u.h / 20); hc.set(k, (hc.get(k) || 0) + 1); }
      const hMode = ([...hc].sort((a, b) => b[1] - a[1])[0]?.[0] || 0) * 20; // 轴号圆圈里的数字字高一致
      const axPos = n => { const xs = nums.filter(u => u.text.trim() === String(n) && Math.abs(u.h - hMode) <= 0.15 * hMode + 20).map(u => textCenter(u));
        return xs.length >= 1 ? xs : null; };
      const zones = [];
      for (const [a, b] of rs) {
        const A = axPos(a), B = axPos(b); if (!A || !B) continue;
        const med = arr => arr.slice().sort((p, q) => p - q)[arr.length >> 1];
        const ax = med(A.map(p => p[0])), bx = med(B.map(p => p[0])), ay = med(A.map(p => p[1])), by = med(B.map(p => p[1]));
        const horiz = Math.abs(bx - ax) >= Math.abs(by - ay); // 数字轴沿 x 排列 → 檩条水平
        const lo = horiz ? Math.min(ax, bx) : Math.min(ay, by), hi = horiz ? Math.max(ax, bx) : Math.max(ay, by);
        const axes = [...new Set(nums.filter(u => Math.abs(u.h - hMode) <= 0.15 * hMode + 20).map(u => Math.round(textCenter(u)[horiz ? 0 : 1])))].sort((p, q) => p - q);
        zones.push({ id: l.id, lo, hi, horiz, axes, bays: Math.max(1, Math.abs(b - a)), lap: 0 });
      }
      if (zones.length) (isElev ? elevZones : rangeStrips).push({ title: tt, zones, label: l });
    }
  }
  const domLayer = new Map(); // 视图 → 无编号水平/竖直线最多的图层（视为檩条层）
  const rangeSplit = (r, tt) => {
    if (r.isArc || !tt) return null;
    const st = rangeStrips.filter(z => z.title === tt); if (!st.length) return null;
    const zs = st.flatMap(z => z.zones); const horiz = zs[0].horiz;
    const ok = horiz ? Math.abs(Math.sin(r.ang)) < 0.03 : Math.abs(Math.cos(r.ang)) < 0.03; if (!ok) return null;
    const key = tt.p.join(',') + horiz;
    if (!domLayer.has(key)) {
      const cnt = new Map();
      for (const q of runs) { if (q.labels.length || q.isArc) continue; if ((q.viewTitle || titleOf(q.pt((q.t0 + q.t1) / 2))) !== tt) continue;
        const ok2 = horiz ? Math.abs(Math.sin(q.ang)) < 0.03 : Math.abs(Math.cos(q.ang)) < 0.03; if (ok2) cnt.set(q.layer, (cnt.get(q.layer) || 0) + q.len); }
      domLayer.set(key, [...cnt].sort((a, b) => b[1] - a[1])[0]?.[0]);
    }
    if (r.layer !== domLayer.get(key)) return null;
    const c = horiz ? 0 : 1, out = []; let used = 0;
    for (const z of zs) {
      let L = 0; for (const v of r.iv) { const p = r.pt(v[0])[c], q = r.pt(v[1])[c]; const lo = Math.max(Math.min(p, q), z.lo), hi = Math.min(Math.max(p, q), z.hi); if (hi > lo) L += hi - lo; }
      if (L > 200) { used += L; const A = r.pt(r.t0); const p0 = horiz ? [z.lo, A[1]] : [A[0], z.lo], p1 = horiz ? [z.hi, A[1]] : [A[0], z.hi];
        out.push({ id: z.id, len: L, lap: 0, bays: Math.max(1, Math.round(z.bays * L / (z.hi - z.lo))), p0, p1 }); }
    }
    if (!out.length) return null;
    if (r.len - used > 1000) out.push({ id: null, len: r.len - used });
    return out;
  };
  // 一张平面图上下各有一张分区表（如主体一张、凸出的翼楼一张，长短不同）：一排檩条归“覆盖它最多”的那张表，覆盖差不多时取离得近的
  //   分区表管它所在的整张平面图（大厂房进深 140 多米，表在图上方，下半部的檩条离表超过 120 m 也归这张表）；不在同一视图的才按 120 m 以内找
  //   “覆盖”按表里真有编号的格子算：翼楼那张表常常中间空着一大段（那几跨没有翼楼），主体的檩条不能归给它，不然空着的那几跨就漏了（广州3 漏过 13 跨 × 28 排）
  const zcov = (z, xa, xb) => { const iv = (z.zones || []).map(q => [Math.max(xa, q.x0), Math.min(xb, q.x1)]).filter(q => q[1] > q[0]).sort((a, b) => a[0] - b[0]); let c = 0, e = -Infinity; for (const [a, b] of iv) { if (b <= e) continue; c += b - Math.max(a, e); e = b; } return c; };
  const pickStrip = (sh, xa, xb, y, tt, th = 0) => { const L = Math.max(1, xb - xa);
    const c = strips.filter(z => (z.th || 0) === th && z.sheet === sh && z.x0 < xb && z.x1 > xa && (Math.abs(z.y - y) <= 120000 || (tt && z.title === tt))).map(z => ({ z, cov: zcov(z, xa, xb) / L, d: Math.abs(z.y - y) }));
    if (!c.length) return null; const best = Math.max(...c.map(o => o.cov));
    return c.filter(o => o.cov >= best - 0.05).sort((a, b) => a.d - b.d)[0].z; };
  // 跨数按轴线数：两套轴网叠在一起（另一张图的轴网错开几百毫米套在同一处）或伸缩缝双轴线，挨着不到 2 m 的几根轴线只算一根
  const nAxes = xs => { const s = xs.slice().sort((a, b) => a - b); let n = 0, last = -Infinity; for (const x of s) { if (x - last > 2000) n++; last = x; } return n; };
  // 云线框里的那几排：分区在云线框的左右边切开，框里按表里“云线内檩条”的编号
  const zonesAt = (st, y) => { const bs = (st.cloud || []).filter(b => y > b.y0 && y < b.y1); if (!bs.length) return st.zones; let zs = st.zones;
    for (const b of bs) zs = zs.flatMap(z => { if (!z.alt || z.alt === z.id) return [z]; const lo = Math.max(z.x0, b.x0 - 1500), hi = Math.min(z.x1, b.x1 + 1500); if (hi - lo < 1500) return [z];
      return [lo - z.x0 > 1500 ? { ...z, x1: lo } : null, { ...z, id: z.alt, alt: null, x0: lo - z.x0 > 1500 ? lo : z.x0, x1: z.x1 - hi > 1500 ? hi : z.x1 }, z.x1 - hi > 1500 ? { ...z, x0: hi } : null].filter(Boolean); });
    return zs; };
  // 构件表里有 H 型屋面檩条（如 HLT1 H280x200x6x8）、平面上却一处都没标：天窗/通风器洞口两边通常各加一根 H 型檩条。
  //   平面上能对上的画法：洞口边（一侧隔着 1.8 倍以上檩距没有檩条）那根，紧挨着（不到半个檩距）另一根普通檩条 → 就是它（推算）
  const openEdge = (() => { const out = new Map(); if (!strips.length) return out;
    const nT = id => texts.reduce((n, t) => n + ((t.text || '').trim() === id ? 1 : 0), 0);
    const hs = []; for (const [id, arr] of specMap) for (const s of arr) if (s.spec?.kind === 'H' && /檩/.test(s.name || '') && !/墙/.test(s.name || '') && nT(id) <= 1) { hs.push({ id, sheet: s.sheet }); break; } if (!hs.length) return out;
    for (const st of strips) { if (!st.title) continue; const h = hs.filter(q => q.sheet === st.sheet); if (h.length !== 1) continue; const SF = stripFrame(st.th || 0);
      const L = []; for (const r of runs) { if (r.isArc || !/檩/.test(r.layer) || rodLayer(r.layer) || Math.abs(Math.sin(r.ang - SF.th)) > 0.03 || r.viewTitle !== st.title) continue; const A = SF.L(r.pt(r.t0)), B = SF.L(r.pt(r.t1)); if (Math.abs(B[0] - A[0]) > 5000) L.push({ r, y: A[1], a: Math.min(A[0], B[0]), b: Math.max(A[0], B[0]) }); }
      if (L.length < 10) continue; const gp = [];
      for (const q of L) { const m = (q.a + q.b) / 2; let up = Infinity, dn = Infinity; for (const o of L) { if (o.a > m || o.b < m) continue; const d = o.y - q.y; if (d > 50 && d < up) up = d; if (d < -50 && -d < dn) dn = -d; } q.up = up; q.dn = dn; if (up < 1e6) gp.push(up); }
      gp.sort((x, y) => x - y); const med = gp[gp.length >> 1]; if (!(med > 500)) continue;
      for (const q of L) { const s = Math.min(q.up, q.dn), g = Math.max(q.up, q.dn); if (s < 0.5 * med && g > 1.8 * med && g < 15000) out.set(q.r, h[0].id); } }
    return out; })();
  // “此跨未注明檩条均为：WLT5”（见 5.1）：按轴线把这一排线切成一跨一段，每跨用写在这一跨上的那句说明；挨着的同编号几跨并成一段。
  //   搭接长度取檩条分区表里同一编号写得最多的那种，没有就按系数估
  const bayZones = r => { const cl = bayOwn.get(r); if (!cl) return null; const F = stripFrame(cl.th), A = F.L(r.pt(r.t0)), B = F.L(r.pt(r.t1)), xa = Math.min(A[0], B[0]), xb = Math.max(A[0], B[0]), y = A[1];
    if (!cl.bays) { const ax = []; for (const x of F.axisXAt(y, xa + 1500, xb - 1500).sort((p, q) => p - q)) if (!ax.length || x - ax[ax.length - 1] > 1500) ax.push(x);
      const ns = cl.notes.map(n => ({ x: F.L(n.at)[0], id: n.id })).sort((p, q) => p.x - q.x), bd = [xa, ...ax, xb]; cl.bays = [];
      for (let i = 0; i + 1 < bd.length; i++) { const m = (bd[i] + bd[i + 1]) / 2, own = ns.filter(n => n.x >= bd[i] - 300 && n.x < bd[i + 1] - 300)[0];
        const q = own || ns.slice().sort((p, o) => Math.abs(p.x - m) - Math.abs(o.x - m))[0]; cl.bays.push({ x0: bd[i], x1: bd[i + 1], id: q.id, own: !!own }); }
      // 没写说明、又比一般一跨窄很多的一小段：是中间多画的一根附加轴线，不是一跨，并到旁边较窄的那一跨里
      { const wd = cl.bays.map(b => b.x1 - b.x0).sort((p, q) => p - q), med = wd[wd.length >> 1]; for (let i = 0; i < cl.bays.length; i++) { const b = cl.bays[i]; if (b.own) continue; const wb = b.x1 - b.x0, L = cl.bays[i - 1], R = cl.bays[i + 1], q = !L ? R : !R ? L : L.x1 - L.x0 <= R.x1 - R.x0 ? L : R;
        // 说明写在窄的那半边、宽的半边没写（淮安15 右雨篷：7750 一跨被附加轴线切成 2250 + 5500）也一样：两半合起来正好是一跨的宽度
        const half = q && wb > 0.6 * med && q.x1 - q.x0 <= 0.6 * med && Math.abs(q.x1 - q.x0 + wb - med) <= 0.15 * med;
        if (!q || wb > 0.6 * med && !half || Math.max(q.x1, b.x1) - Math.min(q.x0, b.x0) > 1.3 * med) continue; q.x0 = Math.min(q.x0, b.x0); q.x1 = Math.max(q.x1, b.x1); cl.bays.splice(i--, 1); } }
      const miss = cl.bays.filter(b => !b.own).length; if (miss) warnings.push(`檩条按“${cl.notes[0].t.text.trim()}”这类一跨一句的说明取规格：有 ${miss} 跨没写说明，按挨着的那一跨取，请核对`);
      const zs = []; for (const b of cl.bays) { const l = zs[zs.length - 1]; if (l && l.id === b.id) { l.x1 = b.x1; l.n++; } else zs.push({ x0: b.x0, x1: b.x1, id: b.id, n: 1 }); }
      for (const z of zs) { const lp = new Map(); for (const q of strips.filter(q => q.sheet === cl.notes[0].sh).flatMap(q => q.zones)) if (q.id === z.id && q.lap) lp.set(q.lap, (lp.get(q.lap) || 0) + 1); z.lap = [...lp].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] || 0; } cl.zones = zs; }
    return cl.zones.map(z => ({ id: z.id, len: z.x1 - z.x0, x0: z.x0, x1: z.x1, lap: z.lap, bays: z.n, F, y, xa, xb, note: cl.notes[0].t.text.trim().replace(/[:：].*$/, ''), canopy: cl.canopy })); };
  // 分区表这一格里平均每跨加多长：两头按各自写的数，中间几跨按中间的数
  const lapPer = (z, n) => z.lapJ ? Math.round(((z.lapL || 0) + (z.lapR || 0) + (n - 1) * z.lapMid) / n) : z.lap || 0;
  const zoneSplit = r => { // 水平构件线按分区表切分
    if (r.isArc || !/檩/.test(r.layer) || rodLayer(r.layer)) return null; // “檩间支撑”层是拉条，不是檩条
    const bz = bayZones(r); if (bz) return bz;
    const SF = runFrame(r); if (!SF) return null;
    const A = SF.L(r.pt(r.t0)), B = SF.L(r.pt(r.t1)), sh = sheetOf(r.pt(r.t0)), xa = Math.min(A[0], B[0]), xb = Math.max(A[0], B[0]);
    const st = pickStrip(sh, xa, xb, A[1], r.viewTitle || titleOf(r.pt((r.t0 + r.t1) / 2)), SF.th);
    if (!st) return null;
    const out = [];
    for (const z of zonesAt(st, A[1])) {
      let L = 0; for (const v of r.iv) { const p = SF.L(r.pt(v[0]))[0], q = SF.L(r.pt(v[1]))[0]; const lo = Math.max(Math.min(p, q), z.x0), hi = Math.min(Math.max(p, q), z.x1); if (hi > lo) L += hi - lo; }
      if (L > 200) { const xa2 = Math.max(xa, z.x0), xb2 = Math.min(xb, z.x1); const inner = nAxes(SF.axisXAt(A[1], xa2 + 1500, xb2 - 1500)); out.push({ id: z.id, len: L, x0: xa2, x1: xb2, lap: lapPer(z, inner + 1), bays: inner + 1, F: SF, y: A[1], xa, xb }); }
    }
    { const e = openEdge.get(r); if (e) for (const z of out) { z.id = e; z.lap = 0; z.edge = true; } }
    return out.length ? out : null;
  };

  // 6.7) 有檩条分区表的屋面：檩条线常常整排通长画，只在个别跨写了编号（表上注“图中特殊注明者除外”）——编号只管它所在的那一跨，
  //      同一排里没写编号的跨仍按分区表定规格（否则一个编号会把整排几十跨都算成它）
  const zoneBack = [];
  for (const p of pieces) {
    const r = p.run; if (!r || r.isArc || !p.label || !/檩/.test(r.layer) || rodLayer(r.layer) || !p.p0 || !p.p1) continue;
    const bz = bayZones(r), SF = bz ? bz[0].F : runFrame(r); if (!SF) continue; const P0 = SF.L(p.p0), P1 = SF.L(p.p1);
    const y = P0[1], xa = Math.min(P0[0], P1[0]), xb = Math.max(P0[0], P1[0]); if (xb - xa < 1000) continue;
    const sh = sheetOf(p.p0); const st = bz ? { zones: bz } : pickStrip(sh, xa, xb, y, p.title, SF.th);
    if (!st) continue; const oe = openEdge.get(r); if (oe) p.id = oe; // 洞口边的 H 型檩条：旁边那根普通檩条的编号引线碰到了它，不算它的编号
    const ax = SF.axisXAt(y, xa - 1, xb + 1).sort((a, b) => a - b); if (!ax.length) continue;
    const lx = SF.L(p.label.at || p.label.c)[0]; let lo = Math.max(xa, ...ax.filter(x => x <= lx)), hi = Math.min(xb, ...ax.filter(x => x > lx));
    if (!(hi - lo > 500)) continue;
    // 端头伸出最后一根轴线的一小段（不到半跨）仍归这一跨
    if (lo - xa < 0.5 * (hi - lo) && !ax.some(x => x < lo - 1)) lo = xa; if (xb - hi < 0.5 * (hi - lo) && !ax.some(x => x > hi + 1)) hi = xb;
    if (lo <= xa + 500 && hi >= xb - 500) continue;
    // 这根线在 [a,b] 范围内实际有线的长度（扣掉断开处）
    const covered = (a, b) => { let L = 0; for (const v of r.iv) { const P = SF.L(r.pt(v[0]))[0], Q = SF.L(r.pt(v[1]))[0]; const l2 = Math.max(Math.min(P, Q), a), h2 = Math.min(Math.max(P, Q), b); if (h2 > l2) L += h2 - l2; } return L; };
    const keep = covered(lo, hi), all = covered(xa, xb); if (all <= 0) continue; const f = keep / all;
    for (const [a, b] of [[xa, lo], [hi, xb]]) { if (b - a < 1) continue;
      for (const z of zonesAt(st, y)) { const a2 = Math.max(a, z.x0), b2 = Math.min(b, z.x1); if (b2 - a2 < 1) continue; const L = covered(a2, b2); if (L < 200) continue;
        const inner = nAxes(SF.axisXAt(y, a2 + 1500, b2 - 1500));
        zoneBack.push({ len: L, layer: r.layer, sheet: sh, title: p.title, def: null, inferId: oe || z.id, zone: true, edge: !!oe, lap: oe ? 0 : lapPer(z, inner + 1), bays: inner + 1, bayNote: z.note, canopy: !!z.canopy, p0: SF.W([a2, y]), p1: SF.W([b2, y]) }); } }
    p.len *= f; if (p.axisLen) p.axisLen *= f; if (p.clearLen) p.clearLen *= f;
    const dir = P1[0] >= P0[0]; p.p0 = SF.W([dir ? lo : hi, y]); p.p1 = SF.W([dir ? hi : lo, y]); p.zoneCut = true;
  }
  // 7) 未标注构件线（可能是“未注明”构件）
  // 与已标注构件线重合（同一直线、另一图层，如梁线下面叠的点划线）的无编号线：是重复画法，不再当“未注明”构件
  const markedRuns=runs.filter(q=>!q.isArc&&q.labels.length);
  const runsByLayer=new Map();
  for(const q of markedRuns)(runsByLayer.get(q.layer)||runsByLayer.set(q.layer,[]).get(q.layer)).push(q);
  const dupOfLabeled = r => !r.isArc && markedRuns.some(q => q !== r && !q.isArc && q.labels.length && q.layer !== r.layer && Math.abs(q.ang - r.ang) < 0.003 && Math.abs(q.rho - r.rho) < 60 &&
    Math.min(q.t1, r.t1) - Math.max(q.t0, r.t0) > 0.5 * Math.min(r.len, q.len));
  // 只因“构件表里有拉条”才读进来的拉条层线：图层名只是候选，还要真的连着檩条——直拉条穿过（或两端搭在）至少两根檩条/墙梁，斜拉条两端各搭一根；
  //   连不上檩条的线（同层画的水平支撑、系杆、辅助线）不当拉条
  const purRuns = tieSet.size ? runs.filter(q => !q.isArc && PUR_LY.test(q.layer) && !rodLayer(q.layer) && !tieSet.has(q.layer)) : [];
  const hitsPur = r => { let n = 0; const tol = 60;
    for (const q of purRuns) { const den = r.u[0] * q.u[1] - r.u[1] * q.u[0]; if (Math.abs(den) < 0.2) continue; // 近乎平行的不算相交
      const A = r.pt(r.t0), B = q.pt(q.t0), dx = B[0] - A[0], dy = B[1] - A[1];
      const tr = (dx * q.u[1] - dy * q.u[0]) / den, tq = (dx * r.u[1] - dy * r.u[0]) / den; // A + tr·r.u = B + tq·q.u
      if (tr < -tol || tr > r.t1 - r.t0 + tol || tq < -tol || tq > q.t1 - q.t0 + tol) continue;
      if (++n >= 2) return true; }
    return false; };
  const tieOk = r => !tieSet.has(r.layer) || hitsPur(r);
  // 洞口图层（HOLE_PM 这类，墙面开洞/门窗洞的轮廓线）、图名下划线图层上没编号的线不是构件，不按“未注明”规格计（窗柱、窗梁另有自己的线）
  const notMemberLy = l => /HOLE|洞口|图名/i.test(l || '');
  const viewExtM = new Map(); const viewExt = t => { const k = t.p[0] + ',' + t.p[1]; if (viewExtM.has(k)) return viewExtM.get(k); let m = 0;
    for (const q of runs) { if (!q.labels.length) continue; const vt = q.viewTitle || titleOf(q.pt((q.t0 + q.t1) / 2)); if (!vt || !vt.p || vt.p[0] !== t.p[0] || vt.p[1] !== t.p[1]) continue;
      m = Math.max(m, dist(q.pt(q.t0), t.p), dist(q.pt(q.t1), t.p)); }
    viewExtM.set(k, m || Infinity); return m || Infinity; };
  // 系杆层上一排排挨得很近（间距 ≤2.5 m、≥4 根、等长平行）又都没编号的线：系杆是一跨一根沿柱列布置的，这种成束的线是画在系杆层上的
  //   雨篷檩条（屋面平面里顺手画出的雨篷）；另有雨篷檩条布置图时，雨篷檩条在那张图算，这里不再按系杆推断编号，免得重复
  const canopyPurPlan = titles.some(t => /雨[蓬篷棚]/.test(t.text) && /檩条/.test(t.text));
  const tieBundle = new Set(); let canopyBundleId = null;
  if (canopyPurPlan) { const cand = runs.filter(r => !r.labels.length && !r.isArc && /系杆|XG/i.test(r.layer) && r.len >= 3000);
    const byK = new Map(); for (const r of cand) { const k = r.layer + '|' + (r.viewTitle?.text || '') + '|' + Math.round(((r.ang % Math.PI) + Math.PI) % Math.PI * 20); (byK.get(k) || byK.set(k, []).get(k)).push(r); }
    const ov = (a, b) => Math.min(a.t1, b.t1) - Math.max(a.t0, b.t0) > 0.5 * Math.min(a.len, b.len);
    for (const list of byK.values()) for (const r of list) {
      const rs = [...new Set(list.filter(q => ov(r, q) && Math.abs(q.rho - r.rho) <= 10000).map(q => Math.round(q.rho / 50) * 50))].sort((x, y) => x - y);
      const i0 = rs.indexOf(Math.round(r.rho / 50) * 50); if (i0 < 0) continue; let lo = i0, hi = i0;
      while (lo > 0 && rs[lo] - rs[lo - 1] >= 300 && rs[lo] - rs[lo - 1] <= 2500) lo--;
      while (hi + 1 < rs.length && rs[hi + 1] - rs[hi] >= 300 && rs[hi + 1] - rs[hi] <= 2500) hi++;
      if (hi - lo + 1 >= 4) tieBundle.add(r); }
    // 编号取雨篷檩条分区表里管得最长的那一区（一般跨的标准檩条）
    const cz = strips.filter(st => /雨[蓬篷棚]/.test(st.title?.text || '')).flatMap(st => st.zones).filter(z => specMap.has(z.id)).sort((a, b) => (b.x1 - b.x0) - (a.x1 - a.x0))[0];
    canopyBundleId = cz ? cz.id : null;
    if (tieBundle.size) { const tt = [...new Set([...tieBundle].map(r => r.viewTitle?.text).filter(Boolean))];
      warnings.push(`「${tt.join('、')}」系杆图层上有 ${tieBundle.size} 段没编号、间距不到 2.5 m 成束平行的线：系杆是一跨一根沿柱列布置的，这种成束的线是平面里画出的雨篷檩条，不按系杆算；${canopyBundleId ? `按雨篷檩条布置图的标准檩条 ${canopyBundleId} 计入（推算）。平面图上画了就按平面算；和雨篷檩条布置图是否同一处拿不准时按量多的计（两处都算）` : '图上没找到雨篷檩条编号，没计入，请补规格'}`); } }
  // 逐跨写的“未注明的檩条均为WLT1 / WLT2 / WLT2 … / WLT1”：几句话排成一排、每跨一句，各管自己那一跨。
  //   沿 x 排成一排的管横着走的檩条，沿 y 排成一列的管竖着走的檩条（如雨篷檩条垂直于主屋面檩条，说明竖着写在雨篷外侧）；跨与跨的分界取两句话之间的轴线，没有轴线取正中
  const bandNotes = []; { const ns = defaults.filter(d => d.id && !d.legend && !d.leg && !d.under && d.h && /檩/.test(d.what || '')).map(d => { const t = texts.find(t => t.p === d.p), c = t ? textCenter(t) : d.p; return { d, c }; });
    const axL = segs.filter(q => /轴|AXIS|DOTE/i.test(q.layer) && q.L >= 5000);
    for (const i of [0, 1]) { const left = new Set(ns); // i=0 沿 x 排
      for (const n0 of ns) { if (!left.has(n0)) continue; const g = [...left].filter(n => n.d.sheet === n0.d.sheet && n.d.what === n0.d.what && Math.abs(n.c[1 - i] - n0.c[1 - i]) <= 1.5 * n0.d.h).sort((a, b) => a.c[i] - b.c[i]);
        const gap = g.slice(1).map((n, j) => n.c[i] - g[j].c[i]); if (g.length < 3 || Math.min(...gap) < 3000) continue; g.forEach(n => left.delete(n));
        const cut = gap.map((w, j) => { const m = (g[j].c[i] + g[j + 1].c[i]) / 2, xs = axL.filter(q => Math.abs(q.a[i] - q.b[i]) < 5 && Math.abs(q.a[i] - m) < 0.45 * w).map(q => q.a[i]).sort((a, b) => Math.abs(a - m) - Math.abs(b - m)); return xs.length ? xs[0] : m; });
        const w0 = gap[0], w1 = gap[gap.length - 1]; bandNotes.push({ i, sheet: n0.d.sheet, at: n0.c[1 - i], notes: g.map(n => n.d), cut, lo: g[0].c[i] - 0.75 * w0, hi: g[g.length - 1].c[i] + 0.75 * w1 }); } }
    for (const b of bandNotes) b.multi = new Set(b.notes.map(d => d.id)).size > 1 || bandNotes.length > 1; }
  const bandSplit = r => { if (r.isArc) return null; const i = Math.abs(Math.sin(r.ang)) < 0.03 ? 0 : Math.abs(Math.cos(r.ang)) < 0.03 ? 1 : -1; if (i < 0) return null; const A = r.pt(r.t0), B = r.pt(r.t1), lo = Math.min(A[i], B[i]), hi = Math.max(A[i], B[i]), sh = sheetOf(r.pt((r.t0 + r.t1) / 2));
    const b = bandNotes.filter(b => b.multi && b.i === i && b.sheet === sh && dfMatch(b.notes[0], r.layer) && lo >= b.lo && hi <= b.hi).sort((p, q) => Math.abs(p.at - A[1 - i]) - Math.abs(q.at - A[1 - i]))[0]; if (!b) return null;
    const e = [-Infinity, ...b.cut, Infinity], k = r.len / Math.max(1, hi - lo), out = []; for (let j = 0; j < b.notes.length; j++) { const u = Math.max(lo, e[j]), v = Math.min(hi, e[j + 1]); if (v - u < 300) continue; const at = u0 => i ? [A[0] + (B[0] - A[0]) * (u0 - A[1]) / ((B[1] - A[1]) || 1), u0] : [u0, A[1] + (B[1] - A[1]) * (u0 - A[0]) / ((B[0] - A[0]) || 1)]; out.push({ d: b.notes[j], len: (v - u) * k, p0: at(u), p1: at(v) }); }
    if (out.length) out.band = b; return out.length ? out : null; };
  // 一根檩条线通长画过好几跨，编号却隔几跨重复写（如只在 C-D、K-L 两跨写 YWLT2）：说明这张图的编号是一跨一写、只管写着的那一跨，别的跨按那一跨自己的“未注明的檩条均为××”
  const noteBack = [], noteBay = []; { const byRun = new Map(); for (const p of pieces) if (p.run && p.label?.t && !p.how && PUR_LY.test(p.layer || '')) (byRun.get(p.run) || byRun.set(p.run, []).get(p.run)).push(p);
    const cand = []; for (const [r, ps] of byRun) { const bs = bandSplit(r); if (!bs || bs.length < 2) continue; const i = bs.band.i, inBay = (b, p) => { const c = textCenter(p.label.t)[i]; return c >= Math.min(b.p0[i], b.p1[i]) && c < Math.max(b.p0[i], b.p1[i]); };
      const at = bs.map(b => ps.filter(p => inBay(b, p))); if (at.flat().length !== ps.length || at.some(g => g.length > 1)) continue; cand.push({ r, ps, bs, at }); }
    const rep = new Set(cand.filter(c => new Set(c.ps.map(p => p.id)).size < c.ps.length).map(c => c.bs.band));
    for (const { r, ps, bs, at } of cand) { if (!rep.has(bs.band) || !bs.some((b, j) => !at[j].length && b.d.id !== ps[0].id)) continue;
      for (const p of ps) pieces.splice(pieces.indexOf(p), 1);
      const p = ps[0]; bs.forEach((b, j) => { if (at[j].length) pieces.push({ ...at[j][0], len: b.len, axisLen: b.len, clearLen: b.len, a: undefined, b: undefined, p0: b.p0, p1: b.p1 }); else noteBack.push({ len: b.len, layer: r.layer, sheet: p.sheet, title: p.title, def: b.d, inferId: b.d.id, explicit: true, bandNote: true, p0: b.p0, p1: b.p1 }); });
      noteBay.push({ id: p.id, title: p.title?.text || '', n: at.filter(g => g.length).length, of: bs.length }); } }
  const noView = new Map(), hvView = new Map();
  const unlabeled = zoneBack.concat(bayBack, noteBack, runs.filter(r => !r.labels.length && !notMemberLy(r.layer) && tieOk(r) && (r.len >= 1000 || (r.sty && r.len >= 300 && legendSty.has(r.layer + '|' + r.sty))) && !(r.viewTitle || titleOf(r.pt((r.t0 + r.t1) / 2)))?.detail && !dupOfLabeled(r)).flatMap(r => {
    const zs = zoneSplit(r);
    let zExtra = [], zCov = 0, zRem = null;
    if (zs) { const tt = r.viewTitle || titleOf(r.pt(r.t0)); const SF = zs[0].F, y = zs[0].y, W = SF.W;
      zExtra = zs.map(z => ({ len: z.len, layer: r.layer, sheet: sheetOf(r.pt(r.t0)), title: tt, def: null, inferId: z.id, zone: true, edge: !!z.edge, lap: z.lap, bays: z.bays, bayNote: z.note, canopy: !!z.canopy, p0: W([z.x0, y]), p1: W([z.x1, y]) }));
      zCov = zs.reduce((a, z) => a + z.len, 0);
      // 剩下没被分区表管到的部分只在一头时，记下它的真实位置（后面的范围引线、立面引线按位置切分时要用，不能按整根线的长度比例摊）
      { const xa = zs[0].xa, xb = zs[0].xb, zlo = Math.min(...zs.map(z => z.x0)), zhi = Math.max(...zs.map(z => z.x1));
        if (zhi - zlo > 0) { const lft = zlo - xa, rgt = xb - zhi; if (rgt > 200 && lft < 200) zRem = [W([zhi, y]), W([xb, y])]; else if (lft > 200 && rgt < 200) zRem = [W([xa, y]), W([zlo, y])]; } }
      // 分区表只管到这根线的一部分时，剩下的部分照常按“未注明”说明/相邻编号处理，不能丢
      if (r.len - zCov < 1000) return zExtra; }
    const mid = r.pt((r.t0 + r.t1) / 2); const sh = sheetOf(mid); const tt = r.viewTitle || titleOf(mid);
    const rz = zs ? null : rangeSplit(r, tt);
    let extra = zExtra, remLen = r.len - zCov;
    if (rz) { extra = rz.filter(z => z.id).map(z => ({ len: z.len, layer: r.layer, sheet: sh, title: tt, def: null, inferId: z.id, zone: true, lap: 0, bays: z.bays, p0: z.p0, p1: z.p1 }));
      const rem = rz.find(z => !z.id); if (!rem) return extra; remLen = rem.len; }
    // 图例样线按线型/颜色区分同一图层上的构件（实线=撑杆CG、虚线=拉条LT）：线型对上的图例优先，线型对不上的图例不用
    const styDf = r.sty ? defaults.filter(d => d.sample && d.sheet === sh && sh >= 0 && d.sample.layer === r.layer && d.sample.sty === r.sty).sort((a, b) => dist(a.p, mid) - dist(b.p, mid))[0] : null;
    const styBad = d => r.sty && d.sample && d.sample.layer === r.layer && d.sample.sty !== r.sty;
    // 图注只管自己那个视图；视图范围按这个视图里已标编号的构件线离图名最远的距离的 2 倍算，超出范围的线（如别处节点详图里的梁翼缘线）不用这条图注
    const othView = d => !!(d.under && ((tt && tt.p && (d.under.p[0] !== tt.p[0] || d.under.p[1] !== tt.p[1])) || dist(mid, d.under.p) > 2 * viewExt(d.under)));
    // 本视图另写了“门窗洞口竖档和横档均为CZ1”的：竖着画的、两头都顶在竖档上的短横线是洞口四周的竖档横档，用那一条；其余檩条用一般那一条
    const hasOpen = defaults.some(d => d.opening && d.sheet === sh && !othView(d)), vt = q => Math.abs(Math.cos(q.ang)) < 0.03, isOpen = hasOpen && !r.isArc && (vt(r) || (() => { const A = r.pt(r.t0), B = r.pt(r.t1); return r.len <= 9000 && Math.abs(Math.sin(r.ang)) < 0.03 &&
      [A, B].every(e => (runsByLayer.get(r.layer) || []).some(q => { if (q === r || q.isArc || !vt(q)) return false; const C = q.pt(q.t0), D = q.pt(q.t1); return Math.abs(C[0] - e[0]) <= 150 && e[1] >= Math.min(C[1], D[1]) - 150 && e[1] <= Math.max(C[1], D[1]) + 150; })); })()), opOk = d => !hasOpen || !!d.opening === isOpen;
    const df = styDf || defaults.filter(d => d.id && d.sheet === sh && sh >= 0 && dfMatch(d, r.layer) && !styBad(d) && !othView(d) && opOk(d)).sort((a, b) => dist(a.p, mid) - dist(b.p, mid))[0]
      || defaults.find(d => !d.legend && d.sheet === sh && !othView(d) && opOk(d) && (!tt || Math.abs(d.p[0] - tt.p[0]) < 30000 && d.p[1] < tt.p[1] + 1000 && d.p[1] > tt.p[1] - 5000))
      // 图例“表示墙面檩条，未注明均为QL1”常常一张图纸只写一处，管整张图纸上的几个视图：取同一图纸上离这根线最近的那条
      || defaults.filter(d => d.id && !d.legend && d.sheet === sh && sh >= 0 && !othView(d)).sort((a, b) => dist(a.p, mid) - dist(b.p, mid))[0] || null;
    // 檩条类：同一视图、同图层、平行且最近的已标注构件线的编号（“同类只标一处”的画法）→ 推断编号
    let inferId = null;
    if (/檩|PURLIN|撑|ZC|BRAC|系杆/i.test(r.layer) && !r.isArc) {
      let bd = Infinity;
      for (const q of runsByLayer.get(r.layer)||[]) {
        if (q === r || q.isArc || !q.labels.length || q.layer !== r.layer || q.viewTitle !== r.viewTitle) continue;
        let da = Math.abs(q.ang - r.ang); da = Math.min(da, Math.PI - da); if (da > 0.05) continue;
        const d = Math.abs(q.rho - r.rho) + Math.max(0, Math.max(q.t0, r.t0) - Math.min(q.t1, r.t1));
        if(d>=15000 || d>=bd)continue;
        const pur = id => /檩|墙梁/.test(specFor(id, sheetOf(r.pt(r.t0)))?.name || '') || /QL|LT|WL|LG/.test(id);
        if (/门/.test(specFor(q.labels[0].id, sheetOf(r.pt(r.t0)))?.name || '')) continue; // 门梁、门柱是逐个布置的，不按相邻推断
        if (rodLayer(r.layer) && rodKind(q.labels[0]) !== 'rod') continue; // 拉条/撑杆层的线只按拉条、撑杆类编号推断
        const pen = pur(q.labels[0].id) ? 0 : 20000; // 优先推断为檩条类编号；门梁/门柱等只在附近没有檩条编号时才用
        if (d + pen < bd && d < 15000) { bd = d + pen; inferId = q.labels[0].id; }
      }
    }
    // 支撑层：同一视图、同图层上已标注的支撑只有一个编号时，其余没标的支撑线（交叉斜线）都按该编号
    if (!inferId && /撑|ZC|BRAC/i.test(r.layer) && !r.isArc) { const ps = pieces.filter(p => p.layer === r.layer && (p.title === tt || p.title?.text === tt?.text)); const ids = new Set(ps.map(p => p.id));
      if (ids.size === 1 && (!rodLayer(r.layer) || ps[0].label && rodKind(ps[0].label) === 'rod')) inferId = [...ids][0]; }
    // 推断出的编号要合理：长度明显超过该编号已标注构件的最长长度（>1.5 倍），说明是别的构件，不套用
    if (inferId) { const mx = Math.max(0, ...pieces.filter(p => p.id === inferId).map(p => p.len)); if (mx > 0 && remLen > mx * 1.5 + 500) inferId = null; }
    // 图中写明“××，未注明均为WL1”：图层名与说明里的构件类型一致（如屋面檩条层）时，没标编号的线按该编号，属于图上明确的说明，不是推算
    let explicit = false;
    if (df?.id && (df === styDf || dfMatch(df, r.layer))) { inferId = df.id; explicit = true; }
    // 不在任何一张布置图范围里的线（多是同一张图纸上没有图名的节点大样）：同图层（或同是檩条层）写了编号的构件（95% 以上）都在有图名的布置图里时，“未注明均为××”管不到它，不计，只提示
    if (explicit && !tt && !zs && !rz) { const same = pieces.filter(p => p.sheet === sh && (p.layer === r.layer || PUR_LY.test(p.layer || '') && PUR_LY.test(r.layer))); const out = same.filter(p => !p.title).length; if (same.length - out >= 3 && out <= 0.05 * (same.length - out)) { const k = sh + '|' + r.layer; const o = noView.get(k) || noView.set(k, { n: 0, len: 0, layer: r.layer, id: df.id }).get(k); o.n++; o.len += remLen; return extra; } }
    // 这张布置图里写了编号的檩条全是横平竖直的，斜着的线（混在旁边的雨篷、节点大样的斜杆）不按“未注明均为××”计，只提示
    if (explicit && df !== styDf && tt && !r.isArc && PUR_LY.test(r.layer) && Math.abs(Math.sin(r.ang)) > 0.05 && Math.abs(Math.cos(r.ang)) > 0.05) { let k = hvView.get(tt); if (k === undefined) { const ps = pieces.filter(p => p.title === tt && p.p0 && p.p1 && PUR_LY.test(p.layer || ''));
        k = ps.length >= 5 && ps.every(p => { const dx = Math.abs(p.p0[0] - p.p1[0]), dy = Math.abs(p.p0[1] - p.p1[1]), L = Math.hypot(dx, dy) || 1; return dx / L < 0.05 || dy / L < 0.05; }); hvView.set(tt, k); }
      if (k) { const kk = 'o|' + sh + '|' + r.layer + '|' + tt.text, o = noView.get(kk) || noView.set(kk, { n: 0, len: 0, layer: r.layer, id: df.id, view: tt.text }).get(kk); o.n++; o.len += remLen; return extra; } }
    if (explicit && df !== styDf && !zs && !rz) { const bs = bandSplit(r); if (bs) return [...extra, ...bs.map(b => ({ len: b.len, layer: r.layer, sheet: sh, title: tt, def: b.d, inferId: b.d.id, explicit: true, bandNote: true, p0: b.p0, p1: b.p1 }))]; }
    if (tieBundle.has(r)) { if (!canopyBundleId) return extra; return [...extra, { len: remLen, layer: r.layer, sheet: sh, title: tt, def: null, inferId: canopyBundleId, canopyB: true, p0: r.pt(r.t0), p1: r.pt(r.t1) }]; }
    return [...extra, { len: remLen, layer: r.layer, sheet: sh, title: tt, def: df, inferId, explicit, p0: zRem ? zRem[0] : r.pt(r.t0), p1: zRem ? zRem[1] : r.pt(r.t1) }];
  }));

  // 7.1) 拉条/檩间支撑图层上的窄长小框（宽 ≤250、长 300~3000、长宽比 ≥4）：撑杆（套在拉条外的套管）的画法，一个框算一根撑杆（推算项）
  const struts = [];
  // 图中注明拉条/撑杆“双层”（“Φ12圆钢斜拉条,双层”“XLT双层”“双层3道”）的图纸：平面上一根线代表上下两道
  //   记下这句话所在的视图图名：句子里没写屋面/墙面时，按它所在的那张图（如屋面檩条分区表里的“双层3道”只管屋面），同一图纸上屋面、墙面各留一条
  const rodScope = s => /雨棚|雨篷/.test(s) ? 'canopy' : /屋面|屋盖/.test(s) ? 'roof' : /墙/.test(s) ? 'wall' : '';
  const rodDouble = texts.filter(t => /双层/.test(t.text) && (/拉条|撑杆|XLT|LT|L\s*\d+\s*[x×*]/i.test(t.text) || /双层\s*\d\s*道/.test(t.text))).map(t => ({ sheet: sheetOf(t.p), text: t.text.trim(), title: titleOf(t.p)?.text || '' }))
    .filter((d, i, a) => d.sheet >= 0 && a.findIndex(e => e.sheet === d.sheet && (rodScope(e.text) || rodScope(e.title)) === (rodScope(d.text) || rodScope(d.title))) === i);
  //   框只是示意：撑杆实际长度 = 框所在位置两侧两根檩条的净距（框画得比净距短；挨得近的两根檩条之间框会画成方块、扁块）
  const purIdx = new Map(); for (const r of runs) { if (r.isArc || !/檩/.test(r.layer) || rodLayer(r.layer)) continue; const A = r.pt(r.t0), B = r.pt(r.t1), hz = Math.abs(Math.sin(r.ang)) < 0.03, vt = Math.abs(Math.cos(r.ang)) < 0.03; if (!hz && !vt) continue; const s = sheetOf(A), o = purIdx.get(s) || purIdx.set(s, { h: [], v: [] }).get(s); (hz ? o.h : o.v).push(hz ? [A[1], Math.min(A[0], B[0]), Math.max(A[0], B[0])] : [A[0], Math.min(A[1], B[1]), Math.max(A[1], B[1])]); }
  const purGap = (c, dir) => { const o = purIdx.get(sheetOf(c)); if (!o) return null; const L = dir ? o.v : o.h, u = dir ? c[0] : c[1], w = dir ? c[1] : c[0]; let lo = -Infinity, hi = Infinity; for (const q of L) { if (w < q[1] - 50 || w > q[2] + 50) continue; if (q[0] <= u + 1 && q[0] > lo) lo = q[0]; if (q[0] > u + 1 && q[0] < hi) hi = q[0]; } return hi - lo < 1e6 ? { lo, hi, g: hi - lo } : null; }; // dir 0：檩条水平、撑杆竖着；1：反过来
  const smallBox = [];
  for (const g of lines) { if (!g.closed || g.pts.length !== 4 || !/拉条|檩间支撑|檩间撑|撑杆/i.test(g.layer)) continue;
    const e = [0, 1, 2, 3].map(i => dist(g.pts[i], g.pts[(i + 1) % 4])); const lo = Math.min(...e), hi = Math.max(...e);
    if (lo < 20 || hi > 3000 || Math.abs(e[0] - e[2]) > 5 || Math.abs(e[1] - e[3]) > 5) continue;
    const c = [(g.pts[0][0] + g.pts[2][0]) / 2, (g.pts[0][1] + g.pts[2][1]) / 2]; if (lo > 260 || hi < 300 || hi < 4 * lo) { if (lo >= 90 && lo <= 260 && hi >= 100) smallBox.push({ g, c, lo, hi }); continue; } const tt = titleOf(c); if (!tt || tt.detail) continue;
    // 框的长轴两端（两条短边的中点），预览里画成一根线
    const si = e[0] <= e[1] ? 0 : 1, mid = i => [(g.pts[i % 4][0] + g.pts[(i + 1) % 4][0]) / 2, (g.pts[i % 4][1] + g.pts[(i + 1) % 4][1]) / 2];
    const q0 = mid(si), q1 = mid(si + 2), dir = Math.abs(q1[0] - q0[0]) > Math.abs(q1[1] - q0[1]) ? 1 : 0, G = purGap(c, dir), byGap = G && G.g >= 0.95 * hi && G.g <= 1.8 * hi + 200 && G.g <= 3200;
    struts.push({ len: Math.round(byGap ? G.g : hi), box: Math.round(hi), wBox: Math.round(lo), byGap: !!byGap, layer: g.layer, sheet: sheetOf(c), title: tt, p: c, p0: q0, p1: q1 }); }
  // 方块、扁块：同一张图里已有 10 个以上同样宽的撑杆框，而且夹在两根檩条之间的，也是撑杆（长度按两根檩条的净距）
  { const wk = new Map(); for (const s of struts) { if (!s.byGap) continue; const k = s.sheet + '|' + s.layer; const m = wk.get(k) || wk.set(k, new Map()).get(k); m.set(s.wBox, (m.get(s.wBox) || 0) + 1); }
    for (const b of smallBox) { const m = wk.get(sheetOf(b.c) + '|' + b.g.layer); if (!m) continue; const xs = b.g.pts.map(p => p[0]), ys = b.g.pts.map(p => p[1]), bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
      for (const dir of [0, 1]) { const w = dir ? bh : bw, l = dir ? bw : bh; if (![...m].some(([v, n]) => n >= 10 && Math.abs(v - w) <= 5)) continue; const G = purGap(b.c, dir); if (!G || G.g < 250 || G.g > 3200 || G.g < 0.95 * l) continue; const tt = titleOf(b.c); if (!tt || tt.detail) break;
        struts.push({ len: Math.round(G.g), box: Math.round(l), wBox: Math.round(w), byGap: true, small: true, layer: b.g.layer, sheet: sheetOf(b.c), title: tt, p: b.c, p0: dir ? [G.lo, b.c[1]] : [b.c[0], G.lo], p1: dir ? [G.hi, b.c[1]] : [b.c[0], G.hi] }); break; } } }
  // 说明里按檩条高度写的撑杆规格：“C220x70x20x1.5，用于280高檩条”（旁边写着“檩间撑杆”）
  const strutSpecs = []; for (const t of texts) { const m = /^\s*(C\s*\d+\s*[x×*]\s*\d+\s*[x×*]\s*[\d.]+\s*[x×*]\s*[\d.]+)\s*[,，、]?\s*用于\s*(\d{3})\s*高?\s*檩条/i.exec(t.text || ''); if (!m) continue; const h = t.h || 300; if (!texts.some(u => u !== t && /撑杆|压杆/.test(u.text || '') && Math.abs(u.p[0] - t.p[0]) < 12 * h && Math.abs(u.p[1] - t.p[1]) < 8 * h)) continue; const spec = parseSpec(m[1]); if (spec && !strutSpecs.some(s => s.h === +m[2])) strutSpecs.push({ h: +m[2], spec }); }
  // 7.11) 隅撑：图层名写明“隅撑/YC”、又没有编号指过去的短线（200~2500 mm）。檩条平面、墙檩立面里每处隅撑画一根示意短线；
  //   线的中段压在轴线或梁柱线上（短线跨在刚架梁/柱上）表示梁柱两侧各一根，算 2 根，否则算 1 根。
  //   图上画的只是示意长度，实长由网页按 45° 斜撑估（见 app.js），属推算项
  // 7.105) 屋面直拉条画在非构件图层上（如“附注”层）：檩条平面里写了“L型：L35x1.5mm 双层3道”这类拉条做法（规格 + 单/双层 + 每跨道数），
  //   图上和檩条垂直、穿过至少 3 根檩条的长直线（不是轴线、标注、表格、构件图层）就是直拉条；长度按图上量，双层 ×2。
  //   每跨实测道数和说明写的道数差得多（不到一半）时不认，避免把别的辅助线当拉条。列推算项
  const noteTies = [];
  { const RE = /(?:^|[：:\s])L\s*(\d{2,3})\s*[xX×*]\s*(\d(?:\.\d+)?)\s*(?:mm)?\s*(双层|单层)?\s*(\d)\s*道/;
    const HX = /(DIM|标注|轴|AXIS|TEXT|文字|表格|TK|图框|PUB|HATCH|填充|引线|符号|索引|DEFPOINTS|洞口|HOLE|图名)/i;
    const byView = new Map();
    for (const t of texts) { const m = RE.exec(t.text || ''); if (!m) continue; const tt = titleOf(t.p); const sh = sheetOf(t.p);
      const v = (tt && !tt.detail && /檩条/.test(tt.text) && !/墙/.test(tt.text)) ? tt : titles.find(x => !x.detail && sheetOf(x.p) === sh && /檩条/.test(x.text) && /屋面|平面/.test(x.text) && !/墙/.test(x.text));
      if (!v || byView.has(v)) continue; byView.set(v, { b: +m[1], t: +m[2], lay: m[3] === '双层' ? 2 : 1, n: +m[4], text: t.text.trim() }); }
    for (const [v, o] of byView) {
      const inV = q => viewAt([(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2]) === v;
      const pur = segs.filter(q => PUR_LY.test(q.layer) && !HX.test(q.layer) && q.L >= 3000 && inV(q)); if (pur.length < 6) continue;
      const hz = pur.filter(q => Math.abs(Math.sin(q.ang)) < 0.05).length, vt = pur.filter(q => Math.abs(Math.cos(q.ang)) < 0.05).length; const purH = hz >= vt;
      const P0 = pur.filter(q => purH ? Math.abs(Math.sin(q.ang)) < 0.05 : Math.abs(Math.cos(q.ang)) < 0.05);
      const cand = segs.filter(q => !mset.has(q.layer) && !PUR_LY.test(q.layer) && !HX.test(q.layer) && !TIE_LY.test(q.layer) && q.L >= 3000 && (purH ? Math.abs(Math.cos(q.ang)) < 0.02 : Math.abs(Math.sin(q.ang)) < 0.02) && inV(q));
      const ties = []; for (const q of cand) { const x = purH ? q.a[0] : q.a[1], lo = Math.min(purH ? q.a[1] : q.a[0], purH ? q.b[1] : q.b[0]), hi = Math.max(purH ? q.a[1] : q.a[0], purH ? q.b[1] : q.b[0]);
        let n = 0; for (const p of P0) { const y = purH ? p.a[1] : p.a[0], x0 = Math.min(purH ? p.a[0] : p.a[1], purH ? p.b[0] : p.b[1]), x1 = Math.max(purH ? p.a[0] : p.a[1], purH ? p.b[0] : p.b[1]);
          if (y > lo - 50 && y < hi + 50 && x > x0 + 100 && x < x1 - 100) { n++; if (n >= 3) break; } }
        if (n >= 3 && !ties.some(u => Math.abs((purH ? u.a[0] : u.a[1]) - x) < 50 && Math.abs(u.L - q.L) < 50 && Math.abs(Math.min(u.a[purH ? 1 : 0], u.b[purH ? 1 : 0]) - lo) < 50)) ties.push(q); }
      if (ties.length < 2 * o.n) continue;
      // 每跨（相邻两根拉条之间不超过一跨的位置分组）道数核对：按拉条所在位置去重后的“道”数 ÷ 跨数
      const xs = [...new Set(ties.map(q => Math.round((purH ? q.a[0] : q.a[1]) / 100)))].sort((a, b) => a - b);
      const span = (xs[xs.length - 1] - xs[0]) * 100, gaps = []; for (let i = 1; i < xs.length; i++) gaps.push((xs[i] - xs[i - 1]) * 100);
      const L = ties.reduce((a, q) => a + q.L, 0);
      if (xs.length < 2 * o.n) continue; // 一共不到两跨的道数：不像逐跨画的拉条
      noteTies.push({ title: v, sheet: sheetOf(v.p), spec: `L${o.b}x${o.b}x${o.t}`, lay: o.lay, nPer: o.n, note: o.text, lines: ties.length, rows: xs.length, len: Math.round(L), span: Math.round(span) }); } }
  const flyBr = [];
  { const FLYRE = /隅撑|(^|[^A-Z])YC([^A-Z]|$)/i;
    const cand = lines.filter(g => FLYRE.test(g.layer) && !g.closed && g.pts.length === 2 && (!mset.has(g.layer) || dist(g.pts[0], g.pts[1]) < 1000)); // 隅撑图层也是构件图层时（墙面图上画的长线按构件量），不到 1 m 的示意短线构件规则不收，这里按示意短线算
    if (cand.length) {
      const CR = segs.filter(q => q.L >= 1000 && (/轴|AXIS|中心线|CENTER/i.test(q.layer) || mset.has(q.layer) || /柱|梁|COL|BEAM|RAFTER/i.test(q.layer)) && !FLYRE.test(q.layer));
      const CS = 2000, grid = new Map(), gk = (i, j) => i + ',' + j;
      for (const q of CR) { const i0 = Math.floor(Math.min(q.a[0], q.b[0]) / CS), i1 = Math.floor(Math.max(q.a[0], q.b[0]) / CS), j0 = Math.floor(Math.min(q.a[1], q.b[1]) / CS), j1 = Math.floor(Math.max(q.a[1], q.b[1]) / CS);
        if ((i1 - i0 + 1) * (j1 - j0 + 1) > 4000) continue;
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = gk(i, j); (grid.get(k) || grid.set(k, []).get(k)).push(q); } }
      for (const g of cand) { const [a, b] = g.pts, L = dist(a, b); if (L < 200 || L > 2500) continue;
        const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; const tt = titleOf(c); if (!tt || tt.detail) continue;
        const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
        // 有没有一根大致垂直的轴线/梁柱线从短线中段（30%~70%）穿过
        const both = (grid.get(gk(Math.floor(c[0] / CS), Math.floor(c[1] / CS))) || []).some(q => {
          const dx = q.b[0] - q.a[0], dy = q.b[1] - q.a[1]; if (Math.abs(dx * ux + dy * uy) / q.L > 0.3) return false;
          const den = ux * dy - uy * dx; if (Math.abs(den) < 1e-9) return false;
          const k = ((q.a[0] - a[0]) * dy - (q.a[1] - a[1]) * dx) / den; // 交点到 a 的距离
          if (k < 0.3 * L || k > 0.7 * L) return false;
          const px = a[0] + ux * k, py = a[1] + uy * k, t = ((px - q.a[0]) * dx + (py - q.a[1]) * dy) / (q.L * q.L);
          return t >= -0.01 && t <= 1.01; });
        flyBr.push({ len: Math.round(L), both, layer: g.layer, sheet: sheetOf(c), title: tt, p: c, p0: a, p1: b }); }
    } }
  // 7.12) 钢板天沟：构件表里“TG 天沟 详大样”这类行（规格写“详大样/详建筑图”，单重量不出来，上面的构件表规则不收），
  //   平面上标“TG”（逐跨标）或“TG(通长)”（一处写通长）。长度取标注旁边、与文字同向的那根长线（檐口檩条/檐口线）：
  //   逐跨标的按所标那几段，写“通长”的取同一视图里这根线所在直线上全部线段的总范围；同一根线被几个标注标到只算一次。
  //   板厚取天沟大样/“天沟板”旁边的“-5”“t=5”；展开宽度图上量不准（截面多为示意），由网页参数给，列为推算待确认
  const gutters = [];
  { const GEX = /(DIM|标注|轴|AXIS|TEXT|文字|表格|TAB|TK|图框|PUB|HATCH|填充|引线|LEAD|符号|DEFPOINTS|DOT|DASH|虚|点划|CENTER|中心|HIDDEN)/i;
    const GID = new Map(), tblPos = [];
    for (const t of texts) { if (Math.abs(Math.sin(t.rot)) > 0.1 || !/^[A-Z]{1,3}\d{0,2}[a-z]?$/.test(t.text || '') || specMap.has(t.text)) continue;
      const row = texts.filter(u => u !== t && Math.abs(u.p[1] - t.p[1]) < Math.max(t.h, u.h) * 0.5 && u.p[0] > t.p[0] && u.p[0] - t.p[0] < 25 * t.h).sort((a, b) => a.p[0] - b.p[0]);
      const nm = row.find(u => /[一-龥]/.test(u.text));
      if (!nm || !/天沟/.test(nm.text) || /檩|梁|柱|托|支架/.test(nm.text) || row.indexOf(nm) > 1) continue;
      tblPos.push(t.p);
      if (!GID.has(t.text)) GID.set(t.text, { id: t.text, name: nm.text.trim(), spec: row.filter(u => u.p[0] > nm.p[0]).map(u => u.text.trim()).join(' ').slice(0, 24), sheet: sheetOf(t.p) }); }
    if (GID.size) {
      const idRe = new RegExp('^(' + [...GID.keys()].join('|') + ')\\s*(?:[(（]\\s*(通长)\\s*[)）])?$');
      const LS = segs.filter(q => q.L >= 2000 && !GEX.test(q.layer));
      const runs = new Map();
      for (const t of texts) { const m = idRe.exec((t.text || '').trim()); if (!m || tblPos.some(p => dist(p, t.p) < 1)) continue;
        const tt = titleOf(t.p); if (tt && tt.detail) continue;
        const ux = Math.cos(t.rot), uy = Math.sin(t.rot), h = t.h || 300, nx = -uy, ny = ux;
        let best = null, bo = Infinity;
        for (const q of LS) { const dx = q.b[0] - q.a[0], dy = q.b[1] - q.a[1]; if (Math.abs(dx * ux + dy * uy) / q.L < 0.996) continue;
          const off = Math.abs((t.p[0] - q.a[0]) * nx + (t.p[1] - q.a[1]) * ny); if (off > 4 * h) continue;
          const t0 = (q.a[0] - t.p[0]) * ux + (q.a[1] - t.p[1]) * uy, t1 = (q.b[0] - t.p[0]) * ux + (q.b[1] - t.p[1]) * uy;
          if (Math.min(t0, t1) > 2 * h || Math.max(t0, t1) < -2 * h) continue; // 标注要在这根线旁边
          if (off < bo - 1 || (Math.abs(off - bo) <= 1 && q.L < best.L)) { bo = off; best = q; } }
        if (!best) continue;
        const c = best.a[0] * nx + best.a[1] * ny, sh = sheetOf(t.p), key = m[1] + '|' + sh + '|' + (tt?.text || '') + '|' + Math.round(c / 100) + '|' + (Math.abs(ux) > Math.abs(uy) ? 'H' : 'V');
        const proj = q => { const a = q.a[0] * ux + q.a[1] * uy, b = q.b[0] * ux + q.b[1] * uy; return [Math.min(a, b), Math.max(a, b)]; };
        let ivs = [proj(best)];
        if (m[2]) ivs = LS.filter(q => { const dx = q.b[0] - q.a[0], dy = q.b[1] - q.a[1]; if (Math.abs(dx * ux + dy * uy) / q.L < 0.996 || Math.abs(q.a[0] * nx + q.a[1] * ny - c) > 50) return false;
          const mid = [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2]; return sheetOf(mid) === sh && titleOf(mid) === tt; }).map(proj);
        const r = runs.get(key) || runs.set(key, { id: m[1], sheet: sh, title: tt, ivs: [], n: 0, full: false, layer: best.layer, p: t.p }).get(key);
        r.ivs.push(...ivs); r.n++; if (m[2]) r.full = true; }
      // 板厚：天沟大样里“天沟板”“天沟”文字附近的“-5”“t=5”（堵头板、扁钢“-60X6”不算）
      let thk = 0, thkWhy = '';
      const det = texts.filter(t => /天沟/.test(t.text) && !/堵头/.test(t.text) && !GID.has(t.text) && !idRe.test(t.text.trim())).sort((a, b) => /天沟板/.test(b.text) - /天沟板/.test(a.text));
      for (const d0 of det) { const h = d0.h || 300;
        const near = texts.map(u => [u, /^[-—－]\s*(\d+(?:\.\d+)?)$/.exec(u.text.trim()) || /^t\s*=\s*(\d+(?:\.\d+)?)\s*(?:mm)?$/i.exec(u.text.trim())]).filter(x => x[1] && dist(x[0].p, d0.p) < 15 * h && +x[1][1] >= 1 && +x[1][1] <= 12).sort((x, y) => dist(x[0].p, d0.p) - dist(y[0].p, d0.p));
        if (near.length) { thk = +near[0][1][1]; thkWhy = `天沟大样里“${d0.text.trim().slice(0, 10)}”旁注“${near[0][0].text.trim()}”`; break; } }
      for (const r of runs.values()) { const ivs = r.ivs.sort((a, b) => a[0] - b[0]); let L = 0, cur = null;
        for (const iv of ivs) { if (!cur || iv[0] > cur[1] + 1) { if (cur) L += cur[1] - cur[0]; cur = [...iv]; } else cur[1] = Math.max(cur[1], iv[1]); }
        if (cur) L += cur[1] - cur[0];
        const g0 = GID.get(r.id);
        gutters.push({ id: r.id, name: g0.name, specText: g0.spec, sheet: r.sheet, title: r.title, len: Math.round(L), labels: r.n, full: r.full, layer: r.layer, t: thk, tWhy: thkWhy, p: r.p }); }
    } }
  // 7.5) 引线、“余同”、交叉支撑、立面“3~8轴”范围标注 —— 让只标一处的构件也自动计入
  const HARD2 = /(DIM|标注|轴|AXIS|TEXT|文字|表格|TAB|TK|图框|PUB|HATCH|填充|引线|LEAD|符号|DEFPOINTS|^_TCH|修改|修订|云线|REVIS|CLOUD)/i;
  const allSegs = segs.filter(q => !HARD2.test(q.layer) && q.L >= 150);
  const segDist = (pt, q) => { const dx = q.b[0] - q.a[0], dy = q.b[1] - q.a[1]; const t = Math.max(0, Math.min(1, ((pt[0] - q.a[0]) * dx + (pt[1] - q.a[1]) * dy) / (dx * dx + dy * dy || 1))); return dist(pt, [q.a[0] + t * dx, q.a[1] + t * dy]); };
  const clsOf = a => { const d = Math.min(Math.abs(a), Math.abs(Math.PI - a)); return d < 0.05 ? 'H' : Math.abs(a - Math.PI / 2) < 0.05 ? 'V' : 'D'; };
  const leaderTarget = lb => { // 从编号文字出发，沿引线走到它指向的位置
    const h = lb.t.h; let best = null, bd = 2.5 * h;
    for (const q of LEADS) for (const [e, o2] of [[q.a, q.b], [q.b, q.a]]) { const d = dist(e, lb.c); if (d < bd) { bd = d; best = { q, o: o2 }; } }
    if (!best) return null;
    let pt = best.o; const seen = new Set([best.q]);
    for (let k = 0; k < 2; k++) { let nx = null; for (const q of LEADS) { if (seen.has(q)) continue; if (dist(q.a, pt) < 30) nx = { q, o: q.b }; else if (dist(q.b, pt) < 30) nx = { q, o: q.a }; if (nx) break; } if (!nx) break; seen.add(nx.q); pt = nx.o; }
    return dist(pt, lb.c) > h ? pt : null;
  };
  // 编号常写在空处、用引线（字下划线 → 折线）指到柱上：沿引线走到头，按柱的真实位置定轴线
  const leaderTip = l => { const h = l.t.h || 300, p0 = l.t.p, c0 = l.c || textCenter(l.t); if (Math.abs(l.t.rot || 0) > 0.05) return null; const x0 = p0[0] - h, x1 = 2 * c0[0] - p0[0] + h;
    let st = null; for (const q of LEADS) for (const [e, o] of [[q.a, q.b], [q.b, q.a]]) if (Math.abs(e[1] - p0[1]) < 0.8 * h && e[0] > x0 && e[0] < x1 && !(Math.abs(o[1] - p0[1]) < 0.8 * h && o[0] > x0 && o[0] < x1)) { st = { q, o }; break; }
    if (!st) { for (const q of LEADS) if (Math.abs(q.a[1] - q.b[1]) < 0.2 * h && Math.abs(q.a[1] - p0[1]) < 0.8 * h && Math.min(q.a[0], q.b[0]) < x0 + 2 * h && Math.max(q.a[0], q.b[0]) > x1 - 2 * h) { // 下划线和字一样长：从它的两头接出去的那根
        for (const e of [q.a, q.b]) for (const r of LEADS) { if (r === q) continue; const o = dist(r.a, e) < 30 ? r.b : dist(r.b, e) < 30 ? r.a : null; if (o) { st = { q: r, o }; break; } } if (st) break; } }
    if (!st) return null; let pt = st.o; const seen = new Set([st.q]);
    for (let k = 0; k < 3; k++) { let nx = null; for (const q of LEADS) { if (seen.has(q)) continue; if (dist(q.a, pt) < 30) nx = { q, o: q.b }; else if (dist(q.b, pt) < 30) nx = { q, o: q.a }; if (nx) break; } if (!nx) break; seen.add(nx.q); pt = nx.o; }
    return dist(pt, c0) > 2 * h ? pt : null; };
  const usedS = new Set();
  // a) “余同”：编号下方写“余同/其余同”，按它指的那根线的图层、方向、长度，把本视图同类线全部计入
  const YT = /^(余同|其余同|其他同|余均同|同上)$/;
  const refs = [], ambiguous = [];
  for (let i = unmatched.length - 1; i >= 0; i--) {
    const lb = unmatched[i]; if (lb.colPlan) continue; const h = lb.t.h;
    const yt = texts.find(u => YT.test(u.text.trim()) && Math.abs(u.p[0] - lb.t.p[0]) < 3 * h && lb.t.p[1] - u.p[1] > 0 && lb.t.p[1] - u.p[1] < 2.5 * h && sheetOf(u.p) === lb.sheet);
    if (!yt) continue;
    const sp = specFor(lb.id, lb.sheet)?.spec; const small = sp && sp.wPerM < 15;
    const tp = leaderTarget(lb) || lb.c; const rad = Math.max(2 * h, 300);
    const c = allSegs.filter(q => segDist(tp, q) <= rad).sort((a, b) => ((small && mset.has(a.layer)) - (small && mset.has(b.layer))) || segDist(tp, a) - segDist(tp, b));
    if (!c.length) continue;
    refs.push({ lb, layer: c[0].layer, cls: clsOf(c[0].ang), L: c[0].L, title: titleOf(lb.t.p) });
    unmatched.splice(i, 1);
  }
  const refGroups = new Map();
  for (const r of refs) { const k = (r.title ? r.title.p.join(',') : '-') + '|' + r.layer + '|' + r.cls; (refGroups.get(k) || refGroups.set(k, []).get(k)).push(r); }
  for (const g of refGroups.values()) {
    const { layer, cls, title } = g[0];
    for (const q of allSegs) {
      if (q.layer !== layer || clsOf(q.ang) !== cls || usedS.has(q)) continue;
      if (titleOf([(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2]) !== title) continue;
      const ds = g.map(r => [Math.abs(Math.log(q.L / r.L)), r]).filter(([d]) => d < Math.log(1.25)).sort((a, b) => a[0] - b[0]);
      if (!ds.length) continue;
      if (ds.length > 1 && ds[1][1].lb.id !== ds[0][1].lb.id && ds[1][0] - ds[0][0] < 0.1) { ambiguous.push({ ids: [ds[0][1].lb.id, ds[1][1].lb.id], title: title?.text, L: q.L }); continue; }
      const best = ds[0][1];
      usedS.add(q);
      pieces.push({ id: best.lb.id, len: q.L, axisLen: q.L, clearLen: q.L, ends: ['free', 'free'], segCount: 1, run: null, label: best.lb, sheet: best.lb.sheet, title, layer, p0: q.a, p1: q.b, how: 'same' });
    }
  }
  // b) 交叉支撑：编号写在两根斜线的交叉点上（如屋面水平支撑 SC1、柱间支撑 ZC1）
  //   先处理 5) 里认出的“交点旁的支撑编号”：取交点离编号最近的那对斜线，每根斜线连同它在交点处断开的另一半一起计
  xFirst.sort((a, b) => (a._xdd || 0) - (b._xdd || 0)); // 离交点近的编号先配，免得远处的编号抢了别人的交叉撑
  for (const lb of xFirst) {
    const bx = xCross(lb, xSegs.filter(q => !usedS.has(q)));
    if (!bx) { unmatched.push(lb); continue; }
    for (const L0 of [bx.A, bx.B]) {
      // 同一根斜线在交点处常断成两段：同图层、同方向、在一条直线上、首尾相接的段一起算
      const col = xSegs.filter(q => !usedS.has(q) && q.layer === L0.layer && (() => { let d = Math.abs(q.ang - L0.ang); d = Math.min(d, Math.PI - d); if (d > 0.02) return false;
        const ux = Math.cos(L0.ang), uy = Math.sin(L0.ang); return Math.abs(-(q.a[0] - L0.a[0]) * uy + (q.a[1] - L0.a[1]) * ux) < 30 && Math.abs(-(q.b[0] - L0.a[0]) * uy + (q.b[1] - L0.a[1]) * ux) < 30; })());
      const ux = Math.cos(L0.ang), uy = Math.sin(L0.ang), pr = p => (p[0] - L0.a[0]) * ux + (p[1] - L0.a[1]) * uy;
      const iv = col.map(q => ({ q, lo: Math.min(pr(q.a), pr(q.b)), hi: Math.max(pr(q.a), pr(q.b)) })).sort((a, b) => a.lo - b.lo);
      const k0 = iv.findIndex(v => v.q === L0); let lo = k0, hi = k0;
      while (lo > 0 && iv[lo].lo - iv[lo - 1].hi < 50 && iv[lo].lo - iv[lo - 1].hi > -50) lo--;
      while (hi < iv.length - 1 && iv[hi + 1].lo - iv[hi].hi < 50 && iv[hi + 1].lo - iv[hi].hi > -50) hi++;
      const part = iv.slice(lo, hi + 1).map(v => v.q); const L = part.reduce((a, q) => a + q.L, 0); part.forEach(q => usedS.add(q));
      pieces.push({ id: lb.id, len: L, axisLen: L, clearLen: L, ends: ['free', 'free'], segCount: part.length, run: null, label: lb, sheet: lb.sheet, title: titleOf(lb.t.p), layer: L0.layer, p0: part[0].a, p1: part[part.length - 1].b, how: 'x' });
    }
  }
  for (let i = unmatched.length - 1; i >= 0; i--) {
    const lb = unmatched[i]; if (lb.colPlan || lb.leadMiss) continue; const h = lb.t.h; // 引线已画出、却没指到同类构件的编号：不再按“离字最近”的线配
    const tr = ((lb.t.rot % Math.PI) + Math.PI) % Math.PI;
    const near = allSegs.filter(q => q.L >= 800 && !usedS.has(q) && segDist(lb.c, q) <= 1.5 * h && (() => { let d = Math.abs(q.ang - tr); d = Math.min(d, Math.PI - d); return d > 0.15; })());
    const grp = [];
    for (const q of near) { const g = grp.find(g => { let d = Math.abs(g.ang - q.ang); d = Math.min(d, Math.PI - d); return d < 0.03 && g.layer === q.layer; }); if (g) g.segs.push(q); else grp.push({ ang: q.ang, layer: q.layer, segs: [q] }); }
    if (grp.length !== 2) continue;
    { let d = Math.abs(grp[0].ang - grp[1].ang); d = Math.min(d, Math.PI - d); if (d < 0.3) continue; }
    for (const g of grp) {
      const L = g.segs.reduce((a, q) => a + q.L, 0); g.segs.forEach(q => usedS.add(q));
      pieces.push({ id: lb.id, len: L, axisLen: L, clearLen: L, ends: ['free', 'free'], segCount: g.segs.length, run: null, label: lb, sheet: lb.sheet, title: titleOf(lb.t.p), layer: g.layer, p0: g.segs[0].a, p1: g.segs[g.segs.length - 1].b, how: 'x' });
    }
    unmatched.splice(i, 1);
  }
  // b2) 两路核对：交叉支撑的图形路。同一张图、同一图层里，已按编号认出的交叉撑旁边，还画了没写编号的交叉斜线（一对反向斜线在各自中段相交，
  //   长度和已认出的同编号斜线差不多）：常见于“只标一格、其余同”的屋面支撑。这张图这一图层的交叉撑只用一个编号时，按那个编号估，
  //   单独标 xUnl，网页放进“需要你评估”，确认后才计入
  { const byTL = new Map(); for (const o of pieces) { if (o.how !== 'x' || !o.title) continue; const k = o.title.text + '|' + o.layer; (byTL.get(k) || byTL.set(k, { title: o.title, layer: o.layer, ids: new Set(), Ls: [], sheet: o.sheet, label: o.label }).get(k)); const g = byTL.get(k); g.ids.add(o.id); g.Ls.push(o.len); }
    for (const g of byTL.values()) { if (g.ids.size !== 1 || g.Ls.length < 4) continue; const id = [...g.ids][0]; const Ls = g.Ls.slice().sort((a, b) => a - b), lo = Ls[0] * 0.8, hi = Ls[Ls.length - 1] * 1.2;
      // 同层同端点反向线、重复块不生成第二份无编号候选。保留明示的双肢和数量前缀。
      const lineKey=q=>[q.a.map(Math.round).join(','),q.b.map(Math.round).join(',')].sort().join('/');
      const occupied=new Set(xSegs.filter(q=>q.layer===g.layer&&usedS.has(q)).map(lineKey));
      const free=xSegs.filter(q=>{
        if(usedS.has(q)||q.layer!==g.layer||q.L<lo||q.L>hi||titleOf(q.a)!==g.title)return false;
        const k=lineKey(q);if(occupied.has(k))return false;
        occupied.add(k);return true;
      });
      const used2 = new Set(); let nX = 0;
      for (let i = 0; i < free.length; i++) { const A = free[i]; if (used2.has(A)) continue;
        for (let j = i + 1; j < free.length; j++) { const B = free[j]; if (used2.has(B)) continue; let da = Math.abs(A.ang - B.ang); da = Math.min(da, Math.PI - da); if (da < 0.3) continue;
          const d1 = [A.b[0] - A.a[0], A.b[1] - A.a[1]], d2 = [B.b[0] - B.a[0], B.b[1] - B.a[1]], den = d1[0] * d2[1] - d1[1] * d2[0]; if (Math.abs(den) < 1e-9) continue;
          const w = [B.a[0] - A.a[0], B.a[1] - A.a[1]], t = (w[0] * d2[1] - w[1] * d2[0]) / den, u = (w[0] * d1[1] - w[1] * d1[0]) / den;
          if (t < 0.3 || t > 0.7 || u < 0.3 || u > 0.7) continue;
          used2.add(A); used2.add(B); nX++;
          for (const q of [A, B]) { usedS.add(q); pieces.push({ id, len: q.L, axisLen: q.L, clearLen: q.L, ends: ['free', 'free'], segCount: 1, run: null, label: g.label, sheet: g.sheet, title: g.title, layer: g.layer, p0: q.a, p1: q.b, how: 'xUnl' }); }
          break; } }
      if (nX) warnings.push(`「${g.title.text}」图层「${g.layer}」里有 ${nX} 格交叉支撑没写编号（同图同图层写了编号的 ${g.Ls.length / 2 | 0} 格都是 ${id}），按 ${id} 估了 ${nX * 2} 根，放在“需要你评估”里`); } }
  // 从一根（已配编号或未注明的）构件线里切出 [a2,b2] 一段改归别的编号：按这根线最初的长度和端点范围折算，切几次都准
  // 从一根线（已标注的构件或无编号线）上切出 [a2,b2] 这一段改成别的编号。xa..xb 是这根线自身的范围（同一坐标），flip=坐标方向和线的正方向相反。
  // 已经切走的部分不重复切：图上同一道斜杠、同一个编号常画了两遍（重叠的重复图元），重复切会把整排吃掉、同一跨算好几次
  const carve = (o, k, a2, b2, xa, xb, flip = false) => { if (o._L0 === undefined) { o._L0 = o.len; o._A0 = o.axisLen; o._C0 = o.clearLen; o._E0 = xb - xa; o._cuts = []; }
    const E = o._E0 || 1; let fa = (a2 - xa) / E, fb = (b2 - xa) / E; if (flip) [fa, fb] = [1 - fb, 1 - fa];
    fa = Math.max(0, fa); fb = Math.min(1, fb); if (fb <= fa) return 0;
    let f = fb - fa; for (const [ca, cb] of o._cuts) f -= Math.max(0, Math.min(fb, cb) - Math.max(fa, ca));
    if (f * E < 200) return 0;
    o._cuts.push([fa, fb]); o._cuts.sort((x, y) => x[0] - y[0]); const mg = []; for (const c of o._cuts) { const l = mg[mg.length - 1]; if (l && c[0] <= l[1]) l[1] = Math.max(l[1], c[1]); else mg.push(c.slice()); } o._cuts = mg;
    const real = o._L0 * f; o.len -= real; if (k === 'p') { o.axisLen -= (o._A0 || 0) * f; o.clearLen -= (o._C0 || 0) * f; } if (o.len < 200) o.dead = true; return real; };
  const bayWide = [];
  // c) 立面里的“QL2 3~8轴”：引线（或编号）最近的那一排水平构件，轴 3~8 之间按跨改为该编号
  for (const ez of elevZones) {
    const tp = leaderTarget(ez.label) || ez.label.c;
    let applied = false;
    for (const z of ez.zones) {
      if (!z.horiz) continue;
      const items = [...pieces.map(o => ['p', o]), ...unlabeled.map(o => ['u', o])].filter(([, o]) => o.title === ez.title && o.p0 && o.p1 && !o.how && Math.abs(o.p0[1] - o.p1[1]) < 30 && Math.max(o.p0[0], o.p1[0]) > z.lo + 200 && Math.min(o.p0[0], o.p1[0]) < z.hi - 200);
      if (!items.length) continue;
      // 编号写在这一跨所有檩条的最上方（图顶部），表示这几跨的墙檩都用该编号，不是只指一排 → 放到最后统一处理
      if (ez.label.c[1] > Math.max(...items.map(([, o]) => o.p0[1])) + 100) { bayWide.push({ lb: ez.label, tt: ez.title, lo: z.lo, hi: z.hi, axes: z.axes, how: 'range' }); applied = true; continue; }
      const yRow = items.map(([, o]) => o.p0[1]).sort((a, b) => Math.abs(a - tp[1]) - Math.abs(b - tp[1]))[0];
      if (Math.abs(yRow - tp[1]) > 6 * ez.label.t.h) continue;
      for (const [k, o] of items) {
        if (Math.abs(o.p0[1] - yRow) > 30) continue;
        if (k === 'p' && o.label && (o.label.at || o.label.c)[0] > z.lo && (o.label.at || o.label.c)[0] < z.hi) continue; // 区间内有自己明确编号的不覆盖
        const xa = Math.min(o.p0[0], o.p1[0]), xb = Math.max(o.p0[0], o.p1[0]), lo = Math.max(xa, z.lo), hi = Math.min(xb, z.hi);
        if (hi - lo < 200 || xb - xa < 1) continue;
        const real = carve(o, k, lo, hi, xa, xb); if (!real) continue;
        const cuts = [lo, ...z.axes.filter(x => x > lo + 500 && x < hi - 500), hi];
        for (let j = 0; j + 1 < cuts.length; j++) {
          const L = real * (cuts[j + 1] - cuts[j]) / (hi - lo);
          pieces.push({ id: ez.label.id, len: L, axisLen: L, clearLen: L, ends: ['free', 'free'], segCount: 1, run: null, label: ez.label, sheet: ez.label.sheet, title: ez.title, layer: o.layer, p0: [cuts[j], yRow], p1: [cuts[j + 1], yRow], how: 'range' });
        }
        applied = true;
      }
    }
    if (applied) { const i = unmatched.indexOf(ez.label); if (i >= 0) unmatched.splice(i, 1); }
  }
  // c2) 柱间支撑立面里，支撑编号写在通长的吊车梁线/圈梁线上（门形支撑中间那道水平杆，画图时借用吊车梁的线）：水平杆只在编号所在的那一跨，不是整条线长
  { const axC = new Map(); const axOf = (tt, sh) => { const k = tt.text + '|' + tt.p?.join() + '|' + sh; if (axC.has(k)) return axC.get(k);
      const us = texts.filter(u => /^(?:\d{1,2}|[A-Z]{1,2})(?:\/(?:\d{1,2}|[A-Z]{1,2}))?$/.test((u.text || '').trim()) && sheetOf(u.p) === sh && titleOf(u.p) === tt); const yc = new Map(); for (const u of us) { const y = Math.round(u.p[1] / (0.6 * (u.h || 300))); (yc.get(y) || yc.set(y, []).get(y)).push(u); }
      const row = [...yc.values()].sort((p, q) => q.length - p.length)[0] || []; const r = row.length >= 3 ? [...new Set(row.map(u => Math.round(textCenter(u)[0])))].sort((p, q) => p - q) : []; axC.set(k, r); return r; };
    for (const p of pieces) { if (p.dead || p.how === 'x' || !p.p0 || !p.p1 || !p.label?.t || !p.title || !(p.len > 11000) || Math.abs(p.p0[1] - p.p1[1]) > 30 || !/立面|支撑/.test(p.title.text) || /屋面|平面/.test(p.title.text)) continue;
      if (!/^(?:MS)?ZC/i.test(p.id) && !(specMap.get(p.id) || []).some(q => /柱间支撑/.test(q.name || ''))) continue;
      const lx = textCenter(p.label.t)[0], x0 = Math.min(p.p0[0], p.p1[0]), x1 = Math.max(p.p0[0], p.p1[0]); if (lx < x0 || lx > x1) continue;
      let ax = axOf(p.title, p.sheet), lo = Math.max(-Infinity, ...ax.filter(x => x <= lx)), hi = Math.min(Infinity, ...ax.filter(x => x > lx));
      if (!(hi - lo < 15000)) { const dg = pieces.filter(q => q.how === 'x' && q.title === p.title && q.p0 && Math.min(q.p0[0], q.p1[0]) < lx && Math.max(q.p0[0], q.p1[0]) > lx && Math.abs((q.p0[1] + q.p1[1]) / 2 - p.p0[1]) < 20000).sort((q, r) => q.len - r.len)[0]; if (!dg) continue; lo = Math.min(dg.p0[0], dg.p1[0]); hi = Math.max(dg.p0[0], dg.p1[0]); }
      lo = Math.max(lo, x0); hi = Math.min(hi, x1); const L = Math.round((hi - lo) * 1e3) / 1e3; if (!(L > 2500 && L < 15000 && L < 0.8 * p.len)) continue;
      const y = p.p0[1]; p.len = p.axisLen = p.clearLen = L; p.p0 = [lo, y]; p.p1 = [hi, y]; p.how = 'zcbay'; p.segCount = 1; } }
  unmatched.push(...tickHold);
  // d) 立面里没写范围、但有引线指向某一排的编号：引线落点所在那一跨（相邻两轴之间）改为该编号
  for (let i = unmatched.length - 1; i >= 0; i--) {
    const lb = unmatched[i]; if (lb.colPlan) continue;
    const tt = titleOf(lb.t.p); if (!tt || !/立面|墙面|剖面/.test(tt.text)) continue;
    const tp = leaderTarget(lb); if (!tp) continue;
    if (blockTicks(lb)) continue; // 引线上打了斜杠箭头：只管打了斜杠的那几排，由下面 d2) 处理
    const nums = texts.filter(u => /^\d{1,2}$/.test(u.text.trim()) && sheetOf(u.p) === lb.sheet && titleOf(u.p) === tt);
    const hc = new Map(); for (const u of nums) { const k = Math.round(u.h / 20); hc.set(k, (hc.get(k) || 0) + 1); }
    const hMode = ([...hc].sort((a, b) => b[1] - a[1])[0]?.[0] || 0) * 20;
    const axes = [...new Set(nums.filter(u => Math.abs(u.h - hMode) <= 0.15 * hMode + 20).map(u => Math.round(textCenter(u)[0])))].sort((p, q) => p - q);
    const lo = Math.max(...axes.filter(x => x <= tp[0]), -Infinity), hi = Math.min(...axes.filter(x => x > tp[0]), Infinity);
    if (!isFinite(lo) || !isFinite(hi)) continue;
    const bayItems = [...pieces, ...unlabeled].filter(o => !o.dead && o.title === tt && o.p0 && o.p1 && Math.abs(o.p0[1] - o.p1[1]) < 30 && Math.max(o.p0[0], o.p1[0]) > lo + 200 && Math.min(o.p0[0], o.p1[0]) < hi - 200);
    if (bayItems.length && lb.c[1] > Math.max(...bayItems.map(o => o.p0[1])) + 100) { bayWide.push({ lb, tt, lo, hi, axes: [], how: 'leader' }); unmatched.splice(i, 1); continue; }
    const items = [...pieces.map(o => ['p', o]), ...unlabeled.map(o => ['u', o])].filter(([, o]) => !o.dead && o.title === tt && o.p0 && o.p1 && !o.how && Math.abs(o.p0[1] - o.p1[1]) < 30 && Math.abs(o.p0[1] - tp[1]) < 300 && Math.max(o.p0[0], o.p1[0]) > lo + 200 && Math.min(o.p0[0], o.p1[0]) < hi - 200);
    if (!items.length) continue;
    const yRow = items.map(([, o]) => o.p0[1]).sort((a, b) => Math.abs(a - tp[1]) - Math.abs(b - tp[1]))[0];
    let done = false;
    for (const [k, o] of items) {
      if (Math.abs(o.p0[1] - yRow) > 30) continue;
      if (k === 'p' && o.label && (o.label.at || o.label.c)[0] > lo && (o.label.at || o.label.c)[0] < hi) continue;
      const xa = Math.min(o.p0[0], o.p1[0]), xb = Math.max(o.p0[0], o.p1[0]), a2 = Math.max(xa, lo), b2 = Math.min(xb, hi);
      if (b2 - a2 < 200 || xb - xa < 1) continue;
      const real = carve(o, k, a2, b2, xa, xb); if (!real) continue;
      pieces.push({ id: lb.id, len: real, axisLen: real, clearLen: real, ends: ['free', 'free'], segCount: 1, run: null, label: lb, sheet: lb.sheet, title: tt, layer: o.layer, p0: [a2, yRow], p1: [b2, yRow], how: 'leader' });
      done = true;
    }
    if (done) unmatched.splice(i, 1);
  }
  // d2) 墙檩立面常见画法：编号写在图顶部，一根引线竖着穿过几排檩条，在每排上画一道小斜杠 → 有斜杠的每一排、
  //     引线所在那一跨（相邻两条轴线/柱线之间）的构件都是这个编号；没有斜杠的排不归它
  { const AXL = /AXIS|轴|柱|COLU/i;
    const segOf = g => { const P = g.closed ? [...g.pts, g.pts[0]] : g.pts; const out = []; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], L = dist(a, b); if (L > 1) out.push({ a, b, L, layer: g.layer, tk: isTick(g) }); } return out; };
    const angOf = q => { let a = Math.atan2(q.b[1] - q.a[1], q.b[0] - q.a[0]); if (a < 0) a += Math.PI; if (a >= Math.PI) a -= Math.PI; return a; };
    const angD = (p, q) => { let d = Math.abs(angOf(p) - angOf(q)); return Math.min(d, Math.PI - d); };
    const segD = (pt, q) => { const dx = q.b[0] - q.a[0], dy = q.b[1] - q.a[1]; const t = Math.max(0, Math.min(1, ((pt[0] - q.a[0]) * dx + (pt[1] - q.a[1]) * dy) / (dx * dx + dy * dy || 1))); return dist(pt, [q.a[0] + t * dx, q.a[1] + t * dy]); };
    let nonMem = null; // 非构件图层的线段（引线、斜杠），用到时再建
    for (let i = unmatched.length - 1; i >= 0; i--) {
      const lb = unmatched[i]; if (lb.colPlan) continue; const h = lb.t.h;
      if (zoneIdAt.has(lb.t.p.map(v => Math.round(v)).join())) continue; // 檩条分区表表头里的编号管的是整列分区，不会再拉引线；旁边恰好有别的长线经过（剖切线、接图线）不能当它的引线
      if (!nonMem) { nonMem = []; for (const g of lines) if (!mset.has(g.layer) && !AXL.test(g.layer)) nonMem.push(...segOf(g)); }
      // 引线起点：从文字下方/旁边经过的线（文字下划线或从文字引出的线）
      const starts = nonMem.filter(q => q.L > 0.8 * h && !q.tk && segD(lb.c, q) <= 1.2 * h);
      let got = null;
      for (const s0 of starts) {
        // 沿同图层首尾相接的线走（最多 6 段）
        const path = [s0], seen = new Set([s0]); let ends = [s0.a, s0.b];
        for (let k = 0; k < 6; k++) { let nx = null; for (const q of nonMem) { if (seen.has(q) || q.layer !== s0.layer || q.L < 0.8 * h) continue; for (const e of ends) if (dist(q.a, e) < 50 || dist(q.b, e) < 50) { nx = q; break; } if (nx) break; }
          if (!nx) break; seen.add(nx); path.push(nx); ends = [nx.a, nx.b]; }
        // 每段引线上的小斜杠：同图层短线，中点在引线上，和引线斜交 25°~65°
        const ticks = [];
        for (const s of path) for (const q of nonMem) { if (q.layer !== s.layer && !q.tk || q.L < 0.15 * h || q.L > 1.5 * h || seen.has(q)) continue;
          const m = [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2]; if (segD(m, s) > Math.max(60, 0.1 * h)) continue;
          const d = angD(q, s); if (d < 0.43 || d > 1.14) continue; ticks.push({ m, s }); }
        if (ticks.length) { got = ticks; break; }
        // 没画斜杠的“范围引线”（广州2 屋面 15~16 轴 WLT1）：引线里有一段很长的直线，横穿 ≥3 根同图层、互相平行、和它大致垂直的构件线
        //   ——写法只有一处，图示是引线穿过的那几根：穿过的每一根、在引线所在那一跨（两侧最近的轴线之间）都按这个编号
        for (const s of path) { if (s.L < 10 * h) continue;
          const hit = allSegs.filter(q => q.L >= 1000 && angD(q, s) > 1.3 && (() => { const den = (s.b[0] - s.a[0]) * (q.b[1] - q.a[1]) - (s.b[1] - s.a[1]) * (q.b[0] - q.a[0]); if (Math.abs(den) < 1e-9) return false;
            const t = ((q.a[0] - s.a[0]) * (q.b[1] - q.a[1]) - (q.a[1] - s.a[1]) * (q.b[0] - q.a[0])) / den, u = ((q.a[0] - s.a[0]) * (s.b[1] - s.a[1]) - (q.a[1] - s.a[1]) * (s.b[0] - s.a[0])) / den; return t > 0.001 && t < 0.999 && u > 0.001 && u < 0.999; })());
          const byL = new Map(); for (const q of hit) (byL.get(q.layer) || byL.set(q.layer, []).get(q.layer)).push(q);
          const best = [...byL.values()].sort((a, b) => b.length - a.length)[0];
          if (!best || best.length < 3 || !mset.has(best[0].layer)) continue;
          const kind = specFor(lb.id, lb.sheet)?.spec?.kind; if (!kind) continue;
          const ux = (s.b[0] - s.a[0]) / s.L, uy = (s.b[1] - s.a[1]) / s.L;
          const xs = [...new Set(best.map(q => { const den = ux * (q.b[1] - q.a[1]) - uy * (q.b[0] - q.a[0]); const t = ((q.a[0] - s.a[0]) * (q.b[1] - q.a[1]) - (q.a[1] - s.a[1]) * (q.b[0] - q.a[0])) / den; return Math.round(t); }))];
          got = xs.map(t => ({ m: [s.a[0] + ux * t, s.a[1] + uy * t], s, range: true })); break; }
        if (got) break;
      }
      if (!got) continue;
      const tt = titleOf(lb.t.p); let done = false;
      for (const { m, s } of got) {
        // 斜杠处穿过的构件线（大致垂直于引线）
        const mem = allSegs.filter(q => q.L >= 1000 && segD(m, q) <= Math.max(60, 0.12 * h) && angD(q, s) > 1.05).sort((a, b) => segD(m, a) - segD(m, b))[0];
        if (!mem) continue;
        const ux = (mem.b[0] - mem.a[0]) / mem.L, uy = (mem.b[1] - mem.a[1]) / mem.L, T = p => (p[0] - mem.a[0]) * ux + (p[1] - mem.a[1]) * uy, N = p => -(p[0] - mem.a[0]) * uy + (p[1] - mem.a[1]) * ux;
        const tm = T(m);
        // 这一跨的两端：斜杠两侧最近的、和构件线相交的轴线/柱线；没有就到这根线（连同共线相接的线）的端头
        let lo = -Infinity, hi = Infinity;
        for (const c of segs) { if (!AXL.test(c.layer)) continue; const na = N(c.a), nb = N(c.b); if (na * nb > 0 || Math.abs(na - nb) < 1) continue;
          const f = na / (na - nb), tc = T([c.a[0] + f * (c.b[0] - c.a[0]), c.a[1] + f * (c.b[1] - c.a[1])]);
          if (tc < tm - 100 && tc > lo) lo = tc; if (tc > tm + 100 && tc < hi) hi = tc; }
        { const col = allSegs.filter(q => q.layer === mem.layer && Math.abs(N(q.a)) < 30 && Math.abs(N(q.b)) < 30).map(q => [Math.min(T(q.a), T(q.b)), Math.max(T(q.a), T(q.b))]).sort((a, b) => a[0] - b[0]);
          let r0 = null; for (const iv of col) { if (!r0) { if (iv[0] <= tm + 1 && iv[1] >= tm - 1) r0 = iv.slice(); continue; } }
          if (r0) { let ch = true; while (ch) { ch = false; for (const iv of col) { if (iv[0] < r0[0] && iv[1] >= r0[0] - 50) { r0[0] = iv[0]; ch = true; } if (iv[1] > r0[1] && iv[0] <= r0[1] + 50) { r0[1] = iv[1]; ch = true; } } }
            lo = Math.max(lo, r0[0]); hi = Math.min(hi, r0[1]); } }
        if (!isFinite(lo) || !isFinite(hi) || hi - lo < 300) continue;
        // 斜杠所在那根线上、这一跨里的构件：编号常写在长立面的一端，离本视图图名远、离旁边视图的图名近，所以不按“编号最近的图名”筛，按线本身归属的视图
        const items = [...pieces.map(o => ['p', o]), ...unlabeled.map(o => ['u', o])].filter(([, o]) => !o.dead && o.p0 && o.p1 && Math.abs(N(o.p0)) < 30 && Math.abs(N(o.p1)) < 30 && !o.title?.detail);
        for (const [k, o] of items) {
          const xa = Math.min(T(o.p0), T(o.p1)), xb = Math.max(T(o.p0), T(o.p1)), a2 = Math.max(xa, lo), b2 = Math.min(xb, hi);
          if (b2 - a2 < 200 || xb - xa < 1) continue;
          if (k === 'p' && o.label && o.label !== lb && (() => { const tl = T(o.label.at || o.label.c); return tl > lo && tl < hi; })()) continue; // 这一跨里自己有编号的不改
          const flip = (() => { let dx = o.p1[0] - o.p0[0], dy = o.p1[1] - o.p0[1]; if (dx < -1e-6 || (Math.abs(dx) <= 1e-6 && dy < 0)) { dx = -dx; dy = -dy; } return dx * ux + dy * uy < 0; })();
          const real = carve(o, k, a2, b2, xa, xb, flip); if (!real) continue;
          const P0 = [mem.a[0] + ux * a2 + 0, mem.a[1] + uy * a2], P1 = [mem.a[0] + ux * b2, mem.a[1] + uy * b2];
          pieces.push({ id: lb.id, len: real, axisLen: real, clearLen: real, ends: ['free', 'free'], segCount: 1, run: null, label: lb, sheet: lb.sheet, title: o.title || tt, layer: o.layer, p0: P0, p1: P1, how: got.some(g => g.range) ? 'thru' : 'tick' });
          done = true;
        }
      }
      if (done) unmatched.splice(i, 1);
    }
  }
  // e) 写在图顶部的“QL2 8~3轴”“QL3”：该跨（或这几跨）里所有没有自己编号的水平墙檩都用这个编号（逐排、逐跨）
  for (const bw of bayWide) {
    const items = [...pieces.map(o => ['p', o]), ...unlabeled.map(o => ['u', o])].filter(([, o]) => !o.dead && o.title === bw.tt && o.p0 && o.p1 && !o.how && Math.abs(o.p0[1] - o.p1[1]) < 30 && Math.max(o.p0[0], o.p1[0]) > bw.lo + 200 && Math.min(o.p0[0], o.p1[0]) < bw.hi - 200);
    // 只改与引线所指那根同图层、且没有被推断成其他截面类型（如门梁槽钢）的线
    const tp = leaderTarget(bw.lb) || bw.lb.c;
    const near = items.slice().sort((A, B) => Math.abs(A[1].p0[1] - tp[1]) - Math.abs(B[1].p0[1] - tp[1]))[0];
    const lay = near ? near[1].layer : null; const kind0 = specFor(bw.lb.id, bw.lb.sheet)?.spec?.kind;
    for (const [k, o] of items) {
      if (o.layer !== lay) continue;
      const oid = k === 'p' ? o.id : o.inferId; if (oid && oid !== bw.lb.id) { const kk = specFor(oid, bw.lb.sheet)?.spec?.kind; if (kk && kind0 && kk !== kind0) continue; }
      if (k === 'p' && o.label && (o.label.at || o.label.c)[0] > bw.lo && (o.label.at || o.label.c)[0] < bw.hi) continue; // 有自己编号的不覆盖
      const y = o.p0[1], xa = Math.min(o.p0[0], o.p1[0]), xb = Math.max(o.p0[0], o.p1[0]), lo = Math.max(xa, bw.lo), hi = Math.min(xb, bw.hi);
      if (hi - lo < 200 || xb - xa < 1) continue;
      const real = carve(o, k, lo, hi, xa, xb); if (!real) continue;
      const cuts = [lo, ...bw.axes.filter(x => x > lo + 500 && x < hi - 500), hi];
      for (let j = 0; j + 1 < cuts.length; j++) { const L = real * (cuts[j + 1] - cuts[j]) / (hi - lo);
        pieces.push({ id: bw.lb.id, len: L, axisLen: L, clearLen: L, ends: ['free', 'free'], segCount: 1, run: null, label: bw.lb, sheet: bw.lb.sheet, title: bw.tt, layer: o.layer, p0: [cuts[j], y], p1: [cuts[j + 1], y], how: 'bay' }); }
    }
  }
  for (let i = pieces.length - 1; i >= 0; i--) if (pieces[i].dead) pieces.splice(i, 1);
  for (let i = unlabeled.length - 1; i >= 0; i--) if (unlabeled[i].dead) unlabeled.splice(i, 1);

  // 7.9) 构件表 ↔ 详图 互相核对：焊接组合截面（如吊车梁）在构件图里通常画了立面，量出画出来的梁高，
  //      按“画的长度 ÷ 平面长度”得到的比例换算成实际梁高；和构件表差 5% 以上时按详图改腹板高，并提示
  for (const [id, arr] of specMap) {
    const sp0 = arr[0]?.spec; if (!sp0 || sp0.kind !== 'BU') continue;
    const planL = Math.max(0, ...pieces.filter(p => p.id === id && !p.title?.detail && p.len > 3000).map(p => p.len)); if (!planL) continue;
    const marks = texts.filter(t => t.text === id && !tableIdKeys.has(t.p.join(',')) && titleOf(t.p)?.detail);
    for (const t of marks) {
      const hs = segs.filter(q => (q.ang < 0.003 || q.ang > Math.PI - 0.003) && q.L > 3000 && q.a[1] > t.p[1] && q.a[1] < t.p[1] + 15000 && Math.min(q.a[0], q.b[0]) < t.p[0] && Math.max(q.a[0], q.b[0]) > t.p[0]);
      if (hs.length < 2) continue;
      // 取“等长平行线最多”的一组（梁立面的上下翼缘线），避免图框、表格长线干扰
      let fam = []; for (const q0 of hs) { const f = hs.filter(q => Math.abs(q.L - q0.L) < 0.03 * q0.L && Math.abs(Math.min(q.a[0], q.b[0]) - Math.min(q0.a[0], q0.b[0])) < 0.03 * q0.L); if (f.length > fam.length || (f.length === fam.length && q0.L > (fam[0]?.L || 0))) fam = f; }
      if (fam.length < 2) continue; const Lmax = Math.max(...fam.map(q => q.L));
      const ys = fam.map(q => q.a[1]); const Hd = Math.max(...ys) - Math.min(...ys); if (Hd <= 0) continue;
      const k = [1, 2, 2.5, 4, 5, 10, 20].map(k => ({ k, e: Math.abs(Lmax / k - planL) / planL })).sort((a, b) => a.e - b.e)[0]; if (k.e > 0.06) continue;
      const H = Hd / k.k; const pl = sp0.dims.plates; const web = pl.reduce((m, q) => q.w > m.w ? q : m, pl[0]); const fl = pl.filter(q => q !== web);
      // 详图画出的构件长度（加工长度）与平面线长相差不大时，按详图长度计（平面线常只画到柱边/轴线）
      const Ld = Math.round(Lmax / k.k / 5) * 5; for (const p of pieces) if (p.id === id && !p.title?.detail && Math.abs(p.len - Ld) / Ld < 0.06) { p.len = p.axisLen = p.clearLen = Ld; p.detLen = true; }
      const tot = web.w + fl.reduce((s2, q) => s2 + q.t, 0); if (Math.abs(H - tot) / tot < 0.05) break;
      const newW = Math.round((H - fl.reduce((s2, q) => s2 + q.t, 0)) / 10) * 10; if (newW <= 0) break;
      const plates = pl.map(q => q === web ? { w: newW, t: q.t } : q); const sp = { kind: 'BU', dims: { plates }, text: plates.map(q => `-${q.w}X${q.t}`).join('+') }; Object.assign(sp, sectionProps(sp));
      for (const a of arr) { a.spec = sp; a.remark = (a.remark ? a.remark + '；' : '') + `构件表腹板 ${web.w}，详图量得梁高约 ${Math.round(H)}，按详图取腹板 ${newW}`; }
      warnings.push(`${id}：构件表写腹板 -${web.w}X${web.t}，但构件详图画的梁高约 ${Math.round(H)} mm（详图长 ${Math.round(Lmax / k.k)} mm，比例 1:${k.k} 倍），按详图取腹板 -${newW}X${web.t}，请核对`);
      break;
    }
  }
  // 7.95) 门式刚架详图（“GJ1详图”）：构件没有编号，只在双线画的梁柱旁写截面（WH500X350X10X18、WH(600～450)X300X10X14）。
  //   比例：用图中两处标高文字（±0.000 / 14.000）的画出高差 ÷ 实际高差；
  //   每个截面文字配到附近“两条平行线、间距≈截面高×比例”的构件轮廓上，量出长度；榀数取平面图里同名刚架编号（GJ1）出现的次数
  const MEZZ_COL = /^(?:夹层|平台)\s*(?:钢|框架|框)?\s*柱$/;
  const elevSpec = [], frameParts = [], frameColMiss = [], frameTxt = [], frameDbg = [], secParts = [], addOns = [], frameDupIds = {}, frameBrk = [], frameHung = {}, hungNo = new Set();
  let framePerT = [], frameCnt = {}, frameIds = [], frameLabs = []; const footOff = [];
  // 轴号：视图里一排字高相同、排在同一高度（horiz）或同一竖列上的数字/字母（轴号圆圈里的字）；同一排里基本不重复
  const bubbleRow = (tx, re, horiz, minN = 3) => {
    // 分组用文字的插入点（同一排轴号对齐方式相同；“1/D”和“A”居中对齐时插入点相同，但估算的文字中心会因字数不同而错开）
    const cs = tx.filter(t => re.test((t.text || '').trim()) && Math.abs(Math.sin(t.rot || 0)) < 0.1).map(t => ({ s: t.text.trim(), c: textCenter(t), p: t.p, h: t.h }));
    const G = [];
    for (const u of cs) { const g = G.find(g => Math.abs(g.h - u.h) <= 0.12 * g.h && Math.abs(g.p[horiz ? 1 : 0] - u.p[horiz ? 1 : 0]) <= 0.4 * g.h); if (g) g.m.push(u); else G.push({ h: u.h, p: u.p, m: [u] }); }
    return G.filter(g => g.m.length >= minN && new Set(g.m.map(u => u.s)).size >= 0.8 * g.m.length).flatMap(g => g.m);
  };
  { const SEC = /^(?:格\s*)?(?:[2-4]\s*[:：]?\s*(?=H))?(?:WH|BH|H|B|□|十)\s*[\d(（]|^(?:方管|矩形管|矩管|箱[型形](?:柱|梁|截面)?)\s*[:：]?\s*[□B]?\s*\d{3}/i; /* “2H450x200x8x12”：格构柱两肢写在一起，也是刚架截面 */ const hasCraneTxt = texts.some(t => { const x = t.text || ''; return /轨顶|Gn\s*=|工作制级别/.test(x) || (/吊车梁|DCL\d/.test(x) && x.length <= 30); }); // 图上有吊车参数（轨顶标高、Gn=、工作制级别）或短的“吊车梁”标注才认吊车柱（总说明长段落里顺带提到吊车的不算）
    const frameTitles = titles.filter(t => /^(?:.*?)(YP?GJ|GJ|GJL|RF)-?\d+[a-z]?\s*(详图|立面图?|立面布置图|布置图)$|刚架详图|钢架详图/i.test(t.text.trim()) && !/^\d+\s*[-~～]\s*\d+\s*轴/.test(t.text));
    // 图名不按常见写法（“GJ-1 构件图”“GJ1（GJ1a）”“GJ-3 1:100 立面”等）但图名里有刚架编号、图面上又有 3 处以上 H/箱形截面文字的，
    //   按图面内容认作刚架立面（只认图名带刚架编号的，免得把剖面、平面里顺带画的梁当成刚架）
    { const cand = titles.filter(t => !frameTitles.includes(t) && /(?:^|[^A-Z])(YP?GJ|GJ|GJL|RF)-?\d{1,3}[a-z]?(?![0-9])/i.test(t.text) && !/平面|基础|柱脚|锚栓|支撑|檩条|墙面|屋面|节点|大样|示意|^\d+\s*[-~～]\s*\d+\s*轴/.test(t.text));
      if (cand.length) { const nSec = new Map(); for (const u of texts) { if (!SEC.test((u.text || '').trim())) continue; const v = viewAt(u.p); if (v && cand.includes(v)) nSec.set(v, (nSec.get(v) || 0) + 1); }
        for (const t of cand) if ((nSec.get(t) || 0) >= 3) { frameTitles.push(t); t.byContent = true; } } }
    // “5、17、30轴墙架柱布置图”：在这几根轴的刚架中间另立的墙架柱、隔墙柱，图上只写截面不写编号，画法和刚架立面一样，按刚架立面读；
    //   图里照样画出的那榀刚架的梁柱不重复算，只留刚架里没有的柱和柱间的系杆、支撑，数量 = 图名里的轴线数
    for (const t of titles) { if (t.detail || frameTitles.includes(t)) continue; const m = /^((?:\d{1,3}|[A-Z]{1,2})(?:\s*轴?\s*[、,，和及与&]\s*(?:\d{1,3}|[A-Z]{1,2}))*)\s*轴线?\s*(?:防火)?(?:隔墙柱?|墙架柱|隔墙墙架柱)\s*(?:结构)?(?:立面)?(?:布置)?图$/.exec(t.text.trim());
      if (m) { t.wallCols = m[1].match(/\d{1,3}|[A-Z]{1,2}/g); frameTitles.push(t); } }
    // 刚架立面图里每榀只在图下方写“GJ-01  1:100”（编号 + 比例），不另写图名：这种编号也当作一榀刚架的图名
    const FIDRE = /^(YP?GJ|GJ|GJL|RF)-?\d+[a-z]?$/i;
    const bareFT = texts.filter(t => FIDRE.test(t.text.trim()) && Math.abs(Math.sin(t.rot || 0)) < 0.1 && texts.some(u => /^1\s*[:：]\s*\d+$/.test(u.text.trim()) && Math.abs(u.p[1] - t.p[1]) < t.h && u.p[0] > t.p[0] && u.p[0] - t.p[0] < 12 * t.h))
      .map(t => ({ text: t.text.trim(), p: t.p, h: t.h, bare: true, detail: true }));
    const lvl = s0 => { const m = /^\s*[±+]?(-?\d+\.\d{3})\s*$/.exec(s0); return m ? parseFloat(m[1]) : null; };
    const HARD3 = /(DIM|标注|轴|AXIS|TEXT|文字|说明|表格|TAB|TK|图框|PUB|HATCH|填充|引线|LEAD|符号|DEFPOINTS|^_TCH|焊缝|字符串|修改|REV|云线|THIN)/i; // THIN：天正/PKPM 的细线层（标高符号、折断线），不是构件轮廓
    // 刚架立面要用到较短的线（端板、翼缘断开处的小段），单独按 100 起拆线段
    const fsegs = []; for (const g of lines) { if (HARD3.test(g.layer)) continue; const P0 = g.closed ? [...g.pts, g.pts[0]] : g.pts;
      for (let i = 0; i + 1 < P0.length; i++) { if (g.arcSeg && g.arcSeg.has(i)) continue; const a = P0[i], b = P0[i + 1], L = dist(a, b); if (L < 100) continue;
        let ang = Math.atan2(b[1] - a[1], b[0] - a[0]); if (ang < 0) ang += Math.PI; if (ang >= Math.PI - 1e-9) ang -= Math.PI; fsegs.push({ a, b, L, ang, layer: g.layer, closed: g.closed }); } }
    const depthOk = sp => sp && sp.dims && (sp.dims.h || sp.dims.hs) && /^(H|H2|BOX|CROSS|I|CH)$/.test(sp.kind);
    // 截面文字常写在构件旁边、用“下划线 + 斜引线”指向构件（引线和文字同图层，或在引线层）：沿引线走到末端，从末端找构件，
    // 横竖按末端旁边构件轮廓线的走向定（文字本身总是横写，不能按文字方向定）
    const secLay = new Set(texts.filter(t => SEC.test((t.text || '').trim())).map(t => t.layer));
    const secLeadSegs = []; for (const g of lines) { if (!secLay.has(g.layer) && !/LEAD|引线/i.test(g.layer)) continue; const P0 = g.closed ? [...g.pts, g.pts[0]] : g.pts;
      for (let i = 0; i + 1 < P0.length; i++) { const a = P0[i], b = P0[i + 1], L = dist(a, b); if (L < 1) continue; let ang = Math.atan2(b[1] - a[1], b[0] - a[0]); if (ang < 0) ang += Math.PI; if (ang >= Math.PI - 1e-9) ang -= Math.PI; secLeadSegs.push({ a, b, L, ang, layer: g.layer }); } }
    const sDist = (pt, q) => { const dx = q.b[0] - q.a[0], dy = q.b[1] - q.a[1]; const t = Math.max(0, Math.min(1, ((pt[0] - q.a[0]) * dx + (pt[1] - q.a[1]) * dy) / (dx * dx + dy * dy || 1))); return dist(pt, [q.a[0] + t * dx, q.a[1] + t * dy]); };
    const secLeader = t => { const h = t.h || 300, rot = t.rot || 0, ux = Math.cos(rot), uy = Math.sin(rot), nx = -uy, ny = ux, c = textCenter(t);
      const W = t.text.length * h * (t.xs || 0.7) * 0.9, cu = c[0] * ux + c[1] * uy, base = c[0] * nx + c[1] * ny - 0.5 * h, r0 = ((rot % Math.PI) + Math.PI) % Math.PI;
      const ul = secLeadSegs.find(q => { let da = Math.abs(q.ang - r0); da = Math.min(da, Math.PI - da); if (da > 0.02 || q.L > 1.6 * W + h) return false;
        const m = [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2], d = m[0] * nx + m[1] * ny - base; if (d < -0.6 * h || d > 0.15 * h) return false;
        const a = q.a[0] * ux + q.a[1] * uy, b = q.b[0] * ux + q.b[1] * uy; return Math.min(Math.max(a, b), cu + W / 2) - Math.max(Math.min(a, b), cu - W / 2) >= 0.5 * Math.min(W, q.L); });
      if (!ul) return null; let best = null;
      for (const st of [ul.a, ul.b]) { let pt = st, n = 0; const seen = new Set([ul]);
        for (let k2 = 0; k2 < 3; k2++) { const q = secLeadSegs.find(q => !seen.has(q) && q.layer === ul.layer && (dist(q.a, pt) < 0.2 * h || dist(q.b, pt) < 0.2 * h)); if (!q) break; seen.add(q); pt = dist(q.a, pt) < dist(q.b, pt) ? q.b : q.a; n++; }
        if (n && dist(pt, c) > 1.5 * h && (!best || dist(pt, c) > dist(best, c))) best = pt; }
      return best; };
    const mkLb = t => { const le = secLeader(t);
      if (le) { const nr = fsegs.filter(q => sDist(le, q) < 3 * (t.h || 300)).sort((a, b) => sDist(le, a) - sDist(le, b))[0];
        if (nr) { const v = Math.abs(nr.b[1] - nr.a[1]) > Math.abs(nr.b[0] - nr.a[0]); return { text: t.text.trim(), sp: parseSpec(t.text), c: le, vert: v, rot: v ? Math.PI / 2 : 0, t, lead: true }; } }
      return { text: t.text.trim(), sp: parseSpec(t.text), c: textCenter(t), vert: Math.abs(Math.sin(t.rot || 0)) > 0.7, rot: t.rot || 0, t }; };
    const done = new Set(); let annSegs = null;
    const partialRef = [];
    for (const ft of frameTitles.concat(bareFT)) {
      const fid = (/(YP?GJ|GJ|GJL|RF)-?\d+[a-z]?/i.exec(ft.text) || [])[0]; const key = ft.text + '|' + sheetOf(ft.p); if (done.has(key)) continue; done.add(key);
      const shF = sheetOf(ft.p);
      // 图名正上方的地坪线（±0.000 那条通长横线）有多长，刚架就有多宽：分区判不清时按这条线定左右范围（多跨刚架宽 100 多米，不能只看左右 35 m），
      // 上方再碰到别的图名就到此为止
      let gx0 = ft.p[0] - 35000, gx1 = ft.p[0] + 35000, gy1 = ft.p[1] + 60000;
      if (!ft.bare) { const h0 = ft.h || 500; let bestG = null;
        for (const g of lines) { const P0 = g.closed ? [...g.pts, g.pts[0]] : g.pts; for (let i = 0; i + 1 < P0.length; i++) { const a = P0[i], b = P0[i + 1];
          if (Math.abs(a[1] - b[1]) > 1 || Math.abs(a[0] - b[0]) < 20000) continue; const y = a[1]; if (y < ft.p[1] || y > ft.p[1] + 6 * h0) continue;
          if (Math.min(a[0], b[0]) > ft.p[0] || Math.max(a[0], b[0]) < ft.p[0]) continue; if (!bestG || y < bestG.y) bestG = { y, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]) }; } }
        if (bestG && bestG.x1 - bestG.x0 > 70000) { gx0 = Math.min(gx0, bestG.x0 - 3000); gx1 = Math.max(gx1, bestG.x1 + 3000);
          for (const o of titles) { if (o === ft || sheetOf(o.p) !== shF || o.p[0] < bestG.x0 || o.p[0] > bestG.x1) continue; if (o.p[1] > ft.p[1] + 3 * h0 && o.p[1] < gy1) gy1 = o.p[1]; } } }
      const own = ft.bare
        // 编号式图名：这张图上，图名上方、离它最近的那一榀（上下、左右相邻的几榀各归各的编号）
        ? p => { if (sheetOf(p) !== shF || p[1] < ft.p[1] || p[1] > ft.p[1] + 60000) return false; const sc = q => (p[1] - q.p[1]) + 0.3 * Math.abs(p[0] - q.p[0]);
            return !bareFT.some(q => q !== ft && sheetOf(q.p) === shF && q.p[1] < p[1] && sc(q) < sc(ft)); }
        // 图纸分区（viewAt）明确归到这张刚架图的，按分区算，不限左右 35 m（多跨刚架一榀宽 100 多米）；明确归到别的图名的不算
        : p => { if (sheetOf(p) !== shF || p[1] < ft.p[1] || p[1] > ft.p[1] + 60000) return false;
            const vw = viewAt(p); if (vw) return vw === ft; if (p[0] < gx0 || p[0] > gx1 || p[1] > gy1) return false;
            const o = titleOf(p); return !o || o === ft || !(Math.abs(o.p[0] - p[0]) < 8000 && p[1] - o.p[1] < 10000 && p[1] - o.p[1] > -1000); }; // 旁边小大样（如柱顶大样）紧挨着的不算
      const tx = texts.filter(t => own(t.p) && t.p[1] > ft.p[1]);
      // 截面文字漏写了“H”（同一榀里别的写“H500x250x6x12”，山墙梁只写“500x200x6x10”）：四个数、腹板比翼缘薄，也是刚架截面
      const SEC0 = /^\d{3,4}(?:\s*[~～]\s*\d{3,4})?\s*[xX×*]\s*(\d{3})\s*[xX×*]\s*(\d{1,2})\s*[xX×*]\s*(\d{1,2})$/, noH = t => { const m = SEC0.exec(t.text.trim()); return m && +m[2] >= 4 && +m[2] <= +m[3] && +m[3] <= 50; };
      const secs = tx.filter(t => (SEC.test(t.text.trim()) || noH(t)) && depthOk(parseSpec(t.text)));
      const brc = tx.filter(t => { const sp = parseSpec(t.text); return sp && /^(ROD|PIPE|L)$/.test(sp.kind) && !/[一-龥]{3,}/.test(t.text.replace(/圆钢|圆管|钢管|角钢/g, '')); });
      const lv = tx.map(t => ({ v: lvl(t.text), y: t.p[1] })).filter(o => o.v !== null);
      frameDbg.push({ t: ft.text, tx: tx.length, lv: lv.length, secs: secs.length, brc: brc.length });
      // 只画了一部分、其余写“见GJ1”的刚架详图（夹层、披跨那一段不同，别的和 GJ1 一样）：记下参照的那榀，循环完后把参照榀没重画的构件补进来
      { // “见GJx”要离本图名最近（在它上方、按 竖距+0.5×横距 比，比别的刚架图名都近），旁边局部详图里的“见GJx”不算本榀的
        const nearFT = p => { let b = null, bd = Infinity; for (const o of frameTitles.concat(bareFT)) { if (sheetOf(o.p) !== shF) continue; const dy = p[1] - o.p[1]; if (dy < -1000) continue; const dd = dy + 0.5 * Math.abs(p[0] - o.p[0]); if (dd < bd) { bd = dd; b = o; } } return b; };
        const refs = tx.filter(t => nearFT(t.p) === ft).map(t => /^见\s*((?:YP?GJ|GJ|GJL|RF)-?\d+[a-z]?)$/i.exec((t.text || '').trim())).filter(Boolean).map(m => m[1]);
        if (fid && refs.length) { const cnt = {}; for (const r of refs) cnt[nidF(r)] = (cnt[nidF(r)] || 0) + 1; const base = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
          if (base !== nidF(fid)) partialRef.push({ fid, base, ft, shF }); } }
      if (!secs.length) continue;
      const pool = fsegs.filter(q => own(q.a) && own(q.b));
      const L1all = secs.map(mkLb), L2 = brc.map(mkLb);
      // 截面旁注“仅适用于X轴”（写在同一行括号里，或紧挨着另起一行）：这个截面只有这几根轴线上的那几榀才有。
      //   同一段构件旁边另有不带条件的截面（一般写在构件另一侧）→ 带条件的是替换截面，不是另外一段：不参加分段，记在主截面上，按轴线数分榀
      for (const l of L1all) { l.only = axisOnly(l.text); if (l.only) continue; const h = l.t.h || 300, r0 = l.t.rot || 0, cs = Math.cos(r0), sn = Math.sin(r0);
        const nt = tx.filter(u => u !== l.t && !parseSpec(u.text) && (axisOnly(u.text) || []).length && Math.abs(Math.sin((u.rot || 0) - r0)) < 0.1).map(u => { const dx = u.p[0] - l.t.p[0], dy = u.p[1] - l.t.p[1]; return { u, a: dx * cs + dy * sn, d: -dx * sn + dy * cs }; })
          .filter(o => Math.abs(o.a) < 6 * h && o.d < -0.3 * h && o.d > -2.2 * h).sort((a, b) => Math.abs(b.d) < Math.abs(a.d) ? 1 : -1)[0]; if (nt) l.only = axisOnly(nt.u.text); }
      const spanLb = l => { const h = l.t.h || 300, W = l.text.length * h * 0.6, r0 = l.t.rot || 0, c = textCenter(l.t); return { u: c[0] * Math.cos(r0) + c[1] * Math.sin(r0), v: -c[0] * Math.sin(r0) + c[1] * Math.cos(r0), W, h, r0 }; };
      const L1 = L1all.filter(l => { if (!l.only || l.lead) return true; const a = spanLb(l); let best = null;
        for (const o of L1all) { if (o === l || o.only || o.sp.kind !== l.sp.kind) continue; const b = spanLb(o); if (Math.abs(Math.sin(a.r0 - b.r0)) > 0.1) continue;
          const ov = Math.min(a.u + a.W / 2, b.u + b.W / 2) - Math.max(a.u - a.W / 2, b.u - b.W / 2), dv = Math.abs(a.v - b.v); if (ov < 0.5 * Math.min(a.W, b.W) || dv > 6 * a.h) continue; if (!best || dv < best.dv) best = { o, dv }; }
        if (!best) return true; (best.o.alts = best.o.alts || []).push(l); return false; });
      // 端板外伸、加劲肋处的翼缘小段（<150mm×比例）会把相邻两根构件的翼缘线连成一根，分不出拼接处：量构件时不用这些小段
      const poolK = kk => pool.filter(q => q.L >= 150 * kk);
      if (opt.dbgFrame && opt.dbgFrame === fid) frameDbg.push({ dbg: true, pool: pool.map(q => [q.a, q.b, q.layer]), labels: L1.map(l => [l.text, l.c]) });
      let k = null, res = null;
      if (lv.length >= 2) { lv.sort((a, b) => a.v - b.v); const lo = lv[0], hi = lv[lv.length - 1];
        if (hi.v - lo.v >= 2) { const kRaw = (hi.y - lo.y) / ((hi.v - lo.v) * 1000); const k0 = [1, 2, 2.5, 4, 5, 10, 20, 25].reduce((a, b) => Math.abs(b - kRaw) < Math.abs(a - kRaw) ? b : a, 1);
          if (Math.abs(k0 - kRaw) / k0 <= 0.08) { k = k0; res = frameMembersOf(poolK(k), L1, k); } } }
      if (k === null) { // 没有标高文字：逐个比例试，取截面文字配上轮廓最多的那个（至少一半配上）
        let bestN = 0; for (const k1 of [1, 2, 2.5, 4, 5, 10, 20, 25]) { const r1 = frameMembersOf(poolK(k1), L1, k1); const n1 = r1.parts.filter(q => q.lev === 2).length; if (n1 > bestN) { bestN = n1; k = k1; res = r1; } }
        if (bestN < secs.length / 2) { frameDbg.push({ t: ft.text, noScale: true, bestN }); continue; } }
      // 双肢格构柱单独认（两肢 + 缀条），认出来的不再当普通柱配一次
      { const L2H = L1.filter(l => l.sp?.mult >= 2 && l.sp.kind === 'H'), LC = L2H.length ? latticeCols(poolK(k).concat(pool.filter(q => q.L < 150 * k)), L2H, k) : [];
        if (LC.length) { const got = new Set(LC.map(c => c.lb)), keepL = L1.filter(l => !got.has(l)); res = frameMembersOf(poolK(k), keepL, k);
          for (const c of LC) { const top = c.y1; for (const q of res.parts) { if (q.H || !q.geom?.length) continue; const xs = q.geom.flatMap(g => [g[0], g[2]]), ys = q.geom.flatMap(g => [g[1], g[3]]), cx = (Math.min(...xs) + Math.max(...xs)) / 2; if (cx > c.x1 - 0.7 * c.w * k && cx < c.x2 + 0.7 * c.w * k && Math.min(...ys) > top - 2500 * k) q.onLat = true; }
            res.parts.push({ text: c.lb.text, sp: c.lb.sp, len: c.len, H: false, depth: c.lat.H, lev: 2, weak: false, jumps: 0, geom: c.geom, lb: c.lb, lat: c.lat }); } } }
      frameDbg.push({ t: ft.text, k, secs: secs.length, used: res.parts.length, unmatched: res.unmatched.map(u => u.text) });
      // 柱脚比 ±0.000 低多少：立面里 ±0.000 标高文字下面那条通长横线，到柱轮廓最低点的画出距离 ÷ 比例。夹层平面、柱平面上的柱没写柱底标高时按它起算
      { const z = tx.filter(t => lvl(t.text) === 0), fc = res.parts.filter(q => !q.H && q.geom?.length).map(q => ({ x: (q.geom[0][0] + q.geom[0][2]) / 2, y: Math.min(...q.geom.flatMap(g => [g[1], g[3]])) })), fMin = Math.min(...fc.map(c => c.y)), feet = fc.filter(c => c.y - fMin <= 120 * k);
        if (z.length && feet.length) { const zt = z[0], h = zt.h || 300; let y0 = null;
          for (const g of lines) { if (/图框|TK|TITLE|FRAME|表格|DIM|标注/i.test(g.layer || '')) continue; const P0 = g.closed ? [...g.pts, g.pts[0]] : g.pts; for (let i = 0; i + 1 < P0.length; i++) { const a = P0[i], b = P0[i + 1]; if (Math.abs(a[1] - b[1]) > 1 || Math.abs(a[0] - b[0]) < 5000 * k || a[1] > zt.p[1] + 0.3 * h || a[1] < zt.p[1] - 3 * h || feet.filter(c => c.x >= Math.min(a[0], b[0]) - 500 * k && c.x <= Math.max(a[0], b[0]) + 500 * k).length < 0.5 * feet.length) continue; if (y0 === null || a[1] > y0) y0 = a[1]; } }
          if (y0 !== null) for (const c of feet) footOff.push(Math.round((y0 - c.y) / k / 5) * 5); } }
      frameTxt.push({ frame: fid || ft.text, title: ft.text, sheet: shF, texts: secs.map(t => t.text.trim()), unmatched: res.unmatched.map(u => u.text) });
      { const hg = hungOf(poolK(k), lines, res.parts, res.unmatched, fid || ft.text, k); if (hg) frameHung[nidF(fid || ft.text)] = { ...hg, frame: fid || ft.text }; else if (fid && res.parts.some(q => !q.H)) hungNo.add(nidF(fid)); }
      { const fm = frameColGraph(poolK(k), res.parts, tx.filter(t => /^[A-Z]*GZ-?\d/.test((t.text || '').trim())), k, tx.filter(t => { const sp = parseSpec((t.text || '').replace(/^\s*\+\s*/, '')); return sp && sp.wPerM > 0; })); if (fm.length) frameColMiss.push({ frame: fid || ft.text, title: ft.text, sheet: shF, cols: fm }); }
      // 编号式图名的刚架归到本张图的图名（“刚架立面图（三）”）下；最下面一榀的编号常在图签图名下方，按就近的同类图名归
      const title = ft.bare ? (() => { const t0 = titleOf(ft.p); if (t0 && /刚架|钢架/.test(t0.text)) return t0;
        const cs = titles.filter(t => sheetOf(t.p) === shF && /刚架|钢架/.test(t.text) && !/^(YP?GJ|GJ|GJL|RF)-?\d/i.test(t.text.trim())).sort((a, b) => dist(a.p, ft.p) - dist(b.p, ft.p));
        return cs[0] || t0 || ft; })() : ft;
      // 每根柱在哪条字母轴上（刚架立面下方的 A、B、C、D、1/D 轴号）：用来和柱间支撑立面、雨篷立面里画的同一根柱对上
      const letB = bubbleRow(tx, /^(\d+\/)?[A-Z]{1,2}$/, true, 2);
      const gridOfX = x => { if (!letB.length) return null; const s = letB.slice().sort((a, b) => Math.abs(a.c[0] - x) - Math.abs(b.c[0] - x)); return s[0].s; };
      // 最外两根柱的位置：两端都在柱外皮以外的梁是外挑梁（雨篷梁、挑檐梁），斜杆是挂外挑梁的拉杆
      const colX = res.parts.filter(q => !q.H && q.geom && q.geom.length).flatMap(q => q.geom.flatMap(g => [g[0], g[2]])).filter(Number.isFinite);
      const xL = colX.length ? Math.min(...colX) : null, xR = colX.length ? Math.max(...colX) : null;
      const outsideX = xs => xL !== null && xs.length > 0 && (Math.min(...xs) >= xR - 50 * k || Math.max(...xs) <= xL + 50 * k);
      // 柱外侧在哪一边（左/右），外挑梁在柱高的什么位置（0 = 柱底，1 = 柱顶）：用来和平面图里另标编号的外挑梁核对是不是同一批
      const sideX = xs => !outsideX(xs) ? null : Math.min(...xs) >= xR - 50 * k ? 'R' : 'L';
      const colY = res.parts.filter(q => !q.H && q.geom && q.geom.length).flatMap(q => q.geom.flatMap(g => [g[1], g[3]])).filter(Number.isFinite);
      const yB = colY.length ? Math.min(...colY) : null, yT = colY.length ? Math.max(...colY) : null;
      const relHOf = ys => yB === null || yT - yB < 1 || !ys.length ? null : +(((ys.reduce((a, b) => a + b, 0) / ys.length) - yB) / (yT - yB)).toFixed(2);
      // 梁压在柱顶上（v73）：柱顶端板是一对比柱身宽、两边都伸出柱外皮的短横线，端板往上到梁上翼缘那段竖线是梁里对着柱翼缘的加劲肋，不是柱。
      //   柱长量到梁顶的，截到端板。梁从侧面接柱（端板竖放）时柱里的横线不会伸出柱外皮，不截
      { const cs = res.parts.filter(q => !q.H && q.geom?.length && !q.lat).map(q => { const xs = q.geom.flatMap(g => [g[0], g[2]]), ys = q.geom.flatMap(g => [g[1], g[3]]); return { q, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; });
        const hz0 = pool.filter(q => Math.abs(q.a[1] - q.b[1]) <= 0.5 * k).map(q => ({ y: q.a[1], x0: Math.min(q.a[0], q.b[0]), x1: Math.max(q.a[0], q.b[0]) }));
        const vt0 = pool.filter(q => Math.abs(q.a[0] - q.b[0]) <= 0.5 * k && q.L >= 1000 * k).map(q => ({ x: q.a[0], y0: Math.min(q.a[1], q.b[1]), y1: Math.max(q.a[1], q.b[1]) }));
        for (const c of cs) { const dp = Math.max(c.q.depth, 200 * k), hw = dp / 2, gx0 = c.q.geom.reduce((b, g) => Math.abs(g[3] - g[1]) > Math.abs(b[3] - b[1]) ? g : b)[0]; // 记录的线可能是柱的一条翼缘线：按截面高找到另一条，定出柱中心
          const vn = vt0.filter(v => Math.abs(v.x - gx0) <= 1.1 * dp && Math.min(v.y1, c.y1) - Math.max(v.y0, c.y0) >= 1000 * k), at = x => vn.some(v => Math.abs(v.x - x) <= Math.max(8 * k, 0.03 * dp)), cx = [gx0, gx0 - hw, gx0 + hw].find(x => at(x - hw) && at(x + hw)); if (cx === undefined) continue; if (cs.some(o => o !== c && Math.abs((o.x0 + o.x1) / 2 - cx) <= 600 * k && o.y1 > c.y1 + 200 * k)) continue; // 只看最上面一段
          const h = hz0.filter(z => z.y < c.y1 - 150 * k && z.y > c.y1 - 1700 * k && z.x0 <= cx - hw - 40 * k && z.x1 >= cx + hw + 40 * k && z.x1 - z.x0 <= dp + 1300 * k).sort((a, b) => b.y - a.y);
          if (h.length < 2 || h[0].y - h[h.length - 1].y > 120 * k && !h.some((z, i) => i && h[0].y - z.y <= 80 * k)) continue; const y = Math.min(...h.filter(z => h[0].y - z.y <= 80 * k).map(z => z.y)), cut = (c.y1 - y) / k;
          if (cut > 0.3 * c.q.len) continue; c.q.len -= cut; c.q.topCut = Math.round(cut); for (const g of c.q.geom) { if (g[1] > y) g[1] = y; if (g[3] > y) g[3] = y; } } }
      // 立面里用引线写着“夹层钢柱”“平台柱”的：引线指到的那根柱（或通高柱的下段，到夹层梁顶为止）是夹层平面图里另有编号的柱。
      //   这里只记下段到哪儿为止（mezz.y），夹层平面图同一位置真的有柱编号时才把刚架柱截短（见“夹层柱和刚架柱分段”）；没写截面的柱不再当漏柱报
      for (const t of tx) { if (!MEZZ_COL.test((t.text || '').trim())) continue; const W0 = t.text.trim().length * (t.h || 300) * (t.xs || 0.7) * 1.25, tip = leaderTip({ t, c: [t.p[0] + W0 / 2, t.p[1] + (t.h || 300) / 2] }); if (!tip) continue; /* 汉字是全宽字，按全宽估字尾，右边出去的引线才认得到 */ const fm = frameColMiss[frameColMiss.length - 1];
        if (fm && fm.frame === (fid || ft.text) && fm.sheet === shF) { const c = fm.cols.find(c => Math.abs(c.x - tip[0]) <= (c.w / 2 + 60) * k && tip[1] > c.y - 50 * k && tip[1] < c.y + (c.len + 200) * k); if (c) { c.mezz = true; continue; } }
        const q = res.parts.filter(q => !q.H && !q.lat && q.geom?.length).map(q => { const xs = q.geom.flatMap(g => [g[0], g[2]]), ys = q.geom.flatMap(g => [g[1], g[3]]); return { q, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; })
          .filter(c => { const w = Math.max(c.q.depth, 200 * k); return tip[0] >= c.x0 - Math.max(60 * k, c.x1 - c.x0 < 0.5 * w ? w : 0) && tip[0] <= c.x1 + Math.max(60 * k, c.x1 - c.x0 < 0.5 * w ? w : 0) && tip[1] > c.y0 && tip[1] < c.y1; }).sort((a, b) => Math.abs((a.x0 + a.x1) / 2 - tip[0]) - Math.abs((b.x0 + b.x1) / 2 - tip[0]))[0];
        if (!q || q.q.mezz) continue;
        // 引线所指点上方第一根横梁（通到柱边、长 1 m 以上）：上下翼缘几条平行线；柱轮廓线在这几条线的高度上断开（变截面从这里起）的，取断开处；否则取最高的一对翼缘线（两条线相距一块翼缘板厚）的上皮——再往上单独一条线是楼板面，不算
        const hz = pool.filter(g => Math.abs(g.a[1] - g.b[1]) <= 0.5 * k && g.L >= 1000 * k && Math.min(g.a[0], g.b[0]) <= q.x1 + 60 * k && Math.max(g.a[0], g.b[0]) >= q.x0 - 60 * k && g.a[1] > tip[1] + 200 * k && g.a[1] < q.y1 - 700 * k).map(g => g.a[1]).sort((a, b) => a - b);
        if (!hz.length) continue; const cl = hz.filter(y => y - hz[0] <= 1200 * k), brk = pool.filter(g => Math.abs(g.a[1] - g.b[1]) >= 300 * k && Math.abs((g.a[0] + g.b[0]) / 2 - (q.x0 + q.x1) / 2) <= Math.max(q.q.depth, 200 * k) * 1.2).flatMap(g => [g.a[1], g.b[1]]).filter(y => cl.some(z => Math.abs(z - y) <= 5 * k) && y > cl[0] + 100 * k);
        const fl = cl.filter(y => cl.some(z => y - z >= 4 * k && y - z <= 45 * k)); const y = brk.length ? Math.max(...brk) : fl.length ? fl[fl.length - 1] : cl[cl.length - 1]; q.q.mezz = { y, low: Math.round((y - q.y0) / k / 5) * 5 }; }
      for (const q of res.parts) {
        if (q.len < 300) continue;
        const gx = !q.H ? (q.geom && q.geom[0] ? (q.geom[0][0] + q.geom[0][2]) / 2 : q.lb.c[0]) : null;
        const gxs = (q.geom || []).flatMap(g => [g[0], g[2]]).filter(Number.isFinite), out = q.H && outsideX(gxs);
        // 吊车柱：柱身中段（离柱底 20%~90% 高度）一侧伸出牛腿——同一侧有两条以上贴着柱外皮、向外伸 150~2000 mm 的水平短线，上下间距 150~1500 mm（牛腿上下翼缘）
        let craneCol;
        if (hasCraneTxt && !q.H && q.geom && q.geom.length) { const xs = q.geom.flatMap(g => [g[0], g[2]]), ys = q.geom.flatMap(g => [g[1], g[3]]), cx0 = Math.min(...xs), cx1 = Math.max(...xs), cy0 = Math.min(...ys), cy1 = Math.max(...ys), Hc = cy1 - cy0;
          if (Hc > 3000 * k) for (const side of [-1, 1]) { const ex = side < 0 ? cx0 : cx1, tol = Math.max(30 * k, 0.04 * (cx1 - cx0));
            const ys2 = fsegs.filter(f => (f.ang < 0.02 || f.ang > Math.PI - 0.02) && f.L >= 150 * k && f.L <= 2000 * k && f.a[1] > cy0 + 0.2 * Hc && f.a[1] < cy0 + 0.9 * Hc && (() => { const xa = Math.min(f.a[0], f.b[0]), xb = Math.max(f.a[0], f.b[0]); return side < 0 ? Math.abs(xb - ex) <= tol : Math.abs(xa - ex) <= tol; })()).map(f => f.a[1]).sort((u, v) => u - v);
            if (ys2.some((y, i) => ys2.slice(i + 1).some(y2 => y2 - y >= 150 * k && y2 - y <= 1500 * k))) { craneCol = true; break; } }
          // 或者柱身中段旁边（离柱外皮 1500 mm 内）画了吊车梁的截面（图层名带“吊车”/“DCL”）
          if (!craneCol) craneCol = fsegs.some(f => /吊车|DCL|CRANE/i.test(f.layer || '') && f.a[1] > cy0 + 0.2 * Hc && f.a[1] < cy0 + 0.95 * Hc && Math.min(Math.abs(f.a[0] - cx0), Math.abs(f.a[0] - cx1), Math.abs(f.b[0] - cx0), Math.abs(f.b[0] - cx1)) <= 1500 * k) || undefined; }
        if (q.lat || q.onLat) craneCol = undefined; // 格构柱和它上面的上柱：吊车梁坐在肩梁上，肩梁单独算，不按“吊车柱”加大附件比例
        let lat; if (q.lat) { const lc = q.lb.c, nr = (re, r) => tx.filter(t => re.test((t.text || '').trim()) && Math.abs(t.p[0] - lc[0]) < r * k && Math.abs(t.p[1] - lc[1]) < 6000 * k).sort((a, b) => dist(textCenter(a), lc) - dist(textCenter(b), lc))[0];
          const zt = nr(/HZT|XZT|缀条/i, 2500), sH = zt && /(?:HZT|横缀条)\s*[:：]?\s*([^+，,；;]+)/i.exec(zt.text), sD = zt && /(?:XZT|斜缀条)\s*[:：]?\s*([^+，,；;]+)/i.exec(zt.text);
          const gz = nr(/^[A-Z]*GZ-?\d{1,3}[a-z]?$/, 3000);
          lat = Object.assign({}, q.lat, { hTxt: sH ? sH[1].trim() : '', dTxt: sD ? sD[1].trim() : '', gz: gz ? gz.text.trim() : '' }); }
        frameParts.push({ frame: fid || ft.text, vert: !q.H, title, sheet: shF, spec: q.sp, len: Math.round(q.len / 5) * 5, scale: k, text: q.text, weak: q.weak, lev: q.lev, depth: Math.round(q.depth), jumps: q.jumps, p: q.lb.t.p, geom:q.geom, sectionAxes:letB.map(b=>[b.s,b.c[0]]), gx, grid: gx !== null ? gridOfX(gx) : null, outside: out || undefined, crane: craneCol, lat, onLat: q.onLat || undefined, mezz: q.mezz || undefined, topCut: q.topCut || undefined, only: q.lb.only || undefined, alts: q.lb.alts ? q.lb.alts.map(l => ({ sp: l.sp, text: l.text, only: l.only, p: l.t.p })) : undefined,
          side: out ? sideX(gxs) : undefined, relH: out ? relHOf((q.geom || []).flatMap(g => [g[1], g[3]]).filter(Number.isFinite)) : undefined }); }
      // 十字形组合柱（柱下段写两行“H600x450x16x25 / +H600x300x14x20”）：第一行和上面同截面的柱是同一根柱连着画的，已经按整段量进去了；
      //   第二行带“+”的是加在下段的另一个 H（剖开拼成十字），图上不另画轮廓：长度取这根柱底到柱身上最低一道横梁（楼层梁）的高度，补进去
      // 吊车柱分上下段画（上段柱、牛腿下的下段柱）：同一根柱（同一刚架、柱中心横坐标差 300 mm 内）只要有一段认出是吊车柱，整根都算
      { const mine = frameParts.filter(f => f.frame === (fid || ft.text) && f.vert && f.gx !== null);
        for (const f of mine) if (f.crane) for (const g of mine) if (!g.crane && !g.lat && !g.onLat && Math.abs(g.gx - f.gx) <= 300 * k) g.crane = true; }
      // 吊车柱上的牛腿外形（v73）：柱身 30%~92% 高度处，一对上下平行的横线从柱外皮伸出、外端有竖线封口 → 牛腿，量伸出长和高。
      //   外端没封口、一直伸到别处的是梁，不算；上下两台吊车（双层）会有两对
      if (hasCraneTxt) { const mine = frameParts.filter(f => f.frame === (fid || ft.text) && f.sheet === shF && f.title === title && f.vert && !f.lat && f.gx !== null && f.geom?.length), seenC = new Set();
        const vs = pool.filter(q => Math.abs(q.a[0] - q.b[0]) <= 0.5 * k).map(q => ({ x: q.a[0], y0: Math.min(q.a[1], q.b[1]), y1: Math.max(q.a[1], q.b[1]) })), hs = pool.filter(q => Math.abs(q.a[1] - q.b[1]) <= 0.5 * k).map(q => ({ y: q.a[1], x0: Math.min(q.a[0], q.b[0]), x1: Math.max(q.a[0], q.b[0]) }));
        for (const f0 of mine) { if (seenC.has(f0)) continue; const grpC = mine.filter(g => Math.abs(g.gx - f0.gx) <= 400 * k && !seenC.has(g)); grpC.forEach(g => seenC.add(g)); if (grpC.some(g => g.onLat)) continue;
          const ys = grpC.flatMap(g => g.geom.flatMap(o => [o[1], o[3]])), Y0 = Math.min(...ys), Y1 = Math.max(...ys), H = Y1 - Y0; if (H < 4000 * k) continue;
          const dep = Math.max(...grpC.map(g => g.spec?.dims?.h || Math.max(...(g.spec?.dims?.hs || [0])) || 0), 300) * k, gx = f0.gx, near = vs.filter(v => Math.abs(v.x - gx) <= 4000 * k), nh = hs.filter(q => q.x1 > gx - 4000 * k && q.x0 < gx + 4000 * k && q.y > Y0 + 0.25 * H && q.y < Y0 + 0.93 * H);
          const got = [];
          // 柱的两条外皮线：相距 = 柱截面高的一对长竖线，gx 落在两线之间或线上（只认出一侧翼缘线时 gx 会偏到外皮上，不能拿它当柱中）
          const fz = (() => { let b = null; const LV = near.filter(v => v.y1 - v.y0 >= 1200 * k && Math.abs(v.x - gx) <= 1.1 * dep); const hsD = [...new Set(grpC.flatMap(g => [g.spec?.dims?.h, ...(g.spec?.dims?.hs || [])]).filter(v => v > 0))];
            for (const p of LV) for (const q of LV) { const w = (q.x - p.x) / k; if (!hsD.some(h0 => Math.abs(w - h0) <= 0.05 * h0 + 6) || p.x > gx + 30 * k || q.x < gx - 30 * k) continue; const s = Math.min(p.y1 - p.y0, q.y1 - q.y0); if (!b || s > b.s) b = { s, l: p.x, r: q.x }; } return b; })();
          for (const side of [-1, 1]) { const E = []; const byY = [];
            for (const q of nh) { const r = byY.find(r => Math.abs(r.y - q.y) <= 2 * k); if (r) r.s.push(q); else byY.push({ y: q.y, s: [q] }); }
            for (const r of byY) { // 从柱外皮（这一高度上的长竖线）往外连着的横线伸到哪里
              const fv = near.filter(v => v.y1 - v.y0 >= 1200 * k && v.y0 <= r.y + 30 * k && v.y1 >= r.y - 30 * k && Math.abs(v.x - gx) <= 0.75 * dep + 30 * k); if (!fv.length) continue; const face = fz ? (side > 0 ? fz.r : fz.l) : side > 0 ? Math.max(...fv.map(v => v.x)) : Math.min(...fv.map(v => v.x));
              let end = face; const iv = r.s.map(q => side > 0 ? [q.x0, q.x1] : [-q.x1, -q.x0]).sort((a, b) => a[0] - b[0]), f1 = side > 0 ? face : -face; let e = f1; for (const v of iv) if (v[0] <= e + 40 * k) e = Math.max(e, v[1]); end = e - f1; if (end >= 250 * k && end <= 2200 * k) E.push({ y: r.y, e: end, face }); }
            E.sort((a, b) => a.y - b.y);
            for (let i = 0; i < E.length; i++) for (let j = E.length - 1; j > i; j--) { const A = E[i], B = E[j], dy = B.y - A.y; if (dy < 300 * k || dy > 1300 * k || Math.abs(A.e - B.e) > 0.06 * B.e + 20 * k) continue;
              const xe = B.face + side * B.e; if (!near.some(v => Math.abs(v.x - xe) <= 25 * k + Math.abs(A.e - B.e) && Math.min(v.y1, B.y) - Math.max(v.y0, A.y) >= 0.75 * dy)) continue;
              if (got.some(g => g.side === side && Math.min(g.y1, B.y) - Math.max(g.y0, A.y) > -20 * k)) continue; /* 紧贴在牛腿上面那一格是吊车梁的位置，不是又一个牛腿 */ got.push({ side, y0: A.y, y1: B.y, e: Math.round(B.e / k / 5) * 5, h: Math.round(dy / k / 5) * 5, face: B.face }); } }
          // 伸出的短梁旁边自己写了截面（“H450x250x6x10”，高和画的一样）：是挑出的短梁，按写的截面算，不套吊车牛腿大样
          for (const g of got) { const xa = Math.min(g.face, g.face + g.side * g.e * k), xb = Math.max(g.face, g.face + g.side * g.e * k); let bt = null;
            for (const t of tx) { const m = /^(?:WH|BH|H)\s*(\d{3,4})\s*[xX×*]\s*\d{2,3}\s*[xX×*]\s*\d{1,2}\s*[xX×*]\s*\d{1,2}$/i.exec((t.text || '').trim()); if (!m || Math.abs(+m[1] - g.h) > 0.04 * g.h + 5) continue; const c = textCenter(t); if (c[0] < xa - 700 * k || c[0] > xb + 700 * k || c[1] < g.y0 - 700 * k || c[1] > g.y1 + 900 * k) continue; if (Math.abs(Math.sin(t.rot || 0)) > 0.5) continue;
              const d = Math.abs(c[0] - (xa + xb) / 2); if (!bt || d < bt.d) bt = { d, s: t.text.trim() }; }
            if (bt) g.own = bt.s; }
          if (!got.length) continue; const lo = grpC.slice().sort((a, b) => Math.min(...a.geom.flatMap(o => [o[1], o[3]])) - Math.min(...b.geom.flatMap(o => [o[1], o[3]])))[0]; lo.corb = got; for (const g of grpC) g.corCol = true; } }
      // 吊车牛腿画在刚架立面里（没有单独的牛腿详图）：H 截面文字用引线指到柱身旁一对横线（上下翼缘，间距 = 截面高 × 比例），
      //   横线一头贴柱外皮（或穿过柱身）、另一头往外伸 → 这是牛腿，长 = 伸出柱外皮的长度。柱两侧都有就是两个。
      //   这段截面文字若已被当成梁量进去（配到了牛腿那段短轮廓），去掉那根梁，改按牛腿算
      if (hasCraneTxt) { annSegs = annSegs || (() => { let A = null; return () => A || (A = (() => { const o = []; for (const g of lines) { if (!secLay.has(g.layer) && !/LEAD|引线|标注|DIM|说明|文字|TEXT/i.test(g.layer || '')) continue; const P0 = g.closed ? [...g.pts, g.pts[0]] : g.pts;
          for (let i = 0; i + 1 < P0.length; i++) { const a = P0[i], b = P0[i + 1], L = dist(a, b); if (L < 1) continue; let ang = Math.atan2(b[1] - a[1], b[0] - a[0]); if (ang < 0) ang += Math.PI; if (ang >= Math.PI - 1e-9) ang -= Math.PI; o.push({ a, b, L, ang, layer: g.layer }); } } return o; })()); })();
        const cols = res.parts.filter(q => !q.H && q.geom && q.geom.length), hz = pool.filter(q => Math.abs(q.a[1] - q.b[1]) <= 0.5 * k && q.L >= 80 * k);
        const verts = pool.filter(q => Math.abs(q.a[0] - q.b[0]) <= 0.5 * k && q.L >= 1500 * k).map(q => ({ x: q.a[0], y0: Math.min(q.a[1], q.b[1]), y1: Math.max(q.a[1], q.b[1]) }));
        const leadEnds = t => { const h = t.h || 300, rot = t.rot || 0, ux = Math.cos(rot), uy = Math.sin(rot), nx = -uy, ny = ux, c = textCenter(t), W = t.text.length * h * (t.xs || 0.7) * 0.9, cu = c[0] * ux + c[1] * uy, base = c[0] * nx + c[1] * ny - 0.5 * h, r0 = ((rot % Math.PI) + Math.PI) % Math.PI;
          const ul = annSegs().find(q => { let da = Math.abs(q.ang - r0); da = Math.min(da, Math.PI - da); if (da > 0.02 || q.L > 1.6 * W + h) return false; const m = [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2], d = m[0] * nx + m[1] * ny - base; if (d < -0.6 * h || d > 0.15 * h) return false;
            const a = q.a[0] * ux + q.a[1] * uy, b = q.b[0] * ux + q.b[1] * uy; return Math.min(Math.max(a, b), cu + W / 2) - Math.max(Math.min(a, b), cu - W / 2) >= 0.5 * Math.min(W, q.L); });
          if (!ul) return []; const ends = [], seen = new Set([ul]); let front = [ul.a, ul.b];
          for (let hop = 0; hop < 3 && front.length; hop++) { const nxt = []; for (const pt of front) for (const q of annSegs()) { if (seen.has(q)) continue; const ta = dist(q.a, pt) < 0.2 * h, tb = dist(q.b, pt) < 0.2 * h; if (!ta && !tb) continue; seen.add(q); const far = ta ? q.b : q.a; ends.push(far); nxt.push(far); } front = nxt; }
          return ends.filter(e => dist(e, c) > 1.5 * h); };
        for (const t of secs) { const sp = parseSpec(t.text); if (!sp || !/^H/.test(sp.kind) || !sp.wPerM || !sp.dims?.h) continue;
          if (res.parts.some(q => q.lb && q.lb.t === t && q.lev === 2)) continue; // 截面高和图上轮廓对得上的，是正经构件
          const hh = sp.dims.h * k, th = t.h || 300, ends = leadEnds(t), got = [];
          for (const c of cols) { const xs = c.geom.flatMap(g => [g[0], g[2]]), ys = c.geom.flatMap(g => [g[1], g[3]]), gxC = (Math.min(...xs) + Math.max(...xs)) / 2, cy0 = Math.min(...ys), cy1 = Math.max(...ys), tol = 30 * k;
            if (cy1 - cy0 < 2000 * k) continue;
            // 整根柱（上下段）的高度范围：吊车牛腿在柱高 30%~92% 之间（贴地的短梁头、柱脚附近的连接件不算）
            const same = cols.filter(o => o.geom.some(g => Math.abs((g[0] + g[2]) / 2 - gxC) <= 1500 * k)), Y0 = Math.min(...same.flatMap(o => o.geom.flatMap(g => [g[1], g[3]]))), Y1 = Math.max(...same.flatMap(o => o.geom.flatMap(g => [g[1], g[3]])));
            // 柱外皮：牛腿这一高度上、柱旁 1.5 m 内的长竖线（柱翼缘线），最左、最右两条就是两侧外皮（变截面柱取下柱较宽的那段）
            const dep = Math.max(...same.map(o => o.sp?.dims?.h || o.sp?.dims?.hs || 0), 300) * k; /* 柱截面高（上下段取大）：柱外皮只在这个范围里找，旁边无关的长竖线不算 */
            const vAt = y => verts.filter(v => Math.abs(v.x - gxC) <= 1.15 * dep + 50 * k && v.y0 <= y + hh && v.y1 >= y - hh);
            for (const side of [-1, 1]) {
              const ex = hz.map(s => { const xa = Math.min(s.a[0], s.b[0]), xb = Math.max(s.a[0], s.b[0]), y = s.a[1]; if (y < cy0 + 0.15 * (cy1 - cy0) || y > cy1 + hh || y < Y0 + 0.3 * (Y1 - Y0) || y > Y0 + 0.92 * (Y1 - Y0)) return null;
                const vv = vAt(y); if (vv.length < 2) return null; const cx0 = Math.min(...vv.map(v => v.x)), cx1 = Math.max(...vv.map(v => v.x)), face = side < 0 ? cx0 : cx1;
                if (side > 0 ? !(xa >= cx0 - tol && xa <= face + tol && xb > face + 150 * k) : !(xb <= cx1 + tol && xb >= face - tol && xa < face - 150 * k)) return null; return { y, e: side > 0 ? xb - face : face - xa, face }; }).filter(Boolean);
              let best = null; for (const A of ex) for (const B of ex) { const dy = B.y - A.y; if (dy <= 0 || Math.abs(dy - hh) > 0.03 * hh || Math.abs(A.e - B.e) > 0.05 * Math.max(A.e, B.e) + 2 * k) continue;
                const e = Math.max(A.e, B.e), face = A.face; if (e > 2500 * k) continue; const box = [side > 0 ? face : face - e, A.y, side > 0 ? face + e : face, B.y];
                const dBox = p => Math.hypot(Math.max(box[0] - p[0], 0, p[0] - box[2]), Math.max(box[1] - p[1], 0, p[1] - box[3]));
                const near = ends.length ? ends.some(p => dBox(p) <= Math.max(2 * th, 0.3 * hh)) : dBox(textCenter(t)) <= 4 * th; if (!near) continue;
                // 同一高度的翼缘线穿过柱子往另一侧（或往外）一直延伸超过 2.5 m：这是穿柱而过的梁（夹层梁、平台梁），不是牛腿
                const longRun = y => { const iv = hz.filter(q => Math.abs(q.a[1] - y) <= 2 * k).map(q => [Math.min(q.a[0], q.b[0]), Math.max(q.a[0], q.b[0])]).sort((u, v) => u[0] - v[0]); const m = [];
                  for (const v of iv) { const l = m[m.length - 1]; if (l && v[0] <= l[1] + 50 * k) l[1] = Math.max(l[1], v[1]); else m.push(v.slice()); }
                  const c0 = Math.min(...vAt(y).map(v => v.x)), c1 = Math.max(...vAt(y).map(v => v.x)); return m.some(v => v[0] <= c1 + tol && v[1] >= c0 - tol && (v[1] - c1 > 2500 * k || c0 - v[0] > 2500 * k)); };
                if (longRun(A.y) || longRun(B.y)) continue;
                if (!best || e > best.e) best = { e, y: A.y, face, side }; }
              if (best && !got.some(g => g.side === best.side && Math.abs(g.face - best.face) < 200 * k && Math.abs(g.y - best.y) < 0.5 * hh)) got.push(best); } }
          if (!got.length) continue;
          /* 先定牛腿行，再标出被误量成梁的那段（f.brkDrop，不在这里删：app.js 真的按立面出牛腿行时才不计它，用单独牛腿详图时照算）；删掉的记录挂到本文字对应的那一根牛腿上（新建的或几何相同已存在的），一根都没定就不删 */
          let mine = null;
          for (const g of got) { const sd = g.side < 0 ? 'L' : 'R'; const ex = frameBrk.find(b => b.frame === (fid || ft.text) && b.side === sd && Math.abs(b.face - g.face) < 200 * k && Math.abs(b.y - g.y) < 0.5 * hh);
            if (ex) { mine = mine || ex; continue; }
            const nb = { frame: fid || ft.text, title, sheet: shF, spec: sp.text, wPerM: sp.wPerM, L: Math.round(g.e / k / 5) * 5, k, side: sd, p: t.p, y: Math.round(g.y), face: g.face }; frameBrk.push(nb); if (!mine || mine.p !== t.p) mine = nb; }
          if (!mine) continue;
          for (let i = frameParts.length - 1; i >= 0; i--) { const f = frameParts[i]; if (f.frame === (fid || ft.text) && f.p === t.p && !f.vert && f.text === t.text.trim()) { mine.dropped = (mine.dropped || []).concat(`${f.spec?.text} 长 ${f.len}`); f.brkDrop = mine; } } } }
      const crossDone = new Set();
      for (let ui = res.unmatched.length - 1; ui >= 0; ui--) { const u = res.unmatched[ui], ut = u.t || u, h = ut.h || 300, uc = u.c || textCenter(ut);
        const plus = tx.find(t => /^\s*\+\s*H/i.test(t.text || '') && Math.abs((t.rot || 0) - (ut.rot || 0)) < 0.05 && dist(textCenter(t), uc) < 3 * h && !crossDone.has(t));
        if (!plus) continue; const sp2 = parseSpec(plus.text.replace(/^\s*\+\s*/, '')); if (!sp2 || !sp2.wPerM) continue;
        const norm = z => String(z || '').toUpperCase().replace(/\s/g, '');
        const covers = q => !q.H && q.geom && q.geom.length && (() => { const xs = q.geom.flatMap(g => [g[0], g[2]]), ys = q.geom.flatMap(g => [g[1], g[3]]);
          return Math.min(...xs) - 6 * h < uc[0] && uc[0] < Math.max(...xs) + 6 * h && Math.min(...ys) - h < uc[1] && uc[1] < Math.max(...ys) + h; })();
        const xd = q => Math.min(...q.geom.flatMap(g => [Math.abs(g[0] - uc[0]), Math.abs(g[2] - uc[0])]));
        const cand = res.parts.filter(covers).sort((a, b) => xd(a) - xd(b)), col = cand.find(q => norm(q.text) === norm(u.text) && xd(q) <= xd(cand[0]) + 300) || cand[0];
        if (!col) continue; const cw = Math.max(...col.geom.flatMap(g => [g[0], g[2]])) - Math.min(...col.geom.flatMap(g => [g[0], g[2]])); const ys = col.geom.flatMap(g => [g[1], g[3]]), y0 = Math.min(...ys), y1 = Math.max(...ys), xm = (Math.min(...col.geom.flatMap(g => [g[0], g[2]])) + Math.max(...col.geom.flatMap(g => [g[0], g[2]]))) / 2;
        const beamY = res.parts.filter(q => q.H && q.geom && q.geom.some(g => Math.min(g[0], g[2]) - cw / 2 - 100 < xm && xm < Math.max(g[0], g[2]) + cw / 2 + 100)).map(q => Math.min(...q.geom.flatMap(g => [g[1], g[3]]))).filter(y => y > uc[1] && y < y1).sort((a, b) => a - b)[0];
        if (beamY === undefined) continue; const L = Math.round((beamY - y0) * col.len / Math.max(1, y1 - y0) / 5) * 5; if (L < 500) continue;
        crossDone.add(plus); res.unmatched.splice(ui, 1);
        // 下段第一行截面和量到的整段柱不一样（如上段 H600x400x14x22、下段 H600x400x16x22）：下段这一截改按下段截面
        if (norm(col.text) !== norm(u.text) && u.sp && u.sp.wPerM) { const fp = frameParts.find(f => f.p === col.lb.t.p && f.vert && f.frame === (fid || ft.text)); if (fp && fp.len > L + 300) { fp.len -= L;
          frameParts.push({ frame: fid || ft.text, vert: true, title, sheet: shF, spec: u.sp, len: L, scale: k, text: u.text, lev: 2, depth: 0, p: ut.p, gx: xm, grid: gridOfX(xm), how: '十字柱' }); } }
        frameParts.push({ frame: fid || ft.text, vert: true, title, sheet: shF, spec: sp2, len: L, scale: k, text: plus.text.replace(/^\s*\+\s*/, ''), lev: 2, depth: 0, p: plus.p, gx: xm, grid: gridOfX(xm), how: '十字柱' });
        warnings.push(`${fid || ft.text}：柱下段是十字形组合柱（${u.text} ${plus.text.trim()}），“+”的那个 H 按柱底到第一道楼层梁的高度 ${L} mm 补计`); }
      // 整根柱都是十字形组合柱、第一行截面已经配上柱轮廓的（雨篷柱“H400X220X6X12”下一行“+H400X220X6X12”）：第二行那个 H 和这根柱同长，再计一份
      for (const q of res.parts) { if (q.H || !q.lb?.t || !q.geom?.length) continue; const qt = q.lb.t, h = qt.h || 300, r0 = qt.rot || 0; if (Math.abs(Math.sin(r0)) >= 0.7) continue; /* 竖着写在柱旁边的“+H…”由后面“柱旁另加的 T/H”那一步按图量长度，这里只管横着写、用引线指过去的 */ const cs = Math.cos(r0), sn = Math.sin(r0);
        const plus = tx.find(t => { if (crossDone.has(t) || !/^\s*\+\s*H/i.test(t.text || '') || Math.abs(Math.sin((t.rot || 0) - r0)) > 0.05) return false;
          const dx = t.p[0] - qt.p[0], dy = t.p[1] - qt.p[1], a = dx * cs + dy * sn, d = -dx * sn + dy * cs; return Math.abs(a) < 3 * h && d < -0.3 * h && d > -2.2 * h; });
        if (!plus) continue; const sp2 = parseSpec(plus.text.replace(/^\s*\+\s*/, '')); if (!sp2 || !sp2.wPerM) continue;
        // 旁边另有一段截面配在同一根柱上（上下分段）的，不知道“+”管哪一段，留给下面的规则和提醒
        const fp = frameParts.find(f => f.p === qt.p && f.vert && f.frame === (fid || ft.text)); if (!fp || fp.brace) continue;
        crossDone.add(plus); fp.cross = true; /* 整根都是十字柱：两个 H 都归“十字柱” */ frameParts.push({ frame: fid || ft.text, vert: true, title, sheet: shF, spec: sp2, len: fp.len, scale: k, text: plus.text.replace(/^\s*\+\s*/, ''), lev: 2, depth: 0, p: plus.p, gx: fp.gx, grid: fp.grid, how: '十字柱', cross: true });
        warnings.push(`${fid || ft.text}：柱是十字形组合柱（${qt.text.trim()} ${plus.text.trim()}），“+”的那个 H 和这根柱同长 ${fp.len} mm，补计一份`); }
      for (const u of res.unmatched) warnings.push(`${fid || ft.text}：截面“${u.text}”在图上没找到对应的双线构件（文字附近没有间距相符的两条轮廓线），没有计入，请核对`);
      // 单线画的支撑、系杆、托架腹杆（Φ圆钢、圆管、角钢）
      const bdbg = []; if (opt.dbgFrame && opt.dbgFrame === fid) frameDbg.push({ dbg2: true, pool: poolK(k).map((q, i) => [i, q.a, q.b, q.layer, res.usedIds.has(i)]), labels: L2.map(l => [l.text, l.c, l.rot]), members: res.members.map(m => [m.lb.text, m.lb.c, [...m.ids]]) });
      // 刚架柱外侧（两端都在最外一根柱的外皮以外）挂外挑梁的斜杆：雨篷拉杆
      for (const b of frameBracesOf(poolK(k), L2, k, res.usedIds, bdbg)) { const out = outsideX(b.segs.flatMap(s => [s[0][0], s[1][0]]));
        const bxs = b.segs.flatMap(s => [s[0][0], s[1][0]]);
        frameParts.push({ frame: fid || ft.text, brace: true, vert: false, title, sheet: shF, spec: b.sp, len: Math.round(b.len / 5) * 5, nLines: b.n, how: b.how, scale: k, text: b.text, lev: 2, p: b.lb.t.p, outside: out || undefined, side: out ? sideX(bxs) : undefined, geom: b.segs.map(s => [s[0][0], s[0][1], s[1][0], s[1][1]]) }); }
      for (const x of bdbg) frameDbg.push(Object.assign({ t: ft.text, brace: true }, x));
      // 画了双线构件但没写截面的（如山墙女儿墙柱）：列出来请人核对，不计入
      for (const u of res.unlabeled || []) frameDbg.push({ t: ft.text, unlabeled: u });
    }
    // 立面没写截面、图上注明“GJ-02与GJ-01互为左右镜像关系”“GJ-2同GJ-1（对称）”的：镜像只是左右翻过来，构件和参照榀完全一样，
    //   按参照榀的构件整榀再计一份（榀数按本编号在平面上出现的次数）。本编号自己有构件的不动。
    { const FID = '((?:YP?GJ|GJ|GJL|RF)-?\\d+[a-z]?)', MIR = new RegExp(FID + '\\s*(?:与|和|、)\\s*' + FID + '\\s*(?:互为|为|呈|成)?\\s*(?:左右|上下)?\\s*(?:镜像|对称|反向|反对称)', 'i'),
        SAME = new RegExp('^\\s*' + FID + '\\s*(?:同|与)\\s*' + FID + '\\s*(?:相同|一致)?\\s*[（(]?\\s*(?:左右|上下)?\\s*(?:镜像|对称|反向)', 'i');
      const has = id => frameParts.some(f => nidF(f.frame) === id);
      for (const t of texts) { const m = MIR.exec(t.text || '') || SAME.exec(t.text || ''); if (!m) continue; const a = m[1], b = m[2]; if (nidF(a) === nidF(b)) continue;
        for (const [x, y] of [[a, b], [b, a]]) { if (has(nidF(x)) || !has(nidF(y)) || partialRef.some(r => nidF(r.fid) === nidF(x))) continue;
          const sh = sheetOf(t.p), ft = titles.filter(o => !o.detail && sheetOf(o.p) === sh && new RegExp('(?:^|[^A-Z])' + x.replace('-', '-?') + '(?![0-9a-z])', 'i').test(o.text)).sort((p1, p2) => dist(p1.p, t.p) - dist(p2.p, t.p))[0];
          if (!ft) continue; partialRef.push({ fid: x, base: nidF(y), ft, shF: sh, mirror: t.text.trim() }); } } }
    // 局部详图（其余“见GJx”）：参照榀 GJx 的构件，除了本图在同一根轴线上重画了的柱，都按本榀再计一份；
    //   本图自己写了截面的构件照常计入（但和参照榀同截面、同长度的梁是同一根，不重复）
    for (const pr of partialRef) {
      const bySrcT = new Map(); for (const f of frameParts) { if (f.fromBase || nidF(f.frame) !== pr.base) continue; const kk = (f.title ? f.title.text : '') + '|' + f.sheet; (bySrcT.get(kk) || bySrcT.set(kk, []).get(kk)).push(f); }
      const baseParts = [...bySrcT.values()].sort((a, b) => b.length - a.length)[0];
      if (!baseParts) { warnings.push(`${pr.fid}：详图只画了一部分，其余写“见${pr.base}”，但没找到 ${pr.base} 的整榀立面，${pr.fid} 只计了本图画出的构件，请核对`); continue; }
      // 参照榀立面里认出的吊车牛腿，本图没另画牛腿的，照参照榀算
      if (!frameBrk.some(b => b.frame === pr.fid)) { const bt = baseParts[0].title; for (const b of frameBrk.filter(b => nidF(b.frame) === pr.base && b.title === bt && !b.fromBase)) frameBrk.push({ ...b, frame: pr.fid, title: pr.ft, fromBase: b.frame }); }
      const own = frameParts.filter(f => f.frame === pr.fid && f.title === pr.ft && !f.fromBase);
      // 两张图同一根字母轴的横坐标差：用来把本图的梁位置对到参照榀上
      let dx = null; for (const f of own) { if (!f.vert || !f.grid || f.gx == null) continue; const b = baseParts.find(b => b.vert && b.grid === f.grid && b.gx != null); if (b) { dx = f.gx - b.gx; break; } }
      // 本图在同一根轴上重画的柱（长度相当，同一段柱）替换参照榀的那根；上下分段的柱只替换长度相当的那段
      const repl = b => b.vert && b.grid && own.some(f => f.vert && f.grid === b.grid && f.len >= 0.5 * b.len && f.len <= 2 * b.len);
      for (let i = frameParts.length - 1; i >= 0; i--) { const f = frameParts[i]; if (!own.includes(f) || f.vert || f.brace) continue;
        // 本图的梁和参照榀同截面、长度差 5% 以内、而且对到参照榀上位置也一样（差 1 m 以内），是同一根重画的，不重复
        if (dx !== null && baseParts.some(b => !b.vert && !b.brace && b.spec.text === f.spec.text && Math.abs(b.len - f.len) <= 0.05 * b.len && Math.abs((f.p[0] - dx) - b.p[0]) <= 1000)) frameParts.splice(i, 1); }
      for (const f of baseParts) { if (repl(f)) continue;
        frameParts.push(Object.assign({}, f, { frame: pr.fid, title: pr.ft, sheet: pr.shF, fromBase: pr.base, mirror: pr.mirror })); }
    }
    // 同一编号的刚架画了两份立面（如图框外留了一份旧图、节点详图里又画了一遍整榀）：两份构件长短基本一样时只算一份，
    // 优先用图框内、图名是“刚架立面”的那份，另一份不计并提示（两份截面不一致时把不一致的列出来）
    { const bySrc = new Map(); for (const f of frameParts) { const id = nidF(f.frame), sk = (f.title ? f.title.text : '') + '|' + f.sheet;
        const m = bySrc.get(id) || bySrc.set(id, new Map()).get(id); (m.get(sk) || m.set(sk, []).get(sk)).push(f); }
      const drop = new Set();
      for (const [id, m] of bySrc) { if (m.size < 2) continue;
        const srcs = [...m.values()].map(ps => ({ ps, sheet: ps[0].sheet, title: ps[0].title, n: ps.filter(f => !f.brace).length }));
        const pref = o => (o.sheet >= 0 ? 4 : 0) + (o.title && /刚架立面|钢架立面/.test(o.title.text) ? 2 : 0);
        srcs.sort((a, b) => pref(b) - pref(a) || b.n - a.n);
        const key = f => (f.vert ? 'V' : 'H') + Math.round(f.len / 200);
        const keep = srcs[0], kk = keep.ps.filter(f => !f.brace).map(key);
        for (const o of srcs.slice(1)) { const ok = o.ps.filter(f => !f.brace).map(key); const pool = kk.slice(); let hit = 0;
          for (const x of ok) { const i = pool.indexOf(x); if (i >= 0) { pool.splice(i, 1); hit++; } }
          const where = o2 => `${o2.sheet < 0 ? '图框外的' : ''}「${o2.title ? o2.title.text : id}」`;
          if (hit < 0.6 * Math.min(kk.length, ok.length)) { warnings.push(`刚架 ${keep.ps[0].frame} 有两份立面（${where(keep)}和${where(o)}），构件长短对不上，两份都计入了，请核对是否重复`); continue; }
          for (const f of o.ps) drop.add(f);
          // 两份里同一根构件：横竖相同、长短相近、截面文字在本份立面里的相对位置最近的那根
          const rel = ps => { const q = ps.filter(f => !f.brace && f.p); const x0 = Math.min(...q.map(f => f.p[0])), y0 = Math.min(...q.map(f => f.p[1])); return q.map(f => ({ f, r: [f.p[0] - x0, f.p[1] - y0] })); };
          const RA = rel(keep.ps), diff = [];
          for (const b of rel(o.ps)) { let best = null; for (const a of RA) { if (a.f.vert !== b.f.vert || Math.abs(a.f.len - b.f.len) > 300) continue; const d = dist(a.r, b.r); if (!best || d < best.d) best = { a, d }; }
            if (best && best.a.f.text !== b.f.text && !diff.some(d => d[0] === best.a.f.text && d[1] === b.f.text)) diff.push([best.a.f.text, b.f.text]); }
          warnings.push(`刚架 ${keep.ps[0].frame} 画了两份立面：按${where(keep)}计入，${where(o)}那份没有重复计` + (diff.length ? `；两份截面不一致（${diff.slice(0, 4).map(d => d[0] + ' / ' + d[1]).join('；')}${diff.length > 4 ? ' 等' : ''}），现按${where(keep)}，请核对哪份是最新版` : '')); } }
      if (drop.size) for (let i = frameParts.length - 1; i >= 0; i--) if (drop.has(frameParts[i])) frameParts.splice(i, 1); }
    // 榀数：平面图里同名刚架编号出现的次数（不在大样、构件表、立面里）。
    // 屋面布置图、柱脚布置图常把全部刚架编号各标一遍：几张平面图标的编号和个数完全一样时，只算一张
    // 平面图里一排刚架编号（同一行或同一列，≥4 个）是同一张平面图标的：平面中间插画的小详图（如柱脚示意图）会把半排编号“抢”去，
    //   这时整排按排里非详图的那张图名归属
    const rowTT = new Map(); { const cand = texts.filter(t => FIDRE.test(t.text.trim()));
      for (const ax of [1, 0]) { const done = new Set();
        for (const a of cand) { if (done.has(a)) continue; const h = a.h || 300; const row = cand.filter(b => sheetOf(b.p) === sheetOf(a.p) && Math.abs(b.p[ax] - a.p[ax]) < 0.5 * h); row.forEach(b => done.add(b)); if (row.length < 4) continue;
          const tts = row.map(b => titleOf(b.p)); const cnt0 = new Map(); for (const q of tts) if (q && !q.detail && !/立面|剖面|详图|大样/.test(q.text)) cnt0.set(q, (cnt0.get(q) || 0) + 1);
          if (!cnt0.size || !tts.some(q => q && q.detail)) continue; const best = [...cnt0].sort((x, y) => y[1] - x[1])[0][0];
          for (let i = 0; i < row.length; i++) if (tts[i] && tts[i].detail && !rowTT.has(row[i])) rowTT.set(row[i], best); } } }
    const fLab = []; const perT = new Map(); for (const t of texts) { if (!FIDRE.test(t.text.trim())) continue; const tt = rowTT.get(t) || titleOf(t.p); if (!tt || tt.detail || tableIdKeys.has(t.p.join(',')) || /立面|剖面|详图|大样/.test(tt.text)) continue;
      if (bareFT.some(q => q.p === t.p)) continue; const m = perT.get(tt) || perT.set(tt, {}).get(tt); const id = t.text.trim(); m[id] = (m[id] || 0) + 1; fLab.push({ id, c: textCenter(t), tt }); }
    // 几张平面图标的刚架编号和个数基本一样（重合度 ≥ 90%，比如柱脚布置图比屋面布置图多标了一榀山墙架 GJ15）：是同一批刚架各标一遍，
    //   按每个编号在这几张图里最多的个数算，不相加；重合度低的（平面分成几块各画一部分）才相加
    const seqOf = (tt, keyF) => { const ls = fLab.filter(l => l.tt === tt); if (!ls.length) return [];
      const xs = ls.map(l => l.c[0]), ys = ls.map(l => l.c[1]), ax = (Math.max(...xs) - Math.min(...xs)) >= (Math.max(...ys) - Math.min(...ys)) ? 0 : 1;
      return ls.slice().sort((a, b) => a.c[ax] - b.c[ax] || a.c[1 - ax] - b.c[1 - ax]).map(l => keyF(l.id)); };
    const lcs = (a, b) => { const dp = new Array(b.length + 1).fill(0); for (let i = 1; i <= a.length; i++) { let prev = 0; for (let j = 1; j <= b.length; j++) { const tmp = dp[j]; dp[j] = a[i - 1] === b[j - 1] ? prev + 1 : Math.max(dp[j], dp[j - 1]); prev = tmp; } } return dp[b.length]; };
    const mergeCnt = keyF => { const groups = []; for (const [tt, m] of perT) { const mm = {}; for (const [id, n] of Object.entries(m)) mm[keyF(id)] = (mm[keyF(id)] || 0) + n;
        const tot = o => Object.values(o).reduce((a, b) => a + b, 0);
        // 位置也要对上：两张图里刚架编号沿房屋长向排出来的顺序基本一样（最长公共子序列 ≥ 90%），才是同一批刚架各标一遍；
        //   编号个数差不多、但排列顺序不同的（分区平面各画一部分），不合并
        const seq = seqOf(tt, keyF);
        const g = groups.find(g0 => { let ov = 0; for (const [id, n] of Object.entries(mm)) ov += Math.min(n, g0.mx[id] || 0); if (ov < 0.9 * Math.max(tot(mm), tot(g0.mx))) return false;
          return lcs(seq, g0.seq) >= 0.9 * Math.min(seq.length, g0.seq.length); });
        if (g) { for (const [id, n] of Object.entries(mm)) g.mx[id] = Math.max(g.mx[id] || 0, n); g.tts.push(tt.text); g.mem.push({ tt, mm, seq }); if (seq.length > g.seq.length) g.seq = seq; } else groups.push({ mx: { ...mm }, tts: [tt.text], seq, mem: [{ tt, mm, seq }] }); }
      // 同一批刚架的几张平面图，个别位置标的编号不一样（如屋面图标 GJ2d、柱脚图同一位置标 GJ2）：按位置对齐，
      //   同一位置只算一榀——以画了立面的编号多的那张图为准，另一张图多出来的位置（如多一榀山墙架）才加上，不一样的位置提示核对
      const hasEl = new Set(frameParts.map(f => keyF(f.frame)));
      for (const g of groups) { if (g.mem.length < 2) continue;
        const sc = m => new Set(m.seq.filter(id => hasEl.has(id))).size * 1e6 + m.seq.filter(id => hasEl.has(id)).length * 1000 + m.seq.length; const ref = g.mem.slice().sort((a, b) => sc(b) - sc(a))[0];
        const add = {}, conf = []; let bad = false;
        for (const m of g.mem) { if (m === ref) continue; const A = ref.seq, B = m.seq, D = [];
          for (let i = 0; i <= A.length; i++) { D.push(new Array(B.length + 1).fill(0)); D[i][0] = i; } for (let j = 0; j <= B.length; j++) D[0][j] = j;
          for (let i = 1; i <= A.length; i++) for (let j = 1; j <= B.length; j++) D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
          const ins = {}, sub = []; let i = A.length, j = B.length;
          while (i > 0 || j > 0) { if (i > 0 && j > 0 && D[i][j] === D[i - 1][j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1)) { if (A[i - 1] !== B[j - 1]) sub.push([A[i - 1], B[j - 1], i]); i--; j--; }
            else if (j > 0 && D[i][j] === D[i][j - 1] + 1) { ins[B[j - 1]] = (ins[B[j - 1]] || 0) + 1; j--; } else i--; }
          // 不一样的位置很多（>20%）也不退回“各取最多”（那样会把同一榀数两遍），仍按位置对齐，提醒里写明差异多
          if (sub.length > 0.2 * Math.min(A.length, B.length)) bad = true;
          for (const [id, n] of Object.entries(ins)) add[id] = Math.max(add[id] || 0, n);
          for (const [a, b, k] of sub.reverse()) conf.push(`第 ${k} 榀「${ref.tt.text}」标 ${a}、「${m.tt.text}」标 ${b}`); }
        const mx = {}; for (const id of ref.seq) mx[id] = (mx[id] || 0) + 1; for (const [id, n] of Object.entries(add)) mx[id] = (mx[id] || 0) + n; g.mx = mx;
        if (conf.length) g.conf = conf; if (bad) g.many = true; }
      const out = {}; for (const g of groups) for (const [id, n] of Object.entries(g.mx)) out[id] = (out[id] || 0) + n; return { out, groups }; };
    const mc = mergeCnt(nidF), cnt = mc.out;
    for (const g of mc.groups) if (g.tts.length > 1) warnings.push(`刚架榀数：${g.tts.map(t => '「' + t + '」').join('、')}标的是同一批刚架（编号、个数和沿房屋排列的顺序基本一样），按位置对齐后只算一遍，没有相加` + (g.conf ? `；有 ${g.conf.length} 个位置两张图标的编号不一样（${g.conf.slice(0, 4).join('；')}${g.conf.length > 4 ? ' 等' : ''}），按用到的刚架立面种类多的那张算，请核对哪张对` + (g.many ? '（两张图不一样的位置超过两成，榀数可信度低，务必核对）' : '') : ''));
    // 编号去短横、空格、前导 0 只用来配对平面和立面（GJ-01 ↔ GJ01）。如果立面里本来就有两个不同的原编号标准化后相同（GJ1 和 GJ01 各画一榀），
    //   说明这套图里它们是两种刚架：各按原编号数榀数，不合并，并提示核对
    const rawF = s0 => String(s0 || '').toUpperCase().replace(/\s/g, ''), rawByKey = new Map();
    for (const f of frameParts) { const k = nidF(f.frame); (rawByKey.get(k) || rawByKey.set(k, new Set()).get(k)).add(rawF(f.frame)); }
    const cntRaw = mergeCnt(rawF).out;
    for (const [k, set] of rawByKey) if (set.size > 1) warnings.push(`刚架编号 ${[...set].join('、')} 写法相近、又各有一份立面：当作不同的刚架，按原编号分别数榀数，请核对`);
    for (const f of frameParts) { const k = nidF(f.frame); f.n = (rawByKey.get(k).size > 1 ? cntRaw[rawF(f.frame)] : cnt[k]) || 0; }
    // 墙架柱布置图：去掉和这几根轴上的刚架一样的截面，剩下的按轴线数计
    for (const ft of frameTitles) { if (!ft.wallCols) continue; const nr = ft.wallCols.length, h0 = ft.h || 500, tag = f => (f.brace ? '撑' : f.vert ? '柱' : '梁') + f.spec.text;
      // 图里画的是哪一榀：图名下面或图里写的 GJ 编号；没写就取截面种类重合最多的那一榀
      let at = new Set(texts.filter(t => FIDRE.test(t.text.trim()) && (viewAt(t.p) === ft || Math.abs(t.p[0] - ft.p[0]) < 20 * h0 && Math.abs(t.p[1] - ft.p[1]) < 5 * h0)).map(t => nidF(t.text.trim())));
      if (!frameParts.some(f => !f.title?.wallCols && at.has(nidF(f.frame)))) { const V = new Set(frameParts.filter(f => f.title === ft).map(tag)), by = new Map(); for (const f of frameParts) if (!f.title?.wallCols && V.has(tag(f))) (by.get(nidF(f.frame)) || by.set(nidF(f.frame), new Set()).get(nidF(f.frame))).add(tag(f));
        const b = [...by].sort((a, b) => b[1].size - a[1].size)[0]; at = new Set(b ? [b[0]] : []); }
      const own = new Set(frameParts.filter(f => !f.title?.wallCols && at.has(nidF(f.frame))).map(tag));
      let kept = 0; for (let i = frameParts.length - 1; i >= 0; i--) { const f = frameParts[i]; if (f.title !== ft) continue;
        if (!f.vert && !f.brace || own.has(tag(f))) { frameParts.splice(i, 1); continue; }
        f.n = nr; f.wallCol = ft.wallCols; f.frame = '墙架柱'; kept++; }
      if (kept) warnings.push(`「${ft.text}」：在这 ${nr} 根轴的刚架中间另立的墙架柱，图上只写截面没写编号，每根轴按图上画的 ${kept} 件计入，共 ${nr} 处；图里一起画出的刚架本身没有重复计`); }
    // 一张立面管几种刚架：图名“GJ03c 1:150”下面另写“(GJ03b)”（括号里的编号），说明 GJ03b 和 GJ03c 共用这张立面，榀数相加；
    //   立面里括号写的截面旁注“仅GJ3b有”的构件，只按括号里那种刚架的榀数计
    //   括号里也可以写成图名“(GJ-3a结构布置图)”；立面里主截面正下方紧挨着另写一个括号截面“(H525X220X6X12)”的，括号截面是括号刚架用的（按括号刚架的榀数另计），主截面只按本榀计
    { const ALI = /^[(（]\s*((?:YP?GJ|GJ|GJL|RF)-?\d+[a-z]?)\s*(?:结构布置图|布置图|立面图|立面|刚架)?\s*[)）]$/i, ONLY = /^仅\s*((?:YP?GJ|GJ|GJL|RF)-?\d+[a-z]?)\s*有$/i;
      for (const ft of frameTitles.concat(bareFT)) { const fid = (/(YP?GJ|GJ|GJL|RF)-?\d+[a-z]?/i.exec(ft.text) || [])[0]; if (!fid) continue; const h = ft.h || 500;
        const al = texts.filter(t => ALI.test(t.text.trim()) && sheetOf(t.p) === sheetOf(ft.p) && t.p[1] < ft.p[1] + 0.5 * h && ft.p[1] - t.p[1] < 4 * h && Math.abs(t.p[0] - ft.p[0]) < 6 * h)
          .map(t => ALI.exec(t.text.trim())[1]).filter(a => nidF(a) !== nidF(fid) && !frameParts.some(f => nidF(f.frame) === nidF(a)));
        if (!al.length) continue; const mine = frameParts.filter(f => nidF(f.frame) === nidF(fid) && (!f.title || f.title === ft || f.title.text === ft.text));
        const nAl = al.reduce((a, x) => a + (cnt[nidF(x)] || 0), 0); if (!nAl) continue; let nOnly = 0, nAltSp = 0;
        for (const f of mine) { const on = f.p && texts.find(t => ONLY.test(t.text.trim()) && dist(t.p, f.p) < 4 * (t.h || 500));
          const onlyId = on && ONLY.exec(on.text.trim())[1];
          if (onlyId && al.some(a => nidF(a) === nidF(onlyId))) { f.n = cnt[nidF(onlyId)] || 0; nOnly++; continue; }
          const lt = f.p && texts.find(t => dist(t.p, f.p) < 1) , th = (lt && lt.h) || 500;
          // 按主截面文字自己的方向看（竖写的柱截面，括号截面在它右边一行）：沿字方向偏 6 个字高以内、往下一行（0.2~3.5 个字高）
          const r0 = (lt && lt.rot) || 0, cs = Math.cos(r0), sn = Math.sin(r0), loc = t => { const dx = t.p[0] - f.p[0], dy = t.p[1] - f.p[1]; return [dx * cs + dy * sn, -dx * sn + dy * cs]; };
          const alt = f.p && texts.filter(t => /^[(（].*[)）]$/.test(t.text.trim()) && Math.abs(Math.sin((t.rot || 0) - r0)) < 0.1 && Math.cos((t.rot || 0) - r0) > 0 && (([u, v]) => v < -0.2 * th && v > -3.5 * th && Math.abs(u) < 6 * th)(loc(t)))
            .map(t => ({ t, sp: parseSpec(t.text.trim().replace(/^[(（]\s*|\s*[)）]$/g, '')) })).filter(o => o.sp && o.sp.wPerM).sort((a, b) => Math.abs(loc(a.t)[0]) - Math.abs(loc(b.t)[0]))[0];
          if (alt) { const g = Object.assign({}, f, { spec: alt.sp, text: alt.t.text.trim(), n: nAl, alias: al.join('、'), frame: al[0], aliasOf: fid, p: alt.t.p }); frameParts.push(g); nAltSp++; f.alias = al.join('、'); continue; }
          f.n = (f.n || 0) + nAl; f.alias = al.join('、'); }
        warnings.push(`刚架 ${fid} 的立面下面另写了“(${al.join('、')})”：${al.join('、')} 共用这张立面，榀数加上平面图里 ${al.join('、')} 的 ${nAl} 榀` + (nOnly ? `；立面里注“仅…有”的 ${nOnly} 根构件只按 ${al.join('、')} 的榀数计` : '') + (nAltSp ? `；${nAltSp} 根构件主截面下面另写了括号截面，${al.join('、')} 按括号截面计` : '') + '，请核对'); } }
    // 旁注“仅适用于X轴”的截面只按这几榀计；它替换掉的主截面相应少算这几榀（榀数还没数出来的刚架不动）
    { const msg = new Map();
      for (const f of frameParts.slice()) { if (!f.n) continue; const say = (sp, ax, n, rep) => { const k = f.frame + '|' + sp + '|' + ax.join('、') + '|' + (rep || ''); msg.set(k, { frame: f.frame, sp, ax, n, rep, c: (msg.get(k)?.c || 0) + 1 }); };
        if (f.only) { const n = Math.min(f.n, f.only.length); f.nAll = f.n; f.n = n; say(f.spec.text, f.only, n); }
        for (const a of f.alts || []) { const n = Math.min(f.n, a.only.length); if (!n) continue; f.nAll = f.nAll || f.n; f.n -= n; frameParts.push(Object.assign({}, f, { spec: a.sp, text: a.text, p: a.p, n, only: a.only, alts: undefined, insteadOf: f.spec.text })); say(a.sp.text, a.only, n, f.spec.text); } }
      if (msg.size) warnings.push('刚架立面里有只适用于某几根轴线的截面，按写明的轴线数计榀数：' + [...msg.values()].slice(0, 8).map(m => `${m.frame} 的 ${m.sp} 只用于 ${m.ax.join('、')} 轴，计 ${m.n} 榀${m.c > 1 ? `（每榀 ${m.c} 根）` : ''}${m.rep ? `，其余各榀用 ${m.rep}` : ''}`).join('；') + (msg.size > 8 ? ' 等' : '') + '，请核对'); }
    // 刚架柱外侧的外挑梁 ↔ 平面图里同一批梁另标的编号（如“雨蓬梁 YPL1”）：构件表规格和立面写的截面一样、编号个数等于这几榀刚架的榀数 → 是同一批梁。
    //   刚架立面写得更细（变截面段、个别榀改过截面），按刚架立面计；平面图的这个编号不重复计（结果前提醒里写明）
    { const outB = frameParts.filter(f => f.outside && !f.brace && !f.vert);
      // 同一批外挑梁：截面相同（单重差 3% 以内），或同高、同腹板厚、同翼缘厚（个别榀改了翼缘宽，如 H400x320x6x14 → H400x280x6x14）
      const sameW = (a, b) => a && b && a.wPerM && b.wPerM && Math.abs(a.wPerM - b.wPerM) / b.wPerM <= 0.03;
      const fam = (a, b) => a && b && a.kind === b.kind && a.dims && b.dims && a.dims.h && Math.abs(a.dims.h - (b.dims.h || 0)) < 1 && Math.abs((a.dims.tw || 0) - (b.dims.tw || 0)) < 0.5 && Math.abs((a.dims.tf || 0) - (b.dims.tf || 0)) < 0.5;
      if (outB.length) { const per = new Map(); for (const l of labels) { const tt = titleOf(l.t.p); if (!tt || tt.detail || /立面|剖面|详图|大样/.test(tt.text)) continue; const m = per.get(l.id) || per.set(l.id, new Map()).get(l.id); m.set(tt, (m.get(tt) || 0) + 1); }
        for (const [id, m] of per) { const cs = [...m.values()], n = cs.every(c => c === cs[0]) ? cs[0] : cs.reduce((a, b) => a + b, 0); const e = (specMap.get(id) || [])[0];
          if (!e || !e.spec || !e.spec.wPerM || !outB.some(f => sameW(f.spec, e.spec))) continue;
          const frs = new Map(); for (const f of outB) if (sameW(f.spec, e.spec) || fam(f.spec, e.spec)) frs.set(nidF(f.frame), { raw: f.frame, n: f.n || 0 });
          const nOut = [...frs.values()].reduce((a, b) => a + b.n, 0); if (!nOut || Math.abs(n - nOut) > Math.max(1, 0.1 * nOut)) continue;
          // 规格、根数对得上还不够（可能是另一批同规格的梁），还要核对位置：
          //   ① 长度：平面上这些梁的长度 ≈ 每榀柱外侧外挑梁的总长（等截面段 + 变截面段加起来；差 15% 以内，或差 0.5 m 以内，平面量到轴线、立面量到柱边）；
          //   ② 轴线：平面上这些梁都落在轴线上（刚架都在轴线上；落在两轴之间的是另一批梁）；
          //   两样都对上才只算一次；对不上的两边都计入，结果前提醒“可能重复”。
          //   （高度不拿来判断：屋面布置图里常把低处的雨篷也画上，立面里外挑梁在柱半腰也可能就是平面这批）
          const med = a => { const q = a.slice().sort((x, y) => x - y); return q.length ? q[Math.floor(q.length / 2)] : 0; };
          const pcs = pieces.filter(p => p.id === id && p.title && !p.title.detail && !/立面|剖面|详图|大样/.test(p.title.text) && p.p0 && p.p1);
          const sideLen = new Map(); for (const f of outB) if (frs.has(nidF(f.frame))) { const kk = nidF(f.frame) + '|' + (f.side || ''); sideLen.set(kk, (sideLen.get(kk) || 0) + f.len); }
          const Lf = med([...sideLen.values()]), Lp = med(pcs.map(p => p.axisLen || p.len));
          const lenOk = Lf > 0 && Lp > 0 && Math.abs(Lf - Lp) <= Math.max(0.15 * Lf, 500);
          const AXs = segs.filter(q => /轴|AXIS/i.test(q.layer) && q.L > 3000);
          const onAx = p => { const ux = p.p1[0] - p.p0[0], uy = p.p1[1] - p.p0[1], L = Math.hypot(ux, uy) || 1, m = [(p.p0[0] + p.p1[0]) / 2, (p.p0[1] + p.p1[1]) / 2], tol = Math.max(100, 0.6 * (p.label?.t?.h || 300));
            return AXs.some(q => { const vx = q.b[0] - q.a[0], vy = q.b[1] - q.a[1], Lq = Math.hypot(vx, vy) || 1; if (Math.abs(ux * vy - uy * vx) / (L * Lq) > 0.02) return false;
              if (Math.abs((m[0] - q.a[0]) * vy - (m[1] - q.a[1]) * vx) / Lq > tol) return false; const tq = titleOf([(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2]); return !tq || tq === p.title || tq.text === p.title.text; }); };
          const nAx = pcs.filter(onAx).length, axOk = pcs.length > 0 && nAx >= 0.8 * pcs.length;
          const info = { n, nOut, frames: [...frs.values()].map(v => `${v.raw}×${v.n}`).join('、'), spec: e.spec.text, name: e.name || '', Lp: Math.round(Lp), Lf: Math.round(Lf), lenOk, axOk, nAx, nP: pcs.length };
          if (!pcs.length) { frameDupIds[id] = Object.assign(info, { noLine: true }); for (const f of outB) if (frs.has(nidF(f.frame))) { f.sameAs = id; if (/雨[篷蓬棚]/.test(e.name || '')) f.canopy = true; } continue; } // 平面上只写了编号、没画出能量的线：规格、根数和刚架外挑梁对得上，就按刚架立面算
          if (!lenOk && !axOk) continue; // 长度、轴线都对不上（如楼层次梁碰巧和外挑梁同截面、同根数）：不是同一批，不提醒
          if (!(lenOk && axOk)) { frameDupIds[id] = Object.assign(info, { unsure: true }); continue; }
          frameDupIds[id] = info;
          for (const f of outB) if (frs.has(nidF(f.frame))) { f.sameAs = id; if (/雨[篷蓬棚]/.test(e.name || '')) f.canopy = true; } } }
      // 同一榀里柱外侧有挂外挑梁的斜拉杆：外挑梁就是雨篷梁
      for (const f of outB) if (frameParts.some(b => b.brace && b.outside && nidF(b.frame) === nidF(f.frame) && b.title === f.title && b.side && f.side && b.side === f.side)) f.canopy = true; // 斜拉杆要在同一侧（侧别不明不认）
      // 外挑梁量出来的线里，有一小段落在柱子截面高度里（柱翼缘之间的加劲肋/梁翼缘延长线）：外挑梁从柱外翼缘起算，这段扣掉
      for (const f of outB) { if (!f.geom?.length || f.geom.length < 2) continue; const k = f.scale || 1;
        const cols = frameParts.filter(c => c.vert && !c.brace && c.title === f.title && nidF(c.frame) === nidF(f.frame) && c.geom?.length && c.spec?.dims?.h);
        // 柱子只画了一条线（内翼缘或外翼缘）：柱身在这条线哪一侧，看外挑梁主段（最长那段）从哪里起——主段起点正好在柱线或柱线 ± 柱高处，才能定出柱外边；
        //   定不出来就不扣（同一根梁画成一段还是断成几段，量出来的长度要一样）
        const main = f.geom.reduce((a, g) => Math.hypot(g[2] - g[0], g[3] - g[1]) > Math.hypot(a[2] - a[0], a[3] - a[1]) ? g : a), mIn = f.side === 'L' ? Math.max(main[0], main[2]) : Math.min(main[0], main[2]);
        const inCol = g => cols.some(c => { const cx = c.geom[0][0], hh = c.spec.dims.h * k, tol = 30 * k;
          const span = f.side === 'L' ? (Math.abs(mIn - cx) < tol ? [cx, cx + hh] : Math.abs(mIn - (cx - hh)) < tol ? [cx - hh, cx] : null) : (Math.abs(mIn - cx) < tol ? [cx - hh, cx] : Math.abs(mIn - (cx + hh)) < tol ? [cx, cx + hh] : null);
          if (!span || g === main) return false; const lo = span[0] - tol, hi = span[1] + tol;
          // 还要有独立的几何证据：这段和主段之间断开（中间夹着柱翼缘线），CAD 里一根梁碰巧断成两段、首尾相接的不算
          const gEnd = f.side === 'L' ? Math.min(g[0], g[2]) : Math.max(g[0], g[2]); if (Math.abs(gEnd - mIn) < 5 * k) return false;
          const ys = c.geom.flatMap(q => [q[1], q[3]]); return Math.min(g[0], g[2]) >= lo && Math.max(g[0], g[2]) <= hi && Math.abs(g[3] - g[1]) < 0.1 * Math.abs(g[2] - g[0]) + 1 && g[1] >= Math.min(...ys) - 50 * k && g[1] <= Math.max(...ys) + 50 * k; });
        const drop = f.geom.filter(inCol); if (!drop.length || drop.length === f.geom.length) continue;
        const dl = drop.reduce((a, g) => a + Math.hypot(g[2] - g[0], g[3] - g[1]), 0) / k; if (dl < 50 || dl > 0.3 * f.len) continue;
        f.geom = f.geom.filter(g => !inCol(g)); f.len = Math.round((f.len - dl) / 5) * 5; f.inColCut = Math.round(dl); }
      // 柱外侧的外挑梁挂在柱半腰（梁比同侧柱顶低得多，不是屋面檐口外伸）、又有 1.5 m 以上长：这是雨篷梁（屋面挑檐在柱顶，吊车牛腿短）
      for (const f of outB) { if (f.canopy || !f.geom?.length || f.len < 1500) continue;
        const ys = f.geom.flatMap(g => [g[1], g[3]]), xs = f.geom.flatMap(g => [g[0], g[2]]), yB = Math.max(...ys), xIn = f.side === 'L' ? Math.max(...xs) : Math.min(...xs);
        const cols = frameParts.filter(c => c.vert && !c.brace && c.title === f.title && nidF(c.frame) === nidF(f.frame) && c.geom?.length && c.geom.some(g => Math.abs(g[0] - xIn) < 1500 * (f.scale || 1)));
        if (!cols.length) continue; const cy = cols.flatMap(c => c.geom.flatMap(g => [g[1], g[3]])), top = Math.max(...cy), bot = Math.min(...cy), H = top - bot;
        if (H > 0 && top - yB > Math.max(1500 * (f.scale || 1), 0.15 * H) && yB - bot > 0.2 * H) { f.canopy = true; f.canopyBy = 'mid'; } } }
    framePerT = [...perT].map(([tt, m]) => ({ title: tt.text, sheet: sheetOf(tt.p), m }));
    frameCnt = cnt; frameIds = [...new Set(frameParts.map(f => nidF(f.frame)))]; frameLabs = fLab;
    secMembers({ SEC, lvl, depthOk, fsegs, frameTitles, fLab, bareFT, FIDRE, secLeader });
  }
  // 雨篷范围里的系杆归雨篷系杆：雨篷梁（构件表名称写“雨篷/雨蓬梁”的编号、和刚架立面柱外侧外挑梁对上的编号、按立面推算的雨篷外挑梁）在平面图上围出的范围里，
  //   和雨篷梁垂直的系杆（圆管、圆钢）是雨篷系杆（深化清单单列“雨棚拉杆、系杆”）；梁根部（靠房子一侧）那道是檐口系杆，不算
  { const canId = id => { const e = (specMap.get(id) || [])[0]; return !!((e && /雨[篷蓬棚]/.test(e.name || '')) || (frameDupIds[id] && !frameDupIds[id].unsure)); };
    // 只拿雨篷梁（外挑梁）围范围：雨篷檩条和墙平行，不能拿来定范围
    const beamId = id => { const e = (specMap.get(id) || [])[0]; return !!e && !/檩/.test(e.name || '') && (/梁/.test(e.name || '') || /^(H|HN|HM|HW|BH|WH|I|BOX|RECT)$/.test(e.spec?.kind || '')); };
    const zs0 = canopyZones.slice(), byT = new Map();
    for (const p of pieces) if (p.p0 && p.p1 && canId(p.id) && beamId(p.id)) (byT.get(p.title) || byT.set(p.title, []).get(p.title)).push([p.p0, p.p1]);
    for (const [title, segs] of byT) zs0.push({ title, segs });
    // 同一张图里各面墙外的雨篷分开围：同方向、挑出范围（从墙到梁头）重叠的梁算一排（同一面墙外），每排单独一个范围；
    //   不分开的话南北两面墙的雨篷会围出整栋房子，房子里的屋面系杆、拉条都被当成雨篷系杆
    const zs = []; for (const z of zs0) { const rows2 = [];
      for (const s0 of z.segs) { const V0 = Math.abs(s0[1][1] - s0[0][1]) > Math.abs(s0[1][0] - s0[0][0]), ax = V0 ? 1 : 0, lo = Math.min(s0[0][ax], s0[1][ax]), hi = Math.max(s0[0][ax], s0[1][ax]);
        let st = rows2.find(o => o.V === V0 && Math.min(o.hi, hi) - Math.max(o.lo, lo) >= 0.5 * Math.min(o.hi - o.lo, hi - lo));
        if (!st) rows2.push(st = { V: V0, lo, hi, segs: [] }); st.segs.push(s0); st.lo = Math.min(st.lo, lo); st.hi = Math.max(st.hi, hi); }
      for (const st of rows2) zs.push({ title: z.title, segs: st.segs }); }
    const mid = s => [(s[0][0] + s[1][0]) / 2, (s[0][1] + s[1][1]) / 2];
    for (const z of zs) { if (!z.title || !z.segs.length) continue;
      const V = z.segs.reduce((a, s) => a + Math.abs(s[1][1] - s[0][1]), 0) > z.segs.reduce((a, s) => a + Math.abs(s[1][0] - s[0][0]), 0); // 雨篷梁竖着画
      const A = m => V ? m[1] : m[0], C = m => V ? m[0] : m[1], L = Math.max(...z.segs.map(s => dist(s[0], s[1])));
      const as = z.segs.flatMap(s => [A(s[0]), A(s[1])]), cs = z.segs.flatMap(s => [C(s[0]), C(s[1])]);
      const a0 = Math.min(...as), a1 = Math.max(...as), c0 = Math.min(...cs), c1 = Math.max(...cs); if (c1 - c0 < 0.5 * L) continue; // 至少要两根梁围出范围
      // 梁根部在哪头：两头外侧半个梁长的范围里，别的构件线多的那头是房子
      let lo = 0, hi = 0; for (const q of pieces.filter(p => p.title === z.title && p.p0 && p.p1).map(p => [p.p0, p.p1]).concat(unlabeled.filter(u => u.title === z.title && u.p0 && u.p1).map(u => [u.p0, u.p1]))) {
        const m = mid(q); if (C(m) < c0 || C(m) > c1) continue; if (A(m) < a0 - 1 && A(m) >= a0 - 0.5 * L) lo++; else if (A(m) > a1 + 1 && A(m) <= a1 + 0.5 * L) hi++; }
      // 根部那道（梁根部连线上、离根部不到 max(0.5 m, 5% 梁长)）是房子本身的檐口系杆，不算雨篷系杆；其余在雨篷范围里的都算
      const rB = Math.max(500, 0.05 * L), okA = a => lo >= hi ? a >= a0 + rB && a <= a1 + 100 : a >= a0 - 100 && a <= a1 - rB;
      for (const p of pieces) { if (p.title !== z.title || !p.p0 || !p.p1 || p.canopyTie || canId(p.id)) continue; const e = (specMap.get(p.id) || [])[0];
        if (!e || !e.spec || !(/^(PIPE|ROD)$/.test(e.spec.kind) || /系杆/.test(e.name || ''))) continue;
        const ln = dist(p.p0, p.p1); if (!(ln > 0) || Math.abs(A(p.p1) - A(p.p0)) > 0.2 * ln) continue; // 和雨篷梁垂直
        const m = mid([p.p0, p.p1]); if (C(m) < c0 - 100 || C(m) > c1 + 100 || !okA(A(m))) continue;
        p.canopyTie = true; } } }

  // 7.951) 图名写明“X轴”的立面布置图（柱间支撑立面、雨篷刚架立面……）里只写截面、没有编号的构件：
  //   门式支撑的梁和附加柱（“刚架柱＋H400x200x6x10”）、托架梁、雨篷柱、山墙外挑的雨篷梁……
  //   截面文字配“间距≈截面高”的双线轮廓量长度（同刚架立面）；再按轴号和别的图对一遍，避免重复、找出冲突：
  //   ① 柱在 n 轴上：n 轴刚架（平面图里 n 轴上标的 GJ 编号）立面在本字母轴上也画了柱 → 同一根柱，已在刚架里计入，不重复；
  //      刚架立面里没有这根柱 → 按本立面计入，并提示两图不一致
  //   ② 最上一层的梁：屋面平面图同一轴线、同一跨标了截面不同的编号 → 两图冲突，提示；
  //      平面和立面同一位置截面不同：一般两样都计入、列入自检；平面那几段画在这个编号很少用的图层上时，可能是改图残留、也可能两样都有，
  //      平面那几段不删，列为推算待确认（以前直接不计；深化清单核对证明两样都有）
  //   ③ 端轴以外的外挑梁（山墙雨篷梁）：平面图同一端画了好几根同样长短、没写截面的线 → 本立面这根照计，
  //      其余各根按本立面的截面推算（待确认）；剖面图里配的拉杆（圆管）每根外挑梁一根，也按推算列出
  function secMembers({ SEC, lvl, depthOk, fsegs, frameTitles, fLab, secLeader }) {
    const NUMRE = /^\d{1,3}$/, LETRE = /^(\d+\/)?[A-Z]{1,2}$/, GRIDRE = /^\s*((?:\d+\/)?[A-Z]{1,2}|\d{1,3})(?:\s*[、,，&和]\s*(?:(?:\d+\/)?[A-Z]{1,2}|\d{1,3})|\s*\/\s*[A-Z]{1,2})*\s*轴/; // “B、F轴”“B/E轴柱间支撑…”几根轴线合用一张立面：按第一根轴线认网格，根数倍数另按图名算
    const cands = titles.filter(t => !t.detail && /立面|剖面/.test(t.text) && GRIDRE.test(t.text) && !/檩条|墙梁|墙面|屋面|女儿墙/.test(t.text) && !frameTitles.includes(t));
    // 没有“X轴立面”也要往下走：柱上另加的截面（④）也可能写在刚架立面里
    const viewTexts = new Map(); for (const t of texts) { const tt = titleOf(t.p); if (!tt) continue; (viewTexts.get(tt) || viewTexts.set(tt, []).get(tt)).push(t); }
    const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
    const gridOf = (tt, horizLet) => { const vt = viewTexts.get(tt) || [];
      const nums = new Map(); for (const u of bubbleRow(vt, NUMRE, true)) (nums.get(+u.s) || nums.set(+u.s, []).get(+u.s)).push(u.c[0]);
      const lets = new Map(); for (const u of bubbleRow(vt, LETRE, !!horizLet, 2)) (lets.get(u.s) || lets.set(u.s, []).get(u.s)).push(horizLet ? u.c[0] : u.c[1]);
      const N = new Map([...nums].map(([n, xs]) => [n, med(xs)])), Lt = new Map([...lets].map(([s, v]) => [s, med(v)]));
      const xs = [...N.values()].sort((a, b) => a - b); const bay = med(xs.slice(1).map((x, i) => x - xs[i])) || 0;
      return { N, Lt, bay }; };
    const addConf = s => { if (!warnings.includes(s)) warnings.push(s); };
    // 平面图：数字轴（沿 x）、字母轴（沿 y）；n 轴上标的刚架编号
    const plans = titles.filter(t => !t.detail && !/立面|剖面|详图|大样|节点|示意/.test(t.text)).map(t => ({ t, g: gridOf(t, false) })).filter(o => o.g.N.size >= 3 && o.g.Lt.size >= 2);
    const axisFrame = new Map();
    for (const f of fLab) { const pl = plans.find(o => o.t === f.tt); if (!pl) continue; let best = null;
      for (const [n, x] of pl.g.N) { const d = Math.abs(x - f.c[0]); if (!best || d < best.d) best = { n, d }; }
      if (best && best.d <= 0.45 * pl.g.bay && !axisFrame.has(best.n)) axisFrame.set(best.n, f.id); }
    // 各编号常用的图层：平面图里的标注配到了这个编号很少用的图层上，多半是改图后没改编号
    const idLay = new Map(); for (const p of pieces) { const m = idLay.get(p.id) || idLay.set(p.id, new Map()).get(p.id); m.set(p.layer, (m.get(p.layer) || 0) + 1); }
    const layShare = (id, ly) => { const m = idLay.get(id); if (!m) return 1; const tot = [...m.values()].reduce((a, b) => a + b, 0); return (m.get(ly) || 0) / tot; };
    const sameSec = (a, b) => a && b && a.wPerM && b.wPerM && Math.abs(a.wPerM - b.wPerM) / b.wPerM <= 0.03;
    const superseded = new Map(), conflicts = new Map(), cantis = [];
    for (const V of cands) {
      const G0 = GRIDRE.exec(V.text)[1], gNum = /^\d+$/.test(G0), shV = sheetOf(V.p);
      const vt = viewTexts.get(V) || [];
      // “刚架柱＋H400x200x6x10”：前半是已有构件，后半是另加的截面
      const secT = vt.map(t => { const m = /^\s*([一-龥]{1,6})\s*[+＋]\s*(.+)$/.exec(t.text.trim()); const s = (m ? m[2] : t.text).trim(); return { t, s, addOn: !!m, pre: m ? m[1] : '' }; })
        .filter(o => SEC.test(o.s) && depthOk(parseSpec(o.s)));
      if (!secT.length) continue;
      const X = vt.map(t => t.p[0]), Y = vt.map(t => t.p[1]); const M = 6000;
      const bx0 = Math.min(...X) - M, bx1 = Math.max(...X) + M, by0 = Math.min(...Y) - M, by1 = Math.max(...Y) + M;
      const pool = fsegs.filter(q => Math.min(q.a[0], q.b[0]) >= bx0 && Math.max(q.a[0], q.b[0]) <= bx1 && Math.min(q.a[1], q.b[1]) >= by0 && Math.max(q.a[1], q.b[1]) <= by1
        && sheetOf(q.a) === shV && titleOf([(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2]) === V);
      const L1 = secT.map(o => ({ text: o.s, sp: parseSpec(o.s), c: textCenter(o.t), vert: Math.abs(Math.sin(o.t.rot || 0)) > 0.7, rot: o.t.rot || 0, t: o.t, addOn: o.addOn, pre: o.pre }));
      const lv = vt.map(t => ({ v: lvl(t.text), y: t.p[1] })).filter(o => o.v !== null);
      const poolK = kk => pool.filter(q => q.L >= 150 * kk);
      let k = null, res = null;
      if (lv.length >= 2) { lv.sort((a, b) => a.v - b.v); const lo = lv[0], hi = lv[lv.length - 1];
        if (hi.v - lo.v >= 2) { const kRaw = (hi.y - lo.y) / ((hi.v - lo.v) * 1000); const k0 = [1, 2, 2.5, 4, 5, 10, 20, 25].reduce((a, b) => Math.abs(b - kRaw) < Math.abs(a - kRaw) ? b : a, 1);
          if (Math.abs(k0 - kRaw) / k0 <= 0.08) { k = k0; res = frameMembersOf(poolK(k), L1, k); } } }
      if (k === null) { let bestN = 0; for (const k1 of [1, 2, 2.5, 4, 5, 10, 20, 25]) { const r1 = frameMembersOf(poolK(k1), L1, k1); const n1 = r1.parts.filter(q => q.lev === 2).length; if (n1 > bestN) { bestN = n1; k = k1; res = r1; } }
        if (bestN < secT.length / 2) continue; }
      for (const u of res.unmatched) addConf(`${V.text}：截面“${u.text}”旁边没找到对应的双线构件，没有计入，请核对`);
      const g = gridOf(V, gNum); // 纵向立面（字母轴）：沿 x 排的是数字轴号；山墙立面（数字轴）：沿 x 排的是字母轴号
      const axX = (gNum ? [...g.Lt].map(([s, x]) => ({ s, x })) : [...g.N].map(([n, x]) => ({ s: n, x }))).sort((a, b) => a.x - b.x);
      const bayV = gNum ? med(axX.slice(1).map((a, i) => a.x - axX[i].x)) || 0 : g.bay;
      const ext = mb => { const xs = [], ys = []; for (const t of mb.trG.flat()) for (const s of t.segs) { xs.push(s.q.a[0], s.q.b[0]); ys.push(s.q.a[1], s.q.b[1]); } return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; };
      const vMem = res.members.filter(m => !m.H).map(m => Object.assign({ m }, ext(m)));
      const parts = res.parts.filter(q => q.len >= 300).map(q => { const mb = res.members.find(m => m.lb === q.lb); return { q, e: mb ? ext(mb) : null }; }).filter(o => o.e);
      if (!parts.length) continue;
      const yTop = Math.max(...parts.map(o => o.e.y1)), yBot = Math.min(...parts.map(o => o.e.y0)), Hv = yTop - yBot;
      for (const { q, e } of parts) {
        const lb = q.lb, sp = q.sp; let len = q.len, st = 'ok', note = '', axis = null, bay = null, cat;
        if (!q.H) { // 柱
          const xc = (e.x0 + e.x1) / 2; const nb = axX.slice().sort((a, b) => Math.abs(a.x - xc) - Math.abs(b.x - xc))[0];
          if (nb && Math.abs(nb.x - xc) <= Math.max(0.3 * (bayV || 0), 1500 * k)) axis = nb.s;
          cat = lb.addOn ? '附加柱' : '钢柱';
          const at = gNum ? `${G0} 轴/${axis} 轴` : `${axis} 轴/${G0} 轴`;
          if (lb.addOn) note = `图上写“${lb.pre}＋${lb.text}”：${lb.pre}已在${/刚架|钢架/.test(lb.pre) ? '刚架' : '相应构件'}里计入，这里只计另加的 ${lb.text}`;
          else if (axis !== null) {
            const fid = gNum ? axisFrame.get(+G0) : axisFrame.get(axis), gl = gNum ? axis : G0;
            if (fid) { const fp = frameParts.filter(f => nidF(f.frame) === nidF(fid) && f.vert && !f.brace && f.grid === gl);
              if (fp.length) { st = 'dup'; note = `${at} 的柱在刚架 ${fid} 立面里也画了，已在刚架里计入，这里不重复计`;
                if (!fp.some(f => sameSec(f.spec, sp))) addConf(`${at} 的柱：「${V.text}」写 ${lb.text}，刚架 ${fid} 立面写 ${[...new Set(fp.map(f => f.text))].join('、')}，两图不一致，现按刚架立面计，请核对`); }
              else { note = `刚架 ${fid} 立面里 ${gl} 轴上没有这根柱，按本立面计入`; addConf(`${at}：「${V.text}」画了柱 ${lb.text}，但刚架 ${fid} 立面里这里没有柱，两图不一致，现按「${V.text}」计入，请核对`); } }
          }
        } else { // 梁
          let t1 = q.t1, t2 = q.t2; const yc = (e.y0 + e.y1) / 2;
          for (const v of vMem) { if (v.y1 < yc - 20 * k || v.y0 > yc + 20 * k) continue;
            if (t1 >= v.x0 - 30 * k && t1 <= v.x1 + 30 * k && v.x1 < t2) t1 = Math.max(t1, v.x1);
            if (t2 >= v.x0 - 30 * k && t2 <= v.x1 + 30 * k && v.x0 > t1) t2 = Math.min(t2, v.x0); }
          if (t2 - t1 < q.t2 - q.t1 - 1) { len = q.len * (t2 - t1) / (q.t2 - q.t1); note = '梁两端画进柱里的部分已扣到柱边'; }
          cat = '钢梁';
          const xm = (t1 + t2) / 2, ax0 = axX[0], ax1 = axX[axX.length - 1];
          // 外挑梁要伸出最外侧的柱：立面里端轴的轴号漏读时（如 34 轴号没识别），端跨里两头都有柱的梁不能当外挑梁
          const cX0 = vMem.length ? Math.min(...vMem.map(v => v.x0)) : null, cX1 = vMem.length ? Math.max(...vMem.map(v => v.x1)) : null;
          // 梁端下面有一根往下伸的竖线（柱轮廓，没写截面的柱也算）→ 这一端有柱撑着，不是悬挑端
          const colAt = x => pool.some(q => Math.abs(q.a[0] - q.b[0]) <= 5 * k && Math.abs((q.a[0] + q.b[0]) / 2 - x) <= 150 * k && Math.min(q.a[1], q.b[1]) < e.y0 - 2000 * k && Math.max(q.a[1], q.b[1]) >= e.y0 - 300 * k);
          //   （不按“伸出多长”一票否决：9 m 梁外伸 1.5 m 也是外挑；只要梁端伸过最外侧的柱、端头下面没有柱）
          const outL = (cX0 === null || t1 < cX0 - 300 * k) && !colAt(t1), outR = (cX1 === null || t2 > cX1 + 300 * k) && !colAt(t2);
          if (ax0 && bayV && ((t2 <= ax0.x + 0.15 * bayV && outL) || (t1 >= ax1.x - 0.15 * bayV && outR))) {
            cat = '外挑梁'; const left = t2 <= ax0.x + 0.15 * bayV && outL; bay = left ? ['<', ax0.s] : ['>', ax1.s];
            note = '端轴以外的外挑梁（如山墙雨篷梁）';
            cantis.push({ V, G0, gNum, side: bay[0], end: bay[1], sp, text: lb.text, len, dE: t2 - t1, e, k, g, pool, p: lb.t.p });
          } else {
            for (let i = 0; i + 1 < axX.length; i++) if (xm >= axX[i].x && xm < axX[i + 1].x) bay = [axX[i].s, axX[i + 1].s];
            // 最上一层的梁（檐口、托架）：和平面图同一轴线、同一跨上的构件对一遍
            if (bay && !gNum && e.y1 >= yTop - 0.08 * Hv) for (const pl of plans) {
              const yP = pl.g.Lt.get(G0), xa = pl.g.N.get(bay[0]), xb = pl.g.N.get(bay[1]); if (yP === undefined || xa === undefined || xb === undefined) continue;
              // 平面图里这根梁不一定正好画在轴线上（如雨篷托架梁在 1/D 轴内侧 2 m）：在轴线两侧（不超过到相邻字母轴距离的 30%、且 ≤3 m）找离轴线最近的那一排线
              const ys = [...pl.g.Lt.values()].filter(y => Math.abs(y - yP) > 1).map(y => Math.abs(y - yP)); const tolY = Math.min(3000, 0.3 * (ys.length ? Math.min(...ys) : 10000));
              const lo = Math.min(xa, xb), hi = Math.max(xa, xb);
              const near = pieces.filter(p => p.title === pl.t && p.p0 && p.p1 && Math.abs(p.p0[1] - p.p1[1]) <= 50 && Math.abs(p.p0[1] - yP) <= tolY
                && Math.min(hi, Math.max(p.p0[0], p.p1[0])) - Math.max(lo, Math.min(p.p0[0], p.p1[0])) >= 0.5 * (hi - lo));
              const yRow = near.length ? near.map(p => p.p0[1]).sort((a, b) => Math.abs(a - yP) - Math.abs(b - yP))[0] : null;
              const hits = near.filter(p => Math.abs(p.p0[1] - yRow) <= 100);
              for (const p of hits) { const spP = specFor(p.id, p.sheet)?.spec; if (!spP || /^(C|Z)$/.test(spP.kind)) continue;
                if (sameSec(spP, sp)) { st = 'dup'; note = `${pl.t.text}里同一位置已按编号 ${p.id} 计入，这里不重复计`; continue; }
                const sh = layShare(p.id, p.layer), sup = sh <= 0.25, key = `${pl.t.text}|${p.id}|${V.text}|${sup ? 1 : 0}`;
                const c = conflicts.get(key) || conflicts.set(key, { pl: pl.t.text, id: p.id, spP: spP.text, V: V.text, layer: p.layer, sup, n: 0, sec: new Set(), bays: [] }).get(key);
                c.n++; c.sec.add(lb.text); c.bays.push(bay.join('~'));
                if (sup) superseded.set(p, c); } }
          }
        }
        secParts.push({ title: V, sheet: shV, spec: sp, text: lb.text, len: Math.round(len / 5) * 5, vert: !q.H, cat, st, note, axis, bay, grid: G0, scale: k, lev: q.lev, depth: Math.round(q.depth), p: lb.t.p, n: 1 });
        if (cat === '外挑梁' && cantis.length && cantis[cantis.length - 1].p === lb.t.p) cantis[cantis.length - 1].row = secParts[secParts.length - 1];
      }
    }
    for (const c of conflicts.values()) addConf(`${c.pl}在 ${[...new Set(c.bays)].slice(0, 6).join('、')}${new Set(c.bays).size > 6 ? ' 等' : ''} 轴间标的 ${c.id}（${c.spP}，${c.n} 段）和「${c.V}」同一位置画的 ${[...c.sec].join('、')} 不一致` +
      (c.sup ? `；平面图这几段线画在「${c.layer}」图层上（${c.id} 一般不画在这个图层），可能是改图后编号没改，也可能两样都有（如雨篷梁旁另有系杆、拉杆）：立面的照计，平面这 ${c.n} 段 ${c.id} 列为推算待确认，请核对` : '，两样都已计入，请核对'));
    // 判不清是不是同一根构件：平面那几段不删，列为推算待确认（深化清单核对过的例子里两样都有）
    for (const [p, c] of superseded) p.conflictQ = `和「${c.V}」同一位置画的 ${[...c.sec].join('、')} 截面不同；这段线画在「${c.layer}」图层（${c.id} 一般不画在这个图层），可能是改图残留，也可能两样都有，列为推算待确认`;
    // ③ 端轴以外的外挑梁：平面图同一端、同样长短、没写截面的线 → 其余各根按立面截面推算
    //   立面里一根外挑梁常分两段写截面（根部等截面 + 端部变截面“H250~350…”）：同一立面、同一端、同一排首尾相接的几段先合成一根，再和平面的线比长短
    const used = new Set(), groups = new Map(), comps = [];
    for (const c of cantis) { if (c.gNum) continue;
      const o = comps.find(o => o.V === c.V && o.side === c.side && o.end === c.end && Math.min(o.e.y1, c.e.y1) - Math.max(o.e.y0, c.e.y0) > -200 * c.k
        && Math.max(o.e.x0, c.e.x0) - Math.min(o.e.x1, c.e.x1) <= 400 * c.k);
      if (o) { o.parts.push(c); o.dE += c.dE; o.len += c.len; o.e = { x0: Math.min(o.e.x0, c.e.x0), x1: Math.max(o.e.x1, c.e.x1), y0: Math.min(o.e.y0, c.e.y0), y1: Math.max(o.e.y1, c.e.y1) }; }
      else comps.push(Object.assign({}, c, { parts: [c], e: Object.assign({}, c.e) })); }
    for (const o of comps) { const m = o.parts.slice().sort((a, b) => b.len - a.len)[0]; o.sp = m.sp; o.text = o.parts.map(p => p.text).join(' + '); }
    if (opt._noCanti) comps.length = 0; // 调试用：关掉这一步，检查兜底估算
    for (const c of comps) {
      for (const pl of plans) {
        const xEnd = pl.g.N.get(c.end), yP = pl.g.Lt.get(c.G0); if (xEnd === undefined || yP === undefined || !pl.g.bay || !c.g.bay) continue;
        const r = pl.g.bay / c.g.bay, Lp = c.dE * r, tolY = Math.max(300, 0.05 * pl.g.bay), left = c.side === '<';
        // 檩条/拉条/支撑图层上的线是檩条类，不能套立面里 H 型钢外挑梁的截面
        const cand = unlabeled.filter(u => u.title === pl.t && u.p0 && u.p1 && !/檩|PURLIN|拉条|撑|ZC|墙梁/i.test(u.layer || '') && Math.abs(u.p0[1] - u.p1[1]) <= 0.02 * u.len && Math.abs(u.len - Lp) <= 0.12 * Lp
          && (left ? Math.max(u.p0[0], u.p1[0]) <= xEnd + 0.05 * pl.g.bay && Math.min(u.p0[0], u.p1[0]) < xEnd - 0.5 * Lp
                   : Math.min(u.p0[0], u.p1[0]) >= xEnd - 0.05 * pl.g.bay && Math.max(u.p0[0], u.p1[0]) > xEnd + 0.5 * Lp));
        const own = cand.filter(u => Math.abs(u.p0[1] - yP) <= tolY); if (!own.length) continue; // 本轴线上也要有一根，才说明平面图这批线就是这种外挑梁
        const key = pl.t.text + '|' + c.side + '|' + c.end; const gp = groups.get(key) || groups.set(key, { pl, r, lines: new Set(), cs: [] }).get(key);
        for (const u of cand) gp.lines.add(u); gp.cs.push(c); c.plan = gp; break;
      }
    }
    // 平面图里端轴以外、同一字母轴上已经标了编号的同截面梁（如雨篷梁 YPL1 每根都标了）：立面里的外挑梁就是它，按平面编号计，立面这根不重复计
    for (const c of comps) { if (c.plan || c.gNum) continue; const left = c.side === '<';
      for (const pl of plans) { const yP = pl.g.Lt.get(c.G0); if (yP === undefined || !pl.g.bay) continue; const xs = [...pl.g.N.values()]; if (!xs.length) continue;
        const xE = left ? Math.min(...xs) : Math.max(...xs), tolY = Math.max(300, 0.05 * pl.g.bay);
        const at = pieces.filter(p => p.title === pl.t && p.p0 && p.p1 && Math.abs(p.p0[1] - p.p1[1]) <= 50 && (left ? Math.max(p.p0[0], p.p1[0]) <= xE + 0.05 * pl.g.bay : Math.min(p.p0[0], p.p1[0]) >= xE - 0.05 * pl.g.bay));
        let hits = at.filter(p => sameSec(specFor(p.id, p.sheet)?.spec, c.sp)), diff = false;
        // 位置、挑出长度都对得上，只是截面写得不一样（两张表对同一个编号写了两种截面，或立面和平面写法不一致）：还是同一根梁，只计一次，截面不一致另外点名
        if (!hits.some(p => Math.abs(p.p0[1] - yP) <= tolY) && c.g.bay) { const Lp = c.dE * pl.g.bay / c.g.bay;
          const o = at.find(p => Math.abs(p.p0[1] - yP) <= tolY && /^H/i.test(specFor(p.id, p.sheet)?.spec?.kind || '') && Math.abs(p.len - Lp) <= 0.12 * Lp && ((specMap.get(p.id) || []).some(e => sameSec(e.spec, c.sp)) || /YP|雨/.test(p.id)));
          if (o) { hits = at.filter(p => p.id === o.id); diff = true; } }
        if (!hits.some(p => Math.abs(p.p0[1] - yP) <= tolY)) continue;
        c.planLab = { pl, id: hits[0].id, n: hits.length, diff };
        if (diff) elevSpec.push({ id: hits[0].id, table: specFor(hits[0].id, hits[0].sheet).spec.text, other: c.sp.text, where: c.V.text, p: c.p });
        for (const q of c.parts) if (q.row) { q.row.st = 'dup'; q.row.note = `${q.row.note}；「${pl.t.text}」里同一位置标了 ${hits[0].id}（${diff ? `那边的构件表写 ${specFor(hits[0].id, hits[0].sheet).spec.text}，两处截面不一致，请核对` : '同截面'}），已按平面编号计入，这里不重复计`; }
        break; } }
    // 平面上这批线旁边写的编号（构件表里没有规格，如连廊雨蓬梁“YPL2”）、旁边写了“雨篷/雨蓬”的 → 雨篷梁（拉杆归雨篷拉杆）
    const IDT = /^\s*([A-Z]{1,4}\d{1,3}[a-z]?)\s*$/;
    for (const gp of groups.values()) {
      const L = [...gp.lines], vt = viewTexts.get(gp.pl.t) || [];
      const x0 = Math.min(...L.map(u => Math.min(u.p0[0], u.p1[0]))), x1 = Math.max(...L.map(u => Math.max(u.p0[0], u.p1[0]))), y0 = Math.min(...L.map(u => u.p0[1])), y1 = Math.max(...L.map(u => u.p0[1]));
      const Lm = Math.max(...L.map(u => u.len)), pad = Math.max(3000, 2 * Lm);
      gp.canopy = vt.some(t => /雨[篷蓬棚]/.test(t.text || '') && t.p[0] >= x0 - pad && t.p[0] <= x1 + pad && t.p[1] >= y0 - pad && t.p[1] <= y1 + pad);
      const ids = new Map(); for (const t of vt) { const m = IDT.exec(t.text || ''); if (!m || specMap.has(m[1])) continue; const h = t.h || 300, c0 = textCenter(t);
        if (L.some(u => Math.abs(c0[1] - u.p0[1]) <= 2 * h && c0[0] >= Math.min(u.p0[0], u.p1[0]) - h && c0[0] <= Math.max(u.p0[0], u.p1[0]) + h)) ids.set(m[1], (ids.get(m[1]) || 0) + 1); }
      const top = [...ids].sort((a, b) => b[1] - a[1])[0]; gp.id = top && top[1] >= 0.5 * L.length ? top[0] : null;
      // 有编号的：只算旁边写了这个编号的线（同样长短、但没标编号的线可能是别的东西，如雨篷边梁、檐口线），去掉的留给“没编号的线”提醒
      if (gp.id) { const lab = u => vt.some(t => { const m = IDT.exec(t.text || ''); if (!m || m[1] !== gp.id) return false; const h = t.h || 300, c0 = textCenter(t);
          return Math.abs(c0[1] - u.p0[1]) <= 2 * h && c0[0] >= Math.min(u.p0[0], u.p1[0]) - h && c0[0] <= Math.max(u.p0[0], u.p1[0]) + h; });
        const keep = L.filter(lab); if (keep.length) { for (const u of L) if (!keep.includes(u)) gp.lines.delete(u); L.length = 0; L.push(...keep); } }
      const cat = gp.canopy ? '雨篷外挑梁' : '外挑梁';
      if (gp.canopy) canopyZones.push({ title: gp.pl.t, segs: L.map(u => [u.p0, u.p1]) });
      for (const c of gp.cs) for (const p of c.parts) if (p.row) { p.row.cat = cat; if (gp.id) { p.row.id = gp.id; p.row.note = `${p.row.note}；平面图里这根梁标的是 ${gp.id}（构件表里没有规格），截面按本立面`; } }
      if (gp.id) { const c0 = gp.cs[0], one = c0.parts.length === 1;
        estNoSpec.set(gp.id, { n: L.length, level: '高', spec: c0.text, wPerM: one && c0.sp?.wPerM ? +c0.sp.wPerM.toFixed(2) : null, Lmin: Math.round(Math.min(...L.map(u => u.len))), Lmax: Math.round(Math.max(...L.map(u => u.len))),
          how: `平面「${gp.pl.t.text}」里 ${gp.id} 共 ${L.length} 根（构件表里没有规格）：${gp.cs.length} 根所在轴线的立面（${gp.cs.map(c => '「' + c.V.text + '」').join('、')}）画了同一位置的外挑梁，截面按立面 ${c0.text}${one ? '' : '（分段按各段截面算）'}；其余 ${L.length - gp.cs.length} 根按同样截面、平面量的长度推算` }); }
    }
    const sd = (pt, q) => { const dx = q.b[0] - q.a[0], dy = q.b[1] - q.a[1]; const t = Math.max(0, Math.min(1, ((pt[0] - q.a[0]) * dx + (pt[1] - q.a[1]) * dy) / (dx * dx + dy * dy || 1))); return dist(pt, [q.a[0] + t * dx, q.a[1] + t * dy]); };
    const tieOf = c => {
      const kk = c.k, diag = q => { const a = Math.min(q.ang, Math.PI - q.ang); return a > 0.17 && a < 1.4 && q.L >= 1000 * kk; };
      const nearCanti = q => { const low = q.a[1] < q.b[1] ? q.a : q.b; return !(low[0] < c.e.x0 - 800 * kk || low[0] > c.e.x1 + 800 * kk || low[1] < c.e.y0 - 800 * kk || low[1] > c.e.y1 + 1500 * kk); };
      // a) 本立面里就写了圆管/圆钢截面（文字用引线指着外挑梁上方的斜杆）：量引线所指的那根斜线（双线画的圆管只算一根）
      for (const u of viewTexts.get(c.V) || []) { const s = parseSpec(u.text); if (!s || !/^(PIPE|ROD)$/.test(s.kind)) continue;
        const D = s.dims.D || s.dims.d || 0, ref = (secLeader && secLeader(u)) || textCenter(u);
        let best = null; for (const q of c.pool) { if (!diag(q) || !nearCanti(q)) continue; const d = sd(ref, q); if (d <= Math.max(1.5 * D * kk, 300 * kk) && (!best || d < best.d)) best = { q, d }; }
        if (best) return { sp: s, text: u.text.trim(), view: c.V.text, len: best.q.L / kk, same: true };
      }
      // b) 剖面/详图里和外挑梁同截面（高×宽相同）的图上写的圆管/圆钢；立面里外挑梁上方一对平行斜线、间距≈管径
      const d0 = c.sp.dims || {}; if (!d0.h || !d0.b) return null;
      for (const t of titles) { if (!/剖面|详图|大样/.test(t.text)) continue; const vt = viewTexts.get(t) || [];
        if (!vt.some(u => { const s = parseSpec(u.text); return s && s.dims && Math.abs((s.dims.h || 0) - d0.h) < 1 && Math.abs((s.dims.b || 0) - d0.b) < 1; })) continue;
        const pu = vt.map(u => ({ u, s: parseSpec(u.text) })).find(o => o.s && /^(PIPE|ROD)$/.test(o.s.kind)); if (!pu) continue;
        const D = pu.s.dims.D || pu.s.dims.d;
        const P = c.pool.filter(diag);
        let best = null;
        for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const A = P[i], B = P[j]; if (Math.abs(A.ang - B.ang) > 0.03) continue;
          const ux = Math.cos(A.ang), uy = Math.sin(A.ang); const sep = Math.abs(-(B.a[0] - A.a[0]) * uy + (B.a[1] - A.a[1]) * ux) / kk; if (Math.abs(sep - D) > 0.25 * D) continue;
          const low = A.a[1] < A.b[1] ? A.a : A.b; if (low[0] < c.e.x0 - 300 * kk || low[0] > c.e.x1 + 300 * kk || low[1] < c.e.y0 - 300 * kk || low[1] > c.e.y1 + 800 * kk) continue;
          const L = (A.L + B.L) / 2 / kk; if (!best || L > best.L) best = { L }; }
        if (best) return { sp: pu.s, text: pu.u.text.trim(), view: t.text, len: best.L };
      }
      return null; };
    for (const c of comps) {
      const tie = tieOf(c); if (!tie) continue;
      const lab = c.plan?.id || c.planLab?.id, tcat = c.plan?.canopy || /YP|雨/.test(c.planLab?.id || '') ? '雨篷拉杆' : '拉杆';
      secParts.push({ title: c.V, sheet: sheetOf(c.V.p), spec: tie.sp, text: tie.text, len: Math.round(tie.len / 5) * 5, vert: false, cat: tcat, st: tie.same ? 'ok' : 'q', infer: !tie.same, id: lab ? lab + ' 拉杆' : undefined,
        note: tie.same ? `「${c.V.text}」里外挑梁 ${c.text} 上方的斜拉杆 ${tie.text}，按文字引线所指的杆件量长度` : `「${c.V.text}」里外挑梁 ${c.text} 上方画了一根斜拉杆（双线，间距≈${tie.sp.dims.D || tie.sp.dims.d}），没写截面；「${tie.view}」里同截面的外挑梁配 ${tie.text}，按此推算`, p: c.p, n: 1 });
      c.tie = tie;
    }
    // 平面按编号计的外挑梁，立面只画了几根上的拉杆：其余各根按同样的拉杆推算
    { const byKey = new Map(); for (const c of comps) if (c.planLab && c.tie) { const k0 = c.planLab.pl.t.text + '|' + c.planLab.id + '|' + c.side; (byKey.get(k0) || byKey.set(k0, []).get(k0)).push(c); }
      for (const cs of byKey.values()) { const c0 = cs[0], nMore = c0.planLab.n - cs.length; if (nMore <= 0) continue; const tie = c0.tie;
        secParts.push({ title: c0.planLab.pl.t, sheet: sheetOf(c0.planLab.pl.t.p), spec: tie.sp, text: tie.text, len: Math.round(tie.len / 5) * 5, vert: false, cat: /YP|雨/.test(c0.planLab.id) ? '雨篷拉杆' : '拉杆', st: 'q', infer: true, id: c0.planLab.id + ' 拉杆',
          note: `「${c0.planLab.pl.t.text}」里 ${c0.planLab.id} 共 ${c0.planLab.n} 根，立面图只画了 ${cs.length} 根上的斜拉杆 ${tie.text}；其余 ${nMore} 根按同样拉杆推算（长度同立面量的），请核对`, p: c0.p, n: nMore }); } }
    for (const gp of groups.values()) {
      const c0 = gp.cs[0], cat = gp.canopy ? '雨篷外挑梁' : '外挑梁', tcat = gp.canopy ? '雨篷拉杆' : '拉杆';
      for (const u of gp.lines) { used.add(u);
        // 这根线所在的轴线另有立面图、立面里也画了外挑梁的，已经按立面计入
        if (gp.cs.some(c => Math.abs(u.p0[1] - gp.pl.g.Lt.get(c.G0)) <= Math.max(300, 0.05 * gp.pl.g.bay))) continue;
        const f = u.len / (c0.dE * gp.r);
        for (const p of c0.parts) secParts.push({ title: gp.pl.t, sheet: sheetOf(gp.pl.t.p), spec: p.sp, text: p.text, len: Math.round(p.len * f / 5) * 5, vert: false, cat, st: 'q', infer: true, id: gp.id || undefined,
          note: `${gp.pl.t.text}里 ${c0.end} 轴以外画了 ${gp.lines.size} 根同样长短的外挑梁线${gp.id ? `（标 ${gp.id}，构件表里没有规格）` : ''}，只有立面图所在的轴线写了截面；这根没写截面，按「${c0.V.text}」里同一位置的外挑梁 ${c0.text} 推算（这段 ${p.text}）`, p: u.p0, n: 1 });
        const tie = gp.cs.map(c => c.tie).find(Boolean);
        if (tie) secParts.push({ title: gp.pl.t, sheet: sheetOf(gp.pl.t.p), spec: tie.sp, text: tie.text, len: Math.round(tie.len / 5) * 5, vert: false, cat: tcat, st: 'q', infer: true, id: gp.id ? gp.id + ' 拉杆' : undefined,
          note: `上面这根推算的外挑梁配的拉杆，按「${tie.view}」的 ${tie.text}、长度同立面图里量的`, p: u.p0, n: 1 });
      }
    }
    if (used.size) for (let i = unlabeled.length - 1; i >= 0; i--) if (used.has(unlabeled[i])) unlabeled.splice(i, 1);
    // ④ 柱上另加的截面（加强柱、组合柱）：竖写在柱旁的“+T400x250x6x10”，“十字柱：H400x350x8x18”配“+H500x250x8x14”
    //   加的这段从柱底起，到文字上方碰到的第一根横向构件（门式支撑梁、夹层梁）的上皮为止；上方没有横向构件就到柱顶。
    //   柱间支撑立面里按轴号找到是哪榀刚架、哪个字母轴的柱（刚架立面里直接取旁边的刚架柱）：整根柱跟着归“T型柱 / 十字柱”（和深化清单的分法一致）
    { const ADD = /^\s*(?:H|刚架柱|钢架柱|钢柱|柱)?\s*[+＋]\s*((?:T|TN|TM|TW|H|HN|HM|HW|BH|WH)\s*\d.*)$/i, XPRE = /^\s*(?:十字柱|十字形柱|十字型柱)\s*[:：]?\s*((?:WH|BH|H)\s*\d.+)$/i; // “十字柱：H…”“十字柱 H…”（冒号可有可无）；“H+T450x250x6x12”：前面的“H”指原来那根 H 型柱，后面是另加的 T
      const kOf = new Map(), scaleOf = V => { if (!V) return null; if (kOf.has(V)) return kOf.get(V);
        const lv = (viewTexts.get(V) || []).map(t => ({ v: lvl(t.text), y: t.p[1] })).filter(o => o.v !== null).sort((a, b) => a.v - b.v); let k = null;
        if (lv.length >= 2) { const lo = lv[0], hi = lv[lv.length - 1]; if (hi.v - lo.v >= 2) { const kRaw = (hi.y - lo.y) / ((hi.v - lo.v) * 1000);
          const k0 = [1, 2, 2.5, 4, 5, 10, 20, 25].reduce((a, b) => Math.abs(b - kRaw) < Math.abs(a - kRaw) ? b : a, 1); if (Math.abs(k0 - kRaw) / k0 <= 0.08) k = k0; } }
        kOf.set(V, k); return k; };
      const VERT = q => Math.abs(q.ang - Math.PI / 2) < 0.02, HOR = q => q.ang < 0.02 || q.ang > Math.PI - 0.02;
      const seen = new Set(), hostInfo = h => ({ point: h.p, crane: !!h.crane, onLat: !!h.onLat, corCol: !!h.corCol, how: h.how, frame: h.frame, grid: h.grid, text: h.spec.text, len: h.len, title: h.title, n: h.n || 1, scale: h.scale });
      // 柱旁竖写“+450x250x6x12”（四个数、没写 H，旁边一般注“钢架柱+H”）：四个数按 H 型钢（高x宽x腹板x翼缘）认
      const brV = titles.filter(t => !t.detail && GRIDRE.test(t.text) && /柱间支撑/.test(t.text) && !frameTitles.includes(t));
      const ADD4 = /^\s*[+＋]\s*(\d{2,4}\s*[xX×*]\s*\d{2,4}\s*[xX×*]\s*\d+(?:\.\d+)?\s*[xX×*]\s*\d+(?:\.\d+)?)\s*$/;
      // 只写四个数时要有旁证：附近（约 8 个字高内）有“+H”“十字柱”“组合柱”这类说明，才按附加 H 认
      const addHint = t => { const c = textCenter(t), h = t.h || 300; return texts.some(u => u !== t && /[+＋]\s*H|十字|组合柱/.test(u.text || '') && dist(textCenter(u), c) <= 8 * h); };
      for (const t of texts) { let m = ADD.exec(t.text || ''); if (!m) { const m4 = ADD4.exec(t.text || ''); if (m4 && addHint(t)) m = [m4[0], 'H' + m4[1].replace(/\s/g, '')]; }
        if (!m || Math.abs(Math.sin(t.rot || 0)) < 0.7) continue;
        const sp = parseSpec(m[1].trim()); if (!sp || !/^(T|H|H2)$/.test(sp.kind)) continue;
        if (secParts.some(q => q.p && q.vert && q.st !== 'dup' && /另加的/.test(q.note || '') && Math.abs(q.p[0] - t.p[0]) < 1 && Math.abs(q.p[1] - t.p[1]) < 1)) continue; // 这处文字旁边单独画了另加那根柱的双线轮廓，前面已经按轮廓量过长度、单列了
        const c = textCenter(t), h = t.h || 300, Lt = t.text.length * h * (t.xs || 0.7) * 0.9;
        const key = `${Math.round(c[0] / 20)}|${Math.round(c[1] / 20)}|${m[1]}`; if (seen.has(key)) continue; seen.add(key);
        // 旁边的柱：盖住文字中心高度、离文字最近的竖向构件线；同一根柱的另一条轮廓线（平行、上下端差不多）
        const near = fsegs.filter(q => VERT(q) && q.L >= 0.5 * Lt && Math.min(q.a[1], q.b[1]) <= c[1] && Math.max(q.a[1], q.b[1]) >= c[1] && Math.abs(q.a[0] - c[0]) <= 4 * h + 600)
          .sort((p, q) => Math.abs(p.a[0] - c[0]) - Math.abs(q.a[0] - c[0]));
        if (!near.length) { addConf(`柱旁写的“${t.text.trim()}”旁边没找到柱的轮廓线，没有计入，请核对`); continue; }
        const x0 = near[0].a[0], ya = Math.min(near[0].a[1], near[0].b[1]), yb0 = Math.max(near[0].a[1], near[0].b[1]);
        const mate = near.slice(1).find(q => Math.abs(q.a[0] - x0) > 50 && Math.abs(q.a[0] - x0) <= 1500 && Math.abs(Math.min(q.a[1], q.b[1]) - ya) <= 300 && Math.abs(Math.max(q.a[1], q.b[1]) - yb0) <= 300);
        const xl = Math.min(x0, mate ? mate.a[0] : x0), xr = Math.max(x0, mate ? mate.a[0] : x0), xc = (xl + xr) / 2;
        let yb = ya, yt = yb0; // 柱的上下端：同一竖线上首尾相接的几段连起来
        for (let it = 0; it < 4; it++) for (const q of fsegs) { if (!VERT(q) || Math.abs(q.a[0] - x0) > 5) continue; const qa = Math.min(q.a[1], q.b[1]), qb = Math.max(q.a[1], q.b[1]);
          if (qb >= yb - 50 && qa < yb) yb = qa; if (qa <= yt + 50 && qb > yt) yt = qb; }
        // 文字上方第一根横向构件（要盖住柱宽），取它的上皮（紧挨着的几条平行线里最高的）
        const hz = fsegs.filter(q => HOR(q) && q.L >= 1000 && Math.min(q.a[0], q.b[0]) <= xr + 50 && Math.max(q.a[0], q.b[0]) >= xl - 50 && q.a[1] > c[1] && q.a[1] < yt - 50).sort((p, q) => p.a[1] - q.a[1]);
        let top = yt, how = '到柱顶（上方没有横向构件）';
        if (hz.length) { top = hz[0].a[1]; for (const q of hz) { if (q.a[1] - top > 700 || q.a[1] - hz[0].a[1] > 1200) break; top = q.a[1]; } how = '到上方第一根横向构件的上皮';
          // 第一根横向构件就是柱顶那道梁（门式支撑的横梁、檐口梁）：柱轮廓顶离它不到 1.2 m，而且轮廓顶上也有一条盖住柱宽的横线（梁上翼缘或柱顶板），那就是顶到柱顶，不是停在梁的下翼缘
          if (yt - hz[0].a[1] <= 1200 && yt > top && fsegs.some(q => HOR(q) && q.L >= 1000 && Math.min(q.a[0], q.b[0]) <= xr + 50 && Math.max(q.a[0], q.b[0]) >= xl - 50 && Math.abs(q.a[1] - yt) <= 50)) { top = yt; how = '到柱顶'; } }
        // 归哪根柱：柱间支撑立面（图名写了字母轴）按轴号 → 该轴上的刚架编号 → 刚架立面里这个字母轴的柱；刚架立面里直接取旁边的刚架柱
        const V = titleOf(t.p), gm = V && (cands.includes(V) || brV.includes(V)) ? GRIDRE.exec(V.text) : null; let host = null, axis = null, nH = 1, frameOf = null; const more = [];
        if (gm) { const G0 = gm[1], gNum = /^\d+$/.test(G0), g = gridOf(V, gNum);
          const axX = (gNum ? [...g.Lt].map(([s0, x]) => ({ s: s0, x })) : [...g.N].map(([n0, x]) => ({ s: n0, x }))).sort((a, b) => a.x - b.x);
          const bayV = med(axX.slice(1).map((a, i) => a.x - axX[i].x)) || 0, nb = axX.slice().sort((a, b) => Math.abs(a.x - xc) - Math.abs(b.x - xc))[0];
          if (nb && Math.abs(nb.x - xc) <= Math.max(0.3 * bayV, 1500)) axis = nb.s;
          if (axis !== null) { const fid = gNum ? axisFrame.get(+G0) : axisFrame.get(axis), gl = gNum ? axis : G0;
            const hostAt = (fr, g1) => fr && frameParts.filter(f => nidF(f.frame) === nidF(fr) && f.vert && !f.brace && f.grid === g1).sort((a, b) => b.len - a.len)[0] || null;
            host = hostAt(fid, gl);
            // “D、K轴柱间支撑布置图”：一张图画几根轴线，另加的 T/H 每根轴线各一份（件数由图名处数相乘），其余轴线上那根主柱也要跟着归“T型柱 / 十字柱”
            for (const g2 of sharedAxes(V.text).filter(x => x !== G0)) { const h2 = gNum ? hostAt(axisFrame.get(+g2), axis) : hostAt(fid, g2); if (h2) more.push(h2); } } }
        else { let best = null;
          for (const f of frameParts) { if (!f.vert || f.brace || f.gx == null) continue; const dx = Math.abs(f.gx - xc), dy = Math.abs(f.p[1] - c[1]);
            if (dx > 1500 || dy > 20000 * (f.scale || 1)) continue; const s0 = dx + 0.1 * dy; if (!best || s0 < best.s) best = { f, s: s0 }; }
          if (best) { host = best.f; nH = host.n || 1; }
          else { // 刚架立面里这根柱没量到（如柱旁只写了“十字柱：…”）：榀数取离得最近的那榀刚架
            let bf = null; for (const f of frameParts) { const dy = Math.abs(f.p[1] - c[1]), dx = Math.abs(f.p[0] - c[0]); if (dy > 20000 * (f.scale || 1) || dx > 60000 * (f.scale || 1)) continue; const s0 = dy + 0.2 * dx; if (!bf || s0 < bf.s) bf = { f, s: s0 }; }
            if (bf) { nH = bf.f.n || 1; frameOf = bf.f; } } }
        const k = scaleOf(V) || host?.scale || 1, len = (top - yb) / k;
        if (len < 500 || len > 30000) { addConf(`柱旁写的“${t.text.trim()}”量出的长度 ${Math.round(len)} 不合理，没有计入，请核对`); continue; }
        const mt = texts.find(u => u !== t && XPRE.test(u.text || '') && Math.abs(u.p[0] - t.p[0]) <= 3 * h && Math.abs(u.p[1] - t.p[1]) <= Lt);
        const main = mt ? { text: XPRE.exec(mt.text)[1].trim(), spec: parseSpec(XPRE.exec(mt.text)[1].trim()) } : null;
        addOns.push({ title: V || host?.title || frameOf?.title || null, sheet: sheetOf(t.p), spec: sp, text: m[1].trim(), len: Math.round(len / 5) * 5, kind: sp.kind === 'T' ? 'T' : 'X', how, n: nH, axis, grid: gm ? gm[1] : (host?.grid ?? null),
          host: host ? hostInfo(host) : null, ...(more.length ? { more: more.map(hostInfo) } : {}), frame: host?.frame || frameOf?.frame || null, main, p: t.p,
          _yb: yb, _top: top, _xl: xl, _xr: xr, _cy: c[1], _k: k });
        if (main?.spec && host && Math.abs(main.spec.wPerM - host.spec.wPerM) / host.spec.wPerM > 0.03)
          addConf(`${host.frame} 刚架 ${host.grid} 轴的柱：柱旁写“十字柱：${main.text}”，刚架立面里这根柱写 ${host.spec.text}，两处截面不一样，现按刚架立面计柱身，请核对`);
      }
      // 同一根柱上下写了两段（下段、上段各自的十字柱截面）：上面那段从下面那段的顶量起
      for (const a of addOns) { const below = addOns.filter(b => b !== a && b.sheet === a.sheet && b._xl <= a._xr + 50 && b._xr >= a._xl - 50 && b._top <= a._cy && b._top > a._yb + 100);
        if (below.length) { const y0 = Math.max(...below.map(b => b._top)); a.len = Math.round((a._top - y0) / a._k / 5) * 5; a.seg = 'upper'; a.how = a.how.replace(/^到/, '从下面一段的顶到'); } }
      for (const a of addOns) for (const k0 of ['_yb', '_top', '_xl', '_xr', '_cy', '_k']) delete a[k0];
      // 柱间支撑立面里横写在一根横线上、只写了截面没写编号的 H 型钢（门式支撑的横梁“H500x200x6x10”）：按文字下面（或上面）紧挨着的那根横线量长度计入
      { const usedQ = new Set();
        for (const t of texts) { const w = (t.text || '').trim(); if (!w || /^[+＋]/.test(w) || Math.abs(Math.sin(t.rot || 0)) > 0.1 || w.length > 30) continue;
          const V = titleOf(t.p); if (!V || !brV.includes(V) && !(cands.includes(V) && /支撑/.test(V.text))) continue;
          const sp = parseSpec(w); if (!sp || !/^(H|H2|BU)$/.test(sp.kind) || !sp.wPerM) continue;
          // 同一个截面文字已经按立面双线轮廓计入（上一步），不再按横线重复计一遍，只把类型改成门式支撑梁
          const dupQ = secParts.find(o => o.title === V && o.p && Math.abs(o.p[0] - t.p[0]) < 1 && Math.abs(o.p[1] - t.p[1]) < 1 && !o.vert);
          // 一跨里的梁不会比这一跨的轴线间距还长：双线轮廓配错线（量出来比跨度长）时，按文字旁那根横线的长度
          if (dupQ && dupQ.bay) { const gN = gridOf(V, false).N, xa = gN.get(dupQ.bay[0]), xb = gN.get(dupQ.bay[1]), kk = dupQ.scale || 1, gap = xa !== undefined && xb !== undefined ? Math.abs(xb - xa) / kk : 0, c0 = textCenter(t), h0 = t.h || 300;
            if (gap > 1500 && dupQ.len > 1.05 * gap) { const q0 = fsegs.filter(q => HOR(q) && q.L >= 1500 * kk && q.L <= 1.02 * gap * kk && Math.min(q.a[0], q.b[0]) <= c0[0] && Math.max(q.a[0], q.b[0]) >= c0[0] && Math.abs(q.a[1] - c0[1]) <= 1.5 * h0).sort((p, q) => Math.abs(p.a[1] - c0[1]) - Math.abs(q.a[1] - c0[1]) || q.L - p.L)[0];
              if (q0 && q0.L >= 0.6 * gap * kk) dupQ.len = Math.round(q0.L / kk / 5) * 5; } }
          if (dupQ) { if (dupQ.cat === '钢梁') { dupQ.cat = '门式支撑梁'; dupQ.note = (dupQ.note ? dupQ.note + '；' : '') + '横线上直接写的截面，没写编号，多为门式支撑的横梁'; } continue; }
          const c = textCenter(t), h = t.h || 300;
          const hz = fsegs.filter(q => HOR(q) && !usedQ.has(q) && q.L >= 1500 && Math.min(q.a[0], q.b[0]) <= c[0] && Math.max(q.a[0], q.b[0]) >= c[0] && Math.abs(q.a[1] - c[1]) <= 1.5 * h)
            .sort((p, q) => Math.abs(p.a[1] - c[1]) - Math.abs(q.a[1] - c[1]));
          if (!hz.length) continue; const q = hz[0]; usedQ.add(q);
          // 同一根梁的另一条轮廓线（平行、左右端差不多）也算用掉
          for (const r of fsegs) if (r !== q && HOR(r) && Math.abs(r.a[1] - q.a[1]) <= 1200 && Math.abs(Math.min(r.a[0], r.b[0]) - Math.min(q.a[0], q.b[0])) <= 300 && Math.abs(Math.max(r.a[0], r.b[0]) - Math.max(q.a[0], q.b[0])) <= 300) usedQ.add(r);
          const k = scaleOf(V) || 1, len = q.L / k; if (len < 1500 || len > 20000) continue;
          secParts.push({ title: V, sheet: sheetOf(t.p), spec: sp, text: w, len: Math.round(len / 5) * 5, vert: false, cat: '门式支撑梁', st: 'ok', id: '无编号（图上直接写截面）', scale: k,
            note: `「${V.text}」里横线上直接写的截面“${w}”（没写编号，多为门式支撑的横梁），按这根线量长度`, p: t.p, n: 1 }); } } }
  }
  // 7.98) 屋面构造：双层板“内板上置”时外板要靠次檩（衬檩）托起，“内板下置”（内板挂在檩条下面）时外板直接放在主檩上，不需要次檩
  const roofBuild = { mode: null, spec: null, text: '' };
  // 同时选上的建筑图等（只读文字）也一起查：屋面做法一般写在建筑施工图里
  for (const t of texts.map(t => ({ text: t.text, src: '' })).concat((opt?.extraTexts || []).map(t => ({ text: t.text, src: t.src || '' })))) { const x = t.text || ''; if (/混凝土|钢筋|基础|地下室/.test(x)) continue;
    // 结构说明里的屋面恒载组成（“屋面恒荷载:0.25KN/m2 (彩钢板+保温层+檩条+支撑=…)”）：看里面有没有内板/底板/双层板
    const ld = /屋面[^，,；;。]{0,6}(?:恒荷载|恒载|永久荷载|静载)[^（(]{0,30}[（(]([^）)]*\+[^）)]*)[）)]/.exec(x);
    if (ld && !roofBuild.load) { roofBuild.load = ld[1].split(/[=＝]/)[0].trim(); roofBuild.loadInner = /内板|底板|双层|衬板|内衬|内外板/.test(ld[1]); roofBuild.loadSrc = t.src; }
    if (/内板上置|底板上置|内板.{0,8}(置于|放在|铺在)檩条(之)?上|(次|衬)檩/.test(x)) { if (roofBuild.mode !== 'down') { roofBuild.mode = 'up'; if (!roofBuild.text) { roofBuild.text = x; roofBuild.src = t.src; } }
      const m = /(?:次|衬)檩[^A-Za-z\d]{0,6}([A-Za-z\[]*\d[\dxX×*.～~\-]*)/.exec(x); if (m && !roofBuild.spec) { const sp = parseSpec(m[1]); if (sp) roofBuild.spec = sp; } }
    else if (/内板下置|底板下置|内板.{0,8}(吊|挂|置于|设在)檩条(之)?下/.test(x)) { roofBuild.mode = 'down'; roofBuild.text = x; roofBuild.src = t.src; } }
  // 7.985) 墙面板铺向（横铺/竖铺）：结构说明或同时选上的建筑图里写的“墙面板横铺”“外墙夹芯板竖向铺设”等，给墙面拉条、竖向次檩的默认原则用。
  //   按句（；。换行）、再按逗号分小句：小句里要有墙面板这类材料字样（墙面板、外墙板、夹芯板、压型钢板…）才认，没写的沿用同一句前面的小句；
  //   说的是屋面/楼承板的不认；“横向墙梁”“竖向次檩”这种说的是构件方向，不是板的铺向，不认。
  //   写了轴号的（“A轴墙面板横铺”）只管那面墙；写了山墙/局部/门窗洞口的只记下来提示，不当整套图的铺向；整套图横、竖都有时不自动定
  const wallPanel = { dir: null, text: '', src: '', both: false, byAxis: {}, scoped: [] };
  { const PANEL = /墙面?板|外墙板|夹芯板|夹心板|岩棉板|压型钢?板|彩钢板|彩板|金属板|墙皮/;
    const ORI = /横铺|横向铺|横向安装|横向排版|水平铺设|横装|竖铺|竖向铺|竖向安装|竖向排版|竖直铺设|竖装/g;
    const AX = /([A-Z](?:\/[A-Z])?|\d{1,3}(?:\/\d{1,3})?)\s*(?:轴|～|~|-)/g;
    const found = { h: null, v: null };
    for (const t of texts.map(t => ({ text: t.text, src: '' })).concat((opt?.extraTexts || []).map(t => ({ text: t.text, src: t.src || '' })))) {
      const x = (t.text || '').replace(/[ \t]/g, ''); if (x.length > 400 || !PANEL.test(x) || !new RegExp(ORI.source).test(x)) continue;
      for (const sen of x.split(/[；;。\n]/)) { let subj = null, axes0 = [];
        for (const c of sen.split(/[，,]/)) {
          if (/屋面|屋顶|天沟|楼承|楼面/.test(c) && !/墙/.test(c)) subj = 'roof'; else if (PANEL.test(c) && !(/屋面|屋顶/.test(c) && !/墙/.test(c))) subj = 'panel';
          const axC = [...c.matchAll(AX)].map(m => m[1]).filter(a => /轴/.test(c)); if (axC.length) axes0 = axC;
          if (subj !== 'panel') continue;
          for (const m of c.matchAll(ORI)) { const after = c.slice(m.index + m[0].length, m.index + m[0].length + 3); if (/^(的)?(檩|墙梁|次檩|拉条|支撑|龙骨)/.test(after)) continue;
            const dir = /^横|^水平/.test(m[0]) ? 'h' : 'v';
            if (axes0.length) { for (const a of axes0) if (!wallPanel.byAxis[a]) wallPanel.byAxis[a] = { dir, text: t.text.trim(), src: t.src }; }
            else if (/山墙|檐墙|纵墙|局部|部分|门窗|洞口|女儿墙|雨[棚篷]/.test(c)) wallPanel.scoped.push({ dir, text: t.text.trim(), src: t.src });
            else if (!found[dir]) found[dir] = t; } } } }
    if (found.h && found.v) { wallPanel.both = true; wallPanel.hText = found.h.text.trim(); wallPanel.vText = found.v.text.trim(); }
    else if (found.h || found.v) { const f = found.h || found.v; wallPanel.dir = found.h ? 'h' : 'v'; wallPanel.text = f.text.trim(); wallPanel.src = f.src; } }
  // 7.986) 墙面檩条立面（墙梁布置立面）逐跨统计：檩条有几排、从最低到最高一排的高度、图上画了几道直拉条、有没有竖向次檩。
  //   跨按立面里竖向的轴线分（没有轴线时按柱的轮廓线）；拉条取拉条层上连着檩条的线和构件表里名称为“拉条”的已配线构件。
  //   推算（按铺向原则补没画的拉条/竖向次檩）在网页里做，这里只给图上的事实
  const wallViews = [];
  { const TIE2 = /拉条|檩间支撑|檩间撑|LT-?LINK|TIE|SAG/i, AXL = /轴|AXIS|DOTE/i;
    const nmOf = (id, sh) => specFor(id, sh)?.name || '';
    const isGirtL = L => PUR_LY.test(L) && !TIE2.test(L) && !rodLayer(L) && !tieSet.has(L);
    const doorish = r => r.labels.length > 0 && r.labels.every(l => /门|窗|雨[棚篷]|洞/.test(nmOf(l.id, l.sheet)));
    const byT = new Map();
    for (const r of runs) { const t = r.viewTitle; if (!t || t.detail || r.isArc) continue;
      if (!/墙|立面/.test(t.text) || /屋面|刚架|钢架|支撑|剖面|楼梯|雨[棚篷]|平台|详图|大样|女儿墙|基础|吊车/.test(t.text)) continue;
      (byT.get(t) || byT.set(t, []).get(t)).push(r); }
    const vAx = segs.filter(q => AXL.test(q.layer) && !/DIM|标注|尺寸|TEXT/i.test(q.layer) && Math.abs(Math.cos(q.ang)) < 0.02 && q.L > 3000);
    const clusterX = (xs, tol) => { const out = []; for (const x of xs.slice().sort((a, b) => a - b)) { const c = out[out.length - 1]; if (c && x - c.x1 <= tol) { c.x1 = x; c.n++; c.sum += x; } else out.push({ x1: x, n: 1, sum: x }); } return out.map(c => c.sum / c.n); };
    for (const [t, rs] of byT) {
      const G = rs.filter(r => isGirtL(r.layer) && Math.abs(Math.sin(r.ang)) < 0.01 && r.len >= 1500 && !doorish(r));
      if (G.length < 2) continue;
      const gx = r => { const a = r.pt(r.t0)[0], b = r.pt(r.t1)[0]; return [Math.min(a, b), Math.max(a, b)]; }, gy = r => r.pt(r.t0)[1];
      const X0 = Math.min(...G.map(r => gx(r)[0])), X1 = Math.max(...G.map(r => gx(r)[1])), Y0 = Math.min(...G.map(gy)), Y1 = Math.max(...G.map(gy)), H = Y1 - Y0;
      if (H < 1000) continue;
      let src = 'axis', xs = clusterX(vAx.filter(q => q.a[0] > X0 - 600 && q.a[0] < X1 + 600 && Math.min(Math.max(q.a[1], q.b[1]), Y1) - Math.max(Math.min(q.a[1], q.b[1]), Y0) > 0.3 * H).map(q => q.a[0]), 50);
      if (xs.length < 2) { src = 'col'; xs = clusterX(rs.filter(r => /柱|COL/i.test(r.layer) && !PUR_LY.test(r.layer) && !TIE2.test(r.layer) && !rodLayer(r.layer) && Math.abs(Math.cos(r.ang)) < 0.02 && r.len > 0.6 * H).map(r => r.pt(r.t0)[0]), 1200); } // 没有轴线时才用柱的轮廓线（只认柱图层，一根柱两条轮廓线并成一个柱位；门窗框不算）
      if (xs.length < 2) { wallViews.push({ title: t, sheet: sheetOf(t.p), src: '', bays: null }); continue; }
      const tieG = [];
      for (const r of rs) if (TIE2.test(r.layer) && !r.labels.length && tieOk(r)) tieG.push([r.pt(r.t0), r.pt(r.t1)]);
      for (const p of pieces) if (p.title === t && p.p0 && p.p1) { const nm = nmOf(p.id, p.sheet); if (/拉条/.test(nm) && !/撑杆|套管/.test(nm)) tieG.push([p.p0, p.p1]); }
      const vert = ([a, b]) => Math.abs(a[0] - b[0]) < 0.05 * Math.abs(a[1] - b[1]) + 20;
      const bays = [];
      for (let i = 0; i + 1 < xs.length; i++) { const bx0 = xs[i], bx1 = xs[i + 1], w = bx1 - bx0; if (w < 1500 || w > 20000) continue;
        const ys = [...new Set(G.filter(r => { const [a, b] = gx(r); return Math.min(b, bx1) - Math.max(a, bx0) > 0.5 * w; }).map(r => Math.round(gy(r) / 10) * 10))].sort((a, b) => a - b);
        if (ys.length < 2) continue;
        const yb = ys[0], yt = ys[ys.length - 1];
        // 一道拉条：竖直、在这一跨里、并且至少跨过一个墙梁间隔（上下两端搭到两排墙梁），同一位置的几段线（被窗带断开、双线画法）并成一道
        const spansGap = s => { const lo = Math.min(s[0][1], s[1][1]) - 80, hi = Math.max(s[0][1], s[1][1]) + 80; return ys.filter(y => y >= lo && y <= hi).length >= 2; };
        const tx = tieG.filter(s => vert(s) && s[0][0] > bx0 + 100 && s[0][0] < bx1 - 100 && spansGap(s)).map(s => s[0][0]);
        const tc = clusterX(tx, 150);
        // 竖向次檩：檩条层上的竖线、长度至少半个墙高，不是门窗框、不是标成拉条的线、也不和拉条在同一位置
        const vg = rs.filter(r => isGirtL(r.layer) && !doorish(r) && !r.labels.some(l => /拉条|撑|支撑/.test(nmOf(l.id, l.sheet))) && Math.abs(Math.cos(r.ang)) < 0.02 && r.len >= 0.5 * (yt - yb) && r.pt(r.t0)[0] > bx0 + 100 && r.pt(r.t0)[0] < bx1 - 100 && !tc.some(x => Math.abs(x - r.pt(r.t0)[0]) < 150)).map(r => r.pt(r.t0)[0]);
        bays.push({ x0: Math.round(bx0), x1: Math.round(bx1), w: Math.round(w), rows: ys.length, span: Math.round(yt - yb), ties: tc.length, vg: clusterX(vg, 150).length }); }
      wallViews.push({ title: t, sheet: sheetOf(t.p), src, bays }); } }
  // 7.955) 同一编号的构件大多画在某个图层上；个别配到别的图层（虚线、中心线层）上、且长度比常见长度长一倍以上的，是标注配错了线，不计
  { const byId = new Map(); for (const p of pieces) (byId.get(p.id) || byId.set(p.id, []).get(p.id)).push(p);
    const drop = new Set();
    for (const [id, ps] of byId) { if (ps.length < 4) continue; const cnt = new Map(); for (const p of ps) cnt.set(p.layer, (cnt.get(p.layer) || 0) + 1);
      const main = [...cnt].sort((a, b) => b[1] - a[1])[0]; if (main[1] < 0.6 * ps.length) continue;
      const Ls = ps.filter(p => p.layer === main[0]).map(p => p.len).sort((a, b) => a - b); const med = Ls[Ls.length >> 1], mx = Ls[Ls.length - 1];
      const nm = specFor(id, ps[0].sheet)?.name || '';
      const wrongLayer = L => /DOTE|DOT|AXIS|CENTER|轴|中心|DIM|标注/i.test(L) || ['檩', '撑', '拉条', '支撑'].some(w => L.includes(w) && !nm.includes(w) && !main[0].includes(w));
      for (const p of ps) if (p.layer !== main[0] && wrongLayer(p.layer) && p.len > Math.max(2 * med, 1.2 * mx)) { drop.add(p); warnings.push(`${id}：有一段 ${Math.round(p.len)} mm 的线在「${p.layer}」图层上，比同编号构件（多在「${main[0]}」图层，最长 ${Math.round(mx)} mm）长很多，判断为标注配错了线，未计入，请核对`); } }
    if (drop.size) for (let i = pieces.length - 1; i >= 0; i--) if (drop.has(pieces[i])) pieces.splice(i, 1); }
  // 7.96) 立面/剖面里的构件按高度分：最上一层（檐口、屋面）的系杆、梁在屋面平面图里也画了；中间高度的（柱间系杆、吊车梁层）平面图里看不到
  { const byT = new Map(); for (const p of pieces) { const t = p.title; if (!t || !/立面|剖面/.test(t.text || '')) continue; (byT.get(t) || byT.set(t, []).get(t)).push(p); }
    for (const ps of byT.values()) { const ys = ps.flatMap(p => [p.p0[1], p.p1[1]]); const y0 = Math.min(...ys), y1 = Math.max(...ys); const H = y1 - y0; if (H <= 0) continue;
      if (H < 1500) continue; // 全在同一高度（浮点误差）：没有“中间高度”的构件
      for (const p of ps) { const ym = Math.max(p.p0[1], p.p1[1]); if (ym < y1 - 0.08 * H) p.elevLow = true; } } }
  // 7.97) 构件表以外的地方（平面、剖面、详图、说明）写了“编号 + 规格”的，和构件表对一遍，不一致的列为需核对
  const specConflicts = elevSpec.filter((e, i) => elevSpec.findIndex(o => o.id === e.id && o.other === e.other) === i).map(e => ({ ...e, wheres: [...new Set(elevSpec.filter(o => o.id === e.id && o.other === e.other).map(o => o.where))] }));
  for (const t of texts) {
    if (tableIdKeys.has(t.p.join(','))) continue;
    let id = null, sp = null; const m = /^\s*([A-Z]{1,5}-?\d{1,4}[a-z]?)\s*[:：]?\s+(.+)$/.exec(t.text || '');
    if (m && specMap.has(m[1])) { id = m[1]; sp = parseSpec(m[2]); }
    else if (specMap.has(t.text)) { id = t.text; const nb = texts.find(u => u !== t && Math.abs(u.p[1] - t.p[1]) < t.h * 0.6 && u.p[0] > t.p[0] && u.p[0] - t.p[0] < 6 * t.h && Math.abs(Math.sin((u.rot || 0) - (t.rot || 0))) < 0.5 && parseSpec(u.text)); if (nb) sp = parseSpec(nb.text); }
    if (!id || !sp) continue; const tb = specFor(id, sheetOf(t.p))?.spec; if (!tb) continue;
    if (Math.abs(sp.wPerM - tb.wPerM) / tb.wPerM > 0.03) { const tt = titleOf(t.p); specConflicts.push({ id, table: tb.text, other: sp.text, where: tt ? tt.text : '图中', p: t.p }); }
  }
  for (const c of specConflicts.slice(0, 30)) warnings.push(`${c.id}：构件表写 ${c.table}，「${c.where}」写 ${c.other}，两处不一致，请在总重下面选用哪个（没选之前按构件表算）`);
  // 8) 点状构件（柱等）：编号未贴在任何构件线上 → 计数，长度需人工
  const pointLabels = unmatched;
  // 8.1) “未注明钢柱均为 B300x300x16x16”：平面柱图层上外形和这个截面一样大、旁边没写柱编号的小图形，一个算一根柱。
  //   给它们补一个编号，和写了编号的柱走同一套规则（楼层标高差算柱长、上下层叠放、和刚架柱去重）
  const colDefDbg = [];
  { const seen = new Set(); let no = 0;
    for (const d of colDefaults) { const vw = d.under || titleOf(d.p); if (!vw || vw.detail || !/平面|布置|结构(施工)?图/.test(vw.text)) continue; const dm = d.spec.dims || {}, b = dm.b || dm.D || dm.h, h = dm.h || dm.D || dm.b; if (!b || !h) continue;
      const kv = vw.p.map(Math.round).join(',') + '|' + d.spec.text; if (seen.has(kv)) continue; seen.add(kv);
      const near = (a, v) => Math.abs(a - v) <= Math.max(6, 0.03 * v), gl = [], all = [];
      for (const g of lines) { if (!/柱|COL|GZ/i.test(g.layer || '')) continue; const P = g.pts || []; if (P.length < 4 || !(g.closed || dist(P[0], P[P.length - 1]) < 5)) continue;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of P) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
        const W = x1 - x0, H = y1 - y0; if (W < 80 || H < 80 || W > 1500 || H > 1500) continue; const c = [(x0 + x1) / 2, (y0 + y1) / 2]; if (sheetOf(c) !== d.sheet || titleOf(c) !== vw) continue;
        const nP = P.length - (dist(P[0], P[P.length - 1]) < 5 ? 1 : 0), box = nP === 4, wantBox = /BOX|PIPE/.test(d.spec.kind); all.push({ c, w: Math.max(W, H) });
        if (!((near(W, b) && near(H, h)) || (near(W, h) && near(H, b))) || box !== wantBox && d.spec.kind !== 'PIPE' || gl.some(q => dist(q, c) < 50)) continue; gl.push(c); }
      // 写了编号的柱（编号或引线最近的那个柱截面）不算“未注明”
      const own = new Set(); for (const l of pointLabels) { if (titleOf(l.t.p) !== vw || !/Z/i.test(l.id || '') || /ZC|ZL|ZG/i.test(l.id)) continue; const at = leaderTip(l) || l.c || l.t.p, q = all.map(o => ({ o, d: dist(o.c, at) })).sort((a, b) => a.d - b.d)[0];
        if (q && q.d < Math.max(1500, 5 * (l.t.h || 300))) { const i = gl.findIndex(c => dist(c, q.o.c) < 60); if (i >= 0) own.add(i); } }
      const free = gl.filter((c, i) => !own.has(i)); colDefDbg.push({ view: vw.text, spec: d.spec.text, glyphs: gl.length, labelled: own.size, n: free.length }); if (!free.length) continue;
      const id = `Z0未注明钢柱${++no}`; specMap.set(id, [{ spec: d.spec, mat: d.mat, name: '钢柱', remark: `图注“${d.text}”`, sheet: d.sheet, p: d.p, colDef: true }]);
      for (const c of free) pointLabels.push({ id, t: { text: id, p: c, h: d.h || 300, rot: 0, layer: 'colDef' }, c, sheet: d.sheet, title: vw, colDef: d.text });
      warnings.push(`「${vw.text}」写“${d.text}”：图上 ${free.length} 个没写编号、外形正好是 ${b}×${h} 的柱截面按它计`); } }

  // 9) 汇总
  const rows = new Map();
  const keyOf = (title, id) => (title ? title.text : '(未归属图名)') + '|' + id;
  for (const p of pieces) {
    const sp = specFor(p.id, p.sheet); const k = keyOf(p.title, p.id);
    const r = rows.get(k) || { group: p.title ? p.title.text : '(未归属图名)', id: p.id, spec: sp?.spec, mat: sp?.mat || '', name: sp?.name || '', remark: sp?.remark || '', lens: [], axis: [], clear: [], src: 'line' };
    r.lens.push(Math.round(p.len)); r.axis.push(Math.round(p.axisLen)); r.clear.push(Math.round(p.clearLen)); rows.set(k, r);
  }
  for (const lb of pointLabels) {
    const sp = specFor(lb.id, lb.sheet); const tt = titleOf(lb.t.p); const k = keyOf(tt, lb.id) + '|pt';
    const r = rows.get(k) || { group: tt ? tt.text : '(未归属图名)', id: lb.id, spec: sp?.spec, mat: sp?.mat || '', name: sp?.name || '', remark: sp?.remark || '', lens: [], src: 'point', count: 0 };
    r.count++; rows.set(k, r);
  }
  for (const u of unlabeled) {
    const g = u.title ? u.title.text : '(未归属图名)'; const k = g + '|未注明|' + u.layer;
    const r = rows.get(k) || { group: g, id: '未注明', spec: u.def?.spec, mat: '', name: u.layer, remark: u.def ? '按图中“未注明”说明取规格' : '无编号，请核对', lens: [], axis: [], clear: [], src: 'unlabeled' };
    r.lens.push(Math.round(u.len)); r.axis.push(Math.round(u.len)); r.clear.push(Math.round(u.len)); rows.set(k, r);
  }
  // 柱脚锚栓布置图里的“6M45”“4M36”等：按图上的套数直接统计锚栓
  const anchors = [];
  // 锚栓垫板：柱脚详图里“垫板-25x160x160，孔d0=58”，按孔径对应锚栓直径（孔径比锚栓大 1~6mm），每根锚栓一块
  const anchorWashers = [];
  for (const t of texts) { const m = /垫板\s*[-－—]?\s*(\d{1,2})\s*[x×X*]\s*(\d{2,3})\s*[x×X*]\s*(\d{2,3})\s*[,，]?\s*孔\s*d\s*0?\s*[=＝]\s*(\d{2})/.exec(t.text || ''); if (!m) continue;
    anchorWashers.push({ t: +m[1], a: +m[2], b: +m[3], d0: +m[4], text: (t.text || '').trim() }); }
  // 没写“垫板”二字、板规格和孔径分两行写的（“-20X160X160” 下面一行 “孔d=50.0”）：板规格旁边 3 倍字高内有孔径的也算锚栓垫板
  if (!anchorWashers.length) { const holes = texts.map(u => ({ u, m: /底板/.test(u.text || '') ? null : /^(?:.{0,8}(?:锚栓|垫板).{0,6})?\s*开?孔\s*(?:径|d)?\s*0?\s*[=＝]?\s*[Φφ∅]?\s*(\d{2})(?:\.\d+)?\s*$/.exec((u.text || '').trim()) })).filter(o => o.m); // “孔d=50.0”“各锚栓均有,开孔Φ50”
    for (const t of texts) { const m = /^\s*[-－—]\s*(\d{1,2})\s*[x×X*]\s*(\d{2,3})\s*[x×X*]\s*(\d{2,3})\s*$/.exec(t.text || ''); if (!m) continue; const h = t.h || 300;
      const o = holes.find(o => Math.hypot(o.u.p[0] - t.p[0], o.u.p[1] - t.p[1]) < 3 * Math.max(h, o.u.h || 0)); if (!o) continue;
      if (anchorWashers.some(w => w.d0 === +o.m[1] && w.t === +m[1] && w.a === +m[2])) continue;
      anchorWashers.push({ t: +m[1], a: +m[2], b: +m[3], d0: +o.m[1], text: `${(t.text || '').trim()} ${(o.u.text || '').trim()}` }); } }
  for (const t of texts) { const m = /^\s*[（(]?\s*(\d{1,2})\s*[-×xX*]?\s*M(\d{2})\s*[)）]?\s*$/.exec(t.text || ''); if (!m) continue; // “6M45”“(12M36)”
    const tt = titleOf(t.p); if (!tt || !/锚栓|地脚螺栓|预埋螺栓|柱脚.*(布置|平面)|基础.*(布置|平面)/.test(tt.text) || tt.detail) continue;
    anchors.push({ n: +m[1], d: +m[2], title: tt.text, p: t.p }); }
  // 每张视图的轴号（圆圈里的数字、字母）：两张图构件一模一样、但轴号不同（如 7~8 轴、29~30 轴各有一个同样的设备平台），
  //   是两处不同的构件，不能当成重复图去掉
  // 吊车梁平面里上下两层吊车共用一条轴线：下层编号（“6.0m处GDL-10B”）只标在自己那一跨旁边，配到的却可能是贯通好几跨的通长线，
  //   那条线其实是上层吊车梁（别的编号，已按跨逐根算）。判断：比本图常见一跨长 1.5 倍以上、同一条线上又有别的编号的吊车梁一跨一跨排着 → 这个编号只算标注所在的跨
  { const isC = p => p.p0 && p.p1 && p.id && !p.dup && /吊车梁/.test(p.title?.text || '') && !/缝|示意|详图|节点/.test(p.title.text) && /^(\d+)?(GDL|DCL|DCB|DL|DB)/i.test(p.id), len = p => p.axisLen || p.len || 0, byT = new Map();
    for (const p of pieces) if (isC(p)) (byT.get(p.title) || byT.set(p.title, []).get(p.title)).push(p);
    const add = [];
    for (const ps of byT.values()) { const ls = ps.map(len).filter(x => x > 2000).sort((a, b) => a - b), bay = ls[ls.length >> 1]; if (!(bay > 0) || ps.length < 6) continue;
      for (const p of ps) { const L0 = len(p); if (L0 <= 1.5 * bay) continue; const hz = Math.abs(p.p1[0] - p.p0[0]) >= Math.abs(p.p1[1] - p.p0[1]), i = hz ? 0 : 1, k = 1 - i, c = (p.p0[k] + p.p1[k]) / 2, lo = Math.min(p.p0[i], p.p1[i]), hi = Math.max(p.p0[i], p.p1[i]);
        const on = ps.filter(q => q !== p && len(q) <= 1.5 * bay && Math.abs((q.p0[k] + q.p1[k]) / 2 - c) < 400 && Math.min(hi, Math.max(q.p0[i], q.p1[i])) - Math.max(lo, Math.min(q.p0[i], q.p1[i])) > 0.5 * len(q));
        const ks = (hi - lo) / L0 || 1, cov = on.reduce((a, q) => a + Math.min(hi, Math.max(q.p0[i], q.p1[i])) - Math.max(lo, Math.min(q.p0[i], q.p1[i])), 0); if (!on.some(q => q.id !== p.id) || cov < 0.3 * (hi - lo)) continue;
        // 这条线旁边同编号写了几处就算几跨（两条平行轨道线共用一个标注时各算一跨）
        const labs = texts.filter(t => (t.text || '').includes(p.id) && !new RegExp(p.id.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&') + '[\\w]').test(t.text) && t.p[i] > lo - bay / 2 && t.p[i] < hi + bay / 2 && Math.abs(t.p[k] - c) < 0.8 * bay && !ps.some(q => q !== p && q.id === p.id && len(q) <= 1.5 * bay && Math.abs((q.p0[k] + q.p1[k]) / 2 - c) < 400 && t.p[i] > Math.min(q.p0[i], q.p1[i]) && t.p[i] < Math.max(q.p0[i], q.p1[i]))).sort((a, b) => Math.abs(a.p[k] - c) - Math.abs(b.p[k] - c)).filter((t, j, a) => a.findIndex(u => Math.abs(u.p[i] - t.p[i]) < bay / 2) === j); // 两条轨道线两侧各写一个的，同一处只算一个
        const n = Math.max(1, Math.min(labs.length, Math.floor(L0 / bay))), at = labs[0] ? textCenter(labs[0])[i] : (lo + hi) / 2, q0 = p.p0.slice(), q1 = p.p1.slice(); q0[i] = Math.max(lo, Math.min(hi - bay * ks, at - bay * ks / 2)); q1[i] = q0[i] + bay * ks;
        p.craneCut = { L0: Math.round(L0), bay: Math.round(bay), n, on: [...new Set(on.map(q => q.id))].slice(0, 4), nOn: on.length }; p.p0 = q0; p.p1 = q1; for (const f of ['len', 'axisLen', 'clearLen', 'lenRaw', 'drawnLen']) if (p[f]) p[f] = bay;
        for (let j = 1; j < n; j++) add.push(Object.assign({}, p)); } }
    pieces.push(...add); }
  const frameAtAxis=new Map(), lowerAxes=new Map();
  let footprint = null; const viewAxesLoose = {}; const viewAxes = {}, axPos = new Map(), colOnFrame = [], colNumAx = {}, colSpanPlan = {}, colSpanDbg = []; let frameAxes = null; let numAxF = null, frameAxF = null, axLineF = null;
  { const cell = 5000, cg = new Map();
    for (const c of F) { if (c.kind !== 'circle') continue; const k = Math.floor(c.c[0] / cell) + ',' + Math.floor(c.c[1] / cell); (cg.get(k) || cg.set(k, []).get(k)).push(c); }
    const inBubble = t => { const c0 = textCenter(t), h = t.h || 300, /* 轴号“1”在图块里拉宽到撑满圆圈（宽度系数 2 以上），“1”字形窄，按一般字宽估的中心会偏出去：按窄字再估一次 */ nar = (t.xs || 0) > 1.2 && /1/.test(t.text || '') ? textCenter({ ...t, xs: t.xs * 0.5 }) : null, gx = Math.floor(c0[0] / cell), gy = Math.floor(c0[1] / cell);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const c of cg.get((gx + i) + ',' + (gy + j)) || []) if (c.r >= 0.5 * h && c.r <= 2.5 * h && (dist(c.c, c0) <= 0.6 * c.r || nar && dist(c.c, nar) <= 0.6 * c.r)) return true;
      return false; };
    const AXL = /^\s*(\d{1,3}(\/\d{1,3})?|(\d+\/)?[A-Z]{1,2})\s*$/;
    for (const t of texts) { if (!AXL.test(t.text || '')) continue; const tt = titleOf(t.p); if (tt && tt.detail) continue; const bub = inBubble(t);
      // 没画圆圈（或圆圈和文字错开、或离别的图名更近）的轴号另记一份，只用来判断两张图是不是同一个位置
      if (/^\s*\d+\/[A-Z]{1,2}\s*$|^\s*[A-Z]\s*$/.test(t.text) && (t.h || 0) >= 300) {
        // 归给离它最近的图名（12 个字高以内）和所在视图
        let tn = null, bd = Infinity; for (const u of titles) { if (u.detail) continue; const d = dist(u.p, t.p); if (d < bd) { bd = d; tn = u; } } if (bd > 12 * t.h) tn = null;
        for (const g of new Set([bub ? null : tt, tn !== tt ? tn : null])) { if (!g) continue; const o = viewAxesLoose[g.text] || (viewAxesLoose[g.text] = []), v = t.text.trim(); if (!o.includes(v)) o.push(v); } }
      if (!bub || !tt) continue;
      const o = viewAxes[tt.text] || (viewAxes[tt.text] = []), v = t.text.trim(); if (!o.includes(v)) o.push(v);
      (axPos.get(tt) || axPos.set(tt, []).get(tt)).push({ v, c: textCenter(t), h: t.h || 0 }); }
    // 立面图“X轴立面”里的构件，和平面图里同编号的构件是不是同一批：看平面图里同编号的构件有没有画在 X 轴这条线上。
    //   平面图里这个编号只出现在别的线上（如屋面的 2/A、2/B 等分轴上的系杆），立面上看到的就是另外的构件，不能当重复去掉
    const isPlanT = g => /平面|布置图/.test(g) && !/立面|剖面|详图|大样|示意/.test(g);
    const axLine = (tt, v) => { let bs = (axPos.get(tt) || []).filter(b => b.v === v); if (!bs.length) return null;
      // 分轴（1/B、2/B）常把分母“B”单独写成一个小字：只留字高最大的一档（主轴号）
      { const hm = Math.max(...bs.map(b => b.h)); bs = bs.filter(b => b.h >= 0.85 * hm); }
      if (bs.length >= 2) { const dx = Math.max(...bs.map(b => b.c[0])) - Math.min(...bs.map(b => b.c[0])), dy = Math.max(...bs.map(b => b.c[1])) - Math.min(...bs.map(b => b.c[1]));
        if (dx > 5 * dy && dx > 3000) return { hz: true, at: bs.reduce((a, b) => a + b.c[1], 0) / bs.length };
        if (dy > 5 * dx && dy > 3000) return { hz: false, at: bs.reduce((a, b) => a + b.c[0], 0) / bs.length }; }
      const oth = (axPos.get(tt) || []).filter(b => /[A-Z]/.test(b.v) === /[A-Z]/.test(v) && b.v !== v); if (oth.length < 2) return null;
      const sx = Math.max(...oth.map(b => b.c[0])) - Math.min(...oth.map(b => b.c[0])), sy = Math.max(...oth.map(b => b.c[1])) - Math.min(...oth.map(b => b.c[1]));
      // 同一组轴号排成一行（或一列）：按排在同一行/同一列上的轴号个数定方向。别处（局部放大、剖面）零星重复的轴号会把跨度撑大，只看跨度会把方向认反
      { let ox = 0, oy = 0, cx = 0, cy = 0; const all = oth.concat(bs); for (const b of all) { const ny = all.filter(q => Math.abs(q.c[1] - b.c[1]) < 300).length, nx = all.filter(q => Math.abs(q.c[0] - b.c[0]) < 300).length; if (ny > oy) { oy = ny; cy = b.c[1]; } if (nx > ox) { ox = nx; cx = b.c[0]; } }
        if (oy >= 4 && oy >= 2 * ox) { const q = bs.find(b => Math.abs(b.c[1] - cy) < 300); if (q) return { hz: false, at: q.c[0] }; }
        if (ox >= 4 && ox >= 2 * oy) { const q = bs.find(b => Math.abs(b.c[0] - cx) < 300); if (q) return { hz: true, at: q.c[1] }; } }
      return sy > sx ? { hz: true, at: bs[0].c[1] } : { hz: false, at: bs[0].c[0] }; };
    // 厂房占地面积和楼层面积（算平米用钢量用）：各平面图里主轴线（不含 1/A 这种附加轴、01 这种局部编号）两个方向的跨度相乘。
    //   占地：每栋楼取最大的一张；楼层：图名写了楼层标高或“二层/夹层/楼面”的梁（结构）平面，按“楼层 + 轴线范围”去重后相加（屋面、柱脚、平台、楼梯不算）
    const fpBy = {}, flBy = {}, fpAll = [];
    for (const tt of axPos.keys()) { const tx = tt.text || ''; if (tt.detail || !/平面|布置/.test(tx) || /立面|剖面|详图|节点|大样|雨[篷棚]|楼梯|墙|LT\d/.test(tx)) continue;
      const vs = [...new Set((axPos.get(tt) || []).map(b => b.v))].filter(v => /^[1-9]\d{0,2}$|^[A-Z]{1,2}$/.test(v)); const at = { n: [], l: [] };
      for (const v of vs) { const ln = axLine(tt, v); if (ln) at[/\d/.test(v) ? 'n' : 'l'].push({ v, at: ln.at }); }
      // 轴号也会在别处（详图、剖面）重复出现：只取相邻间距不超过 maxGap 连成一片的那一组里最长的一段
      const run = (a, maxGap) => { a = a.slice().sort((x, y) => x.at - y.at); let best = [0, 0], i0 = 0; for (let i = 1; i <= a.length; i++) if (i === a.length || a[i].at - a[i - 1].at > maxGap) { if (a[i - 1].at - a[i0].at > (a[best[1]]?.at ?? 0) - (a[best[0]]?.at ?? 0)) best = [i0, i - 1]; i0 = i; }
        return { span: a.length ? a[best[1]].at - a[best[0]].at : 0, n: best[1] - best[0] + 1, ends: a.length ? [a[best[0]].v, a[best[1]].v].sort().join('~') : '' }; };
      if (at.n.length < 2 || at.l.length < 2) continue; const rn = run(at.n, 30000), rl = run(at.l, 45000); if (rn.n < 2 || rl.n < 2) continue; const L = rn.span, B = rl.span, area = L * B / 1e6;
      if (L < 6000 || B < 6000) continue; const k = tt.bldg || ''; const rec = { bldg: k, title: tx, L: Math.round(L), B: Math.round(B), area: Math.round(area), nAx: rn.n, lAx: rl.n, ax: rn.ends + '/' + rl.ends };
      fpAll.push(rec); fpBy[k] = fpBy[k] && fpBy[k].area >= area ? fpBy[k] : rec;
      const lvM = /(-?\d{1,2}\.\d{2,3})\s*m?\s*(?:标高)?\s*(?:处)?\s*(?:梁|结构|楼面|楼板|夹层|平面)/.exec(tx), nmM = /([二三四五六七八九]|\d)\s*层|夹层|楼面|楼层/.exec(tx);
      if ((lvM || nmM) && /梁|结构|楼面|楼板|夹层/.test(tx) && !/屋面|屋顶|柱脚|锚栓|基础|承台|桩|平台|吊车|檩|荷载/.test(tx) && !(lvM && Math.abs(+lvM[1]) < 0.6)) {
        const lv = lvM ? (Math.round(+lvM[1] * 2) / 2).toFixed(1) : nmM[0].replace(/\s/g, ''); const fk = k + '|' + lv + '|' + rec.ax; if (!flBy[fk] || flBy[fk].area < area) flBy[fk] = Object.assign({ lv }, rec); } }
    // 一个 DWG 里有几栋楼时每栋取自己最大的一张，面积相加
    { const fs = Object.values(fpBy), fl = Object.values(flBy); if (fs.length) { const a0 = fs.reduce((a, f) => a + f.area, 0), a1 = fl.reduce((a, f) => a + f.area, 0); footprint = { area: a0, floorArea: a1, total: a0 + a1, parts: fs, floors: fl, all: fpAll }; } }
    // 吊车最大起重量（平米用钢量分档用）：“40t桥式吊车”“Q=20t”“起重量 16t”“GDL9-40”这类写法里取最大值
    { let q = 0; for (const t of texts) { const x = t.text || ''; let m;
        const re = /(\d{1,3}(?:\.\d)?)\s*[tT吨]\s*(?:\/\s*\d{1,3}\s*[tT吨]\s*)?(?:[A-Z]\d\s*)?(?:级\s*)?(?:电动|桥式|单梁|双梁|悬挂|行车|吊车|起重机|天车|葫芦)|(?:起重量|额定起重量|Q|Gn)\s*[=＝:：]?\s*(\d{1,3}(?:\.\d)?)\s*(?:\/\s*\d{1,3}(?:\.\d)?\s*)?[tT吨]|[(（]\s*(\d{1,3})\s*\/\s*\d{1,3}(?:\.\d)?\s*[tT吨]\s*[)）]\s*(?:吊车|行车|起重机)|^\s*GDL(?:\d{1,2}-|-)?(\d{2,3})(?!\d)/g;
        while ((m = re.exec(x))) { const v = +(m[1] || m[2] || m[3] || m[4]); if (/[~～\-—]\s*$/.test(x.slice(Math.max(0, m.index - 2), m.index)) || /^\s*(?:及以[上下]|以[上下]|及)/.test(x.slice(m.index + m[0].length - 6, m.index + m[0].length + 6).replace(/^.*?(吨|t|T)/, '')) || /[≥≤>＜<]\s*$/.test(x.slice(Math.max(0, m.index - 3), m.index))) continue; if (v > 0 && v <= 500) q = Math.max(q, v); } }
      if (footprint) footprint.craneT = q; }
    const byId = new Map(); for (const p of pieces) if (p.title && isPlanT(p.title.text || '')) (byId.get(p.id) || byId.set(p.id, []).get(p.id)).push(p);
    for (const p of pieces) { const tx = p.title?.text || ''; const m = tx.match(/^\s*\(?([A-Z]{1,2}|\d{1,3})\)?\s*轴/); if (!m || !/立面|剖面/.test(tx)) continue;
      const pl = byId.get(p.id); if (!pl || !pl.length) continue;
      let located = 0, on = 0;
      for (const tt of new Set(pl.map(q => q.title))) { const ln = axLine(tt, m[1]); if (!ln) continue; located++;
        if (pl.some(q => q.title === tt && (ln.hz ? Math.abs(q.p0[1] - q.p1[1]) < 50 && Math.abs((q.p0[1] + q.p1[1]) / 2 - ln.at) < 600 : Math.abs(q.p0[0] - q.p1[0]) < 50 && Math.abs((q.p0[0] + q.p1[0]) / 2 - ln.at) < 600))) on++; }
      if (located && !on) p.elevOwn = true; }
    // 哪几根数字轴线上有刚架：平面图里刚架编号（GJ01…）写在哪根数字轴线上。
    //   楼层/柱平面上的柱，只有落在“有刚架的数字轴线”上，才可能是刚架立面里已画的柱；落在没有刚架的轴线（如端部办公区外侧的 48 轴）或分轴上的柱，是另外的柱，要另算
    { const numAx = (tt, c0, hzWant) => { const vs = [...new Set((axPos.get(tt) || []).filter(b => /^\d{1,3}(\/\d{1,3})?$/.test(b.v)).map(b => b.v))];
        // 只有一两根数字轴的小平面（端部办公区只画 47、48 轴）：轴线方向按字母轴号排开的方向定（字母沿 x 排开 → 数字轴是横线）
        const bsAll = axPos.get(tt) || [], let_ = bsAll.filter(b => /^[A-Z]{1,2}$/.test(b.v)), spread = (a, i) => a.length ? Math.max(...a.map(b => b.c[i])) - Math.min(...a.map(b => b.c[i])) : 0;
        const hzN = let_.length >= 2 ? spread(let_, 0) > spread(let_, 1) : null;
        const lnOf = v => { const ln = axLine(tt, v); if (ln) return ln; if (hzN === null) return null; const bs = bsAll.filter(b => b.v === v); if (!bs.length) return null;
          return { hz: hzN, at: bs.reduce((a, b) => a + b.c[hzN ? 1 : 0], 0) / bs.length }; };
        const ls = vs.map(v => [v, lnOf(v)]).filter(([, ln]) => ln && (hzWant === undefined || ln.hz === hzWant)); if (!ls.length) return null;
        const at = ls.map(([, ln]) => ln.at).sort((a, b) => a - b), gaps = at.slice(1).map((x, i) => x - at[i]).filter(g => g > 1000).sort((a, b) => a - b), bay = gaps.length ? gaps[gaps.length >> 1] : 6000;
        let best = null; for (const [v, ln] of ls) { const d = Math.abs((ln.hz ? c0[1] : c0[0]) - ln.at); if (!best || d < best.d) best = { v, d }; }
        return best && best.d < Math.max(1500, 0.25 * bay) ? best.v : null; };
      const fa = new Set(), known = new Set(); let tried = 0;
      for (const l of frameLabs) { if (!axPos.get(l.tt)) continue; tried++; const v = numAx(l.tt, l.c); if (v) fa.add(v); for (const b of axPos.get(l.tt)) if (/^\d{1,3}(\/\d{1,3})?$/.test(b.v)) known.add(b.v); }
      if (tried && fa.size >= 0.6 * tried / Math.max(1, new Set(frameLabs.map(l => l.tt)).size)) frameAxes = fa;
      // 雨篷刚架（YGJ）常和主体刚架垂直着排，几榀挤在同一根数字轴上，会把“每榀一根轴”的比例拉低：只拿主体刚架再判一次
      if (!frameAxes) { const main = frameLabs.filter(l => axPos.get(l.tt) && !/^YP?GJ/.test(nidF(l.id))), fm = new Set(main.map(l => numAx(l.tt, l.c)).filter(Boolean)); if (main.length && main.length < tried && fm.size >= 0.6 * main.length / Math.max(1, new Set(main.map(l => l.tt)).size)) frameAxes = fm; }
      if (frameAxes) for (const l of pointLabels) { const tt = titleOf(l.t.p); if (!tt || tt.detail || !/柱/.test(tt.text) || !/平面|布置|结构(施工)?图/.test(tt.text) || /柱脚|锚栓|螺栓|基础/.test(tt.text)) continue;
        // 这根轴线在有刚架编号的平面图里也有、但上面没标刚架 → 不是刚架柱；平面图里认不出这根轴号的（圆圈没认出来）→ 不判断
        const v = numAx(tt, l.t.p); colNumAx[l.t.p[0] + ',' + l.t.p[1]] = v ? { ax: v, onFrame: frameAxes.has(v) || (!known.has(v) && !(/^\d{1,3}\/\d{1,3}$/.test(v) && frameAxes.size >= 3)) } : null; } // 分轴（1/16）上又没标刚架的：是夹层、办公区等另加的柱，不是刚架柱
      // 平面刚架编号→数字轴→立面字母轴。多栋、同轴多榀、分层不唯一时不跨图抵扣。
      const akey=(b,v)=>(b||'')+'|'+v;
      for(const lab of frameLabs){
        const v=numAx(lab.tt,lab.c);
        if(!v || !frameAxes?.has(v)) continue;
        const key=akey(lab.tt.bldg,v);
        if(!frameAtAxis.has(key)) frameAtAxis.set(key,new Set());
        frameAtAxis.get(key).add(nidF(lab.id));
      }
      // “仅适用于X轴”写的轴线上，平面图标的是不是这榀刚架：不是的提醒（不改数）
      { const at = new Map(); for (const [k, set] of frameAtAxis) for (const id of set) { const v = k.split('|').pop(); (at.get(v) || at.set(v, new Set()).get(v)).add(id); }
        const bad = new Set(); for (const f of frameParts) for (const v of f.only || []) if (at.has(v) && !at.get(v).has(nidF(f.frame)) && !(f.alias || '').split('、').some(x => at.get(v).has(nidF(x)))) bad.add(`${f.frame} 立面里的 ${f.spec.text} 写“仅适用于 ${v} 轴”，但平面图 ${v} 轴上标的是 ${[...at.get(v)].join('、')}`);
        if (bad.size) warnings.push([...bad].slice(0, 5).join('；') + '，请核对'); }
      const align=new Map();
      for(const f of frameParts){
        if(!f.n || f.vert || f.brace || f.canopy || f.outside || f.fromBase || f.lev!==2 ||
          f.spec?.kind!=='H' || f.spec.dims.hs || !f.geom?.length || !f.sectionAxes?.length) continue;
        const Y=f.geom.flatMap(g=>[g[1],g[3]]),X=f.geom.flatMap(g=>[g[0],g[2]]);
        if(Math.max(...Y)-Math.min(...Y)>20*f.scale)continue;
        const id=nidF(f.frame);
        if(!frameParts.some(g=>nidF(g.frame)===id && g.sheet===f.sheet && !g.vert &&
           g.geom?.some(a=>a[1]>Y[0]+1500*f.scale)))continue;
        if(!align.has(id))align.set(id,[]);
        align.get(id).push({f,x0:Math.min(...X),x1:Math.max(...X)});
      }
      const links=[];
      for(const p of pieces){
        const t=p.title, sp=specFor(p.id,p.sheet)?.spec;
        if(!t||t.detail||!/(夹层|楼面|楼层|层梁|平台|重载屋面)/.test(t.text)||/立面|剖面|楼梯/.test(t.text)||
           !p.p0||!p.p1||p.scaleK||p.len<1500||sp?.kind!=='H'||sp.dims.hs)continue;
        const h=Math.abs(p.p0[1]-p.p1[1])<50, j=h?0:1;
        if(!h && Math.abs(p.p0[0]-p.p1[0])>50) continue;
        const v=numAx(t,p.p0,h), cs=frameAtAxis.get(akey(t.bldg,v));
        if(!v || cs?.size!==1)continue;
        const ax=axLine(t,v);
        if(!ax||ax.hz!==h||Math.abs(ax.at-p.p0[1-j])>600)continue;
        const id=[...cs][0], a=Math.min(p.p0[j],p.p1[j]), b=Math.max(p.p0[j],p.p1[j]);
        const candidates=[];
        for(const {f,x0,x1} of align.get(id)||[]){
          if((t.bldg||'')!==(f.title.bldg||'') || Math.abs(p.len-f.len)>Math.min(2200,0.22*f.len))continue;
          const d=f.spec.dims,e=sp.dims;
          if(d.h!==e.h||d.tw!==e.tw||d.tf!==e.tf||Math.abs(d.b-e.b)>0.12*d.b)continue;
          // 把两端分别投到共同的字母轴。净跨与外包长可相差柱宽，不允许沿轴错跨。
          const hit=[];
          for (const [letter,x] of f.sectionAxes){
            const B=(axPos.get(t)||[]).filter(z=>z.v===letter);
            if(!B.length)continue;
            const at=B.map(o=>o.c[j]);
            if(Math.max(...at)-Math.min(...at)>500)continue;
            const base=at.reduce((s,u)=>s+u,0)/at.length;
            if(Math.min(Math.abs(a-base),Math.abs(b-base))>1400)continue;
            const err=Math.max(Math.abs((x0-x)/f.scale-(a-base)),Math.abs((x1-x)/f.scale-(b-base)));
            if(err<=Math.min(1300,f.len*0.18))hit.push(letter);
          }
          if(!hit.length || (d.b!==e.b && (new Set(hit).size<2 || !/夹层/.test(t.text))))continue;
          candidates.push({p,f,v,axis:hit.join('/'),conflict:d.b!==e.b});
        }
        if(candidates.length===1)links.push(candidates[0]);
      }
      for(const m of links){
        const {p,f,v,axis,conflict}=m;
        if(links.some(x=>x!==m&&x.f===f&&x.v===v))continue;
        (f.floorLinks??=[]).push({p,axis:v+'轴 '+axis,conflict});
        if(conflict)audit.issue('同轴梁宽度冲突',p.label?.t,p.id,
          `${v}轴 ${axis} 平面 ${p.id} ${specFor(p.id,p.sheet).spec.text}，立面 ${f.frame} ${f.spec.text}，同位置仅暂计带编号的平面，核对设计变更及标高。`);
      }
      numAxF = numAx; frameAxF = frameAxes; axLineF = axLine; }
    // 小楼（办公区、设备间、重载屋面等）分层柱平面的柱长：同一区域（图名去掉“底层/一层/二层…/钢柱平面布置图”后相同）的梁平面里，
    //   板面/屋面标高写成“5.450(结构板面)”“7.000(屋面)”；柱编号旁写“标高：5.500~9.750m”的按写的。
    //   一层（底层）柱：柱底 ~ 上一层柱平面所在楼层标高；最上一层柱：本层楼面 ~ 屋面标高（屋面有几个标高时，取离这根柱最近的那个，两张图按共同轴线对齐）

    { const FLN = { '底': 1, '一': 1, '首': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6 };
      const areaOf = s0 => { const m = /^(.*?)(?:(底|一|首|二|三|四|五|六)层)?(?:钢)?(柱|梁|结构)平面(?:布置)?图/.exec(s0); if (!m || !m[1]) return null; let a = m[1].replace(/(屋面|楼面|屋顶)$/, ''); return { a, fl: m[2] ? FLN[m[2]] : 0, kind: m[3], roof: /屋面|屋顶/.test(m[1]) }; };
      const LVT = /^\s*[±+]?(-?\d{1,2}\.\d{3})\s*m?\s*[(（]\s*(屋面|结构板面|板面|楼面|梁顶)\s*[)）]\s*$/;
      const tags = []; for (const t of texts) { const m = LVT.exec(t.text || ''); if (!m) continue; const tt = titleOf(t.p); if (tt && tt.detail) continue; tags.push({ v: parseFloat(m[1]), roof: m[2] === '屋面', p: textCenter(t), tt }); }
      const RNG = /标高\s*[:：]?\s*[±+]?(-?\d{1,2}\.\d{2,3})\s*m?\s*[~～至]\s*[±+]?(-?\d{1,2}\.\d{2,3})\s*m?/;
      const rngs = []; for (const t of texts) { const m = RNG.exec(t.text || ''); if (!m) continue; const tt = titleOf(t.p); if (tt) rngs.push({ a: parseFloat(m[1]), b: parseFloat(m[2]), p: t.p, h: t.h || 300, tt }); }
      const offs = (A, B) => { // B 图坐标 → A 图坐标 的平移（按两图共同轴号的轴线位置）
        const vs = new Set((axPos.get(A) || []).map(b => b.v)); let dx = [], dy = [];
        for (const v of new Set((axPos.get(B) || []).map(b => b.v))) { if (!vs.has(v)) continue; const la = axLine(A, v), lb = axLine(B, v); if (!la || !lb || la.hz !== lb.hz) continue; (la.hz ? dy : dx).push(la.at - lb.at); }
        const med = a => { const q = a.slice().sort((x, y) => x - y); return q[q.length >> 1]; };
        return dx.length && dy.length ? [med(dx), med(dy)] : null; };
      const plans = titles.filter(t => !t.detail && /平面/.test(t.text)).map(t => ({ t, o: areaOf(t.text) })).filter(x => x.o);
      // 楼板/屋面板配筋平面（“设备间屋面板平面配筋图”“办公区域二层板平面配筋图”）：不算构件图名，但板面标高常写在这里
      const colAreas = [...new Set(plans.filter(x => x.o.kind === '柱').map(x => x.o.a))].sort((a, b) => b.length - a.length);
      const hMax = Math.max(0, ...titles.filter(t => !t.detail && /平面/.test(t.text)).map(t => t.h || 0));
      const slabNames = texts.filter(t => /板平面.*图\s*$/.test(t.text || '') && (t.h || 0) >= 0.6 * hMax && (t.text || '').length < 30).map(t => { const a = colAreas.find(a => t.text.startsWith(a)); if (!a) return null;
        const rest = t.text.slice(a.length), m = /(底|一|首|二|三|四|五|六)层/.exec(rest); return { t: { text: t.text, p: t.p, h: t.h, slab: true }, o: { a, fl: m ? FLN[m[1]] : 0, kind: '板', roof: /屋面|屋顶/.test(rest) } }; }).filter(Boolean);
      // 板图里的标高字：落在哪张板图下（图名在图的下方，取下方最近、左右不超过半张图宽的那个板图名）
      for (const g of tags) g.tt = null;
      const colBox = cp => { const bs = axPos.get(cp.t) || []; if (bs.length < 2) return null; const xs = bs.map(b => b.c[0] - cp.t.p[0]), ys = bs.map(b => b.c[1] - cp.t.p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
      const anyBox = plans.filter(x => x.o.kind === '柱').map(colBox).find(Boolean);
      for (const t of texts) { const m = LVT.exec(t.text || ''); if (!m) continue; const c = textCenter(t);
        const W = anyBox ? (anyBox[2] - anyBox[0]) * 0.6 + 5000 : 80000, H = anyBox ? (anyBox[3] - anyBox[1]) * 1.3 + 5000 : 40000;
        const sn = slabNames.filter(x => c[1] > x.t.p[1] && c[1] - x.t.p[1] < H && Math.abs(c[0] - x.t.p[0]) < W).sort((a, b) => (c[1] - a.t.p[1]) - (c[1] - b.t.p[1]))[0];
        const tg = tags.find(g => g.p[0] === c[0] && g.p[1] === c[1]); if (tg && sn) tg.tt = sn.t; }
      plans.push(...slabNames);
      // 两张图之间的平移：按两图里同名轴号圆圈的平均位置（板图的轴号圆圈按柱平面里轴号相对图名的范围去找）
      const bubblesNear = (tp, box) => { const out = new Map(); for (const t of texts) { if (!AXL.test(t.text || '') || !inBubble(t)) continue; const c = textCenter(t), dx = c[0] - tp[0], dy = c[1] - tp[1];
          if (dx < box[0] - 3000 || dx > box[2] + 3000 || dy < box[1] - 3000 || dy > box[3] + 3000) continue; const v = t.text.trim(); (out.get(v) || out.set(v, []).get(v)).push(c); } return out; };
      for (const cp of plans.filter(x => x.o.kind === '柱')) { const A = cp.o.a;
        const beams = plans.filter(x => x.o.kind !== '柱' && x.o.a === A); const lvOf = x => { const ts = tags.filter(g => g.tt === x.t); return ts.length ? ts : null; };
        const colPlans = plans.filter(x => x.o.kind === '柱' && x.o.a === A).sort((a, b) => a.o.fl - b.o.fl); const fl = cp.o.fl, next = colPlans.find(x => x.o.fl > fl);
        // 本层楼面（柱底）标高：二层柱 → 二层梁平面的标高；底层 → 柱底
        const withTags = pred => beams.filter(pred).sort((a, b) => (lvOf(b) ? 1 : 0) - (lvOf(a) ? 1 : 0))[0];
        const flPlan = fl > 1 ? withTags(x => x.o.fl === fl && !x.o.roof) : null, flTags = flPlan ? lvOf(flPlan) : null;
        let topPlan = next ? withTags(x => x.o.fl === next.o.fl && !x.o.roof) : (withTags(x => x.o.roof) || withTags(x => x.o.fl > fl));
        if (topPlan && !lvOf(topPlan) && !next) topPlan = withTags(x => x.o.fl > fl || x.o.roof) || topPlan;
        if ((!topPlan || !lvOf(topPlan)) && !next) topPlan = withTags(x => (lvOf(x) || []).some(g => g.roof)) || topPlan; // 屋面板图里写“x.xxx(屋面)”
        const topTags = topPlan ? lvOf(topPlan) : null;
        for (const l of pointLabels) { if (titleOf(l.t.p) !== cp.t || !/Z|柱/.test(l.id)) continue; const key = l.t.p[0] + ',' + l.t.p[1], h = l.t.h || 300;
          const rg = rngs.filter(r => r.tt === cp.t && dist(r.p, l.t.p) < 6 * h).sort((a, b) => dist(a.p, l.t.p) - dist(b.p, l.t.p))[0];
          if (rg && rg.b > rg.a) { colSpanPlan[key] = { bot: rg.a, top: rg.b, why: `编号旁写“标高：${rg.a}~${rg.b}”`, exact: true }; continue; }
          const pick = (ts, tp) => { if (!ts) return null; if (new Set(ts.map(g => g.v)).size === 1) return ts[0].v; let o = tp.t.slab ? null : offs(tp.t, cp.t);
            if (!o && tp.t.slab) { const bx = colBox(cp); if (bx) { const A0 = bubblesNear(cp.t.p, bx), B0 = bubblesNear(tp.t.p, bx), dxs = [], dys = [];
              for (const [v, ps] of A0) { const qs = B0.get(v); if (!qs) continue; const ma = ps.reduce((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]).map(z => z / ps.length), mb = qs.reduce((a, b) => [a[0] + b[0], a[1] + b[1]], [0, 0]).map(z => z / qs.length); dxs.push(mb[0] - ma[0]); dys.push(mb[1] - ma[1]); }
              const med = a => { const q = a.slice().sort((x, y) => x - y); return q[q.length >> 1]; }; if (dxs.length >= 2) o = [med(dxs), med(dys)]; } }
            if (!o) return Math.max(...ts.map(g => g.v));
            const q = [l.t.p[0] + o[0], l.t.p[1] + o[1]]; return ts.slice().sort((a, b) => dist(a.p, q) - dist(b.p, q))[0].v; };
          let top = topTags ? pick(topTags, topPlan) : null, why = topPlan ? `「${topPlan.t.text}」标的标高` : '';
          // 上层柱平面同一区域写了“标高：a~b”的：本层柱顶到 a
          if (next) { const rr = rngs.filter(r => r.tt === next.t); if (rr.length) { const a0 = Math.min(...rr.map(r => r.a)); if (top === null || Math.abs(top - a0) < 0.3) { top = a0; why = `「${next.t.text}」写的上层柱起始标高`; } } }
          if (top === null) { // 最上一层：上一层柱平面里写的“标高：a~b”里的 b
            const rr = rngs.filter(r => colPlans.some(x => x.t === r.tt)); if (rr.length && !next) { top = Math.max(...rr.map(r => r.b)); why = '同区域柱平面里写的柱顶标高'; } }
          if (top === null) continue;
          let bot = fl > 1 ? (flTags ? Math.max(...flTags.map(g => g.v)) : null) : 'base';
          if (bot === null) { const rr = rngs.filter(r => r.tt === cp.t); if (rr.length) bot = Math.min(...rr.map(r => r.a)); } // 本层柱平面里别的柱写的“标高：a~b”的 a
          if (bot === null) continue;
          colSpanPlan[key] = { bot, top, why }; colSpanDbg.push([cp.t.text, l.id, bot, top, why]); } } }
    // 引线是一条折线（字下划线 + 斜线）、画在标注图层上的：从字下面那段横线走到另一头
    const plTip = t => { const h = t.h || 300, W = t.text.trim().length * h * (t.xs || 0.7) * 0.9, x0 = t.p[0], y = t.p[1]; if (Math.abs(t.rot || 0) > 0.05) return null; let best = null;
      for (const g of lines) { const P = g.pts; if (!P || g.closed || P.length < 3 || P.length > 5 || !/引线|LEAD|DIM|标注/i.test(g.layer || '')) continue;
        for (const Q of [P, P.slice().reverse()]) { const a = Q[0], b = Q[1]; if (Math.abs(a[1] - b[1]) > 0.1 * h || y - a[1] < -0.1 * h || y - a[1] > 0.9 * h) continue; const lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0]);
          if (Math.min(hi, x0 + W) - Math.max(lo, x0) < 0.5 * W || hi - lo > W + 4 * h) continue; const e = Q[Q.length - 1], d = y - a[1]; if (dist(e, b) < h) continue; if (!best || d < best.d) best = { d, e }; } }
      return best && best.e; };
    // 夹层柱和刚架柱分段：立面里写了“夹层钢柱”的那段（柱脚到夹层梁顶），夹层平面图上这榀刚架的轴线和这根柱列轴线相交处有柱编号的，下段归夹层平面图算，刚架柱只算夹层梁顶以上那段
    if (numAxF && frameAxF) { const fAx = new Map(); for (const l of frameLabs) { if (!axPos.get(l.tt)) continue; const v = numAxF(l.tt, l.c); if (v) (fAx.get(nidF(l.id)) || fAx.set(nidF(l.id), new Set()).get(nidF(l.id))).add(v); }
      const plans = [...new Set(pointLabels.map(l => titleOf(l.t.p)))].filter(tt => tt && !tt.detail && /夹层|平台/.test(tt.text) && /平面|布置|结构(施工)?图/.test(tt.text)); // 不要求整张图认出轴网：小块夹层平面常常只有两三个轴号圈（下面直接用轴号圈的位置交柱位）
      for (const f of frameParts) { if (!f.mezz || !f.vert || !f.grid || f.len - f.mezz.low < 700) continue; let hit = null;
        for (const v of fAx.get(nidF(f.frame)) || []) for (const tt of plans) { // 小块夹层平面往往只在一头画轴号、轴线不通到底：直接用两个轴号圈的位置交出柱位（两种横竖都试）
          const bub = s0 => texts.filter(t => (t.text || '').trim() === String(s0) && titleOf(t.p) === tt && inBubble(t)).map(textCenter), A = bub(v); if (!A.length) continue;
          //   柱不在立面标出的轴线上（中间柱）：按立面里到最近那根字母轴的距离在平面上挪过去
          const near = (f.sectionAxes || []).map(([L, ex]) => ({ L, off: (f.gx - ex) / (f.scale || 1) })).sort((a, b) => Math.abs(a.off) - Math.abs(b.off)), at = [];
          for (const { L, off } of near) { const B = bub(L); if (!B.length) continue; for (const a of A) for (const b of B) for (const o of Math.abs(off) > 800 ? [off, -off] : [0]) at.push([a[0], b[1] + o], [b[0] + o, a[1]]); break; }
          if (!at.length) continue;
          const l = pointLabels.find(l => { if (titleOf(l.t.p) !== tt || !/(Z|柱)/.test(l.id)) return false; const c = l.leadMiss?.p || leaderTip(l) || plTip(l.t) || l.t.p; return at.some(c0 => Math.abs(c[0] - c0[0]) <= 1500 && Math.abs(c[1] - c0[1]) <= 1500); }); if (l) { hit = { id: l.id, title: tt.text, axis: v }; break; } }
        if (hit) { f.fullLen = f.len; f.len -= f.mezz.low; f.mezzCut = hit; }
        else warnings.push(`${f.frame} 刚架 ${f.grid} 轴的柱：立面里下段写“夹层柱”，但夹层平面图这个位置没找到柱编号，暂按刚架柱截面算全高 ${f.len}，请核对`); } }
    // 楼层平面上的柱，和刚架柱是不是同一根：刚架详图里每根柱下方的字母轴号 → 这一轴上有没有刚架柱（按榀数加权，九成以上的刚架都有才算）；
    //   楼层平面上柱编号离这根字母轴线最近（1500 mm 或 3 倍字高以内）、又靠着一根数字轴线，就是刚架柱所在的位置
    { const LET = /^\s*(\d+\/)?[A-Z]{1,2}\s*$/, lt = texts.filter(t => LET.test(t.text || '') && inBubble(t));
      const per = new Map(); // 字母 → { w: 有这根柱的榀数, specs, lens }
      let wAll = 0; const seenF = new Set();
      for (const f of frameParts) { const k = nidF(f.frame); if (!seenF.has(k)) { seenF.add(k); wAll += frameCnt[k] || 0; } }
      const got = new Map();
      for (const f of frameParts) { if (!f.vert || !f.gx || !f.len || f.mezzCut) continue;
        const c = lt.filter(t => Math.abs(textCenter(t)[0] - f.gx) < 600 && t.p[1] < f.p[1] && f.p[1] - t.p[1] < f.len + 12000).sort((a, b) => b.p[1] - a.p[1])[0]; if (!c) continue;
        const L = c.text.trim(), k = nidF(f.frame), key = L + '|' + k; if (got.has(key)) { const o = got.get(key); o.all.add(f.text); if (f.len > o.len) Object.assign(o, { len: f.len, spec: f.text }); continue; }
        got.set(key, { L, k, len: f.len, spec: f.text, all: new Set([f.text]) }); }
      for (const o of got.values()) { const e = per.get(o.L) || per.set(o.L, { w: 0, specs: new Map(), lens: [], all: new Set() }).get(o.L); for (const x of o.all) e.all.add(x); const w = frameCnt[o.k] || 0; e.w += w; e.specs.set(o.spec, (e.specs.get(o.spec) || 0) + w); for (let i = 0; i < w; i++) e.lens.push(o.len); }
      if (wAll > 0) for (const l of pointLabels) { const tt = titleOf(l.t.p); if (!tt || tt.detail || !/平面|布置|结构(施工)?图/.test(tt.text) || /柱脚|锚栓|螺栓|基础|屋面/.test(tt.text) || !/(Z|柱)/.test(l.id)) continue;
        const bs = (axPos.get(tt) || []); if (!bs.length) continue; const c0 = leaderTip(l) || l.t.p, tol = Math.max(1500, 3 * (l.t.h || 300)); // 有引线的按引线指到的柱位
        let best = null; for (const v of new Set(bs.filter(b => /^[A-Z]{1,2}$/.test(b.v)).map(b => b.v))) { const ln = axLine(tt, v); if (!ln) continue; const d = Math.abs((ln.hz ? c0[1] : c0[0]) - ln.at); if (d < tol && (!best || d < best.d)) best = { v, d, hz: ln.hz }; }
        if (!best) continue; const e = per.get(best.v); if (!e || e.w < 0.9 * wAll) continue;
        // 编号一般写在柱旁边、用引线指过去：离数字轴线的容许距离取四分之一柱距（至少 1500）
        const nl = [...new Set(bs.filter(b => /^\d{1,3}$/.test(b.v)).map(b => b.v))].map(v => axLine(tt, v)).filter(ln => ln && ln.hz !== best.hz).map(ln => ln.at).sort((a, b) => a - b);
        const gaps = nl.slice(1).map((x, i) => x - nl[i]).filter(g => g > 1000).sort((a, b) => a - b), bay = gaps.length ? gaps[gaps.length >> 1] : 6000;
        const nearNum = nl.some(x => Math.abs((best.hz ? c0[0] : c0[1]) - x) < Math.max(1500, 0.25 * bay));
        if (!nearNum) continue; const lens = e.lens.sort((a, b) => a - b), spec = [...e.specs].sort((a, b) => b[1] - a[1])[0][0];
        colOnFrame.push({ id: l.id, p: l.t.p, title: tt.text, axis: best.v, frameSpec: spec, frameLen: lens[lens.length >> 1], frameLenMax: lens[lens.length - 1], allSpecs: [...e.all] }); } } }
      // 数字轴线上的刚架（山墙刚架如 1 轴 GJ-12）：楼层/夹层平面上落在这根轴线上的柱，截面和这榀刚架详图里某段柱相同 → 就是刚架柱的那一段，已在刚架里算过。
      //   每榀刚架同截面柱段有几根，最多就认几根（多出来的照算）；截面不同的不碰（可能是轴线上另外的柱）
      if (numAxF && frameAxF) { const numAx = numAxF, frameAxes = frameAxF; const axF = new Map(); for (const l of frameLabs) { if (!axPos.get(l.tt)) continue; const v = numAx(l.tt, l.c); if (!v) continue; const k = nidF(l.id); (axF.get(v) || axF.set(v, new Set()).get(v)).add(k); }
        const have = new Set(colOnFrame.map(c => c.p.join(','))), used = new Map();
        for (const l of pointLabels) { const tt = titleOf(l.t.p); if (!tt || tt.detail || !/平面|布置|结构(施工)?图/.test(tt.text) || /柱脚|锚栓|螺栓|基础|屋面/.test(tt.text) || !/(Z|柱)/.test(l.id) || have.has(l.t.p.join(','))) continue;
          const v = numAx(tt, leaderTip(l) || l.t.p); if (!v || !axF.has(v) || axF.get(v).size !== 1) continue; const fk = [...axF.get(v)][0];
          const sp = specFor(l.id, null)?.spec; if (!sp) continue;
          const parts = frameParts.filter(f => f.vert && f.len && !f.mezzCut && nidF(f.frame) === fk); if (!parts.length) continue;
          const same = parts.filter(f => f.spec && (f.spec.text === sp.text || sameSec(f.spec, sp)));
          if (!same.length) { // 截面不同：按位置对。刚架立面下方的字母轴号（A、D、G…）和平面上同名轴线一一对上，中间的柱按比例插到平面上；
            //   平面柱（引线指到的点）落在刚架某根柱的位置上，就是同一根柱（山墙抗风柱穿过夹层，夹层平面在这根柱上写的是下段截面）
            const sa = (parts.find(f => (f.sectionAxes || []).length >= 2) || {}).sectionAxes; if (!sa || !axLineF) continue; const axLine = axLineF, nl = axLine(tt, v); if (!nl) continue;
            const c0 = leaderTip(l) || l.t.p, u = nl.hz ? c0[0] : c0[1];
            const pr = sa.map(([L, ex]) => { const ln = axLine(tt, L); return ln && ln.hz !== nl.hz ? [ln.at, ex] : null; }).filter(Boolean).sort((a, b) => a[0] - b[0]); if (pr.length < 2) continue;
            let i = 0; while (i < pr.length - 2 && u > pr[i + 1][0]) i++; const [u0, e0] = pr[i], [u1, e1] = pr[i + 1]; if (u1 === u0) continue;
            const span = pr[pr.length - 1][0] - pr[0][0]; if (u < pr[0][0] - 0.05 * span || u > pr[pr.length - 1][0] + 0.05 * span) continue;
            const ex = e0 + (u - u0) / (u1 - u0) * (e1 - e0), gxs = [...new Set(parts.filter(f => f.gx != null).map(f => Math.round(f.gx)))].sort((a, b) => a - b);
            const gaps = gxs.slice(1).map((x, j) => x - gxs[j]).filter(g => g > 500).sort((a, b) => a - b), tolE = Math.max(500, Math.min(1500 * ((parts[0] && parts[0].scale) || 1), 0.3 * (gaps[0] || 6000)));
            const hit = parts.filter(f => f.gx != null && Math.abs(f.gx - ex) <= tolE).sort((a, b) => Math.abs(a.gx - ex) - Math.abs(b.gx - ex))[0]; if (!hit) continue;
            const col = parts.filter(f => f.gx != null && Math.abs(f.gx - hit.gx) < 50), Lfull = col.reduce((a, f) => a + f.len, 0), main = col.slice().sort((a, b) => b.len - a.len)[0];
            const uk = tt.text + '|' + v + '|@' + Math.round(hit.gx); if (used.get(uk)) continue; used.set(uk, 1);
            colOnFrame.push({ id: l.id, p: l.t.p, title: tt.text, axis: v, frameSpec: main.text, frameLen: col.length === 1 ? main.len : Lfull, frameLenMax: Lfull, allSpecs: [...new Set(col.map(f => f.text))], numAx: true, frame: fk, byPos: true, segs: col.length });
            continue; }
          const uk = tt.text + '|' + v + '|' + sp.text, nUsed = used.get(uk) || 0; if (nUsed >= same.length) continue; used.set(uk, nUsed + 1);
          const top = parts.slice().sort((a, b) => b.len - a.len)[0];
          colOnFrame.push({ id: l.id, p: l.t.p, title: tt.text, axis: v, frameSpec: top.text, frameLen: top.len, frameLenMax: top.len, allSpecs: [...new Set(parts.map(f => f.text))], numAx: true, frame: fk }); } }
  // 平面上只有编号的柱（量不到柱高），是不是刚架立面里已经画出来的那根：两个方向的轴号一起对。
  //   刚架编号写在哪一组轴线上（数字轴还是字母轴）各项目不同（长厂房常把刚架排在 A~BE 轴上），两组都试，取刚架编号落点多的那一组；
  //   平面柱位 =（刚架轴, 柱列轴）→ 该轴上的刚架编号 → 刚架立面同一柱列轴号上方的柱 → 截面相同就是同一根
  const colAtFrame = [];
  { const isN = v => /^\d{1,3}(\/\d{1,3})?$/.test(v), axTxt = /^\s*(\d{1,3}(\/\d{1,3})?|(\d+\/)?[A-Z]{1,2})\s*$/;
    if (axLineF && frameLabs.length) { const linesOf = new Map();
      const lines = tt => { if (linesOf.has(tt)) return linesOf.get(tt); const o = { n: [], l: [] };
        for (const v of new Set((axPos.get(tt) || []).map(b => b.v))) { const ln = axLineF(tt, v); if (ln) o[isN(v) ? 'n' : 'l'].push({ v, hz: ln.hz, at: ln.at }); }
        for (const k of ['n', 'l']) { const a = o[k].map(x => x.at).sort((x, y) => x - y), g = a.slice(1).map((x, i) => x - a[i]).filter(x => x > 1000).sort((x, y) => x - y); o[k].tol = Math.max(1500, 0.25 * (g[g.length >> 1] || 6000)); }
        linesOf.set(tt, o); return o; };
      const near = (tt, c, k) => { const o = lines(tt); let b = null; for (const ln of o[k]) { const d = Math.abs((ln.hz ? c[1] : c[0]) - ln.at); if (!b || d < b.d) b = { v: ln.v, d }; } return b && b.d < o[k].tol ? b : null; };
      const by = { n: new Map(), l: new Map() };
      for (const l of frameLabs) { if (!axPos.get(l.tt)) continue; for (const k of ['n', 'l']) { const b = near(l.tt, l.c, k); if (b) (by[k].get(b.v) || by[k].set(b.v, new Set()).get(b.v)).add(nidF(l.id)); } }
      const kf = by.l.size > by.n.size ? 'l' : 'n', kc = kf === 'l' ? 'n' : 'l', axF = by[kf];
      if (axF.size >= 2) { const bt = texts.filter(t => axTxt.test(t.text || '') && isN(t.text.trim()) === (kc === 'n')); const seen = new Set(), cols = new Map();
        for (const f of frameParts) { if (!f.vert || f.gx == null || !f.len || !f.p || f.mezzCut) continue; const fk = nidF(f.frame), u = fk + '|' + Math.round(f.gx) + '|' + f.text + '|' + f.len; if (seen.has(u)) continue; seen.add(u);
          const c = bt.filter(t => Math.abs(textCenter(t)[0] - f.gx) < 600 && t.p[1] < f.p[1] && f.p[1] - t.p[1] < f.len + 12000).sort((a, b) => b.p[1] - a.p[1])[0]; if (!c) continue;
          const ck = fk + '|' + c.text.trim(); (cols.get(ck) || cols.set(ck, []).get(ck)).push(f); }
        // 每榀刚架立面下方的柱列轴号位置：柱不在主轴线上（附跨、山墙中间柱）时，按平面到最近两根柱列轴的距离换算到立面上再找柱
        const exOf = new Map(), colsOf = new Map(); for (const [ck, ps] of cols) { const [fk, v] = ck.split('|'); (exOf.get(fk) || exOf.set(fk, new Map()).get(fk)).set(v, ps[0].gx); }
        for (const f of frameParts) { if (!f.vert || f.gx == null || !f.len || f.mezzCut) continue; const fk = nidF(f.frame), o = colsOf.get(fk) || colsOf.set(fk, []).get(fk); let e = o.find(e => Math.abs(e.gx - f.gx) < 60); if (!e) o.push(e = { gx: f.gx, ps: [] }); if (!e.ps.some(q => q.text === f.text && q.len === f.len)) e.ps.push(f); }
        const used = new Set(), hits = [];
        for (const l of pointLabels) { const tt = titleOf(l.t.p); if (!tt || tt.detail || !axPos.get(tt) || !/平面|布置|结构(施工)?图/.test(tt.text) || /柱脚|锚栓|螺栓|基础|屋面/.test(tt.text) || !/(Z|柱)/.test(l.id)) continue;
          const sp = specFor(l.id, null)?.spec; if (!sp) continue; const c = leaderTip(l) || textCenter(l.t), a = near(tt, c, kf); if (!a) continue; const fs = axF.get(a.v); if (!fs) continue;
          let hit = null; for (const fk of fs) { const em = exOf.get(fk); if (!em || em.size < 2) continue;
            const pr = lines(tt)[kc].filter(ln => em.has(ln.v)).map(ln => [ln.at, em.get(ln.v), ln.hz]).sort((x, y) => x[0] - y[0]); if (pr.length < 2) continue;
            const u = pr[0][2] ? c[1] : c[0]; let i = 0; while (i < pr.length - 2 && u > pr[i + 1][0]) i++; const [u0, e0] = pr[i], [u1, e1] = pr[i + 1]; if (Math.abs(u1 - u0) < 1000) continue;
            const k = (e1 - e0) / (u1 - u0), ex = e0 + (u - u0) * k, eqS = f => f.spec && (f.spec.text === sp.text || (f.spec.kind === sp.kind && Math.abs(f.spec.wPerM - sp.wPerM) < 0.02 * sp.wPerM));
            const cand = (colsOf.get(fk) || []).filter(x => Math.abs(x.gx - ex) <= 2500 * Math.abs(k)).sort((x, y) => Math.abs(x.gx - ex) - Math.abs(y.gx - ex)), col = cand.find(x => x.ps.some(eqS)) || cand[0]; if (!col) continue;
            const low = col.ps.slice().sort((x, y) => y.len - x.len), same = low.find(eqS);
            if (!same && isN(a.v)) { const o = [...new Set(lines(tt)[kf].map(ln => ln.v))].filter(v => isN(v) && v !== a.v).map(Number); if (o.length && Math.min(...o.map(v => Math.abs(v - +a.v))) > 5) continue; } /* 这张平面的数字轴号是 40、41，却冒出个孤零零的 25：是详图索引圈，不是轴号 */
            const h = { id: l.id, p: l.t.p, title: tt.text, fa: a.v, gx: Math.round(col.gx), frame: low[0].frame, spec: (same || low[0]).text, len: (same || low[0]).len, same: !!same }; if (!hit || (h.same && !hit.same)) hit = h; }
          if (hit) { hit.uk = tt.text + '|' + a.v + '|' + hit.frame + '|' + hit.gx; hits.push(hit); } }
        // 立面上一根柱只对一个平面编号：截面相同的先占位，剩下的再按位置对（截面不同 → 同一根柱、两处图写的截面不一样，要提示）
        for (const h of [...hits.filter(h => h.same), ...hits.filter(h => !h.same)]) { if (used.has(h.uk)) continue; used.add(h.uk); colAtFrame.push(h); }
        // 楼层梁平面里、落在刚架轴线上的框架梁，和刚架立面里楼层处的水平梁是不是同一根：平面梁两端按柱列轴换算到立面，
        //   同一榀刚架里截面文字相同、水平方向重叠七成以上的水平梁就是它（两张图量到的净长常差几百毫米：立面量到节点拼接处、平面量到柱边）
        const nt = t => String(t || '').toUpperCase().replace(/[×*Xx]/g, 'X').replace(/\s/g, ''), fb = new Map();
        for (const f of frameParts) { if (f.vert || f.brace || f.canopy || f.outside || !f.len || !f.geom?.length || !f.spec) continue; const xs = f.geom.flatMap(s => [s[0], s[2]]), ys = f.geom.flatMap(s => [s[1], s[3]]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); if (!(x1 > x0) || y1 - y0 > 0.12 * (x1 - x0)) continue;
          const fk = nidF(f.frame); (fb.get(fk) || fb.set(fk, []).get(fk)).push({ f, x0, x1, y: y0, k: nt(f.spec.text), at: new Set(), ps: [] }); }
        for (const p of pieces) { const tt = p.title; if (!tt || tt.detail || !axPos.get(tt) || !p.p0 || !p.p1 || !p.id || !/平面|布置/.test(tt.text) || !/梁|结构|层|平台|标高/.test(tt.text) || /立面|剖面|檩|支撑|吊车|墙|柱脚|锚栓|雨[篷棚]/.test(tt.text)) continue;
          const sp = specFor(p.id, p.sheet)?.spec; if (!sp?.wPerM) continue; const dx = Math.abs(p.p1[0] - p.p0[0]), dy = Math.abs(p.p1[1] - p.p0[1]), hz = dx > dy; if (Math.min(dx, dy) > 0.02 * Math.max(dx, dy)) continue;
          const L = lines(tt), mid = [(p.p0[0] + p.p1[0]) / 2, (p.p0[1] + p.p1[1]) / 2]; let a = null; for (const ln of L[kf]) { if (ln.hz !== hz) continue; const d = Math.abs((hz ? mid[1] : mid[0]) - ln.at); if (d < 800 && (!a || d < a.d)) a = { v: ln.v, d }; } if (!a) continue;
          for (const fk of axF.get(a.v) || []) { const em = exOf.get(fk), hb = d => d && d.h && d.b ? d.h + 'x' + d.b : '', bs = (fb.get(fk) || []).filter(b => (b.k === nt(sp.text) || (hb(b.f.spec.dims) && hb(b.f.spec.dims) === hb(sp.dims))) && !b.at.has(a.v)); if (!em || !em.size || !bs.length) continue;
            // 平面 → 立面的换算：两根共有的柱列轴、间距和立面一致的才配成一对；同一轴号在平面里有几处（并排两块局部平面、剖切符号）时逐处试
            const ks = (bs[0].x1 - bs[0].x0) / bs[0].f.len || 1, ax = (axPos.get(tt) || []).filter(b => em.has(b.v)).map(b => [hz ? b.c[0] : b.c[1], em.get(b.v), b.v]), tos = [], far = 60000;
            for (let i = 0; i < ax.length; i++) for (let k = i + 1; k < ax.length; k++) { const [u0, x0, v0] = ax[i], [u1, x1, v1] = ax[k]; if (v0 === v1 || Math.abs(u1 - u0) < 1000) continue; const r = (x1 - x0) / (u1 - u0); if (Math.abs(Math.abs(r) / ks - 1) < 0.03) tos.push(u => x0 + (u - u0) * r); }
            // 局部平面（外侧一跨的重载屋面）只和立面共一根柱列轴：按同一比例平移，左右两个朝向都试
            if (!tos.length) for (const [u0, x0] of ax) if (Math.abs(u0 - (hz ? mid[0] : mid[1])) < far) for (const sg of [1, -1]) tos.push(u => x0 + sg * (u - u0) * ks);
            if (!tos.length) continue; let e0 = 0, e1 = 0; const ends = tos.map(to => { const q0 = to(hz ? p.p0[0] : p.p0[1]), q1 = to(hz ? p.p1[0] : p.p1[1]); return [Math.min(q0, q1), Math.max(q0, q1)]; });
            const cov = e => Math.max(...bs.map(b => (Math.min(e[1], b.x1) - Math.max(e[0], b.x0)) / Math.min(e[1] - e[0], b.x1 - b.x0))); [e0, e1] = ends.sort((x, y) => cov(y) - cov(x))[0]; if (!(e1 > e0)) continue;
            const b = bs.map(b => ({ b, ov: (Math.min(e1, b.x1) - Math.max(e0, b.x0)) / Math.min(e1 - e0, b.x1 - b.x0) })).filter(o => o.ov >= 0.7).sort((x, y) => (y.b.k === nt(sp.text)) - (x.b.k === nt(sp.text)) || y.ov - x.ov || x.b.y - y.b.y)[0]; if (!b) continue; if (b.b.k !== nt(sp.text)) b.b.diff = sp.text;
            b.b.at.add(a.v); b.b.ps.push(p); break; } }
        for (const bs of fb.values()) for (const b of bs) if (b.at.size) b.f.flHit = { n: b.at.size, ax: [...b.at], ids: [...new Set(b.ps.map(p => p.id))], g: b.ps[0].title.text, L: Math.round(b.ps[0].axisLen || b.ps[0].len || 0), ps: b.ps, diff: b.diff }; } } }
  // 柱脚锚栓（图上没有“4M24”这类个数时）：柱脚平面上每个柱脚编号（ZJ-01…）出现几次 × 该编号柱脚详图里画了几个锚栓孔；
  //   规格取详图里引出的“M24锚栓”；长度取锚栓示意图（“M24锚栓-Q235”）上竖向一串标注相加 + 底部弯钩标注，没有就按 32d 估
  const baseAnchors = [], baseFeet = [];
  const anchorsGiven = anchors.length > 0; // 图上写了“6M45”这类锚栓套数时，锚栓按图上的数；柱脚详图仍要找（逐块量底板、加劲板）
  {
    const circles = F.filter(g => g.kind === 'circle');
    // 动态索引也收录刚刚拼出的圆。最大检索半径 300 mm，九宫格全部覆盖。
    function centersIndex(list){
      const ix=new Map(),cell=500,key=x=>Math.floor(x/cell);
      const put=o=>{const k=key(o.c[0])+','+key(o.c[1]);(ix.get(k)||ix.set(k,[]).get(k)).push(o);};
      for(const q of list)put(q);
      return (q,d,ok)=>{
        const x=key(q.c[0]),y=key(q.c[1]);
        for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const g of ix.get((x+i)+','+(y+j))||[])
          if(dist(g.c,q.c)<d&&(!ok||ok(g)))return;
        put(q);list.push(q);
      };
    }
    // 锚栓孔有的画成两段半圆弧（不是整圆）：同一圆心、同半径、同图层的两段以上圆弧拼成一个圆
    { const cc = (a0, b0, c0) => { const d = 2 * (a0[0] * (b0[1] - c0[1]) + b0[0] * (c0[1] - a0[1]) + c0[0] * (a0[1] - b0[1])); if (Math.abs(d) < 1e-9) return null;
        const s1 = a0[0] ** 2 + a0[1] ** 2, s2 = b0[0] ** 2 + b0[1] ** 2, s3 = c0[0] ** 2 + c0[1] ** 2;
        const x = (s1 * (b0[1] - c0[1]) + s2 * (c0[1] - a0[1]) + s3 * (a0[1] - b0[1])) / d, y = (s1 * (c0[0] - b0[0]) + s2 * (a0[0] - c0[0]) + s3 * (b0[0] - a0[0])) / d; return [x, y]; };
      const byC = new Map();
      for (const g of F) { if (g.kind !== 'arc' || !g.p0 || !g.pm || !g.p1) continue; const c = cc(g.p0, g.pm, g.p1); if (!c) continue; const r = dist(c, g.p0); if (r < 1 || r > 400) continue;
        const k = g.layer + '|' + Math.round(c[0] / Math.max(1, r * 0.2)) + ',' + Math.round(c[1] / Math.max(1, r * 0.2)) + '|' + Math.round(r);
        // 弧的圆心角（p0→pm→p1）：拼起来要接近整圆（≥300°）才算一个孔，螺栓立面、螺纹这类零碎圆弧不算
        const an = q => Math.atan2(q[1] - c[1], q[0] - c[0]), T = 2 * Math.PI, ccw = (x, y) => ((y - x) % T + T) % T;
        const a0 = an(g.p0), am = an(g.pm), a1 = an(g.p1), sw = ccw(a0, am) <= ccw(a0, a1) ? ccw(a0, a1) : T - ccw(a0, a1);
        const o = byC.get(k) || byC.set(k, { c, r, layer: g.layer, n: 0, sw: 0 }).get(k); o.n++; o.sw += sw; }
      const uniqueCircle=centersIndex(circles);
      for (const o of byC.values()) if (o.n >= 2 && o.sw >= 300 / 180 * Math.PI)
        uniqueCircle({kind:'circle',c:o.c,r:o.r,layer:o.layer},.3*o.r,q=>Math.abs(q.r-o.r)<.2*o.r); }
    const nid = s => (s || '').replace(/[\s\-－_]/g, '').toUpperCase().replace(/([A-Z])0+(\d)/, '$1$2');
    const BID = /^[A-Z]{1,4}\s*[-－_]?\s*\d{1,3}[A-Za-z]?$/;
    const baseRe = /柱脚.*(平面|布置)|(锚栓|地脚螺栓|预埋螺栓).*(平面|布置)/;
    // 没有单独的柱脚/锚栓平面图时（柱脚编号 ZJ01… 直接标在“柱网平面布置图”上），柱网平面就当柱脚平面（v63，韶关20）
    const noBasePlan = !titles.some(t => !t.detail && baseRe.test(t.text));
    const isBasePlan = tt => tt && !tt.detail && (baseRe.test(tt.text) || noBasePlan && /柱网.*(平面|布置)/.test(tt.text));
    const planCnt = new Map(), inPlan = new Set(), frameNumber=new Map();
    for (const l of frameLabs) frameNumber.set(l,numAxF?.(l.tt,l.c));
    // 同一单体的柱脚图与屋面图可共享轴号；要求全列跨度、顺序及刚架号相符。
    // 不跨单体，不补造缺失数字，不把附加轴的分子当成主轴。
    const parallelAxes=new Map(), transverse=new Map();
    const linesByView=new Map();
    for(const lab of frameLabs){
      const a=linesByView.get(lab.tt)||[];
      a.push(lab);linesByView.set(lab.tt,a);
    }
    const span=(arr,j)=>arr.length?Math.max(...arr.map(o=>o.c[j]))-Math.min(...arr.map(o=>o.c[j])):0;
    for(const [tt,line] of linesByView){
      const dim=+(span(line,1)>span(line,0));
      if(line.length<4||span(line,dim)<5*span(line,1-dim))continue;
      transverse.set(tt,1-dim);
      const ls=line.slice().sort((a,b)=>a.c[dim]-b.c[dim]);
      const origin=ls[0].c[dim];
      const byIndex=ls.map(()=>new Set());
      for(const [z,other] of linesByView){
        if(z.bldg!==tt.bldg||line.length!==other.length||span(other,dim)<5*span(other,1-dim))continue;
        const os=other.slice().sort((a,b)=>a.c[dim]-b.c[dim]);
        if(os.some((q,i)=>Math.abs(q.c[dim]-os[0].c[dim]-ls[i].c[dim]+origin)>2000))continue;
        if(os.filter((q,i)=>nidF(q.id)===nidF(ls[i].id)).length<0.9*ls.length)continue;
        const ns=os.map(q=>frameNumber.get(q));
        if(new Set(ns.filter(Boolean)).size<0.8*ls.length)continue;
        os.forEach((q,i)=>{
          const v=ns[i], ids=frameAtAxis.get((tt.bldg||'')+'|'+v);
          if(v&&ids?.size===1&&ids.has(nidF(ls[i].id))&&ns.indexOf(v)===ns.lastIndexOf(v))byIndex[i].add(v);
        });
      }
      ls.forEach((q,i)=>{if(byIndex[i].size===1)parallelAxes.set(q,[...byIndex[i]][0]);});
    }
    // 平面柱接管刚架柱下段后，从平面自己的轴网恢复下段位置，禁止拿剩下的上段当柱脚。
    for(const l of pointLabels){
      const p=l.t.p,tt=titleOf(p);if(!tt||tt.detail||!axPos.has(tt)||isBasePlan(tt))continue;
      const axis=numAxF?.(tt,p);if(!axis)continue;
      const num=axPos.get(tt).filter(b=>b.v===axis), set=axPos.get(tt).filter(b=>/^(?:\d+\/)?[A-Z]{1,2}$/.test(b.v));
      if(!num.length||!set.length)continue;
      const j=num.length>1?+(span(num,1)>span(num,0)):+(span(set,1)>span(set,0));
      const a=set.map(b=>({v:b.v,d:Math.abs(p[j]-b.c[j])})).sort((a,b)=>a.d-b.d);
      const grid=a[0].d<=Math.max(2400,4*l.t.h)&&!a.some(z=>z.v!==a[0].v&&z.d<a[0].d+300)?a[0].v:null;
      lowerAxes.set(p.join(','),{building:tt.bldg||'',axis,grid});
    }
    const planLay = (() => { const c = new Map(); for (const t of texts) if (BID.test((t.text || '').trim()) && isBasePlan(titleOf(t.p))) c.set(t.layer, (c.get(t.layer) || 0) + 1); const a = [...c].sort((x, y) => y[1] - x[1]); return a.length && a[0][1] >= 0.6 * [...c.values()].reduce((x, y) => x + y, 0) ? a[0][0] : null; })();
    const medH = (() => { const hs = texts.filter(t => BID.test((t.text || '').trim()) && isBasePlan(titleOf(t.p))).map(t => t.h || 0).sort((a, b) => a - b); return hs.length ? hs[Math.floor(hs.length / 2)] : 0; })();
    // 工字钢型号（I10、I12a，柱脚抗剪键）不是柱脚编号
    // 柱脚编号旁边的抗剪键“-120X30”被当成了这个编号的规格（构件表里冒出一条“ZJ13 = -120X30 钢板”）：只有钢板规格的柱脚编号仍按柱脚算
    const plateOnly = id => { const es = specMap.get(id); return !!es && /^(ZJ|JZ|DJ|ZD)/i.test(id) && es.every(e => (e.spec?.kind || parseSpec(typeof e.spec === 'string' ? e.spec : e.spec?.text)?.kind) === 'PL'); };
    for (const t of texts) { const s0 = (t.text || '').trim(); if (!BID.test(s0) || /^M\s*\d{2}$/i.test(s0) || /^I\s*\d{1,2}[abc]?$/i.test(s0) || specMap.has(s0) && !plateOnly(s0) || isIdText(s0) && specMap.has(s0.replace(/\s/g, '')) && !plateOnly(s0.replace(/\s/g, ''))) continue;
      let tt = titleOf(t.p);
      // 柱脚平面中间插画的小详图会抢走半排柱脚编号：同一行（或同一列）≥4 个同类编号里有归到柱脚平面的，整排都归柱脚平面
      if (!isBasePlan(tt)) { const h0 = t.h || 300, pre0 = s0.replace(/[\d\s\-－_]+[A-Za-z]?$/, '');
        for (const ax of [1, 0]) { const row = texts.filter(u => { const w = (u.text || '').trim(); return BID.test(w) && w.replace(/[\d\s\-－_]+[A-Za-z]?$/, '') === pre0 && sheetOf(u.p) === sheetOf(t.p) && Math.abs(u.p[ax] - t.p[ax]) < 0.5 * h0 && Math.abs((u.h || 300) - h0) < 0.2 * h0; });
          if (row.length < 4) continue; const bp = row.map(u => titleOf(u.p)).find(isBasePlan); if (bp) { tt = bp; break; } } }
      if (!isBasePlan(tt)) continue;
      if (medH && t.h > 1.6 * medH) continue; // 字明显比平面里的编号大：是画在柱脚平面图框里的详图编号，不是平面里的柱脚
      // 字稍大（>1.25 倍）、又不在平面编号常用的图层上：是画在柱脚平面图框里的详图编号（ZJ01 写在 S-施工图说明层、平面里的 ZJ01 在 Z-柱编号层）
      if (medH && t.h > 1.25 * medH && planLay && t.layer !== planLay) continue;
      const k = nid(s0); const v = planCnt.get(k) || planCnt.set(k, { n: 0, title: tt.text, raw: s0, h: t.h, sheet: sheetOf(t.p) }).get(k); v.n++; inPlan.add(t);
      let axis=numAxF?.(tt,t.p);
      const fi=frameAtAxis.get((tt.bldg||'')+'|'+axis);
      let frame=fi?.size===1?[...fi][0]:null;
      const letters=(axPos.get(tt)||[]).filter(o=>/^(?:\d+\/)?[A-Z]{1,2}$/.test(o.v));
      const numbers=(axPos.get(tt)||[]).filter(o=>/^\d+$/.test(o.v));
      const spread=(arr,j)=>Math.max(...arr.map(o=>o.c[j]))-Math.min(...arr.map(o=>o.c[j]));
      const end=numbers.filter(z=>z.v===axis);
      let j=end.length>1 ? +(spread(end,1)>spread(end,0)) : +(spread(numbers,0)>spread(numbers,1));
      // 柱脚平面本身就标了成排刚架号时，优先使用它。附加轴的分子数字可能污染另一方向的轴号。
      const line=frameLabs.filter(l=>l.tt===tt);
      let direct=false;
      if(line.length>=4){
        const dim=+(spread(line,1)>spread(line,0));
        if(spread(line,dim)>5*Math.max(1,spread(line,1-dim))){
          const q=line.map(l=>({l,d:Math.abs(l.c[dim]-t.p[dim])})).sort((a,b)=>a.d-b.d);
          if(q[0].d<=Math.max(2500,4*t.h)&&q[1].d-q[0].d>=500){
            j=1-dim;direct=true;
            const prev=frame;frame=nidF(q[0].l.id);
            if(prev!==frame || line.filter(l=>Math.abs(l.c[dim]-q[0].l.c[dim])>800 &&
               frameNumber.get(l)===axis).length>0)axis=null;
          }
        }
      }
      // 同一行的分子错分方向时，按成排的刚架标号或成对的数字轴泡定方向。
      if(transverse.has(tt))j=transverse.get(tt);
      else {
        const votes=[0,0];
        for(const z of numbers)for(const y of numbers)if(y!==z && z.v===y.v){
          const dx=Math.abs(z.c[0]-y.c[0]),dy=Math.abs(z.c[1]-y.c[1]);
          if(dx>10000&&dy<400)votes[0]++;
          if(dy>10000&&dx<400)votes[1]++;
        }
        if(Math.max(...votes)>=6&&Math.max(...votes)>3*Math.min(...votes))j=+(votes[1]>votes[0]);
      }
      if(transverse.has(tt)){
        const q=line.map(l=>({l,d:Math.abs(l.c[1-j]-t.p[1-j])})).sort((a,b)=>a.d-b.d);
        if(q[0].d<=Math.max(3000,4*t.h)&&q[1].d-q[0].d>=600&&parallelAxes.has(q[0].l)){
          axis=parallelAxes.get(q[0].l);frame=nidF(q[0].l.id);direct=true;
        }
      }
      const rank=letters.map(b=>({letter:b.v,d:Math.abs(t.p[j]-b.c[j])})).sort((a,b)=>a.d-b.d);
      const grid=rank[0]?.d<=Math.max(2400,4*t.h)&&!rank.some(u=>u.letter!==rank[0].letter && u.d<rank[0].d+200)?rank[0].letter:null;
      (v.locations??=[]).push({axis,frame,grid,direct,p:t.p.map(Math.round),plan:tt.p.join(','),building:tt.bldg||'',
        cross:Math.round(t.p[j]),gridAt:grid?Math.round(rank[0]&&letters.find(b=>b.v===grid&&Math.abs(t.p[j]-b.c[j])===rank[0].d).c[j]):null});
    }
    // 详图编号：同名、不在柱脚平面里、字最大的那个
    const caps = [];
    for (const [k, v] of planCnt) { if (labels.some(l => nid(l.id) === k && !plateOnly(l.id)) || estNoSpec.has(v.raw)) continue;
      // 同一编号在立面/支撑图里也标了（如柱间支撑 ZC1 也画在柱脚平面上）：是构件，不是柱脚
      if (texts.filter(t => nid((t.text || '').trim()) === k && /立面|支撑/.test(titleOf(t.p)?.text || '')).length >= 2) continue; const c = texts.filter(t => (nid((t.text || '').trim()) === k || nid(((t.text || '').trim().match(/^([^(（]+)[(（][^)）]+[)）]$/) || [])[1]) === k) && !inPlan.has(t) && Math.abs(Math.sin(t.rot || 0)) < 0.1).sort((a, b) => b.h - a.h)[0]; /* 详图编号：平面里已数过的那些编号以外、字最大的那个（详图常画在柱脚平面图框里，不能按图名排除） */ if (c) caps.push({ k, v, t: c }); }
    if (caps.length) {
      const asg = new Map(caps.map(c => [c, []]));
      for (const g of circles) { if (/AXIS|轴|DIM|标注|TEXT|文字|引线|LEAD/i.test(g.layer) || /AXIS|轴号/i.test(g.blk || '')) continue;
        let best = null, bd = Infinity;
        for (const c of caps) { const h = c.t.h, dx = g.c[0] - c.t.p[0], dy = g.c[1] - c.t.p[1]; if (Math.abs(dx) > 18 * h || dy < -2 * h || dy > 30 * h || sheetOf(g.c) !== sheetOf(c.t.p)) continue;
          const dd = Math.abs(dx) + 0.5 * Math.max(0, dy); if (dd < bd) { bd = dd; best = c; } }
        if (best) asg.get(best).push(g); }
      // 一个柱脚详图里的一组锚栓孔要整组归同一个详图：详图编号常写在底板图的右下角，离编号远的那一列孔会超出上面的搜索范围
      //   （43号 ZJ20 六个孔只数到两个）。同图层、同半径、彼此挨着（间距不超过常见最小孔距的 1.8 倍）的孔连成一组，整组配给一个详图编号
      { const owner = new Map(); for (const [c, arr] of asg) for (const g of arr) owner.set(g, c);
        const vsF = segs.filter(q => q.L > 300 && Math.abs(q.a[0] - q.b[0]) < 0.002 * q.L).map(q => ({ x: (q.a[0] + q.b[0]) / 2, y0: Math.min(q.a[1], q.b[1]), y1: Math.max(q.a[1], q.b[1]) }));
        const capH = Math.min(...caps.map(c => c.t.h)), footCap = texts.filter(t => t.h >= 0.8 * capH && /^[A-Z]{1,4}[-－]?\d{1,3}[a-zA-Z]?(?:\s*[(（].*)?$/.test((t.text || '').trim())); // 详图图名（含柱脚平面上没标到的）
        const groups = [], byK = new Map(); for (const g of circles) { if (/AXIS|轴|DIM|标注|TEXT|文字|引线|LEAD/i.test(g.layer) || /AXIS|轴号/i.test(g.blk || '')) continue; const k = g.layer + '|' + Math.round(g.r); (byK.get(k) || byK.set(k, []).get(k)).push(g); }
        for (const arr of byK.values()) { if (arr.length < 2) continue; const cell = 25 * arr[0].r, gm = new Map(), key = g => Math.floor(g.c[0] / cell) + ',' + Math.floor(g.c[1] / cell);
          arr.forEach((g, i) => { const k = key(g); (gm.get(k) || gm.set(k, []).get(k)).push(i); });
          const near = i => { const g = arr[i], [gx, gy] = key(g).split(',').map(Number), out = []; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const j of gm.get((gx + u) + ',' + (gy + v)) || []) if (j !== i) out.push(j); return out; };
          const nn = arr.map((g, i) => Math.min(Infinity, ...near(i).map(j => dist(g.c, arr[j].c)))).filter(isFinite).sort((a, b) => a - b); if (!nn.length) continue;
          const lim = Math.min(1.8 * nn[Math.floor(nn.length / 4)], cell), par = arr.map((_, i) => i), fd = i => par[i] === i ? i : (par[i] = fd(par[i]));
          arr.forEach((g, i) => { for (const j of near(i)) if (dist(g.c, arr[j].c) <= lim) par[fd(i)] = fd(j); });
          const cl = new Map(); arr.forEach((g, i) => { const r = fd(i); (cl.get(r) || cl.set(r, []).get(r)).push(g); });
          // 一块底板上下两排孔离得远（柱截面高），或双肢柱上下两块底板：左右边的孔上下对齐、中间没有别的图名，就是同一个详图的孔
          const ex = m => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const g of m) { x0 = Math.min(x0, g.c[0]); x1 = Math.max(x1, g.c[0]); y0 = Math.min(y0, g.c[1]); y1 = Math.max(y1, g.c[1]); } return { m, x0, x1, y0, y1, r: m[0].r }; };
          const bx = [...cl.values()].map(ex).sort((p, q) => p.y0 - q.y0);
          for (let i = 0; i < bx.length; i++) { const P = bx[i]; if (!P || P.m.length < 2 || !(P.x1 - P.x0 > 2 * P.r)) continue;
            for (let j = i + 1; j < bx.length; j++) { const Q = bx[j]; if (!Q || Q.m.length < 2 || P.m.length + Q.m.length > 64) continue; const w = P.x1 - P.x0, gap = Q.y0 - P.y1;
              if (gap <= 0 || gap > 4 * w || Math.abs(P.x0 - Q.x0) > 0.4 * P.r || Math.abs(P.x1 - Q.x1) > 0.4 * P.r || sheetOf(P.m[0].c) !== sheetOf(Q.m[0].c)) continue;
              const capIn = m => footCap.some(t => t.p[1] > P.y1 - P.r && t.p[1] < Q.y0 + P.r && t.p[0] > P.x0 - (m + 3) * t.h && t.p[0] < P.x1 + m * t.h); if (capIn(4)) continue;
              // 图名写在底板图旁边、高度正好在两排孔之间的：两侧有通长的板边线把两排孔连在一起，才算同一块底板
              const edge = s => vsF.some(v => (s < 0 ? v.x < P.x0 && v.x > P.x0 - 14 * P.r : v.x > P.x1 && v.x < P.x1 + 14 * P.r) && v.y0 <= P.y1 && v.y1 >= Q.y0); if (capIn(16) && !(edge(-1) && edge(1))) continue;
              bx[i] = ex([...P.m, ...Q.m]); bx[j] = null; i--; break; } }
          for (const P of bx) { if (!P || P.m.length < 4) continue; bx.forEach((Q, j) => { if (Q && Q !== P && Q.m.length < P.m.length && Q.x0 >= P.x0 - 0.4 * P.r && Q.x1 <= P.x1 + 0.4 * P.r && Q.y0 >= P.y0 && Q.y1 <= P.y1) { P.m.push(...Q.m); bx[j] = null; } }); }
          for (const P of bx) if (P && P.m.length >= 2 && P.m.length <= 64) groups.push(P.m); }
        // 一组孔配一个详图编号：所有（组, 编号）按组中心到编号的距离从近到远，一对一地配（编号要在组的下方或旁边、同一张图纸）。
        //   原来逐个孔找最近的编号，相邻两个详图挨得近时，一个详图的孔会被分到两个编号上
        const pairs = []; for (const m of groups) { const cx = m.reduce((a, g) => a + g.c[0], 0) / m.length, cy = m.reduce((a, g) => a + g.c[1], 0) / m.length, yb = Math.min(...m.map(g => g.c[1])), yt = Math.max(...m.map(g => g.c[1]));
          for (const c of caps) { const h = c.t.h, dx = cx - c.t.p[0], dy = yb - c.t.p[1]; /* 图名也有写在底板图旁边、和底板一样高的 */ if (Math.abs(dx) > 30 * h || yt - c.t.p[1] < -2 * h || dy > 30 * h || sheetOf([cx, cy]) !== sheetOf(c.t.p)) continue;
            // 只配有孔已经归到这个编号的组（说明组在编号的搜索范围里），避免把别处的螺栓组配过来
            if (!m.some(g => owner.get(g) === c) && !caps.every(c2 => !m.some(g => owner.get(g) === c2))) continue; pairs.push({ m, c, d: Math.hypot(dx, c.t.p[1] > yb && c.t.p[1] < yt ? 0 : (cy + yb) / 2 - c.t.p[1]) }); } }
        pairs.sort((a, b) => a.d - b.d); const usedM = new Set(), usedC = new Set();
        for (const { m, c } of pairs) { if (usedM.has(m) || usedC.has(c)) continue; usedM.add(m); usedC.add(c);
          for (const g of m) { const o = owner.get(g); if (o === c) continue; if (o) { const a = asg.get(o), ix = a.indexOf(g); if (ix >= 0) a.splice(ix, 1); } asg.get(c).push(g); owner.set(g, c); } } }
      // 锚栓位置的十字中心线（两根等长、互相垂直、中点重合的短线）：有的详图锚栓只画十字、不画圆，按十字数孔
      const crossC = (() => { const sh = segs.filter(q => q.L > 50 && q.L < 1500), cell = 500, gm = new Map(), out = [], uniqueCenter=centersIndex(out);
        for (const q of sh) { const m = [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2], k = Math.round(m[0] / cell) + ',' + Math.round(m[1] / cell); (gm.get(k) || gm.set(k, []).get(k)).push({ q, m }); }
        for (const [k0, arr0] of gm) { const [gx, gy] = k0.split(',').map(Number), arr = []; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) arr.push(...(gm.get((gx + u) + ',' + (gy + v)) || []));
          for (const A of arr0) for (const B of arr) { if (A === B) continue;
          if (dist(A.m, B.m) > 0.25 * Math.min(A.q.L, B.q.L) || A.q.L / B.q.L < 0.5 || A.q.L / B.q.L > 2) continue;
          const da = [A.q.b[0] - A.q.a[0], A.q.b[1] - A.q.a[1]], db = [B.q.b[0] - B.q.a[0], B.q.b[1] - B.q.a[1]]; if (Math.abs(da[0] * db[0] + da[1] * db[1]) / (A.q.L * B.q.L) > 0.05) continue;
          uniqueCenter({c:A.m,L:A.q.L},.2*A.q.L); } }
        return out; })();
      const asgX = new Map(caps.map(c => [c, []]));
      for (const x of crossC) { let best = null, bd = Infinity;
        for (const c of caps) { const h = c.t.h, dx = x.c[0] - c.t.p[0], dy = x.c[1] - c.t.p[1]; if (x.L < 0.05 * h || x.L > 1.0 * h || Math.abs(dx) > 18 * h || dy < -2 * h || dy > 30 * h || sheetOf(x.c) !== sheetOf(c.t.p)) continue;
          const dd = Math.abs(dx) + 0.5 * Math.max(0, dy); if (dd < bd) { bd = dd; best = c; } }
        if (best) asgX.get(best).push(x); }
      const MTX = anchorRE;
      // 独立引注“Mxx”常贴在孔径旁，距离可以跨数行。先归到最近下方的柱脚图名，避免串到相邻详图。
      const localBolt = new Map(), boltTags = texts.filter(t => /^\s*(?:\d{1,2}\s*[-×xX*]?\s*)?M\s*\d{2}\s*$/.test(t.text||''));
      for (const t of boltTags) {
        const d = Number(/M\s*(\d{2})/.exec(t.text)[1]);
        const rank = caps.filter(c => {
          const u=c.t, dy=t.p[1]-u.p[1];
          return sheetOf(t.p)===sheetOf(u.p) && Math.abs(t.p[0]-u.p[0])<13*u.h && dy>=-0.8*u.h && dy<20*u.h;
        }).map(c=>({c,r:Math.hypot((t.p[0]-c.t.p[0])/c.t.h,(t.p[1]-c.t.p[1])/c.t.h)})).sort((a,b)=>a.r-b.r);
        if (!rank.length || (rank[1] && rank[1].r-rank[0].r<0.7)) continue;
        const c=rank[0].c;
        const hole=texts.find(u=>{
          const m=/孔\s*[dDΦφ]?\s*0?\s*[=＝]?\s*(\d{2})(?!\d)/.exec(u.text||'');
          return m && +m[1]>d && +m[1]<=d+12 && sheetOf(u.p)===sheetOf(t.p) &&
            Math.abs(u.p[0]-c.t.p[0])<=12*c.t.h && u.p[1]>=c.t.p[1]-.8*c.t.h &&
            u.p[1]<=c.t.p[1]+20*c.t.h && Math.abs(u.p[1]-t.p[1])<6*c.t.h &&
            !caps.some(q=>q!==c&&sheetOf(q.t.p)===sheetOf(u.p)&&u.p[1]>=q.t.p[1]-.8*q.t.h&&
              dist(u.p,q.t.p)/q.t.h+.2<dist(u.p,c.t.p)/c.t.h);
        });
        if (hole) (localBolt.get(c)||localBolt.set(c,[]).get(c)).push({t,d,hole});
      }
      const footJobs = [];
      for (const c of caps) { const cs = asg.get(c); const grp = new Map();
        for (const g of cs) { const key = g.layer + '|' + (g.r > 33 ? 'L' : Math.round(g.r)); /* 小圆按半径（mm）分组；大圆（孔、垫板同心画两圈）同层归一组，同心的只留一个 */ const arr = grp.get(key) || grp.set(key, []).get(key);
          if (!arr.some(q => dist(q.c, g.c) < Math.max(5, 0.3 * g.r))) arr.push(g); }
        const pref = l => /螺栓|锚栓|BOLT|ANCHOR|孔|HOLE/i.test(l) ? 1 : 0;
        // 柱脚平面里的锚栓小符号（半径不到编号字高的 4%）混进来时：同一详图里有正常大小的孔组（≥10% 字高），用正常的那组（广州2 ZJ06：12 个小符号 vs 8 个孔）
        const gs0 = [...grp.values()].filter(a => a.length >= 2), bigG = gs0.some(a => a[0].r >= 0.1 * c.t.h);
        let top = gs0.filter(a => !(bigG && a[0].r < 0.04 * c.t.h)).sort((a, b) => pref(b[0].layer) - pref(a[0].layer) || b.length - a.length)[0];
        // 同一个详图里十字（锚栓中心线）≥2 个：没画圆时按十字数孔；画了圆、但圆不在螺栓图层上，且十字比圆少（多出来的圆是抗剪键、
        //   垫板这类别的圆）、十字个数是双数时，也按十字。十字比圆还多的，多半是别的中心线（柱、加劲肋），不用
        const xs = asgX.get(c) || []; if (xs.length >= 2 && (!top || (!pref(top[0].layer) && xs.length < top.length && xs.length % 2 === 0))) top = xs.map(x => ({ c: x.c, r: x.L / 2, layer: top ? top[0].layer : '十字中心线' }));
        if (!top) continue;
        const cx = top.reduce((s, g) => s + g.c[0], 0) / top.length, cy = top.reduce((s, g) => s + g.c[1], 0) / top.length, h = c.t.h;
        const explicit = texts.filter(t => MTX.test(t.text || '') && sheetOf(t.p) === sheetOf(c.t.p) && Math.abs(t.p[0] - c.t.p[0]) < 18 * h && t.p[1] - c.t.p[1] > -2 * h && t.p[1] - c.t.p[1] < 30 * h)
          .filter(t=>!caps.some(u=>u!==c && sheetOf(u.t.p)===sheetOf(c.t.p) && t.p[1]>=u.t.p[1]-u.t.h && dist(t.p,u.t.p)<dist(t.p,c.t.p)))
          .sort((a, b) => dist(a.p, [cx, cy]) - dist(b.p, [cx, cy]));
        // 旁边单独画的锚栓示意图，图名写成“M36锚栓-Q355”：不是这个柱脚的标注；柱脚自己写了“M24锚栓”的，示意图的图名不参与比对
        if (explicit.length > 1) { const lgd = t => /锚栓\s*[-—–]\s*Q\d{3}/.test(t.text || ''), own = explicit.filter(t => !lgd(t)); if (own.length && own.length < explicit.length) explicit.splice(0, explicit.length, ...own); }
        const nearB=localBolt.get(c)||[], diaSet=new Set(nearB.map(v=>v.d));
        for(const t of explicit){const z=MTX.exec(t.text); if(z) diaSet.add(+(z[1]||z[2]||z[3]));}
        const conflict=diaSet.size>1;
        if(conflict) audit.issue('同一柱脚有多个锚栓直径',c.t,c.v.raw,'M'+[...diaSet].join(' / M')+'，暂不定径。');
        const mt=conflict?null:explicit[0], mt2=conflict?null:nearB[0]?.t;
        const m = mt ? MTX.exec(mt.text) : mt2 ? [null, /M\s*(\d{2})/.exec(mt2.text)[1]] : null;
        // 详图里没写锚栓直径、只写了“垫板孔d=35”：按孔径反推（孔径比锚栓大 1~6mm，取最接近的常用规格 M33）
        let mh = null; if (!m && !conflict) { const ht = texts.filter(t => /垫板.{0,4}孔\s*d\s*0?\s*[=＝]\s*\d{2}/i.test(t.text || '') && sheetOf(t.p) === sheetOf(c.t.p) && Math.abs(t.p[0] - c.t.p[0]) < 18 * h && t.p[1] - c.t.p[1] > -2 * h && t.p[1] - c.t.p[1] < 30 * h)
            .sort((a, b) => dist(a.p, [cx, cy]) - dist(b.p, [cx, cy]))[0];
          if (ht) { const hd = +/孔\s*d\s*0?\s*[=＝]\s*(\d{2}(?:\.\d)?)/i.exec(ht.text)[1]; const ds = [20, 22, 24, 27, 30, 33, 36, 39, 42, 45, 48, 52, 56, 60, 64].filter(d0 => hd - d0 >= 1 && hd - d0 <= 6).sort((a, b) => (hd - a) - (hd - b));
            if (ds.length) mh = { d: ds[0], text: ht.text.trim() + `（按孔径推 M${ds[0]}）` }; } }
        const mismatch=boltMismatch(mt?.text,top.length);
        if(mismatch)audit.issue('锚栓文字与孔数不符',mt,c.v.raw,mismatch);
        if(!m&&!mh)audit.issue('柱脚孔未定直径',c.t,c.v.raw,'发现 '+top.length+' 孔。按其他柱脚估算或未计时均须核对。');
        footJobs.push({ c, top, cx, cy });
        // 说明里写了个数（“地脚螺栓4M24”“锚栓 8-M36”）：按写的个数，不按画的圆/十字数（压板方框、垫板圈常被多数）
        const nW = mt && /(?:锚栓|地脚螺栓)\s*(\d{1,2})\s*[-×xX*]?\s*M\s*\d{2}/.exec(mt.text || ''), nHole = nW && +nW[1] >= 2 ? +nW[1] : top.length;
        if (!anchorsGiven) baseAnchors.push({ id: c.v.raw, k: c.k, cap: [Math.round(c.t.p[0]), Math.round(c.t.p[1]), Math.round(c.t.h)], bases: c.v.n, holes: nHole, ...(nHole !== top.length ? { holesDrawn: top.length } : {}), d: m ? +(m[1] || m[2] || m[3]) : mh ? mh.d : null, dText: mt?.text || mt2?.text || mh?.text || '', diameterConflict:conflict,
          diameterFrom:mt?'锚栓文字':mt2?'引注与'+nearB[0].hole.text:mh?'孔径反推':'未定', diameterPos:(mt||mt2)?.p,
          detailCenter:[Math.round(cx),Math.round(cy)], title: c.v.title, detail: c.t.text, layer: top[0].layer }); }
      // 柱脚详图逐块量：同一张图上挨着的几个柱脚详图，文字、尺寸按离哪组锚栓孔近归哪个详图（不串到隔壁）
      for (const j of footJobs) { const { c, top } = j, others = footJobs.filter(o => o !== j && sheetOf([o.cx, o.cy]) === sheetOf([j.cx, j.cy])).map(o => [o.cx, o.cy]);
        try { const ft = measureFoot({ F, holes: top, cap: { id: c.v.raw, h: c.t.h }, dims: dimsK, sheetOf, others }); baseFeet.push({ ...ft, k: c.k, scale: ft.k, locations:c.v.locations, bases: c.v.n, title: c.v.title, detail: c.t.text, cap: [Math.round(c.t.p[0]), Math.round(c.t.p[1]), Math.round(c.t.h)] }); }
        catch (e) { baseFeet.push({ id: c.v.raw, k: c.k, bases: c.v.n, plates: [], miss: ['详图读取出错：' + (e.message || e)], notes: [], kg: 0 }); } }
      // 详图编号下面（或后面）括号里写的另一个编号，如“ZJ18”下面一行“(ZJ19)”、“ZJ18(ZJ19)”：ZJ19 没有自己的详图，用 ZJ18 的详图（孔数、规格都一样）
      { const hasOwn = new Set(caps.filter(c => baseAnchors.some(b => b.k === c.k) || baseFeet.some(f => f.k === c.k)).map(c => c.k)); // 详图编号找到了但没读出孔（同一张详图写了两个编号，孔都归了上面那个）的，也走下面的共用详图规则
        for (const [k, v] of planCnt) { if (hasOwn.has(k) || labels.some(l => nid(l.id) === k) || estNoSpec.has(v.raw)) continue;
          const re = new RegExp('[（(]\\s*' + v.raw.replace(/[-－_]/g, '[-－_]?').replace(/\s+/g, '\\s*') + '\\s*[)）]');
          // 也认不带括号、单独一行写在详图编号正下方的“ZJ-6”（“ZJ-2”下面一行“ZJ-6”= 两种柱脚共用这张详图）
          const reBare = new RegExp('^\\s*' + v.raw.replace(/[-－_]/g, '[-－_]?').replace(/\s+/g, '\\s*') + '\\s*$');
          // “ZJ01(01a)”：括号里省掉了前缀，说的是 ZJ01a 也用这张详图
          const mS = /^([A-Z]+)[-－_]?(\d+[a-z]?)$/i.exec(v.raw.replace(/\s/g, '')), reShort = mS && new RegExp('^' + mS[1] + '[-－_]?\\d+[a-z]?[(（](?:[^)）]*[,，、/])?' + mS[2] + '(?:[,，、/][^)）]*)?[)）]', 'i');
          for (const t of texts) { if (inPlan.has(t)) continue; const paren = re.test(t.text || ''), own = !paren && reShort && reShort.test((t.text || '').replace(/\s/g, '')); if (!paren && !own && !reBare.test(t.text || '')) continue; const h = t.h || 300;
            const src = own ? (anchorsGiven ? baseFeet.filter(f => f.cap) : baseAnchors).find(b => Math.abs(b.cap[0] - t.p[0]) < 5 && Math.abs(b.cap[1] - t.p[1]) < 5) : (anchorsGiven ? baseFeet.filter(f => f.cap) : baseAnchors).filter(b => sheetOf(b.cap) === sheetOf(t.p) && Math.abs(b.cap[0] - t.p[0]) < (paren ? 4 : 1.5) * Math.max(h, b.cap[2]) && b.cap[1] - t.p[1] > (paren ? -0.3 : 0.3) * h && b.cap[1] - t.p[1] < 3 * Math.max(h, b.cap[2]) && (paren || Math.abs(h - b.cap[2]) < 0.3 * b.cap[2]))
              .sort((a, b) => Math.hypot(a.cap[0] - t.p[0], a.cap[1] - t.p[1]) - Math.hypot(b.cap[0] - t.p[0], b.cap[1] - t.p[1]))[0];
            if (!src) continue;
            if (!anchorsGiven) baseAnchors.push({ ...src, id: v.raw, k, bases: v.n, title: v.title, detail: src.detail + '（' + t.text.trim() + '）', alias: src.id });
            const sf = baseFeet.find(f => f.id === src.id); if (sf) baseFeet.push({ ...sf, id: v.raw, k, locations:v.locations, bases: v.n, title: v.title, alias: src.id }); hasOwn.add(k); break; } } }
      // 锚栓长度：“M24锚栓-Q235”这类锚栓示意图上，竖向首尾相接的一串标注（嵌套在里面的小标注不算）相加，再加底部横向的弯钩标注
      const anchorLen = d => { const cands = texts.filter(t => new RegExp('^\\s*M\\s*' + d + '\\s*锚栓').test(t.text || '')).sort((a, b) => b.h - a.h); // 示意图的图名字大，详图里的引出说明字小：先看字大的
        let best = null;
        for (const t of cands) { const h = t.h, near = dimsK.filter(q => q.a && q.b && q.val > 0 && Math.abs(q.p[0] - t.p[0]) < 8 * h && q.p[1] - t.p[1] > -2 * h && q.p[1] - t.p[1] < 16 * h);
          const vs = near.filter(q => q.ori === 'v').map(q => ({ q, y0: Math.min(q.a[1], q.b[1]), y1: Math.max(q.a[1], q.b[1]), x: (q.a[0] + q.b[0]) / 2 })); if (vs.length < 2) continue;
          vs.sort((a, b) => (b.y1 - b.y0) - (a.y1 - a.y0)); const chain = [];
          for (const v of vs) { if (chain.some(c0 => v.y0 >= c0.y0 - 1 && v.y1 <= c0.y1 + 1)) continue; if (chain.length && Math.abs(v.x - chain[0].x) > 3 * h) continue; chain.push(v); }
          chain.sort((a, b) => a.y0 - b.y0); let ok = chain.length >= 2; for (let i = 1; i < chain.length; i++) if (chain[i].y0 - chain[i - 1].y1 > 0.5 * h) ok = false; if (!ok) continue;
          // 只看这个示意图自己的标注：并排画几个锚栓示意图（M42、M45…）时，范围到和隔壁示意图图名的一半为止，不串到隔壁
          const sib = texts.filter(u => u !== t && /^\s*M\s*\d{2}\s*锚栓/.test(u.text || '') && Math.abs(u.p[1] - t.p[1]) < 2 * h && Math.abs((u.h || 0) - h) < 0.3 * h).map(u => Math.abs(u.p[0] - t.p[0])).filter(x => x > h);
          const half = Math.min(8 * h, ...sib.map(x => x / 2)), mx = q => (q.a[0] + q.b[0]) / 2, own = q => Math.abs(mx(q) - t.p[0]) < half;
          const yb = chain[0].y0, cxC = t.p[0], botH = near.filter(q => q.ori === 'h' && Math.abs((q.a[1] + q.b[1]) / 2 - yb) < 0.6 * h && own(q));
          // 底板型锚栓（锚杆下端焊一块锚板）：写法——示意图里写“塞焊/锚板/锚固板”；图示——底部横向标注左右对称两段（70+70）、外加一道很小的竖向板厚标注。
          //   两路有一路成立就按底板型：底部横向标注是锚板宽，不是弯钩，不加进锚杆长度；锚板（宽×宽×板厚）另算，和锚栓归同一分项
          const plTxt = texts.some(u => /塞焊|锚板|锚固板|锚栓底板/.test(u.text || '') && Math.abs(u.p[0] - cxC) < half && u.p[1] - t.p[1] > -2 * h && u.p[1] - t.p[1] < 16 * h);
          const hv = botH.map(q => Math.round(q.val)), sym = hv.length === 2 && hv[0] === hv[1];
          const tq = near.filter(q => q.ori === 'v' && q.val > 4 && q.val <= 0.8 * d && Math.abs(Math.min(q.a[1], q.b[1]) - yb) < 0.6 * h && own(q)).map(q => Math.round(q.val))[0];
          const plate = plTxt || (sym && tq) ? { w: hv.length ? hv.reduce((a, b) => a + b, 0) : null, t: tq || null, by: [plTxt ? '写了塞焊/锚板' : '', sym && tq ? `底部对称标注 ${hv.join('+')}、板厚 ${tq}` : ''].filter(Boolean).join('，') } : null;
          const hook = plate ? 0 : Math.max(0, ...botH.map(q => q.val));
          const L = chain.reduce((s2, v) => s2 + v.q.val, 0) + hook; if (L < 20 * d || L > 80 * d) continue; // 锚栓长度一般 25d 以上：太短的是底板尺寸，不是锚栓
          best = { L: Math.round(L), n: chain.length, plate, why: `「${t.text.trim()}」示意图：${chain.map(v => Math.round(v.q.val)).join('+')}${hook ? '+弯钩' + Math.round(hook) : ''}${plate ? `；下端带锚板（${plate.by}）${plate.w && plate.t ? `，锚板 -${plate.t}x${plate.w}x${plate.w}` : ''}` : ''}` }; break; }
        return best; };
      for (const a of baseAnchors) if (a.d) { const r = anchorLen(a.d); if (r) { a.L = r.L; a.Lwhy = r.why; if (r.plate) a.plate = r.plate; } }
    }
  }
  // 图中提到、但通常没有逐根编号的构件：提示用户另算（不自动计入）
  const MENTION = [['女儿墙柱', /女儿墙柱/], ['钢梯/楼梯', /钢梯|钢楼梯|楼梯间详图|楼梯详图|梯梁/], ['折件/拉条连接件', /折件/]];
  const mentions = [];
  for (const [name, re] of MENTION) { const hit = texts.filter(t => re.test(t.text || '')); if (hit.length) { const tt = hit.map(t => titleOf(t.p)).find(Boolean); mentions.push({ name, n: hit.length, sample: hit[0].text.slice(0, 40), title: tt?.text || '' }); } }
  // 女儿墙柱：规格取“女儿墙柱（HW250X250）”括号里的；女儿墙顶标高取“女儿墙顶标高”旁的标高数字；根数按柱平面图周边一圈的柱数
  const parapet = (() => {
    const st = texts.find(t => /女儿墙柱\s*[（(]\s*[A-Za-z]/.test(t.text || '')); const spec = st ? (st.text.match(/[（(]\s*([^）)]+)[）)]/) || [])[1] : null;
    const tops = []; for (const t of texts.filter(t => /女儿墙顶/.test(t.text || ''))) { const n = texts.filter(u => /^\s*-?\d+\.\d{2,3}\s*$/.test(u.text || '') && Math.hypot(u.p[0] - t.p[0], u.p[1] - t.p[1]) < 4 * Math.max(t.h, u.h)).sort((a, b) => Math.hypot(a.p[0] - t.p[0], a.p[1] - t.p[1]) - Math.hypot(b.p[0] - t.p[0], b.p[1] - t.p[1]))[0]; if (n) tops.push(parseFloat(n.text)); }
    const cnt = new Map(); for (const v of tops) cnt.set(v, (cnt.get(v) || 0) + 1); const top = [...cnt].sort((a, b) => b[1] - a[1])[0]?.[0];
    let perim = 0; const byT = new Map();
    for (const l of unmatched.filter(l => l.colPlan)) { const tt = titleOf(l.t.p); if (!tt || /柱脚|锚栓|地脚螺栓|预埋螺栓/.test(tt.text)) continue; (byT.get(tt) || byT.set(tt, []).get(tt)).push(l.c); }
    for (const [, ps] of byT) { const xs = ps.map(p => p[0]), ys = ps.map(p => p[1]); const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); const tol = 0.04 * Math.max(x1 - x0, y1 - y0);
      const n = ps.filter(p => p[0] - x0 < tol || x1 - p[0] < tol || p[1] - y0 < tol || y1 - p[1] < tol).length; if (n > perim) perim = n; }
    return { spec, top, perim };
  })();
  const tread = (() => { const t = texts.find(t => /踏步.*?(\d+(?:\.\d+)?)\s*mm.*(花纹|钢板)/.test(t.text || '')); return t ? +t.text.match(/(\d+(?:\.\d+)?)\s*mm/)[1] : null; })();
  // 楼梯花纹钢板（梯段 + 平台）：图上写了“花纹钢板”时，按楼梯平面图里的尺寸估面积（推算项）
  //   同一部楼梯的各层平面（“LT1 一层平面图”“LT1 二层平面图”、“室外钢梯 二~四层平面图”）按图名去掉“几层平面图”归为一部；
  //   梯段：“270x18=<>”这类踏步尺寸 = 一跑的水平长；梯段宽 = 和它垂直的那道尺寸线上 600~2000 的分段；
  //         梯段是花纹钢板（踏面 + 踢面折成一块）：每跑 =（水平长 + 一跑高）× 梯段宽；一跑高 = 楼梯平面里相邻标高之差；
  //   跑数 =（最高标高 − 最低标高）÷ 一跑高（没有标高时按平面里画的跑数）；
  //   平台：同一道尺寸线上紧挨梯段两头的分段（800~4000）是平台进深，两头各取大的再平均；平台宽 = 梯段宽那道尺寸线的总长；每跑落到一个平台
  const rowWords = a => { const t = texts.find(u => u.p === a.p); if (!t) return (a.name || '') + (a.remark || ''); const c = textCenter(t)[1]; // 表格同一行（往右 45 个字高以内）的文字
    return (a.name || '') + (a.remark || '') + texts.filter(u => u !== t && Math.abs(textCenter(u)[1] - c) < 0.75 * Math.max(t.h, u.h) && u.p[0] > t.p[0] && u.p[0] - t.p[0] < 45 * t.h).map(u => u.text).join(' '); };
  // 通用楼梯（“楼梯通用 一层结构平面图”这种只画一部、图名没写几部的）在厂房里有几部：柱脚/柱平面里写着“梯柱”的说明（“梯柱柱底轴力…”“未注明梯柱余同”）
  //   旁边那个柱脚编号（ZJ-13）在这张平面里出现几次、和它同样大小的柱截面小方框有几个（“余同”），取多的 → 全楼梯柱根数
  const stairCols = (() => { let best = null;
    for (const t of texts) { if (!/梯柱/.test(t.text || '')) continue; const tt = titleOf(t.p); if (!tt || tt.detail || /梯/.test(tt.text) || !/平面|布置/.test(tt.text)) continue; const h = t.h || 300;
      const ids = texts.filter(u => u !== t && titleOf(u.p) === tt && /^[A-Z]{1,3}-?\d{1,3}$/.test((u.text || '').trim()) && dist(u.p, t.p) < 4 * h).sort((a, b) => dist(a.p, t.p) - dist(b.p, t.p)); if (!ids.length) continue;
      const id = ids[0].text.trim(), labs = texts.filter(u => (u.text || '').trim() === id && titleOf(u.p) === tt);
      // 编号旁边最近的柱截面小方框的大小；同一张平面里同样大小的方框都数上（“未注明梯柱余同”）
      const sq = []; for (const g of lines) { if (!/柱|COL/i.test(g.layer || '') || !g.closed || (g.pts || []).length !== 4) continue; const xs = g.pts.map(q => q[0]), ys = g.pts.map(q => q[1]), w = Math.max(...xs) - Math.min(...xs), hh = Math.max(...ys) - Math.min(...ys);
        if (w < 80 || w > 600 || Math.abs(w - hh) > 5) continue; const c = [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2]; if (titleOf(c) !== tt) continue; sq.push({ c, w }); }
      const near = sq.filter(q => dist(q.c, ids[0].p) < 6 * h).sort((a, b) => dist(a.c, ids[0].p) - dist(b.c, ids[0].p))[0];
      let nSq = 0; if (near && /余同/.test(texts.filter(u => titleOf(u.p) === tt && dist(u.p, t.p) < 3 * h).map(u => u.text).join(''))) { const cs = []; for (const q of sq) if (Math.abs(q.w - near.w) < 5 && !cs.some(c => dist(c, q.c) < q.w)) cs.push(q.c); nSq = cs.length; }
      const n = Math.max(labs.length, nSq); if (n >= 1 && (!best || n > best.n)) best = { n, id, title: tt.text, nLab: labs.length, nSq }; }
    return best; })();
  const stairPlates = (() => {
    const out = [];
    const chk = texts.filter(t => /花纹(钢)?板/.test(t.text || ''));
    if (!chk.length) return out;
    const thkOf = s => { const m = (s || '').match(/(\d+(?:\.\d+)?)\s*(?:mm)?\s*厚\s*(?:的)?\s*花纹/) || (s || '').match(/花纹(?:钢)?板\s*[-—tT=]?\s*(\d+(?:\.\d+)?)/) || (s || '').match(/(\d+(?:\.\d+)?)\s*mm[^，,。；;]*花纹/); const v = m ? +m[1] : NaN; return v >= 2 && v <= 12 ? v : null; };
    const thk = chk.map(t => thkOf(t.text)).find(v => v) || null;
    const flightChk = chk.some(t => /梯段|踏步/.test(t.text));
    const platChk = chk.some(t => /平台/.test(t.text)) || chk.some(t => { const tt = titleOf(t.p); return tt && /平台|梯/.test(tt.text) && !/梯段|踏步/.test(t.text); });
    // 楼梯名：去掉“一层/二~四层/首层/标准层…平面图”（“LT1 一层平面图”→“LT1”，编号里的数字不去）
    // “LT1 标高2.600平面图”“LT1 夹层平面图”“LT1 屋面平面图”也是同一部楼梯的各层平面
    const stairName = tt => tt.text.replace(/\s*(标高\s*[±+\-]?\d+(?:\.\d+)?\s*m?|[±+\-]?\d+\.\d{3}\s*m?\s*标高|夹层|顶层|屋面|地下室?)\s*(?=平面)/, '').replace(/\s*(底|首|顶|标准|[一二三四五六七八九十]+(\s*[~～\-—至、,，]\s*[一二三四五六七八九十]+)?|(?<![A-Za-z\d])\d+(\s*[~～\-—至、,，]\s*\d+)?)\s*层.*$/, '').replace(/\s*平面(布置)?图.*$/, '').replace(/\s+/g, '');
    const groups = new Map();
    for (const tt of titles) { if (tt.detail || !/平面/.test(tt.text) || !/梯|LT\s*\d/i.test(tt.text)) continue; const nm = stairName(tt); if (!nm) continue; (groups.get(nm) || groups.set(nm, []).get(nm)).push(tt); }
    if (!groups.size) return out;
    // 花纹形状和单位重量（GB/T 33974-2017 理论计重，5mm：菱形 42.2、扁豆形 40.7、圆豆形 39.8、组合形 40.3 kg/m²，其他厚度按厚度比例）；图上没写形状按扁豆形
    const patTxt = chk.map(t => t.text).join(' ');
    const pat = /菱形/.test(patTxt) ? '菱形' : /圆豆/.test(patTxt) ? '圆豆形' : /组合/.test(patTxt) ? '组合形' : /扁豆/.test(patTxt) ? '扁豆形' : null;
    const W5 = { 菱形: 42.2, 扁豆形: 40.7, 圆豆形: 39.8, 组合形: 40.3 }, patU = pat || '扁豆形';
    // 踢面：说明写了不设踢面/镂空/格栅踏步 → 只算踏面；否则看剖面里踏步是不是画成连续锯齿（踏面线、踢面线首尾相连，宽高比 1.2~2.6）
    const noRiser = texts.some(t => /无踢面|不设踢|踢面不封|踢面敞开|镂空踏步|格栅踏步|钢格栅踏步/.test(t.text || ''));
    let saw = 0; if (!noRiser) { const Hs = [], Vk = new Map(), key = (x, y) => Math.round(x / 4) + ',' + Math.round(y / 4);
      for (const g of lines) { const P = g.pts; if (!P || P.length < 2) continue; const n = P.length, m = g.closed ? n : n - 1;
        for (let i = 0; i < m; i++) { const a = P[i], b = P[(i + 1) % n], dx = Math.abs(b[0] - a[0]), dy = Math.abs(b[1] - a[1]);
          if (dy < 0.5 && dx >= 50 && dx <= 1200) Hs.push({ a, b, L: dx });
          else if (dx < 0.5 && dy >= 30 && dy <= 800) for (const q of [a, b]) { const k = key(q[0], q[1]); (Vk.get(k) || Vk.set(k, []).get(k)).push(dy); } } }
      const cnt = new Map();
      for (const h of Hs) for (const q of [h.a, h.b]) { const kx = Math.round(q[0] / 4), ky = Math.round(q[1] / 4); let hit = false;
        for (let i = -1; i <= 1 && !hit; i++) for (let j = -1; j <= 1 && !hit; j++) for (const L of Vk.get((kx + i) + ',' + (ky + j)) || []) if (h.L / L >= 1.2 && h.L / L <= 2.6) { hit = true; break; }
        if (!hit) continue; const tt = titleOf(q); if (!tt || !/剖面|梯段|楼梯/.test(tt.text) || /平面/.test(tt.text)) continue; cnt.set(tt, (cnt.get(tt) || 0) + 1); }
      saw = Math.max(0, ...cnt.values()); }
    const risers = !noRiser, riserWhy = noRiser ? '说明写了不设踢面/格栅踏步，只算踏面' : saw >= 10 ? '剖面上踏步画成连续锯齿（踏面 + 踢面）' : '剖面上没看出踏步画法，按踏面 + 踢面折板算';
    const dimsAll = F.filter(g => g.kind === 'dim' && g.a && g.b && g.val > 0 && g.dl);
    const FL = /(\d{2,3})\s*[x×X*]\s*(\d{1,2})\s*=/, LV = /^\s*([±+\-]?)\s*(\d{1,3}\.\d{3})\s*$/;
    const ix = q => q.ori === 'h' ? 0 : 1;
    const iv = q => { const i = ix(q); return [Math.min(q.a[i], q.b[i]), Math.max(q.a[i], q.b[i])]; };
    const lineAt = q => q.ori === 'h' ? q.dl[1] : q.dl[0];
    let cutCirc = null;
    for (const [nm, tts] of groups) {
      const set = new Set(tts), vOf = new Map();
      const ds = dimsAll.filter(q => { const v = viewAt(q.p); if (!set.has(v)) return false; vOf.set(q, v); return true; });
      const fl = ds.filter(q => FL.test(q.txt || '')); if (!fl.length) continue;
      const sameLine = (q, r) => q.ori === r.ori && vOf.get(q) === vOf.get(r) && Math.abs(lineAt(q) - lineAt(r)) < 0.03 * Math.max(iv(q)[1] - iv(q)[0], iv(r)[1] - iv(r)[0]) + 1;
      // 每张平面：梯段尺寸两头紧挨的分段（平台进深候选）
      const perView = new Map();
      for (const f of fl) { const v = vOf.get(f); const o = perView.get(v) || perView.set(v, { fl: [], land: [] }).get(v); o.fl.push(f);
        const [f0, f1] = iv(f), tol = 0.02 * (f1 - f0) + 1;
        for (const r of ds) { if (r === f || FL.test(r.txt || '') || !sameLine(f, r) || r.val < 800 || r.val > 4000) continue; const [r0, r1] = iv(r);
          if ((Math.abs(r1 - f0) < tol || Math.abs(r0 - f1) < tol) && !o.land.some(x => x.q === r)) o.land.push({ q: r, r0, r1, v: r.val }); } }
      // 最完整的那张平面（梯段尺寸最多）
      const main = [...perView.entries()].sort((a, b) => b[1].fl.length - a[1].fl.length || b[1].land.length - a[1].land.length)[0];
      const mv = main[0], mo = main[1];
      // 梯段宽、楼梯总宽：和梯段尺寸垂直的尺寸线里，600~2000 的分段最多的那一道（只取首尾相接的分段，总尺寸不算）
      let wid = null;
      for (const [v, o] of perView) { const fo = o.fl[0].ori; const per = ds.filter(q => vOf.get(q) === v && q.ori !== fo && !FL.test(q.txt || ''));
        const lns = []; for (const q of per) { const L = lns.find(l => sameLine(l[0], q)); if (L) L.push(q); else lns.push([q]); }
        for (const L of lns) { const segs = L.filter(q => !L.some(r => r !== q && iv(r)[0] >= iv(q)[0] - 1 && iv(r)[1] <= iv(q)[1] + 1 && (iv(r)[1] - iv(r)[0]) < (iv(q)[1] - iv(q)[0]) - 1));
          const ws = segs.filter(q => q.val >= 600 && q.val <= 2000).map(q => Math.round(q.val)); if (!ws.length) continue;
          const cnt = new Map(); for (const w of ws) cnt.set(w, (cnt.get(w) || 0) + 1); const w = [...cnt].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
          const c = { w, nW: ws.length, tot: Math.round(segs.reduce((s, q) => s + q.val, 0)), main: v === mv };
          if (!wid || c.nW > wid.nW || (c.nW === wid.nW && (c.main && !wid.main || c.tot > wid.tot))) wid = c; } }
      if (!wid) continue;
      // 标高 → 一跑高、跑数
      const lv = [...new Set(texts.filter(t => LV.test(t.text || '') && set.has(viewAt(t.p))).map(t => { const m = LV.exec(t.text); return (m[1] === '-' ? -1 : 1) * +m[2]; }))].sort((a, b) => a - b);
      const diffs = []; for (let i = 1; i < lv.length; i++) if (lv[i] - lv[i - 1] > 0.3) diffs.push(+(lv[i] - lv[i - 1]).toFixed(3));
      diffs.sort((a, b) => a - b); const rise = diffs.length ? diffs[Math.floor(diffs.length / 2)] : null;
      const H = lv.length >= 2 ? +(lv[lv.length - 1] - lv[0]).toFixed(3) : null;
      const runs = fl.map(f => f.val).sort((a, b) => a - b), run = Math.round(runs[Math.floor(runs.length / 2)]);
      const nT = +(FL.exec(fl[0].txt)[2]), tdep = +(FL.exec(fl[0].txt)[1]);
      const perStorey = Math.max(mo.fl.length, Math.min(2, wid.nW));
      let nF, how;
      if (rise && H && H / rise <= 40) { nF = Math.max(1, Math.round(H / rise)); how = `平面里标高 ${lv[0] === 0 ? '±0.000' : lv[0].toFixed(3)}~${lv[lv.length - 1].toFixed(3)}，相邻标高差 ${rise.toFixed(3)} m → ${nF} 跑`; }
      else { nF = perStorey; how = `平面里画了 ${nF} 跑（没找到标高）`; }
      const riseMm = rise ? Math.round(rise * 1000) : (nT + 1) * 160;
      // 平台进深：最完整那张平面里，梯段两头的平台分段按位置分成几处（区间重叠的算同一处），每处取大的，再平均
      const cl = []; for (const x of mo.land.slice().sort((a, b) => a.r0 - b.r0)) { const c = cl.find(c => x.r0 < c.r1 - 1 && x.r1 > c.r0 + 1); if (c) { c.r0 = Math.min(c.r0, x.r0); c.r1 = Math.max(c.r1, x.r1); c.v = Math.max(c.v, x.v); } else cl.push({ r0: x.r0, r1: x.r1, v: x.v }); }
      const dL = cl.length ? Math.round(cl.reduce((s, c) => s + c.v, 0) / cl.length) : null;
      const out1 = /室外/.test(nm) || tts.some(t => /室外/.test(t.text));
      // 剖面（同一张图纸上的“A-A剖面图”这类）里每跑都标了踢面尺寸“162.5x16=<>”：一跑一道，逐跑取一跑高和踏步数（各跑长短不一样时比按平面平均准）
      //   楼梯平面里同一道梯段尺寸的踏步宽（270）× 踏步数（= 踢面数 − 1）= 这一跑的水平长；顶上落到楼层（楼层板另算），平台按中间平台 = 跑数 − 1
      let flights = null, nL0 = nF, secName = null;
      { const sh0 = sheetOf(tts[0].p), RS = /(\d{2,3}(?:\.\d+)?)\s*[x×X*]\s*(\d{1,2})\s*=/;
        const secT = titles.filter(t => !t.detail && /剖面/.test(t.text) && sheetOf(t.p) === sh0);
        // 这部楼梯的总高：平面图名里的标高（“5.450m标高平面图”）和平面里写的标高，取跨度大的
        const tl = tts.map(t => { const m = /([±+\-]?\d{1,3}\.\d{3})\s*m?\s*标高|标高\s*([±+\-]?\d{1,3}\.\d{3})/.exec(t.text); return m ? +(m[1] || m[2]).replace('±', '') : null; }).filter(v => v !== null);
        const Hst = Math.max(H || 0, tl.length >= 2 ? Math.max(...tl) - Math.min(...tl) : 0) * 1000;
        // 剖面剖切号（“A-A剖面图”的 A）有没有写在这部楼梯的平面里（不算轴号圈里的字）
        const cutIn = st => { const m = /^\s*([A-Za-z0-9]{1,2})\s*[-—–]\s*\1/.exec(st.text); if (!m) return false;
          return texts.some(t => { if ((t.text || '').trim() !== m[1] || !set.has(viewAt(t.p))) return false; const c = textCenter(t), h = t.h || 300; return !cirAll.some(g => g.r > 0.5 * h && g.r < 3 * h && dist(g.c, c) < g.r); }); };
        const cirAll = cutCirc || (cutCirc = F.filter(g => g.kind === 'circle' && g.r > 0)); const cands = [];
        for (const st of secT) { let rs = dimsAll.filter(q => q.ori === 'v' && viewAt(q.p) === st && RS.test(q.txt || '') && q.val >= 600 && q.val <= 5000)
            .map(q => { const m = RS.exec(q.txt); const y = Math.min(q.a[1], q.b[1]); return { rise: Math.round(q.val), nR: +m[2], hR: +m[1], y, y1: y + q.val }; })
            .filter(o => Math.abs(o.hR * o.nR - o.rise) <= 0.03 * o.rise).sort((a, b) => a.y - b.y);
          // 同一跑两侧都标了的只算一次；一层总高（3500=175x20）和逐跑（1750x10）都标了的，取逐跑的（里面不再套别的尺寸的那些）
          const tol = 20; rs = rs.filter((o, i) => !rs.some((r, k) => k < i && Math.abs(r.y - o.y) < tol && Math.abs(r.y1 - o.y1) < tol));
          rs = rs.filter(o => !rs.some(r => r !== o && r.y >= o.y - tol && r.y1 <= o.y1 + tol && (r.y1 - r.y) < (o.y1 - o.y) - tol));
          const contig = rs.every((o, i) => !i || Math.abs(o.y - rs[i - 1].y1) < 300);
          const sum = rs.reduce((a, o) => a + o.rise, 0);
          if (rs.length >= 2 && contig) cands.push({ st, rs, sum, cut: cutIn(st), hOk: Hst > 0 && Math.abs(sum - Hst) <= Math.max(50, 0.01 * Hst) }); }
        // 跟这部楼梯总高对得上的剖面才用；有几张都对得上时，先取平面里写了剖切号的；没有标高可比时只有一张剖面才用
        const ok = Hst > 0 ? cands.filter(c => c.hOk) : (cands.length === 1 ? cands : []);
        const pick = ok.find(c => c.cut) || ok[0];
        const best = pick ? pick.rs : null; if (pick) secName = pick.st.text;
        if (best && tdep) { flights = best.map(o => ({ rise: o.rise, nT: o.nR - 1, run: tdep * (o.nR - 1) })); nF = flights.length; nL0 = Math.max(0, nF - 1);
          how = `「${secName}」里逐跑标了踢面尺寸：${flights.map(f => `${f.rise}（${f.nT + 1} 步）`).join('、')}，共 ${nF} 跑，每跑水平长 = 踏步宽 ${tdep} × 踏步数`; } }
      const Af = flightChk ? (flights ? flights.reduce((s0, f) => s0 + f.run + (risers ? f.rise : 0), 0) : nF * (run + (risers ? riseMm : 0))) * wid.w / 1e6 : 0, Al = platChk && dL ? nL0 * dL * wid.tot / 1e6 : 0;
      // 梯柱：构件表里写“梯柱/平台柱/楼梯柱”（或编号 TZ）的，高度到楼梯剖面里柱旁写了这个编号的竖向双线上量（底到顶，中间被平台梁断开的接上），
      //   根数数楼梯平面里画的柱截面小方框（边长≈柱截面宽，同心的内外两圈算一根），各层平面取最多的
      let cols = null;
      { const zid = [...specMap.entries()].find(([id, arr]) => arr.some(a => /^(BOX|RECT|PIPE|H)$/.test(a.spec.kind) && (/梯柱|平台柱|楼梯柱/.test(rowWords(a)) || /^TZ\d/i.test(id))));
        if (zid) { const zsp = zid[1][0].spec, B = zsp.dims?.b || zsp.dims?.B || zsp.dims?.h || zsp.dims?.D || 200, sh0 = sheetOf(tts[0].p);
          const secT = new Set(titles.filter(t => !t.detail && /剖面/.test(t.text) && sheetOf(t.p) === sh0 && (!secName || t.text === secName)));
          const labs = texts.filter(t => (t.text || '').trim() === zid[0] && secT.has(viewAt(t.p)));
          let H = 0;
          for (const lb of labs) { const V = viewAt(lb.p), c0 = textCenter(lb);
            const vs = []; for (const g of lines) { if (/轴|AXIS|DOTE|标注|DIM|PUB_|尺寸/i.test(g.layer || '')) continue; const P = g.pts, nn = P.length, mm = g.closed ? nn : nn - 1; for (let i = 0; i < mm; i++) { const a = P[i], b = P[(i + 1) % nn]; if (Math.abs(a[0] - b[0]) > 2 || Math.abs(a[1] - b[1]) < 1000) continue; if (Math.abs(a[0] - c0[0]) > 3 * B) continue; if (viewAt([a[0], (a[1] + b[1]) / 2]) !== V) continue; vs.push({ x: a[0], y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) }); } }
            if (!vs.length) continue; const nx = vs.slice().sort((p, q) => Math.abs(p.x - c0[0]) - Math.abs(q.x - c0[0]))[0].x;
            const col = vs.filter(v => Math.abs(v.x - nx) <= 15).sort((p, q) => p.y0 - q.y0); // 接上中间的断开（平台梁处 ≤1500）
            let segs = []; for (const v of col) { const L = segs[segs.length - 1]; if (L && v.y0 <= L.y1 + 1500) L.y1 = Math.max(L.y1, v.y1); else segs.push({ y0: v.y0, y1: v.y1 }); }
            const run = segs.find(sg => c0[1] >= sg.y0 - 1000 && c0[1] <= sg.y1 + 1000) || segs.sort((p, q) => (q.y1 - q.y0) - (p.y1 - p.y0))[0];
            H = Math.max(H, Math.round((run.y1 - run.y0) / 5) * 5); }
          let nC = 0, pC = null;
          for (const tv of tts) { const cs = []; for (const g of lines) { if (!g.closed || g.pts.length !== 4) continue; const P = g.pts, e = [0, 1, 2, 3].map(i => dist(P[i], P[(i + 1) % 4]));
              if (Math.min(...e) < 0.75 * B || Math.max(...e) > 1.25 * B) continue; const c = [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2]; if (viewAt(c) !== tv) continue;
              if (!cs.some(q => dist(q, c) < B)) cs.push(c); }
            if (cs.length > nC) { nC = cs.length; pC = cs; } }
          if (H >= 1000 || nC) cols = { id: zid[0], H: H >= 1000 ? H : null, n: nC >= 2 && nC <= 12 ? nC : null, B, pts: nC >= 2 && nC <= 12 ? pC : null }; } }
      // 梯斜梁到了平台还接着往前走（折梁）：楼梯平面里梯梁画成一根根窄长框，框长 = 这一跑的水平长 + 平台进深 → 平台两侧、梯井两侧也有同样的梁
      let fold = null;
      if (dL) { const runs1 = flights ? flights.map(f => f.run) : [run]; for (const tv of tts) { const rc = []; for (const g of lines) { if (!g.closed || g.pts.length !== 4) continue; const P = g.pts, a = dist(P[0], P[1]), b = dist(P[1], P[2]), lo = Math.min(a, b), hi = Math.max(a, b); if (lo < 40 || lo > 320 || hi < 8 * lo) continue;
            if (!runs1.some(r => hi >= r + 0.6 * dL && hi <= r + 1.5 * dL)) continue; const c = [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2]; if (viewAt(c) !== tv) continue; if (!rc.some(q => dist(q.c, c) < 20)) rc.push({ c, lo, hi }); }
          for (const q of rc) { const same = rc.filter(o => Math.abs(o.lo - q.lo) < 3 && Math.abs(o.hi - q.hi) < 100).length; if (same >= 4 && same > (fold?.n || 0)) fold = { n: same, b: Math.round(q.lo), L: Math.round(q.hi), title: tv.text }; } } }
      out.push({ name: nm, out: out1, titles: tts.map(t => t.text), flights, cols, fold, nF, run: flights ? Math.round(flights.reduce((a, f) => a + f.run, 0) / nF) : run, nT, tdep, rise: flights ? Math.round(flights.reduce((a, f) => a + f.rise, 0) / nF) : riseMm, riseFrom: rise || flights ? 'lv' : 'guess', w: wid.w, wTot: wid.tot, nL: platChk && dL ? nL0 : 0, sec: !!flights, secName: flights ? secName : null, dL, lands: cl.map(c => Math.round(c.v)), Af: +Af.toFixed(2), Al: +Al.toFixed(2), A: +(Af + Al).toFixed(2), thk: thk || 5, thkGuess: !thk, pat: patU, patGuess: !pat, kgm2: +(7.85 * (thk || 5) * W5[patU] / 39.25).toFixed(2), risers, riserWhy, riserSure: noRiser || saw >= 10, flightChk, platChk, how, main: mv.text });
    }
    // 没编号的楼梯（“房中房楼梯”“楼梯通用”）只画了一部、现场有几部：柱脚/柱平面图上，梯柱的小方框照这部楼梯平面里的排法（几根一组、间距一样，可以转向、镜像）出现几组，就是几部。
    //   写了编号的楼梯（1#、2#、LT3）一个编号就是一部，只用来先把它们自己的梯柱认走，不加部数
    { const FP = titles.filter(t => !t.detail && /柱脚|锚栓|柱平面|柱网|柱位|柱布置|基础/.test(t.text) && !/详图|节点|大样/.test(t.text));
      const st0 = out.filter(st => st.cols?.pts).sort((a, b) => b.cols.pts.length - a.cols.pts.length);
      if (FP.length && st0.length) { const B0 = st0[0].cols.B, views = new Map();
        for (const g of lines) { if (!g.closed || g.pts.length !== 4) continue; const P = g.pts, e = [0, 1, 2, 3].map(i => dist(P[i], P[(i + 1) % 4])); if (Math.min(...e) < 0.95 * B0 || Math.max(...e) > 1.05 * B0) continue;
          const c = [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2], v = viewAt(c); if (!v || !FP.includes(v)) continue; const L = views.get(v) || views.set(v, []).get(v); if (!L.some(q => dist(q.c, c) < B0)) L.push({ c }); }
        for (const [v, L] of views) { for (const st of st0) { const P = st.cols.pts, o = P[0], rel = P.slice(1).map(p => [p[0] - o[0], p[1] - o[1]]); let k = 0;
            const TF = [[1, 0, 0, 1], [-1, 0, 0, 1], [1, 0, 0, -1], [-1, 0, 0, -1], [0, 1, 1, 0], [0, -1, 1, 0], [0, 1, -1, 0], [0, -1, -1, 0]];
            for (const q of L) { if (q.used) continue; for (const m of TF) { const hit = rel.map(d => { const x = q.c[0] + m[0] * d[0] + m[1] * d[1], y = q.c[1] + m[2] * d[0] + m[3] * d[1]; return L.find(z => !z.used && z !== q && Math.abs(z.c[0] - x) < 40 && Math.abs(z.c[1] - y) < 40); });
                if (hit.every(Boolean) && new Set(hit).size === hit.length) { q.used = true; for (const z of hit) z.used = true; k++; break; } }
              if (k && /\d\s*[#＃号]|LT\s*-?\d/i.test(st.name)) break; } // 有编号的只认走一部
            if (k >= 2 && k > (st.copies?.n || 0)) st.copies = { n: k, title: v.text, per: P.length }; } } } }
    return out;
  })();
  // 典型雨篷：雨篷布置图只画了一跨（轴号圈里没写轴号，或跨度标注写成“9000,8500,7800”几种），读出这一跨里的构件：
  //   雨篷梁（沿轴线、在两根轴线上，规格取同名剖面图里“雨篷梁”旁的截面）、檩条（垂直轴线、两梁之间通长，规格取线旁文字）、
  //   撑杆（沿轴线、在两梁之间，规格取图下说明“撑杆采用…”）、斜拉条（斜线，规格取说明“斜拉条采用2Φ12（双层）”）；
  //   图上比例：沿轴线方向按标注（如挑出 1750）和画的梁长之比；跨度方向示意，不按比例，跨度用建筑图里每处雨篷的实际宽度（app 里乘个数）
  const typCanopy = (() => {
    const out = [];
    for (const tt of titles) {
      if (tt.detail || !/雨[篷蓬棚]/.test(tt.text) || !/布置|平面/.test(tt.text)) continue;
      const inV = p => viewAt(p) === tt;
      const segs = [];
      for (const g of lines) { const n = g.pts.length, m = g.closed ? n : n - 1; for (let i = 0; i < m; i++) { const a = g.pts[i], b = g.pts[(i + 1) % n], L = dist(a, b); if (L < 1) continue; const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (!inV(c)) continue;
        let ang = Math.atan2(b[1] - a[1], b[0] - a[0]) % Math.PI; if (ang < 0) ang += Math.PI; segs.push({ a, b, L, c, ang, layer: g.layerEff || g.layer || '' }); } }
      const isAx = s => /轴|AXIS/i.test(s.layer);
      const axes = segs.filter(isAx);
      const circ = F.filter(g => g.kind === 'circle' && inV(g.c));
      const bub = circ.filter(c => axes.some(s => Math.min(dist(s.a, c.c), dist(s.b, c.c)) < 1.6 * c.r));
      const labeled = bub.filter(c => texts.some(t => /^\s*[0-9A-Z\/]{1,4}\s*$/.test(t.text || '') && dist(textCenter(t), c.c) < 0.9 * c.r));
      const wTxt = dimsK.filter(q => inV(q.p) && /^\s*\d{3,5}(\s*[,，、\/或]\s*\d{3,5})+\s*$/.test(q.txt || ''));
      // 轴线两头连轴号圈都没画、两边轴线上写着“雨篷梁”的（门口雨篷典型做法，常画在檩条布置图旁边）：也是只画一跨的典型雨篷
      const bareAx = !bub.length && axes.length >= 2 && texts.filter(t => inV(t.p) && /雨[篷蓬棚]梁/.test(t.text || '')).length >= 2;
      const why = wTxt.length ? `跨度标注写的是“${wTxt[0].txt.trim()}”` : (bub.length >= 2 && !labeled.length) ? '轴号圈里没写轴号' : bareAx ? '轴线没画轴号圈，两边轴线上写“雨篷梁”' : '';
      if (!why) continue;
      const ba = bareAx ? axes : axes.filter(s => bub.some(c => Math.min(dist(s.a, c.c), dist(s.b, c.c)) < 1.6 * c.r));
      if (ba.length < 2) continue;
      // 跨两边的两根轴线：带轴号圈、互相平行的那一组（墙边常还有一根横轴线，只有一根，不算）
      const dirs = []; for (const s of ba) { const d = dirs.find(d => Math.abs(Math.sin(s.ang - d.ang)) < 0.05); if (d) d.m.push(s); else dirs.push({ ang: s.ang, m: [s] }); }
      // 没画轴号圈时，雨篷梁沿哪个方向看“雨篷梁”字的方向（字顺着梁写）
      const lbT = bareAx ? texts.find(t => inV(t.p) && /雨[篷蓬棚]梁/.test(t.text || '')) : null;
      const dg = dirs.filter(d => d.m.length >= 2 && (!lbT || Math.abs(Math.sin(d.ang - (lbT.rot || 0))) < 0.15)).sort((a, b) => b.m.length - a.m.length || b.m.reduce((t, s) => t + s.L, 0) - a.m.reduce((t, s) => t + s.L, 0))[0]; if (!dg) continue;
      const A0 = dg.m.slice().sort((a, b) => b.L - a.L)[0]; const par = s => Math.abs(Math.sin(s.ang - A0.ang)) < 0.05, perp = s => Math.abs(Math.cos(s.ang - A0.ang)) < 0.05;
      const pa = dg.m;
      const u = [Math.cos(A0.ang), Math.sin(A0.ang)], nv = [-u[1], u[0]], pr = (p, v) => p[0] * v[0] + p[1] * v[1];
      const xs = pa.map(s => pr(s.c, nv)).sort((a, b) => a - b), x0 = xs[0], x1 = xs[xs.length - 1], W0 = x1 - x0; if (W0 <= 0) continue;
      const mem = segs.filter(s => !isAx(s) && !/标注|DIM|文字|TEXT|填充|HATCH|柱|COL/i.test(s.layer));
      const atAx = s => Math.min(Math.abs(pr(s.c, nv) - x0), Math.abs(pr(s.c, nv) - x1)) < 0.03 * W0;
      const beams = mem.filter(s => par(s) && atAx(s) && s.L > 0.1 * W0);
      if (!beams.length) continue;
      const Lb = beams.map(s => s.L).sort((a, b) => a - b)[Math.floor(beams.length / 2)];
      const bPos = []; for (const s of beams) { const x = pr(s.c, nv); if (!bPos.some(v => Math.abs(v - x) < 0.03 * W0)) bPos.push(x); }
      const yb0 = Math.min(...beams.map(s => Math.min(pr(s.a, u), pr(s.b, u)))), yb1 = Math.max(...beams.map(s => Math.max(pr(s.a, u), pr(s.b, u))));
      const purl = mem.filter(s => perp(s) && s.L > 0.6 * W0 && pr(s.c, u) > yb0 - 0.05 * Lb && pr(s.c, u) < yb1 + 0.05 * Lb);
      const pPos = []; for (const s of purl) { const y = pr(s.c, u); if (!pPos.some(p => Math.abs(p.y - y) < 0.03 * Lb)) pPos.push({ y, s }); }
      // 图上比例（沿轴线方向）：沿轴线方向的标注 measured 和图上长度之比
      const dU = dimsK.filter(q => inV(q.p) && q.a && q.b && Math.abs(pr([q.b[0] - q.a[0], q.b[1] - q.a[1]], nv)) < 0.2 * Math.abs(pr([q.b[0] - q.a[0], q.b[1] - q.a[1]], u)) + 1);
      const ks = dU.map(q => q.k).filter(k => k > 0).sort((a, b) => a - b); const k = ks.length ? ks[Math.floor(ks.length / 2)] : 1, noScale = !ks.length; // noScale：没有标注，量不出实际挑出，挑出取建筑图
      const D = Math.round(Lb / k);
      const specNear = (s, kinds) => { let best = null, bd = Infinity; const L = s.L;
        for (const t of texts) { if (!inV(t.p)) continue; const sp = parseSpec(t.text || ''); if (!sp || !sp.wPerM || !kinds.test(sp.kind)) continue; const c = textCenter(t), h = t.h || 300;
          const along = pr([c[0] - s.c[0], c[1] - s.c[1]], [Math.cos(s.ang), Math.sin(s.ang)]), off = Math.abs(pr([c[0] - s.c[0], c[1] - s.c[1]], [-Math.sin(s.ang), Math.cos(s.ang)]));
          if (Math.abs(along) > L / 2 + 2 * h || off > 4 * h) continue; if (off < bd) { bd = off; best = sp; } }
        return best; };
      const purlins = pPos.sort((a, b) => b.y - a.y).map(p => ({ spec: specNear(p.s, /^(C|Z|CH|I|H|L|BOX|RECT)$/) }));
      // 撑杆：沿轴线、两梁之间（不在轴线上），按位置归并（一根撑杆常画成双线 + 中线）
      const sp0 = pPos.length >= 2 ? Math.abs(pPos[0].y - pPos[pPos.length - 1].y) : Lb;
      const stS = mem.filter(s => par(s) && !atAx(s) && pr(s.c, nv) > x0 && pr(s.c, nv) < x1 && s.L > 0.3 * sp0);
      const stC = []; for (const s of stS) { const x = pr(s.c, nv); const c = stC.find(c => Math.abs(c.x - x) < 0.03 * W0); if (c) c.L.push(s.L); else stC.push({ x, L: [s.L] }); }
      const Ls = stC.length ? Math.round(stC.map(c => c.L.sort((a, b) => a - b)[Math.floor(c.L.length / 2)]).sort((a, b) => a - b)[Math.floor(stC.length / 2)] / k) : 0;
      // 斜拉条：两梁之间的斜线
      const ties = mem.filter(s => !par(s) && !perp(s) && pr(s.c, nv) > x0 - 1 && pr(s.c, nv) < x1 + 1 && s.L > 0.1 * W0).map(s => ({ dx: Math.abs(pr([s.b[0] - s.a[0], s.b[1] - s.a[1]], nv)), dy: Math.abs(pr([s.b[0] - s.a[0], s.b[1] - s.a[1]], u)) / k }));
      // 图名附近的说明（图名下方 10 个字高、右边 60 个字高以内）和本视图里的文字
      const h0 = tt.h || 500, notes = texts.filter(t => inV(t.p) || (t.p[1] < tt.p[1] + h0 && t.p[1] > tt.p[1] - 10 * h0 && t.p[0] > tt.p[0] - 10 * h0 && t.p[0] < tt.p[0] + 60 * h0)).map(t => t.text || '');
      const SPECRX = /([CZ]\s*\d{2,3}\s*[xX×*]\s*\d{2,3}\s*[xX×*]\s*\d{1,3}\s*[xX×*]\s*\d+(?:\.\d+)?)/;
      const stN = notes.find(s => /撑杆/.test(s) && SPECRX.test(s)), stSpec = stN ? parseSpec(SPECRX.exec(stN.slice(stN.indexOf('撑杆')))?.[1] || SPECRX.exec(stN)[1]) : null;
      const tieN = notes.find(s => /拉条/.test(s) && /[ΦφФфØø]\s*\d{1,2}/.test(s)), tm = tieN && /(\d)?\s*[ΦφФфØø]\s*(\d{1,2})/.exec(tieN);
      const tieD = tm ? +tm[2] : null, tieLay = tm ? Math.max(tm[1] ? +tm[1] : 1, /双层/.test(tieN) ? 2 : 1) : 1;
      // 雨篷梁规格：同名剖面图（“雨蓬二结构剖面图”）里“雨篷梁”旁的 H 型截面；没有就在本图里找
      const pre = tt.text.replace(/(结构)?(布置|平面)图.*$/, '');
      const secT = titles.find(t => t !== tt && pre && t.text.startsWith(pre) && /剖面|详图|大样/.test(t.text));
      let beamSpec = null; { const pool = texts.filter(t => { const v = viewAt(t.p); return v === tt || (secT && v === secT); });
        const hs = pool.filter(t => { const sp = parseSpec(t.text || ''); return sp && sp.wPerM && /^(H|H2|BU|I|CH|BOX)$/.test(sp.kind); });
        const lb = pool.filter(t => /雨[篷蓬棚]梁/.test(t.text || ''));
        const pick = hs.sort((a, b) => Math.min(...lb.map(l => dist(l.p, a.p)), 1e12) - Math.min(...lb.map(l => dist(l.p, b.p)), 1e12))[0];
        if (pick) beamSpec = parseSpec(pick.text); }
      const wList = wTxt.length ? wTxt[0].txt.split(/[,，、\/或]/).map(s => +s.trim()).filter(v => v > 0) : [];
      out.push({ title: tt.text, sect: secT?.text || '', why, k: +k.toFixed(3), noScale, Lb: Math.round(Lb), D, W0: Math.round(W0), Wdraw: Math.round(W0 / k), widths: wList, beams: { n: bPos.length, spec: beamSpec?.text || '', len: D },
        purlins: purlins.map(p => ({ spec: p.spec?.text || '' })), struts: { n: stC.length, spec: stSpec?.text || '', len: Ls }, ties: { n: ties.length, d: tieD, layers: tieLay, list: ties },
        notes: [stN, tieN].filter(Boolean) });
    }
    return out;
  })();
  // 雨篷布置图/详图里构件线旁直接写截面、没有编号的（如“2C300x80x20x3.0 口对口”“H300x150x6.5x9”“B150X4”）：按文字旁、和文字同向的那根线量长度；
  //   图上说明“未注明檩条采用 B150×4”的，同图层、在这些构件范围内、没写截面的长线按说明的规格计。
  //   图上有带轴号的轴线 → 是具体某一处的雨篷，按 1 处计；没有轴号（典型做法）→ 每张图按 1 处计，结果前提醒（处数、宽度要看建筑图）
  const canopySec = (() => {
    const out = [], done = new Set(typCanopy.flatMap(t => [t.title, t.sect]).filter(Boolean));
    // 轴号圈（圈里写了轴号的圆）：按视图分
    const AXL2 = /^\s*(\d{1,3}(\/\d{1,3})?|(\d+\/)?[A-Z]{1,2})\s*$/, bubbles = [], bubByView = new Map();
    { const cell = 5000, cg = new Map(); for (const c of F) { if (c.kind !== 'circle') continue; const kk = Math.floor(c.c[0] / cell) + ',' + Math.floor(c.c[1] / cell); (cg.get(kk) || cg.set(kk, []).get(kk)).push(c); }
      for (const t of texts) { if (!AXL2.test(t.text || '')) continue; const c0 = textCenter(t), h = t.h || 300, gx = Math.floor(c0[0] / cell), gy = Math.floor(c0[1] / cell); let hit = null;
        for (let i = -1; i <= 1 && !hit; i++) for (let j = -1; j <= 1 && !hit; j++) for (const c of cg.get((gx + i) + ',' + (gy + j)) || []) if (c.r >= 0.5 * h && c.r <= 2.5 * h && dist(c.c, c0) <= 0.6 * c.r) { hit = c; break; }
        if (!hit) continue; const b = { v: t.text.trim(), c: hit.c, view: titleOf(hit.c) }; bubbles.push(b); (bubByView.get(b.view) || bubByView.set(b.view, []).get(b.view)).push(b); } }
    const HARDL = /(DIM|标注|轴|AXIS|TEXT|文字|表格|TAB|TK|图框|PUB|HATCH|填充|引线|符号|DEFPOINTS|^_TCH)/i;
    const catOf = sp => /^(ROD|PIPE|SUM)$/.test(sp.kind) ? '雨篷拉杆' : /^(C|Z|CH|L)$/.test(sp.kind) ? '雨篷檩条' : '雨篷梁';
    for (const tt of titles) {
      if (!/雨[篷蓬棚]/.test(tt.text) || !/布置|平面|详图/.test(tt.text) || /剖面|立面|节点|大样|示意/.test(tt.text) || done.has(tt.text)) continue;
      const inV = p => viewAt(p) === tt;
      const st = texts.filter(t => { if (!inV(t.p)) return false; const w = (t.text || '').trim(); if (w.length > 30 || /[，。；,;]/.test(w)) return false; const sp = parseSpec(w); return !!(sp && sp.wPerM); });
      if (st.length < 3) continue;
      const segs2 = []; for (const g of lines) { const lay = g.layerEff || g.layer || ''; if (HARDL.test(lay)) continue; const n = g.pts.length, m = g.closed ? n : n - 1;
        for (let i = 0; i < m; i++) { const a = g.pts[i], b = g.pts[(i + 1) % n], L = dist(a, b); if (L < 300) continue; if (!inV([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])) continue; segs2.push({ a, b, L, layer: lay }); } }
      const took = new Set(), got = [];
      for (const t of st) { const sp = parseSpec(t.text.trim()), h = t.h || 300, c = textCenter(t), ux = Math.cos(t.rot || 0), uy = Math.sin(t.rot || 0); let best = null;
        for (const q of segs2) { const dx = q.b[0] - q.a[0], dy = q.b[1] - q.a[1]; if (Math.abs(dx * ux + dy * uy) / q.L < 0.985) continue;
          const tp = ((c[0] - q.a[0]) * dx + (c[1] - q.a[1]) * dy) / (q.L * q.L), d = Math.abs((c[0] - q.a[0]) * dy - (c[1] - q.a[1]) * dx) / q.L;
          if (tp < -0.05 || tp > 1.05 || d > 1.5 * h) continue; if (!best || d < best.d) best = { q, d }; }
        if (!best || took.has(best.q)) continue; took.add(best.q); got.push({ sp, text: t.text.trim(), q: best.q, p: t.p }); }
      if (got.length < 3) continue;
      // 说明里“未注明檩条采用 B150×4”
      const h0 = tt.h || 500, notes = texts.filter(t => inV(t.p) || (t.p[1] < tt.p[1] + h0 && t.p[1] > tt.p[1] - 6 * h0 && Math.abs(t.p[0] - tt.p[0]) < 40 * h0)).map(t => t.text || '');
      let def = null; for (const s0 of notes) { const m = /未注明.{0,8}?(?:檩条|构件|杆件|次梁)?.{0,4}?(?:采用|均为|为|用)\s*([A-Za-zΦφ\[]?[\dA-Za-z.xX×*Φφ\s]+?)(?=[，。,;；、\s]|材质|$)/.exec(s0); const sp = m && parseSpec(m[1].replace(/×/g, 'x').trim()); if (sp && sp.wPerM) { def = { sp, text: s0.trim() }; break; } }
      if (def) { const lay = new Set(got.map(g => g.q.layer)), P = got.flatMap(g => [g.q.a, g.q.b]);
        const x0 = Math.min(...P.map(p => p[0])), x1 = Math.max(...P.map(p => p[0])), y0 = Math.min(...P.map(p => p[1])), y1 = Math.max(...P.map(p => p[1])), S0 = Math.max(x1 - x0, y1 - y0), pad = 0.02 * S0;
        const wid = q => { const d0 = def.sp.dims || {}; return Math.max(d0.b || 0, d0.h || 0, 100); };
        const near = (q, r) => { const dx = r.b[0] - r.a[0], dy = r.b[1] - r.a[1], L = r.L; if (Math.abs(((q.b[0] - q.a[0]) * dx + (q.b[1] - q.a[1]) * dy) / (q.L * L)) < 0.985) return false;
          const m = [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2], d = Math.abs((m[0] - r.a[0]) * dy - (m[1] - r.a[1]) * dx) / L, tp = ((m[0] - r.a[0]) * dx + (m[1] - r.a[1]) * dy) / (L * L); return d <= 1.3 * wid(q) && tp > -0.1 && tp < 1.1; };
        const extra = segs2.filter(q => !took.has(q) && lay.has(q.layer) && q.L >= 0.25 * S0 && Math.min(q.a[0], q.b[0]) >= x0 - pad && Math.max(q.a[0], q.b[0]) <= x1 + pad && Math.min(q.a[1], q.b[1]) >= y0 - pad && Math.max(q.a[1], q.b[1]) <= y1 + pad)
          .sort((a, b) => b.L - a.L);
        for (const q of extra) { if ([...took].some(r => near(q, r))) continue; took.add(q); got.push({ sp: def.sp, text: def.sp.text, q, p: q.a, byNote: def.text }); } }
      // 带轴号的轴线（轴号圈里写了轴号）→ 具体某一处；详图常放大画：和平面图里同样两根轴线的间距比，定图上比例
      const myB = bubbles.filter(b => b.view === tt), located = myB.length >= 2;
      let k = 1, kBad = ''; if (located) { const ks = [];
        for (const [vw, list] of bubByView) { if (vw === tt || !vw || vw.detail) continue;
          for (let i = 0; i < myB.length; i++) for (let j = i + 1; j < myB.length; j++) { const a = myB[i], b = myB[j]; if (a.v === b.v) continue; const dV = dist(a.c, b.c); if (dV < 1000) continue;
            const A = list.filter(o => o.v === a.v), B = list.filter(o => o.v === b.v); if (!A.length || !B.length) continue;
            let dP = Infinity; for (const x of A) for (const y of B) dP = Math.min(dP, dist(x.c, y.c)); if (dP > 500) ks.push(dV / dP); } }
        // 比例：几对轴线比出来的值要一致（都在中位数 ±5% 以内）才用；靠近常用比例（1、2、2.5、5…，差 3% 以内）的取常用比例，否则用实测值；
        //   几对比出来对不上的不用（按 1 计），结果前提醒“比例不可靠”
        if (ks.length) { ks.sort((a, b) => a - b); const kr = ks[Math.floor(ks.length / 2)], k0 = [0.5, 1, 2, 2.5, 4, 5, 10].reduce((a, b) => Math.abs(b - kr) < Math.abs(a - kr) ? b : a, 1);
          const agree = ks.every(x => Math.abs(x - kr) / kr <= 0.05);
          if (!agree) kBad = `几对轴线比出来的比例对不上（${ks.slice(0, 4).map(x => x.toFixed(2)).join('、')}）`; else k = Math.abs(k0 - kr) / k0 <= 0.03 ? k0 : +kr.toFixed(2); } }
      const lenOf = q => Math.round(q.L / k / 5) * 5;
      out.push({ title: tt, located, k, kBad, items: got.map(g => ({ spec: g.sp, text: g.text, len: lenOf(g.q), cat: catOf(g.sp), byNote: g.byNote || '', p: g.p })) });
      for (const g of got) secParts.push({ title: tt, sheet: sheetOf(tt.p), spec: g.sp, text: g.text, len: lenOf(g.q), vert: false, cat: catOf(g.sp), st: located ? 'ok' : 'q', infer: !located, id: '无编号（图上直接写截面）', scale: k,
        how: `「${tt.text}」里构件线旁直接写的截面“${g.text}”，按这根线量长度${k !== 1 ? `（这张图放大 ${k} 倍画的：和平面图里同样两根轴线的间距比出来的）` : ''}` + (g.byNote ? `；这根线没写截面，按图上说明“${g.byNote.slice(0, 30)}”` : '') + (located ? '' : '；这张图是典型做法（没有轴号、没写位置），按 1 处计，处数和每处宽度请按建筑图核对'),
        note: `「${tt.text}」是典型做法（没有轴号、没写位置），按 1 处计：构件线旁直接写的截面“${g.text}”，按这根线量长度` + (g.byNote ? `（按说明“${g.byNote.slice(0, 30)}”）` : '') + '；处数和每处宽度请按建筑图核对', p: g.p, n: 1 });
    }
    return out;
  })();
  // 图上反复出现、像构件编号、但构件表里没有规格的文字（如连廊雨篷梁“YPL2”标了 13 处）：没法算，列入提醒
  //   不算“缺规格”的：已按刚架详图算了的（GJ1）、节点编号（说明写“AC* 等详见刚架节点详图”）、
  //   混凝土构件（编号旁边就有配筋标注 8Φ25、Φ8@100、X&Y10@150，或所在图是配筋多的图、墙柱/短柱/梁板图）
  const noSpecIds = (() => {
    const ID = /^\s*([A-Z]{1,4}\d{1,3}[a-z]?)\s*$/, cnt = new Map(), known = new Set([...specMap.keys(), ...labels.map(l => l.id), ...frameIds]);
    const RB = /[ΦφФфØø]\s*\d{1,2}\s*@\s*\d{2,3}|(^|[^\dA-Za-z.])\d{1,2}\s*[ΦφФфØø]\s*\d{2}(?!\d)|X\s*&\s*Y\s*\d{1,2}\s*@\s*\d{2,3}|^\s*[NG]\d{1,2}\s*[ΦφФфØø]\s*\d{1,2}/;
    const rb = texts.filter(t => RB.test(t.text || '') && !/栓钉|焊钉|圆柱头|拉条|拉杆|撑杆|锚栓|螺栓|孔/.test(t.text));
    const rbView = new Map(); for (const t of rb) { const tt = titleOf(t.p); if (tt) rbView.set(tt, (rbView.get(tt) || 0) + 1); }
    const rcView = tt => (rbView.get(tt) || 0) >= 2 || /墙柱|剪力墙|墙身|混凝土|短柱|梁板|配筋|顶板|底板/.test(tt.text);
    for (const t of texts) { const m = ID.exec(t.text || ''); if (!m) continue; const id = m[1]; if (known.has(id) || frameIds.includes(nidF(id)) || /^M\d{2}$|^Q\d{3}[A-Z]{0,2}$|^[A-Z]\d{1,2}$/.test(id)) continue;
      if (/^DN\d+$/.test(id) || baseAnchors.some(a => a.k === id || a.id === id)) continue;
      const tt = titleOf(t.p); if (!tt || tt.detail || !/平面|布置|立面/.test(tt.text) || /柱脚|锚栓|地脚螺栓|预埋螺栓|基础|管道|给排水|暖通|电气|工艺|消防|动力/.test(tt.text) || rcView(tt)) continue;
      const v = cnt.get(id) || cnt.set(id, { n: 0, titles: new Map() }).get(id); v.n++; v.titles.set(tt.text, (v.titles.get(tt.text) || 0) + 1); }
    const nodeTxt = texts.filter(t => /节点/.test(t.text || '')).map(t => t.text);
    const notMember = id => { const pre = id.replace(/\d+[a-z]?$/, ''), num = +/(\d+)[a-z]?$/.exec(id)[1], tok = new RegExp('(^|[^A-Za-z0-9])' + id + '(?![0-9a-z])');
      const wild = new RegExp('(^|[^A-Za-z])' + pre + '\\s*([*＊]|[xX×]{2})'), rng = new RegExp('(^|[^A-Za-z])' + pre + '(\\d+)\\s*[~～至\\-—]\\s*' + pre + '?(\\d+)', 'g');
      for (const s of nodeTxt) { if (wild.test(s)) return true; // 说明“AC* 等详见刚架节点详图”：节点编号，不是构件
        for (const m of s.matchAll(rng)) if (num >= +m[2] && num <= +m[3]) return true; }
      for (const t of texts) { if (!tok.test(t.text || '')) continue; const h = t.h || 300;
        if (rb.some(r => Math.hypot(r.p[0] - t.p[0], r.p[1] - t.p[1]) <= 8 * h)) return true; } // 旁边有配筋：混凝土构件
      return false; };
    const cands = [...cnt].filter(([id, v]) => v.n >= 3 && !estNoSpec.has(id) && !notMember(id));
    // 兜底：同一位置没有立面/剖面可参照的，按同套图里最接近的参照估规格、长度按编号旁的构件线量，计入总量（推算），结果前提醒写明怎么估的
    for (const [id, v] of cands) { const e = estimateNoSpec(id, v); if (e) estNoSpec.set(id, e); }
    return cands.filter(([id]) => !estNoSpec.has(id)).map(([id, v]) => ({ id, n: v.n, titles: [...v.titles].sort((a, b) => b[1] - a[1]).map(([t, n]) => ({ t, n })) })).sort((a, b) => b.n - a.n);
    function estimateNoSpec(id, v) {
      const idOf = t => (ID.exec(t.text || '') || [])[1];
      const occ = texts.filter(t => idOf(t) === id && (() => { const tt = titleOf(t.p); return tt && !tt.detail && /平面|布置|立面/.test(tt.text) && !rcView(tt); })());
      if (!occ.length) return null;
      // 长度先量：每处编号旁、和文字同向、离文字不到 2.5 个字高、还没算进别的构件的线（量不到线的没法估）
      const took = new Set(), got = [];
      for (const t of occ) { const tt = titleOf(t.p), h = t.h || 300, c = textCenter(t), ux = Math.cos(t.rot || 0), uy = Math.sin(t.rot || 0); let best = null;
        for (const u of unlabeled) { if (u.title !== tt || u.inferId || took.has(u) || !u.p0 || !u.p1 || !(u.len > 0)) continue;
          const dx = u.p1[0] - u.p0[0], dy = u.p1[1] - u.p0[1], L = Math.hypot(dx, dy); if (L < 500) continue;
          if (Math.abs(dx * ux + dy * uy) / L < 0.985) continue; // 和文字同向
          const tp = ((c[0] - u.p0[0]) * dx + (c[1] - u.p0[1]) * dy) / (L * L), d = Math.abs((c[0] - u.p0[0]) * dy - (c[1] - u.p0[1]) * dx) / L;
          if (tp < -0.05 || tp > 1.05 || d > 2.5 * h) continue; if (!best || d < best.d) best = { u, d }; }
        if (best) { took.add(best.u); got.push({ t, tt, u: best.u }); continue; }
        // 交叉支撑：编号写在两根斜线交点旁（文字不和线同向），取交点离文字最近、方向相反的一对斜线，按两根计
        const dg = unlabeled.filter(u => u.title === tt && !u.inferId && !took.has(u) && u.p0 && u.p1 && u.len >= 1000 && Math.abs(u.p1[0] - u.p0[0]) > 0.15 * u.len && Math.abs(u.p1[1] - u.p0[1]) > 0.15 * u.len);
        let bx = null;
        for (let i = 0; i < dg.length; i++) for (let j = i + 1; j < dg.length; j++) { const A = dg[i], B = dg[j];
          const r = [A.p1[0] - A.p0[0], A.p1[1] - A.p0[1]], q = [B.p1[0] - B.p0[0], B.p1[1] - B.p0[1]], den = r[0] * q[1] - r[1] * q[0]; if (Math.abs(den) < 1e-9) continue;
          if (Math.sign(r[0] * r[1]) === Math.sign(q[0] * q[1])) continue; // 一根左低右高、一根左高右低
          const w = [B.p0[0] - A.p0[0], B.p0[1] - A.p0[1]], ta = (w[0] * q[1] - w[1] * q[0]) / den, tb = (w[0] * r[1] - w[1] * r[0]) / den; if (ta < 0.2 || ta > 0.8 || tb < 0.2 || tb > 0.8) continue;
          const X = [A.p0[0] + ta * r[0], A.p0[1] + ta * r[1]], d = dist(X, c); if (d > 3 * h) continue; if (!bx || d < bx.d) bx = { A, B, d }; }
        if (bx) { took.add(bx.A); took.add(bx.B); got.push({ t, tt, u: bx.A }, { t, tt, u: bx.B }); } }
      if (!got.length) return null;
      const med = a => { const q = a.slice().sort((x, y) => x - y); return q[Math.floor(q.length / 2)]; }, m2 = x => (x / 1000).toFixed(2);
      const Lme = med(got.map(g => g.u.len));
      // 编号旁写的构件名称（如“连廊雨蓬梁”）
      const names = new Map(); for (const t of occ) { const h = t.h || 300; for (const u of texts) { const w = (u.text || '').trim(); if (u === t || !/^[一-龥]{2,12}$/.test(w) || dist(u.p, t.p) > 4 * h) continue; names.set(w, (names.get(w) || 0) + 1); } }
      // 参照的先后（越往后越不可靠，提醒里写明是哪一步估的）：
      //   a) 详图/剖面/大样里这个编号旁写的截面（高）；b) 编号旁写的构件名称 ↔ 构件表里同名的构件（较高）；
      //   c) 同类构件（构件表里同字母前缀，或名称同类）里、图上画的长度和这根最接近的（中）；d) 同字母前缀、编号最接近的（低）
      let ref = null;
      for (const t of texts) { if (idOf(t) !== id) continue; const tt = titleOf(t.p); if (!tt || !(tt.detail || /详图|剖面|大样/.test(tt.text))) continue; const h = t.h || 300;
        const nb = texts.filter(u => u !== t && dist(u.p, t.p) <= 6 * h).map(u => ({ u, s: parseSpec(u.text) })).filter(o => o.s && o.s.wPerM).sort((a, b) => dist(a.u.p, t.p) - dist(b.u.p, t.p))[0];
        if (nb) { ref = { spec: nb.s, name: '', level: '高', how: `「${tt.text}」里 ${id} 旁写的截面 ${nb.u.text.trim()}` }; break; } }
      if (!ref) { let best = null; for (const [nm, c] of names) for (const [sid, arr] of specMap) { const a = arr[0]; if (!a || !a.name || a.name.length < 2 || !a.spec || !a.spec.wPerM) continue;
          if (!(nm.includes(a.name) || a.name.includes(nm))) continue; const Ls = pieces.filter(p => p.id === sid && p.len > 0).map(p => p.axisLen || p.len), dL = Ls.length ? Math.abs(Math.log(med(Ls) / Lme)) : 9;
          const sc = c * 100 + Math.min(nm.length, a.name.length) - dL; if (!best || sc > best.sc) best = { sc, sid, a, nm }; }
        if (best) ref = { spec: best.a.spec, name: best.a.name, level: '较高', how: `平面图里 ${id} 旁写着“${best.nm}”，按构件表里同名的 ${best.sid}（${best.a.name} ${best.a.spec.text}）` }; }
      const pre = id.replace(/\d+[a-z]?$/, ''), num = +/(\d+)[a-z]?$/.exec(id)[1];
      // 只差末尾一个小写字母的编号（ZC90 ↔ ZC90a）：同一种构件的变体，规格按它
      if (!ref) { const base = id.replace(/[a-z]$/, ''); const sid = [...specMap.keys()].find(k => k !== id && k.replace(/[a-z]$/, '') === base && (specMap.get(k)[0] || {}).spec?.wPerM);
        if (sid) { const a = specMap.get(sid)[0]; ref = { spec: a.spec, name: a.name || '', level: '较高', how: `只差末尾字母的编号 ${sid}（${a.name || ''} ${a.spec.text}）` }; } }
      if (!ref) { const KW = /(雨[篷蓬棚]梁|檩条|系杆|拉杆|撑杆|支撑|隅撑|梁|柱)/; const myKw = [...names.keys()].map(nm => (KW.exec(nm) || [])[1]).find(Boolean); let best = null;
        for (const [sid, arr] of specMap) { const a = arr[0]; if (!a || !a.spec || !a.spec.wPerM || sid === id) continue; const m = /^([A-Z]+)-?\d+[a-z]?$/.exec(sid);
          if (!((m && m[1] === pre) || (myKw && a.name && a.name.includes(myKw)))) continue;
          const Ls = pieces.filter(p => p.id === sid && p.len > 0).map(p => p.axisLen || p.len); if (!Ls.length) continue;
          const Lc = med(Ls), d = Math.abs(Math.log(Lc / Lme)); if (!best || d < best.d) best = { d, sid, a, Lc }; }
        if (best && best.d <= Math.log(2)) ref = { spec: best.a.spec, name: best.a.name || '', level: '中', how: `同类构件里图上长度最接近的 ${best.sid}（${best.a.name || ''} ${best.a.spec.text}，图上每根约 ${m2(best.Lc)} m，这根约 ${m2(Lme)} m）的规格` }; }
      if (!ref) { let best = null;
        for (const [sid, arr] of specMap) { const m = /^([A-Z]+)-?(\d+)[a-z]?$/.exec(sid); if (!m || m[1] !== pre) continue; const a = arr[0]; if (!a || !a.spec || !a.spec.wPerM) continue;
          const d = Math.abs(+m[2] - num); if (!best || d < best.d) best = { d, sid, a }; }
        if (best) ref = { spec: best.a.spec, name: best.a.name || '', level: '低', how: `构件表里同字母、编号最接近的 ${best.sid}（${best.a.name || ''} ${best.a.spec.text}）的规格` }; }
      if (!ref) return null;
      for (let i = unlabeled.length - 1; i >= 0; i--) if (took.has(unlabeled[i])) unlabeled.splice(i, 1);
      const nearYP = got.some(g => texts.some(u => /雨[篷蓬棚]/.test(u.text || '') && dist(u.p, g.t.p) <= 15 * (g.t.h || 300)));
      const cat = /雨[篷蓬棚]/.test(ref.name) || nearYP ? '雨篷梁' : (ref.name || '');
      const how = `图上 ${id} 共 ${v.n} 处、构件表里没有规格，同一位置也没有立面/剖面写截面：规格按${ref.how}估，长度按编号旁的构件线量（量到 ${got.length} 根）`;
      for (const g of got) secParts.push({ title: g.tt, sheet: sheetOf(g.t.p), spec: ref.spec, text: ref.spec.text, len: Math.round(g.u.len / 5) * 5, vert: false, cat, st: 'q', infer: true, id, note: how, p: g.t.p, n: 1 });
      const Ls = got.map(g => g.u.len);
      return { n: got.length, how, level: ref.level, spec: ref.spec.text, wPerM: +ref.spec.wPerM.toFixed(2), Lmin: Math.round(Math.min(...Ls)), Lmax: Math.round(Math.max(...Ls)) }; }
  })();
  // 楼梯构件表里名称写“梯段/梯斜梁”的编号（如“T1 楼梯梯段 普通槽钢[25b”）：就是梯斜梁；“梯段”= 两侧各一根梯斜梁 + 踏步
  let stairFlight = false;
  // 构件表整行文字（名称、附注里的“楼梯平台梁”“楼梯平台柱”等），网页按它区分楼梯构件
  for (const arr of specMap.values()) for (const a of arr) if (a.rowText === undefined) { try { a.rowText = rowWords(a); } catch (e) { a.rowText = ''; } }
  const stairTbl = (() => { for (const [id, arr] of specMap) { const a = arr.find(a => /^(CH|H|I|L|BOX|RECT)$/.test(a.spec.kind) && /梯段|梯斜梁|楼梯斜梁/.test(rowWords(a)));
      if (a) { stairFlight = /梯段/.test(rowWords(a)); return id; } } return null; })();
  const stairId = stairTbl || (() => { const t = texts.find(t => /^\s*梯梁\s*$/.test(t.text || '')); if (!t) return null; const d = u => Math.hypot(u.p[0] - t.p[0], u.p[1] - t.p[1]); const c = texts.filter(u => /^\s*[A-Z]{1,3}\d{1,2}[a-z]?\s*$/.test(u.text || '') && d(u) < 10 * t.h).sort((a, b) => (/^\s*TL/.test(b.text) - /^\s*TL/.test(a.text)) || d(a) - d(b)); const l = c[0]; return l ? l.text.trim() : null; })();
  const footEncased = texts.some(t => /外包式柱脚|外包.*柱脚大样/.test(t.text || ''));
  const textList = [...new Set(texts.map(t => (t.text || '').trim()).filter(Boolean))];
  const weakRigid = texts.some(t => /弱向.{0,6}刚接/.test(t.text || '')) && titles.some(t => /夹层/.test(t.text));
  // 各平面视图的梁顶标高（“未注明钢梁顶标高均为6.800m”）：平面图里的柱，按上下两层平面的标高差算柱长
  const viewLevels = {}; for (const t of texts) { const m = /未注明.{0,4}梁顶面?标高均?为\s*(-?\d+\.\d{1,3})/.exec(t.text || ''); if (!m) continue; const sh = sheetOf(t.p); const tt = titles.filter(u => !u.detail && sheetOf(u.p) === sh && /平面|布置/.test(u.text)).sort((a, b) => Math.hypot(a.p[0] - t.p[0], a.p[1] - t.p[1]) - Math.hypot(b.p[0] - t.p[0], b.p[1] - t.p[1]))[0]; if (tt && Math.hypot(tt.p[0] - t.p[0], tt.p[1] - t.p[1]) < 40000) { const v = parseFloat(m[1]); if (viewLevels[tt.text] === undefined) viewLevels[tt.text] = v; if (tt.bldg && viewLevels[tt.text + '@' + tt.bldg] === undefined) viewLevels[tt.text + '@' + tt.bldg] = v; } }
  // 同一张平面里分几块夹层、各写“该夹层范围内：未注明梁顶标高均为 x”（图名没写标高）：平面上的柱（点）按离它最近的那条说明定柱顶，
  //   说明要和柱在同一张图（同一图名）里；整张图只有一条说明的同样适用。刚架柱位置的柱仍按刚架去重（app 里先查 colOnFrame）
  const colNoteTop = {}, colNotes = [];
  { const notes = colNotes; for (const t of texts) { const m = /未注明.{0,4}梁顶面?标高均?为\s*(-?\d+\.\d{1,3})/.exec(t.text || ''); if (!m) continue; // 写在图名正下方的副标题（“夹层结构施工图(二) 1:250 / 未注明梁顶标高为 8.900”）归这张图
      const sub = titles.filter(u => !u.detail && sheetOf(u.p) === sheetOf(t.p) && u.p[1] - t.p[1] > 0 && u.p[1] - t.p[1] < 4 * (u.h || 500) && Math.abs(u.p[0] - t.p[0]) < 15 * (u.h || 500)).sort((a, b) => dist(a.p, t.p) - dist(b.p, t.p))[0];
      const tt = sub || titleOf(t.p); if (!tt || tt.detail) continue; notes.push({ v: parseFloat(m[1]), p: t.p, tt, h: t.h }); }
    // 几块夹层各写一条说明时，说明管的是“它旁边那一块”：同一图里的梁按端点相连分成一块块（梁网），每条说明归离它最近的那块梁网；
    //   柱归到它所在（引线指到）的那块梁网，用那块的说明。只按柱离哪条说明近会出错（如楼梯间上层单独画的小块、说明写在小块旁边，
    //   离大夹层边上的柱反而更近）。那块梁网没有说明的，才退回按离柱最近的说明。
    const netOf = new Map(); // tt → { comps: [[seg]], noteComp: Map(note → idx) }
    const nets = tt => { if (netOf.has(tt)) return netOf.get(tt);
      const segs = pieces.filter(q => q.p0 && q.p1 && titleOf([(q.p0[0] + q.p1[0]) / 2, (q.p0[1] + q.p1[1]) / 2]) === tt).map(q => ({ a: q.p0, b: q.p1 }));
      const h0 = Math.max(...notes.filter(n => n.tt === tt).map(n => n.h || 300), 300), tol = Math.max(1000, 2 * h0);
      const par = segs.map((_, i) => i), fd = i => par[i] === i ? i : (par[i] = fd(par[i]));
      for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) { const A = segs[i], B = segs[j];
        if (Math.min(segDist(A.a, B), segDist(A.b, B), segDist(B.a, A), segDist(B.b, A)) <= tol) par[fd(i)] = fd(j); }
      const comps = new Map(); segs.forEach((q, i) => { const r = fd(i); (comps.get(r) || comps.set(r, []).get(r)).push(q); });
      const cs = [...comps.values()], near = p => { let b = -1, bd = Infinity; cs.forEach((c, i) => { for (const q of c) { const d = segDist(p, q); if (d < bd) { bd = d; b = i; } } }); return { i: b, d: bd }; };
      const noteComp = new Map(); for (const n of notes) if (n.tt === tt) noteComp.set(n, near(n.p).i);
      const o = { cs, near, noteComp, tol }; netOf.set(tt, o); return o; };
    if (notes.length) for (const l of pointLabels) { if (!COLID.test(l.id || '')) continue; const tt = titleOf(l.t.p); if (!tt || tt.detail || !/平面|布置|结构施工图/.test(tt.text) || /柱脚|锚栓|基础|屋面|立面|剖面/.test(tt.text)) continue;
      let ns = notes.filter(n => n.tt === tt).sort((a, b) => dist(a.p, l.t.p) - dist(b.p, l.t.p)); if (!ns.length) continue;
      if (new Set(ns.map(n => n.v)).size > 1) { const N = nets(tt), c0 = leaderTip(l) || l.t.p, at = N.near(c0);
        if (at.i >= 0 && at.d <= 3 * N.tol) { const own = ns.filter(n => N.noteComp.get(n) === at.i); if (own.length) { const v = own[0].v; colNoteTop[l.t.p[0] + ',' + l.t.p[1]] = { v, why: `柱所在那块夹层（梁网）旁的“该范围内未注明梁顶标高均为 ${v}”` }; continue; } } }
      const vs = new Set(ns.map(n => n.v)); colNoteTop[l.t.p[0] + ',' + l.t.p[1]] = { v: ns[0].v, why: vs.size > 1 ? `离柱最近的“该范围内未注明梁顶标高均为 ${ns[0].v}”` : `本图“未注明梁顶标高均为 ${ns[0].v}”` }; } }
  // 图名里写了标高的平面（“6.050m 设备平台一层平面布置图”“夹层平面布置图（标高 5.370）”）：没有“未注明梁顶标高”说明时，按图名的标高作本图梁顶
  for (const tt of titles) { if (tt.detail || !/平面|布置|结构(施工)?图/.test(tt.text) || /屋面|屋顶|柱脚|基础|锚栓/.test(tt.text)) continue;
    const m = /^\s*[±+]?(-?\d{1,2}\.\d{2,3})\s*[mM米]?(?![\d.])/.exec(tt.text) || /标高\s*[:：]?\s*[±+]?(-?\d{1,2}\.\d{2,3})/.exec(tt.text); if (!m) continue;
    const v = parseFloat(m[1]); if (!(v > 0.5 && v < 60)) continue;
    if (viewLevels[tt.text] === undefined) viewLevels[tt.text] = v; if (tt.bldg && viewLevels[tt.text + '@' + tt.bldg] === undefined) viewLevels[tt.text + '@' + tt.bldg] = v; }
  // 立面/剖面图里的最高标高（如刚架立面的 14.000）：平面图写“梁顶标高随坡，详见剖面”时，作为柱顶推算值
  let elevMax = null, frMax = null; for (const t of texts) { const m = /^\s*[±+]?(\d{1,2}\.\d{3})\s*m?\s*$/.exec(t.text || ''); if (!m) continue; const v = parseFloat(m[1]); if (v <= 0 || v > 60) continue; const tt = titleOf(t.p); if (!tt || !/立面|剖面/.test(tt.text) || /楼梯|梯/.test(tt.text)) continue; const fr = /刚架|钢架|框架/.test(tt.text); if (fr) frMax = Math.max(frMax ?? -1, v); if (elevMax === null || v > elevMax) elevMax = v; }
  if (frMax !== null) elevMax = frMax; // 优先取刚架/框架立面图上的柱顶标高
  // 各楼栋屋面标高：剖面/立面里大于最高楼层的标高（檐口、屋脊…），屋面层的柱顶按它们的平均值（坡屋面上各柱高低不同）
  const roofLv = {}; { const by = {}; for (const t of texts) { const m = /^\s*[±+]?(\d{1,2}\.\d{3})\s*m?\s*$/.exec(t.text || ''); if (!m) continue; const tt = titleOf(t.p); if (!tt || tt.detail || !/立面|剖面/.test(tt.text) || /楼梯|梯/.test(tt.text)) continue; const b = tt.bldg || ''; (by[b] = by[b] || new Set()).add(parseFloat(m[1])); }
    for (const [b, set] of Object.entries(by)) { const vs = [...set].filter(v => v > 0).sort((a, c) => a - c); if (!vs.length) continue; const mx = vs[vs.length - 1]; const hi = vs.filter(v => v >= mx * 0.8); roofLv[b] = { eave: hi[0], ridge: mx, avg: hi.reduce((a, c) => a + c, 0) / hi.length, list: hi }; } }
  // 钢柱柱底：短柱/基础平面里“基础顶~-0.550”（混凝土短柱到 -0.550，钢柱从这里开始）
  const steelBase = {}; for (const t of texts) { const m = /基础顶\s*[~～至]\s*(-?\d+\.\d{2,3})/.exec(t.text || ''); if (!m) continue; const v = parseFloat(m[1]); if (v < -3 || v > 0.5) continue; const b = (bldgs.length > 1 ? sheetBldg[sheetOf(t.p)] : '') || ''; if (steelBase[b] === undefined) steelBase[b] = v; }
  // 说明里写明“本图所有柱底板底标高为-0.400m”“柱底标高：-0.300”：平面图上的钢柱从这个标高起算（钢柱从柱底板底开始，不是从 ±0.000）
  for (const t of texts) { const m = /柱底(?:板底)?标高\s*(?:为|是|均为|[:：])?\s*([-−]?\d+\.\d{2,3})/.exec(t.text || ''); if (!m) continue; const v = parseFloat(m[1].replace('−', '-')); if (v < -3 || v > 0.5) continue;
    const b = (bldgs.length > 1 ? sheetBldg[sheetOf(t.p)] : '') || ''; if (steelBase[b] === undefined) steelBase[b] = v; }
  // 图上没有文字写柱底标高：按刚架立面里画的柱脚低于 ±0.000 多少（取中位数；八成以上的柱和它相差 60 mm 以内——各柱底板厚不同会差一点——而且在 50~1500 mm 之间才用）
  const frameBase = (() => { if (footOff.length < 3) return null; const q = footOff.slice().sort((a, b) => a - b), m = q[q.length >> 1], ok = q.filter(v => Math.abs(v - m) <= 60).length;
    return m >= 50 && m <= 1500 && ok >= 0.8 * q.length ? { v: -m / 1000, n: ok, of: q.length } : null; })();
  const colTopTexts = texts.filter(t => /柱顶标高\s*[:：]?\s*-?\d+\.\d{2,3}/.test(t.text || '')).map(t => ({ v: parseFloat(/(-?\d+\.\d{2,3})/.exec(t.text.replace(/^.*柱顶标高/, ''))[1]), p: t.p, h: t.h }));
  // 7.985) 编号在、线漏画：编号写在某一跨，但这一跨没画构件线；同一视图里同编号构件在同一排（同一直线上）左右两侧都有，
  //   且中间空档和一跨差不多 → 按两侧同编号构件的长度推算一根（待确认），不再要求手工输入长度
  for (let i = unmatched.length - 1; i >= 0; i--) {
    const lb = unmatched[i]; const tt = titleOf(lb.t.p); if (!tt || tt.detail) continue;
    const same = pieces.filter(p => p.id === lb.id && p.title === tt && p.p0 && p.p1 && !p.how); if (same.length < 2) continue;
    let made = null;
    for (const H of [true, false]) {
      const perp = p => H ? p.p0[1] : p.p0[0];
      const row = same.filter(p => (H ? Math.abs(p.p0[1] - p.p1[1]) : Math.abs(p.p0[0] - p.p1[0])) < 30 && Math.abs(perp(p) - (H ? lb.c[1] : lb.c[0])) <= Math.max(1.5 * lb.t.h, 800));
      if (row.length < 2) continue;
      const u = H ? lb.c[0] : lb.c[1];
      const iv = row.map(p => { const a = H ? p.p0[0] : p.p0[1], b = H ? p.p1[0] : p.p1[1]; return { p, lo: Math.min(a, b), hi: Math.max(a, b) }; });
      if (iv.some(o => u >= o.lo - 200 && u <= o.hi + 200)) continue;
      const left = iv.filter(o => o.hi <= u).sort((a, b) => b.hi - a.hi)[0], right = iv.filter(o => o.lo >= u).sort((a, b) => a.lo - b.lo)[0];
      if (!left || !right || Math.abs(perp(left.p) - perp(right.p)) > 50) continue;
      const Ls = iv.map(o => o.hi - o.lo).sort((a, b) => a - b), typ = Ls[Ls.length >> 1], gap = right.lo - left.hi;
      if (gap < 0.7 * typ || gap > 1.4 * typ) continue;
      const w = perp(left.p), avg = f => ((left.p[f] || 0) + (right.p[f] || 0)) / 2;
      made = { id: lb.id, len: avg('len'), axisLen: avg('axisLen'), clearLen: avg('clearLen'), ends: left.p.ends, segCount: 1, run: null, label: lb, sheet: lb.sheet, title: tt, layer: left.p.layer,
        p0: H ? [left.hi, w] : [w, left.hi], p1: H ? [right.lo, w] : [w, right.lo], how: 'gap' };
      break;
    }
    if (made) { pieces.push(made); unmatched.splice(i, 1); }
  }
  // 7.99) 详图放大画的地方（楼梯平面、节点大样常按 1:30、1:20 画在 1:100 的图里）：用附近尺寸标注的“图上距离 ÷ 标注数值”求放大倍数，
  //   附近（同一张图、2 万以内最近的 10 个标注里）七成以上倍数一致、且是常用比例倍数（不是 1）时，这一处量出的长度除以这个倍数
  { const KS = [0.5, 2, 2.5, 3, 4, 5, 10, 20, 25, 50];
    // 只看同一个视图（同一图名下）的标注：大立面上方贴着的节点放大图，标注是放大的，但和立面本身无关
    const dimSh = dimsK.map(d => ({ d, sh: sheetOf(d.p), tt: titleOf(d.p) }));
    const localK = (m, tt) => { const sh = sheetOf(m); const near = dimSh.filter(o => o.sh === sh).map(o => ({ k: o.d.k, r: dist(o.d.p, m) })).filter(o => o.r <= 20000).sort((a, b) => a.r - b.r).slice(0, 10);
      if (near.length < 3) return 1; const k0 = KS.concat([1]).map(kk => ({ kk, n: near.filter(o => Math.abs(o.k - kk) / kk <= 0.03).length })).sort((a, b) => b.n - a.n)[0];
      return k0.kk !== 1 && k0.n >= 0.7 * near.length ? k0.kk : 1; };
    const scaled = new Map();
    const all = pieces.concat(unlabeled).filter(o => o.p0 && o.p1 && !o.scaleK), kOf = new Map();
    for (const o of all) { const k = localK([(o.p0[0] + o.p1[0]) / 2, (o.p0[1] + o.p1[1]) / 2], o.title); if (k !== 1) kOf.set(o, k); }
    // 和同一图里没放大的构件首尾相接、在同一条直线上的（如长立面里一排系杆，旁边贴着几个放大的节点图），本身不在放大图里，不换算
    if (kOf.size) { const hz = o => Math.abs(o.p0[1] - o.p1[1]) < 30, vt = o => Math.abs(o.p0[0] - o.p1[0]) < 30;
      const touch = (a, b) => (hz(a) && hz(b) && Math.abs(a.p0[1] - b.p0[1]) < 50 || vt(a) && vt(b) && Math.abs(a.p0[0] - b.p0[0]) < 50) && [a.p0, a.p1].some(e => [b.p0, b.p1].some(f => dist(e, f) < 1500));
      const byT = new Map(); for (const o of all) if (o.title && (hz(o) || vt(o))) (byT.get(o.title) || byT.set(o.title, []).get(o.title)).push(o);
      let ch = true; while (ch) { ch = false;
        for (const [o] of kOf) { const ns = byT.get(o.title); if (!ns || !(hz(o) || vt(o))) continue; const same = ns.filter(b => b.id === o.id); if (same.filter(b => !kOf.has(b)).length < 0.5 * same.length) continue;
          if (same.some(b => b !== o && !kOf.has(b) && touch(o, b))) { kOf.delete(o); ch = true; } } } }
    for (const [o, k] of kOf) {
      // 未缩放线与独立的同号加工尺寸相符时，禁止附近节点局部比例污染平面。
      const dl = specMap.get(o.id)?.find(v=>v.crane)?.detailLength;
      if (dl && !o.title?.detail && Math.abs(o.len/dl-1)<0.03 && Math.abs(o.len/k/dl-1)>0.2) {
        o.scaleRejected = k;
        continue;
      }
      o.scaleK = k; for (const f of ['len', 'axisLen', 'clearLen']) if (typeof o[f] === 'number') o[f] = o[f] / k;
      const key = (o.id || '无编号') + '|' + k; scaled.set(key, (scaled.get(key) || 0) + 1); }
    for (const [key, n] of scaled) { const [id, k] = key.split('|'); warnings.push(`${id}：有 ${n} 段画在放大的详图里（附近尺寸标注显示图上按 ${k} 倍画），长度已按 1/${k} 换算，请核对`); } }
  // 雨篷/雨棚图里写了梁截面（H 型钢等），但梁没有编号（只写“雨篷梁”）：给自检用，网页核对这张图有没有算到梁
  const canopyTxt = titles.filter(t => !t.detail && /雨[篷蓬棚]/.test(t.text)).map(t => ({ title: t.text, bldg: t.bldg || '',
    specs: [...new Set(texts.filter(x => titleOf(x.p) === t).map(x => (x.text || '').trim()).filter(s0 => { const sp = parseSpec(s0); return sp && /^(H|H2|I|BOX|HN)$/.test(sp.kind); }))] })).filter(o => o.specs.length);
  // 7.995) 剖面图“F-F剖面图”是从哪张图上剖的：那张图上成对写的剖切号“F”（同字高、不是轴号）所在的图。
  //   用途：室外钢梯平面里剖出来的剖面也算室外钢梯；楼梯平面里剖出来的剖面也算楼梯
  const secParent = {};
  { const LET1 = /^(\d+\/)?[A-Z]{1,2}$|^\d{1,3}$/, axisT = new Set(), vt0 = new Map();
    for (const t of texts) { const v = titleOf(t.p); if (v) (vt0.get(v) || vt0.set(v, []).get(v)).push(t); }
    for (const ts of vt0.values()) for (const horiz of [true, false]) for (const u of bubbleRow(ts, LET1, horiz)) for (const t of ts) if (t.p === u.p) axisT.add(t);
    for (const tt of titles) { const m = /^\s*([A-Z0-9]{1,2})\s*[-－—]\s*\1\s*剖面/.exec(tt.text); if (!m) continue;
      const by = new Map(); for (const t of texts) { if ((t.text || '').trim() !== m[1] || axisT.has(t) || /AXIS|轴/i.test((t.layer || '') + '|' + (t.blk || ''))) continue; const v = titleOf(t.p); if (!v || v === tt) continue; (by.get(v) || by.set(v, []).get(v)).push(t); }
      const par = [...by].filter(([, ts]) => ts.length >= 2 && ts.length <= 4 && ts.every(t => Math.abs(t.h - ts[0].h) <= 0.1 * ts[0].h)).map(([v]) => v.text);
      if (par.length) secParent[tt.text] = [...new Set(par)]; } }
  // 7.996) 楼板说明：平面图图名正下方（或图内）写了“楼板厚度150mm / 组合楼板 / 楼承板 / 压型钢板”的，这张图的梁上有混凝土楼板，梁上要算栓钉
  const slabViews = [];
  //   “XX梁平面布置图”下方单独一块“楼板说明: / 板厚100mm”（离图名稍远，常在图名右下）也算；“重载屋面…梁平面布置图”写了板厚的是混凝土屋面板，同样算
  { const SLAB = /楼板厚|板厚\s*[:：]?\s*\d|组合楼板|楼承板|压型钢板|现浇(钢筋)?混凝土(楼)?板|混凝土楼板|楼板说明/;
    const planT = titles.filter(t => !t.detail && /平面|布置/.test(t.text));
    const nearestPlan = x => { let b = null, bd = Infinity; for (const u of planT) { const dy = u.p[1] - x.p[1], dx = x.p[0] - u.p[0]; if (dy < -80 * (u.h || 500) || dy > 20 * (u.h || 500) || Math.abs(dx) > 300 * (u.h || 500)) continue; /* 平面图画在图名上方（说明常写在图内），或说明在图名右下 */ const d = Math.hypot(dx, dy); if (d < bd) { bd = d; b = u; } } return b; };
    for (const t of titles) { if (t.detail || !/平面|布置/.test(t.text) || /立面|剖面|檩条|支撑|柱脚|锚栓|地脚螺栓|预埋螺栓|基础|荷载/.test(t.text) || (/屋面/.test(t.text) && !/梁平面/.test(t.text))) continue; const h = t.h || 500;
      const hit = texts.find(x => SLAB.test(x.text || '') && ((x.p[1] < t.p[1] - 0.2 * h && x.p[1] > t.p[1] - 6 * h && x.p[0] > t.p[0] - 3 * h && x.p[0] < t.p[0] + 25 * h) || titleOf(x.p) === t || (/梁平面/.test(t.text) && nearestPlan(x) === t)));
      if (hit) slabViews.push({ text: t.text, bldg: t.bldg || '', note: (hit.text || '').trim().slice(0, 30) }); }
    // 楼板说明只写在同一区域的某一张平面上（如“办公区域12.900m标高梁平面”“重载屋面一底层柱平面”里写“此范围板厚100mm”）：
    //   同一区域（图名去掉“底层/二层/4.330m标高/柱/梁平面布置图”后相同）的各层梁平面都有楼板
    const zoneOf = x => (x || '').replace(/\s+/g, '').replace(/(底层|首层|[一二三四五六七八九十\d]+层)?([\d.]+m?标高)?(柱|梁|结构)?平面(布置)?图.*$/, '');
    const zones = new Set(); for (const x of texts) { if (!SLAB.test(x.text || '')) continue; const u = nearestPlan(x); if (u) { const z = zoneOf(u.text); if (z.length >= 2) zones.add(z + '|' + (u.bldg || '')); } }
    for (const t of titles) { if (t.detail || !/梁平面/.test(t.text) || slabViews.some(v => v.text === t.text && v.bldg === (t.bldg || '')) || !zones.has(zoneOf(t.text) + '|' + (t.bldg || ''))) continue;
      slabViews.push({ text: t.text, bldg: t.bldg || '', note: `同区域（${zoneOf(t.text)}）平面里写了楼板说明/板厚` }); } }
  // 栓钉规则从图上读：直径（“栓钉Φ19”“M16栓钉”，或“剪力钉规格”表头下面那格“M16*100”“Φ19, h=90”）、间距（“2排@200”“剪力钉@250”）、
  //   排数（“2排@200”；栓钉详图只画“一排”→1 排；“一排”“二排”都画了又没写几排 → 按梁翼缘宽分）
  const stud = { d: null, s: null, rows: null, byWidth: false, src: [] };
  { const DIA = /(?:栓钉|焊钉|剪力钉)[^\d\n]{0,8}(?:Φ|φ|ф|%%c|M|d\s*=?)\s*(1[0-9]|2[0-5])(?!\d)/i, DIA2 = /(?:Φ|φ|ф|%%c|M)\s*(1[0-9]|2[0-5])(?!\d)[^\n]{0,10}(?:栓钉|焊钉|剪力钉)/i;
    for (const x of texts) { const s0 = x.text || '', m = DIA.exec(s0) || DIA2.exec(s0); if (m) { stud.d = +m[1]; stud.src.push(s0.trim().slice(0, 24)); break; } }
    if (!stud.d) for (const hd of texts.filter(x => /(栓钉|焊钉|剪力钉)\s*规格/.test(x.text || ''))) { const h = hd.h || 300;
      const below = texts.filter(x => x !== hd && Math.abs(x.p[0] - hd.p[0]) < 5 * h && x.p[1] < hd.p[1] && x.p[1] > hd.p[1] - 6 * h).sort((a, b) => b.p[1] - a.p[1]);
      const hit = below.find(x => /^\s*(?:Φ|φ|ф|%%c|M)\s*(1[0-9]|2[0-5])(?!\d)/i.test(x.text || '')); if (hit) { stud.d = +/(1[0-9]|2[0-5])/.exec(hit.text)[1]; stud.src.push(`${hd.text.trim()} ${hit.text.trim()}`.slice(0, 30)); break; } }
    for (const x of texts) { const s0 = x.text || ''; let m = /(\d)\s*排\s*@\s*(\d{2,3})(?!\d)/.exec(s0); if (m && stud.rows == null) { stud.rows = +m[1]; stud.s = +m[2]; stud.src.push(s0.trim().slice(0, 20)); }
      m = /(?:栓钉|焊钉|剪力钉)[^@\n]{0,16}@\s*(\d{2,3})(?!\d)/.exec(s0); /* “剪力钉@250”“栓钉Φ16x115@305” */ if (m && stud.s == null) { stud.s = +m[1]; stud.src.push(s0.trim().slice(0, 20)); } }
    const det = texts.filter(x => /(栓钉|焊钉|剪力钉).{0,6}(详图|大样|节点)/.test(x.text || '')), nb = det.flatMap(dt => texts.filter(x => dist(x.p, dt.p) < 15000));
    const has1 = nb.some(x => /^\s*(一排|单排)\s*$/.test(x.text || '')), has2 = nb.some(x => /^\s*(二排|两排|双排)\s*$/.test(x.text || ''));
    if (stud.rows == null) { if (has1 && has2) stud.byWidth = true; else if (has1) stud.rows = 1; else if (has2) stud.rows = 2; }
    // 只写汉字排数的“二排 @200”（节点选用表里的格子）：图上没有分一排/二排的栓钉详图时才用它定排数
    if (stud.rows == null && !stud.byWidth && texts.some(x => /^\s*(二|两|双)\s*排\s*@\s*\d{2,3}\s*$/.test(x.text || ''))) { const x = texts.find(x => /^\s*(二|两|双)\s*排\s*@\s*(\d{2,3})\s*$/.test(x.text || '')); stud.rows = 2; stud.s = stud.s ?? +/@\s*(\d{2,3})/.exec(x.text)[1]; stud.src.push(x.text.trim()); }
    // 节点选用表里每张表有自己的“剪力钉规格”（框架梁表 Φ19、次梁表 Φ16）：表里每行左边写的构件编号按这张表的直径，排数、间距按这一行（“一排 @200”“二排 @200”）
    stud.byId = {};
    for (const hd of texts.filter(x => /(栓钉|焊钉|剪力钉)\s*规格/.test(x.text || ''))) { const h = hd.h || 300;
      const below = texts.filter(x => x !== hd && Math.abs(x.p[0] - hd.p[0]) < 5 * h && x.p[1] < hd.p[1] && x.p[1] > hd.p[1] - 6 * h).sort((a, b) => b.p[1] - a.p[1]);
      const hit = below.find(x => /^\s*(?:Φ|φ|ф|%%c|M)\s*(1[0-9]|2[0-5])(?!\d)/i.test(x.text || '')); if (!hit) continue; const d0 = +/(1[0-9]|2[0-5])/.exec(hit.text)[1];
      // 这张表的行：表头下面同一列里一行接一行的“二排 @200”这类格子，行距断开（超过 4 倍字高）就是表结束
      const cells = texts.filter(x => Math.abs(x.p[0] - hd.p[0]) < 5 * h && x.p[1] < hit.p[1] && /排\s*@|^\s*@\s*\d/.test(x.text || '')).sort((a, b) => b.p[1] - a.p[1]);
      let yPrev = hit.p[1]; for (const c of cells) { if (yPrev - c.p[1] > 4 * h) break; yPrev = c.p[1];
        const idT = texts.find(x => Math.abs(x.p[1] - c.p[1]) < 0.6 * h && x.p[0] < hd.p[0] - 10 * h && x.p[0] > hd.p[0] - 80 * h && /^\s*[A-Z]{1,5}-?\d{1,5}[a-zA-Z]?\s*$/.test(x.text || '') && !/^[HM]\d/.test(x.text.trim()));
        const cm = /([一二两双单1-4])\s*排\s*@\s*(\d{2,3})/.exec(c.text || ''), nr = cm ? ({ 一: 1, 单: 1, 二: 2, 两: 2, 双: 2 }[cm[1]] || +cm[1]) : null;
        if (idT) stud.byId[idT.text.trim()] = { d: d0, rows: nr, s: cm ? +cm[2] : null }; } } }
  // 7.99) 上下两层平面图里同一位置的柱（如设备平台：一层平面标 GZ1、二层平面同一位置标 GZ2）：上层柱站在下层柱顶上，柱长从下层平面的标高起算。
  //   位置用柱编号旁边画的柱截面（柱图层上的小方框）的中心，不用编号文字的位置；两张平面按共同的数字轴号定左右偏移（各轴偏移一致才比），
  //   有共同字母轴按字母轴定上下，没有就按柱截面中心上下错开量的众数；一对一配对，中心相差不超过柱截面宽的一半才算同一位置。
  //   柱编号旁找不到柱截面的不判（没有依据就不当作叠放）。
  const colStack = [], colStackDbg = [], colFree = [];
  { const COLID = /^(G|T|M|K|S|SQ|GK|DZ)?Z\d|^GZ|^KZ|^GKZ|^SQZ|^KFZ/, NUMRE = /^\d{1,3}$/, LETRE = /^(\d+\/)?[A-Z]{1,2}$/;
    // 图名没写标高、只在图里写“未注明梁顶标高均为 x”的夹层/楼层图（“夹层结构施工图(一)(二)”）：按说明的标高排上下层，梁上起柱的起点取下层图里离那个位置最近的说明标高
    const noteLv = tt => { const vs = colNotes.filter(n => n.tt === tt).map(n => n.v); return vs.length ? Math.max(...vs) : undefined; };
    const lvT = tt => viewLevels[tt.text] !== undefined ? viewLevels[tt.text] : noteLv(tt);
    // 离这个位置最近的两条说明写的标高不同、远近又差不多（第二近的不到最近的 2 倍远；狭长的区域说明常写在中段，离端部反而远）：分不清归哪条，取低的（柱更长，偏保守），并标出来
    let lvAmb = null; const lvAt = (tt, q) => { lvAmb = null; if (viewLevels[tt.text] !== undefined) return viewLevels[tt.text]; const ns = colNotes.filter(n => n.tt === tt).sort((a, b) => dist(a.p, q) - dist(b.p, q)); if (!ns.length) return undefined;
      const d0 = dist(ns[0].p, q), alt = ns.filter(n => n.v !== ns[0].v && dist(n.p, q) < 2 * d0); if (!alt.length) return ns[0].v;
      const lo = Math.min(ns[0].v, ...alt.map(n => n.v)); lvAmb = [...new Set([ns[0].v, ...alt.map(n => n.v)])].sort((a, b) => a - b); return lo; };
    const plansL = titles.filter(t => !t.detail && /平面|布置|结构施工图/.test(t.text) && !/立面|剖面|详图|大样|节点|示意|柱脚|锚栓|基础|屋面/.test(t.text) && lvT(t) !== undefined);
    const byV = new Map(); for (const l of pointLabels) { if (!COLID.test(l.id)) continue; const tt = titleOf(l.t.p); if (tt && plansL.includes(tt)) (byV.get(tt) || byV.set(tt, []).get(tt)).push(l); }
    if (byV.size >= 2) {
      const sqs = []; for (const g of lines) { if (!/柱|COL/i.test(g.layer || '')) continue; const P = g.pts || []; if (P.length < 4 || !(g.closed || dist(P[0], P[P.length - 1]) < 5)) continue;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of P) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
        const w = x1 - x0, h = y1 - y0; if (w < 100 || h < 100 || w > 1500 || h > 1500 || Math.abs(w - h) > 0.6 * Math.max(w, h)) continue; sqs.push({ c: [(x0 + x1) / 2, (y0 + y1) / 2], w: Math.min(w, h) }); }
      const symOf = l => { const tp = leaderTip(l), at = tp || l.t.p, R0 = tp ? Math.max(600, 2 * (l.t.h || 300)) : Math.max(2500, 6 * (l.t.h || 300)); let b = null; for (const q of sqs) { const d = dist(q.c, at); if (d <= R0 && (!b || d < b.d)) b = { q, d }; } return b ? b.q : null; }; // 有引线的按引线指到的那个柱截面
      const sym = new Map(); for (const Ls of byV.values()) for (const l of Ls) { const q = symOf(l); if (q) sym.set(l, q); }
      const vtx = new Map(); for (const t of texts) { const tt = titleOf(t.p); if (tt && byV.has(tt)) (vtx.get(tt) || vtx.set(tt, []).get(tt)).push(t); }
      const med = a => { const q = a.slice().sort((x, y) => x - y); return q.length ? q[q.length >> 1] : null; };
      const axesOf = tt => { const vt = vtx.get(tt) || [], N = new Map(), Lt = new Map();
        for (const u of bubbleRow(vt, NUMRE, true, 2)) (N.get(u.s) || N.set(u.s, []).get(u.s)).push(u.c[0]);
        for (const u of bubbleRow(vt, LETRE, false, 2)) (Lt.get(u.s) || Lt.set(u.s, []).get(u.s)).push(u.c[1]);
        return { N: new Map([...N].map(([k, v]) => [k, med(v)])), Lt: new Map([...Lt].map(([k, v]) => [k, med(v)])) }; };
      const ax = new Map([...byV.keys()].map(tt => [tt, axesOf(tt)])), best = new Map(), cmpLo = new Map();
      for (const [up, Lu0] of byV) for (const [lo, Ll0] of byV) {
        if (lo === up || !(lvT(lo) < lvT(up) - 1) || (up.bldg || '') !== (lo.bldg || '')) continue;
        const Lu = Lu0.filter(l => sym.has(l)), Ll = Ll0.filter(l => sym.has(l)); if (!Lu.length || !Ll.length) continue;
        const A = ax.get(up), B = ax.get(lo);
        const dxs = [...A.N].filter(([k]) => B.N.has(k)).map(([k, x]) => x - B.N.get(k));
        // 两张图都没标轴号（房中房这类小平面）：拿柱截面的排列对，上层八成以上的柱能同时对上下层的柱才算对准
        let byPat = null; if (!A.N.size && !B.N.size && Lu.length >= 4 && Ll.length >= 4 && Lu.length * Ll.length <= 40000) { const cnt = new Map();
          for (const u of Lu) for (const l of Ll) { const k = Math.round((sym.get(u).c[0] - sym.get(l).c[0]) / 40) + ',' + Math.round((sym.get(u).c[1] - sym.get(l).c[1]) / 40); cnt.set(k, (cnt.get(k) || 0) + 1); }
          const top = [...cnt].sort((a, b) => b[1] - a[1])[0]; if (top && top[1] >= 0.8 * Lu.length) byPat = top[0].split(',').map(v => +v * 40); }
        if (!dxs.length && !byPat) continue;
        if (byPat) dxs.push(byPat[0]); const dx = med(dxs); if (dxs.some(v => Math.abs(v - dx) > 50)) continue; // 两张图比例或排法不同，不比
        const dys = [...A.Lt].filter(([k]) => B.Lt.has(k)).map(([k, y]) => y - B.Lt.get(k));
        let dy = byPat ? byPat[1] : dys.length && !dys.some(v => Math.abs(v - med(dys)) > 50) ? med(dys) : null;
        if (dy === null) { const cnt = new Map();
          for (const u of Lu) for (const l of Ll) { const cu = sym.get(u).c, cl = sym.get(l).c; if (Math.abs(cu[0] - dx - cl[0]) > 150) continue; const k = Math.round((cu[1] - cl[1]) / 50); cnt.set(k, (cnt.get(k) || 0) + 1); }
          const top = [...cnt].sort((a, b) => b[1] - a[1])[0]; if (!top || top[1] < Math.max(2, 0.3 * Math.min(Lu.length, Ll.length))) continue; dy = top[0] * 50; }
        (cmpLo.get(up) || cmpLo.set(up, new Set()).get(up)).add(lo.text);
        const pairs = [];
        for (const u of Lu) for (const l of Ll) { const su = sym.get(u), sl = sym.get(l), d = Math.hypot(su.c[0] - dx - sl.c[0], su.c[1] - dy - sl.c[1]); if (d <= Math.max(100, 0.5 * Math.min(su.w, sl.w))) pairs.push({ u, l, d }); }
        pairs.sort((a, b) => a.d - b.d); const uU = new Set(), uL = new Set();
        for (const { u, l } of pairs) { if (uU.has(u) || uL.has(l)) continue; uU.add(u); uL.add(l);
          const lv = lvAt(lo, l.t.p), prev = best.get(u); if (lv !== undefined && (!prev || lv > prev.lv)) best.set(u, { lv, below: lo.text, belowId: l.id }); }
        // 下层平面同一位置没有柱、但有梁穿过（梁上起柱，如平台次柱站在下层平台梁上）：柱从下层平面的标高起算
        const bms = pieces.filter(p => p.p0 && p.p1 && titleOf(p.p0) === lo && !COLID.test(p.id || '') && !/支撑|撑|拉条|系杆/.test(p.layer || '') && (/梁|BEAM/i.test(p.layer || '') || /L\d/i.test(p.id || '')));
        let onB = 0;
        for (const u of Lu) { if (uU.has(u)) continue; const su = sym.get(u), q = [su.c[0] - dx, su.c[1] - dy], tol = Math.max(100, 0.5 * su.w);
          let bb = null; for (const p of bms) { const d = segDist(q, { a: p.p0, b: p.p1 }); if (d <= tol && (!bb || d < bb.d)) bb = { p, d }; }
          if (!bb) continue; const lvLo = lvAt(lo, q), amb = lvAmb; if (lvLo === undefined || lvLo >= lvT(up) - 1) continue; onB++; const prev = best.get(u); if (!prev || lvLo > prev.lv) best.set(u, { lv: lvLo, below: lo.text, belowId: bb.p.id, onBeam: true, amb }); }
        colStackDbg.push({ up: up.text, lo: lo.text, dx, dy, paired: uU.size, onBeam: onB, upN: Lu.length, loN: Ll.length, upFree: Lu.filter(u => !uU.has(u)).map(u => ({ id: u.id, c: sym.get(u).c, w: sym.get(u).w })) });
      }
      for (const [u, b] of best) colStack.push({ id: u.id, p: u.t.p, title: titleOf(u.t.p)?.text, ...b });
      // 上层平面的柱：下层平面同一位置既没柱也没梁、或者柱编号旁找不到柱截面方框 —— 支承关系没有依据：网页仍按落地计入，但列入提醒
      for (const [up, los] of cmpLo) for (const u of (byV.get(up) || [])) { if (best.has(u)) continue; colFree.push({ id: u.id, p: u.t.p, title: up.text, los: [...los], why: sym.has(u) ? 'free' : 'nosym' }); }
    } }
  // 吊车梁布置图里每跨都有、没写规格的附属件编号（如 CL-9 在中柱两条吊车梁之间、AL-9 在边列吊车梁外侧）：图集吊车梁的制动/辅助构件，
  //   列出来给 app 按“制动构件”估重（待确定）
  const craneAux = (() => { const crT = new Map(); for (const l of labels) if (specMap.get(l.id)?.some(a => a.est)) { const tt = titleOf(l.t.p); if (tt) crT.set(tt, (crT.get(tt) || 0) + 1); }
    const t0 = [...crT].sort((a, b) => b[1] - a[1])[0]?.[0]; if (!t0) return [];
    const m = new Map(); for (const t of texts) { const s0 = (t.text || '').trim(), mm = /^([A-Z]{1,2}L)-(\d{1,2})$/.exec(s0); if (!mm || specMap.has(s0) || titleOf(t.p) !== t0) continue;
      const o = m.get(s0) || m.set(s0, { id: s0, n: 0, L: +mm[2] * 1000, ys: [] }).get(s0); o.n++; o.ys.push(Math.round(t.p[1])); }
    return [...m.values()].filter(o => o.n >= 4 && o.L >= 3000 && o.L <= 36000).map(o => ({ id: o.id, n: o.n, L: o.L, lines: new Set(o.ys.map(y => Math.round(y / 1000))).size, title: t0.text })); })();
  // 编号沿某根线（多是轴线）写、旁边没有单独画构件线（如雨篷梁 YPL1 只在轴线上写编号）：
  //   顺着文字方向，在同一张图里找两侧离文字最近、和它垂直、已量到的构件（如雨篷两边的系杆），两者之间的距离就是这根构件的长度（推算）
  function bracketLen(l) { const t = l.t, tt = titleOf(t.p); if (!tt) return null; const c = textCenter(t), u = [Math.cos(t.rot || 0), Math.sin(t.rot || 0)], h = t.h || 300;
    // 文字要写在一根和它同向的长线（轴线等）上或紧挨着：柱子这类点状编号不用这个办法
    const onLine = segs.some(q => q.L > 3000 && Math.abs(((q.b[0] - q.a[0]) * u[0] + (q.b[1] - q.a[1]) * u[1]) / q.L) > 0.995 && Math.abs((c[0] - q.a[0]) * (q.b[1] - q.a[1]) - (c[1] - q.a[1]) * (q.b[0] - q.a[0])) / q.L < 1.2 * h
      && ((c[0] - q.a[0]) * (q.b[0] - q.a[0]) + (c[1] - q.a[1]) * (q.b[1] - q.a[1])) / (q.L * q.L) > 0 && ((c[0] - q.a[0]) * (q.b[0] - q.a[0]) + (c[1] - q.a[1]) * (q.b[1] - q.a[1])) / (q.L * q.L) < 1);
    if (!onLine) return null;
    let lo = null, hi = null;
    for (const p of pieces) { if (!p.p0 || !p.p1 || p.title !== tt || p.id === l.id) continue; const v = [p.p1[0] - p.p0[0], p.p1[1] - p.p0[1]], L = Math.hypot(v[0], v[1]); if (L < 1000) continue;
      if (Math.abs(v[0] * u[0] + v[1] * u[1]) / L > 0.05) continue; // 要和文字方向垂直
      const den = u[0] * v[1] - u[1] * v[0], w = [p.p0[0] - c[0], p.p0[1] - c[1]], sAlong = (w[0] * v[1] - w[1] * v[0]) / den, tp = (w[0] * u[1] - w[1] * u[0]) / den;
      if (tp < -0.02 || tp > 1.02) continue; // 文字所在的那条线要穿过这根构件
      if (sAlong < -0.5 * h && (!lo || sAlong > lo.s)) lo = { s: sAlong, p }; if (sAlong > 0.5 * h && (!hi || sAlong < hi.s)) hi = { s: sAlong, p }; }
    if (!lo || !hi) return null; const len = hi.s - lo.s; if (len < 1500 || len > 30000) return null;
    return { len: Math.round(len / 5) * 5, a: lo.p.id, b: hi.p.id }; }
  // 钢平台花纹钢板（电柜平台、设备平台、检修平台的平面布置图里写“-6花纹钢板”“5厚花纹钢板”）：
  //   平台板一般不单独画、不编号，按这张平面图里平台的外轮廓算面积：取图里顺主方向的长线（不含轴线、标注、文字），
  //   按横向位置分成几道，覆盖长度够长（≥ 最长一道的一半）的几道里最外两道之间就是平台宽，两道外边线覆盖的长度平均就是平台长
  //   （中间断开的地方，如“取消某轴间平台”，不算）。算出的是推算项，列在红框里
  // 一张图代表几处（通用）：图名或图里写了“B/D轴”“1轴(47轴)”“47轴同1轴”“与 X 轴等同/对称/镜像/反向”“本图适用于 X、Y 轴”，
  //   或者轴号圈里并排写了两根轴（“C D”）——这张图画一处、代表几处，图里的构件按处数乘。
  //   另外把图里所有“同/等同/参见/对称/镜像/反向”这类说法都记下来，没变成乘数的放进自检，让人核对（漏乘已经出过两次）
  const AXT = '(?:\\d{1,3}|[A-Z]{1,2})';
  const viewMult = [], equivNotes = [];
  { const axOfTitle = new Map(); for (const tt of titles) { const m = new RegExp('^\\s*[（(]?\\s*(' + AXT + ')\\s*轴').exec(tt.text || ''); if (m) axOfTitle.set(tt, m[1]); }
    const titleAxes = new Set([...axOfTitle.values()]);
    const EQ = /等同|同(?!时|一|样|心|步|规格|截面|编号|上|前|下|本|理)|参见|参照|对称|镜像|反向|反手|适用于|用于/;
    const byT = new Map(); for (const u of texts) { const x = (u.text || '').trim(); if (!x || x.length > 60 || !EQ.test(x) || !new RegExp(AXT + '\\s*轴').test(x)) continue; const tt = titleOf(u.p); if (!tt || tt.detail && !/立面|剖面|平面|布置/.test(tt.text)) continue; (byT.get(tt) || byT.set(tt, []).get(tt)).push(x); }
    for (const tt of titles) { if (tt.detail) continue; const tx = tt.text || ''; const own = axOfTitle.get(tt); const extra = new Set(), why = [];
      // 图名里括号写的另一根轴：“1轴(47轴)立面图”“A(E)轴…”
      { const m = new RegExp('^\\s*(' + AXT + ')\\s*轴?\\s*[（(]\\s*(' + AXT + '(?:\\s*[、,，/]\\s*' + AXT + ')*)\\s*轴?\\s*(?:同)?\\s*[)）]').exec(tx); if (m) { for (const a of m[2].split(/\s*[、,，\/]\s*/)) extra.add(a); why.push(`图名“${tx}”括号里写了 ${m[2]} 轴`); } }
      // 图名开头并列写了几根轴：“A轴、R轴柱间支撑布置图”“1、41轴墙面檩条布置图”——一张图代表这几根轴，按轴数乘
      { const SEP = '\\s*轴?\\s*[、,，和及与]\\s*', m = new RegExp('^\\s*(' + AXT + ')' + SEP + '(' + AXT + '(?:' + SEP + AXT + ')*)\\s*轴').exec(tx);
        if (m) { const axs = m[2].split(new RegExp(SEP)).map(a => a.replace(/轴/g, '').trim()).filter(Boolean); let n0 = extra.size; for (const a of axs) extra.add(a); if (extra.size > n0) why.push(`图名“${tx}”写了 ${[m[1], ...axs].join('、')} 轴`); } }
      // 图名或图里的说明：“47轴同1轴”“B轴等同D轴”“与 A 轴对称”“本图适用于 1、47 轴”
      for (const x of [tx, ...(byT.get(tt) || [])]) { if (!EQ.test(x)) continue; const axs = [...x.matchAll(new RegExp('(' + AXT + ')\\s*(?=轴)', 'g'))].map(m => m[1]); if (axs.length < 1) continue;
        const add = axs.filter(a => a !== own); if (!own && axs.length < 2) continue; let n0 = extra.size; for (const a of add) extra.add(a); if (extra.size > n0) why.push(`图上写了“${x.slice(0, 30)}”`); equivNotes.push({ title: tx, text: x.slice(0, 40), used: extra.size > n0 }); }
      // 另有专门的图画了那根轴（如既有“1轴立面”又有“47轴立面”）：那根轴已经单独算了，不再乘
      for (const a of [...extra]) if (a === own || titles.some(t2 => t2 !== tt && axOfTitle.get(t2) === a && (t2.text || '').replace(/^.*?轴/, '') === tx.replace(/^.*?轴/, ''))) extra.delete(a);
      if (extra.size && !tt.wallCols) viewMult.push({ title: tx, k: 1 + extra.size, axes: [own, ...extra].filter(Boolean).join('、'), why: why.join('；') }); }
    // 没挂在任何视图标题上的说明（如总说明里的“XX轴与YY轴对称”）也记下来给自检
    for (const u of texts) { const x = (u.text || '').trim(); if (!x || x.length > 60 || !EQ.test(x) || !new RegExp(AXT + '\\s*轴.{0,6}(?:等同|同|对称|镜像|反向)').test(x)) continue; if (!titleOf(u.p)) equivNotes.push({ title: '', text: x.slice(0, 40), used: false }); } }
  const platPlate = (() => { const out = []; const HX = /(DIM|标注|轴|AXIS|TEXT|文字|说明|表格|TAB|TK|图框|PUB|HATCH|填充|引线|LEAD|符号|DEFPOINTS|^_TCH|THIN|焊缝|WELD|NUM|DOT|DASH|虚|CENTER|中心|HIDDEN)/i;
    const thkOf = s => { const m = /^\s*-\s*(\d{1,2})\s*(?:花纹钢?板|(?:pattern(?:ed)?|chequered|checkered|checker)[\s-]*(?:steel\s*)?plate)/i.exec(s) || /(\d{1,2})\s*(?:mm)?\s*厚\s*花纹钢?板/.exec(s) || /花纹钢?板\s*[-—tT=]\s*(\d{1,2})/.exec(s); const v = m ? +m[1] : NaN; return v >= 3 && v <= 12 ? v : null; };
    const seen = new Set();
    for (const tt of titles) { if (tt.detail || !/平台/.test(tt.text) || !/平面|布置|平台图\s*[一二三四五六七八九十\d]*\s*$/.test(tt.text) || /楼?梯|剖面|详图|节点|大样/.test(tt.text)) continue;
      const inV = p => { const v = titleOf(p); return v && v.text === tt.text && sheetOf(v.p) === sheetOf(tt.p) && Math.abs(v.p[0] - tt.p[0]) < 1 && Math.abs(v.p[1] - tt.p[1]) < 1; };
      // 板厚：先看平面上剖切号（A、B）对应的剖面“A-A”里写的，再看平面图里写的，最后看同一张图上最近的
      const sh0 = sheetOf(tt.p), nAll = texts.filter(u => thkOf(u.text || '') && sheetOf(u.p) === sh0);
      const letters = new Set(texts.filter(u => /^[A-Z]$/.test((u.text || '').trim()) && inV(u.p)).map(u => u.text.trim()));
      const secT = texts.filter(u => { const m = /^\s*([A-Z])\s*[-—]\s*([A-Z])\s*$/.exec(u.text || ''); return m && m[1] === m[2] && letters.has(m[1]) && sheetOf(u.p) === sh0; });
      const nearSec = u => secT.some(q => dist(q.p, u.p) < 15 * q.h && u.p[1] > q.p[1]);
      const notes = nAll.filter(nearSec).concat(nAll.filter(u => !nearSec(u) && inV(u.p)), nAll.filter(u => !nearSec(u) && !inV(u.p)).sort((a, b) => dist(a.p, tt.p) - dist(b.p, tt.p))); if (!notes.length) continue;
      // 板下加劲肋“-6x90@500”（写在同一个剖面里）：按每平方米 肋截面×单位长度÷间距 加进单位重量
      const rib = texts.map(u => ({ u, m: /^\s*-\s*(\d{1,2})\s*[xX×*]\s*(\d{2,3})\s*@\s*(\d{3,4})\s*$/.exec(u.text || '') })).filter(o => o.m && sheetOf(o.u.p) === sh0).sort((a, b) => (nearSec(b.u) - nearSec(a.u)) || (dist(a.u.p, notes[0].p) - dist(b.u.p, notes[0].p))).find(o => nearSec(o.u) || dist(o.u.p, notes[0].p) < 20 * (notes[0].h || 300)); const thk = thkOf(notes[0].text); // 没有剖切号时，紧挨板厚说明写的“-6x90@400”也认作板下加劲肋
      const segs = []; for (const g of lines) { if (HX.test(g.layer || '')) continue; const P = g.pts.concat(g.closed ? [g.pts[0]] : []);
        for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (L < 1500) continue;
          const hz = Math.abs(dy) < 0.01 * L, vt = Math.abs(dx) < 0.01 * L; if (!hz && !vt) continue; if (!inV([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])) continue;
          segs.push(hz ? { d: 0, c: (a[1] + b[1]) / 2, lo: Math.min(a[0], b[0]), hi: Math.max(a[0], b[0]), layer: g.layer || '' } : { d: 1, c: (a[0] + b[0]) / 2, lo: Math.min(a[1], b[1]), hi: Math.max(a[1], b[1]), layer: g.layer || '' }); } }
      if (!segs.length) continue; const tot = d => segs.filter(q => q.d === d).reduce((a, q) => a + q.hi - q.lo, 0); const d0 = tot(0) >= tot(1) ? 0 : 1;
      const lv = []; for (const q of segs.filter(q => q.d === d0).sort((x, y) => x.c - y.c)) { const l = lv.find(l => Math.abs(l.c - q.c) < 60); if (l) l.s.push(q); else lv.push({ c: q.c, s: [q] }); }
      const cov = s => { const a = s.map(q => [q.lo, q.hi]).sort((x, y) => x[0] - y[0]); let L = 0, e = -Infinity; for (const [lo, hi] of a) { if (hi <= e) continue; L += hi - Math.max(lo, e); e = hi; } return L; };
      for (const l of lv) l.L = cov(l.s); const Lmax = Math.max(...lv.map(l => l.L)); const k0 = lv.filter(l => l.L >= 0.5 * Lmax);
      // 只取跟最长那道连成一片的几道（相邻两道间距不超过 3 m）：同一视图里混进来的别的图（立面、详图）的长线不算
      const iM = k0.findIndex(l => l.L === Lmax); let a0 = iM, a1 = iM; while (a0 > 0 && k0[a0].c - k0[a0 - 1].c <= 3000) a0--; while (a1 < k0.length - 1 && k0[a1 + 1].c - k0[a1].c <= 3000) a1++;
      const keep = k0.slice(a0, a1 + 1); if (keep.length < 2) continue;
      const W = keep[keep.length - 1].c - keep[0].c, Lp = (keep[0].L + keep[keep.length - 1].L) / 2; if (!(W >= 500 && W <= 8000) || Lp < 2000) continue;
      // 同名平面图画了两遍（一张是缩小比例的示意）：按面积比例相同的只算一张
      const key = tt.text + '|' + (Lp / W).toFixed(1); if (seen.has(key)) continue; seen.add(key);
      // 平台梁：轮廓里梁图层上的长线（板边线不算）、平面上没有编号的。规格：构件表里图上一处都没标到的 H 型梁编号里，
      //   表格同一行写到本平台名字（“电柜平台节点见GGS07图”）的、以及同一张表里其他没标到的平台/次梁编号，取单重平均；每道线按画的分段数计根数
      const kw = tt.text.replace(/(结构)?(平面)?布置图.*$|平面图.*$/, '').trim();
      const bL = keep.filter(l => l.s.some(q => /梁|BEAM/i.test(q.layer)) && !l.s.every(q => /板|PLATE|SLAB/i.test(q.layer)));
      let beams = null;
      if (bL.length) { const placed = new Set(labels.map(l => l.id)); const cand = [];
        for (const [id, arr] of specMap) { const a = arr[0]; if (placed.has(id) || !a?.spec || !/^(H|H2)$/.test(a.spec.kind) || !a.p || a.est) continue; const h0 = 600;
          const row = texts.filter(u => Math.abs(u.p[1] - a.p[1]) < 0.6 * (u.h || h0) && u.p[0] > a.p[0] && u.p[0] - a.p[0] < 90 * (u.h || h0));
          cand.push({ id, spec: a.spec, hit: kw && row.some(u => (u.text || '').includes(kw)), p: a.p }); }
        const hit = cand.filter(c => c.hit);
        // 同一张表里、和写明本平台的那行挨着（上下 6 行以内）又都没标到的梁，也当候选
        const use = hit.length ? cand.filter(c => c.hit || hit.some(h => Math.abs(h.p[0] - c.p[0]) < 500 && Math.abs(h.p[1] - c.p[1]) < 6 * 1200)) : [];
        if (use.length) { const L = bL.reduce((a, l) => a + l.L, 0), n = bL.reduce((a, l) => a + l.s.length, 0), w = use.reduce((a, c) => a + c.spec.wPerM, 0) / use.length;
          beams = { lines: bL.length, L: Math.round(L), n, wPerM: +w.toFixed(2), ids: use.map(c => `${c.id} ${c.spec.text}${c.hit ? '（表中注明' + kw + '）' : ''}`), h: Math.round(use.reduce((a, c) => a + (c.spec.dims?.h || 0), 0) / use.length) }; } }
      // 一张平台图代表几处平台：轴号圈里并排写了两个主轴字母（“C D”，或写成“C/D”“C、D”），说明这条轴上、那条轴上各有一处同样的平台
      let mult = 1, multAx = '';
      { const ax = texts.filter(u => inV(u.p) && /^\s*[A-Z](?:\s*[、,，\/]\s*[A-Z])*\s*$/.test(u.text || '') && (u.h || 0) >= 250);
        // 并排：字高一样、同一条基线、左右挨着（间距 0.8~2.2 倍字高）。上下叠着的“1/B”分轴、字高不同的分母字母都不算
        const digitNear = o => texts.some(d => /^\s*\d{1,3}\s*\/?\s*$/.test(d.text || '') && dist(d.p, o.p) < 1.5 * (o.h || 300));
        for (const u of ax) { const own = (u.text.match(/[A-Z]/g) || []); const near = ax.filter(o => o !== u && Math.abs((o.h || 0) - (u.h || 0)) <= 0.05 * u.h && Math.abs(o.p[1] - u.p[1]) <= 0.2 * u.h && Math.abs(o.p[0] - u.p[0]) >= 0.8 * u.h && Math.abs(o.p[0] - u.p[0]) <= 2.2 * u.h && !digitNear(o) && !digitNear(u)).flatMap(o => o.text.match(/[A-Z]/g) || []);
          if (!near.length && own.length < 2) continue; const set = [...new Set(own.concat(near))]; if (set.length > mult) { mult = set.length; multAx = set.sort().join('、'); } } }
      out.push({ title: tt.text, mult, multAx, beams, thk, note: notes[0].text.trim(), rib: rib ? { text: rib.u.text.trim(), kgM2: +(+rib.m[1] * +rib.m[2] * 7.85 / +rib.m[3]).toFixed(2) } : null, W: Math.round(W), L: Math.round(Lp), area: +(W * Lp / 1e6).toFixed(1), n: keep.length }); }
    return out; })();
  // 屋面隅撑（说明写“图中标有“ ”标志处对应的檩条，在2~19、22~39设置屋面梁隅撑”）：标志是说明引号里画的一小段线（图例），
  //   刚架详图里檩条上画了同样长短、同样方向的小线的就是要设隅撑的檩条。每榀 = 这类刚架详图里的标志数 × 2（屋面梁两侧各一根）；
  //   说明写了轴号范围的只算范围内的榀数（按各类刚架榀数比例摊）；规格取“隅撑节点”里的角钢。推算项，列进红框
  // 梁柱节点按节点详图逐块量（端板、端板加劲肋），个数按刚架立面里的详图索引 × 榀数
  const frameNodes = (() => { const fidOf = tt => { const m = /([A-Z]{1,3}-?\d{1,2}[A-Za-z]?)\s*(详图|立面|$)/.exec(tt?.text || ''); return m ? nidF(m[1]) : null; };
    // 刚架立面范围：同一榀刚架在同一张图上的截面标注位置围出的范围（四周放宽 15%）；立面图名认不出时用它判断索引在哪榀刚架里
    const fbox = new Map(); for (const f of frameParts) { if (!f.p) continue; const id = nidF(f.frame), key = id + '|' + f.sheet; const b = fbox.get(key) || fbox.set(key, { id, sh: f.sheet, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }).get(key);
      b.x0 = Math.min(b.x0, f.p[0]); b.x1 = Math.max(b.x1, f.p[0]); b.y0 = Math.min(b.y0, f.p[1]); b.y1 = Math.max(b.y1, f.p[1]); }
    const FB = [...fbox.values()].map(b => { const ex = 0.15 * Math.max(b.x1 - b.x0, b.y1 - b.y0, 1); return { ...b, x0: b.x0 - ex, x1: b.x1 + ex, y0: b.y0 - ex, y1: b.y1 + ex, A: (b.x1 - b.x0 + 2 * ex) * (b.y1 - b.y0 + 2 * ex) }; });
    const frameOf = p => { const t = fidOf(titleOf(p)); if (t && frameCnt[t] > 0) return t; const sh = sheetOf(p);
      const full=/^([A-Z]{1,3}-?\d{1,3}[a-z]?)\s*(?:结构)?布置图$/i.exec((titleOf(p)?.text||'').trim());
      if(full){
        const id=nidF(full[1]);
        if(frameCnt[id]>0&&FB.some(b=>b.id===id&&b.sh===sh&&p[0]>=b.x0&&p[0]<=b.x1&&p[1]>=b.y0&&p[1]<=b.y1))return id;
      }
      const c = FB.filter(b => b.sh === sh && p[0] >= b.x0 && p[0] <= b.x1 && p[1] >= b.y0 && p[1] <= b.y1).sort((a, b) => a.A - b.A); return c.length && (c.length === 1 || c[0].A < 0.7 * c[1].A || c[0].id === c[1].id) ? c[0].id : null; };
    // 节点图上写“同柱翼缘”“同梁翼缘”的加劲板：到索引指的那一榀刚架上，找离索引最近的那根柱（柱顶）或那段梁，取它的翼缘宽、厚
    const flangeOf = (locs, mem) => { let B = 0, T = 0, W = 0, N = 0; const names = new Map();
      for (const u of locs) { const q = u.tip || u.p, id = nidF(u.frame); let best = null, bd = Infinity;
        for (const f of frameParts) { if (nidF(f.frame) !== id || (f.sheet != null && u.sheet != null && f.sheet !== u.sheet) || f.brace || f.outside || !!f.vert !== (mem === '柱') || !(f.spec?.dims?.b > 0) || !(f.spec.dims.tf > 0) || !f.geom?.length) continue;
          let d = Infinity; for (const g of f.geom) { const a = [g[0], g[1]], b = [g[2], g[3]], vx = b[0] - a[0], vy = b[1] - a[1], l2 = vx * vx + vy * vy, t = l2 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * vx + (q[1] - a[1]) * vy) / l2)) : 0; d = Math.min(d, Math.hypot(a[0] + t * vx - q[0], a[1] + t * vy - q[1])); }
          if (d < bd) { bd = d; best = f; } }
        if (!best || bd > Math.max(4000, 8 * u.r)) continue; const m = u.copies || 1, D = best.spec.dims; B += D.b * m; T += D.tf * m; W += (D.tw || 8) * m; N += m; names.set(best.spec.text, (names.get(best.spec.text) || 0) + m); }
      return N ? { b: B / N, t: T / N, tw: W / N, n: N, names: [...names].sort((x, y) => y[1] - x[1]).map(([k]) => k) } : null; };
    try { return measureNodes({ F, dims: dimsK, titleOf, frameOf, frameCnt, sheetOf, flangeOf }); } catch (e) { return { nodes: [], miss: ['节点详图读取出错：' + (e.message || e)], notes: [] }; } })();
  for(const nd of frameNodes.nodes){
    if(nd.uses && nd.miss?.length)audit.issue('节点板件未读全',{p:nd.c,text:nd.n},nd.n,
      nd.miss.join('、')+'。只核销已列明细，未覆盖部分保持推算。');
  }
  for(const reason of new Set(frameNodes.miss))audit.issue('节点索引待核',null,'',reason);
  // 说明里的标志认不出、或刚架详图里没画那种小线时：刚架立面上把隅撑画成一排小三角（图层名写着“隅撑”），一处两个挨着的是一道梁左右两根
  const roofYCTri = () => {
    const box = new Map(); for (const f of frameParts) { const id = nidF(f.frame), k = id + '|' + f.sheet + '|' + (f.title?.text || ''), b = box.get(k) || box.set(k, { id, sh: f.sheet, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, pts: [] }).get(k);
      for (const g of f.geom || []) { b.x0 = Math.min(b.x0, g[0], g[2]); b.x1 = Math.max(b.x1, g[0], g[2]); b.y0 = Math.min(b.y0, g[1], g[3]); b.y1 = Math.max(b.y1, g[1], g[3]); } }
    const bs = [...box.values()].filter(b => b.x1 - b.x0 > 5000), seen = new Set();
    for (const g of lines) { if (!/隅撑/.test(g.layer || '') || g.pts.length !== 3 && !(g.pts.length === 4 && dist(g.pts[0], g.pts[3]) < 1)) continue; const L = Math.max(dist(g.pts[0], g.pts[1]), dist(g.pts[1], g.pts[2])); if (L < 30 || L > 800) continue;
      const p = g.pts[0], k = Math.round(p[0] / 10) + ',' + Math.round(p[1] / 10); if (seen.has(k)) continue; seen.add(k);
      const b = bs.find(b => p[0] > b.x0 - 1000 && p[0] < b.x1 + 1000 && p[1] > b.y0 - 1000 && p[1] < b.y1 + 2000 && sheetOf(p) === b.sh); if (b) b.pts.push({ p, L }); }
    const per = new Map(); let two = 0, all = 0;
    for (const b of bs) { if (b.pts.length < 6) continue; b.pts.sort((u, v) => u.p[0] - v.p[0]); const used = new Set(); let m = 0;
      b.pts.forEach((u, i) => { if (used.has(i)) return; m++; for (let j = i + 1; j < b.pts.length && b.pts[j].p[0] - u.p[0] < 2.5 * u.L; j++) if (!used.has(j) && dist(u.p, b.pts[j].p) < 2.5 * u.L) { used.add(j); two++; break; } });
      all += m; per.set(b.id, Math.max(per.get(b.id) || 0, m)); }
    const rows = Object.entries(frameCnt).map(([id, n]) => ({ id, n, m: per.get(nidF(id)) || 0 })), nF = rows.reduce((a, r) => a + r.n, 0), nM = rows.reduce((a, r) => a + (r.m ? r.n : 0), 0);
    if (!nM || nM < 0.5 * nF) return null; // 只有个别立面画了，不拿它推全部
    for (const r of rows) r.own = r.m; const n = rows.reduce((a, r) => a + r.n * r.m, 0) * 2;
    return { note: '', tri: true, two: two >= 0.9 * all, n, nLow: n, nAx: 0, nF, k: 1, rows, spec: null, specWhy: '' }; };
  const roofYC0 = (() => {
    const note = texts.find(t => /标有\s*[“"‘']\s*[”"’']?.{0,6}(标志|符号|记号).{0,30}隅撑/.test(t.text || '') && !/墙/.test(t.text)); if (!note) return null;
    const h = note.h || 300, x0 = note.p[0], x1 = note.p[0] + (note.text.length + 2) * h, y0 = note.p[1] - 0.5 * h, y1 = note.p[1] + 1.5 * h;
    const gl = []; for (const g of lines) { if (g.pts.length !== 2) continue; const [a, b] = g.pts, L = dist(a, b); if (L < 0.1 * h || L > 1.5 * h) continue;
      if (Math.min(a[0], b[0]) >= x0 && Math.max(a[0], b[0]) <= x1 && Math.min(a[1], b[1]) >= y0 && Math.max(a[1], b[1]) <= y1) gl.push({ L, v: Math.abs(a[0] - b[0]) < 0.05 * L }); }
    if (gl.length !== 1) return { note: note.text, why: gl.length ? '说明里的标志不止一段线，认不出' : '说明引号里没有画标志（可能是图块，读不出）' };
    const G = gl[0];
    const rng = [...note.text.matchAll(/(\d{1,3})\s*[~～\-－]\s*(\d{1,3})/g)].map(m => [+m[1], +m[2]]).filter(r => r[1] >= r[0]); const nAx = rng.reduce((a, r) => a + r[1] - r[0] + 1, 0);
    const per = new Map(); const fid = tt => { const m = /([A-Z]{1,3}-?\d{1,2}[A-Za-z]?)\s*(详图|立面|$)/.exec(tt.text || ''); return m ? nidF(m[1]) : null; };
    for (const g of lines) { if (g.pts.length !== 2) continue; const [a, b] = g.pts, L = dist(a, b); if (Math.abs(L - G.L) > 0.08 * G.L) continue; const v = Math.abs(a[0] - b[0]) < 0.05 * L; if (v !== G.v) continue;
      if (/(DIM|标注|轴|AXIS|TEXT|文字|说明|表格|图框|符号|焊缝)/i.test(g.layer || '')) continue;
      const tt = titleOf([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); const id = tt && fid(tt); if (!id || !(id in frameCnt)) continue; per.set(id, (per.get(id) || 0) + 1); }
    if (!per.size) return { note: note.text, why: '刚架详图里没找到同样的标志' };
    const vals = [...per.values()].sort((a, b) => a - b), med = vals[Math.floor(vals.length / 2)];
    const rows = Object.entries(frameCnt).map(([id, n]) => ({ id, n, m: per.get(id) || 0, ref: !per.has(id) }));
    // 只画了一部分、其余“见 GJx”的刚架：本图画的标志和参照榀的标志分不清哪段重画了，取两者较大的（偏多一侧），
    //   同时记下只按本图的数，红框里给出范围，请人核对
    const baseOf = new Map(); for (const f of frameParts) if (f.fromBase) baseOf.set(nidF(f.frame), nidF(f.fromBase));
    for (const r of rows) { r.own = r.m; const b = baseOf.get(r.id); if (b && per.has(b) && per.get(b) > r.m) { r.m = per.get(b); r.base = b; r.ref = false; } }
    for (const r of rows) if (r.ref) r.m = med; // 详图里没画标志的刚架：按其他刚架标志数的中位数
    const nF = rows.reduce((a, r) => a + r.n, 0), k = nAx && nAx < nF ? nAx / nF : 1;
    const n = Math.round(rows.reduce((a, r) => a + r.n * r.m, 0) * k * 2);
    const nLow = Math.round(rows.reduce((a, r) => a + r.n * (r.ref ? r.m : r.own), 0) * k * 2);
    // 规格：“隅撑节点”图名附近的角钢
    const nd = texts.filter(t => /隅撑.{0,6}节点/.test(t.text || ''));
    let spec = null; for (const t of nd) { const c = texts.filter(u => /^L\s*\d{2,3}\s*[xX×*]\s*\d{1,2}$/.test((u.text || '').trim()) && dist(u.p, t.p) < 25 * (t.h || 500)).sort((a, b) => dist(a.p, t.p) - dist(b.p, t.p))[0]; if (c) { const sp = parseSpec(c.text.replace(/\s/g, '')); if (sp?.wPerM) { spec = sp; break; } } }
    return { note: note.text.trim(), glyph: Math.round(G.L), n, nLow, nAx, nF, k: +k.toFixed(3), rows, spec, specWhy: spec ? `“${nd[0].text.trim()}”里的 ${spec.text}` : '' }; })();
  const roofYC = roofYC0?.n > 0 ? roofYC0 : roofYCTri() || roofYC0;
  // 吊车牛腿：“吊车梁,牛腿,柱连接节点图”这类详图里，牛腿截面写“H550x350X12X20”。详图比例从牛腿上下翼缘两条横线的间距 ÷ 截面高定，
  //   牛腿长 = 同一对横线（上下翼缘）里最长的一段 ÷ 比例；每张详图里同长的几对 = 这根柱上的牛腿个数（单侧 1、中柱两侧 2）；
  //   加劲板按详图里写的“-14x165 双面设置”这类，每块高 = 截面高 − 两个翼缘厚，双面 ×2，按每张详图的牛腿个数摊
  const craneBracket = (() => { const HX = /(DIM|标注|轴|AXIS|TEXT|文字|说明|表格|图框|符号|焊缝|引线|图名|PUB)/i, out = [];
    // 详图名常常没被认成图名（字小、带逗号）：直接找写了“牛腿…节点/详图”的文字，取它上方一块范围（左右各 25 个字高、往上 40 个字高）当这张详图
    const anchors = texts.filter(t => /牛腿/.test(t.text || '') && /节点|详图|大样/.test(t.text || '') && !/吊车梁与牛腿|与牛腿连接/.test(t.text || '') && (t.text || '').length <= 24);
    for (const tt of anchors) { const hh = tt.h || 500, inR = p => Math.abs(p[0] - tt.p[0]) <= 25 * hh && p[1] >= tt.p[1] && p[1] <= tt.p[1] + 40 * hh;
      const viewAt = p => inR(p) ? tt : null;
      const lab = texts.find(t => /^H\s*\d{3,4}\s*[xX×*]\s*\d{2,3}\s*[xX×*]\s*\d{1,2}\s*[xX×*]\s*\d{1,2}$/.test((t.text || '').trim()) && viewAt(t.p) === tt); if (!lab) continue;
      const sp = parseSpec(lab.text.replace(/\s/g, '').replace(/X/g, 'x')); if (!sp?.wPerM || !sp.dims?.h) continue; const h = sp.dims.h, tf = sp.dims.tf || sp.dims.t2 || 0;
      const hs = []; for (const g of lines) { if (HX.test(g.layer || '')) continue; const P = g.pts; for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1]; if (Math.abs(a[1] - b[1]) > 1 || Math.abs(a[0] - b[0]) < 100) continue; if (viewAt([(a[0] + b[0]) / 2, a[1]]) !== tt) continue; hs.push({ y: a[1], x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), L: Math.abs(a[0] - b[0]) }); } }
      const ks = new Map(); const pairs = [];
      for (const A of hs) for (const B of hs) { if (B.y <= A.y + 1 || Math.abs(A.x0 - B.x0) > 0.01 * A.L + 2 || Math.abs(A.x1 - B.x1) > 0.01 * A.L + 2) continue; const k = (B.y - A.y) / h; if (k < 0.5 || k > 60) continue; const kk = Math.round(k * 10) / 10; ks.set(kk, (ks.get(kk) || 0) + 1); pairs.push({ k, kk, dy: B.y - A.y, L: A.L, x0: A.x0 }); }
      if (!ks.size) continue;
      // 比例：H 截面立面上下翼缘画成 4 条横线，成对间距是 h、h−tf、h−2tf 的同一倍数；三种间距都对得上最多的那个倍数就是详图比例
      let k = 0, best = 0; for (const c of ks.keys()) { const sc = [h, h - tf, h - 2 * tf].reduce((a, H) => a + pairs.filter(q => Math.abs(q.dy - H * c) <= 0.01 * H * c).length, 0); if (sc > best || (sc === best && c > k)) { best = sc; k = c; } }
      for (const nk of [1, 2, 2.5, 4, 5, 10, 15, 20, 25, 30, 40, 50]) if (Math.abs(k - nk) <= 0.03 * nk) k = nk;
      // 详图比例凑不成常用比例（2.8 倍）、而这个截面又在别的图上反复标着（刚架柱截面）：读到的是柱子的截面，不是牛腿，不用
      const std = [1, 2, 2.5, 4, 5, 10, 15, 20, 25, 30, 40, 50].includes(k), same = s0 => (s0 || '').toUpperCase().replace(/[×*\s]/g, m => m.trim() ? 'X' : ''), elsewhere = texts.filter(t => t !== lab && same(t.text) === same(lab.text) && dist(t.p, lab.p) > 60 * hh).length;
      if (!std && elsewhere >= 4) continue;
      const pr = pairs.filter(q => Math.abs(q.k - k) <= 0.02 * k); if (!pr.length) continue; const Lmax = Math.max(...pr.map(q => q.L));
      const xs = [...new Set(pr.filter(q => q.L >= 0.97 * Lmax).map(q => Math.round(q.x0 / 20)))]; const L = Math.round(Lmax / k / 5) * 5; if (L < 200 || L > 2500) continue;
      let pkg = 0; const pts = []; for (const t of texts) { if (viewAt(t.p) !== tt) continue; const m = /^-\s*(\d{1,2})\s*[xX×*]\s*(\d{2,3})$/.exec((t.text || '').trim()); if (!m) continue;
        const two = texts.some(u => u !== t && /双面/.test(u.text || '') && dist(u.p, t.p) < 3 * (t.h || 300)); const q = two ? 2 : 1; pkg += q * (+m[1]) * (+m[2]) * (h - 2 * tf) * 7.85e-6; pts.push(`${t.text.trim()}${two ? '×2' : ''}`); }
      out.push({ title: tt.text, spec: sp.text, wPerM: sp.wPerM, L, n: xs.length, plateKg: +(pkg / Math.max(1, xs.length)).toFixed(1), plates: pts, k }); }
    return out.length ? out : null; })();
  // 吊车走道板画在吊车梁节点详图里（剖面里写“W188x40x2.5”波纹板、“-6花纹钢板”，走道外侧写“边梁 [25a”）：按图取走道板规格和边梁规格
  const craneWalk = (() => { const near = (t, re, k) => texts.filter(u => u !== t && re.test((u.text || '').trim()) && dist(u.p, t.p) <= k * (t.h || 300)).sort((x, y) => dist(x.p, t.p) - dist(y.p, t.p))[0];
    const crView = t => /吊车/.test(titleOf(t.p)?.text || '') || texts.some(u => /吊车梁|波纹板收边角钢/.test(u.text || '') && sheetOf(u.p) === sheetOf(t.p)); // 走道节点单独占一张图、图上不写“吊车梁”的，凭“波纹板收边角钢”认
    let plate = null;
    for (const t of texts) { const w = (t.text || '').trim(); let m = /^W\s*(\d{2,3})\s*[xX×]\s*(\d{2,3})\s*[xX×]\s*(\d(?:\.\d+)?)$/.exec(w);
      if (m && crView(t)) { const P = +m[1], H = +m[2], T = +m[3]; plate = { text: w, kgM2: +(T * 7.85 * (P + 2 * 0.78 * H) / P).toFixed(1), why: `波纹板 ${w}（板厚 ${T} mm，波高 ${H}、腹板带 1:4 斜度，展开系数 (${P}+2×0.78×${H})/${P}）` }; break; }
      m = /^-\s*(\d{1,2})\s*花纹钢?板/.exec(w); if (m && !plate && crView(t)) plate = { text: w, kgM2: +(+m[1] * 7.85 + 3).toFixed(1), why: `花纹钢板 ${m[1]} mm` }; }
    if (!plate) return null;
    let edge = null; for (const t of texts) { if (!/^边梁$/.test((t.text || '').trim()) || !crView(t)) continue; const c = near(t, /^\[\s*\d{1,2}[abc]?$|^\[?\s*\d{1,2}[abc]$|^[Cc]\d{1,2}[abc]?$/, 4); if (!c) continue;
      const sp = parseSpec(c.text.replace(/\s/g, '').replace(/^\[?/, '[')); if (sp && sp.wPerM) { edge = { text: sp.text, wPerM: sp.wPerM, sPerM: sp.sPerM || 0 }; break; } }
    const ang = texts.find(t => /收边角钢/.test(t.text || '') && crView(t)); const angSp = ang && near(ang, /^L\s*\d{2,3}\s*[xX×]\s*\d/, 4); const angS = angSp && parseSpec(angSp.text.replace(/\s/g, ''));
    const topB = (() => { const m = new Map(); for (const p of pieces) { const d = /吊车梁/.test(p.title?.text || '') && specFor(p.id, p.sheet)?.spec?.dims; const b = d && Math.max(d.b || 0, d.b1 || 0, d.b2 || 0); if (b >= 200) m.set(b, (m.get(b) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1])[0]?.[0] || 0; })();
    return { plate, edge, topB, angle: angS && angS.wPerM ? { text: angS.text, wPerM: angS.wPerM, sPerM: angS.sPerM || 0 } : null }; })();
  // 同一支座只给承托段一次吊车柱增量。先以吊车梁截面下翼缘或已量出的牛腿顶定位。
  // 构件线有最小长度门槛，截面里的下翼缘可能比门槛短。只在专层采集，不把短线混回主构件。
  const bearingLines=[],webLines=[];
  for(const g of lines){
    if(!/吊车梁|DCL|CRANE/i.test(g.layer||'')||legendSegs.has(g))continue;
    const P=g.pts;
    for(let i=0;i<P.length-(g.closed?0:1);i++){
      if(g.arcSeg?.has(i))continue;
      const a=P[i],b=P[(i+1)%P.length],L=dist(a,b);
      if(Math.abs(a[1]-b[1])<2 && L>80)bearingLines.push({a,b,L,layer:g.layer});
      if(Math.abs(a[0]-b[0])<2 && L>200)webLines.push({x:a[0],y:Math.min(a[1],b[1]),z:Math.max(a[1],b[1]),layer:g.layer});
    }
  }
  const stack=frameParts.filter(f=>f.vert && f.crane && f.geom?.length && f.gx!=null && !f.fromBase)
    .map(f=>{
      const Y=f.geom.flatMap(g=>[g[1],g[3]]);
      return {f,x:f.gx,y:Math.min(...Y),z:Math.max(...Y),k:f.scale||1};
    });
  const joined=(a,b)=>a!==b && a.f.sheet===b.f.sheet && a.f.frame===b.f.frame && a.k===b.k &&
    Math.abs(a.x-b.x)<=Math.max(150,a.f.spec.dims.h*0.55)*a.k && Math.abs(a.z-b.y)<=600*a.k &&
    (!a.f.grid||!b.f.grid||a.f.grid===b.f.grid);
  for(const hi of stack){
    const lower=stack.filter(a=>joined(a,hi));
    if(lower.length!==1)continue;
    const lo=lower[0], k=lo.k;
    if(stack.filter(b=>joined(lo,b)).length!==1)continue;
    const nearby=bearingLines.filter(q=>q.L>=140*k && q.L<=900*k &&
      Math.abs((q.a[0]+q.b[0])/2-lo.x)<1700*k && q.a[1]>lo.y+1200*k && q.a[1]<hi.z);
    const br=frameBrk.filter(b=>b.frame===lo.f.frame && b.sheet===lo.f.sheet && Math.abs(b.face-lo.x)<1200*k)
      .map(b=>b.y+(parseSpec(b.spec)?.dims?.h||0)*k);
    // 多标高吊车、不同支座或证据不全时保持原判。腹板上下均有翼缘横线才认截面。
    const levels=nearby.filter(a=>nearby.some(b=>{
      if(a.layer!==b.layer||Math.abs((b.a[0]+b.b[0]-a.a[0]-a.b[0])/2)>150*k ||
         b.a[1]-a.a[1]<=350*k || b.a[1]-a.a[1]>=2400*k)return false;
      // 同一截面需有腹板连到两条翼缘，排除起重机轮廓、尺寸线及独立垫片。
      const mid=(a.a[0]+a.b[0])/2;
      return webLines.some(w=>w.layer===a.layer&&Math.abs(w.x-mid)<45*k &&
        Math.abs(w.y-a.a[1])<65*k && Math.abs(w.z-b.a[1])<65*k);
    })).map(a=>a.a[1]);
    const seats=[...br,...levels];
    if(!seats.length || !seats.every(y=>Math.abs(y-lo.z)<1200*k) ||
        nearby.some(q=>q.a[1]>lo.z+2800*k)) continue;
    const why=`${lo.f.frame} ${lo.f.grid||''}柱 x=${Math.round(lo.x)}，${br.length?'已量牛腿':'吊车梁翼缘'}支座 y≈${Math.round(Math.min(...seats))}，相接柱段共用同一支座，吊车增量仅给下承托段，上段保留普通柱比例`;
    lo.f.bearing=why;hi.f.sharedBearing=why;hi.f.crane=false;
  }
  // 留下检修走道专层的原始轮廓。主视图与轨道选定后才量，防止把另一张平面图也累加。
  const walkOutlines=F.filter(o=>o.kind==='pl' && o.pts?.length && /走道|检修道|检修通道|走台/.test(o.layer||''))
    .map(o=>({pts:o.pts,layer:o.layer,closed:o.closed,sheet:sheetOf(o.pts[0])}));
  // 写法与图示对数的原料：图上每种截面文字出现几处、构件表编号在别的写法里（括号、带说明）出现几处。
  //   app.js 拿它和清单里实际算进去的量对：图上写了好几处、清单里这个截面/编号却是 0，就是整批漏读的信号。
  const crossTally = (() => { const SPECW = /^(?:[2-4]\s*)?(?:WH|BH|HN|HW|HM|H|B|□|口|L|∠|C|Z)\s*[(（]?\d+(?:\.\d+)?\s*[)）]?\s*[xX×*＊]\s*[(（]?\d/i, norm = t => String(t || '').replace(/[×*＊Xx]/g, 'x').replace(/\s+/g, '').toUpperCase();
    const specs = new Map(), ids = new Map(), idList = [...specMap.keys()].filter(k => /^[A-Z]{1,5}-?\d/.test(k)).sort((a, b) => b.length - a.length);
    for (const t of texts) { const raw = String(t.rawText || t.text || '').trim(); if (!raw || raw.length > 40 || tableIdKeys.has(t.p.join(','))) continue;
      const vt = titleOf(t.p), view = vt ? String(vt.text || vt) : '';
      if (SPECW.test(raw) && !/[\u4e00-\u9fa5]{3,}/.test(raw)) { const k = norm(raw); const o = specs.get(k) || specs.set(k, { text: raw, n: 0, ok: !!parseSpec(raw), w: (parseSpec(raw) || parseSpec(raw.replace(/^[2-4]\s*/, '')) || {}).wPerM || 0, kind: (parseSpec(raw) || parseSpec(raw.replace(/^[2-4]\s*/, '')) || {}).kind || '', views: new Set() }).get(k); o.n++; if (view) o.views.add(view); }
      if (t.levelNote || !specMap.has(raw)) { let hit = null;
        for (const id of idList) { const m = new RegExp('(^|[^A-Z0-9-])' + id.replace(/[-]/g, '\\-') + '($|[^A-Z0-9a-z-])').exec(raw); if (!m || raw === id) continue; hit = id; break; }
        // 编号家族写法（表里 GDL-60，图上 GDL-60Z、GDL-60B1F）：按家族归到表里的基本编号，也要数进来
        if (!hit) for (const tok of raw.match(/[A-Z]{1,5}-?\d{1,3}[a-z]?[A-Z]{1,2}\d{0,2}F?(?![A-Za-z0-9])/g) || []) { const f = familyId(tok); if (f !== tok && specMap.has(f)) { hit = f; break; } }
        if (hit) { const o = ids.get(hit) || ids.set(hit, { n: 0, sample: raw, views: new Set() }).get(hit); o.n++; if (view) o.views.add(view); } } }
    return { specs: [...specs].map(([k, o]) => ({ key: k, text: o.text, n: o.n, ok: o.ok, w: o.w, kind: o.kind, views: [...o.views] })), ids: [...ids].map(([id, o]) => ({ id, n: o.n, sample: o.sample, views: [...o.views] })) }; })();
  // 图形那一路：吊车梁平面图里吊车梁图层上的长直线（不看文字），双线画法（上下翼缘或梁两边线）相距 0.7 m 以内、重叠过半的只算一条。
  //   用来和文字那一路（按编号算出的吊车梁）对数：文字一路是 0 或明显偏少时，按这个长度报警并估吨数
  const craneGraph = (() => { let L = 0, n = 0;
    const cand = runs.filter(r => !r.isArc && r.len >= 3000 && /吊车梁|DCL|GDL|CRANE/i.test(r.layer || '')).filter(r => { const vt = r.viewTitle || titleOf(r.pt((r.t0 + r.t1) / 2)); return vt && /吊车梁.*(平面|布置)/.test(String(vt.text || vt)); });
    // 同方向、相距 0.7 m 以内的线（双线画法、重复画的线）归一组，组内按沿线方向取并集长度
    const byA = new Map(); for (const r of cand) { const a = Math.round((((r.ang % Math.PI) + Math.PI) % Math.PI) * 100) % 314; (byA.get(a) || byA.set(a, []).get(a)).push(r); }
    for (const list of byA.values()) { list.sort((a, b) => a.rho - b.rho); let grp = [];
      const flush = () => { if (!grp.length) return; const u = grp[0].pt(1).map((v, i) => v - grp[0].pt(0)[i]); const iv = [];
        for (const r of grp) for (const v of r.iv) { const A = r.pt(v[0]), B = r.pt(v[1]); const ta = A[0] * u[0] + A[1] * u[1], tb = B[0] * u[0] + B[1] * u[1]; iv.push([Math.min(ta, tb), Math.max(ta, tb)]); }
        iv.sort((a, b) => a[0] - b[0]); let cur = null, U = 0; for (const v of iv) { if (cur && v[0] <= cur[1] + 50) cur[1] = Math.max(cur[1], v[1]); else { if (cur) U += cur[1] - cur[0]; cur = v.slice(); } } if (cur) U += cur[1] - cur[0];
        L += U; n++; grp = []; };
      for (const r of list) { if (grp.length && r.rho - grp[grp.length - 1].rho > 700) flush(); grp.push(r); } flush(); }
    return { L, n }; })();
  // ---------- 格构柱（双肢柱）详图（v64，GPT 6.3 Astra 第 2 轮方案）----------
  // 文字路：详图图名只写“编号 + 比例”（GGZ1 1:200）；肢截面文字（可无 H 前缀、旋转 90°）、标高文字；零件材料表（零件编号/零件规格/长度，常无数量）。
  // 图形路：图里两组竖向平行杆件（每组是一根肢的翼缘/腹板线）、共同覆盖下柱高度；两组之间有连续斜缀条/横缀条。
  // 两路都成立才算格构柱：主材 = 肢数 × 下柱高 × 肢米重（高度按标高文字，图形长度按标高比例换算后核对）；
  //   缀条按图上一面画的根数 × 材料表单长（或图上量的长度）计，另一面是否也有缀条图上看不出，列待核、不计入；缀板/肩梁板只列单件重。
  // 实例数：同编号在各平面视图里分别数（不含详图图名、材料表、构件表），取单张平面里最多的那张（同一根柱在几张平面上都会标）。
  const lattice = [];
  { const SCALE = /^\s*1\s*[:：]\s*\d{2,4}\s*$/, IDL = /^[A-Z]{1,5}-?\d{1,3}[a-zA-Z]?$/;
    const lvOf = s0 => { const m = /^\s*[±+]?(-?\d+\.\d{3})\s*$/.exec(s0 || ''); return m ? parseFloat(m[1]) : null; };
    const ANNO = /(DIM|标注|轴|AXIS|TEXT|文字|说明|表格|TAB|TK|图框|图名|PUB|HATCH|填充|引线|LEAD|符号|DEFPOINTS|剖断|焊缝|修改|REV|云线)/i;
    const partHdrs = texts.filter(t => /零件(规格|编号|号)/.test(t.text || ''));
    const cand = texts.filter(t => IDL.test((t.text || '').trim()) && t.h >= 300 && Math.abs(Math.sin(t.rot || 0)) < 0.1 && texts.some(u => u !== t && SCALE.test(u.text || '') && Math.abs(u.p[1] - t.p[1]) < 1.2 * t.h && u.p[0] > t.p[0] && u.p[0] - t.p[0] < 15 * t.h));
    const segsOf = (x0, x1, y0, y1, sh) => { const out = []; for (const g of lines) { if (ANNO.test(g.layer || '')) continue; const P0 = g.closed ? [...g.pts, g.pts[0]] : g.pts;
        for (let i = 0; i + 1 < P0.length; i++) { const a = P0[i], b = P0[i + 1]; if (Math.max(a[0], b[0]) < x0 || Math.min(a[0], b[0]) > x1 || Math.max(a[1], b[1]) < y0 || Math.min(a[1], b[1]) > y1) continue; out.push({ a, b, layer: g.layer }); } } return out.filter(q => sheetOf(q.a) === sh); };
    const seen = new Set();
    const LD = globalThis.DBGL ? (...a) => console.log('[lat]', ...a) : () => {};
    LD('cand', cand.map(t => t.text));
    const FRID = /^(YP?GJ|GJ|GJL|RF|KJ)-?\d/i; // 刚架/框架编号的立面由刚架模块算
    for (const tt of cand) { const id = tt.text.trim(), sh = sheetOf(tt.p); LD(id, 'sheet', sh); if (seen.has(id + '|' + sh) || FRID.test(id) || frameCnt?.[id]) continue;
      // 图名不在任何图框里（图框块炸开/缺边）：按其它格构柱图名所在图框的中位尺寸开窗
      const synth = !sheets[sh]; let S0 = sheets[sh]; if (!S0) { const oth = cand.map(u => sheets[sheetOf(u.p)]).filter(Boolean); if (!oth.length) continue; const md = a => a.sort((p, q) => p - q)[Math.floor(a.length / 2)];
        const w = md(oth.map(o => o.x1 - o.x0)), h = md(oth.map(o => o.y1 - o.y0)); S0 = { x0: tt.p[0] - w / 2, x1: tt.p[0] + w / 2, y0: tt.p[1] - 0.1 * h, y1: tt.p[1] + h }; }
      const W = (S0.x1 - S0.x0), x0 = Math.max(S0.x0, tt.p[0] - 0.25 * W), x1 = Math.min(S0.x1, tt.p[0] + 0.25 * W), y0 = tt.p[1], y1 = S0.y1;
      // 标高文字（同一视图：在图名上方、左右不远）→ 标高与图上 y 的比例
      const lv = texts.filter(u => u.p[1] > y0 && u.p[1] < y1 && u.p[0] > x0 && u.p[0] < x1 && lvOf(u.text) !== null).map(u => ({ v: lvOf(u.text), y: u.p[1] })).sort((a, b) => a.y - b.y);
      LD(id, 'lv', JSON.stringify(lv)); if (lv.length < 2) continue;
      // 标高 → 比例：相邻标高两两算比例取中位；有一个标高文字写错（和其它标高不成比例）时去掉它再算，并记下提示
      const kOf = L0 => { const kk = []; for (let i = 0; i + 1 < L0.length; i++) { const dv = L0[i + 1].v - L0[i].v; if (dv > 0.5) kk.push((L0[i + 1].y - L0[i].y) / (dv * 1000)); }
        if (!kk.length) return null; kk.sort((a, b) => a - b); const k = kk[Math.floor(kk.length / 2)]; return k > 0 && !kk.some(q => Math.abs(q - k) > 0.03 * k) ? k : null; };
      let k = kOf(lv), lvBad = '';
      // 剔除写错的标高：剔除后至少还有 3 个标高，且彼此比例差 ≤1%（GPT 第3轮），否则整张不自动算
      const kOf1 = L0 => { const k1 = kOf(L0); if (!k1) return null; for (let i = 0; i + 1 < L0.length; i++) { const dv = L0[i + 1].v - L0[i].v; if (dv > 0.5 && Math.abs((L0[i + 1].y - L0[i].y) / (dv * 1000) - k1) > 0.01 * k1) return null; } return k1; };
      if (!k && lv.length >= 4) for (let i = 0; i < lv.length && !k; i++) { const L1 = lv.filter((_, j) => j !== i), k1 = kOf1(L1); if (k1) { k = k1; lvBad = `标高 ${lv[i].v} 和同图其它标高不成比例（可能写错），没用它定比例`; lv.splice(i, 1); } }
      if (!k) continue; // 标高间距和图上距离不成比例：不是同一个立面
      const yOfLv = v => lv[0].y + (v - lv[0].v) * 1000 * k;
      const segs = segsOf(x0, x1, y0, y1, sh);
      const vert = segs.filter(q => Math.abs(q.a[0] - q.b[0]) < 1 && Math.abs(q.a[1] - q.b[1]) > 3000 * k);
      LD(id, 'k', k, 'segs', segs.length, 'vert', vert.length); if (vert.length < 4) continue;
      // 先按缀条找两肢：两肢之间是一串长短相近、端点 x 相同的斜线（20°~70°）。离图名最近、≥3 根的那一串定出两肢内侧 xl、xr
      const sl0 = segs.filter(q => { const dx = Math.abs(q.b[0] - q.a[0]), dy = Math.abs(q.b[1] - q.a[1]), L = Math.hypot(dx, dy) / k, ang = Math.atan2(dy, dx) * 180 / Math.PI; return ang > 20 && ang < 70 && L > 300 && L < 5000; });
      const bands = new Map(); for (const q of sl0) { const a = Math.min(q.a[0], q.b[0]), b = Math.max(q.a[0], q.b[0]), key = Math.round(a / (60 * k)) + '|' + Math.round(b / (60 * k)); (bands.get(key) || bands.set(key, []).get(key)).push(q); }
      const band = [...bands.values()].filter(a => a.length >= 3).sort((u, v) => { const cu = (Math.min(u[0].a[0], u[0].b[0]) + Math.max(u[0].a[0], u[0].b[0])) / 2, cv = (Math.min(v[0].a[0], v[0].b[0]) + Math.max(v[0].a[0], v[0].b[0])) / 2; return Math.abs(cu - tt.p[0]) - Math.abs(cv - tt.p[0]) || v.length - u.length; })[0];
      LD(id, 'bands', bands.size, band ? band.length : 0); if (!band) continue;
      const xl = Math.min(...band.map(q => Math.min(q.a[0], q.b[0]))), xr = Math.max(...band.map(q => Math.max(q.a[0], q.b[0])));
      const lv2 = vert.map(q => ({ x: q.a[0], lo: Math.min(q.a[1], q.b[1]), hi: Math.max(q.a[1], q.b[1]) }));
      const A = lv2.filter(q => q.x <= xl + 60 * k && q.x >= xl - 1200 * k).sort((a, b) => a.x - b.x), B = lv2.filter(q => q.x >= xr - 60 * k && q.x <= xr + 1200 * k).sort((a, b) => a.x - b.x);
      LD(id, 'xl', Math.round(xl), 'xr', Math.round(xr), 'A', JSON.stringify(A.map(q => Math.round(q.x))), 'B', JSON.stringify(B.map(q => Math.round(q.x))));
      if (A.length < 2 || B.length < 2) continue;
      // 每肢取最长的那几条（覆盖下柱全高的边线），两肢竖向共同覆盖 ≥80%
      const top2 = G => { const m = Math.max(...G.map(q => q.hi - q.lo)); return G.filter(q => q.hi - q.lo >= 0.7 * m); };
      const A2 = top2(A), B2 = top2(B);
      const loA = Math.min(...A2.map(q => q.lo)), hiA = Math.max(...A2.map(q => q.hi)), loB = Math.min(...B2.map(q => q.lo)), hiB = Math.max(...B2.map(q => q.hi));
      const ov = Math.min(hiA, hiB) - Math.max(loA, loB); if (ov < 0.8 * Math.min(hiA - loA, hiB - loB)) continue;
      const wA = Math.max(...A2.map(q => q.x)) - Math.min(...A2.map(q => q.x)), wB = Math.max(...B2.map(q => q.x)) - Math.min(...B2.map(q => q.x));
      const cA = (Math.max(...A2.map(q => q.x)) + Math.min(...A2.map(q => q.x))) / 2, cB = (Math.max(...B2.map(q => q.x)) + Math.min(...B2.map(q => q.x))) / 2, dLimb = (cB - cA) / k;
      // 两肢可以不一样宽（如吊车肢、屋盖肢截面不同），各自宽度合理即可；截面各取各自旁边的文字
      if (dLimb > 3000 || dLimb < 400 || [wA, wB].some(w => w / k < 80 || w / k > 1300)) continue;
      const Ag = A2, Bg = B2;
      // 缀条：两组之间的斜线（20°~70°）、两端分别落在两肢附近
      const inBand = x => x > xl - 60 * k && x < xr + 60 * k;
      const diag = segs.filter(q => { const dx = Math.abs(q.b[0] - q.a[0]), dy = Math.abs(q.b[1] - q.a[1]); const ang = Math.atan2(dy, dx) * 180 / Math.PI; return ang > 20 && ang < 70 && inBand(q.a[0]) && inBand(q.b[0]) && dx > 0.6 * (xr - xl) && Math.min(q.a[1], q.b[1]) >= Math.max(loA, loB) - 100 * k && Math.max(q.a[1], q.b[1]) <= Math.min(hiA, hiB) + 100 * k; });
      // 一根角钢画成两条平行边线：同方向、相互距离小于 0.2 m 实长的算一根
      const dg = []; for (const q of diag) { const sl = Math.sign((q.b[0] - q.a[0]) * (q.b[1] - q.a[1])), my = (q.a[1] + q.b[1]) / 2; if (!dg.some(o => o.sl === sl && Math.abs(o.my - my) < 200 * k)) dg.push({ sl, my, L: Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]) / k }); }
      LD(id, 'diag', diag.length, dg.length); if (dg.length < 2) continue; // 两肢之间没有连续缀条：可能是两根独立柱，不按格构柱算
      seen.add(id + '|' + sh);
      // 肢截面：每组旁边最近的截面文字（可旋转、可无 H 前缀）
      const secT = texts.filter(u => u.p[1] > y0 && u.p[1] < y1 && u.p[0] > x0 && u.p[0] < x1).map(u => ({ u, sp: parseSpec((u.text || '').trim()) })).filter(o => o.sp && /^(H|H2|I|CH|BOX)$/.test(o.sp.kind));
      const near = (grp, lo, hi) => { const gx0 = Math.min(...grp.map(q => q.x)), gx1 = Math.max(...grp.map(q => q.x)); let b = null, bd = Infinity; for (const o of secT) { if (o.u.p[1] < lo || o.u.p[1] > hi) continue; const d = o.u.p[0] < gx0 ? gx0 - o.u.p[0] : o.u.p[0] > gx1 ? o.u.p[0] - gx1 : 0; if (d < bd) { bd = d; b = o; } } return bd <= 1500 * k ? b : null; };
      const sA = near(Ag, loA, hiA), sB = near(Bg, loB, hiB);
      const spA = sA?.sp || sB?.sp, spB = sB?.sp || sA?.sp; if (!spA || !spB) continue;
      // 肢截面已写成“2H…”（几肢拼写在一起）的，刚架立面模块已按肢数算过，这里不重复
      if ((spA.mult || 1) > 1 || (spB.mult || 1) > 1) { LD(id, 'mult spec, handled by frame'); continue; }
      // 下柱高：标高文字里离两肢底、顶最近的那两个；和图形长度对照
      const lvNear = y => lv.reduce((b, o) => Math.abs(o.y - y) < Math.abs(b.y - y) ? o : b, lv[0]);
      const bot = lvNear(Math.max(loA, loB)), top = lvNear(Math.min(hiA, hiB));
      const Ht = Math.round((top.v - bot.v) * 1000), Hg = Math.round(ov / k);
      const Hlimb = Ht > 0 && Math.abs(Ht - Hg) <= Math.max(150, 0.03 * Ht) ? Ht : Hg;
      // 标高文字算的下柱高和图上按比例量的要对得上（GPT 第 2 轮：差超过 150 mm 或 3% 不自动算）：对不上多半不是格构柱立面（刚架整榀立面、比例不同的局部）
      if (!(Ht > 0) || Math.abs(Ht - Hg) > Math.max(150, 0.03 * Ht)) { LD(id, 'height mismatch', Ht, Hg); continue; }
      const hNote = lvBad;
      // 零件材料表：同一张图、表头含“零件规格”的表，构件编号列写这个编号的那几行
      const hdr = partHdrs.filter(u => sheetOf(u.p) === sh).sort((a, b) => Math.hypot(a.p[0] - tt.p[0], a.p[1] - tt.p[1]) - Math.hypot(b.p[0] - tt.p[0], b.p[1] - tt.p[1]))[0];
      const parts = []; if (hdr) { const lenH = texts.find(u => /长度/.test(u.text || '') && Math.abs(u.p[1] - hdr.p[1]) < 1.5 * hdr.h && Math.abs(u.p[0] - hdr.p[0]) < 30 * hdr.h);
        for (const u of texts) { if (sheetOf(u.p) !== sh || u.p[1] >= hdr.p[1] || hdr.p[1] - u.p[1] > 60 * hdr.h || Math.abs(textCenter(u)[0] - textCenter(hdr)[0]) > 2.5 * hdr.h) continue; const sp = parseSpec((u.text || '').trim()); if (!sp) continue;
          const ln = lenH ? texts.find(v => Math.abs(v.p[1] - u.p[1]) < 0.6 * u.h && Math.abs(textCenter(v)[0] - textCenter(lenH)[0]) < 2.5 * hdr.h && /^\s*\d{2,5}\s*$/.test(v.text || '')) : null;
          // 零件编号：同一行、规格左边最近的纯数字
          const no = texts.filter(v => sheetOf(v.p) === sh && Math.abs(v.p[1] - u.p[1]) < 0.6 * u.h && v.p[0] < u.p[0] && u.p[0] - v.p[0] < 6 * hdr.h && /^\s*\d{1,3}\s*$/.test(v.text || '')).sort((a, b) => b.p[0] - a.p[0])[0];
          parts.push({ spec: sp, text: u.text.trim(), len: ln ? +ln.text.trim() : null, no: no ? no.text.trim() : null, rowY: u.p[1] }); } }
      // 零件块数（文字路）：立面里零件编号圈出现几次。范围 = 两肢外各放 1.5 m、柱底下 1 m 到肩梁上 1.5 m；
      //   剖切符号（有“N-N”剖面图名、同一高度左右成对出现的数字）不算；材料表本身不算
      const ex0 = Math.min(cA, cB) - 1500 * k, ex1 = Math.max(cA, cB) + 1500 * k, ey0 = Math.max(loA, loB) - 1000 * k, ey1 = Math.min(hiA, hiB) + 1500 * k;
      const inEl = u => sheetOf(u.p) === sh && u.p[0] >= ex0 && u.p[0] <= ex1 && u.p[1] >= ey0 && u.p[1] <= ey1 && !(hdr && u.p[1] < hdr.p[1] && hdr.p[1] - u.p[1] < 60 * hdr.h && Math.abs(u.p[0] - hdr.p[0]) < 30 * hdr.h);
      const secNo = new Set(texts.filter(u => sheetOf(u.p) === sh).map(u => /^\s*(\d{1,2})\s*-\s*(\d{1,2})\s*$/.exec(u.text || '')).filter(m => m && m[1] === m[2]).map(m => m[1]));
      const nums = texts.filter(u => /^\s*\d{1,3}\s*$/.test(u.text || '') && inEl(u));
      const isSecMark = u => { const v = u.text.trim(); return secNo.has(v) && nums.some(w => w !== u && w.text.trim() === v && Math.abs(w.p[1] - u.p[1]) < 0.6 * u.h && Math.abs(w.p[0] - u.p[0]) > 0.8 * Math.abs(cB - cA)); };
      for (const q of parts) q.nEl = q.no ? nums.filter(u => u.text.trim() === q.no && !isSecMark(u)).length : 0;
      // 图形路：两肢之间的水平横缀条（长度 ≥ 60% 肢间净距，按高度去重）
      const horiz = []; for (const q of segs) { if (Math.abs(q.a[1] - q.b[1]) > 1 || Math.min(q.a[0], q.b[0]) > xl + 60 * k || Math.max(q.a[0], q.b[0]) < xr - 60 * k) continue; if (Math.abs(q.b[0] - q.a[0]) < 0.6 * (xr - xl)) continue;
        const y = q.a[1]; if (y < Math.max(loA, loB) - 100 * k || y > Math.min(hiA, hiB) + 100 * k) continue; if (!horiz.some(h => Math.abs(h - y) < 200 * k)) horiz.push(y); }
      // 图名不在图框里、按中位尺寸开的窗只是候选：还要有属于这个编号的零件材料表，才自动计量
      if (synth && !parts.length) { LD(id, 'synth window without part table'); continue; }
      const angs = parts.filter(q => /^(L|T|CH)$/.test(q.spec.kind) && q.len).sort((a, b) => b.len - a.len);
      const dgL = dg.map(o => o.L).sort((a, b) => a - b)[Math.floor(dg.length / 2)];
      const lac = angs.find(q => Math.abs(q.len - dgL) <= Math.max(50, 0.05 * dgL)) || angs[0] || null;
      lattice.push({ id, title: `${id} ${texts.find(u => SCALE.test(u.text || '') && Math.abs(u.p[1] - tt.p[1]) < 1.2 * tt.h && u.p[0] > tt.p[0])?.text.trim() || ''}`.trim(), sheet: sh, p: tt.p, k,
        geomHeight:Hg, labelHeight:Ht, sameLabel: !sA||!sB||sA.u===sB.u,
        limbLocations:[sA?.u.p,sB?.u.p], geomWidths:[Ag,Bg].map(g=>Math.round((Math.max(...g.map(q=>q.x))-Math.min(...g.map(q=>q.x)))/k)),
        limbs: [{ spec: spA, text: sA?.u.text.trim() || spA.text, len: Hlimb }, { spec: spB, text: sB?.u.text.trim() || spB.text, len: Hlimb }], dLimb: Math.round(dLimb), bot: bot.v, top: top.v, hNote,
        lacing: lac ? { spec: lac.spec, text: lac.text, len: lac.len, n: dg.length, gLen: Math.round(dgL), src: '材料表单长' } : { spec: null, text: '', len: Math.round(dgL), n: dg.length, src: '图上量' },
        plates: parts.filter(q => q.spec.kind === 'PL' && q.len).map(q => ({ no: q.no, text: q.text, len: q.len, nEl: q.nEl, kg: Math.round(q.spec.wPerM * q.len / 1000 * 10) / 10 })),
        // 其它角钢（横缀条、附加缀条）：零件编号在立面里的块数（文字路）和两肢间水平杆数（图形路）
        angles: parts.filter(q => /^(L|T|CH)$/.test(q.spec.kind) && q.len && q !== lac).map(q => ({ no: q.no, spec: q.spec, text: q.text, len: q.len, nEl: q.nEl })), nHoriz: horiz.length, lacNEl: lac ? lac.nEl : 0 }); }
    // 实例数：各平面视图里这个编号出现几次（不含详图图名、材料表/构件表行），取最多的一张
    for (const L of lattice) { const per = new Map();
      for (const t of texts) { if ((t.text || '').trim() !== L.id || cand.includes(t)) continue; const tt = titleOf(t.p); if (!tt || tt.detail || /详图|大样|节点|立面|剖面/.test(tt.text || '')) continue;
        if (partHdrs.some(u => sheetOf(u.p) === sheetOf(t.p) && u.p[1] > t.p[1] && u.p[1] - t.p[1] < 60 * u.h && Math.abs(u.p[0] - t.p[0]) < 30 * u.h)) continue;
        if (specMap.get(L.id)?.some(e => e.p && Math.abs(e.p[0] - t.p[0]) < 1 && Math.abs(e.p[1] - t.p[1]) < 1)) continue;
        per.set(tt, (per.get(tt) || 0) + 1); }
      const best = [...per].sort((a, b) => b[1] - a[1])[0]; L.n = best ? best[1] : 0; L.nFrom = best ? best[0].text : ''; L.nViews = [...per].map(([t, n]) => `${t.text}×${n}`);
      // 刚架立面里标的格构柱编号：每处 × 该榀刚架的榀数（同一编号在立面里出现几次就是每榀几根）。和平面数取大的，两者对不上就提示
      const fr = new Map();
      for (const t of texts) { if ((t.text || '').trim() !== L.id || cand.includes(t)) continue; const tt = titleOf(t.p); const m = /([A-Z]{1,3}-?\d{1,2}[A-Za-z]?)\s*(详图|立面)/.exec(tt?.text || ''); if (!m) continue;
        const fid = nidF(m[1]); if (!(frameCnt[fid] > 0)) continue; fr.set(fid, (fr.get(fid) || 0) + 1); }
      const nF = [...fr].reduce((a, [f, c]) => a + c * frameCnt[f], 0); L.nFrame = nF; L.nFrameBy = [...fr].map(([f, c]) => `${f}立面每榀${c}根×${frameCnt[f]}榀`);
      // 刚架立面能逐榀定位柱位，优先用它；平面数更多时多出的不自动补（GPT 第3轮：确认柱位才补），列待核
      L.nPlan = L.n; L.nExtra = 0;
      if (nF > 0) { L.n = nF; L.nFrom = '刚架立面'; if (L.nPlan > nF) L.nExtra = L.nPlan - nF; }
      L.nWarn = nF > 0 && L.nPlan > 0 && L.nPlan !== nF ? `平面图标了 ${L.nPlan} 处，刚架立面逐榀数出 ${nF} 根，按刚架立面计${L.nExtra ? `，多出的 ${L.nExtra} 根找不到对应柱位，列待核没计入` : ''}` : ''; }
  }
  // 图形与文本的独立复核共用坐标系和视图边界，不复用已配线的构件根数。
  // 牛腿截面：立面上只量得到高和伸出长，截面从牛腿大样找——旁边写着“双面设置/牛腿”的 H 截面，按截面高对应（大样图名常只写 1-1、2-2，没有“牛腿”两个字）
  const corbSpec = (() => { if (!frameParts.some(f => f.corb)) return null; const colS = new Set(frameParts.filter(f => f.vert).map(f => (f.spec?.text || '').toUpperCase().replace(/\s/g, ''))), m = new Map(), ribs = texts.filter(t => /^-?\s*\d{1,2}\s*[xX×*]\s*\d{2,3}$/.test((t.text || '').trim())),
      keys = texts.filter(t => /^双面设置$/.test((t.text || '').trim()) && ribs.some(u => dist(u.p, t.p) <= 3 * (t.h || 300))); // “-14x185 / 双面设置”：牛腿上吊车梁正下方那对加劲板的写法
    for (const t of texts) { const x = (t.text || '').trim(), mm = /^(?:牛腿\s*[:：]?\s*)?((?:H|WH|BH)\s*[\d(（].*)$/i.exec(x); if (!mm || x.length > 32) continue; const own = /^牛腿/.test(x); const h = t.h || 300; if (!own && !keys.some(u => Math.abs(u.p[0] - t.p[0]) < 25 * h && Math.abs(u.p[1] - t.p[1]) < 25 * h)) continue;
      const sp = parseSpec(mm[1]); if (!sp || sp.kind !== 'H' || !sp.wPerM || (!own && colS.has(sp.text.toUpperCase().replace(/\s/g, '')))) continue; const k = sp.text.toUpperCase().replace(/\s/g, ''), o = m.get(k) || m.set(k, { spec: sp, n: 0, own: false }).get(k); o.n++; o.own = o.own || own; }
    // 刚架立面里用引线指着牛腿写的截面、“牛腿…节点”大样里写的截面，也当牛腿截面（和柱截面一样的除外：那是大样里的柱）
    for (const x of frameBrk.map(b => b.spec).concat((craneBracket || []).map(b => b.spec))) { const sp = parseSpec(x), k = (sp?.text || '').toUpperCase().replace(/\s/g, ''); if (!sp || sp.kind !== 'H' || colS.has(k)) continue; const o = m.get(k) || m.set(k, { spec: sp, n: 0, own: false }).get(k); o.n++; }
    return [...m.values()].sort((a, b) => (b.own - a.own) || b.n - a.n); })();
  // 刚架立面里认出的双肢格构柱：缀条规格（柱旁“HZT…+XZT…”优先，没有就用格构柱大样里“缀条”下面写的规格）、附加缀条、肩梁板厚
  const latInfo = (() => { const fl = frameParts.filter(f => f.lat); if (!fl.length) return null;
    const specBy = re => { const m = new Map(); for (const t of texts) { const x = (t.text || '').trim(); if (!re.test(x)) continue; const self = x.replace(re, '').replace(/^[:：]/, '').trim(); let sp = self ? parseSpec(self) : null;
        if (!sp && !self) { const u = texts.filter(u => u !== t && dist(u.p, t.p) <= 3.5 * (t.h || 300) && Math.abs(Math.sin((u.rot || 0) - (t.rot || 0))) < 0.1).map(u => ({ u, sp: parseSpec((u.text || '').trim()) })).filter(o => o.sp && /^(L|T|CH)$/.test(o.sp.kind)).sort((a, b) => dist(a.u.p, t.p) - dist(b.u.p, t.p))[0]; sp = u?.sp || null; }
        if (!sp || !/^(L|T|CH)$/.test(sp.kind)) continue; const o = m.get(sp.text) || m.set(sp.text, { sp, n: 0, p: t.p }).get(sp.text); o.n++; }
      const b = [...m.values()].sort((a, b) => b.n - a.n)[0]; return b ? { spec: b.sp, n: b.n, title: titleOf(b.p)?.text?.trim() || '' } : null; };
    const main = specBy(/^缀条/), add = specBy(/^附加缀条/);
    // 肩梁板厚：写了“肩梁”的那张大样图上的“t=12mm”“t=16mm”，薄的是腹板、厚的是翼缘
    const ts = []; for (const u of texts) { if (!/肩梁/.test(u.text || '')) continue; for (const t of texts) { const m = /^t\s*[=＝]\s*(\d{1,2})\s*(mm)?$/i.exec((t.text || '').trim()); if (m && +m[1] >= 8 && dist(t.p, u.p) < 40 * (u.h || 300)) ts.push(+m[1]); } }
    const u = [...new Set(ts)].sort((a, b) => a - b); return { main, add, tw: u.length > 1 ? u[0] : null, tf: u.length > 1 ? u[u.length - 1] : null }; })();
  // 立面量到的牛腿管住了大部分吊车柱才整套改用（免得和“牛腿详图 × 支座数”两套重复）
  const corbUse = (() => { let a = 0, b = 0; for (const f of frameParts) { if (!f.vert || f.lat) continue; if (f.crane || f.corCol) a += f.n || 1; if (f.corCol) b += f.n || 1; } return b > 0 && b >= 0.6 * a; })();
  // 吊车梁详图逐块量（梁长、加厚的腹板、加劲肋、支座端板）：编号在构件表里有 H 型截面、又像吊车梁的都去找详图
  let craneDet = []; try { const beams = [];
    for (const [id, arr] of specMap) { if (!/^(?:GDL|DCL|DL|CB)[-－_]?\d/i.test(id) && !arr.some(a => /吊车梁/.test(a.name || ''))) continue;
      const seenW = new Set(); for (const a of arr) { const sp = a.spec; if (!sp || !/^H2?$/.test(sp.kind) || !(sp.dims?.h >= 300) || sp.dims.hs || seenW.has(Math.round(sp.wPerM * 100))) continue; seenW.add(Math.round(sp.wPerM * 100)); beams.push({ id, specText: sp.text, dims: sp.dims, bays: [] }); } } // 同一编号在几张表里截面不一样的，每种都按详图试，网站再按实际采用的截面配
    if (beams.length) craneDet = measureCraneBeams({ F, beams }); } catch (e) { craneDet = []; }
  // 吊车梁和柱、牛腿之间单独下料的连接板、斜撑、走道板端板、车挡：从节点图里读（crane-node.js）
  let craneNode = null; try { craneNode = readCraneNodes({ F }); } catch (e) { craneNode = null; }
  // 预埋件（锚板 + 锚筋）详图：门柱脚、梯柱脚、梯段落地处（embeds.js）
  let embeds = []; try { embeds = readEmbeds({ F }); } catch (e) { embeds = []; }
  // 悬挑雨篷梁、柱上和拉杆两头的连接板（canopy-node.js）
  let canopyNode = null; try { canopyNode = readCanopyNode({ F }); } catch (e) { canopyNode = null; }
  // 焊在屋面梁上的小板：檩托板、隅撑连接板（small-plates.js）
  let smallPlates = { cleat: null, brace: null }; try { smallPlates = readSmallPlates({ F }); } catch (e) { smallPlates = { cleat: null, brace: null }; }
  // 双肢支撑（2[14a、2L140x12）的缀条：构件表备注写“设直缀条和斜缀条L63x6，间距<=1.0B”；或备注写“双片支撑缀条，详节点图”，规格在注明“适用于ZC4”的详图里
  const braceLace = (() => { const out = {}; const idT = texts.filter(t => specMap.has((t.text || '').trim()));
    for (const t of texts) { const s = (t.text || '').replace(/\s+/g, ''); if (!/缀条/.test(s) || !/设|详/.test(s)) continue; const h = t.h || 300;
      const row = idT.filter(u => u.p[0] < t.p[0] && t.p[0] - u.p[0] < 60 * h && Math.abs(u.p[1] - t.p[1]) < 2.2 * h && sheetOf(u.p) === sheetOf(t.p)).sort((p, q) => Math.abs(p.p[1] - t.p[1]) - Math.abs(q.p[1] - t.p[1]))[0]; if (!row) continue; const id = row.text.trim();
      const m = /缀条((?:2)?[L∠]\d+[xX×*]\d+(?:[xX×*]\d+)?)/.exec(s), g = /间距(?:<=|≤|＜=|<|＜|为|@)?(\d{3,4})(?![\d.]*[Bb])/.exec(s), r = /间距(?:<=|≤|＜=|<|＜|为)?(\d(?:\.\d+)?)[Bb]/.exec(s);
      if (m) { const sp = parseSpec(m[1]); if (sp) out[id] = { spec: sp, text: m[1], pitch: g ? +g[1] : 0, rel: r ? +r[1] : g ? 0 : 1, straight: /直缀条/.test(s) || !/斜缀条/.test(s), diag: /斜缀条/.test(s) || !/直缀条/.test(s), src: t.text.trim() }; continue; }
      if (!/详/.test(s)) continue; const nk = v => v.toUpperCase().replace(/[-－_\s]/g, ''); const cap = texts.find(u => /适用于/.test(u.text || '') && nk(u.text).includes(nk(id))); if (!cap) continue;
      const c = new Map(); for (const u of texts) { const q = /^((?:2)?[L∠]\s*\d+[xX×*]\d+)$/.exec((u.text || '').trim()); if (!q || Math.abs(u.p[0] - cap.p[0]) > 30 * cap.h || u.p[1] < cap.p[1] || u.p[1] > cap.p[1] + 30 * cap.h || sheetOf(u.p) !== sheetOf(cap.p)) continue; c.set(q[1], (c.get(q[1]) || 0) + 1); }
      const b = [...c].sort((p, q) => q[1] - p[1])[0], sp = b && parseSpec(b[0]); if (sp) out[id] = { spec: sp, text: b[0], pitch: 0, rel: 1, straight: true, diag: true, src: `${t.text.trim()}；详图“${cap.text.trim()}”里写 ${b[0]}` }; }
    return out; })();
  // 桁架式/门形柱间支撑：构件表没有规格，单独画了“ZC3详图”，杆件规格直接写在杆旁（“圆管Φ219x6.0”“Φ140x4.0”）。
  //   详图里每根杆画成一对平行线，间距 = 管径/肢宽：按间距认是哪种规格，逐根量长度；个数 = 立面布置图上标的编号数
  const braceAsm = (() => { const out = []; for (const ns of noSpecIds || []) { const esc = ns.id.replace(/[-－]/g, '[-－]?'), re = new RegExp('^' + esc + '\\s*(?:构件)?\\s*(?:详图|大样图?|立面图?)$', 'i');
      const cap = texts.filter(t => re.test((t.text || '').trim())).sort((p, q) => q.h - p.h)[0]; if (!cap) continue; const h = cap.h, cx = textCenter(cap)[0], sh = sheetOf(cap.p);
      const inR = p => Math.abs(p[0] - cx) < 14 * h && p[1] > cap.p[1] && p[1] < cap.p[1] + 24 * h && sheetOf(p) === sh;
      const sp = new Map(); for (const t of texts) { if (t === cap || !inR(t.p)) continue; const s = (t.text || '').trim(); if (s.length > 20) continue; const q = parseSpec(s); if (!q || !/^(?:PIPE|L|CH)$/.test(q.kind) || q.mult > 1) continue; const w = q.dims.D || q.dims.d || q.dims.od || q.dims.a || q.dims.h; if (!(w >= 50)) continue; const kk = q.kind + w + '|' + q.wPerM.toFixed(2); (sp.get(kk) || sp.set(kk, { q, w, n: 0 }).get(kk)).n++; }
      if (!sp.size) continue; const S = [...sp.values()]; if (S.some((a, i) => S.some((b, j) => j > i && Math.abs(a.w - b.w) < 0.05 * a.w))) continue; // 两种规格一样粗，分不开
      const sg = segs.filter(q => q.L > 300 && inR(q.a) && inR(q.b) && !/轴|AXIS|标注|DIM|中心/i.test(q.layer || '')).map(q => ({ ...q, u: [(q.b[0] - q.a[0]) / q.L, (q.b[1] - q.a[1]) / q.L] }));
      const pairs = k => { const r = [], used = new Set(); for (let i = 0; i < sg.length; i++) { const A = sg[i]; if (used.has(i)) continue; let best = null; for (let j = 0; j < sg.length; j++) { if (j === i || used.has(j)) continue; const B = sg[j]; if (B.layer !== A.layer || Math.abs(A.u[0] * B.u[1] - A.u[1] * B.u[0]) > 0.012) continue;
            const m = [(B.a[0] + B.b[0]) / 2 - A.a[0], (B.a[1] + B.b[1]) / 2 - A.a[1]], d = Math.abs(m[0] * A.u[1] - m[1] * A.u[0]), al = m[0] * A.u[0] + m[1] * A.u[1]; const s = S.find(o => Math.abs(d - o.w * k) < 0.04 * o.w * k); if (!s) continue; if (Math.min(A.L, B.L) < 0.7 * Math.max(A.L, B.L) || al < 0.25 * A.L || al > 0.75 * A.L) continue;
            const e = Math.abs(d - s.w * k) / (s.w * k) + Math.abs(al - A.L / 2) / A.L; if (!best || e < best.e) best = { e, j, s, L: Math.max(A.L, B.L) / k, A: A.L > B.L ? A : B }; }
          if (best && best.L > 5 * best.s.w) { used.add(i); used.add(best.j); r.push(best); } } return r; };
      let bestK = null; for (const k of [1, 2, 0.5, 4, 5, 10, 0.2, 0.1]) { const r = pairs(k); if (S.every(s => r.some(x => x.s === s)) && (!bestK || r.length > bestK.r.length)) bestK = { k, r }; } if (!bestK) continue;
      // 水平杆两头伸进柱子的，截到柱皮
      const vs = segs.filter(q => q.L > 2500 * bestK.k && Math.abs(q.a[0] - q.b[0]) < 0.01 * q.L && /柱|COL/i.test(q.layer || '') && sheetOf(q.a) === sh).map(q => ({ x: q.a[0], y0: Math.min(q.a[1], q.b[1]), y1: Math.max(q.a[1], q.b[1]) }));
      const mem = new Map(); for (const x of bestK.r) { let L = x.L; if (Math.abs(x.A.u[1]) < 0.02) { const y = x.A.a[1], xa = Math.min(x.A.a[0], x.A.b[0]), xb = Math.max(x.A.a[0], x.A.b[0]), v = vs.filter(q => q.y0 < y && q.y1 > y), l = Math.max(xa, ...v.filter(q => q.x > xa && q.x < xa + 700 * bestK.k).map(q => q.x)), r = Math.min(xb, ...v.filter(q => q.x < xb && q.x > xb - 700 * bestK.k).map(q => q.x)); if (r - l > 0.7 * (xb - xa)) L = (r - l) / bestK.k; }
        const kk = x.s.q.text + '|' + Math.round(L / 20); const o = mem.get(kk) || mem.set(kk, { spec: x.s.q, text: x.s.q.text, L: Math.round(L), n: 0 }).get(kk); o.n++; }
      out.push({ id: ns.id, n: ns.n, titles: ns.titles, cap: cap.text.trim(), p: cap.p, k: bestK.k, members: [...mem.values()] }); }
    return out; })();
  // 材质：图上写了 Q235/Q355 的文字全部记下来（在哪张图、是不是跟着截面写的）；构件表里材质列离得远、当初没取到的，按同一行往右找最近的材质格子补上
  const matTexts = []; { const GRADE = /Q\s?[2-6]\d[05]\s?[A-E]?/i, PURE = /^\s*Q\s?[2-6]\d[05]\s?[A-E]?\s*$/i, cells = [];
    for (const t of texts) { const x = t.text || ''; if (!GRADE.test(x)) continue; if (PURE.test(x)) { cells.push(t); continue; } const sp = x.length < 60 ? parseSpec(x) : null; matTexts.push({ s: x, view: titleOf(t.p)?.text || '', sp: sp?.text || '' }); }
    const idAt = texts.filter(t => specMap.has((t.text || '').trim()));
    for (const [id, arr] of specMap) for (const a of arr) { if (a.mat || !a.p) continue; const it = idAt.find(t => t.text.trim() === id && dist(t.p, a.p) < 1) || idAt.filter(t => t.text.trim() === id && sheetOf(t.p) === a.sheet).sort((x, y) => dist(x.p, a.p) - dist(y.p, a.p))[0]; if (!it) continue; const h = it.h || 300;
      const c = cells.filter(t => sheetOf(t.p) === a.sheet && t.p[0] > it.p[0] && Math.abs(t.p[1] - it.p[1]) < 0.6 * h && t.p[0] - it.p[0] < 80 * h).sort((x, y) => x.p[0] - y.p[0])[0]; if (!c) continue;
      if (idAt.some(t => t !== it && Math.abs(t.p[1] - it.p[1]) < 0.6 * h && t.p[0] > it.p[0] + h && t.p[0] < c.p[0])) continue; a.mat = c.text.trim().toUpperCase().replace(/\s/g, ''); a.matCell = true; } }
  // 平面只画一座、柱脚图里有几座的独立小结构（房中房等）：见 site-copies.js
  let siteCopy = { out: [], dbg: [] };
  { const byV = new Map(); for (const g of lines) { if (!/柱|COL|GZ/i.test(g.layer || '')) continue; const P = g.pts || []; if (P.length < 4 || !(g.closed || dist(P[0], P[P.length - 1]) < 5)) continue;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of P) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
      const w = x1 - x0, h = y1 - y0; if (w < 100 || h < 100 || w > 1500 || h > 1500 || Math.abs(w - h) > 0.6 * Math.max(w, h)) continue; const c = [(x0 + x1) / 2, (y0 + y1) / 2, Math.max(w, h)], tt = titleOf(c); if (tt) (byV.get(tt) || byV.set(tt, []).get(tt)).push(c); }
    siteCopy = siteCopies({ titles, colSyms: byV, axPos, baseFeet, titleOf, levelOf: tt => viewLevels[tt.text] ?? (colNotes.find(n => n.tt === tt) || {}).v });
    for (const c of siteCopy.out) warnings.push(`「${c.titles.map(t => t.text).join('」「')}」：${c.why}，按 ${c.k} 座计（多出来的 ${c.k - 1} 座列为推算，请核对）`); }
  for (const o of noView.values()) warnings.push(o.view ? `「${o.view}」里有 ${o.n} 根斜着画的线（共 ${(o.len / 1000).toFixed(1)} m，图层 ${o.layer}）没写编号：这张图写了编号的檩条全是横平竖直的，这些多半是旁边大样图里的斜杆，没有计入（不套用“未注明均为 ${o.id}”），请核对`
    : `有 ${o.n} 根没写编号的线（图层 ${o.layer}）不在任何一张布置图范围里，多半是节点大样，没有计入（不套用“未注明均为 ${o.id}”），请核对`);
  if (rowShift.length) warnings.push(`檩条编号写在上下两排线中间、靠最近的线会配错排的，有 ${rowShift.reduce((p, q) => p + q, 0)} 处按上下顺序一一对应重新配了`);
  for (const id of hungNo) delete frameHung[id]; // 同一编号另有一张立面量到了柱的，按有柱算
  for (const h of Object.values(frameHung)) warnings.push(`${h.frame}：立面里只有挑出来的梁、没有自己的柱（${h.by === 'break' ? '梁靠着的那根柱画了折断线，是主体刚架的柱，在主体刚架立面里算' : '雨篷刚架立面里的截面文字都配上了梁和撑杆，没有哪根柱写了截面'}），没有另外补柱，请核对`);
  const result70 = { frameHung, noteBay, rowShift, noView: [...noView.values()], bandNotes, secTypos, matTexts, noteLayers, frameBase, footOff, siteCopies: siteCopy.out.map(c => ({ ...c, titles: c.titles.map(t => t.text) })), siteCopyDbg: siteCopy.dbg, strutSpecs, braceAsm, braceLace, craneDet, craneNode, embeds, smallPlates, canopyNode, zoneIdAt, latInfo, corbSpec, corbUse, frameColMiss, frameTxt, lattice, craneGraph, crossTally, supportAxes:axPos, lowerAxes, frameAtAxis, colAtFrame, colDefDbg, walkOutlines, readIssues:audit.issues, frameNodes, frameBrk, stairCols, colNoteTop, craneBracket, noteTies, viewMult, equivNotes, footprint, colOnFrame, colNumAx, colSpanPlan, colSpanDbg, frameAxes: frameAxes ? [...frameAxes] : null, anchorWashers, roofYC, platPlate, craneWalk, craneAux, titleInfo: titles.map(t => ({ text: t.text, sheet: sheetOf(t.p), detail: !!t.detail })), _viewAt: viewAt, _viewMaps: viewMaps, _vmDbg: vmDbg, _titleNear: titleNear, stairFlight, wallPanel, wallViews, canopyTxt, _strips: strips, _axisSegs: axisSegs, viewAxes, framePerT, frameCnt, frameIds, baseAnchors, viewAxesLoose, sheetRank, secParts, addOns, colStack, colFree, slabViews, stud, _colStackDbg: colStackDbg, stairPlates, typCanopy, noSpecIds, noSpecEst: [...estNoSpec].map(([id, v]) => Object.assign({ id }, v)), frameDupIds, canopySec: canopySec.map(c => ({ title: c.title.text, bldg: c.title.bldg || '', located: c.located, k: c.k, kBad: c.kBad || '', n: c.items.length, kg: Math.round(c.items.reduce((a, g) => a + g.len / 1000 * g.spec.wPerM, 0)) })), secParent, struts, flyBr, gutters, rodDouble, roofBuild, colTopTexts, bldgs, roofLv, steelBase, specConflicts, frameDbg, frameParts, _views, _runs: runs, _titles: titles, _sheets: sheets, _texts: texts, elevMax, viewLevels, weakRigid, textList, stairId, parapet, tread, mentions, footEncased, anchors, baseFeet, specFor, levels, labelCount: labels.reduce((m, l) => (m[l.id] = (m[l.id] || 0) + 1, m), {}), pointLabels: pointLabels.map(l => ({ id: l.id, p: l.t.p, sheet: l.sheet, title: titleOf(l.t.p), brk: bracketLen(l), leadMiss: l.leadMiss || null })), rows: [...rows.values()], unmatched: unmatched.map(l => ({ id: l.id, p: l.t.p, c: l.c, rot: l.t.rot, h: l.t.h })), specMap, memberLayers, layerHits: [...layerHits], warnings, defaults, pieces, unlabeled, ambiguous, sheets, titles: titles.map(t => t.text), stats: { texts: texts.length, lines: lines.length, labels: labels.length, unmatched: unmatched.length } };
  Object.defineProperty(result70, 'evidenceInput', {value:{F, titles, titleOf, sheetOf, tableIdKeys, extraTexts:opt.extraTexts||[], lostArcs}});
  return result70;
}

// ---------- 柱脚详图逐块算板（通用）----------
// 柱脚详图（图名 = 柱脚平面上的柱脚编号 ZJ01、ZJ3a…）放大画（常见 1:10、1:15、1:20），这里把底板、加劲板、抗剪键逐块量出来：
//   定位：这个详图里那一组锚栓孔（数锚栓时已经找到）就在底板平面里 → 包住整组孔的最小矩形（闭合矩形，或四条线围成的矩形）= 底板
//   ① 放大比例 k：详图里尺寸标注的“图上长 ÷ 标注数”（多数相同的那个）；没有标注时用“垫板-20x160x160”这类方形垫板的画法反推
//   ② 底板长宽 = 矩形 ÷ k；板厚：先看文字（“底板厚36”“底板-36x…”“底板 t=36”），再看详图立面里和底板同宽的那块薄板（闭合矩形或上下两条线）
//   ③ 加劲板：底板矩形里的窄长矩形、或两条挨着的平行线（间距 ÷ k 在 5~40 mm、长 ≥ 3 倍间距）；H 形柱截面（两块翼缘 + 腹板）不算加劲板
//      板厚、板高：先看引线指到这块板的标注（“-16x250h”“-14X270”“t=10mm”），同方向、同厚、同长的板（对称布置的）用同一个标注；
//      没有引线的按“同厚度的标注”；还没有的到立面里量（立在底板上、宽 = 板厚 或 宽 = 板长 的那块，高 ÷ k）
//   ④ 抗剪键：文字“抗剪键 工10 / I16 / H200x200x16x16”，长度 = 立面里底板下面那段竖线 ÷ k
//   板件按外包矩形算（不扣切角、孔）。量不出来的件不猜，列在 miss 里，由网站在提醒里写明
//   ⑤ 双肢柱脚（v73）：两肢各有一块底板时，没有一个矩形能包住全部锚栓孔 → 把孔按最大间隔分成两组，各自按上面的办法量，再合在一起
export function measureFoot(a) {
  const one = measureFoot1(a); if (!one.miss.some(m => /没找到包住锚栓孔的底板轮廓/.test(m)) || !(a.holes?.length >= 8) || a.holes.length % 2) return one;
  let best = null;
  for (const ax of [0, 1]) { const H = [...a.holes].sort((p, q) => p.c[ax] - q.c[ax]), m = H.length / 2, gap = H[m].c[ax] - H[m - 1].c[ax], in0 = H[m - 1].c[ax] - H[0].c[ax], in1 = H[H.length - 1].c[ax] - H[m].c[ax];
    if (gap > 0.15 * Math.max(in0, in1) && Math.abs(in0 - in1) < 0.1 * Math.max(in0, in1) && (!best || gap > best.gap)) best = { gap, g: [H.slice(0, m), H.slice(m)] }; }
  if (!best) return one;
  const cen = g => [g.reduce((s, q) => s + q.c[0], 0) / g.length, g.reduce((s, q) => s + q.c[1], 0) / g.length];
  let r = best.g.map((g, i) => measureFoot1({ ...a, holes: g, others: [...(a.others || []), cen(best.g[1 - i])] }));
  const kOk = r.find(x => x.k); if (kOk) r = r.map((x, i) => x.k ? x : measureFoot1({ ...a, holes: best.g[i], others: [...(a.others || []), cen(best.g[1 - i])], kFix: kOk.k }));
  // 两肢底板一样大，只有一肢标全了的：另一肢照着用
  const has = x => x.plates.some(q => q.name === '底板'); if (!r.some(has)) return one; if (!r.every(has)) { const src = r.find(has); r = [src, { ...src, plates: src.plates.map(q => ({ ...q, est: q.est || '另一肢的柱脚没读全，按这一肢同样算（推算）' })) }]; const kq = src.kg + src.kgQ; r[1].kg = 0; r[1].kgQ = kq; }
  return { ...r[0], split: 2, plates: r.flatMap(x => x.plates), miss: [...new Set(r.flatMap(x => x.miss))], notes: [...new Set(['双肢柱脚：两肢各一块底板，分两组量', ...r.flatMap(x => x.notes)])], kg: r[0].kg + r[1].kg, kgQ: r[0].kgQ + r[1].kgQ };
}
function measureFoot1({ F, holes, cap, dims, sheetOf, others = [], kFix = 0 }) {
  // 每块板都记来源：est 为空 = 按图（文字或图面量取）；est 有值 = 推算（单独成行、列进推算项）
  const out = { id: cap.id, plates: [], miss: [], notes: [], kg: 0, kgQ: 0, k: 0 };
  if (!holes || !holes.length) { out.miss.push('没有锚栓孔组'); return out; }
  const xs0 = [], ys0 = []; for (const g of holes) { const r = g.r || 0; xs0.push(g.c[0] - r, g.c[0] + r); ys0.push(g.c[1] - r, g.c[1] + r); }
  const rH = Math.max(...holes.map(g => g.r || 0), 1);
  const HB = { x0: Math.min(...xs0), x1: Math.max(...xs0), y0: Math.min(...ys0), y1: Math.max(...ys0) };
  const span = Math.max(HB.x1 - HB.x0, HB.y1 - HB.y0, 8 * rH), sh = sheetOf ? sheetOf([(HB.x0 + HB.x1) / 2, (HB.y0 + HB.y1) / 2]) : null;
  const W0 = { x0: HB.x0 - 1.2 * span, x1: HB.x1 + 1.2 * span, y0: HB.y0 - 1.2 * span, y1: HB.y1 + 4 * span };
  const inW = p => p[0] >= W0.x0 && p[0] <= W0.x1 && p[1] >= W0.y0 && p[1] <= W0.y1 && (!sheetOf || sheetOf(p) === sh);
  const BAD = /AXIS|轴|DIM|标注|TEXT|文字|引线|LEAD|螺栓|BOLT|锚栓|HATCH|填充|PUB_|图框|TK|说明/i;
  const C0 = [holes.reduce((a, g) => a + g.c[0], 0) / holes.length, holes.reduce((a, g) => a + g.c[1], 0) / holes.length];
  const own = p => { const d0 = Math.hypot(p[0] - C0[0], p[1] - C0[1]); return others.every(o => Math.hypot(p[0] - o[0], p[1] - o[1]) >= d0); };
  const T = F.filter(g => g.kind === 'text' && g.text && inW(g.p) && own(g.p));
  const PL = F.filter(g => g.kind === 'pl' && g.pts.length >= 2 && g.pts.every(inW));
  const bb = P => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of P) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 }; };
  const rectOf = g => { if (!g.closed || g.pts.length !== 4) return null; const P = g.pts; for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4]; if (Math.abs(a[0] - b[0]) > 0.5 && Math.abs(a[1] - b[1]) > 0.5) return null; } return bb(P); };
  const holeIn = (q, b) => q.c[0] > b.x0 && q.c[0] < b.x1 && q.c[1] > b.y0 && q.c[1] < b.y1;
  // ① 放大比例 k（图上长度 ÷ 实际毫米）：尺寸标注按 1% 聚类，同一位置重复的只算一票，取最大一簇的中位数；
  //   不和图元顺序有关。尺寸不够时用方形垫板（只套住一个孔、孔在正中）反推，至少两块互相对得上
  let k = 0, kWhy = '';
  const kWasher = (() => { const ks = [];
    for (const t of T) { const m = /[-－—]\s*\d{1,2}(?:\.\d)?\s*[xX×*]\s*(\d{2,3})\s*[xX×*]\s*(\d{2,3})/.exec(t.text); if (!m || m[1] !== m[2] || !/垫板/.test(t.text) && !/孔/.test(t.text)) continue; const a = +m[1];
      for (const g of PL) { const b = rectOf(g); if (!b || Math.abs(b.w - b.h) > 0.02 * b.w) continue; const inside = holes.filter(q => holeIn(q, b)); if (inside.length !== 1) continue;
        const q = inside[0]; if (Math.abs((b.x0 + b.x1) / 2 - q.c[0]) > 0.1 * b.w || Math.abs((b.y0 + b.y1) / 2 - q.c[1]) > 0.1 * b.w) continue; ks.push({ k: b.w / a, c: q.c, a }); } }
    const uniq = []; for (const o of ks) if (!uniq.some(u => Math.hypot(u.c[0] - o.c[0], u.c[1] - o.c[1]) < 1e-6 && Math.abs(u.k - o.k) < 0.001 * o.k)) uniq.push(o);
    for (const o of uniq) { const g = uniq.filter(u => Math.abs(u.k - o.k) <= 0.01 * o.k); const nc = new Set(g.map(u => `${Math.round(u.c[0])},${Math.round(u.c[1])}`)).size;
      if (nc >= 2) { const v = g.map(u => u.k).sort((p, q) => p - q); return { k: v[v.length >> 1], a: o.a, n: nc }; } }
    // 只画了一块垫板：要只套住一个孔、孔在正中，且所有这样的框推出的比例都一致
    if (uniq.length && uniq.every(u => Math.abs(u.k - uniq[0].k) <= 0.01 * uniq[0].k)) return { k: uniq[0].k, a: uniq[0].a, n: 1 };
    return null; })();
  { const seen = new Set(), ks = [];
    for (const d of dims) { if (!inW(d.p) || !own(d.p) || !(d.k > 0.05 && d.k < 200)) continue; const key = d.a && d.b ? [d.a, d.b].map(p => `${Math.round(p[0])},${Math.round(p[1])}`).sort().join('|') : `${Math.round(d.p[0])},${Math.round(d.p[1])}`; if (seen.has(key)) continue; seen.add(key); ks.push(d.k); }
    const cl = [...new Set(ks)].map(v => { const m = ks.filter(u => Math.abs(u - v) <= 0.01 * v); return { v, m }; }).sort((p, q) => q.m.length - p.m.length || p.v - q.v);
    const best = cl[0], n = best ? best.m.length : 0, second = best ? Math.max(0, ...cl.filter(c => Math.abs(c.v - best.v) > 0.02 * best.v).map(c => c.m.length)) : 0;
    const med = n ? best.m.slice().sort((p, q) => p - q)[best.m.length >> 1] : 0;
    if (n >= 3 && n >= 0.7 * ks.length && n >= second + 2) { k = med; kWhy = `详图尺寸标注 ${n} 处`; }
    else if (n >= 2 && n >= second + 2 && (!kWasher || Math.abs(kWasher.k - med) <= 0.02 * med)) { k = med; kWhy = `详图尺寸标注 ${n} 处${kWasher ? '，和垫板画法对得上' : ''}`; }
    else if (n >= 2 && n > second && kWasher && Math.abs(kWasher.k - med) <= 0.02 * med) { k = med; kWhy = `详图尺寸标注 ${n} 处，和垫板画法对得上`; }
    else if (!n && kWasher) { k = kWasher.k; kWhy = `${kWasher.n} 块垫板 ${kWasher.a}x${kWasher.a} 的画法`; }
    else if (n) { out.miss.push(`详图尺寸标注比例对不齐（最多的一种 ${n} 处、其余 ${ks.length - n} 处），不敢定放大比例`); return out; } }
  if (!k && kFix) { k = kFix; kWhy = '同一柱脚另一肢的比例'; }
  if (!k) { out.miss.push('详图里没有尺寸标注，也没有两块以上能对上的方形垫板，量不出放大比例'); return out; }
  out.k = +k.toFixed(3);
  // 线段（去掉标注、轴线、螺栓、文字这类图层；闭合的 8 点以上多段线是截面轮廓，单独放）；重复画的同一个矩形只算一次
  const segs = [], secs = [], rects = [];
  for (const g of PL) { if (BAD.test(g.layer || '')) continue; if (g.closed && g.pts.length >= 8) { secs.push({ g, b: bb(g.pts) }); continue; }
    const rb = rectOf(g); if (rb) { const e = Math.max(0.5, 0.5 * k); if (!rects.some(o => Math.abs(o.b.x0 - rb.x0) <= e && Math.abs(o.b.x1 - rb.x1) <= e && Math.abs(o.b.y0 - rb.y0) <= e && Math.abs(o.b.y1 - rb.y1) <= e)) rects.push({ g, b: rb }); continue; }
    const P = g.closed ? [...g.pts, g.pts[0]] : g.pts; for (let i = 0; i + 1 < P.length; i++) segs.push({ a: P[i], b: P[i + 1], g }); }
  // 横线、竖线按同一直线合并（容差按实际毫米：0.5mm）
  const mt = Math.max(0.5 * k, 0.05);
  const merge = (arr, ax) => { const o = ax === 'h' ? 1 : 0, s = 1 - o, L = arr.map(q => ({ c: (q.a[o] + q.b[o]) / 2, lo: Math.min(q.a[s], q.b[s]), hi: Math.max(q.a[s], q.b[s]) })).sort((p, q) => p.c - q.c || p.lo - q.lo), res = [];
    for (const q of L) { const m = res.find(r => Math.abs(r.c - q.c) < 2 * mt && q.lo <= r.hi + mt && q.hi >= r.lo - mt); if (m) { m.lo = Math.min(m.lo, q.lo); m.hi = Math.max(m.hi, q.hi); } else res.push({ ...q }); } return res; };
  // 画得略斜（6 米长差 1 个单位）的线也算横平竖直
  const HS = merge(segs.filter(q => Math.abs(q.a[1] - q.b[1]) < Math.max(0.3 * k, 0.002 * Math.abs(q.a[0] - q.b[0])) && Math.abs(q.a[0] - q.b[0]) > mt), 'h'), VS = merge(segs.filter(q => Math.abs(q.a[0] - q.b[0]) < Math.max(0.3 * k, 0.002 * Math.abs(q.a[1] - q.b[1])) && Math.abs(q.a[1] - q.b[1]) > mt), 'v');
  // ② 底板：包住整组锚栓孔的矩形；详图写了“底板-36x800x800”这种完整规格时，按规格挑尺寸对得上的那个（不一定是最小的）
  const okSize = b => Math.min(b.w, b.h) / k >= 100 && Math.max(b.w, b.h) / k <= 3000;
  const cover = b => b.x0 <= HB.x0 + mt && b.x1 >= HB.x1 - mt && b.y0 <= HB.y0 + mt && b.y1 >= HB.y1 - mt;
  const cands = rects.filter(o => cover(o.b) && okSize(o.b)).map(o => ({ b: o.b, g: o.g }));
  { const tol = v => Math.max(mt, 0.01 * v), lo = HS.filter(s => s.c < HB.y0 && s.lo <= HB.x0 && s.hi >= HB.x1), hi = HS.filter(s => s.c > HB.y1 && s.lo <= HB.x0 && s.hi >= HB.x1);
    const vcov = (x, y0, y1) => VS.some(v => Math.abs(v.c - x) < tol(y1 - y0) && v.lo <= y0 + tol(y1 - y0) && v.hi >= y1 - tol(y1 - y0));
    for (const a of lo) for (const c of hi) { if (Math.abs(a.lo - c.lo) > tol(a.hi - a.lo) || Math.abs(a.hi - c.hi) > tol(a.hi - a.lo)) continue;
      const b = { x0: (a.lo + c.lo) / 2, x1: (a.hi + c.hi) / 2, y0: a.c, y1: c.c }; b.w = b.x1 - b.x0; b.h = b.y1 - b.y0;
      if (okSize(b) && vcov(b.x0, b.y0, b.y1) && vcov(b.x1, b.y0, b.y1)) cands.push({ b, g: null }); } }
  const NUM = '(\\d{1,3}(?:\\.\\d{1,2})?)(?![\\d.])';
  const fullSpec = [...new Set(T.map(t => { const m = new RegExp(`底板\\s*[-－—]?\\s*${NUM}\\s*[xX×*]\\s*(\\d{2,4})\\s*[xX×*]\\s*(\\d{2,4})`).exec(t.text) || /底板\s*(?:为|是|采用|规格|尺寸)?\s*[:：]?\s*(?:PL)?\s*[-－—]?\s*(\d{2,4})\s*[xX×*]\s*(\d{2,4})\s*[xX×*]\s*(\d{2,4})(?!\d)/i.exec(t.text); if (!m) return null; const v = [+m[1], +m[2], +m[3]], th = Math.min(...v); /* “底板为PL-900x660x40”：厚度写在最后 */ if (th > 120) return null; v.splice(v.indexOf(th), 1); return `${th}x${v[0]}x${v[1]}`; }).filter(Boolean))];
  cands.sort((p, q) => p.b.w * p.b.h - q.b.w * q.b.h);
  // 几个柱脚详图挨着画、隔壁的“底板为PL-…”也落在范围里：取长宽和本详图底板轮廓对得上的那一种
  if (fullSpec.length > 1 && cands.length) { const ok = fullSpec.filter(s => { const v = s.split('x').map(Number); return cands.some(c => { const p = [c.b.w / k, c.b.h / k].sort((x, y) => x - y), q = [v[1], v[2]].sort((x, y) => x - y); return Math.abs(p[0] - q[0]) <= 0.03 * q[0] && Math.abs(p[1] - q[1]) <= 0.03 * q[1]; }); }); if (ok.length === 1) fullSpec.splice(0, fullSpec.length, ok[0]); }
  const spec = fullSpec.length === 1 ? fullSpec[0].split('x').map(Number) : null;
  if (fullSpec.length > 1) out.notes.push(`详图里底板规格有几种写法（${fullSpec.join('、')}），尺寸按图面量`);
  const fit = (b, W, L) => { const a = [b.w / k, b.h / k].sort((p, q) => p - q), s = [W, L].sort((p, q) => p - q); return Math.abs(a[0] - s[0]) <= 0.03 * s[0] && Math.abs(a[1] - s[1]) <= 0.03 * s[1]; };
  let bp = spec ? cands.find(c => fit(c.b, spec[1], spec[2])) : null;
  if (spec && !bp && cands.length) out.notes.push(`详图写底板 ${fullSpec[0]}，图面上包住锚栓孔的框（${Math.round(cands[0].b.w / k)}x${Math.round(cands[0].b.h / k)}）对不上，按文字`);
  if (!bp) bp = cands[0];
  if (!bp) { out.miss.push('详图平面里没找到包住锚栓孔的底板轮廓'); return out; }
  const B = bp.b; let BW = Math.round(B.w / k), BL = Math.round(B.h / k);
  if (spec) { if (Math.abs(BW - spec[1]) > 2 || Math.abs(BL - spec[2]) > 2) out.notes.push(`底板长宽：文字 ${spec[1]}x${spec[2]}、图面量约 ${BW}x${BL}，按文字`); BW = spec[1]; BL = spec[2]; }
  // 底板厚：文字（收集全部写法，几种不同的就不自动定）
  let tB = 0, tWhy = '';
  const tTxt = [...new Set(T.map(t => { const m = new RegExp(`底板\\s*(?:厚\\s*(?:度\\s*)?[:：=]?\\s*|t\\s*[=＝]\\s*|[-－—]\\s*)${NUM}`, 'i').exec(t.text); const m1 = m || new RegExp(`^\\s*[-－—]\\s*${NUM}\\s*(?:厚)?\\s*(?:柱脚)?底板`).exec(t.text) || (T.some(u => u !== t && /^\s*孔\s*d/i.test(u.text) && t.p[1] - u.p[1] > 0.4 * t.h && t.p[1] - u.p[1] < 2.6 * t.h && Math.abs(t.p[0] - u.p[0]) < 4 * t.h) ? new RegExp(`^\\s*[-－—]\\s*${NUM}\\s*(?:厚)?\\s*板\\s*$`).exec(t.text) : null); /* “-40 底板”；“-40板”下面一行写“孔d=51” */ return m1 && +m1[1] >= 6 && +m1[1] <= 120 ? +m1[1] : null; }).filter(v => v !== null))];
  if (spec) { tB = spec[0]; tWhy = `详图文字“底板 ${fullSpec[0]}”`; }
  else if (tTxt.length === 1) { tB = tTxt[0]; tWhy = `详图文字（底板厚 ${tB}）`; }
  // 引线末端：文字下面最近的那根横线出发，沿相连的线走到头；岔路（同时连着两根线）算认不清
  const allSeg = []; for (const g of F) { if (g.kind !== 'pl' || g.pts.length < 2 || !(g.pts.length <= 6 ? g.pts.some(inW) : g.pts.every(inW))) continue; /* 引线的另一头可能伸出范围 */ const P = g.closed ? [...g.pts, g.pts[0]] : g.pts; for (let i = 0; i + 1 < P.length; i++) { const sg = [P[i], P[i + 1]]; sg.ly = g.layer || ''; allSeg.push(sg); } }
  const near2 = (p, q, e) => Math.abs(p[0] - q[0]) < e && Math.abs(p[1] - q[1]) < e;
  const leadEnd = t => { const tx0 = t.p[0], tx1 = t.p[0] + 0.75 * t.h * Math.max(2, t.text.length), ty = t.p[1];
    const c0 = allSeg.filter(([a, b]) => Math.abs(a[1] - b[1]) < 0.05 * t.h && a[1] < ty + 0.1 * t.h && a[1] > ty - 0.9 * t.h && Math.min(a[0], b[0]) < tx1 && Math.max(a[0], b[0]) > tx0 - 0.5 * t.h).sort((p, q) => Math.abs(p[0][1] - ty) - Math.abs(q[0][1] - ty));
    const cur = c0[0]; if (!cur) return null; const used = new Set([cur]); let ends = [cur[0], cur[1]], tip = null;
    for (let step = 0; step < 6; step++) { const nx = [];
      for (const e of ends) for (const s of allSeg) { if (used.has(s)) continue; if (near2(s[0], e, 0.15 * t.h)) nx.push([s, 0]); else if (near2(s[1], e, 0.15 * t.h)) nx.push([s, 1]); }
      // 只沿引线自己的图层走：碰到构件轮廓（别的图层）就停在那儿，不沿钢板边线继续走
      const nl = nx.filter(([s2]) => s2.ly === cur.ly); if (!nl.length) break; if (nl.length > 1) return null; const [s, from] = nl[0]; used.add(s); tip = s[1 - from]; ends = [tip]; }
    return tip; };
  // “-32”的引线指到底板外轮廓的角上：就是底板厚（加劲板不会正好在角上）
  if (!tB) { const v = new Map(); for (const t of T) { const m = /^\s*(?:[-－—]|t\s*[=＝])\s*(\d{2})\s*(?:mm)?\s*$/i.exec(t.text); if (!m || +m[1] < 12) continue; const p = leadEnd(t); if (!p) continue; const e = Math.max(4 * k, 0.03 * Math.min(B.w, B.h));
      if ([B.x0, B.x1].some(x => Math.abs(p[0] - x) <= e) && [B.y0, B.y1].some(y => Math.abs(p[1] - y) <= e)) v.set(+m[1], t.text.trim()); }
    if (v.size === 1) { const [[th, s]] = [...v]; tB = th; tWhy = `“${s}”的引线指到底板的角上`; } }
  // 立面：在底板上方、和底板同宽的薄板（闭合矩形或上下两条线）；同时得到立面里底板上表面的高度 eTop（量加劲板、抗剪键用）
  //   上下对齐（中心差不超过板宽 10%）的优先，再按离平面近的
  let eTop = null, eBot = null, eX = null, tE = 0, eLoose = false, eBorrow = false;
  { const cxB = (B.x0 + B.x1) / 2, same = w => [B.w, B.h].some(v => Math.abs(w - v) <= Math.max(1.5 * k, 0.02 * v));
    const opts = [], pairTol = s => Math.max(1.5 * k, 0.02 * (s.hi - s.lo));
    const scan = (ok, loose) => {
      for (const o of rects) { const b = o.b; if (b.y0 <= B.y1 + mt || !ok(b.w, b.x0)) continue; const d = b.h / k; if (d >= 6 && d <= 120) opts.push({ d, top: b.y1, bot: b.y0, x: [b.x0, b.x1], loose }); }
      for (const s of HS) { if (s.c <= B.y1 + mt || !ok(s.hi - s.lo, s.lo)) continue; for (const q of HS) { if (q.c <= s.c || Math.abs(q.lo - s.lo) > pairTol(s) || Math.abs(q.hi - s.hi) > pairTol(s)) continue; const d = (q.c - s.c) / k; if (d >= 6 && d <= 120) opts.push({ d, top: q.c, bot: s.c, x: [s.lo, s.hi], loose }); } } };
    scan(w => same(w), false);
    // 立面画的板宽和平面对不上：放宽到 ±12%（要上下对齐）；这样量出的板厚只当推算
    if (!opts.length) scan((w, x0) => [B.w, B.h].some(v => Math.abs(w - v) <= 0.12 * v) && Math.abs(x0 + w / 2 - cxB) < 0.1 * B.w, true);
    const al = e => (Math.abs((e.x[0] + e.x[1]) / 2 - cxB) < 0.1 * B.w ? 0 : 1) + (own([(e.x[0] + e.x[1]) / 2, (e.top + e.bot) / 2]) ? 0 : 2);
    opts.sort((p, q) => al(p) - al(q) || (p.bot - B.y1) - (q.bot - B.y1) || p.d - q.d); const e = opts[0];
    if (e) { const rival = opts.find(o => o !== e && al(o) === al(e) && Math.abs(o.bot - e.bot) < 3 * k && Math.abs(o.d - e.d) > 1.5);
      if (rival) out.notes.push(`立面里底板位置有两种厚度的薄板（约 ${Math.round(e.d)}、${Math.round(rival.d)}），取对齐、靠近平面的那块`);
      if (e.loose) out.notes.push(`立面里底板画的宽度（${Math.round((e.x[1] - e.x[0]) / k)}）和平面（${BW}x${BL}）对不上`);
      const borrowed = others.length && al(e) >= 2; /* 这块立面离同一张图上别的柱脚平面更近：可能是借来的，量出的东西只当推算 */
      if (borrowed) out.notes.push('立面离同图另一个柱脚平面更近，可能不是这个柱脚的立面，按它量的只当推算');
      eTop = e.top; eBot = e.bot; eX = e.x; tE = Math.round(e.d); eLoose = !!e.loose || !!borrowed; eBorrow = !!borrowed; } }
  let tEst = '';
  if (!tB && tTxt.length > 1) { const m = tE && tTxt.find(v => Math.abs(v - tE) <= 1.5); if (m) { tB = m; tWhy = `详图文字（底板厚有 ${tTxt.join('、')} 几种写法，取和立面对得上的 ${m}）`; } else { out.miss.push(`底板厚度：详图文字有 ${tTxt.join('、')} 几种，立面也对不上，不敢定`); return out; } }
  if (!tB && tE) { tB = tE; tWhy = '详图立面量的板厚'; if (eLoose) tEst = '立面板宽和平面对不上或立面可能是别的柱脚的，板厚按立面量（推算）'; }
  else if (tB && tE && Math.abs(tB - tE) > 1.5) { out.notes.push(`底板厚：文字写 ${tB}、立面量出约 ${tE}，按文字；立面不用来量加劲板、抗剪键`); eTop = eBot = eX = null; }
  if (!tB) { out.miss.push('底板厚度：详图里没写、立面也量不出'); return out; }
  out.plates.push({ name: '底板', t: tB, W: Math.max(BW, BL), L: Math.min(BW, BL), q: 1, est: tEst, why: `${tWhy}；长宽${spec ? '按文字' : `按详图平面量（放大 ${k >= 1 ? Math.round(k) : k.toFixed(2)} 倍，${kWhy}）`}` });
  // ③ 加劲板
  const inB = b => b.x0 >= B.x0 - mt && b.x1 <= B.x1 + mt && b.y0 >= B.y0 - mt && b.y1 <= B.y1 + mt;
  const onEdge = s => Math.abs(s.c - (s.o === 'h' ? B.y0 : B.x0)) < mt || Math.abs(s.c - (s.o === 'h' ? B.y1 : B.x1)) < mt;
  const ribs = [];
  for (const o of rects) { if (o.g === bp.g || !inB(o.b)) continue; const s = Math.min(o.b.w, o.b.h), l = Math.max(o.b.w, o.b.h), t = s / k;
    if (t < 5 || t > 40 || l < 3 * s || l / k < 40) continue; if (holes.some(q => holeIn(q, o.b))) continue;
    ribs.push({ o: o.b.w >= o.b.h ? 'h' : 'v', b: o.b, tg: t, L: l / k, src: 'rect' }); }
  // 两条平行线配成一块板：中间不能夹别的线；同一条线只能属于一块板（被两块抢的，两块都不认，写提醒）
  const pairs = [];
  for (const [arr, o] of [[HS, 'h'], [VS, 'v']]) {
    const lines = arr.map(s => ({ ...s, o })).filter(s => { const b = o === 'h' ? { x0: s.lo, x1: s.hi, y0: s.c, y1: s.c } : { x0: s.c, x1: s.c, y0: s.lo, y1: s.hi }; return inB(b) && !onEdge(s); });
    const pp = [];
    for (const s of lines) { let best = null;
      for (const q of lines) { if (q.c <= s.c) continue; const ov = Math.min(s.hi, q.hi) - Math.max(s.lo, q.lo), d = q.c - s.c, t = d / k; if (t < 5 || t > 40 || ov < 3 * d || ov / k < 40) continue;
        if (ov < 0.6 * Math.min(s.hi - s.lo, q.hi - q.lo)) continue;
        if (lines.some(r => r !== s && r !== q && r.c > s.c + 0.1 * k && r.c < q.c - 0.1 * k && Math.min(r.hi, s.hi) - Math.max(r.lo, s.lo) > 0.5 * ov)) continue;
        if (!best || d < best.d) best = { q, d, ov }; }
      if (best) pp.push({ o, s, q: best.q, d: best.d, lo: Math.max(s.lo, best.q.lo), hi: Math.min(s.hi, best.q.hi) }); }
    const use = new Map(); for (const p of pp) for (const l of [p.s, p.q]) use.set(l, (use.get(l) || 0) + 1);
    for (const p of pp) { p.amb = use.get(p.s) > 1 || use.get(p.q) > 1; pairs.push(p); } }
  for (const p of pairs) { const b = p.o === 'h' ? { x0: p.lo, x1: p.hi, y0: p.s.c, y1: p.q.c } : { x0: p.s.c, x1: p.q.c, y0: p.lo, y1: p.hi };
    b.w = b.x1 - b.x0; b.h = b.y1 - b.y0; if (ribs.some(r => r.b.x0 < b.x1 - mt && r.b.x1 > b.x0 + mt && r.b.y0 < b.y1 - mt && r.b.y1 > b.y0 + mt)) continue;
    ribs.push({ o: p.o, b, tg: p.d / k, L: (p.hi - p.lo) / k, src: 'pair', amb: p.amb }); }
  // H 形柱截面（两块翼缘 + 中间腹板）不是加劲板：一块板两头各顶着垂直方向的板（翼缘），两头翼缘长度相近时三组都去掉（闭合矩形、两线配对的都查）
  { const drop = new Set(), ax = r => r.o === 'h' ? { lo: r.b.x0, hi: r.b.x1, c0: r.b.y0, c1: r.b.y1 } : { lo: r.b.y0, hi: r.b.y1, c0: r.b.x0, c1: r.b.x1 };
    for (const w of ribs) { const W = ax(w), e = Math.max(1.5 * k, 0.3 * (W.c1 - W.c0)), atEnd = y => ribs.filter(f => { if (f === w || f.o === w.o) return false; const Fa = ax(f);
        return (Math.abs(Fa.c0 - y) < e || Math.abs(Fa.c1 - y) < e) && (Fa.lo <= W.c0 + e && Fa.hi >= W.c1 - e || Math.abs(Fa.hi - W.c0) < e || Math.abs(Fa.lo - W.c1) < e); });
      const f0 = atEnd(W.lo), f1 = atEnd(W.hi); if (!f0.length || !f1.length) continue;
      // 两头翼缘从腹板向两侧伸出的最大长度要相近（翼缘被腹板断成两段、个别半段漏画也能认）
      const ext = fs => { const a = fs.map(ax); return Math.max(W.c0 - Math.min(...a.map(x => x.lo)), Math.max(...a.map(x => x.hi)) - W.c1); }, e0 = ext(f0), e1 = ext(f1);
      if (Math.abs(e0 - e1) > 0.15 * Math.max(e0, e1)) continue;
      // 腹板要在翼缘正中：两块通长靴板中间夹着的短隔板（偏在一边）不是 H 形柱
      const off = fs => { const a = fs.map(ax), l = W.c0 - Math.min(...a.map(x => x.lo)), r = Math.max(...a.map(x => x.hi)) - W.c1; return l > 0 && r > 0 && Math.abs(l - r) > 0.3 * Math.max(l, r); };
      if (off(f0) && off(f1)) continue;
      drop.add(w); f0.forEach(f => drop.add(f)); f1.forEach(f => drop.add(f)); }
    for (let i = ribs.length - 1; i >= 0; i--) if (drop.has(ribs[i])) ribs.splice(i, 1); }
  // H 形去掉以后还剩的“一条线被两块板共用”的配对：认不清，不算
  { let pairAmb = 0; for (let i = ribs.length - 1; i >= 0; i--) if (ribs[i].amb) { ribs.splice(i, 1); pairAmb++; }
    if (pairAmb) out.notes.push(`${pairAmb} 处平行线一条线被两块板共用，认不清，没算`); }
  // 标注：“-16x250h”“-14X270”“-tfx250”“t=10mm”“加劲板-12x200”
  const labs = [];
  for (const t of T) { const s = t.text.trim(); let m;
    if ((m = /^(?:加劲[板肋]\s*)?[-－—]\s*(\d{1,2}(?:\.\d)?|t[fw]?)\s*[xX×*]\s*(\d{2,4})\s*h?$/i.exec(s))) labs.push({ t, th: /^\d/.test(m[1]) ? +m[1] : null, tf: !/^\d/.test(m[1]) ? m[1] : null, H: +m[2] });
    else if ((m = /^(?:加劲[板肋]\s*)?[-－—]\s*(\d{3,4})\s*[xX×*]\s*(\d{1,2})\s*$/.exec(s)) && +m[2] >= 6) labs.push({ t, th: +m[2], tf: null, H: +m[1] }); // “-350*16”：板高在前、板厚在后
    else if ((m = /^t\s*[=＝]\s*(\d{1,2}(?:\.\d)?)\s*(?:mm)?$|^[-－—]\s*(\d{1,2}(?:\.\d)?)$/i.exec(s))) labs.push({ t, th: +(m[1] || m[2]), H: null });
    else if ((m = /^h\s*[=＝]\s*(\d{2,4})\s*(?:mm)?$/i.exec(s)) && +m[1] >= 50 && +m[1] <= 1500 && !T.some(u => u !== t && /^\s*(?:HW|HN|HM|H|工|I|\[)\s*\d/i.test(u.text) && u.p[1] - t.p[1] > 0.4 * t.h && u.p[1] - t.p[1] < 2.6 * t.h && Math.abs(t.p[0] - u.p[0]) < 5 * t.h)) labs.push({ t, th: null, H: +m[1], hOnly: true }); } // 只写板高“h=400”，板厚按图面量
  // 统一高度只认明确写出的说明：“加劲板高度均为250”“加劲肋高250”
  let Htxt = 0; for (const t of T) { const m = /加劲[板肋][^，。;；]{0,6}?高\s*(?:度)?\s*(?:均)?\s*(?:为|=|＝|:|：)?\s*(\d{2,4})/.exec(t.text); if (m && +m[1] >= 50 && +m[1] <= 1500) { Htxt = +m[1]; break; } }
  const dRect = (p, b) => Math.hypot(Math.max(b.x0 - p[0], 0, p[0] - b.x1), Math.max(b.y0 - p[1], 0, p[1] - b.y1));
  let labAmb = 0;
  for (const L of labs) { const p = leadEnd(L.t); if (!p) continue; const ds = ribs.map(r => [r, dRect(p, r.b)]).sort((a, b) => a[1] - b[1]); if (!ds.length) continue;
    const [best, bd] = ds[0], tol = Math.max(1.5 * best.tg * k, 2 * k); if (bd > tol) continue;
    if (ds[1] && ds[1][1] <= tol && ds[1][1] - bd < 0.5 * best.tg * k) { labAmb++; continue; }
    if (best.lab && best.lab.H && L.H && best.lab.H !== L.H) { out.notes.push(`同一块加劲板有两个不同高度的标注（${best.lab.t.text.trim()}、${L.t.text.trim()}），按先读到的`); continue; }
    if (!best.lab) { best.lab = L; best.labWhy = 'lead'; } }
  if (labAmb) out.notes.push(`${labAmb} 个加劲板标注的引线末端附近有两块板，分不清，没用`);
  // 同方向、同厚（差 ≤1）、同长（差 ≤3%）的板按引线指到的那块的标注
  for (const r of ribs) if (!r.lab) { const fam = ribs.filter(q => q.lab && q.labWhy === 'lead' && q.o === r.o && Math.abs(q.tg - r.tg) <= 1 && Math.abs(q.L - r.L) <= 0.03 * q.L);
    if (fam.length && fam.every(q => q.lab.th === fam[0].lab.th && q.lab.H === fam[0].lab.H)) { r.lab = fam[0].lab; r.labWhy = 'fam'; } }
  // 立面里量板高：底板立面上方、底边贴着底板上表面的窄板（宽 = 板厚）或侧面（宽 = 板长），按平面位置对过去找
  const chains = (() => { if (eTop == null) return []; let S = segs.filter(q => Math.min(q.a[1], q.b[1]) >= eTop - 1.5 * k && !(Math.abs(q.a[1] - eTop) <= 1.5 * k && Math.abs(q.b[1] - eTop) <= 1.5 * k)); // 底板上表面那根横线不参与（否则所有加劲板轮廓都连成一片）
    // 柱子的边线（从底板一直画到折断线）比加劲板高得多，会把加劲板轮廓连成一大片：最高的那批竖线不参与
    let RC = rects.map(o => o.b);
    { const vx = VS.filter(v => v.lo <= eTop + 1.5 * k && v.hi > eTop && v.c >= eX[0] - mt && v.c <= eX[1] + mt);
      const rx = RC.filter(b => Math.abs(b.y0 - eTop) <= 1.5 * k && b.x0 >= eX[0] - mt && b.x1 <= eX[1] + mt);
      const top = Math.max(-Infinity, ...vx.map(v => v.hi), ...rx.map(b => b.y1));
      if (isFinite(top) && (top - eTop) / k > 200) RC = RC.filter(b => !(rx.includes(b) && b.y1 - eTop >= 0.8 * (top - eTop)));
      if (isFinite(top) && (top - eTop) / k > 200) { const tall = vx.filter(v => v.hi - eTop >= 0.8 * (top - eTop));
        S = S.filter(q => !(Math.abs(q.a[0] - q.b[0]) < Math.max(0.3 * k, 0.002 * Math.abs(q.a[1] - q.b[1])) && tall.some(v => Math.abs(v.c - (q.a[0] + q.b[0]) / 2) < 2 * mt && Math.min(q.a[1], q.b[1]) >= v.lo - 2 * mt && Math.max(q.a[1], q.b[1]) <= v.hi + 2 * mt))); } }
    const par = S.map((_, i) => i), fd = i => par[i] === i ? i : (par[i] = fd(par[i]));
    for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) { const A = S[i], C = S[j]; if (near2(A.a, C.a, mt) || near2(A.a, C.b, mt) || near2(A.b, C.a, mt) || near2(A.b, C.b, mt)) par[fd(i)] = fd(j); }
    const m = new Map(); S.forEach((q, i) => { const r = fd(i); (m.get(r) || m.set(r, []).get(r)).push(q.a, q.b); }); return [...m.values()].map(bb).concat(RC); })();
  // 立面和平面按 x 对得上（立面板宽 ≈ 平面 x 向宽度）时，平面里板的 x 范围投到立面上
  const xMap = eX && Math.abs((eX[1] - eX[0]) - B.w) <= Math.max(1.5 * k, 0.03 * B.w) ? x => eX[0] + (x - B.x0) : null;
  // 立面里柱身边线的高度（从底板上表面量到最高的竖线/细长框顶）：超过 200mm 时，高度到它八成以上的竖线算柱边线，不当加劲板边
  const colTop = (() => { if (eTop == null) return 0; const t = Math.max(0, ...VS.filter(v => Math.abs(v.lo - eTop) <= 1.5 * k && v.c >= eX[0] - mt && v.c <= eX[1] + mt).map(v => v.hi - eTop)); return t / k > 200 ? t : 0; })();
  const elevH = r => { if (eTop == null) return { H: 0 }; const c = [];
    for (const b of chains) { if (Math.abs(b.y0 - eTop) > 1.5 * k || b.x0 < eX[0] - 0.5 * (eX[1] - eX[0]) || b.x1 > eX[1] + 0.5 * (eX[1] - eX[0])) continue; const hh = b.h / k; if (hh < 50 || hh > 1500) continue;
      const bw = b.w / k, tl = t0 => Math.max(0.6, 0.2 * t0); if (bw >= 3 && (Math.abs(bw - r.tg) < tl(r.tg) || r.lab?.th && Math.abs(bw - r.lab.th) < tl(r.lab.th)) || Math.abs(bw - r.L) <= Math.max(0.05 * r.L, 3)) c.push({ b, hh }); }
    // 先按投影位置找板的边线：竖向板（平面里在 x 向很薄）= 立面里两根从底板上表面立起的竖线；横向板 = 立面里一根横线（板顶）+ 两端竖线
    if (xMap) { const x0 = xMap(r.b.x0), x1 = xMap(r.b.x1), e = Math.max(1.5 * k, 0.3 * r.tg * k), up = v => Math.abs(v.lo - eTop) <= 1.5 * k && (v.hi - v.lo) / k >= 50 && (v.hi - v.lo) / k <= 1500 && !(colTop && v.hi - eTop >= 0.8 * colTop);
      const vAt = x => VS.filter(v => Math.abs(v.c - x) <= e && up(v));
      if (r.o === 'v' || (x1 - x0) / k < 45) { const a = vAt(x0), b2 = vAt(x1); for (const p of a) for (const q of b2) if (Math.abs((p.hi - p.lo) - (q.hi - q.lo)) <= Math.max(3 * k, 0.03 * (p.hi - p.lo))) c.unshift({ b: { x0, x1, y0: eTop, y1: Math.max(p.hi, q.hi) }, hh: Math.max(p.hi, q.hi) / k - eTop / k, edge: true }); }
      else { const a = vAt(x0), b2 = vAt(x1), tops = HS.filter(hs => hs.c > eTop + 50 * k && hs.c < eTop + 1500 * k && hs.lo <= x0 + e && hs.hi >= x1 - e && hs.hi - hs.lo <= (x1 - x0) + 4 * e);
        for (const tp of tops) if ((a.some(v => Math.abs(v.hi - tp.c) <= 1.5 * k) || b2.some(v => Math.abs(v.hi - tp.c) <= 1.5 * k))) c.unshift({ b: { x0, x1, y0: eTop, y1: tp.c }, hh: (tp.c - eTop) / k, edge: true }); }
      const ed = c.filter(o => o.edge); if (ed.length) { const hs = ed.map(o => o.hh); if (Math.max(...hs) - Math.min(...hs) <= 0.03 * Math.max(...hs)) return { H: Math.round(Math.max(...hs)) }; } }
    if (!c.length) return { H: 0 };
    if (xMap) { const x0 = xMap(r.b.x0), x1 = xMap(r.b.x1), e = Math.max(2 * k, 0.5 * r.tg * k), pos = c.filter(o => !o.edge && o.b.x0 < x1 + e && o.b.x1 > x0 - e);
      if (pos.length) { const hs = pos.map(o => o.hh); return Math.max(...hs) - Math.min(...hs) <= 0.03 * Math.max(...hs) ? { H: Math.round(Math.max(...hs)) } : { H: Math.round(pos.sort((p, q) => Math.abs((p.b.x0 + p.b.x1) / 2 - (x0 + x1) / 2) - Math.abs((q.b.x0 + q.b.x1) / 2 - (x0 + x1) / 2))[0].hh) }; } }
    const c2 = c.filter(o => !o.edge); if (!c2.length) return { H: 0, amb: true }; const hs = c2.map(o => o.hh); if (Math.max(...hs) - Math.min(...hs) <= 0.03 * Math.max(...hs)) return { H: Math.round(Math.max(...hs)), est: xMap ? '立面里同宽的轮廓不在这块板的投影位置，板高按同宽轮廓（推算）' : '立面和平面方向对不上，板高按立面里同宽的轮廓（推算）' };
    return { H: 0, amb: true }; };
  // 立面里加劲板轮廓的统一高度：只作推算（没有“加劲板高度均为…”这类说明时）
  const Hall = (() => { if (eTop == null) return 0; let H = 0; const ew = eX[1] - eX[0];
    for (const b of chains) { if (Math.abs(b.y0 - eTop) > 1.5 * k || b.x0 < eX[0] - 0.05 * ew || b.x1 > eX[1] + 0.05 * ew || b.w / k < 3) continue; const hh = b.h / k; if (hh >= 80 && hh <= 1000) H = Math.max(H, hh); }
    return Math.round(H); })();
  // 引线都标在加劲板上（“h=400”）时，厚度和所有标注过的板都不一样、自己又没有标注的细长板是柱身腹板的截面线，不算加劲板
  { const lb = ribs.filter(r => r.lab?.hOnly); if (lb.length) for (let i = ribs.length - 1; i >= 0; i--) { const r = ribs[i], mid = r.o === 'h' ? (r.b.y0 + r.b.y1) / 2 - (B.y0 + B.y1) / 2 : (r.b.x0 + r.b.x1) / 2 - (B.x0 + B.x1) / 2, len = r.o === 'h' ? B.w : B.h;
      // 正中间贯通半个底板以上、没有引线标注的，也是柱身腹板（H850 柱的 -14x780）
      if (r.labWhy !== 'lead' && (lb.every(q => Math.abs(q.tg - r.tg) > 2) || Math.abs(mid) < 3 * r.tg * k && r.L * k > 0.5 * len && r.L >= 300)) ribs.splice(i, 1); } }
  const hByDir = r => { const c = ribs.filter(q => q.lab?.hOnly && q.labWhy === 'lead' && q.o === r.o); return c.length && c.every(q => q.lab.H === c[0].lab.H) ? c[0].lab.H : 0; };
  let ribMissN = 0, ribAmb = 0; const thDiff = new Set(), tfNote = new Set();
  const hByTh = th => { const c = labs.filter(L => L.th === th && L.H); return c.length && c.every(L => L.H === c[0].H) ? c[0].H : 0; };
  const hSame = (() => { const c = labs.filter(L => L.H); return c.length >= 2 && c.every(L => L.H === c[0].H) ? c[0].H : 0; })(); // 详图里标了板高的加劲板都一样高
  for (const r of ribs) { const th = r.lab?.th || Math.round(r.tg); let H = 0, est = '', why = '';
    if (r.lab?.tf) tfNote.add(r.lab.tf);
    if (r.lab?.H) { H = r.lab.H; why = `标注“${r.lab.t.text.trim()}”${r.labWhy === 'lead' ? '（引线指到）' : '（同样的板，对称/同排推得）'}`; if (r.labWhy !== 'lead') est = `板高按同方向、同厚、同长的另一块板的标注 ${H}（推算）`; }
    else if (Htxt) { H = Htxt; why = `说明写加劲板高 ${Htxt}`; }
    else { const e = elevH(r); if (e.H) { H = e.H; est = e.est || ''; why = '板高按立面量'; } else if (e.amb) ribAmb++;
      if (!H && hByDir(r)) { H = hByDir(r); est = ''; why = `板高按同方向加劲板的标注 h=${H}`; }
      if (!H) { const h2 = hByTh(th); if (h2) { H = h2; est = `板高按同厚度（${th}）的另一处标注 ${h2}（推算）`; } else if (hSame) { H = hSame; est = `详图里标出的加劲板都高 ${hSame}，没标的按同高（推算）`; } else if (Hall) { H = Hall; est = `板高按立面里加劲板轮廓的最高值 ${Hall}（推算）`; } } }
    if (r.lab?.th && Math.abs(r.lab.th - r.tg) > 1.5) thDiff.add(`标注 ${r.lab.th}、画约 ${Math.round(r.tg)}`);
    if (!H) { ribMissN++; continue; }
    const lw = r.lab && !r.lab.H ? `标注“${r.lab.t.text.trim()}”${r.labWhy === 'lead' ? '（引线指到）' : '（同样的板）'}；` : '';
    out.plates.push({ name: '加劲板', t: th, W: H, L: Math.round(r.L), q: 1, est, why: lw + why }); }
  if (thDiff.size) out.notes.push(`加劲板图上画的厚度和标注不一样（${[...thDiff].join('；')}），按标注`);
  if (tfNote.size) out.notes.push(`加劲板标注写 ${[...tfNote].join('、')}（同柱翼缘/腹板厚），板厚按图面量，请对照柱截面核对`);
  if (ribAmb) out.notes.push(`${ribAmb} 块加劲板在立面里对上几个不同高度的轮廓，分不清`);
  if (ribMissN) out.miss.push(`${ribMissN} 块加劲板量不出板高（没有标注、立面也对不上）`);
  if (!ribs.length) out.notes.push('底板上没认出加劲板');
  // ④ 抗剪键：截面按文字；长度要在立面底板下方找到一对和型钢宽/高对得上的竖线（或闭合框），只有一根线的当推算
  { const KT = /抗剪[键建件]\s*[:：]?\s*(?:采用|为)?\s*((?:工|I)\s*\d{1,2}[abc]?|\[\s*\d{1,2}[abc]?|H\s*\d[\dxX×*\s]+)/i;
    const ks = T.map(t => ({ t, m: KT.exec(t.text) })).filter(o => o.m);
    if (!ks.length) { const cx = (B.x0 + B.x1) / 2, cy = (B.y0 + B.y1) / 2;
      const key = secs.find(o => o.b.x0 > B.x0 && o.b.x1 < B.x1 && o.b.y0 > B.y0 && o.b.y1 < B.y1 && Math.max(o.b.w, o.b.h) / k <= 320 && Math.hypot((o.b.x0 + o.b.x1) / 2 - cx, (o.b.y0 + o.b.y1) / 2 - cy) < 0.25 * Math.min(B.w, B.h));
      if (key) { const kc = [(key.b.x0 + key.b.x1) / 2, (key.b.y0 + key.b.y1) / 2], R0 = Math.max(4 * Math.max(key.b.w, key.b.h), 0.6 * Math.max(B.w, B.h));
        const kt = T.filter(t => /^\s*(?:工|I)\s*\d{1,2}[abc]?\s*$|^\s*\[\s*\d{1,2}[abc]?\s*$/i.test(t.text) && Math.hypot(t.p[0] - kc[0], t.p[1] - kc[1]) < R0).sort((a, b) => Math.hypot(a.p[0] - kc[0], a.p[1] - kc[1]) - Math.hypot(b.p[0] - kc[0], b.p[1] - kc[1]))[0];
        if (kt) ks.push({ t: kt, m: [kt.text, kt.text.trim()] }); } }
    // 引注两行“HW150X150 / h=150”：上行截面、下行长度，就是抗剪键
    if (!ks.length) for (const t of T) { if (!/^\s*(?:HW|HN|HM|H|工|I|\[)\s*\d[\dxX×*.]*[abc]?\s*$/i.test(t.text)) continue; const u = T.find(u => u !== t && /^\s*[hHlL]\s*[=＝]\s*\d{2,3}\s*$/.test(u.text) && t.p[1] - u.p[1] > 0.5 * t.h && t.p[1] - u.p[1] < 2.6 * t.h && Math.abs(t.p[0] - u.p[0]) < 5 * t.h);
      if (!u) continue; const L0 = +/(\d{2,3})/.exec(u.text)[1], w = parseSpec(t.text.trim().replace(/^工/, 'I')); if (w?.wPerM && L0 >= 50 && L0 <= 600) { ks.push({ t, m: [t.text, t.text.trim()], L: L0 }); break; } }
    if (ks.length) { const kinds = new Set(ks.map(o => o.m[1].replace(/\s/g, ''))), pick = ks[0], sp = parseSpec(pick.m[1].replace(/^工/, 'I').replace(/\s/g, ''));
      let est = kinds.size > 1 ? `抗剪键有几种写法（${ks.map(o => o.t.text.trim()).join('；')}），要看实际适用条件，先按“${pick.t.text.trim()}”（推算）` : '';
      let kL = pick.L || 0, kWhyL = kL ? `长度按引注 h=${kL}` : '';
      if (!kL && eBot != null && sp?.wPerM) { const cx = (eX[0] + eX[1]) / 2, half = 0.35 * (eX[1] - eX[0]), ws = [sp.dims?.b, sp.dims?.h, sp.dims?.D].filter(v => v > 0);
        const vs = VS.filter(v => Math.abs(v.c - cx) <= half && Math.abs(v.hi - eBot) <= 1.5 * k && (v.hi - v.lo) / k >= 50 && (v.hi - v.lo) / k <= 600);
        for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) { const a = vs[i], c = vs[j], w = Math.abs(a.c - c.c) / k, la = (a.hi - a.lo) / k, lc = (c.hi - c.lo) / k;
          if (!ws.some(v => Math.abs(w - v) <= Math.max(3, 0.1 * v)) || Math.abs(la - lc) > Math.max(3, 0.03 * la)) continue; const L0 = Math.max(la, lc); if (L0 > kL) { kL = L0; kWhyL = '长度按立面里型钢两条边线量'; } }
        if (!kL) for (const o of rects) { const b = o.b; if (Math.abs(b.y1 - eBot) > 1.5 * k || Math.abs((b.x0 + b.x1) / 2 - cx) > half) continue; const w = b.w / k, L0 = b.h / k; if (L0 >= 50 && L0 <= 600 && ws.some(v => Math.abs(w - v) <= Math.max(3, 0.1 * v))) { kL = Math.max(kL, L0); kWhyL = '长度按立面里型钢轮廓量'; } }
        if (!kL && vs.length === 1) { kL = (vs[0].hi - vs[0].lo) / k; est = (est ? est + '；' : '') + `立面底板下只找到一根竖线（${Math.round(kL)}），按它当抗剪键长度（推算）`; kWhyL = '长度按立面一根线量'; } }
      if (sp?.wPerM && kL) out.plates.push({ name: `抗剪键 ${sp.text}`, wPerM: sp.wPerM, L: Math.round(kL), q: 1, est, why: `截面按文字，${kWhyL}` });
      else out.miss.push(`抗剪键 ${pick.m[1]}：${sp?.wPerM ? '立面里量不出长度' : '截面认不出'}`); } }
  if (eBorrow) for (const p of out.plates) if (!p.est && /立面/.test(p.why || '')) p.est = '按立面量的，但这块立面离同图另一个柱脚更近，可能是借来的（推算）';
  const kgOf = p => (p.wPerM ? p.wPerM * p.L / 1000 : p.t * p.W * p.L * 7.85e-6) * p.q;
  out.kg = out.plates.filter(p => !p.est).reduce((a, p) => a + kgOf(p), 0); out.kgQ = out.plates.filter(p => p.est).reduce((a, p) => a + kgOf(p), 0);
  return out;
}
// 梁柱节点按节点详图逐块量：刚架立面里的详图索引（圆圈中间一道横线，上面是详图号、下面是图号）数出每个节点用了几处 × 这榀刚架的榀数；
//   节点详图（圆圈里只写详图号）里认端板：带螺栓的矩形（正视图）给长宽，立面里和它等长的细长板给板厚和块数；“-800x380x30”这类文字对得上时按文字；
//   端板加劲肋、加劲肋按文字规格，块数按图上画的（画不清的按常用构造推算，单列）
export function measureNodes({ F, dims, titleOf, frameOf, frameCnt, sheetOf, flangeOf }) {
  const out = { nodes: [], miss: [], notes: [] };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const C = F.filter(g => g.kind === 'circle' && g.r > 0);
  // 图签圆有时由同一闭合多段线的两段弧组成。仅用作文字索引的容器，不参与孔径、面积计算。
  for(const g of F)if(g.kind==='pl'&&g.twoSemicircles&&g.pts.length===2){
    const [a,b]=g.pts,r=dist(a,b)/2;
    if(r>=200)C.push({c:[(a[0]+b[0])/2,(a[1]+b[1])/2],r,loop:true});
  }
  // 引线的自由端指向实际节点。只采集同图框、从圆周伸出的唯一折线，不延长或猜测方向。
  const leadIndex=new Map(), lk=(a,b)=>a+','+b;
  for(const g of F){
    if(g.kind!=='pl'||g.closed||g.arcSeg?.size||!g.pts||g.pts.length<2||g.pts.length>5||
      !/引线|索引|LEAD/i.test(g.layer||''))continue;
    for(const [a,b] of [[g.pts[0],g.pts.at(-1)],[g.pts.at(-1),g.pts[0]]]){
      const key=lk(Math.floor(a[0]/2000),Math.floor(a[1]/2000));
      if(!leadIndex.has(key))leadIndex.set(key,[]);
      leadIndex.get(key).push({a,b});
    }
  }
  const leaderEnd=({c,r})=>{
    if(!(r>0&&r<10000))return null;
    const tips=new Map(),R=1.1*r;
    for(let i=Math.floor((c[0]-R)/2000);i<=Math.floor((c[0]+R)/2000);i++)
      for(let j=Math.floor((c[1]-R)/2000);j<=Math.floor((c[1]+R)/2000);j++)
        for(const {a,b} of leadIndex.get(lk(i,j))||[]){
          if(Math.abs(dist(a,c)-r)>0.06*r||dist(b,c)<1.3*r||dist(b,c)>15*r||sheetOf(b)!==sheetOf(c))continue;
          tips.set(b.map(Math.round).join(','),b.map(Math.round));
        }
    return tips.size===1?[...tips.values()][0]:null;
  };
  const NT = F.filter(g => g.kind === 'text' && /^\s*\d{1,3}[a-zA-Z]?\s*$|^\s*[-—]\s*$/.test(g.text || ''));
  if (!C.length || !NT.length) return out;
  const cell = Math.max(500, (() => { const r = C.map(c => c.r).sort((a, b) => a - b); return 2 * r[r.length >> 1]; })()), G = new Map();
  for (const t of NT) { const k = Math.floor(t.p[0] / cell) + ',' + Math.floor(t.p[1] / cell); (G.get(k) || G.set(k, []).get(k)).push(t); }
  const tc = t => [t.p[0] + 0.35 * (t.h || 0) * t.text.trim().length, t.p[1] + 0.5 * (t.h || 0)];
  const inC = (c, r) => { const o = []; for (let i = Math.floor((c[0] - r) / cell); i <= Math.floor((c[0] + r) / cell); i++) for (let j = Math.floor((c[1] - r) / cell); j <= Math.floor((c[1] + r) / cell); j++) for (const t of G.get(i + ',' + j) || []) if (dist(tc(t), c) < r) o.push(t); return o; };
  const HL = new Map(), hk = y => Math.round(y / cell);
  for (const g of F) { if (g.kind !== 'pl' || g.arcSeg?.size || g.pts.length !== 2) continue; const [a, b] = g.pts; if (Math.abs(a[1] - b[1]) > 1e-6 * (1 + Math.abs(a[0] - b[0]))) continue; (HL.get(hk(a[1])) || HL.set(hk(a[1]), []).get(hk(a[1]))).push(g); }
  const hasDiv = (c, r) => { for (let y = hk(c[1] - 0.2 * r); y <= hk(c[1] + 0.2 * r); y++) for (const l of HL.get(y) || []) { if (Math.abs(l.pts[0][1] - c[1]) > 0.15 * r) continue; const x0 = Math.min(l.pts[0][0], l.pts[1][0]), x1 = Math.max(l.pts[0][0], l.pts[1][0]); if (x0 <= c[0] - 0.8 * r && x1 >= c[0] + 0.8 * r) return true; } return false; };
  const norm = s => String(+s.replace(/[^\d]/g, '')) + ((/[a-zA-Z]$/.exec(s.trim()) || [''])[0]);
  const refs = [], titles = [], single=[];
  for (const c of C) { const ts = inC(c.c, c.r); if (!ts.length || ts.length > 2) continue; const div = hasDiv(c.c, c.r);
    if (div && ts.length === 2) { const s = ts.sort((a, b) => b.p[1] - a.p[1]); if (!/\d/.test(s[0].text)) continue; refs.push({ n: norm(s[0].text), sh: s[1].text.trim().replace(/^[-－—]+$/, '-'), c: c.c, r: c.r }); }
    else if (!div && ts.length === 1 && /\d/.test(ts[0].text)) titles.push({ n: norm(ts[0].text), c: c.c, r: c.r, loop:c.loop });
    else if (div && ts.length===1 && /\d/.test(ts[0].text) && tc(ts[0])[1]>c.c[1]+0.12*c.r)
      single.push({n:norm(ts[0].text),sh:'?',c:c.c,r:c.r,blank:true});
  }
  // 下半圈空白不等于本张。必须来自刚架、同半径成组且有相同编号的详图候选。
  const blank=single.filter(o=>frameOf(o.c)&&titles.some(t=>o.n===t.n&&t.r>=0.8*o.r&&t.r<=2*o.r));
  for(const o of blank)if(blank.filter(b=>Math.abs(b.r/o.r-1)<0.05).length>=4)refs.push(o);
  if(single.length>blank.length)out.miss.push(`识别到 ${single.length-blank.length} 个单侧有字的分隔圆未同时匹配刚架和标题，核对是否有漏读索引。`);
  if(blank.length)out.notes.push('存在下半圈未写图号的节点索引，按同号唯一标题暂配，另列推算。');
  if (!refs.length) return out;
  // 索引所在的刚架立面 → 刚架编号；只认在刚架立面里的索引
  const per = new Map(), outside = new Map();
  { const u = []; for (const r of refs) if (!u.some(o => o.n === r.n && dist(o.c, r.c) < 0.5 * r.r)) u.push(r); refs.length = 0; refs.push(...u); } // 重叠画了两遍的同一个索引只算一次
  for (const r of refs) { const id = frameOf(r.c); if (id && frameCnt[id] > 0) { const k = r.n; const m = per.get(k) || per.set(k, new Map()).get(k); m.set(id, (m.get(id) || 0) + 1); } else outside.set(r.n, (outside.get(r.n) || 0) + 1); }
  if (!per.size) return out;
  const rIdx = refs.map(r => r.r).sort((a, b) => a - b)[refs.length >> 1];
  // 轴号圈（圈边上连着一根长轴线）不是详图标题
  const EP = new Map(), ek = p => Math.floor(p[0] / (4 * rIdx)) + ',' + Math.floor(p[1] / (4 * rIdx));
  for (const g of F) { if (g.kind !== 'pl' || g.pts.length < 2) continue; const P = g.pts; for (const [a, b] of [[P[0], P[1]], [P[P.length - 1], P[P.length - 2]]]) { if (dist(a, b) < 5 * rIdx) continue; (EP.get(ek(a)) || EP.set(ek(a), []).get(ek(a))).push(a); } }
  const axisB = t => { const [i0, j0] = ek(t.c).split(',').map(Number); for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const a of EP.get(i + ',' + j) || []) { const d = dist(a, t.c); if (d >= 0.85 * t.r && d <= 1.15 * t.r) return true; } return false; };
  const cand = titles.filter(t => t.r >= 0.8 * rIdx && t.r <= 2 * rIdx && per.has(t.n) && !axisB(t));
  const score = t => cand.filter(u => u !== t && Math.abs(u.r - t.r) < 0.05 * t.r && dist(u.c, t.c) < 60 * t.r).length;
  // 每个详图号在每张图上取一个标题（大小最接近索引圈、同类圈最多的那个）
  const SH = p => sheetOf ? sheetOf(p) : 0;
  const byNS = new Map(); for (const t of cand) { const s = score(t), dr = Math.abs(Math.log(t.r / rIdx)), key = t.n + '|' + SH(t.c), o = byNS.get(key); if (!o || dr < o.dr - 0.05 || (Math.abs(dr - o.dr) <= 0.05 && s > o.s)) byNS.set(key, { ...t, s, dr, sheet: SH(t.c) }); }
  const ALL = [...byNS.values()];
  // 同一个详图号在几张图上都有详图标题：按索引下半圈的图号找那张图（图框里写的图号，如“钢施-14”“14”）；“-”指本张图；找不到或不唯一的不计（不把不同图上的同号节点混成一个）
  const shNo = new Map(); for (const g of F) { if (g.kind !== 'text' || !/图框|图签|TK|TITLE|BORDER|FRAME/i.test(g.layer || '')) continue; const m = /(?:^|[-－_—\s])0*(\d{1,3})\s*$/.exec((g.text || '').trim()); if (!m) continue; const sh = SH(g.p); (shNo.get(sh) || shNo.set(sh, new Set()).get(sh)).add(m[1]); }
  /* 图框里大半张图都有的数（版次、“第 1 张”之类）多半不是图号：只在这张图还有别的数时才去掉它（不会把一张图唯一的号删掉）；一张图上读出一大串数的（模型空间挤着很多图框）不靠它判图号 */
  { const nS = shNo.size, fq = new Map(); for (const v of shNo.values()) for (const x of v) fq.set(x, (fq.get(x) || 0) + 1);
    for (const [sh, v] of [...shNo]) { if (nS >= 4) for (const x of [...v]) if (fq.get(x) > nS / 2 && v.size > 1) v.delete(x); if (!v.size || v.size > 3) shNo.delete(sh); } }
  /* 整套图的索引图号和图框图号差一个固定数（如目录算不算一张）：每张目标图（图框里只读出一个号）一票、每个不同的索引图号一票，
     至少 3 张不同的目标图都差同一个数、没有并列、没有一票是 0 才认这个差；按这个差对上的索引仍列推算（提醒核对），只是不再当“对不上” */
  let shOff = 0;
  { const num = r => r.sh === '-' ? null : (+r.sh.replace(/[^\d]/g, '') || null), pairs = new Map();
    for (const r of refs) { if (!per.has(r.n)) continue; const ts = ALL.filter(t => t.n === r.n), v = num(r), ns = ts.length === 1 && shNo.get(ts[0].sheet); if (v == null || !ns || ns.size !== 1) continue; pairs.set(ts[0].sheet, (pairs.get(ts[0].sheet) || new Set()).add(+[...ns][0] - v)); }
    const vote = new Map(); let bad = false; for (const ds of pairs.values()) { if (ds.size !== 1) { bad = true; continue; } const d = [...ds][0]; vote.set(d, (vote.get(d) || 0) + 1); }
    const vs = [...vote].sort((x, y) => y[1] - x[1]);
    if (!bad && vs.length === 1 && vs[0][0] !== 0 && Math.abs(vs[0][0]) <= 3 && vs[0][1] >= 3) { shOff = vs[0][0]; out.notes.push(`索引里写的图号和图框图号整体差 ${shOff > 0 ? '+' : ''}${shOff}（${vs[0][1]} 张详图图纸都这样），按这个差找详图，这些节点仍列推算请核对`); } }
  if (globalThis.DBGN) globalThis.SHNO = [...shNo].map(([a, b]) => a + ':' + [...b].join(',')).concat('off' + shOff);
  const perT = new Map(), perTQ = new Map(), lost = new Map(), denseN = new Set(), estT = new Map(); /* estT：标题 → 推算原因；perTQ：按“这一处索引”记的推算个数（一处索引冲突不连累同标题下其他对得上的索引） */
  for (const r of refs) { if (!per.has(r.n)) continue; const id = frameOf(r.c); if (!id || !(frameCnt[id] > 0)) continue; const ts = ALL.filter(t => t.n === r.n); let t = null, rq = false;
    if(r.blank && ts.length!==1){
      const reason=`节点 ${r.n} 空白图号未唯一命中，保留原估。`;
      if(!out.miss.includes(reason))out.miss.push(reason);
      continue;
    }
    if (ts.length === 1) { t = ts[0]; const sh = r.sh === '-' ? null : String(+r.sh.replace(/[^\d]/g, '') || 0); if (sh && shNo.get(t.sheet)?.size && !shNo.get(t.sheet).has(sh)) { rq = true; estT.set(t, shOff && shNo.get(t.sheet).has(String(+sh + shOff)) ? `索引写详图在第 ${r.sh} 号图，详图所在图的图框号是 ${+sh + shOff}（整套图号整体差 ${shOff}），按这张取（推算，请核对）` : `索引写详图在第 ${r.sh} 号图，但这个详图所在图的图框图号对不上，按唯一的同号详图取（推算，请核对）`); } }
    else if (ts.length > 1) { const sh = r.sh === '-' ? null : String(+r.sh.replace(/[^\d]/g, '') || 0); let hit = sh === null ? ts.filter(u => u.sheet === SH(r.c)) : ts.filter(u => shNo.get(u.sheet)?.has(sh));
      if (!hit.length && sh !== null && shOff) { hit = ts.filter(u => shNo.get(u.sheet)?.has(String(+sh + shOff))); if (hit.length === 1) { rq = true; estT.set(hit[0], `索引写详图在第 ${r.sh} 号图，按整套图号整体差 ${shOff} 找到第 ${+sh + shOff} 号图上的详图（推算，请核对）`); } }
      if (hit.length === 1) t = hit[0];
      // 图号对不上时：节点详图一般集中画在一张图上，取同一张图上详图标题（不同详图号）最多的那张，且比第二多的多一倍以上
      else { const cnt = u => new Set(ALL.filter(v => v.sheet === u.sheet).map(v => v.n)).size, sc = ts.map(u => ({ u, c: cnt(u) })).sort((x, y) => y.c - x.c); if (sc[0].c >= 4 && sc[0].c >= 2 * sc[1].c) { t = sc[0].u; denseN.add(r.n); rq = true; estT.set(t, `几张图上都有同号圆圈、索引图号（${r.sh}）对不上图框，按节点详图集中的那张图取（推算，请核对）`); } } }
    if (!t) { const k = r.n + '|' + r.sh; lost.set(k, (lost.get(k) || 0) + 1); continue; }
    if(r.blank){rq=true;estT.set(t,'下半圈无图号，按同编号唯一详图暂计，核对索引。');}
    (t.locations??=[]).push({frame:id, p:r.c.map(Math.round), tip:leaderEnd(r), copies:frameCnt[id], uncertain:rq, r:r.r, sheet:SH(r.c)});
    const m = perT.get(t) || perT.set(t, new Map()).get(t); m.set(id, (m.get(id) || 0) + 1);
    if (rq) { const mq = perTQ.get(t) || perTQ.set(t, new Map()).get(t); mq.set(id, (mq.get(id) || 0) + 1); } }
  for (const [k, c] of lost) { const [n, sh] = k.split('|'); if(!ALL.some(t=>t.n===n))out.miss.push(`节点 ${n} 索引 ${c} 处，图号 ${sh}，未识别对应详图，仍含在比例估算`);else out.miss.push(`详图号 ${n} 在几张图上都有节点详图，索引（图号 ${sh}）指的是哪一张分不清，这 ${c} 处没计`); }
  if (denseN.size) out.notes.push(`详图号 ${[...denseN].join('、')} 在几张图上都有同号圆圈，索引写的图号对不上图框，按节点详图集中的那张图取`);
  const multiN = new Set(ALL.filter(t => ALL.some(u => u !== t && u.n === t.n)).map(t => t.n));
  const TT = ALL.filter(t => perT.has(t));
  if (!TT.length) { out.miss.push('刚架立面里有节点索引，但没找到对应的节点详图'); return out; }
  // 每个详图的范围：标题上方、离哪个标题近归哪个（横向距离 + 0.35×高差）
  const own = p => { let best = null, bd = Infinity; for (const t of ALL) { const dx = Math.abs(p[0] - t.c[0]), dy = p[1] - t.c[1]; if (dy < -1.5 * t.r) continue; if (sheetOf && sheetOf(p) !== sheetOf(t.c)) continue; const d = dx + 0.35 * dy; if (d < bd) { bd = d; best = t; } } return best && bd < 40 * best.r ? best : null; };
  const bbox = P => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of P) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; } return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 }; };
  const ctr = g => g.kind === 'pl' ? (b => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2])(bbox(g.pts)) : g.kind === 'circle' ? g.c : (g.kind === 'text' || g.kind === 'dim') ? g.p : null;
  const xs = ALL.map(t => t.c[0]), ys = ALL.map(t => t.c[1]), rM = Math.max(...ALL.map(t => t.r));
  const BX = { x0: Math.min(...xs) - 40 * rM, x1: Math.max(...xs) + 40 * rM, y0: Math.min(...ys) - 2 * rM, y1: Math.max(...ys) + 120 * rM };
  const R = new Map(ALL.map(t => [t, []]));
  for (const g of F) { if (g.kind === 'dim') continue; const c = ctr(g); if (!c || c[0] < BX.x0 || c[0] > BX.x1 || c[1] < BX.y0 || c[1] > BX.y1) continue; const t = own(c); if (t) R.get(t).push(g); }
  const DM = new Map(ALL.map(t => [t, []])); for (const d of dims) { const c = d.p; if (!c || c[0] < BX.x0 || c[0] > BX.x1 || c[1] < BX.y0 || c[1] > BX.y1) continue; const t = own(c); if (t) DM.get(t).push(d.k); }
  const FLG = /^(?:加劲[肋板]?[:：]?)?(?:厚度?)?同(?:钢)?(柱|梁)(?:上|下)?翼缘(?:厚度?|板)?/;
  const PLT = /^\s*(?:PL)?\s*[-－—]\s*(\d{2,4})\s*[xX×*]\s*(\d{2,4})\s*[xX×*]\s*(\d{1,2})\s*$/i, RIB = /[-－—]\s*(\d{1,2})\s*[xX×*]\s*(\d{2,4})\s*[xX×*]\s*(\d{2,4})(?!\d)/;
  for (const t of TT) { const E = R.get(t), node = { locations:t.locations||[], n: multiN.has(t.n) ? `${t.n}（第 ${t.sheet + 1} 张图）` : t.n, c: t.c.map(Math.round), plates: [], miss: [], notes: [], kg: 0, kgQ: 0, uses: 0, byFrame: {} };
    for (const [id, m] of perT.get(t)) { node.uses += m * frameCnt[id]; node.byFrame[id] = m; }
    node.usesQ = 0; for (const [id, m] of perTQ.get(t) || []) node.usesQ += m * frameCnt[id];
    // 比例：尺寸标注聚类（1%），最多的一簇 ≥2 处、比第二簇多
    const ks = DM.get(t), cl = [...new Set(ks.map(v => +v.toFixed(3)))].map(v => ({ v, n: ks.filter(u => Math.abs(u - v) <= 0.01 * v).length })).sort((a, b) => b.n - a.n);
    const c2 = cl[0] && cl.find(c => Math.abs(c.v - cl[0].v) > 0.02 * cl[0].v); /* 和最多那簇比例不同的另一簇 */
    const k = cl[0] && cl[0].n >= 2 && (!c2 || cl[0].n > c2.n) ? cl[0].v : 0;
    if (!k) { node.miss.push('节点详图里尺寸标注不够，量不出比例'); out.nodes.push(node); continue; }
    const bolts = []; for (const g of E) { const small = g.kind === 'pl' && (b => Math.max(b.w, b.h) / k <= 80)(bbox(g.pts));
      if (!(g.kind === 'circle' && g.r / k >= 5 && g.r / k <= 25) && !(/螺栓|BOLT/i.test(g.layer || '') && ((g.kind === 'circle' && g.r / k <= 40) || small))) continue; /* 螺栓层上的文字、长线不算螺栓 */ const c = ctr(g); if (c && !bolts.some(b => dist(b, c) < 15 * k)) bolts.push(c); }
    const quads = E.filter(g => g.kind === 'pl' && g.closed && g.pts.length === 4 && !/螺栓|BOLT|DIM|标注|轴|AXIS/i.test(g.layer || ''));
    const axis = q => { const P = q.pts; for (let i = 0; i < 4; i++) { const a = P[i], b = P[(i + 1) % 4]; if (Math.abs(a[0] - b[0]) > 0.5 * k && Math.abs(a[1] - b[1]) > 0.5 * k) return false; } return true; };
    const faces = []; for (const q of quads) { if (!axis(q)) continue; const b = bbox(q.pts), W = b.w / k, H = b.h / k; if (Math.min(W, H) < 100 || Math.max(W, H) > 2500) continue;
      const nb = bolts.filter(p => p[0] > b.x0 && p[0] < b.x1 && p[1] > b.y0 && p[1] < b.y1).length; if (nb < 4) continue; if (faces.some(f => Math.abs(f.b.x0 - b.x0) < k && Math.abs(f.b.y0 - b.y0) < k && Math.abs(f.b.w - b.w) < k && Math.abs(f.b.h - b.h) < k)) continue; faces.push({ b, W: Math.round(W), H: Math.round(H), nb, ly: q.layer || '' }); }
    // 正视图里套着的小框（同一块板分格画）不算，只要最外面那块
    const top = faces.filter(f => !faces.some(o => o !== f && o.b.x0 <= f.b.x0 + k && o.b.x1 >= f.b.x1 - k && o.b.y0 <= f.b.y0 + k && o.b.y1 >= f.b.y1 - k && (o.b.w > f.b.w + k || o.b.h > f.b.h + k)));
    const thin = quads.map(q => { const P = q.pts, a = dist(P[0], P[1]) / k, b = dist(P[1], P[2]) / k; return { s: Math.min(a, b), l: Math.max(a, b), q }; }).filter(o => o.s >= 4 && o.s <= 60 && o.s / o.l < 0.15 && o.l >= 100);
    const txt = E.filter(g => g.kind === 'text').map(g => ({ g, s: g.text.trim() }));
    const plTxt = txt.map(o => ({ ...o, m: PLT.exec(o.s) })).filter(o => o.m && +o.m[3] >= 6 && +o.m[3] <= 60);
    // 侧面配对：先算每个正视图的候选侧面；同一块侧面同时是几个正视图的候选（配对不唯一）时，这几块端板的块数都列推算，结果和图元顺序无关
    const usedEl = new Set(), candOf = f => { const L = Math.max(f.W, f.H); return thin.filter(o => o.l >= 0.75 * L && o.l <= 1.1 * L); };
    const share = new Map(); for (const f of top) for (const o of candOf(f)) share.set(o, (share.get(o) || 0) + 1);
    for (const f of top) {
      const lt = plTxt.find(o => { const a = [+o.m[1], +o.m[2]].sort((p, q) => p - q), b = [f.W, f.H].sort((p, q) => p - q); return Math.abs(a[0] - b[0]) <= 0.05 * b[0] && Math.abs(a[1] - b[1]) <= 0.05 * b[1]; });
      const longS = Math.max(f.W, f.H), shortS = Math.min(f.W, f.H);
      // 立面里的端板侧面：长度和正视图长边相近（0.75~1.1 倍，立面常不画外伸部分、或者照抄同一个立面），按板厚聚类取块数最多的那种
      // 详图里单独写了“t=18mm”（板厚只有一种写法）且正视图没配上带厚度的板文字：板厚按文字；立面里只有和它同厚（±2）的才算这块板的侧面
      const tTx = lt ? 0 : (v => v.length === 1 ? v[0] : 0)([...new Set(txt.map(o => /^(?:t|δ|板厚)\s*[=＝:：]?\s*(\d{1,2})\s*(?:mm)?$/i.exec(o.s)).filter(Boolean).map(m => +m[1]).filter(v => v >= 6 && v <= 60))]);
      let el0 = candOf(f).filter(o => !tTx || Math.abs(o.s - tTx) <= 2);
      // 画的厚度和文字差得多一点（文字 25、画 22），可长度和正视图一模一样、块数又不多的，就是这块板的侧面：板厚按文字，块数按画的
      if (!el0.length && tTx) { const ex = candOf(f).filter(o => Math.abs(o.l - longS) <= 0.015 * longS && Math.abs(o.s - tTx) <= 0.35 * tTx); if (ex.length && ex.length <= 4 && ex.every(o => Math.abs(o.s - ex[0].s) <= 1)) el0 = ex; }
      const shared = el0.some(o => share.get(o) > 1);
      const tc0 = [...new Set(el0.map(o => Math.round(o.s)))].map(v => ({ v, m: el0.filter(o => Math.abs(o.s - v) <= 1.5) })).sort((a, b) => b.m.length - a.m.length || b.v - a.v)[0];
      const el = tc0 ? tc0.m : [];
      const tEl = el.length ? Math.round(el.map(o => o.s).sort((a, b) => a - b)[el.length >> 1]) : 0;
      const shN = el.length ? Math.max(...el.map(o => share.get(o) || 1)) : 1; /* 几块正视图共用同一批侧面：侧面按竞争的正视图数平分，总块数不超过侧面数 */
      let th = lt ? +lt.m[3] : tTx || tEl, W = lt ? +lt.m[1] : f.W, H = lt ? +lt.m[2] : f.H, q = el.length >= 1 && el.length <= 4 ? Math.max(1, Math.floor(el.length / shN)) : 1, est = '';
      if (!el.length && tTx && candOf(f).length) est = `板厚按文字“t=${tTx}”；立面里同长的板量出来都不是 ${tTx} 厚（多半是梁翼缘、柱顶板叠在一起），按 1 块计（推算）`;
      else if (!el.length) est = '立面里没找到这块板的侧面，按 1 块计（推算）';
      else if (el.length > 4) est = `立面里同长同厚的板有 ${el.length} 块，分不清哪些是这块端板，按 1 块计（推算，请核对块数）`;
      else if (shared) est = `立面里的侧面同时对得上几块正视图（端板），立面同厚的 ${el.length} 块由 ${shN} 块正视图平分，按 ${q} 块计（推算，配对不唯一，请核对）`;
      for (const o of el) usedEl.add(o);
      if (lt && tEl && Math.abs(tEl - th) > 1.5) node.notes.push(`端板 ${lt.s}：文字厚 ${th}、立面量约 ${tEl}，按文字`);
      if (!lt && th && th < 8) th = 0; // 立面量出不到 8mm 的多半是腹板、加劲肋，不当端板厚
      if (!th) { node.miss.push(`端板 ${f.W}x${f.H}：板厚文字没写、立面也量不出`); continue; }
      const lyr = [f.ly || '', ...el.map(o => o.q.layer || '')].join('|');
      // 梁搁在柱顶上：两块一样的板平着叠在一起、螺栓穿过去，下面一块焊在柱上，上面一块焊在梁上，两边各算一块
      if (!est && q === 2 && el.length === 2) { const B = el.map(o => bbox(o.q.pts)).sort((a, b) => a.y0 - b.y0), lay = el.slice().sort((a, b) => bbox(a.q.pts).y0 - bbox(b.q.pts).y0).map(o => o.q.layer || ''), flat = B.every(b => b.w > 5 * b.h) && Math.abs(B[1].y0 - B[0].y1) <= 0.3 * th * k && Math.abs(B[0].x0 - B[1].x0) <= 0.05 * B[0].w;
        const L1 = /柱|COL/i.test(lay[0]) && !/梁|BEAM/i.test(lay[0]), L2 = /梁|BEAM/i.test(lay[1]) && !/柱|COL/i.test(lay[1]);
        if (flat && (L1 || L2 || txt.some(o => FLG.exec(o.s)?.[1] === '柱'))) { const why = `${lt ? `文字“${lt.s}”` : `正视图量 ${f.W}x${f.H}（${f.nb} 个螺栓）`}${tTx ? `，板厚按文字 t=${tTx}` : `，板厚按立面量 ${tEl}`}，立面画了上下叠着的 2 块`;
          node.plates.push({ name: '柱顶板', col: true, t: th, W: Math.max(W, H), L: Math.min(W, H), q: 1, est: '', why: why + '，下面一块焊在柱顶' }, { name: '梁底端板', col: false, t: th, W: Math.max(W, H), L: Math.min(W, H), q: 1, est: '', pair: true, why: why + '，上面一块焊在梁底' }); continue; } }
      node.plates.push({ name: '端板', col: /柱|COL/i.test(lyr) && !/梁|BEAM/i.test(lyr), t: th, W: Math.max(W, H), L: Math.min(W, H), q, est, why: `${lt ? `文字“${lt.s}”` : `正视图量 ${f.W}x${f.H}（${f.nb} 个螺栓）`}${lt ? '' : tTx ? `，板厚按文字 t=${tTx}` : `，板厚按立面量 ${tEl}`}${el.length ? `，立面画了 ${el.length} 块` : ''}` }); }
    // 没画正视图、只写了“-800x460x30”的板（柱顶板、端板）：按文字，块数按立面里同长的细长板数
    if (!top.length) for (const o of plTxt) { if (node.plates.some(p => p.why.includes(o.s))) continue; const W = +o.m[1], H = +o.m[2], th = +o.m[3], longS = Math.max(W, H); if (Math.min(W, H) < 250) continue; // 小方板（垫板、盖板）不当端板
      const el = thin.filter(e => !usedEl.has(e) && e.l >= 0.85 * longS && e.l <= 1.1 * longS); const q = el.length >= 1 && el.length <= 4 ? el.length : 1; if (el.length <= 4) for (const e of el) usedEl.add(e); /* 用过的侧面不再给下一段文字 */
      node.plates.push({ name: '端板', t: th, W: Math.max(W, H), L: Math.min(W, H), q, est: !el.length ? '立面里没找到这块板的侧面，按 1 块计（推算）' : el.length > 4 ? `立面里同长的板有 ${el.length} 块，分不清，按 1 块计（推算，请核对块数）` : '', why: `文字“${o.s}”${el.length ? `，立面画了 ${el.length} 块` : ''}` }); }
    if (!node.plates.some(p => /端板$|柱顶板/.test(p.name))) node.miss.push('节点详图里没认出带螺栓的端板');
    // 加劲板画成的条：细长闭合框，或者一对平行线（间距就是板厚）；文字的引线尖指着哪一条，这条就是它
    const bars = thin.map(o => { const P = o.q.pts, i = dist(P[0], P[1]) > dist(P[1], P[2]) ? 0 : 1, a = P[i], b = P[i + 1], c = P[(i + 2) % 4], d = P[(i + 3) % 4]; return { a: [(a[0] + d[0]) / 2, (a[1] + d[1]) / 2], b: [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2], s: o.s, l: o.l }; });
    { const sg = E.filter(g => g.kind === 'pl' && g.pts.length === 2 && !g.arcSeg?.size && !/螺栓|BOLT|DIM|标注|引线|轴|AXIS|DOTE/i.test(g.layer || '')).map(g => ({ a: g.pts[0], b: g.pts[1], l: dist(g.pts[0], g.pts[1]) / k })).filter(o => o.l >= 80 && o.l <= 2500);
      for (let i = 0; i < sg.length && sg.length < 1500; i++) for (let j = i + 1; j < sg.length; j++) { const p = sg[i], q = sg[j]; if (Math.min(p.l, q.l) < 0.93 * Math.max(p.l, q.l)) continue; const ux = (p.b[0] - p.a[0]) / (p.l * k), uy = (p.b[1] - p.a[1]) / (p.l * k), vx = (q.b[0] - q.a[0]) / (q.l * k), vy = (q.b[1] - q.a[1]) / (q.l * k); if (Math.abs(ux * vy - uy * vx) > 0.02) continue;
        const fl = ux * vx + uy * vy < 0, qa = fl ? q.b : q.a, qb = fl ? q.a : q.b, off = r => ((r[0] - p.a[0]) * -uy + (r[1] - p.a[1]) * ux) / k, al = r => ((r[0] - p.a[0]) * ux + (r[1] - p.a[1]) * uy) / k, s0 = Math.abs(off(qa)); if (s0 < 5 || s0 > 45 || Math.abs(al(qa)) > 0.08 * p.l + s0 || Math.abs(al(qb) - p.l) > 0.08 * p.l + s0) continue;
        bars.push({ a: [(p.a[0] + qa[0]) / 2, (p.a[1] + qa[1]) / 2], b: [(p.b[0] + qb[0]) / 2, (p.b[1] + qb[1]) / 2], s: s0, l: Math.max(p.l, q.l) }); } }
    const LD = E.filter(g => g.kind === 'pl' && !g.closed && !g.arcSeg?.size && g.pts.length >= 2 && g.pts.length <= 6 && /引|标注|LEAD|DIM/i.test(g.layer || ''));
    const pointed = o => { const h = o.g.h || 300, w = o.s.length * h * 0.75, x0 = o.g.p[0] - 1.2 * h, x1 = o.g.p[0] + w + 1.2 * h, y0 = o.g.p[1] - 2.2 * h, y1 = o.g.p[1] + 2.2 * h, inT = p => p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1; let best = null, bd = Infinity;
      for (const g of LD) { const P = g.pts; if (!P.some(inT) && !P.some((p, i) => i && Math.abs(p[1] - P[i - 1][1]) < 0.1 * h && p[1] > y0 && p[1] < y1 && Math.min(p[0], P[i - 1][0]) < x1 && Math.max(p[0], P[i - 1][0]) > x0)) continue;
        for (const tip of [P[0], P[P.length - 1]]) for (const r of bars) { const vx = r.b[0] - r.a[0], vy = r.b[1] - r.a[1], l2 = vx * vx + vy * vy, t = Math.max(0, Math.min(1, ((tip[0] - r.a[0]) * vx + (tip[1] - r.a[1]) * vy) / l2)), d = Math.hypot(r.a[0] + t * vx - tip[0], r.a[1] + t * vy - tip[1]) / k - r.s / 2; if (d < bd) { bd = d; best = r; } } }
      return bd <= 12 ? best : null; };
    // “同柱翼缘 / 双面设置”：梁腹板两侧、正对柱翼缘的加劲板；“同梁翼缘”：柱腹板两侧、正对梁翼缘的加劲板。高（长）按图量，宽、厚取索引指的那根构件的翼缘
    { const got = new Map(); for (const o of txt) { const m = FLG.exec(o.s); if (!m) continue; const two = /双面|两侧/.test(o.s) || txt.some(u => /双面|两侧/.test(u.s) && dist(u.g.p, o.g.p) < 3 * (o.g.h || 300)), r = pointed(o); if (!r) { node.miss.push(`“${o.s}”的加劲板：引线指的板没认出来，没算`); continue; }
        const key = m[1]; const L = got.get(key) || got.set(key, []).get(key); if (!L.some(q => q.r === r || (dist(q.r.a, r.a) < 0.5 * r.s * k && dist(q.r.b, r.b) < 0.5 * r.s * k))) L.push({ r, two, s: o.s }); }
      for (const [mem, L] of got) { const fz = flangeOf ? flangeOf(node.locations, mem) : null; if (!fz) { node.miss.push(`“同${mem}翼缘”的加劲板 ${L.length} 处：刚架上没找到对应的${mem}，宽厚不知道，没算`); continue; }
        for (const { r, two, s } of L) { const w = Math.floor((fz.b - fz.tw) / 2), t = Math.round(fz.t); node.plates.push({ name: `加劲板（同${mem}翼缘${fz.names.length > 1 ? `，${fz.names.length} 种翼缘的平均尺寸` : ''}）`, col: mem === '梁', t, W: Math.round(r.l), L: w, q: two ? 2 : 1, est: `宽厚按“同${mem}翼缘”取这个节点所在${mem}的翼缘（${fz.names.slice(0, 2).join('、')}${fz.names.length > 2 ? ` 等 ${fz.names.length} 种，取平均` : ''}）`, why: `文字“${s}${two ? '，双面设置' : ''}”，长按图量 ${Math.round(r.l)}` }); } } }
    // 加劲肋：“-10x105x170”这类规格（同一行或旁边有“加劲”二字）；块数按图上画的：端板加劲肋（三角形）按端板块数×2（上下各一），写“双面”的再 ×2
    for (const o of txt) { const m = RIB.exec(o.s); if (!m || +m[1] > 30 || PLT.test(o.s)) continue; const h = o.g.h || 300;
      const lab = /加劲/.test(o.s) ? o.s : (txt.find(u => u !== o && /加劲/.test(u.s) && dist(u.g.p, o.g.p) < 3 * h) || {}).s; if (!lab) continue;
      const two = /双面/.test(lab) || txt.some(u => /双面/.test(u.s) && dist(u.g.p, o.g.p) < 3 * h); const nP = node.plates.filter(p => /^(端板|柱顶板)$/.test(p.name)).reduce((a, p) => a + p.q, 0) || 1;
      const end = /端板/.test(lab), q = end ? 2 * nP : 2 * nP * (two ? 2 : 1);
      if (node.plates.some(p => p.ribKey === o.s + '|' + lab)) continue;
      // 节点域里斜着的加劲肋：文字照抄成了“-12x180x180”，图上画的是一根通长的斜板，长度按图上画的
      if (!end) { const r = pointed(o), sl = r ? Math.abs(Math.atan2(r.b[1] - r.a[1], r.b[0] - r.a[0])) % (Math.PI / 2) : 0; if (r && sl > 0.26 && sl < 1.31 && r.l > 1.4 * +m[3] && Math.abs(r.s - +m[1]) <= 0.35 * +m[1] + 1) {
        node.plates.push({ ribKey: o.s + '|' + lab, name: '斜加劲肋', col: !txt.some(u => FLG.exec(u.s)?.[1] === '柱') && txt.some(u => FLG.exec(u.s)?.[1] === '梁'), t: +m[1], W: Math.round(r.l), L: +m[2], q: two ? 2 : 1, est: `文字写“${o.s}”，图上画的是一根 ${Math.round(r.l)} 长的斜板，长度按图上画的，请核对`, why: `文字“${o.s}”（${lab}），斜着画的一根` }); continue; } }
      node.plates.push({ ribKey: o.s + '|' + lab, name: end ? '端板加劲肋' : '加劲肋', t: +m[1], W: +m[2], L: +m[3], q, tri: end, est: '块数按常用构造推算（' + (end ? '每块端板上下各 1' : `每块端板两侧各 1${two ? '、双面' : ''}`) + '）', why: `文字“${o.s}”${lab !== o.s ? `（${lab}）` : ''}` }); }
    if (estT.has(t)) { const why = estT.get(t); node.notes.push(why); if (node.usesQ >= node.uses) { for (const p of node.plates) if (!p.est) p.est = why; node.usesQ = 0; } else node.qWhy = why; } /* 全部索引都冲突：整个节点推算；只有部分冲突：那部分个数另起推算行（app.js） */
    const kgOf = p => p.t * p.W * p.L * 7.85e-6 * (p.tri ? 0.5 : 1) * p.q;
    node.kg = node.plates.filter(p => !p.est).reduce((a, p) => a + kgOf(p), 0); node.kgQ = node.plates.filter(p => p.est).reduce((a, p) => a + kgOf(p), 0);
    node.k = k; out.nodes.push(node); }
  for (const [n, c] of outside) out.notes.push(`节点 ${n} 的索引 ${c} 处不在刚架立面里，没计`);
  return out;
}
