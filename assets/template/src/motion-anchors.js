// MOTION-M14: hybrid pose-to-pose timing anchors for smoke, fire, water, tentacles and ribbons.
// Named pose keys carry a time, a value and an outgoing easing style; segments mix holds, cubic
// eases and the shared FxMotion primitives. Pure closed-form sampling; no renderer, clock or
// mutable RNG. Curve conversion uses the universal FxCurves v1 contract where exactly supported.
(function(root,make){'use strict';const api=Object.freeze(make(root.FxMotion||(typeof require==='function'?require('./motion-core.js'):null),root.FxCurves||(typeof require==='function'?require('./curve-core.js'):null)));if(typeof module==='object'&&module.exports)module.exports=api;else root.FxMotionAnchors=api;})(globalThis,function(M,C){
 'use strict';
 if(!M||M.VERSION!==1)throw Error('Motion anchors requires FxMotion v1');
 const VERSION=1,MAX_ANCHORS=64;
 const fail=m=>{throw new TypeError('Invalid motion anchors: '+m);};
 const plain=v=>v!==null&&typeof v==='object'&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
 function exact(o,keys,partial,where){
  if(!plain(o))fail(where+' must be a plain object');
  for(const k of Reflect.ownKeys(o)){if(typeof k!=='string'||!keys.includes(k))fail(where+' has unknown key '+String(k));}
  if(!partial)for(const k of keys)if(!Object.hasOwn(o,k))fail(where+' is missing '+k);
 }
 function num(v,k,lo,hi){if(typeof v!=='number'||!Number.isFinite(v)||v<lo||v>hi)fail(k+' out of range');return v===0?0:v;}
 const EASINGS=Object.freeze(['hold','linear','easeIn','easeOut','easeInOut','anticipate','overshoot','settle']);
 // Cubic eases use the standard CSS control points, the same shapes as the FxCurves presets.
 const CUBIC=Object.freeze({easeIn:Object.freeze([.42,0,1,1]),easeOut:Object.freeze([0,0,.58,1]),easeInOut:Object.freeze([.42,0,.58,1])});
 function cubic(x1,y1,x2,y2){
  const cx=3*x1,bx=3*(x2-x1)-cx,ax=1-cx-bx,cy=3*y1,by=3*(y2-y1)-cy,ay=1-cy-by;
  const X=t=>((ax*t+bx)*t+cx)*t,Y=t=>((ay*t+by)*t+cy)*t,DX=t=>(3*ax*t+2*bx)*t+cx,DY=t=>(3*ay*t+2*by)*t+cy;
  return u=>{
   // The three CSS cubics all start at rest; keep the pose value exact at the anchor.
   if(u<=0)return {value:0,velocity:0};
   // Fixed 36-step inversion on x(t), the same convention as FxCurves.evaluate.
   let lo=0,hi=1;
   for(let i=0;i<36;i++){const mid=(lo+hi)/2;if(X(mid)<u)lo=mid;else hi=mid;}
   const t=(lo+hi)/2,d=DX(t);
   return {value:Y(t),velocity:d===0?0:DY(t)/d};
  };
 }
 // Primitive-backed eases sample the shared motion primitives over one normalized second.
 const ANTICIPATE=M.anticipation({durationSeconds:1,anticipationSeconds:.35,amplitude:.3});
 const OVERSHOOT=M.elastic({durationSeconds:1,cycles:2,restitution:.45,overshoot:.9});
 const SETTLE=M.followThrough({durationSeconds:1,frequencyHz:2.2,dampingRatio:.55,amplitude:1,initialVelocity:0,fadeFraction:1});
 const EASE=Object.freeze({
  hold:()=>({value:0,velocity:0}),
  linear:u=>({value:u,velocity:1}),
  easeIn:cubic(...CUBIC.easeIn),
  easeOut:cubic(...CUBIC.easeOut),
  easeInOut:cubic(...CUBIC.easeInOut),
  anticipate:u=>{const q=ANTICIPATE.sample(u);return {value:q.value,velocity:q.velocity};},
  overshoot:u=>{const q=OVERSHOOT.sample(u);return {value:q.value,velocity:q.velocity};},
  // The damped settle is the complement of a terminal-fading follow-through: 1 at the end, 0 at the start.
  settle:u=>{const q=SETTLE.sample(u);return {value:1-q.value,velocity:-q.velocity};}
 });
 function ease(name,u){
  if(typeof name!=='string'||!EASINGS.includes(name))fail('unknown easing');
  num(u,'easing position',0,1);
  // A hold never advances; every other easing completes exactly at u = 1, at rest.
  if(u>=1)return {value:name==='hold'?0:1,velocity:0};
  return EASE[name](u);
 }
 // Authored pose tables. Each entry is [name, time seconds, value, outgoing easing].
 const sets={
  smoke:{durationSeconds:3,anchors:[['rest',0,0,'easeIn'],['billow',.8,.85,'settle'],['drift',1.9,.62,'easeInOut'],['fade',3,0,'hold']]},
  fire:{durationSeconds:.8,anchors:[['ignite',0,0,'easeOut'],['flare',.14,1.1,'overshoot'],['flicker',.32,.55,'anticipate'],['ember',.58,.72,'settle'],['out',.8,.05,'hold']]},
  water:{durationSeconds:2.4,anchors:[['still',0,.15,'easeInOut'],['swell',.55,.9,'anticipate'],['crest',1.05,1,'settle'],['trough',1.75,.3,'easeInOut'],['calm',2.4,.15,'hold']]},
  tentacles:{durationSeconds:1.2,anchors:[['coil',0,-.35,'anticipate'],['lash',.42,1,'overshoot'],['recoil',.78,.15,'settle'],['rest',1.2,0,'hold']]},
  ribbons:{durationSeconds:1.6,anchors:[['lead',0,0,'easeIn'],['trail',.45,.7,'linear'],['wave',.95,.35,'settle'],['settle',1.6,0,'hold']]}
 };
 const CATEGORIES=Object.freeze(Object.keys(sets));
 const CATEGORY_NAMES=Object.freeze([...CATEGORIES,'custom']);
 function normalize(input){
  exact(input,['schemaVersion','category','durationSeconds','anchors'],false,'anchor set');
  if(input.schemaVersion!==VERSION)fail('schemaVersion');
  if(typeof input.category!=='string'||!CATEGORY_NAMES.includes(input.category))fail('category');
  const durationSeconds=num(input.durationSeconds,'durationSeconds',.001,3600);
  if(!Array.isArray(input.anchors)||input.anchors.length<1||input.anchors.length>MAX_ANCHORS)fail('anchors must be an array of 1-64 poses');
  const names=new Set();let previous=-Infinity;
  const anchors=Object.freeze(Array.from(input.anchors,(a,i)=>{
   exact(a,['name','time','value','easing'],false,'anchor '+i);
   if(typeof a.name!=='string'||!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(a.name)||names.has(a.name))fail('distinct stable anchor name');
   names.add(a.name);
   const time=num(a.time,'anchor '+a.name+' time',0,durationSeconds);
   if(!(time>previous))fail('anchor times must strictly increase');
   previous=time;
   const value=num(a.value,'anchor '+a.name+' value',-10,10);
   if(typeof a.easing!=='string'||!EASINGS.includes(a.easing))fail('anchor '+a.name+' easing');
   return Object.freeze({name:a.name,time,value,easing:a.easing});
  }));
  return Object.freeze({schemaVersion:VERSION,category:input.category,durationSeconds,anchors});
 }
 const ANCHOR_SETS=Object.freeze(Object.fromEntries(CATEGORIES.map(c=>[c,normalize({schemaVersion:VERSION,category:c,durationSeconds:sets[c].durationSeconds,anchors:sets[c].anchors.map(([name,time,value,easing])=>({name,time,value,easing}))})])));
 function anchorSet(category){
  if(typeof category!=='string'||!CATEGORIES.includes(category))fail('unknown category');
  return ANCHOR_SETS[category];
 }
 function compile(input){
  const descriptor=typeof input==='string'?anchorSet(input):normalize(input);
  const {anchors,durationSeconds}=descriptor;
  function at(t){
   if(t<=anchors[0].time)return {value:anchors[0].value,velocity:0,pose:anchors[0].name,easing:null};
   const last=anchors[anchors.length-1];
   if(t>=last.time)return {value:last.value,velocity:0,pose:last.name,easing:null};
   let lo=0,hi=anchors.length-1;
   while(hi-lo>1){const mid=(lo+hi)>>1;if(anchors[mid].time<=t)lo=mid;else hi=mid;}
   const a=anchors[lo],b=anchors[lo+1],h=b.time-a.time,p=ease(a.easing,(t-a.time)/h);
   return {value:a.value+(b.value-a.value)*p.value,velocity:(b.value-a.value)*p.velocity/h,pose:a.name,easing:a.easing};
  }
  return Object.freeze({descriptor,durationSeconds,sample(seconds){const t=num(seconds,'seconds',0,Number.MAX_VALUE);return {seconds:t,...at(t)};}});
 }
 const OPTION_FIELDS=Object.freeze(['parameterKey','domain','inputUnit','valueUnit','valueRange','defaultValue','monotonic','clamp']);
 function toCurve(input,options){
  if(!C||C.VERSION!==1)fail('requires FxCurves v1');
  const descriptor=typeof input==='string'?anchorSet(input):normalize(input);
  const {anchors,durationSeconds}=descriptor;
  if(anchors.length<2)fail('curve conversion needs at least two anchors');
  if(anchors[0].time!==0||anchors[anchors.length-1].time!==durationSeconds)fail('curve conversion needs anchors covering the full duration');
  const o=options===undefined?{}:options;
  exact(o,OPTION_FIELDS,true,'curve options');
  const inputUnit=o.inputUnit===undefined?'seconds':o.inputUnit;
  if(!['seconds','normalized-duration'].includes(inputUnit))fail('inputUnit');
  const parameterKey=o.parameterKey===undefined?'motion':o.parameterKey;
  if(parameterKey==='transitionProgress')fail('motion cannot be implicitly rebound to transition progress');
  const monotonic=o.monotonic===undefined?false:o.monotonic;
  if(typeof monotonic!=='boolean')fail('monotonic must be boolean');
  if(monotonic)for(let i=1;i<anchors.length;i++)if(anchors[i].value<anchors[i-1].value)fail('anchors are not monotonic');
  const values=anchors.map(a=>a.value),lo=Math.min(...values),hi=Math.max(...values);
  const valueRange=o.valueRange===undefined?(lo===hi?[lo-1,hi+1]:[lo,hi]):o.valueRange;
  const toX=t=>inputUnit==='seconds'?t:t/durationSeconds;
  const keys=anchors.map(a=>({id:a.name,x:toX(a.time),y:a.value,mode:'linear'}));
  for(let i=0;i<anchors.length-1;i++){
   const a=anchors[i],b=anchors[i+1],h=b.time-a.time,dy=b.value-a.value;
   if(a.easing==='hold')keys[i].mode='stepped';
   else if(a.easing==='linear')keys[i].mode='linear';
   else{
    const q=CUBIC[a.easing];
    if(!q)fail('easing '+a.easing+' is not exactly representable as a curve');
    keys[i].mode='bezier';
    keys[i].out=[toX(a.time+h*q[0]),a.value+dy*q[1]];
    keys[i+1].in=[toX(a.time+h*q[2]),a.value+dy*q[3]];
   }
  }
  return C.normalize({schemaVersion:1,parameterKey,domain:o.domain===undefined?'effectTime':o.domain,inputUnit,valueUnit:o.valueUnit===undefined?'normalized':o.valueUnit,inputRange:inputUnit==='seconds'?[0,durationSeconds]:[0,1],valueRange:[...valueRange],defaultValue:o.defaultValue===undefined?anchors[0].value:o.defaultValue,clamp:o.clamp===undefined?'hold':o.clamp,monotonic,keys});
 }
 function matchBezier(a,b){
  const dx=b.x-a.x,dy=b.y-a.y;
  if(dy===0){
   if(Math.abs(a.out[1]-a.y)<=1e-9&&Math.abs(b.in[1]-a.y)<=1e-9)return 'linear';
   fail('bezier segment '+a.id+' to '+b.id+' has varying handles on a constant segment');
  }
  const c1x=(a.out[0]-a.x)/dx,c1y=(a.out[1]-a.y)/dy,c2x=(b.in[0]-a.x)/dx,c2y=(b.in[1]-a.y)/dy;
  for(const [name,[x1,y1,x2,y2]] of Object.entries(CUBIC))
   if(Math.abs(c1x-x1)<=1e-9&&Math.abs(c1y-y1)<=1e-9&&Math.abs(c2x-x2)<=1e-9&&Math.abs(c2y-y2)<=1e-9)return name;
  fail('bezier segment '+a.id+' to '+b.id+' does not match a supported easing');
 }
 function fromCurve(curve){
  if(!C||C.VERSION!==1)fail('requires FxCurves v1');
  const c=C.normalize(curve);
  if(c.inputUnit!=='seconds')fail('fromCurve requires a seconds curve');
  if(c.clamp!=='hold')fail('fromCurve requires hold clamping; a default-clamped curve has no pose equivalent');
  const anchors=c.keys.map((k,i)=>{
   const next=c.keys[i+1];
   const easing=!next?'hold':k.mode==='stepped'?'hold':k.mode==='linear'?'linear':matchBezier(k,next);
   return {name:k.id,time:k.x,value:k.y,easing};
  });
  return normalize({schemaVersion:VERSION,category:'custom',durationSeconds:c.inputRange[1],anchors});
 }
 return {VERSION,CATEGORIES,EASINGS,ANCHOR_SETS,anchorSet,normalize,compile,ease,toCurve,fromCurve};
});
