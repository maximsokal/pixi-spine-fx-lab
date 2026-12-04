(function(root,make){'use strict';const api=Object.freeze(make(root.FxMotion||(typeof require==='function'?require('./motion-core.js'):null),root.FxCurves||(typeof require==='function'?require('./curve-core.js'):null)));if(typeof module==='object'&&module.exports)module.exports=api;else root.FxMotionCurve=api;})(globalThis,function(M,C){
 'use strict';
 const MAX_KEYS=64,AUDIT_STEPS=4096,EPS=Number.EPSILON;
 const PRIMITIVES=Object.freeze(['elastic','followThrough','anticipation','breathing']);
 const PRIMITIVE_FIELDS=Object.freeze({elastic:['durationSeconds','cycles','restitution','overshoot'],followThrough:['durationSeconds','frequencyHz','dampingRatio','amplitude','initialVelocity','fadeFraction'],anticipation:['durationSeconds','anticipationSeconds','amplitude'],breathing:['durationSeconds','periodSeconds','center','amplitude','phaseCycles']});
 const OPTION_FIELDS=['parameterKey','domain','inputUnit','valueUnit','valueRange','defaultValue','monotonic','tolerance','protectedSeconds'];
 const fail=m=>{throw new TypeError('Invalid motion curve: '+m);};
 function optionsOf(options,duration){
  if(!options||typeof options!=='object'||Reflect.ownKeys(options).length!==OPTION_FIELDS.length||!OPTION_FIELDS.every(k=>Object.hasOwn(options,k)))fail('explicit options required');
  const o={};for(const k of OPTION_FIELDS)o[k]=options[k];
  const units={effectTime:'normalized-duration',emitterTime:'normalized-duration',particleAge:'normalized-lifetime'};
  if(!Object.hasOwn(units,o.domain)||!['seconds',units[o.domain]].includes(o.inputUnit))fail('time domain/unit');
  if(!Number.isFinite(o.tolerance)||o.tolerance<=0)fail('positive finite tolerance required');
  if(!Array.isArray(o.valueRange)||o.valueRange.length!==2||!o.valueRange.every(Number.isFinite)||o.valueRange[0]>=o.valueRange[1]||!Number.isFinite(o.defaultValue)||o.defaultValue<o.valueRange[0]||o.defaultValue>o.valueRange[1])fail('value range');
  if(typeof o.monotonic!=='boolean')fail('monotonic must be boolean');
  if(!Array.isArray(o.protectedSeconds)||o.protectedSeconds.length>MAX_KEYS||!Array.from(o.protectedSeconds).every(t=>Number.isFinite(t)&&t>=0&&t<=duration))fail('protected seconds');
  return o;
 }
 function numericalAllowance(y,x0,x1,dx){
  const maxDerivative=3*Math.max(...y.slice(1).map((v,i)=>Math.abs(v-y[i])));
  return 64*EPS*Math.max(1,...y.map(Math.abs))+maxDerivative*Math.min(1,2**-35+64*EPS*Math.max(1,Math.abs(x0),Math.abs(x1))/dx);
 }
 function convert(input,options){
  if(M?.VERSION!==1||C?.VERSION!==1)fail('requires motion and curve v1');
  const motion=M.compile(input),c=motion.settings,duration=c.durationFrames/60;
  const {parameterKey,domain,inputUnit,valueUnit,valueRange,defaultValue,monotonic,tolerance,protectedSeconds}=optionsOf(options,duration);
  if(valueUnit!==(c.type==='bounce'?'pixels':'normalized'))fail('value unit');
  if(parameterKey==='transitionProgress')fail('motion cannot be implicitly rebound to transition progress');
  const toX=t=>inputUnit==='seconds'?t:t/duration, inRange=y=>y>=valueRange[0]&&y<=valueRange[1];
  const times=new Set([0,duration,...protectedSeconds]),extrema=new Map();let flightEnd=0;
  if(c.type==='pulse'){
   const lo=c.center-c.amplitude,hi=c.center+c.amplitude;
   if(!inRange(lo)||!inRange(hi))fail('motion outside declared value range');
   if(c.amplitude>0){
    for(let k=0;k<=2*c.cycles+2;k++){
     const t=(k/2-c.phaseCycles)*duration/c.cycles,y=k%2?lo:hi;
     if(t>=0&&t<=duration&&(y===valueRange[0]||y===valueRange[1])){times.add(t);extrema.set(t,y);}
    }
   }
  }
  if(c.type==='bounce'){
   let velocity=c.launchSpeed;
   for(let i=0;i<=c.maxBounces&&velocity>0;i++){
    const next=flightEnd+2*velocity/c.gravity;if(next===flightEnd)break;
    times.add(next);flightEnd=next;velocity*=c.restitution;
   }
  }
  const knots=[...times].sort((a,b)=>a-b);
  if(knots.length>MAX_KEYS)fail('protected times exceed 64 keys');
  const base={schemaVersion:1,parameterKey,domain,inputUnit,valueUnit,inputRange:[0,toX(duration)],valueRange:[...valueRange],defaultValue,clamp:'hold',monotonic};
  const w=c.type==='spring'?2*Math.PI*c.frequencyHz:c.type==='pulse'?2*Math.PI*c.cycles/duration:0;
  const a=(c.dampingRatio??0)*w;
  const springFourth=c.type==='spring'?Math.abs(4*a*(w*w-2*a*a))+Math.abs(w**4-4*a*a*w*w)/w:0;
  const sample=t=>extrema.has(t)?{value:extrema.get(t),velocity:0}:motion.sample(t);
  function segment(t0,t1){
   const h=t1-t0,x0=toX(t0),x1=toX(t1),dx=x1-x0;
   if(!(dx>0))fail('protected times not representable as distinct curve keys');
   const p=sample(t0),q=sample(t1);let v1=q.velocity,analytic=0;
   if(!inRange(p.value)||!inRange(q.value))fail('motion outside declared value range');
   if(c.type==='spring'){
    const speedBound=Math.hypot(p.velocity,w*p.value);
    analytic=springFourth*speedBound*h**4/384;
    if(t1===duration){const before=duration*(1-EPS);v1=motion.sample(before).velocity;analytic+=h*(2*a+w)*speedBound*(duration-before);}
   }else if(c.type==='pulse'){
    analytic=c.amplitude*w**4*h**4/384+2*c.amplitude*w*1e-9+2*h*c.amplitude*w*w*1e-9;
   }else{
    v1=t0<flightEnd?p.velocity-c.gravity*h:0;
   }
   const y=[p.value,p.value+p.velocity*h/3,q.value-v1*h/3,q.value];
   if(!y.every(Number.isFinite)||!Number.isFinite(analytic))fail('nonfinite approximation');
   return {t0,t1,x0,x1,y,error:analytic+numericalAllowance(y,x0,x1,dx),range:y.every(inRange)};
  }
  const segments=[];
  for(let i=1;i<knots.length;i++)segments.push(segment(knots[i-1],knots[i]));
  for(;;){
   let worst=-1,score=1;
   for(let i=0;i<segments.length;i++){
    const s=segments[i],cost=s.range?s.error/tolerance:Infinity;
    if(cost>score){score=cost;worst=i;}
   }
   if(worst<0)break;
   if(segments.length+1>=MAX_KEYS)fail(segments[worst].range?'tolerance needs more than 64 keys':'value range cannot be represented within 64 keys');
   const s=segments[worst],mid=s.t0+(s.t1-s.t0)/2;
   if(!(mid>s.t0&&mid<s.t1))fail('tolerance below time resolution');
   segments.splice(worst,1,segment(s.t0,mid),segment(mid,s.t1));
  }
  const keys=segments.map((s,i)=>({id:'motion'+i,x:s.x0,y:s.y[0],mode:'linear'}));
  const end=segments.at(-1);keys.push({id:'motion'+segments.length,x:end.x1,y:end.y[3],mode:'linear'});
  for(let i=0;i<segments.length;i++){
   const s=segments[i],dx=s.x1-s.x0;
   if(monotonic&&s.y.some((y,j)=>j>0&&y<s.y[j-1]))fail('motion is not representable as monotonic curve');
   if(s.y.every(y=>y===s.y[0]))continue;
   keys[i].mode='bezier';keys[i].out=[s.x0+dx/3,s.y[1]];keys[i+1].in=[s.x1-dx/3,s.y[2]];
  }
  const curve=C.normalize({...base,keys}),errorBound=Math.max(...segments.map(s=>s.error));
  let measuredMaxError=0;
  for(let i=0;i<=AUDIT_STEPS;i++){
   const t=duration*i/AUDIT_STEPS;
   measuredMaxError=Math.max(measuredMaxError,Math.abs(C.evaluate(curve,toX(t))-motion.sample(t).value));
  }
  if(measuredMaxError>errorBound||errorBound>tolerance)fail('measured approximation exceeds tolerance or bound');
  return {curve,diagnostics:{errorBound,measuredMaxError,measuredSamples:AUDIT_STEPS+1,protectedSeconds:knots,loopDurationSeconds:c.type==='pulse'?duration:null}};
 }
 function primitiveOf(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||typeof input.type!=='string'||!PRIMITIVES.includes(input.type))fail('unknown primitive type');
  const type=input.type,fields=PRIMITIVE_FIELDS[type];
  if(Reflect.ownKeys(input).length!==fields.length+1||!fields.every(k=>Object.hasOwn(input,k)))fail('explicit primitive settings required');
  const settings={};for(const k of fields)settings[k]=input[k];
  if(type==='breathing'){
   const duration=settings.durationSeconds;delete settings.durationSeconds;
   if(!Number.isFinite(duration)||duration<=0||duration>3600)fail('breathing durationSeconds must be in (0, 3600]');
   return {type,settings,primitive:M.breathing(settings),duration};
  }
  const primitive=M[type](settings);
  if(!(primitive.durationSeconds>0))fail('primitive duration must be positive for curve conversion');
  return {type,settings,primitive,duration:primitive.durationSeconds};
 }
 function bisect(f,a,b){
  let lo=a,hi=b,flo=f(lo);
  for(let i=0;i<100;i++){
   const m=lo+(hi-lo)/2;
   if(!(m>lo&&m<hi))break;
   const fm=f(m);
   if(fm===0)return m;
   if((flo<0)!==(fm<0))hi=m;else{lo=m;flo=fm;}
  }
  return lo+(hi-lo)/2;
 }
 function velocityRoots(f,from,to,step,limit){
  const out=[],n=Math.max(1,Math.ceil((to-from)/step));
  let prevT=from,prevSign=Math.sign(f(from));
  for(let i=1;i<=n;i++){
   const t=i===n?to:from+(to-from)*i/n,s=Math.sign(f(t));
   if(s===0){
    if(prevSign!==0&&t>from)out.push(t===to?bisect(f,prevT,t):t);
    prevT=t;prevSign=0;
   }else{if(prevSign!==0&&s!==prevSign)out.push(bisect(f,prevT,t));prevT=t;prevSign=s;}
   if(out.length>limit)fail('protected extrema exceed the 64-key budget');
  }
  return out;
 }
 function extremaOf(type,settings,primitive,duration,limit){
  const out=new Map();
  if(type==='breathing'){
   if(settings.amplitude===0)return out;
   const {periodSeconds,center,amplitude,phaseCycles}=settings,last=Math.ceil(duration/periodSeconds)+1;
   for(let m=0;m<=last;m++)for(let k=0;k<2;k++){
    const t=(m+k/2-phaseCycles)*periodSeconds;
    if(t>0&&t<duration){out.set(t,center+(k?-amplitude:amplitude));if(out.size>limit)fail('protected extrema exceed the 64-key budget');}
   }
  }else if(type==='anticipation'){
   const hold=settings.anticipationSeconds;
   if(hold>0&&hold<duration)out.set(hold,primitive.sample(hold).value);
  }else{
   const velocity=t=>primitive.sample(t).velocity;
   const step=type==='elastic'?duration/(settings.cycles*64):Math.min(1/(settings.frequencyHz*64),settings.fadeFraction>0?settings.fadeFraction*duration/64:Infinity);
   for(const t of velocityRoots(velocity,0,duration,step,limit))if(t>duration*1e-12&&t<duration*(1-1e-12))out.set(t,primitive.sample(t).value);
  }
  return out;
 }
 function primitiveError(type,settings,primitive,duration,t0,t1){
  const h=t1-t0;
  let analytic=0;
  if(type==='breathing'){
   const w=2*Math.PI/settings.periodSeconds;
   analytic=settings.amplitude*w**4*h**4/384;
  }else if(type==='elastic'){
   const theta=2*Math.PI*settings.cycles,a=primitive.attenuation,o=settings.overshoot,u=t0/duration;
   const fourth=(1+o)*Math.exp(-a*u)*((a+theta)**4+8*(a+theta)**3+12*(a+theta)**2);
   analytic=fourth*h**4/384/duration**4;
  }else if(type==='followThrough'){
   const w=2*Math.PI*settings.frequencyHz,a=settings.dampingRatio*w,e=Math.hypot(settings.amplitude,settings.initialVelocity/w);
   const q2=w*(w+2*a),q3=w*(2*a*(w+2*a)+w*w),q4=4*a*Math.abs(w*w-2*a*a)*w+w*w*Math.abs(w*w-4*a*a);
   let fourth=q4;
   const f=settings.fadeFraction,start=(1-f)*duration;
   if(f>0&&t0>=start){const fd=f*duration;fourth+=4*q3*1.5/fd+6*q2*6/fd**2+4*w*12/fd**3;}
   analytic=e*fourth*h**4/384;
  }
  return analytic;
 }
 function convertPrimitive(input,options){
  if(M?.VERSION!==1||C?.VERSION!==1)fail('requires motion and curve v1');
  const {type,settings,primitive,duration}=primitiveOf(input);
  const {parameterKey,domain,inputUnit,valueUnit,valueRange,defaultValue,monotonic,tolerance,protectedSeconds}=optionsOf(options,duration);
  if(valueUnit!=='normalized')fail('value unit');
  if(parameterKey==='transitionProgress')fail('motion cannot be implicitly rebound to transition progress');
  const toX=t=>inputUnit==='seconds'?t:t/duration,inRange=y=>y>=valueRange[0]&&y<=valueRange[1];
  const extrema=extremaOf(type,settings,primitive,duration,MAX_KEYS-2);
  const breaks=new Set([0,duration]);
  if(type==='followThrough'&&settings.fadeFraction>0&&settings.fadeFraction<1)breaks.add((1-settings.fadeFraction)*duration);
  const knots=[...new Set([...breaks,...extrema.keys(),...protectedSeconds])].sort((a,b)=>a-b);
  if(knots.length>MAX_KEYS)fail('protected times exceed 64 keys');
  const base={schemaVersion:1,parameterKey,domain,inputUnit,valueUnit,inputRange:[0,toX(duration)],valueRange:[...valueRange],defaultValue,clamp:'hold',monotonic};
  const sample=t=>extrema.has(t)?{value:extrema.get(t),velocity:0}:primitive.sample(t);
  function segment(t0,t1){
   const h=t1-t0,x0=toX(t0),x1=toX(t1),dx=x1-x0;
   if(!(dx>0))fail('protected times not representable as distinct curve keys');
   const p=sample(t0),q=sample(t1);
   if(!inRange(p.value)||!inRange(q.value))fail('motion outside declared value range');
   const analytic=primitiveError(type,settings,primitive,duration,t0,t1);
   const y=[p.value,p.value+p.velocity*h/3,q.value-q.velocity*h/3,q.value];
   if(!y.every(Number.isFinite)||!Number.isFinite(analytic))fail('nonfinite approximation');
   return {t0,t1,x0,x1,y,error:analytic+numericalAllowance(y,x0,x1,dx),range:y.every(inRange)};
  }
  const segments=[];
  for(let i=1;i<knots.length;i++)segments.push(segment(knots[i-1],knots[i]));
  for(;;){
   let worst=-1,score=1;
   for(let i=0;i<segments.length;i++){
    const s=segments[i],cost=s.range?s.error/tolerance:Infinity;
    if(cost>score){score=cost;worst=i;}
   }
   if(worst<0)break;
   if(segments.length+1>=MAX_KEYS)fail(segments[worst].range?'tolerance needs more than 64 keys':'value range cannot be represented within 64 keys');
   const s=segments[worst],mid=s.t0+(s.t1-s.t0)/2;
   if(!(mid>s.t0&&mid<s.t1))fail('tolerance below time resolution');
   segments.splice(worst,1,segment(s.t0,mid),segment(mid,s.t1));
  }
  const keys=segments.map((s,i)=>({id:'motion'+i,x:s.x0,y:s.y[0],mode:'linear'}));
  const end=segments.at(-1);keys.push({id:'motion'+segments.length,x:end.x1,y:end.y[3],mode:'linear'});
  for(let i=0;i<segments.length;i++){
   const s=segments[i],dx=s.x1-s.x0;
   if(monotonic&&s.y.some((y,j)=>j>0&&y<s.y[j-1]))fail('motion is not representable as monotonic curve');
   if(s.y.every(y=>y===s.y[0]))continue;
   keys[i].mode='bezier';keys[i].out=[s.x0+dx/3,s.y[1]];keys[i+1].in=[s.x1-dx/3,s.y[2]];
  }
  const curve=C.normalize({...base,keys}),errorBound=Math.max(...segments.map(s=>s.error));
  let measuredMaxError=0;
  for(let i=0;i<=AUDIT_STEPS;i++){
   const t=duration*i/AUDIT_STEPS;
   measuredMaxError=Math.max(measuredMaxError,Math.abs(C.evaluate(curve,toX(t))-primitive.sample(t).value));
  }
  if(measuredMaxError>errorBound||errorBound>tolerance)fail('measured approximation exceeds tolerance or bound');
  const periods=type==='breathing'?duration/settings.periodSeconds:0;
  return {curve,diagnostics:{errorBound,measuredMaxError,measuredSamples:AUDIT_STEPS+1,protectedSeconds:knots,loopDurationSeconds:type==='breathing'&&Math.abs(periods-Math.round(periods))<=1e-9?settings.periodSeconds:null}};
 }
 return {VERSION:1,convert,convertPrimitive};
});
