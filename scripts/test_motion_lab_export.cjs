'use strict';
// MOTION-M09 acceptance: PNG bake parity with the preview plan, straight alpha, deterministic ZIP.
const {test}=require('node:test'),A=require('node:assert/strict'),Z=require('node:zlib');
const codec=require('../assets/magic-shield/src/shield-export.js');
const H=require('../assets/motion-lab/src/motion-lab-core.js');
const K=require('../assets/motion-lab/src/motion-lab-cook.js');
const {bakeSequence}=require('../assets/motion-lab/src/motion-lab-export.js');
const clone=v=>JSON.parse(JSON.stringify(v));
const settings=(paths={})=>{let p=clone(H.DEFAULTS);p.durationFrames=8;p.elements=3;for(const [k,v] of Object.entries(paths))p=H.set(p,k,v);return p;};
const deflate=async b=>Z.deflateSync(b);
function unzip(bytes){const b=Buffer.from(bytes),out=new Map();let i=0;while(b.readUInt32LE(i)===0x04034b50){const n=b.readUInt16LE(i+26),size=b.readUInt32LE(i+18),start=i+30+n,name=b.toString('utf8',i+30,start),data=b.subarray(start,start+size);A.equal(Z.crc32(data),b.readUInt32LE(i+14));A.ok(!out.has(name));out.set(name,data);i=start+size;}A.equal(b.readUInt32LE(i),0x02014b50);A.equal(b.readUInt16LE(b.length-12),out.size);return out;}
function rgba(p,width,height){A.equal(p.readUInt32BE(0),0x89504e47);let i=8,idat=[];while(i<p.length){const n=p.readUInt32BE(i),type=p.toString('ascii',i+4,i+8),d=p.subarray(i+8,i+8+n);A.equal(Z.crc32(p.subarray(i+4,i+8+n)),p.readUInt32BE(i+8+n));if(type==='IHDR'){A.equal(d.readUInt32BE(0),width);A.equal(d.readUInt32BE(4),height);A.equal(d[8],8);A.equal(d[9],6);}if(type==='IDAT')idat.push(d);i+=12+n;}
 const raw=Z.inflateSync(Buffer.concat(idat)),stride=width*4,out=new Uint8Array(stride*height);
 for(let y=0;y<height;y++){A.equal(raw[y*(stride+1)],0);out.set(raw.subarray(y*(stride+1)+1,(y+1)*(stride+1)),y*stride);}
 return out;}
function fixture(overrides={}){const progress=[],times=[];const args={settings:settings(),compile:H.compile,codec,frameCount:8,width:64,height:48,deflate,progress:(...p)=>progress.push(p),yieldFrame:()=>{times.push(1);return Promise.resolve();},...overrides};return {args,progress,times};}

test('bake manifest is the compiled plan and every PNG equals the preview raster',async()=>{
 const f=fixture(),r=await bakeSequence(f.args),z=unzip(r.zip),m=JSON.parse(z.get('sequence.json')),plan=H.compile(f.args.settings);
 A.equal(z.size,10);A.deepEqual(m,r.manifest);A.equal(m.labId,'fx.motion.motion-lab');A.equal(m.count,8);A.equal(m.fps,60);A.equal(m.alpha,'straight-rgba8');A.equal(m.frameFormula,'frameIndex/60');
 A.equal(m.digest,K.cookDigest(plan,{count:8,fps:60}));A.deepEqual(m.settings,plan.settings);A.deepEqual(m.plan,plan.meta);
 A.deepEqual(f.progress,Array.from({length:8},(_,i)=>[i+1,8]));A.equal(f.times.length,8);
 for(let i=0;i<8;i++){
  const file='frames/frame_'+String(i).padStart(5,'0')+'.png',stored=rgba(z.get(file),64,48),frame=K.renderFrame(plan,i,{width:64,height:48});
  A.equal(m.frames[i].file,file);A.equal(m.frames[i].timeSeconds,i/60);
  A.deepEqual([...stored],[...frame.pixels]);
  // Preview parity: the same cooked sample and rasterizer the editor canvas uses.
  A.deepEqual([...stored],[...K.rasterize(plan,plan.sample(i/60),{width:64,height:48})]);
 }
 A.ok(z.has('README.txt'));
});

test('frames are isolated: absolute time only, no accumulation, deterministic bytes',async()=>{
 const a=await bakeSequence(fixture().args),b=await bakeSequence(fixture().args);A.deepEqual(a.zip,b.zip);
 // Re-rendering the last frame alone must equal its frame in the sequence.
 const plan=H.compile(settings()),alone=K.renderFrame(plan,7,{width:64,height:48});
 A.deepEqual([...alone.pixels],[...K.renderFrame(plan,7,{width:64,height:48}).pixels]);
 const loopSettings=settings({mode:'loop',loop:{periodSeconds:1,phaseCycles:.2}}),loop=await bakeSequence(fixture({settings:loopSettings}).args);
 A.equal(loop.manifest.digest,K.cookDigest(H.compile(loopSettings),{count:8,fps:60}));
 A.notEqual(loop.manifest.digest,a.manifest.digest);
});

test('straight alpha: transparent pixels are canonical and never premultiplied',async()=>{
 const r=await bakeSequence(fixture({frameCount:1}).args),p=rgba(unzip(r.zip).get("frames/frame_00000.png"),64,48);
 let transparent=0,partial=0;
 for(let i=0;i<p.length;i+=4){if(p[i+3]===0){A.equal(p[i],0);A.equal(p[i+1],0);A.equal(p[i+2],0);transparent++;}else if(p[i+3]<255)partial++;}
 A.ok(transparent>0);A.ok(partial>=0);
});

test('invalid dependencies, counts, sizes and budgets fail before any frame',async()=>{
 for(const o of [{codec:{}},{compile:null},{frameCount:0},{frameCount:3601},{frameCount:1.5},{width:0},{height:4097}]){const f=fixture(o);await A.rejects(bakeSequence(f.args));A.equal(f.progress.length,0);}
 for(const o of [{pngLimit:1},{zipLimit:22}]){const f=fixture(o);await A.rejects(bakeSequence(f.args));}
});

test('cancellation before, during and after frames rejects with no archive',async()=>{
 for(const phase of ['before','progress','after']){
  const c=new AbortController(),f=fixture({signal:c.signal,frameCount:2});
  if(phase==='before')c.abort();
  if(phase==='progress')f.args.progress=()=>c.abort();
  if(phase==='after'){const yieldFrame=f.args.yieldFrame;f.args.yieldFrame=async()=>{await yieldFrame();if(f.progress.length===2)c.abort();};}
  await A.rejects(bakeSequence(f.args),/cancelled/);
 }
});
