(function(root,make){const api=Object.freeze(make(root.FxSpritesheet||(typeof require==='function'?require('./spritesheet-core.js'):null)));if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSpritesheetPng=api;})(globalThis,function(Core){
 'use strict';
 const MAX_ENCODED=80*1048576,MAX_CHUNKS=8192,signature=[137,80,78,71,13,10,26,10];
 const fail=m=>{throw Error('FX-SHEET PNG: '+m);};
 const table=Uint32Array.from({length:256},(_,v)=>{for(let i=0;i<8;i++)v=(v>>>1)^((v&1)?0xedb88320:0);return v;});
 function crc(bytes,start,end){let v=0xffffffff;for(let i=start;i<end;i++)v=(v>>>8)^table[(v^bytes[i])&255];return (v^0xffffffff)>>>0;}
 function parse(bytes){
  if(bytes.length<45||!signature.every((v,i)=>v===bytes[i]))fail('invalid signature or truncated file');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),idat=[];let pos=8,width=0,height=0,phase=0,chunks=0,ended=false;
  while(pos<bytes.length){
   if(++chunks>MAX_CHUNKS||bytes.length-pos<12)fail('chunk budget or truncated header');const n=view.getUint32(pos),end=pos+8+n;if(n>0x7fffffff||end+4>bytes.length)fail('invalid chunk length');
   const type=String.fromCharCode(...bytes.subarray(pos+4,pos+8));if(!/^[A-Za-z]{2}[A-Z][A-Za-z]$/.test(type))fail('invalid chunk type');if(crc(bytes,pos+4,end)!==view.getUint32(end))fail('CRC mismatch: '+type);
   const data=bytes.subarray(pos+8,end);pos=end+4;
   if(phase===0){if(type!=='IHDR'||n!==13)fail('IHDR must be first');width=view.getUint32(end-13);height=view.getUint32(end-9);if(!width||!height||width>Core.LIMITS.dimension||height>Core.LIMITS.dimension||width*height>Core.LIMITS.pixels)fail('image dimensions');if(data[8]!==8||data[9]!==6||data[10]!==0||data[11]!==0||data[12]!==0)fail('only noninterlaced RGBA8 PNG supported');phase=1;continue;}
   if(type==='IDAT'){if(phase===3)fail('nonconsecutive IDAT');phase=2;idat.push(data);continue;}
   if(type==='IEND'){if(n!==0||phase<2||pos!==bytes.length)fail('invalid IEND');ended=true;break;}
   if(['acTL','fcTL','fdAT','tRNS'].includes(type)||type.charCodeAt(0)<97)fail('unsupported chunk: '+type);
   if(phase===2)phase=3;
  }
  if(!ended||!idat.some(b=>b.length))fail('missing IDAT or IEND');return {width,height,idat};
 }
 async function inflate(idat,size){
  if(typeof DecompressionStream!=='function')fail('deflate decoder unavailable');const out=new Uint8Array(size),reader=new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate')).getReader();let offset=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;if(value.length>size-offset)fail('decompressed size exceeds IHDR');out.set(value,offset);offset+=value.length;}if(offset!==size)fail('decompressed size differs from IHDR');return out;}catch(e){try{await reader.cancel();}catch{}throw e;}finally{reader.releaseLock();}
 }
 function paeth(a,b,c){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;}
 function unfilter(raw,width,height){const stride=width*4,pixels=new Uint8Array(stride*height);for(let y=0;y<height;y++){const row=y*(stride+1),filter=raw[row],base=y*stride;if(filter>4)fail('invalid scanline filter');for(let x=0;x<stride;x++){const i=base+x,a=x>=4?pixels[i-4]:0,b=y?pixels[i-stride]:0,c=y&&x>=4?pixels[i-stride-4]:0,p=filter===0?0:filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):paeth(a,b,c);pixels[i]=(raw[row+1+x]+p)&255;}}return pixels;}
 async function create(input){
  const keys=['bytes','assetId','clipId','rights','layout','fps','loop'];if(!input||Object.keys(input).length!==keys.length||keys.some(k=>!Object.hasOwn(input,k)))fail('unexpected fields');
  if(!(input.bytes instanceof Uint8Array)||input.bytes.length>MAX_ENCODED)fail('invalid encoded bytes or budget');if(!globalThis.crypto?.subtle)fail('SHA256 unavailable');
  const bytes=new Uint8Array(input.bytes),{width,height,idat}=parse(bytes),metadata={assetId:input.assetId,clipId:input.clipId,rights:input.rights,layout:JSON.parse(JSON.stringify(input.layout)),fps:input.fps,loop:input.loop};
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  const pixels=unfilter(await inflate(idat,height*(width*4+1)),width,height),sheet=Core.create({schemaVersion:1,...metadata,sourceFileDigest:digest,width,height,pixels,alphaMode:'straight'});
  return Object.freeze({...sheet,manifest:Object.freeze({...sheet.manifest,digestStatus:'verified-encoded-bytes',format:'png-rgba8',colorInterpretation:'raw-channel-values'}),originalBytes:()=>new Uint8Array(bytes)});
 }
 return {MAX_ENCODED,create};
});
