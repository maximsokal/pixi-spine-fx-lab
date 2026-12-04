'use strict';
// MOTION-M06 acceptance: analytic primitives, determinism, frame independence and edges.
const {test}=require('node:test'),A=require('node:assert/strict');
const M=require('../assets/template/src/motion-core.js');
const near=(a,b,e=1e-9)=>A.ok(Math.abs(a-b)<=e,`${a} != ${b} (tol ${e})`);
const finite=r=>{A.ok(Number.isFinite(r.value),'value must be finite');A.ok(Number.isFinite(r.velocity),'velocity must be finite');A.ok(Number.isFinite(r.phase),'phase must be finite');};
const derivative=(s,t,h=1e-5)=>(s.sample(t+h).value-s.sample(t-h).value)/(2*h);

test('spring physics parameters match the canonical frequency and damping ratio',()=>{
 const a=M.springFromPhysics({stiffness:4*Math.PI*Math.PI,damping:0,mass:1});
 near(a.frequencyHz,1);A.equal(a.dampingRatio,0);A.ok(Object.isFrozen(a));
 const b=M.springFromPhysics({stiffness:100,damping:20,mass:1});
 near(b.frequencyHz,10/(2*Math.PI));near(b.dampingRatio,1);
 const c=M.springFromPhysics({stiffness:1e12,damping:1e12,mass:1e-6});
 A.ok(Number.isFinite(c.frequencyHz)&&Number.isFinite(c.dampingRatio));
 for(const bad of [{},{stiffness:1,damping:0},{stiffness:0,damping:0,mass:1},{stiffness:1,damping:-1,mass:1},{stiffness:1,damping:0,mass:0},{stiffness:NaN,damping:0,mass:1},{stiffness:1,damping:0,mass:1,extra:1}])A.throws(()=>M.springFromPhysics(bad));
});

test('settling duration uses the slowest decay rate and a finite horizon',()=>{
 const base={frequencyHz:1,dampingRatio:.5,epsilon:1e-3,horizonSeconds:60};
 const s=M.settlingSeconds(base);
 near(s,Math.log(1000)/(.5*2*Math.PI));
 A.equal(M.settlingSeconds({...base,dampingRatio:0}),60);
 A.equal(M.settlingSeconds({...base,horizonSeconds:1}),1);
 A.ok(M.settlingSeconds({...base,dampingRatio:2})>s);
 A.ok(M.settlingSeconds({...base,dampingRatio:1})<M.settlingSeconds({...base,dampingRatio:.1}));
 for(const z of [0,.5,1,2,4])for(const e of [1e-12,.5,1-1e-12])for(const h of [1e-9,3600])A.ok(Number.isFinite(M.settlingSeconds({frequencyHz:20,dampingRatio:z,epsilon:e,horizonSeconds:h})));
 A.throws(()=>M.settlingSeconds({...base,epsilon:0}));
 A.throws(()=>M.settlingSeconds({...base,horizonSeconds:0}));
});

test('elastic ease has exact endpoints, bounded overshoot and analytic velocity',()=>{
 const e=M.elastic({durationSeconds:2,cycles:3,restitution:.5,overshoot:1});
 const start=e.sample(0),end=e.sample(2);
 A.equal(start.value,0);A.equal(start.phase,0);A.ok(start.velocity>0);
 A.equal(end.value,1);A.equal(end.velocity,0);A.equal(end.phase,1);
 A.deepEqual(e.sample(7),end);
 let peak=-Infinity;for(let i=0;i<=4000;i++)peak=Math.max(peak,e.sample(2*i/4000).value);
 A.ok(peak>1.05);
 for(const t of [.05,.3,.7,1.1,1.6,1.95])near(derivative(e,t),e.sample(t).velocity,2e-6);
 const mono=M.elastic({durationSeconds:2,cycles:3,restitution:.5,overshoot:0});let prev=-Infinity;
 for(let i=0;i<=2000;i++){const v=mono.sample(2*i/2000).value;A.ok(v>=prev-1e-12);prev=v;}
 A.equal(M.elastic({durationSeconds:1,cycles:2,restitution:1,overshoot:0}).attenuation,0);
 near(M.elastic({durationSeconds:1,cycles:2,restitution:.5,overshoot:0}).attenuation,-Math.log(.5)*2);
 A.deepEqual(e.sample(.4),e.sample(.4));
});

test('follow-through is a damped spring with an exact terminal rest',()=>{
 const f=M.followThrough({durationSeconds:2,frequencyHz:2,dampingRatio:.3,amplitude:1,initialVelocity:0,fadeFraction:.5});
 A.equal(f.sample(0).value,1);A.equal(f.sample(0).velocity,0);
 A.equal(f.sample(2).value,0);A.equal(f.sample(2).velocity,0);A.equal(f.sample(2).phase,1);
 const raw=M.compile({schemaVersion:1,type:'spring',durationFrames:120,frequencyHz:2,dampingRatio:.3,initialDisplacement:1,initialVelocity:0});
 for(const t of [.1,.4,.9,1]){near(f.sample(t).value,raw.sample(t).value);near(f.sample(t).velocity,raw.sample(t).velocity);}
 for(const t of [1.1,1.4,1.7,1.95])near(derivative(f,t),f.sample(t).velocity,2e-6);
 const noFade=M.followThrough({durationSeconds:2,frequencyHz:2,dampingRatio:.3,amplitude:1,initialVelocity:0,fadeFraction:0});
 near(noFade.sample(2).value,raw.sample(2).value);
 finite(f.sample(Number.MAX_VALUE));
});

