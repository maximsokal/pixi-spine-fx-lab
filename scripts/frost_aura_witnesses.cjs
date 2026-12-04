'use strict';
// ICE-03 Frost Aura: parameter-specific numerical witnesses measured from the
// real FxFrostAura sampling output (FxGroundImpact-style audit over
// FxFrostAura.compile/defaults). Never hashes settings: every witness compares
// measured primitive counts, sampled geometry, alphas, radii, schedules or
// budget bounds.
// H = helpers over the frost-aura modules (see test_frost_aura_browser.py):
//   defaults()  -> FxFrostAura.defaults()
//   compile(p)  -> FxFrostAura.compile(p) plan {settings, meta, sample}
//   layers()    -> ['halo','flecks','vapor']
//   budgets()   -> FxFrostAura.BUDGETS
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxFrostAuraWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v));
 const round=v=>Number.isFinite(v)?Math.round(v*1e6)/1e6:null;
 const LAYERS=['halo','flecks','vapor'],FPS=60;
 const TIMES=[0,1,2,3,4,5,6,8,10,12,15,18,20,24,30,36,39,45,50,55,59].map(f=>f/FPS);
 // Exactly the 12 scalar keys declared by the frost-aura blueprint, in
 // blueprint order.
 const PARAMETERS=[
  'auraRadius','glowStrength','flecks','pulseRate','haloSoftness','particleSize',
  'fleckGap','spatialJitter','timeJitter','seed','distribution','quality'
 ];
 function audit(H,settings){
  const keys=new Set(),out=[],add=(id,expected,actual,pass)=>{
   if(keys.has(id))throw Error('duplicate witness '+id);
   keys.add(id);
   out.push({id,kind:'numeric',expected,actual:JSON.parse(JSON.stringify(actual)),tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});
  };
  const base=clone(settings&&settings.emitters?settings:H.defaults());
  // Exact per-primitive signature: aggregate sums can coincide for symmetric
  // layouts, so changed frames compare the sampled primitives directly.
  const primSig=(k,p)=>p.kind==='ribbon'
   ?[k,p.id,p.emitterId,p.blend,p.order,p.rgba.map(round),p.positions.map(round),p.uvs.map(round),p.indices]
   :[k,p.id,p.emitterId,p.blend,p.order,round(p.x),round(p.y),round(p.radius),p.rgba.map(round)];
  const layerSig=(s,k)=>JSON.stringify((s[k]||[]).map(p=>primSig(k,p)));
  const frameSig=s=>LAYERS.map(k=>layerSig(s,k)).join('|');
  const count=(s,k)=>(s[k]||[]).length;
  const alpha=(s,k)=>(s[k]||[]).reduce((n,p)=>n+p.rgba[3],0);
  const total=s=>LAYERS.reduce((n,k)=>n+count(s,k),0);
  function frames(cfg,times=TIMES){const p=H.compile(cfg);return {plan:p,list:times.map(t=>p.sample(t))};}
  function diff(a,b){
   let changed=0;
   for(let i=0;i<a.list.length;i++)if(frameSig(a.list[i])!==frameSig(b.list[i]))changed++;
   return {changedFrames:changed,sampledFrames:a.list.length};
  }
  const cfg=(k,v)=>{const c=clone(base);c[k]=v;return c;};
  const plan=(k,v)=>H.compile(cfg(k,v));
  const sampleAt=(k,v,t)=>plan(k,v).sample(t);
  // ---- scalar parameters: one witness per blueprint key -------------------
  {
   const p85=H.compile(base),p140=plan('auraRadius',140);
   const maxRadius=(p,t)=>{const s=p.sample(t);return round(s.flecks.reduce((n,x)=>Math.max(n,Math.hypot(x.x-256,x.y-256)),0));};
   add('parameter.auraRadius','Larger aura radius lengthens the perimeter and pushes flecks outward',
    {perimeter85:round(p85.meta.perimeterLength),perimeter140:round(p140.meta.perimeterLength),
     maxFleckRadius85:maxRadius(p85,.3),maxFleckRadius140:maxRadius(p140,.3)},
    p140.meta.perimeterLength>p85.meta.perimeterLength*1.5&&maxRadius(p140,.3)>maxRadius(p85,.3)*1.5);
  }
  {
   const haloAlpha=v=>round(alpha(sampleAt('glowStrength',v,.25),'halo'));
   add('parameter.glowStrength','Glow strength scales the sampled halo alpha',
    {at0_6:haloAlpha(.6),at1_2:haloAlpha(1.2)},haloAlpha(1.2)>haloAlpha(.6)*1.5);
  }
  {
   const events=v=>plan('flecks',v).meta.eventCount;
   add('parameter.flecks','Fleck emission rate scales the scheduled event count',
    {rate15:events(15),rate30:events(30)},events(30)>events(15)*1.5);
  }
  {
   const times=v=>plan('pulseRate',v).meta.plans[0].layers.flecks.events.map(e=>e.time);
   const a=times(1.2),b=times(2.4),n=Math.min(a.length,b.length);
   const delta=round(a.slice(0,n).reduce((sum,t,i)=>sum+Math.abs(t-b[i]),0));
   add('parameter.pulseRate','Pulse rate changes the pulsed emission schedule',
    {events1_2:a.length,events2_4:b.length,timeDeltaSum:delta},delta>0.01);
  }
  {
   const span=v=>{const s=sampleAt('haloSoftness',v,.3);const xs=s.halo.flatMap(p=>p.positions.filter((_,i)=>i%2===0));return xs.length?round(Math.max(...xs)-Math.min(...xs)):0;};
   add('parameter.haloSoftness','Halo softness widens the sampled halo ribbon',
    {span0:span(0),span0_8:span(.8),span1:span(1)},span(1)>span(0));
  }
  {
   const meanRadius=v=>{const r=sampleAt('particleSize',v,.3).flecks.map(p=>p.radius);return r.length?round(r.reduce((a,b)=>a+b,0)/r.length):0;};
   add('parameter.particleSize','Particle size scales the sampled fleck radius',
    {size4:meanRadius(4),size12:meanRadius(12)},meanRadius(12)>meanRadius(4)*2);
  }
  {
   const gap=v=>{const pts=plan('fleckGap',v).meta.plans[0].layers.flecks.points.map(p=>p.distance).sort((a,b)=>a-b);const g=pts.slice(1).map((x,i)=>x-pts[i]);return {points:pts.length,meanGap:g.length?round(g.reduce((a,b)=>a+b,0)/g.length):0};};
   const a=gap(16),b=gap(40);
   add('parameter.fleckGap','Fleck gap widens the arc-length spacing of ring points',
    {points16:a.points,points40:b.points,meanGap16:a.meanGap,meanGap40:b.meanGap},a.points>b.points*2&&b.meanGap>a.meanGap*2);
  }
  {
   const angleSd=v=>{const pts=plan('spatialJitter',v).meta.plans[0].layers.flecks.points;const a=pts.map(p=>Math.atan2(p.y-256,p.x-256)).sort((x,y)=>x-y);const g=a.slice(1).map((x,i)=>x-a[i]);const m=g.reduce((x,y)=>x+y,0)/g.length;return round(Math.sqrt(g.reduce((x,y)=>x+(y-m)**2,0)/g.length));};
   const distances=v=>JSON.stringify(plan('spatialJitter',v).meta.plans[0].layers.flecks.points.map(p=>p.distance));
   const changed=diff(frames(base),frames(cfg('spatialJitter',.45))).changedFrames;
   add('parameter.spatialJitter','Spatial jitter spreads ring placement gaps',
    {angleSd0:angleSd(0),angleSd0_45:angleSd(.45),pointsEqual:distances(0)===distances(.45),changedFrames:changed},
    angleSd(.45)>angleSd(0)*3&&changed>0);
  }
  {
   const times=v=>plan('timeJitter',v).meta.plans[0].layers.flecks.events.map(e=>e.time);
   const a=times(0),b=times(.4),n=Math.min(a.length,b.length);
   const deltas=a.slice(0,n).map((t,i)=>Math.abs(t-b[i]));
   add('parameter.timeJitter','Time jitter offsets scheduled event times',
    {events:n,maxDelta:round(Math.max(0,...deltas)),changedEvents:deltas.filter(d=>d>1e-9).length},Math.max(0,...deltas)>0.01);
  }
  {
   const first=v=>{const s=sampleAt('seed',v,.3).flecks[0];return s?{x:round(s.x),y:round(s.y)}:null;};
   const a=first(5527),b=first(9999);
   const changed=diff(frames(base),frames(cfg('seed',9999))).changedFrames;
   const layerSeed=clone(base);layerSeed.emitters[0].layers.flecks.seed=9999;
   const layerChanged=diff(frames(base),frames(layerSeed)).changedFrames;
   add('parameter.seed','Changing the document seed reseeds sampled streams',
    {seed5527:a,seed9999:b,equal:JSON.stringify(a)===JSON.stringify(b),changedFrames:changed,layerSeedChangedFrames:layerChanged},
    changed>0);
  }
  {
   const angleSd=v=>{const pts=plan('distribution',v).meta.plans[0].layers.flecks.points;const a=pts.map(p=>Math.atan2(p.y-256,p.x-256)).sort((x,y)=>x-y);const g=a.slice(1).map((x,i)=>x-a[i]);const m=g.reduce((x,y)=>x+y,0)/g.length;return round(Math.sqrt(g.reduce((x,y)=>x+(y-m)**2,0)/g.length));};
   const changed=diff(frames(base),frames(cfg('distribution','clustered'))).changedFrames;
   add('parameter.distribution','Distribution changes ring point irregularity',
    {even:angleSd('even'),clustered:angleSd('clustered'),changedFrames:changed},angleSd('clustered')>angleSd('even')&&changed>0);
  }
  {
   const heavy=clone(base);Object.assign(heavy,{flecks:100});
   const measure=q=>{const c=clone(heavy);c.quality=q;try{const p=H.compile(c);return {bound:p.meta.primitiveBound,limit:H.budgets()[q],error:null};}catch(e){return {bound:null,limit:H.budgets()[q],error:String(e.message||e)};}};
   const low=measure('low'),balanced=measure('balanced'),high=measure('high');
   add('parameter.quality','Quality budget rejects over-budget work instead of truncating',
    {low,balanced,high},!!low.error&&!balanced.error&&!high.error&&high.limit>balanced.limit&&high.bound>low.limit);
  }
  if(PARAMETERS.some(k=>!keys.has('parameter.'+k)))throw Error('parameter coverage mismatch');
  // ---- per-layer independence ---------------------------------------------
  {
   const a=frames(base);
   for(const k of LAYERS){
    const off=clone(base);off.emitters[0].layers[k].enabled=false;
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
  // ---- terminal state: loop seam, pre-seam motion and all-off transparency --
  {
   const p=H.compile(base),seam=p.sample(0),end=p.sample(1),before=p.sample(59/FPS);
   const off=clone(base);for(const k of LAYERS)off.emitters[0].layers[k].enabled=false;
   const offPlan=H.compile(off),allOff=Math.max(...TIMES.map(t=>total(offPlan.sample(t))));
   const one=clone(base);one.mode='oneShot';const onePlan=H.compile(one);
   add('terminal.loop','The loop seam repeats frame 0 exactly, the frame before differs and all-off is transparent',
    {seamEqual:frameSig(seam)===frameSig(end),beforeDiffers:frameSig(before)!==frameSig(seam),
     seamPrimitives:total(seam),beforePrimitives:total(before),allOffPrimitives:allOff,
     oneShotEnd:total(onePlan.sample(59/FPS)),oneShotBefore:total(onePlan.sample(58/FPS))},
    frameSig(seam)===frameSig(end)&&frameSig(before)!==frameSig(seam)&&allOff===0&&
    total(onePlan.sample(59/FPS))===0&&total(onePlan.sample(58/FPS))>0);
  }
  return out;
 }
 return {audit};
});
