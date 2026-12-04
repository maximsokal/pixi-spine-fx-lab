'use strict';
// MOTION-M09 acceptance: deterministic seek/reset/replay and frame-rate-independent transport.
const {test}=require('node:test'),A=require('node:assert/strict');
const H=require('../assets/motion-lab/src/motion-lab-core.js');
const S=require('../assets/motion-lab/src/motion-lab-session.js');
const near=(a,b,e=1e-9)=>A.ok(Math.abs(a-b)<=e,`${a} != ${b}`);
const clone=v=>JSON.parse(JSON.stringify(v));
function withPaths(base,paths){let p=clone(base);for(const [k,v] of Object.entries(paths))p=H.set(p,k,v);return p;}
const plan=(paths={})=>H.compile(withPaths(H.DEFAULTS,paths));

test('session starts at frame zero and samples the compiled plan',()=>{
 const p=plan(),s=S.createSession({plan:p});
 A.equal(s.seconds,0);A.equal(s.frame(),0);A.deepEqual(s.sample(),p.sample(0));A.equal(s.phase(),p.phase(0));
 s.seek(.5);A.deepEqual(s.sample(),p.sample(.5));A.equal(s.frame(),30);A.equal(s.phase(),p.phase(.5));
 s.seekFrame(17);near(s.seconds,17/60);A.equal(s.frame(),17);
 s.destroy();A.ok(s.destroyed);A.throws(()=>s.sample(),/destroyed/);
});

test('one-shot transport clamps at the authored duration and steps backwards',()=>{
 const p=plan({durationFrames:60}),s=S.createSession({plan:p});
 s.seek(9);near(s.seconds,p.meta.durationSeconds);A.equal(s.frame(),60);
 s.step(-7);near(s.seconds,53/60);A.equal(s.frame(),53);
 s.step(100);near(s.seconds,1);s.step(-1);near(s.seconds,59/60);
 for(const bad of [-1,NaN,Infinity])A.throws(()=>s.seek(bad));
 A.throws(()=>s.advance(-1));A.throws(()=>s.step(1.5));A.throws(()=>s.seekFrame(-1));
});

test('loop transport wraps canonically and reset/replay return to the seam',()=>{
 const p=plan({mode:'loop',loop:{periodSeconds:1,phaseCycles:.1}}),s=S.createSession({plan:p});
 s.seek(2.25);near(s.seconds,.25);A.equal(s.phase(),p.phase(.25));
 s.advance(.75);near(s.seconds,0);A.ok(s.seconds<1);
 s.advance(.5);near(s.seconds,.5);s.advance(.5);near(s.seconds,0);
 s.seek(9);s.reset();A.equal(s.seconds,0);A.deepEqual(s.sample(),p.sample(0));
 s.seek(.4);s.replay();A.equal(s.seconds,0);A.deepEqual(s.sample(),p.sample(0));
 A.equal(S.wrap(-.25,1),.75);A.equal(S.wrap(1,1),0);A.equal(S.wrap(3.5,1),.5);
});

test('advance is frame-rate independent: one 1s step equals 60/120 smaller steps',()=>{
 const p=plan({type:'elastic'});
 for(const steps of [60,120,240]){
  const a=S.createSession({plan:p}),b=S.createSession({plan:p});
  a.advance(1);
  for(let i=0;i<steps;i++)b.advance(1/steps);
  near(b.seconds,1,1e-12);
  for(const [i,e] of a.sample().elements.entries()){near(b.sample().elements[i].value,e.value,1e-9);near(b.sample().elements[i].velocity,e.velocity,1e-9);}
 }
});

test('scripted seek/reset/replay reproduces the exact same sample sequence',()=>{
 const p=plan({type:'followThrough',elements:5}),script=[.1,.37,.9,0,.52,1.4,.05];
 const record=()=>{const s=S.createSession({plan:p}),out=[];for(const t of script){s.seek(t);out.push(s.sample());}s.reset();out.push(s.sample());s.replay();out.push(s.sample());s.destroy();return out;};
 const a=record(),b=record();A.deepEqual(a,b);
 const s=S.createSession({plan:p});s.seek(.37);const x=s.sample();s.seek(.1);s.seek(.37);A.deepEqual(s.sample(),x);
});

test('strict constructor validation and explicit frame seeding',()=>{
 A.throws(()=>S.createSession({}));A.throws(()=>S.createSession({plan:plan(),fps:0}));A.throws(()=>S.createSession({plan:plan(),frame:-1}));
 const s=S.createSession({plan:plan(),frame:12});A.equal(s.frame(),12);near(s.seconds,12/60);
});
