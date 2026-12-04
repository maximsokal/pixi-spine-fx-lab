'use strict';
// GAME-03 Sword Slash: parameter-specific numerical witnesses measured from the
// real FxSwordSlash sampling output. Never hashes settings: every witness
// compares measured primitive counts, section geometry, alphas, resolved anchor
// numbers or recorded-trajectory samples.
// H = helpers over the sword-slash modules:
// defaults/compile/layers/anchorsDefaults/resolve/history/loader/authoring/context
// (see test_sword_slash_browser.py).
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSwordSlashWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v)),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const round=v=>Number.isFinite(v)?Math.round(v*1000)/1000:null;
 const LAYERS=['main','edge','residual'],FPS=60;
 const TIMES=[0,1,2,3,4,5,6,8,10,12,14,16,18,20,22].map(f=>f/FPS);
 const RTIMES=[0,2,4,6,8,10,12,14,16,18,20,22].map(f=>f/FPS);
 // Exactly the 71 scalar keys declared by the sword-slash blueprint, in
 // blueprint order: 28 top-level effect settings plus 3 layers x (8 layer
 // fields + 5 anchor fields + trajectory) and teleportThreshold.
 const PARAMETERS=[
  'effect.arcAngle','effect.trailLength','effect.startWidth','effect.middleWidth','effect.endWidth',
  'effect.lifetimeFrames','effect.edgeGlow','effect.sweepFrames','effect.exportFrames','effect.intervalFrames',
  'effect.rate','effect.minIntervalFrames','effect.timeJitter','effect.gap','effect.minGap','effect.maxGap',
  'effect.spatialJitter','effect.contactFrame','effect.sparkCount','effect.sparkLifetimeFrames','effect.sparkSpeed',
  'effect.pathMode','effect.triggerMode','effect.frequencySource','effect.distribution','effect.spacingCurveEnabled',
  'effect.sparksEnabled','effect.glowEnabled',
  ...LAYERS.flatMap(k=>['enabled','x','y','rotation','delayFrames','seed','opacity','blend'].map(f=>'effect.layers.'+k+'.'+f)
   .concat(['type','space','x','y','rotation'].map(f=>'anchors.'+k+'.'+f)).concat(['trajectory.'+k])),
  'teleportThreshold'
 ];
 function audit(H,settings){
  const keys=new Set(),out=[],add=(id,expected,actual,pass)=>{
   if(keys.has(id))throw Error('duplicate witness '+id);
   keys.add(id);
   out.push({id,kind:'numeric',expected,actual:JSON.parse(JSON.stringify(actual)),tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});
  };
  const base=clone(settings);
  let context=null;const ctx=()=>context||(context=H.context());
  const preset=effect=>({schemaVersion:1,effect:clone(effect),anchors:H.anchorsDefaults(),
   trajectory:{main:'authored',edge:'authored',residual:'authored'},teleportThreshold:128});
  const core=(cfg,times=TIMES)=>{
   const p=H.compile(cfg.effect);
   const poses=Object.fromEntries(LAYERS.map(k=>[k,H.resolve(cfg.anchors[k],ctx())]));
   return times.map(t=>p.sample(t,poses));
  };
  let recorded=null;
  const rec=(cfg,times=RTIMES)=>{
   if(!recorded)recorded=H.history().createCompiler({host:ctx().host,world:ctx().world,model:ctx().model,
    Spine:ctx().Spine,historyAsset:ctx().historyAsset,
    poseOptions:{animation:'swing',skin:'',speed:1,visible:false},loader:H.loader()});
   const p=recorded(cfg);
   return times.map(t=>p.sample(t));
  };
  // Exact per-primitive signature: section geometry, colours and spark numbers.
  const sig=(s,k)=>JSON.stringify((s[k]||[]).map(p=>p.kind==='spark'
   ?['s',p.index,round(p.x),round(p.y),round(p.radius),p.rgba,p.blend]
   :['r',p.blend,p.sections.map(q=>[round(q.distance),round(q.x),round(q.y),round(q.width),round(q.age),q.rgba]),
     p.positions.map(round),p.indices.length]));
  const delta=(a,b,k)=>sig(a,k)===sig(b,k)?0:1;
  function diff(a,b,scope){let changed=0,sibling=0;for(let i=0;i<a.length;i++){const mag=LAYERS.reduce((n,k)=>n+delta(a[i],b[i],k),0);if(mag>0)changed++;if(scope&&LAYERS.some(k=>k!==scope&&delta(a[i],b[i],k)>0))sibling++;}return {changedFrames:changed,sampledFrames:a.length,siblingLayerFrames:sibling};}
  const setPath=(o,path,v)=>{const p=path.split('.'),last=p.pop();p.reduce((x,k)=>x[k],o)[last]=v;};
  const primitiveAlpha=q=>q.rgba?q.rgba[3]:q.sections.reduce((m,sec)=>Math.max(m,sec.rgba[3]),0);
  // ---- scalar parameters: one witness per blueprint key -------------------
  const cases=new Map();
  const addCase=(k,o={})=>{if(cases.has(k))throw Error('duplicate '+k);cases.set(k,{v:o.v,prepare:o.prepare||(()=>{}),scope:o.scope||null,mode:o.mode||'core'});};
  const sparks=c=>{c.effect.sparksEnabled=true;};
  const glow=c=>{c.effect.glowEnabled=true;};
  const recordedLayer=c=>{c.trajectory.main='recorded';c.anchors.main=Object.assign({},c.anchors.main,{type:'bone',space:'local',name:'weapon',slot:'',x:0,y:0,rotation:0});};
  const timeTrigger=c=>{recordedLayer(c);c.effect.triggerMode='time';c.effect.sweepFrames=40;};
  const distanceTrigger=c=>{recordedLayer(c);c.effect.triggerMode='distance';c.effect.sweepFrames=40;c.effect.gap=10;};
  const spacingCurve=c=>{for(const k of c.effect.curves.spacing.keys)k.y=30;};
  const customPath=c=>{c.effect.customPath.segments[0].p1=[0,80];};
  const anchorBone=(c,k)=>Object.assign(c.anchors[k],{type:'bone',space:'world',name:'weapon',slot:'',x:20,y:10});
  const seedPrep=k=>c=>{distanceTrigger(c);c.effect.spatialJitter=.45;if(k!=='main'){c.trajectory[k]='recorded';c.anchors[k]=Object.assign({},c.anchors[k],{type:'bone',space:'local',name:'weapon',slot:'',x:0,y:0,rotation:0});}if(k==='residual')glow(c);};
  for(const [k,args] of Object.entries({
   arcAngle:[80],trailLength:[200],startWidth:[20],middleWidth:[60],endWidth:[30],lifetimeFrames:[30],
   edgeGlow:[1.5],sweepFrames:[40],intervalFrames:[9,timeTrigger],rate:[8,c=>{timeTrigger(c);c.effect.frequencySource='rate';}],
   minIntervalFrames:[10,timeTrigger],timeJitter:[.45,timeTrigger],gap:[25,distanceTrigger],
   minGap:[20,distanceTrigger],maxGap:[2,distanceTrigger],spatialJitter:[.45,distanceTrigger],
   contactFrame:[18,sparks],sparkCount:[3,sparks],sparkLifetimeFrames:[20,sparks],sparkSpeed:[400,sparks],
   pathMode:['custom',customPath],triggerMode:['distance',c=>{recordedLayer(c);c.effect.sweepFrames=40;c.effect.gap=10;}],
   frequencySource:['rate',c=>{timeTrigger(c);c.effect.intervalFrames=9;c.effect.rate=30;}],
   distribution:['random',distanceTrigger],spacingCurveEnabled:[true,c=>{distanceTrigger(c);spacingCurve(c);}],
   sparksEnabled:[true],glowEnabled:[true]
  }))addCase('effect.'+k,{v:args[0],prepare:args[1]||(()=>{}),mode:/intervalFrames|rate|minIntervalFrames|timeJitter|gap|minGap|maxGap|spatialJitter|triggerMode|frequencySource|distribution|spacingCurveEnabled/.test(k)?'recorded':'core'});
  addCase('effect.exportFrames',{v:7});
  for(const k of LAYERS){
   for(const [field,v] of [['enabled',false],['x',20],['y',25],['rotation',30],['delayFrames',5],['seed',1234],['opacity',.4],['blend',k==='main'?'add':'normal']])
    addCase('effect.layers.'+k+'.'+field,{v,scope:k,mode:field==='seed'?'recorded':'core',
     prepare:field==='seed'?seedPrep(k):k==='residual'?glow:()=>{}});
   addCase('anchors.'+k+'.type',{v:'bone',scope:k,prepare:c=>{c.anchors[k].name='weapon';if(k==='residual')glow(c);}});
   addCase('anchors.'+k+'.space',{v:'local',scope:k,prepare:c=>{anchorBone(c,k);if(k==='residual')glow(c);}});
   addCase('anchors.'+k+'.x',{v:300,scope:k,prepare:k==='residual'?glow:()=>{}});
   addCase('anchors.'+k+'.y',{v:200,scope:k,prepare:k==='residual'?glow:()=>{}});
   addCase('anchors.'+k+'.rotation',{v:35,scope:k,prepare:k==='residual'?glow:()=>{}});
   addCase('trajectory.'+k,{v:'recorded',scope:k,mode:'recorded',prepare:c=>{
    c.anchors[k]=Object.assign({},c.anchors[k],{type:'bone',space:'local',name:'weapon',slot:'',x:0,y:0,rotation:0});
    if(k==='residual')glow(c);}});
  }
  addCase('teleportThreshold',{v:1,mode:'recorded',prepare:c=>{c.trajectory.main='recorded';c.anchors.main=Object.assign({},c.anchors.main,{type:'bone',space:'local',name:'weapon',slot:'',x:0,y:0,rotation:0});c.effect.sweepFrames=40;}});
  if(PARAMETERS.length!==cases.size||PARAMETERS.some(k=>!cases.has(k)))throw Error('parameter coverage mismatch');
  for(const key of PARAMETERS){
   const c=cases.get(key);let actual,pass=false;
   try{
    if(key==='effect.exportFrames'){
     const A=H.authoring(),cfg=preset(H.defaults()),d=clone(cfg);d.effect.exportFrames=c.v;
     actual={frameCount:A.frameCount(cfg),changedFrameCount:A.frameCount(d),seekBase:round(A.seek(1.5,cfg)),
      seekChanged:round(A.seek(1.5,d)),frameBase:A.frame(1.5,cfg),frameChanged:A.frame(1.5,d)};
     pass=actual.changedFrameCount===c.v&&actual.seekChanged<actual.seekBase&&actual.frameChanged<actual.frameBase;
    }else{
     const cfg=preset(H.defaults());c.prepare(cfg);
     const d=clone(cfg);setPath(d,key,c.v);
     const framesFn=c.mode==='recorded'?rec:core;
     actual=diff(framesFn(cfg),framesFn(d),c.scope);
     pass=actual.changedFrames>0&&(!c.scope||actual.siblingLayerFrames===0);
    }
   }catch(e){actual={error:String(e.message||e)};}
   add('parameter.'+key,key==='effect.exportFrames'?'The authored timeline length bounds seek and frame indexing':'Changing the scalar changes sampled geometry, colour, visibility or render assignment',actual,pass);
  }
  // ---- per-layer independence ---------------------------------------------
  for(const k of LAYERS){
   const on=preset(H.defaults());on.effect.glowEnabled=true;on.effect.sparksEnabled=true;
   const off=clone(on);off.effect.layers[k].enabled=false;
   const a=core(on),b=core(off);let ownOn=0,ownOff=0,siblingFrames=0;
   for(let i=0;i<a.length;i++){
    ownOn+=a[i][k].length;ownOff+=b[i][k].length;
    if(LAYERS.some(x=>x!==k&&delta(a[i],b[i],x)>0))siblingFrames++;
   }
   add('layer.'+k,'Disabling a layer removes only its primitives',{ownOn,ownOff,siblingFrames},ownOn>0&&ownOff===0&&siblingFrames===0);
  }
  // ---- XY offset isolation -------------------------------------------------
  {
   const check=(k,axis,value,prepare=()=>{})=>{
    const baseCfg=preset(H.defaults());prepare(baseCfg);
    const shifted=clone(baseCfg);shifted.effect.layers[k][axis]+=value;
    const a=core(baseCfg),b=core(shifted);let framesWith=0,sectionsChecked=0,siblingFrames=0,exact=true;
    for(let i=0;i<a.length;i++){
     const pa=a[i][k],pb=b[i][k];
     if(pa.length!==pb.length){exact=false;continue;}
     if(pa.length)framesWith++;
     for(let j=0;j<pa.length;j++){
      const qa=pa[j],qb=pb[j];
      if(qa.kind!==qb.kind||!eq(qa.rgba,qb.rgba)){exact=false;continue;}
      if(qa.kind==='ribbon'){
       if(qa.sections.length!==qb.sections.length){exact=false;continue;}
       for(let q=0;q<qa.sections.length;q++){
        sectionsChecked++;
        const dx=qb.sections[q].x-qa.sections[q].x,dy=qb.sections[q].y-qa.sections[q].y;
        if(Math.abs((axis==='x'?dx:dy)-value)>1e-6||Math.abs(axis==='x'?dy:dx)>1e-6)exact=false;
       }
      }else{
       sectionsChecked++;
       const dx=qb.x-qa.x,dy=qb.y-qa.y;
       if(Math.abs((axis==='x'?dx:dy)-value)>1e-6||Math.abs(axis==='x'?dy:dx)>1e-6)exact=false;
      }
     }
     if(LAYERS.some(x=>x!==k&&delta(a[i],b[i],x)>0))siblingFrames++;
    }
    return {framesWith,sectionsChecked,siblingFrames,exact};
   };
   const mainX=check('main','x',25),edgeY=check('edge','y',15),residualX=check('residual','x',10,glow);
   add('offset.xy','A layer offset translates only that layer along the requested axis',
    {mainX,edgeY,residualX},[mainX,edgeY,residualX].every(r=>r.framesWith>0&&r.sectionsChecked>0&&r.exact&&r.siblingFrames===0));
  }
  // ---- one-shot seam -------------------------------------------------------
  {
   const cfg=preset(H.defaults()),p=H.compile(cfg.effect),
    poses=Object.fromEntries(LAYERS.map(k=>[k,H.resolve(cfg.anchors[k],ctx())])),at=t=>p.sample(t,poses);
   const count=s=>LAYERS.reduce((n,k)=>n+s[k].length,0),alpha=s=>LAYERS.reduce((n,k)=>n+s[k].reduce((m,q)=>m+(q.rgba?q.rgba[3]:q.sections.reduce((a,sec)=>a+sec.rgba[3],0)),0),0);
   const start=at(0),mid=at(12/60),late=at(22/60),end=at(39/60),beyond=at(40/60);
   add('seam.oneshot','The 40-frame one-shot is visible mid-sweep and fully transparent at both ends and beyond',
    {startPrimitives:count(start),midPrimitives:count(mid),latePrimitives:count(late),endPrimitives:count(end),beyondPrimitives:count(beyond),
     startAlpha:round(alpha(start)),midAlpha:round(alpha(mid)),endAlpha:round(alpha(end))},
    count(start)===0&&count(mid)>0&&count(late)>0&&count(end)===0&&count(beyond)===0&&alpha(mid)>0&&alpha(end)===0);
  }
  // ---- mode distinctions ---------------------------------------------------
  {
   const c=H.defaults();c.intervalFrames=3;
   const interval=H.compile(c).meta.events.main.map(e=>round(e.time));
   const rate=H.compile({...c,frequencySource:'rate',rate:30}).meta.events.main.map(e=>round(e.time));
   add('mode.frequency','Rate and interval sources schedule different event times',
    {intervalEvents:interval.length,rateEvents:rate.length,intervalTimes:interval.slice(0,3),rateTimes:rate.slice(0,3),identical:eq(interval,rate)},
    interval.length>0&&rate.length>0&&!eq(interval,rate));
  }
  {
   const c=H.defaults();c.gap=20;
   const even=H.compile(c).meta.placements.main.map(v=>round(v.distance));
   const random=H.compile({...c,distribution:'random'}).meta.placements.main.map(v=>round(v.distance));
   const clustered=H.compile({...c,distribution:'clustered'}).meta.placements.main.map(v=>round(v.distance));
   add('mode.spatial','Even, random and clustered spatial modes place different origin distances',
    {even:even.slice(0,6),random:random.slice(0,6),clustered:clustered.slice(0,6),evenCount:even.length,randomCount:random.length,clusteredCount:clustered.length},
    even.length>0&&!eq(even,random)&&!eq(even,clustered));
  }
  {
   const cfg=preset(H.defaults()),p=H.compile(cfg.effect),
    poses=Object.fromEntries(LAYERS.map(k=>[k,H.resolve(cfg.anchors[k],ctx())]));
   const normal=p.sample(12/60,poses).main[0]?.blend??null;
   const add2=H.compile({...cfg.effect,layers:{...cfg.effect.layers,main:{...cfg.effect.layers.main,blend:'add'}}}).sample(12/60,poses).main[0]?.blend??null;
   add('mode.blend','The layer blend mode is carried into the sampled primitive assignment',
    {normal,add:add2},normal==='normal'&&add2==='add');
  }
  {
   const c=H.defaults();c.pathMode='custom';c.customPath.segments[0].p1=[0,80];
   const arc=H.compile(H.defaults()).meta.length,custom=H.compile(c).meta.length;
   add('mode.path','Arc and custom path modes produce different path geometry',
    {arcLength:round(arc),customLength:round(custom),arcSegments:H.compile(H.defaults()).meta.path.segments.length,customSegments:H.compile(c).meta.path.segments.length},
    Math.abs(arc-custom)>1e-6);
  }
  // ---- extremes ------------------------------------------------------------
  {
   const c=H.defaults();
   Object.assign(c,{arcAngle:330,trailLength:450,startWidth:70,middleWidth:120,endWidth:70,lifetimeFrames:90,
    edgeGlow:2,sweepFrames:120,exportFrames:3600,intervalFrames:1,rate:120,minIntervalFrames:0,timeJitter:.45,
    gap:35,minGap:35,maxGap:35,spatialJitter:.45,contactFrame:0,sparkCount:64,sparkLifetimeFrames:90,sparkSpeed:900,
    pathMode:'arc',triggerMode:'time',frequencySource:'rate',distribution:'clustered',spacingCurveEnabled:true,
    sparksEnabled:true,glowEnabled:true});
   for(const k of LAYERS)Object.assign(c.layers[k],{x:40,y:-30,rotation:25,delayFrames:3,opacity:1,blend:'add'});
   const p=H.compile(c),poses=Object.fromEntries(LAYERS.map(k=>[k,{x:256,y:256,rotation:0}]));
   let finite=true,alphaOk=true,maxPrimitives=0,maxSections=0;
   for(const f of [0,2,9,17,30,45,58,100,119]){
    const s=p.sample(f/60,poses);let n=0;
    for(const k of LAYERS)for(const q of s[k]){n++;
     if(q.kind==='spark'){if(![q.x,q.y,q.radius,...q.rgba].every(Number.isFinite))finite=false;}
     else{
      if(!q.positions.every(Number.isFinite))finite=false;
      for(const sec of q.sections){if(![sec.distance,sec.x,sec.y,sec.width,sec.age,...sec.rgba].every(Number.isFinite))finite=false;maxSections=Math.max(maxSections,q.sections.length);}
     }
     if(!(primitiveAlpha(q)>=0&&primitiveAlpha(q)<=1))alphaOk=false;}
    maxPrimitives=Math.max(maxPrimitives,n);
   }
   add('extremes.high','High settings stay finite, alpha-bounded and inside the published section budget',
    {finite,alphaOk,maxPrimitives,maxSections,maxSectionsBudget:p.meta.maxSections,maxSparks:p.meta.maxSparks},
    finite&&alphaOk&&maxPrimitives>0&&maxSections<=p.meta.maxSections);
  }
  {
   const c=H.defaults();
   Object.assign(c,{arcAngle:10,trailLength:20,startWidth:.5,middleWidth:.5,endWidth:.5,lifetimeFrames:2,
    edgeGlow:0,sweepFrames:2,exportFrames:1,intervalFrames:60,rate:0,minIntervalFrames:120,timeJitter:.45,
    gap:80,minGap:80,maxGap:80,spatialJitter:.45,contactFrame:119,sparkCount:0,sparkLifetimeFrames:90,sparkSpeed:0,
    pathMode:'arc',triggerMode:'distance',frequencySource:'interval',distribution:'even',spacingCurveEnabled:false,
    sparksEnabled:true,glowEnabled:false});
   const p=H.compile(c),poses=Object.fromEntries(LAYERS.map(k=>[k,{x:256,y:256,rotation:0}]));
   let finite=true,alphaOk=true;
   for(const f of [0,1,5,10]){const s=p.sample(f/60,poses);for(const k of LAYERS)for(const q of s[k]){
    const values=q.kind==='spark'?[q.x,q.y,q.radius,...q.rgba]:[...q.positions,...q.sections.flatMap(sec=>[sec.distance,sec.x,sec.y,sec.width,sec.age,...sec.rgba])];
    if(!values.every(Number.isFinite))finite=false;
    if(!(primitiveAlpha(q)>=0&&primitiveAlpha(q)<=1))alphaOk=false;}}
   const s=p.sample(0,poses);
   add('extremes.low','Minimum settings stay finite and zero edge glow suppresses the edge layer',
    {finite,alphaOk,main:s.main.length,edge:s.edge.length,residual:s.residual.length},
    finite&&alphaOk&&s.edge.length===0);
  }
  return out;
 }
 return {audit};
});
