'use strict';
// GAME-09 Healing Aura: parameter-specific numerical witnesses measured from the
// real FxHealing sampling output. Never hashes settings: every witness compares
// measured primitive counts, positions, radii, alphas, schedules, anchors,
// resolved layer offsets or lifecycle endpoints.
// H = helpers over the healing modules:
// defaults/compile/layers/authoring (see test_healing_browser.py).
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxHealingWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v)),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const round=v=>Number.isFinite(v)?Math.round(v*1e6)/1e6:null;
 const LAYERS=['glow','motes','pulse','lines'],FPS=60,BUDGETS={low:256,balanced:1024,high:2048};
 const TIMES=[0,1,2,3,5,7,10,14,19,25,32,40,48,56,59].map(f=>f/60);
 // Exactly the 26 scalar keys declared by the healing-aura blueprint, in
 // blueprint order.
 const PARAMETERS=[
  'durationFrames','particleRate','riseSpeed','glowRadius','pulseRate','moteSize','glowStrength',
  'lifetimeFrames','intervalFrames','minIntervalFrames','timeJitter','burstRate','burstCount',
  'burstDelayFrames','spacingPx','minGapPx','maxGapPx','spatialJitter','driftPx','seed','mode',
  'quality','frequencySource','distribution','style','burstEnabled'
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
   p.rgba.map(round),p.blend,p.placement,p.age??null,p.bornFrame??null,
   p.distance==null?null:round(p.distance),p.thickness==null?null:round(p.thickness),
   p.length==null?null:round(p.length)];
  const layerSig=(s,k)=>JSON.stringify(s.emitters.map(e=>e.layers[k].map(primSig)));
  const frameSig=s=>JSON.stringify(s.emitters.map(e=>[e.id,LAYERS.map(k=>e.layers[k].map(primSig))]))+
   '|'+JSON.stringify(s.diagnostics);
  const schedSig=p=>JSON.stringify(p.schedules.map(r=>[r.id,
   r.motes.births.map(b=>[b.id,b.stream,b.frame,b.anchorIndex]),
   r.motes.anchors.map(a=>[round(a.x),round(a.y),round(a.distance)]),
   round(r.motes.pathLength),r.motes.maxActive,r.lines.maxActive]));
  function frames(c,times=TIMES){const p=H.compile(c);return {plan:p,list:times.map(t=>p.sample(t))};}
  function diff(a,b){
   let changed=0;
   for(let i=0;i<a.list.length;i++)if(frameSig(a.list[i])!==frameSig(b.list[i]))changed++;
   return {changedFrames:changed,sampledFrames:a.list.length,scheduleChanged:schedSig(a.plan)!==schedSig(b.plan)};
  }
  const alpha=(s,k)=>round(s.emitters[0].layers[k].reduce((n,p)=>n+p.rgba[3],0));
  const count=(s,k)=>s.emitters[0].layers[k].length;
  const accepts=(cfg)=>{try{H.compile(cfg);return true;}catch(e){return false;}};
  // ---- scalar parameters: one witness per blueprint key -------------------
  const cases=new Map();
  const addCase=(k,v,prepare=()=>{})=>{if(cases.has(k))throw Error('duplicate '+k);cases.set(k,{v,prepare});};
  const pulse=c=>{c.emitters[0].layers.pulse.enabled=true;};
  const interval=c=>{c.frequencySource='interval';};
  const burst=c=>{c.burstEnabled=true;};
  for(const [k,args] of Object.entries({
   particleRate:[60],riseSpeed:[120],glowRadius:[120],moteSize:[9],glowStrength:[1],
   lifetimeFrames:[12],spacingPx:[28],minGapPx:[30],maxGapPx:[4],spatialJitter:[.4],
   driftPx:[60],seed:[999],style:['magical'],distribution:['clustered'],
   timeJitter:[.4],intervalFrames:[6,interval],minIntervalFrames:[5,c=>{interval(c);c.intervalFrames=.5;}],
   frequencySource:['interval',c=>{c.intervalFrames=6;}],
   burstRate:[5,burst],burstCount:[5,burst],burstDelayFrames:[2,burst],burstEnabled:[true]
  }))addCase(k,args[0],args[1]||(()=>{}));
  addCase('durationFrames',40);
  addCase('pulseRate',3,pulse);
  addCase('mode','oneShot');
  addCase('quality',null);
  if(PARAMETERS.length!==cases.size||PARAMETERS.some(k=>!cases.has(k)))throw Error('parameter coverage mismatch');
  for(const key of PARAMETERS){
   let actual,pass=false;
   try{
    if(key==='durationFrames'){
     const a=clone(base),b=clone(a);b.durationFrames=40;b.lifetimeFrames=Math.min(b.lifetimeFrames,40);
     const pa=H.compile(a),pb=H.compile(b),A=H.authoring();
     actual={baseLastFrame:A.lastFrame(pa.settings),changedLastFrame:A.lastFrame(pb.settings),
      baseBirths:pa.schedules[0].motes.births.length,changedBirths:pb.schedules[0].motes.births.length,
      baseSeamExact:eq(pa.sample(0),pa.sample(pa.settings.durationFrames/60)),
      changedSeamExact:eq(pb.sample(0),pb.sample(pb.settings.durationFrames/60)),
      fixedTimeGlowAlphaBase:alpha(pa.sample(20/60),'glow'),fixedTimeGlowAlphaChanged:alpha(pb.sample(20/60),'glow')};
     pass=actual.baseLastFrame===59&&actual.changedLastFrame===39&&actual.baseBirths===18&&
      actual.changedBirths===12&&actual.baseSeamExact&&actual.changedSeamExact&&
      actual.fixedTimeGlowAlphaBase!==actual.fixedTimeGlowAlphaChanged;
    }else if(key==='pulseRate'){
     const c=clone(base);pulse(c);
     const rates=[0,1.1,1.5,3,9];
     const measured=rates.map(r=>{const x=clone(c);x.pulseRate=r;const p=H.compile(x);const s=p.sample(.1);
      return {rate:r,requested:p.requestedHz,effective:p.effectiveHz,
       pulseRadius:s.emitters[0].layers.pulse.map(q=>round(q.radius)).join(',')};});
     actual={rates:measured,distinctPulse:new Set(measured.filter(m=>m.rate>0).map(m=>m.pulseRadius)).size};
     pass=measured[0].effective===0&&measured[0].pulseRadius===''&&measured[1].effective===1&&
      measured[2].effective===2&&measured[3].effective===3&&measured[4].effective===9&&
      actual.distinctPulse===4;
    }else if(key==='mode'){
     const a=clone(base),b=clone(a);b.mode='oneShot';
     const pa=H.compile(a),pb=H.compile(b),end=pa.settings.durationFrames;
     actual={loopSeam:eq(pa.sample(0),pa.sample(end/60)),loopCost:pa.sample(0).cost,
      shotStart:pb.sample(0).cost,shotMid:pb.sample(.25).cost,
      shotEnd:pb.sample((pb.settings.durationFrames-1)/60).cost,shotBeyond:pb.sample(1).cost};
     pass=actual.loopSeam&&actual.loopCost>0&&actual.shotStart===0&&actual.shotMid>0&&
      actual.shotEnd===0&&actual.shotBeyond===0;
    }else if(key==='quality'){
     const dense=clone(base);Object.assign(dense,{particleRate:120,lifetimeFrames:300,durationFrames:300});
     const high=H.compile(Object.assign(clone(dense),{quality:'high'}));
     actual={reservedHigh:high.reserved,budgets:BUDGETS,
      lowRejects:!accepts(Object.assign(clone(dense),{quality:'low'})),
      balancedRejects:!accepts(Object.assign(clone(dense),{quality:'balanced'})),
      highAccepts:accepts(Object.assign(clone(dense),{quality:'high'})),
      defaultReserved:H.compile(base).reserved,defaultAccepts:accepts(base)};
     pass=actual.lowRejects&&actual.balancedRejects&&actual.highAccepts&&
      actual.reservedHigh>BUDGETS.balanced&&actual.reservedHigh<=BUDGETS.high&&
      actual.defaultReserved>0&&actual.defaultReserved<=BUDGETS.balanced&&actual.defaultAccepts;
    }else{
     const meta=cases.get(key),c=clone(base);
     meta.prepare(c);
     // Companion edits are applied to both sides; only the witnessed scalar differs.
     const d=clone(c),path=key.split('.'),last=path.pop();
     path.reduce((o,k)=>o[k],d)[last]=meta.v;
     actual=diff(frames(c),frames(d));
     pass=actual.changedFrames>0||actual.scheduleChanged;
    }
   }catch(e){actual={error:String(e.message||e)};}
   add('parameter.'+key,key==='durationFrames'?'The authored duration bounds the last frame, the loop wrap point and the fixed-time sampling':
    key==='pulseRate'?'The requested pulse rate quantizes to whole loop cycles and changes the sampled ring':
    key==='mode'?'The lifecycle mode selects the exact loop seam or the one-shot transparency envelope':
    key==='quality'?'Quality selects the published primitive budget and rejects plans above it':
    'Changing the scalar changes sampled geometry, colour, visibility, events, anchors or render assignment',actual,pass);
  }
  // ---- per-layer independence ---------------------------------------------
  {
   const probe=()=>{const c=clone(base);pulse(c);return c;};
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
   const probe=()=>{const c=clone(base);pulse(c);return c;};
   const a=frames(probe());
   const check=(layer,dx,dy)=>{
    const moved=probe();moved.emitters[0].layers[layer].x+=dx;moved.emitters[0].layers[layer].y+=dy;
    const b=frames(moved);
    let framesWith=0,checked=0,siblingFrames=0,exact=true;
    for(let i=0;i<a.list.length;i++){
     const pa=a.list[i].emitters[0].layers[layer],pb=b.list[i].emitters[0].layers[layer];
     if(pa.length!==pb.length){exact=false;continue;}
     if(pa.length)framesWith++;
     for(let j=0;j<pa.length;j++){
      checked++;
      const qa=pa[j],qb=pb[j];
      if(qa.id!==qb.id||!eq(qa.rgba,qb.rgba)||Math.abs(qb.radius-qa.radius)>1e-9)exact=false;
      if(Math.abs(qb.x-qa.x-dx)>1e-6||Math.abs(qb.y-qa.y-dy)>1e-6)exact=false;
     }
     if(LAYERS.some(x=>x!==layer&&layerSig(a.list[i],x)!==layerSig(b.list[i],x)))siblingFrames++;
    }
    return {framesWith,primitivesChecked:checked,siblingFrames,exact};
   };
   for(const k of LAYERS){
    const r=check(k,25,15);
    add('offset.'+k,'A layer XY offset translates only that layer by the requested amount',
     r,r.framesWith>0&&r.primitivesChecked>0&&r.exact&&r.siblingFrames===0);
   }
  }
  // ---- seam behavior -------------------------------------------------------
  {
   const p=H.compile(base),end=p.settings.durationFrames/60;
   const start=p.sample(0),mid=p.sample(end/2),wrap=p.sample(end),beyond=p.sample(end+3/60),after=p.sample(3/60);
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
   const births=c=>H.compile(c).schedules[0].motes.births.map(b=>[b.id,b.frame]);
   const rate=births(base),intervalBirths=births(Object.assign(clone(base),{frequencySource:'interval',intervalFrames:6}));
   add('mode.frequency','Rate and interval frequency sources schedule different mote birth times',
    {rate:rate.slice(0,5),interval:intervalBirths.slice(0,5),rateCount:rate.length,intervalCount:intervalBirths.length},
    rate.length>0&&intervalBirths.length>0&&!eq(rate,intervalBirths));
  }
  {
   const anchors=m=>{const c=clone(base);c.distribution=m;
    return H.compile(c).schedules[0].motes.anchors.slice(0,8).map(a=>round(a.x)+','+round(a.y));};
   const even=anchors('even'),random=anchors('random'),stratified=anchors('stratified'),clustered=anchors('clustered');
   add('mode.distribution','Even, random, stratified and clustered distributions place different origins',
    {even,random,stratified,clustered},
    even.length>0&&!eq(even,random)&&!eq(even,stratified)&&!eq(even,clustered));
  }
  {
   const c=clone(base);pulse(c);
   const mk=r=>{const x=clone(c);x.pulseRate=r;return x;};
   const one=H.compile(mk(1.1)),three=H.compile(mk(3)),zero=H.compile(mk(0));
   const radius=p=>p.sample(.1).emitters[0].layers.pulse.map(q=>round(q.radius));
   add('mode.pulse','The pulse ring exists only for a positive rate and its radius follows the quantized phase',
    {requested:one.requestedHz,effective:one.effectiveHz,radiusOne:radius(one),radiusThree:radius(three),radiusZero:radius(zero)},
    one.requestedHz===1.1&&one.effectiveHz===1&&three.effectiveHz===3&&
     radius(one).length>0&&radius(three).length>0&&!eq(radius(one),radius(three))&&radius(zero).length===0);
  }
  {
   const c=clone(base),d=clone(c);
   d.emitters[0].layers.motes.blend='multiply';
   const a=H.compile(c).sample(0),b=H.compile(d).sample(0);
   add('mode.blend','The layer blend mode is carried into the sampled primitive assignment',
    {motes:a.emitters[0].layers.motes[0]?.blend??null,multiply:b.emitters[0].layers.motes[0]?.blend??null,
     glow:a.emitters[0].layers.glow[0]?.blend??null},
    a.emitters[0].layers.motes.length>0&&b.emitters[0].layers.motes.length>0&&
     a.emitters[0].layers.motes[0].blend==='add'&&b.emitters[0].layers.motes[0].blend==='multiply'&&
     a.emitters[0].layers.glow[0].blend==='normal');
  }
  // ---- extremes ------------------------------------------------------------
  {
   const c=H.defaults();
   Object.assign(c,{durationFrames:120,pulseRate:9,glowRadius:250,particleRate:120,moteSize:20,
    glowStrength:2,lifetimeFrames:60,riseSpeed:250,spacingPx:2,minGapPx:2,maxGapPx:140,
    spatialJitter:.45,timeJitter:.45,burstEnabled:true,burstRate:12,burstCount:4,burstDelayFrames:.01,
    driftPx:100,quality:'high',distribution:'clustered',style:'magical'});
   pulse(c);
   c.emitters=[0,1,2,3].map(i=>{const e=clone(c.emitters[0]);e.id='healing'+(i+1);e.seed=1033+i*137;return e;});
   const p=H.compile(c);
   let finite=true,alphaOk=true,maxCost=0,perLayer={};
   for(const f of [0,2,9,17,30,45,58,100,119]){
    const s=p.sample(f/60);maxCost=Math.max(maxCost,s.cost);
    for(const e of s.emitters)for(const k of LAYERS){let n=0;for(const q of e.layers[k]){n++;
     if(![q.x,q.y,q.radius,q.rotation,...q.rgba].every(Number.isFinite))finite=false;
     if(!(q.rgba[3]>=0&&q.rgba[3]<=1))alphaOk=false;}
     perLayer[k]=Math.max(perLayer[k]||0,n);}
   }
   add('extremes.high','Maximum settings stay finite, alpha-bounded and inside the published high budget',
    {reserved:p.reserved,budget:BUDGETS.high,finite,alphaOk,maxCost,perLayer,emitters:c.emitters.length},
    finite&&alphaOk&&maxCost>0&&p.reserved>0&&p.reserved<=BUDGETS.high&&maxCost<=p.reserved);
  }
  {
   const c=H.defaults();
   Object.assign(c,{durationFrames:2,lifetimeFrames:1,particleRate:0,pulseRate:0,glowStrength:0,
    spacingPx:140,minGapPx:140,maxGapPx:140,burstEnabled:false});
   const p=H.compile(c),s=p.sample(0);
   let finite=true,alphaOk=true,primitives=0;
   for(const k of LAYERS)for(const q of s.emitters[0].layers[k]){primitives++;
    if(![q.x,q.y,q.radius,q.rotation,...q.rgba].every(Number.isFinite))finite=false;
    if(!(q.rgba[3]>=0&&q.rgba[3]<=1))alphaOk=false;}
   add('extremes.low','Minimum settings stay finite and suppress every visible primitive',
    {reserved:p.reserved,primitives,finite,alphaOk},finite&&alphaOk&&primitives===0&&p.reserved<=BUDGETS.low);
  }
  return out;
 }
 return {audit};
});
