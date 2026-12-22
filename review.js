import { sharedAxes } from './evidence.js';
const sum=(a,f)=>a.reduce((s,x)=>s+f(x),0);
const valid=r=>!!r.spec&&Number.isFinite(r.spec.wPerM)&&r.spec.wPerM>=0&&r.n>0&&Number.isFinite(r.n)&&Number.isFinite(r.len)&&r.len>0;
const group=(map,k,v)=>(map.get(k)||map.set(k,[]).get(k)).push(v);
// 轴号合用优先于“同图”推断。凡已按榀、平台、轴号扩过的行都不可重乘。
export function expandAxes(rows,R){
 const titles=R.titles||[],hit=new Map();
 for(const r of rows){
   const a=sharedAxes(r.grp),k=a.length;
   if(/^EVAL\|LACE\|/.test(r.key))continue;
   if(k<2||r.axMul||r.viewMul||r.platMul||r._m||r.frame||r.st==='dup'||r.st==='info'||!r.n)continue;
   if(!r.pieces?.length&&!r.evalItem&&!/^(L|I|U|S|ADD)\|/.test(r.key))continue; // S、ADD：立面里直接写截面的梁、柱旁加的 T/H，图名写“B/E轴”也是两根轴线各一份
   const suffix=r.grp.replace(/^.*?轴(?=[^轴]*$)/,'');
   const overlap=titles.some(t=>t!==r.grp&&a.some(v=>t===v+'轴'+suffix));
   r.axMul=k;r.n*=k;
   for(const key of ['colEnds','beamEnds'])if(r[key])r[key]*=k;
   hit.set(r.grp,k);
   r.remark=(r.remark||'')+' 图名并列 '+a.join('、')+' 轴，按 '+k+' 处计。';
   if(overlap){r.axisConflict=true;r.remark+='存在同轴单独视图，请先逐轴排重。';}
 }
 return hit;
}
function makeCandidate(rows,e,id,cat,spec,len,n,why,p,key){
 if(!n||!spec||!(len>0))return;
 const k='EV70|'+[e.type,e.scope,key,id,len].join('|');
 if(rows.some(r=>r.key===k))return;
 rows.push({key:k,grp:e.view,id,cat,catFix:cat,sumFix:cat,spec,specText:spec.text,len,n,mat:'',inc:false,st:'q',pend:true,
   evalItem:{what:id+' × '+n,why,how:spec.text+'，单长或合计长度 '+len+' mm',group:cat+' · '+e.view+' · '+e.typeName},
   remark:why,pieces:[],pts:p?[p]:[],colEnds:0,beamEnds:0,reviewOnly:true});
}
export function addMeasuredOptions(rows,E,R){
 for(const e of E.extra||[]){
   if(e.type==='unknown'){
     if(rows.some(r=>r.id===e.id&&r.grp===e.view&&(r.inc||r.evalItem)))continue;
     const by=new Map();
     for(const l of e.lines)addLine(by,l);
     function addLine(m,l){group(m,Math.round(l.L),l);}
     for(const [L,a]of by){
       const why='编号 '+e.n+' 处，已定位 '+e.lines.length+' 条，但没有可用截面。先在清单中填规格，再核对净长并单独确认。';
       rows.push({key:'UNK|'+e.scope+'|'+e.id+'|'+L,grp:e.view,id:e.id,spec:null,specText:'',n:a.length,len:L,cat:'钢梁',sumFix:'钢梁',st:'q',inc:false,pend:true,
        mat:'',pieces:a.map(q=>({p0:q.a,p1:q.b})),pts:[],colEnds:0,beamEnds:0,remark:why,
        evalItem:{what:e.id+' × '+a.length,group:e.id+' / 缺截面 / '+e.view,why,how:'独立配线，投影长 '+L+' mm。'}});
     }
   }else if(e.type==='double'){
     // 仅为“原清单未用的画线”补候选。若同坐标已有单根，扣去已有根数。上排和不明归属不补。
     const seen=new Set(),g=new Map();
     for(const a of e.offers){
       const sig=a.p.map(Math.round).join('/');if(seen.has(sig))continue;seen.add(sig);
       const matches=rows.filter(r=>r.grp===e.view&&r.pieces?.some(p=>p.p0&&p.p1&&
         Math.hypot((p.p0[0]+p.p1[0])/2-a.p[0],(p.p0[1]+p.p1[1])/2-a.p[1])<Math.min(500,a.L*.15)));
       if(matches.some(r=>(r.inc||r.evalItem)&&(r.id!==a.id||r.viewMul||r.platMul)))continue;
       if(matches.some(r=>r.st==='dup'&&!r.key.startsWith('I|')))continue;
       const prior=sum(matches.filter(r=>r.inc||r.evalItem),r=>r.n/r.pieces.length);
       const n=a.n*e.mult-prior;
       if(n>0&&Number.isInteger(n))group(g,[a.id,Math.round(a.L),a.sp.text].join('|'),{...a,n});
     }
     for(const [key,list] of g){
       const a=list[0];makeCandidate(rows,{...e,typeName:'带数量前缀'},a.id+'（数量前缀差量）','系杆',a.sp,Math.round(a.L),sum(list,x=>x.n),
         '同图 '+list.length+' 处非顶排水平线有数量前缀，按 '+e.mult+' 轴扣除已占位置。须核同标高是否另画。',a.p,key);
     }
   }else if(e.type==='web'){
     if(rows.some(r=>r.grp===e.view&&(r.inc||r.evalItem)&&(/桁架|腹杆/.test(r.id+(r.cat||''))||r.specText===e.sp.text)))continue;
     const L=Math.round(sum(e.lines,q=>q.L));
     makeCandidate(rows,{...e,typeName:'腹杆'},e.ids.join('、')+' 腹杆（合长）','桁架支撑',e.sp,L,e.mult,
       e.source+'。系杆层桁架高度带内 '+e.lines.length+' 条竖线及斜线，按合长计。须核端竖杆和节点扣减。弦杆未补。',e.lines[0].p,'web');
   }else if(e.type==='hot'){
     if(rows.some(r=>r.grp===e.view&&(r.inc||r.evalItem)&&r.spec?.kind==='H'&&Math.abs(r.spec.wPerM-e.sp.wPerM)<.1))continue;
     // 同排已有分区量时不并入，避免冷弯檩条与型钢同时计价。
     const portions=[];
     let unsure=false;
     for(const r of rows){
       if(r.grp!==e.view||!(r.inc||r.evalItem)||!r.pieces?.length)continue;
       const picked=r.pieces.filter(p=>p.p0&&p.p1&&e.lines.some(q=>{
         const i=q.hor?1:0,j=1-i;
         return Math.abs(p.p0[i]-q.p[i])<20&&Math.abs(p.p1[i]-q.p[i])<20&&Math.max(Math.abs(p.p0[j]-q.p[j]),Math.abs(p.p1[j]-q.p[j]))<=q.L/2+100;
       }));
       if(!picked.length)continue;
       if(!picked.every(p=>p.zone&&p.bays>0)||!['Z','C'].includes(r.spec?.kind)||sum(r.pieces,q=>q.bays)!==r.n){unsure=true;break;}
       portions.push({r,picked,n:sum(picked,q=>q.bays)});
     }
     if(unsure)continue;
     // 同线有多次 H 型钢直注时，不让分区推断的冷弯檩条与直注叠加。
     const replaced=sum(portions,x=>x.r.spec.wPerM*x.r.len*x.n/1000);
     for(const {r,picked,n} of portions){
       r.n-=n;r.pieces=r.pieces.filter(p=>!picked.includes(p));
       r.remark+=' 已剔除同排有型钢直注的 '+n+' 跨，待核是否确为型钢檩条。';
       if(!r.n){r.inc=false;r.st='dup';delete r.evalItem;}
     }
     for(const [i,q] of e.lines.entries())makeCandidate(rows,{...e,typeName:'型钢直注'},'型钢檩条（直注）',/墙/.test(e.view)?'墙面檩条':'屋面檩条',e.sp,Math.round(q.L),1,
       '同一截面直注 '+e.num+' 处，通长排及同端短边候选 '+e.lines.length+' 条。同批冷弯分区重合量 '+replaced.toFixed(2)+' kg 已移出，核端部、洞口及折返。',q.p,i);
   }
 }
 // 缀条估算晚于轴号扩展。按有效主材长度重算，避免把合用立面的份数漏掉。
 for(const r of rows)if(r.key.startsWith('EVAL|LACE|')){
   const id=r.key.slice('EVAL|LACE|'.length),xs=rows.filter(q=>q.id===id&&q.spec?.lace&&q.inc&&q.len>0&&q.st!=='dup');
   const n=sum(xs,q=>q.n),L=sum(xs,q=>q.n*q.len);
   if(n){r.n=n;r.len=Math.round(L*2.5/n);r.remark='主材 '+n+' 根，合长 '+(L/1000).toFixed(2)+' m，斜缀条按双面各 1.25 倍估，须核实际面数。';r.evalItem={what:id+' 缀条（'+n+' 根主材）',why:'组合规格中无缀条数量。',how:'主材合长 '+(L/1000).toFixed(2)+' m，按双面各 1.25 倍估，需核详图。'};}
 }
 for(const r of rows)if(r.key.startsWith('EVAL|YC|')&&E.yc){
   const old=r.n;r.grp='屋面隅撑（刚架三角标志）';r.n=E.yc.n;
   r.remark='按 '+E.yc.frames+' 榀折算 '+r.n/2+' 对三角标志，暂按每处两根。原檩条端部估法为 '+old+' 根。请核图例、设置面数及单长。';
   r.evalItem={...r.evalItem,why:r.remark,how:'按构件表 '+r.specText+' ，沿用估算单长 '+r.len+' mm。只保留一套估法。'};
 }
 for(const m of E.mirrors||[]){
   const prefix=new RegExp('^'+m.id+'(?![A-Za-z0-9])'),other=new RegExp('^'+m.other+'(?![A-Za-z0-9])');
   if(rows.some(r=>other.test(r.grp)&&(r.inc||r.evalItem))||R.titles?.some(t=>other.test(t)&&/层|平面/.test(t)))continue;
   for(const r of [...rows]){
     if(!prefix.test(r.grp)||!r.inc||!valid(r)||!/^TL\d|梯梁|踏步|花纹/.test(r.id)||r._m||r.viewMul||r.platMul||r.axMul||r.st==='dup'||/镜像|对称|×[2-9]处/.test(r.remark||''))continue;
     makeCandidate(rows,{type:'mirror',typeName:'镜像',view:m.z,scope:m.other},r.id+' 镜像 '+m.other,/踏步|花纹/.test(r.id)?'室内钢梯-花纹钢板':'室内钢梯',r.spec,r.len,r.n,
       m.z+'。仅复制已读出的同层构件，须核是否已有总跑数。',m.p,r.key);
   }
 }
}
export function applyReview(rows,E,R,category){
 const byLat=new Map((R.lattice||[]).map(l=>[l.id,l]));
 const idsByTitle=new Map();
 for(const r of rows)if(r.inc&&r.spec&&r.len>0&&/平面|布置/.test(r.grp))group(idsByTitle,r.id,r);
 const heights=new Set(rows.filter(r=>r.key.startsWith('EVAL|COLH|')&&r.evalItem).map(r=>r.id));
 const noLen=new Set(rows.filter(r=>r.key.startsWith("EVAL|NOLEN|")).map(r=>r.id));
 const keys=new Map();
 for(const r of rows){
   const n=(keys.get(r.key)||0)+1;keys.set(r.key,n);
   if(n>1)r.key+='|row'+n;
   if(r.st==='dup'||r.st==='info')continue;
   if(r.st==='x'&&noLen.has(r.id)&&!(r.len>0)){
     r.inc=false;r.st='dup';delete r.evalItem;
     r.remark='同号缺长度已统一列入需要你评估，原标注仅定位。';continue;
   }
   if((r.st==='x'&&heights.has(r.id)&&/平面|布置/.test(r.grp))||(/节点|大样/.test(r.grp)&&!(r.len>0)&&idsByTitle.has(r.id))){
     r.inc=false;r.st='dup';delete r.evalItem;r.remark+=' 同号已有分层或布置行，仅供追溯，避免再次补量。';continue;
   }
   if(/节点|大样|示意图/.test(r.grp)&&/^(SC|XG|ZC)\d/.test(r.id)&&idsByTitle.has(r.id)&&!r.frame){
     r.inc=false;r.st='dup';delete r.evalItem;r.remark='同编号已在布置图计量，节点处只作构造参考。';continue;
   }
   const a=r.key.split('|'),lat=a[0]==='LAT'?byLat.get(a[1]):null;
   let why=E.conflicts.get(r.id)||'';
   if(r.axisConflict)why='同轴另有单独视图，须核重复。';
   if(lat){
     if(a[2]==='limb'&&(lat.sameLabel||lat.limbs.some(q=>q.spec?.note)||lat.hNote||lat.nWarn))why='双肢柱有借用截面、缺前缀、标高或根数疑点。';
     if(a[2]==='plc')why='块数来自零件号，尚未逐块核完剖面和双面构造。';
     if(a[2]==='lace'&&lat.lacing&&(lat.lacNEl!==lat.lacing?.n||Math.abs(lat.lacing.len-lat.lacing.gLen)>.05*lat.lacing.len))why='缀条编号数或下料单长与图示净段不一致。';
     if(a[2]==='ang'&&!lat.angles.some(q=>String(q.no)===a[3]&&q.nEl===lat.nHoriz))why='角钢数量与横杆条数不符。';
   }
   if((r.spec?.descConflict||r.spec?.box4||r.spec?.est||r.tb?.est||r.tb?.fuzzyOf||r.spec?.note||r.spec?.lattice||r.tbd||r._craneEst||r.guardFill)&&!why)why=r.spec?.note||'含推断的截面或构造。';
   if(!why&&/推算|推断|估算|按系数|常用规格|暂按|近似|取平均|按.*倍估|按.*估搭接|图中无搭接|经验值|请核对后确认/.test(r.remark||''))why='依据含假定或经验系数。';
   if(r.st==='x'&&r.n>0&&r.spec&&!r.evalItem&&!r.leadMiss&&!r.detail&&!idsByTitle.has(r.id))why='没有可靠长度，请核数量并填写。';
   if((r.viewMul||r.platMul||r._m)&&/推|参照|按.*位置|轴号圈|同图|等同|对称|反向/.test(r.remark||''))why=why||'视图复用范围待确认。';
   if(r.key.startsWith('L|')&&/^(GDL|DCL|DL)-?\d/.test(r.id)&&(r.len>36000||r.len<1000))why='异常长线或短段，须逐跨核实。';
   if(!r.evalItem&&!r.inc&&r.st!=='x'&&!(r.tbd&&valid(r)))continue;
   if(!r.evalItem&&r.st!=='q'&&!why)continue;
   if(!r.evalItem){
     const label=category(r)||r.cat||'其他',what=r.id+' '+(r.specText||'')+' × '+r.n;
     r.evalItem={what,why:why||'计算使用推算值。',how:r.remark||'详见明细',group:r.len>0?label+' / '+(why||'推算') :undefined};
   }else if(why)r.evalItem={...r.evalItem,why:r.evalItem.why+' '+why};
   r.st='q';r.pend=true;r.inc=false;
 }
}
export function reviewGroups(rows,calc){
 const m=new Map();
 for(const r of rows)if(r.evalItem&&r.st!=='dup'&&r.st!=='info'){
   const k=r.evalItem.group;
   group(m,k?'G|'+k:'R|'+r.key,r);
 }
 const out=[];
 for(const [key,rs] of m){
   const w=r=>calc(r).W||0,off=rs.filter(r=>!r.inc),one=rs[0],e=one.evalItem;
   const info={key,rs,w:sum(rs,w),pending:sum(off,w),off:off.length,can:rs.some(valid)};
   info.r=rs.length===1?one:{key,inc:!off.length,group:true,evalItem:{what:e.group+'（'+rs.length+' 行）',why:e.gwhy||e.why,how:e.ghow||e.how}};
   out.push(info);
 }
 return out.sort((a,b)=>b.w-a.w);
}
export function ruleOptions(rows,raw,cat){
 const groups=new Map();
 for(const r of rows){
   if(!r.inc||(!valid(r)&&!r.colBase))continue;
   for(const p of raw(r)){
     const label=cat(p,r),id=[label,p.name,p.ratio?'比例':p.stud?'个数':'构造'].join(' / ');
     if(!groups.has(id))groups.set(id,{id,label,name:p.name,lines:[],kg:0,count:0,qty:p.stud||p.bolt});
     const o=groups.get(id),kg=p.stud?0:p.bolt?p.kg:p.kg*p.q;
     o.kg+=kg;o.count+=p.count||p.q||0;o.lines.push({r,p,kg});
   }
 }
 for(const o of groups.values()){
   o.signature=JSON.stringify(o.lines.map(({r,p,kg})=>[r.key,r.specText,r.n,r.len,p.rule,p.q,p.count,p.L,p.W,p.t,p.m2,kg]));
 }
 return [...groups.values()].sort((a,b)=>b.kg-a.kg);
}
export { valid as approvable };
// 旧行已有完整的逐跨结果时只做核对。整图、逐跨、同名唯一而且截面齐全才替换长线，旧行转参考，所有新行待确认。
export function installCrane(rows,E,R){
 const grids=E.extra.filter(q=>q.type==='crane');
 for(const e of grids){
   if(grids.filter(q=>q.view===e.view).length!==1)continue;
   const byId=new Set(e.spans.map(s=>s.id));
   const prior=rows.filter(q=>q.grp===e.view&&q.inc&&q.len>0&&q.st!=='dup'&&(/^(?:GDL|DCL|DL)-?\d/.test(q.id)||/吊车梁/.test(q.tb?.name||'')));
   if(prior.some(r=>!byId.has(r.id)))continue;
   const ct=sum(prior,q=>q.n),max=Math.max(...e.spans.map(q=>q.L));
   if(ct>=e.spans.length||prior.length&&!prior.some(q=>q.len>1.5*max))continue;
   for(const r of prior){
     r.st='dup';r.inc=false;delete r.evalItem;
     r.remark='同视图逐跨复算，原连续线只供追溯。';
   }
   for(const r of rows)if(r.inc&&byId.has(r.id)&&/未归属|构件表/.test(r.grp)&&r.len<.25*max){
     r.st='dup';r.inc=false;delete r.evalItem;r.remark='未归属短段，布置图同编号已逐跨列候选。';
   }
   const groups=new Map();
   for(const s of e.spans)group(groups,[s.id,s.sp.text,Math.round(s.L)].join('|'),s);
   for(const [key,a] of groups){
     const x=a[0],N=a.length,L=Math.round(x.L);
     const pieces=a.map(q=>({title:e.title,a:q.a,b:q.b,len:q.L,p0:q.hor?[q.a,q.p[1]]:[q.p[0],q.a],p1:q.hor?[q.b,q.p[1]]:[q.p[0],q.b],id:q.id,run:{u:q.hor?[1,0]:[0,1]}}));
     rows.push({key:'GRID|'+e.scope+'|'+key,grp:e.view,id:x.id,spec:x.sp,specText:x.sp.text,cat:'吊车梁',sumFix:'吊车梁',n:N,len:L,mat:R.specMap.get(x.id)?.[0]?.mat||'',
       colEnds:0,beamEnds:0,inc:true,st:'q',pend:true,remark:e.note+' 未扣端头，以轴线计。',pieces,pts:a.map(q=>q.p),
       evalItem:{what:x.id+' '+L+' mm × '+N,why:e.note,how:x.sp.text+' 仍须确认支座、净长与材质。',group:'吊车梁逐跨 / '+e.view+' / '+x.id}});
   }
 }
}

