'use strict';
// MOTION-M08 golden values: the fixture was captured from motion-choreography.js before it
// was refactored to consume FxMotion.anticipation / followThrough / hashUnit. Cues, element
// metadata and primary output must stay exactly equal; secondary value/velocity use the same
// 1e-9 absolute tolerance as the existing motion tests because followThrough re-derives the
// identical spring and terminal fade in a different floating-point order.
const {test}=require('node:test'),A=require('node:assert/strict');
const H=require('../assets/template/src/motion-choreography.js');
const GOLDEN=require('./fixtures/motion-choreography-golden.json');
const near=(a,b,e=1e-9)=>A.ok(Math.abs(a-b)<=e,`${a} != ${b} (tol ${e})`);
for(const g of GOLDEN.cases)test('golden output preserved: '+g.name,()=>{
 const p=H.compile(g.config);
 A.deepEqual(p.cues,g.cues);
 A.deepEqual(p.elements,g.elements);
 for(const s of g.samples){
  const r=p.sample(s.t);
  A.deepEqual(r.primary,s.primary);
  A.equal(r.secondary.length,s.secondary.length);
  for(let i=0;i<r.secondary.length;i++){
   near(r.secondary[i].value,s.secondary[i].value);
   near(r.secondary[i].velocity,s.secondary[i].velocity);
  }
 }
});
