'use strict';
// MOTION-M12 acceptance: full/reduced/minimal policy semantics, flash counter and preference helper.
const {test}=require('node:test'),A=require('node:assert/strict');
const X=require('../assets/template/src/motion-a11y.js');
const near=(a,b,e=1e-9)=>A.ok(Math.abs(a-b)<=e,`${a} != ${b} (tol ${e})`);
const signal=(values,sampleRate=240,extra={})=>({values,sampleRate,...extra});
// Square wave starting dark: one full cycle per 1/hz seconds, bright on the second half.
const square=(hz,seconds=1,rate=240)=>Array.from({length:Math.round(seconds*rate)},(_,i)=>Math.floor(i*hz*2/rate)%2);
const sine=(hz,seconds=1,rate=240)=>Array.from({length:Math.round(seconds*rate)},(_,i)=>Math.sin(2*Math.PI*hz*i/rate));
test('full policy is the identity and documents no clamps',()=>{
 const meta={layout:{rows:2},loop:true};
 const d=signal([0,4,0,-4,0,4,0],240,{meta,loop:true});
 const r=X.applyPolicy(d,'full');
 A.deepEqual(r.values,d.values);A.equal(r.policy,'full');A.equal(r.adjustments.mode,'full');
 A.equal(r.adjustments.amplitude,null);A.equal(r.adjustments.oscillation,null);A.equal(r.adjustments.static,null);
 A.deepEqual(r.adjustments.extrema,{before:X.extremaCount(d.values),after:X.extremaCount(d.values)});
 const flashes=X.countFlashes(d);
 A.deepEqual(r.adjustments.flashes,{before:flashes.maxInWindow,after:flashes.maxInWindow,limit:flashes.limit,safe:flashes.safe});
 A.deepEqual(r.warnings,[]);
 A.equal(r.meta,meta);A.equal(r.loop,true);A.equal(r.sampleRate,240);A.equal(r.durationSeconds,7/240);
});
test('reduced caps amplitude around the center and preserves extrema exactly',()=>{
 const values=[0,4,0,-4,0,4,0];
 const r=X.applyPolicy(signal(values),{mode:'reduced',maxAmplitude:1,maxOscillationHz:120});
 A.deepEqual(r.values,[0,1,0,-1,0,1,0]);
 A.deepEqual(r.adjustments.amplitude,{applied:true,from:4,to:1,scale:.25});
 A.deepEqual(r.adjustments.extrema,{before:X.extremaCount(values),after:X.extremaCount(values)});
 const under=X.applyPolicy(signal([0,.5,0]),{mode:'reduced',maxAmplitude:1,maxOscillationHz:120});
 A.deepEqual(under.values,[0,.5,0]);A.equal(under.adjustments.amplitude.applied,false);A.equal(under.adjustments.amplitude.scale,1);
 const shifted=X.applyPolicy(signal([0,10,0]),{mode:'reduced',maxAmplitude:1,center:5,maxOscillationHz:120});
 A.deepEqual(shifted.values,[4,6,4]);A.equal(shifted.adjustments.amplitude.from,5);
});
test('reduced suppresses oscillation above the configured frequency and restores flash safety',()=>{
 const d=signal(square(8)),before=X.checkFlashSafety(d);
 A.equal(before.safe,false);A.ok(before.maxInWindow>3);
 const r=X.applyPolicy(d,{mode:'reduced',maxOscillationHz:3});
 A.equal(r.adjustments.oscillation.applied,true);
 A.ok(r.adjustments.oscillation.measuredHz>3);
 A.ok(r.adjustments.oscillation.finalHz<=3);
 A.equal(r.adjustments.flashes.safe,true);A.ok(r.adjustments.flashes.after<=3);
 A.deepEqual(r.warnings,[]);
 A.ok(r.adjustments.extrema.after<r.adjustments.extrema.before);
 const slow=X.applyPolicy(signal(sine(1,2)),{mode:'reduced',maxOscillationHz:3});
 A.equal(slow.adjustments.oscillation.applied,false);
 A.deepEqual(slow.values,sine(1,2));
});
test('minimal freezes to the first frame and preserves layout and loop metadata',()=>{
 const meta={loop:true,periodSeconds:2,layout:{rows:2,columns:4}};
 const d=signal([3,5,1,-2,7],60,{meta,loop:true});
 const r=X.applyPolicy(d,'minimal');
 A.deepEqual(r.values,[3,3,3,3,3]);
 A.deepEqual(r.meta,meta);A.equal(r.loop,true);A.equal(r.sampleRate,60);A.equal(r.durationSeconds,5/60);
 A.deepEqual(r.adjustments.static,{applied:true,source:'first-frame',value:3});
 A.equal(r.adjustments.extrema.after,0);A.equal(r.adjustments.flashes.after,0);A.deepEqual(r.warnings,[]);
});
test('policy application is deterministic and idempotent',()=>{
 const d=signal(square(5));
 const a=X.applyPolicy(d,{mode:'reduced'}),b=X.applyPolicy(d,{mode:'reduced'});
 A.deepEqual(a,b);
 const again=X.applyPolicy({values:a.values,sampleRate:240},{mode:'reduced'});
 A.deepEqual(again.values,a.values);
 A.deepEqual(X.applyPolicy(d,'minimal'),X.applyPolicy(d,'minimal'));
 A.deepEqual(X.applyPolicy(d,'full'),X.applyPolicy(d,'full'));
});
test('invalid policy, descriptor and flash options are rejected',()=>{
 const d=signal([0,1,0]);
 for(const p of ['sometimes',{mode:'nope'},{mode:'reduced',maxAmplitude:-1},{mode:'reduced',maxOscillationHz:0},{mode:'reduced',flashLimit:1.5},{mode:'reduced',oops:1}])A.throws(()=>X.applyPolicy(d,p));
 for(const s of [null,{},{values:[]},{values:[0,NaN],sampleRate:60},{values:[0],sampleRate:0},{values:[0],sampleRate:60,oops:1},{values:[0],sampleRate:60,meta:[]},{values:[0],sampleRate:60,loop:1}])A.throws(()=>X.describeSignal(s));
 A.throws(()=>X.countFlashes(d,{oops:1}));A.throws(()=>X.countFlashes(d,{limit:1.2}));
});
test('flash counter measures 3 flashes in one second as safe and 5 as unsafe',()=>{
 const three=X.countFlashes(signal(square(3)));
 A.equal(three.flashes,3);A.equal(three.maxInWindow,3);A.equal(three.limit,3);A.equal(three.safe,true);
 near(three.times[0],1/6);near(three.times[1],.5);near(three.times[2],5/6);
 const five=X.countFlashes(signal(square(5)));
 A.equal(five.flashes,5);A.equal(five.maxInWindow,5);A.equal(five.safe,false);
 A.equal(five.limit,3);A.equal(five.windowSeconds,1);
 const flagged=X.checkFlashSafety(signal(square(5)));
 A.equal(flagged.safe,false);A.equal(flagged.reason,'flash-limit-exceeded');
 A.equal(X.checkFlashSafety(signal(square(3))).reason,null);
 // Flashes spread over two seconds never exceed three inside any one-second window.
 A.equal(X.countFlashes(signal(square(3,2))).maxInWindow,3);
 // minDelta ignores luminance ripples smaller than the requested swing.
 const ripple=signal([.05,.15,.05,.15,.05,.15],60);
 A.equal(X.countFlashes(ripple,{threshold:.1}).flashes,3);
 A.equal(X.countFlashes(ripple,{threshold:.1,minDelta:.2}).flashes,0);
 A.equal(X.countFlashes(signal([5,5,5])).flashes,0);
 A.equal(X.countFlashes(signal([5,5,5])).safe,true);
});
test('prefersReducedMotion reads caller-supplied media queries without a DOM',()=>{
 A.equal(X.prefersReducedMotion(true),true);A.equal(X.prefersReducedMotion(false),false);
 A.equal(X.prefersReducedMotion('(prefers-reduced-motion: reduce)'),true);
 A.equal(X.prefersReducedMotion('(prefers-reduced-motion: no-preference)'),false);
 A.equal(X.prefersReducedMotion('(min-width: 600px)'),false);
 A.equal(X.prefersReducedMotion({media:'(prefers-reduced-motion: reduce)',matches:true}),true);
 A.equal(X.prefersReducedMotion({media:'(prefers-reduced-motion: reduce)',matches:false}),false);
 A.equal(X.prefersReducedMotion({media:'(prefers-reduced-motion: no-preference)',matches:true}),false);
 A.equal(X.prefersReducedMotion({matches:true}),true);
 A.equal(X.prefersReducedMotion(),false);
 A.throws(()=>X.prefersReducedMotion({matches:'yes'}));
});
test('policy output is frozen and the UMD global matches CommonJS',()=>{
 A.equal(X.VERSION,1);A.deepEqual([...X.POLICIES],['full','reduced','minimal']);
 A.ok(Object.isFrozen(X.DEFAULTS));A.ok(Object.isFrozen(X.POLICIES));
 const r=X.applyPolicy(signal([0,4,0]),'reduced');
 A.ok(Object.isFrozen(r));A.ok(Object.isFrozen(r.values));A.ok(Object.isFrozen(r.adjustments));
 A.ok(Object.isFrozen(r.adjustments.extrema));A.ok(Object.isFrozen(r.adjustments.flashes));A.ok(Object.isFrozen(r.warnings));
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),ctx=vm.createContext({});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/template/src/motion-a11y.js'),'utf8'),ctx);
 A.equal(vm.runInContext('FxMotionA11y.VERSION',ctx),1);
 A.deepEqual(JSON.parse(vm.runInContext('JSON.stringify(FxMotionA11y.applyPolicy({values:[0,4,0],sampleRate:240},"reduced"))',ctx)),JSON.parse(JSON.stringify(r)));
});
test('extrema and oscillation helpers agree with independent counts',()=>{
 A.equal(X.extremaCount([0,1,0]),1);A.equal(X.extremaCount([0,1,0,-1,0]),2);A.equal(X.extremaCount([2,2,2]),0);
 near(X.oscillationHz(sine(1,1),240),1,1e-2);
 near(X.oscillationHz([0,1,0,1,0],4),1.5);
 A.equal(X.oscillationHz([1],240),0);
});
