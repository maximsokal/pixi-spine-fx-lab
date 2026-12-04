'use strict';
// MOTION-M09 acceptance: strict preset, seeded cascade, primitive adapters, loop phase and controls.
const {test}=require('node:test'),A=require('node:assert/strict');
const M=require('../assets/template/src/motion-core.js');
const H=require('../assets/motion-lab/src/motion-lab-core.js');
const near=(a,b,e=1e-9)=>A.ok(Math.abs(a-b)<=e,`${a} != ${b} (tol ${e})`);
const clone=v=>JSON.parse(JSON.stringify(v));
function withPaths(base,paths){let p=clone(base);for(const [k,v] of Object.entries(paths))p=H.set(p,k,v);return p;}
const make=(paths={})=>H.compile(withPaths(H.DEFAULTS,paths));

test('defaults roundtrip strictly and compile to an immutable plan',()=>{
 const d=clone(H.DEFAULTS),p=H.compile(d);
 A.equal(H.VERSION,1);A.equal(H.FPS,60);A.deepEqual(H.normalize(clone(H.DEFAULTS)),H.DEFAULTS);
 A.deepEqual(p.settings,d);A.ok(Object.isFrozen(p.settings)&&Object.isFrozen(p.settings.spring)&&Object.isFrozen(p.meta)&&Object.isFrozen(p.meta.delays));
 const before=p.sample(.5);d.spring.frequencyHz=9;A.deepEqual(p.sample(.5),before);
 for(const mutate of [
  v=>v.schemaVersion=2,v=>v.mode='bounce',v=>v.elements=0,v=>v.elements=9,v=>v.elements=1.5,v=>v.durationFrames=0,v=>v.durationFrames=3601,
  v=>v.seed=2**31,v=>v.type='pulse',v=>v.cascade.lagSeconds=-1,v=>v.loop.phaseCycles=1,v=>v.spring.frequencyHz=0,v=>v.spring.dampingRatio=5,
  v=>v.elastic.restitution=1,v=>v.elastic.attenuation=0,v=>v.breathing.phaseCycles=1,v=>v.anticipation.anticipationSeconds=1,
  v=>v.anticipation.durationSeconds=0,v=>v.extra=1,v=>{delete v.spring.mass;},v=>v.spring.extra=1
 ]){const x=clone(d);mutate(x);A.throws(()=>H.compile(x));}
 for(const t of [-1,NaN,Infinity,'1'])A.throws(()=>p.sample(t));
});

test('cascade delays are exactly lag*i plus seeded jitter, never fixed delays',()=>{
 const paths={'cascade.lagSeconds':.1,'cascade.jitterSeconds':.3,'seed':42,'elements':4},p=make(paths),c=M.cascade({count:4,lagSeconds:.1,jitterSeconds:.3,seed:42});
 A.deepEqual(p.meta.delays,c.delays);
 for(let i=0;i<4;i++)near(p.meta.delays[i],.1*i+.3*M.hashUnit(42,'cascade:'+i));
 A.notDeepEqual(make({...paths,seed:43}).meta.delays,p.meta.delays);
 const exact=make({...paths,'cascade.jitterSeconds':0}).meta.delays;
 [0,.1,.2,.3].forEach((v,i)=>near(exact[i],v));
 A.deepEqual(make(paths).meta.delays,p.meta.delays);
});

test('every approved primitive samples deterministically and finitely',()=>{
 for(const type of H.TYPES){
  const p=make({type}),q=make({type});
  for(const t of [0,.1,.5,1,2,10,Number.MAX_VALUE]){
   const a=p.sample(t),b=q.sample(t);A.deepEqual(a,b);A.ok(Number.isFinite(a.phase));
   for(const e of a.elements){A.ok(Number.isFinite(e.value)&&Number.isFinite(e.velocity));A.ok(e.phase>=0&&e.phase<=1);}
  }
  const x=p.sample(.7);p.sample(2);p.sample(0);A.deepEqual(p.sample(.7),x);
 }
});

test('spring physics source equals frequency source from springFromPhysics',()=>{
 const phys=M.springFromPhysics({stiffness:100,damping:10,mass:1});
 const a=make({'spring.source':'physics'}),b=make({'spring.source':'frequency','spring.frequencyHz':phys.frequencyHz,'spring.dampingRatio':phys.dampingRatio});
 for(const t of [0,.05,.2,.6,1.5])for(let i=0;i<a.meta.elementCount;i++){near(a.sample(t).elements[i].value,b.sample(t).elements[i].value,1e-12);near(a.sample(t).elements[i].velocity,b.sample(t).elements[i].velocity,1e-12);}
 const stiff=make({'spring.source':'physics','spring.stiffness':400});
 A.notEqual(stiff.sample(.2).elements[0].value,a.sample(.2).elements[0].value);
});

