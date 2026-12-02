(function(root,factory){const api=Object.freeze(factory());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxIceShatter=api;})(globalThis,function(){
 'use strict';
 const FPS=60,FRAMES=40,END=(FRAMES-1)/FPS,TAU=2*Math.PI;
 const fail=k=>{throw RangeError('ICE-02 invalid '+k);};
 const defaults=()=>({seed:7311,count:25,sizePx:14,speedPxPerSec:220,angularVelocityDegPerSec:170,gravityPxPerSec2:300,originX:256,originY:256,staggerFrames:6});
 const ranges={seed:[-2147483648,2147483647,true],count:[3,140,true],sizePx:[3,45],speedPxPerSec:[0,850],angularVelocityDegPerSec:[0,720],gravityPxPerSec2:[0,1000],originX:[0,512],originY:[0,512],staggerFrames:[0,6,true]};
 function rand(seed,index,salt){let x=seed^Math.imul(index+1,0x9e3779b1)^Math.imul(salt+1,0x85ebca6b);x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return ((x^(x>>>16))>>>0)/4294967296;}
 function normalize(input){
  const keys=Object.keys(ranges);
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==keys.length||keys.some(k=>!Object.hasOwn(input,k)))fail('configuration');
  const result={};for(const k of keys){const [lo,hi,integer]=ranges[k],v=input[k];if(typeof v!=='number'||!Number.isFinite(v)||v<lo||v>hi||(integer&&!Number.isInteger(v)))fail(k);result[k]=v;}
  return Object.freeze(result);
 }
 function triangle(seed,index,size){
  const points=Array.from({length:3},(_,j)=>{const angle=TAU*j/3+(rand(seed,index,10+j)-.5)*.4,r=.65+.35*rand(seed,index,20+j);return [r*Math.cos(angle),r*Math.sin(angle)];});
  const cx=points.reduce((a,p)=>a+p[0],0)/3,cy=points.reduce((a,p)=>a+p[1],0)/3;
  const centered=points.map(([x,y])=>[x-cx,y-cy]),extent=Math.max(...centered.map(([x,y])=>Math.hypot(x,y))),scale=size/(2*extent);
  return Object.freeze(centered.flatMap(([x,y])=>[x*scale,y*scale]));
 }
 function compile(input){
  const c=normalize(input),shards=Object.freeze(Array.from({length:c.count},(_,id)=>{
   const direction=TAU*(id+.15+.7*rand(c.seed,id,1))/c.count,speed=c.speedPxPerSec*(.65+.35*rand(c.seed,id,2));
   return Object.freeze({id,birthFrame:3+Math.floor(rand(c.seed,id,3)*(c.staggerFrames+1)),vx:Math.cos(direction)*speed,vy:Math.sin(direction)*speed,rotation:TAU*rand(c.seed,id,4),omega:c.angularVelocityDegPerSec*Math.PI/180*(rand(c.seed,id,5)<.5?-1:1)*(.5+.5*rand(c.seed,id,6)),vertices:triangle(c.seed,id,c.sizePx)});
  }));
  function sample(seconds){
   if(typeof seconds!=='number'||!Number.isFinite(seconds)||seconds<0||seconds>END)fail('time');
   const frame=Math.round(seconds*FPS);if(Math.abs(seconds-frame/FPS)<=1e-9)seconds=frame/FPS;
   if(seconds===END)return [];
   const result=[];for(const shard of shards){const born=shard.birthFrame/FPS;if(seconds<born)continue;
    const dt=seconds-born,age=dt/(END-born),scale=age<=.75?1-.15*age/.75:.85-.55*(age-.75)/.25,alpha=age<=.65?1-.2*age/.65:.8*(1-age)/.35;
    result.push({id:shard.id,x:c.originX+shard.vx*dt,y:c.originY+shard.vy*dt+.5*c.gravityPxPerSec2*dt*dt,rotation:shard.rotation+shard.omega*dt,scale,alpha,vertices:shard.vertices.slice()});
   }return result;
  }
  return Object.freeze({settings:c,shards,sample});
 }
 return {FPS,FRAMES,END,defaults,compile};
});
