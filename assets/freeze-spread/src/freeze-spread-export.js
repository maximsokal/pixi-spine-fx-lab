// ICE-01: deterministic PNG/ZIP packaging for a compiled Freeze Spread plan.
// Every frame is the exact plan.sample(frame) raster; no second effect logic.
(function(root,factory){const load=(key,path)=>root[key]||(typeof require==='function'?require(path):null);const api=Object.freeze(factory(load('FxShieldExport','../../magic-shield/src/shield-export.js')));if(typeof module==='object'&&module.exports)module.exports=api;else root.FxFreezeSpreadExport=api;})(globalThis,function(Codec){
 'use strict';
 if(!Codec)throw Error('ICE-01 export missing codec');
 const COUNT=40,FPS=60,fail=m=>{throw Error('Freeze export: '+m);};
 function integer(v,k,min,max){if(!Number.isSafeInteger(v)||v<min||v>max)fail('invalid '+k);return v;}
 function snapshot(v){return JSON.parse(JSON.stringify(v));}
 function cropPixels(rgba,width,height,crop){
  const c=Codec.cropSpec(crop);if(c.x<0||c.y<0||c.x+c.width>width||c.y+c.height>height)fail('crop outside source');
  if(!(rgba instanceof Uint8Array)||rgba.length!==width*height*4)fail('invalid RGBA');
  const out=new Uint8Array(c.width*c.height*4);
  for(let y=0;y<c.height;y++)out.set(rgba.subarray(((c.y+y)*width+c.x)*4,((c.y+y)*width+c.x+c.width)*4),y*c.width*4);
  return {pixels:out,width:c.width,height:c.height,crop:c};
 }
 async function bakeSequence(plan,{crop,frameCount=COUNT,signal,progress=()=>{},yieldFrame=()=>Promise.resolve(),pngLimit=Codec.PNG_CAP,zipLimit=Codec.ZIP_CAP}={}){
  if(!plan||typeof plan.sample!=='function'||!plan.settings||!plan.source)fail('compiled plan required');
  const check=()=>{if(signal?.aborted)fail('cancelled');};check();
  const count=integer(frameCount,'frame count',1,3600),c=Codec.cropSpec(crop||{x:0,y:0,width:plan.width,height:plan.height});
  if(c.x<0||c.y<0||c.x+c.width>plan.width||c.y+c.height>plan.height)fail('crop outside source');
  integer(pngLimit,'PNG limit',1,Codec.PNG_CAP);integer(zipLimit,'ZIP limit',22,Codec.ZIP_CAP);
  const manifest={schemaVersion:1,effectId:'fx.ice.freeze-spread',backend:'cpu-static',source:snapshot(plan.source),settings:snapshot(plan.settings),nuclei:snapshot(plan.nuclei),diagnostics:snapshot(plan.diagnostics),crop:c,width:c.width,height:c.height,fps:FPS,count,frameFormula:'frameIndex/60',phaseFormula:'frameIndex/39',alpha:'straight-rgba8',endpoint:'hold-radius-limited-frost',frames:[]};
  const entries=[];let total=0;
  for(let frame=0;frame<count;frame++){
   check();const sample=plan.sample(Math.min(frame,COUNT-1)),cropped=cropPixels(sample.rgba,plan.width,plan.height,c),data=await Codec.encodePng({pixels:cropped.pixels,width:cropped.width,height:cropped.height,alpha:'straight'});check();
   total+=data.length;if(total>pngLimit)fail('PNG budget');const file='frames/frame_'+String(frame).padStart(5,'0')+'.png';
   entries.push({name:file,data});manifest.frames.push({file,frame,timeSeconds:frame/FPS,sourceFrame:Math.min(frame,COUNT-1)});progress(frame+1,count);await yieldFrame();check();
  }
  entries.push({name:'sequence.json',data:new TextEncoder().encode(JSON.stringify(manifest,null,2))},{name:'README.txt',data:new TextEncoder().encode('Freeze Spread PNG sequence. 60 FPS, straight RGBA8, untrimmed. Read sequence.json for settings and crop. Frames beyond 40 hold the authored endpoint. No editor overlays.')});
  const zip=Codec.makeZip(entries,check,zipLimit);check();
  return {zip,manifest};
 }
 return {COUNT,FPS,bakeSequence,cropPixels};
});
