(function(root,factory){const api=Object.freeze(factory());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxRockFracture=api;})(globalThis,function(){
 'use strict';
 // EARTH-02: deterministic seeded rock fracture; no Math.random on the effect path.
 const FPS=60,FRAMES=40,END=(FRAMES-1)/FPS,TAU=2*Math.PI,ORIGIN_X=256,ORIGIN_Y=256;
 const fail=k=>{throw RangeError('EARTH-02 invalid '+k);};
 const defaults=()=>({seed:3203,pieces:15,fragmentSize:18,separationGap:12,throwSpeed:160,spinRate:110,gravity:450,staggerDelayFrames:0,timeJitter:0,spatialJitter:.2,minGap:1,distribution:'even',quality:'balanced'});
 const ranges={seed:[-2147483648,2147483647,true],pieces:[3,100,true],fragmentSize:[4,60],separationGap:[1,60],throwSpeed:[0,850],spinRate:[-720,720],gravity:[0,1400],staggerDelayFrames:[0,8],timeJitter:[0,.45],spatialJitter:[0,.45],minGap:[.25,60]};
 const enums={distribution:['even','random','clustered'],quality:['low','balanced','high']};
 const keys=[...Object.keys(ranges),...Object.keys(enums)];
 function rand(seed,index,salt){let x=seed^Math.imul(index+1,0x9e3779b1)^Math.imul(salt+1,0x85ebca6b);x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return ((x^(x>>>16))>>>0)/4294967296;}
 function normalize(input){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==keys.length||keys.some(k=>!Object.hasOwn(input,k)))fail('configuration');
  const result={};
  for(const k of Object.keys(ranges)){const [lo,hi,integer]=ranges[k],v=input[k];if(typeof v!=='number'||!Number.isFinite(v)||v<lo||v>hi||(integer&&!Number.isInteger(v)))fail(k);result[k]=v;}
  for(const k of Object.keys(enums)){if(!enums[k].includes(input[k]))fail(k);result[k]=input[k];}
  return Object.freeze(result);
 }
 function hull(points){
  const p=points.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]),cross=(o,a,b)=>(a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
  const lower=[];for(const q of p){while(lower.length>=2&&cross(lower.at(-2),lower.at(-1),q)<=0)lower.pop();lower.push(q);}
  const upper=[];for(const q of p.slice().reverse()){while(upper.length>=2&&cross(upper.at(-2),upper.at(-1),q)<=0)upper.pop();upper.push(q);}
  return [...lower.slice(0,-1),...upper.slice(0,-1)];
 }
 function polygon(seed,index,size){
  const points=Array.from({length:18},(_,j)=>{const angle=TAU*j/18+(rand(seed,index,40+j)-.5)*.22,r=.62+.38*rand(seed,index,60+j);return [r*Math.cos(angle),r*Math.sin(angle)];});
  const ring=hull(points),cx=ring.reduce((a,p)=>a+p[0],0)/ring.length,cy=ring.reduce((a,p)=>a+p[1],0)/ring.length;
  const centered=ring.map(([x,y])=>[x-cx,y-cy]),extent=Math.max(...centered.map(([x,y])=>Math.hypot(x,y))),scale=(size/2)/extent;
  return Object.freeze(centered.flatMap(([x,y])=>[x*scale,y*scale]));
 }
 function place(c){
  const out=[];let furthest=0;
  for(let i=0;i<c.pieces;i++){
   const u=(i+.5)/c.pieces,r1=rand(c.seed,i,1),r2=rand(c.seed,i,2),r3=rand(c.seed,i,3),r4=rand(c.seed,i,4);
   let angle,radius;
   if(c.distribution==='random'){angle=TAU*r1;radius=c.fragmentSize*.5+c.separationGap*Math.sqrt(r2);}
   else if(c.distribution==='clustered'){angle=TAU*u;radius=c.fragmentSize*.5+c.separationGap*u*u;}
   else{angle=TAU*u;radius=c.fragmentSize*.5+c.separationGap*Math.sqrt(u);}
   angle+=(r3-.5)*c.spatialJitter*TAU/c.pieces;
   radius*=1+c.spatialJitter*(r4-.5);
   radius=Math.max(radius,furthest+c.minGap);furthest=radius;
   out.push(Object.freeze({angle,radius,x:Math.cos(angle)*radius,y:Math.sin(angle)*radius}));
  }
  return Object.freeze(out);
 }
 function compile(input){
  const c=normalize(input),placed=place(c),chunks=Object.freeze(Array.from({length:c.pieces},(_,id)=>{
   const p=placed[id],direction=p.angle+(rand(c.seed,id,5)-.5)*.5,speed=c.throwSpeed*(.65+.35*rand(c.seed,id,6)),birth=Math.min(FRAMES-1,c.staggerDelayFrames+Math.floor(c.timeJitter*FRAMES*rand(c.seed,id,7)));
   return Object.freeze({id,birthFrame:birth,offsetX:p.x,offsetY:p.y,distance:p.radius,vx:Math.cos(direction)*speed,vy:Math.sin(direction)*speed,rotation:TAU*rand(c.seed,id,8),omega:c.spinRate*Math.PI/180*(rand(c.seed,id,9)<.5?-1:1)*(.5+.5*rand(c.seed,id,10)),vertices:polygon(c.seed,id,c.fragmentSize*(.7+.3*rand(c.seed,id,11)))});
  }));
  function sample(seconds){
   if(typeof seconds!=='number'||!Number.isFinite(seconds)||seconds<0||seconds>END)fail('time');
   const frame=Math.round(seconds*FPS);if(Math.abs(seconds-frame/FPS)<=1e-9)seconds=frame/FPS;
   if(seconds===END)return [];
   const result=[];
   for(const chunk of chunks){const born=chunk.birthFrame/FPS;if(seconds<born)continue;
    const dt=seconds-born,age=dt/(END-born),scale=age<=.75?1-.15*age/.75:.85-.55*(age-.75)/.25,alpha=age<=.65?1-.2*age/.65:.8*(1-age)/.35;
    result.push({id:chunk.id,x:ORIGIN_X+chunk.offsetX+chunk.vx*dt,y:ORIGIN_Y+chunk.offsetY+chunk.vy*dt+.5*c.gravity*dt*dt,rotation:chunk.rotation+chunk.omega*dt,scale,alpha,vertices:chunk.vertices.slice()});
   }
   return result;
  }
  return Object.freeze({settings:c,chunks,sample});
 }
 return {FPS,FRAMES,END,ORIGIN_X,ORIGIN_Y,defaults,ranges,enums,normalize,place,polygon,compile};
});
