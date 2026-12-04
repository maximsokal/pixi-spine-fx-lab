'use strict';
// #73 Scene Lab acceptance: JSON handoff and PNG sequence parity with the preview raster.
const {test}=require('node:test'),A=require('node:assert/strict'),Z=require('node:zlib');
const codec=require('../assets/magic-shield/src/shield-export.js');
const P=require('../assets/template/src/scene-preview.js');
const H=require('../assets/scene-lab/src/scene-lab-core.js');
const X=require('../assets/scene-lab/src/scene-lab-export.js');
const deflate=async b=>Z.deflateSync(b);
function unzip(bytes){
 const b=Buffer.from(bytes),out=new Map();let i=0;
 while(b.readUInt32LE(i)===0x04034b50){
  const n=b.readUInt16LE(i+26),size=b.readUInt32LE(i+18),start=i+30+n,name=b.toString('utf8',i+30,start),data=b.subarray(start,start+size);
  A.equal(Z.crc32(data),b.readUInt32LE(i+14));A.ok(!out.has(name));out.set(name,data);i=start+size;
 }
 A.equal(b.readUInt32LE(i),0x02014b50);A.equal(b.readUInt16LE(b.length-12),out.size);return out;
}
function rgba(p,width,height){
 A.equal(p.readUInt32BE(0),0x89504e47);let i=8,idat=[];
 while(i<p.length){const n=p.readUInt32BE(i),type=p.toString('ascii',i+4,i+8),d=p.subarray(i+8,i+8+n);
  A.equal(Z.crc32(p.subarray(i+4,i+8+n)),p.readUInt32BE(i+8+n));
  if(type==='IHDR'){A.equal(d.readUInt32BE(0),width);A.equal(d.readUInt32BE(4),height);A.equal(d[8],8);A.equal(d[9],6);}
  if(type==='IDAT')idat.push(d);i+=12+n;}
 const raw=Z.inflateSync(Buffer.concat(idat)),stride=width*4,out=new Uint8Array(stride*height);
 for(let y=0;y<height;y++){A.equal(raw[y*(stride+1)],0);out.set(raw.subarray(y*(stride+1)+1,(y+1)*(stride+1)),y*stride);}
 return out;
}
// The PNG codec canonicalizes fully transparent pixels to 0,0,0,0.
function canonical(data){
 const out=new Uint8Array(data);
 for(let i=0;i<out.length;i+=4)if(out[i+3]===0)out.fill(0,i,i+3);
 return out;
}
const expectedRaster=(document,seconds,width,height)=>canonical(P.rasterFrame(
 P.composeFrame({context:document.context,timeline:document.timeline,tSeconds:seconds,anchors:[]}),{width,height}).data);

test('JSON export is the whole document, deterministic and overlay-free',()=>{
 const d=H.demoDocument(),a=X.exportJson(d),b=X.exportJson(d);
 A.equal(a.name,'scene-lab.json');A.deepEqual(a.bytes,b.bytes);
 const payload=JSON.parse(new TextDecoder().decode(a.bytes));
 A.equal(payload.labId,'fx.scene.scene-lab');A.equal(payload.digest,H.digest(d));
 A.deepEqual(payload.document,H.documentParts(d));
 A.deepEqual(payload.summary,H.summary(d));
 A.ok(!JSON.stringify(payload).includes('overlay'));
 A.deepEqual(H.normalizeDocument(payload.document),d);
});

test('PNG sequence manifest and every frame equal the preview raster',async()=>{
 const d=H.demoDocument(),progress=[];
 const r=await X.bakeSequence({document:d,codec,frameCount:6,width:48,height:32,deflate,progress:(...p)=>progress.push(p)});
 const z=unzip(r.zip),m=JSON.parse(z.get('sequence.json'));
 A.deepEqual(m,r.manifest);A.equal(m.labId,'fx.scene.scene-lab');A.equal(m.count,6);A.equal(m.fps,60);
 A.equal(m.digest,H.digest(d));A.deepEqual(m.document,H.documentParts(d));A.equal(m.alpha,'straight-rgba8');
 A.deepEqual(progress,Array.from({length:6},(_,i)=>[i+1,6]));
 A.ok(z.has('README.txt'));
 for(let i=0;i<6;i++){
  const file='frames/frame_'+String(i).padStart(5,'0')+'.png';
  A.equal(m.frames[i].file,file);A.equal(m.frames[i].timeSeconds,i/60);
  A.deepEqual([...rgba(z.get(file),48,32)],[...expectedRaster(d,i/60,48,32)]);
 }
});

test('single-frame bake matches the sequence and frames are isolated',async()=>{
 const d=H.demoDocument();
 const a=await X.bakeSequence({document:d,codec,frameCount:4,width:32,height:24,deflate});
 const b=await X.bakeSequence({document:d,codec,frameCount:4,width:32,height:24,deflate});
 A.deepEqual(a.zip,b.zip);
 const png=await X.bakeFrame({document:d,seconds:3/60,width:32,height:24,codec,deflate});
 A.deepEqual([...rgba(Buffer.from(png),32,24)],[...expectedRaster(d,3/60,32,24)]);
 const z=unzip(a.zip);
 A.deepEqual([...rgba(z.get('frames/frame_00003.png'),32,24)],[...rgba(Buffer.from(png),32,24)]);
 const changed=Object.freeze({...d,timeline:(()=>{const T=require('../assets/template/src/scene-timeline.js');return T.updateClip(d.timeline,'fire',{start:1});})()});
 A.notEqual(H.digest(changed),H.digest(d));
 const base=await X.bakeSequence({document:d,codec,frameCount:4,width:480,height:270,deflate});
 const c=await X.bakeSequence({document:changed,codec,frameCount:4,width:480,height:270,deflate});
 A.notEqual(c.manifest.digest,a.manifest.digest);
 A.notDeepEqual([...unzip(c.zip).get('frames/frame_00002.png')],[...unzip(base.zip).get('frames/frame_00002.png')]);
});

test('invalid dependencies, counts, sizes and seconds reject before packaging',async()=>{
 const d=H.demoDocument();
 for(const o of [{codec:{}},{codec:null},{frameCount:0},{frameCount:3601},{frameCount:1.5},{width:0},{height:4097}])
  await A.rejects(X.bakeSequence({document:d,codec,frameCount:2,width:32,height:24,deflate,...o}));
 await A.rejects(X.bakeFrame({document:d,seconds:-1,width:32,height:24,codec,deflate}));
 await A.rejects(X.bakeFrame({document:d,seconds:11,width:32,height:24,codec,deflate}));
 await A.rejects(X.bakeFrame({document:d,seconds:0,width:32,height:24,codec:{},deflate}));
});

test('cancellation before, during and after frames rejects with no archive',async()=>{
 const d=H.demoDocument();
 for(const phase of ['before','progress','after']){
  const c=new AbortController(),progress=[];
  const args={document:d,codec,frameCount:2,width:32,height:24,deflate,signal:c.signal,progress:(...p)=>progress.push(p)};
  if(phase==='before')c.abort();
  if(phase==='progress')args.progress=()=>c.abort();
  if(phase==='after')args.yieldFrame=async()=>{if(progress.length===2)c.abort();};
  await A.rejects(X.bakeSequence(args),/cancelled/);
 }
});
