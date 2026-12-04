'use strict';
// Pure EARTH-05 acceptance; no GPU, DOM or wall-clock dependency.
const fs=require('node:fs'),path=require('node:path');
function blueprint(){
 const md=fs.readFileSync(path.join(__dirname,'../references/fx/earth/vine-growth.md'),'utf8'),m=/```json\n([\s\S]*?)\n```/.exec(md);
 if(!m)throw Error('Vine Growth Blueprint JSON missing');
 return JSON.parse(m[1]);
}
function suite(H,A,test){
 const clone=v=>JSON.parse(JSON.stringify(v)),near=(a,b,e=1e-6)=>A.ok(Math.abs(a-b)<=e,a+' != '+b),at=(p,f)=>p.sample(f/60);
 const all=s=>[...s.vine,...s.branches,...s.leaves],verts=s=>all(s).reduce((n,r)=>n+(r.kind==='leaf'?4:r.positions.length/2),0);
 test('canonical 40-frame one-shot: phases, contact times, deterministic endpoints',()=>{
  const p=H.compile(H.defaults());
  A.equal(p.meta.frames,40);A.equal(p.meta.loop,false);A.deepEqual(p.meta.phases,[{id:'extend',at:0},{id:'branch',at:.5},{id:'hold',at:1}]);
  A.equal(p.meta.branchCount,6);A.equal(p.meta.leafCount,8);A.equal(p.meta.primitiveBound,15);A.equal(p.meta.vertexBound,346);
  near(p.meta.routeLength,181.72694596127596,1e-9);
  A.deepEqual(p.meta.branchContacts.map(b=>b.u),[.1606365869009852,.3222226306026266,.48692398824792293,.656261037153194,.8206525544141299,.9982973517703495]);
  A.ok(p.meta.branchContacts.every((b,i)=>i===0||b.time>p.meta.branchContacts[i-1].time));
  A.ok(p.meta.leafContacts.every((l,i)=>i===0||l.time>p.meta.leafContacts[i-1].time));
  A.equal(all(at(p,0)).length,0);A.equal(all(at(p,39)).length,0);A.equal(all(at(p,80)).length,0);
  A.ok(at(p,20).vine.length===1);
  A.ok(Object.isFrozen(p.settings));A.ok(Object.isFrozen(p.settings.layers.vine));A.ok(Object.isFrozen(p.meta.branchContacts[0]));
 });
 test('Blueprint parameter keys, defaults, ranges, curves and palettes are mirrored exactly',()=>{
  const b=blueprint(),c=H.defaults(),keys=b.parameters.map(p=>p.key);
  A.equal(keys.length,13);A.deepEqual(Object.keys(b.exportMapping.parameterMap),keys);
  A.equal(b.effectId,'fx.earth.vine-growth');A.equal(b.presetSchemaVersion,1);
  for(const p of b.parameters){
   A.ok(Object.hasOwn(c,p.key),'missing '+p.key);A.deepEqual(c[p.key],p.default,'default '+p.key);
   if(p.type==='enum'){A.ok(p.choices.includes(p.default),p.key);A.throws(()=>H.normalize({...c,[p.key]:'invalid'}),undefined,p.key);}
   else{A.throws(()=>H.normalize({...c,[p.key]:p.min-1}),undefined,p.key+' min');A.throws(()=>H.normalize({...c,[p.key]:p.max+1}),undefined,p.key+' max');A.equal(H.normalize({...c,[p.key]:p.min})[p.key],p.min);A.equal(H.normalize({...c,[p.key]:p.max})[p.key],p.max);}
   A.equal(b.exportMapping.parameterMap[p.key],'settings.'+p.key);
  }
  A.deepEqual(b.curves.map(x=>x.key),Object.keys(c.curves));A.deepEqual(b.layers.map(x=>x.id),H.LAYERS);
  for(const cv of b.curves)A.deepEqual(c.curves[cv.key].keys.map(k=>[k.x,k.y]),cv.keys,'curve '+cv.key);
  A.deepEqual(b.palettes.map(x=>x.key),['vineColor','branchesColor','leavesColor']);
  for(const [i,k] of H.LAYERS.entries())A.deepEqual(c.palettes[k].stops.map(s=>s.rgba.slice(0,3)),b.palettes[i].defaultStops.map(x=>[parseInt(x.slice(1,3),16),parseInt(x.slice(3,5),16),parseInt(x.slice(5,7),16)]));
 });
 test('strict validation rejects versions, modes, ranges, bindings, sparse arrays, anchors and time',()=>{
  for(const mutate of [c=>c.schemaVersion=2,c=>c.mode='loop',c=>c.quality='ultra',c=>c.distribution='poisson',c=>c.root.type='bone',c=>c.root.space='local',c=>c.vineLength=10,c=>c.baseWidth=36,c=>c.branchGap=4,c=>c.branchCountLimit=41,c=>c.leafSpacing=2,c=>c.spatialJitter=.5,c=>c.timeJitter=-.01,c=>c.seed=1.5,c=>c.seed=2147483648,c=>c.durationFrames=5,c=>c.durationFrames=3601,c=>c.layers.vine.seed=.5,c=>c.layers.vine.opacity=2,c=>c.layers.vine.blend='screen',c=>c.layers.vine.order='middle',c=>c.curves.growth.domain='particleAge',c=>c.curves.widthTaper.keys[1].y=1.5,c=>c.curves.growth.keys[0].y=.1,c=>c.palettes.leaves.domain='effectTime',c=>delete c.layers.vine,c=>delete c.root,c=>c.extra=1]){
   const d=H.defaults();mutate(d);A.throws(()=>H.compile(d),undefined,String(mutate));
  }
  const sp=H.defaults();sp.curves.growth.keys=new Array(3);A.throws(()=>H.compile(sp));
  const p=H.compile(H.defaults());for(const t of [NaN,Infinity,-1,3601])A.throws(()=>p.sample(t));
  A.throws(()=>p.sample(NaN,{}));A.throws(()=>H.compile({}));
 });
 test('growth is monotone arc length along the route with true endpoint taper',()=>{
  const p=H.compile(H.defaults());let prior=0;
  for(const f of [2,5,10,20,30,38]){const s=at(p,f),r=s.vine[0];A.ok(r);const len=r.sections.at(-1).distance;A.ok(len>prior);prior=len;}
  const r=at(p,20).vine[0];near(r.sections[0].distance,0);A.ok(r.sections.at(-1).distance< p.meta.routeLength);
  A.ok(r.sections[0].width<r.sections[Math.floor(r.sections.length/4)].width);A.ok(r.sections.at(-1).width<r.sections[Math.floor(r.sections.length/2)].width);
  for(let i=1;i<r.sections.length;i++){const d=r.sections[i].distance-r.sections[i-1].distance;A.ok(d>0&&d<=p.meta.spacing+1e-6);}
  A.ok(r.errorBound<=.25);A.equal(r.positions.length,r.sections.length*4);
 });
 test('branch gap/limit and leaf spacing drive independent arc-length placement',()=>{
  const base=H.compile(H.defaults());
  const dense=H.defaults();dense.branchGap=10;A.ok(H.compile(dense).meta.branchCount>base.meta.branchCount);
  const limited=H.defaults();limited.branchCountLimit=2;A.equal(H.compile(limited).meta.branchCount,2);
  const none=H.defaults();none.branchCountLimit=0;A.equal(H.compile(none).meta.branchCount,0);
  const leaves=H.defaults();leaves.leafSpacing=9;A.ok(H.compile(leaves).meta.leafCount>base.meta.leafCount);
  const jitter=H.defaults();jitter.spatialJitter=.4;A.notDeepEqual(H.compile(jitter).meta.branchContacts,base.meta.branchContacts);
  const even=H.defaults(),random=H.defaults();random.distribution='random';
  A.notDeepEqual(H.compile(random).meta.leafContacts,base.meta.leafContacts);
  A.notDeepEqual(H.compile(random).meta.branchContacts,base.meta.branchContacts);
  const clustered=H.defaults();clustered.distribution='clustered';A.ok(H.compile(clustered).meta.branchCount<=H.defaults().branchCountLimit);
  const sparse=H.defaults();sparse.curves.leafDensity.keys.forEach(k=>k.y=0);A.equal(H.compile(sparse).meta.leafCount,0);
  A.deepEqual(H.compile(even).meta,base.meta);
 });
 test('seeded growth is deterministic across seeks and seeds change geometry only',()=>{
  const p=H.compile(H.defaults()),first=at(p,13);at(p,32);at(p,2);A.deepEqual(at(p,13),first);
  const c=H.defaults();c.seed=99;const q=H.compile(c);A.notDeepEqual(at(q,20).vine[0].positions,at(p,20).vine[0].positions);
  A.equal(q.meta.frames,p.meta.frames);
  const layerSeed=H.defaults();layerSeed.layers.branches.seed=7;
  A.notDeepEqual(H.compile(layerSeed).meta.branchContacts,p.meta.branchContacts);
 });
 test('finite geometry, index integrity and whole-effect capacity over varied presets',()=>{
  for(let i=0;i<16;i++){
   const c=H.defaults();c.vineLength=20+i*37;c.baseWidth=1+i*2;c.branchGap=5+i*9;c.branchCountLimit=i%9;c.leafSpacing=3+i*6;c.curvatureRandomness=(i%5)/4;c.spatialJitter=(i%5)*.1;c.seed=i*104729-8;c.quality=['low','balanced','high'][i%3];c.root.x+=i*4;c.root.y-=i*4;
   const p=H.compile(c),again=at(p,11);at(p,30);at(p,1);A.deepEqual(at(p,11),again);
   for(let f=0;f<40;f++){const s=at(p,f);A.ok(all(s).length<=p.meta.primitiveBound);A.ok(p.meta.primitiveBound<=p.meta.maxPrimitives);A.ok(verts(s)<=p.meta.vertexBound);A.ok(p.meta.vertexBound<=H.MAX_VERTICES);
    for(const r of all(s)){A.ok(r.rgba.every(Number.isFinite)&&r.rgba[3]>=0&&r.rgba[3]<=1);if(r.kind==='ribbon'){A.ok(r.positions.every(Number.isFinite));A.ok(r.indices.every(x=>Number.isInteger(x)&&x>=0&&x<r.positions.length/2));A.ok(r.errorBound<=.25);}else A.ok([r.x,r.y,r.rotation,r.width,r.height].every(Number.isFinite));}}
  }
 });
}
module.exports={suite};
if(require.main===module){const H=require('../assets/vine-growth/src/vine-core.js');const A=require('node:assert/strict'),{test}=require('node:test');suite(H,A,test);}
