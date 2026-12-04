(function(root,factory){
 const api=Object.freeze(factory());
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSandField=api;
})(globalThis,function(){
 'use strict';
 // AIR-06 shared deterministic math: seeded PRNG, value noise, toroidal wraps
 // and the authored-clock helpers used by the scene, bake and developer ZIP.
 const clamp01=value=>Math.max(0,Math.min(1,value));
 const smooth=value=>{const t=clamp01(value);return t*t*(3-2*t);};
 const mix=(a,b,t)=>a+(b-a)*t;
 function number(value,name){
  if(typeof value!=='number'||!Number.isFinite(value))throw RangeError('AIR-06 invalid '+name);
  return value;
 }
 function rng(seed){
  number(seed,'seed');
  let state=(seed|0)>>>0;
  return ()=>{
   state=(state+0x6d2b79f5)>>>0;
   let x=Math.imul(state^state>>>15,1|state);
   x^=x+Math.imul(x^x>>>7,61|x);
   return ((x^x>>>14)>>>0)/4294967296;
  };
 }
 function hash(id){
  if(typeof id!=='string')throw RangeError('AIR-06 invalid hash input');
  let h=2166136261;
  for(let i=0;i<id.length;i++)h=Math.imul(h^id.charCodeAt(i),16777619);
  return h|0;
 }
 function lattice(seed,x,y){
  number(seed,'lattice seed');number(x,'lattice x');number(y,'lattice y');
  let value=seed^Math.imul(x|0,0x9e3779b1)^Math.imul(y|0,0x85ebca6b);
  value=Math.imul(value^(value>>>16),0x7feb352d);
  value=Math.imul(value^(value>>>15),0x846ca68b);
  return ((value^(value>>>16))>>>0)/4294967296;
 }
 function noise(seed,x,y){
  number(x,'noise x');number(y,'noise y');
  const ix=Math.floor(x),iy=Math.floor(y),tx=smooth(x-ix),ty=smooth(y-iy);
  return mix(mix(lattice(seed,ix,iy),lattice(seed,ix+1,iy),tx),
    mix(lattice(seed,ix,iy+1),lattice(seed,ix+1,iy+1),tx),ty);
 }
 function wrap(value,size){
  number(value,'wrap value');number(size,'wrap size');
  if(!(size>0))throw RangeError('AIR-06 invalid wrap size');
  return ((value%size)+size)%size;
 }
 function delta(a,b,size){
  number(a,'delta a');number(b,'delta b');number(size,'delta size');
  if(!(size>0))throw RangeError('AIR-06 invalid delta size');
  return ((a-b+size/2)%size+size)%size-size/2;
 }
 function phaseSeconds(seconds,frames){
  number(seconds,'seconds');
  if(!Number.isInteger(frames)||frames<1||frames>3600)throw RangeError('AIR-06 invalid frames');
  const authored=seconds*60,nearest=Math.round(authored);
  const canonical=Math.abs(authored-nearest)<=6e-8?nearest:authored;
  return (((canonical%frames)+frames)%frames)/60;
 }
 function windVector(degrees){
  number(degrees,'gust angle');
  const radians=degrees*Math.PI/180;
  return Object.freeze({x:Math.cos(radians),y:Math.sin(radians)});
 }
 return {clamp01,smooth,mix,number,rng,hash,lattice,noise,wrap,delta,phaseSeconds,windVector};
});
