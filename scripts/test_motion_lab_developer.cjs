'use strict';
// MOTION-M09 acceptance: both Vite developer targets carry the same compiled plan as preview and bake.
const {test}=require('node:test'),A=require('node:assert/strict'),Z=require('node:zlib');
const codec=require('../assets/magic-shield/src/shield-export.js');
const H=require('../assets/motion-lab/src/motion-lab-core.js');
const K=require('../assets/motion-lab/src/motion-lab-cook.js');
const D=require('../assets/motion-lab/src/motion-lab-developer.js');
const {bakeSequence}=require('../assets/motion-lab/src/motion-lab-export.js');
const clone=v=>JSON.parse(JSON.stringify(v));
const settings=()=>{let p=clone(H.DEFAULTS);p.durationFrames=8;p.elements=3;return p;};
const sources=()=>Object.fromEntries(D.FILES.map(k=>[k,'// '+k]));
const deflate=async b=>Z.deflateSync(b);
function args(extra={}){return {target:'webgl',settings:settings(),sources:sources(),licenses:'Pixi and Spine notices',compile:H.compile,codec,frameCount:8,width:64,height:48,previewSeconds:.1,...extra};}
function unzip(bytes){const b=Buffer.from(bytes),out=new Map();let i=0;while(b.readUInt32LE(i)===0x04034b50){const n=b.readUInt16LE(i+26),size=b.readUInt32LE(i+18),start=i+30+n,name=b.toString('utf8',i+30,start),data=b.subarray(start,start+size);A.equal(Z.crc32(data),b.readUInt32LE(i+14));A.ok(!out.has(name));out.set(name,data);i=start+size;}A.equal(b.readUInt32LE(i),0x02014b50);return out;}

test('both targets are Vite projects pinned to the repo runtime and share one plan',async()=>{
 for(const target of ['webgl','webgpu']){
  const r=await D.developer(args({target})),z=unzip(r.zip),preset=JSON.parse(z.get('public/preset.json'));
  A.deepEqual(preset,r.preset);A.equal(preset.rendererPreference,target);A.equal(preset.digest,K.cookDigest(H.compile(settings()),{count:8,fps:60}));
  A.deepEqual(preset.settings,H.compile(settings()).settings);A.deepEqual(preset.plan,H.compile(settings()).meta);
  for(const name of D.FILES)A.ok(z.has('public/'+name),name);
  A.equal(z.get('public/motion-core.js').toString(),'// motion-core.js');
  A.ok(z.has('public/LICENSES.txt'));A.ok(z.has('vite.config.js'));A.ok(z.has('src/main.js'));A.ok(z.has('public/index.html'));
  const pkg=JSON.parse(z.get('package.json'));
  A.equal(pkg.dependencies['pixi.js'],'8.22.0');A.equal(pkg.dependencies['@esotericsoftware/spine-pixi-v8'],'4.2.120');A.equal(pkg.devDependencies.vite,'7.1.12');
  A.equal(D.PINS.pixi,'8.22.0');A.equal(D.PINS.spine,'4.2.120');A.equal(D.PINS.vite,'7.1.12');
  for(const s of ['FxMotionLab.compile(preset.settings)','FxMotionLabSession.createSession','preference: preset.rendererPreference'])A.ok(z.get('src/main.js').toString().includes(s),s);
  A.ok(!z.get('public/index.html').toString().includes('https://'));
 }
});

test('preview, PNG bake and developer ZIP agree on the plan digest',async()=>{
 const s=settings(),plan=H.compile(s),preview=K.cookDigest(plan,{count:8,fps:60});
 const bake=await bakeSequence({settings:s,compile:H.compile,codec,frameCount:8,width:32,height:24,deflate});
 for(const target of ['webgl','webgpu']){const r=await D.developer(args({target,frameCount:8}));A.equal(r.digest,preview);A.equal(r.preset.digest,preview);}
 A.equal(bake.manifest.digest,preview);
 A.deepEqual(bake.manifest.settings,plan.settings);
});

test('developer ZIPs are deterministic and independent of caller mutation',async()=>{
 const a=await D.developer(args()),b=await D.developer(args());A.deepEqual(a.zip,b.zip);
 const live=args(),original=live.sources;live.sources={...original,motionCore:'changed'};const c=await D.developer(live);A.deepEqual(c.zip,b.zip);
});

test('invalid target, dependencies, sizes, preview time and missing files reject',async()=>{
 for(const o of [{target:'auto'},{compile:null},{codec:{}},{frameCount:0},{frameCount:3601},{width:0},{height:5000},{previewSeconds:99},{sources:{}},{licenses:''},{sources:{...sources(),'motion-lab-core.js':' '}}])await A.rejects(D.developer(args(o)));
});

test('cancellation before packaging and inside the ZIP writer rejects',async()=>{
 const c=new AbortController();c.abort();await A.rejects(D.developer(args({signal:c.signal})),/cancelled/);
 const c2=new AbortController(),wrapped={makeZip:(entries,check,limit)=>{c2.abort();return codec.makeZip(entries,check,limit);}};
 await A.rejects(D.developer(args({signal:c2.signal,codec:wrapped})),/cancelled/);
});
