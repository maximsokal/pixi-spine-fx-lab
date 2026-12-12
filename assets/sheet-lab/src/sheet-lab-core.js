// FX-SHEET-LAB: document and session model over sheet intake, normalization, clips,
// palette variants and the turntable view. Pure data plus pixel views; the DOM editor
// is a separate module. No renderer, no wall clock and no mutable RNG.
(function(root,factory){
 'use strict';
 const api=Object.freeze(factory(
  root.FxSheet||(typeof require==='function'?require('../../template/src/sheet-core.js'):null),
  root.FxSheetNormalize||(typeof require==='function'?require('../../template/src/sheet-normalize.js'):null),
  root.FxClip||(typeof require==='function'?require('../../template/src/clip-core.js'):null),
  root.FxSheetRecolor||(typeof require==='function'?require('../../template/src/sheet-recolor.js'):null),
  root.FxSheetTurntable||(typeof require==='function'?require('../../template/src/sheet-turntable.js'):null)
 ));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSheetLab=api;
})(globalThis,function(S,N,C,R,T){
 'use strict';
 if(!S||!N||!C||!R||!T)throw Error('Sheet Lab requires FxSheet, FxSheetNormalize, FxClip, FxSheetRecolor and FxSheetTurntable');
 const VERSION=1,LAB_ID='fx.sheet.sheet-lab';
 const LIMITS=Object.freeze({width:4096,height:4096,frames:3600,fps:120,angle:75,cells:4096});
 const DOC_KEYS=Object.freeze(['schemaVersion','labId','assetId','clipId','rights','source','grid','metadata','cells','alphaMode','clips','recolor','turntable']);
 const SOURCE_KEYS=Object.freeze(['name','format','width','height','hasAlpha','colorSpace','fileSize','digest']);
 const META_KEYS=Object.freeze(['schemaVersion','width','height','columns','rows','frameCount','frameWidth','frameHeight','fps','loop','kind','gridConfidence','sources','warnings']);
 const RIGHTS=Object.freeze(['user-owned','licensed','unknown']);
 const ALPHA_MODES=Object.freeze(['straight','premultiplied','opaque']);
 const EMPTY=Object.freeze([]);
 const fail=m=>{throw Error('FX-SHEET-LAB: '+m);};
 const object=(v,k)=>{if(!v||typeof v!=='object'||Array.isArray(v))fail('invalid '+k);return v;};
 const allowed=(o,keys)=>{object(o,'object');for(const k of Object.keys(o))if(!keys.includes(k))fail('unexpected field '+k);};
 const int=(v,min,max,k)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail('invalid '+k);return v;};
 const num=(v,min,max,k)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)fail('invalid '+k);return v;};
 const bool=(v,k)=>{if(typeof v!=='boolean')fail('invalid '+k);return v;};
 const text=(v,k)=>{if(typeof v!=='string'||!v.length||v.length>128||/[\u0000-\u001f]/.test(v))fail('invalid '+k);return v;};
 const id=v=>{if(typeof v!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(v))fail('invalid ID');return v;};
 const hex=v=>{if(typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v))fail('invalid source digest');return v;};
 const rights=v=>{if(!RIGHTS.includes(v))fail('invalid rights');return v;};
 const fnv=s=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return (h>>>0).toString(16).padStart(8,'0');};
 const sortValue=value=>{
  if(Array.isArray(value))return value.map(sortValue);
  if(value&&typeof value==='object'&&!(value instanceof Uint8Array)){
   const out={};
   for(const key of Object.keys(value).sort())out[key]=sortValue(value[key]);
   return out;
  }
  return value;
 };
 const alphaOf=pixels=>{const alpha=new Uint8Array(pixels.length/4);for(let i=0;i<alpha.length;i++)alpha[i]=pixels[i*4+3];return alpha;};
 const pixelFrame=frame=>({width:frame.width,height:frame.height,pixels:frame.pixels,colorProfile:frame.colorProfile===undefined?null:frame.colorProfile});
 const hsv=(h,s,v)=>{
  const i=Math.floor(h*6),f=h*6-i,p=v*(1-s),q=v*(1-f*s),t=v*(1-(1-f)*s);
  const [r,g,b]=[[v,t,p],[q,v,p],[p,v,t],[p,q,v],[t,p,v],[v,p,q]][i%6];
  return [Math.round(r*255),Math.round(g*255),Math.round(b*255)];
 };

 function useSheet(sheet){
  object(sheet,'sheet');
  allowed(sheet,['name','bytes','file','pixels','digest']);
  const file=object(sheet.file,'sheet file');
  for(const key of ['format','width','height'])if(file[key]===undefined)fail('missing file '+key);
  if(!['png','webp','jpeg'].includes(file.format))fail('invalid file format');
  int(file.width,1,LIMITS.width,'file width');int(file.height,1,LIMITS.height,'file height');
  const pixels=sheet.pixels===null||sheet.pixels===undefined?null:sheet.pixels;
  if(pixels!==null&&(!(pixels instanceof Uint8Array||pixels instanceof Uint8ClampedArray)||pixels.length!==file.width*file.height*4))fail('sheet pixels must match file dimensions');
  const bytes=sheet.bytes===null||sheet.bytes===undefined?null:sheet.bytes;
  if(bytes!==null&&!(bytes instanceof Uint8Array))fail('sheet bytes must be encoded bytes');
  return Object.freeze({name:text(sheet.name===undefined?'sheet':sheet.name,'sheet name'),bytes,pixels,file:Object.freeze({...file}),digest:hex(sheet.digest)});
 }
 // File intake reuses the slice A parsers. PNG pixels decode in pure browser/Node code;
 // WebP and JPEG keep header metadata only because their pixel decoders are not part of
 // this slice, so grid detection for them needs a caller-supplied alpha plane.
 async function ingestSheet(input){
  allowed(input,['bytes','name']);
  if(!(input.bytes instanceof Uint8Array)||!input.bytes.length)fail('encoded bytes required');
  const file=S.parseSheetFile(input.bytes);
  const pixels=file.format==='png'?new Uint8Array((await S.decodePng(input.bytes)).pixels):null;
  return Object.freeze({name:text(input.name===undefined?'sheet':input.name,'sheet name'),bytes:new Uint8Array(input.bytes),file,pixels,digest:S.sha256Hex(input.bytes)});
 }
 // Deterministic synthetic sheet for the demo and tests: a coloured disc per cell with
 // transparent gutters, so grid detection has real band evidence to find.
 function syntheticSheet(input){
  if(input===undefined)input={};
  allowed(input,['columns','rows','cell','gap','margin']);
  const columns=input.columns===undefined?4:int(input.columns,1,64,'columns');
  const rows=input.rows===undefined?2:int(input.rows,1,64,'rows');
  const cell=input.cell===undefined?16:int(input.cell,1,256,'cell');
  const gap=input.gap===undefined?4:int(input.gap,0,64,'gap');
  const margin=input.margin===undefined?4:int(input.margin,0,64,'margin');
  const width=margin*2+columns*cell+(columns-1)*gap,height=margin*2+rows*cell+(rows-1)*gap;
  if(width>LIMITS.width||height>LIMITS.height)fail('synthetic sheet too large');
  const pixels=new Uint8Array(width*height*4),radius=cell/2;
  for(let row=0;row<rows;row++)for(let column=0;column<columns;column++){
   const index=row*columns+column,[r,g,b]=hsv(index/Math.max(1,columns*rows),0.85,1);
   for(let y=0;y<cell;y++)for(let x=0;x<cell;x++){
    const dx=x+0.5-cell/2,dy=y+0.5-cell/2;
    if(dx*dx+dy*dy>radius*radius)continue;
    const o=((margin+row*(cell+gap)+y)*width+(margin+column*(cell+gap)+x))*4;
    pixels[o]=r;pixels[o+1]=g;pixels[o+2]=b;pixels[o+3]=255;
   }
  }
  const file=Object.freeze({format:'png',width,height,hasAlpha:true,colorSpace:'unknown',fileSize:pixels.length});
  return Object.freeze({name:'demo-sheet',bytes:null,file,pixels,digest:S.sha256Hex(pixels)});
 }
 function fileOf(document){return Object.freeze({format:document.source.format,width:document.source.width,height:document.source.height});}
 function sourceOf(sheet){
  const file=sheet.file;
  return Object.freeze({name:sheet.name,format:file.format,width:file.width,height:file.height,
   hasAlpha:file.hasAlpha===undefined?true:!!file.hasAlpha,colorSpace:file.colorSpace===undefined?'unknown':String(file.colorSpace),
   fileSize:file.fileSize===undefined?0:int(file.fileSize,0,80*1048576,'file size'),digest:sheet.digest});
 }
 function cellsFor(metadata,grid){
  const cells=[];
  for(let index=0;index<metadata.frameCount;index++){
   const column=index%metadata.columns,row=Math.floor(index/metadata.columns);
   const cb=grid&&grid.columnBounds&&grid.columnBounds.length===metadata.columns?grid.columnBounds[column]:null;
   const rb=grid&&grid.rowBounds&&grid.rowBounds.length===metadata.rows?grid.rowBounds[row]:null;
   cells.push(Object.freeze({
    x:cb?cb.start:column*metadata.frameWidth,
    y:rb?rb.start:row*metadata.frameHeight,
    width:cb?cb.width:metadata.frameWidth,
    height:rb?rb.width:metadata.frameHeight}));
  }
  return Object.freeze(cells);
 }
 function freezeDocument(document){
  return Object.freeze({schemaVersion:VERSION,labId:LAB_ID,assetId:document.assetId,clipId:document.clipId,rights:document.rights,
   source:document.source,grid:document.grid,metadata:document.metadata,cells:document.cells,alphaMode:document.alphaMode,
   clips:document.clips,recolor:document.recolor,turntable:document.turntable});
 }
 function createDocument(input){
  if(input===undefined)input={};
  allowed(input,['sheet','columns','rows','frameWidth','frameHeight','frameCount','fps','loop','rights','assetId','clipId']);
  const sheet=useSheet(input.sheet);
  const metadataInput={file:sheet.file};
  for(const key of ['columns','rows','frameWidth','frameHeight','frameCount','fps','loop'])if(input[key]!==undefined)metadataInput[key]=input[key];
  const metadata=S.parseSheetMetadata(metadataInput);
  return freezeDocument({
   assetId:id(input.assetId===undefined?'sheet-asset':input.assetId),
   clipId:id(input.clipId===undefined?'sheet-clip':input.clipId),
   rights:rights(input.rights===undefined?'user-owned':input.rights),
   source:sourceOf(sheet),grid:null,metadata,cells:cellsFor(metadata,null),
   alphaMode:sheet.pixels?S.detectAlphaMode({width:sheet.file.width,height:sheet.file.height,pixels:sheet.pixels}):null,
   clips:EMPTY,recolor:null,turntable:Object.freeze({yaw:0,pitch:0})});
 }
 // The demo parameters bound to any sheet: synchronous demo() uses the synthetic pixels, the editor binds the same
 // parameters to the encoded PNG of those pixels so that the source identity is a real file identity.
 function demoFor(sheet){
  object(sheet,'demo sheet');
  return Object.freeze({sheet,document:createDocument({sheet,columns:4,rows:2,frameWidth:16,frameHeight:16,fps:12,loop:true})});
 }
 function demo(){return demoFor(syntheticSheet());}
 function useDocument(document){
  object(document,'document');
  if(document.schemaVersion!==VERSION)fail('unsupported document version');
  if(document.labId!==LAB_ID)fail('unsupported lab ID');
  for(const key of DOC_KEYS)if(!Object.hasOwn(document,key))fail('missing '+key);
  return document;
 }
 function usePixels(document,pixels){
  const width=document.source.width,height=document.source.height;
  if(!(pixels instanceof Uint8Array||pixels instanceof Uint8ClampedArray)||pixels.length!==width*height*4)fail('sheet pixels must match source dimensions');
  return pixels;
 }
 function rebuild(document,patch){return freezeDocument({...document,...patch});}

 // Grid evidence comes from alpha projections; manual columns/rows stay authoritative.
 function detectGrid(document,pixels){
  useDocument(document);
  const px=usePixels(document,pixels);
  const bounds=S.detectCellBounds({width:document.source.width,height:document.source.height,alpha:alphaOf(px)});
  const metadata=S.parseSheetMetadata({file:fileOf(document),grid:bounds,columns:bounds.columns,rows:bounds.rows,fps:document.metadata.fps,loop:document.metadata.loop});
  const alphaMode=S.detectAlphaMode({width:document.source.width,height:document.source.height,pixels:px});
  return rebuild(document,{grid:bounds,metadata,cells:cellsFor(metadata,bounds),alphaMode});
 }
 // Editing columns or rows re-derives frame size unless the caller pins it explicitly.
 function setMetadata(document,patch){
  useDocument(document);
  allowed(patch,['columns','rows','frameWidth','frameHeight','frameCount','fps','loop']);
  const current=document.metadata,input={file:fileOf(document),fps:patch.fps===undefined?current.fps:patch.fps,loop:patch.loop===undefined?current.loop:patch.loop};
  if(document.grid)input.grid=document.grid;
  if(patch.columns!==undefined||patch.rows!==undefined){
   input.columns=patch.columns===undefined?current.columns:patch.columns;
   input.rows=patch.rows===undefined?current.rows:patch.rows;
   for(const key of ['frameWidth','frameHeight','frameCount'])if(patch[key]!==undefined)input[key]=patch[key];
  }else{
   input.columns=current.columns;input.rows=current.rows;
   for(const key of ['frameWidth','frameHeight','frameCount'])if(patch[key]!==undefined)input[key]=patch[key];
  }
  const metadata=S.parseSheetMetadata(input);
  const clips=document.clips.map(clip=>C.defineClip({id:clip.id,frames:clip.frames,fps:clip.fps,loop:clip.loop,action:clip.action===null?undefined:clip.action,
   direction:clip.direction,tags:clip.tags,events:clip.events,sourceFrameCount:metadata.frameCount}));
  return rebuild(document,{metadata,cells:cellsFor(metadata,document.grid),clips:Object.freeze(clips)});
 }
 function setIdentity(document,input){
  useDocument(document);
  allowed(input,['assetId','clipId','rights']);
  return rebuild(document,{
   assetId:input.assetId===undefined?document.assetId:id(input.assetId),
   clipId:input.clipId===undefined?document.clipId:id(input.clipId),
   rights:input.rights===undefined?document.rights:rights(input.rights)});
 }
 function addClip(document,input){
  useDocument(document);
  allowed(input,['id','frames','fps','loop','direction','tags','action','events']);
  const clip=C.defineClip({...input,sourceFrameCount:document.metadata.frameCount});
  if(document.clips.some(existing=>existing.id===clip.id))fail('duplicate clip ID '+clip.id);
  return rebuild(document,{clips:Object.freeze([...document.clips,clip])});
 }
 function updateClip(document,clipId,patch){
  useDocument(document);
  allowed(patch,['frames','fps','loop','direction','tags','action','events']);
  const index=document.clips.findIndex(clip=>clip.id===clipId);
  if(index<0)fail('unknown clip ID '+clipId);
  const old=document.clips[index],pick=(key,fallback)=>patch[key]===undefined?fallback:patch[key];
  const input={id:old.id,frames:pick('frames',old.frames),fps:pick('fps',old.fps),loop:pick('loop',old.loop),direction:pick('direction',old.direction),
   tags:pick('tags',old.tags),events:pick('events',old.events)};
  const action=pick('action',old.action);
  if(action!==null&&action!==undefined)input.action=action;
  const clip=C.defineClip({...input,sourceFrameCount:document.metadata.frameCount});
  const clips=document.clips.slice();clips[index]=clip;
  return rebuild(document,{clips:Object.freeze(clips)});
 }
 function removeClip(document,clipId){
  useDocument(document);
  if(!document.clips.some(clip=>clip.id===clipId))fail('unknown clip ID '+clipId);
  return rebuild(document,{clips:Object.freeze(document.clips.filter(clip=>clip.id!==clipId))});
 }
 function setRecolor(document,input){
  useDocument(document);
  allowed(input,['variantId','rules']);
  const recipe=R.defineRecolor({
   variantId:id(input.variantId),
   source:{assetId:document.assetId,clipId:document.clipId,sourceFileDigest:document.source.digest,rights:document.rights},
   rules:input.rules});
  return rebuild(document,{recolor:recipe});
 }
 function clearRecolor(document){
  useDocument(document);
  return rebuild(document,{recolor:null});
 }
 function setTurntable(document,input){
  useDocument(document);
  allowed(input,['yaw','pitch']);
  return rebuild(document,{turntable:Object.freeze({
   yaw:input.yaw===undefined?document.turntable.yaw:num(input.yaw,-LIMITS.angle,LIMITS.angle,'yaw'),
   pitch:input.pitch===undefined?document.turntable.pitch:num(input.pitch,-LIMITS.angle,LIMITS.angle,'pitch')})});
 }

 // Source cells -> canonical frames -> palette variant frames. Every buffer is fresh;
 // the document never owns pixel data.
 function cellFrames(document,pixels){
  useDocument(document);
  const px=usePixels(document,pixels),width=document.source.width;
  return Object.freeze(document.cells.map((cell,index)=>{
   if(cell.x+cell.width>width||cell.y+cell.height>document.source.height)fail('cell outside sheet');
   const out=new Uint8Array(cell.width*cell.height*4);
   for(let y=0;y<cell.height;y++){
    const start=((cell.y+y)*width+cell.x)*4;
    out.set(px.subarray(start,start+cell.width*4),y*cell.width*4);
   }
   return Object.freeze({index,width:cell.width,height:cell.height,pixels:out,colorProfile:null});
  }));
 }
 function normalizeFrames(document,pixels){
  const frames=cellFrames(document,pixels);
  const plan=N.planNormalization({cells:frames.map(frame=>({width:frame.width,height:frame.height,pixels:frame.pixels})),
   mode:'fixed-cell',frameWidth:document.metadata.frameWidth,frameHeight:document.metadata.frameHeight});
  return Object.freeze({plan,result:N.applyNormalization(plan,frames.map(frame=>({width:frame.width,height:frame.height,pixels:frame.pixels,colorProfile:frame.colorProfile})))});
 }
 function variantFrames(document,pixels){
  const {result}=normalizeFrames(document,pixels);
  if(!document.recolor)return Object.freeze({frames:result.frames,stats:null,warnings:EMPTY});
  const applied=R.applyRecolor(result.frames.map(pixelFrame),document.recolor);
  return Object.freeze({frames:applied.frames,stats:applied.stats,warnings:applied.warnings});
 }
 function paletteEntries(document,pixels){
  return R.analyzePalette(normalizeFrames(document,pixels).result.frames.map(pixelFrame));
 }
 function turntableFrame(document,pixels,frameIndex){
  useDocument(document);
  const {frames}=variantFrames(document,pixels);
  const index=frameIndex===undefined?0:int(frameIndex,0,frames.length-1,'frame index');
  const frame=frames[index];
  const plan=T.planTurntable({width:frame.width,height:frame.height,yaw:document.turntable.yaw,pitch:document.turntable.pitch,padding:8});
  return Object.freeze({frameIndex:index,plan,view:T.renderTurntable(plan,pixelFrame(frame))});
 }
 function findClip(document,clipId){
  useDocument(document);
  const clip=document.clips.find(candidate=>candidate.id===clipId);
  if(!clip)fail('unknown clip ID '+clipId);
  return clip;
 }
 function sampleClip(document,clipId,seconds){
  return C.sampleClip(findClip(document,clipId),seconds);
 }
 function clipPlayer(document,clipId,input){
  return C.createClipPlayer(findClip(document,clipId),input);
 }
 function manifest(document,sheet){
  useDocument(document);
  if(!document.alphaMode)fail('alpha mode not detected');
  const input={assetId:document.assetId,clipId:document.clipId,rights:document.rights,width:document.source.width,height:document.source.height,
   sourceCells:document.cells,normalizedFrameWidth:document.metadata.frameWidth,normalizedFrameHeight:document.metadata.frameHeight,
   gridColumns:document.metadata.columns,alphaMode:document.alphaMode.mode,fps:document.metadata.fps,loop:document.metadata.loop,
   gridConfidence:document.grid?document.grid.confidence:undefined,alphaConfidence:document.alphaMode.confidence};
  if(sheet&&sheet.bytes)input.sourceBytes=sheet.bytes;else input.sourceFileDigest=document.source.digest;
  return S.buildManifest(input);
 }

 function summary(document){
  useDocument(document);
  return Object.freeze({columns:document.metadata.columns,rows:document.metadata.rows,frames:document.metadata.frameCount,
   clips:document.clips.length,rules:document.recolor?document.recolor.rules.length:0,fps:document.metadata.fps,
   loop:document.metadata.loop,kind:document.metadata.kind,yaw:document.turntable.yaw,pitch:document.turntable.pitch});
 }
 function documentParts(document){
  useDocument(document);
  return JSON.parse(JSON.stringify(document));
 }
 function serializeDocument(document){return JSON.stringify(sortValue(documentParts(document)));}
 function digest(document){return fnv(serializeDocument(document));}

 function useSource(value){
  object(value,'source');allowed(value,SOURCE_KEYS);
  if(!['png','webp','jpeg'].includes(value.format))fail('invalid source format');
  const width=int(value.width,1,LIMITS.width,'source width'),height=int(value.height,1,LIMITS.height,'source height');
  if(typeof value.hasAlpha!=='boolean')fail('invalid source alpha flag');
  return Object.freeze({name:text(value.name,'source name'),format:value.format,width,height,hasAlpha:value.hasAlpha,
   colorSpace:text(value.colorSpace,'source colour space'),fileSize:int(value.fileSize,0,80*1048576,'file size'),digest:hex(value.digest)});
 }
 function useMetadata(value,source){
  object(value,'metadata');allowed(value,META_KEYS);
  if(value.schemaVersion!==1)fail('invalid metadata schema');
  const checked=S.parseSheetMetadata({file:{format:source.format,width:source.width,height:source.height},columns:value.columns,rows:value.rows,
   frameCount:value.frameCount,frameWidth:value.frameWidth,frameHeight:value.frameHeight,fps:value.fps,loop:value.loop});
  if(value.kind!==undefined&&value.kind!==checked.kind)fail('metadata kind mismatch');
  if(value.gridConfidence!==null&&value.gridConfidence!==undefined&&(typeof value.gridConfidence!=='number'||value.gridConfidence<0||value.gridConfidence>1))fail('invalid grid confidence');
  object(value.sources,'metadata sources');
  if(!Array.isArray(value.warnings))fail('invalid metadata warnings');
  return Object.freeze({...checked,gridConfidence:value.gridConfidence===undefined?checked.gridConfidence:value.gridConfidence,
   sources:Object.freeze({...value.sources}),warnings:Object.freeze(value.warnings.map(warning=>Object.freeze({...warning})))});
 }
 function useGrid(value,source){
  if(value===null||value===undefined)return null;
  object(value,'grid');
  allowed(value,['columns','rows','confidence','uneven','columnBounds','rowBounds']);
  const columns=int(value.columns,1,source.width,'grid columns'),rows=int(value.rows,1,source.height,'grid rows');
  if(typeof value.confidence!=='number'||value.confidence<0||value.confidence>1)fail('invalid grid confidence');
  if(typeof value.uneven!=='boolean')fail('invalid grid uneven flag');
  const bands=(list,limit,label)=>{
   if(!Array.isArray(list))fail('invalid '+label);
   return Object.freeze(list.map(band=>{
    object(band,label);
    const start=int(band.start,0,limit-1,label+' start'),end=int(band.end,start+1,limit,label+' end');
    return Object.freeze({start,end,width:end-start});
   }));
  };
  return Object.freeze({columns,rows,confidence:value.confidence,uneven:value.uneven,
   columnBounds:bands(value.columnBounds,source.width,'column bounds'),rowBounds:bands(value.rowBounds,source.height,'row bounds')});
 }
 function useAlphaMode(value){
  if(value===null||value===undefined)return null;
  object(value,'alpha mode');
  allowed(value,['mode','confidence']);
  if(!ALPHA_MODES.includes(value.mode))fail('invalid alpha mode');
  return Object.freeze({mode:value.mode,confidence:num(value.confidence,0,1,'alpha confidence')});
 }
 function useRecolor(value){
  if(value===null||value===undefined)return null;
  return R.parseRecipe(R.serializeRecipe(value));
 }
 function useTurntable(value){
  object(value,'turntable');allowed(value,['yaw','pitch']);
  return Object.freeze({yaw:num(value.yaw,-LIMITS.angle,LIMITS.angle,'yaw'),pitch:num(value.pitch,-LIMITS.angle,LIMITS.angle,'pitch')});
 }
 function normalizeDocument(input){
  object(input,'document');allowed(input,DOC_KEYS);
  if(input.schemaVersion!==VERSION)fail('unsupported schema version');
  if(input.labId!==LAB_ID)fail('unsupported lab ID');
  for(const key of ['source','metadata','cells','clips','turntable'])if(!Object.hasOwn(input,key))fail('missing '+key);
  const source=useSource(input.source),metadata=useMetadata(input.metadata,source),grid=useGrid(input.grid,source);
  const cells=S.validateSourceCells(input.cells,{width:source.width,height:source.height}).cells;
  if(cells.length!==metadata.frameCount)fail('cell count differs from frame count');
  if(!Array.isArray(input.clips))fail('invalid clips');
  const seen=new Set(),clips=input.clips.map(clip=>{
   object(clip,'clip');
   const defined=C.defineClip({id:clip.id,frames:clip.frames,fps:clip.fps,loop:clip.loop,direction:clip.direction,
    action:clip.action===null?undefined:clip.action,tags:clip.tags,events:clip.events,sourceFrameCount:metadata.frameCount});
   if(seen.has(defined.id))fail('duplicate clip ID '+defined.id);
   seen.add(defined.id);
   return defined;
  });
  return freezeDocument({assetId:id(input.assetId),clipId:id(input.clipId),rights:rights(input.rights),source,grid,metadata,cells,
   alphaMode:useAlphaMode(input.alphaMode),clips:Object.freeze(clips),recolor:useRecolor(input.recolor),turntable:useTurntable(input.turntable)});
 }
 function deserializeDocument(textInput){
  if(typeof textInput!=='string')fail('JSON text required');
  let raw;
  try{raw=JSON.parse(textInput);}catch{return fail('invalid JSON');}
  return normalizeDocument(raw);
 }

 // Session: immutable documents plus an explicit undo/redo history. Consecutive edits
 // with the same label can merge into one history entry (a slider drag is one undo).
 function createSession(input){
  object(input,'session input');
  allowed(input,['sheet','document']);
  const sheet=useSheet(input.sheet);
  let current=normalizeDocument(JSON.parse(JSON.stringify(input.document)));
  let undoStack=[],redoStack=[];
  const api={
   get sheet(){return sheet;},
   get document(){return current;},
   get canUndo(){return undoStack.length>0;},
   get canRedo(){return redoStack.length>0;},
   apply(label,next,options){
    if(typeof label!=='string'||!label.length)fail('history label required');
    const document=normalizeDocument(JSON.parse(JSON.stringify(next)));
    const merge=!!(options&&options.merge)&&undoStack.length>0&&undoStack[undoStack.length-1].label===label;
    if(!merge)undoStack=undoStack.concat([{label,document:current}]);
    else undoStack=undoStack.slice();
    redoStack=[];
    current=document;
    return current;
   },
   undo(){
    if(!undoStack.length)return null;
    const entry=undoStack[undoStack.length-1];
    undoStack=undoStack.slice(0,-1);
    redoStack=[{label:entry.label,document:current}].concat(redoStack);
    current=entry.document;
    return current;
   },
   redo(){
    if(!redoStack.length)return null;
    const entry=redoStack[0];
    redoStack=redoStack.slice(1);
    undoStack=undoStack.concat([{label:entry.label,document:current}]);
    current=entry.document;
    return current;
   },
   history(){return Object.freeze({undo:Object.freeze(undoStack.map(entry=>entry.label)),redo:Object.freeze(redoStack.map(entry=>entry.label))});}
  };
  return Object.freeze(api);
 }

 return {VERSION,LAB_ID,LIMITS,ingestSheet,syntheticSheet,createDocument,demo,demoFor,normalizeDocument,serializeDocument,
  deserializeDocument,documentParts,digest,summary,detectGrid,setMetadata,setIdentity,addClip,updateClip,removeClip,
  setRecolor,clearRecolor,setTurntable,cellFrames,normalizeFrames,variantFrames,paletteEntries,turntableFrame,
  sampleClip,clipPlayer,manifest,createSession};
});