// 每一类已计／候选行均登记证据覆盖。单位不同或缺一条路时不做数值通过判定。
export function coverageByClass(rows,E,standard,sumCat,calc,opts){
 const map=new Map(),add=(k)=>{if(!map.has(k))map.set(k,{k,direct:0,waiting:0,confirmed:0,options:0,accepted:0,missing:0});return map.get(k);};
 for(const r of rows){
   if(r.st==='info'||r.st==='dup'||(!r.inc&&!r.evalItem))continue;
   const o=add(standard(sumCat(r))),w=calc(r).W;
   if(!valid(r)||!Number.isFinite(w)){o.missing++;continue;}
   o[r.inc?(r.st==='q'?'confirmed':'direct'):'waiting']+=w;
 }
 for(const p of opts)add(standard(p.label))[p.inc?'accepted':'options']+=p.kg;
 if(E.checks.some(r=>r.k==='预埋件'&&(r.text||r.geo)))add('预埋件');
 const aliases={'钢柱':['钢柱','格构柱两肢','格构柱','肩梁及附板','斜缀条','横缀条','牛腿'],'屋面檩条':['屋面檩条','型钢檩条'],'钢梁':['钢梁'],'吊车梁':['吊车梁跨数','吊车梁分跨'],
   '支撑':['水平支撑','柱间支撑','支撑桁架','桁架腹杆'],'系杆':['系杆'],'拉条及折件':['墙面拉条及套管','屋面拉条及撑杆'],
   '钢梯及踏板':['钢梯','楼梯镜像','踏步'],'锚栓垫板':['柱脚垫板'],'钢梯栏杆':['栏杆'],'走道栏杆':['走道栏杆','栏杆'],
   '方管':['门窗方管'],'吊车走道板':['走道板'],'走道边梁及收边':['走道边梁及收边'],'地脚锚栓':['柱脚','地脚锚栓']};
 for(const o of map.values()){
   const set=new Set(aliases[o.k]||[o.k]),q=E.checks.filter(r=>set.has(r.k));
   o.labels=q.filter(r=>r.text!=null).length;o.geometry=q.filter(r=>r.geo!=null).length;
   o.match=q.filter(r=>r.text!=null&&r.geo!=null).length;
   o.warn=q.filter(r=>!/^(数量相符|位置已配|跨数相符|已核下段高度)$/.test(r.state)).length;
   o.state=!o.labels&&!o.geometry?'缺独立图文证据':!o.labels?'缺文字依据':!o.geometry?'缺独立图形':!o.match?'缺同范围双证据':o.warn||o.missing?'有差异或单位待核':'已核所列数量或位置';
 }
 return [...map.values()].sort((a,b)=>b.direct+b.waiting+b.confirmed-a.direct-a.waiting-a.confirmed);
}


