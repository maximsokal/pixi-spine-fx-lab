// MOTION-M10: reduce FxMotion spring/elastic signals to Spine 4.2 timeline keys.
// Spine 4.2 property timelines support only linear, stepped and cubic Bezier keys; there is no
// native spring. This module reuses the shared primitive-to-curve conversion (protected extrema,
// analytic error bound, 64-key budget) and maps the result to Spine key syntax, falling back to
// stepped sampling when the signal cannot fit the requested budget.
(function(root,make){'use strict';const api=Object.freeze(make(root.FxMotion||(typeof require==='function'?require('./motion-core.js'):null),root.FxMotionCurve||(typeof require==='function'?require('./motion-curve.js'):null)));if(typeof module==='object'&&module.exports)module.exports=api;else root.FxMotionSpineReduce=api;})(globalThis,function(M,MC){
 'use strict';
 const VERSION=1,MAX_KEYS=64,AUDIT_STEPS=4096,SAMPLES=AUDIT_STEPS+1,EPS=Number.EPSILON,FPS=60;
 const PROPERTIES=Object.freeze(['rotate','alpha']);
 const OPTION_FIELDS=['property','tolerance','keyBudget','protectedSeconds'];
 const PRIMITIVES=Object.freeze(['elastic','followThrough','anticipation','breathing']);
 const fail=m=>{throw new TypeError('Spine motion reduction: '+m);};
 function primitiveOf(input){
  if(!input||typeof input!=='object'||Array.isArray(input))fail('primitive settings required');
  if(input.type==='spring'){
   const c=M.normalize(input),duration=c.durationFrames/FPS;
   const settings={durationSeconds:duration,frequencyHz:c.frequencyHz,dampingRatio:c.dampingRatio,amplitude:c.initialDisplacement,initialVelocity:c.initialVelocity,fadeFraction:0};
   return {descriptor:{type:'followThrough',...settings},primitive:M.followThrough(settings),duration};
  }
  if(!PRIMITIVES.includes(input.type))fail('unknown primitive type');
  const {type,...rest}=input,duration=rest.durationSeconds;
  if(!Number.isFinite(duration)||duration<=0||duration>3600)fail('durationSeconds must be in (0, 3600]');
  const primitive=type==='breathing'?M.breathing({periodSeconds:rest.periodSeconds,center:rest.center,amplitude:rest.amplitude,phaseCycles:rest.phaseCycles}):M[type](rest);
  return {descriptor:input,primitive,duration};
 }
 function optionsOf(options,duration){
  if(!options||typeof options!=='object'||Reflect.ownKeys(options).length!==OPTION_FIELDS.length||!OPTION_FIELDS.every(k=>Object.hasOwn(options,k)))fail('explicit options required');
  const {property,tolerance,keyBudget,protectedSeconds}=options;
  if(!PROPERTIES.includes(property))fail('property');
  if(!Number.isFinite(tolerance)||tolerance<=0)fail('positive tolerance required');
  if(!Number.isSafeInteger(keyBudget)||keyBudget<2||keyBudget>MAX_KEYS)fail('keyBudget must be an integer in [2, 64]');
  if(!Array.isArray(protectedSeconds)||protectedSeconds.length>MAX_KEYS||!Array.from(protectedSeconds).every(t=>Number.isFinite(t)&&t>=0&&t<=duration))fail('protected seconds');
  return {property,tolerance,keyBudget,protectedSeconds:[...protectedSeconds]};
 }
 function scan(primitive,duration){
  let lo=Infinity,hi=-Infinity,vmax=0;
  for(let i=0;i<=AUDIT_STEPS;i++){
   const s=primitive.sample(duration*i/AUDIT_STEPS);
   if(!Number.isFinite(s.value)||!Number.isFinite(s.velocity))fail('nonfinite primitive sample');
   if(s.value<lo)lo=s.value;if(s.value>hi)hi=s.value;
   if(Math.abs(s.velocity)>vmax)vmax=Math.abs(s.velocity);
  }
  return {lo,hi,vmax};
 }
 const fallbackable=error=>/64 keys|budget|tolerance|resolution|measured approximation/.test(String(error?.message));
 const float32Distinct=times=>times.every((t,i)=>i===0||Math.fround(t)>Math.fround(times[i-1]));
 function spineKeys(curveKeys){
  const times=curveKeys.map(k=>k.x);
  if(!times.every(Number.isFinite)||!times.every((t,i)=>i===0||t>times[i-1]))fail('key times must be finite and strictly increasing');
  if(!float32Distinct(times))fail('Float32 key time collapse');
  return curveKeys.map((k,i)=>{
   if(!Number.isFinite(k.y))fail('nonfinite key value');
   const key={time:k.x,value:k.y};
   if(i===curveKeys.length-1)return key;
   const next=curveKeys[i+1];
   if(k.mode==='stepped')key.curve='stepped';
   else if(k.mode==='bezier'){
    if(!k.out||!next.in)fail('malformed bezier handles');
    // Spine 4.2 curve control points are absolute times and absolute values; the pinned
    // runtime's Bezier storage and application use seconds, not a fraction of the segment.
    const c1=k.out[0],c2=next.in[0];
    if(!(c1>k.x&&c1<c2&&c2<next.x)||!Number.isFinite(k.out[1])||!Number.isFinite(next.in[1]))fail('invalid bezier handles');
    key.curve=[c1,k.out[1],c2,next.in[1]];
   }
   return key;
  });
 }
 function extremaOfKeys(keys){
  const out=[];
  for(let i=1;i<keys.length-1;i++){
   const k=keys[i],incoming=keys[i-1].curve;
   if(Array.isArray(k.curve)&&Array.isArray(incoming)&&k.curve[1]===k.value&&incoming[3]===k.value)out.push({time:k.time,value:k.value});
   else if(k.curve==='stepped'&&((k.value>keys[i-1].value&&k.value>keys[i+1].value)||(k.value<keys[i-1].value&&k.value<keys[i+1].value)))out.push({time:k.time,value:k.value});
  }
  return out;
 }
 function stepped(primitive,duration,meta){
  const times=[...new Set([0,duration,...meta.protectedSeconds])].sort((a,b)=>a-b);
  if(times.length>meta.keyBudget)fail('protected seconds exceed the key budget');
  if(!float32Distinct(times))fail('Float32 key time collapse');
  const values=new Map(times.map(t=>[t,primitive.sample(t).value])),sample=t=>primitive.sample(t).value;
  function segment(a,b){
   let worst=0,at=a+(b-a)/2;
   for(let i=1;i<128;i++){
    const t=a+(b-a)*i/128,e=Math.abs(sample(t)-values.get(a));
    if(e>worst){worst=e;at=t;}
   }
   return {error:worst,at};
  }
  while(times.length<meta.keyBudget){
   let best=null,index=-1;
   for(let i=0;i<times.length-1;i++){const w=segment(times[i],times[i+1]);if(!best||w.error>best.error){best=w;index=i;}}
   if(!best||!(best.error>0))break;
   const t=best.at;
   if(!(Math.fround(t)>Math.fround(times[index])&&Math.fround(t)<Math.fround(times[index+1])))break;
   times.splice(index+1,0,t);values.set(t,sample(t));
  }
  const keys=times.map((t,i)=>{const k={time:t,value:values.get(t)};if(i<times.length-1)k.curve='stepped';return k;});
  let measured=0,maxAbs=0,j=0;
  for(let i=0;i<=AUDIT_STEPS;i++){
   const t=duration*i/AUDIT_STEPS,v=sample(t);
   while(j<times.length-1&&times[j+1]<=t)j++;
   measured=Math.max(measured,Math.abs(v-values.get(times[j])));
   maxAbs=Math.max(maxAbs,Math.abs(v));
  }
  const errorBound=measured+64*EPS*Math.max(1,maxAbs);
  return {keys,diagnostics:{property:meta.property,mode:'stepped',durationSeconds:duration,keyCount:keys.length,keyBudget:meta.keyBudget,requestedTolerance:meta.tolerance,errorBound,measuredMaxError:measured,measuredSamples:SAMPLES,withinTolerance:measured<=meta.tolerance,fallbackReason:meta.fallbackReason,extrema:extremaOfKeys(keys),protectedSeconds:[...new Set([0,duration,...meta.protectedSeconds])].sort((a,b)=>a-b)}};
 }
 function reduce(input,options){
  if(M?.VERSION!==1||MC?.VERSION!==1)fail('requires motion and curve v1');
  const {descriptor,primitive,duration}=primitiveOf(input),{property,tolerance,keyBudget,protectedSeconds}=optionsOf(options,duration),{lo,hi,vmax}=scan(primitive,duration);
  const pad=Math.max(vmax*duration/3,1e-12),valueRange=[lo-pad,hi+pad],defaultValue=Math.min(Math.max(0,lo-pad),hi+pad);
  let result=null,fallbackReason=null;
  try{
   result=MC.convertPrimitive(descriptor,{parameterKey:'motion',domain:'effectTime',inputUnit:'seconds',valueUnit:'normalized',valueRange,defaultValue,monotonic:false,tolerance,protectedSeconds});
  }catch(error){
   if(!fallbackable(error))throw error;
   fallbackReason=/tolerance|resolution|measured/.test(String(error.message))?'tolerance':'key-budget';
  }
  if(result&&(result.curve.keys.length>keyBudget||!float32Distinct(result.curve.keys.map(k=>k.x)))){result=null;fallbackReason='key-budget';}
  if(!result)return stepped(primitive,duration,{property,tolerance,keyBudget,protectedSeconds,fallbackReason});
  const keys=spineKeys(result.curve.keys);
  return {keys,diagnostics:{property,mode:'bezier',durationSeconds:duration,keyCount:keys.length,keyBudget,requestedTolerance:tolerance,errorBound:result.diagnostics.errorBound,measuredMaxError:result.diagnostics.measuredMaxError,measuredSamples:result.diagnostics.measuredSamples,withinTolerance:result.diagnostics.measuredMaxError<=tolerance,fallbackReason:null,extrema:extremaOfKeys(keys),protectedSeconds:result.diagnostics.protectedSeconds}};
 }
 return {VERSION,MAX_KEYS,PROPERTIES,reduce};
});
