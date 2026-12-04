'use strict';
// Layer isolation: three independently toggleable layers with own origin, timing and seed.
function run(H,A,test){
 const fresh=()=>H.defaults(),near=(a,b,e=1e-8)=>A.ok(Math.abs(a-b)<=e,a+' != '+b),at=(c,f=24)=>H.compile(c).sample(f/60);
 test('each layer owns an id, seed, order and blend and can be toggled alone',()=>{
  const c=fresh();A.deepEqual(H.LAYERS,['primary','branches','dust']);A.equal(new Set(H.LAYERS.map(k=>c.layers[k].seed)).size,3);
  for(const k of H.LAYERS){A.equal(c.layers[k].id,k);A.ok(['behind','front'].includes(c.layers[k].order));A.ok(['normal','add'].includes(c.layers[k].blend));}
  const base=at(c);
  for(const k of H.LAYERS){for(const flag of ['enabled','visible']){const x=fresh();x.layers[k][flag]=false;const q=at(x);A.equal(q.layers[k].length,0);for(const o of H.LAYERS.filter(v=>v!==k))A.deepEqual(q.layers[o],base.layers[o]);}
   const z=fresh();z.layers[k].opacity=0;const q=at(z);A.equal(q.layers[k].length,0);for(const o of H.LAYERS.filter(v=>v!==k))A.deepEqual(q.layers[o],base.layers[o]);}
 });
 test('layer origin and rotation transform only that layer',()=>{
  const base=at(fresh());
  for(const k of H.LAYERS){const x=fresh();x.layers[k].x+=20;x.layers[k].y-=7;const q=at(x);
   for(const o of H.LAYERS.filter(v=>v!==k))A.deepEqual(q.layers[o],base.layers[o]);
   for(let i=0;i<q.layers[k].length;i++){near(q.layers[k][i].x-base.layers[k][i].x,20);near(q.layers[k][i].y-base.layers[k][i].y,-7);}}
  for(const k of H.LAYERS){const x=fresh();x.layers[k].rotation=90;const q=at(x);
   for(const o of H.LAYERS.filter(v=>v!==k))A.deepEqual(q.layers[o],base.layers[o]);
   for(let i=0;i<q.layers[k].length;i++){const a=base.layers[k][i],b=q.layers[k][i];near(b.x-256,-(a.y-256));near(b.y-256,a.x-256);}}
 });
 test('layer delay shifts that layer schedule by exactly delay/FPS',()=>{
  const base=H.compile(fresh()).meta.schedule;
  for(const k of H.LAYERS){const x=fresh();x.layers[k].delayFrames=6;const s=H.compile(x).meta.schedule;
   for(const o of H.LAYERS.filter(v=>v!==k))A.deepEqual(s[o],base[o]);
   const shifted=new Map(s[k].map(e=>[e.id,e.born]));A.ok(s[k].length<=base[k].length);
   for(const e of base[k])if(shifted.has(e.id))near(shifted.get(e.id)-e.born,.1);}
 });
 test('layer seed is local; only the crack-dependent branch layer follows primary',()=>{
  const deps={primary:['primary','branches'],branches:['branches'],dust:['dust']};
  for(const k of H.LAYERS){const x=fresh();x.layers[k].seed++;const q=at(x),b=at(fresh());A.notDeepEqual(q.layers[k],b.layers[k]);
   for(const o of H.LAYERS.filter(v=>!deps[k].includes(v)))A.deepEqual(q.layers[o],b.layers[o]);}
 });
 test('layer anchor can leave the impact frame; inherit follows a missing impact',()=>{
  const c=fresh();c.layers.dust.anchor={type:'world',name:'',slot:''};c.layers.dust.x=40;c.layers.dust.y=50;c.impact.x=0;c.impact.y=0;
  const s=H.compile(c).sample(.2),b=H.compile(fresh()).sample(.2);A.equal(s.layers.dust.length,b.layers.dust.length);
  for(let i=0;i<s.layers.dust.length;i++){near(s.layers.dust[i].x-b.layers.dust[i].x,-216);near(s.layers.dust[i].y-b.layers.dust[i].y,-206);}
  const miss=fresh();miss.impact.anchor={type:'bone',name:'missing',slot:''};const m=H.compile(miss).sample(.2);A.equal(m.primitives,0);A.deepEqual(m.missing,['primary','branches','dust']);
  const world=fresh();world.impact.anchor={type:'bone',name:'missing',slot:''};world.layers.dust.anchor={type:'world',name:'',slot:''};const w=H.compile(world).sample(.2);A.deepEqual(w.missing,['primary','branches']);A.ok(w.layers.dust.length>0);
 });
 test('layer order and blend are carried per primitive',()=>{
  const c=fresh();c.layers.primary.order='behind';c.layers.primary.blend='add';c.layers.branches.order='front';c.layers.dust.blend='add';const s=at(c);
  A.ok(s.layers.primary.every(v=>v.order==='behind'&&v.blend==='add'));A.ok(s.layers.branches.every(v=>v.order==='front'));A.ok(s.layers.dust.every(v=>v.blend==='add'));
 });
 test('quality scales each layer count and budgets stay per quality',()=>{
  const counts={};for(const q of ['low','balanced','high']){const c=fresh();c.quality=q;counts[q]=H.compile(c).meta.counts;A.ok(H.compile(c).meta.primitiveBound<=H.BUDGETS[q]);}
  A.equal(counts.low.dust,8);A.equal(counts.balanced.dust,16);A.equal(counts.high.dust,24);
  A.ok(counts.low.primary<=counts.balanced.primary&&counts.balanced.primary<=counts.high.primary);
  const off=fresh();for(const l of Object.values(off.layers)){l.enabled=false;}A.equal(H.compile(off).meta.primitiveBound,0);A.equal(at(off).primitives,0);
 });
}
module.exports=run;
if(require.main===module){run(require('../assets/ground-cracks/src/ground-cracks-core.js'),require('node:assert/strict'),require('node:test').test);}
