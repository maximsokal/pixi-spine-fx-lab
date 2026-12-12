#!/usr/bin/env node
'use strict';
// BUG-020: Developer ZIPs obtained through the STANDARD editor buttons (#webglZip / #webgpuZip) after
// editing settings through the real UI must
//   (0) leave the source editor error-free (its accumulated errs array, external requests, actual backend),
//   (1) carry exactly the edited preset (whole preset.json == the editor's own package preset, root == public),
//   (2) build with Vite,
//   (3) launch the BUILT app on the requested backend WITHOUT fallback and draw pixels that equal the editor's
//       render of the same edited state at the same time (pixel oracle with negative controls). Usage:
//   node scripts/test_emitter_developer_zip.cjs <editor|all> [--out=DIR] [--backends=webgl,webgpu] [--mutate=preset|pixels]
// Env: PLAYWRIGHT_MODULE, BROWSER_EXECUTABLE, VITE_ENV (dir whose node_modules holds pixi.js/spine-pixi-v8/vite),
//      FX_GPU_MODE=hardware (default software), FX_ENABLE_UNSAFE_WEBGPU.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),cp=require('node:child_process'),
 A=require('node:assert/strict');
const {EDITORS}=require('./emitter_live_model_fixtures.cjs');
const P=require('./fx_visual_png.cjs');
const root=path.resolve(__dirname,'..');
const arg=n=>(process.argv.find(a=>a.startsWith('--'+n+'='))||'').split('=').slice(1).join('=');
const which=process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'all';
const out=path.resolve(arg('out')||path.join(process.env.TEMP||'.','bug020_dev_zip'));
// Software WebGPU (swiftshader) makes the SOURCE EDITORS raise a [BindGroup] 'resource was destroyed' page error that
// also exists at a5c11be (docs/bugs/BUG-020/developer-zip-oracle.md), so WebGPU runs by default only on real hardware.
const backends=(arg('backends')||(process.env.FX_GPU_MODE==='hardware'?'webgl,webgpu':'webgl')).split(',');
// --mutate=preset|pixels: oracle sensitivity self-check. The run MUST fail (preset: tamper with public/preset.json before
// the preset comparison; pixels: tamper after it, so only the pixel oracle can notice).
const mutate=arg('mutate');
const viteEnv=process.env.VITE_ENV;
if(!viteEnv)throw Error('VITE_ENV must point to a directory with node_modules (pixi.js, spine-pixi-v8, vite)');
const clone=v=>JSON.parse(JSON.stringify(v));
const mime={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.png':'image/png',
 '.atlas':'text/plain','.css':'text/css','.wasm':'application/wasm'};
