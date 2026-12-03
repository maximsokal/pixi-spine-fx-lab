'use strict';
// AIR-04 Rolling Fog: parameter-specific numerical witnesses measured from the
// real FxFogScene/FxFogField/FxFogWisps sampling output. Never hashes settings.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxFogWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v)),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const round=v=>Number.isFinite(v)?Math.round(v*1000)/1000:null;
 // H = helpers over the fog modules:
 // defaults/plan/field/wispDefaults/raster/alpha/sample/schedule (see test_fog_browser.py).
 function audit(H,settings){
  const keys=new Set(),out=[],add=(id,expected,actual,pass)=>{
   if(keys.has(id))throw Error('duplicate witness '+id);
   keys.add(id);
   out.push({id,kind:'numeric',expected,actual:JSON.parse(JSON.stringify(actual)),tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});
  };
  const base=clone(settings),FIELD=['flowSpeed','noiseScale','maximumAlpha','softness','height','durationFrames','seed'];
  const fieldOf=cfg=>H.field(Object.fromEntries(FIELD.map(k=>[k,cfg[k]])));
  const only=(cfg,id)=>({...cfg,layers:cfg.layers.map(l=>({...l,enabled:l.id===id}))});
  const changed=(a,b)=>a.reduce((n,v,i)=>n+(v!==b[i]?1:0),0);
  const alphaOf=(cfg,t,n,ids)=>H.alpha(H.plan(cfg),t,n,ids);
  const peak=(cfg,t,n,ids)=>{const a=alphaOf(cfg,t,n,ids);return a.length?Math.max(...a):0;};
  // Flow speed: zero flow is exactly time-invariant; motion magnitude grows with speed.
  const motion=cfg=>{const p=H.plan(cfg),a=H.raster(p,.25,16),b=H.raster(p,.25+1/60,16);let delta=0;for(let i=3;i<a.length;i+=4)delta+=Math.abs(a[i]-b[i]);return {changed:changed(a,b),alphaDelta:delta};};
  const still=motion({...base,flowSpeed:0,appearance:null}),mid=motion({...base,flowSpeed:18,appearance:null}),fast=motion({...base,flowSpeed:100,appearance:null});
  add('parameter.flowSpeed','Zero flow is time-invariant; motion grows from 18 to 100 px/s',
   {changedAt0:still.changed,changedAt18:mid.changed,changedAt100:fast.changed,deltaAt18:mid.alphaDelta,deltaAt100:fast.alphaDelta},
   still.changed===0&&mid.changed>0&&fast.changed>0&&fast.alphaDelta>mid.alphaDelta);
  // Noise scale: higher scale raises spatial frequency.
  const rough=cfg=>{const f=fieldOf(cfg);let s=0,n=0;for(let x=-12;x<12;x++){s+=Math.abs(f.sample(x,0,.5)-f.sample(x+1,0,.5));n++;}return s/n;};
  const r002=rough({...base,noiseScale:.002}),r08=rough({...base,noiseScale:.08});
  add('parameter.noiseScale','Higher noise scale increases spatial frequency',
   {adjacentDiffAt002:round(r002),adjacentDiffAt08:round(r08),ratio:round(r08/Math.max(r002,1e-9))},r08>r002*5);
  // Maximum alpha: zero is empty and the peak scales with the setting.
  const a0=peak({...base,maximumAlpha:0,appearance:null},.5,24,['near-bank']),a45=peak({...base,maximumAlpha:.45,appearance:null},.5,24,['near-bank']),a90=peak({...base,maximumAlpha:.9,appearance:null},.5,24,['near-bank']);
  add('parameter.maximumAlpha','Zero alpha is empty and the peak scales ~linearly',
   {peakAt0:a0,peakAt045:a45,peakAt09:a90,ratio:round(a90/Math.max(a45,1))},a0===0&&a45>0&&Math.abs(a90/Math.max(a45,1)-2)<.3);
  // Softness: a wider horizontal edge gradient lowers the edge/centre alpha ratio.
  const edgeRatio=cfg=>{const p=H.plan(only({...cfg,appearance:null},'near-bank')),f=p.frameAt(.5);
   const at=x=>{let s=0;for(let y=-8;y<=8;y++)s+=f.sampleLayer('near-bank',x,256+y)[3];return s/17;};
   const center=(at(240)+at(250)+at(260)+at(270))/4,edge=(at(480)+at(490)+at(500)+at(508))/4;
   return center?edge/center:0;};
  const soft0=edgeRatio({...base,softness:0}),soft1=edgeRatio({...base,softness:1});
  add('parameter.softness','Softness widens the edge gradient',
   {edgeRatioAt0:round(soft0),edgeRatioAt1:round(soft1)},soft0>soft1*3);
  // Height: vertical extent grows with the setting.
  const rows=cfg=>{const p=H.plan(only({...cfg,appearance:null},'near-bank')),a=H.alpha(p,.5,64);const set=new Set();a.forEach((v,i)=>{if(v>0)set.add(Math.floor(i/64));});return set.size;};
  const h15=rows({...base,height:15}),h400=rows({...base,height:400});
  add('parameter.height','Taller field covers more rows and reports its height',
   {rowsAt15:h15,rowsAt400:h400,fieldHeight15:fieldOf({...base,height:15}).settings.height,fieldHeight400:fieldOf({...base,height:400}).settings.height},
   h400>h15&&fieldOf({...base,height:15}).settings.height===15&&fieldOf({...base,height:400}).settings.height===400);
  // Seed: deterministic repetition and a different pattern for a different seed.
  const s1=H.raster(H.plan(base),.5,24),s2=H.raster(H.plan(base),.5,24),s3=H.raster(H.plan({...base,seed:base.seed+1}),.5,24);
  const repeatEqual=s1.every((v,i)=>v===s2[i]),seedChanged=changed(s1,s3);
  add('parameter.seed','Seed is deterministic and changes the noise pattern',
   {repeatEqual,differentSeedChanged:seedChanged},repeatEqual&&seedChanged>0);
  // Duration frames: period is durationFrames/60 and the seam repeats exactly.
  const seam=cfg=>{const p=H.plan(cfg),a=H.raster(p,0,24),b=H.raster(p,cfg.durationFrames/60,24),c=H.raster(p,.5,24);return {period:p.period,equal:a.every((v,i)=>v===b[i]),midChanged:changed(a,c)};};
  const d120=seam(base),d60=seam({...base,durationFrames:60});
  add('parameter.durationFrames','Period equals durationFrames/60 and the seam repeats',
   {period120:d120.period,period60:d60.period,seamEqual120:d120.equal,seamEqual60:d60.equal,midChanged:d120.midChanged},
   d120.period===2&&d60.period===1&&d120.equal&&d60.equal&&d120.midChanged>0);
  // Mode: loop keeps cycling; one-shot is causal and transparent at both ends.
  const one={...base,mode:'oneShot',durationFrames:40},pOne=H.plan(one),pLoop=H.plan(base);
  const oneStart=peak(one,0,24),oneMid=peak(one,20/60,24),oneEnd=peak(one,39/60,24);
  const loopA=H.raster(pLoop,0,16),loopB=H.raster(pLoop,2,16),loopRepeats=loopA.every((v,i)=>v===loopB[i]);
  add('parameter.mode','Loop repeats at its period; one-shot is transparent at start and terminal',
   {loopRepeats,oneStartPeak:oneStart,oneMidPeak:oneMid,oneEndPeak:oneEnd},loopRepeats&&oneStart===0&&oneMid>0&&oneEnd===0);
  // Layer independence: disabling one layer zeroes only that layer's region.
  const allOn=clone(base);allOn.layers.forEach(l=>l.enabled=true);
  const ids=allOn.layers.map(l=>l.id);
  for(const id of ids){
   const off=clone(allOn);off.layers.find(l=>l.id===id).enabled=false;
   const pOn=H.plan(allOn),pOff=H.plan(off),siblings=ids.filter(v=>v!==id);
   const ownOn=H.alpha(pOn,.5,32,[id]),ownOff=H.alpha(pOff,.5,32,[id]);
   const sibOn=H.raster(pOn,.5,16,siblings),sibOff=H.raster(pOff,.5,16,siblings);
   const sumOn=ownOn.reduce((a,b)=>a+b,0),sumOff=ownOff.reduce((a,b)=>a+b,0),siblingsSame=sibOn.every((v,i)=>v===sibOff[i]);
   add('layer.'+id,'Disabling a layer zeroes only its region',{ownAlphaOn:sumOn,ownAlphaOff:sumOff,siblingsSame},sumOn>0&&sumOff===0&&siblingsSame);
  }
  // XY offset: shifting a layer's x by 40 moves its samples by exactly 40 px.
  const moved=clone(allOn);moved.layers[0].x+=40;
  const pBase=H.plan(allOn),pMoved=H.plan(moved),shiftId=allOn.layers[0].id;
  const shiftMatches=[200,256,300].filter(x=>eq(H.sample(pBase,.5,shiftId,x,256),H.sample(pMoved,.5,shiftId,x+40,256))).length;
  const movedSiblings=H.raster(pMoved,.5,16,ids.slice(1)),baseSiblings=H.raster(pBase,.5,16,ids.slice(1));
  add('layer.xy-offset','XY offset moves only its layer by the requested amount',
   {shiftMatches,of:3,siblingsSame:movedSiblings.every((v,i)=>v===baseSiblings[i])},shiftMatches===3&&movedSiblings.every((v,i)=>v===baseSiblings[i]));
  // Wisp rate and spacing are independent: rate changes event times, spacing changes sites.
  const w=H.wispDefaults(),wispCfg={...base,appearance:null,wisps:w,layers:base.layers.map(l=>l.id==='tendril'?{...l,enabled:true}:l)};
  const s12=H.schedule(wispCfg,'tendril'),s24=H.schedule({...wispCfg,wisps:{...w,baseRate:24}},'tendril'),s50=H.schedule({...wispCfg,wisps:{...w,spacingPx:50}},'tendril');
  const times=s=>s.events.map(e=>round(e.time)),dists=s=>s.sites.map(p=>round(p.distance));
  add('wisp.rate-spacing','Rate scales event count; spacing changes sites only',
   {events12:s12.events.length,events24:s24.events.length,ratio:round(s24.events.length/Math.max(s12.events.length,1)),sites12:s12.sites.length,sites50:s50.sites.length,distancesChanged:!eq(dists(s12),dists(s50)),spacingTimesEqual:eq(times(s12),times(s50))},
   s24.events.length===s12.events.length*2&&!eq(dists(s12),dists(s50))&&eq(times(s12),times(s50))&&s50.sites.length<s12.sites.length);
  // Spatial modes are distinct: gap irregularity orders even < random < clustered.
  const gapSd=mode=>{const s=H.schedule({...wispCfg,wisps:{...w,spatialMode:mode}},'tendril'),d=s.sites.map(p=>p.distance),g=d.slice(1).map((v,i)=>v-d[i]);if(!g.length)return 0;const m=g.reduce((a,b)=>a+b,0)/g.length;return Math.sqrt(g.reduce((a,b)=>a+(b-m)**2,0)/g.length);};
  const modes={even:round(gapSd('even')),random:round(gapSd('random')),clustered:round(gapSd('clustered'))};
  add('wisp.spatialMode','Modes order by site-gap irregularity',modes,modes.even<modes.random&&modes.random<modes.clustered);
  // Loop seam: frame 0 equals frame durationFrames at the periodic noise.
  const pSeam=H.plan(base),seamA=H.raster(pSeam,0,20),seamB=H.raster(pSeam,base.durationFrames/60,20),beforeSeam=H.raster(pSeam,2-1/60,20);
  const seamEqual=seamA.every((v,i)=>v===seamB[i]);
  add('loop.seam','Frame 0 equals frame durationFrames at the periodic noise',
   {equalBytes:seamA.filter((v,i)=>v===seamB[i]).length,totalBytes:seamA.length,changedBeforeSeam:changed(seamA,beforeSeam)},seamEqual&&changed(seamA,beforeSeam)>0);
  // Flow extremes: zero is static; maximum moves without exceeding maximumAlpha.
  const pZero=H.plan({...base,flowSpeed:0,appearance:null}),pMax=H.plan({...base,flowSpeed:100,appearance:null});
  const zA=H.raster(pZero,.5,16,['near-bank']),zB=H.raster(pZero,.5+1/60,16,['near-bank']);
  const mA=H.raster(pMax,.5,16,['near-bank']),mB=H.raster(pMax,.5+1/60,16,['near-bank']);
  const zeroPeak=Math.max(...zA.filter((v,i)=>i%4===3)),maxPeak=Math.max(...mA.filter((v,i)=>i%4===3));
  add('extremes.flow','Zero flow is static; maximum flow stays bounded by maximumAlpha',
   {zeroChanged:changed(zA,zB),maxChanged:changed(mA,mB),zeroPeak,maxPeak,bound:Math.ceil(base.maximumAlpha*255)},changed(zA,zB)===0&&changed(mA,mB)>0&&maxPeak>0&&maxPeak<=Math.ceil(base.maximumAlpha*255)&&zeroPeak<=Math.ceil(base.maximumAlpha*255));
  return out;
 }
 return {audit};
});
