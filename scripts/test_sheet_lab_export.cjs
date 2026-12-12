'use strict';
// #72 Sheet Lab acceptance: JSON handoff and PNG parity with the editor frames.
const {test}=require('node:test'),A=require('node:assert/strict'),Z=require('node:zlib');
const fs=require('node:fs'),path=require('node:path');
const codec=require('../assets/magic-shield/src/shield-export.js');
const H=require('../assets/sheet-lab/src/sheet-lab-core.js');
const X=require('../assets/sheet-lab/src/sheet-lab-export.js');
const deflate=async b=>Z.deflateSync(b);

const FIX=path.join(__dirname,'fixtures','sheet-intake');
const read=name=>new Uint8Array(fs.readFileSync(path.join(FIX,name)));
async function fixtureDocument(){
 const sheet=await H.ingestSheet({bytes:read('png_rgba_2x2.png'),name:'png_rgba_2x2.png'});
 return {sheet,document:H.detectGrid(H.createDocument({sheet}),sheet.pixels)};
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

test('JSON export is the whole document, deterministic and editor-state free',async()=>{
 const {document}=await fixtureDocument();
 const a=X.exportJson(document),b=X.exportJson(document);
 A.equal(a.name,'sheet-lab.json');A.deepEqual(a.bytes,b.bytes);
 const payload=JSON.parse(new TextDecoder().decode(a.bytes));
 A.equal(payload.labId,'fx.sheet.sheet-lab');A.equal(payload.digest,H.digest(document));
 A.deepEqual(payload.document,H.documentParts(document));
 A.deepEqual(payload.summary,H.summary(document));
 A.ok(!JSON.stringify(payload).includes('selected'));
 A.deepEqual(H.normalizeDocument(payload.document),document);
});

test('bakeFrame emits a real PNG equal to the variant frame pixels',async()=>{
 const {sheet,document}=await fixtureDocument();
 const recolored=H.setRecolor(document,{variantId:'v1',rules:[{from:Array.from(H.paletteEntries(document,sheet.pixels).entries[0].rgb),to:[0,255,0]}]});
 const variant=H.variantFrames(recolored,sheet.pixels);
 for(const index of [0,2]){
  const result=await X.bakeFrame({document:recolored,pixels:sheet.pixels,frameIndex:index,codec,deflate});
  A.equal(result.name,'sheet-lab-frame.png');A.equal(result.frameIndex,index);
  A.equal(result.width,variant.frames[index].width);
  A.deepEqual([...rgba(Buffer.from(result.bytes),result.width,result.height)],[...canonical(variant.frames[index].pixels)]);
 }
 const turntable=await X.bakeFrame({document:H.setTurntable(recolored,{yaw:25}),pixels:sheet.pixels,frameIndex:0,turntable:true,codec,deflate});
 A.equal(turntable.name,'sheet-lab-turntable.png');
 A.deepEqual([...rgba(Buffer.from(turntable.bytes),turntable.width,turntable.height)],[...canonical(H.turntableFrame(H.setTurntable(recolored,{yaw:25}),sheet.pixels,0).view.pixels)]);
});

test('bakeSheet lays every frame out in the document grid order',async()=>{
 const {sheet,document}=await fixtureDocument();
 const result=await X.bakeSheet({document,pixels:sheet.pixels,codec,deflate});
 const frames=H.variantFrames(document,sheet.pixels).frames;
 A.equal(result.name,'sheet-lab-frames.png');A.equal(result.frameCount,frames.length);
 A.equal(result.width,document.metadata.columns*frames[0].width);
 A.equal(result.height,Math.ceil(frames.length/document.metadata.columns)*frames[0].height);
 const pixels=rgba(Buffer.from(result.bytes),result.width,result.height);
 frames.forEach((frame,index)=>{
  const x=(index%document.metadata.columns)*frame.width,y=Math.floor(index/document.metadata.columns)*frame.height;
  for(let row=0;row<frame.height;row++){
   const start=((y+row)*result.width+x)*4;
   A.deepEqual([...pixels.subarray(start,start+frame.width*4)],[...canonical(frame.pixels).subarray(row*frame.width*4,(row+1)*frame.width*4)]);
  }
 });
});

test('invalid codec, frame index and pixel data reject before packaging',async()=>{
 const {sheet,document}=await fixtureDocument();
 await A.rejects(X.bakeFrame({document,pixels:sheet.pixels,frameIndex:0,codec:{},deflate}),/PNG codec/);
 await A.rejects(X.bakeFrame({document,pixels:sheet.pixels,frameIndex:9,codec,deflate}),/frame index/);
 await A.rejects(X.bakeSheet({document,pixels:new Uint8Array(3),codec,deflate}),/pixels must match/);
});


// ---- BUG-004: deterministic stored-block zlib for the demo sheet PNG (existing encodePng, injected deflate) ----
test('storedDeflate is a valid, deterministic zlib stream for every block boundary',()=>{
 for(const size of [0,1,255,65534,65535,65536,131070,200001]){
  const raw=new Uint8Array(size);for(let i=0;i<size;i++)raw[i]=(i*31+7)&255;
  const out=X.storedDeflate(raw);
  A.equal(out[0],0x78);A.equal(out[1],0x01);A.equal(((out[0]<<8)|out[1])%31,0,'valid zlib header check bits');
  A.deepEqual([...Z.inflateSync(Buffer.from(out))],[...raw],'inflates to the input at size '+size);
  A.deepEqual([...X.storedDeflate(raw)],[...out],'deterministic');
 }
});
test('storedDeflate rejects non-byte input',()=>{
 for(const bad of [null,undefined,'abc',[1,2,3],{}])A.throws(()=>X.storedDeflate(bad),/bytes/);
});
test('existing encodePng with storedDeflate yields decodable PNG with a stable hash',async()=>{
 const sheet=H.syntheticSheet();
 const png=await codec.encodePng({pixels:sheet.pixels,width:sheet.file.width,height:sheet.file.height,alpha:'straight'},async raw=>X.storedDeflate(raw));
 const again=await codec.encodePng({pixels:sheet.pixels,width:sheet.file.width,height:sheet.file.height,alpha:'straight'},async raw=>X.storedDeflate(raw));
 A.deepEqual([...png],[...again]);
 const ingested=await H.ingestSheet({bytes:png,name:'demo-sheet'});
 A.deepEqual([...ingested.pixels],[...sheet.pixels]);
 A.equal(ingested.file.fileSize,png.length);
});
