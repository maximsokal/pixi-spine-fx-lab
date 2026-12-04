'use strict';
// EARTH-02 PNG sequencing through the pinned repository codec.
const {test}=require('node:test'),A=require('node:assert/strict'),Z=require('node:zlib');
const F=require('../assets/rock-fracture/src/fracture-core.js'),Au=require('../assets/rock-fracture/src/fracture-authoring.js'),L=require('../assets/rock-fracture/src/fracture-layers.js'),R=require('../assets/rock-fracture/src/fracture-runtime.js'),S=require('../assets/rock-fracture/src/fracture-scene.js'),X=require('../assets/magic-shield/src/shield-export.js'),E=require('../assets/rock-fracture/src/fracture-export.js');
const env={FxRockFractureScene:S,FxRockFractureLayers:L,FxRockFractureRuntime:R,FxShieldExport:X};
const config=()=>({schemaVersion:1,settings:F.defaults(),authoring:Au.defaults(),layerSettings:L.defaults(),bindings:R.defaultBindings()});
const crop={x:-3,y:7,width:2,height:1},deflate=async b=>new Uint8Array(Z.deflateSync(b));
const options={animation:'idle',skin:'default',speed:1,visible:true};
function unzip(bytes){const b=Buffer.from(bytes),out=new Map();let i=0;while(b.readUInt32LE(i)===0x04034b50){const n=b.readUInt16LE(i+26),size=b.readUInt32LE(i+18),start=i+30+n,name=b.toString('utf8',i+30,start),data=b.subarray(start,start+size);A.equal(Z.crc32(data),b.readUInt32LE(i+14));A.ok(!out.has(name));out.set(name,data);i=start+size;}A.equal(b.readUInt32LE(i),0x02014b50);A.equal(b.readUInt16LE(b.length-12),out.size);return out;}
function rgba(p){A.equal(p.readUInt32BE(0),0x89504e47);let i=8,idat=[];while(i<p.length){const n=p.readUInt32BE(i),type=p.toString('ascii',i+4,i+8),d=p.subarray(i+8,i+8+n);A.equal(Z.crc32(p.subarray(i+4,i+8+n)),p.readUInt32BE(i+8+n));if(type==='IHDR'){A.equal(d.readUInt32BE(0),2);A.equal(d.readUInt32BE(4),1);A.equal(d[8],8);A.equal(d[9],6);}if(type==='IDAT')idat.push(d);i+=12+n;}return [...Z.inflateSync(Buffer.concat(idat))];}
function fixture(overrides={}){
 const times=[],progress=[],calls={create:0,destroy:0};
 const args={config:config(),backend:'webgl2',crop:{...crop},source:null,options,signal:undefined,deflate,progress:(...p)=>progress.push(p),env,
  async createScene({settings,backend}){calls.create++;return {settings,backend,maxTextureSize:4096,async readFrame(t){times.push(t);return {width:2,height:1,alpha:backend==='webgpu'?'straight':'premultiplied',pixels:Uint8Array.of(backend==='webgpu'?128:64,32,0,128,255,20,10,0)};},destroy(){calls.destroy++;}};},
  ...overrides};
 return {args,times,progress,calls};
}
test('default 40 frames, real ZIP/PNG CRC, straight RGBA8 and terminal metadata',async()=>{
 const f=fixture(),r=await E.bake(f.args),z=unzip(r.zip),m=JSON.parse(z.get('sequence.json'));
 A.equal(z.size,42);A.deepEqual(m,r.manifest);A.equal(m.effectId,'fx.earth.rock-fracture');A.equal(m.count,40);A.equal(m.fps,60);A.equal(m.alpha,'straight-rgba8');A.equal(m.frameFormula,'frameIndex/60');A.deepEqual(m.crop,crop);A.equal(m.settings.settings.pieces,15);A.deepEqual(m.pose,options);A.equal(m.source,null);
 A.deepEqual(f.times,Array.from({length:40},(_,i)=>i/60));A.deepEqual(f.progress,Array.from({length:40},(_,i)=>[i+1,40]));
 for(let i=0;i<40;i++)A.deepEqual(rgba(z.get('frames/frame_'+String(i).padStart(5,'0')+'.png')),[0,128,64,0,128,0,0,0,0]);
 A.equal(f.calls.destroy,1);
});
test('WebGPU straight readback is not unpremultiplied again',async()=>{
 const f=fixture({backend:'webgpu'}),r=await E.bake(f.args);A.deepEqual(rgba(unzip(r.zip).get('frames/frame_00000.png')),[0,128,32,0,128,0,0,0,0]);
});
test('snapshot is immutable before scene initialization and independent of caller mutations',async()=>{
 const f=fixture(),original=f.args.createScene;
 f.args.createScene=async p=>{A.ok(Object.isFrozen(p.settings.settings));A.ok(Object.isFrozen(p.crop));A.ok(Object.isFrozen(p.settings.bindings.chunks));f.args.config.settings.seed=999;f.args.options.speed=4;f.args.crop.x=99;return original(p);};
 const r=await E.bake(f.args);A.equal(r.manifest.settings.settings.seed,F.defaults().seed);A.equal(r.manifest.pose.speed,1);A.equal(r.manifest.crop.x,-3);
});
test('invalid backend, crop, config and authored contract fail before scene creation',async()=>{
 for(const o of [{backend:'auto'},{crop:{...crop,width:0}},{crop:{...crop,width:4097}},{config:{...config(),schemaVersion:2}},{config:{...config(),settings:{...F.defaults(),pieces:2}}}]){
  const f=fixture(o);await A.rejects(E.bake(f.args));A.equal(f.calls.create,0);
 }
});
test('backend/settings/size/alpha mismatch destroys the scene and returns no archive',async()=>{
 for(const patch of [{backend:'webgpu'},{settings:{}},{maxTextureSize:1},{readFrame:async()=>({width:1,height:1,alpha:'premultiplied'})},{readFrame:async()=>({width:2,height:1,alpha:'straight'})}]){
  const f=fixture(),original=f.args.createScene;f.args.createScene=async p=>Object.assign(await original(p),patch);
  await A.rejects(E.bake(f.args));A.equal(f.calls.destroy,1);A.equal(f.progress.length,0);
 }
});
test('cancellation before creation, during read or encode, after progress',async()=>{
 for(const phase of ['before','read','encode','progress']){
  const c=new AbortController(),f=fixture({signal:c.signal}),original=f.args.createScene;
  if(phase==='before')c.abort();
  if(phase==='read')f.args.createScene=async p=>{const s=await original(p),read=s.readFrame;s.readFrame=async t=>{const v=await read(t);c.abort();return v;};return s;};
  if(phase==='encode')f.args.deflate=async b=>{c.abort();return deflate(b);};
  if(phase==='progress')f.args.progress=()=>c.abort();
  await A.rejects(E.bake(f.args),/cancelled/);A.equal(f.calls.create,phase==='before'?0:1);A.equal(f.calls.destroy,phase==='before'?0:1);
 }
});
test('small injected PNG budget rejects and releases the scene exactly once',async()=>{
 const f=fixture({env:{...env,FxShieldExport:{...X,PNG_CAP:1}}});await A.rejects(E.bake(f.args),/PNG budget/);A.equal(f.calls.destroy,1);
});
test('cleanup failure never returns success and preserves the primary failure',async()=>{
 for(const failRead of [true,false]){
  const f=fixture(),original=f.args.createScene;
  f.args.createScene=async p=>{const s=await original(p);if(failRead)s.readFrame=async()=>{throw Error('read failure');};s.destroy=()=>{f.calls.destroy++;throw Error('cleanup failure');};return s;};
  await A.rejects(E.bake(f.args),e=>failRead?e instanceof AggregateError&&e.errors.map(x=>x.message).join(',')==='read failure,cleanup failure':e.message==='cleanup failure');A.equal(f.calls.destroy,1);
 }
});
test('cancellation during asynchronous cleanup cannot return an archive',async()=>{
 const c=new AbortController(),f=fixture({signal:c.signal}),original=f.args.createScene;
 f.args.createScene=async p=>{const s=await original(p);s.destroy=async()=>{await Promise.resolve();f.calls.destroy++;c.abort();};return s;};
 await A.rejects(E.bake(f.args),/cancelled/);A.equal(f.calls.destroy,1);
});
