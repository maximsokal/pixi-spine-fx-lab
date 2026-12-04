'use strict';
// MOTION-M14 acceptance: hybrid pose-to-pose timing anchors, category tables, curve conversion.
const {test}=require('node:test'),A=require('node:assert/strict');
const P=require('../assets/template/src/motion-anchors.js');
const M=require('../assets/template/src/motion-core.js');
const C=require('../assets/template/src/curve-core.js');
const near=(a,b,e=1e-12)=>A.ok(Math.abs(a-b)<=e,`${a} != ${b} (tol ${e})`);
const snapshot=v=>JSON.stringify(v);
const base=()=>({schemaVersion:1,category:'custom',durationSeconds:1,anchors:[{name:'a',time:0,value:0,easing:'linear'},{name:'b',time:1,value:1,easing:'hold'}]});

test('anchor library is the documented frozen category set',()=>{
 A.equal(P.VERSION,1);
 A.deepEqual([...P.CATEGORIES],['smoke','fire','water','tentacles','ribbons']);
 A.deepEqual([...P.EASINGS],['hold','linear','easeIn','easeOut','easeInOut','anticipate','overshoot','settle']);
 A.deepEqual(Object.keys(P.ANCHOR_SETS),[...P.CATEGORIES]);
 for(const name of P.CATEGORIES){
  const d=P.ANCHOR_SETS[name];
  A.equal(d.category,name);A.ok(Object.isFrozen(d));A.ok(Object.isFrozen(d.anchors));
  A.equal(d.anchors[0].time,0);A.equal(d.anchors.at(-1).time,d.durationSeconds);
  for(const anchor of d.anchors)A.ok(Object.isFrozen(anchor));
  A.deepEqual(P.anchorSet(name),d);
 }
 A.throws(()=>P.anchorSet('custom'));A.throws(()=>P.anchorSet('nope'));
});

test('default anchor sets are golden pose data per category',()=>{
 const poses=d=>d.anchors.map(a=>[a.name,a.time,a.value,a.easing]);
 A.deepEqual(poses(P.ANCHOR_SETS.smoke),[['rest',0,0,'easeIn'],['billow',.8,.85,'settle'],['drift',1.9,.62,'easeInOut'],['fade',3,0,'hold']]);
 A.deepEqual(poses(P.ANCHOR_SETS.fire),[['ignite',0,0,'easeOut'],['flare',.14,1.1,'overshoot'],['flicker',.32,.55,'anticipate'],['ember',.58,.72,'settle'],['out',.8,.05,'hold']]);
 A.deepEqual(poses(P.ANCHOR_SETS.water),[['still',0,.15,'easeInOut'],['swell',.55,.9,'anticipate'],['crest',1.05,1,'settle'],['trough',1.75,.3,'easeInOut'],['calm',2.4,.15,'hold']]);
 A.deepEqual(poses(P.ANCHOR_SETS.tentacles),[['coil',0,-.35,'anticipate'],['lash',.42,1,'overshoot'],['recoil',.78,.15,'settle'],['rest',1.2,0,'hold']]);
 A.deepEqual(poses(P.ANCHOR_SETS.ribbons),[['lead',0,0,'easeIn'],['trail',.45,.7,'linear'],['wave',.95,.35,'settle'],['settle',1.6,0,'hold']]);
 A.equal(P.ANCHOR_SETS.smoke.durationSeconds,3);A.equal(P.ANCHOR_SETS.fire.durationSeconds,.8);
 A.equal(P.ANCHOR_SETS.water.durationSeconds,2.4);A.equal(P.ANCHOR_SETS.tentacles.durationSeconds,1.2);
 A.equal(P.ANCHOR_SETS.ribbons.durationSeconds,1.6);
});

test('sampling is golden per category',()=>{
 const golden={
  smoke:[[.4,.268053290684343,1.141102453550328,'rest','easeIn'],[1.2,.6092021973232978,.15225487147325112,'billow','settle'],[2.5,.26166553497928885,-.9565437317943929,'drift','easeInOut']],
  fire:[[.07,.7531075061732032,8.438404698523437,'ignite','easeOut'],[.2,.4997591986049995,9.093961423258484,'flare','overshoot'],[.45,.5288757396449705,1.3928083750568965,'flicker','anticipate'],[.7,.05461825518417296,-.07704026098024393,'ember','settle']],
  water:[[.3,.5834691109121506,2.3142187059541763,'still','easeInOut'],[1.05,1,0,'crest','settle'],[1.4,.30430264017431585,.07196936073780336,'crest','settle'],[2,.2538579533067261,-.35934779998210387,'trough','easeInOut']],
  tentacles:[[.2,-.5822450704711299,6.0344678869011705,'coil','anticipate'],[.6,.2456250000000001,-1.486707213615688,'lash','overshoot'],[.9,-.014942427298534261,.1386687922663408,'recoil','settle']],
  ribbons:[[.25,.2639129716880024,1.7812651810264906,'lead','easeIn'],[.7,.525,-.7000000000000001,'trail','linear'],[1.2,-.011376014570437964,.346019536014378,'wave','settle']]
 };
 for(const name of P.CATEGORIES){
  const plan=P.compile(name);
  for(const [t,value,velocity,pose,easing] of golden[name]){
   const r=plan.sample(t);
   near(r.value,value);near(r.velocity,velocity,1e-9);
   A.equal(r.pose,pose);A.equal(r.easing,easing);A.equal(r.seconds,t);
  }
 }
});

