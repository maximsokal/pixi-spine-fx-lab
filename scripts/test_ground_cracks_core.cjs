'use strict';
function run(H,C,A,test){
 const copy=x=>JSON.parse(JSON.stringify(x)),near=(a,b,t=1e-8)=>A.ok(Math.abs(a-b)<=t,a+' != '+b);
 const flat=(c,y)=>{c.defaultValue=y;for(const k of c.keys)k.y=y;};
 const at=(c,f=12)=>H.compile(c).sample(f/60),fresh=()=>H.defaults();
 test('defaults, strict JSON roundtrip and immutable compile snapshot',()=>{
  const c=fresh(),p=H.compile(c);A.equal(H.VERSION,1);A.equal(H.FPS,60);A.equal(H.FRAMES,40);A.deepEqual(H.LAYERS,['primary','branches','dust']);A.equal(c.mainBranches,5);A.equal(c.seed,1187);A.equal(p.meta.frames,40);A.deepEqual(H.normalize(copy(c)),p.settings);
  A.ok(Object.isFrozen(p.settings)&&Object.isFrozen(p.meta.schedule.primary[0]));c.mainBranches=0;A.ok(p.meta.counts.primary>0);
  for(const mutate of [v=>v.schemaVersion=2,v=>v.mode='loop',v=>v.durationFrames=41,v=>v.totalReach=NaN,v=>v.mainBranches=1.2,v=>v.extra=1,v=>v.layers.primary.id='dust',v=>v.layers.dust.seed=2147483648,v=>v.curves.crackGrowth.domain='particleAge',v=>v.palettes.primary.domain='particleAge',v=>delete v.curves.widthTaper.keys[0],v=>v.curves.crackGrowth.keys[0].y=.2]){const x=fresh();mutate(x);A.throws(()=>H.compile(x));}
  for(const t of [-1,Infinity,NaN])A.throws(()=>p.sample(t));
 });
 test('deterministic schedule, growth onset, hold and seek parity',()=>{
  const p=H.compile(fresh()),m=p.meta;A.equal(m.counts.primary,m.schedule.primary.length);A.equal(new Set(m.schedule.primary.map(x=>x.id)).size,m.counts.primary);
  A.ok(m.schedule.primary.every(x=>x.born>=0));
  A.ok(p.sample(.2).layers.primary.length>0);A.ok(p.sample(.2).layers.branches.length>0);
  A.equal(p.sample(39/60).layers.primary.length,m.counts.primary);
  const x=p.sample(.217);p.sample(.5);p.sample(.03);A.deepEqual(p.sample(.217),x);
  for(let i=0;i<20;i++)A.deepEqual(p.sample(i/30),p.sample(4*i/120));
  A.deepEqual(p.sample(10),p.sample(39/60));
  A.throws(()=>p.sample(-5));
 });
 test('segment geometry follows totalReach, angularSpread, width and segmentGap',()=>{
  const reach=(c)=>{const s=H.compile(c).sample(39/60);return Math.max(...['primary','branches'].flatMap(k=>s.layers[k].map(v=>Math.hypot(v.x-256,v.y-256))))};
  const base=fresh();A.ok(reach(base)>0);const far=fresh();far.totalReach=300;far.mainBranches=3;A.ok(reach(far)>reach(base));
  const narrow=fresh();narrow.angularSpread=0;const range=c=>{const a=H.compile(c).sample(.5).layers.primary.map(v=>v.rotation);return Math.max(...a)-Math.min(...a)};
  A.ok(range(narrow)<1.5);
  const wide=fresh();wide.angularSpread=360;wide.mainBranches=4;A.ok(range(wide)>4);
  const thick=fresh();thick.crackWidth=8;const a=H.compile(fresh()).sample(.5).layers.primary[0],b=H.compile(thick).sample(.5).layers.primary[0];near(b.width0,a.width0*2,1e-9);
  const gap=fresh();gap.segmentGap=24;A.ok(H.compile(gap).meta.counts.primary<H.compile(fresh()).meta.counts.primary);
  const many=fresh();many.mainBranches=8;many.quality='high';A.ok(H.compile(many).meta.counts.primary>H.compile(fresh()).meta.counts.primary);
 });
 test('branch spacing, probability,density, distribution and no emitter straight lines',()=>{
  const p=H.compile(fresh()),m=p.meta;
  const branches=m.schedule.branches.filter(x=>x.parent!==null);A.ok(branches.length>0);
  A.ok(branches.every(x=>x.parent.startsWith('primary-')&&x.attachDistance>=p.settings.branchMinGap-1e-9));
  const s=p.sample(.5),first=new Map();for(const v of s.layers.branches)if(!first.has(v.id.split('-').slice(0,-1).join('-')))first.set(v.id.split('-').slice(0,-1).join('-'),v);
  A.ok([...first.values()].every(v=>Math.hypot(v.x-256,v.y-256)>1));
  const none=fresh();none.branchProbability=0;A.equal(H.compile(none).meta.counts.branches,0);
  const all=fresh();all.branchProbability=1;all.mainBranches=3;A.ok(H.compile(all).meta.counts.branches>p.meta.counts.branches);
  const dense=fresh();flat(dense.curves.branchDensity,0);A.equal(H.compile(dense).meta.counts.branches,0);
  const wide=fresh();wide.branchMinGap=60;A.ok(H.compile(wide).meta.schedule.branches.filter(x=>x.parent).every(x=>x.attachDistance%60===0||x.attachDistance>=60));
  const dirs={};for(const d of ['even','random','clustered']){const c=fresh();c.distribution=d;dirs[d]=H.compile(c).meta.schedule.primary.map(x=>x.pathId)}
  A.notDeepEqual(H.compile({...fresh(),distribution:'random'}).sample(.4),H.compile({...fresh(),distribution:'even'}).sample(.4));
 });
 test('spatial and time jitter, seed and irregularity change geometry deterministically',()=>{
  const base=H.compile(fresh()).sample(.4);
  for(const [key,value] of [['edgeIrregularity',.9],['spatialJitter',.4],['seed',99],['timeJitter',.4]]){
   const c=fresh();c[key]=value;const q=H.compile(c).sample(.4);if(key==='timeJitter')A.deepEqual(q,H.compile(c).sample(.4));else A.notDeepEqual(q,base);
  }
  const j=fresh();j.timeJitter=.4;const born=H.compile(j).meta.schedule.primary.map(x=>x.born);A.ok(new Set(born.map(x=>x.toFixed(6))).size>1);
 });
 test('independent layers: toggle, origin, delay, seed, opacity, blend and order',()=>{
  const c=fresh(),base=at(c);
  for(const k of H.LAYERS){const x=fresh();x.layers[k].enabled=false;const q=at(x);A.equal(q.layers[k].length,0);for(const other of H.LAYERS.filter(v=>v!==k))A.deepEqual(q.layers[other],base.layers[other]);}
  for(const k of H.LAYERS){const x=fresh();x.layers[k].x+=20;x.layers[k].y-=7;const q=at(x);for(const other of H.LAYERS.filter(v=>v!==k))A.deepEqual(q.layers[other],base.layers[other]);
   for(let i=0;i<Math.min(5,q.layers[k].length);i++){near(q.layers[k][i].x-base.layers[k][i].x,20);near(q.layers[k][i].y-base.layers[k][i].y,-7);}}
  for(const k of H.LAYERS){const x=fresh();x.layers[k].delayFrames=25;const q=at(x,.12);A.equal(q.layers[k].length,0);for(const other of H.LAYERS.filter(v=>v!==k))A.deepEqual(q.layers[other],at(fresh(),.12).layers[other]);}
  const deps={primary:['primary','branches'],branches:['branches'],dust:['dust']};
  for(const k of H.LAYERS){const x=fresh();x.layers[k].seed++;const q=at(x,24),b=at(fresh(),24);A.notDeepEqual(q.layers[k],b.layers[k]);for(const other of H.LAYERS.filter(v=>!deps[k].includes(v)))A.deepEqual(q.layers[other],b.layers[other]);}
  const d=fresh();d.layers.primary.opacity=.5;near(at(d).layers.primary[0].rgba[3],base.layers.primary[0].rgba[3]*.5);
  const o=fresh();o.layers.primary.order='behind';o.layers.branches.blend='add';const q=at(o);A.ok(q.layers.primary.every(x=>x.order==='behind'));A.ok(q.layers.branches.every(x=>x.blend==='add'));
  const all=fresh();for(const l of Object.values(all.layers))l.visible=false;A.equal(H.compile(all).meta.primitiveBound,0);A.equal(at(all).primitives,0);
 });
 test('impact anchor resolution and missing-anchor isolation',()=>{
  const c=fresh();c.impact.anchor={type:'bone',name:'hip',slot:''};const p=H.compile(c);
  const absent=p.sample(.2);A.deepEqual(absent.missing,['primary','branches','dust']);A.equal(absent.primitives,0);
  const base=H.compile(fresh()).sample(.2),present=p.sample(.2,{impact:{x:100,y:200,rotation:0,scale:2}});
  A.equal(present.missing.length,0);near(present.layers.primary[0].x,100+(base.layers.primary[0].x-256)*2,1e-6);near(present.layers.primary[0].y,200+(base.layers.primary[0].y-256)*2,1e-6);
  const w=fresh();w.impact.anchor={type:'world',name:'',slot:''};A.deepEqual(H.compile(w).sample(.2),base);
 });
 test('quality budgets and deterministic rejection',()=>{
  const counts={};for(const q of ['low','balanced','high']){const c=fresh();c.quality=q;const p=H.compile(c);counts[q]=p.meta.counts.primary;A.ok(p.meta.primitiveBound<=H.BUDGETS[q]);}
  A.ok(counts.low<=counts.balanced&&counts.balanced<=counts.high);
  const over=fresh();over.quality='low';over.mainBranches=20;over.branchProbability=1;A.throws(()=>H.compile(over),/budget/);
  over.layers.primary.enabled=false;over.layers.branches.enabled=false;over.layers.dust.enabled=false;A.equal(H.compile(over).meta.primitiveBound,0);
  const off=fresh();off.quality='high';off.mainBranches=20;for(const l of Object.values(off.layers))l.enabled=false;A.equal(H.compile(off).meta.primitiveBound,0);
 });
 test('curve binding affects only its layer and palette isolation',()=>{
  const base=H.compile(fresh()).sample(.2);
  const fast=fresh();fast.curves.crackGrowth.keys[1].y=1;const q=H.compile(fast).sample(.1);A.ok(q.layers.primary.length>H.compile(fresh()).sample(.1).layers.primary.length);
  const wide=fresh();flat(wide.curves.widthTaper,1);const tip=H.compile(wide).sample(39/60).layers.primary.at(-1);const tipBase=H.compile(fresh()).sample(39/60).layers.primary.at(-1);A.ok(tip.width1>tipBase.width1);
  const d=fresh();d.palettes.dust.stops[0].rgba=[20,30,40,.5];A.notDeepEqual(H.compile(d).sample(.2).layers.dust,H.compile(fresh()).sample(.2).layers.dust);A.deepEqual(H.compile(d).sample(.2).layers.primary,base.layers.primary);
  const p=fresh();p.palettes.primary.stops[0].rgba=[1,2,3,1];A.notDeepEqual(H.compile(p).sample(.2).layers.primary,H.compile(fresh()).sample(.2).layers.primary);A.deepEqual(H.compile(p).sample(.2).layers.dust,H.compile(fresh()).sample(.2).layers.dust);
 });
 test('crack tips taper and stay finite at authored extremes',()=>{
  const p=H.compile(fresh()),s=p.sample(39/60),first=new Map(),last=new Map();for(const v of s.layers.primary){const id=v.id.split('-').slice(0,2).join('-');if(!first.has(id))first.set(id,v);last.set(id,v);}A.ok([...last].every(([id,v])=>v.width1<=first.get(id).width0*.25));
  const c=fresh();c.quality='high';c.mainBranches=4;c.totalReach=180;c.segmentGap=14;c.branchProbability=.4;c.branchMinGap=8;c.edgeIrregularity=1;c.spatialJitter=.45;c.timeJitter=.45;
  const q=H.compile(c);for(let i=0;i<40;i++){const z=q.sample(i/60);A.ok(z.primitives<=q.meta.primitiveBound);A.deepEqual(JSON.parse(JSON.stringify(z)),z);A.ok(['primary','branches','dust'].every(k=>z.layers[k].every(v=>Number.isFinite(v.x)&&Number.isFinite(v.y))));}
 });
}
module.exports=run;
if(require.main===module){run(require('../assets/ground-cracks/src/ground-cracks-core.js'),require('../assets/template/src/curve-core.js'),require('node:assert/strict'),require('node:test').test);}
