const path=require('path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE);
(async()=>{
 const b=await chromium.launch({headless:true,executablePath:process.env.BROWSER_EXECUTABLE,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-webgl']});
 for(const f of process.argv.slice(2)){
  const p=await b.newPage({viewport:{width:1460,height:1100},offline:true});
  const errs=[];p.on('pageerror',e=>errs.push(e.message));
  await p.goto('file:///'+path.resolve(f).replace(/\\/g,'/'));
  await p.waitForFunction(()=>{try{return !!HazeEditor.getApp()}catch{return false}},null,{timeout:60000});
  const defaults=await p.evaluate(()=>HazeEditor.getSettings());
  await p.evaluate(v=>HazeEditor.setSettings(v),defaults);
  const info=await p.evaluate(()=>{
   const svg=document.getElementById('trajectoryHandles'),h=svg.querySelector('[data-handle="c1"]');
   const r=h.getBoundingClientRect(),cx=r.x+r.width/2,cy=r.y+r.height/2;
   const top=document.elementFromPoint(cx,cy);
   return {hidden:svg.hidden,rect:[r.x,r.y,r.width,r.height],top:top&&(top.tagName+'#'+top.id+'.'+top.className+' '+(top.dataset&&top.dataset.handle)),
    svgBox:JSON.stringify(svg.getBoundingClientRect()),anchorType:HazeEditor.getSettings().emitters[0].anchor.type,
    c1:HazeEditor.getSettings().emitters[0].path.segments[0].p1,vis:getComputedStyle(svg).display+'/'+getComputedStyle(svg).pointerEvents}});
  console.log(f,JSON.stringify(info));
  const bb=await p.locator('#trajectoryHandles [data-handle="c1"]').boundingBox();
  const ev=[];await p.exposeFunction('logEv',s=>ev.push(s));
  await p.evaluate(()=>{const svg=document.getElementById('trajectoryHandles');['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'].forEach(t=>svg.addEventListener(t,e=>logEv(t+':'+(e.target.dataset&&e.target.dataset.handle))))});
  await p.mouse.move(bb.x+bb.width/2,bb.y+bb.height/2);await p.mouse.down();
  await p.mouse.move(bb.x+22,bb.y-16,{steps:5});await p.mouse.up();
  const after=await p.evaluate(()=>HazeEditor.getSettings().emitters[0].path.segments[0].p1);
  console.log(' events',ev.join(' ')); console.log(' c1 after',JSON.stringify(after),'errs',JSON.stringify(errs));
  await p.close();
 }
 await b.close();
})();
