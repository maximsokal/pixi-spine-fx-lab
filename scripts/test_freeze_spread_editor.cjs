'use strict';
const A=require('node:assert/strict'),{test}=require('node:test'),fs=require('node:fs'),path=require('node:path');
const U=require('../assets/freeze-spread/src/freeze-spread-authoring.js'),E=require('../assets/freeze-spread/src/freeze-spread-export-ui.js'),R=require('../assets/freeze-spread/src/freeze-spread-runtime.js');
const src=path.join(__dirname,'../assets/freeze-spread/src'),editor=fs.readFileSync(path.join(src,'freeze-spread-editor.js'),'utf8'),html=fs.readFileSync(path.join(src,'ui.html'),'utf8');
test('timeline and origin helpers clamp to the forty authored frames',()=>{
 A.equal(U.COUNT,40);A.equal(U.FPS,60);A.equal(U.lastFrame(),39);
 A.equal(U.frameTime(.51),Math.floor(.51*60+1e-8)/60);A.equal(U.frameTime(-1),0);A.equal(U.frameTime(99),39/60);
 for(const bad of [NaN,Infinity,'0'])A.throws(()=>U.frameTime(bad),/Freeze authoring/);
 A.equal(U.advance(0,-1),0);A.equal(U.advance(39/60,1),39/60);A.ok(Math.abs(U.advance(.1,.05)-.15)<1e-12);
 A.equal(U.clampOrigin(-4,23),0);A.equal(U.clampOrigin(99,23),23);A.equal(U.clampOrigin(4.6,23),5);
 A.deepEqual(U.dragOrigin({x:1,y:1},-3,99,24,16),{x:0,y:15});
 A.throws(()=>U.dragOrigin(null,1,1,24,16),/Freeze authoring/);
 const canvas={width:200,height:100,getBoundingClientRect:()=>({left:10,top:20,width:100,height:50})};
 A.deepEqual(U.pointerToRaster({clientX:60,clientY:45},canvas),{x:100,y:50});
 A.throws(()=>U.pointerToRaster({clientX:1,clientY:1},{getBoundingClientRect:()=>({left:0,top:0,width:0,height:0})}),/Freeze authoring/);
 A.throws(()=>U.collectPng([{name:'a.png'},{name:'b.png'}]),/exactly one/);
 A.throws(()=>U.collectPng([{name:'a.jpg'}]),/PNG/);
 A.equal(U.collectPng([{name:'a.png'}]).name,'a.png');
});
test('pointerToRaster maps a visible surface onto an explicit raster size and validates both',()=>{
 // BUG-001: the editor hides the CPU canvas behind the Pixi canvas, so the mapping must work from #surface and the plan size.
 const rect=(left,top,width,height)=>({left,top,width,height}),surface=r=>({getBoundingClientRect:()=>r});
 // Rectangular raster on a differently scaled surface: X and Y scale independently (x*2, y*4).
 const wide=surface(rect(10,20,320,50)),raster={width:640,height:200};
 A.deepEqual(U.pointerToRaster({clientX:10+160,clientY:20+25},wide,raster),{x:320,y:100});
 A.deepEqual(U.pointerToRaster({clientX:10+161,clientY:20+25},wide,raster),{x:322,y:100},'only X moves with clientX');
 A.deepEqual(U.pointerToRaster({clientX:10+160,clientY:20+26},wide,raster),{x:320,y:104},'only Y moves with clientY');
 A.deepEqual(U.pointerToRaster({clientX:10,clientY:20},wide,raster),{x:0,y:0});
 A.deepEqual(U.pointerToRaster({clientX:330,clientY:70},wide,raster),{x:640,y:200});
 A.deepEqual(U.pointerToRaster({clientX:-90,clientY:-30},wide,raster),{x:-200,y:-200},'outside points are not clamped here; dragOrigin clamps');
 // The raster size wins over the element's own width/height attributes (a hidden CPU canvas keeps its attributes).
 A.deepEqual(U.pointerToRaster({clientX:60,clientY:45},{width:999,height:999,getBoundingClientRect:()=>rect(10,20,100,50)},{width:200,height:100}),{x:100,y:50});
 // The legacy two-argument form keeps its meaning.
 const canvas={width:200,height:100,getBoundingClientRect:()=>rect(10,20,100,50)};
 A.deepEqual(U.pointerToRaster({clientX:60,clientY:45},canvas),{x:100,y:50});
 // A zero-size surface (a hidden element) is still rejected, with or without a raster.
 const hidden=surface(rect(0,0,0,0));
 A.throws(()=>U.pointerToRaster({clientX:1,clientY:1},hidden,raster),/Freeze authoring: invalid canvas bounds/);
 A.throws(()=>U.pointerToRaster({clientX:1,clientY:1},surface(rect(0,0,10,0)),raster),/invalid canvas bounds/);
 A.throws(()=>U.pointerToRaster({clientX:1,clientY:1},surface(rect(0,0,0,10)),raster),/invalid canvas bounds/);
 A.throws(()=>U.pointerToRaster({clientX:1,clientY:1},null,raster),/invalid canvas/);
 // Raster sizes are validated: positive finite numbers only, in the explicit and the legacy form.
 for(const bad of [{width:0,height:10},{width:10,height:0},{width:-1,height:10},{width:NaN,height:10},{width:10,height:Infinity},{width:'10',height:10},{width:10},{height:10},null])
  A.throws(()=>U.pointerToRaster({clientX:1,clientY:1},wide,bad),/Freeze authoring: invalid raster size/,JSON.stringify(bad));
 A.throws(()=>U.pointerToRaster({clientX:1,clientY:1},surface(rect(0,0,10,10))),/invalid raster size/,'no raster and no canvas attributes');
 A.throws(()=>U.pointerToRaster({clientX:1,clientY:1},{width:0,height:5,getBoundingClientRect:()=>rect(0,0,10,10)}),/invalid raster size/);
});
test('export UI maps signed center offsets onto the source raster and validates fields',()=>{
 A.deepEqual(E.readSpec({x:'10',y:'-5',width:'100',height:'80',frames:''},512,512,40),{crop:{x:216,y:211,width:100,height:80},frameCount:40});
 A.deepEqual(E.readSpec({x:'0',y:'0',width:'1',height:'1',frames:'7'},9,5,40),{crop:{x:4,y:2,width:1,height:1},frameCount:7});
 for(const bad of [{x:'a',y:'0',width:'10',height:'10',frames:''},{x:'0',y:'0',width:'0',height:'10',frames:''},{x:'0',y:'0',width:'10',height:'10',frames:'0'},{x:'0',y:'0',width:'10',height:'10',frames:'-1'}])A.throws(()=>E.readSpec(bad,512,512,40),/Invalid/);
});
test('single export controller reports, downloads and cancels exactly once',async()=>{
 const events=[],controller=E.createController({request:()=>({crop:{x:0,y:0,width:4,height:4},frameCount:2}),bake:async({signal,progress})=>{progress(1,2);A.equal(signal.aborted,false);return {zip:Uint8Array.of(9)};},begin:()=>events.push('begin'),end:()=>events.push('end'),progress:n=>events.push('p'+n),report:(m,error)=>events.push((error?'E:':'I:')+m),download:zip=>events.push('D:'+zip[0])});
 A.equal(await controller.run(),true);A.deepEqual(events,['begin','p0','p1','D:9','I:PNG sequence exported','end']);A.equal(controller.active,false);A.equal(controller.cancel(),false);
 const bad=E.createController({request:()=>{throw Error('bad fields');},bake:async()=>{},begin:()=>{},end:()=>{},progress:()=>{},report:(m,e)=>events.push((e?'E:':'I:')+m),download:()=>{}});
 A.equal(await bad.run(),false);A.equal(events.at(-1),'E:bad fields');
 let rejectBake;const pending=new Promise((_,reject)=>{rejectBake=reject;}),cancelled=E.createController({request:()=>({crop:{x:0,y:0,width:4,height:4},frameCount:1}),bake:({signal})=>{signal.addEventListener('abort',()=>rejectBake(Error('cancelled')));return pending;},begin:()=>{},end:()=>events.push('end2'),progress:()=>{},report:(m,e)=>events.push((e?'E:':'I:')+m),download:()=>{}});
 const running=cancelled.run();await new Promise(r=>setTimeout(r,0));A.equal(cancelled.cancel(),true);A.equal(await running,false);
 A.equal(events.at(-2),'I:PNG export cancelled');A.equal(events.at(-1),'end2');
});
test('editor is offline, references the shared plan and every DOM id exists in ui.html',()=>{
 const ids=[...new Set([...editor.matchAll(/\$\('([^']+)'\)/g)].map(m=>m[1]))];
 A.ok(ids.length>20);
 for(const id of ids)A.ok(html.includes('id="'+id+'"'),'ui.html missing #'+id);
 for(const banned of ['fetch(','XMLHttpRequest','WebSocket','import('])A.equal(editor.includes(banned),false,banned);
 for(const needle of ['FxFreezeSpread','S.compile','R.createPreview','X.bakeSequence','D.developer','FxCurveEditor.mount','S.PARAMETERS','S.PALETTES'])A.ok(editor.includes(needle),needle);
 A.equal(html.split('<!-- CORES -->').length-1,1);A.equal(html.split('<!-- APP -->').length-1,1);A.equal(html.split('__LICENSES__').length-1,1);
});
test('demo silhouette is deterministic, hollow and bounded; preview draws exact plan frames',()=>{
 const a=R.demoRgba(64,48),b=R.demoRgba(64,48);A.deepEqual(a,b);A.equal(a.length,64*48*4);
 const alphas=new Set(a.filter((_,i)=>i%4===3));A.deepEqual([...alphas].sort(),[0,255]);
 A.throws(()=>R.demoRgba(0,10),/Freeze runtime/);
 const calls=[],context={putImageData:(img,x,y)=>calls.push([img.width,img.height,x,y])},canvas={width:0,height:0,getContext:()=>context};
 class ImageData{constructor(data,w,h){A.ok(data instanceof Uint8ClampedArray);this.data=data;this.width=w;this.height=h;}}
 const plan={width:4,height:3,sample:i=>{A.ok(Number.isInteger(i)&&i>=0&&i<40);return {rgba:new Uint8Array(4*3*4).fill(i)};}};
 const preview=R.createPreview({canvas,plan,env:{ImageData}});
 A.equal(canvas.width,4);A.equal(canvas.height,3);
 preview.draw(7);A.equal(preview.frame,7);A.deepEqual(calls,[[4,3,0,0]]);
 A.throws(()=>preview.draw(40),/Freeze runtime/);
 A.throws(()=>R.createPreview({canvas:{},plan}),/Freeze runtime/);
});
test('every Freeze Spread module is a strict UMD file with a distinct global',()=>{
 const files=fs.readdirSync(src).filter(f=>f.endsWith('.js')).sort();
 A.deepEqual(files,['freeze-mask.js','freeze-spread-authoring.js','freeze-spread-core.js','freeze-spread-developer.js','freeze-spread-editor.js','freeze-spread-export-ui.js','freeze-spread-export.js','freeze-spread-runtime.js','freeze-static.js']);
 for(const file of files.filter(f=>f.startsWith('freeze-spread-')&&f!=='freeze-spread-editor.js')){
  const text=fs.readFileSync(path.join(src,file),'utf8');
  A.ok(text.includes("'use strict'"),file);A.match(text,/(module\.exports|root\.FxFreeze)/,file);
 }
 const globals=files.filter(f=>f.startsWith('freeze-spread-')&&f!=='freeze-spread-editor.js').map(f=>fs.readFileSync(path.join(src,f),'utf8').match(/root\.(FxFreeze\w+)=/)?.[1]);
 A.deepEqual(globals,['FxFreezeSpreadAuthoring','FxFreezeSpread','FxFreezeSpreadDeveloper','FxFreezeSpreadExportUi','FxFreezeSpreadExport','FxFreezeSpreadRuntime']);
});
