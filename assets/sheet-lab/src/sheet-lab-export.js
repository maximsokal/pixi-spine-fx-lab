// FX-SHEET-LAB: JSON handoff and PNG packaging from one sheet-lab document.
// PNG bytes come from the same normalized/recolored frames the editor previews, so the
// exported pixels are exactly the preview pixels without editor overlays. The PNG codec
// is injected by the caller (FxShieldExport in the browser build).
(function(root,factory){
 'use strict';
 const api=Object.freeze(factory(root.FxSheetLab||(typeof require==='function'?require('./sheet-lab-core.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSheetLabExport=api;
})(globalThis,function(H){
 'use strict';
 if(!H||H.VERSION!==1)throw Error('Sheet Lab export requires FxSheetLab v1');
 const VERSION=1,CAP=192*1048576;
 const fail=m=>{throw Error('Sheet Lab export: '+m);};
 const integer=(v,k,min,max)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail('invalid '+k);return v;};
 const enc=s=>new TextEncoder().encode(s);
 const sortValue=value=>{
  if(Array.isArray(value))return value.map(sortValue);
  if(value&&typeof value==='object'&&!(value instanceof Uint8Array)){
   const out={};
   for(const key of Object.keys(value).sort())out[key]=sortValue(value[key]);
   return out;
  }
  return value;
 };
 // JSON handoff: the whole lab document, its digest and a summary. No timestamp, path
 // or editor state, so the bytes are reproducible.
 function exportJson(document){
  const payload=sortValue({schemaVersion:1,labId:H.LAB_ID,document:H.documentParts(document),digest:H.digest(document),summary:H.summary(document)});
  const bytes=enc(JSON.stringify(payload,null,2));
  return Object.freeze({name:'sheet-lab.json',bytes,payload});
 }
 async function encode({pixels,width,height,codec,deflate}){
  if(!codec||typeof codec.encodePng!=='function')fail('PNG codec required');
  integer(width,'width',1,4096);integer(height,'height',1,4096);
  return codec.encodePng({pixels,width,height,alpha:'straight'},deflate);
 }
 // Single preview frame, either the normalized/recolored frame or its turntable view.
 async function bakeFrame({document,pixels,frameIndex=0,turntable=false,codec,deflate}){
  let frame;
  if(turntable)frame=H.turntableFrame(document,pixels,frameIndex).view;
  else{
   const variant=H.variantFrames(document,pixels);
   integer(frameIndex,'frame index',0,variant.frames.length-1);
   frame=variant.frames[frameIndex];
  }
  const bytes=await encode({pixels:frame.pixels,width:frame.width,height:frame.height,codec,deflate});
  return Object.freeze({name:turntable?'sheet-lab-turntable.png':'sheet-lab-frame.png',bytes,width:frame.width,height:frame.height,frameIndex});
 }
 // Contact sheet: every variant frame laid out in the document's own grid order.
 async function bakeSheet({document,pixels,codec,deflate}){
  const {frames}=H.variantFrames(document,pixels);
  if(!frames.length)fail('no frames');
  const columns=document.metadata.columns,rows=Math.ceil(frames.length/columns);
  const width=frames[0].width,height=frames[0].height;
  const outWidth=columns*width,outHeight=rows*height;
  if(outWidth>4096||outHeight>4096)fail('contact sheet exceeds dimension limits');
  const out=new Uint8Array(outWidth*outHeight*4);
  frames.forEach((frame,index)=>{
   const x=(index%columns)*width,y=Math.floor(index/columns)*height;
   for(let row=0;row<height;row++)out.set(frame.pixels.subarray(row*width*4,(row+1)*width*4),((y+row)*outWidth+x)*4);
  });
  const bytes=await encode({pixels:out,width:outWidth,height:outHeight,codec,deflate});
  return Object.freeze({name:'sheet-lab-frames.png',bytes,width:outWidth,height:outHeight,frameCount:frames.length});
 }
// Deterministic zlib container with stored (uncompressed) deflate blocks. It is injected into the EXISTING PNG encoder
 // (FxShieldExport.encodePng) so the demo sheet PNG, and therefore its SHA-256 identity, is byte-stable across engines.
 function storedDeflate(raw){
  if(!(raw instanceof Uint8Array))fail('storedDeflate needs bytes');
  const blocks=Math.max(1,Math.ceil(raw.length/65535)),out=new Uint8Array(2+blocks*5+raw.length+4);
  out[0]=0x78;out[1]=0x01;
  let offset=2,position=0,a=1,b=0;
  for(let index=0;index<blocks;index++){
   const length=Math.min(65535,raw.length-position);
   out[offset++]=index===blocks-1?1:0;
   out[offset++]=length&255;out[offset++]=length>>>8;out[offset++]=(~length)&255;out[offset++]=((~length)>>>8)&255;
   out.set(raw.subarray(position,position+length),offset);offset+=length;position+=length;
  }
  for(let i=0;i<raw.length;i++){a=(a+raw[i])%65521;b=(b+a)%65521;}
  out[offset++]=b>>>8;out[offset++]=b&255;out[offset++]=a>>>8;out[offset++]=a&255;
  return out;
 }
 return {VERSION,CAP,exportJson,bakeFrame,bakeSheet,storedDeflate};
});
