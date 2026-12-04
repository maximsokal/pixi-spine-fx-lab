'use strict';
// AIR-06 Sandstorm: parameter-specific numerical witnesses measured from the real
// FxSandstormScene sampling output (FxSandstormScene.createPlan over the authored
// defaults). Never hashes settings: every witness compares measured particle
// counts, sampled geometry, alpha, schedules and terminal transparency.
// H = helpers over the sandstorm modules (see test_sandstorm_browser.py):
//   defaults()  -> FxSandstormScene.defaults()
//   compile(p)  -> FxSandstormScene.createPlan(p) plan {settings, period, frameAt, schedule}
//   layers()    -> ['grains','haze','streaks']
//   authoring() -> FxSandstormScene
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSandstormWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v));
 const round=v=>Number.isFinite(v)?Math.round(v*1e6)/1e6:null;
 const FPS=60;
 const TIMES=[0,1,2,3,4,5,6,8,10,12,15,18,20,24,30,36,39].map(f=>f/FPS);
 // Exactly the thirteen artist parameters declared by the AIR-06 blueprint.
 const PARAMETERS=[
  'particleRate','windSpeed','grainRadius','stormDensity','layerParallax','gustAngle','grainGap',
  'spatialJitter','timeJitter','seed','distribution','quality','spacingCurveEnabled'
 ];
 const LAYERS=['grains','haze','streaks'];
 const SAMPLE_POINTS=[[256,256],[128,256],[384,256],[256,128],[256,384]];
 function setPath(o,path,v){const p=path.split('.'),last=p.pop();p.reduce((q,k)=>q[k],o)[last]=v;}
 function audit(H,settings){
  const keys=new Set(),out=[],add=(id,expected,actual,pass)=>{
   if(keys.has(id))throw Error('duplicate witness '+id);
   keys.add(id);
   out.push({id,kind:'numeric',expected,actual:JSON.parse(JSON.stringify(actual)),tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});
  };
  const base=clone(settings&&settings.layers?settings:H.defaults());
  // Exact per-particle signature: aggregate sums can coincide for symmetric
  // layouts, so every sampled frame compares the emitted primitives directly.
  const primSig=p=>[p.id,round(p.x),round(p.y),round(p.rx),round(p.ry),p.rgba.map(round)];
  const layerCount=(s,k)=>(s.particles(k)||[]).length;
  const layerSig=(s,k)=>JSON.stringify((s.particles(k)||[]).map(primSig));
  const pixelSig=s=>JSON.stringify(SAMPLE_POINTS.map(([x,y])=>s.samplePixel(x,y).map(round)));
  const frameSig=s=>LAYERS.map(k=>layerSig(s,k)).join('|')+'#'+pixelSig(s);
  function frames(cfg,times=TIMES){const p=H.compile(cfg);return {plan:p,list:times.map(t=>p.frameAt(t))};}
  function diff(a,b){
   let changed=0;
   for(let i=0;i<a.list.length;i++)if(frameSig(a.list[i])!==frameSig(b.list[i]))changed++;
   return {changedFrames:changed,sampledFrames:a.list.length};
  }
  function totalParticles(f){return LAYERS.reduce((n,k)=>n+layerCount(f,k),0);}
  function totalAlpha(f){return LAYERS.reduce((n,k)=>n+(f.particles(k)||[]).reduce((m,p)=>m+p.rgba[3],0),0);}
  // ---- scalar parameters: one witness per blueprint key -------------------
  const cases=new Map();
  const addCase=(k,v,prepare=()=>{})=>{if(cases.has(k))throw Error('duplicate '+k);cases.set(k,{v,prepare});};
  for(const [k,args] of Object.entries({
   'particleRate':[30],'windSpeed':[500],'grainRadius':[5],'stormDensity':[.3],
   'layerParallax':[.9],'gustAngle':[45],'grainGap':[20],'spatialJitter':[.1],
   'timeJitter':[.4],'seed':[9999],'distribution':['clustered'],
   'spacingCurveEnabled':[true]
  }))addCase(k,...args);
  if(PARAMETERS.length!==cases.size+1||PARAMETERS.some(k=>k!=='quality'&&!cases.has(k)))throw Error('parameter coverage mismatch');
  for(const key of PARAMETERS){
   let actual,pass=false;
   try{
    if(key==='quality'){
     const measure=q=>{
      const c=clone(base);c.quality=q;
      const f=frames(c);
      return {particles:f.list.reduce((n,s)=>n+totalParticles(s),0),alpha:round(f.list.reduce((n,s)=>n+totalAlpha(s),0)),changedVsBalanced:null};
     };
     const low=measure('low'),balanced=measure('balanced'),high=measure('high');
     actual={low:{particles:low.particles,alpha:low.alpha},balanced:{particles:balanced.particles,alpha:balanced.alpha},high:{particles:high.particles,alpha:high.alpha}};
     pass=low.particles<balanced.particles&&balanced.particles<high.particles;
    }else{
     const {v,prepare}=cases.get(key);
     const c=clone(base);prepare(c);
     const d=clone(c);setPath(d,key,v);
     actual=diff(frames(c),frames(d));
     pass=actual.changedFrames>0;
    }
   }catch(e){actual={error:String(e.message||e)};}
   add('parameter.'+key,'Changing the scalar changes sampled particle geometry, colour, opacity, schedule or render assignment',actual,pass);
  }
  // ---- per-layer independence ---------------------------------------------
  {
   const a=frames(base);
   for(const k of LAYERS){
    const off=clone(base);off.layers.find(l=>l.id===k).enabled=false;
    const b=frames(off);
    let ownOn=0,ownOff=0,siblingFrames=0;
    for(let i=0;i<a.list.length;i++){
     ownOn+=layerCount(a.list[i],k);ownOff+=layerCount(b.list[i],k);
     if(LAYERS.some(x=>x!==k&&layerSig(a.list[i],x)!==layerSig(b.list[i],x)))siblingFrames++;
    }
    add('layer.'+k,'Disabling a layer removes only its primitives',{ownOn,ownOff,siblingFrames},
     ownOn>0&&ownOff===0&&siblingFrames===0);
   }
  }
  // ---- terminal transparency ----------------------------------------------
  {
   const one=clone(base);one.mode='oneShot';one.durationFrames=40;
   const p=H.compile(one),last=p.frameAt(39/FPS),before=p.frameAt(38/FPS);
   add('terminal.transparency','The one-shot terminal frame is fully transparent and the frame before is not',
    {terminalPrimitives:totalParticles(last),beforePrimitives:totalParticles(before),
     terminalAlpha:round(totalAlpha(last)),terminalPixel:last.samplePixel(256,256).map(round)},
    totalParticles(last)===0&&totalParticles(before)>0);
  }
  return out;
 }
 return {audit,PARAMETERS,LAYERS};
});
