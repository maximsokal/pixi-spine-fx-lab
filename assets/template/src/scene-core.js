// FX-SCENE-COMPOSER-01 slice A: typed scene context, layer composition and editor camera.
// Context holds only references and display transforms; FX settings stay the single source of truth.
(function(root,make){
 'use strict';const api=Object.freeze(make());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxScene=api;
})(globalThis,function(){
 'use strict';
 const LIMITS=Object.freeze({layers:64,width:16384,height:16384,zoomMin:0.01,zoomMax:100,scaleMax:1000,offset:1e6,rotation:1e6,zOrder:9999,text:256});
 const KINDS=Object.freeze(['spine-skeleton','fx-emitter-instance','static-image','spritesheet-clip','background']);
 const SPACES=Object.freeze(['world','local','spine']);
 const BLENDS=Object.freeze(['normal','additive','multiply','screen']);
 const ANCHOR_TYPES=Object.freeze(['bone','slot','attachment']);
 const DIRECTIONS=Object.freeze(['forward','reverse','pingpong']);
 const SCHEMA_VERSION=1;
 const LAYER_KEYS=Object.freeze(['id','kind','assetRef','fxPresetRef','spineRef','anchor','space','transform','opacity','visible','zOrder','blend','playback']);
 const REQUIRED_LAYER_KEYS=Object.freeze(['id','kind','assetRef','space','transform','opacity','visible','zOrder','blend']);
 const UPDATABLE_KEYS=Object.freeze(['assetRef','fxPresetRef','spineRef','anchor','space','transform','opacity','visible','zOrder','blend','playback']);
 const CONTEXT_KEYS=Object.freeze(['schemaVersion','contextId','revision','viewport','backgroundRef','layers','timelineRef','provenance']);
 const CREATE_KEYS=Object.freeze(['viewport','backgroundRef','contextId','timelineRef','provenance']);
 const fail=m=>{throw Error('FX-SCENE: '+m);};
 const object=(v,k)=>{if(!v||typeof v!=='object'||Array.isArray(v))fail('invalid '+k);return v;};
 const exact=(o,keys)=>{object(o,'object');if(Object.keys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k)))fail('unexpected fields');};
 const allowed=(o,keys)=>{object(o,'object');for(const k of Object.keys(o))if(!keys.includes(k))fail('unexpected field '+k);};
 const int=(v,min,max,k)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail('invalid '+k);return v;};
 const finite=(v,k)=>{if(typeof v!=='number'||!Number.isFinite(v))fail('invalid '+k);return v;};
 const num=(v,min,max,k)=>{finite(v,k);if(v<min||v>max)fail('invalid '+k);return v;};
 const bool=(v,k)=>{if(typeof v!=='boolean')fail('invalid '+k);return v;};
 const oneOf=(v,list,k)=>{if(!list.includes(v))fail('invalid '+k);return v;};
 const id=(v,k)=>{if(typeof v!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(v))fail('invalid '+k);return v;};
 const text=(v,k)=>{if(typeof v!=='string'||!v.trim()||v.length>LIMITS.text||/[\u0000-\u001f]/.test(v))fail('invalid '+k);return v;};
 const ref=(v,k)=>{if(typeof v!=='string'||!v.trim()||v.length>LIMITS.text||/[\u0000-\u001f]/.test(v))fail('invalid '+k);return v;};
 const hash32=s=>{let h=0x811c9dc5;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0;}return h>>>0;};
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

 function parseViewport(input){
  exact(input,['width','height']);
  return Object.freeze({width:int(input.width,1,LIMITS.width,'viewport width'),height:int(input.height,1,LIMITS.height,'viewport height')});
 }
 function parseProvenance(input){
  if(input===undefined)return Object.freeze({generator:'FxScene',format:'scene-context'});
  allowed(input,['generator','format','source','label']);
  if(input.generator!==undefined&&input.generator!=='FxScene')fail('invalid provenance generator');
  if(input.format!==undefined&&input.format!=='scene-context')fail('invalid provenance format');
  const out={generator:'FxScene',format:'scene-context'};
  if(input.source!==undefined)out.source=text(input.source,'provenance source');
  if(input.label!==undefined)out.label=text(input.label,'provenance label');
  return Object.freeze(out);
 }
 function freezeContext(doc){
  return Object.freeze({schemaVersion:SCHEMA_VERSION,contextId:doc.contextId,revision:doc.revision,
   viewport:Object.freeze({...doc.viewport}),backgroundRef:doc.backgroundRef,
   layers:Object.freeze(doc.layers.slice()),timelineRef:doc.timelineRef,provenance:doc.provenance});
 }
 function useContext(context){
  object(context,'context');
  if(context.schemaVersion!==SCHEMA_VERSION)fail('unsupported schema version');
  if(!Array.isArray(context.layers))fail('invalid context layers');
  return context;
 }

 function parseAnchor(input){
  allowed(input,['type','name','slot']);
  const out={};
  if(input.type!==undefined)out.type=oneOf(input.type,ANCHOR_TYPES,'anchor type');
  out.name=text(input.name,'anchor name');
  if(input.slot!==undefined){
   if(out.type!=='slot')fail('anchor slot requires type slot');
   out.slot=text(input.slot,'anchor slot');
  }
  return Object.freeze(out);
 }
 function parsePlayback(input){
  allowed(input,['clipId','time','direction','playing']);
  return Object.freeze({
   clipId:id(input.clipId,'playback clip ID'),
   time:input.time===undefined?0:num(input.time,0,1e6,'playback time'),
   direction:input.direction===undefined?'forward':oneOf(input.direction,DIRECTIONS,'playback direction'),
   playing:input.playing===undefined?false:bool(input.playing,'playback playing')
  });
 }
 function parseTransform(input,mode){
  if(input===undefined)return Object.freeze({x:0,y:0,scale:1,rotation:0});
  if(mode==='add')exact(input,['x','y','scale','rotation']);
  else allowed(input,['x','y','scale','rotation']);
  const x=input.x===undefined?0:num(input.x,-LIMITS.offset,LIMITS.offset,'transform x');
  const y=input.y===undefined?0:num(input.y,-LIMITS.offset,LIMITS.offset,'transform y');
  let scale=1;
  if(input.scale!==undefined){
   finite(input.scale,'transform scale');
   if(input.scale<=0||input.scale>LIMITS.scaleMax)fail('invalid transform scale');
   scale=input.scale;
  }
  const rotation=input.rotation===undefined?0:num(input.rotation,-LIMITS.rotation,LIMITS.rotation,'transform rotation');
  return Object.freeze({x,y,scale,rotation});
 }

 // Strict typed layer normalisation. mode 'add' applies documented defaults; 'deserialize'
 // requires every mandatory field; 'update' receives an already-merged complete layer.
 function normalizeLayer(input,mode){
  object(input,'layer');
  allowed(input,LAYER_KEYS);
  if(mode!=='add'){
   const missing=REQUIRED_LAYER_KEYS.filter(k=>!Object.hasOwn(input,k));
   if(missing.length)fail('missing '+missing.join(','));
  }
  const layerId=id(input.id,'layer ID');
  const kind=oneOf(input.kind,KINDS,'layer kind');
  const assetRef=ref(input.assetRef,'layer assetRef');
  if(input.fxPresetRef!==undefined&&kind!=='fx-emitter-instance')fail('fxPresetRef is only valid for fx-emitter-instance layers');
  if(input.spineRef!==undefined&&kind!=='spine-skeleton')fail('spineRef is only valid for spine-skeleton layers');
  if(input.playback!==undefined&&kind!=='spritesheet-clip')fail('playback is only valid for spritesheet-clip layers');
  const space=oneOf(input.space===undefined?'world':input.space,SPACES,'layer space');
  const anchor=input.anchor===undefined?null:parseAnchor(input.anchor);
  if(space==='spine'&&!anchor)fail('spine space requires an anchor');
  const transform=parseTransform(input.transform,mode);
  const opacity=input.opacity===undefined?1:finite(input.opacity,'opacity');
  if(opacity<0||opacity>1)fail('invalid opacity');
  const visible=input.visible===undefined?true:bool(input.visible,'visible');
  const zOrder=input.zOrder===undefined?null:int(input.zOrder,0,LIMITS.zOrder,'zOrder');
  const blend=input.blend===undefined?'normal':oneOf(input.blend,BLENDS,'blend');
  const layer={id:layerId,kind,assetRef,space,transform,opacity,visible,zOrder,blend};
  if(input.fxPresetRef!==undefined)layer.fxPresetRef=ref(input.fxPresetRef,'fxPresetRef');
  if(input.spineRef!==undefined)layer.spineRef=ref(input.spineRef,'spineRef');
  if(anchor)layer.anchor=anchor;
  if(input.playback!==undefined)layer.playback=parsePlayback(input.playback);
  return Object.freeze(layer);
 }
 function checkZOrders(layers){
  const seen=new Set();
  for(const layer of layers){
   if(seen.has(layer.zOrder))fail('duplicate zOrder '+layer.zOrder);
   seen.add(layer.zOrder);
  }
 }
 function checkLayerIds(layers){
  const seen=new Set();
  for(const layer of layers){
   if(seen.has(layer.id))fail('duplicate layer ID '+layer.id);
   seen.add(layer.id);
  }
 }
 function nextZOrder(layers){
  let max=-1;
  for(const layer of layers)if(layer.zOrder>max)max=layer.zOrder;
  if(max+1>LIMITS.zOrder)fail('zOrder budget');
  return max+1;
 }
 function indexOfLayer(context,layerId){
  const index=context.layers.findIndex(layer=>layer.id===layerId);
  if(index<0)fail('unknown layer ID '+layerId);
  return index;
 }

 function createContext(input){
  if(input===undefined)input={};
  allowed(input,CREATE_KEYS);
  const viewport=parseViewport(input.viewport);
  const backgroundRef=input.backgroundRef===undefined?null:ref(input.backgroundRef,'background reference');
  const timelineRef=input.timelineRef===undefined?null:ref(input.timelineRef,'timeline reference');
  const contextId=input.contextId===undefined
   ?'ctx-'+hash32(viewport.width+'x'+viewport.height+'|'+(backgroundRef===null?'':backgroundRef)).toString(16).padStart(8,'0')
   :id(input.contextId,'context ID');
  return freezeContext({contextId,revision:0,viewport,backgroundRef,layers:[],timelineRef,provenance:parseProvenance(input.provenance)});
 }

 function addLayer(context,input){
  useContext(context);
  if(context.layers.length>=LIMITS.layers)fail('layer budget');
  let layer=normalizeLayer(input,'add');
  if(layer.zOrder===null)layer=Object.freeze({...layer,zOrder:nextZOrder(context.layers)});
  if(context.layers.some(existing=>existing.id===layer.id))fail('duplicate layer ID '+layer.id);
  if(context.layers.some(existing=>existing.zOrder===layer.zOrder))fail('duplicate zOrder '+layer.zOrder);
  return freezeContext({...context,revision:context.revision+1,layers:[...context.layers,layer]});
 }

 function updateLayer(context,layerId,patch){
  useContext(context);
  id(layerId,'layer ID');
  allowed(patch,UPDATABLE_KEYS);
  const index=indexOfLayer(context,layerId);
  const current=context.layers[index];
  const merged={...current,transform:{...current.transform}};
  for(const [key,value] of Object.entries(patch)){
   if(key==='transform')merged.transform={...merged.transform,...value};
   else if(value===null)delete merged[key];
   else merged[key]=value;
  }
  merged.id=current.id;merged.kind=current.kind;
  const layer=normalizeLayer(merged,'update');
  if(context.layers.some((existing,i)=>i!==index&&existing.zOrder===layer.zOrder))fail('duplicate zOrder '+layer.zOrder);
  const layers=context.layers.slice();layers[index]=layer;
  return freezeContext({...context,revision:context.revision+1,layers});
 }

 function removeLayer(context,layerId){
  useContext(context);
  id(layerId,'layer ID');
  const index=indexOfLayer(context,layerId);
  return freezeContext({...context,revision:context.revision+1,layers:context.layers.filter((_,i)=>i!==index)});
 }

 function reorderLayers(context,layerIds){
  useContext(context);
  if(!Array.isArray(layerIds)||layerIds.length!==context.layers.length)fail('reorder requires every layer ID');
  const seen=new Set();
  for(const layerId of layerIds){
   id(layerId,'layer ID');
   if(seen.has(layerId))fail('duplicate layer ID in reorder '+layerId);
   seen.add(layerId);
  }
  for(const layer of context.layers)if(!seen.has(layer.id))fail('reorder is missing layer '+layer.id);
  const byId=new Map(context.layers.map(layer=>[layer.id,layer]));
  const layers=layerIds.map((layerId,index)=>Object.freeze({...byId.get(layerId),zOrder:index}));
  return freezeContext({...context,revision:context.revision+1,layers});
 }

 function anchorList(availableAnchors){
  if(availableAnchors instanceof Set)return [...availableAnchors];
  if(Array.isArray(availableAnchors))return availableAnchors;
  fail('available anchors must be an array or Set');
 }
 function anchorMatches(anchor,entry){
  if(typeof entry==='string')return entry===anchor.name;
  object(entry,'available anchor');
  if(entry.name!==anchor.name)return false;
  if(entry.type===undefined||anchor.type===undefined)return true;
  return entry.type===anchor.type;
 }
 // A named anchor that is not available hides only this layer. There is deliberately
 // no positional fallback: a missing anchor never resolves to (0,0).
 function resolveAnchor(layer,availableAnchors){
  const normalized=normalizeLayer(layer,'deserialize');
  if(!normalized.anchor)return Object.freeze({visible:true,anchor:null});
  const list=anchorList(availableAnchors);
  const found=list.some(entry=>anchorMatches(normalized.anchor,entry));
  if(!found)return Object.freeze({visible:false,diagnostic:'missing-anchor:'+normalized.anchor.name});
  return Object.freeze({visible:true,anchor:normalized.anchor});
 }

 function composeOrder(context,availableAnchors){
  useContext(context);
  // Without explicit anchor evidence a named anchor is unresolved, never assumed present.
  const anchors=availableAnchors===undefined?[]:anchorList(availableAnchors);
  const sorted=context.layers.slice().sort((a,b)=>a.zOrder-b.zOrder||(a.id<b.id?-1:a.id>b.id?1:0));
  const layers=[],diagnostics=[];
  for(const layer of sorted){
   const resolved=resolveAnchor(layer,anchors);
   const visible=layer.visible&&resolved.visible;
   if(resolved.diagnostic)diagnostics.push(Object.freeze({layerId:layer.id,code:'missing-anchor',anchor:layer.anchor.name,diagnostic:resolved.diagnostic}));
   if(!layer.visible)diagnostics.push(Object.freeze({layerId:layer.id,code:'invisible-layer',diagnostic:'invisible-layer:'+layer.id}));
   layers.push(Object.freeze({id:layer.id,kind:layer.kind,zOrder:layer.zOrder,space:layer.space,blend:layer.blend,opacity:layer.opacity,transform:layer.transform,visible,anchor:resolved.anchor||null,diagnostic:resolved.diagnostic||null}));
  }
  return Object.freeze({contextId:context.contextId,revision:context.revision,layers:Object.freeze(layers),diagnostics:Object.freeze(diagnostics)});
 }

 // Editor-only camera. It is never stored in a layer transform and never serialised
 // into the context document; it only maps context space to the editing viewport.
 function readCamera(camera){
  object(camera,'camera');
  allowed(camera,['x','y','zoom']);
  return {x:finite(camera.x,'camera x'),y:finite(camera.y,'camera y'),zoom:num(camera.zoom,LIMITS.zoomMin,LIMITS.zoomMax,'camera zoom')};
 }
 function makeCamera(x,y,zoom){return Object.freeze({x,y,zoom});}
 function createCamera(input){
  if(input===undefined)input={};
  allowed(input,['x','y','zoom']);
  return makeCamera(input.x===undefined?0:finite(input.x,'camera x'),
   input.y===undefined?0:finite(input.y,'camera y'),
   input.zoom===undefined?1:num(input.zoom,LIMITS.zoomMin,LIMITS.zoomMax,'camera zoom'));
 }
 function setCamera(camera,patch){
  const current=readCamera(camera);
  allowed(patch,['x','y','zoom']);
  return makeCamera(patch.x===undefined?current.x:finite(patch.x,'camera x'),
   patch.y===undefined?current.y:finite(patch.y,'camera y'),
   patch.zoom===undefined?current.zoom:num(patch.zoom,LIMITS.zoomMin,LIMITS.zoomMax,'camera zoom'));
 }
 function panBy(camera,dx,dy){
  const current=readCamera(camera);
  return makeCamera(current.x+finite(dx,'camera delta x'),current.y+finite(dy,'camera delta y'),current.zoom);
 }
 function point(input,label){exact(input,['x','y']);return {x:finite(input.x,label+' x'),y:finite(input.y,label+' y')};}
 function worldToContext(camera,input){
  const current=readCamera(camera),p=point(input,'world point');
  return Object.freeze({x:(p.x-current.x)/current.zoom,y:(p.y-current.y)/current.zoom});
 }
 function contextToWorld(camera,input){
  const current=readCamera(camera),p=point(input,'context point');
  return Object.freeze({x:p.x*current.zoom+current.x,y:p.y*current.zoom+current.y});
 }
 // Zoom around a world-space point: the context point under it stays fixed.
 function zoomAt(camera,worldPoint,factor){
  const current=readCamera(camera),p=point(worldPoint,'world point');
  finite(factor,'zoom factor');
  if(factor<=0)fail('invalid zoom factor');
  const zoom=clamp(current.zoom*factor,LIMITS.zoomMin,LIMITS.zoomMax);
  const context={x:(p.x-current.x)/current.zoom,y:(p.y-current.y)/current.zoom};
  return makeCamera(p.x-context.x*zoom,p.y-context.y*zoom,zoom);
 }

 function sortValue(value){
  if(Array.isArray(value))return value.map(sortValue);
  if(value&&typeof value==='object'){
   const out={};
   for(const key of Object.keys(value).sort())out[key]=sortValue(value[key]);
   return out;
  }
  return value;
 }
 function layerDocument(layer){
  const out={id:layer.id,kind:layer.kind,assetRef:layer.assetRef,space:layer.space,transform:layer.transform,
   opacity:layer.opacity,visible:layer.visible,zOrder:layer.zOrder,blend:layer.blend};
  if(layer.fxPresetRef!==undefined)out.fxPresetRef=layer.fxPresetRef;
  if(layer.spineRef!==undefined)out.spineRef=layer.spineRef;
  if(layer.anchor)out.anchor=layer.anchor;
  if(layer.playback)out.playback=layer.playback;
  return out;
 }
 function serializeContext(context){
  useContext(context);
  const layers=context.layers.slice()
   .sort((a,b)=>a.zOrder-b.zOrder||(a.id<b.id?-1:a.id>b.id?1:0))
   .map(layerDocument);
  return JSON.stringify(sortValue({
   schemaVersion:SCHEMA_VERSION,contextId:context.contextId,revision:context.revision,
   viewport:context.viewport,backgroundRef:context.backgroundRef,layers,timelineRef:context.timelineRef,
   provenance:context.provenance
  }));
 }
 function deserializeContext(textInput){
  if(typeof textInput!=='string')fail('JSON text required');
  let raw;
  try{raw=JSON.parse(textInput);}catch{return fail('invalid JSON');}
  object(raw,'context');
  if(raw.schemaVersion!==SCHEMA_VERSION)fail('unsupported schema version '+raw.schemaVersion);
  allowed(raw,CONTEXT_KEYS);
  for(const key of CONTEXT_KEYS)if(!Object.hasOwn(raw,key))fail('missing '+key);
  const contextId=id(raw.contextId,'context ID');
  const revision=int(raw.revision,0,Number.MAX_SAFE_INTEGER,'revision');
  const viewport=parseViewport(raw.viewport);
  const backgroundRef=raw.backgroundRef===null?null:ref(raw.backgroundRef,'background reference');
  const timelineRef=raw.timelineRef===null?null:ref(raw.timelineRef,'timeline reference');
  const provenance=parseProvenance(raw.provenance);
  if(!Array.isArray(raw.layers)||raw.layers.length>LIMITS.layers)fail('invalid context layers');
  const layers=raw.layers.map(layer=>normalizeLayer(layer,'deserialize'));
  checkLayerIds(layers);checkZOrders(layers);
  return freezeContext({contextId,revision,viewport,backgroundRef,layers,timelineRef,provenance});
 }

 return {LIMITS,KINDS,SPACES,BLENDS,createContext,addLayer,updateLayer,removeLayer,reorderLayers,
  resolveAnchor,composeOrder,createCamera,setCamera,panBy,zoomAt,worldToContext,contextToWorld,
  serializeContext,deserializeContext};
});
