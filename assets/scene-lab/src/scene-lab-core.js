// FX-SCENE-LAB: documents and transport over the scene composer data model.
// One immutable lab document bundles the four scene documents (context, timeline,
// event registry, flow board); one deterministic session samples it. No renderer,
// no wall clock and no mutable RNG: the same document always produces the same frame.
(function(root,factory){
 'use strict';
 const api=Object.freeze(factory(
  root.FxScene||(typeof require==='function'?require('../../template/src/scene-core.js'):null),
  root.FxSceneTimeline||(typeof require==='function'?require('../../template/src/scene-timeline.js'):null),
  root.FxScenePreview||(typeof require==='function'?require('../../template/src/scene-preview.js'):null),
  root.FxSceneEvents||(typeof require==='function'?require('../../template/src/scene-events.js'):null),
  root.FxSceneFlow||(typeof require==='function'?require('../../template/src/scene-flow.js'):null)
 ));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSceneLab=api;
})(globalThis,function(S,T,P,E,F){
 'use strict';
 if(!S||!T||!P||!E||!F)throw Error('Scene Lab requires FxScene, FxSceneTimeline, FxScenePreview, FxSceneEvents and FxSceneFlow');
 const VERSION=1,FPS=60,LAB_ID='fx.scene.scene-lab';
 const LIMITS=Object.freeze({width:16384,height:16384,duration:1e6,fps:240,frame:3600,text:256});
 const DOC_KEYS=Object.freeze(['schemaVersion','labId','context','timeline','registry','flow']);
 const fail=m=>{throw Error('FX-SCENE-LAB: '+m);};
 const object=(v,k)=>{if(!v||typeof v!=='object'||Array.isArray(v))fail('invalid '+k);return v;};
 const allowed=(o,keys)=>{object(o,'object');for(const k of Object.keys(o))if(!keys.includes(k))fail('unexpected field '+k);};
 const int=(v,min,max,k)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail('invalid '+k);return v;};
 const num=(v,min,max,k)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)fail('invalid '+k);return v;};
 const fnv=text=>{let h=2166136261;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);return (h>>>0).toString(16).padStart(8,'0');};
 const sortValue=value=>{
  if(Array.isArray(value))return value.map(sortValue);
  if(value&&typeof value==='object'){
   const out={};
   for(const key of Object.keys(value).sort())out[key]=sortValue(value[key]);
   return out;
  }
  return value;
 };
 function freezeDocument(doc){
  return Object.freeze({schemaVersion:VERSION,labId:LAB_ID,context:doc.context,timeline:doc.timeline,registry:doc.registry,flow:doc.flow});
 }
 function useDocument(document){
  object(document,'document');
  if(document.schemaVersion!==VERSION)fail('unsupported document version');
  if(document.labId!==LAB_ID)fail('unsupported lab ID');
  for(const key of ['context','timeline','registry','flow'])if(!Object.hasOwn(document,key))fail('missing '+key);
  return document;
 }
 function createDocument(input){
  if(input===undefined)input={};
  allowed(input,['width','height','durationSeconds','fps','contextId','timelineId','registryId','flowId']);
  const width=input.width===undefined?480:int(input.width,1,LIMITS.width,'width');
  const height=input.height===undefined?270:int(input.height,1,LIMITS.height,'height');
  const durationSeconds=input.durationSeconds===undefined?10:num(input.durationSeconds,1/LIMITS.fps,LIMITS.duration,'duration');
  const fps=input.fps===undefined?FPS:int(input.fps,1,LIMITS.fps,'fps');
  const context=S.createContext({viewport:{width,height},contextId:input.contextId});
  const timeline=T.createTimeline({durationSeconds,fps,timelineId:input.timelineId});
  const registry=E.createRegistry({registryId:input.registryId});
  const flow=F.createGraph({flowId:input.flowId});
  return freezeDocument({context,timeline,registry,flow});
 }
 // The demo is a complete, valid scene: four layers, four tracks, four event markers,
 // a registered handler per marker and a three-scene flow board. It exists so the GUI,
 // the exports and the browser smoke all exercise real data instead of empty documents.
 function demoDocument(){
  let context=S.createContext({viewport:{width:480,height:270},backgroundRef:'bg:sky',timelineRef:'timeline:main',contextId:'ctx-lab'});
  const layers=[
   {id:'bg',kind:'background',assetRef:'bg:sky',zOrder:0},
   {id:'hero',kind:'spine-skeleton',assetRef:'spine/hero',spineRef:'spine:hero',zOrder:1,transform:{x:120,y:150,scale:1,rotation:0}},
   {id:'fire',kind:'fx-emitter-instance',assetRef:'fx/fire',fxPresetRef:'preset:fire',zOrder:2,transform:{x:220,y:120,scale:1.2,rotation:0}},
   {id:'spark',kind:'fx-emitter-instance',assetRef:'fx/spark',fxPresetRef:'preset:spark',zOrder:3,transform:{x:320,y:190,scale:1,rotation:0}},
   {id:'hud',kind:'static-image',assetRef:'ui/hud',zOrder:4,transform:{x:400,y:60,scale:1,rotation:0},opacity:.8}
  ];
  for(const layer of layers)context=S.addLayer(context,layer);
  let timeline=T.createTimeline({durationSeconds:10,fps:60,timelineId:'tl-main'});
  for(const track of [{id:'bg',kind:'background'},{id:'event',kind:'event'},{id:'fx',kind:'fx-instance',allowOverlap:true},{id:'hero',kind:'spine-instance'}])
   timeline=T.addTrack(timeline,track);
  timeline=T.addClip(timeline,'bg',{id:'sky',start:0,end:10,assetRef:'bg:sky'});
  timeline=T.addClip(timeline,'fx',{id:'fire',start:0,end:4,fxRef:'preset:fire'});
  timeline=T.addClip(timeline,'fx',{id:'spark',start:4,end:8,fxRef:'preset:spark'});
  timeline=T.addClip(timeline,'hero',{id:'hero',start:0,end:6,spineRef:'spine:hero'});
  for(const [id,start,name] of [['ev-start',0,'start'],['ev-hit',2,'hit'],['ev-burst',5,'burst'],['ev-end',8,'end']])
   timeline=T.addClip(timeline,'event',{id,start,end:start,name});
  let registry=E.createRegistry({registryId:'reg-main'});
  registry=E.registerEvent(registry,{name:'start',action:'set_scene_state',stateRef:'intro'});
  registry=E.registerEvent(registry,{name:'hit',action:'play_fx',fxPresetRef:'preset:fire',emitterInstanceId:'fire-a',seed:11});
  registry=E.registerEvent(registry,{name:'burst',action:'play_fx',fxPresetRef:'preset:spark',emitterInstanceId:'spark-a',seed:3});
  registry=E.registerEvent(registry,{name:'end',action:'stop_fx',fxPresetRef:'preset:fire',emitterInstanceId:'fire-a'});
  let flow=F.createGraph({flowId:'flow-main'});
  flow=F.addScene(flow,{id:'intro',label:'Intro',resources:['fx:fire','tex:sky'],contextRef:'ctx-lab',layout:{x:40,y:40}});
  flow=F.addScene(flow,{id:'battle',label:'Battle',resources:['fx:fire','fx:spark','tex:arena'],contextRef:'ctx-lab',layout:{x:200,y:40}});
  flow=F.addScene(flow,{id:'victory',label:'Victory',resources:['fx:spark'],contextRef:'ctx-lab',layout:{x:360,y:40}});
  flow=F.addEdge(flow,{id:'intro-battle',from:'intro',to:'battle',trigger:'interaction',guard:{kind:'state-equals',params:{key:'mode',value:'battle'}}});
  flow=F.addEdge(flow,{id:'battle-victory',from:'battle',to:'victory',trigger:'auto',guard:{kind:'always'}});
  flow=F.addEdge(flow,{id:'intro-skip',from:'intro',to:'victory',trigger:'interaction',priority:1,guard:{kind:'state-equals',params:{key:'mode',value:'skip'}}});
  return freezeDocument({context,timeline,registry,flow});
 }
 function documentParts(document){
  useDocument(document);
  return {
   context:JSON.parse(S.serializeContext(document.context)),
   timeline:JSON.parse(T.serializeTimeline(document.timeline)),
   registry:JSON.parse(E.serializeRegistry(document.registry)),
   flow:JSON.parse(F.serializeGraph(document.flow))
  };
 }
 function normalizeDocument(input){
  object(input,'document');
  allowed(input,DOC_KEYS);
  const raw={schemaVersion:input.schemaVersion===undefined?VERSION:input.schemaVersion,labId:input.labId===undefined?LAB_ID:input.labId};
  for(const key of ['context','timeline','registry','flow'])raw[key]=input[key];
  return deserializeDocument(JSON.stringify(raw));
 }
 function serializeDocument(document){
  useDocument(document);
  return JSON.stringify(sortValue({schemaVersion:VERSION,labId:LAB_ID,...documentParts(document)}));
 }
 function deserializeDocument(textInput){
  if(typeof textInput!=='string')fail('JSON text required');
  let raw;
  try{raw=JSON.parse(textInput);}catch{return fail('invalid JSON');}
  object(raw,'document');
  if(raw.schemaVersion!==VERSION)fail('unsupported schema version '+raw.schemaVersion);
  if(raw.labId!==LAB_ID)fail('unsupported lab ID '+raw.labId);
  allowed(raw,DOC_KEYS);
  for(const key of DOC_KEYS)if(!Object.hasOwn(raw,key))fail('missing '+key);
  return freezeDocument({
   context:S.deserializeContext(JSON.stringify(raw.context)),
   timeline:T.deserializeTimeline(JSON.stringify(raw.timeline)),
   registry:E.deserializeRegistry(JSON.stringify(raw.registry)),
   flow:F.deserializeGraph(JSON.stringify(raw.flow))
  });
 }
 // Canonical parity witness: the four canonical scene documents joined and hashed.
 function digest(document){
  useDocument(document);
  return fnv([S.serializeContext(document.context),T.serializeTimeline(document.timeline),
   E.serializeRegistry(document.registry),F.serializeGraph(document.flow)].join('|'));
 }
 function summary(document){
  useDocument(document);
  let clips=0;
  for(const track of document.timeline.tracks)clips+=track.clips.length;
  return Object.freeze({
   layers:document.context.layers.length,tracks:document.timeline.tracks.length,clips,
   events:document.registry.events.length,scenes:document.flow.scenes.length,edges:document.flow.edges.length,
   durationSeconds:document.timeline.durationSeconds,fps:document.timeline.fps
  });
 }
 function locateClip(document,clipId){
  useDocument(document);
  for(const track of document.timeline.tracks)for(const clip of track.clips)
   if(clip.id===clipId)return Object.freeze({track,clip});
  return fail('unknown clip ID '+clipId);
 }
 // Context time -> source time for one authored clip, using the scene timeline mapping.
 function mapClip(document,clipId,seconds){
  const {clip}=locateClip(document,clipId);
  return T.mapTime(seconds,clip);
 }
 const wrap=(seconds,period)=>{const r=seconds%period;return r<0?r+period:r===period?0:r;};
 // Deterministic transport. Seeking is silent for the event dispatcher; playback and the
 // explicit dispatch() call advance it. In loop mode the dispatcher follows monotonic
 // elapsed time so event epochs stay correct across the wrap.
 function createSession({document,loop=false}={}){
  useDocument(document);
  const duration=document.timeline.durationSeconds,fps=document.timeline.fps;
  const looping=loop===true;
  let seconds=0,elapsed=0,last=null,dead=false;
  let dispatcher=E.createDispatcher({timeline:document.timeline,registry:document.registry,sceneId:'scene-lab',
   sourceRevision:'lab-'+document.registry.revision,loop:looping});
  const canon=t=>{
   if(typeof t!=='number'||!Number.isFinite(t)||t<0||t>LIMITS.duration)fail('invalid time');
   return looping?wrap(t,duration):Math.min(t,duration);
  };
  function sample(){
   if(dead)fail('destroyed');
   return P.composeFrame({context:document.context,timeline:document.timeline,tSeconds:seconds,anchors:[]});
  }
  function raster(options){
   if(!options||typeof options!=='object')fail('raster options required');
   return P.rasterFrame(sample(),{width:options.width,height:options.height});
  }
  function seek(t){
   if(dead)fail('destroyed');
   seconds=canon(t);elapsed=seconds;
   dispatcher=E.seekTo(dispatcher,seconds);
   return sample();
  }
  function seekFrame(frame){
   if(!Number.isSafeInteger(frame)||frame<0||frame>LIMITS.frame)fail('invalid frame');
   return seek(frame/fps);
  }
  function advance(dt){
   if(dead)fail('destroyed');
   if(typeof dt!=='number'||!Number.isFinite(dt)||dt<0||dt>3600)fail('invalid delta seconds');
   if(looping){elapsed+=dt;seconds=wrap(elapsed,duration);}
   else seconds=Math.min(duration,seconds+dt);
   const target=looping?elapsed:seconds;
   if(target>dispatcher.cursor){
    const result=E.dispatchTo(dispatcher,target);
    dispatcher=result.state;last=result;
   }
   return sample();
  }
  function step(frames){
   if(!Number.isSafeInteger(frames)||Math.abs(frames)>LIMITS.frame)fail('invalid frame step');
   return seek(seconds+frames/fps);
  }
  function reset(){if(dead)fail('destroyed');return seek(0);}
  function replay(){return reset();}
  // Catch-up dispatch from the dispatcher cursor to the playhead. A backward playhead
  // first re-seeks the dispatcher (silently), so the range is always well defined.
  function dispatch(){
   if(dead)fail('destroyed');
   const target=looping?elapsed:seconds;
   if(target<dispatcher.cursor)dispatcher=E.seekTo(dispatcher,target);
   if(target>dispatcher.cursor||!dispatcher.primed){
    const result=E.dispatchTo(dispatcher,target);
    dispatcher=result.state;last=result;
    return result;
   }
   return Object.freeze({state:dispatcher,receipts:Object.freeze([]),annotations:Object.freeze([]),conflicts:Object.freeze([])});
  }
  function frameIndex(){
   const max=Math.floor(duration*fps+1e-9);
   return Math.min(max,Math.floor(seconds*fps+1e-9));
  }
  function destroy(){dead=true;}
  const api=Object.freeze({seek,seekFrame,advance,step,reset,replay,dispatch,sample,raster,frame:frameIndex,destroy,
   get seconds(){return seconds;},get duration(){return duration;},get fps(){return fps;},get loop(){return looping;},
   get cursor(){return dispatcher.cursor;},get lastDispatch(){return last;},get destroyed(){return dead;},
   get dispatcher(){return dispatcher;}});
  seek(0);
  return api;
 }
 return {VERSION,FPS,LAB_ID,LIMITS,createDocument,demoDocument,normalizeDocument,serializeDocument,deserializeDocument,
  documentParts,digest,summary,locateClip,mapClip,createSession,wrap};
});