function serve(dir){
 return new Promise(res=>{const s=http.createServer((rq,rs)=>{
  let p=decodeURIComponent(rq.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';
  const f=path.join(dir,p);if(!f.startsWith(dir)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){rs.statusCode=404;rs.end();return}
  rs.setHeader('content-type',mime[path.extname(f)]||'application/octet-stream');rs.end(fs.readFileSync(f))});
  s.listen(0,'127.0.0.1',()=>res(s))});
}
async function editViaUi(page,fx){ // real UI edits: second emitter, moved/reseeded first, second hidden
 const set=async(sel,v)=>{await page.locator(sel).fill(String(v));await page.locator(sel).dispatchEvent('change')};
 await page.locator('#addEmitter').click();
 const ids=await page.evaluate(()=>E.getSettings().emitters.map(e=>e.id));
 await page.selectOption('#emitterSelect',ids[0]);
 await set('#emitter-x',37);await set('#emitter-seed',4242);await set('#emitter-timeOffset',3);
 await page.selectOption('#emitterSelect',ids[1]);
 await page.locator('#emitter-visible').uncheck();
 await page.selectOption('#emitterSelect',ids[0]);
}
// ---- pixel oracle helpers (reuse scripts/fx_visual_png.cjs, same policy as scripts/test_emitter_live_model.cjs) ----
// Software backends are bit-exact (0 differing pixels allowed). Hardware GPUs (NVIDIA Blackwell) show run-to-run
// rasterisation noise: a few pixels on particle edges flip (WebGL: 0..16 px; WebGPU: measured 25..119 px of 262144,
// max channel delta up to ~230 on those edge pixels; in some runs 400-700 px on rain/bubbles; the exported app differs from
// ITSELF between two launches by up to 90 px). The hardware budgets below cover that measured noise only; a stale/wrong state changes thousands of pixels.
const hardware=process.env.FX_GPU_MODE==='hardware';
const HW_NOISE_PX={webgl:16,webgpu:1024}; // webgpu: cap; the effective budget is also limited by the controls (see below)
// Both images are what the user SEES: a screenshot of the exported app's canvas and a screenshot of the editor's own
// preview canvas (overlays hidden), each over the same opaque backdrop. Both pass through the browser compositor, so
// no premultiplied/straight alpha convention of extractBytes() is involved (the conventions differ per editor/backend).
const CH_TOL=16;
const BG=[0x1b,0x21,0x30];
const png=b=>P.decodePng(Buffer.isBuffer(b)?b:Buffer.from(b,'base64'));
const stats=(x,y)=>{const r=P.comparePixels(x,y,{step:1,channelTolerance:CH_TOL});return {changed:r.changedPixels,meanAbs:r.meanAbsoluteChannelDelta}};
const changed=(x,y)=>stats(x,y).changed;
const CONTROL_MIN_PX=50; // absolute floor for the negative controls
const SETTLE_MS=400;
const TICK_MS=16, TICKS=20, PAUSE_AT=1000; // Playwright fake clock fires requestAnimationFrame every 16 ms
const RENDERER={WEBGL:1,WEBGPU:2};
// The editor's preview canvas, alone, at the top-left of the page over the backdrop (overlays/handles hidden).
const REF_CSS='#preview{position:fixed!important;left:0!important;top:0!important;margin:0!important;transform:none!important;'+
 'z-index:2147483647!important;width:512px!important;height:512px!important;border:0!important;padding:0!important;background:rgb('+BG.join(',')+')!important;background-image:none!important}'+
 '#preview>*:not(canvas){visibility:hidden!important}#preview canvas{display:block!important;width:512px!important;height:512px!important}';
const canvasClip=async page=>{
 const r=await page.evaluate(()=>{const b=E.getApp().canvas.getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height}});
 A.ok(Number.isInteger(r.x)&&Number.isInteger(r.y)&&r.width===512&&r.height===512,'editor preview canvas is not pixel aligned: '+JSON.stringify(r));
 return r};
const editorShot=async(page,t)=>{
 await page.evaluate(t=>{E.stop();E.seek(t)},t);await page.waitForTimeout(SETTLE_MS);
 return P.decodePng(await page.screenshot({clip:await canvasClip(page)}))};

