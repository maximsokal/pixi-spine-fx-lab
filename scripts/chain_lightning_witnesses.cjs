'use strict';
// ELEC-02 Chain Lightning: parameter-specific numerical witnesses measured from
// the real FxChainLightning sampling output. Never hashes settings: every
// witness compares measured primitive counts, positions, alphas or resolved
// anchor numbers.
// H = helpers over the chain-lightning modules:
// defaults/compile/budgets/layers/resolve/context (see test_chain_lightning_browser.py).
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxChainLightningWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v)),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const round=v=>Number.isFinite(v)?Math.round(v*1000)/1000:null;
 const LAYERS=['arcs','branches','glow'],FPS=60;
 const TIMES=[2,3,5,7,9,12,15,17,20,25,30,34,38].map(f=>f/FPS);
 const E='targets.0.';
 // Exactly the 72 scalar keys declared by the chain-lightning blueprint, in
 // blueprint order: 29 top-level settings, quality, source anchor (5), target
 // anchor (5), target controls (5) and 3 layers x 9 fields.
 const PARAMETERS=[
  'durationFrames','fadeFrames','arcWidth','jumpDelay','arcGap','branchSpread','jitter','smoothness',
  'arcLifeFrames','branchLifeFrames','glowLifeFrames','branchCount','branchLength','branchWidthRatio',
  'sparkGap','sparkSize','sparkSpeed','glowRadius','glowStrength','restrikeRate','intervalFrames',
  'minIntervalFrames','timeJitter','minGap','maxGap','spatialJitter','quality','frequencySource',
  'restrikes','spacingCurveEnabled',
  'source.type','source.space','source.x','source.y','source.rotation',
  E+'anchor.type',E+'anchor.space',E+'anchor.x',E+'anchor.y',E+'anchor.rotation',
  E+'enabled',E+'x',E+'y',E+'delayFrames',E+'seed',
  ...['arcs','branches','glow'].flatMap(k=>['enabled','visible','x','y','delayFrames','seed','opacity','blend','order'].map(f=>E+'layers.'+k+'.'+f))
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
  function nums(s,k,targetId){let count=0,pos=0,alpha=0,mix=0;for(const p of s[k]||[]){if(targetId&&p.emitterId!==targetId)continue;count++;alpha+=p.rgba[3];mix+=(p.blend==='add'?1:0)+(p.order==='front'?2:0);if(p.kind==='disc')pos+=Math.abs(p.x)+Math.abs(p.y)+Math.abs(p.radius);else for(const v of p.positions)pos+=Math.abs(v);}return {count,pos,alpha,mix};}
  const delta=(a,b,k,targetId)=>{const x=nums(a,k,targetId),y=nums(b,k,targetId);return Math.abs(x.count-y.count)+Math.abs(x.pos-y.pos)+Math.abs(x.alpha-y.alpha)+Math.abs(x.mix-y.mix);};
  function diff(a,b,scope){let changed=0,siblings=0,unrelated=0;for(let i=0;i<a.length;i++){const mag=LAYERS.reduce((n,k)=>n+delta(a[i],b[i],k),0);if(mag>1e-9)changed++;if(scope&&LAYERS.some(k=>k!==scope&&delta(a[i],b[i],k)>1e-9))siblings++;if(scope&&LAYERS.some(k=>['target-2','target-3','target-4'].some(t=>delta(a[i],b[i],k,t)>1e-9)))unrelated++;}return {changedFrames:changed,sampledFrames:a.length,siblingLayerFrames:siblings,unrelatedTargetFrames:unrelated};}
  // ---- scalar parameters: one witness per blueprint key -------------------
  const cases=new Map();
  const addCase=(k,v,prepare=()=>{},scope=null)=>{if(cases.has(k))throw Error('duplicate '+k);cases.set(k,{v,prepare,scope});};
  const restrike=c=>{c.restrikes=true;c.durationFrames=60;},interval=c=>{restrike(c);c.frequencySource='interval';},gap=c=>{c.arcGap=8;c.branchCount=4;},spacing=c=>{gap(c);for(const k of c.curves.spacing.keys)k.y=25;};
  for(const [k,args] of Object.entries({
   durationFrames:[50,c=>{c.glowLifeFrames=40;}],fadeFrames:[20],arcWidth:[8],jumpDelay:[8],arcGap:[25],
   branchSpread:[85],jitter:[.1],smoothness:[.8],arcLifeFrames:[20],branchLifeFrames:[20],glowLifeFrames:[25],
   branchCount:[4],branchLength:[45],branchWidthRatio:[.8],sparkGap:[20],sparkSize:[5],sparkSpeed:[150],
   glowRadius:[35],glowStrength:[.4],restrikeRate:[30,restrike],intervalFrames:[9,interval],
   minIntervalFrames:[10,restrike],timeJitter:[0,restrike],minGap:[22,gap],maxGap:[4,gap],
   spatialJitter:[.4,gap],frequencySource:['interval',c=>{restrike(c);c.intervalFrames=8;}],
   restrikes:[true],spacingCurveEnabled:[true,spacing]}))addCase(k,...args);
  addCase('quality','low');
  const target=c=>c.targets[0],bone=a=>Object.assign(a,{type:'bone',name:'weapon',space:'world',x:20,y:10});
  addCase('source.type','bone',c=>{c.source.name='weapon';});
  addCase('source.space','local',c=>bone(c.source));addCase('source.x',80);addCase('source.y',280);addCase('source.rotation',35);
  addCase(E+'anchor.type','bone',c=>{target(c).anchor.name='weapon';});
  addCase(E+'anchor.space','local',c=>bone(target(c).anchor));
  addCase(E+'anchor.x',170);addCase(E+'anchor.y',215);
  addCase(E+'anchor.rotation',35,c=>{target(c).x=20;target(c).y=12;});
  for(const [k,v] of [['enabled',false],['x',20],['y',25],['delayFrames',5],['seed',1234]])addCase(E+k,v);
  for(const k of LAYERS)for(const [field,v] of [['enabled',false],['visible',false],['x',20],['y',25],['delayFrames',5],['seed',1234],['opacity',.4],['blend','normal'],['order',k==='glow'?'front':'behind']])addCase(E+'layers.'+k+'.'+field,v,()=>{},k);
  if(PARAMETERS.length!==cases.size||PARAMETERS.some(k=>!cases.has(k)))throw Error('parameter coverage mismatch');
  const budgets=H.budgets();
  function quality(){const c=H.defaults();c.durationFrames=120;c.restrikes=true;c.restrikeRate=30;c.jumpDelay=0;c.arcGap=90;c.branchCount=0;c.sparkGap=15;c.arcLifeFrames=c.branchLifeFrames=c.glowLifeFrames=30;const p=H.compile(c);let rejected=false;try{H.compile({...c,quality:'low'});}catch(e){if(!/budget/.test(e.message))throw e;rejected=true;}const hi=H.compile({...c,quality:'high'});return {primitiveBound:p.meta.primitiveBound,vertexBound:p.meta.vertexBound,lowLimit:budgets.low,lowRejected:rejected,highSame:eq(p.sample(.15),hi.sample(.15))};}
  for(const key of PARAMETERS){
   const {v,prepare,scope}=cases.get(key);let actual,pass=false;
   try{
    if(key==='quality'){actual=quality();pass=actual.lowRejected&&actual.primitiveBound>actual.lowLimit&&actual.highSame;}
    else{const c=H.defaults();prepare(c);const d=clone(c),path=key.split('.'),last=path.pop();path.reduce((o,k)=>o[k],d)[last]=v;
     actual=diff(frames(c),frames(d),scope);
     // The incoming arc path is shared with branches, so an arc seed can affect both.
     pass=actual.changedFrames>0&&(!scope||actual.siblingLayerFrames===0||key===E+'layers.arcs.seed')&&actual.unrelatedTargetFrames===0;}
   }catch(e){actual={error:String(e.message||e)};}
   add('parameter.'+key,key==='quality'?'Low rejects the over-budget fixture while high preserves motion':'Changing the scalar changes sampled geometry, colour, visibility or render assignment',actual,pass);
  }
  // ---- per-target independence ---------------------------------------------
  {
   const cfg=clone(base),changed=clone(cfg);changed.targets[0].layers.glow.opacity=.35;
   const a=frames(cfg),b=frames(changed);let glowChanged=0,otherLayerFrames=0,otherTargetFrames=0;
   for(let i=0;i<a.length;i++){
    if(delta(a[i],b[i],'glow','target-1')>1e-9)glowChanged++;
    if(LAYERS.filter(k=>k!=='glow').some(k=>delta(a[i],b[i],k)>1e-9))otherLayerFrames++;
    if(LAYERS.some(k=>['target-2','target-3','target-4'].some(t=>delta(a[i],b[i],k,t)>1e-9)))otherTargetFrames++;
   }
   add('target.independence','A target layer control changes only that target layer',{glowChangedFrames:glowChanged,otherLayerFrames,otherTargetFrames,sampledFrames:a.length},glowChanged>0&&otherLayerFrames===0&&otherTargetFrames===0);
  }
  {
   const reordered=clone(base);reordered.targets.reverse();const a=frames(base),b=frames(reordered);
   let changed=0,total=0;for(let i=0;i<a.length;i++){const mag=LAYERS.reduce((n,k)=>n+delta(a[i],b[i],k),0);total+=mag;if(mag>1e-9)changed++;}
   add('target.order','Reordering targets changes the ordered routing',{changedFrames:changed,totalDelta:round(total)},changed>0);
  }
  // ---- path and anchor checks ----------------------------------------------
  {
   const p=H.compile(base),s=p.sample(9/60,H.resolve(p.settings,ctx()));
   const secs=s.arcs.filter(x=>x.emitterId==='target-1'&&x.kind==='ribbon').flatMap(x=>x.sections);
   const start=secs.reduce((m,q)=>q.distance<m.distance?q:m,secs[0]),end=secs.reduce((m,q)=>q.distance>m.distance?q:m,secs[0]);
   const t=base.targets[0].anchor,length=Math.hypot(t.x-base.source.x,t.y-base.source.y);
   const startError=Math.max(Math.abs(start.x-base.source.x),Math.abs(start.y-base.source.y));
   const endError=Math.max(Math.abs(end.x-t.x),Math.abs(end.y-t.y));
   const lengthError=Math.abs(end.distance-length);
   add('path.anchor','The first ribbon spans the resolved source to target anchors',{sections:secs.length,startError:round(startError),endError:round(endError),lengthError:round(lengthError),expectedLength:round(length)},secs.length>1&&startError<1&&endError<1&&lengthError<1);
  }
  {
   const cfg=clone(base);cfg.targets[0].anchor={type:'bone',space:'world',name:'absent',slot:'',x:0,y:0,rotation:0};
   const s=H.compile(cfg).sample(17/60,H.resolve(H.compile(cfg).settings,ctx()));
   const count=(k,t)=>s[k].filter(p=>p.emitterId===t).length;
   add('path.missing','A missing anchor suppresses incident links without bridging',{missing:s.missing.slice(),target1:LAYERS.map(k=>[k,count(k,'target-1')]),target2Arcs:count('arcs','target-2'),target2Glow:count('glow','target-2'),target3Arcs:count('arcs','target-3')},
    s.missing.includes('target-1')&&LAYERS.every(k=>count(k,'target-1')===0)&&count('arcs','target-2')===0&&count('glow','target-2')>0&&count('arcs','target-3')>0);
  }
  {
   const cfg=clone(base);cfg.targets[1].anchor={...cfg.targets[0].anchor};
   const s=H.compile(cfg).sample(17/60,H.resolve(H.compile(cfg).settings,ctx()));
   const arcs=s.arcs.filter(p=>p.emitterId==='target-2').length,glow=s.glow.filter(p=>p.emitterId==='target-2').length;
   add('path.coincident','Coincident targets produce no ribbon but retain local glow',{target2Arcs:arcs,target2Glow:glow},arcs===0&&glow>0);
  }
  {
   const cfg=clone(base);cfg.targets[0].anchor.x=cfg.source.x+2000;
   const s=H.compile(cfg).sample(9/60,H.resolve(H.compile(cfg).settings,ctx()));
   const arcs=s.arcs.filter(p=>p.emitterId==='target-1').length;
   add('path.overcap','A link beyond the 1024 px capacity is reported and not drawn',{capacityExceeded:s.capacityExceeded.slice(),target1Arcs:arcs,maxLink:H.compile(cfg).meta.maxLink},s.capacityExceeded.includes('source>target-1')&&arcs===0);
  }
  {
   const ctxObj=ctx(),sk=ctxObj.model.skeleton.findBone('weapon'),w=ctxObj.world.toLocal({x:sk.worldX,y:sk.worldY},ctxObj.model);
   const make=r=>{const c=clone(base);c.targets[0].anchor={type:'bone',space:'world',name:'weapon',slot:'',x:7,y:-3,rotation:r};return H.resolve(H.compile(c).settings,ctxObj)['target-1'];};
   const p0=make(0),p30=make(30);
   const posError=Math.max(Math.abs(p0.x-(w.x+7)),Math.abs(p0.y-(w.y-3)));
   add('anchor.bone','A bone anchor resolves to the bone world position plus its offset',{posError:round(posError),rotationDelta:round(p30.rotation-p0.rotation)},posError<1e-6&&Math.abs(p30.rotation-p0.rotation-30)<1e-9);
  }
  // ---- spacing and mode distinctions ---------------------------------------
  {
   const seg=gapV=>{const c=clone(base);c.arcGap=gapV;const s=H.compile(c).sample(9/60,H.resolve(H.compile(c).settings,ctx()));return s.arcs.filter(x=>x.emitterId==='target-1').reduce((n,x)=>n+(x.sections?.length||0),0);};
   const fine=seg(6),coarse=seg(48);
   add('spacing.arcGap','A larger arc gap produces fewer ribbon sections',{sectionsAt6:fine,sectionsAt48:coarse},fine>coarse&&coarse>0);
  }
  {
   const c1=clone(base);c1.branchCount=4;c1.arcGap=8;
   const c2=clone(c1);c2.spacingCurveEnabled=true;for(const k of c2.curves.spacing.keys)k.y=25;
   const d=diff(frames(c1),frames(c2),'branches');
   add('spacing.curve','The spacing curve changes branch placement',d,d.changedFrames>0);
  }
  {
   const cfg=(source,rate,intervalV)=>{const c=clone(base);c.restrikes=true;c.durationFrames=60;c.frequencySource=source;c.restrikeRate=rate;c.intervalFrames=intervalV;return c;};
   const F=c=>frames(c,[5/60,9/60,15/60,25/60]);
   const rate=F(cfg('rate',12,9)),rateAlt=F(cfg('rate',12,2)),interval=F(cfg('interval',12,9)),intervalAlt=F(cfg('interval',30,9));
   const differs=diff(rate,interval).changedFrames,rateIgnores=diff(rate,rateAlt).changedFrames,intervalIgnores=diff(interval,intervalAlt).changedFrames;
   add('mode.frequency','Only the selected frequency source drives the schedule',{rateVsIntervalChanged:differs,rateIgnoresInterval:rateIgnores,intervalIgnoresRate:intervalIgnores},differs>0&&rateIgnores===0&&intervalIgnores===0);
  }
  {
   const off=clone(base),on=clone(base);on.restrikes=true;on.durationFrames=60;
   const events=c=>H.compile(c).meta.eventCount;
   add('mode.restrikes','Enabling restrikes adds events',{single:events(off),restrikes:events(on)},events(on)>events(off));
  }
  // ---- seam behaviour ------------------------------------------------------
  {
   const p=H.compile(base),poses=H.resolve(p.settings,ctx()),at=t=>p.sample(t,poses);
   const count=s=>LAYERS.reduce((n,k)=>n+s[k].length,0),alpha=s=>LAYERS.reduce((n,k)=>n+s[k].reduce((m,q)=>m+q.rgba[3],0),0);
   const start=at(0),mid=at(20/60),end=at(39/60),beyond=at(40/60);
   add('seam.oneshot','The timeline is one-shot: empty at both ends and beyond, visible mid',{startPrimitives:count(start),midPrimitives:count(mid),endPrimitives:count(end),beyondPrimitives:count(beyond),midAlpha:round(alpha(mid))},
    count(start)===0&&count(mid)>0&&count(end)===0&&count(beyond)===0&&alpha(mid)>0);
  }
  {
   const p=H.compile(base),poses=H.resolve(p.settings,ctx()),alpha=t=>LAYERS.reduce((n,k)=>n+p.sample(t,poses)[k].reduce((m,q)=>m+q.rgba[3],0),0);
   const a20=alpha(20/60),a25=alpha(25/60),a30=alpha(30/60);
   add('seam.fade','Alpha fades toward the final authored frame',{at20:round(a20),at25:round(a25),at30:round(a30)},a20>a25&&a25>a30&&a30>=0);
  }
  // ---- layer independence --------------------------------------------------
  for(const k of LAYERS){
   const off=clone(base);off.targets.forEach(t=>{t.layers[k].enabled=false;});
   const a=frames(base),b=frames(off);let ownOn=0,ownOff=0,siblingFrames=0;
   for(let i=0;i<a.length;i++){ownOn+=nums(a[i],k).count;ownOff+=nums(b[i],k).count;if(LAYERS.some(x=>x!==k&&delta(a[i],b[i],x)>1e-9))siblingFrames++;}
   add('layer.'+k,'Disabling a layer removes only its primitives',{ownOn,ownOff,siblingFrames},ownOn>0&&ownOff===0&&siblingFrames===0);
  }
  // ---- extremes ------------------------------------------------------------
  {
   const c=clone(base);Object.assign(c,{durationFrames:60,restrikes:true,restrikeRate:12,frequencySource:'interval',intervalFrames:4,minIntervalFrames:0,timeJitter:.45,arcGap:30,branchCount:2,branchSpread:160,jitter:1,smoothness:1,branchLength:80,sparkGap:50,sparkSize:15,sparkSpeed:500,glowRadius:100,glowStrength:2,spatialJitter:.45,quality:'high'});
   const p=H.compile(c),poses=H.resolve(p.settings,ctx());let finite=true,alphaOk=true,maxPrimitives=0;
   for(const f of [2,9,17,30,45,58]){const s=p.sample(f/60,poses);let n=0;for(const k of LAYERS)for(const q of s[k]){n++;if(![...q.rgba,...(q.kind==='disc'?[q.x,q.y,q.radius]:q.positions)].every(Number.isFinite))finite=false;if(!(q.rgba[3]>=0&&q.rgba[3]<=1))alphaOk=false;}maxPrimitives=Math.max(maxPrimitives,n);}
   add('extremes.high','High settings stay finite, alpha-bounded and inside the high budget',{finite,alphaOk,maxPrimitives,highBudget:budgets.high,primitiveBound:p.meta.primitiveBound,vertexBound:p.meta.vertexBound},finite&&alphaOk&&maxPrimitives>0&&p.meta.primitiveBound<=budgets.high&&p.meta.vertexBound<=8192);
  }
  {
   const c=clone(base);Object.assign(c,{arcGap:90,branchCount:0,sparkGap:100,sparkSize:.25,glowRadius:2,glowStrength:0,branchSpread:0,jitter:0,spatialJitter:0,minGap:2,maxGap:2});
   const p=H.compile(c),s=p.sample(9/60,H.resolve(p.settings,ctx()));
   const counts=Object.fromEntries(LAYERS.map(k=>[k,s[k].length]));const finite=LAYERS.every(k=>s[k].every(q=>[...q.rgba,...(q.kind==='disc'?[q.x,q.y,q.radius]:q.positions)].every(Number.isFinite)));
   add('extremes.low','Minimum settings stay finite and suppress zero-strength layers',{counts,finite,sparksOnly:s.branches.every(q=>q.kind==='disc')},finite&&counts.arcs>0&&s.branches.every(q=>q.kind==='disc')&&counts.glow===0);
  }
  return out;
 }
 return {audit};
});
