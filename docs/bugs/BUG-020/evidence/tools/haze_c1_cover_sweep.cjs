const path=require('path');const {chromium}=require(process.env.PLAYWRIGHT_MODULE);
(async()=>{const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-webgl']});
for(const f of process.argv.slice(2)){const p=await b.newPage({viewport:{width:1460,height:1100},offline:true});
 await p.goto('file:///'+path.resolve(f).replace(/\\/g,'/'));await p.waitForFunction(()=>{try{return !!HazeEditor.getApp()}catch{return false}},null,{timeout:60000});
 const rows=[];for(let i=0;i<=20;i++){const t=i/20*1.5;
  rows.push(await p.evaluate(t=>{HazeEditor.seek(t);const svg=document.getElementById('trajectoryHandles'),c=svg.querySelector('[data-handle="c1"]').getBoundingClientRect(),
   top=document.elementFromPoint(c.x+c.width/2,c.y+c.height/2);return [t.toFixed(2),top.dataset.handle]},t))}
 const hit=rows.filter(r=>r[1]!=='c1');console.log(f.split(/[\\/]/).pop(),'times where c1 center is covered by another handle:',JSON.stringify(hit),'of',rows.length);await p.close()}
await b.close()})();