test('anticipation dips before release and ends at the target',()=>{
 const a=M.anticipation({durationSeconds:1,anticipationSeconds:.25,amplitude:.4});
 A.equal(a.sample(0).value,0);A.equal(a.sample(0).velocity,0);
 near(a.sample(.25).value,-.4);near(a.sample(.25).velocity,0);
 A.equal(a.sample(1).velocity,0);near(a.sample(1).value,1);
 A.deepEqual(a.sample(5),a.sample(1));
 const z=M.anticipation({durationSeconds:1,anticipationSeconds:0,amplitude:1});
 near(z.sample(.5).value,.5);near(z.sample(.5).velocity,1.5);
 for(const t of [.1,.24,.26,.6,.9])near(derivative(a,t),a.sample(t).velocity,2e-6);
 A.deepEqual(M.anticipation({durationSeconds:0,anticipationSeconds:0,amplitude:1}).sample(0),{value:0,velocity:0,phase:0});
 A.throws(()=>M.anticipation({durationSeconds:1,anticipationSeconds:1,amplitude:.4}));
});

test('breathing is a seamless periodic pulse with canonical phase',()=>{
 const b=M.breathing({periodSeconds:2,center:1,amplitude:.5,phaseCycles:0});
 A.deepEqual(b.sample(0),{value:1.5,velocity:0,phase:0});
 near(b.sample(.5).value,1);near(b.sample(.5).velocity,-Math.PI/2);
 near(b.sample(1).value,.5);near(b.sample(1).velocity,0);
 for(const n of [2,4,100])A.deepEqual(b.sample(n),b.sample(0));
 for(const t of [.13,.7,1.4,1.9])near((b.sample(t+1e-6).value-b.sample(t-1e-6).value)/(2e-6),b.sample(t).velocity,2e-6);
 finite(b.sample(Number.MAX_VALUE));
 const shifted=M.breathing({periodSeconds:2,center:1,amplitude:.5,phaseCycles:.25});
 near(shifted.sample(0).value,1);near(shifted.sample(0).phase,.25);
});

test('cascade lag and seeded jitter are deterministic and bounded',()=>{
 const c=M.cascade({count:4,lagSeconds:.1,jitterSeconds:0,seed:7});
 A.deepEqual(c.delays.slice(0,3),[0,.1,.2]);near(c.delays[3],.3);near(c.phase(2,.5),.4);A.equal(c.delay(1),.1);
 const j=M.cascade({count:4,lagSeconds:0,jitterSeconds:.5,seed:7});
 A.deepEqual(j.delays,M.cascade({count:4,lagSeconds:0,jitterSeconds:.5,seed:7}).delays);
 A.ok(j.delays.every(d=>d>=0&&d<=.5));A.ok(j.delays.some(d=>d>0));
 A.notDeepEqual(j.delays,M.cascade({count:4,lagSeconds:0,jitterSeconds:.5,seed:8}).delays);
 A.ok(Object.isFrozen(j.delays)&&Object.isFrozen(j));
 for(const bad of [{count:0,lagSeconds:0,jitterSeconds:0,seed:0},{count:65,lagSeconds:0,jitterSeconds:0,seed:0},{count:2.5,lagSeconds:0,jitterSeconds:0,seed:0},{count:2,lagSeconds:-1,jitterSeconds:0,seed:0},{count:2,lagSeconds:0,jitterSeconds:0,seed:1.5}])A.throws(()=>M.cascade(bad));
 A.throws(()=>c.delay(4));A.throws(()=>c.phase(0,0));
});

test('seeded hash is stateless, bounded and seed-sensitive',()=>{
 const v=M.hashUnit(42,'a');A.ok(v>=0&&v<1);A.equal(M.hashUnit(42,'a'),v);
 A.notEqual(M.hashUnit(43,'a'),v);A.notEqual(M.hashUnit(42,'b'),v);
 const seen=new Set();for(let i=0;i<256;i++)seen.add(M.hashUnit(i,'x'));A.ok(seen.size>200);
 A.throws(()=>M.hashUnit(1.5,'a'));A.throws(()=>M.hashUnit(1,''));A.throws(()=>M.hashUnit(1,2));
});

test('loop phase normalizes time to a canonical seam',()=>{
 A.equal(M.loopPhase(0,2),0);A.equal(M.loopPhase(2,2),0);A.equal(M.loopPhase(3,2),.5);A.equal(M.loopPhase(-1,2),.5);
 A.equal(M.loopPhase(2-1e-12,2),0);A.equal(M.loopPhase(1e-12,2),0);
 A.equal(M.loopPhase(.5,2,.25),.5);
 for(const p of [1e-6,2,3600])for(const t of [0,1,-1,Number.MAX_VALUE,-Number.MAX_VALUE]){const x=M.loopPhase(t,p);A.ok(x>=0&&x<1);}
 for(const bad of [[-Infinity,2],[0,0],[0,NaN],[Infinity,2]])A.throws(()=>M.loopPhase(...bad));
});