test('elastic attenuation is an exact artist control over the shared ease',()=>{
 const p=make({type:'elastic','elastic.restitution':.5,'elastic.attenuation':3});
 near(p.meta.elasticCycles,3/-Math.log(.5));
 near(M.elastic({durationSeconds:1,cycles:p.meta.elasticCycles,restitution:.5,overshoot:1}).attenuation,3);
 const slow=make({type:'elastic','elastic.restitution':.5,'elastic.attenuation':1});
 A.ok(slow.meta.elasticCycles<p.meta.elasticCycles);
 A.throws(()=>make({type:'elastic','elastic.restitution':1,'elastic.attenuation':1}));
 A.throws(()=>make({type:'elastic','elastic.restitution':.999,'elastic.attenuation':100}));
});

test('follow-through drag scales per-element amplitude and cascade offsets onset',()=>{
 const p=make({type:'followThrough','followThrough.drag':.5,'followThrough.amplitude':2,'followThrough.durationSeconds':2,'cascade.lagSeconds':0,'cascade.jitterSeconds':0,'elements':3});
 const t=.7,s=p.sample(t).elements;
 near(s[1].value,s[0].value*.5);near(s[2].value,s[0].value*.25);
 const lagged=make({type:'followThrough','followThrough.drag':1,'followThrough.amplitude':2,'followThrough.durationSeconds':2,'cascade.lagSeconds':.1,'cascade.jitterSeconds':0,'elements':3});
 A.equal(lagged.sample(.05).elements[1].value,0);A.equal(lagged.sample(.05).elements[1].velocity,0);
 A.notEqual(lagged.sample(.15).elements[1].value,0);
});

test('loop mode wraps the plan and phase control shifts it without a seam',()=>{
 const p=make({mode:'loop','loop.periodSeconds':1,'loop.phaseCycles':0,type:'breathing','breathing.periodSeconds':.25});
 for(const t of [1,2,10])for(const [i,e] of p.sample(t).elements.entries())near(e.value,p.sample(0).elements[i].value,1e-12);
 const seam=p.sample(1-1e-12);near(seam.elements[0].value,p.sample(0).elements[0].value,1e-9);
 const shifted=make({mode:'loop','loop.periodSeconds':1,'loop.phaseCycles':.25,type:'breathing','breathing.periodSeconds':.25});
 near(shifted.sample(0).phase,.25);near(shifted.sample(0).elements[0].value,p.sample(.25).elements[0].value);
 A.equal(p.sample(.25).phase,.25);
});

test('absolute-time sampling is independent of call order and of 30/60/120 Hz stepping',()=>{
 const p=make({type:'elastic','cascade.jitterSeconds':.2});
 const times=Array.from({length:61},(_,i)=>i/60),ref=times.map(t=>p.sample(t));
 for(let i=60;i>=0;i--)A.deepEqual(p.sample(times[i]),ref[i]);
 for(const t of times)for(const step of [30,120]){const k=Math.round(t*step);if(Math.abs(k/step-t)>1e-12)continue;const q=p.sample(k/step);near(q.elements[0].value,ref[times.indexOf(t)].elements[0].value,1e-9);}
});

test('artist controls cover the approved subset and edit exactly one path',()=>{
 const paths=new Set();
 for(const type of H.TYPES)for(const source of type==='spring'?['frequency','physics']:[null]){const groups=H.controlsFor(withPaths(H.DEFAULTS,{type,...(source?{'spring.source':source}:{})}));for(const g of groups)for(const f of g.fields)paths.add(f.path);}
 for(const p of ['spring.stiffness','spring.damping','spring.frequencyHz','spring.initialDisplacement','elastic.restitution','elastic.overshoot','elastic.attenuation','elastic.durationSeconds','cascade.lagSeconds','followThrough.drag','followThrough.frequencyHz','anticipation.anticipationSeconds','anticipation.amplitude','breathing.periodSeconds','breathing.amplitude','loop.phaseCycles','mode'])A.ok(paths.has(p),'missing control '+p);
 const before=clone(H.DEFAULTS),after=H.edit(H.DEFAULTS,'spring.frequencyHz',2);
 A.equal(after.spring.frequencyHz,2);for(const k of ['dampingRatio','initialDisplacement','source'])A.equal(after.spring[k],before.spring[k]);
 A.equal(after.elements,before.elements);A.throws(()=>H.edit(H.DEFAULTS,'spring.frequencyHz',21));
 A.equal(H.get(after,'spring.frequencyHz'),2);
 const physics=H.controlsFor(withPaths(H.DEFAULTS,{'spring.source':'physics'}));
 A.ok(physics.find(g=>g.name==='spring').fields.some(f=>f.path==='spring.stiffness'));
 A.ok(!physics.find(g=>g.name==='spring').fields.some(f=>f.path==='spring.frequencyHz'));
});

test('standalone browser global matches CommonJS without DOM dependencies',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),ctx=vm.createContext({});
 for(const n of ['motion-core.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/template/src',n),'utf8'),ctx);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/motion-lab/src/motion-lab-core.js'),'utf8'),ctx);
 const preset=withPaths(H.DEFAULTS,{type:'breathing'}),actual=vm.runInContext('JSON.stringify(FxMotionLab.compile('+JSON.stringify(preset)+').sample(.5))',ctx);
 A.deepEqual(JSON.parse(actual),H.compile(preset).sample(.5));
});
