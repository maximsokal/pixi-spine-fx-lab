'use strict';
// ICE-02 Ice Shatter: parameter-specific numerical witnesses measured from the
// real FxIceShatter / FxIceShatterAuthoring / FxIceShatterLayers sampling output.
// Never hashes settings: every witness compares measured numbers or pixels.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxIceShatterWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v)),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const round=v=>Number.isFinite(v)?Math.round(v*1000)/1000:null;
 const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:NaN;
 const IDS=['cracks','large','fine','flash','mist'],END=39/60,FPS=60;
 // H = helpers over the ice-shatter modules:
 // defaults/authoring/layerDefaults/compile/authoringCompile/inspect/layers/sample/
 // schedule/raster/alpha (see test_ice_shatter_browser.py).
 function audit(H,settings){
  const keys=new Set(),out=[],add=(id,expected,actual,pass)=>{
   if(keys.has(id))throw Error('duplicate witness '+id);
   keys.add(id);
   out.push({id,kind:'numeric',expected,actual:JSON.parse(JSON.stringify(actual)),tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});
  };
  const base=clone(settings),A=H.authoring(),L=H.layerDefaults();
  const sample=(cfg,layers,frame)=>H.sample(cfg,A,layers||L,frame);
  const allOn=clone(L);for(const id of IDS)allOn.layers[id].enabled=true;
  // --- seed: deterministic repetition and a different pattern for a different seed.
  const at18=cfg=>H.compile(cfg).sample(18/60);
  const s1=at18(base),s2=at18(base),s3=at18({...base,seed:base.seed+1});
  const byId=a=>new Map(a.map(p=>[p.id,p]));
  const m3=byId(s3);
  const seedChanged=s1.filter(p=>{const q=m3.get(p.id);return q&&(q.x!==p.x||q.y!==p.y||q.rotation!==p.rotation);}).length;
  add('parameter.seed','Seed is deterministic and changes the shard pattern',
   {repeatEqual:eq(s1,s2),changedShards:seedChanged,shards:s1.length},eq(s1,s2)&&seedChanged>0);
  // --- count: exact shard population and three-vertex geometry.
  const c3=H.compile({...base,count:3}).sample(18/60),c140=H.compile({...base,count:140}).sample(18/60);
  add('parameter.count','Shard count equals the setting and every shard has three vertices',
   {at3:c3.length,at140:c140.length,uniqueIds:new Set(c140.map(p=>p.id)).size,vertexScalars:c140[0].vertices.length},
   c3.length===3&&c140.length===140&&new Set(c140.map(p=>p.id)).size===140&&c140.every(p=>p.vertices.length===6));
  // --- sizePx: the maximum vertex radius is exactly sizePx/2 (blueprint contract).
  const radius=cfg=>{const s=H.compile(cfg).sample(18/60);let m=0;for(const p of s)for(let j=0;j<6;j+=2)m=Math.max(m,Math.hypot(p.vertices[j],p.vertices[j+1]));return m;};
  const r3=radius({...base,sizePx:3}),r45=radius({...base,sizePx:45});
  add('parameter.sizePx','The maximum vertex radius is sizePx/2',
   {maxRadiusAt3:round(r3),maxRadiusAt45:round(r45),expectedAt3:1.5,expectedAt45:22.5},
   Math.abs(r3-1.5)<1e-6&&Math.abs(r45-22.5)<1e-6);
  // --- speedPxPerSec: radial travel is linear in speed; zero speed stays at the origin.
  const radial=(cfg,frame)=>{const s=H.compile({...cfg,gravityPxPerSec2:0}).sample(frame/60);return {mean:mean(s.map(p=>Math.hypot(p.x-cfg.originX,p.y-cfg.originY))),max:Math.max(...s.map(p=>Math.hypot(p.x-cfg.originX,p.y-cfg.originY)))};};
  const v0=radial({...base,speedPxPerSec:0},10),v100=radial({...base,speedPxPerSec:100},10),v400=radial({...base,speedPxPerSec:400},10);
  add('parameter.speedPxPerSec','Zero speed stays at the origin; radial travel scales with speed',
   {maxAt0:round(v0.max),meanAt100:round(v100.mean),meanAt400:round(v400.mean),ratio:round(v400.mean/Math.max(v100.mean,1e-12))},
   v0.max===0&&v100.mean>0&&Math.abs(v400.mean/v100.mean-4)<1e-9);
  // --- angularVelocityDegPerSec: rotation rate scales linearly; zero is constant.
  const spin=w=>{const a=H.compile({...base,angularVelocityDegPerSec:w}).sample(5/60),b=H.compile({...base,angularVelocityDegPerSec:w}).sample(20/60),m=byId(b);
   return mean(a.filter(p=>m.has(p.id)).map(p=>Math.abs(m.get(p.id).rotation-p.rotation)));};
  const w0=spin(0),w360=spin(360),w720=spin(720);
  add('parameter.angularVelocityDegPerSec','Signed angular speed scales rotation; zero keeps rotation constant',
   {meanDeltaAt0:round(w0),meanDeltaAt360:round(w360),meanDeltaAt720:round(w720),ratio:round(w720/Math.max(w360,1e-12))},
   w0===0&&w360>0&&Math.abs(w720/w360-2)<1e-9);
  // --- gravityPxPerSec2: the vertical drop beyond ballistic velocity is exactly 0.5*g*dt^2.
  const drop=cfg=>{const plan=H.compile(cfg),s=plan.sample(10/60);let err=0,m=0;
   for(const p of s){const q=plan.shards[p.id],dt=10/60-q.birthFrame/FPS,d=p.y-cfg.originY-q.vy*dt;m=Math.max(m,Math.abs(d));err=Math.max(err,Math.abs(d-.5*cfg.gravityPxPerSec2*dt*dt));}
   return {maxDrop:m,error:err};};
  const g0=drop({...base,gravityPxPerSec2:0}),g400=drop({...base,gravityPxPerSec2:400}),g1000=drop({...base,gravityPxPerSec2:1000});
  add('parameter.gravityPxPerSec2','Vertical drop is 0.5*g*dt^2; zero gravity stays ballistic',
   {maxDropAt0:round(g0.maxDrop),maxDropAt400:round(g400.maxDrop),maxDropAt1000:round(g1000.maxDrop),maxError:round(Math.max(g0.error,g400.error,g1000.error)),ratio:round(g1000.maxDrop/Math.max(g400.maxDrop,1e-12))},
   g0.maxDrop<1e-9&&g0.error<1e-9&&g400.maxDrop>0&&g1000.error<1e-9&&Math.abs(g1000.maxDrop/g400.maxDrop-2.5)<1e-6);
  // --- originX / originY: a pure translation of every shard.
  const oA=H.compile({...base,originX:0}).sample(18/60),oB=H.compile({...base,originX:512}).sample(18/60);
  const oY=H.compile({...base,originY:0}).sample(18/60),oY2=H.compile({...base,originY:512}).sample(18/60);
  const dxOk=oA.every((p,i)=>Math.abs(oB[i].x-p.x-512)<1e-9&&oB[i].y===p.y);
  const dyOk=oY.every((p,i)=>Math.abs(oY2[i].y-p.y-512)<1e-9&&oY2[i].x===p.x);
  add('parameter.originX','Origin X translates every shard by exactly the setting and nothing else',
   {shards:oA.length,translated:dxOk,delta:round(oB[0].x-oA[0].x)},oA.length>0&&dxOk);
  add('parameter.originY','Origin Y translates every shard by exactly the setting and nothing else',
   {shards:oY.length,translated:dyOk,delta:round(oY2[0].y-oY[0].y)},oY.length>0&&dyOk);
  // --- staggerFrames: birth frames spread over [3, 3+stagger].
  const births=stagger=>{const cfg={...base,staggerFrames:stagger},seen=new Map();
   for(let f=3;f<=3+stagger;f++)for(const p of H.compile(cfg).sample(f/60))if(!seen.has(p.id))seen.set(p.id,f);
   const frames=[...new Set(seen.values())].sort((a,b)=>a-b);
   return {distinct:frames.length,min:Math.min(...frames),max:Math.max(...frames),shards:seen.size};};
  const b0=births(0),b6=births(6);
  add('parameter.staggerFrames','Stagger spreads birth frames over [3, 3+staggerFrames]',
   {at0:b0,at6:b6},b0.distinct===1&&b0.min===3&&b0.max===3&&b6.distinct>1&&b6.min===3&&b6.max===9&&b6.shards===base.count);
  // --- Layer independence: disabling one layer removes only its primitives.
  const probe={cracks:5,large:20,fine:10,flash:5,mist:10};
  for(const id of IDS){
   const frame=probe[id],on=sample(base,allOn,frame),offL=clone(allOn);offL.layers[id].enabled=false;
   const off=sample(base,offL,frame),siblings=IDS.filter(x=>x!==id);
   const ownOn=on[id].length,ownOff=off[id].length,siblingsSame=siblings.every(x=>eq(on[x],off[x]));
   add('layer.'+id,'Disabling a layer removes only its primitives',
    {frame,ownOn,ownOff,siblingsSame},ownOn>0&&ownOff===0&&siblingsSame);
  }
  // --- XY offset isolation: shifting one layer moves only that layer, by 40 px.
  const moved=clone(allOn);moved.layers.large.x+=40;
  const pOn=sample(base,allOn,20),pMoved=sample(base,moved,20);
  const shifted=pOn.large.length>0&&pOn.large.every((p,i)=>pMoved.large[i]&&Math.abs(pMoved.large[i].x-p.x-40)<1e-9&&Math.abs(pMoved.large[i].y-p.y)<1e-9);
  const sibSame=IDS.filter(x=>x!=='large').every(x=>eq(pOn[x],pMoved[x]));
  add('layer.xy-offset','XY offset moves only its layer by the requested amount',
   {largeCount:pOn.large.length,shifted,siblingsSame:sibSame},shifted&&sibSame);
  // --- Mode distinction: only the selected fine frequency source drives the schedule.
  const fineL=(source,extra)=>{const l=clone(allOn);l.fine={...l.fine,frequencySource:source,...extra};return H.schedule(base,l);};
  const rate=fineL('rate'),interval=fineL('interval');
  const rateAlt=fineL('rate',{interval:.5}),intervalAlt=fineL('interval',{rate:5});
  add('mode.fine-frequency','Only the selected fine frequency source changes the schedule',
   {rateEvents:rate.length,intervalEvents:interval.length,schedulesDiffer:!eq(rate,interval),rateIgnoresInterval:eq(rate,rateAlt),intervalIgnoresRate:eq(interval,intervalAlt)},
   rate.length>0&&interval.length>0&&!eq(rate,interval)&&eq(rate,rateAlt)&&eq(interval,intervalAlt));
  // --- One-shot seam: transparent at both ends, canonical frame boundaries, no loop period.
  const at0=sample(base,L,0),atMid=sample(base,L,20),atEnd=sample(base,L,39);
  const canonical=eq(sample(base,L,3+4e-10),sample(base,L,3));
  const rasterAt=f=>H.raster(sample(base,L,f),64);
  const r0=rasterAt(0),rMid=rasterAt(20),rEnd=rasterAt(39);
  const alphaSum=r=>{let s=0;for(let i=3;i<r.length;i+=4)s+=r[i];return s;};
  add('loop.seam','The 40-frame timeline is one-shot: transparent ends, canonical boundaries, no loop period',
   {startPrimitives:Object.values(at0).reduce((a,b)=>a+b.length,0),midPrimitives:Object.values(atMid).reduce((a,b)=>a+b.length,0),endPrimitives:Object.values(atEnd).reduce((a,b)=>a+b.length,0),
    startAlpha:alphaSum(r0),midAlpha:alphaSum(rMid),endAlpha:alphaSum(rEnd),canonicalFrameBoundary:canonical},
   Object.values(at0).every(a=>a.length===0)&&Object.values(atEnd).every(a=>a.length===0)&&Object.values(atMid).some(a=>a.length>0)&&alphaSum(r0)===0&&alphaSum(rEnd)===0&&alphaSum(rMid)>0&&canonical);
  // --- Extremes: maximum settings stay finite, bounded and inside the alpha range.
  const extreme={...base,seed:2147483647,count:140,sizePx:45,speedPxPerSec:850,angularVelocityDegPerSec:720,gravityPxPerSec2:1000,originX:512,originY:512,staggerFrames:6};
  const bound=850*END+.5*1000*END*END+1;
  let finite=true,alphaOk=true,inside=true,maxX=0,maxY=0;
  for(const f of [0,3,14,20,30,38])for(const p of H.compile(extreme).sample(f/60)){
   if(![p.x,p.y,p.rotation,p.scale,p.alpha,...p.vertices].every(Number.isFinite))finite=false;
   if(!(p.alpha>=0&&p.alpha<=1))alphaOk=false;
   const dx=Math.abs(p.x-extreme.originX),dy=Math.abs(p.y-extreme.originY);
   maxX=Math.max(maxX,dx);maxY=Math.max(maxY,dy);if(dx>bound||dy>bound)inside=false;
  }
  add('extremes.settings','Maximum settings stay finite, bounded and within alpha',
   {finite,alphaOk,inside,maxAbsX:round(maxX),maxAbsY:round(maxY),bound:round(bound)},finite&&alphaOk&&inside);
  // --- Authoring: the default 300 px path fits 30 shards at 10 px and rejects 31.
  const cap=H.inspect(base,A);
  let ok30=false,throws31=false;
  try{ok30=H.authoringCompile({...base,count:30},A).shards.length===30;}catch(e){}
  try{H.authoringCompile({...base,count:31},A);}catch(e){throws31=true;}
  const firstDist=H.authoringCompile({...base,count:30},A).shards[0].pathDistancePx;
  add('authoring.path','The default 300 px path fits 30 shards at 10 px gap and rejects 31',
   {lengthPx:round(cap.lengthPx),capacity:cap.capacity,capped:cap.capped,firstDistance:round(firstDist),ok30,throws31},
   Math.abs(cap.lengthPx-300)<1e-6&&cap.capacity===30&&!cap.capped&&Math.abs(firstDist-10)<1e-6&&ok30&&throws31);
  // --- Authoring expansion: zero at the start, exactly one after the ramp.
  const expPlan=H.authoringCompile({...base,gravityPxPerSec2:0,angularVelocityDegPerSec:0},A),corePlan=H.compile({...base,gravityPxPerSec2:0,angularVelocityDegPerSec:0});
  const residual=(t)=>{const a=expPlan.sample(t),c=byId(corePlan.sample(t));let m=0;
   for(const p of a){const q=c.get(p.id),s=expPlan.shards[p.id];m=Math.max(m,Math.abs(p.x-q.x-s.offsetX),Math.abs(p.y-q.y-s.offsetY));}return m;};
  const e4=residual(4/60),e13=residual(13/60);
  add('authoring.expansion','Expansion is zero at the start and exactly one after the ramp',
   {residualAtFrame4:round(e4),residualAtFrame13:round(e13)},e4>1e-6&&e13<1e-9);
  return out;
 }
 return {audit};
});
