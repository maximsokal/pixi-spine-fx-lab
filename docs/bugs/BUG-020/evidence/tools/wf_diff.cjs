'use strict';
const path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE);
const P=require(path.resolve('scripts/fx_visual_png.cjs'));
const [oldHtml,newHtml]=process.argv.slice(2);
async function frames(browser,file,fr){
 const page=await browser.newPage({viewport:{width:1400,height:1000},offline:true});
 await page.goto(pathToFileURL(path.resolve(file)).href);
 await page.waitForFunction(()=>{try{return !!WaterfallEditor.getApp()}catch{return false}},null,{timeout:60000});
 const out=[];
 for(const f of fr){const a=await page.evaluate(async f=>{WaterfallEditor.stop();WaterfallEditor.seek(f/60);return Array.from(await WaterfallEditor.extractBytes())},f);out.push(P.decodePng(Buffer.from(a)))}
 const cfg=await page.evaluate(()=>WaterfallEditor.getSettings().emitters[0].layers.streams&&{pathFollow:WaterfallEditor.getSettings().pathFollow,keys:Object.keys(WaterfallEditor.getSettings()).filter(k=>/path|mirror|follow/i.test(k))});
 await page.close();return {out,cfg};
}
(async()=>{
 const fr=[0,15,31,47,59];
 const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-webgl']});
 const a=await frames(browser,oldHtml,fr),b=await frames(browser,newHtml,fr);
 fr.forEach((f,i)=>{const d=P.comparePixels(a.out[i],b.out[i],{step:1,channelTolerance:0});const c=P.comparePixels(a.out[i],b.out[i],{step:1,channelTolerance:8});console.log('frame',f,'changed(tol0)',d.changedPixels,'changed(tol8)',c.changedPixels,'drawn',P.countAlpha(a.out[i]).partial+P.countAlpha(a.out[i]).opaque)});
 console.log(JSON.stringify(a.cfg));
 await browser.close();
})();
