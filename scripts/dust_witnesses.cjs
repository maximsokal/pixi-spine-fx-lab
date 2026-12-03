'use strict';
// AIR-05 Dust Devil: parameter-specific numerical witnesses measured from the
// real FxDustDevil compile()/sample()/diagnostics output. Never hashes settings.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxDustWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v)),eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 const round=v=>Number.isFinite(v)?Math.round(v*1000)/1000:null;
 const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:NaN;
 const sd=a=>{if(!a.length)return 0;const m=mean(a);return Math.sqrt(mean(a.map(v=>(v-m)**2)));};
 const gaps=a=>a.slice(1).map((v,i)=>v-a[i]);
 // H = helpers over the dust modules:
 // defaults/plan/sample/raster/alpha/spatial/schedule/budgets/ids (see test_dust_browser.py).
 function audit(H,settings){
  const keys=new Set(),out=[],add=(id,expected,actual,pass)=>{
   if(keys.has(id))throw Error('duplicate witness '+id);
   keys.add(id);
   out.push({id,kind:'numeric',expected,actual:JSON.parse(JSON.stringify(actual)),tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});
  };
  const base=clone(settings),IDS=H.ids?H.ids():['spiral','pickup','debris'];
  const sample=(cfg,frame)=>H.sample(cfg,frame);
  const count=(cfg,frame,id)=>sample(cfg,frame)[id].length;
  const allOn=clone(base);for(const id of IDS)allOn.layers[id].enabled=true;
  // Radius: the column's horizontal extent and canonical arc length follow it.
  const spread=cfg=>{const rec=sample({...cfg,turbulence:0},0).spiral,ox=cfg.layers.spiral.x;return rec.length?Math.max(...rec.map(p=>Math.abs(p.x-ox))):0;};
  const arc=cfg=>H.plan(cfg).diagnostics.arcLengthPx;
  const r8=spread({...base,radius:8}),r200=spread({...base,radius:200});
  add('parameter.radius','Larger radius widens the column and its canonical path',{maxOffsetAt8:round(r8),maxOffsetAt200:round(r200),arcAt8:round(arc({...base,radius:8})),arcAt200:round(arc({...base,radius:200}))},r200>r8*5&&arc({...base,radius:200})>arc({...base,radius:8}));
  // Rotation: signed speed shifts particle angles; opposite signs diverge by 2x.
  const byId=(cfg,f)=>{const m=new Map();for(const id of IDS)for(const p of sample(cfg,f)[id])m.set(p.id,p);return m;};
  const plus=byId({...base,rotation:720},10),minus=byId({...base,rotation:-720},10),diffs=[];
  for(const [id,p] of plus){const q=minus.get(id);if(q)diffs.push(p.angle-q.angle);}
  const rotMean=mean(diffs),rotMin=diffs.length?Math.min(...diffs):NaN;
  add('parameter.rotation','Signed rotation shifts angles; opposite signs diverge',{meanAngleDifference:round(rotMean),minDifference:round(rotMin),pairs:diffs.length},diffs.length>0&&rotMean>1&&rotMin>0);
  // Height: vertical extent of the spiral column.
  const span=h=>{const rec=sample({...base,height:h,turbulence:0},0).spiral;if(!rec.length)return 0;const ys=rec.map(p=>p.y-base.layers.spiral.y);return Math.max(...ys)-Math.min(...ys);};
  const h20=span(20),h400=span(400);
  add('parameter.height','Column height follows the setting',{spanAt20:round(h20),spanAt400:round(h400)},h400>h20*5);
  // Pickup rate: event rate controls the pickup population.
  const pk=r=>count({...base,pickupRate:r},20,'pickup');
  const p0=pk(0),p35=pk(35),p180=pk(180);
  add('parameter.pickupRate','Pickup rate controls the pickup population',{at0:p0,at35:p35,at180:p180},p0===0&&p35>0&&p180>p35);
  // Debris rate: same for the debris layer (enabled for the measurement).
  const withDebris=clone(base);withDebris.layers.debris.enabled=true;
  const db=r=>count({...withDebris,debrisRate:r},20,'debris');
  const d0=db(0),d8=db(8),d180=db(180);
  add('parameter.debrisRate','Debris rate controls the debris population',{at0:d0,at8:d8,at180:d180},d0===0&&d8>0&&d180>d8);
  // Spiral turns: total angle variation along the column at zero rotation.
  const variation=t=>{const rec=sample({...base,rotation:0,spiralTurns:t,turbulence:0},0).spiral.slice().sort((a,b)=>a.y-b.y);let s=0;for(let i=1;i<rec.length;i++)s+=Math.abs(rec[i].angle-rec[i-1].angle);return s;};
  const v05=variation(.5),v8=variation(8);
  add('parameter.spiralTurns','Angle variation along the column scales with turns',{variationAt05:round(v05),variationAt8:round(v8),ratio:round(v8/Math.max(v05,1e-9))},v8>v05*10);
  // Turbulence: zero ignores the layer seed; positive turbulence perturbs positions.
  const seedChanged=t=>{const a=sample({...base,turbulence:t},0).spiral,b=sample({...base,turbulence:t,layers:{...base.layers,spiral:{...base.layers.spiral,seed:base.layers.spiral.seed+1}}},0).spiral,m=new Map(b.map(p=>[p.id,p]));return a.filter(p=>m.has(p.id)&&Math.abs(m.get(p.id).x-p.x)>1e-9).length;};
  const t0=seedChanged(0),t1=seedChanged(1);
  add('parameter.turbulence','Zero turbulence ignores the layer seed; positive turbulence moves particles',{seedChangedAt0:t0,seedChangedAt1:t1},t0===0&&t1>0);
  // Gap: base spacing sets the first path interval exactly.
  const firstGap=g=>{const sp=H.spatial({...base,gapPx:g,minGapPx:2,spatialJitter:0});return sp.length>1?sp[1].distance-sp[0].distance:NaN;};
  const g12=firstGap(12),g40=firstGap(40),n12=H.spatial({...base,gapPx:12,minGapPx:2,spatialJitter:0}).length,n40=H.spatial({...base,gapPx:40,minGapPx:2,spatialJitter:0}).length;
  add('parameter.gapPx','Base spacing sets the first path interval and point count',{firstGapAt12:round(g12),firstGapAt40:round(g40),pointsAt12:n12,pointsAt40:n40},Math.abs(g12-12)<1e-6&&Math.abs(g40-40)<1e-6&&n12>n40);
  // Minimum gap: a hard floor under jitter.
  const minGap=m=>{const sp=H.spatial({...base,gapPx:12,minGapPx:m,spatialJitter:.45}),g=gaps(sp.map(p=>p.distance));return g.length?Math.min(...g):NaN;};
  const m2=minGap(2),m10=minGap(10);
  add('parameter.minGapPx','Minimum spacing is a hard floor under jitter',{minAt2:round(m2),minAt10:round(m10)},m2>=2-1e-9&&m10>=10-1e-9&&m10>m2);
  // Spatial jitter: spreads path gaps.
  const gapSd=j=>{const sp=H.spatial({...base,gapPx:12,minGapPx:2,spatialJitter:j});return sd(gaps(sp.map(p=>p.distance)));};
  const j0=gapSd(0),j45=gapSd(.45);
  add('parameter.spatialJitter','Zero jitter is regular; jitter spreads path gaps',{sdAt0:round(j0),sdAt45:round(j45)},j0<1e-9&&j45>.5);
  // Temporal jitter: spreads event times.
  const timeSd=j=>{const e=H.schedule({...base,temporalJitter:j},'pickup');return sd(gaps(e.map(x=>x.time)));};
  const tj0=timeSd(0),tj45=timeSd(.45);
  add('parameter.temporalJitter','Temporal jitter spreads event times',{sdAt0:round(tj0),sdAt45:round(tj45)},tj0<1e-9&&tj45>1e-4);
  // Mode: loop is 80 periodic samples; one-shot is 40 with blank first/last frames.
  const loop=H.plan(base),one=H.plan({...base,mode:'oneShot'});
  const oneStart=count({...base,mode:'oneShot'},0,'spiral'),oneMid=count({...base,mode:'oneShot'},20,'spiral'),oneEnd=count({...base,mode:'oneShot'},39,'spiral');
  const seam=eq(sample(base,0),sample(base,80));
  add('parameter.mode','Loop is 80 periodic samples; one-shot is 40 with blank ends',{loopCount:loop.count,oneCount:one.count,oneStart,oneMid,oneEnd,loopSeam:seam},loop.count===80&&one.count===40&&oneStart===0&&oneMid>0&&oneEnd===0&&seam);
  // Quality: per-layer budgets select more sprites at higher quality.
  const visible=q=>count({...base,gapPx:2,quality:q},0,'spiral');
  const ql=visible('low'),qb=visible('balanced'),qh=visible('high'),budgets=H.budgets?H.budgets():null;
  add('parameter.quality','Higher quality budgets keep more sprites',{low:ql,balanced:qb,high:qh,lowBudget:budgets&&budgets.low[0],highBudget:budgets&&budgets.high[0]},ql<qb&&qb<qh);
  // Layer independence: disabling one layer removes only its particles.
  for(const id of IDS){
   const on=clone(allOn),off=clone(allOn);off.layers[id].enabled=false;
   const a=sample(on,20),b=sample(off,20);
   const ownOn=a[id].length,ownOff=b[id].length;
   const siblingsSame=IDS.filter(x=>x!==id).every(x=>eq(a[x],b[x]));
   add('layer.'+id,'Disabling a layer removes only its particles',{ownOn,ownOff,siblingsSame},ownOn>0&&ownOff===0&&siblingsSame);
  }
  // XY offset: shifting a layer's x moves its samples by exactly 40 px.
  const moved=clone(allOn);moved.layers.spiral.x+=40;
  const aXY=sample(allOn,10),bXY=sample(moved,10);
  const shifted=aXY.spiral.length>0&&aXY.spiral.every((p,i)=>bXY.spiral[i]&&Math.abs(bXY.spiral[i].x-p.x-40)<1e-9&&Math.abs(bXY.spiral[i].y-p.y)<1e-9);
  const sibSame=IDS.filter(x=>x!=='spiral').every(x=>eq(aXY[x],bXY[x]));
  add('layer.xy-offset','XY offset moves only its layer by the requested amount',{spiralCount:aXY.spiral.length,shifted,siblingsSame:sibSame},shifted&&sibSame);
  // Loop seam: frame 0 equals frame 80 exactly and differs mid-cycle.
  add('loop.seam','Frame 0 equals frame 80 at the periodic seam and differs mid-cycle',{seamEqual:eq(sample(base,0),sample(base,80)),midChanged:!eq(sample(base,0),sample(base,40))},eq(sample(base,0),sample(base,80))&&!eq(sample(base,0),sample(base,40)));
  // Extremes: maximum settings stay finite, bounded and inside alpha.
  const extreme={...base,radius:200,rotation:720,height:400,turbulence:1,pickupRate:180,debrisRate:180,spiralTurns:8,gapPx:100,minGapPx:2,spatialJitter:.45,temporalJitter:.45,layers:clone(allOn.layers)};
  let finite=true,inside=true,alphaOk=true,maxX=0,maxY=0;
  for(const f of [0,20,40]){
   const s=sample(extreme,f);
   for(const id of IDS){const ox=extreme.layers[id].x,oy=extreme.layers[id].y;
    for(const p of s[id]){
     if(![p.x,p.y,p.angle,p.size,...p.rgba].every(Number.isFinite))finite=false;
     maxX=Math.max(maxX,Math.abs(p.x-ox));maxY=Math.max(maxY,Math.abs(p.y-oy));
     if(Math.abs(p.x-ox)>1.3*200+9||p.y-oy>1.3*200*.2+10||p.y-oy<-(400+1.3*200+10))inside=false;
     if(!(p.rgba[3]>=0&&p.rgba[3]<=1))alphaOk=false;
    }}}
  add('extremes.bounds','Maximum settings stay finite, bounded and within alpha',{finite,inside,alphaOk,maxAbsX:round(maxX),maxAbsY:round(maxY)},finite&&inside&&alphaOk);
  // Independence: spatial jitter moves sites only; temporal jitter moves times only.
  const spBase=H.spatial({...base,spatialJitter:0}),spJ=H.spatial({...base,spatialJitter:.45});
  const tmBase=H.schedule({...base,temporalJitter:0},'pickup'),tmJ=H.schedule({...base,temporalJitter:.45},'pickup');
  const distBase=spBase.map(p=>p.distance),timesBase=tmBase.map(e=>e.time);
  add('jitter.independence','Spatial jitter moves sites only; temporal jitter moves times only',{spatialChanged:!eq(distBase,spJ.map(p=>p.distance)),timesUnchangedBySpatial:eq(timesBase,H.schedule({...base,spatialJitter:.45},'pickup').map(e=>e.time)),sitesUnchangedByTemporal:eq(distBase,H.spatial({...base,temporalJitter:.45}).map(p=>p.distance)),timesChanged:!eq(timesBase,tmJ.map(e=>e.time))},!eq(distBase,spJ.map(p=>p.distance))&&eq(timesBase,H.schedule({...base,spatialJitter:.45},'pickup').map(e=>e.time))&&eq(distBase,H.spatial({...base,temporalJitter:.45}).map(p=>p.distance))&&!eq(timesBase,tmJ.map(e=>e.time)));
  return out;
 }
 return {audit};
});
