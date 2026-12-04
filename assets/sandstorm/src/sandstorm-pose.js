(function(root,factory){const api=Object.freeze(factory());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSandstormPose=api;})(globalThis,function(){
 'use strict';
 const cache=new WeakMap(),FPS=60;
 function options(value={skin:'',animation:''}){
  if(!value||typeof value!=='object'||Object.keys(value).length!==2||typeof value.skin!=='string'||typeof value.animation!=='string')throw Error('AIR-06 invalid pose options');
  return Object.freeze({skin:value.skin,animation:value.animation});
 }
 function frameAt(settings,seconds){
  const n=settings?.durationFrames,t=seconds*FPS,frame=Math.round(t);
  if(!Number.isFinite(seconds)||seconds<0||!Number.isSafeInteger(frame)||Math.abs(t-frame)>1e-6||!Number.isInteger(n)||n<1||n>3600||!['loop','oneShot'].includes(settings.mode))throw Error('AIR-06 invalid authored pose time');
  return settings.mode==='loop'?frame%n:Math.min(frame,n-1);
 }
 function seek(model,settings,seconds,selection){
  const frame=frameAt(settings,seconds),{skin,animation}=options(selection);
  if(!model)return frame;
  const sk=model.skeleton,state=model.state,loop=settings.mode==='loop';
  if(model.autoUpdate!==false)throw Error('AIR-06 pose requires manual Spine update');
  if(skin&&!sk.data.skins.some(v=>v.name===skin))throw Error('AIR-06 missing skin '+skin);
  if(animation&&!sk.data.animations.some(v=>v.name===animation))throw Error('AIR-06 missing animation '+animation);
  const old=cache.get(model);let at=old?.frame??0;
  try{
   if(!old||old.skin!==skin||old.animation!==animation||old.loop!==loop||frame<at){
    cache.delete(model);state.clearTracks();sk.setSkin(null);if(skin)sk.setSkinByName(skin);sk.setToSetupPose();sk.time=0;
    for(const constraint of sk.physicsConstraints??[])constraint.reset();
    if(animation)state.setAnimation(0,animation,loop);model.update(0);at=0;
   }
   for(;at<frame;at++)model.update(1/FPS);
   model.updateLocalTransform();cache.set(model,{skin,animation,loop,frame});return frame;
  }catch(error){cache.delete(model);throw error;}
 }
 return {options,frameAt,seek};
});
