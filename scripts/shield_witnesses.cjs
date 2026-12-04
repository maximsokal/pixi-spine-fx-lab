'use strict';
// GAME-08 Magic Shield: parameter-specific numerical witnesses measured from the
// real FxShield sampling output. Never hashes settings: every witness compares
// measured primitive counts, positions, radii, alphas, schedules, blend
// assignments, budgets or timeline endpoints.
// H = helpers over the shield modules:
// defaults/compile/layers/authoring (see test_shield_browser.py).
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxShieldWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v)),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const round=v=>Number.isFinite(v)?Math.round(v*1e6)/1e6:null;
 const LAYERS=['shell','halo','impact'],FPS=60,BUDGETS={low:256,balanced:1024,high:2048};
 const TIMES=[0,1,2,3,4,5,6,8,10,12,14,16,18,20,22,24,26,30,34,38,45,52,58].map(f=>f/FPS);
 // Exactly the 22 scalar keys declared by the magic-shield blueprint, in
 // blueprint order.
 const PARAMETERS=[
  'durationFrames','pulseRate','radius','rimThickness','baseAlpha','glow','hitRadius',
  'hitLifeFrames','sparkTravel','seed','hitRate','hitIntervalFrames','minHitGapFrames',
  'timeJitter','spacingPx','minGapPx','maxGapPx','spatialJitter','mode','quality',
  'frequencySource','distribution'
 ];
 function audit(H,settings){
  const keys=new Set(),out=[],add=(id,expected,actual,pass)=>{
   if(keys.has(id))throw Error('duplicate witness '+id);
   keys.add(id);
   out.push({id,kind:'numeric',expected,actual:JSON.parse(JSON.stringify(actual)),tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});
  };
  const base=clone(settings);
  // The impact layer only samples while a hit is alive; audit-local probes add
  // one hit when the caller's preset carries none.
  const probe=()=>{const c=clone(base);if(!c.emitters[0].impacts.length)c.emitters[0].impacts=[{id:'hit1',frame:2}];return c;};
  // Exact per-primitive signature: aggregate sums can coincide for symmetric
  // layouts, so changed frames compare the sampled primitives directly.
  const primSig=p=>[p.kind,round(p.x),round(p.y),round(p.radius),round(p.innerRadius),
   p.rgba.map(round),p.blend,p.placement,p.hitId??null,p.age==null?null:round(p.age),round(p.anchorDistance??0)];
  const layerSig=(s,k)=>JSON.stringify(s.emitters.map(e=>e.layers[k].map(primSig)));
  const frameSig=s=>JSON.stringify(s.emitters.map(e=>[e.id,LAYERS.map(k=>e.layers[k].map(primSig))]))+'|'+JSON.stringify(s.diagnostics);
  function frames(cfg,times=TIMES){const p=H.compile(cfg);return {plan:p,list:times.map(t=>p.sample(t))};}
  function diff(a,b,scope){
   let changed=0,siblings=0;
   for(let i=0;i<a.list.length;i++){
    if(frameSig(a.list[i])!==frameSig(b.list[i]))changed++;
    if(scope&&LAYERS.some(k=>k!==scope&&layerSig(a.list[i],k)!==layerSig(b.list[i],k)))siblings++;
   }
   return {changedFrames:changed,sampledFrames:a.list.length,siblingLayerFrames:siblings};
  }
  const alpha=(s,k)=>round(s.emitters[0].layers[k].reduce((n,p)=>n+p.rgba[3],0));
  const count=(s,k)=>s.emitters[0].layers[k].length;
  const accepts=(cfg)=>{try{H.compile(cfg);return true;}catch(e){return false;}};
  // ---- scalar parameters: one witness per blueprint key -------------------
  const cases=new Map();
  const addCase=(k,v,prepare=()=>{},scope=null)=>{if(cases.has(k))throw Error('duplicate '+k);cases.set(k,{v,prepare,scope});};
  const hit=c=>{c.emitters[0].impacts=[{id:'hit1',frame:2}];};
  const scheduled=c=>{c.emitters[0].hitMode='scheduled';};
  for(const [k,args] of Object.entries({
   radius:[140],rimThickness:[20],baseAlpha:[.6],glow:[1.2],
   hitRadius:[140,hit],hitLifeFrames:[12,hit],sparkTravel:[60,hit],
   seed:[999,c=>{hit(c);c.distribution='random';}],
   hitRate:[5,scheduled],hitIntervalFrames:[7,c=>{scheduled(c);c.frequencySource='interval';}],
   minHitGapFrames:[10,c=>{scheduled(c);c.hitRate=10;}],timeJitter:[.35,scheduled],
   spacingPx:[40,hit],minGapPx:[30,hit],maxGapPx:[4,hit],spatialJitter:[.4,hit],
   distribution:['clustered',hit],frequencySource:['interval',c=>{scheduled(c);c.hitIntervalFrames=7;}]
  }))addCase(k,args[0],args[1]||(()=>{}));
  addCase('durationFrames',40);
  addCase('pulseRate',3);
  addCase('mode','oneShot');
  addCase('quality','high');
  if(PARAMETERS.length!==cases.size||PARAMETERS.some(k=>!cases.has(k)))throw Error('parameter coverage mismatch');
  for(const key of PARAMETERS){
   const name=key;
   const {v,prepare}=cases.get(key);let actual,pass=false;
   try{
    if(name==='durationFrames'){
     const a=H.defaults(),b=clone(a);b.durationFrames=v;
     const pa=H.compile(a),pb=H.compile(b),A=H.authoring();
     actual={baseLastFrame:A.lastFrame(pa.settings),changedLastFrame:A.lastFrame(pb.settings),
      seamBase:eq(pa.sample(0),pa.sample(pa.settings.durationFrames/60)),
      seamChanged:eq(pb.sample(0),pb.sample(pb.settings.durationFrames/60)),
      halfAlphaBase:alpha(pa.sample(pa.settings.durationFrames/120),'shell'),
      halfAlphaChanged:alpha(pb.sample(pb.settings.durationFrames/120),'shell')};
     pass=actual.baseLastFrame===59&&actual.changedLastFrame===39&&actual.seamBase&&actual.seamChanged&&
      actual.halfAlphaBase!==actual.halfAlphaChanged;
    }else if(name==='pulseRate'){
     const rates=[0,1.5,3,10],samples=rates.map(r=>{const c=H.defaults();c.pulseRate=r;return H.compile(c);});
     const measured=rates.map((r,i)=>({rate:r,requested:samples[i].requestedHz,effective:samples[i].effectiveHz,
      shellAlphaAtFrame7:alpha(samples[i].sample(7/60),'shell')}));
     actual={rates:measured,distinctAlpha:new Set(measured.map(m=>m.shellAlphaAtFrame7)).size};
     pass=measured[0].effective===0&&measured[1].effective===2&&measured[2].effective===3&&
      measured[3].effective===10&&actual.distinctAlpha===4;
    }else if(name==='mode'){
     const a=H.defaults(),b=clone(a);b.mode=v;
     const pa=H.compile(a),pb=H.compile(b),end=pa.settings.durationFrames;
     actual={loopSeam:eq(pa.sample(0),pa.sample(end/60)),loopCost:pa.sample(0).cost,
      shotStart:pb.sample(0).cost,shotMid:pb.sample((end/2)/60).cost,
      shotEnd:pb.sample((end-1)/60).cost,shotBeyond:pb.sample(end/60).cost};
     pass=actual.loopSeam&&actual.loopCost>0&&actual.shotStart===0&&actual.shotMid>0&&
      actual.shotEnd===0&&actual.shotBeyond===0;
    }else if(name==='quality'){
     const mk=(q,spacing)=>{const c=H.defaults();c.quality=q;c.spacingPx=spacing;c.minGapPx=.25;c.emitters[0].impacts=[{id:'hit1',frame:2}];return c;};
     const dense=mk('balanced',2),veryDense=mk('high',.5),sparse=mk('low',140);
     actual={denseReserved:H.compile(dense).reserved,veryDenseReserved:H.compile(veryDense).reserved,
      sparseReserved:H.compile(sparse).reserved,lowRejectsDense:!accepts(mk('low',2)),
      balancedAcceptsDense:accepts(dense),balancedRejectsVeryDense:!accepts(mk('balanced',.5)),
      highAcceptsVeryDense:accepts(veryDense),lowAcceptsSparse:accepts(sparse),budgets:BUDGETS};
     pass=actual.lowRejectsDense&&actual.balancedAcceptsDense&&actual.balancedRejectsVeryDense&&
      actual.highAcceptsVeryDense&&actual.lowAcceptsSparse&&actual.denseReserved>BUDGETS.low&&
      actual.denseReserved<=BUDGETS.balanced&&actual.veryDenseReserved>BUDGETS.balanced&&
      actual.veryDenseReserved<=BUDGETS.high;
    }else{
     const c=H.defaults();
     prepare(c);
     // Companion edits are applied to both sides; only the witnessed scalar differs.
     const d=clone(c),path=key.split('.'),last=path.pop();
     path.reduce((o,k)=>o[k],d)[last]=v;
     actual=diff(frames(c),frames(d));
     pass=actual.changedFrames>0;
    }
   }catch(e){actual={error:String(e.message||e)};}
   add('parameter.'+name,name==='durationFrames'?'The authored duration bounds the last frame, the loop wrap point and the pulse sampling':
    name==='pulseRate'?'The requested pulse rate quantizes to whole loop cycles and changes the sampled pulse':
    name==='mode'?'The lifecycle mode selects the exact loop seam or the one-shot transparency envelope':
    name==='quality'?'Quality selects the published primitive budget and rejects plans above it':
    'Changing the scalar changes sampled geometry, colour, schedules, visibility or render assignment',actual,pass);
  }
  // ---- per-layer independence ---------------------------------------------
  {
   const a=frames(probe());
   for(const k of LAYERS){
    const off=probe();off.emitters[0].layers[k].enabled=false;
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
  // ---- XY offset isolation -------------------------------------------------
  {
   const a=frames(probe());
   const check=(axis,layer,value)=>{
    const moved=probe();moved.emitters[0].layers[layer][axis]+=value;
    const b=frames(moved);
    let framesWith=0,checked=0,siblingFrames=0,exact=true;
    for(let i=0;i<a.list.length;i++){
     const pa=a.list[i].emitters[0].layers[layer],pb=b.list[i].emitters[0].layers[layer];
     if(pa.length!==pb.length){exact=false;continue;}
     if(pa.length)framesWith++;
     for(let j=0;j<pa.length;j++){
      checked++;
      const qa=pa[j],qb=pb[j];
      if(qa.kind!==qb.kind||!eq(qa.rgba,qb.rgba)||Math.abs(qb.radius-qa.radius)>1e-9){exact=false;continue;}
      const dx=qb.x-qa.x,dy=qb.y-qa.y;
      if(Math.abs((axis==='x'?dx:dy)-value)>1e-6||Math.abs(axis==='x'?dy:dx)>1e-6)exact=false;
     }
     if(LAYERS.some(x=>x!==layer&&layerSig(a.list[i],x)!==layerSig(b.list[i],x)))siblingFrames++;
    }
    return {framesWith,primitivesChecked:checked,siblingFrames,exact};
   };
   const shellX=check('x','shell',25),impactY=check('y','impact',15);
   add('offset.xy','A layer offset translates only that layer along the requested axis',
    {shellX,impactY},[shellX,impactY].every(r=>r.framesWith>0&&r.primitivesChecked>0&&r.exact&&r.siblingFrames===0));
  }
  // ---- seam behavior -------------------------------------------------------
  {
   const p=H.compile(base),end=p.settings.durationFrames;
   const start=p.sample(0),mid=p.sample(end/120),wrap=p.sample(end/60),beyond=p.sample(end/60+3/60),after=p.sample(3/60);
   add('seam.loop','The loop wraps exactly at durationFrames/60 with no discontinuity',
    {startCost:start.cost,midCost:mid.cost,endCost:wrap.cost,startEqualsEnd:eq(start,wrap),
     beyondEqualsAfter:eq(beyond,after)},start.cost>0&&mid.cost>0&&eq(start,wrap)&&eq(beyond,after));
  }
  {
   const shot=clone(base);shot.mode='oneShot';
   const p=H.compile(shot),last=(p.settings.durationFrames-1)/60;
   const start=p.sample(0),mid=p.sample(.25),end=p.sample(last),beyond=p.sample(last+1/60);
   add('seam.oneshot','The one-shot is transparent at both included endpoints and visible in the middle',
    {startCost:start.cost,midCost:mid.cost,endCost:end.cost,beyondCost:beyond.cost},
    start.cost===0&&mid.cost>0&&end.cost===0&&beyond.cost===0);
  }
  // ---- mode distinctions ---------------------------------------------------
  {
   const c=H.defaults();c.emitters[0].hitMode='scheduled';
   const times=cfg=>H.compile(cfg).schedules[0].impacts.map(h=>round(h.frame));
   const rate=times(c),interval=times({...clone(c),frequencySource:'interval',hitIntervalFrames:7});
   add('mode.frequency','Rate and interval frequency sources schedule different hit times',
    {rate:rate.slice(0,6),interval:interval.slice(0,6),rateCount:rate.length,intervalCount:interval.length,identical:eq(rate,interval)},
    rate.length>0&&interval.length>0&&!eq(rate,interval));
  }
  {
   const anchors=m=>{const c=H.defaults();c.distribution=m;hit(c);
    return H.compile(c).schedules[0].sparkAnchors.slice(0,8).map(a=>round(a.x)+','+round(a.y));};
   const even=anchors('even'),random=anchors('random'),stratified=anchors('stratified'),clustered=anchors('clustered');
   add('mode.distribution','Even, random, stratified and clustered distributions place different origins',
    {even,random,stratified,clustered},
    even.length>0&&!eq(even,random)&&!eq(even,stratified)&&!eq(even,clustered));
  }
  {
   const c=H.defaults(),d=clone(c);
   d.emitters[0].layers.shell.blend='multiply';
   const a=H.compile(c).sample(0),b=H.compile(d).sample(0);
   add('mode.blend','The layer blend mode is carried into the sampled primitive assignment',
    {normal:a.emitters[0].layers.shell[0]?.blend??null,multiply:b.emitters[0].layers.shell[0]?.blend??null,
     halo:a.emitters[0].layers.halo[0]?.blend??null},
    a.emitters[0].layers.shell.length>0&&b.emitters[0].layers.shell.length>0&&
     a.emitters[0].layers.shell[0].blend==='normal'&&b.emitters[0].layers.shell[0].blend==='multiply'&&
     a.emitters[0].layers.halo[0].blend==='add');
  }
  // ---- extremes ------------------------------------------------------------
  {
   const c=H.defaults();
   Object.assign(c,{durationFrames:120,pulseRate:10,radius:350,rimThickness:35,baseAlpha:.85,glow:2,
    hitRadius:250,hitLifeFrames:60,sparkTravel:250,quality:'high',hitRate:10,hitIntervalFrames:.25,
    minHitGapFrames:0,timeJitter:.45,spacingPx:14,minGapPx:.25,maxGapPx:140,spatialJitter:.45,distribution:'clustered'});
   const first=c.emitters[0];first.impacts=[{id:'hit1',frame:2}];
   c.emitters=[first,...[1,2,3].map(i=>{const e=clone(first);e.id='shield'+(i+1);e.x=100+i*80;e.y=120+i*50;e.seed=131+137*i;e.impacts=[{id:'hit'+i,frame:2+i*7}];return e;})];
   const p=H.compile(c);
   let finite=true,alphaOk=true,maxCost=0,perLayer={};
   for(const f of [0,2,9,17,30,45,58,100,119]){
    const s=p.sample(f/60);maxCost=Math.max(maxCost,s.cost);
    for(const e of s.emitters)for(const k of LAYERS){let n=0;for(const q of e.layers[k]){n++;
     if(![q.x,q.y,q.radius,q.innerRadius,...q.rgba].every(Number.isFinite))finite=false;
     if(!(q.rgba[3]>=0&&q.rgba[3]<=1))alphaOk=false;}
     perLayer[k]=Math.max(perLayer[k]||0,n);}
   }
   add('extremes.high','Maximum settings stay finite, alpha-bounded and inside the published high budget',
    {reserved:p.reserved,budget:BUDGETS.high,finite,alphaOk,maxCost,perLayer,emitters:c.emitters.length},
    finite&&alphaOk&&maxCost>0&&p.reserved>0&&p.reserved<=BUDGETS.high&&maxCost<=p.reserved);
  }
  {
   const c=H.defaults();
   Object.assign(c,{durationFrames:2,pulseRate:0,radius:12,rimThickness:.5,baseAlpha:0,glow:0,hitRadius:0,
    hitLifeFrames:1,sparkTravel:0,quality:'low',hitRate:0,spacingPx:140,minGapPx:140,maxGapPx:140});
   const p=H.compile(c),s=p.sample(0);
   let finite=true,alphaOk=true,primitives=0;
   for(const k of LAYERS)for(const q of s.emitters[0].layers[k]){primitives++;
    if(![q.x,q.y,q.radius,q.innerRadius,...q.rgba].every(Number.isFinite))finite=false;
    if(!(q.rgba[3]>=0&&q.rgba[3]<=1))alphaOk=false;}
   add('extremes.low','Minimum settings stay finite and suppress every visible primitive',
    {reserved:p.reserved,primitives,finite,alphaOk},finite&&alphaOk&&primitives===0&&p.reserved<=BUDGETS.low);
  }
  return out;
 }
 return {audit};
});
