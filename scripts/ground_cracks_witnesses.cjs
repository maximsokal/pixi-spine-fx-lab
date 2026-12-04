'use strict';
// EARTH-03 Ground Cracks: parameter-specific numerical witnesses measured from the
// real FxGroundCracks sampling output (FxGroundCracks.compile over the authored
// defaults). Never hashes settings: every witness compares measured primitive
// counts, sampled geometry, widths, alphas, blends, arc-length spacing or terminal
// state.
// H = helpers over the ground-cracks modules (see test_ground_cracks_browser.py):
//   defaults()  -> FxGroundCracks.defaults()
//   compile(p)  -> FxGroundCracks.compile(p) plan {settings, meta, sample}
//   layers()    -> ['primary','branches','dust']
//   authoring() -> FxGroundCracksAuthoring
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxGroundCracksWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v));
 const round=v=>Number.isFinite(v)?Math.round(v*1e6)/1e6:null;
 const LAYERS=['primary','branches','dust'],FPS=60,END=39/FPS;
 const TIMES=[0,1,2,3,4,5,6,8,10,12,15,18,20,24,30,36,39].map(f=>f/FPS);
 // Exactly the 13 scalar keys declared by the ground-cracks blueprint, in
 // blueprint order.
 const PARAMETERS=[
  'mainBranches','crackWidth','totalReach','branchProbability','angularSpread',
  'edgeIrregularity','segmentGap','branchMinGap','spatialJitter','timeJitter',
  'seed','distribution','quality'
 ];
 function setPath(o,path,v){const p=path.split('.'),last=p.pop();p.reduce((q,k)=>q[k],o)[last]=v;}
 function audit(H,settings){
  const keys=new Set(),out=[],add=(id,expected,actual,pass)=>{
   if(keys.has(id))throw Error('duplicate witness '+id);
   keys.add(id);
   out.push({id,kind:'numeric',expected,actual:JSON.parse(JSON.stringify(actual)),tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});
  };
  const base=clone(settings&&settings.layers?settings:H.defaults());
  // Exact per-primitive signature: aggregate sums can coincide for symmetric
  // layouts, so changed frames compare the sampled primitives directly.
  const primSig=(k,p)=>k==='dust'
   ?[k,round(p.x),round(p.y),round(p.radius),round(p.age),p.rgba.map(round),p.blend??null]
   :[k,round(p.x),round(p.y),round(p.rotation),round(p.length),round(p.width0),round(p.width1),round(p.u),
     p.parent??null,p.tip?1:0,p.rgba.map(round),p.blend??null];
  const layerSig=(s,k)=>JSON.stringify((s.layers[k]||[]).map(p=>primSig(k,p)));
  const frameSig=s=>LAYERS.map(k=>layerSig(s,k)).join('|');
  const count=(s,k)=>(s.layers[k]||[]).length;
  const alpha=(s,k)=>(s.layers[k]||[]).reduce((n,p)=>n+p.rgba[3],0);
  function frames(cfg,times=TIMES){const p=H.compile(cfg);return {plan:p,list:times.map(t=>p.sample(t))};}
  function diff(a,b){
   let changed=0;
   for(let i=0;i<a.list.length;i++)if(frameSig(a.list[i])!==frameSig(b.list[i]))changed++;
   return {changedFrames:changed,sampledFrames:a.list.length};
  }
  // ---- scalar parameters: one witness per blueprint key -------------------
  const cases=new Map();
  const addCase=(k,v,prepare=()=>{})=>{if(cases.has(k))throw Error('duplicate '+k);cases.set(k,{v,prepare});};
  for(const [k,args] of Object.entries({
   'mainBranches':[8],'crackWidth':[10],'totalReach':[120],'branchProbability':[1],
   'angularSpread':[260],'edgeIrregularity':[0.9],'segmentGap':[30],'branchMinGap':[60],
   'spatialJitter':[0.4],'timeJitter':[0.4],'seed':[9999],'distribution':['clustered']
  }))addCase(k,...args);
  if(PARAMETERS.length!==cases.size+1||PARAMETERS.some(k=>k!=='quality'&&!cases.has(k)))throw Error('parameter coverage mismatch');
  for(const key of PARAMETERS){
   let actual,pass=false;
   try{
    if(key==='quality'){
     const cfg=clone(base);
     const measure=q=>{const c=clone(cfg);c.quality=q;try{const p=H.compile(c);return {bound:p.meta.primitiveBound,limit:p.meta.limit,counts:p.meta.counts};}catch(e){return {bound:null,limit:null,counts:null,error:String(e.message||e)};}};
     const low=measure('low'),balanced=measure('balanced'),high=measure('high');
     actual={low,balanced,high};
     pass=!low.error&&!balanced.error&&!high.error&&low.bound<balanced.bound&&balanced.bound<high.bound&&
      balanced.bound<=balanced.limit&&high.bound<=high.limit;
    }else{
     const {v,prepare}=cases.get(key);
     const c=clone(base);prepare(c);
     const d=clone(c);setPath(d,key,v);
     actual=diff(frames(c),frames(d));
     pass=actual.changedFrames>0;
    }
   }catch(e){actual={error:String(e.message||e)};}
   add('parameter.'+key,'Changing the scalar changes sampled geometry, colour, visibility, schedule or render assignment',actual,pass);
  }
  // ---- per-layer independence ---------------------------------------------
  {
   const a=frames(base);
   for(const k of LAYERS){
    const off=clone(base);off.layers[k].enabled=false;
    const b=frames(off);
    let ownOn=0,ownOff=0,siblingFrames=0;
    for(let i=0;i<a.list.length;i++){
     ownOn+=count(a.list[i],k);ownOff+=count(b.list[i],k);
     if(LAYERS.some(x=>x!==k&&layerSig(a.list[i],x)!==layerSig(b.list[i],x)))siblingFrames++;
    }
    add('layer.'+k,'Disabling a layer removes only its primitives',{ownOn,ownOff,siblingFrames},
     ownOn>0&&ownOff===0&&siblingFrames===0);
   }
  }
  // ---- arc-length segment spacing on the primary paths --------------------
  {
   const p=H.compile(base),s=p.sample(END),gap=base.segmentGap;
   const groups=new Map();
   for(const x of s.layers.primary){const id=x.id.split('-').slice(0,-1).join('-');if(!groups.has(id))groups.set(id,[]);groups.get(id).push(x);}
   let maxLength=0,maxGap=0,segments=0;
   for(const path of groups.values()){
    path.sort((x,y)=>x.u-y.u);
    for(let i=0;i<path.length;i++){const a=path[i];segments++;maxLength=Math.max(maxLength,a.length);
     if(i){const b=path[i-1];const ex=b.x+b.length/2*Math.cos(b.rotation),ey=b.y+b.length/2*Math.sin(b.rotation);
      const sx=a.x-a.length/2*Math.cos(a.rotation),sy=a.y-a.length/2*Math.sin(a.rotation);
      maxGap=Math.max(maxGap,Math.hypot(sx-ex,sy-ey));}}
   }
   add('spacing.segmentGap','Arc-length ribbon sampling keeps crack segments within one segment gap and contiguous',
    {paths:groups.size,segments,gap,maxSegmentLength:round(maxLength),maxEndpointGap:round(maxGap)},
    segments>0&&maxLength<=gap*1.001&&maxGap<1e-6);
  }
  // ---- terminal state ------------------------------------------------------
  {
   const p=H.compile(base),last=p.sample(END),start=p.sample(0);
   const cracks=LAYERS.filter(k=>k!=='dust');
   const terminal=cracks.reduce((n,k)=>n+count(last,k),0),expected=cracks.reduce((n,k)=>n+p.meta.counts[k],0);
   const tips=cracks.reduce((n,k)=>n+last.layers[k].filter(x=>x.tip).length,0);
   const minU=Math.min(...cracks.flatMap(k=>last.layers[k].map(x=>x.u)));
   add('terminal.state','The one-shot starts empty and ends fully grown with tapered non-tip segments',
    {startPrimitives:start.primitives,terminalCrackSegments:terminal,expectedCrackSegments:expected,
     terminalTips:tips,minU:round(minU),terminalAlpha:round(cracks.reduce((n,k)=>n+alpha(last,k),0))},
    start.primitives===0&&terminal===expected&&tips===0&&minU>0);
  }
  return out;
 }
 return {audit};
});
