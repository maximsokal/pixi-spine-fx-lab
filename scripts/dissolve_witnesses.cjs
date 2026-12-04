'use strict';
// GAME-11 Dissolve: parameter-specific numerical witnesses measured from the
// real FxDissolve sampling output. Never hashes settings: every witness
// compares measured progress, grid values, event times, particle geometry,
// composited pixels or resolved poses.
// H = helpers over the dissolve modules:
// defaults/compile/caps/authoring/layers/composite (see test_dissolve_browser.py).
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxDissolveWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v)),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const round=v=>Number.isFinite(v)?Math.round(v*1000)/1000:null;
 const LAYERS=['mask','edge','debris'];
 const TIMES=[2,5,9,14,20,28,36].map(f=>f/60);
 // Debris only originates where the frontier contour crosses source alpha, so
 // sample late frames where the default progress curve is past the midpoint.
 const PTIMES=[30,34,38].map(f=>f/60);
 // Exactly the 32 scalar keys declared by the dissolve blueprint, in
 // blueprint order.
 const PARAMETERS=[
  'mode','durationFrames','endpoint','noiseScale','edgeWidth','edgeGlow','direction','particleRate',
  'roughness','lifetimeFrames','particleSize','driftSpeed','intervalFrames','minIntervalFrames',
  'timeJitter','burstEnabled','burstCount','burstStartFrame','burstDelayFrames','spacingPx','minGapPx',
  'maxGapPx','spatialJitter','distribution','seed','quality','style','frequencySource',
  'rect.x','rect.y','rect.width','rect.height'
 ];
 function audit(H,settings){
  const keys=new Set(),out=[],add=(id,expected,actual,pass)=>{
   if(keys.has(id))throw Error('duplicate witness '+id);
   keys.add(id);
   out.push({id,kind:'numeric',expected,actual:JSON.parse(JSON.stringify(actual)),tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});
  };
  const base=clone(settings);
  const poses=()=>({local:{x:256,y:256,rotation:0,scale:1},bones:{}});
  // Deterministic alpha raster shaped relative to the capture rect, standing in
  // for the captured source alpha the runtime supplies to prepare().
  function raster(c){
   const {x,y,width,height}=c.rect,a=new Uint8Array(width*height);
   const cx=x+width/2,cy=y+height/2,hw=width*.28,hh=height*.34,r=Math.min(width,height)*.1,r2=r*r;
   for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const wx=x+i,wy=y+j,dx=wx-cx,dy=wy-cy;
    if(Math.abs(dx)<=hw&&Math.abs(dy)<=hh&&dx*dx+dy*dy>=r2)a[j*width+i]=255;
   }
   return a;
  }
  const plan=c=>H.compile(c);
  const frameStates=(c,times=TIMES)=>{const p=plan(c);return times.map(t=>p.states(t,poses(),true));};
  const frameParticles=(c,times=PTIMES)=>{
   const p=plan(c),alpha=raster(p.settings),prep=p.prepare(()=>({alpha,poses:poses()}));
   return times.map(t=>prep.sample(t,poses()));
  };
  function stateDelta(a,b){
   const sa=a.states,sb=b.states;if(sa.length!==sb.length)return 1;
   let d=0;
   for(let i=0;i<sa.length;i++){
    const x=sa[i],y=sb[i];
    if(x.id!==y.id||x.layer!==y.layer||x.blend!==y.blend||x.placement!==y.placement)d++;
    for(const k of ['u','progress','alpha','glow'])if(Math.abs(x[k]-y[k])>1e-6)d++;
    if(Boolean(x.grid)!==Boolean(y.grid))d++;
    else if(x.grid){
     if(x.grid.nx!==y.grid.nx||x.grid.ny!==y.grid.ny||x.grid.rect.x!==y.grid.rect.x||x.grid.rect.y!==y.grid.rect.y)d++;
     else{let ch=0;for(let j=0;j<x.grid.values.length;j++)if(x.grid.values[j]!==y.grid.values[j])ch++;if(ch)d++;}
    }
   }
   return d;
  }
  function diffStates(a,b){let changed=0;for(let i=0;i<a.length;i++)if(stateDelta(a[i],b[i])>0)changed++;return {changedFrames:changed,sampledFrames:a.length};}
  const particleSig=f=>f.particles.map(p=>[p.id,round(p.x),round(p.y),round(p.radius),
   round(p.rgba[0]),round(p.rgba[1]),round(p.rgba[2]),round(p.rgba[3]),round(p.age),
   round(p.origin[0]),round(p.origin[1]),p.blend,p.placement]);
  function diffParticles(a,b){
   let changed=0,total=0;
   for(let i=0;i<a.length;i++){total+=a[i].particles.length;if(!eq(particleSig(a[i]),particleSig(b[i])))changed++;}
   return {changedFrames:changed,sampledFrames:a.length,particles:total};
  }
  const eventSig=c=>plan(c).schedules.flatMap(s=>s.births.map(b=>[s.id,b.id,b.stream,b.frame,round(b.time)]));
  function diffEvents(a,b){const x=eventSig(a),y=eventSig(b);return {baseEvents:x.length,changedEvents:y.length,identical:eq(x,y)};}
  const layerSig=(f,k)=>JSON.stringify(f.states.filter(s=>s.layer===k).map(s=>[s.id,round(s.u),round(s.progress),round(s.alpha),round(s.glow),s.blend,s.placement,
   s.grid?[s.grid.nx,s.grid.ny,s.grid.rect.x,s.grid.rect.y,s.grid.values.length,
    Array.from(s.grid.values).reduce((n,v)=>n+v,0),Math.min.apply(null,s.grid.values),Math.max.apply(null,s.grid.values)]:null]));
  // ---- scalar parameters: one witness per blueprint key -------------------
  const cases=new Map();
  const addCase=(k,v,o={})=>{if(cases.has(k))throw Error('duplicate '+k);cases.set(k,{v,prepare:o.prepare||(()=>{}),mode:o.mode||'states'});};
  const interval=c=>{c.frequencySource='interval';};
  const burst=c=>{c.burstEnabled=true;};
  for(const [k,args] of Object.entries({
   durationFrames:[30],noiseScale:[.08],edgeGlow:[1.7],direction:[90],particleRate:[90,()=>{},'events'],roughness:[.9],
   lifetimeFrames:[30,()=>{},'particles'],particleSize:[8,()=>{},'particles'],driftSpeed:[140,()=>{},'particles'],
   intervalFrames:[10,interval,'events'],minIntervalFrames:[5,interval,'events'],timeJitter:[.45,interval,'events'],
   burstEnabled:[true,()=>{},'events'],burstCount:[20,burst,'events'],burstStartFrame:[5,burst,'events'],
   burstDelayFrames:[2,c=>{burst(c);c.burstCount=6;},'events'],
   spacingPx:[30,()=>{},'particles'],minGapPx:[10,()=>{},'particles'],maxGapPx:[4,()=>{},'particles'],
   spatialJitter:[.45,()=>{},'particles'],distribution:['random',()=>{},'particles'],seed:[999],style:['magical',()=>{},'particles'],
   frequencySource:['interval',()=>{},'events'],'rect.x':[32],'rect.y':[32],'rect.width':[480],'rect.height':[480]
  }))addCase(k,args[0],{prepare:args[1]||(()=>{}),mode:args[2]||'states'});
  addCase('mode','oneShot');
  addCase('endpoint','grayscale');
  addCase('edgeWidth',30);
  addCase('quality','high');
  if(PARAMETERS.length!==cases.size||PARAMETERS.some(k=>!cases.has(k)))throw Error('parameter coverage mismatch');
  for(const key of PARAMETERS){
   let actual,pass=false;
   try{
    if(key==='mode'){
     const p=plan(base),A=H.authoring();let rejects=false;
     try{H.compile(Object.assign(clone(base),{mode:'loop'}));}catch(e){rejects=true;}
     actual={mode:p.settings.mode,lastFrame:A.lastFrame(p.settings),durationFrames:p.settings.durationFrames,rejectsUnknownMode:rejects};
     pass=p.settings.mode==='oneShot'&&A.lastFrame(p.settings)===p.settings.durationFrames-1&&rejects;
    }else if(key==='endpoint'){
     const src=[128,64,32,200],end=(base.durationFrames-1)/60,st=plan(base).states(end,poses(),false).states;
     const disappear=H.composite(base,src,256,256,end,st),gray=H.composite(Object.assign(clone(base),{endpoint:'grayscale'}),src,256,256,end,st);
     actual={disappear,grayscale:gray};
     pass=disappear[3]===0&&gray[3]===200&&gray[0]===gray[1]&&gray[1]===gray[2];
    }else if(key==='edgeWidth'){
     const c=Object.assign(clone(base),{edgeWidth:30}),t=12/60,st=plan(base).states(t,poses(),true).states;
     let changed=0,checked=0;
     for(let y=4;y<512;y+=8)for(let x=4;x<512;x+=8){
      const src=[160,120,90,200];
      checked++;
      if(!eq(H.composite(base,src,x,y,t,st),H.composite(c,src,x,y,t,st)))changed++;
     }
     actual={changedPixels:changed,sampledPixels:checked};
     pass=changed>0;
    }else if(key==='quality'){
     const accepts=q=>{try{H.compile(q);return true;}catch(e){return false;}};
     const heavy=clone(base);
     Object.assign(heavy,{quality:'low',particleRate:300,lifetimeFrames:60,durationFrames:40});
     heavy.emitters=[0,1,2,3].map(i=>{const e=clone(base.emitters[0]);e.id='dissolve'+(i+1);e.seed=1034+i*137;return e;});
     const low=clone(heavy),balanced=clone(heavy),high=clone(heavy);
     low.quality='low';balanced.quality='balanced';high.quality='high';
     let reserved=null;try{reserved=H.compile(high).reserved;}catch(e){}
     actual={quality:high.quality,reserved,acceptsLow:accepts(low),acceptsBalanced:accepts(balanced),acceptsHigh:accepts(high)};
     pass=accepts(low)===false&&accepts(high)===true&&Number.isFinite(reserved)&&reserved>256;
    }else{
     const c=clone(base),meta=cases.get(key);
     meta.prepare(c);
     const d=clone(c),path=key.split('.'),last=path.pop();
     path.reduce((o,k)=>o[k],d)[last]=meta.v;
     actual=meta.mode==='particles'?diffParticles(frameParticles(c),frameParticles(d)):
      meta.mode==='events'?diffEvents(c,d):diffStates(frameStates(c),frameStates(d));
     pass=meta.mode==='events'?(!actual.identical&&actual.baseEvents>0&&actual.changedEvents>0):actual.changedFrames>0;
    }
   }catch(e){actual={error:String(e.message||e)};}
   add('parameter.'+key,key==='mode'?'The one-shot mode is carried into settings and bounds the authored timeline':
    key==='endpoint'?'Disappear removes alpha at the endpoint while grayscale preserves it and desaturates colour':
    key==='edgeWidth'?'Changing the edge width changes the composited edge band around the frontier':
    key==='quality'?'Quality selects the published reserved budget and rejects a heavy plan only at low':
    'Changing the scalar changes sampled progress, grid values, events, particles, poses or composite pixels',actual,pass);
  }
  // ---- per-layer independence ---------------------------------------------
  for(const k of LAYERS){
   const off=clone(base);off.emitters[0].layers[k].enabled=false;
   if(k==='debris'){
    const a=frameParticles(base),b=frameParticles(off);
    let ownOn=0,ownOff=0,siblingFrames=0;
    for(let i=0;i<a.length;i++){
     ownOn+=a[i].particles.length;ownOff+=b[i].particles.length;
     if(['mask','edge'].some(x=>layerSig(a[i],x)!==layerSig(b[i],x)))siblingFrames++;
    }
    add('layer.debris','Disabling the debris layer removes only its particles',{ownOn,ownOff,siblingFrames},ownOn>0&&ownOff===0&&siblingFrames===0);
   }else{
    const a=frameStates(base,[4,9,14,20,28].map(f=>f/60)),b=frameStates(off,[4,9,14,20,28].map(f=>f/60));
    let ownOn=0,ownOff=0,siblingFrames=0;
    for(let i=0;i<a.length;i++){
     ownOn+=a[i].states.filter(s=>s.layer===k).length;ownOff+=b[i].states.filter(s=>s.layer===k).length;
     if(LAYERS.some(x=>x!==k&&layerSig(a[i],x)!==layerSig(b[i],x)))siblingFrames++;
    }
    add('layer.'+k,'Disabling a layer removes only its states',{ownOn,ownOff,siblingFrames},ownOn>0&&ownOff===0&&siblingFrames===0);
   }
  }
  // ---- XY offset isolation -------------------------------------------------
  for(const k of LAYERS){
   const shifted=clone(base);shifted.emitters[0].layers[k].x+=25;
   const times=[4,9,14,20,28].map(f=>f/60),a=frameStates(base,times),b=frameStates(shifted,times);
   let framesWith=0,statesChecked=0,siblingFrames=0,exact=true;
   for(let i=0;i<a.length;i++){
    const pa=a[i].states.filter(s=>s.layer===k),pb=b[i].states.filter(s=>s.layer===k);
    if(pa.length!==pb.length){exact=false;continue;}
    if(pa.length)framesWith++;
    for(let j=0;j<pa.length;j++){
     statesChecked++;
     if(pa[j].id!==pb[j].id){exact=false;continue;}
     const dx=pb[j].pose.x-pa[j].pose.x,dy=pb[j].pose.y-pa[j].pose.y;
     if(Math.abs(dx-25)>1e-6||Math.abs(dy)>1e-6)exact=false;
    }
    if(LAYERS.some(x=>x!==k&&layerSig(a[i],x)!==layerSig(b[i],x)))siblingFrames++;
   }
   add('offset.'+k,'A layer x offset translates only that layer pose by the requested amount',
    {framesWith,statesChecked,siblingFrames,exact},framesWith>0&&statesChecked>0&&exact&&siblingFrames===0);
  }
  // ---- one-shot seam -------------------------------------------------------
  {
   const p=plan(base),end=(base.durationFrames-1)/60;
   const at=t=>p.states(Math.min(t,end),poses(),false).states;
   const progress=(ss,k)=>{const v=ss.filter(s=>s.layer===k);return v.length?round(v[0].progress):null;};
   const start=at(0),mid=at(end/2),late=at(end*.9),blank=at(end),beyond=at(end+1/60);
   const src=[200,150,100,255];
   const startAlpha=H.composite(base,src,256,256,0,start)[3],endAlpha=H.composite(base,src,256,256,end,blank)[3],
    beyondAlpha=H.composite(base,src,256,256,end+1/60,beyond)[3];
   const endParticles=frameParticles(base,[end])[0].particles.length;
   add('seam.oneshot','The one-shot starts at zero progress, advances through the frontier and ends fully removed without wrapping',
    {startProgress:progress(start,'mask'),midProgress:progress(mid,'mask'),lateProgress:progress(late,'mask'),
     endProgress:progress(blank,'mask'),beyondProgress:progress(beyond,'mask'),
     startAlpha,endAlpha,beyondAlpha,endParticles},
    progress(start,'mask')===0&&progress(mid,'mask')>0&&progress(mid,'mask')<1&&progress(late,'mask')>progress(mid,'mask')&&
    progress(blank,'mask')===1&&progress(beyond,'mask')===1&&startAlpha===255&&endAlpha===0&&beyondAlpha===0&&endParticles===0);
  }
  // ---- mode distinctions ---------------------------------------------------
  {
   const dists=mode=>{
    const c=clone(base);c.distribution=mode;
    const p=plan(c),alpha=raster(p.settings),prep=p.prepare(()=>({alpha,poses:poses()}));
    return PTIMES.flatMap(t=>prep.sample(t,poses()).particles.map(q=>round(q.origin[0])+','+round(q.origin[1]))).slice(0,10);
   };
   const even=dists('even'),random=dists('random'),stratified=dists('stratified'),clustered=dists('clustered');
   add('mode.distribution','Even, random, stratified and clustered distributions place different frontier origins',
    {even,random,stratified,clustered},
    even.length>0&&!eq(even,random)&&!eq(even,stratified)&&!eq(even,clustered));
  }
  {
   const births=c=>plan(c).schedules.flatMap(s=>s.births.map(b=>round(b.time)));
   const rate=births(base),interval=births(Object.assign(clone(base),{frequencySource:'interval',intervalFrames:5}));
   add('mode.frequency','Rate and interval frequency sources schedule different debris birth times',
    {rate:rate.slice(0,6),interval:interval.slice(0,6),rateCount:rate.length,intervalCount:interval.length},
    rate.length>0&&interval.length>0&&!eq(rate,interval));
  }
  {
   const c=clone(base);
   const radius=style=>{
    const x=clone(c);x.style=style;
    const p=plan(x),alpha=raster(p.settings),prep=p.prepare(()=>({alpha,poses:poses()}));
    const f=prep.sample(38/60,poses());
    return f.particles.length?round(Math.max.apply(null,f.particles.map(q=>q.radius))):null;
   };
   const natural=radius('natural'),magical=radius('magical');
   add('mode.style','The magical style scales the debris radius relative to natural at the same age',
    {natural,magical,ratio:natural&&magical?round(magical/natural):null},natural>0&&magical>natural);
  }
  // ---- extremes ------------------------------------------------------------
  {
   const c=clone(base);
   Object.assign(c,{durationFrames:40,particleRate:300,lifetimeFrames:60,quality:'high',edgeWidth:65,edgeGlow:2,
    noiseScale:.25,roughness:1,spacingPx:2,minGapPx:2,maxGapPx:2,spatialJitter:.45,distribution:'clustered',
    burstEnabled:true,burstCount:64,burstStartFrame:1,burstDelayFrames:.5,timeJitter:.45,minIntervalFrames:0});
   c.emitters=[0,1,2,3].map(i=>{const e=clone(base.emitters[0]);e.id='dissolve'+(i+1);e.seed=1034+i*137;return e;});
   const p=plan(c);
   let finite=true,alphaOk=true,maxGrid=0,states=0;
   for(const f of [0,2,9,17,30,39]){
    const s=p.states(f/60,poses(),true).states;states=Math.max(states,s.length);
    for(const q of s){
     if(![q.u,q.progress,q.alpha,q.glow].every(Number.isFinite))finite=false;
     if(!(q.alpha>=0&&q.alpha<=1&&q.progress>=0&&q.progress<=1))alphaOk=false;
     if(q.grid){
      maxGrid=Math.max(maxGrid,(q.grid.nx+1)*(q.grid.ny+1));
      if(!Array.from(q.grid.values).every(v=>Number.isFinite(v)&&v>=0&&v<=65535))finite=false;
     }
    }
   }
   add('extremes.high','Four emitters at maximum settings stay finite, alpha-bounded and inside the published grid budget',
    {reserved:p.reserved,budget:2048,maxGrid,maxGridCap:H.caps().maxGridNodes,states,finite,alphaOk},
    finite&&alphaOk&&maxGrid>0&&maxGrid<=H.caps().maxGridNodes&&p.reserved<=2048);
  }
  {
   const c=clone(base);
   Object.assign(c,{durationFrames:2,particleRate:0,edgeWidth:0,edgeGlow:0,noiseScale:.002,roughness:0,
    lifetimeFrames:1,particleSize:.5,driftSpeed:0,spacingPx:95,minGapPx:95,maxGapPx:95,spatialJitter:0,
    distribution:'even',burstEnabled:false,rect:{x:0,y:0,width:8,height:8},seed:0});
   const p=plan(c);
   let finite=true,alphaOk=true;
   for(const f of [0,1])for(const q of p.states(f/60,poses(),true).states){
    if(![q.u,q.progress,q.alpha,q.glow].every(Number.isFinite))finite=false;
    if(!(q.alpha>=0&&q.alpha<=1&&q.progress>=0&&q.progress<=1))alphaOk=false;
   }
   const particles=frameParticles(c,[0,1/60]).reduce((n,f)=>n+f.particles.length,0);
   add('extremes.low','Minimum settings stay finite and suppress the debris layer',
    {finite,alphaOk,particles},finite&&alphaOk&&particles===0);
  }
  return out;
 }
 return {audit};
});
