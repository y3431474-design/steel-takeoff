// 试验模块。乘积截面只在候选解释唯一时采用，其他写法由调用方报警。
export function sixValues(v) {
  const [h,a,b,c,d,e] = v;
  const candidates = [
    {h,tw:a,b1:b,t1:c,b2:d,t2:e},
    {h,b1:a,b2:b,tw:c,t1:d,t2:e}
  ].filter(x => v.every(n => Number.isFinite(n) && n > 0) &&
      Math.max(x.tw,x.t1,x.t2) < 60 && x.b1 >= Math.max(60,4*x.t1) &&
      x.b2 >= Math.max(60,4*x.t2) && x.h > x.t1+x.t2 && x.tw < Math.min(x.b1,x.b2));
  return candidates.length === 1 ? {kind:'H2', dims:candidates[0]} : null;
}
export function compositeIds(text) {
  const a=String(text||'').trim().split(/\s*[、,，/]\s*/);
  if (a.length<2 || a.length>8 || new Set(a).size!==a.length) return null;
  const m=a.map(t=>/^([A-Z]{1,5}-?)(\d{1,5})[a-zA-Z]?$/.exec(t));
  return m.every(x=>x && x[1]===m[0][1] && x[2]===m[0][2]) ? a : null;
}
export const anchorRE = /M\s*(\d{2})(?!\d)\s*(?:锚栓|地脚)|(?:锚栓|地脚螺栓)\s*(?:\d{1,2}\s*[-×xX*]?\s*)?M\s*(\d{2})(?!\d)|^\s*\d{0,2}\s*M\s*(\d{2})(?!\d)\s*[,，、]\s*(?:底板|垫板|孔)/;
export function boltMismatch(text,holes){
  const m=/(?:锚栓|地脚螺栓)\s*(\d{1,2})\s*[-×xX*]?\s*M\s*\d{2}(?!\d)/.exec(text||'');
  return m && +m[1]!==holes ? '每组文字写 '+m[1]+' 根，图示 '+holes+' 孔。暂取孔数，核对单组与整组。' : '';
}
export function createAudit(texts,sheetOf,parse){
  const issues=[],bad=new Set(),used=new Set();
  const issue=(code,t,id='',reason='')=>{
    const loc=t?.p||[],sheet=loc.length?sheetOf(loc):-1;
    issues.push({code,id,sheet,x:loc[0],y:loc[1],layer:t?.layer||'',text:t?.text||'',reason});
  };
  // 与构件表匹配独立。未被编号命中的疑似规格也保留。只对截面前缀和数字形态做扫描。
  for(const t of texts){
    const s=(t.text||'').trim();
    if(!/^(?:[2-4]?\s*(?:[BWH]?H|HN|HW|HM|T|[CZL]|∠|PL|□|口|B|[ΦφØ])|方管|钢管|圆管|角钢|槽钢|箱型|箱形|矩形管)\s*[:：]?\s*\(?\d/i.test(s) || !/[xX×＊*]/.test(s))continue;
    const sp=parse(s);
    if(!sp || sp.note || sp.descConflict || !(sp.wPerM>0))bad.add(t);
  }
  function row(t,ids,cells,isId){
    for(const u of cells){
      if(bad.has(u)){
        used.add(u);
        for(const id of ids)issue('规格未完整解析',u,id,'核对表头、截面顺序、单位及组合件，估算不可冒充直接读数。');
      }else if(isId(u.text))break;
      else if(/(?:详见|见).{0,12}(?:详图|大样|节点)/.test(u.text||'')){
        for(const id of ids)issue('引用待核',u,id,'有详图指向，需核对引用是否已解析。');
      }
    }
  }
  function finish(){for(const t of bad)if(!used.has(t))issue('疑似规格未完整解析',t);}
  return {issues,issue,row,finish};
}
export function flagEstimates(rows,R){
  const failures=new Set((R.readIssues||[]).filter(x=>x.code==='规格未完整解析').map(x=>x.id));
  for (const r of rows){
    if(!r.inc || !r.spec || r.st==='info' || r.st==='dup')continue;
    const suspect=failures.has(r.id),est=r.tb?.est || r.spec.est || r._craneEst;
    if(!suspect && !est)continue;
    r.st='q';
    const note=suspect?'同号有未解析规格，按推算计入，须核对范围。':'估算截面，已计入推算。';
    if(!(r.remark||'').includes(note))r.remark=[r.remark,note].filter(Boolean).join(' ');
  }
}
// 这些检查只提示，不截短构件、不从相邻项目借量。
export function rowChecks(rows) {
  const out=[],keepers=new Set(),dropped=new Set();
  for(const r of rows){
    if(r._craneKeep)keepers.add(r.id);
    if(r._craneRef)dropped.add(r.id);
    if(!r.inc || !(r.n>0))continue;
    if(/^(?:[A-Z]{0,2}DL)\d/.test(r.id||'') && (r.len>36000 || r.len>0 && r.len<1000))
      out.push(['bad',r.grp+' '+r.id+' 单根 '+r.len+' mm。复核连续线、跨界、单位及短段。']);
    if(/没找到可改归/.test(r.remark||''))out.push(['bad',r.remark]);
    if(r.st==='q'&&!r.remark)out.push(['bad',r.grp+' '+r.id+' 推算缺依据。']);
    if(r._craneKeep&&r.inc&&r.len>0&&r.spec) dropped.delete(r.id);
  }
  const eligible=new Set(rows.filter(r=>r.inc&&r.spec&&r.len>0&&r.n>0).map(r=>r.id));
  for (const id of new Set([...keepers,...dropped])) if(!eligible.has(id))out.push(['bad',id+' 去重后没有有效计量行。']);
  return out;
}
export function standardCategory(raw){
  const c=String(raw||'').normalize('NFKC').replace(/\s+/g,'').replace(/雨[蓬篷]/g,'雨棚').replace(/车档/g,'车挡');
  if(/栓钉/.test(c))return '栓钉';
  if(/锚栓垫板/.test(c))return '锚栓垫板';
  if(/地脚螺栓|锚栓/.test(c))return '地脚锚栓';
  if(/埋件|预埋/.test(c))return '预埋件';
  if(/栏杆|扶手/.test(c))return /走道|吊车/.test(c)?'走道栏杆':/梯/.test(c)?'钢梯栏杆':/平台/.test(c)?'平台栏杆':'待定用途';
  if(/走道/.test(c))return /边梁|收边|走道梁/.test(c)?'走道边梁及收边':'吊车走道板';
  if(/车挡/.test(c))return '车挡';
  if(/平台.*板|花纹.*平台/.test(c))return '平台板';
  if(/梯/.test(c))return '钢梯及踏板';
  if(/雨棚/.test(c))return /檩/.test(c)?'雨棚檩条':/梁/.test(c)?'雨棚梁':/柱/.test(c)?'雨棚柱':/方管/.test(c)?'雨棚方管':/拉|系杆|支撑|折件/.test(c)?'雨棚杆件':'待定用途';
  if(/方管柱\+檩/.test(c))return '方管混合项';
  if(/隅撑/.test(c))return '隅撑';
  if(/支撑/.test(c)&&!/支撑梁/.test(c))return '支撑';
  if(/吊车梁/.test(c))return '吊车梁';
  if(/柱/.test(c))return '钢柱';
  if(/梁/.test(c))return '钢梁';
  if(/方管/.test(c))return /檩/.test(c)?'方管檩条':'方管';
  if(/屋墙待分/.test(c))return '檩条（屋墙待分）';
  if(/檩/.test(c))return /墙|窗/.test(c)?'墙面檩条':/屋面/.test(c)?'屋面檩条':'待定用途';
  if(/折件|拉条|套管/.test(c))return '拉条及折件';
  if(/系杆/.test(c))return '系杆';
  if(/楼承板|^TD\d/.test(c))return '楼承板';
  return '待定用途';
}
// 汇总直接引用原类型页。展开面积、铺板面积、米数、个数保持分列。原页始终保留。
export function standardRows(cats,unit){
  const groups=new Map();
  cats.forEach((c,j)=>{const a=standardCategory(c);if(!groups.has(a))groups.set(a,[]);
    groups.get(a).push({i:j+2,u:unit(c),c});});
  const rows=[['标准分项','总重 kg','图上 kg','其中推算 kg','其中规则 kg','展开 m²','铺板 m²','长度 m','个数','原类型（含待核项）']];
  const formula=f=>({t:'n',f});
  for(const [a,items] of groups){
    const k=rows.length+1;
    const sum=(col,u)=>{const refs=items.filter(o=>!u||o.u===u).map(o=>"'原类型汇总'!"+col+o.i);return refs.length?formula(refs.join('+')):null;};
    rows.push([a,sum('B'),formula('B'+k+'-D'+k+'-E'+k),sum('E'),sum('F'),...['m2','plate','m','cnt'].map(u=>sum('C',u)),items.map(o=>o.c).join('、')]);
  }
  const end=rows.length;
  rows.push(['总计',...[...'BCDEFGHI'].map(c=>formula(end>1?'SUM('+c+'2:'+c+end+')':'0'))]);
  rows.push(['重量已含推算与规则。仅有个数或米数的手算行，应按单位核对。待定用途需核对图纸。']);
  return rows;
}
// 启发式复核队列。比例阈值只决定是否提示，绝不改变计量、单价或归类。
export function compositionAlerts(buckets,limit=0.5){
  const out=[];
  for(const [a,v] of buckets){
    if(!(v.mass>0))continue;
    const frac=v.estimated/v.mass;
    if(frac>limit)out.push(['mid',a+' 中推算和规则合计 '+(v.estimated/1000).toFixed(3)+' t，占 '+(frac*100).toFixed(1)+'%。核查缺少的按图依据与覆盖范围。']);
  }
  return out;
}
