'use strict';
// #73 Scene Lab acceptance: offline developer handoff carries the same document as preview/export.
const {test}=require('node:test'),A=require('node:assert/strict'),Z=require('node:zlib'),fs=require('node:fs'),path=require('node:path');
const codec=require('../assets/magic-shield/src/shield-export.js');
const H=require('../assets/scene-lab/src/scene-lab-core.js');
const D=require('../assets/scene-lab/src/scene-lab-developer.js');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
function sources(){return Object.fromEntries(D.FILES.map(name=>[name,name.startsWith('scene-lab-')?read('assets/scene-lab/src/'+name):read('assets/template/src/'+name)]));}
function args(extra={}){return {document:H.demoDocument(),sources:sources(),licenses:'Pixi and Spine notices',codec,frameCount:4,width:48,height:32,previewSeconds:1.5,...extra};}
function unzip(bytes){
 const b=Buffer.from(bytes),out=new Map();let i=0;
 while(b.readUInt32LE(i)===0x04034b50){
  const n=b.readUInt16LE(i+26),size=b.readUInt32LE(i+18),start=i+30+n,name=b.toString('utf8',i+30,start),data=b.subarray(start,start+size);
  A.equal(Z.crc32(data),b.readUInt32LE(i+14));A.ok(!out.has(name));out.set(name,data);i=start+size;
 }
 A.equal(b.readUInt32LE(i),0x02014b50);return out;
}

test('developer ZIP is a complete offline Vite project over the same document',async()=>{
 const r=await D.developer(args()),z=unzip(r.zip),preset=JSON.parse(z.get('public/preset.json'));
 A.deepEqual(preset,r.preset);A.equal(preset.digest,H.digest(H.demoDocument()));
 A.deepEqual(preset.document,H.documentParts(H.demoDocument()));
 A.equal(preset.width,48);A.equal(preset.height,32);A.equal(preset.previewSeconds,1.5);
 for(const name of D.FILES)A.ok(z.has('public/'+name),name);
 A.equal(z.get('public/scene-core.js').toString(),read('assets/template/src/scene-core.js'));
 A.equal(z.get('public/scene-lab-core.js').toString(),read('assets/scene-lab/src/scene-lab-core.js'));
 A.ok(z.has('public/LICENSES.txt'));A.ok(z.has('vite.config.js'));A.ok(z.has('src/main.js'));A.ok(z.has('public/index.html'));
 const pkg=JSON.parse(z.get('package.json'));
 A.equal(pkg.devDependencies.vite,'7.1.12');A.equal(D.PINS.vite,'7.1.12');A.equal(pkg.dependencies,undefined);
 const index=z.get('public/index.html').toString();
 A.ok(!index.includes('https://'));A.ok(!index.includes('http://'));
 for(const name of D.FILES)A.ok(index.includes('/'+name),name);
 const demo=z.get('src/main.js').toString();
 for(const token of ['FxSceneLab.normalizeDocument(preset.document)','FxSceneLab.createSession','session.raster','requestAnimationFrame'])A.ok(demo.includes(token),token);
 A.ok(z.get('README.md').toString().includes(r.digest));
 A.ok(z.get('README.md').toString().includes('npm run dev'));
});

test('developer ZIP is deterministic and independent of caller mutation',async()=>{
 const a=await D.developer(args()),b=await D.developer(args());
 A.deepEqual(a.zip,b.zip);
 const live=args(),original=live.sources;
 live.sources={...original,'scene-core.js':'changed'};
 const c=await D.developer(live);
 A.notDeepEqual(c.zip,b.zip);
});

test('invalid target, dependencies, sizes, preview time and sources reject',async()=>{
 for(const o of [{codec:{}},{frameCount:0},{frameCount:3601},{width:0},{height:5000},{previewSeconds:99},{previewSeconds:-1},{sources:{}},{licenses:''},{sources:{...sources(),'scene-lab-core.js':' '}}])
  await A.rejects(D.developer(args(o)));
});

test('cancellation before packaging and inside the ZIP writer rejects',async()=>{
 const c=new AbortController();c.abort();
 await A.rejects(D.developer(args({signal:c.signal})),/cancelled/);
 const c2=new AbortController(),wrapped={makeZip:(entries,check,limit)=>{c2.abort();return codec.makeZip(entries,check,limit);}};
 await A.rejects(D.developer(args({signal:c2.signal,codec:wrapped})),/cancelled/);
});