// 数量相同也要看投影合长。清单可能有接头、端头或投影修正，只报差值，不替换下料长。
export function checkLengths(E,rows){
 for(const q of E.checks){
   if(!q.orig70)q.orig70={state:q.state,body:q.body};
   const {state,body}=q.orig70;
   q.state=state;q.body=body;
   if(!q.geo||!(q.metres>0)||!q.ids||!/平面|布置|立面/.test(q.view))continue;
   if(!['系杆','柱间支撑','水平支撑','钢梁'].includes(q.k))continue;
   if(q.k==='钢梁'&&q.ids.includes('×'))continue;
   const ids=new Set(q.ids.split('、').map(x=>x.split('×')[0]));
   const validRows=rows.filter(r=>r.grp===q.view&&ids.has(r.id)&&/^(L|UNK)\|/.test(r.key)&&!['dup','info'].includes(r.st)&&r.n>0&&r.len>0&&(r.inc||r.evalItem));
   if(!validRows.length)continue;
   const unit=r=>r.n/(r.axMul||1)/(r.viewMul||1)/(r.platMul||1);
   const count=sum(validRows,unit);
   if(count!==q.geo)continue;
   const L=sum(validRows,r=>unit(r)*r.len)/1000,dx=L-q.metres;
   q.body+=' 同范围清单行（含待评，按单视图）合长 '+L.toFixed(3)+' m，减图形投影 '+dx.toFixed(3)+' m。';
   if(Math.abs(dx)>Math.max(.002*count,.001*q.metres)){
     if(['数量相符','位置已配'].includes(state))q.state='同数但长度差异';
     q.body+=' 超过每根 2 mm 与合长千分之一两者较大值，核端头、净长、延轴或重叠。';
   }
 }
}

