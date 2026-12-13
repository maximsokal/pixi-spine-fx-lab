#!/usr/bin/env node
'use strict';
// BUG-020 behavioural suite: real DOM controls of the nine emitter editors must reach the LIVE model.
// Parametrised by scripts/emitter_live_model_fixtures.cjs. Assertions are on application state and pixels,
// never on source text.
//
// Usage: node scripts/test_emitter_live_model.cjs <editor|all> [webgl2|webgpu] [--only=a,b] [--json=FILE]
//   editor: embers haze rain bubbles smoke steam splash waterfall wind
//   sections (--only): qualify model bulk invalid stale enabled handles export
// Env: FX_EDITOR_DIR (default assets; point it at a fresh build to test B0/B1), FX_GPU_MODE=hardware,
//      PLAYWRIGHT_MODULE, BROWSER_EXECUTABLE
// Every check is recorded; the run exits 1 if any check failed (RED shows the whole damage, not the first miss).
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const P=require('./fx_visual_png.cjs');
const {EDITORS,VALUES,INTEGER_KEYS}=require('./emitter_live_model_fixtures.cjs');
const root=path.resolve(__dirname,'..');
const argv=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=n=>(process.argv.find(a=>a.startsWith('--'+n+'='))||'').slice(n.length+3);
const target=argv[0]||'all',backend=argv[1]||'webgl2',hardware=process.env.FX_GPU_MODE==='hardware';
const only=flag('only')?new Set(flag('only').split(',')):null;
const dir=path.resolve(process.env.FX_EDITOR_DIR||path.join(root,'assets'));
const FRAME=20;
const gpuArgs=hardware?['--use-angle=d3d11','--ignore-gpu-blocklist','--disable-gpu-sandbox',
  '--enable-features=WebGPUService','--enable-unsafe-webgpu','--enable-webgl']:
 (backend==='webgpu'?['--enable-unsafe-webgpu']:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl']);
const clone=o=>JSON.parse(JSON.stringify(o));
const want=s=>!only||only.has(s);

const PROBE=async()=>{
 const o={};
 try{const a=await navigator.gpu?.requestAdapter({powerPreference:'high-performance'});
  o.webgpu=a?{vendor:a.info.vendor,architecture:a.info.architecture,isFallbackAdapter:!!a.isFallbackAdapter}:null}
 catch(e){o.webgpu='error: '+e.message}
 const gl=document.createElement('canvas').getContext('webgl2');
 if(gl){const x=gl.getExtension('WEBGL_debug_renderer_info');
  o.webgl={vendor:gl.getParameter(x?x.UNMASKED_VENDOR_WEBGL:gl.VENDOR),
   renderer:gl.getParameter(x?x.UNMASKED_RENDERER_WEBGL:gl.RENDERER)}}
 else o.webgl=null;
 return o;
};

// ---- manifest of controls derived from the fixture + core ----------------------------------------
function buildManifest(fx,layers,vals){
 const list=[];
 const em=(key,kind,extra={})=>list.push({id:'emitter-'+key,sel:'#emitter-'+key,kind,path:[key],scope:'emitter',key,...extra});
 em('enabled','check',{toggle:true});em('visible','check',{toggle:true});
 for(const k of ['x','y','rotation','timeOffset','seed',...fx.extra])em(k,'number',{value:vals.emitter[k]});
 if(fx.motion){
  list.push({id:'sourceMotion',sel:'#sourceMotion',kind:'select',path:['motion','mode'],scope:'motion',key:'mode',value:'path'});
  list.push({id:'motionSpeed',sel:'#motionSpeed',kind:'number',path:['motion','speed'],scope:'motion',key:'speed',value:vals.motionSpeed});
 }
 for(const L of layers){
  const ly=(id,sel,kind,sub,extra={})=>list.push({id,sel,kind,path:['layers',L,...sub],scope:'layer',layer:L,key:sub.at(-1),...extra});
  ly('layer-'+L,'#layer-'+L,'check',['enabled'],{toggle:true,leaveOn:true});
  ly('visible-'+L,'#visible-'+L,'check',['visible'],{toggle:true});
  for(const k of ['x','y','rotation','timeOffset','alpha'])ly('layer-'+L+'-'+k,'#layer-'+L+'-'+k,'number',[k],{value:vals.layer[k]});
  ly('layer-'+L+'-blend','#layer-'+L+'-blend','select',['blend'],{});
  if(fx.anchors){
   const an=(k,kind,extra={})=>ly('layer-'+L+'-anchor-'+k,'#layer-'+L+'-anchor-'+k,kind,['anchor',k],{anchor:true,...extra});
   an('type','select',{value:vals.anchor.type});an('space','select',{value:vals.anchor.space});
   an('name','text',{value:vals.anchor.name});an('slot','text',{value:vals.anchor.slot});
   for(const k of ['x','y','rotation'])an(k,'number',{value:vals.anchor[k]});
  }
 }
 return list;
}
// Controls whose effect cannot show in the isolated transparent FX buffer of the default scene. The reason is
// printed with every use; a control without a reason and without a pixel effect fails the run.
function modelOnlyReason(ctl){
 if(ctl.key==='blend')return 'blend mode is neutral for a single layer in the isolated FX buffer (default scene)';
 if(ctl.anchor&&['space','name','slot'].includes(ctl.key))
  return 'ignored while the layer anchor is world/inherit; no Spine model in this scene';
 return null;
}
const getAt=(s,id,p)=>p.reduce((o,k)=>o[k],s.emitters.find(e=>e.id===id));
const setAt=(s,id,p,v)=>{const o=p.slice(0,-1).reduce((x,k)=>x[k],s.emitters.find(e=>e.id===id));o[p.at(-1)]=v};

async function runEditor(browser,key,fx){
 const result={editor:key,file:fx.file,checks:[],failures:[],notes:{}};
 const rec=(name,ok,detail)=>{result.checks.push(name);if(!ok)result.failures.push({name,detail:String(detail||'').slice(0,400)})};
 const T=async(name,fn)=>{try{await fn();rec(name,true)}catch(e){rec(name,false,e.message.split('\n').slice(0,3).join(' | '))}};
 const htmlPath=path.join(dir,fx.file);
 const page=await browser.newPage({viewport:{width:1400,height:1080},acceptDownloads:true,offline:true});
 const pageErrors=[],external=[];
 page.on('pageerror',e=>pageErrors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')pageErrors.push(m.text())});
 page.on('request',q=>{if(/^https?:/.test(q.url()))external.push(q.url())});
 try{
  await page.goto(pathToFileURL(htmlPath).href);
  await page.waitForFunction(g=>{try{return !!eval(g).getApp()}catch{return false}},fx.global,{timeout:60000});
  await page.evaluate(([g,c])=>{window.E=eval(g);window.C=eval(c)},[fx.global,fx.core]);
  if(backend!=='webgl2'){
   await page.selectOption('#backend',backend);
   await page.waitForFunction(w=>E.getActualBackend().actual===w,backend,{timeout:60000});
  }
  const actual=await page.evaluate(()=>E.getActualBackend());
  const probe=await page.evaluate(PROBE);
  result.backend=actual;result.adapter=probe;
  A.equal(actual.actual,backend,'no backend fallback');A.equal(actual.pixi,'8.22.0');
  if(hardware){
   if(backend==='webgpu'){
    A.ok(probe.webgpu&&typeof probe.webgpu==='object');A.equal(probe.webgpu.isFallbackAdapter,false);
    A.match(probe.webgpu.vendor,/nvidia/i);
    const pa=await page.evaluate(()=>{const g=E.getApp().renderer.gpu?.adapter;
     return g?{vendor:g.info.vendor,isFallbackAdapter:!!g.isFallbackAdapter}:null});
    A.ok(pa);A.match(pa.vendor,/nvidia/i);A.equal(pa.isFallbackAdapter,false);result.pixiAdapter=pa;
   }else{
    A.match(probe.webgl.renderer,/nvidia/i);A.doesNotMatch(probe.webgl.renderer,/swiftshader|llvmpipe|software/i);
    result.pixiGlRenderer=await page.evaluate(()=>{const gl=E.getApp().renderer.gl,x=gl.getExtension('WEBGL_debug_renderer_info');
     return gl.getParameter(x.UNMASKED_RENDERER_WEBGL)});
    A.match(result.pixiGlRenderer,/nvidia/i);
   }
  }
  const layers=await page.evaluate(()=>[...C.LAYERS]);
  // ---------- helpers ----------
  const openDetails=()=>page.evaluate(()=>document.querySelectorAll('details').forEach(d=>{d.open=true}));
  const get=()=>page.evaluate(()=>E.getSettings());
  const setS=s=>page.evaluate(s=>E.setSettings(s),s);
  const seekF=f=>page.evaluate(f=>{E.stop();E.seek(f/60)},f);
  const shotB64=()=>page.evaluate(async()=>{const b=await E.extractBytes();let s='';
   for(let i=0;i<b.length;i+=0x8000)s+=String.fromCharCode.apply(null,b.subarray(i,i+0x8000));return btoa(s)});
  const shot=async()=>shotB64();
  const dec=b64=>P.decodePng(Buffer.from(b64,'base64'));
  const drawn=b64=>{const c=P.countAlpha(dec(b64));return c.partial+c.opaque};
  // Software backends are bit-exact. Hardware GPUs (observed on NVIDIA Blackwell) render the SAME state with a few
  // pixels of run-to-run rounding noise, so on hardware up to HW_NOISE_PX pixels (channel tolerance 3) count as equal.
  // Real model failures change thousands of pixels, so this cannot hide a BUG-020 style defect.
  const HW_NOISE_PX=16;
  const diffPx=(a,b)=>{if(a===b)return 0;
   const n=P.comparePixels(dec(a),dec(b),{step:1,channelTolerance:hardware?3:0}).changedPixels;
   return hardware&&n<=HW_NOISE_PX?0:n};
  // The status line is also used for non-fatal canvas-bounds diagnostics ("... beyond 512 ... Fit"); those are
  // not input rejections. Anything else in the error class counts.
  const statusErr=()=>page.evaluate(()=>{const s=document.getElementById('status');
   return s.classList.contains('error')&&!/beyond|extends|outside|crop|exceed \d+px|Fit to canvas|Use Fit/i.test(s.textContent)});
  const statusText=()=>page.evaluate(()=>document.getElementById('status').textContent);
  const renderCtl=async s=>{await setS(s);await seekF(FRAME);return shot()};
  const resetAll=async()=>{await page.locator('#defaults').click();await openDetails();await seekF(FRAME)};
  const emittersOf=async()=>(await get()).emitters;
  async function act(ctl,value){
   const loc=page.locator(ctl.sel);
   if(ctl.kind==='check'){const cur=await loc.isChecked();if(cur!==value)await loc.click()}
   else if(ctl.kind==='select')await loc.selectOption(String(value));
   else{await loc.fill(String(value));await loc.dispatchEvent('change')}
  }
  const pickOther=async(ctl,cur)=>{
   const opts=await page.locator(ctl.sel+' option').evaluateAll(o=>o.map(x=>x.value));
   const pref=ctl.anchor&&ctl.key==='type'?opts.filter(o=>['world','inherit'].includes(o)):opts;
   return pref.find(o=>o!==cur)??opts.find(o=>o!==cur);
  };
  const manifestFor=i=>buildManifest(fx,layers,VALUES[i]);
  let deferredSpineAnchor=null;
  const cap={};const expectedCount=(fx.defect)+(fx.anchors==='live'?3*7:0);
  // ------------------------------------------------------------------ qualify (control images)
  if(want('qualify')){
   await T('qualify: expected control inventory equals static inventory',async()=>{
    const m=manifestFor(0).filter(c=>!(c.anchor&&fx.anchors==='live'));
    A.equal(m.length,fx.defect,'manifest '+m.length+' != static inventory '+fx.defect);
    result.notes.manifest=m.length;
   });
   await T('qualify: every manifest control exists, is enabled (or disabled by contract) and unique',async()=>{
    await resetAll();await page.locator('#addEmitter').click();await openDetails();
    const miss=[];
    for(const c of manifestFor(0)){
     const n=await page.locator(c.sel).count();
     if(n!==1)miss.push(c.id+'#'+n);
    }
    A.deepEqual(miss,[]);
    for(const id of fx.disabledByContract||[])A.equal(await page.locator('#'+id).isDisabled(),true,id+' must be disabled by contract');
    await resetAll();
   });
   await T('qualify: control scene (emitters:[]) renders no effect',async()=>{
    await resetAll();const base=await get();
    const none=await renderCtl({...clone(base),emitters:[]});
    if(fx.scene){
     // Heat Haze: the control must be the opaque source scene itself, not merely "something".
     const sceneOnly=await page.evaluate(async()=>{const app=E.getApp(),fxr=E.getFx(),src=fxr.sceneSource;
      const prevVis=fxr.output.copy.visible,prevGlow=fxr.output.glow.visible;
      const uri=await app.renderer.extract.base64({target:src,frame:new PIXI.Rectangle(0,0,512,512),format:'png'});
      return uri.slice(uri.indexOf(',')+1)});
    result.notes.hazeControl={noneDrawn:drawn(none),diffVsSceneOnly:diffPx(none,sceneOnly)};
    A.ok(drawn(none)>200000,'scene background is drawn (opaque scene)');
    A.equal(diffPx(none,sceneOnly),0,'control (emitters:[]) equals the source scene rendered without the effect');
    const withFx=await renderCtl(base);
    A.ok(diffPx(withFx,none)>0,'enabled effect differs from control');
    }else{
     A.equal(drawn(none),0,'control without emitters is transparent');
     A.ok(drawn(await renderCtl(base))>50,'baseline draws');
    }
    await resetAll();
   });
  }
  // ------------------------------------------------------------------ model (per-parameter)
  let allModified=null;const applied={};
  if(want('model')||want('bulk')||want('invalid')){
   await resetAll();
   await page.locator('#addEmitter').click();await openDetails();
   const st=await get();
   await T('model: two emitters can be created without a budget error',async()=>{
    A.equal(st.emitters.length,2);A.equal(await statusErr(),false,await statusText())});
   const ids=st.emitters.map(e=>e.id);cap.ids=ids;
   const pickEmitter=async id=>{await page.selectOption('#emitterSelect',id);await openDetails()};
   const pixelStats={significant:0,modelOnly:[],pixelFail:0};const sigIds=new Set(),noSig={};
   if(want('model'))for(const [idx,id] of [[0,ids[0]],[1,ids[1]]]){
    await pickEmitter(id);await seekF(FRAME);
    let prevShot=await shot();
    for(const ctl of manifestFor(idx)){
     if((fx.disabledByContract||[]).includes(ctl.id)){ // not an interactive parameter: must stay disabled
      await T('contract ['+id+'] '+ctl.id+' is disabled by the product contract',async()=>{
       A.equal(await page.locator(ctl.sel).isDisabled(),true)});
      continue}
     // BUG-024: Steam's layer-anchor controls are asserted like every other control (no characterization exemption).
     const name='model ['+id+'] '+ctl.id;
     let before,expected,afterUi,newVal;
     try{
      await openDetails();
      before=await get();
      const curVal=getAt(before,id,ctl.path);
      if(ctl.kind==='check')newVal=!curVal;
      else if(ctl.kind==='select')newVal=ctl.value!==undefined&&ctl.value!==curVal?ctl.value:await pickOther(ctl,curVal);
      else newVal=ctl.value;
      if(ctl.kind==='select'&&ctl.id.endsWith('blend'))newVal=await pickOther(ctl,curVal);
      if(newVal===curVal&&ctl.kind==='number'){ // pick a different value that is still inside the control's declared range
       const lo=Number(await page.locator(ctl.sel).getAttribute('min')),hi=Number(await page.locator(ctl.sel).getAttribute('max'));
       const cand=[curVal+1,curVal-1,curVal+.25,curVal-.25].find(v=>v!==curVal&&(!Number.isFinite(hi)||v<=hi)&&(!Number.isFinite(lo)||v>=lo));
       newVal=cand===undefined?curVal+1:cand}
      else if(newVal===curVal&&ctl.kind!=='check')newVal=newVal+'x';
      expected=clone(before);setAt(expected,id,ctl.path,newVal);
      const disabled=await page.locator(ctl.sel).isDisabled();
      A.equal(disabled,false,'control is disabled');
      await act(ctl,newVal);applied[id+'|'+ctl.id]=newVal;
      afterUi=await get();
      const errNow=await statusErr();
      A.deepEqual(afterUi,expected);
      A.equal(errNow,false,'status error: '+await statusText());
      rec(name,true);
     }catch(e){rec(name,false,e.message.split('\n').slice(0,2).join(' | '));continue}
     // pixels: UI result must equal API-applied control; significance must be proven (or allow-listed)
     await T('pixels ['+id+'] '+ctl.id,async()=>{
      await seekF(FRAME);const ui=await shot();
      const api=await renderCtl(expected);
      A.equal(diffPx(ui,api),0,'UI render differs from API-applied control');
      let sig=diffPx(prevShot,api)>0;
      if(!sig){ // the parameter may only be visible at another moment: probe a few frames (API-applied, before vs after)
       for(const f of [30,40,55]){
        await setS(before);await seekF(f);const a0=await shot();
        await setS(expected);await seekF(f);const a1=await shot();
        if(diffPx(a0,a1)>0){sig=true;break}}
       await setS(afterUi);await pickEmitter(id);await seekF(FRAME)}
      if(sig){pixelStats.significant++;sigIds.add(ctl.id)}
      else{ // significance is required from at least one emitter per control id
       const reason=fx.modelOnly[ctl.id]||modelOnlyReason(ctl);
       if(!reason)noSig[ctl.id]=true;else pixelStats.modelOnly.push(ctl.id);
      }
      await setS(afterUi);await pickEmitter(id);await seekF(FRAME);prevShot=ui;
     });
     if(ctl.anchor&&/anchor-type$/.test(ctl.id)){ // an unresolved anchor type hides the layer: restore it so later anchor controls stay observable
      await T('restore ['+id+'] '+ctl.id,async()=>{
       await act(ctl,getAt(before,id,ctl.path));applied[id+'|'+ctl.id]=getAt(before,id,ctl.path);
       const after=await get();
       const exp2=clone(afterUi);setAt(exp2,id,ctl.path,getAt(before,id,ctl.path));
       A.deepEqual(after,exp2);
       await seekF(FRAME);prevShot=await shot();
      });
     }
     if(ctl.toggle){ // toggle back and verify restoration
      await T('restore ['+id+'] '+ctl.id,async()=>{
       const want2=ctl.leaveOn?true:getAt(before,id,ctl.path);
       const cur=getAt(await get(),id,ctl.path);
       if(cur!==want2){await act(ctl,want2)}
       const after=await get();
       const exp2=clone(afterUi);setAt(exp2,id,ctl.path,want2);
       A.deepEqual(after,exp2);
       await seekF(FRAME);prevShot=await shot();
      });
     }
    }
    // second emitter pass must not have touched the first (checked by deepEqual above); record end state
   }
   if(want('model'))for(const cid of Object.keys(noSig))await T('significance '+cid,async()=>{
    if(!sigIds.has(cid))throw Error('no pixel effect on either emitter and not in modelOnly allow-list')});
   if(want('model'))result.notes.pixel={significant:pixelStats.significant,modelOnly:pixelStats.modelOnly};
   allModified=await get();
   // ------------------------------------------------------------------ bulk invariants (c, d, e)
   if(want('bulk')){
    await T('bulk: all modified values coexist per emitter (emitter 1 and 2 hold their own set)',async()=>{
     const s=await get();
     for(const [idx,id] of [[0,ids[0]],[1,ids[1]]])for(const ctl of manifestFor(idx)){
      if(ctl.toggle||!(id+'|'+ctl.id in applied))continue;
      A.equal(getAt(s,id,ctl.path),applied[id+'|'+ctl.id],id+' '+ctl.id);
     }
    });
    await T('bulk: state survives redraw, ticker playback and control recreation',async()=>{
     const s0=await get();
     await page.evaluate(()=>E.render());A.deepEqual(await get(),s0);
     await page.locator('#play').click();await page.waitForTimeout(250);await page.evaluate(()=>E.stop());
     A.deepEqual(await get(),s0);
     await setS(s0);A.deepEqual(await get(),s0);
    });
    await T('bulk: state survives switching emitters back and forth and panels show the model',async()=>{
     const s0=await get();
     for(const id of [ids[1],ids[0],ids[1],ids[0]]){await pickEmitter(id);A.deepEqual(await get(),s0);
      const idx=ids.indexOf(id),bad=[];
      for(const ctl of manifestFor(idx)){
       if(ctl.kind==='check'){const v=await page.locator(ctl.sel).isChecked();if(v!==getAt(s0,id,ctl.path))bad.push(ctl.id)}
       else{const v=await page.locator(ctl.sel).inputValue();const m=getAt(s0,id,ctl.path);
        if(String(v)!==String(m))bad.push(ctl.id+':'+v+'!='+m)}
      }
      A.deepEqual(bad,[],'panel for '+id+' shows stale values');
     }
    });
    await T('bulk: preset save -> defaults -> load round trip',async()=>{
     const s0=await get();
     const [dl]=await Promise.all([page.waitForEvent('download'),page.locator('#savePreset').click()]);
     const saved=JSON.parse(fs.readFileSync(await dl.path(),'utf8'));
     A.deepEqual(saved.settings,s0,'saved preset carries the edited state');
     await page.locator('#defaults').click();A.notDeepEqual(await get(),s0);
     await page.setInputFiles('#presetFile',{name:'p.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(saved))});
     await page.waitForFunction(n=>E.getSettings().emitters.length===n,s0.emitters.length);
     A.deepEqual(await get(),s0);
    });
   }
  }
  // ------------------------------------------------------------------ invalid input (section 6)
  if(want('invalid')){
   await resetAll();await page.locator('#addEmitter').click();await openDetails();
   const ids=(await get()).emitters.map(e=>e.id);
   const numeric=manifestFor(0).filter(c=>c.kind==='number');
   await page.selectOption('#emitterSelect',ids[0]);
   const setRaw=(sel,v)=>page.evaluate(([sel,v])=>{const el=document.querySelector(sel);el.value=v;
    el.dispatchEvent(new Event('change',{bubbles:true}))},[sel,v]);
   for(const ctl of numeric){
    const integer=INTEGER_KEYS.has(ctl.key);
    const mx=Number(await page.locator(ctl.sel).getAttribute('max'));
    const bads=[['empty',''],['out of range',String(Number.isFinite(mx)&&mx>0?mx*2+1000:1e12)]];
    if(integer)bads.push(['fractional','1.5']);
    for(const [label,raw] of bads){
     await T('invalid ['+label+'] '+ctl.id,async()=>{
      await openDetails();
      const before=await get();
      if(ctl.id==='motionSpeed'){await act({sel:'#sourceMotion',kind:'select'},'path')}
      const b2=await get();
      await setRaw(ctl.sel,raw);
      const after=await get();
      A.deepEqual(after,b2,'rejected input must leave the last valid state untouched');
      A.equal(await statusErr(),true,'a rejection must be reported');
      // display restored to the model, editing not blocked
      await openDetails();
      const shown=await page.locator(ctl.sel).inputValue();
      A.equal(Number(shown),getAt(after,ids[0],ctl.path),'control must show the model value after a rejection');
      const ok=ctl.value;await act(ctl,ok);
      const fin=await get();A.equal(getAt(fin,ids[0],ctl.path),ok,'editing is not blocked after a rejection');
     });
    }
   }
   if(fx.anchors){
    await T('invalid [bone anchor without a name] layer anchor type',async()=>{
     await openDetails();const L=layers[0],sel='#layer-'+L+'-anchor-type';
     const b=await get();
     await page.selectOption(sel,'bone');
     const a=await get();A.deepEqual(a,b,'incompatible combination must be rejected');
     A.equal(await statusErr(),true);
     await openDetails();
     A.notEqual(await page.locator(sel).inputValue(),'bone','selector reverts');
     await act({sel:'#layer-'+L+'-anchor-x',kind:'number'},9);
     A.equal((await get()).emitters[0].layers[L].anchor.x,9,'editing continues');
    });
   }
   // ---- BUG-024/025: emitter-anchor controls (#anchor-*) ----
   {
    const AK=['type','space','name','slot','x','y','rotation'];
    const shows=async(s,id)=>{ // every #anchor-* control displays the model value
     const a=s.emitters.find(e=>e.id===id).anchor,bad=[];
     for(const k of AK){const v=await page.locator('#anchor-'+k).inputValue();if(String(v)!==String(a[k]))bad.push(k+':'+v+'!='+a[k])}
     return bad};
    const prep=async()=>{await resetAll();await page.locator('#addEmitter').click();await openDetails();
     const ids=(await get()).emitters.map(e=>e.id);await page.selectOption('#emitterSelect',ids[0]);await openDetails();return ids};
    const anchorRaw=(k,raw)=>page.evaluate(([k,raw])=>{const el=document.querySelector('#anchor-'+k);el.value=raw;
     el.dispatchEvent(new Event('change',{bubbles:true}))},[k,raw]);
    for(const k of ['x','y','rotation'])for(const [label,raw] of [['empty',''],['out of range','1e12'],['not a number','abc']]){
     await T('invalid-anchor ['+label+'] #anchor-'+k,async()=>{
      const ids=await prep();const before=await get();
      await anchorRaw(k,raw);
      A.deepEqual(await get(),before,'rejected input must leave the whole model untouched');
      A.equal(await statusErr(),true,'a rejection must be reported');
      await openDetails();
      A.deepEqual(await shows(await get(),ids[0]),[],'anchor controls must display the model after a rejection');
      await act({sel:'#anchor-'+k,kind:'number'},7);
      A.equal((await get()).emitters[0].anchor[k],7,'editing is not blocked after a rejection');
     });
    }
    for(const [label,steps] of [
     ['bone without a name',[['select','type','bone']]],
     ['slot without a name',[['select','type','slot']]],
     ['attachment without a slot',[['text','name','n1'],['select','type','attachment']]]]){
     await T('invalid-anchor ['+label+']',async()=>{
      const ids=await prep();
      let before=await get();
      for(const [kind,k,v] of steps.slice(0,-1)){await act({sel:'#anchor-'+k,kind},v);before=await get()}
      const [kind,k,v]=steps.at(-1);
      await page.selectOption('#anchor-'+k,v);
      A.deepEqual(await get(),before,'incompatible combination must be rejected without touching the model');
      A.equal(await statusErr(),true);
      await openDetails();
      A.deepEqual(await shows(await get(),ids[0]),[],'selector must revert to the model value');
      await act({sel:'#anchor-x',kind:'number'},9);
      A.equal((await get()).emitters[0].anchor.x,9,'editing continues');
     });
    }
    if(fx.anchors==='live')await T('anchor: layer anchor x with type=world changes pixels and equals the API-applied state',async()=>{
     const ids=await prep();const L0=layers[0];
     await act({sel:'#layer-'+L0+'-anchor-type',kind:'select'},'world');await openDetails();
     await seekF(FRAME);const prev=await shot();
     const before=await get();const expected=clone(before);expected.emitters[0].layers[L0].anchor.x=40;
     await act({sel:'#layer-'+L0+'-anchor-x',kind:'number'},40);
     A.deepEqual(await get(),expected);
     await seekF(FRAME);const ui=await shot();
     const api=await renderCtl(expected);
     A.equal(diffPx(ui,api),0,'UI render differs from the API-applied state');
     A.ok(diffPx(prev,api)>0,'a world layer anchor x edit must change pixels');
    });
    await T('anchor: x/y/rotation edit equals the API-applied state (pixels, significant)',async()=>{
     const ids=await prep();
     for(const [k,val] of [['x',37],['y',-23],['rotation',31]]){
      await seekF(FRAME);const prev=await shot();
      const before=await get();const expected=clone(before);expected.emitters[0].anchor[k]=val;
      await act({sel:'#anchor-'+k,kind:'number'},val);
      A.deepEqual(await get(),expected);
      await seekF(FRAME);const ui=await shot();
      const api=await renderCtl(expected);
      A.equal(diffPx(ui,api),0,k+': UI render differs from the API-applied state');
      if(diffPx(prev,api)>0)(result.notes.anchorPixels??={})[k]='pixel-significant';
      else if(k==='rotation')(result.notes.anchorPixels??={})[k]='MODEL-ONLY: anchor rotation has no pixel effect in this default scene';
      else A.fail(k+': the anchor edit must change pixels');
      await setS(expected);await page.selectOption('#emitterSelect',ids[0]);await openDetails();
     }
    });
    // Loading the Spine sample leaves a skeleton in the page, which would pollute every later section (enabled, export).
    // The test is therefore deferred to the very end of the run.
    deferredSpineAnchor=()=>T('anchor: bone -> slot -> attachment can be created through the real fields (Spine sample, pixels UI==API)',async()=>{
     const ids=await prep();
     await page.evaluate(()=>E.loadSample());await page.waitForFunction(()=>!!E.getModel(),null,{timeout:30000});
     await openDetails();
     const nm=await page.evaluate(()=>{const sk=E.getModel().skeleton;
      const bone=(sk.bones.find(b=>b.data.name!=='root')||sk.bones[0]).data.name;
      const slot=sk.slots.find(s=>s.getAttachment());return {bone,slot:slot.data.name,att:slot.getAttachment().name}});
     // name/slot are filled while the type is still world (accepted), then the type moves bone -> slot -> attachment.
     const steps=[['text','name',nm.bone],['text','slot',nm.slot],['select','type','bone'],
      ['text','name',nm.slot],['select','type','slot'],['text','name',nm.att],['select','type','attachment'],['select','type','world']];
     let expected=clone(await get());
     for(const [kind,k,v] of steps){
      expected.emitters[0].anchor[k]=v;
      await act({sel:'#anchor-'+k,kind},v);
      A.deepEqual(await get(),expected,'step '+k+'='+v);
      await seekF(FRAME);const ui=await shot();
      const api=await renderCtl(expected);
      A.equal(diffPx(ui,api),0,'step '+k+'='+v+': UI render differs from the API-applied state');
      await setS(expected);await page.selectOption('#emitterSelect',ids[0]);await openDetails();
     }
     result.notes.spineAnchorSequence=nm;
    });
   }
  }
  // ------------------------------------------------------------------ stale / detached controls (h)
  if(want('stale')){
   await resetAll();await page.locator('#addEmitter').click();await openDetails();
   const L=layers[0];
   const classes={
    emitter:'#emitter-x',layer:'#layer-'+L+'-x',layerVisible:'#visible-'+L,
    ...(fx.motion?{motion:'#motionSpeed',sourceMotion:'#sourceMotion'}:{}),
    ...(fx.anchors?{layerAnchor:'#layer-'+L+'-anchor-x'}:{}),
    emitterAnchor:'#anchor-x'
   };
   const hold=async()=>page.evaluate(c=>{window.__stale={};for(const [k,s] of Object.entries(c))window.__stale[k]=document.querySelector(s)},classes);
   await hold();
   const idsNow=(await get()).emitters.map(e=>e.id);const second=idsNow[1];
   await page.locator('#removeEmitter').click();
   await page.locator('#addEmitter').click();await openDetails();
   const s0=await get();
   A.equal(s0.emitters[1].id,second,'id is reused after delete+add (precondition of the scenario)');
   for(const k of Object.keys(classes)){
    // BUG-024: no characterization exemption; every class (incl. emitterAnchor and Steam's layerAnchor) is asserted.
    await T('stale control cannot write into a re-created emitter with the same id: '+k,async()=>{
     const before=await get();
     A.equal(await page.evaluate(k=>window.__stale[k].isConnected,k),false,'precondition: the held control must be detached, otherwise the check is vacuous');
     await page.evaluate(k=>{const el=window.__stale[k];
      if(el.type==='checkbox')el.checked=!el.checked;
      else if(el.tagName==='SELECT'){const o=[...el.options].find(x=>x.value!==el.value);el.value=o.value}
      else if(el.type==='number')el.value=String(Number(el.value)+3);else el.value=el.value+'z';
      el.dispatchEvent(new Event('change',{bubbles:true}))},k);
     const after=await get();
     const changed=JSON.stringify(after)!==JSON.stringify(before);
     result.notes['stale:'+k]=changed?'WROTE into current emitter (not protected)':'ignored';
     A.deepEqual(after,before,'a detached control changed live state');
    });
   }
   // ---- BUG-024/025: every anchor control (emitter anchor, and layer anchors where the editor has them) ----
   // A held control is either still connected (then it IS the current control and its edit must work) or detached
   // (then it must not change the model at all). Detachment is asserted as a precondition for the "must not write" cases.
   const AK=['type','space','name','slot','x','y','rotation'];
   const asels=[...AK.map(k=>'#anchor-'+k),...(fx.anchors?AK.map(k=>'#layer-'+L+'-anchor-'+k):[])];
   const holdAnchors=()=>page.evaluate(s=>{window.__sa={};for(const q of s)window.__sa[q]=document.querySelector(q)},asels);
   const isConn=q=>page.evaluate(q=>window.__sa[q].isConnected,q);
   const fireAnchor=q=>page.evaluate(q=>{const el=window.__sa[q];
    if(el.tagName==='SELECT'){const o=[...el.options].find(x=>x.value!==el.value);el.value=o.value}
    else if(el.type==='number')el.value=String(Number(el.value)+3);else el.value=el.value+'z';
    el.dispatchEvent(new Event('change',{bubbles:true}))},q);
   const fresh=async()=>{await resetAll();await page.locator('#addEmitter').click();await openDetails();
    return (await get()).emitters.map(e=>e.id)};
   const scenarios={
    'selection change':async ids=>{await holdAnchors();await page.selectOption('#emitterSelect',ids[0]);await openDetails();return false},
    'delete without re-add':async()=>{await holdAnchors();await page.locator('#removeEmitter').click();await openDetails();return false},
    'delete and re-add with the same id':async()=>{await holdAnchors();await page.locator('#removeEmitter').click();
     await page.locator('#addEmitter').click();await openDetails();return false},
    'preset load / refreshControls':async()=>{await holdAnchors();const s=await get();await setS(s);await openDetails();return null},
    'plain redraw (cfg object replaced, panel kept)':async()=>{await holdAnchors();await page.evaluate(()=>E.render());return true}
   };
   for(const [sname,setup] of Object.entries(scenarios)){
    for(const q of asels){
     await T('stale-anchor ['+sname+'] '+q,async()=>{
      const ids=await fresh();
      const mustWork=await setup(ids);
      const conn=await isConn(q);
      if(mustWork===false)A.equal(conn,false,'precondition: the held control must be detached (vacuous otherwise)');
      if(mustWork===true)A.equal(conn,true,'precondition: the control is still the current one');
      result.notes['anchorConnected:'+sname]=conn;
      const before=await get();
      await fireAnchor(q);
      const after=await get();
      if(!conn)A.deepEqual(after,before,'a detached anchor control changed the model');
      else{ // a current control must work, and only in the emitter it was built for
       A.notDeepEqual(after,before,'a current anchor control must still write');
       const selId=await page.evaluate(()=>document.querySelector('#emitterSelect').value);
       for(const e of after.emitters)if(e.id!==selId)A.deepEqual(e,before.emitters.find(x=>x.id===e.id),'unselected emitter '+e.id+' changed');
      }
     });
    }
   }
  }
  // ------------------------------------------------------------------ enabled / visible matrix (g)
  if(want('enabled')){
   await resetAll();
   const base0=await get();const id1=base0.emitters[0].id;
   const baseline=await shot();
   const none=await renderCtl({...clone(base0),emitters:[]});
   await T('enabled: control image is distinct from the baseline',async()=>{A.ok(diffPx(baseline,none)>0)});
   await setS(base0);await seekF(FRAME);
   for(const k of ['enabled','visible']){
    await T('enabled: emitter '+k+' off == control, on again == baseline',async()=>{
     await page.locator('#emitter-'+k).click();
     A.equal((await get()).emitters[0][k],false,k+' must follow the checkbox');
     const off=await shot();
     A.equal(diffPx(off,none),0,k+'=false equals the control without the emitter');
     if(!fx.scene)A.equal(drawn(off),0);
     const offState=await get();
     for(const f of [0,10,38]){
      await setS({...clone(offState),emitters:[]});await seekF(f);const c=await shot();
      await setS(offState);await seekF(f);
      A.equal(diffPx(await shot(),c),0,k+' stays off at frame '+f);}
     await setS(offState);await openDetails();await seekF(FRAME);
     await page.locator('#emitter-'+k).click();
     A.equal((await get()).emitters[0][k],true,'re-enable reaches the model');
     await seekF(FRAME);A.equal(diffPx(await shot(),baseline),0,'re-enabled == baseline bit-identically');
    });
   }
   for(const L of layers)for(const [sel,key] of [['#layer-'+L,'enabled'],['#visible-'+L,'visible']]){
    await T('enabled: layer '+L+' '+key+' == API-applied control and restores',async()=>{
     await resetAll();const s=await get();const cur=s.emitters[0].layers[L][key];
     const api=clone(s);api.emitters[0].layers[L][key]=!cur;
     const ctl=await renderCtl(api);await setS(s);await openDetails();await seekF(FRAME);
     const before=await shot();
     await page.locator(sel).click();
     A.equal((await get()).emitters[0].layers[L][key],!cur);
     A.equal(diffPx(await shot(),ctl),0,'UI layer toggle equals API control');
     await page.locator(sel).click();await seekF(FRAME);
     A.equal((await get()).emitters[0].layers[L][key],cur);
     A.equal(diffPx(await shot(),before),0,'restored');
    });
   }
   await T('enabled: several emitters are independent',async()=>{
    await resetAll();await page.locator('#addEmitter').click();await openDetails();
    const two=await get();const [a,b]=two.emitters.map(e=>e.id);
    await act({sel:'#emitter-x',kind:'number'},70);await act({sel:'#emitter-y',kind:'number'},-30);
    const both=await get();A.equal(both.emitters[1].x,70);A.equal(both.emitters[0].x,base0.emitters[0].x);
    await seekF(FRAME);const withBoth=await shot();
    const only=keep=>({...clone(both),emitters:both.emitters.filter(e=>e.id===keep)});
    const onlyA=await renderCtl(only(a)),onlyB=await renderCtl(only(b)),noneB=await renderCtl({...clone(both),emitters:[]});
    A.ok(diffPx(onlyA,onlyB)>0,'the two emitters draw different pictures');
    await setS(both);await seekF(FRAME);A.equal(diffPx(await shot(),withBoth),0);
    await page.selectOption('#emitterSelect',a);await openDetails();
    await page.locator('#emitter-enabled').click();
    A.deepEqual((await emittersOf()).map(e=>[e.id,e.enabled,e.visible]),[[a,false,true],[b,true,true]]);
    A.equal(diffPx(await shot(),onlyB),0,'A off == B alone');
    await page.selectOption('#emitterSelect',b);await openDetails();
    await page.locator('#emitter-visible').click();
    A.equal(diffPx(await shot(),noneB),0,'both off == control');
    await page.selectOption('#emitterSelect',a);await openDetails();await page.locator('#emitter-enabled').click();
    A.equal(diffPx(await shot(),onlyA),0,'B hidden == A alone');
    await page.selectOption('#emitterSelect',b);await openDetails();await page.locator('#emitter-visible').click();
    A.equal(diffPx(await shot(),withBoth),0,'both back == original pair');
    await page.locator('#removeEmitter').click();
    A.equal((await get()).emitters.length,1);
    await openDetails();await page.locator('#emitter-enabled').click();
    A.equal((await get()).emitters[0].enabled,false,'toggle after delete hits the survivor');
    await page.locator('#emitter-enabled').click();
    await page.locator('#duplicateEmitter').click();await openDetails();
    const d=(await get()).emitters;await page.locator('#emitter-enabled').click();
    A.deepEqual((await emittersOf()).map(e=>e.enabled),[true,false],'toggle after duplicate hits only the copy');
    await setS(await get());await openDetails();
    await page.locator('#emitter-visible').click();
    A.deepEqual((await emittersOf()).map(e=>[e.enabled,e.visible]),[[true,true],[false,false]],'toggle after control recreation');
   });
   await T('enabled: Play/Pause, scrub, #reset and #defaults',async()=>{
    await resetAll();
    await page.locator('#emitter-enabled').click();
    A.equal((await get()).emitters[0].enabled,false);
    const offS=await get();
    await setS({...clone(offS),emitters:[]});await seekF(30);const c30=await shot();await setS(offS);
    await page.locator('#frame').fill('30');await page.locator('#frame').dispatchEvent('input');
    A.equal(diffPx(await shot(),c30),0,'scrubbing via #frame stays off');
    await page.evaluate(()=>E.render());
    if(!(await page.evaluate(()=>E.getPlaying())))await page.locator('#play').click();
    await page.waitForTimeout(250);
    A.equal((await get()).emitters[0].enabled,false,'ticker redraw must not resurrect the emitter');
    await page.locator('#emitter-enabled').click();await page.waitForTimeout(150);
    A.equal((await get()).emitters[0].enabled,true,'toggle during playback reaches the model');
    await page.locator('#emitter-visible').click();await page.waitForTimeout(100);
    A.equal((await get()).emitters[0].visible,false);
    await page.locator('#reset').click();
    A.equal(await page.evaluate(()=>E.getTime()),0);A.equal(await page.evaluate(()=>E.getPlaying()),false);
    A.equal((await get()).emitters[0].visible,false,'timeline Reset keeps the setting');
    A.equal(await page.locator('#emitter-visible').isChecked(),false);
    await page.locator('#defaults').click();
    A.equal((await get()).emitters[0].visible,true,'settings Reset restores defaults');
    A.equal(await page.locator('#emitter-visible').isChecked(),true);
    await seekF(FRAME);A.equal(diffPx(await shot(),baseline),0,'defaults render == baseline');
   });
   await T('enabled: preset round trip keeps a disabled emitter disabled',async()=>{
    await resetAll();await page.locator('#emitter-enabled').click();
    const [dl]=await Promise.all([page.waitForEvent('download'),page.locator('#savePreset').click()]);
    const saved=JSON.parse(fs.readFileSync(await dl.path(),'utf8'));
    A.equal(saved.settings.emitters[0].enabled,false);
    await page.locator('#defaults').click();
    await page.setInputFiles('#presetFile',{name:'off.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(saved))});
    await page.waitForFunction(()=>E.getSettings().emitters[0].enabled===false);
    A.equal(await page.locator('#emitter-enabled').isChecked(),false);
    await seekF(FRAME);A.equal(diffPx(await shot(),none),0,'loaded preset renders the control');
    await page.locator('#defaults').click();
   });
  }
  // ------------------------------------------------------------------ preview handles (i)
  if(want('handles')){
   await resetAll();
   const drag=async(sel,dx,dy)=>{
    const box=await page.locator(sel).boundingBox();
    const cx=box.x+box.width/2,cy=box.y+box.height/2;
    await page.mouse.move(cx,cy);await page.mouse.down();await page.mouse.move(cx+dx/2,cy+dy/2);
    await page.mouse.move(cx+dx,cy+dy);await page.mouse.up();
   };
   await T('handles: origin handle drag and field edits both reach the model',async()=>{
    const b=(await get()).emitters[0];
    A.equal(b.anchor.type,'world');
    await drag('#originHandle',24,16);
    const a=(await get()).emitters[0];
    A.ok(a.anchor.x!==b.anchor.x||a.anchor.y!==b.anchor.y,'handle moved the anchor');
    A.equal(await page.locator('#anchor-x').inputValue(),String(a.anchor.x),'field follows the handle');
    await act({sel:'#emitter-x',kind:'number'},40);
    const c=(await get()).emitters[0];
    A.equal(c.x,40);A.equal(c.anchor.x,a.anchor.x,'field edit keeps the handle result');
    await drag('#originHandle',-10,-10);
    const d=(await get()).emitters[0];A.equal(d.x,40,'handle drag keeps the field edit');
   });
   for(const [sel,L] of fx.handles){
    await T('handles: layer handle '+sel+' drag then field edits keep both',async()=>{
     await resetAll();
     const b=(await get()).emitters[0].layers[L];
     if(await page.locator(sel).isHidden())throw Error('handle hidden: '+sel);
     await drag(sel,20,12);
     const a=(await get()).emitters[0].layers[L];
     A.ok(a.x!==b.x||a.y!==b.y,'layer handle moved the layer');
     await openDetails();
     await act({sel:'#layer-'+L+'-alpha',kind:'number'},.5);
     const c=(await get()).emitters[0].layers[L];
     A.equal(c.alpha,.5);A.equal(c.x,a.x);A.equal(c.y,a.y);
    });
   }
  }
  // ------------------------------------------------------------------ export (preset + executed runtime)
  if(want('export')){
   await resetAll();await page.locator('#addEmitter').click();await openDetails();
   await act({sel:'#emitter-x',kind:'number'},60);
   await page.selectOption('#emitterSelect',(await get()).emitters[0].id);await openDetails();
   await page.locator('#emitter-enabled').click();
   await seekF(FRAME);
   const modified=await get();const editorShot=await shot();
   const html=fs.readFileSync(htmlPath,'utf8');
   const cut=html.indexOf('id="fxCurveCore"');
   const pixiScripts=[...html.slice(0,cut).matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
   await T('export: package preset carries the edited state',async()=>{
    const t=backend==='webgpu'?'webgpu':'webgl';
    const pack=await page.evaluate(async([ex,t])=>{const p=await eval(ex).buildPackage(t);
     return {preset:p.preset,entries:p.entries.filter(e=>/\.mjs$/.test(e.name)).map(e=>({name:e.name,data:e.data}))}},[fx.exports,t]);
    A.deepEqual(pack.preset.settings,modified);
    cap.pack=new Map(pack.entries.map(e=>[e.name,e.data]));
    A.ok(cap.pack.has(fx.mod),'package has '+fx.mod);
   });
   if(cap.pack){
    await T('export: exported runtime executed from developer-ZIP modules == editor',async()=>{
     const server=await startServer(cap.pack,pixiScripts,fx);
     const page2=await browser.newPage({viewport:{width:600,height:600}});
     const e2=[];page2.on('pageerror',e=>e2.push(e.message));page2.on('console',m=>{if(m.type()==='error')e2.push(m.text())});
     try{
      await page2.goto('http://127.0.0.1:'+server.address().port+'/');
      await page2.waitForFunction(()=>window.__exportedReady===true,null,{timeout:30000});
      const run=(settings,steps)=>page2.evaluate(a=>window.runExported(a),{which:backend,settings,steps});
      const none=clone(modified);none.emitters=[];
      const out=await run(modified,[{seek:FRAME/60,label:'edited'},{configure:none,seek:FRAME/60,label:'none'},{configure:modified,seek:FRAME/60,label:'again'}]);
      A.equal(out.actual,backend==='webgpu'?'webgpu':'webgl');
      const [ed,nn,again]=out.out.map(o=>o.b64);
      A.equal(diffPx(again,ed),0,'configure() round trip is bit-identical');
      A.ok(diffPx(ed,nn)>0,'exported edited state differs from no emitters');
      if(!fx.scene){
       A.equal(drawn(nn),0,'exported control is transparent');
       if(process.env.DBG_EXPORT){fs.writeFileSync(process.env.DBG_EXPORT+'_exp.png',Buffer.from(ed,'base64'));fs.writeFileSync(process.env.DBG_EXPORT+'_edit.png',Buffer.from(editorShot,'base64'))}
       A.equal(diffPx(ed,editorShot),0,'exported runtime == editor render (same backend/seed/time)');
      }
      A.deepEqual(e2,[]);
     }finally{await page2.close();server.close()}
    });
   }
  }
  if(deferredSpineAnchor)await deferredSpineAnchor();
  A.deepEqual(pageErrors,[],'page errors');
  A.deepEqual(external,[],'no external requests');
 }catch(e){rec('fatal',false,e.stack||e.message)}
 finally{await page.close()}
 return result;
}

function startServer(pkgFiles,pixiScripts,fx){
 const importLine="import {"+fx.ns+","+fx.create+"} from '/pkg/"+fx.mod+"';";
 const sceneJs=fx.scene?" const bg=new PIXI.Graphics();bg.rect(0,0,512,512).fill(0x3a6ea5);for(let i=0;i<32;i++){bg.rect(i*16,0,8,512).fill(i%2?0xffd166:0x20324d)}host.addChild(bg);":'';
 const page='<!doctype html><meta charset="utf-8"><body>'+pixiScripts.map(s=>'<script>'+s+'</script>').join('')+
  '<script type="module">'+importLine+
  'window.runExported=async({which,settings,steps})=>{'+
  " const app=new PIXI.Application();"+
  " await app.init({width:512,height:512,resolution:1,backgroundAlpha:0,preference:which==='webgpu'?'webgpu':'webgl',preferWebGLVersion:2,antialias:which==='webgl2'});"+
  " document.body.append(app.canvas);const host=new PIXI.Container();app.stage.addChild(host);"+sceneJs+
  " const norm=s=>"+fx.ns+".normalize(s);"+
  " const fx="+fx.create+"({PIXI,app,host,settings:norm(settings)"+(fx.scene?',sceneSource:host':'')+"});"+
  " const shot=async()=>{app.render();const uri=await app.renderer.extract.base64({target:app.stage,frame:new PIXI.Rectangle(0,0,512,512),format:'png'});"+
  "  const raw=Uint8Array.from(atob(uri.slice(uri.indexOf(',')+1)),c=>c.charCodeAt(0));"+
  "  const img=await createImageBitmap(new Blob([raw],{type:'image/png'}));"+
  "  const cv=document.createElement('canvas');cv.width=img.width;cv.height=img.height;"+
  "  const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);"+
  "  const d=ctx.getImageData(0,0,cv.width,cv.height);"+
  "  if((app.renderer.gl||"+(!!fx.alwaysUnpremultiply)+")&&!"+(!!fx.rawExtract)+")for(let i=0;i<d.data.length;i+=4){const a=d.data[i+3];if(a===0||a===255)continue;for(let c=0;c<3;c++)d.data[i+c]=Math.min(255,Math.round(d.data[i+c]*255/a))}"+
  "  ctx.putImageData(d,0,0);const blob=await new Promise(r=>cv.toBlob(r,'image/png'));"+
  "  const buf=new Uint8Array(await blob.arrayBuffer());let s='';for(let i=0;i<buf.length;i+=0x8000)s+=String.fromCharCode.apply(null,buf.subarray(i,i+0x8000));return btoa(s)};"+
  " const out=[];for(const s of steps){if(s.configure)fx.configure(norm(s.configure));fx.seek(s.seek);out.push({label:s.label,b64:await shot()})}"+
  " const actual=app.renderer.gl?'webgl':'webgpu';fx.destroy();app.destroy(true);return {actual,out};};"+
  'window.__exportedReady=true;</script>';
 const server=http.createServer((req,res)=>{
  const url=req.url.split('?')[0];
  if(url==='/'){res.writeHead(200,{'content-type':'text/html'});res.end(page);return}
  if(url==='/favicon.ico'){res.writeHead(204);res.end();return}
  if(url.startsWith('/pkg/')&&pkgFiles.has(url.slice(5))){res.writeHead(200,{'content-type':'text/javascript'});res.end(pkgFiles.get(url.slice(5)));return}
  res.writeHead(404);res.end('nf');
 });
 return new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server)));
}

async function main(){
 const keys=target==='all'?Object.keys(EDITORS).filter(k=>!EDITORS[k].reference):[target];
 for(const k of keys)if(!EDITORS[k])throw Error('unknown editor '+k);
 const browser=await chromium.launch({headless:true,
  ...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{}),
  args:['--no-sandbox',...gpuArgs]});
 const all=[];
 try{
  for(const k of keys){
   const t0=Date.now();
   const r=await runEditor(browser,k,EDITORS[k]);r.seconds=Math.round((Date.now()-t0)/1000);all.push(r);
   // A run that executed no check proves nothing (e.g. --only with an unknown section): it is a failure, not a pass.
   if(r.checks.length===0)r.failures.push({name:'no checks executed',detail:'--only='+(flag('only')||'')});
   const stale=r.failures;
   console.log((stale.length?'FAIL ':'PASS ')+k.padEnd(9)+' checks='+r.checks.length+' failed='+stale.length+' backend='+(r.backend?.actual||'?')+' '+r.seconds+'s');
   for(const f of stale.slice(0,Number(process.env.SHOW_FAILS||6)))console.log('   - '+f.name+' :: '+f.detail);
   if(r.notes&&Object.keys(r.notes).length)console.log('   notes '+JSON.stringify(r.notes).slice(0,900));
  }
 }finally{await browser.close()}
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({backend,hardware,dir,editors:all},null,1));
 const failed=all.filter(r=>r.failures.length>0);
 console.log('RESULT '+(failed.length?'FAIL':'PASS')+' editors='+all.length+' failedEditors='+failed.map(r=>r.editor).join(','));
 process.exitCode=failed.length?1:0;
}
main().catch(e=>{console.error(e.stack||e);process.exitCode=2});
