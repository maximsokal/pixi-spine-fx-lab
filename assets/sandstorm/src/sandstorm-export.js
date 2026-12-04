(function(root,factory){const api=Object.freeze(factory());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSandstormExport=api;})(globalThis,function(){
 'use strict';
 const SIZES=Object.freeze({low:128,balanced:256,high:512}),LIMIT=192*1024*1024;
 function fail(message){throw Error('AIR-06 export: '+message);}
 function snapshotAnchors(settings,resolveAnchor){
  const poses=new Map(),key=a=>JSON.stringify(a);
  for(const layer of settings.layers){const a=layer.anchor;if(!layer.enabled||!layer.visible||a.type==='world'||poses.has(key(a)))continue;
   const p=resolveAnchor?.(a);if(p!=null&&![p.x,p.y,p.rotation].every(Number.isFinite))fail('invalid anchor pose');
   poses.set(key(a),p==null?null:Object.freeze({x:p.x,y:p.y,rotation:p.rotation}));}
  return Object.freeze({resolve:a=>poses.get(key(a))??null,entries:Object.freeze([...poses].map(([key,pose])=>Object.freeze({anchor:JSON.parse(key),pose})))});
 }
 function composite(back,front){
  if(!(back instanceof Uint8Array)||!(front instanceof Uint8Array)||back.length!==front.length||back.length%4)fail('invalid raster');
  const out=new Uint8Array(back.length);
  for(let i=0;i<out.length;i+=4){const a=front[i+3]/255,b=back[i+3]/255*(1-a),sum=a+b;out[i+3]=Math.round(sum*255);if(!out[i+3])continue;
   for(let c=0;c<3;c++)out[i+c]=Math.round((front[i+c]*a+back[i+c]*b)/sum);}
  return out;
 }
 async function bake({plan,quality,resolveAnchor,poseAt,poseSelection,encodePng,makeZip,signal,onProgress=()=>{},yieldFrame=async()=>{}}){
  if(!Object.hasOwn(SIZES,quality)||typeof plan?.frameAt!=='function'||typeof encodePng!=='function'||typeof makeZip!=='function')fail('invalid configuration');
  const settings=plan.settings,count=settings.durationFrames,side=SIZES[quality];
  if(!Number.isInteger(count)||count<1||count>3600)fail('invalid frame count');
  const check=()=>{if(signal?.aborted)fail('cancelled');};check();
  if(poseAt!==undefined&&typeof poseAt!=='function')fail('invalid pose evaluator');
  const anchors=poseAt?null:snapshotAnchors(settings,resolveAnchor),haze=settings.layers.filter(l=>l.kind==='haze').map(l=>l.id),foreground=settings.layers.filter(l=>l.kind!=='haze').map(l=>l.id);
  const manifest={schemaVersion:1,effectId:'fx.air.sandstorm',settings,quality,generation:'cpu-rgba',width:side,height:side,logicalCrop:{x:0,y:0,width:512,height:512},fps:60,frameCount:count,alpha:'straight-rgba8',frameFormula:'frameIndex/60',loopPolicy:settings.mode==='loop'?'periodic-half-open':'one-shot-stop-fade',anchorPolicy:poseAt?'per-frame-pose':'snapshot-setup-pose',anchors:anchors?.entries??[],...(poseAt?{poseSelection}:{}),frames:[]};
  const entries=[];let bytes=0;
  for(let i=0;i<count;i++){
   check();const t=i/60,resolver=poseAt?poseAt(t):null;
   if(poseAt&&typeof resolver!=='function')fail('invalid pose resolver');
   const current=poseAt?snapshotAnchors(settings,resolver):anchors,frame=plan.frameAt(t,current.resolve),pixels=composite(frame.rasterize(side,side,haze),frame.rasterize(side,side,foreground));
   if(pixels.length!==side*side*4)fail('invalid raster dimensions');
   const png=await encodePng({pixels,width:side,height:side,alpha:'straight'});check();
   if(!(png instanceof Uint8Array)||!png.length)fail('invalid encoded PNG');bytes+=png.length;if(bytes>LIMIT)fail('PNG data budget exceeded');
   const file='frames/'+String(i).padStart(4,'0')+'.png';entries.push({name:file,data:png});manifest.frames.push({frame:i,file,timeSeconds:t,...(poseAt?{anchors:current.entries}:{})});
   onProgress(i+1,count);await yieldFrame();check();
  }
  entries.push({name:'sequence.json',data:JSON.stringify(manifest,null,2)});const blob=await makeZip(entries,check);check();return {blob,manifest};
 }
 return {snapshotAnchors,composite,bake};
});
