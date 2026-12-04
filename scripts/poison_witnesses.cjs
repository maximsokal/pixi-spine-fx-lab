'use strict';
// GAME-10 Poison Cloud: parameter-specific numerical witnesses measured from the
// real FxPoison sampling output. Never hashes settings: every witness compares
// measured primitive counts, positions, radii, alphas, schedules, anchors,
// resolved layer offsets or lifecycle endpoints.
// H = helpers over the poison modules:
// defaults/compile/layers/authoring (see test_poison_browser.py).
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxPoisonWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v)),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const round=v=>Number.isFinite(v)?Math.round(v*1e6)/1e6:null;
 const LAYERS=['fog','spores','edge'];
 const BUDGETS={low:256,balanced:1024,high:2048};
 const TIMES=[0,1,3,7,12,20,28,37,45,55,64,74].map(f=>f/60);
 // Exactly the 26 scalar keys declared by the poison-cloud blueprint, in
 // blueprint order.
 const PARAMETERS=[
  'mode','durationFrames','cloudRadius','particleRate','roughness','diffusionSpeed','sporeSize',
  'fogOpacity','noiseCellPx','lifetimeFrames','intervalFrames','frequencySource','minIntervalFrames',
  'timeJitter','burstEnabled','burstCount','burstDelayFrames','spacingPx','minGapPx','maxGapPx',
  'spatialJitter','distribution','seed','quality','style','particleMode'
 ];
 function audit(H,settings){
  const keys=new Set(),out=[],add=(id,expected,actual,pass)=>{
   if(keys.has(id))throw Error('duplicate witness '+id);
   keys.add(id);
   out.push({id,kind:'numeric',expected,actual:JSON.parse(JSON.stringify(actual)),tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});
  };
  const base=clone(settings);
  // Exact per-primitive signature: aggregate sums can coincide for symmetric
  // layouts, so changed frames compare the sampled primitives directly.
  const primSig=p=>[p.id,p.kind,round(p.x),round(p.y),round(p.radius),round(p.rotation),
   p.rgba.map(round),p.blend,p.placement,p.age??null,p.bornFrame??null,p.stream??null,
   p.thickness==null?null:round(p.thickness),p.roughness??null,p.aspect??null,p.shapeSeed??null];
  const layerSig=(s,k)=>JSON.stringify(s.emitters.map(e=>e.layers[k].map(primSig)));
  const frameSig=s=>JSON.stringify(s.emitters.map(e=>[e.id,LAYERS.map(k=>e.layers[k].map(primSig))]))+
   '|'+JSON.stringify(s.diagnostics);
  const schedSig=p=>JSON.stringify(p.schedules.map(r=>[r.fog.cells.length,r.edge.maxActive,
   r.spores.births.map(b=>[b.id,b.stream,b.frame,b.anchorIndex]),
   r.spores.anchors.map(a=>[round(a.x),round(a.y),round(a.distance)]),
   round(r.spores.pathLength),r.spores.maxActive]));
  function frames(c,times=TIMES){const p=H.compile(c);return {plan:p,list:times.map(t=>p.sample(t))};}
  function diff(a,b){
   let changed=0;
   for(let i=0;i<a.list.length;i++)if(frameSig(a.list[i])!==frameSig(b.list[i]))changed++;
   return {changedFrames:changed,sampledFrames:a.list.length,scheduleChanged:schedSig(a.plan)!==schedSig(b.plan)};
  }
  // ---- scalar parameters: one witness per blueprint key -------------------
  const cases=new Map();
  const addCase=(k,v,prepare=()=>{})=>{if(cases.has(k))throw Error('duplicate '+k);cases.set(k,{v,prepare});};
  const interval=c=>{c.frequencySource='interval';};
  const burst=c=>{c.burstEnabled=true;};
  for(const [k,args] of Object.entries({
   cloudRadius:[120],particleRate:[60],roughness:[1],diffusionSpeed:[120],sporeSize:[9],
   fogOpacity:[.8],noiseCellPx:[25],lifetimeFrames:[12],intervalFrames:[7,interval],
   frequencySource:['interval',c=>{c.intervalFrames=5;}],minIntervalFrames:[5,c=>{c.particleRate=120;}],timeJitter:[.4],
   burstEnabled:[true],burstCount:[5,burst],burstDelayFrames:[2,c=>{burst(c);c.burstCount=6;}],
   spacingPx:[30],minGapPx:[30],maxGapPx:[2],spatialJitter:[.45],distribution:['clustered'],
   seed:[999],style:['magical'],particleMode:['bubble']
  }))addCase(k,args[0],args[1]||(()=>{}));
  addCase('durationFrames',30,c=>{c.lifetimeFrames=30;});
  addCase('quality',null);
  addCase('mode',null);
  if(PARAMETERS.length!==cases.size||PARAMETERS.some(k=>!cases.has(k)))throw Error('parameter coverage mismatch');
  for(const key of PARAMETERS){
   let actual,pass=false;
   try{
    if(key==='mode'){
     const loop=H.defaults('loop'),shot=H.defaults('oneShot'),lp=H.compile(loop),sp=H.compile(shot);
     actual={loopDuration:lp.settings.durationFrames,shotDuration:sp.settings.durationFrames,
      loopSeamExact:eq(lp.sample(0),lp.sample(lp.settings.durationFrames/60)),
      shotStart:sp.sample(0).cost,shotMid:sp.sample(.25).cost,
      shotEnd:sp.sample((sp.settings.durationFrames-1)/60).cost};
     pass=lp.settings.mode==='loop'&&sp.settings.mode==='oneShot'&&
      actual.loopDuration===75&&actual.shotDuration===40&&actual.loopSeamExact&&
      actual.shotStart===0&&actual.shotMid>0&&actual.shotEnd===0;
    }else if(key==='durationFrames'){
     const c=clone(base),d=clone(c),A=H.authoring();
     d.durationFrames=30;d.lifetimeFrames=30;
     const pa=H.compile(c),pd=H.compile(d);
     actual={baseDuration:pa.settings.durationFrames,changedDuration:pd.settings.durationFrames,
      baseLastFrame:A.lastFrame(pa.settings),changedLastFrame:A.lastFrame(pd.settings),
      changedSeamExact:eq(pd.sample(0),pd.sample(30/60))};
     pass=actual.baseDuration===75&&actual.changedDuration===30&&
      actual.baseLastFrame===74&&actual.changedLastFrame===29&&actual.changedSeamExact;
    }else if(key==='quality'){
     const one=clone(base),four=clone(one);
     Object.assign(one,{cloudRadius:300,noiseCellPx:25});
     Object.assign(four,{cloudRadius:300,noiseCellPx:25});
     four.emitters=[0,1,2,3].map(i=>{const e=clone(one.emitters[0]);e.id='poison'+(i+1);e.seed=1033+i*137;return e;});
     const accepts=(cfg,q)=>{try{H.compile(Object.assign(clone(cfg),{quality:q}));return true;}catch(e){return false;}};
     const r1=H.compile(Object.assign(clone(one),{quality:'high'})).reserved;
     const r4=H.compile(Object.assign(clone(four),{quality:'high'})).reserved;
     actual={reservedOne:r1,reservedFour:r4,oneLow:accepts(one,'low'),oneBalanced:accepts(one,'balanced'),
      fourBalanced:accepts(four,'balanced'),fourHigh:accepts(four,'high')};
     pass=r1>BUDGETS.low&&r1<=BUDGETS.balanced&&r4>BUDGETS.balanced&&r4<=BUDGETS.high&&
      !actual.oneLow&&actual.oneBalanced&&!actual.fourBalanced&&actual.fourHigh;
    }else{
     const meta=cases.get(key),c=clone(base);
     meta.prepare(c);
     // Companion edits are applied to both sides; only the witnessed scalar differs.
     const d=clone(c);
     const path=key.split('.'),last=path.pop();
     path.reduce((o,k)=>o[k],d)[last]=meta.v;
     actual=diff(frames(c),frames(d));
     pass=actual.changedFrames>0||actual.scheduleChanged;
    }
   }catch(e){actual={error:String(e.message||e)};}
   add('parameter.'+key,key==='mode'?'The lifecycle mode selects the loop duration, the exact loop seam and the one-shot transparency envelope':
    key==='durationFrames'?'The authored duration bounds the last frame and the loop wrap point':
    key==='quality'?'Quality selects the published primitive budget and rejects plans above it':
    'Changing the scalar changes sampled geometry, colour, visibility, events, anchors or render assignment',actual,pass);
  }
  // ---- per-layer independence ---------------------------------------------
  for(const k of LAYERS){
   const off=clone(base);off.emitters[0].layers[k].enabled=false;
   const a=frames(base).list,b=frames(off).list;
   let ownOn=0,ownOff=0,siblingFrames=0;
   for(let i=0;i<a.length;i++){
    ownOn+=a[i].emitters[0].layers[k].length;ownOff+=b[i].emitters[0].layers[k].length;
    if(LAYERS.some(x=>x!==k&&layerSig(a[i],x)!==layerSig(b[i],x)))siblingFrames++;
   }
   add('layer.'+k,'Disabling a layer removes only its primitives',{ownOn,ownOff,siblingFrames},
    ownOn>0&&ownOff===0&&siblingFrames===0);
  }
  // ---- XY offset isolation -------------------------------------------------
  for(const k of LAYERS){
   const shifted=clone(base);shifted.emitters[0].layers[k].x+=25;
   const a=frames(base).list,b=frames(shifted).list;
   let framesWith=0,checked=0,siblingFrames=0,exact=true;
   for(let i=0;i<a.length;i++){
    const pa=a[i].emitters[0].layers[k],pb=b[i].emitters[0].layers[k];
    if(pa.length!==pb.length){exact=false;continue;}
    if(pa.length)framesWith++;
    for(let j=0;j<pa.length;j++){
     checked++;
     const qa=pa[j],qb=pb[j];
     if(qa.id!==qb.id||!eq(qa.rgba,qb.rgba)||Math.abs(qb.radius-qa.radius)>1e-9){exact=false;continue;}
     if(Math.abs(qb.x-qa.x-25)>1e-6||Math.abs(qb.y-qa.y)>1e-6)exact=false;
    }
    if(LAYERS.some(x=>x!==k&&layerSig(a[i],x)!==layerSig(b[i],x)))siblingFrames++;
   }
   add('offset.'+k,'A layer x offset translates only that layer by the requested amount',
    {framesWith,primitivesChecked:checked,siblingFrames,exact},
    framesWith>0&&checked>0&&exact&&siblingFrames===0);
  }
  // ---- seam behavior -------------------------------------------------------
  {
   const p=H.compile(base),end=p.settings.durationFrames/60;
   const start=p.sample(0),mid=p.sample(end/2),wrap=p.sample(end),beyond=p.sample(end+3/60),after=p.sample(3/60);
   add('seam.loop','The loop wraps exactly at durationFrames/60 with no discontinuity',
    {startPrimitives:start.cost,midPrimitives:mid.cost,endPrimitives:wrap.cost,
     startEqualsEnd:eq(start,wrap),beyondEqualsAfter:eq(beyond,after)},
    start.cost>0&&mid.cost>0&&eq(start,wrap)&&eq(beyond,after));
  }
  {
   const p=H.compile(H.defaults('oneShot')),last=(p.settings.durationFrames-1)/60;
   const start=p.sample(0),mid=p.sample(.25),end=p.sample(last),beyond=p.sample(last+1/60);
   add('seam.oneshot','The one-shot is transparent at both included endpoints and visible in the middle',
    {startPrimitives:start.cost,midPrimitives:mid.cost,endPrimitives:end.cost,beyondPrimitives:beyond.cost},
    start.cost===0&&mid.cost>0&&end.cost===0&&beyond.cost===0);
  }
  // ---- mode distinctions ---------------------------------------------------
  {
   const births=c=>H.compile(c).schedules[0].spores.births.map(b=>[b.id,b.frame]);
   const rate=births(base),interval=births(Object.assign(clone(base),{frequencySource:'interval',intervalFrames:5}));
   add('mode.frequency','Rate and interval frequency sources schedule different spore birth times',
    {rate:rate.slice(0,5),interval:interval.slice(0,5),rateCount:rate.length,intervalCount:interval.length},
    rate.length>0&&interval.length>0&&!eq(rate,interval));
  }
  {
   const anchors=m=>{const c=clone(base);c.distribution=m;
    return H.compile(c).schedules[0].spores.anchors.map(a=>round(a.x)+','+round(a.y)).slice(0,8);};
   const even=anchors('even'),random=anchors('random'),stratified=anchors('stratified'),clustered=anchors('clustered');
   add('mode.distribution','Even, random, stratified and clustered distributions place different origins',
    {even,random,stratified,clustered},
    even.length>0&&!eq(even,random)&&!eq(even,stratified)&&!eq(even,clustered));
  }
  {
   const kinds=m=>{const c=clone(base);c.particleMode=m;
    return H.compile(c).sample(.25).emitters[0].layers.spores.map(p=>p.kind);};
   const spore=kinds('spore'),bubble=kinds('bubble');
   add('mode.particle','The particle mode selects spore discs or hollow bubble rings',
    {spore:spore.slice(0,3),bubble:bubble.slice(0,3),sporeKinds:Array.from(new Set(spore)),bubbleKinds:Array.from(new Set(bubble))},
    spore.length>0&&bubble.length>0&&spore.every(k=>k==='spore')&&bubble.every(k=>k==='bubble'));
  }
  // ---- extremes ------------------------------------------------------------
  {
   const c=H.defaults();
   Object.assign(c,{cloudRadius:300,noiseCellPx:25,particleRate:60,lifetimeFrames:120,durationFrames:300,
    burstEnabled:true,burstCount:64,burstDelayFrames:1,quality:'high',style:'magical',roughness:1,
    spatialJitter:.45,distribution:'clustered',timeJitter:.45,spacingPx:2,minGapPx:2,maxGapPx:2});
   c.emitters=[0,1].map(i=>{const e=clone(H.defaults().emitters[0]);e.id='poison'+(i+1);e.seed=1033+i*137;return e;});
   const p=H.compile(c);
   let finite=true,alphaOk=true,maxPrimitives=0,perLayer={};
   for(const f of [0,2,9,17,30,60,120,240,299]){
    const s=p.sample(f/60);let n=0;
    for(const k of LAYERS){let m=0;for(const q of s.emitters[0].layers[k].concat(s.emitters[1]?.layers[k]||[])){m++;n++;
     if(![q.x,q.y,q.radius,q.rotation,...q.rgba].every(Number.isFinite))finite=false;
     if(!(q.rgba[3]>=0&&q.rgba[3]<=1))alphaOk=false;}
     perLayer[k]=Math.max(perLayer[k]||0,m);}
    maxPrimitives=Math.max(maxPrimitives,n);
   }
   add('extremes.high','Maximum settings stay finite, alpha-bounded and inside the published high budget',
    {reserved:p.reserved,budget:BUDGETS.high,finite,alphaOk,maxPrimitives,perLayer},
    finite&&alphaOk&&maxPrimitives>0&&p.reserved>0&&p.reserved<=BUDGETS.high);
  }
  {
   const c=H.defaults();
   Object.assign(c,{durationFrames:2,lifetimeFrames:1,cloudRadius:10,noiseCellPx:110,particleRate:0,
    fogOpacity:0,sporeSize:1,burstEnabled:false,spatialJitter:0,spacingPx:95,minGapPx:95,maxGapPx:95,
    distribution:'even',roughness:0,diffusionSpeed:0});
   const p=H.compile(c);
   let finite=true,alphaOk=true,primitives=0;
   for(const f of [0,1]){const s=p.sample(f/60);for(const k of LAYERS)for(const q of s.emitters[0].layers[k]){
    primitives++;
    if(![q.x,q.y,q.radius,q.rotation,...q.rgba].every(Number.isFinite))finite=false;
    if(!(q.rgba[3]>=0&&q.rgba[3]<=1))alphaOk=false;}}
   add('extremes.low','Minimum settings stay finite and suppress every particle layer',
    {reserved:p.reserved,primitives,finite,alphaOk},
    finite&&alphaOk&&primitives===0&&p.reserved<=BUDGETS.low);
  }
  return out;
 }
 return {audit};
});
