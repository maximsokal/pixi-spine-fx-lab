'use strict';
// EARTH-04 Falling Leaves: parameter-specific numerical witnesses measured from
// the real FxLeaves sampling output (FxLeaves.normalize + FxLeaves.sample).
// Never hashes settings: every witness compares measured particle positions,
// rotations, sizes, tints, alphas, blends, counts, lanes or schedule endpoints.
// H = helpers over the leaves modules (see test_leaves_browser.py):
//   defaults()        -> FxLeaves.defaults()
//   layers()          -> ['foreground','background','gusts']
//   budgets()         -> FxLeaves.BUDGETS
//   compile(cfg, a?)  -> {settings, sample(seconds)} over FxLeaves.sample
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxLeavesWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v)),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const round=v=>Number.isFinite(v)?Math.round(v*1e6)/1e6:null;
 const FPS=60,PERIOD=2;
 const TIMES=[0,1,2,5,10,20,30,45,60,75,90,105,119].map(f=>f/FPS);
 // Exactly the 24 scalar keys declared by the falling-leaves blueprint, in
 // blueprint order.
 const PARAMETERS=['leafRate','leafSize','fallSpeed','windSpeed','tumble','shapeVariance','lifetime',
  'flutterAmplitude','flutterFrequency','fieldWidth','gustRate','spatialGap','minGap','spatialJitter',
  'timeJitter','spawnDelay','burstCount','burstDelay','seed','spatialMode','timingMode','quality','style',
  'spacingCurveEnabled'];
 function setCurve(c,key,points){c[key].keys=points.map(([x,y],i)=>({id:'k'+i,x,y,mode:'linear'}));}
 function audit(H,settings){
  const keys=new Set(),out=[],add=(id,expected,actual,pass)=>{
   if(keys.has(id))throw Error('duplicate witness '+id);
   keys.add(id);
   out.push({id,kind:'numeric',expected,actual:JSON.parse(JSON.stringify(actual)),tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});
  };
  const base=clone(settings&&settings.emitters?settings:H.defaults());
  const layers=H.layers();
  // Exact per-particle signature: aggregate sums can coincide for symmetric
  // layouts, so changed frames compare the sampled primitives directly.
  const primSig=p=>[p.id,round(p.x),round(p.y),round(p.rotation),round(p.width),round(p.height),
   round(p.shape),p.tint,round(p.alpha),p.blend];
  const total=s=>layers.reduce((n,k)=>n+s.emitters.reduce((m,e)=>m+(e.layers[k]||[]).length,0),0);
  const layerSig=(s,k)=>JSON.stringify(s.emitters.flatMap(e=>(e.layers[k]||[]).map(primSig)));
  const frameSig=s=>layers.map(k=>layerSig(s,k)).join('|');
  const counts=s=>Object.fromEntries(layers.map(k=>[k,s.emitters.reduce((n,e)=>n+(e.layers[k]||[]).length,0)]));
  function frames(cfg,times=TIMES,anchors){const p=H.compile(cfg,anchors);return {plan:p,list:times.map(t=>p.sample(t))};}
  function diff(a,b){
   let changed=0;
   for(let i=0;i<a.list.length;i++)if(frameSig(a.list[i])!==frameSig(b.list[i]))changed++;
   return {changedFrames:changed,sampledFrames:a.list.length};
  }
  const gustsOn=c=>{c.emitters[0].layers.gusts.enabled=true;};
  const burstMode=c=>{c.timingMode='burst';};
  // ---- scalar parameters: one witness per blueprint key -------------------
  const cases=new Map();
  const addCase=(k,v,prepare=()=>{})=>{if(cases.has(k))throw Error('duplicate '+k);cases.set(k,{v,prepare});};
  for(const [k,args] of Object.entries({
   leafRate:[40],leafSize:[30],fallSpeed:[140],windSpeed:[-100],tumble:[300],shapeVariance:[.9],
   lifetime:[1],flutterAmplitude:[60],flutterFrequency:[6],fieldWidth:[200],gustRate:[10,gustsOn],
   spatialGap:[8],minGap:[20],spatialJitter:[.4],timeJitter:[.4],spawnDelay:[.5],
   burstCount:[8,burstMode],burstDelay:[.2,burstMode],seed:[12345],spatialMode:['clustered'],
   timingMode:['burst'],style:['magical'],
   spacingCurveEnabled:[true,c=>setCurve(c,'spacingCurve',[[0,5],[1,120]])]
  }))addCase(k,...args);
  if(PARAMETERS.length!==cases.size+1||PARAMETERS.some(k=>k!=='quality'&&!cases.has(k)))throw Error('parameter coverage mismatch');
  for(const key of PARAMETERS){
   let actual,pass=false;
   try{
    if(key==='style'){
     // Style selects the real palette: measure the three sampled tint sets.
     const styles=['natural','stylized','magical'];
     const tints=Object.fromEntries(styles.map(st=>{const c=clone(base);c.style=st;c.palette=H.palette(st);
      const s=H.compile(c).sample(1);return [st,[...new Set(s.emitters.flatMap(e=>layers.flatMap(k=>(e.layers[k]||[]).map(p=>p.tint))))]];}));
     actual={tints:Object.fromEntries(styles.map(st=>[st,tints[st].slice(0,4)])),distinct:new Set(styles.map(st=>tints[st].join(','))).size};
     pass=styles.every(st=>tints[st].length>0)&&new Set(styles.map(st=>tints[st].join(','))).size===3;
    }else if(key==='quality'){
     // The quality mode selects the real primitive budget: a field above the
     // low budget must be rejected by low and accepted by balanced/high.
     const c=clone(base);Object.assign(c,{leafRate:50,lifetime:4});c.emitters[0].layers.gusts.enabled=false;
     const measure=q=>{const p=H.compile({...clone(c),quality:q});const s=p.sample(0.5);return total(s);};
     let lowError=null,lowCount=null;
     try{lowCount=measure('low');}catch(e){lowError=String(e.message||e);}
     const balanced=measure('balanced'),high=measure('high'),budgets=H.budgets();
     actual={lowError,lowCount,balanced,high,budgets:{low:budgets.low,balanced:budgets.balanced,high:budgets.high}};
     pass=!!lowError&&balanced>budgets.low&&balanced<=budgets.balanced&&high===balanced&&high>0;
    }else{
     const {v,prepare}=cases.get(key);
     const c=clone(base);prepare(c);
     const d=clone(c);d[key]=v;
     actual=diff(frames(c),frames(d));
     pass=actual.changedFrames>0;
    }
   }catch(e){actual={error:String(e.message||e)};}
   add('parameter.'+key,'Changing the scalar changes sampled geometry, colour, visibility, schedule or budget',actual,pass);
  }
  // ---- per-layer independence ---------------------------------------------
  {
   const probe=()=>{const c=clone(base);gustsOn(c);return c;};
   const a=frames(probe());
   for(const k of layers){
    const off=probe();off.emitters[0].layers[k].enabled=false;
    const b=frames(off);
    let ownOn=0,ownOff=0,siblingFrames=0;
    for(let i=0;i<a.list.length;i++){
     const on=a.list[i].emitters.reduce((n,e)=>n+(e.layers[k]||[]).length,0);
     const of=b.list[i].emitters.reduce((n,e)=>n+(e.layers[k]||[]).length,0);
     ownOn+=on;ownOff+=of;
     if(layers.some(x=>x!==k&&layerSig(a.list[i],x)!==layerSig(b.list[i],x)))siblingFrames++;
    }
    add('layer.'+k,'Disabling a layer removes only its primitives',{ownOn,ownOff,siblingFrames},
     ownOn>0&&ownOff===0&&siblingFrames===0);
   }
  }
  // ---- XY offset isolation -------------------------------------------------
  {
   const probe=()=>{const c=clone(base);gustsOn(c);return c;};
   const a=frames(probe());
   const results={};
   for(const k of layers){
    const moved=probe();moved.emitters[0].layers[k].x+=25;moved.emitters[0].layers[k].y+=15;
    const b=frames(moved);
    let framesWith=0,checked=0,siblingFrames=0,exact=true;
    for(let i=0;i<a.list.length;i++){
     for(const x of layers){
      const pa=a.list[i].emitters.flatMap(e=>e.layers[x]||[]),pb=b.list[i].emitters.flatMap(e=>e.layers[x]||[]);
      if(x!==k){
       if(layerSig(a.list[i],x)!==layerSig(b.list[i],x))siblingFrames++;
       continue;
      }
      if(pa.length!==pb.length){exact=false;continue;}
      if(pa.length)framesWith++;
      for(let j=0;j<pa.length;j++){
       checked++;const qa=pa[j],qb=pb[j];
       if(qa.id!==qb.id||qa.tint!==qb.tint||qa.blend!==qb.blend||Math.abs(qa.alpha-qb.alpha)>1e-9||
        Math.abs(qa.rotation-qb.rotation)>1e-6||
        Math.abs(qb.x-qa.x-25)>1e-6||Math.abs(qb.y-qa.y-15)>1e-6)exact=false;
      }
     }
    }
    results[k]={framesWith,particlesChecked:checked,siblingFrames,exact};
   }
   const emitterMoved=probe();emitterMoved.emitters[0].x+=10;emitterMoved.emitters[0].y-=20;
   const b=frames(emitterMoved);
   let emitterExact=true,emitterChecked=0;
   for(let i=0;i<a.list.length;i++)for(const k of layers){
    const pa=a.list[i].emitters.flatMap(e=>e.layers[k]||[]),pb=b.list[i].emitters.flatMap(e=>e.layers[k]||[]);
    if(pa.length!==pb.length){emitterExact=false;continue;}
    for(let j=0;j<pa.length;j++){emitterChecked++;
     if(Math.abs(pb[j].x-pa[j].x-10)>1e-6||Math.abs(pb[j].y-pa[j].y+20)>1e-6)emitterExact=false;}
   }
   add('offset.xy','A layer XY offset translates only that layer by the requested amount',{layers:results,emitter:{particlesChecked:emitterChecked,exact:emitterExact}},
    Object.values(results).every(r=>r.framesWith>0&&r.particlesChecked>0&&r.exact&&r.siblingFrames===0)&&emitterChecked>0&&emitterExact);
  }
  // ---- loop seam -----------------------------------------------------------
  {
   const p=H.compile(base);
   const start=p.sample(0),period=p.sample(PERIOD),before=p.sample(PERIOD-1/FPS),after=p.sample(1/FPS),wrapped=p.sample(PERIOD+1/FPS);
   add('seam.loop','The periodic sample at 2 s matches the start exactly and the seam continues motion instead of resetting',
    {startParticles:total(start),periodParticles:total(period),exactMatch:frameSig(start)===frameSig(period),
     wrappedMatch:frameSig(after)===frameSig(wrapped),beforeSeamDiffers:frameSig(before)!==frameSig(start),
     beforeSeamParticles:total(before)},
    total(start)>0&&frameSig(start)===frameSig(period)&&frameSig(after)===frameSig(wrapped)&&
     frameSig(before)!==frameSig(start)&&total(before)>0);
  }
  // ---- mode distinctions ---------------------------------------------------
  {
   const modes=['even','stratified','random','clustered'];
   const sigs=Object.fromEntries(modes.map(m=>{const c=clone(base);c.spatialMode=m;return [m,layerSig(H.compile(c).sample(0.5),'foreground')];}));
   add('mode.spatial','Even, stratified, random and clustered placement put leaves at different distances',
    {counts:Object.fromEntries(modes.map(m=>[m,JSON.parse(sigs[m]).length])),distinct:new Set(modes.map(m=>sigs[m])).size},
    Object.values(sigs).every(v=>JSON.parse(v).length>0)&&new Set(modes.map(m=>sigs[m])).size===4);
  }
  {
   const modes=['uniform','custom','clustered','burst'];
   const sigs=Object.fromEntries(modes.map(m=>{const c=clone(base);c.timingMode=m;c.timeJitter=.4;
    setCurve(c,'rateCurve',[[0,.2],[.5,3],[1,.2]]);
    return [m,layerSig(H.compile(c).sample(0.25),'foreground')];}));
   add('mode.timing','Uniform, custom, clustered and burst timing schedule different events',
    {counts:Object.fromEntries(modes.map(m=>[m,JSON.parse(sigs[m]).length])),distinct:new Set(modes.map(m=>sigs[m])).size},
    Object.values(sigs).every(v=>JSON.parse(v).length>0)&&new Set(modes.map(m=>sigs[m])).size===4);
  }
  {
   const styles=['natural','stylized','magical'];
   const tints=Object.fromEntries(styles.map(st=>{const c=clone(base);c.style=st;c.palette=H.palette(st);
    const s=H.compile(c).sample(1);return [st,[...new Set(s.emitters.flatMap(e=>layers.flatMap(k=>(e.layers[k]||[]).map(p=>p.tint))))]];}));
   add('mode.style','Each style palette samples a distinct set of leaf tints',
    {tints:Object.fromEntries(styles.map(st=>[st,tints[st].slice(0,4)])),distinct:new Set(styles.map(st=>tints[st].join(','))).size},
    styles.every(st=>tints[st].length>0)&&new Set(styles.map(st=>tints[st].join(','))).size===3);
  }
  {
   const normal=clone(base),additive=clone(base);
   additive.emitters[0].layers.foreground.blend='add';
   const a=H.compile(normal).sample(0.5).emitters[0].layers.foreground[0]?.blend??null;
   const b=H.compile(additive).sample(0.5).emitters[0].layers.foreground[0]?.blend??null;
   add('mode.blend','The layer blend mode is carried into the sampled particle assignment',{normal:a,additive:b},
    a==='normal'&&b==='add');
  }
  {
   const world=H.compile(base).sample(0.5);
   const anchor={x:100,y:50,rotation:0};
   const explicit=H.compile(base,{emitter1:anchor}).sample(0.5);
   const missing=clone(base);missing.emitters[0].anchor.type='bone';missing.emitters[0].anchor.name='root';
   const absent=H.compile(missing).sample(0.5);
   let exact=true,checked=0;
   for(let i=0;i<world.emitters.length;i++)for(const k of layers){
    const pa=world.emitters[i].layers[k]||[],pb=explicit.emitters[i].layers[k]||[];
    if(pa.length!==pb.length){exact=false;continue;}
    for(let j=0;j<pa.length;j++){checked++;
     if(Math.abs(pb[j].x-pa[j].x-(anchor.x-256))>1e-6||Math.abs(pb[j].y-pa[j].y-(anchor.y+16))>1e-6)exact=false;}
   }
   add('mode.anchor','World, explicit skeleton and missing-bone anchor types resolve independently',
    {worldParticles:total(world),explicitParticles:total(explicit),explicitChecked:checked,explicitExact:exact,
     missingParticles:total(absent),missingDiagnostics:absent.diagnostics.map(d=>d.code)},
    total(world)>0&&total(explicit)===total(world)&&checked>0&&exact&&
     total(absent)===0&&absent.diagnostics.some(d=>d.code==='missing-anchor'));
  }
  // ---- extremes ------------------------------------------------------------
  {
   const c=H.defaults();
   Object.assign(c,{leafRate:80,leafSize:40,fallSpeed:230,windSpeed:140,tumble:360,shapeVariance:1,
    lifetime:8,flutterAmplitude:100,flutterFrequency:8,fieldWidth:512,gustRate:20,spatialGap:120,
    minGap:120,spatialJitter:.45,timeJitter:.45,spawnDelay:2,burstCount:16,burstDelay:.5,
    seed:2147483647,spatialMode:'clustered',timingMode:'burst',quality:'high',style:'magical',spacingCurveEnabled:true});
   for(const l of Object.values(c.emitters[0].layers))l.enabled=true;
   const p=H.compile(c);
   let finite=true,alphaOk=true,maxTotal=0,perLayer={};
   for(const f of [0,2,9,17,30,45,58,100,119]){
    const s=p.sample(f/60);let t=0;
    for(const k of layers){let n=0;for(const q of s.emitters.flatMap(e=>e.layers[k]||[])){n++;
     if(![q.x,q.y,q.rotation,q.width,q.height,q.shape,q.alpha].every(Number.isFinite))finite=false;
     if(!(q.alpha>=0&&q.alpha<=1))alphaOk=false;}
     perLayer[k]=Math.max(perLayer[k]||0,n);t+=n;}
    maxTotal=Math.max(maxTotal,t);
   }
   add('extremes.high','Maximum settings stay finite, alpha-bounded and inside the high quality budget',
    {budget:H.budgets().high,finite,alphaOk,maxTotal,perLayer},finite&&alphaOk&&maxTotal>0&&maxTotal<=H.budgets().high);
  }
  {
   const c=H.defaults();
   Object.assign(c,{leafRate:0,leafSize:6,fallSpeed:5,windSpeed:-140,tumble:0,shapeVariance:0,lifetime:.25,
    flutterAmplitude:0,flutterFrequency:0,fieldWidth:120,gustRate:0,spatialGap:5,minGap:5,spatialJitter:0,
    timeJitter:0,spawnDelay:0,burstCount:1,burstDelay:0,seed:-2147483648,spatialMode:'even',timingMode:'uniform',
    quality:'low',style:'natural',spacingCurveEnabled:false});
   for(const l of Object.values(c.emitters[0].layers))l.enabled=true;
   const p=H.compile(c);
   let finite=true,primitives=0;
   for(const f of [0,1]){const s=p.sample(f/60);primitives+=total(s);
    for(const k of layers)for(const q of s.emitters.flatMap(e=>e.layers[k]||[]))
     if(![q.x,q.y,q.rotation,q.width,q.height,q.alpha].every(Number.isFinite))finite=false;}
   add('extremes.low','Minimum settings stay finite and suppress every visible primitive',{primitives,finite},
    finite&&primitives===0);
  }
  return out;
 }
 return {audit};
});
