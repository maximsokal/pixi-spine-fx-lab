// MOTION-M01: pure absolute-time motion; no renderer, clock or mutable RNG.
(function(root,make){'use strict';const api=Object.freeze(make());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxMotion=api;})(globalThis,function(){
 'use strict';
 const VERSION=1,FPS=60,TAU=2*Math.PI;
 const fail=m=>{throw new TypeError('Invalid FX motion: '+m);};
 const ranges=Object.freeze({spring:{frequencyHz:[.1,20],dampingRatio:[0,4],initialDisplacement:[-10,10],initialVelocity:[-100,100]},bounce:{launchSpeed:[0,1000],gravity:[1,2000],restitution:[0,.95],maxBounces:[0,32]},pulse:{center:[-10,10],amplitude:[0,10],cycles:[1,20],phaseCycles:[0,1]}});
 function num(v,k,lo,hi){if(!Number.isFinite(v)||v<lo||v>hi)fail(k+' out of range');return v===0?0:v;}
 function integer(v,k,lo,hi){num(v,k,lo,hi);if(!Number.isSafeInteger(v))fail(k+' must be integer');return v;}
 function normalize(input){
  if(!input||typeof input!=='object'||(Object.getPrototypeOf(input)!==Object.prototype&&Object.getPrototypeOf(input)!==null))fail('plain settings object required');
  if(!Object.hasOwn(input,'type')||typeof input.type!=='string'||!Object.hasOwn(ranges,input.type))fail('type');
  const fields=ranges[input.type],keys=['schemaVersion','type','durationFrames',...Object.keys(fields)];
  if(Reflect.ownKeys(input).length!==keys.length||!keys.every(k=>Object.hasOwn(input,k)))fail('unknown or missing settings keys');
  if(input.schemaVersion!==VERSION)fail('schemaVersion');
  const c={schemaVersion:VERSION,type:input.type,durationFrames:integer(input.durationFrames,'durationFrames',1,3600)};
  for(const [k,[lo,hi]] of Object.entries(fields))c[k]=(['maxBounces','cycles'].includes(k)?integer:num)(input[k],k,lo,hi);
  if(c.phaseCycles===1)fail('phaseCycles must be less than 1');
  return Object.freeze(c);
 }
 const result=(value,velocity)=>({value:value===0?0:value,velocity:velocity===0?0:velocity});
 const wrap=x=>{const r=x%1;return r<0?r+1:r===0?0:r;};
 function springResponse(frequencyHz,dampingRatio,x,v){
  const w=TAU*frequencyHz,z=dampingRatio,a=z*w;
  const delta=w*Math.sqrt(Math.abs((1-z)*(1+z)));
  return function physical(t){
   if(t===0)return result(x,v);
   let C,S;
   if(z<1){const decay=Math.exp(-a*t);C=decay*Math.cos(delta*t);S=decay*Math.sin(delta*t)/delta;}
   else if(z===1){C=Math.exp(-a*t);S=C*t;}
   else{
    // Factor the decaying eigenmodes; never multiply cosh(large) by exp(-large).
    const slow=Math.exp((-w*w/(a+delta))*t),fast=Math.exp((-a-delta)*t);
    C=(slow+fast)/2;S=slow*(-Math.expm1(-2*delta*t))/(2*delta);
   }
   return result(x*C+(v+a*x)*S,v*C-(a*v+w*w*x)*S);
  };
 }
 function spring(c,duration){
  const physical=springResponse(c.frequencyHz,c.dampingRatio,c.initialDisplacement,c.initialVelocity);
  const end=physical(duration).value;
  return t=>t>=duration?result(end,0):physical(t);
 }
 function bounce(c,duration){
  const flights=[];let v=c.launchSpeed,start=0;
  for(let i=0;i<=c.maxBounces&&v>0;i++){
   const length=2*v/c.gravity,end=start+length;
   if(end>duration)fail('durationFrames shorter than natural bounce schedule');
   if(end===start)break; // a flight too small to advance the representable clock
   flights.push({start,end,length,v});start=end;v*=c.restitution;
  }
  return t=>{
   const f=flights.find(f=>t<f.end);
   if(!f)return result(0,0);
   const age=t-f.start;
   // Factored height avoids subtracting nearly equal large terms at contact.
   return result(Math.max(0,.5*c.gravity*age*(f.length-age)),f.v-c.gravity*age);
  };
 }
 function pulse(c,duration){
  const frequency=c.cycles/duration;
  return t=>{
   let phase=t%duration;
   // Canonical authored cycle seams, consistent with the existing 1 ns clock convention.
   if(phase<=1e-9||duration-phase<=1e-9)phase=0;
   const angle=TAU*wrap(c.phaseCycles+c.cycles*(phase/duration));
   return result(c.center+c.amplitude*Math.cos(angle),-TAU*frequency*c.amplitude*Math.sin(angle));
  };
 }
 function compile(input){
  const settings=normalize(input),duration=settings.durationFrames/FPS;
  const evaluate=({spring,bounce,pulse})[settings.type](settings,duration);
  return Object.freeze({settings,sample(seconds){return evaluate(num(seconds,'seconds',0,Number.MAX_VALUE));}});
 }
 function phaseOffset(index,count,offsetCycles=0){integer(count,'count',1,Number.MAX_SAFE_INTEGER);integer(index,'index',0,count-1);num(offsetCycles,'offsetCycles',-Number.MAX_VALUE,Number.MAX_VALUE);return wrap(index/count+wrap(offsetCycles));}
 function squashStretch(scale,preserveArea=true){num(scale,'scale',.1,10);if(typeof preserveArea!=='boolean')fail('preserveArea');return {x:preserveArea?1/scale:1,y:scale};}
 // MOTION-M06: analytic primitives. Pure functions of absolute time; no clock, accumulator or mutable RNG.
 function exact(o,keys){if(!o||typeof o!=='object'||(Object.getPrototypeOf(o)!==Object.prototype&&Object.getPrototypeOf(o)!==null)||Reflect.ownKeys(o).length!==keys.length||!keys.every(k=>Object.hasOwn(o,k)))fail('explicit settings required');}
 const result3=(value,velocity,phase)=>({value:value===0?0:value,velocity:velocity===0?0:velocity,phase});
 function springFromPhysics(input){
  exact(input,['stiffness','damping','mass']);
  const k=num(input.stiffness,'stiffness',1e-6,1e12),c=num(input.damping,'damping',0,1e12),m=num(input.mass,'mass',1e-6,1e6);
  return Object.freeze({frequencyHz:Math.sqrt(k/m)/TAU,dampingRatio:c/(2*Math.sqrt(k*m))});
 }
 function settlingSeconds(input){
  exact(input,['frequencyHz','dampingRatio','epsilon','horizonSeconds']);
  const f=num(input.frequencyHz,'frequencyHz',.1,20),z=num(input.dampingRatio,'dampingRatio',0,4),e=num(input.epsilon,'epsilon',1e-12,1-1e-12),h=num(input.horizonSeconds,'horizonSeconds',1e-9,3600);
  const w=TAU*f,rate=z===0?0:z<1?z*w:z===1?w:w*(z-Math.sqrt(z*z-1));
  return rate===0?h:Math.min(h,Math.log(1/e)/rate);
 }
 function elastic(input){
  exact(input,['durationSeconds','cycles','restitution','overshoot']);
  const duration=num(input.durationSeconds,'durationSeconds',0,3600),cycles=num(input.cycles,'cycles',.25,100),restitution=num(input.restitution,'restitution',.001,1),overshoot=num(input.overshoot,'overshoot',0,2);
  const attenuation=restitution===1?0:-Math.log(restitution)*cycles,angle=TAU*cycles,offset=1-overshoot;
  function at(t){
   if(duration===0)return t<=0?result3(0,0,0):result3(1,0,1);
   const u=Math.min(1,t/duration),s=1-u,decay=Math.exp(-attenuation*u),osc=offset+overshoot*Math.cos(angle*u),h=decay*osc;
   const slope=2*s*h-s*s*decay*(-attenuation*osc-overshoot*angle*Math.sin(angle*u));
   return result3(1-s*s*h,slope/duration,u);
  }
  return Object.freeze({durationSeconds:duration,attenuation,sample(t){return at(num(t,'seconds',0,Number.MAX_VALUE));}});
 }
 function followThrough(input){
  exact(input,['durationSeconds','frequencyHz','dampingRatio','amplitude','initialVelocity','fadeFraction']);
  const duration=num(input.durationSeconds,'durationSeconds',0,3600),frequencyHz=num(input.frequencyHz,'frequencyHz',.1,20),dampingRatio=num(input.dampingRatio,'dampingRatio',0,4),amplitude=num(input.amplitude,'amplitude',-10,10),initialVelocity=num(input.initialVelocity,'initialVelocity',-100,100),fadeFraction=num(input.fadeFraction,'fadeFraction',0,1);
  const physical=springResponse(frequencyHz,dampingRatio,amplitude,initialVelocity),start=1-fadeFraction;
  function at(t){
   if(duration===0)return result3(0,0,0);
   const u=Math.min(1,t/duration),q=physical(u*duration);
   if(fadeFraction===0||u<=start)return result3(q.value,q.velocity,u);
   const v=(u-start)/fadeFraction,fade=(1-v)*(1-v)*(1+2*v),dfade=-6*v*(1-v)/(fadeFraction*duration);
   return result3(q.value*fade,q.velocity*fade+q.value*dfade,u);
  }
  return Object.freeze({durationSeconds:duration,sample(t){return at(num(t,'seconds',0,Number.MAX_VALUE));}});
 }
 function hashUnit(seed,key){
  integer(seed,'seed',-2147483648,2147483647);
  if(typeof key!=='string'||!key)fail('key must be a nonempty string');
  const s=seed+':'+key;let h=2166136261;
  for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);
  h=(h+0x6d2b79f5)>>>0;
  let n=Math.imul(h^h>>>15,1|h);
  n^=n+Math.imul(n^n>>>7,61|n);
  return ((n^n>>>14)>>>0)/4294967296;
 }
 function cascade(input){
  exact(input,['count','lagSeconds','jitterSeconds','seed']);
  const count=integer(input.count,'count',1,64),lagSeconds=num(input.lagSeconds,'lagSeconds',0,10),jitterSeconds=num(input.jitterSeconds,'jitterSeconds',0,10),seed=integer(input.seed,'seed',-2147483648,2147483647);
  const delays=Object.freeze(Array.from({length:count},(_,i)=>lagSeconds*i+jitterSeconds*hashUnit(seed,'cascade:'+i)));
  return Object.freeze({count,delays,delay(i){return delays[integer(i,'index',0,count-1)];},phase(i,periodSeconds){const d=delays[integer(i,'index',0,count-1)];return wrap(d/num(periodSeconds,'periodSeconds',1e-6,3600));}});
 }
 function anticipation(input){
  exact(input,['durationSeconds','anticipationSeconds','amplitude']);
  const duration=num(input.durationSeconds,'durationSeconds',0,3600),hold=num(input.anticipationSeconds,'anticipationSeconds',0,duration),amplitude=num(input.amplitude,'amplitude',0,10);
  if(hold>=duration&&duration>0)fail('anticipationSeconds must be less than durationSeconds');
  const smooth=u=>u*u*(3-2*u),slope=u=>6*u*(1-u);
  function at(t){
   if(duration===0)return t<=0?result3(0,0,0):result3(1,0,1);
   const u=Math.min(1,t/duration);
   if(hold===0)return result3(smooth(u),slope(u)/duration,u);
   if(t<=hold){const q=t/hold;return result3(-amplitude*smooth(q),-amplitude*slope(q)/hold,u);}
   const q=(Math.min(t,duration)-hold)/(duration-hold);
   return result3(-amplitude+(1+amplitude)*smooth(q),(1+amplitude)*slope(q)/(duration-hold),u);
  }
  return Object.freeze({durationSeconds:duration,sample(t){return at(num(t,'seconds',0,Number.MAX_VALUE));}});
 }
 function breathing(input){
  exact(input,['periodSeconds','center','amplitude','phaseCycles']);
  const periodSeconds=num(input.periodSeconds,'periodSeconds',1e-6,3600),center=num(input.center,'center',-10,10),amplitude=num(input.amplitude,'amplitude',0,10),phaseCycles=num(input.phaseCycles,'phaseCycles',0,1);
  if(phaseCycles===1)fail('phaseCycles must be less than 1');
  const w=TAU/periodSeconds;
  function at(t){
   const phase=wrap((t%periodSeconds)/periodSeconds+phaseCycles),angle=TAU*phase;
   return result3(center+amplitude*Math.cos(angle),-amplitude*w*Math.sin(angle),phase);
  }
  return Object.freeze({periodSeconds,sample(t){return at(num(t,'seconds',0,Number.MAX_VALUE));}});
 }
 function loopPhase(seconds,periodSeconds,phaseCycles=0){
  const t=num(seconds,'seconds',-Number.MAX_VALUE,Number.MAX_VALUE),p=num(periodSeconds,'periodSeconds',1e-6,3600),o=num(phaseCycles,'phaseCycles',-1e9,1e9);
  // Reduce the period first: t/p overflows for huge finite t, while t%p stays bounded.
  const phase=wrap((t%p)/p+o);
  // Canonical seam: the authored end of a loop is the same sample as its start.
  return phase<=1e-9||1-phase<=1e-9?0:phase;
 }
 return {VERSION,normalize,compile,phaseOffset,squashStretch,springFromPhysics,settlingSeconds,elastic,followThrough,cascade,anticipation,breathing,loopPhase,hashUnit};
});
