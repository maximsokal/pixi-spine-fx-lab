#!/usr/bin/env node
'use strict';
// BUG-018 behavioural regression: real DOM controls of the Water Ripples editor must
// reach the live model and the PixiJS renderer. Assertions are on application state
// and on the transparent FX buffer (RipplesEditor.extractBytes, 512x512 straight
// RGBA8, no Spine model) compared against control images rendered WITHOUT the
// disabled emitter. The exported runtime is executed from the real developer-ZIP
// entries in a separate page. Source text is never inspected.
//
// Usage: node scripts/test_ripples_emitter_toggle.cjs [webgl2|webgpu]
// Env:   RIPPLES_HTML      editor HTML to test (default assets/Water_Ripples_Lab.html)
//        FX_GPU_MODE       software (default) | hardware (asserts a real, non-fallback GPU)
//        PLAYWRIGHT_MODULE, BROWSER_EXECUTABLE   as in the other browser tests
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),
 http=require('node:http');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const P=require('./fx_visual_png.cjs'),root=path.resolve(__dirname,'..');
const backend=process.argv[2]||'webgl2',hardware=process.env.FX_GPU_MODE==='hardware';
const htmlPath=path.resolve(process.env.RIPPLES_HTML||path.join(root,'assets/Water_Ripples_Lab.html'));
const FRAME=21; // rings are clearly on screen at frame 21 of the default one-shot

const gpuArgs=hardware?['--use-angle=d3d11','--ignore-gpu-blocklist','--disable-gpu-sandbox',
  '--enable-features=WebGPUService','--enable-unsafe-webgpu','--enable-webgl']:
 (backend==='webgpu'?['--enable-unsafe-webgpu']:
  ['--use-gl=angle','--use-angle=swiftshader','--enable-webgl']);

const PROBE=async()=>{
 const o={};
 try{const a=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});
  o.webgpu=a?{vendor:a.info.vendor,architecture:a.info.architecture,
   description:a.info.description,isFallbackAdapter:!!a.isFallbackAdapter}:null}
 catch(e){o.webgpu='error: '+e.message}
 const gl=document.createElement('canvas').getContext('webgl2');
 if(gl){const x=gl.getExtension('WEBGL_debug_renderer_info');
  o.webgl={vendor:gl.getParameter(x?x.UNMASKED_VENDOR_WEBGL:gl.VENDOR),
   renderer:gl.getParameter(x?x.UNMASKED_RENDERER_WEBGL:gl.RENDERER)}}
 else o.webgl=null;
 return o;
};

