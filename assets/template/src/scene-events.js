// FX-SCENE-COMPOSER-01 slice D: data-only typed event registry, immutable event bindings
// and deterministic absolute-time dispatch. Event names are registry keys, never code:
// nothing here evaluates a name, reads a clock or depends on a render frame count.
// The dispatcher returns receipts; applying an action to an FX/Spine instance stays the
// caller's typed responsibility.
(function(root,make){
 'use strict';
 const api=Object.freeze(make(
  root.FxSceneTimeline||(typeof require==='function'?require('./scene-timeline.js'):null)
 ));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSceneEvents=api;
})(globalThis,function(T){
 'use strict';
 const LIMITS=Object.freeze({events:256,bindings:1024,eventsPerStep:256,presetAllowlist:256,seconds:1e6,epochs:100000,text:256,seed:0xffffffff});
 const ACTION_KINDS=Object.freeze(['play_fx','stop_fx','seek_fx','set_scene_state','follow_connection']);
 const ONE_SHOT_POLICIES=Object.freeze(['once-per-epoch','repeat']);
 const PERMISSIONS=Object.freeze(['preview','approved']);
 const BINDING_STATUSES=Object.freeze(['dispatchable','annotation-only','denied']);
 const RECEIPT_STATUSES=Object.freeze(['executed','suppressed']);
 const ANCHOR_TYPES=Object.freeze(['bone','slot','attachment']);
 const SIDE_EFFECTS=Object.freeze({
  play_fx:'fx.play',stop_fx:'fx.stop',seek_fx:'fx.seek',
  set_scene_state:'scene.state',follow_connection:'scene.follow'
 });
 const SCHEMA_VERSION=1;
 const EVENT_KEYS=Object.freeze(['name','action','fxPresetRef','emitterInstanceId','anchor',
  'oneShotPolicy','permission','seed','seekTime','stateRef','nextSceneId']);
 const REGISTRY_KEYS=Object.freeze(['schemaVersion','registryId','revision','events','provenance']);
 const EMPTY=Object.freeze([]);
 const fail=m=>{throw Error('FX-SCENE-EVENTS: '+m);};
 const object=(v,k)=>{if(!v||typeof v!=='object'||Array.isArray(v))fail('invalid '+k);return v;};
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
 const compareBindings=(a,b)=>a.triggerTime-b.triggerTime||
  (a.trackId<b.trackId?-1:a.trackId>b.trackId?1:0)||(a.clipId<b.clipId?-1:a.clipId>b.clipId?1:0);

 function parseProvenance(input){
  if(input===undefined)return Object.freeze({generator:'FxSceneEvents',format:'scene-event-registry'});
  allowed(input,['generator','format','source','label']);
  if(input.generator!==undefined&&input.generator!=='FxSceneEvents')fail('invalid provenance generator');
  if(input.format!==undefined&&input.format!=='scene-event-registry')fail('invalid provenance format');
  const out={generator:'FxSceneEvents',format:'scene-event-registry'};
  if(input.source!==undefined)out.source=text(input.source,'provenance source');
  if(input.label!==undefined)out.label=text(input.label,'provenance label');
  return Object.freeze(out);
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
 function parseSeed(input){
  return int(input,0,LIMITS.seed,'seed');
 }

 // One registry entry describes a typed action, never a function or a code string.
 // Optional fields are stored only when authored so serialization stays canonical.
 function normalizeEvent(input){
  object(input,'event');
  allowed(input,EVENT_KEYS);
  const name=id(input.name,'event name');
  const action=oneOf(input.action,ACTION_KINDS,'event action');
  const oneShotPolicy=input.oneShotPolicy===undefined?'once-per-epoch':oneOf(input.oneShotPolicy,ONE_SHOT_POLICIES,'oneShotPolicy');
  const permission=input.permission===undefined?'preview':oneOf(input.permission,PERMISSIONS,'permission');
  const fxAction=action==='play_fx'||action==='stop_fx'||action==='seek_fx';
  const event={name,action,oneShotPolicy,permission,sideEffects:Object.freeze([SIDE_EFFECTS[action]])};
  if(fxAction){
   event.fxPresetRef=ref(input.fxPresetRef,'fxPresetRef');
   if(input.emitterInstanceId!==undefined)event.emitterInstanceId=id(input.emitterInstanceId,'emitterInstanceId');
   if(input.anchor!==undefined)event.anchor=parseAnchor(input.anchor);
   if(input.seed!==undefined){
    if(action!=='play_fx')fail('seed is only valid for play_fx');
    event.seed=parseSeed(input.seed);
   }
   if(action==='seek_fx')event.seekTime=num(input.seekTime,0,1e6,'seekTime');
   else if(input.seekTime!==undefined)fail('seekTime is only valid for seek_fx');
  }else{
   for(const key of ['fxPresetRef','emitterInstanceId','anchor','seed','seekTime']){
    if(input[key]!==undefined)fail(key+' is only valid for fx actions');
   }
  }
  if(action==='set_scene_state')event.stateRef=ref(input.stateRef,'stateRef');
  else if(input.stateRef!==undefined)fail('stateRef is only valid for set_scene_state');
  if(action==='follow_connection')event.nextSceneId=id(input.nextSceneId,'nextSceneId');
  else if(input.nextSceneId!==undefined)fail('nextSceneId is only valid for follow_connection');
  return Object.freeze(event);
 }

 function freezeRegistry(doc){
  return Object.freeze({schemaVersion:SCHEMA_VERSION,registryId:doc.registryId,revision:doc.revision,
   events:Object.freeze(doc.events.slice()),provenance:doc.provenance});
 }
 function useRegistry(registry){
  object(registry,'registry');
  if(registry.schemaVersion!==SCHEMA_VERSION)fail('unsupported schema version');
  if(!Array.isArray(registry.events))fail('invalid registry events');
  return registry;
 }
 function indexOfEvent(registry,name){
  const index=registry.events.findIndex(event=>event.name===name);
  if(index<0)fail('unknown event name '+name);
  return index;
 }
 function createRegistry(input){
  if(input===undefined)input={};
  allowed(input,['registryId','provenance']);
  const registryId=input.registryId===undefined
   ?'reg-'+hash32('FxSceneEvents|v1').toString(16).padStart(8,'0')
   :id(input.registryId,'registry ID');
  return freezeRegistry({registryId,revision:0,events:[],provenance:parseProvenance(input.provenance)});
 }
 function registerEvent(registry,input){
  useRegistry(registry);
  if(registry.events.length>=LIMITS.events)fail('event budget');
  const event=normalizeEvent(input);
  if(registry.events.some(existing=>existing.name===event.name))fail('duplicate event name '+event.name);
  const events=registry.events.concat([event]).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
  return freezeRegistry({...registry,revision:registry.revision+1,events});
 }
 function updateEvent(registry,name,patch){
  useRegistry(registry);
  id(name,'event name');
  allowed(patch,EVENT_KEYS.filter(key=>key!=='name'));
  const index=indexOfEvent(registry,name);
  const merged={...registry.events[index]};
  delete merged.sideEffects;
  for(const [key,value] of Object.entries(patch)){
   if(value===null)delete merged[key];
   else merged[key]=value;
  }
  merged.name=name;
  const event=normalizeEvent(merged);
  const events=registry.events.slice();
  events[index]=event;
  return freezeRegistry({...registry,revision:registry.revision+1,events});
 }
 function renameEvent(registry,name,nextName){
  useRegistry(registry);
  id(name,'event name');
  id(nextName,'event name');
  const index=indexOfEvent(registry,name);
  if(registry.events.some(event=>event.name===nextName))fail('duplicate event name '+nextName);
  const events=registry.events.slice();
  events[index]=Object.freeze({...events[index],name:nextName});
  events.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
  return freezeRegistry({...registry,revision:registry.revision+1,events});
 }
 function removeEvent(registry,name){
  useRegistry(registry);
  id(name,'event name');
  const index=indexOfEvent(registry,name);
  return freezeRegistry({...registry,revision:registry.revision+1,events:registry.events.filter((_,i)=>i!==index)});
 }

 function eventDocument(event){
  const out={name:event.name,action:event.action,oneShotPolicy:event.oneShotPolicy,permission:event.permission};
  for(const key of ['fxPresetRef','emitterInstanceId','anchor','seed','seekTime','stateRef','nextSceneId'])
   if(event[key]!==undefined)out[key]=event[key];
  return out;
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
 function serializeRegistry(registry){
  useRegistry(registry);
  return JSON.stringify(sortValue({
   schemaVersion:SCHEMA_VERSION,registryId:registry.registryId,revision:registry.revision,
   events:registry.events.map(eventDocument),provenance:registry.provenance
  }));
 }
 function deserializeRegistry(textInput){
  if(typeof textInput!=='string')fail('JSON text required');
  let raw;
  try{raw=JSON.parse(textInput);}catch{return fail('invalid JSON');}
  object(raw,'registry');
  if(raw.schemaVersion!==SCHEMA_VERSION)fail('unsupported schema version '+raw.schemaVersion);
  allowed(raw,REGISTRY_KEYS);
  for(const key of REGISTRY_KEYS)if(!Object.hasOwn(raw,key))fail('missing '+key);
  const registryId=id(raw.registryId,'registry ID');
  const revision=int(raw.revision,0,Number.MAX_SAFE_INTEGER,'revision');
  const provenance=parseProvenance(raw.provenance);
  if(!Array.isArray(raw.events)||raw.events.length>LIMITS.events)fail('invalid registry events');
  const events=raw.events.map(normalizeEvent).sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
  for(let i=1;i<events.length;i++)if(events[i].name===events[i-1].name)fail('duplicate event name '+events[i].name);
  return freezeRegistry({registryId,revision,events,provenance});
 }

 function parsePresetAllowlist(input){
  if(!Array.isArray(input)||input.length>LIMITS.presetAllowlist)fail('invalid allowedFxPresets');
  const out=[];
  for(const entry of input){
   const value=ref(entry,'allowed FX preset');
   if(out.includes(value))fail('duplicate allowed FX preset '+value);
   out.push(value);
  }
  return Object.freeze(out);
 }
 // Bindings are resolved from authored event markers. A marker without a registered
 // handler stays an explicit annotation; it is never executed by name.
 function resolveBindings(input){
  allowed(input,['timeline','registry','sceneId','sourceRevision','allowedFxPresets']);
  const timeline=input.timeline,registry=input.registry;
  if(!timeline||typeof timeline!=='object'||Array.isArray(timeline))fail('invalid timeline');
  if(!T)fail('FxSceneTimeline is required');
  T.sampleTimeline(timeline,0);
  finite(timeline.durationSeconds,'timeline duration');
  if(timeline.durationSeconds<=0)fail('invalid timeline duration');
  useRegistry(registry);
  const sceneId=id(input.sceneId,'scene ID');
  const sourceRevision=ref(input.sourceRevision,'source revision');
  const allowlist=input.allowedFxPresets===undefined?null:parsePresetAllowlist(input.allowedFxPresets);
  const byName=new Map(registry.events.map(event=>[event.name,event]));
  const bindings=[];
  for(const track of timeline.tracks)for(const clip of track.clips){
   if(clip.kind!=='event')continue;
   const entry=byName.get(clip.name)||null;
   let status='dispatchable',reason=null;
   if(!entry){status='annotation-only';reason='unregistered-event';}
   else if(allowlist&&entry.fxPresetRef!==undefined&&!allowlist.includes(entry.fxPresetRef)){status='denied';reason='fx-preset-not-allowed';}
   bindings.push(Object.freeze({
    eventId:'evt-'+hash32(sceneId+'|'+track.id+'|'+clip.id+'|'+clip.name).toString(16).padStart(8,'0'),
    sceneId,trackId:track.id,clipId:clip.id,eventName:clip.name,triggerTime:clip.start,sourceRevision,
    status,reason,
    action:entry?entry.action:null,
    fxPresetRef:entry&&entry.fxPresetRef!==undefined?entry.fxPresetRef:null,
    emitterInstanceId:entry&&entry.emitterInstanceId!==undefined?entry.emitterInstanceId:null,
    anchor:entry&&entry.anchor!==undefined?entry.anchor:null,
    oneShotPolicy:entry?entry.oneShotPolicy:null,
    seed:entry&&entry.seed!==undefined?entry.seed:null,
    sideEffects:entry?entry.sideEffects:EMPTY,
    permission:entry?entry.permission:null
   }));
  }
  if(bindings.length>LIMITS.bindings)fail('binding budget');
  return Object.freeze(bindings.sort(compareBindings));
 }

 function freezeDispatcher(doc){
  return Object.freeze({schemaVersion:SCHEMA_VERSION,sceneId:doc.sceneId,sourceRevision:doc.sourceRevision,
   loop:doc.loop,duration:doc.duration,cursor:doc.cursor,epoch:doc.epoch,primed:doc.primed,
   enabled:doc.enabled,cancelled:Object.freeze(doc.cancelled.slice()),fired:Object.freeze(doc.fired.slice()),
   sequence:doc.sequence,bindings:Object.freeze(doc.bindings.slice())});
 }
 function useDispatcher(dispatcher){
  object(dispatcher,'dispatcher');
  if(dispatcher.schemaVersion!==SCHEMA_VERSION)fail('unsupported dispatcher version');
  if(!Array.isArray(dispatcher.bindings))fail('invalid dispatcher bindings');
  return dispatcher;
 }
 function createDispatcher(input){
  allowed(input,['timeline','registry','sceneId','sourceRevision','loop','allowedFxPresets']);
  const bindings=resolveBindings({
   timeline:input.timeline,registry:input.registry,sceneId:input.sceneId,
   sourceRevision:input.sourceRevision,allowedFxPresets:input.allowedFxPresets
  });
  const loop=input.loop===undefined?false:bool(input.loop,'loop');
  return freezeDispatcher({sceneId:id(input.sceneId,'scene ID'),sourceRevision:ref(input.sourceRevision,'source revision'),
   loop,duration:input.timeline.durationSeconds,cursor:0,epoch:0,primed:false,enabled:true,
   cancelled:[],fired:[],sequence:0,bindings});
 }
 function atEpochBoundary(cursor,duration){
  if(cursor<=0)return false;
  return Math.abs(cursor-Math.round(cursor/duration)*duration)<=1e-9;
}

 // Absolute-time crossing policy, independent of any render cadence:
 // - the first forward step after create/seek includes the landing time: [t, now]
 // - later forward steps are half-open: (previous, now]
 // - a segment that begins at a loop boundary re-opens local time 0 for the new epoch
 // - events at exactly the timeline duration belong to the ending epoch
 // - seeking is silent and never clears one-shot or cancellation memory
 function dispatchTo(dispatcher,t){
  useDispatcher(dispatcher);
  finite(t,'dispatch time');
  if(t<0||t>LIMITS.seconds)fail('invalid dispatch time');
  if(t<dispatcher.cursor)fail('dispatchTo requires forward time; use seekTo for a backward seek');
  if(!dispatcher.loop&&t>dispatcher.duration)fail('dispatch time beyond timeline duration');
  const duration=dispatcher.duration;
  if(dispatcher.loop&&Math.floor(t/duration)>LIMITS.epochs)fail('epoch budget');
  const crossings=[];
  let raw=dispatcher.cursor;
  let include=!dispatcher.primed||atEpochBoundary(raw,duration);
  if(t===raw&&!dispatcher.primed){
   const epoch=Math.min(Math.floor(raw/duration),Math.max(0,Math.ceil(t/duration)-1));
   const local=raw-epoch*duration;
   for(const binding of dispatcher.bindings)if(binding.triggerTime===local){
    if(crossings.length>=LIMITS.eventsPerStep)fail('event budget');
    crossings.push({binding,epoch});
   }
  }
  while(raw<t){
   const epoch=Math.floor(raw/duration);
   const boundary=(epoch+1)*duration;
   const end=Math.min(t,boundary);
   const localFrom=raw-epoch*duration;
   const localTo=end-epoch*duration;
   for(const binding of dispatcher.bindings){
    const trigger=binding.triggerTime;
    if(trigger>localTo)continue;
    if(include?trigger<localFrom:trigger<=localFrom)continue;
    if(crossings.length>=LIMITS.eventsPerStep)fail('event budget');
    crossings.push({binding,epoch});
   }
   raw=end;
   include=raw===boundary;
  }

  const fired=new Set(dispatcher.fired);
  const cancelled=new Set(dispatcher.cancelled);
  let sequence=dispatcher.sequence;
  const receipts=[],annotations=[];
  const base=binding=>({eventId:binding.eventId,clipId:binding.clipId,trackId:binding.trackId,
   eventName:binding.eventName,sceneId:binding.sceneId,sourceRevision:binding.sourceRevision,
   triggerTime:binding.triggerTime,action:binding.action,fxPresetRef:binding.fxPresetRef,
   emitterInstanceId:binding.emitterInstanceId,anchor:binding.anchor,oneShotPolicy:binding.oneShotPolicy,
   seed:binding.seed,sideEffects:binding.sideEffects,permission:binding.permission});
  for(const {binding,epoch} of crossings){
   const key=binding.eventId+'@'+epoch;
   if(binding.status==='annotation-only'){
    annotations.push(Object.freeze({...base(binding),sequence:sequence++,epoch,status:'annotation-only',
     reason:binding.reason,dispatchTime:t}));
    continue;
   }
   let status='executed',reason=null;
   if(binding.status==='denied'){status='suppressed';reason=binding.reason;}
   else if(cancelled.has(binding.eventId)){status='suppressed';reason='cancelled';}
   else if(!dispatcher.enabled){status='suppressed';reason='disabled';}
   else if(binding.oneShotPolicy==='once-per-epoch'&&fired.has(key)){status='suppressed';reason='already-fired';}
   else if(binding.oneShotPolicy==='once-per-epoch')fired.add(key);
   receipts.push(Object.freeze({...base(binding),sequence:sequence++,epoch,status,reason,dispatchTime:t}));
  }
  const executed=receipts.filter(receipt=>receipt.status==='executed');
  const groups=new Map();
  for(const receipt of executed){
   if(receipt.action===null||receipt.fxPresetRef===null)continue;
   const target=(receipt.emitterInstanceId!==null?'emitter:'+receipt.emitterInstanceId:'preset:'+receipt.fxPresetRef)
    +'@'+receipt.triggerTime+'@'+receipt.epoch;
   if(!groups.has(target))groups.set(target,[]);
   groups.get(target).push(receipt);
  }
  const conflicts=[];
  for(const [target,entries] of groups){
   if(entries.length<2)continue;
   conflicts.push(Object.freeze({code:'duplicate-target',target,triggerTime:entries[0].triggerTime,
    epoch:entries[0].epoch,eventIds:Object.freeze(entries.map(entry=>entry.eventId))}));
  }
  conflicts.sort((a,b)=>a.triggerTime-b.triggerTime||a.epoch-b.epoch||(a.target<b.target?-1:a.target>b.target?1:0));
  return Object.freeze({
   state:freezeDispatcher({...dispatcher,cursor:t,epoch:Math.floor(t/duration),primed:true,
    fired:[...fired].sort(),sequence}),
   receipts:Object.freeze(receipts),
   annotations:Object.freeze(annotations),
   conflicts:Object.freeze(conflicts)
  });
}
 function seekTo(dispatcher,t){
  useDispatcher(dispatcher);
  finite(t,'seek time');
  if(t<0||t>LIMITS.seconds)fail('invalid seek time');
  if(!dispatcher.loop&&t>dispatcher.duration)fail('seek time beyond timeline duration');
  if(dispatcher.loop&&Math.floor(t/dispatcher.duration)>LIMITS.epochs)fail('epoch budget');
  return freezeDispatcher({...dispatcher,cursor:t,epoch:Math.floor(t/dispatcher.duration),primed:false});
 }
 function setEnabled(dispatcher,enabled){
  useDispatcher(dispatcher);
  return freezeDispatcher({...dispatcher,enabled:bool(enabled,'enabled')});
 }
 function cancelEvent(dispatcher,eventId){
  useDispatcher(dispatcher);
  id(eventId,'event ID');
  if(!dispatcher.bindings.some(binding=>binding.eventId===eventId))fail('unknown event ID '+eventId);
  if(dispatcher.cancelled.includes(eventId))return dispatcher;
  return freezeDispatcher({...dispatcher,cancelled:dispatcher.cancelled.concat([eventId]).sort()});
 }

 return {LIMITS,ACTION_KINDS,ONE_SHOT_POLICIES,PERMISSIONS,BINDING_STATUSES,RECEIPT_STATUSES,
  createRegistry,registerEvent,updateEvent,renameEvent,removeEvent,
  serializeRegistry,deserializeRegistry,resolveBindings,
  createDispatcher,dispatchTo,seekTo,setEnabled,cancelEvent};
});
