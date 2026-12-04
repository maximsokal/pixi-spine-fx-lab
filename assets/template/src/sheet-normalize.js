// FX-SHEET-ASSET-01 slice B: normalization planning for fixed canonical cells or one
// uniform content anchor, with alpha-safe borders, irreversible-loss warnings and
// lossless raw-byte preservation. No chroma keying: color removal is out of scope.
(function(root,make){
 'use strict';const api=Object.freeze(make());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSheetNormalize=api;
})(globalThis,function(){
 'use strict';
 const LIMITS=Object.freeze({dimension:4096,pixels:16777216,frames:3600,scale:64});
 const MODES=Object.freeze(['fixed-cell','content-anchor']);
 const EDGES=Object.freeze(['left','right','top','bottom']);
 const fail=m=>{throw Error('FX-SHEET-NORMALIZE: '+m);};
 const object=(v,k)=>{if(!v||typeof v!=='object'||Array.isArray(v))fail('invalid '+k);return v;};
 const allowed=(o,keys)=>{object(o,'object');for(const k of Object.keys(o))if(!keys.includes(k))fail('unexpected field '+k);};
 const int=(v,min,max,k)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail('invalid '+k);return v;};
 const num=(v,min,max,k)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)fail('invalid '+k);return v;};
 const bool=(v,k)=>{if(typeof v!=='boolean')fail('invalid '+k);return v;};
 const rgba=(v,w,h,k)=>{if(!(v instanceof Uint8Array||v instanceof Uint8ClampedArray)||v.length!==w*h*4)fail('invalid '+k);return v;};
 // FX sheets may legitimately contain a green flame or a green object. Key removal is
 // never applied here, and asking for it is an explicit error instead of a silent loss.
 const noChroma=o=>{if(o&&Object.hasOwn(o,'chromaKey'))fail('chromaKey is not supported: color removal is out of scope for FX sheets, where a green flame or green object is legitimate content');};
 const freezePoint=(x,y)=>Object.freeze({x,y});

 function contentBounds(pixels,w,h){
  let minX=w,minY=h,maxX=-1,maxY=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(pixels[(y*w+x)*4+3]){
   if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y;
  }
  return maxX<0?null:Object.freeze({x:minX,y:minY,width:maxX-minX+1,height:maxY-minY+1});
 }
 function unionBounds(list){
  let minX=Infinity,minY=Infinity,maxX=-1,maxY=-1;
  for(const b of list)if(b){minX=Math.min(minX,b.x);minY=Math.min(minY,b.y);maxX=Math.max(maxX,b.x+b.width);maxY=Math.max(maxY,b.y+b.height);}
  return maxX<0?null:Object.freeze({x:minX,y:minY,width:maxX-minX,height:maxY-minY});
 }
 function parsePadding(value){
  if(value===undefined)return Object.freeze({top:0,right:0,bottom:0,left:0});
  if(typeof value==='number'){const p=int(value,0,LIMITS.dimension,'padding');return Object.freeze({top:p,right:p,bottom:p,left:p});}
  allowed(value,['top','right','bottom','left']);
  const get=k=>value[k]===undefined?0:int(value[k],0,LIMITS.dimension,'padding '+k);
  return Object.freeze({top:get('top'),right:get('right'),bottom:get('bottom'),left:get('left')});
 }
 function point(v,k){
  object(v,k);allowed(v,['x','y']);
  return freezePoint(num(v.x,0,LIMITS.dimension,k+' x'),num(v.y,0,LIMITS.dimension,k+' y'));
 }

 function planNormalization(input){
  object(input,'options');
  allowed(input,['cells','mode','frameWidth','frameHeight','anchor','frameAnchor','padding','maxScale','chromaKey']);
  noChroma(input);
  const cells=input.cells;
  if(!Array.isArray(cells)||!cells.length||cells.length>LIMITS.frames)fail('cells required');
  const mode=input.mode===undefined?'fixed-cell':input.mode;
  if(!MODES.includes(mode))fail('invalid mode');
  const meta=[];
  let maxW=0,maxH=0;
  for(const [index,cell] of cells.entries()){
   object(cell,'cell '+index);
   allowed(cell,['width','height','pixels','colorProfile']);
   const width=int(cell.width,1,LIMITS.dimension,'cell width'),height=int(cell.height,1,LIMITS.dimension,'cell height');
   if(width*height>LIMITS.pixels)fail('pixel budget');
   const pixels=cell.pixels===undefined?null:rgba(cell.pixels,width,height,'cell pixels');
   meta.push({width,height,pixels});
   if(width>maxW)maxW=width;if(height>maxH)maxH=height;
  }
  const frameWidth=input.frameWidth===undefined?maxW:int(input.frameWidth,1,LIMITS.dimension,'frame width');
  const frameHeight=input.frameHeight===undefined?maxH:int(input.frameHeight,1,LIMITS.dimension,'frame height');
  if(frameWidth*frameHeight>LIMITS.pixels)fail('pixel budget');
  const padding=parsePadding(input.padding);
  const outWidth=frameWidth+padding.left+padding.right,outHeight=frameHeight+padding.top+padding.bottom;
  if(outWidth>LIMITS.dimension||outHeight>LIMITS.dimension)fail('padded frame exceeds dimension limit');
  if(mode==='fixed-cell'&&(frameWidth<maxW||frameHeight<maxH))fail('canonical frame smaller than source cell');

  let scale=1,maxScale=1,union=null,anchor,frameAnchor,planCells;
  if(mode==='content-anchor'){
   maxScale=input.maxScale===undefined?1:num(input.maxScale,1e-6,LIMITS.scale,'maxScale');
   const bounds=meta.map((c,index)=>{
    if(!c.pixels)fail('content-anchor requires cell pixels (cell '+index+')');
    return contentBounds(c.pixels,c.width,c.height);
   });
   union=unionBounds(bounds);
   if(union)scale=Math.min(maxScale,frameWidth/union.width,frameHeight/union.height);
   anchor=input.anchor===undefined?freezePoint(union?union.x+union.width/2:frameWidth/2,union?union.y+union.height/2:frameHeight/2):point(input.anchor,'anchor');
   frameAnchor=input.frameAnchor===undefined?freezePoint(frameWidth/2,frameHeight/2):point(input.frameAnchor,'frameAnchor');
   if(union){
    if(scale===1){
     const offX=Math.round(frameAnchor.x-anchor.x),offY=Math.round(frameAnchor.y-anchor.y);
     if(union.x+offX<0||union.y+offY<0||union.x+union.width+offX>frameWidth||union.y+union.height+offY>frameHeight)fail('anchor places content outside the canonical frame');
    }else{
     const x0=frameAnchor.x+(union.x-anchor.x)*scale,y0=frameAnchor.y+(union.y-anchor.y)*scale;
     const x1=frameAnchor.x+(union.x+union.width-anchor.x)*scale,y1=frameAnchor.y+(union.y+union.height-anchor.y)*scale;
     if(x0<-1e-9||y0<-1e-9||x1>frameWidth+1e-9||y1>frameHeight+1e-9)fail('anchor places content outside the canonical frame');
    }
   }
   planCells=bounds.map((b,index)=>Object.freeze({
    index,width:meta[index].width,height:meta[index].height,contentBounds:b,
    mappedBounds:b?Object.freeze({x:frameAnchor.x+(b.x-anchor.x)*scale,y:frameAnchor.y+(b.y-anchor.y)*scale,width:b.width*scale,height:b.height*scale}):null,
   }));
  }else{
   if(input.anchor!==undefined||input.frameAnchor!==undefined||input.maxScale!==undefined)fail('anchor and maxScale require content-anchor mode');
   anchor=freezePoint(frameWidth/2,frameHeight/2);frameAnchor=freezePoint(frameWidth/2,frameHeight/2);
   planCells=meta.map((c,index)=>Object.freeze({index,width:c.width,height:c.height,contentBounds:null,mappedBounds:null}));
  }
  return Object.freeze({schemaVersion:1,mode,frameWidth,frameHeight,outWidth,outHeight,padding,scale,maxScale,anchor,frameAnchor,unionBounds:union,cells:Object.freeze(planCells)});
 }

 function copyInto(src,w,h,dst,dw,ox,oy){
  for(let y=0;y<h;y++)dst.set(src.subarray(y*w*4,(y+1)*w*4),((y+oy)*dw+ox)*4);
 }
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

 function placeAnchored(plan,meta,src,width,height,dst,outWidth,padding,premultiplied){
  const b=meta.contentBounds;
  if(!b)return Object.freeze({x:padding.left,y:padding.top,width:0,height:0});
  const {anchor,frameAnchor,scale}=plan;
  if(scale===1){
   const offX=Math.round(frameAnchor.x-anchor.x),offY=Math.round(frameAnchor.y-anchor.y);
   for(let y=0;y<b.height;y++){
    for(let x=0;x<b.width;x++){
     const sx=b.x+x,sy=b.y+y,so=(sy*width+sx)*4,o=((sy+offY+padding.top)*outWidth+(sx+offX+padding.left))*4;
     dst[o]=src[so];dst[o+1]=src[so+1];dst[o+2]=src[so+2];dst[o+3]=src[so+3];
    }
   }
   return Object.freeze({x:padding.left+b.x+offX,y:padding.top+b.y+offY,width:b.width,height:b.height});
  }
  const x0=Math.max(0,Math.floor(frameAnchor.x+(b.x-anchor.x)*scale));
  const y0=Math.max(0,Math.floor(frameAnchor.y+(b.y-anchor.y)*scale));
  const x1=Math.min(plan.frameWidth,Math.ceil(frameAnchor.x+(b.x+b.width-anchor.x)*scale));
  const y1=Math.min(plan.frameHeight,Math.ceil(frameAnchor.y+(b.y+b.height-anchor.y)*scale));
  for(let dy=y0;dy<y1;dy++){
   for(let dx=x0;dx<x1;dx++){
    const sx=anchor.x+(dx+0.5-frameAnchor.x)/scale,sy=anchor.y+(dy+0.5-frameAnchor.y)/scale;
    const c=premultiplied?samplePremultiplied(src,width,height,sx,sy):sampleStraight(src,width,height,sx,sy);
    if(!c)continue;
    const o=((dy+padding.top)*outWidth+(dx+padding.left))*4;
    dst[o]=c[0];dst[o+1]=c[1];dst[o+2]=c[2];dst[o+3]=c[3];
   }
  }
  return Object.freeze({x:padding.left+x0,y:padding.top+y0,width:x1-x0,height:y1-y0});
 }

 // Memory tradeoff: frames are fresh RGBA buffers, while `sources` aliases the caller's
 // input entries and pixel buffers. Both representations stay alive in the result, so a
 // full sheet is roughly doubled; drop `sources` (or the input) when only normalized
 // frames are needed. Source bytes are never rewritten: no keying, no alpha conversion.
 function applyNormalization(plan,cellPixelData,options){
  object(plan,'plan');
  if(plan.schemaVersion!==1||!MODES.includes(plan.mode))fail('invalid plan');
  if(!Array.isArray(plan.cells)||!plan.cells.length)fail('invalid plan cells');
  const frameWidth=int(plan.frameWidth,1,LIMITS.dimension,'plan frame width');
  const frameHeight=int(plan.frameHeight,1,LIMITS.dimension,'plan frame height');
  const outWidth=int(plan.outWidth,1,LIMITS.dimension,'plan output width');
  const outHeight=int(plan.outHeight,1,LIMITS.dimension,'plan output height');
  const scale=num(plan.scale,1e-9,LIMITS.scale,'plan scale');
  const anchor=point(plan.anchor,'plan anchor'),frameAnchor=point(plan.frameAnchor,'plan frame anchor');
  const pad=object(plan.padding,'plan padding');
  const padding=Object.freeze({top:int(pad.top,0,LIMITS.dimension,'padding'),right:int(pad.right,0,LIMITS.dimension,'padding'),bottom:int(pad.bottom,0,LIMITS.dimension,'padding'),left:int(pad.left,0,LIMITS.dimension,'padding')});
  if(options===undefined)options={};
  allowed(options,['premultiplied','chromaKey']);
  noChroma(options);
  const premultiplied=options.premultiplied===undefined?false:bool(options.premultiplied,'premultiplied');
  if(!Array.isArray(cellPixelData)||cellPixelData.length!==plan.cells.length)fail('cell pixel data must match plan cells');
  const sources=[],frames=[],warnings=[];
  for(let index=0;index<plan.cells.length;index++){
   const meta=object(plan.cells[index],'plan cell'),entry=object(cellPixelData[index],'cell pixel data');
   allowed(entry,['width','height','pixels','colorProfile']);
   const width=int(entry.width,1,LIMITS.dimension,'cell width'),height=int(entry.height,1,LIMITS.dimension,'cell height');
   if(width!==meta.width||height!==meta.height)fail('cell dimensions differ from plan');
   const src=rgba(entry.pixels,width,height,'cell pixels');
   const edge={left:0,right:0,top:0,bottom:0};
   for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(src[(y*width+x)*4+3]){
    if(x===0)edge.left++;if(x===width-1)edge.right++;if(y===0)edge.top++;if(y===height-1)edge.bottom++;
   }
   const edges=EDGES.filter(k=>edge[k]>0);
   if(edges.length)warnings.push(Object.freeze({code:'irreversible-loss',cell:index,edges:Object.freeze(edges),edgePixels:Object.freeze({left:edge.left,right:edge.right,top:edge.top,bottom:edge.bottom})}));
   const dst=new Uint8Array(outWidth*outHeight*4);
   let placement;
   if(plan.mode==='fixed-cell'){
    placement=Object.freeze({x:padding.left,y:padding.top,width,height});
    copyInto(src,width,height,dst,outWidth,padding.left,padding.top);
   }else{
    const bounds=meta.contentBounds;
    if(bounds!==null&&bounds!==undefined){
     object(bounds,'content bounds');
     int(bounds.x,0,LIMITS.dimension,'content x');int(bounds.y,0,LIMITS.dimension,'content y');
     int(bounds.width,1,LIMITS.dimension,'content width');int(bounds.height,1,LIMITS.dimension,'content height');
    }
    const view=Object.freeze({anchor,frameAnchor,scale,frameWidth,frameHeight});
    placement=placeAnchored(view,meta,src,width,height,dst,outWidth,padding,premultiplied);
   }
   sources.push(entry);
   frames.push(Object.freeze({index,width:outWidth,height:outHeight,pixels:dst,colorProfile:entry.colorProfile===undefined?null:entry.colorProfile,placement,scale,lossy:edges.length>0}));
  }
  return Object.freeze({schemaVersion:1,mode:plan.mode,scale,alphaMode:premultiplied?'premultiplied':'straight',frameWidth:outWidth,frameHeight:outHeight,frames:Object.freeze(frames),sources:Object.freeze(sources),warnings:Object.freeze(warnings)});
 }

 return {LIMITS,MODES,planNormalization,applyNormalization};
});
