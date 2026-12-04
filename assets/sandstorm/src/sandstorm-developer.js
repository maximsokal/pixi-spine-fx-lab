(function(root,factory){const api=Object.freeze(factory());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSandstormDeveloper=api;})(globalThis,function(){
 'use strict';
 const MODULES=[['curve-core','FxCurves',[]],['spacing-core','FxSpacing',['curve-core']],['color-core','FxColors',['curve-core']],['sandstorm-field','FxSandField',[]],['sandstorm-particles','FxSandParticles',['sandstorm-field','curve-core','spacing-core','color-core']],['sandstorm-scene','FxSandstormScene',['sandstorm-field','sandstorm-particles','curve-core','color-core']],['sandstorm-runtime','FxSandstormRuntime',['sandstorm-scene']],['sandstorm-pose','FxSandstormPose',[]],['sandstorm-editor','FxSandstormEditor',['sandstorm-scene','sandstorm-pose']]];
 const DEMO=`(async function(){
 const status=document.getElementById('backend');let app,fx,sp,raf=0;
 function cleanup(){cancelAnimationFrame(raf);try{fx?.destroy();}finally{try{sp?.dispose();}finally{if(app?.renderer)app.destroy(true);}}}
 try{
  const {PIXI,spine,FxSandstormScene,FxSandstormRuntime,FxSandstormEditor,FxSandstormPose}=globalThis;
  async function read(path){const response=await fetch('./'+path);if(!response.ok)throw Error('Cannot read '+path);return response;}
  const m=await (await read('preset.json')).json(),p=m.preset;
  if(m.schemaVersion!==1||p.effectId!=='fx.air.sandstorm'||!['webgl','webgpu'].includes(m.target))throw Error('Invalid developer manifest');
  app=new PIXI.Application();await app.init({width:512,height:512,resolution:1,backgroundAlpha:0,preference:m.target,preferWebGLVersion:2,autoStart:false,sharedTicker:false});
  const actual=app.renderer.gl?'webgl':app.renderer.type===PIXI.RendererType.WEBGPU?'webgpu':'unknown';if(actual!==m.target)throw Error('Renderer mismatch: '+actual);
  const host=new PIXI.Container();app.stage.addChild(host);
  if(m.asset){const a=m.asset,images=new Map();for(const page of a.images)images.set(page.name,await (await read(page.path)).blob());sp=await FxSandstormEditor.readSpine({skeletonName:a.skeletonName,skeleton:await (await read(a.skeleton)).blob(),atlas:await (await read(a.atlas)).blob(),images},PIXI,spine);host.addChild(sp.model);}
  const settings=FxSandstormScene.createPlan(p.settings).settings;const pose=FxSandstormPose.options(m.poseSelection);FxSandstormPose.seek(sp?.model,settings,0,pose);fx=FxSandstormRuntime.createSandstorm({PIXI,app,host,model:sp?.model??null,settings,quality:p.quality});
  document.body.append(app.canvas);app.render();status.textContent=actual+' / cpu-rgba';status.dataset.state='ready';let start=null,last=-1;
  function tick(now){if(start===null)start=now;const n=Math.floor((now-start)*.06),frame=settings.mode==='loop'?n%settings.durationFrames:Math.min(n,settings.durationFrames-1);if(frame!==last){FxSandstormPose.seek(sp?.model,settings,frame/60,pose);fx.seek(frame/60);app.render();last=frame;}if(settings.mode==='loop'||frame<settings.durationFrames-1)raf=requestAnimationFrame(tick);}
  addEventListener('pagehide',cleanup,{once:true});raf=requestAnimationFrame(tick);
 }catch(error){cleanup();status.textContent=error.message;status.dataset.state='error';}
})();\n`;
 function packageEntries({preset,target,asset=null,poseSelection={skin:'',animation:''},source}){
  if(!['webgl','webgpu'].includes(target)||typeof source!=='function'||preset?.schemaVersion!==1||preset.effectId!=='fx.air.sandstorm'||!['low','balanced','high'].includes(preset.quality)||!preset.settings)throw Error('Invalid sandstorm developer configuration');
  const entries=[],put=(name,data)=>entries.push({name,data}),read=id=>{const s=source(id);if(typeof s!=='string'||!s.trim())throw Error('Missing sandstorm source '+id);return s;};
  if(!poseSelection||Object.keys(poseSelection).length!==2||typeof poseSelection.skin!=='string'||typeof poseSelection.animation!=='string'||(!asset&&(poseSelection.skin||poseSelection.animation)))throw Error('Invalid sandstorm pose selection');
  const manifest={schemaVersion:1,target,generation:'cpu-rgba',preset:JSON.parse(JSON.stringify(preset)),poseSelection:{...poseSelection},asset:null};
  if(asset){const ext=/\.(json|skel)$/i.exec(asset.skeletonName);if(!ext||!(asset.skeleton instanceof Blob)||!(asset.atlas instanceof Blob)||!(asset.images instanceof Map)||!asset.images.size||asset.images.size>256)throw Error('Invalid sandstorm assets');
   const a={skeletonName:'skeleton.'+ext[1].toLowerCase(),skeleton:'assets/skeleton.'+ext[1].toLowerCase(),atlas:'assets/atlas.atlas',images:[]};let total=asset.skeleton.size+asset.atlas.size;
   put('public/'+a.skeleton,asset.skeleton);put('public/'+a.atlas,asset.atlas);
   for(const [name,blob] of asset.images){const type=/\.(png|jpe?g|webp)$/i.exec(name);if(typeof name!=='string'||!type||!(blob instanceof Blob)||!blob.size)throw Error('Invalid sandstorm texture');total+=blob.size;const path='assets/page-'+String(a.images.length).padStart(4,'0')+'.'+type[1].toLowerCase();a.images.push({name,path});put('public/'+path,blob);}
   if(total>192*1024*1024)throw Error('Sandstorm asset budget exceeded');manifest.asset=a;
  }
  const json=JSON.stringify(manifest,null,2);put('preset.json',json);put('public/preset.json',json);
  for(const [id,global,deps] of MODULES){const s=read(id);put('public/offline/'+id+'.js',s);put('modules/'+id+'.mjs',deps.map(d=>"import './"+d+".mjs';\n").join('')+s+'\nexport const '+global+'=globalThis.'+global+';\n');}
  put('public/offline/pixi.js',read('pixi-8.22.0.min'));put('public/offline/spine.js',read('spine-pixi-v8-4.2.120.min'));put('LICENSES.txt',read('runtimeLicenses'));
  put('Sandstorm.mjs',"export {FxSandstormScene} from './modules/sandstorm-scene.mjs';\nexport {FxSandstormRuntime} from './modules/sandstorm-runtime.mjs';\nexport {FxSandstormEditor} from './modules/sandstorm-editor.mjs';\n");
  put('demo.mjs',DEMO);put('public/offline/demo.js',DEMO);
  put('example.mjs',"import * as PIXI from 'pixi.js';\nimport * as spine from '@esotericsoftware/spine-pixi-v8';\nimport './Sandstorm.mjs';\nObject.assign(globalThis,{PIXI,spine});\nimport('./demo.mjs').catch(error=>{const status=document.getElementById('backend');status.textContent=error.message;status.dataset.state='error';});\n");
  const head='<!doctype html><html lang="en"><meta charset="utf-8"><title>Sandstorm</title><output id="backend" data-state="loading">Starting</output>';
  put('index.html',head+'<script type="module" src="./example.mjs"></script></html>');put('public/offline.html',head+['pixi','spine',...MODULES.map(m=>m[0]),'demo'].map(id=>'<script src="./offline/'+id+'.js"></script>').join('')+'</html>');
  put('package.json',JSON.stringify({name:'pixi-spine-sandstorm-'+target,private:true,type:'module',scripts:{dev:'vite',build:'vite build'},dependencies:{'pixi.js':'8.22.0','@esotericsoftware/spine-pixi-v8':'4.2.120'},devDependencies:{vite:'7.1.12'}},null,2));
  put('README.md','# AIR-06 Sandstorm\nRun python -m http.server 8000 --directory public and open http://localhost:8000/offline.html for the bundled runtime. For development, npm install (offline if cached), npm run dev, npm run build. CPU-generated RGBA textures; requested renderer mismatch is an error. Skin and animation follow the authored 60 FPS clock.\n');
  return {manifest,entries};
 }
 return {packageEntries};
});
