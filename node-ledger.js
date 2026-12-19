// 金额均为 kg。明细永远保留。每个详图引用只能消耗它所对应构件的预估额度。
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
    for(const f of members){
      const id=num(f.frame), n=f.n||1, axes=[...(fidAxes.get(id)||[])];
      const labels=axes.length===n?axes:Array(n).fill(null);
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
  const feet=colSlots.filter(x=>!colSlots.some(y=>y!==x&&x.id===y.id&&x.axis===y.axis&&
    x.f.sheet===y.f.sheet && Math.abs(x.f.gx-y.f.gx)<800*x.f.scale && y.ends[0][1]<x.ends[0][1]-100*x.f.scale));
  const dist=(x,p)=>Math.min(...x.ends.map(q=>Math.hypot(p[0]-q[0],p[1]-q[1])))/x.f.scale;
  const uncertain=[], taken=new Set();
  function post(kind,detail,where,kg,targets,why,provisional=false){
    const T=totals[kind]??={total:0,cut:0,open:0,provisional:0};
    T.total+=kg;
    const candidates=[...new Set(targets)];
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
    log.push([kind,detail,where,kg,debit,kg-debit,keys.join(' / ').slice(0,30000)+(keys.join(' / ').length>30000?' …详见比例余额':''),
      (!candidates.length?'未定位，原估保留，可能重复。':provisional?'候选范围暂抵，未确认为逐点实量。':kg>debit+0.001?'本位估量不足，超额实量保留。':'已按位置冲抵。')+why]);
  }
  const material=r=>r.spec.wPerM*r.len/1000;
  for(const r of rows){
    if(!r.inc||!r.spec||!(r.n>0)||!(material(r)>0))continue;
    const v=material(r), why=r.st==='q'?'含推算，需核对。':'';
    if(r.footDet){
      const loc=r.footDet.locations||[];
      if(loc.length!==r.n){post('柱脚',r.id,'数量未能分解',v*r.n,[],why);continue;}
      for(const u of loc){
        const cand=u.axis&&u.frame&&u.grid?feet.filter(x=>x.id===u.frame&&x.axis===u.axis&&x.f.grid===u.grid):[];
        const where=[u.frame,u.axis,u.grid,u.p].join(' ');
        if(cand.length===1){
          taken.add(cand[0]);
          post('柱脚',r.id,where,v,cand,why);
        } else uncertain.push({id:r.id,u,where,v,why});
      }
    }
    if(r.brk && r.supports){
      if(r.supports.reduce((s,u)=>s+u.n,0)!==r.n){post('牛腿',r.id,'数量未能分解',v*r.n,[],why);continue;}
      for(const {b,n} of r.supports){
        const id=num(b.frame);
        const pool=colSlots.filter(x=>x.id===id&&x.f.sheet===b.sheet&&
          Math.abs(x.f.gx-b.face)<1200*b.k && x.ends[0][1]<=b.y+100*b.k && x.ends[1][1]>=b.y-100*b.k);
        const exact=pool.length===n && pool.every(x=>x.r.craneCol);
        post('牛腿',r.id,[id,b.side,Math.round(b.face),b.y,'×'+n].join(' '),v*n,pool.length===n?pool:[],
          why+(exact?'':'柱段有牛腿实测，未标记为吊车柱，暂抵同柱既有节点比例。'),!exact);
      }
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
        const coarse=!targets.length;
        post('节点'+r.nodeCat,r.id,[u.frame,u.p,'×'+u.copies].join(' '),v*u.copies,
          coarse?near.map(e=>e.x):targets,why+(coarse?'端点不明，限同榀同类暂抵。':'索引中心按最近端点定位，未追引线。'),coarse);
      }
    }
  }
  // 位置不足时只能给出暂估。优先保护有明确归属的柱底，未知位置不得借用已命中的柱底。
  // 先处理能缩小到轴或榀的项。保留候选范围和暂抵量供复核，不把超额结转给另一榀。
  const possible=({u})=>{
    const candidates=feet.filter(x=>!taken.has(x) && (!u.frame || x.id===u.frame) &&
      (u.direct || !u.axis || !x.axis || x.axis===u.axis) && (!u.grid || !x.f.grid || u.grid===x.f.grid));
    const onAxis=candidates.filter(x=>u.axis && u.axis===x.axis);
    return onAxis.length?onAxis:candidates;
  };
  for(const z of uncertain)z.pool=possible(z);
  for(const {id,where,v,why,pool} of uncertain.sort((a,b)=>a.pool.length-b.pool.length)){
    post('柱脚',id,where,v,pool,why+'轴位不全，仅在同范围未配对柱底内暂抵。',true);
  }
  const budgets=new Map();
  for(const s of slots){
    const a=budgets.get(s.r)||[s.category,keyOf(s.r),s.r.id,0,0,0,'',''];
    a[3]+=s.budget;a[4]+=s.budget-s.left;a[5]+=s.left;
    a[6]=s.category==='吊车梁'?'加劲肋等，未见可唯一对应本梁的同类板件清单':'仅余量参与比例估算';
    a[7]=s.r.remark||'';budgets.set(s.r,a);
  }
  return {log,credit,totals,budgets:[...budgets.values()]};
}
