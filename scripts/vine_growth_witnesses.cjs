'use strict';
// EARTH-05 Vine Growth: parameter-specific numerical witnesses measured from the
// real FxVineGrowth sampling output (FxVineGrowth.compile over the authored
// defaults). Never hashes settings: every witness compares measured primitives,
// sampled ribbon geometry, alphas, contact timing, mesh density or terminal
// transparency.
// H = helpers over the vine-growth modules (see test_vine_growth_browser.py):
//   defaults()  -> FxVineGrowth.defaults()
//   compile(p)  -> FxVineGrowth.compile(p) plan {settings, meta, sample}
//   layers()    -> ['vine','branches','leaves']
//   authoring() -> FxVineAuthoring
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxVineGrowthWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v));
 const round=v=>Number.isFinite(v)?Math.round(v*1e6)/1e6:null;
 const LAYERS=['vine','branches','leaves'],FPS=60,END=39/FPS;
 const TIMES=[0,1,2,3,4,5,6,8,10,12,15,18,20,24,30,36,39].map(f=>f/FPS);
 // Exactly the 13 scalar keys declared by the vine-growth blueprint, in
 // blueprint order.
 const PARAMETERS=[
  'vineLength','baseWidth','startTaper','endTaper','branchGap','branchCountLimit',
  'leafSpacing','curvatureRandomness','spatialJitter','timeJitter','seed','distribution','quality'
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
  const primSig=(k,p)=>k==='leaves'
   ?[k,p.kind,round(p.x),round(p.y),round(p.rotation),round(p.width),round(p.height),round(p.age),round(p.u),p.rgba.map(round),p.blend??null]
   :[k,p.kind,p.emitterId,p.sections.length,round(p.sections[0]?.distance??0),round(p.sections.at(-1)?.distance??0),
     p.sections.slice(0,4).map(s=>[round(s.x),round(s.y),round(s.width)]),
     p.sections.slice(-2).map(s=>[round(s.x),round(s.y),round(s.width)]),
     p.positions.slice(0,16).map(round),p.indices.length,p.rgba.map(round),p.blend??null];
  const layerSig=(s,k)=>JSON.stringify((s[k]||[]).map(p=>primSig(k,p)));
  const frameSig=s=>LAYERS.map(k=>layerSig(s,k)).join('|');
  const count=(s,k)=>(s[k]||[]).length;
  const alpha=(s,k)=>(s[k]||[]).reduce((n,p)=>n+p.rgba[3],0);
  function frames(cfg,times=TIMES){const p=H.compile(cfg);return {plan:p,list:times.map(t=>p.sample(t))};}
  function diff(a,b){
   let changed=0;
   for(let i=0;i<a.list.length;i++)if(frameSig(a.list[i])!==frameSig(b.list[i]))changed++;
   return {changedFrames:changed,sampledFrames:a.list.length};
  }
  // ---- scalar parameters: one witness per blueprint key -------------------
  const cases=new Map();
  const addCase=(k,v)=>{
   if(cases.has(k))throw Error('duplicate '+k);
   cases.set(k,v);
  };
  for(const [k,v] of Object.entries({
   'vineLength':260,'baseWidth':20,'startTaper':.8,'endTaper':.4,'branchGap':60,
   'branchCountLimit':2,'leafSpacing':40,'curvatureRandomness':.8,'spatialJitter':.4,
   'timeJitter':.4,'seed':9999,'distribution':'clustered'
  }))addCase(k,v);
  if(PARAMETERS.some(k=>k!=='quality'&&!cases.has(k)))throw Error('parameter coverage mismatch');
  for(const key of PARAMETERS){
   let actual,pass=false;
   try{
    if(key==='quality'){
     const measure=q=>{
      const c=clone(base);c.quality=q;
      const p=H.compile(c),s=p.sample(20/FPS);
      return {spacing:p.meta.spacing,maxPrimitives:p.meta.maxPrimitives,sections:s.vine[0]?.sections.length??0,vertexBound:p.meta.vertexBound};
     };
     const low=measure('low'),balanced=measure('balanced'),high=measure('high');
     actual={low,balanced,high};
     pass=low.spacing>balanced.spacing&&balanced.spacing>high.spacing&&
          low.maxPrimitives<balanced.maxPrimitives&&balanced.maxPrimitives<high.maxPrimitives&&
          low.sections<balanced.sections&&balanced.sections<high.sections;
    }else{
     const c=clone(base),d=clone(base);
     setPath(d,key,cases.get(key));
     actual=diff(frames(c),frames(d));
     pass=actual.changedFrames>0;
    }
   }catch(e){actual={error:String(e.message||e)};}
   add('parameter.'+key,'Changing the scalar changes sampled geometry, colour, visibility, placement or mesh density',actual,pass);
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
  // ---- terminal transparency ----------------------------------------------
  {
   const p=H.compile(base),last=p.sample(END),before=p.sample(38/FPS);
   const total=s=>LAYERS.reduce((n,k)=>n+count(s,k),0);
   const alphaSum=s=>LAYERS.reduce((n,k)=>n+alpha(s,k),0);
   add('terminal.transparency','The one-shot terminal frame is fully transparent and the frame before is not',
    {terminalPrimitives:total(last),beforePrimitives:total(before),terminalAlpha:round(alphaSum(last)),beforeAlpha:round(alphaSum(before))},
    total(last)===0&&alphaSum(last)===0&&total(before)>0);
  }
  return out;
 }
 return {audit};
});
