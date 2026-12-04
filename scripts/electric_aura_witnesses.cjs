'use strict';
// ELEC-03 Electric Aura: parameter-specific numerical witnesses measured from
// the real FxElectricAura sampling output. Never hashes settings: every witness
// compares measured primitive counts, positions, alphas or resolved anchor
// numbers.
// H = helpers over the electric-aura modules:
// defaults/compile/budgets/layers/resolve/context (see test_electric_aura_browser.py).
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxElectricAuraWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v)),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const round=v=>Number.isFinite(v)?Math.round(v*1000)/1000:null;
 const LAYERS=['halo','arcs','sparks'],FPS=60;
 const TIMES=[0,1,2,3,5,7,9,12,15,17,20,25,30,34,38,45,50,55].map(f=>f/FPS);
 const E='emitters.0.';
 // Exactly the 84 scalar keys declared by the electric-aura blueprint, in
 // blueprint order: 33 top-level settings, emitter (6) and 3 layers x 15 fields.
 const PARAMETERS=[
  'durationFrames','fadeFrames','auraRadius','ellipseRatio','arcCount','pulseRate','arcLength',
  'arcWidth','glowStrength','haloWidth','arcLifeFrames','jaggedness','branchChance','branchLengthRatio',
  'intervalFrames','minIntervalFrames','timeJitter','perimeterGap','minGap','maxGap','spatialJitter',
  'sparkRate','sparkTimeJitter','sparkMinIntervalFrames','sparkGap','sparkLifeFrames','sparkSpeed',
  'sparkSize','mode','quality','frequencySource','distribution','spacingCurveEnabled',
  E+'enabled',E+'anchor.type',E+'anchor.space',E+'anchor.x',E+'anchor.y',E+'anchor.rotation',
  ...['halo','arcs','sparks'].flatMap(k=>['enabled','visible','x','y','rotation','delayFrames','seed',
   'opacity','blend','order','anchor.type','anchor.space','anchor.x','anchor.y','anchor.rotation'].map(f=>E+'layers.'+k+'.'+f))
 ];
 function audit(H,settings){
  const keys=new Set(),out=[],add=(id,expected,actual,pass)=>{
   if(keys.has(id))throw Error('duplicate witness '+id);
   keys.add(id);
   out.push({id,kind:'numeric',expected,actual:JSON.parse(JSON.stringify(actual)),tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});
  };
  const base=clone(settings);
  let context=null;const ctx=()=>context||(context=H.context());
  const frames=(cfg,times=TIMES)=>{const p=H.compile(cfg),poses=H.resolve(p.settings,ctx());return times.map(t=>p.sample(t,poses));};
  function nums(s,k){let count=0,pos=0,alpha=0,mix=0;for(const p of s[k]||[]){count++;alpha+=p.rgba[3];mix+=(p.blend==='add'?1:0)+(p.order==='front'?2:0);if(p.kind==='disc')pos+=Math.abs(p.x)+Math.abs(p.y)+Math.abs(p.radius);else for(const v of p.positions)pos+=Math.abs(v);}return {count,pos,alpha,mix};}
  const delta=(a,b,k)=>{const x=nums(a,k),y=nums(b,k);return Math.abs(x.count-y.count)+Math.abs(x.pos-y.pos)+Math.abs(x.alpha-y.alpha)+Math.abs(x.mix-y.mix);};
  function diff(a,b,scope){let changed=0,siblings=0;for(let i=0;i<a.length;i++){const mag=LAYERS.reduce((n,k)=>n+delta(a[i],b[i],k),0);if(mag>1e-9)changed++;if(scope&&LAYERS.some(k=>k!==scope&&delta(a[i],b[i],k)>1e-9))siblings++;}return {changedFrames:changed,sampledFrames:a.length,siblingLayerFrames:siblings};}
  // ---- scalar parameters: one witness per blueprint key -------------------
  const cases=new Map();
  const addCase=(k,v,prepare=()=>{},scope=null)=>{if(cases.has(k))throw Error('duplicate '+k);cases.set(k,{v,prepare,scope});};
  const oneShot=c=>{c.mode='oneShot';};
  const layerAnchor=(c,k,extra={})=>{c.emitters[0].layers[k].anchor=Object.assign({type:'bone',space:'world',name:'weapon',slot:'',x:30,y:20,rotation:0},extra);};
  for(const [k,args] of Object.entries({
   durationFrames:[90],fadeFrames:[20,oneShot],auraRadius:[95],ellipseRatio:[2],arcCount:[30],pulseRate:[5],
   arcLength:[80],arcWidth:[8],glowStrength:[1.5],haloWidth:[8],arcLifeFrames:[20],jaggedness:[0],
   branchChance:[1],branchLengthRatio:[.9],intervalFrames:[6,c=>{c.frequencySource='interval';}],
   minIntervalFrames:[30],timeJitter:[0],perimeterGap:[40],minGap:[60],maxGap:[2],spatialJitter:[.45],
   sparkRate:[40],sparkTimeJitter:[0],sparkMinIntervalFrames:[60],sparkGap:[60],sparkLifeFrames:[40],
   sparkSpeed:[300],sparkSize:[8],mode:['oneShot'],
   frequencySource:['interval',c=>{c.intervalFrames=6;}],
   distribution:['random'],spacingCurveEnabled:[true,c=>{for(const k of c.curves.spacing.keys)k.y=25;}]
  }))addCase(k,...args);
  addCase('quality','low');
  addCase(E+'enabled',false);
  addCase(E+'anchor.type','bone',c=>{c.emitters[0].anchor.name='weapon';});
  addCase(E+'anchor.space','local',c=>{Object.assign(c.emitters[0].anchor,{type:'bone',name:'weapon',x:20,y:10});});
  addCase(E+'anchor.x',300);addCase(E+'anchor.y',200);addCase(E+'anchor.rotation',35);
  for(const k of LAYERS)for(const [field,v] of [['enabled',false],['visible',false],['x',20],['y',25],
   ['rotation',30],['delayFrames',5],['seed',1234],['opacity',.4],['blend','normal'],
   ['order',k==='halo'?'front':'behind']])addCase(E+'layers.'+k+'.'+field,v,()=>{},k);
  for(const k of LAYERS){
   addCase(E+'layers.'+k+'.anchor.type','world',()=>{},k);
   addCase(E+'layers.'+k+'.anchor.space','local',c=>layerAnchor(c,k),k);
   addCase(E+'layers.'+k+'.anchor.x',60,c=>layerAnchor(c,k),k);
   addCase(E+'layers.'+k+'.anchor.y',50,c=>layerAnchor(c,k),k);
   addCase(E+'layers.'+k+'.anchor.rotation',45,c=>layerAnchor(c,k),k);
  }
  if(PARAMETERS.length!==cases.size||PARAMETERS.some(k=>!cases.has(k)))throw Error('parameter coverage mismatch');
  const budgets=H.budgets();
  function quality(){
   const c=H.defaults();Object.assign(c,{durationFrames:60,arcCount:40,pulseRate:6,arcLifeFrames:40,branchChance:1,sparkRate:0,glowStrength:1});
   const p=H.compile(c);let rejected=false;
   try{H.compile({...c,quality:'low'});}catch(e){if(!/budget/.test(e.message))throw e;rejected=true;}
   const hi=H.compile({...c,quality:'high'});
   return {primitiveBound:p.meta.primitiveBound,lowLimit:budgets.low,lowRejected:rejected,highSame:eq(p.sample(.25),hi.sample(.25))};
  }
  for(const key of PARAMETERS){
   const {v,prepare,scope}=cases.get(key);let actual,pass=false;
   try{
    if(key==='quality'){actual=quality();pass=actual.lowRejected&&actual.primitiveBound>actual.lowLimit&&actual.highSame;}
    else{const c=H.defaults();prepare(c);const d=clone(c),path=key.split('.'),last=path.pop();path.reduce((o,k)=>o[k],d)[last]=v;
     actual=diff(frames(c),frames(d),scope);
     pass=actual.changedFrames>0&&(!scope||actual.siblingLayerFrames===0);}
   }catch(e){actual={error:String(e.message||e)};}
   add('parameter.'+key,key==='quality'?'Low rejects the over-budget fixture while high preserves motion':'Changing the scalar changes sampled geometry, colour, visibility or render assignment',actual,pass);
  }
  // ---- per-layer independence ---------------------------------------------
  for(const k of LAYERS){
   const off=clone(base);off.emitters.forEach(e=>{e.layers[k].enabled=false;});
   const a=frames(base),b=frames(off);let ownOn=0,ownOff=0,siblingFrames=0;
   for(let i=0;i<a.length;i++){ownOn+=nums(a[i],k).count;ownOff+=nums(b[i],k).count;if(LAYERS.some(x=>x!==k&&delta(a[i],b[i],x)>1e-9))siblingFrames++;}
   add('layer.'+k,'Disabling a layer removes only its primitives',{ownOn,ownOff,siblingFrames},ownOn>0&&ownOff===0&&siblingFrames===0);
  }
  // ---- XY offset isolation -------------------------------------------------
  {
   const check=(k,axis,value)=>{
    const shifted=clone(base);shifted.emitters[0].layers[k][axis]+=value;
    const a=frames(base),b=frames(shifted);let framesWith=0,checked=0,siblings=0,exact=true;
    for(let i=0;i<a.length;i++){
     const pa=a[i][k],pb=b[i][k];
     if(pa.length!==pb.length){exact=false;continue;}
     if(pa.length)framesWith++;
     for(let j=0;j<pa.length;j++){
      checked++;
      if(pa[j].id!==pb[j].id||pa[j].kind!==pb[j].kind){exact=false;continue;}
      if(pa[j].kind==='ribbon'){
       if(pa[j].positions.length!==pb[j].positions.length)exact=false;
       else for(let q=0;q<pa[j].positions.length;q+=2){
        const dx=pb[j].positions[q]-pa[j].positions[q],dy=pb[j].positions[q+1]-pa[j].positions[q+1];
        if(Math.abs((axis==='x'?dx:dy)-value)>1e-6||Math.abs(axis==='x'?dy:dx)>1e-6)exact=false;
       }
      }else{
       const dx=pb[j].x-pa[j].x,dy=pb[j].y-pa[j].y;
       if(Math.abs((axis==='x'?dx:dy)-value)>1e-6||Math.abs(axis==='x'?dy:dx)>1e-6)exact=false;
      }
     }
     if(LAYERS.some(x=>x!==k&&delta(a[i],b[i],x)>1e-9))siblings++;
    }
    return {framesWith,primitivesChecked:checked,siblingFrames:siblings,exact};
   };
   const arcX=check('arcs','x',25),sparkY=check('sparks','y',15);
   add('offset.xy','A layer offset translates only that layer along the requested axis',{arcsX:arcX,sparksY:sparkY},
    arcX.framesWith>0&&arcX.exact&&arcX.siblingFrames===0&&sparkY.framesWith>0&&sparkY.exact&&sparkY.siblingFrames===0);
  }
  // ---- loop seam and one-shot seam ----------------------------------------
  const count=s=>LAYERS.reduce((n,k)=>n+s[k].length,0);
  const alpha=s=>LAYERS.reduce((n,k)=>n+s[k].reduce((m,q)=>m+q.rgba[3],0),0);
  const signature=s=>JSON.stringify(LAYERS.map(k=>s[k].map(q=>[q.id,q.kind,q.rgba,q.x??0,q.y??0,q.radius??0,q.positions?Array.from(q.positions):[]])));
  {
   const p=H.compile(base),poses=H.resolve(p.settings,ctx()),at=t=>p.sample(t,poses);
   const start=at(0),end=at(60/60),late=at(59/60);
   add('seam.loop','The canonical loop is exactly periodic at the authored duration',
    {startPrimitives:count(start),endPrimitives:count(end),latePrimitives:count(late),startAlpha:round(alpha(start)),endAlpha:round(alpha(end)),identical:signature(start)===signature(end)},
    count(start)>0&&signature(start)===signature(end)&&Math.abs(alpha(start)-alpha(end))<1e-9&&count(late)>0);
  }
  {
   const c=clone(base);c.mode='oneShot';
   const p=H.compile(c),poses=H.resolve(p.settings,ctx()),at=t=>p.sample(t,poses);
   const start=at(0),mid=at(30/60),end=at(59/60);
   add('seam.oneshot','The one-shot timeline is transparent at both ends and visible mid',
    {startPrimitives:count(start),midPrimitives:count(mid),endPrimitives:count(end),midAlpha:round(alpha(mid))},
    count(start)===0&&count(mid)>0&&count(end)===0&&alpha(mid)>0);
  }
  // ---- mode distinctions ---------------------------------------------------
  {
   const one=clone(base);one.mode='oneShot';
   const at=(c,t)=>{const p=H.compile(c);return p.sample(t,H.resolve(p.settings,ctx()));};
   const l0=at(base,0),o0=at(one,0),lEnd=at(base,59/60),oEnd=at(one,59/60);
   add('mode.distinction','Loop keeps its pre-roll and wrap while one-shot is empty at both ends',
    {loopStart:count(l0),oneShotStart:count(o0),loopLast:count(lEnd),oneShotLast:count(oEnd)},
    count(l0)>0&&count(o0)===0&&count(lEnd)>0&&count(oEnd)===0);
  }
  // ---- extremes ------------------------------------------------------------
  {
   const c=clone(base);Object.assign(c,{durationFrames:60,arcCount:40,pulseRate:4,arcLifeFrames:30,branchChance:1,branchLengthRatio:1,jaggedness:1,arcLength:140,arcWidth:14,glowStrength:2,haloWidth:20,sparkRate:60,sparkLifeFrames:30,sparkSpeed:500,sparkSize:15,sparkGap:80,perimeterGap:80,timeJitter:.45,spatialJitter:.45,quality:'high'});
   const p=H.compile(c),poses=H.resolve(p.settings,ctx());let finite=true,alphaOk=true,maxPrimitives=0;
   for(const f of [2,9,17,30,45,58]){const s=p.sample(f/60,poses);let n=0;for(const k of LAYERS)for(const q of s[k]){n++;if(![...q.rgba,...(q.kind==='disc'?[q.x,q.y,q.radius]:q.positions)].every(Number.isFinite))finite=false;if(!(q.rgba[3]>=0&&q.rgba[3]<=1))alphaOk=false;}maxPrimitives=Math.max(maxPrimitives,n);}
   add('extremes.high','High settings stay finite, alpha-bounded and inside the high budget',
    {finite,alphaOk,maxPrimitives,highBudget:budgets.high,primitiveBound:p.meta.primitiveBound,vertexBound:p.meta.vertexBound},
    finite&&alphaOk&&maxPrimitives>0&&p.meta.primitiveBound<=budgets.high&&p.meta.vertexBound<=8192);
  }
  {
   const c=clone(base);Object.assign(c,{arcCount:2,pulseRate:1,arcLifeFrames:4,branchChance:0,jaggedness:0,arcLength:2,arcWidth:.5,glowStrength:0,haloWidth:.5,sparkRate:1,sparkLifeFrames:2,sparkSpeed:0,sparkSize:.25,sparkGap:2,perimeterGap:2,minGap:2,maxGap:2,timeJitter:0,spatialJitter:0});
   const p=H.compile(c),poses=H.resolve(p.settings,ctx());let finite=true,alphaOk=true;
   for(const f of [0,9,17,30,45,58]){const s=p.sample(f/60,poses);for(const k of LAYERS)for(const q of s[k]){if(![...q.rgba,...(q.kind==='disc'?[q.x,q.y,q.radius]:q.positions)].every(Number.isFinite))finite=false;if(!(q.rgba[3]>=0&&q.rgba[3]<=1))alphaOk=false;}}
   const s=p.sample(9/60,poses);
   add('extremes.low','Minimum settings stay finite and zero glow suppresses the halo',
    {finite,alphaOk,halo:s.halo.length,arcs:s.arcs.length,sparks:s.sparks.length},
    finite&&alphaOk&&s.halo.length===0);
  }
  return out;
 }
 return {audit};
});
