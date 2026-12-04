'use strict';
// EARTH-02 layer contract: three independently toggleable layers with own XY,
// timing offset, seed and palette.
const F=require('../assets/rock-fracture/src/fracture-core.js'),Au=require('../assets/rock-fracture/src/fracture-authoring.js'),L=require('../assets/rock-fracture/src/fracture-layers.js'),A=require('node:assert/strict'),{test}=require('node:test');
const clone=v=>JSON.parse(JSON.stringify(v));
const plan=(s={},a={},l={})=>L.compile({...F.defaults(),...s},{...Au.defaults(),...a},{...L.defaults(),...l});
const at=(s,a,l)=>plan(s,a,l).sample(30/60);
const same=(a,b)=>A.deepEqual(a,b);
test('each layer toggles independently and all-off removes the whole effect',()=>{
 const s=at();A.ok(s.chunks.length&&s.chips.length&&s.dust.length);
 for(const k of L.IDS){
  const l=L.defaults();l.layers[k].enabled=false;const q=at({}, {}, l);
  A.equal(q[k].length,0,k+' disabled');
  for(const other of L.IDS.filter(x=>x!==k))same(q[other],s[other],k+' keeps '+other);
 }
 const off=L.defaults();for(const k of L.IDS)off.layers[k].enabled=false;
 const q=at({}, {}, off);A.deepEqual([q.chunks,q.chips,q.dust],[[],[],[]]);
});
test('visible and opacity gate only their own layer',()=>{
 for(const k of L.IDS){
  const l=L.defaults();l.layers[k].visible=false;const q=at({}, {}, l);A.equal(q[k].length,0);
  for(const other of L.IDS.filter(x=>x!==k))same(q[other],at()[other]);
 }
 const s=at(),l=L.defaults();l.layers.chunks.opacity=.25;const q=at({}, {}, l);
 A.equal(q.chunks[0].rgba[3],s.chunks[0].rgba[3]*.25);
 same(q.chips,s.chips);same(q.dust,s.dust);
});
test('layer XY offsets translate only that layer geometry',()=>{
 const s=at();
 for(const k of L.IDS){
  const l=L.defaults();l.layers[k].x=17;l.layers[k].y=-9;const q=at({}, {}, l);
  A.equal(q[k].length,s[k].length);
  for(let i=0;i<q[k].length;i++){A.ok(Math.abs(q[k][i].x-(s[k][i].x+17))<1e-9);A.ok(Math.abs(q[k][i].y-(s[k][i].y-9))<1e-9);}
  for(const other of L.IDS.filter(x=>x!==k))same(q[other],s[other]);
 }
});
test('layer delay shifts only that layer timeline',()=>{
 const s=at();
 for(const k of L.IDS){
  const l=L.defaults();l.layers[k].delayFrames=39;const q=at({}, {}, l);
  A.equal(q[k].length,0,k+' delayed');
  for(const other of L.IDS.filter(x=>x!==k))same(q[other],s[other]);
 }
 const l=L.defaults();l.layers.chips.delayFrames=10;const p=plan({}, {}, l);
 A.equal(p.sample(30/60).chips.length,s.chips.length);A.equal(p.sample(2/60).chips.length,0);
 const late=plan({}, {}, l).sample(12/60);A.ok(late.chips.length>0);
 const end=L.defaults();end.layers.chunks.delayFrames=39;A.equal(plan({}, {}, end).sample(0).chunks.length,0);
});
test('layer seed changes only that layer and preserves determinism',()=>{
 const s=at();
 for(const k of L.IDS){
  const l=L.defaults();l.layers[k].seed+=101;const p=plan({}, {}, l),q=p.sample(30/60);
  A.notDeepEqual(q[k],s[k],k+' seed');
  for(const other of L.IDS.filter(x=>x!==k))same(q[other],s[other]);
  A.deepEqual(p.sample(30/60),q);p.sample(2/60);A.deepEqual(p.sample(30/60),q);
 }
});
test('palette is per-layer',()=>{
 const s=at(),l=L.defaults();l.layers.chips.palette.stops.forEach(x=>x.rgba=[255,0,0,1]);
 const q=at({}, {}, l);
 A.notDeepEqual(q.chips,s.chips);same(q.chunks,s.chunks);same(q.dust,s.dust);
});
test('chip and dust controls affect only their own layer',()=>{
 const s=at();
 const noChips=L.defaults();noChips.chipPieces=0;const a=at({}, {}, noChips);A.equal(a.chips.length,0);same(a.chunks,s.chunks);same(a.dust,s.dust);
 const bigChips=L.defaults();bigChips.chipSizePx=18;const b=at({}, {}, bigChips);A.notDeepEqual(b.chips.map(x=>x.vertices),s.chips.map(x=>x.vertices));same(b.chunks,s.chunks);same(b.dust,s.dust);
 const noDust=L.defaults();noDust.dustCount=0;const c=at({}, {}, noDust);A.equal(c.dust.length,0);same(c.chunks,s.chunks);same(c.chips,s.chips);
 const wideDust=L.defaults();wideDust.dustRadiusPx=40;const d=at({}, {}, wideDust);A.notDeepEqual(d.dust,s.dust);same(d.chunks,s.chunks);same(d.chips,s.chips);
});
test('strict layer validation rejects bad versions, ids, ranges, seeds and palettes',()=>{
 for(const mutate of [l=>l.schemaVersion=2,l=>delete l.layers.dust,l=>l.layers.chunks.id='chips',l=>l.layers.chunks.enabled=1,l=>l.layers.chunks.x=1025,l=>l.layers.chunks.seed=1.5,l=>l.layers.chunks.delayFrames=40,l=>l.layers.chunks.opacity=2,l=>l.chipPieces=1.5,l=>l.chipSizePx=3,l=>l.dustCount=49,l=>l.dustRadiusPx=0,l=>l.layers.chunks.palette.domain='effectTime',l=>l.extra=1]){
  const l=L.defaults();mutate(l);A.throws(()=>plan({}, {}, l),/EARTH-02|Invalid FX color/,String(mutate));
 }
 const sparse=L.defaults();sparse.layers.chunks.palette.stops=new Array(2);A.throws(()=>plan({}, {}, sparse),/EARTH-02/);
 A.throws(()=>L.normalize({}),/EARTH-02/);
 for(const t of [-1,NaN,L.END+.01,'0'])A.throws(()=>plan().sample(t),/EARTH-02/);
});
test('terminal frame is empty and seek is deterministic',()=>{
 const p=plan(),first=p.sample(.4);p.sample(.1);p.sample(.6);A.deepEqual(p.sample(.4),first);
 const end=p.sample(F.END);A.deepEqual([end.chunks,end.chips,end.dust],[[],[],[]]);
});
