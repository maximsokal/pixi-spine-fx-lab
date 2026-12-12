#!/usr/bin/env node
'use strict';
// BUG-003 targeted regression: the Play/Pause button label, the model's playing flag and the real time progress
// must agree in the 13 emitter editors that used to disagree (12 at startup, 13 after #defaults).
// Every state is asserted from application state (E.getPlaying / E.getTime) and the real button text, never from source text.
//
// Usage: node scripts/test_play_pause_state.cjs [editor|all] [--json=FILE]
// Env: FX_EDITOR_DIR (default assets), PLAYWRIGHT_MODULE, BROWSER_EXECUTABLE
// Per editor and scenario the status is PASS | FAIL | NOT RUN (a mandatory precondition was not met, e.g. the editor
// was not really playing before Reset/Defaults) | N/A (the control does not exist; never counted as PASS).
// Overall: any FAIL -> FAIL (exit 1); otherwise any NOT RUN -> NOT RUN (exit 2); otherwise PASS (exit 0).
const fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'..');
const dir=path.resolve(process.env.FX_EDITOR_DIR||path.join(root,'assets'));
const argv=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=n=>(process.argv.find(a=>a.startsWith('--'+n+'='))||'').slice(n.length+3);
// startsPlaying: the documented startup state. Torch Flame keeps its automatic playback.
const EDITORS={
 embers:{file:'Embers_Sparks_Lab.html',global:'EmbersEditor',startsPlaying:false},
 explosion:{file:'Fire_Explosion_Lab.html',global:'ExplosionEditor',startsPlaying:false},
 projectile:{file:'Fireball_Projectile_Lab.html',global:'ProjectileEditor',startsPlaying:false},
 haze:{file:'Heat_Haze_Lab.html',global:'HazeEditor',startsPlaying:false},
 rain:{file:'Rainfall_Lab.html',global:'RainEditor',startsPlaying:false},
 bubbles:{file:'Rising_Bubbles_Lab.html',global:'BubblesEditor',startsPlaying:false},
 smoke:{file:'Smoke_Plume_Lab.html',global:'SmokeEditor',startsPlaying:false},
 steam:{file:'Steam_Jet_Lab.html',global:'SteamEditor',startsPlaying:false},
 ripples:{file:'Water_Ripples_Lab.html',global:'RipplesEditor',startsPlaying:false},
 splash:{file:'Water_Splash_Lab.html',global:'SplashEditor',startsPlaying:false},
 waterfall:{file:'Waterfall_Lab.html',global:'WaterfallEditor',startsPlaying:false},
 wind:{file:'Wind_Gust_Lab.html',global:'WindEditor',startsPlaying:false},
 torch:{file:'Torch_Flame_Lab.html',global:'TorchEditor',startsPlaying:true}
};
const SCENARIOS=['startup','play-click','reset-after-play','defaults-after-play'];
const SETTLE=350;

// One observation: model flag, real label and whether time moved over SETTLE ms.
async function observe(page,ms=SETTLE){
 const a=await page.evaluate(()=>({t:E.getTime(),p:E.getPlaying(),label:document.getElementById('play').textContent}));
 await page.waitForTimeout(ms);
 const b=await page.evaluate(()=>({t:E.getTime(),p:E.getPlaying(),label:document.getElementById('play').textContent}));
 return {before:a,after:b,moved:b.t!==a.t,playing:b.p,label:b.label,time:b.t};
}
const verdict=(o,expectPlaying,extra)=>{
 const problems=[];
 if(o.playing!==expectPlaying)problems.push('getPlaying()='+o.playing+' expected '+expectPlaying);
 if(o.label!==(o.playing?'Pause':'Play'))problems.push('label "'+o.label+'" disagrees with getPlaying()='+o.playing);
 if(o.moved!==o.playing)problems.push('time '+(o.moved?'advanced':'did not advance')+' while getPlaying()='+o.playing);
 if(extra)problems.push(...extra);
 return {status:problems.length?'FAIL':'PASS',problems,observed:{playing:o.playing,label:o.label,timeMoved:o.moved,time:o.time}};
};

