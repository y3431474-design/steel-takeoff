// v70 先取原始文字、图形两份清单，最后才与算量行比较。坐标、长度为 mm。
// 不用工程名、文件名、预期总重或手算值。没有可比单位就只报警。
const round = Math.round;
const sum=(a,f)=>a.reduce((s,x)=>s+f(x),0);
const uniq=a=>[...new Set(a)];
const loc=p=>p?.length ? p.map(round).join(',') : '';
const near=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
const add=(m,k,v)=>(m.get(k)||m.set(k,[]).get(k)).push(v);
const tag=t=>(t?.text||'').trim();
const composite=/^([2-9])\s*[×*x]?\s*([A-Z]{1,6}-?\d+[a-z]?)$/;
const keyOf=(a,b)=>[loc(a),loc(b)].sort().join('/');
const mainTitle=/平面|布置|结构图|立面|刚架|钢架|剖面|楼梯|梯段|(?:GJ|RF|GJL)-?\d+.*详图/;
const frame=/刚架.*(?:详图|立面|剖面)|钢架.*(?:详图|立面)|^(?:GJ|RF|GJL)-?\d+.*详图/i;
const exclude=/节点|大样|连接图|示意|图例|荷载|楼承板|配筋|模板/;
const plan=t=>/平面|布置/.test(t)&&!/立面|详图|剖面|大样|荷载|节点/.test(t);
const groupName=t=>t?.bldg?tag(t)+'（'+t.bldg+'）':tag(t);
const vertical=/柱间支撑|支撑立面/;
const isCross=k=>k==='柱间支撑'||k==='水平支撑';
function kindText(id,name,view){
  const k=name+' '+id;
  if(/螺栓|螺母|锚栓|^AB-?\d/.test(name)||/^AB-?\d/.test(id))return '柱脚';
  if(/GDL|DCL|吊车梁/.test(k))return '吊车梁';
  if(/吊车走道|走道板/.test(k))return '走道板';
  if(/车挡|车档/.test(k))return '车挡';
  if(/栏杆|扶手/.test(k))return '栏杆';
  if(/栓钉|剪力钉/.test(k))return '栓钉';
  if(/埋件|^MJ-?\d/.test(k)||/^MJ-?\d/.test(id))return '预埋件';
  if(/桁架支撑|支撑桁架|ZCHJ/.test(k))return '支撑桁架';
  if(/系杆|系桿/.test(k)||/^XG/.test(id))return '系杆';
  if(/隅撑/.test(k)||/^YC/.test(id))return '隅撑';
  if(/拉条|撑杆|套管/.test(k)||/^(XTL|WCG|CG|XLT|LT)$/.test(id))return /墙/.test(view+name)?'墙面拉条及套管':'屋面拉条及撑杆';
  if(/柱间支撑/.test(k)||/^(ZC|CC|ZXC)\d/.test(id))return '柱间支撑';
  if(/支撑/.test(k)||/^(SC|SPC|XC)\d/.test(id))return vertical.test(view)?'柱间支撑':'水平支撑';
  if(/檩|墙梁/.test(k)||/^(?:GQL|CQL|ZQL|QL|WLT|WL)\d/.test(id))return /墙|QL/.test(view+k)?'墙面檩条':'屋面檩条';
  if(/楼梯|梯梁|梯柱|踏步/.test(k)||/^(TL|TZ|PTB|LT)\d/.test(id))return '钢梯';
  if(/格构柱/.test(k)||/^GGZ/.test(id))return '格构柱';
  if(/门柱|窗柱|门梁|窗梁/.test(k)||/^(MZ|ML|CZ|CL)\d/.test(id))return '门窗方管';
  if(/柱/.test(name)||/^(GZ|KZ|Z|GKZ|KFZ)\d/.test(id))return '钢柱';
  if(/梁/.test(name)||/^(?:G?K?L[X]?|GKLX|KL|GL|GKL)-?\d/.test(id))return '钢梁';
  return '';
}
// 只识别明确并列的轴号，斜杠附加轴、范围、不同楼栋分别处理。
export function sharedAxes(title){
  const m=/^\s*([A-Z]{1,2}|\d{1,3})\s*轴?\s*([＆&、,，和与及/])\s*((?:[A-Z]{1,2}|\d{1,3})(?:\s*轴?\s*[＆&、,，和与及/]\s*(?:[A-Z]{1,2}|\d{1,3}))*)\s*轴/.exec(title||'');
  if(!m||!/立面|布置|剖面|支撑|墙面|墙梁/.test(title))return [];
  const a=[m[1],...m[3].split(/\s*轴?\s*[＆&、,，和与及/]\s*/)];
  return (a.every(s=>/^[A-Z]+$/.test(s))||(!/\//.test(m[0])&&a.every(s=>/^\d+$/.test(s))))?uniq(a):[];
}
export function collectEvidence(R,parse){
 const I=R.evidenceInput;
 const out={checks:[],dimensions:[],extra:[],conflicts:new Map(),views:[],mirrors:[],warnings:[]};
 if(!I){out.warnings.push('缺少原始图元，无法独立核对。');return out;}
 const {F,titleOf,sheetOf,tableIdKeys,extraTexts}=I, allT=R._texts||F.filter(g=>g.kind==='text');
 const ss=new Map(), buckets=new Map(), marks=new Map(), seenText=new Set();
 const axes=new Map(),touched=new Set(), marksYC=new Map(),fittings=new Map();
 const getView=p=>titleOf(p);
 const scope=(v,p)=>[groupName(v),sheetOf(p),loc(v?.p)].join('|');
 const bucket=(v,p,k)=>{
   const key=scope(v,p)+'|'+k;
   if(!buckets.has(key))buckets.set(key,{k,key,view:groupName(v),title:tag(v),sh:sheetOf(p),at:v?.p,labels:[],lines:[],symbols:[],keys:new Set(),ids:new Map(),layers:new Set(),repeated:0});
   return buckets.get(key);
 };
 const mk=(k,v,n,m,len,state,body,pos,axis='',ids='')=>{
   out.checks.push({k,view:v,text:n,geo:m,metres:len==null?null:round(len)/1000,state,body,pos,axis,ids});
 };
 const evidence=(id,src,sp,p,sh,what,how='明示')=>{
   if(!id||!sp||!(sp.wPerM>0))return;
   const d={id,src,spec:sp.text,p:loc(p),sh,kg:sp.wPerM,what,how,kind:sp.kind,
     size:JSON.stringify([sp.kind,sp.dims,sp.mult||1])};
   const sig=[id,src,d.size,what,sh,how].join('|');if(touched.has(sig))return;touched.add(sig);add(ss,id,d);
 };
 for(const [id,arr] of R.specMap)for(const e of arr){
   evidence(id,e.fuzzyOf?'近似编号 '+e.fuzzyOf:e.est?'估算':'构件表或原注',e.spec,e.p,e.sheet,e.name,
     e.fuzzyOf||e.est?'借用':e.spec?.box4?'核板厚':e.spec?.note?'核写法':'明示');
 }
 const notes=[], sections=[], mirrorKeys=new Set();
 const noteRe=/未注明|均为|双片|同柱间|双面|互为.*镜像|按.*详图|除注明|同.*轴|剪力钉|栓钉|檩托|走道板|车挡|栏杆|踏步|预埋|隅撑/;
 const ptn=/^(?:[2-9]\s*[×*x]?\s*)?([A-Z]{1,7}-?\d{1,5}[a-zA-Z]?(?:-?[A-Z]?\d+F?)?|[A-Z]{2,4})(?:[（(][+-]?\d+(?:\.\d+)?[）)])?$/;
 function inline(t,src,sh){
   const z=tag(t), m=/(?:^|[\s，,、。])([A-Z]{1,6}-?\d+[a-z]?)\s*(?:[:：=]|采用|均为|截面为|规格为|\s)\s*((?:WH|BH|H[NWM]?|B|箱|口|□|\[|L|C|Z|Φ|φ|∠)\s*\d[^\s,，。；;]*)/i.exec(z);
   if(m)evidence(m[1],src,parse(m[2].replace(/^箱/,'B')),t.p,sh,z.slice(0,90));
 }
 for(const t of allT){
   const z=tag(t), p=t.p;if(!z||!p||/图框|TITLE_BLOCK/i.test(t.layer||''))continue;
   if(noteRe.test(z))notes.push(t);
   const mm=/\b([A-Z]{1,4}\d+)\s*(?:与|和|、)\s*([A-Z]{1,4}\d+).*镜像/.exec(z);
   if(mm&&mm[1]!==mm[2]&&!mirrorKeys.has(mm[1])){mirrorKeys.add(mm[1]);out.mirrors.push({id:mm[1],other:mm[2],z,p});}
   if(/^[A-Z]*\d|^\d[.、]|[:：]/.test(z)&&/[×*xXΦφ]/.test(z))inline(t,tag(getView(p))||'说明',sheetOf(p));
   if(tableIdKeys?.has(p.join(',')))continue;
   if(/^(?:[+＋]?(?:WH|BH|H[NWM]?|B|箱|口|□|L|C|XZ|Z|Φ|φ|∠)\s*\d|[0-9]{3,4}[xX*×])/.test(z)&&/[xX*×]/.test(z)){
     const sp=parse(z.replace(/^[+＋]/,'').replace(/^箱/,'B'));
     if(sp?.wPerM){const v=getView(p);sections.push({t,v,sp,sh:sheetOf(p)});if(frame.test(tag(v))&&/^(H|H2|BOX|CROSS)$/.test(sp.kind)){
         const k=Math.abs(Math.sin(t.rot||0))>.7?'钢柱':'钢梁';
         bucket(v,p,k).labels.push({t,id:z,q:1,sp});
       }}
   }
   const m=ptn.exec(z); if(!m||/^Q\d{3}|^M\d{2}$/.test(z))continue;
   const id=m[1],tb=R.specMap.get(id)?.[0],mult=composite.exec(z);
   if(!tb&&!/^(?:GZ|GGZ|GKLX?|GL|GDL|DCL|XG|ZC|SC|TL|LT|ZCHJ|AB|WLT|GQL|CQL|ZQL|ML|MZ|MJ|YC|CG|XTL|TZ)/.test(id))continue;
   const v=getView(p),view=tag(v);if(!v||exclude.test(view))continue;
   const kind=kindText(id,tb?.name||'',view);
   if(!kind||!mainTitle.test(view)||(!tb&&/^(?:LT|TL)$/.test(id)))continue;
   if(kind==='柱脚'&&!/锚栓|柱脚|预埋螺栓|地脚/.test(view))continue;
   if(kind==='钢梯'&&!/楼梯|梯段|剖面|^LT\d/i.test(view))continue;
   const sig=[id,loc(p),z].join('|');if(seenText.has(sig))continue;seenText.add(sig);
   const q=mult?+mult[1]:1, it={id,t,q,sp:tb?.spec},r=bucket(v,p,kind);
   r.labels.push(it);r.ids.set(id,(r.ids.get(id)||0)+1);add(marks,id,{...it,v});
 }
 for(const t of extraTexts||[])inline(t,'辅图 '+(t.src||''),-1);
 // 独立图形路。轴段、板轮廓、杆件线先分流。反向重复和同图层同端点叠线只留一条。
 for(const g of F){

   if(g.kind!=='pl'||!g.pts?.length)continue;
   const l=g.layer||'', P=g.pts;
   if(/隅撑|FLANGE[-_ ]?BRAC/i.test(l)&&g.closed&&P.length===3){
     const v=getView(P[0]);
     if(frame.test(tag(v))){
       const center=P.reduce((p,q)=>[p[0]+q[0]/3,p[1]+q[1]/3],[0,0]);
       const key=scope(v,center),a=marksYC.get(key)||marksYC.set(key,{v,at:new Map()}).get(key);
       a.at.set(loc(center),{p:center,L:near(P[0],P[1])});
     }
   }
   if(/栓钉|STUD|^M埋件$|^预埋件$/.test(l)&&P.length>=2){
     const k=/栓钉|STUD/.test(l)?'栓钉':'预埋件';
     const f=fittings.get(k)||fittings.set(k,new Map()).get(k);
     f.set(P.map(loc).sort().join('|'),P[0]);
   }
   if(/标注|引线|图框|DIM|修订|修改|说明|填充|螺栓|焊缝|标高|钢筋/i.test(l)&&!/埋件标注/.test(l))continue;
   const isAxis=/轴线|AXIS|GRID/i.test(l);
   const what=/埋件标注/.test(l)?'柱脚':/檩间支撑|套管/.test(l)?'套管':/拉条|SAG/i.test(l)?'拉条':/隅撑/.test(l)?'隅撑':
     /系杆|系桿|TIE[-_ ]?ROD/i.test(l)?'系杆':/支撑|BRAC/i.test(l)?'支撑':/檩条|墙梁|PURLIN|GIRT/i.test(l)?'檩条':
     /走道|走台/.test(l)?'走道板':/栏杆|扶手/.test(l)?'栏杆':/车挡|车档/.test(l)?'车挡':
     /吊车梁|车间|CRANE|GDL|DCL/i.test(l)?'吊车梁':/梯|STAIR|STRL/i.test(l)?'钢梯':
     /门柱|窗柱|门梁|窗梁/.test(l)?'门窗方管':/埋件|EMBED/i.test(l)?'预埋件':/栓钉|STUD/i.test(l)?'栓钉':
     /柱|COLU/i.test(l)?'钢柱':/梁|BEAM/i.test(l)?'钢梁':'';
   // 纯数字图层、块展开后的异名图层也可能是刚架双线。仅在刚架图名范围内比较。
   if(!what&&!isAxis&&!/^\d+$|图名|FRAME|STEEL/i.test(l))continue;
   if(what==='柱脚'&&P.length>=3){
     const v=getView(P[0]);if(/锚栓|柱脚|地脚|预埋/.test(tag(v))){
       const r=bucket(v,P[0],'柱脚'),sig=loc(P[0]);
       if(!r.keys.has(sig)){r.keys.add(sig);r.symbols.push(P[0]);r.layers.add(l);}else r.repeated++;
     }continue;
   }
   if(what==='钢柱'&&g.closed&&P.length>=4&&P.length<=16){
     const xs=P.map(p=>p[0]),ys=P.map(p=>p[1]),w=Math.max(...xs)-Math.min(...xs),h=Math.max(...ys)-Math.min(...ys);
     if(Math.min(w,h)>=120 && Math.max(w,h)<=2000 && Math.max(w,h)/Math.min(w,h)<6){
       const p=[Math.min(...xs)+w/2,Math.min(...ys)+h/2],v=getView(p);
       if(plan(tag(v))&&!/锚栓|支撑|楼承板|吊车|檩条|荷载/.test(tag(v))){
         const r=bucket(v,p,'钢柱'),sig='柱'+loc(p);if(!r.keys.has(sig)){r.keys.add(sig);r.symbols.push(p);r.layers.add(l);}
       }
     }
   }
   for(let j=0;j<P.length-(g.closed?0:1);j++){
     if(g.arcSeg?.has?.(j))continue;
     const a=P[j],b=P[(j+1)%P.length],dx=b[0]-a[0],dy=b[1]-a[1],ax=Math.abs(dx),ay=Math.abs(dy);
     if(Math.max(ax,ay)<(isAxis?3000:(!what||what==='钢柱')?2000:what==='预埋件'||what==='栓钉'?80:300))continue;
     const p=[(a[0]+b[0])/2,(a[1]+b[1])/2],v=getView(p),title=tag(v);if(!mainTitle.test(title)||exclude.test(title))continue;
     const hor=ay<=Math.max(1,.01*ax),vert=ax<=Math.max(1,.01*ay),L=Math.hypot(dx,dy);
     if(isAxis){if(hor||vert)add(axes,scope(v,p),{v:vert,x:vert?p[0]:p[1],a,b,L});continue;}
     let k=what;
     if(!what||what==='钢柱'||what==='钢梁'){
       if(frame.test(title)&&L>=2000&&(vert||ay<.25*ax))k=vert?'钢柱':'钢梁';
       else if(what==='钢柱'&&vertical.test(title)&&vert&&L>=3000)k='钢柱';
       else if(what==='钢梁'&&plan(title)&&!/支撑|吊车|檩条|柱脚|锚栓/.test(title)&&L>=800)k='钢梁';
       else if(what==='钢柱'&&/楼梯|^LT\d/.test(title)&&L>=1000)k='钢梯';
       else continue;
     }
     if(k==='支撑'){
       if(hor||vert||L<1500||Math.min(ax,ay)<.14*L||!/支撑|屋面|立面|刚架|钢架|^GJ/.test(title)) continue;
       k=vertical.test(title)||frame.test(title)?'柱间支撑':'水平支撑';
     }
     if(k==='系杆' && vertical.test(title)&&!hor)k='桁架腹杆';
     if(k==='系杆'&&L<1000)continue;
     if(k==='吊车梁'&&(!/吊车|行车|轨道/.test(title)||(!hor&&!vert)||L<2000))continue;
     if(k==='檩条'){if(!/檩条|墙面|屋面|墙梁/.test(title)||(!hor&&!vert)||L<1000)continue;k=/墙/.test(title)?'墙面檩条':'屋面檩条';}
     if(k==='拉条'||k==='套管'){if(k==='套管'&&g.closed&&P.length===4){
       const ls=P.map((a,i)=>near(a,P[(i+1)%4]));if(j!==ls.indexOf(Math.max(...ls))||Math.min(...ls)>250)continue;
     } k=/墙/.test(title+l)?'墙面拉条及套管':'屋面拉条及撑杆';}
     if(k==='钢梯'&&!/梯|^LT\d|剖面/.test(title))continue;
     if(k==='隅撑'&&L<350)continue;
     const r=bucket(v,p,k),sig=l+'|'+keyOf(a,b);
     if(r.keys.has(sig)){r.repeated++;continue;}r.keys.add(sig);r.layers.add(l);
     r.lines.push({a,b,p,l,L,hor,vert,ax,ay,closed:g.closed,blk:g.blk,n:P.length});
   }
 }
 // 尺寸来源分开保留。近邻只生成提示，不改截面。对比完整尺寸，避免等重异型被吞掉。
 for(const s of sections){
   const {t,v,sp,sh}=s;
   if(/檩条/.test(tag(v))&&sp.kind==='H'&&!/详图/.test(tag(v))){
     const k=/墙/.test(tag(v))?'墙面檩条':'屋面檩条';
     bucket(v,t.p,k).labels.push({t,id:sp.text,q:1,sp,section:true});
   }
   if(!v||(!frame.test(tag(v))&&!/详图|剖面|大样|节点|立面/.test(tag(v))))continue;
   const hit=tag(v).match(/^([A-Z]{1,6}-?\d+[a-z]?)\s*(?:构件)?(?:截面|详图|大样)/);
   if(hit&&R.specMap.has(hit[1])&&R.specMap.get(hit[1]).some(x=>x.spec?.kind===sp.kind))
     evidence(hit[1],tag(v),sp,t.p,sh,tag(t),'详图同号，核适用部位');
 }
 for(const x of R.specConflicts||[]){
   const label=allT.find(t=>t.p[0]===x.p[0]&&t.p[1]===x.p[1]);
   const close=label&&tag(label)===x.id?allT.find(t=>tag(t)===x.other&&t.p[0]>x.p[0]&&t.p[0]-x.p[0]<6*label.h&&Math.abs(t.p[1]-x.p[1])<.6*label.h):null;
   if(close&&Math.abs(Math.sin((close.rot||0)-(label.rot||0)))>.5){
     out.dimensions.push({id:x.id,src:x.where,p:loc(x.p),spec:x.other,what:'构件表 '+x.table,how:'邻字方向不同，仅供复核',why:'不把正交构件的截面分配给该编号'});continue;
   }
   evidence(x.id,x.where,parse(x.other),x.p,sheetOf(x.p),x.other);
 }
 const schedule=craneSections(allT,marks,sheetOf,parse,evidence);
 for(const [id,arr] of ss){
   const vals=uniq(arr.filter(x=>x.how!=='借用').map(x=>x.size));
   const why=vals.length>1?'同号异截面，核对楼栋、标高和部位':arr.find(x=>x.how==='借用')?'借用近似编号':arr.some(x=>x.how==='核板厚')?'四数箱形，核截面方向和板厚':'';
   if(why)out.conflicts.set(id,why+' '+uniq(arr.map(x=>x.spec)).join(' / '));
   for(const a of arr)out.dimensions.push({...a,why});
 }
 for(const n of notes){
   const text=tag(n);if(text.length>200||!/双片|同柱间|未注明.*(?:柱|梁|撑|栓钉)|镜像|隅撑|端部均|檩托板|车挡|楼梯.*踏步|走道板|栓钉.*排/.test(text))continue;
   out.dimensions.push({id:'说明',src:tag(getView(n.p)),sh:sheetOf(n.p),p:loc(n.p),what:text,how:'按原文限定范围'});
 }
 const pack=(r,q)=>{out.extra.push({view:r.view,scope:r.key,...q});};
 for(const r of buckets.values()){
   const {view,k,labels,lines,sh,ids}=r;
   const sheetKey=r.key.slice(0,r.key.lastIndexOf('|')), axn=sharedAxes(view), mult=axn.length||1;
   const aa=axes.get(sheetKey)||[];
   const axisInfo=axisSummary(aa,axn);
   const idText=[...ids].map(([z,n])=>z+'×'+n).join('、');
   let txt=labels.length||null, geo=lines.length||null, length=geo?sum(lines,a=>a.L):null,
     desc=[],canCompare=false,reason='',factor=1;
   const addLine=(q)=>desc.push(q);
   const nd=lines[0]?.p||r.symbols[0]||labels[0]?.t.p||r.at;
   if(!labels.length&&!lines.length&&!r.symbols.length)continue;
   if(isCross(k)){
     const pairs=crossPairs(lines);const paired=pairs.length*2;
     if(paired&&paired===lines.length){
       const hits=new Set();
       for(const lb of labels){
         const c=center(lb.t);let best,dd=Infinity;
         for(const pair of pairs){const d=near(c,pair.p);if(d<dd){best=pair;dd=d;}}
         if(best&&dd<=Math.max(lb.t.h*3,.32*best.L))hits.add(best);
       }
       if(hits.size===labels.length&&labels.length){txt=labels.length*2;canCompare=true;}
       addLine('独立斜线交点 '+pairs.length+' 组，编号 '+labels.length+' 处，唯一就近配对 '+hits.size+' 组。未标格禁止自动套用截面。');
     }else addLine('斜线 '+lines.length+' 条，完整交叉 '+pairs.length+' 组。单斜撑与交叉撑不能统一按两根。');
   }else if(k==='系杆'){
     const hz=lines.filter(x=>x.hor),count2=labels.filter(a=>a.q>1).length;
     const mapped=matchBars(labels,lines);
     txt=labels.length||null;canCompare=!!txt&&!!geo;
     addLine('单线按位置去重。已一对一定位 '+mapped.size+' 处，文字含倍数共 '+sum(labels,x=>x.q)+' 根。');
     if(count2&&vertical.test(view)){
       const offers=[];
       for(const [lb,q] of mapped)if(lb.q>1&&q.hor&&lb.sp?.wPerM&&!(lb.sp.mult>1)){
         const above=hz.some(h=>h.p[1]>q.p[1]+Math.max(300,lb.t.h*.5)&&Math.abs(h.p[0]-q.p[0])<.4*q.L);
         if(!above)continue;
         offers.push({id:lb.id,n:lb.q,L:q.L,p:q.p,sp:lb.sp});
       }
       pack(r,{type:'double',offers,mult,raw:count2});reason='倍数标注需核对';
       addLine('带数量前缀 '+count2+' 处。仅核对已定位且非顶排的杆件，顶排另与屋面去重。');
     }
   }else if(k==='柱脚'){
     geo=r.symbols.length||null;length=null;canCompare=true;
     addLine('图形数为去重后的引线落点，孔数和直径另按详图核。');
   }else if(k==='钢柱'&&plan(view)){
     geo=r.symbols.length||null;length=null;
     addLine('按闭合截面中心去重，双肢、嵌套框及无编号的贯通柱可能混入。柱高另对立面标高。');
   }else if((k==='钢柱'||k==='钢梁')&&frame.test(view)){
     const p=outlinePairs(lines);
     geo=p.length||null;length=p.length?sum(p,o=>o.L):null;
     addLine('长边 '+lines.length+' 条，平行轮廓候选 '+p.length+' 组，按字向分截面。分段、斜梁和上下柱须核。');
     if(geo&&txt&&geo!==txt)reason='轮廓与标注差异';
   }else if(k==='钢梁'&&plan(view)){
     const simple=lines.filter(x=>x.n===2);
     canCompare=!!geo&&simple.length===lines.length;
     addLine('共 '+simple.length+' 条单线。折线、双线或跨轴连续线须合并后对数。');
     const byId=new Map();
     for(const [lb,q] of matchBars(labels,lines))add(byId,lb.id,q);
     for(const [id,n] of ids){
       const ls=byId.get(id)||[],hit=R.specMap.get(id)?.[0];
       const unresolved=!hit?.spec||hit.fuzzyOf||hit.est||out.conflicts.has(id);
       if(!hit?.spec&&ls.length)pack(r,{type:'unknown',id,n,lines:ls});
       mk(k,view,n,ls.length||null,ls.length?sum(ls,x=>x.L):null,unresolved?'截面待核':ls.length===n?'位置已配':'配线不足',
         (hit?.spec?.text||'缺截面')+' '+(out.conflicts.get(id)||'')+'。只核对独立线段投影，未扣端头。',loc(ls[0]?.p||labels.find(x=>x.id===id)?.t.p),axisInfo,id);
     }
   }else if(k==='吊车梁'){
     const z=craneGrid(lines,aa,labels,schedule,out.conflicts);
     if(z.rails.length&&plan(view)){
       geo=z.rails.length;length=z.metres;
       const ns=z.spans.length,good=z.spans.filter(x=>x.sp?.wPerM).length;
       const note='轨道方向按长线合长选取。通长线 '+geo+' 段，与轴线交出 '+z.raw+' 段，合并 '+z.skipped+' 个近轴间隙后有 '+ns+' 跨。定位 '+z.matched+' 跨，有截面 '+good+' 跨。按轴距复算，须核伸缩缝和端头。';
       addLine(note);
       mk('吊车梁跨数',view,txt,ns,length,txt===ns&&good===ns?'跨数相符':'轴跨或截面差异',note,loc(nd),axisInfo,idText);
       for(const [id,n] of ids){
         const a=z.spans.filter(x=>x.lb?.id===id),s=a[0]?.sp;
         mk('吊车梁分跨',view,n,a.length,sum(a,x=>x.L),!s?'截面待核':n===a.length?'位置已配':'配线不足',
           (schedule.get(id)?.src||id)+' '+(s?.text||'缺截面')+'，轴线毛长。',loc(a[0]?.p),axisInfo,id);
       }
       if(ns>=2&&txt===ns&&good===ns&&Math.abs(sum(z.spans,x=>x.L)-length)<.001*length){
         pack(r,{type:'crane',title:labels[0]?.t?getView(labels[0].t.p):null,spans:z.spans.map(s=>({a:s.a,b:s.b,p:s.p,hor:s.hor,id:s.lb.id,sp:s.sp,L:s.L})),note});
       }else out.warnings.push(view+' '+note+' 无法全图替换，原有连续线需逐段核对。');
     }else addLine('复核双线和标高。');
   }else if(/檩条/.test(k)){
     const hs=labels.filter(x=>x.section),long=lines.filter(x=>x.L>=10000);
     if(hs.length) addLine('其中直接写 H 型钢 '+hs.length+' 处。');
     if(hs.length&&long.length)for(const h of steelPurlins(hs,lines)){
       pack(r,{type:'hot',...h});mk('型钢檩条',view,h.num,h.lines.length,sum(h.lines,x=>x.L),'需查重','截面按重复直注。两端短线、洞边折返和已计冷弯檩条可能重叠。',loc(h.lines[0].p),axisInfo,h.sp.text);
     }
     addLine('通长线 '+long.length+' 条。校核分区、跨度、搭接和洞口，线数不等于下料件数。');
   }else if(k==='门窗方管'){
     const shared=buckets.get(sheetKey+'|墙面檩条')?.lines||[];
     const sets=lines.concat(shared);
     const matches=matchBars(labels,sets);
     if(matches.size){
       geo=matches.size;length=sum([...matches.values()],v=>v.L);
       addLine('门窗杆件与墙檩可能共层。图形池有 '+sets.length+' 段，图形列为按方向和距离一对一定位数。核净长与墙梁重叠。');
     }
   }else if(k==='钢梯'){
     addLine('梯梁与踏步、平台边线混画。按层分组，剖面仅校核斜长，镜像关系另列。');
   }else if(k==='格构柱'){
     addLine('平面编号独立统计，双肢详图和刚架标注见下方。');
   }else if(k==='支撑桁架'){
     addLine('逐跨编号，另核弦杆、腹杆。');
   }else if(k==='桁架腹杆'){
     const n=notes.find(t=>/弦杆.*腹杆/.test(t.text)&&/腹杆\s*[:：]?\s*[ΦφØ]/.test(t.text)&&sheetOf(t.p)===sh);
     const z=tag(n).match(/腹杆\s*[:：]?\s*([ΦφØ]\s*\d+(?:\.\d+)?\s*[Xx×*]\s*\d+(?:\.\d+)?)/);
     const ref=buckets.get(sheetKey+'|支撑桁架');
     const tr=ref?.labels||[];
     const lo=tr.length?Math.min(...tr.map(t=>t.t.p[1])):0,hi=tr.length?Math.max(...tr.map(t=>t.t.p[1])):0;
     const webs=lines.filter(q=>q.L>=500&&q.p[1]<hi+2000&&q.p[1]>lo-6500);
     if(z&&parse(z[1])&&tr.length>=2&&webs.some(x=>x.vert)&&webs.some(x=>!x.vert)){
       const sp=parse(z[1]);pack(r,{type:'web',sp,lines:webs,mult,source:tag(n),ids:uniq(tr.map(x=>x.id))});
       addLine(tag(n)+'。有桁架编号的高度带内 '+webs.length+' 条腹杆候选，未补弦杆。');
     }else addLine('系杆层非水平线，未找到同图明确腹杆规格或桁架范围。');
   }else if(/拉条/.test(k)) addLine('折线按有效段，细长闭框每框取长边一次。需核双层、套管和斜拉条。');
   else addLine('图形按有效段计，复核做法及详图范围。');
   if(r.repeated)addLine('重合线或符号 '+r.repeated+' 个已去重。');
   if(mult>1)addLine('单图统计，合用 '+mult+' 轴。');
   if(k==='柱间支撑'&&[...ids.keys()].some(id=>notes.some(t=>t.text.includes('双片')&&t.text.includes(id))))addLine('有双片做法，须区分截面内双肢与两片支撑，禁止再机械翻倍。');
   if(k==='系杆'&&txt===geo&&matchBars(labels,lines).size!==geo&&!reason)reason='数量相符但位置未全配';
   const state=reason||(!txt?'缺独立标注':!geo?'缺独立图形':!canCompare?'单位或画法待核':txt!==geo?'数量差异':'数量相符');
   mk(k,view,txt,geo,length,state,desc.join('')+' 图层 '+[...r.layers].slice(0,5).join('、'),loc(nd),axisInfo,idText);
   out.views.push({k,view,sh,txt,geo,length,mult,ids:Object.fromEntries(ids),pos:loc(nd),state,title:lines[0]?getView(lines[0].p):labels[0]?getView(labels[0].t.p):null,lines,labels});
 }
 for(const a of R.baseAnchors||[]){
   const state=a.diameterConflict?'直径冲突':a.d?(a.holesDrawn?'孔数冲突':a.diameterFrom==='孔径反推'?'孔径反推':'核套数及做法'):'未定直径';
   mk('地脚锚栓',a.title,a.bases,a.holesDrawn||a.holes,null,state,
     a.id+' 平面 '+a.bases+' 处，详图每组 '+a.holes+' 孔。'+(a.d?'M'+a.d:'缺直径')+' '+(a.diameterFrom||'')+' '+(a.Lwhy||'无明确长度')+'。两列分别为柱脚处数、每组图示孔数。',
     loc(a.detailCenter||a.cap?.slice(0,2)),'引注 '+loc(a.diameterPos),a.id);
   out.dimensions.push({id:a.id,src:'柱脚详图',p:loc(a.diameterPos),what:a.Lwhy,spec:a.d?'M'+a.d:'',how:a.diameterFrom,why:state});
 }
 for(const a of R.lattice||[]){
   const lc=a.lacing, widths=a.geomWidths||[], sp=a.limbs.map(x=>x.text).join(' + ');
   const warning=a.sameLabel||a.hNote||a.nWarn||a.limbs.some(x=>x.spec?.note);
   mk('格构柱两肢',a.title,a.labelHeight,a.geomHeight,null,warning?'肢截面或数量待核':'已核下段高度',
     '两列为标高差与轮廓重叠高（mm）。'+sp+'，轮廓宽 '+widths.join('/')+'。'+(a.nFrom||'')+' 折算 '+a.n+' 根。'+(a.nWarn||'')+(a.hNote||''),
     loc(a.p),'肢距 '+a.dLimb,a.id);
   if(lc)mk('斜缀条',a.title,a.lacNEl,lc.n,lc.n*lc.gLen,a.lacNEl===lc.n?'核下料长及面数':'数量差异',
     '单面。材料表单长 '+lc.len+'，图示净段约 '+lc.gLen+'。',loc(a.p),'',a.id);
   for(const z of a.angles||[])mk('横缀条',a.title,z.nEl,a.nHoriz,null,z.nEl===a.nHoriz?'核适用面':'数量差异',z.text+' 长 '+z.len+'。',loc(a.p),'',a.id);
   const p=a.plates||[];
   if(p.length)mk('肩梁及附板',a.title,sum(p,x=>x.nEl||0),null,null,'缺独立块数','按表与零件号，剖面重复及双面设置待核。',loc(a.p),'',a.id);
 }
 for(const v of out.mirrors)mk('楼梯镜像',v.id,null,null,null,'核镜像覆盖',v.z,loc(v.p),'',v.other);
 for(const t of ['走道板','栏杆','车挡','栓钉','预埋件','隅撑','钢梯','门窗方管','地脚锚栓','柱脚垫板']){
    const re=({'走道板':/走道板|走台板/,'栏杆':/栏杆|扶手/,'车挡':/车挡|车档/,'栓钉':/栓钉|剪力钉/,'预埋件':/预埋件|埋件/,'隅撑':/隅撑/,'钢梯':/钢梯|楼梯/,'门窗方管':/门柱|窗柱|门梁|窗梁/,'地脚锚栓':/锚栓/,'柱脚垫板':/垫板.*孔|锚栓垫板/})[t];
    const u=allT.filter(x=>re.test(tag(x))&&!/图框/.test(x.layer||''));
    const g=out.views.filter(x=>x.k===t&&x.geo);
    if(u.length||g.length||t==='预埋件'||t==='柱脚垫板')mk(t,'说明与构造',u.length||null,g.length?sum(g,q=>q.geo):null,null,'按单位复核',
      '文字为相关说明处数，图形为独立符号或候选线段。'+(u.slice(0,2).map(x=>tag(x).slice(0,64)).join('。')||'未定位说明'),loc(u[0]?.p));
 }
 for(const [k,a] of fittings)mk(k,'专用图层',null,a.size,null,'详图构造待核','同形同位去重的图元，包含详图零件，不按符号数计件。',loc(a.values().next().value));
 let yc=0,frames=0;
 for(const {v,at} of marksYC.values()){
   const id=tag(v).match(/(?:GJ|RF|GJL)-?0*\d+/i)?.[0]||'';
   const norm=x=>String(x).toUpperCase().replace(/[-_ ]/g,'').replace(/^([A-Z]+)0+(\d)/,'$1$2');
   const n=Object.entries(R.frameCnt||{}).find(([k])=>norm(k)===norm(id))?.[1]||0;
   const a=[...at.values()].sort((x,y)=>x.p[0]-y.p[0]);
   let pairs=0;const used=new Set();
   for(let i=0;i<a.length;i++){
     if(used.has(i))continue;
     const tol=2.5*a[i].L;
     for(let j=i+1;j<a.length&&a[j].p[0]-a[i].p[0]<tol;j++)
       if(!used.has(j)&&near(a[i].p,a[j].p)<tol){used.add(j);pairs++;break;}
   }
   mk('隅撑',groupName(v),n||null,a.length,null,'符号与面数待核','左列为平面榀数，右列为隅撑图层三角形数，近邻成对 '+pairs+' 处。每个位置的设置面数及长度须核。',loc(a[0].p),'',id);
   if(pairs&&pairs*2===a.length&&n&&n>0){yc+=n*2*pairs;frames+=n;}
 }
 const nf=sum(Object.values(R.frameCnt||{}),v=>+v||0);
 if(yc>0&&frames===nf&&frames>0){out.yc={n:yc,frames};mk('隅撑','全图刚架',frames,yc/2,null,'候选按每处两根','左列平面榀数，右列为逐榀折算成对标志处数。假设每处两根。','','','');}
 for(const x of R.craneBracket||[]){
   mk('牛腿',x.title,x.n,null,x.L,'数量须按支座另核','详图 '+x.spec+'，已量单件长度。支座存在不代表每处必有同样的牛腿。','','',x.spec);
   out.dimensions.push({id:'牛腿',src:x.title,spec:x.spec,kg:x.wPerM,how:'按详图比例量取',what:'长 '+x.L+' mm，比例 '+x.k,why:'核构造和每处适用性'});
 }
 for(const v of R.anchorWashers||[])out.dimensions.push({id:'柱脚垫板',src:'孔径及板件注记',spec:v.text,how:'按孔径匹配',what:'外形 '+v.a+' × '+v.b+'，厚 '+v.t+' mm',why:'每组数量、垫板与底部锚板范围待核'});
 if(R.anchorWashers?.length)mk('柱脚垫板','柱脚详图',R.anchorWashers.length,null,null,'逐型核范围','文字数为不同规格数。按孔径选择，单个柱脚可能有多种垫板，不能由螺栓数直接确认。','');
 for(const x of R.stairPlates||[]){
   mk('踏步',x.name,x.nT,x.nF,x.run,'级数与跑数分核','踏面深 '+x.tdep+' mm，板厚 '+x.thk+' mm。'+x.riserWhy+'。'+x.how,'');
   out.dimensions.push({id:x.name,src:x.titles?.join('、'),spec:x.pat+' '+x.thk+' mm',how:'平面跑长和剖面标注',what:'跑长 '+x.run+'，净宽 '+x.w+'，高差 '+x.rise+' mm',why:x.patGuess||x.thkGuess||x.riseFrom==='guess'?'含花纹、厚度或高差假定，须确认':'踏面折长待核'});
 }
 for(const q of out.extra.filter(a=>a.type==='crane')){
   const p=q.spans,rails=uniq(p.map(s=>Math.round(s.p[s.hor?1:0]))),ends=new Set();
   for(const s of p)for(const v of [s.a,s.b])ends.add(Math.round(s.p[s.hor?1:0])+'|'+Math.round(v));
   const pos=loc(p[0].p);
   const tips=new Set();
   for(const s of p)for(const v of [s.a,s.b]){
     const k=Math.round(s.p[s.hor?1:0])+'|'+Math.round(v);if(tips.has(k))tips.delete(k);else tips.add(k);
   }
   mk('车挡',q.view,allT.filter(t=>/车挡|车档/.test(tag(t))).length||null,tips.size,null,'端点与图集待核','图形为连续区间两端的外露端点数。文字为相关说明处数。运行限位及单件重需核。',pos);
   mk('走道栏杆',q.view,null,rails.length,sum(p,s=>s.L),'缺独立栏杆线','图形为相邻轨道排数及有效合长。走道两侧和边柱的设栏范围待核。',pos);
   mk('牛腿',q.view,R.craneBracket?.length||null,ends.size,null,'详图与支座分核','去重后为潜在支座数，逐处核对柱肩、牛腿和已有节点抵扣。',pos);
   for(const [k,v] of [['走道板',R.craneWalk?.plate],['走道边梁及收边',R.craneWalk?.edge],['走道边梁及收边',R.craneWalk?.angle]]){
     mk(k,q.view,v?1:null,rails.length,sum(p,s=>s.L),'按轨道范围待核','构造 '+(v?.text||'缺')+'。图形列为轨道排数及分跨合长，仅校核范围，共用走道、断带、板宽和边梁另核。',pos);
     if(v)out.dimensions.push({id:k,src:'吊车节点',spec:v.text,kg:v.wPerM,how:'节点直注',what:v.why||'沿有效走道复核',why:'安装范围待核'});
   }
 }
 for(const t of sections)if(t.sp.box4){
   const b=t.sp.dims;
   for(const [id,arr] of R.specMap){
     const x=arr[0]?.spec?.dims;if(!x?.tf||!arr[0].spec.box4||x.h!==b.b||x.b!==b.h||x.tw!==b.tw||x.tf!==b.tf)continue;
     out.dimensions.push({id,src:tag(t.v)||'图中',sh:t.sh,p:loc(t.t.p),spec:tag(t.t),how:'宽高顺序相反，仅交叉核对',what:'表中 '+arr[0].spec.text,why:'无同号引注，核翼缘方向和腹板净宽。'});
   }
 }
 for(const x of R.frameParts||[])if(x.text){
   out.dimensions.push({id:x.frame||x.id||'刚架',src:x.title?.text||x.title||'刚架立面',spec:x.text,p:loc(x.p),sh:x.sheet,kg:x.spec?.wPerM,what:(x.vert?'柱':'梁')+'，深度 '+(x.depth||'?')+' mm，单长 '+x.len+' mm，比例 '+(x.scale||1)+'。',how:'立面直注，与轮廓对照',why:x.weak?'匹配较弱，核部位':x.spec?.note||''});
 }
 for(const a of R.lattice||[]){
   a.limbs.forEach((v,i)=>out.dimensions.push({id:a.id,src:a.title,sh:a.sheet,p:loc(a.limbLocations?.[i]),spec:v.text,kg:v.spec.wPerM,how:'第 '+(i+1)+' 肢',why:a.hNote||a.nWarn||'',what:'标高差 '+a.labelHeight+'，实测轮廓 '+a.geomHeight+'，轮廓宽 '+a.geomWidths[i]+' mm。'}));
 }
 if(I.lostArcs)out.warnings.push('快照缺 '+I.lostArcs+' 条多段线的弧段索引，弧形部位用原 DWG 核实。');
 return out;
}
function center(t){
 const z=tag(t), h=t.h||250, r=t.rot||0, w=.45*z.length*h*(t.xs||.7);
 return [t.p[0]+w*Math.cos(r)-.5*h*Math.sin(r),t.p[1]+w*Math.sin(r)+.5*h*Math.cos(r)];
}
function cluster(v,tol){
 const a=[];for(const x of v.sort((x,y)=>x-y))if(!a.length||x-a.at(-1)>tol)a.push(x);return a;
}
function axisSummary(a,names){
 const s=names.length?[names.join('、')+'轴']:[];
 for(const v of [true,false]){
   const b=cluster(a.filter(x=>x.v===v).map(x=>x.x),30);
   if(b.length)s.push((v?'X':'Y')+' '+b.length+' 条 '+round(b[0])+'~'+round(b.at(-1)));
 }
 return s.join(' / ');
}
function matchBars(labels,lines){
 const scores=[],hits=new Map(),used=new Set();
 const box=binLines(lines);
 for(const lb of labels){
   const t=lb.t,c=center(t),h=t.h||300,rot=t.rot||0;
   for(const q of box(c,Math.min(8000,3*h))){
     const ux=(q.b[0]-q.a[0])/q.L,uy=(q.b[1]-q.a[1])/q.L;
     if(Math.abs(ux*Math.sin(rot)-uy*Math.cos(rot))>.18)continue;
     const x=c[0]-q.a[0],y=c[1]-q.a[1],t0=x*ux+y*uy,off=Math.abs(x*uy-y*ux);
     if(off>2.3*h||t0<-.1*h||t0>q.L+.1*h)continue;
     scores.push({lb,q,score:off/h+.35*Math.abs(t0/q.L-.5)});
   }
 }
 for(const s of scores.sort((a,b)=>a.score-b.score)){
   if(hits.has(s.lb)||used.has(s.q))continue;hits.set(s.lb,s.q);used.add(s.q);
 }
 return hits;
}
function binLines(lines){
 const bin=x=>Math.floor(x/10000),idx=new Map(),rest=[];
 for(const q of lines){
   const l=bin(Math.min(q.a[0],q.b[0])),r=bin(Math.max(q.a[0],q.b[0])),b=bin(Math.min(q.a[1],q.b[1])),t=bin(Math.max(q.a[1],q.b[1]));
   if((r-l+1)*(t-b+1)>256||!Number.isSafeInteger(l)||!Number.isSafeInteger(b)){rest.push(q);continue;}
   for(let x=l;x<=r;x++)for(let y=b;y<=t;y++)add(idx,x+','+y,q);
 }
 return (p,d)=>{const a=new Set(rest);if(!p.every(Number.isFinite)||p.some(x=>Math.abs(x)>1e15))return a;
   for(let x=bin(p[0]-d);x<=bin(p[0]+d);x++)for(let y=bin(p[1]-d);y<=bin(p[1]+d);y++)for(const q of idx.get(x+','+y)||[])a.add(q);return a;};
}
function crossPairs(lines){
 const box=binLines(lines),used=new Set(),a=[];
 for(const q of lines){
   if(used.has(q))continue;let best=null;
   for(const s of box(q.p,Math.min(5000,q.L*.25))){
     if(used.has(s)||q.l!==s.l||q===s||Math.abs(q.L-s.L)>.3*q.L)continue;
     const rx=q.b[0]-q.a[0],ry=q.b[1]-q.a[1],sx=s.b[0]-s.a[0],sy=s.b[1]-s.a[1];
     const den=rx*sy-ry*sx;if(Math.abs(den)<.2*q.L*s.L||rx*ry*sx*sy>=0)continue;
     const x=s.a[0]-q.a[0],y=s.a[1]-q.a[1],t=(x*sy-y*sx)/den,u=(x*ry-y*rx)/den;
     const score=Math.abs(t-.5)+Math.abs(u-.5);
     if(score<.35&&(!best||score<best.score))best={s,score,p:[q.a[0]+rx*t,q.a[1]+ry*t],L:q.L};
   }
   if(best){used.add(best.s);used.add(q);a.push(best);}
 }
 return a;
}
function outlinePairs(lines){
 // 先合并同一翼缘两条边，再取两组有共同起止投影的外边。孤边不凑数。
 const used=new Set(),a=[],box=binLines(lines);
 for(const q of lines){
   if(used.has(q))continue;
   const ux=(q.b[0]-q.a[0])/q.L,uy=(q.b[1]-q.a[1])/q.L, o=[];
   for(const s of box(q.p,2000)){
     if(s.l!==q.l||used.has(s)||Math.abs(q.L-s.L)>.15*q.L)continue;
     const x=s.p[0]-q.p[0],y=s.p[1]-q.p[1],off=Math.abs(x*uy-y*ux);
     if(Math.abs(x*ux+y*uy)>.08*q.L||off>1800||Math.abs((s.b[0]-s.a[0])*uy-(s.b[1]-s.a[1])*ux)>.08*s.L)continue;
     o.push({s,off});
   }
   const mate=o.filter(v=>v.off>=100).sort((a,b)=>a.off-b.off)[0];
   if(!mate)continue;
   for(const v of o)if(v.off<65||near(v.s.p,mate.s.p)<65)used.add(v.s);
   a.push({L:(q.L+mate.s.L)/2,w:mate.off,p:q.p});
 }
 return a;
}
function steelPurlins(labels,lines){
 const by=new Map(),out=[];
 for(const l of labels)add(by,l.sp.text,l);
 for(const g of by.values()){
   const m=matchBars(g,lines.filter(q=>q.L>=10000));
   // 通长排上必须有多次相同截面直注。两条线间距接近时只保留就近候选。
   const found=[];
   for(const l of new Set(m.values())){
     const n=g.filter(x=>{
       const p=x.t.p,off=l.hor?Math.abs(p[1]-l.p[1]):Math.abs(p[0]-l.p[0]);
       return off<=1.3*x.t.h&&Math.abs((l.hor?p[0]-l.p[0]:p[1]-l.p[1]))<=.5*l.L;
     }).length;
     if(n>=3)found.push({l,n,d:sum(g,x=>Math.min(2,Math.abs((l.hor?x.t.p[1]-l.p[1]:x.t.p[0]-l.p[0]))/x.t.h))});
   }
   const chosen=[];for(const q of found.sort((a,b)=>a.d-b.d))if(!chosen.some(t=>t.hor===q.l.hor&&near(t.p,q.l.p)<1.5*g[0].t.h))chosen.push(q.l);
   if(chosen.length){
     // 两排通长型钢同端的短边须有同截面、同方向直注，并与两排端点同时吻合。
     const links=[];
     for(const [lb,q] of matchBars(g,lines.filter(q=>q.L<10000))){
       if(chosen.filter(x=>x.hor!==q.hor&&[x.a,x.b].some(p=>Math.min(near(p,q.a),near(p,q.b))<50)).length<2)continue;
       if(Math.abs(Math.sin((lb.t.rot||0)-(q.hor?0:Math.PI/2)))<.12)links.push(q);
     }
     out.push({lines:chosen.concat(links),sp:g[0].sp,num:g.length});
   }
 }
 return out;
}

// 同一构件表行里首个编号写全，其余只写后缀。仅当完整号在布置图出现、同排确有吊车梁和 H 截面时采用。
export function craneIds(text){
 const a=String(text||'').trim().replace(/\s/g,'').split(/[/／、,，]/);
 const m=/^((?:GDL|DCL|DL)-?\d+)([A-Z]+\d+[A-Za-z]*)$/.exec(a[0]);
 if(!m||a.some((x,i)=>i&&!/^(?:(?:GDL|DCL|DL)-?\d+)?[A-Z]+\d+[A-Za-z]*$/.test(x)))return [];
 return uniq(a.map(x=>/^(?:GDL|DCL|DL)-?\d+[A-Z]/.test(x)?x:m[1]+x));
}
function craneSections(allT,marks,sheetOf,parse,evidence){
 const d=new Map();
 for(const t of allT){
   const ids=craneIds(tag(t)).filter(k=>marks.has(k));if(!ids.length)continue;
   const h=t.h||300,sh=sheetOf(t.p);
   const row=allT.filter(x=>x.p[0]>t.p[0]&&x.p[0]-t.p[0]<50*h&&Math.abs(x.p[1]-t.p[1])<.52*h&&sheetOf(x.p)===sh);
   if(!row.some(x=>/^吊车梁$/.test(tag(x))))continue;
   const sp=row.filter(x=>/^(?:WH|BH|H)\d/i.test(tag(x))).map(x=>parse(tag(x))).filter(x=>x&&/^H2?$/.test(x.kind));
   if(sp.length!==1)continue;
   for(const id of ids){
     evidence(id,'吊车梁构件表',sp[0],t.p,sh,tag(t),ids.length>1?'同格合写，按完整前缀展开':'明示');
     d.set(id,{sp:sp[0],src:tag(t),p:t.p});
   }
 }
 return d;
}
// 两路各自独立。通长线的方向按合长判定，正交短连线不分跨。细分轴只列待核候选。
function craneGrid(lines,axes,labels,sections,conflicts){
 const long=lines.filter(x=>x.L>=10000);
 const hor=sum(long,x=>x.hor?x.L:0)>=sum(long,x=>x.vert?x.L:0);
 const rails=long.filter(x=>hor?x.hor:x.vert),cuts=axes.filter(x=>x.v===hor);
 const i=hor?0:1,j=1-i,spans=[];let skipped=0,raw=0;
 for(const r of rails){
   const l=Math.min(r.a[i],r.b[i]),h=Math.max(r.a[i],r.b[i]),v=r.p[j];
   const q=cuts.filter(x=>x.x>=l-500&&x.x<=h+500&&Math.min(x.a[j],x.b[j])<=v+500&&Math.max(x.a[j],x.b[j])>=v-500);
   const z=cluster(q.map(x=>x.x),70);
   if(z.length<2)continue;
   if(Math.abs(z[0]-l)<500)z[0]=l;
   if(Math.abs(z.at(-1)-h)<500)z[z.length-1]=h;
   const sizes=z.slice(1).map((x,u)=>x-z[u]).sort((a,b)=>a-b);
   const gap=Math.min(1800,.2*sizes[Math.floor(sizes.length/2)]);
   const joints=[[]];
   z.forEach((x,u)=>{if(u&&x-z[u-1]>gap)joints.push([]);joints.at(-1).push(x);});
   raw+=sizes.length;skipped+=z.length-joints.length;
   const ys=joints.map((a,u)=>u===0?a[0]:u===joints.length-1?a.at(-1):sum(a,x=>x)/a.length);
   for(let k=1;k<ys.length;k++){
     const a=ys[k-1],b=ys[k],p=hor?[(a+b)/2,v]:[v,(a+b)/2];
     spans.push({p,a,b,L:b-a,v,hor,r});
   }
 }
 const offers=[];
 for(const lb of labels){
   const coord=center(lb.t)[i],off=lb.t.p[j];
   for(const s of spans){
     const x=Math.abs(coord-s.p[i]),y=Math.abs(off-s.v),h=lb.t.h||300;
     if(x<=.48*s.L&&y<3*h)offers.push({s,lb,d:x/s.L+y/(3*h)});
   }
 }
 const taken=new Set();
 for(const {s,lb} of offers.sort((a,b)=>a.d-b.d)){
   if(s.lb||taken.has(lb))continue;
   s.lb=lb;taken.add(lb);
   if(!conflicts.has(lb.id))s.sp=sections.get(lb.id)?.sp||lb.sp;
 }
 return {spans,rails,skipped,raw,matched:taken.size,metres:sum(rails,x=>x.L)};
}

