'use strict';
// MOTION-M13 acceptance: style profiles, game FX presets, compiled plans and edges.
const {test}=require('node:test'),A=require('node:assert/strict');
const S=require('../assets/template/src/motion-style.js');
const M=require('../assets/template/src/motion-core.js');
const near=(a,b,e=1e-9)=>A.ok(Math.abs(a-b)<=e,`${a} != ${b} (tol ${e})`);
const plain=v=>v!==null&&typeof v==='object';
const snapshot=v=>JSON.stringify(v);

test('style library is the documented frozen set with every primitive block',()=>{
 A.deepEqual([...S.STYLE_NAMES],['snappy','smooth','floaty','weighty']);
 A.deepEqual(Object.keys(S.STYLES),[...S.STYLE_NAMES]);
 for(const name of S.STYLE_NAMES){
  const p=S.STYLES[name];
  A.equal(p.name,name);A.ok(Object.isFrozen(p));
  for(const block of ['spring','elastic','followThrough','anticipation','breathing','cascade']){A.ok(p[block]&&Object.isFrozen(p[block]),name+'.'+block);}
 }
 A.equal(S.VERSION,1);
});

test('style golden values encode the documented feel',()=>{
 A.equal(S.STYLES.snappy.spring.frequencyHz,3.5);A.equal(S.STYLES.snappy.spring.dampingRatio,.5);
 A.equal(S.STYLES.smooth.spring.frequencyHz,1.5);A.equal(S.STYLES.smooth.spring.dampingRatio,.8);
 A.equal(S.STYLES.floaty.spring.frequencyHz,.8);A.equal(S.STYLES.floaty.spring.dampingRatio,.35);
 A.equal(S.STYLES.weighty.spring.frequencyHz,1.1);A.equal(S.STYLES.weighty.spring.dampingRatio,.95);
 A.ok(S.STYLES.snappy.spring.frequencyHz>S.STYLES.floaty.spring.frequencyHz);
 A.ok(S.STYLES.weighty.anticipation.amplitude>S.STYLES.floaty.anticipation.amplitude);
 A.ok(S.STYLES.floaty.breathing.periodSeconds>S.STYLES.snappy.breathing.periodSeconds);
 A.ok(S.STYLES.floaty.cascade.lagSeconds>S.STYLES.snappy.cascade.lagSeconds);
});

test('profile overrides are partial, validated suggestions with no shared mutation',()=>{
 const before=snapshot(S.STYLES);
 const p=S.profile('snappy',{spring:{frequencyHz:2},elastic:{cycles:3}});
 A.equal(p.spring.frequencyHz,2);A.equal(p.spring.dampingRatio,.5);A.equal(p.elastic.cycles,3);A.equal(p.elastic.restitution,.4);
 A.equal(S.STYLES.snappy.spring.frequencyHz,3.5);
 A.deepEqual(S.profile('snappy'),S.STYLES.snappy);
 A.throws(()=>S.profile('nope'));A.throws(()=>S.profile('snappy',{oops:1}));A.throws(()=>S.profile('snappy',{spring:{oops:1}}));
 A.throws(()=>S.profile('snappy',{spring:{frequencyHz:0}}));A.throws(()=>S.profile('snappy',{breathing:{phaseCycles:1}}));
 A.throws(()=>S.profile('snappy',{anticipation:{anticipationSeconds:1}}));A.throws(()=>S.profile('snappy',null));
 A.throws(()=>S.profile('snappy',{spring:{frequencyHz:NaN}}));A.throws(()=>S.profile('snappy',{spring:[]}));
 A.equal(snapshot(S.STYLES),before);
});

test('preset library covers the documented game FX categories',()=>{
 A.deepEqual([...S.PRESET_NAMES],['impact','explosion','magic','aura','smoke','water','fire','sparkle','quake','debris']);
 A.deepEqual(Object.keys(S.PRESETS),[...S.PRESET_NAMES]);
 const stylesUsed=new Set(S.PRESET_NAMES.map(n=>S.PRESETS[n].style));
 A.deepEqual([...stylesUsed].sort(),[...S.STYLE_NAMES].sort());
 for(const name of S.PRESET_NAMES){
  const p=S.PRESETS[name];
  A.equal(p.name,name);A.ok(Object.isFrozen(p));
  A.ok(S.STYLE_NAMES.includes(p.style));
  A.ok(['spring','elastic','followThrough','anticipation','breathing'].includes(p.primary));
  A.ok(p.durationSeconds>.001&&p.durationSeconds<=3600);
  A.ok(Number.isInteger(p.elements)&&p.elements>=1&&p.elements<=64);
  for(const block of ['spring','elastic','followThrough','anticipation','breathing','cascade'])A.ok(Object.isFrozen(p[block]));
 }
});

