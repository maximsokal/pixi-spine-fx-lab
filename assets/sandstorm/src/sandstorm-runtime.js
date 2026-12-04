(function(root,factory){
 const api=Object.freeze(factory(root.FxSandstormScene||(typeof require==='function'?require('./sandstorm-scene.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSandstormRuntime=api;
})(globalThis,function(Scene){
 'use strict';
 const SIZES=Object.freeze({low:128,balanced:256,high:512});
 const finite=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);
 function size(quality){if(!Object.hasOwn(SIZES,quality))throw RangeError('AIR-06 invalid quality');return SIZES[quality];}
 function resolveSpineAnchor(stage,model,a){
  if(!model?.skeleton)return null;
  const sk=model.skeleton;let x=0,y=0,bone=null;
  if(a.type==='bone')bone=sk.findBone(a.name);
  else if(a.type==='slot'||a.type==='attachment'){
   const slot=sk.findSlot(a.type==='slot'?a.name:a.slot);bone=slot?.bone;
   if(!bone?.active)return null;
   if(a.type==='attachment'){
    const attachment=slot.getAttachment?.();if(attachment?.name!==a.name)return null;
    if(typeof attachment.computeWorldPosition==='function'){
     let p;try{p=attachment.computeWorldPosition(bone,{x:NaN,y:NaN});}catch{return null;}
     if(!finite(p))return null;({x,y}=p);
    }else if(typeof attachment.computeWorldVertices==='function'){
     const count=attachment.worldVerticesLength??8;if(!Number.isInteger(count)||count<2||count>65536||count%2)return null;
     const vertices=new Float32Array(count);vertices.fill(NaN);
     try{if(attachment.worldVerticesLength!==undefined)attachment.computeWorldVertices(slot,0,count,vertices,0,2);else attachment.computeWorldVertices(slot,vertices,0,2);}catch{return null;}
     let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
     for(let i=0;i<count;i+=2){const vx=vertices[i],vy=vertices[i+1];if(!Number.isFinite(vx)||!Number.isFinite(vy))return null;l=Math.min(l,vx);r=Math.max(r,vx);t=Math.min(t,vy);b=Math.max(b,vy);}
     x=(l+r)/2;y=(t+b)/2;
    }else return null;
   }
  }else if(a.type!=='skeleton')return null;
  if(a.type!=='skeleton'&&!bone?.active)return null;
  if(bone&&a.type!=='attachment'){x=bone.worldX;y=bone.worldY;}
  const toStage=(x,y)=>stage.toLocal(model.toGlobal({x,y}));
  const p=toStage(x,y);if(!finite(p))return null;
  if(a.space==='world')return {x:p.x+a.x,y:p.y+a.y,rotation:a.rotation};
  const u=bone?[bone.a,bone.c]:[1,0],v=bone?[bone.b,bone.d]:[0,1];
  const offset=toStage(x+u[0]*a.x+v[0]*a.y,y+u[1]*a.x+v[1]*a.y),axis=toStage(x+u[0],y+u[1]);
  if(!finite(offset)||!finite(axis)||Math.hypot(axis.x-p.x,axis.y-p.y)<1e-12)return null;
  return {x:offset.x,y:offset.y,rotation:a.rotation+Math.atan2(axis.y-p.y,axis.x-p.x)*180/Math.PI};
 }
 function createSandstorm({PIXI,app,host,model=null,settings,quality='balanced',makeCanvas=()=>document.createElement('canvas')}){
  const stage=app?.stage;
  if(!stage||host?.parent!==stage||host.x!==0||host.y!==0||host.rotation!==0||host.scale?.x!==1||host.scale?.y!==1||(host.pivot&&(host.pivot.x||host.pivot.y))||(host.skew&&(host.skew.x||host.skew.y)))throw TypeError('AIR-06 requires identity stage-owned host');
  if(PIXI?.VERSION!=='8.22.0')throw TypeError('AIR-06 requires PixiJS 8.22.0');
  for(const key of ['CanvasSource','Texture','Sprite'])if(typeof PIXI[key]!=='function')throw TypeError('AIR-06 missing PixiJS '+key);
  let plan=Scene.createPlan(settings),side=size(quality),owned=[],clock=0,dead=false,notes=[];
  function guard(){if(dead)throw Error('AIR-06 renderer destroyed');}
  function dispose(surface){try{surface.sprite?.destroy();}finally{if(surface.texture)surface.texture.destroy(true);else surface.source?.destroy();}}
  function allocate(resolution,label){
   const surface={};try{
    const canvas=makeCanvas();canvas.width=canvas.height=resolution;const ctx=canvas.getContext('2d');if(!ctx)throw Error('AIR-06 canvas unavailable');
    surface.ctx=ctx;surface.image=ctx.createImageData(resolution,resolution);
    surface.source=new PIXI.CanvasSource({resource:canvas,alphaMode:'premultiply-alpha-on-upload',autoGenerateMipmaps:false});
    surface.texture=new PIXI.Texture({source:surface.source});surface.sprite=new PIXI.Sprite({texture:surface.texture});
    surface.sprite.label=label;surface.sprite.width=surface.sprite.height=512;surface.sprite.eventMode='none';return surface;
   }catch(error){dispose(surface);throw error;}
  }
  function resolveAnchor(a){return resolveSpineAnchor(stage,model,a);}
  function prepare(next,resolution,seconds){
   const missing=[],frame=next.frameAt(seconds,(a)=>{const p=resolveAnchor(a);if(!p)missing.push({code:'missing-anchor',type:a.type,name:a.name,slot:a.slot});return p;});
   const byKind=kind=>next.settings.layers.filter(l=>l.kind===kind).map(l=>l.id);
   const groups=[byKind('haze'),next.settings.layers.filter(l=>l.kind!=='haze').map(l=>l.id)];
   return {pixels:groups.map(g=>frame.rasterize(resolution,resolution,g)),missing};
  }
  function upload(surfaces,prepared){for(let i=0;i<surfaces.length;i++){const s=surfaces[i];s.image.data.set(prepared.pixels[i]);s.ctx.putImageData(s.image,0,0);s.source.update();}}
  function replace(prepared,resolution){
   const staged=[];try{
    staged.push(allocate(resolution,'AIR-06 haze'));staged.push(allocate(resolution,'AIR-06 grains/streaks'));upload(staged,prepared);
    stage.addChildAt(staged[0].sprite,stage.getChildIndex(host));stage.addChildAt(staged[1].sprite,stage.getChildIndex(host)+1);
   }catch(error){for(const s of staged)dispose(s);throw error;}
   for(const s of owned)dispose(s);owned=staged;
  }
  function configure(input,nextQuality=quality){
   guard();const next=Scene.createPlan(input),resolution=size(nextQuality),prepared=prepare(next,resolution,clock);
   if(resolution!==side||!owned.length)replace(prepared,resolution);else upload(owned,prepared);
   plan=next;side=resolution;quality=nextQuality;notes=prepared.missing;return plan.settings;
  }
  function seek(seconds){guard();const prepared=prepare(plan,side,seconds);upload(owned,prepared);clock=seconds;notes=prepared.missing;}
  function destroy(){if(dead)return;dead=true;for(const s of owned)dispose(s);owned=[];notes=[];}
  try{configure(settings);}catch(error){destroy();throw error;}
  return Object.freeze({configure,seek,destroy,resolveAnchor,setModel(next){guard();const previous=model;model=next;try{seek(clock);}catch(error){model=previous;throw error;}},get settings(){return plan.settings;},get quality(){return quality;},get diagnostics(){return notes.map(n=>({...n}));},get backend(){return app.renderer?.name??'unknown';},generation:'cpu-rgba'});
 }
 return {createSandstorm,resolveSpineAnchor,SIZES};
});
