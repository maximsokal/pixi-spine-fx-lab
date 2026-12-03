'use strict';
// AIR-03 B06: parameter-specific numerical witnesses; never hashes settings.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxBlizzardWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v)),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),round=v=>Math.round(v*1000)/1000;
 function audit(H,settings){
  const keys=new Set(),out=[],add=(id,expected,actual,pass)=>{if(keys.has(id))throw Error('duplicate witness '+id);keys.add(id);out.push({id,kind:'numeric',expected,actual,tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});};
  const base=clone(settings),rad=base.angle*Math.PI/180,co=Math.cos(rad),si=Math.sin(rad);
  const streaks=f=>(f.emitters[0].layers.find(l=>l.id==='streaks')||{particles:[]}).particles;
  const count=(cfg,t)=>streaks(H.sample(cfg,t)).length;
  const crosses=(cfg,t)=>streaks(H.sample(cfg,t)).map(p=>-p.x*si+p.y*co).sort((a,b)=>a-b);
  const gaps=list=>list.slice(1).map((v,i)=>v-list[i]);
  const spread=list=>{const g=gaps(list);if(!g.length)return 0;const m=g.reduce((a,b)=>a+b,0)/g.length;return Math.sqrt(g.reduce((a,b)=>a+(b-m)**2,0)/g.length);};
  const drift=(cfg,prop)=>{const a=H.sample(cfg,.5),b=H.sample(cfg,.5+1/60),m=new Map(streaks(b).map(p=>[p.id,p]));const d=streaks(a).filter(p=>m.has(p.id)).map(p=>m.get(p.id)[prop]-p[prop]);return d.length?d.reduce((x,y)=>x+y,0)/d.length:NaN;};
  const sd=list=>{const m=list.reduce((a,b)=>a+b,0)/list.length;return Math.sqrt(list.reduce((a,b)=>a+(b-m)**2,0)/list.length);};
  const quiet=clone(base);quiet.windVariance=0;
  // Rate and spacing are independent witnesses: rate changes event count, spacing changes launch positions.
  const s75=H.schedule(quiet,'emitter1'),s150=H.schedule({...quiet,particleRate:150},'emitter1'),sGap=H.schedule({...quiet,nearGapPx:40},'emitter1');
  const ratio=s150.events.length/s75.events.length;
  add('parameter.particleRate','Event count scales with rate and is invariant to spacing',{events75:s75.events.length,events150:s150.events.length,ratio:round(ratio),eventsAtGap40:sGap.events.length},Math.abs(ratio-2)<.1&&sGap.events.length===s75.events.length);
  add('parameter.nearGapPx','Spacing changes launch distances, not event times',{minGap:sGap.launchDistances.slice(1).map((v,i)=>round(v-sGap.launchDistances[i])).reduce((a,b)=>Math.min(a,b),Infinity),defaultMinGap:s75.launchDistances.slice(1).map((v,i)=>round(v-s75.launchDistances[i])).reduce((a,b)=>Math.min(a,b),Infinity),timesEqual:eq(s75.events.map(e=>e.time),sGap.events.map(e=>e.time)),distancesEqual:eq(s75.launchDistances,sGap.launchDistances),arcError:round(sGap.arcErrorBound)},!eq(s75.launchDistances,sGap.launchDistances)&&eq(s75.events.map(e=>e.time),sGap.events.map(e=>e.time))&&sGap.arcErrorBound<=.25);
  const still=drift({...quiet,windSpeed:0},'x'),fast=drift({...quiet,windSpeed:900},'x'),vertical=drift({...quiet,angle:90},'x');
  add('parameter.windSpeed','Zero wind is static; extreme wind moves along its angle',{stillDx:round(still),fastDx:round(fast),at90Dx:round(vertical)},Math.abs(still)<1e-9&&Math.abs(fast)>5&&Math.abs(vertical)<1e-9);
  const byId=f=>new Map(streaks(f).map(p=>[p.id,p]));
  const ratios=v=>{const a=byId(H.sample({...base,windVariance:0},.5)),b=byId(H.sample({...base,windVariance:0},.5+1/60)),c=byId(H.sample({...base,windVariance:v},.5)),d=byId(H.sample({...base,windVariance:v},.5+1/60));const wrap=v=>((v%864)+864+432)%864-432,out=[];for(const [id,p] of a){const q=b.get(id),r=c.get(id),t=d.get(id);if(!q||!r||!t)continue;const baseDx=wrap(q.x-p.x);if(Math.abs(baseDx)>2)out.push(wrap(t.x-r.x)/baseDx);}return out;};
  const r0=ratios(0),r1=ratios(1),pct=(list,q)=>{const s=[...list].sort((a,b)=>a-b);return s.length?s[Math.min(s.length-1,Math.max(0,Math.round(q*(s.length-1))))]:0;},range90=list=>list.length?pct(list,.95)-pct(list,.05):0;
  add('parameter.windVariance','Variance zero gives uniform drift; one spreads per-particle speed',{range90At0:round(range90(r0)),range90At1:round(range90(r1)),median:round(pct(r1,.5)),sample:r1.slice(0,4).map(round)},range90(r0)<1e-9&&range90(r1)>.2);
  const meanLength=v=>{const l=streaks(H.sample({...base,streakLength:v},.5)).map(p=>p.length);return l.reduce((a,b)=>a+b,0)/l.length;};
  add('parameter.streakLength','Particle length follows the setting',{at2:round(meanLength(2)),at90:round(meanLength(90))},meanLength(90)>20*meanLength(2));
  add('parameter.density','Zero density is empty; full density emits more',{at0:count({...base,density:0},.5),at075:count({...base,density:.75},.5),at1:count({...base,density:1},.5)},count({...base,density:0},.5)===0&&count({...base,density:1},.5)>count({...base,density:.75},.5));
  const rotated=streaks(H.sample({...base,angle:90},.5)),rotOk=rotated.length>0&&rotated.every(p=>p.rotation===90);
  add('parameter.angle','Particle rotation equals the angle; 90 degrees drifts vertically',{allRotated:rotOk,dx:round(drift({...quiet,angle:90},'x')),dy:round(drift({...quiet,angle:90},'y'))},rotOk&&Math.abs(drift({...quiet,angle:90},'x'))<1e-9&&Math.abs(drift({...quiet,angle:90},'y'))>5);
  const gapSd=cfg=>{const l=H.schedule(cfg,'emitter1').launchDistances,g=l.slice(1).map((v,i)=>v-l[i]),m=g.reduce((a,b)=>a+b,0)/g.length;return round(Math.sqrt(g.reduce((a,b)=>a+(b-m)**2,0)/g.length));};
  const j0=gapSd({...quiet,spatialJitter:0}),j65=gapSd({...quiet,spatialJitter:.65});
  add('parameter.spatialJitter','Jitter zero is exactly regular; jitter spreads launch gaps',{jitter0:j0,jitter65:j65},j0<1e-9&&j65>.5);
  const modes=Object.fromEntries(['even','stratified','random','clustered'].map(m=>[m,gapSd({...quiet,spatialMode:m})]));
  add('parameter.spatialMode','Modes order by launch-gap irregularity',modes,modes.even<modes.stratified&&modes.stratified<modes.random&&modes.random<modes.clustered);
  add('parameter.seed','Seed changes launch positions',{seed7321:round(crosses(quiet,.5)[0]),seed7322:round(crosses({...quiet,seed:7322},.5)[0]),equal:eq(crosses(quiet,.5),crosses({...quiet,seed:7322},.5))},!eq(crosses(quiet,.5),crosses({...quiet,seed:7322},.5)));
  const one={...base,mode:'oneShot',durationFrames:40,exportFrames:40};
  add('parameter.mode','One shot is causal and terminal; loop keeps cycling',{loopAt1s:count(base,1),oneAt1s:count(one,1),oneTerminal:count(one,39/60)},count(base,1)>0&&count(one,1)===0&&count(one,39/60)===0);
  const long={...base,durationFrames:600,exportFrames:600};
  add('parameter.durationFrames','Scenic period keeps the exact numeric seam',{seamEqual:eq(H.sample(long,0),H.sample(long,10)),midParticles:count(long,5),defaultSeam:eq(H.sample(base,0),H.sample(base,1))},eq(H.sample(long,0),H.sample(long,10))&&count(long,5)>0&&eq(H.sample(base,0),H.sample(base,1)));
  let exportOk=false,exportRejected=false;try{exportOk=H.normalize({...base,exportFrames:3600}).exportFrames===3600;}catch{}try{H.normalize({...base,exportFrames:0});}catch{exportRejected=true;}
  add('parameter.exportFrames','Export length validates at bounds; archive length is checked in browser',{accepted3600:exportOk,rejected0:exportRejected},exportOk&&exportRejected);
  const heavy={...base,particleRate:400,density:1};let lowRejected=false,balancedOk=false;try{H.createPlan({...heavy,quality:'low'});}catch(e){if(!/budget/.test(e.message))throw e;lowRejected=true;}try{balancedOk=H.createPlan({...heavy,quality:'balanced'}).peakUpperBound>H.BUDGETS.low;}catch{}
  add('parameter.quality','Budget profiles reject over-budget work instead of truncating',{lowRejected,balancedOk,bound:round(H.createPlan({...heavy,quality:'balanced'}).peakUpperBound),lowLimit:H.BUDGETS.low},lowRejected&&balancedOk);
  const natural=streaks(H.sample(base,.5)),magical=streaks(H.sample({...base,palette:H.stylePalette('magical')},.5));
  const paletteDiff=natural.length&&magical.length?natural.some((p,i)=>magical[i]&&!eq(p.rgba,magical[i].rgba)):false,curvesDiffer=!eq(H.stylePalette('natural'),H.stylePalette('magical'));
  add('parameter.style','Style palettes differ and change sampled colors',{curvesDiffer,paletteDiff,natural:natural[0]?.rgba,magical:magical[0]?.rgba},curvesDiffer&&paletteDiff);
  for(const k of H.LAYERS){const a=clone(base);a.emitters[0].layers[k].enabled=true;const b=clone(a);b.emitters[0].layers[k].enabled=false;const x=H.sample(a,.3).emitters[0].layers,y=H.sample(b,.3).emitters[0].layers;
   const weight=l=>l.id==='whiteout'?(l.whiteout?1:0):l.particles.length;
   const before=x.find(l=>l.id===k),after=y.find(l=>l.id===k),siblingsSame=x.filter(l=>l.id!==k).every(l=>eq(l,y.find(q=>q.id===l.id)));
   add('layer.'+k,'Independent layer disable, no sibling changes',{before:weight(before),after:weight(after),siblingsSame},weight(before)>0&&weight(after)===0&&siblingsSame);}
  let capped=false;try{H.schedule({...base,durationFrames:960,particleRate:400},'emitter1');}catch(e){if(!/budget/.test(e.message))throw e;capped=true;}
  add('budget.events','Event cap fails loudly instead of truncating',{capped},capped);
  const frame=H.sample(base,.5),b=H.bounds(frame);
  add('bounds.finite','Sampled bounds are finite and inside the field',{cost:frame.cost,x:round(b.x),y:round(b.y),width:round(b.width),height:round(b.height)},[b.x,b.y,b.width,b.height].every(Number.isFinite)&&b.width>0&&b.height>0&&b.x>=-300&&b.x+b.width<=300&&b.y>=-300&&b.y+b.height<=300);
  return out;
 }
 return {audit};
});
