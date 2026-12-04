// FX-SCENE-COMPOSER-01 slice C: animator-friendly context controls as pure data.
// Bounded undo/redo history over scene documents, deterministic clip copy/paste/duplicate,
// a DOM-free keyboard shortcut map, clip card view-models and editor-only QA overlay state.
// Nothing here adds a DOM listener, reads a clock or changes an existing effect, editor or export.
(function(root,make){
 'use strict';
 const api=Object.freeze(make(
  root.FxScene||(typeof require==='function'?require('./scene-core.js'):null),
  root.FxSceneTimeline||(typeof require==='function'?require('./scene-timeline.js'):null)
 ));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSceneControls=api;
})(globalThis,function(S,T){
 'use strict';
 const LIMITS=Object.freeze({history:100,historyMax:1000,clipboard:256,cards:1024,keyLength:32,text:256});
 const SCHEMA_VERSION=1;
 const DOCUMENT_KINDS=Object.freeze(['context','timeline']);
 const CONTEXT_COMMAND_KINDS=Object.freeze(['add-layer','update-layer','remove-layer','reorder-layers']);
 const TIMELINE_COMMAND_KINDS=Object.freeze(['add-clip','update-clip','remove-clip','paste-clips','duplicate-clips']);
 const COMMAND_KEYS=Object.freeze({
  'add-layer':Object.freeze(['kind','layer']),
  'update-layer':Object.freeze(['kind','layerId','patch']),
  'remove-layer':Object.freeze(['kind','layerId']),
  'reorder-layers':Object.freeze(['kind','layerIds']),
  'add-clip':Object.freeze(['kind','trackId','clip']),
  'update-clip':Object.freeze(['kind','clipId','patch']),
  'remove-clip':Object.freeze(['kind','clipId']),
  'paste-clips':Object.freeze(['kind','clipboard','trackId','at','offsetSeconds']),
  'duplicate-clips':Object.freeze(['kind','clipIds','trackId','offsetSeconds'])
 });
 const OVERLAYS=Object.freeze(['onionSkin','contactSheet','alphaCheckerboard','layerBounds','anchorDiagnostics','clipSeamWarnings']);
 const OVERLAY_MODES=Object.freeze(['editor','export']);
 const PLATFORMS=Object.freeze(['other','mac']);
 const ANCHOR_TYPES=Object.freeze(['bone','slot','attachment']);
 const SHORTCUT_ACTIONS=Object.freeze({
  undo:Object.freeze({id:'undo',label:'Undo'}),
  redo:Object.freeze({id:'redo',label:'Redo'}),
  'copy-clips':Object.freeze({id:'copy-clips',label:'Copy clips'}),
  'paste-clips':Object.freeze({id:'paste-clips',label:'Paste clips'}),
  'duplicate-clips':Object.freeze({id:'duplicate-clips',label:'Duplicate clips'}),
  'select-all-clips':Object.freeze({id:'select-all-clips',label:'Select all clips'}),
  'delete-selection':Object.freeze({id:'delete-selection',label:'Delete selection'}),
  'toggle-playback':Object.freeze({id:'toggle-playback',label:'Toggle playback'}),
  'clear-selection':Object.freeze({id:'clear-selection',label:'Clear selection'})
 });
 // Pure chord -> action table. 'mod' is the platform primary modifier (Ctrl elsewhere,
 // Command on macOS); no entry is ever bound by a DOM listener in this module.
 const KEYMAP=Object.freeze({
  'mod+z':'undo',
  'mod+shift+z':'redo',
  'mod+y':'redo',
  'mod+c':'copy-clips',
  'mod+v':'paste-clips',
  'mod+d':'duplicate-clips',
  'mod+a':'select-all-clips',
  'delete':'delete-selection',
  'backspace':'delete-selection',
  'space':'toggle-playback',
  'escape':'clear-selection'
 });
 const KEY_ALIASES=Object.freeze({esc:'escape',del:'delete',return:'enter',spacebar:'space',' ':'space',arrowup:'up',arrowdown:'down',arrowleft:'left',arrowright:'right'});
 const TIMED_KINDS=Object.freeze(['spritesheet','fx-instance','spine-instance']);
 const EMPTY=Object.freeze([]);
 const fail=m=>{throw Error('FX-SCENE-CONTROLS: '+m);};
 const object=(v,k)=>{if(!v||typeof v!=='object'||Array.isArray(v))fail('invalid '+k);return v;};
 const allowed=(o,keys)=>{object(o,'object');for(const k of Object.keys(o))if(!keys.includes(k))fail('unexpected field '+k);};
 const int=(v,min,max,k)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail('invalid '+k);return v;};
 const finite=(v,k)=>{if(typeof v!=='number'||!Number.isFinite(v))fail('invalid '+k);return v;};
 const num=(v,min,max,k)=>{finite(v,k);if(v<min||v>max)fail('invalid '+k);return v;};
 const bool=(v,k)=>{if(typeof v!=='boolean')fail('invalid '+k);return v;};
 const oneOf=(v,list,k)=>{if(!list.includes(v))fail('invalid '+k);return v;};
 const id=(v,k)=>{if(typeof v!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(v))fail('invalid '+k);return v;};
 const text=(v,k)=>{if(typeof v!=='string'||!v.trim()||v.length>LIMITS.text||/[\u0000-\u001f]/.test(v))fail('invalid '+k);return v;};
 const hash32=s=>{let h=0x811c9dc5;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0;}return h>>>0;};
 const refField=kind=>kind==='background'?'assetRef':kind==='spritesheet'?'clipRef':kind==='event'?'name':kind==='fx-instance'?'fxRef':'spineRef';
 const timed=kind=>TIMED_KINDS.includes(kind);
 const compareEntries=(a,b)=>(a.trackId<b.trackId?-1:a.trackId>b.trackId?1:0)||a.clip.start-b.clip.start||(a.clip.id<b.clip.id?-1:a.clip.id>b.clip.id?1:0);

 // --- scene documents -----------------------------------------------------------------
 function documentKindOf(document){
  object(document,'document');
  if(document.schemaVersion!==SCHEMA_VERSION)fail('unsupported document version');
  const context=Array.isArray(document.layers),timeline=Array.isArray(document.tracks);
  if(context&&timeline)fail('ambiguous document; pass kind');
  if(context)return 'context';
  if(timeline)return 'timeline';
  return fail('unknown scene document');
 }
 // A history snapshot is only trustworthy when the document cannot change underneath it.
 function readDocument(document,kind){
  object(document,'document');
  if(document.schemaVersion!==SCHEMA_VERSION)fail('unsupported document version');
  if(!Object.isFrozen(document))fail('document must be frozen');
  if(kind==='context'){
   if(!Array.isArray(document.layers))fail('invalid context document');
  }else if(!Array.isArray(document.tracks)||typeof document.durationSeconds!=='number'){
   fail('invalid timeline document');
  }
  return document;
 }
 function useTimeline(timeline){
  object(timeline,'timeline');
  if(timeline.schemaVersion!==SCHEMA_VERSION)fail('unsupported timeline version');
  if(!Array.isArray(timeline.tracks))fail('invalid timeline tracks');
  return timeline;
 }
 function locateClip(timeline,clipId){
  for(let trackIndex=0;trackIndex<timeline.tracks.length;trackIndex++){
   const track=timeline.tracks[trackIndex];
   const clipIndex=track.clips.findIndex(clip=>clip.id===clipId);
   if(clipIndex>=0)return {trackIndex,track,clipIndex,clip:track.clips[clipIndex]};
  }
  return fail('unknown clip ID '+clipId);
 }

 // --- bounded undo/redo history -------------------------------------------------------
 function freezeEntry(entry){
  return Object.freeze({sequence:entry.sequence,label:entry.label,command:entry.command,document:entry.document});
 }
 function freezeHistory(doc){
  return Object.freeze({
   schemaVersion:SCHEMA_VERSION,documentKind:doc.documentKind,limit:doc.limit,sequence:doc.sequence,
   document:doc.document,past:Object.freeze(doc.past.slice()),future:Object.freeze(doc.future.slice())
  });
 }
 function useHistory(history){
  object(history,'history');
  if(history.schemaVersion!==SCHEMA_VERSION)fail('unsupported history version');
  oneOf(history.documentKind,DOCUMENT_KINDS,'history document kind');
  int(history.limit,1,LIMITS.historyMax,'history limit');
  if(!Array.isArray(history.past)||!Array.isArray(history.future))fail('invalid history entries');
  if(history.past.length>history.limit)fail('history exceeds its limit');
  return history;
 }
 function createHistory(document,options){
  if(options===undefined)options={};
  allowed(options,['kind','limit']);
  const kind=options.kind===undefined?documentKindOf(document):oneOf(options.kind,DOCUMENT_KINDS,'document kind');
  readDocument(document,kind);
  const limit=options.limit===undefined?LIMITS.history:int(options.limit,1,LIMITS.historyMax,'history limit');
  return freezeHistory({documentKind:kind,limit,sequence:0,document,past:[],future:[]});
 }
 function applyCommand(documentKind,document,command){
  if(!S||!T)fail('FxScene and FxSceneTimeline are required');
  object(command,'command');
  if(typeof command.kind!=='string')fail('invalid command kind');
  const commandKind=command.kind;
  const table=documentKind==='context'?CONTEXT_COMMAND_KINDS:TIMELINE_COMMAND_KINDS;
  if(!table.includes(commandKind))fail('invalid command kind '+commandKind+' for '+documentKind+' history');
  allowed(command,COMMAND_KEYS[commandKind]);
  switch(commandKind){
   case 'add-layer':return S.addLayer(document,command.layer);
   case 'update-layer':return S.updateLayer(document,command.layerId,command.patch);
   case 'remove-layer':return S.removeLayer(document,command.layerId);
   case 'reorder-layers':return S.reorderLayers(document,command.layerIds);
   case 'add-clip':return T.addClip(document,command.trackId,command.clip);
   case 'update-clip':return T.updateClip(document,command.clipId,command.patch);
   case 'remove-clip':return T.removeClip(document,command.clipId);
   case 'paste-clips':return pasteClips(document,command.clipboard,{
    trackId:command.trackId,at:command.at,offsetSeconds:command.offsetSeconds
   });
   case 'duplicate-clips':return duplicateClips(document,command.clipIds,{
    trackId:command.trackId,offsetSeconds:command.offsetSeconds
   });
  }
  return fail('unsupported command');
 }
 // Labels are computed only after the command has applied successfully, so they can
 // trust the same fields the typed operation just validated.
 function commandLabel(command){
  switch(command.kind){
   case 'add-layer':return 'add layer '+command.layer.id;
   case 'update-layer':return 'update layer '+command.layerId;
   case 'remove-layer':return 'remove layer '+command.layerId;
   case 'reorder-layers':return 'reorder '+command.layerIds.length+' layers';
   case 'add-clip':return 'add clip '+command.clip.id;
   case 'update-clip':return 'update clip '+command.clipId;
   case 'remove-clip':return 'remove clip '+command.clipId;
   case 'paste-clips':return 'paste '+command.clipboard.clips.length+' clips';
   case 'duplicate-clips':return 'duplicate '+command.clipIds.length+' clips';
   default:return 'edit';
  }
 }
 // The command is applied to a local value first. Any typed failure escapes before a new
 // history exists, so the caller's history and its redo stack are never partially updated.
 function execute(history,command){
  useHistory(history);
  const next=applyCommand(history.documentKind,history.document,command);
  const entry=freezeEntry({sequence:history.sequence,label:commandLabel(command),command:Object.freeze({...command}),document:history.document});
  let past=history.past.concat([entry]);
  if(past.length>history.limit)past=past.slice(past.length-history.limit);
  return freezeHistory({documentKind:history.documentKind,limit:history.limit,sequence:history.sequence+1,
   document:next,past,future:[]});
 }
 function undo(history){
  useHistory(history);
  if(history.past.length===0)fail('nothing to undo');
  const entry=history.past[history.past.length-1];
  const futureEntry=freezeEntry({sequence:entry.sequence,label:entry.label,command:entry.command,document:history.document});
  return freezeHistory({documentKind:history.documentKind,limit:history.limit,sequence:history.sequence,
   document:entry.document,past:history.past.slice(0,-1),future:history.future.concat([futureEntry])});
 }
 function redo(history){
  useHistory(history);
  if(history.future.length===0)fail('nothing to redo');
  const entry=history.future[history.future.length-1];
  const pastEntry=freezeEntry({sequence:entry.sequence,label:entry.label,command:entry.command,document:history.document});
  return freezeHistory({documentKind:history.documentKind,limit:history.limit,sequence:history.sequence,
   document:entry.document,past:history.past.concat([pastEntry]),future:history.future.slice(0,-1)});
 }
 function historySummary(history){
  useHistory(history);
  const lastPast=history.past.length?history.past[history.past.length-1]:null;
  const lastFuture=history.future.length?history.future[history.future.length-1]:null;
  return Object.freeze({
   documentKind:history.documentKind,canUndo:history.past.length>0,canRedo:history.future.length>0,
   undoLabel:lastPast?lastPast.label:null,redoLabel:lastFuture?lastFuture.label:null,
   undoDepth:history.past.length,redoDepth:history.future.length,sequence:history.sequence
  });
 }

 // --- clip clipboard ------------------------------------------------------------------
 function clipDocument(clip){
  const out={id:clip.id,kind:clip.kind,start:clip.start,end:clip.end,endBehavior:clip.endBehavior};
  if(timed(clip.kind)){out.offset=clip.offset;out.speed=clip.speed;out.loop=clip.loop;}
  out[refField(clip.kind)]=clip[refField(clip.kind)];
  if(clip.nextClipId!==undefined)out.nextClipId=clip.nextClipId;
  return out;
 }
 function readClipIds(input){
  if(!Array.isArray(input)||input.length===0||input.length>LIMITS.clipboard)fail('invalid clip IDs');
  const out=[],seen=new Set();
  for(const value of input){
   const clipId=id(value,'clip ID');
   if(seen.has(clipId))fail('duplicate clip ID '+clipId);
   seen.add(clipId);
   out.push(clipId);
  }
  return out;
 }
 // Copy is a canonical, deterministic board: sorted by track then start then clip ID.
 function copyClips(timeline,clipIds){
  useTimeline(timeline);
  const ids=readClipIds(clipIds);
  const timelineId=id(timeline.timelineId,'timeline ID');
  const entries=[];
  for(const clipId of ids){
   const location=locateClip(timeline,clipId);
   entries.push(Object.freeze({trackId:location.track.id,clip:Object.freeze(clipDocument(location.clip))}));
  }
  entries.sort(compareEntries);
  return Object.freeze({schemaVersion:SCHEMA_VERSION,format:'scene-clip-board',timelineId,
   sourceRevision:timeline.revision,clips:Object.freeze(entries)});
 }
 function useClipboard(clipboard){
  object(clipboard,'clipboard');
  if(clipboard.schemaVersion!==SCHEMA_VERSION)fail('unsupported clipboard version');
  if(clipboard.format!=='scene-clip-board')fail('invalid clipboard format');
  if(!Array.isArray(clipboard.clips)||clipboard.clips.length===0||clipboard.clips.length>LIMITS.clipboard)fail('invalid clipboard clips');
  const seen=new Set();
  for(const entry of clipboard.clips){
   allowed(entry,['trackId','clip']);
   if(!Object.hasOwn(entry,'trackId')||!Object.hasOwn(entry,'clip'))fail('missing clipboard fields');
   id(entry.trackId,'clipboard track ID');
   object(entry.clip,'clipboard clip');
   const clipId=id(entry.clip.id,'clipboard clip ID');
   if(seen.has(clipId))fail('duplicate clipboard clip ID '+clipId);
   seen.add(clipId);
   oneOf(entry.clip.kind,T.CLIP_KINDS,'clipboard clip kind');
   const start=num(entry.clip.start,0,T.LIMITS.seconds,'clipboard clip start');
   const end=num(entry.clip.end,0,T.LIMITS.seconds,'clipboard clip end');
   if(end<start)fail('clipboard clip end before start');
  }
  return clipboard;
 }
 // Deterministic suffix search: 'fire' -> 'fire-copy' -> 'fire-copy-2'. The result depends
 // only on the IDs already used, never on time, randomness or insertion history.
 function uniqueClipId(used,base){
  if(!used.has(base))return base;
  for(let n=1;n<=9999;n++){
   const suffix=n===1?'-copy':'-copy-'+n;
   const stem=base.slice(0,80-suffix.length);
   const candidate=stem+suffix;
   if(!used.has(candidate))return candidate;
  }
  return fail('clip ID space exhausted for '+base);
 }
 // All IDs and shifted times are planned before the first addClip, and every addClip works
 // on a local immutable value: a failure returns nothing and the caller keeps its timeline.
 function pasteEntries(timeline,entries,options){
  const trackId=options.trackId===null?null:options.trackId;
  const deltaFor=options.deltaFor;
  const byTrack=new Map(timeline.tracks.map(track=>[track.id,track]));
  if(trackId!==null&&!byTrack.has(trackId))fail('unknown track ID '+trackId);
  const used=new Set();
  for(const track of timeline.tracks)for(const clip of track.clips)used.add(clip.id);
  const planned=[];
  for(const entry of entries){
   const targetId=trackId===null?entry.trackId:trackId;
   const track=byTrack.get(targetId);
   if(!track)fail('unknown track ID '+targetId);
   if(entry.clip.kind!==track.kind)fail('clip kind does not match track kind');
   const delta=deltaFor(entry);
   finite(delta,'paste offset');
   const start=entry.clip.start+delta,end=entry.clip.end+delta;
   if(start<0)fail('paste offset moves clip before zero');
   if(!Number.isFinite(start)||!Number.isFinite(end))fail('invalid pasted clip time');
   const newId=uniqueClipId(used,entry.clip.id);
   used.add(newId);
   planned.push({trackId:targetId,clip:{...entry.clip,id:newId,start,end}});
  }
  const idMap=new Map();
  for(let index=0;index<entries.length;index++)idMap.set(entries[index].clip.id,planned[index].clip.id);
  for(const item of planned){
   if(item.clip.nextClipId!==undefined&&idMap.has(item.clip.nextClipId))item.clip.nextClipId=idMap.get(item.clip.nextClipId);
  }
  // Connections are applied after every pasted clip exists: addClip validates nextClipId
  // against the current track, so a target pasted later would otherwise look unknown.
  let next=timeline;
  const pendingConnections=[];
  for(const item of planned){
   const nextClipId=item.clip.nextClipId;
   if(nextClipId!==undefined)delete item.clip.nextClipId;
   next=T.addClip(next,item.trackId,item.clip);
   if(nextClipId!==undefined)pendingConnections.push({clipId:item.clip.id,nextClipId});
  }
  for(const pending of pendingConnections)next=T.updateClip(next,pending.clipId,{nextClipId:pending.nextClipId});
  return next;
 }
 function pasteClips(timeline,clipboard,options){
  useTimeline(timeline);
  useClipboard(clipboard);
  if(options===undefined)options={};
  allowed(options,['trackId','at','offsetSeconds']);
  const trackId=options.trackId===undefined?null:id(options.trackId,'target track ID');
  const at=options.at===undefined?null:num(options.at,0,T.LIMITS.seconds,'paste time');
  const offsetSeconds=options.offsetSeconds===undefined?null:num(options.offsetSeconds,0,T.LIMITS.seconds,'paste offset');
  if(at!==null&&offsetSeconds!==null)fail('at and offsetSeconds are mutually exclusive');
  let delta=0;
  if(at!==null){
   let first=Infinity;
   for(const entry of clipboard.clips)if(entry.clip.start<first)first=entry.clip.start;
   delta=at-first;
  }else if(offsetSeconds!==null)delta=offsetSeconds;
  return pasteEntries(timeline,clipboard.clips,{trackId,deltaFor:()=>delta});
 }
 // Duplicate pastes each clip right after itself by default (event markers stay at their
 // own time); an explicit offsetSeconds shifts every copy by the same amount instead.
 function duplicateClips(timeline,clipIds,options){
  useTimeline(timeline);
  if(options===undefined)options={};
  allowed(options,['trackId','offsetSeconds']);
  const trackId=options.trackId===undefined?null:id(options.trackId,'target track ID');
  const offsetSeconds=options.offsetSeconds===undefined?null:num(options.offsetSeconds,0,T.LIMITS.seconds,'duplicate offset');
  const ids=readClipIds(clipIds);
  const entries=[];
  for(const clipId of ids){
   const location=locateClip(timeline,clipId);
   entries.push(Object.freeze({trackId:location.track.id,clip:Object.freeze(clipDocument(location.clip))}));
  }
  entries.sort(compareEntries);
  return pasteEntries(timeline,entries,{trackId,
   deltaFor:entry=>offsetSeconds!==null?offsetSeconds:(entry.clip.kind==='event'?0:entry.clip.end-entry.clip.start)});
 }

 // --- pure keyboard map ---------------------------------------------------------------
 function normalizeKey(key){
  if(typeof key!=='string'||!key||key.length>LIMITS.keyLength||/[\u0000-\u001f]/.test(key))fail('invalid key');
  const lower=key.toLowerCase();
  return Object.hasOwn(KEY_ALIASES,lower)?KEY_ALIASES[lower]:lower;
 }
 function readShortcut(input){
  object(input,'shortcut');
  allowed(input,['key','ctrlKey','metaKey','shiftKey','altKey','editable']);
  return {
   key:normalizeKey(input.key),
   ctrlKey:input.ctrlKey===undefined?false:bool(input.ctrlKey,'ctrlKey'),
   metaKey:input.metaKey===undefined?false:bool(input.metaKey,'metaKey'),
   shiftKey:input.shiftKey===undefined?false:bool(input.shiftKey,'shiftKey'),
   altKey:input.altKey===undefined?false:bool(input.altKey,'altKey'),
   editable:input.editable===undefined?false:bool(input.editable,'editable')
  };
 }
 // Accepts a plain descriptor, never a DOM node. Editable fields (numeric inputs, curve
 // editors, text) always resolve to null so scene hotkeys cannot steal their keystrokes.
 function resolveShortcut(input,options){
  if(options===undefined)options={};
  allowed(options,['platform']);
  const event=readShortcut(input);
  if(event.editable)return null;
  const platform=options.platform===undefined?'other':oneOf(options.platform,PLATFORMS,'platform');
  const parts=[];
  const primary=platform==='mac'?event.metaKey:event.ctrlKey;
  const secondary=platform==='mac'?event.ctrlKey:event.metaKey;
  if(primary)parts.push('mod');
  if(secondary)parts.push(platform==='mac'?'ctrl':'meta');
  if(event.altKey)parts.push('alt');
  if(event.shiftKey)parts.push('shift');
  parts.push(event.key);
  const chord=parts.join('+');
  if(!Object.hasOwn(KEYMAP,chord))return null;
  return SHORTCUT_ACTIONS[KEYMAP[chord]];
 }

 // --- clip card view-model ------------------------------------------------------------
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
 function defaultTitle(clip){
  return clip.kind==='event'?clip.name:clip[refField(clip.kind)];
 }
 function clipCard(timeline,clipId,options){
  useTimeline(timeline);
  id(clipId,'clip ID');
  if(options===undefined)options={};
  allowed(options,['title','enabled','anchor','provenance','tContext']);
  const location=locateClip(timeline,clipId);
  const track=location.track,clip=location.clip;
  const title=options.title===undefined?defaultTitle(clip):text(options.title,'card title');
  const enabled=options.enabled===undefined?true:bool(options.enabled,'card enabled');
  const tContext=options.tContext===undefined?null:num(options.tContext,0,timeline.durationSeconds,'card tContext');
  const active=tContext===null?null:(clip.kind==='event'?tContext===clip.start:(tContext>=clip.start&&tContext<clip.end));
  const anchor=options.anchor===undefined?null:parseAnchor(options.anchor);
  const provenance=options.provenance===undefined?null:text(options.provenance,'card provenance');
  return Object.freeze({
   cardId:'card-'+hash32(timeline.timelineId+'|'+track.id+'|'+clip.id).toString(16).padStart(8,'0'),
   timelineId:timeline.timelineId,trackId:track.id,trackKind:track.kind,
   clipId:clip.id,kind:clip.kind,title,sourceRef:clip[refField(clip.kind)],
   start:clip.start,end:clip.end,duration:clip.end-clip.start,
   endBehavior:clip.endBehavior,loop:clip.loop===true,
   enabled,active,anchor,provenance
  });
 }
 function clipCards(timeline,options){
  useTimeline(timeline);
  if(options===undefined)options={};
  allowed(options,['tContext']);
  const out=[];
  for(const track of timeline.tracks)for(const clip of track.clips)out.push(clipCard(timeline,clip.id,options));
  if(out.length>LIMITS.cards)fail('card budget');
  return Object.freeze(out);
 }

 // --- clip seam / loop diagnostics ----------------------------------------------------
 function clipSeamWarnings(timeline){
  useTimeline(timeline);
  const out=[];
  for(const track of timeline.tracks){
   const clips=track.clips;
   for(let index=0;index<clips.length;index++){
    const clip=clips[index];
    const looping=clip.loop||clip.endBehavior==='loop';
    if(looping){
     const span=(clip.end-clip.start)*(clip.speed===undefined?1:clip.speed);
     const frames=span*timeline.fps;
     if(Math.abs(frames-Math.round(frames))>1e-9)
      out.push(Object.freeze({code:'loop-seam-not-frame-aligned',trackId:track.id,clipId:clip.id,spanFrames:frames}));
    }
    const next=clips[index+1];
    if(!next||clip.kind==='event'||next.start!==clip.end)continue;
    if(clip.endBehavior==='loop')
     out.push(Object.freeze({code:'seam-loop-double-play',trackId:track.id,clipId:clip.id,nextClipId:next.id}));
    if(clip.endBehavior==='follow-connection'&&clip.nextClipId!==next.id)
     out.push(Object.freeze({code:'seam-unconnected-neighbor',trackId:track.id,clipId:clip.id,nextClipId:next.id}));
   }
  }
  out.sort((a,b)=>(a.trackId<b.trackId?-1:a.trackId>b.trackId?1:0)||(a.clipId<b.clipId?-1:a.clipId>b.clipId?1:0)||(a.code<b.code?-1:a.code>b.code?1:0));
  return Object.freeze(out);
 }

 // --- editor-only QA overlay state ----------------------------------------------------
 function defaultToggles(){
  const toggles={};
  for(const name of OVERLAYS)toggles[name]=false;
  return Object.freeze(toggles);
 }
 function freezeOverlayState(doc){
  return Object.freeze({schemaVersion:SCHEMA_VERSION,revision:doc.revision,toggles:doc.toggles});
 }
 function useOverlayState(state){
  object(state,'overlay state');
  if(state.schemaVersion!==SCHEMA_VERSION)fail('unsupported overlay state version');
  object(state.toggles,'overlay toggles');
  for(const name of OVERLAYS)if(typeof state.toggles[name]!=='boolean')fail('invalid overlay toggle '+name);
  return state;
 }
 function createOverlayState(input){
  if(input===undefined)input={};
  allowed(input,['enabled']);
  const toggles={...defaultToggles()};
  if(input.enabled!==undefined){
   if(!Array.isArray(input.enabled))fail('invalid enabled overlays');
   for(const name of input.enabled){
    oneOf(name,OVERLAYS,'overlay');
    if(toggles[name])fail('duplicate overlay '+name);
    toggles[name]=true;
   }
  }
  return freezeOverlayState({revision:0,toggles:Object.freeze(toggles)});
 }
 function setOverlay(state,name,enabled){
  useOverlayState(state);
  oneOf(name,OVERLAYS,'overlay');
  bool(enabled,'overlay enabled');
  if(state.toggles[name]===enabled)return state;
  return freezeOverlayState({revision:state.revision+1,toggles:Object.freeze({...state.toggles,[name]:enabled})});
 }
 function overlayEnabled(state,name){
  useOverlayState(state);
  oneOf(name,OVERLAYS,'overlay');
  return state.toggles[name];
 }
 function activeOverlays(state){
  useOverlayState(state);
  return Object.freeze(OVERLAYS.filter(name=>state.toggles[name]));
 }
 // QA overlays are editor-only: render/export consumers get an empty list even when an
 // editor toggle is on, so a checkerboard or bounds marker can never leak into a bake.
 function overlaysForMode(state,mode){
  useOverlayState(state);
  oneOf(mode,OVERLAY_MODES,'overlay mode');
  return mode==='export'?EMPTY:activeOverlays(state);
 }
 function resetOverlays(state){
  useOverlayState(state);
  return freezeOverlayState({revision:state.revision+1,toggles:defaultToggles()});
 }

 return {LIMITS,DOCUMENT_KINDS,CONTEXT_COMMAND_KINDS,TIMELINE_COMMAND_KINDS,OVERLAYS,OVERLAY_MODES,KEYMAP,SHORTCUT_ACTIONS,
  createHistory,execute,undo,redo,historySummary,
  copyClips,pasteClips,duplicateClips,
  resolveShortcut,clipCard,clipCards,clipSeamWarnings,
  createOverlayState,setOverlay,overlayEnabled,activeOverlays,overlaysForMode,resetOverlays};
});
