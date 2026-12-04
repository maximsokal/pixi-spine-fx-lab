// FX-SHEET-ASSET-01 slice C: reusable sheet clip metadata and shared-clock sampling.
(function(root,make){
 'use strict';const api=Object.freeze(make());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxClip=api;
})(globalThis,function(){
 'use strict';
 const LIMITS=Object.freeze({frames:3600,fps:120,tags:16,events:256,eventSteps:100000,seconds:1e6});
 const DIRECTIONS=Object.freeze(['forward','reverse','pingpong']);
 // Provenance markers: a sheet clip swaps sheet frames on the shared FX clock; it is neither
 // Spine skeletal animation nor procedural FX. Clips carry no bone/slot/anchor transform.
 const SOURCE_KINDS=Object.freeze({
  'sheet-clip':Object.freeze({kind:'sheet-clip',label:'Sheet clip',animatedBy:'frame-swap',clock:'shared-fx-clock'}),
  'spine-skeletal':Object.freeze({kind:'spine-skeletal',label:'Spine skeletal animation',animatedBy:'skeleton',clock:'spine-animation-clock'}),
  'procedural-fx':Object.freeze({kind:'procedural-fx',label:'Procedural FX',animatedBy:'procedural',clock:'shared-fx-clock'}),
 });
 const EPS_FRAMES=1e-9,EMPTY=Object.freeze([]);
 const fail=m=>{throw Error('FX-CLIP: '+m);};
 const object=(v,k)=>{if(!v||typeof v!=='object'||Array.isArray(v))fail('invalid '+k);return v;};
 const exact=(o,keys)=>{object(o,'object');if(Object.keys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k)))fail('unexpected fields');};
 const allowed=(o,keys)=>{object(o,'object');for(const k of Object.keys(o))if(!keys.includes(k))fail('unexpected field '+k);};
 const int=(v,min,max,k)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail('invalid '+k);return v;};
 const bool=(v,k)=>{if(typeof v!=='boolean')fail('invalid '+k);return v;};
 const id=(v,k)=>{if(typeof v!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(v))fail('invalid '+k);return v;};
 const text=(v,k)=>{if(typeof v!=='string'||!v.trim()||v.length>64||/[\u0000-\u001f]/.test(v))fail('invalid '+k);return v;};
 const direction=v=>{if(!DIRECTIONS.includes(v))fail('invalid direction');return v;};
 const time=v=>{if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>LIMITS.seconds)fail('invalid time');return v;};
 const mod=(n,m)=>((n%m)+m)%m;

 function resolveFrames(list,sourceFrameCount){
  if(!Array.isArray(list)||!list.length||list.length>LIMITS.frames)fail('invalid frames');
  const out=[],seen=new Set(),max=sourceFrameCount-1;
  const push=value=>{
   if(value<0||value>max)fail('frame out of range: '+value);
   if(seen.has(value))fail('duplicate frame '+value);
   seen.add(value);out.push(value);
  };
  for(const entry of list){
   if(typeof entry==='number')push(int(entry,0,max,'frame index'));
   else{
    exact(entry,['start','end']);
    const start=int(entry.start,0,max,'range start'),end=int(entry.end,start,max,'range end');
    for(let i=start;i<=end;i++)push(i);
   }
  }
  if(out.length>LIMITS.frames)fail('frame budget');
  return Object.freeze(out);
 }
 function resolveTags(list){
  if(!Array.isArray(list)||list.length>LIMITS.tags)fail('invalid tags');
  const seen=new Set();
  return Object.freeze(list.map((tag,index)=>{const value=id(tag,'tag '+index);if(seen.has(value))fail('duplicate tag');seen.add(value);return value;}));
 }
 function resolveEvents(list,frameCount){
  if(!Array.isArray(list)||list.length>LIMITS.events)fail('invalid events');
  const out=[],seen=new Set();
  for(const entry of list){
   exact(entry,['frame','name']);
   const frame=int(entry.frame,0,frameCount-1,'event frame'),name=text(entry.name,'event name'),key=frame+'\u0000'+name;
   if(seen.has(key))fail('duplicate event');
   seen.add(key);out.push({frame,name});
  }
  out.sort((a,b)=>a.frame-b.frame||(a.name<b.name?-1:a.name>b.name?1:0));
  return Object.freeze(out.map(event=>Object.freeze(event)));
 }

 function defineClip(input){
  allowed(input,['id','frames','fps','loop','sourceFrameCount','action','direction','tags','events']);
  const clipId=id(input.id,'clip ID'),fps=int(input.fps,1,LIMITS.fps,'fps'),loop=bool(input.loop,'loop');
  const sourceFrameCount=input.sourceFrameCount===undefined?LIMITS.frames:int(input.sourceFrameCount,1,LIMITS.frames,'source frame count');
  const frames=resolveFrames(input.frames,sourceFrameCount),frameCount=frames.length;
  const action=input.action===undefined?null:text(input.action,'action');
  const dir=input.direction===undefined?'forward':direction(input.direction);
  const tags=input.tags===undefined?EMPTY:resolveTags(input.tags);
  const events=input.events===undefined?EMPTY:resolveEvents(input.events,frameCount);
  return Object.freeze({schemaVersion:1,sourceKind:'sheet-clip',id:clipId,frames,frameCount,fps,frameDuration:1/fps,duration:frameCount/fps,loop,action,direction:dir,tags,events});
 }

 const isClip=v=>!!v&&typeof v==='object'&&v.sourceKind==='sheet-clip'&&Array.isArray(v.frames)&&v.frames.length>0&&Number.isSafeInteger(v.fps)&&v.fps>0;
 const useClip=clip=>{if(!isClip(clip))fail('invalid clip');return clip;};
 const options=input=>{
  if(input===undefined)return {direction:null,interpolate:false};
  allowed(input,['direction','interpolate']);
  return {direction:input.direction===undefined?null:direction(input.direction),interpolate:input.interpolate===undefined?false:bool(input.interpolate,'interpolate')};
 };
 // Canonical frame position: snap values within 1e-9 frame of an integer so exact
 // boundaries (t = N/fps) survive floating point, while any real fraction stays fractional.
 function framePosition(clip,t){
  time(t);
  const raw=t*clip.fps,snapped=Math.round(raw);
  return Math.abs(raw-snapped)<=EPS_FRAMES?snapped:raw;
 }
 // Integer phase -> sequence index. Loop: forward/reverse wrap over N; pingpong over 2N-2
 // (no duplicated endpoints). Non-loop: clamp to the last forward step; pingpong is a single
 // forward pass because its return leg lies beyond the authored duration.
 function indexAt(step,N,loop,dir){
  if(N===1)return 0;
  if(!loop)step=Math.min(Math.max(step,0),N-1);
  if(dir==='pingpong'){
   if(!loop)return step;
   const k=mod(step,2*N-2);
   return k<N?k:2*N-2-k;
  }
  const k=loop?mod(step,N):step;
  return dir==='reverse'?N-1-k:k;
 }
 function sampleClip(clip,t,input){
  useClip(clip);
  const opt=options(input),dir=opt.direction||clip.direction,N=clip.frames.length;
  const phase=framePosition(clip,t),step=Math.floor(phase),period=clip.loop?(dir==='pingpong'&&N>1?2*N-2:N):1;
  const base={phase,step,iteration:clip.loop?Math.floor(step/period):0,direction:dir,time:t};
  const indexA=indexAt(step,N,clip.loop,dir);
  if(!opt.interpolate)return Object.freeze({...base,mode:'discrete',index:indexA,frame:clip.frames[indexA]});
  const indexB=indexAt(step+1,N,clip.loop,dir);
  return Object.freeze({...base,mode:'interpolate',indexA,indexB,frameA:clip.frames[indexA],frameB:clip.frames[indexB],alpha:phase-step});
 }
 // Fires events whose sequence index is entered in the half-open interval (from, to].
 // Step order is time order; within one step events keep their sorted name order.
 function eventsBetween(clip,from,to,input){
  useClip(clip);
  const opt=options(input),dir=opt.direction||clip.direction,N=clip.frames.length;
  const fromStep=Math.floor(framePosition(clip,from)),toStep=Math.floor(framePosition(clip,to));
  if(toStep<fromStep)fail('event range must be ordered');
  if(toStep-fromStep>LIMITS.eventSteps)fail('event range too large');
  const out=[];
  for(let step=fromStep+1;step<=toStep;step++){
   const index=indexAt(step,N,clip.loop,dir);
   for(const event of clip.events)if(event.frame===index)out.push(Object.freeze({step,time:step/clip.fps,index,frame:clip.frames[index],name:event.name}));
  }
  return Object.freeze(out);
 }
 // Pure preview scrub state: pause freezes the stored seconds, resume continues from them.
 // advance() consumes a caller-supplied delta; no wall clock is ever read.
 function createClipPlayer(clip,input){
  useClip(clip);
  if(input===undefined)input={};
  allowed(input,['time','direction','playing']);
  let t=input.time===undefined?0:time(input.time),dir=input.direction===undefined?clip.direction:direction(input.direction),playing=input.playing===undefined?false:bool(input.playing,'playing');
  const state=()=>Object.freeze({time:t,direction:dir,playing});
  return Object.freeze({
   get state(){return state();},
   seek(value){t=time(value);return state();},
   play(next){if(next!==undefined)dir=direction(next);playing=true;return state();},
   pause(){playing=false;return state();},
   advance(seconds){if(typeof seconds!=='number'||!Number.isFinite(seconds)||seconds<0)fail('invalid advance');if(playing)t=time(t+seconds);return state();},
   sample(opts){return sampleClip(clip,t,{direction:dir,...opts});}
  });
 }
 function describeSourceKind(kind){
  if(typeof kind!=='string'||!Object.hasOwn(SOURCE_KINDS,kind))fail('unknown source kind');
  return SOURCE_KINDS[kind];
 }

 return {LIMITS,DIRECTIONS,SOURCE_KINDS,defineClip,sampleClip,eventsBetween,createClipPlayer,describeSourceKind};
});
