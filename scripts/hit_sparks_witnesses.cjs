'use strict';
// GAME-02 Hit Sparks: parameter-specific numerical witnesses measured from the
// real FxHitSparks sampling output. Never hashes settings: every witness
// compares measured primitive counts, positions, alphas or resolved anchor
// numbers.
// H = helpers over the hit-sparks modules:
// defaults/compile/layers/caps/resolve/authoring/context (see test_hit_sparks_browser.py).
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxHitSparksWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v)),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const round=v=>Number.isFinite(v)?Math.round(v*1000)/1000:null;
 const LAYERS=['flash','primary','dust'],FPS=60;
 const TIMES=[0,1,2,3,4,5,6,8,10,12,14,16,18,20,22,24,26,30,34,38].map(f=>f/FPS);
 // Exactly the 61 scalar keys declared by the hit-sparks blueprint, in
 // blueprint order: 22 top-level effect settings and 3 layers x (8 layer fields
 // + 5 anchor fields).
 const PARAMETERS=[
  'effect.burstCount','effect.spread','effect.initialSpeed','effect.sparkLength','effect.width',
  'effect.durationFrames','effect.dustCount','effect.dustDelayFrames','effect.flashFrames',
  'effect.flashRadius','effect.collisionNormal','effect.exportFrames','effect.staggerFrames',
  'effect.minInterval','effect.timeJitter','effect.frequencySource','effect.gap','effect.minGap',
  'effect.maxGap','effect.spatialJitter','effect.spatialMode','effect.spacingCurveEnabled',
  ...LAYERS.flatMap(k=>['enabled','x','y','rotation','delayFrames','seed','opacity','blend']
   .map(f=>'effect.layers.'+k+'.'+f)
   .concat(['type','space','x','y','rotation'].map(f=>'anchors.'+k+'.'+f)))
 ];
 function audit(H,settings){
  const keys=new Set(),out=[],add=(id,expected,actual,pass)=>{
   if(keys.has(id))throw Error('duplicate witness '+id);
   keys.add(id);
   out.push({id,kind:'numeric',expected,actual:JSON.parse(JSON.stringify(actual)),tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});
  };
  const base=clone(settings);
  let context=null;const ctx=()=>context||(context=H.context());
  const anchored=cfg=>Boolean(cfg&&cfg.effect&&cfg.anchors);
  const frames=(cfg,times=TIMES)=>{
   if(anchored(cfg)){const p=H.compile(cfg.effect);return times.map(t=>p.sample(t,H.resolve(cfg,ctx())));}
   const p=H.compile(cfg);return times.map(t=>p.sample(t));
  };
  function nums(s,k){let count=0,pos=0,alpha=0,mix=0;for(const p of s[k]||[]){count++;alpha+=p.rgba[3];mix+=(p.blend==='add'?1:0);if(p.vertices)for(const v of p.vertices)pos+=Math.abs(v.x)+Math.abs(v.y);else pos+=Math.abs(p.x)+Math.abs(p.y)+Math.abs(p.radius||0);}return {count,pos,alpha,mix};}
  // Exact per-primitive signature: aggregate sums can coincide for symmetric
  // layouts, so changed/sibling frames compare the sampled primitives directly.
  const sig=(s,k)=>JSON.stringify((s[k]||[]).map(p=>[p.index,p.x,p.y,p.radius,p.rgba,p.blend,p.vertices?p.vertices.map(v=>[v.x,v.y]):null]));
  const delta=(a,b,k)=>sig(a,k)===sig(b,k)?0:1;
  function diff(a,b,scope){let changed=0,siblings=0;for(let i=0;i<a.length;i++){const mag=LAYERS.reduce((n,k)=>n+delta(a[i],b[i],k),0);if(mag>1e-9)changed++;if(scope&&LAYERS.some(k=>k!==scope&&delta(a[i],b[i],k)>1e-9))siblings++;}return {changedFrames:changed,sampledFrames:a.length,siblingLayerFrames:siblings};}
  // ---- scalar parameters: one witness per blueprint key -------------------
  const cases=new Map();
  const addCase=(k,v,prepare=()=>{},scope=null)=>{if(cases.has(k))throw Error('duplicate '+k);cases.set(k,{v,prepare,scope});};
  const stagger=c=>{c.staggerFrames=8;};
  const spacing=c=>{for(const k of c.curves.spacingPx.keys)k.y=25;};
  const layerAnchor=(c,k,extra={})=>{c.anchors[k]=Object.assign({type:'bone',space:'world',name:'weapon',slot:'',x:30,y:20,rotation:0},extra);};
  for(const [k,args] of Object.entries({
   burstCount:[5],spread:[40],initialSpeed:[400],sparkLength:[40],width:[6],durationFrames:[30],
   dustCount:[3],dustDelayFrames:[6],flashFrames:[10],flashRadius:[30],collisionNormal:[45],
   staggerFrames:[6],minInterval:[.5,stagger],timeJitter:[.45,stagger],
   frequencySource:['interval',stagger],gap:[20],minGap:[20],maxGap:[2],spatialJitter:[.4],
   spatialMode:['random'],spacingCurveEnabled:[true,spacing]
  }))addCase('effect.'+k,...args);
  addCase('effect.exportFrames',7);
  for(const k of LAYERS){
   for(const [field,v] of [['enabled',false],['x',20],['y',25],['rotation',30],
    ['delayFrames',5],['seed',1234],['opacity',.4],['blend','add']])addCase('effect.layers.'+k+'.'+field,v,()=>{},k);
   addCase('anchors.'+k+'.type','bone',c=>{c.anchors[k].name='weapon';},k);
   addCase('anchors.'+k+'.space','local',c=>layerAnchor(c,k,{x:20,y:10}),k);
   addCase('anchors.'+k+'.x',300,()=>{},k);
   addCase('anchors.'+k+'.y',200,()=>{},k);
   addCase('anchors.'+k+'.rotation',35,()=>{},k);
  }
  if(PARAMETERS.length!==cases.size||PARAMETERS.some(k=>!cases.has(k)))throw Error('parameter coverage mismatch');
  const caps=H.caps();
  for(const key of PARAMETERS){
   const {v,prepare,scope}=cases.get(key);let actual,pass=false;
   try{
    if(key==='effect.exportFrames'){
     const A=H.authoring(),c=clone(base),d=clone(base);d.effect.exportFrames=v;
     actual={frameCount:A.frameCount(c),changedFrameCount:A.frameCount(d),seekBase:round(A.seek(1.5,c)),
      seekChanged:round(A.seek(1.5,d)),frameBase:A.frame(1.5,c),frameChanged:A.frame(1.5,d)};
     pass=actual.changedFrameCount===v&&actual.seekChanged<actual.seekBase&&actual.frameChanged<actual.frameBase;
    }else{
     const c=anchored(base)&&key.startsWith('anchors.')?clone(base):H.defaults();
     prepare(c);
     const d=clone(c),path=(anchored(c)&&key.startsWith('anchors.')?key:key.replace(/^effect\./,'')).split('.'),last=path.pop();
     path.reduce((o,k)=>o[k],d)[last]=v;
     actual=diff(frames(c),frames(d),scope);
     pass=actual.changedFrames>0&&(!scope||actual.siblingLayerFrames===0);
    }
   }catch(e){actual={error:String(e.message||e)};}
   add('parameter.'+key,key==='effect.exportFrames'?'The authored timeline length bounds seek and frame indexing':'Changing the scalar changes sampled geometry, colour, visibility or render assignment',actual,pass);
  }
  // ---- per-layer independence ---------------------------------------------
  for(const k of LAYERS){
   const off=clone(base);off.effect.layers[k].enabled=false;
   const a=frames(base),b=frames(off);let ownOn=0,ownOff=0,siblingFrames=0;
   for(let i=0;i<a.length;i++){ownOn+=nums(a[i],k).count;ownOff+=nums(b[i],k).count;if(LAYERS.some(x=>x!==k&&delta(a[i],b[i],x)>1e-9))siblingFrames++;}
   add('layer.'+k,'Disabling a layer removes only its primitives',{ownOn,ownOff,siblingFrames},ownOn>0&&ownOff===0&&siblingFrames===0);
  }
  // ---- XY offset isolation -------------------------------------------------
  {
   const check=(k,axis,value)=>{
    const shifted=clone(base);shifted.effect.layers[k][axis]+=value;
    const a=frames(base),b=frames(shifted);let framesWith=0,checked=0,siblings=0,exact=true;
    for(let i=0;i<a.length;i++){
     const pa=a[i][k],pb=b[i][k];
     if(pa.length!==pb.length){exact=false;continue;}
     if(pa.length)framesWith++;
     for(let j=0;j<pa.length;j++){
      checked++;
      const qa=pa[j],qb=pb[j];
      if(qa.index!==qb.index||!eq(qa.rgba,qb.rgba)){exact=false;continue;}
      const dx=qb.x-qa.x,dy=qb.y-qa.y;
      if(Math.abs((axis==='x'?dx:dy)-value)>1e-6||Math.abs(axis==='x'?dy:dx)>1e-6)exact=false;
      if(qa.vertices){
       if(qa.vertices.length!==qb.vertices.length){exact=false;continue;}
       for(let q=0;q<qa.vertices.length;q++){
        const vx=qb.vertices[q].x-qa.vertices[q].x,vy=qb.vertices[q].y-qa.vertices[q].y;
        if(Math.abs((axis==='x'?vx:vy)-value)>1e-6||Math.abs(axis==='x'?vy:vx)>1e-6)exact=false;
       }
      }
     }
     if(LAYERS.some(x=>x!==k&&delta(a[i],b[i],x)>1e-9))siblings++;
    }
    return {framesWith,primitivesChecked:checked,siblingFrames:siblings,exact};
   };
   const flashX=check('flash','x',25),primaryY=check('primary','y',15),dustX=check('dust','x',10);
   add('offset.xy','A layer offset translates only that layer along the requested axis',
    {flashX,primaryY,dustX},
    [flashX,primaryY,dustX].every(r=>r.framesWith>0&&r.exact&&r.siblingFrames===0));
  }
  // ---- one-shot seam -------------------------------------------------------
  {
   const p=H.compile(base.effect),poses=H.resolve(base,ctx()),at=t=>p.sample(t,poses);
   const count=s=>LAYERS.reduce((n,k)=>n+s[k].length,0);
   const alpha=s=>LAYERS.reduce((n,k)=>n+s[k].reduce((m,q)=>m+q.rgba[3],0),0);
   const start=at(0),mid=at(10/60),late=at(15/60),end=at(39/60);
   add('seam.oneshot','The 40-frame one-shot is visible at impact and fully transparent at the tail',
    {startPrimitives:count(start),midPrimitives:count(mid),latePrimitives:count(late),endPrimitives:count(end),
     startAlpha:round(alpha(start)),midAlpha:round(alpha(mid)),endAlpha:round(alpha(end))},
    count(start)>0&&count(mid)>0&&count(late)>0&&count(end)===0&&alpha(start)>0&&alpha(end)===0);
  }
  // ---- mode distinctions ---------------------------------------------------
  {
   const c=clone(base.effect);c.staggerFrames=8;
   const rate=H.compile(c).meta.timing.primary.events.map(e=>round(e.time));
   const interval=H.compile({...c,frequencySource:'interval'}).meta.timing.primary.events.map(e=>round(e.time));
   add('mode.frequency','Rate and interval stagger sources schedule different event times',
    {rateEvents:rate.length,intervalEvents:interval.length,rateTimes:rate.slice(0,3),intervalTimes:interval.slice(0,3),identical:eq(rate,interval)},
    rate.length>0&&interval.length>0&&!eq(rate,interval));
  }
  {
   const c=clone(base.effect);c.burstCount=12;
   const even=H.compile(c).meta.positions.primary.distances.map(round);
   const random=H.compile({...c,spatialMode:'random'}).meta.positions.primary.distances.map(round);
   const clustered=H.compile({...c,spatialMode:'clustered'}).meta.positions.primary.distances.map(round);
   add('mode.spatial','Even, random and clustered spatial modes place different origin distances',
    {even,random,clustered},
    even.length>0&&!eq(even,random)&&!eq(even,clustered));
  }
  {
   const normal=frames(base,[2/60])[0],additive=frames({...clone(base),effect:{...clone(base.effect),layers:{...clone(base.effect.layers),primary:{...clone(base.effect.layers.primary),blend:'add'}}}},[2/60])[0];
   add('mode.blend','The layer blend mode is carried into the sampled primitive assignment',
    {normal:normal.primary[0]?.blend??null,add:additive.primary[0]?.blend??null},
    normal.primary.length>0&&additive.primary.length>0&&normal.primary[0].blend==='normal'&&additive.primary[0].blend==='add');
  }
  // ---- extremes ------------------------------------------------------------
  {
   const c=H.defaults();Object.assign(c,{burstCount:140,spread:360,initialSpeed:900,sparkLength:80,width:12,
    durationFrames:120,dustCount:70,dustDelayFrames:6,flashFrames:120,flashRadius:80,staggerFrames:120,
    minInterval:0,timeJitter:.45,gap:35,minGap:35,maxGap:35,spatialJitter:.45,spatialMode:'clustered',
    spacingCurveEnabled:true,exportFrames:3600,collisionNormal:360});
   const p=H.compile(c);let finite=true,alphaOk=true,maxPrimitives=0,perLayer={};
   for(const f of [0,2,9,17,30,45,58,100,119]){
    const s=p.sample(f/60);let n=0;
    for(const k of LAYERS){let m=0;for(const q of s[k]){m++;n++;
     if(![...q.rgba,...(q.vertices?q.vertices.flatMap(v=>[v.x,v.y]):[q.x,q.y,q.radius])].every(Number.isFinite))finite=false;
     if(!(q.rgba[3]>=0&&q.rgba[3]<=1))alphaOk=false;}
     perLayer[k]=Math.max(perLayer[k]||0,m);}
    maxPrimitives=Math.max(maxPrimitives,n);
   }
   add('extremes.high','High settings stay finite, alpha-bounded and inside the published caps',
    {finite,alphaOk,maxPrimitives,perLayer,caps,primitiveCap:p.meta.primitiveCap},
    finite&&alphaOk&&maxPrimitives>0&&maxPrimitives<=p.meta.primitiveCap&&LAYERS.every(k=>(perLayer[k]||0)<=caps[k]));
  }
  {
   const c=H.defaults();Object.assign(c,{burstCount:0,dustCount:0,spread:0,initialSpeed:0,sparkLength:2,
    width:.5,durationFrames:1,dustDelayFrames:2,flashFrames:1,flashRadius:1,staggerFrames:0,minInterval:0,
    timeJitter:0,gap:1,minGap:1,maxGap:1,spatialJitter:0,spatialMode:'even',spacingCurveEnabled:false,
    exportFrames:1,collisionNormal:-360});
   const p=H.compile(c);let finite=true,alphaOk=true;
   for(const f of [0,1,5,10]){const s=p.sample(f/60);for(const k of LAYERS)for(const q of s[k]){
    if(![...q.rgba,...(q.vertices?q.vertices.flatMap(v=>[v.x,v.y]):[q.x,q.y,q.radius])].every(Number.isFinite))finite=false;
    if(!(q.rgba[3]>=0&&q.rgba[3]<=1))alphaOk=false;}}
   const s=p.sample(0);
   add('extremes.low','Minimum settings stay finite and zero counts suppress the particle layers',
    {finite,alphaOk,flash:s.flash.length,primary:s.primary.length,dust:s.dust.length},
    finite&&alphaOk&&s.primary.length===0&&s.dust.length===0&&s.flash.length<=1);
  }
  return out;
 }
 return {audit};
});
