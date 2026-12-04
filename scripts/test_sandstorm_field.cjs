'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const F=()=>require('../assets/sandstorm/src/sandstorm-field.js');
test('seeded PRNG is deterministic, order independent and bounded',()=>{
 const Fx=F(),a=Fx.rng(6041),b=Fx.rng(6041),c=Fx.rng(6042);
 const first=Array.from({length:8},()=>a());
 assert.deepEqual(Array.from({length:8},()=>b()),first);
 assert.notDeepEqual(Array.from({length:8},()=>c()),first);
 assert.ok(first.every(v=>Number.isFinite(v)&&v>=0&&v<1));
 const d=F().rng(6041);assert.deepEqual(Array.from({length:8},()=>d()),first);
 assert.throws(()=>Fx.rng(NaN),/AIR-06/);
});
test('value noise is deterministic, smooth and independent of sample order',()=>{
 const Fx=F(),seed=1234,points=[[0,0],[13.2,12.7],[-53.1,-18.9],[89.4,31.2],[176.5,0]];
 const sample=()=>points.map(([x,y])=>Fx.noise(seed,x,y));
 const expected=sample();sample();assert.deepEqual(sample(),expected);
 assert.ok(expected.every(v=>Number.isFinite(v)&&v>=0&&v<1));
 assert.notDeepEqual(points.map(([x,y])=>Fx.noise(seed+1,x,y)),expected);
 assert.equal(Fx.noise(seed,3,4),Fx.noise(seed,3,4));
 for(const [x,y] of points){
  const at=Fx.noise(seed,x,y);
  assert.ok(Math.abs(Fx.noise(seed,x+1e-6,y)-at)<1e-3);
  assert.ok(Math.abs(Fx.noise(seed,x,y+1e-6)-at)<1e-3);
 }
 assert.throws(()=>Fx.noise(seed,NaN,0),/AIR-06/);
});
test('hash is a stable FNV-1a variant and changes with every identifier',()=>{
 const Fx=F();assert.equal(Fx.hash('grains'),Fx.hash('grains'));
 assert.notEqual(Fx.hash('grains'),Fx.hash('haze'));
 assert.equal(Fx.hash(''),0x811c9dc5|0);
 assert.ok(Number.isInteger(Fx.hash('x'.repeat(500))));
 assert.throws(()=>Fx.hash(1),/AIR-06/);
});
test('toroidal wrap and signed delta stay in the authored period',()=>{
 const Fx=F();
 assert.equal(Fx.wrap(-1,10),9);assert.equal(Fx.wrap(11,10),1);assert.equal(Fx.wrap(0,10),0);
 assert.equal(Fx.delta(1,9,10),2);assert.equal(Fx.delta(9,1,10),-2);assert.equal(Fx.delta(3,3,10),0);
 for(const v of [-31.5,-.1,0,.1,31.5]){const w=Fx.wrap(v,10);assert.ok(w>=0&&w<10);assert.ok(Math.abs(Fx.delta(v,0,10))<=5);}
 assert.throws(()=>Fx.wrap(1,0),/AIR-06/);assert.throws(()=>Fx.delta(1,2,-1),/AIR-06/);assert.throws(()=>Fx.wrap(NaN,1),/AIR-06/);
});
test('authored clock wraps exact frame multiples and rejects invalid periods',()=>{
 const Fx=F();
 assert.equal(Fx.phaseSeconds(2,120),0);
 assert.equal(Fx.phaseSeconds(0,120),0);
 assert.ok(Math.abs(Fx.phaseSeconds(1/60,120)-1/60)<1e-12);
 assert.ok(Math.abs(Fx.phaseSeconds(-1/60,120)-(119/60))<1e-12);
 assert.ok(Math.abs(Fx.phaseSeconds(2.5,120)-.5)<1e-12);
 for(const frames of [0,3601,1.5])assert.throws(()=>Fx.phaseSeconds(0,frames),/AIR-06/);
 assert.throws(()=>Fx.phaseSeconds(NaN,120),/AIR-06/);
});
test('gust vector is an exact unit vector for cardinal and diagonal angles',()=>{
 const Fx=F();
 assert.deepEqual(Fx.windVector(0),{x:1,y:0});
 assert.ok(Math.abs(Fx.windVector(90).x-Math.cos(Math.PI/2))<1e-15&&Math.abs(Fx.windVector(90).y-1)<1e-15);
 assert.ok(Math.abs(Fx.windVector(180).x+1)<1e-15);
 assert.ok(Math.abs(Fx.windVector(-90).y+1)<1e-15);
 for(const degrees of [-80,5,45,80]){const v=Fx.windVector(degrees);assert.ok(Math.abs(Math.hypot(v.x,v.y)-1)<1e-15);}
 assert.throws(()=>Fx.windVector(NaN),/AIR-06/);
});
