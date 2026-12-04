'use strict';
// EARTH-02 Rock Fracture: parameter-specific numerical witnesses measured from the
// real FxRockFracture sampling output (FxRockFracture.compile over the authored
// defaults) and the real FxRockFractureLayers evaluator. Never hashes settings:
// every witness compares measured primitive counts, sampled geometry, alphas,
// renderer allocation caps or terminal transparency.
// H = helpers over the rock-fracture modules (see test_rock_fracture_browser.py):
//   defaults()       -> FxRockFracture.defaults()
//   compile(p)       -> FxRockFracture.compile(p) plan {settings, chunks, sample}
//   authoringDefaults() -> FxRockFractureAuthoring.defaults()
//   layersDefaults() -> FxRockFractureLayers.defaults()
//   layersCompile(s,a,l) -> FxRockFractureLayers.compile(s,a,l)
//   limits()         -> FxRockFractureRuntime.LIMITS
//   runtime/PIXI     -> FxRockFractureRuntime / PIXI for real allocation measurement
//   layerIds()       -> ['chunks','chips','dust']
//   END/FPS          -> FxRockFracture.END / FxRockFracture.FPS
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxRockFractureWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v));
 const round=v=>Number.isFinite(v)?Math.round(v*1e6)/1e6:null;
 const LAYERS=['chunks','chips','dust'];
 // Exactly the 13 scalar keys declared by the rock-fracture blueprint, in blueprint order.
 const PARAMETERS=['pieces','fragmentSize','separationGap','throwSpeed','spinRate','gravity',
  'staggerDelayFrames','timeJitter','spatialJitter','minGap','seed','distribution','quality'];
 const VALUES={pieces:24,fragmentSize:30,separationGap:40,throwSpeed:400,spinRate:300,gravity:1200,
  staggerDelayFrames:4,timeJitter:.4,spatialJitter:.45,minGap:30,seed:9999,distribution:'clustered'};
 function setPath(o,path,v){const p=path.split('.'),last=p.pop();p.reduce((q,k)=>q[k],o)[last]=v;}
 function audit(H,config){
  const settings=config&&config.settings?config.settings:H.defaults();
  const authoring=config&&config.authoring?config.authoring:H.authoringDefaults();
  const layerSettings=config&&config.layerSettings?config.layerSettings:H.layersDefaults();
  const END=H.END,FPS=H.FPS;
  const TIMES=[0,1,2,3,4,5,6,8,10,12,15,18,20,24,30,36,38,39].map(f=>f/FPS);
  const keys=new Set(),out=[],add=(id,expected,actual,pass)=>{
   if(keys.has(id))throw Error('duplicate witness '+id);
   keys.add(id);
   out.push({id,kind:'numeric',expected,actual:JSON.parse(JSON.stringify(actual)),tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});
  };
  // Exact per-chunk signature: aggregate sums can coincide, so changed frames
  // compare the sampled primitives (position, rotation, scale, alpha, vertices).
  const chunkSig=p=>[p.id,round(p.x),round(p.y),round(p.rotation),round(p.scale),round(p.alpha),
   ...p.vertices.slice(0,6).map(round)];
  const layerSig=(s,k)=>JSON.stringify((s[k]||[]).map(p=>k==='dust'
   ?[k,p.id,round(p.x),round(p.y),round(p.radius),p.rgba.map(round)]
   :[k,...chunkSig(p),p.rgba.map(round)]));
  const frameSig=s=>LAYERS.map(k=>layerSig(s,k)).join('|');
  const coreFrameSig=arr=>JSON.stringify(arr.map(chunkSig));
  const count=(s,k)=>(s[k]||[]).length;
  function frames(cfg,times=TIMES){const plan=H.compile(cfg);return {plan,list:times.map(t=>plan.sample(t))};}
  function diff(a,b){
   let changed=0;
   for(let i=0;i<a.list.length;i++)if(coreFrameSig(a.list[i])!==coreFrameSig(b.list[i]))changed++;
   return {changedFrames:changed,sampledFrames:a.list.length};
  }
  // ---- scalar parameters: one witness per blueprint key -------------------
  for(const key of PARAMETERS){
   let actual,pass=false;
   try{
    if(key==='quality'){
     // Measured allocation of the real preallocated Graphics pools plus the
     // declared renderer caps: low must allocate strictly fewer than balanced,
     // and the caps must be monotonic with at least one strict increase.
     const measure=q=>{
      const world=new H.PIXI.Container(),host=new H.PIXI.Container(),behind=new H.PIXI.Container();
      world.addChild(behind,host);
      const r=H.runtime.createRenderer({PIXI:H.PIXI,world,host,behindHost:behind,
       settings:{...settings,quality:q},authoring,layerSettings});
      const result={allocated:r.allocated,caps:H.limits()[q].slice()};
      r.destroy();world.destroy({children:true});
      return result;
     };
     const low=measure('low'),balanced=measure('balanced'),high=measure('high');
     actual={low,balanced,high};
     const mono=(a,b)=>a.every((v,i)=>v<=b[i])&&a.some((v,i)=>v<b[i]);
     pass=low.allocated<balanced.allocated&&high.allocated>=balanced.allocated&&
      mono(low.caps,balanced.caps)&&mono(balanced.caps,high.caps);
    }else{
     const c=clone(settings),d=clone(settings);
     setPath(d,key,VALUES[key]);
     actual=diff(frames(c),frames(d));
     pass=actual.changedFrames>0;
    }
   }catch(e){actual={error:String(e.message||e)};}
   add('parameter.'+key,'Changing the scalar changes sampled geometry, colour, visibility, schedule or renderer allocation',actual,pass);
  }
  // ---- per-layer independence ---------------------------------------------
  {
   const compiled=times=>({list:times.map(t=>H.layersCompile(settings,authoring,layerSettings).sample(t))});
   const a=compiled(TIMES);
   const ids=H.layerIds();
   for(const k of ids){
    const off=clone(layerSettings);off.layers[k].enabled=false;
    const b={list:TIMES.map(t=>H.layersCompile(settings,authoring,off).sample(t))};
    let ownOn=0,ownOff=0,siblingFrames=0;
    for(let i=0;i<TIMES.length;i++){
     ownOn+=count(a.list[i],k);ownOff+=count(b.list[i],k);
     if(ids.some(x=>x!==k&&layerSig(a.list[i],x)!==layerSig(b.list[i],x)))siblingFrames++;
    }
    add('layer.'+k,'Disabling a layer removes only its primitives',{ownOn,ownOff,siblingFrames},
     ownOn>0&&ownOff===0&&siblingFrames===0);
   }
  }
  // ---- terminal transparency ----------------------------------------------
  {
   const plan=H.layersCompile(settings,authoring,layerSettings),last=plan.sample(END),before=plan.sample(38/FPS);
   const total=s=>LAYERS.reduce((n,k)=>n+count(s,k),0);
   const alpha=s=>LAYERS.reduce((n,k)=>n+(s[k]||[]).reduce((m,p)=>m+p.rgba[3],0),0);
   add('terminal.transparency','The one-shot terminal frame is fully transparent and the frame before is not',
    {terminalPrimitives:total(last),beforePrimitives:total(before),terminalAlpha:round(alpha(last))},
    total(last)===0&&total(before)>0);
  }
  return out;
 }
 return {audit,PARAMETERS};
});
