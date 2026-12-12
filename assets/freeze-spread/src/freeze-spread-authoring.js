// ICE-01: authoring coordinates, timeline and source-file collection.
(function(root,factory){const api=Object.freeze(factory());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxFreezeSpreadAuthoring=api;})(globalThis,function(){
 'use strict';
 const COUNT=40,FPS=60;
 const fail=m=>{throw Error('Freeze authoring: '+m);};
 function lastFrame(){return COUNT-1;}
 function frameTime(t){if(typeof t!=='number'||!Number.isFinite(t))fail('invalid time');return Math.min(lastFrame(),Math.max(0,Math.floor(t*FPS+1e-8)))/FPS;}
 function advance(t,dt){if(!Number.isFinite(t)||!Number.isFinite(dt))fail('invalid time');return Math.max(0,Math.min(lastFrame()/FPS,t+dt));}
 function clampOrigin(value,max){if(!Number.isFinite(value))fail('invalid origin');return Math.max(0,Math.min(max,Math.round(value)));}
 function dragOrigin(origin,x,y,width,height){if(!origin||!Number.isFinite(x)||!Number.isFinite(y))fail('invalid drag');return {x:clampOrigin(x,width-1),y:clampOrigin(y,height-1)};}
 // Maps a pointer event onto raster pixels. `element` is any visible element that covers the raster (the editor passes
 // #surface; a hidden canvas has a 0x0 rectangle). `raster` is {width,height}; without it the element's own width/height
 // attributes are used, which keeps the original two-argument call working.
 function pointerToRaster(event,element,raster){
  if(!element||typeof element.getBoundingClientRect!=='function')fail('invalid canvas');
  const b=element.getBoundingClientRect();if(!(b.width>0)||!(b.height>0))fail('invalid canvas bounds');
  const size=raster===undefined?element:raster,w=size&&size.width,h=size&&size.height;
  if(typeof w!=='number'||typeof h!=='number'||!Number.isFinite(w)||!Number.isFinite(h)||!(w>0)||!(h>0))fail('invalid raster size');
  return {x:(event.clientX-b.left)*w/b.width,y:(event.clientY-b.top)*h/b.height};
 }
 function collectPng(files){
  const list=[...files];if(list.length!==1)fail('select exactly one PNG silhouette');
  const file=list[0];if(!/\.png$/i.test(file.name))fail('silhouette must be a PNG file');
  return {name:file.name,file};
 }
 return {COUNT,FPS,lastFrame,frameTime,advance,clampOrigin,dragOrigin,pointerToRaster,collectPng};
});
