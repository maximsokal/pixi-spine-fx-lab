(function(root,factory){
 const api=Object.freeze(factory());
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxFogField=api;
})(globalThis,function(){
 'use strict';
 const ranges=Object.freeze({flowSpeed:[18,0,100],noiseScale:[.012,.002,.08],maximumAlpha:[.45,0,.9],softness:[.85,0,1],height:[100,15,400],durationFrames:[120,1,3600],seed:[217,-2147483648,2147483647]});
 const clamp01=value=>Math.max(0,Math.min(1,value));
 const smooth=value=>{const t=clamp01(value);return t*t*(3-2*t);};
 const mix=(a,b,t)=>a+(b-a)*t;
 function number(value,name,min,max){
  if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)throw RangeError('AIR-04 invalid '+name);
  return value;
 }
 function defaults(){return Object.fromEntries(Object.entries(ranges).map(([key,[value]])=>[key,value]));}
 function normalize(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==Object.keys(ranges).length)throw TypeError('AIR-04 invalid settings');
  const settings={};
  for(const [key,[,min,max]] of Object.entries(ranges)){
   if(!Object.hasOwn(input,key))throw TypeError('AIR-04 missing '+key);
   settings[key]=number(input[key],key,min,max);
   if((key==='seed'||key==='durationFrames')&&!Number.isInteger(settings[key]))throw RangeError('AIR-04 invalid integer '+key);
  }
  return Object.freeze(settings);
 }
 function lattice(seed,x,y){
  let hash=seed^Math.imul(x,0x9e3779b1)^Math.imul(y,0x85ebca6b);
  hash=Math.imul(hash^(hash>>>16),0x7feb352d);hash=Math.imul(hash^(hash>>>15),0x846ca68b);
  return ((hash^(hash>>>16))>>>0)/4294967296;
 }
 function noise(seed,x,y){
  const ix=Math.floor(x),iy=Math.floor(y),tx=smooth(x-ix),ty=smooth(y-iy);
  return mix(mix(lattice(seed,ix,iy),lattice(seed,ix+1,iy),tx),mix(lattice(seed,ix,iy+1),lattice(seed,ix+1,iy+1),tx),ty);
 }
 function phaseSeconds(seconds,frames){
  const authored=seconds*60,nearest=Math.round(authored);
  const canonical=Math.abs(authored-nearest)<=6e-8?nearest:authored;
  return (((canonical%frames)+frames)%frames)/60;
 }
 function createField(input){
  const settings=normalize(input),period=settings.durationFrames/60;
  const {flowSpeed,noiseScale,maximumAlpha,softness,height,seed}=settings;
  function density(x,y){
   const nx=x*noiseScale,ny=y*noiseScale;
   return .75*noise(seed,nx,ny)+.25*noise(seed^0x51ed270b,nx*2,ny*2);
  }
  function sample(x,y,seconds){
   number(x,'x',-1e6,1e6);number(y,'y',-1e6,1e6);number(seconds,'seconds',-1e8,1e8);
   const edge=1-Math.abs(y)/(height/2);
   if(edge<=0||maximumAlpha===0)return 0;
   const time=phaseSeconds(seconds,settings.durationFrames),weight=smooth(time/period);
   const current=density(x-flowSpeed*time,y);
   const wrapped=flowSpeed===0?current:density(x+flowSpeed*(period-time),y);
   const value=mix(current,wrapped,weight);
   const envelope=smooth(edge/(.05+.45*softness));
   return maximumAlpha*envelope*clamp01(value);
  }
  return Object.freeze({settings,period,sample});
 }
 return {defaults,createField};
});