test('pose anchors are exact, ordered and bounded in every category',()=>{
 for(const name of P.CATEGORIES){
  const d=P.ANCHOR_SETS[name],plan=P.compile(name);
  for(const anchor of d.anchors){
   const r=plan.sample(anchor.time);
   A.equal(r.value,anchor.value,`${name}.${anchor.name}`);
   A.equal(r.pose,anchor.name);
   A.ok(Number.isFinite(r.velocity));
  }
  let previous=-Infinity;
  for(const anchor of d.anchors){A.ok(anchor.time>previous);previous=anchor.time;}
 }
});

test('sampling is deterministic and independent of call order',()=>{
 for(const name of P.CATEGORIES){
  const a=P.compile(name),b=P.compile(name);
  const times=[0,.13,.5,1.1,2.2,3,7];
  for(const t of times)A.deepEqual(a.sample(t),b.sample(t));
  const direct=a.sample(1.1);
  for(const t of [...times].reverse())a.sample(t);
  A.deepEqual(a.sample(1.1),direct);
  A.deepEqual(P.compile(P.ANCHOR_SETS[name]).sample(1.1),direct);
 }
});

test('boundaries clamp before the first and after the last pose',()=>{
 const d=P.normalize({schemaVersion:1,category:'custom',durationSeconds:2,anchors:[{name:'first',time:.5,value:.2,easing:'linear'},{name:'last',time:1.5,value:.9,easing:'hold'}]});
 const plan=P.compile(d);
 A.deepEqual(plan.sample(0),{seconds:0,value:.2,velocity:0,pose:'first',easing:null});
 A.deepEqual(plan.sample(.5),{seconds:.5,value:.2,velocity:0,pose:'first',easing:null});
 near(plan.sample(1).value,.55);A.equal(plan.sample(1).pose,'first');
 A.deepEqual(plan.sample(1.5),{seconds:1.5,value:.9,velocity:0,pose:'last',easing:null});
 A.deepEqual(plan.sample(2),{seconds:2,value:.9,velocity:0,pose:'last',easing:null});
 A.deepEqual(plan.sample(Number.MAX_VALUE),{seconds:Number.MAX_VALUE,value:.9,velocity:0,pose:'last',easing:null});
 A.throws(()=>plan.sample(-1),TypeError);
});

test('normalize rejects malformed pose sets with typed errors',()=>{
 const bad=[
  null,[],'smoke',{},
  {...base(),schemaVersion:2},
  {...base(),category:'nope'},
  {...base(),durationSeconds:0},{...base(),durationSeconds:3601},
  {...base(),anchors:[]},
  {...base(),anchors:Array.from({length:65},(_,i)=>({name:'p'+i,time:i/64,value:0,easing:'linear'}))},
  {...base(),anchors:[{name:'a',time:0,value:0}]},
  {...base(),anchors:[{name:'a',time:0,value:0,easing:'nope'},{name:'b',time:1,value:1,easing:'hold'}]},
  {...base(),anchors:[{name:'a',time:0,value:0,easing:'linear'},{name:'a',time:1,value:1,easing:'hold'}]},
  {...base(),anchors:[{name:'1a',time:0,value:0,easing:'linear'}]},
  {...base(),anchors:[{name:'a',time:0,value:0,easing:'linear'},{name:'b',time:0,value:1,easing:'hold'}]},
  {...base(),anchors:[{name:'a',time:1,value:0,easing:'linear'},{name:'b',time:0,value:1,easing:'hold'}]},
  {...base(),anchors:[{name:'a',time:0,value:0,easing:'linear'},{name:'b',time:2,value:1,easing:'hold'}]},
  {...base(),anchors:[{name:'a',time:0,value:NaN,easing:'linear'}]},
  {...base(),anchors:[{name:'a',time:0,value:20,easing:'linear'}]},
  {...base(),anchors:[{name:'a',time:0,value:0,easing:'linear',oops:1}]},
  {...base(),anchors:[[]]},
  {...base(),oops:1}
 ];
 for(const input of bad)A.throws(()=>P.normalize(input),TypeError);
 for(const name of P.CATEGORIES)for(const t of [-1,NaN,Infinity,'0',null,undefined])A.throws(()=>P.compile(name).sample(t),TypeError);
});

