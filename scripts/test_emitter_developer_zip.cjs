#!/usr/bin/env node
'use strict';
// BUG-020: Developer ZIPs obtained through the STANDARD editor buttons (#webglZip / #webgpuZip) after
// editing settings through the real UI must (1) carry exactly the edited preset, (2) build with Vite and
// (3) launch in a browser and draw. Usage:
//   node scripts/test_emitter_developer_zip.cjs <editor|all> [--out=DIR] [--backends=webgl,webgpu]
// Env: PLAYWRIGHT_MODULE, BROWSER_EXECUTABLE, VITE_ENV (dir whose node_modules holds pixi.js/spine-pixi-v8/vite),
//      FX_GPU_MODE=hardware (default software), FX_ENABLE_UNSAFE_WEBGPU.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),cp=require('node:child_process'),
 A=require('node:assert/strict');
const {EDITORS}=require('./emitter_live_model_fixtures.cjs');
const root=path.resolve(__dirname,'..');
const arg=n=>(process.argv.find(a=>a.startsWith('--'+n+'='))||'').split('=').slice(1).join('=');
const which=process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'all';
const out=path.resolve(arg('out')||path.join(process.env.TEMP||'.','bug020_dev_zip'));
const backends=(arg('backends')||'webgl,webgpu').split(',');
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
async function main(){
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 fs.mkdirSync(out,{recursive:true});
 const hardware=process.env.FX_GPU_MODE==='hardware';
 const args=['--no-sandbox','--enable-unsafe-webgpu',...(hardware?['--ignore-gpu-blocklist','--enable-features=Vulkan']:
  ['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--use-vulkan=swiftshader','--enable-features=Vulkan'])];
 const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{}),args});
 const results=[];let failed=0;
 const names=which==='all'?Object.keys(EDITORS).filter(k=>!EDITORS[k].reference):[which];
 try{for(const key of names){
  const fx=EDITORS[key];
  for(const be of backends){
   const tag=key+'-'+be,t0=Date.now();
   try{
    const page=await browser.newPage({viewport:{width:1400,height:1000},acceptDownloads:true});
    const errs=[];page.on('pageerror',e=>errs.push(e.message));
    await page.goto('file:///'+path.join(root,'assets',fx.file).replace(/\\/g,'/'));
    await page.waitForFunction(g=>{try{return !!eval(g).getApp()}catch{return false}},fx.global,{timeout:60000});
    await page.evaluate(g=>{window.E=eval(g)},fx.global);
    await editViaUi(page,fx);
    const edited=await page.evaluate(()=>E.getSettings());
    const [dl]=await Promise.all([page.waitForEvent('download',{timeout:120000}),page.locator('#'+be+'Zip').click()]);
    const zip=path.join(out,tag+'.zip');await dl.saveAs(zip);
    await page.close();
    const dir=path.join(out,tag);fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir,{recursive:true});
    cp.execFileSync('python',['-I','-c','import sys,zipfile;zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])',zip,dir]);
    // (1) preset in the ZIP == edited state
    const preset=JSON.parse(fs.readFileSync(path.join(dir,'public','preset.json'),'utf8'));
    const embedded=preset.settings||preset.config||preset;
    const norm=s=>JSON.parse(JSON.stringify(s));
    A.deepEqual(norm(embedded.emitters),norm(edited.emitters),'ZIP preset emitters differ from the edited editor state');
    A.equal(embedded.emitters.length,2);A.equal(embedded.emitters[1].visible,false);A.equal(embedded.emitters[0].x,37);
    // (2) vite build with pinned shared dependencies
    const nm=path.join(dir,'node_modules');
    if(!fs.existsSync(nm))fs.symlinkSync(path.join(viteEnv,'node_modules'),nm,'junction');
    const vite=path.join(viteEnv,'node_modules','vite','bin','vite.js');
    cp.execFileSync(process.execPath,[vite,'build'],{cwd:dir,stdio:'pipe',timeout:240000});
    A.ok(fs.existsSync(path.join(dir,'dist','index.html')),'vite build produced no dist/index.html');
    // (3) launch the real built project and require drawn pixels without errors
    const srv=await serve(path.join(dir,'dist'));
    const p2=await browser.newPage({viewport:{width:680,height:680}});const e2=[],ext=[];
    p2.on('pageerror',e=>e2.push(e.message));p2.on('console',c=>{if(c.type()==='error')e2.push(c.text())});
    p2.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith('http://127.0.0.1:'+srv.address().port))ext.push(r.url())});
    await p2.goto('http://127.0.0.1:'+srv.address().port+'/');
    await p2.waitForFunction(()=>document.querySelector('canvas')?.width>0,null,{timeout:60000});
    await p2.waitForTimeout(1500);
    const shot=await p2.locator('canvas').screenshot();
    await p2.close();srv.close();
    A.ok(shot.length>1200,'exported project canvas looks empty ('+shot.length+' bytes)');
    A.deepEqual(e2,[],'exported project raised errors');A.deepEqual(ext,[],'exported project contacted a remote host');
    results.push({tag,ok:true,s:Math.round((Date.now()-t0)/1000)});
    console.log('PASS',tag,(Date.now()-t0)/1000+'s');
   }catch(e){failed++;results.push({tag,ok:false,error:String(e.message).split('\n').slice(0,3).join(' | ')});console.log('FAIL',tag,String(e.message).split('\n').slice(0,3).join(' | '))}
  }}}finally{await browser.close()}
 fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(results,null,1));
 console.log('RESULT',failed?'FAIL':'PASS','cases='+results.length,'failed='+failed);
 process.exitCode=failed?1:0;
}
main().catch(e=>{console.error(e.stack||e);process.exitCode=1});
