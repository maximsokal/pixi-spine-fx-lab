'use strict';
const path=require('node:path'),{pathToFileURL}=require('node:url'),crypto=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE);
const [oldHtml,newHtml,backend='webgl2']=process.argv.slice(2);
async function frames(browser,file){
 const page=await browser.newPage({viewport:{width:1400,height:1000},offline:true});
 const errs=[];page.on('pageerror',e=>errs.push(e.message));
 await page.goto(pathToFileURL(path.resolve(file)).href);
 await page.waitForFunction(()=>{try{return !!WaterfallEditor.getApp()}catch{return false}},null,{timeout:60000});
 if(backend!=='webgl2'){await page.selectOption('#backend',backend);
  await page.waitForFunction(w=>WaterfallEditor.getActualBackend().actual===w,backend,{timeout:60000});}
 const out=[];
 for(const f of [0,7,15,23,31,39,47,59]){
  const h=await page.evaluate(async f=>{WaterfallEditor.stop();WaterfallEditor.seek(f/60);
   const b=await WaterfallEditor.extractBytes();return Array.from(b)},f);
  out.push(crypto.createHash('sha256').update(Buffer.from(h)).digest('hex').slice(0,16));
 }
 const act=await page.evaluate(()=>WaterfallEditor.getActualBackend().actual);
 await page.close();return {out,errs,act};
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE,
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--enable-unsafe-webgpu']});
 const a=await frames(browser,oldHtml),b=await frames(browser,newHtml);
 console.log(JSON.stringify({backend:a.act,old:a.out,new:b.out,errs:[a.errs,b.errs],equal:JSON.stringify(a.out)===JSON.stringify(b.out)}));
 await browser.close();
})();
