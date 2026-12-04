'use strict';
// EARTH-01 Ground Impact: parameter-specific numerical witnesses measured from the
// real FxGroundImpact sampling output (FxGroundImpact.compile over the authored
// defaults). Never hashes settings: every witness compares measured primitive
// counts, sampled geometry, alphas, blends, band radii or terminal transparency.
// H = helpers over the ground-impact modules (see test_ground_impact_browser.py):
//   defaults()  -> FxGroundImpact.defaults()
//   compile(p)  -> FxGroundImpact.compile(p) plan {settings, meta, sample}
//   layers()    -> ['ring','debris','dust']
//   authoring() -> FxGroundImpactAuthoring
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxGroundImpactWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v));
 const round=v=>Number.isFinite(v)?Math.round(v*1e6)/1e6:null;
 const LAYERS=['ring','debris','dust'],FPS=60,END=39/FPS;
 const TIMES=[0,1,2,3,4,5,6,8,10,12,15,18,20,24,30,36,39].map(f=>f/FPS);
 // Exactly the 24 scalar keys declared by the ground-impact blueprint, in
 // blueprint order.
 const PARAMETERS=[
  'debrisCount','impactRadius','gravity','debrisSize','dustDensity','launchSpeed','planeRatio',
  'planeAngle','ringWidth','originGapPx','spacingPx','minGapPx','spatialJitter','dustRate',
  'dustInterval','dustEndFrame','minIntervalFrames','timeJitter','seed','distribution',
  'frequencySource','quality','spacingCurveEnabled','trailingDustEnabled'
 ];
 function setPath(o,path,v){const p=path.split('.'),last=p.pop();p.reduce((q,k)=>q[k],o)[last]=v;}
 function audit(H,settings){
  const keys=new Set(),out=[],add=(id,expected,actual,pass)=>{
   if(keys.has(id))throw Error('duplicate witness '+id);
   keys.add(id);
   out.push({id,kind:'numeric',expected,actual:JSON.parse(JSON.stringify(actual)),tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});
  };
  const base=clone(settings&&settings.layers?settings:H.defaults());
  // Exact per-primitive signature: aggregate sums can coincide for symmetric
  // layouts, so changed frames compare the sampled primitives directly.
  const primSig=(k,p)=>k==='ring'
   ?[k,round(p.radiusX),round(p.radiusY),round(p.width),round(p.rotation),p.rgba.map(round),p.blend??null]
   :k==='debris'
   ?[k,round(p.x),round(p.y),round(p.size),round(p.rotation),round(p.age),round(p.travel),p.rgba.map(round),p.blend??null]
   :[k,round(p.x),round(p.y),round(p.radius),round(p.age),p.rgba.map(round),p.blend??null];
  const layerSig=(s,k)=>JSON.stringify((s.layers[k]||[]).map(p=>primSig(k,p)));
  const frameSig=s=>LAYERS.map(k=>layerSig(s,k)).join('|');
  const count=(s,k)=>(s.layers[k]||[]).length;
  const alpha=(s,k)=>(s.layers[k]||[]).reduce((n,p)=>n+p.rgba[3],0);
  function frames(cfg,times=TIMES){const p=H.compile(cfg);return {plan:p,list:times.map(t=>p.sample(t))};}
  function diff(a,b){
   let changed=0;
   for(let i=0;i<a.list.length;i++)if(frameSig(a.list[i])!==frameSig(b.list[i]))changed++;
   return {changedFrames:changed,sampledFrames:a.list.length};
  }
  const waveSpacing=c=>{c.curves.spacing.keys=[
   {id:'k0',x:0,y:1,mode:'linear'},{id:'k1',x:.5,y:40,mode:'linear'},{id:'k2',x:1,y:1,mode:'linear'}];};
  const lowSpacing=c=>{c.spacingCurveEnabled=true;c.curves.spacing.keys=[
   {id:'k0',x:0,y:1,mode:'linear'},{id:'k1',x:1,y:1,mode:'linear'}];};
  const intervalSource=c=>{c.frequencySource='interval';c.dustInterval=.05;};
  const denseInterval=c=>{c.frequencySource='interval';c.dustInterval=.01;};
  const shortInterval=c=>{c.dustInterval=.03;};
  // ---- scalar parameters: one witness per blueprint key -------------------
  const cases=new Map();
  const addCase=(k,v,prepare=()=>{})=>{if(cases.has(k))throw Error('duplicate '+k);cases.set(k,{v,prepare});};
  for(const [k,args] of Object.entries({
   'debrisCount':[10],'impactRadius':[140],'gravity':[900],'debrisSize':[25],'dustDensity':[.2],
   'launchSpeed':[400],'planeRatio':[.7],'planeAngle':[45],'ringWidth':[30],'originGapPx':[30],
   'spacingPx':[30],'minGapPx':[10,lowSpacing],'spatialJitter':[.4],'dustRate':[60],
   'dustInterval':[.02,intervalSource],'dustEndFrame':[38],'minIntervalFrames':[5,denseInterval],
   'timeJitter':[.4,intervalSource],'seed':[9999],'distribution':['clustered'],
   'frequencySource':['interval',shortInterval],'spacingCurveEnabled':[true,waveSpacing],
   'trailingDustEnabled':[false]
  }))addCase(k,...args);
  if(PARAMETERS.length!==cases.size+1||PARAMETERS.some(k=>k!=='quality'&&!cases.has(k)))throw Error('parameter coverage mismatch');
  for(const key of PARAMETERS){
   let actual,pass=false;
   try{
    if(key==='quality'){
     const cfg=clone(base);
     Object.assign(cfg,{debrisCount:160,dustDensity:1,dustRate:300,dustEndFrame:38});
     const measure=q=>{const c=clone(cfg);c.quality=q;try{const p=H.compile(c);return {bound:p.meta.primitiveBound,limit:p.meta.limit,error:null};}catch(e){return {bound:null,limit:null,error:String(e.message||e)};}};
     const low=measure('low'),balanced=measure('balanced'),high=measure('high');
     actual={low,balanced,high};
     pass=!!low.error&&!!balanced.error&&!high.error&&high.bound>balanced.limit&&high.bound<=high.limit;
    }else{
     const {v,prepare}=cases.get(key);
     const c=clone(base);prepare(c);
     const d=clone(c);setPath(d,key,v);
     actual=diff(frames(c),frames(d));
     pass=actual.changedFrames>0;
    }
   }catch(e){actual={error:String(e.message||e)};}
   add('parameter.'+key,'Changing the scalar changes sampled geometry, colour, visibility, schedule or render assignment',actual,pass);
  }
  // ---- per-layer independence ---------------------------------------------
  {
   const a=frames(base);
   for(const k of LAYERS){
    const off=clone(base);off.layers[k].enabled=false;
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
  // ---- spacing bands -------------------------------------------------------
  {
   const radii=spacing=>{
    const c=clone(base);c.spacingPx=spacing;c.minGapPx=Math.min(base.minGapPx,spacing);
    const s=H.compile(c).sample(0);
    // The sampled circle is a Bezier approximation: cluster points whose radii
    // differ by less than half a band gap instead of demanding exact equality.
    const raw=s.layers.debris.map(p=>Math.hypot(p.x-base.contact.x,(p.y-base.contact.y)/base.planeRatio)).sort((x,y)=>x-y);
    const bands=[];
    for(const r of raw)if(!bands.length||r-bands[bands.length-1]>spacing/2)bands.push(r);
    return bands;
   };
   const narrow=radii(12),wide=radii(30);
   const deltas=wide.slice(1).map((r,i)=>round(r-wide[i]));
   add('spacing.bands','Spacing widens every debris band radius by exactly the requested spacing',
    {bands12:narrow.length,bands30:wide.length,radii12:narrow.slice(0,5),radii30:wide.slice(0,5),
     minDelta30:deltas.length?Math.min(...deltas):null,maxDelta30:deltas.length?Math.max(...deltas):null},
    narrow.length>1&&wide.length>narrow.length&&deltas.length>0&&deltas.every(d=>Math.abs(d-30)<.05));
  }
  // ---- terminal transparency ----------------------------------------------
  {
   const p=H.compile(base),last=p.sample(END),before=p.sample(38/FPS);
   const total=s=>LAYERS.reduce((n,k)=>n+count(s,k),0);
   add('terminal.transparency','The one-shot terminal frame is fully transparent and the frame before is not',
    {terminalPrimitives:total(last),beforePrimitives:total(before),
     terminalAlpha:round(LAYERS.reduce((n,k)=>n+alpha(last,k),0))},
    total(last)===0&&total(before)>0);
  }
  return out;
 }
 return {audit};
});
