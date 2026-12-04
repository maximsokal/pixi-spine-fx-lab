'use strict';
// EARTH-02 developer handoff: self-contained ZIP and demo controller.
const {test}=require('node:test'),A=require('node:assert/strict'),Z=require('node:zlib');
const F=require('../assets/rock-fracture/src/fracture-core.js'),Au=require('../assets/rock-fracture/src/fracture-authoring.js'),L=require('../assets/rock-fracture/src/fracture-layers.js'),R=require('../assets/rock-fracture/src/fracture-runtime.js'),S=require('../assets/rock-fracture/src/fracture-scene.js'),X=require('../assets/magic-shield/src/shield-export.js'),D=require('../assets/rock-fracture/src/fracture-export.js'),GL=require('../assets/ground-impact/src/ground-impact-loader.js');
const env={FxRockFractureScene:S,FxRockFractureLayers:L,FxRockFractureRuntime:R,FxShieldExport:X,FxGroundImpactLoader:GL,btoa:b=>Buffer.from(b).toString('base64')};
const config=()=>({schemaVersion:1,settings:F.defaults(),authoring:Au.defaults(),layerSettings:L.defaults(),bindings:R.defaultBindings()});
const opts={animation:'idle',skin:'default',speed:1.5,visible:true};
const blob=b=>new Blob([Uint8Array.from(b)]);
const source=()=>({name:'rig.skel',atlasName:'rig custom.atlas',skeleton:blob([1,2,3]),atlas:new Blob(['folder/a.png\nother/a.png']),images:new Map([['folder/a.png',blob([4,5])],['other/a.png',blob([6,7])]])});
function unzip(bytes){const b=Buffer.from(bytes),out=new Map();let i=0;while(b.readUInt32LE(i)===0x04034b50){const n=b.readUInt16LE(i+26),size=b.readUInt32LE(i+18),start=i+30+n,name=b.toString('utf8',i+30,start),data=b.subarray(start,start+size);A.equal(Z.crc32(data),b.readUInt32LE(i+14));A.ok(!out.has(name));out.set(name,data);i=start+size;}A.equal(b.readUInt32LE(i),0x02014b50);return out;}
function args(extra={}){
 const sources=Object.fromEntries([...D.FILES,'fracture-export.js'].map(k=>[k,'// '+k]));
 return {target:'webgl',config:config(),seconds:.4,source:source(),options:opts,assets:{sources,vendors:Object.fromEntries(D.VENDORS.map(k=>[k,'// '+k])),licenses:'Pixi and Spine notices'},env,...extra};
}
test('both deterministic ZIP targets preserve names, bytes, pins and demo',async()=>{
 for(const target of ['webgl','webgpu']){
  const a=args({target}),r=await D.developer(a),again=await D.developer(a),z=unzip(r.zip);
  A.deepEqual(r.zip,again.zip);const p=JSON.parse(z.get('public/preset.json').toString()),b64=s=>[...Buffer.from(s,'base64')];
  A.deepEqual(p,r.preset);A.equal(p.effectId,'fx.earth.rock-fracture');A.equal(p.target,target);A.equal(p.seconds,.4);A.deepEqual(p.options,opts);
  A.equal(p.asset.skeletonName,'rig.skel');A.equal(p.asset.atlasName,'rig custom.atlas');A.equal(p.asset.atlas,'');A.deepEqual(b64(p.asset.skeletonBytes),[1,2,3]);
  A.equal(Buffer.from(p.asset.atlasBytes,'base64').toString(),'folder/a.png\nother/a.png');A.deepEqual(b64(p.asset.images['folder/a.png']),[4,5]);A.deepEqual(b64(p.asset.images['other/a.png']),[6,7]);
  for(const k of D.FILES)A.ok(z.has('public/'+k),k);for(const k of D.VENDORS)A.ok(z.has('public/vendor/'+k));A.ok(z.has('public/LICENSES.txt'));A.ok(z.has('public/fracture-export.js'));
  A.ok(z.has('public/index.html'));A.ok(z.has('index.html'));A.ok(z.has('public/example.js'));A.ok(z.has('README.md'));
  const pkg=JSON.parse(z.get('package.json'));A.equal(pkg.dependencies['pixi.js'],'8.22.0');A.equal(pkg.dependencies['@esotericsoftware/spine-pixi-v8'],'4.2.120');
  A.ok(!z.get('public/index.html').toString().includes('https://'));
 }
});
test('no source and validation before packaging',async()=>{
 const r=await D.developer(args({source:null,options:{animation:'',skin:'',speed:1,visible:true}}));A.equal(r.preset.asset,null);
 const base=args();
 for(const [o,label] of [[{...base,target:'auto'},'target'],[{...base,seconds:.7},'seconds high'],[{...base,seconds:-1},'seconds low'],[{...base,assets:{...base.assets,sources:{}}},'sources'],[{...base,assets:{...base.assets,vendors:{}}},'vendors'],[{...base,assets:{...base.assets,licenses:''}},'licenses'],[{...base,options:{animation:'idle',skin:'',speed:5,visible:true}},'pose'],[{...base,source:{...source(),images:new Map()}},'empty pages']])await A.rejects(D.developer(o),undefined,label);
});
test('cancel before archive and during asset read',async()=>{
 for(const during of [false,true]){
  const c=new AbortController(),s=source();
  if(!during)c.abort();else s.skeleton.arrayBuffer=async()=>{c.abort();return Uint8Array.of(1,2,3).buffer;};
  await A.rejects(D.developer(args({signal:c.signal,source:s})),/cancelled/);
 }
});
function demoFixture(preset){
 let destroyed=0,source=null,options=null,time=0,render=0;
 const scene={actual:'webgl1',fallback:true,canvas:{},session:{settings:preset.config,seconds:0,async replaceSource(v){source=v;},setOptions(v){options=v;},seek(t){time=Math.min(t,S.END);this.seconds=time;return time;}},render(){render++;},destroy(){destroyed++;}};
 const env={FxRockFractureScene:{END:S.END,sourceFromData:()=>'decoded',async nativeScene(){return scene;}},requestAnimationFrame:()=>1,cancelAnimationFrame(){},console};
 return {env,mount:{append(){}},get state(){return {destroyed,source,options,time,render};}};
}
test('demo uses the same scene, restores source/pose, supports fallback and cleanup',async()=>{
 for(const target of ['webgl','webgpu']){
  const {preset}=await D.developer(args({target})),f=demoFixture(preset),d=await D.startDemo({preset,mount:f.mount,env:f.env});
  A.equal(d.backend,'webgl1');A.equal(d.fallback,true);A.equal(f.state.source,'decoded');A.deepEqual(f.state.options,opts);A.equal(f.state.time,.4);
  d.seek(1);A.equal(f.state.time,S.END);d.destroy();d.destroy();A.equal(f.state.destroyed,1);A.throws(()=>d.seek(0),/destroyed demo/);
 }
});
