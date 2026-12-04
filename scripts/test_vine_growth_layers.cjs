'use strict';
// EARTH-05 layer contract: three independent layers with own XY, timing, seed.
const H=require('../assets/vine-growth/src/vine-core.js'),A=require('node:assert/strict'),{test}=require('node:test');
const clone=v=>JSON.parse(JSON.stringify(v)),at=c=>H.compile(c).sample(30/60),same=(a,b)=>A.deepEqual(a,b);
test('each layer toggles independently and all-off removes the whole effect',()=>{
 const s=at(H.defaults());A.ok(s.vine.length&&s.branches.length&&s.leaves.length);
 for(const k of H.LAYERS){
  const c=H.defaults();c.layers[k].enabled=false;const q=at(c);
  A.equal(q[k].length,0,k+' disabled');
  for(const other of H.LAYERS.filter(x=>x!==k))same(q[other],s[other],k+' keeps '+other);
 }
 const off=H.defaults();for(const k of H.LAYERS)off.layers[k].enabled=false;
 const q=at(off);A.deepEqual([q.vine,q.branches,q.leaves],[[],[],[]]);
});
test('visible and opacity gate only their own layer',()=>{
 for(const k of H.LAYERS){
  const c=H.defaults();c.layers[k].visible=false;const q=at(c);A.equal(q[k].length,0);
  for(const other of H.LAYERS.filter(x=>x!==k))same(q[other],at(H.defaults())[other]);
 }
 const s=at(H.defaults()),c=H.defaults();c.layers.vine.opacity=.25;const q=at(c);
 A.equal(q.vine[0].rgba[3],s.vine[0].rgba[3]*.25);
 same(q.branches,s.branches);same(q.leaves,s.leaves);
});
test('layer XY offsets translate only that layer geometry',()=>{
 const s=at(H.defaults());
 for(const k of H.LAYERS){
  const c=H.defaults();c.layers[k].x=17;c.layers[k].y=-9;const q=at(c);
  A.equal(q[k].length,s[k].length);
  for(let i=0;i<q[k].length;i++){
   if(k==='leaves'){A.equal(q[k][i].x,s[k][i].x+17);A.equal(q[k][i].y,s[k][i].y-9);}
   else{A.deepEqual(q[k][i].positions,s[k][i].positions.map((v,j)=>v+(j%2?-9:17)));A.deepEqual(q[k][i].sections.map(x=>[x.x,x.y]),s[k][i].sections.map(x=>[x.x+17,x.y-9]));}
  }
  for(const other of H.LAYERS.filter(x=>x!==k))same(q[other],s[other]);
 }
});
test('layer delay shifts only that layer timeline',()=>{
 const s=at(H.defaults()),c=H.defaults();c.layers.branches.delayFrames=10;
 const q=H.compile(c).sample(30/60);
 A.equal(q.branches.length,0);same(q.vine,s.vine);same(q.leaves,s.leaves);
 const d=H.compile(c).sample(36/60);A.ok(d.branches.length>0);
 const v=H.defaults();v.layers.vine.delayFrames=6;const r=H.compile(v).sample(1/60);A.equal(r.vine.length,0);
});
test('layer seed changes only that layer and preserves determinism',()=>{
 const s=at(H.defaults());
 for(const k of H.LAYERS){
  const c=H.defaults();c.layers[k].seed+=101;const p=H.compile(c),q=p.sample(30/60);
  A.notDeepEqual(q[k],s[k],k+' seed');
  for(const other of H.LAYERS.filter(x=>x!==k))same(q[other],s[other]);
  A.deepEqual(p.sample(30/60),q);p.sample(2);A.deepEqual(p.sample(30/60),q);
 }
});
test('blend, order and palette are per-layer',()=>{
 const s=at(H.defaults());
 const c=H.defaults();c.layers.vine.blend='add';c.layers.branches.order='behind';c.layers.leaves.order='behind';
 const q=at(c);A.equal(q.vine[0].blend,'add');A.equal(q.branches[0].order,'behind');A.equal(q.leaves[0].order,'behind');
 A.equal(q.vine[0].order,'front');
 const p=H.defaults();p.palettes.branches.stops.forEach(x=>x.rgba=[255,0,0,1]);const r=at(p);
 A.notDeepEqual(r.branches,s.branches);same(r.vine,s.vine);same(r.leaves,s.leaves);
});