test('sampling is analytic and independent of step size and call order',()=>{
 const cases=[
  [M.elastic({durationSeconds:2,cycles:3,restitution:.5,overshoot:1}),2],
  [M.followThrough({durationSeconds:2,frequencyHz:2,dampingRatio:.3,amplitude:1,initialVelocity:0,fadeFraction:.5}),2],
  [M.anticipation({durationSeconds:1,anticipationSeconds:.25,amplitude:.4}),1],
  [M.breathing({periodSeconds:2,center:1,amplitude:.5,phaseCycles:.125}),2]
 ];
 for(const [s,d] of cases)for(const t of [d*.1,d*.37,d*.83,d]){
  const direct=s.sample(t);
  for(const dt of [d/240,d/60,d/30]){for(let x=0;x<=t+1e-12;x+=dt)s.sample(x);A.deepEqual(s.sample(t),direct);}
 }
});

test('all primitives stay finite across zero, extreme and huge-time inputs',()=>{
 const times=[0,1e-12,1/60,.5,1,10,59.999,60,3600,Number.MAX_VALUE];
 for(const durationSeconds of [0,1e-9,1,60,3600])for(const cycles of [.25,1,100])for(const restitution of [.001,.5,1])for(const overshoot of [0,1,2]){
  const e=M.elastic({durationSeconds,cycles,restitution,overshoot});for(const t of times)finite(e.sample(t));
 }
 for(const durationSeconds of [0,1,3600])for(const dampingRatio of [0,.999999999999,1,4])for(const fadeFraction of [0,1]){
  const f=M.followThrough({durationSeconds,frequencyHz:20,dampingRatio,amplitude:-10,initialVelocity:100,fadeFraction});for(const t of times)finite(f.sample(t));
 }
 for(const durationSeconds of [0,1,3600])for(const hold of durationSeconds===0?[0]:[0,durationSeconds/2])for(const amplitude of [0,10]){
  const a=M.anticipation({durationSeconds,anticipationSeconds:hold,amplitude});for(const t of times)finite(a.sample(t));
 }
 for(const periodSeconds of [1e-6,1,3600])for(const center of [-10,10])for(const amplitude of [0,10])for(const phaseCycles of [0,.999999]){
  const b=M.breathing({periodSeconds,center,amplitude,phaseCycles});for(const t of times)finite(b.sample(t));
 }
 for(const z of [0,.5,1,2,4])for(const e of [1e-12,.5,1-1e-12])for(const h of [1e-9,3600])A.ok(Number.isFinite(M.settlingSeconds({frequencyHz:20,dampingRatio:z,epsilon:e,horizonSeconds:h})));
});

test('primitive settings are explicit and strictly validated',()=>{
 const ok={durationSeconds:1,cycles:2,restitution:.5,overshoot:1};
 A.throws(()=>M.elastic({...ok,extra:1}));
 const miss={...ok};delete miss.overshoot;A.throws(()=>M.elastic(miss));
 A.throws(()=>M.elastic({...ok,durationSeconds:-1}));A.throws(()=>M.elastic({...ok,cycles:0}));A.throws(()=>M.elastic({...ok,restitution:0}));A.throws(()=>M.elastic({...ok,overshoot:3}));
 A.throws(()=>M.breathing({periodSeconds:0,center:0,amplitude:1,phaseCycles:0}));
 A.throws(()=>M.breathing({periodSeconds:1,center:0,amplitude:1,phaseCycles:1}));
 for(const s of [M.elastic(ok),M.breathing({periodSeconds:1,center:0,amplitude:1,phaseCycles:0})])for(const t of [-1,NaN,Infinity,'0',null])A.throws(()=>s.sample(t));
});

test('primitive descriptors are frozen snapshots',()=>{
 const e=M.elastic({durationSeconds:1,cycles:2,restitution:.5,overshoot:1});
 A.ok(Object.isFrozen(e));A.throws(()=>{e.attenuation=9;});
 const c=M.cascade({count:2,lagSeconds:.1,jitterSeconds:0,seed:0});
 A.ok(Object.isFrozen(c.delays));A.throws(()=>{c.delays[0]=9;});
});

test('browser global exposes the same primitive API',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),ctx=vm.createContext({});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/template/src/motion-core.js'),'utf8'),ctx);
 for(const k of ['springFromPhysics','settlingSeconds','elastic','followThrough','cascade','anticipation','breathing','loopPhase','hashUnit'])A.equal(typeof ctx.FxMotion[k],'function');
 near(vm.runInContext('FxMotion.breathing({periodSeconds:2,center:1,amplitude:.5,phaseCycles:0}).sample(.5).value',ctx),1);
 A.equal(M.VERSION,1);
});
