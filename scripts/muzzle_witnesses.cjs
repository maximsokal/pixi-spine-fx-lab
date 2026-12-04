'use strict';
// GAME-01 Muzzle Flash: parameter-specific numerical witnesses measured from the
// real FxMuzzle sampling output (FxMuzzleSmoke.createCompiler over FxMuzzle,
// FxMuzzleAnchors and FxMuzzleSmoke). Never hashes settings: every witness
// compares measured primitive counts, vertex/position sums, alphas, blends,
// schedule endpoints or authoring frame counts.
// H = helpers over the muzzle modules (see test_muzzle_browser.py):
//   defaults()  -> full editor preset defaults {effect, anchors, smoke, smokeAnchor, blends}
//   compile(p)  -> composed plan {settings, sample(seconds)} with smoke + blends
//   layers()    -> blueprint layer order ['smoke','tongues','core','sparks']
//   authoring() -> FxMuzzleAuthoring
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxMuzzleWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v)),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const round=v=>Number.isFinite(v)?Math.round(v*1e6)/1e6:null;
 const LAYERS=['smoke','tongues','core','sparks'],FPS=60,CAPS={core:1,tongues:20,sparks:50,smoke:16};
 const TIMES=[0,1,2,3,4,5,6,8,10,12,15,18,20,24,30,36,39].map(f=>f/FPS);
 // Exactly the 76 scalar keys declared by the muzzle-flash blueprint, in
 // blueprint order (19 effect, 12 core, 13 tongues, 13 sparks, 19 smoke).
 const PARAMETERS=[
  'effect.flashLength','effect.coneAngle','effect.flashWidth','effect.flashDuration','effect.tongueCount',
  'effect.sparkCount','effect.sparkLifeFrames','effect.sparkSpeed','effect.burstFrames','effect.minInterval',
  'effect.timeJitter','effect.tongueGap','effect.minGap','effect.maxGap','effect.spatialJitter',
  'effect.exportFrames','effect.rateCurveEnabled','effect.spacingCurveEnabled','effect.spatialMode',
  'effect.layers.core.enabled','effect.layers.core.x','effect.layers.core.y','effect.layers.core.rotation',
  'effect.layers.core.delayFrames','effect.layers.core.opacity','blends.core',
  'anchors.core.type','anchors.core.space','anchors.core.x','anchors.core.y','anchors.core.rotation',
  'effect.layers.tongues.enabled','effect.layers.tongues.x','effect.layers.tongues.y','effect.layers.tongues.rotation',
  'effect.layers.tongues.delayFrames','effect.layers.tongues.opacity','effect.layers.tongues.seed','blends.tongues',
  'anchors.tongues.type','anchors.tongues.space','anchors.tongues.x','anchors.tongues.y','anchors.tongues.rotation',
  'effect.layers.sparks.enabled','effect.layers.sparks.x','effect.layers.sparks.y','effect.layers.sparks.rotation',
  'effect.layers.sparks.delayFrames','effect.layers.sparks.opacity','effect.layers.sparks.seed','blends.sparks',
  'anchors.sparks.type','anchors.sparks.space','anchors.sparks.x','anchors.sparks.y','anchors.sparks.rotation',
  'smoke.enabled','smoke.x','smoke.y','smoke.rotation','smoke.delayFrames','smoke.opacity','smoke.seed',
  'blends.smoke','smokeAnchor.type','smokeAnchor.space','smokeAnchor.x','smokeAnchor.y','smokeAnchor.rotation',
  'smoke.count','smoke.spreadFrames','smoke.lifeFrames','smoke.speed','smoke.radius','smoke.growth'
 ];
 function setPath(o,path,v){const p=path.split('.'),last=p.pop();p.reduce((q,k)=>q[k],o)[last]=v;}
 function audit(H,settings){
  const keys=new Set(),out=[],add=(id,expected,actual,pass)=>{
   if(keys.has(id))throw Error('duplicate witness '+id);
   keys.add(id);
   out.push({id,kind:'numeric',expected,actual:JSON.parse(JSON.stringify(actual)),tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});
  };
  const base=clone(settings&&settings.effect?settings:H.defaults());
  // Exact per-primitive signature: aggregate sums can coincide for symmetric
  // layouts, so changed frames compare the sampled primitives directly.
  const primSig=(k,p)=>k==='core'?[k,(p.vertices||[]).flatMap(v=>[round(v.x),round(v.y)]),p.rgba.map(round),p.blend??null]
   :k==='tongues'?[k,round(p.origin.x),round(p.origin.y),round(p.tip.x),round(p.tip.y),
    round(p.width),round(p.alpha),p.rgba.map(round),p.blend??null]
   :k==='sparks'?[k,p.index,round(p.x),round(p.y),round(p.age),round(p.alpha),p.rgba.map(round),p.blend??null]
   :[k,p.index,round(p.x),round(p.y),round(p.radius),round(p.age),p.rgba.map(round),p.blend??null];
  const layerSig=(s,k)=>JSON.stringify((s[k]||[]).map(p=>primSig(k,p)));
  const frameSig=s=>LAYERS.map(k=>layerSig(s,k)).join('|');
  const count=(s,k)=>(s[k]||[]).length;
  const alpha=(s,k)=>(s[k]||[]).reduce((n,p)=>n+p.rgba[3],0);
  function frames(cfg,times=TIMES){const p=H.compile(cfg);return {plan:p,list:times.map(t=>p.sample(t))};}
  function diff(a,b,scope){
   let changed=0,siblings=0;
   for(let i=0;i<a.list.length;i++){
    if(frameSig(a.list[i])!==frameSig(b.list[i]))changed++;
    if(scope&&LAYERS.some(k=>k!==scope&&layerSig(a.list[i],k)!==layerSig(b.list[i],k)))siblings++;
   }
   return {changedFrames:changed,sampledFrames:a.list.length,siblingLayerFrames:siblings};
  }
  const spikeCurve=c=>{c.effect.curves.emissionRate.keys=[
   {id:'k0',x:0,y:1,mode:'linear'},{id:'k1',x:.2,y:3,mode:'linear'},{id:'k2',x:1,y:0,mode:'linear'}];c.effect.sparkCount=20;};
  const waveCurve=c=>{c.effect.tongueGap=4;c.effect.tongueCount=20;c.effect.curves.spacingPx.keys=[
   {id:'k0',x:0,y:1,mode:'linear'},{id:'k1',x:.5,y:20,mode:'linear'},{id:'k2',x:1,y:1,mode:'linear'}];};
  const smokeOn=c=>{c.smoke.enabled=true;};
  const anchorSetup=(c,k,extra={})=>Object.assign(c.anchors[k],{type:'skeleton',space:'world',name:'',slot:''},extra);
  // ---- scalar parameters: one witness per blueprint key -------------------
  const cases=new Map();
  const addCase=(k,v,prepare=()=>{},scope=null)=>{if(cases.has(k))throw Error('duplicate '+k);cases.set(k,{v,prepare,scope});};
  for(const [k,args] of Object.entries({
   'effect.flashLength':[120],'effect.coneAngle':[80],'effect.flashWidth':[40],'effect.flashDuration':[12],
   'effect.tongueCount':[2],'effect.sparkCount':[3],'effect.sparkLifeFrames':[12],'effect.sparkSpeed':[500],
   'effect.burstFrames':[6],'effect.minInterval':[.5],'effect.timeJitter':[.4],'effect.tongueGap':[12],
   'effect.minGap':[20],'effect.maxGap':[2],'effect.spatialJitter':[.4],'effect.spatialMode':['clustered'],
   'effect.rateCurveEnabled':[true,spikeCurve],'effect.spacingCurveEnabled':[true,waveCurve],
   'smoke.enabled':[true,()=>{},'smoke'],'smoke.x':[25,smokeOn,'smoke'],'smoke.y':[15,smokeOn,'smoke'],
   'smoke.rotation':[30,smokeOn,'smoke'],'smoke.delayFrames':[6,smokeOn,'smoke'],'smoke.opacity':[.8,smokeOn,'smoke'],
   'smoke.seed':[1234,smokeOn,'smoke'],'blends.smoke':['add',smokeOn,'smoke'],
   'smoke.count':[8,smokeOn,'smoke'],'smoke.spreadFrames':[8,smokeOn,'smoke'],'smoke.lifeFrames':[30,smokeOn,'smoke'],
   'smoke.speed':[120,smokeOn,'smoke'],'smoke.radius':[12,smokeOn,'smoke'],'smoke.growth':[3.5,smokeOn,'smoke'],
   'smokeAnchor.type':['skeleton',smokeOn,'smoke'],'smokeAnchor.space':['local',c=>{smokeOn(c);c.smokeAnchor.type='skeleton';},'smoke'],
   'smokeAnchor.x':[300,smokeOn,'smoke'],'smokeAnchor.y':[200,smokeOn,'smoke'],'smokeAnchor.rotation':[35,smokeOn,'smoke']
  }))addCase(k,...args);
  for(const k of ['core','tongues','sparks']){
   for(const [field,v] of [['enabled',false],['x',25],['y',15],['rotation',30],['delayFrames',3],['opacity',.5]])addCase('effect.layers.'+k+'.'+field,v,()=>{},k);
   addCase('blends.'+k,'add',()=>{},k);
   addCase('anchors.'+k+'.type','skeleton',()=>{},k);
   addCase('anchors.'+k+'.space','local',c=>anchorSetup(c,k),k);
   addCase('anchors.'+k+'.x',300,()=>{},k);
   addCase('anchors.'+k+'.y',200,()=>{},k);
   addCase('anchors.'+k+'.rotation',35,()=>{},k);
  }
  addCase('effect.layers.tongues.seed',999,()=>{},'tongues');
  addCase('effect.layers.sparks.seed',999,()=>{},'sparks');
  addCase('effect.exportFrames',80);
  if(PARAMETERS.length!==cases.size||PARAMETERS.some(k=>!cases.has(k)))throw Error('parameter coverage mismatch');
  for(const key of PARAMETERS){
   const {v,prepare,scope}=cases.get(key);let actual,pass=false;
   try{
    if(key==='effect.exportFrames'){
     const A=H.authoring(),c=clone(base),d=clone(c);d.effect.exportFrames=v;
     const baseEnd=A.seek(99,c),changedEnd=A.seek(99,d),mid=A.seek(.5,d);
     actual={baseFrames:A.frameCount(c),changedFrames:A.frameCount(d),
      baseEnd:round(baseEnd),changedEnd:round(changedEnd),mid:round(mid)};
     pass=actual.baseFrames===40&&actual.changedFrames===80&&
      Math.abs(baseEnd-39/FPS)<1e-12&&Math.abs(changedEnd-79/FPS)<1e-12&&
      Math.abs(mid-.5)<1e-12;
    }else{
     const c=clone(base);prepare(c);
     // Companion edits are applied to both sides; only the witnessed scalar differs.
     const d=clone(c);setPath(d,key,v);
     actual=diff(frames(c),frames(d),scope);
     pass=actual.changedFrames>0&&(!scope||actual.siblingLayerFrames===0);
    }
   }catch(e){actual={error:String(e.message||e)};}
   add('parameter.'+key,key==='effect.exportFrames'?'The authored export frame count bounds the seekable timeline':
    'Changing the scalar changes sampled geometry, colour, visibility, schedule or render assignment',actual,pass);
  }
  // ---- per-layer independence ---------------------------------------------
  {
   const probe=()=>{const c=clone(base);smokeOn(c);return c;};
   const a=frames(probe());
   for(const k of LAYERS){
    const off=probe();if(k==='smoke')off.smoke.enabled=false;else off.effect.layers[k].enabled=false;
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
   const probe=()=>{const c=clone(base);smokeOn(c);return c;};
   const a=frames(probe());
   const check=(layer,dx,dy)=>{
    const moved=probe();const target=layer==='smoke'?moved.smoke:moved.effect.layers[layer];
    target.x+=dx;target.y+=dy;
    const b=frames(moved);
    let framesWith=0,checked=0,siblingFrames=0,exact=true;
    for(let i=0;i<a.list.length;i++){
     const pa=a.list[i][layer]||[],pb=b.list[i][layer]||[];
     if(pa.length!==pb.length){exact=false;continue;}
     if(pa.length)framesWith++;
     for(let j=0;j<pa.length;j++){
      checked++;const qa=pa[j],qb=pb[j];
      if(qa.index!==qb.index&&layer!=='core'&&layer!=='tongues'){exact=false;continue;}
      if(!eq(qa.rgba,qb.rgba))exact=false;
      if(layer==='core'){
       const va=qa.vertices||[],vb=qb.vertices||[];
       if(va.length!==vb.length)exact=false;
       else for(let q=0;q<va.length;q++){
        if(Math.abs(vb[q].x-va[q].x-dx)>1e-6||Math.abs(vb[q].y-va[q].y-dy)>1e-6)exact=false;
       }
      }else if(layer==='tongues'){
       if(Math.abs(qb.origin.x-qa.origin.x-dx)>1e-6||Math.abs(qb.origin.y-qa.origin.y-dy)>1e-6||
        Math.abs(qb.tip.x-qa.tip.x-dx)>1e-6||Math.abs(qb.tip.y-qa.tip.y-dy)>1e-6)exact=false;
      }else if(Math.abs(qb.x-qa.x-dx)>1e-6||Math.abs(qb.y-qa.y-dy)>1e-6)exact=false;
     }
     if(LAYERS.some(x=>x!==layer&&layerSig(a.list[i],x)!==layerSig(b.list[i],x)))siblingFrames++;
    }
    return {framesWith,primitivesChecked:checked,siblingFrames,exact};
   };
   const results={core:check('core',25,15),tongues:check('tongues',25,15),sparks:check('sparks',25,15),smoke:check('smoke',25,15)};
   add('offset.xy','A layer XY offset translates only that layer by the requested amount',results,
    Object.values(results).every(r=>r.framesWith>0&&r.primitivesChecked>0&&r.exact&&r.siblingFrames===0));
  }
  // ---- seam behavior -------------------------------------------------------
  {
   const p=H.compile(base),duration=base.effect.flashDuration/FPS;
   const start=p.sample(0),mid=p.sample(duration/2),end=p.sample(duration),tail=p.sample(39/FPS);
   const total=s=>LAYERS.reduce((n,k)=>n+count(s,k),0);
   const flash=s=>count(s,'core')+count(s,'tongues');
   add('seam.oneshot','The one-shot flash is visible at ignition, gone at the authored duration and export tail',
    {startPrimitives:total(start),midPrimitives:total(mid),flashAtEnd:flash(end),sparkAtEnd:count(end,'sparks'),
     tailPrimitives:total(tail),startAlpha:round(LAYERS.reduce((n,k)=>n+alpha(start,k),0))},
    flash(start)>0&&flash(mid)>0&&total(start)>0&&flash(end)===0&&total(tail)===0);
  }
  {
   const p=H.compile(base),a=p.sample(0),b=p.sample(1/FPS),late=p.sample(38/FPS);
   add('seam.export','The authored tail stays transparent while the ignition frame is distinct',
    {ignitionPrimitives:LAYERS.reduce((n,k)=>n+count(a,k),0),secondPrimitives:LAYERS.reduce((n,k)=>n+count(b,k),0),
     latePrimitives:LAYERS.reduce((n,k)=>n+count(late,k),0),ignitionDiffers:frameSig(a)!==frameSig(b)},
    frameSig(a)!==frameSig(b)&&LAYERS.reduce((n,k)=>n+count(late,k),0)===0);
  }
  // ---- mode distinctions ---------------------------------------------------
  {
   const modes=['even','random','stratified','clustered'];
   const samples=Object.fromEntries(modes.map(m=>{const c=clone(base);c.effect.spatialMode=m;return [m,layerSig(H.compile(c).sample(0),'tongues')];}));
   add('mode.spatial','Even, random, stratified and clustered placement put tongues at different distances',
    {even:samples.even.slice(0,80),random:samples.random.slice(0,80),stratified:samples.stratified.slice(0,80),clustered:samples.clustered.slice(0,80)},
    new Set(modes.map(m=>samples[m])).size===4);
  }
  {
   const a=clone(base),b=clone(a);spikeCurve(b);
   const off=layerSig(H.compile(a).sample(2/FPS),'sparks'),on=layerSig(H.compile(b).sample(2/FPS),'sparks');
   add('mode.frequency','The emission-rate curve changes the scheduled spark times when enabled',
    {uniformSparkSig:off.slice(0,80),customSparkSig:on.slice(0,80),identical:off===on},off.length>0&&off!==on);
  }
  {
   const a=clone(base),b=clone(a);b.blends.core='add';
   const normal=H.compile(a).sample(0).core[0]?.blend??null,additive=H.compile(b).sample(0).core[0]?.blend??null;
   add('mode.blend','The layer blend mode is carried into the sampled primitive assignment',
    {normal,additive,tongues:H.compile(a).sample(0).tongues[0]?.blend??null},
    normal==='normal'&&additive==='add'&&(H.compile(a).sample(0).tongues[0]?.blend??null)==='normal');
  }
  {
   const world=clone(base),skeleton=clone(world);skeleton.anchors.core.type='skeleton';
   const bone=clone(world);bone.anchors.core.type='bone';bone.anchors.core.name='root';
   const w=H.compile(world).sample(0).core.length,s=H.compile(skeleton).sample(0).core.length,b=H.compile(bone).sample(0).core.length;
   add('mode.anchor','World, skeleton and missing-bone anchor types resolve independently',
    {worldPrimitives:w,skeletonPrimitives:s,bonePrimitives:b},w>0&&s>0&&b===0);
  }
  {
   const off=clone(base),on=clone(off);smokeOn(on);
   const a=H.compile(off).sample(12/FPS),b=H.compile(on).sample(12/FPS);
   add('mode.smoke','The optional smoke layer is absent until enabled',{disabledCount:count(a,'smoke'),enabledCount:count(b,'smoke')},
    count(a,'smoke')===0&&count(b,'smoke')>0);
  }
  // ---- extremes ------------------------------------------------------------
  {
   const c=H.defaults();
   Object.assign(c.effect,{flashLength:260,coneAngle:150,flashWidth:100,flashDuration:24,tongueCount:20,
    sparkCount:50,sparkLifeFrames:60,sparkSpeed:10000,burstFrames:24,minInterval:1,timeJitter:.45,
    tongueGap:1,minGap:1,maxGap:30,spatialJitter:.45,exportFrames:3600,spatialMode:'clustered'});
   for(const l of Object.values(c.effect.layers))Object.assign(l,{enabled:true,x:0,y:0,rotation:0,delayFrames:0,opacity:1});
   Object.assign(c.smoke,{enabled:true,count:16,spreadFrames:24,lifeFrames:120,speed:1000,radius:100,growth:4,opacity:1});
   const p=H.compile(c);
   let finite=true,alphaOk=true,maxTotal=0,perLayer={};
   for(const f of [0,2,9,17,30,45,58,100,119]){
    const s=p.sample(f/60);let total=0;
    for(const k of LAYERS){let n=0;for(const q of s[k]||[]){n++;
     const values=k==='core'?(q.vertices||[]).flatMap(v=>[v.x,v.y]):k==='tongues'?[q.origin.x,q.origin.y,q.tip.x,q.tip.y,q.width,q.alpha]:[q.x,q.y,q.radius??0,q.age??0];
     if(![...values,...q.rgba].every(Number.isFinite))finite=false;
     if(!(q.rgba[3]>=0&&q.rgba[3]<=1))alphaOk=false;}
     perLayer[k]=Math.max(perLayer[k]||0,n);total+=n;}
    maxTotal=Math.max(maxTotal,total);
   }
   add('extremes.high','Maximum settings stay finite, alpha-bounded and inside the published per-layer caps',
    {caps:CAPS,finite,alphaOk,maxTotal,perLayer},
    finite&&alphaOk&&maxTotal>0&&maxTotal<=87&&LAYERS.every(k=>perLayer[k]<=CAPS[k])&&perLayer.core===1);
  }
  {
   const c=H.defaults();
   Object.assign(c.effect,{flashLength:8,coneAngle:5,flashWidth:2,flashDuration:1,tongueCount:1,sparkCount:0,
    sparkLifeFrames:1,sparkSpeed:0,burstFrames:1,minInterval:1,timeJitter:.45,tongueGap:1,minGap:1,maxGap:1,
    spatialJitter:.45,exportFrames:1,spatialMode:'even'});
   c.effect.layers.core.opacity=0;c.effect.layers.tongues.opacity=0;c.effect.layers.sparks.opacity=0;
   Object.assign(c.smoke,{enabled:false,count:0,opacity:0});
   const p=H.compile(c);
   let finite=true,alphaOk=true,primitives=0;
   for(const f of [0,1]){
    const s=p.sample(f/60);
    for(const k of LAYERS)for(const q of s[k]||[]){primitives++;
     const values=k==='core'?(q.vertices||[]).flatMap(v=>[v.x,v.y]):k==='tongues'?[q.origin.x,q.origin.y,q.tip.x,q.tip.y,q.width,q.alpha]:[q.x,q.y,q.radius??0,q.age??0];
     if(![...values,...q.rgba].every(Number.isFinite))finite=false;
     if(!(q.rgba[3]>=0&&q.rgba[3]<=1))alphaOk=false;}
   }
   add('extremes.low','Minimum settings stay finite and suppress every visible primitive',
    {primitives,finite,alphaOk},finite&&alphaOk&&primitives===0);
  }
  return out;
 }
 return {audit};
});