// ---- exported-runtime host: serves the real developer-ZIP entries over HTTP -------
function startServer(pkgFiles,pixiScripts){
 const page='<!doctype html><meta charset="utf-8"><body>'+
  pixiScripts.map(s=>'<script>'+s+'</script>').join('')+
  '<script type="module">'+
  "import {FxRipples,createRipples} from '/pkg/WaterRipples.mjs';"+
  'window.runExported=async({which,settings,steps})=>{'+
  " const app=new PIXI.Application();"+
  " await app.init({width:512,height:512,resolution:1,backgroundAlpha:0,"+
  "  preference:which==='webgpu'?'webgpu':'webgl',preferWebGLVersion:2,antialias:which==='webgl2'});"+
  " document.body.append(app.canvas);"+
  " const host=new PIXI.Container();app.stage.addChild(host);"+
  " const fx=createRipples({PIXI,app,host,settings:FxRipples.normalize(settings)});"+
  " const shot=async()=>{app.render();"+
  "  const uri=await app.renderer.extract.base64({target:app.stage,frame:new PIXI.Rectangle(0,0,512,512),format:'png'});"+
  "  const raw=Uint8Array.from(atob(uri.slice(uri.indexOf(',')+1)),c=>c.charCodeAt(0));"+
  "  const img=await createImageBitmap(new Blob([raw],{type:'image/png'}));"+
  "  const cv=document.createElement('canvas');cv.width=img.width;cv.height=img.height;"+
  "  const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);"+
  "  const d=ctx.getImageData(0,0,cv.width,cv.height);"+
  "  if(app.renderer.gl)for(let i=0;i<d.data.length;i+=4){const a=d.data[i+3];if(a===0||a===255)continue;"+
  "   for(let c=0;c<3;c++)d.data[i+c]=Math.min(255,Math.round(d.data[i+c]*255/a))}"+
  "  ctx.putImageData(d,0,0);"+
  "  const blob=await new Promise(r=>cv.toBlob(r,'image/png'));"+
  "  return Array.from(new Uint8Array(await blob.arrayBuffer()))};"+
  " const out=[];"+
  " for(const s of steps){"+
  "  if(s.configure)fx.configure(FxRipples.normalize(s.configure));"+
  "  fx.seek(s.seek);"+
  "  out.push({label:s.label,png:await shot(),"+
  "   hidden:[...fx.emitters].filter(([,o])=>!o.container.visible).map(([id])=>id)});"+
  " }"+
  " const actual=app.renderer.gl?'webgl':'webgpu';"+
  " fx.destroy();app.destroy(true);"+
  " return {actual,out};};"+
  'window.__exportedReady=true;</script>';
 const server=http.createServer((req,res)=>{
  const url=req.url.split('?')[0];
  if(url==='/'){res.writeHead(200,{'content-type':'text/html'});res.end(page);return}
  if(url==='/favicon.ico'){res.writeHead(204);res.end();return}
  if(url.startsWith('/pkg/')&&pkgFiles.has(url.slice(5))){
   res.writeHead(200,{'content-type':'text/javascript'});res.end(pkgFiles.get(url.slice(5)));return}
  res.writeHead(404);res.end('not found');
 });
 return new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server)));
}

