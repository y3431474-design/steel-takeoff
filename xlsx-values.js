// 给导出的 Excel 每个公式格子填上算好的数值（SheetJS 只写公式不写结果：WPS、手机、微信、预览里打开会是空白）。
// 支持本项目导出用到的写法：四则运算和乘方、单元格引用（含 '表名'!A1）、SUM(区域)、SUMIFS(求和区, 条件区, 条件, ...)、ROUNDDOWN(x,n)。
export function fillFormulaValues(X, wb) {
  const memo = new Map(), busy = new Set();
  const dec = r => X.utils.decode_cell(r);
  const sheetOf = (name, cur) => name ? wb.Sheets[name.replace(/^'|'$/g, '').replace(/''/g, "'")] : cur;
  const cellVal = (ws, addr, sn) => {
    const key = sn + '!' + addr; if (memo.has(key)) return memo.get(key);
    const c = ws && ws[addr]; let v = c ? c.v : undefined;
    if (c && c.f) { if (busy.has(key)) return NaN; busy.add(key); v = evalF(c.f, ws, sn); busy.delete(key); }
    memo.set(key, v); return v;
  };
  const rm = new Map(); // 同一块区域（SUMIFS 每行都用整列）只取一次
  const range = (ws, sn, a, b) => { const k = sn + '!' + a + ':' + b; if (rm.has(k)) return rm.get(k); const s = dec(a), e = dec(b), out = [];
    for (let r = s.r; r <= e.r; r++) for (let c = s.c; c <= e.c; c++) out.push(cellVal(ws, X.utils.encode_cell({ r, c }), sn)); rm.set(k, out); return out; };
  const num = v => typeof v === 'number' ? v : (typeof v === 'string' && v.trim() !== '' && isFinite(+v) ? +v : 0);
  const match = (v, crit) => { if (typeof crit === 'number') return num(v) === crit && v !== undefined && v !== '' ;
    return String(v ?? '') === String(crit ?? ''); };
  function evalF(f, ws, sn) {
    // 词法：表名!区域 / 区域 / 单元格 / 函数名 / 数字 / 字符串 / 运算符
    const toks = []; const re = /\s*(?:((?:'(?:[^']|'')+'|[^\s!(),:+\-*/^"=<>&]+)!)?(\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?)(?![A-Z(\d])|([A-Z][A-Z0-9.]*)\(|(\d+(?:\.\d+)?(?:E[+-]?\d+)?)|"((?:[^"]|"")*)"|([-+*/^(),]))/gy;
    let m, i = 0; re.lastIndex = 0;
    while (i < f.length) { re.lastIndex = i; m = re.exec(f); if (!m) { if (/^\s*$/.test(f.slice(i))) break; return NaN; } i = re.lastIndex;
      if (m[2]) toks.push({ t: 'ref', sh: m[1] ? m[1].slice(0, -1) : null, a: m[2].replace(/\$/g, '') });
      else if (m[3]) toks.push({ t: 'fn', v: m[3] }); else if (m[4]) toks.push({ t: 'n', v: +m[4] });
      else if (m[5] !== undefined) toks.push({ t: 's', v: m[5].replace(/""/g, '"') }); else toks.push({ t: 'op', v: m[6] }); }
    let p = 0; const peek = () => toks[p], take = () => toks[p++];
    const refVal = tk => { const w = sheetOf(tk.sh, ws), wsn = tk.sh ? tk.sh.replace(/^'|'$/g, '') : sn; const [a, b] = tk.a.split(':');
      return b ? { range: range(w, wsn, a, b) } : cellVal(w, a, wsn); };
    const args = () => { const a = []; if (peek()?.v === ')') { take(); return a; } for (;;) { a.push(expr()); const t = take(); if (!t || t.v === ')') break; } return a; };
    const flat = a => a.flatMap(x => x && x.range ? x.range : [x]);
    const call = (fn, a) => {
      if (fn === 'SUM') return flat(a).reduce((s, v) => s + num(v), 0);
      if (fn === 'ROUNDDOWN') { const k = 10 ** (num(a[1]) || 0); return Math.trunc(num(a[0]) * k) / k; }
      if (fn === 'ROUND') { const k = 10 ** (num(a[1]) || 0); return Math.round(num(a[0]) * k) / k; }
      if (fn === 'SUMIFS') { const s = a[0].range; let tot = 0;
        for (let r = 0; r < s.length; r++) { let ok = true; for (let j = 1; j + 1 < a.length; j += 2) if (!match(a[j].range[r], a[j + 1])) { ok = false; break; } if (ok) tot += num(s[r]); } return tot; }
      return NaN; };
    function atom() { const t = take(); if (!t) return NaN;
      if (t.t === 'n' || t.t === 's') return t.v; if (t.t === 'ref') return refVal(t);
      if (t.t === 'fn') return call(t.v, args());
      if (t.v === '(') { const v = expr(); take(); return v; }
      if (t.v === '-') return -num(unary()); if (t.v === '+') return num(unary()); return NaN; }
    function unary() { return atom(); }
    function pow() { let v = unary(); while (peek()?.v === '^') { take(); v = num(v) ** num(unary()); } return v; }
    function mul() { let v = pow(); while (peek()?.v === '*' || peek()?.v === '/') { const o = take().v, r = num(pow()); v = o === '*' ? num(v) * r : num(v) / r; } return v; }
    function expr() { let v = mul(); while (peek()?.v === '+' || peek()?.v === '-') { const o = take().v, r = num(mul()); v = o === '+' ? num(v) + r : num(v) - r; } return v; }
    const v = expr(); return v && v.range ? NaN : v;
  }
  let n = 0, bad = 0;
  for (const sn of wb.SheetNames) { const ws = wb.Sheets[sn];
    for (const addr of Object.keys(ws)) { if (addr[0] === '!') continue; const c = ws[addr]; if (!c || !c.f) continue;
      const v = cellVal(ws, addr, sn); if (typeof v === 'number' && isFinite(v)) { c.v = Math.round(v * 1e6) / 1e6; c.t = 'n'; n++; } else if (typeof v === 'string') { c.v = v; c.t = 's'; n++; } else bad++; } }
  return { n, bad };
}