async function open(browser,fx){
 const page=await browser.newPage({viewport:{width:1400,height:1080},offline:true});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.join(dir,fx.file)).href);
 await page.waitForFunction(g=>{try{return !!eval(g).getApp()}catch{return false}},fx.global,{timeout:60000});
 await page.evaluate(g=>{window.E=eval(g)},fx.global);
 return {page,errors};
}
// Bring the editor into a REAL playing state (flag, label and moving time) or report that it could not be reached.
async function ensurePlaying(page){
 for(let attempt=0;attempt<3;attempt++){
  if(!(await page.evaluate(()=>E.getPlaying())))await page.locator('#play').click();
  const o=await observe(page,250);
  if(o.playing&&o.moved&&o.label==='Pause')return {ok:true,observed:o};
  await page.locator('#reset').click();
 }
 return {ok:false};
}

async function runEditor(browser,name,fx){
 const out={editor:name,file:fx.file,scenarios:{}};
 const {page,errors}=await open(browser,fx);
 try{
  const s0=await observe(page);
  out.scenarios.startup=verdict(s0,fx.startsPlaying);
  out.scenarios.startup.expected={playing:fx.startsPlaying,label:fx.startsPlaying?'Pause':'Play'};

  // play-click: from the startup state, one click must flip it consistently and time must follow.
  const wasPlaying=await page.evaluate(()=>E.getPlaying());
  await page.locator('#play').click();
  const s1=await observe(page);
  out.scenarios['play-click']=verdict(s1,!wasPlaying);
  if(s1.playing===false)await page.locator('#play').click(); // restore to playing for the next preconditions

  for(const [scenario,selector,expectTimeZero] of [['reset-after-play','#reset',true],['defaults-after-play','#defaults',true]]){
   if(!(await page.locator(selector).count())){out.scenarios[scenario]={status:'N/A',problems:[],observed:null,note:selector+' does not exist'};continue;}
   const ready=await ensurePlaying(page);
   if(!ready.ok){out.scenarios[scenario]={status:'NOT RUN',problems:['precondition not met: editor could not be brought into a really playing state'],observed:null};continue;}
   await page.locator(selector).click();
   const o=await observe(page);
   const extra=[];
   if(expectTimeZero&&o.time!==0)extra.push('time is '+o.time+' after '+selector+' (expected 0 and stopped)');
   out.scenarios[scenario]=verdict(o,false,extra);
   out.scenarios[scenario].precondition={playingBefore:true,timeMovedBefore:ready.observed.moved,labelBefore:ready.observed.label};
  }
  out.pageErrors=errors;
  if(errors.length)for(const s of SCENARIOS)if(out.scenarios[s]&&out.scenarios[s].status==='PASS'){out.scenarios[s]={status:'FAIL',problems:['page errors: '+errors.join(' | ').slice(0,300)]};}
 }finally{await page.close()}
 const st=Object.values(out.scenarios).map(s=>s.status);
 out.status=st.includes('FAIL')?'FAIL':st.includes('NOT RUN')?'NOT RUN':'PASS';
 return out;
}

(async()=>{
 const keys=argv[0]&&argv[0]!=='all'?[argv[0]]:Object.keys(EDITORS);
 for(const k of keys)if(!EDITORS[k])throw Error('unknown editor '+k);
 const browser=await chromium.launch({headless:true,...(process.env.BROWSER_EXECUTABLE?{executablePath:process.env.BROWSER_EXECUTABLE}:{}),
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-webgl']});
 const all=[];
 try{
  for(const k of keys){
   let r;
   try{r=await runEditor(browser,k,EDITORS[k]);}
   catch(e){r={editor:k,file:EDITORS[k].file,status:'FAIL',scenarios:{},error:String(e.message||e).slice(0,300)};}
   all.push(r);
   console.log(r.status.padEnd(7)+k.padEnd(10)+SCENARIOS.map(s=>s+'='+(r.scenarios[s]?r.scenarios[s].status:'N/A')).join(' '));
   for(const s of SCENARIOS)if(r.scenarios[s]&&r.scenarios[s].problems&&r.scenarios[s].problems.length)console.log('   - '+s+': '+r.scenarios[s].problems.join('; '));
   if(r.error)console.log('   - error: '+r.error);
  }
 }finally{await browser.close()}
 const st=all.map(r=>r.status);
 const overall=!all.length||st.some(s=>!['PASS','FAIL','NOT RUN'].includes(s))?'FAIL':st.includes('FAIL')?'FAIL':st.includes('NOT RUN')?'NOT RUN':'PASS';
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({dir,status:overall,editors:all},null,1));
 console.log('RESULT '+overall+' editors='+all.length);
 process.exitCode=overall==='PASS'?0:overall==='NOT RUN'?2:1;
})().catch(e=>{console.error(e);process.exit(1)});
