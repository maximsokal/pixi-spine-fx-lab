// FX-SCENE-LAB: DOM UI over the scene composer. Timeline scrub and clip selection,
// event markers and dispatch receipts, the flow board, undo/redo through
// FxSceneControls histories and editor-only QA overlays. The mount contract is
// DOM-injectable so the same editor runs in Chrome and under a test document.
(function(root,factory){
 'use strict';
 const api=Object.freeze(factory(
  root.FxSceneLab||(typeof require==='function'?require('./scene-lab-core.js'):null),
  root.FxSceneControls||(typeof require==='function'?require('../../template/src/scene-controls.js'):null),
  root.FxSceneEvents||(typeof require==='function'?require('../../template/src/scene-events.js'):null),
  root.FxSceneFlow||(typeof require==='function'?require('../../template/src/scene-flow.js'):null),
  root.FxScenePreview||(typeof require==='function'?require('../../template/src/scene-preview.js'):null),
  root.FxSceneLabExport||(typeof require==='function'?require('./scene-lab-export.js'):null)
 ));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSceneLabEditor=api;
})(globalThis,function(H,C,E,F,P,X){
 'use strict';
 if(!H||!C||!E||!F||!P||!X)throw Error('Scene Lab editor requires the scene lab, controls, events, flow and preview modules');
 function mount(env,{download}={}){
  const doc=env.document,$=id=>doc.getElementById(id);
  if(!doc)throw Error('Scene Lab editor: missing document');
  let labDocument=H.demoDocument();
  // One history per document kind. The editor's own order stacks decide which history
  // an undo applies to, so interleaved context and timeline edits undo in edit order.
  const histories={context:C.createHistory(labDocument.context),timeline:C.createHistory(labDocument.timeline)};
  let undoOrder=[],redoOrder=[];
  let session=H.createSession({document:labDocument,loop:true});
  let selectedClip=null,selectedScene='intro';
  let overlays=C.createOverlayState();
  let receipts=[];
  let playing=false,raf=0,last=null,dead=false,busy=false;
  let digestText='',summaryText='';

  const el=(tag,className)=>{const node=doc.createElement(tag);if(className)node.className=className;return node;};
  const span=text=>{const node=el('span');node.textContent=String(text);return node;};
  const status=(message,error=false)=>{$('status').textContent=String(message);$('status').dataset.error=String(error);};
  function currentDocument(){
   return Object.freeze({schemaVersion:H.VERSION,labId:H.LAB_ID,
    context:histories.context.document,timeline:histories.timeline.document,
    registry:labDocument.registry,flow:labDocument.flow});
  }
  function refreshDigest(){
   const document=currentDocument();
   digestText='digest '+H.digest(document);
   const s=H.summary(document);
   summaryText=s.layers+' layers · '+s.tracks+' tracks · '+s.clips+' clips · '+s.events+' events · '+s.scenes+' scenes / '+s.edges+' edges';
  }
  function rebuildSession(seconds){
   session=H.createSession({document:currentDocument(),loop:true});
   session.seek(seconds);
  }
  function execute(kind,command){
   try{
    histories[kind]=C.execute(histories[kind],command);
    undoOrder.push(kind);redoOrder=[];
    rebuildSession(session.seconds);
    refreshDigest();renderAll();paint();
    status('Applied '+command.kind);
   }catch(e){status(e.message,true);}
  }
  function undo(){
   if(!undoOrder.length){status('Nothing to undo');return;}
   const kind=undoOrder.pop();
   histories[kind]=C.undo(histories[kind]);redoOrder.push(kind);
   rebuildSession(session.seconds);refreshDigest();renderAll();paint();
   status('Undo · '+C.historySummary(histories[kind]).redoLabel);
  }
  function redo(){
   if(!redoOrder.length){status('Nothing to redo');return;}
   const kind=redoOrder.pop();
   histories[kind]=C.redo(histories[kind]);undoOrder.push(kind);
   rebuildSession(session.seconds);refreshDigest();renderAll();paint();
   status('Redo · '+C.historySummary(histories[kind]).undoLabel);
  }
  function selectClip(clipId){
   selectedClip=clipId;renderTimeline();renderInspector();
   status(clipId?'Selected '+clipId:'Selection cleared');
  }
  function pct(seconds){return (seconds/currentDocument().timeline.durationSeconds*100)+'%';}

  function renderTimeline(){
   const host=$('timeline');host.replaceChildren();
   const timeline=currentDocument().timeline;
   for(const track of timeline.tracks){
    const row=el('div','track');row.dataset.trackId=track.id;
    const label=el('div','trackLabel');label.textContent=track.id+' · '+track.kind;
    const lane=el('div','lane');
    for(const clip of track.clips){
     const item=el('div','clip'+(clip.kind==='event'?' event':'')+(clip.id===selectedClip?' selected':''));
     item.dataset.clipId=clip.id;item.dataset.kind=clip.kind;
     item.style.left=pct(clip.start);
     item.style.width=clip.kind==='event'?'0':pct(clip.end-clip.start);
     item.textContent=clip.kind==='event'?clip.name:clip.id;
     item.title=clip.id+' · '+clip.kind+' · '+clip.start+'–'+clip.end+' s';
     item.onclick=()=>selectClip(clip.id);
     lane.append(item);
    }
    row.append(label,lane);host.append(row);
   }
  }
  function numberField(host,{id,label,value,min,max,step,onchange}){
   const wrap=el('label','field');
   const text=span(label);
   const input=el('input');
   input.id=id;input.type='number';input.value=String(value);
   if(min!==undefined)input.min=String(min);
   if(max!==undefined)input.max=String(max);
   if(step!==undefined)input.step=String(step);
   input.onchange=onchange;
   wrap.append(text,input);host.append(wrap);
   return input;
  }
  function renderInspector(){
   const host=$('inspector');host.replaceChildren();
   const document=currentDocument();
   if(!selectedClip){
    const hint=el('p','hint');hint.textContent='Select a clip on the timeline to inspect it.';
    host.append(hint);
   }else{
    let located=null;
    try{located=H.locateClip(document,selectedClip);}catch{located=null;}
    if(!located){
     const hint=el('p','hint');hint.textContent='Clip '+selectedClip+' is no longer in the timeline.';
     host.append(hint);
    }else{
     const {track,clip}=located;
     const head=el('h3');head.textContent=clip.id+' · '+clip.kind+' · '+track.id;host.append(head);
     numberField(host,{id:'inspector-start',label:'Start (s)',value:clip.start,min:0,max:document.timeline.durationSeconds,step:1/document.timeline.fps});
     numberField(host,{id:'inspector-end',label:'End (s)',value:clip.end,min:0,max:document.timeline.durationSeconds,step:1/document.timeline.fps});
     const speedInput=clip.speed!==undefined?numberField(host,{id:'inspector-speed',label:'Speed',value:clip.speed,min:0.001,max:1000,step:0.01}):null;
     const apply=el('button');apply.id='inspector-apply';apply.textContent='Apply clip edit';
     apply.onclick=()=>{
      const patch={start:Number($('inspector-start').value),end:Number($('inspector-end').value)};
      if(speedInput)patch.speed=Number(speedInput.value);
      execute('timeline',{kind:'update-clip',clipId:clip.id,patch});
     };
     const tools=el('div','tools');
     const duplicate=el('button');duplicate.id='duplicateClip';duplicate.textContent='Duplicate';
     duplicate.onclick=()=>{
      execute('timeline',{kind:'duplicate-clips',clipIds:[clip.id],trackId:track.id});
     };
     const remove=el('button');remove.id='deleteClip';remove.textContent='Delete';
     remove.onclick=()=>{
      selectedClip=null;
      execute('timeline',{kind:'remove-clip',clipId:clip.id});
     };
     tools.append(apply,duplicate,remove);host.append(tools);
     const mapped=H.mapClip(document,clip.id,session.seconds);
     const mapLine=el('output','mapped');
     mapLine.textContent='t='+session.seconds.toFixed(3)+' s → source '+mapped.tSource.toFixed(3)+' s · active '+mapped.active;
     host.append(mapLine);
    }
   }
   const layersHead=el('h3');layersHead.textContent='Layers';host.append(layersHead);
   for(const layer of document.context.layers){
    const row=el('label','layerRow');
    const box=el('input');box.type='checkbox';box.checked=layer.visible;box.dataset.layerId=layer.id;
    box.onchange=()=>execute('context',{kind:'update-layer',layerId:layer.id,patch:{visible:box.checked}});
    row.append(box,span(layer.id+' · '+layer.kind));host.append(row);
   }
  }
  function renderReceipts(){
   const host=$('receipts');host.replaceChildren();
   if(!receipts.length){const hint=el('p','hint');hint.textContent='No events dispatched yet.';host.append(hint);return;}
   for(const receipt of receipts){
    const row=el('div','receipt');row.dataset.status=receipt.status;
    row.textContent='#'+receipt.sequence+' '+receipt.eventName+' → '+String(receipt.action)+' · '+receipt.status+
     (receipt.reason?' ('+receipt.reason+')':'')+' @ '+receipt.triggerTime.toFixed(2)+' s';
    host.append(row);
   }
  }
  function renderFlowResult(result){
   const host=$('flowResult');
   if(!result){host.textContent='Waiting for a transition.';return;}
   const trace=result.trace.map(entry=>entry.edgeId+':'+(entry.passed?'pass':'fail')).join(', ');
   host.textContent=result.status+' · '+result.sceneId+' → '+String(result.nextSceneId)+' · edge '+String(result.edgeId)+
    (trace?' · trace '+trace:'')+(result.released.length?' · released '+result.released.join(','):'');
  }
  function renderFlow(){
   const host=$('flowBoard');host.replaceChildren();
   const graph=currentDocument().flow;
   const cards=el('div','sceneCards');
   for(const scene of graph.scenes){
    const card=el('button','sceneCard'+(scene.id===selectedScene?' current':''));
    card.dataset.sceneId=scene.id;card.textContent=scene.label||scene.id;
    card.onclick=()=>{selectedScene=scene.id;renderFlow();renderFlowResult(null);status('Flow scene '+scene.id);};
    cards.append(card);
   }
   host.append(cards);
   const edges=el('div','edgeList');
   for(const edge of graph.edges){
    const row=el('div','edge');row.dataset.edgeId=edge.id;
    row.textContent=edge.from+' → '+edge.to+' · '+edge.guard.kind+' · '+edge.trigger;
    edges.append(row);
   }
   host.append(edges);
   $('flowScene').textContent='current scene: '+selectedScene;
  }
  function transition(){
   try{
    const state=JSON.parse($('flowState').value||'{}');
    const trigger=$('flowTrigger').value;
    const result=F.stepTransition(currentDocument().flow,{sceneId:selectedScene,state,trigger});
    renderFlowResult(result);
    if(result.nextSceneId){selectedScene=result.nextSceneId;renderFlow();}
    status('Flow '+result.status);
   }catch(e){status(e.message,true);}
  }
  function renderOverlays(){
   const host=$('overlays');host.replaceChildren();
   for(const name of C.OVERLAYS){
    const row=el('label','overlayRow');
    const box=el('input');box.type='checkbox';box.checked=overlays.toggles[name];box.dataset.overlay=name;
    box.onchange=()=>{overlays=C.setOverlay(overlays,name,box.checked);paint();};
    row.append(box,span(name));host.append(row);
   }
  }
  function putRaster(ctx,raster,width,height){
   const image=ctx.createImageData(width,height);
   image.data.set(raster.data);
   ctx.putImageData(image,0,0);
  }
  function drawChecker(ctx,width,height){
   const size=12;
   for(let y=0;y<height;y+=size)for(let x=0;x<width;x+=size){
    ctx.fillStyle=((x+y)/size)%2===0?'#2a3140':'#1b2029';
    ctx.fillRect(x,y,size,size);
   }
  }
  function paint(){
   if(dead)return;
   const canvas=$('preview'),ctx=canvas.getContext('2d');
   const width=canvas.width,height=canvas.height;
   const document=currentDocument();
   const frame=session.sample();
   const raster=P.rasterFrame(frame,{width,height});
   if(C.overlayEnabled(overlays,'alphaCheckerboard'))drawChecker(ctx,width,height);
   if(C.overlayEnabled(overlays,'onionSkin')){
    const ghostTime=Math.max(0,session.seconds-1/session.fps);
    const ghost=P.rasterFrame(P.composeFrame({context:document.context,timeline:document.timeline,tSeconds:ghostTime,anchors:[]}),{width,height});
    ctx.globalAlpha=0.25;putRaster(ctx,ghost,width,height);ctx.globalAlpha=1;
   }
   putRaster(ctx,raster,width,height);
   if(C.overlayEnabled(overlays,'layerBounds')){
    ctx.strokeStyle='#78dbf2';
    for(const layer of frame.layers)if(layer.visible)ctx.strokeRect(layer.transform.x-14,layer.transform.y-14,28,28);
   }
   if(C.overlayEnabled(overlays,'anchorDiagnostics')){
    ctx.fillStyle='#ffabab';
    for(const layer of frame.layers)if(layer.diagnostic)ctx.fillText(layer.id+': '+layer.diagnostic,Math.max(0,layer.transform.x-20),Math.max(10,layer.transform.y-18));
   }
   sync(frame);
  }
  function sync(frame){
   const duration=session.duration,fps=session.fps,maxFrame=Math.floor(duration*fps);
   $('scrub').max=String(maxFrame);$('scrub').value=String(Math.min(maxFrame,session.frame()));
   $('timeLabel').textContent=session.seconds.toFixed(3)+' / '+duration.toFixed(3)+' s';
   $('frameLabel').textContent='frame '+session.frame()+' / '+maxFrame;
   $('digestLabel').textContent=digestText;
   $('summary').textContent=summaryText;
   const parts=[];
   if(frame){
    parts.push(frame.layers.filter(layer=>layer.visible).length+'/'+frame.layers.length+' layers visible');
    if(frame.events.length)parts.push('events: '+frame.events.map(event=>event.name).join(', '));
    if(frame.diagnostics.length)parts.push('diagnostics: '+frame.diagnostics.map(d=>d.code).join(', '));
   }
   if(C.overlayEnabled(overlays,'clipSeamWarnings')){
    const warnings=C.clipSeamWarnings(currentDocument().timeline);
    parts.push('seams: '+(warnings.length?warnings.map(w=>w.code).join(', '):'none'));
   }
   $('diagnostics').textContent=parts.join(' · ');
  }
  function renderAll(){renderTimeline();renderInspector();renderFlow();}
  function play(value){
   playing=value;$('play').textContent=value?'Pause':'Play';last=null;
  }
  function tick(now){
   if(dead)return;
   if(playing){
    if(last!==null){session.advance(Math.max(0,(now-last)/1000));paint();}
    last=now;
   }
   raf=env.requestAnimationFrame(tick);
  }
  function save(bytes,name){
   if(download)return download(bytes,name);
   const url=env.URL.createObjectURL(new env.Blob([bytes],{type:String(name).endsWith('.json')?'application/json':'application/zip'}));
   const anchor=doc.createElement('a');
   anchor.href=url;anchor.download=name;
   try{doc.body.append(anchor);anchor.click();}finally{
    if(anchor.remove)anchor.remove();
    env.setTimeout(()=>env.URL.revokeObjectURL(url),1000);
   }
  }
  function exportJson(){
   const result=X.exportJson(currentDocument());
   save(result.bytes,result.name);status('Exported '+result.name);return result;
  }
  function readExportSize(){
   const width=Number($('exportWidth').value),height=Number($('exportHeight').value);
   if(!Number.isSafeInteger(width)||width<1||width>4096)throw Error('Invalid export width');
   if(!Number.isSafeInteger(height)||height<1||height>4096)throw Error('Invalid export height');
   return {width,height};
  }
  async function exportPng(){
   if(busy)return false;
   let frameCount,width,height;
   try{
    ({width,height}=readExportSize());
    frameCount=Number($('exportFrames').value);
    if(!Number.isSafeInteger(frameCount)||frameCount<1||frameCount>3600)throw Error('Invalid frame count');
   }catch(e){status(e.message,true);return false;}
   busy=true;$('exportProgress').textContent='Baking…';
   try{
    const result=await X.bakeSequence({document:currentDocument(),codec:env.FxShieldExport,frameCount,width,height,deflate:env.sceneLabDeflate,
     progress:(n,total)=>{$('exportProgress').textContent=n+' / '+total;},yieldFrame:()=>new Promise(resolve=>env.setTimeout(resolve,0))});
    save(result.zip,'scene-lab-png.zip');status('Exported PNG sequence');return true;
   }catch(e){status(e.message,true);return false;}
   finally{busy=false;$('exportProgress').textContent='';}
  }
  async function exportDeveloper(){
   if(busy)return false;
   let width,height;
   try{
    ({width,height}=readExportSize());
    if(!env.FxSceneLabDeveloper)throw Error('Developer handoff unavailable');
   }catch(e){status(e.message,true);return false;}
   busy=true;
   try{
    const data=JSON.parse($('developerData').textContent);
    const result=await env.FxSceneLabDeveloper.developer({document:currentDocument(),sources:data.sources,licenses:data.licenses,
     codec:env.FxShieldExport,width,height,previewSeconds:session.seconds});
    save(result.zip,'scene-lab-developer.zip');status('Exported developer ZIP');return true;
   }catch(e){status(e.message,true);return false;}
   finally{busy=false;}
  }
  function dispatch(){
   try{
    const result=session.dispatch();
    receipts=result.receipts.concat(result.annotations).slice().sort((a,b)=>a.sequence-b.sequence);
    renderReceipts();
    status('Dispatched '+result.receipts.length+' receipt(s), '+result.annotations.length+' annotation(s)');
   }catch(e){status(e.message,true);}
  }
  function onKey(event){
   if(dead)return;
   const target=event.target;
   const tag=target&&target.tagName?String(target.tagName).toLowerCase():'';
   const editable=tag==='input'||tag==='textarea'||tag==='select'||(target&&target.isContentEditable===true);
   const action=C.resolveShortcut({key:event.key,ctrlKey:event.ctrlKey===true,metaKey:event.metaKey===true,
    shiftKey:event.shiftKey===true,altKey:event.altKey===true,editable},{platform:'other'});
   if(!action)return;
   if(action.id==='undo'){if(event.preventDefault)event.preventDefault();undo();}
   else if(action.id==='redo'){if(event.preventDefault)event.preventDefault();redo();}
   else if(action.id==='toggle-playback'){if(event.preventDefault)event.preventDefault();play(!playing);}
   else if(action.id==='delete-selection'&&selectedClip){
    if(event.preventDefault)event.preventDefault();
    execute('timeline',{kind:'remove-clip',clipId:selectedClip});selectedClip=null;
   }else if(action.id==='duplicate-clips'&&selectedClip){
    if(event.preventDefault)event.preventDefault();
    try{const {track,clip}=H.locateClip(currentDocument(),selectedClip);
     execute('timeline',{kind:'duplicate-clips',clipIds:[clip.id],trackId:track.id});}catch(e){status(e.message,true);}
   }else if(action.id==='clear-selection'){selectedClip=null;renderAll();status('Selection cleared');}
  }
  function destroy(){
   if(dead)return;
   dead=true;play(false);env.cancelAnimationFrame(raf);
   if(doc.removeEventListener)doc.removeEventListener('keydown',onKey);
  }
  $('play').onclick=()=>play(!playing);
  $('stepBack').onclick=()=>{session.step(-1);paint();};
  $('stepForward').onclick=()=>{session.step(1);paint();};
  $('reset').onclick=()=>{session.reset();paint();};
  $('scrub').oninput=()=>{session.seekFrame(Number($('scrub').value));paint();};
  $('dispatch').onclick=dispatch;
  $('transition').onclick=transition;
  $('undo').onclick=undo;
  $('redo').onclick=redo;
  $('exportJson').onclick=exportJson;
  $('exportPng').onclick=exportPng;
  $('exportDeveloper').onclick=exportDeveloper;
  doc.addEventListener('keydown',onKey);
  env.addEventListener('pagehide',destroy,{once:true});
  refreshDigest();renderOverlays();renderAll();renderReceipts();renderFlowResult(null);
  paint();status('Ready');raf=env.requestAnimationFrame(tick);
  return Object.freeze({
   ready:Promise.resolve(true),destroy,undo,redo,dispatch,transition,selectClip,
   get document(){return currentDocument();},get session(){return session;},get selection(){return selectedClip;},
   get overlays(){return overlays;},activeOverlays:()=>C.activeOverlays(overlays),
   setOverlay:(name,enabled)=>{overlays=C.setOverlay(overlays,name,enabled);renderOverlays();paint();return overlays;},
   bakeFrame:options=>X.bakeFrame({document:currentDocument(),codec:env.FxShieldExport,deflate:env.sceneLabDeflate,...options}),
   bakePng:options=>X.bakeSequence({document:currentDocument(),codec:env.FxShieldExport,deflate:env.sceneLabDeflate,...options}),
   exportJson
  });
 }
 return {mount};
});