async function run(){
 const browser=await chromium.launch({headless:true,
  ...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{}),
  args:['--no-sandbox',...gpuArgs]});
 const page=await browser.newPage({viewport:{width:1400,height:1080},
  acceptDownloads:true,offline:true});
 const errors=[],external=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 page.on('request',q=>{if(/^https?:/.test(q.url()))external.push(q.url())});
 const evidence={backendRequested:backend,gpuMode:hardware?'hardware':'software',
  editorHtml:path.relative(root,htmlPath).replaceAll('\\','/'),checks:{}};
 const ok=(name,detail=true)=>{evidence.checks[name]=detail};
 try{
  await page.goto(pathToFileURL(htmlPath).href);
  await page.waitForFunction(()=>typeof RipplesEditor!=='undefined'&&!!RipplesEditor.getApp(),
   null,{timeout:60000});
  if(backend!=='webgl2'){
   await page.selectOption('#backend',backend);
   await page.waitForFunction(w=>RipplesEditor.getActualBackend().actual===w,backend,{timeout:60000});
  }
  const actual=await page.evaluate(()=>RipplesEditor.getActualBackend());
  A.equal(actual.actual,backend,'no backend fallback: requested '+backend+' got '+actual.actual);
  A.equal(actual.pixi,'8.22.0');
  const probe=await page.evaluate(PROBE);
  evidence.backend=actual;evidence.adapter=probe;
  if(hardware){
   if(backend==='webgpu'){
    A.ok(probe.webgpu&&typeof probe.webgpu==='object','WebGPU adapter present');
    A.equal(probe.webgpu.isFallbackAdapter,false,'WebGPU adapter must not be a fallback');
    A.match(probe.webgpu.vendor,/nvidia/i,'WebGPU adapter vendor');
    const pixiAdapter=await page.evaluate(()=>{
     const g=RipplesEditor.getApp().renderer.gpu?.adapter;
     return g?{vendor:g.info.vendor,architecture:g.info.architecture,isFallbackAdapter:!!g.isFallbackAdapter}:null});
    A.ok(pixiAdapter,'Pixi WebGPU renderer exposes its adapter');
    A.match(pixiAdapter.vendor,/nvidia/i);A.equal(pixiAdapter.isFallbackAdapter,false);
    evidence.pixiAdapter=pixiAdapter;
   }else{
    A.match(probe.webgl.renderer,/nvidia/i,'WebGL renderer must be the NVIDIA GPU');
    A.doesNotMatch(probe.webgl.renderer,/swiftshader|llvmpipe|software/i);
    const pixiGl=await page.evaluate(()=>{
     const gl=RipplesEditor.getApp().renderer.gl,x=gl.getExtension('WEBGL_debug_renderer_info');
     return gl.getParameter(x.UNMASKED_RENDERER_WEBGL)});
    A.match(pixiGl,/nvidia/i,'Pixi context renderer');evidence.pixiGlRenderer=pixiGl;
   }
  }

  // The layer and anchor panels live in collapsed <details>; a user opens them first.
  await page.evaluate(()=>document.querySelectorAll('details').forEach(d=>{d.open=true}));
  // ---------- helpers ----------------------------------------------------------
  const get=()=>page.evaluate(()=>RipplesEditor.getSettings());
  const seekFrame=f=>page.evaluate(f=>{RipplesEditor.stop();RipplesEditor.seek(f/60)},f);
  const shot=async()=>{
   const bytes=Buffer.from(await page.evaluate(async()=>Array.from(await RipplesEditor.extractBytes())));
   const img=P.decodePng(bytes);A.equal(img.width,512);A.equal(img.height,512);return img};
  const drawnPixels=img=>{const c=P.countAlpha(img);return c.partial+c.opaque};
  const diff=(a,b)=>P.comparePixels(a,b,{step:1,channelTolerance:0}).changedPixels;
  const setSettings=c=>page.evaluate(c=>RipplesEditor.setSettings(c),c);
  const clone=o=>JSON.parse(JSON.stringify(o));
  // Meshes that are genuinely drawn: visible, non-zero alpha, all ancestors visible.
  const drawn=id=>page.evaluate(id=>{
   const fx=RipplesEditor.getFx(),owner=fx.emitters.get(id);
   if(!owner)return {drawn:0,total:0,missing:true};
   let drawn=0,total=0;
   const walk=(n,ok)=>{
    const vis=ok&&n.visible!==false&&n.renderable!==false&&n.alpha!==0;
    if(n.geometry){total++;if(vis)drawn++}
    for(const c of n.children||[])walk(c,vis);
   };
   walk(owner.container,fx.owned.visible!==false);
   return {drawn,total};
  },id);
  const emitterStates=async()=>Object.fromEntries((await get()).emitters.map(
   e=>[e.id,{enabled:e.enabled,visible:e.visible}]));
  const checked=sel=>page.locator(sel).isChecked();
  const setNumber=async(sel,value)=>{
   await page.locator(sel).fill(String(value));await page.locator(sel).dispatchEvent('change');
  };
  const pick=async id=>{await page.selectOption('#emitterSelect',id)};

  // ---------- 1. single emitter: controls rendered without the emitter -----------
  await seekFrame(FRAME);
  const base0=await get();
  A.equal(base0.emitters.length,1);
  const id1=base0.emitters[0].id;
  const baseline=await shot();
  A.ok(drawnPixels(baseline)>300,'baseline rings are drawn');
  const bd=await drawn(id1);A.ok(bd.drawn>0,'baseline has drawn meshes');
  const noEmitter=clone(base0);noEmitter.emitters=[];
  await setSettings(noEmitter);await seekFrame(FRAME);
  const control0=await shot();
  A.equal(drawnPixels(control0),0,'control without emitters is fully transparent');
  await setSettings(base0);await seekFrame(FRAME); // rebuilds controls (stale-ref scenario)
  A.equal(diff(await shot(),baseline),0,'settings round trip is bit-identical');

  for(const key of ['enabled','visible']){
   const sel='#emitter-'+key;
   await page.locator(sel).click();
   A.equal(await checked(sel),false);
   A.equal((await get()).emitters[0][key],false,key+': model must follow the checkbox');
   const off=await shot();
   A.equal(drawnPixels(off),0,key+'=false leaves no drawn pixels');
   A.equal(diff(off,control0),0,key+'=false equals the control without the emitter');
   const dm=await drawn(id1);A.equal(dm.drawn,0,key+'=false: no mesh is actually drawn');
   for(const f of [0,19,38]){await seekFrame(f);
    A.equal(drawnPixels(await shot()),0,key+'=false stays empty at frame '+f)}
   await seekFrame(FRAME);
   await page.locator(sel).click();
   A.equal(await checked(sel),true);A.equal((await get()).emitters[0][key],true);
   A.equal(diff(await shot(),baseline),0,key+' re-enabled is bit-identical to baseline');
   A.ok((await drawn(id1)).drawn>0,key+' re-enabled draws meshes again');
  }
  ok('single-emitter enabled/visible toggles');

  // ---------- 2. Play/Pause, scrub and Reset with the emitter off ------------------
  await page.locator('#emitter-enabled').click();
  A.equal((await get()).emitters[0].enabled,false);
  await seekFrame(0);
  await page.locator('#frame').fill('30');await page.locator('#frame').dispatchEvent('change');
  A.equal(drawnPixels(await shot()),0,'scrubbing via #frame stays empty');
  if(!(await page.evaluate(()=>RipplesEditor.getPlaying())))await page.locator('#play').click();
  A.equal(await page.evaluate(()=>RipplesEditor.getPlaying()),true,'playback running');
  await page.waitForTimeout(250);
  A.equal((await get()).emitters[0].enabled,false,'ticker redraw must not resurrect the emitter');
  await page.evaluate(()=>RipplesEditor.stop());
  await seekFrame(FRAME);
  A.equal(drawnPixels(await shot()),0,'empty after Play/Pause with emitter off');
  // toggle ON while playing, after ticker redraws
  if(!(await page.evaluate(()=>RipplesEditor.getPlaying())))await page.locator('#play').click();
  await page.waitForTimeout(150);
  await page.locator('#emitter-enabled').click();
  await page.waitForTimeout(150);
  A.equal((await get()).emitters[0].enabled,true,'toggle during playback reaches the model');
  await seekFrame(FRAME);
  A.equal(diff(await shot(),baseline),0,'re-enabled during playback matches baseline');
  // toggle OFF during playback
  if(!(await page.evaluate(()=>RipplesEditor.getPlaying())))await page.locator('#play').click();
  await page.waitForTimeout(100);
  await page.locator('#emitter-visible').click();
  await page.waitForTimeout(100);
  A.equal((await get()).emitters[0].visible,false);
  await seekFrame(FRAME);A.equal(drawnPixels(await shot()),0);
  await page.locator('#reset').click(); // timeline Reset: time 0, playback stopped
  A.equal(await page.evaluate(()=>RipplesEditor.getTime()),0);
  A.equal(await page.evaluate(()=>RipplesEditor.getPlaying()),false);
  A.equal((await get()).emitters[0].visible,false,'timeline Reset keeps the emitter setting');
  A.equal(await checked('#emitter-visible'),false);
  await page.locator('#defaults').click(); // settings Reset
  A.equal((await get()).emitters[0].visible,true,'settings Reset restores defaults');
  A.equal(await checked('#emitter-visible'),true);
  await seekFrame(FRAME);A.ok(drawnPixels(await shot())>300);
  ok('timeline, Play/Pause and both Reset buttons');

  // ---------- 3. preset save -> load round trip -------------------------------------
  await seekFrame(FRAME);
  await page.locator('#emitter-enabled').click();
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#savePreset').click()]);
  const saved=JSON.parse(fs.readFileSync(await download.path(),'utf8'));
  A.equal(saved.settings.emitters[0].enabled,false,'saved preset carries enabled=false');
  await page.locator('#defaults').click();
  A.equal((await get()).emitters[0].enabled,true);
  await page.setInputFiles('#presetFile',{name:'off.json',mimeType:'application/json',
   buffer:Buffer.from(JSON.stringify(saved))});
  await page.waitForFunction(()=>RipplesEditor.getSettings().emitters[0].enabled===false);
  A.equal(await checked('#emitter-enabled'),false,'loaded preset restores the checkbox');
  await seekFrame(FRAME);A.equal(diff(await shot(),control0),0,'loaded preset renders no rings');
  await page.locator('#defaults').click();
  ok('preset round trip');

  // ---------- 4. several emitters stay independent ------------------------------------
  await page.locator('#addEmitter').click();
  const two=await get();A.equal(two.emitters.length,2);
  const id2=two.emitters[1].id;A.notEqual(id1,id2);
  A.equal(await page.inputValue('#emitterSelect'),id2,'new emitter is selected');
  await setNumber('#emitter-x',70);await setNumber('#emitter-y',-30);
  A.equal((await get()).emitters[1].x,70,'edit lands in the selected (new) emitter');
  A.equal((await get()).emitters[0].x,0,'edit must not leak into the first emitter');
  await seekFrame(FRAME);
  const both=await get(),withBoth=await shot();
  const only=keep=>{const c=clone(both);c.emitters=c.emitters.filter(e=>e.id===keep);return c};
  const renderControl=async c=>{await setSettings(c);await seekFrame(FRAME);return shot()};
  const only1=await renderControl(only(id1)),only2=await renderControl(only(id2));
  const none=await renderControl({...clone(both),emitters:[]});
  A.equal(drawnPixels(none),0);
  A.ok(drawnPixels(only1)>0&&drawnPixels(only2)>0);
  A.ok(diff(only1,only2)>0,'the two emitters draw different pictures');
  await setSettings(both);await seekFrame(FRAME);
  A.equal(diff(await shot(),withBoth),0);
  // disable emitter 1 only -> picture equals "emitter 2 alone"
  await pick(id1);
  await page.locator('#emitter-enabled').click();
  A.deepEqual(await emitterStates(),{[id1]:{enabled:false,visible:true},[id2]:{enabled:true,visible:true}});
  A.equal(diff(await shot(),only2),0,'#1 off == emitter #2 alone');
  A.equal((await drawn(id1)).drawn,0);A.ok((await drawn(id2)).drawn>0);
  // switch to #2 and back, edits must follow the selection
  await pick(id2);await page.locator('#emitter-visible').click();
  A.deepEqual(await emitterStates(),{[id1]:{enabled:false,visible:true},[id2]:{enabled:true,visible:false}});
  A.equal(drawnPixels(await shot()),0,'both emitters off -> transparent');
  await pick(id1);await page.locator('#emitter-enabled').click();
  A.deepEqual(await emitterStates(),{[id1]:{enabled:true,visible:true},[id2]:{enabled:true,visible:false}});
  A.equal(diff(await shot(),only1),0,'#2 hidden == emitter #1 alone');
  await pick(id2);await page.locator('#emitter-visible').click();
  A.equal(diff(await shot(),withBoth),0,'both back on == original pair, bit-identical');
  // duplicate: the copy is selected and toggling it must not touch the source
  await page.locator('#removeEmitter').click(); // delete #2 -> #1 selected
  A.equal(await page.inputValue('#emitterSelect'),id1);
  A.equal((await get()).emitters.length,1);
  await page.locator('#emitter-enabled').click();
  A.deepEqual(await emitterStates(),{[id1]:{enabled:false,visible:true}},'toggle after delete hits the survivor');
  await page.locator('#emitter-enabled').click();
  await page.locator('#duplicateEmitter').click();
  const dup=(await get()).emitters;A.equal(dup.length,2);
  const idDup=dup[1].id;A.equal(await page.inputValue('#emitterSelect'),idDup);
  await page.locator('#emitter-enabled').click();
  A.deepEqual(await emitterStates(),{[id1]:{enabled:true,visible:true},[idDup]:{enabled:false,visible:true}},
   'toggle after duplicate hits only the copy');
  // recreated controls: setSettings rebuilds the panels
  await setSettings(await get());
  A.equal(await page.inputValue('#emitterSelect'),idDup,'selection survives control recreation');
  await page.locator('#emitter-visible').click();
  A.deepEqual(await emitterStates(),
   {[id1]:{enabled:true,visible:true},[idDup]:{enabled:false,visible:false}},
   'toggle after control recreation hits only the selected emitter');
  await pick(id1);await page.locator('#emitter-visible').click();
  A.deepEqual(await emitterStates(),
   {[id1]:{enabled:true,visible:false},[idDup]:{enabled:false,visible:false}},
   'after re-selecting the first emitter only it changes');
  ok('multi-emitter independence, selection, delete, duplicate, rebuild');

  // ---------- 5. every emitter / layer control reaches the model ---------------------
  await page.locator('#defaults').click();
  const emitterFields=[['x',12],['y',-7],['rotation',15],['timeOffset',3],['seed',777]];
  for(const [k,v] of emitterFields){
   await setNumber('#emitter-'+k,v);
   A.equal((await get()).emitters[0][k],v,'#emitter-'+k+' must reach the model');
  }
  for(const layer of ['primary','secondary','highlights']){
   const L=async()=>(await get()).emitters[0].layers[layer];
   const flip=await L();
   await page.locator('#layer-'+layer).click();
   A.equal((await L()).enabled,!flip.enabled,'#layer-'+layer);
   await page.locator('#visible-'+layer).click();
   A.equal((await L()).visible,!flip.visible,'#visible-'+layer);
   for(const [k,v] of [['x',5],['y',-4],['rotation',10],['timeOffset',2],['alpha',.5]]){
    await setNumber('#layer-'+layer+'-'+k,v);
    A.equal((await L())[k],v,'#layer-'+layer+'-'+k);
   }
   await page.selectOption('#layer-'+layer+'-blend','add');
   A.equal((await L()).blend,'add','#layer-'+layer+'-blend');
   await page.selectOption('#layer-'+layer+'-anchor-type','world');
   await page.selectOption('#layer-'+layer+'-anchor-space','local');
   A.equal((await L()).anchor.type,'world');A.equal((await L()).anchor.space,'local');
   for(const [k,v] of [['x',3],['y',4],['rotation',5]]){
    await setNumber('#layer-'+layer+'-anchor-'+k,v);
    A.equal((await L()).anchor[k],v,'#layer-'+layer+'-anchor-'+k);
   }
   for(const [k,v] of [['name','boneA'],['slot','slotA']]){
    await page.locator('#layer-'+layer+'-anchor-'+k).fill(v);
    await page.locator('#layer-'+layer+'-anchor-'+k).dispatchEvent('change');
    A.equal((await L()).anchor[k],v,'#layer-'+layer+'-anchor-'+k);
   }
  }
  ok('all emitter and layer controls reach the live model');
  await page.locator('#defaults').click();

  // pixels: a layer checkbox and an emitter offset must change the picture exactly like
  // the same settings applied through the API
  await seekFrame(FRAME);
  const ref=await get(),refShot=await shot();
  const layerOff=clone(ref);layerOff.emitters[0].layers.primary.enabled=false;
  const layerCtl=await renderControl(layerOff);
  const moved=clone(ref);moved.emitters[0].x=40;
  const movedCtl=await renderControl(moved);
  A.ok(diff(refShot,layerCtl)>0&&diff(refShot,movedCtl)>0);
  await setSettings(ref);
  await page.locator('#layer-primary').click();await seekFrame(FRAME);
  A.equal(diff(await shot(),layerCtl),0,'#layer-primary == API-applied control');
  await page.locator('#layer-primary').click();
  await setNumber('#emitter-x',40);await seekFrame(FRAME);
  A.equal(diff(await shot(),movedCtl),0,'#emitter-x == API-applied control');
  ok('layer and offset controls match API-applied controls');
  await page.locator('#defaults').click();

  // ---------- 6. exported runtime, executed ------------------------------------------
  const html=fs.readFileSync(htmlPath,'utf8');
  const cut=html.indexOf('id="fxCurveCore"');
  const pixiScripts=[...html.slice(0,cut).matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
  A.ok(pixiScripts.some(s=>s.includes('PIXI')),'found the embedded Pixi runtime');
  const target=backend==='webgpu'?'webgpu':'webgl';
  await seekFrame(FRAME);
  const enabledSettings=await get();
  const disabledSettings=clone(enabledSettings);disabledSettings.emitters[0].enabled=false;
  const pack=await page.evaluate(async t=>{
   const p=await RipplesExports.buildPackage(t);
   return {preset:p.preset,entries:p.entries.filter(e=>/\.mjs$/.test(e.name))
    .map(e=>({name:e.name,data:e.data}))};
  },target);
  const pkgFiles=new Map(pack.entries.map(e=>[e.name,e.data]));
  A.ok(pkgFiles.has('WaterRipples.mjs')&&pkgFiles.has('FxRipples.mjs'));
  A.deepEqual(pack.preset.settings,enabledSettings,'package embeds the editor settings');
  const server=await startServer(pkgFiles,pixiScripts);
  const port=server.address().port;
  const page2=await browser.newPage({viewport:{width:600,height:600}});
  const errors2=[];page2.on('pageerror',e=>errors2.push(e.message));
  page2.on('console',m=>{if(m.type()==='error')errors2.push(m.text())});
  try{
   await page2.goto('http://127.0.0.1:'+port+'/');
   await page2.waitForFunction(()=>window.__exportedReady===true,null,{timeout:30000});
   const decode=a=>P.decodePng(Buffer.from(a));
   const run=(settings,steps)=>page2.evaluate(a=>window.runExported(a),
    {which:backend,settings,steps});
   // (a) exported package with the emitter DISABLED
   const offRun=await run(disabledSettings,[{seek:FRAME/60,label:'off21'},
    {seek:0,label:'off0'},{seek:38/60,label:'off38'}]);
   A.equal(offRun.actual,target==='webgpu'?'webgpu':'webgl','exported runtime backend');
   for(const o of offRun.out)A.equal(drawnPixels(decode(o.png)),0,'exported runtime disabled '+o.label);
   A.deepEqual(offRun.out[0].hidden,[id1],'exported runtime hides the disabled emitter');
   // (b) same instance: enable -> disable -> enable through configure(); then compare with
   // the editor's own enabled baseline captured at the same backend/time/settings
   const live=await run(enabledSettings,[{seek:FRAME/60,label:'on'},
    {configure:disabledSettings,seek:FRAME/60,label:'off'},
    {configure:enabledSettings,seek:FRAME/60,label:'on-again'}]);
   const [on,off,again]=live.out.map(o=>decode(o.png));
   A.ok(drawnPixels(on)>300,'exported runtime draws rings when enabled');
   A.equal(drawnPixels(off),0,'exported runtime configure(enabled=false) removes rings');
   A.equal(diff(off,control0),0,'exported disabled == editor control without the emitter');
   A.equal(diff(again,on),0,'exported re-enable is bit-identical');
   A.equal(diff(on,baseline),0,'exported runtime == editor render (same backend/seed/time)');
   evidence.exportedRuntime={backend:live.actual,enabledPixels:drawnPixels(on),disabledPixels:0};
   A.deepEqual(errors2,[],'exported-runtime page errors');
  }finally{await page2.close();server.close()}
  ok('exported runtime executed from developer-ZIP modules');

  A.deepEqual(errors,[],'editor page errors');
  A.deepEqual(external,[],'no external requests');
  console.log('PASS BUG-018 EMITTER TOGGLE '+JSON.stringify(evidence));
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e.stack||e);process.exitCode=1});
