'use strict';
// ICE-01 Freeze Spread: parameter-specific numerical witnesses measured from the
// real FxFreezeSpread sampling output (FxFreezeSpread.compile over the authored
// defaults). Never hashes settings: every witness compares measured primitive
// counts, coverage/edge populations, sampled alphas, layer populations or
// terminal transparency.
// H = helpers over the freeze-spread modules (see test_freeze_spread_browser.py):
//   defaults()  -> FxFreezeSpread.defaults()
//   compile(p)  -> Promise<plan> from FxFreezeSpread.compile over a demo silhouette
//   demo(w,h)   -> FxFreezeSpreadRuntime.demoRgba(w,h) source pixels
//   layers()    -> ['frost','branches','mist']
//   authoring() -> FxFreezeSpreadAuthoring
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.FxFreezeSpreadWitnesses=api;})(globalThis,function(){
 const clone=v=>JSON.parse(JSON.stringify(v));
 const round=v=>Number.isFinite(v)?Math.round(v*1e6)/1e6:null;
 const LAYERS=['frost','branches','mist'];
 const TIMES=[0,5,10,16,24,32,39];
 // Exactly the 12 parameters declared by the freeze-spread blueprint, in blueprint order.
 const PARAMETERS=['growthRadius','edgeWidth','frostOpacity','edgeGlow','nucleiCount','branchDensity',
  'mistDensity','spatialJitter','timeJitter','seed','neighborhood','quality'];
 const coverageCount=s=>s.coverage.reduce((n,v)=>n+(v?1:0),0);
 const edgeCount=s=>s.edge.reduce((n,v)=>n+(v?1:0),0);
 const rgbaSum=s=>s.rgba.reduce((n,v)=>n+v,0);
 const visible=s=>{let n=0;for(let i=3;i<s.rgba.length;i+=4)if(s.rgba[i])n++;return n;};
 // Numeric signature: populations, progress, step and colour sums of one sample.
 const sig=s=>[s.frame,round(s.coverageProgress),s.step,coverageCount(s),edgeCount(s),
  s.layers.branches.count,s.layers.mist.count,visible(s),rgbaSum(s)];
 function audit(H,settings){
  const keys=new Set(),out=[];
  const add=(id,expected,actual,pass)=>{
   if(keys.has(id))throw Error('duplicate witness '+id);
   keys.add(id);
   out.push({id,kind:'numeric',expected,actual:JSON.parse(JSON.stringify(actual)),tolerance:{},evidence:[],status:pass?'PASS':'FAIL'});
  };
  const base=clone(settings&&settings.layers?settings:H.defaults());
  const frames=async(cfg,times=TIMES)=>{const plan=await H.compile(cfg);return {plan,list:times.map(f=>plan.sample(f))};};
  const diff=(a,b)=>{
   let changed=0;const fields={};
   for(let i=0;i<a.list.length;i++)if(JSON.stringify(sig(a.list[i]))!==JSON.stringify(sig(b.list[i]))){changed++;fields[a.list[i].frame]=1;}
   return {changedFrames:changed,sampledFrames:a.list.length,changedAt:Object.keys(fields).map(Number)};
  };
  return (async()=>{
   // ---- scalar parameters: one witness per blueprint key -------------------
   const cases=new Map();
   const addCase=(k,v)=>{if(cases.has(k))throw Error('duplicate '+k);cases.set(k,{v});};
   for(const [k,v] of Object.entries({
    'growthRadius':120,'edgeWidth':20,'frostOpacity':.5,'edgeGlow':1,'nucleiCount':4,
    'branchDensity':.9,'mistDensity':.9,'spatialJitter':.45,'timeJitter':.4,'seed':9999,
    'neighborhood':'4','quality':'high'
   }))addCase(k,v);
   if(PARAMETERS.length!==cases.size||PARAMETERS.some(k=>!cases.has(k)))throw Error('parameter coverage mismatch');
   for(const key of PARAMETERS){
    let actual,pass=false;
    try{
     const {v}=cases.get(key);
     const c=clone(base),d=clone(base);d[key]=v;
     const a=await frames(c),b=await frames(d);
     actual=diff(a,b);
     if(key==='quality'){
      const mid=a.list.find(s=>s.frame===16),high=b.list.find(s=>s.frame===16);
      actual.branchBudget={balanced:mid.layers.branches.count,high:high.layers.branches.count};
      actual.mistBudget={balanced:mid.layers.mist.count,high:high.layers.mist.count};
      pass=actual.changedFrames>0&&actual.branchBudget.high>actual.branchBudget.balanced&&actual.mistBudget.high>actual.mistBudget.balanced;
     }else if(key==='nucleiCount'){
      actual.nuclei={base:a.plan.nuclei.length,changed:b.plan.nuclei.length};
      pass=actual.changedFrames>0&&actual.nuclei.changed===v&&actual.nuclei.base===base.nucleiCount;
     }else{
      pass=actual.changedFrames>0;
     }
    }catch(e){actual={error:String(e.message||e)};}
    add('parameter.'+key,'Changing the scalar changes sampled coverage, edge, colour, layer population, schedule or nuclei',actual,pass);
   }
   // ---- per-layer independence ---------------------------------------------
   {
    const a=await frames(base);
    for(const k of LAYERS){
     const off=clone(base);off.layers[k].enabled=false;
     const b=await frames(off);
     let ownOn=0,ownOff=0;
     const siblingChanged={};
     for(const x of LAYERS)siblingChanged[x]=0;
     const pop=(s,x)=>x==='frost'?coverageCount(s):(x==='branches'?s.layers.branches.count:s.layers.mist.count);
     for(let i=0;i<a.list.length;i++){
      const sa=a.list[i],sb=b.list[i];
      ownOn+=pop(sa,k);ownOff+=pop(sb,k);
      for(const x of LAYERS)if(x!==k&&pop(sa,x)!==pop(sb,x))siblingChanged[x]++;
     }
     // branches draw from the frost edge map: disabling frost empties them by contract.
     const dependency=k==='frost'?{branches:'branches sample the frost edge map; disabling frost empties the edge'}:{};
     const leaked=LAYERS.filter(x=>x!==k&&!dependency[x]&&siblingChanged[x]>0);
     add('layer.'+k,'Disabling a layer removes only its primitives',{ownOn,ownOff,siblingChanged,dependency},
      ownOn>0&&ownOff===0&&leaked.length===0);
    }
   }
   // ---- terminal held-covered state -----------------------------------------
   {
    const plan=await H.compile(base),last=plan.sample(39),before=plan.sample(38);
    const source=H.demo(plan.width,plan.height);
    let sourceAlpha=0,alphaOutside=0;
    for(let i=0;i<source.length;i+=4){
     sourceAlpha+=source[i+3];
     if(!source[i+3]&&last.rgba[i+3])alphaOutside++;
    }
    let terminalAlpha=0;for(let i=3;i<last.rgba.length;i+=4)terminalAlpha+=last.rgba[i];
    const actual={endpoint:'hold-radius-limited-frost',terminalCoverageProgress:round(last.coverageProgress),
     terminalCoveragePixels:coverageCount(last),terminalAlphaSum:terminalAlpha,sourceAlphaSum:sourceAlpha,
     alphaOutsideSource:alphaOutside,beforeCoveragePixels:coverageCount(before),
     terminalFullyTransparent:terminalAlpha===0,meltReachable:false};
    // The blueprint terminal is "fully covered held state or melt; terminal frame fully
    // transparent when melted". This effect authors no melt: the coverage curve is
    // monotonic with pinned 0/1 endpoints, so the held covered state is the honest
    // measurement and no transparency is claimed.
    add('terminal.held-covered','The default endpoint holds a fully covered terminal frame (no melt is authored); it adds no opacity outside the source silhouette and preserves source alpha exactly',actual,
     actual.terminalCoverageProgress===1&&actual.terminalCoveragePixels>0&&alphaOutside===0&&terminalAlpha===sourceAlpha&&actual.beforeCoveragePixels>0&&!actual.terminalFullyTransparent);
   }
   return out;
  })();
 }
 return {audit, PARAMETERS, LAYERS};
});