test('failed calls never mutate the shared anchor library',()=>{
 const before=snapshot(P.ANCHOR_SETS);
 A.throws(()=>P.normalize({schemaVersion:1,category:'smoke',durationSeconds:1,anchors:[]}));
 A.throws(()=>P.toCurve('fire'));
 A.throws(()=>P.fromCurve(C.createPreset('linear')));
 A.throws(()=>P.compile('nope'));
 A.equal(snapshot(P.ANCHOR_SETS),before);
 A.throws(()=>{P.ANCHOR_SETS.smoke.anchors[0].name='x';});
 A.throws(()=>{P.ANCHOR_SETS.fire.durationSeconds=2;});
 A.throws(()=>{P.EASINGS.push('x');});
});

test('easing vocabulary is normalized, exact at the endpoints and built on the primitives',()=>{
 for(const name of P.EASINGS){
  A.equal(P.ease(name,0).value,0);
  A.equal(P.ease(name,1).value,name==='hold'?0:1);A.equal(P.ease(name,1).velocity,0);
  A.ok(Number.isFinite(P.ease(name,.5).value)&&Number.isFinite(P.ease(name,.5).velocity));
 }
 A.equal(P.ease('hold',.7).value,0);A.equal(P.ease('linear',.7).value,.7);
 const antic=M.anticipation({durationSeconds:1,anticipationSeconds:.35,amplitude:.3});
 const over=M.elastic({durationSeconds:1,cycles:2,restitution:.45,overshoot:.9});
 const follow=M.followThrough({durationSeconds:1,frequencyHz:2.2,dampingRatio:.55,amplitude:1,initialVelocity:0,fadeFraction:1});
 for(const u of [.05,.23,.5,.77,.99]){
  A.deepEqual(P.ease('anticipate',u),{value:antic.sample(u).value,velocity:antic.sample(u).velocity});
  A.deepEqual(P.ease('overshoot',u),{value:over.sample(u).value,velocity:over.sample(u).velocity});
  A.deepEqual(P.ease('settle',u),{value:1-follow.sample(u).value,velocity:-follow.sample(u).velocity});
  for(const name of ['easeIn','easeOut','easeInOut'])near(P.ease(name,u).value,C.evaluate(C.createPreset(name),u),1e-12);
 }
 A.throws(()=>P.ease('nope',.5),TypeError);A.throws(()=>P.ease('linear',-1),TypeError);A.throws(()=>P.ease('linear',2),TypeError);
});

test('toCurve converts exact easings to the universal curve contract',()=>{
 const d=P.normalize({schemaVersion:1,category:'custom',durationSeconds:1,anchors:[{name:'a',time:0,value:0,easing:'easeIn'},{name:'b',time:.4,value:1,easing:'hold'},{name:'c',time:.6,value:.3,easing:'easeOut'},{name:'d',time:1,value:.8,easing:'hold'}]});
 const plan=P.compile(d),curve=P.toCurve(d);
 A.equal(curve.schemaVersion,1);A.equal(curve.inputUnit,'seconds');A.deepEqual(curve.inputRange,[0,1]);
 A.deepEqual(curve.keys.map(k=>k.id),['a','b','c','d']);
 A.deepEqual(curve.keys.map(k=>k.mode),['bezier','stepped','bezier','linear']);
 A.deepEqual(curve.keys[0].out,[.168,0]);A.deepEqual(curve.keys[1].in,[.4,1]);
 A.deepEqual(C.deserialize(C.serialize(curve)),curve);
 let error=0;
 for(let i=0;i<=1000;i++){const t=i/1000;error=Math.max(error,Math.abs(C.evaluate(curve,t)-plan.sample(t).value));}
 A.ok(error<1e-9,`curve error ${error}`);
 const normalized=P.toCurve(d,{inputUnit:'normalized-duration',parameterKey:'smoke'});
 A.deepEqual(normalized.inputRange,[0,1]);A.equal(normalized.parameterKey,'smoke');
 for(let i=0;i<=100;i++){const t=i/100;near(C.evaluate(normalized,t),plan.sample(t).value,1e-9);}
});

