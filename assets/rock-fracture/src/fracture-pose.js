(function(root,factory){
 const api=Object.freeze(factory(root.FxGroundImpactPose||(typeof require==='function'?require('../../ground-impact/src/ground-impact-pose.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxRockFracturePose=api;
})(globalThis,function(Q){
 'use strict';
 if(!Q)throw Error('EARTH-02 pose dependencies missing');
 // EARTH-02 phase pose and per-layer clock; the Spine pose itself stays in the shared EARTH-01 pose module.
 const FPS=60,FRAMES=40,END=(FRAMES-1)/FPS;
 const PHASES=Object.freeze([Object.freeze({id:'fracture',at:0}),Object.freeze({id:'separate',at:.3}),Object.freeze({id:'fall',at:1})]);
 const fail=m=>{throw RangeError('EARTH-02 pose invalid '+m);};
 const clamp=v=>Math.max(0,Math.min(1,v));
 function phaseAt(t){
  if(typeof t!=='number'||!Number.isFinite(t)||t<0||t>1)fail('phase time');
  const split=PHASES[1].at;
  if(t<=split)return Object.freeze({fracture:1-t/split,separate:t/split,fall:0});
  const u=(t-split)/(1-split);
  return Object.freeze({fracture:0,separate:1-u,fall:u});
 }
 function layerClock(seconds,delayFrames){
  if(typeof seconds!=='number'||!Number.isFinite(seconds)||seconds<0||seconds>END)fail('layer time');
  if(!Number.isInteger(delayFrames)||delayFrames<0||delayFrames>=FRAMES)fail('layer delay');
  return seconds-delayFrames/FPS;
 }
 function options(v,a){return Q.options(v,a);}
 function seek(asset,seconds,v){return Q.seek(asset,seconds,v);}
 function seekAbsolute(asset,seconds,v){return Q.seekAbsolute(asset,seconds,v);}
 function invalidate(asset){return Q.invalidate(asset);}
 return {FPS,FRAMES,END,PHASES,phaseAt,layerClock,options,seek,seekAbsolute,invalidate};
});
