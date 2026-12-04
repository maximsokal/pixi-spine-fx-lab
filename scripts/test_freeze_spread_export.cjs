'use strict';
const A=require('node:assert/strict'),{test}=require('node:test');
const S=require('../assets/freeze-spread/src/freeze-spread-core.js'),X=require('../assets/freeze-spread/src/freeze-spread-export.js'),C=require('../assets/magic-shield/src/shield-export.js'),P=require('../assets/template/src/spritesheet-png.js');
async function fixture(w=20,h=12){
 const pixels=new Uint8Array(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,inside=x>=2&&x<w-2&&y>=2&&y<h-2&&!(x>=8&&x<12&&y>=5&&y<8);pixels[i]=30;pixels[i+1]=60;pixels[i+2]=90;pixels[i+3]=inside?200:0;}
 return {w,h,pixels,png:await C.encodePng({pixels,width:w,height:h,alpha:'straight'})};
}
function config(){const c=S.defaults();Object.assign(c.layers.frost,{x:3,y:3});Object.assign(c.layers.branches,{x:10,y:6});Object.assign(c.layers.mist,{x:10,y:6});return c;}
function entries(zip){
 const d=new DataView(zip.buffer,zip.byteOffset,zip.byteLength),files=new Map();let pos=0;
 while(d.getUint32(pos,true)===0x04034b50){const size=d.getUint32(pos+18,true),length=d.getUint16(pos+26,true),extra=d.getUint16(pos+28,true),name=new TextDecoder().decode(zip.subarray(pos+30,pos+30+length)),start=pos+30+length+extra;A.ok(!files.has(name));files.set(name,zip.slice(start,start+size));pos=start+size;}
 return files;
}
async function decode(bytes){const s=await P.create({bytes,assetId:'test',clipId:'still',rights:'unknown',layout:{mode:'grid',rows:1,columns:1,frameCount:1},fps:60,loop:false});return s.frame(0);}
test('forty deterministic PNG frames equal plan samples and the manifest mirrors the preset',async()=>{
 const f=await fixture(),plan=await S.compile(f.png,config()),progress=[];
 const {zip,manifest}=await X.bakeSequence(plan,{progress:(i,n)=>progress.push([i,n])}),files=entries(zip);
 A.equal(files.size,42);A.equal(manifest.effectId,'fx.ice.freeze-spread');A.equal(manifest.backend,'cpu-static');A.equal(manifest.count,40);A.equal(manifest.fps,60);A.equal(manifest.alpha,'straight-rgba8');A.equal(manifest.width,f.w);A.equal(manifest.height,f.h);
 A.deepEqual(manifest.settings,JSON.parse(JSON.stringify(plan.settings)));A.deepEqual(manifest.nuclei,plan.nuclei);A.equal(manifest.source.sha256,plan.source.sha256);
 A.deepEqual(JSON.parse(new TextDecoder().decode(files.get('sequence.json'))),manifest);
 for(const row of manifest.frames){A.equal(row.timeSeconds,row.frame/60);A.deepEqual(await decode(files.get(row.file)),plan.sample(row.frame).rgba);}
 A.deepEqual(progress,Array.from({length:40},(_,i)=>[i+1,40]));
 A.deepEqual((await X.bakeSequence(plan)).zip,zip);
});
test('crop, held extra frames, cancellation and byte budgets fail closed',async()=>{
 const f=await fixture(),plan=await S.compile(f.png,config());
 const {zip,manifest}=await X.bakeSequence(plan,{crop:{x:2,y:1,width:8,height:6},frameCount:44}),files=entries(zip);
 A.equal(manifest.width,8);A.equal(manifest.height,6);A.equal(manifest.count,44);A.equal(manifest.frames.at(-1).sourceFrame,39);A.equal(manifest.crop.x,2);
 const last=await decode(files.get(manifest.frames.at(-1).file)),sample=plan.sample(39),expected=new Uint8Array(8*6*4);
 for(let y=0;y<6;y++)expected.set(sample.rgba.subarray(((1+y)*f.w+2)*4,((1+y)*f.w+2+8)*4),y*8*4);
 A.deepEqual(last,expected);
 const abort=new AbortController();
 await A.rejects(X.bakeSequence(plan,{signal:abort.signal,progress:i=>{if(i===3)abort.abort();}}),/cancelled/);
 await A.rejects(X.bakeSequence(plan,{pngLimit:1}),/PNG budget/);
 await A.rejects(X.bakeSequence(plan,{zipLimit:22}),/ZIP budget/);
 await A.rejects(X.bakeSequence({}),/compiled plan/);
 await A.rejects(X.bakeSequence(plan,{crop:{x:18,y:0,width:8,height:8}}),/crop outside/);
 await A.rejects(X.bakeSequence(plan,{frameCount:0}),/frame count/);
});
test('cropPixels is exact and rejects invalid rasters',async()=>{
 const f=await fixture(),crop={x:1,y:2,width:4,height:3},out=X.cropPixels(f.pixels,f.w,f.h,crop);
 A.equal(out.width,4);A.equal(out.height,3);A.equal(out.pixels.length,4*3*4);
 for(let y=0;y<3;y++)A.deepEqual([...out.pixels.slice(y*16,(y+1)*16)],[...f.pixels.slice(((2+y)*f.w+1)*4,((2+y)*f.w+1+4)*4)]);
 A.throws(()=>X.cropPixels(new Uint8Array(3),f.w,f.h,crop),/invalid RGBA/);
 A.throws(()=>X.cropPixels(f.pixels,f.w,f.h,{x:-1,y:0,width:4,height:3}),/crop/);
});
