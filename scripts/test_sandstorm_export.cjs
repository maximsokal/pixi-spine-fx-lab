'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {inflateSync}=require('node:zlib');
const {encodePng}=require('../assets/blizzard/src/blizzard-png.js');
require('../assets/blizzard/src/zip-core.js');
const makeZip=globalThis.FxBlizzardZip.makeZip;
const E=()=>require('../assets/sandstorm/src/sandstorm-export.js');
const anchor={type:'bone',space:'local',name:'head',slot:'',x:0,y:0,rotation:0};
function fixture(count=3){
 const times=[],poses=[];
 const settings={durationFrames:count,mode:'loop',layers:[{id:'grains',kind:'grains',enabled:true,visible:true,anchor},{id:'haze',kind:'haze',enabled:true,visible:true,anchor}]};
 return {times,poses,plan:{settings,frameAt(t,resolve){times.push(t);poses.push(resolve(anchor));return {rasterize(w,h,ids){assert.equal(w,h);const a=new Uint8Array(w*h*4);if(ids.includes('haze'))a.set([20,100,200,128]);else if(ids.includes('grains'))a.set([240,60,0,128]);return a;}};}}};
}
const options=f=>({plan:f.plan,quality:'low',resolveAnchor:()=>({x:1,y:2,rotation:3}),encodePng,makeZip});
function zipEntries(bytes){const b=Buffer.from(bytes),files=new Map();let i=0;while(b.readUInt32LE(i)===0x04034b50){assert.equal(b.readUInt16LE(i+8),0);const n=b.readUInt16LE(i+26),extra=b.readUInt16LE(i+28),size=b.readUInt32LE(i+18),name=b.subarray(i+30,i+30+n).toString(),start=i+30+n+extra;files.set(name,b.subarray(start,start+size));i=start+size;}assert.equal(b.readUInt32LE(i),0x02014b50);return files;}
function decodePng(p){assert.deepEqual([...p.subarray(0,8)],[137,80,78,71,13,10,26,10]);let i=8,idat=[],w,h;while(i<p.length){const n=p.readUInt32BE(i),name=p.toString('ascii',i+4,i+8),data=p.subarray(i+8,i+8+n);if(name==='IHDR'){w=data.readUInt32BE(0);h=data.readUInt32BE(4);assert.equal(data[8],8);assert.equal(data[9],6);}if(name==='IDAT')idat.push(data);i+=n+12;}const raw=inflateSync(Buffer.concat(idat));assert.equal(raw.length,(w*4+1)*h);for(let y=0;y<h;y++)assert.equal(raw[y*(w*4+1)],0);return {w,h,raw};}
test('source-over preserves straight alpha, order and transparent black',()=>{
 assert.deepEqual([...E().composite(Uint8Array.of(20,100,200,128,9,9,9,0),Uint8Array.of(240,60,0,128,8,8,8,0))],[167,73,66,192,0,0,0,0]);
 assert.throws(()=>E().composite(new Uint8Array(4),new Uint8Array(8)));
});
test('actual codecs create readable RGBA PNG and ZIP with exact frame timestamps',async()=>{
 const f=fixture(),r=await E().bake(options(f)),files=zipEntries(await r.blob.arrayBuffer());
 assert.deepEqual([...files.keys()],['frames/0000.png','frames/0001.png','frames/0002.png','sequence.json']);
 const m=JSON.parse(files.get('sequence.json'));assert.deepEqual(m,r.manifest);
 assert.equal(m.effectId,'fx.air.sandstorm');
 assert.deepEqual(f.times,[0,1/60,2/60]);assert.equal(m.generation,'cpu-rgba');assert.equal(m.alpha,'straight-rgba8');
 for(const file of m.frames){const p=decodePng(files.get(file.file));assert.equal(p.w,128);assert.equal(p.h,128);assert.deepEqual([...p.raw.subarray(1,5)],[167,73,66,192]);assert.ok(p.raw.subarray(5).every(v=>v===0));}
});
test('repeat export bytes are deterministic and anchors are captured once',async()=>{
 const f=fixture(),p={x:1,y:2,rotation:3};let calls=0;
 const opts={...options(f),resolveAnchor:()=>{calls++;return p;},onProgress:()=>{p.x=999;}};
 const r=await E().bake(opts);assert.equal(calls,1);assert.ok(f.poses.every(v=>v.x===1));
 p.x=1;const again=await E().bake(opts);
 assert.deepEqual(new Uint8Array(await r.blob.arrayBuffer()),new Uint8Array(await again.blob.arrayBuffer()));
});
test('quality controls dimensions; one-shot has an exclusive authored frame interval',async()=>{
 const f=fixture(40);f.plan.settings.mode='oneShot';
 const r=await E().bake({...options(f),quality:'balanced',encodePng:async({width,height,pixels})=>{assert.equal(width,256);assert.equal(height,256);assert.equal(pixels.length,256*256*4);return Uint8Array.of(1);},makeZip:async()=>new Blob()});
 assert.equal(r.manifest.frames.at(-1).timeSeconds,39/60);assert.equal(r.manifest.loopPolicy,'one-shot-stop-fade');
});
test('cancellation during encode, progress, and final ZIP rejects without result',async()=>{
 for(const phase of ['encode','progress','zip']){
  const f=fixture(1),c=new AbortController();let zipped=0;
  const o={...options(f),signal:c.signal,encodePng:async a=>{if(phase==='encode')c.abort();return encodePng(a);},onProgress:()=>{if(phase==='progress')c.abort();},makeZip:async(entries,check)=>{zipped++;if(phase==='zip')c.abort();return makeZip(entries,check);}};
  await assert.rejects(E().bake(o),/cancelled/);assert.equal(zipped,phase==='zip'?1:0);
 }
});
test('invalid config, missing anchors, raster/encoder errors and byte cap fail closed',async()=>{
 const f=fixture();
 await assert.rejects(E().bake({...options(f),quality:'wrong'}));
 await assert.rejects(E().bake({...options(f),resolveAnchor:()=>({x:NaN,y:2,rotation:0})}));
 const snapshot=E().snapshotAnchors(f.plan.settings,()=>null);assert.equal(snapshot.resolve(anchor),null);
 await assert.rejects(E().bake({...options(f),encodePng:async()=>new Uint8Array()}),/encoded PNG/);
 const big=new Uint8Array(65*1024*1024);
 await assert.rejects(E().bake({...options(f),encodePng:async()=>big}),/budget/);
});
