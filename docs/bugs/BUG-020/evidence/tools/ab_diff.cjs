'use strict';
const path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE);
const P=require(path.resolve('scripts/fx_visual_png.cjs'));
const [G,oldHtml,newHtml]=process.argv.slice(2);
const FR=[0,10,20,30,39,55];
async function frames(browser,file){
 const page=await browser.newPage({viewport:{width:1400,height:1000},offline:true});
 const errs=[];page.on('pageerror',e=>errs.push(e.message));
 await page.goto(pathToFileURL(path.resolve(file)).href);
 await page.waitForFunction(g=>{try{return !!eval(g).getApp()}catch{return false}},G,{timeout:60000});
 const out=[];
 for(const f of FR){const a=await page.evaluate(async([g,f])=>{const E=eval(g);E.stop();E.seek(f/60);return Array.from(await E.extractBytes())},[G,f]);out.push(P.decodePng(Buffer.from(a)))}
 await page.close();return {out,errs};
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-webgl']});
 const a=await frames(browser,oldHtml),b=await frames(browser,newHtml);
 const rows=FR.map((f,i)=>{const d=P.comparePixels(a.out[i],b.out[i],{step:1,channelTolerance:0}).changedPixels;const dr=P.countAlpha(a.out[i]);return f+':'+d+'/'+(dr.partial+dr.opaque)+'/'+a.out[i].width});
 console.log(G,'changed/drawn(A) per frame',rows.join(' '),'errs',a.errs.length+b.errs.length);
 await browser.close();
})();
