// MOTION-M09: deterministic transport for one compiled plan; seek/reset/replay without a clock.
(function(root,factory){
 const api=Object.freeze(factory(root.FxMotionLab||(typeof require==='function'?require('./motion-lab-core.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxMotionLabSession=api;
})(globalThis,function(H){
 'use strict';
 if(!H||H.VERSION!==1)throw Error('Motion Lab session requires FxMotionLab v1');
 const VERSION=1,EPS=1e-9;
 const fail=m=>{throw Error('Motion Lab session: '+m);};
 const finite=(v,k,min,max)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)fail('invalid '+k);return v;};
 function wrap(seconds,period){const r=seconds%period;return r<0?r+period:r===period?0:r;}
 function createSession({plan,fps=H.FPS,frame=0}={}){
  if(!plan||typeof plan.sample!=='function'||typeof plan.phase!=='function')fail('compiled plan required');
  finite(fps,'fps',1,240);
  const span=plan.meta.span,loop=plan.meta.mode==='loop';
  let seconds=0,dead=false;
  const canon=t=>{if(!Number.isFinite(t)||t<0)fail('time');return loop?wrap(t,span):Math.min(t,plan.meta.durationSeconds);};
  function seek(t){if(dead)fail('destroyed');seconds=canon(t);return sample();}
  function seekFrame(n){if(!Number.isSafeInteger(n)||n<0||n>3600)fail('frame');return seek(n/fps);}
  function advance(dt){finite(dt,'delta seconds',0,3600);if(dead)fail('destroyed');seconds=canon(seconds+dt);return sample();}
  function step(frames=1){if(!Number.isSafeInteger(frames)||Math.abs(frames)>3600)fail('frame step');return seek(seconds+frames/fps);}
  function reset(){if(dead)fail('destroyed');seconds=0;return sample();}
  function replay(){return reset();}
  function sample(){if(dead)fail('destroyed');return plan.sample(seconds);}
  function frameIndex(){return Math.floor(seconds*fps+EPS);}
  function phase(){return plan.phase(seconds);}
  function destroy(){dead=true;}
  const api=Object.freeze({seek,seekFrame,advance,step,reset,replay,sample,frame:frameIndex,phase,destroy,
   get seconds(){return seconds;},get span(){return span;},get loop(){return loop;},get destroyed(){return dead;}});
  seekFrame(frame);
  return api;
 }
 return {VERSION,wrap,createSession};
});