test('preset golden values resolve style blocks and category overrides',()=>{
 const impact=S.PRESETS.impact;
 A.equal(impact.style,'snappy');A.equal(impact.durationSeconds,.45);A.equal(impact.elements,6);A.equal(impact.seed,101);
 A.equal(impact.primary,'elastic');A.equal(impact.elastic.cycles,5);A.equal(impact.elastic.restitution,.3);
 A.equal(impact.spring.frequencyHz,3.5);A.equal(impact.followThrough.fadeFraction,.55);
 const quake=S.PRESETS.quake;
 A.equal(quake.style,'weighty');A.equal(quake.primary,'anticipation');A.equal(quake.anticipation.anticipationSeconds,.3);
 A.equal(quake.spring.dampingRatio,.95);
 A.equal(S.preset('impact',{durationSeconds:1}).durationSeconds,1);
 A.equal(S.preset('impact',{secondary:{attenuation:.5}}).secondary.attenuation,.5);
 A.equal(S.preset('impact',{secondary:{attenuation:.5}}).secondary.amplitude,1);
});

test('preset overrides are strict and never leak into the library',()=>{
 const before=snapshot(S.PRESETS);
 A.throws(()=>S.preset('nope'));
 A.throws(()=>S.preset('impact',{style:'weighty'}));
 A.throws(()=>S.preset('impact',{elements:0}));A.throws(()=>S.preset('impact',{elements:65}));
 A.throws(()=>S.preset('impact',{durationSeconds:0}));A.throws(()=>S.preset('impact',{seed:2**31}));
 A.throws(()=>S.preset('impact',{primary:'pulse'}));A.throws(()=>S.preset('impact',{secondary:{amplitude:-1}}));
 A.throws(()=>S.preset('impact',{secondary:{oops:1}}));A.throws(()=>S.preset('impact',{elastic:{cycles:0}}));
 A.throws(()=>S.preset('impact',{bogus:1}));A.throws(()=>S.preset('impact',[]));
 A.equal(snapshot(S.PRESETS),before);
});

test('compiled presets are deterministic and independent of call order',()=>{
 const a=S.compilePreset('magic'),b=S.compilePreset('magic');
 for(const t of [0,.1,.45,.8,1.2,1.6])A.deepEqual(a.sample(t),b.sample(t));
 const direct=a.sample(.7);
 for(const dt of [1/240,1/60,1/30])for(let t=0;t<=.7+1e-12;t+=dt)a.sample(t);
 A.deepEqual(a.sample(.7),direct);
 A.deepEqual(S.compilePreset('impact',{seed:7}).preset,S.preset('impact',{seed:7}));
});

test('primary motion matches the shared primitive for every type',()=>{
 const elastic=S.compilePreset('impact');
 for(const t of [.05,.2,.4])A.deepEqual(elastic.sample(t).primary,M.elastic({...S.PRESETS.impact.elastic,durationSeconds:.45}).sample(t));
 const follow=S.compilePreset('magic');
 for(const t of [.2,.8,1.5])A.deepEqual(follow.sample(t).primary,M.followThrough({...S.PRESETS.magic.followThrough,durationSeconds:1.6}).sample(t));
 const antic=S.compilePreset('quake');
 for(const t of [.1,.3,.9])A.deepEqual(antic.sample(t).primary,M.anticipation({...S.PRESETS.quake.anticipation,durationSeconds:1.2}).sample(t));
 const breath=S.compilePreset('smoke');
 for(const t of [0,.4,1.9])A.deepEqual(breath.sample(t).breathing,M.breathing(S.PRESETS.smoke.breathing).sample(t));
 const spring=S.compilePreset('impact',{primary:'spring'}),p=S.PRESETS.impact;
 for(const t of [.1,.3])A.deepEqual(spring.sample(t).primary,M.followThrough({durationSeconds:.45,frequencyHz:p.spring.frequencyHz,dampingRatio:p.spring.dampingRatio,amplitude:p.spring.initialDisplacement,initialVelocity:p.spring.initialVelocity,fadeFraction:0}).sample(t));
 A.equal(S.compilePreset('impact').sample(0).primary.value,0);
 A.equal(S.compilePreset('impact').sample(.45).primary.value,1);
 A.equal(S.compilePreset('impact').sample(.45).primary.velocity,0);
});

