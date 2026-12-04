'use strict';
// EARTH-02 phase pose and per-layer clock; the Spine pose itself stays in the
// shared EARTH-01 pose module.
const P=require('../assets/rock-fracture/src/fracture-pose.js'),A=require('node:assert/strict'),{test}=require('node:test');
const near=(a,b)=>A.ok(Math.abs(a-b)<1e-12,a+' != '+b);
test('three Blueprint phases are ordered and partition the normalized timeline',()=>{
 A.deepEqual(P.PHASES.map(p=>[p.id,p.at]),[['fracture',0],['separate',.3],['fall',1]]);
 A.deepEqual(P.phaseAt(0),{fracture:1,separate:0,fall:0});
 A.deepEqual(P.phaseAt(.3),{fracture:0,separate:1,fall:0});
 const mid=P.phaseAt(.65);near(mid.fracture,0);near(mid.separate,.5);near(mid.fall,.5);
 A.deepEqual(P.phaseAt(1),{fracture:0,separate:0,fall:1});
 let prior=-1;for(let i=0;i<=100;i++){const p=P.phaseAt(i/100),sum=p.fracture+p.separate+p.fall;near(sum,1);A.ok(p.fall>=prior);prior=p.fall;}
 for(const t of [-1,1.01,NaN,Infinity,'0'])A.throws(()=>P.phaseAt(t),/EARTH-02/);
});
test('layer clock offsets one layer without clamping the shared timeline',()=>{
 near(P.layerClock(.5,0),.5);near(P.layerClock(.5,2),.5-2/60);near(P.layerClock(0,39),-39/60);
 for(const [t,d] of [[-.01,0],[P.END+.01,0],[NaN,0],[.5,-1],[.5,1.5],[.5,40]])A.throws(()=>P.layerClock(t,d),/EARTH-02/);
});
test('pose options validate against the supplied asset and stay frozen',()=>{
 const o=P.options({animation:'idle',skin:'default',speed:1,visible:true},{animations:['idle'],skins:['default']});
 A.deepEqual(o,{animation:'idle',skin:'default',speed:1,visible:true});A.ok(Object.isFrozen(o));
 A.throws(()=>P.options({animation:'missing',skin:'',speed:1,visible:true},{animations:['idle'],skins:[]}),/pose/);
 A.throws(()=>P.options({animation:'',skin:'',speed:5,visible:true},null),/pose/);
 A.throws(()=>P.options({animation:'',skin:'',speed:1,visible:'yes'},null),/pose/);
});
test('absolute export seek keeps advancing past the one-shot while preview seek clamps',()=>{
 const opts={animation:'',skin:'',speed:1,visible:true};
 A.equal(P.seekAbsolute(null,90/60,opts),90/60);A.equal(P.seek(null,90/60,opts),P.END);
 A.equal(P.seekAbsolute(null,0,opts),0);A.equal(P.seek(null,-1,opts),0);
 for(const t of [-1,NaN,3600])A.throws(()=>P.seekAbsolute(null,t,opts),/pose/);
 A.equal(P.invalidate(null),undefined);
});
