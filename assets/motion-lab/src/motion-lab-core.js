// MOTION-M09: compiled motion-lab preset; pure absolute-time sampling over FxMotion primitives.
// No renderer, clock or mutable RNG. One plan drives preview, PNG bake and both developer ZIPs.
(function(root,factory){
 const api=Object.freeze(factory(root.FxMotion||(typeof require==='function'?require('../../template/src/motion-core.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxMotionLab=api;
})(globalThis,function(M){
 'use strict';
 if(!M||M.VERSION!==1)throw Error('Motion Lab requires FxMotion v1');
 const VERSION=1,FPS=60,MAX_ELEMENTS=8,MAX_SECONDS=60;
 const TYPES=Object.freeze(['spring','elastic','followThrough','anticipation','breathing']);
 const fail=m=>{throw new TypeError('Invalid motion lab: '+m);};
 const MAX=Number.MAX_VALUE;
 // Single source of truth: defaults, ranges and control metadata are the same table.
 const DEFAULTS={
  schemaVersion:1,mode:'oneShot',durationFrames:120,elements:4,seed:7,type:'spring',
  cascade:{lagSeconds:.08,jitterSeconds:.02},
  loop:{periodSeconds:2,phaseCycles:0},
  spring:{source:'frequency',stiffness:100,damping:10,mass:1,frequencyHz:1,dampingRatio:.3,initialDisplacement:1,initialVelocity:0},
  elastic:{durationSeconds:1,restitution:.5,overshoot:1,attenuation:1.5},
  followThrough:{durationSeconds:1,frequencyHz:2,dampingRatio:.3,amplitude:1,initialVelocity:0,fadeFraction:.5,drag:.85},
  anticipation:{durationSeconds:1,anticipationSeconds:.2,amplitude:.4},
  breathing:{periodSeconds:2,center:0,amplitude:1,phaseCycles:0}
 };
 const FIELDS=Object.freeze({
  schemaVersion:{kind:'const',value:1},
  mode:{kind:'choice',values:['oneShot','loop'],label:'Mode',group:'loop'},
  durationFrames:{kind:'integer',min:1,max:3600,step:1,unit:'frames',label:'Duration',group:'timeline'},
  elements:{kind:'integer',min:1,max:MAX_ELEMENTS,step:1,label:'Elements',group:'timeline'},
  seed:{kind:'integer',min:-2147483648,max:2147483647,step:1,label:'Seed',group:'timeline'},
  type:{kind:'choice',values:TYPES,label:'Primitive',group:'timeline'},
  'cascade.lagSeconds':{kind:'number',min:0,max:10,step:.01,unit:'s',label:'Cascade lag',group:'timeline'},
  'cascade.jitterSeconds':{kind:'number',min:0,max:10,step:.01,unit:'s',label:'Cascade jitter',group:'timeline'},
  'loop.periodSeconds':{kind:'number',min:.1,max:60,step:.01,unit:'s',label:'Loop period',group:'loop'},
  'loop.phaseCycles':{kind:'number',min:0,max:1,exclusiveMax:true,step:.01,unit:'cycles',label:'Loop phase',group:'loop'},
  'spring.source':{kind:'choice',values:['frequency','physics'],label:'Spring source',group:'spring'},
  'spring.stiffness':{kind:'number',min:1e-6,max:1e12,step:1,label:'Stiffness',group:'spring'},
  'spring.damping':{kind:'number',min:0,max:1e12,step:.1,label:'Damping',group:'spring'},
  'spring.mass':{kind:'number',min:1e-6,max:1e6,step:.1,label:'Mass',group:'spring'},
  'spring.frequencyHz':{kind:'number',min:.1,max:20,step:.1,unit:'Hz',label:'Frequency',group:'spring'},
  'spring.dampingRatio':{kind:'number',min:0,max:4,step:.01,label:'Damping ratio',group:'spring'},
  'spring.initialDisplacement':{kind:'number',min:-10,max:10,step:.01,label:'Initial displacement',group:'spring'},
  'spring.initialVelocity':{kind:'number',min:-100,max:100,step:.1,label:'Initial velocity',group:'spring'},
  'elastic.durationSeconds':{kind:'number',min:0,max:60,step:.01,unit:'s',label:'Duration',group:'elastic'},
  'elastic.restitution':{kind:'number',min:.001,max:1,step:.001,label:'Restitution',group:'elastic'},
  'elastic.overshoot':{kind:'number',min:0,max:2,step:.01,label:'Overshoot',group:'elastic'},
  'elastic.attenuation':{kind:'number',min:0,max:100,step:.01,label:'Attenuation',group:'elastic'},
  'followThrough.durationSeconds':{kind:'number',min:0,max:60,step:.01,unit:'s',label:'Duration',group:'followThrough'},
  'followThrough.frequencyHz':{kind:'number',min:.1,max:20,step:.1,unit:'Hz',label:'Frequency',group:'followThrough'},
  'followThrough.dampingRatio':{kind:'number',min:0,max:4,step:.01,label:'Damping ratio',group:'followThrough'},
  'followThrough.amplitude':{kind:'number',min:-10,max:10,step:.01,label:'Amplitude',group:'followThrough'},
  'followThrough.initialVelocity':{kind:'number',min:-100,max:100,step:.1,label:'Initial velocity',group:'followThrough'},
  'followThrough.fadeFraction':{kind:'number',min:0,max:1,step:.01,label:'Fade fraction',group:'followThrough'},
  'followThrough.drag':{kind:'number',min:0,max:1,step:.01,label:'Drag per element',group:'followThrough'},
  'anticipation.durationSeconds':{kind:'number',min:0,max:60,step:.01,unit:'s',label:'Duration',group:'anticipation'},
  'anticipation.anticipationSeconds':{kind:'number',min:0,max:60,step:.01,unit:'s',label:'Anticipation time',group:'anticipation'},
  'anticipation.amplitude':{kind:'number',min:0,max:10,step:.01,label:'Amplitude',group:'anticipation'},
  'breathing.periodSeconds':{kind:'number',min:.001,max:60,step:.01,unit:'s',label:'Period',group:'breathing'},
  'breathing.center':{kind:'number',min:-10,max:10,step:.01,label:'Center',group:'breathing'},
  'breathing.amplitude':{kind:'number',min:0,max:10,step:.01,label:'Amplitude',group:'breathing'},
  'breathing.phaseCycles':{kind:'number',min:0,max:1,exclusiveMax:true,step:.01,unit:'cycles',label:'Phase',group:'breathing'}
 });
 const CONTROL_GROUPS=Object.freeze({
  timeline:['type','durationFrames','elements','seed','cascade.lagSeconds','cascade.jitterSeconds'],
  spring:['spring.source','spring.frequencyHz','spring.dampingRatio','spring.stiffness','spring.damping','spring.mass','spring.initialDisplacement','spring.initialVelocity'],
  elastic:['elastic.durationSeconds','elastic.restitution','elastic.overshoot','elastic.attenuation'],
  followThrough:['followThrough.durationSeconds','followThrough.frequencyHz','followThrough.dampingRatio','followThrough.amplitude','followThrough.fadeFraction','followThrough.drag','followThrough.initialVelocity'],
  anticipation:['anticipation.durationSeconds','anticipation.anticipationSeconds','anticipation.amplitude'],
  breathing:['breathing.periodSeconds','breathing.center','breathing.amplitude','breathing.phaseCycles'],
  loop:['mode','loop.periodSeconds','loop.phaseCycles']
 });
 const CONTROLS=Object.freeze(Object.fromEntries(Object.entries(FIELDS).filter(([,v])=>v.label).map(([k,v])=>[k,Object.freeze({...v})])));
 function freeze(v){if(v&&typeof v==='object'&&!Object.isFrozen(v)){Object.values(v).forEach(freeze);Object.freeze(v);}return v;}
 const num=(v,k,lo,hi)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<lo||v>hi)fail(k+' out of range');return v===0?0:v;};
 function leaf(path,v){
  const d=FIELDS[path];if(!d)fail('unknown field '+path);
  if(d.kind==='const'){if(v!==d.value)fail(path);return v;}
  if(d.kind==='number'){num(v,path,d.min,d.max);if(d.exclusiveMax&&v===d.max)fail(path+' must be less than '+d.max);return v;}
  if(d.kind==='integer'){num(v,path,d.min,d.max);if(!Number.isSafeInteger(v))fail(path+' must be integer');return v;}
  if(d.kind==='choice'){if(!d.values.includes(v))fail(path);return v;}
  fail('unsupported field '+path);
 }
 function shape(input,defaults,prefix){
  const at=prefix||'root';
  if(!input||typeof input!=='object'||Array.isArray(input)||(Object.getPrototypeOf(input)!==Object.prototype&&Object.getPrototypeOf(input)!==null))fail('plain object required at '+at);
  const keys=Object.keys(defaults);
  if(Object.keys(input).length!==keys.length||!keys.every(k=>Object.hasOwn(input,k)))fail('unknown or missing keys at '+at);
  const out={};
  for(const k of keys){const d=defaults[k],v=input[k],p=prefix?prefix+'.'+k:k;out[k]=d&&typeof d==='object'&&!Array.isArray(d)?shape(v,d,p):leaf(p,v);}
  return out;
 }
 function elasticCycles(c){return c.elastic.restitution===1?3:c.elastic.attenuation/-Math.log(c.elastic.restitution);}
 function normalize(input){
  const c=shape(input,DEFAULTS,'');
  if(c.elastic.restitution===1){if(c.elastic.attenuation!==0)fail('attenuation must be 0 when restitution is 1');}
  const cycles=elasticCycles(c);
  if(!(cycles>=.25&&cycles<=100))fail('attenuation/restitution imply elastic cycles outside 0.25..100');
  if(c.anticipation.durationSeconds===0){if(c.anticipation.anticipationSeconds!==0)fail('anticipation time requires a positive duration');}
  else if(!(c.anticipation.anticipationSeconds<c.anticipation.durationSeconds))fail('anticipation time must be less than duration');
  return freeze(c);
 }
 function get(preset,path){return path.split('.').reduce((o,k)=>o[k],preset);}
 function set(preset,path,value){const copy=JSON.parse(JSON.stringify(preset)),keys=path.split('.');let o=copy;for(const k of keys.slice(0,-1))o=o[k];o[keys[keys.length-1]]=value;return copy;}
 function edit(preset,path,value){return normalize(set(preset,path,value));}
 function controlsFor(preset){
  const groups=['timeline',preset.type,'loop'];
  return groups.map(name=>({name,fields:CONTROL_GROUPS[name].filter(path=>{
   if(path==='spring.frequencyHz'||path==='spring.dampingRatio')return preset.spring.source==='frequency';
   if(path==='spring.stiffness'||path==='spring.damping'||path==='spring.mass')return preset.spring.source==='physics';
   return true;
  }).map(path=>({path,...CONTROLS[path]}))}));
 }
 function makeSampler(c,cycles){
  if(c.type==='spring'){
   const p=c.spring.source==='physics'?M.springFromPhysics({stiffness:c.spring.stiffness,damping:c.spring.damping,mass:c.spring.mass}):{frequencyHz:c.spring.frequencyHz,dampingRatio:c.spring.dampingRatio};
   const s=M.compile({schemaVersion:1,type:'spring',durationFrames:c.durationFrames,frequencyHz:p.frequencyHz,dampingRatio:p.dampingRatio,initialDisplacement:c.spring.initialDisplacement,initialVelocity:c.spring.initialVelocity});
   return ()=>s.sample;
  }
  if(c.type==='elastic'){const e=M.elastic({durationSeconds:c.elastic.durationSeconds,cycles,restitution:c.elastic.restitution,overshoot:c.elastic.overshoot});return ()=>e.sample;}
  if(c.type==='followThrough'){
   return i=>M.followThrough({durationSeconds:c.followThrough.durationSeconds,frequencyHz:c.followThrough.frequencyHz,dampingRatio:c.followThrough.dampingRatio,amplitude:c.followThrough.amplitude*Math.pow(c.followThrough.drag,i),initialVelocity:c.followThrough.initialVelocity,fadeFraction:c.followThrough.fadeFraction}).sample;
  }
  if(c.type==='anticipation'){const a=M.anticipation({durationSeconds:c.anticipation.durationSeconds,anticipationSeconds:c.anticipation.anticipationSeconds,amplitude:c.anticipation.amplitude});return ()=>a.sample;}
  const b=M.breathing({periodSeconds:c.breathing.periodSeconds,center:c.breathing.center,amplitude:c.breathing.amplitude,phaseCycles:c.breathing.phaseCycles});
  return ()=>b.sample;
 }
 function compile(input){
  const c=normalize(input),duration=c.durationFrames/FPS,period=c.mode==='loop'?c.loop.periodSeconds:duration;
  const cascade=M.cascade({count:c.elements,lagSeconds:c.cascade.lagSeconds,jitterSeconds:c.cascade.jitterSeconds,seed:c.seed});
  const cycles=elasticCycles(c),samplerAt=makeSampler(c,cycles),samplers=Array.from({length:c.elements},(_,i)=>samplerAt(i));
  const rest={value:0,velocity:0};
  function phase(seconds){
   if(!Number.isFinite(seconds)||seconds<0||seconds>MAX)fail('seconds');
   return c.mode==='loop'?M.loopPhase(seconds,period,c.loop.phaseCycles):Math.min(1,seconds/duration);
  }
  function sample(seconds){
   if(!Number.isFinite(seconds)||seconds<0||seconds>MAX)fail('seconds');
   const elements=[];
   for(let i=0;i<c.elements;i++){
    const delay=cascade.delays[i];
    let local,ph;
    if(c.mode==='loop'){ph=M.loopPhase(seconds-delay,period,c.loop.phaseCycles);local=ph*period;}
    else{const age=seconds-delay;local=Math.min(duration,Math.max(0,age));ph=Math.min(1,Math.max(0,age)/duration);}
    // One-shot elements wait at rest before their cascade onset; loop elements are pure phase offsets.
    const q=c.mode!=='loop'&&seconds<delay?rest:samplers[i](local);
    elements.push({id:'e'+i,delay,local,phase:ph,value:q.value,velocity:q.velocity});
   }
   return {seconds,phase:phase(seconds),elements};
  }
  const meta=freeze({frames:c.durationFrames,fps:FPS,durationSeconds:duration,span:period,periodSeconds:period,mode:c.mode,type:c.type,elementCount:c.elements,delays:cascade.delays,elasticCycles:cycles,loopPhase:c.loop.phaseCycles});
  return Object.freeze({settings:c,meta,sample,phase});
 }
 return {VERSION,FPS,MAX_ELEMENTS,TYPES,DEFAULTS:freeze(JSON.parse(JSON.stringify(DEFAULTS))),FIELDS,CONTROLS,CONTROL_GROUPS,normalize,compile,controlsFor,get,set,edit,elasticCycles};
});
