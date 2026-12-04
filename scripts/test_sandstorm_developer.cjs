'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {spawnSync}=require('node:child_process');
const {mkdtempSync,mkdirSync,writeFileSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
require('../assets/blizzard/src/zip-core.js');
const makeZip=globalThis.FxBlizzardZip.makeZip;
const D=()=>require('../assets/sandstorm/src/sandstorm-developer.js');
const settings={durationFrames:120,layers:[]};
const preset={schemaVersion:1,effectId:'fx.air.sandstorm',quality:'low',settings};
const source=id=>'/* exact '+id+' */\n';
function entries(target='webgl',asset=null){return D().packageEntries({preset,target,asset,source});}
function byName(p){return new Map(p.entries.map(e=>[e.name,e.data]));}
test('both targets pin dependencies and retain exact source in offline and developer modules',()=>{
 for(const target of ['webgl','webgpu']){
  const p=entries(target),m=byName(p),pkg=JSON.parse(m.get('package.json'));
  assert.equal(pkg.dependencies['pixi.js'],'8.22.0');assert.equal(pkg.dependencies['@esotericsoftware/spine-pixi-v8'],'4.2.120');assert.equal(pkg.devDependencies.vite,'7.1.12');
  assert.equal(p.manifest.target,target);assert.deepEqual(p.manifest.preset,preset);
  assert.equal(m.get('public/offline/sandstorm-scene.js'),source('sandstorm-scene'));
  assert.ok(m.get('modules/sandstorm-scene.mjs').includes(source('sandstorm-scene')));
  assert.match(m.get('public/offline/demo.js'),/Renderer mismatch/);
  assert.equal(m.get('public/offline/demo.js'),m.get('demo.mjs'));
  assert.ok(!/https?:\/\//.test(m.get('public/offline.html')));
 }
});
test('asset names never become archive paths; original atlas names survive',()=>{
 const asset={skeletonName:'Actor.skel',skeleton:new Blob(['s']),atlas:new Blob(['a']),images:new Map([['folder/CON.png',new Blob(['x'])],['Ω.png',new Blob(['y'])]])};
 const p=entries('webgpu',asset),m=byName(p);
 assert.equal(p.manifest.asset.skeleton,'assets/skeleton.skel');
 assert.deepEqual(p.manifest.asset.images.map(x=>x.name),['folder/CON.png','Ω.png']);
 assert.ok(m.has('public/assets/page-0000.png'));assert.ok(m.has('public/assets/page-0001.png'));
 assert.equal(m.get('public/assets/skeleton.skel'),asset.skeleton);assert.equal(m.get('public/assets/atlas.atlas'),asset.atlas);
});
test('malformed package inputs fail before archive creation',()=>{
 for(const target of ['auto','WEBGPU',null])assert.throws(()=>entries(target));
 assert.throws(()=>D().packageEntries({preset,target:'webgl',source:()=>''}));
 assert.throws(()=>entries('webgl',{skeletonName:'a.exe',skeleton:new Blob(['x']),atlas:new Blob(['x']),images:new Map()}));
 assert.throws(()=>entries('webgl',{skeletonName:'a.json',skeleton:new Blob(['x']),atlas:new Blob(['x']),images:new Map([['a.exe',new Blob(['x'])]])}));
 assert.throws(()=>D().packageEntries({preset:{...preset,quality:'bad'},target:'webgl',source}));
});
test('actual ZIP is deterministic and every generated module is syntactically valid',async()=>{
 const p=entries(),a=new Uint8Array(await (await makeZip(p.entries)).arrayBuffer()),b=new Uint8Array(await (await makeZip(entries().entries)).arrayBuffer());
 assert.deepEqual(a,b);assert.equal(Buffer.from(a).readUInt32LE(0),0x04034b50);
 const dir=mkdtempSync(join(tmpdir(),'sandstorm-developer-'));
 try{
  for(const e of p.entries.filter(e=>e.name.endsWith('.mjs')||e.name.endsWith('/demo.js'))){
   const path=join(dir,'check.mjs');writeFileSync(path,e.data);
   const r=spawnSync(process.execPath,['--check',path],{encoding:'utf8'});
   assert.equal(r.status,0,e.name+' '+r.stderr);
  }
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('ES module entry imports dependencies in a fresh process without a browser',()=>{
 const names={'curve-core':'FxCurves','spacing-core':'FxSpacing','color-core':'FxColors','sandstorm-field':'FxSandField','sandstorm-particles':'FxSandParticles','sandstorm-scene':'FxSandstormScene','sandstorm-runtime':'FxSandstormRuntime','sandstorm-pose':'FxSandstormPose','sandstorm-editor':'FxSandstormEditor'};
 const deps={'spacing-core':['FxCurves'],'color-core':['FxCurves'],'sandstorm-particles':['FxSandField','FxCurves','FxSpacing','FxColors'],'sandstorm-scene':['FxSandField','FxSandParticles','FxCurves','FxColors'],'sandstorm-runtime':['FxSandstormScene'],'sandstorm-editor':['FxSandstormScene','FxSandstormPose']};
 const p=D().packageEntries({preset,target:'webgl',source:id=>names[id]?(deps[id]||[]).map(d=>'if(!globalThis.'+d+')throw Error("Missing '+d+'");').join('\n')+'\nglobalThis.'+names[id]+'={};\n':source(id)});
 const dir=mkdtempSync(join(tmpdir(),'sandstorm-module-'));
 try{
  mkdirSync(join(dir,'modules'));
  for(const e of p.entries.filter(e=>e.name.startsWith('modules/')||e.name==='Sandstorm.mjs'))writeFileSync(join(dir,e.name),e.data);
  const r=spawnSync(process.execPath,['--input-type=module','-e',"import {FxSandstormScene,FxSandstormRuntime,FxSandstormEditor} from './Sandstorm.mjs';if(!FxSandstormScene||!FxSandstormRuntime||!FxSandstormEditor)throw Error('missing exports');"],{cwd:dir,encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('developer package preserves the selected animation and includes pose source',()=>{
 const asset={skeletonName:'a.json',skeleton:new Blob(['s']),atlas:new Blob(['a']),images:new Map([['a.png',new Blob(['x'])]])},poseSelection={skin:'red',animation:'walk'};
 const p=D().packageEntries({preset,target:'webgl',source,asset,poseSelection});
 assert.deepEqual(p.manifest.poseSelection,poseSelection);
 assert.equal(byName(p).get('public/offline/sandstorm-pose.js'),source('sandstorm-pose'));
 assert.match(byName(p).get('demo.mjs'),/FxSandstormPose.seek/);
 assert.throws(()=>D().packageEntries({preset,target:'webgl',source,poseSelection}));
});
