(function(root,make){const api=Object.freeze(make());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSpritesheet=api;})(globalThis,function(){
 'use strict';
 const LIMITS=Object.freeze({dimension:4096,pixels:16777216,frames:3600,outputPixels:33554432,fps:120,fxFrame:1000000000});
 const fail=m=>{throw RangeError('FX-SHEET: '+m);};
 function exact(o,keys){if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k)))fail('unexpected fields');}
 function integer(v,min,max,k){if(!Number.isSafeInteger(v)||v<min||v>max)fail('invalid '+k);return v;}
 function id(v,k){if(typeof v!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(v))fail('invalid '+k);return v;}
 function normalizeLayout(layout,width,height){
  const mode=layout?.mode;let cells,frameWidth,frameHeight;
  if(mode==='grid'){
   exact(layout,['mode','columns','rows','frameCount']);const cols=integer(layout.columns,1,width,'columns'),rows=integer(layout.rows,1,height,'rows'),count=integer(layout.frameCount,1,Math.min(cols*rows,LIMITS.frames),'frame count');
   if(width%cols||height%rows)fail('grid does not divide source dimensions');frameWidth=width/cols;frameHeight=height/rows;
   cells=Array.from({length:count},(_,i)=>({x:i%cols*frameWidth,y:Math.floor(i/cols)*frameHeight,width:frameWidth,height:frameHeight}));
  }else if(mode==='cells'){
   exact(layout,['mode','cells','frameWidth','frameHeight']);frameWidth=integer(layout.frameWidth,1,LIMITS.dimension,'frame width');frameHeight=integer(layout.frameHeight,1,LIMITS.dimension,'frame height');
   if(!Array.isArray(layout.cells))fail('invalid cells');integer(layout.cells.length,1,LIMITS.frames,'frame count');
   cells=Array.from(layout.cells,c=>{exact(c,['x','y','width','height']);const x=integer(c.x,0,width-1,'cell x'),y=integer(c.y,0,height-1,'cell y'),w=integer(c.width,1,Math.min(width-x,frameWidth),'cell width'),h=integer(c.height,1,Math.min(height-y,frameHeight),'cell height');return {x,y,width:w,height:h};});
  }else fail('unknown layout');
  if(frameWidth*frameHeight*cells.length>LIMITS.outputPixels)fail('normalized output budget');
  return {cells,frameWidth,frameHeight};
 }
 function create(input){
  exact(input,['schemaVersion','assetId','clipId','sourceFileDigest','rights','width','height','pixels','alphaMode','layout','fps','loop']);
  if(input.schemaVersion!==1||input.alphaMode!=='straight')fail('requires v1 straight RGBA');
  const assetId=id(input.assetId,'asset ID'),clipId=id(input.clipId,'clip ID'),digest=input.sourceFileDigest,rights=input.rights;
  if(typeof digest!=='string'||! /^[a-f0-9]{64}$/.test(digest))fail('invalid source digest');if(!['user-owned','licensed','unknown'].includes(rights))fail('invalid rights');
  const width=integer(input.width,1,LIMITS.dimension,'width'),height=integer(input.height,1,LIMITS.dimension,'height'),fps=integer(input.fps,1,LIMITS.fps,'source FPS'),loop=input.loop;
  if(typeof loop!=='boolean'||width*height>LIMITS.pixels)fail('invalid loop or pixel budget');
  if(!(input.pixels instanceof Uint8Array||input.pixels instanceof Uint8ClampedArray)||input.pixels.length!==width*height*4)fail('invalid decoded RGBA length');
  const {cells,frameWidth,frameHeight}=normalizeLayout(input.layout,width,height),pixels=new Uint8Array(input.pixels),covered=new Uint8Array(width*height),warnings=[];
  for(const [index,c] of cells.entries()){
   let edge=false,visible=false;for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
    const i=(c.y+y)*width+c.x+x;if(covered[i])fail('overlapping source cells');covered[i]=1;
    if(pixels[i*4+3]){visible=true;if(x===0||y===0||x===c.width-1||y===c.height-1)edge=true;}
   }
   if(edge)warnings.push(Object.freeze({frame:index,code:'SOURCE_EDGE_ALPHA'}));if(!visible)warnings.push(Object.freeze({frame:index,code:'EMPTY_FRAME'}));Object.freeze(c);
  }
  for(let i=0;i<covered.length;i++)if(!covered[i]&&pixels[i*4+3])fail('visible pixels outside source cells');
  const manifest=Object.freeze({schemaVersion:1,assetId,clipId,sourceFileDigest:digest,digestStatus:'declared-not-rehashed',rights,width,height,alphaMode:'straight',frameWidth,frameHeight,frameCount:cells.length,fps,loop,cells:Object.freeze(cells),warnings:Object.freeze(warnings),normalization:'fixed-cell-top-left-padding'});
  function frame(index){integer(index,0,cells.length-1,'frame index');const c=cells[index],out=new Uint8Array(frameWidth*frameHeight*4);for(let y=0;y<c.height;y++){const start=((c.y+y)*width+c.x)*4;out.set(pixels.subarray(start,start+c.width*4),y*frameWidth*4);}return out;}
  function sampleFxFrame(fxFrame,direction=1){integer(fxFrame,0,LIMITS.fxFrame,'FX frame');if(direction!==1&&direction!==-1)fail('invalid direction');const step=Math.floor(fxFrame*fps/60),i=loop?step%cells.length:Math.min(step,cells.length-1);return direction===1?i:cells.length-1-i;}
  return Object.freeze({manifest,frame,sampleFxFrame});
 }
 return {LIMITS,create};
});
