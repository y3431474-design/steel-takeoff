const normFrame=s=>String(s||'').toUpperCase().replace(/[-－_\s]/g,'').replace(/^([A-Z]+)0+(\d)/,'$1$2');
// 同一规格行可能同时包含多条字母轴，每条又有若干榀。只转移同一个实体的主柱份数。
// 不修改分析结果对象，避免重新构建、修改规则后再次扣减。分段时仅下段可承接柱脚。
export function moveColumn(R,source,target,add,n){
  if(!source.columnSlots){
    source.columnSlots=[];
    for(const f of source.frameMembers||[]){
      const id=normFrame(f.frame), count=f.n||1, axes=[];
      for(const [key,ids] of R.frameAtAxis||[])if(ids.size===1&&ids.has(id))
        axes.push(key.split('|').at(-1));
      const known=axes.length<=count&&new Set(axes).size===axes.length;
      for(let j=0;j<count;j++)source.columnSlots.push({f,axis:known?axes[j]??null:null});
    }
  }
  const h=add.host;
  const ax=/^\d+$/.test(String(add.grid))?String(add.grid):add.axis==null?null:String(add.axis);
  let hits=source.columnSlots.filter(x=>x.f.vert && x.f.grid===h.grid &&
    (!h.point||x.f.p===h.point||x.f.p?.every((v,i)=>v===h.point[i]))&&
    (!ax||!x.axis||x.axis===ax));
  // 轴泡缺失时仍保留已读出的轴，不让同榀未知副本遮掉明确匹配。
  if(ax&&hits.some(x=>x.axis===ax))hits=hits.filter(x=>x.axis===ax);
  if(hits.length<n||new Set(hits.map(x=>x.f)).size!==1||
    (hits.length>n&&hits.some(x=>x.axis)))return;
  const moved=hits.slice(0,n);
  source.columnSlots=source.columnSlots.filter(x=>!moved.includes(x));
  for(const x of moved)(target.columnSlots??=[]).push({...x,axis:x.axis||ax});
}
// 重量均为 kg。明细永远保留。每个详图引用只能消耗它所对应构件的预估额度。
// 不拿另一榀的余额填本榀的不足。没有位置或图纸对应关系时保留估量，给出待核重量。
export function reconcile(R,rows,raw,categoryOf) {
  const num=s=>String(s||'').toUpperCase().replace(/[-－_\s]/g,'').replace(/^([A-Z]+)0+(\d)/,'$1$2');
  const log=[], credit=new Map(), slots=[], totals={}, fidAxes=new Map();
  for(const [key,ids] of R.frameAtAxis||[]) if(ids.size===1){
    const id=[...ids][0];
    if(!fidAxes.has(id))fidAxes.set(id,new Set());
    fidAxes.get(id).add(key.split('|').at(-1));
  }
  const ends=f=>{
    if(!f?.geom?.length)return [];
    const ps=f.geom.flatMap(g=>[[g[0],g[1]],[g[2],g[3]]]).sort((a,b)=>a[+f.vert]-b[+f.vert]);
    return [ps[0],ps.at(-1)];
  };
  const keyOf=r=>r.key||r.id;
  for(const r of rows){
    if(!r.inc || !(r.n>0))continue;
    const item=raw(r);
    if(!(item?.kg>0))continue;
    // 必须与网站真实汇总类别相同。刚架图上也画有雨篷和钢梯，不能用其余额核销主梁。
    const category=categoryOf(r), expected=item.cat==='柱节点板'?'钢柱':item.cat==='吊车梁附件'?'吊车梁':'钢梁';
    const members=category===expected?(r.frameMembers||[]):[], defs=[];
    if(r.columnSlots && category==='钢柱' && expected==='钢柱'){
      for(const {f,axis} of r.columnSlots)defs.push({f,id:num(f.frame),axis,ends:ends(f)});
    } else for(const f of members){
      const id=num(f.frame), n=f.n||1, axes=[...(fidAxes.get(id)||[])];
      const labels=axes.length<=n?[...axes,...Array(n-axes.length).fill(null)]:Array(n).fill(null);
      const removed=new Set(f.usedAxes||[]);
      for(const axis of labels) if(!removed.has(axis))defs.push({f,id,axis,ends:ends(f)});
    }
    // 数量被编辑或榀数分解失效，不伪造部位分配。
    if(defs.length!==r.n)defs.length=0;
    for(const d of defs.length?defs:[{}]) {
      const budget=item.kg/(defs.length||1);
      slots.push({...d,r,category,budget,left:budget});
    }
  }
  const colSlots=slots.filter(x=>x.category==='钢柱'&&x.f?.vert&&x.ends.length);
  const lower=[];
  for(const s of slots)if(s.category==='钢柱'&&s.r.lowerPoints?.length===s.r.n&&s.r.n>0){
    // 同一平面行按实际柱数划分预算，未知轴号的份额留在原行。
    const list=s.r.lowerPoints,original=s.budget;
    if(s.f||list.some(u=>!u))continue;
    s.budget=s.left=original/list.length;
    for(const [i,u]of list.entries()){
      const z=i===0?s:{...s};
      if(i)lower.push(z);
      z.bottom=u;z.axis=u.axis;
    }
  }
  slots.push(...lower);
  const feet=colSlots.filter(x=>!x.r.upperOnly&&!colSlots.some(y=>y!==x&&x.id===y.id&&x.axis===y.axis&&
    x.f.sheet===y.f.sheet && Math.abs(x.f.gx-y.f.gx)<800*x.f.scale && y.ends[0][1]<x.ends[0][1]-100*x.f.scale));
  const dist=(x,p)=>Math.min(...x.ends.map(q=>Math.hypot(p[0]-q[0],p[1]-q[1])))/x.f.scale;
  // 同一柱脚图与同一刚架立面做一维平移配准。基准只从图上取，至少三处独立的共同轴或柱距。
  const footPoints=[...new Set(rows.filter(r=>r.inc&&r.footDet).flatMap(r=>r.footDet.locations||[]))];
  const transforms=new Map();
  function align(u,x){
    const f=x.f,k=f.scale,ref=[u.plan,x.id,f.sheet,k].join('|');
    if(transforms.has(ref))return transforms.get(ref);
    const same=footPoints.filter(y=>y.plan===u.plan&&y.frame===x.id&&Number.isFinite(y.cross));
    const cols=[...new Set(feet.filter(y=>y.id===x.id&&y.f.sheet===f.sheet&&y.f.scale===k)
      .map(y=>y.f.gx/k).filter(Number.isFinite))];
    const refs=new Map();
    for(const q of same)if(q.gridAt!=null)for(const [v,a] of f.sectionAxes||[]){
      if(q.grid===v)refs.set(v,a/k-q.gridAt);
    }
    const median=a=>a.slice().sort((a,b)=>a-b)[Math.floor(a.length/2)];
    let res=null;
    if(refs.size>=3){
      const offs=[...refs.values()], m=median(offs);
      if(offs.filter(v=>Math.abs(v-m)<350).length>=Math.max(3,0.7*offs.length))
        res={m,byGrid:true,why:'同名轴配准'};
    }else if(!f.sectionAxes?.length && cols.length>=4){
      // 立面未画轴泡。比较完整的连续柱列，拒绝短列、等跨错位或并列的最佳解。
      const points=[...new Set(same.map(y=>y.cross))].sort((a,b)=>a-b);
      const trials=[];
      for(const c of cols)for(const p of points){
        const off=c-p, matches=[],seen=new Set();
        for(const a of cols){
          const b=points.reduce((best,q)=>Math.abs(q+off-a)<Math.abs(best+off-a)?q:best,points[0]);
          if(!seen.has(b)&&Math.abs(b+off-a)<=1100){seen.add(b);matches.push(a-b);}
        }
        if(matches.length>=Math.max(4,0.8*cols.length))trials.push({n:matches.length,m:median(matches)});
      }
      trials.sort((a,b)=>b.n-a.n);
      const win=trials[0];
      if(win&&!trials.some(z=>z.n===win.n&&Math.abs(z.m-win.m)>1800))
        res={m:win.m,byGrid:false,why:'多跨柱列配准'};
    }
    transforms.set(ref,res);
    return res;
  }
  function locate(u){
    const plan=slots.filter(z=>z.bottom&&u.grid&&u.axis&&u.axis===z.bottom.axis&&
      (u.building||'')===(z.bottom.building||'')&&z.bottom.grid===u.grid);
    if(plan.length===1&&plan[0].bottom.part)return {pool:plan,why:'平面下段同轴，排除仅存上段。'};
    const pool=feet.filter(x=>x.id===u.frame && (!u.axis||!x.axis||x.axis===u.axis) &&
      (x.f.title?.bldg||'')===(u.building||''));
    if(u.axis && pool.some(x=>x.axis===u.axis)){
      for(let j=pool.length-1;j>=0;j--)if(!pool[j].axis)pool.splice(j,1);
    }
    const matches=[];
    if(Number.isFinite(u.cross)&&u.frame)for(const x of pool){
      const tr=align(u,x);if(!tr)continue;
      const pos=tr.byGrid&&u.gridAt!=null?u.gridAt:u.cross;
      const err=Math.abs(x.f.gx/x.f.scale-pos-tr.m);
      if(err<=(tr.byGrid?(u.gridAt==null?2600:1300):1350))matches.push({x,err,tr});
    }
    matches.sort((a,b)=>a.err-b.err);
    const z=matches[0];
    if(z&&(matches.length===1||matches[1].err>z.err+800))
      return {pool:[z.x],why:z.tr.why+'，投影差 '+Math.round(z.err)+' mm。'};
    // 保留原图上明确的同轴唯一落点。只要立面有足够共同轴，排除明显错离主轴的近邻附加柱。
    const named=pool.filter(x=>x.f.grid===u.grid&&u.grid&&u.axis&&u.axis===x.axis&&
      (!Number.isFinite(u.cross)||!align(u,x)||matches.some(m=>m.x===x)));
    if(!named.length&&plan.length===1)return {pool:plan,why:'底层平面与柱脚轴号一致。'};
    return {pool:named,why:'同榀同轴唯一柱底。'};
  }
  const picked=new Map(),occupied=new Map();
  // 房中房、楼层柱只画在柱平面上，没有刚架可配。哪一两种编号的柱脚个数加起来，正好等于平面上从柱底起的柱数，又多半配不到刚架柱上，这些柱脚就是它们的：
  // 柱脚板已逐块计了，柱子按比例估的那份里要扣掉柱脚部分，不能两边都算；也不能扣到凑巧同轴的刚架柱头上。凑不出整数的照旧。
  const footKey=(u,id)=>(u.building||'')+'|'+id.replace(/柱脚板件.*$/,''), planPool=new Map();
  {
    const by=new Map();
    for(const r of rows)if(r.inc&&r.footDet&&!r.allIndex)for(const u of r.footDet.locations||[]){const k=footKey(u,r.id);if(!by.has(k))by.set(k,new Set());by.get(k).add(u);}
    const plain=slots.filter(z=>z.bottom&&!z.bottom.part&&!z.r.corCol), bOf=z=>z.bottom.building||z.r.bldg||'';
    for(const b of new Set(plain.map(bOf))){
      const pool=plain.filter(z=>bOf(z)===b), c=[...by].filter(([k])=>k.split('|')[0]===b&&by.get(k).size<=pool.length)
        .filter(([,v])=>[...v].filter(u=>locate(u).pool.length!==1).length>=0.5*v.size).map(([k,v])=>[k,v.size]);
      const one=c.filter(([,n])=>n===pool.length); let hit=one.length===1?[one[0][0]]:null;
      if(!one.length){const two=[];for(let i=0;i<c.length;i++)for(let j=i+1;j<c.length;j++)if(c[i][1]+c[j][1]===pool.length)two.push([c[i][0],c[j][0]]);if(two.length===1)hit=two[0];}
      for(const k of hit||[])planPool.set(k,pool);
    }
  }
  const planFeet=new Set(rows.filter(r=>r.inc&&r.footDet).flatMap(r=>(r.footDet.locations||[]).filter(u=>planPool.has(footKey(u,r.id)))));
  for(const u of footPoints){
    if(planFeet.has(u))continue;
    const z=locate(u);if(z.pool.length!==1)continue;
    const x=z.pool[0],last=occupied.get(x);
    if(last && last!==u){
      picked.delete(last);occupied.set(x,false);
    }else if(last!==false){picked.set(u,z);occupied.set(x,u);}
  }
  const uncertain=[], taken=new Set(),pending=[],review=[];
  let settlePending=false;
  function post(kind,detail,where,kg,targets,why,provisional=false){
    // 暂抵不先占确定部位的余额；每份依据只入账一次，严禁负数及跨类别冲抵。
    if(provisional&&!settlePending){pending.push([kind,detail,where,kg,targets,why,true]);return;}
    const T=totals[kind]??={total:0,cut:0,open:0,provisional:0};
    T.total+=kg;
    // 牛腿、肩梁已按立面量的吊车柱：比例只含端板和拼接加劲板，本来就不含柱脚板件，柱脚不从里面扣
    if(kind==='柱脚'&&targets.length&&targets.every(x=>x.r.corCol)){
      log.push([kind,detail,where,kg,0,kg,'','柱脚单独计量，该柱比例不含柱脚。'+why]);return;
    }
    const candidates=[...new Set(targets)].filter(x=>x.category===(kind==='节点钢梁'||kind==='屋面梁小板'?'钢梁':kind==='雨篷梁节点'?'雨棚梁':'钢柱'));
    if(!Number.isFinite(kg)||kg<0)throw new Error('节点重量无效，已停止核销：'+detail);
    if(!candidates.length)T.open+=kg;
    const cap=candidates.reduce((s,x)=>s+x.left,0), debit=Math.min(cap,kg);
    T.cut+=debit; if(provisional)T.provisional+=debit;
    const keys=[];
    for(const x of candidates){
      const cut=cap>0?Math.min(x.left,debit*x.left/cap):0;
      x.left-=cut;
      const rec=credit.get(x.r)||{cut:0,kinds:new Set()};
      rec.cut+=cut;rec.kinds.add(kind+(provisional?'（暂抵）':''));credit.set(x.r,rec);
      if(cut>0)keys.push(keyOf(x.r)+(x.axis?'@'+x.axis:'')+' '+cut.toFixed(3));
    }
    if(!candidates.length||provisional||kg-debit>0.001){
      review.push([kind,detail,where,!candidates.length?'未定位':provisional?'候选暂抵':'本位超额',
        candidates.length,provisional?debit:0,!candidates.length?kg:0,kg-debit,why]);
    }
    log.push([kind,detail,where,kg,debit,kg-debit,keys.join(' / ').slice(0,30000)+(keys.join(' / ').length>30000?' …详见比例余额':''),
      (!candidates.length?'未定位，原估保留，可能重复。':provisional?'候选范围暂抵，未确认为逐点实量。':kg>debit+0.001?'本位估量不足，超额实量保留。':'已按位置冲抵。')+why]);
  }
  const material=r=>r.spec.wPerM*r.len/1000;
  for(const r of rows){
    if(!r.inc||!r.spec||!(r.n>0)||!(material(r)>0))continue;
    const v=material(r), why=r.st==='q'?'含推算，需核对。':'';
    // 檩托板、隅撑连接板：每榀刚架梁上都有，按各梁余下的比例额度分摊。檩托板先扣檩条自己的比例，这里只扣剩下的
    if(r.roofBit){
      const kg=Math.min(v*r.n,r.bitLeft??v*r.n);
      if(kg>0)post('屋面梁小板',r.id,'全部刚架梁',kg,slots.filter(x=>x.category==='钢梁'&&x.f&&!x.f.vert),'沿屋面梁均匀布置，不分榀。',true);
      continue;
    }
    // 悬挑雨篷梁、柱上的拉杆连接板：详图只给每组多重，哪根梁柱上有按拉杆根数，不逐点对
    if(r.bitTo==='canopy'){post('雨篷梁节点',r.id,'带拉杆的雨篷梁',v*r.n,slots.filter(x=>x.category==='雨棚梁'),'按拉杆根数，不分是哪一根。',true);continue;}
    if(r.bitTo==='col'){post('节点钢柱',r.id,'挂雨篷拉杆的柱',v*r.n,slots.filter(x=>x.category==='钢柱'&&x.f?.vert),'按拉杆根数，不分是哪一根。',true);continue;}
    if(r.footDet){
      const loc=r.footDet.locations||[];
      if(loc.length!==r.n){post('柱脚',r.id,'数量未能分解',v*r.n,[],why);continue;}
      for(const u of loc){
        const match=picked.get(u), cand=match?.pool||[];
        const where=[u.frame,u.axis,u.grid,u.p].join(' ');
        if(cand.length===1){
          taken.add(cand[0]);
          post('柱脚',r.id,where,v,cand,why+match.why);
        } else {
          const reason=!u.frame?'刚架号缺失或同轴多榀':!u.axis?'数字轴缺失或跨图冲突':
            !u.grid?'字母轴缺失或附加轴未配对':feet.some(x=>x.id===u.frame&&x.f.grid===u.grid)?
            '同名柱底与轴号、投影或另一柱脚冲突':'立面无同名柱底或仅剩上段';
          uncertain.push({id:r.id,u,where,v,why:why+reason+'。'});
        }
      }
    }
    if(r.brk && r.supports){
      if(r.supports.reduce((s,u)=>s+u.n,0)!==r.n){post('牛腿',r.id,'数量未能分解',v*r.n,[],why);continue;}
      for(const {b,n} of r.supports){
        const id=num(b.frame);
        // 参照榀柱的几何仍是母图坐标。仅在母榀、目标榀、支座和复制份数同时一致时承认。
        const pool=colSlots.filter(x=>x.id===id&&(x.f.sheet===b.sheet||
          (b.fromBase&&x.f.fromBase&&num(x.f.fromBase)===num(b.fromBase)))&&
          Math.abs(x.f.gx-b.face)<1200*b.k && x.ends[0][1]<=b.y+100*b.k && x.ends[1][1]>=b.y-100*b.k);
        const exact=pool.length===n;
        post('牛腿',r.id,[id,b.side,Math.round(b.face),b.y,'×'+n].join(' '),v*n,pool.length===n?pool:[],
          why+(exact?(b.fromBase?'母榀引用、':'')+'牛腿支座面和高度与柱身相交。'+(pool.every(x=>x.r.craneCol)?'':'原柱按普通柱比例，未调高系数。'):'支座与柱份数冲突，保留核查。'),!exact);
      }
    } else if(r.key==='CRANE|bracket' && r.seats?.length===r.n){
      const late=[];
      for(const u of r.seats){
        const name=['轨道'+u.rail,u.frame,u.axis,u.grid,u.p].join(' ');
        const pool=colSlots.filter(x=>x.r.craneCol&&(x.f.title?.bldg||'')===u.building&&
          (!u.frame||x.id===u.frame)&&(!u.grid||x.f.grid===u.grid)&&(!u.axis||!x.axis||x.axis===u.axis));
        let same=pool.filter(x=>x.axis===u.axis&&u.axis&&u.grid&&u.frame);
        let ordinary=false;
        if(!same.length&&u.grid&&u.frame&&u.axis){
          // 轨道端点可能落在未标吊车柱的刚架上。不能提高比例；仅限主轴泡与柱身几何双重吻合。
          const host=colSlots.filter(x=>x.id===u.frame&&x.axis===u.axis&&x.f.grid===u.grid&&
            (x.f.title?.bldg||'')===u.building&&x.f.sectionAxes?.some(([g,a])=>g===u.grid&&Math.abs(x.f.gx-a)<900*x.f.scale));
          if(host.length===1){same=host;ordinary=true;}
        }
        const point=same.length&&same.every(x=>x.f.sheet===same[0].f.sheet&&
          Math.abs(x.f.gx-same[0].f.gx)<900*x.f.scale);
        if(point)post('牛腿',r.id,name,v,same,'主图轨道端点对应唯一柱位，'+
          (same.length>1?'同柱多段共用额度，':ordinary?'同轴唯一普通柱，未调高比例，':'')+'单件与数量仍按详图推算。');
        else late.push({u,name,pool});
      }
      for(const {u,name,pool}of late)post('牛腿',r.id,name,v,pool,u.gap?'轨道断带端点缺轴号。':'轨道支点未唯一对应吊车柱。',true);
    } else if(r.key==='CRANE|bracket'){
      post('牛腿',r.id,'按轨道支座总数推算',v*r.n,colSlots.filter(x=>x.r.craneCol),
        '详图按支座总数估，缺少支座与柱的逐点对应，仅在吊车柱中暂抵。',true);
    }
    if(r.nodeDet){
      const loc=(r.nodeDet.locations||[]).filter(o=>!r.nodeDet.usesQ || !!o.uncertain===!!r.allIndex);
      if(loc.reduce((s,o)=>s+o.copies,0)!==r.n){post('节点'+r.nodeCat,r.id,'数量未能分解',v*r.n,[],why);continue;}
      for(const u of loc){
        // 每个索引独立按同榀同类构件最近的端点入账。邻接两段的端点共同承担该节点。
        const near=slots.filter(x=>x.id===u.frame&&x.category===r.nodeCat&&x.f.sheet===u.sheet&&x.ends.length)
          .map(x=>({x,d:dist(x,u.p)})).sort((a,b)=>a.d-b.d);
        const best=near[0], targets=[];
        if(best && best.d<=Math.max(5000,10*u.r/best.x.f.scale)){
          const end=best.x.ends.slice().sort((a,b)=>Math.hypot(a[0]-u.p[0],a[1]-u.p[1])-Math.hypot(b[0]-u.p[0],b[1]-u.p[1]))[0];
          for(const {x} of near)if(dist(x,end)<=1200)targets.push(x);
        }
        // 柱顶托住连续梁的跨中时，梁端可能相距一整跨。引线末端、柱端、梁身三者必须同时吻合。
        let proof='';
        if(!targets.length&&u.tip&&r.nodeCat==='钢梁'){
          const poles=colSlots.filter(x=>x.id===u.frame&&x.f.sheet===u.sheet&&
            dist(x,u.tip)<=Math.max(1800,3*u.r/x.f.scale));
          const hit=new Map();
          for(const pole of poles){
            const top=pole.ends.at(-1);
            if(Math.hypot(u.tip[0]-top[0],u.tip[1]-top[1])>Math.max(1800*pole.f.scale,3*u.r))continue;
            for(const {x} of near){
              if(x.f.vert||x.f.brace||x.f.scale!==pole.f.scale||x.f.outside)continue;
              for(const [a,b,c,d]of x.f.geom){
                const X=c-a,Y=d-b,L=Math.hypot(X,Y);
                // 长度条件施加于整根梁。折线中跨柱顶的短直段也可构成连续梁的一部分。
                if(!(x.r.len>=1800)||L<1||Math.abs(Y)>0.45*L)continue;
                const m=((top[0]-a)*X+(top[1]-b)*Y)/(L*L);
                const e=Math.hypot(top[0]-a-m*X,top[1]-b-m*Y)/x.f.scale;
                if(m<0||m>1||e>950)continue;
                if(!hit.has(x.f))hit.set(x.f,new Set());
                hit.get(x.f).add(x);
              }
            }
          }
          if(hit.size===1){
            const batch=[...[...hit.values()][0]];
            if(batch.length===u.copies){
              targets.push(...batch);
              proof='沿索引引线至 '+u.tip.join(',')+'，同榀柱顶与唯一连续梁相交。';
            }
          }
        }
        const coarse=!targets.length;
        post('节点'+r.nodeCat,r.id,[u.frame,u.p,'×'+u.copies].join(' '),v*u.copies,
          coarse?near.map(e=>e.x):targets,why+(coarse?'端点不明，限同榀同类暂抵。':proof||'索引中心按最近端点定位，未追引线。'),coarse);
      }
    }
  }
  // 位置不足时只能给出暂估。优先保护有明确归属的柱底，未知位置不得借用已命中的柱底。
  // 先处理能缩小到轴或榀的项。保留候选范围和暂抵量供复核，不把超额结转给另一榀。
  const possible=({u})=>{
    if(!u.frame&&!u.axis&&!u.grid)return [];
    const candidates=feet.filter(x=>!taken.has(x) && (!u.frame || x.id===u.frame) &&
      (u.building||'')===(x.f.title?.bldg||'')&&
      (!u.axis || !x.axis || x.axis===u.axis) && (!u.grid || !x.f.grid || u.grid===x.f.grid));
    const onAxis=candidates.filter(x=>u.axis && u.axis===x.axis);
    if(onAxis.length||candidates.length)return onAxis.length?onAxis:candidates;
    // 同轴明确的平面下段优先。仅字母轴相同只能作同单体同轴的候选，不跨轴分摊。
    const plans=slots.filter(z=>z.bottom&&u.grid&&z.bottom.grid===u.grid&&!taken.has(z)&&
      (u.building||'')===(z.bottom.building||'')&&(!u.axis||!z.axis||u.axis===z.axis));
    return plans;
  };
  for(const z of uncertain)z.pool=possible(z);
  for(const z of uncertain){const p=planPool.get(footKey(z.u,z.id));if(p){z.pool=p;z.why+=`柱脚个数和柱平面上从柱底起的 ${p.length} 根柱正好相等。`;}}
  for(const {id,where,v,why,pool} of uncertain.sort((a,b)=>a.pool.length-b.pool.length)){
    post('柱脚',id,where,v,pool,why+(pool.length?'限同范围未配对柱底。':'无剩余匹配，未跨轴划扣。'),true);
  }
  settlePending=true;
  for(const args of pending.sort((a,b)=>a[4].length-b[4].length))post(...args);
  const budgets=new Map();
  for(const s of slots){
    const a=budgets.get(s.r)||[s.category,keyOf(s.r),s.r.id,0,0,0,'',''];
    a[3]+=s.budget;a[4]+=s.budget-s.left;a[5]+=s.left;
    a[6]=s.category==='吊车梁'?'加劲肋等，未见可唯一对应本梁的同类板件清单':'仅余量参与比例估算';
    a[7]=s.r.remark||'';budgets.set(s.r,a);
  }
  const billed=log.reduce((a,r)=>a+r[4],0),applied=slots.reduce((a,x)=>a+x.budget-x.left,0);
  if(!Number.isFinite(billed+applied)||Math.abs(billed-applied)>0.001||
    slots.some(x=>x.left< -0.00001||x.left>x.budget+0.00001))
    throw new Error('节点抵扣和比例余额不一致，已停止核销');
  return {log,credit,totals,review,budgets:[...budgets.values()]};
}
