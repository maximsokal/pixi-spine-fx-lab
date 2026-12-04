// ICE-01: canvas preview runtime and the deterministic demo silhouette.
(function(root,factory){const api=Object.freeze(factory());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxFreezeSpreadRuntime=api;})(globalThis,function(){
 'use strict';
 const fail=m=>{throw Error('Freeze runtime: '+m);};
 // Opaque rounded slab with a transparent bore, a notch and a small island:
 // exercises walls, holes, disconnected regions and diagonal topology.
 function demoRgba(width=512,height=512){
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>1024||height>1024)fail('invalid demo dimensions');
  const rgba=new Uint8Array(width*height*4),cx=width/2,cy=height/2,bx=cx+width*.16,by=cy-height*.12;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const dx=(x-cx)/(width*.31),dy=(y-cy)/(height*.34),slab=Math.max(Math.abs(dx),Math.abs(dy))<=1;
   const bore=Math.hypot(x-bx,y-by)<Math.min(width,height)*.11;
   const notch=x>cx&&y>cy&&x-cx+y-cy<(width+height)*.10;
   const island=Math.hypot(x-cx*.62,y-cy*.58)<Math.min(width,height)*.045;
   const inside=(slab&&!bore&&!notch)||island,i=(y*width+x)*4;
   if(inside){rgba[i]=131;rgba[i+1]=150;rgba[i+2]=218;rgba[i+3]=255;}
  }
  return rgba;
 }
 function createPreview({canvas,plan,env=globalThis}){
  if(!canvas||typeof canvas.getContext!=='function'||!plan||typeof plan.sample!=='function')fail('canvas and compiled plan required');
  if(!Number.isInteger(plan.width)||!Number.isInteger(plan.height))fail('invalid plan dimensions');
  const context=canvas.getContext('2d');if(!context)fail('2D canvas unavailable');
  canvas.width=plan.width;canvas.height=plan.height;let frame=-1;
  function draw(index){
   if(!Number.isInteger(index)||index<0||index>=40)fail('invalid frame');
   const sample=plan.sample(index);
   if(typeof env.ImageData!=='function')fail('ImageData unavailable');
   context.putImageData(new env.ImageData(new Uint8ClampedArray(sample.rgba),plan.width,plan.height),0,0);
   frame=index;return sample;
  }
  return Object.freeze({draw,get frame(){return frame;},width:plan.width,height:plan.height});
 }
 // The GPU path is a display of the same CPU-sampled plan: the plan stays the
 // single sampling core for preview, PNG bake and developer ZIPs; Pixi only
 // uploads the sampled RGBA as a texture and draws it on the requested backend.
 function actualBackend(renderer,GL2=globalThis.WebGL2RenderingContext){
  if(renderer?.gl){const v=renderer.context?.webGLVersion;if(v===2||v===1)return 'webgl'+v;return typeof GL2==='function'&&renderer.gl instanceof GL2?'webgl2':'webgl1';}
  return renderer?.gpu?.device?'webgpu':'unsupported';
 }
 async function initApplication({PIXI,backend,width=512,height=512,allowFallback=true,GL2=globalThis.WebGL2RenderingContext}){
  if(!['webgl1','webgl2','webgpu'].includes(backend)||typeof PIXI?.Application!=='function')fail('backend/dependency');
  if(!Number.isInteger(width)||width<1||width>16384||!Number.isInteger(height)||height<1||height>16384)fail('invalid application dimensions');
  const attempts=backend==='webgpu'&&allowFallback?['webgpu','webgl2','webgl1']:[backend];let last;
  for(const requested of attempts){
   const app=new PIXI.Application();try{await app.init({width,height,resolution:1,backgroundAlpha:0,autoStart:false,preference:requested==='webgpu'?'webgpu':'webgl',preferWebGLVersion:requested==='webgl1'?1:2});
    const actual=actualBackend(app.renderer,GL2);if(actual!==requested)fail('requested '+requested+', got '+actual);
    return {app,requested:backend,actual,fallback:actual!==backend};
   }catch(e){last=e;if(app.renderer)try{app.destroy(true,{children:true});}catch{}}
  }
  throw last??Error('Freeze runtime: no backend');
 }
 function createPixiPreview({PIXI,app,plan}){
  if(!PIXI||!app||!app.renderer||!app.stage||!plan||typeof plan.sample!=='function')fail('Pixi app and compiled plan required');
  if(!Number.isInteger(plan.width)||!Number.isInteger(plan.height))fail('invalid plan dimensions');
  const data=new Uint8Array(plan.width*plan.height*4),backend=actualBackend(app.renderer);
  if(backend==='unsupported')fail('unsupported renderer');
  let source=null,texture=null,sprite=null,frame=-1;
  try{
   source=new PIXI.BufferImageSource({resource:data,width:plan.width,height:plan.height,format:'rgba8unorm',alphaMode:'no-premultiply-alpha',scaleMode:'nearest',autoGenerateMipmaps:false});
   texture=new PIXI.Texture({source});
   sprite=new PIXI.Sprite(texture);sprite.eventMode='none';
   app.stage.addChild(sprite);
  }catch(e){if(sprite&&!sprite.destroyed)sprite.destroy({texture:false,textureSource:false});if(texture&&!texture.destroyed)texture.destroy(true);throw e;}
  function draw(index){
   if(!Number.isInteger(index)||index<0||index>=40)fail('invalid frame');
   const sample=plan.sample(index);
   data.set(sample.rgba);source.update();app.render();
   frame=index;return sample;
  }
  async function readback(){
   const result=await app.renderer.extract.pixels(app.stage);
   return {backend,width:result.width,height:result.height,pixels:Array.from(result.pixels)};
  }
  async function capture(){
   const canvas=await app.renderer.extract.canvas(app.stage);
   return canvas.toDataURL('image/png');
  }
  function destroy(){
   if(sprite&&!sprite.destroyed)sprite.destroy({texture:false,textureSource:false});
   if(texture&&!texture.destroyed)texture.destroy(true);
   source=null;texture=null;sprite=null;
  }
  return Object.freeze({draw,readback,capture,destroy,backend,get frame(){return frame;},width:plan.width,height:plan.height});
 }
 return {demoRgba,createPreview,actualBackend,initApplication,createPixiPreview};
});