test('secondary elements are complete, delayed and attenuated per depth',()=>{
 const plan=S.compilePreset('impact'),p=plan.preset;
 for(const t of [0,.01,.2,.44,.45,5]){
  const row=plan.sample(t).secondary;
  A.equal(row.length,p.elements);
  row.forEach((e,i)=>{A.equal(e.index,i);near(e.delay,p.cascade.lagSeconds*i);});
 }
 A.ok(plan.sample(.01).secondary.slice(1).every(e=>e.value===0&&e.velocity===0));
 const at=plan.sample(.2).secondary;
 A.ok(Math.abs(at[0].value)>Math.abs(at[4].value));
 near(at[1].delay,.025);
 A.ok(plan.sample(.45).secondary.every(e=>e.value===0&&e.velocity===0));
 near(p.secondary.amplitude*Math.pow(p.secondary.attenuation,3),S.compilePreset('impact',{elements:6}).preset.secondary.amplitude*Math.pow(.65,3));
});

test('sampling is a finite closed-form window with a stable terminal frame',()=>{
 for(const name of S.PRESET_NAMES){
  const plan=S.compilePreset(name),duration=plan.preset.durationSeconds;
  const end=plan.sample(duration),pose=r=>({phase:r.phase,primary:r.primary,secondary:r.secondary,breathing:r.breathing});
  A.deepEqual(pose(plan.sample(duration+1e-9)),pose(end));A.deepEqual(pose(plan.sample(99)),pose(end));A.deepEqual(pose(plan.sample(Number.MAX_VALUE)),pose(end));
  A.equal(end.phase,1);
  for(const t of [0,duration*.13,duration*.5,duration,3600,Number.MAX_VALUE]){
   const r=plan.sample(t);
   A.ok(Number.isFinite(r.primary.value)&&Number.isFinite(r.primary.velocity)&&Number.isFinite(r.primary.phase));
   A.ok(Number.isFinite(r.breathing.value)&&Number.isFinite(r.breathing.velocity)&&Number.isFinite(r.breathing.phase));
   for(const e of r.secondary)A.ok(Number.isFinite(e.value)&&Number.isFinite(e.velocity)&&Number.isFinite(e.phase));
  }
  let prev=-1;for(let i=0;i<=20;i++){const ph=plan.sample(duration*i/20).phase;A.ok(ph>=prev);prev=ph;}
 }
});

test('extreme but valid preset settings stay finite and bounded',()=>{
 const extreme=S.compilePreset('explosion',{durationSeconds:3600,elements:64,seed:-2147483648,cascade:{lagSeconds:10,jitterSeconds:10},secondary:{amplitude:10,attenuation:1}});
 for(const t of [0,1,1800,3599.999,3600,Number.MAX_VALUE]){
  const r=extreme.sample(t);A.equal(r.secondary.length,64);
  for(const e of r.secondary)A.ok(Number.isFinite(e.value)&&Number.isFinite(e.velocity)&&Math.abs(e.value)<=10);
 }
 const fast=S.compilePreset('fire',{durationSeconds:.001,breathing:{periodSeconds:1e-6}});
 for(const t of [0,.0005,.001,1])A.ok(Number.isFinite(fast.sample(t).primary.value));
});

test('every descriptor is deeply frozen',()=>{
 for(const name of S.STYLE_NAMES){const p=S.STYLES[name];A.throws(()=>{p.spring.frequencyHz=1;});A.throws(()=>{p.name='x';});}
 for(const name of S.PRESET_NAMES){const p=S.PRESETS[name];A.throws(()=>{p.elastic.cycles=1;});A.throws(()=>{p.secondary.amplitude=1;});}
 const plan=S.compilePreset('impact');A.ok(Object.isFrozen(plan));A.ok(Object.isFrozen(plan.preset));A.throws(()=>{plan.preset.durationSeconds=2;});
});

test('compiled plans reject invalid times and impossible anticipation windows',()=>{
 const plan=S.compilePreset('impact');
 for(const t of [-1,NaN,Infinity,-Infinity,'0',null,undefined])A.throws(()=>plan.sample(t),TypeError);
 A.throws(()=>S.compilePreset('quake',{durationSeconds:.2}),TypeError);
 A.throws(()=>S.compilePreset('impact',{anticipation:{anticipationSeconds:.5}}),TypeError);
});

test('browser global exposes the same style API',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),ctx=vm.createContext({});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/template/src/motion-core.js'),'utf8'),ctx);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/template/src/motion-style.js'),'utf8'),ctx);
 for(const k of ['STYLE_NAMES','STYLES','PRESET_NAMES','PRESETS','profile','preset','compilePreset'])A.ok(Object.hasOwn(ctx.FxMotionStyle,k),k);
 near(vm.runInContext("FxMotionStyle.compilePreset('impact').sample(.2).primary.value",ctx),S.compilePreset('impact').sample(.2).primary.value);
 A.deepEqual([...vm.runInContext('FxMotionStyle.STYLE_NAMES',ctx)],[...S.STYLE_NAMES]);
});