// v71：证据够的主体直接计入（编号、截面、根数、长度都来自图上），只把真正靠推算的留在“需要你评估”。
// 冲突照样提示（写进备注最前面），但不再因为“别的图同号截面不同”就整批挂起。
const GUESS=/推算值|推断|暂按|建议值|经验|按.*倍估|估算|按系数|常用规格|近似|取平均|没找到|没写.*按/;
export function autoInclude(rows){
 const out=[];
 for(const r of rows){
  if(r.inc||!r.evalItem||r.st!=='q'||!(r.n>0)||!r.spec)continue;
  const a=r.key.split('|'),k=a[0],why=r.evalItem.why||'',rem=r.remark||'';
  let ok=false;
  if(k==='GRID'&&r.len>0)ok=true;                                   // 吊车梁：布置图逐跨定位、编号配上截面
  else if(k==='L'&&/^异常长线/.test(why)&&r.len>36000&&/^(GDL|DCL|DL)-?\d/.test(r.id))ok=true; // 吊车梁按通长线画、量出全长
  else if(k==='LAT'&&a[2]==='limb'&&r.len>0)ok=true;                // 格构柱主肢：立面画出、截面写明（疑点照提示）
  else if(k==='F'&&r.len>0&&/量长度/.test(rem)&&!GUESS.test(rem.replace(/计算使用推算值/,'')))ok=true; // 刚架立面按截面文字旁双线轮廓量长
  else if((k==='BA'||k==='BAP'||k==='AW')&&a[1]!=='0'&&!/按同图|最多的|默认/.test(rem))ok=true; // 锚栓：详图读到直径、孔数×柱脚个数
  else if(/^(同号异截面|四数箱形)/.test(why)&&!/推算|推断|假定|估|借用/.test(why)&&r.len>0&&!GUESS.test(rem)&&!r.tbd&&!r._craneEst&&!r.guardFill&&!r.spec?.est&&!r.tb?.fuzzyOf)ok=true; // 图上画了、就地写了截面，只是别处同号截面不同
  if(!ok)continue;
  r.inc=true;r.st='ok';r.pend=false;r.autoWhy=why;delete r.evalItem;
  r.remark='【直接计入，请留意：'+why.trim()+'】'+rem;
  out.push(r);
 }
 return out;
}
