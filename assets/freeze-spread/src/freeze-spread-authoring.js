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
 function pointerToRaster(event,canvas){if(!canvas||typeof canvas.getBoundingClientRect!=='function')fail('invalid canvas');const b=canvas.getBoundingClientRect();if(!(b.width>0)||!(b.height>0))fail('invalid canvas bounds');return {x:(event.clientX-b.left)*canvas.width/b.width,y:(event.clientY-b.top)*canvas.height/b.height};}
 function collectPng(files){
  const list=[...files];if(list.length!==1)fail('select exactly one PNG silhouette');
  const file=list[0];if(!/\.png$/i.test(file.name))fail('silhouette must be a PNG file');
  return {name:file.name,file};
 }
 return {COUNT,FPS,lastFrame,frameTime,advance,clampOrigin,dragOrigin,pointerToRaster,collectPng};
});
