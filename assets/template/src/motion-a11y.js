// MOTION-M12: reduced-motion policy (full/reduced/minimal), flash safety and preference parsing.
// Pure signal descriptors in, adjusted descriptors out; no DOM, clock or mutable RNG.
(function(root,factory){
 'use strict';const api=Object.freeze(factory());
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxMotionA11y=api;
})(globalThis,function(){
 'use strict';
 const VERSION=1,FLASH_WINDOW_SECONDS=1,MAX_PASSES=8,EPS=1e-9;
 const POLICIES=Object.freeze(['full','reduced','minimal']);
 const DEFAULTS=Object.freeze({maxAmplitude:1,maxOscillationHz:3,flashLimit:3,center:0,flashThreshold:null,flashMinDelta:0});
 const POLICY_KEYS=Object.freeze(['mode','maxAmplitude','maxOscillationHz','flashLimit','center','flashThreshold','flashMinDelta']);
 const DESCRIPTOR_KEYS=Object.freeze(['values','sampleRate','meta','loop']);
 const FLASH_KEYS=Object.freeze(['threshold','minDelta','limit']);
 const fail=m=>{throw new TypeError('Invalid FX motion a11y: '+m);};
 const plain=v=>v!==null&&typeof v==='object'&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
 const finite=(v,k,lo,hi)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<lo||v>hi)fail(k+' out of range');return v===0?0:v;};
 const integer=(v,k,lo,hi)=>{finite(v,k,lo,hi);if(!Number.isSafeInteger(v))fail(k+' must be an integer');return v;};
 const array=v=>Array.isArray(v)||(ArrayBuffer.isView(v)&&typeof v.length==='number');
 function describeSignal(input){
  if(!plain(input))fail('signal descriptor must be a plain object');
  for(const k of Object.keys(input))if(!DESCRIPTOR_KEYS.includes(k))fail('unknown descriptor key '+k);
  if(!Object.hasOwn(input,'values')||!array(input.values))fail('values must be an array');
  if(input.values.length<1)fail('values must not be empty');
  const values=Array.from(input.values,v=>finite(v,'value',-Number.MAX_VALUE,Number.MAX_VALUE));
  const sampleRate=finite(input.sampleRate,'sampleRate',Number.MIN_VALUE,1e6);
  if(Object.hasOwn(input,'meta')&&input.meta!==undefined&&!plain(input.meta))fail('meta must be a plain object');
  if(Object.hasOwn(input,'loop')&&typeof input.loop!=='boolean')fail('loop must be boolean');
  return Object.freeze({values:Object.freeze(values),sampleRate,meta:input.meta,loop:input.loop,durationSeconds:values.length/sampleRate});
 }
 function normalizePolicy(input){
  const raw=input===undefined?'full':input;
  if(typeof raw!=='string'&&!plain(raw))fail('policy must be a string or plain object');
  const fields=typeof raw==='string'?{mode:raw}:raw;
  for(const k of Object.keys(fields))if(!POLICY_KEYS.includes(k))fail('unknown policy key '+k);
  const mode=fields.mode===undefined?'reduced':fields.mode;
  if(!POLICIES.includes(mode))fail('policy must be one of '+POLICIES.join(', '));
  const pick=(k,d)=>fields[k]===undefined?d:fields[k];
  const flashThreshold=pick('flashThreshold',DEFAULTS.flashThreshold);
  return Object.freeze({mode,
   maxAmplitude:finite(pick('maxAmplitude',DEFAULTS.maxAmplitude),'maxAmplitude',0,1e6),
   maxOscillationHz:finite(pick('maxOscillationHz',DEFAULTS.maxOscillationHz),'maxOscillationHz',Number.MIN_VALUE,1e6),
   flashLimit:integer(pick('flashLimit',DEFAULTS.flashLimit),'flashLimit',0,1e6),
   center:finite(pick('center',DEFAULTS.center),'center',-Number.MAX_VALUE,Number.MAX_VALUE),
   flashThreshold:flashThreshold===null?null:finite(flashThreshold,'flashThreshold',-Number.MAX_VALUE,Number.MAX_VALUE),
   flashMinDelta:finite(pick('flashMinDelta',DEFAULTS.flashMinDelta),'flashMinDelta',0,Number.MAX_VALUE)});
 }
 // Direction changes: monotone scaling preserves this count exactly; smoothing can only remove extrema.
 function extremaCount(values){
  let count=0,dir=0;
  for(let i=1;i<values.length;i++){const d=Math.sign(values[i]-values[i-1]);if(d===0)continue;if(dir!==0&&d!==dir)count++;dir=d;}
  return count;
 }
 // Measured oscillation: one full cycle is two direction changes; span is the sampled time base.
 function oscillationHz(values,sampleRate){
  return values.length<2?0:extremaCount(values)/2/((values.length-1)/sampleRate);
 }
 function movingAverage(values,window){
  const n=values.length,before=Math.floor((window-1)/2),after=window-1-before,prefix=new Array(n+1);prefix[0]=0;
  for(let i=0;i<n;i++)prefix[i+1]=prefix[i]+values[i];
  const out=new Array(n);
  for(let i=0;i<n;i++){const lo=Math.max(0,i-before),hi=Math.min(n,i+after+1);out[i]=(prefix[hi]-prefix[lo])/(hi-lo);}
  return out;
 }
 // One-period moving average nulls the offending frequency; repeat until it measures under the cap.
 function limitOscillation(values,sampleRate,maxHz){
  let current=values.slice(),passes=0;
  while(passes<MAX_PASSES){
   const hz=oscillationHz(current,sampleRate);
   if(hz<=maxHz)break;
   current=movingAverage(current,Math.max(2,Math.round(sampleRate/hz)));passes++;
   if(current.every(v=>v===current[0]))break;
  }
  return {values:current,passes,finalHz:oscillationHz(current,sampleRate)};
 }
 // A flash is a measured dark -> bright excursion: one rising threshold crossing per bright run.
 // An initial bright run has no observed preceding dark sample, so it is never counted.
 function flashTimes(values,sampleRate,threshold,minDelta){
  const dt=1/sampleRate,times=[];
  let bright=values[0]>=threshold,extreme=values[0],start=0,darkMin=values[0];
  for(let i=1;i<values.length;i++){
   const v=values[i];
   if(bright){
    if(v>=threshold){extreme=Math.max(extreme,v);continue;}
    if(start>0&&extreme-darkMin>=minDelta)times.push(start*dt);
    bright=false;extreme=v;darkMin=v;
   }else{
    if(v<threshold){darkMin=Math.min(darkMin,v);continue;}
    bright=true;start=i;extreme=v;
   }
  }
  if(bright&&start>0&&extreme-darkMin>=minDelta)times.push(start*dt);
  return times;
 }
 function maxInWindow(times,windowSeconds){
  let best=0,j=0;
  for(let i=0;i<times.length;i++){
   if(j<i)j=i;
   while(j<times.length&&times[j]-times[i]<windowSeconds-EPS)j++;
   best=Math.max(best,j-i);
  }
  return best;
 }
 function flashStats(values,sampleRate,{threshold,minDelta,limit}){
  const times=flashTimes(values,sampleRate,threshold,minDelta),span=values.length>1?(values.length-1)/sampleRate:0;
  const max=maxInWindow(times,FLASH_WINDOW_SECONDS);
  return Object.freeze({flashes:times.length,maxInWindow:max,perSecond:span>0?times.length/span:0,limit,safe:max<=limit,
   windowSeconds:FLASH_WINDOW_SECONDS,threshold,minDelta,durationSeconds:values.length/sampleRate,times:Object.freeze(times)});
 }
 function midpoint(values){
  let min=Infinity,max=-Infinity;
  for(const v of values){min=Math.min(min,v);max=Math.max(max,v);}
  return (min+max)/2;
 }
 function flashOptions(values,options){
  if(!plain(options))fail('flash options must be a plain object');
  for(const k of Object.keys(options))if(!FLASH_KEYS.includes(k))fail('unknown flash option '+k);
  const threshold=options.threshold==null?midpoint(values):finite(options.threshold,'threshold',-Number.MAX_VALUE,Number.MAX_VALUE);
  return {threshold,minDelta:finite(options.minDelta===undefined?DEFAULTS.flashMinDelta:options.minDelta,'minDelta',0,Number.MAX_VALUE),
   limit:integer(options.limit===undefined?DEFAULTS.flashLimit:options.limit,'limit',0,1e6)};
 }
 function countFlashes(descriptor,options={}){
  const s=describeSignal(descriptor);
  return flashStats(s.values,s.sampleRate,flashOptions(s.values,options));
 }
 function checkFlashSafety(descriptor,options){
  const r=countFlashes(descriptor,options);
  return Object.freeze({...r,reason:r.safe?null:'flash-limit-exceeded'});
 }
 function applyPolicy(descriptor,policy){
  const s=describeSignal(descriptor),p=normalizePolicy(policy),before=s.values;
  let values=before.slice(),amplitude=null,oscillation=null,staticFrame=null;
  if(p.mode==='minimal'){
   values=values.map(()=>before[0]);
   staticFrame=Object.freeze({applied:true,source:'first-frame',value:before[0]});
  }else if(p.mode==='reduced'){
   let peak=0;for(const v of before)peak=Math.max(peak,Math.abs(v-p.center));
   const scale=peak>p.maxAmplitude?p.maxAmplitude/peak:1;
   if(scale<1)values=values.map(v=>p.center+(v-p.center)*scale);
   amplitude=Object.freeze({applied:scale<1,from:peak,to:peak*scale,scale});
   const measured=oscillationHz(values,s.sampleRate);
   if(measured>p.maxOscillationHz){
    const r=limitOscillation(values,s.sampleRate,p.maxOscillationHz);values=r.values;
    oscillation=Object.freeze({applied:true,measuredHz:measured,limitHz:p.maxOscillationHz,passes:r.passes,finalHz:r.finalHz});
   }else oscillation=Object.freeze({applied:false,measuredHz:measured,limitHz:p.maxOscillationHz,passes:0,finalHz:measured});
  }
  const threshold=p.flashThreshold==null?midpoint(before):p.flashThreshold;
  const flashCfg={threshold,minDelta:p.flashMinDelta,limit:p.flashLimit};
  const beforeFlash=flashStats(before,s.sampleRate,flashCfg),afterFlash=flashStats(values,s.sampleRate,flashCfg);
  const adjustments=Object.freeze({mode:p.mode,amplitude,oscillation,static:staticFrame,
   extrema:Object.freeze({before:extremaCount(before),after:extremaCount(values)}),
   flashes:Object.freeze({before:beforeFlash.maxInWindow,after:afterFlash.maxInWindow,limit:p.flashLimit,safe:afterFlash.safe})});
  const warnings=[];
  if(!afterFlash.safe)warnings.push('flash-limit-exceeded');
  if(oscillation&&oscillation.applied&&oscillation.finalHz>p.maxOscillationHz)warnings.push('oscillation-limit-not-reached');
  return Object.freeze({values:Object.freeze(values),sampleRate:s.sampleRate,meta:s.meta,loop:s.loop,durationSeconds:s.durationSeconds,
   policy:p.mode,adjustments,warnings:Object.freeze(warnings)});
 }
 // DOM-free preference helper: booleans pass through; a media string is read as the reduce query;
 // {media, matches} is a MediaQueryList-like object supplied by the caller.
 function queryPreference(query){
  const m=/\(\s*prefers-reduced-motion\s*:\s*([a-z-]+)\s*\)/i.exec(query);
  if(!m)return null;
  const v=m[1].toLowerCase();
  return v==='reduce'?true:v==='no-preference'?false:null;
 }
 function prefersReducedMotion(input){
  if(typeof input==='boolean')return input;
  if(input==null)return false;
  if(typeof input==='string')return queryPreference(input)===true;
  if(typeof input==='object'){
   if(typeof input.matches!=='boolean')fail('media query object requires boolean matches');
   if(typeof input.media==='string'){const p=queryPreference(input.media);if(p!==null)return p&&input.matches;}
   return input.matches;
  }
  fail('prefersReducedMotion expects a boolean, media query string or {media, matches}');
 }
 return {VERSION,POLICIES,DEFAULTS,normalizePolicy,describeSignal,applyPolicy,countFlashes,checkFlashSafety,prefersReducedMotion,extremaCount,oscillationHz};
});
