// FX-SHEET-ASSET-01 slice E: deterministic 2.5D turntable view warp. Yaw and pitch
// rotate a flat sheet around its centre; a pinhole camera projects the quad and each
// output pixel is inverse-mapped and alpha-weighted. Pure math only: no wall clock,
// no randomness, no GPU, no per-frame state.
(function(root,make){
 'use strict';const api=Object.freeze(make());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSheetTurntable=api;
})(globalThis,function(){
 'use strict';
 const LIMITS=Object.freeze({dimension:4096,pixels:16777216,angle:75,distance:100000,padding:1024});
 const DEG=Math.PI/180;
 const fail=m=>{throw Error('FX-SHEET-TURNTABLE: '+m);};
 const object=(v,k)=>{if(!v||typeof v!=='object'||Array.isArray(v))fail('invalid '+k);return v;};
 const allowed=(o,keys)=>{object(o,'object');for(const k of Object.keys(o))if(!keys.includes(k))fail('unexpected field '+k);};
 const int=(v,min,max,k)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail('invalid '+k);return v;};
 const bool=(v,k)=>{if(typeof v!=='boolean')fail('invalid '+k);return v;};
 const num=(v,min,max,k)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)fail('invalid '+k);return v;};
 const rgba=(v,w,h,k)=>{if(!(v instanceof Uint8Array||v instanceof Uint8ClampedArray)||v.length!==w*h*4)fail('invalid '+k);return v;};
 const round3=v=>Math.round(v*1000)/1000,round6=v=>Math.round(v*1e6)/1e6;

 // Row-major 3x3 helpers. Points are homogeneous [x,y,1] and are divided by w.
 function mul(a,b){
  const out=new Array(9);
  for(let row=0;row<3;row++)for(let col=0;col<3;col++)out[row*3+col]=a[row*3]*b[col]+a[row*3+1]*b[3+col]+a[row*3+2]*b[6+col];
  return out;
 }
 function invert(h){
  const det=h[0]*(h[4]*h[8]-h[5]*h[7])-h[1]*(h[3]*h[8]-h[5]*h[6])+h[2]*(h[3]*h[7]-h[4]*h[6]);
  if(!Number.isFinite(det)||Math.abs(det)<1e-12)fail('degenerate projection');
  return [
   (h[4]*h[8]-h[5]*h[7])/det,(h[2]*h[7]-h[1]*h[8])/det,(h[1]*h[5]-h[2]*h[4])/det,
   (h[5]*h[6]-h[3]*h[8])/det,(h[0]*h[8]-h[2]*h[6])/det,(h[2]*h[3]-h[0]*h[5])/det,
   (h[3]*h[7]-h[4]*h[6])/det,(h[1]*h[6]-h[0]*h[7])/det,(h[0]*h[4]-h[1]*h[3])/det,
  ];
 }
 function project(h,x,y){
  const w=h[6]*x+h[7]*y+h[8];
  if(!(w>1e-9))return null;
  return Object.freeze({x:(h[0]*x+h[1]*y+h[2])/w,y:(h[3]*x+h[4]*y+h[5])/w,w});
 }

 // Camera at distance d on +Z looking at the sheet plane z=0, focal length = d so
 // zero rotation is exactly identity. Rotation order is yaw about Y, then pitch about
 // X; positive yaw turns the right edge away from the viewer. Corners are continuous
 // sheet coordinates (0,0),(w,0),(w,h),(0,h), not pixel indices.
 function planTurntable(input){
  allowed(input,['width','height','yaw','pitch','distance','padding']);
  const width=int(input.width,1,LIMITS.dimension,'width'),height=int(input.height,1,LIMITS.dimension,'height');
  if(width*height>LIMITS.pixels)fail('pixel budget');
  const yaw=input.yaw===undefined?0:num(input.yaw,-LIMITS.angle,LIMITS.angle,'yaw');
  const pitch=input.pitch===undefined?0:num(input.pitch,-LIMITS.angle,LIMITS.angle,'pitch');
  const distance=input.distance===undefined?4*Math.max(width,height):num(input.distance,1,LIMITS.distance,'distance');
  const padding=input.padding===undefined?0:int(input.padding,0,LIMITS.padding,'padding');
  const cosY=Math.cos(yaw*DEG),sinY=Math.sin(yaw*DEG),cosP=Math.cos(pitch*DEG),sinP=Math.sin(pitch*DEG);
  // Centred sheet coordinates -> screen, normalised by the camera distance.
  const centred=[cosY,0,0, sinY*sinP,cosP,0, sinY*cosP/distance,-sinP/distance,1];
  const toCentred=[1,0,-width/2, 0,1,-height/2, 0,0,1];
  const corners=[[0,0],[width,0],[width,height],[0,height]];
  const hSource=mul(centred,toCentred);
  const projected=[];
  for(const [x,y] of corners){
   const w=hSource[6]*x+hSource[7]*y+hSource[8];
   if(!(w>1e-6))fail('plane crosses the camera');
   const point=project(hSource,x,y);
   if(!point)fail('plane crosses the camera');
   projected.push(point);
  }
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const point of projected){minX=Math.min(minX,point.x);minY=Math.min(minY,point.y);maxX=Math.max(maxX,point.x);maxY=Math.max(maxY,point.y);}
  // Continuous origin (may be fractional) keeps half-pixel alignment exact for odd
  // dimensions, so zero rotation is a byte-identical identity for every size.
  const originX=minX-padding,originY=minY-padding;
  const frameWidth=Math.ceil(maxX-minX-1e-9)+2*padding,frameHeight=Math.ceil(maxY-minY-1e-9)+2*padding;
  if(frameWidth<1||frameHeight<1||frameWidth>LIMITS.dimension||frameHeight>LIMITS.dimension||frameWidth*frameHeight>LIMITS.pixels)fail('output bounds exceed limits');
  const homography=mul([1,0,-originX, 0,1,-originY, 0,0,1],hSource);
  const inverse=invert(homography);
  const nz=v=>v===0?0:v;
  const quad=Object.freeze(corners.map(([x,y])=>{
   const point=project(homography,x,y);
   if(!point)fail('degenerate projection');
   return Object.freeze({x:nz(point.x),y:nz(point.y)});
  }));
  const fov=round3(2*Math.atan((Math.max(width,height)/2)/distance)/DEG);
  return Object.freeze({schemaVersion:1,kind:'turntable-view',width,height,yaw,pitch,distance,focal:distance,fov,padding,bounds:Object.freeze({x:nz(originX),y:nz(originY),width:frameWidth,height:frameHeight}),frameWidth,frameHeight,quad,homography:Object.freeze(homography.map(nz)),inverse:Object.freeze(inverse.map(nz))});
 }

 const isPlan=v=>!!v&&typeof v==='object'&&v.schemaVersion===1&&v.kind==='turntable-view'&&Array.isArray(v.homography)&&v.homography.length===9&&Array.isArray(v.inverse)&&v.inverse.length===9&&Number.isSafeInteger(v.frameWidth)&&v.frameWidth>0&&Number.isSafeInteger(v.frameHeight)&&v.frameHeight>0&&Number.isSafeInteger(v.width)&&v.width>0&&Number.isSafeInteger(v.height)&&v.height>0;
 function usePlan(plan){
  if(!isPlan(plan))fail('invalid plan');
  if(plan.frameWidth>LIMITS.dimension||plan.frameHeight>LIMITS.dimension||plan.frameWidth*plan.frameHeight>LIMITS.pixels)fail('plan bounds exceed limits');
  const inverse=plan.inverse.map(value=>num(value,-1e12,1e12,'inverse'));
  return {width:plan.width,height:plan.height,frameWidth:plan.frameWidth,frameHeight:plan.frameHeight,inverse};
 }
 // Alpha-weighted bilinear sampling identical to sheet-normalize: straight sampling
 // weights RGB by coverage alpha and unpremultiplies, so transparent neighbours never
 // darken edges; premultiplied sampling keeps the caller's representation as-is.
 function clamp(v){return v<0?0:v>255?255:v;}
 function sampleStraight(src,w,h,sx,sy){
  const x0=Math.floor(sx-0.5),y0=Math.floor(sy-0.5),fx=sx-0.5-x0,fy=sy-0.5-y0;
  let ar=0,ag=0,ab=0,aa=0;
  for(let j=0;j<2;j++){
   const y=y0+j,wy=j?fy:1-fy;
   if(wy===0||y<0||y>=h)continue;
   for(let i=0;i<2;i++){
    const x=x0+i,wx=i?fx:1-fx,wt=wx*wy;
    if(wt===0||x<0||x>=w)continue;
    const o=(y*w+x)*4,a=src[o+3];
    if(!a)continue;
    const wa=wt*a;
    ar+=wa*src[o];ag+=wa*src[o+1];ab+=wa*src[o+2];aa+=wa;
   }
  }
  if(aa===0)return null;
  const alpha=clamp(Math.round(aa));
  if(!alpha)return null;
  return [clamp(Math.round(ar/aa)),clamp(Math.round(ag/aa)),clamp(Math.round(ab/aa)),alpha];
 }
 function samplePremultiplied(src,w,h,sx,sy){
  const x0=Math.floor(sx-0.5),y0=Math.floor(sy-0.5),fx=sx-0.5-x0,fy=sy-0.5-y0;
  let ar=0,ag=0,ab=0,aa=0;
  for(let j=0;j<2;j++){
   const y=y0+j,wy=j?fy:1-fy;
   if(wy===0||y<0||y>=h)continue;
   for(let i=0;i<2;i++){
    const x=x0+i,wx=i?fx:1-fx,wt=wx*wy;
    if(wt===0||x<0||x>=w)continue;
    const o=(y*w+x)*4;
    ar+=wt*src[o];ag+=wt*src[o+1];ab+=wt*src[o+2];aa+=wt*src[o+3];
   }
  }
  if(aa===0)return null;
  const alpha=clamp(Math.round(aa));
  if(!alpha)return null;
  return [clamp(Math.round(ar)),clamp(Math.round(ag)),clamp(Math.round(ab)),alpha];
 }
 function renderTurntable(plan,frame,input){
  const p=usePlan(plan);
  object(frame,'frame');
  allowed(frame,['width','height','pixels','colorProfile']);
  const width=int(frame.width,1,LIMITS.dimension,'frame width'),height=int(frame.height,1,LIMITS.dimension,'frame height');
  if(width!==p.width||height!==p.height)fail('frame dimensions differ from plan');
  const src=rgba(frame.pixels,width,height,'frame pixels');
  if(input===undefined)input={};
  allowed(input,['premultiplied']);
  const premultiplied=input.premultiplied===undefined?false:bool(input.premultiplied,'premultiplied');
  const outWidth=p.frameWidth,outHeight=p.frameHeight,dst=new Uint8Array(outWidth*outHeight*4),inv=p.inverse;
  let sampled=0;
  for(let py=0;py<outHeight;py++){
   for(let px=0;px<outWidth;px++){
    const x=px+0.5,y=py+0.5,w=inv[6]*x+inv[7]*y+inv[8];
    if(!(w>1e-12))continue;
    const sx=(inv[0]*x+inv[1]*y+inv[2])/w,sy=(inv[3]*x+inv[4]*y+inv[5])/w;
    if(sx<0||sy<0||sx>width||sy>height)continue;
    const c=premultiplied?samplePremultiplied(src,width,height,sx,sy):sampleStraight(src,width,height,sx,sy);
    if(!c)continue;
    const o=(py*outWidth+px)*4;
    dst[o]=c[0];dst[o+1]=c[1];dst[o+2]=c[2];dst[o+3]=c[3];sampled++;
   }
  }
  return Object.freeze({schemaVersion:1,kind:'turntable-frame',width:outWidth,height:outHeight,pixels:dst,colorProfile:frame.colorProfile===undefined?null:frame.colorProfile,alphaMode:premultiplied?'premultiplied':'straight',sampledPixels:sampled,emptyPixels:outWidth*outHeight-sampled,coverage:round6(sampled/(outWidth*outHeight))});
 }

 return {LIMITS,planTurntable,renderTurntable};
});
