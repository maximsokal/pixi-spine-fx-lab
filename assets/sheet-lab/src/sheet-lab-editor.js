// FX-SHEET-LAB: DOM editor over the sheet-lab session. Sheet intake and grid view,
// clip list, palette/rule editing, turntable sliders, undo/redo and export wiring.
// The mount contract is DOM-injectable so the same editor runs in Chrome and under a
// test document.
(function(root,factory){
 'use strict';
 const api=Object.freeze(factory(
  root.FxSheetLab||(typeof require==='function'?require('./sheet-lab-core.js'):null),
  root.FxSheetLabExport||(typeof require==='function'?require('./sheet-lab-export.js'):null)
 ));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSheetLabEditor=api;
})(globalThis,function(H,X){
 'use strict';
 if(!H||H.VERSION!==1)throw Error('Sheet Lab editor requires FxSheetLab v1');
 if(!X||X.VERSION!==1)throw Error('Sheet Lab editor requires FxSheetLabExport v1');
 function mount(env,{download}={}){
  if(!env||!env.document)throw Error('Sheet Lab editor: missing document');
  const doc=env.document,$=name=>doc.getElementById(name);
  let session=H.createSession(H.demo());
  let selectedClip=null,selectedSwatch=null,previewIndex=0,busy=false,dead=false;
  // Session replacements (demo materialisation, file reads/loads) are asynchronous. A ticket is taken synchronously when
  // the user action starts, before the first await, so ticket order is action order. Only the newest ticket may change
  // the document, status or readiness (results and errors alike); edits/exports are refused only while the newest
  // ticket is in flight, so finishing an older operation neither blocks nor unblocks anything.
  let epoch=0,pending=0;
  // `ready` follows the newest ticket: it settles when the newest replacement finishes (true = applied), never because an
  // older, superseded operation finished first or last.
  let settleReady;const ready=new Promise(resolve=>{settleReady=resolve;});
  let memo={doc:null,sheet:null,variant:null,palette:null};
  let fixtures={};
  try{fixtures=JSON.parse($('fixtureData').textContent||'{}');}catch{fixtures={};}
  if(env.Fixtures)fixtures={...fixtures,...env.Fixtures};

  const el=(tag,className)=>{const node=doc.createElement(tag);if(className)node.className=className;return node;};
  const status=(message,error=false)=>{$('status').textContent=String(message);$('status').dataset.error=String(error);};
  function variant(){
   if(memo.doc!==session.document||memo.sheet!==session.sheet)memo={doc:session.document,sheet:session.sheet,variant:H.variantFrames(session.document,session.sheet.pixels),palette:null};
   return memo.variant;
  }
  function palette(){
   if(!memo.palette)memo.palette=H.paletteEntries(session.document,session.sheet.pixels);
   return memo.palette;
  }
  function refresh(){
   if(dead)return;
   syncInputs();
   renderAll();
  }
  function waiting(){
   if(pending!==0){status('Sheet is still loading; try again in a moment',true);return true;}
   return false;
  }
  function run(label,fn,options){
   if(dead||waiting())return null;
   try{
    const next=fn(session.document);
    session.apply(label,next,options);
    refresh();
    status('Applied '+label);
    return next;
   }catch(e){status(e.message,true);return null;}
  }
  function syncInputs(){
   const document=session.document,metadata=document.metadata;
   $('gridColumns').value=String(metadata.columns);
   $('gridRows').value=String(metadata.rows);
   $('frameWidth').value=String(metadata.frameWidth);
   $('frameHeight').value=String(metadata.frameHeight);
   $('fps').value=String(metadata.fps);
   $('loop').checked=metadata.loop;
   $('yaw').value=String(document.turntable.yaw);
   $('pitch').value=String(document.turntable.pitch);
   $('frameIndex').max=String(Math.max(0,metadata.frameCount-1));
   $('frameIndex').value=String(previewIndex);
  }
  function renderSheetMeta(){
   const sheet=session.sheet,document=session.document;
   $('sheetMeta').textContent=sheet.name+' · '+sheet.file.format+' '+sheet.file.width+'×'+sheet.file.height+(sheet.pixels?' · RGBA pixels':' · header only (no pixel decode)');
   $('digestLabel').textContent='source sha256 '+sheet.digest.slice(0,16)+'… · doc '+H.digest(document);
   const s=H.summary(document);
   $('summary').textContent=s.columns+'×'+s.rows+' grid · '+s.frames+' frames · '+s.clips+' clips · '+s.rules+' rules · '+s.fps+' fps'+(s.loop?' · loop':'');
  }
  function renderGridInfo(){
   const document=session.document,grid=document.grid,metadata=document.metadata;
   $('gridInfo').textContent=grid?
    grid.columns+' × '+grid.rows+' grid · confidence '+grid.confidence+(grid.uneven?' · uneven bands':'')+' · frame '+metadata.frameWidth+'×'+metadata.frameHeight+' · '+metadata.frameCount+' frames · '+metadata.fps+' fps'+(metadata.loop?' · loop':''):
    'No grid detected · '+metadata.frameCount+' frame(s) from metadata defaults';
  }
  function renderClips(){
   const host=$('clipList');host.replaceChildren();
   const clips=session.document.clips;
   if(!clips.length){const hint=el('p','hint');hint.textContent='No clips yet.';host.append(hint);return;}
   for(const clip of clips){
    const row=el('div','row');row.dataset.clipId=clip.id;
    const label=el('span');
    label.textContent=clip.id+' · '+clip.frameCount+' frames · '+clip.fps+' fps · '+clip.direction+(clip.loop?' · loop':'');
    const inspect=el('button');inspect.textContent=clip.id===selectedClip?'Selected':'Inspect';
    inspect.onclick=()=>{selectedClip=clip.id;renderClips();status('Selected '+clip.id);};
    const remove=el('button');remove.textContent='Remove';
    remove.onclick=()=>{if(selectedClip===clip.id)selectedClip=null;run('remove-clip',document=>H.removeClip(document,clip.id));};
    row.append(label,inspect,remove);host.append(row);
   }
  }
  function renderPalette(){
   const host=$('palette');host.replaceChildren();
   let entries=[];
   try{entries=palette().entries.slice(0,64);}catch(e){const hint=el('p','hint');hint.textContent=e.message;host.append(hint);return;}
   if(!entries.length){const hint=el('p','hint');hint.textContent='No opaque palette colors.';host.append(hint);return;}
   for(const entry of entries){
    const rgb=Array.from(entry.rgb),key=rgb.join(',');
    const button=el('button','swatch'+(selectedSwatch&&selectedSwatch.join(',')===key?' selected':''));
    button.style.background='rgb('+key+')';
    button.dataset.rgb=key;
    button.title='rgb('+key+') · '+entry.count+' px';
    button.onclick=()=>{selectedSwatch=rgb;renderPalette();status('Selected rgb('+key+')');};
    host.append(button);
   }
  }
  function renderRules(){
   const host=$('ruleList');host.replaceChildren();
   const recipe=session.document.recolor;
   if(!recipe){const hint=el('p','hint');hint.textContent='No recolor rules.';host.append(hint);return;}
   recipe.rules.forEach((rule,index)=>{
    const row=el('div','row');row.dataset.ruleIndex=String(index);
    const label=el('span');label.textContent='rgb('+Array.from(rule.from).join(',')+') → rgb('+Array.from(rule.to).join(',')+')';
    const remove=el('button');remove.textContent='Remove';remove.onclick=()=>removeRule(index);
    row.append(label,remove);host.append(row);
   });
  }
  function renderRecolorStats(){
   const document=session.document;
   if(!document.recolor){$('recolorStats').textContent='No recolor recipe.';return;}
   try{
    const result=variant();
    $('recolorStats').textContent=result.stats?('matched '+result.stats.matchedPixels+' px · changed '+result.stats.changedPixels+' px · '+document.recolor.rules.length+' rule(s)'):'No stats.';
   }catch(e){$('recolorStats').textContent=e.message;}
  }
  function renderTurntable(){
   const document=session.document;
   $('yawValue').textContent=document.turntable.yaw+'°';
   $('pitchValue').textContent=document.turntable.pitch+'°';
   if(!$('turntableOn').checked&&document.turntable.yaw===0&&document.turntable.pitch===0){
    $('turntableInfo').textContent='Flat view (0° / 0°).';
    return;
   }
   try{
    const result=H.turntableFrame(document,session.sheet.pixels,previewIndex);
    $('turntableInfo').textContent='yaw '+result.plan.yaw+'° · pitch '+result.plan.pitch+'° · '+result.view.width+'×'+result.view.height+' · coverage '+result.view.coverage;
   }catch(e){$('turntableInfo').textContent=e.message;}
  }
  function renderHistory(){
   const history=session.history();
   $('historyInfo').textContent='undo '+history.undo.length+' · redo '+history.redo.length+
    (history.undo.length?' · last '+history.undo[history.undo.length-1]:'');
  }
  function renderFrameLabel(){
   const count=session.document.metadata.frameCount;
   $('frameLabel').textContent=(previewIndex+1)+' / '+count;
  }
  function paintSheet(){
   const canvas=$('sheetPreview'),ctx=canvas.getContext('2d'),sheet=session.sheet,document=session.document;
   canvas.width=sheet.file.width;canvas.height=sheet.file.height;
   if(sheet.pixels){
    const image=ctx.createImageData(sheet.file.width,sheet.file.height);
    image.data.set(sheet.pixels);
    ctx.putImageData(image,0,0);
   }
   const grid=document.grid;
   if(grid){
    ctx.strokeStyle='#78dbf2';
    for(const band of grid.columnBounds)ctx.strokeRect(band.start,0,Math.max(1,band.width),sheet.file.height);
    for(const band of grid.rowBounds)ctx.strokeRect(0,band.start,sheet.file.width,Math.max(1,band.height));
   }
   ctx.strokeStyle='rgba(255,180,84,0.85)';
   for(const cell of document.cells)ctx.strokeRect(cell.x+0.5,cell.y+0.5,Math.max(1,cell.width-1),Math.max(1,cell.height-1));
  }
  function paintPreview(){
   const canvas=$('preview'),ctx=canvas.getContext('2d');
   try{
    let frame;
    if($('turntableOn').checked)frame=H.turntableFrame(session.document,session.sheet.pixels,previewIndex).view;
    else{
     const frames=variant().frames;
     frame=frames[Math.min(previewIndex,frames.length-1)];
    }
    canvas.width=frame.width;canvas.height=frame.height;
    const image=ctx.createImageData(frame.width,frame.height);
    image.data.set(frame.pixels);
    ctx.putImageData(image,0,0);
    $('previewInfo').textContent=frame.width+'×'+frame.height+(session.document.recolor?' · recolored':'')+($('turntableOn').checked?' · turntable':'');
   }catch(e){
    $('previewInfo').textContent=e.message;
    status(e.message,true);
   }
  }
  function renderAll(){
   renderSheetMeta();renderGridInfo();renderClips();renderPalette();renderRules();
   renderRecolorStats();renderTurntable();renderHistory();renderFrameLabel();
   paintSheet();paintPreview();
  }
  function parseFrames(value){
   const source=String(value===undefined?'':value).trim();
   if(!source)throw Error('Frames are required, e.g. 0-3 or 0,2,4');
   const out=[];
   for(const part of source.split(',')){
    const token=part.trim(),range=/^(\d+)-(\d+)$/.exec(token);
    if(range){
     const start=Number(range[1]),end=Number(range[2]);
     if(end<start)throw Error('Invalid frame range '+token);
     for(let index=start;index<=end;index++)out.push(index);
    }else if(/^\d+$/.test(token))out.push(Number(token));
    else throw Error('Invalid frame token '+token);
   }
   return out;
  }
  function hexToRgb(value){
   const match=/^#?([0-9a-f]{6})$/i.exec(String(value));
   if(!match)throw Error('Invalid colour '+value);
   const n=parseInt(match[1],16);
   return [n>>16&255,n>>8&255,n&255];
  }
  function removeRule(index){
   run('remove-rule',document=>{
    if(!document.recolor)return document;
    const rules=document.recolor.rules.filter((rule,i)=>i!==index).map(rule=>({from:Array.from(rule.from),to:Array.from(rule.to)}));
    if(!rules.length)return H.clearRecolor(document);
    return H.setRecolor(document,{variantId:document.recolor.variantId,rules});
   });
  }
  function addRule(){
   try{
    if(!selectedSwatch)throw Error('Select a palette swatch first');
    const target=hexToRgb($('recolorTarget').value);
    run('add-rule',document=>{
     const rules=document.recolor?document.recolor.rules.map(rule=>({from:Array.from(rule.from),to:Array.from(rule.to)})):[];
     rules.push({from:selectedSwatch,to:target});
     return H.setRecolor(document,{variantId:document.recolor?document.recolor.variantId:'variant-1',rules});
    });
   }catch(e){status(e.message,true);}
  }
  function clearRules(){
   return run('clear-recolor',document=>H.clearRecolor(document));
  }
  function addClip(){
   try{
    const frames=parseFrames($('clipFrames').value);
    run('add-clip',document=>H.addClip(document,{id:$('clipId').value,frames,fps:Number($('clipFps').value),
     loop:$('clipLoop').checked,direction:$('clipDirection').value}));
   }catch(e){status(e.message,true);}
  }
  function applyGrid(){
   run('update-grid',document=>H.setMetadata(document,{columns:Number($('gridColumns').value),rows:Number($('gridRows').value),
    frameWidth:Number($('frameWidth').value),frameHeight:Number($('frameHeight').value),fps:Number($('fps').value),loop:$('loop').checked}));
  }
  function detectGrid(){
   if(!session.sheet.pixels){status('Grid detection needs PNG pixels (WebP/JPEG pixel decode is not implemented)',true);return null;}
   return run('detect-grid',document=>H.detectGrid(document,session.sheet.pixels));
  }
  function undo(){
   if(dead||waiting())return;
   const document=session.undo();
   if(!document){status('Nothing to undo');return;}
   refresh();status('Undo');
  }
  function redo(){
   if(dead||waiting())return;
   const document=session.redo();
   if(!document){status('Nothing to redo');return;}
   refresh();status('Redo');
  }
  function save(bytes,name){
   if(download)return download(bytes,name);
   const url=env.URL.createObjectURL(new env.Blob([bytes],{type:String(name).endsWith('.json')?'application/json':'image/png'}));
   const anchor=doc.createElement('a');anchor.href=url;anchor.download=name;
   try{doc.body.append(anchor);anchor.click();}finally{
    if(anchor.remove)anchor.remove();
    env.setTimeout(()=>env.URL.revokeObjectURL(url),1000);
   }
  }
  function exportJson(){
   if(waiting())return null;
   try{const result=X.exportJson(session.document);save(result.bytes,result.name);status('Exported '+result.name);return result;}
   catch(e){status(e.message,true);return null;}
  }
  async function exportPng(){
   if(busy||waiting())return false;
   busy=true;$('exportProgress').textContent='Baking frames…';
   try{
    const result=await X.bakeSheet({document:session.document,pixels:session.sheet.pixels,codec:env.FxShieldExport,deflate:env.sheetLabDeflate});
    save(result.bytes,result.name);status('Exported '+result.name);return true;
   }catch(e){status(e.message,true);return false;}
   finally{busy=false;$('exportProgress').textContent='';}
  }
  async function exportFramePng(){
   if(busy||waiting())return false;
   busy=true;$('exportProgress').textContent='Baking preview…';
   try{
    const result=await X.bakeFrame({document:session.document,pixels:session.sheet.pixels,frameIndex:previewIndex,
     turntable:$('turntableOn').checked,codec:env.FxShieldExport,deflate:env.sheetLabDeflate});
    save(result.bytes,result.name);status('Exported '+result.name);return true;
   }catch(e){status(e.message,true);return false;}
   finally{busy=false;$('exportProgress').textContent='';}
  }
  function readExportSize(){
   const width=Number($('exportWidth').value),height=Number($('exportHeight').value);
   if(!Number.isSafeInteger(width)||width<1||width>4096)throw Error('Invalid preview width');
   if(!Number.isSafeInteger(height)||height<1||height>4096)throw Error('Invalid preview height');
   return {width,height};
  }
  async function exportDeveloper(){
   if(busy||waiting())return false;
   let width,height;
   try{
    ({width,height}=readExportSize());
    if(!env.FxSheetLabDeveloper)throw Error('Developer handoff unavailable');
   }catch(e){status(e.message,true);return false;}
   busy=true;
   try{
    const data=JSON.parse($('developerData').textContent);
    const result=await env.FxSheetLabDeveloper.developer({document:session.document,sheet:session.sheet,sources:data.sources,
     licenses:data.licenses,codec:env.FxShieldExport,width,height,frameIndex:previewIndex});
    save(result.zip,'sheet-lab-developer.zip');status('Exported developer ZIP');return true;
   }catch(e){status(e.message,true);return false;}
   finally{busy=false;}
  }
  // Applies `produce()` as the new session unless the editor was destroyed or a newer replacement started meanwhile.
  // Resolves to the produced value, or null when the result was discarded. An error of the newest replacement
  // propagates to the caller; a stale or post-destroy error is dropped without touching state.
  async function replaceSession(produce,message,report){
   const ticket=++epoch;pending=ticket;let applied=false;
   try{
    const next=await produce();
    if(dead||ticket!==epoch)return null;
    session=H.createSession(next);
    selectedClip=null;previewIndex=0;memo={doc:null,sheet:null,variant:null,palette:null};
    refresh();status(message(next));
    applied=true;
    return next;
   }catch(e){
    if(dead||ticket!==epoch)return null;
    if(report)report(e);                 // reported before `ready` settles, so ready=false implies the error is on screen
    throw e;
   }finally{
    if(pending===ticket)pending=0;
    if(ticket===epoch)settleReady(applied&&!dead);
   }
  }
  const decodeSheet=(name,getBytes)=>async()=>{const sheet=await H.ingestSheet({bytes:await getBytes(),name});return {sheet,document:H.createDocument({sheet})};};
  async function loadSheet(bytes,name){
   const next=await replaceSession(decodeSheet(name,()=>bytes),()=>'Loaded '+name);
   return next&&next.sheet;
  }
  function renderFixtures(){
   const host=$('fixtureSelect');host.replaceChildren();
   for(const name of Object.keys(fixtures)){
    const option=el('option');option.value=name;option.textContent=name;host.append(option);
   }
  }
  async function loadFixture(name){
   const key=name||$('fixtureSelect').value||Object.keys(fixtures)[0],base64=fixtures[key];
   if(!base64)throw Error('Unknown fixture '+key);
   const binary=atob(base64),bytes=new Uint8Array(binary.length);
   for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
   return loadSheet(bytes,key);
  }
  // The demo sheet is materialised as a real encoded PNG (existing FxShieldExport.encodePng with a deterministic stored
  // deflate -> ingestSheet -> demo parameters), so its source digest is the SHA-256 of the file a Developer ZIP ships.
  async function materialisedDemo(){
   if(!env.FxShieldExport||typeof env.FxShieldExport.encodePng!=='function')throw Error('PNG encoder unavailable');
   const synthetic=H.syntheticSheet();
   const bytes=await env.FxShieldExport.encodePng({pixels:synthetic.pixels,width:synthetic.file.width,height:synthetic.file.height,alpha:'straight'},async raw=>X.storedDeflate(raw));
   return H.demoFor(await H.ingestSheet({bytes,name:synthetic.name}));
  }
  // true = applied, 'superseded' = a newer load owns the editor now, false = failed or destroyed.
  async function loadDemo(message='Loaded demo sheet'){
   try{
    const next=await replaceSession(materialisedDemo,()=>message,e=>status('Demo sheet could not be prepared: '+e.message,true));
    return next?true:(dead?false:'superseded');
   }catch{
    return false;
   }
  }
  function setPreview(index){
   const count=session.document.metadata.frameCount;
   previewIndex=Math.max(0,Math.min(count-1,Number(index)||0));
   renderFrameLabel();paintPreview();renderTurntable();
  }
  function destroy(){
   if(dead)return;
   dead=true;settleReady(false);
  }

  $('sheetFile').onchange=()=>{
   const file=$('sheetFile').files&&$('sheetFile').files[0];
   if(!file)return;
   // The ticket is taken here, synchronously, before the file is read.
   return replaceSession(decodeSheet(file.name,async()=>new Uint8Array(await file.arrayBuffer())),()=>'Loaded '+file.name,e=>status(e.message,true))
    .then(()=>{},()=>{});
  };
  $('loadFixture').onclick=()=>{loadFixture().catch(e=>status(e.message,true));};
  $('loadDemo').onclick=()=>{loadDemo();};
  $('detectGrid').onclick=detectGrid;
  $('applyGrid').onclick=applyGrid;
  $('addClip').onclick=addClip;
  $('addRule').onclick=addRule;
  $('clearRules').onclick=clearRules;
  $('undo').onclick=undo;
  $('redo').onclick=redo;
  $('exportJson').onclick=exportJson;
  $('exportPng').onclick=exportPng;
  $('exportFramePng').onclick=exportFramePng;
  $('exportDeveloper').onclick=exportDeveloper;
  $('frameIndex').oninput=()=>setPreview(Number($('frameIndex').value));
  $('yaw').oninput=()=>run('turntable',document=>H.setTurntable(document,{yaw:Number($('yaw').value)}),{merge:true});
  $('pitch').oninput=()=>run('turntable',document=>H.setTurntable(document,{pitch:Number($('pitch').value)}),{merge:true});
  $('turntableOn').onchange=()=>{paintPreview();renderTurntable();};

  renderFixtures();refresh();status('Preparing demo sheet…');
  loadDemo('Ready');
  return Object.freeze({
   ready,destroy,loadSheet,loadFixture,loadDemo,detectGrid,applyGrid,addClip,addRule,clearRules,undo,redo,
   setPreview,exportJson,exportPng,exportFramePng,exportDeveloper,
   get document(){return session.document;},get session(){return session;},get selection(){return selectedClip;},
   get previewIndex(){return previewIndex;}
  });
 }
 return {mount};
});