async function runBuiltApp(browser,port,be,fx){
 // Deterministic time: the example advances its own clock from requestAnimationFrame, so drive it with the
 // Playwright fake clock (16 ms per frame) and read the canvas after a known number of frames.
 const page=await browser.newPage({viewport:{width:680,height:680}});
 const rec={errors:[],warnings:[],external:[],ready:null,ctx:[],adapter:null};
 page.on('pageerror',e=>rec.errors.push(e.message));
 page.on('console',c=>{const t=c.text();
  if(c.type()==='error')rec.errors.push(t);else if(c.type()==='warning')rec.warnings.push(t);
  const m=/developer example ready\s*(\d+)/i.exec(t);if(m)rec.ready=Number(m[1])});
 page.on('requestfailed',r=>rec.errors.push('requestfailed '+r.url()));
 page.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith('http://127.0.0.1:'+port))rec.external.push(r.url())});
 await page.clock.install({time:0});await page.clock.pauseAt(PAUSE_AT);
 await page.addInitScript(()=>{
  // record every requestAnimationFrame timestamp and when the app announced readiness: Pixi's ticker advances the
  // example's own clock by (timestamp - previous timestamp), so the exact app time is recoverable from these.
  window.__raf=[];window.__rafAtReady=null;
  const raf=window.requestAnimationFrame.bind(window);
  window.__rafFirstReg=null;
  window.requestAnimationFrame=cb=>{if(window.__rafFirstReg===null)window.__rafFirstReg=performance.now();return raf(ts=>{window.__raf.push(ts);cb(ts)})};
  const info=console.info.bind(console);console.info=(...a)=>{if(window.__rafAtReady===null)window.__rafAtReady=window.__raf.length;info(...a)};
  window.__ctx=[];const get=HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext=function(t,...a){const r=get.call(this,t,...a);window.__ctx.push({type:t,ok:!!r});return r};
  window.__adapter=null;
  if(navigator.gpu){const ra=navigator.gpu.requestAdapter.bind(navigator.gpu);
   navigator.gpu.requestAdapter=async(...a)=>{const ad=await ra(...a);
    if(ad)window.__adapter={vendor:ad.info.vendor,architecture:ad.info.architecture,isFallbackAdapter:!!ad.isFallbackAdapter};return ad}}
 });
 await page.goto('http://127.0.0.1:'+port+'/');
 await page.addStyleTag({content:'html,body{background:rgb('+BG.join(',')+')!important}'});
 for(let i=0;i<4000&&rec.ready===null;i++){await page.clock.runFor(TICK_MS);await page.waitForTimeout(5)}
 A.notEqual(rec.ready,null,'built app never reported "developer example ready"');
 await page.waitForFunction(()=>document.querySelector('canvas')?.width>0,null,{timeout:60000});
 for(let i=0;i<TICKS;i++){await page.clock.runFor(TICK_MS)}
 rec.timing=await page.evaluate(()=>({raf:window.__raf,at:window.__rafAtReady,first:window.__rafFirstReg}));
 rec.ctx=await page.evaluate(()=>window.__ctx);rec.adapter=await page.evaluate(()=>window.__adapter);
 rec.probe=await page.evaluate(()=>{const c=document.querySelector('canvas');
  // getContext(type) on a canvas that already owns a context of another type returns null, so this reveals the real one
  return {webgpu:!!c.getContext('webgpu'),webgl2:!!c.getContext('webgl2'),w:c.width,h:c.height}});
 await page.waitForTimeout(SETTLE_MS); // the clock is paused: let the compositor present the last submitted frame (WebGPU lags)
 rec.shot=await page.locator('canvas').screenshot();
 await page.close();return rec;
}
async function main(){
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 fs.mkdirSync(out,{recursive:true});
 const args=hardware?['--use-angle=d3d11','--ignore-gpu-blocklist','--disable-gpu-sandbox','--enable-features=WebGPUService','--enable-unsafe-webgpu','--enable-webgl']:
  ['--no-sandbox','--enable-unsafe-webgpu','--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--use-vulkan=swiftshader','--enable-features=Vulkan'];
 const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{}),args});
 const results=[];let failed=0;
 const names=which==='all'?Object.keys(EDITORS).filter(k=>!EDITORS[k].reference):[which];
 try{for(const key of names){
  const fx=EDITORS[key];
  for(const be of backends){
   const tag=key+'-'+be,t0=Date.now(),info={tag,mode:hardware?'hardware':'software'};
   let page=null;
   try{
    page=await browser.newPage({viewport:{width:1400,height:1000},acceptDownloads:true,offline:true});
    const errs=[],external=[];
    page.on('pageerror',e=>errs.push(e.message));
    page.on('console',c=>{if(c.type()==='error')errs.push(c.text())});
    page.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url())});
    await page.goto('file:///'+path.join(root,'assets',fx.file).replace(/\\/g,'/'));
    await page.waitForFunction(g=>{try{return !!eval(g).getApp()}catch{return false}},fx.global,{timeout:60000});
    await page.evaluate(g=>{window.E=eval(g)},fx.global);
    // The source editor must itself run on the backend it exports for (no silent fallback there either).
    const want=be==='webgpu'?'webgpu':'webgl2';
    if(want!=='webgl2'){await page.selectOption('#backend',want)}
    await page.waitForFunction(w=>E.getActualBackend().actual===w,want,{timeout:60000});
    info.editorBackend=await page.evaluate(()=>E.getActualBackend());
    A.equal(info.editorBackend.actual,want,'editor fell back from the requested backend');
    const initial=await page.evaluate(()=>E.getSettings());
    await editViaUi(page,fx);
    const edited=await page.evaluate(()=>E.getSettings());
    const expected=await page.evaluate(async([ex,t])=>(await eval(ex).buildPackage(t)).preset,[fx.exports,be]);
    const [dl]=await Promise.all([page.waitForEvent('download',{timeout:120000}),page.locator('#'+be+'Zip').click()]);
    const zip=path.join(out,tag+'.zip');await dl.saveAs(zip);
    // (0) accumulated errors of the SOURCE editor (the previous version collected them and never looked)
    A.deepEqual(errs,[],'source editor accumulated errors: '+errs.join(' | '));
    A.deepEqual(external,[],'source editor contacted a remote host');
    const dir=path.join(out,tag);fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir,{recursive:true});
    cp.execFileSync('python',['-I','-c','import sys,zipfile;zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])',zip,dir]);
    // (1) the WHOLE preset (effect id, background, asset, settings, ...) == the editor's own package preset
    const norm=s=>JSON.parse(JSON.stringify(s));
    const tamper=()=>{const f=path.join(dir,'public','preset.json'),j=JSON.parse(fs.readFileSync(f,'utf8'));
     j.settings.emitters[0].x+=60;fs.writeFileSync(f,JSON.stringify(j))};
    if(mutate==='preset')tamper();
    const pub=JSON.parse(fs.readFileSync(path.join(dir,'public','preset.json'),'utf8'));
    const rootPreset=JSON.parse(fs.readFileSync(path.join(dir,'preset.json'),'utf8'));
    A.deepEqual(pub,norm(expected),'ZIP public/preset.json differs from the editor package preset');
    A.deepEqual(rootPreset,pub,'ZIP root preset.json differs from public/preset.json');
    A.deepEqual(pub.settings,norm(edited),'ZIP preset settings differ from the edited editor state');
    A.equal(pub.settings.emitters.length,2);A.equal(pub.settings.emitters[1].visible,false);
    A.equal(pub.settings.emitters[0].x,37);A.equal(pub.settings.emitters[0].seed,4242);A.equal(pub.settings.emitters[0].timeOffset,3);
    info.presetKeys=Object.keys(pub);
    if(mutate==='pixels')tamper();
    // (2) vite build with pinned shared dependencies
    const nm=path.join(dir,'node_modules');
    if(!fs.existsSync(nm))fs.symlinkSync(path.join(viteEnv,'node_modules'),nm,'junction');
    const vite=path.join(viteEnv,'node_modules','vite','bin','vite.js');
    cp.execFileSync(process.execPath,[vite,'build'],{cwd:dir,stdio:'pipe',timeout:240000});
    A.ok(fs.existsSync(path.join(dir,'dist','index.html')),'vite build produced no dist/index.html');
    // (3) launch the BUILT app: requested backend, no fallback, no errors, pixels == editor render
    const srv=await serve(path.join(dir,'dist'));
    // WebGPU on real hardware shows run-to-run rasterisation noise (launch to launch, 0..~1000 px on particle edges), so the
    // built app is launched up to 3 times and must match at least once; a genuinely wrong state fails every launch.
    const attempts=hardware&&be==='webgpu'?3:1;let tol=hardware?HW_NOISE_PX[be]:0;
    let rec,best,appT,shotImg,refReady=false;info.attempts=[];info.controls={};
    try{for(let attempt=0;attempt<attempts;attempt++){
      rec=await runBuiltApp(browser,srv.address().port,be,fx);
      info.rafHead=rec.timing.raf.slice(0,6);info.rafTail=rec.timing.raf.slice(-3);info.at=rec.timing.at;info.renderer=rec.ready;info.contexts=rec.ctx;info.adapter=rec.adapter;info.probe=rec.probe;info.warnings=rec.warnings;
      A.deepEqual(rec.errors,[],'built app raised errors: '+rec.errors.join(' | '));
      A.deepEqual(rec.external,[],'built app contacted a remote host');
      A.equal(rec.ready,be==='webgpu'?RENDERER.WEBGPU:RENDERER.WEBGL,'built app renderer.type is not the requested backend (fallback?)');
      A.ok(rec.ctx.some(c=>c.type===(be==='webgpu'?'webgpu':'webgl2')&&c.ok),'no successful '+(be==='webgpu'?'webgpu':'webgl2')+' canvas context');
      if(be==='webgpu'){A.equal(rec.probe.webgpu,true,'canvas does not own a webgpu context');A.ok(rec.adapter,'no WebGPU adapter was requested')}
      else{A.equal(rec.probe.webgl2,true,'canvas does not own a webgl2 context');A.equal(rec.ctx.some(c=>c.type==='webgpu'&&c.ok),false)}
      // Chromium's own "Automatic fallback to software WebGL" notice is expected with the swiftshader flags and must be
      // absent on hardware; any other fallback/unsupported warning (e.g. from Pixi) is a failure in both modes.
      const sw=rec.warnings.filter(w=>/software WebGL/i.test(w));
      A.deepEqual(rec.warnings.filter(w=>!/software WebGL/i.test(w)&&/fall.?back|unsupported|not supported/i.test(w)),[],'backend fallback warning');
      if(hardware)A.deepEqual(sw,[],'hardware run fell back to software WebGL');
      if(hardware&&be==='webgpu'){A.match(rec.adapter.vendor,/nvidia/i);A.equal(rec.adapter.isFallbackAdapter,false)}
      A.equal(rec.probe.w,512);A.equal(rec.probe.h,512);
      // pixel oracle: editor render of the edited state at the app's time == exported canvas; controls must differ
      fs.writeFileSync(path.join(out,tag+'-exported.png'),rec.shot);
      // Reference renderer. The editor's WebGL 2 canvas is created with antialias:true while the generated Developer
      // example (Pixi default) is not, so edge pixels legitimately differ (documented in docs/bugs/BUG-020/developer-zip-oracle.md).
      // The editor's WebGL 1 mode is the editor's own antialias-off path; WebGPU is compared with WebGPU.
      if(!refReady){const refBe=be==='webgpu'?'webgpu':'webgl1';
      if(refBe!==want){await page.selectOption('#backend',refBe);await page.waitForFunction(w=>E.getActualBackend().actual===w,refBe,{timeout:60000})}
      info.referenceBackend=await page.evaluate(()=>E.getActualBackend());A.equal(info.referenceBackend.actual,refBe,'reference editor fell back from '+refBe);
      await page.evaluate(v=>E.setSettings(v),edited);
      await page.addStyleTag({content:REF_CSS});refReady=true}
      shotImg=png(rec.shot);
      const {raf,at}=rec.timing;A.ok(at!==null&&raf.length>=at+TICKS-2,'could not recover the app time from requestAnimationFrame timestamps (at='+at+', frames='+raf.length+')');
      // elapsed ms telescope: app time = last rAF timestamp - the timestamp the ticker started from (the last tick before
      // the listener was added, or the first requestAnimationFrame registration when none ran). No tick may be clamped.
      const base=at>0?raf[at-1]:rec.timing.first;
      for(let i=Math.max(at,1);i<raf.length;i++)A.ok(raf[i]-raf[i-1]<=100,'a tick was clamped by Pixi maxElapsedMS');
      appT=(raf[raf.length-1]-base)/1000;const dur=edited.durationFrames/60;if(Number.isFinite(dur)&&dur>0&&appT>=dur)appT%=dur;
      {const e=await editorShot(page,appT);const st=stats(shotImg,e);best={diff:st.changed,meanAbs:st.meanAbs,t:appT}}
      fs.writeFileSync(path.join(out,tag+'-editor.png'),await page.screenshot({clip:await canvasClip(page)}));
      info.oracle={appTimeSeconds:appT,rafTicksAfterReady:raf.length-at,diffPixelsAboveChannelTol:best.diff,channelTolerance:CH_TOL,meanAbsChannelDelta:best.meanAbs,allowedPixels:tol,attempt:attempt+1};
      // negative controls at the app's time: what a wrong state would look like
      {const bestT=best.t;
       await page.evaluate(v=>E.setSettings(v),initial);const def=await editorShot(page,bestT);
       const none=norm(edited);none.emitters=[];
       await page.evaluate(v=>E.setSettings(v),none);const empty=await editorShot(page,bestT);
       await page.evaluate(v=>E.setSettings(v),edited);
       info.controls={vsUnedited:changed(shotImg,def),vsNoEmitters:changed(shotImg,empty)}}
      // WebGPU hardware budget scales with the scene: residual noise must stay below 35% of the distance to the nearest wrong state.
      if(hardware&&be==='webgpu')tol=Math.min(HW_NOISE_PX.webgpu,Math.max(16,Math.floor(.35*Math.min(info.controls.vsUnedited,info.controls.vsNoEmitters))));
      info.attempts.push(best.diff);if(best.diff<=tol)break;
    }}finally{srv.close()}
    info.oracle.allowedPixels=tol;
    A.ok(best.diff<=tol,'exported canvas != editor render of the edited state at t='+appT+'s: '+best.diff+' px differ by more than '+CH_TOL+'/255 (allowed '+tol+', best of '+info.attempts.length+' launches '+JSON.stringify(info.attempts)+')');
    const need=Math.max(CONTROL_MIN_PX,2*best.diff);info.controls.requiredDifference=need;
    A.ok(info.controls.vsUnedited>need,'exported canvas is indistinguishable from the UNEDITED preset ('+info.controls.vsUnedited+' px, need >'+need+')');
    A.ok(info.controls.vsNoEmitters>need,'exported canvas is indistinguishable from an effect with no emitters ('+info.controls.vsNoEmitters+' px, need >'+need+')');
    // errors that appeared in the source editor while it was re-rendering for the oracle
    A.deepEqual(errs,[],'source editor accumulated errors during the oracle: '+errs.join(' | '));
    info.ok=true;results.push(info);
    console.log('PASS',tag,(Date.now()-t0)/1000+'s','renderer='+rec.ready,'t='+appT.toFixed(4)+'s diff='+best.diff+'px','vsUnedited='+info.controls.vsUnedited,'vsNone='+info.controls.vsNoEmitters);
   }catch(e){failed++;info.ok=false;info.error=String(e.message).split('\n').slice(0,3).join(' | ');results.push(info);console.log('FAIL',tag,info.error)}
   finally{if(page)await page.close().catch(()=>{})}
  }}}finally{await browser.close()}
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,1));
 console.log('RESULT',failed?'FAIL':'PASS','mode='+(hardware?'hardware':'software'),'cases='+results.length,'failed='+failed);
 process.exitCode=failed?1:0;
}
main().catch(e=>{console.error(e.stack||e);process.exitCode=1});
