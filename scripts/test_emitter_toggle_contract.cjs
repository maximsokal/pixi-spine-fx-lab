#!/usr/bin/env node
'use strict';
// Cross-editor contract: a REAL click on #emitter-enabled / #emitter-visible must change
// the editor's live model, not only the checkbox (BUG-018 / BUG-020).
//
// The result of every editor is compared with an explicit expectation:
//   FIXED        must PASS.  A failure is a REGRESSION and fails the run.
//   KNOWN_FAIL   documented defect (see card). A failure is reported as XFAIL and does NOT
//                count as a pass. A pass is an UNEXPECTED PASS and fails the run, so the
//                list can never hide a fix or silently drift.
//   NO_CONTROL   the editor has no emitter checkbox (defect not reproduced). If the control
//                appears, the run fails until the expectation is reviewed.
// Any exception, timeout or missing editor global is an ERROR and fails the run.
// STRICT=1 additionally fails the run while any KNOWN_FAIL editor remains.
// Status: BUG-018 and BUG-020 are fixed, so every editor row is FIXED or NO_CONTROL; the KNOWN_FAIL
// mechanism is kept (self-tested) for future documented defects.
//
// A KNOWN_FAIL is accepted ONLY for the exact documented signature: for BOTH
// #emitter-enabled and #emitter-visible the control exists, the click really flipped the
// checkbox, the model value is unchanged, and the page raised no error. A missing control,
// a click that did not take effect, a partial failure (one flag follows, the other does not),
// an exception, or any page error is an ERROR, never an XFAIL.
// `--self-test` checks the classifier itself against synthetic observations.
const path=require('node:path'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..');
const CARD={'BUG-020':'docs/bugs/BUG-020.md'};
const EDITORS=[
 ['Water_Ripples_Lab.html','RipplesEditor','FIXED','BUG-018'],
 ['Embers_Sparks_Lab.html','EmbersEditor','FIXED','BUG-020'],
 ['Heat_Haze_Lab.html','HazeEditor','FIXED','BUG-020'],
 ['Rainfall_Lab.html','RainEditor','FIXED','BUG-020'],
 ['Rising_Bubbles_Lab.html','BubblesEditor','FIXED','BUG-020'],
 ['Smoke_Plume_Lab.html','SmokeEditor','FIXED','BUG-020'],
 ['Steam_Jet_Lab.html','SteamEditor','FIXED','BUG-020'],
 ['Water_Splash_Lab.html','SplashEditor','FIXED','BUG-020'],
 ['Waterfall_Lab.html','WaterfallEditor','FIXED','BUG-020'],
 ['Wind_Gust_Lab.html','WindEditor','FIXED','BUG-020'],
 ['Fire_Explosion_Lab.html','ExplosionEditor','NO_CONTROL','BUG-020 (not reproduced)'],
 ['Fireball_Projectile_Lab.html','ProjectileEditor','NO_CONTROL','BUG-020 (not reproduced)'],
 ['Torch_Flame_Lab.html','TorchEditor','NO_CONTROL','BUG-020 (not reproduced)']
];
// Pure classifier, unit-tested by --self-test. `obs` is {enabled,visible} where each entry is
// null (control missing) or {before,ui,model}. Returns {outcome,reason}.
function classify(obs,pageErrors=[]){
 if(pageErrors.length)return {outcome:'ERROR',reason:'page errors: '+pageErrors.join(' | ')};
 const keys=['enabled','visible'];
 if(keys.every(k=>obs[k]===null))return {outcome:'NO_CONTROL',reason:'no emitter controls'};
 const missing=keys.filter(k=>obs[k]===null);
 if(missing.length)return {outcome:'ERROR',reason:'control missing: #emitter-'+missing.join(', #emitter-')};
 const noClick=keys.filter(k=>obs[k].ui===obs[k].before);
 if(noClick.length)return {outcome:'ERROR',
  reason:'click did not flip the checkbox for '+noClick.join(', ')+' (test environment)'};
 const follows=keys.filter(k=>obs[k].model===obs[k].ui);
 if(follows.length===keys.length)return {outcome:'PASS',reason:'model follows both checkboxes'};
 const stale=keys.filter(k=>obs[k].model===obs[k].before&&obs[k].model!==obs[k].ui);
 if(stale.length===keys.length)return {outcome:'FAIL',
  reason:'checkbox flipped but model unchanged for enabled and visible (BUG-020 signature)'};
 return {outcome:'ERROR',reason:'partial or unrecognised failure: '+JSON.stringify(obs)};
}
async function probe(browser,file,global){
 const page=await browser.newPage({viewport:{width:1400,height:1000},offline:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 try{
  await page.goto(pathToFileURL(path.join(root,'assets',file)).href);
  await page.waitForFunction(g=>{try{return !!eval(g).getApp()}catch{return false}},global,{timeout:60000});
  const obs={};
  for(const key of ['enabled','visible']){
   const sel='#emitter-'+key;
   if(!(await page.locator(sel).count())){obs[key]=null;continue}
   const before=await page.evaluate(([g,k])=>eval(g).getSettings().emitters[0][k],[global,key]);
   await page.locator(sel).click({timeout:10000});
   const ui=await page.locator(sel).isChecked();
   const model=await page.evaluate(([g,k])=>eval(g).getSettings().emitters[0][k],[global,key]);
   obs[key]={before,ui,model};
  }
  return {...classify(obs,errors),obs};
 }catch(e){return {outcome:'ERROR',reason:String(e.message||e).split('\n')[0]}}
 finally{await page.close()}
}
function selfTest(){
 const A=require('node:assert/strict');
 const ok={before:true,ui:false,model:false},stale={before:true,ui:false,model:true},
  noClick={before:true,ui:true,model:true};
 const cases=[
  [{enabled:ok,visible:ok},[],'PASS'],
  [{enabled:stale,visible:stale},[],'FAIL'],
  [{enabled:null,visible:null},[],'NO_CONTROL'],
  [{enabled:stale,visible:null},[],'ERROR'],      // missing control must not look like XFAIL
  [{enabled:null,visible:stale},[],'ERROR'],
  [{enabled:ok,visible:stale},[],'ERROR'],        // partial failure is not the documented defect
  [{enabled:stale,visible:ok},[],'ERROR'],
  [{enabled:noClick,visible:noClick},[],'ERROR'], // click had no effect: environment problem
  [{enabled:stale,visible:stale},['boom'],'ERROR']// any page error
 ];
 for(const [obs,errs,want] of cases)A.equal(classify(obs,errs).outcome,want,JSON.stringify([obs,errs]));
 // verdict mapping: only a FAIL on a KNOWN_FAIL editor may become XFAIL
 for(const o of ['NO_CONTROL','ERROR','PASS'])
  A.notEqual(verdict('KNOWN_FAIL',{outcome:o}),'XFAIL',o+' must not map to XFAIL');
 A.equal(verdict('KNOWN_FAIL',{outcome:'FAIL'}),'XFAIL');
 A.equal(verdict('KNOWN_FAIL',{outcome:'PASS'}),'UNEXPECTED_PASS');
 A.equal(verdict('FIXED',{outcome:'FAIL'}),'REGRESSION');
 A.equal(verdict('FIXED',{outcome:'ERROR'}),'ERROR');
 A.equal(verdict('NO_CONTROL',{outcome:'NO_CONTROL'}),'NOT_APPLICABLE');
 A.equal(verdict('NO_CONTROL',{outcome:'PASS'}),'UNEXPECTED_CONTROL');
 console.log('SELF-TEST OK ('+cases.length+' classifier cases, verdict mapping)');
}
function verdict(expect,r){
 if(r.outcome==='ERROR')return 'ERROR';
 if(expect==='FIXED')return r.outcome==='PASS'?'PASS':r.outcome==='FAIL'?'REGRESSION':'ERROR';
 if(expect==='KNOWN_FAIL')return r.outcome==='FAIL'?'XFAIL':r.outcome==='PASS'?'UNEXPECTED_PASS':'ERROR';
 return r.outcome==='NO_CONTROL'?'NOT_APPLICABLE':'UNEXPECTED_CONTROL';
}
async function run(){
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const browser=await chromium.launch({headless:true,
  ...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{}),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-webgl']});
 const rows=[],tally={PASS:0,XFAIL:0,NOT_APPLICABLE:0,REGRESSION:0,UNEXPECTED_PASS:0,
  UNEXPECTED_CONTROL:0,ERROR:0};
 try{
  for(const [file,global,expect,card] of EDITORS){
   const r=await probe(browser,file,global);const v=verdict(expect,r);
   tally[v]++;
   rows.push({editor:file,expect,card,verdict:v,reason:r.reason,observed:r.obs||null});
   console.log(v.padEnd(18),file.padEnd(30),'expect='+expect.padEnd(10),card,v==='ERROR'||v==='UNEXPECTED_PASS'||v==='REGRESSION'?'-- '+r.reason:'');
  }
 }finally{await browser.close()}
 console.log(JSON.stringify({tally,rows}));
 const hard=tally.REGRESSION+tally.UNEXPECTED_PASS+tally.UNEXPECTED_CONTROL+tally.ERROR;
 const strictFail=process.env.STRICT==='1'&&tally.XFAIL>0;
 if(hard||strictFail){
  console.log('CONTRACT RESULT: FAIL ('+(hard?'unexpected results':'known failures remain under STRICT=1')+')');
  process.exitCode=1;return;
 }
 console.log('CONTRACT RESULT: '+(tally.XFAIL?'OK-WITH-KNOWN-FAILURES':'OK')+'  fixed='+tally.PASS+
  '  known-failing(NOT passing)='+tally.XFAIL+'  not-applicable='+tally.NOT_APPLICABLE+
  '  see '+Object.values(CARD).join(', '));
}
if(process.argv.includes('--self-test'))selfTest();
else run().catch(e=>{console.error(e.stack||e);process.exitCode=1});
