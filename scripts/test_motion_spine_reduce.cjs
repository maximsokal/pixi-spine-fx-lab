'use strict';
// MOTION-M10 acceptance: spring/elastic signals reduced to Spine 4.2 timeline keys.
function run(read,A,T){
 const b='assets/template/',g={};
 for(const p of ['src/motion-core.js','src/curve-core.js','src/motion-curve.js','src/motion-spine-reduce.js'])new Function('globalThis',read(b+p))(g);
 const doc={createElement:()=>({style:{},getContext:()=>null}),createElementNS:()=>({style:{}})},win={};
 const P=new Function('navigator','document','window','self',read(b+'vendor/pixi-8.22.0.min.js')+'\nreturn PIXI;')({userAgent:'Chromium',platform:'Linux'},doc,win,win);win.PIXI=P;
 const Sp=new Function('PIXI','window','self','require',read(b+'vendor/spine-pixi-v8-4.2.120.min.js')+'\nreturn spine;')(P,win,win,n=>{if(n==='pixi.js')return P;throw Error(n);});
 const M=g.FxMotion,R=g.FxMotionSpineReduce,rig={skeleton:{spine:'4.2.43'},bones:[{name:'root'}],skins:[{name:'default'}]};
 const opts=(p={})=>({property:'rotate',tolerance:.002,keyBudget:64,protectedSeconds:[],...p});
 const elastic={type:'elastic',durationSeconds:.8,cycles:3.5,restitution:.35,overshoot:1.2};
 const spring={schemaVersion:1,type:'spring',durationFrames:72,frequencyHz:2,dampingRatio:.25,initialDisplacement:1,initialVelocity:0};
 const primitiveOf=input=>{
  if(input.type==='spring')return M.compile(input);
  const {type,...rest}=input;
  return type==='breathing'?M.breathing({periodSeconds:rest.periodSeconds,center:rest.center,amplitude:rest.amplitude,phaseCycles:rest.phaseCycles}):M[type](rest);
 };
 const cubic=(p0,p1,p2,p3,u)=>{const v=1-u;return v*v*v*p0+3*v*v*u*p1+3*v*u*u*p2+u*u*u*p3;};
 function evaluate(keys,t){
  if(t<=keys[0].time)return keys[0].value;
  if(t>=keys.at(-1).time)return keys.at(-1).value;
  let i=0;while(keys[i+1].time<=t)i++;
  const k=keys[i],next=keys[i+1];
  if(k.curve==='stepped')return k.value;
  if(!Array.isArray(k.curve))return k.value+(t-k.time)/(next.time-k.time)*(next.value-k.value);
  const [x1,y1,x2,y2]=k.curve;let lo=0,hi=1;
  for(let j=0;j<80;j++){const m=(lo+hi)/2;if(cubic(k.time,x1,x2,next.time,m)<t)lo=m;else hi=m;}
  return cubic(k.value,y1,y2,next.value,(lo+hi)/2);
 }
 function maxError(keys,duration,oracle,steps=4096){
  let error=0;for(let i=0;i<=steps;i++){const t=duration*i/steps;error=Math.max(error,Math.abs(evaluate(keys,t)-oracle(t)));}
  return error;
 }
 function extremaTimes(primitive,duration,n=8192){
  const out=[];let a=0,va=primitive.sample(0).velocity;
  for(let i=1;i<=n;i++){
   const b=duration*i/n,vb=primitive.sample(b).velocity;
   if(va===0&&a>0&&a<duration)out.push(a);
   else if(va*vb<0){let lo=a,hi=b,vlo=va;for(let k=0;k<80;k++){const m=(lo+hi)/2,vm=primitive.sample(m).velocity;if((vlo<0)!==(vm<0))hi=m;else{lo=m;vlo=vm;}}out.push((lo+hi)/2);}
   a=b;va=vb;
  }
  return out;
 }
 function assertExtrema(r,input,duration){
  const primitive=primitiveOf(input),times=extremaTimes(primitive,duration);
  A.ok(times.length>=4,`expected several extrema, got ${times.length}`);
  for(const t of times){
   const key=r.keys.find(k=>Math.abs(k.time-t)<1e-5);
   A.ok(key,`missing protected extremum key at ${t}`);
   A.ok(Math.abs(key.value-primitive.sample(t).value)<1e-6,`extremum ${t}: ${key.value} != ${primitive.sample(t).value}`);
  }
  A.ok(r.diagnostics.extrema.length>=times.length,`diagnostics extrema ${r.diagnostics.extrema.length} < ${times.length}`);
 }
 T('elastic signal reduces to Bezier Spine keys within tolerance with protected extrema',()=>{
  const r=R.reduce(elastic,opts()),primitive=primitiveOf(elastic);
  A.equal(r.diagnostics.mode,'bezier');A.equal(r.diagnostics.property,'rotate');
  A.ok(r.diagnostics.keyCount<=64);A.equal(r.diagnostics.keyCount,r.keys.length);
  A.ok(r.diagnostics.withinTolerance);A.ok(r.diagnostics.errorBound<=.002);A.ok(r.diagnostics.measuredMaxError<=.002);
  A.equal(r.diagnostics.fallbackReason,null);
  const error=maxError(r.keys,.8,t=>primitive.sample(t).value);
  A.ok(error<=.002,`resampled max error ${error} exceeds tolerance`);
  A.ok(Math.abs(error-r.diagnostics.measuredMaxError)<1e-6,`independent ${error} != reported ${r.diagnostics.measuredMaxError}`);
  assertExtrema(r,elastic,.8);
  A.equal(R.reduce(elastic,opts({property:'alpha'})).diagnostics.property,'alpha');
  A.deepEqual(R.reduce(elastic,opts()),r);
 });
 T('spring signal reduces through the shared spring response with protected extrema',()=>{
  const r=R.reduce(spring,opts()),primitive=primitiveOf(spring);
  A.equal(r.diagnostics.mode,'bezier');A.equal(r.diagnostics.durationSeconds,1.2);
  A.ok(r.diagnostics.withinTolerance);A.ok(r.diagnostics.measuredMaxError<=.002);
  const error=maxError(r.keys,1.2,t=>primitive.sample(t).value);
  A.ok(error<=.002,`resampled spring max error ${error}`);
  assertExtrema(r,spring,1.2);
 });
 T('keys parse as a Spine 4.2 rotate timeline and the runtime resamples within tolerance',()=>{
  for(const input of [elastic,spring]){
   const r=R.reduce(input,opts()),primitive=primitiveOf(input);
   const parsed=new Sp.SkeletonJson({}).readSkeletonData({...rig,animations:{motion:{bones:{root:{rotate:r.keys}}}}});
   const animation=parsed.findAnimation('motion'),skeleton=new Sp.Skeleton(parsed);
   A.ok(animation.timelines[0] instanceof Sp.RotateTimeline);
   let error=0;
   for(let i=0;i<=4096;i++){
    const t=r.diagnostics.durationSeconds*i/4096;
    animation.apply(skeleton,0,t,false,null,1,Sp.MixBlend.setup,Sp.MixDirection.mixIn);
    error=Math.max(error,Math.abs(skeleton.bones[0].rotation-primitive.sample(t).value));
   }
   A.ok(error<=.002,`runtime rotate error ${error} exceeds tolerance`);
  }
 });
 T('key budget is respected and pathological oscillation falls back to stepped keys',()=>{
  const input={type:'elastic',durationSeconds:10,cycles:100,restitution:1,overshoot:1};
  const r=R.reduce(input,opts({tolerance:1e-9,keyBudget:16,protectedSeconds:[.5]}));
  A.equal(r.diagnostics.mode,'stepped');A.equal(r.diagnostics.fallbackReason,'key-budget');
  A.equal(r.diagnostics.keyCount,16);A.ok(r.keys.length<=16);
  A.ok(r.keys.slice(0,-1).every(k=>k.curve==='stepped'));
  A.ok(r.keys.some(k=>Math.abs(k.time-.5)<1e-12),'protected time must survive the fallback');
  A.ok(r.diagnostics.measuredMaxError>1e-9);A.equal(r.diagnostics.withinTolerance,false);
  A.ok(Number.isFinite(r.diagnostics.errorBound));A.ok(r.diagnostics.errorBound>=r.diagnostics.measuredMaxError);
  const parsed=new Sp.SkeletonJson({}).readSkeletonData({...rig,animations:{motion:{bones:{root:{rotate:r.keys}}}}}),animation=parsed.findAnimation('motion'),skeleton=new Sp.Skeleton(parsed);
  let error=0;const primitive=primitiveOf(input);
  for(let i=0;i<=4096;i++){
   const t=10*i/4096;
   animation.apply(skeleton,0,t,false,null,1,Sp.MixBlend.setup,Sp.MixDirection.mixIn);
   error=Math.max(error,Math.abs(skeleton.bones[0].rotation-primitive.sample(t).value));
  }
  A.ok(Math.abs(error-r.diagnostics.measuredMaxError)<1e-3,`runtime stepped ${error} != reported ${r.diagnostics.measuredMaxError}`);
  const tight=R.reduce(elastic,opts({keyBudget:8}));
  A.ok(tight.keys.length<=8);
  const toleranceFallback=R.reduce({type:'elastic',durationSeconds:1,cycles:10,restitution:.5,overshoot:1},opts({tolerance:1e-9}));
  A.equal(toleranceFallback.diagnostics.mode,'stepped');A.equal(toleranceFallback.diagnostics.fallbackReason,'tolerance');
  A.ok(toleranceFallback.diagnostics.keyCount<=64);
 });
 T('protected seconds, determinism and no mutation of inputs or options',()=>{
  const o=opts({protectedSeconds:[.317]}),before=JSON.stringify([elastic,o]);
  const a=R.reduce(elastic,o),b=R.reduce(elastic,o);
  A.deepEqual(a,b);A.equal(JSON.stringify([elastic,o]),before);
  A.ok(a.keys.some(k=>Math.abs(k.time-.317)<1e-12));
 });
 T('primitive and option validation',()=>{
  for(const bad of [
   {type:'unknown',durationSeconds:1},
   {type:'elastic',durationSeconds:1,cycles:3,restitution:.5},
   {type:'elastic',durationSeconds:1,cycles:3,restitution:.5,overshoot:1,extra:1},
   {type:'elastic',durationSeconds:0,cycles:3,restitution:.5,overshoot:1},
   {schemaVersion:1,type:'spring',durationFrames:0,frequencyHz:1,dampingRatio:.3,initialDisplacement:1,initialVelocity:0},
  ])A.throws(()=>R.reduce(bad,opts()));
  for(const bad of [{property:'color'},{property:'translate'},{tolerance:0},{tolerance:NaN},{keyBudget:1},{keyBudget:65},{keyBudget:2.5},{protectedSeconds:[-1]},{protectedSeconds:[2]},{extra:1}])A.throws(()=>R.reduce(elastic,bad));
  A.throws(()=>R.reduce(elastic,opts({keyBudget:2,protectedSeconds:[.1,.2]})),/budget/);
 });
}
module.exports={run};
if(require.main===module){const fs=require('node:fs'),path=require('node:path');run(p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8'),require('node:assert/strict'),require('node:test').test);}
