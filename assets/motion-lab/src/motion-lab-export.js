// MOTION-M09: deterministic PNG sequence packaging from the compiled plan; codec injected by caller.
// Frames are isolated: each frame is rasterized from absolute time, never accumulated from the previous one.
(function(root,factory){
 const api=Object.freeze(factory(root.FxMotionLabCook||(typeof require==='function'?require('./motion-lab-cook.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxMotionLabExport=api;
})(globalThis,function(K){
 'use strict';
 if(!K||K.VERSION!==1)throw Error('Motion Lab export requires FxMotionLabCook v1');
 const VERSION=1,CAP=192*1048576,ZIP_CAP=256*1048576;
 const fail=m=>{throw Error('Motion Lab export: '+m);};
 function integer(v,k,min,max){if(!Number.isSafeInteger(v)||v<min||v>max)fail('invalid '+k);return v;}
 const enc=s=>new TextEncoder().encode(s);
 function snapshot(v){const o=JSON.parse(JSON.stringify(v));function freeze(x){if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;}return freeze(o);}
 async function bakeSequence({settings,compile,codec,frameCount,width=K.DEFAULT_SIZE,height=K.DEFAULT_SIZE,deflate,signal,progress=()=>{},yieldFrame=()=>Promise.resolve(),pngLimit=CAP,zipLimit=ZIP_CAP}){
  if(!codec||['encodePng','makeZip'].some(k=>typeof codec[k]!=='function')||typeof compile!=='function')fail('dependencies');
  const check=()=>{if(signal?.aborted)fail('cancelled');};check();
  const plan=compile(settings),frozen=snapshot(plan.settings),meta=snapshot(plan.meta),count=integer(frameCount??meta.frames,'frame count',1,3600);
  integer(width,'width',1,4096);integer(height,'height',1,4096);integer(pngLimit,'PNG limit',1,CAP);integer(zipLimit,'ZIP limit',22,ZIP_CAP);
  const digest=K.cookDigest(plan,{count,fps:meta.fps});
  const manifest={schemaVersion:1,labId:'fx.motion.motion-lab',settings:frozen,plan:meta,digest,width,height,fps:meta.fps,count,frameFormula:'frameIndex/60',alpha:'straight-rgba8',frames:[]};
  const entries=[];let total=0;
  for(let i=0;i<count;i++){
   check();const frame=K.renderFrame(plan,i,{width,height});check();
   const data=await codec.encodePng({pixels:frame.pixels,width:frame.width,height:frame.height,alpha:frame.alpha},deflate);check();
   total+=data.length;if(total>pngLimit)fail('PNG budget');
   const file='frames/frame_'+String(i).padStart(5,'0')+'.png';entries.push({name:file,data});manifest.frames.push({file,frame:i,timeSeconds:frame.seconds});progress(i+1,count);await yieldFrame();check();
  }
  entries.push({name:'sequence.json',data:enc(JSON.stringify(manifest,null,2))},{name:'README.txt',data:enc('Motion Lab PNG sequence. 60 FPS; straight RGBA8; isolated frames from one compiled plan. Frame index / 60 is the absolute plan time. No editor overlays. digest='+digest+'. See sequence.json.')});
  check();const zip=codec.makeZip(entries,check,zipLimit);check();return {zip,manifest};
 }
 return {VERSION,CAP,ZIP_CAP,bakeSequence};
});
