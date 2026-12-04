'use strict';
// ELEC-01 Lightning Strike: parameter-specific numerical witnesses measured from
// the real FxLightningStrike sampling output (FxLightningStrike.compile over the
// authored defaults). Never hashes settings: every witness compares measured
// primitive counts, ribbon geometry fingerprints, alphas, blends or event
// schedules recovered from the sampled primitives.
// H = helpers over the lightning-strike modules (see test_lightning_strike_browser.py):
//   defaults()  -> FxLightningStrike.defaults()
//   compile(p)  -> FxLightningStrike.compile(p) plan {settings, meta, sample}
//   budgets()   -> FxLightningStrike.BUDGETS
//   layers()    -> ['bolt','branches','impact']
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxLightningStrikeWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v));
 const round=v=>Number.isFinite(v)?Math.round(v*1e6)/1e6:null;
 const LAYERS=['bolt','branches','impact'],FPS=60,END=39/FPS;
 // Frames covering the contact frame, the flicker schedule and the terminal frame.
 const TIMES=[0,1,2,3,4,5,6,8,10,12,15,18,20,24,30,36,38].map(f=>f/FPS);
 // Exactly the 12 scalar keys declared by the lightning-strike blueprint, in
 // blueprint order.
 const PARAMETERS=[
  'boltLength','branchCount','baseWidth','segmentGap','branchSpread','jitter',
  'flickerFrequency','branchMinGap','timeJitter','seed','distribution','quality'
 ];
 function setPath(o,path,v){const p=path.split('.'),last=p.pop();p.reduce((q,k)=>q[k],o)[last]=v;}
 // Order-sensitive fingerprint of a float array: symmetric layouts cannot
 // collide the way aggregate sums can.
 const fingerprint=values=>{let h=0;for(let i=0;i<values.length;i++)h=(h*31+Math.round(values[i]*1e4))%1000000007;return h;};
 function audit(H,settings){
  const keys=new Set(),out=[],add=(id,expected,actual,pass)=>{
   if(keys.has(id))throw Error('duplicate witness '+id);
   keys.add(id);
   out.push({id,kind:'numeric',expected,actual:JSON.parse(JSON.stringify(actual)),tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});
  };
  const base=clone(settings&&settings.curves?settings:H.defaults());
  // Exact per-primitive signature: ribbons compare their sampled geometry
  // fingerprint, index count and length; impact discs compare position/radius.
  const primSig=(k,p)=>k==='impact'
   ?[k,p.kind,round(p.x),round(p.y),round(p.radius),p.rgba.map(round),p.blend,p.order]
   :[k,p.kind,round(p.length),p.positions.length,fingerprint(p.positions),p.indices.length,p.rgba.map(round),p.blend,p.order];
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
  const addCase=(k,v)=>{if(cases.has(k))throw Error('duplicate '+k);cases.set(k,v);};
  for(const [k,v] of Object.entries({
   'boltLength':120,'branchCount':3,'baseWidth':10,'segmentGap':20,'branchSpread':120,
   'jitter':.9,'flickerFrequency':30,'branchMinGap':40,'timeJitter':.4,'seed':9999,
   'distribution':'clustered'
  }))addCase(k,v);
  if(PARAMETERS.length!==cases.size+1||PARAMETERS.some(k=>k!=='quality'&&!cases.has(k)))throw Error('parameter coverage mismatch');
  for(const key of PARAMETERS){
   let actual,pass=false;
   try{
    if(key==='quality'){
     const cfg=clone(base);
     Object.assign(cfg,{branchCount:30,flickerFrequency:60});
     const limits=H.budgets();
     const measure=q=>{const c=clone(cfg);c.quality=q;try{const p=H.compile(c);return {budget:limits[q],primitiveBound:p.meta.primitiveBound,vertexBound:p.meta.vertexBound,error:null};}catch(e){return {budget:limits[q],primitiveBound:null,vertexBound:null,error:String(e.message||e)};}};
     const low=measure('low'),balanced=measure('balanced'),high=measure('high');
     actual={low,balanced,high};
     pass=!!low.error&&!!balanced.error&&!high.error&&high.primitiveBound>balanced.budget&&high.primitiveBound<=high.budget;
    }else{
     const c=clone(base);
     const d=clone(c);setPath(d,key,cases.get(key));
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
    const off=clone(base);off.target.layers[k].enabled=false;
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
   add('terminal.transparency','The one-shot terminal frame is fully transparent and the frame before is not',
    {terminalPrimitives:total(last),beforePrimitives:total(before),
     terminalAlpha:round(LAYERS.reduce((n,k)=>n+alpha(last,k),0))},
    total(last)===0&&total(before)>0);
  }
  // ---- segment spacing ------------------------------------------------------
  {
   const sections=gap=>{const c=clone(base);c.segmentGap=gap;const s=H.compile(c).sample(10/60);return s.bolt.reduce((n,p)=>n+(p.sections?.length||0),0);};
   const fine=sections(6),coarse=sections(30);
   add('spacing.segments','A smaller segment gap produces more ribbon sections along the bolt',{sectionsAt6:fine,sectionsAt30:coarse},fine>coarse&&coarse>0);
  }
  // ---- determinism ----------------------------------------------------------
  {
   const a=frames(base),b=frames(base);
   const identical=a.list.filter((s,i)=>frameSig(s)===frameSig(b.list[i])).length;
   add('determinism.repeat','Two compiles of the same settings sample identical primitives',{identicalFrames:identical,sampledFrames:a.list.length},identical===a.list.length);
  }
  return out;
 }
 return {audit};
});
