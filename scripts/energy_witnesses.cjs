'use strict';
// GAME-04 Energy Projectile: parameter-specific numerical witnesses measured from
// the real FxEnergyProjectile sampling output. Never hashes settings: every
// witness compares measured primitive counts, positions, widths, alphas,
// distances, anchors or lifecycle endpoints.
// H = helpers over the energy modules:
// defaults/compile/layers/authoring/anchors/context (see test_energy_browser.py).
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxEnergyWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v)),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const round=v=>Number.isFinite(v)?Math.round(v*1e6)/1e6:null;
 // Float-tolerant structural equality: wraps at the loop seam can differ by one ULP.
 const eqRound=(a,b)=>JSON.stringify(a,(k,v)=>typeof v==='number'?round(v):v)===JSON.stringify(b,(k,v)=>typeof v==='number'?round(v):v);
 const LAYERS=['core','ribbon','orbit'];
 const BUDGETS={low:256,balanced:1024,high:2048};
 const TIMES=Array.from({length:40},(_,i)=>i/60);
 // Exactly the 83 scalar keys declared by the energy-projectile blueprint, in
 // blueprint order.
 const PARAMETERS=[
  'smoothing','durationFrames','chargeFrames','fadeFrames','coreRadius','travelSpeed','tailLength','trailGap','glow','particleRate','trailRate','orbitGap','orbitPulseHz','orbitLifeFrames','trailLifeFrames','particleSize','trailWidth','intervalFrames','minIntervalFrames','timeJitter','burstCount','burstDelayFrames','minGap','maxGap','spatialJitter','mode','quality','frequencySource','emissionMode','distribution','spacingCurveEnabled','trajectory.closed','emitters.0.enabled','emitters.0.anchor.type','emitters.0.anchor.space','emitters.0.anchor.x','emitters.0.anchor.y','emitters.0.anchor.rotation','emitters.0.layers.core.enabled','emitters.0.layers.core.visible','emitters.0.layers.core.x','emitters.0.layers.core.y','emitters.0.layers.core.rotation','emitters.0.layers.core.delayFrames','emitters.0.layers.core.seed','emitters.0.layers.core.opacity','emitters.0.layers.core.blend','emitters.0.layers.core.order','emitters.0.layers.core.anchor.type','emitters.0.layers.core.anchor.space','emitters.0.layers.core.anchor.x','emitters.0.layers.core.anchor.y','emitters.0.layers.core.anchor.rotation','emitters.0.layers.ribbon.enabled','emitters.0.layers.ribbon.visible','emitters.0.layers.ribbon.x','emitters.0.layers.ribbon.y','emitters.0.layers.ribbon.rotation','emitters.0.layers.ribbon.delayFrames','emitters.0.layers.ribbon.seed','emitters.0.layers.ribbon.opacity','emitters.0.layers.ribbon.blend','emitters.0.layers.ribbon.order','emitters.0.layers.ribbon.anchor.type','emitters.0.layers.ribbon.anchor.space','emitters.0.layers.ribbon.anchor.x','emitters.0.layers.ribbon.anchor.y','emitters.0.layers.ribbon.anchor.rotation','emitters.0.layers.orbit.enabled','emitters.0.layers.orbit.visible','emitters.0.layers.orbit.x','emitters.0.layers.orbit.y','emitters.0.layers.orbit.rotation','emitters.0.layers.orbit.delayFrames','emitters.0.layers.orbit.seed','emitters.0.layers.orbit.opacity','emitters.0.layers.orbit.blend','emitters.0.layers.orbit.order','emitters.0.layers.orbit.anchor.type','emitters.0.layers.orbit.anchor.space','emitters.0.layers.orbit.anchor.x','emitters.0.layers.orbit.anchor.y','emitters.0.layers.orbit.anchor.rotation'
 ];
 function audit(H,settings){
  const keys=new Set(),out=[],add=(id,expected,actual,pass)=>{
   if(keys.has(id))throw Error('duplicate witness '+id);
   keys.add(id);
   out.push({id,kind:'numeric',expected,actual:JSON.parse(JSON.stringify(actual)),tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});
  };
  const base=clone(settings);
  let context=null;const ctx=()=>context||(context=H.context());
  function frames(c,times=TIMES){
   const p=H.compile(c),poses=H.anchors().resolvePoses(p.settings,ctx()).poses;
   return {plan:p,list:times.map(t=>p.sample(t,poses))};
  }
  const cost=s=>LAYERS.reduce((n,k)=>n+s[k].length,0);
  function diff(a,b,scope){
   let changed=0,unintended=0;
   for(let i=0;i<a.list.length;i++){
    const x=a.list[i],y=b.list[i];
    if(LAYERS.some(k=>(!scope||scope===k)&&!eq(x[k],y[k])))changed++;
    if(scope&&LAYERS.some(k=>scope!==k&&!eq(x[k],y[k])))unintended++;
   }
   return {changedFrames:changed,unintendedSiblingFrames:unintended,sampledFrames:a.list.length};
  }
  function quality(){
   const c=H.defaults();c.durationFrames=120;c.particleRate=120;c.orbitLifeFrames=120;c.burstCount=1;
   c.emitters.push(H.newEmitter?H.newEmitter('b',2):Object.assign(clone(c.emitters[0]),{id:'b',layers:clone(c.emitters[0].layers)}));
   for(const e of c.emitters){e.layers.core.enabled=false;e.layers.ribbon.enabled=false;}
   const balanced=H.compile(c),high=H.compile(Object.assign(clone(c),{quality:'high'}));let rejected=false;
   try{H.compile(Object.assign(clone(c),{quality:'low'}));}catch(e){if(!/budget/.test(e.message))throw e;rejected=true;}
   const actual={primitiveBound:balanced.meta.primitiveBound,lowLimit:BUDGETS.low,balancedLimit:BUDGETS.balanced,
    lowRejected:rejected,highSame:eq(balanced.sample(.2),high.sample(.2))};
   return {actual,pass:rejected&&actual.primitiveBound>actual.lowLimit&&actual.primitiveBound<=actual.balancedLimit&&actual.highSame};
  }
  // ---- scalar parameters: one witness per blueprint key -------------------
  const cases=new Map();
  const addCase=(key,value,prepare=()=>{},scope=null)=>{if(cases.has(key))throw Error('duplicate '+key);cases.set(key,{value,prepare,scope});};
  const E='emitters.0.',layer=(c,k)=>c.emitters[0].layers[k];
  const interval=c=>{c.frequencySource='interval';},distance=c=>{c.emissionMode='distance';};
  const burst=c=>{c.burstCount=3;},spacing=c=>{distance(c);for(const k of c.curves.spacing.keys)k.y=20;};
  const closedShape=c=>{c.trajectory.segments=[{p0:[0,0],p1:[80,0],p2:[0,80],p3:[0,0]}];c.travelSpeed=0;};
  const fields={
   smoothing:[0,c=>{c.trajectory.segments=[{p0:[0,0],p1:[40,0],p2:[60,0],p3:[80,0]},{p0:[80,0],p1:[80,20],p2:[80,60],p3:[80,90]}];c.travelSpeed=500;c.durationFrames=60;}],
   durationFrames:[60],chargeFrames:[10],fadeFrames:[12],coreRadius:[35],travelSpeed:[0],
   tailLength:[30],trailGap:[19,distance],glow:[0],particleRate:[36],trailRate:[36],orbitGap:[37],
   orbitPulseHz:[6],orbitLifeFrames:[12],trailLifeFrames:[7],particleSize:[5],trailWidth:[12],
   intervalFrames:[7,interval],minIntervalFrames:[9],timeJitter:[.3],burstCount:[3],burstDelayFrames:[3,burst],
   minGap:[23,distance],maxGap:[4,distance],spatialJitter:[.4,distance],mode:['flightLoop',closedShape],
   frequencySource:['interval',c=>{c.intervalFrames=7;}],emissionMode:['distance'],distribution:['random',distance],
   spacingCurveEnabled:[true,spacing],'trajectory.closed':[true,closedShape]
  };
  for(const [key,args] of Object.entries(fields))addCase(key,...args);
  addCase('quality',null);
  addCase(E+'enabled',false);
  addCase(E+'anchor.type','bone',c=>{c.emitters[0].anchor.name='weapon';});
  const boneAnchor=a=>Object.assign(a,{type:'bone',name:'weapon',space:'world',x:20,y:10});
  addCase(E+'anchor.space','local',c=>boneAnchor(c.emitters[0].anchor));
  addCase(E+'anchor.x',300);addCase(E+'anchor.y',300);addCase(E+'anchor.rotation',37);
  for(const k of LAYERS){
   const prefix=E+'layers.'+k+'.';
   for(const [name,value] of [['enabled',false],['visible',false],['x',25],['y',30],['rotation',37],['delayFrames',7],['seed',4119+LAYERS.indexOf(k)],['opacity',.4],['blend',k==='ribbon'?'add':'normal'],['order',k==='ribbon'?'front':'behind']])
    addCase(prefix+name,value,name==='seed'&&k==='ribbon'?c=>{c.timeJitter=.3;c.spatialJitter=.2;}:()=>{},k);
   addCase(prefix+'anchor.type','world',()=>{},k);
   addCase(prefix+'anchor.space','local',c=>boneAnchor(layer(c,k).anchor),k);
   for(const [name,value] of [['x',80],['y',90],['rotation',37]])addCase(prefix+'anchor.'+name,value,()=>{},k);
  }
  if(PARAMETERS.length!==cases.size||PARAMETERS.some(k=>!cases.has(k)))throw Error('parameter coverage mismatch');
  const get=(o,key)=>key.split('.').reduce((v,k)=>v[k],o);
  const set=(o,key,value)=>{const p=key.split('.'),k=p.pop();p.reduce((v,k)=>v[k],o)[k]=value;};
  for(const key of PARAMETERS){
   const entry=cases.get(key);let actual,pass=false;
   try{
    if(key==='quality'){const q=quality();actual=q.actual;pass=q.pass;}
    else{
     const a=H.defaults();entry.prepare(a);const b=clone(a),before=get(a,key);
     if(eq(before,entry.value))throw Error('mutation is unchanged');
     set(b,key,entry.value);const coupled=key==='mode'||key==='trajectory.closed';
     if(coupled){b.mode='flightLoop';b.trajectory.closed=true;}
     const x=frames(a),y=frames(b),d=diff(x,y,entry.scope);
     actual={before,after:entry.value,...d};
     if(coupled){actual.coupledKeys=['mode','trajectory.closed'];let rejected=false;const invalid=clone(a);set(invalid,key,entry.value);
      try{H.compile(invalid);}catch(e){if(!/path\/mode mismatch/.test(e.message))throw e;rejected=true;}actual.isolatedInvalidRejected=rejected;
      pass=d.changedFrames>0&&d.unintendedSiblingFrames===0&&rejected;}
     else pass=d.changedFrames>0&&d.unintendedSiblingFrames===0;
    }
   }catch(e){actual={error:String(e.message||e)};}
   add('parameter.'+key,
    key==='quality'?'Quality selects the published primitive budget and rejects plans above it':
    key==='mode'?'The lifecycle mode and the closed trajectory are a paired invariant: valid pairs sample, isolated invalid pairs reject':
    key==='trajectory.closed'?'Closing the trajectory is only valid together with the flight loop and changes the sampled output':
    'Changing the scalar changes sampled geometry, colour, visibility, events, widths, anchors or render assignment',actual,pass);
  }
  // ---- per-layer independence ---------------------------------------------
  for(const k of LAYERS){
   const off=clone(base);off.emitters[0].layers[k].enabled=false;
   const a=frames(base),b=frames(off);
   let ownOn=0,ownOff=0,siblingFrames=0;
   for(let i=0;i<a.list.length;i++){
    ownOn+=a.list[i][k].length;ownOff+=b.list[i][k].length;
    if(LAYERS.some(x=>x!==k&&!eq(a.list[i][x],b.list[i][x])))siblingFrames++;
   }
   add('layer.'+k,'Disabling a layer removes only its primitives',{ownOn,ownOff,siblingFrames},
    ownOn>0&&ownOff===0&&siblingFrames===0);
  }
  // ---- XY offset isolation ------------------------------------------------
  for(const k of LAYERS){
   const shifted=clone(base);shifted.emitters[0].layers[k].x+=25;
   const a=frames(base),b=frames(shifted);
   let framesWith=0,checked=0,siblingFrames=0,exact=true;
   for(let i=0;i<a.list.length;i++){
    const pa=a.list[i][k],pb=b.list[i][k];
    if(pa.length!==pb.length){exact=false;continue;}
    if(pa.length)framesWith++;
    for(let j=0;j<pa.length;j++){
     checked++;
     const qa=pa[j],qb=pb[j];
     if(qa.kind!==qb.kind||!eq(qa.rgba,qb.rgba)||Math.abs((qb.radius??0)-(qa.radius??0))>1e-9){exact=false;continue;}
     if(qa.kind==='ribbon'){
      if(qa.sections.length!==qb.sections.length){exact=false;continue;}
      for(let q=0;q<qa.sections.length;q++)if(Math.abs(qb.sections[q].x-qa.sections[q].x-25)>1e-6||Math.abs(qb.sections[q].y-qa.sections[q].y)>1e-6)exact=false;
      for(let q=0;q<qa.positions.length;q+=2)if(Math.abs(qb.positions[q]-qa.positions[q]-25)>1e-6||Math.abs(qb.positions[q+1]-qa.positions[q+1])>1e-6)exact=false;
     }else if(Math.abs(qb.x-qa.x-25)>1e-6||Math.abs(qb.y-qa.y)>1e-6)exact=false;
    }
    if(LAYERS.some(x=>x!==k&&!eq(a.list[i][x],b.list[i][x])))siblingFrames++;
   }
   add('offset.'+k,'A layer x offset translates only that layer by the requested amount',
    {framesWith,primitivesChecked:checked,siblingFrames,exact},
    framesWith>0&&checked>0&&exact&&siblingFrames===0);
  }
  // ---- seam behavior -------------------------------------------------------
  {
   const p=H.compile(base),end=p.meta.duration;
   const start=p.sample(0),mid=p.sample(end/2),wrap=p.sample(end),beyond=p.sample(end+3/60);
   add('seam.oneshot','The one-shot is transparent at both included endpoints and visible in the middle',
    {duration:round(end),startPrimitives:cost(start),midPrimitives:cost(mid),endPrimitives:cost(wrap),beyondPrimitives:cost(beyond)},
    cost(start)===0&&cost(mid)>0&&cost(wrap)===0&&cost(beyond)===0);
  }
  {
   const loop=H.authoring().mode(base,'flightLoop'),p=H.compile(loop),end=p.meta.duration;
   const start=p.sample(0),wrap=p.sample(end),beyond=p.sample(end+3/60),after=p.sample(3/60);
   add('seam.loop','The flight loop wraps exactly at its derived duration with no discontinuity',
    {duration:round(end),startEqualsEnd:eqRound(start,wrap),beyondEqualsAfter:eqRound(beyond,after)},
    end>0&&eqRound(start,wrap)&&eqRound(beyond,after));
  }
  // ---- mode distinctions ---------------------------------------------------
  {
   const rate=frames(base),ints=frames(Object.assign(clone(base),{frequencySource:'interval',intervalFrames:5}));
   let rateCount=0,intCount=0;for(const s of rate.list)rateCount+=s.ribbon.length;for(const s of ints.list)intCount+=s.ribbon.length;
   add('mode.frequency','Rate and interval frequency sources schedule different trail births',
    {...diff(rate,ints),ratePrimitives:rateCount,intervalPrimitives:intCount},
    rateCount>0&&intCount>0&&diff(rate,ints).changedFrames>0);
  }
  {
   const time=frames(Object.assign(clone(base),{emissionMode:'time'}));
   const dist=frames(Object.assign(clone(base),{emissionMode:'distance'}));
   const both=frames(Object.assign(clone(base),{emissionMode:'both'}));
   add('mode.emission','Time, distance and both emission modes produce different trail events',
    {timeVsDistance:diff(time,dist).changedFrames,distanceVsBoth:diff(dist,both).changedFrames},
    diff(time,dist).changedFrames>0&&diff(dist,both).changedFrames>0);
  }
  {
   const sample=m=>{const c=clone(base);c.distribution=m;const f=frames(c,[.25]);return f.list[0].orbit.map(p=>round(p.x)+','+round(p.y));};
   const even=sample('even'),random=sample('random'),stratified=sample('stratified'),clustered=sample('clustered');
   add('mode.distribution','Even, random, stratified and clustered distributions place different orbit origins',
    {even:even.slice(0,6),random:random.slice(0,6),stratified:stratified.slice(0,6),clustered:clustered.slice(0,6),
     evenCount:even.length,randomCount:random.length,stratifiedCount:stratified.length,clusteredCount:clustered.length},
    even.length>0&&!eq(even,random)&&!eq(even,stratified)&&!eq(even,clustered));
  }
  {
   const shot=H.compile(base),loop=H.compile(H.authoring().mode(base,'flightLoop'));
   add('mode.lifecycle','The flight loop derives its duration from path length while the one-shot keeps the authored frames',
    {oneShotFrames:shot.meta.frames,oneShotDuration:round(shot.meta.duration),loopFrames:loop.meta.frames,
     loopDuration:round(loop.meta.duration),oneShotMode:shot.settings.mode,loopMode:loop.settings.mode},
    shot.settings.mode==='oneShot'&&loop.settings.mode==='flightLoop'&&
    shot.meta.duration>0&&loop.meta.duration>0&&loop.meta.frames>=6);
  }
  // ---- extremes ------------------------------------------------------------
  {
   const c=H.defaults();
   Object.assign(c,{durationFrames:120,coreRadius:100,travelSpeed:1200,tailLength:320,trailGap:1,glow:2,
    particleRate:60,trailRate:60,orbitGap:1,orbitPulseHz:20,orbitLifeFrames:120,trailLifeFrames:120,
    particleSize:20,trailWidth:200,intervalFrames:.25,timeJitter:.45,burstCount:4,burstDelayFrames:.25,
    minGap:1,maxGap:80,spatialJitter:.45,distribution:'clustered',quality:'high',emissionMode:'both',frequencySource:'interval'});
   const p=H.compile(c);
   let finite=true,alphaOk=true,maxPrimitives=0,perLayer={};
   for(const f of [0,2,9,17,30,60,90,119]){
    const s=p.sample(f/60);let n=0;
    for(const k of LAYERS){let m=0;for(const q of s[k]){m++;n++;
     const nums=q.kind==='ribbon'?[...q.sections.flatMap(x=>[x.x,x.y,x.width,x.angle]),...q.colors]:[q.x,q.y,q.radius,...q.rgba];
     if(!nums.every(Number.isFinite))finite=false;
     if(q.kind!=='ribbon'&&!(q.rgba[3]>=0&&q.rgba[3]<=1))alphaOk=false;
     if(q.kind==='ribbon'&&!q.colors.every((v,i)=>Number.isFinite(v)&&(i%4!==3||(v>=0&&v<=1))))alphaOk=false;}
     perLayer[k]=Math.max(perLayer[k]||0,m);}
    maxPrimitives=Math.max(maxPrimitives,n);
   }
   add('extremes.high','Maximum settings stay finite, alpha-bounded and inside the published high budget',
    {primitiveBound:p.meta.primitiveBound,budget:BUDGETS.high,finite,alphaOk,maxPrimitives,perLayer},
    finite&&alphaOk&&maxPrimitives>0&&p.meta.primitiveBound>0&&p.meta.primitiveBound<=BUDGETS.high);
  }
  {
   const c=H.defaults();
   Object.assign(c,{durationFrames:6,chargeFrames:0,fadeFrames:1,coreRadius:3,travelSpeed:0,tailLength:0,
    trailWidth:0,glow:0,particleRate:0,trailRate:0,orbitGap:80,particleSize:.25,distribution:'even'});
   const p=H.compile(c);
   let finite=true,alphaOk=true,primitives=0,ribbon=0,orbit=0;
   for(const f of [0,1,5]){const s=p.sample(f/60);
    ribbon+=s.ribbon.length;orbit+=s.orbit.length;
    for(const k of LAYERS)for(const q of s[k]){primitives++;
     if(![q.x,q.y,q.radius,...(q.rgba||[])].every(Number.isFinite))finite=false;
     if(q.rgba&&!(q.rgba[3]>=0&&q.rgba[3]<=1))alphaOk=false;}}
   add('extremes.low','Minimum settings stay finite and suppress the ribbon and orbit layers',
    {primitiveBound:p.meta.primitiveBound,primitives,ribbon,orbit,finite,alphaOk},
    finite&&alphaOk&&primitives>0&&ribbon===0&&orbit===0&&p.meta.primitiveBound<=BUDGETS.low);
  }
  return out;
 }
 return {audit};
});
