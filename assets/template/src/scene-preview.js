// FX-SCENE-COMPOSER-01 slice C: integrated preview QA composer.
// composeFrame turns a scene context + context timeline sample into an ordered, drawable
// frame description with per-layer source time mapping, events and diagnostics.
// rasterFrame is a CPU proof raster (flat markers per layer kind), not an artist preview:
// it exists so QA can assert real pixels deterministically without a GPU.
(function(root,make){
 'use strict';
 const api=Object.freeze(make(
  root.FxScene||(typeof require==='function'?require('./scene-core.js'):null),
  root.FxSceneTimeline||(typeof require==='function'?require('./scene-timeline.js'):null),
  root.FxClip||(typeof require==='function'?require('./clip-core.js'):null)
 ));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxScenePreview=api;
})(globalThis,function(S,T,C){
 'use strict';
 const LIMITS=Object.freeze({seconds:1e6,rasterWidth:16384,rasterHeight:16384,rasterPixels:4*1024*1024,marker:24});
 // One flat marker colour per explicit context layer kind. QA only: kinds stay visually
 // distinguishable, nothing here claims to be the artist's asset.
 const MARKER_COLORS=Object.freeze({
  'background':Object.freeze([32,64,96,255]),
  'spine-skeleton':Object.freeze([64,192,160,255]),
  'fx-emitter-instance':Object.freeze([255,128,32,255]),
  'static-image':Object.freeze([128,128,255,255]),
  'spritesheet-clip':Object.freeze([255,64,160,255])
 });
 const ELLIPSE_KINDS=Object.freeze(['spine-skeleton','fx-emitter-instance']);
 const ANIMATED_KINDS=Object.freeze(['fx-emitter-instance','spine-skeleton','spritesheet-clip']);
 const COMPOSE_KEYS=Object.freeze(['context','timeline','tSeconds','anchors','clips']);
 const RASTER_KEYS=Object.freeze(['width','height']);
 const fail=m=>{throw Error('FX-SCENE-PREVIEW: '+m);};
 const object=(v,k)=>{if(!v||typeof v!=='object'||Array.isArray(v))fail('invalid '+k);return v;};
 const allowed=(o,keys)=>{object(o,'object');for(const k of Object.keys(o))if(!keys.includes(k))fail('unexpected field '+k);};
 const int=(v,min,max,k)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail('invalid '+k);return v;};
 const finite=(v,k)=>{if(typeof v!=='number'||!Number.isFinite(v))fail('invalid '+k);return v;};
 const num=(v,min,max,k)=>{finite(v,k);if(v<min||v>max)fail('invalid '+k);return v;};
 const oneOf=(v,list,k)=>{if(!list.includes(v))fail('invalid '+k);return v;};

 // Optional anchor transform carried by an available-anchor entry. FxScene only matches
 // name/type; a preview may additionally resolve a spine layer against the anchor's pose.
 function parseAnchorTransform(input){
  object(input,'anchor transform');
  allowed(input,['x','y','scale','rotation']);
  const x=input.x===undefined?0:finite(input.x,'anchor transform x');
  const y=input.y===undefined?0:finite(input.y,'anchor transform y');
  const scale=input.scale===undefined?1:finite(input.scale,'anchor transform scale');
  if(scale<=0)fail('invalid anchor transform scale');
  const rotation=input.rotation===undefined?0:finite(input.rotation,'anchor transform rotation');
  return Object.freeze({x,y,scale,rotation});
 }
 // Mirrors FxScene.anchorMatches: a string matches by name; an object matches by name and,
 // when both sides declare a type, by type. The first matching entry wins.
 function anchorEntry(anchor,availableAnchors){
  if(!anchor)return null;
  if(availableAnchors instanceof Set)availableAnchors=[...availableAnchors];
  if(!Array.isArray(availableAnchors))return null;
  for(const entry of availableAnchors){
   if(typeof entry==='string'){
    if(entry===anchor.name)return {entry:null};
   }else if(entry&&typeof entry==='object'&&entry.name===anchor.name&&
    (entry.type===undefined||anchor.type===undefined||entry.type===anchor.type)){
    return {entry};
   }
  }
  return null;
 }
 // World-resolved transform. world/local layers have no parent. A spine layer composes the
 // anchor pose (when supplied) with its own transform: translation is scaled by the anchor,
 // scale multiplies and rotation adds. FxScene declares no rotation unit, so the offset is
 // never rotated here - the rule stays exact and unit-agnostic.
 function resolveWorldTransform(layer,anchors){
  const own=layer.transform;
  const match=layer.space==='spine'?anchorEntry(layer.anchor,anchors):null;
  if(!match||!match.entry||match.entry.transform===undefined){
   return Object.freeze({x:own.x,y:own.y,scale:own.scale,rotation:own.rotation});
  }
  const anchor=parseAnchorTransform(match.entry.transform);
  return Object.freeze({
   x:anchor.x+own.x*anchor.scale,
   y:anchor.y+own.y*anchor.scale,
   scale:anchor.scale*own.scale,
   rotation:anchor.rotation+own.rotation
  });
 }

 function layerDomain(layer){
  switch(layer.kind){
   case 'fx-emitter-instance':return layer.fxPresetRef===undefined?null:{domain:'fx',ref:layer.fxPresetRef};
   case 'spine-skeleton':return layer.spineRef===undefined?null:{domain:'spine',ref:layer.spineRef};
   case 'spritesheet-clip':return layer.playback===undefined?null:{domain:'sheet',ref:layer.playback.clipId};
   case 'background':
   case 'static-image':return {domain:'static',ref:layer.assetRef};
   default:return null;
  }
 }
 // Overlapping matching clips resolve deterministically: latest start first, then clip ID,
 // then track ID. The sampled list is already deterministic; this only picks one source.
 function pickClip(sampled,domain,ref){
  const matches=sampled.filter(entry=>entry.domain===domain&&entry.sourceRef===ref);
  matches.sort((a,b)=>b.start-a.start||
   (a.clipId<b.clipId?-1:a.clipId>b.clipId?1:0)||
   (a.trackId<b.trackId?-1:a.trackId>b.trackId?1:0));
  return matches.length?matches[0]:null;
 }
 // Events are per-frame crossings: (t - 1/fps, t]. A marker exactly on a frame boundary
 // fires once, at that frame. t=0 is the first frame, so markers at 0 fire there.
 function eventsAt(timeline,t){
  if(t===0){
   const out=[];
   for(const track of timeline.tracks)for(const clip of track.clips)
    if(clip.kind==='event'&&clip.start===0)out.push({name:clip.name,trackId:track.id,clipId:clip.id});
   out.sort((a,b)=>(a.trackId<b.trackId?-1:a.trackId>b.trackId?1:0)||(a.clipId<b.clipId?-1:a.clipId>b.clipId?1:0));
   return out.map(event=>Object.freeze(event));
  }
  const step=1/timeline.fps;
  return T.eventsBetween(timeline,Math.max(0,t-step),t)
   .map(event=>Object.freeze({name:event.name,trackId:event.trackId,clipId:event.clipId}));
 }

 function composeFrame(input){
  allowed(input,COMPOSE_KEYS);
  if(!S||!T)fail('FxScene and FxSceneTimeline are required');
  if(!Object.hasOwn(input,'context'))fail('missing context');
  if(!Object.hasOwn(input,'timeline'))fail('missing timeline');
  if(!Object.hasOwn(input,'tSeconds'))fail('missing tSeconds');
  const t=num(input.tSeconds,0,LIMITS.seconds,'tSeconds');
  const clips=input.clips===undefined?null:object(input.clips,'clips');
  const composed=S.composeOrder(input.context,input.anchors);
  const sampled=T.sampleTimeline(input.timeline,t);
  const events=eventsAt(input.timeline,t);
  const byLayerId=new Map(input.context.layers.map(layer=>[layer.id,layer]));
  const diagnostics=[],layers=[];
  for(const entry of composed.layers){
   const layer=byLayerId.get(entry.id);
   const source=entry; // composedOrder entry carries the authored display fields
   const domain=layerDomain(layer);
   const matched=domain?pickClip(sampled,domain.domain,domain.ref):null;
   let clipDiagnostic=null,clipFrame=null;
   let visible=source.visible;
   if(ANIMATED_KINDS.includes(layer.kind)&&!matched&&layer.visible){
    visible=false;
    clipDiagnostic=Object.freeze({layerId:layer.id,code:'no-active-clip',diagnostic:'no-active-clip:'+layer.id});
   }
   if(layer.kind==='spritesheet-clip'&&layer.playback&&clips){
    const clip=Object.hasOwn(clips,layer.playback.clipId)?clips[layer.playback.clipId]:undefined;
    if(clip===undefined){
     clipDiagnostic=Object.freeze({layerId:layer.id,code:'unknown-clip',diagnostic:'unknown-clip:'+layer.playback.clipId});
    }else{
     if(!C)fail('FxClip is required for clipFrame');
     const sourceTime=matched?matched.tSource:null;
     const time=layer.playback.playing&&sourceTime!==null?layer.playback.time+sourceTime:layer.playback.time;
     clipFrame=C.sampleClip(clip,time,{direction:layer.playback.direction}).frame;
    }
   }
   for(const diagnostic of composed.diagnostics)if(diagnostic.layerId===layer.id)diagnostics.push(diagnostic);
   if(clipDiagnostic)diagnostics.push(clipDiagnostic);
   let diagnostic=source.diagnostic||null;
   if(!diagnostic&&!source.visible)diagnostic='invisible-layer:'+layer.id;
   if(!diagnostic&&clipDiagnostic)diagnostic=clipDiagnostic.diagnostic;
   layers.push(Object.freeze({
    id:layer.id,
    kind:layer.kind,
    zIndex:layer.zOrder,
    visible,
    transform:resolveWorldTransform(layer,input.anchors),
    opacity:layer.opacity,
    sourceTime:matched?matched.tSource:null,
    clipFrame,
    diagnostic
   }));
  }
  return Object.freeze({t,layers:Object.freeze(layers),events:Object.freeze(events),diagnostics:Object.freeze(diagnostics)});
 }

 // --- QA proof raster -----------------------------------------------------------------
 // Each visible layer becomes a flat marker: a viewport-wide rect for backgrounds, an
 // ellipse for spine/fx kinds and a rect for image/sheet kinds. Colour identifies the kind,
 // alpha carries layer opacity, and markers blend in frame order with integer-only "over"
 // compositing so identical frames produce identical bytes on every engine.

 function readComposedFrame(frame){
  object(frame,'frame');
  if(!Array.isArray(frame.layers))fail('invalid frame layers');
  return frame;
 }
 function readRasterOptions(input){
  allowed(input,RASTER_KEYS);
  const width=int(input.width,1,LIMITS.rasterWidth,'raster width');
  const height=int(input.height,1,LIMITS.rasterHeight,'raster height');
  if(width*height>LIMITS.rasterPixels)fail('raster budget');
  return {width,height};
 }
 function readRaster(frame){
  object(frame,'raster');
  const width=int(frame.width,1,LIMITS.rasterWidth,'raster width');
  const height=int(frame.height,1,LIMITS.rasterHeight,'raster height');
  if(width*height>LIMITS.rasterPixels)fail('raster budget');
  if(!(frame.data instanceof Uint8Array)||frame.data.length!==width*height*4)fail('invalid raster data');
  return {width,height,data:frame.data};
 }
 function blendPixel(data,index,color,opacity){
  const sa=opacity,da=data[index+3]/255,oa=sa+da*(1-sa);
  if(oa<=0)return;
  const dr=data[index]/255,dg=data[index+1]/255,db=data[index+2]/255;
  data[index]=Math.round(((color[0]/255*sa+dr*da*(1-sa))/oa)*255);
  data[index+1]=Math.round(((color[1]/255*sa+dg*da*(1-sa))/oa)*255);
  data[index+2]=Math.round(((color[2]/255*sa+db*da*(1-sa))/oa)*255);
  data[index+3]=Math.round(oa*255);
 }
 function markerColor(kind){
  return Object.hasOwn(MARKER_COLORS,kind)?MARKER_COLORS[kind]:null;
 }
 function drawLayer(data,width,height,layer){
  const color=markerColor(layer.kind);
  if(!color)fail('unknown layer kind '+layer.kind);
  if(layer.opacity<=0)return;
  const half=Math.max(1,Math.round(LIMITS.marker*layer.transform.scale/2));
  const cx=Math.round(layer.transform.x),cy=Math.round(layer.transform.y);
  const x0=Math.max(0,cx-half),x1=Math.min(width-1,cx+half);
  const y0=Math.max(0,cy-half),y1=Math.min(height-1,cy+half);
  const ellipse=ELLIPSE_KINDS.includes(layer.kind),background=layer.kind==='background';
  for(let y=background?0:y0;y<=(background?height-1:y1);y++){
   for(let x=background?0:x0;x<=(background?width-1:x1);x++){
    if(ellipse){
     const dx=x-cx,dy=y-cy;
     if(dx*dx+dy*dy>half*half)continue;
    }
    blendPixel(data,(y*width+x)*4,color,layer.opacity);
   }
  }
 }
 function rasterFrame(frame,input){
  readComposedFrame(frame);
  const {width,height}=readRasterOptions(input);
  const data=new Uint8Array(width*height*4);
  for(const layer of frame.layers){
   object(layer,'frame layer');
   if(!markerColor(layer.kind))fail('unknown layer kind '+layer.kind);
   if(typeof layer.visible!=='boolean')fail('invalid frame layer visible');
   finite(layer.opacity,'frame layer opacity');
   if(layer.opacity<0||layer.opacity>1)fail('invalid frame layer opacity');
   object(layer.transform,'frame layer transform');
   finite(layer.transform.x,'frame layer transform x');
   finite(layer.transform.y,'frame layer transform y');
   finite(layer.transform.scale,'frame layer transform scale');
   if(layer.transform.scale<=0)fail('invalid frame layer transform scale');
   if(!layer.visible)continue;
   drawLayer(data,width,height,layer);
  }
  return Object.freeze({width,height,data});
 }

 // --- Pixel assertion helpers ---------------------------------------------------------
 function countNonTransparent(frame){
  const {data}=readRaster(frame);
  let count=0;
  for(let index=3;index<data.length;index+=4)if(data[index]>0)count++;
  return count;
 }
 const hex=v=>v.toString(16).padStart(2,'0');
 function colorsOf(frame){
  const {data}=readRaster(frame),seen=new Set();
  for(let index=0;index<data.length;index+=4){
   if(data[index+3]===0)continue;
   seen.add('#'+hex(data[index])+hex(data[index+1])+hex(data[index+2])+hex(data[index+3]));
  }
  return Object.freeze([...seen].sort());
 }
 function changedPixels(frameA,frameB){
  const a=readRaster(frameA),b=readRaster(frameB);
  if(a.width!==b.width||a.height!==b.height)fail('raster dimensions differ');
  let changed=0;
  for(let index=0;index<a.data.length;index+=4){
   if(a.data[index]!==b.data[index]||a.data[index+1]!==b.data[index+1]||
    a.data[index+2]!==b.data[index+2]||a.data[index+3]!==b.data[index+3])changed++;
  }
  return changed;
 }

 return {LIMITS,MARKER_COLORS,composeFrame,rasterFrame,countNonTransparent,colorsOf,changedPixels};
});
