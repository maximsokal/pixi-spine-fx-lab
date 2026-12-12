// ICE-01: offline editor. One compiled plan feeds preview, PNG bake and both
// developer ZIPs; no network access and no second sampling path.
(function(){
 'use strict';
 const $=id=>document.getElementById(id),S=FxFreezeSpread,U=FxFreezeSpreadAuthoring,R=FxFreezeSpreadRuntime,X=FxFreezeSpreadExport,E=FxFreezeSpreadExportUi,D=FxFreezeSpreadDeveloper,Codec=FxShieldExport,P=globalThis.PIXI;
 const clone=v=>JSON.parse(JSON.stringify(v)),LAYERS=['frost','branches','mist'];
 const IDS=['backend','background','zoom','play','reverse','reset','demo','files','load','layer','layerEnabled','curveKey','apply','defaults','cropX','cropY','cropWidth','cropHeight','exportFrames'];
 let cfg=S.defaults(),plan=null,preview=null,gpu=null,sourceBytes=null,sourceName='demo',time=0,playing=false,direction=1,previous=null,busy=false,controller=null,drag=null,zoomed=false;
 const status=(m,error=false)=>{$('status').textContent=m;$('status').dataset.error=String(error);};
 const layer=()=>$('layer').value,index=()=>Math.min(39,Math.max(0,Math.round(time*60)));
 function play(v){playing=v;previous=null;$('play').textContent=v?'Pause':'Play';}
 function lock(v){
  busy=v;for(const id of IDS)$(id).disabled=v;
  for(const el of document.querySelectorAll('#globalControls input,#globalControls select,#layerControls input,#layerControls select,#palettes input,#curve input,#curve select,#curve button'))el.disabled=v;
  $('cancelExport').disabled=!v;$('exportPng').disabled=$('exportWebgl').disabled=$('exportWebgpu').disabled=v||!plan;
 }
 function download(bytes,name){const url=URL.createObjectURL(new Blob([bytes],{type:'application/zip'})),a=document.createElement('a');try{a.href=url;a.download=name;a.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}}
 function applyZoom(){const surface=$('surface');surface.style.width=(plan?plan.width:512)*Number($('zoom').value)/100+'px';surface.style.maxWidth='none';}
 // Fit the surface for a newly compiled plan. An applied edit (keepZoom) keeps a Zoom the artist chose; a new source or the
 // first start fits the surface as before and forgets the chosen zoom.
 function resize(keepZoom=false){const surface=$('surface');surface.style.aspectRatio=plan.width+' / '+plan.height;if(keepZoom&&zoomed){applyZoom();return;}zoomed=false;surface.style.width=Math.min(plan.width,512)+'px';}
 function handle(){
  const h=$('handle'),l=cfg.layers[layer()];h.hidden=!plan;if(!plan)return;
  h.style.left=Math.max(0,Math.min(plan.width-1,l.x))/plan.width*100+'%';h.style.top=Math.max(0,Math.min(plan.height-1,l.y))/plan.height*100+'%';
 }
 function show(f){
  if(!plan)return;const i=Math.max(0,Math.min(39,f)),sample=preview.draw(i);time=i/60;
  if(gpu)try{gpu.preview.draw(i);}catch(e){status(e.message,true);}
  $('frame').value=i;$('frameLabel').textContent=i+' / 39';
  $('stats').textContent='step '+sample.step+' · coverage '+sample.coverageProgress.toFixed(3)+' · branches '+sample.layers.branches.count+' · mist '+sample.layers.mist.count+' · '+plan.width+'×'+plan.height+' · CPU sampling';
  $('diagnostics').textContent=plan.diagnostics.transparentOrigin?'Transparent origin: no growth from the origin.':((plan.diagnostics.clampedOrigin?'Origin clamped into the raster.':'')+(plan.diagnostics.nuclei?' '+plan.diagnostics.nuclei+' seeded nuclei.':'')).trim();
  handle();
 }
 // Pixi displays the same CPU-sampled plan on the selected backend; it never
 // becomes a second sampling path. A failed request falls back only when Pixi
 // reports another real backend, and the label always records the actual one.
 async function initGpu(requested){
  if(!plan)return;
  const old=gpu;gpu=null;
  if(old){try{old.preview.destroy();old.app.destroy(true,{children:true});}catch{}}
  $('canvas').hidden=false;$('actual').textContent='Initializing…';
  if(!P){$('actual').textContent='unavailable (Pixi missing)';return;}
  try{
   const info=await R.initApplication({PIXI:P,backend:requested,width:plan.width,height:plan.height});
   const pixi=R.createPixiPreview({PIXI:P,app:info.app,plan});
   info.app.canvas.dataset.role='gpu';
   $('surface').prepend(info.app.canvas);
   gpu={app:info.app,preview:pixi,actual:info.actual,fallback:info.fallback};
   $('actual').textContent=info.actual+(info.fallback?' (fallback from '+requested+')':'');
   $('backend').value=info.actual;$('canvas').hidden=true;
  }catch(e){$('actual').textContent='unavailable';throw e;}
 }
 async function operation(fn,message='Ready'){
  if(busy)return false;let success=false;play(false);lock(true);controller=new AbortController();
  try{await fn(controller.signal);if(message)status(message);success=true;return true;}
  catch(e){status(e.message,true);return false;}
  finally{controller=null;lock(false);if(success)refresh();}
 }
 async function demoPng(){return Codec.encodePng({pixels:R.demoRgba(512,512),width:512,height:512,alpha:'straight'});}
 async function applySettings(next,message='Settings applied'){
  return operation(async()=>{
   if(!sourceBytes)sourceBytes=await demoPng();
   const compiled=await S.compile(sourceBytes,S.normalize(next));
   cfg=compiled.settings;plan=compiled;preview=R.createPreview({canvas:$('canvas'),plan});resize(true);await initGpu($('backend').value);show(index());
  },message);
 }
 const edit=fn=>{const next=clone(cfg);fn(next);return applySettings(next);};
 function change(next){try{S.normalize(next);}catch(e){status(e.message,true);return false;}return applySettings(next);}
 async function rebuild(message='Ready'){
  return operation(async()=>{
   if(!sourceBytes)sourceBytes=await demoPng();
   const compiled=await S.compile(sourceBytes,cfg);
   cfg=compiled.settings;plan=compiled;preview=R.createPreview({canvas:$('canvas'),plan});resize();await initGpu($('backend').value);show(index());
  },message);
 }
 function field(host,key,value,range,fn,choices){
  const l=document.createElement('label'),el=document.createElement(choices?'select':'input');l.textContent=key;el.dataset.key=key;el.setAttribute('aria-label',key);
  if(choices){for(const v of choices)el.add(new Option(v,v));el.value=value;}
  else if(range){el.type='number';[el.min,el.max,el.step]=range;el.value=value;}
  else if(typeof value==='boolean'){el.type='checkbox';el.checked=value;}
  else{el.type='text';el.value=value;}
  el.disabled=busy;
  el.onchange=()=>{if(range&&(!el.value.trim()||!el.validity.valid)){status('Invalid '+key,true);refresh();return;}return fn(range?Number(el.value):el.type==='checkbox'?el.checked:el.value);};
  l.append(el);host.append(l);
 }
 function controls(){
  const g=$('globalControls');g.replaceChildren();
  for(const group of [...new Set(S.PARAMETERS.map(p=>p.controlGroup))]){
   const h=document.createElement('div');h.className='group';h.textContent=group;g.append(h);
   for(const p of S.PARAMETERS.filter(v=>v.controlGroup===group))field(g,p.key,cfg[p.key],p.type==='enum'?null:[p.min,p.max,p.step],v=>edit(c=>{c[p.key]=v;}),p.choices);
  }
  const l=cfg.layers[layer()];$('layerEnabled').checked=l.enabled;
  const lc=$('layerControls');lc.replaceChildren();
  field(lc,'x',l.x,[0,plan?plan.width-1:16384,1],v=>edit(c=>{c.layers[layer()].x=v;}));
  field(lc,'y',l.y,[0,plan?plan.height-1:16384,1],v=>edit(c=>{c.layers[layer()].y=v;}));
  field(lc,'timeOffset',l.timeOffset,[-3600,3600,1],v=>edit(c=>{c.layers[layer()].timeOffset=v;}));
  field(lc,'seed',l.seed,[-2147483648,2147483647,1],v=>edit(c=>{c.layers[layer()].seed=v;}));
  $('preset').value=JSON.stringify(cfg,null,2);
 }
 function curves(){
  const key=$('curveKey').value,host=$('curve');host.replaceChildren();
  FxCurveEditor.mount(host,{curve:cfg.curves[key],idPrefix:'freezeCurve',getFrameCount:()=>39,isLocked:()=>busy,onScrub:u=>{if(!busy&&plan)show(Math.round(u*39));},onChange:v=>edit(c=>{c.curves[key]=v;})});
 }
 function palettes(){
  const host=$('palettes');host.replaceChildren();
  for(const spec of S.PALETTES){
   const row=document.createElement('div');row.className='palette';const label=document.createElement('span');label.textContent=spec.key;row.append(label);
   for(const [i,stop] of cfg.palettes[spec.key].entries()){
    const input=document.createElement('input');input.type='color';input.value=stop;input.dataset.key=spec.key+'.'+i;input.setAttribute('aria-label',spec.key+' stop '+i);input.disabled=busy;
    input.onchange=()=>edit(c=>{c.palettes[spec.key][i]=input.value;});row.append(input);
   }
   host.append(row);
  }
 }
 function refresh(){controls();curves();palettes();handle();}
 $('layerEnabled').onchange=()=>edit(c=>{c.layers[layer()].enabled=$('layerEnabled').checked;});
 $('backend').onchange=()=>{if(busy)return;return operation(async()=>{await initGpu($('backend').value);},'Backend ready');};
 $('layer').onchange=()=>{controls();handle();};
 $('curveKey').onchange=curves;
 $('background').onchange=()=>{$('surface').className=$('background').value;};
 $('zoom').oninput=()=>{zoomed=true;applyZoom();};
 $('demo').onclick=()=>{sourceBytes=null;sourceName='demo';$('assetLabel').textContent='Demo silhouette · 512×512';rebuild('Demo silhouette loaded');};
 $('files').onchange=()=>{};
 $('load').onclick=()=>{
  let picked;try{picked=U.collectPng($('files').files);}catch(e){status(e.message,true);return;}
  picked.file.arrayBuffer().then(buffer=>{sourceBytes=new Uint8Array(buffer);sourceName=picked.name;$('assetLabel').textContent=picked.name+' · '+sourceBytes.length+' bytes';return rebuild('Silhouette loaded');}).catch(e=>status(e.message,true));
 };
 $('apply').onclick=()=>{try{change(JSON.parse($('preset').value));}catch(e){status(e.message,true);}};
 $('defaults').onclick=()=>change(S.defaults());
 $('play').onclick=()=>{if(!plan||busy)return;if(playing){play(false);return;}if(index()>=39)show(0);play(true);};
 $('reverse').onclick=()=>{if(!plan||busy)return;direction=-1;if(index()===0)show(39);play(true);};
 $('reset').onclick=()=>{if(plan){play(false);direction=1;show(0);}};
 $('frame').oninput=()=>{if(plan)show(Number($('frame').value));};
 const h=$('handle');
 h.onpointerdown=e=>{if(busy||!plan)return;play(false);const q=U.pointerToRaster(e,$('surface'),plan),l=cfg.layers[layer()];h.setPointerCapture(e.pointerId);drag={id:e.pointerId,layer:layer(),dx:l.x-q.x,dy:l.y-q.y,target:null};};
 h.onpointermove=e=>{
  if(busy||drag?.id!==e.pointerId||!plan)return;const q=U.pointerToRaster(e,$('surface'),plan),x=q.x+drag.dx,y=q.y+drag.dy;drag.target=U.dragOrigin(cfg.layers[drag.layer],x,y,plan.width,plan.height);
  h.style.left=drag.target.x/plan.width*100+'%';h.style.top=drag.target.y/plan.height*100+'%';
 };
 h.onpointerup=e=>{if(drag?.id!==e.pointerId)return;const d=drag;drag=null;if(!d.target){handle();return;}return edit(c=>{c.layers[d.layer].x=d.target.x;c.layers[d.layer].y=d.target.y;});};
 h.onpointercancel=h.onlostpointercapture=()=>{drag=null;handle();};
 h.onkeydown=e=>{
  const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!d||busy||!plan)return;e.preventDefault();
  const l=cfg.layers[layer()],step=e.shiftKey?10:1;return edit(c=>{const t=c.layers[layer()];t.x=Math.max(0,Math.min(plan.width-1,l.x+d[0]*step));t.y=Math.max(0,Math.min(plan.height-1,l.y+d[1]*step));});
 };
 const exportFields={x:'cropX',y:'cropY',width:'cropWidth',height:'cropHeight',frames:'exportFrames'};
 const readExport=()=>E.readSpec(Object.fromEntries(Object.entries(exportFields).map(([k,id])=>[k,$(id).value])),plan.width,plan.height,40);
 $('cancelExport').onclick=()=>controller?.abort();
 $('exportPng').onclick=()=>operation(async signal=>{
  const spec=readExport(),total=spec.frameCount;$('exportProgress').hidden=false;$('exportProgress').max=total;$('exportProgress').value=0;
  try{const result=await X.bakeSequence(plan,{...spec,signal,progress:n=>{$('exportProgress').value=n;$('exportCount').textContent=n+' / '+total;},yieldFrame:()=>new Promise(r=>setTimeout(r,0))});if(signal.aborted)throw Error('Cancelled');download(result.zip,'Freeze-Spread-PNG.zip');}
  finally{$('exportProgress').hidden=true;}
 },'PNG sequence exported');
 function developer(target){
  return operation(async signal=>{
   const spec=readExport();
   const result=await D.developer({target,settings:cfg,previewSeconds:time,crop:spec.crop,frameCount:spec.frameCount,sourcePng:sourceName==='demo'?null:sourceBytes,sourceName:sourceName==='demo'?'source.png':sourceName,sources:Object.fromEntries(D.FILES.map(n=>[n,$(n).textContent])),licenses:$('runtimeLicenses').textContent,makeZip:Codec.makeZip,signal});
   if(signal.aborted)throw Error('Cancelled');download(result.zip,'Freeze-Spread-'+target+'.zip');
  },'Developer ZIP exported');
 }
 $('exportWebgl').onclick=()=>developer('webgl');$('exportWebgpu').onclick=()=>developer('webgpu');
 function tick(now){requestAnimationFrame(tick);if(!playing||busy){previous=null;return;}if(previous===null){previous=now;return;}if(now-previous<1000/60)return;previous=now;const next=Math.max(0,Math.min(39,index()+direction));if(next===index()){play(false);return;}show(next);}
 refresh();rebuild().then(()=>{status('Ready');});requestAnimationFrame(tick);
 // Read-only audit handle: the harness proves the GPU canvas is the same sampled
 // plan as the CPU reference without a second sampling path.
 globalThis.__freezeAudit=Object.freeze({backend:()=>gpu?gpu.actual:null,
  readback:()=>gpu?gpu.preview.readback():Promise.resolve(null),
  capture:()=>gpu?gpu.preview.capture():Promise.resolve(null)});
})();
