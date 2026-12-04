// FX-SCENE-LAB: JSON and PNG sequence packaging from one scene-lab document.
// PNG frames come from the scene-preview QA raster (composeFrame -> rasterFrame), so the
// exported pixels are exactly the editor's preview pixels without any editor overlay.
// The PNG codec is injected by the caller (FxShieldExport in the browser build).
(function(root,factory){
 'use strict';
 const api=Object.freeze(factory(
  root.FxSceneLab||(typeof require==='function'?require('./scene-lab-core.js'):null),
  root.FxScenePreview||(typeof require==='function'?require('../../template/src/scene-preview.js'):null)
 ));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSceneLabExport=api;
})(globalThis,function(H,P){
 'use strict';
 if(!H||H.VERSION!==1)throw Error('Scene Lab export requires FxSceneLab v1');
 if(!P)throw Error('Scene Lab export requires FxScenePreview');
 const VERSION=1,CAP=192*1048576,ZIP_CAP=256*1048576;
 const fail=m=>{throw Error('Scene Lab export: '+m);};
 const integer=(v,k,min,max)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail('invalid '+k);return v;};
 const enc=s=>new TextEncoder().encode(s);
 const sortValue=value=>{
  if(Array.isArray(value))return value.map(sortValue);
  if(value&&typeof value==='object'){
   const out={};
   for(const key of Object.keys(value).sort())out[key]=sortValue(value[key]);
   return out;
  }
  return value;
 };
 // JSON handoff: the whole lab document (all four scene documents), its digest and a
 // summary. No timestamp, no path and no editor state, so the bytes are reproducible.
 function exportJson(document){
  const payload=sortValue({
   schemaVersion:1,labId:H.LAB_ID,document:H.documentParts(document),
   digest:H.digest(document),summary:H.summary(document)
  });
  const bytes=enc(JSON.stringify(payload,null,2));
  return Object.freeze({name:'scene-lab.json',bytes,payload});
 }
 function frameAt(document,seconds,width,height){
  const frame=P.composeFrame({context:document.context,timeline:document.timeline,tSeconds:seconds,anchors:[]});
  return P.rasterFrame(frame,{width,height});
 }
 async function encodeFrame({document,seconds,width,height,codec,deflate}){
  if(!codec||typeof codec.encodePng!=='function')fail('PNG codec required');
  integer(width,'width',1,4096);integer(height,'height',1,4096);
  const raster=frameAt(document,seconds,width,height);
  return codec.encodePng({pixels:raster.data,width,height,alpha:'straight'},deflate);
 }
 // Single-frame PNG, used by the editor handle and the browser smoke to prove a real
 // PNG is produced inside the browser without a download dance.
 async function bakeFrame({document,seconds=0,width=480,height=270,codec,deflate}){
  if(typeof seconds!=='number'||!Number.isFinite(seconds)||seconds<0||seconds>document.timeline.durationSeconds)
   fail('invalid seconds');
  return encodeFrame({document,seconds,width,height,codec,deflate});
 }
 async function bakeSequence({document,codec,frameCount,width=480,height=270,deflate,signal,progress=()=>{},yieldFrame=()=>Promise.resolve(),pngLimit=CAP,zipLimit=ZIP_CAP}){
  if(!codec||['encodePng','makeZip'].some(k=>typeof codec[k]!=='function'))fail('dependencies');
  const check=()=>{if(signal?.aborted)fail('cancelled');};check();
  const digest=H.digest(document),fps=document.timeline.fps,duration=document.timeline.durationSeconds;
  const count=integer(frameCount===undefined?Math.max(1,Math.floor(duration*fps)):frameCount,'frame count',1,3600);
  integer(width,'width',1,4096);integer(height,'height',1,4096);integer(pngLimit,'PNG limit',1,CAP);integer(zipLimit,'ZIP limit',22,ZIP_CAP);
  const manifest={schemaVersion:1,labId:H.LAB_ID,document:H.documentParts(document),digest,width,height,fps,count,
   frameFormula:'frameIndex/fps',alpha:'straight-rgba8',frames:[]};
  const entries=[];let total=0;
  for(let i=0;i<count;i++){
   check();
   const seconds=Math.min(duration,i/fps);
   const frame=P.composeFrame({context:document.context,timeline:document.timeline,tSeconds:seconds,anchors:[]});
   const raster=P.rasterFrame(frame,{width,height});check();
   const data=await codec.encodePng({pixels:raster.data,width,height,alpha:'straight'},deflate);check();
   total+=data.length;if(total>pngLimit)fail('PNG budget');
   const file='frames/frame_'+String(i).padStart(5,'0')+'.png';
   entries.push({name:file,data});manifest.frames.push({file,frame:i,timeSeconds:seconds});
   progress(i+1,count);await yieldFrame();check();
  }
  entries.push({name:'sequence.json',data:enc(JSON.stringify(manifest,null,2))},
   {name:'README.txt',data:enc('Scene Lab PNG sequence. '+fps+' FPS; straight RGBA8; isolated frames from one scene document. Frame index / '+fps+' is the context time. QA raster markers only; no editor overlays. digest='+digest+'. See sequence.json.')});
  check();const zip=codec.makeZip(entries,check,zipLimit);check();
  return Object.freeze({zip,manifest});
 }
 return {VERSION,CAP,ZIP_CAP,exportJson,frameAt,bakeFrame,bakeSequence};
});
