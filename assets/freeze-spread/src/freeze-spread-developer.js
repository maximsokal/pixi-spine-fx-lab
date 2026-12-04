// ICE-01: developer archive; the demo replays the same CPU plan as the editor.
(function(root,factory){
 const load=(key,path)=>root[key]||(typeof require==='function'?require(path):null);
 const api=Object.freeze(factory(load('FxFreezeSpread','./freeze-spread-core.js')));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxFreezeSpreadDeveloper=api;
})(globalThis,function(S){
 'use strict';
 if(!S)throw Error('ICE-01 developer missing core');
 const FILES=Object.freeze(['curve-core.js','color-core.js','spritesheet-core.js','spritesheet-png.js','shield-export.js','cellular-front.js','freeze-mask.js','freeze-static.js','freeze-spread-core.js','freeze-spread-runtime.js']);
 const enc=s=>new TextEncoder().encode(s),copy=v=>JSON.parse(JSON.stringify(v)),fail=m=>{throw Error('Freeze developer export: '+m);};
 const controller=`// UMD cores load in dependency order. Vite's CommonJS interop hands each module
// back through a namespace default, so publish the global before importing the
// next module; a bare side-effect import leaves root.Fx* unset in the bundle.
const expose=(name,ns)=>{const api=ns&&(ns.default??ns);if(api&&typeof api==='object'&&Object.keys(api).length&&!globalThis[name])globalThis[name]=api;};
expose('FxCurves',await import('./curve-core.js'));
expose('FxColors',await import('./color-core.js'));
expose('FxSpritesheet',await import('./spritesheet-core.js'));
expose('FxSpritesheetPng',await import('./spritesheet-png.js'));
expose('FxShieldExport',await import('./shield-export.js'));
expose('FxCellularFront',await import('./cellular-front.js'));
expose('FxFreezeMask',await import('./freeze-mask.js'));
expose('FxFreezeStatic',await import('./freeze-static.js'));
expose('FxFreezeSpread',await import('./freeze-spread-core.js'));
expose('FxFreezeSpreadRuntime',await import('./freeze-spread-runtime.js'));
const {FxFreezeSpread:S,FxFreezeSpreadRuntime:R,FxShieldExport:X}=globalThis;
// Offline module namespaces only; application state is closure-owned.
export async function startFreezeSpreadDemo({preset,mount,baseURL=document.baseURI}){
 if(!preset||preset.schemaVersion!==1||preset.effectId!==S.EFFECT_ID)throw Error('Invalid preset');
 if(!['webgl','webgpu'].includes(preset.rendererPreference))throw Error('Invalid renderer preference');
 if(!mount||typeof mount.replaceChildren!=='function')throw Error('Invalid mount');
 const canvas=document.createElement('canvas');canvas.style.cssText='width:100%;max-width:512px;background:transparent';mount.replaceChildren(canvas);
 let dead=false,plan=null,preview=null,frame=0,playing=false,raf=0;
 const load=async path=>{const res=await fetch(new URL(path,baseURL));if(!res.ok)throw Error('Missing '+path);return new Uint8Array(await res.arrayBuffer());};
 try{
  const sourcePng=preset.sourceKind==='png'?await load('assets/source.png'):await X.encodePng({pixels:R.demoRgba(512,512),width:512,height:512,alpha:'straight'});
  if(dead)throw Error('destroyed');plan=await S.compile(sourcePng,{schemaVersion:1,effectId:S.EFFECT_ID,...preset.settings,layers:preset.layers,curves:preset.curves,palettes:preset.palettes});preview=R.createPreview({canvas,plan});
 }catch(e){dead=true;throw e;}
 function draw(f){if(dead)throw Error('destroyed');frame=Math.max(0,Math.min(S.COUNT-1,f));preview.draw(frame);return frame;}
 function pause(){playing=false;cancelAnimationFrame(raf);}
 async function seek(seconds){if(!Number.isFinite(seconds)||seconds<0)throw Error('Invalid time');return draw(Math.round(seconds*S.FPS));}
 async function play(){if(dead||playing)return;playing=true;let last=null;const tick=now=>{if(!playing)return;if(last===null){last=now;raf=requestAnimationFrame(tick);return;}if(now-last<1000/S.FPS){raf=requestAnimationFrame(tick);return;}last=now;if(frame>=S.COUNT-1){pause();return;}draw(frame+1);raf=requestAnimationFrame(tick);};raf=requestAnimationFrame(tick);}
 function destroy(){if(dead)return;dead=true;pause();plan=null;preview=null;}
 draw(Math.round((preset.previewSeconds||0)*S.FPS));
 return Object.freeze({backend:'cpu-static',rendererPreference:preset.rendererPreference,seek,play,pause,destroy,get frame(){return frame;}});
}
`;
 const demo=`import {startFreezeSpreadDemo} from './freeze-demo.js';
async function main(){
 const $=id=>document.getElementById(id),res=await fetch('./preset.json');if(!res.ok)throw Error('Missing preset');
 const c=await startFreezeSpreadDemo({preset:await res.json(),mount:$('preview')});
 $('backend').textContent=c.backend+' · '+c.rendererPreference;
 const invoke=fn=>async()=>{try{await fn();}catch(e){$('backend').textContent=e.message;}};
 $('play').onclick=invoke(c.play);$('pause').onclick=c.pause;$('reset').onclick=invoke(async()=>{c.pause();await c.seek(0);});$('destroy').onclick=async()=>{await c.destroy();for(const id of ['play','pause','reset','destroy'])$(id).disabled=true;};
}
main().catch(e=>{console.error(e);document.getElementById('backend').textContent=e.message;});
`;
 async function developer({target,settings,previewSeconds,crop,frameCount,sourcePng=null,sourceName='source.png',sources,licenses,makeZip,signal}){
  const check=()=>{if(signal?.aborted)fail('cancelled');};check();if(!['webgl','webgpu'].includes(target))fail('invalid target');
  if(typeof makeZip!=='function')fail('missing ZIP encoder');
  const normalized=S.normalize(settings),presetData=S.preset(normalized);
  if(!Number.isFinite(previewSeconds)||previewSeconds<0||previewSeconds>39/60)fail('invalid preview time');
  if(!Number.isSafeInteger(frameCount)||frameCount<1||frameCount>3600)fail('invalid frame count');
  if(!crop||!['x','y','width','height'].every(k=>Number.isSafeInteger(crop[k])))fail('invalid crop');
  const preset={schemaVersion:1,effectId:S.EFFECT_ID,rendererPreference:target,settings:copy(presetData.settings),layers:copy(presetData.layers),curves:copy(presetData.curves),palettes:copy(presetData.palettes),previewSeconds,crop:copy(crop),frameCount,sourceKind:sourcePng?'png':'demo',source:sourcePng?{name:sourceName}:null,compatibility:{pixi:'8.22.0',spine:'4.2.120'}};
  const entries=[],add=(name,data)=>entries.push({name,data:typeof data==='string'?enc(data):data});
  for(const name of FILES){if(typeof sources?.[name]!=='string'||!sources[name].trim())fail('missing source '+name);add(name,sources[name]);}
  if(typeof licenses!=='string'||!licenses.trim())fail('missing notices');add('LICENSES.txt',licenses);
  if(sourcePng!==null){
   if(!(sourcePng instanceof Uint8Array)||!sourcePng.length)fail('invalid source PNG');
   if(typeof sourceName!=='string'||!/^[A-Za-z0-9_.-]+\.png$/i.test(sourceName))fail('invalid source name');
   add('assets/source.png',sourcePng);
  }
  const json=JSON.stringify(preset,null,2);add('preset.json',json);add('public/preset.json',json);
  add('package.json',JSON.stringify({name:'freeze-spread-'+target,private:true,type:'module',scripts:{dev:'vite',build:'vite build --base ./',preview:'vite preview'},dependencies:{'pixi.js':'8.22.0','@esotericsoftware/spine-pixi-v8':'4.2.120'},devDependencies:{vite:'7.1.12'}},null,2));
  add('freeze-demo.js',controller);add('example.js',demo);
  add('index.html','<!doctype html><html lang="en"><meta charset="utf-8"><title>Freeze Spread</title><button id="play">Play</button><button id="pause">Pause</button><button id="reset">Reset</button><button id="destroy">Destroy</button><output id="backend">Loading</output><div id="preview"></div><script type="module" src="./example.js"></script></html>');
  add('README.md','# Freeze Spread developer example\n\nRun npm install and npm run dev; npm run build produces a static HTTP deployment. Runtime dependencies are pinned (PixiJS 8.22.0, spine-pixi-v8 4.2.120). This ICE-01 slice is a CPU static-silhouette plan: the same FxFreezeSpread.compile/sample logic as the editor and PNG bake is displayed on a 2D canvas; no GPU upload or Spine skeleton capture is included yet. rendererPreference records the intended Pixi backend for integration. The demo source silhouette is generated deterministically; when the editor exported a loaded PNG it is preserved as assets/source.png. No network access beyond the local static files. No performance guarantee.\n');
  check();const zip=makeZip(entries,check);check();return {zip,preset};
 }
 return {FILES,developer};
});
