'use strict';
// Pure EARTH-02 acceptance; no GPU, DOM or wall-clock dependency.
const fs=require('node:fs'),path=require('node:path');
function blueprint(){
 const md=fs.readFileSync(path.join(__dirname,'../references/fx/earth/rock-fracture.md'),'utf8'),m=/```json\n([\s\S]*?)\n```/.exec(md);
 if(!m)throw Error('Rock Fracture Blueprint JSON missing');
 return JSON.parse(m[1]);
}
const A=require('node:assert/strict'),{test}=require('node:test'),F=require('../assets/rock-fracture/src/fracture-core.js'),Au=require('../assets/rock-fracture/src/fracture-authoring.js'),L=require('../assets/rock-fracture/src/fracture-layers.js');
const close=(a,b)=>A.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);
const plan=patch=>F.compile({...F.defaults(),...patch});
test('40-frame authored timing and bounded independent stagger',()=>{
 const p=plan({pieces:100});A.equal(F.FRAMES,40);A.equal(F.END,39/60);A.equal(p.sample(F.END).length,0);A.equal(p.sample(0).length,100);
 const q=plan({pieces:100,staggerDelayFrames:3,timeJitter:.45}),births=new Set(q.chunks.map(s=>s.birthFrame));
 A.ok(births.size>1);for(const s of q.chunks)A.ok(s.birthFrame>=3&&s.birthFrame<=39);
 A.equal(q.sample(3/60).length,q.chunks.filter(s=>s.birthFrame<=3).length);A.equal(q.sample(3/60-1e-6).length,0);
});
test('convex faceted geometry, centered vertices and bounded size',()=>{
 for(const fragmentSize of [4,18,60])for(const s of plan({pieces:100,fragmentSize}).chunks){
  const v=s.vertices,n=v.length/2;A.ok(n>=3);
  let cx=0,cy=0,far=0;for(let i=0;i<n;i++){cx+=v[2*i];cy+=v[2*i+1];far=Math.max(far,Math.hypot(v[2*i],v[2*i+1]));}
  close(cx,0);close(cy,0);A.ok(far<=fragmentSize/2+1e-9);A.ok(far>fragmentSize/8);
  for(let i=0;i<n;i++){const a=[v[2*i],v[2*i+1]],b=[v[2*((i+1)%n)],v[2*((i+1)%n)+1]],c=[v[2*((i+2)%n)],v[2*((i+2)%n)+1]];A.ok((b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0])>0,'clockwise or collinear vertex');}
 }
 A.equal(plan({pieces:3}).chunks.length,3);A.notDeepEqual(plan({seed:1}).chunks,plan({seed:2}).chunks);
});
test('analytic motion, independent gravity, velocity and rotation',()=>{
 const p=plan({staggerDelayFrames:0,gravity:300}),t=15/60,dt=t,s=p.chunks[0],a=p.sample(t)[0];
 close(a.x,256+s.offsetX+s.vx*dt);close(a.y,256+s.offsetY+s.vy*dt+150*dt*dt);close(a.rotation,s.rotation+s.omega*dt);
 const zero=plan({staggerDelayFrames:0,throwSpeed:0,spinRate:0,gravity:0});for(const v of zero.sample(t)){const q=zero.chunks[v.id];close(v.x,256+q.offsetX);close(v.y,256+q.offsetY);close(v.rotation,q.rotation);}
 const q=plan({staggerDelayFrames:0,gravity:0});close(a.y-q.sample(t)[0].y,150*dt*dt);A.deepEqual(p.chunks,q.chunks);
});
test('seek, snapshot isolation, seed and control independence',()=>{
 const input=F.defaults(),p=F.compile(input),a=p.sample(.4);p.sample(.1);p.sample(.6);A.deepEqual(p.sample(.4),a);input.seed=0;a[0].vertices.fill(0);A.notDeepEqual(p.sample(.4),a);A.deepEqual(p.sample(.4),plan().sample(.4));
 const random=plan({distribution:'random',seed:9});A.notDeepEqual(random.chunks.map(c=>[c.offsetX,c.offsetY]),p.chunks.map(c=>[c.offsetX,c.offsetY]));
 const resized=plan({fragmentSize:36});for(const [i,s] of resized.chunks.entries()){const old=p.chunks[i];A.equal(s.birthFrame,old.birthFrame);A.equal(s.vx,old.vx);A.equal(s.omega,old.omega);}
 const thrown=plan({throwSpeed:0});for(const [i,s] of thrown.chunks.entries()){close(s.vx,0);close(s.vy,0);A.equal(s.omega,p.chunks[i].omega);}
});
test('pairwise minimum gap, distribution modes and seeded placement replay',()=>{
 for(const distribution of ['even','random','clustered'])for(const minGap of [1,8,30]){const p=plan({pieces:100,minGap,distribution,separationGap:20});
  for(let i=0;i<p.chunks.length;i++)for(let j=0;j<i;j++)A.ok(Math.hypot(p.chunks[i].offsetX-p.chunks[j].offsetX,p.chunks[i].offsetY-p.chunks[j].offsetY)>=minGap-1e-9);
  A.deepEqual(p.chunks,plan({pieces:100,minGap,distribution,separationGap:20}).chunks);}
 const even=plan({pieces:40}),clustered=plan({pieces:40,distribution:'clustered'});A.notDeepEqual(even.chunks.map(c=>c.distance),clustered.chunks.map(c=>c.distance));
 const a=plan({spatialJitter:0}),b=plan({spatialJitter:.45});A.notDeepEqual(a.chunks.map(c=>c.distance),b.chunks.map(c=>c.distance));
});
test('authored default size and alpha endpoints, finite extremes',()=>{
 const p=plan({pieces:100,staggerDelayFrames:0,fragmentSize:60,throwSpeed:850,spinRate:720,gravity:1400}),born=0,life=F.END-born;
 for(const a of p.sample(born)){close(a.scale,1);close(a.alpha,1);}
 close(p.sample(.65*life)[0].alpha,.8);close(p.sample(.75*life)[0].scale,.85);
 for(let frame=0;frame<39;frame++)for(const a of p.sample(frame/60)){A.ok(a.alpha>0&&a.alpha<=1);A.ok(a.scale>=.3&&a.scale<=1);for(const k of ['x','y','rotation','alpha','scale'])A.ok(Number.isFinite(a[k]));}
});
test('strict validation and fractional absolute time',()=>{
 for(const bad of [{pieces:2},{pieces:101},{fragmentSize:Infinity},{seed:1.5},{throwSpeed:-1},{spinRate:721},{gravity:1401},{staggerDelayFrames:9},{timeJitter:.46},{spatialJitter:-.1},{minGap:.1},{distribution:'wrong'},{quality:'wrong'},{extra:true}])A.throws(()=>plan(bad),/EARTH-02/);
 const p=plan({staggerDelayFrames:0});for(const t of [-1,NaN,Infinity,F.END+.01,'0'])A.throws(()=>p.sample(t),/EARTH-02/);A.deepEqual(p.sample(1/60+1e-12),p.sample(1/60));A.notDeepEqual(p.sample(.101),p.sample(.1));
});
test('Blueprint parameter keys, defaults, ranges, curves and palettes are mirrored exactly',()=>{
 const b=blueprint(),c=F.defaults(),keys=b.parameters.map(p=>p.key);
 A.equal(keys.length,13);A.deepEqual(Object.keys(b.exportMapping.parameterMap),keys);
 A.equal(b.effectId,'fx.earth.rock-fracture');A.equal(b.presetSchemaVersion,1);
 A.deepEqual([...Object.keys(c)].sort(),[...keys].sort());
 for(const p of b.parameters){
  A.ok(Object.hasOwn(c,p.key),'missing '+p.key);A.deepEqual(c[p.key],p.default,'default '+p.key);
  if(p.type==='enum'){A.ok(p.choices.includes(p.default),p.key);A.throws(()=>F.normalize({...c,[p.key]:'invalid'}),undefined,p.key);}
  else{A.throws(()=>F.normalize({...c,[p.key]:p.min-1}),undefined,p.key+' min');A.throws(()=>F.normalize({...c,[p.key]:p.max+1}),undefined,p.key+' max');A.equal(F.normalize({...c,[p.key]:p.min})[p.key],p.min);A.equal(F.normalize({...c,[p.key]:p.max})[p.key],p.max);}
  A.equal(b.exportMapping.parameterMap[p.key],'settings.'+p.key);
 }
 A.deepEqual(b.layers.map(x=>x.id),L.IDS);
 const au=Au.defaults();A.deepEqual(b.curves.map(x=>x.key),Object.keys(au));
 for(const cv of b.curves)A.deepEqual(au[cv.key].keys.map(k=>[k.x,k.y]),cv.keys,'curve '+cv.key);
 const ld=L.defaults();A.deepEqual(b.palettes.map(x=>x.key),L.IDS.map(k=>ld.layers[k].palette.parameterKey));
 for(const [i,k] of L.IDS.entries())A.deepEqual(ld.layers[k].palette.stops.map(s=>s.rgba.slice(0,3)),b.palettes[i].defaultStops.map(x=>[parseInt(x.slice(1,3),16),parseInt(x.slice(3,5),16),parseInt(x.slice(5,7),16)]));
 A.deepEqual(b.phases.map(x=>x.id),['fracture','separate','fall']);
});
