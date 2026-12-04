// FX-SCENE-COMPOSER-01 slice B: reusable context timeline with typed tracks and deterministic
// t_context -> t_fx / t_spine mapping. It schedules references; it is not a second FX simulator.
(function(root,make){
 'use strict';const api=Object.freeze(make());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSceneTimeline=api;
})(globalThis,function(){
 'use strict';
 const LIMITS=Object.freeze({tracks:64,clipsPerTrack:256,clips:1024,seconds:1e6,fps:240,speedMax:1000,text:256});
 const CLIP_KINDS=Object.freeze(['background','spritesheet','event','fx-instance','spine-instance']);
 const END_BEHAVIORS=Object.freeze(['hold','loop','follow-connection']);
 const DOMAINS=Object.freeze({background:'static',spritesheet:'sheet',event:'event','fx-instance':'fx','spine-instance':'spine'});
 const SCHEMA_VERSION=1;
 const TIMELINE_KEYS=Object.freeze(['schemaVersion','timelineId','revision','durationSeconds','fps','tracks','provenance']);
 const fail=m=>{throw Error('FX-SCENE-TIMELINE: '+m);};
 const object=(v,k)=>{if(!v||typeof v!=='object'||Array.isArray(v))fail('invalid '+k);return v;};
 const exact=(o,keys)=>{object(o,'object');if(Object.keys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k)))fail('unexpected fields');};
 const allowed=(o,keys)=>{object(o,'object');for(const k of Object.keys(o))if(!keys.includes(k))fail('unexpected field '+k);};
 const int=(v,min,max,k)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail('invalid '+k);return v;};
 const finite=(v,k)=>{if(typeof v!=='number'||!Number.isFinite(v))fail('invalid '+k);return v;};
 const num=(v,min,max,k)=>{finite(v,k);if(v<min||v>max)fail('invalid '+k);return v;};
 const positive=(v,k)=>{finite(v,k);if(v<=0)fail('invalid '+k);return v;};
 const speedValue=v=>{finite(v,'clip speed');if(v<=0||v>LIMITS.speedMax)fail('invalid clip speed');return v;};
 const bool=(v,k)=>{if(typeof v!=='boolean')fail('invalid '+k);return v;};
 const oneOf=(v,list,k)=>{if(!list.includes(v))fail('invalid '+k);return v;};
 const id=(v,k)=>{if(typeof v!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(v))fail('invalid '+k);return v;};
 const text=(v,k)=>{if(typeof v!=='string'||!v.trim()||v.length>LIMITS.text||/[\u0000-\u001f]/.test(v))fail('invalid '+k);return v;};
 const ref=(v,k)=>{if(typeof v!=='string'||!v.trim()||v.length>LIMITS.text||/[\u0000-\u001f]/.test(v))fail('invalid '+k);return v;};
 const hash32=s=>{let h=0x811c9dc5;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0;}return h>>>0;};
 const mod=(n,m)=>((n%m)+m)%m;
 const refField=kind=>kind==='background'?'assetRef':kind==='spritesheet'?'clipRef':kind==='event'?'name':kind==='fx-instance'?'fxRef':'spineRef';
 const timed=kind=>kind==='spritesheet'||kind==='fx-instance'||kind==='spine-instance';
 const compareClips=(a,b)=>a.start-b.start||a.end-b.end||(a.id<b.id?-1:a.id>b.id?1:0);
 const compareTracks=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;

 function clipKeys(kind){
  const keys=['id','kind','start','end','endBehavior','nextClipId',refField(kind)];
  if(timed(kind))keys.push('offset','speed','loop');
  return keys;
 }
 function updateKeys(kind){
  const keys=['start','end','endBehavior','nextClipId',refField(kind)];
  if(timed(kind))keys.push('offset','speed','loop');
  return keys;
 }
 function requiredClipKeys(kind){
  const keys=['id','kind','start','end','endBehavior',refField(kind)];
  if(timed(kind))keys.push('offset','speed','loop');
  return keys;
 }

 function parseProvenance(input){
  if(input===undefined)return Object.freeze({generator:'FxSceneTimeline',format:'scene-timeline'});
  allowed(input,['generator','format','source','label']);
  if(input.generator!==undefined&&input.generator!=='FxSceneTimeline')fail('invalid provenance generator');
  if(input.format!==undefined&&input.format!=='scene-timeline')fail('invalid provenance format');
  const out={generator:'FxSceneTimeline',format:'scene-timeline'};
  if(input.source!==undefined)out.source=text(input.source,'provenance source');
  if(input.label!==undefined)out.label=text(input.label,'provenance label');
  return Object.freeze(out);
 }
 function freezeTimeline(doc){
  return Object.freeze({schemaVersion:SCHEMA_VERSION,timelineId:doc.timelineId,revision:doc.revision,
   durationSeconds:doc.durationSeconds,fps:doc.fps,tracks:Object.freeze(doc.tracks.slice()),provenance:doc.provenance});
 }
 function useTimeline(timeline){
  object(timeline,'timeline');
  if(timeline.schemaVersion!==SCHEMA_VERSION)fail('unsupported schema version');
  if(!Array.isArray(timeline.tracks))fail('invalid timeline tracks');
  return timeline;
 }

 // A clip is normalised against its track kind. 'add' applies documented defaults,
 // 'deserialize' requires every stored field, 'update' receives an already-merged complete clip.
 function normalizeClip(input,trackKind,mode){
  object(input,'clip');
  allowed(input,clipKeys(trackKind));
  if(input.kind!==undefined&&input.kind!==trackKind)fail('clip kind does not match track kind');
  if(mode!=='add'){
   const missing=requiredClipKeys(trackKind).filter(k=>!Object.hasOwn(input,k));
   if(missing.length)fail('missing '+missing.join(','));
  }
  const clipId=id(input.id,'clip ID');
  const start=num(input.start,0,LIMITS.seconds,'clip start');
  const end=num(input.end,0,LIMITS.seconds,'clip end');
  if(end<start)fail('clip end before start');
  const endBehavior=input.endBehavior===undefined?'hold':oneOf(input.endBehavior,END_BEHAVIORS,'end behavior');
  if((trackKind==='background'||trackKind==='event')&&endBehavior!=='hold')fail('end behavior must be hold for '+trackKind+' clips');
  if(trackKind==='event'){
   if(end!==start)fail('event clip must be a point (start === end)');
  }else if(end===start)fail('clip duration must be positive');
  const key=refField(trackKind);
  const sourceRef=trackKind==='event'?text(input[key],key):ref(input[key],key);
  const clip={id:clipId,kind:trackKind,start,end,endBehavior};
  if(timed(trackKind)){
   clip.offset=input.offset===undefined?0:num(input.offset,0,LIMITS.seconds,'clip offset');
   clip.speed=input.speed===undefined?1:speedValue(input.speed);
   clip.loop=input.loop===undefined?false:bool(input.loop,'clip loop');
  }
  clip[key]=sourceRef;
  if(input.nextClipId!==undefined){
   if(endBehavior!=='follow-connection')fail('nextClipId requires follow-connection');
   clip.nextClipId=id(input.nextClipId,'next clip ID');
  }
  return Object.freeze(clip);
 }

 // Half-open [start,end): adjacency is legal and point markers never overlap each other.
 // A held or looped clip that runs past its end is still checked against later starts.
 function checkTrack(track){
  const seen=new Set();
  for(const clip of track.clips){
   if(seen.has(clip.id))fail('duplicate clip ID '+clip.id);
   seen.add(clip.id);
  }
  if(!track.allowOverlap){
   let widest=null;
   for(const clip of track.clips){
    if(widest&&clip.start<widest.end)fail('overlapping clips '+widest.id+' and '+clip.id+' on track '+track.id);
    if(!widest||clip.end>widest.end)widest=clip;
   }
  }
  const byId=new Map(track.clips.map(clip=>[clip.id,clip]));
  for(const clip of track.clips){
   if(clip.nextClipId===undefined)continue;
   const target=byId.get(clip.nextClipId);
   if(!target)fail('unknown next clip '+clip.nextClipId);
   if(target.id===clip.id)fail('clip cannot connect to itself');
   if(target.start<clip.end)fail('connection target must start at or after clip end');
  }
 }
 function checkTimeline(doc){
  const trackIds=new Set(),clipIds=new Set();
  let total=0;
  for(const track of doc.tracks){
   if(trackIds.has(track.id))fail('duplicate track ID '+track.id);
   trackIds.add(track.id);
   checkTrack(track);
   total+=track.clips.length;
   for(const clip of track.clips){
    if(clipIds.has(clip.id))fail('duplicate clip ID '+clip.id);
    clipIds.add(clip.id);
   }
  }
  if(total>LIMITS.clips)fail('clip budget');
 }
 function checkWithinDuration(timeline){
  for(const track of timeline.tracks)for(const clip of track.clips)
   if(clip.start>timeline.durationSeconds||clip.end>timeline.durationSeconds)fail('clip beyond timeline duration');
 }
 function indexOfTrack(timeline,trackId){
  const index=timeline.tracks.findIndex(track=>track.id===trackId);
  if(index<0)fail('unknown track ID '+trackId);
  return index;
 }
 function locateClip(timeline,clipId){
  for(let trackIndex=0;trackIndex<timeline.tracks.length;trackIndex++){
   const track=timeline.tracks[trackIndex];
   const clipIndex=track.clips.findIndex(clip=>clip.id===clipId);
   if(clipIndex>=0)return {trackIndex,track,clipIndex,clip:track.clips[clipIndex]};
  }
  return fail('unknown clip ID '+clipId);
 }
 function totalClips(timeline){
  let total=0;
  for(const track of timeline.tracks)total+=track.clips.length;
  return total;
 }
 function withTrack(timeline,trackIndex,track){
  const tracks=timeline.tracks.slice();
  tracks[trackIndex]=track;
  return freezeTimeline({...timeline,revision:timeline.revision+1,tracks});
 }

 function createTimeline(input){
  if(input===undefined)input={};
  allowed(input,['durationSeconds','fps','timelineId','provenance']);
  const durationSeconds=positive(input.durationSeconds,'timeline duration');
  const fps=input.fps===undefined?60:int(input.fps,1,LIMITS.fps,'fps');
  const timelineId=input.timelineId===undefined
   ?'tl-'+hash32(durationSeconds+'|'+fps).toString(16).padStart(8,'0')
   :id(input.timelineId,'timeline ID');
  return freezeTimeline({timelineId,revision:0,durationSeconds,fps,tracks:[],provenance:parseProvenance(input.provenance)});
 }

 function addTrack(timeline,input){
  useTimeline(timeline);
  if(timeline.tracks.length>=LIMITS.tracks)fail('track budget');
  allowed(input,['id','kind','allowOverlap']);
  const trackId=id(input.id,'track ID');
  const kind=oneOf(input.kind,CLIP_KINDS,'track kind');
  const allowOverlap=input.allowOverlap===undefined?false:bool(input.allowOverlap,'allowOverlap');
  if(timeline.tracks.some(track=>track.id===trackId))fail('duplicate track ID '+trackId);
  const track=Object.freeze({id:trackId,kind,allowOverlap,clips:Object.freeze([])});
  const tracks=timeline.tracks.concat([track]).sort(compareTracks);
  return freezeTimeline({...timeline,revision:timeline.revision+1,tracks});
 }
 function updateTrack(timeline,trackId,patch){
  useTimeline(timeline);
  id(trackId,'track ID');
  allowed(patch,['allowOverlap']);
  const index=indexOfTrack(timeline,trackId),current=timeline.tracks[index];
  const track=Object.freeze({...current,allowOverlap:patch.allowOverlap===undefined?current.allowOverlap:bool(patch.allowOverlap,'allowOverlap')});
  checkTrack(track);
  return withTrack(timeline,index,track);
 }
 function removeTrack(timeline,trackId){
  useTimeline(timeline);
  id(trackId,'track ID');
  const index=indexOfTrack(timeline,trackId);
  const tracks=timeline.tracks.filter((_,i)=>i!==index);
  return freezeTimeline({...timeline,revision:timeline.revision+1,tracks});
 }

 function addClip(timeline,trackId,input){
  useTimeline(timeline);
  id(trackId,'track ID');
  const trackIndex=indexOfTrack(timeline,trackId),track=timeline.tracks[trackIndex];
  if(track.clips.length>=LIMITS.clipsPerTrack)fail('clip budget');
  if(totalClips(timeline)>=LIMITS.clips)fail('clip budget');
  const clip=normalizeClip(input,track.kind,'add');
  if(timeline.tracks.some(entry=>entry.clips.some(existing=>existing.id===clip.id)))fail('duplicate clip ID '+clip.id);
  const nextTrack=Object.freeze({...track,clips:Object.freeze(track.clips.concat([clip]).sort(compareClips))});
  checkTrack(nextTrack);
  const next=withTrack(timeline,trackIndex,nextTrack);
  checkWithinDuration(next);
  return next;
 }
 function updateClip(timeline,clipId,patch){
  useTimeline(timeline);
  id(clipId,'clip ID');
  const location=locateClip(timeline,clipId),track=location.track;
  allowed(patch,updateKeys(track.kind));
  const merged={...location.clip};
  for(const [key,value] of Object.entries(patch)){
   if(value===null)delete merged[key];
   else merged[key]=value;
  }
  const clip=normalizeClip(merged,track.kind,'update');
  const clips=track.clips.slice();
  clips[location.clipIndex]=clip;
  clips.sort(compareClips);
  const nextTrack=Object.freeze({...track,clips:Object.freeze(clips)});
  checkTrack(nextTrack);
  const next=withTrack(timeline,location.trackIndex,nextTrack);
  checkWithinDuration(next);
  return next;
 }
 function removeClip(timeline,clipId){
  useTimeline(timeline);
  id(clipId,'clip ID');
  const location=locateClip(timeline,clipId);
  for(const track of timeline.tracks)for(const clip of track.clips)
   if(clip.nextClipId===clipId)fail('clip '+clipId+' is referenced by '+clip.id);
  const clips=location.track.clips.filter((_,i)=>i!==location.clipIndex);
  return withTrack(timeline,location.trackIndex,Object.freeze({...location.track,clips:Object.freeze(clips)}));
 }

 // t_context -> t_source. Within a clip: localTime = offset + (t - start) * speed.
 // loop wraps that local time over the clip's own covered span ((end-start)*speed) and counts
 // completed passes. At and after the end, endBehavior decides: hold freezes the covered span,
 // loop keeps wrapping, follow-connection keeps the source clock running linearly.
 function mapTime(tContext,clip){
  const t=num(tContext,0,LIMITS.seconds,'context time');
  object(clip,'clip');
  const kind=oneOf(clip.kind,CLIP_KINDS,'clip kind');
  const clipId=id(clip.id,'clip ID');
  const start=num(clip.start,0,LIMITS.seconds,'clip start');
  const end=num(clip.end,0,LIMITS.seconds,'clip end');
  if(end<start)fail('clip end before start');
  const endBehavior=clip.endBehavior===undefined?'hold':oneOf(clip.endBehavior,END_BEHAVIORS,'end behavior');
  if(kind==='event'){
   if(end!==start)fail('event clip must be a point (start === end)');
   return Object.freeze({clipId,kind,active:t===start,localTime:0,tSource:start,loopIteration:0,endBehavior});
  }
  const offset=clip.offset===undefined?0:num(clip.offset,0,LIMITS.seconds,'clip offset');
  const speed=clip.speed===undefined?1:speedValue(clip.speed);
  const loop=clip.loop===undefined?false:bool(clip.loop,'clip loop');
  const span=(end-start)*speed,elapsed=t-start;
  if(elapsed<0)return Object.freeze({clipId,kind,active:false,localTime:offset,tSource:offset,loopIteration:0,endBehavior});
  const raw=offset+elapsed*speed;
  if(t<end){
   const wrapped=loop?{tSource:offset+mod(raw-offset,span),loopIteration:Math.floor((raw-offset)/span)}:{tSource:raw,loopIteration:0};
   return Object.freeze({clipId,kind,active:true,localTime:raw,...wrapped,endBehavior});
  }
  if(endBehavior==='hold')return Object.freeze({clipId,kind,active:false,localTime:offset+span,tSource:offset+span,loopIteration:0,endBehavior});
  if(endBehavior==='loop')return Object.freeze({clipId,kind,active:false,localTime:raw,tSource:offset+mod(raw-offset,span),loopIteration:Math.floor((raw-offset)/span),endBehavior});
  return Object.freeze({clipId,kind,active:false,localTime:raw,tSource:raw,loopIteration:loop?Math.floor((raw-offset)/span):0,endBehavior});
 }

 // Active means the authored half-open interval [start,end); event markers are queried via
 // eventsBetween instead of being sampled as clips. Track ID then clip order is deterministic.
 function sampleTimeline(timeline,tContext){
  useTimeline(timeline);
  const t=num(tContext,0,timeline.durationSeconds,'context time');
  const out=[];
  for(const track of timeline.tracks)for(const clip of track.clips){
   if(clip.kind==='event'||t<clip.start||t>=clip.end)continue;
   const mapped=mapTime(t,clip);
   out.push(Object.freeze({clipId:clip.id,trackId:track.id,kind:clip.kind,domain:DOMAINS[clip.kind],
    sourceRef:clip[refField(clip.kind)],start:clip.start,end:clip.end,endBehavior:clip.endBehavior,
    localTime:mapped.localTime,tSource:mapped.tSource,loopIteration:mapped.loopIteration}));
  }
  return Object.freeze(out);
 }

 // Half-open (from,to] like FxClip.eventsBetween: a marker exactly at `from` has already fired,
 // a marker exactly at `to` fires in this range. Ties order by track ID then clip ID.
 function eventsBetween(timeline,from,to){
  useTimeline(timeline);
  const a=num(from,0,timeline.durationSeconds,'event range start');
  const b=num(to,0,timeline.durationSeconds,'event range end');
  if(b<a)fail('event range must be ordered');
  const out=[];
  for(const track of timeline.tracks)for(const clip of track.clips){
   if(clip.kind!=='event'||clip.start<=a||clip.start>b)continue;
   out.push({time:clip.start,name:clip.name,clipId:clip.id,trackId:track.id});
  }
  out.sort((x,y)=>x.time-y.time||(x.trackId<y.trackId?-1:x.trackId>y.trackId?1:0)||(x.clipId<y.clipId?-1:x.clipId>y.clipId?1:0));
  return Object.freeze(out.map((event,order)=>Object.freeze({...event,order})));
 }

 function frameAt(timeline,seconds){
  useTimeline(timeline);
  const t=num(seconds,0,timeline.durationSeconds,'frame time');
  return Math.floor(t*timeline.fps+1e-9);
 }
 function timeAtFrame(timeline,frame){
  useTimeline(timeline);
  const max=Math.floor(timeline.durationSeconds*timeline.fps+1e-9);
  return int(frame,0,max,'frame')/timeline.fps;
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
 function clipDocument(clip){
  const out={id:clip.id,kind:clip.kind,start:clip.start,end:clip.end,endBehavior:clip.endBehavior};
  if(timed(clip.kind)){
   out.offset=clip.offset;out.speed=clip.speed;out.loop=clip.loop;
  }
  out[refField(clip.kind)]=clip[refField(clip.kind)];
  if(clip.nextClipId!==undefined)out.nextClipId=clip.nextClipId;
  return out;
 }
 function serializeTimeline(timeline){
  useTimeline(timeline);
  return JSON.stringify(sortValue({
   schemaVersion:SCHEMA_VERSION,timelineId:timeline.timelineId,revision:timeline.revision,
   durationSeconds:timeline.durationSeconds,fps:timeline.fps,
   tracks:timeline.tracks.map(track=>({id:track.id,kind:track.kind,allowOverlap:track.allowOverlap,clips:track.clips.map(clipDocument)})),
   provenance:timeline.provenance
  }));
 }
 function parseTrack(input){
  exact(input,['id','kind','allowOverlap','clips']);
  const trackId=id(input.id,'track ID');
  const kind=oneOf(input.kind,CLIP_KINDS,'track kind');
  const allowOverlap=bool(input.allowOverlap,'allowOverlap');
  if(!Array.isArray(input.clips)||input.clips.length>LIMITS.clipsPerTrack)fail('invalid track clips');
  const clips=input.clips.map(clip=>normalizeClip(clip,kind,'deserialize')).sort(compareClips);
  const track=Object.freeze({id:trackId,kind,allowOverlap,clips:Object.freeze(clips)});
  checkTrack(track);
  return track;
 }
 function deserializeTimeline(textInput){
  if(typeof textInput!=='string')fail('JSON text required');
  let raw;
  try{raw=JSON.parse(textInput);}catch{return fail('invalid JSON');}
  object(raw,'timeline');
  if(raw.schemaVersion!==SCHEMA_VERSION)fail('unsupported schema version '+raw.schemaVersion);
  allowed(raw,TIMELINE_KEYS);
  for(const key of TIMELINE_KEYS)if(!Object.hasOwn(raw,key))fail('missing '+key);
  const timelineId=id(raw.timelineId,'timeline ID');
  const revision=int(raw.revision,0,Number.MAX_SAFE_INTEGER,'revision');
  const durationSeconds=positive(raw.durationSeconds,'timeline duration');
  const fps=int(raw.fps,1,LIMITS.fps,'fps');
  const provenance=parseProvenance(raw.provenance);
  if(!Array.isArray(raw.tracks)||raw.tracks.length>LIMITS.tracks)fail('invalid timeline tracks');
  const tracks=raw.tracks.map(parseTrack).sort(compareTracks);
  const timeline=freezeTimeline({timelineId,revision,durationSeconds,fps,tracks,provenance});
  checkTimeline(timeline);
  checkWithinDuration(timeline);
  return timeline;
 }

 return {LIMITS,CLIP_KINDS,END_BEHAVIORS,createTimeline,addTrack,updateTrack,removeTrack,addClip,updateClip,removeClip,
  mapTime,sampleTimeline,eventsBetween,frameAt,timeAtFrame,serializeTimeline,deserializeTimeline};
});