test('toCurve refuses what the curve contract cannot represent exactly',()=>{
 const descending=P.normalize({schemaVersion:1,category:'custom',durationSeconds:1,anchors:[{name:'a',time:0,value:1,easing:'linear'},{name:'b',time:1,value:0,easing:'hold'}]});
 A.throws(()=>P.toCurve('fire'),/not exactly representable/);
 A.throws(()=>P.toCurve('smoke'),/not exactly representable/);
 A.throws(()=>P.toCurve(descending,{monotonic:true}),/not monotonic/);
 A.throws(()=>P.toCurve(descending,{parameterKey:'transitionProgress'}),/transition progress/);
 A.throws(()=>P.toCurve({...base(),anchors:[{name:'a',time:.1,value:0,easing:'linear'},{name:'b',time:1,value:1,easing:'hold'}]}),/covering/);
 A.throws(()=>P.toCurve({...base(),anchors:[{name:'a',time:0,value:0,easing:'linear'}]}),/at least two anchors/);
 A.throws(()=>P.toCurve(base(),{inputUnit:'pixels'}),TypeError);
 A.throws(()=>P.toCurve(base(),{oops:1}),TypeError);
 A.throws(()=>P.toCurve(base(),{valueRange:[0,0]}),TypeError);
});

test('fromCurve recovers a pose set from a seconds curve',()=>{
 const d=P.normalize({schemaVersion:1,category:'custom',durationSeconds:1,anchors:[{name:'a',time:0,value:0,easing:'easeIn'},{name:'b',time:.4,value:1,easing:'hold'},{name:'c',time:.6,value:.3,easing:'easeOut'},{name:'d',time:1,value:.8,easing:'hold'}]});
 const back=P.fromCurve(P.toCurve(d));
 A.deepEqual(back.anchors,d.anchors);
 const plan=P.compile(d),round=P.compile(back);
 for(let i=0;i<=100;i++){const t=i/100;A.deepEqual(round.sample(t),plan.sample(t));}
 const stepped=P.fromCurve(C.createPreset('burst',{inputUnit:'seconds'}));
 A.equal(stepped.anchors[0].easing,'hold');
 A.equal(stepped.durationSeconds,1);
});

test('fromCurve rejects curves outside the supported representation',()=>{
 const odd=C.normalize({schemaVersion:1,parameterKey:'motion',domain:'effectTime',inputUnit:'seconds',valueUnit:'normalized',inputRange:[0,1],valueRange:[0,1],defaultValue:0,clamp:'hold',monotonic:false,keys:[{id:'a',x:0,y:0,mode:'bezier',out:[.2,.3]},{id:'b',x:1,y:1,mode:'linear',in:[.8,.9]}]});
 A.throws(()=>P.fromCurve(odd),/does not match a supported easing/);
 const wide=C.normalize({schemaVersion:1,parameterKey:'motion',domain:'effectTime',inputUnit:'seconds',valueUnit:'normalized',inputRange:[0,1],valueRange:[0,100],defaultValue:50,clamp:'hold',monotonic:false,keys:[{id:'a',x:0,y:50,mode:'linear'},{id:'b',x:1,y:60,mode:'linear'}]});
 A.throws(()=>P.fromCurve(wide),/value out of range/);
 const normalized=P.toCurve(P.normalize({schemaVersion:1,category:'custom',durationSeconds:1,anchors:[{name:'a',time:0,value:0,easing:'linear'},{name:'b',time:1,value:1,easing:'hold'}]}),{inputUnit:'normalized-duration'});
 A.throws(()=>P.fromCurve(normalized),/seconds/);
 A.throws(()=>P.fromCurve({...C.createPreset('linear',{inputUnit:'seconds'}),clamp:'default'}),/hold/);
 A.throws(()=>P.fromCurve({}),TypeError);
});

test('extreme but valid pose sets stay finite',()=>{
 const anchors=Array.from({length:64},(_,i)=>({name:'p'+i,time:i*3600/63,value:(i%2?1:-1)*10,easing:['linear','hold','easeIn'][i%3]}));
 const plan=P.compile({schemaVersion:1,category:'custom',durationSeconds:3600,anchors});
 for(const t of [0,1,1800,3599.999,3600,Number.MAX_VALUE]){
  const r=plan.sample(t);
  A.ok(Number.isFinite(r.value)&&Number.isFinite(r.velocity)&&Math.abs(r.value)<=10);
 }
 const curve=P.toCurve({schemaVersion:1,category:'custom',durationSeconds:3600,anchors});
 A.equal(curve.keys.length,64);
});

test('browser global exposes the same anchor API',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),ctx=vm.createContext({});
 for(const file of ['motion-core.js','curve-core.js','motion-anchors.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/template/src',file),'utf8'),ctx);
 for(const k of ['CATEGORIES','EASINGS','ANCHOR_SETS','anchorSet','normalize','compile','ease','toCurve','fromCurve'])A.ok(Object.hasOwn(ctx.FxMotionAnchors,k),k);
 const r=vm.runInContext("FxMotionAnchors.compile('fire').sample(.2)",ctx),local=P.compile('fire').sample(.2);
 near(r.value,local.value);near(r.velocity,local.velocity);
 A.deepEqual([...vm.runInContext('FxMotionAnchors.CATEGORIES',ctx)],[...P.CATEGORIES]);
});
