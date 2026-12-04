// FX-SHEET-ASSET-01 slice A: source-art sheet intake, grid evidence and provenance manifest.
(function(root,make){
 'use strict';const api=Object.freeze(make());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSheet=api;
})(globalThis,function(){
 'use strict';
 const LIMITS=Object.freeze({dimension:4096,pixels:16777216,frames:3600,fps:120,encodedBytes:80*1048576});
 const fail=m=>{throw Error('FX-SHEET-INTAKE: '+m);};
 const object=(v,k)=>{if(!v||typeof v!=='object'||Array.isArray(v))fail('invalid '+k);return v;};
 const exact=(o,keys)=>{object(o,'object');if(Object.keys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k)))fail('unexpected fields');};
 const allowed=(o,keys)=>{object(o,'object');for(const k of Object.keys(o))if(!keys.includes(k))fail('unexpected field '+k);};
 const int=(v,min,max,k)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail('invalid '+k);return v;};
 const bool=(v,k)=>{if(typeof v!=='boolean')fail('invalid '+k);return v;};
 const id=(v,k)=>{if(typeof v!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(v))fail('invalid '+k);return v;};
 const hex=(v,k)=>{if(typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v))fail('invalid '+k);return v;};
 const confidence=(v,k)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>1)fail('invalid '+k);return v;};
 const round3=v=>Math.round(v*1000)/1000;

 // SHA-256 over raw encoded bytes; pure JS so the UMD module stays browser and Node compatible.
 const SHA_K=Object.freeze([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
 const rotr=(v,n)=>((v>>>n)|(v<<(32-n)))>>>0;
 function sha256Hex(input){
  if(!(input instanceof Uint8Array))fail('sha256 requires bytes');
  const len=input.length,bit=len*8,total=((len+9+63)>>6)<<6,block=new Uint8Array(total),view=new DataView(block.buffer);
  block.set(input);block[len]=0x80;view.setUint32(total-8,Math.floor(bit/4294967296));view.setUint32(total-4,bit>>>0);
  let h0=0x6a09e667,h1=0xbb67ae85,h2=0x3c6ef372,h3=0xa54ff53a,h4=0x510e527f,h5=0x9b05688c,h6=0x1f83d9ab,h7=0x5be0cd19;
  const w=new Uint32Array(64);
  for(let off=0;off<total;off+=64){
   for(let i=0;i<16;i++)w[i]=view.getUint32(off+i*4);
   for(let i=16;i<64;i++){const a=w[i-15],b=w[i-2];w[i]=(w[i-16]+((rotr(a,7)^rotr(a,18)^(a>>>3))>>>0)+w[i-7]+((rotr(b,17)^rotr(b,19)^(b>>>10))>>>0))>>>0;}
   let a=h0,b=h1,c=h2,d=h3,e=h4,f=h5,g=h6,h=h7;
   for(let i=0;i<64;i++){
    const t1=(h+((rotr(e,6)^rotr(e,11)^rotr(e,25))>>>0)+((e&f)^(~e&g))+SHA_K[i]+w[i])>>>0,t2=(((rotr(a,2)^rotr(a,13)^rotr(a,22))>>>0)+((a&b)^(a&c)^(b&c)))>>>0;
    h=g;g=f;f=e;e=(d+t1)>>>0;d=c;c=b;b=a;a=(t1+t2)>>>0;
   }
   h0=(h0+a)>>>0;h1=(h1+b)>>>0;h2=(h2+c)>>>0;h3=(h3+d)>>>0;h4=(h4+e)>>>0;h5=(h5+f)>>>0;h6=(h6+g)>>>0;h7=(h7+h)>>>0;
  }
  return [h0,h1,h2,h3,h4,h5,h6,h7].map(v=>v.toString(16).padStart(8,'0')).join('');
 }

 const PNG_SIG=Object.freeze([137,80,78,71,13,10,26,10]);
 const CRC_TABLE=Uint32Array.from({length:256},(_,v)=>{for(let i=0;i<8;i++)v=(v>>>1)^((v&1)?0xedb88320:0);return v;});
 function crc32(bytes,start,end){let v=0xffffffff;for(let i=start;i<end;i++)v=(v>>>8)^CRC_TABLE[(v^bytes[i])&255];return (v^0xffffffff)>>>0;}
 const u32=(b,o)=>((b[o]<<24|b[o+1]<<16|b[o+2]<<8|b[o+3])>>>0);
 const le32=(b,o)=>((b[o]|b[o+1]<<8|b[o+2]<<16|b[o+3]<<24)>>>0);
 const le24=(b,o)=>b[o]|b[o+1]<<8|b[o+2]<<16;
 const le16=(b,o)=>b[o]|b[o+1]<<8;
 const u16=(b,o)=>b[o]<<8|b[o+1];
 const ascii=(b,start,end)=>{let s='';for(let i=start;i<end;i++)s+=String.fromCharCode(b[i]);return s;};

 function parsePngStructure(bytes){
  if(!(bytes instanceof Uint8Array))fail('PNG bytes required');
  if(bytes.length<45||bytes.length>LIMITS.encodedBytes||!PNG_SIG.every((v,i)=>v===bytes[i]))fail('invalid PNG signature or size');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),idat=[];
  let pos=8,header=null,ended=false,colorSpace='unknown',trns=null,plte=null,apng=false;
  while(pos<bytes.length){
   if(bytes.length-pos<12)fail('truncated PNG chunk');
   const length=view.getUint32(pos);
   if(length>0x7fffffff||pos+12+length>bytes.length)fail('truncated PNG chunk');
   const type=String.fromCharCode(bytes[pos+4],bytes[pos+5],bytes[pos+6],bytes[pos+7]);
   if(!/^[A-Za-z]{2}[A-Z][A-Za-z]$/.test(type))fail('invalid PNG chunk type');
   const end=pos+8+length;
   if(crc32(bytes,pos+4,end)!==view.getUint32(end))fail('PNG CRC mismatch: '+type);
   const data=bytes.subarray(pos+8,end);
   if(!header&&type!=='IHDR')fail('IHDR must be first');
   if(type==='IHDR'){
    if(header||length!==13)fail('invalid IHDR');
    const width=view.getUint32(end-13),height=view.getUint32(end-9);
    if(!width||!height||width>LIMITS.dimension||height>LIMITS.dimension||width*height>LIMITS.pixels)fail('PNG dimensions');
    const bitDepth=data[8],colorType=data[9];
    if(![0,2,3,4,6].includes(colorType))fail('unsupported PNG color type');
    if(data[10]!==0||data[11]!==0||data[12]!==0)fail('only noninterlaced PNG supported');
    const depths={0:[1,2,4,8,16],2:[8,16],3:[1,2,4,8],4:[8,16],6:[8,16]};
    if(!depths[colorType].includes(bitDepth))fail('invalid PNG bit depth');
    header={width,height,bitDepth,colorType};
   }else if(type==='IDAT'){idat.push(data);}
   else if(type==='IEND'){if(length!==0||pos+12!==bytes.length)fail('invalid PNG IEND');ended=true;break;}
   else if(type==='acTL'){apng=true;}
   else if(type==='tRNS'){trns=data;}
   else if(type==='PLTE'){plte=data;}
   else if(type==='iCCP'){colorSpace='icc';}
   else if(type==='sRGB'&&colorSpace!=='icc'){colorSpace='srgb';}
   else if(type==='gAMA'&&colorSpace==='unknown'){colorSpace='gamma';}
   else if(/^[A-Z]/.test(type[0])&&type!=='acTL')fail('unsupported critical PNG chunk: '+type);
   pos=end+4;
  }
  if(!header||!ended||!idat.length)fail('missing PNG IHDR, IDAT or IEND');
  if(apng)fail('animated PNG not supported');
  return {header,idat,trns,plte,colorSpace};
 }

 function paeth(a,b,c){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;}
 function unfilter(raw,width,height,bpp){
  const stride=width*bpp,pixels=new Uint8Array(stride*height);
  for(let y=0;y<height;y++){
   const row=y*(stride+1),filter=raw[row],base=y*stride;
   if(filter>4)fail('invalid PNG filter');
   for(let x=0;x<stride;x++){
    const i=base+x,a=x>=bpp?pixels[i-bpp]:0,b=y?pixels[i-stride]:0,c=y&&x>=bpp?pixels[i-stride-bpp]:0;
    const p=filter===0?0:filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):paeth(a,b,c);
    pixels[i]=(raw[row+1+x]+p)&255;
   }
  }
  return pixels;
 }
 async function inflate(parts,size){
  if(typeof DecompressionStream!=='function')fail('deflate decoder unavailable');
  const reader=new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate')).getReader(),out=new Uint8Array(size);
  let offset=0;
  try{
   for(;;){const {done,value}=await reader.read();if(done)break;if(value.length>size-offset)fail('decompressed PNG exceeds expected size');out.set(value,offset);offset+=value.length;}
   if(offset!==size)fail('decompressed PNG size differs from header');
   return out;
  }finally{reader.releaseLock();}
 }
 async function decodePng(bytes){
  const {header,idat,trns,plte}=parsePngStructure(bytes),{width,height,bitDepth,colorType}=header;
  if(bitDepth!==8)fail('PNG decode supports 8-bit samples only');
  const channels={0:1,2:3,3:1,4:2,6:4}[colorType],stride=width*channels;
  const raw=await inflate(idat,height*(stride+1)),data=unfilter(raw,width,height,channels),pixels=new Uint8Array(width*height*4);
  let palette=null,grayKey=null,rgbKey=null;
  if(colorType===3){if(!plte||plte.length%3||plte.length>768)fail('missing PNG palette');palette=plte;}
  if(trns){if(colorType===0&&trns.length===2)grayKey=trns[1];else if(colorType===2&&trns.length===6)rgbKey=[trns[1],trns[3],trns[5]];}
  for(let i=0,o=0;i<width*height;i++,o+=channels){
   let r,g,b,a=255;
   if(colorType===0){r=g=b=data[o];if(grayKey!==null&&r===grayKey)a=0;}
   else if(colorType===2){r=data[o];g=data[o+1];b=data[o+2];if(rgbKey&&r===rgbKey[0]&&g===rgbKey[1]&&b===rgbKey[2])a=0;}
   else if(colorType===3){const index=data[o];if(index*3+2>=palette.length)fail('PNG palette index out of range');r=palette[index*3];g=palette[index*3+1];b=palette[index*3+2];a=trns&&index<trns.length?trns[index]:255;}
   else if(colorType===4){r=g=b=data[o];a=data[o+1];}
   else {r=data[o];g=data[o+1];b=data[o+2];a=data[o+3];}
   pixels[i*4]=r;pixels[i*4+1]=g;pixels[i*4+2]=b;pixels[i*4+3]=a;
  }
  return Object.freeze({width,height,pixels});
 }

 function parseWebpFile(bytes){
  if(bytes.length<20||ascii(bytes,0,4)!=='RIFF'||ascii(bytes,8,12)!=='WEBP')fail('invalid WebP signature');
  if(le32(bytes,4)+8!==bytes.length)fail('truncated or oversized WebP RIFF container');
  let pos=12,width=0,height=0,alpha=false,animated=false,icc=false,image=false;
  while(pos+8<=bytes.length){
   const type=ascii(bytes,pos,pos+4),length=le32(bytes,pos+4);pos+=8;
   if(pos+length>bytes.length)fail('truncated WebP chunk');
   if(type==='VP8X'){
    if(length!==10)fail('invalid WebP VP8X');
    const flags=bytes[pos];
    icc=!!(flags&0x20);alpha=alpha||!!(flags&0x10);animated=!!(flags&0x02);
    width=le24(bytes,pos+4)+1;height=le24(bytes,pos+7)+1;
   }else if(type==='VP8 '){
    if(length<10)fail('invalid WebP VP8');
    if(bytes[pos+3]!==0x9d||bytes[pos+4]!==0x01||bytes[pos+5]!==0x2a)fail('invalid WebP VP8 frame');
    width=le16(bytes,pos+6)&0x3fff;height=le16(bytes,pos+8)&0x3fff;image=true;
   }else if(type==='VP8L'){
    if(length<5||bytes[pos]!==0x2f)fail('invalid WebP VP8L');
    const bits=le32(bytes,pos+1);
    width=(bits&0x3fff)+1;height=((bits>>>14)&0x3fff)+1;alpha=alpha||((bits>>>28)&1)===1;image=true;
   }else if(type==='ALPH'){alpha=true;}
   else if(type==='ANIM'){animated=true;}
   else if(type==='ICCP'){icc=true;}
   pos+=length+(length&1);
  }
  if(pos!==bytes.length)fail('truncated or trailing WebP chunk');
  if(animated)fail('animated WebP not supported');
  if(!image||!width||!height)fail('missing WebP image data');
  return Object.freeze({format:'webp',width,height,hasAlpha:alpha,colorSpace:icc?'icc':'srgb',fileSize:bytes.length});
 }

 function parseJpegFile(bytes){
  if(bytes.length<4||bytes[0]!==0xff||bytes[1]!==0xd8)fail('invalid JPEG signature');
  if(bytes[bytes.length-2]!==0xff||bytes[bytes.length-1]!==0xd9)fail('truncated JPEG (missing EOI)');
  let pos=2,width=0,height=0,icc=false,frame=false;
  while(pos<bytes.length-2){
   if(bytes[pos]!==0xff)fail('invalid JPEG marker');
   while(pos<bytes.length&&bytes[pos]===0xff)pos++;
   const marker=bytes[pos++];
   if(marker===0xd8||marker===0x01||(marker>=0xd0&&marker<=0xd7))continue;
   if(marker===0xd9)break;
   if(marker===0xda)break;
   if(pos+2>bytes.length)fail('truncated JPEG segment');
   const length=u16(bytes,pos);
   if(length<2||pos+length>bytes.length)fail('truncated JPEG segment');
   if(marker>=0xc0&&marker<=0xcf&&marker!==0xc4&&marker!==0xc8&&marker!==0xcc){height=u16(bytes,pos+3);width=u16(bytes,pos+5);frame=true;}
   if(marker===0xe2&&length>=14&&ascii(bytes,pos+2,pos+12)==='ICC_PROFILE')icc=true;
   pos+=length;
  }
  if(!frame||!width||!height)fail('missing JPEG frame header');
  if(width>LIMITS.dimension||height>LIMITS.dimension||width*height>LIMITS.pixels)fail('JPEG dimensions');
  return Object.freeze({format:'jpeg',width,height,hasAlpha:false,colorSpace:icc?'icc':'unknown',fileSize:bytes.length});
 }

 function parseSheetFile(bytes){
  if(!(bytes instanceof Uint8Array))fail('encoded bytes required');
  if(!bytes.length||bytes.length>LIMITS.encodedBytes)fail('encoded file size');
  if(bytes.length>=8&&PNG_SIG.every((v,i)=>v===bytes[i])){
   const {header,trns,colorSpace}=parsePngStructure(bytes);
   return Object.freeze({format:'png',width:header.width,height:header.height,hasAlpha:header.colorType===4||header.colorType===6||trns!==null,colorSpace,fileSize:bytes.length,bitDepth:header.bitDepth,colorType:header.colorType});
  }
  if(bytes.length>=12&&ascii(bytes,0,4)==='RIFF'&&ascii(bytes,8,12)==='WEBP')return parseWebpFile(bytes);
  if(bytes.length>=2&&bytes[0]===0xff&&bytes[1]===0xd8)return parseJpegFile(bytes);
  fail('unsupported file format (PNG, WebP or opaque JPEG required)');
 }

 function bandsOf(counts){
  const out=[];let start=-1;
  for(let i=0;i<=counts.length;i++){
   const filled=i<counts.length&&counts[i]>0;
   if(filled&&start<0)start=i;
   else if(!filled&&start>=0){out.push({start,end:i});start=-1;}
  }
  return out;
 }
 function analyze(input){
  if(!input||typeof input!=='object')fail('alpha input required');
  const width=int(input.width,1,LIMITS.dimension,'width'),height=int(input.height,1,LIMITS.dimension,'height');
  if(width*height>LIMITS.pixels)fail('pixel budget');
  const alpha=input.alpha;
  if(!(alpha instanceof Uint8Array||alpha instanceof Uint8ClampedArray)||alpha.length!==width*height)fail('alpha plane must match width*height');
  const xFg=new Uint32Array(width),yFg=new Uint32Array(height);let foreground=0;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(alpha[y*width+x]){xFg[x]++;yFg[y]++;foreground++;}
  if(!foreground)fail('no foreground pixels in alpha plane');
  return {width,height,xBands:bandsOf(xFg),yBands:bandsOf(yFg)};
 }
 function uniformity(bands){
  if(bands.length<=1)return 1;
  const widths=bands.map(b=>b.end-b.start),min=Math.min(...widths),max=Math.max(...widths);
  return max?min/max:0;
 }
 function gridConfidence(width,height,columns,rows,xBands,yBands){
  if(columns===1&&rows===1)return 0.2;
  const u=Math.min(uniformity(xBands),uniformity(yBands));
  const d=((width%columns===0?1:0)+(height%rows===0?1:0))/2;
  let c=0.35+0.3*u+0.15*d+0.1;
  if(u<0.6)c=Math.min(c,0.45);
  if(u<0.25)c=Math.min(c,0.3);
  return round3(Math.min(0.9,c));
 }
 function detectGrid(input){
  const a=analyze(input),columns=a.xBands.length,rows=a.yBands.length;
  return Object.freeze({columns,rows,confidence:gridConfidence(a.width,a.height,columns,rows,a.xBands,a.yBands)});
 }
 function detectCellBounds(input){
  const a=analyze(input),columns=a.xBands.length,rows=a.yBands.length;
  const freeze=b=>Object.freeze({start:b.start,end:b.end,width:b.end-b.start});
  const columnBounds=Object.freeze(a.xBands.map(freeze)),rowBounds=Object.freeze(a.yBands.map(freeze));
  return Object.freeze({columns,rows,columnBounds,rowBounds,uneven:new Set(columnBounds.map(b=>b.width)).size>1||new Set(rowBounds.map(b=>b.width)).size>1,confidence:gridConfidence(a.width,a.height,columns,rows,a.xBands,a.yBands)});
 }

 function detectAlphaMode(input){
  if(!input||typeof input!=='object')fail('alpha mode input required');
  const width=int(input.width,1,LIMITS.dimension,'width'),height=int(input.height,1,LIMITS.dimension,'height');
  if(width*height>LIMITS.pixels)fail('pixel budget');
  const pixels=input.pixels;
  if(!(pixels instanceof Uint8Array||pixels instanceof Uint8ClampedArray)||pixels.length!==width*height*4)fail('RGBA pixels must match width*height*4');
  let translucent=0,opaque=0,violations=0,saturated=0;
  for(let i=0;i<width*height;i++){
   const a=pixels[i*4+3];
   if(a===0)continue;
   if(a===255){opaque++;continue;}
   translucent++;
   const m=Math.max(pixels[i*4],pixels[i*4+1],pixels[i*4+2]);
   if(m>a)violations++;
   if(m===a)saturated++;
  }
  if(!translucent)return Object.freeze({mode:opaque?'opaque':'straight',confidence:opaque?1:0});
  if(violations)return Object.freeze({mode:'straight',confidence:round3(violations/translucent>0.05?0.95:0.85)});
  return Object.freeze({mode:'premultiplied',confidence:round3(Math.min(0.9,0.5+0.4*saturated/translucent))});
 }

 function validateSourceCells(cells,bounds){
  if(!Array.isArray(cells)||!cells.length||cells.length>LIMITS.frames)fail('source cells required');
  object(bounds,'cell bounds');
  const width=int(bounds.width,1,LIMITS.dimension,'image width'),height=int(bounds.height,1,LIMITS.dimension,'image height');
  if(width*height>LIMITS.pixels)fail('pixel budget');
  const frameWidth=bounds.frameWidth===undefined?null:int(bounds.frameWidth,1,width,'normalized frame width');
  const frameHeight=bounds.frameHeight===undefined?null:int(bounds.frameHeight,1,height,'normalized frame height');
  const out=[],warnings=[];
  for(const [index,cell] of cells.entries()){
   exact(cell,['x','y','width','height']);
   const x=int(cell.x,0,width,'cell x'),y=int(cell.y,0,height,'cell y'),w=int(cell.width,1,width,'cell width'),h=int(cell.height,1,height,'cell height');
   if(x>=width||y>=height)fail('cell '+index+' starts outside image');
   if(frameWidth!==null&&(w>frameWidth||h>frameHeight))fail('cell '+index+' exceeds normalized frame size');
   if(x+w>width||y+h>height)warnings.push(Object.freeze({code:'NEEDS_SOURCE',cell:index,reason:'cell crosses image edge',x,y,width:w,height:h}));
   out.push(Object.freeze({x,y,width:w,height:h}));
  }
  for(let i=0;i<out.length;i++)for(let j=i+1;j<out.length;j++){
   const a=out[i],b=out[j];
   if(a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height)fail('overlapping source cells '+i+' and '+j);
  }
  return Object.freeze({ok:!warnings.length,cells:Object.freeze(out),warnings:Object.freeze(warnings)});
 }

 function boundWidth(bounds,max,label){
  if(!Array.isArray(bounds)||!bounds.length)fail('invalid '+label);
  return Math.max(...bounds.map(b=>{object(b,label);const start=int(b.start,0,max-1,label+' start'),end=int(b.end,start+1,max,label+' end');return end-start;}));
 }

 function parseSheetMetadata(input){
  allowed(input,['width','height','columns','rows','frameCount','frameWidth','frameHeight','fps','loop','grid','file']);
  let file=null;
  if(input.file!==undefined){
   file=object(input.file,'file');
   if(!['png','webp','jpeg'].includes(file.format))fail('invalid file format');
   if(!Number.isSafeInteger(file.width)||!Number.isSafeInteger(file.height)||file.width<1||file.height<1||file.width>LIMITS.dimension||file.height>LIMITS.dimension)fail('invalid file dimensions');
  }
  const width=input.width!==undefined?int(input.width,1,LIMITS.dimension,'width'):file?file.width:fail('width required');
  const height=input.height!==undefined?int(input.height,1,LIMITS.dimension,'height'):file?file.height:fail('height required');
  if(width*height>LIMITS.pixels)fail('pixel budget');
  if(file&&(file.width!==width||file.height!==height))fail('file dimensions differ from metadata');
  let grid=null;
  if(input.grid!==undefined){
   grid=object(input.grid,'grid');
   if(grid.confidence!==undefined)confidence(grid.confidence,'grid confidence');
   if(grid.columnBounds!==undefined)boundWidth(grid.columnBounds,width,'grid column bounds');
   if(grid.rowBounds!==undefined)boundWidth(grid.rowBounds,height,'grid row bounds');
  }
  const sources={},warnings=[];
  let columns;
  if(input.columns!==undefined){columns=int(input.columns,1,width,'columns');sources.columns='manual';}
  else if(grid&&grid.columns!==undefined){columns=int(grid.columns,1,width,'grid columns');sources.columns='heuristic';}
  else {columns=1;sources.columns='default';}
  let rows;
  if(input.rows!==undefined){rows=int(input.rows,1,height,'rows');sources.rows='manual';}
  else if(grid&&grid.rows!==undefined){rows=int(grid.rows,1,height,'grid rows');sources.rows='heuristic';}
  else {rows=1;sources.rows='default';}
  if(sources.columns==='default'||sources.rows==='default')warnings.push(Object.freeze({code:'GRID_DEFAULTED'}));
  let frameWidth;
  if(input.frameWidth!==undefined){frameWidth=int(input.frameWidth,1,width,'frame width');sources.frameWidth='manual';}
  else if(width%columns===0){frameWidth=width/columns;sources.frameWidth='derived';}
  else if(grid&&grid.columnBounds!==undefined){frameWidth=boundWidth(grid.columnBounds,width,'grid column bounds');sources.frameWidth='heuristic';}
  else fail('frameWidth required: grid does not divide image width');
  let frameHeight;
  if(input.frameHeight!==undefined){frameHeight=int(input.frameHeight,1,height,'frame height');sources.frameHeight='manual';}
  else if(height%rows===0){frameHeight=height/rows;sources.frameHeight='derived';}
  else if(grid&&grid.rowBounds!==undefined){frameHeight=boundWidth(grid.rowBounds,height,'grid row bounds');sources.frameHeight='heuristic';}
  else fail('frameHeight required: grid does not divide image height');
  if(columns*frameWidth>width)fail('columns exceed image width');
  else if(columns*frameWidth<width)warnings.push(Object.freeze({code:'TRAILING_MARGIN',axis:'x'}));
  if(rows*frameHeight>height)fail('rows exceed image height');
  else if(rows*frameHeight<height)warnings.push(Object.freeze({code:'TRAILING_MARGIN',axis:'y'}));
  let frameCount;
  if(input.frameCount!==undefined){frameCount=int(input.frameCount,1,Math.min(columns*rows,LIMITS.frames),'frame count');sources.frameCount='manual';}
  else if(columns*rows>LIMITS.frames)fail('grid exceeds frame budget');
  else {frameCount=columns*rows;sources.frameCount='derived';}
  if(frameCount<columns*rows)warnings.push(Object.freeze({code:'UNUSED_TRAILING_CELLS',unused:columns*rows-frameCount}));
  if(file&&file.format==='jpeg'&&frameCount>1)fail('JPEG only supports a single opaque frame');
  let fps;
  if(input.fps!==undefined){fps=int(input.fps,1,LIMITS.fps,'fps');sources.fps='manual';}
  else {fps=30;sources.fps='default';warnings.push(Object.freeze({code:'FPS_DEFAULTED'}));}
  let loop;
  if(input.loop!==undefined){loop=bool(input.loop,'loop');sources.loop='manual';}
  else {loop=frameCount>1;sources.loop='default';warnings.push(Object.freeze({code:'LOOP_DEFAULTED'}));}
  if(frameCount===1&&loop)warnings.push(Object.freeze({code:'STILL_LOOP_IGNORED'}));
  if(sources.columns==='heuristic'||sources.rows==='heuristic'){
   const c=grid&&grid.confidence!==undefined?grid.confidence:0;
   if(c<0.5)warnings.push(Object.freeze({code:'GRID_HEURISTIC_LOW_CONFIDENCE',confidence:c}));
  }
  return Object.freeze({schemaVersion:1,width,height,columns,rows,frameCount,frameWidth,frameHeight,fps,loop,kind:frameCount===1?'still':'animation',gridConfidence:grid&&grid.confidence!==undefined?grid.confidence:null,sources:Object.freeze(sources),warnings:Object.freeze(warnings)});
 }

 function buildManifest(input){
  allowed(input,['assetId','sourceFileDigest','sourceBytes','rights','width','height','sourceCells','normalizedFrameWidth','normalizedFrameHeight','gridColumns','alphaMode','fps','loop','clipId','direction','tags','anchorMode','gridConfidence','alphaConfidence']);
  const assetId=id(input.assetId,'asset ID'),clipId=id(input.clipId,'clip ID');
  if(!['user-owned','licensed','unknown'].includes(input.rights))fail('invalid rights');
  const width=int(input.width,1,LIMITS.dimension,'width'),height=int(input.height,1,LIMITS.dimension,'height');
  if(width*height>LIMITS.pixels)fail('pixel budget');
  if(!Array.isArray(input.sourceCells)||!input.sourceCells.length||input.sourceCells.length>LIMITS.frames)fail('invalid source cells');
  let maxW=0,maxH=0;
  for(const c of input.sourceCells)if(c&&typeof c==='object'){if(Number.isSafeInteger(c.width)&&c.width>maxW)maxW=c.width;if(Number.isSafeInteger(c.height)&&c.height>maxH)maxH=c.height;}
  const normalizedFrameWidth=input.normalizedFrameWidth!==undefined?int(input.normalizedFrameWidth,1,LIMITS.dimension,'normalized frame width'):maxW;
  const normalizedFrameHeight=input.normalizedFrameHeight!==undefined?int(input.normalizedFrameHeight,1,LIMITS.dimension,'normalized frame height'):maxH;
  const validated=validateSourceCells(input.sourceCells,{width,height,frameWidth:normalizedFrameWidth,frameHeight:normalizedFrameHeight});
  const gridColumns=int(input.gridColumns,1,width,'grid columns');
  if(!['straight','premultiplied','opaque'].includes(input.alphaMode))fail('invalid alpha mode');
  const fps=int(input.fps,1,LIMITS.fps,'fps'),loop=bool(input.loop,'loop'),warnings=[...validated.warnings];
  let digest;
  if(input.sourceBytes!==undefined){
   const bytes=input.sourceBytes;
   if(!(bytes instanceof Uint8Array)||!bytes.length)fail('invalid source bytes');
   if(bytes.length>LIMITS.encodedBytes)fail('source bytes exceed budget');
   digest=sha256Hex(bytes);
   if(input.sourceFileDigest!==undefined&&hex(input.sourceFileDigest,'source digest')!==digest)fail('source digest does not match raw bytes');
  }else{
   digest=hex(input.sourceFileDigest,'source digest');
   warnings.push(Object.freeze({code:'DIGEST_DECLARED_NOT_REHASHED'}));
  }
  if(input.gridConfidence!==undefined){const c=confidence(input.gridConfidence,'grid confidence');if(c<0.5)warnings.push(Object.freeze({code:'GRID_HEURISTIC_LOW_CONFIDENCE',confidence:c}));}
  if(input.alphaConfidence!==undefined){const c=confidence(input.alphaConfidence,'alpha confidence');if(c<0.6)warnings.push(Object.freeze({code:'ALPHA_MODE_UNCERTAIN',confidence:c}));}
  const frameCount=validated.cells.length;
  if(frameCount===1&&loop)warnings.push(Object.freeze({code:'STILL_LOOP_IGNORED'}));
  const optional={};
  if(input.direction!==undefined){if(!['forward','reverse','pingpong'].includes(input.direction))fail('invalid direction');optional.direction=input.direction;}
  if(input.anchorMode!==undefined){if(!['top-left','center','bottom-center'].includes(input.anchorMode))fail('invalid anchor mode');optional.anchorMode=input.anchorMode;}
  if(input.tags!==undefined){
   if(!Array.isArray(input.tags)||input.tags.length>16)fail('invalid tags');
   const seen=new Set();
   optional.tags=Object.freeze(input.tags.map((tag,index)=>{const value=id(tag,'tag '+index);if(seen.has(value))fail('duplicate tag');seen.add(value);return value;}));
  }
  return Object.freeze({schemaVersion:1,assetId,sourceFileDigest:digest,rights:input.rights,width,height,sourceCells:validated.cells,normalizedFrameWidth,normalizedFrameHeight,frameCount,gridColumns,alphaMode:input.alphaMode,fps,frameDuration:1/fps,clipId,loop,warnings:Object.freeze(warnings),...optional});
 }

 return {LIMITS,sha256Hex,parseSheetFile,decodePng,parseSheetMetadata,detectGrid,detectCellBounds,detectAlphaMode,validateSourceCells,buildManifest};
});
